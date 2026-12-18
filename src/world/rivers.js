// Streams, rivers and lakes, planned once over the whole island and then asked about spot by spot.
//
// Water can't be decided tile by tile: it has to run downhill all the way to the sea, and a river is
// as big as everything upstream of it. So, as in the RPG's hydro.js, the water is planned first:
//
//  1. The land is sampled on a coarse grid (GRID m) over the whole island.
//  2. Priority flood from the sea inward: every node learns which neighbour it drains to, and where
//     the land holds a hollow the water fills it to the level it spills over (the filled height).
//  3. Rain is counted downhill (each node passes its own and everything upstream to its receiver).
//     Where enough has gathered there is a channel. Width and depth follow the catchment's size.
//  4. Hollows deep and broad enough are lakes, at their spill level. Small ones are filled in the land.
//  5. Channels become smoothed lines, kept in a spatial index; `at(x, z, h)` cuts the bed and banks
//     into the ground there and says what water lies at that spot.
//
// Deterministic: the same seed gives the same plan on every machine. The plan is plain typed arrays,
// so a worker can make it once and hand it to the page.
import { smooth } from './noise.js';

export const GRID = 24;                // m between nodes of the routing grid
const SEG = 12;                        // floats per channel segment
export const FALL = 18;                // floats per waterfall
const CELL = 64;                       // m: cells of the channel index
const MIN_AREA = 0.22e6;               // m² of catchment where a stream begins
const LAKE_DEPTH = 1.6;                // m: a hollow at least this deep at its deepest is a lake…
const LAKE_NODES = 5;                  // …and at least this many nodes across; smaller ones are filled
const MAX_REACH = 70;                  // m: farthest a channel reshapes the land beyond its water

