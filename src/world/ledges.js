// Ledges and outcrops on the cliffs: rock that stands out from a face, in the way of whoever climbs it. One climbs round
// them, and can stand on top to rest and look about. The rocks themselves are made in blender/ledges.py, which also
// measures them: how high the top and the underside of each are, so that feet are on the rock one sees.
//
// Where they are depends on the seed alone, never on the order in which places are asked for, so everyone has the same.
// Every steep cell of the ground as drawn (ground.js) puts one up for each LEVEL of height it spans; of any two too near
// each other the one with the lower draw stands. So there's always room to climb between two of them, and round either.
//
// Same arithmetic rules as noise.js: + - * / sqrt and integer hashing only (but for the way they're turned, at the end).
import { inMouth } from './caveSites.js';
import { CELL } from './ground.js';
import { HALF } from './island.js';

/** Half the width of each, how far out it reaches and how far down (m, at scale 1), as blender/ledges.py measured them (assets/models/ledges.json). */
export const LOOKS = [{ hw: 3.01, out: 1.5, thick: 1.84 }, { hw: 2.32, out: 1.52, thick: 2.36 }, { hw: 3.59, out: 1.61, thick: 1.93 }, { hw: 1.69, out: 1.79, thick: 3.19 }, { hw: 2.44, out: 1.39, thick: 3.98 }];
export const LEDGE = 6;                 // numbers each: x, y, z (the middle of its top, at the face), scale, rot, look

const LEVEL = 2;                        // m of height
const GRADE = 1.95;                     // rise over run: a face at least this steep all about it (climbing begins at 1.73)
export const GAP = 2.2;                 // m of bare rock between two side by side: a climber is 1 m wide
export const ROOM = 3.6;                // m of it between the underside of one and the top of another below it
const FOOT = 3.2;                       // m its top is, at least, over ground out in front of it: nobody walks into it
const BLOCK = 8;                        // cells: ground this wide that is nearly level is passed over at a glance
const REACH = 10;                       // cells: how far off another can be that's too near

const KEY = (i, j) => i * 65536 + j;

