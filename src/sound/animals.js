// The sounds animals make. The deer first: hooves on whatever ground it is, hardly heard at a walk and drumming as they go; a forefoot
// stamped; and the alarm, blown hard through the nose. They have nothing else to say to anyone. The eagles: their thin
// chattering call, the beat of their wings close by, and the water as they take a fish. The ravens croak and knock, and croak as they fly; the gulls
// have their long call, single cries on the wing, more of them the more they're after something, and a low cackle when they're uneasy.
// The songbirds sing as they're seen to, and further off than they're drawn: the thrush its one long note, the wren without a breath; the chickadees talk all day long.
// The seals blow as they come up, grunt at one another on the beach, slap along over the stones, and go in with a splash.
// The red squirrel barks at whoever comes near its tree, as its whole body jerks; rattles, to tell the others whose woods these are; and its claws are heard on the bark.
// The great horned owls hoot, he deep and she higher, and are heard far off through the woods at night. Their wings make no sound, as in life.
// The loons wail across the water, and laugh when something worries them; harlequins squeak; a goldeneye drake buzzes as he throws back his head, and their wings whistle.
// The sooty grouse hoots from high in a fir, so low that it's hard to say from where, and goes up from underfoot with a roar of wings.
// The great blue herons croak, deep and harsh, above all as they're put up; their big wings are heard close by, and so is the water as they strike.
// The river otters huff at whoever they come up to look at, chirp to keep together, and chuckle at play; and there's the water, their feet, and what they're eating.
// The minks say next to nothing: a hiss at somebody close by, and now and then a screech as one bolts.
// The sea otters knock clams on a stone, and are heard at it over the water; a pup cries, high and thin, and its mother murmurs to it.
// The sea lions roar, all day and at each other, and are heard long before they're seen; growl at whoever shoves them; blow as they come up; and go in with a great splash.
// The humpbacks blow: a deep rush of air that carries a mile over calm water, close by with the breath in after it; their flippers and flukes come down on the water
// with a crack; and a breach is a boom, some time after it's seen. The orcas blow shorter and sharper, one after another, and slap their tails. They're not heard calling: that is done under water,
// and those that live as these do keep quiet anyway.
// The brown bear says nothing: a huff as he notices somebody close or makes off, the air tried through a wide nose; and otherwise there are his feet, his digging, and the stone he turns over. He never growls or roars.
import { ACT } from '../game/deer.js';
import { ACT as SEAL } from '../game/seals.js';
import { ACT as DOING, BARKS } from '../game/squirrels.js';
import { ACT as DOES, TOUCH } from '../game/eagles.js';
import { ACT as OWL } from '../game/owls.js';
import { ACT as HERON } from '../game/herons.js';
import { ACT as GROUSE, LEAP } from '../game/grouse.js';
import { ACT as OTTER } from '../game/otters.js';
import { ACT as GOAT } from '../game/goats.js';
import { ACT as BEAR, STONE } from '../game/bears.js';
import { ACT as MINK } from '../game/minks.js';
import { ACT as SEA, BLOWS, HAS, ROUND } from '../game/seaOtters.js';
import { ACT as LION } from '../game/seaLions.js';
import { BOW, GROUSE_FROM, HERON_FROM, LOON_FROM, OWL_FROM } from './synth.js';
import { underfoot } from './underfoot.js';
import { also, GROUND } from './doings.js';

const any = (a, b) => a + (b - a) * Math.random(), clamp = (x, a = 0, b = 1) => Math.min(Math.max(x, a), b);
const FAR = { whoof: 115, snuffle: 38, tread: 20, gallop: 95, turning: 55, spout: 1500, slam: 1900, kwoof: 850, tail: 1200, bellow: 440, grouch: 130, blow: 95, dash: 170, puff: 48, grunt: 85, slap: 34, dip: 60, snort: 170, stamp: 45, step: 16, run: 75, chatter: 480, wings: 45, strike: 150, croak: 420, tok: 130, gull: 330, kek: 90, settle: 40, thrush: 215, wren: 125, dee: 75, tsip: 42, scold: 45, flutter: 11, bark: 85, rattle: 150, alarm: 240, squeak: 40, claws: 15, hoot: 640, wail: 760, laugh: 420, hoo: 60, squeal: 75, peent: 95, growl: 60, whistler: 130, dive: 38, fraank: 420, booms: 520, boom: 90, burst: 85, huff: 75, chirp: 130, chuckle: 32, plop: 42, paws: 17, crunch: 20, hiss: 26, screech: 80, patter: 12, pebble: 14, whee: 280, coo: 34, knock: 150, bleat: 95, hoof: 26, leap: 85 };               // m
const STAMP = 1.65;                     // s into the clip that the foot comes down (blender/deer_moves.py)
/** When hooves land in each gait, as shares of a stride: those that come down as good as together are one sound. */
const LANDS = { walk: [0, 0.25, 0.5, 0.75], trot: [0, 0.5], bound: [0.02], gallop: [0, 0.14, 0.42, 0.55] };

