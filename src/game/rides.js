// Getting about: the ATV (atvHands.js), the boat (boatHands.js) and the canoe (canoeHands.js), as one thing to the rest of the
// game; and V, the vehicle menu, which puts any of yours where you choose, the way a tent is laid out: a see-through one shows where
// you're looking, E puts it there.
//   V the menu (1 the ATV, 2 the boat, 3 the canoe) · choosing a spot: E puts it there, the wheel turns it, V again stops
import { card, h } from '../ui/ui.js';
import { KINDS } from './vehicles.js';
import { AtvHands } from './atvHands.js';
import { BoatHands } from './boatHands.js';
import { CanoeHands } from './canoeHands.js';
import { waterAt } from './swim.js';

const NEAR = { atv: 3, boat: 3.5, canoe: 3 }, FAR = { atv: 10, boat: 22, canoe: 16 };      // m off you one can be put
const TURN = Math.PI / 12;              // radians the wheel turns it, a notch at a time
const START = { atv: 0.6, boat: 0, canoe: 0 };    // and how it starts out turned from facing the way you look
export const WHY = {
  cave: 'Not in a cave’s mouth',
  wet: 'No dry ground for it there', steep: 'Too steep for it there', full: 'No room for it there', shallow: 'Too shallow for it there',
  rough: 'The water’s too rough there', current: 'The current’s too strong there', high: 'Too far below you', taken: 'Someone got there first',
  ridden: 'Someone is in it', on: 'You’re in it',
};
const TEXT = { atv: 'A quad for the trails and the beaches. One seat.', boat: 'A skiff with an outboard, for lakes, rivers and the sea. Three seats.', canoe: 'Paddled by one or two. Slow, but so quiet that animals hardly mind it.' };
const WAYS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
/** Little pictures of each, for the menu: side on, in the poster's paper color. */
const ART = {
  atv: `<svg viewBox="0 0 104 60"><g fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round">
    <circle cx="28" cy="41" r="10.5"/><circle cx="76" cy="41" r="10.5"/><circle cx="28" cy="41" r="3.5"/><circle cx="76" cy="41" r="3.5"/>
    <path d="M14 33 Q16 23 30 22 L44 22 L48 27 L64 27 L69 21 L84 21 Q92 23 92 32"/><path d="M47 27 L49 19 L63 19 L64 27"/><path d="M69 21 L66 11 L60 10"/></g></svg>`,
  boat: `<svg viewBox="0 0 104 60"><g fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round">
    <path d="M12 30 L84 30 Q93 27 97 20 L95 36 Q86 45 72 46 L22 46 Q15 44 12 30 Z"/><path d="M14 36 L94 36"/>
    <path d="M10 30 L10 20 L19 20 Q22 20 22 24 L22 30"/><path d="M14 30 L14 50 L18 50"/><path d="M22 24 L36 25"/></g>
    <path d="M4 52 Q14 49 24 52 T44 52 T64 52 T84 52 T100 52" fill="none" stroke="currentColor" stroke-width="1.6" opacity="0.6"/></svg>`,
  canoe: `<svg viewBox="0 0 104 60"><g fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round">
    <path d="M6 23 Q12 30 24 31.5 Q52 34 80 31.5 Q92 30 98 23 Q100 36 91 44 Q86 46.5 76 46.5 L28 46.5 Q18 46.5 13 44 Q4 36 6 23 Z"/><path d="M10 37.5 Q52 42 94 37.5"/>
    <path d="M40 9 L60 38"/><path d="M37.6 10.6 L42.4 7.4"/><path d="M61 47 L66 53"/></g>
    <path d="M4 52 Q14 49 24 52 T44 52 T64 52 T84 52 T100 52" fill="none" stroke="currentColor" stroke-width="1.6" opacity="0.6"/></svg>`,
};
const picture = (kind) => { const s = document.createElement('span'); s.innerHTML = ART[kind]; return s.firstElementChild; };

export class Rides {
  /** views: { atv: AtvView, boat: BoatView, canoe: CanoeView }. going(): how good the going is for the ATV, 0..1. mate(id): as CanoeHands has it. */
  constructor({ camera, controls, vehicles, views, ui, island, going, mate }) {
    Object.assign(this, { camera, controls, vehicles, views, ui, island });
    this.atv = new AtvHands({ camera, controls, vehicles, view: views.atv, ui, island, going });
    this.boat = new BoatHands({ camera, controls, vehicles, view: views.boat, ui, island });
    this.canoe = new CanoeHands({ camera, controls, vehicles, view: views.canoe, ui, island }, mate);
    this.hands = [this.atv, this.boat, this.canoe];
    this.atv.more = () => this.boat.widen + this.canoe.widen;
    this.placing = null;                // { kind, at: { x, z, rot }, no, turn } while choosing where yours goes
    this.asked = null;                  // { kind, quiet }: one of yours asked for, and not yet come
    this.onBegin = () => {};            // choosing a spot has begun: others making something stop (interact.js)
    this.w = {};
    vehicles.onNo = (why) => { const a = this.asked; this.asked = null; if (!a?.quiet) ui.no(`${WHY[why] ?? 'That didn’t work'}.`, { id: 'ride' }); };
    this.buildMenu();
  }

