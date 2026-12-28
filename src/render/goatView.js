// The mountain goats as seen: the animals made in Blender (blender/goat.py), going about as game/goats.js has them do. Built as the birds are (birdView.js); what's their own is here.
//
// Each way of standing and going was made for one slope (assets/models/goat.json: `grade`, up ahead or down; `side`, higher on the left or the right). From how the rock lies under its feet it's told
// how much of each there must be, and what then still lacks is made up by tipping the whole animal. How fast it goes picks the gait, played so that a stride covers the ground it should.
// A leap is three movements one after the other, the middle one drawn out to last as long as the flight does; and turning about on a ledge ends with the animal the other way round, which the host then says it is.
//
// Its coat is a mesh of hair, seen from both sides, and lit alike from either (or it would sparkle); that, and the hide in full, only nearby. Far off one of few triangles stands in: a white dot on a cliff.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { ACT, ACTS, GOAT, KINDS, LONG, SIZE, UP } from '../game/goats.js';
import { bentOf } from './bent.js';
import { BirdView } from './birdView.js';
import { SHINES, shining } from './eyeShine.js';
import { carried } from './motion.js';

const KIND = { file: 'goat', K: GOAT, FAR: 560, NEAR: 32, REACH: 1.7, LOOKS: 60 };
const ROUGH = { hide: 0.95, coat: 0.95, horn: 0.42, eyes: 0.08 };
const NECK = [['neck1', 0.18], ['neck2', 0.22], ['neck3', 0.24], ['head', 0.36]];      // how a look round is shared out along it
const TURNS = { alert: 1.7, stand: 1.0, rest: 1.4, sit: 1.2, perch: 0.8 };             // rad: how far round it looks at somebody, in what
const FEET = 0.32;                      // m ahead and behind that its hooves are
const LEVEL = new Set(['graze', 'browse', 'perch', 'paw', 'rest', 'sit', 'rise', 'situp']);      // made for the level, and done as they are, tipped with the ground
const EXACT = new Set(['gather', 'fly', 'land', 'turnL', 'turnR']);                    // they fit one onto the next to the millimeter
const GOES = ['walk', 'trot', 'run', 'climb', 'descend', 'scale', 'acrossL', 'acrossR', 'ledge'];
const QUICK = { paw: 10, lie: 9, sitdown: 9, fly: 1e3, land: 1e3, gather: 14 };        // 1/s, how fast each takes over (the rest: 6; on the move 10)
const D = Math.PI / 180, Y = new THREE.Vector3(0, 1, 0);
const clamp = (v, a = 0, b = 1) => Math.min(Math.max(v, a), b);
const turnTo = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class GoatView extends BirdView {
  /** ground(x, z, y): what one whose feet are at about y stands on there, as drawn: the ground or a ledge. The rest as for the birds; lamps(): lights shining (fireLight.js). */
  constructor(scene, ground, shadowed, sight) {
    super(KIND, scene, ground, shadowed, sight);
    this.lamps = sight.lamps ?? (() => []);
    this.about = [];                    // all of them that are about, drawn or not
    this.sparks = [];                   // eyes shining this frame: [{ x, y, z, bright }]
  }

  async load() {
    const [info, gltf] = await Promise.all([fetch('assets/models/goat.json').then((r) => r.json()), new GLTFLoader().loadAsync('assets/models/goat.glb')]);
    this.info = info; this.model = gltf.scene; this.anims = gltf.animations;
    this.warming = KINDS.map((k) => this.build(k));
    for (const r of this.warming) { r.root.visible = true; for (const m of r.all) m.visible = true; await this.compile(r.root); r.root.visible = false; }
    this.steps = this.warming.flatMap((r) => r.all.map((m) => [r, m]));
  }

  build(kind) {
    const root = clone(this.model), r = { kind, root, near: [], afar: [], extra: [], bones: {} };
    for (const n of KINDS.flatMap((k) => [k, `${k}Coat`, `${k}Far`])) {
      const o = root.getObjectByName(n);
      if (!o) throw new Error(`goat.glb has no ${n}`);
      if (!n.startsWith(kind)) { o.removeFromParent(); continue; }
      o.traverse((m) => {
        if (!m.isMesh) return;
        const name = m.material.name, hair = name === 'coat', mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: ROUGH[name], side: hair ? THREE.DoubleSide : THREE.FrontSide });
        carried(mat, m, { coat: 'goat' }); this.shadowed(mat);
        if (hair) {
          const was = mat.onBeforeCompile, key = mat.customProgramCacheKey;
          mat.onBeforeCompile = function (s, g) { was.call(this, s, g); s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0')); };
          mat.customProgramCacheKey = () => `${key.call(mat)}Hair`;
        }
        m.material = mat; m.receiveShadow = true; m.castShadow = !hair && name !== 'eyes'; m.userData.part = name;
        m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.6, 0), KIND.REACH);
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

  /** Where its two eyes are, and which way each looks, as its head has it. */
  eyesOf(r) {
    const m = r.near.find((o) => o.userData.part === 'eyes'), P = m.geometry.attributes.position, head = m.skeleton.boneInverses[m.skeleton.bones.indexOf(r.bones.head)], out = [];
    for (const side of [-1, 1]) {
      const at = new THREE.Vector3(), p = new THREE.Vector3();
      let n = 0;
      for (let k = 0; k < P.count; k++) if (Math.sign(P.getX(k)) === side) { at.add(p.fromBufferAttribute(P, k)); n++; }
      at.divideScalar(n).applyMatrix4(m.bindMatrix).applyMatrix4(head);
      out.push([at, new THREE.Vector3(side * 0.8, 0.05, -0.6).transformDirection(m.bindMatrix).transformDirection(head)]);
    }
    return out;
  }

  update(camera, dt, all) {
    super.update(camera, dt, all);
    this.about = all; this.sparks = [];
    const lamps = this.ready ? this.lamps() : [], c = camera.position;
    if (lamps.length) for (const r of this.rigs.values()) if (r.act !== ACT.graze && r.root.position.distanceTo(c) < SHINES) shining(r.bones.head, r.eyes, c, lamps, this.sparks);
  }

  take(d) {
    const r = Object.assign(super.take(d), { v: 0, at: { x: d.x, y: d.y, z: d.z, yaw: d.yaw }, phase: 0, grade: 0, side: 0, tilt: 0, roll: 0, lies: d.act === ACT.rest || d.act === ACT.sit });
    r.root.scale.setScalar(SIZE[d.kind] * d.size); r.tall = SIZE[d.kind] * d.size; r.phase = (r.odd * 0.27) % 1;
    return r;
  }

  pose(r, d, far, dt, who, seen) {
    if (dt > 0) {
      const v = Math.min(Math.hypot(d.x - r.at.x, d.y - r.at.y, d.z - r.at.z) / dt, 9), spun = Math.abs(turnTo(d.yaw - r.at.yaw)) / dt, air = ACTS[d.act] === 'fly' || EXACT.has(ACTS[r.act]);
      r.v += ((air ? 0 : Math.max(v, Math.min(spun, 4) * 0.28 * r.tall)) - r.v) * (1 - Math.exp(-dt * 11));
    }
    r.at = { x: d.x, y: d.y, z: d.z, yaw: d.yaw };
    this.lies(r, d, far, dt, r.fresh);
    super.pose(r, d, far, dt, who, seen);
  }

  /** How the rock lies under it: from its hooves, rad. */
  lies(r, d, far, dt, fresh) {
    const now = ACTS[d.act], k = fresh ? 1 : 1 - Math.exp(-dt * (now === 'land' ? 20 : 11));
    if (now === 'fly') {                                                          // from how it lay where it left to how it'll lie where it comes down
      if (r.act !== d.act) r.off = r.grade;
      const u = clamp(d.since / Math.max(d.fish, 0.1)); r.grade = r.off + (d.pitch - r.off) * u * u * (3 - 2 * u); r.side *= 1 - k; r.up = (r.up ?? 0) * (1 - k); return;
    }
    if (!fresh && far > 120 && (this.frame + r.odd) % 4) return;
    const G = this.ground, e = FEET * r.tall, w = 0.13 * r.tall, sx = -Math.sin(d.yaw), sz = -Math.cos(d.yaw), y = d.y, most = 2.6;
    let a = G(d.x + sx * e, d.z + sz * e, y), b = G(d.x - sx * e, d.z - sz * e, y), p = G(d.x - sz * w, d.z + sx * w, y), q = G(d.x + sz * w, d.z - sx * w, y);
    if (Math.abs(a - y) > most * e) a = Math.abs(b - y) > most * e ? y : 2 * y - b; if (Math.abs(b - y) > most * e) b = 2 * y - a;         // over the end of a ledge there's nothing to stand on: it stands on what there is
    if (Math.abs(p - y) > most * w) p = Math.abs(q - y) > most * w ? y : 2 * y - q; if (Math.abs(q - y) > most * w) q = 2 * y - p;
    const j = !fresh && far > 120 ? 1 : k;
    r.grade += (Math.atan2(a - b, 2 * e) - r.grade) * j; r.side += (Math.atan2(q - p, 2 * w) - r.side) * j;      // (side: + where the left is higher)
    r.up = (r.up ?? 0) + (clamp((a + b) / 2 - y, -0.25, 0.25) - (r.up ?? 0)) * j;
  }

  begin(r, now, was) {
    if (was && (now === 'fly' || now === 'land' || was.startsWith('turn'))) { const only = was.startsWith('turn') ? 'stand' : now; for (const n in r.clips) r.clips[n].w = n === only ? 1 : 0; if (only === 'stand') r.clips.stand.t = 0; }
    if ((now === 'rest' || now === 'sit') && !was) r.lies = true; else if (now === 'rest' || now === 'sit') r.lies = false;
  }

  /** How much of each movement, and where in it. */
  move(r, dt, fresh) {
    const C = r.clips, on = ACTS[r.act], to = {}, s = r.v / r.tall, going = on === 'go' || on === 'edge' ? clamp((s - 0.05) / 0.3) : on === 'alert' || on === 'stand' ? clamp((s - 0.12) / 0.4) : 0;
    // how much of what's made for a slope
    const g = r.grade / D, h = r.side / D, a = Math.min(Math.abs(g) / 40, 1), b = Math.min(Math.abs(h) / 50, 1), m = Math.max(a + b, 1), up = a / m, by = b / m, flat = Math.max(1 - up - by, 0), sheer = g > (r.sheer ? 47 : 52);
    r.sheer = sheer;
    if (EXACT.has(on)) to[on] = 1;
    else if (on === 'rest') to[r.since < LONG.lie && !r.lies ? 'lie' : 'rest'] = 1;
    else if (on === 'sit') to[r.since < LONG.sitdown && !r.lies ? 'sitdown' : 'sit'] = 1;
    else if (on === 'rise') to.lie = 1;
    else if (on === 'situp') to.sitdown = 1;
    else if (LEVEL.has(on)) to[on] = 1;
    else {
      const idle = 1 - going, add = (n, w) => { if (w > 0) to[n] = (to[n] ?? 0) + w; };
      add(on === 'alert' ? 'alert' : 'stand', idle * flat); add(g > 0 ? (sheer ? 'cling' : 'uphill') : 'downhill', idle * up); add(h > 0 ? 'haltL' : 'haltR', idle * by);
      r.gait = on === 'edge' ? 'ledge' : s > (r.gait === 'run' ? 3.4 : 4.0) ? 'run' : s > (r.gait === 'walk' ? 1.75 : 1.45) ? 'trot' : 'walk';
      add(r.gait, going * flat); add(g > 0 ? (sheer ? 'scale' : 'climb') : 'descend', going * up); add(h > 0 ? 'acrossL' : 'acrossR', going * by);
    }
    // the stride it goes by: of all those in it
    let long = 0, all = 0;
    for (const n of GOES) if (to[n]) { long += to[n] * C[n].speed * C[n].long; all += to[n]; }
    if (all > 0) r.phase = (r.phase + (s * dt) / (long / all)) % 1;
    const k = fresh ? 1 : 1 - Math.exp(-dt * (QUICK[on] ?? (going > 0 ? 10 : 6)));
    let sum = 0;
    for (const n in C) { C[n].w += ((to[n] ?? 0) - C[n].w) * k; if (C[n].w < 0.004) C[n].w = 0; sum += C[n].w; }
    let tip = 0, side = 0;
    for (const n in C) {
      const c = C[n]; c.w /= sum || 1;
      tip += c.w * (c.grade ?? 0) * D; side += c.w * (c.side ?? 0) * D;
      if (GOES.includes(n)) c.t = r.phase * c.long;
      else if (n === 'fly') { if (on === n) c.t = clamp(r.since / Math.max(r.lasts, 0.1)) * (c.long - 0.001); } else if (n === 'lie') c.t = on === 'rise' ? clamp(1 - r.since / UP.rise) * (c.long - 0.001) : on === 'rest' ? clamp(r.since, 0, c.long - 0.001) : c.t;
      else if (n === 'sitdown') c.t = on === 'situp' ? clamp(1 - r.since / UP.situp) * (c.long - 0.001) : on === 'sit' ? clamp(r.since, 0, c.long - 0.001) : c.t;
      else if (n === 'gather' || n === 'land' || n === 'turnL' || n === 'turnR' || n === 'paw') { if (on === n) c.t = Math.min(r.since, c.long - 0.001); } else c.t = (c.t + dt) % c.long;
    }
    r.tilt = r.grade - tip; r.roll = -(r.side - side);                          // what the movements don't have of the slope, the whole of it leans
  }

  place(r, d, dt, fresh) {
    r.lasts = d.fish;
    const lying = d.act === ACT.rest || d.act === ACT.sit ? 1 : 0.8;
    r.root.position.set(d.x, d.y + (r.up ?? 0), d.z);
    r.root.rotation.set(clamp(r.tilt, -0.85, 0.85), d.yaw, clamp(r.roll, -0.6, 0.6) * lying);
  }

  /** Its head turned to whoever it's watching. */
  gaze(r, d, dt, who) {
    const most = r.v < 0.5 ? TURNS[ACTS[d.act]] ?? 0 : 0;
    let want = 0, tip = 0;
    if (most) {
      let n = null, m = d.act === ACT.alert ? 170 : KIND.LOOKS;
      for (const p of who) { const e = Math.hypot(p.x - d.x, p.z - d.z); if (e < m) { m = e; n = p; } }
      if (n) { const off = turnTo(Math.atan2(d.x - n.x, d.z - n.z) - d.yaw); if (Math.abs(off) < 2.9) { want = clamp(off, -most, most); if (d.act !== ACT.stand) tip = clamp(Math.atan2(n.y - d.y - 0.9 * r.tall, m), -0.7, 0.35); } }
    }
    const k = 1 - Math.exp(-dt * 5);
    r.look += (want - r.look) * k; r.tip += (tip - r.tip) * k;
    if (Math.abs(r.look) + Math.abs(r.tip) < 0.01) return;
    r.root.updateMatrixWorld();
    let turned = d.yaw;
    for (const [n, share] of NECK) {
      const b = r.bones[n], p = b.parent.getWorldQuaternion(this.p);
      turned += r.look * share;
      this.q.setFromAxisAngle(this.v.set(Math.cos(turned), 0, -Math.sin(turned)), r.tip * share).multiply(TURN.setFromAxisAngle(Y, r.look * share));
      b.quaternion.premultiply(p).premultiply(this.q).premultiply(p.invert());
      b.updateMatrixWorld();
    }
  }
}
const TURN = new THREE.Quaternion();