/** Plan the water over a square (x0, z0, n nodes a side, GRID apart), from the bare land's heights. */
export function planRivers(height, x0, z0, n) {
  const N = n, NN = N * N;
  const H = new Float32Array(NN);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) H[j * N + i] = height(x0 + i * GRID, z0 + j * GRID);

  // ---- 2. priority flood from the sea (and the square's edge) inward
  const F = new Float32Array(NN), rcv = new Int32Array(NN).fill(-1), order = new Int32Array(NN);
  const done = new Uint8Array(NN);
  const heap = new MinHeap(NN);
  for (let k = 0; k < NN; k++) {
    const i = k % N, j = (k / N) | 0;
    if (H[k] < 0 || i === 0 || j === 0 || i === N - 1 || j === N - 1) { F[k] = Math.min(H[k], 0); done[k] = 1; heap.push(k, F[k]); }
  }
  let nOrder = 0;
  const DI = [1, -1, 0, 0, 1, -1, 1, -1], DJ = [0, 0, 1, -1, 1, 1, -1, -1];
  while (heap.size) {
    const c = heap.pop();
    order[nOrder++] = c;
    const ci = c % N, cj = (c / N) | 0;
    for (let d = 0; d < 8; d++) {
      const i = ci + DI[d], j = cj + DJ[d];
      if (i < 0 || j < 0 || i >= N || j >= N) continue;
      const k = j * N + i;
      if (done[k]) continue;
      done[k] = 1;
      F[k] = Math.max(H[k], F[c]);
      rcv[k] = c;
      heap.push(k, F[k]);
    }
  }

  // ---- 4. hollows: group the filled nodes, keep the big deep ones as lakes, fill the rest
  const lakeId = new Int32Array(NN).fill(-1);
  const lakes = [];                   // { level, nodes, deepest }
  for (let k = 0; k < NN; k++) {
    if (lakeId[k] !== -1 || F[k] - H[k] < 0.05 || H[k] < 0) continue;
    const id = lakes.length, stack = [k], members = [];
    lakeId[k] = id;
    let deepest = 0;
    while (stack.length) {
      const c = stack.pop();
      members.push(c);
      deepest = Math.max(deepest, F[c] - H[c]);
      const ci = c % N, cj = (c / N) | 0;
      for (let d = 0; d < 8; d++) {
        const i = ci + DI[d], j = cj + DJ[d];
        if (i < 0 || j < 0 || i >= N || j >= N) continue;
        const q = j * N + i;
        if (lakeId[q] !== -1 || F[q] - H[q] < 0.05 || H[q] < 0 || Math.abs(F[q] - F[c]) > 0.01) continue;
        lakeId[q] = id;
        stack.push(q);
      }
    }
    lakes.push({ level: F[k], members, deepest });
  }
  const lakeLevel = new Float32Array(NN).fill(NaN);   // the water's level over a kept lake
  const fill = new Float32Array(NN);                  // how far the land is raised to fill a small hollow
  let kept = 0;
  for (const L of lakes) {
    const keep = L.deepest >= LAKE_DEPTH && L.members.length >= LAKE_NODES;
    if (keep) kept++;
    for (const c of L.members) { if (keep) lakeLevel[c] = L.level; else fill[c] = F[c] - H[c] + 0.05; }
  }

  // ---- 3. rain counted downhill: area drained through each node (m²)
  const area = new Float32Array(NN);
  for (let o = nOrder - 1; o >= 0; o--) {
    const c = order[o];
    if (H[c] < 0) continue;
    area[c] += GRID * GRID;
    if (rcv[c] >= 0) area[rcv[c]] += area[c];
  }

  // ---- 5. channels: from every node with enough water, down to the sea or into a lake
  // reaches run from a source or a junction to the next junction; each is smoothed on its own,
  // its ends kept where they are so the reaches still meet
  const isCh = (k) => k >= 0 && area[k] >= MIN_AREA && H[k] >= 0;
  const inflow = new Uint8Array(NN);
  for (let k = 0; k < NN; k++) if (isCh(k) && rcv[k] >= 0) inflow[rcv[k]]++;
  const reaches = [];
  for (let k = 0; k < NN; k++) {
    if (!isCh(k) || inflow[k] === 1) continue;            // a reach starts at a source (0 in) or a junction (2+)
    const pts = [k];
    let c = k;
    while (true) {
      const r = rcv[c];
      if (r < 0) break;
      pts.push(r);
      if (!isCh(r) || H[r] < 0 || inflow[r] !== 1) break;   // the sea, or a junction: the next reach takes over
      c = r;
    }
    if (pts.length > 1) reaches.push(pts);
  }

  // segments: [x0, z0, level0, half-width0, x1, z1, level1, half-width1, depth, speed, reach, fall (-1: none)]
  const segs = [];
  // falls: [lip x, z, level, landing x, z, level below, half-width, first segment, last segment, pool x, z, radius,
  //         speed at the lip, pool level, heading x, z (lip to landing), how far the lip lies along the first
  //         segment on (m), how far beyond the lip the foot of the rock is (m)]
  // The lip is where the rock itself drops away, not merely where the plan's levels start to fall.
  const falls = [];
  /** Waterfalls among one reach's segments [s0, s1): runs steeper than about 1 in 1 dropping 2.5 m or more. */
  function findFalls(s0, s1) {
    /** The spot `d` metres down the channel from the start of segment s, and the water's level there. */
    const along = (s, d) => {
      for (;; s++) {
        const o = s * SEG, dx = segs[o + 4] - segs[o], dz = segs[o + 5] - segs[o + 1], len = Math.hypot(dx, dz) || 1;
        if (d <= len || s + 1 >= s1) {
          const t = d / len;
          return { x: segs[o] + dx * t, z: segs[o + 1] + dz * t, L: segs[o + 2] + (segs[o + 6] - segs[o + 2]) * Math.min(t, 1) };
        }
        d -= len;
      }
    };
    const slopeOf = (s) => { const o = s * SEG; return (segs[o + 2] - segs[o + 6]) / (Math.hypot(segs[o + 4] - segs[o], segs[o + 5] - segs[o + 1]) || 1); };
    let free = s0;                                // segments before this one belong to a fall already
    const sheer = (s) => {
      const o = s * SEG, len = Math.hypot(segs[o + 4] - segs[o], segs[o + 5] - segs[o + 1]) || 1;
      return (segs[o + 2] - segs[o + 6]) / len > 0.9;
    };
    for (let s = s0; s < s1; s++) {
      if (!sheer(s)) continue;
      let e = s;
      // a run, bridging single gentler segments (ledges) within it
      while (e + 1 < s1 && (sheer(e + 1) || (e + 2 < s1 && sheer(e + 2)))) e++;
      if (segs[s * SEG + 2] - segs[e * SEG + 6] >= 2.5) {
        while (s > free && slopeOf(s - 1) > 0.6) s--;         // the steep start of it belongs to it too
        const a = s * SEG, b = e * SEG, lipL = segs[a + 2];
        const id = falls.length / FALL, hw = Math.max(segs[a + 3], segs[b + 7]);
        let run = 0;
        for (let q = s; q <= e; q++) { segs[q * SEG + 11] = id; run += Math.hypot(segs[q * SEG + 4] - segs[q * SEG], segs[q * SEG + 5] - segs[q * SEG + 1]); }
        // the lip: the last of the rock that still reaches up to the water
        let lipD = 0;
        for (let d = 0; d <= run; d += 0.25) { const p = along(s, d); if (height(p.x, p.z) >= lipL - 0.4) lipD = d; }
        const lip = along(s, lipD);
        // the foot of the rock, and where the water comes down: thrown clear of it if the rock is sheer
        let lvl = segs[b + 6], footD = run;
        for (let d = lipD; d <= run + 6; d += 0.25) { const p = along(s, d); if (height(p.x, p.z) <= lvl + 1.2) { footD = d; break; } }
        const vLip = Math.min(Math.max(s > s0 ? segs[(s - 1) * SEG + 9] : 1, 1.6 + 0.12 * hw), 2.4);
        const landD = Math.max(lipD + vLip * Math.sqrt(2 * Math.max(lipL - lvl, 0) / 9.81), footD + 0.4);
        const land = along(s, landD);
        lvl = Math.min(lvl, Math.max(land.L, 0));
        if (lvl < 1.5) lvl = 0;                                 // straight into the sea
        const ul = Math.hypot(land.x - lip.x, land.z - lip.z) || 1, ux = (land.x - lip.x) / ul, uz = (land.z - lip.z) / ul;
        // the pool: round where the water lands; none where it lands in the sea
        let R = lvl <= 0 ? 0 : Math.min(2.2 + 1.1 * hw + 0.12 * (lipL - lvl), 11), pl = lvl, px = land.x, pz = land.z;
        // the pool fills to the lowest point of its rim (where the river leaves it may be a little under:
        // that is its outlet); a rim far below the river's level means it sits on a slope: smaller, or none
        for (; R >= 2.5; R -= 0.75) {
          pl = lvl; px = land.x + ux * R * 0.3; pz = land.z + uz * R * 0.3;
          for (let k = 0; k < 16; k++) {
            const a = (k / 16) * Math.PI * 2, cx = Math.cos(a), cz = Math.sin(a);
            const h = height(px + cx * (R + 1.5), pz + cz * (R + 1.5)) + (cx * ux + cz * uz > 0.8 ? 1 : 0);
            if (h < pl) pl = h;
          }
          if (pl > lvl - 1.5) break;
        }
        if (R < 2.5) { R = 0; if (lvl > 0) lvl = segs[b + 6]; }      // no pool: it lands in its own stream, at the level that starts from
        pl = Math.min(pl + 0.1, lvl);
        falls.push(lip.x, lip.z, lipL, land.x, land.z, lvl, hw, s, e, px, pz, R, vLip, pl, ux, uz, lipD, footD - lipD);
        free = e + 1;
      }
      s = e;
    }
  }
  const halfW = (a) => 0.5 * (1.1 + 3.3 * Math.sqrt(a / 1e6));    // 1.1 m wide at the start, ~8 m at 4 km²
  reaches.forEach((pts, reachNo) => {
    let P = pts.map((c) => {
      const lk = !Number.isNaN(lakeLevel[c]);
      return { x: x0 + (c % N) * GRID, z: z0 + ((c / N) | 0) * GRID, L: Math.max(F[c], 0), w: halfW(area[c]), lake: lk };
    });
    // bends: three rounds of corner cutting, the ends fixed
    for (let r = 0; r < 3; r++) {
      const Q = [P[0]];
      for (let s = 0; s < P.length - 1; s++) {
        const a = P[s], b = P[s + 1];
        const mix = (t) => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, L: a.L + (b.L - a.L) * t, w: a.w + (b.w - a.w) * t, lake: a.lake && b.lake });
        if (s > 0) Q.push(mix(0.25));
        if (s < P.length - 2) Q.push(mix(0.75));
      }
      Q.push(P[P.length - 1]);
      P = Q;
    }
    // steep stretches: the coarse grid spreads a cliff's drop over tens of metres, which would carve it
    // into a ramp. There the water follows the real land down instead (never rising), so a cliff stays
    // a cliff and the water leaves it over a lip
    const n = P.length, steep = new Uint8Array(n);
    for (let s = 0; s < n - 1; s++) {
      const len = Math.hypot(P[s + 1].x - P[s].x, P[s + 1].z - P[s].z) || 1;
      if ((P[s].L - P[s + 1].L) / len > 0.22) for (let q = Math.max(0, s - 4); q <= Math.min(n - 1, s + 5); q++) steep[q] = 1;
    }
    for (let i0 = 0; i0 < n; i0++) {
      if (!steep[i0] || P[i0].lake) continue;
      let i1 = i0;
      while (i1 + 1 < n && steep[i1 + 1] && !P[i1 + 1].lake) i1++;
      const base = P[i1].L;
      let cur = P[i0].L;
      for (let i = i0 + 1; i < i1; i++) { cur = Math.min(cur, Math.max(height(P[i].x, P[i].z) + 0.15, base)); P[i].L = cur; }
      i0 = i1;
    }
    const first = segs.length / SEG;
    for (let s = 0; s < P.length - 1; s++) {
      const a = P[s], b = P[s + 1];
      if (a.lake && b.lake) continue;                  // across a lake the lake is the water
      const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const slope = Math.max(a.L - b.L, 0) / len;
      const w = (a.w + b.w) / 2;
      const dep = (0.3 + 0.16 * w) * (1 - 0.75 * smooth(0.12, 0.45, slope));     // over falls and cascades the water runs thin
      segs.push(a.x, a.z, a.L, a.w, b.x, b.z, Math.min(b.L, a.L), b.w, dep, Math.min(0.2 + 5 * Math.sqrt(slope), 2.4), reachNo, -1);   // ~1 m/s at 1 in 40
    }
    findFalls(first, segs.length / SEG);
  });
  const segArr = new Float32Array(segs);

  // ---- the index: which segments can reach each CELL-sized square
  const span = (N - 1) * GRID, C = Math.ceil(span / CELL);
  const lists = Array.from({ length: C * C }, () => []);
  const S = segArr.length / SEG;
  for (let s = 0; s < S; s++) {
    const o = s * SEG, r = Math.max(segArr[o + 3], segArr[o + 7]) + MAX_REACH;
    const ia = Math.max(0, Math.floor((Math.min(segArr[o], segArr[o + 4]) - r - x0) / CELL)), ib = Math.min(C - 1, Math.floor((Math.max(segArr[o], segArr[o + 4]) + r - x0) / CELL));
    const ja = Math.max(0, Math.floor((Math.min(segArr[o + 1], segArr[o + 5]) - r - z0) / CELL)), jb = Math.min(C - 1, Math.floor((Math.max(segArr[o + 1], segArr[o + 5]) + r - z0) / CELL));
    for (let j = ja; j <= jb; j++) for (let i = ia; i <= ib; i++) lists[j * C + i].push(s);
  }
  const start = new Int32Array(C * C + 1);
  for (let k = 0; k < C * C; k++) start[k + 1] = start[k] + lists[k].length;
  const items = new Int32Array(start[C * C]);
  lists.forEach((l, k) => items.set(l, start[k]));

  return {
    x0, z0, n: N, cells: C, segs: segArr, start, items, lakeLevel, fill, falls: new Float32Array(falls),
    stats: { lakes: kept, hollowsFilled: lakes.length - kept, reaches: reaches.length, segments: S, falls: falls.length / FALL },
    debug: { H, F, area, lakeId },
  };
}

