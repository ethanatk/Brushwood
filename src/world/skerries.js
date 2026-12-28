// Skerries: low rocks standing out of the sea off the island's open, rocky points, washed bare by the waves.
//
// They're what is left where a headland or a stack has been worn down, so they have the shape of the rock itself. It lies in beds,
// tilted the same way all over the island (as the colored ones in terrainMaterial.js do). So each has a long, smooth slab that dips into the
// sea on one side, and on the other the beds' broken ends, going down in steps. The sea has worn clefts along the joints,
// which run about straight down the slab, and a few across. And the rocks of a reef lie in a line along the beds, big and small.
//
// The same arithmetic rules as island.js: + - * / sqrt and integer hashing only. Nothing is stored but what was worked out for a cell.
import { smooth } from './noise.js';

export const CELL = 700;                // m: a reef at most to each square of this size
const REACH = 92;                       // m: no reef reaches further than this from its middle
const TRIES = 40;
const DIP = [0.853, -0.522];            // the way the beds go down

/** inland(x, z): m from the shore (negative at sea); cliffiness: 0 sand .. 1 rock; stacks: the height of the sea stacks there. */
export function createSkerries({ hash, noise }, { inland, cliffiness, stacks }) {
  const cells = new Map();

  /** The reef of the square (i, j), or null: { x, z, r, rocks }. */
  function reefOf(i, j) {
    const k = (i + 512) * 1024 + j + 512;
    let R = cells.get(k);
    if (R === undefined) cells.set(k, R = plan(i, j));
    return R;
  }

  function plan(i, j) {
    let best = null, top = 0;
    for (let t = 0; t < TRIES; t++) {
      const x = i * CELL + REACH + hash(i * 31 + t, j, 401) * (CELL - 2 * REACH), z = j * CELL + REACH + hash(i * 31 + t, j, 402) * (CELL - 2 * REACH);
      const e = inland(x, z);
      if (e > -75 || e < -260) continue;
      const rocky = cliffiness(x, z);
      if (rocky < 0.22) continue;
      // open: sea nearly all round, a little way off and further out
      let sea = 0, clear = stacks(x, z) < -8;
      for (const [a, b] of [[1, 0], [0.7, 0.7], [0, 1], [-0.7, 0.7], [-1, 0], [-0.7, -0.7], [0, -1], [0.7, -0.7]]) {
        if (inland(x + a * 330, z + b * 330) < -30) sea++;
        if (inland(x + a * 800, z + b * 800) < -30) sea++;
        if (inland(x + a * 60, z + b * 60) > -25 || stacks(x + a * 20, z + b * 20) > -8 || stacks(x + a * 42, z + b * 42) > -8 || stacks(x + a * 70, z + b * 70) > -8) clear = false;
      }
      if (!clear || sea < 9) continue;
      const score = sea / 16 + 0.4 * rocky + 0.25 * hash(i * 31 + t, j, 403);
      if (score > top) { top = score; best = { x, z }; }
    }
    if (!best || hash(i, j, 404) > 0.8) return null;
    // the way its beds go down (d) and along them (s)
    const turn = (hash(i, j, 405) - 0.5) * 0.9, l = Math.sqrt(1 + turn * turn);
    const dx = (DIP[0] - DIP[1] * turn) / l, dz = (DIP[1] + DIP[0] * turn) / l;
    const R = { ...best, i, j, dx, dz, dip: 0.13 + 0.07 * hash(i, j, 406), bed: 0.6 + 0.45 * hash(i, j, 407), r: 0, rocks: [] };
    const add = (n, u, v, A, B, top) => { R.rocks.push({ u, v, A, B, top, n: (i * 53 + j * 17) * 16 + n }); R.r = Math.min(Math.max(R.r, Math.sqrt(u * u + v * v) + A + 30), REACH); };
    const h = (n, s) => hash(i * 19 + n, j, 410 + s);
    const A = 15 + 8 * h(0, 0), B = 11 + 5 * h(0, 1);
    add(0, 0, 0, A, B, 2.6 + 1.3 * h(0, 2));
    // the rest of it, along the beds to both sides, lower and smaller the further out
    let a = A, b = -A;
    const more = 2 + Math.floor(3.99 * h(1, 3));
    for (let n = 1; n <= more; n++) {
      const small = 1 - 0.16 * n, L = (3 + 7 * h(n, 4)) * small, W = L * (0.55 + 0.35 * h(n, 5)), gap = 1.5 + 6 * h(n, 6), side = h(n, 7) < (n % 2 ? 0.8 : 0.2);
      const u = side ? a + gap + L : b - gap - L;
      if (side) a = u + L; else b = u - L;
      if (Math.sqrt(u * u) + L > REACH - 30) continue;
      add(n, u, (h(n, 8) - 0.5) * 11, L, W, 0.35 + (0.5 + 1.5 * h(n, 9)) * Math.min(L / 7, 1));
    }
    return R;
  }

  const abs = Math.abs;
  /** One rock's height at u along the beds and v up them (against the dip), from its own middle. */
  function rock(R, q, u, v, x, z) {
    const { A, B, n } = q;
    // its outline, uneven
    const uu = u + 0.16 * A * noise(v / 6 + n, u / 9, 421), vv = v + 0.22 * B * noise(u / 7 + n, v / 8, 422) + 0.8 * noise(u / 2.6, v / 2.6 + n, 423);
    const a = uu / A, b = vv / B, r = Math.sqrt(a * a + b * b);
    if ((r - 1) * B > 34) return -1e9;
    // how much is worn off the top bed: little in the middle, more toward the edges, but the slab runs on clean down into the sea
    let worn = (3 - 2.1 * smooth(0, -0.7, b)) * smooth(0.45, 1.05, r) + 0.75 * noise(x / 8.5, z / 8.5, 424) + 0.3 * noise(x / 3.1, z / 3.1, 425);
    if (worn < 0) worn *= 0.25;
    // it comes off bed by bed: flat on each, with a step between
    const k = Math.floor(worn / R.bed), f = worn / R.bed - k;
    worn = R.bed * (k + 0.1 * f + 0.9 * smooth(0.74, 0.99, f));
    // and past its edge down into the sea: over a shoal some meters wide, where the waves break, then steeply to the bed
    if (r > 0.95) { const d = (r - 0.95) * B; worn += 0.36 * d + 0.6 * Math.max(d - 7, 0); }
    // clefts along the joints: down the slab, and fewer across it
    let cleft = 0;
    const joint = (p, w, S, salt, much) => {
      const c = p / S + 0.5 * noise(w / 14, n, salt) * 0.4, m = Math.floor(c + 0.5), at = abs(c - m - 0.5 * (hash(m, n, salt + 1) - 0.5)) * S, g = hash(m, n, salt + 2);
      if (g < much) { const wide = 0.75 + 0.9 * hash(m, n, salt + 3); cleft = Math.max(cleft, (0.7 + 1.7 * hash(m, n, salt + 4)) * (1 - smooth(0.35 * wide, wide, at)) * (0.55 + 0.45 * noise(w / 5, m + n, salt + 5))); }
    };
    joint(u + 0.25 * v, v, 6.5, 430, 0.62);
    joint(v - 0.2 * u, u, 8.5, 440, 0.4);
    return q.top + (v - B) * R.dip - worn - cleft * smooth(1.5, 0.8, r) + 0.07 * noise(x / 1.7, z / 1.7, 426);
  }

  /** How high the rock of a reef stands at (x, z), or -1e9. */
  function at(x, z) {
    const R = reefOf(Math.floor(x / CELL), Math.floor(z / CELL));
    if (!R) return -1e9;
    const px = x - R.x, pz = z - R.z;
    if (px * px + pz * pz > R.r * R.r) return -1e9;
    const v = -(px * R.dx + pz * R.dz), u = px * -R.dz + pz * R.dx;
    let best = -1e9;
    for (const q of R.rocks) { const h = rock(R, q, u - q.u, v - q.v, x, z); if (h > best) best = h; }
    return best;
  }

  /** Every reef that reaches into a square of the world. */
  function reefsIn(x0, z0, x1, z1) {
    const out = [];
    for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) {
      const R = reefOf(i, j);
      if (R && R.x + R.r > x0 && R.x - R.r < x1 && R.z + R.r > z0 && R.z - R.r < z1) out.push(R);
    }
    return out;
  }
  return { at, reefsIn, reefOf };
}
