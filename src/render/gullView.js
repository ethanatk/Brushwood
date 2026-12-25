// The gulls as seen (birdView.js). The grown ones, gray and white, have the inks for birds that are (paint.js); the young ones are brown, as animals' coats are.
import { K } from '../game/gulls.js';
import { BirdView } from './birdView.js';

const B = {
  file: 'gull', K, FAR: 560, NEAR: 17, REACH: 0.9, LOOKS: 16, TILT: 0, coat: (name, kind) => kind === 'young' || 'plume',
  ROUGH: { plume: 0.8, horn: 0.36, skin: 0.55, eyes: 0.06, claw: 0.4 }, EASE: { takeoff: 18, rise: 18, land: 9, settle: 9, flap: 9, soar: 6, walk: 10 }, FROM: { takeoff: 0.25, rise: 0.25 },
};
export class GullView extends BirdView { constructor(...a) { super(B, ...a); } }
