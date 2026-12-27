// The sooty grouse as seen (birdView.js has what they share with the other birds). Here: up in a fir it goes up and down with its bough; and with its neck up,
// it keeps one eye on whoever is near.
import * as THREE from 'three';
import { ACT, K, boughsOf } from '../game/grouse.js';
import { TREE_CELL, treeAt } from '../world/trees.js';
import { BirdView } from './birdView.js';
import { swayOf } from './songbirdView.js';

const clamp = (v, a, b) => Math.min(Math.max(v, a), b), turnTo = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const B = {
  file: 'grouse', K, FAR: 300, NEAR: 14, REACH: 0.5, LOOKS: 16, TILT: 0.15,
  coat: (name, kind) => (kind === 'male' || name === 'eyes' || name === 'claw' ? 'plume' : 'owl'),      // (slate, white and yellow; her browns and bars are as an owl's)
  ROUGH: { plume: 0.86, horn: 0.40, skin: 0.55, eyes: 0.05, claw: 0.38 }, FROM: { takeoff: 0.975 },
  EASE: { takeoff: 20, land: 12, flap: 14, soar: 6, watch: 5, perch: 4, rest: 2, hoot: 5, strut: 4, browse: 4, peck: 5, preen: 4, walk: 7 },
  TURN: 9,
};

export class GrouseView extends BirdView {
  /** island: whose woods they are. The rest as for all. */
  constructor(island, ...rest) { super(B, ...rest); Object.assign(this, { island, about: [], sway: new THREE.Vector3() }); }
  update(camera, dt, all) { this.about = all; super.update(camera, dt, all); }      // (about: all of them, for whoever listens: sound/animals.js)
  take(d) { return Object.assign(super.take(d), { bough: null, sat: null, rock: new THREE.Vector3() }); }

  /** The bough it's on, or null. */
  under(d) {
    const y = d.y - K.SOLE * d.size, a = Math.floor(d.x / TREE_CELL), b = Math.floor(d.z / TREE_CELL);
    for (let i = a - 1; i <= a + 1; i++) for (let j = b - 1; j <= b + 1; j++) for (const p of boughsOf(treeAt(this.island, i, j))) if (Math.hypot(p.x - d.x, p.y - y, p.z - d.z) < 0.08) return p;
    return null;
  }

  place(r, d, dt, fresh) {
    super.place(r, d, dt, fresh);
    if (!K.STANDS.has(d.act)) r.sat = r.bough = null;
    else if (!r.sat || Math.hypot(r.sat.x - d.x, r.sat.y - d.y, r.sat.z - d.z) > 0.05) { r.sat = { x: d.x, y: d.y, z: d.z }; r.bough = d.act === ACT.walk ? null : this.under(d); }
    r.rock.lerp(r.bough ? swayOf(r.bough, this.sway) : this.sway.set(0, 0, 0), fresh ? 1 : 1 - Math.exp(-dt * 14));
    r.root.position.add(r.rock);
  }

  /** With its neck up, or sitting tight, it doesn't take its eye off them: one eye, for they're at the sides of its head. */
  gaze(r, d, dt, who) {
    if (d.act !== ACT.watch) { super.gaze(r, d, dt, who); return; }
    const p = r.root.position;
    let n = null, m = 30, yaw = 0;
    for (const q of who) { const e = Math.hypot(q.x - p.x, q.z - p.z); if (e < m) { m = e; n = q; } }
    if (n) { const off = turnTo(Math.atan2(p.x - n.x, p.z - n.z) - d.yaw); yaw = Math.abs(off) > 2.9 ? r.look : clamp(off - Math.sign(off || 1) * 0.9, -1.9, 1.9); }
    r.minds = 0;
    this.turn(r, d, dt, yaw, 0);
  }
}
