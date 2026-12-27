// The river otters. A family of one to four has a reach of quiet shore to itself, on a lake, a slow river or a sheltered bay, with a handful of places along it where they
// come out of the water; and it isn't there every day: they have other shores.
//
// They do things together, and the family's mood goes round: fishing, all of them diving and coming up again off one of their places, now and then one of them
// coming ashore to eat what it caught; then ashore for a while, to shake, groom, roll in the grass and chase about; in the middle of the day and for most of the night asleep, curled up
// by the water; and then on to the next place along the shore, swimming in a line.
//
// They mind people, but the water is always near, and they know it. What the family makes of you is one number, its worry (0..1), as with the seals. Ashore, heads come
// up first; then they go, one plunge after another. In the water they're bolder: they come up a little way off, rise to have a look at you, and huff. For somebody who keeps
// still they'll come ashore again, not far away.
//
// The host moves them and tells the rest, and their homes come from the seed, as with the birds (flight.js). y: the ground under one; afloat, the water's surface; under water, its
// own middle. pitch: how it's tipped, swimming. fish: how wet it is, 0..1. Three movements carry one along by themselves (ENDS).
import { Flyers, TAU, clamp, smooth, turnTo } from './flight.js';
import { seems } from './canoe.js';
import { ROCK_CELL, TREE_CELL, rockAt, treeAt, trunk } from '../world/trees.js';
import { WOOD_CELL, woodAt } from '../world/wood.js';

export const ACTS = ['stand', 'alert', 'sit', 'rest', 'groom', 'roll', 'eat', 'shake', 'walk', 'lope', 'run', 'slide', 'enter', 'paddle', 'float', 'dive', 'swim', 'out'];
export const ACT = Object.fromEntries(ACTS.map((n, i) => [n, i]));
/** m/s at which each goes by at its own pace; and s that the movements last that are gone through once (assets/models/otter.json). */
export const GAITS = { walk: 0.55, lope: 1.9, run: 4.2, slide: 3, paddle: 0.8, swim: 1.4 };
export const LONG = { shake: 1.5, enter: 1.1, dive: 1.3, out: 1.5 };
/** How far on and up those that carry it along do so (m, for one of size 1), and how steeply down it points at the end (degrees). */
export const ENDS = { enter: { on: 1.2097, up: -0.6504, down: 50 }, dive: { on: 1.0948, up: -0.8246, down: 62 }, out: { on: 0.74, up: 0.1, down: 0 } };
/** ... and how much of the way it has gone, t s in. */
export const gone = (name, t) => smooth(0.08, 0.95, t / LONG[name]);
const IDLE = ['stand', 'alert', 'sit', 'rest', 'groom', 'roll', 'eat', 'shake'];
export const LAND = new Set([...IDLE, 'walk', 'lope', 'run', 'slide'].map((n) => ACT[n]));
export const OTTER = { ACTS, ACT, KINDS: ['adult'], STANDS: new Set(IDLE.map((n) => ACT[n])), CELL: 900, KEEPS: 0.9, TODAY: 0.6, WAKE: 340, SLEEP: 430, TELL: 300 };

const PLACES = 5, ROAM = 190, APART = 38;       // how many places of its own a family has at most; m from the first to the others; and between them
const FLOW = 0.4;                       // m/s: they don't live where the river runs faster
const WADES = 0.24;                     // m deep: here it's afloat
// how near someone may come to them ashore: [they're noticed, they're fled from], m
const NEAR = { still: [9, 2.6], walk: [34, 11], run: [52, 20], engine: [62, 27], swim: [24, 7] };
const RISES = { still: 0, walk: 0.2, run: 0.4, engine: 0.4, swim: 0.16 };              // how fast worry grows, a second, close by
const FALLS = 0.05, SETTLES = 0.10, UNEASY = 4.5, TRUST = 60, FORGET = 240;               // (as with the seals)
export const LOOK = 0.2;                // worry at which heads come up
const DUCKS = { still: 4, walk: 8, run: 13, engine: 22, swim: 7 };                      // m: afloat, they dive from whoever is this near
const NOSY = 55;                        // m: ... and have a look at whoever is within this
const CALM = 0.95, HURRY = 1.5, UNDER = 1.4, DASH = 2.7;      // m/s: at the surface, and under it
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const toward = (a, b) => Math.atan2(a.x - b.x, a.z - b.z);      // the yaw that faces b from a

export class Otters extends Flyers {
  /** blocks(): [{ x, z, r }], fires, tents and vehicles; others(): [{ x, z }], what else they fear; day(): days gone by. The rest as for the birds. */
  constructor(game) { super(OTTER, game); this.blocks = game.blocks ?? (() => []); this.others = game.others ?? (() => []); this.day = game.day ?? (() => 0); }

  // ------------------------------------------------------------ the water
  /** The water at (x, z): { y: how high it stands, deep, flow }, or null on dry land. */
  wet(x, z) {
    const s = this.island.sample(x, z), w = s.water;
    if (w.depth > 0) return { y: s.h + w.depth, deep: w.depth, flow: Math.hypot(w.fx, w.fz) };
    return s.h < 0 ? { y: 0, deep: -s.h, flow: 0 } : null;
  }
  /** How deep it is there, if it's quiet water, about as high as y; or -1. */
  deep(x, z, y) { const w = this.wet(x, z); return w && w.flow < FLOW && Math.abs(w.y - y) < 0.35 ? w.deep : -1; }
  /** Is it deep enough all the way from a to b? */
  open(a, b, y, least = 0.6) {
    const n = Math.ceil(far(a, b) / 3);
    for (let k = 1; k <= n; k++) if (this.deep(a.x + ((b.x - a.x) * k) / n, a.z + ((b.z - a.z) * k) / n, y) < least) return false;
    return true;
  }

