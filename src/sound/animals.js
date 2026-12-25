// The sounds animals make. The deer first: hooves on whatever ground it is, hardly heard at a walk and drumming as they go; a forefoot
// stamped; and the alarm, blown hard through the nose. They have nothing else to say to anyone. The eagles: their thin
// chattering call, the beat of their wings close by, and the water as they take a fish.
import { ACT } from '../game/deer.js';
import { ACT as DOES, TOUCH } from '../game/eagles.js';
import { underfoot } from './underfoot.js';
import { also, GROUND } from './doings.js';

const any = (a, b) => a + (b - a) * Math.random(), clamp = (x, a = 0, b = 1) => Math.min(Math.max(x, a), b);
const FAR = { snort: 170, stamp: 45, step: 16, run: 75, chatter: 480, wings: 45, strike: 150 };               // m
const STAMP = 1.65;                     // s into the clip that the foot comes down (blender/deer_moves.py)
/** When hooves land in each gait, as shares of a stride: those that come down as good as together are one sound. */
const LANDS = { walk: [0, 0.25, 0.5, 0.75], trot: [0, 0.5], bound: [0.02], gallop: [0, 0.14, 0.42, 0.55] };

export class AnimalSounds {
  /** deer: Deer; view: DeerView; eagleView: EagleView. */
  constructor({ doings, scape, island, ground, weather, deer, view, eagleView }) {
    Object.assign(this, { doings, scape, island, ground, weather, view, eagleView });
    also(deer, 'onSnort', (e) => this.snort(e));
    also(eagleView, 'onSplash', (x, y, z) => { const D = this.doings, how = { size: 4, far: FAR.strike }; D.at('eagle', 'plunge', x, y, z, { ...how, gain: 1.1, rate: 1.75 }); D.at('eagle', 'slosh', x, y, z, { ...how, gain: 0.9, rate: 1.3, wait: 0.12 }); });
    this.forget();
  }
  forget() { this.was = new Map(); this.birds = new Map(); }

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

  hoof(p, hard, far) {
    const D = this.doings, on = underfoot(this.island, p.x, p.z, this.weather.now, this.ground).on, [name, loud, rate, cut] = GROUND[on], how = { size: 2.5, far };
    D.at('deer', name, p.x, p.y, p.z, { ...how, gain: loud * (0.12 + 0.5 * hard), rate: rate * 1.25, cut });
    if (hard > 0.15 && on !== 'water') D.at('deer', 'thud', p.x, p.y, p.z, { ...how, gain: 0.45 * hard, rate: 1.5, cut: 900 });
  }
}
