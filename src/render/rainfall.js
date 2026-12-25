// Falling rain and snow, in a box round the camera that the drops and flakes fall through and wrap.
//
// Drawn last of all, straight onto the finished picture. They used to be part of the scene, and all but vanished on the way
// to the screen: TAA takes a fifth of each new frame, and a drop is somewhere else by the next; then the painted look's
// brush filter (paint.js) smooths away any line as thin as a streak of rain. So one heard rain and saw none, worst at night,
// when it was also the color of the dark behind it.
//
// Here a streak is a stroke of its own: never thinner than about a pixel, thicker close by, and paler than whatever is
// behind it at any hour. Flashlights, headlights and campfires light those that fall through their light (fireLight.js).
import * as THREE from 'three';
import { atmos } from './atmosphere.js';
import { LAMPS, LIT, REACH, fireUniforms } from './fireLight.js';
import { SHELTER, SHELTER_PARS, shelter } from './tentView.js';
import { CAVE_GLSL, caveUniforms } from './caveDark.js';

const COUNT = 9000;
const KINDS = {
  // box: m along each side of it. wide: m. thin: px across at least, on a screen 1080 high. pale: how much brighter than the
  // sky's own light by day, by night. ink: how solid
  rain: { box: 34, wide: 0.005, thin: 1.3, pale: [2.6, 4.2], ink: 0.34, carry: 1.6 },
  snow: { box: 28, wide: 0.036, thin: 3.6, pale: [4.0, 4.6], ink: 0.85, carry: 0.9 },
};
const LONG = 0.55;               // m: a streak of rain

/** m/s the wind carries them sideways. */
const windSpeed = (wind, kind) => 1.1 * wind * (0.6 + 0.4 * wind) * kind.carry;

