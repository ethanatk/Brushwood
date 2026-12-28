// Who lives on the skerries (world/skerries.js), and where on them. The sea lions have the first choice; the harbor seals have rocks the sea lions leave, never the same ones.
//
// Each rock is looked over once: where a body can lie on it, how one gets from there down to the sea without falling into the
// clefts, where the slab slopes in gently enough to come ashore, and from which edges one can plunge. That takes some 50 ms, so all this is done by generators, to
// be gone on with a little at a time (each `yield` is a place to stop). It all follows from the seed.
import { CELL } from '../world/skerries.js';

const S = 0.75, N = 78;                 // m between the points a skerry is looked over at, and how many across
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const turnTo = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const deep = (isl, x, z) => { const s = isl.sample(x, z); return s.h < 0 && !(s.water.depth > 0) ? -s.h : -1; };
function open(isl, a, b, least) {
  const d = Math.hypot(a.x - b.x, a.z - b.z), n = Math.ceil(d / 4);
  for (let k = 1; k <= n; k++) if (deep(isl, a.x + ((b.x - a.x) * k) / n, a.z + ((b.z - a.z) * k) / n) < least) return false;
  return true;
}

/** How near the lines through two lying bodies come to each other, m. BODY: from the hips to the neck, of one of size 1's own middle. */
function between(a, b, BODY) {
  let m = 1e9;
  for (let k = 0; k < 4; k++) for (let n = 0; n < 4; n++) {
    const p = (BODY[0] + ((BODY[1] - BODY[0]) * k) / 3) * a.size, q = (BODY[0] + ((BODY[1] - BODY[0]) * n) / 3) * b.size;
    m = Math.min(m, Math.hypot(a.x - Math.sin(a.yaw) * p - b.x + Math.sin(b.yaw) * q, a.z - Math.cos(a.yaw) * p - b.z + Math.cos(b.yaw) * q));
  }
  return m;
}

