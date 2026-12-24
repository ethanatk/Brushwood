// Flames, sparks, smoke and the shimmer of hot air over the campfires (campfireView.js).
//
//   flames   a real volume: each pixel marches through a box round the fire and adds up what burns
//            there, so it is solid from every side, licks round the logs, leans with the wind and
//            throws off tongues that tear free. Shapes come from 3D noise carried upward
//   sparks   little streaks, each a path worked out from its number and the time; a handful always,
//            and a burst when wood goes on
//   smoke    soft puffs rising out of the top, lit by the sky and, low down, by the fire
//   shimmer  the picture behind the hot air is nudged about a little
//   glow     a soft halo, and from far off a point of light: a camp can be seen across the valley
//
// Drawn after anti-aliasing (there is nothing solid here for it to line up from frame to frame) and
// before the bloom. The first draws go to a picture of their own, which the painted look reads too, so
// it can keep the haze off the flames and give them inks of their own.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { atmos } from './atmosphere.js';

const FIRES = 6;                        // drawn in full, at most; the rest are a glow
const SPARKS = 110, STEADY = 34;        // to a fire; the rest of them wait for a burst
const PUFFS = 16;
const GLOWS = 40;

/** Noise that repeats, as a 3D texture: two different smooth fields, each a few sizes of bump added up. */
function noiseVolume(n = 48) {
  const out = new Uint8Array(n * n * n * 2);
  const grid = (cells, seed) => {
    const g = new Float32Array(cells ** 3);
    let s = seed;
    for (let i = 0; i < g.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) | 0; g[i] = (s >>> 8) / 16777216; }
    const at = (x, y, z) => g[(z % cells) * cells * cells + (y % cells) * cells + (x % cells)];
    return (x, y, z) => {
      const X = (x / n) * cells, Y = (y / n) * cells, Z = (z / n) * cells, i = X | 0, j = Y | 0, k = Z | 0;
      const f = (v) => v * v * v * (v * (v * 6 - 15) + 10), u = f(X - i), v = f(Y - j), w = f(Z - k), L = (a, b, t) => a + (b - a) * t;
      return L(L(L(at(i, j, k), at(i + 1, j, k), u), L(at(i, j + 1, k), at(i + 1, j + 1, k), u), v),
        L(L(at(i, j, k + 1), at(i + 1, j, k + 1), u), L(at(i, j + 1, k + 1), at(i + 1, j + 1, k + 1), u), v), w);
    };
  };
  for (const c of [0, 1]) {
    const a = grid(6, 11 + c * 7), b = grid(12, 23 + c * 7), d = grid(24, 41 + c * 7);
    for (let z = 0, o = c; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++, o += 2) {
      const v = a(x, y, z) * 0.58 + b(x, y, z) * 0.29 + d(x, y, z) * 0.13;
      out[o] = Math.min(Math.max((v - 0.5) * 1.75 + 0.5, 0), 1) * 255;
    }
  }
  const t = new THREE.Data3DTexture(out, n, n, n);
  t.format = THREE.RGFormat; t.type = THREE.UnsignedByteType;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.unpackAlignment = 1; t.needsUpdate = true;
  return t;
}

const COMMON = /* glsl */ `
  #define FIRES ${FIRES}
  uniform mat4 uVP; uniform vec4 uFire[FIRES], uMore[FIRES];   // where it stands, its size | seed, s since fed, burst, smoke
  uniform vec4 uAir_[FIRES];                                   // the wind there (x, z), how high its roof is (0: the open sky), the sky's light there
  #define WIND(i) uAir_[i].xy
  uniform float uTime, uGain, uLogFar; uniform vec2 uSize;
  float rnd(float n) { return fract(sin(n * 12.9898 + 4.1414) * 43758.5453); }
`;
const DEPTH = /* glsl */ `
  uniform highp sampler2D tDepth;
  float sceneZ(vec2 uv) { float d = texture2D(tDepth, uv).x; return d >= 1.0 ? 1e6 : exp2(d * uLogFar) - 1.0; }
`;

const FLAME_VERT = /* glsl */ `
  ${COMMON}
  attribute float aFire;
  flat varying int vI; varying vec3 vAt;
  void main() {
    vI = int(aFire);
    vec4 f = uFire[vI];
    float H = 0.75 + 1.45 * f.w, wide = 0.62 + 0.3 * f.w;
    vec3 p = vec3(position.x * wide, (position.y + 0.5) * H * 0.5 * 2.0, position.z * wide);
    p.xz += WIND(vI) * p.y * 0.55;
    vAt = f.xyz + p;
    gl_Position = f.w > 0.0 ? uVP * vec4(vAt, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
  }`;

