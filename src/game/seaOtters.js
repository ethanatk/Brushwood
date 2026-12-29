// The sea otters. They live on the sea and hardly ever leave it: on their backs in calm bays, some alone, some in a raft of a few together, of one sex, a mother now and then with a pup
// on her chest. Not every bay has them, nor every day.
//
// The raft does most things together: asleep side by side; washing; feeding, when each goes off by itself, down to the bottom and up again with an urchin or a clam, and eats it lying on its
// back; and now and then moving on to another part of the bay. They feed most in the morning and toward evening, and sleep in the middle of the day and at night.
//
// What the raft makes of you is one number, its worry (0..1), as with the other animals of the shore. First they wake and look. Then they paddle off, on their backs, faces toward you, all together. And
// then they roll over, dive, and come up well away. A motor sends them off from far off; somebody sitting still in a canoe they may come to look at.
//
// When the orcas pass (dread.js) they leave off feeding and washing, draw together, and lie low until they've gone.
//
// A mother with a pup doesn't feed while you're about: she holds it, washes it and paddles with it, and dives with it held to her only if she must.
//
// The host moves them and tells the rest, and their bays come from the seed, as with the birds (flight.js). y: the water's surface, afloat; under water, its own middle. pitch: how it's tipped there (diving and coming up have it in their own movement: during those it's only what it is as they end, or begin, so that friends see no jump).
// fish: how wet it is, 0..1. bank: what it has with it (HAS). On its back, its head is still what points along its yaw, and it looks the other way.
import { TAU, clamp, smooth, turnTo } from './flight.js';
import { afraid, dreads } from './dread.js';
import { Shore, far, toward } from './shore.js';

export const ACTS = ['drift', 'rest', 'doze', 'groom', 'scrub', 'roll', 'eat', 'crack', 'cradle', 'fuss', 'rear', 'backstroke', 'ferry', 'cruise', 'over', 'settle', 'dive', 'under', 'up'];
export const ACT = Object.fromEntries(ACTS.map((n, i) => [n, i]));
/** m/s at which each goes by at its own pace; s that the movements last that are gone through once, and those that go round (assets/models/seaotter.json). */
export const GAITS = { backstroke: 0.5, ferry: 0.35, cruise: 0.7, under: 1.2 };
export const LONG = { over: 1.2, settle: 1.4, dive: 1.7, up: 2.4 };
export const ROUND = { roll: 3.5, eat: 7, crack: 4.5, rear: 8, scrub: 7, groom: 8 };
export const BLOWS = [0.45, 0.855, 1.26, 1.665, 2.07, 2.475, 2.88];           // s into cracking a clam that it hits the stone
/** How far on and up a dive carries it (m, for one of size 1), and how steeply down it points at the end (degrees); and where, seen from where it ends, coming up begins. */
export const ENDS = { dive: { on: 1.1724, up: -1.2764, down: 68 }, up: { on: 0.5828, up: 0.7556, down: 0 } };
export const STARTS = { up: { on: -0.5828, up: -0.7556, down: -58 } };
export const HAS = { nothing: 0, urchin: 1, clam: 2, pup: 3 };

const LYING = ['drift', 'rest', 'doze', 'groom', 'scrub', 'roll', 'eat', 'crack', 'cradle', 'fuss'];
/** On its back; and there to stay, as far as anyone can tell. */
export const BACK = new Set([...LYING, 'backstroke', 'ferry'].map((n) => ACT[n]));
export const SEA_OTTER = { ACTS, ACT, KINDS: ['adult'], STANDS: new Set([...LYING, 'rear'].map((n) => ACT[n])), LONG, ENDS, STARTS, FLOW: 0.4, CELL: 1000, KEEPS: 0.45, TODAY: 0.6, LUCK: 2010, WAKE: 480, SLEEP: 620, TELL: 420 };

