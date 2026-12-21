// Rings and froth on the water where something breaks it: a swimmer's hands and feet, someone wading. The sea and the
// fresh water both work them out in their own shaders, so they lie on the waves, bend what the water reflects, and cost
// nothing while nobody is in the water (each pixel first checks whether it's near any).
import { atmos } from './atmosphere.js';

const MOST = 24;                // rings at once; the faintest makes way for a new one
const LASTS = 3.6;              // s

export const rippleUniforms = {
  uRings: { value: Array.from({ length: MOST }, () => [0, 0, 0, 0]).flat() },      // x, z, when it began, how strong
  uRingN: { value: 0 },
  uRingBox: { value: [0, 0, 0] },                                                  // x, z and radius of a circle round them all
};

const rings = [];

/** Something has broken the water at (x, z). strong: 1 is a hand going in at a crawl. */
export function ring(x, z, strong = 1) {
  if (rings.length >= MOST) {
    const t = atmos.uTime.value, left = (r) => r[3] * (1 - (t - r[2]) / LASTS);
    rings.splice(rings.reduce((a, r, i) => (left(r) < left(rings[a]) ? i : a), 0), 1);
  }
  rings.push([x, z, atmos.uTime.value, strong]);
}

/** Every frame. */
export function updateRings() {
  const t = atmos.uTime.value, u = rippleUniforms;
  for (let i = rings.length - 1; i >= 0; i--) if (t - rings[i][2] > LASTS || t < rings[i][2]) rings.splice(i, 1);
  u.uRingN.value = rings.length;
  if (!rings.length) return;
  let x = 0, z = 0, r = 0;
  for (const q of rings) { x += q[0] / rings.length; z += q[1] / rings.length; }
  rings.forEach((q, i) => { u.uRings.value.splice(i * 4, 4, ...q); r = Math.max(r, Math.hypot(q[0] - x, q[1] - z)); });
  u.uRingBox.value = [x, z, r + 4.5];
}

export const RIPPLE_GLSL = /* glsl */ `
  uniform vec4 uRings[${MOST}]; uniform int uRingN; uniform vec3 uRingBox;
  // xy: how the rings tilt the surface at xz; z: froth, 0..1
  vec3 ripplesAt(vec2 xz, float t) {
    vec3 o = vec3(0.0);
    if (uRingN == 0 || distance(xz, uRingBox.xy) > uRingBox.z) return o;
    for (int i = 0; i < ${MOST}; i++) {
      if (i >= uRingN) break;
      vec4 q = uRings[i];
      vec2 to = xz - q.xy;
      float age = t - q.z, d = length(to);
      if (d > 0.5 + 1.15 * age) continue;
      float gone = 1.0 - smoothstep(${(LASTS * 0.35).toFixed(2)}, ${LASTS.toFixed(2)}, age);
      float w = 0.16 + 0.24 * age, off = (d - 0.72 * age) / w;                  // a few crests travelling out together, spreading
      float wave = cos((d - 0.95 * age) * 6.2831853 / (0.30 + 0.07 * age)) * exp(-off * off) * gone * smoothstep(0.0, 0.1, d);
      o.xy += to / max(d, 0.02) * wave * q.w * 0.42 / (1.0 + 0.8 * age);
      o.z += q.w * (1.0 - smoothstep(0.05, 0.24 + 0.34 * age, d)) * exp(-age * 1.5);
    }
    return vec3(o.xy / (1.0 + 1.6 * length(o.xy)), min(o.z, 1.0));        // (many at once pile up no steeper than water can)
  }`;
