// Cutting down dead trees (src/world/trees.js says where they stand; the living are never cut).
//
// The same arrangement as fires and loose wood: a player asks with each stroke of the axe, the host
// decides, and everyone applies what the host says. Strokes add up whoever makes them, so friends can
// work on one tree together. A felled tree falls away from whoever struck last, turning aside if that
// would put it through a campfire, a standing trunk or the water, and breaks up into logs and sticks,
// which are then ordinary things lying on the ground (loose.js).
//
//   asks     { t: 'chop', id, x, z }        from where the player stands
//   events   { t: 'cut', id, n, c, by }     n strokes so far; c: which side the cut is on
//            { t: 'felled', id, a, c, by }  it starts to fall, toward a
//            { t: 'broke', id }             and has landed
//            { t: 'stands', ids }           grown back (or a cut healed), long after and out of sight
// Directions are angles on the map: (cos a, sin a) is (x, z).
import { nums, sound } from './save.js';
import { DEAD, ROCK_CELL, SNAGS, TREE_CELL, rockAt, snagNamed, treeAt, trunk } from '../world/trees.js';

export const FALL_TIME = 2.3;           // s from the last stroke to the ground
const REACH = 5;                        // m: no chopping from further off than this (the hands stop well short of it)
const REGROW_DAYS = 4, CLEAR_FROM = 160;  // in-game days until one stands again, once nobody is this near (m)
const LOG = 1.35;                       // m of trunk to a log

const round = (v) => Math.round(v * 1000) / 1000;

/** How far a falling tree has tipped at time t: 0 upright .. 1 landed. Slow to start, then all at once. */
export const tipped = (t) => (t >= FALL_TIME ? 1 : (Math.cosh((3.7 * t) / FALL_TIME) - 1) / (Math.cosh(3.7) - 1));

export class Felling {
  /** net, people(): as for Loose (loose.js). fires(): the campfires, [{ x, z }].
   *  lay(item, x, z, rot): the host puts one down on the ground. */
  constructor({ island, net, people, fires, lay }) {
    Object.assign(this, { island, net, people, fires, lay });
    this.cuts = new Map();      // 'i,j' → { n, c, day } trees partly cut through
    this.down = new Map();      // 'i,j' → { a, c, day } felled ones: a stump stands there
    this.landing = [];          // host: [{ id, a, left }] still falling
    this.days = 0; this.checkIn = 0;
    this.own = null;            // your own island's state, while you're in someone else's game
    this.onChange = () => {};
    this.onCut = () => {};      // (tree, { n, c, by })
    this.onFelled = () => {};   // (tree, { a, c, by })
    this.onBroke = () => {};    // (tree)
  }

  /** The dead tree standing under this name, or null. */
  find(id) { return this.down.has(id) ? null : snagNamed(this.island, id); }

  /** Where a tree felled toward a ends up: the tilt of the ground there, along its length (radians, up is positive). */
  lie(t, a) {
    const L = SNAGS[t.look].height * t.scale * 0.8;
    return Math.atan2(this.island.height(t.x + Math.cos(a) * L, t.z + Math.sin(a) * L) - t.y, L);
  }

  // ------------------------------------------------------------ the player asks
  chop(id, x, z) { this.net.request({ t: 'chop', id, x: round(x), z: round(z) }); }

  // ------------------------------------------------------------ the host answers
  answer(from, m) {
    if (m?.t !== 'chop' || !Number.isFinite(m.x) || !Number.isFinite(m.z)) return;
    const t = this.find(m.id);
    if (!t || Math.hypot(m.x - t.x, m.z - t.z) > REACH) return;
    const was = this.cuts.get(t.id), n = (was?.n ?? 0) + 1;
    const c = was?.c ?? round(Math.atan2(m.z - t.z, m.x - t.x));
    if (n < SNAGS[t.look].chops) { this.net.event({ t: 'cut', id: t.id, n, c, by: from }); return; }
    const a = round(this.choose(t, Math.atan2(t.z - m.z, t.x - m.x)));
    this.net.event({ t: 'felled', id: t.id, a, c, by: from });
    this.landing.push({ id: t.id, a, left: FALL_TIME });
  }

  /** The best way for a tree to fall, near enough to the way it was pushed. */
  choose(t, want) {
    const L = SNAGS[t.look].height * t.scale + 0.5, isl = this.island;
    const things = [];                                     // [x, z, how near is too near, how bad]
    for (const f of this.fires()) things.push([f.x, f.z, 1.7, 8]);
    for (const p of this.people()) things.push([p.x, p.z, 0.8, 1.2]);
    const about = (cell, fn) => {
      const n = Math.ceil((L + 2) / cell), i0 = Math.round(t.x / cell), j0 = Math.round(t.z / cell);
      for (let j = j0 - n; j <= j0 + n; j++) for (let i = i0 - n; i <= i0 + n; i++) fn(i, j);
    };
    about(TREE_CELL, (i, j) => {
      const o = `${i},${j}` !== t.id && treeAt(isl, i, j);
      if (o && !(o.kind === DEAD && this.down.has(`${i},${j}`))) things.push([o.x, o.z, trunk(o) + 0.3, 2.5]);
    });
    about(ROCK_CELL, (i, j) => { const o = rockAt(isl, i, j); if (o && o.scale > 0.5) things.push([o.x, o.z, o.scale, 1.5]); });
    let best = want, least = Infinity;
    for (let k = 0; k <= 16; k++) {
      const off = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.17, a = want + off, ca = Math.cos(a), sa = Math.sin(a);
      let cost = Math.abs(off) * 0.9;
      for (const [x, z, r, bad] of things) {
        const dx = x - t.x, dz = z - t.z, s = Math.min(Math.max(dx * ca + dz * sa, 0), L);
        if (Math.hypot(dx - ca * s, dz - sa * s) < r) cost += bad;
      }
      for (let s = 1.5; s < L; s += 1.5) if (!this.dry(t.x + ca * s, t.z + sa * s)) cost += 1.5;
      cost += Math.max(0, Math.abs(this.lie(t, a)) - 0.45) * 5;       // not off a ledge
      if (cost < least) { least = cost; best = a; }
    }
    return Math.atan2(Math.sin(best), Math.cos(best));
  }

