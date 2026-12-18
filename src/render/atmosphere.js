// Sky, sun, clouds and air. One set of uniforms is shared by every shader that needs the sky
// (the sky itself, the fog, the sea's reflections), so the horizon, the haze and the water always agree.
//
//   atmos             the shared uniforms
//   SKY_GLSL          skyColor(dir), cloud(dir), fogColor(dir), applyFog(...)
//   updateAtmosphere  hour + weather → uniforms, and the colour and strength of the sun or moon light
//   AtmospherePass    post-process: draws the sky where nothing was drawn, and fogs everything else
//   SkyEnvironment    a small scene of the sky, turned into an environment map for image-based light
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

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
};

export const SKY_GLSL = /* glsl */ `
uniform vec3 uSunDir, uLightDir, uSunColor, uSunDisc, uSunGlow, uZenith, uHorizon, uHorizonSun, uAmbient, uGround;
uniform float uCloudCover, uTime, uNight, uFogDensity, uFogFalloff, uHaze, uFlash;
uniform vec3 uCloudLight, uCloudShadow;
uniform vec2 uWind;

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
  return col;
}

/** Clouds over the sky: rgb colour, a cover. */
vec4 cloud(vec3 d) {
  if (d.y < 0.005 || uCloudCover < 0.01) return vec4(0.0);
  vec2 p = d.xz / (d.y + 0.06) * 0.9 + uWind * uTime;
  float n = aFbm(p);
  float edge = 1.0 - uCloudCover;
  float a = smoothstep(edge - 0.12, edge + 0.22, n + 0.18 * uCloudCover);
  float n2 = aFbm(p + uSunDir.xz * 0.12);
  float lit = clamp(0.55 + (n - n2) * 3.5, 0.0, 1.0);
  float mu = max(dot(d, uSunDir), 0.0);
  vec3 c = mix(uCloudShadow, uCloudLight, lit);
  c += uSunGlow * pow(mu, 6.0) * (1.0 - a) * 1.5;              // bright edges toward the sun
  c += vec3(0.6, 0.65, 0.8) * uFlash * 2.0;
  a *= smoothstep(0.005, 0.14, d.y);
  return vec4(c, a);
}

vec3 skyColor(vec3 d, bool withSun) {
  vec3 col = skyGradient(d);
  // stars, faint, where the night is clear
  if (withSun && uNight > 0.01 && d.y > 0.0) {                   // (not in reflections)
    vec2 g = d.xz / (d.y + 0.25) * 110.0;                       // small cells; one star at most in each, as a point
    vec2 cell = floor(g);
    float s = aHash(cell);
    vec2 at = vec2(aHash(cell + 7.13), aHash(cell + 3.71)) * 0.7 + 0.15;
    float r = length((fract(g) - at) / max(fwidth(g), vec2(1e-4)));   // in pixels
    float tw = 0.65 + 0.35 * sin(uTime * 2.3 + s * 40.0);
    float star = pow(max(s - 0.984, 0.0) / 0.016, 1.5) * (1.0 - smoothstep(0.3, 1.1, r));   // max(): pow of a negative is NaN
    col += vec3(0.9, 0.95, 1.0) * star * 1.4 * tw * uNight * (1.0 - uCloudCover) * smoothstep(0.0, 0.2, d.y);
  }
  vec4 cl = cloud(d);
  if (withSun) {
    float mu = dot(d, uSunDir);
    col += uSunDisc * smoothstep(0.99985, 0.99993, mu) * (1.0 - cl.a);
    float mm = dot(d, -uSunDir);                                   // the moon stands opposite
    col += vec3(0.9, 0.92, 1.0) * 1.6 * smoothstep(0.99975, 0.99985, mm) * uNight * (1.0 - cl.a);
  }
  col = mix(col, cl.rgb, cl.a);
  return col + vec3(0.5, 0.55, 0.7) * uFlash * 0.4;
}

/** What distance turns things toward, looking along d. */
vec3 fogColor(vec3 d) {
  vec3 dd = normalize(vec3(d.x, max(d.y, 0.0) * 0.5 + 0.02, d.z));
  return skyGradient(dd) * mix(1.0, 0.85, uCloudCover) + uAmbient * uFlash;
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

/** Where the sun stands at a given hour (0..24). Rises in the east (+x), sets in the west. */
export function sunDirection(hour, out = new THREE.Vector3()) {
  const a = ((hour - 6) / 12) * Math.PI;              // 0 at sunrise, π at sunset
  const tilt = 0.95;                                  // how high it climbs (about 55°)
  return out.set(Math.cos(a), Math.sin(a) * tilt, 0.55).normalize();
}

/**
 * Sets every atmosphere uniform for an hour and a weather, and returns the light:
 * { dir, color, intensity, ambient, envIntensity }.
 */
export function updateAtmosphere(hour, w) {
  const sun = sunDirection(hour, atmos.uSunDir.value);
  const e = sun.y;
  const day = smooth(-0.1, 0.22, e);
  const dusk = smooth(-0.22, 0.0, e) * (1 - smooth(0.05, 0.38, e));
  const night = 1 - smooth(-0.22, -0.02, e);
  const cover = w.cloud, grey = Math.pow(cover, 1.4);

  // sunlight through the air: redder the lower the sun (a rough airmass)
  const air = 1 / Math.max(e + 0.035, 0.02);
  const tr = [Math.exp(-0.06 * air), Math.exp(-0.14 * air), Math.exp(-0.32 * air)];
  const sunK = day * (1 - 0.9 * grey) * w.sunK;
  atmos.uSunDisc.value.setRGB(tr[0] * 60 * day, tr[1] * 60 * day, tr[2] * 60 * day).multiplyScalar(1 - grey);
  atmos.uSunGlow.value.setRGB(tr[0] * 1.3 + 0.35 * dusk, tr[1] * 1.1, tr[2] * 0.9).multiplyScalar((day * 0.9 + dusk * 0.6) * (1 - 0.85 * grey));

  mixC(atmos.uZenith.value, [0.012, 0.022, 0.05], [0.07, 0.19, 0.58], day);
  atmos.uZenith.value.lerp(tmp.c.setRGB(0.09, 0.08, 0.2), dusk * 0.5);
  mixC(atmos.uHorizon.value, [0.03, 0.045, 0.08], [0.46, 0.62, 0.84], day);
  atmos.uHorizon.value.lerp(tmp.c.setRGB(0.42, 0.3, 0.36), dusk * 0.55);
  mixC(atmos.uHorizonSun.value, [0.03, 0.045, 0.08], [0.75, 0.74, 0.76], day);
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
    color = new THREE.Color(tr[0], tr[1], tr[2]).multiplyScalar(4.2 * sunK);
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

  // air
  atmos.uFogDensity.value = w.fog;
  atmos.uFogFalloff.value = w.fogFalloff;
  atmos.uHaze.value = w.haze;

  return { dir: light, color, intensity: 1, envIntensity: 1.35 + 0.4 * grey, night, day };
}

// ------------------------------------------------------------------- sky and fog, after the scene

export class AtmospherePass extends Pass {
  /** source: the ScenePass, whose picture and depth this reads. */
  constructor(camera, source) {
    super();
    this.camera = camera; this.source = source;
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        ...atmos,
        tColor: { value: null }, tDepth: { value: null },
        uInvProj: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() },
        uCamPos: { value: new THREE.Vector3() }, uLogFar: { value: 1 },
      },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `
        ${SKY_GLSL}
        uniform sampler2D tColor; uniform highp sampler2D tDepth;
        uniform mat4 uInvProj, uCamWorld; uniform vec3 uCamPos; uniform float uLogFar;
        varying vec2 vUv;
        float viewDist(float d, vec3 vdir) { return (exp2(d * uLogFar) - 1.0) / max(-vdir.z, 1e-4); }   // log depth → distance
        void main() {
          vec2 px = 1.0 / vec2(textureSize(tColor, 0));
          float d = texture2D(tDepth, vUv).x;
          vec4 vp = uInvProj * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
          vec3 vdir = normalize(vp.xyz / vp.w);
          vec3 rd = normalize((uCamWorld * vec4(vdir, 0.0)).xyz);
          vec3 col;
          if (d < 1.0) col = applyFog(texture2D(tColor, vUv).rgb, uCamPos, rd, viewDist(d, vdir));
          else {
            col = skyColor(rd, true);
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
          gl_FragColor = vec4(col, 1.0);
        }`,
      depthTest: false, depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.material);
  }

  render(renderer, writeBuffer, readBuffer) {
    const u = this.material.uniforms, cam = this.camera;
    u.tColor.value = this.source.color;
    u.tDepth.value = this.source.depth;
    u.uInvProj.value.copy(cam.projectionMatrixInverse);
    u.uCamWorld.value.copy(cam.matrixWorld);
    u.uCamPos.value.setFromMatrixPosition(cam.matrixWorld);
    u.uLogFar.value = Math.log2(cam.far + 1);
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }

  dispose() { this.material.dispose(); this.quad.dispose(); }
}

// ------------------------------------------------------------------- the sky as light

export class SkyEnvironment {
  constructor(renderer) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.scene = new THREE.Scene();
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
