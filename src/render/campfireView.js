// Draws the campfires (src/game/fires.js): the ring, the ash and coals, and the wood on them, piece by
// piece. Each piece remembers when it was laid on: it drops in, chars from the middle out, cracks and
// glows, and at last sinks into the bed. Everything the flames, the light and the ground need to know
// about a fire (how high it burns, how hot its bed is, the sparks thrown when it's fed) is kept here.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { fadeOut, rgNormals } from './flora.js';
import { LIT, fireUniforms } from './fireLight.js';
import { terrainUniforms } from './terrainMaterial.js';

const PIECES = 10, MAX = 48, FAR = 260;
const FROM = [0, 0, 0.3, 1.3, 2.3, 3.3, 6.5, 10.5, 14.5, 18.5];   // fuel each piece of wood needs (0: always there)
const CHAR_HOURS = 5;                   // in-game hours until a piece is burnt right through

const smooth = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
const toward = (v, to, dt, secs) => v + (to - v) * (1 - Math.exp(-dt / secs));

/** Where a fire stands: tipped to the ground a little, so the stones sit on a slope. island: what's under it (Fires.bed). */
export function seat(island, x, z, rot, out = new THREE.Matrix4()) {
  const r = 0.7, dx = (island.height(x + r, z) - island.height(x - r, z)) / (2 * r), dz = (island.height(x, z + r) - island.height(x, z - r)) / (2 * r);
  const y = (island.height(x + r, z) + island.height(x - r, z) + island.height(x, z + r) + island.height(x, z - r)) / 4;
  const up = new THREE.Vector3(-dx, 1, -dz).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), up).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot));
  return out.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1));
}

/** The campfire's surface. `state`: a small table, a row to each fire: [0] the bed (heat, soot),
 *  [1..10] the wood (how much of it is there, how far burnt, how far above its place). */
