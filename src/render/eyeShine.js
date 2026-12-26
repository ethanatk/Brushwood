// Animals' eyes in the beam of a flashlight or a headlight: two sparks in the dark, seen by whoever stands beside the lamp long before
// the animal is. Smaller than a pixel, they'd be lost in the scene, and in the painting of it; so they're put on top of the finished picture,
// never less than a few pixels wide. While no eyes shine this is switched off, and costs nothing.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const MOST = 32;                        // eyes at once
export const SHINES = 110;              // m: they're seen from this far
const V = new THREE.Vector3(), W = new THREE.Vector3(), clamp = (v, a, b) => Math.min(Math.max(v, a), b);

/** Eyes that throw a beam back the way it came: seen from beside whatever is shining. head: the bone; eyes: [[where on it, which way it looks]];
 *  warm: do they shine orange, as an owl's do, rather than green? eye: whose view it is; lamps: headlights and flashlights shining (fireLight.js); sparks: where to put those that shine: [{ x, y, z, bright, warm }]. */
export function shining(head, eyes, eye, lamps, sparks, warm = false) {
  for (const [at, out] of eyes) {
    const h = head.localToWorld(V.copy(at)), look = W.copy(out).transformDirection(head.matrixWorld);
    const ex = eye.x - h.x, ey = eye.y - h.y, ez = eye.z - h.z, el = Math.hypot(ex, ey, ez), facing = (look.x * ex + look.y * ey + look.z * ez) / el;
    if (facing < 0.1) continue;
    let much = 0;
    for (const l of lamps) {
      const lx = l.at.x - h.x, ly = l.at.y - h.y, lz = l.at.z - h.z, ll = Math.hypot(lx, ly, lz), on = -(lx * l.dir.x + ly * l.dir.y + lz * l.dir.z) / ll, back = (lx * ex + ly * ey + lz * ez) / (ll * el);
      if (on > 0.9 && back > 0.97) much += (l.power * clamp((on - 0.9) / 0.07, 0, 1) * clamp((back - 0.97) / 0.025, 0, 1)) / (6 + 0.05 * ll * ll);
    }
    const bright = (1 - Math.exp(-0.9 * much)) * clamp((facing - 0.1) / 0.25, 0, 1) * clamp((SHINES - el) / 30, 0, 1);
    if (bright > 0.02) sparks.push({ x: h.x, y: h.y, z: h.z, bright, warm });
  }
}

export class EyeShine extends Pass {
  /** depth(): the scene's depth; clean(): the camera's projection without the anti-aliasing's nudge. */
  constructor(camera, depth, clean) {
    super();
    Object.assign(this, { camera, depth, clean });
    this.enabled = false;
    const u = (this.uniforms = { uVP: { value: new THREE.Matrix4() }, uLogFar: { value: 1 }, uSize: { value: new THREE.Vector2(1, 1) }, tDepth: { value: null }, tColor: { value: null } });
    const g = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(2, 2));
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aEye', this.at); g.instanceCount = 0;
    this.eyes = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: u, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: /* glsl */ `
        uniform mat4 uVP; uniform float uLogFar; uniform vec2 uSize; uniform highp sampler2D tDepth;
        attribute vec4 aEye;                     // where, and how bright; 2 more if they shine orange
        varying vec2 vAt; flat varying float vBright, vWarm;
        void main() {
          vec4 p = uVP * vec4(aEye.xyz, 1.0);
          vec2 uv = p.xy / p.w * 0.5 + 0.5;
          float d = textureLod(tDepth, uv, 0.0).x, z = d >= 1.0 ? 1e6 : exp2(d * uLogFar) - 1.0;
          float r = max(3.2, 0.030 * uVP[1][1] / max(p.w, 0.1) * 0.5 * uSize.y * 1.5) * max(uSize.y / 1080.0, 0.8);        // px
          vAt = position.xy; vWarm = step(1.5, aEye.w); vBright = aEye.w - 2.0 * vWarm;
          bool seen = p.w > 0.2 && z > p.w - 0.25;
          gl_Position = seen ? vec4((uv + position.xy * r / uSize) * 2.0 - 1.0, 0.0, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vAt; flat varying float vBright, vWarm;
        void main() {
          float r = length(vAt);
          if (r > 1.0) discard;
          float core = smoothstep(0.55, 0.25, r), halo = pow(1.0 - r, 2.0);
          gl_FragColor = vec4((mix(vec3(0.93, 1.0, 0.78), vec3(1.0, 0.82, 0.55), vWarm) * core + mix(vec3(0.42, 0.75, 0.30), vec3(0.95, 0.36, 0.08), vWarm) * halo * 0.55) * vBright, core * vBright);
        }`,
    }));
    this.eyes.frustumCulled = false;
    this.scene = new THREE.Scene().add(this.eyes);
    this.copy = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: u, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'uniform sampler2D tColor; varying vec2 vUv; void main() { gl_FragColor = texture2D(tColor, vUv); }' }));
  }

  setSize(w, h) { this.uniforms.uSize.value.set(w, h); }

  /** all: [{ x, y, z, bright, warm }] this frame. */
  update(all) {
    const n = Math.min(all.length, MOST);
    this.enabled = n > 0; this.eyes.geometry.instanceCount = n;
    for (let k = 0; k < n; k++) this.at.setXYZW(k, all[k].x, all[k].y, all[k].z, all[k].bright + (all[k].warm ? 2 : 0));
    if (n) this.at.needsUpdate = true;
  }

  render(renderer, writeBuffer, readBuffer) {
    const u = this.uniforms, c = this.camera, was = renderer.autoClear;
    u.tColor.value = readBuffer.texture; u.tDepth.value = this.depth(); u.uLogFar.value = Math.log2(c.far + 1);
    u.uVP.value.multiplyMatrices(this.clean(), c.matrixWorldInverse);
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.copy.render(renderer);
    renderer.autoClear = false; renderer.render(this.scene, c); renderer.autoClear = was;
  }
}