  // ------------------------------------------------------------ where they live
  * seek(i, j) {
    const { hash } = this.island, C = this.K.CELL, N = 24, G = C / N, x0 = i * C, z0 = j * C;
    if (hash(i, j, 1900) > this.K.KEEPS) return null;
    const W = [];
    for (let a = 0; a <= N; a++) { for (let b = 0; b <= N; b++) W.push(!!this.wet(x0 + a * G, z0 + b * G)); yield; }
    const found = [];
    for (let a = 0; a <= N; a++) for (let b = 0; b <= N; b++) for (const [c, d] of [[a + 1, b], [a, b + 1]]) {
      if (c > N || d > N || W[a * (N + 1) + b] === W[c * (N + 1) + d]) continue;
      let p = [x0 + a * G, z0 + b * G], q = [x0 + c * G, z0 + d * G];
      if (!W[a * (N + 1) + b]) [p, q] = [q, p];
      for (let k = 0; k < 11; k++) { const m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; if (this.wet(...m)) p = m; else q = m; }
      const land = this.landing(...p);
      yield;
      if (land) { land.good = land.shelter + (land.steep ? 0.35 : 0) - 0.5 * land.woods + 0.5 * hash(i * 97 + found.length, j, 1901); found.push(land); }
    }
    found.sort((p, q) => q.good - p.good);
    for (const at of found.slice(0, 6)) {
      const spots = [at];
      for (const p of found) {
        if (spots.length >= PLACES) break;
        if (Math.abs(p.level - at.level) > 0.3 || far(p, at) > ROAM || spots.some((q) => far(p, q) < APART)) continue;
        if (spots.some((q) => this.open(q.off, p.off, at.level, 0.5))) spots.push(p);
        yield;
      }
      if (spots.length < 2) continue;
      for (let k = 0; k < spots.length; k++) if (!spots[k].steep) { const bank = yield* this.bankBy(spots[k]); if (bank) spots[k] = bank; }
      const r = hash(i, j, 1902), many = r < 0.24 ? 1 : r < 0.46 ? 2 : r < 0.8 ? 3 : 4;                       // on its own, a pair, or a mother with last spring's young
      return { key: `${i},${j}`, x: at.x, z: at.z, spots, birds: Array.from({ length: many }, (_, k) => ({ kind: 'adult', size: Math.round((many > 2 && k ? 0.86 + 0.08 * hash(i, j, 1903 + k) : 0.94 + 0.12 * hash(i, j, 1903 + k)) * 100) / 100 })) };
    }
    return null;
  }

  /** A place to come ashore at the water's edge by (x, z), or null: { x, z, y } on dry land, the way out over the water, `rim` at the edge, `off` deep water before it; steep: can it be plunged from, and climbed out at? */
  landing(x, z) {
    const w = this.wet(x, z), H = (a, b) => this.island.height(a, b);
    if (!w || w.flow > FLOW) return null;
    let gx = H(x - 1, z) - H(x + 1, z), gz = H(x, z - 1) - H(x, z + 1);
    const g = Math.hypot(gx, gz);
    if (g < 0.03) return null;
    gx /= g; gz /= g;
    const level = w.y, on = (m) => ({ x: x - gx * m, z: z - gz * m }), up = [0, 1, 2, 3, 4, 5, 6].map((m) => { const q = on(m); return H(q.x, q.z) - level; });
    if (up.some((h, m) => m && (h < 0.02 || h > 1.1 * m))) return null;
    let m = 3;                                                                 // where they lie about: the flattest of it, not far up
    for (const k of [4, 5]) if (Math.abs(up[k + 1] - up[k - 1]) < Math.abs(up[m + 1] - up[m - 1]) - 0.15) m = k;
    const p = on(m), y = level + up[m];
    if (up[m] < 0.15 || up[m] > 2.6) return null;
    for (let k = 0; k < 8; k++) { const h = H(p.x + Math.cos(k * 0.785) * 1.6, p.z + Math.sin(k * 0.785) * 1.6); if (h < level || Math.abs(h - y) > 1.1) return null; }
    let off = null;
    for (let m = 2; m <= 20 && !off; m += 1.5) { const q = on(-m), d = this.deep(q.x, q.z, level); if (d < 0.1) return null; if (d > 1.7 && m > 6) off = q; }
    if (!off) return null;
    for (let a = 0; a < 6; a++) if (this.deep(off.x + Math.cos(a * 1.047) * 5, off.z + Math.sin(a * 1.047) * 5, level) < 0.4) return null;
    if (this.crowded(p, 3.2) || this.crowded(on(0), 2)) return null;
    const s = this.island.sample(p.x, p.z);
    let shelter = 1;
    if (level === 0) { let n = 0; for (let a = 0; a < 12; a++) if ([70, 150, 260].some((r) => H(off.x + Math.cos(a * 0.5236) * r, off.z + Math.sin(a * 0.5236) * r) > 0)) n++; if (n < 5) return null; shelter = n / 12; }
    let steep = null;                                                          // a bank right by deep water
    for (let m = 0.1; m < 1.2 && !steep; m += 0.15) { const q = on(m), h = H(q.x, q.z) - level, a = on(m - 1.2), b = on(m - 0.75); if (h > 0.03 && h < 0.3 && this.deep(a.x, a.z, level) > 0.85 && this.deep(b.x, b.z, level) > 0.4) steep = q; }
    return { x: p.x, z: p.z, y, level, out: [gx, gz], rim: on(0), off, steep, shelter, woods: s.forest };
  }
  /** A bank to plunge from, a little way along the shore from one of their places, or null. */
  * bankBy(s) {
    for (let k = 2; k < 20; k++) {
      const m = (k % 2 ? -1 : 1) * Math.floor(k / 2) * 2.8, on = (u) => [s.rim.x - s.out[1] * m + s.out[0] * u, s.rim.z + s.out[0] * m + s.out[1] * u];
      if (!this.wet(...on(7)) || this.wet(...on(-7))) continue;
      let a = 7, b = -7;                                                        // to the water's edge there
      for (let n = 0; n < 9; n++) { const c = (a + b) / 2; if (this.wet(...on(c))) a = c; else b = c; }
      const p = this.landing(...on(a));
      yield;
      if (p?.steep && Math.abs(p.level - s.level) < 0.3 && this.open(p.off, s.off, s.level, 0.5)) return p;
    }
    return null;
  }
  /** Is there a trunk or a boulder within r m? */
  crowded(p, r) {
    for (const [C, at, wide] of [[TREE_CELL, treeAt, trunk], [ROCK_CELL, rockAt, (b) => 1.6 * b.scale]]) {
      const a = Math.floor(p.x / C), b = Math.floor(p.z / C);
      for (let i = a - 1; i <= a + 1; i++) for (let j = b - 1; j <= b + 1; j++) { const t = at(this.island, i, j); if (t && far(t, p) < r + wide(t)) return true; }
    }
    return false;
  }

