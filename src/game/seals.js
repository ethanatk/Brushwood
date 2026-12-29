// The harbor seals. Each company has a stretch of low beach of its own, worked out from the seed, where they lie up out of the surf a few
// steps from the water, and the bay before it, where they swim. Most are ashore around the middle of the day, fewer mornings, evenings
// and nights, and none in a storm; there's nearly always one or two in the water. Others have a skerry: a low rock off the shore that the sea lions
// don't use (skerryHomes.js). They lie there along the water's edge, and come and go by ways that keep clear of the clefts.
//
// Ashore they're clumsy, and know it: what the company makes of you is one number, its worry (0..1), as with the deer. Walking up raises
// it, and standing still lets it fall. As it rises their heads come up; then the uneasiest slip away one by one, and at 1, or if
// anyone is suddenly too near, all of them hump down the beach and are gone. In the water nothing can catch them, and they turn
// curious: a while later round heads come up, look at whoever is on the shore or in a boat, and sink again; and for somebody who
// keeps still they come up nearer and nearer. Left alone long enough, they haul out again.
//
// When the orcas pass (dread.js) it's the other way about: whoever is swimming makes for the beach, and those ashore stay there, heads up and facing the sea, until they're gone.
//
// Only companies within reach of a player exist. The host's game moves them, and tells everyone else where they are (net.js).
// They face (-sin yaw, -cos yaw), as players do. y: the ground under it, or, afloat, how high over the sea's usual level (the waves are
// added where it's drawn, render/sealView.js).
import { Net, push } from '../net/net.js';
import { seems } from './canoe.js';
import { afraid, dreads } from './dread.js';
import { ROCKS, sealsOf } from './skerryHomes.js';

// where they live
const CELL = 460, HAULS = 0.85;         // m: there's at most one company to a square this wide, and in how many there would be one, if the shore suits
const TRIES = 16;                       // spots looked at in a square
const LIES = [0.42, 0.95];              // m above the sea that they lie: over the swash, and not far to go
const APART = 2.1;                      // m between one and the next: they don't like to touch
export const WAKE = 330, SLEEP = 410;   // m from the nearest player: they're there from this near, and until this far
export const KINDS = ['cow', 'bull', 'young'], COATS = ['silver', 'dark', 'tawny'];
export const SIZE = { cow: 1, bull: 1.07, young: 0.7 };      // (assets/models/seal.json)
/** What one is doing, as told to friends: the movements of blender/seal_moves.py. */
export const ACTS = ['sleep', 'banana', 'loll', 'watch', 'hump', 'slide', 'bob', 'dive', 'swim'];
export const ACT = Object.fromEntries(ACTS.map((n, k) => [n, k]));
/** A dive: from hanging upright to going down head first, so far ahead and so deep (m, one of size 1), and nose down so steeply. */
export const DIVE = { long: 1.5, on: 0.62, under: 0.62, down: (52 * Math.PI) / 180 };
/** ... and how much of that it has done, t s in. */
export const diving = (t) => { const k = Math.min(Math.max(t / DIVE.long, 0), 1); return k * k * (3 - 2 * k); };
const HANGS = 0.4;                      // (swimming, its y is that of its belly: this far under the water it's just covered, but for the back)

// how near someone may come to them ashore: [they're noticed, they're fled from], m
const NEAR = { still: [16, 3], walk: [44, 13], run: [66, 24], engine: [92, 34], swim: [34, 8], bear: [115, 46] };
const RISES = { still: 0, walk: 0.20, run: 0.38, engine: 0.4, swim: 0.16, bear: 0.085 };              // how fast worry grows, a second, close by
const FALLS = 0.05, SETTLES = 0.09;     // how fast it goes, a second; and with someone near who is keeping still
const UNEASY = 8;                       // m: nearer than this even someone sitting still worries them
const TRUST = 80, FORGET = 260;         // s of someone's stillness that wins them over as far as it goes; and s for that to be lost
export const LOOK = 0.2;                // worry at which heads come up
const DUCKS = { still: 3.5, walk: 8, run: 15, engine: 24, swim: 6 };                     // m: afloat, they dive from whoever is this near
const BEAR = 90;                        // m: none comes ashore with a brown bear this near its beach, and those afloat watch him
const NOSY = 95;                        // m: they come and look at people within this
const WARY = [70, 170];                 // s before any think of coming ashore again
// going about, m/s
const HUMP = 0.62, FLEES = 1.45, SLIDES = 2.3, CRUISE = 1.3, DASH = 3.4;

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const turnTo = (a) => Math.atan2(Math.sin(a), Math.cos(a));     // the short way round
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const toward = (a, b) => Math.atan2(a.x - b.x, a.z - b.z);      // the yaw that faces b from a

/** What the rest goes by, so that another of their kind can go by its own (seaLions.js). */
export const SEAL = { CELL, WAKE, SLEEP, NEAR, RISES, FALLS, SETTLES, UNEASY, DUCKS, NOSY, KINDS, COATS, ACTS, rocks: true };

