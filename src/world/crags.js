// Where a band of mountain goats lives: a stretch of high, broken ground, and a map of every place in it a goat can set its feet.
//
// The map is the ground as drawn (ground.js), a point every CELL m, as far as that isn't too steep even for them, and the tops of the ledges on the faces (ledges.js). They
// go from point to point on foot, and step across from the face onto a ledge where the two meet; and they leap, from ledge to ledge, between the ledges and the ground, and over the
// steps in that, wherever all four hooves have rock at either end and nothing is in the way between. Only what hangs together by what can be gone both ways is kept: so a goat can
// always get back from wherever it has got to. (Leaping down it dares more than up: those leaps are for one way only, where there's another way back.)
//
// All of it comes from the seed. It takes a good part of a second, so the workers do it (tileWorker.js), and only for squares that a player comes near.
import { inMouth } from './caveSites.js';
import { CELL } from './ground.js';
import { HALF, TREELINE } from './island.js';
import { LEDGE, Ledges, ledgesIn } from './ledges.js';
import { ROCK_CELL, TREE_CELL, rockAt, treeAt, trunk } from './trees.js';

export const SQUARE = 560;              // m: there's at most one band to a square this wide
export const SIDE = 135;                // points along each side of its map: 200 m
const BANDS = 0.7;                      // in how many of them there would be one, if it suits
const LOW = TREELINE - 90;              // m: none lives below this
export const GRADE = 2.5;               // rise over run they go up and down at the most (68°)
const ACROSS = 2.75;                    // ... and how steep the ground can be that they cross
export const LEAP = { least: 1.4, most: 4.6, rise: 1.5, drop: 2.6 };      // m from stand to stand; and up, and down
const LANE = 0.5;                       // m out from the face that they walk along a ledge
const OVER = [[2, 0], [2, 1], [2, 2], [1, 2], [0, 2], [-1, 2], [-2, 2], [-2, 1], [-2, 0], [-2, -1], [-2, -2], [-1, -2], [0, -2], [1, -2], [2, -2], [2, -1]];       // points a leap over the ground goes to
const BY = [[0, 0], [0.45, 0], [-0.45, 0], [0, 0.45], [0, -0.45]];
const REACH = 0.36;                     // m ahead and behind that the hooves are (the biggest of them: goat.json `feet`)
/** The arc of a leap of `far` m that ends `rise` m higher, by one of that size: { T: s in the air, up: m/s at first }. As assets/models/goat.json `jump` has it for short ones; the long are higher. */
export const JUMP = { apex: 0.16, ease: 0.25, low: 0.06, gravity: 9.81, fast: 5.6 };
export function arcOf(far, rise, size) {
  const g = JUMP.gravity, top = Math.max(rise, 0) + Math.max(JUMP.apex * size - JUMP.ease * Math.abs(rise), JUMP.low * size), up = Math.sqrt(2 * g * top);
  const T = Math.max(up / g + Math.sqrt((2 * (top - rise)) / g), far / JUMP.fast);
  return { T, up: rise / T + (g * T) / 2 };
}

/** Where in square (i, j) one might live, the likeliest first: [{ x, z, good }]. Quickly told; whether one can is for the map to show. */
export function likely(isl, i, j) {
  const { hash } = isl, tries = [];
  if (hash(i, j, 2100) > BANDS) return tries;
  for (let k = 0; k < 44; k++) {
    const x = (i + 0.12 + 0.76 * hash(i * 64 + k, j, 2101)) * SQUARE, z = (j + 0.12 + 0.76 * hash(i * 64 + k, j, 2102)) * SQUARE, h = isl.height(x, z);
    if (h < LOW) continue;
    let steep = 0, level = 0;
    for (let q = 0; q < 24; q++) { const r = 14 + 3.2 * q, a = q * 2.399, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, g = Math.hypot(isl.height(px + 3, pz) - isl.height(px - 3, pz), isl.height(px, pz + 3) - isl.height(px, pz - 3)) / 6; if (g > 1.1) steep++; else if (g < 0.5 && isl.height(px, pz) > LOW - 20) level++; }
    if (steep >= 4 && level >= 6) tries.push({ x, z, good: Math.min(steep, 11) + 0.5 * Math.min(level, 10) + h / 60 });
  }
  return tries.sort((a, b) => b.good - a.good);
}

