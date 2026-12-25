// Draws the tents (src/game/tents.js). The canvas is real cloth (cloth.js) cut as blender/tent.py cuts it
// and held only by what holds a tent: the pegs through its corners, the tops of the poles, the guy
// lines and the sides. So it lies in a heap until the poles go up, hangs slack until the guy lines pull
// it tight, and whatever nothing holds (the door, the hems, the lines themselves) blows about.
//
// Everything on a tent is in its own frame: x across, y up, z along, the door at +z.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GUY, HALF_L, HALF_W, STEPS, TOP, isDone, isOpen, isStanding, isUp } from '../game/tents.js';
import { Cloth } from './cloth.js';
import { rgNormals } from './flora.js';
import { atmos } from './atmosphere.js';
import { FLOORS, terrainUniforms } from './terrainMaterial.js';

const SLANT = Math.hypot(HALF_W, TOP);
const STEP = 1 / 120, MOST = 6;         // s to a step of the cloth, and steps to a frame
const NEAR = 28, MID = 70, FAR = 420;   // m: cloth moves fully; at half the rate; is drawn at all
const ROLL = 1.8, RAISE = 1.25, FALL = 1.3, GATHER = 0.5;      // s to unroll, to raise a pole, to come down, to be straightened for rolling
const SINK = 0.15;                      // m a peg is driven
const GUY_ROPE = 1.86, GUY_PARTS = 10;  // m, and the parts it's simulated in
const REST = 0.014, CLEAR = 0.012;      // m above the ground canvas comes to rest; and how much higher till it's all pegged down, to lie clear of the groundsheet, whose rucks stand up to 0.018
const HELP = 9;                         // m: the next jobs light up for anyone this near

/** m/s of wind down here among the trees, for a weather's wind (weather.js: 0.6 clear, 1 fair, 1.7 rain, 2.8 storm). Pressure goes as its square. */
const breeze = (k) => 2.3 * k ** 1.3;

const smooth = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const toward = (v, to, dt, secs) => v + (to - v) * (1 - Math.exp(-dt / secs));

/** Where rain and snow don't fall: the inside of the tent nearest the camera. */
export const shelter = { uShelter: { value: new THREE.Matrix4() }, uShelterOn: { value: 0 } };
export const SHELTER_PARS = 'uniform mat4 uShelter; uniform float uShelterOn;';
export const SHELTER = `if (uShelterOn > 0.5) { vec3 q = (uShelter * vec4(p, 1.0)).xyz; if (abs(q.z) < ${HALF_L.toFixed(2)} && q.y > -0.2 && abs(q.x) < ${HALF_W.toFixed(2)} * (1.0 - q.y / ${TOP.toFixed(2)})) vA = 0.0; }`;

// ------------------------------------------------------------------ materials

/** Cotton canvas: dyed, sewn, and thin enough for light to come through. u: { uDye, uShut } */
function canvasMaterial(maps, u) {
  const m = new THREE.MeshStandardMaterial({ normalMap: maps.data, roughness: 0.93, side: THREE.DoubleSide });
  m.defines.FIRE_SKIN = '0.3';                                    // lit from behind as much as from in front, and never still: give it room
  m.normalScale.set(1.2, 1.2);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u, { tMarks: { value: maps.marks }, uWet: terrainUniforms.uWet, uSnowCover: terrainUniforms.uSnowCover, uSky: atmos.uAmbient });
    rgNormals(s);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D tMarks; uniform vec3 uDye, uSky; uniform float uWet, uSnowCover, uShut;
        vec3 through;                                              // what the cloth lets by of light falling on its other side,
        vec3 sheet;                                                // and which way it faces, without its weave and wrinkles: they'd stripe light coming through`)
      .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>
        void RE_Direct_Canvas(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
          RE_Direct_Physical(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
          reflectedLight.directDiffuse += saturate(0.12 - 0.88 * dot(sheet, directLight.direction)) * directLight.color * through * RECIPROCAL_PI;
        }
        #undef RE_Direct
        #define RE_Direct RE_Direct_Canvas`)
      .replace('#include <map_fragment>', `
        vec3 marks = texture2D(tMarks, vNormalMapUv).rgb;
        float tone = texture2D(normalMap, vNormalMapUv).b;
        // the weave, where it's near enough to see; not from inside, where lit canvas an arm's length off would be all dots in the painted look's flat tones
        vec2 yarn = vNormalMapUv * 3.06 / 0.0021 * 3.14159;
        float seen = !gl_FrontFacing ? 0.0 : 1.0 - smoothstep(0.5, 1.6, max(fwidth(yarn.x), fwidth(yarn.y)));
        float weave = 1.0 + 0.10 * seen * sin(yarn.x) * sin(yarn.y);
        vec3 cloth = mix(uDye, vec3(0.50, 0.42, 0.29), marks.r * 0.8) * tone * weave;
        cloth = mix(cloth, vec3(dot(cloth, vec3(0.333))) * vec3(1.06, 1.0, 0.9), 0.14);      // sun and rain have had some of it
        cloth *= 1.0 - 0.36 * uWet;
        diffuseColor.rgb = mix(cloth, vec3(0.55, 0.36, 0.12), marks.g);
        through = pow(uDye, vec3(1.25)) * tone * 0.40 * (1.0 - 0.6 * marks.b) * (1.0 - marks.g) * (1.0 - 0.25 * uWet);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(roughness, 0.62, uWet * 0.7), 0.42, marks.g);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = marks.g * 0.7;')
      .replace('#include <normal_fragment_maps>', `sheet = normal;
        #include <normal_fragment_maps>
        if (gl_FrontFacing && uSnowCover > 0.0) {                    // snow holds on the roof where it can
          float lie = inverseTransformDirection(normal, viewMatrix).y;
          float snow = uSnowCover * smoothstep(0.34, 0.60, lie + (tone - 0.84) * 1.6);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82, 0.86, 0.92), snow * 0.92); through *= 1.0 - 0.6 * snow;
        }`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        if (!gl_FrontFacing) {                                       // inside, the sky is seen only through the cloth
          float dim = mix(1.0, 0.26, uShut);
          reflectedLight.indirectDiffuse *= dim * mix(vec3(1.0), normalize(uDye + 0.05) * 1.5, uShut * 0.6); reflectedLight.indirectSpecular *= dim;
        }
        reflectedLight.indirectDiffuse += uSky * through * (gl_FrontFacing ? 0.12 : 1.15);`);
  };
  m.customProgramCacheKey = () => 'tent-canvas';
  return m;
}

