// The sounds of what people do: walking, jumping, swimming and climbing; picking wood up and putting it down; building
// and feeding fires, felling trees, pitching tents; thunder after lightning; and the menus. What they ride is in motors.js,
// what else is about in strangers.js, fishing in tackle.js, and cooking in supper.js.
//
// Like the soundscape (soundscape.js), it only watches the game and sends nothing: each player's browser hears what it
// is told of already, theirs and their friends' alike. The game's own hooks hold one listener each, so `also` listens
// in without taking their place. Whatever goes wrong in here, the game goes on.
import { modeName } from '../net/net.js';
import { underfoot } from './underfoot.js';
import { Motors } from './motors.js';
import { Strangers } from './strangers.js';
import { AnimalSounds } from './animals.js';
import { TackleSounds } from './tackle.js';
import { SupperSounds } from './supper.js';
import { ITEMS } from '../game/items.js';

const clamp = (x, a = 0, b = 1) => Math.min(Math.max(x, a), b);
const any = (a, b) => a + (b - a) * Math.random();
const chance = (p) => Math.random() < p;

// how loud each thing is, close by
const MIX = {
  step: 0.32, water: 0.4, wade: 0.34, squelch: 0.12, brush: 0.12, rustle: 0.035, twig: 0.2, jump: 0.2, land: 0.6, plunge: 0.8, stroke: 0.36, tread: 0.12, climb: 0.3, slide: 0.45,
  pick: 0.4, drop: 0.5, log: 0.65, pack: 0.16, stones: 0.42, strike: 0.5, chop: 0.8, fell: 0.9, crash: 1.1, peg: 0.55, cloth: 0.4, thunder: 1.0, menu: 0.18, tap: 0.18, no: 0.22, friend: 0.35,
  starter: 0.5, bump: 0.8, splash: 0.75, slap: 0.42, aboard: 0.4, paddle: 0.34, knock: 1.3, rock: 0.75, tread: 0.6, beam: 0.6, rush: 1.1,
  rod: 0.32, fish: 0.6, supper: 0.5, deer: 0.7, seal: 0.55, eagle: 0.5, raven: 0.5, gull: 0.42, thrush: 0.34, wren: 0.32, chickadee: 0.26, squirrel: 0.4, owl: 0.75, loon: 0.8, harlequin: 0.34, goldeneye: 0.4, heron: 0.6, grouse: 0.75, otter: 0.5, mink: 0.42, seaotter: 0.5, sealion: 0.85, humpback: 0.95, orca: 0.9, goat: 0.6, bear: 0.7,
};
const FAR = { step: 38, work: 75, chop: 160, crash: 320 };      // m: how far off each can be heard
// what each kind of ground sounds like: [sound, how loud, how fast it's played, dulled above (Hz)]
export const GROUND = {
  grass: ['turf', 0.75, 0.95, 5000], forest: ['earth', 0.85, 0.9, 4200], sand: ['sand', 0.7, 1, 9000], wetSand: ['sand', 0.6, 0.72, 2600],
  shingle: ['shingle', 1, 1, 14000], rock: ['stone', 0.85, 1.12, 14000], snow: ['snow', 0.85, 1, 9000], water: ['shallow', 1, 1, 9000],
};
// m from one footfall to the next, by how fast they're going (m/s), as the hikers' walk, jog and run have it (hikers.json)
const STRIDE = [[0, 0.5], [1.43, 0.78], [3.66, 1.4], [6.1, 2.03], [12, 2.6]];
export function stride(v) {
  let k = 1;
  while (k < STRIDE.length - 1 && v > STRIDE[k][0]) k++;
  const [v0, d0] = STRIDE[k - 1], [v1, d1] = STRIDE[k];
  return d0 + (d1 - d0) * clamp((v - v0) / (v1 - v0));
}

/** Call `then` after o[name]() from now on: with its arguments, and whatever `first` made of them beforehand. */
export function also(o, name, then, first = () => undefined) {
  const was = o[name], safe = (f, a) => { try { return f(...a); } catch (e) { console.error('sound:', e); } };
  o[name] = function (...a) { const f = safe(first, a), r = was?.apply(this, a); safe(then, [...a, f]); return r; };
}

