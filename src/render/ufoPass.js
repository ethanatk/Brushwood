// The light the saucer is from afar, and its beam (game/ufo.js, ufoView.js). Drawn after anti-aliasing, like the flames of campfires
// (firePass.js) and for the same reasons, and only while it's about: the rest of the time this costs nothing.
//
//   light   a hard little point with a soft halo, never less than a few pixels, drawn out along its way when it's quick
//   beam    a real volume: each pixel adds up the glow from where its line of sight enters the cone to where it leaves it, or meets
//           something, so whoever is in the beam has light in front of him and behind. Bands of light climb it, and motes
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { atmos } from './atmosphere.js';
import { BEAM_AT, BEAM_OUT, SHIP_COLOR } from './fireLight.js';

const COMMON = /* glsl */ `
  uniform mat4 uVP; uniform float uGain, uLogFar, uAir; uniform vec2 uSize;
  uniform highp sampler2D tDepth;
  float sceneZ(vec2 uv) { float d = texture2D(tDepth, uv).x; return d >= 1.0 ? 1e6 : exp2(d * uLogFar) - 1.0; }
`;

const LIGHT_VERT = /* glsl */ `
  ${COMMON}
  uniform vec3 uNow, uWas; uniform float uBright;
  varying float vZ; varying vec2 vAt; flat varying vec2 vA, vB; flat varying float vR, vNear;
  void main() {
    vec4 a = uVP * vec4(uNow, 1.0), b = uVP * vec4(uWas, 1.0);
    vNear = smoothstep(1500.0, 250.0, a.w);
    vR = max(13.0 * uSize.y / 1080.0, 9.0 * uSize.y / max(a.w, 1.0));      // px
    vA = (a.xy / a.w * 0.5 + 0.5) * uSize; vB = b.w > 1.0 ? (b.xy / b.w * 0.5 + 0.5) * uSize : vA;
    float far = 0.05 * uSize.y; vec2 tail = vB - vA;
    if (length(tail) > far) vB = vA + normalize(tail) * far;
    vec2 along = length(vB - vA) > 0.01 ? normalize(vA - vB) : vec2(1.0, 0.0), side = vec2(-along.y, along.x);
    vAt = (position.x > 0.0 ? vA : vB) + (along * position.x + side * position.y) * vR;
    vZ = a.w;
    gl_Position = uBright > 0.0 && a.w > 1.0 ? vec4(vAt / uSize * 2.0 - 1.0, 0.0, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
  }`;
const LIGHT_FRAG = /* glsl */ `
  ${COMMON}
  uniform float uBright; uniform vec3 uColor;
  varying float vZ; varying vec2 vAt; flat varying vec2 vA, vB; flat varying float vR, vNear;
  void main() {
    vec2 ab = vB - vA, p = vAt - vA;
    float k = clamp(dot(p, ab) / max(dot(ab, ab), 1e-3), 0.0, 1.0), r = length(p - ab * k) / vR;
    if (r > 1.0 || sceneZ(gl_FragCoord.xy / uSize) < vZ - 12.0) discard;
    float fade = pow(1.0 - k, 1.5), core = smoothstep(0.3, 0.12, r), halo = pow(1.0 - r, 2.2);
    vec3 c = mix(uColor, vec3(1.0), 0.55 * core) * (core * 4.5 + halo * 1.1) * fade * (1.0 - vNear) + uColor * halo * 0.16 * vNear;
    gl_FragColor = vec4(c * uBright * exp(-vZ * uAir) * uGain, 0.0);
  }`;

const BEAM_VERT = /* glsl */ `
  ${COMMON}
  uniform vec3 uTop; uniform float uLong;
  varying vec3 vAt;
  void main() {
    float down = (0.5 - position.y) * uLong, wide = (${BEAM_AT.toFixed(3)} + ${BEAM_OUT.toFixed(3)} * down) * 1.06;
    vAt = uTop + vec3(position.x * wide, -down, position.z * wide);
    gl_Position = uVP * vec4(vAt, 1.0);
  }`;
