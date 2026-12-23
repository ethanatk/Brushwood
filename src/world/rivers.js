// Streams, rivers and lakes, planned once over the whole island and then asked about spot by spot.
//
// Water can't be decided tile by tile: it has to run downhill all the way to the sea, and a river is
// as big as everything upstream of it. So, as in the RPG's hydro.js, the water is planned first:
//
//  1. The land is sampled on a coarse grid (GRID m) over the whole island.
//  2. The larger rivers are laid out, with their valleys, and the land shaped to them (valleys.js).
//  3. Priority flood from the sea inward: every node learns which neighbour it drains to, and where
//     the land holds a hollow the water fills it to the level it spills over (the filled height).
//  4. Rain is counted downhill (each node passes its own and everything upstream to its receiver).
//     Where enough has gathered there is a channel. Width, depth and speed follow from the catchment and the slope.
//  5. Hollows deep and broad enough are lakes, at their spill level. Small ones are filled in the land.
//  6. Channels become smoothed lines, kept in a spatial index; `at(x, z, h)` cuts the bed and banks
//     into the ground there and says what water lies at that spot.
//
// Deterministic: the same seed gives the same plan on every machine. The plan is plain typed arrays,
// so a worker can make it once and hand it to the page.
import { smooth } from './noise.js';
import { layRocks, ROCK, roundRock } from './rapids.js';
import { createValley, discharge, flood, flowOf, gather, measure, nearestOn, planStems, spline, valleyReach, valleySegs, VSEG, wave, waveLength, whiteOf, widthOf } from './valleys.js';

export const GRID = 24;                // m between nodes of the routing grid
export const SEG = 22;                 // floats per channel segment
export const FALL = 18;                // floats per waterfall
const CELL = 64;                       // m: cells of the channel index
const MIN_AREA = 0.22e6;               // m² of catchment where a stream begins
const LAKE_DEPTH = 1.6;                // m: a hollow at least this deep at its deepest is a lake…
const LAKE_NODES = 5;                  // …and at least this many nodes across; smaller ones are filled
const MAX_REACH = 70;                  // m: farthest a channel reshapes the land beyond its water
const RIM = 17;                        // heights kept along each grid edge of a lake's outline (1.5 m apart, as the finest tiles)
const BRIM = 9;                        // m: how far in from its outline a lake may still need a stream's banks to hold it
const FREEBOARD = 0.35;                // m: how far a lake's rim stands above its water, at the least

