// Sky, sun, clouds and air. One set of uniforms is shared by every shader that needs the sky
// (the sky itself, the fog, the sea's reflections), so the horizon, the haze and the water always agree.
//
//   atmos             the shared uniforms
//   SKY_GLSL          skyColor(dir), cloud(dir), fogColor(dir), applyFog(...)
//   updateAtmosphere  hour + weather → uniforms, and the colour and strength of the sun or moon light
//   AtmospherePass    post-process: draws the sky where nothing was drawn, and fogs everything else
//   SkyEnvironment    a small scene of the sky, turned into an environment map for image-based light
//   lighting          how dramatic the light is (0 natural, 1 painterly): see "Painterly light" below
import * as THREE from 'three';
import { CAVE_GLSL, caveUniforms } from './caveDark.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { tendrils, TENDRIL_GLSL, TendrilLayer } from './fogTendrils.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const C3 = (r, g, b) => new THREE.Color(r, g, b);

export const atmos = {
  uSunDir: { value: V3(0, 1, 0) },
  uLightDir: { value: V3(0, 1, 0) },      // the sun, or the moon at night
  uSunColor: { value: C3(1, 1, 1) },       // light reaching the ground from the sun (or moon)
  uSunDisc: { value: C3(1, 1, 1) },
  uSunGlow: { value: C3(1, 1, 1) },
  uZenith: { value: C3(0.2, 0.4, 0.8) },
  uHorizon: { value: C3(0.6, 0.7, 0.9) },
  uHorizonSun: { value: C3(0.9, 0.7, 0.5) },
  uAmbient: { value: C3(0.3, 0.35, 0.4) },
  uGround: { value: C3(0.05, 0.05, 0.04) },
  uCloudCover: { value: 0.3 },
  uCloudLight: { value: C3(1, 1, 1) },
  uCloudShadow: { value: C3(0.5, 0.55, 0.6) },
  uWind: { value: new THREE.Vector2(0.012, 0.004) },
  uTime: { value: 0 },
  uNight: { value: 0 },
  uFogDensity: { value: 0.0008 },
  uFogFalloff: { value: 0.006 },
  uHaze: { value: 0.00012 },
  uFlash: { value: 0 },
  // painterly light
  uDrama: { value: 0 },
  uShadeTint: { value: C3(1, 1, 1) },      // what shade is tinted toward (the sky's complement to the sun)
  uCloudShade: { value: 0 },               // how dark cloud shadows on the land are
  uRays: { value: 0 },                     // light shafts toward the sun
  uSunScreen: { value: new THREE.Vector2(0.5, 0.5) },
  uMoonGlow: { value: C3(0, 0, 0) },       // the halo round the moon
  // the weather (weather.js): a picture of it round the camera, r rain or snow, g fog on the ground, b low
  // cloud, a high cloud; where it lies (x, z of its corner, 1 / its width); its mean, for past its edge
  tWx: { value: null },
  uWxRect: { value: new THREE.Vector4(-48000, -48000, 1 / 96000, 0) },
  uWxMean: { value: new THREE.Vector4(0, 0, 0.4, 0.2) },
  uWxCam: { value: V3() },                 // the camera (the passes that draw the sky have no camera of their own)
  uWxCarry: { value: new THREE.Vector2() },  // how far the air has carried the clouds' shapes (m, wrapped)
  uWxAir: { value: new THREE.Vector4(1, 0, 120, 1100) },   // veils (on/off), how much the veils are snow, fog's top (m), cloud base (m)
  uWxAir2: { value: new THREE.Vector4(0, 0, 0, 0) },       // sea spray blowing, cloud down on the hills, -, how showery
  uWindDir: { value: new THREE.Vector2(0.85, 0.53) },      // the way the wind blows (x, z)
};

// ------------------------------------------------------------------- layered haze
// Distance as the poster painters (and Firewatch) show it: near, middle and far ridges each take their
// own tone, from the cool of the upper sky to the glow of the horizon, so the land reads as stacked
// layers. The tones come from the sky itself, so they follow the hour and the weather
// (the painted look then turns them toward its inks: paint.js). Mist lies in the
// valleys: wherever the ground is lower than the land round about (the valley map).
export const haze = {
  uLayers: { value: 1 },                   // how strong the layers are (0: only the plain fog)
  uFarK: { value: 1 },                     // less by day, when the far colors are worth seeing
  uMist: { value: 0 },                     // how much mist lies in the valleys
  tValley: { value: null },                // the land's height, averaged over a few hundred meters
  uMapHalf: { value: 1 },
};

/** Make the valley map from the island's coarse heights (pairs: ground, river level; ±half m). */
export function setValleyMap(heights, size, half) {
  let a = new Float32Array(size * size), b = new Float32Array(size * size);
  for (let i = 0; i < a.length; i++) a[i] = Math.max(heights[i * 2], 0);
  const R = Math.max(1, Math.round((300 * size) / (2 * half)));
  const at = (v) => Math.min(Math.max(v, 0), size - 1);
  for (let pass = 0; pass < 4; pass++) {             // box blurs, along rows then columns, twice
    const dx = pass % 2 ? 0 : 1, dy = 1 - dx;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      let s = 0;
      for (let r = -R; r <= R; r++) s += a[at(y + dy * r) * size + at(x + dx * r)];
      b[y * size + x] = s / (2 * R + 1);
    }
    [a, b] = [b, a];
  }
  const half16 = new Uint16Array(a.length);          // half floats: every GPU can filter them
  for (let i = 0; i < a.length; i++) half16[i] = THREE.DataUtils.toHalfFloat(a[i]);
  const t = new THREE.DataTexture(half16, size, size, THREE.RedFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  haze.tValley.value = t;
  haze.uMapHalf.value = half;
}

