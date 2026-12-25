// Tents: one to each player, pitched step by step as a real ridge tent is.
//
// Laid out flat; a peg through each corner; then the poles, which stand crooked until their guy lines
// are pegged out and pull the ridge tight; then a peg at the middle of each side. Anyone may lend a
// hand with the pitching. Only its owner goes in, dyes it, ties back its door or packs it up.
//
// The same arrangement as fires and loose wood: a player asks, the host decides, everyone applies it.
//
//   asks     { t: 'lay', x, z, rot, color, move }      move: from where it stands, packed up there and laid out here
//            { t: 'hit', id, step, x, z }        one blow on a peg, or a pole raised; from where the player stands
//            { t: 'dye', id, color }  { t: 'door', id, open }  { t: 'strike', id }      the owner's
//   events   { t: 'laid', tent }                 { id, x, z, rot, color, open, got, owner, name }
//            { t: 'hit', id, step, n, by }       blows so far
//            { t: 'dyed', id, color }  { t: 'door', id, open }  { t: 'struck', id }
//            { t: 'owner', id, owner, name }     its owner has left (null) or is back
//            { t: 'no', why }                    to the one who asked
//
// Places on a tent are in its own frame: x across, y up from the ground it stands on, z along, the
// door at +z. frame() gives that frame. rot turns about the vertical as three.js does: the door
// looks toward (sin rot, cos rot).
import { nextAfter, nums, sound } from './save.js';
import { inMouth } from '../world/caveSites.js';
import { ROCK_CELL, TREE_CELL, rockAt, treeAt, trunk } from '../world/trees.js';

export const HALF_W = 0.75, HALF_L = 1.1, TOP = 1.25;       // m, as blender/tent.py cuts it
export const GUY = 2.35;                // m from the middle to the pegs of the guy lines
const BLOWS = 3;                        // to drive a peg home
const ALL = [0, 1, 2, 3], POLES = [4, 5];

