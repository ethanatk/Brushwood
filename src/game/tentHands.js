// The player's side of tents: choosing where yours goes, pitching it, going in and out, and its menu.
//   T choose a spot (E lay it out there, T again to stop); once you have one, T opens its menu, which can bring it here from afar
//   E at a lit-up peg or pole: drive it in (hold to keep hammering) or raise it · E at your own door: in, and out again
//   · inside, E at your bedroll: into it, and out again; once everyone is in theirs they all sleep (sleep.js)
import * as THREE from 'three';
import { HALF_L, HALF_W, STEPS, TOP, isDone, isOpen, isStanding, isUp } from './tents.js';
import { button, h, meter, swatches } from '../ui/ui.js';

const FAR = 5.5, NEAR = 2.6;            // m: how far off a tent can be laid out, and how close
const REACH = { corner: 1.9, side: 1.9, guy: 1.9, pole: 2.0 };     // m from your feet to the work
const DOOR = 2.6;                       // m from the doorway
const PACK = 8;                         // m: from further off, its menu offers to bring it here instead of packing it up
export const DYES = [
  ['#c9b48a', 'Canvas'], ['#d8982c', 'Ochre'], ['#bd5a2c', 'Rust'], ['#97302c', 'Barn red'], ['#70405f', 'Plum'],
  ['#2f7393', 'Lake blue'], ['#5a6b78', 'Slate'], ['#33634b', 'Spruce'], ['#767a3e', 'Olive'], ['#45484c', 'Charcoal'],
].map(([id, name]) => ({ id, name }));
export const TENT_WHY = {
  cave: 'Not in a cave’s mouth',
  steep: 'Too steep here', rough: 'The ground is too uneven here', wet: 'Too wet here', tent: 'Too close to another tent', fire: 'Too close to a fire', tree: 'Too close to a tree', rock: 'Too close to a boulder', high: 'Too high up', have: 'You already have a tent',
  atv: 'There’s an ATV in the way', boat: 'There’s a boat in the way', canoe: 'There’s a canoe in the way',
};
const DO = { corner: 'Peg down the corner', side: 'Peg down the side', guy: 'Peg out the guy line', pole: 'Raise the pole' };
const SIT = [0.02, 0.80, -0.40];        // where your eyes are, sitting inside
/** Crawling in: [s, x, y, z, how far turned round to the door, pitch]. */
const IN = [[0, 0, 0, 0, 0, 0], [0.55, 0.20, 0.86, 1.75, 0, -0.22], [1.15, 0.17, 0.60, 1.02, 0, -0.10], [1.8, -0.03, 0.60, -0.10, 0.05, -0.12], [2.7, ...SIT, 1, -0.06]];
/** And out again, to stand beside the guy line. */
const OUT = [[0, 0, 0, 0, 1, 0], [0.6, 0.12, 0.62, 0.45, 1, -0.08], [1.2, 0.18, 0.60, 1.15, 1, -0.02], [2.0, 0.62, 1.70, 2.0, 1, 0]];
/** Lying back in the bedroll, head on the pillow, looking up along the canvas to the door; and sitting up again. */
const LIE = [[0, 0, 0, 0, 1, 0], [0.7, 0.02, 0.66, -0.52, 1, 0.05], [1.7, 0.01, 0.345, -0.76, 1, 0.30]];
const RISE = [[0, 0, 0, 0, 1, 0], [0.7, 0.02, 0.60, -0.58, 1, 0.10], [1.5, ...SIT, 1, -0.06]];
const BED = [-0.45, -0.15, 0.15, 0.45].map((z) => [0, 0.12, z]);        // places along it, to look at

export class TentHands {
  constructor({ camera, controls, tents, sleep, view, ui, island, axe }) {
    Object.assign(this, { camera, controls, tents, sleep, view, ui, island, axe });
    this.placing = null;                // { x, z, rot, no, frame, move } while choosing a spot (move: for the one you have)
    this.target = null;                 // { tent, step } or { tent, door: true } being looked at
    this.inside = null;                 // the tent you're in
    this.crawl = null;                  // { path, t, from } on the way in or out
    this.abed = false;                  // in your bedroll, or on the way into or out of it
    this.told = false;                  // what the host has been told of that
    this.at = 'door';                   // inside: what you're looking at, 'door' or 'bed'
    this.color = localStorage.getItem('camping.tent') ?? DYES[0].id;
    tents.onNo = (why) => ui.no(`${TENT_WHY[why] ?? 'That didn’t work'}.`, { id: 'tent' });
    sleep.onBed = (who, on) => this.heardBed(who, on);
    sleep.onWake = (hours) => this.woke(hours);
    this.buildMenu();
  }

