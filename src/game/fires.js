// Campfires: building them, feeding them, how they burn down, and lighting a cold one again.
//
// The same arrangement as the things on the ground (loose.js): a player asks, the host decides, and
// everyone applies what the host says. The wood leaves the player's pack when they ask, and comes
// back if the answer is no. Everyone burns the fuel down for themselves at the same rate; only the
// host says when a fire has gone out.
//
//   asks     { t: 'build', x, z, rot, wood, y }  wood: [{ item, n }]; y: only in a cave, how high its floor is there
//            { t: 'feed', id, wood }             also lights a cold fire again, given enough kindling
//   events   { t: 'fire', fire }                 a new one
//            { t: 'fed', id, fuel, item }        how much it has now (item: what went on last)
//            { t: 'out', id }  { t: 'cleared', id }  burnt out; the ring itself gone
//            { t: 'back', wood, why }            to the one who asked: no, and here's your wood
import { caveFloor, caveSpot } from './caving.js';
import { ITEMS, isItem } from './items.js';
import { nextAfter, nums, sound } from './save.js';
import { inMouth } from '../world/caveSites.js';

// Sticks and driftwood lie about everywhere, so they are for lighting a fire and logs are for keeping it going.
export const STICKS = 5, STICKS_AGAIN = 3;          // to build and light a fire, and to light a cold one; or other kindling worth as much
export const BUILD = STICKS * ITEMS.stick.fuel, RELIGHT = STICKS_AGAIN * ITEMS.stick.fuel;      // that as fuel (ITEMS[…].fuel)
export const MAX_FUEL = 24;
export const HOURS_EACH = 1.5;          // in-game hours 1 of fuel burns: a log lasts six (six minutes of play), driftwood 1.5, a stick 0.75
export const RING = 0.95;               // m: the ring of stones, to its outside
const APART = 5;                        // m between fires
const SINGE = 1;                        // m from a fire's middle to an ATV or a boat
const LEVEL = 0.5;                      // m the ground may rise across the ring
const SNUG = 0.8, WADE = 0.12;          // m: in a cave there's less room, so its stones may touch the rock, and stand in this much water
const ROOF = 2.3;                       // m of air a fire wants over it, in a cave
const STOREY = 3;                       // m: further up or down than this is another place altogether (the hill over a cave)
const MAX_FIRES = 40;
const CLEAR_DAYS = 2, CLEAR_FROM = 60;  // a cold ring is gone after this long, once nobody is this near (m)

const worth = (wood) => wood.reduce((n, w) => n + ITEMS[w.item].fuel * w.n, 0);

/** Kindling from a pack worth at least `need`, as [{ item, n }], or null: plainest wood first. */
export function kindling(pack, need) {
  const out = [];
  for (const item of Object.keys(ITEMS).filter((id) => ITEMS[id].kindling).sort((a, b) => ITEMS[a].fuel - ITEMS[b].fuel)) {
    const n = Math.min(pack.count(item), Math.ceil(need / ITEMS[item].fuel));
    if (n > 0) { out.push({ item, n }); need -= n * ITEMS[item].fuel; }
    if (need <= 0) return out;
  }
  return null;
}

export class Fires {
  /** net: as for Loose (loose.js). people(): where everyone is (asked of the host only).
   *  spill(item, n): put down wood that has no room in the pack. nearTent(x, z): would sparks reach one?
   *  vehicles(): the room ATVs and boats take up, [{ x, z, r, kind }]. caves(): world/caves.js, once there are any. */
  constructor({ island, pack, net, people, spill, nearTent = () => false, vehicles = () => [], caves = () => null }) {
    Object.assign(this, { island, pack, net, people, spill, nearTent, vehicles, caves });
    this.all = new Map();       // 'f3' → { id, x, y, z, rot, fuel, lit, cold (days since it went out), cave (true: it's in one, on its floor at y) }
    this.next = 1;
    this.checkIn = 0;
    this.own = null;            // your own island's fires, while you're in someone else's game
    this.onChange = () => {};   // a fire came, went, was lit or went out
    this.onFed = () => {};      // (fire, item)
    this.onBack = () => {};     // (why)
    this.keep = () => false;    // (id): is something cooking at it, so that it mustn't be cleared away? (cooking.js)
  }

  /** What a fire stands on, or would: { height(x, z) }. */
  bed(f) { return f.cave ? caveFloor(this.caves(), f.y) : this.island; }