/** The work of pitching. kind; at: where it's done [x, z]; needs: the steps before it; blows; end: +1 the door's end. */
export const STEPS = [
  ...[[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([x, z]) => ({ kind: 'corner', at: [x * (HALF_W + 0.09), z * (HALF_L + 0.08)], side: x, end: z, needs: [], blows: BLOWS })),
  ...[1, -1].map((z) => ({ kind: 'pole', at: [0, z * (HALF_L + 0.34)], side: 0, end: z, needs: ALL, blows: 1 })),
  ...[1, -1].map((z, k) => ({ kind: 'guy', at: [0, z * GUY], side: 0, end: z, needs: [POLES[k]], blows: BLOWS })),
  ...[-1, 1].map((x) => ({ kind: 'side', at: [x * (HALF_W + 0.10), 0], side: x, end: 0, needs: POLES, blows: BLOWS })),
];

const SLOPE = 0.2;                      // how steep the ground may lie under it (rise over run)
const ROUGH = 0.13;                     // m it may stand off from level
const APART = 5;                        // m between tents, middle to middle
const FIRE = 2.1;                       // m from the canvas's middle line to a fire: sparks
const REACH = 5;                        // m: no helping from further off
const COLOR = /^#[0-9a-f]{6}$/;

const round = (v) => Math.round(v * 1000) / 1000;
const NONE = () => STEPS.map(() => 0);

export const isDone = (t, k) => t.got[k] >= STEPS[k].blows;
/** Can this step be done now? */
export const isOpen = (t, k) => !isDone(t, k) && STEPS[k].needs.every((n) => isDone(t, n));
export const isUp = (t) => STEPS.every((_, k) => isDone(t, k));
/** Is there a pole up, so that it stands in the way? */
export const isStanding = (t) => POLES.some((k) => isDone(t, k));

/** The ground under a tent as the plane nearest to it, and how far the ground strays from that. */
function lieOf(island, x, z, rot) {
  const s = Math.sin(rot), c = Math.cos(rot), pts = [];
  for (let j = -2; j <= 2; j++) for (let i = -1; i <= 1; i++) {
    const lx = i * HALF_W, lz = (j / 2) * HALF_L;
    pts.push([lx, lz, island.height(x + lx * c + lz * s, z - lx * s + lz * c)]);
  }
  // the points are laid out evenly, so the best plane falls out one axis at a time
  const n = pts.length, y = pts.reduce((a, p) => a + p[2], 0) / n;
  const gx = pts.reduce((a, p) => a + p[0] * p[2], 0) / pts.reduce((a, p) => a + p[0] * p[0], 0);
  const gz = pts.reduce((a, p) => a + p[1] * p[2], 0) / pts.reduce((a, p) => a + p[1] * p[1], 0);
  const rough = Math.max(...pts.map((p) => Math.abs(p[2] - y - gx * p[0] - gz * p[1])));
  return { y, gx, gz, rough, slope: Math.hypot(gx, gz) };
}

/** A tent's frame: where its middle is, its three axes in the world, and the way there and back. */
export function frame(island, { x, z, rot }) {
  const { y, gx, gz } = lieOf(island, x, z, rot), s = Math.sin(rot), c = Math.cos(rot);
  const norm = (v) => { const l = Math.hypot(...v); return v.map((a) => a / l); };
  const flatX = [c, 0, -s], flatZ = [s, 0, c];
  const up = norm([-(gx * flatX[0] + gz * flatZ[0]), 1, -(gx * flatX[2] + gz * flatZ[2])]);
  const along = norm(flatZ.map((v, i) => v - up[i] * (flatZ[0] * up[0] + flatZ[2] * up[2])));
  const across = [up[1] * along[2] - up[2] * along[1], up[2] * along[0] - up[0] * along[2], up[0] * along[1] - up[1] * along[0]];
  const o = [x, y, z];
  return {
    o, across, up, along,
    toWorld: (a, b, d) => o.map((v, i) => v + across[i] * a + up[i] * b + along[i] * d),
    toLocal: (wx, wy, wz) => [across, up, along].map((e) => (wx - x) * e[0] + (wy - y) * e[1] + (wz - z) * e[2]),
  };
}

export class Tents {
  /** net, people(): as for Loose (loose.js). me(): your own id. nameOf(id): or undefined if they aren’t here. keyOf(id): asked of the host only;
   *  a key is how someone who left is known again. fires(): the campfires, [{ x, z }].
   *  vehicles(): the room ATVs and boats take up, [{ x, z, r, kind }]. */
  constructor({ island, net, me, nameOf, keyOf, fires, vehicles = () => [] }) {
    Object.assign(this, { island, net, me, nameOf, keyOf, fires, vehicles });
    this.all = new Map();       // 't3' → { id, x, z, rot, color, open, got: [blows on each step], owner, name }
    this.keys = new Map();      // host: tent id → its owner's key
    this.next = 1;
    this.own = null;            // your own island's, while you're in someone else's game
    this.onChange = () => {};   // a tent came, went or was finished: the plants make way, and so on
    this.onEvent = () => {};    // (event, tent) once applied
    this.onNo = () => {};       // (why)
  }

  /** Your own tent, pitched or being pitched, or undefined. */
  get mine() { const me = this.me(); return [...this.all.values()].find((t) => t.owner === me); }

  /** Whose it is, by the name they go by now; someone who has left, by the name they had. */
  whose(t) { return (t.owner !== null && this.nameOf(t.owner)) || t.name; }

  frame(t) { return (t.frame ??= frame(this.island, t)); }

  /** Where tents stand, as spots for others to keep clear of: [{ x, z }], three along each. */
  spots(tents = [...this.all.values()]) {
    return tents.flatMap((t) => [-0.8, 0, 0.8].map((d) => ({ x: t.x + Math.sin(t.rot) * d, z: t.z + Math.cos(t.rot) * d })));
  }

  /** How far a spot is from a tent's middle line. */
  static off(t, x, z) {
    const s = Math.sin(t.rot), c = Math.cos(t.rot), dx = x - t.x, dz = z - t.z, along = Math.min(Math.max(dx * s + dz * c, -HALF_L), HALF_L);
    return Math.hypot(dx - s * along, dz - c * along);
  }

  /** Is a fire too near a tent here? */
  nearFire(x, z) { for (const t of this.all.values()) if (Tents.off(t, x, z) < FIRE) return true; return false; }

  /** Why a tent can't go here, or null if it can. id: the one being moved, so not in its own way. */
  refuse(x, z, rot, id = null) {
    const isl = this.island, at = { x, z, rot }, s = Math.sin(rot), c = Math.cos(rot);
    if (isl.mouths && inMouth(isl.mouths, x, z)) return 'cave';
    for (const [lx, lz] of [[0, 0], [-HALF_W, HALF_L], [HALF_W, HALF_L], [-HALF_W, -HALF_L], [HALF_W, -HALF_L], [0, GUY], [0, -GUY]]) {
      const p = isl.sample(x + lx * c + lz * s, z - lx * s + lz * c);
      if (p.h < 0.6 || p.water.depth > -0.12) return 'wet';
    }
    const { rough, slope } = lieOf(isl, x, z, rot);
    if (slope > SLOPE) return 'steep';
    if (rough > ROUGH) return 'rough';
    for (const t of this.all.values()) if (t.id !== id && Math.hypot(t.x - x, t.z - z) < APART) return 'tent';
    for (const f of this.fires()) if (Tents.off(at, f.x, f.z) < FIRE) return 'fire';
    const about = (cell, fn) => {
      const i0 = Math.round(x / cell), j0 = Math.round(z / cell);
      for (let j = j0 - 1; j <= j0 + 1; j++) for (let i = i0 - 1; i <= i0 + 1; i++) { const o = fn(isl, i, j); if (o && this.hits(at, o, cell === TREE_CELL ? trunk(o) : o.scale * 1.5)) return true; }
      return false;
    };
    if (about(TREE_CELL, treeAt)) return 'tree';
    if (about(ROCK_CELL, rockAt)) return 'rock';
    return this.vehicleIn(at);
  }

  /** The kind of vehicle standing where a tent is, or would be; or null. */
  vehicleIn(at) { return this.vehicles().find((v) => this.hits(at, v, v.r))?.kind ?? null; }

  /** Does something r m wide stand in the canvas, or where a guy line goes? */
  hits(at, o, r) {
    if (Tents.off(at, o.x, o.z) < HALF_W + 0.2 + r) return true;
    return [GUY, -GUY].some((g) => [1, 0.8].some((k) => Math.hypot(at.x + Math.sin(at.rot) * g * k - o.x, at.z + Math.cos(at.rot) * g * k - o.z) < r + 0.2));
  }

  // ------------------------------------------------------------ the player asks
  lay(x, z, rot, color, move = false) { this.net.request({ t: 'lay', x, z, rot, color, move }); }
  hit(id, step, x, z) { this.net.request({ t: 'hit', id, step, x: round(x), z: round(z) }); }
  dye(id, color) { this.net.request({ t: 'dye', id, color }); }
  door(id, open) { this.net.request({ t: 'door', id, open }); }
  strike(id) { this.net.request({ t: 'strike', id }); }

  // ------------------------------------------------------------ the host answers
  answer(from, m) {
    const no = (why) => this.net.event({ t: 'no', why }, from);
    if (m?.t === 'lay') {
      if (![m.x, m.z, m.rot].every(Number.isFinite) || !COLOR.test(m.color)) return;
      const had = [...this.all.values()].find((t) => t.owner === from);
      if (had && m.move !== true) { no('have'); return; }
      const why = this.refuse(m.x, m.z, m.rot, had?.id);
      if (why) { no(why); return; }
      if (had) { this.keys.delete(had.id); this.net.event({ t: 'struck', id: had.id }); }
      const id = `t${this.next++}`;
      this.keys.set(id, this.keyOf(from));
      this.net.event({ t: 'laid', tent: { id, x: round(m.x), z: round(m.z), rot: round(m.rot), color: m.color, open: false, got: NONE(), owner: from, name: this.nameOf(from) ?? 'Hiker' } });
      return;
    }
    const t = this.all.get(m?.id);
    if (!t) return;
    if (m.t === 'hit') {
      if (!Number.isInteger(m.step) || !STEPS[m.step] || !isOpen(t, m.step) || !Number.isFinite(m.x) || !Number.isFinite(m.z)) return;
      if (Math.hypot(m.x - t.x, m.z - t.z) > REACH) return;
      const on = STEPS[m.step].kind === 'pole' && this.vehicleIn(t);      // one can be driven onto it while it lies flat
      if (on) { no(on); return; }
      this.net.event({ t: 'hit', id: t.id, step: m.step, n: t.got[m.step] + 1, by: from });
      return;
    }
    if (t.owner !== from && !(m.t === 'strike' && t.owner === null && from === 'host')) return;      // the rest is the owner's; the host may clear up after someone gone
    if (m.t === 'dye' && COLOR.test(m.color)) this.net.event({ t: 'dyed', id: t.id, color: m.color });
    else if (m.t === 'door' && isUp(t)) this.net.event({ t: 'door', id: t.id, open: !!m.open });
    else if (m.t === 'strike') { this.keys.delete(t.id); this.net.event({ t: 'struck', id: t.id }); }
  }

  /** Host: someone came into the game. If their tent still stands here, it's theirs again. */
  arrived(id, key) {
    if (!key) return;
    for (const t of this.all.values()) if (t.owner === null && this.keys.get(t.id) === key) { this.net.event({ t: 'owner', id: t.id, owner: id, name: this.nameOf(id) ?? t.name }); return; }
  }

  /** Host: someone left. Their tent stays as it is, waiting for them. */
  departed(id) { for (const t of this.all.values()) if (t.owner === id) this.net.event({ t: 'owner', id: t.id, owner: null, name: t.name }); }

  update() {}

  // ------------------------------------------------------------ everyone applies
  apply(e) {
    if (e.t === 'no') { this.onNo(e.why); return; }
    if (e.t === 'laid') this.all.set(e.tent.id, e.tent);
    const t = this.all.get(e.t === 'laid' ? e.tent.id : e.id);
    if (!t) return;
    if (e.t === 'hit') t.got[e.step] = e.n;
    else if (e.t === 'dyed') t.color = e.color;
    else if (e.t === 'door') t.open = e.open;
    else if (e.t === 'owner') { t.owner = e.owner; t.name = e.name; }
    else if (e.t === 'struck') this.all.delete(t.id);
    this.onEvent(e, t);
    this.onChange();
  }

  // ------------------------------------------------------------ keeping it (save.js)
  /** Friends' tents too, with the keys that make them theirs again. */
  save() { return [...this.all.values()].map((t) => ({ id: t.id, x: t.x, z: t.z, rot: t.rot, color: t.color, open: t.open, got: [...t.got], name: this.whose(t), mine: t.owner === 'host', key: this.keys.get(t.id) ?? null })); }

  load(s) {
    const all = sound(s, (t) => /^t\d+$/.test(t.id) && nums(t.x, t.z, t.rot) && COLOR.test(t.color) && t.got.length === STEPS.length && t.got.every((n, k) => Number.isInteger(n) && n >= 0 && n <= STEPS[k].blows));
    this.all = new Map(all.map(({ id, x, z, rot, color, open, got, name, mine }) => [id, { id, x, z, rot, color, open: !!open, got, owner: mine ? 'host' : null, name: String(name).slice(0, 16) }]));
    this.keys = new Map(all.map((t) => [t.id, t.key]));
    this.next = nextAfter(this.all.keys());
    this.onChange();
  }

  // ------------------------------------------------------------ joining and leaving
  snapshot() { return [...this.all.values()].map(({ id, x, z, rot, color, open, got, owner, name }) => ({ id, x, z, rot, color, open, got: [...got], owner, name })); }

  /** Take on the host's tents when joining; with null, go back to your own. */
  restore(s) {
    if (s) {
      this.own ??= this.all;
      this.all = new Map(s.map((t) => [t.id, t]));
    } else if (this.own) { this.all = this.own; this.own = null; }
    this.onChange();
  }
}