/** What the water does at one spot. Reuses one object. */
export function riverQuery(plan) {
  const { x0, z0, n: N, cells: C, segs, start, items, lakeLevel, fill, falls } = plan;
  // h: the shaped land; lake: a lake's level here (NaN: none); river: the nearest channel's water level
  // (NaN: none near), near: how far outside its water's edge (m, negative in it), width: its width; depth: the deepest
  // water standing here (negative: how far above it); bank: 0..1, the wet gravel at the water's edge;
  // fx, fz: the current (m/s); fall: 1 on a waterfall (its water is drawn apart, waterfalls.js);
  // pool: 0..1, how near the churning heart of a plunge pool; lip: the river's level where it comes up to
  // and over a fall's lip (NaN: nowhere near one), past: how far beyond that lip (m, negative: before it);
  // spray: 0..1, rock and ground a fall keeps wet
  const out = { h: 0, lake: NaN, river: NaN, near: 1e9, width: 0, depth: -1e9, bank: 0, fx: 0, fz: 0, fall: 0, pool: 0, lip: NaN, past: 0, spray: 0 };

  /** The node grid's value at (x, z), bilinear. */
  function bilinear(A, x, z) {
    const u = (x - x0) / GRID, v = (z - z0) / GRID;
    const i = Math.floor(u), j = Math.floor(v);
    if (i < 0 || j < 0 || i >= N - 1 || j >= N - 1) return 0;
    const fu = u - i, fv = v - j, k = j * N + i;
    return (A[k] * (1 - fu) + A[k + 1] * fu) * (1 - fv) + (A[k + N] * (1 - fu) + A[k + N + 1] * fu) * fv;
  }
  /** A kept lake's level if any of the nodes round (x, z) (two nodes out) belongs to one. */
  function lakeAt(x, z) {
    const i = Math.round((x - x0) / GRID), j = Math.round((z - z0) / GRID);
    let best = NaN;
    for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) {
      const I = i + a, J = j + b;
      if (I < 0 || J < 0 || I >= N || J >= N) continue;
      const L = lakeLevel[J * N + I];
      if (!Number.isNaN(L) && !(L >= best)) best = L;        // the lowest lake level about: they rarely meet
    }
    return best;
  }

  /** `h`: the bare land's height here. Fills out.h (the shaped land) and the water. */
  function at(x, z, h) {
    out.lake = NaN; out.river = NaN; out.near = 1e9; out.width = 0; out.depth = -1e9; out.bank = 0; out.fx = 0; out.fz = 0; out.fall = 0; out.pool = 0;
    out.lip = NaN; out.past = 0; out.spray = 0;
    // the fall whose lip is close by, if any
    let nf = -1, nfD = 18 * 18;
    for (let f = 0; f < falls.length; f += FALL) {
      const dx = x - falls[f], dz = z - falls[f + 1], d2 = dx * dx + dz * dz;
      if (d2 < nfD) { nfD = d2; nf = f; }
    }
    nfD = Math.sqrt(nfD);
    h += bilinear(fill, x, z);
    let bestFall = -1;
    // channels: each reach shapes the land from its own nearest point only (were every stretch of it
    // to have a say, the low stretches below a fall would cut notches beside it); where different
    // reaches meet, the deepest cut wins, and the water's level and current are blended from them
    const ci = Math.floor((x - x0) / CELL), cj = Math.floor((z - z0) / CELL);
    if (ci >= 0 && cj >= 0 && ci < C && cj < C) {
      const k = cj * C + ci;
      const h0 = h;
      let wSum = 0, lSum = 0, cut = Infinity, fx = 0, fz = 0, best = 1e9, bestW = 1;
      // the nearest segment of the reach being looked at (a cell's segments come reach by reach)
      let rNo = -1, rD = 1e9, rO = 0, rT = 0;
      const settle = () => {
        if (rNo < 0) return;
        const o = rO, t = rT, d = rD;
        const ax = segs[o], az = segs[o + 1], dx = segs[o + 4] - ax, dz = segs[o + 5] - az;
        const hw = segs[o + 3] + (segs[o + 7] - segs[o + 3]) * t;
        const L = segs[o + 2] + (segs[o + 6] - segs[o + 2]) * t;
        // a fall: the river runs on level to the lip, cutting down through the rock above it only, and from
        // the lip on the cliff stands as it is, bar a shallow groove worn where the water runs
        const ff = segs[o + 11] * FALL, lipL = ff >= 0 ? falls[ff + 2] : 0;
        const past = ff >= 0 ? (x - falls[ff]) * falls[ff + 14] + (z - falls[ff + 1]) * falls[ff + 15] : 0;
        const Lc = ff >= 0 ? lipL : L;                  // the level the channel is cut to
        const reach = Math.min(8 + 1.6 * hw + 0.9 * Math.abs(h0 - Lc), MAX_REACH);
        if (d > hw + reach) return;
        // the profile across: a rounded bed under the water, then banks rising out of it
        let dep = segs[o + 8];
        const u = d / hw;
        if (ff >= 0) dep = 0.22;
        else if (nf >= 0 && Math.abs(L - falls[nf + 2]) < 0.4) dep = 0.22 + (dep - 0.22) * smooth(1, 9, nfD);   // shoaling toward a lip
        const target = u < 1 ? Lc - dep * (1 - u * u) : Lc + Math.min((d - hw) * 0.55, 1.2 + (d - hw) * 0.25);
        let b = 1 - smooth(hw + 1, hw + reach, d);
        if (target > h0) b *= smooth(-2, 1.5, h0);              // no banks built out into the sea
        let shaped = h0 + (target - h0) * b;
        if (ff >= 0 && past > 0) shaped = Math.min(shaped, h0) - 0.4 * (1 - smooth(0, hw * 1.3, d)) * smooth(0.5, 2, past);
        if (shaped < cut) cut = shaped;
        const e = Math.max(d - hw, 0) + 0.4, w = 1 / (e * e * e);
        wSum += w; lSum += L * w;
        if (d - hw < best) { best = d - hw; bestW = hw; bestFall = segs[o + 11]; }
        const sp = segs[o + 9] / (Math.sqrt(dx * dx + dz * dz) || 1) * (1 - smooth(hw * 0.6, hw + 1, d));   // slack along the banks
        fx += dx * sp * w; fz += dz * sp * w;
      };
      for (let q = start[k]; q < start[k + 1]; q++) {
        const o = items[q] * SEG;
        if (segs[o + 10] !== rNo) { settle(); rNo = segs[o + 10]; rD = 1e9; }
        const ax = segs[o], az = segs[o + 1], dx = segs[o + 4] - ax, dz = segs[o + 5] - az, l2 = dx * dx + dz * dz || 1;
        const t = Math.min(Math.max(((x - ax) * dx + (z - az) * dz) / l2, 0), 1);
        const px = ax + dx * t - x, pz = az + dz * t - z;
        const d = Math.sqrt(px * px + pz * pz);
        if (d < rD) { rD = d; rO = o; rT = t; }
      }
      settle();
      if (wSum > 0) {
        h = cut;
        out.river = lSum / wSum;
        out.near = best; out.width = 2 * bestW;
        if (best < 0) out.depth = out.river - h;
        out.bank = 1 - smooth(0.6, 2.5 + 0.35 * bestW, best);
        out.fx = fx / wSum; out.fz = fz / wSum;
        out.fall = bestFall >= 0 && best < 2 ? 1 : 0;
        if (nf >= 0 && (bestFall * FALL === nf || Math.abs(out.river - falls[nf + 2]) < 0.4)) {
          out.lip = falls[nf + 2];
          out.past = (x - falls[nf]) * falls[nf + 14] + (z - falls[nf + 1]) * falls[nf + 15];
        }
        if (bestFall >= 0) out.bank = 0;                // bare rock beside a fall, no gravel
      }
    }
    // lakes: the water lies at the level; the land is as it is
    const lake = lakeAt(x, z);
    if (!Number.isNaN(lake)) {
      out.lake = lake;
      out.depth = Math.max(out.depth, lake - h);
      out.bank = Math.max(out.bank, smooth(-0.9, -0.1, lake - h) * (1 - smooth(0.4, 2.5, lake - h)));
    }
    // plunge pools: a bowl scoured where each fall lands (only ever cut down, so the river still leaves
    // it), its water churned outward from the heart
    for (let f = 0; f < falls.length; f += FALL) {
      const R = falls[f + 11], lx = x - falls[f + 3], lz = z - falls[f + 4], l2 = lx * lx + lz * lz;
      if (l2 > 40 * 40) continue;
      const hw = falls[f + 6], drop = falls[f + 2] - falls[f + 5];
      // past the foot of the rock (m), along the way the water falls
      const ahead = (x - falls[f]) * falls[f + 14] + (z - falls[f + 1]) * falls[f + 15] - falls[f + 17];
      // wetted: rock and ground about the falling water, less far out near the top of it
      {
        const ax = falls[f], az = falls[f + 1], bx = falls[f + 3] - ax, bz = falls[f + 4] - az;
        const t = Math.min(Math.max(((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz || 1), 0), 1);
        const ex = x - ax - bx * t, ez = z - az - bz * t, low = smooth(falls[f + 2] + 0.3, falls[f + 5] + 2, h);
        const s = (1 - smooth(hw * 0.8, hw + 1.5 + (2 + 0.18 * drop) * low, Math.sqrt(ex * ex + ez * ez))) * smooth(falls[f + 2] + 0.8, falls[f + 2] - 0.3, h);
        if (s > out.spray) out.spray = s;
      }
      if (falls[f + 5] <= 0 && ahead > -1 && l2 < 18 * 18 && h < 1.5) { out.river = NaN; out.bank = 0; continue; }     // into the sea: no stream below it
      if (R <= 0) {                                    // no pool: the stream it lands in is churned instead
        const r = 1.6 + 1.3 * hw, dl = Math.sqrt(l2);
        if (out.fall && ahead > -1.5 && bestFall * FALL === f && out.near < 2) { out.river = falls[f + 5]; out.fall = 0; }   // which reaches back to the rock
        if (dl < r && h < falls[f + 5] + 1) out.pool = Math.max(out.pool, 1 - dl / r);
        continue;
      }
      const dx = x - falls[f + 9], dz = z - falls[f + 10], d2 = dx * dx + dz * dz;
      if (d2 > (R + 6) * (R + 6)) continue;
      const d = Math.sqrt(d2), lvl = falls[f + 13], deep = Math.min(1.2 + 0.07 * (falls[f + 2] - lvl), 3.5);
      // scoured out in front of the rock, never from under it: behind its foot the bowl rises steeply
      const target = (d < R ? lvl - deep * (1 - (d / R) * (d / R)) : lvl + (d - R) * 0.5) + Math.max(-ahead, 0) * 8;
      h = Math.min(h, h + (target - h) * (1 - smooth(R, R + 6, d)));
      const open = h < (lvl + falls[f + 2]) / 2;       // not up at the lip, which may overhang the pool's circle
      if (d < R + 1 && open) {
        out.lake = Number.isNaN(out.lake) ? lvl : Math.max(out.lake, lvl);
        out.river = NaN;                               // the pool's own level, not the stream's over it
        out.depth = Math.max(out.depth, lvl - h);
        out.bank = Math.max(out.bank, smooth(-0.9, -0.1, lvl - h) * (1 - smooth(0.4, 2, lvl - h)));
      }
      if (d < R && open) {
        // churned where the fall comes down, and pushed out from there
        const dl = Math.sqrt(l2);
        const heart = Math.max(1 - dl / (R * 0.9), 0), sp = 0.4 + 2.2 * heart;
        out.fx = lx / (dl || 1) * sp; out.fz = lz / (dl || 1) * sp;
        out.pool = Math.max(out.pool, heart);
      }
    }
    out.h = h;
    return out;
  }
  return { at, out, bilinear };
}

/** Binary min-heap of node indices by key. */
class MinHeap {
  constructor(cap) { this.k = new Int32Array(cap); this.v = new Float32Array(cap); this.size = 0; }
  push(k, v) {
    let i = this.size++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.v[p] <= v) break;
      this.k[i] = this.k[p]; this.v[i] = this.v[p]; i = p;
    }
    this.k[i] = k; this.v[i] = v;
  }
  pop() {
    const top = this.k[0], k = this.k[--this.size], v = this.v[this.size];
    let i = 0;
    while (true) {
      let c = 2 * i + 1;
      if (c >= this.size) break;
      if (c + 1 < this.size && this.v[c + 1] < this.v[c]) c++;
      if (this.v[c] >= v) break;
      this.k[i] = this.k[c]; this.v[i] = this.v[c]; i = c;
    }
    this.k[i] = k; this.v[i] = v;
    return top;
  }
}
