// The woods as a small bird knows them: every limb it could stand on, and what there is to fly into. Worked out from the seed as they're asked for, and kept.
// The places in each kind of tree come from the models (world/limbs.js); who uses them: songbirds.js, and songbirdView.js, for how a bough sways.
import { ALDER, BOULDER, CROWNS, DEAD as DEADS, FIR_A, FIR_B, SAPLING } from '../world/limbs.js';
import { BRUSH_CELL, DEAD, ROCK_CELL, TREE_CELL, brushAt, rockAt, treeAt, trunk } from '../world/trees.js';

const HIGH = [24, 15, 12, 9];                      // m: how tall the wood of each kind of tree is
const LOW = 0.7;                                   // m: nothing lower than this is a limb; it might as well be the ground
const limbsOf = (t) => (t.kind === DEAD ? DEADS[t.look] : [FIR_A, FIR_B, ALDER][t.kind]);
const kept = new WeakMap();
/** The woods of an island: one, however many kinds of birds live in them. */
export const woodsOf = (isl) => { if (!kept.has(isl)) kept.set(isl, new Woods(isl)); return kept.get(isl); };

class Woods {
  constructor(isl) { this.isl = isl; this.trees = new Map(); this.low = new Map(); this.asked = []; this.plants = new Map(); }

  /** The tree of square (a, b), or null: treeAt()'s, and limbs, worked out when first wanted. */
  tree(a, b) {
    const k = a * 65536 + b;
    let t = this.trees.get(k);
    if (t === undefined) {
      if (this.trees.size > 20000) this.trees.clear();
      t = treeAt(this.isl, a, b);
      if (t && t.kind === DEAD) t.id = `${a},${b}`;
      this.trees.set(k, t);
    }
    return t;
  }

  /** The places on one of the models, stood at { x, y, z, scale, rot }: { x, y, z, high: m over the ground, along: which way the twig goes, or null, thick,
   *  id: the dead tree it's on, if one, bush: is it one of the plants that are cleared from round a camp?, from: what it's on, sway, phase, seen: from where (limbs.js) }. */
  stand(t, list, bush = false) {
    const c = Math.cos(t.rot), s = Math.sin(t.rot), k = t.scale, out = [], H = (x, z) => this.isl.height(x, z);
    // under a tree the ground is taken for a plane: asking after every limb would be slow
    const tree = list.length > 20, h0 = tree && H(t.x, t.z), gx = tree && (H(t.x + 2.5, t.z) - H(t.x - 2.5, t.z)) / 5, gz = tree && (H(t.x, t.z + 2.5) - H(t.x, t.z - 2.5)) / 5;
    for (const [x, y, z, dir, thick, sway, phase, seen] of list) {
      const p = { x: t.x + (x * c + z * s) * k, y: t.y + y * k, z: t.z + (z * c - x * s) * k, along: dir === null ? null : dir - t.rot, thick: thick * k, id: t.id ?? null, flat: false, bush, from: t, sway, phase, seen };
      p.high = p.y - (tree ? h0 + gx * (p.x - t.x) + gz * (p.z - t.z) : H(p.x, p.z));
      if (p.high > (tree ? LOW + 0.7 : LOW)) out.push(p);
    }
    return out;
  }
  limbs(a, b) { const t = this.tree(a, b); return t ? (t.limbs ??= this.stand(t, limbsOf(t))) : []; }

  /** Those on the saplings and boulders of a square: none until it has been looked over (step()), as that takes a while. */
  lower(a, b) {
    const k = a * 65536 + b, had = this.low.get(k);
    if (had) return had;
    if (had === undefined) { if (this.low.size > 6000) this.low.clear(); this.low.set(k, null); this.asked.push([a, b, k]); }
    return [];
  }
  /** Each frame: look over one square, if any was asked for. */
  step() {
    const q = this.asked.pop();
    if (!q) return;
    if (this.asked.length > 200) { for (const [, , k] of this.asked) this.low.delete(k); this.asked.length = 0; }
    const [a, b, k] = q, out = [], x0 = a * TREE_CELL, z0 = b * TREE_CELL, x1 = x0 + TREE_CELL, z1 = z0 + TREE_CELL, inside = (t) => t && t.x >= x0 && t.x < x1 && t.z >= z0 && t.z < z1;
    for (let i = Math.floor(x0 / BRUSH_CELL) - 1; i * BRUSH_CELL < x1; i++) for (let j = Math.floor(z0 / BRUSH_CELL) - 1; j * BRUSH_CELL < z1; j++) { const t = brushAt(this.isl, i, j); if (inside(t) && t.kind === 2) out.push(...this.stand(t, SAPLING, true)); }
    for (let i = Math.floor(x0 / ROCK_CELL) - 1; i * ROCK_CELL < x1; i++) for (let j = Math.floor(z0 / ROCK_CELL) - 1; j * ROCK_CELL < z1; j++) { const t = rockAt(this.isl, i, j); if (inside(t)) out.push(...this.stand(t, BOULDER[t.look])); }
    this.low.set(k, out);
  }

