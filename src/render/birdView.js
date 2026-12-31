// The island's birds as seen: figures made in Blender (blender/eagle.py, raven.py, gull.py), going about as the game has them do (game/flight.js).
//
// The host says where the middle of each one is, how it's turned, what it's at and for how long. The movements were made in
// Blender; some of them (taking off, landing and the like) carry the bird through the world by themselves, and there that motion
// is taken out of the clip and left to the host, by the same formula (PATHS), so that the feet stay where they're planted.
// Here: one movement runs over into the next; the head follows whoever comes near; and on the water they go by the sea as it stands just there.
//
// Nearby each has all its feathers; further off, one of few triangles stands in. They're fetched in the background as the
// island loads, and each part is drawn once underground, so no hitch gives them away.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { bentOf, remix } from './bent.js';
import { lens } from './lens.js';
import { carried } from './motion.js';

const RUNS = new Set(['flap', 'soar', 'perch', 'walk', 'float', 'swim', 'under', 'patter']);      // movements that go round and round, and aren't timed by the host

const NECK = [['neck1', 0.15], ['neck2', 0.2], ['neck3', 0.25], ['head', 0.4]];      // how a look round is shared out along it
const UP = new THREE.Vector3(0, 1, 0);
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const turnTo = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class BirdView {
  /** B: what sets this kind apart: file (its model) · K (its game's: ACT, ACTS, KINDS, PATHS, SOLE, STANDS …) · FAR, NEAR: m, not drawn beyond the one, nor with all its
   *  feathers beyond the other · ROUGH: by material · coat(material): is that drawn in the inks for an animal's coat (true), or a black, gray or white bird's ('plume' …)? · LOOKS: m, it looks at whoever is within this ·
   *  TILT: how far it lays its head over as it does · EASE: 1/s, how fast each movement takes over from the last (the rest: 6) · FROM: where in a wingbeat it begins, by what it did before · REACH: m, half as wide as it gets ·
   *  NECK: how a look round is shared out along it, if not as most have it · SEA: does it dive, so that what's under water is dim (motion.js)? · CALLED: other names for clips · OVER: m, how much higher than afloat its trunk is in one · TURN: 1/s, how quickly its head comes round (13) */
  /** ground(x, z): as drawn. water(x, z): how high the water stands there now, less its usual level. people(): [{ x, y, z }], everyone as drawn (their eyes).
   *  splash(x, y, z, hard): something hits the water. compile(root): get its shaders ready, without holding anything up. */
  constructor(B, scene, ground, shadowed, { people, water, splash, compile }) {
    Object.assign(this, { B, scene, ground, shadowed, people, water, splash, compile });
    this.ready = false;
    this.rigs = new Map();              // id → the figure drawn for it
    this.spare = Object.fromEntries(B.K.KINDS.map((k) => [k, []]));
    this.onSplash = () => {};           // (x, y, z)
    this.frame = 0;
    this.q = new THREE.Quaternion(); this.p = new THREE.Quaternion(); this.v = new THREE.Vector3(); this.w = new THREE.Vector3();
  }

  async load() {
    const { ACT, KINDS, PATHS, STANDS, WET, SOLE, AFLOAT } = this.B.K, gltf = await new GLTFLoader().loadAsync(`assets/models/${this.B.file}.glb`);
    this.model = gltf.scene;
    for (const c of gltf.animations) {
      c.name = this.B.CALLED?.[c.name] ?? c.name;
      const t = c.tracks.find((k) => k.name === 'pelvis.position'), path = PATHS[c.name];         // (in the bones' own axes: y ahead, z up)
      if (!t) throw new Error(`${this.B.file}.glb: ${c.name} doesn't move its trunk`);
      t.values = t.values.slice();                                                               // (clips that hold it alike share these in the file: each would be moved again for every other one)
      for (let i = 0; i < t.times.length; i++) {
        const [a, u] = path ? path(t.times[i]) : c.name === 'float' || c.name === 'dip' || WET?.has(ACT[c.name]) ? [0, AFLOAT + (this.B.OVER?.[c.name] ?? 0)] : STANDS.has(ACT[c.name]) ? [0, SOLE] : [0, 0];
        t.values[i * 3 + 1] -= a; t.values[i * 3 + 2] -= u;
      }
    }
    this.anims = gltf.animations;
    this.warming = KINDS.map((k) => this.build(k));
    for (const r of this.warming) { r.root.visible = true; for (const m of r.all) m.visible = true; for (const o of [r.root, ...r.extra]) { await this.compile(o); o.visible = false; } }
    this.steps = this.warming.flatMap((r) => r.all.map((m) => [r, m]));
  }

  /** A figure of one kind, to be used for one bird after another. */
  build(kind) {
    const root = clone(this.model), r = { kind, root, near: [], afar: [], extra: [], bones: {}, sea: this.B.SEA ? { value: -1000 } : null, murk: { value: 1 } }, B = this.B;
    for (const n of B.K.KINDS.flatMap((k) => [k, `${k}Far`])) {
      const o = root.getObjectByName(n);
      if (!o) throw new Error(`${B.file}.glb has no ${n}`);
      if (!n.startsWith(kind)) { o.removeFromParent(); continue; }
      o.traverse((m) => {
        if (!m.isMesh) return;
        const name = m.material.name, mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: B.ROUGH[name] ?? 0.8, side: m.material.side });
        carried(mat, m, { coat: B.coat(name, kind), sea: r.sea, murk: r.murk }); this.shadowed(mat);
        m.material = mat; m.receiveShadow = true; m.castShadow = name !== 'eyes';
        m.boundingSphere = new THREE.Sphere(new THREE.Vector3(), B.REACH);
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
    r.bent = bentOf((B.NECK ?? NECK).map(([n]) => r.bones[n]));
    this.scene.add(root);
    this.furnish(r);
    r.all = [...r.meshes, ...r.extra];
    return r;
  }

  /** Draw every part once, far underground, a mesh a frame. */
  warm(camera) {
    const at = this.steps.shift(), y = camera.position.y - 400;
    for (const r of this.warming) { r.root.visible = !!at && at[0] === r; for (const m of r.all) { m.visible = !!at && at[1] === m; m.frustumCulled = false; } }
    if (at) { for (const o of [at[0].root, ...at[0].extra]) { o.position.set(camera.position.x, y, camera.position.z); o.updateMatrixWorld(); } return; }
    for (const r of this.warming) { for (const m of r.meshes) m.frustumCulled = true; this.spare[r.kind].push(r); }
    this.warming = null; this.ready = true;
  }

  /** all: those about, as where() gives them (flight.js). */
  update(camera, dt, all) {
    if (!this.ready) { if (this.steps) this.warm(camera); return; }
    const c = camera.position, here = new Set(), who = this.people();
    camera.getWorldDirection(this.w);
    const f = this.w.clone();
    let built = 0;
    this.frame++;
    for (const d of all) {
      const x = d.x - c.x, y = d.y - c.y, z = d.z - c.z, far = Math.hypot(x, y, z);
      const near = far / (lens.takes(x, z, 1, 0.1) ? lens.zoom : 1);          // how near it looks: through binoculars (lens.js), nearer than it is
      if (near > this.B.FAR) continue;
      let r = this.rigs.get(d.id);
      if (!r && !this.spare[d.kind].length && built++) continue;            // (a new figure takes some ms to put together: one a frame)
      here.add(d.id);
      if (!r) this.rigs.set(d.id, (r = this.take(d)));
      this.pose(r, d, near, dt, who, near < 12 || x * f.x + y * f.y + z * f.z > -3);
    }
    for (const [id, r] of this.rigs) if (!here.has(id)) { r.root.visible = false; for (const m of r.extra) m.visible = false; this.spare[r.kind].push(r); this.rigs.delete(id); }
  }

  /** A figure for one that has just come into sight. */
  take(d) {
    const r = this.spare[d.kind].pop() ?? this.build(d.kind), late = [...d.id].reduce((s, ch) => (s * 31 + ch.charCodeAt(0)) % 997, 7) / 997;
    r.root.scale.setScalar(d.size);
    Object.assign(r, { fresh: true, odd: Math.floor(late * 4), act: null, since: 0, last: null, lift: 0, look: 0, tip: 0, lean: 0, heed: 0, minds: 0, pecks: 0, far: 1e9 });
    for (const n in r.clips) { r.clips[n].w = 0; r.clips[n].t = late * r.clips[n].long; }
    r.root.visible = true;
    return r;
  }

  /** far: m, how far off it looks. */
  pose(r, d, far, dt, who, seen) {
    for (const m of r.all) (m.userData.was ??= new THREE.Matrix4()).copy(m.matrixWorld);
    const p = r.root.position, fresh = r.fresh || Math.hypot(d.x - p.x, d.z - p.z) > 12, before = r.since;
    r.fresh = false; r.far = far; r.last = r.act;
    const { ACTS } = this.B.K;
    if (r.act !== d.act) this.begin(r, ACTS[d.act], r.act === null ? null : ACTS[r.act]);
    r.act = d.act; r.since = d.since;
    if (!fresh && r.last === r.act) this.during(r, d, before);

    for (const m of r.near) m.visible = far < this.B.NEAR;
    for (const m of r.afar) m.visible = far >= this.B.NEAR;
    const shade = !d.extra || far < 22 * (r.shade ? 1.1 : 1);                   // (a guest at the herring, one of many: its shadow matters only close by)
    if (shade !== r.shade) { r.shade = shade; for (const m of r.meshes) { m.userData.casts ??= m.castShadow; m.castShadow = shade && m.userData.casts; } }     // (casts: as it was built, by whichever kind)
    this.move(r, dt, fresh);
    this.place(r, d, dt, fresh);
    if (fresh || (seen && (far < (d.extra ? 22 : 70) || (this.frame + r.odd) % (far < 180 ? 2 : 4) === 0))) {                   // (far off, nobody sees that the wings move at half the rate)
      for (const n in r.clips) { const k = r.clips[n]; k.a.setEffectiveWeight(k.w); if (k.w > 0) k.a.time = k.t; }
      remix(r.mixer, r.bent);
      if (far < 160) this.gaze(r, d, dt, who);
    }
    r.root.updateMatrixWorld();
    this.carry(r, d, dt, far);
    if (fresh) for (const m of r.all) m.userData.was.copy(m.matrixWorld);
  }

  /** What else a figure has, put in r.extra. */
  furnish() {}
  /** It's still at the same thing; `before`: how far in it was. */
  during(r, d, before) {
    const { ACT } = this.B.K;
    if (ACT.settle !== undefined && d.act === ACT.settle && before < 0.85 && r.since >= 0.85) this.wets(r, d, 0.35);
  }
  /** Into the water. */
  wets(r, d, hard) { const p = r.root.position, y = p.y - 0.05; this.splash(p.x, y, p.z, hard, -Math.sin(d.yaw) * hard, -Math.cos(d.yaw) * hard); this.onSplash(p.x, y, p.z); }

  /** One movement gives way to another: where in the new one it begins. (Taking off ends part way through a wingbeat.) */
  begin(r, now, was) {
    if (now === 'flap') r.clips.flap.t = r.clips.flap.long * (this.B.FROM[was] ?? 0);
    if (now === 'soar' && was) r.clips.soar.t = 0;
    if (now === 'perch' && was) r.clips.perch.t = 0;
    r.minds = 0;
  }

  /** How much of each movement, and where in it. */
  move(r, dt, fresh) {
    const { ACTS, PATHS } = this.B.K, C = r.clips, on = ACTS[r.act], k = fresh ? 1 : 1 - Math.exp(-dt * (this.B.EASE[on] ?? 6));
    let sum = 0;
    for (const n in C) { C[n].w += ((n === on ? 1 : 0) - C[n].w) * k; if (C[n].w < 0.004) C[n].w = 0; sum += C[n].w; }
    for (const n in C) {
      const c = C[n]; c.w /= sum || 1;
      if (n === on && !RUNS.has(n)) c.t = PATHS[n] ? Math.min(r.since, c.long - 0.001) : r.since % c.long;
      else if ((n === 'perch' || n === 'float') && r.minds) { /* watching someone: held */ } else if (!PATHS[n]) c.t = (c.t + dt) % c.long;
    }
  }

  /** Where it is, set down on the ground or the water as they're drawn. */
  place(r, d, dt, fresh) {
    let lift = 0;
    const { ACT, STANDS, SOLE } = this.B.K, foot = d.y - SOLE * d.size, wet = this.afloat(d);
    if (wet > 0) lift = this.water(d.x, d.z) * wet;
    else if ((STANDS.has(d.act) || d.act === ACT.takeoff || d.act === ACT.land) && r.far < 200) { const g = this.ground(d.x, d.z) - foot; if (Math.abs(g) < 0.45) lift = STANDS.has(d.act) ? g : Math.max(g, 0); }
    r.lift = fresh ? lift : r.lift + (lift - r.lift) * (1 - Math.exp(-dt * 12));
    r.root.position.set(d.x, d.y + r.lift, d.z);
    r.root.rotation.set(d.pitch, d.yaw, d.bank);
  }

  /** How far it goes by the water rather than the ground: 0..1. */
  afloat(d) {
    const { ACT } = this.B.K;
    if (ACT.float === undefined) return 0;
    return d.act === ACT.float || d.act === ACT.dip ? 1 : d.act === ACT.rise ? clamp(1.2 - d.since / 0.9, 0, 1) : d.act === ACT.settle ? clamp(d.since / 0.8, 0, 1) : 0;
  }

  /** Its head turned to whoever has come near, up in its tree or down on the sand: for a while, and then it has seen enough of them. */
  gaze(r, d, dt, who) {
    let yaw = 0, tip = 0, n = null, m = this.B.LOOKS;
    const p = r.root.position, C = r.clips.perch, u = C.t / C.long;
    r.heed += dt;
    if (d.act === this.B.K.ACT.perch) {
      for (const q of who) { const e = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z); if (e < m) { m = e; n = q; } }
      if (n && !r.minds && r.heed > 3.5 && (u < 0.09 || u > 0.94)) { r.minds = Math.random() < 0.5 ? 1 : -1; r.heed = 0; } else if (r.minds && (!n || r.heed > 7)) { r.minds = 0; r.heed = 0; }      // (only as its head comes round to the front by itself)
      if (r.minds && n) {
        const off = turnTo(Math.atan2(p.x - n.x, p.z - n.z) - d.yaw);
        yaw = Math.abs(off) > 3 ? r.look : clamp(off, -2.7, 2.7); tip = clamp(Math.atan2(n.y - p.y - 0.25, Math.hypot(n.x - p.x, n.z - p.z)), -1.25, 0.5);
      }
    }
    this.turn(r, d, dt, yaw, tip);
  }

  /** Its head brought round: yaw from the front, tip up. */
  turn(r, d, dt, yaw, tip) {
    const k = 1 - Math.exp(-dt * (this.B.TURN ?? 13));                          // (quickly, as birds do)
    r.look += (yaw - r.look) * k; r.tip += (tip - r.tip) * k; r.lean += (r.minds * this.B.TILT - r.lean) * k * 0.6;
    if (Math.abs(r.look) + Math.abs(r.tip) + Math.abs(r.lean) < 0.01) return;
    r.root.updateMatrixWorld();
    let turned = d.yaw;
    for (const [name, share] of this.B.NECK ?? NECK) {
      const b = r.bones[name], up = b.parent.getWorldQuaternion(this.p);
      turned += r.look * share;
      this.q.setFromAxisAngle(this.v.set(Math.cos(turned), 0, -Math.sin(turned)), r.tip * (name === 'head' ? 0.7 : share * 0.5));
      this.q.multiply(QY.setFromAxisAngle(UP, r.look * share));
      if (name === 'head' && r.lean) this.q.premultiply(QY.setFromAxisAngle(this.v.set(-Math.sin(turned), 0, -Math.cos(turned)), r.lean));                     // on one side
      b.quaternion.premultiply(up).premultiply(this.q).premultiply(up.invert());
      b.updateMatrixWorld();
    }
  }

  /** What it has with it. */
  carry() {}

  /** For the shadows a fire throws. */
  casters() { return this.ready ? [...this.rigs.values()].filter((r) => r.root.visible && r.far < 60).map((r) => r.root) : []; }
}
const QY = new THREE.Quaternion();