// ------------------------------------------------------------------- painterly light
// Natural light is even: the sky fills the shade, and the sun is a neutral, high, strong white.
// Landscape painters stage it instead. What this borrows, and from whom:
//   - a low, raking sun all day, long shadows and modelled forms
//       (Edward Hopper's raking light; Bierstadt and Moran painted few noons)
//   - cloud shadows chasing over the land, so one ridge is lit and the next is dark
//       (the "spotlit" distance of Albert Bierstadt and Thomas Moran)
//   - warm light against cool, coloured shade: blue and violet, never grey
//       (Monet's and Sorolla's shadows; Maxfield Parrish's gold and cobalt)
//   - air that glows toward the sun, with shafts through gaps
//       (the Luminists: Frederic Church, Sanford Gifford; Bierstadt's rays)
//   - values grouped into big lights and big darks, a little more colour
//       (chiaroscuro; the Group of Seven's bold, simplified colour)
export const lighting = { drama: 1, layers: 1 };   // layers: the layered haze and valley mist


export const SKY_GLSL = /* glsl */ `
uniform vec3 uSunDir, uLightDir, uSunColor, uSunDisc, uSunGlow, uZenith, uHorizon, uHorizonSun, uAmbient, uGround;
uniform float uCloudCover, uTime, uNight, uFogDensity, uFogFalloff, uHaze, uFlash;
uniform vec3 uCloudLight, uCloudShadow;
uniform float uDrama, uCloudShade, uRays;
uniform vec3 uShadeTint, uMoonGlow;
uniform vec2 uSunScreen;
uniform vec2 uWind;
uniform sampler2D tWx; uniform vec4 uWxRect, uWxMean, uWxAir, uWxAir2; uniform vec3 uWxCam; uniform vec2 uWxCarry, uWindDir;

float aHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float aNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(aHash(i), aHash(i + vec2(1, 0)), u.x), mix(aHash(i + vec2(0, 1)), aHash(i + vec2(1, 1)), u.x), u.y);
}
float aFbm(vec2 p) {
  float s = 0.0, a = 0.5;
  mat2 r = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 6; i++) { s += a * aNoise(p); p = r * p; a *= 0.5; }
  return s;
}

/** The weather picture at a spot (scene x, z): past its edge, its mean, faded in before the edge. */
vec4 wxAt(vec2 q) {
  vec2 uv = (q - uWxRect.xy) * uWxRect.z;
  float e = max(abs(uv.x - 0.5), abs(uv.y - 0.5)) * 2.0;
  return mix(textureLod(tWx, clamp(uv, 0.004, 0.996), 0.0), uWxMean, smoothstep(0.82, 0.98, e));
}

/** The clear sky's colour (no clouds, no sun disc). */
vec3 skyGradient(vec3 d) {
  vec2 dh = normalize(d.xz + 1e-5), sh = normalize(uSunDir.xz + 1e-5);
  float sunSide = pow(clamp(dot(dh, sh) * 0.5 + 0.5, 0.0, 1.0), 2.5);
  vec3 hor = mix(uHorizon, uHorizonSun, sunSide);
  float y = max(d.y, 0.0);
  vec3 col = mix(uZenith, hor, pow(1.0 - y, 5.0));
  if (d.y < 0.0) col = hor * mix(1.0, 0.6, smoothstep(0.0, -0.4, d.y));
  float mu = max(dot(d, uSunDir), 0.0);
  col += uSunGlow * (0.18 * pow(mu, 5.0) + 0.55 * pow(mu, 40.0));
  if (uNight > 0.01) {                                             // the moon stands opposite the sun
    float mm = max(dot(d, -uSunDir), 0.0);
    col += uMoonGlow * (0.16 * pow(mm, 8.0) + 0.45 * pow(mm, 90.0) + 0.3 * pow(mm, 1400.0));
  }
  return col;
}

/** Clouds over the sky: rgb colour, a cover. Two layers, where the weather picture puts them: the low deck
    (drawn 1.6 km up, its shapes carried on the wind), and high cloud (7.5 km), drawn out in streaks along the
    flow. Seen far off, toward the horizon, the deck of a front coming in shows as a dark band. */
vec4 cloud(vec3 d) {
  if (d.y < 0.0) return vec4(0.0);
  float H = max(1600.0 - uWxCam.y, 200.0);
  float r = H / (d.y + 0.058 * H / 1600.0);                       // (flattened toward the horizon: it ends some 27 km off)
  vec2 q = uWxCam.xz + d.xz * r;
  vec4 w = wxAt(q);
  vec4 lo = vec4(0.0);
  float mu = max(dot(d, uSunDir), 0.0);
  if (w.b > 0.01) {
    vec2 p = (q - uWxCarry) / 1300.0;
    float n = aFbm(p);
    float edge = 1.0 - w.b, conv = uWxAir2.w;
    float a = smoothstep(edge - mix(0.12, 0.05, conv), edge + mix(0.22, 0.12, conv), n + 0.18 * w.b);
    float n2 = aFbm(p + uSunDir.xz * 0.12);
    float lit = clamp(0.55 + (n - n2) * (3.5 + 2.5 * conv), 0.0, 1.0);   // heaped shower clouds: brighter tops, darker bases
    lit *= 1.0 - 0.55 * smoothstep(0.65, 1.0, w.b) * (1.0 - conv);       // a thick deck: its underside, in its own shade
    vec3 c = mix(uCloudShadow, uCloudLight, lit);
    c *= (1.0 - 0.38 * smoothstep(0.05, 0.6, w.r)) * (1.0 - 0.25 * smoothstep(0.75, 1.0, w.b) * (1.0 - conv));   // dark under rain, and under a thick deck
    c += uSunGlow * pow(mu, 6.0) * (1.0 - a) * 1.5;              // bright edges toward the sun
    if (uNight > 0.01) c += uMoonGlow * pow(max(dot(d, -uSunDir), 0.0), 10.0) * (1.3 - a);   // and the moon
    c += vec3(0.6, 0.65, 0.8) * uFlash * 2.0;
    c = mix(c, skyGradient(normalize(vec3(d.x, 0.03, d.z))), 0.22 * smoothstep(12000.0, 27000.0, r));   // far off, into the haze
    lo = vec4(c, a);
  }
  float rh = (7500.0 - uWxCam.y) / (d.y + 0.1);
  vec2 qh = uWxCam.xz + d.xz * rh;
  float hc = wxAt(qh).a;
  vec4 hi = vec4(0.0);
  if (hc > 0.01) {
    vec2 ph = (qh - uWxCarry * 1.5) / 5000.0;
    ph = vec2(dot(ph, vec2(0.906, -0.423)), dot(ph, vec2(0.423, 0.906))) * vec2(0.3, 2.4);   // long streaks along the flow
    float nh = aFbm(ph) * 0.75 + aFbm(ph * 3.1 + 7.0) * 0.25;
    float ah = smoothstep(0.95 - 0.55 * hc, 1.25 - 0.55 * hc, nh) * (0.18 + 0.3 * hc);   // fibres, never a solid sheet
    ah = max(ah, 0.16 * smoothstep(0.55, 1.0, hc) * (0.7 + 0.3 * nh));                   // and the milky veil before a front
    vec3 ch = mix(skyGradient(d), uCloudLight, 0.6) * 1.05 + uSunGlow * (pow(mu, 10.0) * 0.5 + pow(mu, 60.0) * 1.2);
    if (uNight > 0.01) ch += uMoonGlow * pow(max(dot(d, -uSunDir), 0.0), 8.0) * 1.5;
    hi = vec4(ch, ah * smoothstep(0.0, 0.06, d.y));
  }
  float a = 1.0 - (1.0 - lo.a) * (1.0 - hi.a);
  vec3 c = (lo.rgb * lo.a + hi.rgb * hi.a * (1.0 - lo.a)) / max(a, 1e-4);
  return vec4(c, a * smoothstep(0.0, 0.012, d.y));
}

/** Stars of every brightness, most of them faint, crowding toward the Milky Way; and its glow. */
vec3 nightSky(vec3 d) {
  float off = dot(d, vec3(0.62, 0.36, 0.697));                    // how far off the Milky Way's plane
  float band = exp(-off * off * 13.0);
  vec3 c = vec3(0.0);
  if (band > 0.02) {
    vec2 q = vec2(dot(d, vec3(-0.747, 0.0, 0.665)), dot(d, vec3(0.239, -0.933, 0.269))) * 2.6;   // along the band
    float n = aFbm(q + vec2(off * 4.0, 1.7));
    float rift = smoothstep(0.42, 0.62, aNoise(q * 2.1 + off * 9.0 + 4.0) * 0.5 + n * 0.5) * exp(-off * off * 90.0);   // the dark lane down its middle
    c += mix(vec3(0.016, 0.022, 0.042), vec3(0.042, 0.035, 0.042), exp(-off * off * 50.0)) * band * smoothstep(0.25, 0.75, n) * 1.5 * (1.0 - 0.75 * rift);
  }
  // Cells on the faces of a cube, at most one star in each: they stay about the same size all over the
  // sky (on a flat grid they shrank below a pixel toward the horizon, which cut the stars into dashes).
  vec3 ad = abs(d);
  int ax = ad.y >= max(ad.x, ad.z) ? 1 : ad.x > ad.z ? 0 : 2;
  vec2 f = ax == 1 ? d.xz / ad.y : ax == 0 ? d.yz / ad.x : d.xy / ad.z;
  float face = float(ax) * 2.0 + step(0.0, d[ax]);
  vec2 cell = floor(f * 80.0);
  float s = aHash(cell + face * 211.0), few = 0.95 - 0.1 * band;
  float pixel = max(length(dFdx(d)), length(dFdy(d)));            // a pixel's width on the sky
  if (s > few) {
    vec2 at = vec2(aHash(cell + 7.13 + face), aHash(cell + 3.71 - face)) * 0.6 + 0.2, q = (cell + at) / 80.0;
    float sg = sign(d[ax]);
    vec3 to = normalize(ax == 1 ? vec3(q.x, sg, q.y) : ax == 0 ? vec3(sg, q) : vec3(q, sg));
    float px = length(d - to) / max(pixel, 1e-6);
    float u = (s - few) / (1.0 - few), mag = pow(u, 9.0);         // a few bright, a great many faint
    float size = 0.7 + 0.7 * mag;
    float tw = 0.8 + 0.2 * sin(uTime * (1.5 + 2.0 * at.x) + s * 400.0);
    vec3 hue = mix(vec3(1.0, 0.82, 0.62), vec3(0.72, 0.84, 1.0), smoothstep(0.25, 0.6, at.y));   // some warm, most blue-white
    c += hue * (0.05 + 0.16 * u + 1.6 * mag) * exp(-px * px / (size * size)) * tw;
  }
  return c;
}

vec3 skyColor(vec3 d, bool withSun) {
  vec3 col = skyGradient(d);
  // the stars and the Milky Way, where the night is clear
  if (withSun && uNight > 0.01 && d.y > 0.0) {                   // (not in reflections)
    col += nightSky(d) * uNight * (1.0 - uCloudCover * 0.6) * smoothstep(0.0, 0.25, d.y);
  }
  vec4 cl = cloud(d);
  if (withSun) {
    float mu = dot(d, uSunDir);
    col += uSunDisc * smoothstep(0.99985, 0.99993, mu) * (1.0 - cl.a);
    float mm = dot(d, -uSunDir);
    if (uNight > 0.01 && mm > 0.999) {                              // the moon, with its darker seas
      float seas = smoothstep(0.35, 0.7, aNoise((d.xz + d.y * 0.7) * 95.0 + 3.7));
      col += vec3(0.9, 0.92, 1.0) * (1.6 - 0.55 * seas) * smoothstep(0.99973, 0.99982, mm) * uNight * (1.0 - cl.a);
    }
  }
  col = mix(col, cl.rgb, cl.a);
  return col + vec3(0.5, 0.55, 0.7) * uFlash * 0.4;
}

/** What distance turns things toward, looking along d. */
vec3 fogColor(vec3 d) {
  vec3 dd = normalize(vec3(d.x, max(d.y, 0.0) * 0.5 + 0.02, d.z));
  float mu = max(dot(normalize(d), uSunDir), 0.0);
  vec3 glow = uSunGlow * (0.22 * pow(mu, 6.0) + 0.8 * pow(mu, 24.0)) * uDrama * (1.0 - 0.8 * uCloudCover);
  return skyGradient(dd) * mix(1.0, 0.85, uCloudCover) + glow + uAmbient * uFlash;
}

/** Shadow of the clouds on the ground at p (0 lit, 1 shaded): a layer of cloud 1.2 km up,
    drifting with the wind, the same cover as the sky's. */
float cloudShadow(vec3 p) {
  if (uCloudShade < 0.001) return 0.0;
  vec3 s = normalize(vec3(uLightDir.x, max(uLightDir.y, 0.12), uLightDir.z));
  vec2 at = p.xz + s.xz / s.y * max(1600.0 - p.y, 0.0);
  float cover = wxAt(at).b;                                       // the same deck the sky shows, the same shapes
  if (cover < 0.02) return 0.0;
  vec2 q = (at - uWxCarry) / 1300.0;
  float n = 0.0, a = 0.5;
  mat2 r = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 4; i++) { n += a * aNoise(q); q = r * q; a *= 0.5; }
  float edge = 1.0 - cover;
  return smoothstep(edge - 0.06, edge + 0.1, n + 0.15 * cover);
}

/** Painters' grade, in linear light: big lights and big darks, shade toward the cool tint,
    light toward the sun's warmth, a little more colour. */
vec3 paintGrade(vec3 col, float tintK) {
  if (uDrama < 0.001) return col;
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  float lc = 0.18 * pow(max(l, 1e-5) / 0.18, 1.0 + (l < 0.18 ? 0.04 : 0.2) * uDrama);   // contrast above mid grey; the shade kept luminous
  vec3 c = col * (lc / max(l, 1e-5));
  float lit = smoothstep(0.03, 0.5, lc);
  vec3 warm = normalize(uSunColor + 1e-4) * 1.732;
  vec3 tint = mix(uShadeTint, mix(vec3(1.0), warm, 0.18), lit);
  c *= mix(vec3(1.0), tint, uDrama * tintK);
  float lc2 = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return max(mix(vec3(lc2), c, 1.0 + 0.22 * uDrama), 0.0);
}

/** How much of the way up to y lies in the fog under its top (m, counted down from where it ends): its density falls
    from full 25 m under the top to none 45 m over it. */
float underTop(float y, float top) {
  float a = top - 25.0, b = top + 45.0;
  return y >= b ? 0.0 : y > a ? (b - y) * (b - y) / 140.0 : 35.0 + a - y;
}

/** The weather's air along a ray of length tEnd from ro, over col: veils of rain and snow under the cloud, fog
    lying on the ground (under its top, uWxAir.z), cloud down on the hills (above uWxAir.w), sea spray blowing in
    a windstorm. Marched in 20 steps growing with distance, through the weather picture. j: a jitter, 0..1.
    lift: how far the fog's top stands above or below its usual height on this ray (m), and how far the eye is above it
    all (0..1: from there the fog is worked out, not marched, as the steps are longer than it is deep); clear: how far round the eye
    the even fog is thinner, for what moves in it to show (m, 0: not), and how thick it still is there (0..1). */
vec3 weatherAir(vec3 col, vec3 ro, vec3 rd, float tEnd, float j, vec2 lift, vec2 clear) {
  tEnd = min(tEnd, 30000.0);
  float ratio = pow(max(tEnd, 12.0) / 6.0, 1.0 / 19.0);
  float r0 = 0.0, r1 = 6.0, T = 1.0, accR = 0.0, accW = 0.0;
  float snowK = 1.0 + 2.0 * uWxAir.y;
  for (int i = 0; i < 20; i++) {
    float m = mix(r0, r1, 0.2 + 0.6 * j);
    vec3 q = ro + rd * m;
    vec4 w = wxAt(q.xz);
    float veil = 0.0012 * w.r * sqrt(w.r) * snowK * (1.0 - smoothstep(1000.0, 1400.0, q.y));
    if (veil > 0.0) {                                               // in shafts and curtains, carried with the cloud
      vec2 sq = (q.xz - uWxCarry) / vec2(900.0, 900.0) + q.y * vec2(0.0006, 0.0004) * vec2(uWindDir.x, uWindDir.y) * 3.0;
      veil *= 0.25 + 1.5 * smoothstep(0.25, 0.8, aNoise(sq) * 0.65 + aNoise(sq * 3.7 + 5.0) * 0.35);
    }
    float bank = 0.026 * w.g * w.g * (1.0 - smoothstep(uWxAir.z + lift.x - 25.0, uWxAir.z + lift.x + 45.0, q.y)) * (1.0 - lift.y);
    if (clear.x > 0.0) bank *= mix(clear.y, 1.0, smoothstep(0.15, 1.0, m / clear.x));
    float hill = 0.012 * uWxAir2.y * smoothstep(0.7, 0.97, w.b) * smoothstep(uWxAir.w - 60.0, uWxAir.w + 50.0, q.y) * (1.0 - smoothstep(1250.0, 1450.0, q.y));
    float spray = 0.0028 * uWxAir2.x * exp(-max(q.y, 0.0) / 9.0);
    float dens = veil + bank + hill + spray;
    if (dens > 1e-7) {
      float o = T * (1.0 - exp(-dens * (r1 - r0)));
      accR += o * veil / dens; accW += o * (bank + hill + spray) / dens;
      T -= o;
    }
    if (T < 0.004 || r1 >= tEnd) break;
    r0 = r1; r1 = min(r1 * ratio, tEnd);
  }
  if (lift.y > 0.0 && rd.y < -1e-4) {
    float top = uWxAir.z + lift.x, into = max((ro.y - top) / -rd.y, 0.0);
    float g = wxAt((ro + rd * min(into + 60.0, tEnd)).xz).g;
    float o = T * (1.0 - exp(-0.026 * g * g * lift.y * (underTop(ro.y + rd.y * tEnd, top) - underTop(ro.y, top)) / -rd.y));
    accW += o; T -= o;
  }
  vec3 fc = fogColor(rd);
  vec3 veilC = fc * mix(0.6, 1.0, uWxAir.y);                       // rain dark grey, snow paler
  vec3 whiteC = fc * 1.04 + uSunColor * 0.035 * (1.0 - uCloudCover * 0.7);   // fog, lit
  whiteC *= mix(vec3(1.0), mix(vec3(0.84, 0.88, 0.94), vec3(1.04), smoothstep(-30.0, 45.0, lift.x)), smoothstep(uWxAir.z + 20.0, uWxAir.z + 120.0, ro.y));   // from above: its fingers lit, the hollows between in shade
  return col * T + veilC * accR + whiteC * accW + vec3(0.7, 0.75, 0.9) * uFlash * (accR + accW) * 0.6;
}

/** Height fog and distance haze along a ray of length t from ro. */
vec3 applyFog(vec3 col, vec3 ro, vec3 rd, float t) {
  float b = uFogFalloff;
  float k = b * rd.y * t;
  float lay = uFogDensity * exp(-b * max(ro.y, -10.0)) * t * (abs(k) > 1e-4 ? (1.0 - exp(-k)) / k : 1.0);
  float amount = 1.0 - exp(-(lay + uHaze * t));
  return mix(col, fogColor(rd), amount);
}
`;

