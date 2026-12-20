// Draws the dead trees (src/world/trees.js) and what the axe does to them (src/game/felling.js):
//   standing     the whole model close by, a plain one further out
//   being cut    a wedge opening in the trunk, deeper with every stroke, and a shudder at each
//   falling      tipping over on its stump, then lying a moment until the host says it has broken up
//   felled       the stump, and the logs and sticks, which belong to looseView.js
// and the chips and dust that fly. A tree is drawn in two parts, the stump and all above the cut.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CUT, SNAGS } from '../world/trees.js';
import { FALL_TIME, tipped } from '../game/felling.js';
import { Instances } from './flora.js';
import { woodMaterial } from './looseView.js';

const NEAR = 95, FAR = 750;             // m
const DEEP = 0.66;                      // how far through the trunk the cut gets before it goes
const SHUDDER = 0.55;                   // s
const LIE = 3;                          // s a fallen trunk waits at most for word that it broke up
const CHIPS = 260, PUFFS = 48, LIVE = 12;

const CUT_VERTEX = `
  // the cut: a wedge opened in the side aCut.xy points to, aCut.z deep (0..1). Its walls are the bark pushed in.
  vCut = vec3(0.0);
  if (aCut.z > 0.0) {
    float open = 1.0 - abs(transformed.y - ${CUT.toFixed(3)}) / 0.165, along = dot(transformed.xz, aCut.xy);
    float wall = 0.21 * (1.0 - 2.0 * aCut.z * open);
    vCut = vec3(along, transformed.y, 1.0);
    if (open > 0.0 && along > wall) {
      transformed.xz -= aCut.xy * (along - wall);
    }
  }
  vCutDeep = aCut.z;`;

/** A material for the trunks, with the cut. */
function snagMaterial(dark) {
  return woodMaterial(dark, 0, 'snag', (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aCut; varying vec3 vCut; varying float vCutDeep;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${CUT_VERTEX}`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCut; varying float vCutDeep;')
      .replace('#include <emissivemap_fragment>', `
        if (vCut.z > 0.5) {
          float open = 1.0 - abs(vCut.y - ${CUT.toFixed(3)}) / 0.165;
          float fresh = step(0.0, open) * smoothstep(0.0, 0.014, vCut.x - 0.21 * (1.0 - 2.0 * vCutDeep * open));
          float grain = 0.86 + 0.14 * sin(vCut.x * 190.0 + sin(vCut.y * 60.0) * 2.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.66, 0.45, 0.22) * grain
            * (vCut.y > 0.72 ? 0.5 : 1.12) * (1.0 - 0.5 * smoothstep(0.55, 1.0, open)), fresh);      // the roof of the cut in shade, and dark at its heart
        }
        #include <emissivemap_fragment>`);
  });
}

/** Instances that also carry the cut: [x, z, how deep, 0] each. */
class Trunks extends Instances {
  make(cap) {
    super.make(cap);
    this.geometry.setAttribute('aCut', (this.cut = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4)));
    this.cut.setUsage(THREE.DynamicDrawUsage);
  }
  add(m, cut) { this.cut.array.set(cut ?? [0, 0, 0, 0], this.n * 4); this.push(m); }
  end() { super.end(); this.cut.needsUpdate = true; }
}

const _q = new THREE.Quaternion(), _t = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _m = new THREE.Matrix4(), _ax = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

/** Where a tree stands; with a tilt (radians) toward angle a, pivoting on its stump at the cut. */
function standing(t, a = 0, tilt = 0) {
  _q.setFromAxisAngle(UP, t.rot);
  _p.set(t.x, t.y, t.z);
  if (tilt) {
    _t.setFromAxisAngle(_ax.set(Math.sin(a), 0, -Math.cos(a)), tilt);      // tips the top toward (cos a, sin a)
    const h = CUT * t.scale, r = SNAGS[t.look].radius * t.scale * 0.8, d = new THREE.Vector3(Math.cos(a) * r, h, Math.sin(a) * r);
    _p.add(d).sub(d.applyQuaternion(_t));
    _q.premultiply(_t);
  }
  return _m.compose(_p, _q, _s.setScalar(t.scale));
}