const VERT = (flakes) => /* glsl */ `
  attribute vec4 aSeed;
  uniform mat4 uVP; uniform vec3 uCam, uAmbient, uSunColor; uniform vec2 uWindDir, uDrift, uSize;
  uniform float uT, uWind, uBox, uWide, uThin, uPale, uInk, uFocal, uExposure, uFlash;
  uniform int uLampCount, uFireCount; uniform vec4 uLampAt[${LAMPS}], uLampDir[${LAMPS}], uFireAt[${LIT}];
  uniform float uLampIn[${LAMPS}], uFireIn[${LIT}]; uniform vec3 uFireColor;
  varying vec3 vCol; varying float vA, vZ, vHalf; varying vec2 vAcross, vUv;
  ${SHELTER_PARS} ${CAVE_GLSL}
  void main() {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vCol = vec3(0.0); vA = vZ = vHalf = 0.0; vAcross = vUv = vec2(0.0);
    float speed = ${flakes ? '1.3 + aSeed.w * 0.8' : '9.0 + aSeed.w * 3.0'};
    vec3 p = aSeed.xyz * uBox;
    p.y -= uT * speed;
    p.xz += uDrift;                                              // how far the wind has carried them
    ${flakes ? 'p.x += sin(uT * 1.3 + aSeed.w * 30.0) * 0.4; p.z += cos(uT * 1.1 + aSeed.x * 30.0) * 0.4;' : ''}
    p = mod(p - uCam + uBox * 0.5, uBox) + uCam - uBox * 0.5;    // wrap round the camera
    vA = smoothstep(uBox * 0.5, uBox * 0.2, length(p - uCam));
    ${SHELTER}
    if (uCave.w > 0.5) vA *= smoothstep(0.5, 0.75, caveDay(p));
    if (vA <= 0.0) return;

    vec4 a = uVP * vec4(p, 1.0), b = a;
    ${flakes ? '' : `p += normalize(vec3(uWindDir.x * uWind, -speed, uWindDir.y * uWind)) * ${LONG.toFixed(2)};      // its other end; in a gale, nearly sideways
    b = uVP * vec4(p, 1.0);
    ${SHELTER}                                                   // nor may that come through the canvas
    if (uCave.w > 0.5) vA *= smoothstep(0.5, 0.75, caveDay(p));`}
    if (min(a.w, b.w) < 0.35) return;
    vA *= smoothstep(0.5, 1.4, min(a.w, b.w));                   // none right in the eyes

    // the quad: from a to b on the screen, and half a pixel more all round for a soft edge
    float own = 0.5 * uWide * uFocal / a.w, thin = 0.5 * uThin * uSize.y / 1080.0;
    vHalf = max(own, max(thin, 0.5));
    vA *= mix(0.6, 1.0, min(own / vHalf, 1.0));
    vec2 line = (b.xy / b.w - a.xy / a.w) * uSize * 0.5; float len = length(line);
    vec2 along = len > 1e-3 ? line / len : vec2(0.0, 1.0), side = vec2(-along.y, along.x);
    vec4 c = position.y < 0.0 ? a : b;
    vec2 off = (side * position.x + along * position.y * ${flakes ? '1.0' : '0.0'}) * (vHalf + 0.5);
    c.xy += off / uSize * 2.0 * c.w;
    gl_Position = c;
    vAcross = vec2(position.x${flakes ? ', position.y) * (vHalf + 0.5)' : ' * (vHalf + 0.5), position.y)'};
    vUv = c.xy / c.w * 0.5 + 0.5; vZ = c.w;

    // its light: the sky's, and what lamps and fires throw on it
    vec3 lit = vec3(0.0), at = (viewMatrix * vec4(p, 1.0)).xyz;
    for (int i = 0; i < ${LAMPS}; i++) if (i < uLampCount && uLampIn[i] < 0.5) {
      vec3 to = uLampAt[i].xyz - at; float d2 = dot(to, to), dir = -dot(to, uLampDir[i].xyz) / max(sqrt(d2), 1e-3);
      bool hand = uLampDir[i].w > 0.5;
      float beam = hand ? 0.10 * smoothstep(0.76, 0.90, dir) + 0.90 * smoothstep(0.945, 0.984, dir) : 0.22 * smoothstep(0.55, 0.9, dir) + 0.78 * smoothstep(0.90, 0.985, dir);
      lit += vec3(1.0, 0.9, 0.74) * uLampAt[i].w * beam / (hand ? 0.35 * d2 + 30.0 : 0.3 * d2 + 100.0) * 0.3;
    }
    for (int i = 0; i < ${LIT}; i++) if (i < uFireCount && uFireIn[i] < 0.5) {
      vec3 to = uFireAt[i].xyz - at; float d2 = dot(to, to), edge = max(1.0 - d2 / ${(REACH * REACH).toFixed(1)}, 0.0);
      lit += uFireColor * uFireAt[i].w * edge * edge / (0.5 * d2 + 2.0) * 0.35;
    }
    lit *= uExposure;
    vec3 sky = (uAmbient * uPale + uSunColor * 0.15 + vec3(uFlash)) * uExposure;
    vCol = 1.0 - exp(-(sky + lit));                              // as the eye has it, then as the screen does
    vCol = mix(vCol * 12.92, 1.055 * pow(max(vCol, 1e-5), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, vCol));
    float bright = max(lit.r, max(lit.g, lit.b));
    vA = min(vA, 1.0) * mix(uInk, min(uInk * 2.4, 0.95), bright / (bright + 0.35));
  }`;

const FRAG = (flakes) => /* glsl */ `
  uniform highp sampler2D tDepth; uniform float uLogFar;
  varying vec3 vCol; varying float vA, vZ, vHalf; varying vec2 vAcross, vUv;
  void main() {
    float d = texture2D(tDepth, vUv).x;
    if (d < 1.0 && exp2(d * uLogFar) - 1.0 < vZ) discard;        // behind something
    ${flakes ? 'float a = smoothstep(vHalf + 0.5, vHalf * 0.35, length(vAcross));'
    : 'float a = clamp(vHalf + 0.5 - abs(vAcross.x), 0.0, 1.0) * (1.0 - vAcross.y * vAcross.y);      // tapering to both ends'}
    gl_FragColor = vec4(vCol, vA * a);
  }`;