/** A skerry looked over, or null if there's no way ashore. climbs: rise over run they can get up. clear: only landings with no shoal outside them. */
function* survey(isl, R, climbs, clear = false) {
  const x0 = R.x - ((N - 1) * S) / 2, z0 = R.z - ((N - 1) * S) / 2, H = new Float32Array(N * N);
  for (let b = 0; b < N; b++) { for (let a = 0; a < N; a++) H[b * N + a] = isl.height(x0 + a * S, z0 + b * S); if (b % 4 === 3) yield; }
  const X = (c) => x0 + (c % N) * S, Z = (c) => z0 + Math.floor(c / N) * S;
  const at = (x, z) => {
    const u = clamp((x - x0) / S, 0, N - 1.001), v = clamp((z - z0) / S, 0, N - 1.001), a = Math.floor(u), b = Math.floor(v), p = u - a, q = v - b, c = b * N + a;
    return (H[c] * (1 - p) + H[c + 1] * p) * (1 - q) + (H[c + N] * (1 - p) + H[c + N + 1] * p) * q;
  };
  // where it slopes in gently, with open water before it; and the edges
  const lands = [], edges = [];
  for (let b = 4; b < N - 4; b++) for (let a = 4; a < N - 4; a++) {
    const c = b * N + a, h = H[c];
    if (h > -0.62 && h < -0.32 && (a + b) % 2 === 0) {
      const gx = (H[c + 2] - H[c - 2]) / (4 * S), gz = (H[c + 2 * N] - H[c - 2 * N]) / (4 * S), g = Math.hypot(gx, gz);
      if (g < 0.05 || g > 0.42) continue;
      const p = { x: X(c), z: Z(c) }, ox = -gx / g, oz = -gz / g;
        if (clear && [1, 2, 3, 4, 5.5, 7].some((m) => isl.height(p.x + ox * m, p.z + oz * m) > (m < 1.5 ? -0.42 : -0.5))) continue;
        const off = { x: p.x + ox * 13, z: p.z + oz * 13 };
      if (deep(isl, off.x, off.z) > 1.3 && open(isl, { x: p.x + ox * 2, z: p.z + oz * 2 }, off, 0.45)) lands.push({ c, out: [ox, oz], off });
    } else if (h > 0.5 && h < 1.4) {
      for (let k = 0; k < 8; k++) {
        const w = (k * TAU) / 8, dx = -Math.sin(w), dz = -Math.cos(w), x = X(c), z = Z(c), to = (m) => at(x + dx * m, z + dz * m);
        if (Math.abs(to(0.3) - h) > 0.2 || Math.abs(to(-0.8) - h) > 0.4 || to(1.5) > -0.25 || to(2.4) > -0.8 || to(3.4) > -1.15) continue;
        if (open(isl, { x: x + dx * 4, z: z + dz * 4 }, { x: x + dx * 15, z: z + dz * 15 }, 1.1)) { edges.push({ c, edge: w }); break; }
      }
    }
  }
  if (!lands.length) return null;
  yield;
  /** The way from every point to the nearest of `from`, round what's too steep, and rather not over `busy` ground. */
  const ways = (from, busy) => {
    const cost = new Float64Array(N * N).fill(Infinity), next = new Int32Array(N * N).fill(-1), heap = [];
    const push = (d, c) => { let k = heap.push([d, c]) - 1; while (k > 0) { const u = (k - 1) >> 1; if (heap[u][0] <= heap[k][0]) break; [heap[u], heap[k]] = [heap[k], heap[u]]; k = u; } };
    const pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let k = 0; for (;;) { let m = 2 * k + 1; if (m >= heap.length) break; if (m + 1 < heap.length && heap[m + 1][0] < heap[m][0]) m++; if (heap[k][0] <= heap[m][0]) break; [heap[k], heap[m]] = [heap[m], heap[k]]; k = m; } } return t; };
    for (const c of from) { cost[c] = 0; push(0, c); }
    while (heap.length) {
      const [d, c] = pop();
      if (d > cost[c]) continue;
      const a = c % N, b = (c - a) / N;
      for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) {
        if ((!u && !v) || a + u < 1 || b + v < 1 || a + u > N - 2 || b + v > N - 2) continue;
        const o = c + v * N + u, m = Math.hypot(u, v) * S, g = Math.abs(H[o] - H[c]) / m;
        if (H[o] < -0.35 || g > climbs) continue;
        let rough = 0;
        for (const q of [1, -1, N, -N]) rough = Math.max(rough, Math.abs(H[o + q] - H[o]) / S);
        const e = d + m * (1 + 2 * g + 2 * Math.max(rough - 0.5, 0) + (busy?.[o] ?? 0));
        if (e < cost[o]) { cost[o] = e; next[o] = c; push(e, o); }
      }
    }
    return { cost, next };
  };
  /** Would a body lie well there? How uneven it is, or null. */
  const lies = (x, z, yaw, size, [slope, tilt, uneven, long, wide]) => {
    const sx = -Math.sin(yaw), sz = -Math.cos(yaw), P = [];
    let f = 0, s = 0, m = 0;
    for (let k = -3; k <= 3; k++) for (let n = -1; n <= 1; n++) { const u = k * long * size, v = n * wide * size, h = at(x + sx * u + sz * v, z + sz * u - sx * v); P.push([u, v, h]); f += u * h; s += v * h; m += h; }
    m /= P.length; f /= P.reduce((q, p) => q + p[0] * p[0], 0); s /= P.reduce((q, p) => q + p[1] * p[1], 0);
    if (Math.abs(f) > slope || Math.abs(s) > tilt) return null;
    let bump = 0;
    for (const [u, v, h] of P) bump = Math.max(bump, Math.abs(h - m - f * u - s * v));
    return bump < uneven * size ? bump + 0.3 * Math.abs(f) + 0.3 * Math.abs(s) : null;
  };
  /** The ways from where they lie to the sea, round the others, put into each: calm, quick, [x, z] after [x, z]; the quick one may end at an edge to plunge from
   *  (`edge`: the yaw to do it at). off, exit: the open water off the end of each; out: the way out there. false: one of them has none. */
  function* routes(seals, BODY, plunges) {
    // the ways, round the others where they lie
    const busy = new Float32Array(N * N);
    for (const o of seals) for (let c = 0; c < N * N; c++) if (Math.abs(X(c) - o.x) < 2 && Math.abs(Z(c) - o.z) < 2 && between({ x: X(c), z: Z(c), yaw: 0, size: 0.01 }, o, BODY) < 0.8 * o.size) busy[c] = 5;
    yield;
    const calm = ways(lands.map((l) => l.c), busy);
    yield;
    const quick = ways([...lands.map((l) => l.c), ...(plunges ? edges : []).map((e) => e.c)], busy);
    const way = ({ next }, o) => { let c = Math.round((o.z - z0) / S) * N + Math.round((o.x - x0) / S); const W = [[o.x, o.z]]; for (let k = 0; k < 200 && next[c] >= 0; k++) { c = next[c]; W.push([X(c), Z(c)]); } return [W, c]; };
    for (const o of seals) {
      const [a, c] = way(calm, o), [b, e] = way(quick, o), land = lands.find((l) => l.c === c);
      if (!land) return false;                            // (it lay where it could be got to)
      const edge = edges.find((q) => q.c === e)?.edge ?? null, on = (W, l) => { for (const m of [1, 2, 3, 4]) W.push([X(l.c) + l.out[0] * m, Z(l.c) + l.out[1] * m]); };        // on out to where it floats
      on(a, land); const exit = edge === null ? lands.find((l) => l.c === e) : null; if (exit) on(b, exit);
      Object.assign(o, { calm: a, off: land.off, out: land.out, quick: b, edge, exit: exit?.off ?? land.off });
    }
    return true;
  }
  /** The water before the place where most come ashore. */
  const bayOf = (main) => {
    let bay = main.off;
    for (const m of [18, 26, 34]) { const p = { x: main.off.x + main.out[0] * (m - 13), z: main.off.z + main.out[1] * (m - 13) }; if (deep(isl, p.x, p.z) > 1.8 && open(isl, main.off, p, 1.2)) bay = p; }
    return bay;
  };
  return { H, X, Z, lands, edges, ways, lies, routes, bayOf };
}
const middle = (seals) => seals.reduce((s, o) => ({ x: s.x + o.x / seals.length, z: s.z + o.z / seals.length }), { x: 0, z: 0 });