const BEAM_FRAG = /* glsl */ `
  ${COMMON}
  uniform vec3 uTop, uColor, uEye; uniform float uLong, uOn, uTime;
  varying vec3 vAt;
  float rnd(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  void main() {
    vec3 dir = normalize(vAt - uEye), o = uEye - uTop;                    // from the hatch
    // where this line of sight is inside the cone: |xz| < A + B * down
    const float A = ${BEAM_AT.toFixed(3)}, B = ${BEAM_OUT.toFixed(3)};
    float w0 = A - B * o.y, w1 = -B * dir.y;
    float a = dot(dir.xz, dir.xz) - w1 * w1, b = dot(o.xz, dir.xz) - w0 * w1, c = dot(o.xz, o.xz) - w0 * w0, disc = b * b - a * c;
    if (disc <= 0.0 || a <= 1e-5) discard;                                // (a: looking almost straight up the beam from inside it)
    float s = sqrt(disc), t0 = (-b - s) / a, t1 = (-b + s) / a;
    float ya = -o.y / dir.y, yb = (-uLong - o.y) / dir.y;
    if (abs(dir.y) > 1e-4) { t0 = max(t0, min(ya, yb)); t1 = min(t1, max(ya, yb)); }
    float end = t1, ahead = dot(dir, -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]));
    t0 = max(t0, 0.0); t1 = min(t1, sceneZ(gl_FragCoord.xy / uSize) / ahead);
    if (t1 <= t0) discard;
    // whoever hangs in the beam stands out dark against it: less of the light in front of him than there would be
    float held = t1 < end - 0.05 ? smoothstep(2.9, 4.2, o.y + dir.y * t1 + uLong) : 0.0;
    float jig = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), ds = (t1 - t0) / 20.0, sum = 0.0;
    float reach = uLong * smoothstep(0.0, 1.0, uOn);                      // it comes down as it comes on
    for (float i = 0.0; i < 20.0; i++) {
      vec3 p = o + dir * (t0 + (i + 0.3 + 0.4 * jig) * ds);
      float down = -p.y, r = length(p.xz) / (A + B * down);
      if (down > reach) continue;
      float body = smoothstep(1.0, 0.8, r) * (0.5 + 0.9 * smoothstep(0.45, 0.88, r));        // its skin brighter than its heart
      float bands = 0.86 + 0.14 * sin(down * 0.9 + uTime * 4.0) + 0.06 * sin(down * 2.7 + uTime * 7.3);
      sum += body * bands * (A / (A + 0.55 * B * down)) * ds;
    }
    // motes, carried up
    float mote = 0.0;
    float mid = 0.5 * (t0 + t1);
    vec3 q = o + dir * mid; q.y -= uTime * 3.2;
    vec3 cell = floor(q * 2.2), at = fract(q * 2.2) - 0.5;
    if (rnd(cell) > 0.93 && -(o.y + dir.y * mid) < reach) mote = smoothstep(0.3, 0.05, length(at)) * 0.5;
    float g = 0.62 * (1.0 - exp(-sum * 0.11)) * (1.0 - 0.72 * held) + mote * smoothstep(0.0, 1.5, t1 - t0);
    gl_FragColor = vec4(uColor * g * uOn * exp(-mid * uAir) * uGain, 0.0);
  }`;

export class UfoPass extends Pass {
  /** ufo: game/ufo.js; view: the UfoView; depth, clean: as for the FirePass. */
  constructor(camera, ufo, view, depth, clean) {
    super();
    Object.assign(this, { camera, ufo, view, depth, clean });
    this.enabled = false;
    const color = new THREE.Vector3(...SHIP_COLOR);
    const u = (this.uniforms = {
      uVP: { value: new THREE.Matrix4() }, uGain: { value: 1 }, uLogFar: { value: 1 }, uAir: { value: 0 }, uSize: { value: new THREE.Vector2(1, 1) }, tDepth: { value: null }, tColor: { value: null },
      uNow: { value: new THREE.Vector3() }, uWas: { value: new THREE.Vector3() }, uBright: { value: 0 }, uColor: { value: color },
      uTop: { value: new THREE.Vector3() }, uEye: { value: new THREE.Vector3() }, uLong: { value: 1 }, uOn: { value: 0 }, uTime: atmos.uTime,
    });
    const add = { transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor };
    this.scene = new THREE.Scene();
    const mesh = (g, vertexShader, fragmentShader, more) => { const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: u, vertexShader, fragmentShader, ...add, ...more })); m.frustumCulled = false; this.scene.add(m); return m; };
    this.beam = mesh(new THREE.CylinderGeometry(1, 1, 1, 32, 1), BEAM_VERT, BEAM_FRAG, { side: THREE.BackSide });
    this.light = mesh(new THREE.PlaneGeometry(2, 2), LIGHT_VERT, LIGHT_FRAG, { side: THREE.DoubleSide });
    this.copy = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: u, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'uniform sampler2D tColor; varying vec2 vUv; void main() { gl_FragColor = texture2D(tColor, vUv); }', depthTest: false, depthWrite: false }));
  }

  setSize(w, h) { this.uniforms.uSize.value.set(w, h); }

  /** Its shaders made ready in the background, once it's known to be coming. */
  prepare(renderer, target) {
    if (this.prepared || !(this.ufo.stirring || this.ufo.fly)) return;
    this.prepared = true;
    const was = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    renderer.compileAsync(this.scene, this.camera).catch((e) => console.error(e));
    renderer.setRenderTarget(was);
  }

  /** Once a frame, before drawing. */
  update(time, exposure) {
    const u = this.uniforms, at = this.view.at, on = this.view.beam;
    this.enabled = !!at;
    if (!at) return;
    const was = this.ufo.place(0.045) ?? at, beam = this.ufo.beam ?? this.lit;
    this.lit = beam;                    // where the beam last fell, while it fades
    u.uNow.value.set(at.x, at.y + 1.5, at.z);
    u.uWas.value.set(was.x, was.y + 1.5, was.z);
    u.uBright.value = at.bright * (1 + 0.18 * Math.sin(time * 9) + 0.1 * Math.sin(time * 23));
    u.uGain.value = 1.2 / exposure;
    u.uAir.value = atmos.uFogDensity.value * 0.6 + atmos.uHaze.value;
    this.beam.visible = on > 0 && !!beam;
    if (!this.beam.visible) return;
    u.uOn.value = on;
    u.uTop.value.set(at.x, at.y + 0.4, at.z);
    u.uLong.value = Math.max(at.y + 0.4 - beam.y + 2.5, 1);              // into the ground a little: it isn't flat
  }

  render(renderer, writeBuffer, readBuffer) {
    const u = this.uniforms, cam = this.camera;
    u.uVP.value.multiplyMatrices(this.clean(), cam.matrixWorldInverse);
    u.uEye.value.setFromMatrixPosition(cam.matrixWorld);
    u.uLogFar.value = Math.log2(cam.far + 1);
    u.tDepth.value = this.depth();
    u.tColor.value = readBuffer.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.copy.render(renderer);
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    renderer.render(this.scene, cam);
    renderer.autoClear = auto;
  }

  dispose() { this.copy.dispose(); }
}
