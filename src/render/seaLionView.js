// The Steller sea lions as seen: the animals made in Blender (blender/sealion.py), going about as game/seaLions.js has them do. Built as the harbor seals are
// (sealView.js); what's their own is here: two bodies, the bull's with his mane and the females' and young ones', each with its own movements;
// getting up, lying down, plunging, diving and coming up, which are gone through once; walking on all fours; leaping along; and their coats, which are vertex
// colors and a tint, no pictures.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { ACT, ACTS, CARRY, going, LONG, SIZE, TIPPED } from '../game/seaLions.js';
import { bentOf } from './bent.js';
import { carried } from './motion.js';
import { ring } from './ripples.js';
import { SealView } from './sealView.js';

const LAND = new Set([ACT.sleep, ACT.side, ACT.doze, ACT.prop, ACT.preen, ACT.roar, ACT.threat, ACT.grumble, ACT.walk, ACT.hurry, ACT.climb, ACT.slide, ACT.rise, ACT.lie]);
const AFOOT = new Set([ACT.walk, ACT.hurry, ACT.climb, ACT.slide]);
const NECK = [['chest', 0.08], ['neck1', 0.2], ['neck2', 0.22], ['neck3', 0.22], ['head', 0.28]];
const LION = { FAR: 440, NEAR: 26, LAND, TURNS: { prop: 1.25, bob: 1.25, doze: 0.35, cruise: 0.5, threat: 0.3 }, LOOKS: 110, NECK, ACTS, SIZE, sleep: ACT.sleep };
const ROUGH = { hide: [0.88, 0.34], horn: [0.45, 0.3], eyes: [0.05, 0.05], whiskers: [0.5, 0.5] };      // dry, and wet
const DRIES = 300;                      // s ashore until it's dry
const EASE = { sleep: 1.6, side: 1.1, doze: 1.6, prop: 3, preen: 2.2, roar: 3, threat: 4, grumble: 2, walk: 4.5, hurry: 7, climb: 4, slide: 6, rise: 9, lie: 9, plunge: 10, haul: 6, bob: 2.6, cruise: 4, swim: 5, porpoise: 6, dive: 9, surface: 9 };       // 1/s: how fast each movement takes over from the last
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);

export class SeaLionView extends SealView {
  constructor(scene, ground, shadowed, more) { super(scene, ground, shadowed, more, LION); }

  async load() {
    const [info, gltf] = await Promise.all([fetch('assets/models/sealion.json').then((r) => r.json()), new GLTFLoader().loadAsync('assets/models/sealion.glb')]);
    this.info = info; this.model = gltf.scene;
    for (const a of gltf.animations) {
      a.tracks = a.tracks.filter((t) => !t.name.endsWith('.scale'));                        // so a young one's head can be grown
      const n = a.name.replace(info.bullPrefix, ''), carry = CARRY[n];
      if (!carry) continue;                                                                 // those that go ahead, up or down by themselves: left to the host
      const t = a.tracks.find((k) => k.name === 'pelvis.position'), end = n === 'surface' ? 1 : 0;      // (it comes up to where it is; the others start from there)
      if (!t) throw new Error(`sealion.glb: ${n} doesn’t move its trunk`);
      for (let i = 0; i < t.times.length; i++) { const k = going(n, t.times[i]) - end; t.values[i * 3 + 1] -= carry[0] * k; t.values[i * 3 + 2] -= carry[1] * k; }     // (in the bones' own axes: y ahead, z up)
    }
    this.anims = gltf.animations;
    this.warming = ['cow', 'bull'].map((b) => { const r = this.build(); this.embody(r, b); this.dress(r, 'buff'); return r; });
    for (const r of this.warming) { r.root.visible = true; for (const m of r.meshes) m.visible = true; await this.compile(r.root); r.root.visible = false; }
    this.steps = this.warming.flatMap((r) => r.meshes.map((m) => [r, m]));
  }