export class Doings {
  /** scape: the Soundscape, for where your ears are. The rest are the game's own (main.js). */
  constructor({ engine, scape, island, ground, weather, controls, avatars, net, ui, pack, loose, fires, cooking, cookView, felling, snags, tents, sleep, swimView, steps, vehicles, rides, atvView, boatView, canoeView, bigfoot, bigfootView, deer, deerView, sealView, eagles, eagleView, ravenView, gullView, thrushView, wrenView, chickadeeView, squirrelView, owlView, loonView, harlequinView, goldeneyeView, heronView, grouseView, otterView, minkView, seaOtterView, seaLionView, humpbackView, orcaView, goatView, bearView, ufo, ufoView, fishing, fishingView, glass }) {
    Object.assign(this, { engine, scape, island, ground, weather, controls, avatars, net });
    this.feet = new Map();                // who → how far they've gone since their last step, and whether they were in the air
    this.sliding = engine.loop('slide', 'places');
    this.heard = {};                      // how many times each thing has been heard, for checking
    this.last = {}; this.time = 0;
    this.bolts = []; this.soon = [];
    this.gathering({ pack, loose });
    this.camp({ fires, felling, snags, tents, sleep, steps });
    this.water(swimView);
    this.menus({ ui, pack, net });
    if (glass) also(glass, 'onTurn', (on) => { this.mine('pack', 'cloth', { gain: 0.7, rate: on ? 1.2 : 1.05 }); });
    const all = { doings: this, engine, scape, island, ground, weather };
    this.motors = new Motors({ ...all, vehicles, rides, views: { atv: atvView, boat: boatView, canoe: canoeView } });
    canoeView.onStroke = (id, what, x, y, z, hard) => this.stroke(what, x, y, z, hard);
    this.strangers = new Strangers({ ...all, bigfoot, bigfootView, ufo, ufoView });
    this.tackle = new TackleSounds({ ...all, hands: fishing, view: fishingView });
    this.supper = new SupperSounds({ ...all, avatars, cooking, view: cookView });
    this.animals = new AnimalSounds({ ...all, deer, view: deerView, sealView, eagleView, ravenView, gullView, squirrelView, owlView, heronView, grouseView, otterView, minkView, seaOtterView, seaLionView, humpbackView, orcaView, goatView, bearView, waterfowl: { loon: loonView, harlequin: harlequinView, goldeneye: goldeneyeView }, singers: { thrush: thrushView, wren: wrenView, chickadee: chickadeeView } });
    this.boarding(vehicles);
    weather.onBolt = (b) => this.bolts.push({ ...b, left: b.far / 343 });
  }

  // ------------------------------------------------------------ playing
  /** One sound at a place: as loud as it gets within `size` m, then fading, to nothing `far` off. */
  at(what, name, x, y, z, { gain = 1, rate = 1, cut = 20000, wait = 0, far = FAR.work, size = 2, vary = 0.08 } = {}) {
    const S = this.scape;
    if (S.x === undefined) return false;
    const dx = x - S.x, dz = z - S.z, d = Math.hypot(dx, dz, y - S.y);
    if (d > far) return false;
    const t = clamp((d - far * 0.5) / (far * 0.5)), g = (size / Math.max(d, size)) * (1 - t * t * (3 - 2 * t)), ear = S.toEar(dx, dz, d);
    return this.count(what, this.engine.hit(name, { gain: gain * g * MIX[what], pan: ear.pan, cut: Math.min(cut, ear.cut), rate: rate * any(1 - vary, 1 + vary), wait }));
  }

  /** One only you hear, as if in your own hands. */
  mine(what, name, { gain = 1, rate = 1, cut = 20000, wait = 0, vary = 0.05, pan = 0 } = {}) {
    return this.count(what, this.engine.hit(name, { gain: gain * MIX[what], cut, rate: rate * any(1 - vary, 1 + vary), wait, pan, bus: 'close' }));
  }
  count(what, played) { if (played) this.heard[what] = (this.heard[what] ?? 0) + 1; return played; }

  /** Not again within s seconds. */
  rested(what, s, now = performance.now() / 1000) { if (now - (this.last[what] ?? -1e9) < s) return false; this.last[what] = now; return true; }

  /** Do it s seconds from now, as the game goes. */
  later(s, then) { this.soon.push({ at: this.time + s, then }); }