// ------------------------------------------------------------------- the day

const tmp = { c: new THREE.Color(), d: new THREE.Color() };
const smooth = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
const mixC = (out, a, b, t) => out.setRGB(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t);

// The island's one day, every day: 28 March, at 57° north (the outer coast of Southeast Alaska). The sun's
// path is the real one for that date: up at 5:43, down at 18:17 (by its middle, the hour being local solar
// time), 35.7° high at noon, due south; at midnight 30° below the northern horizon. No seasons.
const LAT = (57 * Math.PI) / 180, DECL = (2.69 * Math.PI) / 180;
const SL = Math.sin(LAT), CL = Math.cos(LAT), SD = Math.sin(DECL), CD = Math.cos(DECL);

/** Where the sun stands at a given hour (0..24): east is +x, up +y, south +z. */
export function sunDirection(hour, out = new THREE.Vector3()) {
  const H = ((hour - 12) / 12) * Math.PI;             // the hour angle: 0 at noon
  const up = SL * SD + CL * CD * Math.cos(H), north = CL * SD - SL * CD * Math.cos(H);
  return out.set(-CD * Math.sin(H), up, -north);       // already of length 1
}

/** Full night: the sun this far below the horizon (as the sine of its height), with the stars out. */
export const FULL_NIGHT = -0.22;

