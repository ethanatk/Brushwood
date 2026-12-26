// The deer as seen: the animals made in Blender (blender/deer.py), going about as game/deer.js has them do.
//
// The host only says where each one is, which way it faces and what it's at. From that, here: how fast it's going picks the
// gait (walk, trot, bound, gallop), played so that a stride covers the ground it should; it lies down and gets up in its own
// time; its head follows whoever has caught its eye; and it leans with the slope. Nearby it has its winter coat, a mesh of
// short hair over the hide; further off, one of few triangles stands in for all of it.
//
// They're fetched in the background as the island loads, and each part is drawn once underground, so no hitch gives them away.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { ACT, SIZE } from '../game/deer.js';
import { lens } from './lens.js';
import { carried } from './motion.js';

const FAR = 280, COAT = 30;             // m: not drawn beyond the one, nor with its hair beyond the other
const ROUGH = { hide: 0.92, coat: 0.92, horn: 0.38, eyes: 0.1, antler: 0.62 };
const LIES = 2.6, RISES = 1.35;         // s to lie down, and to get up
const TURNS = 1.75;                     // rad: how far round one can look
const LOOKS = 45;                       // m: lying down, it looks at anyone within this
const NECK = [['neck1', 0.18], ['neck2', 0.20], ['neck3', 0.26], ['head', 0.36]];      // how a look round is shared out along it
const STAYS = ['stand', 'graze', 'stamp', 'rest'], GOES = ['walk', 'trot', 'bound', 'gallop'];
const SHINES = 110;                     // m: their eyes in a beam are seen from this far (eyeShine.js)
const UP = new THREE.Vector3(0, 1, 0);
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const turnTo = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class DeerView {
  /** ground(x, z): as drawn. people(): [{ x, z }], everyone as drawn, for them to look at. lamps(): headlights and flashlights shining (fireLight.js).
   *  compile(root): get its shaders ready, without holding anything up. */
  constructor(scene, ground, shadowed, { people, lamps, compile }) {
    Object.assign(this, { scene, ground, shadowed, people, lamps, compile });
    this.ready = false;
    this.sparks = [];                   // eyes shining this frame: [{ x, y, z, bright }]
    this.rigs = new Map();              // id → the figure drawn for it
    this.spare = { doe: [], buck: [] };
    this.q = new THREE.Quaternion(); this.p = new THREE.Quaternion(); this.v = new THREE.Vector3(); this.w = new THREE.Vector3(); this.w2 = new THREE.Vector3();
  }

  async load() {
    const [info, gltf] = await Promise.all([fetch('assets/models/deer.json').then((r) => r.json()), new GLTFLoader().loadAsync('assets/models/deer.glb')]);
    this.info = info; this.model = gltf.scene;
    for (const a of gltf.animations) a.tracks = a.tracks.filter((t) => !t.name.endsWith('.scale'));       // so a young one's head can be grown
    this.anims = gltf.animations;
    this.warming = [this.build('doe'), this.build('buck')];
    for (const r of this.warming) { r.root.visible = true; for (const m of r.meshes) m.visible = true; await this.compile(r.root); r.root.visible = false; }
    this.steps = this.warming.flatMap((r) => r.meshes.map((m) => [r, m]));
  }

  /** A figure of one sex, to be used for one animal after another. */
  build(sex) {
    const root = clone(this.model), r = { sex, root, meshes: [], near: [], coat: [], afar: [], horns: [], eyes: null, bones: {} };
    for (const n of ['doe', 'doeCoat', 'doeFar', 'buck', 'buckCoat', 'buckFar', 'antlers']) {
      const o = root.getObjectByName(n);
      if (!o) throw new Error(`deer.glb has no ${n}`);
      if (!(n.startsWith(sex) || (n === 'antlers' && sex === 'buck'))) { o.removeFromParent(); continue; }
      const kin = n === 'antlers' ? r.horns : n.endsWith('Coat') ? r.coat : n.endsWith('Far') ? r.afar : r.near;
      o.traverse((m) => {
        if (!m.isMesh) return;
        const name = m.material.name, mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: ROUGH[name] });
        carried(mat, m, { coat: true }); this.shadowed(mat);
        m.material = mat; m.receiveShadow = true; m.castShadow = name !== 'coat' && name !== 'eyes'; m.userData.eyes = name === 'eyes';
        m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.75, 0), 1.25);         // (or it would be worked out from every point, and only for one pose)
        kin.push(m); r.meshes.push(m);
      });
    }
    for (const m of r.meshes) if (m !== r.meshes[0] && m.isSkinnedMesh) m.bind(r.meshes[0].skeleton, m.bindMatrix);      // one skeleton between them
    root.traverse((o) => { if (o.isBone) r.bones[o.name] = o; });
    r.eyes = this.eyesOf(r);
    root.rotation.order = 'YXZ'; root.visible = false;
    r.mixer = new THREE.AnimationMixer(root);
    r.clips = Object.fromEntries(this.anims.map((c) => {
      const a = r.mixer.clipAction(c);
      a.play(); a.setEffectiveWeight(0);
      return [c.name, { a, long: c.duration, speed: this.info.clips[c.name].speed, w: 0 }];
    }));
    this.scene.add(root);
    return r;
  }

  /** Where its two eyes are, and which way each looks, as its head has it. */
  eyesOf(r) {
    const m = r.near.find((o) => o.userData.eyes), P = m.geometry.attributes.position, head = m.skeleton.boneInverses[m.skeleton.bones.indexOf(r.bones.head)], out = [];
    for (const side of [-1, 1]) {
      const at = new THREE.Vector3(), p = new THREE.Vector3();
      let n = 0;
      for (let k = 0; k < P.count; k++) if (Math.sign(P.getX(k)) === side) { at.add(p.fromBufferAttribute(P, k)); n++; }
      at.divideScalar(n).applyMatrix4(m.bindMatrix).applyMatrix4(head);
      out.push([at, new THREE.Vector3(side * 0.8, 0.05, -0.6).transformDirection(m.bindMatrix).transformDirection(head)]);     // in the model it faces -z; they look out to the side, and somewhat ahead
    }
    return out;
  }

  /** Draw every part once, far underground, a mesh a frame. */
  warm(camera) {
    const at = this.steps.shift();
    for (const r of this.warming) { r.root.visible = !!at && at[0] === r; for (const m of r.meshes) { m.visible = !!at && at[1] === m; m.frustumCulled = false; } }
    if (at) { at[0].root.position.set(camera.position.x, camera.position.y - 400, camera.position.z); at[0].root.updateMatrixWorld(); return; }
    for (const r of this.warming) { for (const m of r.meshes) m.frustumCulled = true; this.spare[r.sex].push(r); }
    this.warming = null; this.ready = true;
  }

  /** all: those about, as Deer.where() gives them. */
  update(camera, dt, all) {
    if (!this.ready) { if (this.steps) this.warm(camera); return; }
    const c = camera.position, here = new Set(), who = this.people(), lamps = this.lamps();
    camera.getWorldDirection(this.w); this.sparks = [];
    const fx = this.w.x, fz = this.w.z;
    for (const d of all) {
      const far = Math.hypot(d.x - c.x, d.z - c.z);
      const near = far / (lens.takes(d.x - c.x, d.z - c.z, 2, 0.1) ? lens.zoom : 1);         // how near it looks: through binoculars (lens.js), nearer than it is
      if (near > FAR) continue;
      here.add(d.id);
      let r = this.rigs.get(d.id);
      if (!r) this.rigs.set(d.id, (r = this.take(d)));
      this.pose(r, d, near, dt, who, far < 12 || (d.x - c.x) * fx + (d.z - c.z) * fz > -6);
      if (lamps.length && far < SHINES) this.shine(r, c, lamps);
    }
    for (const [id, r] of this.rigs) if (!here.has(id)) { r.root.visible = false; this.spare[r.sex].push(r); this.rigs.delete(id); }
  }

  /** A figure for one that has just come into sight. */
  take(d) {
    const sex = d.kind === 'buck' || d.kind === 'antlers' ? 'buck' : 'doe', r = this.spare[sex].pop() ?? this.build(sex), late = [...d.id].reduce((s, ch) => (s * 31 + ch.charCodeAt(0)) % 997, 7) / 997;
    r.size = SIZE[d.kind]; r.root.scale.setScalar(r.size);
    r.bones.head.scale.setScalar(d.kind === 'young' ? this.info.youngHead : 1);
    for (const m of r.horns) m.visible = d.kind === 'antlers';
    Object.assign(r, { kind: d.kind, last: null, speed: 0, phase: late, down: d.act === ACT.rest ? 1 : 0, look: 0, gait: 'walk', act: d.act, since: 0, y: null, lean: 0, roll: 0, going: 0, late });
    for (const n in r.clips) { r.clips[n].w = 0; r.clips[n].t = late * r.clips[n].long; }
    r.root.visible = true;
    return r;
  }

  pose(r, d, far, dt, who, seen) {
    for (const m of r.meshes) (m.userData.was ??= new THREE.Matrix4()).copy(m.matrixWorld);
    const moved = r.last ? Math.hypot(d.x - r.last.x, d.z - r.last.z) : 0, fresh = !r.last || moved > 4;
    if (!fresh && dt > 0) {
      const spun = Math.abs(turnTo(d.yaw - r.last.yaw)) / dt, speed = Math.max(moved / dt, Math.min(spun * 0.32, 0.55));        // turning on the spot, it steps round
      r.speed += (Math.min(speed, 13) - r.speed) * (1 - Math.exp(-dt * 10));
    }
    if (d.act !== r.act) { r.act = d.act; r.since = 0; } else r.since += dt;
    r.last = { x: d.x, z: d.z, yaw: d.yaw }; r.far = far;
    const near = far < COAT;
    for (const m of r.near) m.visible = near;
    for (const m of r.coat) m.visible = near;
    for (const m of r.afar) m.visible = !near;

    this.move(r, dt, fresh);
    if (seen || fresh) {
      for (const n in r.clips) { const k = r.clips[n]; k.a.setEffectiveWeight(k.w); if (k.w > 0) k.a.time = k.t; }
      r.mixer.update(0);
      this.stand(r, d, dt, fresh);
      this.gaze(r, d, dt, who);
      r.root.updateMatrixWorld();
    } else this.stand(r, d, dt, true);
    if (fresh) for (const m of r.meshes) m.userData.was.copy(m.matrixWorld);
  }

  /** Which clips, how much of each, and where in them. */
  move(r, dt, fresh) {
    const C = r.clips, s = r.speed / r.size, rests = r.act === ACT.rest, to = {};
    r.down = clamp(r.down + (rests ? dt / LIES : -dt / RISES), 0, 1);
    if (r.act === ACT.bound && s > 1.6) r.gait = 'bound';
    else if (s > (r.gait === 'gallop' ? 5.4 : 6.2)) r.gait = 'gallop';
    else if (s > (r.gait === 'walk' ? 2.0 : 1.7)) r.gait = 'trot';
    else r.gait = 'walk';
    const g = C[r.gait], going = clamp((s - 0.06) / 0.35, 0, 1);
    r.phase = (r.phase + (s * dt) / (g.speed * g.long)) % 1;
    r.going = going;
    if (r.down > 0 && r.down < 1) to.lie = 1;
    else if (r.down >= 1) to.rest = 1;
    else {
      to[r.gait] = going;
      const n = r.act === ACT.graze ? 'graze' : r.act === ACT.stamp ? 'stamp' : 'stand';
      to[n] = 1 - going;
    }
    const k = fresh ? 1 : 1 - Math.exp(-dt * (r.gait === 'walk' ? (r.down > 0 ? 14 : 5) : 11));
    let sum = 0;
    for (const n in C) { C[n].w += ((to[n] ?? 0) - C[n].w) * k; if (C[n].w < 0.004) C[n].w = 0; sum += C[n].w; }
    for (const n in C) C[n].w /= sum || 1;
    // where in each
    C.lie.t = r.down * (C.lie.long - 0.001);
    for (const n of GOES) C[n].t = r.phase * C[n].long;
    for (const n of STAYS) {
      if (n === 'stamp') C.stamp.t = r.act === ACT.stamp ? Math.min(r.since, C.stamp.long - 0.01) : C.stamp.t;
      else if (n === 'stand' && r.act === ACT.watch) C.stand.t += (0 - C.stand.t) * (C.stand.t < 1 ? 1 - Math.exp(-dt * 6) : 0) + (C.stand.t >= 1 ? dt * 3 : 0);       // staring, quite still
      else if (n === 'rest' && to.lie) C.rest.t = 0;
      else C[n].t += dt;
      if (n !== 'stamp') C[n].t %= C[n].long;
    }
  }

  /** On the ground, and leaning with it. */
  stand(r, d, dt, at) {
    const e = 0.33 * r.size, sx = -Math.sin(d.yaw) * e, sz = -Math.cos(d.yaw) * e, G = this.ground;
    const ahead = G(d.x + sx, d.z + sz), behind = G(d.x - sx, d.z - sz), right = G(d.x - sz * 0.7, d.z + sx * 0.7), left = G(d.x + sz * 0.7, d.z - sx * 0.7);
    const y = (ahead + behind) / 2, lean = clamp(Math.atan2(ahead - behind, 2 * e), -0.7, 0.7), roll = clamp(Math.atan2(right - left, 1.4 * e), -0.35, 0.35), k = at || r.y === null ? 1 : 1 - Math.exp(-dt * 14);
    r.y = r.y === null || at ? y : r.y + (y - r.y) * Math.max(k, 0.3); r.lean += (lean - r.lean) * k; r.roll += (roll - r.roll) * k;
    r.root.position.set(d.x, r.y, d.z);
    r.root.rotation.set(r.lean, d.yaw, r.roll);
  }

  /** Its head turned to whoever it's watching. */
  gaze(r, d, dt, who) {
    let want = 0;
    if (r.act === ACT.watch || r.act === ACT.stamp || r.act === ACT.rest) {
      let n = null, m = r.act === ACT.rest ? LOOKS : 160;
      for (const p of who) { const e = Math.hypot(p.x - d.x, p.z - d.z); if (e < m) { m = e; n = p; } }
      if (n) { const off = turnTo(Math.atan2(d.x - n.x, d.z - n.z) - d.yaw); want = Math.abs(off) > 2.9 ? 0 : clamp(off, -TURNS, TURNS); }
    }
    r.look += (want - r.look) * (1 - Math.exp(-dt * 5.5));
    const much = r.look * (1 - r.clips.graze.w) * (1 - 0.8 * r.clips.lie.w);
    if (Math.abs(much) < 0.01) return;
    r.root.updateMatrixWorld();
    for (const [n, k] of NECK) {
      const b = r.bones[n], p = b.parent.getWorldQuaternion(this.p);
      this.q.setFromAxisAngle(UP, much * k);
      b.quaternion.premultiply(p).premultiply(this.q).premultiply(p.invert());
      b.updateMatrixWorld();
    }
  }

  /** Eyes that throw a beam back the way it came: seen from beside whatever is shining. */
  shine(r, eye, lamps) {
    if (r.act === ACT.graze && r.going < 0.5) return;                // head down
    const head = r.bones.head;
    for (const [at, out] of r.eyes) {
      const h = head.localToWorld(this.v.copy(at)), look = this.w2.copy(out).transformDirection(head.matrixWorld);
      const ex = eye.x - h.x, ey = eye.y - h.y, ez = eye.z - h.z, el = Math.hypot(ex, ey, ez), facing = (look.x * ex + look.y * ey + look.z * ez) / el;
      if (facing < 0.1) continue;
      let much = 0;
      for (const l of lamps) {
        const lx = l.at.x - h.x, ly = l.at.y - h.y, lz = l.at.z - h.z, ll = Math.hypot(lx, ly, lz), on = -(lx * l.dir.x + ly * l.dir.y + lz * l.dir.z) / ll, back = (lx * ex + ly * ey + lz * ez) / (ll * el);
        if (on > 0.9 && back > 0.97) much += (l.power * clamp((on - 0.9) / 0.07, 0, 1) * clamp((back - 0.97) / 0.025, 0, 1)) / (6 + 0.05 * ll * ll);
      }
      const bright = (1 - Math.exp(-0.9 * much)) * clamp((facing - 0.1) / 0.25, 0, 1) * clamp((SHINES - el) / 30, 0, 1);
      if (bright > 0.02) this.sparks.push({ x: h.x, y: h.y, z: h.z, bright });
    }
  }

  /** For the shadows a fire throws. */
  casters() { return this.ready ? [...this.rigs.values()].filter((r) => r.root.visible && r.far < 60).map((r) => r.root) : []; }
}