export class Seals {
  /** net: as for the other parts (loose.js). people(): everyone here, [{ id, x, y, z, yaw, mode }], y at their eyes. blocks(): [{ x, z, r }]
   *  fires, tents and the like: none lies down by one. others(): [{ x, z }] what else they fear. hour(): of the day. rough(): too bad a sea to lie by? dread(): [{ x, z }] where the orcas are. beast(): the brown bear, or null (bears.js). */
  constructor({ island, net, people, beast = () => null, blocks = () => [], others = () => [], hour = () => 12, rough = () => false, dread = () => [], rand = Math.random, clock = () => performance.now() }, K = SEAL) {
    Object.assign(this, { island, net, people, beast, blocks, others, hour, rough, dread, rand, clock, K });
    this.homes = new Map();             // "i,j" → the company that lives there, or null
    this.onRocks = new Map();           // the same for each skerry, by its own square
    this.looking = null;                // the skerry being looked over: { key, work }
    this.groups = new Map();            // host: "i,j" → those about now
    this.scared = new Map();            // "i,j" → until when they'll stay off the beach, left behind by everyone
    this.pace = new Map();              // id → { x, z, v, vx, vz }: how fast everyone is going
    this.tracks = new Map();            // joined: id → { kind, coat, track }
    this.told = new Map(); this.tellAll = 0; this.toldAll = -1e9;
    this.lookIn = 0; this.t = 0; this.stepped = -1e9;
  }

  between(a, b) { return a + (b - a) * this.rand(); }

  // ------------------------------------------------------------ where they live
  /** How deep the sea is there, or -1 where it isn't the sea. */
  deep(x, z) { const s = this.island.sample(x, z); return s.h < 0 && !(s.water.depth > 0) ? -s.h : -1; }

  /** Is it deep enough all the way from a to b? */
  open(a, b, least = 0.9) {
    const d = far(a, b), n = Math.ceil(d / 4);
    for (let k = 1; k <= n; k++) if (this.deep(a.x + ((b.x - a.x) * k) / n, a.z + ((b.z - a.z) * k) / n) < least) return false;
    return true;
  }

  /** The company of square (i, j), or null: { key, at, out: [x, z] the way to the sea, bay, seals: [{ kind, coat, x, z, yaw, keen }] }. */
  home(i, j) {
    const key = `${i},${j}`;
    if (this.homes.has(key)) return this.homes.get(key);
    const home = this.island.hash(i, j, 501) < HAULS ? this.seek(i, j, key) : null;
    this.homes.set(key, home);
    return home;
  }

  /** The company on the skerry in its square (i, j), or null: as home() has it, and each one's ways to the sea (skerryHomes.js). */
  rock(i, j) { return this.lookOver(this.onRocks, i, j, sealsOf(this.island, i, j, SIZE)); }

  /** What `work` finds of (i, j), kept in `kept`. until: when to leave off for now (undefined: not until it's done), and then it gives undefined. */
  lookOver(kept, i, j, work, until) {
    const key = `${i},${j}`;
    if (kept.has(key)) return kept.get(key);
    if (this.looking?.key !== key) this.looking = { key, work };
    for (;;) {
      const s = this.looking.work.next();
      if (s.done) { this.looking = null; kept.set(key, s.value); return s.value; }
      if (until !== undefined && this.clock() > until) return undefined;
    }
  }

  seek(i, j, key) {
    const isl = this.island, { hash } = isl, e = (x, z) => isl.sample(x, z).e;
    let best = null;
    for (let k = 0; k < TRIES; k++) {
      let x = (i + hash(i * 32 + k, j, 502)) * CELL, z = (j + hash(i * 32 + k, j, 503)) * CELL, d = e(x, z);
      if (Math.abs(d) > 260) continue;
      let gx = 0, gz = 0;
      for (let n = 0; n < 5; n++) {                          // to the water's edge
        gx = e(x + 4, z) - e(x - 4, z); gz = e(x, z + 4) - e(x, z - 4);
        const g = Math.hypot(gx, gz) || 1; gx /= g; gz /= g;
        if (Math.abs(d - 4) < 0.6) break;
        const go = clamp((d - 4) / Math.max(g / 8, 0.4), -90, 90);
        x -= gx * go; z -= gz * go; d = e(x, z);
      }
      if (Math.abs(d - 4) > 2 || Math.floor(x / CELL) !== i || Math.floor(z / CELL) !== j) continue;
      const out = [-gx, -gz], at = this.lie(x, z, out);
      if (!at) continue;
      const bay = { x: at.x + out[0] * 34, z: at.z + out[1] * 34 }, off = { x: at.x + out[0] * 13, z: at.z + out[1] * 13 };
      if (this.deep(off.x, off.z) < 0.8 || !this.open(off, bay, 0.9) || this.deep(bay.x, bay.z) < 1.8) continue;
      let sea = 0;                                          // a point with water round it is best, and stones better than sand
      for (let a = 0; a < 12; a++) if (this.deep(at.x + Math.cos(a * 0.5236) * 60, at.z + Math.sin(a * 0.5236) * 60) > 0.5) sea++;
      const score = sea / 12 + 0.5 * isl.sample(at.x, at.z).shingle;
      if (!best || score > best.score) best = { score, at, out, bay };
    }
    if (!best) return null;
    const { at, out, bay } = best, r = hash(i, j, 504), many = r < 0.18 ? 2 : r < 0.42 ? 3 : r < 0.66 ? 5 : r < 0.86 ? 6 : 8, seals = [], along = [-out[1], out[0]];
    for (let k = 0; k < 60 && seals.length < many; k++) {    // strung out along the edge, one here, one a little higher up
      const u = (k % 2 ? -1 : 1) * Math.ceil(k / 2) * 0.95 + 0.7 * (hash(i + k, j, 505) - 0.5), v = 1.6 * (hash(i, j + k, 506) - 0.5), p = this.lie(at.x + along[0] * u + out[0] * v, at.z + along[1] * u + out[1] * v, out);
      if (!p || seals.some((o) => far(o, p) < APART)) continue;
      const n = seals.length, q = hash(i * 16 + n, j, 507), c = hash(i, j * 16 + n, 508);
      seals.push({ kind: n === 0 && many > 2 ? 'bull' : q < 0.24 ? 'young' : q < 0.42 ? 'bull' : 'cow', coat: c < 0.45 ? 'silver' : c < 0.74 ? 'dark' : 'tawny', x: p.x, z: p.z, yaw: turnTo(Math.atan2(-out[0], -out[1]) + 2.5 * (hash(i * 16 + n, j, 509) - 0.5)), keen: hash(i, j * 16 + n, 510) });
    }
    return seals.length > 1 ? { key, at, out, bay, seals } : null;
  }