  // ------------------------------------------------------------ every frame
  update(dt) {
    if (!this.engine.awake) { this.feet.clear(); this.bolts.length = this.soon.length = 0; this.motors.forget(); this.strangers.forget(); this.tackle.forget(); this.supper.forget(); this.animals.forget(); return; }
    this.time += dt;
    for (const [what, f] of [['moving', () => this.moving(dt)], ['storm', () => this.storm(dt)], ['motors', () => this.motors.update(dt)], ['strangers', () => this.strangers.update(dt)], ['animals', () => this.animals.update()], ['tackle', () => this.tackle.update(dt)], ['supper', () => this.supper.update(dt)], ['soon', () => this.due()]]) {
      try { f(); } catch (e) { if (!this.failed?.[what]) { (this.failed ??= {})[what] = true; console.error('sound:', what, e); } }        // (said once, and the rest goes on)
    }
  }

  due() {
    if (!this.soon.length) return;
    const now = this.soon.filter((q) => q.at <= this.time);
    this.soon = this.soon.filter((q) => q.at > this.time);
    for (const q of now) q.then();
  }

  moving(dt) {
    const c = this.controls, b = c.base, here = new Set(['me']);
    this.walker('me', b.x, b.y, b.z, c.mode === 'walk' && !c.held ? (c.climbing ? 'climb' : c.swimming ? 'swim' : 'walk') : null, dt, { air: c.airborne, vy: c.jump.vy, reach: this.swimView?.fig?.reach });
    // sliding down rock too steep to stand on
    const down = c.airborne && c.feet !== null && c.jump.y < this.ground(b.x, b.z, b.y) + 0.03 ? clamp((-c.jump.vy - 0.6) / 5) : 0;
    this.slid = down > 0 ? 0.12 : Math.max((this.slid ?? 0) - dt, 0);
    if (down > 0) this.slidAt = down;
    this.sliding.set(this.slid > 0 ? MIX.slide * (0.35 + 0.65 * this.slidAt) : 0, { rate: 0.85 + 0.3 * (this.slidAt ?? 0) });
    for (const p of this.net.players.values()) {
      const f = !p.me && this.avatars.figures.get(p.id);
      if (!f) continue;
      const q = f.root.position, mode = this.avatars.riding(p.id) ? null : modeName(p.track.at(-1)?.mode);
      if (Math.hypot(q.x - this.scape.x, q.z - this.scape.z) > FAR.step + 10) continue;
      here.add(p.id);
      this.walker(p.id, q.x, f.last?.y ?? q.y, q.z, ['walk', 'swim', 'climb'].includes(mode) ? mode : null, dt, { air: mode === 'walk' && (f.last?.y ?? q.y) - this.ground(q.x, q.z, f.last?.y ?? q.y) > 0.2, vy: f.vy, reach: f.fig?.reach });
    }
    for (const id of this.feet.keys()) if (!here.has(id)) this.feet.delete(id);
  }

  /** One person, their feet at (x, y, z). */
  walker(id, x, y, z, mode, dt, { air, vy, reach }) {
    let q = this.feet.get(id);
    if (!q || !mode || Math.hypot(x - q.x, z - q.z) > 3 + 12 * dt) {                // riding or in a tent, just come, or put somewhere else
      if (mode) this.feet.set(id, { x, y, z, gone: 0.3, speed: 0, side: 1, air, vy: 0, mode, reach }); else this.feet.delete(id);
      return;
    }
    const d = Math.hypot(x - q.x, z - q.z);
    if (dt > 0) q.speed += (Math.min(d / dt, 12) - q.speed) * (1 - Math.exp(-dt * 10));
    q.x = x; q.y = y; q.z = z;
    if (mode === 'swim' && q.mode !== 'swim' && id !== 'me' && q.vy < -2) this.at('plunge', 'plunge', x, y + 1.4, z, { gain: clamp(-q.vy / 8, 0.25, 1), far: 60 });
    if (mode === 'climb') this.climb(id, q, reach);
    else if (mode === 'walk') {
      if (air && !q.air && vy > 1.5) this.leap(id, q);
      if (!air && q.air) this.land(id, q);
      if (air) q.gone = 0;
      else if ((q.gone += d) >= stride(q.speed) && q.speed > 0.35) { q.gone = 0; q.side = -q.side; this.step(id, q); }
    }
    q.air = air; q.mode = mode; q.reach = reach;
    if (air) q.vy = vy; else if (mode === 'walk') q.vy = 0;
  }

