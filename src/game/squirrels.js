// The red squirrels. Each has a piece of the conifer woods to itself, a hundred steps across, and is busy in it all day: digging in the moss, sitting up to
// strip a cone, up a trunk, out on a bough, now and then across to the next tree in a leap; and from time to time it rattles, to tell the others whose woods these are.
//
// It goes in starts and stops, and it has an eye on you. Someone walking up makes it stand and look; too near, and it's off to a tree, up it, and round to the far
// side. But it can't leave it at that. After a moment it comes round again, head down on the trunk a little over your head, and scolds you, each bark jerking
// its whole body. Step up to the tree and it slips round the trunk again. It has said enough after a minute; and for somebody who sits still it comes down and
// goes about its business close by. By night and in heavy rain it's in its nest, up in the thick of a fir.
//
// A brown bear going by (bears.js) gets the same from further off, for longer, and from higher up; so its scolding tells of him before he's out of the trees.
//
// The places it can be: on the ground; on the bark of a trunk (bark.js); on a fir's bough. A way from one to another is made whole before it sets out, of pieces:
// flat (over the ground, or along a bough), bark, a step (round the corner from the one to the other), a leap.
//
// The host moves them and tells the rest (net.js), as with the birds (flight.js), and their homes come from the seed. How one is turned, in three angles that never
// jump: yaw, which way it would face stood on the level at the foot of what it's on; pitch, how steep that is, PI / 2 being a trunk; bank, how far it's
// turned on it, left of straight up. On a trunk yaw faces the wood, and bank 0 is head up, PI head down. fish: 1 on the ground, 0.5 on a bough, 0 on bark.
import { Flyers, TAU, clamp, smooth, turnTo, yawOf } from './flight.js';
import { barkAt, barkCurve, barkWay, clearance, seenFrom, topOf } from './bark.js';
import { woodsOf } from './woods.js';
import { ROCK_CELL, TREE_CELL, rockAt } from '../world/trees.js';
import { SEATS, TIPS } from '../world/trunks.js';
import { seems } from './canoe.js';

