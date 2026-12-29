// Where the herring spawn (trial, WILDLIFE.md "The herring spawn"): the one bay on an island that suits them best, from the seed alone.
//
// Herring want sheltered, shallow water with weed to lay on. Players want to be able to walk there, and to see it from above.
// So every stretch of low shore is given marks for: how much of the horizon land shuts off (shelter), how much shallow water lies
// before it, deep water within reach (for the whales), and high ground close behind. The best one is it.
import { smooth } from './noise.js';

const STEP = 60;                        // m between the places looked at
export const DEPTHS = [0.3, 7];         // m of water they lay in (in life mostly down to about 9 m)

/** How much of the horizon is shut off by land, seen from (x, z) on the sea: 0 open .. 1 landlocked. */
function shelter(island, x, z) {
  let shut = 0;
  for (let k = 0; k < 24; k++) {
    const a = k * 0.2617994, c = Math.cos(a), s = Math.sin(a);
    for (let d = 60; d <= 1500; d += 60) if (island.inland(x + c * d, z + s * d) > 10) { shut += 1; break; }
  }
  return shut / 24;
}

/** Every place that would do, the best first: [{ x, z, score, … }], (x, z) on the water 70 m off the beach. */
export function spawnBays(island, reach = 5400) {
  const all = [];
  for (let z = -reach; z <= reach; z += STEP) for (let x = -reach; x <= reach; x += STEP) {
    const e = island.inland(x, z);
    if (e > -45 || e < -105) continue;
    const shut = shelter(island, x, z);
    if (shut < 0.5) continue;
    let low = 0, shallow = 0, n = 0;                      // how much of the shore round about is beach, and of the water shallow
    for (let k = 0; k < 40; k++) {
      const a = k * 2.399963, r = 330 * Math.sqrt((k + 0.5) / 40), X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r, s = island.sample(X, Z);
      if (s.e > 0 && s.e < 60) { n++; low += s.cliffy < 0.35 && s.h < 9 ? 1 : 0; }
      if (s.h < -DEPTHS[0] && s.h > -DEPTHS[1]) shallow += 1 / 40;
    }
    if (n < 3 || low / n < 0.6 || shallow < 0.2) continue;
    let up = 0, deep = 0;                                 // the best lookout, and the nearest water for a whale
    for (let k = 0; k < 24; k++) for (const r of [180, 300, 420, 540]) { const s = island.sample(x + Math.cos(k * 0.2618) * r, z + Math.sin(k * 0.2618) * r); if (s.e > 0) up = Math.max(up, s.h - r * 0.06); }
    for (let k = 0; k < 24; k++) for (const r of [300, 450, 600, 750]) if (island.sample(x + Math.cos(k * 0.2618) * r, z + Math.sin(k * 0.2618) * r).h < -20) deep++;
    const score = 1.6 * smooth(0.5, 0.85, shut) + 1.2 * (low / n) + 1.3 * smooth(0.2, 0.5, shallow) + smooth(20, 90, up) + 0.9 * smooth(0, 12, deep);
    all.push({ x, z, score, shut, low: low / n, shallow, up, deep });
  }
  return all.sort((a, b) => b.score - a.score);
}
export const spawnBay = (island) => spawnBays(island)[0] ?? null;

export const SPAN = 1200, OUT = 260;    // m: the square round the bay that's mapped; and distance from the shore, as far as it's kept

/** The bay as the water's shader wants it (render/milt.js), n × n over SPAN m: { x0, z0, n, shore, streaks }.
 *  shore: RGBA bytes: m from the shore (0 on land .. OUT) · how heavily they spawn along here · the way the shore runs (x, z).
 *  streaks: RG bytes: two lots of blotches drawn out along the shore, as a current would draw them. */
export function miltMap(island, bay, n = 256) {
  // the middle of the sheltered shallows
  let cx = 0, cz = 0, c = 0;
  for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) {
    const x = bay.x + i * 70, z = bay.z + j * 70, e = island.inland(x, z);
    if (e < -10 && shelter(island, x, z) > 0.55) { cx += x; cz += z; c++; }
  }
  cx = c ? cx / c : bay.x; cz = c ? cz / c : bay.z;
  const x0 = Math.round(cx - SPAN / 2), z0 = Math.round(cz - SPAN / 2), px = SPAN / n, at = (i, j) => Math.min(Math.max(j, 0), n - 1) * n + Math.min(Math.max(i, 0), n - 1);
  const e = new Float32Array(n * n), fx = new Float32Array(n * n), fz = new Float32Array(n * n), S = 17, shut = new Float32Array(S * S);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) e[j * n + i] = island.inland(x0 + (i + 0.5) * px, z0 + (j + 0.5) * px);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) shut[j * S + i] = shelter(island, x0 + (i / (S - 1)) * SPAN, z0 + (j / (S - 1)) * SPAN);
  const shutAt = (u, v) => { const X = u * (S - 1), Y = v * (S - 1), i = Math.min(X | 0, S - 2), j = Math.min(Y | 0, S - 2), a = X - i, b = Y - j; return (shut[j * S + i] * (1 - a) + shut[j * S + i + 1] * a) * (1 - b) + (shut[(j + 1) * S + i] * (1 - a) + shut[(j + 1) * S + i + 1] * a) * b; };
  const shore = new Uint8Array(n * n * 4), streaks = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i, x = x0 + (i + 0.5) * px, z = z0 + (j + 0.5) * px;
    let gx = e[at(i + 2, j)] - e[at(i - 2, j)], gz = e[at(i, j + 2)] - e[at(i, j - 2)]; const l = Math.hypot(gx, gz) || 1; gx /= l; gz /= l;
    fx[k] = -gz; fz[k] = gx;
    const heavy = smooth(0.52, 0.74, shutAt((i + 0.5) / n, (j + 0.5) / n)) * smooth(0.55, 0.3, island.cliffiness(x, z)) * smooth(SPAN * 0.5, SPAN * 0.4, Math.hypot(x - cx, z - cz)) * (0.7 + 0.3 * smooth(-0.3, 0.25, island.fbm((x + 0.6 * z) / 190, (z - 0.6 * x) / 190, 3, 1702)));
    shore.set([Math.min(Math.max(-e[k] / OUT, 0), 1) * 255, heavy * 255, fx[k] * 127 + 128, fz[k] * 127 + 128], k * 4);
  }
  const blot = [0, 1].map((s) => Float32Array.from({ length: n * n }, (_, k) => { const x = (k % n) * px, z = ((k / n) | 0) * px; return 0.6 * island.noise(x / 17, z / 17, 1710 + s) + 0.4 * island.noise(x / 9, z / 9, 1720 + s); }));
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const sum = [0, 0]; let m = 0;
    for (const way of [1, -1]) {
      let x = i, y = j;
      for (let q = 0; q < 14; q++) { const k = at(Math.round(x), Math.round(y)), w = 1 - q / 14; sum[0] += blot[0][k] * w; sum[1] += blot[1][k] * w; m += w; x += fx[k] * way; y += fz[k] * way; }
    }
    streaks.set([128 + (sum[0] / m) * 330, 128 + (sum[1] / m) * 330, 0, 255].map((v) => Math.min(Math.max(v, 0), 255)), (j * n + i) * 4);
  }
  return { x0, z0, n, shore, streaks };
}
