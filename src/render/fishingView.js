// What fishing looks like: the rod and how it bends, the line, the float, the fish, and fish rising out on the lakes.
// A Tackle is all of it for one person. Yours is held before your eyes, in your hiker's arms; a friend's is in the hand
// of their figure, aimed from what they send (net.js, `rod`), since how the rod points and bends says how it's going.
//
// The line and the float are drawn thicker than they are, the further off the more, or they'd be lost at 20 m.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { atmos } from './atmosphere.js';
import { caveUniforms } from './caveDark.js';
import { MOTION_FRAGMENT_PARS, MOTION_OUT, MOTION_WRITE, carried, motion } from './motion.js';
import { ring } from './ripples.js';
import { Sleeves } from './sleeves.js';
import { FISH, KINDS, RISE, lengthOf, risesNear } from '../game/fish.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (x, a = 0, b = 1) => Math.min(Math.max(x, a), b);
const ease = (t) => t * t * (3 - 2 * t);
const NEAR = 120;               // m: nobody's tackle further off than this is drawn
const SEEN = 48;                // m: how far off fish are seen rising
const BUTT = 0.172;             // m up the rod that it begins to bend (blender/fishing.py)
const GUIDES = [0.20, 0.42, 0.60, 0.75, 0.87, 0.95];      // and its rings, as shares of the rest
const POINTS = 26;              // along the line, tip to float
const HANGS = 0.42;             // m of line the float hangs on, not fishing

/** Where the hand is before the eyes (x right, y up, -z ahead), and which way the rod points from it. */
const POSE = {
  away: [V(0.30, -1.05, -0.45), V(0, 0.9, -0.45)],
  ready: [V(0.23, -0.37, -0.58), V(-0.12, 0.60, -0.80)],
  back: [V(0.27, -0.20, -0.50), V(0.30, 0.80, 0.50)],
  thrown: [V(0.19, -0.33, -0.70), V(-0.06, 0.10, -1)],
  wait: [V(0.21, -0.37, -0.60), V(-0.10, 0.36, -0.93)],
  fight: [V(0.19, -0.35, -0.56), V(-0.05, 0.62, -0.78)],
  show: [V(0.20, -0.36, -0.52), V(-0.09, 0.90, -0.40)],
};
/** The arms as modeled (blender/fishing.py), and the elbows they run to. */
const ARMS = {
  handR: { wrist: V(0.0600, -0.0473, 0.0569), back: V(0.4214, -0.8030, 0.4215), elbow: V(0.60, -0.50, 0.10) },
  handL: { wrist: V(-0.0506, -0.0756, 0.0290), back: V(-0.7068, -0.6648, 0.2419), elbow: V(-0.50, -0.60, 0) },
};

/** How a point t of the way up what bends (0..1) moves aside, and how far down it comes, both in lengths of that; a: how hard it's bent. */
const aside = (a, t) => a * t * t, down = (a, t) => (2 / 3) * a * a * t ** 3 + 0.4 * a ** 4 * t ** 5;
const BEND_GLSL = /* glsl */ `
  vec3 bent(vec3 p, vec3 b) {          // b.xy: which way it bends (x, z), times how hard; b.z: how long the part is that does
    float t = clamp((p.y - ${BUTT}) / b.z, 0.0, 1.0), a2 = dot(b.xy, b.xy);
    p.xz += b.xy * t * t * b.z;
    p.y -= ((2.0 / 3.0) * a2 * t * t * t + 0.4 * a2 * a2 * t * t * t * t * t) * b.z;
    return p;
  }`;
const SWIM_GLSL = /* glsl */ `
  vec3 swum(vec3 p, vec2 s) {          // s: how far through a beat of its tail it is, and how wide; the head hardly moves
    float k = smoothstep(-0.35, 0.5, p.z);
    p.x += sin(s.x - p.z * 5.0) * s.y * k * k;
    return p;
  }`;

let asked = null;
/** The models, loaded once: { geo: { rod, crank, handR, handL, float, cutthroat, dolly, … }, info }. */
export function fishingModels() {
  return (asked ??= Promise.all([new GLTFLoader().loadAsync('assets/models/fishing.glb'), fetch('assets/models/fishing.json').then((r) => r.json())]).then(([glb, info]) => {
    const geo = {};
    glb.scene.traverse((o) => { if (o.isMesh) geo[o.name] = o.geometry; });
    return { geo, info };
  }));
}