  dry(x, z) { const s = this.island.sample(x, z); return s.h > 0.2 && s.water.depth < 0; }

  /** Host: a tree has landed. Its logs lie where its trunk did, with sticks from its branches about the top. */
  breakUp({ id, a }) {
    const t = snagNamed(this.island, id), S = SNAGS[t.look], L = S.height * t.scale, { hash } = this.island;
    this.net.event({ t: 'broke', id });
    const [i, j] = id.split(',').map(Number), ca = Math.cos(a), sa = Math.sin(a);
    const put = (item, along, side, turn) => {
      let x = t.x + ca * along - sa * side, z = t.z + sa * along + ca * side;
      if (!this.dry(x, z)) { x = t.x + ca * 0.9 * Math.sign(along) + side * 0.4; z = t.z + sa * 0.9 + side * 0.4; }      // not into the water
      this.lay(item, x, z, -a + turn);
    };
    const step = Math.min(LOG + 0.12, (L - 1.6) / S.logs);
    for (let k = 0; k < S.logs; k++) put('log', 1.35 + k * step, (hash(i, j, 221 + k) - 0.5) * 0.36, (hash(i, j, 231 + k) - 0.5) * 0.5);
    for (let k = 0; k < S.sticks; k++) {
      const side = k % 2 ? 1 : -1;
      put('stick', L * (0.38 + (0.56 * (k + hash(i, j, 241 + k))) / S.sticks), side * (0.55 + 0.8 * hash(i, j, 251 + k)), hash(i, j, 261 + k) * 3.1);
    }
  }

  update(dt, dayMinutes, deciding) {
    this.days += dt / (dayMinutes * 60);
    if (!deciding) return;
    for (const f of this.landing) f.left -= dt;
    while (this.landing.length && this.landing[0].left <= 0) this.breakUp(this.landing.shift());
    this.checkIn -= dt;
    if (this.checkIn > 0) return;
    this.checkIn = 5;
    const people = this.people(), ids = [];
    for (const set of [this.down, this.cuts]) for (const [id, { day }] of set) {
      if (this.days - day < REGROW_DAYS || this.landing.some((f) => f.id === id)) continue;
      const t = snagNamed(this.island, id);
      if (people.every((p) => Math.hypot(p.x - t.x, p.z - t.z) > CLEAR_FROM)) ids.push(id);
    }
    if (ids.length) this.net.event({ t: 'stands', ids });
  }

  // ------------------------------------------------------------ everyone applies
  apply(e) {
    const t = e.id && snagNamed(this.island, e.id);
    if (e.t === 'cut') {
      this.cuts.set(e.id, { n: e.n, c: e.c, day: this.days });
      this.onCut(t, e);
    } else if (e.t === 'felled') {
      this.cuts.delete(e.id);
      this.down.set(e.id, { a: e.a, c: e.c, day: this.days });
      this.onFelled(t, e);
    } else if (e.t === 'broke') this.onBroke(t);
    else if (e.t === 'stands') for (const id of e.ids) { this.down.delete(id); this.cuts.delete(id); }
    this.onChange();
  }

  // ------------------------------------------------------------ keeping it (save.js)
  save() {
    const age = (day) => Math.round((this.days - day) * 1000) / 1000;
    return {
      cuts: [...this.cuts].map(([id, { n, c, day }]) => [id, n, c, age(day)]), down: [...this.down].map(([id, { a, c, day }]) => [id, a, c, age(day)]),
      landing: this.landing.map(({ id }) => id),
    };
  }

  load(s) {
    const tree = (id) => snagNamed(this.island, id);
    this.cuts = new Map(sound(s.cuts, ([id, n, c, age]) => tree(id) && Number.isInteger(n) && n > 0 && nums(c, age)).map(([id, n, c, age]) => [id, { n, c, day: this.days - age }]));
    this.down = new Map(sound(s.down, ([id, a, c, age]) => tree(id) && nums(a, c, age)).map(([id, a, c, age]) => [id, { a, c, day: this.days - age }]));
    this.landing = sound(s.landing, (id) => this.down.has(id)).map((id) => ({ id, a: this.down.get(id).a, left: 0 }));      // caught falling: its logs are still to come
    this.onChange();
  }

  // ------------------------------------------------------------ joining and leaving
  snapshot() {
    return { cuts: [...this.cuts].map(([id, { n, c }]) => [id, n, c]), down: [...this.down].map(([id, { a, c }]) => [id, a, c]) };
  }

  /** Take on the host's trees when joining; with null, go back to your own. */
  restore(s) {
    if (s) {
      this.own ??= { cuts: this.cuts, down: this.down, landing: this.landing };
      this.cuts = new Map(s.cuts.map(([id, n, c]) => [id, { n, c, day: this.days }]));
      this.down = new Map(s.down.map(([id, a, c]) => [id, { a, c, day: this.days }]));
      this.landing = [];
    } else if (this.own) {
      ({ cuts: this.cuts, down: this.down, landing: this.landing } = this.own);
      this.own = null;
    }
    this.onChange();
  }
}
