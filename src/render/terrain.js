// The ground as a quadtree of square tiles: big and coarse far away, small and fine close by.
// Each tile is 64 × 64 cells whatever its size, made in a worker; skirts hang from its edges
// to hide the cracks where tiles of different sizes meet.
//
// A tile is split only once all four of its children are ready, so the ground never has holes.
import * as THREE from 'three';
import { HALF } from '../world/island.js';
import { FALL } from '../world/rivers.js';
import { riverMesh } from './riverWater.js';
import { lens } from './lens.js';
import { TILE, fallBoxes, reefBoxes, touches } from '../world/ground.js';

const N = 64;                  // cells per tile side
const ROOT = HALF * 2;         // the root tile covers the whole square
const MIN_SIZE = TILE;         // the finest tiles: CELL (1.5 m) cells (world/ground.js works out the ground as drawn here)
// (except round a waterfall or a skerry, where they split once more, to 0.75 m, so the lip and the rock stay crisp)
const SPLIT = 1.9;             // split when nearer than SPLIT × the tile's size
const CLOSER = 5;              // at most this many times nearer than it is, for what binoculars magnify (lens.js)
const KEEP = 900;              // tiles kept in memory, at most

let SHARED_INDEX = null;

function sharedIndex() {
  if (SHARED_INDEX) return SHARED_INDEX;
  const V = N + 1, idx = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const a = j * V + i, b = a + 1, c = a + V, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  // skirts: one extra vertex below each edge vertex, edge by edge
  const base = V * V;
  const edges = [
    [...Array(V).keys()].map((i) => i),                        // z = 0
    [...Array(V).keys()].map((i) => (V - 1) * V + i),          // z = max
    [...Array(V).keys()].map((j) => j * V),                    // x = 0
    [...Array(V).keys()].map((j) => j * V + V - 1),            // x = max
  ];
  edges.forEach((edge, e) => {
    for (let k = 0; k < V - 1; k++) {
      const a = edge[k], b = edge[k + 1], sa = base + e * V + k, sb = sa + 1;
      idx.push(a, b, sa, b, sb, sa, a, sa, b, b, sa, sb);         // both faces: seen from either side
    }
  });
  SHARED_INDEX = { index: new THREE.BufferAttribute(new Uint32Array(idx), 1), edges };
  return SHARED_INDEX;
}

class Tile {
  constructor(level, i, j) {
    this.level = level; this.i = i; this.j = j;
    this.size = ROOT / 2 ** level;
    this.x0 = -HALF + i * this.size; this.z0 = -HALF + j * this.size;
    this.cx = this.x0 + this.size / 2; this.cz = this.z0 + this.size / 2;
    this.key = `${level}:${i}:${j}`;
    this.mesh = null; this.asked = false; this.used = 0;
    this.lo = -50; this.hi = 700;
  }
}

export class Terrain {
  constructor(scene, pool, material) {
    this.scene = scene; this.pool = pool; this.material = material;
    this.tiles = new Map();
    this.group = new THREE.Group();
    this.group.name = 'terrain'; this.group.userData.outdoors = true;
    scene.add(this.group);
    this.frame = 0;
    this.cam = new THREE.Vector3();
    this.shown = [];
    this.whole = false;             // every tile this camera calls for is there
  }

  /** The waterfalls (rivers.js, `plan.falls`), and the skerries: the ground round them is drawn finer. */
  setFalls(F, island) { this.falls = [...fallBoxes(F, FALL), ...reefBoxes(island)]; }

  tile(level, i, j) {
    const k = `${level}:${i}:${j}`;
    let t = this.tiles.get(k);
    if (!t) {
      t = new Tile(level, i, j);
      t.fine = t.size === MIN_SIZE && touches(this.falls, t.x0, t.z0, t.size);
      this.tiles.set(k, t);
    }
    return t;
  }