  // ------------------------------------------------------------ choosing where
  /** T with no tent of your own. */
  toggle() {
    if (this.placing) this.stop();
    else if (this.controls.cave?.inside) this.ui.no('The pegs won’t go into rock. Pitch it outside.', { id: 'cave' });
    else this.placing = {};
  }

  stop() { this.placing = null; this.view.propose(null); }

  /** Where the player is looking on the ground, the door toward them; and what's wrong with it. */
  aim(look) {
    const c = this.camera.position, feet = c.y - this.controls.eye;
    let d = FAR;
    for (let t = 0.5; t < 12; t += 0.1) if (c.y + look.y * t < this.island.height(c.x + look.x * t, c.z + look.z * t)) { d = Math.hypot(look.x, look.z) * t; break; }
    d = Math.min(Math.max(d, NEAR), FAR);
    const rot = this.controls.yaw, x = c.x - Math.sin(rot) * d, z = c.z - Math.cos(rot) * d, was = this.placing;
    if (was.frame && Math.hypot(was.x - x, was.z - z) < 0.02 && Math.abs(was.rot - rot) < 0.004) return was;
    const no = Math.abs(feet - this.island.height(x, z)) > 3 ? 'high' : this.tents.refuse(x, z, rot, was.move ? this.tents.mine?.id : null);
    return { x, z, rot, no, frame: this.tents.frame({ x, z, rot }), move: was.move };
  }

  // ------------------------------------------------------------ what's in front of you
  /** The work or the door nearest the middle of the view: { tent, step | door, off } (off in radians), or null. */
  find(look, to) {
    const c = this.camera.position, feet = c.y - this.controls.eye;
    let best = null;
    const see = (t, p, reach, wide, what) => {
      if (Math.hypot(p[0] - c.x, p[2] - c.z) > reach || Math.abs(p[1] - feet) > 2.2) return;
      const off = Math.max(0, Math.acos(Math.min(1, to.set(p[0] - c.x, p[1] - c.y, p[2] - c.z).normalize().dot(look))) - wide);
      if (off < 0.5 && (!best || off < best.off)) best = { tent: t, off, at: p, ...what };
    };
    for (const t of this.tents.all.values()) {
      if (Math.hypot(t.x - c.x, t.z - c.z) > 6) continue;
      const f = this.tents.frame(t);
      STEPS.forEach((s, k) => { if (isOpen(t, k)) see(t, f.toWorld(s.at[0], 0.1, s.at[1]), REACH[s.kind], s.kind === 'pole' ? 0.2 : 0.05, { step: k }); });
      if (isUp(t) && f.toLocal(c.x, c.y, c.z)[2] > HALF_L - 0.1) see(t, f.toWorld(0, 0.55, HALF_L), DOOR, 0.3, { door: true });
    }
    return best;
  }

  /** E. held: the key is being held down. True if it was ours to deal with. */
  use(held) {
    if (this.placing) {
      const p = this.placing;
      if (held) return true;
      if (p.no) this.ui.no(`${TENT_WHY[p.no]}.`, { id: 'tent' });
      else if (p.frame) { this.tents.lay(p.x, p.z, p.rot, (p.move && this.tents.mine?.color) || this.color, !!p.move); this.stop(); this.ui.toast('Peg down the four corners.', { id: 'tent', time: 4000 }); }
      return true;
    }
    if (this.inside) { if (!held && !this.crawl && !this.sleep.asleep) { if (this.abed) this.rise(); else if (this.at === 'bed') this.lie(); else this.leave(); } return true; }
    const g = this.target;
    if (!g) return false;
    if (g.door) { if (!held && g.tent.owner === this.tents.me()) this.enter(g.tent); return true; }
    const c = this.camera.position, hit = () => { if (this.tents.all.has(g.tent.id) && isOpen(g.tent, g.step)) this.tents.hit(g.tent.id, g.step, c.x, c.z); };
    if (STEPS[g.step].kind === 'pole') { if (!held) hit(); } else this.axe.hammer(this.head(g), hit);
    return true;
  }

