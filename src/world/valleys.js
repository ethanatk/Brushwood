// The larger rivers: where they run, how they fall to the sea, and the valleys they have worn for themselves.
//
// An island this small sheds its water every way at once, and no river of it would be more than a stream. Real rivers
// grow by taking their neighbors': cutting back through the lowest pass until the water beyond comes their way. So,
// before rivers.js plans the water (all of it, on its grid):
//
//  1. Captures. The biggest river, and then a second, take in the neighbors that can be had with the least digging,
//     until each has its share of the island (MAINS).
//  2. Stems. Every river with more than STEM of land above it gets a line of its own, from the sea or the river it
//     joins, up to where it is a stream again (or to a lake, and on beyond it).
//  3. The fall of it. A river to the sea runs nearly level at its mouth and steeper and steeper inland, as real ones
//     do; what it still has to come down after that it does in falls and cascades below its source. Long calm
//     stretches and rapids take turns, and in every stretch pools and riffles, some six widths apart.
//  4. The valley: a floodplain as wide as the river's bends, or a gorge where the land stands high on both sides.
//     Its bends are about eleven widths long, and widest where the water is slow.
//  5. How wide, deep and fast it is follows from how much water it carries and how steeply it runs (`flowOf`: Manning).
//
// The same rules of arithmetic as noise.js: only + - * / sqrt and integer hashing.
import { smooth, lerp } from './noise.js';

export const STEM = 0.6e6;             // m² of land above it from which a river has a line of its own
export const VSEG = 13;                // floats per piece of valley (see `valleySegs`)
const MAINS = [0.27, 0.16];            // the shares of the island's rain that the two biggest rivers go after
const STEP = 8;                        // m between the points of a stem, along its valley
const MAX_CUT = 48;                    // m: the deepest a river cuts its valley into the land
const SIDES = 460;                     // m: how far out from the main valley's middle its sides are drawn down with it
const WALL = 210;                      // m: how far beyond its floodplain a valley's sides reach, at most

const clamp = (x, a, b) => Math.min(Math.max(x, a), b);
const len = (x, z) => Math.sqrt(x * x + z * z);
/** x to the 3/5, by Newton's method: the same bits everywhere. */
export function pow35(x) {
  if (x <= 0) return 0;
  const c = x * x * x;
  let y = x < 1 ? 0.3 + 0.7 * x : Math.sqrt(x);
  for (let i = 0; i < 24; i++) { const y4 = y * y * y * y; y -= (y * y4 - c) / (5 * y4); }
  return y;
}
/** A wave, -1 .. 1, once round for every 1 of u: close to a sine. */
export function wave(u) { const f = u - Math.floor(u), t = f < 0.5 ? f * 2 : 2 - f * 2; return 2 * t * t * (3 - 2 * t) - 1; }

/** The water a river carries, m³/s, with so many m² of land above it: a wet coast's river in spring, and as if the island
 *  were a few times its size, or there would be no big rivers on it. */
export const discharge = (area) => { const a = area / 1e6, p = pow35(a); return 8 * p * p; };
/** How wide it runs (m), over a slope of 1 in 1/S: narrower the steeper. */
export function widthOf(area, S = 0.005) {
  let w = 4 * Math.sqrt(discharge(area));
  if (w > 44) w = 44 + (w - 44) * 0.25;
  return w * (1.12 - 0.42 * smooth(0.002, 0.09, S)) + 0.6;
}
/** How deep on average (m) and how fast (m/s) so much water runs in a channel this wide and steep. The bed is rougher the
 *  steeper it is: sand and gravel where it's slow, boulders in the rapids (after Jarrett). */
export function flowOf(Q, W, S) {
  S = Math.max(S, 0.0003);
  const n = 0.03 + 0.055 * Math.sqrt(smooth(0, 0.12, S)) + 0.05 * smooth(0.06, 0.4, S);
  const d = pow35((Q * n) / (W * Math.sqrt(S)));
  return { d, v: Q / (W * d) };
}
/** How white the water is: 0 smooth .. 1 all foam; v and d in its fast middle. */
export const whiteOf = (v, d, S) => Math.max(smooth(0.55, 1.35, v / Math.sqrt(9.81 * Math.max(d, 0.1))) * smooth(1, 2.2, v), 0.85 * smooth(0.03, 0.16, S));

const DI = [1, -1, 0, 0, 1, -1, 1, -1], DJ = [0, 0, 1, -1, 1, 1, -1, -1];

/** How high (m) a big river stands x m from the sea, of the `long` it runs: all but level by its mouth, then riffles and pools, then rapids. */
function graded(x, long) { return 0.0006 * x + 0.0055 * Math.max(x - 0.42 * long, 0) + 0.014 * Math.max(x - 0.72 * long, 0); }
/** …and over the bar at its mouth, the tide being out: how much higher it stands x m from the sea than there (so the surf stays out of it, too). */
function bar(x) { return 1.35 * Math.min(x / 200, 1); }
/** Each node the mean of the nine about it. */
function blur(A, N) {
  const B = A.slice();
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { const k = j * N + i; let s = 0; for (let b = -N; b <= N; b += N) s += B[k + b - 1] + B[k + b] + B[k + b + 1]; A[k] = s / 9; }
}

/** Priority flood from the sea (and the square's edge) inward over heights H: { F: the level the water stands or runs at, at
 *  each node, rcv: the node it drains to (-1: none), order: the nodes from the sea up }. next: nodes that must drain to a given one
 *  (-1: wherever they like). */
export function flood(H, N, next = null) {
  const NN = N * N, F = new Float32Array(NN), rcv = new Int32Array(NN).fill(-1), order = new Int32Array(NN), done = new Uint8Array(NN), heap = new MinHeap(NN);
  for (let k = 0; k < NN; k++) {
    const i = k % N, j = (k / N) | 0;
    if (H[k] < 0 || i === 0 || j === 0 || i === N - 1 || j === N - 1) { F[k] = Math.min(H[k], 0); done[k] = 1; heap.push(k, F[k]); }
  }
  let n = 0;
  while (heap.size) {
    const c = heap.pop();
    order[n++] = c;
    const ci = c % N, cj = (c / N) | 0;
    for (let d = 0; d < 8; d++) {
      const i = ci + DI[d], j = cj + DJ[d];
      if (i < 0 || j < 0 || i >= N || j >= N) continue;
      const k = j * N + i;
      if (done[k] || (next && next[k] >= 0 && next[k] !== c)) continue;
      done[k] = 1; F[k] = Math.max(H[k], F[c]); rcv[k] = c;
      heap.push(k, F[k]);
    }
  }
  return { F, rcv, order: order.subarray(0, n) };
}

