// The water of streams, rivers and lakes (the sea is ocean.js). One mesh per ground tile that has any,
// on the tile's own grid, at the water's level (rivers.js says where that is and how it runs).
//
// A standard material, so it is lit, shadowed and reflects the sky like everything else. Ripples come
// from the sea's baked normal map pushed along with the current (two copies half a cycle apart, faded
// in turn, so the pattern moves without ever stretching out). Still water gets only a light breeze on
// it and mirrors the sky; quicker water is riffled; and in the rapids it stands in waves and turns white, as much as
// the plan says it does there (rivers.js `white`, `swell`; the waves' shape is world/rapids.js).
// At a river's mouth the sea's waves run in over it and it fades into the sea (ocean.js, MOUTH_GLSL).
import * as THREE from 'three';
import { atmos } from './atmosphere.js';
import { oceanUniforms, MOUTH_GLSL } from './ocean.js';
import { RIPPLE_GLSL, rippleUniforms } from './ripples.js';
import { SHORE_GLSL, shoreUniforms } from './shore.js';
import { waterTriangles } from './waterGrid.js';
import { RAPID_GLSL } from '../world/rapids.js';

let MATERIAL = null;

export function riverMaterial() {
  if (MATERIAL) return MATERIAL;
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.05, metalness: 0, transparent: true, side: THREE.DoubleSide });   // falls are seen from either side
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = atmos.uTime;
    shader.uniforms.tNormal = oceanUniforms.tNormal;
    shader.uniforms.uSurf = shoreUniforms.uSurf;
    Object.assign(shader.uniforms, rippleUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 aFlow, aRapid; attribute float aDepth, aLip;
        uniform float uTime;
        ${SHORE_GLSL}
        ${RAPID_GLSL}
        varying vec2 vFlow; varying float vDepth, vTrees, vChurn, vLip, vRiver; varying vec3 vWPos; varying vec4 vRapid;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        // near the sea its waves run in over the river
        vRiver = position.y;
        if (vRiver < 1.5) {
          float seaY = shoreLevel((modelMatrix * vec4(position, 1.0)).xz, aDepth - position.y, uTime);
          transformed.y = shoreMax(position.y, seaY, 0.06);
        }
        // the waves that stand in its rapids (too fine for the coarser tiles further off)
        vRapid = aRapid;
        {
          vec3 rw = (modelMatrix * vec4(position, 1.0)).xyz;
          vRapid.z *= 1.0 - smoothstep(70.0, 170.0, length(rw - cameraPosition));
          if (vRapid.z > 0.004) transformed.y += rapidWave(vRapid, rw.xz, uTime);
        }`)
      .replace('#include <logdepthbuf_vertex>', `#include <logdepthbuf_vertex>
        // there it lies on the sea's own surface: a touch nearer, so the sea doesn't show through in patches
        if (vRiver < 1.5) vFragDepth -= 0.06 + 0.012 * gl_Position.w;`)
      .replace('#include <fog_vertex>', `#include <fog_vertex>
        vFlow = aFlow.xy; vTrees = aFlow.z; vChurn = aFlow.w; vDepth = aDepth + transformed.y - position.y; vLip = aLip + transformed.y - position.y;
        vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uTime; uniform sampler2D tNormal;
        ${SHORE_GLSL}
        ${MOUTH_GLSL}
        ${RIPPLE_GLSL}
        ${RAPID_GLSL}
        varying vec2 vFlow; varying float vDepth, vTrees, vChurn, vLip, vRiver; varying vec3 vWPos; varying vec4 vRapid;
        float wFresh = 1.0;
        float wFoam = 0.0, wFres = 0.0; vec3 wR;
        vec2 ripple(vec2 uv) { return texture2D(tNormal, uv).xy * 2.0 - 1.0; }
        // noise drawn out along the current, as foam is: about -1 .. 1
        float strands(vec2 p, vec2 along) {
          return (ripple((p - 1.5 * along) / 5.3).x + ripple((p - 0.5 * along) / 5.3).x + ripple((p + 0.5 * along) / 5.3).x + ripple((p + 1.5 * along) / 5.3).x) * 0.8;
        }`)
      .replace('#include <map_fragment>', `
        // at a waterfall's lip the rock drops away from under the water: the river ends on that very line
        if (vDepth > vLip) discard;
        if (vRiver < 1.5) {
          wFresh = smoothstep(0.0, 0.7, mouthFresh(vRiver, shoreLevel(vWPos.xz, vDepth - vWPos.y, uTime), vWPos.xz, uTime));
          if (wFresh < 0.004) discard;
        }
        float dist = length(vWPos - cameraPosition);
        float speed = length(vFlow);
        // the current: two copies of the ripples carried along, each faded out before it stretches too far
        const float P = 1.6;
        float t0 = fract(uTime / P), t1 = fract(uTime / P + 0.5);
        float w0 = 1.0 - abs(2.0 * t0 - 1.0);
        vec2 drift = vFlow * P;
        vec2 rA = ripple((vWPos.xz - drift * t0) / 2.6) * w0 + ripple((vWPos.xz - drift * t1) / 2.6 + 0.37) * (1.0 - w0);
        vec2 rB = ripple((vWPos.xz - drift * t0 * 0.7) / 0.9 + 0.11) * w0 + ripple((vWPos.xz - drift * t1 * 0.7) / 0.9 + 0.71) * (1.0 - w0);
        // a breeze over everything, which is all still water has
        vec2 rC = ripple(vWPos.xz / 7.0 + uTime * vec2(0.011, 0.006)) + ripple(vWPos.xz / 2.3 - uTime * vec2(0.008, 0.017)) * 0.6;
        // (deep water runs smooth however fast; over a shallow bed the same speed ruffles it)
        float run = smoothstep(0.08, 1.2, speed), ruffled = run * mix(1.0, 0.4, smoothstep(0.7, 2.2, vDepth) * (1.0 - smoothstep(0.05, 0.4, vRapid.x)));
        vec2 slope = (rA * 0.55 + rB * 0.35) * mix(0.06, 0.5, ruffled) + rC * mix(0.06, 0.1, run);
        // slow boils and swirls wandering down where it's deep
        slope += (ripple((vWPos.xz - drift * t0 * 0.8) / 9.0) * w0 + ripple((vWPos.xz - drift * t1 * 0.8) / 9.0 + 0.4) * (1.0 - w0)) * 0.07 * smoothstep(0.35, 1.0, speed) * smoothstep(0.8, 2.0, vDepth);
        // its standing waves
        if (vRapid.z > 0.004) slope -= vFlow / max(speed, 0.01) * rapidTilt(vRapid, vWPos.xz, uTime);
        slope *= 1.0 - smoothstep(30.0, 300.0, dist) * 0.8;
        vec3 stirred = ripplesAt(vWPos.xz, uTime);          // someone in the water (ripples.js)
        slope += stirred.xy;
        vec3 Nw = normalize(vec3(slope.x, 1.0, slope.y));

        // white water: fast and shallow, broken up by the ripples' own noise, carried with the current
        float fn = texture2D(tNormal, (vWPos.xz - drift * t0) / 1.7).b * w0 + texture2D(tNormal, (vWPos.xz - drift * t1) / 1.7 + 0.5).b * (1.0 - w0);
        float fn2 = texture2D(tNormal, (vWPos.xz - drift * t0 * 1.3) / 4.3 + 0.2).b * w0 + texture2D(tNormal, (vWPos.xz - drift * t1 * 1.3) / 4.3 + 0.8).b * (1.0 - w0);
        // how much of the surface is white, by speed; up close the ripple noise decides where, further off
        // (where that noise blurs to grey) just that much white, evenly
        // (the bed's unevenness makes it break a little sooner here and later there, so rapids begin and
        // peter out in ragged tongues)
        float uneven = ripple(vWPos.xz / 11.0).x + ripple(vWPos.zx / 4.7 + 0.3).x * 0.6;
        float white = vRapid.x + uneven * 0.3 * smoothstep(0.03, 0.3, vRapid.x);
        float cover = 0.0;
        cover = max(cover, smoothstep(0.0, 0.95, vChurn) * 0.92);   // a plunge pool: churned white where the fall lands, spreading out
        // the map's blue is its ripples' upward part (0.85-1): one minus it is high on their crests, and
        // over the map half of it is above 0.055, a quarter above 0.1, a tenth above 0.15
        float crest = 1.0 - (fn * 0.7 + fn2 * 0.3);
        // (and as the cover runs out even the highest crests drop below it, so the white thins to nothing)
        float q = 0.02 + 0.15 * pow(1.0 - cover, 1.6) + 0.2 * (1.0 - smoothstep(0.0, 0.16, cover));
        float broken = smoothstep(q - 0.012, q + 0.012, crest);
        wFoam = mix(broken * smoothstep(0.0, 0.03, cover), cover * 0.7, smoothstep(8.0, 45.0, dist));
        float body = 1.0;                                     // how thick the foam lies: thin, the water shows through it
        // rapids: the crests of the standing waves break back upstream, torn into strands that the current draws out
        // behind them, and dark water shows in the troughs
        vec2 along = speed > 0.05 ? vFlow / speed * 1.1 : vec2(0.0);
        float st = strands(vWPos.xz - drift * t0, along) * w0 + strands(vWPos.xz - drift * t1 + 2.1, along) * (1.0 - w0);
        if (white > 0.02) {
          float up = 0.0;
          if (vRapid.z > 0.004) { float ph = rapidPhase(vRapid, vWPos.xz) + 0.55; up = (cos(ph) + 0.25 * cos(2.0 * ph)) * rapidLump(vWPos.xz); }
          float w = smoothstep(0.05, 1.0, white) * mix(0.78, 0.56 + 0.4 * up, smoothstep(0.03, 0.2, vRapid.z));
          float fine = (crest - 0.08) * mix(3.2, 0.6, smoothstep(15.0, 70.0, dist));
          float f = w + st * 0.55 + fine - 0.5;
          float soft = mix(0.09, 0.3, smoothstep(20.0, 120.0, dist));
          wFoam = max(wFoam, smoothstep(-soft, soft, f) * smoothstep(0.02, 0.16, white) * mix(0.72, 0.95, smoothstep(0.0, 0.5, f)));
          wFoam = max(wFoam, 0.2 * w);                        // air in the water pales it all
          body = 0.62 + 0.38 * smoothstep(-0.05, 0.45, f + st * 0.3);
        }
        // in a plunge pool the foam is boiled up in clots and trails, carried out and coming apart on the way
        if (vChurn > 0.01) {
          float clots = ripple((vWPos.xz - drift * t0 * 1.6) / 7.0).x * w0 + ripple((vWPos.xz - drift * t1 * 1.6) / 7.0 + 0.5).x * (1.0 - w0);
          float lace = (crest - 0.08) * 2.2 + clots * 1.3;
          float boil = smoothstep(-0.16, 0.3, vChurn * 1.35 - 0.62 + lace * 0.8);
          wFoam = max(wFoam * (1.0 - smoothstep(0.0, 0.2, vChurn)), boil * mix(0.6, 0.95, smoothstep(0.3, 0.8, vChurn)));
        }

        wFoam = max(wFoam, smoothstep(0.2, 0.9, stirred.z * (0.35 + 5.5 * crest)) * 0.85);

        // falls: where the surface itself is steep the water is all white, streaming down
        vec3 V = normalize(cameraPosition - vWPos);
        vec3 gN = normalize((vec4(vNormal, 0.0) * viewMatrix).xyz);       // the surface's own slope, smooth across
        if (dot(gN, V) < 0.0) gN = -gN;
        float fall = smoothstep(0.3, 0.65, 1.0 - abs(gN.y));
        if (fall > 0.0) {
          vec2 across = speed > 0.01 ? vec2(-vFlow.y, vFlow.x) / speed : vec2(1.0, 0.0);
          float streak = texture2D(tNormal, vec2(dot(vWPos.xz, across) / 1.3, vWPos.y / 5.0 + uTime * 1.4)).b
                       + texture2D(tNormal, vec2(dot(vWPos.xz, across) / 0.5 + 0.3, vWPos.y / 2.0 + uTime * 2.3)).b * 0.6;
          wFoam = max(wFoam, fall * (0.6 + 0.4 * smoothstep(0.6, 1.2, streak)));
          Nw = normalize(mix(Nw, gN, fall));
        }

        // the water's own colour, peaty and dark; see-through where shallow, the bed showing
        float NV = max(dot(Nw, V), 0.0);
        wFres = 0.02 + 0.98 * pow(1.0 - NV, 5.0);
        wR = reflect(-V, Nw);
        diffuseColor.rgb = mix(mix(vec3(0.026, 0.05, 0.03), vec3(0.008, 0.042, 0.04), smoothstep(0.8, 3.5, vDepth)), mix(vec3(0.85, 0.88, 0.88), vec3(0.62, 0.67, 0.69), smoothstep(0.0, 0.2, vChurn)) * body, wFoam);
        diffuseColor.a = mix(0.42, 0.96, smoothstep(0.1, 2.4, vDepth));
        diffuseColor.a = max(max(diffuseColor.a, wFoam), fall * 0.95) * smoothstep(0.0, 0.06, vDepth);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(0.03, 0.09, run), 0.7, wFoam);')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(Nw, 0.0)).xyz);')
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        #ifdef USE_ENVMAP
          // the sky map is only sky: below the treetops round the water it mirrors the trees instead
          radiance = mix(iblIrradiance * vec3(0.035, 0.06, 0.03), radiance, smoothstep(vTrees - 0.12, vTrees + 0.18, wR.y));
        #endif`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
        // what the surface reflects stays, however clear the water under it
        gl_FragColor.a = max(gl_FragColor.a, wFres * smoothstep(0.0, 0.06, vDepth)) * wFresh;`);
  };
  mat.customProgramCacheKey = () => 'river';
  MATERIAL = mat;
  return mat;
}

/** The water over one ground tile: grid (n + 1)², `step` apart, from the worker's level and flow. */
export function riverMesh(n, step, water, heights) {
  const V = n + 1, { level, low, flow, rapid, lip } = water;
  const { idx, extra, feet } = waterTriangles(n, step, water, heights);
  if (!idx.length) return null;
  const E = V * V + extra.length, count = E + feet.length;
  const pos = new Float32Array(count * 3), depth = new Float32Array(count), flows = new Float32Array(count * 4), rapids = new Float32Array(count * 4), lips = new Float32Array(count);
  const put = (v, k, L) => {
    if (Number.isNaN(L)) return;
    pos[v * 3] = (k % V) * step; pos[v * 3 + 1] = L; pos[v * 3 + 2] = ((k / V) | 0) * step;
    depth[v] = L - heights[k];
    for (let q = 0; q < 4; q++) { flows[v * 4 + q] = flow[k * 4 + q]; rapids[v * 4 + q] = rapid[k * 4 + q]; }
  };
  for (let k = 0; k < V * V; k++) { put(k, k, level[k]); lips[k] = lip[k]; }
  extra.forEach((k, e) => { put(V * V + e, k, low[k]); lips[V * V + e] = 50; });      // the water below a fall isn't cut off at its lip
  feet.forEach(([k, y], e) => { put(E + e, k, y); depth[E + e] = 0; lips[E + e] = 50; rapids[(E + e) * 4 + 2] = 0; });      // (fading out where it meets the ground)
  let lo = 1e9, hi = -1e9;
  for (const k of idx) { const y = pos[k * 3 + 1]; if (y < lo) lo = y; if (y > hi) hi = y; }
  const g = new THREE.BufferGeometry();
  g.setIndex(idx);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.computeVertexNormals();
  g.setAttribute('aFlow', new THREE.BufferAttribute(flows, 4));
  g.setAttribute('aRapid', new THREE.BufferAttribute(rapids, 4));
  g.setAttribute('aLip', new THREE.BufferAttribute(lips, 1));
  g.setAttribute('aDepth', new THREE.BufferAttribute(depth, 1));
  g.boundingBox = new THREE.Box3(new THREE.Vector3(0, lo - 0.5, 0), new THREE.Vector3(n * step, hi + 0.6, n * step));   // (the sea's waves may lift it)
  g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
  const m = new THREE.Mesh(g, riverMaterial());
  m.renderOrder = 1.5;            // after the sea, to fade into it
  m.receiveShadow = true;
  m.name = 'water';
  return m;
}
