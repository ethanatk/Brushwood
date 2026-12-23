// Where the island's water is heard from: the shore, the rivers and the falls, each as one sound made of many.
//
// A river isn't heard from a point but along its whole length. So every stretch of it near you adds its own power
// (sound of many separate sources adds as power, not as loudness), falling off with the square of its distance:
// that makes a river fade the way a line of sound should, slower than a point, and surround you when you stand in
// it. What comes out is { g, x, z }: how loud, and the way it comes from (a unit vector if it's all from one side, near zero
// if it's all round you). No browser or three.js in here: tools/checkSound.mjs tries it out.
import { SEG, FALL } from '../world/rivers.js';
import { HALF } from '../world/island.js';

const smooth = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };

/** Many sources heard as one. */
class Sum {
  constructor() { this.clear(); }
  clear() { this.p = this.x = this.z = this.d = 0; }
  /** A source of this power at (dx, dz) from you, d away in all. */
  add(p, dx, dz, d) { this.p += p; const k = p / Math.max(d, 1.5); this.x += dx * k; this.z += dz * k; this.d += p * d; }
  /** far: about how far off it is, m. */
  get() { const p = this.p || 1; return { g: Math.sqrt(this.p), x: this.x / p, z: this.z / p, far: this.d / p }; }
}

export class Waters {
  constructor(island) {
    this.island = island;
    this.shore = [];            // { x, z, cliff }: a spot every 40 m or so along the coast
    this.sums = { surf: new Sum(), stream: new Sum(), river: new Sum(), rapids: new Sum(), falls: new Sum(), cataract: new Sum() };
  }

  /** Find the coast on a coarse map of the island: size² heights (every other number of H) over ±HALF. */
  setMap(H, size) {
    const step = (2 * HALF) / size, at = (i, j) => H[(j * size + i) * 2], out = [];
    const mark = (i, j, i2, j2) => {
      const a = at(i, j), b = at(i2, j2);
      if (a > 0 === b > 0) return;
      const t = a / (a - b), x = -HALF + (i + 0.5 + (i2 - i) * t) * step, z = -HALF + (j + 0.5 + (j2 - j) * t) * step;
      if (this.island.inland(x, z) > 120) return;           // a hollow inland, not the sea
      out.push({ id: out.length, x, z, land: a > 0 ? [i, j] : [i2, j2], sea: a > 0 ? [i2, j2] : [i, j], step });
    };
    for (let j = 0; j < size - 1; j++) for (let i = 0; i < size - 1; i++) { mark(i, j, i + 1, j); mark(i, j, i, j + 1); }
    this.shore = out;
  }

  /** Put a shore spot right on the water's edge: the map alone is some metres out. */
  settle(s) {
    if (s.done) return s;
    s.done = true;
    const c = ([i, j]) => [-HALF + (i + 0.5) * s.step, -HALF + (j + 0.5) * s.step];
    let a = c(s.land), b = c(s.sea);
    for (let k = 0; k < 8; k++) { const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (this.island.height(m[0], m[1]) > 0) a = m; else b = m; }
    [s.x, s.z] = a;
    s.cliff = this.island.sample(s.x, s.z).cliffy;
    return s;
  }

  /** The nearest few spots on the shore, within far m of you: [{ x, z, cliff, d }]. */
  shoreNear(x, z, far, most) {
    const near = [];
    for (const s of this.shore) if (Math.abs(s.x - x) < far + 30 && Math.abs(s.z - z) < far + 30) { this.settle(s); s.d = Math.hypot(s.x - x, s.z - z); if (s.d < far) near.push(s); }
    near.sort((a, b) => a.d - b.d);
    // on a slanting coast the map gives two spots side by side: one will do
    const out = [];
    for (const s of near) { if (out.length >= most) break; if (out.every((o) => Math.hypot(o.x - s.x, o.z - s.z) > 18)) out.push(s); }
    return out;
  }