  /** Where the top of a peg is, in the world. */
  head({ tent, step }) {
    const s = STEPS[step], f = this.tents.frame(tent), left = 1 - tent.got[step] / s.blows, p = f.toWorld(s.at[0], 0, s.at[1]);
    return { x: p[0], y: this.island.height(p[0], p[2]) + 0.07 + 0.15 * left, z: p[2] };
  }

  /** What the prompt says: { k, text, more, note }. */
  says({ tent: t, step, door }) {
    if (door) return t.owner === this.tents.me() ? { k: 'E', text: 'Crawl in' } : { text: `${this.tents.whose(t)}’s tent` };
    const s = STEPS[step];
    return { k: 'E', text: DO[s.kind], more: t.got[step] ? meter({ label: '', value: t.got[step], max: s.blows }) : undefined };
  }

  /** A blow or a pole went through: say what comes next, to whoever did it. */
  heard(e, t) {
    if (e.t === 'struck') { if (this.inside === t) this.freed(); return; }
    if (e.t !== 'hit' || e.by !== this.tents.me() || !isDone(t, e.step)) return;
    const kind = STEPS[e.step].kind, all = (what) => STEPS.every((s, k) => s.kind !== what || isDone(t, k));
    if (!all(kind)) return;
    const next = isUp(t) ? (t.owner === this.tents.me() ? 'Your tent is up. Crawl in through the door.' : `${this.tents.whose(t)}’s tent is up.`)
      : { corner: 'Now raise a pole at each end.', pole: 'Peg out the guy lines, to pull it tight.', guy: 'Last, peg down the sides.', side: 'Peg out the guy lines, to pull it tight.' }[kind];
    this.ui.toast(next, { id: 'tent', time: 4000 });
  }

  // ------------------------------------------------------------ in and out
  enter(t) {
    this.inside = t;
    this.begin(IN, t);
    this.controls.held = this;
    this.ui.prompt.hide();
  }

  /** Back where you left off, sitting in your tent. */
  wake(t) {
    const f = this.tents.frame(t);
    this.camera.position.set(...f.toWorld(...SIT));
    this.controls.yaw = t.rot + Math.PI; this.controls.pitch = -0.06; this.controls.eye = 0.8;
    this.inside = t; this.crawl = null; this.abed = false; this.controls.held = this;
  }

  /** Into the bedroll, and out of it, to sit up again. */
  lie() { this.abed = true; this.begin(LIE, this.inside); }
  rise() { if (this.abed && this.inside) this.begin(RISE, this.inside); }

  /** In the bedroll, lying down: as the host is told. */
  get lying() { return this.abed && !!this.inside && this.crawl?.path !== RISE; }

  leave() { if (!this.crawl) this.begin(OUT, this.inside); }

  begin(path, t) {
    const f = this.tents.frame(t), c = this.camera.position, p = f.toLocal(c.x, c.y, c.z);
    this.crawl = { path, t: 0, yaw: this.controls.yaw, pitch: this.controls.pitch };
    this.crawl.keys = path.map((k, i) => (i ? k : [0, ...p, k[4], this.controls.pitch]));
  }

  /** Out at once, wherever we are: the tent has gone, or we've been put somewhere else. */
  freed() { this.inside = this.crawl = null; this.abed = false; if (this.controls.held === this) this.controls.held = null; }