/** Rain counted downhill: the m² drained through each node. */
export function gather(H, { rcv, order }, cell) {
  const area = new Float32Array(H.length);
  for (let o = order.length - 1; o >= 0; o--) {
    const c = order[o];
    if (H[c] < 0) continue;
    area[c] += cell;
    if (rcv[c] >= 0) area[rcv[c]] += area[c];
  }
  return area;
}

/** Plan the stems over the grid of bare heights H (N a side, `grid` m apart from x0, z0). noise, hash: the island's own.
 *  height(x, z): the bare land anywhere. Gives the stems: { x, z: the river's own line, ax, az: its valley's, L: its level, fp: half the
 *  floodplain's width, G: 0..1 how much of a gorge, S: how steep, s: m along it, n, nodes: the grid's nodes it runs through, at: which point is at each,
 *  end: 'sea' | 'lake' | { stem, k }, head: 'lake' | 'stream' }. */
export function planStems(H0, N, grid, x0, z0, { noise, hash }, height) {
  const cell = grid * grid, H = Float32Array.from(H0), X = (k) => x0 + (k % N) * grid, Z = (k) => z0 + ((k / N) | 0) * grid;
  let land = 0;
  for (let k = 0; k < H.length; k++) if (H[k] >= 0) land += cell;
  const next = new Int32Array(H.length).fill(-1);      // nodes whose way down is settled
  let f = flood(H, N, next), area = gather(H, f, cell);

  const thru = new Set();                             // the main river's nodes below its lake: it has long since filled or drained whatever lay in its way

  // ---- 1. captures
  const mouths = () => {                              // the sea nodes rivers come out at, the biggest first, and which one each node drains to
    const basin = new Int32Array(H.length).fill(-1), list = [];
    for (const k of f.order) basin[k] = H[k] < 0 || f.rcv[k] < 0 ? k : basin[f.rcv[k]];
    for (let k = 0; k < H.length; k++) if (basin[k] === k && area[k] > 0.5e6) list.push(k);
    return { basin, list: list.sort((a, b) => area[b] - area[a] || a - b) };
  };
  const upMain = () => {                              // the biggest river that comes into each node, from STEM up
    const up = new Int32Array(H.length).fill(-1);
    for (const k of f.order) { const r = f.rcv[k]; if (H[k] >= 0 && r >= 0 && area[k] >= STEM && (up[r] < 0 || area[k] > area[up[r]])) up[r] = k; }
    return up;
  };
  /** Lakes big enough to keep, a river running in at one end and out at the other: their level at each of their nodes (NaN: none). */
  const lakesNow = () => {
    const lakes = new Float32Array(H.length).fill(NaN), seen = new Uint8Array(H.length);
    for (let k0 = 0; k0 < H.length; k0++) {
      if (seen[k0] || f.F[k0] - H[k0] < 0.05 || H[k0] < 0) continue;
      const all = [k0];
      let deep = 0;
      seen[k0] = 1;
      for (let q = 0; q < all.length; q++) {
        const c = all[q], ci = c % N, cj = (c / N) | 0;
        deep = Math.max(deep, f.F[c] - H[c]);
        for (let d = 0; d < 8; d++) {
          const k = (cj + DJ[d]) * N + ci + DI[d];
          if (!seen[k] && H[k] >= 0 && f.F[k] - H[k] >= 0.05 && Math.abs(f.F[k] - f.F[c]) < 0.01) { seen[k] = 1; all.push(k); }
        }
      }
      if (all.length >= 34 && deep >= 3 && f.F[k0] > 14 && !all.some((c) => thru.has(c))) for (const c of all) lakes[c] = f.F[c];
    }
    return lakes;
  };
  /** The river that comes out at a mouth, up to its first lake or till it's a stream: its nodes from the sea up, and m along it. */
  const run = (mouth, up, lakes) => {
    const nodes = [mouth], D = [0];
    for (let k = up[mouth]; k >= 0; k = up[k]) {
      const c = nodes[nodes.length - 1];
      D.push(D[D.length - 1] + len(X(k) - X(c), Z(k) - Z(c))); nodes.push(k);
      if (!Number.isNaN(lakes[k])) break;
    }
    return { nodes, D, long: D[D.length - 1] };
  };
  const links = [], taken = [];
  for (const share of MAINS) {
    // the one with the most water and the longest run to the sea
    const { list } = mouths(), up = upMain(), lakes = lakesNow();
    let mouth = -1, most = 0;
    for (const k of list) {
      if (taken.includes(k) || area[k] < 0.3 * area[list[0]] || up[k] < 0) continue;
      const v = Math.sqrt(area[k]) * (0.25 + Math.min(run(k, up, lakes).long, 2600) / 2600);
      if (v > most) { most = v; mouth = k; }
    }
    if (mouth < 0) continue;
    for (let round = 0; round < 4 && area[mouth] < share * land * 0.92; round++) {
      const link = reach(mouth, mouths().basin, area[mouth], share * land);
      if (!link) break;
      links.push(link);
      link.nodes.forEach((k, q) => { H[k] = Math.min(H[k], link.L[q]); if (q < link.nodes.length - 1) next[k] = link.nodes[q + 1]; });
      const above = upMain()[link.nodes[0]];
      if (above >= 0 && next[above] < 0) next[above] = link.nodes[0];
      f = flood(H, N, next); area = gather(H, f, cell);
    }
    taken.push(mouth);
  }
  /** The best neighbor to take for the river that comes out at `mouth`: { nodes, L: from the neighbor down to it }, or null. */
  function reach(mouth, basin, have, want) {
    const up = upMain(), cost = new Float32Array(H.length).fill(Infinity), bed = new Float32Array(H.length), from = new Int32Array(H.length).fill(-1), heap = new MinHeap(H.length * 4);
    const main = run(mouth, up, new Float32Array(H.length).fill(NaN)), far = Math.min(main.long, 2200);
    main.nodes.forEach((k, q) => { if (q && area[k] > 0.3 * have) { cost[k] = 2600 * Math.max(1 - main.D[q] / far, 0); bed[k] = f.F[k]; heap.push(k, cost[k]); } });      // the further up, the more of it is a big river
    let best = null;
    while (heap.size) {
      const key = heap.top, c = heap.pop();
      if (key > cost[c] + 1e-3) continue;
      if (cost[c] > 4200) break;
      const b = basin[c];
      if (b !== mouth && !taken.includes(b) && area[c] > STEM && f.F[c] > bed[c] + 0.3) {
        const gain = Math.min(area[c], want * 1.25 - have) / 1e6, score = gain / (0.7 + cost[c] / 1000);
        if (!best || score > best.score) best = { c, score };
      }
      const ci = c % N, cj = (c / N) | 0;
      for (let d = 0; d < 8; d++) {
        const i = ci + DI[d], j = cj + DJ[d];
        if (i < 1 || j < 1 || i >= N - 1 || j >= N - 1) continue;
        const k = j * N + i;
        if (H[k] < 2) continue;
        const l = d < 4 ? grid : grid * 1.41421356, y = bed[c] + 0.006 * l, cut = Math.max(f.F[k] - y, 0), fill = Math.max(y - f.F[k], 0);
        const q = cost[c] + l * (1 + (cut / 14) * (cut / 14) + (fill / 3) * (fill / 3));
        if (q < cost[k] - 1e-2) { cost[k] = q; bed[k] = y; from[k] = c; heap.push(k, q); }
      }
    }
    if (!best || best.score < 0.25) return null;
    const nodes = [], L = [];
    for (let k = best.c; k >= 0; k = from[k]) nodes.push(k);
    const a = f.F[nodes[0]] - 0.3, b = f.F[nodes[nodes.length - 1]];
    nodes.forEach((k, q) => L.push(lerp(a, b, q / (nodes.length - 1))));
    return { nodes, L };
  }

  // ---- 2. the main valley, ground down by ice: it and the lake at its head lie low, however high the mountains round them
  const sunk = new Float32Array(H.length);            // m the land is let down
  let trough = null;
  if (taken.length) {
    const lakes = lakesNow(), { nodes, D, long } = run(taken[0], upMain(), lakes), last = nodes.length - 1, head = nodes[last], lake = !Number.isNaN(lakes[head]);
    if (long > 700) {
      const down = nodes.map((k, q) => Math.max(f.F[k] - graded(D[q], long) - bar(D[q]) - (8 + 8 * D[q] / long), 0));
      for (let r = 0; r < 40; r++) for (let q = 1; q < last; q++) down[q] = Math.max(0.5 * down[q] + 0.25 * (down[q - 1] + down[q + 1]), 0);
      const most = down[last], src = new Map();
      nodes.forEach((k, q) => src.set(k, down[q]));
      if (lake) for (let k = 0; k < H.length; k++) if (Math.abs(lakes[k] - lakes[head]) < 0.01 && len(X(k) - X(head), Z(k) - Z(head)) < 1500) src.set(k, most);
      const R = Math.round(SIDES / grid), w = new Float32Array(H.length), v = new Float32Array(H.length), near = new Float32Array(H.length).fill(1e9);
      for (const [k, s] of src) {
        const ci = k % N, cj = (k / N) | 0;
        for (let j = Math.max(cj - R, 0); j <= Math.min(cj + R, N - 1); j++) for (let i = Math.max(ci - R, 0); i <= Math.min(ci + R, N - 1); i++) {
          const d2 = ((i - ci) * (i - ci) + (j - cj) * (j - cj)) * cell, q = j * N + i, g = 1 / (d2 + 900);
          w[q] += g * g; v[q] += g * g * s;
          if (d2 < near[q]) near[q] = d2;
        }
      }
      for (let q = 0; q < H.length; q++) if (w[q] > 0) sunk[q] = (v[q] / w[q]) * (1 - smooth(70, SIDES, Math.sqrt(near[q])));
      for (let r = 0; r < 2; r++) blur(sunk, N);
      for (let q = 0; q < H.length; q++) if (H[q] >= 0) H[q] = Math.max(H[q] - sunk[q], Math.min(H[q], 0.4));
      const k0 = clamp((0.6 * (f.F[head] - most)) / graded(long, long), 1, 5);
      nodes.forEach((k, q) => { if (q && q < last - 1) H[k] = Math.min(H[k], k0 * graded(D[q], long) + bar(D[q]) + 1); });
      f = flood(H, N, next); area = gather(H, f, cell);
      trough = { long, most };
      nodes.forEach((k, q) => { if (q < last) thru.add(k); });
    }
  }

  const lakes = lakesNow(), ground = (x, z) => height(x, z) - spline(sunk, N, grid, x0, z0, x, z);

  // ---- 3. stems, the bigger first, so that whatever joins one finds it there
  const up = upMain(), on = new Map(), stems = [], todo = [], into = [];         // todo: [the node it ends at, the first above that]
  for (const m of mouths().list) if (up[m] >= 0) todo.push([m, up[m]]);
  const kids = new Map();
  /** From a lake's node out to where it's deep: the nodes on the way. */
  const deeper = (k) => {
    const way = [];
    while (!Number.isNaN(lakes[k]) && lakes[k] - H[k] < 3 && way.length < 6) {
      let best = k;
      for (let d = 0; d < 8; d++) { const q = k + DJ[d] * N + DI[d]; if (lakes[q] === lakes[k] && H[q] < H[best]) best = q; }
      if (best === k) break;
      way.push(k = best);
    }
    return way;
  };
  for (const k of f.order) { const r = f.rcv[k]; if (r >= 0 && H[k] >= 0 && area[k] >= STEM && up[r] !== k) { if (!kids.has(r)) kids.set(r, []); kids.get(r).push(k); } }
  for (let q = 0; q < todo.length; q++) {
    // up from its end to where it is only a stream
    const [end, first] = todo[q], line = [end];
    for (let k = first; k >= 0; k = up[k]) line.push(k);
    line.reverse();
    // in pieces, between lakes
    for (let a = 0; a < line.length - 1;) {
      while (a < line.length - 1 && !Number.isNaN(lakes[line[a]]) && !Number.isNaN(lakes[line[a + 1]])) a++;
      let b = a + 1;
      while (b < line.length - 1 && Number.isNaN(lakes[line[b]])) b++;
      if (b < line.length && b - a >= 3) {
        // from well out in the one to well out in the other: near its shore a lake may be too shallow, or cut off by the ground between the nodes
        const out = deeper(line[a]).reverse(), on = deeper(line[b]), nodes = [...out, ...line.slice(a, b + 1), ...on];
        nodes.first = out.length; nodes.last = nodes.length - 1 - on.length;
        into.push(nodes);
      }
      a = b;
    }
    for (const k of line) if (k !== end || first === up[end]) for (const s of kids.get(k) ?? []) todo.push([k, s]);      // (what else comes in at its end is the other's to tell)
  }
  for (const nodes of into) {
    const s = stem(nodes);
    if (!s) continue;
    s.id = stems.length;
    stems.push(s);
    nodes.forEach((k, q) => { if (!on.has(k) && q >= nodes.first && q <= nodes.last) on.set(k, { stem: s, k: s.at[q] }); });
  }

  // ---- 4, 5. one river's line, levels and valley
  function stem(nodes) {
    const last = nodes.length - 1, A = nodes.map((k) => Math.max(area[k], STEM * 0.8));
    for (let q = Math.max(nodes.last, 1); q <= last; q++) A[q] = A[q - 1];
    const joint = on.get(nodes[last]) ?? null, sea = H[nodes[last]] < 0, headLake = !Number.isNaN(lakes[nodes[0]]), endLake = !Number.isNaN(lakes[nodes[last]]);
    if (!joint && !sea && !endLake) return null;
    let wet = 1;                                       // the first of its nodes past the lake at its head
    while (wet < last - 1 && lakes[nodes[wet]] === lakes[nodes[0]]) wet++;
    if (headLake) for (let q = wet - 1; q >= 0; q--) A[q] = A[wet];
    const PX = nodes.map(X), PZ = nodes.map(Z);
    if (joint) { PX[last] = joint.stem.x[joint.k]; PZ[last] = joint.stem.z[joint.k]; }
    const wide = widthOf(A[last]), rounds = Math.round(4 + wide * 0.7);
    for (let r = 0; r < rounds; r++) for (let k = 1 + (r & 1); k < last; k += 2) { PX[k] += 0.5 * ((PX[k - 1] + PX[k + 1]) / 2 - PX[k]); PZ[k] += 0.5 * ((PZ[k - 1] + PZ[k + 1]) / 2 - PZ[k]); }
    // even points along it
    const D = [0];
    for (let k = 1; k <= last; k++) D.push(D[k - 1] + len(PX[k] - PX[k - 1], PZ[k] - PZ[k - 1]));
    // (the river it joins may swing over to meet it well before the node where the grid has them meet: then it ends there)
    let kEnd = joint ? joint.k : 0;
    if (joint) {
      const J = joint.stem;
      find: for (let q = 1; q <= last; q++) for (let t = 0; t < 1; t += 0.25) {
        const x = lerp(PX[q - 1], PX[q], t), z = lerp(PZ[q - 1], PZ[q], t), hit = nearestOn(J, x, z);
        if (hit.d > 0.5 * widthOf(J.a[hit.k]) + 0.8 * wide + 3) continue;
        if (q - 1 + t < 1.5) return null;                // (all but in it from the start)
        for (kEnd = hit.k; kEnd < J.n - 1 && J.s[kEnd] < J.s[hit.k] + 0.5 * widthOf(J.a[hit.k]);) kEnd++;
        PX[q] = J.x[kEnd]; PZ[q] = J.z[kEnd];
        D[q] = D[q - 1] + len(PX[q] - PX[q - 1], PZ[q] - PZ[q - 1]);
        if (t > 0) { PX[q - 1] = lerp(PX[q - 1], x, 0.5); PZ[q - 1] = lerp(PZ[q - 1], z, 0.5); D[q - 1] = (q > 1 ? D[q - 2] + len(PX[q - 1] - PX[q - 2], PZ[q - 1] - PZ[q - 2]) : 0); D[q] = D[q - 1] + len(PX[q] - PX[q - 1], PZ[q] - PZ[q - 1]); }
        for (let k = q + 1; k <= last; k++) { PX[k] = PX[q]; PZ[k] = PZ[q]; D[k] = D[q]; }
        break find;
      }
    }
    // (and one that comes by the shore well before its mouth has its mouth there)
    if (sea) {
      const R = 0.5 * wide + 14;
      shore: for (let q = 2; q <= last; q++) for (let t = 0; t < 1; t += 0.5) {
        const x = lerp(PX[q - 1], PX[q], t), z = lerp(PZ[q - 1], PZ[q], t);
        if (H0[nodes[q]] > 25 || D[last] - lerp(D[q - 1], D[q], t) < 1.5 * R + 30) continue;
        let low = -0.3, to = -1;
        for (let d = 0; d < 8; d++) { const l = d < 4 ? R : R * 0.70710678, y = height(x + DI[d] * l, z + DJ[d] * l); if (y < low) { low = y; to = d; } }
        if (to < 0) continue;
        const l = to < 4 ? R * 1.4 : R;
        PX[q] = x + DI[to] * l; PZ[q] = z + DJ[to] * l;
        if (t > 0) { PX[q - 1] = lerp(PX[q - 1], x, 0.5); PZ[q - 1] = lerp(PZ[q - 1], z, 0.5); D[q - 1] = D[q - 2] + len(PX[q - 1] - PX[q - 2], PZ[q - 1] - PZ[q - 2]); }
        D[q] = D[q - 1] + len(PX[q] - PX[q - 1], PZ[q] - PZ[q - 1]);
        for (let k = q + 1; k <= last; k++) { PX[k] = PX[q]; PZ[k] = PZ[q]; D[k] = D[q]; }
        break shore;
      }
    }
    const total = D[last], n = Math.max(Math.round(total / STEP), 4) + 1, step = total / (n - 1);
    const ax = [], az = [], ar = [], zs = [], at = nodes.map((_, k) => Math.round((D[k] / total) * (n - 1)));
    for (let i = 0, k = 0; i < n; i++) {
      const d = i * step;
      while (k < last - 1 && D[k + 1] < d) k++;
      const t = clamp((d - D[k]) / Math.max(D[k + 1] - D[k], 1e-6), 0, 1);
      ax.push(lerp(PX[k], PX[k + 1], t)); az.push(lerp(PZ[k], PZ[k + 1], t)); ar.push(lerp(A[k], A[k + 1], t)); zs.push(lerp(Math.max(f.F[nodes[k]], 0), Math.max(f.F[nodes[k + 1]], 0), t));
    }
    const end = joint ? joint.stem.L[kEnd] : sea ? 0 : lakes[nodes[last]], top = headLake ? lakes[nodes[0]] : Math.max(zs[0], end + 0.3);
    if (top <= end) return null;
    // how far the lake at its head may reach along it: the grid's squares that touch it
    let rim = 0;
    if (headLake) {
      const wetAt = (x, z) => { const i = Math.floor((x - x0) / grid), j = Math.floor((z - z0) / grid), k = j * N + i; for (const q of [k, k + 1, k + N, k + N + 1]) if (lakes[q] === top) return true; return false; };
      rim = at[wet];
      for (let i = rim + 1, dry = 0; i < n - 3 && dry * step < 14; i++) { if (wetAt(ax[i], az[i])) { rim = i; dry = 0; } else dry++; }
      rim = Math.min(rim + 2, n - 3);
    }
    const seed = 1 + nodes[0] % 9973, id = (nodes[last] % 8191) + 0.37;
    const W = ar.map((a) => widthOf(a)), big = W.map((w) => smooth(13, 30, w));

    // ---- how it falls: L from the land's own fall (never rising), and for a river to the sea no higher than a real one's would be there
    const L = new Array(n);
    {
      // to the sea, as a real one its size would run; what drop that leaves over (half of it at least, if there's much), it makes up in falls near its head
      const long = total * 1.12, G = new Array(n), whole = graded(long, long), k = sea ? clamp((0.6 * (top - end)) / whole, 1, 5) : 0;
      for (let i = 0; i < n; i++) { const x = (n - 1 - i) * step * 1.12; G[i] = end + (sea ? k * graded(x, long) + Math.min(bar(x), 0.4 * (top - end)) : (0.4 + 0.6 * (x / long)) * (x / long) * (top - end)); }
      let low = top;
      // (out of a lake it runs level till it's over the rim)
      for (let i = 0; i < n; i++) { low = Math.min(low, Math.max(zs[i] - 0.4, end)); L[i] = low; }
      for (let i = 0; i < n; i++) { const b = 0.35 + 0.65 * big[i]; L[i] = Math.min(L[i], Math.max(lerp(L[i], G[i], b), L[i] - MAX_CUT)); }
      L[n - 1] = end;
      for (let i = 0; i <= Math.min(rim, n - 3); i++) L[i] = top;
      for (let r = 0; r < 10; r++) for (let i = rim + 1; i < n - 1; i++) L[i] = 0.5 * L[i] + 0.25 * (L[i - 1] + L[i + 1]);
    }
    // where it joins another it comes in level with it, over the other's bank and a little more: no falls into the middle of a river
    const flat = joint ? Math.min(0.62 * widthOf(joint.stem.a[kEnd]) + 1.2 * W[n - 1] + 12, 0.4 * total) : 0;
    const level = () => { if (joint) for (let i = 0; i < n; i++) { const d = (n - 1 - i) * step; if (d < flat) L[i] = Math.min(L[i], end + 0.015 * d); } };
    // its bends: `ph` counts them, half a bend to a pool. Wide where it's slow, hardly any where it's steep or shut in
    const slope = (i, r) => { const a = Math.max(i - r, 0), b = Math.min(i + r, n - 1); return Math.max(L[a] - L[b], 0) / ((b - a) * step); };
    const nx = [], nz = [], ph = [hash(id, 1, 3601)], gorge = [], calm = [];
    for (let i = 0; i < n; i++) {
      const a = Math.max(i - 3, 0), b = Math.min(i + 3, n - 1), l = len(ax[b] - ax[a], az[b] - az[a]) || 1;
      nx.push(-(az[b] - az[a]) / l); nz.push((ax[b] - ax[a]) / l);
      if (i) ph.push(ph[i - 1] + step / (W[i] * (10 + 2.6 * noise(i * step / 310, seed, 3602)) + 20));
      const far = 0.8 * W[i] + 42, side = (g) => ground(ax[i] + nx[i] * far * g, az[i] + nz[i] * far * g) - L[i];
      gorge.push(smooth(13, 32, Math.min(side(1), side(-1))) * smooth(0.0025, 0.012, slope(i, 8)) * smooth(-0.3, 0.05, noise(i * step / 260, seed, 3603) + 0.12));
      calm.push(1 - smooth(0.004, 0.035, slope(i, 10)));
    }
    for (let r = 0; r < 12; r++) for (const v of [gorge, calm]) for (let i = 1; i < n - 1; i++) v[i] = 0.5 * v[i] + 0.25 * (v[i - 1] + v[i + 1]);

    // long calm stretches and rapids by turns, and in each of them pools and riffles
    const pool = ph.map((p, i) => { const w = wave(p * 1 + 0.25); return clamp(2 * Math.abs(w) - 1 + 0.5 * noise(i * step / (2.5 * W[i] + 9), seed, 3604), -1, 1) * smooth(0, 3, Math.min(i, n - 1 - i)); });
    {
      const drop = [0];
      for (let i = 1; i < n; i++) {
        const turn = smooth(-0.22, 0.22, noise(i * step / (90 + 7 * W[i]), seed, 3605)), gentle = 1 - smooth(0.07, 0.16, slope(i, 3));
        drop.push(Math.max(L[i - 1] - L[i], 0.0002 * step) * lerp(1, lerp(0.3, 1.9, turn) * (1 - 0.72 * pool[i]), gentle));
      }
      // (made up again to what it has to come down in every stretch of it, so it never strays far from the land)
      const R = 40, was = L.slice(), sum = [0];
      for (let i = 1; i < n; i++) sum.push(sum[i - 1] + drop[i]);
      let y = 0;
      const to = [0];
      for (let i = 1; i < n; i++) { const a = Math.max(i - R, 0), b = Math.min(i + R, n - 1); y += drop[i] * (was[a] - was[b]) / Math.max(sum[b] - sum[a], 1e-6); to.push(y); }
      for (let i = 0; i < n; i++) L[i] = top - (to[i] / Math.max(y, 1e-6)) * (top - end);
    }

    level();
    // where it's too steep to run it falls: a steep stretch is gathered into one drop, or a stair of them, with a run between
    const falls = new Map();                          // after which point → m
    for (let a = 1; a < n - 2;) {
      if (slope1(a) < 0.13) { a++; continue; }
      let b = a + 1;
      while (b < n - 2 && (slope1(b) > 0.1 || slope1(b + 1) > 0.13)) b++;
      const H = L[a] - L[b], run = (b - a) * step;
      if (H > 3.4 && b - a >= 1) {
        const each = 8 + 20 * hash(seed, a, 3606), most = Math.max(Math.floor(run / 34), 1), count = clamp(Math.round(H / each), 1, most), tread = Math.min(0.045 * run, 0.35 * H), old = L.slice(a, b + 1);
        // each where the river has come down to the middle of it
        const pos = [], tall = [];
        let sum = 0;
        for (let q = 0; q < count; q++) { const r = hash(seed, a + q, 3607); tall.push(0.35 + 1.5 * r * r); sum += tall[q]; }
        for (let q = 0, y = L[a], i = 0; q < count; q++) {
          const h = (tall[q] / sum) * (H - tread);
          while (i < b - a - 1 && old[i] > y - h / 2) i++;
          pos.push(Math.max(i, q ? pos[q - 1] + 3 : 0)); y -= h + tread / count;
          tall[q] = h;
        }
        if (pos[count - 1] < b - a) {
          let y = L[a];
          for (let i = 1, q = 0; i <= b - a; i++) { y -= tread / (b - a); while (q < count && pos[q] < i) y -= tall[q++]; L[a + i] = y; }
          pos.forEach((i, q) => falls.set(a + i, tall[q]));
        }
      }
      a = b + 1;
    }
    function slope1(i) { return (L[i] - L[i + 1]) / step; }
    for (let i = n - 2; i >= 0; i--) L[i] = Math.max(L[i], L[i + 1] + 0.00025 * step);
    for (let i = 0; i < n && L[i] > top; i++) L[i] = Math.max(top - 0.00002 * i, end);

    // the river's own line: swinging from side to side of the valley, less where the valley itself bends, and not by a fall
    const swing = [];
    for (let i = 0; i < n; i++) {
      let near = 1;
      for (let k = -6; k <= 6; k++) if (falls.has(i + k)) near = Math.min(near, Math.abs(k) / 6);
      const a = Math.max(i - 5, 0), b = Math.min(i + 5, n - 1), turn = (nx[a] * nz[b] - nz[a] * nx[b]) / ((b - a) * step), A = W[i] * lerp(0.45, 2.3, calm[i]) * (1 - 0.85 * gorge[i]);
      swing.push(A / (1 + 6 * A * A * turn * turn) * smooth(0, 1.6 * W[i] + 16, Math.min(i, n - 1 - i) * step) * near);
    }
    for (let r = 0; r < 6; r++) for (let i = 1; i < n - 1; i++) swing[i] = 0.5 * swing[i] + 0.25 * (swing[i - 1] + swing[i + 1]);
    const out = { nodes, seed, wet, rim: 0, end: sea ? 'sea' : joint ? { stem: joint.stem, k: kEnd } : 'lake', head: headLake ? 'lake' : 'stream', total, zs, at: [], a: [], ax: [], az: [], x: [], z: [], L: [], s: [], fp: [], G: [], hold: [], pool: [], drops: [] };
    const put = (i, t, L) => {                        // the point t of the way from i to i + 1
      const j = Math.min(i + 1, n - 1), m = (a) => lerp(a[i], a[j], t), k = out.x.length;
      out.ax.push(m(ax)); out.az.push(m(az)); out.a.push(m(ar));
      const off = m(swing) * (0.86 * wave(m(ph)) + 0.34 * noise(m(ph) * 2.3, seed, 3608));
      out.x.push(out.ax[k] + m(nx) * off); out.z.push(out.az[k] + m(nz) * off); out.L.push(L);
      out.s.push(k ? out.s[k - 1] + len(out.x[k] - out.x[k - 1], out.z[k] - out.z[k - 1]) : 0);
      out.G.push(m(gorge)); out.pool.push(m(pool));
      out.fp.push(lerp((m(swing) * 1.05 + 0.9 * m(W) + 3) * (1 + 0.25 * noise(m(ph) * 1.3, seed, 3609)), 0.62 * m(W) + 1.5, m(gorge)));
      out.hold.push((headLake ? smooth(rim * step, rim * step + 40, (i + t) * step) : smooth(-10, 40, (i + t) * step)) * (out.end === 'lake' ? smooth(4, 40, (n - 1 - i - t) * step) : 1));
    };
    const where = [];
    for (let i = 0; i < n; i++) {
      where.push(out.x.length);
      put(i, 0, L[i]);
      if (falls.has(i)) { out.drops.push(out.x.length - 1); put(i, 1.2 / step, L[i] - falls.get(i)); }
    }
    out.at = at.map((i) => where[i]); out.rim = where[rim];
    out.n = out.x.length;
    ease(out);
    return out;
  }

  return { stems, links, trough, sunk, next, land, flood: f, area, lakes, H };
}

