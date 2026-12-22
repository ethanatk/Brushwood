// What moves in the fog near by. Drawn by AtmospherePass (atmosphere.js), together with the even fog it's part of.
//
//   sheets     ordinary fog: soft, ragged sheets lying low, sliding slowly by on the wind
//
// And once in a while (uGrasp; when is up to weather.js) tendrils: thin strands that creep over the ground, curl up
// from it, and reach for whoever walks by. They grow out of the sheets, and sink back into them.
//
//   strands    a strand runs wherever two smooth noise fields both pass through their middle value: that is a
//              curling line in space, never a blob. The two fields drift at different speeds, so where they
//              cross slides about, and the strands writhe, stretch out and draw back
//   ground     the noise is laid on the land (by height above the ground, from the sea's ground maps), so
//              strands flow over humps and down banks; they are thick at the root and thin out as they rise
//   grasping   round the walker space is drawn out toward them, so strands near by turn into fingers
//              pointing inward. They stop short of the face, give way ahead of someone walking, and close in behind
//   picture    strands are soft, so they are drawn at half size, into a picture of their own (TendrilLayer),
//              and laid over the view by depth, so they don't bleed round the edges of what's in front
//   edges      far off, where single strands are too fine to see, the top of a fog bank and the mist in the
//              valleys end in fingers too, longest up the hollows (fogFingers)
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

export const tendrils = {
  uTendrils: { value: 0 },                           // how much fog there is here for either (0..1): weather.js
  uGrasp: { value: 0 },                              // 0 ordinary fog, its sheets … 1 tendrils
  uCreep: { value: new THREE.Vector2() },            // how far they have crept with the wind (m)
  uReach: { value: 7 },                              // m: how strongly strands are drawn toward the walker (0: not)
  tStrands: { value: null },
};

const N = 64;                                        // the noise: N³ texels, repeating

/** Two unlike smooth fields (r, g), slightly bumpy, as a repeating 3D texture; b a finer one, to fray things with. */
function strandVolume() {
  const out = new Uint8Array(N * N * N * 4);
  const add = (cells, seed, sum, k) => {
    const g = new Float32Array(cells ** 3);
    let s = seed;
    for (let i = 0; i < g.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) | 0; g[i] = (s >>> 8) / 16777216; }
    // along one axis: the two cells a texel lies between, and how far it is toward the second
    const at = Array.from({ length: N }, (_, x) => { const X = (x / N) * cells, i = Math.floor(X), f = X - i; return [i, (i + 1) % cells, f * f * f * (f * (f * 6 - 15) + 10)]; });
    for (let z = 0, o = 0; z < N; z++) for (let y = 0; y < N; y++) {
      const [z0, z1, w] = at[z], [y0, y1, v] = at[y];
      const a = (z0 * cells + y0) * cells, b = (z0 * cells + y1) * cells, c = (z1 * cells + y0) * cells, d = (z1 * cells + y1) * cells;
      const across = (i) => (g[a + i] * (1 - v) + g[b + i] * v) * (1 - w) + (g[c + i] * (1 - v) + g[d + i] * v) * w;
      for (let x = 0; x < N; x++, o++) { const [x0, x1, u] = at[x]; sum[o] += k * (across(x0) * (1 - u) + across(x1) * u); }
    }
  };
  [[[5, 0.74], [11, 0.26]], [[5, 0.74], [12, 0.26]], [[10, 0.6], [21, 0.4]]].forEach((octaves, c) => {
    const sum = new Float32Array(N * N * N);
    octaves.forEach(([cells, k], i) => add(cells, 17 + c * 101 + i * 31, sum, k));
    for (let i = 0; i < sum.length; i++) out[i * 4 + c] = Math.min(Math.max((sum[i] - 0.5) * 1.5 + 0.5, 0), 1) * 255;
  });
  const t = new THREE.Data3DTexture(out, N, N, N);
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}
tendrils.tStrands.value = strandVolume();

/** Every frame: how much fog lies here and how far it has turned to tendrils (0..1), and the wind (its way, its
 *  strength) it creeps along on. */
export function updateTendrils(dt, fog, grasp, dir, wind) {
  tendrils.uTendrils.value = fog; tendrils.uGrasp.value = grasp;
  const c = tendrils.uCreep.value, v = Math.min(0.25 + 0.5 * wind, 1.6) * dt;
  c.x += dir.x * v; c.y += dir.y * v;                // (added up, so a wind that turns doesn't swing the whole pattern round)
}

