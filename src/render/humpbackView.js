// The humpback whales as seen: the animals made in Blender (blender/humpback.py), going about as game/humpbacks.js has them do.
//
// The host says where each began what it's at, and how far into it it is; a movement that carries it along does so by itself, so that nothing is made up here but how it runs
// from lying still into swimming and back, how it leans into a turn, and how it lifts with the swell. What it does to the water, its breath and the great splashes are
// whaleWater.js's. Under water it is soon lost to sight (motion.js `sea`).
//
// They're drawn far out, since a spout is seen from miles off. Close by all of one is there; from 130 m on, one of few triangles stands in.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { ACTS, EASES, LONG, middle, SPEED } from '../game/humpbacks.js';
import { atmos } from './atmosphere.js';
import { lens } from './lens.js';
import { carried, motion, MOTION_NONE, MOTION_OUT, whales } from './motion.js';
import { WhaleWash, WhaleWater } from './whaleWater.js';

const FAR = 2500, NEAR = 130;           // m: not drawn beyond the one, nor with all its triangles beyond the other
const FINE = 420;                       // m: how near it looks when the water running off it is worth throwing
const ROUGH = { hide: 0.34, horn: 0.8, eyes: 0.05 };
const MURK = { value: 9 };              // how much sooner than a seal it's lost in the water: its back would have a pale rim otherwise
/** What drawing a kind of whale depends on; the orcas (orcaView.js) have their own. under: m below the surface that it swims. stir: how much of a humpback's stir it makes in the water, for its size. rate: how fast its movements go by. */
const KIND = { model: 'humpback', coat: 'humpback', rough: ROUGH, acts: ACTS, long: LONG, eases: EASES, speed: SPEED, under: 2.9, stir: 1, middle, swell: 4, parts: /^(body|fluke|fin)/,
  wears: (w) => ({ near: new Set(['body', `fluke_${w.fluke}`, `fin_${w.fin}`]), far: new Set(['bodyFar', `flukeFar_${w.fluke}`, `finFar_${w.fin}`]) }) };
