// Waterfalls: the falls the river plan found (rivers.js, `plan.falls`), each drawn as water pouring over
// its lip and down the rock, with spray flying off it and mist rising where it lands. (The plunge pool
// below is ground and river water: rivers.js scours the bowl and churns its water, and the river shader
// whitens it. The river itself ends on the line where the rock drops away: riverWater.js, `vLip`.)
//
// The water is followed down in many threads side by side. Each leaves the lip where the rock under it
// gives out, at the river's speed (faster in the middle than at the edges), and falls under gravity;
// where it meets the rock it strikes it, whitens and runs down it, and leaves it again over the next
// ledge. So the sheet takes the shape of its own cliff, and bellies out where it falls free. The rock
// it meets is the ground as drawn (the finest tiles' grid), so it neither sinks in nor hangs off it.
//
// Every point knows how long ago its water left the lip (tau), so the pattern on it is carried down at
// the water's own, growing speed: it leaves as a smooth glassy tongue, breaks up into white within half
// a second, and its strands stretch out as they speed up. Two sheets: the body of the water, and a thin
// ragged veil flying a little in front of it. Between them and the air, the spray: soft scraps of
// water falling along the same path. Lit like everything else, and glowing when the sun is behind.
//
// Spray and mist are one set of billboards each for all the falls, animated wholly on the GPU.
import * as THREE from 'three';
import { atmos } from './atmosphere.js';
import { MOTION_OUT, MOTION_NONE } from './motion.js';
import { FALL, SEG } from '../world/rivers.js';
import { HALF } from '../world/island.js';

const G = 9.81;
const CELL = 0.75;             // m: the ground's finest grid (terrain.js), round the falls
const PATH = 64;               // steps along a fall's path kept for the spray
let NOISE = null;

/** Tileable value-noise fbm in two independent channels (red, green), stretched to the full 0..1. */
function noiseTexture(S = 256) {
  const hash = (i, j, k) => {
    let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k + 17, 2246822519);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const value = (x, y, P, k) => {
    const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const h = (a, b) => hash(((a % P) + P) % P, ((b % P) + P) % P, k);
    return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v;
  };
  const raw = [new Float32Array(S * S), new Float32Array(S * S)];
  for (let c = 0; c < 2; c++) {
    let lo = 1e9, hi = -1e9;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      let s = 0, a = 0.5;
      for (let o = 0; o < 5; o++) { const P = 4 << o; s += a * value((x / S) * P, (y / S) * P, P, c * 10 + o); a *= 0.5; }
      raw[c][y * S + x] = s;
      if (s < lo) lo = s; if (s > hi) hi = s;
    }
    for (let k = 0; k < S * S; k++) raw[c][k] = (raw[c][k] - lo) / (hi - lo);
  }
  const data = new Uint8Array(S * S * 4);
  for (let k = 0; k < S * S; k++) { data[k * 4] = raw[0][k] * 255; data[k * 4 + 1] = raw[1][k] * 255; data[k * 4 + 3] = 255; }
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

// Far off the ground is drawn coarser than the water was fitted to, and could swallow it: the water is
// drawn a little nearer the eye than it is, along the same line of sight, so it looks no different
const PULL = /* glsl */ `{
  float away = length(mvPosition.xyz);
  mvPosition.xyz *= 1.0 - max(away - 90.0, 0.0) * 0.01 / away;
  gl_Position = projectionMatrix * mvPosition;
}`;

