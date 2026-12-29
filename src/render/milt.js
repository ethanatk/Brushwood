// The herring spawn, as it shows on the water: the milt, a chalky turquoise cloud along the shore of one bay, drawn out in streaks by
// the current; the dark shoals waiting outside it; and the fish dimpling the top. The sea's own shader works it all out (ocean.js), from a
// small map of the bay (world/spawnBay.js), so it lies on the waves and costs next to nothing anywhere else. The painted look asks for the
// same cloud (paint.js), to give it inks of its own: by day the nearest of the others is a sky blue.
//
// It isn't a lagoon: that is clear water over sand, and saturated. Milt is a cloud IN the water. It hides the bottom, takes away the
// depth's dark, scatters nearly white where it's thick, and is never even.
import * as THREE from 'three';
import { miltMap, OUT, SPAN } from '../world/spawnBay.js';

export const SHOALS = 7, NEAR = 5;      // shoals drawn dark in the water; people they part round

export const miltUniforms = {
  tShore: { value: null }, tStreaks: { value: null },
  uMilt: { value: new THREE.Vector4(0, 0, SPAN, 0) },         // the map's corner and span; how far the spawn has come, 0 (none) .. 1 (at its height)
  uMiltThin: { value: 0 },                                    // 0 fresh .. 1 gone: as it's washed out it pales away evenly, from outside in
  uShoals: { value: Array.from({ length: SHOALS }, () => new THREE.Vector4(0, 0, 0, 0)) },      // x, z, radius, which way it's drawn out (rad)
  uShoalN: { value: 0 },
  uEggs: { value: 0 },                                        // how thickly they lie on weed, stones and beach, 0..1
  uWaders: { value: Array.from({ length: NEAR }, () => new THREE.Vector3(0, 0, 0)) },           // x, z, how far they keep off
};

const texture = (data, n, filter = THREE.LinearFilter) => { const t = new THREE.DataTexture(data, n, n); t.magFilter = t.minFilter = filter; t.needsUpdate = true; return t; };
let BLOTS = null;
/** blots: a texture of soft blotches that repeats (whaleWater.js has one). */
export function layMilt(island, bay, blots) {
  const m = miltMap(island, bay), u = miltUniforms;
  u.tShore.value?.dispose(); u.tStreaks.value?.dispose();
  u.tShore.value = texture(m.shore, m.n); u.tStreaks.value = texture(m.streaks, m.n);
  u.uMilt.value.set(m.x0, m.z0, SPAN, 0);
  BLOTS ??= blots(); miltBlots.value = BLOTS;
  return m;
}
export const miltBlots = { value: null };

/** x: how thick the milt is at xz (0..1); y: how much of that is fresh, near white. */
export const MILT_GLSL = /* glsl */ `
  uniform sampler2D tShore, tStreaks, tBlots; uniform vec4 uMilt; uniform float uMiltThin;
  vec2 miltAt(vec2 xz, float t) {
    if (uMilt.w <= 0.0) return vec2(0.0);
    vec2 uv = (xz - uMilt.xy) / uMilt.z;
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return vec2(0.0);
    vec4 m = texture2D(tShore, uv);
    if (m.g < 0.01) return vec2(0.0);
    float off = m.r * ${OUT.toFixed(1)};
    vec2 way = m.ba * 2.0 - 1.0;
    // it drifts along the shore: two copies carried on by turns, each fading out before it's stretched too far
    float a = fract(t / 150.0), b = fract(t / 150.0 + 0.5), w = abs(a * 2.0 - 1.0);
    vec2 da = way * (a - 0.5) * 24.0, db = way * (b - 0.5) * 24.0;
    vec2 long_ = mix(texture2D(tStreaks, uv - da / uMilt.z).rg, texture2D(tStreaks, uv - db / uMilt.z).rg, w);
    float fine = mix(texture2D(tBlots, (xz - da) / 46.0).g, texture2D(tBlots, (xz - db) / 46.0 + 0.37).g, w);
    float broad = texture2D(tBlots, xz / 340.0 + t * 0.00012).r;
    // and close to, ribbons a few meters wide, drawn out the same way: thicker milt, and clearer lanes between
    vec2 rib = mix(da, db, step(0.5, w)); float lane = 0.0;
    for (int k = -2; k <= 2; k++) lane += texture2D(tBlots, (xz - rib + way * float(k) * 4.2) / 31.0).b * 0.2;
    lane = smoothstep(0.36, 0.62, mix(lane, long_.g, 0.35));
    // how far out it reaches: further where the current draws it off, less early on
    float reach = mix(24.0, 84.0, uMilt.w) * (0.35 + 1.3 * broad) * (0.35 + 0.65 * m.g);
    float in_ = 1.0 - off / max(reach * 1.75, 1.0);
    float body = in_ + (long_.r - 0.5) * (0.25 + 0.6 * smoothstep(0.75, 0.35, in_)) * smoothstep(185.0, 110.0, off) + (fine - 0.5) * 0.5 - (1.0 - m.g) * 0.55 - (1.0 - uMilt.w) * 0.35 - uMiltThin * 0.7;
    float thick = smoothstep(-0.05, 0.75, body) * (0.60 + 0.40 * lane) * (1.0 - 0.75 * uMiltThin);
    float fresh = smoothstep(0.45, 0.95, in_) * smoothstep(0.55, 1.0, lane * 0.7 + fine * 0.5) * (1.0 - uMiltThin) * uMilt.w;
    return vec2(thick, fresh * thick);
  }`;