/** The ledges whose middles lie in the square (x0, z0), size m wide, one after another, LEDGE numbers each. ground: world/ground.js. */
export function ledgesIn(isl, ground, x0, z0, size) {
  const { hash, noise } = isl, cells = new Map(), steep = new Map(), out = [];
  const at = (I, J) => ground.at(I, J, CELL);

  /** Is there a rise of any height in this block of cells? */
  const rises = (bi, bj) => {
    const k = KEY(bi, bj);
    let v = steep.get(k);
    if (v === undefined) {
      let lo = Infinity, hi = -Infinity;
      for (let b = 0; b <= 2; b++) for (let a = 0; a <= 2; a++) { const h = at((bi + a / 2) * BLOCK, (bj + b / 2) * BLOCK); lo = Math.min(lo, h); hi = Math.max(hi, h); }
      steep.set(k, (v = hi - lo > 5 && hi > 4));
    }
    return v;
  };

  /** Those a cell puts up: { x, y, z, scale, look, hw, draw }. */
  const put = (I, J) => {
    const k = KEY(I, J);
    let v = cells.get(k);
    if (v) return v;
    cells.set(k, (v = []));
    if (!rises(Math.floor(I / BLOCK), Math.floor(J / BLOCK))) return v;
    let lo = null, hi = null;
    for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const h = at(I + a, J + b); if (!lo || h < lo[2]) lo = [a, b, h]; if (!hi || h > hi[2]) hi = [a, b, h]; }
    if (hi[2] - lo[2] < CELL * GRADE) return v;
    for (let n = Math.ceil(lo[2] / LEVEL); n * LEVEL < hi[2]; n++) {
      const y = n * LEVEL + (hash(I, J, 2000 + n) - 0.5) * 1.6;
      if (y <= Math.max(lo[2], 4) || y >= hi[2]) continue;
      const f = (y - lo[2]) / (hi[2] - lo[2]), x = -HALF + (I + lo[0] + (hi[0] - lo[0]) * f) * CELL, z = -HALF + (J + lo[1] + (hi[1] - lo[1]) * f) * CELL;
      const look = Math.floor(hash(I, J, 3000 + n) * LOOKS.length), q = hash(I, J, 4000 + n), scale = 0.75 + 0.7 * q * q;
      // they keep to certain beds of the rock, which are tilted (terrainMaterial.js layAt), rather than lying about anyhow
      const lay = (y + 0.085 * x - 0.052 * z) / 9.5, off = Math.abs(lay - Math.floor(lay) - 0.5) * 2;
      // and gather in some places, leaving others bare
      if (hash(I, J, 6000 + n) > 0.32 + 1.3 * noise((x + 0.8 * y) / 42, (z - 0.6 * y) / 42, 641)) continue;
      v.push({ x, y, z, scale, look, hw: LOOKS[look].hw * scale, low: y - LOOKS[look].thick * scale, draw: hash(I, J, 5000 + n) + 0.7 * off });
    }
    return v;
  };

  const i0 = Math.ceil((x0 + HALF) / CELL - 1), i1 = Math.ceil((x0 + size + HALF) / CELL), j0 = Math.ceil((z0 + HALF) / CELL - 1), j1 = Math.ceil((z0 + size + HALF) / CELL);
  for (let J = j0; J < j1; J++) for (let I = i0; I < i1; I++) for (const c of put(I, J)) {
    if (c.x < x0 || c.z < z0 || c.x >= x0 + size || c.z >= z0 + size) continue;
    let first = true;
    for (let b = -REACH; b <= REACH && first; b++) for (let a = -REACH; a <= REACH && first; a++) for (const o of put(I + a, J + b)) {
      if (o === c || o.draw > c.draw || c.low - o.y >= ROOM || o.low - c.y >= ROOM) continue;
      const dx = o.x - c.x, dz = o.z - c.z, near = o.hw + c.hw + GAP;
      if (dx * dx + dz * dz < near * near) { first = false; break; }
    }
    if (first) { const s = seat(isl, ground, c); if (s) out.push(s.x, c.y, s.z, c.scale, Math.atan2(s.nx, s.nz), c.look); }
  }
  return out;
}

/** Where on the face c sits, and which way is out from it: { x, z, nx, nz }, or null if the rock there won't have it. */
function seat(isl, ground, c) {
  const h = (x, z) => ground.height(x, z), e = 2, gx = h(c.x + e, c.z) - h(c.x - e, c.z), gz = h(c.x, c.z + e) - h(c.x, c.z - e), g = Math.sqrt(gx * gx + gz * gz);
  if (g < 2 * e * GRADE) return null;
  const nx = -gx / g, nz = -gz / g, { out, thick } = LOOKS[c.look], far = out * c.scale;
  // along the face: how far in or out it is at that height
  const vs = [], n = Math.ceil(c.hw / 0.7);
  for (let k = -n - 1; k <= n + 1; k++) {                       // (and a little past either end)
    const u = (k / n) * c.hw, x = c.x + nz * u, z = c.z - nx * u;
    let v = null, was = h(x - nx * 3, z - nz * 3);
    if (was < c.y) return null;
    for (let w = -2.75; w <= 3; w += 0.25) {
      const now = h(x + nx * w, z + nz * w);
      if (now < c.y) { v = w - 0.25 * (c.y - now) / (was - now); break; }
      was = now;
    }
    if (v === null) return null;
    vs.push(v);
  }
  const mid = [...vs].sort((a, b) => a - b)[Math.floor(vs.length / 2)];
  for (const v of vs) if (v - mid > 0.8 || v - mid < -1.3) return null;
  const x = c.x + nx * mid, z = c.z + nz * mid;
  if (ground.cell(x, z) < CELL) return null;                    // by a waterfall
  for (let k = -1; k <= 1; k++) {
    const px = x + nz * c.hw * k, pz = z - nx * c.hw * k, foot = h(px + nx * (far + 0.5), pz + nz * (far + 0.5));
    if (foot > c.y - FOOT || h(px - nx * 1.3, pz - nz * 1.3) < c.y + 1.7) return null;      // rock enough below it, and over it
    if (isl.mouths && (inMouth(isl.mouths, px + nx * 3, pz + nz * 3) || inMouth(isl.mouths, px - nx * 4, pz - nz * 4))) return null;
    const s = isl.sample(px + nx * (far + 1), pz + nz * (far + 1)), low = c.y - thick * c.scale;
    if (low < 2.5 || (s.water.depth > -0.5 && s.h > 0) || s.water.spray > 0.05) return null;       // over a river, or in reach of the waves
  }
  return { x, z, nx, nz };
}

