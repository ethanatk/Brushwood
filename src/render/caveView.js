// What the caves look like: bare rock, dark inside, with still black water in some. What there is of them comes from
// world/caves.js, down to the triangle: what's drawn here is what feet, bodies and eyes are kept to.
//
// Seen from outside, a mouth is an outcrop of the hill's own rock, shaded as its boulders are; the land is left open for it
// (terrainMaterial.js). The passages behind are drawn once you're near, till when a dark sheet closes the back of the mouth:
// nowhere is there ever nothing. Where two pieces meet, a collar of rock stands behind the crack, and another
// under the edge of the land at the mouth (world/caveCollar.js).
import * as THREE from 'three';
import { atmos } from './atmosphere.js';
import { setCave } from './caveDark.js';
import { fireUniforms, LAMPS, LIT } from './fireLight.js';
import { oceanUniforms } from './ocean.js';
import { RIPPLE_GLSL, rippleUniforms } from './ripples.js';
import { mouthUniforms, MOUTHS, patchGround } from './terrainMaterial.js';
import { collar, doorstep } from '../world/caveCollar.js';
import { CELL, turn } from '../world/caveSites.js';
import { NONE, OPEN_ABOVE } from '../world/caves.js';

const FAR = 1100;               // m: mouths further off aren't drawn
const NEAR = 70;                // m from a mouth that what's behind it is drawn
const BACK = CELL / 2 - 0.03;   // m in from the middle of a mouth: its back
const SPOTS = 9;                // …looked to, each way
const SHEET = 0.5;              // m: the grid the water is made on
const clamp = (x, a = 0, b = 1) => Math.min(Math.max(x, a), b);