// ------------------------------------------------------------ the sea lions
export const LION_SIZE = { cow: 1, bull: 1.22, young: 0.66 }, LION_WEARS = { bull: ['tawny', 'buff', 'russet'], cow: ['buff', 'blond', 'tawny'], young: ['young'] };
const LIVES = 0.62;                     // the share of the skerries fit for them that they use
const LOWEST = 0.8;                     // m above the sea that they lie, at the least: over the swash
const CLIMBS = 0.62;                    // rise over run they can get up
const APART = 0.98;                     // m between the middle lines of two lying side by side, for each of size 1
const BODY = [-0.85, 0.95], LAID = [0.32, 0.2, 0.15, 0.36, 0.4];      // its trunk; and the ground it can lie on: slope along and across, bumps, and how far apart it's felt for

const done = new WeakMap();             // island → "i,j" → the sea lions of that skerry, or null
/** The crowd of the skerry in square (i, j), or null: { key, reef, at, out, bay, edges, seals: [{ kind, size, coat, x, z, yaw, keen, calm, quick, … }] }. */
export function* lionsOf(isl, i, j) {
  const key = `${i},${j}`;
  let all = done.get(isl);
  if (!all) done.set(isl, (all = new Map()));
  if (!all.has(key)) { const R = isl.hash(i, j, 601) < LIVES ? isl.skerries.reefOf(i, j) : null, home = R ? yield* crowd(isl, R, i, j, key) : null; all.set(key, home); }
  return all.get(key);
}

function* crowd(isl, R, i, j, key) {
  const { hash } = isl, V = yield* survey(isl, R, CLIMBS);
  if (!V) return null;
  const { H, X, Z, lands, edges, ways, lies } = V;
  const reach = ways(lands.map((l) => l.c)), many = 5 + Math.floor(11.99 * hash(i, j, 602) ** 1.3), all = [];
  for (let c = 0; c < N * N; c++) if (H[c] > LOWEST && H[c] < 4.2 && reach.cost[c] < 60) all.push(c);
  const seals = [];
  for (let n = 0; n < many; n++) {
    yield;
    const kind = n === 0 || (n === 7 && many > 9) ? 'bull' : hash(i * 16 + n, j, 603) < 0.34 ? 'young' : 'cow', size = LION_SIZE[kind], room = 1 + 0.35 * (kind === 'bull');
    let best = null;
    for (let k = 0; k < 150; k++) {                        // near the others, but not on top of them
      const c = all[Math.floor(hash(i * 512 + n * 160 + k, j, 604) * all.length)];
      if (c === undefined) break;
      const p = { x: X(c) + (hash(k, n, 605) - 0.5) * S, z: Z(c) + (hash(k, n, 606) - 0.5) * S, yaw: hash(k + n * 160, i * 31 + j, 607) * TAU, size };
      let near = 1e9, clash = false;
      for (const o of seals) { const d = between(p, o, BODY); near = Math.min(near, d); if (d < APART * 0.5 * (size + o.size) * Math.max(room, o.kind === 'bull' ? 1.35 : 1)) { clash = true; break; } }
      if (clash) continue;
      const uneven = lies(p.x, p.z, p.yaw, size, LAID);
      if (uneven === null) continue;
      const good = 0.22 * Math.min(H[c], 2.6) - 2.5 * uneven - (seals.length ? 0.35 * Math.min(near, 9) : 0.05 * reach.cost[c]);
      if (!best || good > best.good) best = { ...p, good };
    }
    if (!best) continue;
    const q = seals.length, C = LION_WEARS[kind];
    seals.push({ kind, size, coat: C[Math.floor(hash(i * 16 + q, j, 608) * C.length)], x: best.x, z: best.z, yaw: turnTo(best.yaw), keen: hash(i, j * 16 + q, 609) });
  }
  if (seals.length < 4) return null;
  if (!(yield* V.routes(seals, BODY, true))) return null;
  return { key, reef: R, at: middle(seals), out: seals[0].out, bay: V.bayOf(seals[0]), edges: edges.length, seals };
}

