// The herring spawn (trial, waiting for Ethan's approval: WILDLIFE.md, "The herring spawn"): when it is, how far it has come, and where the shoals lie.
//
// All of it follows from the island's seed and the clock, so everyone in a game sees the same without a word being sent.
// It builds from first light on its first day, is at its height that afternoon and the next morning, and pales away by the evening
// after. The eggs stay a day or two longer.
import { TREE_CELL, treeAt } from '../world/trees.js';
import { miltMap, OUT, spawnBay, SPAN } from '../world/spawnBay.js';

const EVERY = 0.2;                      // on that share of days one begins, if none is on already
const smooth = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };

/** How far along it is, h hours after the midnight it began on: strong 0..1 (how much milt), thin 0..1 (washing out), crowd 0..1 (the animals), eggs 0..1. */
export function course(h) {
  return { strong: smooth(6, 14, h), thin: smooth(32, 43, h), crowd: smooth(5, 11, h) * (1 - smooth(37, 44, h)), eggs: smooth(9, 20, h) * (1 - smooth(64, 86, h)) };
}
/** The day one began that is still on (or whose eggs still lie there), or null. */
export function begun(island, day) {
  for (let d = day; d >= Math.max(day - 3, 0); d--) if (island.hash(d, 9, 1707) < EVERY && !(island.hash(d - 1, 9, 1707) < EVERY && d > 0)) return d;
  return null;
}

export class HerringSpawn {
  constructor({ island }) { this.island = island; this.bay = null; this.on = false; this.at = 0; this.most = 26; }

  /** The bay, and what's known of it, worked out once. */
  get place() {
    if (this.bay === null) {
      const at = spawnBay(this.island) ?? false;
      this.bay = at && { ...at, map: miltMap(this.island, at) };
    }
    return this.bay;
  }
  /** m from the shore (0 on land), and how heavily they spawn, at (x, z). */
  near(x, z) {
    const m = this.place.map, i = Math.floor(((x - m.x0) / SPAN) * m.n), j = Math.floor(((z - m.z0) / SPAN) * m.n);
    if (i < 0 || j < 0 || i >= m.n || j >= m.n) return { off: 0, heavy: 0, way: 0 };
    const k = (j * m.n + i) * 4;
    return { off: (m.shore[k] / 255) * OUT, heavy: m.shore[k + 1] / 255, way: Math.atan2(m.shore[k + 3] - 128, m.shore[k + 2] - 128) };
  }
  /** Spots in the bay for which want({ x, z, off, heavy, way, deep }) gives a mark, the best n of them at least `apart` m from one another. The same every time. */
  spots(n, apart, want, salt = 0) {
    const m = this.place.map, all = [];
    for (let k = 0; k < 2600; k++) {
      const x = m.x0 + this.island.hash(k, salt, 1711) * SPAN, z = m.z0 + this.island.hash(k, salt, 1712) * SPAN, s = this.island.sample(x, z), q = { x, z, ...this.near(x, z), deep: -s.h, cliffy: s.cliffy }, good = want(q);
      if (good !== null) all.push({ ...q, good });
    }
    const out = [];
    for (const q of all.sort((a, b) => b.good - a.good)) { if (out.every((o) => Math.hypot(o.x - q.x, o.z - q.z) > apart)) out.push(q); if (out.length === n) break; }
    return out;
  }
  /** The shoals waiting their turn, just outside the milt, at t s: [{ x, z, r, yaw }]. */
  shoals(t) {
    const m0 = { x: this.place.map.x0 + SPAN / 2, z: this.place.map.z0 + SPAN / 2 };
    this.homes ??= this.spots(7, 85, (q) => (q.heavy > 0.35 && q.deep > 2.6 && q.off > 85 && q.off < 210 && Math.hypot(q.x - m0.x, q.z - m0.z) < 370 ? q.heavy - Math.abs(q.off - 125) / 90 : null), 3);
    return this.homes.map((h, i) => {
      const a = t * (0.012 + 0.004 * (i % 3)) * (i % 2 ? 1 : -1) + i * 2.1, along = Math.sin(a) * 20, out = Math.cos(a * 0.7) * 7;
      return { x: h.x + Math.cos(h.way) * along - Math.sin(h.way) * out, z: h.z + Math.sin(h.way) * along + Math.cos(h.way) * out, r: 15 + 5 * Math.sin(i * 1.7 + t * 0.02), yaw: h.way + 0.35 * Math.sin(a * 1.3) };
    });
  }
}

