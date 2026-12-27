// The loons and the sea ducks as seen (birdView.js): the common loon, the harlequin duck and Barrow's goldeneye. What's their own is the water: they ride
// the waves, and feel less of them the deeper they are; what's under the surface is only dimly seen; and they leave rings and spray on it, swimming,
// diving, coming up, running over it and coming down on it.
import { GOLDENEYE, HARLEQUIN, LOON, TOUCH } from '../game/waterbirds.js';
import { BirdView } from './birdView.js';
import { ring } from './ripples.js';

const clamp = (v, a, b) => Math.min(Math.max(v, a), b), turnTo = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const ALL = {
  TILT: 0, SEA: true, CALLED: { glide: 'soar' }, ROUGH: { plume: 0.8, horn: 0.36, skin: 0.5, eyes: 0.05, claw: 0.36 }, FROM: { rise: 0.25, takeoff: 0.25 },
  EASE: { float: 3, swim: 4, peer: 4, rest: 1.6, preen: 3, stretch: 5, wail: 5, laugh: 6, nod: 6, throw: 6, dive: 10, under: 14, surface: 16, rise: 14, patter: 12, flap: 9, settle: 9, takeoff: 18, land: 9 },
};
const KINDS = {
  loon: { ...ALL, file: 'loon', K: LOON, FAR: 520, NEAR: 20, REACH: 1.0, LOOKS: 45, OVER: { patter: LOON.RISES.u - LOON.AFLOAT }, coat: () => 'plume' },
  harlequin: { ...ALL, file: 'harlequin', K: HARLEQUIN, FAR: 320, NEAR: 14, REACH: 0.6, LOOKS: 30, coat: () => 'duck' },
  goldeneye: { ...ALL, file: 'goldeneye', K: GOLDENEYE, FAR: 380, NEAR: 15, REACH: 0.6, LOOKS: 35, coat: () => 'duck' },
};
const MURK = 9;                         // how much sooner the water hides what's under it of one afloat than of one diving
const KICK = 1.28;                      // s into its show that a goldeneye's feet throw up the water (blender/waterbirds.py)

export class WaterbirdView extends BirdView {
  /** kind: 'loon', 'harlequin' or 'goldeneye'; island: whose waters they are. The rest as for all. */
  constructor(kind, island, ...rest) { super(KINDS[kind], ...rest); this.island = island; this.about = []; }

  update(camera, dt, all) { this.about = all; super.update(camera, dt, all); }      // (about: all of them, for whoever listens: sound/animals.js)

  take(d) { return Object.assign(super.take(d), { stood: null, level: 0, pace: 0, wake: Math.random(), at: null }); }

  /** How high the water usually stands there: 0 for the sea. */
  still(r, d) {
    if (!r.stood || Math.hypot(r.stood.x - d.x, r.stood.z - d.z) > 5) { const w = this.island.sample(d.x, d.z).water; r.stood = { x: d.x, z: d.z, y: w.depth > 0 && !Number.isNaN(w.lake) ? w.lake : 0 }; }
    return r.stood.y;
  }

  pose(r, d, far, dt, who, seen) {
    const was = r.at, v = was && dt > 0 ? Math.hypot(d.x - was.x, d.z - was.z) / dt : 0;
    r.at = { x: d.x, z: d.z };
    r.pace += ((v > 30 ? 0 : v) - r.pace) * (1 - Math.exp(-dt * 6));
    super.pose(r, d, far, dt, who, seen);
  }

  /** Its feet go as fast as it does. */
  move(r, dt, fresh) {
    super.move(r, dt, fresh);
    const { ACT, SWIMS } = this.B.K, C = r.clips, more = (n, usual, least, most) => { C[n].t = (C[n].t + dt * (clamp(r.pace / usual, least, most) - 1) + C[n].long) % C[n].long; };
    if (r.act === ACT.swim) more('swim', SWIMS * r.root.scale.x, 0.5, 1.9); else if (r.act === ACT.under) more('under', 1.3, 0.6, 1.7);
  }

