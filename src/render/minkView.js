// The minks as seen: the animal made in Blender (blender/mink.py), going about as game/minks.js has it do. Drawn by the otters' rules (otterView.js), being built and moving much as they do; what's its own is here:
// it's half the size, and quicker; under its boulder it isn't drawn at all; and it goes home with its catch in its jaws.
import { ACT, GAITS, LAND, MINK } from '../game/minks.js';
import { OtterView } from './otterView.js';

const KIND = {
  file: 'mink', K: MINK, FAR: 170, NEAR: 13, REACH: 0.8, LOOKS: 40, GAITS, LAND, NOSE: 0.28, BULK: 0.45, STRETCH: 0.15, WARM: false, REELS: [0.25, 0.5, 0.75],
  PARTS: { near: 'mink', dry: 'minkCoat', drenched: 'minkWet', afar: 'minkFar', fishes: 'gunnel', held: 'carried' },
  EASE: { stand: 8, alert: 11, sit: 7, forage: 7, groom: 6, eat: 6, shake: 16, walk: 12, bound: 14, carry: 14, run: 16, slip: 10, enter: 20, paddle: 7, float: 5, dive: 16, swim: 7, out: 16 },
  TURNS: { stand: 0.7, alert: 1.2, sit: 1.1, float: 1.2, paddle: 0.7 },
  ROUGH: { hide: 0.7, coat: 0.55, wet: 0.35, horn: 0.45, eyes: 0.05, whiskers: 0.5, fish: 0.35 }, SLEEK: 0.4,
};

export class MinkView extends OtterView {
  /** As for the otters. */
  constructor(minks, scene, ground, shadowed, sight) { super(minks, scene, ground, shadowed, sight, KIND); }

  pose(r, d, far, dt, who, seen) {
    if (d.act === ACT.hid) { r.root.visible = false; r.fresh = true; r.act = d.act; r.since = d.since; r.v = 0; r.at = { x: d.x, y: d.y, z: d.z, yaw: d.yaw }; return; }
    r.root.visible = true;
    super.pose(r, d, far, dt, who, seen);
    for (const m of r.held) m.visible = far < KIND.NEAR * 1.6 && d.bank > 0.5;
  }
}