const FLAME_FRAG = /* glsl */ `
  ${COMMON} ${DEPTH}
  precision highp sampler3D;
  uniform sampler3D tNoise; uniform float uDark;
  flat varying int vI; varying vec3 vAt;

  // what burns at p (m, from the middle of the bed): x how far inside the flame, y how hot
  vec2 flame(vec3 p, float size, float t) {
    float H = 0.45 + 1.0 * size, h = p.y / H;
    if (h < -0.05 || h > 1.25) return vec2(-1.0, 0.0);
    p.xz -= WIND(vI) * p.y * (0.35 + 0.45 * h);
    // the whole body sways, more toward the top
    vec2 sway = texture(tNoise, vec3(p.x * 0.35, p.y * 0.42 - t * 0.85, p.z * 0.35)).rg - 0.5;
    p.xz += sway * (0.12 + 0.75 * h) * (0.35 + 0.3 * size);
    float r = length(p.xz), R = 0.2 + 0.17 * size;
    float hc = clamp(h, 0.0, 1.0);
    float body = R * (0.82 + 0.75 * hc) * pow(1.0 - min(hc, 0.999), 0.85);
    // tongues: long upright noise racing up
    float a = texture(tNoise, vec3(p.x * 1.15, p.y * 0.42 - t * 1.25, p.z * 1.15)).r;
    float b = texture(tNoise, vec3(p.x * 2.5 + 0.3, p.y * 1.05 - t * 2.1, p.z * 2.5)).g;
    float tongues = (a - 0.5) * (1.1 + 1.9 * hc) + (b - 0.5) * (0.45 + 0.55 * hc);
    float d = (body - r) / R + tongues - 0.1 - 0.25 * hc - 1.4 * smoothstep(0.8, 1.25, h);
    d *= smoothstep(-0.05, 0.06, h);
    return vec2(d, clamp(0.2 + 0.72 * d - 0.3 * hc + 0.5 * (b - 0.5) + 0.35 * (a - 0.5), 0.0, 1.0));
  }

  vec3 heat(float x) {
    vec3 c = mix(vec3(0.55, 0.025, 0.002), vec3(1.5, 0.16, 0.008), smoothstep(0.02, 0.22, x));
    c = mix(c, vec3(2.5, 0.55, 0.03), smoothstep(0.2, 0.5, x));
    c = mix(c, vec3(3.4, 1.35, 0.14), smoothstep(0.5, 0.82, x));
    return mix(c, vec3(4.4, 2.6, 0.62), smoothstep(0.82, 1.1, x));
  }

  void main() {
    vec4 f = uFire[vI];
    float t = uTime + uMore[vI].x;
    vec3 dir = normalize(vAt - cameraPosition), o = cameraPosition - f.xyz;
    // the box the flame can be in, with room to lean
    float H = 0.75 + 1.45 * f.w, wide = 0.31 + 0.15 * f.w + length(WIND(vI)) * H * 0.6;
    vec3 lo = vec3(-wide, 0.0, -wide), hi = vec3(wide, H, wide), inv = 1.0 / dir;
    vec3 A = (lo - o) * inv, B = (hi - o) * inv, mn = min(A, B), mx = max(A, B);
    float t0 = max(max(mn.x, max(mn.y, mn.z)), 0.0), t1 = min(mx.x, min(mx.y, mx.z));
    float ahead = dot(dir, -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]));
    t1 = min(t1, sceneZ(gl_FragCoord.xy / uSize) / ahead);
    if (t1 <= t0) discard;
    float n = t0 > 25.0 ? 18.0 : 56.0, ds = (t1 - t0) / n;
    float jig = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    jig = 0.36 + 0.28 * jig;
    vec3 sum = vec3(0.0); float through = 1.0, last = 0.0;
    for (float i = 0.0; i < n; i++) {
      vec3 p = o + dir * (t0 + (i + jig) * ds);
      vec2 d = flame(p, f.w, t);
      float here = smoothstep(0.0, 0.2, d.x) * mix(0.28, 1.0, smoothstep(0.02, 0.42, p.y)), thick = 0.5 * (here + last);   // thin and clear low down, where the wood shows through
      last = here;
      if (thick <= 0.0) continue;
      float a = 1.0 - exp(-thick * ds * 10.0);
      sum += through * a * heat(d.y);
      through *= 1.0 - a * 0.85;
      if (through < 0.03) break;
    }
    gl_FragColor = vec4(sum * uGain, 1.0 - pow(through, mix(1.0, 2.0, 1.0 - uDark)));   // by day more solid, or pale sand shows through
  }`;