  /** A foot comes down. */
  step(id, q, hard = 1) {
    const u = underfoot(this.island, q.x, q.z, this.weather.now, this.ground, q.y), me = id === 'me', { x, y, z } = q, far = FAR.step;
    const run = clamp((q.speed - 1) / 5), g = hard * (0.4 + 0.6 * run) * any(0.8, 1.1), [name, loud, rate, cut] = GROUND[u.on];
    this.on = u.on;
    if (u.on === 'water' && u.depth > 0.45) { this.at('wade', 'slosh', x, y + u.depth, z, { gain: clamp(u.depth, 0.5, 1.1) * (0.5 + 0.5 * run), rate: 1.05 - 0.2 * clamp(u.depth), cut: 4500, far }); return; }
    this.at('step', name, x, y, z, { gain: g * loud * (u.on === 'water' ? MIX.water / MIX.step : 1), rate: rate * (0.96 + 0.08 * run), cut, far, size: 3 });
    if (u.on !== 'water') this.at('step', 'thud', x, y, z, { gain: g * (u.on === 'rock' ? 0.16 : 0.26), rate: 1.7, cut: 500, far: far * 0.6, vary: 0.15 });    // the weight behind it
    if ((u.on === 'grass' || u.on === 'forest') && u.wet > 0.55) this.at('squelch', 'shallow', x, y, z, { gain: u.wet * g, rate: 0.66, cut: 2600, wait: 0.03, far: far * 0.5 });
    if (u.on === 'grass' && u.meadow > 0.45) this.at('brush', 'turf', x, y + 0.4, z, { gain: u.meadow * (0.5 + 0.5 * run), rate: 1.35, wait: 0.06, far: far * 0.5 });
    if (u.on === 'forest' && chance(0.035)) this.at('twig', 'snap', x, y, z, { gain: any(0.5, 1), rate: any(0.85, 1.2), far });
    if (me && chance(0.6)) this.mine('rustle', 'cloth', { gain: any(0.3, 1) * (0.5 + run), rate: any(1, 1.3), cut: 5000, wait: any(0.05, 0.12), pan: 0.25 * q.side });
  }

  leap(id, q) {
    const u = underfoot(this.island, q.x, q.z, this.weather.now, this.ground, q.y), [name, loud, rate, cut] = GROUND[u.on];
    this.at('jump', name, q.x, q.y, q.z, { gain: 1.3 * loud, rate: rate * 1.1, cut, far: FAR.step });
    if (id === 'me') this.mine('jump', 'cloth', { gain: 0.6, rate: 1.15 });
  }

  land(id, q) {
    const v = clamp(-q.vy / 9, 0, 1.3);
    if (v < 0.08) return;                                                       // off a kerb: just the next step
    const u = underfoot(this.island, q.x, q.z, this.weather.now, this.ground, q.y), [name, loud, rate, cut] = GROUND[u.on], { x, y, z } = q, far = FAR.step * 1.4;
    q.gone = 0;
    if (u.on === 'water') { if (id !== 'me' || u.depth < 0.4) this.at('land', 'plunge', x, y, z, { gain: 0.4 + 0.5 * v, rate: 1.25, far }); return; }            // (your own into deeper water: water(), below)
    this.at('land', 'thud', x, y, z, { gain: 0.3 + 0.8 * v, rate: 1.25 - 0.4 * v, far });
    this.at('land', name, x, y, z, { gain: loud * (0.4 + 0.5 * v), rate: rate * 0.88, cut, far });
    this.at('land', name, x, y, z, { gain: loud * (0.3 + 0.3 * v), rate, cut, wait: 0.05, far });                 // the other foot
  }

  /** Hands and boots by turns, as the clip reaches for the rock. */
  climb(id, q, reach) {
    if (reach === undefined || q.reach === undefined) return;
    const now = Math.floor(reach * 4), was = Math.floor(q.reach * 4);
    if (now === was || !this.rested(`climb ${id}`, 0.12, this.time)) return;
    const { x, y, z } = q, far = FAR.step;
    if (now % 2) this.at('climb', 'scrape', x, y + 0.2, z, { gain: any(0.5, 1), rate: any(0.9, 1.2), far });
    else { this.at('climb', 'thud', x, y + 1.7, z, { gain: 0.5, rate: 2.4, cut: 2400, far }); this.at('climb', 'stone', x, y + 1.7, z, { gain: 0.45, rate: 1.3, far }); }
    if (chance(0.1)) this.at('climb', 'grit', x, y, z, { gain: any(0.3, 0.7), wait: 0.1, far });
  }