/** When full night falls and how long it lasts, in hours: { start, length } (from 19:53, for 8.2 h). */
export function nightHours() {
  const H = Math.acos((FULL_NIGHT - SL * SD) / (CL * CD));   // the hour angle at which the sun gets that low
  return { start: 12 + (H * 12) / Math.PI, length: 24 - (H * 24) / Math.PI };
}

/**
 * Sets every atmosphere uniform for an hour and a weather, and returns the light:
 * { dir, color, intensity, ambient, envIntensity }.
 */
export function updateAtmosphere(hour, w) {
  const sun = sunDirection(hour, atmos.uSunDir.value);
  const e = sun.y;                                     // how high it stands: the sine of its height
  const day = smooth(-0.1, 0.22, e);
  const dusk = smooth(FULL_NIGHT, 0.0, e) * (1 - smooth(0.05, 0.38, e));
  const night = 1 - smooth(FULL_NIGHT, -0.02, e);
  const cover = w.cloud, grey = Math.pow(cover, 1.4);
  const D = lighting.drama;
  atmos.uDrama.value = D;

  // sunlight through the air: redder the lower the sun (a rough airmass)
  const air = 1 / Math.max(e + 0.035, 0.02);
  const tr = [Math.exp(-0.06 * air), Math.exp(-0.14 * air), Math.exp(-0.32 * air)];
  const greySun = w.sunCloud >= 0 ? Math.pow(w.sunCloud, 1.4) : grey;   // the cloud between here and the sun
  const sunK = day * (1 - 0.92 * greySun) * w.sunK;
  atmos.uSunDisc.value.setRGB(tr[0] * 60 * day, tr[1] * 60 * day, tr[2] * 60 * day).multiplyScalar(1 - greySun);
  atmos.uSunGlow.value.setRGB(tr[0] * 1.3 + 0.35 * dusk, tr[1] * 1.1, tr[2] * 0.9).multiplyScalar((day * 0.9 + dusk * 0.6) * (1 - 0.85 * grey));

  mixC(atmos.uZenith.value, [0.006, 0.012, 0.034], [0.07 - 0.03 * D, 0.19 - 0.05 * D, 0.58 + 0.04 * D], day);
  atmos.uZenith.value.lerp(tmp.c.setRGB(0.09, 0.08, 0.2), dusk * 0.5);
  mixC(atmos.uHorizon.value, [0.02, 0.032, 0.062], [0.46, 0.62, 0.84], day);
  atmos.uHorizon.value.lerp(tmp.c.setRGB(0.42, 0.3, 0.36), dusk * 0.55);
  mixC(atmos.uHorizonSun.value, [0.02, 0.032, 0.062], [0.75, 0.74, 0.76], day);
  atmos.uHorizonSun.value.lerp(tmp.c.setRGB(1.25, 0.52, 0.2), dusk);

  // overcast: everything toward a grey of the same brightness
  const lum = 0.035 + 0.62 * day;
  const g = tmp.d.setRGB(lum * 0.82, lum * 0.86, lum * 0.92).multiplyScalar(w.dark);
  atmos.uZenith.value.lerp(g, grey * 0.9);
  atmos.uHorizon.value.lerp(g, grey * 0.85);
  atmos.uHorizonSun.value.lerp(g, grey * 0.8);

  // the light on the ground: the sun by day, the moon by night (never both: one shadow)
  const moonK = night * 0.45 * (1 - 0.75 * grey);   // a bright, game-friendly moon
  const useMoon = e < -0.04;
  const light = atmos.uLightDir.value.copy(sun);
  let color;
  if (useMoon) {
    light.negate();
    if (light.y < 0.15) light.y = 0.15;
    light.normalize();
    color = new THREE.Color(0.55, 0.65, 0.95).multiplyScalar(moonK);
  } else {
    // painterly: warmer and stronger (a Parrish gold), as the low sun has a longer way through the air
    const k = 1 + 0.9 * D;
    color = new THREE.Color(Math.pow(tr[0], k), Math.pow(tr[1], k), Math.pow(tr[2], k));
    color.multiplyScalar(4.2 * sunK * (1 + 0.35 * D) * (0.2126 * tr[0] + 0.7152 * tr[1] + 0.0722 * tr[2]) /
      Math.max(0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b, 1e-4));
  }
  atmos.uSunColor.value.copy(color);

  // light from the whole sky (for things that don't read the environment map)
  atmos.uAmbient.value.copy(atmos.uZenith.value).lerp(atmos.uHorizon.value, 0.5).multiplyScalar(1.2);
  mixC(atmos.uGround.value, [0.01, 0.012, 0.01], [0.09, 0.085, 0.06], day).multiplyScalar(1 - 0.5 * grey);

  // clouds
  atmos.uCloudCover.value = cover;
  atmos.uCloudLight.value.copy(atmos.uHorizon.value).multiplyScalar(1.1).add(tmp.c.setRGB(tr[0], tr[1], tr[2]).multiplyScalar(0.9 * day * (1 - grey) + 0.25 * dusk));
  atmos.uCloudShadow.value.copy(atmos.uZenith.value).lerp(atmos.uHorizon.value, 0.6).multiplyScalar(0.62 * w.dark);
  atmos.uNight.value = night;
  atmos.uMoonGlow.value.setRGB(0.1, 0.13, 0.2).multiplyScalar(night * (1 - 0.8 * grey));

  // painterly: shade toward the sky's cool colour (violet at dusk, deep blue at night), cloud shadows, shafts
  if (useMoon) atmos.uShadeTint.value.setRGB(0.78, 0.86, 1.18);
  else atmos.uShadeTint.value.setRGB(0.88 + 0.04 * dusk, 0.92 - 0.04 * dusk, 1.1);
  atmos.uCloudShade.value = D * 0.72 * day * (1 - grey) * (1 - greySun) * w.sunK;
  atmos.uRays.value = D * (0.35 + 0.65 * dusk) * day * (1 - 0.9 * grey);

  // air
  atmos.uFogDensity.value = w.fog;
  atmos.uFogFalloff.value = w.fogFalloff;
  atmos.uHaze.value = w.haze;
  // mist gathers in the valleys at dawn, less at dusk and through the night; wind clears it
  const dawn = dusk * (hour < 12 ? 1 : 0.6);
  haze.uFarK.value = 1 - 0.42 * day * (1 - dusk) * (1 - grey);
  haze.uMist.value = Math.max(0.75 * dawn, 0.4 * night, 0.16) / Math.max(w.wind, 0.8);

  // painterly: the sky fills the shade less (darker, cooler shadows), except under a grey sky
  // Between sun and moon only the sky lights the land; a camera (or an eye) opens up for it. `skylight`
  // is that extra light: on the land only, not in the water's reflections, which must match the sky.
  const twilight = dusk * (1 - day);
  return { dir: light, color, intensity: 1, envIntensity: (1.35 + 0.4 * grey) * (1 - 0.28 * D * (1 - grey)),
    night, day, twilight, skylight: Math.PI * (1.9 * twilight + 0.9 * night) };
}

