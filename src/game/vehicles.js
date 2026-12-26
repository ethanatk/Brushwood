// Vehicles: each player has an ATV, with one seat, a boat, with three: the helm and two benches, and a canoe, with two:
// the stern, where it's steered from, and the bow. Each stands
// where its owner last put it (V, the vehicle menu: rides.js); anyone may ride one that has room. The host decides who
// gets which seat, so two people can't both be in one.
//
// The same arrangement as tents, fires and loose wood: a player asks, the host decides, everyone applies it.
// Where a moving one is isn't sent here: it is where whoever is driving it says they are (net.js, modes 'atv', 'boat' and 'canoe').
//
//   asks     { t: 'bring', kind, x, z, rot }     yours of that kind, to stand here
//            { t: 'on', id, x, z }               from where the player stands: the driver's seat if it's free, else a free one
//            { t: 'helm', id }                   from a bench to the helm: empty, or (a boat's) its driver fishing, who gets the bench
//            { t: 'off', id, x, z, rot }         leaving it: here, if driving it
//   events   { t: 'here', v }                    { id, kind, x, z, rot, owner, name, by, crew }: it has come, or moved
//            { t: 'on', id, by, seat }           seat 0 is the driver's; 1, 2 the boat's benches; 1 the canoe's bow
//            { t: 'helm', id, by, was, seat }    was: who had it, if anyone, now in that seat
//            { t: 'off', id, x, z, rot, by }  { t: 'gone', id }
//            { t: 'no', why }                    to the one who asked
//
// by is whoever is driving it, or null; crew, those sitting in it (a boat's benches, a canoe's bow), each an id or null.
// rot: it faces (-sin rot, -cos rot), as players do.
import { nextAfter, nums, sound } from './save.js';
import { inMouth } from '../world/caveSites.js';
import { ROCK_CELL, TREE_CELL, rockAt, treeAt, trunk } from '../world/trees.js';
import { lie } from './drive.js';
import { unfit } from './boat.js';
import { unfit as unfitCanoe } from './canoe.js';
import { ROCK } from '../world/rapids.js';

export const KINDS = { atv: { seats: 1, name: 'ATV' }, boat: { seats: 3, name: 'boat' }, canoe: { seats: 2, name: 'canoe' } };
const FLOATS = { boat: { unfit, trees: 2.0 }, canoe: { unfit: unfitCanoe, trees: 1.7 } };       // why one can't float there; and m to keep a tree from its middle
const SLOPE = 0.42;                     // how steep it can be left standing for an ATV (rise over run)
const REACH = { atv: 4.5, boat: 6, canoe: 6 };    // m: no getting on from further off
const APART = { atv: 2.5, boat: 3.6, canoe: 2.6 };  // m between the middles of two
const BULK = { atv: { r: 0.6, at: [-0.45, 0.45] }, boat: { r: 0.85, at: [-1.3, -0.45, 0.45, 1.3] }, canoe: { r: 0.5, at: [-1.95, -1.2, -0.4, 0.4, 1.2, 1.95] } };      // m: the room one takes up, as circles along it
const round = (v) => Math.round(v * 1000) / 1000;

export class Vehicles {
  /** net, me, nameOf: as for Tents (tents.js). here(id): are they in the game? driverAt(id, kind): { x, z, yaw } where a
   *  driver last was, or null. others(): what else stands about, [{ x, z }] (tents, fires). */
  constructor({ island, net, me, nameOf, here, driverAt, others }) {
    Object.assign(this, { island, net, me, nameOf, here, driverAt, others });
    this.all = new Map();               // 'a3' → { id, kind, x, z, rot, owner, name, by, crew }
    this.next = 1;
    this.own = null;                    // your own island's, while you're in someone else's game
    this.onChange = () => {};           // one came, went, or was got on or off
    this.onEvent = () => {};            // (event, vehicle) once applied
    this.onNo = () => {};               // (why)
    this.idle = () => false;            // (id): has whoever is driving put the helm down to fish? (main.js)
  }

  /** Yours of a kind. */
  mine(kind = 'atv') { const me = this.me(); return [...this.all.values()].find((a) => a.owner === me && a.kind === kind); }
  riddenBy(id) { return [...this.all.values()].find((a) => a.by === id); }
  /** Where someone is sitting: { v, seat } (0: driving), or null. */
  seatOf(id) {
    for (const v of this.all.values()) {
      if (v.by === id) return { v, seat: 0 };
      const k = v.crew.indexOf(id);
      if (k >= 0) return { v, seat: k + 1 };
    }
    return null;
  }
  aboard(v) { return [v.by, ...v.crew].filter(Boolean); }
  room(v) { return !v.by || v.crew.includes(null); }
  whose(a) { return this.nameOf(a.owner) ?? a.name; }

