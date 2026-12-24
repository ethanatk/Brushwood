// The light campfires, the headlights of ATVs, flashlights, and once in a blue moon a saucer (ufoView.js) throw on the world around them: on every material that takes the sun's shadows
// (main.js, `shadowed`), from the nearest few fires, with shadows from the nearest one.
//
// Not three's own PointLight: its shadows would redraw every tree on the island six times a frame,
// and adding or losing a light rebuilds every shader. This is one loop that costs nothing with no fire
// about. The shadows come from a small scene of their own: the ring's stones, the trunks and boulders
// close by, and the other players. The light flickers and shifts a little, so the shadows dance.
import * as THREE from 'three';
import { CAVE_GLSL, caveUniforms } from './caveDark.js';

export const LIT = 4;                   // fires that light the ground, at most
export const LAMPS = 6;                 // headlights and flashlights seen on the ground, at most
export const REACH = 26;                // m the light carries
/** The saucer's beam: its color, how wide it is at the hatch (m), and how much wider for every meter down. */
export const SHIP_COLOR = [0.26, 1.0, 0.86], BEAM_AT = 1.55, BEAM_OUT = 0.085;
const SHADOW_FROM = 45;                 // m: the camera any further off, and nobody could see the shadows

export const fireUniforms = {
  uFireCount: { value: 0 },
  uFireAt: { value: Array.from({ length: LIT }, () => new THREE.Vector4()) },      // in view space; w: how bright
  uFireIn: { value: new Float32Array(LIT) },                                        // 1: it burns in a cave, and lights nothing outside; 0: the other way round
  uLampIn: { value: new Float32Array(LAMPS) },                                      // 1: that lamp is in a cave, past its mouth
  uSoot: { value: Array.from({ length: LIT }, () => new THREE.Vector4(0, -1e5, 0, 0)) },      // those in caves, in the world; w: how sooty the rock is round them
  uFireColor: { value: new THREE.Color(1.0, 0.42, 0.115) },
  uFireShade: { value: null },                                                      // distance to what blocks fire 0's light
  uFireShadeOn: { value: 0 },
  uFireToWorld: { value: new THREE.Matrix3() },
  uFireTurn: { value: 0 },
  uLampCount: { value: 0 },
  uLampAt: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4()) },    // in view space; w: how bright
  uLampDir: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4()) },    // w: 0 a headlight, 1 a flashlight
  uShipAt: { value: new THREE.Vector4() },                                         // the hatch of the saucer, in view space; w: how bright (0: it isn't here)
  uShipDown: { value: new THREE.Vector3(0, -1, 0) },                               // straight down, in view space
  uShipLong: { value: 1 },                                                         // m from the hatch to the ground
  uShipBeam: { value: 0 },                                                         // its beam, 0..1
  uShipColor: { value: new THREE.Color(...SHIP_COLOR) },
};

