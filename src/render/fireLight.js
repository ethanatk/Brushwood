// The light campfires, and the headlights of ATVs, throw on the world around them: on every material that takes the sun's shadows
// (main.js, `shadowed`), from the nearest few fires, with shadows from the nearest one.
//
// Not three's own PointLight: its shadows would redraw every tree on the island six times a frame,
// and adding or losing a light rebuilds every shader. This is one loop that costs nothing with no fire
// about. The shadows come from a small scene of their own: the ring's stones, the trunks and boulders
// close by, and the other players. The light flickers and shifts a little, so the shadows dance.
import * as THREE from 'three';

export const LIT = 4;                   // fires that light the ground, at most
export const LAMPS = 3;                 // ATVs whose headlights are seen on the ground, at most
export const REACH = 26;                // m the light carries
const SHADOW_FROM = 45;                 // m: the camera any further off, and nobody could see the shadows

export const fireUniforms = {
  uFireCount: { value: 0 },
  uFireAt: { value: Array.from({ length: LIT }, () => new THREE.Vector4()) },      // in view space; w: how bright
  uFireColor: { value: new THREE.Color(1.0, 0.42, 0.115) },
  uFireShade: { value: null },                                                      // distance to what blocks fire 0's light
  uFireShadeOn: { value: 0 },
  uFireToWorld: { value: new THREE.Matrix3() },
  uFireTurn: { value: 0 },
  uLampCount: { value: 0 },
  uLampAt: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4()) },    // in view space; w: how bright
  uLampDir: { value: Array.from({ length: LAMPS }, () => new THREE.Vector3()) },
};

const PARS = /* glsl */ `
  #ifndef FIRE_SKIN
    #define FIRE_SKIN 0.05      // m: how close behind its own surface a thing doesn't shade itself
  #endif
  uniform int uLampCount; uniform vec4 uLampAt[${LAMPS}]; uniform vec3 uLampDir[${LAMPS}];
  uniform int uFireCount; uniform vec4 uFireAt[${LIT}]; uniform vec3 uFireColor;
  uniform highp samplerCube uFireShade; uniform float uFireShadeOn, uFireTurn; uniform mat3 uFireToWorld;
  // how much of fire 0's light gets here. The flames are wide, so shadows soften as they lengthen.
  float fireShade(vec3 toLight, float d) {
    vec3 dir = -(uFireToWorld * toLight) / d, u = normalize(abs(dir.y) < 0.9 ? cross(dir, vec3(0.0, 1.0, 0.0)) : vec3(1.0, 0.0, 0.0)), v = cross(dir, u);
    float a = 6.2832 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uFireTurn), lit = 0.0;
    for (int i = 0; i < 6; i++) {
      float r = 0.045 * sqrt((float(i) + 0.5) / 6.0), t = a + float(i) * 2.39996;
      float block = textureCube(uFireShade, dir + (u * cos(t) + v * sin(t)) * r).r;
      lit += step(d - FIRE_SKIN - 0.02 * d, block);
    }
    return lit / 6.0;
  }`;

const LIGHT = /* glsl */ `
  #ifdef AFTER_SUN              // a material's own say about the sun's light, before the fires add theirs
    AFTER_SUN
  #endif
  for (int i = 0; i < ${LIT}; i++) {
    if (i >= uFireCount) break;
    vec3 toFire = uFireAt[i].xyz - geometryPosition;
    float d2 = dot(toFire, toFire);
    if (d2 > ${(REACH * REACH).toFixed(1)} || uFireAt[i].w <= 0.0) continue;
    float d = sqrt(d2), edge = 1.0 - d2 / ${(REACH * REACH).toFixed(1)};
    vec3 glow = uFireColor * (uFireAt[i].w * edge * edge / (0.5 * d2 + 2.0));
    float shade = i == 0 && uFireShadeOn > 0.5 ? fireShade(toFire, d) : 1.0;
    directLight.direction = toFire / d;
    directLight.color = glow * shade;
    directLight.visible = true;
    vec3 fireN = normalize(geometryNormal + 0.5 * directLight.direction);       // the flames are wide: their light wraps round small bumps
    RE_Direct(directLight, geometryPosition, fireN, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
    reflectedLight.indirectDiffuse += glow * 0.1 * BRDF_Lambert(material.diffuseColor);     // what the ground and the air send back
  }
  for (int i = 0; i < ${LAMPS}; i++) {
    if (i >= uLampCount) break;
    vec3 toLamp = uLampAt[i].xyz - geometryPosition;
    float d2 = dot(toLamp, toLamp);
    if (d2 > 8100.0) continue;
    float d = sqrt(d2), along = -dot(toLamp, uLampDir[i]) / max(d, 1e-3);
    float beam = 0.22 * smoothstep(0.55, 0.9, along) + 0.78 * smoothstep(0.90, 0.985, along);       // a wide spill round a tight beam
    if (beam <= 0.0) continue;
    directLight.direction = toLamp / d;
    directLight.color = vec3(1.0, 0.9, 0.74) * (uLampAt[i].w * beam * smoothstep(8100.0, 2500.0, d2) / (0.3 * d2 + 100.0));
    directLight.visible = true;
    RE_Direct(directLight, geometryPosition, normalize(geometryNormal + 0.25 * directLight.direction), geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
  }`;