const PLACES = 4, ROAM = 190, APART = 45;       // parts of a bay it has at most; m from the first to the others; and between them
const ROOM = 1.6;                       // m: how near one another they lie
// how near someone may come to them: [they're noticed, they're fled from], m
const NEAR = { still: [16, 4.5], glides: [27, 9], walk: [48, 18], run: [58, 24], engine: [115, 46], swim: [32, 11] };
const RISES = { still: 0, glides: 0.1, walk: 0.14, run: 0.3, engine: 0.3, swim: 0.13 };             // how fast worry grows, a second, close by
const FALLS = 0.05, SETTLES = 0.10, UNEASY = 7, TRUST = 60, FORGET = 240;                // (as with the seals)
export const LOOK = 0.2, LEAVES = 0.45; // worry at which they wake and look; and at which they paddle off
const DUCKS = { still: 3, glides: 6, walk: 11, run: 15, engine: 34, swim: 7 };                    // m: they go under from whoever is this near, whatever they made of them
const NOSY = 45;                        // m: ... and may stand up in the water to look at whoever keeps still within this
const CALM = 0.8, HURRY = 1.3, UNDER = 1.2, DASH = 2, BACKS = 0.5, BACKS_OFF = 0.85, CARRIES = 0.4, CARRIES_OFF = 0.65;     // m/s: swimming, under water, on its back, and with a pup; and each in a hurry
const LEAST = 2.4;                      // m deep: enough to dive in
const RISING = (-STARTS.up.down * Math.PI) / 180;       // how steeply up it swims to the surface

export class SeaOtters extends Shore {
  /** game.dread(): [{ x, z }] where the orcas are. */
  constructor(game) { super(SEA_OTTER, game); this.dread = game.dread ?? (() => []); }

  // ------------------------------------------------------------ where they live
  /** The sea at (x, z), quiet and between so deep and so deep? */
  sea(x, z, least = LEAST, most = 1e9) { const w = this.wet(x, z); return !!w && w.y === 0 && w.flow < this.K.FLOW && w.deep >= least && w.deep <= most; }
  round(x, z, r, least) { for (let k = 0; k < 8; k++) if (!this.sea(x + Math.cos(k * 0.785) * r, z + Math.sin(k * 0.785) * r, least)) return false; return true; }
  /** How sheltered it is there: 0..1, by how much of the way round there's land not far off. */
  shelter(x, z) { let n = 0; for (let a = 0; a < 12; a++) if ([90, 170, 260, 360].some((r) => this.island.height(x + Math.cos(a * 0.5236) * r, z + Math.sin(a * 0.5236) * r) > 0)) n++; return n / 12; }

  * seek(i, j) {
    const { hash } = this.island, C = this.K.CELL;
    if (hash(i, j, 2000) > this.K.KEEPS) return null;
    let at = null;
    for (let n = 0; n < 220; n++) {                                              // the calmest water
      const x = (i + 0.09 + 0.82 * hash(i, j * 113 + n, 2001)) * C, z = (j + 0.09 + 0.82 * hash(i * 113 + n, j, 2002)) * C;      // (not hard by the next one's)
      if (n % 5 === 4) yield;
      if (!this.sea(x, z, 4, 26) || !this.round(x, z, 24, 1.5)) continue;
      const calm = this.shelter(x, z);
      yield;
      if (calm < 0.42) continue;
      const good = calm + 0.25 * hash(i, j * 113 + n, 2003);
      if (!at || good > at.good) at = { x, z, good, level: 0 };
    }
    if (!at) return null;
    const spots = [{ x: at.x, z: at.z, level: 0 }];
    for (let n = 0; n < 50 && spots.length < PLACES; n++) {
      const a = hash(i * 59 + n, j, 2004) * TAU, r = ROAM * Math.sqrt(hash(i, j * 59 + n, 2005)), p = { x: at.x + Math.cos(a) * r, z: at.z + Math.sin(a) * r, level: 0 };
      if (n % 3 === 2) yield;
      if (spots.some((q) => far(p, q) < APART || !this.open(q, p, 0, 1.5)) || !this.sea(p.x, p.z, 3.5, 30) || !this.round(p.x, p.z, 18, 1.5) || this.shelter(p.x, p.z) < 0.34) continue;
      spots.push(p);
    }
    if (spots.length < 2) return null;
    // alone, mostly a male; or some males; or females, a few of them with a pup: most are born in May and June, but some at any time
    const r = hash(i, j, 2006), u = (k, n) => hash(i * 7 + k, j, 2007 + n), males = r < 0.55, many = r < 0.2 ? 1 : 3 + Math.floor((males ? 3 : 4) * u(0, 0));
    const birds = Array.from({ length: many }, (_, k) => ({ kind: 'adult', size: Math.round((males ? 0.96 + 0.08 * u(k, 1) : 0.86 + 0.08 * u(k, 1)) * 100) / 100, pup: !males && u(k, 2) < 0.16 }));
    return { key: `${i},${j}`, x: at.x, z: at.z, spots, birds };
  }

