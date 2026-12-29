// Draws what lies on the ground to be picked up (src/game/loose.js): the island's loose wood from
// small squares the workers fill in, less what has been taken, plus what players have dropped.
// Also says what is near enough to reach, and lights up the piece the player is looking at.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ITEMS } from '../game/items.js';
import { WOOD } from '../world/wood.js';
import { fishingModels } from './fishingView.js';
import { Instances, fadeOut, rgNormals, tex } from './flora.js';

const TILE = 32, FAR = 90;      // m
const NEAR = 10;                // pieces this close are listed for picking up
const PILE = 3;                 // a dropped stack shows this many at most

/** Bark and bare wood, coloured by the vertex colours of blender/wood.py and blender/snags.py.
 *  target: the spot to light up, and how much. more(shader): further changes; key: their name. */
export function woodMaterial(target, far, key = 'wood', more = () => {}) {
  const m = new THREE.MeshStandardMaterial({ map: tex('bark_albedo', true, true), normalMap: tex('bark_data', false, true), roughness: 0.92 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uTarget = target;
    rgNormals(s);
    fadeOut(s, far);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 color; uniform vec4 uTarget; varying vec3 vWood; varying float vGlow;')
      .replace('#include <fog_vertex>', `#include <fog_vertex>
        vWood = color.rgb;
        vec3 at = vec3(0.0);
        #ifdef USE_INSTANCING
          at = instanceMatrix[3].xyz;
        #endif
        vGlow = distance(at, uTarget.xyz) < 0.2 ? uTarget.w : 0.0;   // wide enough to take in the rest of a pile`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWood; varying float vGlow;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        // see blender/wood.py: r occlusion, g bare wood, b moss on bark or silvering on bare wood.
        // clamped: multisampling extrapolates past the triangle (see CLAMP_NOTE in flora.js)
        vec3 wd = clamp(vWood, 0.0, 1.0);
        float grain = dot(diffuseColor.rgb, vec3(1.0)) * 3.0;
        vec3 barkC = diffuseColor.rgb * 2.3 + vec3(0.02, 0.013, 0.008);   // paler than on the trees, to be found by
        barkC = mix(barkC, vec3(0.085, 0.13, 0.03) * (0.6 + grain), smoothstep(0.3, 0.75, wd.b));
        vec3 bareC = mix(vec3(0.46, 0.3, 0.155), vec3(0.42, 0.39, 0.345), wd.b) * (0.72 + 0.4 * min(grain, 1.0));
        diffuseColor.rgb = mix(barkC, bareC, smoothstep(0.3, 0.7, wd.g)) * wd.r;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += vGlow * (diffuseColor.rgb * 0.45 + vec3(0.085, 0.058, 0.026));`);
    more(s);
  };
  m.customProgramCacheKey = () => key;
  return m;
}

/** A fish, colored as it was modeled (blender/fishing.py), and lit up like the wood. */
function fishMaterial(target, far) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 });
  m.defines = { ...m.defines, LAMP_CLOSE: '' };
  m.onBeforeCompile = (s) => {
    s.uniforms.uTarget = target;
    fadeOut(s, far);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec4 uTarget; varying float vGlow;')
      .replace('#include <fog_vertex>', `#include <fog_vertex>
        vGlow = 0.0;
        #ifdef USE_INSTANCING
          vGlow = distance(instanceMatrix[3].xyz, uTarget.xyz) < 0.2 ? uTarget.w : 0.0;
        #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGlow;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += vGlow * (diffuseColor.rgb * 0.3 + vec3(0.03, 0.02, 0.01));`);
  };
  m.customProgramCacheKey = () => 'looseFish';
  return m;
}
/** One lying on its side along x, as wood does, the size most of them are. */
const LIES = { cutthroat: 0.38, dolly: 0.42, steelhead: 0.62, rockfish: 0.38, lingcod: 0.70, halibut: 0.85, char: 0.35, herring: 0.25 };          // m long, about as they usually are
const lyingFish = (g, long) => g.clone().rotateZ(Math.PI / 2).rotateY(Math.PI / 2).scale(long, long, long).translate(0, 0.057 * long, 0);

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YZX'), _p = new THREE.Vector3(), _s = new THREE.Vector3();
function lying(x, y, z, scale, rot, pitch) {
  _q.setFromEuler(_e.set(0, rot, pitch));
  return _m.compose(_p.set(x, y, z), _q, _s.setScalar(scale));
}

export class LooseView {
  constructor(scene, pool, loose) {
    Object.assign(this, { scene, pool, loose });
    this.tiles = new Map();                                     // 'i:j' → { i, j, pieces } | 'asked'
    this.last = new THREE.Vector3(1e9, 0, 0);
    this.near = [];                                             // what could be picked up, close by
    this.target = { value: new THREE.Vector4(0, -1e6, 0, 0) };  // the piece lit up: where it is, how much
    this.count = 0;
    loose.onChange = () => { this.dirty = true; };
  }

  async load() {
    const glb = await new GLTFLoader().loadAsync('assets/models/wood.glb');
    const { geo: fish } = await fishingModels();
    this.material = woodMaterial(this.target, FAR);
    this.fishes = fishMaterial(this.target, FAR);
    this.models = {};                                           // item → its looks, each drawn as instances
    const geo = {};
    glb.scene.traverse((o) => { if (o.isMesh) geo[o.name] = o.geometry; });
    for (const id of Object.keys(ITEMS)) {
      this.models[id] = ITEMS[id].fish ? [new Instances(lyingFish(fish[id], LIES[id]), this.fishes, 8, this.scene, { outdoors: false })]
        : Array.from({ length: ITEMS[id].looks }, (_, k) => new Instances(geo[`${id}_${k}`], this.material, 256, this.scene, { outdoors: false }));
    }
  }

  /** Show nothing lying on these spots, [{ x, z, cave }]: where campfires and tents stand. (cave: it's in one, and hides nothing on the hill over it, nor the other way round.) */
  clear(spots) { this.spots = spots; this.dirty = true; }

  light(piece, k = 1) {
    if (piece) this.target.value.set(piece.x, piece.y, piece.z, k); else this.target.value.w = 0;
  }

  update(camera) {
    const c = camera.position;
    const n = Math.ceil(FAR / TILE), ci = Math.floor(c.x / TILE), cj = Math.floor(c.z / TILE);
    for (let j = cj - n; j <= cj + n; j++) for (let i = ci - n; i <= ci + n; i++) {
      const k = `${i}:${j}`;
      if (this.tiles.has(k)) continue;
      const d = Math.hypot((i + 0.5) * TILE - c.x, (j + 0.5) * TILE - c.z);
      if (d > FAR + TILE) continue;
      this.tiles.set(k, 'asked');
      this.pool.run({ type: 'wood', x0: i * TILE, z0: j * TILE, size: TILE }, 1.5 + d / 50).then((r) => {
        if (!r) { this.tiles.delete(k); return; }
        const pieces = [], A = r.wood;
        for (let t = 0; t < A.length; t += 10) {
          pieces.push({ id: `${A[t]},${A[t + 1]}`, x: A[t + 2], y: A[t + 3], z: A[t + 4], scale: A[t + 5], rot: A[t + 6], pitch: A[t + 7], item: WOOD[A[t + 8]], look: A[t + 9], n: 1 });
        }
        this.tiles.set(k, { i, j, pieces });
        this.dirty = true;
      });
    }
    if (this.dirty || this.last.distanceToSquared(c) > 4) { this.rebuild(c); this.last.copy(c); this.dirty = false; }
  }

  rebuild(c) {
    const shown = [];
    this.near = [];
    const see = (p) => {
      const d2 = (p.x - c.x) ** 2 + (p.z - c.z) ** 2;
      if (d2 > FAR * FAR || this.spots?.some((s) => (s.x - p.x) ** 2 + (s.z - p.z) ** 2 < 1 && !!s.cave === !!p.cave)) return;
      if (d2 < NEAR * NEAR) this.near.push(p);
      shown.push(p);
    };
    for (const [k, t] of this.tiles) {
      if (t === 'asked') continue;
      if (Math.hypot((t.i + 0.5) * TILE - c.x, (t.j + 0.5) * TILE - c.z) > FAR + 2 * TILE) { this.tiles.delete(k); continue; }
      for (const p of t.pieces) if (!this.loose.gone.has(p.id)) see(p);
    }
    for (const d of this.loose.drops.values()) see(d);

    const need = {};
    for (const p of shown) need[p.item] = (need[p.item] ?? 0) + Math.min(p.n, PILE);
    for (const [id, looks] of Object.entries(this.models)) looks.forEach((m) => m.begin(need[id] ?? 0));
    for (const p of shown) {
      const looks = this.models[p.item], look = p.look ?? Number(p.id.slice(1)) % looks.length;
      looks[look].push(lying(p.x, p.y, p.z, p.scale ?? 1, p.rot, p.pitch));
      // a dropped stack: a few more across it
      for (let k = 1; k < Math.min(p.n, PILE); k++) {
        const side = (k === 1 ? 1 : -1) * 0.13;
        looks[(look + k) % looks.length].push(lying(p.x + Math.sin(p.rot) * side, p.y + 0.02 * k, p.z + Math.cos(p.rot) * side, 0.92, p.rot + (k === 1 ? 0.35 : -0.5), p.pitch));
      }
    }
    this.count = 0;
    for (const looks of Object.values(this.models)) looks.forEach((m) => { m.end(); this.count += m.n; });
  }
}