// ------------------------------------------------------------ the harbor seals
const SEAL_LIES = [0.5, 1.75], SEAL_CLIMBS = 0.42, SEAL_WAY = 17;      // m above the sea; rise over run they can hump up; and how far (steep and rough counting double) they go from it: they like to have it at hand
const SEAL_APART = 1.25, SEAL_BODY = [-0.6, 0.6], SEAL_LAID = [0.3, 0.17, 0.075, 0.25, 0.2];

/** The company on the skerry in square (i, j), if the sea lions haven't got it, or null: as home() in seals.js has it, and with their ways to the sea, as above. SIZE: of each kind. */
export function* sealsOf(isl, i, j, SIZE) {
  const R = isl.skerries.reefOf(i, j);
  if (!R || (yield* lionsOf(isl, i, j))) return null;
  const { hash } = isl, V = yield* survey(isl, R, SEAL_CLIMBS, true);
  if (!V) return null;
  const { H, X, Z, lands, ways, lies } = V, reach = ways(lands.map((l) => l.c)), all = [], r = hash(i, j, 621), many = r < 0.3 ? 4 : r < 0.6 ? 5 : r < 0.85 ? 7 : 9, seals = [];
  for (let c = 0; c < N * N; c++) if (H[c] > SEAL_LIES[0] && H[c] < SEAL_LIES[1] && reach.cost[c] < SEAL_WAY) all.push(c);
  for (let n = 0; n < many; n++) {
    yield;
    const q = hash(i * 16 + n, j, 622), c1 = hash(i, j * 16 + n, 623), kind = n === 0 ? 'bull' : q < 0.24 ? 'young' : q < 0.42 ? 'bull' : 'cow', size = SIZE[kind];
    let best = null;
    for (let k = 0; k < 220; k++) {                          // along the water, a little apart
      const c = all[Math.floor(hash(i * 512 + n * 230 + k, j, 624) * all.length)];
      if (c === undefined) break;
      const p = { x: X(c) + (hash(k, n, 625) - 0.5) * S, z: Z(c) + (hash(k, n, 626) - 0.5) * S, yaw: turnTo(hash(k + n * 230, i * 31 + j, 627) * TAU), size };
      let near = 1e9;
      for (const o of seals) near = Math.min(near, between(p, o, SEAL_BODY));
      if (near < SEAL_APART) continue;
      const uneven = lies(p.x, p.z, p.yaw, size, SEAL_LAID);
      if (uneven === null) continue;
      const good = -0.05 * reach.cost[c] - 4 * uneven - (seals.length ? 0.16 * Math.min(near, 12) : 0);
      if (!best || good > best.good) best = { ...p, good };
    }
    if (best) seals.push({ kind, size, coat: c1 < 0.45 ? 'silver' : c1 < 0.74 ? 'dark' : 'tawny', x: best.x, z: best.z, yaw: best.yaw, keen: hash(i, j * 16 + n, 628) });
  }
  if (seals.length < 3 || !(yield* V.routes(seals, SEAL_BODY, false))) return null;
  return { key: `r${i},${j}`, rock: true, at: middle(seals), out: seals[0].out, bay: V.bayOf(seals[0]), seals };
}
export { CELL as ROCKS };