  /** The room they take up, for tents to keep clear of: [{ x, z, r, kind }], a few along each. */
  spots() {
    return [...this.all.values()].flatMap(({ kind, x, z, rot }) => BULK[kind].at.map((d) => ({ x: x + Math.sin(rot) * d, z: z + Math.cos(rot) * d, r: BULK[kind].r, kind })));
  }

  /** Why one can't be put here, or null if it can. */
  refuse(kind, x, z, rot, id = null) {
    const isl = this.island;
    if (isl.mouths && inMouth(isl.mouths, x, z)) return 'cave';
    if (FLOATS[kind]) {
      const why = FLOATS[kind].unfit(isl, x, z, rot);
      if (why) return why;
    } else {
      const on = lie(isl, x, z, rot);
      if (on.depth > 0 || on.y < 0.4) return 'wet';
      if (Math.hypot(on.up, on.side) > SLOPE || Math.abs(on.wheels[0]) > 0.12) return 'steep';
    }
    for (const a of this.all.values()) if (a.id !== id && Math.hypot(a.x - x, a.z - z) < Math.max(APART[kind], APART[a.kind])) return 'full';
    for (const o of this.others()) if (Math.hypot(o.x - x, o.z - z) < 2.4) return 'full';
    for (const [cell, fn] of [[TREE_CELL, treeAt], [ROCK_CELL, rockAt]]) {
      const i0 = Math.round(x / cell), j0 = Math.round(z / cell), wide = FLOATS[kind]?.trees ?? 1.25;
      for (let j = j0 - 1; j <= j0 + 1; j++) for (let i = i0 - 1; i <= i0 + 1; i++) {
        const o = fn(isl, i, j);
        if (o && Math.hypot(o.x - x, o.z - z) < wide + (cell === TREE_CELL ? trunk(o) : o.scale * 1.5)) return 'full';
      }
    }
    const R = isl.waterPlan?.rocks ?? [];                          // the boulders of a river
    for (let k = 0; k < R.length; k += ROCK) if (Math.abs(R[k] - x) < 6 && Math.hypot(R[k] - x, R[k + 1] - z) < 1.8 + R[k + 2]) return 'full';
    return null;
  }

  /** A good place for your ATV near (x, z), in front of someone facing yaw if it can be: { x, z, rot }, or null. */
  placeNear(x, z, yaw) {
    const h = this.island.height(x, z), id = this.mine('atv')?.id;
    for (const d of [4.5, 6, 3.4, 8, 10.5, 13]) for (const a of [0.45, -0.45, 0.9, -0.9, 0, 1.6, -1.6, 2.4, -2.4, 3.1]) {
      const px = x - Math.sin(yaw + a) * d, pz = z - Math.cos(yaw + a) * d;
      if (Math.abs(this.island.height(px, pz) - h) > 2.5) continue;
      for (const r of [0.7, -0.7, 0, 1.57]) if (!this.refuse('atv', px, pz, yaw + a + r, id)) return { x: px, z: pz, rot: yaw + a + r };
    }
    return null;
  }

  // ------------------------------------------------------------ the player asks
  bring({ kind = 'atv', x, z, rot }) { this.net.request({ t: 'bring', kind, x: round(x), z: round(z), rot: round(rot) }); }
  getOn(id, x, z) { this.net.request({ t: 'on', id, x: round(x), z: round(z) }); }
  takeHelm(id) { this.net.request({ t: 'helm', id }); }
  getOff(id, x, z, rot) { this.net.request({ t: 'off', id, x: round(x), z: round(z), rot: round(rot) }); }

  // ------------------------------------------------------------ the host answers
  answer(from, m) {
    const no = (why) => this.net.event({ t: 'no', why }, from);
    const sound = [m?.x, m?.z].every((v) => Number.isFinite(v) && Math.abs(v) < 1e5);
    if (m?.t === 'bring') {
      const kind = Object.hasOwn(KINDS, m.kind) ? m.kind : 'atv';
      if (!sound || !Number.isFinite(m.rot)) return;
      const have = [...this.all.values()].find((a) => a.owner === from && a.kind === kind);
      if (have && this.aboard(have).length) { no(this.seatOf(from)?.v === have ? 'on' : 'ridden'); return; }
      const why = this.refuse(kind, m.x, m.z, m.rot, have?.id);
      if (why) { no(why); return; }
      const v = { id: have?.id ?? `a${this.next++}`, kind, x: m.x, z: m.z, rot: m.rot, owner: from, name: this.nameOf(from) ?? 'Hiker', by: null, crew: Array(KINDS[kind].seats - 1).fill(null) };
      this.net.event({ t: 'here', v });
      return;
    }
    const a = this.all.get(m?.id);
    if (!a) return;
    if (m.t === 'on') {
      if (!sound || this.seatOf(from)) return;
      if (!this.room(a)) { no('taken'); return; }
      if (Math.hypot(m.x - a.x, m.z - a.z) > REACH[a.kind]) return;
      this.net.event({ t: 'on', id: a.id, by: from, seat: a.by ? a.crew.indexOf(null) + 1 : 0 });
    } else if (m.t === 'helm') {
      if (a.crew.includes(from) && (!a.by || (a.kind === 'boat' && this.idle(a.by)))) this.net.event({ t: 'helm', id: a.id, by: from, was: a.by, seat: a.crew.indexOf(from) + 1 });
    } else if (m.t === 'off') {
      if (a.by === from && sound && Number.isFinite(m.rot)) this.net.event({ t: 'off', id: a.id, x: m.x, z: m.z, rot: m.rot, by: from });
      else if (a.crew.includes(from)) this.net.event({ t: 'off', id: a.id, by: from });
    }
  }

