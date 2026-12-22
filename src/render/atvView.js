// ATVs as seen: the machine made in Blender (blender/atv.py) with its wheels, bars and rider moving, its
// lights after dark, and the grass it presses down.
//
// Yours is drawn just where you're driving it; a friend's where they were a moment ago, as the friends
// themselves are (net.js), lying as the ground there makes it lie. You see your own arms and legs on yours,
// and your shadow whole, but not your own head and chest, since you're looking out of them.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { lie } from '../game/drive.js';
import { floraUniforms } from './flora.js';
import { carried } from './motion.js';
import { inks } from '../look.js';

const FAR = 500;                        // m: not drawn beyond this
const PRESS = floraUniforms.uPress.value.length;
const MPH = 2.23694;
const V = (a) => new THREE.Vector3(...a);

/** How each kind of surface takes the light. */
const LOOK = {
  paint: { roughness: 0.36 }, shirt: { roughness: 0.9 }, kit: { roughness: 0.84 }, metal: { roughness: 0.42, metalness: 0.5 },
  lamp: { roughness: 0.12, color: 0xd8d8d0, emissive: 0xfff0d2, emissiveIntensity: 0 }, tail: { roughness: 0.25, color: 0x7a0d08, emissive: 0xff1a08, emissiveIntensity: 0 },
  screen: { roughness: 0.2, color: 0x050607, emissive: 0xffffff, emissiveIntensity: 0.9 },
};

export class AtvView {
  /** riderNow(id): { x, y, z, yaw } where a friend is drawn just now, or null; color(id): a player's. mine(): what
   *  you're driving, { atv, drive }, or null. */
  constructor(scene, atvs, island, shadowed, { riderNow, color, mine, seat = () => null }) {
    Object.assign(this, { scene, atvs, island, shadowed, riderNow, color, mine, seat });
    this.rigs = new Map();              // atv id → rig
    this.lit = 0;                       // 0 by day .. 1 with the lights on
    this.lamps = [];                    // headlights shining this frame, for aimLamps() (fireLight.js)
    this.root = new THREE.Matrix4(); this.sprung = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(0, 0, 0, 'YXZ'); this.one = new THREE.Vector3(1, 1, 1); this.p = new THREE.Vector3();
    this.dial = document.createElement('canvas'); this.dial.width = 256; this.dial.height = 128;
    this.face = new THREE.CanvasTexture(this.dial); this.face.colorSpace = THREE.SRGBColorSpace; this.face.flipY = false;      // glTF's UVs run downward
    this.said = '';
    this.skin = '#fff';                 // your own hands' color
  }

  /** Color your own hands on the bars as your hiker's are (look.js); your sleeves go by `color`. */
  wear(look) { this.skin = inks(look).skin; }

  async load() {
    const [info, gltf] = await Promise.all([fetch('assets/models/atv.json').then((r) => r.json()), new GLTFLoader().loadAsync('assets/models/atv.glb')]);
    this.info = info; this.proto = gltf.scene;
    this.stem = V(info.stem); this.axis = V(info.stemAxis); this.grip = V(info.grip); this.shoulder = V(info.shoulder); this.lamp = V(info.lamps);
  }

  /** The body's frame in the world, for something driven so (Drive, or one like it). */
  body(out, d) {
    this.root.compose(this.p.set(d.x, d.y, d.z), this.q.setFromEuler(this.e.set(d.pitch, d.yaw, d.roll)), this.one);
    this.sprung.compose(this.p.set(0, d.sag, 0), this.q.setFromEuler(this.e.set(d.squat, 0, d.heel)), this.one);
    return out.multiplyMatrices(this.root, this.sprung);
  }

  /** A material for one mesh. Each has its own, because each tells the anti-aliasing how it moved (motion.js). */
  material(kind, mesh) {
    const m = new THREE.MeshStandardMaterial({ vertexColors: kind !== 'screen', ...LOOK[kind] });
    if (kind === 'screen') m.emissiveMap = this.face;
    carried(m, mesh);
    this.shadowed(m);
    return m;
  }

