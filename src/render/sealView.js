// The harbor seals as seen: the animals made in Blender (blender/seal.py), going about as game/seals.js has them do.
//
// The host only says where each one is, which way it faces and what it's at. From that, here: one movement runs over into the next; on the
// beach it lies as the ground slopes, and humps along so that a heave covers the ground it should; in the sea it rides the waves the less the
// deeper it is, and points the way it's swimming, up or down; its head follows whoever has caught its eye; and it's dark and sleek while it's
// wet, and pale again once it has lain in the air a while. What of it is under water is only dimly seen (motion.js `sea`).
//
// Nearby it's all there; further off, one of few triangles stands in. They're fetched in the background as the island loads, and each
// part is drawn once underground, so no hitch gives them away.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { ACT, ACTS, COATS, DIVE, SIZE, diving } from '../game/seals.js';
import { bentOf, remix } from './bent.js';
import { SHINES, shining } from './eyeShine.js';
import { lens } from './lens.js';
import { carried } from './motion.js';
import { ring } from './ripples.js';

const FAR = 320, NEAR = 24;             // m: not drawn beyond the one, nor with all its triangles beyond the other
const ROUGH = { hide: [0.85, 0.36], horn: [0.4, 0.3], eyes: [0.05, 0.05], whiskers: [0.5, 0.5] };      // dry, and wet
const WET = 0.60;                       // how dark its coat is when it's wet, of how it is dry
const DRIES = 260;                      // s ashore until it's dry
const LAND = new Set([ACT.sleep, ACT.banana, ACT.loll, ACT.watch, ACT.hump, ACT.slide]);
const EASE = { sleep: 1.5, banana: 1.5, loll: 1.3, watch: 4, hump: 5, slide: 6, bob: 3, dive: 9, swim: 5 };       // 1/s: how fast each movement takes over from the last
const TURNS = { bob: 1.2, watch: 1.35, banana: 0.6, sleep: 0 };      // rad: how far round it can look
const LOOKS = 110;                      // m: ... at whoever is within this
const NECK = [['chest', 0.10], ['neck1', 0.2], ['neck2', 0.2], ['neck3', 0.2], ['head', 0.3]];      // how a look round is shared out along it
const UP = new THREE.Vector3(0, 1, 0);
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const turnTo = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** What the rest goes by, so that another of their kind can go by its own (seaLionView.js). */
export const SEAL_SEEN = { FAR, NEAR, LAND, TURNS, LOOKS, NECK, ACTS, SIZE, sleep: ACT.sleep };

export class SealView {
  /** ground(x, z): as drawn. water(x, z): how high the sea stands there now, over its usual level. people(): [{ x, y, z }], everyone as drawn.
   *  splash(x, y, z, hard, fx, fz): something hits the water. lamps(): lights shining (fireLight.js). compile(root): get its shaders ready. */
  constructor(scene, ground, shadowed, { people, lamps, water, splash, compile }, K = SEAL_SEEN) {
    Object.assign(this, { scene, ground, shadowed, people, lamps, water, splash, compile, K });
    this.ready = false;
    this.sparks = [];                   // eyes shining this frame: [{ x, y, z, bright }]
    this.rigs = new Map();              // id → the figure drawn for it
    this.spare = [];
    this.onSplash = () => {};           // (x, y, z, hard: 0..1)
    this.onBreath = () => {};           // (x, y, z, size): one is up, and breathes
    this.q = new THREE.Quaternion(); this.p = new THREE.Quaternion(); this.w = new THREE.Vector3();
  }