export class Rainfall {
  /** depth: () => the scene's depth; clean: () => the camera's projection without TAA's nudge */
  constructor(camera, depth, clean) {
    Object.assign(this, { camera, depth, clean });
    this.last = null;
    this.size = new THREE.Vector2();
    this.shared = {
      uVP: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Vector3() }, uSize: { value: this.size }, uFocal: { value: 1 }, uT: { value: 0 }, uExposure: { value: 1 },
      tDepth: { value: null }, uLogFar: { value: 1 }, uAmbient: atmos.uAmbient, uSunColor: atmos.uSunColor, uFlash: atmos.uFlash, uWindDir: atmos.uWindDir,
      ...shelter, ...caveUniforms,
    };
    for (const k of ['uLampCount', 'uLampAt', 'uLampDir', 'uLampIn', 'uFireCount', 'uFireAt', 'uFireIn', 'uFireColor']) this.shared[k] = fireUniforms[k];
    this.scene = new THREE.Scene();
    this.rain = this.make(KINDS.rain, false);
    this.snow = this.make(KINDS.snow, true);
  }

  make(kind, flakes) {
    const g = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(2, 2), seed = new Float32Array(COUNT * 4).map(() => Math.random());
    g.index = quad.index; g.setAttribute('position', quad.attributes.position);
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
    const own = { uDrift: { value: new THREE.Vector2() }, uWind: { value: 0 }, uPale: { value: 1 }, uBox: { value: kind.box }, uWide: { value: kind.wide }, uThin: { value: kind.thin }, uInk: { value: kind.ink } };
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { ...this.shared, ...own }, vertexShader: VERT(flakes), fragmentShader: FRAG(flakes),
      transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    }));
    mesh.frustumCulled = false; mesh.visible = false;
    this.scene.add(mesh);
    return { mesh, own, kind };
  }

  /** Every frame. now: the weather where the camera is (weather.js). */
  update(time, now) {
    const dt = this.last === null ? 0 : Math.min(Math.max(time - this.last, 0), 0.25), way = atmos.uWindDir.value, night = atmos.uNight.value;
    this.last = time;
    this.shared.uT.value = time;
    for (const [{ mesh, own, kind }, k] of [[this.rain, now.rain], [this.snow, now.snow]]) {
      mesh.visible = k > 0.01;
      if (!mesh.visible) continue;
      mesh.geometry.instanceCount = Math.floor(COUNT * Math.min(k, 1) ** 0.6);      // as its sound swells (soundscape.js), so that light rain looks as wet as it sounds
      const w = (own.uWind.value = windSpeed(now.wind, kind)), d = own.uDrift.value;      // carried on, a frame at a time: a turning wind turns them
      d.set((d.x + way.x * w * dt) % kind.box, (d.y + way.y * w * dt) % kind.box);
      own.uPale.value = kind.pale[0] + (kind.pale[1] - kind.pale[0]) * night;
    }
  }

  /** Draw them over the finished picture: after composer.render(). */
  draw(renderer) {
    if (!this.rain.mesh.visible && !this.snow.mesh.visible) return;
    const u = this.shared, cam = this.camera, proj = this.clean();
    renderer.getDrawingBufferSize(this.size);
    u.uVP.value.multiplyMatrices(proj, cam.matrixWorldInverse);
    u.uFocal.value = this.size.y * 0.5 * proj.elements[5];
    u.uCam.value.setFromMatrixPosition(cam.matrixWorld);
    u.uLogFar.value = Math.log2(cam.far + 1);
    u.uExposure.value = renderer.toneMappingExposure;
    u.tDepth.value = this.depth();
    const was = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(null);
    renderer.render(this.scene, cam);
    renderer.autoClear = was;
  }
}