const SPARK_VERT = /* glsl */ `
  ${COMMON}
  varying vec2 vQ; varying vec3 vC; varying float vZ;
  vec3 path(vec3 from, float s, float age, float up, vec2 wind) {
    vec3 p = from;
    p.y += up * age - 0.16 * up * age * age * 0.6;
    float w = 0.1 + 0.22 * age;
    p.x += w * (sin(age * (2.1 + 3.0 * rnd(s + 0.1)) + s) + 0.5 * sin(age * 7.3 + s * 3.0)) * 0.6;
    p.z += w * (cos(age * (2.4 + 3.0 * rnd(s + 0.2)) + s * 2.0) + 0.5 * cos(age * 6.1 + s)) * 0.6;
    p.xz += wind * (0.5 * age + 0.5 * age * age);
    return p;
  }
  void main() {
    int fi = gl_InstanceID / ${SPARKS}, k = gl_InstanceID % ${SPARKS};
    vec4 f = uFire[fi], m = uMore[fi];
    float id = float(k) + m.x * 37.0, life, age, s;
    bool on;
    if (k < ${STEADY}) {                         // always a few, one after another
      life = 1.1 + 1.7 * rnd(id); float turns = (uTime + 50.0 * rnd(id + 0.5)) / life;
      s = id + floor(turns) * 1.618; age = fract(turns) * life;
      on = rnd(s + 0.7) < f.w * 0.62;
    } else {                                     // thrown up when wood goes on
      s = id; life = 0.9 + 2.1 * rnd(id); age = m.y - 0.5 * rnd(id + 0.4) * rnd(id + 0.6) - 0.22;
      on = age > 0.0 && age < life && rnd(id + 0.3) < m.z;
    }
    float ang = 6.2832 * rnd(s + 0.31), far = 0.26 * sqrt(rnd(s + 0.43));
    vec3 from = f.xyz + vec3(cos(ang) * far, 0.22 + 0.3 * rnd(s + 0.9), sin(ang) * far);
    float up = 1.0 + 1.7 * rnd(s + 0.17);
    vec3 a = path(from, s, age, up, WIND(fi)), b = path(from, s, age + 0.028, up, WIND(fi));
    vec4 pa = uVP * vec4(a, 1.0), pb = uVP * vec4(b, 1.0);
    vec2 line = (pb.xy / pb.w - pa.xy / pa.w) * uSize * 0.5;
    float len = max(length(line), 0.001); vec2 along = line / len, side = vec2(-along.y, along.x);
    float px = max(0.0065 * uSize.y / pa.w * (0.6 + 0.8 * rnd(s + 0.77)), 0.8);
    vec2 off = along * position.x * (len * 0.5 + px) + side * position.y * px;
    gl_Position = on && pa.w > 0.1 && pb.w > 0.1 ? vec4(pa.xy + off / uSize * 2.0 * pa.w, pa.zw) : vec4(2.0, 2.0, 2.0, 1.0);
    float x = age / life, fade = (1.0 - smoothstep(0.6, 1.0, x)) * smoothstep(0.0, 0.05, x);
    vC = mix(vec3(5.5, 2.6, 0.5), vec3(2.6, 0.32, 0.02), smoothstep(0.05, 0.75, x)) * fade * (0.7 + 0.3 * sin(age * 31.0 + s)) * min(1.0, 0.0065 * uSize.y / pa.w + 0.25);
    vQ = position.xy; vZ = pa.w;
  }`;
const SPARK_FRAG = /* glsl */ `
  ${COMMON} ${DEPTH}
  varying vec2 vQ; varying vec3 vC; varying float vZ;
  void main() {
    if (sceneZ(gl_FragCoord.xy / uSize) < vZ) discard;
    float a = smoothstep(1.0, 0.35, length(vQ));
    gl_FragColor = vec4(vC * uGain * a, a * 0.5 * min(1.0, vC.r));
  }`;

