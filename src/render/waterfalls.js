// Waterfalls: the falls the river plan found (rivers.js, `plan.falls`), each drawn as its own curtain of
// water with mist rising where it lands. (The plunge pool below is ground and river water: rivers.js
// scours the bowl and churns its water outward, and the river shader whitens it.)
//
// The curtain follows the water's real path: thrown off the lip at the river's speed, it falls under
// gravity; where the rock is in the way it runs down the rock, and where the cliff is sheer it falls free
// of it. Along the curtain every point knows how long ago its water left the lip (tau), so the pattern
// on it can be carried down at the water's own, growing speed: strands that start short at the lip
// and stretch out as the water accelerates, as in a real fall. The water leaves the lip as a smooth,
// glassy tongue and breaks up into white within half a second; the edges are ragged and the lower
// curtain thins toward spray. Lit like everything else (shadows, sky), and glowing when the sun is behind it.
//
// The mist is one set of soft billboards for all the falls, animated wholly on the GPU: each puff is
// born at the foot, swells, rises and drifts, and fades, on its own loop.
import * as THREE from 'three';
import { atmos } from './atmosphere.js';
import { MOTION_OUT, MOTION_NONE } from './motion.js';
import { FALL } from '../world/rivers.js';

const G = 9.81;
const SEG = 12;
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