function campfireMaterial(state, maps, ghost = null) {
  const m = new THREE.MeshStandardMaterial({ map: maps.albedo, normalMap: maps.data, roughness: 0.88, transparent: !!ghost });
  m.onBeforeCompile = (s) => {
    s.uniforms.tState = { value: state }; s.uniforms.tEmber = { value: maps.data }; s.uniforms.uTime = { value: 0 };
    s.uniforms.uGhost = ghost ?? { value: new THREE.Vector4(0, 0, 0, 0) }; s.uniforms.uWet = terrainUniforms.uWet; s.uniforms.uSnowCover = terrainUniforms.uSnowCover;
    m.userData.time = s.uniforms.uTime;
    rgNormals(s);
    fadeOut(s, FAR);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 color; uniform highp sampler2D tState; varying vec4 vFire; varying vec4 vPiece; varying vec3 vIn;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        int piece = int(color.g * 16.0 + 0.5), row = 0;
        #ifdef USE_INSTANCING
          row = gl_InstanceID;
        #endif
        vec4 bed = texelFetch(tState, ivec2(0, row), 0), st = piece > 0 ? texelFetch(tState, ivec2(piece, row), 0) : vec4(1.0, 0.0, 0.0, 0.0);
        vFire = bed; vPiece = vec4(st.xy, float(piece), color.r); vIn = position;
        transformed.y += st.z - 0.16 * (1.0 - st.x) * step(0.5, float(piece));            // dropping in; sinking as it goes
        if (piece > 0) transformed.xz *= mix(0.7, 1.0, st.x);
        if (st.x <= 0.0) transformed = vec3(0.0, -1.0, 0.0);`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D tEmber; uniform float uTime, uWet, uSnowCover; uniform vec4 uGhost; varying vec4 vFire; varying vec4 vPiece; varying vec3 vIn;
        float ember;
        float hash1(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float slow(vec3 x) {
          vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(hash1(i), hash1(i + vec3(1, 0, 0)), f.x), mix(hash1(i + vec3(0, 1, 0)), hash1(i + vec3(1, 1, 0)), f.x), f.y),
                     mix(mix(hash1(i + vec3(0, 0, 1)), hash1(i + vec3(1, 0, 1)), f.x), mix(hash1(i + vec3(0, 1, 1)), hash1(i + vec3(1, 1, 1)), f.x), f.y), f.z);
        }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float crack = texture2D(tEmber, vMapUv).b, prone = clamp(vPiece.w, 0.0, 1.0), heat = vFire.x;
        float breath = 0.55 + 0.45 * slow(vIn * 9.0 + vec3(0.0, -uTime * 0.55, uTime * 0.23)) + 0.35 * (slow(vIn * 31.0 + uTime * 0.9) - 0.5);
        ember = 0.0;
        if (vPiece.z > 0.5) {                                                // wood: chars where it's hottest first
          float burnt = smoothstep(0.0, 0.3, prone + 1.25 * vPiece.y - 1.0);
          float charred = burnt * (0.93 + 0.07 * crack);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.014, 0.0125, 0.012) + 0.02 * diffuseColor.rgb, charred);
          float rim = burnt * (1.0 - burnt) * 4.0;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.07, 0.03, 0.012), rim * 0.5);
          float ash = burnt * smoothstep(0.55, 1.0, vPiece.y) * smoothstep(0.35, 0.8, slow(vIn * 40.0)) * smoothstep(0.1, 0.8, normalize(vNormal).y + 0.4);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3, 0.29, 0.28), ash * 0.55);
          ember = heat * burnt * crack * smoothstep(0.25, 0.95, prone * 0.8 + 0.4 * vPiece.y) * breath * 1.1 + heat * rim * 0.12;
        } else if (length(vIn.xz) < 0.5) {                                   // the bed
          ember = heat * smoothstep(0.08, 0.75, prone) * (crack * 1.15 + 0.1) * breath;
          diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - 0.3 * heat), mix(diffuseColor.rgb, vec3(0.36, 0.34, 0.32), 0.45) * 1.15, (1.0 - smoothstep(0.0, 0.5, heat)) * vFire.y);   // cold ash is pale
        } else diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.2, 0.17, 0.15), smoothstep(0.1, 1.0, prone) * (0.25 + 0.6 * vFire.y));
        diffuseColor.rgb *= 1.0 - 0.3 * uWet * (1.0 - heat) * (1.0 - vFire.w);          // w: under a roof
        if (uGhost.w > 0.0) { diffuseColor = vec4(diffuseColor.rgb * uGhost.rgb * 1.6, 0.8); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        ember = clamp(ember, 0.0, 1.5);
        // dull red, orange, then nearly yellow where it's hottest
        totalEmissiveRadiance += (vec3(1.0, 0.055, 0.004) * smoothstep(0.02, 0.35, ember) * 0.9 + vec3(1.0, 0.24, 0.02) * smoothstep(0.2, 0.7, ember) * 2.2
          + vec3(1.0, 0.6, 0.2) * smoothstep(0.6, 1.2, ember) * 3.0) * vFire.z;
        if (uGhost.w > 0.0) totalEmissiveRadiance += (diffuseColor.rgb * 0.75 + uGhost.rgb * 0.02) * (0.35 + 0.65 * smoothstep(-0.3, 1.0, dot(normal, normalize(vec3(-0.4, 0.8, 0.5))))) * uGhost.w;   // its own soft light, to be seen by at night`);
  };
  m.customProgramCacheKey = () => `campfire${ghost ? '-ghost' : ''}`;
  return m;
}

export class CampfireView {
  constructor(scene, fires, island) {
    Object.assign(this, { scene, fires, island });
    this.looks = new Map();             // fire id → how it looks now
    this.lit = [];                      // the nearest that burn or glow, nearest first
    this.onMoved = () => {};            // fires came or went: the grass has to part for them
    this.time = 0; this.dim = 1;
    this.caves = null;                  // the CaveView, once there are caves
    fires.onChange = () => { this.changed = true; };
    fires.onFed = (f, item) => { this.look(f).fed = this.time; this.look(f).burst = item === 'log' ? 1 : 0.6; };
  }