  /** Are they there today? */
  here(home) { const [i, j] = home.key.split(',').map(Number); return this.island.hash(i * 131 + this.day(), j, 1910) < this.K.TODAY; }
  homesNear(x, z, r) { return super.homesNear(x, z, r).filter((h) => this.here(h.home)); }
  passed() { super.passed(); for (const h of this.homes.values()) if (h) h.none = false; }

  // ------------------------------------------------------------ coming to be
  wake(home) {
    if (!this.here(home)) { home.none = true; return; }
    if (home.none && this.off(home.x, home.z) < 200) return;                     // a new day, and they're there now: but not all at once before someone's eyes
    home.none = false;
    const f = { home, birds: [], at: this.place(home) ?? home.spots[0], phase: 'fish', left: 0, worry: 0, trust: 0, wary: 0, from: null, who: null };
    this.flocks.set(home.key, f);
    this.turn(f, this.sleepy() ? 'sleep' : this.rand() < 0.5 ? 'fish' : 'shore'); f.left *= 0.3 + 0.7 * this.rand();
    const ashore = f.phase !== 'fish' && this.off(f.at.x, f.at.z) > 24;
    home.birds.forEach((b, n) => {
      const d = { id: `${home.key}:${n}`, ...b, n, x: 0, y: 0, z: 0, yaw: this.any(0, TAU), pitch: 0, bank: 0, fish: 0, act: ACT.stand, since: 0, v: 0, mood: 'stay', left: 0, to: null, then: null, spot: f.at, air: 0, dash: 0, catch: false, nerve: 0.6 + 0.38 * this.rand(), wait: 0, age: 0 };
      f.birds.push(d);
      if (ashore) { const p = this.own(f, d); d.x = p.x; d.z = p.z; d.y = this.island.height(d.x, d.z); this.idle(f, d); d.left *= this.rand(); return; }
      const p = this.somewhere(f, d) ?? f.at.off;
      d.x = p.x; d.z = p.z; d.y = f.at.level; d.fish = 1; this.look(d, this.any(1, 7));
    });
  }
  /** One of their places with nobody by, and nothing of anybody's: the one that's best, away from `from`. */
  place(home, not = null, from = null) {
    let best = null;
    for (const p of home.spots) {
      if (p === not || this.blocks().some((b) => Math.hypot(b.x - p.x, b.z - p.z) < b.r + 9)) continue;
      let w = this.rand();
      for (const q of this.now ?? []) { const m = far(q, p); if (m < (q.how === 'still' ? 11 : 45)) w -= 3; else if (q.how === 'still' && !from) w += 0.5 * clamp(1.6 - m / 40, 0, 1); }
      if (from) w += Math.min(far(p, from), 120) / 50;
      if (not) w -= far(p, not) / 220;
      if (!best || w > best.w) best = { w, p };
    }
    return best?.p ?? null;
  }
  /** Is it a time to sleep? They're about most toward dawn and dusk, but on and off all day. */
  sleepy() { const h = this.hour(); return this.rough() || this.rand() < (h > 21 || h < 4 ? 0.7 : h > 10.5 && h < 15 ? 0.4 : 0.08); }

  // ------------------------------------------------------------ the family
  turn(f, phase) { f.phase = phase; f.left = phase === 'fish' ? this.any(90, 220) : phase === 'shore' ? this.any(70, 170) : phase === 'sleep' ? this.any(180, 420) : 60; }