const NOISE_GLSL = /* glsl */ `
precision highp sampler3D;
uniform sampler3D tStrands; uniform float uTendrils, uGrasp, uReach; uniform vec2 uCreep;`;

/** For the pass that draws the air: fogFingers(p), and layTendrils(col, uv, px, z) to lay the picture of the strands
    over col. z: how far off col is (m, along the view); viewZ(uv) must give that for any spot. Needs uTime. */
export const TENDRIL_GLSL = /* glsl */ `
${NOISE_GLSL}
uniform sampler2D tTendrils;

/** The edge or top of far-off fog, seen from afar: 0 in its hollows … 1 on its heights. Soft billows; fingers when it grasps. */
float fogFingers(vec2 p) {
  vec2 q = p - uCreep;
  vec3 a = textureLod(tStrands, vec3(q / 1500.0, uTime * 0.0011), 0.0).rgb;
  q += (a.rg - 0.5) * 380.0;                                         // wound about
  vec3 b = textureLod(tStrands, vec3(q.yx / 640.0, 0.37 + uTime * 0.0023), 0.0).rgb;
  float f = 1.0 - abs(b.r - 0.5) * 4.6;                              // thin crests, wide gaps
  float g = 1.0 - abs(b.g - 0.5) * 6.0;
  float broken = smoothstep(0.3, 0.68, a.b);                         // broken off here and there: fingers, not rings
  float fingers = clamp(max(f, g * 0.8), 0.0, 1.0) * mix(0.15, 1.15, broken);
  float billows = smoothstep(0.2, 0.8, a.r * 0.5 + b.r * 0.35 + b.b * 0.15);
  return mix(billows * 0.75, fingers, 0.2 + 0.8 * uGrasp);
}

vec3 layTendrils(vec3 col, vec2 uv, vec2 px, float z) {
  if (uTendrils < 0.01) return col;
  vec2 size = vec2(textureSize(tTendrils, 0)), at = uv * size - 0.5, f = fract(at);
  ivec2 i = ivec2(floor(at)), top = ivec2(size) - 1;
  vec4 sum = vec4(0.0); float ws = 0.0;
  for (int k = 0; k < 4; k++) {                                      // the four texels round about, by how near their depth is
    ivec2 o = ivec2(k & 1, k >> 1), t = clamp(i + o, ivec2(0), top);
    float zk = viewZ((vec2(t) + 0.5) / size + px * 0.25);
    float w = (o.x == 1 ? f.x : 1.0 - f.x) * (o.y == 1 ? f.y : 1.0 - f.y) + 0.02;
    w /= 0.03 + abs(min(zk, 90.0) - min(z, 90.0)) / min(z, 90.0);
    sum += texelFetch(tTendrils, t, 0) * w; ws += w;
  }
  sum /= ws;
  return col * (1.0 - sum.a) + sum.rgb;
}
`;