const PARS = /* glsl */ `
  #ifndef FIRE_SKIN
    #define FIRE_SKIN 0.05      // m: how close behind its own surface a thing doesn't shade itself
  #endif
  uniform vec4 uShipAt; uniform vec3 uShipDown, uShipColor; uniform float uShipBeam, uShipLong;
  uniform int uLampCount; uniform vec4 uLampAt[${LAMPS}]; uniform vec4 uLampDir[${LAMPS}];
  uniform int uFireCount; uniform vec4 uFireAt[${LIT}]; uniform float uFireIn[${LIT}]; uniform vec3 uFireColor;
  uniform highp samplerCube uFireShade; uniform float uFireShadeOn, uFireTurn; uniform mat3 uFireToWorld;
  ${CAVE_GLSL}
  uniform float uLampIn[${LAMPS}];
  // how much of lamp i's light gets to \`at\` (in view space, as its place is), where there's that much of the day: between the inside
  // of a cave and the land there's only the way through its mouth, and none through the hill
  float lampLets(int i, vec3 at, float day) {
    if (uCave.w < 0.5 && uLampIn[i] < 0.5) return 1.0;
    float inHere = 1.0 - smoothstep(0.03, 0.13, day), apart = uLampIn[i] > 0.5 ? 1.0 - inHere : inHere;
    if (apart <= 0.0) return 1.0;
    if (uCave.w < 0.5) return 0.0;
    vec3 a = cameraPosition + uLampAt[i].xyz * mat3(viewMatrix) - uCave.xyz, b = cameraPosition + at * mat3(viewMatrix) - uCave.xyz;
    float ua = a.x * uCaveDir.x - a.z * uCaveDir.y - 2.0, ub = b.x * uCaveDir.x - b.z * uCaveDir.y - 2.0, gets = ua < 0.0 && ub < 0.0 ? 1.0 : 0.0;
    if (ua * ub < 0.0) {                       // where the light would cross the back of the mouth
      vec3 c = mix(a, b, ua / (ua - ub)); float v = abs(c.x * uCaveDir.y + c.z * uCaveDir.x);
      gets = smoothstep(3.2, 2.6, v) * smoothstep(-1.6, -1.0, c.y) * smoothstep(4.5, 3.9, c.y);
    }
    return mix(1.0, gets, apart);
  }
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
  // in a cave neither the sun nor the sky's light comes far
  #ifdef CAVE_ROCK
    float dayHere = CAVE_ROCK;
  #else
    float dayHere = uCave.w < 0.5 ? 1.0 : caveDay(cameraPosition + geometryPosition * mat3(viewMatrix));
  #endif
  if (dayHere < 1.0) {
    reflectedLight.directDiffuse *= dayHere; reflectedLight.directSpecular *= dayHere;
    #ifdef RE_IndirectDiffuse
      irradiance = irradiance * dayHere + uCaveDim * (1.0 - dayHere);
    #endif
  }
  for (int i = 0; i < ${LIT}; i++) {
    if (i >= uFireCount) break;
    vec3 toFire = uFireAt[i].xyz - geometryPosition;
    float d2 = dot(toFire, toFire);
    if (d2 > ${(REACH * REACH).toFixed(1)} || uFireAt[i].w <= 0.0) continue;
    float d = sqrt(d2), edge = 1.0 - d2 / ${(REACH * REACH).toFixed(1)};
    float lets = uFireIn[i] > 0.5 ? 1.0 - smoothstep(0.35, 1.0, dayHere) : smoothstep(0.0, 0.12, dayHere);      // (through a cave's mouth, but not its rock)
    if (lets <= 0.0) continue;
    vec3 glow = uFireColor * (lets * uFireAt[i].w * edge * edge / (0.5 * d2 + 2.0));
    float shade = i == 0 && uFireShadeOn > 0.5 ? fireShade(toFire, d) : 1.0;
    directLight.direction = toFire / d;
    directLight.color = glow * shade;
    directLight.visible = true;
    vec3 fireN = normalize(geometryNormal + 0.5 * directLight.direction);       // the flames are wide: their light wraps round small bumps
    RE_Direct(directLight, geometryPosition, fireN, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
    reflectedLight.indirectDiffuse += glow * 0.1 * BRDF_Lambert(material.diffuseColor);     // what the ground and the air send back
    if (uFireIn[i] > 0.5) reflectedLight.indirectDiffuse += vec3(1.0, 0.52, 0.22) * (lets * uFireAt[i].w * edge * edge * 0.045 / (1.0 + d2 / 40.0)) * BRDF_Lambert(material.diffuseColor);      // …and the rock all round
  }
  for (int i = 0; i < ${LAMPS}; i++) {
    if (i >= uLampCount) break;
    vec3 toLamp = uLampAt[i].xyz - geometryPosition;
    float d2 = dot(toLamp, toLamp);
    if (d2 > 8100.0) continue;
    float lets = lampLets(i, geometryPosition, dayHere);
    if (lets <= 0.0) continue;
    float d = sqrt(d2);
    #ifdef LAMP_CLOSE           // a pale thing held up in one's own light: a fish
      lets *= mix(0.28, 1.0, smoothstep(2.0, 9.0, d));
    #endif
    float along = -dot(toLamp, uLampDir[i].xyz) / max(d, 1e-3);
    bool hand = uLampDir[i].w > 0.5;
    float beam = hand ? 0.10 * smoothstep(0.76, 0.90, along) + 0.90 * smoothstep(0.945, 0.984, along)      // a round spot, with a faint ring of spill
      : 0.22 * smoothstep(0.55, 0.9, along) + 0.78 * smoothstep(0.90, 0.985, along);       // a wide spill round a tight beam
    #ifdef CAVE_ROCK            // rock all round throws some of it back
      reflectedLight.indirectDiffuse += vec3(1.0, 0.88, 0.70) * (lets * uLampAt[i].w * (1.0 - dayHere) * (hand ? 0.007 : 0.02) / (1.0 + d2 / 45.0)) * BRDF_Lambert(material.diffuseColor);
    #endif
    if (beam <= 0.0) continue;
    directLight.direction = toLamp / d;
    directLight.color = vec3(1.0, 0.9, 0.74) * (lets * uLampAt[i].w * beam * smoothstep(8100.0, 2500.0, d2) / (hand ? 0.35 * d2 + 30.0 : 0.3 * d2 + 100.0));
    directLight.visible = true;
    RE_Direct(directLight, geometryPosition, normalize(geometryNormal + 0.25 * directLight.direction), geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
  }
  if (uShipAt.w > 0.0) {
    vec3 toShip = uShipAt.xyz - geometryPosition;
    float d2 = dot(toShip, toShip), below = -dot(toShip, uShipDown);
    if (below > 0.0 && d2 < 40000.0) {
      float off = length(toShip + uShipDown * below), wide = ${BEAM_AT.toFixed(3)} + ${BEAM_OUT.toFixed(3)} * below, out_ = max(off - wide, 0.0);
      float beam = uShipBeam * smoothstep(wide, wide * 0.72, off) * mix(0.12, 1.0, smoothstep(uShipLong - 5.0, uShipLong - 2.0, below));      // whoever hangs in it is to stand out dark
      float soft = smoothstep(40000.0, 10000.0, d2) * below / sqrt(d2) / (1.0 + d2 / 700.0);       // its lamps, all round
      directLight.direction = toShip / sqrt(d2);
      directLight.color = uShipColor * uShipAt.w * (2.6 * beam + 1.7 * soft);
      directLight.visible = true;
      RE_Direct(directLight, geometryPosition, normalize(geometryNormal + 0.4 * directLight.direction), geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
      reflectedLight.indirectDiffuse += uShipColor * uShipAt.w * (0.7 * beam + 0.16 * uShipBeam * exp(-out_ / 5.0)) * BRDF_Lambert(material.diffuseColor);     // the glow of the beam, and of the ground in it
    }
  }`;

