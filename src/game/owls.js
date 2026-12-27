// The great horned owls. A pair to a big piece of woods. By day each dozes on a bough close in to the trunk of a tall fir, drawn up thin, where nobody would
// see it but from a slope across the way. As the light goes they wake; and from then until dawn they hoot, he deep and she higher, each answering the other from
// the tops of firs and dead trees, and between times they hunt: from one perch to the next on wings that make no sound, sitting, watching, listening.
//
// They mind people little, up where they are. Come near one that's low, or shine a light on it, and it stares: body still, its head sliding from side to side.
// Nearer still, or if the light stays on it, and it goes. Stay the evening in one place and one may come of itself to a tree nearby, look down at you a while, hoot,
// and be gone. In a storm they keep to their roosts, and are quiet. They never come at anyone.
//
// How they fly is flight.js and walkers.js, which they share with the other big birds. How they look is render/owlView.js.
import { DEAD, TREE_CELL } from '../world/trees.js';
import { TAU, air, clamp, turnTo, yawOf } from './flight.js';
import { Walkers, clipsOf } from './walkers.js';

export const KINDS = ['adult'];
export const ACTS = ['perch', 'hoot', 'stare', 'roost', 'preen', 'takeoff', 'flap', 'soar', 'land'];
export const ACT = Object.fromEntries(ACTS.map((n, i) => [n, i]));
const LASTS = { hoot: 5, stare: 7, preen: 8 };      // s
export const HOOTS = [0.17, 0.315, 0.395, 0.53, 0.67].map((u) => u * LASTS.hoot);        // s into the clip that each of its five hoots begins (blender/owl.py)
const CELL = 900, LIVED = 0.85, ROAM = 150;      // m: at most a pair to a square this wide, and that share of them have one; how far from the middle of it their places are
const NOTICE = 420;                     // m: from how far off one may come to look at someone
const VISITS = 0.55;                    // of all nights, those one would do so
const LIT = 45, GLARE = 14;             // m, a flashlight on it bothers it from this near; s of that, and it goes
export const K = {
  ACT, ACTS, KINDS, STANDS: new Set([ACT.perch, ACT.hoot, ACT.stare, ACT.roost, ACT.preen]), ...clipsOf(0.178),
  CELL, WAKE: 640, SLEEP: 820, CRUISE: 9.2, SLOW: 6.5, FAST: 12.5, RADIUS: 10, STEEP: 0.45, TREES: 26, OPEN: 3, LEAN: 3.5, TOP: [0, 5], GAP: 4.5, SAG: 0.3,
  GAITS: {}, STRAYS: 0, CLEAR: 0, TURNS: 2.6, TURNING: 1, JUMP: 0.42,
  REACH: { still: 6, walk: 13, run: 19, engine: 25, ground: 1, tree: 1, shy: 1 },
};

/** Where one can sit out the day in a tall fir, in its own meters: [x, y, z, which way the bough goes, how much it sways, when]. (tools/findRoosts.mjs; the slimmer
 *  firs have no room. 5 cm over the twig, as the needles beside it stand higher.) */
const ROOSTS = [[1.157, 10.513, -0.4, -0.332, 0.193, 0.01], [-1.065, 13.513, 0.234, 2.925, 0.208, 0.456]];
/** Those of a tree, as it stands: [{ x, y, z, along: which way the bough goes on the map, from: the tree, sway, phase }]. list: others than the owls' (grouse.js). */
export function roostsOf(t, list = ROOSTS) {
  if (!t || t.kind !== 0) return [];
  const c = Math.cos(t.rot), s = Math.sin(t.rot), k = t.scale;
  return list.map(([x, y, z, way, sway, phase]) => ({ x: t.x + (x * c + z * s) * k, y: t.y + y * k, z: t.z + (z * c - x * s) * k, along: way - t.rot, from: t, sway, phase }));
}

/** Which ways one can go from a bough like that, and come to it: headings. */
export function boughWays(A, p) {
  const outs = [], ways = [], up = (m) => (m < 5 ? 0.2 * m : 1 + 0.32 * (m - 5)), down = (m) => (m < 9 ? -0.6 : 0.25 * (m - 9) - 0.6);
  for (const k of [0, 0.25, -0.25, 0.5, -0.5]) {
    const h = p.along + k;
    if (A.clear(p.x, p.y, p.z, h, 42, up, p.from)) outs.push(h);
    if (A.clear(p.x, p.y, p.z, h, 42, down, p.from)) ways.push(h + Math.PI);
  }
  return { outs, ways };
}

export class Owls extends Walkers {
  /** people() tells of flashlights too: light, [yaw, pitch] or null (deer.js). The rest as for all (flight.js). */
  constructor(game) { super(K, game); this.still = new Map(); this.seen = new Map(); this.thinkIn = 0; this.scouting = null; }