  /** Is there a fire too close to (x, y, z)? cave: is that in one? */
  crowded(x, y, z, cave = false) { for (const f of this.all.values()) if (Math.hypot(f.x - x, f.z - z) < APART && (!(cave || f.cave) || Math.abs(f.y - y) < STOREY)) return true; return false; }

  /** Why a fire can't go here in a cave, or null if it can: y, about how high the floor is. */
  refuseIn(x, z, y) {
    const caves = this.caves(), at = caveSpot(caves, x, y, z);
    if (!at) return 'wall';
    let lo = at.y, hi = at.y, wet = at.wet;
    for (let k = 0; k < 17; k++) {
      const r = k ? SNUG : 0, a = k * 0.3927, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, s = caveSpot(caves, px, at.y, pz);
      if (s?.mouth) return 'cave';
      if (!s || caves.solid(px, s.y + 0.6, pz)) return 'wall';
      wet ||= s.wet && s.deep > WADE; lo = Math.min(lo, s.y); hi = Math.max(hi, s.y);
    }
    if (wet) return 'wet';
    if (hi - lo > LEVEL) return 'steep';
    if (caves.roof(x, at.y + 0.3, z) - at.y < ROOF) return 'low';
    return this.crowded(x, at.y, z, true) ? 'near' : null;
  }

  /** Why a fire can't go here, or null if it can. y: only in a cave. */
  refuse(x, z, y) {
    if (y !== undefined) return this.refuseIn(x, z, y);
    const isl = this.island;
    if (isl.mouths && inMouth(isl.mouths, x, z)) return 'cave';
    let lo = 1e9, hi = -1e9;
    for (let k = 0; k < 9; k++) {
      const r = k ? RING : 0, a = k * 0.7854, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      const s = isl.sample(px, pz);
      if (s.h < 0.5 || s.water.depth > -0.12) return 'wet';
      lo = Math.min(lo, s.h); hi = Math.max(hi, s.h);
    }
    if (hi - lo > LEVEL) return 'steep';
    if (this.crowded(x, isl.height(x, z), z)) return 'near';
    if (this.nearTent(x, z)) return 'tent';
    return this.vehicles().find((v) => Math.hypot(v.x - x, v.z - z) < v.r + SINGE)?.kind ?? null;
  }

  // ------------------------------------------------------------ the player asks
  /** False if there isn't the kindling for it. */
  build(x, z, rot, y) {
    const wood = this.take(kindling(this.pack, BUILD));
    if (wood) this.net.request({ t: 'build', x, z, rot, wood, ...(y !== undefined && { y }) });
    return !!wood;
  }

  /** Put one of this item on; a cold fire takes a handful of kindling instead. False: not enough of it. */
  feed(id, item) {
    const f = this.all.get(id);
    if (!f) return false;
    const wood = this.take(f.lit ? (this.pack.count(item) ? [{ item, n: 1 }] : null) : kindling(this.pack, RELIGHT));
    if (wood) this.net.request({ t: 'feed', id, wood });
    return !!wood;
  }

  take(wood) {
    for (const w of wood ?? []) {
      let n = w.n;
      for (let k = this.pack.slots.length - 1; k >= 0 && n > 0; k--) if (this.pack.slots[k]?.item === w.item) n -= this.pack.takeFrom(k, n).n;
    }
    return wood;
  }