export class AnimalSounds {
  /** deer: Deer; view: DeerView; the rest: the birds' views. */
  constructor({ doings, scape, island, ground, weather, deer, view, sealView, eagleView, ravenView, gullView, squirrelView, owlView, heronView, grouseView, otterView, minkView, seaOtterView, seaLionView, humpbackView, orcaView, goatView, bearView, waterfowl, singers }) {
    Object.assign(this, { doings, scape, island, ground, weather, view, sealView, eagleView, ravenView, gullView, squirrelView, owlView, heronView, grouseView, otterView, minkView, seaOtterView, seaLionView, goatView, bearView, waterfowl, singers });
    also(otterView, 'onSplash', (x, y, z, hard) => this.doings.at('otter', 'slosh', x, y, z, { size: 1.8, far: FAR.plop * (0.5 + hard), gain: 0.2 + 0.9 * hard, rate: 1.75 - 0.35 * hard, vary: 0.08 }));
    also(otterView, 'onShake', (x, y, z) => { for (const [wait, gain] of [[0, 0.35], [0.22, 0.5], [0.45, 0.4]]) this.doings.at('otter', 'cloth', x, y, z, { size: 1.4, far: FAR.paws, gain, rate: 2.1, vary: 0.1, wait }); });
    also(minkView, 'onSplash', (x, y, z, hard) => this.doings.at('mink', 'slosh', x, y, z, { size: 1.3, far: FAR.plop * (0.3 + hard), gain: 0.15 + 0.9 * hard, rate: 2.1 - 0.4 * hard, vary: 0.08 }));
    also(minkView, 'onShake', (x, y, z) => { for (const [wait, gain] of [[0, 0.25], [0.17, 0.35], [0.34, 0.25]]) this.doings.at('mink', 'cloth', x, y, z, { size: 1, far: FAR.patter, gain, rate: 2.6, vary: 0.1, wait }); });
    also(seaOtterView, 'onSplash', (x, y, z, hard) => this.doings.at('seaotter', 'slosh', x, y, z, { size: 2.2, far: FAR.plop * (0.6 + hard), gain: 0.2 + 0.9 * hard, rate: 1.6 - 0.3 * hard, vary: 0.08 }));
    also(heronView, 'onSplash', (x, y, z, hard) => this.doings.at('heron', 'slosh', x, y, z, { size: 2.2, far: FAR.dive * (0.5 + hard), gain: 0.15 + 0.7 * hard, rate: 1.6 - 0.2 * hard, vary: 0.08 }));
    for (const kind in waterfowl) also(waterfowl[kind], 'onSplash', (x, y, z, hard) => { const loon = kind === 'loon'; this.doings.at(kind, 'slosh', x, y, z, { size: loon ? 2.2 : 1.6, far: FAR.dive * (0.6 + hard), gain: 0.25 + 0.55 * hard, rate: (loon ? 1.45 : 1.85) - 0.2 * hard, vary: 0.08 }); });
    also(gullView, 'onSplash', (x, y, z) => this.doings.at('gull', 'slosh', x, y, z, { size: 2, far: FAR.settle, gain: 0.45, rate: 1.7 }));
    also(sealView, 'onSplash', (x, y, z, hard) => { if (hard > 0.4) this.doings.at('seal', 'plunge', x, y, z, { size: 3, far: FAR.dip * 1.6, gain: 0.9 * hard, rate: 1.35 }); this.doings.at('seal', 'slosh', x, y, z, { size: 3, far: FAR.dip, gain: 0.4 + 0.5 * hard, rate: 1.15, wait: hard > 0.4 ? 0.15 : 0 }); });
    also(sealView, 'onBreath', (x, y, z, size) => this.doings.at('seal', 'puff', x, y, z, { size: 3.5, far: FAR.puff, gain: 0.35 + 0.65 * Math.min(size, 1), rate: size < 0.8 ? 1.2 : 1, vary: 0.05 }));
    also(seaLionView, 'onSplash', (x, y, z, hard) => { if (hard > 0.35) this.doings.at('sealion', 'plunge', x, y, z, { size: 4, far: FAR.dash, gain: 0.75 * hard, rate: 1.05 }); this.doings.at('sealion', 'slosh', x, y, z, { size: 3.5, far: FAR.dash * (0.3 + 0.7 * hard), gain: 0.3 + 0.45 * hard, rate: 1.05, wait: hard > 0.35 ? 0.15 : 0 }); });
    const late = (x, z) => (this.scape.x === undefined ? 0 : Math.hypot(x - this.scape.x, z - this.scape.z) / 343);
    also(humpbackView, 'onBlow', (x, y, z, size) => this.doings.at('humpback', 'spout', x, y + 1, z, { size: 24, far: FAR.spout, gain: 0.85, rate: 1 / Math.sqrt(size), vary: 0.05, wait: late(x, z) }));
    also(humpbackView, 'onSplash', (x, y, z, size) => {
      const whole = size > 0.75, wait = late(x, z), how = { size: 20 + 25 * size, far: FAR.slam * (0.4 + 0.6 * Math.min(size, 1)), vary: 0.05 };
      this.doings.at('humpback', 'smack', x, y + 1, z, { ...how, gain: 0.55 + 0.55 * size, rate: whole ? 0.62 : size > 0.5 ? 0.88 : 1.2, wait });
      this.doings.at('humpback', 'plunge', x, y + 1, z, { ...how, far: how.far * 0.5, gain: 0.7 * size, rate: whole ? 0.5 : 0.8, wait });
      if (whole) this.doings.at('humpback', 'slosh', x, y + 1, z, { ...how, far: how.far * 0.4, gain: 0.7, rate: 0.5, wait: wait + 0.9 });
    });
    // (an orca's sizes come as shares of a humpback's: 0.18 the calf to 0.5 the bull, and what it strikes the water with as much less, 0.03 to 0.45)
    also(orcaView, 'onBlow', (x, y, z, size) => this.doings.at('orca', 'kwoof', x, y + 0.5, z, { size: 14, far: FAR.kwoof * (0.45 + 1.3 * Math.min(size, 0.5)), gain: 0.4 + 0.9 * size, rate: clamp(0.65 / Math.sqrt(size), 0.9, 1.5), vary: 0.05, wait: late(x, z) }));
    also(orcaView, 'onSplash', (x, y, z, size) => {
      const wait = late(x, z), hard = clamp(size / 0.4), how = { size: 6 + 16 * hard, far: FAR.tail * (0.12 + 0.88 * hard), vary: 0.06 };
      if (hard > 0.55) this.doings.at('orca', 'smack', x, y + 0.5, z, { ...how, gain: 0.3 + 0.5 * hard, rate: 1.45 - 0.4 * hard, wait });
      if (hard > 0.2) this.doings.at('orca', 'plunge', x, y + 0.5, z, { ...how, far: how.far * 0.45, gain: 0.7 * hard, rate: 1.25 - 0.35 * hard, wait });
      this.doings.at('orca', 'slosh', x, y + 0.5, z, { ...how, far: how.far * 0.3, gain: 0.25 + 0.5 * hard, rate: 1.4 - 0.5 * hard, wait: wait + 0.1 });
    });
    also(seaLionView, 'onBreath', (x, y, z, size) => this.doings.at('sealion', 'puff', x, y, z, { size: 4, far: FAR.blow, gain: 0.3 + 0.35 * Math.min(size, 1.2), rate: size < 0.8 ? 0.95 : 0.78, vary: 0.06 }));
    also(deer, 'onSnort', (e) => this.snort(e));
    also(eagleView, 'onSplash', (x, y, z) => { const D = this.doings, how = { size: 4, far: FAR.strike }; D.at('eagle', 'plunge', x, y, z, { ...how, gain: 1.1, rate: 1.75 }); D.at('eagle', 'slosh', x, y, z, { ...how, gain: 0.9, rate: 1.3, wait: 0.12 }); });
    this.forget();
  }
  forget() { this.was = new Map(); this.birds = new Map(); this.others = new Map(); this.small = new Map(); this.seals = new Map(); this.squirrels = new Map(); this.owls = new Map(); this.fowl = new Map(); this.tall = new Map(); this.grouse = new Map(); this.otters = new Map(); this.minks = new Map(); this.rafts = new Map(); this.crowd = new Map(); this.goats = new Map(); this.bears = new Map(); this.cried = {}; }