  async load() {
    const tl = new THREE.TextureLoader();
    const [glb, albedo, data] = await Promise.all([new GLTFLoader().loadAsync('assets/models/campfire.glb'), tl.loadAsync('assets/textures/campfire_albedo.jpg'), tl.loadAsync('assets/textures/campfire_data.png')]);
    for (const t of [albedo, data]) { t.flipY = false; t.anisotropy = 8; }
    albedo.colorSpace = THREE.SRGBColorSpace;
    glb.scene.traverse((o) => { if (o.isMesh) this.geometry = o.geometry; });
    this.table = new THREE.DataTexture(new Float32Array((PIECES + 1) * MAX * 4), PIECES + 1, MAX, THREE.RGBAFormat, THREE.FloatType);
    this.table.needsUpdate = true;
    this.material = campfireMaterial(this.table, { albedo, data });
    this.mesh = new THREE.InstancedMesh(this.geometry, this.material, MAX);
    this.mesh.frustumCulled = false; this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.count = 0;
    this.scene.add(this.mesh);

    // a see-through one, for choosing where to build
    const fresh = new Float32Array((PIECES + 1) * 4);
    for (let k = 0; k <= PIECES; k++) fresh.set(k === 0 ? [0, 0, 0, 0] : [k <= 6 ? 1 : 0, 0, 0, 0], k * 4);
    const table = new THREE.DataTexture(fresh, PIECES + 1, 1, THREE.RGBAFormat, THREE.FloatType);
    table.needsUpdate = true;
    this.tint = { value: new THREE.Vector4(1, 1, 1, 1) };
    this.ghostMaterial = campfireMaterial(table, { albedo, data }, this.tint);
    this.ghost = new THREE.Mesh(this.geometry, this.ghostMaterial);
    this.ghost.matrixAutoUpdate = false; this.ghost.visible = false; this.ghost.receiveShadow = true; this.ghost.frustumCulled = false;
    this.scene.add(this.ghost);
  }