  step(dt, drawn) {
    if (dt > 0) this.now = this.people().filter((p) => p.mode !== 'fly' && p.mode !== 'cave').map((p) => ({ ...p, how: this.manner(p) })).filter((p) => p.how);
    super.step(dt, drawn);
    if (dt <= 0) return;
    for (const f of this.flocks.values()) {
      f.wary = Math.max(f.wary - dt, 0);
      this.sense(f, dt);
      if ((f.left -= dt) > 0) continue;
      const was = f.phase;
      if (f.wary > 0) { this.turn(f, 'fish'); f.left = f.wary + 5; } else if (was === 'move') this.turn(f, this.sleepy() ? 'sleep' : this.rand() < 0.55 ? 'shore' : 'fish');
      else if (was === 'sleep') this.turn(f, this.bad ? 'sleep' : this.rand() < 0.5 ? 'shore' : 'fish');
      else if (was === 'shore') { if (this.rand() < 0.45) this.moveOn(f); else this.turn(f, this.sleepy() ? 'sleep' : 'fish'); }
      else if (this.rand() < 0.4) this.moveOn(f); else this.turn(f, this.sleepy() ? 'sleep' : 'shore');
      if (f.phase !== was) for (const d of f.birds) if (d.mood === 'stay' && d.act !== ACT.eat) d.left = Math.min(d.left, this.any(0.5, 6));
    }
  }
  /** On to another of their places. */
  moveOn(f) { const to = this.place(f.home, f.at); if (to) { f.at = to; this.turn(f, 'move'); } else this.turn(f, 'fish'); }

  // ------------------------------------------------------------ what they make of you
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
  ashore(d) { return LAND.has(d.act) || d.act === ACT.out; }

  sense(f, dt) {
    const land = f.birds.filter((d) => this.ashore(d) && !d.fled), at = land.length ? land : [f.at];
    let rise = 0, bolt = null, quiet = false, nearest = 1e9, who = null;
    for (const p of [...this.now, ...this.others().map((o) => ({ ...o, how: 'run', y: this.island.height(o.x, o.z) + 2 }))]) {
      let d = 1e9, one = null;
      for (const o of at) { const m = far(o, p); if (m < d) { d = m; one = o; } }
      if (d < nearest) { nearest = d; who = p; }
      if (p.how === 'still' && d > UNEASY && d < 70) quiet = true;
      if (d > 90) continue;
      let [notice, flee] = NEAR[p.how];
      if (p.how === 'walk' || p.how === 'swim') { notice *= 1 - 0.3 * f.trust; flee *= (0.6 + 0.4 * clamp(f.worry / 0.5, 0, 1)) * (1 - 0.3 * f.trust); }
      if (f.phase === 'sleep') notice *= 0.7;
      if (d > flee * 0.6 && d < notice && this.hidden(p, one.x, one.z)) { notice *= 0.6; flee *= 0.6; }                     // heard, not seen
      if (d < flee) { bolt = p; continue; }
      if (d > notice) continue;
      if (p.how === 'still') { if (d < UNEASY) rise = Math.max(rise, 0.14 * (1 - 0.6 * f.trust)); continue; }
      const w = this.pace.get(p.id), on = w && w.v > 0.1 ? (w.vx * (one.x - p.x) + w.vz * (one.z - p.z)) / (w.v * d) : 0.6;       // straight at them, or only by
      rise = Math.max(rise, RISES[p.how] * ((notice - d) / (notice - flee)) ** 0.8 * (0.4 + 0.6 * clamp(on, 0, 1)));
    }
    f.who = who; f.near = nearest;
    f.trust = clamp(f.trust + (quiet ? dt / TRUST : -dt / FORGET), 0, 1);
    f.worry = clamp(f.worry + (rise > 0 ? rise : -(quiet ? SETTLES : FALLS)) * dt, 0, 1);
    if (bolt) f.worry = 1;
    if (who) for (const d of land) if (f.worry >= 1 || f.worry > d.nerve) this.flee(f, d, bolt ?? who);
  }

  /** Something loud at (x, z), heard this far, m. */
  startle(x, z, reach) {
    for (const f of this.flocks.values()) for (const d of f.birds) {
      const m = Math.hypot(d.x - x, d.z - z);
      if (m > reach) continue;
      f.worry = Math.max(f.worry, m < reach * 0.5 ? 1 : 0.5);
      if (this.ashore(d)) { if (m < reach * 0.5) this.flee(f, d, { x, z }); } else if (m < reach * 0.6) this.duck(f, d, { x, z });
    }
  }

  /** One is off to the water. */
  flee(f, d, from) {
    if (d.fled || d.act === ACT.enter || d.act === ACT.out) return;
    d.fled = true; d.catch = false; d.from = { x: from.x, z: from.z };
    d.wait = clamp((far(d, from) - 5) * 0.03, 0, 0.7) + this.any(0, 0.5);        // the nearest first
    f.from = d.from; f.wary = Math.max(f.wary, this.any(45, 130));
    this.turn(f, 'fish'); f.left = f.wary;
    this.toWater(f, d);
  }

  // ------------------------------------------------------------ one of them
  start(d, act, since = 0) { if (typeof act === 'string') act = ACT[act]; if (d.act !== act || since) { d.act = act; d.since = since; } }

  live(d, f, dt) {
    d.since += dt; d.age += dt;
    d.fish = clamp(d.fish + (!this.ashore(d) || d.act === ACT.enter ? dt / 1.2 : -dt / (d.act === ACT.shake && d.since > 0.5 ? 2.2 : d.act === ACT.roll || d.act === ACT.groom ? 60 : 150)), 0, 1);
    switch (d.mood) {
      case 'stay': this.staying(f, d, dt); break;
      case 'go': this.going(f, d, dt); break;
      case 'clip': this.clip(f, d, dt); break;
      case 'surface': this.surfaced(f, d, dt); break;
      case 'look': this.looking(f, d, dt); break;
      case 'under': this.under(f, d, dt); break;
    }
    if (this.K.STANDS.has(d.act) || d.act === ACT.walk) for (const o of f.birds) if (o !== d && this.K.STANDS.has(o.act)) {      // not on top of one another
      const m = far(o, d), r = 0.85;
      if (m < r && m > 1e-3) { d.x += ((d.x - o.x) / m) * Math.min(r - m, 0.25 * dt); d.z += ((d.z - o.z) / m) * Math.min(r - m, 0.25 * dt); }
    }
    if (d.act !== ACT.swim) d.pitch *= Math.exp(-dt * 5);
  }