  /** What we're in, if anything. */
  get on() { return this.atv.on ?? this.boat.on ?? this.canoe.on; }
  /** The boat or the canoe, whichever we're in, or null. */
  get craft() { return this.boat.on ? this.boat : this.canoe.on ? this.canoe : null; }
  /** Getting on or off: not settled in our seat yet, or no longer. */
  get leaving() { return this.hands.some((q) => q.on && q.to); }
  /** How we're getting about, for others: 'atv', 'boat' (at the helm), 'aboard' (on a bench), 'canoe' (in its stern), 'bow', or null. */
  get mode() { const c = this.craft; return this.atv.on ? 'atv' : c ? c.K.modes[c.seat ? 1 : 0] : null; }
  set fov(v) { this.atv.fov = v; }

  /** The one in front of us to get on or into: whichever is nearer the middle of the view. */
  find(look) {
    let best = null;
    for (const hands of this.hands) { const r = hands.find(look); if (r && (!best || r.off < best.off)) best = { ...r, hands }; }
    return best;
  }

  get target() { return this.picked ?? null; }
  set target(r) { this.picked = r; for (const q of this.hands) q.target = r?.hands === q ? r : null; }
  says(r) { return r.hands.says(r); }
  saying() { return (this.atv.on ? this.atv : this.craft ?? this.boat).saying(); }

  /** E. held: the key is being held down. True if it was ours to deal with. */
  use(held) {
    if (this.placing) { if (!held) this.place(); return true; }
    if (this.atv.on) return this.atv.use(held);
    if (this.craft) return this.craft.use(held);
    return this.target ? this.target.hands.use(held) : false;
  }

  self() { return this.atv.self() ?? this.boat.self() ?? this.canoe.self(); }

  heard(e, a) {
    const me = this.vehicles.me(), q = this.asked;
    if (e.t === 'here' && a.owner === me && q?.kind === a.kind) { this.asked = null; if (!q.quiet) this.ui.toast(`Your ${KINDS[a.kind].name} is here.`, { id: 'ride' }); }
    this[a.kind].heard(e, a);
  }

  /** Yours of a kind, put here: { x, z, rot }. quiet: not asked for by the player, so nothing is said. */
  ask(kind, at, quiet = false) { this.asked = { kind, quiet }; this.vehicles.bring({ kind, ...at }); }

  /** Your ATV beside you, as you start out; in a cave, before its mouth. */
  start() {
    const p = this.camera.position, cave = this.controls.cave, L = cave?.inside ? cave.caves.under(p.x, p.y - this.controls.eye + 0.3, p.z)?.c.lay : null;
    const near = (x, z) => this.vehicles.placeNear(x, z, this.controls.yaw);
    let at = null;
    if (L) for (const d of [12, 20, 30, 42]) at ??= near(L.ox - d * L.cos, L.oz + d * L.sin);
    at ??= near(p.x, p.z);
    if (at) this.ask('atv', at, true);
  }

  // ------------------------------------------------------------ choosing where
  begin(kind) {
    this.stop();
    this.placing = { kind, at: null, no: null, turn: START[kind] };
    this.onBegin();
    this.ui.toast(kind !== 'atv' ? 'Look out over deep enough water. E puts it there; the wheel turns it.' : 'Look at a flat, open spot. E puts it there; the wheel turns it.', { id: 'ride', time: 4500 });
  }

  stop() { if (this.placing) this.views[this.placing.kind].ghost(null); this.placing = null; }

  /** The wheel, while choosing. */
  turn(by) { if (this.placing) { this.placing.turn += by * TURN; this.placing.key = null; } }

  /** The surface there: the ground, or the water over it. */
  surface(x, z) { const w = waterAt(this.island, x, z, this.w); return Math.max(w.ground, w.depth > 0 ? w.level : -Infinity); }