/** The point of a stem nearest (x, z): which, and how far off. */
export function nearestOn(stem, x, z) {
  let d = 1e18, k = 0;
  for (let i = 0; i < stem.n; i++) { const dx = stem.x[i] - x, dz = stem.z[i] - z, q = dx * dx + dz * dz; if (q < d) { d = q; k = i; } }
  return { d: Math.sqrt(d), k };
}

/** No river turns sharper than its width allows (some one and a half widths round): bends tighter than that are drawn out. */
function ease(stem) {
  const { n, x, z, s, a } = stem;
  for (let r = 0; r < 80; r++) {
    let any = false;
    for (let i = 1; i < n - 1; i++) {
      const R = 1.5 * widthOf(a[i]);
      let p = i, q = i;
      while (p > 0 && s[i] - s[p] < 0.6 * R + 6) p--;
      while (q < n - 1 && s[q] - s[i] < 0.6 * R + 6) q++;
      const ax = x[i] - x[p], az = z[i] - z[p], bx = x[q] - x[i], bz = z[q] - z[i], la = len(ax, az) || 1, lb = len(bx, bz) || 1;
      const turn = Math.abs(ax * bz - az * bx) / (la * lb) / (0.5 * (la + lb)), back = ax * bx + az * bz < 0;      // (1 / radius)
      if (turn * R < 1 && !back) continue;
      any = true;
      const t = (s[i] - s[i - 1]) / Math.max(s[i + 1] - s[i - 1], 1e-6), g = 0.7;
      x[i] += g * (x[i - 1] + (x[i + 1] - x[i - 1]) * t - x[i]); z[i] += g * (z[i - 1] + (z[i + 1] - z[i - 1]) * t - z[i]);
    }
    if (!any) break;
  }
  for (let i = 1; i < n; i++) s[i] = s[i - 1] + len(x[i] - x[i - 1], z[i] - z[i - 1]);
}

