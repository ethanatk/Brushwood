// The red squirrels as seen: the animal made in Blender (blender/squirrel.py), going about as game/squirrels.js has it do. Built as the birds are (birdView.js);
// what's its own is here: it's turned any way a trunk may want it, lies along the ground as that slopes, rides on a bough as the wind moves it, its
// feet go as fast as it does, and its head comes round to whoever is near.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { ACT, SQUIRREL } from '../game/squirrels.js';
import { TREE_CELL } from '../world/trees.js';
import { bentOf } from './bent.js';
import { BirdView } from './birdView.js';
import { carried } from './motion.js';
import { swayOf } from './songbirdView.js';

const GAITS = { bound: 2.6, hop: 0.816, climb: 1.0 };              // m/s at which each goes by at its own pace (squirrel.json)
const KIND = {
  file: 'squirrel', K: SQUIRREL, FAR: 110, NEAR: 7, REACH: 0.3, LOOKS: 16,
  ROUGH: { hide: 0.9, coat: 0.9, horn: 0.4, eyes: 0.05, whiskers: 0.5, cone: 0.9 },
  EASE: { stand: 12, sit: 8, eat: 8, groom: 8, forage: 9, scold: 12, scoldDown: 12, cling: 12, leap: 30, bound: 22, hop: 18, climb: 22 },
};
const NECK = [['neck', 0.4], ['head', 0.6]];      // how a look round is shared out along it
const UP = new THREE.Vector3(0, 1, 0), RIGHT = new THREE.Vector3(1, 0, 0);
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);

export class SquirrelView extends BirdView {
  /** squirrels: the game's (for the boughs they run on). The rest as for the birds. */
  constructor(squirrels, ...rest) {
    super(KIND, ...rest);
    this.squirrels = squirrels; this.about = []; this.sway = new THREE.Vector3(); this.n = new THREE.Vector3(); this.a = new THREE.Quaternion(); this.b = new THREE.Quaternion(); this.c = new THREE.Quaternion();
  }

  async load() {
    const gltf = await new GLTFLoader().loadAsync(`assets/models/${KIND.file}.glb`);
    this.model = gltf.scene; this.anims = gltf.animations;
    const r = this.build('adult');
    this.warming = [r]; r.root.visible = true;
    for (const m of r.all) m.visible = true;
    await this.compile(r.root); r.root.visible = false;
    this.steps = r.all.map((m) => [r, m]);
  }

