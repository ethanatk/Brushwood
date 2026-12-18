// The water of streams, rivers and lakes (the sea is ocean.js). One mesh per ground tile that has any,
// on the tile's own grid, at the water's level (rivers.js says where that is and how it runs).
//
// A standard material, so it is lit, shadowed and reflects the sky like everything else. Ripples come
// from the sea's baked normal map pushed along with the current (two copies half a cycle apart, faded
// in turn, so the pattern moves without ever stretching out). Still water gets only a light breeze on
// it and mirrors the sky; fast water is rougher and turns white where it runs steep and shallow.
import * as THREE from 'three';
import { atmos } from './atmosphere.js';
import { oceanUniforms } from './ocean.js';

let MATERIAL = null;

export function riverMaterial() {
  if (MATERIAL) return MATERIAL;
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.05, metalness: 0, transparent: true, side: THREE.DoubleSide });   // falls are seen from either side
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = atmos.uTime;
    shader.uniforms.tNormal = oceanUniforms.tNormal;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 aFlow; attribute float aDepth, aLip;
        varying vec2 vFlow; varying float vDepth, vTrees, vChurn, vLip; varying vec3 vWPos;`)
      .replace('#include <fog_vertex>', `#include <fog_vertex>
        vFlow = aFlow.xy; vTrees = aFlow.z; vChurn = aFlow.w; vDepth = aDepth; vLip = aLip;
        vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uTime; uniform sampler2D tNormal;
        varying vec2 vFlow; varying float vDepth, vTrees, vChurn, vLip; varying vec3 vWPos;
        float wFoam = 0.0, wFres = 0.0; vec3 wR;
        vec2 ripple(vec2 uv) { return texture2D(tNormal, uv).xy * 2.0 - 1.0; }`)
      .replace('#include <map_fragment>', `
        // at a waterfall's lip the rock drops away from under the water: the river ends on that very line
        if (vDepth > vLip) discard;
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
        float run = smoothstep(0.08, 1.2, speed);
        vec2 slope = (rA * 0.55 + rB * 0.35) * mix(0.06, 0.5, run) + rC * mix(0.06, 0.1, run);
        slope *= 1.0 - smoothstep(30.0, 300.0, dist) * 0.8;
        vec3 Nw = normalize(vec3(slope.x, 1.0, slope.y));

        // white water: fast and shallow, broken up by the ripples' own noise, carried with the current
        float fn = texture2D(tNormal, (vWPos.xz - drift * t0) / 1.7).b * w0 + texture2D(tNormal, (vWPos.xz - drift * t1) / 1.7 + 0.5).b * (1.0 - w0);
        float fn2 = texture2D(tNormal, (vWPos.xz - drift * t0 * 1.3) / 4.3 + 0.2).b * w0 + texture2D(tNormal, (vWPos.xz - drift * t1 * 1.3) / 4.3 + 0.8).b * (1.0 - w0);
        // how much of the surface is white, by speed; up close the ripple noise decides where, further off
        // (where that noise blurs to grey) just that much white, evenly
        float cover = smoothstep(1.4, 2.4, speed) * 0.5 * (1.0 - smoothstep(1.5, 4.0, vDepth));
        cover = max(cover, smoothstep(0.0, 0.95, vChurn) * 0.92);   // a plunge pool: churned white where the fall lands, spreading out
        // the map's blue is its ripples' upward part (0.85-1): one minus it is high on their crests, and
        // over the map half of it is above 0.055, a quarter above 0.1, a tenth above 0.15
        float crest = 1.0 - (fn * 0.7 + fn2 * 0.3);
        float q = 0.02 + 0.15 * pow(1.0 - cover, 1.6);
        float broken = smoothstep(q - 0.012, q + 0.012, crest);
        wFoam = mix(broken * step(0.01, cover), cover * 0.7, smoothstep(8.0, 45.0, dist));
        // in a plunge pool the foam is boiled up in clots and trails, carried out and coming apart on the way
        if (vChurn > 0.01) {
          float clots = ripple((vWPos.xz - drift * t0 * 1.6) / 7.0).x * w0 + ripple((vWPos.xz - drift * t1 * 1.6) / 7.0 + 0.5).x * (1.0 - w0);
          float lace = (crest - 0.08) * 2.2 + clots * 1.3;
          float boil = smoothstep(-0.16, 0.3, vChurn * 1.35 - 0.62 + lace * 0.8);
          wFoam = max(wFoam * (1.0 - smoothstep(0.0, 0.2, vChurn)), boil * mix(0.6, 0.95, smoothstep(0.3, 0.8, vChurn)));
        }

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
        diffuseColor.rgb = mix(vec3(0.02, 0.045, 0.03), mix(vec3(0.85, 0.88, 0.88), vec3(0.62, 0.67, 0.69), smoothstep(0.0, 0.2, vChurn)), wFoam);
        diffuseColor.a = mix(0.5, 0.95, smoothstep(0.1, 1.6, vDepth));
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
        gl_FragColor.a = max(gl_FragColor.a, wFres * smoothstep(0.0, 0.06, vDepth));`);
  };
  mat.customProgramCacheKey = () => 'river';
  MATERIAL = mat;
  return mat;
}

/** The water over one ground tile: grid (n + 1)², `step` apart, from the worker's level and flow. */
export function riverMesh(n, step, water, heights) {
  const V = n + 1, { level, flow, lip } = water;
  const pos = new Float32Array(V * V * 3), depth = new Float32Array(V * V);
  for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) {
    const k = j * V + i, L = level[k];
    pos[k * 3] = i * step; pos[k * 3 + 1] = Number.isNaN(L) ? 0 : L; pos[k * 3 + 2] = j * step;
    depth[k] = Number.isNaN(L) ? 0 : L - heights[k];
  }
  const idx = [];
  const wet = (k) => !Number.isNaN(level[k]);
  // nothing near upright: falls are drawn as falls (waterfalls.js), and a steep sheet of river surface
  // between a high and a low level only shows as a white blade
  const steep = step * 0.6 + 0.5;
  const flat = (a, b, c) => Math.max(level[a], level[b], level[c]) - Math.min(level[a], level[b], level[c]) < steep;
  let lo = 1e9, hi = -1e9;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = j * V + i, b = a + 1, c = a + V, d = c + 1;
    // only where the water is over the ground somewhere: elsewhere the banks would hide it anyway
    if (wet(a) && wet(c) && wet(b) && (depth[a] > 0 || depth[b] > 0 || depth[c] > 0) && flat(a, b, c)) idx.push(a, c, b);
    if (wet(b) && wet(c) && wet(d) && (depth[b] > 0 || depth[c] > 0 || depth[d] > 0) && flat(b, c, d)) idx.push(b, c, d);
  }
  if (!idx.length) return null;
  for (const k of idx) { const y = pos[k * 3 + 1]; if (y < lo) lo = y; if (y > hi) hi = y; }
  const g = new THREE.BufferGeometry();
  g.setIndex(idx);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.computeVertexNormals();
  g.setAttribute('aFlow', new THREE.BufferAttribute(flow, 4));
  g.setAttribute('aLip', new THREE.BufferAttribute(lip, 1));
  g.setAttribute('aDepth', new THREE.BufferAttribute(depth, 1));
  g.boundingBox = new THREE.Box3(new THREE.Vector3(0, lo - 0.1, 0), new THREE.Vector3(n * step, hi + 0.1, n * step));
  g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
  const m = new THREE.Mesh(g, riverMaterial());
  m.renderOrder = 1;
  m.receiveShadow = true;
  m.name = 'water';
  return m;
}