  water(swimView) {
    this.swimView = swimView;
    also(this.controls.swim, 'onSplash', (v) => { const b = this.controls.base; if (this.rested('splash', 0.5, this.time)) this.at('plunge', 'plunge', b.x, b.y + 1.5, b.z, { gain: clamp(v / 9, 0.2, 1.1), rate: 1.15 - 0.25 * clamp(v / 9), far: 60 }); });
    swimView.onStir = (id, kind, x, y, z, hard) => {
      if (kind === 'hand') this.at('stroke', 'slosh', x, y, z, { gain: 0.45 + 0.55 * hard, rate: any(1.05, 1.25), far: FAR.step });
      else if (kind === 'sweep') this.at('stroke', 'slosh', x, y, z, { gain: 0.45, rate: 0.8, cut: 2600, far: FAR.step });
      else this.at('tread', 'slosh', x, y, z, { gain: any(0.5, 1), rate: 0.62, cut: 1700, far: 18 });
    };
  }

  // ------------------------------------------------------------ wood
  gathering({ pack, loose }) {
    also(loose, 'apply', (e, was) => {
      if (e.t === 'gone' && was) this.wood('pick', was.item, was.x, was.y, was.z);
      else if (e.t === 'lies') { const { item, n, x, y, z } = e.drop; this.wood('drop', item, x, y, z, n); }
      else if (e.t === 'got') this.mine('pack', 'cloth', { wait: 0.16, rate: 0.95 });
    }, (e) => (e.t === 'gone' ? this.spot(loose.find(e.id)) : null));
  }

  /** (What find() gives lies in the world for wood that grows there too, but may have no height of its own.) */
  spot(it) { return it && { item: it.item, x: it.x, z: it.z, y: Number.isFinite(it.y) ? it.y : this.ground(it.x, it.z) }; }

  /** A piece of wood picked up ('pick') or landing ('drop'), n of them. (Or a fish.) */
  wood(what, item, x, y, z, n = 1, wait = 0) {
    if (ITEMS[item]?.fish) { this.at(what, 'shallow', x, y, z, { gain: 0.5, rate: 0.75, cut: 3500, wait }); this.at(what, 'thud', x, y, z, { gain: 0.35, rate: 1.7, cut: 900, wait }); return; }
    const down = what === 'drop';
    for (let k = 0, m = Math.min(n, 5); k < m; k++) {
      const how = { wait: wait + k * any(0.05, 0.11), gain: any(0.7, 1) * (k ? 0.7 : 1) };
      if (item === 'log') {
        this.at(down ? 'log' : what, 'knock', x, y, z, { ...how, rate: down ? 0.72 : 0.95 });
        if (down) this.at('log', 'thud', x, y, z, { ...how, gain: 0.9 * how.gain, rate: 0.95 }); else this.at('pick', 'scrape', x, y, z, { ...how, gain: 0.3, rate: 0.8, cut: 3000 });
      } else this.at(what, 'stick', x, y, z, { ...how, rate: item === 'driftwood' ? 0.8 : 1.15, cut: item === 'driftwood' ? 5000 : 12000 });
    }
    if (!down) this.at('pick', 'earth', x, y, z, { gain: 0.3, rate: 1.2 });               // the ground it lay on
  }

