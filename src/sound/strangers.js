// The sounds of what isn't supposed to be there: Bigfoot's knocks, his rocks and his tread, and the saucer.
// Neither is ever announced: there is only what you'd hear if it were so. He has no voice, and a light far off in the sky is silent.
import { ACT } from '../game/bigfoot.js';
import { GO } from '../game/ufo.js';
import { underfoot } from './underfoot.js';
import { also, GROUND } from './doings.js';

const clamp = (x, a = 0, b = 1) => Math.min(Math.max(x, a), b);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const any = (a, b) => a + (b - a) * Math.random();

const MIX = { hum: 0.75, beam: 0.42 };
const FAR = { knock: 420, tread: 45, rock: 110, hum: 800, beam: 260, rush: 1500 };          // m
const FOOT = 0;                         // where in a stride his first foot comes down, and the other half a stride on: his clips start with it

export class Strangers {
  constructor({ doings, engine, scape, island, ground, weather, bigfoot, bigfootView, ufo, ufoView }) {
    Object.assign(this, { doings, engine, scape, island, ground, weather, him: bigfootView, ufo, saucer: ufoView });
    this.humming = engine.loop('hum'); this.beaming = engine.loop('beam');
    also(bigfoot, 'onKnock', (e) => this.knock(e));
    also(bigfoot, 'onRock', (e) => this.rock(e));
    this.forget();
  }

  /** The sound was off: whatever is going on by now didn't just begin. */
  forget() { this.fresh = true; this.tread = null; this.last = null; }

  under(x, z) { return underfoot(this.island, x, z, this.weather.now, this.ground).on; }

  // ------------------------------------------------------------ Bigfoot
  /** A length of wood swung against a trunk, and the woods giving it back. It comes as long after as sound takes. */
  knock({ x, z }) {
    const D = this.doings, S = this.scape;
    if (S.x === undefined) return;
    const y = this.ground(x, z) + 1.8, late = Math.hypot(x - S.x, z - S.z) / 343, how = { size: 14, far: FAR.knock, vary: 0.03 };
    D.at('knock', 'knock', x, y, z, { ...how, wait: late, rate: 0.62 });
    D.at('knock', 'stick', x, y, z, { ...how, wait: late, rate: 0.6, gain: 0.5 });
    D.at('knock', 'thud', x, y, z, { ...how, wait: late, rate: 1.15, gain: 0.45 });
    for (const [wait, gain, cut] of [[any(0.26, 0.34), 0.13, 1500], [any(0.55, 0.7), 0.07, 900]]) D.at('knock', 'knock', x + any(-60, 60), y, z + any(-60, 60), { ...how, wait: late + wait, rate: 0.6, gain, cut });
  }

  /** a to b, s seconds in the air: it whirs as it leaves his hand, and comes down hard, hops once and lies still. */
  rock({ a, b, s }) {
    const D = this.doings, how = { size: 4, far: FAR.rock };
    D.at('rock', 'swish', ...a, { ...how, rate: 0.8, gain: 0.6 });
    D.later(Math.max(s - 0.32, 0), () => D.at('rock', 'swish', b[0] * 0.85 + a[0] * 0.15, b[1] + 1.5, b[2] * 0.85 + a[2] * 0.15, { ...how, size: 3, rate: 1.05, gain: 0.45 }));
    for (const [t, g, r] of [[s, 1, 0.75], [s + 0.36, 0.35, 1.1]]) D.later(t, () => {
      const [x, y, z] = b, on = this.under(x, z), [name, loud, rate, cut] = GROUND[on];
      if (on === 'water') { if (t === s) D.at('rock', 'plunge', x, y, z, { ...how, gain: 0.7, rate: 1.2 }); return; }
      D.at('rock', 'thud', x, y, z, { ...how, gain: g, rate: r });
      D.at('rock', name, x, y, z, { ...how, gain: 0.7 * g * loud, rate: rate * 0.75, cut });
      if (on === 'rock' || on === 'shingle') D.at('rock', 'clack', x, y, z, { ...how, gain: g, rate: 0.6 });
    });
  }