function curtainMaterial() {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.5, metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uTime: atmos.uTime, uLightDir: atmos.uLightDir, uSunColor: atmos.uSunColor, tNoise: { value: NOISE } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 aFall; attribute vec3 aMore;
        varying vec4 vFall; varying vec3 vMore; varying vec3 vWPos;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        ${PULL}`)
      .replace('#include <fog_vertex>', `#include <fog_vertex>
        vFall = aFall; vMore = aMore;
        vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uTime; uniform vec3 uLightDir, uSunColor; uniform sampler2D tNoise;
        varying vec4 vFall; varying vec3 vMore; varying vec3 vWPos;
        float cWhite = 0.0, cTilt = 0.0;`)
      .replace('#include <map_fragment>', `
        // vFall: x across (m), y seconds since the water left the lip, z metres fallen, w -1..1 across
        // vMore: x which sheet (0 the body, 1 the veil), y how hard it has just struck rock, z which fall
        float tau = vFall.y, veil = vMore.x, side = abs(vFall.w);
        float run = tau - uTime * (1.0 - 0.12 * veil);          // the veil, mostly air, falls slower
        float sh = vMore.z * 0.217 + veil * 0.43;
        float broke = smoothstep(0.04, 0.5, tau);              // glassy at the lip, broken up within half a second
        // strands wander a little from side to side on the way down
        float x = vFall.x + (texture2D(tNoise, vec2(vFall.x / 5.0 + sh, run * 0.3)).g - 0.5) * 0.9 * broke;
        float n1 = texture2D(tNoise, vec2(x / 5.5 + sh, run * 0.22)).r;         // surges: whole gouts of water
        float n2 = texture2D(tNoise, vec2(x / 2.1 + 0.53 + sh, run * 0.3)).g;   // strands
        float n3 = texture2D(tNoise, vec2(x / 0.7 + 0.21 + sh, run * 0.55)).r;  // fine threads
        // the lip itself parts the water: the same thick and thin places stay put, only slowly shifting
        float n0 = texture2D(tNoise, vec2(x / 3.4 + sh * 1.7, 0.37 + sh + tau * 0.05 + uTime * 0.006)).r;
        float body = smoothstep(0.3, 0.68, n0);
        float streak = clamp((n1 * 0.2 + n2 * 0.45 + n3 * 0.35 - 0.5) * 1.7 + 0.5, 0.0, 1.0);
        cTilt = (texture2D(tNoise, vec2((x + 0.12) / 2.1 + 0.53 + sh, run * 0.3)).g - n2) * 2.2
              + (texture2D(tNoise, vec2((x + 0.05) / 0.7 + 0.21 + sh, run * 0.55)).r - n3) * 0.8;
        // and close to, the finest threads and drops
        float n4 = texture2D(tNoise, vec2(x / 0.22 + 0.7 + sh, run * 1.6)).g, close = 1.0 - smoothstep(8.0, 40.0, length(vWPos - cameraPosition));
        streak = clamp(streak + (n4 - 0.5) * 0.55 * close, 0.0, 1.0);
        cTilt *= broke;
        float airy = smoothstep(0.2, 1.6, tau) * 0.1 + vMore.y * 0.25;          // the further it falls, the whiter
        float strand = smoothstep(0.38, 0.72, streak * 0.7 + body * 0.36 + airy - 0.04);
        cWhite = max(broke * strand, vMore.y * 0.8);
        // the body: green glass at the lip, then water full of air, grey-blue in the creases
        vec3 glass = vec3(0.045, 0.095, 0.085), crease = vec3(0.17, 0.24, 0.28);
        diffuseColor.rgb = mix(mix(glass, crease, broke), vec3(0.75, 0.79, 0.81), cWhite);
        float thin = smoothstep(8.0, 45.0, vFall.z);            // a long drop frays toward spray
        // ragged edges that breathe, and gaps near them that show the wet rock
        float edge = 1.0 - smoothstep(0.55, 0.98, side + ((n2 - 0.5) * 0.7 + (n3 - 0.5) * 0.5 + (0.5 - body) * 0.3) * broke);
        float gaps = smoothstep(0.2, 0.5, streak * 0.55 + body * 0.5 + 0.12 * (1.0 - side) - 0.12 * thin + airy);
        float a = mix(0.82, mix(0.55, 0.97, strand) * gaps, broke) * edge;
        if (veil > 0.5) a = broke * edge * smoothstep(0.52, 0.85, streak + vMore.y * 0.2) * 0.5;
        diffuseColor.a = a * smoothstep(-1.1, -0.15, tau);     // fades in over the river's own surface`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(0.05, 0.3, broke), 0.75, cWhite);')
      .replace('#include <normal_fragment_maps>', `{
        // each strand is a rounded rope of water
        vec3 acrossV = normalize(cross((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz, normal) + 1e-4);
        normal = normalize(normal + acrossV * cTilt);
      }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        // light through the falling water: bright when the sun is behind it, a little always
        vec3 toPix = normalize(vWPos - cameraPosition);
        float through = pow(max(dot(toPix, uLightDir), 0.0), 5.0);
        totalEmissiveRadiance += uSunColor * cWhite * (0.015 + 0.3 * through);`);
  };
  mat.customProgramCacheKey = () => 'waterfall';
  return mat;
}

