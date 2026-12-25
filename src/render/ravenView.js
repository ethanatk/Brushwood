// The ravens as seen (birdView.js): black all over, drawn in the inks for birds that are (paint.js). They lay their heads over as they look at you.
import { K } from '../game/ravens.js';
import { BirdView } from './birdView.js';

const B = {
  file: 'raven', K, FAR: 620, NEAR: 22, REACH: 0.85, LOOKS: 30, TILT: 0.42, coat: () => 'plume',
  ROUGH: { plume: 0.5, horn: 0.4, skin: 0.55, eyes: 0.06, claw: 0.42 }, EASE: { takeoff: 18, land: 9, flap: 9, soar: 6, tumble: 9, hop: 14, walk: 10, peck: 7 }, FROM: { takeoff: 0.25 },
};
export class RavenView extends BirdView { constructor(...a) { super(B, ...a); } }