  // ---- ashore
  /** Its own bit of ground at their place. */
  own(f, d, wide = 1.1) {
    const s = d.spot, a = d.n * 2.1 + s.x, r = f.birds.length > 1 ? wide : 0.3;
    let p = null;
    for (let k = 0; k < 8; k++) {
      const b = a + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.35, m = r + 0.12 * k, q = { x: s.x + Math.cos(b) * m, z: s.z + Math.sin(b) * m };
      p ??= q;
      if (!this.strewn(q) && (!k || this.island.height(q.x, q.z) > s.level + 0.08)) return q;
    }
    return p;
  }
  /** Is there a log or driftwood lying just there? */
  strewn(p) {
    const a = Math.floor(p.x / WOOD_CELL), b = Math.floor(p.z / WOOD_CELL);
    for (let i = a - 1; i <= a + 1; i++) for (let j = b - 1; j <= b + 1; j++) { const w = woodAt(this.island, i, j); if (w?.kind && far(w, p) < 1.05) return true; }
    return false;
  }

  /** What next, at their place? */
  idle(f, d) {
    d.mood = 'stay'; d.v = 0;
    const again = d.act, set = (act, a, b) => { if (again === ACT[act] && act === 'shake') d.since = 0; this.start(d, act); d.left = this.any(a, b); };
    if (d.fish > 0.6) { set('shake', LONG.shake, LONG.shake); d.fish = Math.min(d.fish, 0.95); return; }
    if (d.catch) { d.catch = false; set('eat', 12, 24); return; }
    if (f.worry > LOOK) { set('alert', 3, 6); return; }
    const r = this.rand();
    if (f.phase === 'sleep') { if (d.age < 40 && r < 0.6) set('groom', 6, 12); else set('rest', 60, 160); return; }
    if (r < 0.24) set('groom', 6, 18);
    else if (r < 0.42) { const long = 7 * (1 + Math.floor(2 * this.rand())) - (again === ACT.roll ? d.since % 7 : 0); set('roll', long, long); }                    // (right through, each time)
    else if (r < 0.54) set('sit', 7, 7);
    else if (r < 0.74) set('stand', 4, 12);
    else if (r < 0.80) set('rest', 15, 40);
    else this.chase(f, d);
  }
  /** Off over the grass, after another of them or for no reason at all. */
  chase(f, d) {
    const o = f.birds.find((q) => q !== d && q.mood === 'stay' && this.ashore(q) && q.act !== ACT.eat && q.act !== ACT.rest && q.spot === d.spot), at = d.spot;
    for (let k = 0; k < 12; k++) {
      const a = this.any(0, TAU), r = this.any(1.4, 3), p = { x: at.x + Math.cos(a) * r, z: at.z + Math.sin(a) * r }, h = this.island.height(p.x, p.z);
      if (far(p, d) < 1.5 || h < at.level + 0.08 || Math.abs(h - at.y) > 1.2 || this.strewn(p)) continue;
      this.go(d, p, this.rand() < 0.75 ? 'lope' : 'walk', () => this.idle(f, d));
      if (o && this.rand() < 0.7) { const q = { x: p.x + this.any(-0.8, 0.8), z: p.z + this.any(-0.8, 0.8) }; if (this.island.height(q.x, q.z) > at.level + 0.08 && !this.strewn(q)) this.go(o, q, 'lope', () => this.idle(f, o)); }
      return;
    }
    d.left = this.any(3, 8); this.start(d, 'stand');
  }

  staying(f, d, dt) {
    d.y += clamp(this.island.height(d.x, d.z) - d.y, -3 * dt, 3 * dt); d.left -= dt; d.v = 0;
    if (f.worry > LOOK && !d.fled && d.act !== ACT.alert && d.act !== ACT.shake && d.act !== ACT.eat) {
      if ((d.wait -= dt) <= 0) { this.start(d, 'alert'); d.left = this.any(3, 6); }
      return;
    }
    if (d.act !== ACT.alert) d.wait = this.any(0.1, 1.3);
    if (d.left > 0) return;
    const at = f.phase !== 'fish' && f.phase !== 'move' && d.spot === f.at;
    if (at || d.catch || d.fish > 0.6 || f.worry > LOOK) this.idle(f, d); else this.toWater(f, d);
  }

  /** Over the ground to p, and then. */
  go(d, p, gait, then) { d.mood = 'go'; d.to = p; d.gait = gait; d.then = then; d.age = 0; }