  make() {
    const part = (n) => this.proto.getObjectByName(n).clone(true);
    const root = new THREE.Group(), body = new THREE.Group(), rig = { root, body, meshes: [], of: {}, speed: 0, turning: 0, spin: 0, steer: 0, last: null };
    root.rotation.order = body.rotation.order = 'YXZ';
    root.add(body);
    rig.bars = part('bars'); const screen = part('screen'); screen.position.set(0, 0, 0); rig.bars.add(screen);
    rig.rider = new THREE.Group(); rig.torso = part('torso'); rig.arms = [part('arm_l'), part('arm_r')];
    rig.rider.add(rig.torso, part('legs'), ...rig.arms);
    body.add(part('chassis'), rig.bars, rig.rider);
    rig.wheels = [0, 1, 2, 3].map((k) => {                  // front left, front right, back left, back right
      const hub = new THREE.Group(), turn = new THREE.Group(), w = part('wheel');
      w.position.set(0, 0, 0);
      if (k % 2 === 0) hub.rotation.y = Math.PI;            // its outer side outward
      turn.add(w); hub.add(turn);
      const post = new THREE.Group(); post.add(hub); root.add(post);
      return { post, turn, side: k % 2 ? 1 : -1, front: k < 2 };
    });
    root.traverse((o) => {
      if (!o.isMesh) return;
      const kind = o.material.name;
      o.material = this.material(kind, o); o.material.name = kind;
      o.castShadow = kind !== 'screen'; o.receiveShadow = true;
      (rig.of[kind] ??= []).push(o.material);
      rig.meshes.push(o);
    });
    rig.chest = []; rig.torso.traverse((o) => { if (o.isMesh) rig.chest.push(o.material); });
    rig.hands = []; for (const a of rig.arms) a.traverse((o) => { if (o.isMesh && o.material.name === 'kit') rig.hands.push(o.material); });
    for (const m of rig.hands) m.vertexColors = false;                          // all one color, and it's yours, not the model's
    this.scene.add(root);
    return rig;
  }

  remove(id) {
    const r = this.rigs.get(id);
    this.scene.remove(r.root);
    for (const m of r.meshes) m.material.dispose();
    this.rigs.delete(id);
  }

  /** Where one is and how it lies, as Drive has it. */
  pose(a, rig, dt) {
    const mine = this.mine();
    if (mine?.atv === a) { rig.last = null; return mine.drive; }
    const s = a.by ? this.riderNow(a.by) : null, x = s?.x ?? a.x, z = s?.z ?? a.z, yaw = s?.yaw ?? a.rot;
    const key = `${x},${z},${yaw}`;
    if (!rig.last || rig.last.key !== key || rig.last.d.on.depth > 0) {       // (afloat, it moves with the waves)
      const on = lie(this.island, x, z, yaw), high = s && on.depth === 0 ? Math.max(s.y - on.y, 0) : 0, flying = high > 0.12;
      // how fast it's going and turning, from where it was
      if (rig.last && dt > 0) {
        const dx = x - rig.last.x, dz = z - rig.last.z, k = 1 - Math.exp(-dt * 10), ahead = (-Math.sin(yaw) * dx - Math.cos(yaw) * dz) / dt;
        rig.speed += (Math.min(Math.max(ahead, -40), 60) - rig.speed) * k;
        rig.turning += (Math.atan2(Math.sin(rig.last.yaw - yaw), Math.cos(rig.last.yaw - yaw)) / dt - rig.turning) * k;
      }
      const was = rig.last?.d ?? { pitch: on.pitch, roll: on.roll }, k = 1 - Math.exp(-dt * (flying ? 1 : 14));
      rig.last = { key, x, z, yaw, d: { x, z, yaw, y: on.y + high, on, sag: 0, squat: 0, pitch: was.pitch + ((flying ? 0.1 : on.pitch) - was.pitch) * k, roll: was.roll + ((flying ? 0 : on.roll) - was.roll) * k } };
    } else { rig.speed *= 0.8; rig.turning *= 0.8; }
    const d = rig.last.d;
    rig.spin += (rig.speed / 0.31) * dt;
    rig.steer += ((a.by && Math.abs(rig.speed) > 0.5 ? Math.min(Math.max(Math.atan((rig.turning * 1.28) / rig.speed), -0.6), 0.6) : 0) - rig.steer) * (1 - Math.exp(-dt * 8));
    d.heel = Math.min(Math.max(rig.speed * rig.turning * 0.009, -0.08), 0.08);
    d.spin = rig.spin; d.steer = rig.steer; d.speed = rig.speed; d.braking = false;
    return d;
  }