  // ------------------------------------------------------------ coming to be
  wake(home) {
    if (!this.here(home)) { home.none = true; return; }
    if (home.none && this.off(home.x, home.z) < 200) return;                     // a new day, and they're there now: but not all at once before someone's eyes
    home.none = false;
    const at = this.place(home) ?? home.spots[0], f = { home, birds: [], at: { x: at.x, z: at.z }, spot: at, spin: this.any(0, TAU), yaw: this.any(0, TAU), phase: 'rest', left: 0, worry: 0, trust: 0, wary: 0, from: null, who: null, near: 1e9 };
    this.flocks.set(home.key, f);
    this.turn(f, this.next(null)); f.left *= 0.3 + 0.7 * this.rand();
    home.birds.forEach((b, n) => {
      const s = this.slot(f, n), d = { id: `${home.key}:${n}`, kind: b.kind, size: b.size, pup: b.pup, n, x: s.x, y: 0, z: s.z, yaw: turnTo(f.yaw + this.any(-0.5, 0.5)), pitch: 0, bank: b.pup ? HAS.pup : 0, fish: f.phase === 'rest' ? 0 : this.rand(), act: ACT.drift, since: 0, v: 0, mood: 'stay', left: 0, to: null, then: null, aim: null, spot: at, air: 0, dash: 0, wait: 0, age: 0, fled: false, from: null, nerve: this.rand() };
      f.birds.push(d);
      this.lie(f, d); d.since = this.any(0, 12); d.left *= this.rand();
    });
  }
  /** One of the bay's places with nobody by: the one that's best, away from `from`. */
  place(home, not = null, from = null) {
    let best = null;
    for (const p of home.spots) {
      if (p === not || this.blocks().some((b) => far(b, p) < b.r + 12)) continue;
      let w = this.rand();
      for (const q of this.now ?? []) { const m = far(q, p); if (m < (q.how === 'still' ? 14 : q.how === 'engine' ? 100 : 45)) w -= 3; else if (q.how === 'still' && !from) w += 0.5 * clamp(1.6 - m / 50, 0, 1); }
      if (from) w += Math.min(far(p, from), 160) / 50;
      if (!best || w > best.w) best = { w, p };
    }
    return best?.p ?? null;
  }
  /** Its own place in the raft. */
  slot(f, n) { const m = 1.55 * Math.sqrt(n + 0.15), a = n * 2.4 + f.spin; return { x: f.at.x + Math.cos(a) * m, z: f.at.z + Math.sin(a) * m }; }

  // ------------------------------------------------------------ the raft
  /** What's next, by the time of day. */
  next(was) {
    const h = this.hour(), hungry = this.bad ? 0.1 : h > 20.5 || h < 4.5 ? 0.2 : h > 10.5 && h < 15 ? 0.32 : 0.62;
    if (was === 'feed') return this.rand() < 0.7 ? 'preen' : 'move';
    if (was === 'preen') return this.rand() < 0.8 ? 'rest' : 'feed';
    if (was === 'rest' && this.rand() < 0.14) return 'move';
    return this.rand() < hungry ? 'feed' : was === 'rest' && this.rand() < 0.3 ? 'preen' : 'rest';
  }
  turn(f, phase) {
    if (phase === 'move') { const to = this.place(f.home, f.spot, f.wary > 0 ? f.from : null); if (to) { f.spot = to; f.at = { x: to.x, z: to.z }; f.yaw = this.any(0, TAU); } else phase = 'rest'; }
    f.phase = phase; f.left = phase === 'feed' ? this.any(180, 360) : phase === 'preen' ? this.any(50, 120) : phase === 'move' ? 200 : this.any(180, 420);
  }

  step(dt, drawn) {
    if (dt > 0) this.now = this.people().filter((p) => p.mode !== 'fly' && p.mode !== 'cave').map((p) => ({ ...p, how: this.manner(p) })).filter((p) => p.how);
    super.step(dt, drawn);
    if (dt <= 0) return;
    for (const f of this.flocks.values()) {
      f.wary = Math.max(f.wary - dt, 0);
      this.sense(f, dt);
      dreads(f, f.at, this.dread(), dt);
      if (afraid(f)) {
        if (f.phase !== 'rest' || !f.low) { f.phase = 'rest'; f.low = true; for (const d of f.birds) if (d.mood === 'stay') d.left = Math.min(d.left, this.any(0.3, 5)); }
        f.left = this.any(30, 90);
        for (const d of f.birds) if (d.mood === 'under' && !(d.dash > 0)) d.air = Math.min(d.air, 2);
        continue;
      }
      f.low = false;
      if (f.phase === 'move' && f.birds.every((d) => far(d, f.at) < 9 && d.mood === 'stay')) f.left = Math.min(f.left, 3);
      if ((f.left -= dt) > 0) continue;
      const was = f.phase;
      this.turn(f, f.wary > 0 ? 'rest' : this.next(was));
      if (f.wary > 0) f.left = f.wary + 5;
      if (f.phase !== was) for (const d of f.birds) if (d.mood === 'stay' && d.act !== ACT.eat && d.act !== ACT.crack) d.left = Math.min(d.left, this.any(0.5, 14));
    }
  }

