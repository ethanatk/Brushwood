// The sooty grouse: big, slow, and trusting. A male to a piece of woods, and as a rule a hen or two about him.
//
// In spring he sits on a bough of a tall fir, or on a dead tree, and hoots: six deep soft notes, over and over, that carry far and seem to come from nowhere.
// Now and then he comes down to where a hen is feeding, puts up his tail, and struts before her. She goes on with what she was doing.
//
// On the ground they peck and walk about at their ease. Come near one and it stands stock still, neck up, trusting to its colors; or if it was sitting,
// it goes on sitting. Only when you're nearly on it does it burst up, with a roar of wings, and away into a tree. Up there it minds nobody.
//
// How they fly is flight.js and walkers.js, which they share with the other birds. How they look is render/grouseView.js.
import { DEAD, TREE_CELL } from '../world/trees.js';
import { air, endOf, smooth, turnTo, yawOf } from './flight.js';
import { boughWays, roostsOf } from './owls.js';
import { Walkers, level } from './walkers.js';

export const KINDS = ['male', 'hen'];
export const ACTS = ['perch', 'watch', 'rest', 'hoot', 'strut', 'browse', 'peck', 'preen', 'walk', 'takeoff', 'flap', 'soar', 'land'];
export const ACT = Object.fromEntries(ACTS.map((n, i) => [n, i]));
export const LASTS = { hoot: 5, strut: 6, browse: 7, peck: 4, preen: 7 };      // s
export const HEN = 0.87;                // how big she is beside him

const SOLE = 0.143, TAKEOFF = 1.0, LAND = 1.2;       // m, s: as in blender/grouse.py
const QUICK = 1.2 / TAKEOFF, SOFT = 1.5 / LAND;           // how much quicker it goes about them than the middling birds
export const LEAP = 0.28 / QUICK, TOUCH = 0.85 / SOFT;       // s into taking off that it leaves the ground, and into landing that its feet are down
/** The clips that move by themselves, by the same formulas as in blender/grouse.py (tools/checkGrouse.mjs compares them). */
const PATHS = {
  takeoff(t) {
    const s = t * QUICK, q = Math.max(0, t - LEAP), crouch = smooth(0, 0.16, s) * (1 - smooth(0.20, 0.30, s));
    return [0.02 * crouch + 0.035 * smooth(0.18, 0.30, s) + 2.6 * q + 3.6 * q * q, SOLE - 0.040 * crouch + 0.018 * smooth(0.20, 0.30, s) + 2.0 * q + 0.5 * q * q];
  },
  land(t) {
    const s = t * SOFT, q = Math.min(0, t - TOUCH), sit = smooth(0.83, 0.95, s) * (1 - smooth(0.99, 1.25, s));
    return [0.02 * sit + 1.4 * q - 3.6 * q * q, SOLE - 0.040 * sit - 0.20 * q + 0.35 * q * q];
  },
};
const LONG = { takeoff: TAKEOFF, land: LAND }, end = (name, last) => endOf(PATHS[name], LONG[name], last), DOWN = end('land', false);

const CELL = 560, LIVED = 0.95, ROAM = 105;          // m: at most one male to a square this wide, and that share of them have one; how far from the middle of it their places are
/** Where one can stand in a tall fir, in its own meters, as the owls' (owls.js; tools/findRoosts.mjs): a little nearer the trunk, clear of the needles. */
const BOUGHS = [[-1.065, 13.505, 0.234, 2.925, 0.208, 0.456], [0.809, 10.61, -0.279, -0.332, 0.148, 0.01]];
export const boughsOf = (t) => roostsOf(t, BOUGHS);