/** Needs SKY_GLSL and the ground maps (ocean.js). */
const STRAND_GLSL = /* glsl */ `
${NOISE_GLSL}
/** The ground (or the water over it) at xz, from the finest map that has it: one look, where groundAt() blends three. */
float floorAt(vec2 xz) {
  vec2 a = (xz - uClose.xy) / max(uClose.z, 1.0), b = (xz - uNear.xy) / max(uNear.z, 1.0);
  a = abs(a - 0.5); b = abs(b - 0.5);
  vec2 g = uClose.z > 0.0 && max(a.x, a.y) < 0.49 ? textureLod(tCloseDepth, (xz - uClose.xy) / uClose.z, 0.0).rg
    : uNear.z > 0.0 && max(b.x, b.y) < 0.49 ? textureLod(tNearDepth, (xz - uNear.xy) / uNear.z, 0.0).rg
    : textureLod(tDepthMap, xz / (2.0 * uMapHalf) + 0.5, 0.0).rg;
  return max(max(g.x, g.y), 0.0);
}

/** How thick the strands are at q (1/m), high m above the ground, seen from m off. lit: how much light reaches in;
    near: about how far it is to the next strand (m). */
float strandsAt(vec3 q, float high, float m, vec2 eye, out float lit, out float near) {
  // space drawn out toward the walker: strands there run inward, and hook over toward them as they rise
  vec2 to = q.xz - eye;
  float r = length(to), lean = r + 0.95 * high * (1.0 - smoothstep(12.0, 40.0, r));
  vec2 g = eye + to / max(r, 0.01) * sqrt(lean * lean + uReach * uReach);
  vec3 p = vec3(g.x, high * 1.9, g.y);
  p.xz -= uCreep;
  float t = uTime;
  vec3 fray = textureLod(tStrands, p / 9.0 + vec3(0.0, -t * 0.022, 0.0), 0.0).rgb - 0.5;
  p += fray * vec3(2.0, 2.4, 2.0);                                   // small curls
  float a = textureLod(tStrands, p / 29.0 + vec3(0.0, -t * 0.005, t * 0.0022), 0.0).r - 0.5;
  float b = textureLod(tStrands, p.zyx / 26.0 + vec3(t * 0.006, 0.31 - t * 0.003, 0.0), 0.0).g - 0.5;
  // each stretch of ground reaches out and draws back in its own time
  float grow = smoothstep(0.25, 0.7, textureLod(tStrands, vec3(p.xz / 90.0, t * 0.008), 0.0).r);
  float top = mix(1.7, 6.5, grow) * mix(0.35, 1.0, uGrasp);          // m: how high they rise here (coming on, they grow up from the ground)
  float taper = clamp(1.0 - high / top, 0.0, 1.0);
  float wide = 0.014 + 0.05 * taper * (0.5 + 0.5 * grow) + 0.0007 * m;   // (wider far off, where they'd be too fine to see)
  float off = sqrt(a * a + b * b);
  near = max(off - wide, 0.0) * 2.2;
  float e = off / wide, thread = clamp(0.5 + fray.b * 2.6 + fray.r * 1.4, 0.0, 1.4);
  float strand = exp(-e * e * 1.3) * smoothstep(0.0, 0.3, taper) * (0.25 + 0.75 * thread);
  // wisps: hair-fine strands of the same kind, frayed off the big ones and off the ground
  float fine = 0.045 + 0.05 * taper + 0.0016 * m, f = (fray.r * fray.r + fray.g * fray.g) / (fine * fine);
  float wisp = exp(-f * 1.5) * taper * (0.35 + 0.65 * exp(-off * 7.0)) * smoothstep(0.05, 0.4, grow + 0.15);
  float web = exp(-a * a / (wide * wide) * 2.0) * exp(-abs(b) * 9.0) * taper * thread;   // the thin web a strand trails
  // what they rise from: fog creeping over the ground in winding tongues
  float bed = exp(-high / (0.12 + 0.35 * grow)) * max(exp(-a * a * 200.0), exp(-b * b * 200.0)) * (0.3 + 0.9 * thread);
  // round: a side toward the light and a dusky one, so they show against pale fog as well as against dark woods
  float side = clamp(0.5 + 0.55 * (a + 0.6 * b) / wide, 0.0, 1.0), curl = clamp(0.5 + 0.5 * fray.r / fine, 0.0, 1.0);
  lit = mix(0.6, mix(curl, side, clamp(strand * 1.6, 0.0, 1.0)), clamp((strand + wisp) * 2.0, 0.0, 1.0));
  return 0.9 * strand + 0.5 * wisp + 0.09 * web + 0.26 * bed;
}

/** How thick the sheets of ordinary fog are at q (1/m), high m above the ground. lit: how much light reaches in. */
float sheetsAt(vec3 q, float high, out float lit) {
  vec3 p = vec3(q.x - uCreep.x, high, q.z - uCreep.y);
  float t = uTime;
  vec2 wind = textureLod(tStrands, p / vec3(75.0, 40.0, 75.0) + vec3(0.0, t * 0.0012, 0.0), 0.0).rg - 0.5;
  p.xz += wind * 26.0;                                               // drawn out and bent, never round
  float big = textureLod(tStrands, p / vec3(95.0, 26.0, 95.0) + vec3(0.0, 0.2 - t * 0.0016, 0.0), 0.0).r;
  float small = textureLod(tStrands, p / vec3(34.0, 12.0, 34.0) + vec3(0.0, -t * 0.0035, t * 0.001), 0.0).g;
  float rag = textureLod(tStrands, p / vec3(21.0, 7.0, 21.0) + vec3(t * 0.002, 0.5, 0.0), 0.0).b;
  float n = big * 0.58 + small * 0.28 + rag * 0.14;
  float sheet = smoothstep(0.46, 0.63, n + 0.035 * exp(-high / 0.8));   // most of all along the ground
  lit = clamp(0.74 + 0.5 * (small - 0.5) + 0.03 * high, 0.0, 1.0);
  return 0.17 * sheet * exp(-high / 2.2) * (1.0 - smoothstep(4.5, 6.5, high));
}

/** The sheets and tendrils between the eye and something tEnd m off: rgb their light, a how much they cover. air: how thick the
    even fog between is (1/m). j: a jitter, 0..1. */
vec4 fogTendrils(vec3 ro, vec3 rd, float tEnd, float air, float j) {
  const float FAR = 85.0;
  float end = min(tEnd, FAR), T = 1.0, m = 0.8, len = 0.5;
  vec3 acc = vec3(0.0), base = fogColor(rd);
  vec3 pale = base * (1.12 + 1.5 * uNight * uGrasp) + uSunColor * 0.01 * (1.0 - uCloudCover * 0.6), deep = base * vec3(0.36, 0.46, 0.62);   // (by night the strands catch the moon, or they'd be lost)
  for (int i = 0; i < 52; i++) {
    float at = m + len * j;
    if (at >= end) break;
    vec3 q = ro + rd * at;
    float high = q.y - floorAt(q.xz), fine = 0.18 + 0.022 * at, next;
    if (high > 6.5) next = max(fine, (high - 6.5) * 0.7);            // over them all: come down in long steps
    else {
      float lit = 0.7, d = 0.0;
      next = 0.4 + 0.08 * at;
      if (uGrasp < 0.99) d = sheetsAt(q, max(high, 0.0), lit) * (1.0 - uGrasp);
      if (uGrasp > 0.01) {
        float litS, near, s = strandsAt(q, max(high, 0.0), at, ro.xz, litS, near) * smoothstep(0.0, 0.7, uGrasp);
        lit = (lit * d + litS * s) / max(d + s, 1e-5); d += s;
        next = clamp(near, fine, 0.7 + 0.05 * at);                   // fine steps by a strand, long ones between
      }
      d *= uTendrils * smoothstep(1.2, 3.5, at) * mix(0.4, 1.0, smoothstep(3.0, 14.0, at)) * (1.0 - smoothstep(FAR * 0.55, FAR, at)) * (1.0 - smoothstep(uWxAir.z + 10.0, uWxAir.z + 80.0, q.y));   // (they reach out above the fog's top)
      float o = T * (1.0 - exp(-d * min(len, end - m)));
      acc += o * mix(base, mix(deep, pale, lit), exp(-air * at));    // sunk in the fog before it
      T -= o;
      if (T < 0.02) break;
    }
    m += len; len = next;
  }
  float k = 1.0 - 0.38 * (1.0 - T);                                  // vapor: what's behind always shows through
  return vec4(acc, 1.0 - T) * k;
}
`;

