// The sea: a disc of rings round the camera, dense near it, out to the horizon. Gerstner waves
// move the vertices; a baked normal map adds the small ripples. The colour comes from the depth
// (the island's coarse height map), the sky's reflection (the same sky as overhead), the sun's
// glitter, and foam where the water is shallow.
import * as THREE from 'three';
import { atmos, SKY_GLSL } from './atmosphere.js';
import { MOTION_OUT, MOTION_NONE, motion } from './motion.js';
import { HALF } from '../world/island.js';
import { RIPPLE_GLSL, rippleUniforms } from './ripples.js';
import { SHORE_GLSL, shoreLevel, shoreUniforms } from './shore.js';
import { FROTH_GLSL, PATCH_GLSL, patchUniforms } from './whaleWater.js';
import { MILT_GLSL, SHOAL_GLSL, miltBlots, miltUniforms } from './milt.js';

export const oceanUniforms = {
  tNormal: { value: null },
  tDepthMap: { value: null },
  tNearDepth: { value: null },
  uNear: { value: new THREE.Vector3(0, 0, 0) },   // the sharp patch: x0, z0, span (0: none yet)
  tCloseDepth: { value: null },
  uClose: { value: new THREE.Vector3(0, 0, 0) },  // the fine patch by the camera
  uMapHalf: { value: HALF },
  uWaveK: { value: 1 },
  uChop: { value: 0 },
};

// direction x, z; steepness; wavelength (m)
const WAVES = [
  [0.85, 0.53, 0.11, 71],
  [0.40, 0.92, 0.10, 37],
  [-0.30, 0.95, 0.09, 19],
  [0.95, -0.31, 0.07, 11.3],
];

// the ground under the water (and the level of a river's water coming in over it): the coarse map of the whole island; round the camera a sharper
// patch (6 m a pixel) so the shallows follow the real shore; and close by a fine one (1.5 m) so
// the water's edge on a beach lands where the sand's own swash does
const GROUND_AT = /* glsl */ `
  uniform sampler2D tDepthMap, tNearDepth, tCloseDepth;
  uniform float uMapHalf;
  uniform vec3 uNear, uClose;
  float patchW(vec2 uv) { vec2 e = min(uv, 1.0 - uv); return smoothstep(0.0, 0.08, min(e.x, e.y)); }
  vec2 groundAt(vec2 xz) {                      // x the ground's height, y the river's level (0: none)
    vec2 g = texture2D(tDepthMap, xz / (2.0 * uMapHalf) + 0.5).rg;
    if (uNear.z > 0.0) {
      vec2 uv = (xz - uNear.xy) / uNear.z;
      float w = patchW(uv);
      if (w > 0.0) g = mix(g, texture2D(tNearDepth, uv).rg, w);
    }
    if (uClose.z > 0.0) {
      vec2 uv = (xz - uClose.xy) / uClose.z;
      float w = patchW(uv);
      if (w > 0.0) g = mix(g, texture2D(tCloseDepth, uv).rg, w);
    }
    return g;
  }`;
/** The ground's height round the camera, for a shader of another file: groundAt(xz) and what it reads. */
export const groundMap = { glsl: GROUND_AT, uniforms: Object.fromEntries(['tDepthMap', 'tNearDepth', 'tCloseDepth', 'uMapHalf', 'uNear', 'uClose'].map((k) => [k, oceanUniforms[k]])) };
// Where a river comes in there is one water, drawn by two meshes: the river's and the sea's. Both lie at
// the higher of the two levels, and one fades out as the other fades in. Needs SHORE_GLSL and tNormal.
export const MOUTH_GLSL = /* glsl */ `
  // 0 sea water … 1 river water: by how far the river's level still stands above the sea's, the waves
  // pushing it back as they come in; the line between them drawn out in wandering tongues
  float mouthFresh(float river, float sea, vec2 xz, float t) {
    float n = (texture2D(tNormal, xz / 17.0 + t * vec2(0.006, -0.004)).x + texture2D(tNormal, xz / 6.1 - t * vec2(0.011, 0.007)).y - 1.0);
    float r = river + n * 0.5 * smoothstep(0.0, 0.3, river) * (1.0 - smoothstep(0.9, 1.4, river));
    return smoothstep(0.03, 1.05, r) * smoothstep(-0.3, 0.1, river - sea);
  }`;