  /** Somewhere to lie, up or down the beach from (x, z), or null. */
  lie(x, z, out) {
    for (let k = 0; k < 14; k++) {
      const s = this.island.sample(x, z), h = s.h;
      if (s.water.depth > -0.5) return null;
      if (h >= LIES[0] && h <= LIES[1]) {
        const rise = (h - this.island.height(x + out[0] * 1.5, z + out[1] * 1.5)) / 1.5, side = Math.abs(this.island.height(x - out[1], z + out[0]) - this.island.height(x + out[1], z - out[0])) / 2;
        return rise > 0.02 && rise < 0.34 && side < 0.22 ? { x, z } : null;
      }
      const go = h > LIES[1] ? 0.8 : -0.8;
      x += out[0] * go; z += out[1] * go;
    }
    return null;
  }

  /** The companies living within r m of (x, z), nearest first. */
  homesNear(x, z, r) {
    const out = [];
    for (let i = Math.floor((x - r) / this.K.CELL); i <= Math.floor((x + r) / this.K.CELL); i++) for (let j = Math.floor((z - r) / this.K.CELL); j <= Math.floor((z + r) / this.K.CELL); j++) {
      const h = this.home(i, j);
      if (h) { const d = Math.hypot(h.at.x - x, h.at.z - z); if (d < r) out.push({ home: h, at: h.at, d }); }
    }
    if (this.K.rocks) out.push(...this.rocksNear(x, z, r));
    return out.sort((a, b) => a.d - b.d);
  }

  /** ... and those on skerries alone. */
  rocksNear(x, z, r) {
    const out = [];
    for (let i = Math.floor((x - r) / ROCKS); i <= Math.floor((x + r) / ROCKS); i++) for (let j = Math.floor((z - r) / ROCKS); j <= Math.floor((z + r) / ROCKS); j++) {
      const h = this.rock(i, j), d = h && Math.hypot(h.at.x - x, h.at.z - z);
      if (h && d < r) out.push({ home: h, at: h.at, d });
    }
    return out.sort((a, b) => a.d - b.d);
  }

  /** How many of them would be ashore now, 0..1. */
  ashore() { return this.rough() ? 0 : 0.36 + 0.52 * clamp(1.35 - Math.abs(this.hour() - 13) / 4.5, 0, 1); }

  // ------------------------------------------------------------ coming and going
  wake(home) {
    const wary = Math.max((this.scared.get(home.key) ?? 0) - this.t, 0), share = this.ashore();
    const g = { home, key: home.key, worry: 0, trust: 0, wary, near: 1e9, who: null, next: this.between(5, 20), seals: [] };
    const last = home.seals.reduce((a, b) => (a.keen > b.keen ? a : b));                  // there's always one out swimming
    home.seals.forEach((q, n) => {
      const d = { id: `${home.key},${n}`, kind: q.kind, coat: q.coat, size: SIZE[q.kind], spot: q, x: q.x, y: 0, z: q.z, yaw: q.yaw, act: ACT.sleep, since: 0, speed: 0, left: 0, wait: 0, nerve: 0.62 + 0.36 * this.rand(), bold: q.kind === 'young' ? 1 : this.rand(), mood: '', to: null, legs: 0 };
      g.seals.push(d);
      if (q.keen < share && q !== last && wary <= 0 && this.free(q)) { this.rest(d); d.y = this.island.height(d.x, d.z); d.left *= this.rand(); return; }
      const p = this.somewhere(g, d) ?? home.bay;
      Object.assign(d, { x: p.x, z: p.z, yaw: this.rand() * TAU });
      this.hang(d, g); d.y = 0; d.left *= this.rand();
    });
    this.groups.set(home.key, g);
  }

  /** Nothing of anybody's by the place where it lies? */
  free(q) { return this.blocks().every((b) => Math.hypot(b.x - q.x, b.z - q.z) > b.r + 9); }

  passed() { this.groups.clear(); this.scared.clear(); }

  update(dt, day, deciding) {
    if (deciding && this.clock() - this.stepped > 250) for (let k = Math.ceil(dt / 0.1), n = k; n > 0; n--) this.step(dt / k, false);       // the host's tab is in the background: nothing is drawn, so they're moved from here
  }

  /** Host, or alone: dt s of their lives. drawn: is this for a frame about to be drawn? */
  step(dt, drawn = true) {
    if (drawn) this.stepped = this.clock();
    if (dt <= 0) return;
    this.t += dt;
    const all = this.people().filter((p) => p.mode !== 'fly' && p.mode !== 'cave');
    for (const p of all) {
      const w = this.pace.get(p.id), k = 1 - Math.exp(-dt * 5);
      if (!w || Math.hypot(p.x - w.x, p.z - w.z) > 60 * dt + 2) { this.pace.set(p.id, { x: p.x, z: p.z, vx: 0, vz: 0, v: 0 }); continue; }
      w.vx += ((p.x - w.x) / dt - w.vx) * k; w.vz += ((p.z - w.z) / dt - w.vz) * k; w.x = p.x; w.z = p.z; w.v = Math.hypot(w.vx, w.vz);
    }
    const look = (this.lookIn -= dt) <= 0;
    if (look) { this.lookIn = 0.2; this.gather(); this.now = all.map((p) => ({ ...p, how: this.manner(p) })).filter((p) => p.how); }
    for (const g of this.groups.values()) {
      if (look) { this.sense(g, 0.2); dreads(g, g.home.at, this.dread(), 0.2); }
      this.turnover(g, dt);
      for (const d of g.seals) this.live(g, d, dt);
    }
  }