  going(f, d, dt) {
    if (d.wait > 0 && d.fled) { d.wait -= dt; return; }
    const m = far(d, d.to), w = this.wet(d.x, d.z), off = turnTo(toward(d, d.to) - d.yaw);
    if (d.wading && w && w.deep > WADES * d.size) { d.wading = false; d.fled = false; this.start(d, 'paddle'); d.then(); return; }
    if ((m < 0.25 && !d.wading) || d.age > 25) { d.wading = false; d.then(); return; }
    // down a bank on its belly, if there's slope enough
    const sx = -Math.sin(d.yaw) * 0.8, sz = -Math.cos(d.yaw) * 0.8, down = (this.island.height(d.x, d.z) - this.island.height(d.x + sx, d.z + sz)) / 0.8;
    const slides = d.wading && d.slides && (d.act === ACT.slide ? down > 0.03 || w : down > 0.2) && Math.abs(off) < 0.5;
    const near = d.wading ? 9 : m, gait = slides ? 'slide' : d.gait === 'run' || (d.gait === 'lope' && near > 0.8) ? d.gait : 'walk';
    const most = slides ? 2.4 : gait === 'run' ? 3.6 : gait === 'lope' ? 1.9 : 0.55, want = most * d.size * (w ? 0.7 : 1) * clamp(Math.cos(off) * 1.3, 0.15, 1);
    d.yaw = turnTo(d.yaw + clamp(off * 6, -4.2, 4.2) * dt);
    d.v += clamp(want - d.v, -9 * dt, 5 * dt);
    this.start(d, d.v < 1.05 && gait !== 'slide' ? 'walk' : d.v > 2.7 && gait === 'run' ? 'run' : gait === 'slide' ? 'slide' : 'lope');
    d.x -= Math.sin(d.yaw) * d.v * dt; d.z -= Math.cos(d.yaw) * d.v * dt;
    d.y += clamp(this.island.height(d.x, d.z) - d.y, -(0.7 + 1.1 * d.v) * dt, 4 * dt);
  }

  /** Down to the water and in: off the bank, if there's one to plunge from; or wading, or sliding. */
  toWater(f, d) {
    const s = f.home.spots.reduce((a, b) => (far(a, d) < far(b, d) ? a : b)), gait = d.fled ? 'run' : this.rand() < 0.6 ? 'lope' : 'walk';
    const on = () => { d.spot = s; if (d.fled || d.from) { d.dash = this.any(5, 9); this.leaveBy(f, d); } else this.decide(f, d); };
    if (s.steep) { this.go(d, this.lane(f, d, s), gait, () => this.face(d, Math.atan2(-s.out[0], -s.out[1]), () => this.plunge(f, d, s))); d.spot = s; return; }
    d.slides = this.rand() < (d.fled ? 0.3 : 0.6);
    this.go(d, { x: s.rim.x + s.out[0] * 6, z: s.rim.z + s.out[1] * 6 }, gait, on); d.wading = true;
  }
  /** Turned that way where it stands, and then. */
  face(d, yaw, then) { d.turnsTo = yaw; d.mood = 'clip'; d.clipOf = null; d.then = then; d.age = 0; }

  /** Its own bit of a steep bank, side by side with the others, as far as that's as good there. */
  lane(f, d, s) {
    const u = 0.42 * (d.n - (f.birds.length - 1) / 2), x = s.steep.x - s.out[1] * u, z = s.steep.z + s.out[0] * u, h = this.island.height(x, z) - s.level;
    return h > 0.01 && h < 0.4 && this.deep(x + s.out[0] * 1.2, z + s.out[1] * 1.2, s.level) > 0.75 ? { x, z } : s.steep;
  }
  plunge(f, d, s) {
    const e = ENDS.enter;
    this.start(d, 'enter'); d.fled = false;
    this.carry(d, 'enter', e.on * d.size, s.level + e.up * d.size - d.y, () => { d.pitch = (-e.down * Math.PI) / 180; d.v = 1.3; d.dash = d.from ? this.any(5, 9) : 0; this.goUnder(f, d, d.from ? this.any(12, 24) : this.any(5, 12)); });
  }

  /** One of the movements that carry it along: so far on and up; or to that very spot (x, z). */
  carry(d, name, on, up, then, to = { x: d.x - Math.sin(d.yaw) * on, z: d.z - Math.cos(d.yaw) * on }) { d.mood = 'clip'; d.clipOf = name; d.foot = { x: d.x, y: d.y, z: d.z }; d.onto = { x: to.x, y: d.y + up, z: to.z }; d.then = then; d.since = 0; }
  clip(f, d, dt) {
    if (!d.clipOf) {
      const off = turnTo(d.turnsTo - d.yaw), step = clamp(off * 7, -5, 5) * dt;
      d.yaw = turnTo(d.yaw + step);
      if ((Math.abs(off) < 0.06 && !f.birds.some((o) => o !== d && (o.act === ACT.enter || o.act === ACT.out) && o.since < 0.7 && far(o, d) < 0.3)) || d.age > 3) d.then();      // (one after another)
      return;
    }
    const k = gone(d.clipOf, d.since), a = d.foot, b = d.onto;
    d.x = a.x + (b.x - a.x) * k; d.z = a.z + (b.z - a.z) * k; d.y = a.y + (b.y - a.y) * k;
    if (d.since >= LONG[d.clipOf]) d.then();
  }

  // ---- in the water
  surface(d) { const y = this.wet(d.x, d.z)?.y; return Math.abs(y - d.spot.level) < 0.35 ? y : d.spot.level; }

  /** What next, in the water? */
  decide(f, d) {
    d.from = null;
    if (f.phase === 'move' && far(d, f.at.off) > 9) { if (this.rand() < 0.4 && far(d, f.at.off) > 25 && this.sink(f, d, this.any(6, 14), f.at.off)) return; this.swim(d, f.at.off, () => { d.spot = f.at; if (f.phase === 'move') f.left = Math.min(f.left, this.any(2, 9)); this.decide(f, d); }, this.rand() < 0.5); return; }
    if ((f.phase === 'shore' || f.phase === 'sleep' || d.catch) && f.wary <= 0 && f.worry < LOOK && this.clear(f.at)) { this.landAt(f, d); return; }
    const n = this.nosy(d);
    if (n && this.rand() < 0.4) { this.look(d, this.any(5, 9)); return; }
    const p = this.somewhere(f, d);
    if (this.rand() < 0.85) { if (this.sink(f, d, this.any(8, 24))) return; }
    if (p) this.swim(d, p, () => (this.rand() < 0.3 ? this.look(d, this.any(4, 9)) : this.decide(f, d))); else this.swim(d, d.spot.off, () => this.decide(f, d));
  }
  /** Nobody standing right where they come ashore? */
  clear(s) { return !this.now.some((p) => far(p, s) < (p.how === 'still' ? 9 : 26)) && !this.blocks().some((b) => Math.hypot(b.x - s.x, b.z - s.z) < b.r + 9); }
  nosy(d) { let n = null, m = NOSY; for (const p of this.now) { const e = far(p, d); if (e < m) { m = e; n = p; } } return n; }

