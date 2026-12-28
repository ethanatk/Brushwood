// The river otters as seen: the animal made in Blender (blender/otter.py), going about as game/otters.js has it do. Built as the birds are (birdView.js); what's its own is here:
// ashore it lies along the ground as that slopes, and its feet go as fast as it does; in the water it rides the waves the less the deeper it is; going in, diving and climbing out carry it
// along by themselves, and there that motion is taken out of the clip and left to the host (ENDS); it's dark, sleek and spiky until it has shaken itself and dried; what's
// under water is only dimly seen (motion.js `sea`); and its head comes round to whoever is near.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { GAITS, LAND, OTTER } from '../game/otters.js';
import { smooth } from '../game/flight.js';
import { bentOf } from './bent.js';
import { BirdView } from './birdView.js';
import { SHINES, shining } from './eyeShine.js';
import { carried } from './motion.js';
import { ring as rings } from './ripples.js';

/** What sets the otter apart, on top of what the birds have (birdView.js); the mink and the sea otter are drawn by the same rules, with their own (minkView.js, seaOtterView.js).
 *  GAITS, LAND: its game's · PARTS: the meshes of its hide, its coat dry and wet, the figure for far off, and its catch · SLEEK: how rough its hide is when that's wet · NOSE: m, how far that is before its middle · BULK: how much
 *  it stirs the water, an otter being 1 · STRETCH: m, half as long as the ground it stands on · WARM: do its eyes shine orange? · TURNS: rad, how far round it looks at somebody, in what · SHUT: what else its eyes don't show in · REELS: s into shaking itself at which drops fly */