const PUFF_VERT = /* glsl */ `
  ${COMMON}
  varying vec2 vQ; varying float vA, vZ, vLow, vS, vSky;
  void main() {
    int fi = gl_InstanceID / ${PUFFS}, k = gl_InstanceID % ${PUFFS};
    vec4 f = uFire[fi], m = uMore[fi];
    float life = 6.5, turns = uTime / life + float(k) / ${PUFFS}.0 + rnd(m.x), x = fract(turns), s = float(k) * 7.1 + floor(turns) * 3.3 + m.x;
    float top = 0.35 + 0.95 * f.w, age = x * life;
    vec3 p = f.xyz + vec3(0.0, top + 0.85 * age - 0.035 * age * age, 0.0);
    p.x += 0.16 * age * (rnd(s) - 0.5) + 0.1 * sin(age * 1.1 + s); p.z += 0.16 * age * (rnd(s + 0.5) - 0.5) + 0.1 * cos(age * 0.9 + s);
    p.xz += WIND(fi) * (0.25 * top + 0.75 * age + 0.06 * age * age);
    float r = 0.16 + 0.17 * age, roof = uAir_[fi].z;
    vSky = uAir_[fi].w;
    if (roof > 0.0) {                          // it gathers under the roof, and spreads
      float room = max(roof - 0.45, top), over = max(p.y - f.y - room, 0.0), way = 6.2832 * rnd(s + 0.77);
      p.y -= over; p.xz += vec2(cos(way), sin(way)) * over * 0.8; r += 0.12 * over;
    }
    float turn = s + age * 0.35 * (rnd(s + 0.2) - 0.5);
    vec2 q = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * position.xy;
    p += (vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * position.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * position.y) * r;
    vec4 c = uVP * vec4(p, 1.0);
    vA = m.w * smoothstep(0.0, 0.12, x) * pow(1.0 - x, 1.4);
    gl_Position = vA > 0.004 ? c : vec4(2.0, 2.0, 2.0, 1.0);
    vQ = q; vZ = c.w; vLow = exp(-age * 0.9) * f.w; vS = s;
  }`;
const PUFF_FRAG = /* glsl */ `
  ${COMMON} ${DEPTH}
  precision highp sampler3D;
  uniform sampler3D tNoise; uniform vec3 uSky, uSun;
  varying vec2 vQ; varying float vA, vZ, vLow, vS, vSky;
  void main() {
    float soft = clamp((sceneZ(gl_FragCoord.xy / uSize) - vZ) / 0.4, 0.0, 1.0) * smoothstep(0.4, 1.6, vZ);
    float n = texture(tNoise, vec3(vQ * 0.22 + vS * 0.37, uTime * 0.045 + vS * 0.11)).r, r = length(vQ);
    float a = smoothstep(1.0, 0.15, r + (n - 0.5) * 1.1) * soft * vA * 0.3;
    if (a < 0.002) discard;
    vec3 c = ((uSky * 0.34 + uSun * 0.05) * vSky + vec3(0.10, 0.05, 0.022) * (1.0 - vSky)) * (0.75 + 0.5 * n) + vec3(1.0, 0.3, 0.06) * vLow * 0.5 * uGain;
    gl_FragColor = vec4(c * a, a);
  }`;

const GLOW_VERT = /* glsl */ `
  ${COMMON}
  attribute vec4 aAt;                           // where, how bright
  varying vec2 vQ; varying float vZ, vA, vFar;
  void main() {
    vec4 c = uVP * vec4(aAt.xyz, 1.0);
    float px = 1.5 * uSize.y / max(c.w, 0.1);   // 1.5 m or so on screen
    vFar = smoothstep(60.0, 260.0, c.w);
    float r = max(px, mix(0.0, 4.5, vFar));
    gl_Position = aAt.w > 0.0 && c.w > 0.3 ? vec4(c.xy + position.xy * r / uSize * 2.0 * c.w, c.zw) : vec4(2.0, 2.0, 2.0, 1.0);
    vQ = position.xy; vZ = c.w; vA = aAt.w;
  }`;