function curtainMaterial() {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.5, metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uTime: atmos.uTime, uLightDir: atmos.uLightDir, uSunColor: atmos.uSunColor, tNoise: { value: NOISE } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 aFall; attribute float aLayer;
        varying vec4 vFall; varying float vLayer; varying vec3 vWPos;`)
      .replace('#include <fog_vertex>', `#include <fog_vertex>
        vFall = aFall; vLayer = aLayer;
        vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uTime; uniform vec3 uLightDir, uSunColor; uniform sampler2D tNoise;
        varying vec4 vFall; varying float vLayer; varying vec3 vWPos;
        float cWhite = 0.0;`)
      .replace('#include <map_fragment>', `
        // vFall: x across (m), y seconds since the water left the lip, z metres fallen, w -1..1 across
        float tau = vFall.y, run = tau - uTime;
        float n1 = texture2D(tNoise, vec2(vFall.x / 3.2 + vLayer * 0.37, run * 0.42)).r;      // sheets
        float n2 = texture2D(tNoise, vec2(vFall.x / 1.1 + 0.53 + vLayer * 0.61, run * 0.9)).g; // strands
        float n3 = texture2D(tNoise, vec2(vFall.x / 0.45 + 0.21, run * 1.7)).r;               // fine threads
        float streak = n1 * 0.45 + n2 * 0.35 + n3 * 0.2;
        float broke = smoothstep(0.05, 0.6, tau);             // glassy at the lip, broken up within half a second
        // white where the water is full of air (the strands), dark glassy water between them, which shows
        // the wet rock through; the further it falls, the more of it is white
        float thr = mix(0.62, 0.46, smoothstep(0.5, 3.0, tau));
        float strand = smoothstep(thr - 0.07, thr + 0.07, streak);
        cWhite = broke * strand;
        float body = mix(0.85, mix(0.32, 0.97, strand), broke);
        float thin = smoothstep(6.0, 30.0, vFall.z);            // a long drop frays toward spray
        body *= mix(1.0, smoothstep(0.25, 0.6, n1 * 0.6 + n3 * 0.4), thin * 0.7);
        float edge = 1.0 - smoothstep(0.45, 1.0, abs(vFall.w) + (n2 - 0.5) * 0.8);
        float lip = smoothstep(-0.4, 0.0, tau);                // fades in over the river's own surface
        // a strand is a rounded rope of water: darker in the creases between strands
        float crease = 0.62 + 0.38 * smoothstep(0.25, 0.75, n2);
        diffuseColor.rgb = mix(vec3(0.03, 0.05, 0.045), vec3(0.9, 0.92, 0.94) * crease, cWhite);
        diffuseColor.a = body * edge * lip * (vLayer > 0.5 ? 0.5 : 1.0);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.04, 0.6, cWhite);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        // light through the falling water: bright when the sun is behind it, a little always
        vec3 toPix = normalize(vWPos - cameraPosition);
        float through = pow(max(dot(toPix, uLightDir), 0.0), 5.0);
        totalEmissiveRadiance += uSunColor * cWhite * (0.04 + 0.45 * through) * diffuseColor.a;`);
  };
  mat.customProgramCacheKey = () => 'waterfall';
  return mat;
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
      varying vec2 vUV; varying float vA; varying vec3 vWPos; varying vec2 vSeed;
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
      varying vec2 vUV; varying float vA; varying vec3 vWPos; varying vec2 vSeed;
      void main() {
        #include <logdepthbuf_fragment>
        float r2 = dot(vUV, vUV);
        if (r2 > 1.0) discard;
        float soft = (1.0 - r2) * (1.0 - r2);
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
    this.group.name = 'waterfalls';
    scene.add(this.group);
    this.list = [];
    const plan = island.waterPlan;
    if (!plan) return;
    const F = plan.falls, mist = [];
    for (let f = 0; f < F.length; f += FALL) {
      const fall = this.build(plan, F, f, island);
      if (!fall) continue;
      this.list.push(fall);
      mist.push(fall);
    }
    if (mist.length) this.buildMist(mist, scene);
  }

  /** One fall's curtain (and where it lands, for the mist). */
  build(plan, F, f, island) {
    const S = plan.segs, s0 = F[f + 7], s1 = F[f + 8], hw = F[f + 6];
    const lipL = F[f + 2], footL = F[f + 11] > 0 ? F[f + 13] : F[f + 5], end = footL < 0.6 ? 0 : footL;
    // the path: the channel's line over the fall, from 2 m above the lip to well past its foot
    const pts = [];
    for (let s = s0; s <= s1; s++) pts.push([S[s * SEG], S[s * SEG + 1]]);
    pts.push([S[s1 * SEG + 4], S[s1 * SEG + 5]]);
    const dir = (a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; };
    const d0 = dir(pts[0], pts[1]), d1 = dir(pts[pts.length - 2], pts[pts.length - 1]);
    pts.unshift([pts[0][0] - d0[0] * 2, pts[0][1] - d0[1] * 2]);
    const last = pts[pts.length - 1];
    pts.push([last[0] + d1[0] * 14, last[1] + d1[1] * 14]);
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const at = (s) => {                         // point and heading along the path, s from its start
      let i = 1;
      while (i < pts.length - 1 && cum[i] < s) i++;
      const t = Math.min(Math.max((s - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1), 0), 1), a = pts[i - 1], b = pts[i];
      return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, d: dir(a, b) };
    };

    // follow the water down: thrown off the lip, falling free where it can, running down the rock where not
    const vh = Math.max(F[f + 12], 1.3), ds = 0.12, sLip = 2;
    const nodes = [];
    // vx: the water's speed over the ground; on the rock its speed builds with the drop (less what the
    // rock takes from it), and leaving the rock it carries that speed out into free fall
    let y = lipL, vx = vh, vy = 0, tau = -sLip / vh, fallen = 0, sinceRec = 1e9, landed = null;
    for (let s = 0; s <= cum[cum.length - 1]; s += ds) {
      const p = at(s);
      const prevY = y;
      if (s > sLip) {
        const dt = ds / vx;
        vy -= G * dt; y += vy * dt;
        const rock = island.height(p.x, p.z) + 0.12;
        if (y < rock) {
          if (rock > prevY + 0.05 && s > cum[cum.length - 2]) { landed = { x: p.x, y: prevY, z: p.z }; break; }   // met rising ground below: landed
          const dy = Math.min(rock - prevY, 0), l = Math.hypot(ds, dy);
          y = rock;
          const V = Math.min(Math.sqrt(vh * vh + 2 * G * (lipL - y)) * 0.55, 16);
          vx = Math.max(V * ds / l, vh * 0.6); vy = V * dy / l;
        }
        tau += dt;
      } else tau += ds / vh;
      fallen = lipL - y;
      sinceRec += Math.hypot(ds, y - prevY);
      if (y <= end + 0.03) { y = end + 0.03; nodes.push({ ...p, y, tau, fallen }); landed = { x: p.x, y: end, z: p.z }; break; }
      if (sinceRec >= 0.35) { nodes.push({ ...p, y, tau, fallen }); sinceRec = 0; }
    }
    if (nodes.length < 4) return null;
    landed ??= { x: nodes[nodes.length - 1].x, y: nodes[nodes.length - 1].y, z: nodes[nodes.length - 1].z };
    const drop = lipL - landed.y;
    if (drop < 2) return null;

    // the curtain: five columns across, two layers (the second a little out in front, narrower, fainter)
    const pos = [], fallA = [], layerA = [], idx = [];
    const COLS = [-1, -0.5, 0, 0.5, 1];
    for (let layer = 0; layer < 2; layer++) {
      const base = pos.length / 3;
      nodes.forEach((n, i) => {
        const nx = nodes[Math.min(i + 1, nodes.length - 1)], pv = nodes[Math.max(i - 1, 0)];
        let tx = nx.x - pv.x, tz = nx.z - pv.z;
        const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
        const ax = -tz, az = tx;
        const W = hw * (0.85 + 0.4 * Math.min(n.fallen / 15, 1)) * (layer ? 0.8 : 1);
        const out = layer ? 0.22 * Math.min(n.fallen / 2, 1) : 0;      // in front: away from the cliff
        for (const u of COLS) {
          pos.push(n.x + ax * u * W + tx * out, n.y + (layer ? -0.05 : 0), n.z + az * u * W + tz * out);
          fallA.push(u * W, n.tau, n.fallen, u);
          layerA.push(layer);
        }
      });
      const C = COLS.length;
      for (let i = 0; i < nodes.length - 1; i++) for (let c = 0; c < C - 1; c++) {
        const a = base + i * C + c, b = a + 1, d = a + C, e = d + 1;
        idx.push(a, d, b, b, d, e);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setIndex(idx);
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aFall', new THREE.Float32BufferAttribute(fallA, 4));
    g.setAttribute('aLayer', new THREE.Float32BufferAttribute(layerA, 1));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, this.material);
    m.renderOrder = 2;
    m.receiveShadow = true;
    m.name = 'waterfall';
    this.group.add(m);
    const strength = Math.min(Math.max(drop / 12, 0.3), 1.6) * Math.min(Math.max(hw / 1.8, 0.6), 1.5);
    return { mesh: m, landed, drop, hw, strength, lip: { x: nodes[0].x, y: lipL, z: nodes[0].z } };
  }

  /** The mist of all the falls: soft billboards, each looping on its own on the GPU. */
  buildMist(falls, scene) {
    const quad = new THREE.PlaneGeometry(2, 2);
    const g = new THREE.InstancedBufferGeometry();
    g.index = quad.index;
    g.setAttribute('position', quad.getAttribute('position'));
    const origin = [], seed = [], size = [];
    let k = 0;
    const rnd = () => { k++; const x = Math.sin(k * 12.9898) * 43758.5453; return x - Math.floor(x); };   // fixed, so the same each load
    for (const f of falls) {
      const n = Math.round(16 + 40 * f.strength);
      const R = 0.8 + f.hw * 0.7 + f.drop * 0.05;
      for (let i = 0; i < n; i++) {
        origin.push(f.landed.x, f.landed.y, f.landed.z);
        seed.push(rnd(), rnd(), rnd(), rnd());
        size.push(f.strength, R);
      }
    }
    g.setAttribute('aOrigin', new THREE.InstancedBufferAttribute(new Float32Array(origin), 3));
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(seed), 4));
    g.setAttribute('aSize', new THREE.InstancedBufferAttribute(new Float32Array(size), 2));
    g.instanceCount = origin.length / 3;
    this.mist = new THREE.Mesh(g, mistMaterial());
    this.mist.frustumCulled = false;
    this.mist.renderOrder = 3;
    this.mist.name = 'mist';
    scene.add(this.mist);
  }
}