/** Shoals under the surface: x how dark (0..1), and fish at the top: yz the tilt of their rings, w a flash of silver. */
export const SHOAL_GLSL = /* glsl */ `
  uniform vec4 uShoals[${SHOALS}]; uniform int uShoalN; uniform vec3 uWaders[${NEAR}];
  float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  vec4 shoalsAt(vec2 xz, float t, float dist, float milt) {
    vec4 o = vec4(0.0);
    if (uShoalN == 0) return o;
    float dark = 0.0;
    vec2 wob = vec2(texture2D(tBlots, xz / 38.0 + t * 0.004).r, texture2D(tBlots, xz / 38.0 + 0.5 - t * 0.003).g) - 0.5;
    for (int i = 0; i < ${SHOALS}; i++) {
      if (i >= uShoalN) break;
      vec4 s = uShoals[i]; vec2 to = xz - s.xy;
      if (dot(to, to) > s.z * s.z * 5.0) continue;
      float c = cos(s.w), n = sin(s.w); to = vec2(c * to.x + n * to.y, (c * to.y - n * to.x) * 2.1);      // drawn out along its way
      dark = max(dark, 1.0 - smoothstep(0.45, 1.05, length(to + wob * s.z * 1.5) / s.z));
    }
    float busy = max(dark, milt * 0.55);
    if (busy <= 0.0) return o;
    for (int i = 0; i < ${NEAR}; i++) if (uWaders[i].z > 0.0) busy *= 1.0, dark *= smoothstep(0.75, 1.35, distance(xz, uWaders[i].xy) / uWaders[i].z + wob.x * 0.5), busy *= smoothstep(0.6, 1.2, distance(xz, uWaders[i].xy) / uWaders[i].z);
    o.x = dark;
    if (dist < 130.0) {                                  // dimples and flips: one fish to a cell, now and then
      float near = 1.0 - smoothstep(60.0, 130.0, dist);
      for (int k = 0; k < 2; k++) {
        float size = k == 0 ? 0.9 : 1.45; vec2 q = xz / size + float(k) * 7.3, id = floor(q);
        float h = hash21(id + float(k) * 19.0), beat = t * (0.32 + 0.3 * h) + h * 61.0, n = floor(beat), age = fract(beat) / (0.32 + 0.3 * h);
        if (hash21(id + n * 1.7) > busy * 0.42) continue;
        vec2 at = (fract(q) - 0.5 - (vec2(hash21(id + n), hash21(id - n)) - 0.5) * 0.4) * size; float d = length(at);
        float ring_ = cos((d - 0.42 * age) * 42.0) * exp(-pow((d - 0.36 * age) / 0.09, 2.0)) * exp(-age * 2.0) * smoothstep(size * 0.5, size * 0.3, d);
        o.yz += at / max(d, 0.02) * ring_ * 0.55 * near;
        o.w = max(o.w, step(0.72, hash21(id + n * 3.1)) * (1.0 - smoothstep(0.03, 0.10, length(at * vec2(1.0, 2.2)))) * exp(-age * 7.0) * near);
      }
    }
    return o;
  }`;
