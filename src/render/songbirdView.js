// The songbirds as seen (birdView.js): the varied thrush, the Pacific wren and the chestnut-backed chickadee. What's their own: standing on a fir's bough
// they go up and down with it, as it sways in the wind (flora.js foliageSway: the same sum, for the same twig).
import * as THREE from 'three';
import { CHICKADEE, THRUSH, WREN } from '../game/songbirds.js';
import { woodsOf } from '../game/woods.js';
import { atmos } from './atmosphere.js';
import { BirdView } from './birdView.js';
import { floraUniforms } from './flora.js';

const ALL = {
  REACH: 0.3, TILT: 0.3, ROUGH: { plume: 0.85, horn: 0.40, skin: 0.60, eyes: 0.05, claw: 0.42 }, FROM: { takeoff: 0.2 },
  EASE: { takeoff: 26, land: 16, flap: 20, bound: 22, hop: 20, perch: 12, hang: 9, call: 14, sing: 9, toss: 9, poke: 12, hammer: 12 },
};
// the thrush and the chickadee have inks of their own in the Painted look; the wren is brown, as animals' coats are (paint.js)
const KINDS = {
  thrush: { ...ALL, file: 'thrush', K: THRUSH, FAR: 120, NEAR: 9, LOOKS: 13, coat: () => 'song' },
  wren: { ...ALL, file: 'wren', K: WREN, FAR: 75, NEAR: 6, LOOKS: 8, coat: () => true },
  chickadee: { ...ALL, file: 'chickadee', K: CHICKADEE, FAR: 80, NEAR: 6, LOOKS: 8, coat: () => 'song' },
};

/** How far the wind has moved a place on a bough just now (woods.js, or squirrels.js), into `out`. */
export function swayOf(p, out) {
  const t = atmos.uTime.value, k = floraUniforms.uWindK.value, w = atmos.uWindDir.value, ph = p.phase * 6.2831 + p.from.x * 0.07 + p.from.z * 0.05, s = Math.sin(t * 1.1 + ph) * 0.6 + Math.sin(t * 2.3 + ph * 1.7) * 0.25;
  const m = 0.8 * s * p.sway * 0.35 * k, x = w.x * m, z = w.y * m, c = Math.cos(p.from.rot), q = Math.sin(p.from.rot), g = p.from.scale;       // in the tree's own axes, as the shader has it
  return out.set((x * c + z * q) * g, Math.sin(t * 4.1 + ph * 3) * p.sway * 0.05 * k * g, (z * c - x * q) * g);
}

export class SongbirdView extends BirdView {
  /** kind: 'thrush', 'wren' or 'chickadee'; island: whose woods they are. The rest as for all. */
  constructor(kind, island, ...rest) { super(KINDS[kind], ...rest); this.woods = woodsOf(island); this.sway = new THREE.Vector3(); this.about = []; this.awake = false; }

  update(camera, dt, all) { this.about = all; const h = atmos.uSunDir.value.y; this.awake = h > -0.06; super.update(camera, dt, all); }           // (about: all of them, for whoever listens: sound/animals.js)

  take(d) { return Object.assign(super.take(d), { limb: null, at: null, rock: new THREE.Vector3() }); }

  /** Which limb it's standing on, or null: the one its feet are at. */
  under(d) {
    const y = d.y - this.B.K.SOLE * d.size;
    let best = null, near = 0.09;
    for (const p of this.woods.around(d.x, d.z, 0.3, 0, 60)) { const m = Math.hypot(p.x - d.x, p.y - y, p.z - d.z); if (m < near) { near = m; best = p; } }
    return best;
  }

  place(r, d, dt, fresh) {
    super.place(r, d, dt, fresh);
    const { ACT, STANDS } = this.B.K, still = STANDS.has(d.act);
    if (still || d.act === ACT.land) {
      if (!r.at || Math.hypot(r.at.x - d.x, r.at.y - d.y, r.at.z - d.z) > 0.03 || r.at.still !== still) { r.at = { x: d.x, y: d.y, z: d.z, still }; r.limb = still && r.far < 60 ? this.under(d) : null; }
    } else { r.at = r.limb = null; }
    const to = r.limb?.sway ? swayOf(r.limb, this.sway) : this.sway.set(0, 0, 0);
    r.rock.lerp(to, fresh ? 1 : 1 - Math.exp(-dt * 14));
    r.root.position.add(r.rock);
    if (d.act === ACT.hang && r.limb) r.root.position.y -= r.limb.thick * 0.5 * r.clips.hang.w;                      // from the underside of it
  }
}