  /** Who should be about: one new square looked into at a time, since that takes a moment. */
  gather() {
    const all = this.people();
    let looked = false;
    for (const p of all) for (let i = Math.floor((p.x - this.K.WAKE) / this.K.CELL); i <= Math.floor((p.x + this.K.WAKE) / this.K.CELL); i++) for (let j = Math.floor((p.z - this.K.WAKE) / this.K.CELL); j <= Math.floor((p.z + this.K.WAKE) / this.K.CELL); j++) {
      const key = `${i},${j}`;
      if (this.groups.has(key)) continue;
      if (!this.homes.has(key)) { if (looked) continue; looked = true; }
      const home = this.home(i, j);
      if (home && Math.hypot(home.at.x - p.x, home.at.z - p.z) < this.K.WAKE) this.wake(home);
    }
    if (this.K.rocks) this.gatherRocks(all);
    for (const [key, g] of this.groups) {
      if (all.some((p) => Math.hypot(g.home.at.x - p.x, g.home.at.z - p.z) < this.K.SLEEP)) continue;
      if (g.wary > 0) this.scared.set(key, this.t + g.wary);
      this.groups.delete(key);
    }
  }

  /** ... and on which skerries. One takes some 50 ms to look over: a little of it at a time, or it would be felt. */
  gatherRocks(all) {
    const until = this.clock() + 2.5, r = this.K.WAKE;
    for (const p of all) for (let i = Math.floor((p.x - r) / ROCKS); i <= Math.floor((p.x + r) / ROCKS); i++) for (let j = Math.floor((p.z - r) / ROCKS); j <= Math.floor((p.z + r) / ROCKS); j++) {
      if (this.groups.has(`r${i},${j}`)) continue;
      const home = this.lookOver(this.onRocks, i, j, sealsOf(this.island, i, j, SIZE), until);
      if (home === undefined) return;
      if (home && Math.hypot(home.at.x - p.x, home.at.z - p.z) < r) this.wake(home);
    }
  }

  // ------------------------------------------------------------ what they make of you
  /** Does the land hide p from (x, z)? */
  hidden(p, x, z) {
    const d = Math.hypot(p.x - x, p.z - z), top = this.island.height(x, z) + 0.5;
    for (let s = 5; s < d - 3; s += 7) if (this.island.height(p.x + ((x - p.x) * s) / d, p.z + ((z - p.z) * s) / d) > p.y + ((top - p.y) * s) / d) return true;
    return false;
  }

  /** How someone is taken: 'still', 'walk', 'run', 'swim' or 'engine'; null: not at all. */
  manner(p) {
    const v = seems(p.mode, this.pace.get(p.id)?.v ?? 0);
    if (p.mode === 'atv' || p.mode === 'boat' || p.mode === 'aboard') return v > 0.7 ? 'engine' : 'still';
    if (p.mode === 'tent' || p.mode === 'bed') return null;
    return v < 0.5 ? 'still' : p.mode === 'swim' ? 'swim' : v < 4.6 ? 'walk' : 'run';
  }

  /** A company's worry, dt s on. */
  sense(g, dt) {
    const land = g.seals.filter((d) => this.lying(d)), at = land.length ? land : [g.home.at];
    let rise = 0, bolt = null, quiet = false, nearest = 1e9, who = null;
    const bear = this.beast();
    g.bear = bear && far(bear, g.home.at) < BEAR ? bear : null;
    for (const p of [...this.now, ...this.others().map((o) => ({ ...o, how: 'run', y: this.island.height(o.x, o.z) + 2 })), ...(bear ? [{ ...bear, how: 'bear' }] : [])]) {
      let d = 1e9, one = null;
      for (const o of at) { const m = far(o, p); if (m < d) { d = m; one = o; } }
      if (d < nearest) { nearest = d; who = p; }
      if (p.how === 'still' && d > this.K.UNEASY && d < 90) quiet = true;
      if (d > 120) continue;
      let [notice, flee] = this.K.NEAR[p.how];
      if (p.how === 'walk' || p.how === 'swim') { notice *= 1 - 0.3 * g.trust; flee *= (0.6 + 0.4 * clamp(g.worry / 0.5, 0, 1)) * (1 - 0.25 * g.trust); }          // (at ease they let one nearer)
      if (d > flee * 0.6 && this.hidden(p, one.x, one.z)) { notice *= 0.6; flee *= 0.6; }                     // heard, not seen
      if (d < flee) { bolt = p; continue; }
      if (d > notice) continue;
      if (p.how === 'still') { if (d < this.K.UNEASY) rise = Math.max(rise, 0.14 * (1 - 0.6 * g.trust)); continue; }
      const w = this.pace.get(p.id), on = w && w.v > 0.1 ? (w.vx * (one.x - p.x) + w.vz * (one.z - p.z)) / (w.v * d) : 0.6;       // straight at them, or only by
      rise = Math.max(rise, this.K.RISES[p.how] * ((notice - d) / (notice - flee)) ** 0.8 * (0.4 + 0.6 * clamp(on, 0, 1)));
    }
    g.near = nearest; g.who = who;
    g.trust = clamp(g.trust + (quiet ? dt / TRUST : -dt / FORGET), 0, 1);
    g.worry = clamp(g.worry + (rise > 0 ? rise : -(quiet ? this.K.SETTLES : this.K.FALLS)) * dt, 0, 1);
    if (bolt) g.worry = 1;
    if (!land.length || !who) return;
    for (const d of land) if (g.worry >= 1 || (g.worry > d.nerve && !afraid(g))) this.flee(g, d, bolt ?? who);          // (not into the sea for a trifle, with orcas there)
  }