const GLOW_FRAG = /* glsl */ `
  ${COMMON} ${DEPTH}
  uniform float uAir, uDark;
  varying vec2 vQ; varying float vZ, vA, vFar;
  void main() {
    float r = length(vQ);
    if (r > 1.0) discard;
    float z = sceneZ(gl_FragCoord.xy / uSize), open = mix(smoothstep(vZ - 1.6, vZ + 0.4, z), step(vZ - 1.0, z), vFar);
    float halo = pow(1.0 - r, 2.5) * mix(0.16 * uDark, 2.6, vFar) * exp(-vZ * uAir);
    gl_FragColor = vec4(vec3(1.0, 0.36, 0.08) * halo * vA * open * uGain, vFar * pow(1.0 - r, 2.0) * open * 0.8 * min(vA, 1.0));
  }`;

const MIX_FRAG = /* glsl */ `
  ${COMMON} ${DEPTH}
  precision highp sampler3D;
  uniform sampler2D tColor, tFire; uniform sampler3D tNoise; uniform mat4 uInvVP; uniform int uHot;
  varying vec2 vUv;
  void main() {
    vec2 uv = vUv;
    if (uHot > 0) {                                                    // hot air over the two nearest fires
      vec4 q = uInvVP * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
      vec3 dir = normalize(q.xyz / q.w - cameraPosition);
      float z = sceneZ(vUv);
      for (int i = 0; i < 2; i++) {
        if (i >= uHot) break;
        vec3 to = uFire[i].xyz - cameraPosition;
        float s = dot(to.xz, dir.xz) / max(dot(dir.xz, dir.xz), 1e-4);   // where this line of sight passes the fire's middle
        if (s < 0.3 || s > 40.0) continue;
        vec3 p = cameraPosition + dir * s - uFire[i].xyz;
        p.xz -= WIND(i) * p.y * 0.8;
        float top = 0.9 + 1.5 * uFire[i].w;
        float k = exp(-dot(p.xz, p.xz) / (0.09 + 0.05 * p.y * p.y)) * smoothstep(0.1, 0.5, p.y) * (1.0 - smoothstep(top, top * 2.0, p.y));
        k *= smoothstep(0.2, 0.9, uFire[i].w) * smoothstep(0.0, 1.5, z - s);
        if (k < 0.01) continue;
        vec2 n = texture(tNoise, vec3(p.x * 1.6 + p.z * 1.6, p.y * 1.1 - uTime * 1.1, uTime * 0.12 + uMore[i].x)).rg - 0.5;
        uv += n * k * 0.021 / max(s, 1.2) * vec2(uSize.y / uSize.x, 1.0);
      }
    }
    vec4 f = vec4(0.0);                                                // lightly softened: evens out the marching's grain
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) f += texture2D(tFire, vUv + vec2(i, j) / uSize) * float((2 - abs(i)) * (2 - abs(j)));
    f /= 16.0;
    gl_FragColor = vec4(texture2D(tColor, uv).rgb * (1.0 - f.a) + f.rgb, 1.0);
  }`;