  // ------------------------------------------------------------ what they make of you
  /** As the others of the shore take you; but a canoe that comes on with easy strokes isn't lying still, out here where there's nothing else: 'glides'. */
  manner(p) { const m = super.manner(p); return m === 'still' && (p.mode === 'canoe' || p.mode === 'bow') && (this.pace.get(p.id)?.v ?? 0) > 0.5 ? 'glides' : m; }

  sense(f, dt) {
    const at = f.birds.filter((d) => !this.going(d)), on = at.length ? at : [f.at];
    let rise = 0, bolt = null, quiet = false, nearest = 1e9, who = null;
    for (const p of [...this.now, ...this.others().map((o) => ({ ...o, how: 'walk', y: this.island.height(o.x, o.z) + 2 }))]) {
      let d = 1e9, one = null;
      for (const o of on) { const m = far(o, p); if (m < d) { d = m; one = o; } }
      if (d < nearest) { nearest = d; who = p; }
      if (p.how === 'still' && d > UNEASY && d < 70) quiet = true;
      if (d > 140) continue;
      let [notice, flee] = NEAR[p.how];
      if (p.how === 'walk' || p.how === 'swim') { notice *= 1 - 0.3 * f.trust; flee *= 1 - 0.3 * f.trust; }
      if (p.mode === 'walk' && !this.wet(p.x, p.z)) { notice *= 0.8; flee *= 0.7; }               // on land, and it knows that
      if (f.phase === 'rest') notice *= 0.8;
      if (d > flee * 0.6 && d < notice && this.hidden(p, one.x, one.z)) { notice *= 0.6; flee *= 0.6; }                     // heard, not seen
      if (d < flee) { bolt = p; continue; }
      if (d > notice) continue;
      if (p.how === 'still') { if (d < UNEASY) rise = Math.max(rise, 0.1 * (1 - 0.6 * f.trust)); continue; }
      const w = this.pace.get(p.id), to = w && w.v > 0.1 ? (w.vx * (one.x - p.x) + w.vz * (one.z - p.z)) / (w.v * d) : 0.6;       // straight at them, or only by
      rise = Math.max(rise, RISES[p.how] * ((notice - d) / (notice - flee)) ** 0.8 * (0.35 + 0.65 * clamp(to, 0, 1)));
    }
    f.who = who; f.near = nearest;
    f.trust = clamp(f.trust + (quiet ? dt / TRUST : -dt / FORGET), 0, 1);
    f.worry = clamp(f.worry + (rise > 0 ? rise : -(quiet ? SETTLES : FALLS)) * dt, 0, 1);
    if (bolt) f.worry = 1;
    if (f.worry >= 1 && who) { this.scatter(f, bolt ?? who); return; }
    if (f.worry > LEAVES && who && nearest < NEAR[who.how][0] * 1.2) {              // off together, but not in a hurry
      const m = far(f.at, who) || 1, v = 0.7 * dt, x = f.at.x + ((f.at.x - who.x) / m) * v, z = f.at.z + ((f.at.z - who.z) / m) * v;
      if (this.sea(x, z, 3) && m < nearest + 25) { f.at.x = x; f.at.z = z; f.yaw = Math.atan2(who.x - f.at.x, who.z - f.at.z); }      // (heads away from them, faces toward them)
    }
  }

  /** All of them under, and away. */
  scatter(f, from) {
    if (f.birds.every((d) => this.going(d))) return;
    f.from = { x: from.x, z: from.z }; f.wary = Math.max(f.wary, this.any(60, 140));
    this.turn(f, 'move');
    for (const d of f.birds) if (!this.going(d)) this.flee(f, d, f.from); else if (d.mood === 'under' && !(d.dash > 0)) { d.dash = 10; d.air = Math.max(d.air, 14); d.from = f.from; d.to = this.somewhere(f, d, f.from) ?? d.to; }
  }
  /** Is it off already, or down where they can't get at it? (A mother paddles, and has no other way to be going.) */
  going(d) { return d.fled || d.dash > 0 || d.mood === 'under' || (d.mood === 'clip' && d.clipOf === 'dive') || (d.pup && d.mood === 'paddle'); }
  flee(f, d, from) { d.fled = true; d.from = { x: from.x, z: from.z }; d.wait = clamp((far(d, from) - 5) * 0.02, 0, 0.9) + this.any(0, 0.6); }

