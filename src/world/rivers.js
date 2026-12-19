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
export const SEG = 14;                 // floats per channel segment
export const FALL = 18;                // floats per waterfall
const CELL = 64;                       // m: cells of the channel index
const MIN_AREA = 0.22e6;               // m² of catchment where a stream begins
const LAKE_DEPTH = 1.6;                // m: a hollow at least this deep at its deepest is a lake…
const LAKE_NODES = 5;                  // …and at least this many nodes across; smaller ones are filled
const MAX_REACH = 70;                  // m: farthest a channel reshapes the land beyond its water
const RIM = 17;                        // heights kept along each grid edge of a lake's outline (1.5 m apart, as the finest tiles)
const BRIM = 9;                        // m: how far in from its outline a lake may still need a stream's banks to hold it
const FREEBOARD = 0.35;                // m: how far a lake's rim stands above its water, at the least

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

  // Where a lake's water may lie: the grid squares touching its nodes. Every node round those is dry, at the
  // lake's level or higher, so beyond them the land may fall away again and the water must not follow.
  const lakeCell = new Float32Array(NN).fill(NaN);    // by each square's lowest corner: the lake's level (NaN: none)
  for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) {
    const k = j * N + i;
    for (const c of [k, k + 1, k + N, k + N + 1]) if (!Number.isNaN(lakeLevel[c])) lakeCell[k] = lakeLevel[c];
  }
  // …and on into inlets: where the shore dips under the water between two of those nodes, the next square is
  // lake too, unless any of its corners drains lower than the lake (there raiseRims holds the water back)
  let edge = [];
  for (let k = 0; k < NN; k++) if (!Number.isNaN(lakeCell[k])) edge.push(k);
  for (let round = 0; round < 4 && edge.length; round++) {
    const next = [];
    for (const k of edge) {
      const L = lakeCell[k], i = k % N, j = (k / N) | 0;
      for (let d = 0; d < 4; d++) {
        const I = i + DI[d], J = j + DJ[d], q = J * N + I;
        if (I < 1 || J < 1 || I >= N - 2 || J >= N - 2 || !Number.isNaN(lakeCell[q])) continue;
        if (Math.min(F[q], F[q + 1], F[q + N], F[q + N + 1]) < L - 0.01) continue;
        const ex = x0 + Math.max(i, I) * GRID, ez = z0 + Math.max(j, J) * GRID;      // the edge between them
        let dips = false;
        for (let t = 2; t < GRID && !dips; t += 2) dips = height(DI[d] ? ex : ex + t, DI[d] ? ez + t : ez) < L - 0.3;
        if (dips) { lakeCell[q] = L; next.push(q); }
      }
    }
    edge = next;
  }
  const lakeCellAt = (x, z) => lakeCell[Math.floor((z - z0) / GRID) * N + Math.floor((x - x0) / GRID)];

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

  // segments: [x0, z0, level0, half-width0, x1, z1, level1, half-width1, depth0, speed0, reach, fall (-1: none),
  //            depth1, speed1]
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
        if (lvl < 1.5 || (lvl < 8 && height(land.x, land.z) < 0.2)) lvl = 0;       // straight into the sea
        const ul = Math.hypot(land.x - lip.x, land.z - lip.z) || 1, ux = (land.x - lip.x) / ul, uz = (land.z - lip.z) / ul;
        // the pool: round where the water lands; none where it lands in the sea
        let R = lvl <= 0 ? 0 : Math.min(2.2 + 1.1 * hw + 0.12 * (lipL - lvl), 11), pl = lvl, px = land.x, pz = land.z;
        // pl: the lowest point of its rim (where the river leaves it may be a little under: that is its
        // outlet); a rim far below the river's level means it sits on a slope: smaller, or none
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
        pl = lvl;                       // its rim is built up to hold it there (riverQuery), level with the stream it feeds
        const lk = lakeCellAt(land.x, land.z);                   // into a lake: that is its pool
        if (lk > pl && lk < lipL - 1) { pl = lk; lvl = Math.max(lvl, lk); }
        falls.push(lip.x, lip.z, lipL, land.x, land.z, lvl, hw, s, e, px, pz, R, vLip, pl, ux, uz, lipD, footD - lipD);
        free = e + 1;
        // the stream keeps the pool's level until it is out over its rim
        if (R > 0) for (let q = e + 1; q < s1 && Math.hypot(segs[q * SEG] - px, segs[q * SEG + 1] - pz) < R + 3; q++) {
          const o = q * SEG;
          segs[o + 2] = pl;
          if (q + 1 < s1 && Math.hypot(segs[o + 4] - px, segs[o + 5] - pz) < R + 3) segs[o + 6] = pl;
        }
      }
      s = e;
    }
  }
  // speed and depth at every point of each reach, for smoothing once all the reaches are laid out
  const runs = [];                   // { P, at: distance along (m) of each point, v, dep, from, to: its end nodes, segs: [segment, point] }
  /** Is a lake the water all the way from a to b? The grid's nodes may say so where the ground between them
   *  stands out of it, or the lake is only a few inches deep: there the channel has to be dug on through. */
  const overLake = (a, b) => {
    const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz) || 1, m = Math.ceil(len / 2), w = Math.max(a.w, b.w) * 0.7;
    for (let q = 0; q <= m; q++) for (let side = -1; side <= 1; side++) {
      const x = a.x + dx * q / m - dz / len * w * side, z = a.z + dz * q / m + dx / len * w * side, L = lakeCellAt(x, z);
      if (!(Math.abs(L - a.L) < 0.1 && Math.abs(L - b.L) < 0.1 && height(x, z) < L - 0.6 && inLake({ x0, z0, n: N, lakeCell }, x, z) > BRIM)) return false;
    }
    return true;
  };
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
    // (the ends, which that leaves long, cut up too, so that the level can follow the land there)
    P = P.flatMap((b, i) => {
      const a = P[i - 1], m = a ? Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 6) : 1;
      return Array.from({ length: m }, (_, q) => {
        const t = (q + 1) / m;
        return q === m - 1 ? b : { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, L: a.L + (b.L - a.L) * t, w: a.w + (b.w - a.w) * t, lake: a.lake && b.lake };
      });
    });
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
    // out of a lake the water keeps the lake's level until it is over the rim (smoothing the line had it
    // falling away before that, with the lake standing over it)
    for (let i = 0, L = NaN, past = 0, out = 0; i < n; i++) {
      const here = lakeCellAt(P[i].x, P[i].z);
      if (!Number.isNaN(here)) { L = here; past = out = 0; } else if (i) { past += Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z); out++; }
      if (past > 4 && out > 1) L = NaN;
      if (P[i].L <= L) { P[i].L = L; P[i].held = true; }
    }
    // into a lake: down to its level by the time the stream is over its water (the routing grid only had it
    // there at the next node, so it ran on out over the lake between banks of its own)
    for (let i = 1; i < n; i++) {
      const L = lakeCellAt(P[i].x, P[i].z);
      if (P[i].L > L && height(P[i].x, P[i].z) < L - 0.1) {
        // evenly over the last 40 m, but for the reach's start, which others share; down a steep shore as the land goes
        let u = i, d = 0;
        while (u > 0 && d < 40 && !P[u - 1].lake && !P[u - 1].held) { u--; d += Math.hypot(P[u + 1].x - P[u].x, P[u + 1].z - P[u].z); }
        const g = Math.max((P[u].L - L) / Math.max(d, 1), 0.02);
        P[i].L = L;
        if (g < 0.2) for (let q = i - 1, b = 0; q > u; q--) { b += Math.hypot(P[q + 1].x - P[q].x, P[q + 1].z - P[q].z); P[q].L = Math.min(P[q].L, L + b * g); }
        else for (let q = u + 1; q < i; q++) P[q].L = Math.min(P[q].L, P[q - 1].L, Math.max(height(P[q].x, P[q].z) + 0.15, L));
      }
      P[i].L = Math.min(P[i].L, P[i - 1].L);
    }
    if (H[pts[pts.length - 1]] < 0) P = toSea(P, height);
    const first = segs.length / SEG;
    const run = { P, from: pts[0], to: pts[pts.length - 1], segs: [] };
    runs.push(run);
    for (let s = 0; s < P.length - 1; s++) {
      const a = P[s], b = P[s + 1];
      if (overLake(a, b)) continue;                    // across a lake the lake is the water
      const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const slope = Math.max(a.L - b.L, 0) / len;
      const dep = depthOf((a.w + b.w) / 2, slope);
      run.segs.push(segs.length / SEG, s);
      segs.push(a.x, a.z, a.L, a.w, b.x, b.z, Math.min(b.L, a.L), b.w, dep, speedOf(slope), reachNo, -1, dep, speedOf(slope));
    }
    findFalls(first, segs.length / SEG);
  });
  smoothRuns(runs, segs);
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

  const plan = { x0, z0, n: N, cells: C, segs: segArr, start, items, lakeCell, fill, falls: new Float32Array(falls), rimOf: null, rims: null, nearRim: null };
  raiseRims(plan, height);
  return {
    ...plan,
    stats: { lakes: kept, hollowsFilled: lakes.length - kept, reaches: reaches.length, segments: S, falls: falls.length / FALL },
    debug: { H, F, area, lakeId, lakeLevel },
  };
}

