// The eagles as seen: the birds made in Blender (blender/eagle.py), going about as game/eagles.js has them do.
//
// The host says where the middle of each one is, how it's turned, what it's at and for how long. The movements were made in
// Blender; three of them (taking off, striking, landing) carry the bird through the world by themselves, and there that motion
// is taken out of the clip and left to the host, by the same formula (PATHS), so that the feet stay where they're planted.
// Here: one movement runs over into the next; the head follows whoever comes near; the fish is in its feet, and gets shorter as
// it's eaten; and near a strike it goes by the sea as it stands just there.
//
// Nearby each has all its feathers; further off, one of few triangles stands in. They're fetched in the background as the
// island loads, and each part is drawn once underground, so no hitch gives them away.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { ACT, ACTS, KINDS, PATHS, SNATCH, SOLE, stands } from '../game/eagles.js';
import { fishingModels } from './fishingView.js';
import { carried } from './motion.js';

const FAR = 780, NEAR = 27;             // m: not drawn beyond the one, nor with all its feathers beyond the other
const ROUGH = { plume: 0.86, horn: 0.36, skin: 0.62, eyes: 0.08, claw: 0.36 };
const BARE = new Set(['horn', 'skin']); // its yellow bill and feet: not drawn in the inks for an animal's coat, which would turn them tan
const FISH = 0.42;                      // m long
const LOOKS = 38;                       // m: it looks at whoever is within this
const NECK = [['neck1', 0.15], ['neck2', 0.2], ['neck3', 0.25], ['head', 0.4]];      // how a look round is shared out along it
const EASE = { takeoff: 16, land: 7, strike: 7, flap: 8, soar: 5 };                  // 1/s: how fast each movement takes over from the last (the rest: 6)
const UP = new THREE.Vector3(0, 1, 0);
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const turnTo = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class EagleView {
  /** ground(x, z): as drawn. water(x, z): how high the water stands there now, less its usual level. people(): [{ x, y, z }], everyone as drawn (their eyes).
   *  splash(x, y, z, hard): something hits the water. compile(root): get its shaders ready, without holding anything up. */
  constructor(scene, ground, shadowed, { people, water, splash, compile }) {
    Object.assign(this, { scene, ground, shadowed, people, water, splash, compile });
    this.ready = false;
    this.rigs = new Map();              // id → the figure drawn for it
    this.spare = { adult: [], young: [] };
    this.onSplash = () => {};           // (x, y, z, took)
    this.q = new THREE.Quaternion(); this.p = new THREE.Quaternion(); this.v = new THREE.Vector3(); this.w = new THREE.Vector3();
  }

  async load() {
    const [gltf, kit] = await Promise.all([new GLTFLoader().loadAsync('assets/models/eagle.glb'), fishingModels()]);
    this.model = gltf.scene; this.fish = kit.geo.dolly;
    for (const c of gltf.animations) {
      const t = c.tracks.find((k) => k.name === 'pelvis.position'), path = PATHS[c.name];         // (in the bones' own axes: y ahead, z up)
      if (!t) throw new Error(`eagle.glb: ${c.name} doesn't move its trunk`);
      for (let i = 0; i < t.times.length; i++) {
        const [a, u] = path ? path(t.times[i]) : stands(ACT[c.name]) ? [0, SOLE] : [0, 0];
        t.values[i * 3 + 1] -= a; t.values[i * 3 + 2] -= u;
      }
    }
    this.anims = gltf.animations;
    this.warming = KINDS.map((k) => this.build(k));
    for (const r of this.warming) { r.root.visible = true; for (const m of r.all) m.visible = true; await this.compile(r.root); await this.compile(r.fish); r.root.visible = r.fish.visible = false; }
    this.steps = this.warming.flatMap((r) => r.all.map((m) => [r, m]));
  }

  /** A figure of one kind, to be used for one bird after another. */
  build(kind) {
    const root = clone(this.model), r = { kind, root, near: [], afar: [], bones: {} };
    for (const n of ['adult', 'young', 'adultFar', 'youngFar']) {
      const o = root.getObjectByName(n);
      if (!o) throw new Error(`eagle.glb has no ${n}`);
      if (!n.startsWith(kind)) { o.removeFromParent(); continue; }
      o.traverse((m) => {
        if (!m.isMesh) return;
        const name = m.material.name, mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: ROUGH[name] ?? 0.8, side: m.material.side });
        carried(mat, m, { coat: !BARE.has(name) }); this.shadowed(mat);
        m.material = mat; m.receiveShadow = true; m.castShadow = name !== 'eyes';
        m.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.35);
        (n.endsWith('Far') ? r.afar : r.near).push(m);
      });
    }
    r.meshes = [...r.near, ...r.afar];
    for (const m of r.meshes) if (m !== r.meshes[0] && m.isSkinnedMesh) m.bind(r.meshes[0].skeleton, m.bindMatrix);      // one skeleton between them
    root.traverse((o) => { if (o.isBone) r.bones[o.name] = o; });
    root.rotation.order = 'YXZ'; root.visible = false;
    r.mixer = new THREE.AnimationMixer(root);
    r.clips = Object.fromEntries(this.anims.map((c) => {
      const a = r.mixer.clipAction(c);
      a.play(); a.setEffectiveWeight(0);
      return [c.name, { a, long: c.duration, t: 0, w: 0 }];
    }));
    this.scene.add(root);
    r.fish = this.catch(r);
    r.all = [...r.meshes, r.fish];
    return r;
  }

  /** The fish it has: eaten from the head, so that far of it is drawn no further than the cut. */
  catch(r) {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }), m = new THREE.Mesh(this.fish, mat);
    r.cut = { value: -1 };
    carried(mat, m);
    const moves = mat.onBeforeCompile;
    mat.onBeforeCompile = (s) => {
      moves(s);
      s.uniforms.uCut = r.cut;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uCut;').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.z = max(transformed.z, uCut);');
    };
    mat.customProgramCacheKey = () => 'catch';
    this.shadowed(mat);
    m.receiveShadow = m.castShadow = true; m.frustumCulled = false; m.visible = false; m.scale.setScalar(FISH); m.userData.was = new THREE.Matrix4();
    this.scene.add(m);
    return m;
  }

  /** Draw every part once, far underground, a mesh a frame. */
  warm(camera) {
    const at = this.steps.shift(), y = camera.position.y - 400;
    for (const r of this.warming) { r.root.visible = !!at && at[0] === r; for (const m of r.all) { m.visible = !!at && at[1] === m; m.frustumCulled = false; } }
    if (at) { for (const o of [at[0].root, at[0].fish]) { o.position.set(camera.position.x, y, camera.position.z); o.updateMatrixWorld(); } return; }
    for (const r of this.warming) { for (const m of r.meshes) m.frustumCulled = true; this.spare[r.kind].push(r); }
    this.warming = null; this.ready = true;
  }

  /** all: those about, as Eagles.where() gives them. */
  update(camera, dt, all) {
    if (!this.ready) { if (this.steps) this.warm(camera); return; }
    const c = camera.position, here = new Set(), who = this.people();
    camera.getWorldDirection(this.w);
    const f = this.w.clone();
    let built = 0;
    for (const d of all) {
      const x = d.x - c.x, y = d.y - c.y, z = d.z - c.z, far = Math.hypot(x, y, z);
      if (far > FAR) continue;
      let r = this.rigs.get(d.id);
      if (!r && !this.spare[d.kind].length && built++) continue;            // (a new figure takes some ms to put together: one a frame)
      here.add(d.id);
      if (!r) this.rigs.set(d.id, (r = this.take(d)));
      this.pose(r, d, far, dt, who, far < 12 || x * f.x + y * f.y + z * f.z > -3);
    }
    for (const [id, r] of this.rigs) if (!here.has(id)) { r.root.visible = r.fish.visible = false; this.spare[r.kind].push(r); this.rigs.delete(id); }
  }

  /** A figure for one that has just come into sight. */
  take(d) {
    const r = this.spare[d.kind].pop() ?? this.build(d.kind), late = [...d.id].reduce((s, ch) => (s * 31 + ch.charCodeAt(0)) % 997, 7) / 997;
    r.root.scale.setScalar(d.size);
    Object.assign(r, { fresh: true, act: null, since: 0, last: null, lift: 0, look: 0, tip: 0, heed: 0, minds: 0, pecks: 0, far: 1e9 });
    for (const n in r.clips) { r.clips[n].w = 0; r.clips[n].t = late * r.clips[n].long; }
    r.root.visible = true;
    return r;
  }

  pose(r, d, far, dt, who, seen) {
    for (const m of r.all) (m.userData.was ??= new THREE.Matrix4()).copy(m.matrixWorld);
    const p = r.root.position, fresh = r.fresh || Math.hypot(d.x - p.x, d.z - p.z) > 12, before = r.since;
    r.fresh = false; r.far = far; r.last = r.act;
    if (r.act !== d.act) this.begin(r, ACTS[d.act], r.act === null ? null : ACTS[r.act]);
    r.act = d.act; r.since = d.since;
    if (!fresh && r.act === ACT.strike && r.last === r.act && before < SNATCH && r.since >= SNATCH) this.strikes(r, d);

    for (const m of r.near) m.visible = far < NEAR;
    for (const m of r.afar) m.visible = far >= NEAR;
    this.move(r, dt, fresh);
    this.place(r, d, dt, fresh);
    if (seen || fresh) {
      for (const n in r.clips) { const k = r.clips[n]; k.a.setEffectiveWeight(k.w); if (k.w > 0) k.a.time = k.t; }
      r.mixer.update(0);
      if (far < 160) this.gaze(r, d, dt, who);
    }
    r.root.updateMatrixWorld();
    this.carry(r, d, dt, far);
    if (fresh) for (const m of r.all) m.userData.was.copy(m.matrixWorld);
  }

  /** One movement gives way to another: where in the new one it begins. (Taking off and striking end part way through a wingbeat.) */
  begin(r, now, was) {
    if (now === 'flap') r.clips.flap.t = r.clips.flap.long * (was === 'takeoff' ? 0.25 : was === 'strike' ? 0.83 : 0);
    if (now === 'soar' && was) r.clips.soar.t = 0;
    if (now === 'perch' && was) r.clips.perch.t = 0;
    r.minds = 0;
  }

  /** How much of each movement, and where in it. */
  move(r, dt, fresh) {
    const C = r.clips, on = ACTS[r.act], k = fresh ? 1 : 1 - Math.exp(-dt * (EASE[on] ?? 6));
    let sum = 0;
    for (const n in C) { C[n].w += ((n === on ? 1 : 0) - C[n].w) * k; if (C[n].w < 0.004) C[n].w = 0; sum += C[n].w; }
    for (const n in C) {
      const c = C[n]; c.w /= sum || 1;
      if (n === on && n !== 'flap' && n !== 'soar' && n !== 'perch' && n !== 'walk') c.t = PATHS[n] ? Math.min(r.since, c.long - 0.001) : r.since % c.long;
      else if (n === 'perch' && r.minds) { /* watching someone: held */ } else if (!PATHS[n]) c.t = (c.t + dt) % c.long;
    }
  }

  /** Where it is, set down on the ground or the water as they're drawn. */
  place(r, d, dt, fresh) {
    let lift = 0;
    const foot = d.y - SOLE * d.size;
    if (d.act === ACT.strike) lift = this.water(d.x, d.z) * clamp(1.3 - Math.abs(d.since - SNATCH) / 0.6, 0, 1);
    else if (d.act !== ACT.flap && d.act !== ACT.soar && r.far < 200) { const g = this.ground(d.x, d.z) - foot; if (Math.abs(g) < 0.45) lift = stands(d.act) ? g : Math.max(g, 0); }
    r.lift = fresh ? lift : r.lift + (lift - r.lift) * (1 - Math.exp(-dt * 12));
    r.root.position.set(d.x, d.y + r.lift, d.z);
    r.root.rotation.set(d.pitch, d.yaw, d.bank);
  }

  /** Its feet go in. */
  strikes(r, d) {
    const p = r.root.position, y = p.y - SOLE, fx = -Math.sin(d.yaw), fz = -Math.cos(d.yaw);
    this.splash(p.x + fx * 0.1, y, p.z + fz * 0.1, 1, fx, fz);
    this.onSplash(p.x, y, p.z);
  }

  /** Its head turned to whoever has come near, up in its tree or down on the sand: for a while, and then it has seen enough of them. */
  gaze(r, d, dt, who) {
    let yaw = 0, tip = 0, n = null, m = LOOKS;
    const p = r.root.position, C = r.clips.perch, u = C.t / C.long;
    r.heed += dt;
    if (d.act === ACT.perch) {
      for (const q of who) { const e = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z); if (e < m) { m = e; n = q; } }
      if (n && !r.minds && r.heed > 3.5 && (u < 0.09 || u > 0.94)) { r.minds = 1; r.heed = 0; } else if (r.minds && (!n || r.heed > 7)) { r.minds = 0; r.heed = 0; }      // (only as its head comes round to the front by itself)
      if (r.minds && n) {
        const off = turnTo(Math.atan2(p.x - n.x, p.z - n.z) - d.yaw);
        yaw = Math.abs(off) > 3 ? r.look : clamp(off, -2.7, 2.7); tip = clamp(Math.atan2(n.y - p.y - 0.25, Math.hypot(n.x - p.x, n.z - p.z)), -1.25, 0.5);
      }
    }
    const k = 1 - Math.exp(-dt * 13);                                           // (quickly, as birds do)
    r.look += (yaw - r.look) * k; r.tip += (tip - r.tip) * k;
    if (Math.abs(r.look) + Math.abs(r.tip) < 0.01) return;
    r.root.updateMatrixWorld();
    let turned = d.yaw;
    for (const [name, share] of NECK) {
      const b = r.bones[name], up = b.parent.getWorldQuaternion(this.p);
      turned += r.look * share;
      this.q.setFromAxisAngle(this.v.set(Math.cos(turned), 0, -Math.sin(turned)), r.tip * (name === 'head' ? 0.7 : share * 0.5));
      this.q.multiply(QY.setFromAxisAngle(UP, r.look * share));
      b.quaternion.premultiply(up).premultiply(this.q).premultiply(up.invert());
      b.updateMatrixWorld();
    }
  }

  /** What it has in its feet. */
  carry(r, d, dt, far) {
    const f = r.fish;
    f.visible = d.fish > 0 && far < 320;
    if (!f.visible) return;
    const a = r.bones.footR.getWorldPosition(this.v), b = r.bones.footL.getWorldPosition(this.w), sits = stands(d.act);
    f.position.addVectors(a, b).multiplyScalar(0.5); f.position.y -= 0.035;
    f.rotation.set(sits ? 0 : d.pitch, d.yaw + (sits ? 0.5 : 0), sits ? 0 : d.bank, 'YXZ');
    r.cut.value = d.fish >= 1 ? -1 : -0.5 + 0.92 * (1 - d.fish);
    f.updateMatrixWorld();
  }

  /** For the shadows a fire throws. */
  casters() { return this.ready ? [...this.rigs.values()].filter((r) => r.root.visible && r.far < 60).map((r) => r.root) : []; }
}
const QY = new THREE.Quaternion();