const KIND = {
  file: 'otter', K: OTTER, FAR: 260, NEAR: 16, REACH: 1.3, LOOKS: 70, GAITS, LAND, NOSE: 0.55, BULK: 1, STRETCH: 0.3, WARM: true, REELS: [0.35, 0.65, 0.95],
  PARTS: { near: 'otter', dry: 'otterCoat', drenched: 'otterWet', afar: 'otterFar', fishes: 'fish' },
  EASE: { stand: 5, alert: 7, sit: 4, rest: 2.5, groom: 4, roll: 4, eat: 4, shake: 14, walk: 9, lope: 11, run: 14, slide: 9, enter: 18, paddle: 5, float: 3.5, dive: 14, swim: 5, out: 14 },
  TURNS: { stand: 0.6, alert: 1.1, sit: 0.9, float: 1.2, paddle: 0.7 },
  ROUGH: { hide: 0.85, coat: 0.8, wet: 0.4, horn: 0.45, eyes: 0.05, whiskers: 0.5, fish: 0.35 }, SLEEK: 0.5,       // and its hide when that's wet
};
const NECK = [['neck', 0.3], ['nape', 0.3], ['head', 0.4]];      // how a look round is shared out along it
const UP = new THREE.Vector3(0, 1, 0);
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const turnTo = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class OtterView extends BirdView {
  /** otters: the game's (for the water where they are). lamps(): lights shining (fireLight.js). The rest as for the birds. */
  constructor(otters, scene, ground, shadowed, sight, kind = KIND) {
    super(kind, scene, ground, shadowed, sight);
    this.otters = otters; this.lamps = sight.lamps ?? (() => []);
    this.about = [];                    // all of them that are about, drawn or not
    this.sparks = [];                   // eyes shining this frame: [{ x, y, z, bright }]
    this.onShake = () => {};            // (x, y, z)
  }

  async load() {
    const [info, gltf] = await Promise.all([fetch(`assets/models/${this.B.file}.json`).then((r) => r.json()), new GLTFLoader().loadAsync(`assets/models/${this.B.file}.glb`)]);
    const { ENDS, LONG, STARTS } = this.B.K;
    this.wet = info.wet; this.model = gltf.scene; this.anims = gltf.animations;
    for (const c of this.anims) {
      const e = ENDS[c.name], from = STARTS?.[c.name] ?? { on: 0, up: 0 };          // (STARTS: where one begins, if not at its own middle)
      if (!e) continue;
      const t = c.tracks.find((k) => k.name === 'pelvis.position');
      if (!t) throw new Error(`${this.B.file}.glb: ${c.name} doesn't move its trunk`);
      t.values = t.values.slice();
      for (let i = 0; i < t.times.length; i++) { const k = smooth(0.08, 0.95, t.times[i] / LONG[c.name]); t.values[i * 3 + 1] -= from.on + e.on * k; t.values[i * 3 + 2] -= from.up + e.up * k; }          // (in the bones' own axes: y ahead, z up)
    }
    const r = this.build('adult');
    this.warming = [r]; r.root.visible = true;
    for (const m of r.all) m.visible = true;
    await this.compile(r.root); r.root.visible = false;
    this.steps = r.all.map((m) => [r, m]);
  }

  build(kind) {
    const root = clone(this.model), r = { kind, root, near: [], afar: [], extra: [], dry: [], drenched: [], fishes: [], hides: [], bones: {}, sea: { value: -1000 }, murk: { value: 1 } }, { PARTS, ROUGH, REACH } = this.B;
    for (const into in PARTS) {
      const n = PARTS[into]; r[into] ??= [];
      const o = root.getObjectByName(n);
      if (!o) throw new Error(`${this.B.file}.glb has no ${n}`);
      o.traverse((m) => {
        if (!m.isMesh) return;
        const name = m.material.name, mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: ROUGH[name] ?? 0.8, side: m.material.side });
        carried(mat, m, { coat: true, sea: r.sea, murk: r.murk }); this.shadowed(mat);
        m.material = mat; m.receiveShadow = true; m.castShadow = name !== 'eyes' && name !== 'whiskers'; m.userData.part = name;
        m.boundingSphere = new THREE.Sphere(new THREE.Vector3(), REACH);
        if (name === 'hide') r.hides.push(mat);
        r[into].push(m);
      });
    }
    r.meshes = r.all = Object.keys(PARTS).flatMap((n) => r[n]);
    for (const m of r.meshes) if (m !== r.meshes[0] && m.isSkinnedMesh) m.bind(r.meshes[0].skeleton, m.bindMatrix);      // one skeleton between them
    root.traverse((o) => { if (o.isBone) r.bones[o.name] = o; });
    r.eyes = this.eyesOf(r);
    root.rotation.order = 'YXZ'; root.visible = false;
    r.mixer = new THREE.AnimationMixer(root);
    r.clips = Object.fromEntries(this.anims.map((c) => { const a = r.mixer.clipAction(c); a.play(); a.setEffectiveWeight(0); return [c.name, { a, long: c.duration, t: 0, w: 0 }]; }));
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
      out.push([at, new THREE.Vector3(side * 0.6, 0.25, -0.75).transformDirection(m.bindMatrix).transformDirection(head)]);
    }
    return out;
  }

  update(camera, dt, all) {
    super.update(camera, dt, all);
    this.about = all; this.sparks = [];
    const { ACT } = this.B.K, lamps = this.ready ? this.lamps() : [], c = camera.position;
    if (lamps.length) for (const r of this.rigs.values()) if (r.act !== ACT.rest && r.act !== ACT.hid && r.act !== ACT.swim && r.act !== ACT.dive && !this.B.SHUT?.has(r.act) && r.root.position.distanceTo(c) < SHINES) shining(r.bones.head, r.eyes, c, lamps, this.sparks, this.B.WARM);
  }

  take(d) { return Object.assign(super.take(d), { v: 0, at: { x: d.x, y: d.y, z: d.z, yaw: d.yaw }, pitch: 0, roll: 0, level: null, wake: 0 }); }

  pose(r, d, far, dt, who, seen) {
    const { LAND, NEAR, ROUGH, SLEEK } = this.B, { STANDS } = this.B.K;
    if (dt > 0) { const v = Math.min(Math.hypot(d.x - r.at.x, d.z - r.at.z) / dt, 7), spun = Math.abs(turnTo(d.yaw - r.at.yaw)) / dt; r.v += (Math.max(v, LAND.has(d.act) && !STANDS.has(d.act) ? Math.min(spun, 4) * 0.12 : 0) - r.v) * (1 - Math.exp(-dt * 12)); }
    r.at = { x: d.x, y: d.y, z: d.z, yaw: d.yaw };
    super.pose(r, d, far, dt, who, seen);
    const near = far < NEAR, w = Math.sqrt(clamp(d.fish, 0, 1)), wet = d.fish > 0.5;
    for (const m of r.dry) m.visible = near && !wet;
    for (const m of r.drenched) m.visible = near && wet;
    for (const m of r.fishes) m.visible = near && r.clips.eat.w > 0.5;
    for (const m of r.hides) { m.color.setScalar(1 + (this.wet - 1) * w); m.roughness = ROUGH.hide + (SLEEK - ROUGH.hide) * w; }
    if (dt > 0 && far < 130) this.stir(r, d, dt);
  }

  /** The dive, and the way in, end just as swimming begins, and climbing out as it stands: no running over from the one into the other there. */
  begin(r, now, was) {
    if (this.B.K.ENDS[was] && now === (was === 'out' ? 'stand' : 'swim')) { for (const n in r.clips) r.clips[n].w = n === now ? 1 : 0; r.clips[now].t = 0; r.pitch = 0; }
    r.passed = 0;
  }

  move(r, dt, fresh) {
    const { GAITS, EASE } = this.B, { ACTS, LONG } = this.B.K, C = r.clips, on = ACTS[r.act], k = fresh ? 1 : 1 - Math.exp(-dt * EASE[on]), s = r.v / r.root.scale.x;
    let sum = 0;
    for (const n in C) { C[n].w += ((n === on ? 1 : 0) - C[n].w) * k; if (C[n].w < 0.004) C[n].w = 0; sum += C[n].w; }
    for (const n in C) {
      const c = C[n]; c.w /= sum || 1;
      if (GAITS[n]) c.t = (c.t + dt * (n === 'slide' ? 1 : n === 'paddle' || n === 'swim' ? clamp(0.35 + (0.65 * s) / GAITS[n], 0.4, 1.9) : clamp(s / GAITS[n], 0.15, 2.2))) % c.long;
      else if (LONG[n]) { if (n === on) c.t = Math.min(r.since, c.long - 0.001); } else if (n === on) c.t = r.since % c.long;
    }
  }

  /** On the ground as it lies there, or in the water as it moves. */
  place(r, d, dt, fresh) {
    const { LAND, STRETCH } = this.B, { ACT } = this.B.K, G = this.ground, land = LAND.has(d.act), size = d.size, k = fresh ? 1 : 1 - Math.exp(-dt * 9);
    let pitch = 0, roll = 0, lift = 0;
    if (land) {
      if (r.far < 200) { const g = G(d.x, d.z) - d.y; if (Math.abs(g) < 0.6) lift = g; }
      if (r.far < 60) {
        const e = STRETCH * size, fx = -Math.sin(d.yaw) * e, fz = -Math.cos(d.yaw) * e, a = G(d.x + fx, d.z + fz), b = G(d.x - fx, d.z - fz), q = G(d.x - fz * 0.5, d.z + fx * 0.5), p = G(d.x + fz * 0.5, d.z - fx * 0.5);
        const up = d.act === ACT.sit ? 0.35 : 1;                               // (sitting up, it keeps upright)
        pitch = clamp(Math.atan2(a - b, 2 * e), -0.8, 0.8) * up; roll = clamp(Math.atan2(p - q, e), -0.6, 0.6) * up;
        lift += clamp((a + b) / 2 - G(d.x, d.z), -0.08, 0.12);
      }
    }
    const w = this.otters.wet(d.x, d.z), waves = w ? this.water(d.x, d.z) : 0;
    r.level = w ? w.y + waves : null;
    if (!land && w) lift = waves * Math.exp(Math.min(d.y - w.y, 0) * 0.8) * (d.act === ACT.enter ? clamp(d.since, 0, 1) : d.act === ACT.out ? clamp(1 - d.since, 0, 1) : 1);
    r.lift = fresh ? lift : r.lift + (lift - r.lift) * (1 - Math.exp(-dt * 14));
    r.pitch += (pitch - r.pitch) * k; r.roll += (roll - r.roll) * k;
    r.root.position.set(d.x, d.y + r.lift, d.z);
    r.root.rotation.set(d.pitch + r.pitch, d.yaw, r.roll);
    r.sea.value = r.level ?? -1000;
  }

  /** What it does to the water. */
  stir(r, d, dt) {
    const { LAND, NOSE, BULK, REELS } = this.B, { ACT, LONG } = this.B.K;
    const before = r.passed ?? 0, now = d.since, passed = (t) => before < t && now >= t, fx = -Math.sin(d.yaw), fz = -Math.cos(d.yaw), y = r.level, nose = NOSE * d.size, ring = (x, z, hard) => rings(x, z, hard * BULK);
    r.passed = now;
    if (d.act === ACT.shake) { for (const t of REELS) if (passed(t)) this.splash(d.x, d.y + 0.2 * BULK, d.z, 0.12 * BULK, 0, 0); if (passed(0.2)) this.onShake(d.x, d.y + 0.2 * BULK, d.z); return; }
    if (y === null) return;
    if (d.act === ACT.enter) {
      if (passed(0.45 * LONG.enter)) { ring(d.x + fx * nose, d.z + fz * nose, 0.9); this.splash(d.x + fx * nose, y, d.z + fz * nose, 0.32 * BULK, fx * 0.4, fz * 0.4); this.onSplash(d.x, y, d.z, 0.5 * BULK); }
      if (passed(0.82 * LONG.enter)) ring(d.x, d.z, 0.7);
    } else if (d.act === ACT.dive) {
      if (passed(0.27 * LONG.dive)) ring(d.x + fx * nose, d.z + fz * nose, 0.5);
      if (passed(0.62 * LONG.dive)) { ring(d.x, d.z, 0.6); this.onSplash(d.x, y, d.z, 0.15 * BULK); }
    } else if (d.act === ACT.float) {
      if (passed(0.15)) { ring(d.x, d.z, 0.5); this.onSplash(d.x, y, d.z, 0.1 * BULK); }
      if ((r.wake -= dt) < 0) { r.wake = 1.4 + 1.4 * Math.random(); ring(d.x, d.z, 0.14); }
    } else if (d.act === ACT.paddle) { if ((r.wake -= dt) < 0) { r.wake = 0.75; ring(d.x + fx * nose, d.z + fz * nose, 0.2); } } else if (LAND.has(d.act) && r.v > 0.3 && (r.wake -= dt) < 0) {
      r.wake = clamp(0.4 / r.v, 0.12, 0.5); const hard = clamp(r.v / 4, 0.05, 0.6);
      ring(d.x, d.z, 0.25 + hard * 0.5);
      if (r.v > 1.2) { this.splash(d.x + fx * 0.2, y, d.z + fz * 0.2, 0.3 * hard * BULK, fx * hard, fz * hard); this.onSplash(d.x, y, d.z, 0.5 * hard * BULK); }
    }
  }

  /** Its head turned to whoever it's watching. */
  gaze(r, d, dt, who) {
    const most = this.B.TURNS[this.B.K.ACTS[d.act]] ?? 0;
    let want = 0;
    if (most) {
      let n = null, m = this.B.LOOKS;
      for (const p of who) { const e = Math.hypot(p.x - d.x, p.z - d.z); if (e < m) { m = e; n = p; } }
      if (n) { const off = turnTo(Math.atan2(d.x - n.x, d.z - n.z) - d.yaw); want = Math.abs(off) > 2.5 ? 0 : clamp(off, -most, most); }
    }
    r.look += (want - r.look) * (1 - Math.exp(-dt * 5));
    if (Math.abs(r.look) < 0.01) return;
    r.root.updateMatrixWorld();
    for (const [n, k] of NECK) {
      const b = r.bones[n], p = b.parent.getWorldQuaternion(this.p);
      this.q.setFromAxisAngle(UP, r.look * k);
      b.quaternion.premultiply(p).premultiply(this.q).premultiply(p.invert());
      b.updateMatrixWorld();
    }
  }
}
