// The saucer (game/ufo.js) as seen from near enough to make it out: the one made in Blender (blender/ufo.py), its lamps
// going round, riding a little unsteadily on nothing, and leaning the way it's off to. It also says where its light falls on the
// ground (fireLight.js). The light it is from afar, and the beam, are in ufoPass.js.
//
// Like Bigfoot it isn't loaded with the rest of the game, but only once it's on its way, well ahead.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { fireUniforms } from './fireLight.js';
import { carried } from './motion.js';

const FAR = 2500;                       // m: beyond this only its light is seen
const GLOWS = { glow: 1.5, lamps: 5 };  // how bright its lights are
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);

export class UfoView {
  /** shadowed(material): the sun's (and moon's) shadows and the light of fires; compile(root): get its shaders ready, without holding anything up. */
  constructor(scene, ufo, shadowed, compile) {
    Object.assign(this, { scene, ufo, shadowed, compile });
    this.state = 'away';                // 'away' | 'coming' | 'warming' | 'ready'
    this.at = null;                     // where it's drawn, this frame: { x, y, z, bright }
    this.turned = 0; this.beam = 0; this.adrift = 0; this.last = null;
    this.lean = new THREE.Vector2(); this.v = new THREE.Vector3(); this.q = new THREE.Quaternion();
  }

  async load() {
    this.state = 'coming';
    const gltf = await new GLTFLoader().loadAsync('assets/models/ufo.glb');
    this.root = gltf.scene; this.meshes = []; this.lights = [];
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      const lit = GLOWS[o.name], m = lit ? new THREE.MeshBasicMaterial({ vertexColors: true }) : new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.45, roughness: 0.42 });
      carried(m, o);
      if (lit) this.lights.push({ m, lit }); else this.shadowed(m);
      if (o.name === 'lamps') this.lamps = o;
      o.material = m;
      this.meshes.push(o);
    });
    await this.compile(this.root);
    this.root.visible = false;
    this.scene.add(this.root);
    this.state = 'warming'; this.warm = 3;
  }

  get ready() { return this.state === 'ready'; }

  /** Every frame. */
  update(camera, time, dt, exposure) {
    const at = (this.at = this.ufo.place()), beam = this.ufo.beam, U = fireUniforms;
    this.beam = clamp(this.beam + (beam ? dt / 0.5 : -dt / 0.35), 0, at ? 1 : 0);
    this.adrift = clamp(this.adrift + (at && this.ufo.fly.stay ? dt : -dt), 0, 1);
    if (at && this.adrift) {                                                // hanging there it's never quite still
      const k = this.adrift * 0.25;
      at.y += 1.4 * k * Math.sin(time * 1.1); at.x += k * Math.sin(time * 0.7); at.z += k * Math.cos(time * 0.83);
    }
    const far = at ? this.v.set(at.x, at.y, at.z).distanceTo(camera.position) : 1e9;
    U.uShipAt.value.w = far < 700 ? (at.bright * 3.2) / exposure : 0;
    if (far < 700) {
      const p = this.v.applyMatrix4(camera.matrixWorldInverse);
      U.uShipAt.value.set(p.x, p.y, p.z, U.uShipAt.value.w);
      U.uShipDown.value.set(0, -1, 0).transformDirection(camera.matrixWorldInverse);
    }
    U.uShipBeam.value = this.beam;
    if (beam) U.uShipLong.value = at.y - beam.y;

    if (this.state !== 'ready') {
      if (this.state === 'away' && this.ufo.wanted) this.load().catch((e) => { console.error(e); this.state = 'failed'; });
      if (this.state !== 'warming') return;
      this.root.visible = this.warm > 0;                                    // drawn a few times underground, so any hitch comes before it does
      this.root.position.set(camera.position.x, camera.position.y - 400, camera.position.z);
      if (this.warm-- > 0) return;
      this.state = 'ready';
    }
    const seen = this.root.visible;
    this.root.visible = far < FAR;
    if (!this.root.visible) { this.last = null; return; }
    for (const m of this.meshes) (m.userData.was ??= new THREE.Matrix4()).copy(m.matrixWorld);
    // it leans into its way, the more the quicker it goes
    const L = this.last, vx = L && dt > 0 ? (at.x - L.x) / dt : 0, vz = L && dt > 0 ? (at.z - L.z) / dt : 0, v = Math.hypot(vx, vz) || 1, k = clamp(v / 90, 0, 1) * 0.42, ease = 1 - Math.exp(-dt * 4);
    this.lean.x += ((vx / v) * k - this.lean.x) * ease; this.lean.y += ((vz / v) * k - this.lean.y) * ease;
    this.last = { x: at.x, z: at.z };
    this.root.position.set(at.x, at.y, at.z);
    const tx = this.lean.y + 0.018 * Math.sin(time * 0.9), tz = -this.lean.x + 0.018 * Math.cos(time * 0.73), a = Math.hypot(tx, tz);
    this.root.quaternion.setFromAxisAngle(this.v.set(tx / (a || 1), 0, tz / (a || 1)), a);
    this.turned = (this.turned + dt * (0.9 + 1.6 * this.beam)) % (2 * Math.PI);
    this.lamps.rotation.y = this.turned;
    for (const { m, lit } of this.lights) m.color.setScalar((lit * (1 + 0.5 * this.beam) * Math.max(at.bright, 0.02)) / exposure);
    this.root.updateMatrixWorld(true);
    if (!seen) for (const m of this.meshes) m.userData.was.copy(m.matrixWorld);
  }
}