  /** Everything at once, from (x, y, z): { surf, stream, river, rapids, falls, cataract }, each { g, x, z, far }. */
  hear(x, y, z) {
    const S = this.sums;
    for (const k in S) S[k].clear();
    for (const s of this.shore) {
      const dx = s.x - x, dz = s.z - z, d2 = dx * dx + dz * dz;
      if (d2 > 1500 * 1500) continue;
      const d = Math.sqrt(d2 + y * y), beyond = 0.3 + 0.7 * smooth(20, 90, d);       // the waves nearest you are heard one by one (soundscape.js)
      S.surf.add((beyond * 37 * Math.exp(-d / 210)) / (d * d + 625), dx, dz, d);     // hills, trees and plain distance soak it up on the way inland
    }
    const plan = this.island.waterPlan;
    if (plan) { this.rivers(plan.segs, x, y, z); this.fallsOf(plan.falls, x, y, z); }
    return Object.fromEntries(Object.entries(S).map(([k, s]) => [k, s.get()]));
  }

  rivers(segs, x, y, z) {
    const S = this.sums;
    for (let o = 0; o < segs.length; o += SEG) {
      const ax = segs[o] - x, az = segs[o + 1] - z;
      if (ax > 260 || ax < -260 || az > 260 || az < -260 || segs[o + 11] >= 0 || segs[o + 2] < 0.05) continue;   // (a waterfall is heard as one, and out in the sea it's only the sea)
      const ex = segs[o + 4] - segs[o], ez = segs[o + 5] - segs[o + 1], l2 = ex * ex + ez * ez || 1;
      const t = Math.min(Math.max(-(ax * ex + az * ez) / l2, 0), 1), dx = ax + ex * t, dz = az + ez * t, dy = segs[o + 2] - y + 1;
      const v = segs[o + 9], w = segs[o + 3] + segs[o + 7], white = segs[o + 16];
      // from the near side of a big one, not the middle of it
      const flat = Math.max(Math.sqrt(dx * dx + dz * dz) - Math.max(w / 2 - 4, 0) * 0.85, 0), d2 = flat * flat + dy * dy, d = Math.sqrt(d2);
      // a deep slow reach is all but silent; it's white water that is loud, and the more of it there is the further it carries
      const p = (smooth(0.18, 1.3, v) * (1 + 0.8 * white * smooth(8, 30, w)) * Math.sqrt(l2) * Math.min(w / 4, 2.5) * Math.exp(-d / (60 + 50 * white * smooth(8, 30, w)))) / (d2 + 6);
      if (p < 1e-7) continue;
      const fast = smooth(0.2, 0.65, white), wide = smooth(3.4, 6.5, w);
      if (fast > 0) S.rapids.add(p * fast * (0.6 + 0.6 * wide), dx, dz, d);
      if (fast < 1) { S.river.add(p * (1 - fast) * wide, dx, dz, d); S.stream.add(p * (1 - fast) * (1 - wide), dx, dz, d); }
    }
  }

  fallsOf(F, x, y, z) {
    for (let f = 0; f < F.length; f += FALL) {
      const dx = F[f + 3] - x, dz = F[f + 4] - z, d0 = Math.hypot(dx, dz);           // from its foot, where the water lands
      if (d0 > 1200) continue;
      const drop = F[f + 2] - F[f + 5], w = F[f + 6] * 2, up = Math.min(Math.max(y - F[f + 5], 0), drop), dy = y - F[f + 5] - up * 0.4;
      const d = Math.hypot(d0, dy), size = (w * drop) / 12, r = 5 + 0.25 * drop;
      const p = (Math.min(size, 9) * r * r * Math.exp(-d / (90 + 9 * drop))) / (d * d + r * r), big = smooth(8, 15, drop);
      if (big < 1) this.sums.falls.add(p * (1 - big), dx, dz, d);
      if (big > 0) this.sums.cataract.add(p * big, dx, dz, d);
    }
  }
}
