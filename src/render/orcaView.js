// The orcas as seen: the family made in Blender (blender/orca.py), going about as game/orcas.js has them do. Drawn as the humpbacks are (humpbackView.js), each in its own body; and
// what they do to the water is thrown up in the humpbacks' own (whaleWater.js), so that there's one set of drops, froth and footprints on the sea, not two.
import { ACTS, EASES, FAMILY, LONG, middle, SPEED, UNDER } from '../game/orcas.js';
import { HumpbackView } from './humpbackView.js';
import { WhaleWater } from './whaleWater.js';

const KIND = {
  model: 'orca', coat: 'orca', rough: { hide: 0.7, eyes: 0.05 }, acts: ACTS, long: LONG, eases: EASES, speed: SPEED, under: UNDER, stir: 0.42, middle, swell: 2, parts: /^body/,
  wears: (w) => ({ near: new Set([`body_${w.name}`]), far: new Set([`bodyFar_${w.name}`]) }),          // (stir: orca.json's)
};

export class OrcaView extends HumpbackView {
  /** how.sea: the humpbacks' water (HumpbackView.sea), which is theirs to look after. */
  constructor(scene, shadowed, how) { super(scene, shadowed, how, KIND); }

  /** Their water, but what's heard of it is told to this one. */
  waters(sea) {
    const own = (n) => (...all) => WhaleWater.prototype[n].apply(sea, all);
    this.heard((this.sea = Object.fromEntries(['piece', 'blow', 'splash', 'drip', 'froth', 'print'].map((n) => [n, own(n)]))));
  }
  flow() {}
}
