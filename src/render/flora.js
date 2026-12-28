// Trees, boulders and grass, placed by the workers and drawn as instances.
//   trees    full models close by; a picture of the tree (impostor, three crossed cards) further out;
//            beyond that the ground's material paints the forest as a canopy colour
//   boulders the ground's own rock material, mapped from three sides
//   ledges   and outcrops on the cliffs, of the same rock as the boulders
//   grass    clumps near the camera only, swaying, shrinking away at the edge of their range
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { atmos } from './atmosphere.js';
import { lens } from './lens.js';
import { patchGround, terrainUniforms } from './terrainMaterial.js';
import { LEDGE, Ledges, ledgesIn } from '../world/ledges.js';
import { SPECIES } from '../world/trees.js';
import { motion, MOTION_VERTEX_PARS, MOTION_FRAGMENT_PARS, MOTION_WRITE, motionVertex } from './motion.js';

const SCATTER_TILE = 128, GRASS_TILE = 24;
const NEAR = 125;                  // full trees within this distance (m)
const LENS_FAR = 520, LENS_WIDE = 0.12;       // through binoculars (lens.js), and as far out as this (m), and this far (rad) to either side of what they show
const IMP_FAR = 2600;              // impostors out to here
// Impostors cast shadows only this close. Past it a tree's shadow is a few pixels, yet drawing all
// ~50,000 distant impostors into the shadow maps cost about 3 ms a frame (measured in the forest).
const IMP_SHADOW = 400;
const ROCK_FAR = 520;
const LEDGE_NEAR = 80, LEDGE_FAR = 500;    // m: ledges on the cliffs, in full; and drawn at all
const GRASS_FAR = 48, GRASS_SPACING = 0.72;
const STEP = 3;                    // m moved before the small plants are laid again: no more, or those coming into range would pop up part grown
const FAR_STEP = 40;               // and the far trees
const ASK = 400;                   // squares of trees asked for in one frame, at most
const BRUSH_TILE = 32, BRUSH_FAR = 70;   // ferns, shrubs and young firs: near the camera only
const BRUSH = ['fern', 'shrub', 'sapling'];
const TALL_TILE = 24, TALL_FAR = 55, TALL_CAP = 16000;   // tall meadow grass, per variant

/** Why the plant shaders clamp their per-vertex values. With multisampling (MSAA), a pixel whose
 *  centre misses a thin blade or leaflet is still shaded *at the centre* if one of its samples
 *  touches it, so these values are extrapolated beyond the triangle, well past 0..1 (a fern was
 *  seen at 33). They scale brightness, so that one sample came out white, and as the plants swayed
 *  those slivers came and went: white sparks flickering all through the woods, like fireflies. */
const CLAMP_NOTE = '// clamped: multisampling extrapolates these beyond thin triangles (see CLAMP_NOTE in flora.js)';

/** Plants under an ATV are pressed flat: how far, 0..1, for one standing at p. */
const PRESS_PARS = /* glsl */ `
  uniform vec4 uPress[4]; uniform int uPressN;       // x, z, and which way it points
  float pressed(vec2 p) {
    float k = 0.0;
    for (int i = 0; i < 4; i++) {
      if (i >= uPressN) break;
      vec2 d = p - uPress[i].xy;
      k = max(k, 1.0 - smoothstep(0.75, 1.35, length(d - uPress[i].zw * clamp(dot(d, uPress[i].zw), -0.8, 0.8))));
    }
    return k;
  }`;

/** Tall meadow grass: colour from the clump's own data (vertex colours hold height, shade and
 *  blade or seed head), waves of wind rolling across the meadow, fading out at TALL_FAR. */
function tallGrassMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uTime: atmos.uTime, uWindK: floraUniforms.uWindK, uWindDir: atmos.uWindDir, uPress: floraUniforms.uPress, uPressN: floraUniforms.uPressN, uWet: terrainUniforms.uWet, uSnowCover: terrainUniforms.uSnowCover, uSunDir2: atmos.uLightDir, uSunCol2: atmos.uSunColor, uDrama: atmos.uDrama }, motion);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 color; attribute float aDry; uniform float uTime, uWindK, uSnowCover; uniform vec2 uWindDir;
        varying float vH; varying float vOcc; varying float vTint; varying float vDry; varying vec3 vTWPos;
        ${MOTION_VERTEX_PARS}
        ${PRESS_PARS}
        // gusts roll across the meadow as bands; each clump also stirs on its own
        float tallBend(float t, vec2 at, vec2 wdir) {
          float band = 0.5 + 0.5 * sin(dot(at, wdir) * 0.09 - t * 1.5);
          float stir = sin(t * 2.1 + dot(at, vec2(0.37, 0.23))) * 0.25;
          return color.r * color.r * uWindK * (0.18 + 0.55 * band * band + stir * 0.3);
        }`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
      .replace('#include <begin_vertex>', `
        vec3 ip = instanceMatrix[3].xyz;
        float d = length(ip.xz - cameraPosition.xz);
        vec3 transformed = position * (1.0 - smoothstep(${(TALL_FAR * 0.7).toFixed(1)}, ${TALL_FAR.toFixed(1)}, d));
        float flat_ = pressed(ip.xz);
        transformed.y *= (1.0 - 0.8 * uSnowCover) * (1.0 - 0.93 * flat_);
        vec2 wdir = uWindDir;
        float bend = tallBend(uTime, ip.xz, wdir) * (1.0 - flat_), bendP = tallBend(uTimePrev, ip.xz, wdir) * (1.0 - flat_);
        // the wind blows one way in the world: turn it into this clump's own frame
        mat3 tgIM = mat3(instanceMatrix);
        float sc2 = dot(tgIM[0], tgIM[0]);
        vec3 wl = transpose(tgIM) * vec3(wdir.x, 0.0, wdir.y) / sc2;
        transformed += wl * bend * 1.6;
        transformed.y -= bend * bend * 0.35 * color.r;
        vec3 swayDelta = wl * (bendP - bend) * 1.6;   // last frame, for TAA
        swayDelta.y -= (bendP * bendP - bend * bend) * 0.35 * color.r;
        vH = color.r; vOcc = color.g; vTint = color.b; vDry = aDry;`)
      .replace('#include <fog_vertex>', `#include <fog_vertex>
        vTWPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        ${motionVertex('transformed', 'swayDelta')}`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uWet, uDrama; uniform vec3 uSunDir2, uSunCol2;
        varying float vH; varying float vOcc; varying float vTint; varying float vDry; varying vec3 vTWPos;
        ${MOTION_FRAGMENT_PARS}`)
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>\n${MOTION_WRITE}`)
      .replace('#include <map_fragment>', `
        ${CLAMP_NOTE}
        float cH = clamp(vH, 0.0, 1.0), cOcc = clamp(vOcc, 0.0, 1.0), cTint = clamp(vTint, 0.0, 1.0), cDry = clamp(vDry, 0.0, 1.0);
        vec3 green = vec3(0.07, 0.125, 0.03) * (0.8 + 0.45 * cTint);
        vec3 straw = vec3(0.26, 0.21, 0.09);
        float t = smoothstep(0.15, 0.75, cH);
        vec3 g = mix(green, straw, t * (0.15 + 0.75 * cDry));
        if (cTint > 0.75) g = mix(vec3(0.12, 0.1, 0.045), vec3(0.2, 0.15, 0.08), smoothstep(0.55, 0.9, cH));   // seed stalks and heads
        diffuseColor.rgb = g * (0.4 + 0.6 * cOcc) * (1.0 - uWet * 0.3);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        // sunlight through the blades when looking toward the sun
        vec3 Vw = normalize(cameraPosition - vTWPos);
        float back = max(dot(-Vw, uSunDir2), 0.0);
        totalEmissiveRadiance += diffuseColor.rgb * uSunCol2 * (0.3 * pow(back, 4.0) + 0.25 * uDrama * pow(back, 2.5)) * cOcc;`);
  };
  m.customProgramCacheKey = () => 'tallgrass';
  return m;
}

export const floraUniforms = {
  uWindK: { value: 1 },
  uPress: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) }, uPressN: { value: 0 },      // ATVs (atvView.js): see PRESS_PARS
  uShake: { value: new THREE.Vector3(0, 0, 0) },      // a tree being knocked on (bigfootView.js): x, z, and how hard it shudders
  uHardAlpha: { value: 0 },   // 1 when the scene is drawn without multisampling (see crispAlpha)
};

const texLoader = new THREE.TextureLoader();
export function tex(name, srgb, repeat = false) {
  const t = texLoader.load(`assets/textures/${name}.png`);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Our normal maps keep x, y in red and green (blue holds height): rebuild z. */
export function rgNormals(shader) {
  shader.fragmentShader = shader.fragmentShader.replace(
    'vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;',
    'vec3 mapN; mapN.xy = texture2D( normalMap, vNormalMapUv ).xy * 2.0 - 1.0; mapN.z = sqrt(max(1.0 - dot(mapN.xy, mapN.xy), 0.0));');
}

/** Sharp alpha edges that stay full at a distance (alpha to coverage). Without multisampling there
 *  is no coverage to soften the edge with, so uHardAlpha cuts it at the halfway mark instead;
 *  otherwise the faint fringe of every leaf card would draw solid and the foliage would look fat. */
function crispAlpha(shader) {
  shader.uniforms.uHardAlpha = floraUniforms.uHardAlpha;
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform float uHardAlpha;')
    .replace('#include <alphatest_fragment>', `
      diffuseColor.a = clamp((diffuseColor.a - 0.45) / max(fwidth(diffuseColor.a), 1e-4) + 0.5, 0.0, 1.0);
      if (diffuseColor.a < mix(0.02, 0.5, uHardAlpha)) discard;`);
}

/** Shrink each instance to nothing between 75% and 100% of `far`, so nothing pops at the edge. */
export function fadeOut(shader, far) {
  if (!far) return;
  Object.assign(shader.uniforms, { uPress: floraUniforms.uPress, uPressN: floraUniforms.uPressN });
  shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${PRESS_PARS}`).replace('#include <begin_vertex>', `#include <begin_vertex>
    #ifdef USE_INSTANCING
      transformed.y *= 1.0 - 0.9 * pressed(instanceMatrix[3].xz);
      transformed *= 1.0 - smoothstep(${(far * 0.75).toFixed(1)}, ${far.toFixed(1)}, length(instanceMatrix[3].xz - cameraPosition.xz));
    #endif`);
}

/** Leaves moving in the wind. Shared by the leaves and their shadows: if the shadows were cast
 *  by leaves standing still, every leaf would slip in and out of its own shadow as it swayed,
 *  and specks of sunlight would flash on and off all through the woods. */
function foliageSway(s, withMotion = false) {
  Object.assign(s.uniforms, { uTime: atmos.uTime, uWindK: floraUniforms.uWindK, uWindDir: atmos.uWindDir, uShake: floraUniforms.uShake }, motion);
  s.vertexShader = s.vertexShader
    .replace('#include <common>', `#include <common>
      attribute vec4 color; uniform float uTime, uWindK; uniform vec3 uShake; uniform vec2 uWindDir;
      ${MOTION_VERTEX_PARS}
      vec3 foliageSwayAt(float t, vec3 ip) {
        float ph = color.b * 6.2831 + ip.x * 0.07 + ip.z * 0.05;
        float sway = sin(t * 1.1 + ph) * 0.6 + sin(t * 2.3 + ph * 1.7) * 0.25;
        vec3 o = vec3(uWindDir.x, 0.0, uWindDir.y) * 0.8 * sway * color.r * 0.35 * uWindK;
        o.y += sin(t * 4.1 + ph * 3.0) * color.r * 0.05 * uWindK;
        if (uShake.z > 0.0 && distance(ip.xz, uShake.xy) < 0.5)
          o += vec3(sin(t * 21.0 + ph), 0.6 * sin(t * 25.0 + ph * 2.0), cos(t * 18.0 + ph)) * uShake.z * (0.06 + 0.55 * color.r);
        return o;
      }`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      vec3 ip = vec3(0.0);
      #ifdef USE_INSTANCING
        ip = instanceMatrix[3].xyz;
      #endif
      vec3 swayNow = foliageSwayAt(uTime, ip);
      transformed += swayNow;
      vec3 swayDelta = foliageSwayAt(uTimePrev, ip) - swayNow;   // where it was last frame, for TAA`);
  if (withMotion) {
    s.vertexShader = s.vertexShader.replace('#include <fog_vertex>', `#include <fog_vertex>
      ${motionVertex('transformed', 'swayDelta')}`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${MOTION_FRAGMENT_PARS}`)
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>\n${MOTION_WRITE}`);
  }
}

/** What the sun sees of the leaves, for their shadows: the same cut-outs, swaying the same way. */
function foliageShadow(map, fade) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.45, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => { foliageSway(s); fadeOut(s, fade); };
  m.customProgramCacheKey = () => `foliage-shadow-${fade}`;
  return m;
}

