// How much of the day gets to a spot in or about a cave: 1 out in the open, grading to 0 a little way in. Everything that is
// lit goes by it (fireLight.js), and so do the haze in the air (atmosphere.js) and the rain and snow (rainfall.js).
//
// Caves lie hundreds of meters apart, so only the nearest matters at any moment. The rock itself knows how deep it is, corner
// by corner (caveView.js); for all else, a friend, a rod, a fish, it's worked out here from where it is in the cave's frame:
// which depends on where the eyes are. From outside, one sees no further than the mouth; from deep within, whatever isn't
// out beyond the mouth is in the dark.
import * as THREE from 'three';

export const caveUniforms = {
  uCave: { value: new THREE.Vector4() },             // the nearest cave's frame: ox, oy, oz; w: 0 none near, 1 the eyes are outside or in its mouth, 2 deep inside
  uCaveDir: { value: new THREE.Vector2(1, 0) },      // …and which way it runs: cos, sin
  uCaveR: { value: 0 },                              // m round the frame's middle that the cave reaches
  uCaveDim: { value: new THREE.Color(0.030, 0.034, 0.040) },      // what there is to see by, in the dark
  uEyeDay: { value: 1 },                             // how much of the day is about the eyes
};

export const CAVE_GLSL = /* glsl */ `
  uniform vec4 uCave; uniform vec2 uCaveDir; uniform float uCaveR, uEyeDay; uniform vec3 uCaveDim;
  float caveDay(vec3 p) {
    if (uCave.w < 0.5) return 1.0;
    vec3 d = p - uCave.xyz;
    if (dot(d.xz, d.xz) > uCaveR * uCaveR) return 1.0;
    float u = d.x * uCaveDir.x - d.z * uCaveDir.y, v = abs(d.x * uCaveDir.y + d.z * uCaveDir.x), t = clamp((3.5 - u) / 9.5, 0.0, 1.0);
    if (uCave.w < 1.5) return u > -6.0 && v < 4.0 + max(u - 4.0, 0.0) && d.y < 4.6 && d.y > -14.0 ? t * t : 1.0;
    if (u < -5.0 && v < 4.2 - (u + 5.0)) return 1.0;
    return v < 4.2 && d.y > -1.5 && d.y < 4.6 ? t * t : 0.0;
  }`;

/** Every frame: caves (world/caves.js), eye: the camera's place, under: caves.under() there, or null; day: 0..1. */
export function setCave(caves, eye, under, day) {
  const U = caveUniforms, c = under?.c ?? caves?.nearby(eye.x, eye.z, 400);
  U.uEyeDay.value = day;
  if (!c) { U.uCave.value.w = 0; return; }
  const L = c.lay, u = (eye.x - L.ox) * L.cos - (eye.z - L.oz) * L.sin;
  U.uCave.value.set(L.ox, L.oy, L.oz, under && (under.e.kit.kind !== 'mouth' || u > 2) ? 2 : 1);
  U.uCaveDir.value.set(L.cos, L.sin);
  U.uCaveR.value = under ? 1e4 : c.R + 4;            // (from inside, the view out goes on past it)
}
