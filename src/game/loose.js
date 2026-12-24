// Things lying on the ground that can be picked up: the wood the island grows (src/world/wood.js)
// and whatever players have dropped.
//
// The host decides. Where the wood grows comes from the seed, so the host only keeps what has changed:
// which pieces are gone, and what lies dropped. A player *asks* to take or drop something, and the
// host answers with events everyone applies. So two people can't both get the same log.
//
//   asks     { t: 'take', id, n }        up to n of it       { t: 'drop', item, n, x, z, rot, y }  y: only in a cave, about how high its floor is
//   events   { t: 'gone', id, left }     left: what still lies there (a dropped stack)
//            { t: 'got', item, n }       to the one who asked   { t: 'missed' }  someone was quicker
//            { t: 'lies', drop }         a new dropped stack    { t: 'grown', ids }  wood grown back
import { nearest } from './ashore.js';
import { caveFloor, caveSpot } from './caving.js';
import { ITEMS, isItem } from './items.js';
import { nextAfter, nums, sound } from './save.js';
import { inMouth } from '../world/caveSites.js';
import { WOOD, WOOD_CELL, woodAt, lie } from '../world/wood.js';

const REGROW_DAYS = 2;          // in-game days until a piece grows back...
const REGROW_CLEAR = 60;        // ...as long as nobody is this near (m), so it never appears in front of you
const MAX_DROPS = 400;          // past this the oldest dropped stack goes
const ANSWER_TIME = 4;          // s to wait for the host before asking again is allowed

export class Loose {
  /** net: { request(m), event(m, to) }. event() must apply on the host at once, before its next answer,
   *  or two people asking together could both be given the same thing.
   * people(): where everyone is, [{ x, z }] (asked of the host only). caves(): world/caves.js, once there are any */
  constructor({ island, pack, net, people, caves = () => null }) {
    Object.assign(this, { island, pack, net, people, caves });
    this.gone = new Map();      // 'i,j' → the day it was taken
    this.drops = new Map();     // 'd3' → { id, item, n, x, y, z, rot, pitch, cave (true: it's in one) }
    this.days = 0;              // in-game days passed, whether or not the sky is moving
    this.nextDrop = 1;
    this.asking = 0;            // s left to wait for an answer
    this.checkIn = 0;
    this.own = null;            // your own island's state, kept while you're in someone else's game
    this.onChange = () => {};   // something on the ground changed
    this.onGot = () => {};      // (item, n) went into the pack
    this.onMissed = () => {};
  }

  /** What lies under this name now, or null. */
  find(id) {
    if (typeof id !== 'string') return null;
    if (id[0] === 'd') return this.drops.get(id) ?? null;
    if (this.gone.has(id) || !/^-?\d{1,5},-?\d{1,5}$/.test(id)) return null;
    const [i, j] = id.split(',').map(Number);
    if (`${i},${j}` !== id) return null;                    // "-0,1" and "01,1" are other names for the same piece
    const w = woodAt(this.island, i, j);
    return w && { ...w, id, item: WOOD[w.kind], n: 1 };
  }

  // ------------------------------------------------------------ the player asks
  take(id, item) {
    if (this.asking > 0) return;
    const n = this.pack.room(item);
    if (!n) return;
    this.asking = ANSWER_TIME;
    this.net.request({ t: 'take', id, n });
  }

  /** Why nothing can be put down here, or null: 'cave' (in a mouth), 'wet', or 'wall'. y: only in a cave. */
  refuse(x, z, y) {
    if (y === undefined) return this.island.mouths && inMouth(this.island.mouths, x, z) ? 'cave' : this.dry(x, z) ? null : 'wet';
    const s = caveSpot(this.caves(), x, y, z);
    return !s ? 'wall' : s.mouth ? 'cave' : s.wet ? 'wet' : null;
  }

  /** Drop n from a slot of the pack at (x, z). False if nothing can be put down there. */
  drop(slot, n, x, z, rot, y) {
    if (this.refuse(x, z, y)) return false;
    const out = this.pack.takeFrom(slot, n);
    if (out) this.net.request({ t: 'drop', ...out, x, z, rot, ...(y !== undefined && { y }) });
    return true;
  }

  /** Lay one down as the ground is where it's been put. */
  settle(d) { Object.assign(d, lie(d.cave ? caveFloor(this.caves(), d.y) : this.island, d.x, d.z, d.rot)); }

  /** Where something put down at (x, z) comes to lie: { x, z, y, cave }. It isn't always for the player to choose (a pack too full, wood that
   *  comes back), and it's never lost: if it can't be there, it's as near as can be. */
  rest(x, z, y) {
    const caves = this.caves(), under = y !== undefined && !!caves?.inside(x, y + 0.05, z);
    if (under) {
      const w = caves.water(x, z), from = w === null ? y : Math.max(y, w);                      // (a swimmer's feet are well below the bank)
      const to = nearest(x, z, (a, b) => !this.refuse(a, b, from), 0, 25);
      if (to) return { ...to, y: caveSpot(caves, to.x, from, to.z).y, cave: true };
    }
    if (!under && this.refuse(x, z) !== 'cave') return { x, z };
    // out before a mouth: on the level there, and not up on the hill over it
    const level = y ?? this.island.height(x, z), ok = (a, b) => !this.refuse(a, b);
    return nearest(x, z, (a, b) => ok(a, b) && Math.abs(this.island.height(a, b) - level) < 2, 0, 40) ?? nearest(x, z, ok) ?? { x, z };
  }