  /** One blows, and now and then again as it goes. */
  snort({ x, z }) {
    const S = this.scape, D = this.doings;
    if (S.x === undefined) return;
    const y = this.ground(x, z) + 1.1, late = Math.hypot(x - S.x, z - S.z) / 343, how = { size: 7, far: FAR.snort, vary: 0.06 };
    D.at('deer', 'snort', x, y, z, { ...how, wait: late });
    if (Math.random() < 0.5) D.at('deer', 'snort', x + any(-5, 5), y, z + any(-5, 5), { ...how, wait: late + any(0.8, 1.3), gain: 0.6 });
  }

  update() {
    if (this.scape.x === undefined) return;
    if (this.eagleView.ready) this.eagles();
    if (this.sealView.ready) this.ashore();
    const others = new Map();
    if (this.ravenView.ready) this.flyers('raven', this.ravenView, others);
    if (this.gullView.ready) this.flyers('gull', this.gullView, others);
    this.others = others;
    const small = new Map();
    for (const kind in this.singers) if (this.singers[kind].ready) this.sing(kind, this.singers[kind], small);
    this.small = small;
    if (this.squirrelView.ready) this.chatterers();
    if (this.owlView.ready) this.hooters();
    if (this.heronView.ready) this.herons();
    if (this.grouseView.ready) this.hens();
    if (this.otterView.ready) this.family();
    if (this.goatView.ready) this.climbers();
    if (this.bearView.ready) this.bruin();
    if (this.minkView.ready) this.slinkers();
    if (this.seaOtterView.ready) this.floaters();
    if (this.seaLionView.ready) this.rookery();
    const fowl = new Map();
    for (const kind in this.waterfowl) if (this.waterfowl[kind].ready) this.afloat(kind, this.waterfowl[kind], fowl);
    this.fowl = fowl;
    if (!this.view.ready) return;
    const D = this.doings, now = new Map();
    for (const [id, r] of this.view.rigs) {
      const p = r.root.position, d = Math.hypot(p.x - this.scape.x, p.z - this.scape.z);
      if (d > FAR.run) continue;
      const n = { phase: r.phase, gait: r.gait, act: r.act, since: r.since }, was = this.was.get(id);
      now.set(id, n);
      if (!was) continue;
      if (n.act === ACT.stamp && n.since >= STAMP && !(was.act === ACT.stamp && was.since >= STAMP)) D.at('deer', 'thud', p.x, p.y, p.z, { size: 3, far: FAR.stamp, rate: 1.7, gain: 0.55, cut: 1800 });
      if (r.going < 0.5 || was.gait !== n.gait || was.phase === n.phase) continue;
      const hard = clamp((r.speed - 1.5) / 6), far = FAR.step + (FAR.run - FAR.step) * hard;
      if (d > far) continue;
      for (const at of LANDS[n.gait]) if ((at - was.phase + 1) % 1 <= (n.phase - was.phase + 1) % 1 && at !== was.phase) this.hoof(p, hard, far);
    }
    this.was = now;
  }

  /** The seals on the beach. */
  ashore() {
    const D = this.doings, S = this.scape, now = new Map(), time = performance.now() / 1000, C = (this.cried.seal ??= { at: 0 });
    for (const [id, r] of this.sealView.rigs) {
      const p = r.root.position, d = Math.hypot(p.x - S.x, p.z - S.z), h = r.clips.hump, n = { act: r.act, t: time, at: h.t / h.long }, was = this.seals.get(id);
      now.set(id, n);
      if (!was || d > FAR.grunt || n.act > SEAL.hump) continue;
      const roused = was.act !== n.act && (n.act === SEAL.watch || n.act === SEAL.hump), often = roused ? 0.22 : 0.012 * (time - was.t);        // now and then; or as something disturbs it
      if (time - C.at > 1.6 && Math.random() < often) { C.at = time; D.at('seal', 'grunt', p.x, p.y + 0.3, p.z, { size: 4, far: FAR.grunt, vary: 0.05, rate: r.size < 0.8 ? 1.4 : 1 / r.size, wait: d / 343 }); }
      if (n.act !== SEAL.hump || r.speed < 0.25 || d > FAR.slap || !(was.at < 0.55 && n.at >= 0.55)) continue;
      const on = GROUND[underfoot(this.island, p.x, p.z, this.weather.now, this.ground).on], hard = clamp(r.speed / 1.4, 0.3, 1);
      D.at('seal', 'thud', p.x, p.y, p.z, { size: 2.5, far: FAR.slap, gain: 0.55 * hard, rate: 1.15, cut: 1400 });
      D.at('seal', on[0], p.x, p.y, p.z, { size: 2.5, far: FAR.slap, gain: 0.5 * on[1] * hard, rate: on[2] * 0.8, cut: on[3] });
    }
    this.seals = now;
  }

  /** The sea lions: roars and growls as their mouths open (`marks` in sealion.json), and the slap of flippers on wet rock. */
  rookery() {
    const D = this.doings, S = this.scape, now = new Map(), time = performance.now() / 1000, C = (this.cried.lion ??= { at: 0 });
    for (const [id, r] of this.seaLionView.rigs) {
      const p = r.root.position, d = Math.hypot(p.x - S.x, p.z - S.z), c = r.clips, on = ['roar', 'threat', 'grumble'].find((n) => LION[n] === r.act), gait = r.act === LION.hurry ? c.hurry : r.act === LION.walk || r.act === LION.climb ? c.walk : null;
      const n = { act: r.act, at: on ? c[on].t / c[on].long : 0, step: gait ? gait.t / gait.long : 0 }, was = this.crowd.get(id);
      now.set(id, n);
      if (!was || was.act !== n.act || d > FAR.bellow) continue;
      const passed = (a, b, m) => (b >= a ? a < m && b >= m : a < m || b >= m), voice = (r.size < 0.8 ? 1.5 : r.size > 1.1 ? 0.8 : 1.12) * (0.95 + 0.1 * r.phase);        // each its own
      if (on) for (const m of this.seaLionView.info.clips[on].marks) {
        if (!passed(was.at, n.at, m) || time - C.at < 0.3) continue;
        C.at = time;
        const full = on === 'roar' || (on === 'threat' && Math.random() < 0.4);
        D.at('sealion', full ? 'bellow' : 'grouch', p.x, p.y + 1, p.z, { size: full ? 9 : 5, far: full ? FAR.bellow * Math.min(0.6 + 0.4 * r.size, 1) : FAR.grouch, gain: full ? (on === 'roar' ? 1 : 0.75) : 0.7, rate: voice, vary: 0.05, wait: d / 343 });
      }
      if (!gait || r.speed < 0.2 || d > FAR.slap) continue;
      const hard = clamp(r.speed / 1.8, 0.2, 1);
      for (const m of [0.05, 0.55]) if (passed(was.step, n.step, m)) D.at('sealion', 'thud', p.x, p.y, p.z, { size: 2.5, far: FAR.slap, gain: 0.5 * hard, rate: 1.25 / Math.sqrt(r.size), cut: 1700 });
    }
    this.crowd = now;
  }

