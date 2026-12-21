// Bigfoot as seen: the creature made in Blender (blender/bigfoot.py), walking at whatever speed he's going, with
// his feet set on the slope of the ground.
//
// His clips are loops of standing, walking, loping and running, each made for one speed. Between those speeds the
// two nearest are mixed, stride for stride, and played so that a stride covers the ground it should. Peeking round a
// tree, knocking on it, throwing, and hanging in the saucer's beam (ufo.js) are clips of their own, mixed in while he's at it.
//
// He is seldom about, so he isn't loaded with the rest of the game: only when the host says he's stirring, some
// seconds ahead. He's then drawn for a couple of frames deep underground, so that any hitch comes long before he does.
//
// Also here: the rocks he throws, and the tree that shudders when he knocks on it (foliageSway in flora.js).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ACT, floor } from '../game/bigfoot.js';
import { floraUniforms } from './flora.js';
import { carried } from './motion.js';

const FAR = 450;                        // m: not drawn beyond this
const FEET = 70;                        // m: nor his feet fitted to the ground beyond this
// the coat a little warmer than it was made: the Painted look has no dark brown ink by day, and turned its shaded parts mossy
const LOOK = { fur: { roughness: 0.88, color: new THREE.Color().setRGB(1.2, 0.95, 0.82) }, skin: { roughness: 0.62 }, eyes: { roughness: 0.12 } };
const GAITS = ['walk', 'lope', 'run'];
const ACTS = Object.keys(ACT);          // the clip for each thing he does, by its number
const ROCK = 0.17;                      // m: half the size of a thrown rock
const LIES = 150, ROCKS = 6;            // s one lies there before it may go, once nobody is near; and no more than this many
const UP = new THREE.Vector3(0, 1, 0);
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);

export class BigfootView {
  /** boulders(): the island's own, to throw small ones like them. compile(root): get its shaders ready, without holding anything up. */
  constructor(scene, bigfoot, island, shadowed, { boulders, compile }) {
    Object.assign(this, { scene, bigfoot, island, shadowed, boulders, compile });
    this.state = 'away';                // 'away' | 'coming' | 'warming' | 'ready'
    this.doing = 0; this.since = 0; this.busy = 0; this.mix = {};
    this.rocks = []; this.thump = 0;
    bigfoot.onKnock = (e) => { floraUniforms.uShake.value.set(e.x, e.z, 1); };
    bigfoot.onRock = (e) => this.fling(e);
    this.phase = 0; this.idle = 0; this.speed = 0; this.last = null; this.far = 1e9;
    this.v = Array.from({ length: 6 }, () => new THREE.Vector3());
    this.q = Array.from({ length: 4 }, () => new THREE.Quaternion());
  }