// The quilt over whoever is in the bed (their feet toward +z): how far it's raised, in m, at a place on it. blender/tent.py makes the bed.
const QUILT = `
  uniform float uIn;
  float raised(vec2 p) {
    float feet = smoothstep(0.90, 0.76, p.y) * smoothstep(0.12, 0.44, p.y);                 // level under the folded blanket (0.45 to 0.75), which only has points at its edges
    float body = smoothstep(0.80, 0.55, p.y) * smoothstep(-0.62, -0.46, p.y);
    float hands = (p.y - 0.04) / 0.20;
    float legs = 0.205 + 0.055 * exp(-hands * hands);
    float wide = mix(0.31, 0.24, smoothstep(0.0, 0.6, p.y)), a = min(abs(p.x) / wide, 1.0);
    return uIn * max(body * legs, feet * 0.24) * (1.0 - a * a * a * a * a);
  }`;

/** What is inside: the bed, the groundsheet and the poles, in the light the canvas lets through. bed: it's the bed, whose quilt someone may be under. */
function insideMaterial(u, bed = false) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
  // the canvas's shadow falls a hand's breadth behind it (shadowMaterial), so the sun would creep in along the walls: only at the door does it belong
  m.defines.AFTER_SUN = 'reflectedLight.directDiffuse *= 1.0 - uShut * (1.0 - uAjar * smoothstep(-0.5, 0.4, vAlong)); reflectedLight.directSpecular *= 1.0 - uShut;';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u, { uSky: atmos.uAmbient, uSunCol: atmos.uSunColor, uSunDir3: atmos.uLightDir });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vAlong;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAlong = position.z;');
    if (bed) {
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${QUILT}`)
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
          float upper = smoothstep(0.05, 0.11, position.y);          // the quilt, and not what lies under it
          vec2 rise = vec2(raised(position.xz + vec2(0.01, 0.0)) - raised(position.xz - vec2(0.01, 0.0)), raised(position.xz + vec2(0.0, 0.01)) - raised(position.xz - vec2(0.0, 0.01))) / 0.02 * upper;
          objectNormal = normalize(objectNormal - vec3(rise.x, 0.0, rise.y) * max(objectNormal.y, 0.0));`)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += raised(position.xz) * (smoothstep(0.05, 0.11, position.y) + 0.07 * smoothstep(0.128, 0.142, position.y));');
    }
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uDye, uSky, uSunCol, uSunDir3; uniform float uShut, uAjar; varying float vAlong;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        float gap = uAjar * smoothstep(-0.9, 1.1, vAlong) * 0.5;     // daylight at the door
        float shade = uShut * (1.0 - gap);
        reflectedLight.indirectDiffuse *= mix(1.0, 0.24, shade); reflectedLight.indirectSpecular *= mix(1.0, 0.2, shade);
        reflectedLight.indirectDiffuse += uShut * diffuseColor.rgb * pow(uDye, vec3(0.8)) * (uSky * 0.22 + uSunCol * max(uSunDir3.y, 0.0) * 0.05);`);
  };
  m.customProgramCacheKey = () => (bed ? 'tent-bed' : 'tent-inside');
  return m;
}

/** For the canvas's shadow: drawn a hand's breadth behind it, so that it doesn't fall on the cloth itself. */
function shadowMaterial() {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <logdepthbuf_vertex>', '#include <logdepthbuf_vertex>\ngl_Position.z += 0.14 * abs(projectionMatrix[2][2]) * gl_Position.w;'); };
  return m;
}

// ------------------------------------------------------------------ the pattern: which points are which

/** One cloth from the panels Blender cut: the drawn mesh, the points it hangs on, and the special ones. */
function pattern(panels) {
  const at = [], find = new Map(), map = [], uv = [], index = [], tris = [], pieces = [];
  for (const g of Object.values(panels)) {
    const P = g.attributes.position, U = g.attributes.uv, base = map.length, piece = new Set();
    for (let k = 0; k < P.count; k++) {
      const p = [P.getX(k), P.getY(k), P.getZ(k)], key = p.map((v) => Math.round(v * 2e4)).join();
      if (!find.has(key)) { find.set(key, at.length / 3); at.push(...p); }       // sewn edges share their places
      map.push(find.get(key)); piece.add(find.get(key)); uv.push(U.getX(k), U.getY(k));
    }
    for (let k = 0; k < g.index.count; k++) { const v = g.index.getX(k) + base; index.push(v); tris.push(map[v]); }
    pieces.push([...piece]);
  }
  const nearest = (x, y, z, among = null) => {
    let best = 0, least = 1e9;
    for (const k of among ?? Array.from({ length: at.length / 3 }, (_, i) => i)) { const d = Math.hypot(at[k * 3] - x, at[k * 3 + 1] - y, at[k * 3 + 2] - z); if (d < least) { least = d; best = k; } }
    return best;
  };
  const names = Object.keys(panels), piece = (n) => pieces[names.indexOf(n)];
  const doors = [-1, 1].map((s) => {
    const own = piece(s < 0 ? 'doorL' : 'doorR');
    return {
      s, loose: own.filter((k) => Math.abs(at[k * 3]) < HALF_W * (1 - at[k * 3 + 1] / TOP) - 0.01 || Math.sign(at[k * 3]) !== s),
      ties: [0.42, 0.80].map((y) => ({ edge: nearest(-s * 0.06, y, HALF_L, own), seam: nearest(s * HALF_W * (1 - y / TOP), y, HALF_L, own) })),
    };
  });
  const corners = [0, 1, 2, 3].map((k) => nearest(STEPS[k].side * HALF_W, 0, STEPS[k].end * HALF_L)), ridge = [nearest(0, TOP, HALF_L), nearest(0, TOP, -HALF_L)], sides = [nearest(-HALF_W, 0, 0), nearest(HALF_W, 0, 0)], foot = nearest(0, 0, -HALF_L);
  // the pull on each panel comes from where it's held: the ridge above, and the nearest pegs; a little slack lets it belly in the wind
  const reins = [], spine = [...new Set(tris)].filter((k) => at[k * 3 + 1] > TOP - 1e-3).sort((a, b) => at[b * 3 + 2] - at[a * 3 + 2]);
  const dist = (a, b) => Math.hypot(at[a * 3] - at[b * 3], at[a * 3 + 1] - at[b * 3 + 1], at[a * 3 + 2] - at[b * 3 + 2]);
  pieces.forEach((own, n) => {
    const has = new Set(own), pegs = [...corners, ...sides, foot].filter((k) => has.has(k)), door = names[n].startsWith('door');
    for (const k of own) {
      if (at[k * 3 + 1] > TOP - 1e-3) continue;
      const above = nearest(0, TOP, at[k * 3 + 2], spine), hem = at[k * 3 + 1] < 0.01;
      for (const a of [above, ...[...pegs].sort((a, b) => dist(a, k) - dist(b, k)).slice(0, 2)]) if (a !== k) reins.push([a, k, hem && !door ? 1.0015 : 1.0025]);
    }
  });
  const walls = [...piece('roofL'), ...piece('roofR')].filter((k) => Math.abs(at[k * 3]) > 0.01);
  return {
    walls, reins, at: Float32Array.from(at), map: Uint32Array.from(map), uv: Float32Array.from(uv), index, tris, pieces, doors, corners, ridge, sides, foot, spine,
    flat: layout(Float32Array.from(at), doors),
  };
}

/** Where each point lies when the tent is laid out on the ground: pressed over to one side, as it comes
 *  out of its bag. [x, layer, z …]: the layer is how many thicknesses of cloth are under it. */
function layout(at, doors) {
  const out = new Float32Array(at.length), flap = new Map();
  doors.forEach((d) => d.loose.forEach((k) => flap.set(k, d.s)));
  for (let k = 0; k < at.length; k += 3) {
    const [x, y, z] = [at[k], at[k + 1], at[k + 2]], d = (y / TOP) * SLANT, w = HALF_W * (1 - y / TOP);
    const left = -HALF_W + d, right = d < HALF_W ? HALF_W - d : d - HALF_W;        // the right side is folded under
    const s = flap.get(k / 3);
    if (s) {
      const across = s < 0 ? w + x : w - x;                                   // the door folds in on top of the floor
      out.set([(s < 0 ? left : right) - s * across * 0.55, 3, z - across * 0.83], k);
    } else if (Math.abs(Math.abs(x) - w) < 1e-3) out.set([x < -1e-3 ? left : x > 1e-3 ? right : HALF_W - 0.04, x > 1e-3 ? (d < HALF_W ? 1 : 2) : 4, z], k);
    else {
      const t = (x + w) / (2 * w), gap = Math.abs(left - right), slack = 0.5 * Math.sqrt(Math.max(0, 4 * w * w - gap * gap));
      out.set([mix(left, right, t), 3, z + slack * 4 * t * (1 - t) * 0.8], k);
    }
  }
  return out;
}

// ------------------------------------------------------------------ ropes: thin tubes along lines of points

const SIDES = 5, LOOP = 9;
class Ropes {
  constructor(material) {
    this.lines = [GUY_PARTS + 1, GUY_PARTS + 1, ...Array(6).fill(LOOP)];
    const n = this.lines.reduce((a, b) => a + b, 0), index = [], color = new Float32Array(n * SIDES * 3);
    let o = 0;
    for (const m of this.lines) {
      for (let i = 0; i < m - 1; i++) for (let k = 0; k < SIDES; k++) { const a = o + i * SIDES + k, b = o + i * SIDES + ((k + 1) % SIDES); index.push(a, a + SIDES, b, b, a + SIDES, b + SIDES); }
      o += m * SIDES;
    }
    for (let k = 0; k < n * SIDES; k++) color.set([0.47, 0.39, 0.25].map((c) => c * (k % 3 ? 1 : 0.8)), k * 3);
    const g = (this.geometry = new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * SIDES * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * SIDES * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(color, 3));
    g.setIndex(index);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.5, 0), 4);
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
  }

  /** line k runs through pts, [[x, y, z] …]; r: how thick (m, half). up: not along any of it. */
  lay(k, pts, r, up) {
    let o = 0;
    for (let i = 0; i < k; i++) o += this.lines[i] * SIDES;
    const P = this.geometry.attributes.position.array, N = this.geometry.attributes.normal.array;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(i - 1, 0)], b = pts[Math.min(i + 1, pts.length - 1)];
      _t.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(); _u.crossVectors(_t, up).normalize(); _w.crossVectors(_u, _t);
      for (let s = 0; s < SIDES; s++) {
        const c = Math.cos((s / SIDES) * 6.2832), d = Math.sin((s / SIDES) * 6.2832), v = (o + i * SIDES + s) * 3;
        for (let e = 0; e < 3; e++) { const n = _u.getComponent(e) * c + _w.getComponent(e) * d; N[v + e] = n; P[v + e] = pts[i][e] + n * r; }
      }
    }
  }

  done() { this.geometry.attributes.position.needsUpdate = this.geometry.attributes.normal.needsUpdate = true; }
}
const _t = new THREE.Vector3(), _u = new THREE.Vector3(), _w = new THREE.Vector3(), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);

// ------------------------------------------------------------------ one tent

class Rig {
  constructor(view) {
    this.view = view;
    const { pat, kit, maps } = view;
    this.u = { uDye: { value: new THREE.Color() }, uShut: { value: 0 }, uAjar: { value: 0 }, uIn: { value: 0 } };
    this.dye = new THREE.Color();
    this.canvasMaterial = canvasMaterial(maps, this.u); this.insideMaterial = insideMaterial(this.u); this.bedMaterial = insideMaterial(this.u, true);
    view.shadowed(this.canvasMaterial); view.shadowed(this.insideMaterial); view.shadowed(this.bedMaterial);
    const root = (this.root = new THREE.Group());
    root.matrixAutoUpdate = false;
    const g = (this.geometry = new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pat.map.length * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pat.map.length * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(pat.uv, 2));
    g.setIndex(pat.index);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.5, 0), 3);
    const add = (o, shade = true) => { o.castShadow = shade; o.receiveShadow = true; root.add(o); return o; };
    this.canvas = add(new THREE.Mesh(g, this.canvasMaterial));
    this.canvas.customDepthMaterial = view.depthMaterial;
    this.poles = [0, 1].map(() => add(new THREE.Mesh(kit.pole, this.insideMaterial)));
    this.poles.forEach((p) => { p.matrixAutoUpdate = false; });
    this.floor = add(new THREE.Mesh(kit.floor.clone(), this.insideMaterial), false);
    this.bed = add(new THREE.Mesh(kit.bed, this.bedMaterial), false);
    this.ropes = new Ropes(view.kitMaterial); root.add(this.ropes.mesh);
    this.pegs = add(new THREE.InstancedMesh(kit.peg, view.kitMaterial, 8)); this.pegs.frustumCulled = false;
    this.sliders = add(new THREE.InstancedMesh(kit.slider, view.kitMaterial, 2)); this.sliders.frustumCulled = false;
    this.bright = new THREE.InstancedMesh(kit.peg, view.glowMaterial, 8); this.bright.frustumCulled = false; root.add(this.bright);
    this.brightPoles = this.poles.map((p) => { const m = new THREE.Mesh(kit.pole, view.glowMaterial); m.matrix = p.matrix; m.matrixAutoUpdate = false; root.add(m); return m; });
    view.scene.add(root);
  }

  /** Become this tent. fresh: just laid out, and to be seen unrolling. */
  begin(t, fresh, time) {
    const { pat } = this.view, f = this.view.tents.frame(t);
    Object.assign(this, { t, f, time, air: [0, 0, 0], age: 0, spare: 0, gone: null, busy: 0, lean: [0.17, 0.17], raised: 0, slack: isUp(t) ? 0 : 1, aloft: t.got[4] || t.got[5] ? 1 : 0, tucked: 0, blown: time, open: t.open ? 1 : 0, slow: 0 });
    this.root.visible = true;
    this.root.matrix.makeBasis(_t.set(...f.across), _u.set(...f.up), _w.set(...f.along)).setPosition(...f.o);
    this.root.matrixWorldNeedsUpdate = true;
    this.inverse = this.root.matrix.clone().invert();
    this.down = [-f.across[1], -f.up[1], -f.along[1]];
    this.ground = this.survey();
    this.u.uDye.value.set(t.color); this.dye.set(t.color);
    this.when = STEPS.map((_, k) => (t.got[k] ? -100 : null));               // s: when each step was begun
    this.sunk = STEPS.map((s, k) => t.got[k] / s.blows);
    if (fresh) this.when.fill(null);
    this.from = STEPS.map(() => null);                                      // where what it holds was, then
    this.unroll = fresh ? 0 : 1;

    const guys = [1, -1].map((e, k) => {
      const points = [];
      for (let i = 1; i <= GUY_PARTS; i++) { const u = i / GUY_PARTS; points.push(0.1 * Math.sin(u * 5 + k), mix(isStanding(t) ? TOP : 0.05, 0.02, u), e * mix(HALF_L, GUY - 0.1, u)); }
      return { from: pat.ridge[k], points, length: GUY_ROPE };
    });
    const c = (this.cloth = new Cloth({ points: pat.at, tris: pat.tris, reins: pat.reins, ties: [0, 1].map((k) => pat.doors.map((d) => d.ties[k].edge)), density: 0.42, ropes: guys }));
    this.guyEnd = [0, 1].map((k) => c.ropes[k].ids[GUY_PARTS]);
    for (let k = 0; k < c.n0; k++) {
      const i = k * 3, x = c.P[i], y = c.P[i + 1], z = c.P[i + 2];
      if (isStanding(t)) c.P[i + 1] = y + this.ground(x, z) * (1 - y / TOP) + 0.015;
      else this.laid(k, 1, c.P);
    }
    c.still();
    // lay the groundsheet over the ground
    const S = this.view.kit.floor.attributes.position, D = this.floor.geometry.attributes.position;
    for (let k = 0; k < S.count; k++) D.setY(k, S.getY(k) + this.ground(S.getX(k), S.getZ(k)));
    D.needsUpdate = true; this.floor.geometry.computeVertexNormals();
    if (this.unroll === 1) for (let k = 0; k < 60; k++) { this.pins(0.02, 0); this.wind(STEP); c.step(STEP, this.down, this.ground); }
    this.draw(0);
  }

  /** The ground under and about it, in its own frame, as a function of x and z. */
  survey() {
    const { f } = this, isl = this.view.island, D = 0.1, nx = 31, nz = 57, x0 = -1.5, z0 = -2.8, H = new Float32Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const p = f.toWorld(x0 + i * D, 0, z0 + j * D); H[j * nx + i] = (isl.height(p[0], p[2]) - p[1]) * f.up[1]; }
    return (x, z) => {
      const u = Math.min(Math.max((x - x0) / D, 0), nx - 1.001), v = Math.min(Math.max((z - z0) / D, 0), nz - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * nx + i;
      return (H[o] * (1 - a) + H[o + 1] * a) * (1 - b) + (H[o + nx] * (1 - a) + H[o + nx + 1] * a) * b;
    };
  }

  /** Where point k lies with the tent k1 unrolled (0 a bundle by the door's end .. 1 flat), into P. */
  laid(k, k1, P) {
    const F = this.view.pat.flat, i = k * 3, x = F[i], z = F[i + 2], lift = REST + CLEAR + F[i + 1] * 0.006;
    const L = 2 * HALF_L, front = k1 * L, q = HALF_L - z, left = L - front, over = q - front;
    if (over <= 0) { P[i] = x; P[i + 1] = this.ground(x, z) + lift; P[i + 2] = z; return; }
    const big = Math.sqrt(0.045 ** 2 + left * 0.012), r = big - (big - 0.045) * (over / Math.max(left, 1e-3)) + lift * 0.3, turn = over / ((big + r) / 2), zc = HALF_L - front;
    P[i] = x; P[i + 1] = this.ground(x, zc) + big + 0.02 - r * Math.cos(turn); P[i + 2] = zc - r * Math.sin(turn);
  }

  /** Something happened to this tent. */
  hear(e) {
    if (e.t === 'hit') { this.when[e.step] ??= this.time; this.busy = 3; }
    else if (e.t === 'struck') { this.gone = 0; this.busy = 9; }
    else if (e.t === 'door') this.busy = 2;
  }

  /** Hold what is held, where it's held just now. */
  pins(dt, windK) {
    const { cloth: c, t, time, view: { pat } } = this, P = c.P, G = this.ground;
    const at = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
    const bring = (step, i, to, secs) => {                         // take hold of point i, and bring it there
      const w = this.when[step];
      if (w === null || this.gone !== null) { c.hold(i, null); return; }
      const from = (this.from[step] ??= at(i)), k = smooth(0, secs, time - w);
      c.hold(i, to.map((v, e) => mix(from[e], v, k) + (e === 1 ? 0.06 * Math.sin(Math.PI * k) : 0)));
    };
    pat.corners.forEach((i, k) => {
      const x = STEPS[k].side * HALF_W, z = STEPS[k].end * HALF_L;
      // till it's pegged, a corner stays where it was laid: canvas is heavy, and nobody has touched it
      if (this.when[k] === null && this.gone === null) c.hold(i, at(i)); else bring(k, i, [x, G(x, z) + 0.018, z], 0.35);
    });
    pat.sides.forEach((i, k) => { const x = STEPS[8 + k].side * (HALF_W + 0.008); bring(8 + k, i, [x, G(x, 0) + 0.018, 0], 0.35); });
    this.pole = [0, 1].map((k) => {
      const end = STEPS[4 + k].end, w = this.when[4 + k], guyed = this.when[6 + k] !== null;
      const since = w === null ? 0 : time - w, up = this.gone === null ? smooth(0, RAISE, since) : 1 - smooth(0.05, 0.75, this.gone);
      this.lean[k] = toward(this.lean[k], guyed ? -0.012 : 0.17, dt, 0.16);          // without its line it leans in on the canvas
      const sway = guyed ? 0 : 0.02 * Math.sin(time * 1.7 + k * 2) * (0.5 + windK);
      const a = mix(1.5, this.lean[k] + sway, up), z = end * (HALF_L - 0.012), foot = [0, G(0, z) + 0.004, z];
      const top = [0, foot[1] + (TOP + 0.004) * Math.cos(a), z - end * (TOP + 0.004) * Math.sin(a)];
      if (w === null || this.gone > 0.55) c.hold(pat.ridge[k], null);
      else { const from = (this.from[4 + k] ??= at(pat.ridge[k])), u = smooth(0, RAISE * 0.35, since); c.hold(pat.ridge[k], top.map((v, e) => mix(from[e], v, u))); }
      return { foot, a, end, in: smooth(0, RAISE * 0.3, since), on: w !== null };
    });
    if (this.when[5] !== null && this.gone === null) bring(5, pat.foot, [0, G(0, -HALF_L) + 0.018, -HALF_L], RAISE); else c.hold(pat.foot, null);
    [0, 1].forEach((k) => {
      const z = STEPS[6 + k].at[1], peg = [0, G(0, z) + 0.032, z - STEPS[6 + k].end * 0.012];
      bring(6 + k, this.guyEnd[k], peg, 0.35);
      const w = this.when[6 + k], R = c.ropes[k];
      if (w !== null && this.gone === null) {                       // hauled in until it's tight
        const i = pat.ridge[k] * 3, d = Math.hypot(P[i] - peg[0], P[i + 1] - peg[1], P[i + 2] - peg[2]);
        c.haul(R, mix(1, Math.min((d / GUY_ROPE) * 0.997, 1), smooth(0.2, 0.9, time - w)));
      } else c.haul(R, 1);
    });
    // the ridge: a taped edge, hung between the poles. The further apart they're pulled, the straighter it is
    const both = this.gone === null && this.when[4] !== null && this.when[5] !== null ? time - Math.max(this.when[4], this.when[5]) - RAISE : -1;
    const A = at(pat.ridge[0]), B = at(pat.ridge[1]), span = Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]), L = 2 * HALF_L * 1.0006, hang = Math.sqrt(Math.max(0, 0.375 * L * (L - span)));
    this.pull = both > 0 ? 1 - Math.exp(-dt / 0.14) : 0;
    for (const k of pat.spine) {
      if (pat.ridge.includes(k)) continue;
      if (both <= 0) { c.hold(k, null); continue; }
      const u = (HALF_L - pat.at[k * 3 + 2]) / (2 * HALF_L), was = at(k), s = hang + 0.0012 * breeze(windK) * Math.sin(time * 5.1 + u * 4) * Math.sin(time * 2.2);
      c.hold(k, [0, 1, 2].map((e) => was[e] + (mix(A[e], B[e], u) - (e === 1 ? s * 4 * u * (1 - u) : 0) - was[e]) * this.pull));
    }
    // each wall on its own side: lifted out of the fold it was packed in, one can come up through the other below the ridge
    if (both > 0) for (const k of pat.walls) {
      const i = k * 3, side = Math.sign(pat.at[i]), least = 0.3 * Math.abs(pat.at[i]), x = P[i] * side;
      if (x < least) { const by = side * (least - x) * (1 - Math.exp(-dt / 0.03)); P[i] += by; c.Q[i] += by; }
    }
    // the door: tied shut with its tapes, tied back to its seams, or undone to crawl through
    this.shutFor = isUp(t) && !t.open && this.gone === null && !(this.pushed > 0.1) ? (this.shutFor ?? 0) + dt : 0;
    [0, 1].forEach((k) => c.tie(k, this.shutFor > 0.5 ? Math.max(0.135, Math.min(c.L[c.knots + k], c.between(k)) - dt * 0.6) : null));
    this.open = toward(this.open, t.open && this.gone === null ? 1 : 0, dt, 0.18);
    const tied = t.open && this.gone === null;
    for (const d of pat.doors) for (const tie of d.ties) {
      if (!tied) { c.hold(tie.edge, null); continue; }
      const s = at(tie.seam), e = at(tie.edge), k = 1 - Math.exp(-dt / 0.16);
      c.hold(tie.edge, [s[0] - d.s * 0.035, s[1] + 0.01, s[2] + 0.055].map((v, n) => e[n] + (v - e[n]) * k));
    }
    // folded cloth lies in layers until there's a pole under it
    this.raised = toward(this.raised, isStanding(t) && this.gone === null ? 1 : 0, dt, 0.5);
    this.slack = toward(this.slack, isUp(t) && this.gone === null ? 0 : 1, dt, 0.5);
    const F = pat.flat;
    for (let k = 0; k < c.n0; k++) c.off[k] = REST + CLEAR * this.slack + F[k * 3 + 1] * 0.006 * (1 - this.raised);
    for (let k = c.n0; k < c.n; k++) c.off[k] = 0.006;
  }

  wind(h) { this.cloth.blow(this.air, h); }

  update(time, dt, windK, camera, bodies) {
    this.time = time; this.age += dt;
    this.u.uDye.value.lerp(this.dye.set(this.t.color), 1 - Math.exp(-dt / 0.35));
    this.tucked = toward(this.tucked, this.view.abed(this.t) ? 1 : 0, dt, 0.3);
    this.u.uIn.value = this.tucked * (1 + 0.045 * Math.sin(time * 1.5 + this.f.o[0]));       // breathing
    const { cloth: c, f } = this, p = camera.position, d = Math.hypot(p.x - f.o[0], p.z - f.o[2]);
    this.d = d;
    if (this.gone !== null) this.gone += dt;
    this.root.visible = d < FAR;
    this.busy = Math.max(0, this.busy - dt);
    this.sunk = this.sunk.map((v, k) => toward(v, this.gone === null ? this.t.got[k] / STEPS[k].blows : 0, dt, 0.05));
    if (this.unroll < 1) {
      this.unroll = Math.min(1, this.unroll + dt / ROLL);
      const k = 1 - (1 - this.unroll) ** 1.7;
      for (let i = 0; i < c.n0; i++) this.laid(i, k, c.P);
      this.coil(); c.still(); this.pole ??= []; this.pins(0, 0); this.draw(d);
      return;
    }
    if (this.gone > FALL) {                                         // straightened out, and rolled up
      const g = this.gone - FALL, k = smooth(0, GATHER, g);
      this.heap ??= c.P.slice();
      const roll = 1 - smooth(GATHER, GATHER + 1.3, g);
      for (let i = 0; i < c.n0; i++) { this.laid(i, roll, c.P); if (k < 1) for (let e = 0; e < 3; e++) c.P[i * 3 + e] = mix(this.heap[i * 3 + e], c.P[i * 3 + e], k); }
      for (let i = c.n0 * 3; i < c.n * 3; i += 3) { c.P[i] = mix(this.heap[i], 0, k); c.P[i + 1] = mix(this.heap[i + 1], this.ground(0, HALF_L) + 0.05, k); c.P[i + 2] = mix(this.heap[i + 2], HALF_L - 0.1, k); }
      this.draw(d);
      if (g > GATHER + 1.5) this.over = true;
      return;
    }
    this.heap = null;
    // the wind here, in the tent's own frame
    this.aloft = toward(this.aloft, this.when[4] === null && this.when[5] === null ? 0 : 1, dt, 0.8);
    const U = breeze(windK) * mix(0.3, 1, this.aloft), t = time, s1 = Math.sin(t * 0.43 + f.o[0]) + Math.sin(t * 0.91 + f.o[2] * 0.7), push = U * (0.8 + 0.24 * s1 + 0.14 * Math.sin(t * 2.3 + s1 * 2));
    const WIND = atmos.uWindDir.value;                                // the way the wind blows, as it does on the rain
    const wx = WIND.x * push, wz = WIND.y * push;
    const air = (this.air = [f.across, f.up, f.along].map((e) => e[0] * wx + e[2] * wz)), dx = air[0] / (push || 1), dz = air[2] / (push || 1);
    const g = (this.blown += U * dt);                               // m of wind gone by: the gusts ride on it, whatever the weather is turning to
    const calm = d > MID && this.busy <= 0;
    if (!calm) {
      const full = d < NEAR || this.busy > 0;
      this.slow ^= 1;
      if (full || this.slow) {
        this.spare += dt * (!full ? 0.7 : this.first || this.busy > 0 ? 1 : 0.5);      // in a camp of several, the others move a little lazily: half the work
        const n = Math.min(Math.floor(this.spare / STEP), MOST);
        this.spare = Math.min(this.spare - n * STEP, STEP);
        this.pins(dt, windK);
        c.gusts((x, y, z) => {
          const along = x * dx + z * dz, across = z * dx - x * dz;
          return (0.35 + 0.65 * Math.min(1, (y + 0.1) / 0.8)) * (1 + 0.26 * Math.sin(along * 2.1 - g * 1.3 + across * 1.7) + 0.2 * Math.sin(along * 5.3 + y * 3 - g * 2.9) + 0.14 * Math.sin(across * 6.1 + y * 4.3 - g * 1.7));
        });
        // whoever is going through the door pushes it aside
        let body = null;
        for (const b of bodies) {
          const [x, , z] = f.toLocal(b.x, b.y, b.z);
          if (Math.abs(x) < 0.6 && z > 0.55 && z < 1.9) body = { x, z, r: 0.27, low: -1, high: 0.85 };
        }
        this.pushed = toward(this.pushed ?? 0, body ? 1 : 0, dt, 0.1);
        for (let k = 0; k < n; k++) { this.wind(STEP); c.step(STEP, this.down, this.ground, body, this.view.pat.soft); }
        this.draw(d);
      } else this.move(d);
    } else this.move(d);
    const shut = isUp(this.t) ? 1 : smooth(0.6, 1, this.raised) * 0.8;
    this.u.uShut.value = toward(this.u.uShut.value, this.gone === null ? shut : 0, dt, 0.4);
    this.u.uAjar.value = Math.max(this.open, this.pushed ?? 0);
  }

  /** The guy lines, coiled on the ground at the bundle's end until it's unrolled. */
  coil() {
    const { cloth: c } = this, e = this.view.pat.ridge;
    c.ropes.forEach((r, k) => r.ids.forEach((i, n) => {
      if (!n) return;
      const a = n * 1.3, end = STEPS[4 + k].end, x = c.P[e[k] * 3], z = c.P[e[k] * 3 + 2];
      c.P.set([x - 0.12 + 0.07 * Math.cos(a), this.ground(x, z) + 0.01 + 0.002 * n, (this.unroll < 0.98 && k ? z : end * (HALF_L + 0.13)) + 0.07 * Math.sin(a)], i * 3);
    }));
  }

  /** Put the cloth, the ropes and the hardware on screen. */
  draw(d) {
    const { cloth: c, geometry: g, view: { pat } } = this, P = c.P, O = g.attributes.position.array, N = g.attributes.normal.array, I = pat.index, map = pat.map;
    for (let v = 0; v < map.length; v++) { const i = map[v] * 3; O[v * 3] = P[i]; O[v * 3 + 1] = P[i + 1]; O[v * 3 + 2] = P[i + 2]; }
    N.fill(0);
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, e = I[t + 2] * 3;
      const ux = O[b] - O[a], uy = O[b + 1] - O[a + 1], uz = O[b + 2] - O[a + 2], vx = O[e] - O[a], vy = O[e + 1] - O[a + 1], vz = O[e + 2] - O[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      N[a] += nx; N[a + 1] += ny; N[a + 2] += nz; N[b] += nx; N[b + 1] += ny; N[b + 2] += nz; N[e] += nx; N[e + 1] += ny; N[e + 2] += nz;
    }
    for (let v = 0; v < N.length; v += 3) { const l = Math.sqrt(N[v] * N[v] + N[v + 1] * N[v + 1] + N[v + 2] * N[v + 2]) || 1; N[v] /= l; N[v + 1] /= l; N[v + 2] /= l; }
    g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true;
    this.move(d);
  }

  /** The hardware alone, which moves whether or not the cloth does. */
  move(d) {
    const { cloth: c, view: { pat, kit }, t } = this, P = c.P, G = this.ground, at = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
    const near = d < HELP && this.gone === null && this.unroll === 1, leaving = this.gone !== null;
    const thick = (r) => Math.max(r, d * 0.00062);                  // never thinner than the screen can show
    // pegs: the ones in use, and where the next ones go
    let n = 0, b = 0;
    STEPS.forEach((s, k) => {
      if (s.kind === 'pole') return;
      const began = this.when[k] !== null, next = isOpen(t, k) && near;
      if ((!began && !next) || (leaving && this.gone > 0.5)) return;
      const out = new THREE.Vector3(s.side * (s.kind === 'guy' ? 0 : 1), 0, s.end * (s.kind === 'side' ? 0 : 1)).normalize();
      _q.setFromUnitVectors(Y, _p.copy(out).multiplyScalar(0.24 + 0.1 * (1 - this.sunk[k])).add(Y).normalize()).multiply(_r.setFromUnitVectors(X, out));      // leaning away, its notch outward
      const lift = SINK * (1 - this.sunk[k]) + (leaving ? this.gone * 0.4 : 0);
      _m.compose(_p.set(s.at[0], G(...s.at), s.at[1]).addScaledVector(out, lift * 0.28).addScaledVector(Y, lift), _q, _s.set(1, 1, 1));
      if (next && !began) this.bright.setMatrixAt(b++, _m); else this.pegs.setMatrixAt(n++, _m);
    });
    this.pegs.count = n; this.bright.count = b; this.pegs.visible = n > 0; this.bright.visible = b > 0;
    this.pegs.instanceMatrix.needsUpdate = this.bright.instanceMatrix.needsUpdate = true;
    // poles: lying across their end until they're raised
    this.poles.forEach((m, k) => {
      const p = this.pole?.[k], end = STEPS[4 + k].end, z0 = STEPS[4 + k].at[1];
      const lying = _q.setFromAxisAngle(_t.set(0, 0, 1), Math.PI / 2 + 0.06).clone(), rest = new THREE.Vector3(TOP / 2, G(TOP / 2, z0) + 0.022, z0);
      m.visible = this.unroll === 1 && !(this.gone > 0.75);
      if (p?.on || leaving) {
        _r.setFromAxisAngle(_t.set(1, 0, 0), -end * (p?.a ?? 1.5));
        _m.compose(rest.lerp(_p.set(...(p?.foot ?? [0, 0, 0])), p?.in ?? 1), lying.slerp(_r, p?.in ?? 1), _s);
      } else _m.compose(rest, lying, _s);
      m.matrix.copy(_m); m.matrixWorldNeedsUpdate = true;
      const bright = this.brightPoles[k];
      bright.visible = m.visible && near && isOpen(t, 4 + k); if (bright.visible) m.visible = false;
      bright.matrixWorldNeedsUpdate = true;
    });
    // lines and loops
    c.ropes.forEach((r, k) => {
      const pts = r.ids.map(at), neck = pts[0];
      neck[1] += 0.004;
      this.ropes.lay(k, pts, thick(0.0034), X);
      const a = pts[6], e = pts[7];                                 // the slider sits on the line, a hand above reach of the peg
      _q.setFromUnitVectors(Y, _t.set(a[0] - e[0], a[1] - e[1], a[2] - e[2]).normalize());
      _m.compose(_p.set((a[0] + e[0]) / 2, (a[1] + e[1]) / 2, (a[2] + e[2]) / 2), _q, _s);
      this.sliders.setMatrixAt(k, _m);
    });
    this.sliders.instanceMatrix.needsUpdate = true; this.sliders.visible = this.ropes.mesh.visible = d < 120 && !(this.gone > FALL + GATHER);
    [0, 1, 2, 3, 8, 9].forEach((k, l) => {
      const s = STEPS[k], i = k < 4 ? pat.corners[k] : pat.sides[k - 8], e = at(i), held = this.when[k] !== null && !leaving;
      const ox = s.side, oz = s.kind === 'side' ? 0 : s.end, ol = Math.hypot(ox, oz), dx = ox / ol, dz = oz / ol;
      const peg = held ? [s.at[0], G(...s.at) + 0.03 + SINK * (1 - this.sunk[k]) * 0.9, s.at[1]] : [e[0] + dx * 0.08, G(e[0] + dx * 0.08, e[2] + dz * 0.08) + 0.012, e[2] + dz * 0.08];
      const w = held ? 0.015 : 0.022, start = [e[0] + dx * 0.012, e[1] + 0.006, e[2] + dz * 0.012], side = [-dz * w, dx * w], B = (u) => [peg[0] + dx * u, peg[1], peg[2] + dz * u];
      const m1 = B(0.004), m2 = B(0.016), m3 = B(0.021);
      const line = [start, [mix(start[0], m1[0], 0.5) + side[0] * 0.5, mix(start[1], m1[1], 0.5), mix(start[2], m1[2], 0.5) + side[1] * 0.5], [m1[0] + side[0], m1[1], m1[2] + side[1]], [m2[0] + side[0] * 0.8, m2[1], m2[2] + side[1] * 0.8], m3,
        [m2[0] - side[0] * 0.8, m2[1], m2[2] - side[1] * 0.8], [m1[0] - side[0], m1[1], m1[2] - side[1]], [mix(start[0], m1[0], 0.5) - side[0] * 0.5, mix(start[1], m1[1], 0.5), mix(start[2], m1[2], 0.5) - side[1] * 0.5], start];
      this.ropes.lay(2 + l, line, thick(0.0028), Y);
    });
    this.ropes.done();
    // the floor unrolls with the tent; the bed is made once it stands
    const all = kit.floor.index.count, rolled = this.unroll < 1 ? 1 - (1 - this.unroll) ** 1.7 : this.gone > FALL ? 1 - smooth(FALL + GATHER, FALL + GATHER + 1.3, this.gone) : 1, shown = Math.floor((rolled * all) / (26 * 6)) * 26 * 6;
    this.floor.geometry.setDrawRange(all - shown, shown);
    this.bed.visible = isUp(t) && !(this.gone > 0.2) && d < 90;
    this.bed.position.y = G(0, 0);
  }
}

// ------------------------------------------------------------------ all of them

export class TentView {
  constructor(scene, tents, island, shadowed) {
    Object.assign(this, { scene, tents, island, shadowed });
    this.rigs = [];                     // in use
    this.spares = [];
    this.onMoved = () => {};            // tents came or went: the plants have to make way, till the last is packed
    this.abed = () => false;            // (tent) is its owner in the bed in it?
    this.bodies = () => [];             // who might be going through a door, [{ x, y, z }] in the world
    this.time = 0;
    tents.onEvent = (e, t) => {
      if (e.t === 'laid') this.take(t, true);
      else this.rigs.find((r) => r.t === t)?.hear(e);
      this.onEvent?.(e, t);
    };
    tents.onChange = () => { this.changed = true; };
  }

  async load() {
    const tl = new THREE.TextureLoader(), gl = new GLTFLoader();
    const [canvas, kit, data, marks] = await Promise.all([gl.loadAsync('assets/models/tent_canvas.glb'), gl.loadAsync('assets/models/tent_kit.glb'), tl.loadAsync('assets/textures/tent_data.png'), tl.loadAsync('assets/textures/tent_marks.png')]);
    for (const t of [data, marks]) { t.flipY = false; t.anisotropy = 8; t.colorSpace = THREE.NoColorSpace; }
    this.maps = { data, marks };
    const panels = {};
    this.kit = {};
    canvas.scene.traverse((o) => { if (o.isMesh) panels[o.name] = o.geometry; });
    kit.scene.traverse((o) => { if (o.isMesh) this.kit[o.name] = o.geometry; });
    this.pat = pattern(panels);
    this.pat.soft = this.pat.doors.flatMap((d) => d.loose);
    this.depthMaterial = shadowMaterial();
    this.kitMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
    this.glowMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, emissive: 0xf0a03c });
    this.shadowed(this.kitMaterial); this.shadowed(this.glowMaterial);

    // a see-through one, for choosing where it goes
    const g = new THREE.BufferGeometry(), P = new Float32Array(this.pat.map.length * 3);
    this.pat.map.forEach((i, v) => { for (let e = 0; e < 3; e++) P[v * 3 + e] = this.pat.at[i * 3 + e]; });
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(this.pat.index); g.computeVertexNormals();
    this.ghostMaterial = new THREE.MeshStandardMaterial({ roughness: 1, transparent: true, opacity: 0.4, side: THREE.DoubleSide });
    this.ghost = new THREE.Mesh(g, this.ghostMaterial);
    this.ghost.matrixAutoUpdate = false; this.ghost.visible = false; this.ghost.frustumCulled = false;
    this.scene.add(this.ghost);
    this.spares.push(new Rig(this)); this.spares[0].root.visible = false;
  }

  /** Show where a tent would go: at, its frame (tents.js), or null to hide; ok or not. */
  propose(at, ok) {
    this.ghost.visible = !!at;
    if (!at) return;
    this.ghost.matrix.makeBasis(_t.set(...at.across), _u.set(...at.up), _w.set(...at.along)).setPosition(...at.o);
    this.ghost.matrixWorldNeedsUpdate = true;
    this.ghostMaterial.color.set(ok ? 0x7a6a48 : 0x8a2014); this.ghostMaterial.emissive.copy(this.ghostMaterial.color).multiplyScalar(0.12 * (this.dim ?? 1));
  }

  take(t, fresh) {
    const r = this.spares.pop() ?? new Rig(this);
    r.over = false; r.heap = null;
    r.begin(t, fresh, this.time);
    this.rigs.push(r);
  }

  give(r) { r.root.visible = false; this.rigs.splice(this.rigs.indexOf(r), 1); this.spares.push(r); }

  /** What the canvas is, for shadows from a fire. */
  casters() { return this.rigs.filter((r) => r.root.visible && r.d < 60).map((r) => r.canvas); }

  update(camera, time, dt, windK, exposure) {
    this.time = time; this.dim = 1.6 / exposure;
    if (this.changed) {                                     // joined a game, left one, or a tent came or went
      const all = new Set(this.tents.all.values());
      for (const r of [...this.rigs]) if (!all.has(r.t) && r.gone === null) this.give(r);
      for (const t of all) if (!this.rigs.some((r) => r.t === t)) this.take(t, false);
    }
    this.glowMaterial.emissiveIntensity = (0.5 + 0.25 * Math.sin(time * 4)) * this.dim;
    const bodies = this.bodies(), first = Math.min(...this.rigs.map((r) => r.d ?? 0));
    let dry = null;
    for (const r of [...this.rigs]) {
      r.first = (r.d ?? 0) <= first;
      r.update(time, dt, windK, camera, bodies);
      if (r.over) { this.give(r); this.changed = true; continue; }
      if (r.raised > 0.9 && (!dry || r.d < dry.d)) dry = r;
    }
    shelter.uShelterOn.value = dry && dry.d < 25 ? 1 : 0;
    if (dry) shelter.uShelter.value.copy(dry.inverse);
    // the ground is drawn coarser than it is, and would come up through a groundsheet here and there
    const floors = this.rigs.filter((r) => r.unroll === 1 && r.gone === null && r.d < NEAR * 2).sort((a, b) => a.d - b.d).slice(0, FLOORS);
    floors.forEach((r, i) => terrainUniforms.uFloor.value[i].copy(r.inverse));
    terrainUniforms.uFloors.value = floors.length;
    if (this.changed) { this.changed = false; this.onMoved(this.rigs.map((r) => r.t)); this.onSync?.(); }
  }
}
