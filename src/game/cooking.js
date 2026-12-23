// Cooking over the campfires (fires.js), and helping yourself: the rules.
//
// A fish goes on a sharpened stick, stuck in the ground outside the ring and leaning in over the flames: up to SPOTS round
// one fire. It cooks for as long as the fire burns, is golden for a good while, and then slowly chars; it can be eaten all the
// same. It stays there on its stick, HELPINGS to a fish, and anyone may take one. Nothing you caught is ever lost: a fire with
// fish at it isn't cleared away (Fires.keep), and off a cold one a raw fish can be taken back.
//
// The same arrangement as the fires: a player asks, the host decides, everyone applies. The fish leaves the pack as they ask,
// and comes back if the answer is no. Everyone cooks for themselves at the same rate, but it's
// done when the host says so: a guest whose browser has been asleep is behind.
//
//   asks     { t: 'put', fire, item, side }     side: the way round the ring they'd like it, radians in the world
//            { t: 'help', id }                  a helping, please
//            { t: 'take', id }                  a raw one back, off a cold fire
//   events   { t: 'on', fish }                  a new one: { id, fire, spot, item, done, left, bones }
//            { t: 'ready', id }                 just cooked
//            { t: 'helped', id, left, done, by }
//            { t: 'off', id }                   gone: taken back, or the bones cleared away
//            { t: 'back', item, why }           to the one who asked: your fish (why: null if you asked for it)
//            { t: 'sorry', why }                to the one who asked for a helping: 'gone' or 'raw'
import { ITEMS, isItem } from './items.js';
import { nextAfter, nums, sound } from './save.js';

export const SPOTS = 4, HELPINGS = 4;
// in-game hours over a burning fire (at 24 minutes a day, minutes of play)
export const DONE = 1.5;                // till it's cooked
export const GOLDEN = 4.5;              // till it begins to char
export const CHARRED = 6;               // till it's black all over
const BONES = 1;                        // the bones stay on the stick this long
export const EAT = 6, BITES = [1.25, 2.95, 4.65];       // s to eat a helping, and when it's bitten (blender/hiker_moves.py)
export const LIFT = 1.1, LASTS = 240;   // how much faster you run and swim with a helping inside you, and for how long (s)
const PLANTED = 1.03;                   // m from the middle of the fire that a stick goes into the ground
export const LEAN = 0.80;               // radians a stick leans in from upright
const COMPANY = 120;                    // s after a helping that you still count as having eaten together

const clamp = (x, a = 0, b = 1) => Math.min(Math.max(x, a), b);

/** How brown a fish is, and how black, each 0..1. */
export const browned = (done) => clamp(done / DONE);
export const blackened = (done) => clamp((done - GOLDEN) / (CHARRED - GOLDEN));

/** Where a spot round a fire is: { a (the way out to it), x, z } of the foot of the stick. */
export function spotAt(fire, spot) {
  const a = fire.rot + Math.PI / 4 + (spot * Math.PI * 2) / SPOTS;
  return { a, x: fire.x + Math.cos(a) * PLANTED, z: fire.z + Math.sin(a) * PLANTED };
}

const apart = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

export class Cooking {
  /** net: as for Loose (loose.js). spill(item, n): put down a fish that has no room in the pack. */
  constructor({ fires, pack, net, spill }) {
    Object.assign(this, { fires, pack, net, spill });
    this.all = new Map();               // 'c3' → { id, fire, spot, item, done, left, bones }
    this.next = 1;
    this.own = null;                    // your own island's, while you're in someone else's game
    this.table = [];                    // who has had a helping where lately: { by, fire, s (since) }
    this.onPut = () => {};              // (fish)
    this.onHelped = () => {};           // (fish, by)
    this.onReady = () => {};            // (fish) just cooked
    this.onBack = () => {};             // (item, why)
    this.onSorry = () => {};            // (why)
    fires.keep = (id) => this.at(id).length > 0;
  }

  /** What's round a fire. */
  at(fire) { return [...this.all.values()].filter((c) => c.fire === fire); }

  /** The free spot (or one with only bones left) nearest that way round a fire, or null. */
  free(fire, side = 0) {
    const f = this.fires.all.get(fire);
    if (!f) return null;
    const taken = new Set(this.at(fire).filter((c) => c.left > 0).map((c) => c.spot));
    let best = null;
    for (let k = 0; k < SPOTS; k++) if (!taken.has(k)) { const off = apart(spotAt(f, k).a, side); if (!best || off < best.off - 1e-9) best = { k, off }; }
    return best && best.k;
  }

  // ------------------------------------------------------------ the player asks
  /** One fish from the pack onto a fire. False: none, no room round it, or it isn't burning. */
  put(fire, item, side) {
    if (!this.fires.all.get(fire)?.lit || this.free(fire) === null || !this.pack.count(item)) return false;
    this.fires.take([{ item, n: 1 }]);
    this.net.request({ t: 'put', fire, item, side });
    return true;
  }

  help(id) { this.net.request({ t: 'help', id }); }
  takeBack(id) { this.net.request({ t: 'take', id }); }

