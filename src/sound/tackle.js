// The sounds of fishing: the cast, the float, the reel, the line under strain, and fish breaking the water.
// In a fight the ear is told as much as the eye: the reel ticks as line comes in, buzzes as a fish takes it out, and the
// line sings higher the nearer it is to breaking.
const clamp = (x, a = 0, b = 1) => Math.min(Math.max(x, a), b);
const any = (a, b) => a + (b - a) * Math.random();

const MIX = { reel: 0.26, drag: 0.3, taut: 0.5 };
const FAR = 55;                 // m

export class TackleSounds {
  /** hands: FishingHands; view: FishingView. */
  constructor({ doings, engine, hands, view }) {
    Object.assign(this, { doings, engine, hands });
    this.reel = engine.loop('reel', 'close'); this.drag = engine.loop('drag', 'close'); this.taut = engine.loop('taut', 'close');
    this.line = null;
    view.onEvent = (who, what, x, y, z, hard) => { try { this.heard(who, what, x, y, z, hard); } catch (e) { console.error('sound:', e); } };
  }

  heard(who, what, x, y, z, hard) {
    const D = this.doings, how = { far: FAR, size: 4 }, wet = (gain, rate, more) => D.at('fish', 'slosh', x, y, z, { ...how, gain, rate, ...more }), plop = (gain, rate, more) => D.at('fish', 'plop', x, y, z, { ...how, gain, rate, ...more });
    if (what === 'out') D.mine('rod', 'cloth', { gain: 0.8, rate: 1.15 });
    else if (what === 'cast') {
      if (who === 'me') { D.mine('rod', 'swish', { gain: 0.8 + 0.5 * hard, rate: 1.25 + 0.2 * hard }); D.mine('rod', 'whirr', { gain: 0.5 + 0.3 * hard, wait: 0.1, rate: 1.1 - 0.15 * hard }); } else D.at('rod', 'swish', x, y, z, { far: FAR, rate: 1.3 });
    } else if (what === 'splash') { plop(1, any(0.9, 1.1)); wet(0.25, 1.6); }
    else if (what === 'aground' || what === 'knocked') D.at('fish', 'stick', x, y, z, { ...how, gain: 0.4, rate: 1.8 });
    else if (what === 'nip') plop(0.45, any(1.5, 1.9));
    else if (what === 'take') { plop(1.3, any(0.62, 0.72)); wet(0.3, 1.2); }
    else if (what === 'tap') D.mine('rod', 'stick', { gain: 0.10 + 0.22 * hard, rate: any(2.2, 2.7) });                 // felt through the rod, from the bottom of the sea
    else if (what === 'pull') { D.mine('rod', 'stick', { gain: 0.45, rate: 1.7 }); D.mine('rod', 'whirr', { gain: 0.4, rate: 0.8 }); }
    else if (what === 'struck') D.mine('rod', 'swish', { gain: 0.9, rate: 1.4 });
    else if (what === 'hooked') { wet(0.9, 1.05); if (who === 'me') D.mine('rod', 'swish', { gain: 0.7, rate: 1.5 }); }
    else if (what === 'thrash') wet(0.35 + 0.6 * hard, any(1, 1.35));
    else if (what === 'leap') wet(0.8, 1.25);
    else if (what === 'fell') D.at('fish', 'plunge', x, y, z, { ...how, gain: 0.55, rate: 1.7 });
    else if (what === 'landed') { wet(1, 1.1); for (let k = 0; k < 3; k++) wet(0.4, any(1.3, 1.6), { wait: 0.35 + k * any(0.15, 0.25) }); }
    else if (what === 'freed') { D.at('fish', 'plunge', x, y, z, { ...how, gain: 0.45, rate: 1.8 }); wet(0.5, 1.3, { wait: 0.25 }); }
    else if (what === 'snapped') { D.mine('rod', 'twang', { gain: 1 }); D.mine('rod', 'snap', { gain: 0.5, rate: 1.7 }); }
    else if (what === 'lost') wet(0.5, 1.2);
    else if (what === 'jump') { wet(0.6, 1.3); D.at('fish', 'plunge', x, y, z, { ...how, gain: 0.4, rate: 1.9, wait: 0.45 }); }
    else if (what === 'rise') plop(0.35 * hard + 0.1, any(0.95, 1.5));
  }

  forget() { this.line = null; }

  /** Every frame: your own reel and line. */
  update(dt) {
    const a = this.hands.angler, fight = a.state === 'fight', goes = this.line === null || dt <= 0 ? 0 : (a.line - this.line) / dt;
    this.line = fight || a.state === 'wait' ? a.line : null;
    this.pays = (this.pays ?? 0) + ((fight ? clamp(goes / 2.2) : a.low === 'sinks' && !a.reeling ? 0.4 * clamp(goes / 3) : 0) - (this.pays ?? 0)) * (1 - Math.exp(-dt * 8));
    const winding = a.reeling || a.state === 'back';
    this.reel.set(winding ? MIX.reel * (fight ? 1 : 0.7) : 0, { rate: fight ? 1.05 - 0.4 * clamp(a.strain) : 1 });
    this.drag.set(this.pays > 0.08 ? MIX.drag * (0.35 + 0.65 * this.pays) : 0, { rate: 0.8 + 0.6 * this.pays });
    const s = fight ? clamp((a.strain - 0.45) / 0.65) : 0;
    this.taut.set(MIX.taut * s * s, { rate: 0.75 + 0.75 * s });
  }
}