  /** Something loud at (x, z), heard this far, m. */
  startle(x, z, reach) {
    for (const f of this.flocks.values()) {
      const m = Math.min(...f.birds.map((d) => Math.hypot(d.x - x, d.z - z)));
      if (m > reach) continue;
      if (m < reach * 0.4) { f.worry = 1; this.scatter(f, { x, z }); } else f.worry = Math.max(f.worry, 0.4);
    }
  }

  // ------------------------------------------------------------ one of them
  live(d, f, dt) {
    d.since += dt; d.age += dt;
    const under = d.act === ACT.under || (d.act === ACT.dive && d.since > 0.6), washes = d.act === ACT.groom || d.act === ACT.scrub;
    d.fish = clamp(d.fish + (under ? dt / 0.8 : d.act === ACT.roll || d.act === ACT.cruise ? dt / 6 : -dt / (washes ? 45 : 150)), 0, 1);
    if (d.fled && (d.wait -= dt) <= 0 && d.mood !== 'clip' && d.mood !== 'under') { this.escape(f, d); if (d.mood === 'clip') d.fled = false; }
    switch (d.mood) {
      case 'stay': this.staying(f, d, dt); break;
      case 'paddle': this.paddling(f, d, dt); break;
      case 'swim': this.swimming(f, d, dt); break;
      case 'clip': this.playing(f, d, dt); break;
      case 'under': this.under(f, d, dt); break;
      case 'stand': this.standing(f, d, dt); break;
    }
    if (d.mood === 'stay' || d.mood === 'paddle') this.room(f, d, dt);
  }

  /** Not on top of one another, nor against a boat. */
  room(f, d, dt) {
    const off = (o, r, v) => {
      const m = far(o, d);
      if (m >= r || m < 1e-3) return;
      const x = d.x + ((d.x - o.x) / m) * Math.min(r - m, v * dt), z = d.z + ((d.z - o.z) / m) * Math.min(r - m, v * dt);
      if (this.sea(x, z, 1)) { d.x = x; d.z = z; }
    };
    for (const o of f.birds) if (o !== d && BACK.has(o.act)) off(o, ROOM, 0.2);
    for (const b of this.blocks()) off(b, b.r + 1.3, 0.8);
    for (const p of this.now) if (p.mode === 'canoe' || p.mode === 'bow' || p.mode === 'boat') off(p, 2.2, 0.8);
  }

  // ---- on its back
  set(d, act, a, b = a) { this.start(d, act); d.left = this.any(a, b); }
  rounds(d, act, a, b = a) { const T = ROUND[act]; if (d.act === ACT[act]) d.since %= T; this.start(d, act); d.left = T * Math.round(this.any(a, b)) - d.since; }     // (right through, each time)

  /** What next, lying there? */
  lie(f, d) {
    d.mood = 'stay'; d.v = 0; d.y = 0; d.pitch = 0;
    const r = this.rand(), s = this.slot(f, d.n), m = far(d, s), worried = f.worry > LOOK || afraid(f), ate = d.act === ACT.eat;
    if (!d.pup && ate && !worried && this.rand() < 0.5) { d.bank = 0; this.rounds(d, 'roll', 1, 2); return; }                       // the scraps off its chest
    if (!d.pup) d.bank = 0;
    const gathers = f.phase !== 'feed' || f.worry > LEAVES;
    if (gathers && m > (f.worry > LEAVES || afraid(f) ? 1.6 : 3)) {                                // to its place among the others
      if (d.pup || (m < 14 && f.phase !== 'move') || f.worry > LEAVES) this.paddle(f, d, s); else this.overTo(f, d, toward(d, s), () => this.swim(d, s, () => this.settle(f, d), f.wary > 0));
      return;
    }
    if (worried) { this.set(d, d.pup ? 'cradle' : 'drift', 2, 5); return; }
    if (d.pup) { if (r < (f.phase === 'rest' ? 0.12 : 0.45)) this.set(d, 'fuss', 12, 30); else if (f.phase === 'feed' && r < 0.6) this.paddle(f, d, this.somewhere(f, d, null, 12) ?? s); else this.set(d, 'cradle', 25, 70); return; }
    const n = this.nosy(d);
    if (n && f.phase !== 'rest' && r < 0.3 && this.t - (f.stood ?? -1e9) > 8) { f.stood = this.t; this.stand(f, d, n); return; }
    if (f.phase === 'feed') {
      if (this.rand() < 0.8) { this.feed(f, d); return; }
      if (r < 0.5) this.set(d, 'groom', 8, 16); else this.set(d, 'drift', 4, 9);
      return;
    }
    if (f.phase === 'rest' && d.fish < 0.55) { if (r < 0.52) this.set(d, 'rest', 40, 130); else if (r < 0.88) this.set(d, 'doze', 40, 110); else this.set(d, 'drift', 5, 14); return; }
    if (r < 0.42) this.set(d, 'groom', 8, 24); else if (r < 0.76) this.set(d, 'scrub', 7, 21); else if (r < 0.88) this.rounds(d, 'roll', 1, 3); else this.set(d, 'drift', 4, 10);
  }