  dry(x, z) { const s = this.island.sample(x, z); return s.h > 0.15 && s.water.depth < 0.05; }

  // ------------------------------------------------------------ the host answers
  answer(from, m) {
    if (m?.t === 'take') {
      const it = this.find(m.id);
      const n = it && Number.isInteger(m.n) ? Math.min(it.n, m.n) : 0;
      if (n < 1) { this.net.event({ t: 'missed' }, from); return; }
      this.net.event({ t: 'gone', id: it.id, left: it.n - n });
      this.net.event({ t: 'got', item: it.item, n }, from);
    } else if (m?.t === 'drop') {
      if (!isItem(m.item) || !Number.isInteger(m.n) || m.n < 1 || m.n > ITEMS[m.item].stack) return;
      if (![m.x, m.z, m.rot, m.y ?? 0].every(Number.isFinite)) return;
      const round = (v) => Math.round(v * 1000) / 1000, at = { ...this.rest(m.x, m.z, m.y ?? undefined), rot: m.rot };
      this.settle(at);
      if (this.drops.size >= MAX_DROPS) this.net.event({ t: 'gone', id: this.drops.keys().next().value, left: 0 });
      const drop = { id: `d${this.nextDrop++}`, item: m.item, n: m.n, x: round(at.x), y: round(at.y), z: round(at.z), rot: round(m.rot), pitch: round(at.pitch), ...(at.cave && { cave: true }) };
      this.net.event({ t: 'lies', drop });
    }
  }

  /** Host (or alone), now and then: wood grows back where nobody is looking. */
  update(dt, dayMinutes, deciding) {
    this.days += dt / (dayMinutes * 60);
    this.asking = Math.max(0, this.asking - dt);
    this.checkIn -= dt;
    if (!deciding || this.checkIn > 0) return;
    this.checkIn = 5;
    const people = this.people(), ids = [];
    for (const [id, day] of this.gone) {
      if (this.days - day < REGROW_DAYS) break;             // in the order they were taken
      const [i, j] = id.split(',').map((v) => (Number(v) + 0.5) * WOOD_CELL);
      if (people.every((p) => Math.hypot(p.x - i, p.z - j) > REGROW_CLEAR)) ids.push(id);
    }
    if (ids.length) this.net.event({ t: 'grown', ids });
  }

  // ------------------------------------------------------------ everyone applies
  apply(e) {
    if (e.t === 'gone') {
      const drop = this.drops.get(e.id);
      if (!drop) this.gone.set(e.id, this.days);
      else if (e.left > 0) drop.n = e.left;
      else this.drops.delete(e.id);
    } else if (e.t === 'lies') this.drops.set(e.drop.id, e.drop);
    else if (e.t === 'grown') e.ids.forEach((id) => this.gone.delete(id));
    else if (e.t === 'got') {
      this.asking = 0;
      const over = this.pack.add(e.item, e.n);              // the pack filled up while we waited: put the rest back
      if (over) this.net.request({ t: 'drop', item: e.item, n: over, ...this.spot() });
      this.onGot(e.item, e.n - over);
      return;
    } else if (e.t === 'missed') { this.asking = 0; this.onMissed(); return; }
    this.onChange();
  }

  /** Where to put something down when nobody chose: at the player's feet, with a y in a cave. Set by the game. */
  spot() { return { x: 0, z: 0, rot: 0 }; }

  // ------------------------------------------------------------ keeping it (save.js)
  save() {
    const age = (day) => Math.round((this.days - day) * 1000) / 1000;
    return { gone: [...this.gone].map(([id, day]) => [id, age(day)]), drops: [...this.drops.values()].map(({ id, item, n, x, y, z, rot, cave }) => ({ id, item, n, x, z, rot, ...(cave && { y, cave }) })) };
  }

  load(s) {
    this.gone = new Map(sound(s.gone, ([id, age]) => /^-?\d{1,5},-?\d{1,5}$/.test(id) && nums(age)).map(([id, age]) => [id, this.days - age]));
    const drops = sound(s.drops, (d) => /^d\d+$/.test(d.id) && isItem(d.item) && Number.isInteger(d.n) && d.n > 0 && nums(d.x, d.z, d.rot) && (!d.cave || nums(d.y)));
    this.drops = new Map(drops.map(({ id, item, n, x, y, z, rot, cave }) => [id, { id, item, n: Math.min(n, ITEMS[item].stack), x, z, rot, ...(cave && { y, cave: true }) }]));
    for (const d of this.drops.values()) this.settle(d);      // on the ground as it lies now
    this.nextDrop = nextAfter(this.drops.keys());
    this.onChange();
  }

  // ------------------------------------------------------------ joining and leaving
  snapshot() { return { gone: [...this.gone.keys()], drops: [...this.drops.values()] }; }

  /** Take on the host's ground when joining; with null, go back to your own. */
  restore(s) {
    this.asking = 0;
    if (s) {
      this.own ??= { gone: this.gone, drops: this.drops };
      this.gone = new Map(s.gone.map((id) => [id, this.days]));
      this.drops = new Map(s.drops.map((d) => [d.id, d]));
    } else if (this.own) {
      ({ gone: this.gone, drops: this.drops } = this.own);
      this.own = null;
    }
    this.onChange();
  }
}
