// Weather presets, eased from one to the next, and the rain or snow round the camera.
import * as THREE from 'three';
import { atmos } from './atmosphere.js';
import { MOTION_OUT, MOTION_NONE } from './motion.js';
import { SHELTER, SHELTER_PARS, shelter } from './tentView.js';

export const PRESETS = {
  'Clear':          { cloud: 0.1,  sunK: 1.0, dark: 1.0,  fog: 0.0001,  fogFalloff: 0.012, haze: 0.000022, wet: 0, wave: 0.8, chop: 0.1, wind: 0.6, rain: 0, snow: 0, snowCover: 0, storm: 0 },
  'Partly cloudy':  { cloud: 0.42, sunK: 1.0, dark: 1.0,  fog: 0.00014, fogFalloff: 0.010, haze: 0.000035, wet: 0, wave: 1.0, chop: 0.25, wind: 1.0, rain: 0, snow: 0, snowCover: 0, storm: 0 },
  'Overcast':       { cloud: 0.9,  sunK: 1.0, dark: 0.85, fog: 0.00028, fogFalloff: 0.008, haze: 0.00008, wet: 0, wave: 1.1, chop: 0.35, wind: 1.2, rain: 0, snow: 0, snowCover: 0, storm: 0 },
  'Morning fog':    { cloud: 0.5,  sunK: 1.0, dark: 1.0,  fog: 0.025,   fogFalloff: 0.045, haze: 0.00018, wet: 0.25, wave: 0.6, chop: 0.05, wind: 0.3, rain: 0, snow: 0, snowCover: 0, storm: 0 },
  'Rain':           { cloud: 0.97, sunK: 1.0, dark: 0.62, fog: 0.0018,  fogFalloff: 0.004, haze: 0.00045, wet: 1, wave: 1.5, chop: 0.65, wind: 1.7, rain: 1, snow: 0, snowCover: 0, storm: 0 },
  'Storm':          { cloud: 1.0,  sunK: 1.0, dark: 0.42, fog: 0.0026,  fogFalloff: 0.004, haze: 0.0007,  wet: 1, wave: 2.6, chop: 1.0, wind: 2.8, rain: 1.6, snow: 0, snowCover: 0, storm: 1 },
  'Snow':           { cloud: 0.88, sunK: 1.0, dark: 0.92, fog: 0.0014,  fogFalloff: 0.005, haze: 0.00035, wet: 0, wave: 1.0, chop: 0.3, wind: 0.8, rain: 0, snow: 1, snowCover: 1, storm: 0 },
};

export class Weather {
  constructor(scene) {
    this.name = 'Partly cloudy';
    this.now = { ...PRESETS[this.name] };
    this.target = this.now;
    this.flash = 0; this.nextFlash = 5;
    this.rain = makePrecip(scene, 9000, false);
    this.snow = makePrecip(scene, 9000, true);
  }

  set(name) { this.name = name; this.target = PRESETS[name]; }

  /** Ease toward the chosen weather. Returns true while it is still changing. */
  update(dt, camera, time) {
    let moving = false;
    const k = 1 - Math.exp(-dt * 0.6);
    for (const key of Object.keys(this.now)) {
      const d = this.target[key] - this.now[key];
      if (Math.abs(d) > 1e-5 * (1 + Math.abs(this.target[key]))) { this.now[key] += d * k; moving = true; } else this.now[key] = this.target[key];
    }
    // lightning: a few flickers, now and then
    if (this.now.storm > 0.5) {
      this.nextFlash -= dt;
      if (this.nextFlash < 0) { this.flash = 1; this.nextFlash = 4 + Math.random() * 10; }
    }
    this.flash = Math.max(0, this.flash - dt * 2.5);
    atmos.uFlash.value = this.flash > 0 ? this.flash * (0.6 + 0.4 * Math.sin(time * 60)) : 0;
    this.rain.update(camera, time, this.now.rain, this.now.wind);
    this.snow.update(camera, time, this.now.snow, this.now.wind);
    return moving;
  }
}

/** Rain as streaks, snow as flakes, in a box round the camera that they fall through and wrap. */
function makePrecip(scene, count, flakes) {
  const BOX = flakes ? 40 : 34;
  const pos = new Float32Array(count * 2 * 3), seed = new Float32Array(count * 2 * 4);
  for (let i = 0; i < count; i++) {
    const s = [Math.random(), Math.random(), Math.random(), Math.random()];
    for (let e = 0; e < 2; e++) {
      pos.set([0, e, 0], (i * 2 + e) * 3);
      seed.set(s, (i * 2 + e) * 4);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  const u = { uCam: { value: new THREE.Vector3() }, uT: { value: 0 }, uWindK: { value: 1 }, uBox: { value: BOX }, uAmbient: atmos.uAmbient, uSunColor: atmos.uSunColor, uFlash: atmos.uFlash, ...shelter };
  const mat = new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false,
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      attribute vec4 aSeed; uniform vec3 uCam; uniform float uT, uWindK, uBox; varying float vA; ${SHELTER_PARS}
      void main() {
        float speed = ${flakes ? '1.3 + aSeed.w * 0.8' : '9.0 + aSeed.w * 3.0'};
        vec3 wind = vec3(1.0, 0.0, 0.45) * uWindK * ${flakes ? '0.9' : '1.6'};
        vec3 p = aSeed.xyz * uBox;
        p.y -= uT * speed;
        p.xz += wind.xz * uT;
        ${flakes ? 'p.x += sin(uT * 1.3 + aSeed.w * 30.0) * 0.4; p.z += cos(uT * 1.1 + aSeed.x * 30.0) * 0.4;' : ''}
        p = mod(p - uCam + uBox * 0.5, uBox) + uCam - uBox * 0.5;   // wrap round the camera
        vec3 fall = normalize(vec3(wind.x, -speed, wind.z));
        p += fall * position.y * ${flakes ? '0.0' : '0.55'};
        vec4 mv = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        ${flakes ? 'gl_PointSize = clamp(38.0 / -mv.z, 1.0, 4.5);' : ''}
        vA = smoothstep(uBox * 0.5, uBox * 0.2, length(p - uCam));
        ${SHELTER}
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform vec3 uAmbient, uSunColor; uniform float uFlash; varying float vA;
      ${MOTION_OUT}
      void main() {
        #include <logdepthbuf_fragment>
        ${flakes ? 'vec2 c = gl_PointCoord - 0.5; if (dot(c, c) > 0.25) discard;' : ''}
        vec3 col = (uAmbient * 0.9 + uSunColor * 0.15 + vec3(uFlash)) * ${flakes ? '1.2' : '0.8'};
        gl_FragColor = vec4(col, clamp(vA, 0.0, 1.0) * ${flakes ? '0.85' : '0.32'});   // multisampling can push vA past 1 on thin streaks
        ${MOTION_NONE}   // zero alpha: blending leaves the motion behind the rain alone
      }`,
  });
  const obj = flakes ? new THREE.Points(g, mat) : new THREE.LineSegments(g, mat);
  obj.frustumCulled = false;
  obj.renderOrder = 3;
  obj.visible = false;
  scene.add(obj);
  return {
    update(camera, t, k, wind) {
      obj.visible = k > 0.01;
      if (!obj.visible) return;
      u.uCam.value.copy(camera.position);
      u.uT.value = t;
      u.uWindK.value = wind;
      g.setDrawRange(0, Math.floor(count * Math.min(k, 1)) * 2);
    },
  };
}
