// The painted look: a last pass over the finished picture (after tone mapping, so it works on the
// colours as they are shown) that turns it into something like a gouache park poster.
//
//   brush     a Kuwahara filter (eight overlapping wedges of a disc round each pixel): each pixel takes
//             mostly the mean of whichever wedges are most even, so texture flattens into rounded dabs of
//             one colour while edges stay crisp (four square quadrants left square blocks)
//   bands     light falls into a few soft steps instead of a smooth ramp (hue kept, only brightness stepped)
//   palette   shadows lean cool (violet by day, deep blue at night), lit parts take the colour of the light
//   layers    the further off, the flatter and more fully stepped, so far ridges read as flat layers
//   lines     where something stands in front of something much further off (a ridge on the sky, a tree
//             on a far slope) its edge is drawn in a darker shade of itself, fading with distance
//   paper     a faint grain, as if painted on paper
//
// Switch: `enabled`. Settings: `settings` (read every frame).
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { atmos } from './atmosphere.js';

export class PaintPass extends Pass {
  /** depth: () => the scene's depth texture (log depth). */
  constructor(camera, depth) {
    super();
    this.camera = camera; this.depth = depth;
    this.settings = { brush: 1, bands: 0.6, palette: 1, lines: 1, paper: 1 };
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        tColor: { value: null }, tDepth: { value: null },
        uInvProj: { value: new THREE.Matrix4() }, uLogFar: { value: 1 }, uSize: { value: new THREE.Vector2(1, 1) },
        uBrush: { value: 1 }, uBands: { value: 0.6 }, uPalette: { value: 1 }, uLines: { value: 1 }, uPaper: { value: 1 },
        uSunColor: atmos.uSunColor, uNight: atmos.uNight, uZenith: atmos.uZenith,
      },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform sampler2D tColor; uniform highp sampler2D tDepth;
        uniform mat4 uInvProj; uniform float uLogFar; uniform vec2 uSize;
        uniform float uBrush, uBands, uPalette, uLines, uPaper, uNight;
        uniform vec3 uSunColor, uZenith;
        varying vec2 vUv;

        float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
        // distance along the view axis (m); the sky very far
        float viewZ(vec2 uv) {
          float d = texture2D(tDepth, uv).x;
          return d >= 1.0 ? 1e6 : exp2(d * uLogFar) - 1.0;
        }
        float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float vnoise(vec2 p) {
          vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
        }