  /** A sudden noise at (x, z), heard this far, m: a tree coming down, say. */
  startle(x, z, reach) {
    for (const g of this.groups.values()) {
      const m = Math.hypot(g.home.at.x - x, g.home.at.z - z);
      if (m > reach) continue;
      g.worry = m < reach * 0.5 ? 1 : Math.min(g.worry + 0.4, 0.95);
      if (g.worry >= 1) for (const d of g.seals) if (this.lying(d)) this.flee(g, d, { x, z });
      for (const d of g.seals) if (d.mood === 'hang' && d.y > -0.12 && m < reach * 0.6) this.duck(g, d, { x, z });
    }
  }

  lying(d) { return d.mood === 'rest' || d.mood === 'up'; }

  /** One is off to the sea. */
  flee(g, d, from) {
    const m = far(d, from);
    this.begin(d, 'down'); d.fled = true; d.from = { x: from.x, z: from.z };
    d.wait = g.worry >= 1 ? clamp((m - 6) * 0.035, 0, 0.9) + this.between(0.05, 0.6) : this.between(0, 1.2);         // the nearest first
    g.wary = Math.max(g.wary, this.between(...WARY));
  }

  // ------------------------------------------------------------ who's ashore
  /** Now and then one comes ashore, or goes for a swim. */
  turnover(g, dt) {
    g.wary = Math.max(g.wary - dt, 0);
    if ((g.next -= dt) > 0) return;
    g.next = this.between(6, 22);
    if (afraid(g)) return;
    const share = this.ashore();
    let off = g.seals.find((d) => d.mood === 'rest' && (d.spot.keen > share + 0.06 || !this.free(d.spot)));
    if (!off && g.worry < 0.1 && g.seals.every((d) => d.mood === 'rest')) off = g.seals[Math.floor(this.rand() * g.seals.length)];        // there's always one out swimming
    if (off) { this.begin(off, 'down'); off.fled = false; off.wait = 0; off.swims = this.t + this.between(100, 260); return; }
    if (g.bear || g.wary > 0 || g.worry > 0.12 || this.now.some((p) => far(p, g.home.at) < (p.how === 'still' ? 15 : 48))) return;
    const on = g.seals.filter((d) => d.mood === 'hang' && d.y > -0.12 && d.spot.keen < share && !(d.swims > this.t) && this.free(d.spot));
    if (on.length && !g.seals.some((d) => d.mood === 'home')) { const d = on[Math.floor(this.rand() * on.length)]; this.dive(d); d.after = 'home'; }
  }

  begin(d, mood) { d.mood = mood; d.t = 0; d.way = null; }
  do(d, act) { if (d.act !== act) { d.act = act; d.since = 0; } }

  /** It lies there: asleep, curled up like a banana, or on its side. */
  rest(d) {
    if (d.mood !== 'rest') this.begin(d, 'rest');
    const r = this.rand();
    this.do(d, r < 0.36 ? ACT.sleep : r < 0.66 ? ACT.banana : r < 0.90 ? ACT.loll : ACT.watch);
    d.left = d.act === ACT.watch ? this.between(5, 11) : this.between(28, 110); d.speed = 0;
  }

  // ------------------------------------------------------------ one of them
  live(g, d, dt) {
    d.since += dt; d.t += dt;
    if (afraid(g)) this.haste(g, d, dt);
    switch (d.mood) {
      case 'rest': this.resting(g, d, dt); break;
      case 'down': this.down(g, d, dt); break;
      case 'up': this.up(g, d, dt); break;
      case 'hang': this.hanging(g, d, dt); break;
      case 'dive': if (d.since >= DIVE.long) this.under(g, d); else this.diving(d, dt); break;
      case 'home': case 'under': this.swimming(g, d, dt); break;
    }
  }

  /** Orcas about: out of the water, or at least into the shallows. */
  haste(g, d, dt) {
    if (d.mood === 'under' && d.after !== 'home') { d.legs = 1; d.air = Math.min(d.air, 0); d.dash = Math.max(d.dash, 0.5); }
    if (d.mood === 'home') d.dash = Math.max(d.dash, 0.5);
    if (d.mood !== 'hang' || d.y < -0.12 || !this.free(d.spot) || this.now.some((p) => far(p, d.spot) < (p.how === 'still' ? 8 : 20))) return;
    if ((d.hastes = (d.hastes ?? d.nerve * 5 - 2.5) - dt) > 0) return;             // not all at the same moment
    d.hastes = undefined; this.dive(d); d.after = 'home';
  }

  diving(d, dt) {
    const k = DIVE.on * d.size * (diving(d.since) - diving(d.since - dt)), x = d.x - Math.sin(d.yaw) * k, z = d.z - Math.cos(d.yaw) * k;
    d.y = Math.max(-DIVE.under * d.size * diving(d.since), d.floor);
    if (-this.deep(x, z) < Math.min(d.y, -0.6)) { d.x = x; d.z = z; }                // not into a rock
  }

  resting(g, d, dt) {
    d.y = this.island.height(d.x, d.z);
    if (g.worry > LOOK) {
      if ((d.wait -= dt) <= 0) this.do(d, ACT.watch);
      d.left = this.between(4, 14);
      return;
    }
    if (afraid(g)) {                                           // heads up, and round to face the sea
      if ((d.wait -= dt) > 0) return;
      const [ox, oz] = g.home.rock ? d.spot.out : g.home.out, want = turnTo(Math.atan2(-ox, -oz) + (d.nerve - 0.8) * 1.6), off = turnTo(want - d.yaw);
      d.turns = Math.abs(off) > (d.turns ? 0.15 : 0.7); d.left = this.between(4, 30);
      this.do(d, d.turns ? ACT.hump : ACT.watch); if (d.turns) this.creep(g, d, want, 0.05, dt); else d.speed = 0;
      return;
    }
    d.wait = this.between(0.1, 1.4);
    if ((d.left -= dt) < 0) this.rest(d);
  }