/** For trying it out: where to stand to see it: 'beach', 'water' (over the milt's edge, where a boat would be) or 'ridge': { x, y, z, to, mode }. */
/* rafts: where the gulls are thickest. You're put down looking at some, with the sun behind you. */
HerringSpawn.prototype.lookout = function (where, height, rafts = []) {
  const m = this.place.map, mid = { x: m.x0 + SPAN / 2, z: m.z0 + SPAN / 2 }, I = this.island, all = [];
  if (where !== 'ridge') for (let k = 0; k < 9000; k++) {
    const a = k * 2.399963, r = 660 * Math.sqrt((k + 0.5) / 9000), x = mid.x + Math.cos(a) * r, z = mid.z + Math.sin(a) * r, e = I.inland(x, z), q = this.near(x, z);
    if (where === 'beach' ? e < 2.5 || e > 5 || q.heavy < 0.7 : e > -28 || e < -48 || q.heavy < 0.6) continue;
    const s = I.sample(x, z), h = s.h;
    let good = null;
    if (where === 'beach' && h > 0.45) good = q.heavy;
    if (where === 'water') good = q.heavy;
    if (good === null) continue;
    const [near, far] = where === 'beach' ? [75, 150] : [30, 60];
    let at = null, how = -1;
    for (const g of rafts) { const d = Math.hypot(g.x - x, g.z - z), v = d < near || d > far ? -1 : (z - g.z) / d + (where === 'beach' ? 0.5 * [0.3, 0.6, 0.9].filter((k) => I.inland(x + (g.x - x) * k, z + (g.z - z) * k) < -3).length : 0) + 0.4 * rafts.filter((o) => Math.hypot(o.x - g.x, o.z - g.z) < 110).length; if (v > how) { how = v; at = g; } }
    all.push({ x, z, h, good: good + how, at });
  }
  all.sort((a, b) => b.good - a.good);
  // up on the ridge: high for how far off it is, no tree at your elbow, and nothing in the way, neither the ground nor the trees below
  const trees = new Map(), tree = (i, j) => { const k = `${i},${j}`; if (!trees.has(k)) trees.set(k, treeAt(I, i, j)); return trees.get(k); }, cell = (v) => Math.floor(v / TREE_CELL);
  const view = (x, z) => {
    const h = I.height(x, z), d = Math.hypot(mid.x - x, mid.z - z), y = h + 1.7; let shut = 0;
    if (h < 35 || h > 220 || d > 780 || I.inland(x, z) < 25) return null;
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) { const t = tree(cell(x) + a, cell(z) + b); if (t && Math.hypot(t.x - x, t.z - z) < 10) return null; }
    for (let side = -0.45; side < 0.46; side += 0.15) for (let g = 6; g < d * 0.8; g += 8) {
      const a = Math.atan2(mid.z - z, mid.x - x) + side, X = x + Math.cos(a) * g, Z = z + Math.sin(a) * g, ray = y * (1 - g / d);
      if (I.height(X, Z) > ray) shut += 6; else { const t = tree(cell(X), cell(Z)); if (t && t.y + 21 * t.scale > ray) shut += 30 / Math.max(g, 8); }
      if (shut > 60) return null;
    }
    return { x, z, h, good: (6 * h) / d - d / 900 - shut / 30 };
  };
  let best = all[0];
  if (where === 'ridge') { best = null; for (let i = -33; i <= 33; i++) for (let j = -33; j <= 33; j++) { const v = view(mid.x + i * 24, mid.z + j * 24); if (v && (!best || v.good > best.good)) best = v; } }
  const y = where === 'water' ? 1.9 : height(best.x, best.z) + 1.7;
  return { x: best.x, y, z: best.z, to: [(best.at ?? mid).x, where === 'ridge' ? 0 : 2, (best.at ?? mid).z], mode: where === 'water' ? 'fly' : 'walk' };
};