  /** Fetch him, the first time he's wanted. */
  async load() {
    this.state = 'coming';
    const [info, gltf] = await Promise.all([fetch('assets/models/bigfoot.json').then((r) => r.json()), new GLTFLoader().loadAsync('assets/models/bigfoot.glb')]);
    this.root = new THREE.Group(); this.root.visible = false;
    this.root.add(gltf.scene);
    this.meshes = [];
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      const m = new THREE.MeshStandardMaterial({ vertexColors: true, ...LOOK[o.material.name] });
      carried(m, o); this.shadowed(m);
      o.material = m; o.castShadow = o.receiveShadow = true;
      o.frustumCulled = false;                              // its box is of him standing with his arms out
      this.meshes.push(o);
    });
    this.mixer = new THREE.AnimationMixer(gltf.scene);
    this.clips = Object.fromEntries(gltf.animations.map((c) => {
      const a = this.mixer.clipAction(c);
      a.play(); a.setEffectiveWeight(c.name === 'idle' ? 1 : 0);
      return [c.name, { a, long: c.duration, speed: info.clips[c.name].speed }];
    }));
    const bone = (n) => gltf.scene.getObjectByName(n);
    this.legs = ['R', 'L'].map((s) => ({ thigh: bone('thigh' + s), shin: bone('shin' + s), foot: bone('foot' + s) }));
    this.bent = this.legs.flatMap((g) => [g.thigh, g.shin, g.foot]).map((b) => ({ b, was: b.quaternion.clone() }));
    this.root.visible = true;
    await this.compile(this.root);
    this.root.visible = false;
    this.scene.add(this.root);
    this.state = 'warming'; this.warm = this.meshes.length + 6;
  }

  get ready() { return this.state === 'ready'; }

  /** The mix of clips for a speed, m/s. */
  stride(speed, dt) {
    const C = this.clips, w = { idle: 0, walk: 0, lope: 0, run: 0 };
    let k = clamp(speed / 0.8, 0, 1), long;                 // m covered by one whole stride
    k *= k * (3 - 2 * k);
    const [a, b] = speed < C.lope.speed ? GAITS : GAITS.slice(1), f = clamp((speed - C[a].speed) / (C[b].speed - C[a].speed), 0, 1);
    w[a] = (1 - f) * k; w[b] += f * k; w.idle = 1 - k;
    const own = Object.values(this.mix).reduce((s, v) => s + v, 0), rest = Math.max(1 - own, 0);         // what he's at, over that
    for (const n in w) w[n] *= rest;
    for (const n in this.mix) w[n] = this.mix[n] / Math.max(own, 1);
    long = (1 - f) * C[a].speed * C[a].long + f * C[b].speed * C[b].long;
    this.phase = (this.phase + (speed * dt) / (long * Math.max(k, 0.35))) % 1;
    this.idle = (this.idle + dt / C.idle.long) % 1;
    for (const [n, c] of Object.entries(C)) {
      c.a.setEffectiveWeight(w[n] ?? 0);
      if (n in this.mix) { if (n === ACTS[this.doing]) c.a.time = n === 'throw' ? Math.min(this.since, c.long - 0.01) : this.since % c.long; }       // one he has left off stays where it was as it fades
      else c.a.time = (n === 'idle' ? this.idle : this.phase) * c.long;
    }
    for (const j of this.bent) j.b.quaternion.copy(j.was);  // as the clips left them, or the mixer won't know they've been moved
    this.mixer.update(0);
    for (const j of this.bent) j.was.copy(j.b.quaternion);
  }

  /** Turn a bone by q, given in the world's directions. */
  turn(bone, q) {
    const p = bone.parent.getWorldQuaternion(this.q[2]);
    bone.quaternion.premultiply(p).premultiply(q).premultiply(p.invert());
    bone.updateMatrixWorld();
  }

  /** Lift each foot, or let him down, by how the ground there differs from the ground under his middle. */
  plant(y) {
    const [H, K, A, n, a, b] = this.v, at = (o, v) => v.setFromMatrixPosition(o.matrixWorld), ground = (x, z) => floor(this.island, x, z);
    const rise = this.legs.map((g) => { at(g.foot, A); return clamp(ground(A.x, A.z) - y, -0.5, 0.5); }), low = Math.min(...rise, 0);
    this.root.position.y = y + low;
    this.root.updateMatrixWorld();
    this.legs.forEach((g, i) => {
      at(g.thigh, H); at(g.shin, K); at(g.foot, A);
      const flat = g.foot.getWorldQuaternion(this.q[3]).clone(), e = 0.2;
      const gx = clamp((ground(A.x + e, A.z) - ground(A.x - e, A.z)) / (2 * e), -0.7, 0.7), gz = clamp((ground(A.x, A.z + e) - ground(A.x, A.z - e)) / (2 * e), -0.7, 0.7);
      const l1 = H.distanceTo(K), l2 = K.distanceTo(A), was = H.distanceTo(A);
      a.subVectors(K, H); b.subVectors(A, K); n.crossVectors(a, b);
      if (n.lengthSq() < 1e-8) return;
      n.normalize();
      A.y += rise[i] - low;                                 // where the ankle should be
      const want = clamp(A.distanceTo(H), Math.abs(l1 - l2) + 0.05, (l1 + l2) * 0.999);
      const knee = (d) => Math.acos(clamp((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2), -1, 1));
      this.turn(g.shin, this.q[0].setFromAxisAngle(n, knee(was) - knee(want)));
      at(g.foot, b).sub(H).normalize(); a.subVectors(A, H).normalize();
      this.turn(g.thigh, this.q[0].setFromUnitVectors(b, a));
      // the foot keeps the turn its clip gave it, and leans with the slope
      const tilt = this.q[0].setFromUnitVectors(UP, a.set(-gx, 1, -gz).normalize());
      g.foot.quaternion.copy(g.foot.parent.getWorldQuaternion(this.q[2]).invert()).multiply(tilt).multiply(flat);
      g.foot.updateMatrixWorld();
    });
  }

  /** What he's doing, eased into and out of. */
  act(act, dt) {
    if (act !== this.doing) { this.doing = act; this.since = 0; } else this.since += dt;
    for (let k = 1; k < ACTS.length; k++) {
      const n = ACTS[k], v = this.mix[n] ?? 0, to = k === act ? 1 : 0;
      this.mix[n] = v + clamp(to - v, -dt * 4, dt * 4);
    }
  }

  // ------------------------------------------------------------ rocks
  fling({ a, b, s, look }) {
    const all = this.boulders();
    if (!all) return;
    const from = all[look % all.length].geometry, old = this.rocks.length >= ROCKS ? this.rocks.shift() : null;
    if (old) this.drop(old);
    const m = new THREE.MeshStandardMaterial({ color: 0x77736b, roughness: 0.9 }), mesh = new THREE.Mesh(from, m);
    carried(m, mesh); this.shadowed(m);
    mesh.castShadow = mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
    if (!from.boundingSphere) from.computeBoundingSphere();
    mesh.scale.setScalar(ROCK / from.boundingSphere.radius);
    this.scene.add(mesh);
    const d = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
    this.rocks.push({ mesh, a, b, s, t: 0, dx: (b[0] - a[0]) / d, dz: (b[2] - a[2]) / d, spin: 9 + 4 * look, down: false });
  }

  drop(r) { this.scene.remove(r.mesh); r.mesh.material.dispose(); }

  /** Where one is, t s after it left his hand: through the air, one hop, a short roll. */
  flight(r, t, out) {
    const { a, b, s } = r, HOP = 0.36, ROLL = 0.7;
    if (t < s) { const k = t / s; return out.set(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k + 4.9 * t * (s - t), a[2] + (b[2] - a[2]) * k); }
    const u = t - s, k = Math.min(u / HOP, 1), w = clamp((u - HOP) / ROLL, 0, 1), far = 0.6 * k + 0.35 * (1 - (1 - w) * (1 - w));
    const x = b[0] + r.dx * far, z = b[2] + r.dz * far;
    return out.set(x, this.island.height(x, z) + ROCK * 0.6 + 4.9 * HOP * HOP * k * (1 - k), z);
  }

  updateRocks(camera, dt) {
    this.thump *= Math.exp(-dt * 7);
    for (const r of [...this.rocks]) {
      const still = r.s + 1.1;
      if (r.t > still) {                // lying there
        if ((r.t += dt) > LIES && r.mesh.position.distanceTo(camera.position) > 60) { this.drop(r); this.rocks.splice(this.rocks.indexOf(r), 1); }
        (r.mesh.userData.was ??= new THREE.Matrix4()).copy(r.mesh.matrixWorld);
        continue;
      }
      const first = !r.t;
      (r.mesh.userData.was ??= new THREE.Matrix4()).copy(r.mesh.matrixWorld);
      r.t += dt;
      this.flight(r, r.t, r.mesh.position);
      const turned = r.spin * (Math.min(r.t, r.s) + clamp(r.t - r.s, 0, 1) * 0.45);
      r.mesh.quaternion.setFromAxisAngle(this.v[0].set(r.dz, 0, -r.dx), turned);
      r.mesh.updateMatrix(); r.mesh.updateMatrixWorld(true);
      if (first) r.mesh.userData.was.copy(r.mesh.matrixWorld);
      if (!r.down && r.t >= r.s) { r.down = true; this.thump = Math.max(this.thump, 1 - r.mesh.position.distanceTo(camera.position) / 14); }        // felt underfoot, close by
    }
  }

  /** Every frame. at: where he is and what he's doing (Bigfoot.where), or null. */
  update(camera, dt, at) {
    const shake = floraUniforms.uShake.value;
    if (shake.z > 0) shake.z = shake.z < 0.01 ? 0 : shake.z * Math.exp(-dt * 1.9);
    if (this.rocks.length || this.thump > 0.001) this.updateRocks(camera, dt);
    const stands = at && at.act !== ACT.lifted;             // nobody walks into him while he's up in the air
    this.bigfoot.body.x = stands ? at.x : 1e9; this.bigfoot.body.z = stands ? at.z : 1e9;
    if (this.state !== 'ready') {
      if (this.state === 'away' && (at || this.bigfoot.stirring)) this.load().catch((e) => { console.error(e); this.state = 'failed'; });
      if (this.state !== 'warming') return;
      this.root.visible = this.warm > 0;
      this.meshes.forEach((m, k) => { m.visible = this.warm <= this.meshes.length + 5 - k; m.castShadow = this.warm <= 5; });       // one thing a frame, and his shadow last
      this.root.position.set(camera.position.x, camera.position.y - 400, camera.position.z);
      this.root.updateMatrixWorld();
      if (this.warm-- > 0) return;
      this.state = 'ready';
    }
    this.far = at ? Math.hypot(at.x - camera.position.x, at.z - camera.position.z) : 1e9;
    const seen = this.root.visible;
    this.root.visible = this.far < FAR;
    if (!this.root.visible) { this.last = null; return; }
    for (const m of this.meshes) (m.userData.was ??= new THREE.Matrix4()).copy(m.matrixWorld);
    const moved = this.last ? Math.hypot(at.x - this.last.x, at.z - this.last.z) : 0, jumped = !seen || !this.last || moved > 4;
    if (jumped) this.speed = 0;
    else if (dt > 0) {
      const spun = Math.abs(Math.atan2(Math.sin(at.yaw - this.last.yaw), Math.cos(at.yaw - this.last.yaw))) / dt;
      const speed = Math.max(moved / dt, Math.min(spun * 0.35, 0.7));          // turning on the spot, he shuffles round
      this.speed += (Math.min(speed, 12) - this.speed) * (1 - Math.exp(-dt * 9));
    }
    if (jumped) this.mix = Object.fromEntries(ACTS.slice(1).map((n, k) => [n, k + 1 === at.act ? 1 : 0]));
    this.act(at.act ?? 0, dt);
    this.last = { x: at.x, z: at.z, yaw: at.yaw };
    this.stride(this.speed < 0.03 ? 0 : this.speed, dt);
    this.root.position.set(at.x, at.y, at.z);
    this.root.rotation.y = at.yaw;
    this.root.updateMatrixWorld();
    if (this.far < FEET && at.act !== ACT.lifted) this.plant(at.y);
    if (jumped) for (const m of this.meshes) m.userData.was.copy(m.matrixWorld);
  }

  /** For the shadows a fire throws. */
  casters() { return this.root?.visible && this.far < 60 ? [this.root] : []; }
}