  /** Over the ground, toward a yaw. */
  creep(g, d, way, want, dt, room = 0.62) {
    const off = turnTo(way - d.yaw);
    d.yaw = turnTo(d.yaw + clamp(off * 4, -1.9, 1.9) * dt);
    const v = want * clamp(Math.cos(off), 0.12, 1);
    d.speed += clamp(v - d.speed, -4 * dt, 2.6 * dt);
    d.x -= Math.sin(d.yaw) * d.speed * dt; d.z -= Math.cos(d.yaw) * d.speed * dt;
    for (const o of g.seals) if (o !== d && (this.lying(o) || o.mood === 'down')) {      // not over one another
      const m = far(o, d), r = room * (d.size + o.size);
      if (m < r && m > 1e-3) { d.x += ((d.x - o.x) / m) * Math.min(r - m, 1.5 * dt); d.z += ((d.z - o.z) / m) * Math.min(r - m, 1.5 * dt); }
    }
    d.y += clamp(this.island.height(d.x, d.z) - d.y, -1.4 * dt, 1.4 * dt);
  }

  /** On a skerry: along its way, W, over the ground. */
  along(g, d, want, dt) {
    const W = d.way, off = ([x, z]) => Math.hypot(x - d.x, z - d.z);
    while (d.leg < W.length - 1 && off(W[d.leg]) < 0.6) d.leg++;
    const [x, z] = W[d.leg];
    this.creep(g, d, Math.atan2(d.x - x, d.z - z), want, dt, 0.36);
  }
  /** ... on which it sets out, up or down, from where it is. */
  setOut(d, W) {
    let k = 0, m = 1e9;
    W.forEach(([x, z], n) => { const e = Math.hypot(x - d.x, z - d.z); if (e < m) { m = e; k = n; } });
    d.way = W; d.leg = Math.min(k + 1, W.length - 1);
  }

  /** Down the beach and in. */
  down(g, d, dt) {
    if (d.wait > 0) { d.wait -= dt; if (d.since > 0.2) this.do(d, ACT.watch); return; }
    const [ox, oz] = g.home.out, wet = d.y < 0.20, { rock } = g.home;
    if (rock && !d.way) this.setOut(d, d.fled ? d.spot.quick : d.spot.calm);
    this.do(d, wet || d.act === ACT.slide ? ACT.slide : ACT.hump);
    const go = d.act === ACT.slide ? (d.fled ? SLIDES : 1.1) : d.fled ? FLEES : HUMP;
    if (rock) this.along(g, d, go, dt); else this.creep(g, d, Math.atan2(-ox, -oz), go, dt);
    if (d.y < -0.42 || d.t > 40) {
      this.do(d, ACT.swim); this.begin(d, 'under'); d.after = null;
      d.dash = d.fled ? this.between(5, 9) : 0; d.legs = d.fled ? 2 : 1; d.air = this.between(6, 20);
      d.to = this.out(g, d);
      if (rock) { const p = d.fled ? d.spot.exit : d.spot.off; if (this.open(d, p, 0.3)) d.to = p; d.way = null; }
    }
  }

  /** Out of the shallows, to where it can dive. */
  out(g, d) {
    const [ox, oz] = g.home.rock ? d.spot.out : g.home.out;
    for (let k = 0; k < 8; k++) { const a = Math.atan2(oz, ox) + (k ? this.between(-0.9, 0.9) : this.between(-0.4, 0.4)), r = this.between(15, 28), p = { x: d.x + Math.cos(a) * r, z: d.z + Math.sin(a) * r }; if (this.deep(p.x, p.z) > 1.2 && this.open(d, p, 0.3)) return p; }
    if (g.home.rock) return { ...d.spot.off };
    return { x: g.home.bay.x, z: g.home.bay.z };
  }

  /** Up the beach to where it lies. */
  up(g, d, dt) {
    const m = far(d, d.spot), off = turnTo(d.spot.yaw - d.yaw);
    this.do(d, ACT.hump);
    if (g.home.rock && m > 0.35 && !d.there && d.t < 90) { if (!d.way) this.setOut(d, d.spot.up ??= [...d.spot.calm].reverse()); this.along(g, d, Math.min(afraid(g) ? 1.1 : HUMP, 0.2 + m), dt); return; }
    if (m > 0.35 && !d.there && d.t < 45) { this.creep(g, d, toward(d, d.spot), Math.min(afraid(g) ? 1.1 : HUMP, 0.2 + m), dt); return; }
    d.there = true;
    if (Math.abs(off) > 0.12 && d.t < (g.home.rock ? 110 : 60)) { this.creep(g, d, d.spot.yaw, 0.05, dt); return; }
    this.rest(d);
  }

  // ------------------------------------------------------------ in the water
  /** Upright in the water, looking about. */
  hang(d) { this.begin(d, 'hang'); this.do(d, ACT.bob); d.left = this.between(13, 34); d.after = null; d.speed = 0; d.drift = this.rand() * TAU; d.eyes = null; }