/** The line: a ribbon turned to the eye, never thinner than about a pixel. */
class Line {
  constructor(scene) {
    const n = (this.n = POINTS + GUIDES.length + 1), g = (this.g = new THREE.BufferGeometry()), index = [];
    this.now = new Float32Array(n * 6); this.was = new Float32Array(n * 6);
    g.setAttribute('position', new THREE.BufferAttribute(this.now, 3)); g.setAttribute('aWas', new THREE.BufferAttribute(this.was, 3));
    for (let i = 0; i < n - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    g.setIndex(index);
    // (worked out about the camera, in numbers fine enough: see carried() in motion.js)
    this.u = { uNow: { value: new THREE.Matrix4() }, uWas: { value: new THREE.Matrix4() } };
    const m = new THREE.ShaderMaterial({
      uniforms: { ...this.u, uAmbient: atmos.uAmbient, uSunColor: atmos.uSunColor, uEyeDay: caveUniforms.uEyeDay }, side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        attribute vec3 aWas; uniform mat4 uNow, uWas; varying vec4 vMotionNow, vMotionPrev;
        void main() {
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          vMotionNow = uNow * vec4(position, 1.0); vMotionPrev = uWas * vec4(aWas, 1.0);
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_fragment>
        ${MOTION_OUT}
        ${MOTION_FRAGMENT_PARS}
        uniform vec3 uAmbient, uSunColor; uniform float uEyeDay;
        void main() {
          #include <logdepthbuf_fragment>
          gl_FragColor = vec4(max((uAmbient * 0.6 + uSunColor * 0.30) * uEyeDay, vec3(0.05 * (1.0 - uEyeDay))) * vec3(0.92, 0.94, 0.86), 1.0);
          ${MOTION_WRITE}
        }`,
    });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.visible = false;
    scene.add(this.mesh);
    this.old = null;                    // the points last frame, in the world
  }

  /** pts: along it, in the world. px: how much of a meter a pixel is, a meter off. */
  lay(pts, camera, px) {
    const o = this.mesh.position, eye = camera.position, a = V(), side = V(), n = this.n, old = this.old?.length === n ? this.old : pts;
    o.copy(eye); this.mesh.updateMatrixWorld();
    this.u.uNow.value.multiplyMatrices(motion.uViewProjNow.value, this.mesh.matrixWorld);
    this.u.uWas.value.multiplyMatrices(motion.uViewProjPrev.value, this.mesh.matrixWorld);
    for (let i = 0; i < n; i++) {
      const p = pts[i], q = old[i];
      a.subVectors(pts[Math.min(i + 1, n - 1)], pts[Math.max(i - 1, 0)]);
      const w = Math.max(0.0006, p.distanceTo(eye) * px * 0.75);
      side.subVectors(p, eye).cross(a.lengthSq() ? a : V(0, 1, 0)).normalize().multiplyScalar(w);
      for (let k = 0; k < 2; k++) {
        const s = k ? -1 : 1, j = i * 6 + k * 3;
        this.now[j] = p.x - o.x + side.x * s; this.now[j + 1] = p.y - o.y + side.y * s; this.now[j + 2] = p.z - o.z + side.z * s;
        this.was[j] = q.x - o.x + side.x * s; this.was[j + 1] = q.y - o.y + side.y * s; this.was[j + 2] = q.z - o.z + side.z * s;
      }
    }
    this.old = pts.map((p) => p.clone());
    this.g.attributes.position.needsUpdate = this.g.attributes.aWas.needsUpdate = true;
  }

  show(on) { if (!on) this.old = null; this.mesh.visible = on; }
}

/** One person's rod, line, float and fish. */
class Tackle {
  /** arms: with the hands on it, as its owner sees them. */
  constructor(scene, { geo, info }, shadowed, arms) {
    this.info = info; this.high = info.length - BUTT;
    this.bend = { value: V(0, 0, this.high) }; this.bendWas = { value: V(0, 0, this.high) };
    this.beat = { value: new THREE.Vector2() }; this.beatWas = { value: new THREE.Vector2() };
    const make = (g, twist) => {
      const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 })), m = mesh.material;
      carried(m, mesh);
      if (twist) {
        const moves = m.onBeforeCompile;
        m.onBeforeCompile = (s) => {
          moves(s);
          Object.assign(s.uniforms, twist.uniforms);
          s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${twist.pars}`)
            .replace('#include <begin_vertex>', `#include <begin_vertex>\ntransformed = ${twist.now};`)
            .replace('uMvpWas * vec4(transformed, 1.0)', `uMvpWas * vec4(${twist.was}, 1.0)`);
          if (twist.lit) s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${twist.lit}`);
        };
        m.customProgramCacheKey = () => twist.key;
      }
      if (twist?.key === 'fish') m.defines = { ...m.defines, LAMP_CLOSE: '' };
      shadowed(m);
      mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.visible = false; mesh.userData.was = new THREE.Matrix4();
      scene.add(mesh);
      return mesh;
    };
    const glows = { key: 'float', uniforms: {}, pars: '', now: 'position', was: 'transformed', lit: 'totalEmissiveRadiance += vColor.rgb * mix(0.10, 0.55, smoothstep(0.85, 0.92, vColor.r));' };       // its tip above all, to be found by at night
    this.thick = { value: 0 };                   // m the rod is drawn thicker all round: a friend's, further off
    const rod = { key: 'rod', uniforms: { uBend: this.bend, uBendWas: this.bendWas, uThick: this.thick }, pars: `uniform vec3 uBend, uBendWas; uniform float uThick; ${BEND_GLSL}`, now: 'bent(position + normal * uThick, uBend)', was: 'bent(position + normal * uThick, uBendWas)' };
    const swims = { key: 'fish', uniforms: { uBeat: this.beat, uBeatWas: this.beatWas }, pars: `uniform vec2 uBeat, uBeatWas; ${SWIM_GLSL}`, now: 'swum(position, uBeat)', was: 'swum(position, uBeatWas)' };
    this.rod = make(geo.rod, rod); this.crank = make(geo.crank); this.float = make(geo.float, glows);
    this.fish = Object.fromEntries(KINDS.map((k) => [k, make(geo[k], swims)]));
    for (const m of Object.values(this.fish)) m.castShadow = true;
    if (arms) {
      this.hands = {}; this.sleeves = {};
      for (const k of ['handR', 'handL']) { this.hands[k] = make(geo[k].clone()); this.hands[k].material.roughness = 0.82; this.sleeves[k] = new Sleeves(this.hands[k], [ARMS[k]]); }
    }
    this.line = new Line(scene);
    this.meshes = [this.rod, this.crank, this.float, ...Object.values(this.fish), ...Object.values(this.hands ?? {})];
    this.tip = V(); this.turns = 0;
    this.reset();
  }

  reset() {
    this.hand = POSE.away[0].clone(); this.way = POSE.away[1].clone().normalize();
    this.sway = V(); this.swayV = V();           // how it's bent, and how that is changing: x, z of the rod's own
    this.bob = null;                             // the float, hanging: { p, v }
    this.going = null; this.was = null; this.shown = null;
  }

  hide() { for (const m of this.meshes) m.visible = false; this.line.show(false); this.reset(); }

  wear(look) { for (const s of Object.values(this.sleeves)) s.wear(look); }

  /** Every frame.
   *  s: { state, power, strain, lean, jerk, reeling, off, low, t, float: { x, y, z, dip }, kind, kg, fish: { x, y, z, vx, vz, jump } | null }
   *  low: the line goes down into the sea, and what's on the end of it is out of sight
   *  at: where the eyes are (or, for a friend, what the hand's place is counted from), turned by q; grip: a friend's hand, in the world
   *  level: how high the water is by the float, or -Infinity */
  update(dt, s, at, q, camera, px, { grip = null, level = -Infinity, time = 0 } = {}) {
    for (const m of this.meshes) m.userData.was.copy(m.matrixWorld);
    this.bendWas.value.copy(this.bend.value); this.beatWas.value.copy(this.beat.value);
    // where it's held, and which way it points
    const thrown = s.state === 'cast' && s.t < 0.45, k = { swing: 'ready', cast: thrown ? 'thrown' : 'wait' }[s.state] ?? (POSE[s.state] ? s.state : 'ready');
    const hand = POSE[k][0].clone(), way = POSE[k][1].clone().normalize();
    if (s.state === 'swing') { const p = ease(s.power); hand.lerp(POSE.back[0], p); way.lerp(POSE.back[1], p); }
    if (s.state === 'fight') { way.x += Math.sin(s.lean * 1.15) * 1.0; way.y -= 0.22 * Math.abs(s.lean); hand.x += 0.10 * s.lean; way.y -= 0.12 * Math.min(s.strain, 1); }
    if (s.jerk) { way.y += 0.55 * s.jerk; way.z += 0.35 * s.jerk; hand.y += 0.06 * s.jerk; }
    if (s.state === 'fight' || (s.state === 'wait' && s.reeling)) { hand.y += 0.006 * Math.sin(this.turns); }
    const f = 1 - Math.exp(-dt * (thrown ? 26 : s.state === 'swing' ? 16 : s.jerk > 0.2 ? 22 : 7));
    this.hand.lerp(hand, f); this.way.lerp(way.normalize(), f).normalize();
    const y = this.way.clone().applyQuaternion(q), right = V(1, 0, 0).applyQuaternion(q), z = right.clone().cross(y).normalize(), x = y.clone().cross(z);
    const R = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)), base = grip ?? this.hand.clone().applyQuaternion(q).add(at);

    // how it bends: toward what pulls on it, springing back past straight
    const end = s.fish ? V(s.fish.x, s.fish.y, s.fish.z) : V(s.float.x, s.float.y, s.float.z), out = s.off;
    const pull = end.clone().sub(base).normalize(), hard = out || s.fish ? 0.46 * (1 - Math.exp(-1.5 * s.strain)) : s.state === 'show' ? 0.10 + 0.05 * Math.min(s.kg ?? 0, 3) : 0.012;
    if (s.state === 'show') pull.set(0, -1, 0);
    const want = V(pull.dot(x), 0, pull.dot(z)); if (want.lengthSq() > 1e-6) want.normalize().multiplyScalar(hard);
    if (s.state === 'cast' && s.t < 0.13) want.z += 0.30;                          // the tip trailing as it's thrown
    const w = 17, n = Math.max(1, Math.ceil(dt / 0.01));
    for (let i = 0; i < n; i++) { const h = dt / n; this.swayV.addScaledVector(want.clone().sub(this.sway), w * w * h).multiplyScalar(Math.exp(-2 * 0.32 * w * h)); this.sway.addScaledVector(this.swayV, h); }
    this.sway.clampLength(0, 0.5);
    this.bend.value.set(this.sway.x, this.sway.z, this.high);
    const L = this.high, a = this.sway.length(), up = (t, ahead = 0) => V(this.sway.x * t * t * L, BUTT + L * (t - down(a, t)), this.sway.z * t * t * L - ahead).applyQuaternion(R).add(base);
    this.tip.copy(up(1, 0.005));

    // the reel, turning by how much line comes in
    this.turns += dt * (s.reeling ? 13 - 6 * Math.min(s.strain, 1) : 0);
    const put = (m, p, r, scale = 1) => { m.position.copy(p); m.quaternion.copy(r); m.scale.setScalar(scale); m.updateMatrixWorld(); if (!m.visible) { m.userData.was.copy(m.matrixWorld); m.visible = true; } };
    const local = (v) => v.clone().applyQuaternion(R).add(base), [cx, cy, cz] = this.info.crank, [kx, ky, kz] = this.info.knob;
    const spin = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -this.turns), axle = V(cx, cy, cz), knob = V(kx, ky, kz).applyQuaternion(spin).add(axle);
    put(this.rod, base, R); put(this.crank, local(axle), R.clone().multiply(spin));
    if (this.hands) {
      const inv = q.clone().invert(), own = inv.clone().multiply(R), l = local(knob);
      put(this.hands.handR, base, R); put(this.hands.handL, l, R);
      this.sleeves.handR.reach(this.hand, own); this.sleeves.handL.reach(l.clone().sub(at).applyQuaternion(inv), own);
    }

    // the fish: in the water, on its way up to you, hanging there, or on its way back
    const drawn = this.swimming(dt, s, at, q, time), nose = drawn?.nose;
    for (const [id, m] of Object.entries(this.fish)) { if (drawn?.kind === id) put(m, drawn.p, drawn.r, drawn.long); else m.visible = false; }

    // the float: out there, on the line a little way up from a fish, or hanging from the tip
    let fp, stand = V(0, 1, 0);
    if (nose) { fp = nose.clone().lerp(this.tip, clamp(0.45 / Math.max(nose.distanceTo(this.tip), 0.46))); stand.subVectors(this.tip, nose).normalize(); this.bob = null; }
    else if (out) {
      fp = end; this.bob = { p: end.clone(), v: V() };
      if (s.state === 'wait') { stand.set(0.10 * Math.sin(time * 1.3), 1, 0.10 * Math.cos(time * 1.1)); if (s.reeling) stand.addScaledVector(pull, -0.9); stand.normalize(); }
    } else {
      this.bob ??= { p: this.tip.clone().setY(this.tip.y - HANGS), v: V() };
      const b = this.bob;
      if (b.p.distanceTo(this.tip) > 6) b.p.copy(this.tip).setY(this.tip.y - HANGS);
      for (let i = 0; i < n; i++) {
        const h = dt / n; b.v.y -= 9.8 * h; b.v.multiplyScalar(Math.exp(-1.6 * h));
        const p0 = b.p.clone(); b.p.addScaledVector(b.v, h);
        const d = b.p.clone().sub(this.tip), far = d.length(), rope = Math.max(HANGS, this.rope ?? HANGS);
        if (far > rope) b.p.copy(this.tip).addScaledVector(d, rope / far);
        if (h > 0) b.v.subVectors(b.p, p0).divideScalar(h).clampLength(0, 14);
      }
      this.rope = (this.rope ?? HANGS) + (HANGS - (this.rope ?? HANGS)) * (1 - Math.exp(-dt * 5));
      fp = b.p; stand.subVectors(this.tip, fp).normalize();
    }
    if (out) this.rope = end.distanceTo(this.tip);
    const big = clamp(fp.distanceTo(camera.position) * 0.46, 1, 16), dip = nose || !out ? 0 : (s.float.dip ?? 0);
    fp = fp.clone(); if (out && !nose && s.state === 'wait') fp.y += (0.012 * Math.sin(time * 2.1) - 0.13 * dip) * big;
    if (s.low && (out || s.fish)) this.float.visible = false; else put(this.float, fp, new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), stand), big);

    // the line: up through the rings, and out
    // (a friend's from the tip only: along the rod it would hide it)
    this.thick.value = grip ? base.distanceTo(camera.position) * px * 0.7 : 0;
    const pts = [...(grip ? Array(GUIDES.length + 1).fill(this.tip) : [local(V(0, 0.055, -0.092)), ...GUIDES.map((t) => up(t, 0.004 + 0.034 * (1 - t) ** 1.3))]), this.tip.clone()], last = nose ?? fp, far = last.distanceTo(this.tip);
    const sag = s.low ? 0 : out && !nose ? far * (s.state === 'cast' ? -0.03 : 0.022 * (1 - clamp(s.strain / 0.12))) : nose && s.fish ? far * 0.03 * (1 - clamp(s.strain / 0.2)) : 0;
    for (let i = 1; i < POINTS; i++) { const t = i / (POINTS - 1), p = this.tip.clone().lerp(last, t); p.y -= 4 * t * (1 - t) * sag; if (level > -1e8 && t < 1 && s.state === 'wait') p.y = Math.max(p.y, level + 0.01); pts.push(p); }
    this.line.lay(pts.slice(0, this.line.n), camera, px); this.line.mesh.visible = true;
    this.was = s.state;
  }

  /** Where the fish is drawn: { kind, p, r, long, nose }, or null. */
  swimming(dt, s, at, q, time) {
    const tail = (rate, wide) => { this.beat.value.x = (this.beat.value.x + dt * rate) % (Math.PI * 200); this.beat.value.y += (wide - this.beat.value.y) * (1 - Math.exp(-dt * 8)); };
    const turnTo = (way, roll = 0) => {                                       // its nose is toward -z
      const z = way.clone().negate().normalize(), x = V(0, 1, 0).cross(z); if (x.lengthSq() < 1e-4) x.set(1, 0, 0); x.normalize();
      return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z)).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), roll));
    };
    if (s.fish) {
      const f = s.fish, v = Math.hypot(f.vx, f.vz), leap = f.jump ?? null, long = lengthOf(s.kind, s.kg) / 100;
      tail(7 + 9 * Math.min(v, 2.5), 0.05 + 0.03 * Math.min(v, 2));
      if (v > 0.15) { const way = V(f.vx, leap === null ? 0 : 1.7 * Math.cos(Math.PI * leap) * Math.max(v, 1), f.vz).normalize(); this.heading = (this.heading ?? way.clone()).lerp(way, 1 - Math.exp(-dt * 7)).normalize(); }
      const way = this.heading ?? V(0, 0, -1), p = V(f.x, f.y, f.z), nose = p.clone().addScaledVector(way, long * 0.5);
      this.last = { kind: s.kind, long, p: p.clone(), r: turnTo(way, (leap === null ? 0 : 0.9 * Math.sin(leap * 6)) + (FISH[s.kind].flat ? Math.PI / 2 : 0)) };
      this.going = null; this.shown = null;
      return { ...this.last, nose };
    }
    this.heading = null;
    if (s.state === 'show' && s.kind) {
      const long = lengthOf(s.kind, s.kg) / 100, still = Math.exp(-s.t / 2.2), flop = Math.max(0, Math.sin(time * 1.7) - 0.8) * 3;
      tail(16, 0.02 + 0.09 * Math.max(still, flop));
      const nose = this.tip.clone(), rope = Math.max(0.5, this.tip.y - (at.y + 0.05 + long * 0.25)); nose.y -= rope;
      // hanging nose up, its side to you (a flatfish's upper one), turning a little to and fro
      const face = Math.atan2(at.x - nose.x, at.z - nose.z) + (FISH[s.kind].flat ? -1 : 1) * (Math.PI / 2) + 0.35 * Math.sin(time * 0.9) * (0.4 + still), r = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), face).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), Math.PI / 2));
      const p = nose.clone().setY(nose.y - long * 0.5);
      this.shown ??= { t: 0, from: this.last?.p.clone() ?? p.clone(), r: this.last?.r.clone() ?? r.clone() };
      const k = ease(clamp((this.shown.t += dt) / 0.7)), up = this.shown.from.clone().lerp(p, k); up.y += Math.sin(Math.PI * k) * 0.35;
      this.last = { kind: s.kind, long, p: up, r: this.shown.r.clone().slerp(r, k) };
      return { ...this.last, nose: up.clone().add(V(0, 0, -long * 0.5).applyQuaternion(this.last.r)) };
    }
    this.shown = null;
    const g = this.going;
    if (g) {                                                                    // let go: back into the water
      const k = (g.t += dt) / g.secs;
      if (k >= 1) { this.going = null; g.done?.(); return null; }
      tail(18, 0.08);
      const p = g.from.clone().lerp(g.to, k); p.y += 4 * k * (1 - k) * 0.4;
      const way = V(g.to.x - g.from.x, (g.to.y - g.from.y) + 1.6 * (1 - 2 * k), g.to.z - g.from.z).normalize();
      return { ...g.fish, p, r: g.fish.r.clone().slerp(turnTo(way, FISH[g.fish.kind].flat ? Math.PI / 2 : 0), clamp(k * 2)) };
    }
    return null;
  }

  /** One leaping by itself, t: 0..1 of the way over; from, to: where it comes out, and goes in. */
  over(dt, kind, long, from, to, t, high) {
    const m = this.fish[kind];
    m.userData.was.copy(m.matrixWorld); this.beatWas.value.copy(this.beat.value);
    if (t >= 1) { m.visible = false; return; }
    this.beat.value.set(this.beat.value.x + dt * 24, 0.07);
    m.material.emissive.setRGB(0.30, 0.33, 0.34).multiply(atmos.uAmbient.value);      // the flash of its side, as bright as the day is
    const p = from.clone().lerp(to, t), way = V(to.x - from.x, 4 * high * (1 - 2 * t), to.z - from.z).normalize(); p.y += 4 * t * (1 - t) * high - 0.12;
    const z = way.negate(), x = V(0, 1, 0).cross(z).normalize();
    m.position.copy(p); m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z)).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), 1.1 * Math.sin(t * 4))); m.scale.setScalar(long); m.updateMatrixWorld();
    if (!m.visible) { m.userData.was.copy(m.matrixWorld); m.visible = true; }
  }

  /** Let the fish that's hanging there go, into the water at `to`; done() as it goes in. */
  free(to, done) { if (this.last) this.going = { t: 0, secs: 0.75, from: this.last.p.clone(), to, fish: this.last, done }; }
}

export class FishingView {
  /** clock(): { t, hour }, game hours since the island began, and the time of day. water(x, z): as the Angler has it. */
  constructor({ scene, camera, island, avatars, net, shadowed, spray, clock, water, ui }) {
    Object.assign(this, { scene, camera, island, avatars, net, shadowed, spray, clock, water, ui });
    this.friends = new Map(); this.spare = [];       // player id → { tackle, was, … }
    this.rises = []; this.look = 0;
    this.leaper = null; this.leap = null;            // a steelhead clearing the water: drawn with a tackle of its own
    this.onCatch = () => {};                          // (player, kind, kg): a friend has landed one
    this.onEvent = () => {};                          // (who, what, x, y, z, how hard): something to be heard
  }

  async load() {
    this.models = await fishingModels();
    this.mine = new Tackle(this.scene, this.models, this.shadowed, true);
    this.leaper = new Tackle(this.scene, this.models, this.shadowed, false);
  }

  wear(look) { this.mine?.wear(look); }

  /** The water is broken at (x, z): rings, and drops for a harder one. */
  splash(x, y, z, hard) {
    ring(x, z, Math.min(0.35 + 0.7 * hard, 1.2));
    if (hard > 0.15) this.spray.throw(x, y, z, Math.round(4 + 26 * hard), 0.9 + 1.7 * hard);
  }

  /** 0..1: whether fish are rising there. */
  rising(x, z) { return this.rises.reduce((most, r) => Math.max(most, clamp(1.5 - Math.hypot(r.x - x, r.z - z) / RISE)), 0); }

  get px() { return (2 * Math.tan((this.camera.fov * Math.PI) / 360)) / innerHeight; }

  /** Yours. s: as Tackle.update has it, or null with the rod away; q: which way your body faces. */
  hold(dt, time, s, q) {
    const m = this.mine;
    if (!m) return;
    if (!s) { if (m.rod.visible) m.hide(); return; }
    m.update(dt, s, this.camera.position, q, this.camera, this.px, { time, level: s.level });
  }

  /** Everyone else's, and the fish out on the lakes. */
  update(dt, time) {
    this.rise(dt);
    const seen = new Set(), here = this.camera.position;
    for (const p of this.net.players.values()) {
      const f = !p.me && this.avatars.figures.get(p.id), r = f && f.rod;
      if (!r || !f.fig || f.root.position.distanceTo(here) > NEAR) continue;
      seen.add(p.id);
      let o = this.friends.get(p.id);
      if (!o) { o = { tackle: this.spare.pop() ?? new Tackle(this.scene, this.models, this.shadowed, false), t: 0, state: null, next: 0 }; this.friends.set(p.id, o); }
      this.friend(dt, time, p, f, r, o);
    }
    for (const [id, o] of this.friends) if (!seen.has(id)) { o.tackle.hide(); this.spare.push(o.tackle); this.friends.delete(id); }
  }

  friend(dt, time, p, f, r, o) {
    const was = o.state;
    o.t = r.state === was ? o.t + dt : 0; o.state = r.state;
    const E = { x: r.x, y: r.y, z: r.z }, v = o.at && dt > 0 ? { vx: (E.x - o.at.x) / dt, vz: (E.z - o.at.z) / dt } : { vx: 0, vz: 0 };
    const loaded = r.state === 'swing' || r.state === 'cast';
    o.at = E; o.vx = (o.vx ?? 0) + (clamp(v.vx, -5, 5) - (o.vx ?? 0)) * (1 - Math.exp(-dt * 6)); o.vz = (o.vz ?? 0) + (clamp(v.vz, -5, 5) - (o.vz ?? 0)) * (1 - Math.exp(-dt * 6));
    const flying = r.state === 'cast' && o.t > 0.13, fight = r.state === 'fight', w = r.state === 'wait' || fight ? this.water(E.x, E.z) : null;
    const s = { state: r.state, t: o.t, power: loaded ? r.hard : 0, strain: loaded ? 0 : r.hard, lean: r.lean, jerk: 0, reeling: r.reeling, off: flying || r.state === 'wait', float: { ...E, dip: r.dip }, low: !!w?.sea && E.y < w.level - 0.8, kind: r.kind, kg: r.kg, fish: fight ? { ...E, vx: o.vx, vz: o.vz, jump: w && E.y > w.level + 0.05 ? 0.5 : null } : null };
    const q = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), r.yaw), fig = f.fig.root, sits = fig.parent !== f.root;          // (in a boat, which carries their figure)
    fig.updateWorldMatrix(true, true);
    const eyes = fig.getWorldPosition(V()); eyes.y += sits ? 1.18 : (f.fig.info.height ?? 1.8) * 0.93;
    if (r.state !== was) {
      if (was === 'cast' && r.state === 'wait') { this.splash(E.x, E.y, E.z, 0.25); this.onEvent(p.id, 'splash', E.x, E.y, E.z, 0.4); }
      if (r.state === 'cast') this.onEvent(p.id, 'cast', eyes.x, eyes.y, eyes.z, r.hard);
      if (r.state === 'show' && r.kind) { this.splash(E.x, E.y, E.z, 0.6); this.onEvent(p.id, 'landed', E.x, E.y, E.z, 0.7); this.onCatch(p, r.kind, r.kg); }
    }
    o.tackle.update(dt, s, eyes, q, this.camera, this.px, { grip: f.fig.gripAt(V()), time, level: s.low ? -Infinity : w?.level ?? -Infinity });
    if (fight) this.stir(dt, o, s.fish, s.kg, w, p.id);
  }

  /** A hooked fish breaking the water, now and then. o.next: s till it does again. */
  stir(dt, o, f, kg, w, who) {
    if (!f || !w || (o.next -= dt) > 0) return;
    const v = Math.hypot(f.vx, f.vz), hard = clamp(0.12 + 0.2 * v + 0.08 * (kg ?? 1), 0.1, 0.9);
    o.next = 0.28 + 0.4 * Math.random();
    if (f.y > w.level - 0.55) { this.splash(f.x, w.level, f.z, v > 0.9 ? hard : 0.1); if (v > 0.9 && Math.random() < 0.6) this.onEvent(who, 'thrash', f.x, w.level, f.z, hard); }
  }

  /** Fish feeding out on the lakes: rings, and once in a while one jumps clear. In a river, steelhead roll and leap. */
  rise(dt) {
    const l = this.leap;
    if (l) {
      const t = (l.t += dt) / l.secs;
      this.leaper.over(dt, 'steelhead', l.long, l.from, l.to, t, l.high);
      if (t >= 1) { this.leap = null; this.splash(l.to.x, l.to.y, l.to.z, 1.2); this.spray.throw(l.to.x, l.to.y, l.to.z, 44, 3.6); this.onEvent(null, 'fell', l.to.x, l.to.y, l.to.z, 1); }
    }
    if ((this.look -= dt) <= 0) {
      this.look = 1.5;
      const { t, hour } = this.clock(), c = this.camera.position, was = new Map(this.rises.map((r) => [r.key, r]));
      this.rises = risesNear(this.island, t, hour, c.x, c.z, SEEN).map((r) => ({ ...r, next: was.get(r.key)?.next ?? Math.random() * 2.5 }));
    }
    for (const r of this.rises) {
      if ((r.next -= dt) > 0) continue;
      r.next = r.leaps ? 5 + 8 * Math.random() : 0.9 + 3.2 * Math.random();
      const a = Math.random() * 6.283, d = RISE * 0.75 * Math.sqrt(Math.random()), x = r.x + Math.cos(a) * d, z = r.z + Math.sin(a) * d, jumps = Math.random() < 0.06;
      const w = this.water(x, z);
      if (w.depth < 0.3) continue;
      if (r.leaps && !this.leap && Math.random() < 0.6) {                       // out and over, up the river, its side to you (and larger than life, the further off, or nobody would see it)
        const ex = x - this.camera.position.x, ez = z - this.camera.position.z, off = Math.hypot(ex, ez) || 1, side = -w.fx * -ez + -w.fz * ex > 0 ? 1 : -1, turn = (Math.random() - 0.5) * 1.1;
        const big = clamp(off * 0.11, 1.3, 3.6), far = (1.0 + 0.6 * Math.random()) * big, ux = (-ez / off) * side, uz = (ex / off) * side, dx = (ux * Math.cos(turn) - uz * Math.sin(turn)) * far, dz = (ux * Math.sin(turn) + uz * Math.cos(turn)) * far;
        this.leap = { t: 0, secs: 0.72 + 0.16 * big, long: (0.68 + 0.2 * Math.random()) * big, high: (0.6 + 0.3 * Math.random()) * big, from: V(x, w.level, z), to: V(x + dx, w.level, z + dz) };
        this.splash(x, w.level, z, 0.6); this.spray.throw(x, w.level, z, 34, 3); this.onEvent(null, 'leap', x, w.level, z, 0.8);
        continue;
      }
      ring(x, z, jumps ? 1.1 : 0.55 + 0.3 * Math.random());
      if (jumps) this.spray.throw(x, r.level, z, 22, 2.4);
      this.onEvent(null, jumps ? 'jump' : 'rise', x, r.level, z, jumps ? 1 : 0.4);
    }
  }
}