  /** The stones and the bed alone (what the wood stands in), for the fire's own shadows. */
  get stones() {
    const g = this.geometry, col = g.attributes.color, pos = g.attributes.position, keep = [];
    for (let i = 0; i < g.index.count; i += 3) {
      const a = g.index.getX(i);
      if (col.getY(a) < 0.03 && Math.hypot(pos.getX(a), pos.getZ(a)) > 0.5) keep.push(a, g.index.getX(i + 1), g.index.getX(i + 2));
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', pos); out.setIndex(keep);
    return out;
  }

  /** Show where a fire would go: ok or not; null to hide. */
  propose(at, ok) {
    this.ghost.visible = !!at;
    if (!at) return;
    seat(this.fires.bed(at), at.x, at.z, at.rot, this.ghost.matrix);
    this.ghost.matrixWorldNeedsUpdate = true;
    if (ok) this.tint.value.set(1.0, 0.9, 0.66, this.dim); else this.tint.value.set(1.0, 0.16, 0.08, this.dim);
  }

  /** For a fire in a cave: which, how high the roof is over it, and the way its smoke draws off, toward the mouth. */
  within(f) {
    const C = this.caves?.caves, c = f.cave ? C?.under(f.x, f.y + 0.3, f.z)?.c : null;
    if (!c) return { cave: null, roof: 0 };
    const roof = Math.min(C.roof(f.x, f.y + 0.3, f.z) - f.y, 30), L = c.lay, d = Math.hypot(L.ox - f.x, L.oz - f.z) || 1;
    return { cave: c, roof, draft: { x: ((L.ox - f.x) / d) * 0.03, z: ((L.oz - f.z) / d) * 0.03 } };
  }

  look(f) {
    let l = this.looks.get(f.id);
    if (!l || l.x !== f.x || l.z !== f.z) {                  // (or another by that name, in someone else's game)
      l = {
        x: f.x, z: f.z, seed: (Math.abs(f.x * 12.9898 + f.z * 78.233) % 1) * 100, matrix: seat(this.fires.bed(f), f.x, f.z, f.rot), ...this.within(f), light: new THREE.Vector3(), base: new THREE.Vector3(),
        size: 0, heat: 0, soot: 0, fed: -100, burst: 0, smoke: 0, bright: 0, charring: 0,        // charring: how black the fish at it is (cookingView.js)
        wood: FROM.map((from) => { const there = from <= 0 || f.fuel > from; return { there, v: there ? 1 : 0, burnt: from <= 0 ? 1 : f.lit ? 0.5 : 1, up: 0, fall: 0 }; }),
      };
      l.base.setFromMatrixPosition(l.matrix);
      if (f.lit && f.fuel > 5.5) l.size = this.sizeFor(f);         // already burning when we came upon it
      if (f.lit) l.heat = 0.5;
      this.looks.set(f.id, l);
    }
    return l;
  }

  /** How big the flames are, 0..1.3, by the fuel there is. */
  sizeFor(f) { return f.lit ? 0.3 + 0.35 * smooth(0, 3, f.fuel) + 0.5 * smooth(5, 22, f.fuel) : 0; }

  update(camera, time, dt, dayMinutes, rain, exposure, night) {
    this.time = time;
    const hours = (dt * 24) / (dayMinutes * 60), all = this.fires.all;
    for (const id of this.looks.keys()) if (!all.has(id)) { this.looks.delete(id); this.changed = true; }
    if (this.material.userData.time) this.material.userData.time.value = time;
    const c = camera.position, shown = [], here = this.caves?.under?.c ?? null, blind = !!this.caves?.sealed;
    for (const f of all.values()) {
      const l = this.look(f), since = time - l.fed;
      l.fire = f; l.d = Math.hypot(f.x - c.x, f.z - c.z); l.path = null;
      // one in a cave is out of sight of the hill over it, and the other way round; it's heard by way of the mouth
      const elsewhere = l.cave !== here, L = (l.cave ?? here)?.lay;
      if (elsewhere) l.path = { x: L.ox, y: L.oy + 1.5, z: L.oz, d: Math.hypot(L.ox - c.x, L.oy + 1.5 - c.y, L.oz - c.z) + Math.hypot(L.ox - f.x, L.oy + 1.5 - f.y, L.oz - f.z) };
      l.seen = !elsewhere || (l.cave ? !here && this.caves.looksInto(l.cave, c) : !blind);
      l.order = l.d + (elsewhere ? 1000 : 0);
      const wet = l.cave ? 0 : Math.min(rain, 1);
      const flare = since < 6 ? l.burst * smooth(0.1, 0.6, since) * (1 - smooth(1.2, 5, since)) : 0;
      l.flare = flare;
      l.size = toward(l.size, this.sizeFor(f) * (1 - 0.35 * wet) + (f.lit ? 0.22 * flare : 0), dt, f.lit ? (l.size < 0.3 ? 1.6 : 0.7) : 1.2);
      if (!f.lit && l.size < 0.01) l.size = 0;
      l.heat = f.lit ? toward(l.heat, 0.5 + 0.5 * smooth(1, 12, f.fuel), dt, 5) : Math.max(0, l.heat - hours / 5);    // coals glow on for some hours
      l.soot = f.lit ? Math.min(1, l.soot + hours / 4 + dt / 60) : 1;
      l.smoke = toward(l.smoke, f.lit ? 0.3 + 0.5 * flare + 0.4 * wet + 0.25 * (1 - smooth(0, 4, f.fuel)) + 0.55 * (l.charring ?? 0) : 0.35 * l.heat, dt, 1.5);
      l.wood.forEach((w, k) => {
        const want = FROM[k] <= 0 || f.fuel > FROM[k];
        if (want && !w.there) { Object.assign(w, { there: true, v: 1, burnt: 0, up: 0.45 + 0.12 * (k % 3), fall: 0 }); }
        w.there = want;
        if (want) {
          if (w.up > 0) { w.fall += 9.8 * dt; w.up = Math.max(0, w.up - w.fall * dt); }
          if (f.lit) w.burnt = Math.min(1, w.burnt + (hours / CHAR_HOURS) * (k < 6 ? 2.2 : 1) * (1.6 - w.burnt));
        } else w.v = Math.max(0, w.v - dt / 9);
      });
      if (l.seen && l.d < FAR) shown.push(l);
    }

    // fires flicker: slow swells with quick flutters over them
    const flick = (t, s) => 1 + 0.1 * Math.sin(t * 7.3 + s) * Math.sin(t * 3.1 + s * 2) + 0.07 * Math.sin(t * 13.7 + s * 3) + 0.05 * Math.sin(t * 23.9 + s * 5) * Math.sin(t * 5.3);
    shown.sort((a, b) => a.order - b.order);
    shown.length = Math.min(shown.length, MAX);
    const T = this.table.image.data;
    const dim = (this.dim = 1.6 / exposure);                                       // the eye opens at night; glowing things shouldn't wash out
    shown.forEach((l, i) => {
      this.mesh.setMatrixAt(i, l.matrix);
      const at = i * (PIECES + 1) * 4;
      T.set([l.heat, l.soot, dim * (0.4 + 0.6 * night), l.cave ? 1 : 0], at);
      l.wood.forEach((w, k) => T.set([w.v, w.burnt, w.up, 0], at + (k + 1) * 4));
      l.flick = flick(time, l.seed) * (1 + 0.25 * l.flare);
      l.bright = (6.4 * l.size * l.flick + 0.5 * l.heat) * (0.4 + 0.6 * night);          // at dusk the eye hasn't opened up yet
      const s = l.seed, h = 0.36 + 0.34 * l.size;
      l.light.set(0.05 * Math.sin(time * 6.1 + s) + 0.03 * Math.sin(time * 14.3 + s), h + 0.04 * Math.sin(time * 8.7 + s * 2), 0.05 * Math.sin(time * 5.3 + s * 3) + 0.03 * Math.sin(time * 12.1)).add(l.base);
    });
    this.mesh.count = shown.length;
    this.mesh.instanceMatrix.needsUpdate = true; this.table.needsUpdate = true;

    this.lit = shown.filter((l) => l.size > 0 || l.heat > 0.02);
    const U = fireUniforms, lights = [...this.lit, ...shown.filter((l) => !this.lit.includes(l))].slice(0, LIT);     // cold ones too, for the paint's inks; their light is 0
    U.uFireCount.value = lights.length;
    lights.forEach((l, i) => { const p = _v.copy(l.light).applyMatrix4(camera.matrixWorldInverse); U.uFireAt.value[i].set(p.x, p.y, p.z, l.heat > 0.02 || l.size > 0 ? l.bright : 0); U.uFireIn.value[i] = l.cave ? 1 : 0; });
    U.uFireToWorld.value.setFromMatrix4(camera.matrixWorld);
    const out = shown.filter((l) => !l.cave), under = shown.filter((l) => l.cave);
    terrainUniforms.uScorch.value.forEach((v, i) => { const l = out[i]; if (l) v.set(l.x, l.z, l.soot, l.heat); else v.set(0, 0, 0, 0); });
    U.uSoot.value.forEach((v, i) => { const l = under[i]; if (l) v.set(l.base.x, l.base.y, l.base.z, l.soot); else v.set(0, -1e5, 0, 0); });
    if (this.changed) { this.changed = false; this.onMoved([...all.values()]); }
  }
}
const _v = new THREE.Vector3();