  hanging(g, d, dt) {
    d.y += (0 - d.y) * (1 - Math.exp(-dt * 3.2));
    let n = null, m = NOSY;
    for (const p of this.now) {
      const e = far(p, d);
      if (e < DUCKS[p.how]) { if (d.y > -0.12) { this.duck(g, d, p); return; } }
      if (e < m) { m = e; n = p; }
    }
    d.speed += (0.1 - d.speed) * (1 - Math.exp(-dt * 1.2));
    n ??= g.bear;                                               // (from the water they watch the bear, but don't go to him)
    const face = n ? toward(d, n) : d.drift + 0.5 * Math.sin(d.t * 0.23);
    d.yaw = turnTo(d.yaw + clamp(turnTo(face - d.yaw) * 1.6, -1.3, 1.3) * dt);
    const x = d.x - Math.sin(d.drift) * d.speed * dt, z = d.z - Math.cos(d.drift) * d.speed * dt;
    if (this.deep(x, z) > 1.1) { d.x = x; d.z = z; }
    if ((d.left -= dt) < 0 && d.y > -0.12) this.dive(d);
  }

  dive(d) { this.begin(d, 'dive'); this.do(d, ACT.dive); d.y = 0; d.speed = 0; d.floor = Math.min(-this.deep(d.x, d.z) + 0.25, -0.2); d.dash = 0; d.from = null; }
  /** Under, and away from somebody. */
  duck(g, d, from) { this.dive(d); d.dash = this.between(4, 8); d.from = { x: from.x, z: from.z }; g.wary = Math.max(g.wary, 25); }

  /** The dive is over: where to? */
  under(g, d) {
    const { after, dash, from } = d;
    this.do(d, ACT.swim); d.speed = 1.2;
    if (after === 'home' && ((g.worry < 0.2 && g.wary <= 0) || (afraid(g) && g.worry < 0.9))) {
      const [ox, oz] = g.home.out, near = { x: d.spot.x, z: d.spot.z };
      if (g.home.rock) { const p = d.spot.calm.find(([x, z]) => this.deep(x, z) >= 0.48); if (p) [near.x, near.z] = p; if (!this.open(d, near, 0.38) && this.open(d, d.spot.off, 0.75) && far(d, d.spot.off) > 3) { this.begin(d, 'under'); d.after = 'home'; d.air = 0; d.legs = 1; d.to = { ...d.spot.off }; return; } }        // (round the rock first, to where it can go ashore)
      else for (let k = 0; k < 40 && this.deep(near.x, near.z) < 0.48; k++) { near.x += ox * 0.5; near.z += oz * 0.5; }
      if (this.open(d, near, 0.38)) { this.begin(d, 'home'); d.to = near; d.after = null; return; }
    }
    this.begin(d, 'under'); d.after = null; d.from = dash ? from : null;
    d.air = dash ? this.between(14, 35) : this.between(8, 32); d.legs = 1;
    d.to = this.somewhere(g, d) ?? { x: d.x, z: d.z };
  }

  /** Where it comes up next: near somebody worth a look, or anywhere in its bay. */
  somewhere(g, d) {
    const all = this.now ?? [], b = g.home.bay, out = Math.atan2(g.home.out[1], g.home.out[0]);
    const who = all.filter((p) => far(p, d) < this.K.NOSY && far(p, b) < 130 && !(d.from && far(p, d.from) < 6)), n = who.length && this.rand() < 0.6 + 0.4 * d.bold ? who.reduce((p, q) => (far(p, d) < far(q, d) ? p : q)) : null;
    let best = null, most = -1e9;
    for (let k = 0; k < 22; k++) {
      let x, z, good = this.rand() * 0.5;
      if (n) {
        const w = this.pace.get(n.id), going = n.how === 'engine', a = going && w ? Math.atan2(-w.vz, -w.vx) + this.between(-0.6, 0.6) : this.rand() * TAU;      // (behind a boat that's under way)
        const r = going ? this.between(28, 40) : n.how === 'still' ? this.between(1, 1.7) * (20 - 12.5 * g.trust * (0.5 + 0.5 * d.bold)) : this.between(20, 34);
        x = n.x + Math.cos(a) * r; z = n.z + Math.sin(a) * r;
      } else { const a = out + this.between(-1.5, 1.5), r = this.between(4, 34); x = b.x + Math.cos(a) * r; z = b.z + Math.sin(a) * r; }
      const m = Math.hypot(x - d.x, z - d.z), w = this.deep(x, z);
      if (w < 1.4 || Math.hypot(x - b.x, z - b.z) > 115) continue;
      if (all.some((p) => Math.hypot(p.x - x, p.z - z) < this.K.DUCKS[p.how] + 2)) continue;
      if (d.from) good += clamp(Math.hypot(x - d.from.x, z - d.from.z) / 30, 0, 1.6);
      if (afraid(g)) good -= Math.min(w, 12) / 3;               // the shallows
      if (g.seals.some((o) => o !== d && Math.hypot((o.to ?? o).x - x, (o.to ?? o).z - z) < 3)) good -= 1;
      good -= Math.abs(m - 18) / 40;
      if (good > most && this.open(d, { x, z }, 0.75)) { most = good; best = { x, z }; }
    }
    return best;
  }