  /** His feet, heavy and far apart; when he runs, whatever is in his way gives. */
  steps() {
    const V = this.him, at = V.root?.visible && V.ready ? V.last : null;
    if (!at || V.doing === ACT.lifted || V.speed < 0.3) { this.tread = null; return; }
    const n = Math.floor((V.phase + 1 - FOOT) * 2) % 2, was = this.tread;
    this.tread = n;
    if (was === null || was === n) return;
    const D = this.doings, { x, z } = at, y = V.root.position.y, run = clamp((V.speed - 1.5) / 5), on = this.under(x, z), [name, loud, rate, cut] = GROUND[on], how = { size: 4, far: FAR.tread * (1 + run) };
    if (on === 'water') { D.at('tread', 'shallow', x, y, z, { ...how, rate: 0.7 }); return; }
    D.at('tread', 'thud', x, y, z, { ...how, gain: 0.35 + 0.65 * run, rate: 0.85, cut: 600 });
    D.at('tread', name, x, y, z, { ...how, gain: loud * (0.4 + 0.6 * run), rate: rate * 0.72, cut });
    if (on === 'forest' && Math.random() < 0.08 + 0.3 * run) D.at('tread', 'snap', x + any(-1, 1), y + any(0, 1), z + any(-1, 1), { ...how, gain: any(0.5, 1), rate: any(0.6, 0.9) });
  }

  // ------------------------------------------------------------ the saucer
  sky(dt) {
    const S = this.scape, D = this.doings, U = this.ufo, at = this.saucer.at, fly = U.fly, on = !!U.beam && !!at;
    if (!at || S.x === undefined) { this.humming.set(0); this.beaming.set(0); this.last = null; this.on = false; this.fresh = false; return; }
    const dx = at.x - S.x, dz = at.z - S.z, d = Math.hypot(dx, at.y - S.y, dz), ear = S.toEar(dx, dz, d, 0.7);
    // it isn't an engine, and doesn't quite behave: its note bends as it comes and goes, and as it takes hold of something
    const closing = this.last && dt > 0 ? clamp((this.last.d - d) / dt, -110, 110) : 0;
    this.bend = (this.bend ?? 0) + (closing - (this.bend ?? 0)) * (1 - Math.exp(-dt / 0.25));
    this.humming.set(MIX.hum * at.bright * (45 / Math.max(d, 45)) * (1 - smooth(FAR.hum * 0.4, FAR.hum, d)) * (1 + 0.3 * this.saucer.beam), { pan: ear.pan, cut: ear.cut, rate: (343 / (343 - this.bend)) * (1 + 0.06 * this.saucer.beam) });
    // the beam is heard from the nearest of it, all the way down to the ground
    if (on) this.foot = { ...U.beam };
    const f = this.foot, low = f ? clamp(S.y, f.y, at.y) : at.y, b = f ? Math.hypot(f.x - S.x, low - S.y, f.z - S.z) : d, bear = f ? S.toEar(f.x - S.x, f.z - S.z, b) : ear;
    this.beaming.set(MIX.beam * this.saucer.beam * (36 / Math.max(b, 36)) * (1 - smooth(FAR.beam * 0.4, FAR.beam, b)), { pan: bear.pan, cut: bear.cut, rate: 0.98 + 0.04 * this.saucer.beam });
    if (on !== !!this.on && !this.fresh && f) D.at('beam', on ? 'beamOn' : 'beamOff', f.x, low, f.z, { size: 45, far: FAR.beam * 1.6, vary: 0 });
    this.on = on;
    // off in a flash
    if (fly && this.last?.fly === fly) for (let i = 1; i < fly.way.length; i++) {
      const t = fly.way[i - 1][0] - 0.2;
      if (fly.way[i][4] === GO.dash && this.last.t < t && fly.t >= t) D.at('rush', 'rush', at.x, at.y, at.z, { size: 70, far: FAR.rush, vary: 0 });
    }
    this.last = { d, fly, t: fly?.t }; this.fresh = false;
  }

  update(dt) { this.steps(); this.sky(dt); }
}