  // ------------------------------------------------------------ the host answers
  answer(from, m) {
    const wood = m?.wood;
    if (!Array.isArray(wood) || !wood.length || wood.length > 4) return;
    if (!wood.every((w) => isItem(w?.item) && ITEMS[w.item].fuel && Number.isInteger(w.n) && w.n > 0 && w.n <= MAX_FUEL)) return;
    const no = (why) => this.net.event({ t: 'back', wood, why }, from);
    const lights = wood.every((w) => ITEMS[w.item].kindling);
    if (m.t === 'build') {
      const cave = m.y !== undefined;
      if (![m.x, m.z, m.rot, ...(cave ? [m.y] : [])].every(Number.isFinite)) return;
      if (!lights || worth(wood) < BUILD) return no('kindling');
      const why = this.refuse(m.x, m.z, m.y);
      if (why) return no(why);
      if (this.all.size >= MAX_FIRES) {
        const all = [...this.all.values()], old = all.find((f) => !f.lit && !this.keep(f.id)) ?? all.find((f) => !this.keep(f.id)) ?? all[0];
        this.net.event({ t: 'cleared', id: old.id });
      }
      const round = (v) => Math.round(v * 1000) / 1000, y = cave ? caveSpot(this.caves(), m.x, m.y, m.z).y : this.island.height(m.x, m.z);
      this.net.event({ t: 'fire', fire: { id: `f${this.next++}`, x: round(m.x), y: round(y), z: round(m.z), rot: round(m.rot), fuel: worth(wood), lit: true, ...(cave && { cave }) } });
    } else if (m.t === 'feed') {
      const f = this.all.get(m.id);
      if (!f) return no('gone');
      if (!f.lit && (!lights || worth(wood) < RELIGHT)) return no('kindling');
      if (f.fuel + worth(wood) > MAX_FUEL + 1) return no('full');
      this.net.event({ t: 'fed', id: f.id, fuel: Math.min(f.fuel + worth(wood), MAX_FUEL), item: wood[wood.length - 1].item });
    }
  }

  /** Everyone: burn down. Host: say what has gone out, and clear away old cold rings. */
  update(dt, dayMinutes, deciding) {
    const days = dt / (dayMinutes * 60);
    for (const f of this.all.values()) {
      if (f.lit) f.fuel = Math.max(0, f.fuel - (days * 24) / HOURS_EACH);
      else f.cold = (f.cold ?? 0) + days;
    }
    if (!deciding) return;
    for (const f of [...this.all.values()]) if (f.lit && f.fuel <= 0) this.net.event({ t: 'out', id: f.id });
    this.checkIn -= dt;
    if (this.checkIn > 0) return;
    this.checkIn = 5;
    const people = this.people();
    for (const f of [...this.all.values()]) {
      if (!f.lit && f.cold > CLEAR_DAYS && !this.keep(f.id) && people.every((p) => Math.hypot(p.x - f.x, p.z - f.z) > CLEAR_FROM)) this.net.event({ t: 'cleared', id: f.id });
    }
  }

  // ------------------------------------------------------------ everyone applies
  apply(e) {
    if (e.t === 'back') {
      for (const w of e.wood) {
        const over = this.pack.add(w.item, w.n);
        if (over) this.spill(w.item, over);
      }
      this.onBack(e.why);
      return;
    }
    if (e.t === 'fire') { this.all.set(e.fire.id, e.fire); this.onFed(e.fire, null); } else if (e.t === 'cleared') this.all.delete(e.id);
    else {
      const f = this.all.get(e.id);
      if (!f) return;
      if (e.t === 'out') { f.lit = false; f.fuel = 0; f.cold = 0; }
      else if (e.t === 'fed') { f.lit = true; f.fuel = e.fuel; this.onFed(f, e.item); }
    }
    this.onChange();
  }

  // ------------------------------------------------------------ keeping it (save.js)
  save() { return [...this.all.values()].map(({ id, x, y, z, rot, fuel, lit, cold = 0, cave }) => ({ id, x, z, rot, fuel: Math.round(fuel * 1000) / 1000, lit, cold: Math.round(cold * 1000) / 1000, ...(cave && { y, cave }) })); }

  load(s) {
    const all = sound(s, (f) => /^f\d+$/.test(f.id) && nums(f.x, f.z, f.rot, f.fuel, f.cold) && (!f.cave || nums(f.y)));
    this.all = new Map(all.map(({ id, x, y, z, rot, fuel, lit, cold, cave }) => [id, { id, x, y: cave ? y : this.island.height(x, z), z, rot, fuel: Math.min(Math.max(fuel, 0), MAX_FUEL), lit: !!lit, cold, ...(cave && { cave: true }) }]));
    this.next = nextAfter(this.all.keys());
    this.onChange();
  }

  // ------------------------------------------------------------ joining and leaving
  snapshot() { return [...this.all.values()].map(({ id, x, y, z, rot, fuel, lit, cave }) => ({ id, x, y, z, rot, fuel, lit, ...(cave && { cave }) })); }

  /** Take on the host's fires when joining; with null, go back to your own. */
  restore(s) {
    if (s) {
      this.own ??= this.all;
      this.all = new Map(s.map((f) => [f.id, f]));
    } else if (this.own) { this.all = this.own; this.own = null; }
    this.onChange();
  }
}
