// What a whale does to the water: its blow, what it throws up when it breaches or slaps, the water running off its back
// and flukes, the froth it leaves, and the smooth "footprint" of a stroke. humpbackView.js drives it, and design/humpback.html shows it.
//
// Everything in the air is one set of soft billboards drawn in one call. A piece is written once, when it is thrown;
// after that the graphics card works out where it is from its age, so it costs nothing to keep flying. What lies on the
// water is worked out by the water's own shader from a short list of places (PATCH_GLSL), as the rings of ripples.js are.
//
// Lit as the waterfalls' mist is (waterfalls.js): by the sky and the sun, brightest looking toward the sun.
import * as THREE from 'three';

const MOST = 2400;              // pieces in the air at once; the oldest makes way
const PATCHES = 28;             // places on the water at once
const MIST = 0, CLOT = 1, DROP = 2;
const FROTH_LASTS = 16, PRINT_LASTS = 70;                  // s (a real footprint lasts minutes)
const rand = (a = 0, b = 1) => a + (b - a) * Math.random();

/** What lies on the water, for its shader (ocean.js): x, z, when, radius (less than 0: froth); and round all of it. */
export const patchUniforms = { uPatches: { value: Array.from({ length: PATCHES }, () => new THREE.Vector4(0, 0, -999, 0)) }, uPatchBox: { value: new THREE.Vector3(0, 0, 0) } };