/** The routing grid only knows the land at its nodes: between them a lake's rim may dip under the water,
 *  and a river close by may have cut into it. Finds how far the ground must be raised along each lake's
 *  outline to hold its water: `rimOf` gives for each grid edge (2 a node: toward +x, toward +z) its row of
 *  RIM heights in `rims` (-1: none), `nearRim` the squares close enough to one to be raised by it. */
function raiseRims(plan, height) {
  const { x0, z0, n: N, lakeCell } = plan;
  const rimOf = new Int32Array(N * N * 2).fill(-1), nearRim = new Uint8Array(N * N), rows = [];
  const { at } = riverQuery(plan);
  const edge = (k, along, across) => {               // between square k and the one before it (`across` nodes back)
    const a = lakeCell[k], b = lakeCell[k - across];
    if (a === b || (Number.isNaN(a) && Number.isNaN(b))) return;
    const L = Number.isNaN(a) ? b : Number.isNaN(b) ? a : Math.max(a, b);
    const x = x0 + (k % N) * GRID, z = z0 + ((k / N) | 0) * GRID, need = [];
    let any = false;
    for (let q = 0; q < RIM; q++) {
      const d = q / (RIM - 1) * GRID, px = along ? x : x + d, pz = along ? z + d : z;
      need.push(Math.max(L + FREEBOARD - at(px, pz, height(px, pz)).h, 0));
      if (need[q] > 0) any = true;
    }
    if (!any) return;
    rimOf[k * 2 + along] = rows.length / RIM;
    // each the most needed within 1.5 m, so nothing between two of them is missed
    for (let q = 0; q < RIM; q++) rows.push(Math.max(need[Math.max(q - 1, 0)], need[q], need[Math.min(q + 1, RIM - 1)]));
    const i = k % N, j = (k / N) | 0;
    for (let J = Math.max(j - 2, 0); J <= Math.min(j + 1 + along, N - 1); J++) for (let I = Math.max(i - 2, 0); I <= Math.min(i + 2 - along, N - 1); I++) nearRim[J * N + I] = 1;
  };
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { const k = j * N + i; edge(k, 0, N); edge(k, 1, 1); }
  plan.rimOf = rimOf; plan.nearRim = nearRim; plan.rims = new Float32Array(rows);
}

