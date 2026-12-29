// The herring spawn as seen: the water (milt.js), the fish themselves, their eggs on weed and stones, and the far part of the gull crowd.
//
// The fish are one drawing of a few hundred: a small body of 56 triangles, moved wholly by its shader. Each goes round in its shoal, comes up
// now and then to turn its silver side over at the top, and keeps away from anyone in the water. Only shoals near the eyes are drawn;
// further off the sea's shader has them as dark shapes.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { atmos } from './atmosphere.js';
import { MOTION_NONE, MOTION_OUT, motion } from './motion.js';
import { NEAR, SHOALS, layMilt, miltUniforms } from './milt.js';
import { noiseTexture } from './whaleWater.js';

const FISH = 1500, CLUSTERS = 6, SEES = 70;           // fish at once, in so many shoals; m: shoals within this are drawn
const BEDS = 900, BED = 52, CELL = 1.15;              // clumps of weed and stones at once; m round the eyes; m a clump
const FAR = 700;                                      // gulls drawn the cheap way, at most
const c3 = (h) => new THREE.Color(h);

/** A herring, 1 m long, nose to -z: blue-green above, silver below, a deeply forked tail. fine: for looking at closely (design/herring.html). */
export function herringGeometry(fine = false) {
  const N = fine ? 22 : 6, M = fine ? 14 : 5, pos = [], col = [], idx = [];
  const back = c3('#1f4a5a'), side = c3('#c3d2d6'), belly = c3('#eef1ec'), dark = c3('#16262e'), fin = c3('#7f979c');
  // half height and half width along the body, from the snout to the root of the tail
  const deep = (u) => 0.112 * Math.pow(Math.sin(Math.PI * Math.pow(Math.min(u * 0.93 + 0.035, 1), 0.72)), 0.8), at = (x, y, z, c) => { pos.push(x, y, z); col.push(c.r, c.g, c.b); return pos.length / 3 - 1; };
  for (let i = 0; i <= N; i++) {
    const u = i / N, z = -0.5 + u * 0.83, h = fine ? Math.max(deep(u) * Math.sqrt(Math.min(0.02 + u / 0.11, 1)), 0.018 * Math.min(u * 14, 1)) : Math.max(deep(u), 0.018), w = h * (0.44 - 0.12 * u), low = fine ? -0.012 * Math.max(1 - u / 0.12, 0) : 0;      // (the jaw juts out a little below)
    for (let k = 0; k < M; k++) {
      const a = (k / M) * Math.PI * 2 + Math.PI / 2, s = Math.sin(a), y = low + s * h * (s < 0 ? 1.08 : 0.92);
      const c = side.clone().lerp(back, THREE.MathUtils.smoothstep(s, 0.25, 0.62)).lerp(belly, THREE.MathUtils.smoothstep(-s, 0.35, 0.9));
      if (u < 0.05) c.lerp(dark, fine ? 0.12 : 0.35); if (fine && u > 0.17 && u < 0.2 && s < 0.5) c.lerp(dark, 0.18);
      at(Math.cos(a) * w, y, z, c);
    }
  }
  for (let i = 0; i < N; i++) for (let k = 0; k < M; k++) { const a = i * M + k, b = i * M + (k + 1) % M; idx.push(a, b, a + M, b, b + M, a + M); }
  const flat = (...p) => { const n = p.map(([y, z, x = 0]) => at(x, y, z, fin)); for (let i = 1; i < n.length - 1; i++) idx.push(n[0], n[i], n[i + 1]); };
  flat([0, 0.30], [0.115, 0.50], [0.02, 0.385]); flat([0, 0.30], [0.02, 0.385], [-0.02, 0.385]); flat([0, 0.30], [-0.02, 0.385], [-0.125, 0.50]);      // the tail
  flat([0.09, -0.06], [0.165, -0.01], [0.085, 0.06]); flat([-0.05, 0.15], [-0.09, 0.19], [-0.035, 0.25]);                                             // back, and behind the vent
  if (fine) for (const s of [-1, 1]) {                       // eyes: a dark pupil in a silver ring, lying flat to the cheek; and the line of the mouth
    const u = 0.105, h = deep(u) * Math.sqrt(0.02 + u / 0.11), w = h * 0.427, disc = (r, x, c) => { const o = at(s * x, 0.006, -0.5 + u * 0.83, c), n = []; for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; n.push(at(s * (x - 0.0025), 0.006 + Math.sin(a) * r, -0.5 + u * 0.83 + Math.cos(a) * r, c)); } n.forEach((v, i) => (s > 0 ? idx.push(o, v, n[(i + 1) % 14]) : idx.push(o, n[(i + 1) % 14], v))); };
    disc(0.0165, w + 0.0012, c3('#e6e3cf')); disc(0.0095, w + 0.0022, c3('#0b1114'));
  }
  if (fine) { flat([-0.06, -0.30, 0.03], [-0.105, -0.20, 0.055], [-0.07, -0.22, 0.035]); flat([-0.06, -0.30, -0.03], [-0.105, -0.20, -0.055], [-0.07, -0.22, -0.035]); flat([-0.1, 0.0, 0.012], [-0.135, 0.05, 0.02], [-0.1, 0.05, 0.012]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

const FISH_VERTEX = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  uniform float uTime; uniform vec4 uShoal[${CLUSTERS}], uBed[${CLUSTERS}]; uniform vec3 uWaders[${NEAR}];
  attribute vec4 aWho; attribute float aIn; attribute vec3 color;
  varying vec3 vC, vN, vP; varying float vDeep;
  float rnd(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
  void main() {
    int k = int(aIn + 0.5); vec4 S = uShoal[k], D = uBed[k];              // x, z, radius, way · water's depth, its level, share that come up, how many
    vC = color; vN = vec3(0.0, 1.0, 0.0); vP = vec3(0.0); vDeep = 9.0;
    if (S.z <= 0.0 || aWho.w > D.w) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    float r = S.z * (0.12 + 0.88 * sqrt(aWho.x)), turn = S.z > 0.0 ? 1.0 : -1.0, v = 0.55 + 0.35 * aWho.z;
    float a = aWho.y * 6.2832 + turn * uTime * v / max(r, 2.0) + 0.35 * sin(uTime * 0.23 + aWho.z * 40.0);
    vec2 at = vec2(cos(a), sin(a) / 2.1) * r, way = normalize(vec2(-sin(a), cos(a) / 2.1) * turn);
    float c = cos(S.w), s = sin(S.w); at = vec2(c * at.x - s * at.y, s * at.x + c * at.y) + S.xy; way = vec2(c * way.x - s * way.y, s * way.x + c * way.y);
    float shy = 0.0;
    for (int i = 0; i < ${NEAR}; i++) if (uWaders[i].z > 0.0) {            // the shoal opens round anyone in it, and closes behind them
      vec2 to = at - uWaders[i].xy; float d = max(length(to), 0.05), keep = uWaders[i].z * (0.8 + 0.5 * aWho.z);
      if (d < keep * 2.0) { at = uWaders[i].xy + to / d * (keep + d * 0.5); float f = 1.0 - d / (keep * 2.0); shy = max(shy, f); way = normalize(mix(way, vec2(-to.y, to.x) / d * sign(dot(vec2(-to.y, to.x), way) + 0.001), f)); }
    }
    float beat = uTime * (0.16 + 0.10 * aWho.z) + aWho.y * 50.0, n = floor(beat), u = fract(beat) / (0.16 + 0.10 * aWho.z);
    float up = step(rnd(n + aWho.x * 311.0), D.z) * smoothstep(0.0, 0.7, u) * smoothstep(2.6, 1.7, u);       // up to the top, over on its side, and down
    float y = mix(-0.30 - aWho.z * max(min(D.x - 0.55, 2.0), 0.05) - 0.35 * shy, 0.015 + 0.03 * sin(uTime * 21.0 + aWho.y * 60.0), up);
    float big = 0.20 + 0.06 * aWho.x, roll = up * (aWho.y < 0.5 ? 1.35 : -1.35) + 0.2 * sin(uTime * 0.9 + aWho.x * 30.0);
    vec3 p = position; float bend = sin(p.z * 5.0 - uTime * (9.0 + 8.0 * shy + 9.0 * up) - aWho.y * 90.0) * (0.02 + 0.10 * smoothstep(-0.2, 0.5, p.z)); p.x += bend;
    float cr = cos(roll), sr = sin(roll); mat3 R = mat3(-way.y, 0.0, way.x, 0.0, 1.0, 0.0, -way.x, 0.0, -way.y) * mat3(cr, sr, 0.0, -sr, cr, 0.0, 0.0, 0.0, 1.0);
    vec3 wp = R * p * big + vec3(at.x, y + D.y, at.y);
    vN = R * normal; vP = wp; vDeep = D.y - wp.y;
    gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
    #include <logdepthbuf_vertex>
  }`;
const FISH_FRAGMENT = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_fragment>
  uniform vec3 uSunColor, uAmbient, uLightDir;
  varying vec3 vC, vN, vP; varying float vDeep;
  ${MOTION_OUT}
  void main() {
    #include <logdepthbuf_fragment>
    vec3 N = normalize(vN), V = normalize(cameraPosition - vP); if (dot(N, V) < 0.0) N = -N;
    float silver = smoothstep(0.35, 0.6, vC.g), shine = pow(max(dot(N, normalize(uLightDir + V)), 0.0), 14.0);
    vec3 col = vC * (uAmbient * (0.55 + 0.25 * N.y) + uSunColor * max(dot(N, uLightDir), 0.0) * 0.45) + silver * (uSunColor * shine * 0.9 + uAmbient * 0.25 * pow(1.0 - abs(dot(N, V)), 2.0));
    col *= 0.82; float dim = 1.0 - exp(-max(vDeep, 0.0) * 0.75);
    col = mix(col, vec3(0.004, 0.022, 0.028) * (uSunColor * 0.6 + uAmbient), dim);
    gl_FragColor = vec4(col, 1.0);
    ${MOTION_NONE}
  }`;

/** A bird too far off for its feathers to show: two wings and a body. W: its head and breast, B: its back, G: its wings, T: their tips. */
function farBird(W, B, G, T) {
  const pos = [], wing = [], idx = [], col = [], at = (x, y, z, w, c) => { pos.push(x, y, z); wing.push(w); col.push(...c); return wing.length - 1; }, C = [W, W, B, B];
  const ring = [[0, -0.30, 0.03], [0, -0.16, 0.09], [0, 0.08, 0.09], [0, 0.30, 0.03]].map(([, z, r], i) => [at(-r, 0, z, 0, C[i]), at(0, r * 1.1, z, 0, z < 0 ? W : G), at(r, 0, z, 0, C[i]), at(0, -r, z, 0, C[i])]);
  for (let i = 0; i < 3; i++) for (let k = 0; k < 4; k++) idx.push(ring[i][k], ring[i][(k + 1) % 4], ring[i + 1][k], ring[i][(k + 1) % 4], ring[i + 1][(k + 1) % 4], ring[i + 1][k]);
  for (const s of [-1, 1]) { const a = at(s * 0.05, 0.05, -0.11, 0, G), b = at(s * 0.05, 0.05, 0.08, 0, G), c = at(s * 0.34, 0.05, -0.15, 0.5, G), d = at(s * 0.34, 0.05, 0.05, 0.5, G), e = at(s * 0.67, 0.05, 0.02, 1, T); idx.push(a, b, c, c, b, d, c, d, e); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aWing', new THREE.Float32BufferAttribute(wing, 1)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  return g;
}

/** Weed and stones, each clump 1 m wide or so. egg: how readily each part takes them. */
function rockweed(rnd) {
  const pos = [], col = [], egg = [], sway = [], idx = [], A = c3('#6e6526'), B = c3('#b59a3e');
  /** A length of frond, which forks at its end, and again: from (x, y, z), heading h, u0 of the way along the whole. */
  const frond = (x, y, z, h, long, wide, u0, left, bend, up) => {
    const n = pos.length / 3, steps = 3, du = left ? 0.3 : 0.4, tone = 0.7 + 0.5 * rnd();
    for (let i = 0; i <= steps; i++) {
      const k = i / steps, u = u0 + du * k, w = wide * (left ? 1 : [1, 1.35, 1.25, 0.35][i]) * (1 + 0.25 * Math.sin(i * 2.3 + h * 5)), c = A.clone().lerp(B, u * tone);
      for (const s of [-1, 1]) { pos.push(x - Math.sin(h) * w * s, y + 0.004 * s, z + Math.cos(h) * w * s); col.push(c.r, c.g, c.b); egg.push(0.2 + 0.8 * u); sway.push(u); }
      if (i < steps) { h += bend; x += (Math.cos(h) * long) / steps; z += (Math.sin(h) * long) / steps; y += (long * up * (1 - 1.25 * u)) / steps; }
    }
    for (let i = 0; i < steps; i++) { const q = n + i * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
    if (left) for (const s of [-1, 1]) frond(x, y, z, h + s * (0.28 + 0.22 * rnd()), long * (0.7 + 0.3 * rnd()), wide * 0.86, u0 + du, left - 1, (rnd() - 0.5) * 0.8, up);
  };
  for (let f = 0; f < 27; f++) { const a = f * 2.4 + rnd(), o = 0.16 * rnd(), q = rnd() * 6.3; frond(Math.cos(q) * o, 0.015 + 0.09 * rnd(), Math.sin(q) * o, a, 0.07 + 0.07 * rnd(), 0.013 + 0.007 * rnd(), 0, 2, (rnd() - 0.5) * 0.9, 0.5 + 0.7 * rnd()); }
  return built(pos, col, egg, sway, idx);
}
function eelgrass(rnd) {
  const pos = [], col = [], egg = [], sway = [], idx = [], A = c3('#2f5526'), B = c3('#6d9440');
  for (let f = 0; f < 22; f++) {
    const a = rnd() * 6.283, long = 0.45 + 0.4 * rnd(), w = 0.0055, x0 = (rnd() - 0.5) * 0.75, z0 = (rnd() - 0.5) * 0.75, lean = 0.25 + 0.5 * rnd(), n = pos.length / 3;
    for (let i = 0; i <= 4; i++) { const u = i / 4, c = A.clone().lerp(B, u); for (const s of [-1, 1]) { pos.push(x0 + Math.cos(a) * long * lean * u * u - Math.sin(a) * w * s, long * (u - 0.3 * lean * u * u), z0 + Math.sin(a) * long * lean * u * u + Math.cos(a) * w * s); col.push(c.r, c.g, c.b); egg.push(0.15 + 0.85 * Math.sin(u * 2.6)); sway.push(u); } }
    for (let i = 0; i < 4; i++) { const q = n + i * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
  }
  return built(pos, col, egg, sway, idx);
}
function stones(rnd) {
  const pos = [], col = [], egg = [], sway = [], idx = [];
  for (let f = 0; f < 5; f++) {
    const g = mergeVertices(new THREE.IcosahedronGeometry(1, f < 2 ? 3 : 2).deleteAttribute('normal').deleteAttribute('uv')), p = g.attributes.position, r = 0.05 + 0.10 * rnd(), x0 = (rnd() - 0.5) * 0.8, z0 = (rnd() - 0.5) * 0.8, k = 0.45 + 0.2 * rnd(), sh = 0.24 + 0.16 * rnd(), n = pos.length / 3, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const b = 1 + 0.12 * Math.sin(v.x * 2.6 + f * 3) * Math.cos(v.z * 2.2 + f) + 0.05 * Math.sin(v.y * 4 + v.x * 3 + f); pos.push(x0 + v.x * r * b, v.y * r * k * b + r * 0.15, z0 + v.z * r * 1.2 * b); col.push(sh, sh * 1.0, sh * 0.97); egg.push(Math.max(v.y, 0) * 0.85); sway.push(0); }
    for (const i of g.index.array) idx.push(n + i);
  }
  return built(pos, col, egg, sway, idx);
}
function built(pos, col, egg, sway, idx) {
  const g = new THREE.BufferGeometry();
  for (const [name, a, n] of [['position', pos, 3], ['color', col, 3], ['aEgg', egg, 1], ['aSway', sway, 1]]) g.setAttribute(name, new THREE.Float32BufferAttribute(a, n));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
/** What the eggs lie on, with the eggs: uEggs 0..1. They show as a pale, beaded crust; nearer than a few meters, as single beads. */
export function eggMaterial(shadowed, uniforms = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uEggs: miltUniforms.uEggs, uMilt: miltUniforms.uMilt, uMiltThin: miltUniforms.uMiltThin, uTime: atmos.uTime }, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aEgg, aSway; varying float vEgg, vLie; varying vec3 vBead; uniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vEgg = aEgg; vLie = aSway > 0.0 || aEgg == 0.2 ? 0.75 : 0.0; vBead = position;
        #ifdef USE_INSTANCING
          vec4 stem = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0); vBead += stem.xyz; vEgg *= instanceColor.r; float wet = smoothstep(0.05, -0.35, stem.y);
          transformed.xz += vec2(0.10, 0.06) * aSway * aSway * wet * sin(uTime * 0.9 + stem.x * 0.6 + stem.z * 0.4 + aSway); transformed.y *= vLie > 0.0 ? mix(0.16, 1.0, wet) : 1.0;
          if (aSway > 0.0) transformed.y = min(transformed.y, max(-stem.y - 0.13 - 0.05 * fract(aSway * 7.0 + stem.x), 0.03 + 0.1 * position.y));      // what reaches the top of the water trails along under it
        #endif`)
      .replace('#include <color_vertex>', 'vColor = color;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vEgg, vLie; varying vec3 vBead; uniform float uEggs, uMiltThin; uniform vec4 uMilt;
        float bead(vec3 p) { vec3 i = floor(p), f = fract(p) - 0.5; float h = fract(sin(dot(i, vec3(12.99, 78.23, 37.72))) * 43758.55); return smoothstep(0.52, 0.12, length(f + (h - 0.5) * 0.35)); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float patchy = 0.5 + 0.5 * sin(vBead.x * 19.0 + sin(vBead.z * 23.0) * 1.7) * sin(vBead.z * 17.0 + vBead.y * 21.0);
        float coat_ = smoothstep(0.62, 0.78, vEgg * uEggs * 0.80 + 0.42 * patchy), b = max(bead(vBead * 170.0), bead(vBead * 170.0 + 0.5));
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.27, 0.22, 0.10), vec3(0.66, 0.57, 0.34), b), coat_ * 0.9);`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nvec3 sky_ = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz; if (dot(normal, sky_) < 0.0) normal = -normal; normal = normalize(mix(normal, sky_, vLie));')            // (a blade is lit from above, whichever side of it is up)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, 0.28, coat_);')
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\npc_motion = vec4(0.0, 0.0, 0.0, uMilt.w * (1.0 - uMiltThin) > 0.3 && vBead.y < -0.12 ? 0.0 : 1.0);');      // (weed takes the browns of the animals' inks: the day's turned it navy; none where the milt hides it)
  };
  m.customProgramCacheKey = () => 'eggs';
  shadowed?.(m);
  return m;
}
export const beds = { rockweed, eelgrass, stones };
export const seeded = (s) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };

export class HerringView {
  /** ground(x, z): as drawn. level(x, z): how high the sea stands there now. */
  constructor(scene, island, spawn, { ground, level, shadowed }) {
    Object.assign(this, { scene, island, spawn, ground, level, shadowed }); this.laid = false; this.at = null;
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(0, 0, 0, 'YXZ'); this.v = new THREE.Vector3(); this.s = new THREE.Vector3(); this.c = new THREE.Color();
  }

  /** The first time: the map of the bay, and everything to be drawn. */
  lay() {
    this.laid = true;
    layMilt(this.island, this.spawn.place, noiseTexture);
    const g = new THREE.InstancedBufferGeometry(), f = herringGeometry(), rnd = seeded(77);
    for (const n of ['position', 'normal', 'color']) g.setAttribute(n, f.attributes[n]); g.setIndex(f.index); g.instanceCount = FISH;
    g.setAttribute('aWho', new THREE.InstancedBufferAttribute(Float32Array.from({ length: FISH * 4 }, rnd), 4)); g.setAttribute('aIn', new THREE.InstancedBufferAttribute(Float32Array.from({ length: FISH }, (_, i) => i % CLUSTERS), 1));
    const four = () => ({ value: Array.from({ length: CLUSTERS }, () => new THREE.Vector4()) });
    this.fishU = { uTime: atmos.uTime, uSunColor: atmos.uSunColor, uAmbient: atmos.uAmbient, uLightDir: atmos.uLightDir, uShoal: four(), uBed: four(), uWaders: miltUniforms.uWaders };
    this.fish = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.fishU, vertexShader: FISH_VERTEX, fragmentShader: FISH_FRAGMENT, side: THREE.DoubleSide }));
    const mat = eggMaterial(this.shadowed);
    this.beds = [rockweed, eelgrass, stones].map((make, k) => { const m = new THREE.InstancedMesh(make(seeded(5 + k)), mat, BEDS); m.setColorAt(0, this.c.set(1, 1, 1)); m.receiveShadow = true; m.count = 0; return m; });
    const feathers = farMaterial();
    // (their colors as an artist would have them against the woods: a gull is all white and gray, an eagle dark with a white head and tail, a duck dark and pied)
    this.far = { gulls: new FarBirds(FAR, feathers, 1, [0.92, 0.95, 0.97], [0.92, 0.95, 0.97], [0.50, 0.55, 0.60], [0.32, 0.36, 0.40]), eagles: new FarBirds(16, feathers, 1.55, [0.85, 0.84, 0.80], [0.13, 0.10, 0.08], [0.12, 0.09, 0.07], [0.07, 0.06, 0.05]), ducks: new FarBirds(16, feathers, 0.62, [0.16, 0.17, 0.21], [0.55, 0.55, 0.54], [0.12, 0.13, 0.16], [0.10, 0.10, 0.12]) };
    this.all = [this.fish, ...this.beds, ...Object.values(this.far).map((f) => f.mesh)];
    for (const m of this.all) { m.frustumCulled = false; this.scene.add(m); }
  }

  show(on) { if (this.laid) for (const m of this.all) m.visible = on; }

  /** now: { strong, thin, crowd, eggs } (herringSpawn.js), or null if there's none. t: s. people: [{ x, y, z }]. far: { gulls, eagles, ducks }: those too far off to be drawn in full (herringCrowd.js). */
  update(camera, now, t, people, far = {}) {
    const u = miltUniforms;
    if (!now || !this.spawn.place) { u.uMilt.value.w = 0; u.uShoalN.value = 0; u.uEggs.value = 0; this.show(false); return; }
    if (!this.laid) this.lay();
    this.show(true);
    u.uMilt.value.w = Math.max(now.strong, 1e-3); u.uMiltThin.value = now.thin; u.uEggs.value = now.eggs;
    const shoals = this.spawn.shoals(t), c = camera.position;
    shoals.slice(0, SHOALS).forEach((s, i) => u.uShoals.value[i].set(s.x, s.z, s.r * now.crowd, s.yaw));
    u.uShoalN.value = now.crowd > 0.05 ? Math.min(shoals.length, SHOALS) : 0;
    for (let i = 0; i < NEAR; i++) { const p = people[i], low = p && p.y < 3.6 && this.island.height(p.x, p.z) < 0; u.uWaders.value[i].set(p?.x ?? 0, p?.z ?? 0, low ? 2.4 : 0); }
    this.school(c, shoals, now); this.sow(c);
    for (const k in this.far) this.far[k].draw(far[k] ?? [], c, this.level);
  }

  /** The shoals near enough for their fish to be seen, and a patch of the milt before you, where they're at it in the shallows. */
  school(c, shoals, now) {
    const S = this.spawn, near = shoals.map((s) => ({ ...s, d: Math.hypot(s.x - c.x, s.z - c.z) - s.r, up: 0.10 })).filter((s) => s.d < SEES);
    if (!this.pads || Math.hypot(this.pads.x - c.x, this.pads.z - c.z) > 14) {
      this.pads = { x: c.x, z: c.z, all: [] };
      for (let k = 0; k < 60 && this.pads.all.length < 3; k++) { const a = k * 2.399963, r = 5 + k * 0.75, x = Math.round((c.x + Math.cos(a) * r) / 7) * 7, z = Math.round((c.z + Math.sin(a) * r) / 7) * 7, q = S.near(x, z); if (q.heavy > 0.5 && q.off > 5 && q.off < 70 && this.island.height(x, z) < -0.45 && this.pads.all.every((o) => Math.hypot(o.x - x, o.z - z) > 9)) this.pads.all.push({ x, z, r: 6.5, yaw: q.way, up: 0.42, d: r }); }
    }
    const all = [...this.pads.all, ...near].sort((a, b) => a.d - b.d).slice(0, CLUSTERS);
    for (let i = 0; i < CLUSTERS; i++) {
      const s = all[i]; if (!s) { this.fishU.uShoal.value[i].z = 0; continue; }
      const h = this.island.height(s.x, s.z);
      this.fishU.uShoal.value[i].set(s.x, s.z, s.r, s.yaw); this.fishU.uBed.value[i].set(Math.max(-h, 0.4), this.level(s.x, s.z, h), s.up, now.crowd * (s.up > 0.2 ? now.strong * 0.8 : 1));
    }
    this.fish.visible = all.length > 0;
  }

  /** Weed and stones round the eyes, where there's sea bed for them along the spawning shore. Always the same in a place. */
  sow(c) {
    if (this.sown && Math.hypot(this.sown.x - c.x, this.sown.z - c.z) < 9) return;
    this.sown = { x: c.x, z: c.z };
    const I = this.island, n = [0, 0, 0], i0 = Math.round(c.x / CELL), j0 = Math.round(c.z / CELL), R = Math.ceil(BED / CELL);
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
      if (i * i + j * j > R * R) continue;
      const a = i0 + i, b = j0 + j, r = I.hash(a, b, 1731), x = (a + I.hash(a, b, 1732)) * CELL, z = (b + I.hash(a, b, 1733)) * CELL, q = this.spawn.near(x, z);
      if (q.heavy < 0.35 || q.off > 60) continue;
      const patch = I.noise(x / 7.5, z / 7.5, 1734), e = I.inland(x, z); if (e > 5 || e < -48 || patch < -0.05) continue;
      const h = this.ground(x, z), kind = h > -0.55 ? (r < 0.55 ? 0 : 2) : h > -1.3 ? (r < 0.3 ? 0 : r < 0.75 ? 1 : 2) : 1;
      if (h > 0.42 || h < -2.6 || r > 0.35 + patch * 1.6 || n[kind] >= BEDS) continue;
      const m = this.beds[kind], s = 0.75 + 0.7 * I.hash(a, b, 1735);
      this.m.compose(this.v.set(x, h - 0.01, z), this.q.setFromEuler(this.e.set(0, r * 40, 0)), this.s.setScalar(s)); m.setMatrixAt(n[kind], this.m); m.setColorAt(n[kind]++, this.c.setRGB(q.heavy * (0.75 + 0.35 * I.hash(a, b, 1736)), 1, 1));
    }
    this.beds.forEach((m, k) => { m.count = n[k]; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; });
  }
}

function farMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: atmos.uTime, uSunColor: atmos.uSunColor, uAmbient: atmos.uAmbient, uViewProjNow: motion.uViewProjNow, uViewProjPrev: motion.uViewProjPrev }, side: THREE.DoubleSide,
    vertexShader: `#include <common>\n#include <logdepthbuf_pars_vertex>\nuniform float uTime; uniform mat4 uViewProjNow, uViewProjPrev; attribute float aWing; attribute vec3 color, aMoved; varying vec3 vC; varying float vUp; varying vec4 vNow, vWas; varying vec3 vW; varying float vSits;
      void main() { vec3 p = position; float sits = instanceColor.r, late = instanceColor.g * 40.0; p.y += mix(0.24 * sin(aWing * 2.3) + aWing * instanceColor.b * 0.42 * sin(uTime * 17.0 + late), 0.0, sits); if (sits > 0.5 && aWing > 0.0) p = vec3(sign(p.x) * 0.075, 0.05, 0.12 + 0.12 * aWing);
        vC = color; vUp = p.y > 0.03 ? 1.0 : 0.6; vec4 wp = instanceMatrix * vec4(p, 1.0); vSits = sits; vW = wp.xyz; vNow = uViewProjNow * wp; vWas = uViewProjPrev * vec4(wp.xyz - aMoved, 1.0); gl_Position = projectionMatrix * viewMatrix * wp;\n#include <logdepthbuf_vertex>\n}`,
    fragmentShader: `#include <common>\n#include <logdepthbuf_pars_fragment>\n${MOTION_OUT}\nuniform vec3 uSunColor, uAmbient; varying vec3 vC; varying float vUp; varying vec4 vNow, vWas; varying vec3 vW; varying float vSits;
      void main() {\n#include <logdepthbuf_fragment>\ngl_FragColor = vec4(vC * (uAmbient * 0.95 + uSunColor * 0.5 * vUp) * (cross(dFdx(vW), dFdy(vW)).y < 0.0 ? 0.42 : 1.0), 1.0); pc_motion = vec4((vNow.xy / vNow.w - vWas.xy / vWas.w) * 0.5, 1.0, vSits > 0.5 ? 1.0 : 3.0); }`,
  });
}
/** Birds of one kind seen from afar, all in one drawing. (Far off they're drawn a little larger than life, or the painted look's brush would wipe them out.) big: for a gull's size. */
class FarBirds {
  constructor(most, material, big, ...colors) {
    this.most = most; this.big = big; this.mesh = new THREE.InstancedMesh(farBird(...colors), material, most);
    this.mesh.setColorAt(0, new THREE.Color(1, 1, 1)); this.mesh.count = 0; this.moved = new THREE.InstancedBufferAttribute(new Float32Array(most * 3), 3); this.mesh.geometry.setAttribute('aMoved', this.moved);
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(0, 0, 0, 'YXZ'); this.v = new THREE.Vector3(); this.s = new THREE.Vector3(); this.c = new THREE.Color();
  }
  draw(all, c, level) {
    const m = this.mesh, n = Math.min(all.length, this.most);
    for (let i = 0; i < n; i++) {
      const g = all[i], sits = g.how !== 'fly', y = g.how === 'float' ? level(g.x, g.z, g.bed ?? -3) + 0.07 * this.big : g.y, gone = Math.abs(g.x - g.wasX) + Math.abs(g.z - g.wasZ) > 4;
      this.moved.setXYZ(i, gone ? 0 : g.x - g.wasX, gone ? 0 : y - g.wasY, gone ? 0 : g.z - g.wasZ); g.wasX = g.x; g.wasY = y; g.wasZ = g.z;
      this.m.compose(this.v.set(g.x, y, g.z), this.q.setFromEuler(this.e.set(g.pitch, g.yaw, g.bank)), this.s.setScalar(this.big * g.size * (1 + 1.3 * Math.min(Math.max(Math.hypot(g.x - c.x, g.z - c.z) - 45, 0) / 130, 1))));
      m.setMatrixAt(i, this.m); m.setColorAt(i, this.c.setRGB(sits ? 1 : 0, (g.n * 0.618) % 1, g.flaps ? 1 : 0.08));
    }
    m.count = n;
    if (n) m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = this.moved.needsUpdate = true;
  }
}