  /** The brown bear. */
  bruin() {
    const D = this.doings, S = this.scape, now = new Map(), time = performance.now() / 1000, C = (this.cried.bear ??= { at: 0, sniffed: 0 });
    for (const [id, r] of this.bearView.rigs) {
      const p = r.root.position, d = Math.hypot(p.x - S.x, p.y - S.y, p.z - S.z), n = { act: r.act, since: r.since, phase: r.phase, v: r.v, t: time, dig: r.clips.dig.t / r.clips.dig.long, rub: r.clips.rub.t / r.clips.rub.long }, was = this.bears.get(id);
      now.set(id, n);
      if (!was || d > FAR.whoof) continue;
      const dt = Math.min(time - was.t, 0.5), late = d / 343, on = (act, t) => n.act === act && n.since >= t && !(was.act === act && was.since >= t), by = (a, b, m) => (b >= a ? a < m && b >= m : a < m || b >= m);
      const say = (name, how) => D.at('bear', name, p.x, p.y + 0.9, p.z, { size: 4, wait: late, vary: 0.05, ...how });
      const ground = GROUND[underfoot(this.island, p.x, p.z, this.weather.now, this.ground).on], tread = (loud, far, rate = 0.8) => { say(ground[0], { far, gain: ground[1] * loud, rate: ground[2] * rate, cut: ground[3] }); if (loud > 0.3) say('thud', { far, gain: 0.55 * loud, rate: 0.95, cut: 900 }); };
      if (time - C.at > 5 && ((on(BEAR.watch, 0) && Math.random() < 0.45 && d < 60) || (was.v < 2.9 && n.v >= 2.9))) { C.at = time; say('whoof', { far: FAR.whoof, gain: n.v > 2.5 ? 1 : 0.6 }); }
      if (time - C.sniffed > 6 && d < FAR.snuffle && [BEAR.sniff, BEAR.tall, BEAR.watch].includes(n.act) && Math.random() < dt * 0.35) { C.sniffed = time; say('snuffle', { far: FAR.snuffle, gain: 0.8 }); }
      if (on(BEAR.drop, 1.05)) tread(0.7, FAR.turning);
      if (n.act === BEAR.dig && was.act === BEAR.dig) for (const m of [0.2, 0.7]) if (by(was.dig, n.dig, m)) tread(0.5, FAR.tread * 1.6, 0.9);
      if (n.act === BEAR.rub && was.act === BEAR.rub) for (const m of [0.1, 0.6]) if (by(was.rub, n.rub, m)) say('claws', { far: FAR.tread * 1.4, gain: 0.6, rate: 0.5, vary: 0.1 });
      if (n.act === BEAR.shake) for (const t of [0.35, 0.75, 1.15]) if (on(BEAR.shake, t)) say('cloth', { far: FAR.tread * 1.5, gain: 0.6, rate: 1.1, vary: 0.1 });
      if (n.act === BEAR.turnstone) { if (on(BEAR.turnstone, STONE.begin * 6.2)) say('stone', { far: FAR.turning * 0.6, gain: 0.35, rate: 0.75 }); if (on(BEAR.turnstone, STONE.end * 6.2)) { say('stone', { far: FAR.turning, gain: 0.8, rate: 0.6 }); say('thud', { far: FAR.turning, gain: 0.4, rate: 1.1, cut: 900 }); } }
      if (n.act !== BEAR.go || r.v < 0.15 || was.phase === n.phase) continue;
      const hard = clamp((r.v - 1.4) / 6), far = FAR.tread + (FAR.gallop - FAR.tread) * hard;          // (on soft soles: a walking bear is hardly to be heard)
      if (d < far) for (const at of LANDS[r.gait === 'run' || r.gait === 'lope' ? 'gallop' : r.gait === 'amble' ? 'trot' : 'walk']) if ((at - was.phase + 1) % 1 <= (n.phase - was.phase + 1) % 1 && at !== was.phase) tread(0.2 + 0.7 * hard, far);
    }
    this.bears = now;
  }

  /** The mountain goats: hooves on rock, which carry when they go up in a hurry, with a pebble or two let loose; and a quiet bleat between a nanny and her young. */
  climbers() {
    const D = this.doings, S = this.scape, now = new Map(), time = performance.now() / 1000, C = (this.cried.goat ??= { at: 0 });
    for (const [id, r] of this.goatView.rigs) {
      const p = r.root.position, d = Math.hypot(p.x - S.x, p.y - S.y, p.z - S.z), n = { act: r.act, since: r.since, phase: r.phase, t: time }, was = this.goats.get(id);
      now.set(id, n);
      if (!was || d > FAR.bleat) continue;
      const dt = Math.min(time - was.t, 0.5), late = d / 343, passed = (act, t) => n.act === act && n.since >= t && !(was.act === act && was.since >= t);
      const under = p.y > this.ground(p.x, p.z) + 0.3 ? 'rock' : null;                 // (up on a ledge)
      if (passed(GOAT.land, 0)) { this.clack(p, 0.95, FAR.leap, under, late); this.clack(p, 0.7, FAR.leap, under, late + 0.09); this.pebbles(p, 0.7, late); }
      if (passed(GOAT.gather, 0.3)) this.clack(p, 0.5, FAR.hoof * 1.6, under, late);
      for (const turn of [GOAT.turnL, GOAT.turnR]) for (const t of [0.5, 0.75, 1.9, 2.1]) if (passed(turn, t)) this.clack(p, 0.35, FAR.hoof, under, late);
      if (passed(GOAT.paw, 0.6) || passed(GOAT.paw, 1.3)) this.clack(p, 0.3, FAR.hoof, under, late);
      const kin = [...this.goatView.rigs.values()].some((o) => o !== r && o.root.position.distanceTo(p) < 40 && (o.kind === 'young') !== (r.kind === 'young'));
      if (kin && r.kind !== 'billy' && time - C.at > 7 && Math.random() < dt * (r.v > 2 ? 0.06 : n.act === GOAT.alert ? 0.02 : 0.008)) { C.at = time; D.at('goat', 'bleat', p.x, p.y + 0.7 * r.tall, p.z, { size: 4, far: FAR.bleat, vary: 0.04, gain: any(0.6, 1), rate: r.kind === 'young' ? 1.32 : 1, wait: late }); }
      if (!(n.act === GOAT.go || n.act === GOAT.edge) || r.v < 0.15 || was.phase === n.phase) continue;
      const hard = clamp((r.v - 0.6) / 4), far = FAR.hoof + (FAR.run - FAR.hoof) * hard;
      if (d > far) continue;
      for (const at of LANDS[r.gait === 'run' ? 'gallop' : r.gait === 'trot' ? 'trot' : 'walk']) if ((at - was.phase + 1) % 1 <= (n.phase - was.phase + 1) % 1 && at !== was.phase) this.clack(p, 0.22 + 0.6 * hard, far, under, late);
      if (r.v > 0.8 && Math.abs(r.grade) > 0.6 && Math.random() < dt * 0.5) this.pebbles(p, 0.4, late);
    }
    this.goats = now;
  }
  /** One hoof on the rock, or on whatever it is. */
  clack(p, hard, far, under, wait) {
    const [name, loud, rate, cut] = GROUND[under ?? underfoot(this.island, p.x, p.z, this.weather.now, this.ground).on];
    this.doings.at('goat', name, p.x, p.y, p.z, { size: 2.5, far, gain: loud * hard * 0.8, rate: rate * 1.4, cut, vary: 0.1, wait });
  }
  pebbles(p, gain, wait) { for (let k = 0, t = wait + any(0.1, 0.3); k < 3; k++, t += any(0.12, 0.35)) this.doings.at('goat', 'stone', p.x + any(-1, 1), p.y - 0.5 * k, p.z + any(-1, 1), { size: 2, far: FAR.leap * 0.7, gain: gain * any(0.15, 0.45), rate: any(1.8, 2.6), vary: 0.15, wait: t }); }