  // ------------------------------------------------------------ their ground
  * seek(i, j) {
    const isl = this.island, { hash } = isl;
    if (hash(i, j, 960) > LIVED) return null;
    for (let n = 0; n < 6; n++) {
      const at = { x: (i + 0.12 + 0.76 * hash(i, j, 961 + n)) * CELL, z: (j + 0.12 + 0.76 * hash(i, j, 971 + n)) * CELL }, s = isl.sample(at.x, at.z);
      if (s.h < 3 || s.h > 600 || s.forest < 0.25 || s.water.depth > -1) continue;
      const A = air(isl), perches = [], roosts = [], c = Math.floor(at.x / TREE_CELL), d = Math.floor(at.z / TREE_CELL), wide = Math.ceil(ROAM / TREE_CELL), firs = [];
      for (let a = c - wide; a <= c + wide; a++) {
        for (let b = d - wide; b <= d + wide; b++) { const t = A.tree(a, b); if (t && t.kind === 0 && Math.hypot(t.x - at.x, t.z - at.z) < ROAM) firs.push([hash(a, b, 981), t]); }
        yield;
      }
      firs.sort((p, q) => p[0] - q[0]);
      for (const [, t] of firs) {
        if (roosts.length >= 4) break;
        for (const p of roostsOf(t)) if (!roosts.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 9)) this.roost(A, p, roosts);
        yield;
      }
      if (roosts.length < 2) continue;
      // dead trees first of all, which stand clear and are low enough to see one in; then the tops of firs
      yield* this.trees(A, at.x, at.z, 0, ROAM, 4, 26, perches, (p, t) => (t.kind === DEAD ? 40 : 0) + p.y - at.y0 + 8 * hash(Math.round(p.x), Math.round(p.z), 982), at);
      yield* this.trees(A, at.x, at.z, 0, ROAM, 9, 26, perches, (p, t) => (t.kind === DEAD ? -40 : 0) + p.y - at.y0 + 14 * hash(Math.round(p.x), Math.round(p.z), 983), at);
      if (perches.length < 4) continue;
      return { key: `${i},${j}`, x: at.x, z: at.z, perches, roosts, birds: [{ kind: 'adult', size: 0.96 }, { kind: 'adult', size: 1.07 }] };          // he, and she, who is the bigger
    }
    return null;
  }

  /** Puts p in `out` if one can fly in to it, toward the trunk, and out again. */
  roost(A, p, out) {
    const { outs, ways } = boughWays(A, p);
    if (outs.length && ways.length) out.push({ x: p.x, y: p.y, z: p.z, id: null, low: false, flat: false, roost: true, along: p.along, calm: 0.55, ways, outs });
  }

  wake(home) {
    const f = { home, birds: [], up: this.awake(), hoots: false, mood: this.any(5, 40), quiet: this.rand() < 0.22, calls: this.rand() < VISITS, odd: null, oddIn: this.any(40, 200) };
    this.flocks.set(home.key, f);
    home.birds.forEach((b, n) => {
      const d = Object.assign(this.hatch(home, b, n), { say: false, heed: -1e9, glare: 0, last: null, visit: false });
      f.birds.push(d);
      const q = this.free(f, d, f.up ? home.perches : home.roosts);
      this.sit(d, q[Math.floor(this.rand() * q.length)] ?? home.perches[0], f.up ? this.any(5, 60) : 1e9);
      if (d.perch.roost) { d.yaw = this.across(d); this.start(d, ACT.roost, this.any(0, 12)); d.left = this.any(20, 90); }
    });
  }
  /** Which way it sits on its bough: across it, whichever is the nearer. */
  across(d) { const a = yawOf(d.perch.along + Math.PI / 2); return Math.abs(turnTo(a - d.yaw)) < Math.PI / 2 ? a : turnTo(a + Math.PI); }

  // ------------------------------------------------------------ night and day
  awake() { const h = this.hour(); return (h > 18.4 || h < 5.7) && !this.rough(); }
  /** How ready they are to hoot, 0..1: as it gets dark most of all, and again before dawn. */
  vocal() { const h = this.hour(); return h > 18 ? 0.85 - 0.12 * Math.max(h - 21, 0) : h > 3 ? 0.7 : 0.4; }

  step(dt, drawn) {
    super.step(dt, drawn);
    if (this.scouting) {                                                         // looking a place over: a little each time
      const until = performance.now() + 1, S = this.scouting;
      let r;
      do r = S.g.next(); while (!r.done && performance.now() < until);
      if (r.done) { this.seen.set(S.key, r.value); this.scouting = null; if (this.seen.size > 30) this.seen.delete(this.seen.keys().next().value); }
    }
    if ((this.thinkIn -= dt) > 0) return;
    this.thinkIn = 1;
    const ids = new Set();
    for (const p of this.near ?? []) { ids.add(p.id); this.still.set(p.id, (this.pace.get(p.id)?.v ?? 0) < 0.6 ? (this.still.get(p.id) ?? 0) + 1 : Math.max((this.still.get(p.id) ?? 0) - 3, 0)); }          // (about a camp one gets up now and then)
    for (const id of this.still.keys()) if (!ids.has(id)) this.still.delete(id);
    for (const f of this.flocks.values()) this.think(f);
  }

  /** Once a second: is it time to be up? Do they hoot now, or hunt? */
  think(f) {
    const up = this.awake(), [he, she] = f.birds;
    if (up !== f.up) {
      f.up = up;
      if (up) { f.quiet = this.rand() < 0.22; f.calls = this.rand() < VISITS; f.hoots = false; f.mood = this.any(8, 40); f.oddIn = this.any(50, 260); }
      for (const d of f.birds) { d.say = false; d.rest = up ? this.any(4, 60) : this.any(2, 45); if (up) d.left = Math.min(d.left, this.any(0, 8)); }
    }
    if (!up) { f.odd = null; f.hoots = false; return; }
    this.wonder(f);
    if ((f.mood -= 1) <= 0) {
      f.hoots = !f.hoots && this.rand() < this.vocal() * (f.quiet ? 0.3 : 1);
      f.mood = f.hoots ? this.any(45, 110) : this.any(25, 80); f.next = this.any(2, 12);
      if (f.hoots && !he.visit) he.rest = Math.min(he.rest, this.any(0, 6));
    }
    if (!f.hoots || (f.next -= 1) > 0) return;
    f.next = this.any(11, 21);
    if (!K.STANDS.has(he.act) || he.perch.roost) { f.next = 3; return; }
    this.asks(he, 0);
    if (K.STANDS.has(she.act) && !she.perch.roost && this.rand() < 0.6) this.asks(she, this.any(3, 5.5));                       // she answers, before he's quite done, or just after
  }
  /** Have it hoot, s seconds on. */
  asks(d, s) { d.say = true; d.left = s; d.rest = Math.max(d.rest, s + 6); }

  /** From the testing tools: have one of those about hoot now. → where it is, or null if none is up. */
  prompt(x, z) {
    const d = [...this.flocks.values()].filter((f) => f.up).flatMap((f) => f.birds).filter((q) => K.STANDS.has(q.act) && !q.perch.roost).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0];
    if (d) this.asks(d, 0);
    return d ?? null;
  }

  // ------------------------------------------------------------ whoever is about
  /** Someone who has stayed in one place a good while: he may come and see. */
  wonder(f) {
    f.oddIn -= 1;
    const o = f.odd, [he] = f.birds;
    if (o) {
      o.spots ??= this.seen.get(o.key) ?? null;
      if (!o.spots && !this.scouting) this.scouting = { key: o.key, g: this.scout(o.x, o.z) };
      if (this.t > o.until || (o.spots && !o.spots.length) || !this.near.some((p) => Math.hypot(p.x - o.x, p.z - o.z) < 30)) { f.odd = null; f.oddIn = o.met ? this.any(300, 600) : this.any(60, 150); if (he.visit) he.rest = Math.min(he.rest, this.any(1, 10)); } else if (o.spots && !o.told) { o.told = true; he.rest = Math.min(he.rest, this.any(0, 10)); }
      return;
    }
    if (f.oddIn > 0 || !f.calls) return;
    for (const p of this.near) if ((this.still.get(p.id) ?? 0) > 25 && Math.hypot(p.x - f.home.x, p.z - f.home.z) < NOTICE) { f.odd = { x: p.x, z: p.z, key: `${Math.round(p.x / 8)},${Math.round(p.z / 8)}`, until: this.t + this.any(100, 170), spots: null, met: false }; return; }
  }
  /** Trees from which one can look at (x, z). */
  * scout(x, z) {
    const out = [], y = this.island.height(x, z);
    yield* this.trees(air(this.island), x, z, 14, 65, 4, 26, out, (p, t, m) => -Math.abs(m - 26) - 0.6 * Math.max(p.y - y - 13, 0) + (t.kind === DEAD ? 25 : 0));
    for (const p of out) p.look = true;
    return out;
  }

  /** Is someone's flashlight on this one? */
  lit(p, d) {
    if (!p.light) return false;
    const m = Math.hypot(p.x - d.x, p.z - d.z);
    return m < LIT && Math.abs(turnTo(Math.atan2(p.x - d.x, p.z - d.z) - p.light[0])) < 0.2 && Math.abs(Math.atan2(d.y - p.y, m) - p.light[1]) < 0.25;
  }

  nerves(d, dt, f) {
    super.nerves(d, dt);
    let who = null, m = d.perch.roost ? 15 : 30, lamp = null;
    for (const p of this.near) {
      const e = Math.hypot(p.x - d.x, p.y - d.y, p.z - d.z), moves = (this.pace.get(p.id)?.v ?? 0) > 0.4;
      if (this.lit(p, d)) lamp = p;
      if (e < m && moves) { m = e; who = p; }
    }
    d.glare = clamp(d.glare + (lamp ? dt : -0.5 * dt), 0, GLARE);
    if (d.glare >= GLARE && !d.perch.roost) { d.glare = GLARE / 2; d.worry = 1.3; d.from = { x: lamp.x, z: lamp.z }; return; }
    if (this.t - d.heed < 14 || !(who || d.glare > 0.5)) return;
    if (d.act === ACT.roost) { d.heed = this.t; d.left = this.any(5, 10); this.start(d, ACT.perch); }                     // it opens its eyes, and looks who's there
    else if (d.act === ACT.perch && !d.say && (f.up || !d.perch.roost)) { d.heed = this.t; d.left = LASTS.stare; d.rest = Math.max(d.rest, LASTS.stare); this.start(d, ACT.stare); }
  }

  // ------------------------------------------------------------ what next
  next(d, f) {
    if (!f.up) {
      if (!d.perch.roost && d.rest <= 0) { if (this.leave(d, f, false)) return; d.rest = 4; }
      if (d.perch.roost && this.t - d.heed > 9) { this.start(d, ACT.roost); d.left = this.any(40, 120); } else { if (d.act !== ACT.perch) this.start(d, ACT.perch); d.left = this.any(3, 7); }
      return;
    }
    if (d.say) { d.say = false; d.said = this.t; d.left = LASTS.hoot; this.start(d, ACT.hoot); return; }
    if (d.rest <= 0) { if (this.leave(d, f, false)) return; d.rest = 3; }
    if (d.act !== ACT.perch) { d.left = this.any(3, 9); this.start(d, ACT.perch); return; }
    const r = this.rand();
    if (d.visit && !d.hailed && this.t - d.came > 9) { d.hailed = true; d.said = this.t; d.left = LASTS.hoot; this.start(d, ACT.hoot); }           // to whoever it came to see
    else if (r < 0.10 && !d.visit && !f.hoots) { d.left = LASTS.preen; this.start(d, ACT.preen); }
    else if (r < 0.30) { d.left = LASTS.stare; this.start(d, ACT.stare); }                                                     // something rustled
    else { if (r > 0.88) d.face = d.yaw + this.any(-1.2, 1.2); d.left = this.any(5, 14); }
  }

  choose(d, f, from, fled = false) {
    const H = f.home, mix = (list, w) => this.free(f, d, list).filter((p) => p !== d.perch && p !== d.last).map((p) => ({ p, w: this.rand() + w(p) })).sort((a, b) => b.w - a.w).map((q) => q.p);
    const shy = (p) => { const m = this.off(p.x, p.z); return (m < 11 ? -3 : 0) + (fled ? Math.min(m, 70) / 35 : 0); };
    if (!f.up) {
      // no way there from here? Then up, and round over the trees, and down to it from there
      const r = this.any(18, 28), x = H.x + this.any(-30, 30), z = H.z + this.any(-30, 30);
      return this.toPlace(d, from, mix(H.roosts, shy), 3) ?? this.toRing(from, { x, z, r, dir: this.rand() < 0.5 ? 1 : -1, floor: this.floorOf(x, z, r), until: 3 }) ?? this.toPlace(d, from, mix(H.perches, shy), 3);
    }
    if (f.odd?.spots && d === f.birds[0] && !f.odd.met && !fled) {
      const g = this.toPlace(d, from, mix(f.odd.spots, (p) => shy(p) + (p.id ? 0.7 : 0)), 4);
      if (g) return g;
    }
    // where they can be heard, and perhaps seen, if anyone is about; to hoot up high, and to hunt low down
    return this.toPlace(d, from, mix(H.perches, (p) => { const m = this.off(p.x, p.z); return shy(p) + (m > 18 && m < 140 ? 0.55 : 0) + (p.id ? (f.hoots ? 0.1 : 0.6) : f.hoots ? 0.35 : 0); }), 5);
  }

  down(d, f) {
    const p = d.perch;
    Object.assign(d, { last: null, visit: !!p.look, hailed: false, came: this.t, glare: 0, left: this.any(1, 4) });
    if (p.look && f.odd) f.odd.met = true;
    if (p.roost) d.face = this.across(d);
    d.rest = !f.up ? (p.roost ? 1e9 : this.any(20, 60)) : p.look ? this.any(40, 80) : f.hoots && d === f.birds[0] ? this.any(45, 110) : this.any(18, 60);
  }

  leave(d, f, fled) { const was = d.perch; if (!super.leave(d, f, fled)) return false; d.last = was; d.say = false; d.visit = false; return true; }
}