  /** Every frame. night: 0 by day, 1 in the dark. */
  update(camera, dt, exposure, night) {
    for (const id of this.rigs.keys()) if (this.atvs.all.get(id)?.kind !== 'atv') this.remove(id);
    this.lit += ((night > 0.2 ? 1 : 0) - this.lit) * (1 - Math.exp(-dt * 6));
    const press = [], lamps = (this.lamps = []), mine = this.mine();
    for (const a of this.atvs.all.values()) {
      if (a.kind !== 'atv') continue;
      let r = this.rigs.get(a.id);
      const far = Math.hypot(a.x - camera.position.x, a.z - camera.position.z), fresh = !r;
      if (far > FAR) { if (r) { r.root.visible = false; r.last = null; } continue; }
      if (!r) { r = this.make(); this.rigs.set(a.id, r); }
      for (const m of r.meshes) (m.userData.was ??= new THREE.Matrix4()).copy(m.matrixWorld);
      const shown = r.root.visible; r.root.visible = true; r.d = far;
      const d = this.pose(a, r, dt), own = mine?.atv === a;
      r.root.position.set(d.x, d.y, d.z); r.root.rotation.set(d.pitch, d.yaw, d.roll);
      r.body.position.y = d.sag; r.body.rotation.set(d.squat, 0, d.heel);
      const drop = Math.min(d.y - d.on.y, 0.09), { axle, track, tire } = this.info;
      r.wheels.forEach((w, k) => {
        w.post.position.set(w.side * track, tire + Math.min(Math.max(d.on.wheels[k], -0.1), 0.1) - drop, w.front ? -axle : axle);
        w.post.rotation.y = w.front ? -d.steer : 0;
        w.turn.rotation.x = -d.spin * w.side;
      });
      // a friend rides as their own hiker (avatars.js); the rider made with the ATV is for you, seen from the seat
      const fig = a.by && !own ? this.seat(a.by) : null;
      if (fig && fig.parent !== r.body) { r.body.add(fig); fig.position.set(0, 0, 0); fig.rotation.set(0, 0, 0); }
      this.hold(r, d.steer, !!a.by && !fig, own);
      const tint = this.color(a.owner);
      for (const m of r.of.paint) m.color.set(tint);
      if (a.by) for (const m of r.of.shirt) m.color.set(this.color(a.by));
      for (const m of r.hands) m.color.set(this.skin);
      const on = a.by ? this.lit : 0;
      for (const m of r.of.lamp) m.emissiveIntensity = (on * 9) / exposure;
      for (const m of r.of.tail) m.emissiveIntensity = (on * 0.8 + (a.by && d.braking ? 2.5 : 0)) / exposure;
      for (const m of r.of.screen) m.emissiveIntensity = own ? 0.9 / exposure : 0;
      if (own) this.gauge(d.speed);
      if (far < 60 && d.y - d.on.y < 0.6) press.push([far, d.x, d.z, -Math.sin(d.yaw), -Math.cos(d.yaw)]);
      r.root.updateMatrixWorld();
      if (on > 0.02 && far < 250) lamps.push({ far, at: new THREE.Vector3(0, this.lamp.y, this.lamp.z).applyMatrix4(r.body.matrixWorld), dir: new THREE.Vector3(0, -0.045, -1).transformDirection(r.body.matrixWorld), power: (on * 1150) / exposure });
      if (fresh || !shown) for (const m of r.meshes) m.userData.was.copy(m.matrixWorld);
    }
    press.sort((p, q) => p[0] - q[0]).splice(PRESS);
    floraUniforms.uPressN.value = press.length;
    press.forEach(([, ...p], k) => floraUniforms.uPress.value[k].set(...p));
  }

