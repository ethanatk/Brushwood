// Temporal anti-aliasing: steadies the shimmer of leaves, grass and thin twigs.
//
// Each frame the camera is nudged by a fraction of a pixel (a fixed 8-step pattern), so over a few
// frames every pixel sees its whole area instead of the same few sample points. This pass keeps a
// running average of those frames (the history). Before blending, the history is moved to where it
// sits on screen now. Swaying plants report their own movement (motion.js); everything else is
// worked out from the depth buffer and how the camera moved. Without the plants' own movement the
// leaves smeared into a blur, since each frame's leaf was averaged with where it had been. Other
// moving things (walking players, waves) are kept from smearing by the clamp: the history may only
// hold colours close to what the pixel and its eight neighbours show this frame.
//
// Use: begin(time) before composer.render() (nudges the camera), end() right after (puts it back).

import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { motion } from './motion.js';

const STEPS = 8;
// How far the camera is nudged, in pixels (1 = across the whole pixel). Multisampling already covers
// part of each pixel, so a smaller nudge is enough and keeps the picture sharper.
const SPREAD = 0.5;
const SHARPEN = 0.5;
function halton(i, b) { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; }
const JITTER = Array.from({ length: STEPS }, (_, i) => [halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5]);

const FRAG = /* glsl */ `
  uniform sampler2D tColor, tHistory, tMotion; uniform highp sampler2D tDepth;
  uniform mat4 uInvProj, uPrevProj; uniform mat3 uCamRot, uPrevViewRot;
  uniform vec3 uCamDelta; uniform float uLogFar, uReset; uniform vec2 uSize;
  varying vec2 vUv;

  // where this point was on screen last frame (from its depth and the camera's movement)
  vec2 reproject(vec2 uv, float d, out bool ok) {
    vec4 vp = uInvProj * vec4(uv * 2.0 - 1.0, 1.0, 1.0);
    vec3 vdir = normalize(vp.xyz / vp.w);
    vec3 pv = d >= 1.0
      ? uPrevViewRot * (uCamRot * vdir)                                           // sky: direction only
      : uPrevViewRot * (uCamRot * (vdir * (exp2(d * uLogFar) - 1.0) / max(-vdir.z, 1e-4)) + uCamDelta);
    vec4 pc = uPrevProj * vec4(pv, 1.0);
    ok = pc.w > 0.0;
    return pc.xy / pc.w * 0.5 + 0.5;
  }

  // blend in a space where a very bright pixel can't outweigh its neighbours (Karis)
  float peak(vec3 c) { return max(c.r, max(c.g, c.b)); }
  vec3 squash(vec3 c) { return c / (1.0 + peak(c)); }
  vec3 unsquash(vec3 c) { return c / max(1.0 - peak(c), 1e-4); }
  vec3 toYCoCg(vec3 c) { return vec3(0.25 * c.r + 0.5 * c.g + 0.25 * c.b, 0.5 * c.r - 0.5 * c.b, -0.25 * c.r + 0.5 * c.g - 0.25 * c.b); }
  vec3 fromYCoCg(vec3 c) { return vec3(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z); }

  // the history, read sharply (Catmull-Rom in 5 taps) so repeated blending doesn't blur it
  vec3 history(vec2 uv) {
    vec2 sp = uv * uSize, t1 = floor(sp - 0.5) + 0.5, f = sp - t1;
    vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
    vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
    vec2 w12 = w1 + w2, t0 = (t1 - 1.0) / uSize, t3 = (t1 + 2.0) / uSize, t12 = (t1 + w2 / w12) / uSize;
    vec3 r = texture2D(tHistory, vec2(t12.x, t0.y)).rgb * (w12.x * w0.y)
           + texture2D(tHistory, vec2(t0.x, t12.y)).rgb * (w0.x * w12.y)
           + texture2D(tHistory, t12).rgb * (w12.x * w12.y)
           + texture2D(tHistory, vec2(t3.x, t12.y)).rgb * (w3.x * w12.y)
           + texture2D(tHistory, vec2(t12.x, t3.y)).rgb * (w12.x * w3.y);
    float ws = w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y;
    return max(r / ws, 0.0);
  }

  void main() {
    vec2 px = 1.0 / uSize;
    vec3 cur = vec3(0.0), m1 = vec3(0.0), m2 = vec3(0.0);
    float dmin = 2.0; vec2 duv = vUv;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 uv = vUv + vec2(float(i), float(j)) * px;
      vec3 c = toYCoCg(squash(texture2D(tColor, uv).rgb));
      if (i == 0 && j == 0) cur = c;
      m1 += c; m2 += c * c;
      float d = texture2D(tDepth, uv).x;
      if (d < dmin) { dmin = d; duv = uv; }   // move with the nearest surface, so edges don't trail
    }
    // a swaying plant covering most of the pixel says how it moved; otherwise go by depth and camera
    bool ok = true;
    vec4 mv = texture2D(tMotion, duv);
    vec2 vel = mv.b > 0.5 ? mv.rg / mv.b : duv - reproject(duv, dmin, ok);
    vec2 prev = vUv - vel;
    if (uReset > 0.5 || !ok || any(lessThan(prev, vec2(0.0))) || any(greaterThan(prev, vec2(1.0)))) {
      gl_FragColor = vec4(unsquash(fromYCoCg(cur)), 1.0);
      return;
    }
    vec3 mu = m1 / 9.0, sigma = sqrt(max(m2 / 9.0 - mu * mu, 0.0));
    vec3 lo = mu - 1.25 * sigma, hi = mu + 1.25 * sigma;
    // pull the history toward the middle of what's here now until it fits (variance clipping)
    vec3 h = toYCoCg(squash(history(prev)));
    vec3 c = 0.5 * (hi + lo), e = 0.5 * (hi - lo) + 1e-4, v = h - c, a = abs(v / e);
    float out_ = max(a.x, max(a.y, a.z));
    if (out_ > 1.0) h = c + v / out_;
    // ~20% new frame each time. Measured in the deep woods against a 32x supersampled frame: slower
    // blending (8%) smoothed the leaves' real movement into a blur; at 20% detail is close to the
    // supersampled frame and the sparkle is still gone. When the view swings, lean on the new frame more.
    float speed = length((vUv - prev) * uSize);
    float k = mix(0.2, 0.3, smoothstep(2.0, 30.0, speed));
    gl_FragColor = vec4(unsquash(fromYCoCg(mix(h, cur, k))), 1.0);
  }`;