  staying(f, d, dt) {
    d.left -= dt; d.y = 0; d.v = 0;
    const face = turnTo(f.yaw + (d.nerve - 0.5) * 1.1 - d.yaw);
    if (f.phase !== 'feed' && far(d, this.slot(f, d.n)) < 4) d.yaw = turnTo(d.yaw + clamp(face * 0.2, -0.12, 0.12) * dt);                      // they come to lie much the same way
    if (this.frightened(f, d)) return;
    if (f.worry > LOOK || afraid(f)) {
      const s = this.slot(f, d.n), goes = (f.worry > LEAVES || afraid(f)) && far(d, s) > 1.6, calm = d.act === ACT.drift || d.act === ACT.cradle;
      if (goes && (calm || d.act === ACT.fuss || d.since > 1)) { this.paddle(f, d, s); return; }
      if (!calm && d.act !== ACT.eat && d.act !== ACT.crack && (d.wait -= dt) <= 0) { this.set(d, d.pup ? 'cradle' : 'drift', 3, 6); return; }                    // it wakes, and looks
    } else if (!d.fled) d.wait = 0.2 + 2.2 * d.nerve;
    if (d.left > 0) return;
    if (d.act === ACT.crack) { this.set(d, 'eat', 8, 18); return; }                // it's open
    this.lie(f, d);
  }

  /** On its back to p, head first, looking where it came from. */
  paddle(f, d, p) { d.mood = 'paddle'; d.to = { x: p.x, z: p.z }; d.age = 0; this.start(d, d.pup ? 'ferry' : 'backstroke'); }
  paddling(f, d, dt) {
    if (this.frightened(f, d)) return;
    const off = f.worry > LEAVES, s = this.slot(f, d.n);
    if (off) d.to = s;
    const m = far(d, d.to), way = turnTo(toward(d, d.to) - d.yaw), v = d.pup ? (off ? CARRIES_OFF : CARRIES) : off ? BACKS_OFF : BACKS;
    this.glide(d, way, v * clamp(Math.cos(way) * 1.2, 0.12, 1) * clamp(m / 0.8, 0.3, 1), 0.9, dt, 1.2);
    if (m < 0.5 || d.age > 150) this.lie(f, d);
  }

  // ---- over onto its front, and back again
  /** Over, turning to face that way, and then. */
  overTo(f, d, yaw, then) { if (!d.pup) d.bank = 0; this.start(d, 'over'); d.mood = 'clip'; d.clipOf = 'over'; d.aim = yaw; d.then = then; d.v = 0; }
  settle(f, d) { this.start(d, 'settle'); d.mood = 'clip'; d.clipOf = 'settle'; d.aim = null; d.then = () => this.lie(f, d); }

  /** In one of the movements gone through once. */
  playing(f, d, dt) {
    const n = d.clipOf, u = d.since / LONG[n];
    if (n === 'over' || n === 'settle') {
      const off = d.aim === null ? 0 : turnTo(d.aim - d.yaw);
      d.v = n === 'over' ? GAITS.cruise * smooth(0.5, 1, u) : d.v * Math.exp(-dt * 3);
      this.glide(d, off, d.v, 1.9 * smooth(0.1, 0.5, u), dt, 0.8);
    } else {
      const k = smooth(0.08, 0.95, u), a = d.foot, b = d.onto;
      d.x = a.x + (b.x - a.x) * k; d.y = a.y + (b.y - a.y) * k; d.z = a.z + (b.z - a.z) * k;
    }
    if (u >= 1) { d.aim = null; d.then(); }
  }
  /** One that carries it on and up by so much. */
  carried(d, name, y, then) {
    const e = ENDS[name].on * d.size;
    this.start(d, name); d.mood = 'clip'; d.clipOf = name; d.aim = null; d.then = then;
    d.foot = { x: d.x, y: d.y, z: d.z }; d.onto = { x: d.x - Math.sin(d.yaw) * e, y, z: d.z - Math.cos(d.yaw) * e };
  }