  async load() {
    const pic = async (c) => {
      const t = await new THREE.TextureLoader().loadAsync(`assets/models/seal_${c}.jpg`);
      t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8;
      return t;
    };
    const [info, gltf, ...coats] = await Promise.all([fetch('assets/models/seal.json').then((r) => r.json()), new GLTFLoader().loadAsync('assets/models/seal.glb'), ...COATS.map(pic)]);
    this.info = info; this.model = gltf.scene; this.coats = Object.fromEntries(COATS.map((c, k) => [c, coats[k]]));
    for (const a of gltf.animations) {
      a.tracks = a.tracks.filter((t) => !t.name.endsWith('.scale'));                        // so a young one's head can be grown
      if (a.name !== 'dive') continue;                                                      // that goes ahead and down by itself: left to the host
      const t = a.tracks.find((k) => k.name === 'pelvis.position');
      if (!t) throw new Error('seal.glb: the dive doesn’t move its trunk');
      for (let i = 0; i < t.times.length; i++) { const k = diving(t.times[i]); t.values[i * 3 + 1] -= DIVE.on * k; t.values[i * 3 + 2] += DIVE.under * k; }     // (in the bones' own axes: y ahead, z up)
    }
    this.anims = gltf.animations;
    this.warming = COATS.map((c) => { const r = this.build(); this.dress(r, c); return r; });
    for (const r of this.warming) { r.root.visible = true; for (const m of r.meshes) m.visible = true; await this.compile(r.root); r.root.visible = false; }
    this.steps = this.warming.flatMap((r) => r.meshes.map((m) => [r, m]));
  }