  /** Controls.update hands over to this while we're inside. want: which way the player is trying to go. */
  move(p, want, dt, controls) {
    const t = this.inside, f = this.tents.frame(t), w = this.crawl;
    let at;
    if (w) {
      w.t += dt;
      const K = w.keys, last = K.length - 1;
      let i = 0;
      while (i < last - 1 && w.t > K[i + 1][0]) i++;
      const a = K[i], b = K[i + 1], u = Math.min((w.t - a[0]) / (b[0] - a[0]), 1), P = K[Math.max(i - 1, 0)], N = K[Math.min(i + 2, last)], span = b[0] - a[0];
      const go = (e) => {                                  // a smooth run through the points, at rest at both ends
        const m0 = i ? ((b[e] - P[e]) / (b[0] - P[0])) * span : 0, m1 = i + 1 < last ? ((N[e] - a[e]) / (N[0] - a[0])) * span : 0, u2 = u * u, u3 = u2 * u;
        return (2 * u3 - 3 * u2 + 1) * a[e] + (u3 - 2 * u2 + u) * m0 + (3 * u2 - 2 * u3) * b[e] + (u3 - u2) * m1;
      };
      at = [go(1), go(2) + 0.018 * Math.sin(w.t * 9) * Math.sin(Math.PI * Math.min(w.t / K[last][0], 1)), go(3)];
      const want = t.rot + Math.PI * go(4), first = Math.min(w.t / K[1][0], 1), k = first * first * (3 - 2 * first);
      const turn = (from, to) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * k;
      controls.yaw = turn(w.yaw, want); controls.pitch = go(5);
      controls.eye = this.abed ? at[1] : w.path === OUT ? Math.max(0.8, at[1]) : Math.min(1.7, Math.max(0.8, at[1]));
      if (w.t >= K[last][0]) {
        this.crawl = null;
        if (w.path === OUT) { const q = f.toWorld(...at); p.set(...q); controls.eye = 1.7; this.freed(); p.y = this.island.height(p.x, p.z) + 1.7; return; }
        controls.yaw = t.rot + Math.PI;
        if (w.path === RISE) this.abed = false;
        if (w.path === IN && !this.shown) { this.shown = true; this.ui.toast('Look down at your bedroll to turn in.', { id: 'tent', time: 4500 }); }
      }
    } else if (this.abed) {                                // lying still
      const [, x, y, z] = LIE.at(-1);
      at = [x, y, z];
      controls.eye = y;
    } else {                                               // sitting: shift about a little
      at = f.toLocal(p.x, p.y, p.z);
      const s = [f.across, f.along].map((e) => want.x * e[0] + want.z * e[2]);
      at[2] = Math.min(Math.max(at[2] + s[1] * 0.8 * dt, -0.62), 0.45);
      at[0] = Math.min(Math.max(at[0] + s[0] * 0.5 * dt, -0.10), 0.10);
      at[1] += (SIT[1] - at[1]) * (1 - Math.exp(-dt * 6));
      controls.eye = 0.8;
    }
    p.set(...f.toWorld(...at));
  }

  /** How close to the eye things are drawn: inside, the canvas is a hand's breadth away; and your own arms, on an ATV or with the axe. */
  get nearest() { return this.glass?.nearest ?? (this.inside ? 0.04 : this.controls.held ? 0.12 : this.controls.swimming ? 0.08 : this.axe.out > 0.02 ? 0.08 : 0.3); }

  // ------------------------------------------------------------ inside: the door or the bedroll
  /** What a key would do in here: { p (where, in the tent's frame; null: at the foot of the screen), what (for the prompt) }, or null for nothing just now. */
  sayInside(look) {
    if (this.crawl || this.sleep.asleep) return null;
    if (this.abed) return { p: null, what: { k: 'E', text: 'Get up', note: this.sleep.ids.has(this.tents.me()) ? this.awaited() : undefined } };
    const f = this.tents.frame(this.inside), c = f.toLocal(this.camera.position.x, this.camera.position.y, this.camera.position.z), L = [f.across, f.up, f.along].map((e) => look.x * e[0] + look.y * e[1] + look.z * e[2]);
    const off = (p) => { const d = p.map((v, e) => v - c[e]); return Math.acos(Math.min(1, (d[0] * L[0] + d[1] * L[1] + d[2] * L[2]) / Math.hypot(...d))); };
    const bed = BED.reduce((a, b) => (off(b) < off(a) ? b : a)), door = [0, 0.35, 1.0];
    this.at = off(bed) < off(door) ? 'bed' : 'door';
    return this.at === 'bed' ? { p: bed, what: { k: 'E', text: 'Get into your bedroll' } } : { p: door, what: { k: 'E', text: 'Crawl out' } };
  }

