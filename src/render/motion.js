// Motion vectors for temporal anti-aliasing (taa.js).
//
// The scene is drawn into two images at once: the picture, and how far each pixel moved on screen
// since the last frame. Only things that move by themselves need to fill in the second one: the
// swaying leaves, grass and underbrush. Everything else writes "no motion of its own" (all zeros),
// and the TAA pass works out where it was from the depth buffer and the camera's movement.
//
//   rg  the movement in screen units (0..1 across the screen), this frame minus last frame
//   a   an animal's coat adds 1 here, and a bird's black, gray or white feathers 2 (a bright small one's 3, a seal's coat 4, a squirrel's 5, an owl's feathers 6, a sea duck's 7, a mountain goat's coat 8, a sea lion's 9, a humpback's 200 and an orca's 4000, so far apart that however little of a pixel it covers, no other's number comes out); a bear's takes 1 away, and is the only one to: a - b tells which of paint.js's inks are for it
//   b   1 where a swaying plant wrote it. After multisampling this is the share of the pixel the plant
//       covers, and rg is scaled by the same share, so rg / b is the plant's own movement.
//
// Must be imported before anything is drawn: it adds the second output to three's standard materials.

import * as THREE from 'three';

/** Shared uniforms, kept up to date by TAAPass.begin(). Matrices are without the TAA nudge. */
export const motion = {
  uViewProjNow: { value: new THREE.Matrix4() },
  uViewProjPrev: { value: new THREE.Matrix4() },
  uTimePrev: { value: 0 },
};

// Every standard material writes "no motion of its own". Zero alpha too, so a see-through surface
// (blended) leaves whatever is behind it alone.
THREE.ShaderChunk.dithering_pars_fragment += '\nlayout(location = 1) out highp vec4 pc_motion;';
THREE.ShaderChunk.dithering_fragment += '\npc_motion = vec4(0.0);';

/** For a hand-written ShaderMaterial drawn into the scene: declare the output, and write zero. */
export const MOTION_OUT = 'layout(location = 1) out highp vec4 pc_motion;';
export const MOTION_NONE = 'pc_motion = vec4(0.0);';

export const MOTION_VERTEX_PARS = 'uniform mat4 uViewProjNow, uViewProjPrev; uniform float uTimePrev; varying vec4 vMotionNow, vMotionPrev;';
export const MOTION_FRAGMENT_PARS = 'varying vec4 vMotionNow, vMotionPrev;';

/** Vertex code: `now` is the object-space position as drawn, `delta` how much it differs last frame. */
export function motionVertex(now, delta) {
  return `{
    vec4 mNow = vec4(${now}, 1.0), mPrev = vec4(${now} + ${delta}, 1.0);
    #ifdef USE_INSTANCING
      mNow = instanceMatrix * mNow; mPrev = instanceMatrix * mPrev;
    #endif
    vMotionNow = uViewProjNow * (modelMatrix * mNow);
    vMotionPrev = uViewProjPrev * (modelMatrix * mPrev);
  }`;
}

/** Fragment code, after the standard output: this pixel's own movement. */
export const MOTION_WRITE = 'pc_motion = vec4((vMotionNow.xy / vMotionNow.w - vMotionPrev.xy / vMotionPrev.w) * 0.5, 1.0, 1.0);';

const MARKS = { true: '1.0', plume: '2.0', song: '3.0', seal: '4.0', squirrel: '5.0', owl: '6.0', duck: '7.0', goat: '8.0', sealion: '9.0', humpback: '200.0', orca: '4000.0', bear: '-1.0' };
/** How many whales are being drawn, of each kind, and in all (paint.js looks closer at their edges, and only then). */
export const whales = { uWhales: { value: 0 }, of: {}, count(kind, n) { this.of[kind] = n; this.uWhales.value = Object.values(this.of).reduce((a, b) => a + b, 0); } };
const CLEAR = { value: 1 };
const SEA = `
  float seaDeep = uSea - cameraPosition.y + dot(vViewPosition, viewMatrix[1].xyz);
  if (seaDeep > 0.0) {
    float seaFlat = 1.0 - clamp(dot(normalize(vViewPosition), viewMatrix[1].xyz), 0.0, 1.0);
    vec2 seaAt = gl_FragCoord.xy + 5.588238 * floor(mod(uTimePrev * 60.0, 64.0));
    if (exp(-seaDeep * uMurk * mix(0.8, 6.5, seaFlat * seaFlat * seaFlat)) < fract(52.9829189 * fract(dot(seaAt, vec2(0.06711056, 0.00583715))))) discard;
  }`;

/** For a mesh that goes about by itself (an ATV, a creature): have its material tell how the whole of it moved since the
 *  last frame, from mesh.userData.was, its matrixWorld then. Otherwise it is taken for part of the land, and smears when it
 *  keeps pace with your eyes. One material to a mesh. The matrices are worked out here rather than in the shader, which is
 *  too coarse so near the eye and so far from the island's middle. coat: is it an animal's, to be drawn in the inks for
 *  those? Then true; or 'plume' for the inks of birds that aren't brown, 'song' for the bright small ones', 'seal', 'squirrel', 'owl', 'duck', 'goat', 'sealion', 'humpback', 'orca' or 'bear'.
 *  sea: { value: how high the water stands about it }, for one that swims: what's under that is seen as through dim green water, less
 *  the deeper it is and the flatter one looks in, and isn't drawn in those inks. (Thinned out by leaving pixels away, which TAA evens
 *  out: the bed shows through as it should, and the water is drawn over both.) murk: { value: how many times as
 *  dim as that }: what a floating bird has just under the surface would look like a pale rim to it. */
export function carried(material, mesh, { coat = false, sea = null, murk = CLEAR } = {}) {
  const now = { value: new THREE.Matrix4() }, was = { value: new THREE.Matrix4() };
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uMvpNow: now, uMvpWas: was });
    if (sea) Object.assign(s.uniforms, { uSea: sea, uMurk: murk, uTimePrev: motion.uTimePrev });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform mat4 uMvpNow, uMvpWas; varying vec4 vMotionNow, vMotionPrev;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvMotionNow = uMvpNow * vec4(transformed, 1.0); vMotionPrev = uMvpWas * vec4(transformed, 1.0);');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${MOTION_FRAGMENT_PARS}${sea ? ' uniform float uSea, uMurk, uTimePrev;' : ''}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>${sea ? SEA : ''}`)
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>\n${MOTION_WRITE}${coat ? ` pc_motion.a += ${MARKS[coat]}${sea ? ' * step(seaDeep, 0.02)' : ''};` : ''}`);
  };
  material.customProgramCacheKey = () => (typeof coat === 'string' ? coat : coat ? 'coat' : 'carried') + (sea ? 'Sea' : '');
  mesh.onBeforeRender = () => {
    now.value.multiplyMatrices(motion.uViewProjNow.value, mesh.matrixWorld);
    was.value.multiplyMatrices(motion.uViewProjPrev.value, mesh.userData.was ?? mesh.matrixWorld);
  };
}