/** The picture of the sheets and strands, half the view's size. */
export class TendrilLayer {
  /** uniforms: those of the pass that lays it over the view (its camera, depth, sky and ground). glsl: the shader
   *  code for the sky and the ground's height. */
  constructor(uniforms, glsl) {
    this.target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    this.material = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `
        ${glsl}
        ${STRAND_GLSL}
        uniform highp sampler2D tDepth; uniform mat4 uInvProj, uCamWorld; uniform vec3 uCamPos; uniform float uLogFar;
        varying vec2 vUv;
        void main() {
          float d = texture2D(tDepth, vUv + 0.25 / vec2(textureSize(tDepth, 0))).x;   // (a shade off the corner between pixels: the same one layTendrils reads)
          vec4 vp = uInvProj * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
          vec3 vdir = normalize(vp.xyz / vp.w), rd = normalize((uCamWorld * vec4(vdir, 0.0)).xyz);
          float t = d < 1.0 ? (exp2(d * uLogFar) - 1.0) / max(-vdir.z, 1e-4) : 1e5;
          float j = aHash(gl_FragCoord.xy * 0.73 + fract(uTime * 3.17) * 37.0);
          gl_FragColor = fogTendrils(uCamPos, rd, t, 0.012 * uTendrils * uTendrils, j);
        }`,
      depthTest: false, depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.material);
  }

  setSize(w, h) { this.target.setSize(Math.max(1, Math.ceil(w / 2)), Math.max(1, Math.ceil(h / 2))); }

  render(renderer) {
    if (tendrils.uTendrils.value < 0.01) return;
    renderer.setRenderTarget(this.target);
    this.quad.render(renderer);
  }

  dispose() { this.target.dispose(); this.material.dispose(); this.quad.dispose(); }
}