/** The rock's shader. mouth: with an outside, too. */
function rock(mouth) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0, side: THREE.DoubleSide, shadowSide: THREE.BackSide });       // (or it would shade itself in stripes)
  mat.onBeforeCompile = (shader) => {
    patchGround(shader, false);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aRock; attribute vec2 aCave; varying vec4 vRock; varying vec2 vCave;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvRock = aRock; vCave = aCave;');
    shader.fragmentShader = `#define CAVE_ROCK vCave.y\n${shader.fragmentShader}`
      .replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>
        varying vec4 vRock; varying vec2 vCave; uniform vec4 uSoot[${LIT}];
        Ground caveRock(vec3 p, vec3 N) {
          vec3 alb = vec3(0.0), nrm = vec3(0.0); float hgt = 0.0, rgh = 0.0;
          rockLayer(p, N, 0.0, alb, nrm, hgt, rgh, 1.0);
          float slow = texture(tDat, vec3(p.xz / 23.0 + p.y / 31.0, 1.0)).b, fine = texture(tDat, vec3(p.zx / 6.1 + p.y / 7.3, 2.0)).b;
          alb *= vRock.rgb * vRock.rgb * 6.4 * (0.7 + 0.6 * hgt);
          // dust and small stones on the floor, where it lies level
          float lies = smoothstep(0.82, 0.97, N.y + (hgt - 0.5) * 0.2) * smoothstep(0.3, 0.62, slow + (fine - 0.5) * 0.5);
          if (lies > 0.01) {
            vec3 a2 = vec3(0.0), n2 = vec3(0.0); float h2 = 0.0, r2 = 0.0;
            flatLayer(4, p.xz, 0.0, a2, n2, h2, r2, 1.0);
            lies *= smoothstep(0.35, 0.6, lies * 0.7 + (h2 - hgt) * 0.5 + 0.2);
            alb = mix(alb, a2 * vec3(0.66, 0.60, 0.52), lies); nrm = mix(nrm, n2, lies); rgh = mix(rgh, r2, lies);
          }
          // water seeps down it here and there, and shines
          float wet = smoothstep(0.52, 0.74, texture(tDat, vec3(p.x / 9.0 + p.z / 13.0, p.y / 40.0, 1.0)).b * 0.6 + slow * 0.4) * (1.0 - lies);
          alb *= 1.0 - 0.35 * wet;
          alb *= mix(0.32, 1.0, vRock.a);
          for (int i = 0; i < ${LIT}; i++) {               // under a campfire, and round it
            vec3 to = p - uSoot[i].xyz; float r = length(to.xz) + (hgt - 0.5) * 0.35;
            if (abs(to.y) > 0.8 || r > 1.7) continue;
            alb = mix(alb, vec3(0.016, 0.014, 0.013), smoothstep(1.55, 0.5, r) * uSoot[i].w * 0.85);
          }
          return Ground(alb, normalize(N + nrm), clamp(mix(rgh, 0.34, wet), 0.05, 1.0), hgt);
        }`)
      .replace(/Ground gr = ground\([^;]*;/, (was) => `
        vec3 rockN = normalize(vWNorm);               // (out into the air, whichever way round a sliver of it was left when the mesh was thinned)
        ${mouth ? `${was.replace('normalize(vWNorm)', 'rockN')}
        if (vCave.x > 0.004) {
          Ground in_ = caveRock(vWPos, rockN); float k = smoothstep(0.1, 0.9, vCave.x + (in_.height - 0.5) * 0.5 * vCave.x * (1.0 - vCave.x) * 4.0);
          gr.albedo = mix(gr.albedo, in_.albedo, k); gr.normal = normalize(mix(gr.normal, in_.normal, k)); gr.rough = mix(gr.rough, in_.rough, k);
        }` : 'Ground gr = caveRock(vWPos, rockN);'}`);
  };
  mat.customProgramCacheKey = () => (mouth ? 'caveMouth' : 'cave');
  return mat;
}

/** Still water in the dark: black glass, hardly breathing. It gives back whatever light is brought to it, off itself and off
 *  the rock of the chamber (worked out, not drawn twice), and lets one see down into it by the edge. */
function blackWater() {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.04, metalness: 0, transparent: true });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, rippleUniforms, { uTime: atmos.uTime, tNormal: oceanUniforms.tNormal });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aDeep; attribute vec4 aRoom; varying float vDeep; varying vec4 vRoom; varying vec3 vWPos;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvDeep = aDeep; vRoom = aRoom; vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = `#define CAVE_ROCK 0.0\n${shader.fragmentShader}`
      .replace('#include <common>', `#include <common>
        uniform float uTime; uniform sampler2D tNormal; varying float vDeep; varying vec4 vRoom; varying vec3 vWPos;
        ${RIPPLE_GLSL}
        vec3 wN, wR; float wF;
        vec2 breath(vec2 uv) { return texture2D(tNormal, uv).xy * 2.0 - 1.0; }`)
      .replace('#include <map_fragment>', `
        vec3 stirred = ripplesAt(vWPos.xz, uTime);
        vec2 slope = (breath(vWPos.xz / 3.1 + uTime * vec2(0.006, 0.004)) + breath(vWPos.zx / 1.7 - uTime * vec2(0.005, 0.008))) * 0.012 + stirred.xy;
        wN = normalize(vec3(slope.x, 1.0, slope.y));
        vec3 V = normalize(cameraPosition - vWPos);
        wF = 0.05 + 0.95 * pow(1.0 - max(dot(wN, V), 0.0), 4.0); wR = reflect(-V, wN); wR.y = max(wR.y, 0.02);
        diffuseColor.rgb = mix(vec3(0.012, 0.026, 0.027), vec3(0.30, 0.32, 0.32), stirred.z * 0.35);
        // (not so clear at its edge that the shallows would pass for dry floor)
        diffuseColor.a = mix(0.56, 0.95, smoothstep(0.05, 2.4, vDeep)) * smoothstep(0.0, 0.035, vDeep);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = 0.05;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(wN, 0.0)).xyz);')
      .replace('#include <opaque_fragment>', `
        {
          // where what it mirrors stands: the wall of the chamber that way, or its roof
          vec2 o = vWPos.xz - vRoom.xy, r = wR.xz; float a = max(dot(r, r), 1e-4), b = dot(o, r), k = dot(o, o) - vRoom.z * vRoom.z;
          float t = min((-b + sqrt(max(b * b - a * k, 0.0))) / a, vRoom.w / wR.y);
          vec3 q = (viewMatrix * vec4(vWPos + wR * t, 1.0)).xyz, n = -(viewMatrix * vec4(wR, 0.0)).xyz, lit = uCaveDim * 0.3;
          for (int i = 0; i < ${LIT}; i++) {
            if (i >= uFireCount) break;
            vec3 to = uFireAt[i].xyz - q; float d2 = dot(to, to);
            lit += uFireColor * (uFireIn[i] * uFireAt[i].w / (0.5 * d2 + 2.0)) * (0.3 + 0.7 * max(dot(normalize(to), n), 0.0));
          }
          for (int i = 0; i < ${LAMPS}; i++) {
            if (i >= uLampCount) break;
            vec3 to = uLampAt[i].xyz - q; float d2 = dot(to, to), d = sqrt(d2), along = -dot(to, uLampDir[i].xyz) / max(d, 1e-3);
            lit += vec3(1.0, 0.9, 0.74) * (lampLets(i, q, 0.0) * uLampAt[i].w * (0.10 * smoothstep(0.76, 0.90, along) + 0.90 * smoothstep(0.945, 0.984, along)) / (0.35 * d2 + 30.0)) * (0.25 + 0.75 * max(dot(to / max(d, 1e-3), n), 0.0));
          }
          vec3 h = vWPos + wR * t; float grain = 0.25 + 2.2 * smoothstep(0.35, 0.75, 0.5 * texture2D(tNormal, vec2(h.x + h.z, h.y * 2.2) / 9.0).x + 0.5 * texture2D(tNormal, vec2(h.x - h.z, h.y * 1.7) / 3.7).y);
          outgoingLight += lit * vec3(0.21, 0.175, 0.13) * 0.45 * grain * wF;
          diffuseColor.a = max(diffuseColor.a, wF * smoothstep(0.0, 0.05, vDeep));
        }
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'caveWater';
  return mat;
}

/** Was a mesh thinned so hard that some of its triangles are more than 5 m long? Only the big chambers' were. */
function coarse({ pos, idx }) {
  for (let t = 0; t < idx.length; t++) {
    const i = idx[t] * 3, j = idx[t % 3 === 2 ? t - 2 : t + 1] * 3;
    if ((pos[i] - pos[j]) ** 2 + (pos[i + 1] - pos[j + 1]) ** 2 + (pos[i + 2] - pos[j + 2]) ** 2 > 25) return true;
  }
  return false;
}

/** Which way the rock faces at each corner, to light it by. The thinning that made the big chambers' meshes left many corners facing far
 *  off the rock they're on, which a fire shows up as spikes and shards: those go by the faces round them. The rest are as they were, and
 *  with them all those where two pieces meet. */
function facing({ pos, nrm, idx }) {
  const sum = new Float32Array(nrm.length), out = Float32Array.from(nrm), P = [0, 1, 2].map(() => new THREE.Vector3()), a = new THREE.Vector3(), b = new THREE.Vector3(), f = new THREE.Vector3();
  for (let t = 0; t < idx.length; t += 3) {
    P.forEach((p, j) => p.fromArray(pos, idx[t + j] * 3));
    f.subVectors(P[1], P[0]).cross(a.subVectors(P[2], P[0]));
    if (f.lengthSq() < 1e-14) continue;
    f.normalize();
    for (let j = 0; j < 3; j++) {
      const o = idx[t + j] * 3, w = a.subVectors(P[(j + 1) % 3], P[j]).angleTo(b.subVectors(P[(j + 2) % 3], P[j]));      // by how much of the corner's surroundings it is
      sum[o] += f.x * w; sum[o + 1] += f.y * w; sum[o + 2] += f.z * w;
    }
  }
  for (let o = 0; o < nrm.length; o += 3) {
    a.fromArray(sum, o); b.fromArray(nrm, o);
    if (a.lengthSq() < 1e-9) continue;
    const k = clamp((a.normalize().dot(b) - 0.6) / 0.25);
    b.multiplyScalar(k).addScaledVector(a, 1 - k).normalize().toArray(out, o);
  }
  return out;
}

/** The rock's own color, and how open to the air it is, corner by corner. On a triangle meters long, one corner in a crack would draw a
 *  dark spike right across a wall: such corners take what the rock is like for a couple of meters round them. */
function tint({ pos, col, idx }) {
  const n = pos.length / 3, long = new Float32Array(n), out = Float32Array.from(col), cells = new Map(), key = (i, j, k) => (i * 1024 + j) * 1024 + k, C = 0.8, R = 3;
  for (let t = 0; t < idx.length; t++) {
    const i = idx[t], j = idx[t % 3 === 2 ? t - 2 : t + 1], d = Math.hypot(pos[i * 3] - pos[j * 3], pos[i * 3 + 1] - pos[j * 3 + 1], pos[i * 3 + 2] - pos[j * 3 + 2]);
    long[i] = Math.max(long[i], d); long[j] = Math.max(long[j], d);
  }
  const cell = (i) => [0, 1, 2].map((d) => Math.floor(pos[i * 3 + d] / C) + 512);
  for (let i = 0; i < n; i++) {
    const k = key(...cell(i));
    let s = cells.get(k);
    if (!s) cells.set(k, (s = [0, 0, 0, 0, 0]));
    for (let d = 0; d < 4; d++) s[d] += col[i * 4 + d];
    s[4]++;
  }
  for (let i = 0; i < n; i++) {
    const w = clamp((long[i] - 0.6) / 0.8);
    if (!w) continue;
    const at = cell(i), sum = [0, 0, 0, 0];
    let all = 0;
    for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) for (let c = -R; c <= R; c++) {
      const s = cells.get(key(at[0] + a, at[1] + b, at[2] + c));
      if (!s) continue;
      const g = Math.exp(-(a * a + b * b + c * c) / 5) / s[4];
      for (let d = 0; d < 4; d++) sum[d] += s[d] * g;
      all += g * s[4];
    }
    for (let d = 0; d < 4; d++) out[i * 4 + d] += (sum[d] / all - col[i * 4 + d]) * w;
  }
  return out;
}