/** A reach that ends in the sea, made to meet it: the water comes down to sea level by the time the land
 *  does (the routing grid is too coarse for that: it left the river standing over the beach, or cut off
 *  short of it), and from there the channel runs on a little way under the sea, spreading and shoaling
 *  until it is lost in the bed. Gives the reach's points `sea`: how far past the shore they lie (m,
 *  negative before it). */
function toSea(P, height) {
  // on out over the sea bed, turning down its slope
  {
    const n = P.length;
    let { x, z, w } = P[n - 1], dx = x - P[n - 2].x, dz = z - P[n - 2].z, l = Math.hypot(dx, dz) || 1;
    dx /= l; dz /= l;
    for (let k = 0; k < 5 && height(x, z) > -2.5; k++) {
      const gx = height(x - 6, z) - height(x + 6, z), gz = height(x, z - 6) - height(x, z + 6), gl = Math.hypot(gx, gz) || 1;
      dx = dx * 0.6 + gx / gl * 0.4; dz = dz * 0.6 + gz / gl * 0.4; l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      x += dx * 7; z += dz * 7;
      P.push({ x, z, L: 0, w, lake: false });
    }
  }
  // the last stretch in short steps, so the shore can be found closely
  const Q = [];
  let left = 0;
  for (let i = P.length - 1; i >= 0; i--) {
    Q.push(P[i]);
    if (!i) break;
    const a = P[i], b = P[i - 1], len = Math.hypot(a.x - b.x, a.z - b.z);
    if (left < 90 && Math.min(a.L, b.L) < 3 && !a.lake && !b.lake) {
      const m = Math.ceil(len / 4);
      for (let k = 1; k < m; k++) { const t = k / m; Q.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, L: a.L + (b.L - a.L) * t, w: a.w + (b.w - a.w) * t, lake: false, held: a.held && b.held }); }
    }
    left += len;
  }
  P = Q.reverse();
  const n = P.length;
  let s = n - 1;
  while (s > 1 && !P[s - 1].lake && height(P[s - 1].x, P[s - 1].z) < 0.15) s--;
  P[s].sea = 0;
  for (let i = s + 1; i < n; i++) P[i].sea = P[i - 1].sea + Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z);
  for (let i = s - 1; i >= 0; i--) P[i].sea = P[i + 1].sea - Math.hypot(P[i].x - P[i + 1].x, P[i].z - P[i + 1].z);
  for (let i = s; i < n; i++) P[i].L = 0;
  // before the shore it comes down evenly over the last 60 m (where it starts nearer than that, from its
  // start, which other reaches share); down a steep coast it comes as it is
  let u = s;
  while (u > 0 && P[u].sea > -60 && !P[u].lake && !P[u].held) u--;
  const g = Math.max(P[u].L / Math.max(-P[u].sea, 1), 0.03);
  if (g < 0.2) for (let i = u + 1; i < s; i++) P[i].L = Math.min(P[i].L, -P[i].sea * g);
  for (const p of P) p.w *= 1 + 0.9 * smooth(-14, 30, p.sea);
  return P;
}