  /** A figure, to be used for one seal after another. */
  build() {
    const root = clone(this.model), r = { root, meshes: [], near: [], afar: [], hides: [], eyes: null, bones: {}, sea: { value: -1000 } };
    for (const n of ['seal', 'sealFar']) {
      const o = root.getObjectByName(n);
      if (!o) throw new Error(`seal.glb has no ${n}`);
      o.traverse((m) => {
        if (!m.isMesh) return;
        const name = m.material.name, mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: ROUGH[name][0], side: m.material.side });
        if (name === 'hide') { mat.map = this.coats.silver; r.hides.push(mat); }
        carried(mat, m, { coat: 'seal', sea: r.sea }); this.shadowed(mat);
        m.material = mat; m.receiveShadow = true; m.castShadow = name === 'hide' || name === 'horn'; m.userData.part = name;
        m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 2);
        (n === 'seal' ? r.near : r.afar).push(m); r.meshes.push(m);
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
      return [c.name, { a, long: c.duration, speed: this.info.clips[c.name].speed, t: 0, w: 0 }];
    }));
    r.bent = bentOf(NECK.map(([n]) => r.bones[n]));
    this.scene.add(root);
    return r;
  }
  dress(r, coat) { for (const m of r.hides) m.map = this.coats[coat]; }

  /** Where its two eyes are, and which way each looks, as its head has it. */
  eyesOf(r) {
    const m = r.near.find((o) => o.userData.part === 'eyes'), P = m.geometry.attributes.position, head = m.skeleton.boneInverses[m.skeleton.bones.indexOf(r.bones.head)], out = [];
    for (const side of [-1, 1]) {
      const at = new THREE.Vector3(), p = new THREE.Vector3();
      let n = 0;
      for (let k = 0; k < P.count; k++) if (Math.sign(P.getX(k)) === side) { at.add(p.fromBufferAttribute(P, k)); n++; }
      at.divideScalar(n).applyMatrix4(m.bindMatrix).applyMatrix4(head);
      out.push([at, new THREE.Vector3(side * 0.6, 0.25, -0.75).transformDirection(m.bindMatrix).transformDirection(head)]);
    }
    return out;
  }

  /** Draw every part once, far underground, a mesh a frame. */
  warm(camera) {
    const at = this.steps.shift();
    for (const r of this.warming) { r.root.visible = !!at && at[0] === r; for (const m of r.meshes) { m.visible = !!at && at[1] === m; m.frustumCulled = false; } }
    if (at) { at[0].root.position.set(camera.position.x, camera.position.y - 400, camera.position.z); at[0].root.updateMatrixWorld(); return; }
    for (const r of this.warming) { for (const m of r.meshes) m.frustumCulled = true; this.spare.push(r); }
    this.warming = null; this.ready = true;
  }

  /** all: those about, as Seals.where() gives them. */
  update(camera, dt, all) {
    if (!this.ready) { if (this.steps) this.warm(camera); return; }
    const c = camera.position, here = new Set(), who = this.people(), lamps = this.lamps();
    camera.getWorldDirection(this.w); this.sparks = [];
    const fx = this.w.x, fz = this.w.z;
    let built = 0;
    for (const d of all) {
      const x = d.x - c.x, z = d.z - c.z, far = Math.hypot(x, z);
      const near = far / (lens.takes(x, z, 2, 0.1) ? lens.zoom : 1);          // how near it looks: through binoculars (lens.js), nearer than it is
      if (near > this.K.FAR) continue;
      let r = this.rigs.get(d.id);
      if (!r && !this.spare.length && built++) continue;                      // (a new figure takes some ms to put together: one a frame)
      here.add(d.id);
      if (!r) this.rigs.set(d.id, (r = this.take(d)));
      this.pose(r, d, near, far, dt, who, far < 12 || x * fx + z * fz > -4);
      if (lamps.length && far < SHINES && !r.sunk && d.act !== this.K.sleep) shining(r.bones.head, r.eyes, c, lamps, this.sparks);
    }
    for (const [id, r] of this.rigs) if (!here.has(id)) { r.root.visible = false; this.spare.push(r); this.rigs.delete(id); }
  }

  /** A figure for one that has just come into sight. */
  take(d) {
    const r = this.spare.pop() ?? this.build(), late = [...d.id].reduce((s, ch) => (s * 31 + ch.charCodeAt(0)) % 997, 7) / 997;
    r.size = this.K.SIZE[d.kind]; r.root.scale.setScalar(r.size); this.dress(r, d.coat);
    r.bones.head.scale.setScalar(d.kind === 'young' ? this.info.youngHead : 1);
    Object.assign(r, { fresh: true, act: d.act, since: 0, last: null, speed: 0, rise: 0, phase: late, look: 0, pitch: 0, roll: 0, y: 0, lift: 0, wet: this.K.LAND.has(d.act) ? 0 : 1, sunk: false, wake: 0, breath: late * 5 });
    for (const n in r.clips) { r.clips[n].w = 0; r.clips[n].t = late * r.clips[n].long; }
    r.root.visible = true;
    return r;
  }

  /** near: m, how far off it looks; far: how far it is. */
  pose(r, d, near, far, dt, who, seen) {
    for (const m of r.meshes) (m.userData.was ??= new THREE.Matrix4()).copy(m.matrixWorld);
    const moved = r.last ? Math.hypot(d.x - r.last.x, d.z - r.last.z) : 0, fresh = r.fresh || moved > 6, was = r.act;
    r.fresh = false; r.far = near;
    if (!fresh && dt > 0) {
      const spun = Math.abs(turnTo(d.yaw - r.last.yaw)) / dt, k = 1 - Math.exp(-dt * 9);
      r.speed += (Math.min(this.K.LAND.has(d.act) ? Math.max(moved / dt, spun * 0.3) : moved / dt, 6) - r.speed) * k;        // turning on the spot, it heaves itself round
      r.rise += (clamp((d.y - r.last.y) / dt, -4, 4) - r.rise) * k;
    }
    r.last = { x: d.x, y: d.y, z: d.z, yaw: d.yaw };
    const before = r.since;
    if (d.act !== was) { r.act = d.act; r.since = 0; if (!fresh) this.turns(r, d, was); } else r.since += dt;
    for (const m of r.near) m.visible = near < this.K.NEAR;
    for (const m of r.afar) m.visible = near >= this.K.NEAR;

    this.move(r, dt, fresh, was);
    this.place(r, d, dt, fresh);
    if (!fresh) this.stir(r, d, dt, before, far);
    this.shade(r, dt);
    if (seen || fresh) {
      for (const n in r.clips) { const k = r.clips[n]; k.a.setEffectiveWeight(k.w); if (k.w > 0) k.a.time = k.t; }
      remix(r.mixer, r.bent);
      this.gaze(r, d, dt, who);
    }
    r.root.updateMatrixWorld();
    if (fresh) for (const m of r.meshes) m.userData.was.copy(m.matrixWorld);
  }

  /** It has gone over from one thing to another. */
  turns(r, d, was) {
    if (was === ACT.dive && d.act === ACT.swim) { r.pitch = -DIVE.down; for (const n in r.clips) r.clips[n].w = n === 'swim' ? 1 : 0; r.clips.swim.t = 0; }       // the one ends just as the other begins
    if (d.act === ACT.bob) r.clips.bob.t = 0;
  }

  /** How much of each movement, and where in it. */
  move(r, dt, fresh) {
    const C = r.clips, on = ACTS[r.act], k = fresh ? 1 : 1 - Math.exp(-dt * EASE[on]);
    let sum = 0;
    for (const n in C) { C[n].w += ((n === on ? 1 : 0) - C[n].w) * k; if (C[n].w < 0.004) C[n].w = 0; sum += C[n].w; }
    const s = r.speed / r.size;
    for (const n in C) {
      const c = C[n]; c.w /= sum || 1;
      if (n === 'dive') c.t = r.act === ACT.dive ? Math.min(r.since, c.long - 0.001) : c.w ? c.t : 0;
      else c.t = (c.t + dt * (n === 'hump' ? clamp(s / c.speed, 0, 2.4) : n === 'swim' ? clamp(0.35 + (0.65 * s) / c.speed, 0.4, 2.1) : n === 'slide' ? 1.4 : 1)) % c.long;
    }
  }

  /** On the ground as it lies there, or in the water as it moves. */
  place(r, d, dt, fresh) {
    const land = LAND.has(d.act), k = fresh ? 1 : 1 - Math.exp(-dt * 7), G = this.ground;
    let y = d.y, pitch = 0, roll = 0;
    if (land) {
      const e = 0.5 * r.size, sx = -Math.sin(d.yaw) * e, sz = -Math.cos(d.yaw) * e, ahead = G(d.x + sx, d.z + sz), behind = G(d.x - sx, d.z - sz), right = G(d.x - sz * 0.5, d.z + sx * 0.5), left = G(d.x + sz * 0.5, d.z - sx * 0.5);
      y = Math.max((ahead + behind) / 2, G(d.x, d.z)); pitch = clamp(Math.atan2(ahead - behind, 2 * e), -0.6, 0.6); roll = clamp(Math.atan2(right - left, e), -0.35, 0.35);
      if (r.act === ACT.slide) y = Math.max(y, Math.min(r.level ?? -9, 0.6) - 0.42 * r.size);          // where the water is deep enough, it floats
    } else if (d.act === ACT.swim) pitch = clamp(Math.atan2(r.rise, Math.max(r.speed, 0.4)), -1, 1.1);
    const level = this.water(d.x, d.z);
    r.level = r.level === undefined || fresh ? level : r.level + (level - r.level) * (1 - Math.exp(-dt * 10));
    const lift = land ? 0 : r.level * Math.exp(Math.min(d.y, 0) * 0.35);          // the deeper, the less it feels of the waves
    r.lift = fresh ? lift : r.lift + (lift - r.lift) * (1 - Math.exp(-dt * 8));
    r.y = fresh || r.act === ACT.dive ? y : r.y + (y - r.y) * (1 - Math.exp(-dt * 14));
    const p = r.act === ACT.swim ? 1 - Math.exp(-dt * 3) : r.act === ACT.dive ? 1 - Math.exp(-dt * 9) : k;
    r.pitch += (pitch - r.pitch) * (fresh ? 1 : p); r.roll += (roll - r.roll) * k;
    r.root.position.set(d.x, r.y + r.lift, d.z);
    r.root.rotation.set(r.pitch, d.yaw, r.roll);
    r.sea.value = r.level;
    r.sunk = d.act === ACT.swim && d.y < -0.7;
  }

  /** What it does to the water: rings, spray, a breath. */
  stir(r, d, dt, before, far) {
    if (far > 130) return;
    const passed = (t) => before < t && r.since >= t, hard = clamp((r.speed - 0.8) / 1.6, 0, 1), fx = -Math.sin(d.yaw), fz = -Math.cos(d.yaw), y = r.level;
    const nose = 0.6 * r.size;
    if (d.act === ACT.dive) {
      if (passed(0.5)) ring(d.x + fx * nose, d.z + fz * nose, 0.6);
      if (passed(0.75)) { this.splash(d.x + fx * nose, y, d.z + fz * nose, 0.16, 0, 0); this.onSplash(d.x, y, d.z, 0.25); }
      if (passed(1.2)) ring(d.x, d.z, 0.8);
    } else if (d.act === ACT.bob) {
      if (passed(0.25)) { ring(d.x, d.z, 0.6); this.onBreath(d.x, y + 0.1, d.z, r.size); }
      if ((r.wake -= dt) < 0) { r.wake = 1.6 + 1.6 * Math.random(); ring(d.x, d.z, 0.16); }
      if ((r.breath -= dt) < 0) { r.breath = 6 + 9 * Math.random(); if (r.since > 4) this.onBreath(d.x, y + 0.1, d.z, 0.5 * r.size); }
    } else if (d.act === ACT.slide || (d.act === ACT.swim && d.y > -0.75)) {
      if (this.ground(d.x, d.z) < y - 0.05 && (r.wake -= dt) < 0) {
        r.wake = d.act === ACT.slide ? 0.16 : 0.45;
        const h = d.act === ACT.slide ? 0.25 + 0.5 * hard : 0.18;
        this.splash(d.x + fx * nose, y, d.z + fz * nose, h, fx * hard, fz * hard);
        if (d.act === ACT.slide && !r.went) { r.went = true; this.onSplash(d.x, y, d.z, 0.45 + 0.55 * hard); }
      }
    } else r.went = false;
  }

  /** Wet or dry. */
  shade(r, dt) {
    r.wet = clamp(r.wet + (LAND.has(r.act) && r.act !== ACT.slide ? -dt / DRIES : dt / 1.5), 0, 1);
    const w = Math.sqrt(r.wet);
    for (const m of r.hides) { m.color.setScalar(1 + (WET - 1) * w); m.roughness = ROUGH.hide[0] + (ROUGH.hide[1] - ROUGH.hide[0]) * w; }
  }

  /** Its head turned to whoever it's watching. */
  gaze(r, d, dt, who) {
    const most = this.K.TURNS[this.K.ACTS[d.act]] ?? 0;
    let want = 0;
    if (most) {
      let n = null, m = this.K.LOOKS;
      for (const p of who) { const e = Math.hypot(p.x - d.x, p.z - d.z); if (e < m) { m = e; n = p; } }
      if (n) { const off = turnTo(Math.atan2(d.x - n.x, d.z - n.z) - d.yaw); want = Math.abs(off) > 2.6 ? 0 : clamp(off, -most, most); }
    }
    r.look += (want - r.look) * (1 - Math.exp(-dt * 3.5));
    if (Math.abs(r.look) < 0.01) return;
    r.root.updateMatrixWorld();
    for (const [n, k] of this.K.NECK) {
      const b = r.bones[n], p = b.parent.getWorldQuaternion(this.p);
      this.q.setFromAxisAngle(UP, r.look * k);
      b.quaternion.premultiply(p).premultiply(this.q).premultiply(p.invert());
      b.updateMatrixWorld();
    }
  }

  /** For the shadows a fire throws. */
  casters() { return this.ready ? [...this.rigs.values()].filter((r) => r.root.visible && r.far < 60 && this.K.LAND.has(r.act)).map((r) => r.root) : []; }
}