export class CaveView {
  /** caves: world/caves.js; shadowed(material): gives it the sun's shadows and the light of fires (main.js). */
  constructor(scene, caves, shadowed) {
    this.scene = scene; this.caves = caves;
    this.materials = { mouth: rock(true), inside: rock(false), water: blackWater(), back: new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide }) };
    for (const k of ['mouth', 'inside', 'water']) shadowed(this.materials[k]);
    this.geo = new Map();
    this.shown = new Map();              // a cave → { group, mouth, inside: Group | null, back }
    this.under = null; this.day = 1;
    this.dark = 0;                       // how used the eyes are to the dark, 0..1
    this.openLand();
    for (const e of new Set(caves.all.flatMap((c) => c.pieces.map((p) => p.kit)))) if (e.kind !== 'mouth' && coarse(e.mesh)) this.geometry(e);      // these take a while: now, and not as one comes near
  }

  /** The mouths' walk grids as a picture, for the ground's shader to leave the land out by. */
  openLand() {
    const kinds = Array.from({ length: 6 }, (_, k) => this.caves.kit.get(`mouth${k}`).walk), W = Math.max(...kinds.map((w) => w.nz)), H = Math.max(...kinds.map((w) => w.nx)), data = new Int16Array(W * H * 6 * 4).fill(NONE);
    kinds.forEach((w, k) => {
      mouthUniforms.uMouthGrid.value[k].set(w.x0, w.z0, w.nx, w.nz);
      if (w.step !== 0.5) throw new Error('the ground’s shader takes a mouth’s grid to be half a metre');
      for (let i = 0; i < w.nx; i++) data.set(w.grid.subarray(i * w.nz * 4, (i + 1) * w.nz * 4), ((k * H + i) * W) * 4);
    });
    const t = new THREE.DataArrayTexture(data, W, H, 6);
    t.format = THREE.RGBAIntegerFormat; t.type = THREE.ShortType; t.internalFormat = 'RGBA16I'; t.minFilter = t.magFilter = THREE.NearestFilter; t.unpackAlignment = 1; t.needsUpdate = true;
    mouthUniforms.tMouth.value = t;
  }

  /** A piece's geometry: its rock, how far in each corner is (0 the outcrop's outside .. 1), and how much of the day it gets. */
  geometry(piece) {
    let g = this.geo.get(piece);
    if (g) return g;
    const { pos, idx } = piece.mesh, n = pos.length / 3, w = piece.walk, mouth = piece.kind === 'mouth', even = !mouth && coarse(piece.mesh), nrm = even ? facing(piece.mesh) : piece.mesh.nrm, col = even ? tint(piece.mesh) : piece.mesh.col, at = new Uint8Array(n * 2), N = new Int8Array(n * 3), C = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) {
      const u = pos[i * 3], h = pos[i * 3 + 1], v = pos[i * 3 + 2];
      let within = 1, day = 0;
      if (mouth && u > 3 && Math.abs(v) < 3 && h > -1 && h < 4.2) within = 1;                  // (the way on: its grid ends there)
      else if (mouth) {
        const x = u + nrm[i * 3] * 0.35, y = h + nrm[i * 3 + 1] * 0.35, z = v + nrm[i * 3 + 2] * 0.35, ix = Math.round((x - w.x0) / w.step), iz = Math.round((z - w.z0) / w.step);
        within = 0;
        if (ix >= 0 && iz >= 0 && ix < w.nx && iz < w.nz) for (let r = 0; r < 4; r += 2) { const o = (ix * w.nz + iz) * 4 + r, f = w.grid[o], t = w.grid[o + 1]; if (f !== NONE && t !== OPEN_ABOVE && y * 100 > f - 30 && y * 100 < t + 30 && Math.abs(f) < 80) within = 1; }
      }
      if (mouth) day = within ? clamp((3.5 - u) / 9.5) ** 2 : 1;
      at[i * 2] = within * 255; at[i * 2 + 1] = Math.round(day * 255);
      for (let d = 0; d < 3; d++) N[i * 3 + d] = Math.round(nrm[i * 3 + d] * 127);
      for (let d = 0; d < 4; d++) C[i * 4 + d] = Math.round(col[i * 4 + d] * 255);
    }
    g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3, true));
    g.setAttribute('aRock', new THREE.BufferAttribute(C, 4, true)); g.setAttribute('aCave', new THREE.BufferAttribute(at, 2, true));
    g.setIndex(new THREE.BufferAttribute(n > 65535 ? idx : Uint16Array.from(idx), 1));
    this.geo.set(piece, g);
    return g;
  }

  /** Where something of a cave's own frame stands, turned `rot` quarters. */
  put(mesh, L, x, y, z, rot) {
    mesh.position.set(L.ox + x * L.cos + z * L.sin, L.oy + y, L.oz - x * L.sin + z * L.cos);
    mesh.rotation.y = Math.atan2(L.sin, L.cos) - (rot * Math.PI) / 2;
    mesh.updateMatrix(); mesh.matrixAutoUpdate = false;
    return mesh;
  }

  show(c) {
    const group = new THREE.Group(), L = c.lay, e = c.pieces[0], mouth = this.put(new THREE.Mesh(this.geometry(e.kit), this.materials.mouth), L, e.x, e.y, e.z, e.rot);
    mouth.castShadow = mouth.receiveShadow = true;
    const back = this.put(new THREE.Mesh((this.sheet ??= new THREE.PlaneGeometry(5.4, 4.6).rotateY(Math.PI / 2).translate(0, 1.6, 0)), this.materials.back), L, BACK, 0, 0, 0);
    group.add(mouth, back);
    group.name = `cave ${c.id}`;
    this.scene.add(group);
    const s = { group, back, inside: null };
    this.shown.set(c, s);
    return s;
  }

  /** All that lies behind a cave's mouth. */
  open(c, s) {
    const L = c.lay, g = (s.inside = new THREE.Group());
    for (const e of c.pieces.slice(1)) { const m = this.put(new THREE.Mesh(this.geometry(e.kit), this.materials.inside), L, e.x, e.y, e.z, e.rot); m.receiveShadow = false; g.add(m); }
    // the collars and the doorstep, as one
    const pos = [], nrm = [], day = [], idx = [];
    for (const [k, j] of [...c.joints.map((j) => [collar(j.cap), j]), [doorstep(L, this.caves.ground), { rot: 0, x: 0, y: 0, z: 0, out: true }]]) {
      const base = pos.length / 3;
      for (let i = 0; i < k.pos.length; i += 3) {
        const [a, b] = turn(j.rot, k.pos[i], k.pos[i + 2]), [p, q] = turn(j.rot, k.nrm[i], k.nrm[i + 2]);
        pos.push(a + j.x, k.pos[i + 1] + j.y, b + j.z); nrm.push(p, k.nrm[i + 1], q); day.push(255, j.out ? 209 : 0);
      }
      for (const i of k.idx) idx.push(base + i);
    }
    const n = pos.length / 3, cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); cg.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    cg.setAttribute('aRock', new THREE.BufferAttribute(new Uint8Array(n * 4).fill(90), 4, true)); cg.setAttribute('aCave', new THREE.BufferAttribute(Uint8Array.from(day), 2, true));
    cg.setIndex(idx);
    s.collars = cg;
    g.add(this.put(new THREE.Mesh(cg, this.materials.inside), L, 0, 0, 0, 0));
    s.waters = [];
    for (const e of c.pieces) if (e.kit.water !== undefined) { const w = this.water(c, e); if (w) { g.add(w); s.waters.push(w); } }
    s.group.add(g);
  }

  /** The water of a pool or a lake: a level sheet over every spot of its piece's cells where the rock dips below it, and half a meter on into the rock. */
  water(c, e) {
    const L = c.lay, level = e.y + e.kit.water, at = new Map(), pos = [], deep = [], room = [], idx = [];
    let xs = 0, zs = 0;
    const cells = [...new Map(e.kit.cells.map(([i, , k]) => { const [a, b] = turn(e.rot, i, k); return [`${a},${b}`, [a * CELL + e.x, b * CELL + e.z]]; })).values()];
    for (const [x, z] of cells) { xs += x / cells.length; zs += z / cells.length; }
    const wx = (x, z) => L.ox + x * L.cos + z * L.sin, wz = (x, z) => L.oz - x * L.sin + z * L.cos, n = Math.round(CELL / SHEET), wide = Math.sqrt(cells.length) * CELL * 0.46;
    // how far down the rock is there: less than nothing on the bank
    const down = (i, k) => {
      const key = i * 65536 + k;
      let d = at.get(key);
      if (d === undefined) { const x = i * SHEET, z = k * SHEET, f = this.caves.floor(wx(x, z), wz(x, z), L.oy + level + 1.2); at.set(key, (d = f === null ? null : L.oy + level - f)); }
      return d;
    };
    const made = new Map(), vert = (i, k) => {
      const key = i * 65536 + k;
      let v = made.get(key);
      if (v === undefined) { v = pos.length / 3; made.set(key, v); const x = i * SHEET, z = k * SHEET; pos.push(wx(x, z) - L.ox, 0, wz(x, z) - L.oz); deep.push(down(i, k) ?? 0.3); room.push(wx(xs, zs), wz(xs, zs), wide, cells.length > 1 ? (cells.length > 4 ? 9 : 6) : 3.2); }
      return v;
    };
    for (const [x, z] of cells) for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) {
      const a = Math.round((x - CELL / 2) / SHEET) + i, b = Math.round((z - CELL / 2) / SHEET) + k;
      let wet = false;
      for (let p = -1; p <= 2 && !wet; p++) for (let q = -1; q <= 2 && !wet; q++) wet = (down(a + p, b + q) ?? 0) > 0.005;
      if (!wet) continue;
      const [A, B, C, D] = [vert(a, b), vert(a + 1, b), vert(a, b + 1), vert(a + 1, b + 1)];
      idx.push(A, C, B, B, C, D);
    }
    if (!idx.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setAttribute('aDeep', new THREE.Float32BufferAttribute(deep, 1)); g.setAttribute('aRoom', new THREE.Float32BufferAttribute(room, 4));
    g.setIndex(idx);
    const m = new THREE.Mesh(g, this.materials.water);
    m.position.set(L.ox, L.oy + level, L.oz); m.updateMatrix(); m.matrixAutoUpdate = false; m.renderOrder = 1.6; m.name = 'cave water';
    return m;
  }

  /** Can one see into this cave from out here? Only from before its mouth. */
  looksInto(c, p) { const L = c.lay; return (p.x - L.ox) * L.cos - (p.z - L.oz) * L.sin < 3; }

  /** The rock of a cave within `far` m of (x, z), as meshes of another material: what stands in the way of a fire's light. */
  rockAbout(c, x, z, far, material) {
    const out = [], M = new THREE.Vector3(), group = this.shown.get(c)?.group;
    group?.traverse((o) => {
      if (!o.isMesh || !o.geometry.attributes.aCave) return;
      o.geometry.computeBoundingSphere();
      M.copy(o.geometry.boundingSphere.center).applyMatrix4(o.matrix);
      if (Math.hypot(M.x - x, M.z - z) > far + o.geometry.boundingSphere.radius) return;
      const m = new THREE.Mesh(o.geometry, material);
      m.matrixAutoUpdate = false; m.matrix.copy(o.matrix);
      out.push(m);
    });
    return out;
  }

  close(s) { s.group.remove(s.inside); s.collars.dispose(); for (const w of s.waters) w.geometry.dispose(); s.inside = null; }

  /** Is all of outdoors out of sight? From in a cave it's seen through the back of the mouth or not at all, so: is there rock between
   *  the eye and every spot of that? A few spots are looked to each frame, in turn, whichever way one faces; one in sight is
   *  enough for no, and yes takes them all. (Rock right by the mouth doesn't count: the opening's edge may lie between two spots.) */
  blind = 0; look = 0; sealed = false;                    // spots in a row with rock before them; the last one looked to; and is it?
  shut(p) {
    const u = this.under;
    if (!u || u.day > 0 || u.e === u.c.pieces[0]) { this.blind = 0; return false; }
    const L = u.c.lay;
    for (let i = 0; i < 9; i++) {
      const k = (this.look = (this.look + 1) % (SPOTS * SPOTS)), v = ((k % SPOTS) / (SPOTS - 1) - 0.5) * 5, y = -0.4 + (Math.floor(k / SPOTS) / (SPOTS - 1)) * 4;
      const at = { x: L.ox + BACK * L.cos + v * L.sin, y: L.oy + y, z: L.oz - BACK * L.sin + v * L.cos };
      this.blind = this.caves.parted(p, at, 4) ? this.blind + 1 : 0;
    }
    return this.blind >= SPOTS * SPOTS;
  }

  /** Every frame, before anything is lit: what to draw, where the land is left out, and how dark it is where the eyes are. */
  update(camera, dt) {
    const p = camera.position, C = this.caves, near = [];
    this.under = C.under(p.x, p.y - 0.3, p.z);
    if (this.under && !C.inside(p.x, p.y - 0.3, p.z, this.under)) this.under = null;
    this.day = this.under ? this.under.day : 1;
    this.dark += (1 - this.day - this.dark) * (1 - Math.exp(-dt * (this.day > 1 - this.dark ? 1.6 : 0.8)));       // (slower to get used to the dark than to the day)
    for (const c of C.all) {
      const d = Math.hypot(c.lay.ox - p.x, c.lay.oz - p.z), mine = this.under?.c === c;
      let s = this.shown.get(c);
      if (d > FAR && !mine) { if (s) { if (s.inside) this.close(s); this.scene.remove(s.group); this.shown.delete(c); } continue; }
      s ??= this.show(c);
      if (!s.inside && (mine || d < NEAR)) this.open(c, s); else if (s.inside && !mine && d > NEAR + 15) this.close(s);
      s.back.visible = !s.inside;
      near.push([d, c]);
    }
    // deep in, there's no need to draw the island: it's most of the work
    const shut = this.shut(p);
    if (shut || this.sealed) for (const o of this.scene.children) if (o.userData.outdoors) o.visible = !shut;
    for (const [c, s] of this.shown) s.group.visible = !shut || c === this.under.c;
    this.sealed = shut;
    near.sort((a, b) => a[0] - b[0]);
    const U = mouthUniforms;
    U.uMouths.value = Math.min(near.length, MOUTHS);
    near.slice(0, MOUTHS).forEach(([, c], k) => { const L = c.lay; U.uMouthAt.value[k].set(L.ox, L.oy, L.oz, +c.pieces[0].kit.name.slice(5)); U.uMouthDir.value[k].set(L.cos, L.sin); });
    setCave(C, p, this.under, this.day);
  }
}