let NOISE = null;
/** Soft blotches, the same at both edges: r broad, g finer, b finest. */
export function noiseTexture(n = 128) {
  const d = new Uint8Array(n * n * 4), rnd = (i, j, s) => { const v = Math.sin(i * 127.1 + j * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
  const at = (x, y, f, s) => { const X = x * f, Y = y * f, i = Math.floor(X), j = Math.floor(Y), u = X - i, v = Y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), r = (p, q) => rnd((i + p) % f, (j + q) % f, s);
    return (r(0, 0) * (1 - a) + r(1, 0) * a) * (1 - b) + (r(0, 1) * (1 - a) + r(1, 1) * a) * b; };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let c = 0; c < 4; c++) {
    let v = 0; for (let o = 0, w = 0.53; o < 4; o++, w /= 2) v += w * at(x / n, y / n, 4 * (c + 1) * 2 ** o, c * 9 + o);
    d[(y * n + x) * 4 + c] = Math.min(v * 255, 255);
  }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

export class WhaleWater {
  /** air: uniforms uTime, uLightDir, uSunColor, uAmbient (atmosphere.js has them all) and uWindDir. motion: [MOTION_OUT, MOTION_NONE] where the scene is drawn with motion.
   *  thin: { value: seconds, another every frame } (motion.js's uTimePrev): not blended, but thinned out by leaving pixels away, another lot each frame, which TAA evens out. The game needs that:
   *  it paints its sky afterwards wherever nothing has written depth, so a blended spout is cut off flat at the horizon. */
  constructor(scene, air, { motion = ['', ''], windy = 1.6, thin = null } = {}) {
    NOISE ??= noiseTexture();
    this.air = air; this.next = 0; this.patch = 0; this.dirty = [Infinity, -1];
    this.windy = { value: windy };                          // m/s the air carries the mist
    this.patches = patchUniforms;
    const g = (this.geometry = new THREE.InstancedBufferGeometry()), quad = new THREE.PlaneGeometry(2, 2);
    g.index = quad.index; g.setAttribute('position', quad.getAttribute('position'));
    for (const [name, size] of [['aFrom', 4], ['aGo', 4], ['aLook', 4]]) { const a = new THREE.InstancedBufferAttribute(new Float32Array(MOST * size), size); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); }
    g.attributes.aGo.array.fill(0); g.instanceCount = 0;
    const { uTime, uLightDir, uSunColor, uAmbient, uWindDir } = air;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { uTime, uLightDir, uSunColor, uAmbient, uWindDir, uWindy: this.windy, tNoise: { value: NOISE }, uThin: thin ?? { value: 0 } }, transparent: !thin, depthWrite: !!thin, defines: thin ? { THIN: 1 } : {},
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        uniform float uTime, uWindy; uniform vec2 uWindDir;
        attribute vec4 aFrom, aGo, aLook;                   // place, when; speed, how long it lasts; size, growth, kind + a number of its own, the water's height
        varying vec2 vUV, vSeed; varying float vA, vUp, vKind; varying vec3 vAt;
        void main() {
          float age = uTime - aFrom.w, life = aGo.w, q = age / max(life, 0.01), kind = floor(aLook.z), seed = fract(aLook.z);
          vUV = position.xy; vKind = kind; vSeed = vec2(seed, fract(seed * 57.31)); vA = 0.0; vUp = 1.0; vAt = aFrom.xyz;
          if (age < 0.0 || q >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          // thrown, slowed by the air and pulled down: mist hangs almost at once, heavy clots of water hardly slow at all
          float k = kind < 0.5 ? 2.3 : kind < 1.5 ? 0.34 : 0.22, fall = kind < 0.5 ? 0.45 : 9.81, e = exp(-k * age);
          vec3 wind = vec3(uWindDir.x, 0.0, uWindDir.y) * uWindy * (kind < 0.5 ? 1.0 : 0.25), end = wind - vec3(0.0, fall / k, 0.0);
          vec3 p = aFrom.xyz + end * age + (aGo.xyz - end) * (1.0 - e) / k, v = end + (aGo.xyz - end) * e;
          float size = aLook.x + aLook.y * sqrt(age);
          vec4 mv = viewMatrix * vec4(p, 1.0);
          vec2 off = position.xy * size;
          if (kind > 0.5) {                                  // drawn out along the way they fly
            vec3 vv = (viewMatrix * vec4(v, 0.0)).xyz; float s = length(vv.xy); vec2 d = s > 0.01 ? vv.xy / s : vec2(0.0, 1.0);
            float ln = kind < 1.5 ? 1.0 + min(s * 0.16, 1.9) : 1.0 + min(s * 0.55, 5.0);
            off = (d * position.y * ln + vec2(d.y, -d.x) * position.x) * size;
          } else { float a = seed * 6.283 + age * (seed - 0.5) * 0.5; off = mat2(cos(a), sin(a), -sin(a), cos(a)) * off; }
          mv.xy += off;
          vUp = (inverse(viewMatrix) * mv).y - aLook.w; vAt = p;
          gl_Position = projectionMatrix * mv;
          #include <logdepthbuf_vertex>
          vA = kind < 0.5 ? smoothstep(0.0, 0.07, q) * pow(1.0 - q, 1.6) : smoothstep(0.0, 0.03, q) * (1.0 - smoothstep(0.55, 1.0, q));
          vA *= smoothstep(0.8, 4.0, -mv.z);
        }`,
      fragmentShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_fragment>
        ${motion[0]}
        uniform vec3 uLightDir, uSunColor, uAmbient; uniform sampler2D tNoise; uniform float uTime, uThin;
        varying vec2 vUV, vSeed; varying float vA, vUp, vKind; varying vec3 vAt;
        void main() {
          #include <logdepthbuf_fragment>
          float r2 = dot(vUV, vUV);
          if (r2 > 1.0 || vA <= 0.0 || vUp < 0.0) discard;
          vec3 n = texture2D(tNoise, vUV * 0.33 + vSeed + uTime * vec2(0.01, -0.02)).rgb; float a;
          if (vKind < 0.5) a = (1.0 - r2) * (1.0 - r2) * smoothstep(0.34, 0.68, n.r * 0.6 + n.g * 0.4) * smoothstep(0.0, 0.5, vUp) * 0.30;      // mist: wisps, not a ball
          else if (vKind < 1.5) { vec3 m = texture2D(tNoise, vUV * vec2(0.62, 0.30) + vSeed.yx).rgb; a = smoothstep(0.0, 0.26, (1.0 - r2) * 0.62 + (m.g - 0.5) * 1.5 + (n.b - 0.5) * 1.2 - 0.16) * smoothstep(0.0, 0.12, vUp) * 0.72; }   // torn clots of white water
          else a = (1.0 - r2) * 0.7;                          // drops running off
          vec3 to = normalize(vAt - cameraPosition);
          float fwd = pow(max(dot(to, uLightDir), 0.0), 6.0), lit = (1.0 - 0.35 * r2) * (0.8 + 0.2 * vUV.y);
          if (vKind < 1.5) lit *= 0.55 + 0.45 * smoothstep(0.35, 0.62, n.b * 0.5 + n.g * 0.5);
          vec3 col = uAmbient * 0.95 * (0.45 + 0.55 * lit) + uSunColor * (0.10 + 0.27 * max(uLightDir.y, 0.0) * lit + (vKind < 0.5 ? 0.8 : 0.35) * fwd);
          a *= vA;
          #ifdef THIN
            vec2 th = gl_FragCoord.xy + vSeed * 61.0 + 5.588238 * floor(mod(uThin * 60.0, 64.0));
            if (a < fract(52.9829189 * fract(dot(th, vec2(0.06711056, 0.00583715))))) discard;
            a = 1.0;
          #endif
          gl_FragColor = vec4(col * (vKind < 0.5 ? vec3(0.78, 0.82, 0.87) : vec3(0.95, 0.98, 1.0)), a);
          ${motion[1]}
          #ifdef SHOWN
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          #endif
        }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 3; this.mesh.name = 'whaleWater';
    scene.add(this.mesh);
  }

  get now() { return this.air.uTime.value; }

  piece(kind, x, y, z, vx, vy, vz, life, size, grow, floor = 0, late = 0) {
    const i = this.next, g = this.geometry.attributes; this.next = (i + 1) % MOST;
    g.aFrom.array.set([x, y, z, this.now + late], i * 4); g.aGo.array.set([vx, vy, vz, life], i * 4); g.aLook.array.set([size, grow, kind + rand(0.01, 0.99), floor], i * 4);
    this.geometry.instanceCount = Math.max(this.geometry.instanceCount, i + 1);
    this.dirty[0] = Math.min(this.dirty[0], i); this.dirty[1] = Math.max(this.dirty[1], i); this.last = this.now + late + life;
  }

  /** It breathes out: a bushy column 3 to 5 m tall (NOAA: 10 to 16 feet), broadest near its top, that hangs and drifts off. big: the whale's size. */
  blow(x, y, z, vx = 0, vz = 0, big = 1, floor = 0) {
    for (let i = 0; i < 64; i++) {
      const q = i / 64, a = rand(0, 6.283), up = rand(0.25, 1) ** 0.6 * 9.8 * (1 - 0.45 * q) * Math.sqrt(big), out = up * rand(0.02, 0.30);
      this.piece(MIST, x + rand(-0.1, 0.1), y, z + rand(-0.1, 0.1), vx * 0.6 + Math.cos(a) * out, up, vz * 0.6 + Math.sin(a) * out, rand(3.0, 6.0), 0.20 * big, rand(0.60, 1.05) * big, floor, q * 0.9);
    }
    for (let i = 0; i < 26; i++) { const a = rand(0, 6.283), up = rand(3, 7.5); this.piece(DROP, x, y, z, vx + Math.cos(a) * up * 0.22, up, vz + Math.sin(a) * up * 0.22, 1.7, rand(0.018, 0.04), 0, floor, rand(0, 0.7)); }
  }

  /** Something heavy strikes the water. size: 1 a breach, 0.65 the flukes, 0.45 a flipper; along (dx, dz), so long. */
  splash(x, z, size, { dx = 0, dz = 0, vx = 0, vz = 0, floor = 0 } = {}) {
    const n = Math.round(300 * size ** 1.4), S = Math.sqrt(size);
    for (let i = 0; i < n; i++) {
      const t = rand(-1, 1), a = rand(0, 6.283), fast = rand(0.35, 1) ** 0.8 * 10.5 * S, lean = rand(0.18, 0.75), e = 1 - 0.5 * t * t;
      this.piece(CLOT, x + dx * t + Math.cos(a) * 1.3 * size, floor, z + dz * t + Math.sin(a) * 1.3 * size, vx + Math.cos(a) * fast * lean, fast * e, vz + Math.sin(a) * fast * lean,
        rand(1.2, 2.6) * (0.6 + 0.4 * S), rand(0.10, 0.34) * S, rand(0.08, 0.40) * S, floor, rand(0, 0.32 * S));
    }
    for (let i = 0; i < n * 0.24; i++) { const t = rand(-1, 1), a = rand(0, 6.283), up = rand(2, 10) * S; this.piece(MIST, x + dx * t, floor + 0.3, z + dz * t, vx + Math.cos(a) * up * 0.6, up, vz + Math.sin(a) * up * 0.6, rand(2.2, 5), 0.5 * S, rand(0.7, 1.5) * S, floor, rand(0, 0.5)); }
    for (let i = 0; i < n * 0.5; i++) { const t = rand(-1, 1), a = rand(0, 6.283), up = rand(4, 12) * S; this.piece(DROP, x + dx * t, floor, z + dz * t, vx + Math.cos(a) * up * rand(0.2, 0.8), up, vz + Math.sin(a) * up * rand(0.2, 0.8), 2.6, rand(0.03, 0.07), 0, floor, rand(0, 0.25)); }
    this.froth(x, z, 1.5 + 7.5 * size);
    if (size > 0.8) { this.froth(x + dx * 0.7, z + dz * 0.7, 6 * size); this.froth(x - dx * 0.7, z - dz * 0.7, 6 * size); }
  }

  /** Water running off it: at a point moving so. */
  drip(x, y, z, vx, vy, vz, wide, floor = 0, much = 1) {
    const s = wide * 0.35;
    if (Math.random() < 0.16 * much) this.piece(CLOT, x + rand(-s, s), y, z + rand(-s, s), vx * 0.9, vy * 0.9 - 0.4, vz * 0.9, rand(0.7, 1.3), rand(0.04, 0.10), 0.10, floor);
    this.piece(DROP, x + rand(-s, s), y, z + rand(-s, s), vx * 0.9 + rand(-0.2, 0.2), vy * 0.9, vz * 0.9 + rand(-0.2, 0.2), 2.2, rand(0.018, 0.045), 0, floor);
  }

  lay(x, z, r) {
    this.patches.uPatches.value[this.patch].set(x, z, this.now, r); this.patch = (this.patch + 1) % PATCHES;
  }
  /** White water left on the surface. */
  froth(x, z, r) { this.lay(x, z, -r); }
  /** The smooth, glassy patch that a stroke of the flukes sends up. */
  print(x, z, r) { this.lay(x, z, r); }

  /** Every frame. */
  update() {
    const [a, b] = this.dirty;
    if (b >= 0) for (const n of ['aFrom', 'aGo', 'aLook']) { const t = this.geometry.attributes[n]; t.addUpdateRange(a * 4, (b - a + 1) * 4); t.needsUpdate = true; }          // (three.js forgets the ranges once it has sent them)
    this.dirty = [Infinity, -1];
    this.mesh.visible = this.now < (this.last ?? -1);
    let n = 0, x = 0, z = 0, far = 0; const L = this.patches.uPatches.value, here = (p) => p.w !== 0 && this.now >= p.z && this.now - p.z < (p.w < 0 ? FROTH_LASTS : PRINT_LASTS);
    for (const p of L) if (here(p)) { n++; x += p.x; z += p.y; }
    if (n) { x /= n; z /= n; for (const p of L) if (here(p)) far = Math.max(far, Math.hypot(p.x - x, p.y - z) + Math.abs(p.w) * 1.7); }
    this.patches.uPatchBox.value.set(x, z, far);
  }

  /** Forget everything (when the clock is set back). */
  clear() { for (const p of this.patches.uPatches.value) p.set(0, 0, -999, 0); this.geometry.attributes.aGo.array.fill(0); this.geometry.attributes.aGo.clearUpdateRanges(); this.geometry.attributes.aGo.needsUpdate = true; this.geometry.instanceCount = 0; this.next = 0; this.dirty = [Infinity, -1]; }
}

/** For the water's shader: x how calm it lies (0..1: take that much off its ripples and foam), y froth (0..1, to be broken up by the water's own lace), zw how it tilts at a print's rim. */
export const PATCH_GLSL = /* glsl */ `
  uniform vec4 uPatches[${PATCHES}]; uniform vec3 uPatchBox;
  vec4 patchesAt(vec2 xz, float t) {
    vec4 o = vec4(0.0);
    if (uPatchBox.z <= 0.0 || distance(xz, uPatchBox.xy) > uPatchBox.z) return o;
    for (int i = 0; i < ${PATCHES}; i++) {
      vec4 q = uPatches[i]; float age = t - q.z, r = abs(q.w);
      if (r == 0.0 || age < 0.0) continue;
      vec2 to = xz - q.xy; float d = length(to), a = atan(to.y, to.x);
      float edge = 1.0 + 0.10 * sin(a * 3.0 + q.x) + 0.06 * sin(a * 7.0 + q.y * 3.0);      // no perfect circles
      if (q.w > 0.0) {                                       // welling up, spreading, then fading from the rim inward
        float R = r * edge * (0.35 + 0.65 * (1.0 - exp(-age * 0.55))) * (1.0 + 0.004 * age), left = 1.0 - smoothstep(${(PRINT_LASTS * 0.45).toFixed(1)}, ${PRINT_LASTS.toFixed(1)}, age);
        float in_ = 1.0 - smoothstep(0.62, 1.02, d / R);
        o.x = max(o.x, in_ * left * smoothstep(0.0, 0.8, age));
        float rim = exp(-pow((d - R) / (0.10 * r + 0.12), 2.0)) * left * exp(-age * 0.10);
        o.zw += to / max(d, 0.05) * rim * 0.13;
      } else {
        float R = r * edge * (0.45 + 0.55 * (1.0 - exp(-age * 1.1))), left = exp(-age * 0.13) * (1.0 - smoothstep(${(FROTH_LASTS * 0.55).toFixed(1)}, ${FROTH_LASTS.toFixed(1)}, age));
        o.y = max(o.y, (1.0 - smoothstep(0.15, 1.0, d / R)) * left);
      }
    }
    return o;
  }`;

/** And how froth breaks up into the lace of the water: cover: patchesAt().y; lace: the water's own (ocean.js has it), 0..1; needs its tNormal. */
export const FROTH_GLSL = /* glsl */ `
  float frothAt(float cover, float lace, vec2 xz, float dist) {
    if (cover <= 0.0) return 0.0;
    float spots = texture2D(tNormal, xz / 15.0).r * 0.5 + texture2D(tNormal, xz / 4.7 + 0.37).g * 0.5;
    spots = mix(clamp((spots - 0.5) * 3.0 + 0.5, 0.0, 1.0), 0.45, smoothstep(150.0, 700.0, dist));
    return smoothstep(0.0, 0.55, cover * 1.40 - spots * 0.95 - (1.0 - lace) * 0.45);
  }`;

/** Lets a whale's own movement drive all of it: what comes out of the water drips, what goes in fast splashes, and the blows, blows of a tail and footprints come when humpback.json says. */
export class WhaleWash {
  /** root: the model, standing as it was made, before anything has moved; info: humpback.json */
  constructor(water, root, info) {
    Object.assign(this, { water, root, info });
    root.updateMatrixWorld(true);
    let skin; root.traverse((o) => { skin ??= o.isSkinnedMesh ? o : null; });
    const local = (bone, at) => { const i = skin.skeleton.bones.findIndex((b) => b.name === bone); return new THREE.Vector3(...at).applyMatrix4(skin.skeleton.boneInverses[i]); };
    const bone = (n) => root.getObjectByName(n);
    this.points = info.points.map((p) => ({ bone: bone(p.bone), at: local(p.bone, p.at), wide: p.wide, wet: 0, was: null, due: 0, tail: /fluke|lobe|tip/.test(p.bone) }));
    this.hole = { bone: bone(info.blowhole.bone), at: local(info.blowhole.bone, info.blowhole.at) };
    this.p = new THREE.Vector3(); this.q = new THREE.Vector3(); this.was = null; this.quiet = 0;
  }

  /** It has been put somewhere else, or into another clip that doesn't follow on. */
  jumped() { for (const p of this.points) { p.was = null; p.wet = 0; } this.was = null; }

  /** After the model has moved. clip, t: what it is doing and how far in (s); turn(v): a place in the clip (as humpback.json gives it) to where it is in the world. level: the water's height there. fine: near enough for the water running off it to be seen? */
  update(dt, clip, t, turn, big = 1, level = 0, fine = true) {
    const W = this.water, c = this.info.clips[clip]; if (dt <= 0) return;
    this.root.updateMatrixWorld(true);
    let stirred = null;
    if (!fine) for (const o of this.points) o.was = null;
    else for (const o of this.points) {
      const p = this.p.copy(o.at).applyMatrix4(o.bone.matrixWorld), y = p.y - level;
      if (o.was && p.distanceTo(o.was) < 16 * dt) {            // (faster than any whale: a frame was missed)
        const v = this.q.copy(p).sub(o.was).divideScalar(dt), before = o.was.y - level;
        if (y > 0) {
          if (before <= 0) { o.wet = 1; if (v.y > 1.2) for (let i = Math.min(Math.round(v.y * 1.6 * o.wide), 9); i--;) W.drip(p.x, level + 0.05, p.z, v.x * 0.6 + rand(-1, 1), v.y * rand(0.5, 1.0), v.z * 0.6 + rand(-1, 1), o.wide * big * 1.6, level, 2); }
          o.wet *= Math.exp(-dt / (o.tail ? 2.6 : 1.9));
          o.due += dt * o.wide * big * 44 * o.wet * (y > 0.25 ? 1 : 0.3);
          for (; o.due > 1; o.due--) W.drip(p.x, p.y, p.z, v.x, v.y, v.z, o.wide * big, level);
        } else if (before > 0 && v.y < -1.6) for (let i = Math.min(Math.round(-v.y * 1.1 * o.wide), 9); i--;) W.drip(p.x, level + 0.05, p.z, v.x * 0.4 + rand(-1.6, 1.6), -v.y * rand(0.35, 0.8), v.z * 0.4 + rand(-1.6, 1.6), o.wide * big * 1.5, level, 2);
        if (before * y < 0 && Math.hypot(v.x, v.y, v.z) > 1) (stirred ??= new THREE.Vector3()).copy(p);
      }
      (o.was ??= new THREE.Vector3()).copy(p);
    }
    this.quiet -= dt;
    if (stirred && this.quiet < 0) { this.quiet = 0.5; W.froth(stirred.x, stirred.z, 1.5 * big); }
    const passed = (at) => this.was && this.was[0] === clip && (this.was[1] < at && t >= at || t < this.was[1] - 1 && t >= at && at <= t);
    for (const at of c.blows ?? []) if (passed(at)) { const p = this.p.copy(this.hole.at).applyMatrix4(this.hole.bone.matrixWorld), v = turn(this.q.set(0, 0, -1), true); W.blow(p.x, Math.max(p.y, level + 0.05), p.z, v.x * (c.once ? 2.2 : 0), v.z * (c.once ? 2.2 : 0), big, level); }
    for (const s of c.splashes ?? []) if (passed(s.t)) { const long = turn(this.q.set(0, 0, -1), true).multiplyScalar(s.size > 0.8 ? 4.5 * big : 0.8), dx = long.x, dz = long.z, p = turn(this.p.set(...s.at)); W.splash(p.x, p.z, s.size * big, { dx, dz, vx: s.size > 0.8 ? dx * 0.5 : 0, vz: s.size > 0.8 ? dz * 0.5 : 0, floor: level }); }
    for (const s of c.prints ?? []) if (passed(s.t)) { const p = turn(this.p.set(...s.at)); W.print(p.x, p.z, 5.0 * s.size * big); }
    this.was = [clip, t];
  }
}
