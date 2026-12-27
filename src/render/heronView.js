// The great blue herons as seen (birdView.js has what they share with the other birds). Here: it stands in the water, so its feet are dimly seen and leave rings
// as it wades; its bill goes in with a splash, and comes out with a fish across it, to be turned round and swallowed; and its long neck turns to whoever is near.
import * as THREE from 'three';
import { ACT, HOLDS, K, SNAPS, TOUCH } from '../game/herons.js';
import { fishingModels } from './fishingView.js';
import { carried } from './motion.js';
import { BirdView } from './birdView.js';
import { ring } from './ripples.js';

const FISH = 0.17;                      // m long
const TOSS = [0.40, 1.15];              // s into swallowing that it turns the fish round, and that it starts down
const MURK = 3;                         // how much sooner the water hides its feet than it does a seal
const clamp = (v, a = 0, b = 1) => Math.min(Math.max(v, a), b), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }, turnTo = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const B = {
  file: 'heron', K, FAR: 620, NEAR: 24, REACH: 1.3, LOOKS: 40, TILT: 0, SEA: true, coat: (name, kind) => (kind === 'young' ? 'song' : 'duck'),      // (the ducks' inks have its blue and its rust; they turned the brown of a young one purple in the shade)
  ROUGH: { plume: 0.8, horn: 0.38, skin: 0.55, eyes: 0.05, claw: 0.4 }, FROM: { takeoff: 0.25 },
  EASE: { takeoff: 14, land: 8, flap: 7, soar: 4, watch: 3.5, perch: 3, rest: 1.6, preen: 3, call: 4, walk: 5, wade: 4, aim: 2.5, strike: 9, swallow: 5 },
  NECK: [['neck5', 0.08], ['neck6', 0.14], ['neck7', 0.2], ['neck8', 0.23], ['head', 0.35]], TURN: 4,
};
// the fish's own axes (its tail along z, its back up y) in the bill's (ahead along y, up z): across it, and head first down it
const ACROSS = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0)));
const DOWN = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0)));

export class HeronView extends BirdView {
  /** island: whose waters they are. The rest as for all. */
  constructor(island, ...rest) { super(B, ...rest); this.island = island; this.about = []; this.spin = new THREE.Quaternion(); }
  update(camera, dt, all) { this.about = all; super.update(camera, dt, all); }      // (about: all of them, for whoever listens: sound/animals.js)

  async load() { this.fish = (await fishingModels()).geo.dolly; await super.load(); this.tip = this.tipOf(this.warming[0]); }
  /** Where the tip of the bill is, in the axes of its head. */
  tipOf(r) {
    const best = new THREE.Vector3(0, -1, 0), v = new THREE.Vector3();
    for (const m of r.near) {
      const n = m.skeleton.bones.indexOf(r.bones.head), P = m.geometry.attributes.position, I = m.geometry.attributes.skinIndex, W = m.geometry.attributes.skinWeight;
      for (let i = 0; i < P.count; i++) if (I.getX(i) === n && W.getX(i) > 0.9) { v.fromBufferAttribute(P, i).applyMatrix4(m.bindMatrix).applyMatrix4(m.skeleton.boneInverses[n]); if (v.y > best.y) best.copy(v); }
    }
    return best;
  }