const BIN = 8;                          // m
export const UP = 0.5;                  // m: how far over the feet the top of one can be and still be stepped up on

/** The ledges about, as things to stand on and to be in the way. kit: assets/models/ledges.json. */
export class Ledges {
  constructor(kit) { this.kit = kit; this.bins = new Map(); this.squares = new Set(); }

  /** A square's have come (ledgesIn). */
  add(key, list) {
    if (this.squares.has(key)) return;
    this.squares.add(key);
    for (let t = 0; t < list.length; t += LEDGE) {
      const k = this.kit[list[t + 5]], s = list[t + 3], o = { x: list[t], y: list[t + 1], z: list[t + 2], s, k, sin: Math.sin(list[t + 4]), cos: Math.cos(list[t + 4]) }, r = Math.sqrt(k.hw * k.hw + 2.6) * s;
      for (let i = Math.floor((o.x - r) / BIN); i <= Math.floor((o.x + r) / BIN); i++) for (let j = Math.floor((o.z - r) / BIN); j <= Math.floor((o.z + r) / BIN); j++) {
        const key = `${i},${j}`;
        if (!this.bins.has(key)) this.bins.set(key, []);
        this.bins.get(key).push(o);
      }
    }
  }

  about(x, z) { return this.bins.get(`${Math.floor(x / BIN)},${Math.floor(z / BIN)}`) ?? NONE; }

  /** How high the rock of ledge o is at (x, z), its top or its underside (`which`: 'top' or 'low'), or null: it isn't there. */
  level(o, x, z, which) {
    const { k } = o, dx = (x - o.x) / o.s, dz = (z - o.z) / o.s, a = (dx * o.cos - dz * o.sin - k.x0) / k.step, b = (dx * o.sin + dz * o.cos - k.z0) / k.step;
    const i = Math.floor(a), j = Math.floor(b);
    if (i < 0 || j < 0 || i >= k.nx - 1 || j >= k.nz - 1) return null;
    const A = k[which], q = i * k.nz + j, fa = a - i, fb = b - j;
    let sum = 0, w = 0;
    for (const [v, f] of [[A[q], (1 - fa) * (1 - fb)], [A[q + 1], (1 - fa) * fb], [A[q + k.nz], fa * (1 - fb)], [A[q + k.nz + 1], fa * fb]]) if (v !== null) { sum += v * f; w += f; }
    return w < 0.5 ? null : o.y + (sum / w / 100) * o.s;
  }

  /** The top of the ledge that someone whose feet are at y would stand on at (x, z); -Infinity: none. */
  top(x, z, y) {
    let best = -Infinity;
    for (const o of this.about(x, z)) {
      if (o.y > y + UP + 0.5 || o.y < best - 1) continue;
      const t = this.level(o, x, z, 'top');
      if (t !== null && t <= y + UP && t > best) best = t;
    }
    return best;
  }

  /** Is (x, y, z) in the rock of one, or within `pad` m over or under it? */
  solid(x, y, z, pad = 0) {
    for (const o of this.about(x, z)) {
      if (y > o.y + 0.5 + pad || y < o.y - o.k.thick * o.s - pad) continue;
      const t = this.level(o, x, z, 'top');
      if (t !== null && y < t + pad && y > this.level(o, x, z, 'low') - pad) return true;
    }
    return false;
  }
}
const NONE = [];