const LEAN = 1.5;                       // rad for each rad/s it turns
const clamp = (v, a, b) => Math.min(Math.max(v, a), b), smooth = (k) => k * k * (3 - 2 * k);
const turnTo = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class HumpbackView {
  /** water(x, z): how high the sea stands there now. wind(): how hard it blows, 1 a breeze. compile(root): get its shaders ready. */
  constructor(scene, shadowed, { water, compile, wind = () => 1, sea = null }, kind = KIND) {
    Object.assign(this, { scene, shadowed, water, compile, wind, kind });
    this.ready = false;
    this.rigs = new Map();              // id → the figure drawn for it
    this.spare = [];
    this.onBlow = () => {};             // (x, y, z, size): one breathes out
    this.onSplash = () => {};           // (x, y, z, size): something of it strikes the water: 1 all of it, 0.65 the flukes, 0.45 a flipper
    this.waters(sea);
    this.p = new THREE.Vector3(); this.inv = new THREE.Matrix4();
  }

  /** The water they stir. (sea: another kind's, to be shared.) */
  waters() {
    this.sea = new WhaleWater(this.scene, atmos, { motion: [MOTION_OUT, MOTION_NONE], thin: motion.uTimePrev });
    this.heard(this.sea);
  }
  /** What they do to it, told on, for its sounds. */
  heard(sea) {
    const { blow, splash } = sea;
    sea.blow = (x, y, z, vx, vz, big, floor) => { blow.call(sea, x, y, z, vx, vz, big, floor); this.onBlow(x, y, z, big); };
    sea.splash = (x, z, size, how) => { splash.call(sea, x, z, size, how); this.onSplash(x, how?.floor ?? 0, z, size); };
  }
  /** Once a frame, after them. */
  flow() {
    this.sea.windy.value = 0.7 + 1.1 * this.wind();
    if (this.time > atmos.uTime.value) this.sea.clear();
    this.time = atmos.uTime.value;
    this.sea.update();
  }

  async load() {
    const [info, gltf] = await Promise.all([fetch(`assets/models/${this.kind.model}.json`).then((r) => r.json()), new GLTFLoader().loadAsync(`assets/models/${this.kind.model}.glb`)]);
    this.info = info; this.model = gltf.scene; this.anims = gltf.animations;
    const r = this.build(); this.warming = r;
    r.root.visible = true; for (const m of r.meshes) m.visible = true;
    await this.compile(r.root); r.root.visible = false;
    this.steps = [...r.meshes, 'water'];
  }

  /** A figure, to be used for one whale after another: every fluke and fin there is, of which it wears one. */
  build() {
    const root = new THREE.Group(), body = clone(this.model), r = { root, meshes: [], sea: { value: -1000 } };
    root.add(body);
    body.traverse((m) => {
      if (!m.isMesh) return;
      const name = m.material.name, mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: this.kind.rough[name], side: m.material.side });
      carried(mat, m, { coat: this.kind.coat, sea: r.sea, murk: MURK }); this.shadowed(mat);
      let part = m; for (let q = m; q; q = q.parent) if (this.kind.parts.test(q.name)) part = q;            // (the body is several meshes, one to a material)
      m.material = mat; m.receiveShadow = true; m.userData.part = part.name; m.castShadow = name === 'hide' && !/Far/.test(part.name); m.visible = false;
      m.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 10);
      r.meshes.push(m);
    });
    for (const m of r.meshes) if (m !== r.meshes[0]) m.bind(r.meshes[0].skeleton, m.bindMatrix);      // one skeleton between them
    r.back = body.getObjectByName('pelvis');
    r.wash = new WhaleWash(this.sea, body, this.info);         // (while it still stands as it was made)
    root.rotation.order = 'YXZ'; root.visible = false;
    r.mixer = new THREE.AnimationMixer(body);
    r.clips = Object.fromEntries(this.anims.map((c) => { const a = r.mixer.clipAction(c); a.setEffectiveWeight(0); return [c.name, a]; }));
    r.turn = (v, way) => (way ? v.applyQuaternion(root.quaternion) : v.applyMatrix4(root.matrixWorld));
    this.scene.add(root);
    return r;
  }

  /** Draw every part once, far underground, a mesh a frame; and a breath where nobody sees it, for the water's own shader. */
  warm(camera) {
    const at = this.steps.shift(), r = this.warming, c = camera.position;
    r.root.visible = !!at; for (const m of r.meshes) { m.visible = at === m; m.frustumCulled = !at; }
    if (!at) { this.warming = null; this.spare.push(r); this.ready = true; return; }
    if (at === 'water') this.sea.piece(2, c.x, c.y - 400, c.z, 0, 0, 0, 0.1, 0.01, 0, c.y - 500);
    r.root.position.set(c.x, c.y - 400, c.z); r.root.updateMatrixWorld();
  }

  /** all: those about, as Humpbacks.where() gives them. */
  update(camera, dt, all) {
    if (this.ready) {
      const c = camera.position, here = new Set(); let built = 0;
      for (const d of all) {
        const m = this.kind.middle(d), x = m.x - c.x, z = m.z - c.z, far = Math.hypot(x, z), near = far / (lens.takes(x, z, 9, 1) ? lens.zoom : 1);
        if (far > FAR) continue;
        let r = this.rigs.get(d.id);
        if (!r && !this.spare.length && built++) continue;                    // (a new figure takes some ms to put together: one a frame)
        here.add(d.id);
        if (!r) this.rigs.set(d.id, (r = this.take(d)));
        this.pose(r, d, m, near, dt);
      }
      for (const [id, r] of this.rigs) if (!here.has(id)) { r.root.visible = false; this.spare.push(r); this.rigs.delete(id); }
    } else if (this.steps) this.warm(camera);
    whales.count(this.kind.model, this.rigs.size);
    this.flow();
  }

  /** A figure for one that has just come. */
  take(d) {
    const r = this.spare.pop() ?? this.build(), w = this.info.whales[d.whale];
    r.wears = this.kind.wears(w);
    r.root.scale.setScalar(d.size); r.root.visible = true;
    Object.assign(r, { fresh: true, yaw: d.yaw, lean: 0, level: 0, was: null });
    return r;
  }

  /** m: where its middle is; near: m, how far off it looks. */
  pose(r, d, m, near, dt) {
    const { acts, long: LONG, eases: EASES, under } = this.kind, act = acts[d.act], once = !!this.info.clips[act]?.once, on = near < NEAR ? r.wears.near : r.wears.far, moved = r.at ? Math.hypot(m.x - r.at.x, m.z - r.at.z) : 0, fresh = r.fresh || moved > 8;
    r.fresh = false; r.at = m; r.far = near;
    for (const o of r.meshes) o.visible = on.has(o.userData.part);

    // which movements, and where in them
    const C = r.clips, k = smooth(clamp(d.at / EASES, 0, 1));
    const play = act === 'settle' ? { swim: [1 - k, slowed(d.at, EASES)], rest: [k, LONG.rest - EASES + d.at] } : act === 'sink' ? { rest: [1 - k, d.at], swim: [k, d.at - slowed(d.at, EASES)] } : { [act]: [1, d.at] };
    for (const n in C) {
      const p = play[n], a = C[n];
      if (!p || p[0] <= 0.001) { if (a.isRunning()) a.stop(); continue; }
      if (!a.isRunning()) a.play();
      a.setEffectiveWeight(p[0]); a.time = this.info.clips[n].once ? Math.min(p[1], LONG[n] - 1e-3) : ((p[1] % LONG[n]) + LONG[n]) % LONG[n];
    }
    r.mixer.update(0);

    // on the swell, but so great a body only half feels it, and none of it deep down
    const w4 = this.kind.swell; let level = 0; for (const [x, z] of [[0, 0], [w4, 0], [-w4, 0], [0, w4], [0, -w4]]) level += this.water(m.x + x, m.z + z) * 0.12;
    r.level = fresh ? level : r.level + (level - r.level) * (1 - Math.exp(-dt * 6));
    const spin = !fresh && dt > 0 && !once ? clamp(turnTo(d.yaw - r.yaw) / dt, -0.3, 0.3) : 0;
    r.yaw = d.yaw; r.lean += (spin * LEAN - r.lean) * (1 - Math.exp(-dt * 0.8));
    const deep = act === 'swim' ? Math.exp(Math.min(d.y + under * d.size, 0) * 0.15) : 1;
    r.root.position.set(d.x, d.y + r.level * deep, d.z);
    r.root.rotation.set(d.tip, d.yaw, r.lean);
    r.sea.value = r.level;
    r.root.updateMatrixWorld(true);

    // how it has moved since the last frame, for TAA: its middle, not where the movement began, which leaps from one to the next
    const p = this.p.setFromMatrixPosition(r.back.matrixWorld), w = (r.was ??= new THREE.Vector3().copy(p)); if (fresh) w.copy(p);
    for (const o of r.meshes) { if (!o.visible) continue; const e = (o.userData.was ??= new THREE.Matrix4()).copy(o.matrixWorld).elements; e[12] += w.x - p.x; e[13] += w.y - p.y; e[14] += w.z - p.z; o.boundingSphere.center.copy(p).applyMatrix4(this.inv.copy(o.matrixWorld).invert()); }
    w.copy(p);

    if (fresh) r.wash.jumped();
    const [clip, t] = act === 'settle' ? ['rest', LONG.rest - EASES + d.at] : act === 'sink' ? ['rest', d.at] : [act, d.at];
    r.wash.update(dt, clip, t, r.turn, d.size * this.kind.stir, r.level, near < FINE && (act !== 'swim' || d.y > -(under + 0.3) * d.size));
  }

  /** For the shadows a fire throws. */
  casters() { return []; }
}

/** How far through its stroke one is, that eases from swimming to a stop in EASES s, t s into that. */
function slowed(t, EASES) { const k = clamp(t / EASES, 0, 1); return (k - k ** 3 + k ** 4 / 2) * EASES; }
