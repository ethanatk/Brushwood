// The ground as it is drawn near you (render/terrain.js): flat triangles between points CELL apart (half that round a
// waterfall or a skerry), not the island's own smooth shape between them. On gentle ground the two are within a few cm; where it's
// steep they part company: a cliff that rises 35 m in 3 m is drawn as a slope cut straight across from its foot to
// its top, metres above where the real foot of it is. So whoever stands or climbs goes by this instead, and their
// feet are on the ground you see and their eyes never inside it.
import { HALF } from './island.js';

export const CELL = 1.5;                // m between the points of the finest tiles drawn
export const TILE = 96;                 // m: the size of those tiles
const FINE = 2;                         // round a waterfall or a skerry they split once more

/** Boxes round the waterfalls (rivers.js, `plan.falls`, FALL numbers each), inside which the ground is drawn finer. */
export function fallBoxes(F, fall) {
  const out = [];
  for (let f = 0; f < F.length; f += fall) out.push([Math.min(F[f], F[f + 3]) - 10, Math.min(F[f + 1], F[f + 4]) - 10, Math.max(F[f], F[f + 3]) + 10, Math.max(F[f + 1], F[f + 4]) + 10]);
  return out;
}

/** ... and round the skerries (skerries.js), whose steps and clefts would be lost otherwise. */
export const reefBoxes = (isl) => isl.skerries.reefsIn(-HALF, -HALF, HALF, HALF).map((R) => [R.x - R.r, R.z - R.r, R.x + R.r, R.z + R.r]);

/** Does the square tile at (x0, z0), `size` across, reach into any of `boxes`? */
export const touches = (boxes, x0, z0, size) => !!boxes?.some(([a, b, c, d]) => c > x0 && a < x0 + size && d > z0 && b < z0 + size);

export class Ground {
  /** island: world/island.js; fall: the length of each waterfall's entry (rivers.js FALL). */
  constructor(island, fall) {
    this.island = island; this.fall = fall;
    this.boxes = null;
    this.seen = [new Map(), new Map()];  // the height at each point drawn, by cell size: coarse, fine
    this.q = {};
  }

  /** How far apart the points are drawn about (x, z). */
  cell(x, z) {
    if (!this.boxes && this.island.waterPlan) this.boxes = [...fallBoxes(this.island.waterPlan.falls, this.fall), ...reefBoxes(this.island)];
    const x0 = -HALF + Math.floor((x + HALF) / TILE) * TILE, z0 = -HALF + Math.floor((z + HALF) / TILE) * TILE;
    return touches(this.boxes, x0, z0, TILE) ? CELL / FINE : CELL;
  }

  /** The ground at point (I, J) of a grid of cells c across, as the tile worker works it out (tileWorker.js). */
  at(I, J, c) {
    const m = this.seen[c < CELL ? 1 : 0], k = I * 65536 + J;
    let h = m.get(k);
    if (h === undefined) {
      if (m.size > 60000) m.clear();
      h = this.island.sample(-HALF + I * c, -HALF + J * c, 1.5 * c).h;
      m.set(k, h);
    }
    return h;
  }

  /** How high the ground is drawn at (x, z). */
  height(x, z) {
    const c = this.cell(x, z), u = (x + HALF) / c, v = (z + HALF) / c, I = Math.floor(u), J = Math.floor(v), fx = u - I, fz = v - J;
    // each cell is two triangles, split from its (I + 1, J) corner to its (I, J + 1) one (terrain.js sharedIndex)
    if (fx + fz <= 1) { const a = this.at(I, J, c); return a + (this.at(I + 1, J, c) - a) * fx + (this.at(I, J + 1, c) - a) * fz; }
    const d = this.at(I + 1, J + 1, c);
    return d + (this.at(I, J + 1, c) - d) * (1 - fx) + (this.at(I + 1, J, c) - d) * (1 - fz);
  }

  /** The nearest point of the drawn ground to (px, py, pz), looking no further than r across: { d, x, y, z } (d: Infinity, none). */
  nearest(px, py, pz, r, out = this.q) {
    const c = this.cell(px, pz), i0 = Math.floor((px - r + HALF) / c), i1 = Math.floor((px + r + HALF) / c), j0 = Math.floor((pz - r + HALF) / c), j1 = Math.floor((pz + r + HALF) / c);
    out.d = Infinity;
    const P = [px, py, pz], A = [0, 0, 0], B = [0, 0, 0], C = [0, 0, 0], Q = [0, 0, 0];
    const corner = (V, I, J) => { V[0] = -HALF + I * c; V[1] = this.at(I, J, c); V[2] = -HALF + J * c; };
    const tri = () => {
      closest(P, A, B, C, Q);
      const d = Math.hypot(P[0] - Q[0], P[1] - Q[1], P[2] - Q[2]);
      if (d < out.d) { out.d = d; out.x = Q[0]; out.y = Q[1]; out.z = Q[2]; }
    };
    for (let I = i0; I <= i1; I++) for (let J = j0; J <= j1; J++) {
      corner(A, I, J); corner(B, I, J + 1); corner(C, I + 1, J); tri();
      corner(A, I + 1, J); corner(B, I, J + 1); corner(C, I + 1, J + 1); tri();
    }
    return out;
  }
}

/** The point of triangle abc nearest p, into q (Ericson, Real-Time Collision Detection, 5.1.5). */
function closest(p, a, b, c, q) {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const set = (o, s, t) => { q[0] = o[0] + s * ab[0] + t * ac[0]; q[1] = o[1] + s * ab[1] + t * ac[1]; q[2] = o[2] + s * ab[2] + t * ac[2]; };
  const d1 = dot(ab, ap), d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return set(a, 0, 0);
  const bp = [p[0] - b[0], p[1] - b[1], p[2] - b[2]], d3 = dot(ab, bp), d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return set(a, 1, 0);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return set(a, d1 / (d1 - d3), 0);
  const cp = [p[0] - c[0], p[1] - c[1], p[2] - c[2]], d5 = dot(ab, cp), d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return set(a, 0, 1);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return set(a, 0, d2 / (d2 - d6));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + (d5 - d6)); q[0] = b[0] + w * (c[0] - b[0]); q[1] = b[1] + w * (c[1] - b[1]); q[2] = b[2] + w * (c[2] - b[2]); return; }
  const den = 1 / (va + vb + vc);
  set(a, vb * den, vc * den);
}