  /** The river otters: from where the game has them, as a chirp carries a good way over the water. */
  family() {
    const D = this.doings, S = this.scape, now = new Map(), time = performance.now() / 1000, C = (this.cried.otter ??= { at: 0 });
    for (const q of this.otterView.about) {
      const d = Math.hypot(q.x - S.x, q.y - S.y, q.z - S.z), was = this.otters.get(q.id), n = { act: q.act, since: q.since, t: time, x: q.x, z: q.z, run: 0 };
      now.set(q.id, n);
      if (!was || d > FAR.chirp) continue;
      const dt = Math.min(time - was.t, 0.5), new_ = was.act !== n.act, went = Math.hypot(q.x - was.x, q.z - was.z), say = (name, how) => { C.at = time; D.at('otter', name, q.x, q.y + 0.2, q.z, { wait: d / 343, vary: 0.04, rate: q.size < 0.93 ? 1.1 : 1, ...how }); };
      if (new_ && d < FAR.huff && ((n.act === OTTER.float && Math.random() < 0.75) || (n.act === OTTER.alert && Math.random() < 0.3))) say('huff', { size: 3, far: FAR.huff });
      else if (time - C.at > 2.2) {
        const many = this.otterView.about.length > 1, play = n.act === OTTER.lope || n.act === OTTER.roll || n.act === OTTER.groom;
        if (many && Math.random() < dt * (n.act === OTTER.paddle ? 0.035 : n.act === OTTER.lope || n.act === OTTER.float ? 0.05 : 0)) say('chirp', { size: 5, far: FAR.chirp });
        else if (many && play && d < FAR.chuckle && Math.random() < dt * 0.07) say('chuckle', { size: 2, far: FAR.chuckle });
      }
      if (n.act === OTTER.eat && d < FAR.crunch && Math.floor(n.since / 0.85) !== Math.floor(was.since / 0.85)) D.at('otter', 'chew', q.x, q.y + 0.1, q.z, { size: 1.4, far: FAR.crunch, gain: any(0.4, 0.8), rate: 1.25, vary: 0.1 });
      if (d > FAR.paws || went > 1 || !(n.act === OTTER.walk || n.act === OTTER.lope || n.act === OTTER.run)) continue;
      n.run = was.run + went;
      if (n.run < (n.act === OTTER.walk ? 0.19 : 0.42)) continue;
      n.run = 0;
      const [name, loud, rate, cut] = GROUND[underfoot(this.island, q.x, q.z, this.weather.now, this.ground).on];
      D.at('otter', name, q.x, q.y, q.z, { size: 1.4, far: FAR.paws, gain: (n.act === OTTER.walk ? 0.2 : 0.4) * loud, rate: rate * 1.45, cut, vary: 0.08 });
    }
    this.otters = now;
  }

  /** The sea otters: a clam knocked on a stone, which carries over still water; close to, what they're eating, a breath as one comes up, and a mother murmuring to her pup; and now and then the pup's thin cry. */
  floaters() {
    const D = this.doings, S = this.scape, now = new Map(), time = performance.now() / 1000, C = (this.cried.seaotter ??= { at: 0, cry: 0 });
    for (const q of this.seaOtterView.about) {
      const d = Math.hypot(q.x - S.x, q.y - S.y, q.z - S.z), was = this.rafts.get(q.id), n = { act: q.act, since: q.since, t: time };
      now.set(q.id, n);
      if (!was || d > FAR.whee) continue;
      const dt = Math.min(time - was.t, 0.5), new_ = was.act !== n.act, at = (name, how) => D.at('seaotter', name, q.x, q.y + 0.2, q.z, { wait: d / 343, vary: 0.05, ...how });
      if (n.act === SEA.crack && !new_ && d < FAR.knock) { const T = ROUND.crack, a = was.since % T, b = n.since % T; for (const t of BLOWS) if (a < t && b >= t) at('stone', { size: 3.5, far: FAR.knock, gain: any(0.5, 0.75), rate: 1.9, vary: 0.06 }); }
      if ((n.act === SEA.eat || (n.act === SEA.crack && n.since % ROUND.crack > 3.2)) && d < FAR.crunch && Math.floor(n.since / 0.8) !== Math.floor(was.since / 0.8)) at('chew', { size: 1.5, far: FAR.crunch, gain: any(0.4, 0.8), rate: 1.2, vary: 0.1 });
      if (new_ && n.act === SEA.up && d < 30) at('huff', { size: 2, far: 30, gain: 0.3, rate: 1.2, wait: 0.55 + d / 343 });
      if (Math.round(q.bank) !== HAS.pup) continue;
      if (time > C.cry && ((new_ && n.act === SEA.ferry && Math.random() < 0.5) || Math.random() < dt * (n.act === SEA.ferry ? 0.03 : 0.006))) { C.cry = time + any(14, 40); C.at = time + 3; at('whee', { size: 5, far: FAR.whee }); }
      else if (time > C.at && d < FAR.coo && (n.act === SEA.fuss || n.act === SEA.cradle) && Math.random() < dt * (n.act === SEA.fuss ? 0.14 : 0.05)) { C.at = time + any(3, 7); at('coo', { size: 2, far: FAR.coo }); }
    }
    this.rafts = now;
  }