  /** Along the surface to p, and then. */
  swim(d, p, then, hurry = false) { d.mood = 'swim'; d.to = p; d.then = then; d.hurry = hurry; d.age = 0; this.start(d, 'cruise'); }
  swimming(f, d, dt) {
    if (this.frightened(f, d)) return;
    const m = far(d, d.to), off = turnTo(toward(d, d.to) - d.yaw);
    this.glide(d, off, (d.hurry ? HURRY : CALM) * clamp(Math.cos(off), 0.25, 1) * clamp(m / 0.8, 0.35, 1), 1.5, dt, 1);
    d.y *= Math.exp(-dt * 5);
    if (m < 0.6 || d.age > 240) d.then();
  }

  /** Up in the water to its chest, to have a look at p. */
  stand(f, d, p) {
    const look = () => { d.mood = 'stand'; d.v = 0; d.watch = p.id; this.rounds(d, 'rear', 1, 2); };
    this.overTo(f, d, toward(d, p), look);
  }
  standing(f, d, dt) {
    if (this.frightened(f, d)) return;
    const n = this.now.find((p) => p.id === d.watch) ?? this.nosy(d);
    if (n) d.yaw = turnTo(d.yaw + clamp(turnTo(toward(d, n) - d.yaw) * 2, -0.9, 0.9) * dt);
    if ((d.left -= dt) < 0) this.settle(f, d);
  }
  nosy(d) { let n = null, m = NOSY; for (const p of this.now ?? []) if (p.how === 'still') { const e = far(p, d); if (e < m && e > 5) { m = e; n = p; } } return n; }

  // ---- under water
  /** Off to feed: a little way over, and down. */
  feed(f, d) {
    const p = this.somewhere(f, d) ?? this.slot(f, d.n), m = far(p, d), way = toward(d, p), r = Math.min(m, this.any(3, 9)), by = { x: d.x - Math.sin(way) * r, z: d.z - Math.cos(way) * r };
    this.overTo(f, d, way, () => this.swim(d, by, () => { if (!this.sink(f, d, this.any(22, 50), p)) this.swim(d, p, () => { if (!this.sink(f, d, this.any(22, 50))) this.settle(f, d); }); }));
  }
  /** Under with it, if it's deep enough: true if so. From its front only. */
  sink(f, d, air, to = null) {
    const e = ENDS.dive.on * d.size;
    if (!this.sea(d.x, d.z) || !this.sea(d.x - Math.sin(d.yaw) * e, d.z - Math.cos(d.yaw) * e)) return false;
    d.air = air; d.to = to;
    d.pitch = (-ENDS.dive.down * Math.PI) / 180;
    this.carried(d, 'dive', ENDS.dive.up * d.size, () => {
      this.start(d, 'under'); d.mood = 'under'; d.age = 0; d.v = UNDER;
      d.to ??= this.somewhere(f, d, d.dash > 0 ? d.from : null) ?? f.spot;
    });
    return true;
  }
  under(f, d, dt) {
    const deep = Math.max(this.deep(d.x, d.z, 0), 0), m = far(d, d.to), off = turnTo(toward(d, d.to) - d.yaw), meets = STARTS.up.up * d.size;
    d.air -= dt; d.dash = Math.max(d.dash - dt, 0);
    const near = this.now.some((p) => far(p, d) < DUCKS[p.how] + 4), up = d.air < 0 && !(near && d.air > -25) && this.sea(d.x - Math.sin(d.yaw) * 1.2, d.z - Math.cos(d.yaw) * 1.2, 1.6);
    const ahead = this.deep(d.x - Math.sin(d.yaw) * 2, d.z - Math.cos(d.yaw) * 2, 0), least = ahead < 0 ? deep : Math.min(deep, ahead), want = -clamp(least - 0.55, 1.1, d.dash > 0 ? 3.5 : 9);
    // it points where it goes: down to the bottom, along it, and steeply up
    const rises = up && d.y > meets - 1.7 ? RISING : up ? RISING * 0.8 : clamp((want - d.y) * 0.7, -1.15, 0.9);
    d.pitch += clamp((rises - d.pitch) * 4, -1.7, 1.7) * dt;
    const s = (d.dash > 0 ? DASH : UNDER) * (up ? 0.85 : 1), x = d.x, z = d.z;
    this.glide(d, off, s * Math.max(Math.cos(d.pitch), 0.2) * clamp(Math.cos(off), 0.4, 1), 1.5, dt, 1.2);
    let floor = -Math.max(this.deep(d.x, d.z, 0) - 0.3, 0.6);
    if (floor > d.y + 1.6 * dt) { d.x = x; d.z = z; d.y += 1.6 * dt; floor = -1e9; }          // a wall of rock: up along it
    d.y = clamp(d.y + s * Math.sin(d.pitch) * dt, floor, meets);
    if (m < 1.8 || d.age > 26) { d.age = 0; d.to = this.somewhere(f, d, d.dash > 0 ? d.from : null) ?? f.spot; }
    if (!up || d.y < meets - 0.02 || d.pitch < RISING - 0.05) return;
    // up it comes, onto its back, with something to eat or without
    d.dash = 0; d.pitch = RISING; d.v = 0; d.from = null; d.x = x; d.z = z; d.y = meets;
    const found = !d.pup && f.phase === 'feed' && f.worry < LEAVES && this.rand() < 0.8;
    if (!d.pup) d.bank = found ? (this.rand() < 0.6 ? HAS.urchin : HAS.clam) : 0;
    this.carried(d, 'up', 0, () => {
      d.mood = 'stay'; d.y = 0; d.v = 0; d.pitch = 0;
      if (d.bank === HAS.urchin) this.rounds(d, 'eat', 2, 4); else if (d.bank === HAS.clam) this.rounds(d, 'crack', 1, 4); else this.set(d, d.pup ? 'cradle' : 'drift', 2, 6);
    });
  }