  // ------------------------------------------------------------ the host answers
  answer(from, m) {
    if (m?.t === 'put') {
      if (!isItem(m.item) || !ITEMS[m.item].fish || !Number.isFinite(m.side)) return;
      const f = this.fires.all.get(m.fire), spot = f?.lit ? this.free(m.fire, m.side) : null;
      if (spot === null) { this.net.event({ t: 'back', item: m.item, why: !f ? 'gone' : f.lit ? 'full' : 'out' }, from); return; }
      const bones = this.at(m.fire).find((c) => c.spot === spot);
      if (bones) this.net.event({ t: 'off', id: bones.id });
      this.net.event({ t: 'on', fish: { id: `c${this.next++}`, fire: m.fire, spot, item: m.item, done: 0, left: HELPINGS, bones: 0 } });
    } else if (m?.t === 'help') {
      const c = this.all.get(m.id);
      if (!c || c.left < 1) { this.net.event({ t: 'sorry', why: 'gone' }, from); return; }
      if (c.done < DONE) { this.net.event({ t: 'sorry', why: 'raw' }, from); return; }
      this.net.event({ t: 'helped', id: c.id, left: c.left - 1, done: c.done, by: from });
    } else if (m?.t === 'take') {
      const c = this.all.get(m.id);
      if (!c || c.left < HELPINGS || c.done >= DONE || this.fires.all.get(c.fire)?.lit) return;
      this.net.event({ t: 'off', id: c.id });
      this.net.event({ t: 'back', item: c.item, why: null }, from);
    }
  }

  /** Everyone: cook. Host: clear the bones away. */
  update(dt, dayMinutes, deciding) {
    const hours = (dt * 24) / (dayMinutes * 60);
    for (const e of this.table) e.s += dt;
    this.table = this.table.filter((e) => e.s < COMPANY);
    for (const c of [...this.all.values()]) {
      const f = this.fires.all.get(c.fire);
      if (!f) { this.all.delete(c.id); continue; }
      if (c.left < 1) { c.bones += hours; if (deciding && c.bones > BONES) this.net.event({ t: 'off', id: c.id }); continue; }
      if (!f.lit) continue;
      if (c.done >= DONE) c.done = Math.min(c.done + hours, CHARRED);
      else if (c.done + hours < DONE) c.done += hours;
      else if (deciding) this.net.event({ t: 'ready', id: c.id });
    }
  }

  // ------------------------------------------------------------ everyone applies
  apply(e) {
    if (e.t === 'on') { const c = { ...e.fish }; this.all.set(c.id, c); this.onPut(c); }
    else if (e.t === 'ready') { const c = this.all.get(e.id); if (c && c.done < DONE) { c.done = DONE; this.onReady(c); } }
    else if (e.t === 'helped') {
      const c = this.all.get(e.id);
      if (!c) return;
      c.left = e.left; c.done = e.done; c.bones = 0;
      this.table.push({ by: e.by, fire: c.fire, s: 0 });
      this.onHelped(c, e.by);
    } else if (e.t === 'off') this.all.delete(e.id);
    else if (e.t === 'back') {
      if (this.pack.add(e.item, 1)) this.spill(e.item, 1);
      this.onBack(e.item, e.why);
    } else if (e.t === 'sorry') this.onSorry(e.why);
  }

  /** Who else has eaten at a fire lately. */
  company(fire, me) { return [...new Set(this.table.filter((e) => e.fire === fire && e.by !== me).map((e) => e.by))]; }

  // ------------------------------------------------------------ keeping it (save.js); the fires must be loaded first
  save() { const r = (v) => Math.round(v * 1000) / 1000; return [...this.all.values()].map(({ id, fire, spot, item, done, left, bones }) => ({ id, fire, spot, item, done: r(done), left, bones: r(bones) })); }

  load(s) {
    const taken = new Set();
    const all = sound(s, (c) => /^c\d+$/.test(c.id) && this.fires.all.has(c.fire) && isItem(c.item) && ITEMS[c.item].fish && Number.isInteger(c.spot) && c.spot >= 0 && c.spot < SPOTS
      && Number.isInteger(c.left) && c.left >= 0 && c.left <= HELPINGS && nums(c.done, c.bones) && !taken.has(`${c.fire} ${c.spot}`) && taken.add(`${c.fire} ${c.spot}`));
    this.all = new Map(all.map(({ id, fire, spot, item, done, left, bones }) => [id, { id, fire, spot, item, done: clamp(done, 0, CHARRED), left, bones: Math.max(bones, 0) }]));
    this.next = nextAfter(this.all.keys());
  }

  // ------------------------------------------------------------ joining and leaving
  snapshot() { return [...this.all.values()]; }

  /** Take on the host's when joining; with null, go back to your own. */
  restore(s) {
    this.table = [];
    if (s) { this.own ??= this.all; this.all = new Map(s.map((c) => [c.id, { ...c }])); }
    else if (this.own) { this.all = this.own; this.own = null; }
  }
}
