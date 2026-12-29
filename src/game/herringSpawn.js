// The herring spawn (WILDLIFE.md): when it is, how far it has come, where the shoals lie, and where there are herring to catch.
//
// All of it follows from the island's seed and the clock, so everyone in a game sees the same without a word being sent.
// It builds from first light on its first day, is at its height that afternoon and the next morning, and pales away by the evening
// after. The eggs stay a day or two longer.
import { TREE_CELL, treeAt } from '../world/trees.js';
import { miltMap, OUT, spawnBay, SPAN } from '../world/spawnBay.js';

const REST = 4, ODDS = 0.5;             // days from the start of one to the soonest the next can begin, and how likely on each day from then on: one in five days, all told
const smooth = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
export const ENDS = 86;                 // h after it began that the last of the eggs are gone

/** How far along it is, h hours after the midnight it began on: strong 0..1 (how much milt), thin 0..1 (washing out), crowd 0..1 (the animals), eggs 0..1. */
export function course(h) {
  return { strong: smooth(6, 14, h), thin: smooth(32, 43, h), crowd: smooth(5, 11, h) * (1 - smooth(37, 44, h)), eggs: smooth(9, 20, h) * (1 - smooth(64, 86, h)) };
}
/** The last day up to `day` that one began on, or null. The first comes on the second or third day (days count from 0), so that nobody has to wait long to see one. */
export function begun(island, day) {
  let was = null;
  for (let d = 1 + (island.hash(1, 9, 1707) < 0.5 ? 0 : 1); d <= day; d++) if (was === null || (d - was >= REST && island.hash(d, 9, 1708) < ODDS)) was = d;
  return was;
}

export class HerringSpawn {
  /** net: as for the other parts (loose.js). now(): game hours since the island began. find(): the bay and everyone's place in it, worked out elsewhere (tileWorker.js), or a promise of it. */
  constructor({ island, net = null, now = () => 0, find = null }) { Object.assign(this, { island, net, now, find }); this.bay = null; this.set = null; this.places = null; }

  // ------------------------------------------------------------ when
  /** Hours since the midnight it began on, or null while there's none. */
  get at() {
    const t = this.now(), { from = -1e9, off = -1e9 } = this.set ?? {};                  // (from, off: when one was called up from the panel, and ended from there)
    if (t >= from && t - from < ENDS) return off >= from && t >= off ? null : t - from;
    const b = this.began(Math.floor(t / 24));
    return b === null || t - b * 24 >= ENDS || (off >= b * 24 && t >= off) ? null : t - b * 24;
  }
  began(day) { if (this.known?.day !== day) this.known = { day, was: begun(this.island, day) }; return this.known.was; }
  /** How it stands: as course() has it, and h; or null if there's none, or no bay for it. */
  get state() { const h = this.at; return h === null || !this.place ? null : { h, ...course(h) }; }
  /** Are the animals there for it? */
  get gathered() { const h = this.at; return h !== null && course(h).crowd > 0.02 && !!this.place; }

  // From the panel: have it `at` hours along now, or end it (null). The host decides, and everyone is told.
  have(at) { this.net.request({ t: 'have', at }); }
  answer(from, m) { if (from === 'host' && m?.t === 'have') this.net.event({ t: 'have', at: Number.isFinite(m.at) ? m.at : null, now: this.now() }); }
  apply(m) { if (m?.t === 'have' && Number.isFinite(m.now)) this.set = m.at === null ? { ...this.set, off: m.now } : { from: m.now - m.at }; }
  update() {}
  passed() {}
  save() { return this.set; }
  load(s) { this.set = s && [s.from, s.off].some(Number.isFinite) ? { ...(Number.isFinite(s.from) && { from: s.from }), ...(Number.isFinite(s.off) && { off: s.off }) } : null; }
  snapshot() { return this.set ?? {}; }
  restore(s) { if (this.mine === undefined) this.mine = this.set; if (s === null || s === undefined) { this.set = this.mine ?? null; this.mine = undefined; } else this.load(s); }

  // ------------------------------------------------------------ where
  /** The bay, and what's known of it, worked out once; false if there's none, and null while it's still being looked for. */
  get place() {
    if (this.bay === null && this.find) { this.ready(); return this.bay; }
    if (this.bay === null) {
      const at = spawnBay(this.island) ?? false;
      this.bay = at && { ...at, map: miltMap(this.island, at) };
    }
    return this.bay;
  }
  ready() { return (this.asked ??= this.find ? this.find().then((r) => { this.places = r?.places ?? null; this.bay = r?.place ?? false; }) : Promise.resolve()); }
  /** m from the shore (0 on land), and how heavily they spawn, at (x, z). */
  near(x, z) {
    const m = this.place.map, i = Math.floor(((x - m.x0) / SPAN) * m.n), j = Math.floor(((z - m.z0) / SPAN) * m.n);
    if (i < 0 || j < 0 || i >= m.n || j >= m.n) return { off: 0, heavy: 0, way: 0 };
    const k = (j * m.n + i) * 4;
    return { off: (m.shore[k] / 255) * OUT, heavy: m.shore[k + 1] / 255, way: Math.atan2(m.shore[k + 3] - 128, m.shore[k + 2] - 128) };
  }
  /** How thick with herring the water is at (x, z), 0..1: for whoever fishes there. */
  thick(x, z, t) {
    const now = this.state;
    if (!now || !(now.crowd > 0.02 || now.strong * (1 - now.thin) > 0.05)) return 0;
    const q = this.near(x, z), here = now.strong * (1 - now.thin);
    let most = q.off > 2 ? here * smooth(0.25, 0.6, q.heavy) * smooth(110, 70, q.off) : 0;
    for (const s of this.shoals(t)) most = Math.max(most, now.crowd * smooth(s.r + 9, s.r - 2, Math.hypot(s.x - x, s.z - z)));
    return most;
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

/** From the panel: where to stand to see it: 'beach', 'water' (over the milt's edge, where a boat would be) or 'ridge': { x, y, z, to, mode }. */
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