/** A grid's value at (x, z), smooth across its squares (a quadratic B-spline: no creases in the land). */
export function spline(A, N, grid, x0, z0, x, z) {
  const u = (x - x0) / grid + 0.5, v = (z - z0) / grid + 0.5, i = Math.floor(u), j = Math.floor(v);
  if (i < 1 || j < 1 || i >= N - 1 || j >= N - 1) return 0;
  const fu = u - i, fv = v - j, a = 0.5 * (1 - fu) * (1 - fu), c = 0.5 * fu * fu, b = 1 - a - c, k = j * N + i;
  const row = (q) => A[q - 1] * a + A[q] * b + A[q + 1] * c;
  return row(k - N) * 0.5 * (1 - fv) * (1 - fv) + row(k) * (0.5 + fv - fv * fv) + row(k + N) * 0.5 * fv * fv;
}

/** How wide, deep and fast each stem is along its length, once it's known how much land drains to each of its nodes: sets its W (half its
 *  width), D and V (of its fast middle), white, bend (how sharply it turns there, for its width: more than 0 toward its left) and
 *  ph (the standing waves of its rapids, counted), u (its length, counted in half-widths). */
export function measure(stem, areaAt) {
  const { n, at, nodes, x, z, L, s, pool, G } = stem, A = new Float64Array(n), last = nodes.length - 1;
  const a = nodes.map(areaAt);
  for (let q = Math.max(nodes.last, 1); q <= last; q++) a[q] = a[q - 1];      // (what else comes in at its end is the other's)
  if (last > 1 && stem.head === 'lake') for (let q = stem.wet - 1; q >= 0; q--) a[q] = a[stem.wet];      // (the lake's own nodes there may not be the ones it all drains through)
  for (let q = 0; q < last; q++) for (let i = at[q]; i <= at[q + 1]; i++) A[i] = lerp(a[q], a[q + 1], (i - at[q]) / Math.max(at[q + 1] - at[q], 1));
  const over = (v, r) => { for (let k = 0; k < r; k++) { let was = v[0]; for (let i = 1; i < n - 1; i++) { const now = v[i]; v[i] = 0.25 * was + 0.5 * now + 0.25 * v[i + 1]; was = now; } } };
  over(A, 12);
  const drop = new Set(stem.drops), W = new Float64Array(n), D = new Float64Array(n), V = new Float64Array(n), S = new Float64Array(n), white = new Float64Array(n), bend = new Float64Array(n), ph = new Float64Array(n), u = new Float64Array(n);
  for (let i = 0; i < n; i++) {                       // the slope about it, but for its falls
    let y = 0, d = 0;
    for (let k = Math.max(i - 2, 0); k < Math.min(i + 2, n - 1); k++) if (!drop.has(k)) { y += L[k] - L[k + 1]; d += s[k + 1] - s[k]; }
    S[i] = Math.max(y / Math.max(d, 1), 0);
  }
  over(S, 2);
  for (let i = 0; i < n; i++) {
    const Q = discharge(A[i]), w0 = widthOf(A[i], S[i]), w = (w0 > 30 ? 30 + (w0 - 30) * 0.7 : w0) * (1 - 0.3 * G[i]);      // (the biggest kept to what one can still swim across)
    const { d, v } = flowOf(Q, w, S[i]);
    const deep = pool[i] > 0 ? 1 + (0.42 + 0.4 * smooth(14, 34, w)) * pool[i] : 1 + 0.2 * pool[i];
    W[i] = w / 2 * (1 + 0.1 * pool[i]); D[i] = d * deep * 1.25; V[i] = Math.min((v / deep) * 1.3, 4.6);      // (the middle of it, over the whole)
  }
  over(W, 3); over(D, 1); over(V, 1);
  for (let i = 0; i < n; i++) {
    white[i] = whiteOf(V[i], D[i], S[i]);
    let a = i, b = i;
    while (a > 0 && s[i] - s[a] < W[i] + 8) a--;
    while (b < n - 1 && s[b] - s[i] < W[i] + 8) b++;
    const p = len(x[i] - x[a], z[i] - z[a]) || 1, q = len(x[b] - x[i], z[b] - z[i]) || 1;
    bend[i] = a === i || b === i ? 0 : clamp((((x[i] - x[a]) * (z[b] - z[i]) - (z[i] - z[a]) * (x[b] - x[i])) / (p * q)) / (0.5 * (p + q)) * 2 * W[i] * 2.4, -0.9, 0.9);
    if (i) { ph[i] = ph[i - 1] + (s[i] - s[i - 1]) / waveLength(V[i]); u[i] = u[i - 1] + (s[i] - s[i - 1]) / (W[i] + 1.2); }
  }
  over(bend, 3);
  Object.assign(stem, { W, D, V, S, white, bend, ph, u, A });
}
/** m between the standing waves of water this fast (they stand where they'd run upstream as fast as it runs down). */
export const waveLength = (v) => Math.max((6.2832 * v * v) / 9.81, 1.5);