  /** Where the player is looking, out on the ground or the water; and what's wrong with it, if anything. */
  aim(look) {
    const p = this.placing, c = this.camera.position, kind = p.kind, yaw = this.controls.yaw;
    const key = `${c.x.toFixed(2)},${c.y.toFixed(2)},${c.z.toFixed(2)},${look.x.toFixed(3)},${look.y.toFixed(3)},${look.z.toFixed(3)},${p.turn}`;
    if (p.key === key && p.at) { this.views[kind].ghost(p.at, !p.no); return p; }
    let d = FAR[kind];
    for (let t = 0.5; t < FAR[kind] * 2; t += Math.max(0.25, t * 0.04)) {
      const x = c.x + look.x * t, z = c.z + look.z * t;
      if (c.y + look.y * t < this.surface(x, z)) { d = Math.hypot(look.x, look.z) * t; break; }
    }
    d = Math.min(Math.max(d, NEAR[kind]), FAR[kind]);
    const x = c.x - Math.sin(yaw) * d, z = c.z - Math.cos(yaw) * d, rot = yaw + p.turn;
    const mine = this.vehicles.mine(kind), feet = c.y - this.controls.eye;
    let no = mine && this.vehicles.aboard(mine).length ? (this.vehicles.seatOf(this.vehicles.me())?.v === mine ? 'on' : 'ridden') : null;
    no ??= Math.abs(feet - this.surface(x, z)) > 6 ? 'high' : this.vehicles.refuse(kind, x, z, rot, mine?.id);
    Object.assign(p, { key, at: { x, z, rot }, no });
    this.views[kind].ghost(p.at, !no);
    return p;
  }

  /** E, while choosing. */
  place() {
    const p = this.placing;
    if (!p.at) return;
    if (p.no) { this.ui.no(`${WHY[p.no]}.`, { id: 'ride' }); return; }
    this.ask(p.kind, p.at);
    this.stop();
  }

  /** What the prompt says while choosing, and where: { at: { x, z }, y, what }. */
  sayPlacing() {
    const p = this.placing;
    if (!p?.at) return null;
    const name = KINDS[p.kind].name, moving = !!this.vehicles.mine(p.kind);
    return { at: p.at, y: this.surface(p.at.x, p.at.z) + (p.kind === 'atv' ? 1.7 : 1.5), what: p.no ? { text: WHY[p.no] } : { k: 'E', text: `${moving ? 'Move' : 'Put'} your ${name} here`, note: 'Wheel turns it · V to stop' } };
  }

  // ------------------------------------------------------------ the menu
  gate() {
    if (this.placing) { this.stop(); return false; }
    if (this.on) { this.ui.no(this.atv.on ? 'Get off first.' : 'Get out first.', { id: 'ride' }); return false; }
    if (this.controls.held) return false;                  // in the tent
    if (this.controls.climbing) { this.ui.no('Not while you’re climbing.', { id: 'climb' }); return false; }
    return true;
  }

  buildMenu() {
    const pick = (kind) => { this.menu.close(); this.begin(kind); };
    this.cards = {
      atv: card({ title: 'ATV', text: TEXT.atv, art: picture('atv'), shortcut: '1', onclick: () => pick('atv') }),
      boat: card({ title: 'Boat', text: TEXT.boat, art: picture('boat'), shortcut: '2', onclick: () => pick('boat') }),
      canoe: card({ title: 'Canoe', text: TEXT.canoe, art: picture('canoe'), shortcut: '3', onclick: () => pick('canoe') }),
    };
    this.menu = this.ui.menu({
      id: 'vehicles', title: 'Vehicles', key: 'KeyV', gate: () => this.gate(),
      build: (body, menu) => {
        body.append(h('div', { class: 'ui-stack' }, h('p', { class: 'ui-dim' }, 'Choose one, then where to put it, as you would your tent.'), h('div', { class: 'ui-columns one' }, this.cards.atv.el, this.cards.boat.el, this.cards.canoe.el)));
        menu.el.addEventListener('keydown', (e) => { const k = { Digit1: 'atv', Digit2: 'boat', Digit3: 'canoe' }[e.code]; if (k && !e.repeat) { e.preventDefault(); e.stopPropagation(); pick(k); } });
      },
      refresh: () => { for (const kind of Object.keys(KINDS)) this.cards[kind].say(...this.where(kind)); },
      focus: () => this.cards.atv.el,
    });
  }

  /** What the menu says about yours of a kind: [what it is, where it is]. */
  where(kind) {
    const v = this.vehicles.mine(kind), text = TEXT[kind];
    if (!v) return [text, 'Not out yet.'];
    const aboard = this.vehicles.aboard(v);
    if (aboard.length) return [text, `${this.vehicles.nameOf(aboard[0]) ?? 'A friend'} has it out.`];
    const c = this.camera.position, d = Math.round(Math.hypot(v.x - c.x, v.z - c.z)), way = WAYS[Math.round((Math.atan2(v.x - c.x, -(v.z - c.z)) / (2 * Math.PI)) * 8 + 8) % 8];
    return [text, d < 15 ? 'Yours is right here. Choose it to move it.' : `Yours is ${d} m ${way} of you. Choose it to bring it here.`];
  }

  // ------------------------------------------------------------ every frame
  update(dt) {
    for (const q of this.hands) q.update(dt);
    if (this.placing && (this.on || this.controls.held || this.controls.climbing)) this.stop();
  }

  /** The standing ones as things in the way, for solids.js. */
  static walls(vehicles) { return [...AtvHands.walls(vehicles), ...BoatHands.walls(vehicles), ...CanoeHands.walls(vehicles)]; }
}