/** The home in square (i, j), or null: { x, z: its middle, i0, j0: its first point, h, ok, steep, safe: by point, ledges: as ledgesIn() gives them, spots: the places on them, five numbers
 *  each (x, y, z and which ledge, and which way is out from the face), steps, leaps, drops: pairs of points (drops: from the first to the second only), feeds, looks, holds: lists of points }. Points on the ledges are numbered on from those of the ground. */
export function cragsOf(isl, ground, kit, i, j) {
  const tries = likely(isl, i, j);
  let best = null, looked = 0;
  for (const [n, t] of tries.entries()) {                    // of the three likeliest, the one with the most ledges to stand on and leaps to take
    if (tries.slice(0, n).some((o) => o.map && Math.hypot(o.x - t.x, o.z - t.z) < 90)) continue;
    t.map = true;
    const c = mapOf(isl, ground, kit, t.x, t.z);
    if (c && (!best || c.good > best.good)) best = c;
    if (++looked === 3) break;
  }
  return best;
}

/** What's at a point: the ground there, or the ledge. */
export function mapOf(isl, ground, kit, x, z) {
  const n = SIDE, i0 = Math.round((x + HALF) / CELL) - (n >> 1), j0 = Math.round((z + HALF) / CELL) - (n >> 1), X = (a) => -HALF + (i0 + a) * CELL, Z = (b) => -HALF + (j0 + b) * CELL;
  const h = new Float32Array(n * n), ok = new Uint8Array(n * n), steep = new Float32Array(n * n), wood = new Float32Array(n * n);
  for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
    const s = isl.sample(X(a), Z(b), 1.5 * CELL), k = b * n + a;
    h[k] = s.h; wood[k] = s.forest; ok[k] = s.h > 60 && s.water.depth < -0.3 ? 1 : 0;
  }
  for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
    const k = b * n + a;
    if (!a || !b || a === n - 1 || b === n - 1) { ok[k] = 0; continue; }
    const g = Math.hypot(Math.max(Math.abs(h[k + 1] - h[k]), Math.abs(h[k] - h[k - 1])), Math.max(Math.abs(h[k + n] - h[k]), Math.abs(h[k] - h[k - n]))) / CELL;
    steep[k] = g;
    if (g > ACROSS || ground.cell(X(a), Z(b)) < CELL || (isl.mouths && inMouth(isl.mouths, X(a), Z(b)))) ok[k] = 0;
  }
  // what stands about
  const shut = (px, pz, r) => { for (let b = Math.ceil((pz - r - Z(0)) / CELL); b <= (pz + r - Z(0)) / CELL; b++) for (let a = Math.ceil((px - r - X(0)) / CELL); a <= (px + r - X(0)) / CELL; a++) if (a >= 0 && b >= 0 && a < n && b < n && Math.hypot(X(a) - px, Z(b) - pz) < r) ok[b * n + a] = 0; };
  for (const [C, at, wide] of [[TREE_CELL, treeAt, (t) => trunk(t) + 0.55], [ROCK_CELL, rockAt, (r) => 1.5 * r.scale + 0.45]]) {
    for (let a = Math.floor(X(0) / C) - 1; a <= X(n) / C; a++) for (let b = Math.floor(Z(0) / C) - 1; b <= Z(n) / C; b++) { const t = at(isl, a, b); if (t) shut(t.x, t.z, wide(t)); }
  }

  // the ledges, and where along each one can go
  const list = ledgesIn(isl, ground, X(0) + 6, Z(0) + 6, (n - 9) * CELL), rock = new Ledges(kit), spots = [], from = [];
  rock.add('all', list);
  const H = (px, pz) => ground.height(px, pz);
  if (list.length) for (let k = 0; k < n * n; k++) if (ok[k]) {     // (the ground right by the rock of one isn't for walking on)
    const px = X(k % n), pz = Z(Math.floor(k / n));
    if (rock.about(px, pz).length && BY.some(([a, b]) => rock.solid(px + a, H(px + a, pz + b) + 0.05, pz + b) || rock.solid(px + a, H(px + a, pz + b) + 1, pz + b))) ok[k] = 0;
  }
  /** Has one hooves on rock, standing on a ledge at (px, y, pz) and facing (ux, uz)? */
  const footed = (px, y, pz, ux, uz) => {
    for (const e of [-REACH, REACH]) for (const w of [-0.09, 0.09]) { const qx = px + ux * e - uz * w, qz = pz + uz * e + ux * w, t = rock.top(qx, qz, y + 0.1); if (Math.abs(t - y) > 0.34 || H(qx, qz) > t + 0.12) return false; }
    return true;
  };
  for (let t = 0; t < list.length; t += LEDGE) {
    const s = list[t + 3], nx = Math.sin(list[t + 4]), nz = Math.cos(list[t + 4]), hw = kit[list[t + 5]].hw * s, runs = [[]];
    for (let u = -hw; u <= hw; u += 0.4) {
      const bx = list[t] + nz * u, bz = list[t + 2] - nx * u;
      let v = -0.6;                                          // out to where the face lets go of the top
      while (v < 1.2 && H(bx + nx * v, bz + nz * v) > rock.top(bx + nx * v, bz + nz * v, list[t + 1] + 0.3)) v += 0.1;
      let found = null;
      for (const lane of [LANE, LANE + 0.12, LANE - 0.1]) { const px = bx + nx * (v + lane), pz = bz + nz * (v + lane), y = rock.top(px, pz, list[t + 1] + 0.3); if (y > -1e3 && footed(px, y, pz, nz, -nx)) { found = [px, y, pz]; break; } }
      const run = runs.at(-1), last = run.at(-1);
      if (found && (!last || Math.hypot(found[0] - last[0], found[2] - last[2]) < 0.75)) run.push(found); else if (run.length) runs.push(found ? [found] : []);
    }
    const run = runs.reduce((a, b) => (b.length > a.length ? b : a));
    if (run.length < 2) continue;                            // (no room to turn round)
    from.push([spots.length / 5, run.length]);
    for (const [px, y, pz] of run) spots.push(px, y, pz, from.length - 1, Math.atan2(-nx, -nz));
  }

  // the leaps
  const G = n * n, leaps = [], Q = (k) => (k < G ? [X(k % n), h[k], Z(Math.floor(k / n))] : [spots[(k - G) * 5], spots[(k - G) * 5 + 1], spots[(k - G) * 5 + 2]]);
  const stands = (k, ux, uz) => {
    const [px, y, pz] = Q(k);
    if (k >= G) return footed(px, y, pz, ux, uz);
    return ok[k] && steep[k] < 1.2 && Math.abs(H(px + ux * REACH, pz + uz * REACH) - H(px - ux * REACH, pz - uz * REACH)) < 0.55 && Math.abs(H(px - uz * 0.3, pz + ux * 0.3) - H(px + uz * 0.3, pz - ux * 0.3)) < 0.42;
  };
  const leapt = (a, b, into = leaps) => {
    const A = Q(a), B = Q(b), dx = B[0] - A[0], dz = B[2] - A[2], far = Math.hypot(dx, dz), rise = B[1] - A[1];
    if (far < LEAP.least || far > LEAP.most || rise > LEAP.rise || rise < -LEAP.drop || (into === leaps && rise < -LEAP.rise)) return false;
    const ux = dx / far, uz = dz / far;
    if (!stands(a, ux, uz) || !stands(b, ux, uz)) return false;
    for (const [P, D, r] of into === leaps ? [[A, 1, rise], [B, -1, -rise]] : [[A, 1, rise]]) {            // there, and back again
      const { T, up } = arcOf(far, r, 1.13);
      for (let q = 1; q < 14; q++) {
        const t = (T * q) / 14, m = (far * q) / 14, y = P[1] + up * t - (JUMP.gravity * t * t) / 2;
        for (const e of [-0.35, 0, 0.4]) for (const w of [-0.27, 0.27]) {
          const on = m + e, px = P[0] + D * ux * on - uz * w, pz = P[2] + D * uz * on + ux * w, by = y + 0.3 - 0.12 * Math.abs(e);
          if (H(px, pz) > by || rock.solid(px, by, pz) || rock.solid(px, y + 0.9, pz)) return false;
        }
      }
    }
    into.push(a, b);
    return true;
  };
  const kin = from.map(([s, m]) => ({ s: s + G, m, mid: Q(s + G + (m >> 1)) }));
  kin.forEach((L, p) => {
    for (let q = p + 1; q < kin.length; q++) {               // to another ledge
      const M = kin[q];
      if (Math.abs(M.mid[1] - L.mid[1]) > LEAP.rise + 1 || Math.hypot(M.mid[0] - L.mid[0], M.mid[2] - L.mid[2]) > 13) continue;
      const pairs = [];
      for (let a = 0; a < L.m; a++) for (let b = 0; b < M.m; b++) { const A = Q(L.s + a), B = Q(M.s + b), d = Math.hypot(A[0] - B[0], A[2] - B[2]); if (d >= LEAP.least && d <= LEAP.most && Math.abs(A[1] - B[1]) <= LEAP.rise) pairs.push([d + 0.8 * Math.abs(A[1] - B[1]), L.s + a, M.s + b]); }
      pairs.sort((a, b) => a[0] - b[0]);
      for (const [, a, b] of pairs.slice(0, 24)) if (leapt(a, b)) break;
    }
    const pairs = [], got = [];                              // and to the ground, here and there
    for (let a = 0; a < L.m; a++) {
      const A = Q(L.s + a), ca = Math.round((A[0] - X(0)) / CELL), cb = Math.round((A[2] - Z(0)) / CELL);
      for (let b = cb - 3; b <= cb + 3; b++) for (let c = ca - 3; c <= ca + 3; c++) {
        const k = b * n + c;
        if (c < 0 || b < 0 || c >= n || b >= n || !ok[k] || steep[k] > 1.2 || Math.abs(h[k] - A[1]) > LEAP.rise) continue;
        const d = Math.hypot(X(c) - A[0], Z(b) - A[2]);
        if (d >= LEAP.least && d <= LEAP.most) pairs.push([d + 0.8 * Math.abs(h[k] - A[1]), L.s + a, k]);
      }
    }
    pairs.sort((a, b) => a[0] - b[0]);
    for (const [, a, k] of pairs.slice(0, 60)) { const g = Q(k); if (got.length < 3 && got.every((o) => Math.hypot(o[0] - g[0], o[2] - g[2]) > 2.5) && leapt(a, k)) got.push(g); }
  });

  // over the steps and clefts in the ground, and down onto it from the ledges
  const drops = [];
  for (let b = 6; b < n - 6; b++) for (let a = 6; a < n - 6; a++) {
    const k = b * n + a, one = Math.floor(isl.hash(i0 + a, j0 + b, 2112) * 32);
    if (!ok[k] || steep[k] > 1.5 || isl.hash(i0 + a, j0 + b, 2111) > 0.45) continue;
    for (let q = 0; q < 16; q++) {
      const [u, v] = OVER[(q + one) % 16], m = (b + v) * n + a + u;
      if (!ok[m] || steep[m] > 1.5 || h[m] - h[k] > LEAP.rise || h[m] - h[k] < -LEAP.drop) continue;
      const c = h[(b + Math.round(v / 2)) * n + a + Math.round(u / 2)], over = (h[k] + h[m]) / 2 - c, fall = h[k] - h[m];
      if (over < 0.3 || (Math.abs(fall) < 0.8 && over < 0.7)) continue;                       // (only where there's something to leap over, or off)
      if (leapt(k, m, drops)) break;
    }
  }
  kin.forEach((L) => {
    const pairs = [];
    for (let a = 0; a < L.m; a += 2) {
      const A = Q(L.s + a), ca = Math.round((A[0] - X(0)) / CELL), cb = Math.round((A[2] - Z(0)) / CELL);
      for (let b = cb - 3; b <= cb + 3; b++) for (let c = ca - 3; c <= ca + 3; c++) { const k = b * n + c; if (c >= 0 && b >= 0 && c < n && b < n && ok[k] && steep[k] < 1.2 && h[k] - A[1] < -1 && h[k] - A[1] > -LEAP.drop) pairs.push([Math.hypot(X(c) - A[0], Z(b) - A[2]) - 0.5 * (h[k] - A[1]), L.s + a, k]); }
    }
    pairs.sort((a, b) => a[0] - b[0]);
    for (const [, a, k] of pairs.slice(0, 12)) if (leapt(a, k, drops)) break;
  });

  // and where the ledges run into the face: steps across
  const steps = [], floor = (px, y, pz) => Math.max(H(px, pz), rock.top(px, pz, y));
  kin.forEach((L) => {
    const pairs = [], got = [];
    for (let a = 0; a < L.m; a++) {
      const A = Q(L.s + a), ca = Math.round((A[0] - X(0)) / CELL), cb = Math.round((A[2] - Z(0)) / CELL);
      for (let b = cb - 2; b <= cb + 2; b++) for (let c = ca - 2; c <= ca + 2; c++) {
        const k = b * n + c, d = Math.hypot(X(c) - A[0], Z(b) - A[2]);
        if (c < 0 || b < 0 || c >= n || b >= n || !ok[k] || d > 2.1 || d < 0.3 || Math.abs(h[k] - A[1]) > Math.min(2, 1.9 * d)) continue;
        pairs.push([d + 1.5 * Math.abs(h[k] - A[1]), L.s + a, k]);
      }
    }
    pairs.sort((a, b) => a[0] - b[0]);
    for (const [, a, k] of pairs) {
      if (got.length > 3) break;
      const A = Q(a), B = Q(k), m = Math.ceil(Math.hypot(B[0] - A[0], B[2] - A[2]) / 0.3);
      if (got.some((o) => Math.hypot(o[0] - B[0], o[2] - B[2]) < 2)) continue;
      let y = A[1], fine = true;
      for (let q = 1; q <= m && fine; q++) { const px = A[0] + ((B[0] - A[0]) * q) / m, pz = A[2] + ((B[2] - A[2]) * q) / m, f = floor(px, y + 0.2, pz); if (Math.abs(f - y) > 0.6 || rock.solid(px, f + 0.6, pz)) fine = false; y = f; }
      if (fine && Math.abs(y - B[1]) < 0.3) { steps.push(a, k); got.push(B); }
    }
  });

  // what hangs together
  const all = G + spots.length / 5, up = new Int32Array(all).map((_, k) => k), root = (k) => { while (up[k] !== k) k = up[k] = up[up[k]]; return k; }, join = (a, b) => { up[root(a)] = root(b); };
  for (let k = 0; k < G; k++) if (ok[k]) { if (ok[k + 1] && Math.abs(h[k + 1] - h[k]) <= GRADE * CELL) join(k, k + 1); if (ok[k + n] && Math.abs(h[k + n] - h[k]) <= GRADE * CELL) join(k, k + n); }
  for (const [s, m] of from) for (let k = 1; k < m; k++) join(G + s, G + s + k);
  for (const L of [steps, leaps]) for (let t = 0; t < L.length; t += 2) join(L[t], L[t + 1]);
  const size = new Map();
  for (let k = 0; k < G; k++) if (ok[k]) size.set(root(k), (size.get(root(k)) ?? 0) + 1);
  if (!size.size) return null;
  const main = [...size].reduce((a, b) => (b[1] > a[1] ? b : a))[0], safe = new Float32Array(all);
  for (let k = 0; k < G; k++) if (ok[k] && root(k) !== main) ok[k] = 0;
  const kept = new Uint8Array(all - G);
  for (let k = G; k < all; k++) { kept[k - G] = root(k) === main ? 1 : 0; safe[k] = 1; }
  // how hard each place is to come at, 0..1: how much of what's round about is a cliff
  const cliff = new Uint8Array(G);
  for (let k = 0; k < G; k++) cliff[k] = steep[k] > 1.15 ? 1 : 0;
  for (let b = 4; b < n - 4; b++) for (let a = 4; a < n - 4; a++) { let c = 0, m = 0; for (let v = -4; v <= 4; v += 1) for (let u = -4; u <= 4; u += 1) if (u * u + v * v <= 17) { c += cliff[(b + v) * n + a + u]; m++; } safe[b * n + a] = Math.min((1.7 * c) / m, 1); }
  const grass = [], looks = [], holds = [];
  for (let b = 6; b < n - 6; b++) for (let a = 6; a < n - 6; a++) {
    const k = b * n + a, q = isl.hash(i0 + a, j0 + b, 2110);
    if (!ok[k]) continue;
    if (steep[k] < 0.62 && wood[k] < 0.34 && h[k] > LOW - 40 && q < 0.5) grass.push(k);
    if (steep[k] < 0.42 && safe[k] > 0.3 && wood[k] < 0.15 && q < 0.6) looks.push(k);
    if (safe[k] > 0.62 && steep[k] < 1.1 && wood[k] < 0.4 && q > 0.7) holds.push(k);
  }
  for (const [s, m] of from) if (kept[s]) for (let k = 0; k < m; k += 2) { looks.push(G + s + k); holds.push(G + s + k); }
  if (grass.length < 60 || holds.length < 12 || looks.length < 8) return null;
  // where they feed: never far from the rock, clear of the trees, and rather high up than low
  const ledge = holds.filter((k) => k < G).map((k) => [k % n, Math.floor(k / n)]), high = grass.map((k) => h[k]).sort((a, b) => a - b), mid = high[high.length >> 1], how = new Map(grass.map((k) => {
    let m = 1e9; const a = k % n, b = Math.floor(k / n);
    for (const [u, v] of ledge) m = Math.min(m, (u - a) ** 2 + (v - b) ** 2);
    return [k, Math.max(Math.sqrt(m) * CELL - 12, 0) / 14 + 5 * wood[k] - (h[k] - mid) / 35];
  }));
  const feeds = grass.sort((a, b) => how.get(a) - how.get(b) || a - b).slice(0, Math.max(60, Math.min(600, Math.round(grass.length * 0.4)))).sort((a, b) => a - b);
  const held = (L) => { const out = []; for (let t = 0; t < L.length; t += 2) if (root(L[t]) === main) out.push(L[t], L[t + 1]); return new Int32Array(out); };
  return { x: X(n >> 1), z: Z(n >> 1), i0, j0, h, ok, steep, safe, ledges: new Float32Array(list), spots: new Float64Array(spots), kept, steps: held(steps), leaps: held(leaps), drops: held(drops), good: kept.reduce((c, v) => c + v, 0) + 6 * held(leaps).length + 0.01 * drops.length + (feeds.reduce((c, k) => c + h[k], 0) / feeds.length - LOW) * 0.6, feeds: new Int32Array(feeds), looks: new Int32Array(looks), holds: new Int32Array(holds) };
}
