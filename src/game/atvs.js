// ATVs: one to each player, with one seat. Yours comes when you call it; anyone may ride any that stands
// empty. The host decides who gets the seat, so two people can't both be in it.
//
// The same arrangement as tents, fires and loose wood: a player asks, the host decides, everyone applies it.
// Where a ridden one is isn't sent here: it is where its rider says they are (net.js, mode 'atv').
//
//   asks     { t: 'bring', x, z, rot }           yours, to stand here
//            { t: 'on', id, x, z }               from where the player stands
//            { t: 'off', id, x, z, rot }         leaving it here
//   events   { t: 'here', atv }                  { id, x, z, rot, owner, name, by }: it has come, or moved
//            { t: 'on', id, by }  { t: 'off', id, x, z, rot, by }  { t: 'gone', id }
//            { t: 'no', why }                    to the one who asked
//
// rot: it faces (-sin rot, -cos rot), as players do.
import { nextAfter, nums, sound } from './save.js';
import { ROCK_CELL, TREE_CELL, rockAt, treeAt, trunk } from '../world/trees.js';
import { lie } from './drive.js';

const SLOPE = 0.42;                     // how steep it can be left standing for you (rise over run)
const REACH = 4.5;                      // m: no getting on from further off
const round = (v) => Math.round(v * 1000) / 1000;

export class Atvs {
  /** net, me, nameOf: as for Tents (tents.js). here(id): are they in the game? riderAt(id): { x, z, yaw } where a rider
   *  last was, or null. others(): what else stands about, [{ x, z }] (tents, fires). */
  constructor({ island, net, me, nameOf, here, riderAt, others }) {
    Object.assign(this, { island, net, me, nameOf, here, riderAt, others });
    this.all = new Map();               // 'a3' → { id, x, z, rot, owner, name, by: who's riding it, or null }
    this.next = 1;
    this.own = null;                    // your own island's, while you're in someone else's game
    this.onChange = () => {};           // one came, went, or was got on or off
    this.onEvent = () => {};            // (event, atv) once applied
    this.onNo = () => {};               // (why)
  }

  get mine() { const me = this.me(); return [...this.all.values()].find((a) => a.owner === me); }
  riddenBy(id) { return [...this.all.values()].find((a) => a.by === id); }
  whose(a) { return this.nameOf(a.owner) ?? a.name; }

  /** Why one can't be brought to here, or null if it can. */
  refuse(x, z, rot, id = null) {
    const isl = this.island, on = lie(isl, x, z, rot);
    if (on.depth > 0 || on.y < 0.4) return 'wet';
    if (Math.hypot(on.up, on.side) > SLOPE || Math.abs(on.wheels[0]) > 0.12) return 'steep';
    for (const a of this.all.values()) if (a.id !== id && Math.hypot(a.x - x, a.z - z) < 2.5) return 'full';
    for (const o of this.others()) if (Math.hypot(o.x - x, o.z - z) < 2.4) return 'full';
    for (const [cell, fn] of [[TREE_CELL, treeAt], [ROCK_CELL, rockAt]]) {
      const i0 = Math.round(x / cell), j0 = Math.round(z / cell);
      for (let j = j0 - 1; j <= j0 + 1; j++) for (let i = i0 - 1; i <= i0 + 1; i++) {
        const o = fn(isl, i, j);
        if (o && Math.hypot(o.x - x, o.z - z) < 1.25 + (cell === TREE_CELL ? trunk(o) : o.scale * 1.5)) return 'full';
      }
    }
    return null;
  }

  /** A good place for yours near (x, z), in front of someone facing yaw if it can be: { x, z, rot }, or null. */
  placeNear(x, z, yaw) {
    const h = this.island.height(x, z), id = this.mine?.id;
    for (const d of [4.5, 6, 3.4, 8, 10.5, 13]) for (const a of [0.45, -0.45, 0.9, -0.9, 0, 1.6, -1.6, 2.4, -2.4, 3.1]) {
      const px = x - Math.sin(yaw + a) * d, pz = z - Math.cos(yaw + a) * d;
      if (Math.abs(this.island.height(px, pz) - h) > 2.5) continue;
      for (const r of [0.7, -0.7, 0, 1.57]) if (!this.refuse(px, pz, yaw + a + r, id)) return { x: px, z: pz, rot: yaw + a + r };
    }
    return null;
  }