  /** Riding the waves; or on its rock, or in the air. */
  place(r, d, dt, fresh) {
    const { ACT, WET } = this.B.K, a = d.act, below = a === ACT.dive || a === ACT.under || a === ACT.surface;
    if (!below && !WET.has(a) && a !== ACT.rise && a !== ACT.settle) {
      r.sea.value = -1000;
      if (a === ACT.perch || a === ACT.takeoff || a === ACT.land) { r.lift = 0; r.root.position.set(d.x, d.y, d.z); r.root.rotation.set(d.pitch, d.yaw, d.bank); } else super.place(r, d, dt, fresh);      // (its rock is just where the game has it, whatever is drawn of the ground)
      return;
    }
    const y = this.still(r, d), sea = this.water(d.x, d.z);
    r.level = fresh || Math.abs(y + sea - r.level) > 3 ? y + sea : r.level + (y + sea - r.level) * (1 - Math.exp(-dt * 12));
    const wet = below ? Math.exp(Math.min(d.y - y, 0) * 0.35) : a === ACT.rise ? clamp(1.2 - d.since / 0.9, 0, 1) : a === ACT.settle ? clamp(d.since / 0.8, 0, 1) : 1, lift = (r.level - y) * wet;
    r.lift = fresh ? lift : r.lift + (lift - r.lift) * (1 - Math.exp(-dt * 16));
    r.sea.value = r.level; r.murk.value += ((below ? 1 : MURK) - r.murk.value) * (fresh ? 1 : 1 - Math.exp(-dt * 5));
    r.root.position.set(d.x, d.y + r.lift, d.z);
    r.root.rotation.set(d.pitch, d.yaw, d.bank);
  }

  /** What it does to the water. */
  during(r, d, before) {
    if (r.far > 150) return;
    const { ACT, SOLE } = this.B.K, passed = (t) => before < t && r.since >= t, fx = -Math.sin(d.yaw), fz = -Math.cos(d.yaw), y = r.level, big = SOLE > 0.15 ? 1 : 0.6;
    const at = (m, strong) => ring(d.x + fx * m, d.z + fz * m, strong * big), throwUp = (m, hard, push = 0) => this.splash(d.x + fx * m, y, d.z + fz * m, hard * big, fx * push, fz * push);
    const every = (s) => { const p = Math.floor(before / s) !== Math.floor(r.since / s); return p; };
    switch (d.act) {
      case ACT.swim: if (every(r.pace > 0.8 ? 0.4 : 0.7)) at(0.1, clamp(0.16 + 0.3 * r.pace, 0.15, 0.6)); break;
      case ACT.float: case ACT.rest: if (every(2.6)) at(0, 0.1); break;
      case ACT.preen: case ACT.nod: if (every(0.8)) at(0, 0.3); break;
      case ACT.stretch: if (every(0.45)) at(0, 0.6); break;
      case ACT.dive: if (passed(0.42)) { at(0.25, 0.7); throwUp(0.25, 0.12); this.onSplash(d.x, y, d.z, 0.35); } if (passed(0.85)) at(0.3, 0.9); break;
      case ACT.surface: if (passed(0.22)) { at(0.1, 0.9); throwUp(0.1, 0.10); this.onSplash(d.x, y, d.z, 0.2); } if (passed(0.6)) at(0.2, 0.5); break;
      case ACT.rise: if (every(0.22)) { at(-0.1, 0.8); throwUp(-0.15, 0.16, 0.2); } if (passed(0.2)) this.onSplash(d.x, y, d.z, 0.5); break;
      case ACT.patter: if (every(0.1163)) { at(-0.2, 0.7); throwUp(-0.25, 0.14, 0.25); } if (every(0.2326)) this.onSplash(d.x, y, d.z, 0.4); break;
      case ACT.settle: if (passed(TOUCH)) { throwUp(0.1, 0.45, 0.5); this.onSplash(d.x, y, d.z, 0.8); } if (r.since > TOUCH && r.since < TOUCH + 0.8 && every(0.12)) { at(0.2, 1); throwUp(0.2, 0.16, 0.3); } break;
      default: if (ACT.throw !== undefined && d.act === ACT.throw && passed(KICK)) { at(-0.2, 0.8); throwUp(-0.25, 0.22, -0.25); this.onSplash(d.x, y, d.z, 0.4); }
    }
  }

  /** Afloat too it turns its head to whoever is near, for a while. */
  gaze(r, d, dt, who) {
    const { ACT } = this.B.K;
    if (d.act !== ACT.float && d.act !== ACT.swim) { if (ACT.perch === undefined) this.turn(r, d, dt, 0, 0); else super.gaze(r, d, dt, who); return; }
    let n = null, m = this.B.LOOKS, yaw = 0;
    const p = r.root.position, C = r.clips.float, u = C.t / C.long;
    for (const q of who) { const e = Math.hypot(q.x - p.x, q.z - p.z); if (e < m) { m = e; n = q; } }
    r.heed += dt;
    if (n && !r.minds && r.heed > 3 && (d.act === ACT.swim || u < 0.06 || u > 0.95)) { r.minds = 1; r.heed = 0; } else if (r.minds && (!n || r.heed > 6)) { r.minds = 0; r.heed = 0; }
    if (r.minds && n) { const off = turnTo(Math.atan2(p.x - n.x, p.z - n.z) - d.yaw); yaw = Math.abs(off) > 2.9 ? r.look : clamp(off, -2, 2); }
    this.turn(r, d, dt, yaw, 0);
  }
}