/** Plan the water over a square (x0, z0, n nodes a side, GRID apart), from the bare land's heights. made: the island's own { noise, hash }. */
export function planRivers(bare, x0, z0, n, made) {
  const N = n, NN = N * N, span = (N - 1) * GRID, C = Math.ceil(span / CELL);
  const H = new Float32Array(NN);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) H[j * N + i] = bare(x0 + i * GRID, z0 + j * GRID);

  // ---- 2. the larger rivers and their valleys: from here on `height` is the land as they have shaped it
  const T = planStems(H, N, GRID, x0, z0, made, bare), valleys = valleySegs(T.stems);
  const at0 = indexed(valleys.length / VSEG, (s) => {
    const o = s * VSEG;
    return [valleys[o], valleys[o + 1], valleys[o + 6], valleys[o + 7], valleyReach(Math.max(valleys[o + 3], valleys[o + 9]))];
  }, x0, z0, C);
  const worn = { x0, z0, n: N, cells: C, sunk: T.sunk, valleys, vStart: at0.start, vItems: at0.items };
  const shaped = landQuery(worn, made), height = (x, z) => shaped(x, z, bare(x, z));
  for (let k = 0; k < NN; k++) if (H[k] >= 0) H[k] = shaped(x0 + (k % N) * GRID, z0 + ((k / N) | 0) * GRID, H[k]);
  // (a lake that a river runs out of or into keeps its rim, however close by a valley runs: raiseRims sees to it that the land does too.
  // Any other, if a valley has cut into its rim, has drained down to there)
  const fed = new Set();
  for (const s of T.stems) for (const k of [s.nodes[s.nodes.first], s.nodes[s.nodes.last]]) if (!Number.isNaN(T.lakes[k])) fed.add(T.lakes[k]);
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
    const k = j * N + i;
    if (!Number.isNaN(T.lakes[k])) continue;
    for (const q of [k - 1, k + 1, k - N, k + N, k - N - 1, k - N + 1, k + N - 1, k + N + 1]) if (T.lakes[q] + 0.3 > H[k] && fed.has(T.lakes[q])) H[k] = T.lakes[q] + 0.3;
  }
  // the grid's nodes along each of them drain on down it: which (-1: none), and which of its nodes
  const stemOf = new Int32Array(NN).fill(-1), nodeOf = new Int32Array(NN), next = new Int32Array(NN).fill(-1);
  T.stems.forEach((s, id) => s.nodes.forEach((k, q) => {
    if (q === s.nodes.length - 1 && s.end !== 'lake') return;                // (the sea's, or the river's that it joins)
    if (stemOf[k] >= 0 || q < s.nodes.first || q > s.nodes.last) return;
    stemOf[k] = id; nodeOf[k] = q; H[k] = s.L[s.at[q]];
    if (q < s.nodes.last) next[k] = s.nodes[q + 1];
  }));
  // (and so does whatever else had a stream's worth of water: the valleys were laid out for it to come this way)
  for (let k = 0; k < NN; k++) if (next[k] < 0 && H[k] >= 0 && T.area[k] >= MIN_AREA && Number.isNaN(T.lakes[k])) next[k] = T.flood.rcv[k];

  // ---- 3. priority flood from the sea (and the square's edge) inward
  const DI = [1, -1, 0, 0, 1, -1, 1, -1], DJ = [0, 0, 1, -1, 1, 1, -1, -1];
  const drains = flood(H, N, next), { F, rcv } = drains;

  // ---- 5. hollows: group the filled nodes, keep the big deep ones as lakes, fill the rest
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
  // (one that a river runs by, or through, well below it has long since drained and silted up)
  const gone = new Set();
  for (const s of T.stems) for (let i = s.head === 'lake' ? s.rim + 1 : 0; i < s.n; i += 2) {
    const r = Math.ceil((0.5 * widthOf(s.a[i]) + 14) / GRID), ci = Math.floor((s.x[i] - x0) / GRID), cj = Math.floor((s.z[i] - z0) / GRID);
    for (let j = cj - r + 1; j <= cj + r; j++) for (let q = ci - r + 1; q <= ci + r; q++) { const L = lakes[lakeId[j * N + q]]; if (L && L.level > s.L[i] + 0.6 && !(s.head === 'lake' && Math.abs(L.level - s.L[0]) < 0.1)) gone.add(L); }
  }
  for (const L of lakes) {
    const keep = !gone.has(L) && L.deepest >= LAKE_DEPTH && L.members.length >= LAKE_NODES;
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

  // ---- 4. rain counted downhill: area drained through each node (m²)
  const area = gather(H, drains, GRID * GRID);
  for (const s of T.stems) measure(s, (k) => area[k]);

  // ---- 6. channels: from every node with enough water, down to the sea or into a lake
  // reaches run from a source or a junction to the next junction; each is smoothed on its own,
  // its ends kept where they are so the reaches still meet
  const isCh = (k) => k >= 0 && (area[k] >= MIN_AREA || stemOf[k] >= 0) && H[k] >= 0;
  const inflow = new Uint8Array(NN), other = new Uint8Array(NN);       // other: what comes in is of another river, or none laid out
  for (let k = 0; k < NN; k++) if (isCh(k) && rcv[k] >= 0) { inflow[rcv[k]]++; if (stemOf[k] !== stemOf[rcv[k]]) other[rcv[k]] = 1; }
  const reaches = [];
  for (let k = 0; k < NN; k++) {
    if (!isCh(k) || (inflow[k] === 1 && !other[k])) continue;            // a reach starts at a source (0 in) or a junction (2+)
    const pts = [k];
    let c = k;
    while (true) {
      const r = rcv[c];
      if (r < 0) break;
      pts.push(r);
      if (!isCh(r) || H[r] < 0 || inflow[r] !== 1 || other[r]) break;   // the sea, or a junction: the next reach takes over
      c = r;
    }
    if (pts.length > 1) reaches.push(pts);
  }

  // segments: [x0, z0, level0, half-width0, x1, z1, level1, half-width1, depth0, speed0, reach, fall (-1: none),
  //            depth1, speed1, bend0, bend1 (valleys.js `measure`), white0, white1, along0, along1 (how far down it is, counted in half-widths as it goes), waves0, waves1 (counted)]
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
        let R = lvl <= 0 ? 0 : Math.min(2.2 + 1.1 * hw + 0.12 * (lipL - lvl), 11 + 0.8 * Math.max(hw - 6, 0)), pl = lvl, px = land.x, pz = land.z;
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
      if (!(Math.abs(L - a.L) < 0.1 && Math.abs(L - b.L) < 0.1 && height(x, z) + between(fill, x, z) < L - 0.6 && inLake({ x0, z0, n: N, lakeCell }, x, z) > BRIM)) return false;
    }
    return true;
  };
  /** A grid's value at (x, z), bilinear. */
  const between = (A, x, z) => { const u = (x - x0) / GRID, v = (z - z0) / GRID, i = Math.floor(u), j = Math.floor(v), k = j * N + i, fu = u - i, fv = v - j; return (A[k] * (1 - fu) + A[k + 1] * fu) * (1 - fv) + (A[k + N] * (1 - fu) + A[k + N + 1] * fu) * fv; };
  const halfW = (a) => 0.5 * widthOf(a, 0.06);
  /** Where a node's water is: on a laid-out river's own line, or at the node. */
  const spotOf = (c) => { const s = T.stems[stemOf[c]]; if (!s) return { x: x0 + (c % N) * GRID, z: z0 + ((c / N) | 0) * GRID }; const k = s.at[nodeOf[c]]; return { x: s.x[k], z: s.z[k] }; };
  /** A point t of the way from a to b. */
  const mixed = (a, b, t) => { const o = { lake: a.lake && b.lake }; for (const k in a) if (typeof a[k] === 'number') o[k] = a[k] + ((b[k] ?? a[k]) - a[k]) * t; return o; };
  reaches.forEach((pts, reachNo) => {
    const own = T.stems[stemOf[pts[0]]];               // one that has been laid out
    let P;
    if (own) {
      const e = pts[pts.length - 1], on = stemOf[e] === stemOf[pts[0]] && nodeOf[e] < own.nodes.last;
      const q0 = nodeOf[pts[0]] === own.nodes.first ? 0 : nodeOf[pts[0]], q1 = on ? nodeOf[e] : own.nodes.length - 1;      // (at its ends, on out into the lake)
      P = [];
      for (let k = own.at[q0]; k <= own.at[q1]; k++) P.push({ x: own.x[k], z: own.z[k], L: own.L[k], w: own.W[k], v: own.V[k], dep: own.D[k], white: own.white[k], bend: own.bend[k], s: own.u[k], ph: own.ph[k], a: own.A[k], lake: Math.abs(lakeCellAt(own.x[k], own.z[k]) - own.L[k]) < 0.1 });
      if (P.length < 2) return;                         // (it had met the sea, or the river it joins, before it came here)
    } else {
    P = pts.map((c) => {
      const lk = !Number.isNaN(lakeLevel[c]);
      return { ...spotOf(c), L: Math.max(F[c], 0), w: halfW(area[c]), a: area[c], lake: lk };
    });
    // (into a big river it keeps its own size to the last)
    if (stemOf[pts[pts.length - 1]] >= 0) { P[P.length - 1].w = P[P.length - 2].w; P[P.length - 1].a = P[P.length - 2].a; }
    // bends: three rounds of corner cutting, the ends fixed
    for (let r = 0; r < 3; r++) {
      const Q = [P[0]];
      for (let s = 0; s < P.length - 1; s++) {
        const a = P[s], b = P[s + 1];
        const mix = (t) => mixed(a, b, t);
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
        return q === m - 1 ? b : mixed(a, b, t);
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
    }
    // pools and steps by turns, some six widths apart: the level taken a little further down the stream here and further up it there
    if (!own) {
      const at = [0], L = P.map((p) => p.L), n = P.length, step = 13 * P[n >> 1].w, at0 = made.hash(pts[0], pts.length, 3611);
      for (let i = 1; i < n; i++) at.push(at[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z));
      for (let i = 1, k = 0; i < n - 1; i++) {
        const steep = (L[Math.max(i - 2, 0)] - L[Math.min(i + 2, n - 1)]) / Math.max(at[Math.min(i + 2, n - 1)] - at[Math.max(i - 2, 0)], 1);
        const d = at[i] + 0.13 * step * wave(at0 + at[i] / step) * smooth(0, step * 0.6, Math.min(at[i], at[n - 1] - at[i])) * (1 - smooth(0.12, 0.22, steep));
        while (k < n - 2 && at[k + 1] < d) k++;
        while (k > 0 && at[k] > d) k--;
        P[i].L = Math.min(P[i - 1].L, L[k] + (L[k + 1] - L[k]) * Math.min(Math.max((d - at[k]) / (at[k + 1] - at[k] || 1), 0), 1));
      }
    }
    const n = P.length;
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
    // where a stream comes to a laid-out river it ends at its side, not in the middle of it (that river may have swung over to meet it
    // well before the node where the grid has them meet)
    if (!own) {
      let big = null, k = 0, end = -1;
      for (let i = 0; i < P.length && end < 0; i++) for (const s of T.stems) {
        const hit = nearestOn(s, P[i].x, P[i].z);
        if (s.end === 'lake' && hit.k >= s.at[s.nodes.last] - 2) continue;      // (that one has run out into a lake, and this goes on from there)
        if (hit.d < 0.75 * s.W[hit.k] && P[i].L > s.L[hit.k] - 1) { big = s; k = hit.k; end = i; break; }
      }
      if (end >= 0 && end < 2) return;                  // (in it from the start)
      if (big) {
        // …level with it, over its bank and a little way beyond
        P.length = end + 1;
        const n = P.length, L = Math.min(big.L[k], P[n - 1].L), flat = 0.25 * big.W[k] + 9 + 2.5 * P[n - 1].w;
        P[n - 1].L = L;
        for (let i = n - 2, d = 0; i > 0; i--) { d += Math.hypot(P[i + 1].x - P[i].x, P[i + 1].z - P[i].z); if (d > flat) break; P[i].L = Math.min(P[i].L, L + 0.02 * d); }
        if (H[pts[pts.length - 1]] < 0) pts = [pts[0], -1];
      }
    }
    if (H[pts[pts.length - 1]] < 0 || (pts[pts.length - 1] >= 0 && height(P[P.length - 1].x, P[P.length - 1].z) < -0.3)) P = toSea(P, height, mixed);
    const first = segs.length / SEG;
    const run = { P, from: pts[0], to: pts[pts.length - 1], segs: [] };
    runs.push(run);
    for (let s = 0; s < P.length - 1; s++) {
      const a = P[s], b = P[s + 1];
      if (overLake(a, b)) continue;                    // across a lake the lake is the water
      run.segs.push(segs.length / SEG, s);
      segs.push(a.x, a.z, a.L, a.w, b.x, b.z, Math.min(b.L, a.L), b.w, 0, 0, reachNo, -1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);        // (the rest: smoothRuns)
    }
    findFalls(first, segs.length / SEG);
  });
  smoothRuns(runs, segs);
  const segArr = new Float32Array(segs);

  // ---- the index: which segments can reach each CELL-sized square
  const S = segArr.length / SEG, { start, items } = indexed(S, (s) => {
    const o = s * SEG;
    return [segArr[o], segArr[o + 1], segArr[o + 4], segArr[o + 5], Math.max(segArr[o + 3], segArr[o + 7]) + MAX_REACH];
  }, x0, z0, C);

  const plan = { ...worn, segs: segArr, start, items, lakeCell, fill, falls: new Float32Array(falls), rocks: null, rimOf: null, rims: null, nearRim: null };
  raiseRims(plan, bare, made);
  const dry = riverQuery(plan, made);
  plan.rocks = layRocks(segArr, SEG, (x, z) => dry.at(x, z, bare(x, z)), made.hash);
  return {
    ...plan,
    stats: { lakes: kept, hollowsFilled: lakes.length - kept, reaches: reaches.length, segments: S, falls: falls.length / FALL },
    debug: { H, F, area, lakeId, lakeLevel, stems: T.stems, trough: T.trough },
  };
}

/** Which of n things reach each CELL-sized square: thing s runs from (ax, az) to (bx, bz) and reaches r m beyond, boxOf(s) = [ax, az, bx, bz, r]. */
function indexed(n, boxOf, x0, z0, C) {
  const lists = Array.from({ length: C * C }, () => []);
  for (let s = 0; s < n; s++) {
    const [ax, az, bx, bz, r] = boxOf(s);
    const ia = Math.max(0, Math.floor((Math.min(ax, bx) - r - x0) / CELL)), ib = Math.min(C - 1, Math.floor((Math.max(ax, bx) + r - x0) / CELL));
    const ja = Math.max(0, Math.floor((Math.min(az, bz) - r - z0) / CELL)), jb = Math.min(C - 1, Math.floor((Math.max(az, bz) + r - z0) / CELL));
    for (let j = ja; j <= jb; j++) for (let i = ia; i <= ib; i++) lists[j * C + i].push(s);
  }
  const start = new Int32Array(C * C + 1);
  for (let k = 0; k < C * C; k++) start[k + 1] = start[k] + lists[k].length;
  const items = new Int32Array(start[C * C]);
  lists.forEach((l, k) => items.set(l, start[k]));
  return { start, items };
}

/** The land as the larger rivers and the ice have shaped it: (x, z, h) → its height, h being the bare land's. */
function landQuery({ x0, z0, n: N, cells: C, sunk, valleys, vStart, vItems }, made) {
  const shape = createValley(valleys, made);
  return (x, z, h) => {
    const s = spline(sunk, N, GRID, x0, z0, x, z);
    if (s > 0) h = Math.max(h - s, Math.min(h, 0.4));
    const ci = Math.floor((x - x0) / CELL), cj = Math.floor((z - z0) / CELL);
    if (ci < 0 || cj < 0 || ci >= C || cj >= C) return h;
    const k = cj * C + ci;
    return vStart[k + 1] > vStart[k] ? shape(x, z, h, vStart, vItems, k) : h;
  };
}

/** The routing grid only knows the land at its nodes: between them a lake's rim may dip under the water,
 *  and a river close by may have cut into it. Finds how far the ground must be raised along each lake's
 *  outline to hold its water: `rimOf` gives for each grid edge (2 a node: toward +x, toward +z) its row of
 *  RIM heights in `rims` (-1: none), `nearRim` the squares close enough to one to be raised by it. */
function raiseRims(plan, height, made) {
  const { x0, z0, n: N, lakeCell } = plan;
  const rimOf = new Int32Array(N * N * 2).fill(-1), nearRim = new Uint8Array(N * N), rows = [];
  const { at } = riverQuery(plan, made);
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
function toSea(P, height, mixed) {
  // on out over the sea bed, turning down its slope
  {
    const n = P.length;
    let { x, z, w } = P[n - 1], dx = x - P[n - 2].x, dz = z - P[n - 2].z, l = Math.hypot(dx, dz) || 1;
    dx /= l; dz /= l;
    for (let k = 0; k < 5 && height(x, z) > -2.5; k++) {
      const gx = height(x - 6, z) - height(x + 6, z), gz = height(x, z - 6) - height(x, z + 6), gl = Math.hypot(gx, gz) || 1;
      dx = dx * 0.6 + gx / gl * 0.4; dz = dz * 0.6 + gz / gl * 0.4; l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      x += dx * 7; z += dz * 7;
      P.push({ ...P[P.length - 1], x, z, L: 0, w, lake: false });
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
      for (let k = 1; k < m; k++) { const t = k / m; Q.push({ ...mixed(a, b, t), lake: false, held: a.held && b.held }); }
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
      if (P[i].v !== undefined) { v[i] = P[i].v; dep[i] = P[i].dep; continue; }        // (a laid-out river's are known)
      let w = 0, s = 0, wd = 0, d = 0;
      for (let dir = -1; dir <= 1; dir += 2) for (let k = dir < 0 ? i - 1 : i; k >= 0 && k < n - 1; k += dir) {
        // segment k, whole: the kernel's integral over it (exact, so uneven points don't show)
        const near = dir < 0 ? at[i] - at[k + 1] : at[k] - at[i], far = near + at[k + 1] - at[k];
        if (near > 6 * UP) break;
        const R = dir < 0 ? UP : DOWN;
        const a = R * (Math.exp(-near / R) - Math.exp(-far / R)), b = Math.exp(-near / THIN) - Math.exp(-far / THIN);
        w += a; s += a * Math.min(slope[k], 0.25);      // (a sheer fall counts no more than a steep cascade)
        wd += b; d += b * slope[k];
      }
      const Q = discharge(P[i].a), S = w > 0 ? s / w : 0, here = wd > 0 ? d / wd : 0;
      v[i] = Math.min(flowOf(Q, 2 * P[i].w, S).v * 1.3, 3.2);
      dep[i] = flowOf(Q, 2 * P[i].w, here).d * 1.25 * (1 - 0.4 * smooth(0.3, 0.9, here)) + 0.05;       // over falls and cascades the water runs thin
      P[i].white = whiteOf(v[i], dep[i], S);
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
    const { P, at, v, dep } = r, n = v.length, len = at[n - 1], a = meet.get(r.from), b = meet.get(r.to);
    const va = a.v / a.w - v[0], vb = b.v / b.w - v[n - 1], da = a.dep / a.w - dep[0], db = b.dep / b.w - dep[n - 1];
    const R = Math.min(12, len);
    for (let i = 0; i < n; i++) {
      const ka = 1 - smooth(0, R, at[i]), kb = 1 - smooth(0, R, len - at[i]);
      v[i] += va * ka + vb * kb; dep[i] += da * ka + db * kb;
    }
    const u = new Float64Array(n);
    for (let i = 1; i < n; i++) u[i] = u[i - 1] + (at[i] - at[i - 1]) / (P[i].w + 1.2);
    for (let q = 0; q < r.segs.length; q += 2) {
      const o = r.segs[q] * SEG, i = r.segs[q + 1];
      const a = P[i], b = P[i + 1], calm = (k) => smooth(0, 25, Math.min(at[k], len - at[k])) * (P[k].sea === undefined ? 1 : 1 - smooth(-30, 0, P[k].sea));
      segs[o + 8] = dep[i]; segs[o + 12] = dep[i + 1]; segs[o + 9] = v[i]; segs[o + 13] = v[i + 1];
      segs[o + 14] = a.bend ?? 0; segs[o + 15] = b.bend ?? 0;
      segs[o + 16] = (a.white ?? 0) * (0.6 + 0.4 * calm(i)); segs[o + 17] = (b.white ?? 0) * (0.6 + 0.4 * calm(i + 1));
      segs[o + 18] = a.s ?? u[i]; segs[o + 19] = b.s ?? u[i + 1];
      const p0 = a.ph ?? at[i] / waveLength(1.6);
      segs[o + 20] = p0; segs[o + 21] = b.ph ?? p0 + (at[i + 1] - at[i]) / waveLength(1.6);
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
export function riverQuery(plan, made) {
  const { noise } = made, land = landQuery(plan, made);
  const { x0, z0, n: N, cells: C, segs, start, items, lakeCell, fill, falls, rimOf, rims, nearRim, rocks } = plan;
  // h: the shaped land; lake: a lake's level here (NaN: none); river: the nearest channel's water level
  // (NaN: none near), near: how far outside its water's edge (m, negative in it), width: its width; depth: the deepest
  // water standing here (negative: how far above it); bank: 0..1, the wet gravel at the water's edge;
  // fx, fz: the current (m/s); fall: 1 on a waterfall (its water is drawn apart, waterfalls.js);
  // white: 0..1, how much of the surface is broken water; waves: which standing wave this is (counted down the river), wavesPerM: how many to a meter, swell: how high they stand (m; rapids.js);
  // bar: 0..1, the gravel inside a bend;
  // pool: 0..1, how near the churning heart of a plunge pool; lip: the river's level where it comes up to
  // and over a fall's lip (NaN: nowhere near one), past: how far beyond that lip (m, negative: before it);
  // spray: 0..1, rock and ground a fall keeps wet
  // under, poolUnder: the lowest lake's level, and a plunge pool's, where its surface runs on out of sight into the ground here (NaN: none)
  const out = { h: 0, lake: NaN, river: NaN, near: 1e9, width: 0, depth: -1e9, bank: 0, fx: 0, fz: 0, fall: 0, pool: 0, lip: NaN, past: 0, spray: 0, under: NaN, poolUnder: NaN, white: 0, waves: 0, wavesPerM: 0, swell: 0, bar: 0 };

  // which falls lie within 60 m of each square
  const fallsAt = new Map(), none = [];
  for (let f = 0; f < falls.length; f += FALL) {
    const ax = Math.min(falls[f], falls[f + 3], falls[f + 9]), bx = Math.max(falls[f], falls[f + 3], falls[f + 9]), az = Math.min(falls[f + 1], falls[f + 4], falls[f + 10]), bz = Math.max(falls[f + 1], falls[f + 4], falls[f + 10]);
    for (let j = Math.floor((az - 60 - z0) / CELL); j <= Math.floor((bz + 60 - z0) / CELL); j++) for (let i = Math.floor((ax - 60 - x0) / CELL); i <= Math.floor((bx + 60 - x0) / CELL); i++) {
      const k = j * C + i;
      if (!fallsAt.has(k)) fallsAt.set(k, []);
      fallsAt.get(k).push(f);
    }
  }

  // …and which boulders within 26 m
  const rocksAt = new Map();
  for (let k = 0; rocks && k < rocks.length; k += ROCK) {
    for (let j = Math.floor((rocks[k + 1] - 26 - z0) / CELL); j <= Math.floor((rocks[k + 1] + 26 - z0) / CELL); j++) for (let i = Math.floor((rocks[k] - 26 - x0) / CELL); i <= Math.floor((rocks[k] + 26 - x0) / CELL); i++) {
      const c = j * C + i;
      if (!rocksAt.has(c)) rocksAt.set(c, []);
      rocksAt.get(c).push(k);
    }
  }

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
    out.lip = NaN; out.past = 0; out.spray = 0; out.under = NaN; out.poolUnder = NaN; out.white = 0; out.waves = 0; out.wavesPerM = 0; out.swell = 0; out.bar = 0;
    h = land(x, z, h);
    // the fall whose lip is close by, if any
    let nf = -1, nfD = 18 * 18;                     // (m² from the line of its lip, which is as long as the river is wide)
    const close = fallsAt.get(Math.floor((z - z0) / CELL) * C + Math.floor((x - x0) / CELL)) ?? none;
    for (const f of close) {
      const dx = x - falls[f], dz = z - falls[f + 1];
      if (dx > 60 || dx < -60 || dz > 60 || dz < -60) continue;
      const on = dx * falls[f + 14] + dz * falls[f + 15], off = Math.max(Math.abs(dz * falls[f + 14] - dx * falls[f + 15]) - falls[f + 6], 0), d2 = on * on + off * off;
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
      let wSum = 0, lSum = 0, cut = 0, up = 0, upW = 0, fx = 0, fz = 0, best = 1e9, bestW = 1, own = 0, ownL = NaN, cutL = 0, vSum = 0, white = 0;
      // the nearest segment of the reach being looked at (a cell's segments come reach by reach)
      let rNo = -1, rD = 1e9, rO = 0, rT = 0;
      const settle = () => {
        if (rNo < 0) return;
        const o = rO, t = rT, d = rD;
        const ax = segs[o], az = segs[o + 1], dx = segs[o + 4] - ax, dz = segs[o + 5] - az;
        const hw0 = segs[o + 3] + (segs[o + 7] - segs[o + 3]) * t, along = segs[o + 18] + (segs[o + 19] - segs[o + 18]) * t;
        const side = dx * (z - az) - dz * (x - ax) < 0 ? -1 : 1, even = segs[o + 11] >= 0 ? 0 : nf >= 0 ? smooth(3, 14, nfD) : 1;
        // its edges wander
        const hw = hw0 * (1 + even * (0.13 * noise(along / 5.5, rNo * 0.61 + side * 5, 3701) + 0.06 * noise(along / 1.1, rNo * 0.61 + side * 5, 3702)));
        // more than 0 on the outside of a bend, where the water runs deep and fast against a steep bank; the inside is a bar of gravel
        const bend = -side * even * (segs[o + 14] + (segs[o + 15] - segs[o + 14]) * t), inside = Math.max(-bend, 0);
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
        const e0 = d - hw, big = smooth(3.5, 7, hw0), rise = 0.55 + 0.3 * Math.max(bend, 0) * big - 0.44 * inside;
        const bed = dep * (1 - u * u * (1 - big + big * u * u)) * (1 + 0.8 * bend * Math.min(u, 1));
        const over = Math.min(e0 * rise, 1.2 + e0 * 0.25);
        let target = u < 1 ? Lc - bed : Lc + over;
        // a big river's own floodplain lies round it (valleys.js): there only what holds the water in is built up
        if (target > h0 && u >= 1) target = Math.max(h0, Lc + over + (Math.min(e0 * 0.5, 0.45) - over) * big);
        let b = 1 - smooth(hw + 1, hw + reach, d);
        if (target > h0 && big > 0) b *= 1 - big * smooth(hw + 2, hw + 8, d);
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
        const e = Math.max(d - hw, 0) + 0.4, w = hw0 / (e * e * e);       // (where a brook meets a river the river has its way)
        if (shaped - h0 < cut) { cut = shaped - h0; cutL = Lc; }
        up += Math.max(shaped - h0, 0) * w * b; upW += w * b;
        wSum += w; lSum += L * w;
        if (d - hw <= best) { best = d - hw; bestW = hw; bestFall = segs[o + 11]; own = shaped; ownL = ff >= 0 ? NaN : L; }
        // the fastest of it runs toward the outside of a bend; slack along the banks
        const v = (segs[o + 9] + (segs[o + 13] - segs[o + 9]) * t) * (1 - 0.35 * Math.min(u * u, 1)) * (1 + 0.45 * bend * Math.min(u, 1)) * (1 - smooth(hw * 0.6, hw + 1, d)), sp = v / (Math.sqrt(dx * dx + dz * dz) || 1);
        fx += dx * sp * w; fz += dz * sp * w; vSum += v * w;
        white += (segs[o + 16] + (segs[o + 17] - segs[o + 16]) * t) * (1 - 0.45 * smooth(hw * 0.45, hw, d)) * w;
        if (d - hw <= best) { out.waves = segs[o + 20] + (segs[o + 21] - segs[o + 20]) * t; out.wavesPerM = (segs[o + 21] - segs[o + 20]) / (Math.sqrt(dx * dx + dz * dz) || 1); out.bar = inside * big * smooth(0.55, 1, u) * (1 - smooth(hw * 0.1, hw * 0.7 + 1, d - hw)); }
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
        // (over a ledge, or where two streams meet at a step, their levels' mean may lie under the bed: the water runs down over it)
        if (best < 0 && bestFall < 0) out.river = Math.max(out.river, h + 0.12 * smooth(0, -0.6, best));
        out.near = best; out.width = 2 * bestW;
        if (best < 0) out.depth = out.river - h;
        out.bank = 1 - smooth(0.6, 2.5 + 0.35 * bestW, best);
        out.fx = fx / wSum; out.fz = fz / wSum;
        out.white = bestFall >= 0 ? 0 : white / wSum;
        // the water draws out smooth and glassy on its way to the lip of a fall
        // (and, dammed up by the rock, no faster than water runs over a weir)
        if (nf >= 0 && Math.abs(out.river - falls[nf + 2]) < 1) {
          const g = 1 - smooth(1 + 0.15 * bestW, 3 + 0.9 * bestW, nfD), f = Math.sqrt(out.fx * out.fx + out.fz * out.fz), k = f > 2.2 ? 1 + (2.2 / f - 1) * g : 1;
          out.white *= 1 - g; out.fx *= k; out.fz *= k;
        }
        if (best < 0 && out.white > 0.2) {
          const v2 = (out.fx * out.fx + out.fz * out.fz) / 19.6;
          out.swell = Math.min(0.62 * smooth(0.25, 0.85, out.white) * Math.min(v2, 1.1), 0.42 * out.depth) * smooth(0, -0.4 * bestW, best) * smooth(2.5, 6, bestW) * (nf >= 0 ? smooth(5, 16, nfD) : 1);
        }
        const near = best < 0.5 && rocksAt.get(k);
        if (near) for (const r of near) roundRock(rocks, r, out, x, z);
        out.bank = Math.max(out.bank, out.bar);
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
    for (const f of close) {
      const R = falls[f + 11], lx = x - falls[f + 3], lz = z - falls[f + 4], l2 = lx * lx + lz * lz;
      if (l2 > 60 * 60) continue;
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
        out.white = 0; out.swell = 0;
        // churned where the fall comes down (a wide one all along its foot), and pushed out from there
        const side = lz * falls[f + 14] - lx * falls[f + 15], run = Math.max(Math.abs(side) - 0.85 * Math.max(hw - 2.5, 0), 0), fore = lx * falls[f + 14] + lz * falls[f + 15];
        const dl = Math.sqrt(run * run + fore * fore);
        const heart = Math.max(1 - dl / (R * 0.9), 0), sp = 0.4 + 2.2 * heart;
        // …and near the rim, where the river leaves, drawn off into its current
        const off = smooth(R * 0.45, R, d) * (1 - smooth(-0.6, 0.8, out.near));
        out.fx = out.fx * off + lx / Math.max(Math.sqrt(l2), 0.5) * sp * (1 - off); out.fz = out.fz * off + lz / Math.max(Math.sqrt(l2), 0.5) * sp * (1 - off);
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