  /** Along the surface to p, and then. */
  swim(d, p, then, hurry = false) { d.mood = 'surface'; d.to = p; d.then = then; d.hurry = hurry; d.age = 0; this.start(d, 'paddle'); }
  surfaced(f, d, dt) {
    const L = this.surface(d), m = far(d, d.to), off = turnTo(toward(d, d.to) - d.yaw);
    if (!d.landing && this.frightened(f, d)) return;
    this.glide(d, off, (d.hurry ? HURRY : CALM) * d.size * clamp(Math.cos(off), 0.25, 1) * clamp(m / 0.8, 0.3, 1), 2.2, dt, 0.12);
    d.y += (L - d.y) * (1 - Math.exp(-dt * 5));
    if (d.landing && this.beached(f, d)) return;
    if (m < (d.landing ? 0.25 : 0.5) || d.age > 90) d.then();
  }
  /** On through the water, but never up on land. */
  glide(d, off, want, turns, dt, least) {
    d.yaw = turnTo(d.yaw + clamp(off * 3, -turns, turns) * dt);
    d.v += clamp(want - d.v, -2.4 * dt, 2.4 * dt);
    const x = d.x - Math.sin(d.yaw) * d.v * dt, z = d.z - Math.cos(d.yaw) * d.v * dt, y = d.spot.level, there = this.deep(x, z, y);
    if (there > least || there >= this.deep(d.x, d.z, y)) { d.x = x; d.z = z; } else { d.v *= Math.exp(-dt * 4); d.yaw = turnTo(d.yaw + 1.8 * dt); }
  }

  /** Someone much too near? */
  frightened(f, d) {
    for (const p of this.now) if (far(p, d) < DUCKS[p.how]) { this.duck(f, d, p); return true; }
    return false;
  }
  /** Under, and away from there. */
  duck(f, d, from) {
    if (d.mood === 'under' || d.mood === 'clip') return;
    d.from = { x: from.x, z: from.z }; f.wary = Math.max(f.wary, 20); d.dash = this.any(4, 8); d.landing = false; d.wading = false;
    if (!this.sink(f, d, this.any(9, 18))) this.leaveBy(f, d);
  }
  /** Off to deep water, as fast as it goes; and under, there. */
  leaveBy(f, d) {
    const to = this.somewhere(f, d, d.from) ?? d.spot.off;
    d.mood = 'surface'; d.to = far(d, d.spot.off) < 25 ? d.spot.off : to; d.hurry = true; d.age = 0; this.start(d, 'paddle');
    d.then = () => { if (!this.sink(f, d, this.any(12, 24))) this.decide(f, d); };
  }

  /** Under with it, if it's deep enough: true if so. */
  sink(f, d, air, to = null) {
    const L = this.surface(d), e = ENDS.dive, x = d.x - Math.sin(d.yaw) * e.on * d.size, z = d.z - Math.cos(d.yaw) * e.on * d.size;
    if (Math.min(this.deep(x, z, L), this.deep(d.x, d.z, L)) < 1.25) return false;
    this.start(d, 'dive');
    this.carry(d, 'dive', e.on * d.size, L + e.up * d.size - d.y, () => { d.pitch = (-e.down * Math.PI) / 180; d.v = 1.2; this.goUnder(f, d, air, to); });
    return true;
  }
  goUnder(f, d, air, to = null) { this.start(d, 'swim'); d.mood = 'under'; d.air = air; d.age = 0; d.to = to ?? this.somewhere(f, d, d.dash > 0 ? d.from : null) ?? d.spot.off; }

  under(f, d, dt) {
    const L = this.surface(d), deep = Math.max(this.deep(d.x, d.z, L), 0), m = far(d, d.to), off = turnTo(toward(d, d.to) - d.yaw), was = d.y;
    d.air -= dt; d.dash = Math.max(d.dash - dt, 0);
    this.glide(d, off, (d.dash > 0 ? DASH : UNDER) * d.size * clamp(Math.cos(off), 0.35, 1), d.dash > 0 ? 3 : 2.2, dt, 0.5);
    const next = this.deep(d.x - Math.sin(d.yaw) * 1.4, d.z - Math.cos(d.yaw) * 1.4, d.spot.level), least = next < 0 ? deep : Math.min(deep, next);      // (the bottom may be rising ahead)
    const up = d.air < 0, want = up ? 0 : -clamp(least * 0.62, 0.35, 3.2), climb = clamp((L + want - d.y) * 1.6, -0.8 * d.v, (up ? 0.85 : 0.6) * d.v + 0.1);
    d.y += climb * dt;
    d.y += clamp(L - Math.max(least - 0.14, 0.2) - d.y, 0, 2 * dt);
    const tip = clamp(Math.atan2((d.y - was) / dt, Math.max(d.v, 0.3)), -1.1, 0.8);
    d.pitch += (tip - d.pitch) * (1 - Math.exp(-dt * 3.5));
    if (m < 1.5 || d.age > 14) { d.age = 0; d.to = this.somewhere(f, d, d.dash > 0 ? d.from : null) ?? d.spot.off; }
    if (!up || d.y < L - 0.2) return;
    if (this.now.some((p) => far(p, d) < DUCKS[p.how] + 1) && d.air > -14) { d.y = L - 0.25; return; }                    // not right by them
    d.dash = 0;
    if (f.phase === 'fish' && !d.catch && f.wary <= 0 && this.rand() < 0.16) d.catch = true;
    const n = this.nosy(d);
    if (n && (d.from || this.rand() < 0.6)) { d.from = null; this.look(d, this.any(6, 9)); } else { d.from = null; this.start(d, 'paddle'); if (this.rand() < 0.35 && !d.catch) this.look(d, this.any(4, 9)); else this.decide(f, d); }
  }