  /** The minks, silent for the most part: a hiss at somebody close by, a screech as one bolts, and close to, light feet, stones nosed over, and what it's eating. */
  slinkers() {
    const D = this.doings, S = this.scape, now = new Map(), time = performance.now() / 1000, C = (this.cried.mink ??= { at: 0 });
    for (const q of this.minkView.about) {
      const d = Math.hypot(q.x - S.x, q.y - S.y, q.z - S.z), was = this.minks.get(q.id), n = { act: q.act, since: q.since, x: q.x, z: q.z, run: 0 }, new_ = was && was.act !== n.act;
      now.set(q.id, n);
      if (!was || d > FAR.screech) continue;
      const went = Math.hypot(q.x - was.x, q.z - was.z), say = (name) => { C.at = time; D.at('mink', name, q.x, q.y + 0.1, q.z, { size: 2, far: FAR[name], wait: d / 343, vary: 0.05, rate: q.size < 0.93 ? 1.08 : 1 }); };
      if (new_ && time - C.at > 6) {
        if (n.act === MINK.run && Math.random() < 0.35) say('screech');
        else if (d < 9 && (n.act === MINK.alert || n.act === MINK.float) && Math.random() < 0.45) say('hiss');
      }
      const each = (s) => Math.floor(n.since / s) !== Math.floor(was.since / s);
      if (n.act === MINK.eat && d < FAR.crunch && each(0.7)) D.at('mink', 'chew', q.x, q.y + 0.05, q.z, { size: 1, far: FAR.crunch, gain: any(0.3, 0.6), rate: 1.6, vary: 0.1 });
      if (n.act === MINK.forage && d < FAR.pebble && each(0.9) && Math.random() < 0.45) D.at('mink', 'stone', q.x, q.y, q.z, { size: 1, far: FAR.pebble, gain: any(0.1, 0.35), rate: any(2, 2.8), vary: 0.12 });
      if (d > FAR.patter || went > 1 || !(n.act === MINK.walk || n.act === MINK.slip || n.act === MINK.bound || n.act === MINK.carry || n.act === MINK.run)) continue;
      const slow = n.act === MINK.walk || n.act === MINK.slip;
      n.run = was.run + went;
      if (n.run < (slow ? 0.12 : 0.5)) continue;                                  // (bounding, all its feet come down as good as together)
      n.run = 0;
      const [name, loud, rate, cut] = GROUND[underfoot(this.island, q.x, q.z, this.weather.now, this.ground).on];
      D.at('mink', name, q.x, q.y, q.z, { size: 1, far: FAR.patter, gain: (slow ? 0.12 : 0.3) * loud, rate: rate * 1.75, cut, vary: 0.08 });
    }
    this.minks = now;
  }

  eagles() {
    const D = this.doings, S = this.scape, now = new Map();
    for (const [id, r] of this.eagleView.rigs) {
      const p = r.root.position, d = Math.hypot(p.x - S.x, p.y - S.y, p.z - S.z), flap = r.clips.flap, n = { act: r.act, since: r.since, beat: flap.t / flap.long }, was = this.birds.get(id);
      now.set(id, n);
      if (!was || d > FAR.chatter) continue;
      if (n.act === DOES.call && was.act !== DOES.call && n.since < 0.6) D.at('eagle', 'chatter', p.x, p.y, p.z, { size: 14, far: FAR.chatter, vary: 0.03, wait: Math.max(d / 343 - n.since, 0) });
      if (d > FAR.wings) continue;
      const wing = (gain) => D.at('eagle', 'cloth', p.x, p.y, p.z, { size: 3, far: FAR.wings, gain, rate: 0.75, cut: 1300 });       // a soft beat of air, dull and low
      const passed = (t) => n.act === was.act && was.since < t && n.since >= t;
      if (n.act === DOES.flap && was.act === n.act && was.beat < 0.12 && n.beat >= 0.12) wing(0.5);
      if (n.act === DOES.takeoff) for (const t of [0.45, 0.85, 1.25, 1.65]) if (passed(t)) wing(1.1 - 0.3 * t);
      if (n.act === DOES.land) for (const t of [0.6, 0.95, TOUCH]) if (passed(t)) wing(0.7);
    }
    this.birds = now;
  }

  /** Ravens and gulls: what goes with their movements, and what they cry on the wing (which each player hears at their own moments: it isn't worth telling everyone of). */
  flyers(kind, view, now) {
    const D = this.doings, S = this.scape, { ACT: A, STANDS } = view.B.K, raven = kind === 'raven', time = performance.now() / 1000, C = (this.cried[kind] ??= { at: 0 });
    for (const [id, r] of view.rigs) {
      const p = r.root.position, d = Math.hypot(p.x - S.x, p.y - S.y, p.z - S.z), flap = r.clips.flap, n = { act: r.act, since: r.since, beat: flap.t / flap.long, t: time }, was = this.others.get(id);
      now.set(id, n);
      if (!was || d > FAR.croak) continue;
      const began = (act) => n.act === act && was.act !== act && n.since < 0.6, wait = Math.max(d / 343 - n.since, 0), late = d / 343, passed = (t) => n.act === was.act && was.since < t && n.since >= t;
      if (began(A.call)) D.at(kind, raven ? 'croaks' : 'longCall', p.x, p.y, p.z, { size: raven ? 11 : 8, far: raven ? FAR.croak : FAR.gull, vary: 0.02, wait });
      if (raven && began(A.tok)) D.at(kind, 'tok', p.x, p.y, p.z, { size: 7, far: FAR.tok, vary: 0.02, wait });
      const flies = !STANDS.has(n.act), most = raven ? 0.05 : 0.09;                // cries a second, of each, on the wing
      if (flies && time - C.at > (raven ? 2.5 : 0.35) && Math.random() < most * (time - was.t)) { C.at = time; D.at(kind, raven ? 'croak' : 'mew', p.x, p.y, p.z, { size: raven ? 11 : 8, far: raven ? FAR.croak : FAR.gull, vary: 0.05, wait: late, gain: raven ? 0.9 : any(0.55, 1) }); }
      if (!raven && (began(A.takeoff) || began(A.rise)) && Math.random() < 0.5) D.at(kind, 'kek', p.x, p.y, p.z, { size: 4, far: FAR.kek, wait: any(0, 0.3) });
      if (d > FAR.wings * 0.7) continue;
      const wing = (gain) => D.at(kind, 'cloth', p.x, p.y, p.z, { size: 2, far: FAR.wings * 0.7, gain, rate: raven ? 1.05 : 1.15, cut: raven ? 2600 : 1600 });       // a raven's wings swish
      if (n.act === A.flap && was.act === n.act && was.beat < 0.12 && n.beat >= 0.12) wing(raven ? 0.42 : 0.2);
      if (n.act === A.takeoff || n.act === A.rise) for (const t of [0.3, 0.55, 0.8, 1.05]) if (passed(t)) wing(0.7 - 0.3 * t);
      if (n.act === A.land || n.act === A.settle) for (const t of [0.4, 0.7]) if (passed(t)) wing(0.4);
    }
  }