function foliageMaterial(card, fade = 0) {
  const m = new THREE.MeshStandardMaterial({
    map: tex(`${card}_card_albedo`, true), normalMap: tex(`${card}_card_normal`, false),
    side: THREE.DoubleSide, alphaTest: 0.45, alphaToCoverage: true, roughness: 0.78, metalness: 0,
  });
  m.shadowMaterial = foliageShadow(m.map, fade);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uSunDir2: atmos.uLightDir, uSunCol2: atmos.uSunColor, uDrama: atmos.uDrama });
    foliageSway(s, true);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        varying float vOcc;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vOcc = color.g;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vOcc; uniform vec3 uSunDir2, uSunCol2; uniform float uDrama;`)
      .replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', 'float faceDirection = 1.0;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        ${CLAMP_NOTE}
        float cOcc = clamp(vOcc, 0.0, 1.0);
        diffuseColor.rgb *= 0.35 + 0.65 * cOcc;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        // light through the leaves when looking toward the sun (painterly: a canopy that glows,
        // wider and stronger, the outer leaves most)
        vec3 Vw = normalize(cameraPosition - vWorldPosT);
        float back = max(dot(-Vw, uSunDir2), 0.0);
        totalEmissiveRadiance += diffuseColor.rgb * uSunCol2 * (0.22 * pow(back, 3.0) + 0.3 * uDrama * pow(back, 2.5)) * cOcc;`);
    // the world position, for the light through the leaves
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWorldPosT;')
      .replace('#include <fog_vertex>', `#include <fog_vertex>
        vec4 wpt = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wpt = instanceMatrix * wpt;
        #endif
        vWorldPosT = (modelMatrix * wpt).xyz;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWorldPosT;');
    crispAlpha(s);
    fadeOut(s, fade);
  };
  m.customProgramCacheKey = () => `foliage-${card}-${fade}`;
  return m;
}

function barkMaterial(fade = 0) {
  const m = new THREE.MeshStandardMaterial({ map: tex('bark_albedo', true, true), normalMap: tex('bark_data', false, true), roughness: 0.92 });
  m.onBeforeCompile = (s) => { rgNormals(s); fadeOut(s, fade); };
  m.customProgramCacheKey = () => `bark-${fade}`;
  return m;
}

function impostorMaterial(name) {
  const m = new THREE.MeshStandardMaterial({
    map: tex(`${name}_imp_albedo`, true), normalMap: tex(`${name}_imp_normal`, false),
    side: THREE.DoubleSide, alphaTest: 0.5, alphaToCoverage: true, roughness: 0.85,
  });
  m.onBeforeCompile = crispAlpha;
  m.customProgramCacheKey = () => 'impostor';
  return m;
}

function impostorGeometry(w, h) {
  const geos = [0, 1, 2].map((k) => {
    const g = new THREE.PlaneGeometry(w, h);
    g.translate(0, h / 2, 0);
    g.rotateY((k * Math.PI) / 3);
    return g;
  });
  const out = new THREE.BufferGeometry();
  const parts = ['position', 'normal', 'uv'];
  for (const p of parts) {
    const arrays = geos.map((g) => g.attributes[p].array);
    const merged = new Float32Array(arrays.reduce((n, a) => n + a.length, 0));
    let o = 0; for (const a of arrays) { merged.set(a, o); o += a.length; }
    out.setAttribute(p, new THREE.BufferAttribute(merged, geos[0].attributes[p].itemSize));
  }
  const idx = []; let base = 0;
  for (const g of geos) { for (const i of g.index.array) idx.push(i + base); base += g.attributes.position.count; }
  out.setIndex(idx);
  return out;
}

/** An InstancedMesh that grows when it has to. */
export class Instances {
  constructor(geometry, material, cap, scene, { shadow = true, outdoors = true } = {}) {
    this.geometry = geometry; this.material = material; this.scene = scene; this.shadow = shadow; this.outdoors = outdoors;
    this.make(cap);
  }
  make(cap) {
    if (this.mesh) { this.scene.remove(this.mesh); this.mesh.dispose(); }
    this.cap = cap;
    this.mesh = new THREE.InstancedMesh(this.geometry, this.material, cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.shadow;
    this.mesh.receiveShadow = true;
    if (this.material.shadowMaterial) this.mesh.customDepthMaterial = this.material.shadowMaterial;
    this.mesh.count = 0;
    this.mesh.userData.outdoors = this.outdoors;                  // (not drawn from deep in a cave: caveView.js)
    this.scene.add(this.mesh);
    this.n = 0;
  }
  begin(need) { if (need > this.cap) this.make(Math.ceil(need * 1.5)); this.n = 0; }
  push(m) { m.toArray(this.mesh.instanceMatrix.array, this.n++ * 16); }
  /** A whole block of them, already laid out. */
  copy(matrices) { this.mesh.instanceMatrix.array.set(matrices, this.n * 16); this.n += matrices.length / 16; }
  end() { this.mesh.count = this.n; sendOnly(this.mesh.instanceMatrix, this.n); }
}

/** Send the GPU the first n of an attribute's items, not all the room it has. */
function sendOnly(attribute, n) {
  attribute.clearUpdateRanges();
  if (n) { attribute.addUpdateRange(0, n * attribute.itemSize); attribute.needsUpdate = true; }
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
function matrix(x, y, z, scale, rot) {
  _q.setFromAxisAngle(_up, rot);
  return _m.compose(_p.set(x, y, z), _q, _s.set(scale, scale, scale));
}

export class Flora {
  constructor(scene, pool) {
    this.scene = scene; this.pool = pool;
    this.scatter = new Map();       // key → { trees, dead, rocks } | 'asked' (dead ones: snagView.js)
    this.version = 0;               // goes up whenever more of it arrives
    this.ledges = null;             // the ledges on the cliffs (world/ledges.js), once load() has their shapes
    this.ledgeTiles = new Map();    // key → those of a square | 'asked'
    this.grassTiles = new Map();
    this.last = new THREE.Vector3(1e9, 0, 0); this.lastFar = new THREE.Vector3(1e9, 0, 0); this.lastFarAt = -1e9;
    this.at = []; this.more = true; this.waiting = 0;       // the square we're in; squares still to ask for; asked for
    this.since = {};                // frames each kind has been due to be laid again
    this.settled = false;           // the trees all round are here and laid out, out to the furthest, and so are the plants that have come
    this.lastGrass = new THREE.Vector3(1e9, 0, 0);
    this.ready = false;
    this.counts = { near: 0, far: 0, rocks: 0, grass: 0, brush: 0, tall: 0 };
    this.settings = { trees: true, grass: true, brush: true, tall: true, near: NEAR, impostorFar: IMP_FAR };
    this.brushTiles = new Map();
    this.lastBrush = new THREE.Vector3(1e9, 0, 0);
    this.tallTiles = new Map();
    this.lastTall = new THREE.Vector3(1e9, 0, 0);
  }

  async load() {
    const loader = new GLTFLoader();
    const glb = (n) => loader.loadAsync(`assets/models/${n}.glb`);
    const [info, shapes, ...gl] = await Promise.all([...['trees', 'ledges'].map((n) => fetch(`assets/models/${n}.json`).then((r) => r.json())), ...SPECIES.map(glb), glb('boulders'), glb('grass'), glb('brush'), glb('tallgrass'), glb('ledges')]);
    const trees = gl.slice(0, 3), boulders = gl[3], grass = gl[4], brushGlb = gl[5], tallGlb = gl[6];
    const bark = barkMaterial();
    const fol = { fir: foliageMaterial('fir'), leaf: foliageMaterial('leaf') };
    this.species = SPECIES.map((name, k) => {
      const parts = {};
      trees[k].scene.traverse((o) => { if (o.isMesh) parts[o.name.endsWith('_bark') ? 'bark' : 'foliage'] = o.geometry; });   // named <tree>_bark / <tree>_foliage in Blender
      const imp = info[name].impostor;
      const impGeo = impostorGeometry(imp.width, imp.height), impMat = impostorMaterial(name);
      return {
        name,
        bark: new Instances(parts.bark, bark, 256, this.scene),
        foliage: new Instances(parts.foliage, fol[info[name].card], 256, this.scene),
        imp: new Instances(impGeo, impMat, 1024, this.scene),                              // to IMP_SHADOW, with shadows
        impRing: new Instances(impGeo, impMat, 2048, this.scene, { shadow: false }),    // beyond, without: in the squares round about
        impFar: new Instances(impGeo, impMat, 4096, this.scene, { shadow: false }),     // and in those further off
      };
    });

    const rockMat = new THREE.MeshStandardMaterial({ roughness: 0.85 });
    rockMat.onBeforeCompile = (s) => patchGround(s, false);
    rockMat.customProgramCacheKey = () => 'boulder';
    this.rocks = [];
    boulders.scene.traverse((o) => { if (o.isMesh) this.rocks.push(o); });
    this.rocks.sort((a, b) => a.name.localeCompare(b.name));
    this.rocks = this.rocks.map((o) => new Instances(o.geometry, rockMat, 512, this.scene));   // geometry is local: the node held the offset
    this.ledges = new Ledges(shapes);
    const rock = {};
    gl[7].scene.traverse((o) => { if (o.isMesh) rock[o.name] = o.geometry; });
    this.shelves = [128, 512].map((cap, far) => shapes.map((_, k) => new Instances(rock[`${far ? 'far' : 'ledge'}_${k}`], rockMat, cap, this.scene)));      // near, and from afar

    let grassGeo = null;
    grass.scene.traverse((o) => { if (o.isMesh) grassGeo = o.geometry; });
    this.grassDry = new THREE.InstancedBufferAttribute(new Float32Array(80000), 1);
    grassGeo.setAttribute('aDry', this.grassDry);
    const gm = new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide });
    gm.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uTime: atmos.uTime, uWindK: floraUniforms.uWindK, uPress: floraUniforms.uPress, uPressN: floraUniforms.uPressN, tAlb: terrainUniforms.tAlb, uWet: terrainUniforms.uWet, uSnowCover: terrainUniforms.uSnowCover, uFar: { value: GRASS_FAR } }, motion);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>
          attribute vec4 color; attribute float aDry; uniform float uTime, uWindK, uFar, uSnowCover;
          varying vec3 vGPos; varying float vH; varying float vDry; varying float vTint;
          ${MOTION_VERTEX_PARS}
          ${PRESS_PARS}
          float grassSway(float t, float ph) { return sin(t * 1.7 + ph) * 0.5 + sin(t * 3.1 + ph * 1.3) * 0.2 + 0.25; }`)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
        .replace('#include <begin_vertex>', `
          vec3 ip = instanceMatrix[3].xyz;
          float d = length(ip.xz - cameraPosition.xz);
          float shrink = (1.0 - smoothstep(uFar * 0.6, uFar, d)) * (1.0 - 0.85 * uSnowCover) * (1.0 - 0.85 * pressed(ip.xz));   // buried by snow
          vec3 transformed = position * vec3(1.0, shrink, 1.0);
          float ph = ip.x * 0.21 + ip.z * 0.17;
          float sway = grassSway(uTime, ph);
          vec2 bendK = vec2(0.6, 0.35) * color.r * color.r * 0.18 * uWindK;
          transformed.xz += bendK * sway;
          vec3 swayDelta = vec3(bendK.x, 0.0, bendK.y) * (grassSway(uTimePrev, ph) - sway);   // last frame, for TAA
          vH = color.r; vDry = aDry; vTint = color.b;`)
        .replace('#include <fog_vertex>', `#include <fog_vertex>
          vGPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
          ${motionVertex('transformed', 'swayDelta')}`);
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform highp sampler2DArray tAlb; uniform float uWet;
          varying vec3 vGPos; varying float vH; varying float vDry; varying float vTint;
          ${MOTION_FRAGMENT_PARS}`)
        .replace('#include <dithering_fragment>', `#include <dithering_fragment>\n${MOTION_WRITE}`)
        .replace('#include <map_fragment>', `
          ${CLAMP_NOTE}
          vec3 g = texture(tAlb, vec3(vGPos.xz / 4.5, 1.0)).rgb;
          g *= mix(vec3(0.95, 1.05, 0.9), vec3(1.3, 1.12, 0.7), fract(vDry)) * (0.85 + 0.3 * clamp(vTint, 0.0, 1.0));
          // by the beach: blades bleached to straw, some more than others, from the tips down
          float bleach = clamp(floor(vDry) * 0.1, 0.0, 1.0);
          vec3 straw = mix(vec3(0.15, 0.155, 0.05), vec3(0.36, 0.29, 0.13), clamp(vH, 0.0, 1.0));
          g = mix(g, straw, bleach * (0.35 + 0.55 * clamp(vTint, 0.0, 1.0)));
          g *= mix(0.9, 1.25, clamp(vH, 0.0, 1.0)) * 1.2;
          diffuseColor.rgb = g * (1.0 - uWet * 0.25);`);
    };
    gm.customProgramCacheKey = () => 'grass';
    this.grass = new Instances(grassGeo, gm, 30000, this.scene, { shadow: false });

    // underbrush: no shadows of its own (it sits in the trees' shade anyway), faded out at range
    const parts = {};
    brushGlb.scene.traverse((o) => { if (o.isMesh) parts[o.name] = o.geometry; });
    const bBark = barkMaterial(BRUSH_FAR);
    const bMat = { fern: foliageMaterial('fern', BRUSH_FAR), shrub: foliageMaterial('shrub', BRUSH_FAR), sapling: foliageMaterial('fir', BRUSH_FAR) };
    const opts = { shadow: false };
    this.brush = BRUSH.map((name) => [
      new Instances(parts[name] ?? parts[`${name}_foliage`], bMat[name], 1024, this.scene, opts),
      ...(parts[`${name}_bark`] ? [new Instances(parts[`${name}_bark`], bBark, 1024, this.scene, opts)] : []),
    ]);
    this.brushMaterials = [bBark, ...Object.values(bMat)];

    // tall meadow grass: two clumps (leafy, going to seed), each with its own per-clump dryness
    const tg = {};
    tallGlb.scene.traverse((o) => { if (o.isMesh) tg[o.name] = o.geometry; });
    this.tallMaterial = tallGrassMaterial();
    this.tall = ['tallgrass_a', 'tallgrass_b'].map((name) => {
      const dry = new THREE.InstancedBufferAttribute(new Float32Array(TALL_CAP), 1);
      tg[name].setAttribute('aDry', dry);
      const inst = new Instances(tg[name], this.tallMaterial, 4096, this.scene, { shadow: false });
      inst.dry = dry;
      return inst;
    });
    this.ready = true;
  }

  key(i, j) { return `${i}:${j}`; }

  /** Keep the grass and brush off these spots, [{ x, z, k }]: where campfires stand, and dead trees and
   *  what they fell on. k: how wide, next to a campfire's. who: whose spots. now: redraw the plants at once. */
  clear(who, spots, now = true) {
    (this.spotsOf ??= {})[who] = spots;
    this.spots = Object.values(this.spotsOf).flat();
    if (now) this.grassDirty = this.brushDirty = this.tallDirty = true;
  }
  /** The spots within r of the camera, as a test for one plant: is (x, z) kept clear, `reach` m round each? */
  kept(c, r, reach) {
    const near = (this.spots ?? []).filter((s) => Math.hypot(s.x - c.x, s.z - c.z) < r + reach);
    return near.length ? (x, z) => near.some((s) => (s.x - x) ** 2 + (s.z - z) ** 2 < (reach * (s.k ?? 1)) ** 2) : () => false;
  }

  /** Have the trees within r of (x, z) arrived? */
  scattered(x, z, r) {
    const at = (v) => Math.floor(v / SCATTER_TILE);
    for (let j = at(z - r); j <= at(z + r); j++) for (let i = at(x - r); i <= at(x + r); i++) {
      const s = this.scatter.get(this.key(i, j));
      if (!s || s === 'asked') return false;
    }
    return true;
  }

  /** Ask for what's near; rebuild the instance lists when the camera has moved enough. */
  update(camera) {
    if (!this.ready) return;
    const c = camera.position;
    const R = this.settings.impostorFar;
    const n = Math.ceil(R / SCATTER_TILE);
    const ci = Math.floor(c.x / SCATTER_TILE), cj = Math.floor(c.z / SCATTER_TILE);
    if (ci !== this.at[0] || cj !== this.at[1] || R !== this.at[2] || this.more) {
      this.at = [ci, cj, R]; this.more = false;
      let asked = 0;
      for (const [di, dj] of this.outward(n)) {          // the nearest first: they're the ones that are missed
        const i = ci + di, j = cj + dj, k = this.key(i, j);
        if (this.scatter.has(k)) continue;
        const dx = (i + 0.5) * SCATTER_TILE - c.x, dz = (j + 0.5) * SCATTER_TILE - c.z;
        const d = Math.sqrt(dx * dx + dz * dz);
        if (d > R + SCATTER_TILE) continue;
        if (asked++ >= ASK) { this.more = true; break; }
        this.scatter.set(k, 'asked'); this.waiting++;
        this.pool.run({ type: 'scatter', x0: i * SCATTER_TILE, z0: j * SCATTER_TILE, size: SCATTER_TILE }, 5 + d / 400).then((r) => {
          this.waiting--;
          if (!r) { this.scatter.delete(k); this.more = true; return; }
          const s = { trees: r.trees, dead: r.dead, rocks: r.rocks, i, j, blocks: null };
          s.close = this.isClose(s, this.lastFar);
          this.scatter.set(k, s);
          this.version++;
          if (s.close) this.nearDirty = true; else this.farDirty = true;
        });
      }
    }
    this.askLedges(c);
    // binoculars up or down, or turned nearly to where the full trees end
    const L = (this.lens ??= { zoom: 1, x: 0, z: -1 });
    if (L.zoom !== lens.zoom || (lens.zoom > 1 && L.x * lens.x + L.z * lens.z < Math.cos(LENS_WIDE * 0.55))) { Object.assign(L, { zoom: lens.zoom, x: lens.x, z: lens.z }); this.nearDirty = true; }
    if (this.dirty) { this.nearDirty = this.farDirty = true; this.lastFarAt = -1e9; this.dirty = false; }
    if (this.settings.grass) this.askGrass(c);
    if (this.settings.brush) this.askBrush(c);
    if (this.settings.tall) this.askTall(c);

    // Re-laying the plants takes a few ms each, so one kind a frame: whichever has been due longest
    const now = performance.now(), moved = (from, by) => from.distanceToSquared(c) > by * by;
    const due = [
      ['far', moved(this.lastFar, FAR_STEP) || (this.farDirty && now - this.lastFarAt > (this.waiting ? 1500 : 400)), this.rebuildFar],
      ['near', this.nearDirty || moved(this.last, 6), this.rebuild],
      ['grass', this.settings.grass && (this.grassDirty || moved(this.lastGrass, STEP)), this.updateGrass],
      ['tall', this.tallDirty || moved(this.lastTall, STEP), this.updateTall],
      ['brush', this.brushDirty || moved(this.lastBrush, STEP), this.updateBrush],
    ];
    let first = null;
    for (const job of due) {
      const [k, is] = job;
      this.since[k] = is ? (this.since[k] ?? 0) + 1 : 0;
      if (is && (!first || this.since[k] > this.since[first[0]])) first = job;
    }
    if (first) { this.since[first[0]] = 0; first[2].call(this, c); }
    this.settled = !first && !this.more && !this.waiting && !this.farDirty;
  }

  /** The squares up to n away in either direction, [di, dj], from the middle one outward. */
  outward(n) {
    if (this.rings?.n !== n) {
      this.rings = [];
      for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) this.rings.push([i, j]);
      this.rings.sort((a, b) => a[0] ** 2 + a[1] ** 2 - b[0] ** 2 - b[1] ** 2);
      this.rings.n = n;
    }
    return this.rings;
  }

  /** How much of the forest round about is here, 0..1. */
  get share() { return this.scatter.size && !this.more ? 1 - this.waiting / this.scatter.size : 0; }

  /** Ask for the ledges of the squares within LEDGE_FAR. */
  askLedges(c) {
    const n = Math.ceil(LEDGE_FAR / SCATTER_TILE), ci = Math.floor(c.x / SCATTER_TILE), cj = Math.floor(c.z / SCATTER_TILE);
    if (this.ledgeAt === this.key(ci, cj)) return;
    this.ledgeAt = this.key(ci, cj);
    for (let j = cj - n; j <= cj + n; j++) for (let i = ci - n; i <= ci + n; i++) {
      const k = this.key(i, j), d = Math.hypot((i + 0.5) * SCATTER_TILE - c.x, (j + 0.5) * SCATTER_TILE - c.z);
      if (this.ledgeTiles.has(k) || d > LEDGE_FAR + SCATTER_TILE * 1.5) continue;
      this.ledgeTiles.set(k, 'asked');
      this.pool.run({ type: 'ledges', x0: i * SCATTER_TILE, z0: j * SCATTER_TILE, size: SCATTER_TILE }, 4 + d / 300).then((r) => {
        if (!r) { this.ledgeTiles.delete(k); this.ledgeAt = null; return; }
        this.ledgeTiles.set(k, r.ledges); this.ledges.add(k, r.ledges);
        if (r.ledges.length) this.nearDirty = true;
      });
    }
  }

  /** The ledges about (x, z) have to be known now, whatever is still to come from the workers: someone is to stand there. */
  sureOfLedges(island, ground, x, z) {
    const at = (v) => Math.floor(v / SCATTER_TILE);
    for (let j = at(z - 6); j <= at(z + 6); j++) for (let i = at(x - 6); i <= at(x + 6); i++) {
      const k = this.key(i, j);
      if (!this.ledges.squares.has(k)) this.ledges.add(k, ledgesIn(island, ground, i * SCATTER_TILE, j * SCATTER_TILE, SCATTER_TILE));
    }
  }

  /** Is a square near enough to p, or soon to be, that its trees are sorted one by one? The rest are drawn whole. */
  isClose(s, p) {
    const gap = (v, k) => Math.max(Math.abs(v - (k + 0.5) * SCATTER_TILE) - SCATTER_TILE / 2, 0);
    return Math.hypot(gap(p.x, s.i), gap(p.z, s.j)) < ROCK_FAR + FAR_STEP + 10;
  }

  /** The trees too far off to be sorted: each square's, laid out once and copied whole. */
  rebuildFar(c) {
    this.farDirty = false; this.lastFarAt = performance.now(); this.lastFar.copy(c);
    const R = this.settings.impostorFar, need = [0, 0, 0], squares = [];
    for (const [k, s] of this.scatter) {
      if (s === 'asked') continue;
      const d = Math.hypot((s.i + 0.5) * SCATTER_TILE - c.x, (s.j + 0.5) * SCATTER_TILE - c.z);
      if (d > R + 2 * SCATTER_TILE) { this.scatter.delete(k); this.more = true; continue; }
      const close = this.isClose(s, c);
      if (close !== s.close) { s.close = close; this.nearDirty = true; }
      if (close || d > R + SCATTER_TILE / 2 || !this.settings.trees) continue;
      if (!s.blocks) {
        const n = [0, 0, 0], T = s.trees;
        for (let t = 5; t < T.length; t += 6) n[T[t]]++;
        s.blocks = n.map((m) => new Float32Array(m * 16)); n.fill(0);
        for (let t = 0; t < T.length; t += 6) matrix(T[t], T[t + 1], T[t + 2], T[t + 3], T[t + 4]).toArray(s.blocks[T[t + 5]], n[T[t + 5]]++ * 16);
      }
      s.blocks.forEach((b, k) => { need[k] += b.length / 16; });
      squares.push(s.blocks);
    }
    this.species.forEach((sp, k) => { sp.impFar.begin(need[k]); for (const b of squares) sp.impFar.copy(b[k]); sp.impFar.end(); });
    this.count();
    if (this.nearDirty) this.rebuild(c);        // a square changes hands in the same frame, or its trees would blink
  }

  /** The trees and boulders round about: full ones, then pictures with shadows, then without. */
  rebuild(c) {
    this.nearDirty = false; this.last.copy(c);
    const near = this.settings.near ** 2, magnified = Math.min(this.settings.near * lens.zoom, LENS_FAR) ** 2, full = (x, z, d2) => d2 < near || (d2 < magnified && lens.takes(x, z, 5, LENS_WIDE));
    const rock2 = ROCK_FAR * ROCK_FAR, shadow2 = IMP_SHADOW * IMP_SHADOW, far2 = this.settings.impostorFar ** 2;
    const showTrees = this.settings.trees;
    let nearN = [0, 0, 0], midN = [0, 0, 0], ringN = [0, 0, 0], rockN = [0, 0, 0];
    const lists = [];
    for (const s of this.scatter.values()) {
      if (s === 'asked' || !s.close) continue;
      lists.push(s);
      for (let t = 0; t < s.trees.length; t += 6) {
        const ex = s.trees[t] - c.x, ez = s.trees[t + 2] - c.z, d2 = ex * ex + ez * ez;
        if (full(ex, ez, d2)) nearN[s.trees[t + 5]]++; else if (d2 < shadow2) midN[s.trees[t + 5]]++; else if (d2 < far2) ringN[s.trees[t + 5]]++;
      }
      for (let t = 0; t < s.rocks.length; t += 6) rockN[s.rocks[t + 5]]++;
    }
    this.species.forEach((sp, k) => { sp.bark.begin(nearN[k]); sp.foliage.begin(nearN[k]); sp.imp.begin(midN[k]); sp.impRing.begin(ringN[k]); });
    this.rocks.forEach((r, k) => r.begin(rockN[k]));
    for (const s of lists) {
      const T = s.trees;
      if (showTrees) for (let t = 0; t < T.length; t += 6) {
        const ex = T[t] - c.x, ez = T[t + 2] - c.z, d2 = ex * ex + ez * ez;
        if (d2 >= far2) continue;
        const sp = this.species[T[t + 5]];
        const m = matrix(T[t], T[t + 1], T[t + 2], T[t + 3], T[t + 4]);
        if (full(ex, ez, d2)) { sp.bark.push(m); sp.foliage.push(m); } else if (d2 < shadow2) sp.imp.push(m); else sp.impRing.push(m);
      }
      const B = s.rocks;
      for (let t = 0; t < B.length; t += 6) {
        const ex = B[t] - c.x, ez = B[t + 2] - c.z;
        if (ex * ex + ez * ez > rock2) continue;
        this.rocks[B[t + 5]].push(matrix(B[t], B[t + 1], B[t + 2], B[t + 3], B[t + 4]));
      }
    }
    this.species.forEach((sp) => { sp.bark.end(); sp.foliage.end(); sp.imp.end(); sp.impRing.end(); });
    this.rocks.forEach((r) => r.end());
    this.layLedges(c);
    this.count();
  }

  /** The ledges round about. Far off they sink back into the face, so that none appears out of nothing. */
  layLedges(c) {
    const lists = [...this.ledgeTiles.values()].filter((L) => L !== 'asked' && L.length), need = this.shelves.map((s) => s.map(() => 0)), far2 = LEDGE_FAR * LEDGE_FAR;
    const each = (fn) => { for (const L of lists) for (let t = 0; t < L.length; t += LEDGE) { const dx = L[t] - c.x, dy = L[t + 1] - c.y, dz = L[t + 2] - c.z, d2 = dx * dx + dy * dy + dz * dz; if (d2 < far2) fn(L, t, d2 < LEDGE_NEAR * LEDGE_NEAR ? 0 : 1, d2); } };
    each((L, t, far) => { need[far][L[t + 5]]++; });
    this.shelves.forEach((s, far) => s.forEach((r, k) => r.begin(need[far][k])));
    each((L, t, far, d2) => {
      const s = L[t + 3], rot = L[t + 4], k = Math.min(Math.max((Math.sqrt(d2) / LEDGE_FAR - 0.75) / 0.25, 0), 1), back = 2 * s * k * k * (3 - 2 * k);
      this.shelves[far][L[t + 5]].push(matrix(L[t] - Math.sin(rot) * back, L[t + 1], L[t + 2] - Math.cos(rot) * back, s, rot));
    });
    this.shelves.forEach((s) => s.forEach((r) => r.end()));
    this.counts.ledges = this.shelves.flat().reduce((n, r) => n + r.n, 0);
  }


  count() {
    this.counts.near = this.species.reduce((n, sp) => n + sp.bark.n, 0);
    this.counts.far = this.species.reduce((n, sp) => n + sp.imp.n + sp.impRing.n + sp.impFar.n, 0);
    this.counts.rocks = this.rocks.reduce((n, r) => n + r.n, 0);
  }

  askGrass(c) {
    const n = Math.ceil(GRASS_FAR / GRASS_TILE);
    const ci = Math.floor(c.x / GRASS_TILE), cj = Math.floor(c.z / GRASS_TILE);
    for (let j = cj - n; j <= cj + n; j++) for (let i = ci - n; i <= ci + n; i++) {
      const k = this.key(i, j);
      if (this.grassTiles.has(k)) continue;
      const dx = (i + 0.5) * GRASS_TILE - c.x, dz = (j + 0.5) * GRASS_TILE - c.z;
      if (dx * dx + dz * dz > (GRASS_FAR + GRASS_TILE) ** 2) continue;
      this.grassTiles.set(k, 'asked');
      this.pool.run({ type: 'grass', x0: i * GRASS_TILE, z0: j * GRASS_TILE, size: GRASS_TILE, spacing: GRASS_SPACING }, 1 + Math.sqrt(dx * dx + dz * dz) / 50).then((r) => {
        if (!r) { this.grassTiles.delete(k); return; }
        this.grassTiles.set(k, { g: r.grass, i, j });
        this.grassDirty = true;
      });
    }
  }

  updateGrass(c) {
    this.grassDirty = false;
    this.lastGrass.copy(c);
    const far2 = (GRASS_FAR + 1.5) ** 2;
    let total = 0;
    for (const [k, s] of this.grassTiles) {
      if (s === 'asked') continue;
      const dx = (s.i + 0.5) * GRASS_TILE - c.x, dz = (s.j + 0.5) * GRASS_TILE - c.z;
      if (dx * dx + dz * dz > (GRASS_FAR + 2 * GRASS_TILE) ** 2) { this.grassTiles.delete(k); continue; }
      total += s.g.length / 6;
    }
    const G = this.grass, kept = this.kept(c, GRASS_FAR, 1.15);
    G.begin(Math.min(total, this.grassDry.count));
    const dry = this.grassDry.array;
    for (const s of this.grassTiles.values()) {
      if (s === 'asked') continue;
      const A = s.g;
      for (let t = 0; t < A.length && G.n < this.grassDry.count; t += 6) {
        const ex = A[t] - c.x, ez = A[t + 2] - c.z;
        if (ex * ex + ez * ez > far2 || kept(A[t], A[t + 2])) continue;
        dry[G.n] = A[t + 5];
        G.push(matrix(A[t], A[t + 1] - 0.03, A[t + 2], A[t + 3], A[t + 4]));
      }
    }
    G.end();
    sendOnly(this.grassDry, G.n);
    this.counts.grass = G.n;
  }

  /** Ferns, shrubs and saplings within BRUSH_FAR, from small squares the workers fill in. */
  askBrush(c) {
    const n = Math.ceil(BRUSH_FAR / BRUSH_TILE);
    const ci = Math.floor(c.x / BRUSH_TILE), cj = Math.floor(c.z / BRUSH_TILE);
    for (let j = cj - n; j <= cj + n; j++) for (let i = ci - n; i <= ci + n; i++) {
      const k = this.key(i, j);
      if (this.brushTiles.has(k)) continue;
      const dx = (i + 0.5) * BRUSH_TILE - c.x, dz = (j + 0.5) * BRUSH_TILE - c.z;
      if (dx * dx + dz * dz > (BRUSH_FAR + BRUSH_TILE) ** 2) continue;
      this.brushTiles.set(k, 'asked');
      this.pool.run({ type: 'brush', x0: i * BRUSH_TILE, z0: j * BRUSH_TILE, size: BRUSH_TILE }, 2 + Math.sqrt(dx * dx + dz * dz) / 50).then((r) => {
        if (!r) { this.brushTiles.delete(k); return; }
        this.brushTiles.set(k, { b: r.brush, i, j });
        this.brushDirty = true;
      });
    }
  }

  updateBrush(c) {
    const on = this.settings.brush;
    this.brushDirty = false;
    this.lastBrush.copy(c);
    const far2 = BRUSH_FAR * BRUSH_FAR, kept = this.kept(c, BRUSH_FAR, 1.7);
    const need = [0, 0, 0];
    for (const [k, s] of this.brushTiles) {
      if (s === 'asked') continue;
      const dx = (s.i + 0.5) * BRUSH_TILE - c.x, dz = (s.j + 0.5) * BRUSH_TILE - c.z;
      if (dx * dx + dz * dz > (BRUSH_FAR + 2 * BRUSH_TILE) ** 2) { this.brushTiles.delete(k); continue; }
      if (on) for (let t = 0; t < s.b.length; t += 6) need[s.b[t + 5]]++;
    }
    this.brush.forEach((parts, k) => parts.forEach((p) => p.begin(need[k])));
    if (on) for (const s of this.brushTiles.values()) {
      if (s === 'asked') continue;
      const B = s.b;
      for (let t = 0; t < B.length; t += 6) {
        const ex = B[t] - c.x, ez = B[t + 2] - c.z;
        if (ex * ex + ez * ez > far2 || kept(B[t], B[t + 2])) continue;
        const m = matrix(B[t], B[t + 1], B[t + 2], B[t + 3], B[t + 4]);
        for (const p of this.brush[B[t + 5]]) p.push(m);
      }
    }
    this.brush.forEach((parts) => parts.forEach((p) => p.end()));
    this.counts.brush = this.brush.reduce((n, parts) => n + parts[0].n, 0);
  }

  /** Tall meadow grass within TALL_FAR; beyond it the ground's meadow colour carries on. */
  askTall(c) {
    const n = Math.ceil(TALL_FAR / TALL_TILE);
    const ci = Math.floor(c.x / TALL_TILE), cj = Math.floor(c.z / TALL_TILE);
    for (let j = cj - n; j <= cj + n; j++) for (let i = ci - n; i <= ci + n; i++) {
      const k = this.key(i, j);
      if (this.tallTiles.has(k)) continue;
      const dx = (i + 0.5) * TALL_TILE - c.x, dz = (j + 0.5) * TALL_TILE - c.z;
      if (dx * dx + dz * dz > (TALL_FAR + TALL_TILE) ** 2) continue;
      this.tallTiles.set(k, 'asked');
      this.pool.run({ type: 'tallgrass', x0: i * TALL_TILE, z0: j * TALL_TILE, size: TALL_TILE }, 1.5 + Math.sqrt(dx * dx + dz * dz) / 50).then((r) => {
        if (!r) { this.tallTiles.delete(k); return; }
        this.tallTiles.set(k, { t: r.tall, i, j });
        this.tallDirty = true;
      });
    }
  }

  updateTall(c) {
    const on = this.settings.tall;
    this.tallDirty = false;
    this.lastTall.copy(c);
    const far2 = (TALL_FAR + 1.5) ** 2, S = 7, kept = this.kept(c, TALL_FAR, 1.5);
    const need = [0, 0];
    for (const [k, s] of this.tallTiles) {
      if (s === 'asked') continue;
      const dx = (s.i + 0.5) * TALL_TILE - c.x, dz = (s.j + 0.5) * TALL_TILE - c.z;
      if (dx * dx + dz * dz > (TALL_FAR + 2 * TALL_TILE) ** 2) { this.tallTiles.delete(k); continue; }
      if (on) for (let t = 0; t < s.t.length; t += S) need[s.t[t + 6]]++;
    }
    this.tall.forEach((p, v) => p.begin(Math.min(need[v], TALL_CAP)));
    if (on) for (const s of this.tallTiles.values()) {
      if (s === 'asked') continue;
      const A = s.t;
      for (let t = 0; t < A.length; t += S) {
        const ex = A[t] - c.x, ez = A[t + 2] - c.z;
        if (ex * ex + ez * ez > far2 || kept(A[t], A[t + 2])) continue;
        const p = this.tall[A[t + 6]];
        if (p.n >= TALL_CAP) continue;
        p.dry.array[p.n] = A[t + 5];
        p.push(matrix(A[t], A[t + 1], A[t + 2], A[t + 3], A[t + 4]));
      }
    }
    this.tall.forEach((p) => { p.end(); sendOnly(p.dry, p.n); });
    this.counts.tall = this.tall[0].n + this.tall[1].n;
  }
}