// ------------------------------------------------------------------- sky and fog, after the scene

export class AtmospherePass extends Pass {
  /** source: the ScenePass, whose picture and depth this reads. ground: the ground's height round the camera (ocean.js). */
  constructor(camera, source, ground) {
    super();
    this.camera = camera; this.source = source;
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        ...atmos, ...haze, ...tendrils, ...ground.uniforms, ...caveUniforms,
        tColor: { value: null }, tDepth: { value: null },
        uInvProj: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() },
        uCamPos: { value: new THREE.Vector3() }, uLogFar: { value: 1 },
        uRaysView: { value: 0 },                 // the sun ahead of the camera, not behind
        tTendrils: { value: null },
      },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `
        ${SKY_GLSL}
        uniform sampler2D tColor; uniform highp sampler2D tDepth;
        uniform mat4 uInvProj, uCamWorld; uniform vec3 uCamPos; uniform float uLogFar, uRaysView;
        uniform float uLayers, uFarK, uMist; uniform sampler2D tValley;
        ${ground.glsl}
        ${CAVE_GLSL}
        float viewZ(vec2 uv) { float d = texture2D(tDepth, uv).x; return d < 1.0 ? exp2(d * uLogFar) - 1.0 : 1e5; }
        ${TENDRIL_GLSL}
        float valleyAt(vec2 p) { return texture2D(tValley, p / (2.0 * uMapHalf) + 0.5).r; }
        /** How far the top of a fog bank stands above or below its usual height, on the way to something t m off: it
            ends in fingers, which reach furthest up the hollows of the land. Seen from above only: level with the top, a
            ray runs along it, and one height for all of the ray would show as stripes. y: how far above it the eye is. */
        vec2 fogLift(vec3 ro, vec3 rd, float t) {
          float over = ro.y - uWxAir.z, seen = smoothstep(60.0, 220.0, over);
          if (seen == 0.0 || (uWxMean.g < 0.002 && uTendrils < 0.002)) return vec2(0.0);
          float cross = abs(rd.y) > 1e-4 ? -over / rd.y : 1e6;   // where the ray comes to the top
          if (cross < 0.0) cross = 1e6;
          float far = min(cross, t);
          float k = seen * (1.0 - smoothstep(5000.0, 11000.0, far));
          if (k == 0.0) return vec2(0.0, seen);
          vec3 p = ro + rd * far;
          float hollow = clamp(valleyAt(p.xz) - max(groundAt(p.xz).x, 0.0), -30.0, 60.0);
          return vec2(((fogFingers(p.xz) * 1.4 - 0.4) * 75.0 + hollow * 0.7) * k, seen);
        }
        /** Layered haze and valley mist over col, seen at p, t meters off along rd. */
        vec3 layeredHaze(vec3 col, vec3 p, vec3 rd, float t) {
          vec3 glow = fogColor(rd);                                    // the horizon's own color, that way
          vec3 cool = mix(uZenith, uHorizon, 0.45);
          float x = clamp(log2(max(t, 1.0) / 150.0) / 5.74, 0.0, 1.0);   // 150 m clear … 8 km the horizon
          // nearer layers take the sky's cool, the far ones its glow
          vec3 tone = mix(cool, glow, smoothstep(0.35, 1.0, x));
          float k = x < 0.4 ? 0.14 * x / 0.4 : x < 0.75 ? mix(0.14, 0.42, (x - 0.4) / 0.35) : mix(0.42, 0.8, (x - 0.75) / 0.25);
          col = mix(col, tone, min(k * uFarK * uLayers, 0.95));
          if (uMist * uLayers > 0.01 && t > 100.0) {
            float below = valleyAt(p.xz) - p.y;                            // how deep in a valley
            float m = smoothstep(8.0, 95.0, below + (fogFingers(p.xz) - 0.25) * 85.0 * smoothstep(-5.0, 45.0, below))   // it ends in fingers, up the slopes
              * smoothstep(100.0, 900.0, t);
            col = mix(col, mix(cool, glow, 0.7) * 1.08, m * min(uMist * uLayers, 0.85));
          }
          return col;
        }
        varying vec2 vUv;
        float viewDist(float d, vec3 vdir) { return (exp2(d * uLogFar) - 1.0) / max(-vdir.z, 1e-4); }   // log depth → distance
        void main() {
          vec2 px = 1.0 / vec2(textureSize(tColor, 0));
          float d = texture2D(tDepth, vUv).x;
          vec4 vp = uInvProj * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
          vec3 vdir = normalize(vp.xyz / vp.w);
          vec3 rd = normalize((uCamWorld * vec4(vdir, 0.0)).xyz);
          vec3 col;
          float wj = aHash(gl_FragCoord.xy * 0.73 + fract(uTime * 3.17) * 37.0);   // the weather march's jitter (TAA smooths it)
          vec2 clearing = vec2(75.0 * uTendrils, mix(0.5, 0.3, uGrasp));                       // m: how far round the eye the even fog makes way for the sheets and tendrils
          if (d < 1.0) {
            float t = viewDist(d, vdir);
            vec3 c = texture2D(tColor, vUv).rgb;
            float cs = cloudShadow(uCamPos + rd * t) * uCloudShade;
            c *= mix(vec3(1.0), uShadeTint * 0.42, cs);
            col = layeredHaze(applyFog(c, uCamPos, rd, t), uCamPos + rd * t, rd, t);
            col = weatherAir(col, uCamPos, rd, t, wj, fogLift(uCamPos, rd, t), clearing);
            col = layTendrils(col, vUv, px, exp2(d * uLogFar) - 1.0);
            float muS = max(dot(rd, uSunDir), 0.0);
            col += uSunGlow * uDrama * (1.0 - uCloudCover * 0.7) * (0.02 + 0.12 * pow(muS, 3.0)) * (1.0 - exp(-t / 60.0)) * exp(-t / 600.0);   // near air only: far off, the fog glows instead
            if (uCave.w > 0.5) col = mix(texture2D(tColor, vUv).rgb, col, caveDay(uCamPos + rd * t));      // no haze in the air of a cave
          } else {
            col = skyColor(rd, true);
            float t = rd.y > 0.002 ? (1450.0 - uCamPos.y) / rd.y : 30000.0;
            col = weatherAir(col, uCamPos, rd, t, wj, fogLift(uCamPos, rd, t), clearing);
            col = layTendrils(col, vUv, px, 1e5);
            // A gap in the leaves a pixel or so wide: the depth comes from one sample of the pixel,
            // so as the branches sway these pixels flip between leaf and full sky, and bright sky
            // (or the sun) behind them flares in the glow (bloom) like fireflies. Where most of the
            // pixels round about are scenery, keep the sky below where the glow starts, and lean
            // toward the leaves round it, which most likely cover part of this pixel too.
            vec2 o[4] = vec2[](vec2(px.x * 1.5, 0.0), vec2(-px.x * 1.5, 0.0), vec2(0.0, px.y * 1.5), vec2(0.0, -px.y * 1.5));
            float around = 0.0, dn = 1.0;
            vec3 nb = vec3(0.0);
            for (int i = 0; i < 4; i++) {
              float di = texture2D(tDepth, vUv + o[i]).x;
              if (di < 1.0) { around += 0.25; nb += texture2D(tColor, vUv + o[i]).rgb; dn = min(dn, di); }
            }
            if (around > 0.0) {
              col = mix(col, min(col, vec3(1.2)), smoothstep(0.1, 0.5, around));
              nb = applyFog(nb / (around * 4.0), uCamPos, rd, viewDist(dn, vdir));
              // walled in by leaves (3 or 4 sides): it's leaf, whatever the one depth sample says.
              // In a dark wood even a fraction of sky left in shows as a white spark.
              col = mix(col, nb, smoothstep(0.2, 0.8, around));
            }
          }
          // light shafts: march toward the sun on screen, counting how much open sky lies between
          if (uRays * uRaysView > 0.001) {
            vec2 toSun = uSunScreen - vUv;
            float j = aHash(gl_FragCoord.xy + fract(uTime * 7.31) * 61.0);
            float open = 0.0;
            for (int i = 0; i < 20; i++) {
              vec2 uv = vUv + toSun * ((float(i) + j) / 20.0);
              if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) continue;
              open += step(1.0, texture2D(tDepth, uv).x) * (1.0 - float(i) / 24.0);
            }
            float mu = max(dot(rd, uSunDir), 0.0);
            vec2 asp = vec2(float(textureSize(tColor, 0).x) / float(textureSize(tColor, 0).y), 1.0);
            float fall = exp(-length(toSun * asp) * 2.2);
            col += uSunGlow * open / 20.0 * fall * uRays * uRaysView * uEyeDay * (0.6 + 1.4 * pow(mu, 6.0));
          }
          col = paintGrade(col, d < 1.0 ? 1.0 : 0.25);
          gl_FragColor = vec4(col, 1.0);
        }`,
      depthTest: false, depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.material);
    this.tendrils = new TendrilLayer(this.material.uniforms, SKY_GLSL + ground.glsl);
    this.material.uniforms.tTendrils.value = this.tendrils.target.texture;
  }

  setSize(w, h) { this.tendrils.setSize(w, h); }

  render(renderer, writeBuffer, readBuffer) {
    const u = this.material.uniforms, cam = this.camera;
    u.tColor.value = this.source.color;
    u.tDepth.value = this.source.depth;
    u.uInvProj.value.copy(cam.projectionMatrixInverse);
    u.uCamWorld.value.copy(cam.matrixWorld);
    u.uCamPos.value.setFromMatrixPosition(cam.matrixWorld);
    u.uLogFar.value = Math.log2(cam.far + 1);
    u.uLayers.value = lighting.layers;
    // the sun on screen (shafts fade as it leaves the view or goes behind)
    const s = this._sun || (this._sun = new THREE.Vector3());
    s.copy(atmos.uSunDir.value).multiplyScalar(1000).add(u.uCamPos.value).project(cam);
    const facing = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion).dot(atmos.uSunDir.value);
    u.uSunScreen.value.set(s.x * 0.5 + 0.5, s.y * 0.5 + 0.5);
    u.uRaysView.value = Math.min(Math.max((facing - 0.05) / 0.35, 0), 1);
    this.tendrils.render(renderer);
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }

  dispose() { this.tendrils.dispose(); this.material.dispose(); this.quad.dispose(); }
}

// ------------------------------------------------------------------- the sky as light

export class SkyEnvironment {
  constructor(renderer) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.scene = new THREE.Scene();
    // Not a color or a texture, and not null: with either a color or null, PMREMGenerator (r170) first fills the view
    // with a material it makes and throws away on each call, so a shader was built and deleted at every update (~6 ms).
    // The sky's sphere covers the whole view, so there is nothing to fill.
    this.scene.background = {};
    const mat = new THREE.ShaderMaterial({
      uniforms: atmos,
      side: THREE.BackSide, depthWrite: false,
      vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        ${SKY_GLSL}
        varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          vec3 col = skyColor(d, false);
          // below the horizon: the ground's light, brighter toward the horizon
          if (d.y < 0.0) col = mix(col, uGround * (0.6 + 0.4 * (uSunColor.r + uAmbient.r)), smoothstep(0.0, -0.15, d.y));
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), mat));
    this.target = null;
  }

  /** Re-render the environment map (a few milliseconds): after the hour or the weather changes. */
  update() {
    const old = this.target;
    this.target = this.pmrem.fromScene(this.scene, 0, 0.1, 100, { size: 128 });
    if (old) old.dispose();
    return this.target.texture;
  }
}