  /** The songbirds: from where the game has them (view.about), as most who sing are too far off to be drawn. */
  sing(kind, view, now) {
    const D = this.doings, S = this.scape, { ACT: A, STANDS } = view.B.K, time = performance.now() / 1000, C = (this.cried[kind] ??= { at: 0 });
    for (const q of view.about) {
      const d = Math.hypot(q.x - S.x, q.y - S.y, q.z - S.z), n = { act: q.act, since: q.since, t: time }, was = this.small.get(q.id);
      now.set(q.id, n);
      if (!was || d > FAR.thrush) continue;
      const late = d / 343, up = STANDS.has(was.act) && !STANDS.has(n.act), passed = (t) => n.act === was.act && was.since < t && n.since >= t && n.since < t + 0.5, say = (name, how) => D.at(kind, name, q.x, q.y, q.z, { wait: late, vary: 0.02, ...how });
      if (kind === 'thrush') { if (n.act === A.sing && passed(0.48)) say('longNote', { size: 9, far: FAR.thrush }); if (up && d < 14 && Math.random() < 0.6) say('chuck', { size: 2.5, far: FAR.scold }); }
      else if (kind === 'wren') {
        if (n.act === A.sing && [0.35, 2.33, 4.31].some(passed)) say('tumbling', { size: 7, far: FAR.wren });
        if (d < 9 && time - C.at > 3 && Math.random() < 0.35 * (time - was.t)) { C.at = time; say('timp', { size: 3, far: FAR.scold }); }
      } else {
        if (n.act === A.call && passed(0.32)) say('chickadee', { size: 4, far: FAR.dee });
        if (time - C.at > 0.35 && Math.random() < 0.16 * (time - was.t) && view.awake) { C.at = time; say('tsip', { size: 2.5, far: FAR.tsip, vary: 0.06, gain: any(0.5, 1) }); }
      }
      if (d < FAR.flutter && (up || (n.act === A.land && was.act !== n.act))) D.at(kind, 'cloth', q.x, q.y, q.z, { size: 1, far: FAR.flutter, gain: up ? 0.55 : 0.35, rate: kind === 'thrush' ? 1.7 : 2.3, cut: 5200 });
    }
  }

  /** Is it the bear it's scolding? That carries: it's meant for the whole wood. */
  bearNear(q) { for (const r of this.bearView.rigs.values()) if (Math.hypot(r.root.position.x - q.x, r.root.position.z - q.z) < 50) return true; return false; }

  /** The red squirrels: from where the game has them, as the birds of the woods. */
  chatterers() {
    const D = this.doings, S = this.scape, now = new Map(), barks = (s) => BARKS.length * Math.floor(s / 3) + BARKS.filter((t) => t <= s % 3).length;
    for (const q of this.squirrelView.about) {
      const d = Math.hypot(q.x - S.x, q.y - S.y, q.z - S.z), was = this.squirrels.get(q.id), n = { act: q.act, since: q.since, x: q.x, y: q.y, z: q.z, run: 0 };
      now.set(q.id, n);
      if (!was || d > FAR.alarm) continue;
      const say = (name, how) => D.at('squirrel', name, q.x, q.y, q.z, { wait: d / 343, vary: 0.03, ...how }), went = Math.hypot(q.x - was.x, q.y - was.y, q.z - was.z), same = was.act === n.act;
      if (n.act === DOING.rattle && !same && n.since < 0.6) say('rattle', { size: 6, far: FAR.rattle });
      if (n.act === DOING.scold || n.act === DOING.scoldDown) { const k = barks(n.since); if (k > (same && n.since >= was.since ? barks(was.since) : 0) && k % BARKS.length !== 0) say('chk', { ...(this.bearNear(q) ? { size: 11, far: FAR.alarm } : { size: 5, far: FAR.bark }), vary: 0.05, gain: any(0.75, 1) }); }          // (a breath after each eight)
      if ((n.act === DOING.climb || n.act === DOING.bound) && was.act <= DOING.scoldDown && !same && Math.random() < 0.3 && this.squirrelView.squirrels.flocks.size) { const f = [...this.squirrelView.squirrels.flocks.values()].flatMap((g) => g.birds).find((g) => g.id === q.id); if (f?.mood === 'flee') say('squeak', { size: 3, far: FAR.squeak }); }
      if (d > FAR.claws || went > 1) continue;
      n.run = was.run + went;
      if (n.act === DOING.climb && n.run > 0.16) { n.run = 0; say('claws', { size: 1.6, far: FAR.claws, vary: 0.12, gain: any(0.5, 1) }); }
      if ((n.act === DOING.bound || n.act === DOING.hop) && n.run > (n.act === DOING.bound ? 0.65 : 0.27)) {
        n.run = 0;
        if (q.fish < 0.75) say('claws', { size: 1.2, far: FAR.claws, vary: 0.12, gain: 0.4 });
        else { const [name, loud, rate, cut] = GROUND[underfoot(this.island, q.x, q.z, this.weather.now, this.ground).on]; say(name, { size: 1.4, far: FAR.claws, gain: 0.3 * loud, rate: rate * 1.7, cut }); }
      }
    }
    this.squirrels = now;
  }

  /** The owls: from where the game has them, as they're heard much further off than they're drawn. */
  hooters() {
    const S = this.scape, now = new Map();
    for (const q of this.owlView.about) {
      const was = this.owls.get(q.id), d = Math.hypot(q.x - S.x, q.y - S.y, q.z - S.z);
      now.set(q.id, q.act);
      if (q.act === OWL.hoot && was !== undefined && was !== OWL.hoot && q.since < OWL_FROM) this.doings.at('owl', q.size > 1 ? 'hootHer' : 'hoot', q.x, q.y, q.z, { size: 26, far: FAR.hoot, vary: 0.01, wait: d / 343 + OWL_FROM - q.since });
    }
    this.owls = now;
  }