        void main() {
          vec2 px = 1.0 / uSize;
          float zc = viewZ(vUv);
          float farness = smoothstep(150.0, 2500.0, zc);            // 0 near, 1 for the far ridges (and sky)

          // ---- brush: eight overlapping wedges of a disc, each weighted by how even it is
          float spread = clamp(uSize.y / 720.0, 0.75, 2.0) * uBrush;
          vec3 orig = texture2D(tColor, vUv).rgb;
          vec3 col = orig;
          if (uBrush > 0.0) {
            vec3 m[8], s[8]; float wn[8];
            for (int k = 0; k < 8; k++) { m[k] = orig; s[k] = orig * orig; wn[k] = 1.0; }
            for (int r = 1; r <= 3; r++) for (int a = 0; a < 16; a++) {
              float ang = (float(a) + 0.5 * float(r & 1)) * 0.3926991, rad = float(r) * spread;
              vec2 dir = vec2(cos(ang), sin(ang));
              vec3 c = texture2D(tColor, vUv + dir * rad * px).rgb, c2 = c * c;
              float g = exp(-float(r * r) / 8.0);
              for (int k = 0; k < 8; k++) {
                float th = float(k) * 0.7853982;
                float w = max(dot(dir, vec2(cos(th), sin(th))), 0.0);
                w = w * w * w * g;                     // smooth, overlapping wedges
                m[k] += c * w; s[k] += c2 * w; wn[k] += w;
              }
            }
            vec3 acc = vec3(0.0); float wsum = 0.0;
            for (int k = 0; k < 8; k++) {
              vec3 mk = m[k] / wn[k];
              float v = max(dot(s[k] / wn[k] - mk * mk, vec3(1.0)), 0.0);
              float w = 1.0 / pow(2e-4 + v, 2.0);
              acc += mk * w; wsum += w;
            }
            col = acc / wsum;
          }

          // ---- bands: brightness in soft steps, more fully stepped with distance (flat far layers)
          float L = luma(col);
          float steps = 5.0;
          float x = pow(max(L, 0.0), 0.8) * steps, fx = fract(x);
          float Lq = pow((floor(x) + smoothstep(0.32, 0.68, fx)) / steps, 1.25);
          float bandMix = clamp(uBands + 0.35 * farness, 0.0, 1.0) * step(0.001, uBands);
          col *= mix(L, Lq, bandMix) / max(L, 1e-3);

          // ---- palette: cool shade, lit parts in the light's own colour; a little richer overall
          float Lb = luma(col);
          vec3 light = uSunColor / max(max(uSunColor.r, max(uSunColor.g, uSunColor.b)), 1e-3);
          float sky = step(1e5, zc);
          vec3 lo = mix(vec3(0.9, 0.95, 1.04), vec3(0.78, 0.84, 1.2), uNight);
          vec3 hi = mix(vec3(1.0), light, 0.22 * (1.0 - sky));
          vec3 graded = col * mix(lo, hi, smoothstep(0.12, 0.7, Lb));
          // richer colour where there is colour (greys stay grey: boosted, the sky's faint blue in them
          // turns gravel lavender); far land a little greyer
          float chroma = max(graded.r, max(graded.g, graded.b)) - min(graded.r, min(graded.g, graded.b));
          float sat = 1.0 + 0.4 * smoothstep(0.04, 0.2, chroma) - 0.3 * farness * (1.0 - sky);
          graded = mix(vec3(luma(graded)), graded, sat);
          graded = clamp(graded, 0.0, 1.0);
          graded = mix(graded, graded * graded * (3.0 - 2.0 * graded), 0.35);           // a touch more contrast, as in print
          col = mix(col, graded, uPalette);

          // ---- lines: this pixel is the near side of a big jump in distance
          if (uLines > 0.0 && zc < 1e5) {
            float jump = 0.0;
            float o = clamp(uSize.y / 900.0, 1.0, 2.0);
            vec2 d4[8] = vec2[](vec2(1, 0), vec2(-1, 0), vec2(0, 1), vec2(0, -1), vec2(0.7, 0.7), vec2(-0.7, 0.7), vec2(0.7, -0.7), vec2(-0.7, -0.7));
            // a solid edge only: the far side at least a few pixels wide, the near side too (not the
            // gaps between leaves, nor a single twig)
            for (int k = 0; k < 8; k++) {
              vec2 dk = d4[k] * px * o;
              float j = min(log2(viewZ(vUv + dk) / zc), log2(viewZ(vUv + dk * 2.5) / zc));
              j = min(j, 0.35 - abs(log2(viewZ(vUv - dk) / zc)) * 3.0 + j);
              jump = max(jump, j);
            }
            // close by only a big jump counts (a bush on the sky, not leaf over leaf)
            float t0 = mix(1.0, 0.3, smoothstep(60.0, 500.0, zc));
            float line = smoothstep(t0, t0 + 0.4, jump);
            line *= smoothstep(1.5, 6.0, zc) * (1.0 - 0.75 * smoothstep(600.0, 6000.0, zc));   // not on grass at your feet; fading far off
            col = mix(col, col * mix(vec3(0.3, 0.3, 0.42), vec3(0.25, 0.27, 0.45), uNight), line * uLines);
          }

          // ---- paper: fine grain and soft blotches of more and less paint
          vec2 fc = gl_FragCoord.xy;
          float grain = vnoise(fc * 0.7) - 0.5;
          float blot = vnoise(fc / 90.0) * 0.6 + vnoise(fc / 23.0) * 0.4 - 0.5;
          col *= 1.0 + uPaper * (grain * 0.05 + blot * 0.06);

          gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
        }`,
      depthTest: false, depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.material);
  }

  setSize(w, h) { this.material.uniforms.uSize.value.set(w, h); }

  render(renderer, writeBuffer, readBuffer) {
    const u = this.material.uniforms, s = this.settings;
    u.tColor.value = readBuffer.texture;
    u.tDepth.value = this.depth();
    u.uInvProj.value.copy(this.camera.projectionMatrixInverse);
    u.uLogFar.value = Math.log2(this.camera.far + 1);
    u.uBrush.value = s.brush; u.uBands.value = s.bands; u.uPalette.value = s.palette; u.uLines.value = s.lines; u.uPaper.value = s.paper;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }

  dispose() { this.material.dispose(); this.quad.dispose(); }
}