  // ---- and away
  /** Somebody much too near, whatever the rest make of them? */
  frightened(f, d) {
    if (d.fled) return false;
    for (const p of this.now) if (far(p, d) < DUCKS[p.how]) { f.worry = Math.max(f.worry, 0.6); f.wary = Math.max(f.wary, 25); f.from = { x: p.x, z: p.z }; this.flee(f, d, p); d.wait = this.any(0, 0.3); return true; }
    return false;
  }
  escape(f, d) {
    const from = d.from ?? f.from ?? d, away = Math.atan2(from.x - d.x, from.z - d.z), n = this.now.reduce((a, p) => Math.min(a, far(p, d) / DUCKS[p.how]), 9);
    if (d.pup && n > 1.6) { d.fled = false; this.paddle(f, d, this.slot(f, d.n)); return; }          // with a pup, only if she must
    const go = () => { d.fled = false; d.dash = this.any(8, 14); const to = this.somewhere(f, d, from); if (!this.sink(f, d, d.pup ? this.any(14, 22) : this.any(20, 38), to)) this.swim(d, to ?? f.spot, () => this.settle(f, d), true); };
    if (d.mood === 'swim' || d.mood === 'stand') go(); else this.overTo(f, d, away, go);
  }

  /** Somewhere to swim to: near somebody worth a look, if they keep still; away from `from`. */
  somewhere(f, d, from = null, most = 42) {
    const base = from ? d : f.at, n = !from && f.wary <= 0 ? (this.now ?? []).find((p) => p.how === 'still' && far(p, base) < NOSY + 15 && far(p, base) > 8) : null;
    let best = null;
    for (let k = 0; k < 14; k++) {
      const c = n && k < 5 ? n : base, a = this.any(0, TAU), r = from ? this.any(30, 62) : n && k < 5 ? this.any(12, 26) - 4 * f.trust : this.any(5, most), p = { x: c.x + Math.cos(a) * r, z: c.z + Math.sin(a) * r };
      if (!this.sea(p.x, p.z, k < 10 ? 3 : LEAST, 32)) continue;
      if ((this.now ?? []).some((q) => far(q, p) < DUCKS[q.how] + 5)) continue;
      let good = this.rand() + (from ? Math.min(far(p, from), 110) / 25 : -Math.abs(far(p, d) - 16) / 20 + (n ? 0.4 - far(p, n) / 70 : 0));
      if (f.birds.some((q) => q !== d && q.to && far(q.to, p) < 4)) good -= 0.8;
      if ((!best || good > best.good) && this.open(d, p, 0, 1.2)) best = { good, p };
    }
    return best?.p ?? null;
  }
}
