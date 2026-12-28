// What the animals of the water's edge have in common, the river otters (otters.js), the minks (minks.js) and the sea otters (seaOtters.js): how the water lies, whether they're about today, how someone who
// comes near is taken, the movements that carry them along by themselves, and swimming on without running aground. The rest of it is as for the birds (flight.js).
//
// K, on top of what flight.js asks for: FLOW: m/s, water faster than this is no good to them · LONG, ENDS: the movements gone through once, and how far on and up they carry it · TODAY, LUCK: how often they're there, and the die it's thrown with.
import { Flyers, clamp, smooth, turnTo } from './flight.js';
import { seems } from './canoe.js';
import { ROCK_CELL, TREE_CELL, rockAt, treeAt, trunk } from '../world/trees.js';
import { WOOD_CELL, woodAt } from '../world/wood.js';

export const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const toward = (a, b) => Math.atan2(a.x - b.x, a.z - b.z);      // the yaw that faces b from a

export class Shore extends Flyers {
  /** blocks(): [{ x, z, r }], fires, tents and vehicles; others(): [{ x, z }], what else they fear; day(): days gone by. The rest as for the birds. */
  constructor(K, game) { super(K, game); this.blocks = game.blocks ?? (() => []); this.others = game.others ?? (() => []); this.day = game.day ?? (() => 0); }

  // ------------------------------------------------------------ the water
  /** The water at (x, z): { y: how high it stands, deep, flow }, or null on dry land. */
  wet(x, z) {
    const s = this.island.sample(x, z), w = s.water;
    if (w.depth > 0) return { y: s.h + w.depth, deep: w.depth, flow: Math.hypot(w.fx, w.fz) };
    return s.h < 0 ? { y: 0, deep: -s.h, flow: 0 } : null;
  }
  /** How deep it is there, if it's quiet water, about as high as y; or -1. */
  deep(x, z, y) { const w = this.wet(x, z); return w && w.flow < this.K.FLOW && Math.abs(w.y - y) < 0.35 ? w.deep : -1; }
  /** Is it deep enough all the way from a to b? */
  open(a, b, y, least = 0.6) {
    const n = Math.ceil(far(a, b) / 3);
    for (let k = 1; k <= n; k++) if (this.deep(a.x + ((b.x - a.x) * k) / n, a.z + ((b.z - a.z) * k) / n, y) < least) return false;
    return true;
  }

  /** Is there a trunk or a boulder within r m? */
  crowded(p, r) {
    for (const [C, at, wide] of [[TREE_CELL, treeAt, trunk], [ROCK_CELL, rockAt, (b) => 1.6 * b.scale]]) {
      const a = Math.floor(p.x / C), b = Math.floor(p.z / C);
      for (let i = a - 1; i <= a + 1; i++) for (let j = b - 1; j <= b + 1; j++) { const t = at(this.island, i, j); if (t && far(t, p) < r + wide(t)) return true; }
    }
    return false;
  }

  /** Is there a log or driftwood lying just there? */
  strewn(p) {
    const a = Math.floor(p.x / WOOD_CELL), b = Math.floor(p.z / WOOD_CELL);
    for (let i = a - 1; i <= a + 1; i++) for (let j = b - 1; j <= b + 1; j++) { const w = woodAt(this.island, i, j); if (w?.kind && far(w, p) < 1.05) return true; }
    return false;
  }

  /** Are they there today? */
  here(home) { const [i, j] = home.key.split(',').map(Number); return this.island.hash(i * 131 + this.day(), j, this.K.LUCK) < this.K.TODAY; }
  homesNear(x, z, r) { return super.homesNear(x, z, r).filter((h) => this.here(h.home)); }
  passed() { super.passed(); for (const h of this.homes.values()) if (h) h.none = false; }

  // ------------------------------------------------------------ people
  /** How someone is taken: 'still', 'walk', 'run', 'swim' or 'engine'; null: not at all. */
  manner(p) {
    const v = seems(p.mode, this.pace.get(p.id)?.v ?? 0);
    if (p.mode === 'atv' || p.mode === 'boat' || p.mode === 'aboard') return v > 0.7 ? 'engine' : 'still';
    if (p.mode === 'tent' || p.mode === 'bed') return null;
    return v < 0.5 ? 'still' : p.mode === 'swim' ? 'swim' : v < 4.6 ? 'walk' : 'run';
  }
  /** Does the land hide p from (x, z)? */
  hidden(p, x, z) {
    const d = Math.hypot(p.x - x, p.z - z), top = this.island.height(x, z) + 0.4;
    for (let s = 5; s < d - 3; s += 6) if (this.island.height(p.x + ((x - p.x) * s) / d, p.z + ((z - p.z) * s) / d) > p.y + ((top - p.y) * s) / d) return true;
    return false;
  }

  // ------------------------------------------------------------ one of them
  start(d, act, since = 0) { if (typeof act === 'string') act = this.K.ACT[act]; if (d.act !== act || since) { d.act = act; d.since = since; } }

  /** Turned that way where it stands, and then. */
  face(d, yaw, then) { d.turnsTo = yaw; d.mood = 'clip'; d.clipOf = null; d.then = then; d.age = 0; }

  /** One of the movements that carry it along: so far on and up; or to that very spot (x, z). */
  carry(d, name, on, up, then, to = { x: d.x - Math.sin(d.yaw) * on, z: d.z - Math.cos(d.yaw) * on }) { d.mood = 'clip'; d.clipOf = name; d.foot = { x: d.x, y: d.y, z: d.z }; d.onto = { x: to.x, y: d.y + up, z: to.z }; d.then = then; d.since = 0; }
  clip(f, d, dt) {
    if (!d.clipOf) {
      const off = turnTo(d.turnsTo - d.yaw), step = clamp(off * 7, -5, 5) * dt;
      d.yaw = turnTo(d.yaw + step);
      if ((Math.abs(off) < 0.06 && !f.birds.some((o) => o !== d && (o.act === this.K.ACT.enter || o.act === this.K.ACT.out) && o.since < 0.7 && far(o, d) < 0.3)) || d.age > 3) d.then();      // (one after another)
      return;
    }
    const k = smooth(0.08, 0.95, d.since / this.K.LONG[d.clipOf]), a = d.foot, b = d.onto;
    d.x = a.x + (b.x - a.x) * k; d.z = a.z + (b.z - a.z) * k; d.y = a.y + (b.y - a.y) * k;
    if (d.since >= this.K.LONG[d.clipOf]) d.then();
  }

  /** On through the water, but never up on land. */
  glide(d, off, want, turns, dt, least) {
    d.yaw = turnTo(d.yaw + clamp(off * 3, -turns, turns) * dt);
    d.v += clamp(want - d.v, -2.4 * dt, 2.4 * dt);
    const x = d.x - Math.sin(d.yaw) * d.v * dt, z = d.z - Math.cos(d.yaw) * d.v * dt, y = d.spot.level, there = this.deep(x, z, y);
    if (there > least || there >= this.deep(d.x, d.z, y)) { d.x = x; d.z = z; } else { d.v *= Math.exp(-dt * 4); d.yaw = turnTo(d.yaw + 1.8 * dt); }
  }
}