  // ------------------------------------------------------------ camp
  camp({ fires, felling, snags, tents, sleep, steps }) {
    also(fires, 'apply', (e, was) => {
      const f = fires.all.get(e.fire?.id ?? e.id);
      if (!f || (e.t !== 'fire' && e.t !== 'fed')) return;
      const { x, y, z } = f;
      if (e.t === 'fire') for (let k = 0; k < 6; k++) this.at('stones', 'clack', x, y, z, { wait: k * 0.085 + any(0, 0.03), rate: any(0.6, 0.85), gain: any(0.6, 1) });
      if (e.t === 'fire' || !was) {
        for (let k = 0; k < 3; k++) this.at('drop', 'stick', x, y, z, { wait: 0.2 + k * any(0.08, 0.13), gain: any(0.3, 0.6), rate: any(1, 1.3) });
        this.at('strike', 'strike', x, y, z, { wait: e.t === 'fire' ? 0.5 : 0.1 });
      } else this.wood('drop', e.item, x, y + 0.25, z);
    }, (e) => fires.all.get(e.id)?.lit);

    also(snags, 'onStroke', (t, e) => {
      const y = t.y + 0.8, how = { far: FAR.chop, size: 3 }, down = !felling.find(t.id);
      this.at('chop', 'knock', t.x, y, t.z, { ...how, rate: any(0.78, 0.86) });
      this.at('chop', 'crack', t.x, y, t.z, { ...how, gain: 0.55, rate: 0.9 });
      if (!down) return;
      for (let k = 0; k < 7; k++) this.at('fell', 'crack', t.x, y, t.z, { ...how, wait: 0.1 + 1.1 * (k / 7) ** 0.8, gain: 0.35 + 0.09 * k, rate: any(0.55, 0.8) });       // the last of the trunk giving way
    });
    also(snags, 'crash', (t, m) => {
      const a = m.a ?? 0, x = t.x + Math.cos(a) * 4, z = t.z + Math.sin(a) * 4, y = this.ground(x, z), far = FAR.crash, size = 8;
      this.at('crash', 'thud', x, y, z, { rate: 0.55, far, size });
      this.at('crash', 'thud', x, y, z, { rate: 0.7, gain: 0.6, wait: 0.12, far, size });
      for (let k = 0; k < 9; k++) this.at('crash', k % 3 ? 'crack' : 'knock', x + any(-2, 2), y, z + any(-2, 2), { wait: 0.45 * Math.random() ** 1.6, gain: any(0.25, 0.6), rate: any(0.5, 0.85), far, size });
      for (let k = 0; k < 3; k++) this.at('crash', 'splinter', x + any(-3, 3), y, z + any(-3, 3), { wait: any(0.4, 1.3), gain: any(0.15, 0.35), rate: any(0.6, 0.95), far: far * 0.4, size: 5 });      // bits of it coming down after
      for (let k = 0; k < 3; k++) this.at('crash', 'earth', x, y, z, { wait: k * 0.09, gain: 0.5, rate: 0.6, far: far * 0.4, size });
    });

    also(tents, 'onEvent', (e, t) => {
      const tent = t ?? e.tent ?? tents.all.get(e.id);
      if (!tent) return;
      const { x, z } = tent, y = this.ground(x, z), flap = (n, gain = 1, rate = 0.85) => { for (let k = 0; k < n; k++) this.at('cloth', 'cloth', x, y + 0.4, z, { wait: k * any(0.14, 0.24), gain: gain * any(0.6, 1), rate }); };
      if (e.t === 'laid' || e.t === 'struck') flap(4);
      else if (e.t === 'door') { this.at('cloth', 'swish', x, y + 0.6, z, { rate: 0.9 }); flap(1, 0.6); }
      else if (e.t === 'hit' && steps[e.step].kind === 'pole') { flap(3); this.at('peg', 'stick', x, y, z, { gain: 0.5, rate: 1.1 }); }
      else if (e.t === 'hit') { this.at('peg', 'stick', x, y, z, { rate: 1.45 + 0.12 * (e.n ?? 1), gain: 0.8 }); this.at('peg', 'thud', x, y, z, { rate: 1.6, gain: 0.5 }); }      // higher as it goes in
    });
    also(sleep, 'onBed', (who) => {                         // into the quilt, or out of it
      const t = [...tents.tents.all.values()].find((o) => o.owner === who);
      if (t) for (let k = 0; k < 3; k++) this.at('cloth', 'cloth', t.x, this.ground(t.x, t.z) + 0.3, t.z, { wait: k * any(0.18, 0.3), gain: any(0.35, 0.6), rate: any(0.7, 0.8) });
    });
  }

  // ------------------------------------------------------------ getting on and off
  boarding(vehicles) {
    also(vehicles, 'onEvent', (e, a) => {
      if (!a || !['on', 'off', 'helm'].includes(e.t)) return;
      const { x, z } = a, y = Math.max(this.ground(x, z), 0) + 0.5;
      this.at('aboard', 'cloth', x, y, z, { gain: 0.7, rate: 0.9 });
      if (a.kind !== 'atv') this.at('aboard', 'knock', x, y, z, { gain: a.kind === 'boat' ? 0.6 : 0.35, rate: a.kind === 'boat' ? 0.5 : 0.8, cut: 1400, wait: 0.12 }); else this.at('aboard', 'clank', x, y, z, { gain: 0.3, rate: 0.8, cut: 2500, wait: 0.1 });
    });
  }