/** The current (m/s) down a slope: ~1 m/s at 1 in 40. */
const speedOf = (slope) => Math.min(0.2 + 5 * Math.sqrt(slope), 2.4);
/** The depth in mid-stream: over falls and cascades the water runs thin. */
const depthOf = (w, slope) => (0.3 + 0.16 * w) * (1 - 0.75 * smooth(0.12, 0.45, slope));

/** Speed and depth that change gradually down the river. Taken segment by segment they jump (the level
 *  comes down in ledges), and the white water, which follows the speed, was cut off square at every ledge.
 *  Water gathers speed only just before a drop and carries it well past the foot of it, so the slope that
 *  counts at a point is mostly the slope upstream. */
function smoothRuns(runs, segs) {
  const UP = 7, DOWN = 2.5, THIN = 2;             // m: how far the slope upstream and down, and the depth about, are felt
  for (const r of runs) {
    const { P } = r, n = P.length;
    const at = r.at = new Float64Array(n), slope = new Float64Array(n), v = r.v = new Float64Array(n), dep = r.dep = new Float64Array(n);
    for (let i = 1; i < n; i++) {
      at[i] = at[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z);
      slope[i - 1] = Math.max(P[i - 1].L - P[i].L, 0) / (at[i] - at[i - 1] || 1);
    }
    for (let i = 0; i < n; i++) {
      let w = 0, s = 0, wd = 0, d = 0;
      for (let dir = -1; dir <= 1; dir += 2) for (let k = dir < 0 ? i - 1 : i; k >= 0 && k < n - 1; k += dir) {
        // segment k, whole: the kernel's integral over it (exact, so uneven points don't show)
        const near = dir < 0 ? at[i] - at[k + 1] : at[k] - at[i], far = near + at[k + 1] - at[k];
        if (near > 6 * UP) break;
        const R = dir < 0 ? UP : DOWN;
        const a = R * (Math.exp(-near / R) - Math.exp(-far / R)), b = Math.exp(-near / THIN) - Math.exp(-far / THIN);
        w += a; s += a * Math.min(slope[k], 0.25);      // (a sheer fall counts no more than a steep cascade)
        wd += b; d += b * depthOf((P[k].w + P[k + 1].w) / 2, slope[k]);
      }
      v[i] = speedOf(w > 0 ? s / w : 0); dep[i] = wd > 0 ? d / wd : depthOf(P[i].w, 0);
    }
    // at the sea: slowing as it comes up against it, and the channel shoaling away beyond the shore
    const far = P[n - 1].sea;
    if (far !== undefined) for (let i = 0; i < n; i++) {
      v[i] += (0.2 - v[i]) * smooth(-25, 8, P[i].sea);
      dep[i] *= 1 - smooth(0, Math.max(far, 6), P[i].sea);
    }
    // slowing into a lake, and setting off slowly out of one
    for (let i = 0; i < n - 1; i++) {
      if (P[i].lake === P[i + 1].lake) continue;
      const c = P[i].lake ? i : i + 1;
      for (let k = 0; k < n; k++) v[k] += (0.2 - v[k]) * Math.exp(-Math.abs(at[k] - at[c]) / 5);
    }
  }
  // where reaches meet they agree: each is eased over its last few metres to their mean there, the bigger counting more
  const meet = new Map();
  for (const r of runs) for (const end of [0, r.P.length - 1]) {
    const node = end ? r.to : r.from, w = r.P[end].w ** 2;
    let m = meet.get(node);
    if (!m) meet.set(node, m = { w: 0, v: 0, dep: 0 });
    m.w += w; m.v += w * r.v[end]; m.dep += w * r.dep[end];
  }
  for (const r of runs) {
    const { at, v, dep } = r, n = v.length, len = at[n - 1], a = meet.get(r.from), b = meet.get(r.to);
    const va = a.v / a.w - v[0], vb = b.v / b.w - v[n - 1], da = a.dep / a.w - dep[0], db = b.dep / b.w - dep[n - 1];
    const R = Math.min(12, len);
    for (let i = 0; i < n; i++) {
      const ka = 1 - smooth(0, R, at[i]), kb = 1 - smooth(0, R, len - at[i]);
      v[i] += va * ka + vb * kb; dep[i] += da * ka + db * kb;
    }
    for (let q = 0; q < r.segs.length; q += 2) {
      const o = r.segs[q] * SEG, i = r.segs[q + 1];
      segs[o + 8] = dep[i]; segs[o + 12] = dep[i + 1]; segs[o + 9] = v[i]; segs[o + 13] = v[i + 1];
    }
  }
}