const SKY = /* glsl */ `
  if (dayHere < 1.0) {
    #if defined( USE_ENVMAP ) && defined( RE_IndirectDiffuse )
      iblIrradiance *= dayHere;
    #endif
    #if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
      radiance *= dayHere;
    #endif
  }`;

/** Let campfires light a material. Call with its shader, after anything else that changes it. */
export function takeFirelight(shader) {
  if (shader.uniforms.uFireCount || !shader.fragmentShader.includes('#include <lights_fragment_begin>')) return;   // done already (trees share materials), or nothing to light
  Object.assign(shader.uniforms, fireUniforms, caveUniforms);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>\n${PARS}`)
    .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>\n${LIGHT}`)
    .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>\n${SKY}`);
}

/** The lamps shining this frame: { far (m from the camera), at, dir (in the world), power, hand: a flashlight }. The nearest are seen. */
export function aimLamps(lamps, camera, caves = null) {
  const near = lamps.sort((p, q) => p.far - q.far).slice(0, LAMPS), U = fireUniforms, v = new THREE.Vector3();
  U.uLampCount.value = near.length;
  near.forEach(({ at, dir, power, hand }, k) => {
    v.copy(at).applyMatrix4(camera.matrixWorldInverse); U.uLampAt.value[k].set(v.x, v.y, v.z, power);
    const u = caves?.under(at.x, at.y, at.z), L = u?.c.lay;
    U.uLampIn.value[k] = u && (at.x - L.ox) * L.cos - (at.z - L.oz) * L.sin > 2 && caves.inside(at.x, at.y, at.z, u) ? 1 : 0;
    v.copy(dir).transformDirection(camera.matrixWorldInverse); U.uLampDir.value[k].set(v.x, v.y, v.z, hand ? 1 : 0);
  });
}

/** What stands in the way of the nearest fire's light, drawn all round it into a cube. */
export class FireShadows {
  caves = null;                         // the CaveView, once there are caves
  /** stones: the ring's geometry; flora, snags, people(): trunks and boulders, dead trees, and whatever moves (the other
   *  players' figures, the canvas of tents) */
  constructor(renderer, stones, flora, people, snags) {
    Object.assign(this, { renderer, flora, people, snags });
    this.target = new THREE.WebGLCubeRenderTarget(512, { type: THREE.HalfFloatType, format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
    this.eye = new THREE.CubeCamera(0.12, REACH, this.target);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(1000, 1000, 1000);
    this.material = new THREE.ShaderMaterial({
      uniforms: { uFrom: { value: new THREE.Vector3() } }, side: THREE.DoubleSide, defaultAttributeValues: { aCave: [0, 0] },
      vertexShader: `#include <common>
        #include <skinning_pars_vertex>
        attribute vec2 aCave; varying vec3 vAt; varying float vRock;
        void main() {
          vRock = aCave.x + aCave.y;             // only a cave's rock has it
          vec3 transformed = position;
          #include <skinbase_vertex>
          #include <skinning_vertex>
          vec4 p = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            p = instanceMatrix * p;
          #endif
          p = modelMatrix * p; vAt = p.xyz; gl_Position = projectionMatrix * viewMatrix * p;
        }`,
      // a cave's rock is a skin round its air: it's the far side of that, seen from the next passage, that stands in the way
      fragmentShader: 'uniform vec3 uFrom; varying vec3 vAt; varying float vRock; void main() { if (vRock > 0.0 && gl_FrontFacing) discard; gl_FragColor = vec4(distance(vAt, uFrom), 0.0, 0.0, 1.0); }',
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

  /** cave: the one the fire is in, or null. */
  gather(x, z, cave) {
    for (const m of this.near) { this.scene.remove(m); m.dispose?.(); }
    this.near = [];
    if (cave) { this.near = this.caves.rockAbout(cave, x, z, REACH, this.material); if (this.near.length) this.scene.add(...this.near); return; }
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
    if (this.at !== key || time > this.again) { this.at = key; this.again = time + 4; this.gather(fire.x, fire.z, fire.cave); }
    fireUniforms.uFireTurn.value = (fireUniforms.uFireTurn.value + 0.618034) % 1;     // a new pattern each frame, for TAA to average
    this.ring.matrix.copy(fire.matrix); this.ring.matrixWorld.copy(fire.matrix);
    this.players.children = this.people();
    this.eye.position.copy(fire.light);
    this.material.uniforms.uFrom.value.copy(fire.light);
    this.eye.update(this.renderer, this.scene);
    this.players.children = [];
  }
}