export class SnagView {
  /** flora: has the dead trees' places, arriving with the living ones */
  constructor(scene, flora, felling, island) {
    Object.assign(this, { scene, flora, felling, island });
    this.last = new THREE.Vector3(1e9, 0, 0);
    this.seen = -1;
    this.near = [];                       // the standing ones within a few steps, for the axe
    this.moving = new Map();              // id → { t, cut, hit (s since a stroke), fall (s since it went), a }
    this.count = 0;
    this.thump = 0;                       // how hard the ground just shook, for the camera
    felling.onChange = () => { this.dirty = true; };
    felling.onCut = (t, e) => { this.move(t, { hit: 0, a: e.c + Math.PI }); this.chips(t, e.c, 9 + 3 * e.n); this.onStroke(t, e); };
    felling.onFelled = (t, e) => { this.move(t, { hit: 9, fall: 0, a: e.a, c: e.c }); this.chips(t, e.c, 26); this.onStroke(t, e); };
    felling.onBroke = (t) => { const m = this.moving.get(t.id); if (m) { this.land(t, m); this.moving.delete(t.id); } };
    this.onStroke = () => {};
  }

  async load() {
    const glb = await new GLTFLoader().loadAsync('assets/models/snags.glb'), geo = {};
    glb.scene.traverse((o) => { if (o.isMesh) geo[o.name] = o.geometry; });
    this.geo = geo;
    this.material = snagMaterial({ value: new THREE.Vector4(0, -1e6, 0, 0) });
    this.farMaterial = woodMaterial({ value: new THREE.Vector4(0, -1e6, 0, 0) }, FAR, 'snag-far');
    // each its own copy of the model, since the cuts are kept with it
    const set = (name, cap) => SNAGS.map((_, k) => new Trunks(geo[`${name}_${k}`].clone(), this.material, cap, this.scene));
    this.stumps = set('stump', 64); this.tops = set('top', 64);              // standing still
    this.liveStumps = set('stump', LIVE); this.live = set('top', LIVE);      // shuddering or falling: placed anew each frame
    this.far = SNAGS.map((_, k) => new Instances(geo[`far_${k}`], this.farMaterial, 256, this.scene));
    this.makeBits();
  }

  get materials() { return [this.material, this.farMaterial, this.chipMaterial, this.puffMaterial]; }

  /** Every dead tree within r of (x, z), standing or not: { id, x, y, z, scale, rot, look }. */
  around(x, z, r) {
    const out = [];
    for (const s of this.flora.scatter.values()) {
      if (s === 'asked' || !s.dead.length) continue;
      const D = s.dead;
      for (let k = 0; k < D.length; k += 8) if (Math.hypot(D[k] - x, D[k + 2] - z) < r) out.push({ id: `${D[k + 6]},${D[k + 7]}`, x: D[k], y: D[k + 1], z: D[k + 2], scale: D[k + 3], rot: D[k + 4], look: D[k + 5] });
    }
    return out;
  }

  move(t, with_) { if (t) this.moving.set(t.id, { t, ...this.moving.get(t.id), ...with_ }); }

  /** [x, z, depth, 0] in the tree's own frame, for a cut facing world angle c. */
  cutOf(t) {
    const down = this.felling.down.get(t.id), part = this.felling.cuts.get(t.id);
    if (!down && !part) return null;
    const a = (down ?? part).c + t.rot;
    return [Math.cos(a), Math.sin(a), down ? DEEP : (DEEP * part.n) / SNAGS[t.look].chops, 0];
  }