/** Scraps of water flying along each fall's path (kept in a texture, one row a fall, even in time). */
function sprayMaterial(tPath) {
  return new THREE.ShaderMaterial({
    uniforms: { ...atmos, tNoise: { value: NOISE }, tPath: { value: tPath } },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      uniform float uTime; uniform highp sampler2D tPath;
      attribute vec4 aSeed; attribute vec4 aWay; attribute vec4 aRow;     // aWay: across x, z, out x, z; aRow: row, time down, half-width, size
      varying vec2 vUV; varying float vA; varying vec3 vWPos; varying vec2 vSeed;
      vec3 path(float t) {
        float s = clamp(t / aRow.y, 0.0, 1.0) * ${(PATH - 1).toFixed(1)};
        int i = int(min(floor(s), ${(PATH - 2).toFixed(1)})), row = int(aRow.x);
        return mix(texelFetch(tPath, ivec2(i, row), 0).xyz, texelFetch(tPath, ivec2(i + 1, row), 0).xyz, s - float(i));
      }
      void main() {
        float T = aRow.y, loop = T * (1.08 + 0.3 * aSeed.y);
        float tau = fract(uTime / loop + aSeed.x) * T;
        vec3 p0 = path(tau), p1 = path(min(tau + 0.06, T)), p = p0;
        float c = (aSeed.z * 2.0 - 1.0), grow = min(tau, 3.0);
        p.xz += aWay.xy * c * aRow.z * (1.0 + 0.18 * grow) + aWay.zw * (aSeed.w * (0.15 + 0.4 * grow) - 0.1);
        p.y += 0.1;
        vec4 mvPosition = viewMatrix * vec4(p, 1.0);
        // drawn out along the way it flies, as seen from here
        vec3 vel = (viewMatrix * vec4(p1 - p0 + vec3(0.0, -1e-3, 0.0), 0.0)).xyz;
        float sp = length(vel) / 0.06, flat2 = length(vel.xy) / max(length(vel), 1e-4);
        vec2 dir = length(vel.xy) > 1e-4 ? normalize(vel.xy) : vec2(0.0, 1.0), perp = vec2(-dir.y, dir.x);
        float w = aRow.w * (0.22 + 0.16 * grow) * (0.6 + 0.8 * aSeed.y);
        float l = w * (1.0 + 0.22 * min(sp, 14.0) * flat2);
        mvPosition.xy += perp * position.x * w + dir * position.y * l;
        ${PULL}
        #include <logdepthbuf_vertex>
        vUV = position.xy; vWPos = p; vSeed = aSeed.zw;
        float dist = length(p - cameraPosition);
        vA = smoothstep(0.15, 0.6, tau) * (1.0 - smoothstep(0.93, 1.0, tau / T)) * smoothstep(0.5, 2.0, dist) * (1.0 - smoothstep(350.0, 700.0, dist));
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      ${MOTION_OUT}
      uniform vec3 uLightDir, uSunColor, uAmbient;
      uniform sampler2D tNoise;
      varying vec2 vUV; varying float vA; varying vec3 vWPos; varying vec2 vSeed;
      void main() {
        #include <logdepthbuf_fragment>
        float r2 = dot(vUV, vUV);
        if (r2 > 1.0) discard;
        float n = texture2D(tNoise, vUV * vec2(0.22, 0.12) + vSeed).r * 0.55 + texture2D(tNoise, vUV * vec2(0.6, 0.25) + vSeed.yx).g * 0.45;
        float a = (1.0 - r2) * smoothstep(0.42, 0.7, n) * vA * 0.5;
        vec3 toPix = normalize(vWPos - cameraPosition);
        float fwd = pow(max(dot(toPix, uLightDir), 0.0), 6.0);
        vec3 col = uAmbient * 0.95 + uSunColor * (0.2 * max(uLightDir.y, 0.0) + 0.8 * fwd);
        gl_FragColor = vec4(col, a);
        ${MOTION_NONE}
      }`,
  });
}

function mistMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { ...atmos, tNoise: { value: NOISE } },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      uniform float uTime;
      attribute vec3 aOrigin; attribute vec4 aSeed; attribute vec2 aSize;
      varying float vUp; varying vec2 vUV; varying float vA; varying vec3 vWPos; varying vec2 vSeed;
      void main() {
        float life = 2.6 + 2.4 * aSeed.y;
        float age = fract(uTime / life + aSeed.x);
        float ang = aSeed.z * 6.2831853;
        float r = aSize.y * (0.2 + 0.95 * sqrt(age)) * (0.35 + 0.65 * aSeed.w);
        vec3 p = aOrigin + vec3(cos(ang) * r, 0.15 + age * (1.2 + 3.0 * aSize.x) * (0.4 + aSeed.w), sin(ang) * r);
        p.xz += vec2(0.5, 0.25) * age * 2.0;                       // a breath of air carries it off
        float size = (0.5 + 2.4 * age) * (0.7 + 0.6 * aSeed.y) * (0.55 + 0.45 * min(aSize.x, 1.5));
        vec4 mv = viewMatrix * vec4(p, 1.0);
        mv.xy += position.xy * size;
        // how far above the water: puffs thin out toward it rather than being cut off by it
        vUp = (inverse(viewMatrix) * mv).y - aOrigin.y;
        gl_Position = projectionMatrix * mv;
        #include <logdepthbuf_vertex>
        vUV = position.xy; vWPos = p; vSeed = aSeed.zw;
        float dist = length(p - cameraPosition);
        vA = smoothstep(0.0, 0.12, age) * (1.0 - smoothstep(0.45, 1.0, age)) * min(aSize.x, 1.2)
           * (1.0 - smoothstep(500.0, 1100.0, dist)) * smoothstep(0.6, 2.5, dist);   // not in the camera's face
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      ${MOTION_OUT}
      uniform vec3 uLightDir, uSunColor, uAmbient;
      uniform float uTime;
      uniform sampler2D tNoise;
      varying float vUp; varying vec2 vUV; varying float vA; varying vec3 vWPos; varying vec2 vSeed;
      void main() {
        #include <logdepthbuf_fragment>
        float r2 = dot(vUV, vUV);
        if (r2 > 1.0) discard;
        float soft = (1.0 - r2) * (1.0 - r2) * smoothstep(0.0, 0.9, vUp);
        // wisps, not a ball: two scales of noise, drifting, cut so most of each puff is thin
        float wisp = texture2D(tNoise, vUV * 0.3 + vSeed + uTime * vec2(0.012, 0.03)).r * 0.6
                   + texture2D(tNoise, vUV * 0.8 + vSeed.yx - uTime * vec2(0.02, 0.05)).g * 0.4;
        wisp = smoothstep(0.35, 0.8, wisp);
        vec3 toPix = normalize(vWPos - cameraPosition);
        float fwd = pow(max(dot(toPix, uLightDir), 0.0), 6.0);   // mist shines toward the sun
        vec3 col = uAmbient * 0.9 + uSunColor * (0.25 * max(uLightDir.y, 0.0) + 1.0 * fwd);
        gl_FragColor = vec4(col, soft * vA * wisp * 0.075);
        ${MOTION_NONE}
      }`,
  });
}

export class Waterfalls {
  /** `island`: the page's island, its water in use (its plan and its shaped heights). */
  constructor(scene, island) {
    NOISE ??= noiseTexture();
    this.material = curtainMaterial();
    this.group = new THREE.Group();
    this.group.name = 'waterfalls'; this.group.userData.outdoors = true;
    scene.add(this.group);
    this.list = [];
    const plan = island.waterPlan;
    if (!plan) return;
    const F = plan.falls;
    for (let f = 0; f < F.length; f += FALL) {
      const fall = this.build(plan, F, f, island);
      if (fall) this.list.push(fall);
    }
    if (!this.list.length) return;
    this.buildSpray(this.list, scene);
    this.buildMist(this.list, scene);
  }

  /** One fall's water (and its path and where it strikes and lands, for the spray and the mist). */
  build(plan, F, f, island) {
    const S = plan.segs, s0 = F[f + 7], hw = F[f + 6], lipL = F[f + 2], ux = F[f + 14], uz = F[f + 15];
    const below = F[f + 11] > 0 ? F[f + 13] : F[f + 5], end = below < 0.6 ? 0 : below;
    // the channel's line: from a few segments above the fall to well past its foot
    let a = s0, b = F[f + 8];
    const reach = S[s0 * SEG + 10], count = S.length / SEG;
    while (a > 0 && S[(a - 1) * SEG + 10] === reach && s0 - a < 4) a--;
    while (b + 1 < count && S[(b + 1) * SEG + 10] === reach && b - F[f + 8] < 6) b++;
    const pts = [];
    for (let s = a; s <= b; s++) pts.push([S[s * SEG], S[s * SEG + 1]]);
    pts.push([S[b * SEG + 4], S[b * SEG + 5]]);
    const ahead = (p, q, l) => { const dx = q[0] - p[0], dz = q[1] - p[1], k = l / (Math.hypot(dx, dz) || 1); return [q[0] + dx * k, q[1] + dz * k]; };
    pts.unshift(ahead(pts[1], pts[0], 4));
    pts.push(ahead(pts[pts.length - 2], pts[pts.length - 1], 12));
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const at = (s) => {
      let i = 1;
      while (i < pts.length - 1 && cum[i] < s) i++;
      const t = Math.min(Math.max((s - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1), 0), 1);
      return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t];
    };
    /** The spot `c` metres to the side of the line at s (its heading smoothed, so threads don't kink). */
    const spot = (s, c) => {
      const p = at(s), q = at(s - 1.5), r = at(s + 1.5), dx = r[0] - q[0], dz = r[1] - q[1], l = Math.hypot(dx, dz) || 1;
      return [p[0] - dz / l * c, p[1] + dx / l * c];
    };
    const sLip = cum[s0 - a + 1] + F[f + 16];            // the lip, along this line

    // the ground as it is drawn: flat triangles between points CELL apart
    const seen = new Map();
    const node = (i, j) => {
      const k = i * 65536 + j;
      let h = seen.get(k);
      if (h === undefined) { h = island.height(-HALF + i * CELL, -HALF + j * CELL); seen.set(k, h); }
      return h;
    };
    const ground = (x, z) => {
      const u = (x + HALF) / CELL, v = (z + HALF) / CELL, i = Math.floor(u), j = Math.floor(v), fx = u - i, fz = v - j;
      const B = node(i + 1, j), C = node(i, j + 1);
      if (fx + fz <= 1) { const A = node(i, j); return A + (B - A) * fx + (C - A) * fz; }
      const D = node(i + 1, j + 1);
      return D + (C - D) * (1 - fx) + (B - D) * (1 - fz);
    };

    const id = f / FALL, W = hw * 0.97, N = Math.min(Math.max(Math.round(2 * W / 0.28), 9), 33), BEFORE = 4;
    const wave = (u, k) => Math.sin(u * 5.1 + id * 1.7 + k) * 0.6 + Math.sin(u * 11.3 + id * 2.9 + k * 2.3) * 0.4;

    const spread = (fallen) => 1 + 0.26 * Math.min(fallen / 14, 3) * Math.min(1, 2.5 / hw);      // it widens as it falls: by meters, however wide it is
    /** The rock at a spot: the highest within a hand's breadth or two, so no rib of it cuts through the sheet. */
    const rockAt = (s, c) => {
      let h = -1e9;
      for (const k of [-0.22, 0, 0.22]) { const p = spot(s, c + k); h = Math.max(h, ground(p[0], p[1])); }
      return h + 0.16;
    };
    /** One thread of water: [x, y, z, tau, metres fallen, how hard it has just struck rock] every so often. */
    const thread = (u) => {
      const c0 = u * W;
      // along the river until the rock under it gives out (the same depth the river's shader stops at)
      let s = sLip - 2.5;
      while (s < sLip + 2.5) { const p = spot(s, c0); if (ground(p[0], p[1]) < lipL - 0.5) break; s += 0.08; }
      const brink = s, v0 = F[f + 12] * (1 - 0.38 * u * u) * (1 + 0.1 * wave(u, 0)), out = [];
      for (let k = 0; k < BEFORE; k++) {
        const d = 2.2 * (1 - k / BEFORE), p = spot(brink - d, c0);
        out.push([p[0], lipL + 0.03, p[1], -d / v0, 0, 0]);
      }
      let y = lipL + 0.03, v = v0, vy = 0, tau = 0, hit = 0, air = 0;
      const dt = 0.02;
      const widen = (fallen) => c0 * spread(fallen) + 0.25 * wave(u, 5) * Math.min(fallen / 10, 1);
      let p = spot(s, c0), strike = null;
      out.push([p[0], y, p[1], 0, 0, 0]);
      for (let k = 0; k < 700; k++) {
        s += v * dt; vy -= G * dt; y += vy * dt; tau += dt;
        hit *= 1 - 1.6 * dt;
        p = spot(s, widen(lipL - y));
        const rock = rockAt(s, widen(lipL - y));
        // (one that comes down on the bank beside the pool ends there, and doesn't run on over the grass)
        if (y < rock && F[f + 11] > 0 && y < end + 0.3 * (lipL - end) && Math.hypot(p[0] - F[f + 9], p[1] - F[f + 10]) > F[f + 11] - 0.5 &&
          (p[0] - F[f]) * ux + (p[1] - F[f + 1]) * uz > F[f + 17] - 1) { out.push([p[0], rock, p[1], tau, lipL - y, 1]); break; }
        if (y <= end + 0.02) { out.push([p[0], end + 0.02, p[1], tau, lipL - end, hit]); break; }
        if (y < rock) {
          // on the rock: it runs down it, losing to it some of the speed it fell with
          const grade = (rockAt(s + 0.4, widen(lipL - y)) - rock) / 0.4;
          if (grade > 0.25 && y < end + 1.5) { out.push([p[0], Math.max(y, end), p[1], tau, lipL - y, 1]); break; }      // the far bank: landed
          if (air > 0.25) { const k1 = Math.min(Math.hypot(v, vy) / 9, 1) * (grade > -2.5 ? 1 : 0.45); hit = Math.max(hit, k1); if (!strike && k1 > 0.5 && rock > end + 2) strike = [p[0], rock, p[1]]; }
          const speed = Math.min(Math.max(Math.sqrt(v0 * v0 + 2 * G * Math.max(lipL - rock, 0)) * 0.5, 1.5), 10);
          y = rock; v = Math.max(speed / Math.sqrt(1 + grade * grade), 0.9); vy = Math.min(v * grade, 0.5); air = 0;
        } else air += dt;
        out.push([p[0], y, p[1], tau, lipL - y, hit]);
      }
      out.strike = strike;
      return out;
    };
    const threads = [];
    for (let n = 0; n < N; n++) threads.push(thread(-1 + 2 * n / (N - 1)));
    const mid = threads[N >> 1], foot = mid[mid.length - 1], drop = lipL - foot[1];
    if (drop < 2) return null;

    // the same number of rows down every thread, spread by the way each has to go
    let path = 0;
    for (let k = 1; k < mid.length; k++) path += Math.hypot(mid[k][0] - mid[k - 1][0], mid[k][1] - mid[k - 1][1], mid[k][2] - mid[k - 1][2]);
    const M = Math.min(Math.max(Math.round(path / 0.4), 14), 170), rows = BEFORE + M;
    const even = (t, from, m) => {
      const len = [0];
      for (let k = from + 1; k < t.length; k++) len.push(len[len.length - 1] + Math.hypot(t[k][0] - t[k - 1][0], t[k][1] - t[k - 1][1], t[k][2] - t[k - 1][2]));
      const total = len[len.length - 1], r = [];
      let k = 1;
      for (let q = 0; q < m; q++) {
        const d = total * q / (m - 1);
        while (k < len.length - 1 && len[k] < d) k++;
        const w = len.length < 2 ? 0 : Math.min(Math.max((d - len[k - 1]) / ((len[k] - len[k - 1]) || 1), 0), 1), A = t[from + k - 1], B = t[Math.min(from + k, t.length - 1)];
        r.push(A.map((v, e) => v + (B[e] - v) * w));
      }
      return r;
    };
    const grid = threads.map((t) => [...t.slice(0, BEFORE), ...even(t, BEFORE, M)]);

    const pos = [], fallA = [], more = [], idx = [];
    for (let sheet = 0; sheet < 2; sheet++) {
      const base = pos.length / 3;
      for (let r = 0; r < rows; r++) for (let n = 0; n < N; n++) {
        const q = grid[n][r], u = -1 + 2 * n / (N - 1), t = Math.max(q[3], 0);
        // the veil: wider, and further out the longer it has flown
        const off = sheet ? Math.min(0.08 + 0.28 * t, 0.7) * (1 + 0.5 * wave(u * 1.7, 9)) : 0, wide = sheet ? u * Math.min(0.35 * t, 0.7) : 0;
        pos.push(q[0] + ux * off - uz * wide, q[1], q[2] + uz * off + ux * wide);
        fallA.push(u * W * spread(q[4]), q[3], q[4], u);
        more.push(sheet, q[5], id);
      }
      for (let r = sheet ? BEFORE : 0; r < rows - 1; r++) for (let n = 0; n < N - 1; n++) {
        const A = base + r * N + n, B = A + 1, C = A + N, D = C + 1;
        idx.push(A, C, B, B, C, D);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setIndex(idx);
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aFall', new THREE.Float32BufferAttribute(fallA, 4));
    g.setAttribute('aMore', new THREE.Float32BufferAttribute(more, 3));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, this.material);
    m.renderOrder = 2;
    m.receiveShadow = true;
    m.name = 'waterfall';
    this.group.add(m);

    // the middle's path, even in time, for the spray
    const T = foot[3], way = [];
    for (let q = 0, k = BEFORE + 1; q < PATH; q++) {
      const t = T * q / (PATH - 1);
      while (k < mid.length - 1 && mid[k][3] < t) k++;
      const A = mid[k - 1], B = mid[k], w = Math.min(Math.max((t - A[3]) / ((B[3] - A[3]) || 1), 0), 1);
      way.push(A[0] + (B[0] - A[0]) * w, A[1] + (B[1] - A[1]) * w, A[2] + (B[2] - A[2]) * w, 1);
    }
    const strikes = threads.filter((t) => t.strike).map((t) => t.strike);
    const strength = Math.min(Math.max(drop / 12, 0.3), 1.6) * Math.min(Math.max(hw / 1.8, 0.6), 1.5);
    const landed = { x: foot[0], y: foot[1], z: foot[2] };
    return { mesh: m, landed, drop, hw, strength, ux, uz, T, way, strike: strikes.length ? strikes[strikes.length >> 1] : null, lip: { x: F[f], y: lipL, z: F[f + 1] } };
  }

  /** The spray of all the falls: scraps of water flying down along each one's path. */
  buildSpray(falls, scene) {
    const quad = new THREE.PlaneGeometry(2, 2), g = new THREE.InstancedBufferGeometry();
    g.index = quad.index;
    g.setAttribute('position', quad.getAttribute('position'));
    const tex = new THREE.DataTexture(new Float32Array(falls.flatMap((f) => f.way)), PATH, falls.length, THREE.RGBAFormat, THREE.FloatType);
    tex.needsUpdate = true;
    const seed = [], way = [], row = [];
    let k = 0;
    const rnd = () => { k++; const x = Math.sin(k * 78.233) * 43758.5453; return x - Math.floor(x); };   // fixed, so the same each load
    falls.forEach((f, r) => {
      const n = Math.round(Math.min(14 + f.drop * 2.2 * Math.sqrt(f.hw), 130));
      for (let i = 0; i < n; i++) {
        seed.push(rnd(), rnd(), rnd(), rnd());
        way.push(-f.uz, f.ux, f.ux, f.uz);
        row.push(r, f.T, f.hw, 0.8 + 0.25 * f.hw);
      }
    });
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(seed), 4));
    g.setAttribute('aWay', new THREE.InstancedBufferAttribute(new Float32Array(way), 4));
    g.setAttribute('aRow', new THREE.InstancedBufferAttribute(new Float32Array(row), 4));
    g.instanceCount = seed.length / 4;
    this.spray = new THREE.Mesh(g, sprayMaterial(tex));
    this.spray.frustumCulled = false;
    this.spray.renderOrder = 3;
    this.spray.name = 'spray'; this.spray.userData.outdoors = true;
    scene.add(this.spray);
  }

  /** The mist of all the falls: soft billboards, each looping on its own on the GPU, where the water
   *  lands and (less) where it strikes a ledge on the way. */
  buildMist(falls, scene) {
    const quad = new THREE.PlaneGeometry(2, 2);
    const g = new THREE.InstancedBufferGeometry();
    g.index = quad.index;
    g.setAttribute('position', quad.getAttribute('position'));
    const origin = [], seed = [], size = [];
    let k = 0;
    const rnd = () => { k++; const x = Math.sin(k * 12.9898) * 43758.5453; return x - Math.floor(x); };   // fixed, so the same each load
    const puffs = (x, y, z, n, strength, R) => {
      for (let i = 0; i < n; i++) {
        origin.push(x, y, z);
        seed.push(rnd(), rnd(), rnd(), rnd());
        size.push(strength, R);
      }
    };
    for (const f of falls) {
      puffs(f.landed.x, f.landed.y, f.landed.z, Math.round(16 + 40 * f.strength), f.strength, 0.8 + f.hw * 0.7 + f.drop * 0.05);
      if (f.strike) puffs(...f.strike, Math.round(6 + 10 * f.strength), f.strength * 0.5, f.hw * 0.8);
    }
    g.setAttribute('aOrigin', new THREE.InstancedBufferAttribute(new Float32Array(origin), 3));
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(seed), 4));
    g.setAttribute('aSize', new THREE.InstancedBufferAttribute(new Float32Array(size), 2));
    g.instanceCount = origin.length / 3;
    this.mist = new THREE.Mesh(g, mistMaterial());
    this.mist.frustumCulled = false;
    this.mist.renderOrder = 3;
    this.mist.name = 'mist'; this.mist.userData.outdoors = true;
    scene.add(this.mist);
  }
}