  /** Turn the bars, and put the rider's hands on them. */
  hold(r, steer, ridden, own) {
    const turn = new THREE.Quaternion().setFromAxisAngle(this.axis, -steer * 0.75);
    r.bars.quaternion.copy(turn);
    r.rider.visible = ridden;
    if (!ridden) return;
    for (const m of r.chest) m.colorWrite = m.depthWrite = !own;       // unseen, but it still casts your shadow
    const up = new THREE.Vector3(0, 1, 0), m = new THREE.Matrix4();
    r.arms.forEach((arm, k) => {
      const side = k ? 1 : -1, g = this.grip.clone(); g.x *= side; g.sub(this.stem).applyQuaternion(turn).add(this.stem);
      const s = own ? arm.position.set(side * 0.24, 1.15, 0.34) : arm.position.copy(this.shoulder).setX(side * this.shoulder.x);     // your own from below your eyes, out of sight
      arm.quaternion.setFromRotationMatrix(m.lookAt(s, g, up));
      arm.scale.z = s.distanceTo(g) / this.info.arm;
    });
  }

  /** The display: how fast, and which way. */
  gauge(speed) {
    const n = Math.round(Math.abs(speed) * MPH), gear = speed < -0.3 ? 'R' : n ? 'D' : 'N', said = `${n}${gear}`;
    if (said === this.said) return;
    this.said = said;
    const c = this.dial.getContext('2d');
    c.fillStyle = '#0b0f0d'; c.fillRect(0, 0, 256, 128);
    c.fillStyle = '#ffd9a0'; c.textBaseline = 'alphabetic';
    c.textAlign = 'right'; c.font = '700 92px Consolas, monospace'; c.fillText(String(n), 152, 90);
    c.textAlign = 'left'; c.font = '700 30px Consolas, monospace'; c.fillText('mph', 166, 90);
    c.fillStyle = gear === 'R' ? '#ff7a4a' : '#8fc9a0'; c.fillText(gear, 166, 48);
    for (let k = 0; k < 20; k++) { c.fillStyle = k < (n / 60) * 20 ? (k > 15 ? '#ff7a4a' : '#ffd9a0') : '#28302c'; c.fillRect(14 + k * 11.5, 106, 8, 12); }
    this.face.needsUpdate = true;
  }

  /** A see-through one where yours would go, as it would lie there: at { x, z, rot }, or null for none; ok: it can go there. */
  ghost(at, ok) {
    const g = (this.shade ??= this.makeGhost());
    g.root.visible = !!at;
    if (!at) return;
    const on = lie(this.island, at.x, at.z, at.rot), { axle, track, tire } = this.info;
    g.root.position.set(at.x, on.y, at.z); g.root.rotation.set(on.pitch, at.rot, on.roll);
    g.wheels.forEach((w, k) => w.position.set(w.side * track, tire + Math.min(Math.max(on.wheels[k], -0.1), 0.1), w.front ? -axle : axle));
    g.material.color.set(ok ? 0x7a6a48 : 0x8a2014); g.material.emissive.copy(g.material.color).multiplyScalar(0.12);
  }

  makeGhost() {
    const material = new THREE.MeshStandardMaterial({ roughness: 1, transparent: true, opacity: 0.4 }), root = new THREE.Group();
    const part = (n) => { const o = this.proto.getObjectByName(n).clone(true); o.traverse((q) => { if (q.isMesh) { q.material = material; q.castShadow = false; } }); return o; };
    root.rotation.order = 'YXZ';
    root.add(part('chassis'), part('bars'));
    const wheels = [0, 1, 2, 3].map((k) => {
      const post = new THREE.Group(), w = part('wheel');
      w.position.set(0, 0, 0);
      if (k % 2 === 0) w.rotation.y = Math.PI;
      post.add(w); root.add(post);
      return Object.assign(post, { side: k % 2 ? 1 : -1, front: k < 2 });
    });
    root.visible = false;
    this.scene.add(root);
    return { root, wheels, material };
  }

  /** Those near enough to throw a shadow from a fire. */
  casters() { return [...this.rigs.values()].filter((r) => r.root.visible && r.d < 60).map((r) => r.root); }
}