  update(camera, time, dt) {
    const c = camera.position;
    if (this.dirty || this.seen !== this.flora.version || this.last.distanceToSquared(c) > 25) {
      this.dirty = false; this.seen = this.flora.version; this.last.copy(c);
      this.rebuild(c);
    }
    this.live.forEach((s) => s.begin(LIVE)); this.liveStumps.forEach((s) => s.begin(LIVE));
    for (const [id, m] of this.moving) {
      const { t } = m;
      m.hit = (m.hit ?? 9) + dt;
      let tilt = 0;
      if (m.fall !== undefined) {
        const before = m.fall;
        m.fall += dt;
        const end = Math.PI / 2 - this.felling.lie(t, m.a) - 0.03;
        tilt = end * tipped(m.fall);
        if (before < FALL_TIME && m.fall >= FALL_TIME) this.crash(t, m, c);
        if (m.fall > FALL_TIME) { const s = m.fall - FALL_TIME; tilt = end - 0.035 * Math.abs(Math.sin(s * 13)) * Math.exp(-s * 7); }      // one small bounce
        if (m.fall > FALL_TIME + LIE) { this.moving.delete(id); this.dirty = true; continue; }
      } else {
        if (m.hit > SHUDDER) { this.moving.delete(id); this.dirty = true; }
        tilt = 0.013 * Math.sin(m.hit * 46) * Math.exp(-m.hit * 7);
      }
      const set = this.live[t.look], cut = this.cutOf(t);
      if (set.n >= LIVE) continue;
      set.add(standing(t, m.a, tilt), cut);
      this.liveStumps[t.look].add(standing(t), cut);
    }
    this.live.forEach((s) => s.end()); this.liveStumps.forEach((s) => s.end());
    this.flyBits(dt, camera);
    this.thump *= Math.exp(-dt * 6);
  }

  rebuild(c) {
    for (const set of [this.stumps, this.tops, this.far]) set.forEach((s) => s.begin(0));
    this.near = []; this.count = 0;
    const all = this.around(c.x, c.z, FAR), need = { s: [0, 0, 0], f: [0, 0, 0] };
    for (const t of all) { t.d = Math.hypot(t.x - c.x, t.z - c.z); need[t.d < NEAR ? 's' : 'f'][t.look]++; }
    SNAGS.forEach((_, k) => { this.stumps[k].begin(need.s[k]); this.tops[k].begin(need.s[k]); this.far[k].begin(need.f[k]); });
    for (const t of all) {
      const down = this.felling.down.has(t.id), busy = this.moving.has(t.id);
      if (t.d < 12 && !down) this.near.push(t);
      if (t.d >= NEAR) { if (!down) this.far[t.look].push(standing(t)); continue; }
      this.count++;
      if (busy) continue;
      const cut = this.cutOf(t);
      this.stumps[t.look].add(standing(t), cut);
      if (!down) this.tops[t.look].add(standing(t), cut);
    }
    for (const set of [this.stumps, this.tops, this.far]) set.forEach((s) => s.end());
    this.clearGround(all);
  }

  /** No ferns hiding a trunk where the axe goes in; and whatever a tree fell on is flattened. */
  clearGround(all) {
    const spots = [], had = this.cleared ?? new Set(), now = new Set();
    let fresh = false;
    for (const t of all) {
      if (t.d > 100) continue;
      const down = this.felling.down.get(t.id), flat = down && !this.moving.has(t.id), key = flat ? `${t.id} down` : t.id;
      now.add(key);
      fresh ||= !had.has(key) && t.d < 75;
      spots.push({ x: t.x, z: t.z, k: 0.8 });
      const L = SNAGS[t.look].height * t.scale;
      if (flat) for (let s = 1; s < L; s += 0.9) spots.push({ x: t.x + Math.cos(down.a) * s, z: t.z + Math.sin(down.a) * s, k: 0.62 });
    }
    this.cleared = now;
    this.flora.clear('snags', spots, fresh);
  }