  swimming(g, d, dt) {
    const m = far(d, d.to), home = d.mood === 'home', deep = this.deep(d.x, d.z);
    d.air -= dt; d.dash = Math.max(d.dash - dt, 0);
    if (m > 1.2) {
      const off = turnTo(toward(d, d.to) - d.yaw), most = d.dash > 0 ? 2.6 : 1.7;
      d.yaw = turnTo(d.yaw + clamp(off * 3, -most, most) * dt);
      const want = (d.dash > 0 ? DASH : CRUISE) * clamp(Math.cos(off), 0.3, 1) * (home ? 0.85 : 1) * clamp(m / 3 + 0.35, 0, 1);
      d.speed += clamp(want - d.speed, -2.5 * dt, 3 * dt);
    } else d.speed += (0.3 - d.speed) * (1 - Math.exp(-dt * 2));
    const x = d.x - Math.sin(d.yaw) * d.speed * dt, z = d.z - Math.cos(d.yaw) * d.speed * dt, there = this.deep(x, z);
    if (-there > d.y + 0.05) { d.speed *= 1 - Math.min(3 * dt, 1); d.y += 0.9 * dt; }                    // rock ahead: up and over it
    else if (there > 0.3 || there >= deep) { d.x = x; d.z = z; } else d.yaw = turnTo(d.yaw + 2.2 * dt);
    // how deep: down at first, and up again as it gets there; never into the bottom, nor out of the water
    const up = d.legs <= 1 && !home ? m * 0.75 : 99, want = home ? -HANGS - 0.35 * clamp(m / 10, 0, 1) : -clamp(Math.min(deep * 0.6, up, 7), HANGS + 0.35, 7);
    const to = clamp(want, Math.min(-deep + 0.1, -0.3), -0.3), v = clamp((to - d.y) * 1.2, -0.75 * d.speed - 0.15, 0.75 * d.speed + 0.2);
    d.y = Math.max(d.y + v * dt, Math.min(-deep + 0.05, -0.25, d.y + 1.8 * dt));
    if (home) {
      if (afraid(g) ? g.worry > 0.9 : g.worry > 0.3 || g.wary > 0) { this.begin(d, 'under'); d.air = 20; d.legs = 1; d.to = this.out(g, d); return; }
      if (m < 0.7 || (deep < 0.52 && deep > 0)) { this.begin(d, 'up'); d.there = false; this.do(d, ACT.hump); }
      else if (d.t > 60 && d.y > -1.15) this.hang(d);
      return;
    }
    if (d.after === 'home' && m < 2.2) { this.under(g, d); return; }           // round to the landing of its skerry: now ashore
    if (m < 2.2 || d.t > 45) {
      if (d.legs > 1 || (d.air > 0 && d.t < 45)) {                 // on, while its breath lasts
        d.legs = Math.max(d.legs - 1, 1);
        const p = this.somewhere(g, d);
        if (p && d.air > 0) { d.to = p; if (d.air < 14) d.air = 0; return; }
      }
      if (deep < 1.1) { d.to = this.out(g, d); d.t = 0; if (d.air > -30) return; }
      if (this.now.some((p) => far(p, d) < DUCKS[p.how]) && d.air > -25) { d.from = this.now.reduce((p, q) => (far(p, d) < far(q, d) ? p : q)); d.dash = 4; d.to = this.somewhere(g, d) ?? d.to; d.t = 0; return; }      // not right by them
      if (d.y < -1.15) { d.y += 1.3 * dt; return; }             // up to the air first
      this.hang(d);
    }
  }

  /** Those to be drawn: [{ id, kind, coat, x, y, z, yaw, act }]. t: the moment players are drawn at. */
  where(joined, t) {
    const out = [];
    if (!joined) for (const g of this.groups.values()) out.push(...g.seals);
    else for (const [id, d] of this.tracks) { const s = Net.sample(d.track, t); if (s) out.push({ id, kind: d.kind, coat: d.coat, x: s.x, y: s.y, z: s.z, yaw: s.yaw, act: s.mode }); }
    return out;
  }

  // ------------------------------------------------------------ telling friends (net.js)
  /** Those who have moved since they were last told of; once a second, all of them, and a 1 first, so that any others are gone. */
  tell() {
    const r = (v) => Math.round(v * 100) / 100, now = this.clock(), all = (this.tellAll = (this.tellAll + 1) % 15) === 1 || now - this.toldAll > 1000, out = [all ? 1 : 0];
    if (all) { this.told.clear(); this.toldAll = now; this.tellAll = 1; }
    for (const g of this.groups.values()) for (const d of g.seals) {
      const s = [d.id, this.K.KINDS.indexOf(d.kind) * this.K.COATS.length + this.K.COATS.indexOf(d.coat), r(d.x), r(d.y), r(d.z), r(d.yaw), d.act], is = s.join();
      if (this.told.get(d.id) === is) continue;
      this.told.set(d.id, is); out.push(s);
    }
    return out.length > 1 || all ? out : undefined;
  }

  hear(t, that) {
    if (!Array.isArray(that)) return;
    const [all, ...list] = that, here = new Set();
    for (const [id, look, x, y, z, yaw, mode] of list) {
      const kind = this.K.KINDS[Math.floor(look / this.K.COATS.length)], coat = this.K.COATS[look % this.K.COATS.length];
      if (typeof id !== 'string' || !kind || !coat || !this.K.ACTS[mode] || ![x, y, z, yaw].every(Number.isFinite)) continue;
      here.add(id);
      let d = this.tracks.get(id);
      if (!d) this.tracks.set(id, (d = { kind, coat, track: [] }));
      const last = d.track.at(-1);
      if (last && Math.hypot(x - last.x, z - last.z) > 25) d.track = [];                       // put somewhere else: not to be seen flying there
      else if (last && t - last.t > 0.2) push(d.track, { ...last, t: t - 1 / 15 });            // it stayed where it was until now
      push(d.track, { t, x, y, z, yaw, mode });
    }
    if (all) for (const id of this.tracks.keys()) if (!here.has(id)) this.tracks.delete(id);
  }

  // ------------------------------------------------------------ as one of the parts the host decides about (main.js)
  answer() {}                           // nobody can ask anything of them
  apply() {}
  save() { return null; }               // their beach is the seed's, and the rest is soon forgotten
  load() {}
  snapshot() { return null; }           // where they are comes 15 times a second anyway
  restore() { this.groups.clear(); this.scared.clear(); this.tracks.clear(); this.told.clear(); }
}