  /** How near the camera is to a tile (3D, to its box). */
  dist(t, cam) {
    const dx = Math.max(t.x0 - cam.x, 0, cam.x - (t.x0 + t.size));
    const dz = Math.max(t.z0 - cam.z, 0, cam.z - (t.z0 + t.size));
    const dy = Math.max(t.lo - cam.y, 0, cam.y - t.hi);
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  ask(t, cam) {
    if (t.asked) return;
    t.asked = true;
    const prio = this.dist(t, cam) / t.size + (t.level < 3 ? -10 : 0);
    this.pool.run({ type: 'tile', x0: t.x0, z0: t.z0, size: t.size, n: N, key: t.key }, prio).then((r) => {
      if (!r) { t.asked = false; return; }
      this.build(t, r);
    });
  }

  build(t, r) {
    const V = N + 1, step = t.size / N;
    const { index, edges } = sharedIndex();
    const count = V * V + 4 * V;
    const pos = new Float32Array(count * 3), nrm = new Float32Array(count * 3), surf = new Float32Array(count * 4);   // forest, shingle, dry, meadow
    const wet = new Float32Array(count * 4);       // wet gravel at the water's edge; depth of water here; a fall's spray; cliff
    const skirt = new Uint8Array(count);           // 1 along the foot of the skirts that hang from the tile's edges
    const turf = new Float32Array(count);          // 0 bare sand .. 1 turf
    for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) {
      const k = j * V + i;
      pos[k * 3] = i * step; pos[k * 3 + 1] = r.heights[k]; pos[k * 3 + 2] = j * step;
    }
    nrm.set(r.normals);
    surf.set(r.surf);
    wet.set(r.wet);
    turf.set(r.turf);
    const drop = step * 3 + 1.5;
    edges.forEach((edge, e) => edge.forEach((k, n) => {
      const s = V * V + e * V + n;
      pos[s * 3] = pos[k * 3]; pos[s * 3 + 1] = pos[k * 3 + 1] - drop; pos[s * 3 + 2] = pos[k * 3 + 2];
      nrm[s * 3] = nrm[k * 3]; nrm[s * 3 + 1] = nrm[k * 3 + 1]; nrm[s * 3 + 2] = nrm[k * 3 + 2];
      surf.copyWithin(s * 4, k * 4, k * 4 + 4);
      wet.copyWithin(s * 4, k * 4, k * 4 + 4);
      turf[s] = turf[k]; skirt[s] = 1;
    }));
    const g = new THREE.BufferGeometry();
    g.setIndex(index);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    g.setAttribute('aSurf', new THREE.BufferAttribute(surf, 4));
    g.setAttribute('aWet', new THREE.BufferAttribute(wet, 4));
    g.setAttribute('aTurf', new THREE.BufferAttribute(turf, 1));
    g.setAttribute('aSkirt', new THREE.BufferAttribute(skirt, 1));
    g.boundingBox = new THREE.Box3(new THREE.Vector3(0, r.lo - drop, 0), new THREE.Vector3(t.size, r.hi, t.size));
    g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
    const m = new THREE.Mesh(g, this.material);
    m.position.set(t.x0, 0, t.z0);
    m.updateMatrixWorld();
    m.matrixAutoUpdate = false;
    m.castShadow = t.size <= 1536;
    m.receiveShadow = true;
    m.visible = false;
    m.name = t.key;
    t.mesh = m; t.lo = r.lo; t.hi = r.hi;
    // streams and lakes on this tile: drawn with it (a child is hidden with its parent)
    const w = r.water && riverMesh(N, step, r.water, r.heights);
    if (w) { m.add(w); w.updateMatrixWorld(); w.matrixAutoUpdate = false; t.hi = Math.max(t.hi, w.geometry.boundingBox.max.y); }
    this.group.add(m);
  }

  /** Choose the tiles to draw for this camera. Call every frame. */
  update(camera) {
    const cam = this.cam.copy(camera.position);
    this.frame++;
    for (const m of this.shown) m.visible = false;
    this.shown.length = 0;
    this.whole = true;
    const visit = (t) => {
      t.used = this.frame;
      this.ask(t, cam);
      const k = lens.takes(t.cx - cam.x, t.cz - cam.z, t.size * 0.7072, 0.05) ? Math.min(lens.zoom, CLOSER) : 1;
      const want = (t.size > MIN_SIZE || t.fine) && this.dist(t, cam) / k < t.size * SPLIT;
      if (want) {
        const kids = [0, 1, 2, 3].map((q) => this.tile(t.level + 1, t.i * 2 + (q & 1), t.j * 2 + (q >> 1)));
        kids.forEach((k) => { k.used = this.frame; this.ask(k, cam); });
        if (kids.every((k) => k.mesh)) { kids.forEach(visit); return; }
        this.whole = false;
      }
      if (t.mesh) { t.mesh.visible = true; this.shown.push(t.mesh); } else this.whole = false;
    };
    visit(this.tile(0, 0, 0));
    if (this.frame % 30 === 0) this.tidy(cam);
  }

  /** Forget tiles not used lately once there are too many; re-rank the waiting ones. */
  tidy(cam) {
    this.pool.reprioritise((msg, was) => {
      if (msg.type !== 'tile') return was;              // the plants', the map's and the sea's jobs are theirs to rank
      const t = this.tiles.get(msg.key);
      if (!t || this.frame - t.used > 60) { if (t) t.asked = false; return null; }
      return this.dist(t, cam) / t.size + (t.level < 3 ? -10 : 0);
    });
    if (this.tiles.size < KEEP) return;
    const old = [...this.tiles.values()].filter((t) => this.frame - t.used > 120 && t.level > 1).sort((a, b) => a.used - b.used);
    for (const t of old.slice(0, this.tiles.size - KEEP * 0.8)) {
      if (t.mesh) {
        this.group.remove(t.mesh); t.mesh.geometry.setIndex(null); t.mesh.geometry.dispose();   // the index is shared: keep it
        for (const c of t.mesh.children) c.geometry.dispose();
      }
      this.tiles.delete(t.key);
    }
  }

  get loading() { return this.pool.pending; }
  get drawn() { return this.shown.length; }
}