  /** A paddle's blade going into the water, or coming out of it and dripping: hardly more than a whisper, going easy. */
  stroke(what, x, y, z, hard) {
    if (what === 'dip') { this.at('paddle', 'slosh', x, y, z, { gain: 0.25 + 0.55 * hard, rate: any(0.9, 1.05), cut: 1500 + 1700 * hard, far: 30 + 25 * hard }); return; }
    for (let k = 0; k < 2 + (hard > 0.5 ? 1 : 0); k++) this.at('paddle', 'plop', x, y, z, { gain: any(0.08, 0.2), rate: any(1.5, 2.1), wait: 0.06 + k * any(0.12, 0.2), far: 18 });
  }

  // ------------------------------------------------------------ thunder, as long after the flash as it takes to come
  storm(dt) {
    for (const b of this.bolts) {
      if ((b.left -= dt) > 0) continue;
      b.done = true;
      const near = clamp(1.25 - b.far / 1800), how = { pan: 0.6 * b.side * near, bus: 'ambience' };
      const say = (name, gain, more) => this.count(name, this.engine.hit(name, { gain: gain * MIX.thunder, ...how, ...more }));
      if (near > 0.15) say('thunder', 0.35 + 0.75 * near, { cut: 1200 + 16000 * near ** 2, rate: any(0.92, 1.06) });
      if (near < 0.6) say('rumble', 0.65 * clamp(1.15 - b.far / 7000, 0.2), { cut: clamp(1500 - b.far / 6, 350, 1500), rate: any(0.8, 1), wait: near > 0.15 ? 1.2 : 0 });
    }
    this.bolts = this.bolts.filter((b) => !b.done);
  }

  // ------------------------------------------------------------ menus, and friends coming and going
  menus({ ui, pack, net }) {
    let open = false;
    also(ui, 'onPause', (on) => { if (on !== open) this.mine('menu', 'swish', { rate: on ? 1.15 : 0.92, gain: on ? 1 : 0.75 }); open = on; });
    also(ui, 'onNo', () => { if (this.rested('no', 0.25)) this.mine('no', 'knock', { rate: 0.8, cut: 1600, vary: 0.02 }); });
    const tap = (gain, rate) => { if (this.rested('tap', 0.045)) this.mine('tap', 'stick', { gain, rate, cut: 3800 }); };
    document.addEventListener('click', (e) => { if (!(e.target instanceof Element)) return; const b = e.target.closest('button, input[type=radio], input[type=checkbox], summary'); if (b && !b.disabled && !b.closest('.ui-slots')) tap(1, 1.5); }, { capture: true });
    also(pack, 'select', (k, was) => { if (pack.selected !== was) tap(0.6, 2); }, () => pack.selected);
    also(pack, 'move', (a, b) => { if (a !== b) this.mine('pack', 'cloth', { rate: 1.1 }); });
    // a friend at the door: two knocks as they come, one lower as they go
    const others = () => new Set([...net.players.values()].filter((p) => !p.me).map((p) => p.id));
    let who = others(), role = net.role;
    also(net, 'onChange', () => {
      const now = others(), same = net.role === role;
      if (same && [...now].some((id) => !who.has(id))) [0, 0.2].forEach((wait) => this.mine('friend', 'knock', { rate: 1.12, wait, vary: 0.01 }));
      else if (same && [...who].some((id) => !now.has(id))) this.mine('friend', 'knock', { rate: 0.8, cut: 2500, vary: 0.01 });
      else if (net.role === 'client' && role !== 'client') [0, 0.16, 0.32].forEach((wait) => this.mine('friend', 'knock', { rate: 1.12, wait, gain: 0.7, vary: 0.01 }));      // you're in
      who = now; role = net.role;
    });
    also(net, 'onEnded', () => [0, 0.28].forEach((wait) => this.mine('friend', 'thud', { rate: 0.9 - wait, wait, vary: 0.01 })));
  }
}