export class FirePass extends Pass {
  /** view: the CampfireView; depth: () => the scene's depth; clean: () => the camera's projection without TAA's nudge */
  constructor(camera, depth, clean) {
    super();
    Object.assign(this, { camera, depth, clean });
    this.view = null; this.any = false;
    this.target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    const u = (this.uniforms = {
      uVP: { value: new THREE.Matrix4() }, uInvVP: { value: new THREE.Matrix4() },
      uFire: { value: Array.from({ length: FIRES }, () => new THREE.Vector4()) }, uMore: { value: Array.from({ length: FIRES }, () => new THREE.Vector4()) },
      uAir_: { value: Array.from({ length: FIRES }, () => new THREE.Vector4()) }, uTime: atmos.uTime, uGain: { value: 1 }, uLogFar: { value: 1 }, uSize: { value: new THREE.Vector2(1, 1) },
      tDepth: { value: null }, tNoise: { value: noiseVolume() }, uSky: atmos.uAmbient, uSun: atmos.uSunColor, uAir: { value: 0 }, uDark: { value: 0 },
      tColor: { value: null }, tFire: { value: this.target.texture }, uHot: { value: 0 },
    });
    const blend = { transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
    const make = (vertexShader, fragmentShader, more) => new THREE.ShaderMaterial({ uniforms: u, vertexShader, fragmentShader, ...blend, ...more });
    this.scene = new THREE.Scene();
    const add = (geometry, material, order) => { const m = new THREE.Mesh(geometry, material); m.frustumCulled = false; m.renderOrder = order; this.scene.add(m); return m; };
    const many = (base, n) => { const g = new THREE.InstancedBufferGeometry(); g.index = base.index; g.setAttribute('position', base.attributes.position); g.instanceCount = n; return g; };
    const quad = new THREE.PlaneGeometry(2, 2);
    const glow = many(quad, GLOWS);
    this.glowAt = new THREE.InstancedBufferAttribute(new Float32Array(GLOWS * 4), 4);
    glow.setAttribute('aAt', this.glowAt);
    this.glow = add(glow, make(GLOW_VERT, GLOW_FRAG), 0);
    this.puffs = add(many(quad, 0), make(PUFF_VERT, PUFF_FRAG), 1);
    const box = many(new THREE.BoxGeometry(2, 1, 2), 0);
    box.setAttribute('aFire', new THREE.InstancedBufferAttribute(new Float32Array(FIRES).map((_, i) => FIRES - 1 - i), 1));   // far ones first
    this.flames = add(box, make(FLAME_VERT, FLAME_FRAG, { side: THREE.BackSide }), 2);
    this.sparks = add(many(quad, 0), make(SPARK_VERT, SPARK_FRAG), 3);
    this.mix = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: u, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: MIX_FRAG, depthTest: false, depthWrite: false }));
  }

  setSize(w, h) { this.target.setSize(w, h); this.uniforms.uSize.value.set(w, h); }

  /** Once a frame, before drawing: which fires, and how they burn. */
  update(wind, exposure, night) {
    const u = this.uniforms, lit = this.view?.lit ?? [], c = this.camera.position;
    const full = lit.slice(0, FIRES), gust = 0.16 * Math.min(wind, 2.4) * (1 + 0.35 * Math.sin(atmos.uTime.value * 0.7) + 0.2 * Math.sin(atmos.uTime.value * 1.9 + 1)), way = atmos.uWindDir.value;
    u.uFire.value.forEach((v, i) => {
      const l = full[i], m = u.uMore.value[i];
      if (!l) { v.set(0, -1e5, 0, 0); m.set(0, 99, 0, 0); return; }
      if (l.cave) u.uAir_.value[i].set(l.draft.x, l.draft.z, l.roof, 0); else u.uAir_.value[i].set(way.x * gust, way.y * gust, 0, 1);
      v.set(l.base.x, l.base.y + 0.06, l.base.z, l.size);
      m.set(l.seed, atmos.uTime.value - l.fed, l.burst, l.smoke);
    });
    let n = 0;
    for (const f of this.view?.fires.all.values() ?? []) {
      const l = this.view.looks.get(f.id);
      if (!l?.seen || n >= GLOWS || !(l.size > 0.02)) continue;
      if (Math.hypot(f.x - c.x, f.z - c.z) > 6000) continue;
      this.glowAt.setXYZW(n++, l.base.x, l.base.y + 0.45 + 0.4 * l.size, l.base.z, l.size * Math.min(l.flick ?? 1, 1.3));
    }
    this.glowAt.needsUpdate = true;
    this.glow.geometry.instanceCount = n;
    this.puffs.geometry.instanceCount = full.length * PUFFS;
    this.sparks.geometry.instanceCount = full.length * SPARKS;
    this.flames.geometry.instanceCount = full.length ? FIRES : 0;
    this.any = full.length > 0 || n > 0;
    this.enabled = this.any;
    u.uGain.value = (0.8 + 0.4 * night) / exposure;                  // a flame looks as bright by night as by day: the eye opens, it doesn't
    u.uDark.value = 0.25 + 0.75 * night;
    u.uAir.value = atmos.uFogDensity.value * 0.8 + 0.0002;
    u.uHot.value = Math.min(full.filter((l) => l.size > 0.2).length, 2);
  }

  render(renderer, writeBuffer, readBuffer) {
    const u = this.uniforms, cam = this.camera;
    u.uVP.value.multiplyMatrices(this.clean(), cam.matrixWorldInverse);
    u.uInvVP.value.copy(u.uVP.value).invert();
    u.uLogFar.value = Math.log2(cam.far + 1);
    u.tDepth.value = this.depth();
    u.tColor.value = readBuffer.texture;
    const was = renderer.getClearAlpha(); renderer.getClearColor(_c);
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(this.scene, cam);
    renderer.setClearColor(_c, was);
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.mix.render(renderer);
  }

  dispose() { this.target.dispose(); this.mix.dispose(); }
}
const _c = new THREE.Color();