export const K = {
  ACT, ACTS, KINDS, STANDS: new Set(['perch', 'watch', 'rest', 'hoot', 'strut', 'browse', 'peck', 'preen', 'walk'].map((n) => ACT[n])),
  PATHS, LONG, SOLE, LEAVES: end('takeoff', true), ALIGHTS: { perch: DOWN, flat: DOWN },
  CELL, WAKE: 640, SLEEP: 800, CRUISE: 13, SLOW: 9, FAST: 15.5, RADIUS: 17, STEEP: 0.42, TREES: 26, OPEN: 3, LEAN: 4, TOP: [0, 3], GAP: 6, SAG: 0.3,
  JUMP: LEAP + 0.1, TURNING: 0.9, TURNS: 3, GAITS: { [ACT.walk]: 0.34 }, STRAYS: 12, SPACE: 1, CLEAR: 7,
  REACH: { still: 2.2, walk: 6, run: 12, engine: 20, ground: 1, tree: 0.4, shy: 2.6 },
};
const COURT = 3;                        // m: how near her he struts

export class Grouse extends Walkers {
  constructor(game) { super(K, game); this.thinkIn = 0; }

  // ------------------------------------------------------------ their ground
  * seek(i, j) {
    const isl = this.island, { hash } = isl;
    if (hash(i, j, 1900) > LIVED) return null;
    for (let n = 0; n < 9; n++) {
      const x = (i + 0.1 + 0.8 * hash(i, j, 1901 + n)) * CELL, z = (j + 0.1 + 0.8 * hash(i, j, 1941 + n)) * CELL, s = isl.sample(x, z);
      if (s.h < 4 || s.h > 620 || s.forest < 0.12 || s.water.depth > -1) continue;
      yield;
      const A = air(isl), spots = [], boughs = [], posts = [], firs = [], c = Math.floor(x / TREE_CELL), d = Math.floor(z / TREE_CELL), wide = Math.ceil(ROAM / TREE_CELL);
      // open bits of ground, room enough to come down and to get away
      for (let k = 0; k < 150 && spots.length < 7; k++) {
        const a = k * 2.39996 + 6 * hash(i, j, 1921 + n), r = ROAM * Math.sqrt((k + 0.5) / 150), p = yield* this.clearing(A, x + Math.cos(a) * r, z + Math.sin(a) * r);
        if (!p || spots.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 18)) continue;
        for (let m = 0; m < 9 && !p.by; m++) { const b = a + m * 2.4, e = 4.5 + 0.4 * m, q = yield* this.clearing(A, p.x + Math.cos(b) * e, p.z + Math.sin(b) * e); if (q && Math.abs(q.y - p.y) < 0.8) p.by = q; }        // where he can come down beside her
        spots.push(p);
      }
      if (spots.length < 2) continue;
      for (let a = c - wide; a <= c + wide; a++) {
        for (let b = d - wide; b <= d + wide; b++) { const t = A.tree(a, b); if (t && t.kind === 0 && Math.hypot(t.x - x, t.z - z) < ROAM) firs.push([hash(a, b, 1931), t]); }
        yield;
      }
      firs.sort((p, q) => p[0] - q[0]);
      for (const [, t] of firs.slice(0, 60)) {
        if (boughs.length >= 6) break;
        for (const p of boughsOf(t)) if (!boughs.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 9)) {
          const { outs, ways } = boughWays(A, p);
          if (outs.length && ways.length) boughs.push({ x: p.x, y: p.y, z: p.z, id: null, low: false, flat: false, bough: true, along: p.along, ways, outs });
          yield;
        }
      }
      yield* this.trees(A, x, z, 0, ROAM, 3, 12, posts, (p, t) => (t.kind === DEAD ? 40 : -1e3) + 8 * hash(Math.round(p.x), Math.round(p.z), 1932));
      const dead = posts.filter((p) => p.id);
      if (boughs.length + dead.length < 3 || !boughs.length) continue;
      const hens = [0, 1, 1, 1, 2][Math.floor(hash(i, j, 1933) * 5)], size = (k, of) => Math.round(of * (0.97 + 0.06 * hash(j, i, 1934 + k)) * 100) / 100;
      return { key: `${i},${j}`, x, z, spots, boughs, posts: dead, birds: [{ kind: 'male', size: size(0, 1) }, ...Array.from({ length: hens }, (_, k) => ({ kind: 'hen', size: size(k + 1, HEN) }))] };
    }
    return null;
  }
  /** A place on the ground there, or null. */
  * clearing(A, x, z) {
    const isl = this.island, s = isl.sample(x, z), y = s.h;                    // (the next look round overwrites s)
    if (y < 1.5 || s.water.depth > -0.4 || s.cliffy > 0.2) return null;
    yield;
    if (!level(isl, x, z, 1.5, 0.45)) return null;
    const c = Math.floor(x / TREE_CELL), d = Math.floor(z / TREE_CELL);
    for (let a = c - 1; a <= c + 1; a++) for (let b = d - 1; b <= d + 1; b++) { const t = A.tree(a, b); if (t && Math.hypot(t.x - x, t.z - z) < 2.2) return null; }
    const ways = A.lines(x, y, z, true, true).filter((h) => [1.5, 2.6, 4, 6, 9].every((m) => isl.height(x - Math.cos(h) * m, z - Math.sin(h) * m) < y + 0.03 + 0.05 * m));             // (it comes in low: over no rise)
    yield;
    return ways.length > 1 ? { x, y, z, id: null, low: true, flat: true, ways } : null;
  }

  wake(home) {
    const f = { home, birds: [], hoots: this.rand() < 0.4, mood: this.any(10, 90), next: this.any(2, 15), court: this.any(60, 260), her: null }, up = !this.awake();
    this.flocks.set(home.key, f);
    home.birds.forEach((b, n) => {
      const d = Object.assign(this.hatch(home, b, n), { say: false, shows: 0, last: null, alert: false, tries: 0, again: 0 });
      f.birds.push(d);
      const high = home.boughs.concat(up ? [] : home.posts), first = up || this.rand() < (n ? 0.2 : 0.75) ? high : home.spots, q = this.free(f, d, first), all = q.length ? q : this.free(f, d, home.boughs.concat(home.spots));
      this.sit(d, all[Math.floor(this.rand() * all.length)] ?? home.spots[0], this.any(20, 200));
      if (d.perch.bough) d.yaw = this.across(d);
      if (up) this.start(d, ACT.rest, this.any(0, 9));
    });
  }
  /** Which way it sits on its bough: across it, whichever is the nearer. */
  across(d) { const a = yawOf(d.perch.along + Math.PI / 2); return Math.abs(turnTo(a - d.yaw)) < Math.PI / 2 ? a : turnTo(a + Math.PI); }

  // ------------------------------------------------------------ the day
  awake() { const h = this.hour(); return h > 5.2 && h < 19.6 && !this.rough(); }
  /** How ready he is to hoot, 0..1: at first light and toward evening most of all. */
  vocal() { const h = this.hour(); return h < 9.5 ? 0.9 : h > 16.5 ? 0.8 : 0.5; }

  step(dt, drawn) {
    super.step(dt, drawn);
    if ((this.thinkIn -= dt) > 0) return;
    this.thinkIn = 1;
    for (const f of this.flocks.values()) this.think(f);
  }
  /** Once a second: does he hoot now? Is it time to go and see her? */
  think(f) {
    const [he, ...hens] = f.birds;
    if (!this.awake()) { f.hoots = false; f.her = null; f.mood = Math.min(f.mood, 40); return; }
    if (f.her) { if (!(f.her.perch?.flat) || !K.STANDS.has(f.her.act) || (f.until -= 1) <= 0) { f.her = null; he.shows = 0; } }
    else if (hens.length && (f.court -= 1) <= 0) {
      const her = hens.find((d) => d.perch?.by && K.STANDS.has(d.act) && !d.worry && this.off(d.x, d.z) > 7);
      if (her && K.STANDS.has(he.act)) { f.her = her; f.until = 110; f.court = this.any(260, 700); he.shows = 3 + Math.floor(this.rand() * 4); he.say = false; he.rest = Math.min(he.rest, 1); he.left = Math.min(he.left, 1); her.rest = Math.max(her.rest, 100); } else f.court = 12;
    }
    if ((f.mood -= 1) <= 0) {
      f.hoots = !f.hoots && this.rand() < this.vocal();
      f.mood = f.hoots ? this.any(80, 260) : this.any(40, 170); f.next = this.any(2, 10);
      if (f.hoots && he.perch?.flat && !f.her) he.rest = Math.min(he.rest, this.any(0, 6));               // up to where he'll be heard
    }
    if (!f.hoots || f.her || (f.next -= 1) > 0) return;
    f.next = this.any(12, 24);
    if (!K.STANDS.has(he.act) || he.perch.flat) { f.next = 3; return; }
    this.asks(he);
  }
  asks(d) { d.say = true; d.left = 0; d.rest = Math.max(d.rest, 8); }

  /** From the testing tools: have the nearest male hoot, or strut if he's on the ground: that one, or null. */
  prompt(x, z) {
    if (!this.awake()) return null;
    const d = [...this.flocks.values()].map((f) => f.birds[0]).filter((q) => K.STANDS.has(q.act)).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0];
    if (d) { d.face = null; if (d.perch.flat) this.start(d, ACT.strut); else this.asks(d); if (d.perch.flat) d.left = LASTS.strut; }
    return d ?? null;
  }

  /** Not up a step, nor down one. */
  footing(d, f, x, z) { const y = super.footing(d, f, x, z); return y !== null && Math.abs(y - d.foot.y) < 0.01 + 0.8 * Math.hypot(x - d.foot.x, z - d.foot.z) ? y : null; }

  // ------------------------------------------------------------ whoever comes near
  /** Someone's nearer than it likes: not a feather moves. Or, if they stay, it walks off, slowly. */
  shift(d) {
    if (d.act === ACT.rest) { if (d.left <= 0) d.left = this.any(4, 12); return; }                      // (sitting, it trusts to not being seen)
    if (d.act !== ACT.watch) { d.face = null; d.left = this.any(5, 11); this.start(d, ACT.watch); return; }
    if (d.left > 0) return;
    d.left = this.any(2, 5);
    if (this.rand() < 0.45) { d.face = Math.atan2(d.shy.x - d.x, d.shy.z - d.z) + this.any(-0.7, 0.7); this.start(d, ACT.walk); }
  }

  // ------------------------------------------------------------ what next
  next(d, f) {
    const r = this.rand(), was = d.act, up = !d.perch.flat, late = !this.awake(), then = (act, s) => { d.left = s; this.start(d, act); };
    d.face = null;
    if (late && !(up && d.perch.bough)) d.rest = 0;
    if (d.rest <= 0 && !(late && d.perch.bough)) { if (this.leave(d, f, false)) return; d.rest = 5; }
    if (late) { then(ACT.rest, this.any(20, 60)); return; }
    if (d.alert) { d.alert = false; then(ACT.watch, this.any(3, 8)); return; }
    if (up) {
      if (d.say) { d.say = false; then(ACT.hoot, LASTS.hoot); return; }
      if (was !== ACT.perch) { then(ACT.perch, this.any(4, 14)); return; }
      if (r < 0.34 && d.perch.bough) then(ACT.browse, LASTS.browse * (this.rand() < 0.4 ? 2 : 1));
      else if (r < 0.46) then(ACT.preen, LASTS.preen);
      else if (r < 0.60 && !(f.hoots && d.kind === 'male')) then(ACT.rest, this.any(20, 60));
      else d.left = this.any(5, 16);
      return;
    }
    if (d.kind === 'male' && f.her && this.woo(d, f.her, was)) return;
    if (was !== ACT.perch && this.rand() < 0.45) { then(ACT.perch, this.any(1.5, 6)); return; }
    if (r < 0.40) then(ACT.peck, LASTS.peck * (1 + Math.floor(this.rand() * 3)));
    else if (r < 0.76) { d.face = d.yaw + this.any(-1.3, 1.3); then(ACT.walk, this.any(2, 9)); }
    else if (r < 0.84) then(ACT.preen, LASTS.preen);
    else if (r < 0.91) then(ACT.rest, this.any(25, 80));
    else then(ACT.perch, this.any(3, 10));
  }

  /** He goes up to her, and shows himself off; until he has done, or she has gone. */
  woo(d, her, was) {
    const m = Math.hypot(her.x - d.x, her.z - d.z), to = Math.atan2(d.x - her.x, d.z - her.z);
    if (d.shows <= 0 || m > 16) return false;
    d.face = to;
    if (m > COURT && was !== ACT.walk) { d.left = Math.min((m - COURT + 0.3) / K.GAITS[ACT.walk], 9); this.start(d, ACT.walk); return true; }
    d.face = to + this.any(-0.5, 0.5); d.shows--; d.left = LASTS.strut; d.rest = Math.max(d.rest, 9); this.start(d, ACT.strut);
    return true;
  }

  // ------------------------------------------------------------ where to
  choose(d, f, from, fled = false) {
    const H = f.home, late = !this.awake(), male = d.kind === 'male';
    const list = (places) => this.free(f, d, places).filter((p) => p !== d.perch && p !== d.last && Math.hypot(p.x - from.x, p.z - from.z) > (fled ? 25 : 8)).map((p) => {
      const m = this.off(p.x, p.z);
      return { p, w: this.rand() + (m < (p.flat ? (fled ? 28 : 9) : 6) ? -9 : fled ? Math.min(m, 90) / 60 : m < 90 ? 0.5 : 0) + (p.id ? 0.35 : 0) };          // where it might be seen, if anyone is about
    }).filter((q) => q.w > -5).sort((a, b) => b.w - a.w).map((q) => q.p);
    if (male && f.her?.perch?.by && !fled) { const g = this.toPlace(d, from, [f.her.perch.by], 1); if (g) return g; }
    const high = () => list(H.boughs.concat(late || !male ? [] : H.posts)), low = () => (late ? [] : list(H.spots)), up = late || this.rand() < (fled ? 0.7 : male ? (f.hoots ? 1 : 0.55) : d.perch?.flat ? 0.3 : 0.1);
    const goal = this.toPlace(d, from, up ? high().concat(low()) : low().concat(high()), 5);
    if (goal || !(fled || late)) return goal;
    // nowhere it can come to from here: up over the trees, then, and down from there
    const r = this.any(20, 28);
    return this.toRing(from, { x: H.x, z: H.z, r, dir: this.rand() < 0.5 ? 1 : -1, floor: this.floorOf(H.x, H.z, r), until: 3 }) ?? (fled && d.tries > 5 ? this.away(d, from) : null);
  }
  /** Made to go, with no way out: it looks for another a few times, before it goes just anywhere. */
  leave(d, f, fled) {
    if (fled && this.t < d.again) return false;
    const was = d.perch;
    if (!super.leave(d, f, fled)) { if (fled) { d.tries++; d.again = this.t + 0.12; } return false; }
    d.tries = 0;
    d.last = was; d.say = false; if (fled) { d.shows = 0; d.put = true; if (f.her === d || d.kind === 'male') f.her = null; }
    return true;
  }
  down(d, f) {
    const p = d.perch;
    if (p.bough) d.face = this.across(d);
    d.alert = !!d.put || this.rand() < 0.4; d.put = false;
    if (f.her && d.kind === 'male') d.alert = false;
    d.rest = p.flat ? this.any(140, 400) : d.kind === 'male' ? this.any(180, 540) : this.any(60, 220); d.left = this.any(0.8, 3);
  }
}