  /** Upright in the water, for a look round. */
  look(d, long) { d.mood = 'look'; d.left = long; this.start(d, 'float', this.rand() * 0.5); }
  looking(f, d, dt) {
    if (this.frightened(f, d)) return;
    const n = this.nosy(d), L = this.surface(d);
    d.y += (L - d.y) * (1 - Math.exp(-dt * 5));
    this.glide(d, n ? turnTo(toward(d, n) - d.yaw) : 0, 0.05, 1.2, dt, 0.7);
    if ((d.left -= dt) < 0) this.decide(f, d);
  }

  /** Somewhere to swim to, off their place: near somebody worth a look, if they keep still; away from `from`. */
  somewhere(f, d, from = null) {
    const L = f.at.level, o = d.x || d.z ? d : f.at.off, base = far(o, f.at.off) < 70 ? f.at.off : d.spot.off, n = !from && f.wary < 15 ? (this.now ?? []).find((p) => p.how === 'still' && far(p, base) < NOSY && far(p, base) > 6) : null;
    let best = null;
    for (let k = 0; k < 14; k++) {
      const c = from ? o : n && k < 7 ? n : base, a = this.any(0, TAU), r = from ? this.any(14, 34) : n && k < 7 ? this.any(8, 20) - 3 * f.trust : this.any(2, 26), p = { x: c.x + Math.cos(a) * r, z: c.z + Math.sin(a) * r };
      if (this.deep(p.x, p.z, L) < (k < 10 ? 1.35 : 1) || far(p, base) > 90) continue;
      if ((this.now ?? []).some((q) => far(q, p) < DUCKS[q.how] + 2)) continue;
      let good = this.rand() + (from ? Math.min(far(p, from), 70) / 18 : -Math.abs(far(p, o) - 11) / 14 + (n ? 0.5 - far(p, n) / 60 : 0));
      if (f.birds.some((q) => q !== d && q.to && far(q.to, p) < 3)) good -= 0.8;
      if ((!best || good > best.good) && this.open(o, p, L, 0.5)) best = { good, p };
    }
    return best?.p ?? null;
  }

  // ---- and ashore again
  landAt(f, d) {
    const s = f.at, q = s.steep && this.lane(f, d, s), by = q ? { x: q.x + s.out[0] * 0.62 * d.size, z: q.z + s.out[1] * 0.62 * d.size } : { x: s.rim.x - s.out[0] * 0.5, z: s.rim.z - s.out[1] * 0.5 };
    d.spot = s;
    if (far(d, s.off) > 6 && !this.open(d, s.off, s.level, 0.5)) { this.swim(d, d.spot.off, () => this.landAt(f, d)); d.tries = (d.tries ?? 0) + 1; if (d.tries > 3) { d.tries = 0; this.look(d, 5); } return; }
    d.tries = 0;
    const last = () => { this.swim(d, by, () => this.climb(f, d, s), false); d.landing = true; };
    if (far(d, s.off) > 3 && far(d, s.rim) > far(s.off, s.rim)) this.swim(d, s.off, last); else last();
  }
  /** Nearly there: somebody by, or its feet on the bottom? */
  beached(f, d) {
    const s = d.spot;
    if (f.worry > 0.3 || !this.clear(s)) { d.landing = false; this.duck(f, d, f.who ?? s); return true; }
    if (s.steep || far(d, s.rim) > 4) return false;
    const w = this.wet(d.x, d.z);
    if (w && w.deep > 0.2 * d.size) return false;
    d.landing = false; this.start(d, 'walk'); d.v = Math.min(d.v, 0.6);
    this.go(d, this.own(f, d), this.rand() < 0.4 ? 'lope' : 'walk', () => this.idle(f, d)); d.wading = false;
    return true;
  }
  /** Up a bank out of deep water. */
  climb(f, d, s) {
    d.landing = false;
    if (far(d, s.steep ?? s.rim) > 4) { this.look(d, 3); return; }              // (something came between)
    if (!s.steep) { this.go(d, this.own(f, d), 'walk', () => this.idle(f, d)); return; }
    const q = this.lane(f, d, s), to = { x: q.x - s.out[0] * 0.14 * d.size, z: q.z - s.out[1] * 0.14 * d.size };
    if (far(d, to) > 1.3) { this.look(d, 3); return; }
    this.face(d, toward(d, to), () => {
      this.start(d, 'out'); d.v = 0;
      this.carry(d, 'out', 0, this.island.height(to.x, to.z) - d.y, () => { this.start(d, 'stand'); this.go(d, this.own(f, d), 'walk', () => this.idle(f, d)); }, to);
    });
  }
}