  furnish(r) {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 }), m = new THREE.Mesh(this.fish, mat);
    carried(mat, m); this.shadowed(mat);
    m.receiveShadow = m.castShadow = true; m.frustumCulled = false; m.visible = false; m.scale.setScalar(FISH); m.userData.was = new THREE.Matrix4();
    this.scene.add(m);
    r.fish = m; r.extra.push(m);
  }

  take(d) { return Object.assign(super.take(d), { stood: null, level: 0, deep: 0, step: 0 }); }

  /** The water it's in: how high that stands, less the waves; and how deep it is. */
  place(r, d, dt, fresh) {
    super.place(r, d, dt, fresh);
    if (!K.STANDS.has(d.act) && d.act !== ACT.land && d.act !== ACT.takeoff) { r.sea.value = -1000; r.deep = 0; return; }
    if (!r.stood || Math.hypot(r.stood.x - d.x, r.stood.z - d.z) > 0.3) { const { h, water: w } = this.island.sample(d.x, d.z), wet = w.depth > 0; r.stood = { x: d.x, z: d.z, y: wet ? h + w.depth : 0, deep: wet ? w.depth : -h }; }
    r.deep = r.stood.deep;
    r.level = r.stood.y + (r.deep > 0 ? this.water(d.x, d.z) : 0);
    r.sea.value = r.deep > 0 ? r.level : -1000; r.murk.value = MURK;
  }

  during(r, d, before) {
    if (r.far > 120) return;
    const passed = (t) => before < t && r.since >= t, every = (s) => Math.floor(before / s) !== Math.floor(r.since / s), fx = -Math.sin(d.yaw), fz = -Math.cos(d.yaw), at = (m, strong, side = 0) => ring(d.x + fx * m - fz * side, d.z + fz * m + fx * side, strong);
    if (d.act === ACT.strike && passed(SNAPS)) { const x = d.x + fx * 0.6, z = d.z + fz * 0.6; at(0.6, 0.9); this.splash(x, r.level, z, 0.22, fx * 0.2, fz * 0.2); this.onSplash(x, r.level, z, 0.55); }
    if (d.act === ACT.strike && passed(0.95)) at(0.6, 0.5);
    if (r.deep <= 0) return;
    if (d.act === ACT.wade && every(1.6)) { r.step ^= 1; at(0.12, 0.2, r.step ? 0.05 : -0.05); }
    else if (d.act === ACT.walk && every(0.6)) { r.step ^= 1; at(0.12, 0.4, r.step ? 0.05 : -0.05); this.onSplash(d.x, r.level, d.z, 0.12); }
    else if (d.act === ACT.land && passed(TOUCH)) { at(0, 0.9); this.splash(d.x, r.level, d.z, 0.2, fx * 0.4, fz * 0.4); this.onSplash(d.x, r.level, d.z, 0.5); }
    else if (d.act === ACT.takeoff && passed(0.42)) { at(0, 0.8); this.onSplash(d.x, r.level, d.z, 0.35); }
  }

  /** With its neck up it doesn't take its eyes off them: one eye, that is, for they're at the sides of its head. */
  gaze(r, d, dt, who) {
    if (d.act !== ACT.watch) { super.gaze(r, d, dt, who); return; }
    const p = r.root.position;
    let n = null, m = 70, yaw = 0;
    for (const q of who) { const e = Math.hypot(q.x - p.x, q.z - p.z); if (e < m) { m = e; n = q; } }
    if (n) { const off = turnTo(Math.atan2(p.x - n.x, p.z - n.z) - d.yaw); yaw = Math.abs(off) > 2.9 ? r.look : clamp(off - Math.sign(off || 1) * 0.55, -2.2, 2.2); }
    r.minds = 0;
    this.turn(r, d, dt, yaw, 0);
  }

  /** The fish in its bill. */
  carry(r, d, dt, far) {
    const f = r.fish, t = d.since, eats = d.act === ACT.swallow;
    f.visible = d.fish > 0 && far < 90 && ((d.act === ACT.strike && t > SNAPS) || (eats && t < HOLDS));
    if (!f.visible) return;
    const h = r.bones.head, turned = eats ? smooth(TOSS[0], TOSS[0] + 0.4, t) : 0, down = eats ? smooth(TOSS[1], HOLDS, t) : 0;
    f.position.copy(this.tip); f.position.y += -0.030 * (1 - turned) - turned * (0.045 + 0.11 * down); f.position.z += 0.02 * Math.sin(Math.PI * turned);
    h.localToWorld(f.position);
    h.getWorldQuaternion(f.quaternion).multiply(this.spin.slerpQuaternions(ACROSS, DOWN, turned));
    f.scale.setScalar(FISH * (1 - 0.5 * down));
    f.updateMatrixWorld();
  }
}