  build(kind) {
    const root = clone(this.model), r = { kind, root, near: [], afar: [], extra: [], bones: {}, cone: [] };
    for (const [n, list] of [['squirrel', r.near], ['squirrelCoat', r.near], ['cone', r.cone], ['squirrelFar', r.afar]]) {
      const o = root.getObjectByName(n);
      if (!o) throw new Error(`${KIND.file}.glb has no ${n}`);
      o.traverse((m) => {
        if (!m.isMesh) return;
        const name = m.material.name, mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: KIND.ROUGH[name] ?? 0.9, side: m.material.side });
        carried(mat, m, { coat: 'squirrel' }); this.shadowed(mat);
        m.material = mat; m.receiveShadow = true; m.castShadow = name !== 'eyes' && name !== 'whiskers';
        m.boundingSphere = new THREE.Sphere(new THREE.Vector3(), KIND.REACH);
        list.push(m);
      });
    }
    r.meshes = r.all = [...r.near, ...r.cone, ...r.afar];
    for (const m of r.meshes) if (m !== r.meshes[0] && m.isSkinnedMesh) m.bind(r.meshes[0].skeleton, m.bindMatrix);      // one skeleton between them
    root.traverse((o) => { if (o.isBone) r.bones[o.name] = o; });
    root.visible = false;
    r.mixer = new THREE.AnimationMixer(root);
    r.clips = Object.fromEntries(this.anims.map((c) => { const a = r.mixer.clipAction(c); a.play(); a.setEffectiveWeight(0); return [c.name, { a, long: c.duration, t: 0, w: 0 }]; }));
    r.bent = bentOf(NECK.map(([n]) => r.bones[n]));
    this.scene.add(root);
    return r;
  }

  update(camera, dt, all) { this.about = all; super.update(camera, dt, all); }           // (about: all of them, for whoever listens: sound/animals.js)

  take(d) { return Object.assign(super.take(d), { v: 0, at: new THREE.Vector3(d.x, d.y, d.z), rock: new THREE.Vector3(), turn: new THREE.Quaternion(), boughs: null, sought: 0 }); }

  pose(r, d, far, dt, who, seen) {
    if (dt > 0) { const v = Math.min(Math.hypot(d.x - r.at.x, d.y - r.at.y, d.z - r.at.z) / dt, 6); r.v += (v - r.v) * (1 - Math.exp(-dt * 16)); }
    r.at.set(d.x, d.y, d.z);
    super.pose(r, d, far, dt, who, seen);
    for (const m of r.cone) m.visible = far < KIND.NEAR && r.clips.eat.w > 0.5;
  }

  begin() {}

  move(r, dt, fresh) {
    const C = r.clips, name = SQUIRREL.ACTS[r.act], on = name === 'rattle' ? 'scold' : name, k = fresh ? 1 : 1 - Math.exp(-dt * (KIND.EASE[on] ?? 10));
    let sum = 0;
    for (const n in C) { C[n].w += ((n === on ? 1 : 0) - C[n].w) * k; if (C[n].w < 0.004) C[n].w = 0; sum += C[n].w; }
    for (const n in C) {
      const c = C[n]; c.w /= sum || 1;
      if (GAITS[n]) c.t = (c.t + dt * clamp(r.v / GAITS[n] / r.root.scale.x, 0.5, 2.4)) % c.long;
      else if (n === on) c.t = n === 'leap' ? Math.min(r.since, c.long - 0.001) : r.since % c.long;
    }
  }

  place(r, d, dt, fresh) {
    const ground = d.fish > 0.75, near = r.far < 60;
    this.a.setFromAxisAngle(UP, d.yaw);
    if (ground) {
      let nx = 0, nz = 0;
      if (near) { const e = 0.09, c = Math.cos(d.yaw + d.bank), s = Math.sin(d.yaw + d.bank), f = (x, z) => this.ground(d.x + x, d.z + z); const along = (f(-s * e, -c * e) - f(s * e, c * e)) / (2 * e), over = (f(c * e, -s * e) - f(-c * e, s * e)) / (2 * e); nx = s * along - c * over; nz = c * along + s * over; }
      this.b.setFromUnitVectors(UP, this.n.set(clamp(nx, -0.9, 0.9), 1, clamp(nz, -0.9, 0.9)).normalize());
      this.a.setFromAxisAngle(UP, d.yaw + d.bank).premultiply(this.b);
    } else this.a.multiply(this.b.setFromAxisAngle(RIGHT, d.pitch)).multiply(this.c.setFromAxisAngle(UP, d.bank));
    if (fresh) r.turn.copy(this.a); else r.turn.slerp(this.a, 1 - Math.exp(-dt * 22));
    let lift = 0;
    if (ground && r.far < 200) { const g = this.ground(d.x, d.z) - d.y; if (Math.abs(g) < 0.45) lift = g; }
    r.lift = fresh ? lift : r.lift + (lift - r.lift) * (1 - Math.exp(-dt * 14));
    // on a bough: up and down with it
    this.sway.set(0, 0, 0);
    if (!ground && d.fish > 0.25 && near && d.act !== ACT.leap) this.ride(r, d);
    r.rock.lerp(this.sway, fresh ? 1 : 1 - Math.exp(-dt * 14));
    r.root.position.set(d.x + r.rock.x, d.y + r.lift + r.rock.y, d.z + r.rock.z);
    r.root.quaternion.copy(r.turn);
  }

  /** How the bough it's on has moved in the wind, where it is on it: into this.sway. */
  ride(r, d) {
    const S = this.squirrels, now = performance.now();
    if (!r.boughs || now - r.sought > 700) {
      r.sought = now; r.boughs = [];
      const a = Math.floor(d.x / TREE_CELL), b = Math.floor(d.z / TREE_CELL);
      for (let i = a - 1; i <= a + 1; i++) for (let j = b - 1; j <= b + 1; j++) { const t = S.woods.tree(i, j); if (t && t.kind < 2) for (const q of S.boughs(t)) if (Math.abs(q.y - d.y) < 2.5 && Math.hypot(q.x - d.x, q.z - d.z) < 5) r.boughs.push(q); }
    }
    let best = null, m = 0.12;
    for (const q of r.boughs) {
      let run = 0, at = 0, off = 1;
      for (let i = 0; i + 1 < q.line.length; i++) { const u = q.line[i], v = q.line[i + 1], x = v.x - u.x, y = v.y - u.y, z = v.z - u.z, L = Math.hypot(x, y, z), w = clamp(((d.x - u.x) * x + (d.y - u.y) * y + (d.z - u.z) * z) / (L * L), 0, 1), e = Math.hypot(u.x + x * w - d.x, u.y + y * w - d.y, u.z + z * w - d.z); if (e < off) { off = e; at = run + w * L; } run += L; }
      if (off < m) { m = off; best = [q, at / run]; }
    }
    if (best) swayOf(best[0], this.sway).multiplyScalar(best[1]);
  }

  /** Its head comes round to whoever is near, as far as brings an eye to bear on them: its eyes are at the sides. */
  gaze(r, d, dt, who) {
    let yaw = 0, tip = 0, n = null, m = KIND.LOOKS;
    const p = r.root.position;
    if (d.act === ACT.stand || d.act === ACT.sit || d.act === ACT.cling || d.act === ACT.scoldDown || d.act === ACT.scold) for (const q of who) { const e = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z); if (e < m) { m = e; n = q; } }
    if (n) {
      const to = this.v.set(n.x, n.y, n.z).sub(p).applyQuaternion(this.p.copy(r.root.quaternion).invert()), off = Math.atan2(-to.x, -to.z);
      if (Math.abs(off) < 2.8) yaw = Math.sign(off) * clamp(Math.abs(off) - 0.55, 0, 1.0);
      tip = clamp(Math.atan2(to.y, Math.hypot(to.x, to.z)), -0.5, 0.6) * 0.6;
    }
    const k = 1 - Math.exp(-dt * 12);
    r.look += (yaw - r.look) * k; r.tip += (tip - r.tip) * k;
    if (Math.abs(r.look) + Math.abs(r.tip) < 0.01) return;
    r.root.updateMatrixWorld();
    for (const [name, share] of NECK) {
      const b = r.bones[name], up = b.parent.getWorldQuaternion(this.p), root = r.root.quaternion;
      this.q.copy(root).multiply(this.b.setFromAxisAngle(UP, r.look * share)).multiply(this.c.setFromAxisAngle(RIGHT, r.tip * share)).multiply(this.a.copy(root).invert());
      b.quaternion.premultiply(up).premultiply(this.q).premultiply(up.invert());
      b.updateMatrixWorld();
    }
  }
}