/** Let campfires light a material. Call with its shader, after anything else that changes it. */
export function takeFirelight(shader) {
  if (shader.uniforms.uFireCount || !shader.fragmentShader.includes('#include <lights_fragment_begin>')) return;   // done already (trees share materials), or nothing to light
  Object.assign(shader.uniforms, fireUniforms);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>\n${PARS}`)
    .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>\n${LIGHT}`);
}

/** What stands in the way of the nearest fire's light, drawn all round it into a cube. */
export class FireShadows {
  /** stones: the ring's geometry; flora, snags, people(): trunks and boulders, dead trees, and whatever moves (the other
   *  players' figures, the canvas of tents) */
  constructor(renderer, stones, flora, people, snags) {
    Object.assign(this, { renderer, flora, people, snags });
    this.target = new THREE.WebGLCubeRenderTarget(512, { type: THREE.HalfFloatType, format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
    this.eye = new THREE.CubeCamera(0.12, REACH, this.target);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(1000, 1000, 1000);
    this.material = new THREE.ShaderMaterial({
      uniforms: { uFrom: { value: new THREE.Vector3() } }, side: THREE.DoubleSide,
      vertexShader: `#include <common>
        #include <skinning_pars_vertex>
        varying vec3 vAt;
        void main() {
          vec3 transformed = position;
          #include <skinbase_vertex>
          #include <skinning_vertex>
          vec4 p = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            p = instanceMatrix * p;
          #endif
          p = modelMatrix * p; vAt = p.xyz; gl_Position = projectionMatrix * viewMatrix * p;
        }`,
      fragmentShader: 'uniform vec3 uFrom; varying vec3 vAt; void main() { gl_FragColor = vec4(distance(vAt, uFrom), 0.0, 0.0, 1.0); }',
    });
    this.scene.overrideMaterial = this.material;
    this.ring = new THREE.Mesh(stones, this.material);
    this.ring.matrixAutoUpdate = false;
    this.near = [];                                   // trunks and boulders, gathered when the fire or the trees change
    this.players = new THREE.Object3D();              // borrows the figures without taking them from the main scene
    this.players.matrixAutoUpdate = false;
    this.scene.add(this.ring, this.players);
    this.at = null;
    fireUniforms.uFireShade.value = this.target.texture;
  }

  gather(x, z) {
    for (const m of this.near) { this.scene.remove(m); m.dispose(); }
    this.near = [];
    const within = (set, geometry, stride, far, most, kind) => {
      const found = [];
      if (set === 'snags') this.snags.around(x, z, far).forEach((t) => { if (t.look === kind.look && this.snags.felling.down.has(t.id) <= kind.stump) found.push([Math.hypot(t.x - x, t.z - z), t.x, t.y, t.z, t.scale, t.rot]); });
      else      for (const s of this.flora.scatter.values()) {
        if (s === 'asked') continue;
        const A = s[set];
        for (let t = 0; t < A.length; t += stride) {
          const d = Math.hypot(A[t] - x, A[t + 2] - z);
          if (A[t + 5] === kind && d < far) found.push([d, A[t], A[t + 1], A[t + 2], A[t + 3], A[t + 4]]);
        }
      }
      if (!found.length) return;
      found.sort((a, b) => a[0] - b[0]).splice(most);
      const m = new THREE.InstancedMesh(geometry, this.material, found.length), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), M = new THREE.Matrix4();
      found.forEach(([, px, py, pz, s, r], i) => m.setMatrixAt(i, M.compose(new THREE.Vector3(px, py, pz), q.setFromAxisAngle(up, r), new THREE.Vector3(s, s, s))));
      m.frustumCulled = false;
      this.near.push(m); this.scene.add(m);
    };
    this.flora.species.forEach((sp, k) => within('trees', sp.bark.geometry, 6, 18, 14, k));
    this.flora.rocks.forEach((r, k) => within('rocks', r.geometry, 6, 14, 10, k));
    for (let look = 0; look < 3; look++) {
      within('snags', this.snags.geo[`stump_${look}`], 0, 18, 8, { look, stump: true });
      within('snags', this.snags.geo[`top_${look}`], 0, 18, 8, { look, stump: false });
    }
  }

  /** fire: the nearest lit one, { light (where its light is), matrix (the ring's), x, z }, or null. */
  update(fire, camera, time) {
    const on = !!fire && fire.light.distanceTo(camera.position) < SHADOW_FROM && this.renderer.shadowMap.enabled;
    fireUniforms.uFireShadeOn.value = on ? 1 : 0;
    if (!on) return;
    const key = `${fire.x},${fire.z}`;
    if (this.at !== key || time > this.again) { this.at = key; this.again = time + 4; this.gather(fire.x, fire.z); }
    fireUniforms.uFireTurn.value = (fireUniforms.uFireTurn.value + 0.618034) % 1;     // a new pattern each frame, for TAA to average
    this.ring.matrix.copy(fire.matrix); this.ring.matrixWorld.copy(fire.matrix);
    this.players.children = this.people();
    this.eye.position.copy(fire.light);
    this.material.uniforms.uFrom.value.copy(fire.light);
    this.eye.update(this.renderer, this.scene);
    this.players.children = [];
  }
}