  /** Every place within r m of (x, z), lo to hi m over the ground. */
  around(x, z, r, lo, hi) {
    const out = [], take = (p) => { if (p.high >= lo && p.high <= hi && (p.x - x) ** 2 + (p.z - z) ** 2 < r * r) out.push(p); }, wide = r + 6;
    for (let a = Math.floor((x - wide) / TREE_CELL); a * TREE_CELL <= x + wide; a++) for (let b = Math.floor((z - wide) / TREE_CELL); b * TREE_CELL <= z + wide; b++) {
      const t = this.tree(a, b);
      if (t && Math.hypot(t.x - x, t.z - z) < r + 6 * t.scale) this.limbs(a, b).forEach(take);
      if (lo < 4 && (a + 1) * TREE_CELL > x - r && a * TREE_CELL < x + r && (b + 1) * TREE_CELL > z - r && b * TREE_CELL < z + r) this.lower(a, b).forEach(take);
    }
    return out;
  }

  /** How far it is to the middle of the nearest fern, shrub or sapling: m, 1.3 at most. */
  gap(x, z) {
    let best = 1.3;
    const a = Math.floor(x / BRUSH_CELL), b = Math.floor(z / BRUSH_CELL);
    for (let i = a - 1; i <= a + 1; i++) for (let j = b - 1; j <= b + 1; j++) {
      const k = i * 65536 + j;
      let t = this.plants.get(k);
      if (t === undefined) { if (this.plants.size > 30000) this.plants.clear(); t = brushAt(this.isl, i, j); t = t && { x: t.x, z: t.z }; this.plants.set(k, t); }
      if (t) best = Math.min(best, Math.hypot(t.x - x, t.z - z));
    }
    return best;
  }
  /** Do the leaves of a tree, other than `own`, hang between a and b, { x, y, z }? The firs' and alders' crowns are taken for round. */
  screened(a, b, own = null) {
    const dx = b.x - a.x, dz = b.z - a.z, L = dx * dx + dz * dz + 1e-6, i0 = Math.floor((Math.min(a.x, b.x) - 6) / TREE_CELL), i1 = Math.floor((Math.max(a.x, b.x) + 6) / TREE_CELL), j0 = Math.floor((Math.min(a.z, b.z) - 6) / TREE_CELL), j1 = Math.floor((Math.max(a.z, b.z) + 6) / TREE_CELL);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const t = this.tree(i, j);
      if (!t || t === own || t.kind === DEAD) continue;
      const u = Math.min(Math.max(((t.x - a.x) * dx + (t.z - a.z) * dz) / L, 0), 1), h = (a.y + (b.y - a.y) * u - t.y) / t.scale;
      if (h >= 0 && Math.hypot(a.x + dx * u - t.x, a.z + dz * u - t.z) < 0.85 * t.scale * (CROWNS[t.kind][Math.floor(h)] ?? 0)) return true;
    }
    return false;
  }
  /** How well a bird on the limb p shows to someone's eyes, 0..1. */
  shown(p, eyes) {
    const t = p.from, dx = eyes.x - p.x, dz = eyes.z - p.z, c = Math.cos(t.rot), s = Math.sin(t.rot), k = (Math.atan2(dx * s + dz * c, dx * c - dz * s) / (Math.PI / 6) + 12) % 12, low = Math.atan2(p.y - eyes.y, Math.hypot(dx, dz)) > 0.38 ? 12 : 0, a = Math.floor(k), f = k - a;
    const v = (1 - f) * ((p.seen >> (low + a)) & 1) + f * ((p.seen >> (low + ((a + 1) % 12))) & 1);
    return v && !this.screened(p, eyes, p.bush ? null : t) ? v : 0;
  }
  /** How open a bit of ground is, 0..1; and if someone's eyes are given, { x, y, z }, how well they could see a bird there past the plants. */
  open(x, y, z, eyes) {
    let v = Math.min(this.gap(x, z), 1);
    if (!eyes) return v;
    const m = Math.hypot(eyes.x - x, eyes.z - z), up = Math.max(eyes.y - y, 0.3) / m;
    for (let s = 0.5; s < m - 0.7 && s * up < 0.9; s += 0.6) { const u = s / m, g = this.gap(x + (eyes.x - x) * u, z + (eyes.z - z) * u); if (g < 0.5) v -= 0.25; }
    return v <= 0 ? 0 : this.screened({ x, y: y + 0.1, z }, eyes) ? v * 0.3 : v;
  }

  /** Is there a trunk within `room` m of (x, y, z)? standing(id): is that dead tree still up? */
  trunkAt(x, y, z, room, standing) {
    const a = Math.floor(x / TREE_CELL), b = Math.floor(z / TREE_CELL);
    for (let i = a - 1; i <= a + 1; i++) for (let j = b - 1; j <= b + 1; j++) {
      const t = this.tree(i, j);
      if (!t) continue;
      const up = (y - t.y) / (HIGH[t.kind] * t.scale);
      if (up < 1 && Math.hypot(t.x - x, t.z - z) < trunk(t) * (1.15 - 0.95 * Math.max(up, 0)) + room && !(t.id && !standing(t.id))) return true;
    }
    return false;
  }
}
