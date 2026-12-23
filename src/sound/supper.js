// The sounds of supper: fish frying over a fire, the fat spitting in the flames, a stick pushed into the ground, and eating.
// How it fries says how far along it is: hardly at all while raw, most of all as it turns golden, and drier as it chars.
import { BITES, DONE, blackened } from '../game/cooking.js';

const clamp = (x, a = 0, b = 1) => Math.min(Math.max(x, a), b);
const any = (a, b) => a + (b - a) * Math.random();

const MIX = { fry: 0.42 };
const FAR = 22;                 // m that frying carries
const CHEWS = [0.62, 1.0, 1.36];        // s after a bite

/** How hard a fish is frying, 0..1. */
export function frying(c) {
  if (c.left < 1) return 0;
  const t = c.done / DONE;
  return (0.12 + 0.88 * clamp((t - 0.1) / 0.6)) * (1 - 0.35 * clamp((t - 1) / 0.6)) * (1 - 0.6 * blackened(c.done)) * (0.5 + 0.5 * (c.left / 4));
}

export class SupperSounds {
  /** cooking: Cooking; view: CookingView. */
  constructor({ doings, engine, scape, avatars, cooking, view }) {
    Object.assign(this, { doings, engine, scape, avatars, cooking, view });
    this.fry = engine.loop('fry', 'places');
    this.loud = 0; this.pan = 0; this.cut = 9000;
    view.onEvent = (what, x, y, z, hard, who) => { try { this.heard(what, x, y, z, hard, who); } catch (e) { console.error('sound:', e); } };
  }

  heard(what, x, y, z, hard, who) {
    const D = this.doings;
    if (what === 'put') { D.at('supper', 'earth', x, y, z, { gain: 1, rate: 0.8 }); D.at('supper', 'stick', x, y, z, { gain: 0.45, rate: 1.5, wait: 0.03 }); D.at('supper', 'spit', x, y + 0.5, z, { gain: 0.4, wait: 0.35 }); }
    else if (what === 'drip') D.at('supper', 'spit', x, y, z, { far: 30, gain: 0.35 + 0.55 * hard, rate: any(0.85, 1.25) });
    else if (what === 'helped') {
      D.at('supper', 'stick', x, y, z, { gain: 0.3, rate: 1.9 });
      if (who !== this.view.me()) for (const b of BITES) {                            // a friend's: heard from where they are by then
        D.later(b, () => { const p = this.mouth(who); if (p) D.at('supper', 'bite', ...p, { far: 14, size: 1.2, gain: 0.6 }); });
        for (const c of CHEWS) D.later(b + c, () => { const p = this.mouth(who); if (p) D.at('supper', 'chew', ...p, { far: 10, size: 1, gain: 0.4 }); });
      }
    } else if (what === 'bite') {
      D.mine('supper', 'bite', { gain: 0.8 });
      for (const c of CHEWS) D.mine('supper', 'chew', { gain: any(0.4, 0.6), wait: c + any(-0.04, 0.04) });
    }
  }

  mouth(id) { const p = this.avatars.figures.get(id)?.root.position; return p && [p.x, p.y + 1.55, p.z]; }

  forget() { this.loud = 0; }

  /** Every frame: all that's frying within earshot, as one. */
  update(dt) {
    const S = this.scape;
    let loud = 0, x = 0, cut = 0;
    if (S.x !== undefined) for (const c of this.cooking.all.values()) {
      if (!this.cooking.fires.all.get(c.fire)?.lit) continue;
      const p = this.view.placeOf(c);
      if (!p) continue;
      const dx = p.x - S.x, dz = p.z - S.z, d = Math.hypot(dx, dz, p.y - S.y);
      if (d > FAR) continue;
      const g = frying(c) * (1.6 / Math.max(d, 1.6)) * clamp((FAR - d) / (FAR * 0.5)), ear = S.toEar(dx, dz, d);
      loud += g * g; x += g * ear.pan; cut += g * ear.cut;
    }
    const all = Math.sqrt(loud), k = 1 - Math.exp(-dt * 5);
    if (all > 0.001) { const n = Math.max(all, 0.001); this.pan += (clamp(x / n, -1, 1) - this.pan) * k; this.cut += (clamp(cut / n, 800, 20000) - this.cut) * k; }
    this.loud += (all - this.loud) * k;
    this.fry.set(this.loud > 0.002 ? MIX.fry * Math.min(this.loud, 1.3) : 0, { pan: this.pan, cut: this.cut });
  }
}