export class TAAPass extends Pass {
  /** depth, motion: () => the depth and motion textures the scene was drawn with this frame. */
  constructor(camera, depth, motionTex) {
    super();
    this.camera = camera; this.depth = depth; this.motionTex = motionTex;
    this.prevVP = new THREE.Matrix4(); this.prevTime = null;
    const rt = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    this.hist = [rt(), rt()]; this.idx = 0;
    this.reset = true; this.frame = 0; this.jittered = false; this.spread = SPREAD;
    this.cleanProj = new THREE.Matrix4(); this.inv = new THREE.Matrix4();
    this.prevProj = new THREE.Matrix4(); this.prevViewRot = new THREE.Matrix3(); this.prevPos = new THREE.Vector3();
    this.pos = new THREE.Vector3();
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        tColor: { value: null }, tHistory: { value: null }, tDepth: { value: null }, tMotion: { value: null },
        uInvProj: { value: new THREE.Matrix4() }, uPrevProj: { value: new THREE.Matrix4() },
        uCamRot: { value: new THREE.Matrix3() }, uPrevViewRot: { value: new THREE.Matrix3() },
        uCamDelta: { value: new THREE.Vector3() }, uLogFar: { value: 1 }, uReset: { value: 1 }, uSize: { value: new THREE.Vector2(1, 1) },
      },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: FRAG,
      depthTest: false, depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.material);
    // what goes on to the screen: the history, sharpened a little to win back what averaging softens.
    // Only the shown copy is sharpened, never the history itself, or it would sharpen again every frame.
    this.copy = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { tMap: { value: null }, uSharpen: { value: SHARPEN }, uSize: this.material.uniforms.uSize },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform sampler2D tMap; uniform float uSharpen; uniform vec2 uSize; varying vec2 vUv;
        void main() {
          vec2 px = 1.0 / uSize;
          vec3 c = texture2D(tMap, vUv).rgb;
          vec3 n = texture2D(tMap, vUv + vec2(0.0, px.y)).rgb, s = texture2D(tMap, vUv - vec2(0.0, px.y)).rgb;
          vec3 e = texture2D(tMap, vUv + vec2(px.x, 0.0)).rgb, w = texture2D(tMap, vUv - vec2(px.x, 0.0)).rgb;
          vec3 lo = min(c, min(min(n, s), min(e, w))), hi = max(c, max(max(n, s), max(e, w)));
          // unsharp mask, kept within the neighbours' range so edges get no bright or dark halo
          gl_FragColor = vec4(clamp(c + uSharpen * (4.0 * c - n - s - e - w) * 0.25, lo, hi), 1.0);
        }`,
      depthTest: false, depthWrite: false,
    }));
  }

  setSize(w, h) {
    this.hist.forEach((t) => t.setSize(w, h));
    this.material.uniforms.uSize.value.set(w, h);
    this.reset = true;
  }

  /** Nudge the camera by this frame's sub-pixel step. Call right before composer.render(), with the
   *  time the plants sway by (atmos.uTime). */
  begin(time) {
    if (!this.enabled || this.jittered) return;
    const cam = this.camera, size = this.material.uniforms.uSize.value;
    // the plants' motion: this frame's and last frame's camera (without the nudge) and sway time
    motion.uViewProjNow.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    motion.uViewProjPrev.value.copy(this.prevTime === null ? motion.uViewProjNow.value : this.prevVP);
    motion.uTimePrev.value = this.prevTime ?? time;
    this.prevVP.copy(motion.uViewProjNow.value); this.prevTime = time;

    const [jx, jy] = JITTER[this.frame++ % STEPS];
    this.cleanProj.copy(cam.projectionMatrix);
    cam.projectionMatrix.elements[8] += (jx * 2 * this.spread) / size.x;
    cam.projectionMatrix.elements[9] += (jy * 2 * this.spread) / size.y;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    this.jittered = true;
  }

  /** Put the camera back. Call right after composer.render(). */
  end() {
    if (!this.jittered) return;
    const cam = this.camera;
    cam.projectionMatrix.copy(this.cleanProj);
    cam.projectionMatrixInverse.copy(this.cleanProj).invert();
    this.jittered = false;
  }

  render(renderer, writeBuffer, readBuffer) {
    const cam = this.camera, u = this.material.uniforms;
    const proj = this.jittered ? this.cleanProj : cam.projectionMatrix;
    this.pos.setFromMatrixPosition(cam.matrixWorld);
    u.uCamDelta.value.subVectors(this.pos, this.prevPos);
    if (u.uCamDelta.value.lengthSq() > 25 * 25) this.reset = true;   // a jump (viewpoint, respawn): start over
    u.tColor.value = readBuffer.texture;
    u.tDepth.value = this.depth();
    u.tMotion.value = this.motionTex();
    u.tHistory.value = this.hist[this.idx].texture;
    u.uInvProj.value.copy(this.inv.copy(proj).invert());
    u.uPrevProj.value.copy(this.prevProj);
    u.uCamRot.value.setFromMatrix4(cam.matrixWorld);
    u.uPrevViewRot.value.copy(this.prevViewRot);
    u.uLogFar.value = Math.log2(cam.far + 1);
    u.uReset.value = this.reset ? 1 : 0;

    const next = this.hist[1 - this.idx];
    renderer.setRenderTarget(next);
    this.quad.render(renderer);
    this.copy.material.uniforms.tMap.value = next.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.copy.render(renderer);

    this.idx = 1 - this.idx;
    this.prevProj.copy(proj);
    this.prevViewRot.setFromMatrix4(cam.matrixWorldInverse);
    this.prevPos.copy(this.pos);
    this.reset = false;
  }

  dispose() { this.hist.forEach((t) => t.dispose()); this.material.dispose(); this.quad.dispose(); this.copy.material.dispose(); this.copy.dispose(); }
}