const ACTS = ['stand', 'sit', 'eat', 'groom', 'forage', 'scold', 'rattle', 'cling', 'scoldDown', 'leap', 'bound', 'hop', 'climb'];
export const ACT = Object.fromEntries(ACTS.map((n, i) => [n, i]));
/** (As the birds have it: flight.js, songbirds.js.) */
export const SQUIRREL = { ACTS, ACT, KINDS: ['adult'], STANDS: new Set(ACTS.slice(0, 9).map((n) => ACT[n])), CELL: 95, LIVED: 0.85, WAKE: 135, SLEEP: 175, TELL: 115 };
/** When it barks, s into its three (BARKS in blender/squirrel_moves.py). */
export const BARKS = Array.from({ length: 9 }, (_, i) => 3 * (0.03 + i / 9));
const LEAP = { long: 0.7, off: 0.1, on: 0.62 };           // s: the clip, and when in it it's in the air
const CALM = { ground: 2.4, bough: 0.9, bark: 1.0 }, QUICK = { ground: 4.2, bough: 1.9, bark: 2.4 }, HOP = 0.8;                         // m/s
const REACH = { still: 1.7, walk: 5.8, run: 10, engine: 15 };                 // m: it runs from someone this near
const BEAR = { near: 11, minds: 32, scolds: 42, foot: 4.5 };          // m: it goes up a tree from a bear this near; has something to say to him from so far; and goes on while he's within this; and he's at the foot of its tree
const RANGE = 26;                       // m from the middle of its woods that it goes
const SCOLDS = 27;                      // m: whoever is nearer than this is worth scolding
const NESTS = 8.5;                      // m up its fir
const ROCKS = [1.7, 1.2, 2.6];          // m: about how wide each boulder is, at scale 1
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class Squirrels extends Flyers {
  /** blocks(): [{ x, z, r }], tents, fires and vehicles; the rest as for the birds. */
  constructor(game) { super(SQUIRREL, game); this.blocks = game.blocks ?? (() => []); this.woods = woodsOf(game.island); this.rocks = new Map(); this.hops = new Map(); }

  // ------------------------------------------------------------ their homes
  * seek(i, j) {
    const { hash } = this.island, K = this.K;
    if (hash(i, j, 701) > K.LIVED) return null;
    for (let n = 0; n < 5; n++) {
      const x = (i + 0.12 + 0.76 * hash(i, j, 702 + n)) * K.CELL, z = (j + 0.12 + 0.76 * hash(i, j, 712 + n)) * K.CELL, s = this.island.sample(x, z);
      if (s.h < 3 || s.h > 620 || s.forest < 0.3 || s.water.depth > -1) continue;
      let firs = 0, nest = null;
      for (let a = -3; a <= 3; a++) { for (let b = -3; b <= 3; b++) { const t = this.woods.tree(Math.floor(x / TREE_CELL) + a, Math.floor(z / TREE_CELL) + b); if (!t || t.kind > 1) continue; firs++; const w = t.scale * (t.kind ? 0.6 : 1) - Math.hypot(t.x - x, t.z - z) / 60; if (!nest || w > nest.w) nest = { t, w }; } yield; }
      if (firs >= 6) return { key: `${i},${j}`, x, z, nest: [Math.floor(nest.t.x / TREE_CELL), Math.floor(nest.t.z / TREE_CELL)], birds: [{ kind: 'adult', size: Math.round((0.94 + 0.12 * hash(i, j, 722)) * 100) / 100 }] };
    }
    return null;
  }

  wake(home) {
    const nest = this.woods.tree(...home.nest), d = { id: home.key, ...home.birds[0], x: home.x, y: 0, z: home.z, yaw: 0, pitch: 0, bank: 0, fish: 0, act: ACT.stand, since: 0, mood: 'calm', at: null, route: null, left: 0, face: null, halt: 0, burst: 1, used: 0, who: null, cool: 0, alert: 0, rest: this.any(10, 50), busy: 0, called: this.t + this.any(5, 90) }, f = { home, nest, birds: [], inside: null };
    this.flocks.set(home.key, f);
    if (this.dark() || this.rough()) { f.inside = d; d.left = this.any(0, 90); return; }
    const spot = this.floor(d, f, home, 0, 18, 1)[0];
    f.birds.push(d);
    this.put(d, spot ?? { k: 'bark', t: nest, h: 2.2, a: this.any(0, TAU) });
  }

  /** Put somewhere, as if it had been there all along. */
  put(d, p) {
    const flat = p.k !== 'bark', q = flat ? p : barkAt(p.t, p.h, p.a);
    Object.assign(d, { at: p, route: null, x: q.x, y: q.y, z: q.z, yaw: flat ? p.head ?? this.any(0, TAU) : yawOf(p.a + Math.PI), pitch: flat ? 0 : Math.PI / 2 + Math.atan(q.lean), bank: 0, fish: p.k === 'ground' ? 1 : p.k === 'bough' ? 0.5 : 0, face: null, left: this.any(0.5, 4), then: flat ? ACT.stand : ACT.cling });
    this.start(d, d.then, this.any(0, 4));
  }
  start(d, act, since = 0) { if (d.act !== act || since) { d.act = act; d.since = since; } }
  again(d, act) { d.act = act; d.since = 0; }

  // ------------------------------------------------------------ as time goes
  step(dt, drawn) {
    this.woods.step(); this.walls = null; this.planned = 0;
    super.step(dt, drawn);
    for (const f of this.flocks.values()) {                                      // out of the nest
      const d = f.inside;
      if (!d || this.night || this.bad || (d.left -= dt) > 0) continue;
      f.inside = null; f.birds.push(d); d.mood = 'calm'; d.rest = 0;
      this.put(d, { k: 'bark', t: f.nest, h: Math.min(NESTS / f.nest.scale, topOf(f.nest)), a: this.any(0, TAU) });
    }
  }

  live(d, f, dt) {
    d.since += dt;
    const t = d.at?.t;
    if (t?.id && !this.standing(t.id) && d.route?.[0].k !== 'leap') { this.drop(d); return; }
    this.sense(d, f, dt);
    if (d.route) this.go(d, f, dt); else if (f.birds.includes(d)) this.stay(d, f, dt);
  }
  /** The tree has gone from under it. */
  drop(d) {
    const a = this.any(0, TAU), x = d.x + Math.cos(a) * 1.6, z = d.z + Math.sin(a) * 1.6, to = { k: 'ground', x, y: this.island.height(x, z), z };
    d.mood = 'flee'; d.goal = to; d.act = -1; d.route = [this.leaping(d, to)]; d.from = { x: d.x, z: d.z };
  }

  /** Those round the bear are about too, if he's near enough to anybody for them to be heard. */
  gather(all, dt) { const b = this.beast(); super.gather(b && all.some((p) => far(p, b) < 320) ? [...all, b] : all, dt); }

  // ------------------------------------------------------------ people
  /** Who's nearest, and what it makes of them. */
  sense(d, f, dt) {
    let who = null, m = 60, fear = 0;
    for (const p of this.near) {
      if (p.mode === 'tent' || p.mode === 'bed') continue;
      const e = far(p, d), beast = p.mode === 'beast', v = Math.max(seems(p.mode, this.pace.get(p.id)?.v ?? 0), beast ? 2.5 : 0), motor = (p.mode === 'atv' || p.mode === 'boat' || p.mode === 'aboard') && v > 1, walk = v < 3.6 ? REACH.still + (REACH.walk - REACH.still) * clamp((v - 0.3) / 3.3) : REACH.walk + (REACH.run - REACH.walk) * clamp((v - 3.6) / 2), r = (motor ? REACH.engine : beast ? BEAR.near : walk) * (1 - 0.4 * d.used);
      if (e < r && r / e > fear) { fear = r / e; d.from = { x: p.x, z: p.z }; }
      if (e < m) { m = e; who = { p, m, v, beast }; }
    }
    d.who = who; d.loud = !!who?.beast && (d.mood === 'scold' || d.mood === 'hide');
    d.used = clamp(d.used + (who && who.v < 0.5 && m < 20 ? dt / 70 : -dt / 260));
    if (d.mood === 'nest' && !(fear > 1.6)) return;
    const up = d.route ? null : d.at.k !== 'ground', safe = up && who?.beast && who.m > BEAR.foot, high = safe || (who ? d.y - who.p.y + 1.7 > 1.8 : false);          // (safe: from a bear that isn't at its tree)
    if (fear && !high) { if (d.mood !== 'flee' && d.route?.[0].k !== 'leap' && this.t > d.busy) this.flee(d, f); return; }
    if (!who || d.route) return;
    if (up && !safe && d.mood !== 'hide' && fear > 1.35 && who.v > 0.5) { this.slip(d); return; }         // right up to its tree
    if (d.mood === 'hide' && who.m < 11 && !safe && who.v > 0.5 && d.at.k === 'bark' && this.t > d.busy && Math.abs(turnTo(d.at.a - this.side(d.at.t, who.p))) < 1.5) { this.slip(d); return; }          // whoever goes round the tree goes round after it
    // somebody coming: it stands and looks, or has something to say
    if (d.mood !== 'calm' || this.t < d.alert || who.v < 0.6 || who.m > (who.beast ? BEAR.minds : (9 + 2.6 * Math.min(who.v, 5)) * (1 - 0.5 * d.used))) return;
    d.alert = this.t + this.any(7, 16);
    if (up) { if (this.t > d.cool) { d.mood = 'scold'; d.bouts = (who.beast ? 4 : 1) + Math.floor(this.rand() * 3); d.left = Math.min(d.left, 0.3); } return; }
    d.mood = 'watch'; d.then = ACT.stand; this.start(d, ACT.stand); d.left = this.any(0.7, 2); d.face = Math.atan2(d.x - who.p.x, d.z - who.p.z) + (this.rand() < 0.5 ? 1 : -1) * this.any(0.3, 0.8);          // (its eyes are at the sides of its head)
  }
  /** Which side of a tree someone is on. */
  side(t, p) { return Math.atan2(p.z - t.z, p.x - t.x); }

  /** Something loud at (x, z). */
  startle(x, z, reach) {
    for (const f of this.flocks.values()) for (const d of f.birds) {
      const m = Math.hypot(d.x - x, d.z - z);
      if (m > reach || d.route?.[0].k === 'leap' || d.mood === 'nest') continue;
      d.from = { x, z };
      if ((d.at?.k === 'bark' || d.at?.k === 'bough') && m > 2.5) { if (!d.route) this.slip(d); } else if (d.mood !== 'flee') this.flee(d, f, m < 2.5 ? d.at?.t : null);
    }
  }

  /** Off to a tree and up it. not: any but this one. */
  flee(d, f, not = null) {
    d.busy = this.t + 0.6;
    const o = d.from ?? d, all = this.trees(d.x, d.z, 16).filter((t) => t !== not), here = d.at?.t, was = far(o, d);
    const worth = (t) => { const m = far(t, d), dx = t.x - d.x, dz = t.z - d.z, on = m > 0.5 && was > 0.1 ? (dx * (o.x - d.x) + dz * (o.z - d.z)) / (m * was) : 0; return -m - 7 * Math.max(on, 0) * Math.min(m, 6) / 6 + 0.35 * far(t, o) + (t.kind > 1 ? 3 : 0); };          // near, not past whoever it is, and rather one with a bare trunk
    const list = here && here !== not && d.at.k !== 'ground' ? [here] : all.map((t) => [worth(t), t]).sort((p, q) => q[0] - p[0]).slice(0, 8).map(([w, t]) => [w + (d.who?.beast ? 0 : 6 * this.stage(t, o)), t]).sort((p, q) => q[0] - p[0]).slice(0, 4).map((q) => q[1]);
    for (const t of list) if (this.set(d, this.behind(t, o, this.any(2.4, 3.8)), 'flee', true)) return;
    const a = Math.atan2(d.z - o.z, d.x - o.x);                                   // no tree: away over the ground
    if (d.at?.k !== 'ground') return;
    for (const r of [0, 0.6, -0.6, 1.2, -1.2]) { const x = d.x + Math.cos(a + r) * 9, z = d.z + Math.sin(a + r) * 9; if (this.set(d, { k: 'ground', x, y: this.island.height(x, z), z }, 'flee', true)) return; }
  }
  /** How well someone at o could see it scold them from a tree, 0..1. */
  stage(t, o) {
    const b = this.side(t, o), base = this.island.height(t.x, t.z), eyes = { x: o.x, y: this.island.height(o.x, o.z) + 1.7, z: o.z };
    let n = 0;
    for (const up of [2, 2.7, 3.4]) for (const a of [-0.7, 0, 0.7]) { const h = clamp((base + up - t.y) / t.scale, 0.7, topOf(t)), at = barkAt(t, h, b + a); n += this.woods.shown({ ...at, from: t, seen: seenFrom(t, h, b + a), bush: false }, eyes) > 0.4 ? 1 : 0; }
    return Math.min(n / 4, 1);
  }
  /** On the side of a tree away from o, `up` m over the ground. */
  behind(t, o, up) { const a = this.side(t, o) + Math.PI + this.any(-0.35, 0.35); return this.free(t, (this.island.height(t.x, t.z) + up - t.y) / t.scale, a); }
  /** The nearest place to [h, a] on a trunk with no bough growing out of it. */
  free(t, h, a) {
    h = clamp(h, 0.7, topOf(t));
    for (let k = 0; k < 9; k++) for (const s of k ? [-1, 1] : [1]) { const b = a + s * 0.12 * k; for (const g of [0, 0.15, -0.15]) if (h + g < topOf(t) && clearance(t, h + g, b, 0.17) > 0.12 / barkAt(t, h + g, b).r) return { k: 'bark', t, h: h + g, a: b }; }
    return { k: 'bark', t, h, a };
  }
  /** Round to the far side of the tree it's in. */
  slip(d) {
    const t = d.at.t, o = d.who?.p ?? d.from, over = d.y - this.island.height(t.x, t.z);
    d.busy = this.t + 0.5;
    if (t && o) this.set(d, this.behind(t, o, clamp(over + this.any(-0.1, 0.7), 2.4, 6)), 'hide', true);
  }

  // ------------------------------------------------------------ what there is about
  trees(x, z, r) {
    const out = [], n = Math.ceil(r / TREE_CELL), a = Math.floor(x / TREE_CELL), b = Math.floor(z / TREE_CELL);
    for (let i = a - n; i <= a + n; i++) for (let j = b - n; j <= b + n; j++) { const t = this.woods.tree(i, j); if (t && Math.hypot(t.x - x, t.z - z) < r && !(t.id && !this.standing(t.id))) out.push(t); }
    return out;
  }
  taken(x, z, room = 0.25) { return (this.walls ??= this.blocks()).some((b) => Math.hypot(b.x - x, b.z - z) < b.r + room); }
  rocky(x, z) {
    const a = Math.floor(x / ROCK_CELL), b = Math.floor(z / ROCK_CELL);
    for (let i = a - 1; i <= a + 1; i++) for (let j = b - 1; j <= b + 1; j++) {
      const k = i * 65536 + j;
      let t = this.rocks.get(k);
      if (t === undefined) { if (this.rocks.size > 4000) this.rocks.clear(); this.rocks.set(k, (t = rockAt(this.island, i, j))); }
      if (t && Math.hypot(t.x - x, t.z - z) < ROCKS[t.look] * t.scale + 0.1) return true;
    }
    return false;
  }
  /** Can it be there on the ground? but: a tree it may be up against. */
  dry(x, z, but) {
    const s = this.island.sample(x, z);
    if (s.h < 0.8 || s.water.depth > -0.25 || this.taken(x, z) || this.rocky(x, z)) return false;
    const a = Math.floor(x / TREE_CELL), b = Math.floor(z / TREE_CELL);
    for (let i = a - 1; i <= a + 1; i++) for (let j = b - 1; j <= b + 1; j++) { const t = this.woods.tree(i, j); if (t && !but.includes(t) && Math.hypot(t.x - x, t.z - z) < 0.75 * t.scale) return false; }
    return true;
  }
  /** Places on the ground r0 to r1 m from o, the best to be seen first if there's someone to see it. */
  floor(d, f, o, r0, r1, most = 3) {
    const out = [], eyes = this.eyes(d);
    for (let k = 0; k < 30 && out.length < most + (eyes ? 9 : 5); k++) {
      const a = this.any(0, TAU), r = r0 + (r1 - r0) * Math.sqrt(this.rand()), x = o.x + Math.cos(a) * r, z = o.z + Math.sin(a) * r;
      if (!this.dry(x, z, []) || Math.hypot(x - f.home.x, z - f.home.z) > RANGE + 8 || this.off(x, z) < 4 - 2 * d.used) continue;
      const y = this.island.height(x, z);
      if (Math.abs(this.island.height(x + 0.3, z) - this.island.height(x - 0.3, z)) + Math.abs(this.island.height(x, z + 0.3) - this.island.height(x, z - 0.3)) > 0.4) continue;
      out.push({ k: 'ground', x, y, z, w: this.woods.open(x, y, z, eyes) + 0.6 * Math.min(this.woods.gap(x, z), 0.9) + 0.3 * this.rand() });
    }
    return out.sort((p, q) => q.w - p.w).slice(0, most);
  }
  /** Someone who might see it: near by, or farther off with binoculars. */
  eyes(d) { return this.near?.find((p) => p.mode !== 'beast' && Math.hypot(p.x - d.x, p.z - d.z) < (p.glass ? 90 : 45)) ?? null; }

  /** Places on a fir's boughs, close in and far out: [{ k: 'bough', t, x, y, z, h, a: where on the trunk one steps out to it, line, … }]. */
  boughs(t) {
    if (t.kind > 1) return [];
    return (t.boughs ??= [...SEATS[t.kind].map((q) => [q, false]), ...TIPS[t.kind].map((q) => [q, true])].map(([[p, dir, slope, sway, phase, seen, way], tip]) => {
      const c = Math.cos(t.rot), s = Math.sin(t.rot), k = t.scale, at = ([x, y, z]) => ({ x: t.x + (x * c + z * s) * k, y: t.y + y * k, z: t.z + (z * c - x * s) * k }), q = at(p), line = [...way.map(at), q], a = Math.atan2(line[1].z - line[0].z, line[1].x - line[0].x), root = barkAt(t, way[0][1], a);
      // the line from where it comes out of the bark
      const from = root.r + 0.12, w = clamp((from - far(line[0], t)) / Math.max(far(line[1], t) - far(line[0], t), 1e-3), 0, 0.95), out = { x: line[0].x + (line[1].x - line[0].x) * w, y: line[0].y + (line[1].y - line[0].y) * w, z: line[0].z + (line[1].z - line[0].z) * w };
      return { k: 'bough', t, ...q, h: (out.y - t.y) / k, a, line: [out, ...line.slice(1)], tip, dir: dir - t.rot, slope, sway, phase, seen, from: t, bush: false };
    }));
  }
  /** Where the boughs of two trees come near enough to leap from the one to the other: [from, to], or null. */
  gap(t, u) {
    if (t.kind > 1 || u.kind > 1 || far(t, u) > 9.5) return null;
    const key = `${t.x},${t.z}>${u.x},${u.z}`;
    if (!this.hops.has(key)) {
      if (this.hops.size > 3000) this.hops.clear();
      let best = null;
      for (const p of this.boughs(t)) if (p.tip) for (const q of this.boughs(u)) {
        const m = far(p, q), down = p.y - q.y;
        if (m < 0.6 || m > 2.5 || down < -0.2 || down > 1.4) continue;
        const v = Math.abs(m - 1.5) + Math.abs(down - 0.4);
        if (!best || v < best.v) best = { v, pair: [p, q] };
      }
      this.hops.set(key, best?.pair ?? null);
    }
    return this.hops.get(key);
  }

  /** Where it is, as woods.js has places: to tell from where it can be seen. */
  spot(d) { const p = d.at; return !p ? null : p.k === 'bough' ? p : p.k === 'bark' ? { ...barkAt(p.t, p.h, p.a), from: p.t, seen: seenFrom(p.t, p.h, p.a), bush: false } : { x: d.x, y: d.y, z: d.z, flat: true }; }

  // ------------------------------------------------------------ ways
  flat(P, k) { const S = [0]; for (let i = 1; i < P.length; i++) S.push(S[i - 1] + Math.max(Math.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y, P[i].z - P[i - 1].z), 1e-4)); return { k, P, S, L: S.at(-1) }; }
  bark(t, from, to) { return { k: 'bark', t, ...barkCurve(t, barkWay(t, from, to)) }; }
  leaping(a, b) { return { k: 'leap', from: { x: a.x, y: a.y, z: a.z }, to: b, head: yawOf(Math.atan2(b.z - a.z, b.x - a.x)) }; }

  /** Over the ground from a to b, round whatever is in the way, or null. */
  over(a, b, but) {
    const L = far(a, b), nx = L ? -(b.z - a.z) / L : 0, nz = L ? (b.x - a.x) / L : 0;
    for (const off of [0, 1.1, -1.1, 2.4, -2.4]) {
      if (Math.abs(off) > L) break;
      const n = Math.max(Math.ceil(L / 0.35), 1), P = [];
      let ok = true;
      for (let i = 0; i <= n && ok; i++) {
        const u = i / n, w = off * Math.sin(Math.PI * u), x = a.x + (b.x - a.x) * u + nx * w, z = a.z + (b.z - a.z) * u + nz * w, y = this.island.height(x, z);
        if (i && (Math.abs(y - P[i - 1].y) > 0.5 || (i < n && !this.dry(x, z, but)))) ok = false;
        P.push({ x, y, z });
      }
      if (ok) return this.flat(P, 'ground');
    }
    return null;
  }
  /** Where one stands to go up a tree on side a, and how high up one takes hold. */
  foot(t, a) {
    const r = barkAt(t, 0.45 / t.scale, a).r + 0.2, x = t.x + Math.cos(a) * r, z = t.z + Math.sin(a) * r, y = this.island.height(x, z);
    return { x, y, z, h: clamp((y + 0.24 - t.y) / t.scale, 0.12, 1.6) };
  }

  /** From where it is to the place p: pieces, or null. */
  way(d, p, quick) {
    const s = d.at, out = [], put = (...list) => out.push(...list);
    const climb = (t, from, to) => { if (Math.abs(from[0] - to[0]) + Math.abs(turnTo(from[1] - to[1])) > 0.02) put(this.bark(t, from, to)); };
    /** Off a bough onto its trunk, and out from the trunk along one. */
    const inward = (q) => put(this.flat([{ x: d.x, y: d.y, z: d.z }, ...q.line.slice(0, -1).reverse()], 'bough'), { k: 'step', t: q.t, up: true, h: q.h + 0.16 / q.t.scale, a: q.a, q: q.line[0], L: 0.24 });
    const above = (q) => [q.h + 0.18 / q.t.scale, q.a], outward = (q) => put({ k: 'step', t: q.t, up: false, h: q.h + 0.18 / q.t.scale, a: q.a, q: q.line[0], L: 0.24 }, this.flat(q.line, 'bough'));
    let hold = s.k === 'bark' ? [s.h, s.a] : null;
    if (p.t && p.t === s.t) {
      if (s === p) return null;
      if (s.k === 'bough') { inward(s); hold = [s.h + 0.16 / s.t.scale, s.a]; }
      if (p.k === 'bough') { climb(p.t, hold, above(p)); outward(p); } else climb(p.t, hold, [p.h, p.a]);
      return out;
    }
    // over by the boughs, if they meet
    if (s.t && p.t && !quick) {
      const g = this.gap(s.t, p.t);
      if (g) {
        const [q, to] = g;
        if (s !== q) { if (s.k === 'bough') { inward(s); hold = [s.h + 0.16 / s.t.scale, s.a]; } climb(s.t, hold, above(q)); outward(q); }
        put(this.leaping(q, to));
        if (to === p) return out;
        const back = this.flat([...to.line].reverse(), 'bough'); put(back, { k: 'step', t: to.t, up: true, h: to.h + 0.16 / to.t.scale, a: to.a, q: to.line[0], L: 0.24 });
        const from = [to.h + 0.16 / to.t.scale, to.a];
        if (p.k === 'bough') { climb(p.t, from, above(p)); outward(p); } else climb(p.t, from, [p.h, p.a]);
        return out;
      }
    }
    // or down, over the ground, and up
    let from = { x: d.x, y: d.y, z: d.z };
    const to = p.k === 'ground' ? p : p.t, but = [s.t, p.t].filter(Boolean);
    if (s.t) {
      if (s.k === 'bough') { inward(s); hold = [s.h + 0.16 / s.t.scale, s.a]; }
      let a = this.side(s.t, to); a = hold[1] + clamp(turnTo(a - hold[1]), -2.6, 2.6);
      const g = this.foot(s.t, a);
      climb(s.t, hold, [g.h, a]); put({ k: 'step', t: s.t, up: false, h: g.h, a, q: g, L: 0.34 });
      from = g;
    }
    if (p.k === 'ground') { const w = this.over(from, p, but); if (!w) return null; put(w); return out; }
    for (const a of [0, 0.9, -0.9]) {
      const b = this.side(p.t, from) + a, g = this.foot(p.t, b), w = this.over(from, g, but);
      if (!w) continue;
      if (w.L > 0.05) put(w);
      put({ k: 'step', t: p.t, up: true, h: g.h, a: b, q: g, L: 0.34 });
      if (p.k === 'bough') { climb(p.t, [g.h, b], above(p)); outward(p); } else climb(p.t, [g.h, b], [p.h, p.a]);
      return out;
    }
    return null;
  }

  /** Sets out for p. mood: what for. Is there a way? */
  set(d, p, mood, quick = false) {
    if (d.route) { const s = this.stop(d); if (!s) return false; }
    if (!quick && this.planned++ > 1) return false;
    const way = this.way(d, p, quick);
    if (!way?.length) return false;
    Object.assign(d, { route: way, goal: p, mood, quick, halt: 0, s: 0, i: 0, burst: this.any(0.5, 2.4), face: null });
    if (way[0].k === 'leap') this.again(d, ACT.leap);
    return true;
  }
  /** Leaves off going where it was, if it can stop there: that's where it is, then. */
  stop(d) {
    const g = d.route[0];
    if (g.k === 'ground') d.at = { k: 'ground', x: d.x, y: d.y, z: d.z };
    else if (g.k === 'bark') { const [h, a] = this.on(g, d.s); d.at = { k: 'bark', t: g.t, h, a }; } else return false;
    d.route = null;
    return true;
  }

  // ------------------------------------------------------------ on its way
  /** [h, a] s m along a piece of bark. */
  on(g, s) { let i = 0; while (i < g.S.length - 2 && g.S[i + 1] < s) i++; const u = clamp((s - g.S[i]) / (g.S[i + 1] - g.S[i])), p = g.P[i], q = g.P[i + 1]; return [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u, Math.atan2((q[1] - p[1]) * barkAt(g.t, p[0], p[1]).r, (q[0] - p[0]) * g.t.scale)]; }

  /** Turned to face the way `head` on the level, as fast as it can. Returns how far off it still is. */
  facing(d, head, dt, rate = 15) {
    const was = d.yaw + d.bank, off = turnTo(head - was), now = was + clamp(off, -rate * dt, rate * dt), rest = Math.round(d.bank / TAU) * TAU;
    d.bank += clamp(rest - d.bank, -7 * dt, 7 * dt); d.yaw = now - d.bank;
    return off;
  }
  /** On bark, yaw facing the wood at side a: which way it's really turned doesn't change. */
  against(d, a) { const y = yawOf(a + Math.PI), by = turnTo(y - d.yaw); d.yaw += by; return by; }
  turned(d, to, dt, rate = 13) { const off = turnTo(to - d.bank); d.bank += clamp(off, -rate * dt, rate * dt); return off; }

  go(d, f, dt) {
    const g = d.route[0];
    if (d.halt > 0) { if ((d.halt -= dt) <= 0) d.burst = this.any(0.5, 2.6); return; }
    if (g.k === 'leap') { this.flying(d, f, g, dt); return; }
    const kind = g.k === 'step' ? 'bark' : g.k, short = kind === 'ground' && g.L < 1.1 && !d.quick, v = short ? HOP : (d.quick ? QUICK : CALM)[kind];
    d.s = Math.min(d.s + v * dt * (d.slow ?? 1), g.L);
    if (g.k === 'bark') {
      const [h, a, turn] = this.on(g, d.s), p = barkAt(g.t, h, a);
      Object.assign(d, { x: p.x, y: p.y, z: p.z, fish: 0 });
      this.against(d, a); d.pitch += (Math.PI / 2 + Math.atan(p.lean) - d.pitch) * (1 - Math.exp(-dt * 18));
      d.slow = clamp(Math.cos(this.turned(d, turn, dt)), 0.25, 1); d.at = { k: 'bark', t: g.t, h, a };
      this.start(d, ACT.climb);
    } else if (g.k === 'step') {
      const u = d.s / g.L, w = g.up ? u : 1 - u, A = g.q, B = barkAt(g.t, g.h, g.a), n = B.r + 0.015, C = { x: g.t.x + Math.cos(g.a) * n, y: A.y + 0.02, z: g.t.z + Math.sin(g.a) * n }, k = (q) => A[q] * (1 - w) ** 2 + 2 * C[q] * w * (1 - w) + B[q] * w * w;
      if (!g.begun) { g.begun = true; const y = yawOf(g.a + Math.PI), by = turnTo(y - d.yaw); d.yaw += by; if (d.pitch < 0.8) d.bank -= by; }
      Object.assign(d, { x: k('x'), y: k('y'), z: k('z'), fish: 0 });
      d.pitch = smooth(0.05, 0.95, w) * (Math.PI / 2 + Math.atan(B.lean)); d.slow = clamp(Math.cos(this.turned(d, g.up ? 0 : Math.PI, dt)), 0.3, 1);
      this.start(d, ACT.climb);
    } else {
      let i = d.i; while (i < g.S.length - 2 && g.S[i + 1] < d.s) i++; d.i = i;
      const u = clamp((d.s - g.S[i]) / (g.S[i + 1] - g.S[i])), p = g.P[i], q = g.P[i + 1], m = far(p, q), ground = g.k === 'ground';
      d.x = p.x + (q.x - p.x) * u; d.z = p.z + (q.z - p.z) * u; d.y = ground ? this.island.height(d.x, d.z) : p.y + (q.y - p.y) * u; d.fish = ground ? 1 : 0.5;
      d.pitch += (Math.atan2(q.y - p.y, m) - d.pitch) * (1 - Math.exp(-dt * 14));
      d.slow = clamp(Math.cos(this.facing(d, yawOf(Math.atan2(q.z - p.z, q.x - p.x)), dt)), 0.2, 1);
      if (ground) d.at = { k: 'ground', x: d.x, y: d.y, z: d.z };
      this.start(d, short || (!ground && !d.quick) ? ACT.hop : ACT.bound);
    }
    if (d.s >= g.L) { this.on_(d, f); return; }
    if (!d.quick && g.k !== 'step' && g.k !== 'bough' && (d.burst -= v * dt) < 0 && g.L - d.s > 0.5) { d.halt = this.any(0.25, 1.7) * (g.k === 'bark' ? 1.3 : 1); this.start(d, g.k === 'bark' ? ACT.cling : ACT.stand); }          // in starts and stops
  }
  /** The next piece, or there. */
  on_(d, f) {
    d.route.shift(); d.s = 0; d.i = 0;
    if (d.route.length) { if (d.route[0].k === 'leap') this.again(d, ACT.leap); return; }
    d.route = null; d.at = d.goal; d.slow = 1;
    this.there(d, f);
  }

  flying(d, f, g, dt) {
    if (d.act !== ACT.leap) this.again(d, ACT.leap);
    const u = clamp((d.since - LEAP.off) / (LEAP.on - LEAP.off)), a = g.from, b = g.to, up = 0.16 + 0.10 * far(a, b);
    d.x = a.x + (b.x - a.x) * u; d.z = a.z + (b.z - a.z) * u; d.y = a.y + (b.y - a.y) * u * (0.45 + 0.55 * u) + up * 4 * u * (1 - u) * (1 - 0.3 * u); d.fish = 0.5;
    this.facing(d, g.head, dt, 22); d.pitch += (0 - d.pitch) * (1 - Math.exp(-dt * 16));
    if (d.since >= LEAP.long) { d.at = b; this.on_(d, f); }
  }

  // ------------------------------------------------------------ there
  there(d, f) {
    d.face = null;
    const bark = d.at.k === 'bark';
    if (d.mood === 'nest') { f.birds = f.birds.filter((q) => q !== d); f.inside = d; d.left = this.any(5, 120); return; }
    if (d.mood === 'flee' || d.mood === 'hide') {
      d.then = bark ? ACT.cling : ACT.stand; d.left = this.any(2, 6);
      if (bark) { d.mood = 'hide'; d.face = 0; if (this.t > d.cool) d.bouts = 3 + Math.floor(this.rand() * 4); } else d.mood = 'calm';
    } else if (d.mood === 'scold') this.tells(d);
    else { d.mood = 'calm'; d.then = bark ? ACT.cling : ACT.stand; d.left = bark ? this.any(1, 5) : this.any(0.4, 2); d.rest = d.at.k === 'ground' ? this.any(18, 60) : bark ? this.any(1, 8) : this.any(8, 30); if (bark) d.face = this.rand() < 0.7 ? 0 : Math.PI; }
    this.start(d, d.then);
  }

  stay(d, f, dt) {
    if (d.at.k === 'bark') { const off = d.face === null ? 0 : this.turned(d, d.face, dt, 10); this.start(d, Math.abs(off) > 0.35 ? ACT.climb : d.then); } else { if (d.face !== null) this.facing(d, d.face, dt, 9); d.pitch += ((d.at.k === 'bough' ? Math.atan(d.at.slope) * 0.6 : 0) - d.pitch) * (1 - Math.exp(-dt * 8)); this.start(d, d.then); }
    d.rest -= dt;
    if ((d.left -= dt) > 0) return;
    if ((this.night || this.bad) && d.mood !== 'nest') { const h = Math.min(NESTS / f.nest.scale, topOf(f.nest)); if (this.set(d, this.free(f.nest, h, this.any(0, TAU)), 'nest')) return; d.left = 1; if (this.night && (d.lost = (d.lost ?? 0) + 1) > 20 && !this.eyes(d)) { d.lost = 0; d.mood = 'nest'; this.there(d, f); } return; }
    const w = d.who;
    if (d.mood === 'watch') {
      d.mood = 'calm'; d.left = 0;
      if (w && w.v > 0.6 && this.t > d.cool && this.rand() < (w.beast ? 1 : 0.85 * clamp((12 - w.m) / 6))) { d.from = { x: w.p.x, z: w.p.z }; this.flee(d, f); }
      return;
    }
    if (d.mood === 'hide') {
      if (w && w.m < 3.2 && w.v > 0.4) { d.left = 0.6; return; }                 // not with someone right at the foot of the tree
      if (w && w.m < (w.beast ? BEAR.scolds : SCOLDS) && d.bouts > 0 && this.night === false) { if (this.scolds(d)) return; d.left = 1; d.bouts--; return; }
      d.mood = 'calm'; d.rest = this.any(1, 6); d.left = this.any(1, 4);
      return;
    }
    if (d.mood === 'scold') {
      if (!w || w.m > (w.beast ? BEAR.scolds : SCOLDS) + 6 || (d.bouts -= 1) <= 0) { d.mood = 'calm'; d.cool = this.t + (w?.beast ? this.any(12, 35) : this.any(50, 130)); d.used = Math.min(d.used + 0.15, 1); d.then = d.at.k === 'bark' ? ACT.cling : ACT.stand; d.left = this.any(1, 4); d.rest = this.any(1, 7); return; }
      if ((this.rand() < 0.4 || (d.at.t && !w.beast && this.woods.shown(this.spot(d), w.p) < 0.5 && this.rand() < 0.85)) && this.scolds(d)) return;          // from somewhere else
      if (d.then === ACT.scoldDown || d.then === ACT.scold) { d.then = d.at.k === 'bark' ? ACT.cling : ACT.stand; d.left = this.any(0.8, 2.6); d.bouts += 1; if (d.at.k === 'bark') d.face = Math.PI; } else this.tells(d);
      return;
    }
    this.calm(d, f);
  }

  /** Says it. */
  tells(d) {
    const p = d.who?.p, bark = d.at.k === 'bark';
    d.mood = 'scold'; d.then = bark ? ACT.scoldDown : ACT.scold; d.left = 3 * (1 + Math.floor(this.rand() * 3));
    d.face = bark ? Math.PI + (p ? clamp(turnTo(this.side(d.at.t, p) - d.at.a), -0.5, 0.5) * 0.5 : 0) : p ? Math.atan2(d.x - p.x, d.z - p.z) : null;
    if (d.act === d.then) this.again(d, d.then);
  }
  /** Round to where it can be seen, over the head of whoever it is, to tell them what it thinks of them; if this tree hides it from them, over to one that doesn't. */
  scolds(d) {
    const p = d.who?.p, t = d.at.t;
    if (!p || !t) { if (d.at.k === 'ground') { this.tells(d); return true; } return false; }
    if (d.who.beast) {                                                             // (how well he can see it needn't be worked out: that takes long, and nobody's looking)
      const base = this.island.height(t.x, t.z), at = this.free(t, (Math.max(base + this.any(2.4, 4.6), p.y + 0.6) - t.y) / t.scale, this.side(t, p) + this.any(-0.8, 0.8));
      return this.set(d, at, 'scold', true);
    }
    const here = this.pulpit(t, p);
    if (!here.seen && this.t > (d.moved ?? 0)) {
      d.moved = this.t + 12;
      const past = (u) => { const dx = u.x - t.x, dz = u.z - t.z, w = clamp(((p.x - t.x) * dx + (p.z - t.z) * dz) / (dx * dx + dz * dz + 1e-6)); return Math.hypot(t.x + dx * w - p.x, t.z + dz * w - p.z); };
      const all = this.trees(t.x, t.z, 12).filter((u) => u !== t && far(u, p) > 3.2 && far(u, p) < 13 && past(u) > 2.8).map((u) => [2 * this.stage(u, p) - 0.05 * far(u, t) - 0.07 * far(u, p) + (this.gap(t, u) ? 0.3 : 0), u]).sort((q, r) => r[0] - q[0]);
      for (const [, u] of all.slice(0, 4)) { const q = this.pulpit(u, p); if (q.seen && this.set(d, q.at, 'scold', true)) return true; }
    }
    return this.set(d, here.at, 'scold', true);
  }
  /** The best place on a tree to scold p from: { at, seen: can they see it there? }. */
  pulpit(t, p) {
    const b = this.side(t, p), base = this.island.height(t.x, t.z), low = Math.max(p.y + 0.35, base + 1.9);
    let best = null;
    const put = (v, at, shown) => { if (!best || v > best.v) best = { v, at, seen: shown > 0.4 }; };
    for (let k = 0; k < 36; k++) {                                                // over their head if it can; lower, if that's the only place they'd see it
      const q = this.free(t, ((k < 20 ? this.any(low, low + 1.9) : this.any(base + 1.1, low + 3.5)) - t.y) / t.scale, b + (this.rand() < 0.5 ? 1 : -1) * this.any(0.05, 1.1)), at = barkAt(t, q.h, q.a), v = this.woods.shown({ ...at, from: t, seen: seenFrom(t, q.h, q.a), bush: false }, p);
      put(1.5 * v + 0.3 * this.rand() - 0.1 * Math.abs(turnTo(q.a - b)) - (at.y < low ? 0.4 : 0), q, v);
    }
    if (t.kind < 2) for (const q of this.boughs(t)) if (q.y > low && q.y < low + 3.5) { const steep = clamp((q.y - p.y) / Math.max(far(q, p), 1) - 0.25), v = this.woods.shown(q, p); put(1.5 * v + 0.25 * this.rand() - 0.1 - steep * 1.6, q, v - steep); }          // (from right beneath, a bough hides whoever is on it)
    return best;
  }

  // ------------------------------------------------------------ its day
  calm(d, f) {
    const r = this.rand(), k = d.at.k, does = (act, s) => { d.then = act; d.left = s; d.face = null; this.again(d, act); };
    if (d.rest <= 0) { if (this.elsewhere(d, f)) return; d.rest = 3; }
    if (k === 'bark') { d.left = this.any(1, 4); d.then = ACT.cling; d.face = this.rand() < 0.7 ? 0 : Math.PI; return; }
    if (this.t > d.called && !(d.who && d.who.m < 12)) { d.called = this.t + this.any(70, 260); does(ACT.rattle, 3); return; }
    if (k === 'bough') { if (r < 0.5) does(ACT.eat, 6 * (1 + Math.floor(this.rand() * 3))); else if (r < 0.68) does(ACT.groom, 4); else if (r < 0.85) does(ACT.sit, this.any(3, 7)); else does(ACT.stand, this.any(2, 5)); return; }
    if (d.then === ACT.forage && r < 0.38) { d.rest = Math.max(d.rest, 14); does(ACT.eat, 6 * (1 + Math.floor(this.rand() * 3))); return; }          // found one
    if (r < 0.34) { const q = this.floor(d, f, d, 0.35, 1.3, 1)[0]; if (q && this.set(d, q, 'calm')) { const rest = d.rest; d.rest = rest; return; } }
    if (r < 0.74) does(ACT.forage, this.any(3, 6)); else if (r < 0.82) does(ACT.groom, 4); else if (r < 0.92) does(ACT.sit, this.any(2, 6)); else does(ACT.stand, this.any(1.5, 4));
  }
  /** Off to somewhere else in its woods. */
  elsewhere(d, f) {
    const H = f.home, w = d.who, still = w && w.v < 0.5 && w.m < 45 ? w.p : null, r = this.rand(), all = this.trees(d.x, d.z, 15).filter((t) => far(t, H) < RANGE + 6), eyes = this.eyes(d);
    if (d.at.t && this.rand() < 0.65) {                                            // over by the boughs, being up there
      const u = all.map((t) => [this.rand(), t]).sort((p, q) => p[0] - q[0]).map((q) => q[1]).find((t) => t !== d.at.t && this.gap(d.at.t, t));
      if (u) { const to = this.gap(d.at.t, u)[1]; if (this.set(d, this.rand() < 0.5 ? to : this.boughs(u)[Math.floor(this.rand() * this.boughs(u).length)], 'calm')) return true; }
    }
    if (r < 0.48 || !all.length) {
      const o = still && this.rand() < 0.3 + 0.5 * d.used ? { x: still.x, z: still.z } : { x: d.x + (H.x - d.x) * 0.3, z: d.z + (H.z - d.z) * 0.3 };          // round about whoever keeps still, for choice
      for (const q of this.floor(d, f, o, o.x === still?.x ? 5 - 2.2 * d.used : 2, o.x === still?.x ? 11 : 14, 2)) if (this.set(d, q, 'calm')) return true;
      return false;
    }
    if (r < 0.8) {
      const t = d.at.t && this.rand() < 0.5 ? d.at.t : all[Math.floor(this.rand() * all.length)], q = this.boughs(t).filter((p) => p !== d.at && p.y - this.island.height(p.x, p.z) > 1.8).map((p) => [this.rand() + (eyes ? 1.2 * this.woods.shown(p, eyes) : 0) - (p.y - t.y > 8 ? 0.4 : 0), p]).sort((a, b) => b[0] - a[0])[0];
      if (q) return this.set(d, q[1], 'calm');
    }
    const t = all.map((u) => [this.rand() + (u.kind > 1 ? 0.35 : 0), u]).sort((a, b) => b[0] - a[0])[0][1];
    return this.set(d, this.free(t, this.any(1, 5), eyes ? this.side(t, eyes) + this.any(-1, 1) : this.any(0, TAU)), 'calm');
  }
}