  /** Many times a second. Keep driven ones where their drivers are; deciding (host, or alone): when someone has left the
   *  game, free their seat, and take away their own once nobody is in it. */
  update(dt, day, deciding) {
    const me = this.me();
    for (const a of [...this.all.values()]) {
      const p = a.by && a.by !== me ? this.driverAt(a.by, a.kind) : null;       // your own is kept by atvHands.js, boatHands.js or canoeHands.js
      if (p) { a.x = p.x; a.z = p.z; a.rot = p.yaw; }
      if (!deciding) continue;
      if (a.by && !this.here(a.by)) this.net.event({ t: 'off', id: a.id, x: round(a.x), z: round(a.z), rot: round(a.rot), by: a.by });
      for (const c of a.crew) if (c && !this.here(c)) this.net.event({ t: 'off', id: a.id, by: c });
      if (!this.aboard(a).length && !this.here(a.owner)) this.net.event({ t: 'gone', id: a.id });
    }
  }

  // ------------------------------------------------------------ everyone applies
  apply(e) {
    if (e.t === 'no') { this.onNo(e.why); return; }
    if (e.t === 'here') {
      const a = this.all.get(e.v.id);
      if (a) Object.assign(a, e.v); else this.all.set(e.v.id, e.v);
    }
    const a = this.all.get(e.t === 'here' ? e.v.id : e.id);
    if (!a) return;
    if (e.t === 'on') { if (e.seat) a.crew[e.seat - 1] = e.by; else a.by = e.by; }
    else if (e.t === 'helm') { a.crew = a.crew.map((c) => (c === e.by ? e.was ?? null : c)); a.by = e.by; }
    else if (e.t === 'off') {
      if (a.by === e.by) { a.by = null; a.x = e.x; a.z = e.z; a.rot = e.rot; } else a.crew = a.crew.map((c) => (c === e.by ? null : c));
    } else if (e.t === 'gone') this.all.delete(a.id);
    this.onEvent(e, a);
    this.onChange();
  }

  // ------------------------------------------------------------ keeping it (save.js)
  /** Yours only: a friend's come with them, and go when they do. */
  save() { return [...this.all.values()].filter((a) => a.owner === 'host').map(({ id, kind, x, z, rot, name }) => ({ id, kind, x: round(x), z: round(z), rot: round(rot), name })); }

  /** s: as save() gave it, or as the ATVs alone were kept before there were boats (no kind). */
  load(s) {
    const all = [];
    for (const a of sound(s, (a) => /^a\d+$/.test(a.id) && nums(a.x, a.z, a.rot))) {
      const kind = Object.hasOwn(KINDS, a.kind ?? 'atv') ? a.kind ?? 'atv' : null;
      if (kind && !all.some((b) => b.kind === kind)) all.push({ id: a.id, kind, x: a.x, z: a.z, rot: a.rot, owner: 'host', name: String(a.name).slice(0, 16), by: null, crew: Array(KINDS[kind].seats - 1).fill(null) });
    }
    this.all = new Map(all.map((a) => [a.id, a]));
    this.next = nextAfter(this.all.keys());
    this.onChange();
  }

  // ------------------------------------------------------------ joining and leaving
  snapshot() { return [...this.all.values()].map(({ id, kind, x, z, rot, owner, name, by, crew }) => ({ id, kind, x, z, rot, owner, name, by, crew: [...crew] })); }

  /** Take on the host's when joining; with null, go back to your own. */
  restore(s) {
    if (s) {
      if (!this.own) { this.own = this.all; for (const a of this.own.values()) { a.by = null; a.crew.fill(null); } }      // got out, if you were in one
      this.all = new Map(s.map((a) => [a.id, { ...a, kind: a.kind ?? 'atv', crew: a.crew ?? [] }]));
    } else if (this.own) { this.all = this.own; this.own = null; }
    this.onChange();
  }
}
