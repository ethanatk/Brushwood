// The owls as seen (birdView.js has what they share with the other birds). Here: the head turns by itself, a ball on the shoulders, and stays on whoever it stares at;
// the eyes shine orange in a beam (eyeShine.js); and on its roost it goes up and down with the bough, as that sways.
import * as THREE from 'three';
import { ACT, K, roostsOf } from '../game/owls.js';
import { TREE_CELL, treeAt } from '../world/trees.js';
import { BirdView } from './birdView.js';
import { SHINES, shining } from './eyeShine.js';
import { swayOf } from './songbirdView.js';

const B = {
  file: 'owl', K, FAR: 460, NEAR: 20, REACH: 0.9, LOOKS: 40, TILT: 0, coat: (name) => (name === 'eyes' || name === 'claw' ? 'plume' : 'owl'),      // (the plumes' inks have the yellow of its eyes)
  ROUGH: { plume: 0.92, horn: 0.36, skin: 0.55, eyes: 0.05, claw: 0.34 }, EASE: { takeoff: 16, land: 8, flap: 8, soar: 4, hoot: 7, stare: 5, roost: 1.6, preen: 5 }, FROM: { takeoff: 0.25 },
  NECK: [['head', 1]], TURN: 7,
};
const EYES = [1, -1].map((s) => [new THREE.Vector3(0.0275 * s, 0.04, 0.009), new THREE.Vector3(0.2 * s, 0.98, 0)]);      // where on its head they are, and which way each looks (blender/owl.py)
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const turnTo = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class OwlView extends BirdView {
  /** island: whose woods they are. lamps(): lights shining (fireLight.js). The rest as for all. */
  constructor(island, scene, ground, shadowed, { lamps, ...rest }) {
    super(B, scene, ground, shadowed, rest);
    Object.assign(this, { island, lamps, about: [], sparks: [], sway: new THREE.Vector3() });              // about: all of them, for whoever listens (sound/animals.js); sparks: eyes shining this frame
  }

  update(camera, dt, all) { this.about = all; this.sparks = []; this.on = this.lamps(); this.eye = camera.position; super.update(camera, dt, all); }
  take(d) { return Object.assign(super.take(d), { bough: null, sat: null, rock: new THREE.Vector3() }); }

  /** The bough it's roosting on, or null. */
  under(d) {
    const y = d.y - K.SOLE * d.size, a = Math.floor(d.x / TREE_CELL), b = Math.floor(d.z / TREE_CELL);
    for (let i = a - 1; i <= a + 1; i++) for (let j = b - 1; j <= b + 1; j++) for (const p of roostsOf(treeAt(this.island, i, j))) if (Math.hypot(p.x - d.x, p.y - y, p.z - d.z) < 0.08) return p;
    return null;
  }

  place(r, d, dt, fresh) {
    super.place(r, d, dt, fresh);
    if (!K.STANDS.has(d.act)) r.sat = r.bough = null;
    else if (!r.sat || Math.hypot(r.sat.x - d.x, r.sat.y - d.y, r.sat.z - d.z) > 0.05) { r.sat = { x: d.x, y: d.y, z: d.z }; r.bough = this.under(d); }
    r.rock.lerp(r.bough ? swayOf(r.bough, this.sway) : this.sway.set(0, 0, 0), fresh ? 1 : 1 - Math.exp(-dt * 14));
    r.root.position.add(r.rock);
  }

  /** Staring, it doesn't look away. */
  gaze(r, d, dt, who) {
    if (d.act !== ACT.stare) { super.gaze(r, d, dt, who); return; }
    const p = r.root.position;
    let n = null, m = 60, yaw = 0, tip = 0;
    for (const q of who) { const e = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z); if (e < m) { m = e; n = q; } }
    if (n) {
      const off = turnTo(Math.atan2(p.x - n.x, p.z - n.z) - d.yaw);
      yaw = Math.abs(off) > 3 ? r.look : clamp(off, -2.8, 2.8); tip = clamp(Math.atan2(n.y - p.y - 0.25, Math.hypot(n.x - p.x, n.z - p.z)) + 0.2, -1.25, 0.5);       // (it looks down a little as it is)
    }
    r.minds = 0;
    this.turn(r, d, dt, yaw, tip);
  }

  carry(r, d, dt, far) { if (this.on.length && far < SHINES && d.act !== ACT.roost) shining(r.bones.head, EYES, this.eye, this.on, this.sparks, true); }
}