  /** Who isn't in bed yet, in words; you last, if you aren't. */
  awaited() {
    const me = this.tents.me(), names = this.sleep.waiting().filter((id) => id !== me).map((id) => this.tents.nameOf(id) ?? 'someone');
    if (this.sleep.waiting().includes(me)) names.push('you');
    return names.length ? `Waiting for ${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ` : ''}${names.at(-1)}` : undefined;
  }

  /** Somebody got into their bedroll, or out of it. */
  heardBed(who, on) {
    if (who === this.tents.me()) return;
    const waiting = this.awaited(), name = this.tents.nameOf(who) ?? 'Someone';
    if (!on) this.ui.toast(`${name} is up again.`, { id: 'bed', time: 3500 });
    else if (waiting) this.ui.toast(`${name} is in bed. ${waiting}.`, { id: 'bed', time: 5000 });
  }

  /** Everyone has slept: sit up. */
  woke() { this.told = false; this.rise(); }

  // ------------------------------------------------------------ its menu
  buildMenu() {
    const { ui, tents } = this, me = () => tents.mine;
    const state = h('div', { class: 'ui-stack' });
    const dyes = swatches({ label: 'Color', options: DYES, other: 'Any color', onPick: (c) => { this.color = c; localStorage.setItem('camping.tent', c); if (me()) tents.dye(me().id, c); } });
    const door = button('Tie back the door', () => { tents.door(me().id, !me().open); });
    const pack = button('Pack up the tent', () => {
      const t = me(), far = this.away(t) > PACK;
      this.menu.close();
      if (far) this.placing = { move: true }; else tents.strike(t.id);
    });
    this.menu = ui.menu({
      id: 'tent', title: 'Your tent', key: 'KeyT', aside: true,
      gate: () => { if (this.placing) { this.stop(); return false; } if (me()) return true; if (!this.controls.held) this.toggle(); return false; },
      build: (body) => body.append(h('div', { class: 'tent-menu ui-stack' }, state, h('h3', { class: 'ui-sub' }, 'Color'), dyes.el, h('div', { class: 'ui-row tent-acts' }, door, pack))),
      refresh: () => {
        const t = me();
        if (!t) { if (ui.open === this.menu) this.menu.close(); return; }
        const c = this.camera.position, d = Math.round(this.away(t)), far = this.away(t) > PACK, done = STEPS.filter((_, k) => isDone(t, k)).length;
        const way = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'][Math.round((Math.atan2(t.x - c.x, -(t.z - c.z)) / (2 * Math.PI)) * 8 + 8) % 8];
        const where = this.inside === t ? 'You’re inside it.' : d > 12 ? `It’s ${d} m ${way} of you.` : '';
        state.replaceChildren(...[isUp(t) ? null : meter({ label: 'Pitched', value: done, max: STEPS.length }), h('p', { class: 'ui-dim' }, isUp(t) ? where || 'Pitched and ready to sleep in.' : `${this.next(t)} ${where}`.trim())].filter(Boolean));
        dyes.show(t.color);
        door.textContent = t.open ? 'Let the door down' : 'Tie back the door';
        door.disabled = !isUp(t); pack.disabled = !!this.controls.held;
        pack.textContent = far ? 'Bring it here' : 'Pack up the tent';
        pack.title = this.inside ? 'Crawl out first' : this.controls.held ? 'Get off first' : far ? 'It packs itself up there, and you choose where to pitch it' : '';
      },
      focus: () => dyes.focus(),
    });
  }

  /** How far off a tent is, in m. */
  away(t) { const c = this.camera.position; return Math.hypot(t.x - c.x, t.z - c.z); }

  next(t) {
    const k = STEPS.findIndex((_, i) => isOpen(t, i));
    return { corner: 'Next: peg down the corners.', pole: 'Next: raise the poles.', guy: 'Next: peg out the guy lines.', side: 'Next: peg down the sides.' }[STEPS[k]?.kind] ?? '';
  }

  // ------------------------------------------------------------ every frame
  update(look) {
    if (this.inside && (this.controls.held !== this || !this.tents.all.has(this.inside.id) || this.inside.owner !== this.tents.me())) {
      const same = this.tents.mine;                        // a game joined or left can bring the same tent back as another copy
      if (same && same.id === this.inside.id && this.controls.held === this) this.inside = same; else this.freed();
    }
    if (this.told !== this.lying) { this.told = this.lying; this.sleep.turn(this.told); }
    const near = this.nearest;
    if (this.camera.near !== near) { this.camera.near = near; this.camera.updateProjectionMatrix(); }
    if (this.ui.open === this.menu && !this.tents.mine) this.menu.close();
    if (!this.placing) return;
    if ((this.tents.mine && !this.placing.move) || this.inside) { this.stop(); return; }
    this.placing = this.aim(look);
    this.view.propose(this.placing.frame, !this.placing.no);
  }

  /** The standing tents as things in the way, for solids.js. */
  static walls(tents) {
    return [...tents.all.values()].filter(isStanding).map((t) => ({ x: t.x, z: t.z, r: Math.hypot(HALF_L, HALF_W), rot: t.rot, hw: HALF_W * (1 - 0.2 / TOP), hl: HALF_L - 0.05 }));
  }
}