// the two sharper patches: [texture uniform, rect uniform, grid size, span (m), recentre after (m), snap (m)]
const PATCHES = [
  ['tNearDepth', 'uNear', 256, 1536, 384, 64],
  ['tCloseDepth', 'uClose', 256, 384, 96, 16],
];

function ringsGeometry() {
  const seg = 192, rings = 120;
  const pos = [], idx = [];
  pos.push(0, 0, 0);
  for (let r = 1; r <= rings; r++) {
    const rad = r < 40 ? r * 1.6 : 64 * Math.pow(1.065, r - 40);   // 1.6 m steps near, then growing
    for (let s = 0; s < seg; s++) {
      const a = (s / seg) * Math.PI * 2;
      pos.push(Math.cos(a) * rad, 0, Math.sin(a) * rad);
    }
  }
  for (let s = 0; s < seg; s++) idx.push(0, 1 + ((s + 1) % seg), 1 + s);
  for (let r = 1; r < rings; r++) {
    const a0 = 1 + (r - 1) * seg, b0 = 1 + r * seg;
    for (let s = 0; s < seg; s++) {
      const s1 = (s + 1) % seg;
      idx.push(a0 + s, a0 + s1, b0 + s, a0 + s1, b0 + s1, b0 + s);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

/** How high the open sea stands at (x, z) just now, over ground that high: as the vertex shader below has it, near the camera.
 *  (Not the surf.) */
export function swell(x, z, ground) {
  const u = Math.min(Math.max((-ground - 1.4) / 12.6, 0), 1), size = u * u * (3 - 2 * u) * 0.6 * oceanUniforms.uWaveK.value, t = atmos.uTime.value;
  if (size === 0) return 0;
  let px = x, pz = z, y = 0;
  for (let pass = 0; pass < 3; pass++) {            // the waves move the water sideways too: find the water that is here now
    let dx = 0, dz = 0; y = 0;
    for (const [wx, wz, steep, length] of WAVES) {
      const k = 6.2831853 / length, l = Math.hypot(wx, wz), a = (steep / k) * size, f = k * ((wx * px + wz * pz) / l - Math.sqrt(9.8 / k) * t);
      dx += (wx / l) * a * Math.cos(f); dz += (wz / l) * a * Math.cos(f); y += a * Math.sin(f);
    }
    px = x - dx; pz = z - dz;
  }
  return y;
}

/** The same with the surf: how high the sea stands there, as it is drawn, for someone swimming or wading in it. */
export const seaLevel = (x, z, ground) => swell(x, z, ground) + shoreLevel(x, z, -ground, atmos.uTime.value);

export class Ocean {
  constructor(scene) {
    const waveDefs = WAVES.map(([x, z, s, l]) => `vec4(${x.toFixed(3)}, ${z.toFixed(3)}, ${s.toFixed(3)}, ${l.toFixed(2)})`).join(',');
    this.material = new THREE.ShaderMaterial({
      uniforms: { ...atmos, ...oceanUniforms, ...shoreUniforms, ...rippleUniforms, ...patchUniforms, ...miltUniforms, tBlots: miltBlots, uViewProjNow: motion.uViewProjNow, uViewProjPrev: motion.uViewProjPrev },
      transparent: true,
      depthWrite: true,
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        uniform float uTime, uWaveK;
        ${GROUND_AT}
        ${SHORE_GLSL}
        varying vec3 vWPos; varying vec3 vWNorm; varying float vCrest;
        const vec4 WAVES[4] = vec4[4](${waveDefs});
        void main() {
          vec3 wp = (modelMatrix * vec4(position, 1.0)).xyz;
          vec3 p = wp, T = vec3(1, 0, 0), B = vec3(0, 0, 1);
          float crest = 0.0;
          vec2 gr = groundAt(wp.xz);
          float ground = gr.x;
          // the open sea's waves die away over the shallows; the swash takes over at the shore
          float shoal = smoothstep(1.4, 14.0, -ground);
          float fade = (1.0 - smoothstep(1500.0, 6000.0, length(wp.xz - cameraPosition.xz))) * shoal * 0.6;
          for (int i = 0; i < 4; i++) {
            vec4 w = WAVES[i];
            float k = 6.2831853 / w.w, c = sqrt(9.8 / k), a = w.z / k * uWaveK * fade;
            vec2 d = normalize(w.xy);
            float f = k * (dot(d, wp.xz) - c * uTime);
            p.x += d.x * a * cos(f); p.y += a * sin(f); p.z += d.y * a * cos(f);
            float s = w.z * uWaveK * fade;
            T += vec3(-d.x * d.x * s * sin(f), d.x * s * cos(f), -d.x * d.y * s * sin(f));
            B += vec3(-d.x * d.y * s * sin(f), d.y * s * cos(f), -d.y * d.y * s * sin(f));
            crest += sin(f) * w.z;
          }
          // the surf: its own train of waves coming in across the shallows and up the beach
          p.y += shoreLevel(wp.xz, -ground, uTime);
          if (gr.y > 0.0) p.y = mix(p.y, shoreMax(gr.y, p.y, 0.06), smoothstep(0.0, 0.05, gr.y));   // level with the river coming in
          vWPos = p;
          vWNorm = normalize(cross(B, T));
          vCrest = crest;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_fragment>
        ${MOTION_OUT}
        ${SKY_GLSL}
        uniform mat4 uViewProjNow, uViewProjPrev;
        uniform sampler2D tNormal;
        uniform float uWaveK, uChop;
        ${GROUND_AT}
        ${SHORE_GLSL}
        ${MOUTH_GLSL}
        ${RIPPLE_GLSL}
        ${PATCH_GLSL}
        ${FROTH_GLSL}
        ${MILT_GLSL}
        ${SHOAL_GLSL}
        varying vec3 vWPos; varying vec3 vWNorm; varying float vCrest;

        void main() {
          #include <logdepthbuf_fragment>
          vec3 toCam = cameraPosition - vWPos;
          float dist = length(toCam);
          vec3 V = toCam / dist;
          vec2 gr = groundAt(vWPos.xz);
          float ground = gr.x;
          float fresh = gr.y > 0.0 ? mouthFresh(gr.y, shoreLevel(vWPos.xz, -ground, uTime), vWPos.xz, uTime) : 0.0;   // river water here, not the sea's
          if (fresh > 0.995) discard;
          float depth = max(vWPos.y - ground, 0.0);
          // far away the ripples are too small to see one by one, but they're still there: the surface
          // acts rough, blurring and dimming what it reflects instead of turning into a mirror
          float far = smoothstep(40.0, 600.0, dist);

          // ripples: two layers of the baked normals drifting different ways, and a broad slow one
          // (wind lanes and slicks) that carries on into the distance
          vec2 uv1 = vWPos.xz / 23.0 + uTime * vec2(0.012, 0.007);
          vec2 uv2 = vWPos.xz / 8.5 + uTime * vec2(-0.018, 0.011);
          vec2 uv3 = vWPos.xz / 160.0 + uTime * vec2(0.004, -0.002);
          vec3 n1 = texture2D(tNormal, uv1).xyz * 2.0 - 1.0, n2 = texture2D(tNormal, uv2).xyz * 2.0 - 1.0;
          vec3 n3 = texture2D(tNormal, uv3).xyz * 2.0 - 1.0;
          float rip = (0.28 + 0.5 * uChop) * (1.0 - smoothstep(20.0, 240.0, dist));
          vec3 wave = mix(vWNorm, vec3(0.0, 1.0, 0.0), far * 0.8);           // the big swells' shading fades too
          vec3 N = normalize(wave + vec3(n1.x + n2.x, 0.0, n1.y + n2.y) * rip * 0.5 + vec3(n3.x, 0.0, n3.y) * 0.012);
          N = normalize(mix(N, vec3(0.0, 1.0, 0.0), smoothstep(250.0, 2500.0, dist) * 0.6));
          vec3 stirred = ripplesAt(vWPos.xz, uTime);                         // someone in the water (ripples.js)
          vec4 whale = patchesAt(vWPos.xz, uTime);                           // where one has been at the surface: smooth, or white (whaleWater.js)
          vec2 milt = miltAt(vWPos.xz, uTime);                               // the herring spawn (milt.js)
          vec4 shoal = uMilt.w > 0.0 ? shoalsAt(vWPos.xz, uTime, dist, milt.x) : vec4(0.0);
          N = normalize(mix(N, vec3(0.0, 1.0, 0.0), max(whale.x * 0.86, milt.x * 0.45)) + vec3(stirred.x + whale.z + shoal.y, 0.0, stirred.y + whale.w + shoal.z));
          float slick = smoothstep(0.35, 0.75, texture2D(tNormal, vWPos.xz / 410.0 + 0.3).b);   // calmer, glossier streaks

          float NV = max(dot(N, V), 0.0);
          float fres = 0.02 + 0.68 * pow(1.0 - NV, 5.0);
          fres *= 1.0 - far * (0.42 - 0.2 * slick);                          // rough water hides part of the sky
          fres += (0.07 + 0.30 * fres) * whale.x;
          vec3 R = reflect(-V, N); R.y = abs(R.y);
          vec3 sharp = mix(skyGradient(R), skyColor(R, false), 0.45);
          vec3 Rb = normalize(vec3(R.x, 0.1 + 0.35 * max(R.y, 0.0), R.z));    // blurred: an average over a patch of sky, no clouds
          vec3 refl = mix(sharp, skyGradient(Rb) * (1.0 - 0.25 * uCloudCover) + uCloudLight * uCloudCover * 0.12, smoothstep(15.0, 220.0, dist));

          // the water's own colour: light scattered back out of it, turquoise over sand, blue-black deep
          vec3 light = uSunColor * max(uLightDir.y, 0.0) * 0.6 + uAmbient * 0.5;
          vec3 shallow = vec3(0.03, 0.26, 0.25), deep = vec3(0.002, 0.022, 0.05);
          vec3 body = mix(shallow, deep, sqrt(smoothstep(0.2, 16.0, depth))) * light;   // cold northern water: turquoise only in the shallows
          if (uMilt.w > 0.0) {
            body = mix(body, vec3(0.004, 0.014, 0.02) * light, shoal.x * 0.8);
            vec3 cloud = mix(vec3(0.085, 0.235, 0.25), vec3(0.37, 0.585, 0.565), smoothstep(0.42, 1.0, milt.x) * 0.45 + milt.y * 0.55);      // thin: green-blue; thick: chalk
            body = mix(body, cloud * light, milt.x * 0.94);
          }
          float sss = pow(max(dot(V, -uLightDir), 0.0), 4.0) * smoothstep(-0.2, 0.6, vCrest);
          body += vec3(0.02, 0.16, 0.13) * sss * uSunColor * 0.6;

          vec3 col = mix(body, refl * 0.8, fres * (1.0 - 0.35 * milt.x));

          // the sun's glitter
          vec3 H = normalize(uLightDir + V);
          float nh = max(dot(N, H), 0.0);
          col += uSunColor * (pow(nh, 900.0) * 6.0 + pow(nh, 120.0) * 0.12) * (1.0 - uCloudCover * 0.8);

          // under a grey sky the sea is grey: steel under overcast, slate under rain (the weather over this
          // patch of sea, so it stays blue in the sunny gaps between showers)
          vec4 wx = wxAt(vWPos.xz);
          float dull = clamp(smoothstep(0.5, 0.88, wx.b) * 0.85 + smoothstep(0.02, 0.4, wx.r) * 0.15, 0.0, 1.0);
          float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
          col = mix(col, lum * vec3(0.9, 0.98, 1.03) * (1.0 - 0.18 * smoothstep(0.05, 0.5, wx.r)), dull * 0.9 * (1.0 - 0.55 * milt.x));
          col += vec3(0.75, 0.8, 0.78) * (light + uSunColor * 0.35) * shoal.w;      // a flank turned up

          // foam: the breakers coming in through the shallows and the churned water behind them,
          // a lacy film in the swash, and caps on the crests when the sea is rough
          float fn = texture2D(tNormal, vWPos.xz / 6.0 + uTime * 0.03).b;
          // lace: holes and threads in the foam, from the ripple map's slopes (its x and y channels)
          vec2 f1 = texture2D(tNormal, vWPos.xz / 3.1 + uTime * vec2(0.03, 0.01)).rg;
          vec2 f2 = texture2D(tNormal, vWPos.xz / 1.2 - uTime * vec2(0.01, 0.045)).rg;
          float lace = smoothstep(0.47, 0.6, f1.x * 0.55 + f2.y * 0.45 + (f1.y - 0.5) * 0.25);
          lace = mix(lace, 0.75, smoothstep(25.0, 140.0, dist));     // too fine to see apart further off: a soft white line
          vec2 sf = shoreFoam(vWPos.xz, -ground, uTime);
          float surf = (sf.x * (0.2 + 0.8 * lace) + sf.y * lace * lace * 0.75) * min(uSurf, 1.2);
          float film = (1.0 - smoothstep(0.02, 0.22, depth)) * step(-0.6, ground) * lace * 0.55;   // the thin sheet running up the sand
          float caps = smoothstep(0.45, 0.8, vCrest * uChop + fn * 0.3 * uChop);
          float foam = clamp(max(max(max(surf, film), caps), smoothstep(0.15, 0.9, stirred.z * (0.45 + 0.9 * lace)) * 0.9), 0.0, 1.0);
          foam = max(foam, frothAt(whale.y, lace, vWPos.xz, dist));
          col = mix(col, vec3(0.82, 0.86, 0.88) * (light + uSunColor * 0.2), foam * 0.85);

          // see-through in the shallows; at the very edge it thins to nothing, and the sand (which
          // knows its own height exactly) draws the water's edge and the wet sheen under it
          float alpha = mix(0.22, 1.0, smoothstep(0.2, 6.0, depth));
          alpha = max(alpha, max(max(fres, foam), max(milt.x * 0.96, max(shoal.x * 0.85 * smoothstep(0.6, 2.5, depth) * smoothstep(12.0, 45.0, dist), shoal.w))));
          if (shoal.x > 0.0) alpha = mix(alpha, max(min(alpha, 0.42), max(fres, foam)), shoal.x * smoothstep(45.0, 12.0, dist) * (1.0 - milt.x));      // close by, you see into it: the fish themselves (herringView.js)
          alpha *= smoothstep(0.0, 0.06, depth) * (1.0 - smoothstep(0.3, 1.0, fresh));
          gl_FragColor = vec4(col, alpha);
          ${MOTION_NONE}   // the waves move, but too smoothly to need help from TAA
          // but where the water hides what's behind it, it says so (as a thing that stands still): or an animal
          // behind a wave keeps its mark there, and paint.js paints the wave in the animal's inks
          if (alpha > 0.98 || (milt.x > 0.1 && alpha > 0.35)) {
            vec4 seaNow = uViewProjNow * vec4(vWPos, 1.0), seaPrev = uViewProjPrev * vec4(vWPos, 1.0);
            if (seaPrev.w > 0.0) pc_motion = vec4((seaNow.xy / seaNow.w - seaPrev.xy / seaPrev.w) * 0.5, 1.0, 1.0);
          }
        }`,
    });
    this.mesh = new THREE.Mesh(ringsGeometry(), this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.name = 'ocean'; this.mesh.userData.outdoors = true;
    scene.add(this.mesh);
  }

  /** Follow the camera, in whole steps of the finest rings so the waves don't swim; keep the sharp
   *  depth patch centred near it. */
  update(camera) {
    const s = 1.6, c = camera.position;
    this.mesh.position.set(Math.round(c.x / s) * s, 0, Math.round(c.z / s) * s);
    shoreUniforms.uSurf.value = oceanUniforms.uWaveK.value;
    if (!this.pool || c.y > 900) return;
    this.busy ??= {};
    for (const [tex, rect, size, span, move, snap] of PATCHES) {
      if (this.busy[tex]) continue;
      const n = oceanUniforms[rect].value;
      const cx = n.x + n.z / 2, cz = n.y + n.z / 2;
      if (n.z > 0 && Math.abs(c.x - cx) < move && Math.abs(c.z - cz) < move) continue;
      this.busy[tex] = true;
      const x0 = Math.round(c.x / snap) * snap - span / 2, z0 = Math.round(c.z / snap) * snap - span / 2;
      this.pool.run({ type: 'map', size, x0, z0, span }, 0).then((r) => {
        this.busy[tex] = false;
        if (!r) return;
        const old = oceanUniforms[tex].value;
        oceanUniforms[tex].value = depthTexture(r.heights, r.size);
        oceanUniforms[rect].value.set(x0, z0, span);
        if (old && old !== this.placeholder) old.dispose();
      });
    }
  }

  setDepthMap(heights, size) {
    oceanUniforms.tDepthMap.value = depthTexture(heights, size);
    // the sharper patches stand in with the coarse map until their own arrive (unused till then)
    this.placeholder = oceanUniforms.tDepthMap.value;
    for (const [tex] of PATCHES) oceanUniforms[tex].value ??= this.placeholder;
  }
}

function depthTexture(heights, size) {
  const t = new THREE.DataTexture(heights, size, size, THREE.RGFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
}