/** The valleys as pieces for `createValley`: VSEG numbers each: [x, z, level, half the floor's width, gorge, hold] at either end, and the stem's number. */
export function valleySegs(stems) {
  const out = [];
  stems.forEach((s, id) => { for (let i = 0; i < s.n - 1; i++) { for (const k of [i, i + 1]) out.push(s.ax[k], s.az[k], s.L[k], s.fp[k], s.G[k], s.hold[k]); out.push(id); } });
  return new Float32Array(out);
}
export const valleyReach = (fp) => fp + WALL;

/** The land with the valleys worn into it: shape(x, z, h, start, items, k): `h` its height without them, `items` from start[k] to start[k + 1] the pieces near by. */
export function createValley(segs, { noise }) {
  const M = [0, 0, 0, 0];                             // level, half the floor's width, gorge, hold: at the spot in hand
  return function shape(x, z, h, start, items, k) {
    let lo = -1e9, up = 1e9, no = -1, bd = 1e18, bo = 0, bt = 0;
    let qx = x, qz = z;
    const near = (o) => {                              // how near piece o comes (m²), and where along it
      const ax = segs[o], az = segs[o + 1], dx = segs[o + 6] - ax, dz = segs[o + 7] - az;
      near.t = clamp(((qx - ax) * dx + (qz - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      const px = ax + dx * near.t - qx, pz = az + dz * near.t - qz;
      return px * px + pz * pz;
    };
    const settle = () => {
      if (no < 0) return;
      let d = Math.sqrt(bd);
      // nothing out there runs along a ruled line, least of all the brink beside a fall
      const amp = Math.min(Math.max(d - 0.65 * segs[bo + 3], 0) * 0.6, 11);
      if (amp > 0) {
        qx = x + amp * (noise(x / 27, z / 27, 3621) + 0.16 * noise(x / 8, z / 8, 3622)); qz = z + amp * (noise(x / 27 + 5.3, z / 27, 3621) + 0.16 * noise(x / 8 + 5.3, z / 8, 3622));
        const o0 = bo;
        bd = 1e18;
        for (let g = -5; g <= 5; g++) {
          const o = o0 + g * VSEG;
          if (o < 0 || o >= segs.length || segs[o + 12] !== no) continue;
          const e = near(o);
          if (e < bd) { bd = e; bo = o; bt = near.t; }
        }
        d = Math.sqrt(bd);
      }
      const at = (q) => segs[bo + q] + (segs[bo + q + 6] - segs[bo + q]) * bt;
      for (let q = 0; q < 4; q++) M[q] = at(q + 2);
      const off = d - M[1];
      if (off > WALL) return;
      if (off > 1) {
        // up on its sides the land doesn't follow the river's every step: it goes by a stretch of it, the longer the further out
        const wide = 0.3 * off * (1 + 0.5 * noise(x / 23, z / 23, 3620)), most = d + wide;
        let w = 0;
        M[0] = M[1] = M[2] = M[3] = 0;
        for (let dir = -1; dir <= 1; dir += 2) for (let o = dir < 0 ? bo : bo + VSEG, g = 0; g < 60 && o >= 0 && o < segs.length && segs[o + 12] === no; o += dir * VSEG, g++) {
          const e = Math.sqrt(near(o)), t = near.t;
          if (e > most) { if (e > most + 40) break; continue; }
          const v = (1 - (e - d) / wide), l = v * v * (len(segs[o + 6] - segs[o], segs[o + 7] - segs[o + 1]) + 0.5);
          w += l;
          for (let q = 0; q < 4; q++) M[q] += l * (segs[o + 2 + q] + (segs[o + 8 + q] - segs[o + 2 + q]) * t);
        }
        for (let q = 0; q < 4; q++) M[q] = w > 0 ? M[q] / w : at(q + 2);
      }
      qx = x; qz = z;
      const L = M[0], fp = M[1], g = M[2], e = Math.max(d - fp, 0);
      const floor = L + 0.5 + Math.min(0.009 * fp, 0.9), rough = 0.4 * noise(x / 21, z / 21, 3623) + 0.16 * noise(x / 6, z / 6, 3624);
      const free = 60 * smooth(0.72 * WALL, WALL, e);  // …and further out the land is its own
      let top = floor + 0.35 + rough + 0.012 * Math.min(d, fp) + 0.09 * e + 0.0034 * e * e;
      if (g > 0.01) {                                  // a gorge: broken rock at its foot, then walls, sheer here and stepped there
        const w = Math.max(e - 2 - 5 * Math.max(0.2 + noise(x / 31, z / 31, 3625), 0) + 3.2 * noise(x / 19, z / 19, 3626) + 1.6 * noise(x / 7, z / 7, 3627) + 0.5 * noise(x / 2.4, z / 2.4, 3628), 0);
        const wall = floor + 0.4 * Math.min(e, 6) + (1.5 + 3 * smooth(-0.35, 0.2, noise(x / 60, z / 60, 3629))) * w * (1 - 0.35 * smooth(8, 40, w));
        top += (Math.max(wall, top) - top) * g;
      }
      const q = M[3];
      if (q < 1) top += (1 - q) * 14;
      top += free;
      if (top < up) up = top;
      const base = floor - 0.3 + rough - 0.03 * e - 0.006 * e * e - free - (1 - q) * 30;
      if (base > lo) lo = base;
    };
    for (let q = start[k]; q < start[k + 1]; q++) {
      const o = items[q] * VSEG;
      if (segs[o + 12] !== no) { settle(); no = segs[o + 12]; bd = 1e18; }
      const d = near(o);
      if (d < bd) { bd = d; bo = o; bt = near.t; }
    }
    settle();
    if (lo > h) h += (lo - h) * smooth(-1.5, 1, h);        // (never built out into the sea)
    // the land's own surface runs down into the cut in a curve
    if (up < h + 6) { const g = Math.max(6 - Math.abs(h - up), 0) / 6; h = Math.min(h, up) - g * g * 1.5 * smooth(0, 6, h - up + 3); }
    return h;
  };
}

/** Binary min-heap of node indices by key. */
export class MinHeap {
  constructor(cap) { this.k = new Int32Array(cap); this.v = new Float32Array(cap); this.size = 0; }
  get top() { return this.v[0]; }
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