  // ------------------------------------------------------------ chips and dust
  makeBits() {
    const chip = new THREE.BoxGeometry(0.05, 0.011, 0.028);
    chip.attributes.position.array.forEach((v, i, A) => { if (i % 3 === 1 && A[i - 1] > 0) A[i] *= 0.25; });      // a wedge
    chip.computeVertexNormals();
    this.chipMaterial = new THREE.MeshStandardMaterial({ roughness: 0.8 });
    this.chipMesh = new THREE.InstancedMesh(chip, this.chipMaterial, CHIPS);
    this.chipMesh.setColorAt(0, new THREE.Color(1, 1, 1));
    this.chipMesh.receiveShadow = true;
    this.bits = Array.from({ length: CHIPS }, () => ({ life: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(), spin: new THREE.Vector3(), size: 1 }));
    this.nextBit = 0;

    this.puffMaterial = new THREE.MeshStandardMaterial({ color: 0x9a8a72, roughness: 1, transparent: true, depthWrite: false });
    this.puffMaterial.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aThin; varying vec2 vAt; varying float vThin;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position.xy * 2.0; vThin = aThin;')
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = normalize(vec3(position.xy * 1.2, 0.8));');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vAt; varying float vThin;')
        .replace('#include <map_fragment>', 'float soft = max(1.0 - dot(vAt, vAt), 0.0); diffuseColor.a = soft * soft * vThin;');
    };
    this.puffMaterial.customProgramCacheKey = () => 'puff';
    const quad = new THREE.PlaneGeometry(1, 1);
    quad.setAttribute('aThin', (this.thin = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS), 1)));
    this.puffMesh = new THREE.InstancedMesh(quad, this.puffMaterial, PUFFS);
    this.puffs = Array.from({ length: PUFFS }, () => ({ age: 9, p: new THREE.Vector3(), v: new THREE.Vector3(), size: 1 }));
    this.nextPuff = 0;
    for (const m of [this.chipMesh, this.puffMesh]) { m.frustumCulled = false; m.count = 0; this.scene.add(m); }
  }

  bit(x, y, z, vx, vy, vz, size, color) {
    const k = this.nextBit++ % CHIPS, b = this.bits[k], R = () => Math.random() - 0.5;
    b.life = 3.5 + Math.random() * 3; b.size = size; b.still = false;
    b.p.set(x, y, z); b.v.set(vx, vy, vz); b.q.set(R(), R(), R(), R()).normalize(); b.spin.set(R() * 24, R() * 24, R() * 24);
    this.chipMesh.setColorAt(k, color);
    this.chipMesh.instanceColor.needsUpdate = true;
  }

  puff(x, y, z, vx, vy, vz, size) {
    const b = this.puffs[this.nextPuff++ % PUFFS];
    b.age = 0; b.size = size; b.p.set(x, y, z); b.v.set(vx, vy, vz);
  }

  /** A stroke: fresh chips out of the cut, back toward the axe. */
  chips(t, c, n) {
    const r = SNAGS[t.look].radius * t.scale, ca = Math.cos(c), sa = Math.sin(c), col = new THREE.Color();
    for (let k = 0; k < n; k++) {
      const s = (Math.random() - 0.5) * 2, out = 0.8 + Math.random() * 2, side = s * 1.7;
      col.setRGB(0.6, 0.4, 0.2).multiplyScalar(0.75 + Math.random() * 0.4);
      this.bit(t.x + ca * r, t.y + CUT * t.scale + (Math.random() - 0.5) * 0.1, t.z + sa * r, ca * out - sa * side, 1.2 + Math.random() * 2.4, sa * out + ca * side, 0.5 + Math.random() * 1.1, col);
    }
  }

  /** It hits the ground: dust all along it, twigs and bark thrown up. */
  crash(t, m, camera) {
    const L = SNAGS[t.look].height * t.scale, ca = Math.cos(m.a), sa = Math.sin(m.a), col = new THREE.Color(), R = () => Math.random() - 0.5;
    for (let k = 0; k < 22; k++) {
      const s = L * (0.12 + 0.88 * Math.random()), side = R() * 0.8, x = t.x + ca * s - sa * side, z = t.z + sa * s + ca * side, out = Math.sign(side) * (0.5 + Math.random() * 1.3);
      this.puff(x, this.island.height(x, z) + 0.15, z, -sa * out, 0.25 + Math.random() * 0.5, ca * out, 0.6 + Math.random() * 0.9);
    }
    for (let k = 0; k < 90; k++) {
      const s = L * (0.2 + 0.8 * Math.random()), x = t.x + ca * s, z = t.z + sa * s, bark = Math.random() < 0.6;
      col.setRGB(...(bark ? [0.13, 0.09, 0.06] : [0.44, 0.4, 0.34])).multiplyScalar(0.7 + Math.random() * 0.6);
      this.bit(x + R() * 0.3, this.island.height(x, z) + 0.15, z + R() * 0.3, R() * 4.5, 1 + Math.random() * 3.4, R() * 4.5, 0.6 + Math.random() * 1.7, col);
    }
    this.thump = Math.max(this.thump, 1 - Math.hypot(t.x - camera.x, t.z - camera.z) / 30, 0);
  }

  /** It has broken up: a little more dust, over the change from trunk to logs. */
  land(t, m) {
    const L = SNAGS[t.look].height * t.scale;
    if (m.fall < FALL_TIME) this.crash(t, m, this.last);             // word came before our own fall had finished
    for (let k = 0; k < 12; k++) {
      const s = L * (0.1 + (0.9 * k) / 12), x = t.x + Math.cos(m.a) * s, z = t.z + Math.sin(m.a) * s;
      this.puff(x, this.island.height(x, z) + 0.2, z, Math.random() - 0.5, 0.3, Math.random() - 0.5, 0.8 + Math.random() * 0.5);
    }
  }

  flyBits(dt, camera) {
    let n = 0;
    const M = this.chipMesh;
    for (let k = 0; k < CHIPS; k++) {
      const b = this.bits[k];
      if (b.life <= 0) { M.setMatrixAt(k, _m.makeScale(0, 0, 0)); continue; }
      n = k + 1; b.life -= dt;
      if (!b.still) {
        b.v.y -= 9.8 * dt; b.v.multiplyScalar(1 - 0.6 * dt);
        b.p.addScaledVector(b.v, dt);
        _q.setFromAxisAngle(_ax.copy(b.spin).normalize(), b.spin.length() * dt); b.q.premultiply(_q);
        const g = this.island.height(b.p.x, b.p.z) + 0.012;
        if (b.p.y < g) {
          b.p.y = g;
          if (b.v.y > -1.2) { b.still = true; b.q.setFromAxisAngle(UP, Math.random() * 6.28); } else { b.v.y *= -0.3; b.v.x *= 0.5; b.v.z *= 0.5; b.spin.multiplyScalar(0.5); }
        }
      }
      M.setMatrixAt(k, _m.compose(b.p, b.q, _s.setScalar(b.size * Math.min(1, b.life * 2))));
    }
    M.count = n;
    if (n || this.hadBits) M.instanceMatrix.needsUpdate = true;
    this.hadBits = n > 0;

    n = 0;
    for (const b of this.puffs) {
      if (b.age > 2.4) continue;
      b.age += dt; b.p.addScaledVector(b.v, dt); b.v.multiplyScalar(Math.exp(-dt * 1.8));
      const u = b.age / 2.4;
      this.thin.array[n] = 0.5 * Math.min(1, b.age * 9) * (1 - u) ** 1.6;
      this.puffMesh.setMatrixAt(n++, _m.compose(b.p, camera.quaternion, _s.setScalar(b.size * (0.7 + 1.9 * Math.sqrt(u)))));
    }
    this.puffMesh.count = n;
    if (n) { this.puffMesh.instanceMatrix.needsUpdate = true; this.thin.needsUpdate = true; }
  }
}