/** How far (x, z) lies within a lake's squares (m, up to GRID; 0 outside): its outline is where its rim stands. */
function inLake({ x0, z0, n: N, lakeCell }, x, z) {
  const u = (x - x0) / GRID, v = (z - z0) / GRID, i = Math.floor(u), j = Math.floor(v);
  if (i < 1 || j < 1 || i >= N - 2 || j >= N - 2) return 0;
  const L = lakeCell[j * N + i];
  if (Number.isNaN(L)) return 0;
  let d = 1;
  for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
    if (lakeCell[(j + b) * N + i + a] === L) continue;
    const ex = a < 0 ? u - i : a > 0 ? i + 1 - u : 0, ez = b < 0 ? v - j : b > 0 ? j + 1 - v : 0;
    d = Math.min(d, Math.sqrt(ex * ex + ez * ez));
  }
  return d * GRID;
}

/** What the water does at one spot. Reuses one object. */
export function riverQuery(plan) {
  const { x0, z0, n: N, cells: C, segs, start, items, lakeCell, fill, falls, rimOf, rims, nearRim } = plan;
  // h: the shaped land; lake: a lake's level here (NaN: none); river: the nearest channel's water level
  // (NaN: none near), near: how far outside its water's edge (m, negative in it), width: its width; depth: the deepest
  // water standing here (negative: how far above it); bank: 0..1, the wet gravel at the water's edge;
  // fx, fz: the current (m/s); fall: 1 on a waterfall (its water is drawn apart, waterfalls.js);
  // pool: 0..1, how near the churning heart of a plunge pool; lip: the river's level where it comes up to
  // and over a fall's lip (NaN: nowhere near one), past: how far beyond that lip (m, negative: before it);
  // spray: 0..1, rock and ground a fall keeps wet
  // under, poolUnder: the lowest lake's level, and a plunge pool's, where its surface runs on out of sight into the ground here (NaN: none)
  const out = { h: 0, lake: NaN, river: NaN, near: 1e9, width: 0, depth: -1e9, bank: 0, fx: 0, fz: 0, fall: 0, pool: 0, lip: NaN, past: 0, spray: 0, under: NaN, poolUnder: NaN };

  /** The node grid's value at (x, z), bilinear. */
  function bilinear(A, x, z) {
    const u = (x - x0) / GRID, v = (z - z0) / GRID;
    const i = Math.floor(u), j = Math.floor(v);
    if (i < 0 || j < 0 || i >= N - 1 || j >= N - 1) return 0;
    const fu = u - i, fv = v - j, k = j * N + i;
    return (A[k] * (1 - fu) + A[k + 1] * fu) * (1 - fv) + (A[k + N] * (1 - fu) + A[k + N + 1] * fu) * fv;
  }
  /** The level of the lake whose water lies at (x, z). Just outside a lake it is given too where the ground
   *  (h) stands above it: the water's surface runs on out of sight under the bank, so that coarse tiles
   *  meet the shore without a gap. Never over lower ground, where it would hang in the air. */
  function lakeAt(x, z, h, margin) {
    const i = Math.floor((x - x0) / GRID), j = Math.floor((z - z0) / GRID);
    if (i < 1 || j < 1 || i >= N - 2 || j >= N - 2) return NaN;
    const here = lakeCell[j * N + i];
    if (here >= h) return here;
    let best = NaN;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const L = lakeCell[(j + b) * N + i + a];
      if (!(L < h)) continue;
      const ex = Math.max(x0 + (i + a) * GRID - x, x - x0 - (i + a + 1) * GRID, 0), ez = Math.max(z0 + (j + b) * GRID - z, z - z0 - (j + b + 1) * GRID, 0);
      if (ex > margin || ez > margin) continue;
      if (!(L <= best)) best = L;
      if (!(L >= out.under)) out.under = L;            // two lakes meet under this bank: the lower one's level too
    }
    return best;
  }
  /** How far the ground is raised here to close a gap in a lake's rim (m). */
  function rimAt(x, z) {
    const u = (x - x0) / GRID, v = (z - z0) / GRID, i = Math.floor(u), j = Math.floor(v);
    if (i < 1 || j < 1 || i >= N - 2 || j >= N - 2 || !nearRim[j * N + i]) return 0;
    let up = 0;
    for (let J = j - 1; J <= j + 2; J++) for (let I = i - 1; I <= i + 2; I++) for (let along = 0; along < 2; along++) {
      const row = rimOf[(J * N + I) * 2 + along];
      if (row < 0) continue;
      const t = Math.min(Math.max(along ? v - J : u - I, 0), 1);
      const dx = (u - I - (along ? 0 : t)) * GRID, dz = (v - J - (along ? t : 0)) * GRID;
      const q = t * (RIM - 1), q0 = Math.min(Math.floor(q), RIM - 2), o = row * RIM + q0;
      const r = rims[o] + (rims[o + 1] - rims[o]) * (q - q0);
      const y = r * (1 - smooth(1.5, Math.min(4 + 5 * r, 20), Math.sqrt(dx * dx + dz * dz)));
      if (y > up) up = y;
    }
    return up;
  }

  /** `h`: the bare land's height here; `margin`: how far (m) past its shore a lake's level is still given,
   *  under the ground. Fills out.h (the shaped land) and the water. */
  function at(x, z, h, margin = 3) {
    out.lake = NaN; out.river = NaN; out.near = 1e9; out.width = 0; out.depth = -1e9; out.bank = 0; out.fx = 0; out.fz = 0; out.fall = 0; out.pool = 0;
    out.lip = NaN; out.past = 0; out.spray = 0; out.under = NaN; out.poolUnder = NaN;
    // the fall whose lip is close by, if any
    let nf = -1, nfD = 18 * 18;
    for (let f = 0; f < falls.length; f += FALL) {
      const dx = x - falls[f], dz = z - falls[f + 1], d2 = dx * dx + dz * dz;
      if (d2 < nfD) { nfD = d2; nf = f; }
    }
    nfD = Math.sqrt(nfD);
    h += bilinear(fill, x, z);
    const h1 = h;
    let held = h;                  // the land as it stood before the streams cut into it
    let bestFall = -1, rim = nearRim ? rimAt(x, z) : 0;
    // channels: each reach shapes the land from its own nearest point only (were every stretch of it
    // to have a say, the low stretches below a fall would cut notches beside it); where different
    // reaches meet, the deepest cut wins, and the water's level and current are blended from them.
    // Banks built up over a dip are blended too, nearly all from the closest reach: another one further
    // off, which wouldn't build there, mustn't leave a gap in them with the water standing over it
    const ci = Math.floor((x - x0) / CELL), cj = Math.floor((z - z0) / CELL);
    if (ci >= 0 && cj >= 0 && ci < C && cj < C) {
      const k = cj * C + ci;
      const h0 = held = h;
      // under a lake's water a stream at its level builds no banks: they would dam its own mouth
      const li = Math.floor((x - x0) / GRID), lj = Math.floor((z - z0) / GRID), lakeL = lakeCell[lj * N + li];
      // (but near its outline they stay, the more so the deeper the land lies there: they hold the lake in)
      const brim = lakeL > h0 ? Math.min(0.5 * (lakeL - h0), BRIM - 5) : 0;
      const drowned = lakeL > h0 ? smooth(0, 0.3, lakeL - h0) * smooth(brim, brim + 5, inLake(plan, x, z)) : 0;
      let wSum = 0, lSum = 0, cut = 0, up = 0, upW = 0, fx = 0, fz = 0, best = 1e9, bestW = 1, own = 0, ownL = NaN, cutL = 0;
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
        let dep = segs[o + 8] + (segs[o + 12] - segs[o + 8]) * t;
        const u = d / hw;
        if (ff >= 0) dep = 0.22;
        else if (nf >= 0 && Math.abs(L - falls[nf + 2]) < 0.4) dep = 0.22 + (dep - 0.22) * smooth(1, 9, nfD);   // shoaling toward a lip
        const target = u < 1 ? Lc - dep * (1 - u * u) : Lc + Math.min((d - hw) * 0.55, 1.2 + (d - hw) * 0.25);
        let b = 1 - smooth(hw + 1, hw + reach, d);
        // no banks built out into the sea, but for just what holds a stream that runs along a cliff over it
        if (target > h0) b *= Math.max(smooth(-2, 1.5, h0), smooth(2, 4, L) * (1 - smooth(hw + 2, hw + 6, d))) * (ff >= 0 ? 1 : smooth(0, 0.5, L));
        if (target > h0 && drowned > 0) b *= 1 - drowned * (1 - smooth(0.02, 0.25, L - lakeL));
        // nor beyond the lip of a fall that another stream joins at
        if (target > h0 && ff < 0 && nf >= 0 && nfD < (falls[nf + 5] <= 0 && h0 < 0.5 ? 40 : falls[nf + 6] + 4) && L > falls[nf + 2] - 0.4) {
          const ax = x - falls[nf], az = z - falls[nf + 1], ux = falls[nf + 14], uz = falls[nf + 15], w = falls[nf + 6];
          b *= 1 - smooth(0, 1.5, ax * ux + az * uz - 4 * smooth(w * 0.7, w + 1, Math.abs(az * ux - ax * uz)));      // (beside the falling water a little further on)
        }
        let shaped = h0 + (target - h0) * b;
        if (ff >= 0 && past > 0) shaped = Math.min(shaped, h0) - 0.4 * (1 - smooth(0, hw * 1.3, d)) * smooth(0.5, 2, past);
        // a fall with no pool comes down into its stream, which starts right at the foot of the rock: bed and
        // banks there as anywhere along it (on a slope the ground would fall away from under the water)
        const ahead = ff >= 0 && falls[ff + 11] <= 0 && falls[ff + 5] > 0 ? past - falls[ff + 17] : -1e9;
        if (ahead > -2.5) {
          const lvl = falls[ff + 5], bed = u < 1 ? lvl - 0.35 * (1 - u * u) : lvl + Math.min((d - hw) * 0.55, 1.2 + (d - hw) * 0.25);
          const by = (bed - shaped) * (1 - smooth(hw + 1, hw + Math.min(8 + 1.6 * hw + 0.9 * Math.abs(h0 - lvl), MAX_REACH), d));
          shaped += by > 0 ? by * smooth(-2.5, -1.5, ahead) : by * smooth(0, 1.5, ahead);
        }
        const e = Math.max(d - hw, 0) + 0.4, w = 1 / (e * e * e);
        if (shaped - h0 < cut) { cut = shaped - h0; cutL = Lc; }
        up += Math.max(shaped - h0, 0) * w * b; upW += w * b;
        wSum += w; lSum += L * w;
        if (d - hw < best) { best = d - hw; bestW = hw; bestFall = segs[o + 11]; own = shaped; ownL = ff >= 0 ? NaN : L; }
        const sp = (segs[o + 9] + (segs[o + 13] - segs[o + 9]) * t) / (Math.sqrt(dx * dx + dz * dz) || 1) * (1 - smooth(hw * 0.6, hw + 1, d));   // slack along the banks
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
        h = h0 + cut + (upW > 0 ? up / upW : 0);
        // a lower river's valley doesn't undercut the bed and banks of a stream that runs above it
        if (own > h && ownL > cutL + 0.5) h += (own - h) * (1 - smooth(2, 10, best)) * smooth(0.5, 2, ownL - cutL);
        rim *= smooth(0, 1.5, best);                    // no rim where the stream itself runs out through it
        h += rim;
        out.river = lSum / wSum;
        if (h1 < 0 && out.river > 0) out.river *= Math.max(smooth(-1.2, -0.1, h1), smooth(2, 4, out.river));       // out over the sea bed it is down at the sea
        out.near = best; out.width = 2 * bestW;
        if (best < 0) out.depth = out.river - h;
        out.bank = 1 - smooth(0.6, 2.5 + 0.35 * bestW, best);
        out.fx = fx / wSum; out.fz = fz / wSum;
        out.fall = bestFall >= 0 && best < 4.5 ? 1 : 0;
        if (nf >= 0 && (bestFall * FALL === nf || Math.abs(out.river - falls[nf + 2]) < 0.4)) {
          out.lip = falls[nf + 2];
          out.past = (x - falls[nf]) * falls[nf + 14] + (z - falls[nf + 1]) * falls[nf + 15];
        }
        if (bestFall >= 0) out.bank = 0;                // bare rock beside a fall, no gravel
      } else h += rim;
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
      // (but not a lake's rim, nor the bed and banks of a stream that runs by above it)
      const keep = out.river > lvl ? (1 - smooth(1, 5, out.near)) * smooth(0.5, 2, out.river - lvl) : 0;
      h = rim + Math.min(h - rim, h - rim + (target - h + rim) * (1 - smooth(R, R + 6, d)) * (1 - keep));
      // and its rim holds the water in all round, but where the stream runs out of it
      const lack = lvl + 0.3 - h;
      if (lack > 0 && d > R) {
        const out1 = bestFall < 0 ? smooth(0, 1.5, out.near) : 1;
        h += lack * smooth(R, R + 0.7, d) * (1 - smooth(R + 2.2, R + 3.5 + 2 * lack, d)) * out1;
      }
      const open = h < (lvl + falls[f + 2]) / 2;       // not up at the lip, which may overhang the pool's circle
      if (d < R + 3 && h > lvl && !(lvl >= out.poolUnder)) out.poolUnder = lvl;
      // (nor does it reach out over the lip of the next fall down)
      if (d < R + 1 && open && !(f !== nf && out.past > 0 && Math.abs(out.lip - lvl) < 0.5)) {
        out.lake = Number.isNaN(out.lake) ? lvl : Math.max(out.lake, lvl);
        out.river = NaN;                               // the pool's own level, not the stream's over it
        out.depth = Math.max(out.depth, lvl - h);
        out.bank = Math.max(out.bank, smooth(-0.9, -0.1, lvl - h) * (1 - smooth(0.4, 2, lvl - h)));
      }
      if (d < R && open) {
        // churned where the fall comes down, and pushed out from there
        const dl = Math.sqrt(l2);
        const heart = Math.max(1 - dl / (R * 0.9), 0), sp = 0.4 + 2.2 * heart;
        // …and near the rim, where the river leaves, drawn off into its current
        const off = smooth(R * 0.45, R, d) * (1 - smooth(-0.6, 0.8, out.near));
        out.fx = out.fx * off + lx / (dl || 1) * sp * (1 - off); out.fz = out.fz * off + lz / (dl || 1) * sp * (1 - off);
        out.pool = Math.max(out.pool, heart);
      }
    }
    // lakes: the water lies at the level; the land is as it is, but for gaps closed in the rim
    if (out.poolUnder > h) out.poolUnder = NaN;      // (a later pool cut the rock away that hid it)
    const lake = lakeAt(x, z, h, margin);
    // (past the lip of a fall that drains it there is no more lake)
    const gone = out.past > 0 && out.near < 2.5 && h < lake - 0.4 && Math.abs(out.lip - lake) < 0.5;
    // (nor where a stream already well below it cut through the land that holds it)
    const cutOff = out.river < lake - 0.4 && out.near < 3 && held > lake - 0.15;
    if (!Number.isNaN(lake) && !gone && !cutOff) {
      out.lake = Number.isNaN(out.lake) ? lake : Math.max(out.lake, lake);
      out.depth = Math.max(out.depth, lake - h);
      out.bank = Math.max(out.bank, smooth(-0.9, -0.1, lake - h) * (1 - smooth(0.4, 2.5, lake - h)));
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