  /** A figure, to be used for one after another: both bodies, of which it wears one. */
  build() {
    const root = clone(this.model), r = { root, bodies: {}, hides: [], bones: {}, sea: { value: -1000 }, coat: [1, 1, 1] }, all = [];
    for (const b of ['cow', 'bull']) {
      const B = (r.bodies[b] = { near: [], afar: [], clips: {} });
      for (const n of [b, `${b}Far`]) {
        const o = root.getObjectByName(n);
        if (!o) throw new Error(`sealion.glb has no ${n}`);
        o.traverse((m) => {
          if (!m.isMesh) return;
          const name = m.material.name, mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: ROUGH[name][0], side: m.material.side });
          if (name === 'hide') r.hides.push(mat);
          carried(mat, m, { coat: 'sealion', sea: r.sea }); this.shadowed(mat);
          m.material = mat; m.receiveShadow = true; m.castShadow = name === 'hide' || name === 'horn'; m.userData.part = name; m.visible = false;
          m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 2.6);
          (n === b ? B.near : B.afar).push(m); all.push(m);
        });
      }
    }
    for (const m of all) if (m !== all[0]) m.bind(all[0].skeleton, m.bindMatrix);            // one skeleton between them
    root.traverse((o) => { if (o.isBone) r.bones[o.name] = o; });
    root.rotation.order = 'YXZ'; root.visible = false;
    r.mixer = new THREE.AnimationMixer(root);
    for (const c of this.anims) {
      const bull = c.name.startsWith(this.info.bullPrefix), n = bull ? c.name.slice(this.info.bullPrefix.length) : c.name, a = r.mixer.clipAction(c);
      a.setEffectiveWeight(0);
      r.bodies[bull ? 'bull' : 'cow'].clips[n] = { a, long: c.duration, speed: this.info.clips[n].speed, t: 0, w: 0 };
    }
    for (const b in r.bodies) { const B = r.bodies[b]; B.meshes = [...B.near, ...B.afar]; r.near = B.near; B.eyes = this.eyesOf(r); }
    r.bent = bentOf(NECK.map(([n]) => r.bones[n]));
    this.scene.add(root);
    return r;
  }

  /** Into one body or the other. */
  embody(r, body) {
    if (r.body === body) return;
    if (r.body) { for (const m of r.meshes) m.visible = false; for (const n in r.clips) r.clips[n].a.stop(); }
    const B = r.bodies[body];
    Object.assign(r, { body, near: B.near, afar: B.afar, meshes: B.meshes, clips: B.clips, eyes: B.eyes });
    for (const n in r.clips) { r.clips[n].w = 0; r.clips[n].a.play(); r.clips[n].a.setEffectiveWeight(0); }
  }
  dress(r, coat) { r.coat = this.info.coats[coat]; }

  take(d) {
    const r = this.spare.pop() ?? this.build();
    this.embody(r, d.kind === 'bull' ? 'bull' : 'cow'); this.spare.push(r);
    return super.take(d);
  }

  turns(r, d, was) {
    const C = r.clips, only = (on) => { for (const n in C) C[n].w = n === on ? 1 : 0; };
    if ((was === ACT.dive || was === ACT.plunge) && d.act === ACT.swim) { r.pitch = -TIPPED; only('swim'); C.swim.t = 0; }       // the one ends just as the other begins
    if (d.act === ACT.surface && was === ACT.swim) { r.pitch = 0; only('surface'); }
    const n = ACTS[d.act];
    if (['bob', 'roar', 'threat', 'grumble', 'preen', 'porpoise'].includes(n) && C[n].w < 0.05) C[n].t = 0;
  }

  move(r, dt, fresh) {
    const C = r.clips, on = ACTS[r.act], k = fresh ? 1 : 1 - Math.exp(-dt * EASE[on]), s = r.speed / Math.sqrt(r.size);
    let sum = 0;
    for (const n in C) { C[n].w += ((n === on ? 1 : 0) - C[n].w) * k; if (C[n].w < 0.004) C[n].w = 0; sum += C[n].w; }
    for (const n in C) {
      const c = C[n]; c.w /= sum || 1;
      if (this.info.clips[n].once) c.t = n === on ? Math.min(r.since, c.long - 0.001) : c.w ? c.t : 0;
      else c.t = (c.t + (dt * (n === 'walk' || n === 'hurry' || n === 'climb' ? clamp(r.speed / r.size / c.speed, 0, 2.2) : n === 'swim' || n === 'cruise' ? clamp(0.35 + (0.65 * s) / c.speed, 0.4, 1.9) : n === 'porpoise' ? clamp(s / c.speed, 0.7, 1.15) : 1)) / (n === 'porpoise' ? Math.sqrt(r.size) : 1)) % c.long;
    }
  }

  /** On the rock as it lies there, or in the water as it moves. */
  place(r, d, dt, fresh) {
    const land = LAND.has(d.act), k = fresh ? 1 : 1 - Math.exp(-dt * 6), G = this.ground, fx = -Math.sin(d.yaw), fz = -Math.cos(d.yaw), level = this.water(d.x, d.z);
    r.level = r.level === undefined || fresh ? level : r.level + (level - r.level) * (1 - Math.exp(-dt * 10));
    let y = d.y, pitch = 0, roll = 0;
    if (land) {
      // laid along it: the line through seven places under its belly, and lifted a little for the highest of them
      const S = r.size, at = [];
      let slope = 0, mean = 0, sq = 0, up = 0;
      for (let n = -3; n <= 3; n++) { const u = n * 0.3 * S, h = G(d.x + fx * u, d.z + fz * u); at.push([u, h]); slope += u * h; mean += h / 7; sq += u * u; }
      slope = clamp(slope / sq, -0.75, 0.75);
      for (const [u, h] of at) up = Math.max(up, h - mean - slope * u);
      const e = 0.32 * S, right = G(d.x - fz * e, d.z + fx * e), left = G(d.x + fz * e, d.z - fx * e);
      y = mean + 0.5 * Math.min(up, 0.25); pitch = Math.atan(slope); roll = clamp(Math.atan2(right - left, 2 * e), -0.32, 0.32);
      if (AFOOT.has(d.act) && y < 0.3) { const w = Math.max(r.level, -0.2) - 0.44 * S; if (y < w) { y = w; pitch *= 0.4; roll *= 0.3; } }          // where the water is deep enough, it floats
    } else if (d.act === ACT.swim) pitch = clamp(Math.atan2(r.rise, Math.max(r.speed, 0.6)), -0.95, TIPPED);
    const lift = land ? 0 : r.level * (d.act === ACT.plunge ? clamp(r.since / LONG.plunge, 0, 1) : Math.exp(Math.min(d.y, 0) * 0.35));          // the deeper, the less it feels of the waves
    r.lift = fresh ? lift : r.lift + (lift - r.lift) * (1 - Math.exp(-dt * 8));
    r.y = fresh || ACTS[r.act] in CARRY ? y : r.y + (y - r.y) * (1 - Math.exp(-dt * (land ? 9 : 14)));
    const p = d.act === ACT.swim ? 1 - Math.exp(-dt * 3) : ACTS[d.act] in CARRY ? 1 - Math.exp(-dt * 9) : k;
    r.pitch += (pitch - r.pitch) * (fresh ? 1 : p); r.roll += (roll - r.roll) * k;
    r.root.position.set(d.x, r.y + r.lift, d.z);
    r.root.rotation.set(r.pitch, d.yaw, r.roll);
    r.sea.value = r.level;
    r.sunk = d.act === ACT.swim && d.y < -0.8;
  }

  /** What it does to the water: spray, rings, a breath. */
  stir(r, d, dt, before, far) {
    if (far > 200) return;
    const passed = (t) => before < t && r.since >= t, fx = -Math.sin(d.yaw), fz = -Math.cos(d.yaw), y = r.level, S = r.size, nose = 0.9 * S;
    const hit = (on, hard, go = 0) => { this.splash(d.x + fx * on, y, d.z + fz * on, hard, fx * go, fz * go); ring(d.x + fx * on, d.z + fz * on, Math.min(0.5 + hard, 1)); };
    switch (d.act) {
      case ACT.plunge:
        if (passed(0.62 * LONG.plunge)) { hit(nose, 0.9 * S, 0.5); this.onSplash(d.x + fx * nose, y, d.z + fz * nose, Math.min(0.75 * S, 1)); }
        if (passed(0.85 * LONG.plunge)) hit(0, 0.6 * S, 0.3);
        break;
      case ACT.dive:
        if (passed(0.6)) hit(nose, 0.12);
        if (passed(1.1)) { hit(0, 0.2); this.onSplash(d.x, y, d.z, 0.22); }
        break;
      case ACT.surface: if (passed(0.9)) { hit(nose, 0.14); this.onBreath(d.x + fx * nose, y + 0.15, d.z + fz * nose, S); } break;
      case ACT.porpoise: {
        const c = r.clips.porpoise, at = c.t / c.long, was = r.leapt ?? at;           // out at the start of each round, and in again halfway
        if (was > 0.75 && at < 0.25) { hit(nose, 0.22, 0.6); if (Math.random() < 0.4) this.onBreath(d.x, y + 0.4, d.z, 0.7 * S); }
        if (was < 0.5 && at >= 0.5) { hit(nose, 0.45 * S, 0.8); this.onSplash(d.x, y, d.z, 0.4 * S); }
        r.leapt = at; return;
      }
      case ACT.bob: case ACT.cruise:
        if ((r.wake -= dt) < 0) { r.wake = d.act === ACT.bob ? 1.6 + 1.6 * Math.random() : 0.5; ring(d.x + fx * (d.act === ACT.bob ? 0 : nose), d.z + fz * (d.act === ACT.bob ? 0 : nose), d.act === ACT.bob ? 0.2 : 0.3); }
        if ((r.breath -= dt) < 0) { r.breath = 6 + 9 * Math.random(); this.onBreath(d.x, y + 0.2, d.z, 0.55 * S); }
        break;
      default:
        if (AFOOT.has(d.act) && r.speed > 0.3 && this.ground(d.x, d.z) < y - 0.08) {
          if ((r.wake -= dt) < 0) { const hard = clamp(r.speed / 2, 0.1, 1); r.wake = 0.3; hit(nose * 0.8, 0.1 + 0.4 * hard, hard); if (!r.went) { r.went = true; this.onSplash(d.x, y, d.z, 0.2 + 0.4 * hard); } }
        } else r.went = false;
    }
    r.leapt = undefined;
  }

  /** Wet or dry. */
  shade(r, dt) {
    r.wet = clamp(r.wet + (LAND.has(r.act) && r.act !== ACT.slide && r.y > 0 ? -dt / DRIES : dt / 1.5), 0, 1);
    const w = Math.sqrt(r.wet), W = this.info.wet, C = r.coat;
    for (const m of r.hides) { m.color.setRGB(C[0] * (1 + (W[0] - 1) * w), C[1] * (1 + (W[1] - 1) * w), C[2] * (1 + (W[2] - 1) * w)); m.roughness = ROUGH.hide[0] + (ROUGH.hide[1] - ROUGH.hide[0]) * w; }
  }
}