  /** The herons: from where the game has them. */
  herons() {
    const D = this.doings, S = this.scape, now = new Map();
    for (const q of this.heronView.about) {
      const d = Math.hypot(q.x - S.x, q.y - S.y, q.z - S.z), was = this.tall.get(q.id), n = { act: q.act, since: q.since, beat: was?.beat ?? 0 };
      now.set(q.id, n);
      if (!was || d > FAR.fraank) continue;
      const began = n.act !== was.act && n.since < 0.45, wing = (gain) => D.at('heron', 'cloth', q.x, q.y, q.z, { size: 3, far: FAR.wings, gain, rate: 0.72, cut: 1500 });
      const croak = (name, from) => D.at('heron', name, q.x, q.y + 0.6, q.z, { size: 12, far: FAR.fraank, vary: 0.02, wait: d / 343 + from - n.since });
      if (began && n.act === HERON.call) croak('fraanks', HERON_FROM.call);
      if (began && n.act === HERON.takeoff) croak('fraank', HERON_FROM.takeoff);
      if (d > FAR.wings) continue;
      const passed = (t) => n.act === was.act && was.since < t && n.since >= t;
      if (n.act === HERON.flap) { n.beat -= Math.max(n.act === was.act ? n.since - was.since : 0, 0); if (n.beat <= 0) { n.beat = 13 / 30; wing(0.55); } }
      if (n.act === HERON.takeoff) for (const t of [0.45, 0.89, 1.33]) if (passed(t)) wing(1.1 - 0.2 * t);
      if (n.act === HERON.land) for (const t of [0.5, 0.95]) if (passed(t)) wing(0.8);
    }
    this.tall = now;
  }

  /** The sooty grouse: from where the game has them, for his hoots carry a long way through the woods. */
  hens() {
    const D = this.doings, S = this.scape, now = new Map();
    for (const q of this.grouseView.about) {
      const d = Math.hypot(q.x - S.x, q.y - S.y, q.z - S.z), was = this.grouse.get(q.id), n = { act: q.act, since: q.since };
      now.set(q.id, n);
      if (!was || d > FAR.booms) continue;
      const same = n.act === was.act && n.since >= was.since, began = !same && n.since < 0.45, passed = (t) => same && was.since < t && n.since >= t, say = (name, how) => D.at('grouse', name, q.x, q.y + 0.15, q.z, { vary: 0.02, ...how });
      if (began && n.act === GROUSE.hoot) say('booms', { size: 22, far: FAR.booms, vary: 0.01, wait: d / 343 + GROUSE_FROM - n.since });
      if (n.act === GROUSE.strut && passed(BOW)) say('boom', { size: 6, far: FAR.boom, wait: d / 343 });
      if (began && n.act === GROUSE.takeoff) say('burst', { size: 7, far: FAR.burst, vary: 0.05, wait: d / 343 + Math.max(LEAP - n.since, 0) });
      if (n.act === GROUSE.land && passed(0.35)) for (const t of [0, 0.15, 0.3]) say('cloth', { size: 2, far: FAR.wings * 0.6, gain: 0.5, rate: 1.4, cut: 2600, wait: t });
    }
    this.grouse = now;
  }

  /** The loons and the sea ducks: from where the game has them. */
  afloat(kind, view, now) {
    const D = this.doings, S = this.scape, { ACT: A, KINDS } = view.B.K, time = performance.now() / 1000, C = (this.cried[kind] ??= { at: 0 });
    for (const q of view.about) {
      const d = Math.hypot(q.x - S.x, q.y - S.y, q.z - S.z), was = this.fowl.get(q.id), n = { act: q.act, since: q.since, t: time, beat: was?.beat ?? 0 };
      now.set(q.id, n);
      if (!was || d > FAR.wail) continue;
      const late = d / 343, began = n.act !== was.act && n.since < 0.8, passed = (t) => n.act === was.act && was.since < t && n.since >= t, say = (name, how) => D.at(kind, name, q.x, q.y + 0.15, q.z, { wait: late, vary: 0.015, ...how });
      if (kind === 'loon') {
        if (began && n.act === A.wail && n.since < LOON_FROM.wail) say('wail', { size: 30, far: FAR.wail, wait: late + LOON_FROM.wail - n.since });
        if (began && n.act === A.laugh) say('laugh', { size: 20, far: FAR.laugh, wait: Math.max(late + LOON_FROM.laugh - n.since, 0) });
        if (n.act === A.float && d < FAR.hoo && time - C.at > 9 && Math.random() < 0.03 * (time - was.t)) { C.at = time; say('loonHoo', { size: 4, far: FAR.hoo, vary: 0.04 }); }
      } else if (kind === 'harlequin') {
        if (began && n.act === A.nod) say('squeal', { size: 5, far: FAR.squeal, vary: 0.05, wait: late + 0.2 });
        else if (d < FAR.squeal && time - C.at > 4 && (n.act === A.swim || n.act === A.perch || n.act === A.float) && Math.random() < 0.02 * (time - was.t)) { C.at = time; say('squeal', { size: 5, far: FAR.squeal, vary: 0.06, gain: any(0.5, 0.9) }); }
      } else if (n.act === A.throw && passed(0.96)) say('peent', { size: 6, far: FAR.peent });
      if (began && kind !== 'loon' && (n.act === A.rise || n.act === A.takeoff) && q.kind === KINDS[1] && Math.random() < 0.5) say('growl', { size: 4, far: FAR.growl });
      const flies = n.act === A.flap || n.act === A.soar || n.act === A.patter;
      if (kind === 'goldeneye') { if (flies && n.act === A.flap && d < FAR.whistler && (n.beat -= time - was.t) <= 0) { n.beat = 0.95; say('whistler', { size: 7, far: FAR.whistler, vary: 0.02, gain: q.kind === KINDS[0] ? 1 : 0.6 }); } if (!flies) n.beat = 0; }
      const reach = kind === 'loon' ? 120 : FAR.wings * 0.7;                    // (a loon's are small for its weight, and go hard)
      if (d < reach && (flies ? n.act !== A.soar : n.act === A.rise || n.act === A.takeoff || (n.act === A.stretch && n.since % 2.75 > 0.5 && n.since % 2.75 < 1.9))) {
        n.wing = (was.wing ?? 0) - (time - was.t);
        if (n.wing <= 0) { n.wing = kind === 'loon' ? 0.2326 : 0.2222; D.at(kind, 'cloth', q.x, q.y, q.z, { size: kind === 'loon' ? 4 : 2, far: reach, gain: kind === 'loon' ? 0.5 : 0.28, rate: kind === 'loon' ? 1.0 : 1.7, cut: 2600 }); }
      }
    }
  }

  hoof(p, hard, far) {
    const D = this.doings, on = underfoot(this.island, p.x, p.z, this.weather.now, this.ground).on, [name, loud, rate, cut] = GROUND[on], how = { size: 2.5, far };
    D.at('deer', name, p.x, p.y, p.z, { ...how, gain: loud * (0.12 + 0.5 * hard), rate: rate * 1.25, cut });
    if (hard > 0.15 && on !== 'water') D.at('deer', 'thud', p.x, p.y, p.z, { ...how, gain: 0.45 * hard, rate: 1.5, cut: 900 });
  }
}
