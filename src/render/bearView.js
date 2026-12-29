// The brown bear as seen: the animal made in Blender (blender/bear.py), going about as game/bears.js has him do. Built as the birds are (birdView.js); what's his own is here, and it goes as the goats' does (goatView.js).
//
// Some of his movements were made for a slope (assets/models/bear.json: `grade`, up ahead or down; `side`, higher on the left or the right). From how the ground lies under his feet it's told how much of each there
// must be, and what then still lacks is made up by tipping all of him. How fast he goes picks the gait, played so that a stride covers the ground it should. Turning about ends with him the other way round, which the
// host then says he is; getting up is sitting or lying down, backward.
//
// His coat is a mesh of hair, seen from both sides and lit alike from either (or it would sparkle); that, and the hide in full, only nearby. Far off a figure of few triangles stands in.
// And there are the stones he turns over, which lie about where he is, and stay as he left them.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { ACT, ACTS, GONE, LONG } from '../game/bears.js';
import { bentOf } from './bent.js';
import { BirdView } from './birdView.js';
import { SHINES, shining } from './eyeShine.js';
import { carried } from './motion.js';

const KIND = { file: 'bear', K: { ACT, ACTS, KINDS: ['bear'] }, FAR: GONE + 20, NEAR: 42, REACH: 2.6 };
const ROUGH = { hide: 0.95, coat: 0.95, horn: 0.45, eyes: 0.08 };
const NECK = [['neck1', 0.16], ['neck2', 0.22], ['neck3', 0.24], ['head', 0.38]];      // how a look round is shared out along it
const TURNS = { watch: 1.35, tall: 1.0, rest: 1.1, sit: 1.1 };                         // rad: how far round he looks at somebody, in what
const LEVEL = new Set(['sniff', 'watch', 'tall', 'graze', 'dig', 'rub', 'shake', 'sit', 'rest']);      // made for the level, and done as they are, tipped with the ground
const EXACT = new Set(['rise', 'drop', 'turnstone', 'turnL', 'turnR']);                // one goes over into the next with no difference to be seen
const BACK = { situp: 'sitdown', getup: 'lie' };                                       // played backward
const GOES = ['walk', 'amble', 'lope', 'run', 'climb', 'descend', 'acrossL', 'acrossR'];
const QUICK = { rub: 3.5, dig: 7, rise: 20, drop: 12, turnL: 30, turnR: 30, turnstone: 9, situp: 14, getup: 14 };      // 1/s, how fast each takes over (the rest: 5; on the move 8)
const UPRIGHT = new Set(['rise', 'tall', 'drop', 'rub']);                              // on his hind legs he stands plumb, whatever the ground does
const D = Math.PI / 180, Y = new THREE.Vector3(0, 1, 0), TURN = new THREE.Quaternion();
const clamp = (v, a = 0, b = 1) => Math.min(Math.max(v, a), b);
const turnTo = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class BearView extends BirdView {
  /** ground(x, z): as drawn. lying(): the stones (bears.js). The rest as for the birds; lamps(): lights shining (fireLight.js). */
  constructor(scene, ground, shadowed, sight) {
    super(KIND, scene, ground, shadowed, sight);
    this.lamps = sight.lamps ?? (() => []); this.lying = sight.lying ?? (() => []);
    this.sparks = [];                   // eyes shining this frame: [{ x, y, z, bright }]
    this.stones = [];
  }

  async load() {
    const [info, gltf] = await Promise.all([fetch('assets/models/bear.json').then((r) => r.json()), new GLTFLoader().loadAsync('assets/models/bear.glb')]);
    this.info = info; this.model = gltf.scene; this.anims = gltf.animations; this.foot = info.feet;
    this.warming = [this.build('bear')];
    const [r] = this.warming;
    r.root.visible = true; for (const m of r.all) m.visible = true; await this.compile(r.root); r.root.visible = false;
    this.steps = r.all.map((m) => [r, m]);
    this.quarry();
    this.stones.push(this.stone()); await this.compile(this.stones[0].root);
  }

  build(kind) {
    const root = clone(this.model), r = { kind, root, near: [], afar: [], extra: [], bones: {} };
    for (const n of ['bear', 'bearCoat', 'bearFar']) {
      const o = root.getObjectByName(n);
      if (!o) throw new Error(`bear.glb has no ${n}`);
      o.traverse((m) => {
        if (!m.isMesh) return;
        const name = m.material.name, hair = name === 'coat', mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: ROUGH[name] ?? 0.9, side: hair ? THREE.DoubleSide : THREE.FrontSide });
        carried(mat, m, { coat: 'bear' }); this.shadowed(mat);
        if (hair) {
          const was = mat.onBeforeCompile, key = mat.customProgramCacheKey;
          mat.onBeforeCompile = function (s, g) { was.call(this, s, g); s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0')); };
          mat.customProgramCacheKey = () => `${key.call(mat)}Hair`;
        }
        m.material = mat; m.receiveShadow = true; m.castShadow = !hair && name !== 'eyes'; m.userData.part = name;
        m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), KIND.REACH);
        (n.endsWith('Far') ? r.afar : r.near).push(m);
      });
    }
    r.meshes = r.all = [...r.near, ...r.afar];
    for (const m of r.meshes) if (m !== r.meshes[0] && m.isSkinnedMesh) m.bind(r.meshes[0].skeleton, m.bindMatrix);      // one skeleton between them
    root.traverse((o) => { if (o.isBone) r.bones[o.name] = o; });
    r.eyes = this.eyesOf(r);
    root.rotation.order = 'YXZ'; root.visible = false;
    r.mixer = new THREE.AnimationMixer(root);
    r.clips = Object.fromEntries(this.anims.map((c) => { const a = r.mixer.clipAction(c); a.play(); a.setEffectiveWeight(0); return [c.name, { a, long: c.duration, t: 0, w: 0, ...this.info.clips[c.name] }]; }));
    r.bent = bentOf(NECK.map(([n]) => r.bones[n]));
    this.scene.add(root);
    return r;
  }

  /** Where his two eyes are, and which way each looks, as his head has it. */
  eyesOf(r) {
    const m = r.near.find((o) => o.userData.part === 'eyes'), P = m.geometry.attributes.position, head = m.skeleton.boneInverses[m.skeleton.bones.indexOf(r.bones.head)], out = [];
    for (const side of [-1, 1]) {
      const at = new THREE.Vector3(), p = new THREE.Vector3();
      let n = 0;
      for (let k = 0; k < P.count; k++) if (Math.sign(P.getX(k)) === side) { at.add(p.fromBufferAttribute(P, k)); n++; }
      at.divideScalar(n).applyMatrix4(m.bindMatrix).applyMatrix4(head);
      out.push([at, new THREE.Vector3(side * 0.5, 0.05, -0.85).transformDirection(m.bindMatrix).transformDirection(head)]);
    }
    return out;
  }

  // ------------------------------------------------------------ the stones
  quarry() {
    const S = this.info.stone, g = new THREE.IcosahedronGeometry(1, 3), P = g.attributes.position;
    for (let i = 0; i < P.count; i++) {              // a beach stone: flattish, blunt at its corners, with a side to lie on
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i), q = 1 / Math.max(Math.abs(x) ** 3 + Math.abs(z) ** 3 + Math.abs(y) ** 3, 0.3) ** 0.22, k = q * (0.92 + 0.10 * Math.sin(3.1 * x + 2 * z + 1) + 0.07 * Math.sin(4.3 * z - 3.7 * y) + 0.03 * Math.sin(11 * x + 7 * z));
      P.setXYZ(i, (x * k * S.across) / 2, clamp(y * k * 0.7 + 0.42, 0, 0.95) * S.high, (z * k * 0.86 * S.across) / 2);
    }
    g.computeVertexNormals();
    this.rock = g;
    this.way = new THREE.Vector3(S.way[0], 0, -S.way[1]).normalize(); this.axle = Y.clone().cross(this.way);
    // how far it must be raised as it goes over, not to sink in: by the 6 degrees
    const off = this.way.clone().multiplyScalar(-S.across * 0.4), p = new THREE.Vector3(), low = P.count;
    this.raised = Array.from({ length: 31 }, (_, n) => { let least = 0; for (let i = 0; i < low; i++) least = Math.min(least, p.fromBufferAttribute(P, i).add(off).applyAxisAngle(this.axle, n * 6 * D).y); return -least; });
  }

  /** One stone, on the edge that it's turned over. In the deer's inks, or in the painted look its gray would be a bright blue. */
  stone() {
    const S = this.info.stone, root = new THREE.Group(), hinge = new THREE.Group(), skin = new THREE.MeshStandardMaterial({ color: 0x6a625a, roughness: 0.92 }), m = new THREE.Mesh(this.rock, skin), off = this.way.clone().multiplyScalar(S.across * 0.4);
    carried(skin, m, { coat: true }); this.shadowed(skin); m.userData.was = new THREE.Matrix4();
    m.position.copy(off).negate(); m.castShadow = m.receiveShadow = true;
    hinge.position.set(S.at[0], 0, -S.at[1]).add(off); hinge.add(m); root.add(hinge); root.rotation.order = 'YXZ'; root.visible = false;
    this.scene.add(root);
    return { root, hinge, m };
  }

  /** Where they lie, as he stands to them (or stood); and how far each is turned. */
  stonesLie(camera) {
    const all = this.lying(), S = this.info.stone, n = S.degrees.length - 1;
    while (this.stones.length < all.length) this.stones.push(this.stone());
    this.stones.forEach((o, k) => {
      const s = all[k], fresh = !o.root.visible; o.root.visible = !!s && Math.hypot(s.x - camera.position.x, s.z - camera.position.z) < 260;
      if (!o.root.visible) return;
      if (o.at !== s.x || (this.frame % 30) === 0) { o.at = s.x; const [y, up, side] = this.lay(s.x, s.z, s.yaw); o.root.position.set(s.x, y, s.z); o.root.rotation.set(up, s.yaw, -side); }          // (as he does)
      const q = clamp((s.over - S.begin) / (S.end - S.begin)) * n, i = Math.min(Math.floor(q), n - 1), falls = clamp((s.over - S.end) / 0.07);
      const a = S.degrees[i] + (S.degrees[i + 1] - S.degrees[i]) * (q - i) + (180 - S.over) * falls * (0.4 + 0.6 * falls), j = Math.min(Math.floor(a / 6), 29);      // past the point where it stands on edge it falls over by itself
      o.m.userData.was.copy(o.m.matrixWorld);
      o.hinge.quaternion.setFromAxisAngle(this.axle, a * D); o.hinge.position.y = this.raised[j] + (this.raised[j + 1] - this.raised[j]) * (a / 6 - j);
      o.root.updateMatrixWorld(); if (fresh) o.m.userData.was.copy(o.m.matrixWorld);
    });
  }

  /** How the ground lies under his feet: [how high, up ahead, up on his left], m and rad. */
  lay(x, z, yaw) {
    const G = this.ground, f = this.foot, sx = -Math.sin(yaw), sz = -Math.cos(yaw), w = f.side, at = (e, o) => G(x + sx * e + sz * o, z + sz * e - sx * o);
    const a = at(f.fore, w), b = at(f.fore, -w), c = at(f.hind, w), d = at(f.hind, -w), long = f.fore - f.hind, up = ((a + b) / 2 - (c + d) / 2) / long;          // (o: + to the left)
    return [(a + b + c + d) / 4 - up * ((f.fore + f.hind) / 2), Math.atan(up), Math.atan(((a + c) / 2 - (b + d) / 2) / (2 * w))];
  }

  // ------------------------------------------------------------ himself
  update(camera, dt, all) {
    super.update(camera, dt, all);
    this.sparks = [];
    if (!this.ready) return;
    this.stonesLie(camera);
    const lamps = this.lamps(), c = camera.position;
    if (lamps.length) for (const r of this.rigs.values()) if (r.act !== ACT.graze && r.root.position.distanceTo(c) < SHINES) shining(r.bones.head, r.eyes, c, lamps, this.sparks);
  }

  take(d) { return Object.assign(super.take(d), { v: 0, at: { x: d.x, z: d.z, yaw: d.yaw }, phase: 0, grade: 0, side: 0, y: 0, tilt: 0, roll: 0, gait: 'walk' }); }

  pose(r, d, far, dt, who, seen) {
    if (dt > 0 && !r.fresh) {
      const v = Math.min(Math.hypot(d.x - r.at.x, d.z - r.at.z) / dt, 11), spun = Math.abs(turnTo(d.yaw - r.at.yaw)) / dt, still = EXACT.has(ACTS[r.act]);
      r.v += ((still ? 0 : Math.max(v, Math.min(spun, 3) * 0.45)) - r.v) * (1 - Math.exp(-dt * 9));
    }
    r.at = { x: d.x, z: d.z, yaw: d.yaw };
    if (r.fresh || far < 140 || (this.frame + r.odd) % 4 === 0) {
      const [y, up, side] = this.lay(d.x, d.z, d.yaw), swung = ['turnL', 'turnR'].includes(ACTS[r.act]) && r.act !== d.act, k = r.fresh || swung ? 1 : 1 - Math.exp(-dt * (far < 140 ? 9 : 30));
      r.grade += (up - r.grade) * k; r.side += (side - r.side) * k; r.off = (r.off ?? 0) + (y - this.ground(d.x, d.z) - (r.off ?? 0)) * k;
    }
    super.pose(r, d, far, dt, who, seen);
  }

  begin(r, now, was) {
    if (was?.startsWith('turn')) { for (const n in r.clips) r.clips[n].w = n === 'stand' ? 1 : 0; r.clips.stand.t = 0; }          // he's the other way round, and stands just as he ended
    if (now === 'tall' || now === 'sit' || now === 'rest') r.clips[now].t = 0;
  }

  /** How much of each movement, and where in it. */
  move(r, dt, fresh) {
    const C = r.clips, on = ACTS[r.act], to = {}, s = r.v, going = on === 'go' ? clamp((s - 0.04) / 0.3) : on === 'watch' || on === 'stand' ? clamp((s - 0.1) / 0.4) : 0;
    const add = (n, w) => { if (w > 0) to[n] = (to[n] ?? 0) + w; };
    // how much of what's made for a slope
    const g = r.grade / D, h = r.side / D, a = clamp((Math.abs(g) - 5) / 18), b = clamp((Math.abs(h) - 5) / 18), m = Math.max(a + b, 1), up = a / m, by = b / m;
    if (BACK[on]) add(BACK[on], 1);
    else if (LEVEL.has(on) && !going) add(on, 1);
    else if (C[on] && on !== 'stand' && !going) add(on, 1);
    else {
      const idle = 1 - going, flat = Math.max(1 - up - by, 0);
      add(on === 'watch' ? 'watch' : 'stand', on === 'watch' ? idle : idle * flat);
      if (on !== 'watch') { add(g > 0 ? 'uphill' : 'downhill', idle * up); add(h > 0 ? 'haltL' : 'haltR', idle * by); }
      r.gait = s > (r.gait === 'run' ? 5.6 : 6.3) ? 'run' : s > (r.gait === 'lope' || r.gait === 'run' ? 2.9 : 3.2) ? 'lope' : s > (r.gait === 'walk' ? 1.75 : 1.5) ? 'amble' : 'walk';
      const slow = r.gait === 'walk' ? 1 : 0;                                          // (faster than a walk he takes a slope as it comes)
      add(r.gait, going * (slow ? flat : 1)); add(g > 0 ? 'climb' : 'descend', slow * going * up); add(h > 0 ? 'acrossL' : 'acrossR', slow * going * by);
    }
    // the stride he goes by: of all those in it
    let long = 0, all = 0;
    for (const n of GOES) if (to[n]) { long += to[n] * C[n].speed * C[n].long; all += to[n]; }
    if (all > 0) r.phase = (r.phase + (s * dt) / (long / all)) % 1;
    const k = fresh ? 1 : 1 - Math.exp(-dt * (QUICK[on] ?? (going > 0 ? 8 : 5)));
    let sum = 0;
    for (const n in C) { C[n].w += ((to[n] ?? 0) - C[n].w) * k; if (C[n].w < 0.004) C[n].w = 0; sum += C[n].w; }
    let tip = 0, side = 0, plumb = 0;
    for (const n in C) {
      const c = C[n]; c.w /= sum || 1;
      tip += c.w * (c.grade ?? 0) * D; side += c.w * (c.side ?? 0) * D; if (UPRIGHT.has(n)) plumb += c.w * (n === 'rise' ? clamp(c.t / c.long) : n === 'drop' ? 1 - clamp(c.t / c.long) : 1);
      if (GOES.includes(n)) c.t = r.phase * c.long;
      else if (n === 'sitdown' || n === 'lie') { if (BACK[on] === n) c.t = clamp(1 - r.since / LONG[on]) * (c.long - 0.001); else if (on === n) c.t = Math.min(r.since, c.long - 0.001); } else if (c.once) { if (on === n) c.t = Math.min(r.since, c.long - 0.001); } else c.t = (c.t + dt) % c.long;
    }
    r.tilt = (r.grade - tip) * (1 - plumb); r.roll = -(r.side - side) * (1 - plumb);          // what the movements don't have of the slope, the whole of him leans
  }

  place(r, d) {
    r.root.position.set(d.x, this.ground(d.x, d.z) + (r.off ?? 0), d.z);
    r.root.rotation.set(clamp(r.tilt, -0.6, 0.6), d.yaw, clamp(r.roll, -0.5, 0.5));
  }

  /** His head turned to whoever he's watching. */
  gaze(r, d, dt, who) {
    const most = r.v < 0.4 ? TURNS[ACTS[d.act]] ?? 0 : 0;
    let want = 0, tip = 0, n = null, m = 180;
    if (most) for (const p of who) { const e = Math.hypot(p.x - d.x, p.z - d.z); if (e < m) { m = e; n = p; } }
    if (n && (ACTS[d.act] === 'watch' || ACTS[d.act] === 'tall' || m < 75)) { const off = turnTo(Math.atan2(d.x - n.x, d.z - n.z) - d.yaw); if (Math.abs(off) < 2.7) { want = clamp(off, -most, most); tip = clamp(Math.atan2(n.y - r.root.position.y - 1, m), -0.4, 0.3); } }
    const k = 1 - Math.exp(-dt * 3.2);
    r.look += (want - r.look) * k; r.tip += (tip - r.tip) * k;
    if (Math.abs(r.look) + Math.abs(r.tip) < 0.01) return;
    r.root.updateMatrixWorld();
    let round = d.yaw;
    for (const [name, share] of NECK) {
      const b = r.bones[name], p = b.parent.getWorldQuaternion(this.p);
      round += r.look * share;
      this.q.setFromAxisAngle(this.v.set(Math.cos(round), 0, -Math.sin(round)), r.tip * share).multiply(TURN.setFromAxisAngle(Y, r.look * share));
      b.quaternion.premultiply(p).premultiply(this.q).premultiply(p.invert());
      b.updateMatrixWorld();
    }
  }
}