  // ------------------------------------------------------------ the player asks
  bring({ x, z, rot }) { this.net.request({ t: 'bring', x: round(x), z: round(z), rot: round(rot) }); }
  getOn(id, x, z) { this.net.request({ t: 'on', id, x: round(x), z: round(z) }); }
  getOff(id, x, z, rot) { this.net.request({ t: 'off', id, x: round(x), z: round(z), rot: round(rot) }); }

  // ------------------------------------------------------------ the host answers
  answer(from, m) {
    const no = (why) => this.net.event({ t: 'no', why }, from);
    const sound = [m?.x, m?.z].every((v) => Number.isFinite(v) && Math.abs(v) < 1e5);
    if (m?.t === 'bring') {
      if (!sound || !Number.isFinite(m.rot)) return;
      const have = [...this.all.values()].find((a) => a.owner === from);
      if (have?.by) { no(have.by === from ? 'on' : 'ridden'); return; }
      const why = this.refuse(m.x, m.z, m.rot, have?.id);
      if (why) { no(why); return; }
      this.net.event({ t: 'here', atv: { id: have?.id ?? `a${this.next++}`, x: m.x, z: m.z, rot: m.rot, owner: from, name: this.nameOf(from) ?? 'Hiker', by: null } });
      return;
    }
    const a = this.all.get(m?.id);
    if (!a || !sound) return;
    if (m.t === 'on') {
      if (this.riddenBy(from)) return;
      if (a.by) { no('taken'); return; }
      if (Math.hypot(m.x - a.x, m.z - a.z) > REACH) return;
      this.net.event({ t: 'on', id: a.id, by: from });
    } else if (m.t === 'off' && a.by === from && Number.isFinite(m.rot)) this.net.event({ t: 'off', id: a.id, x: m.x, z: m.z, rot: m.rot, by: from });
  }

  /** Many times a second. Keep ridden ones where their riders are; deciding (host, or alone): when someone has left the
   *  game, free the one they rode and take away their own. */
  update(dt, day, deciding) {
    const me = this.me();
    for (const a of [...this.all.values()]) {
      const p = a.by && a.by !== me ? this.riderAt(a.by) : null;       // your own is kept by atvHands.js
      if (p) { a.x = p.x; a.z = p.z; a.rot = p.yaw; }
      if (!deciding) continue;
      if (a.by && !this.here(a.by)) this.net.event({ t: 'off', id: a.id, x: round(a.x), z: round(a.z), rot: round(a.rot), by: a.by });
      if (!a.by && !this.here(a.owner)) this.net.event({ t: 'gone', id: a.id });
    }
  }

  // ------------------------------------------------------------ everyone applies
  apply(e) {
    if (e.t === 'no') { this.onNo(e.why); return; }
    if (e.t === 'here') {
      const a = this.all.get(e.atv.id);
      if (a) Object.assign(a, e.atv); else this.all.set(e.atv.id, e.atv);
    }
    const a = this.all.get(e.t === 'here' ? e.atv.id : e.id);
    if (!a) return;
    if (e.t === 'on') a.by = e.by;
    else if (e.t === 'off') { a.by = null; a.x = e.x; a.z = e.z; a.rot = e.rot; }
    else if (e.t === 'gone') this.all.delete(a.id);
    this.onEvent(e, a);
    this.onChange();
  }

  // ------------------------------------------------------------ keeping it (save.js)
  /** Yours only: a friend's comes with them, and goes when they do. */
  save() { return [...this.all.values()].filter((a) => a.owner === 'host').map(({ id, x, z, rot, name }) => ({ id, x: round(x), z: round(z), rot: round(rot), name })); }

  load(s) {
    const all = sound(s, (a) => /^a\d+$/.test(a.id) && nums(a.x, a.z, a.rot)).slice(0, 1);
    this.all = new Map(all.map(({ id, x, z, rot, name }) => [id, { id, x, z, rot, owner: 'host', name: String(name).slice(0, 16), by: null }]));
    this.next = nextAfter(this.all.keys());
    this.onChange();
  }

  // ------------------------------------------------------------ joining and leaving
  snapshot() { return [...this.all.values()].map(({ id, x, z, rot, owner, name, by }) => ({ id, x, z, rot, owner, name, by })); }

  /** Take on the host's when joining; with null, go back to your own. */
  restore(s) {
    if (s) {
      if (!this.own) { this.own = this.all; for (const a of this.own.values()) a.by = null; }      // got off, if you were on it
      this.all = new Map(s.map((a) => [a.id, a]));
    } else if (this.own) { this.all = this.own; this.own = null; }
    this.onChange();
  }
}
