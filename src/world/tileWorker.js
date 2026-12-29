// Background worker: makes terrain tiles, the trees and boulders on them, grass, and the overview
// height map. Everything comes from island.js, so each player's machine makes the same island.
import { createIsland, HALF } from './island.js';
import { smooth } from './noise.js';
import { ROCK } from './rapids.js';
import { FALL } from './rivers.js';
import { Ground } from './ground.js';
import { caveWorld, inMouth, planCaves } from './caveSites.js';
import { cragsOf } from './crags.js';
import { ledgesIn } from './ledges.js';
import { WOOD_CELL, woodAt } from './wood.js';
import { NO_SNOW, WOODED } from './chart.js';
import { BRUSH_CELL, DEAD, ROCK_CELL, TREE_CELL, brushAt, rockAt, slopeAt as slope, treeAt } from './trees.js';

let isl = null;

onmessage = ({ data }) => {
  if (data.type === 'init') {
    // every worker plans the water itself (the same seed gives the same plan); the page takes the first's
    isl = createIsland(data.seed);
    const plan = isl.planWater();
    delete plan.debug;
    isl.useWater(plan);
    postMessage({ type: 'ready', plan: data.wantPlan ? plan : null });
    return;
  }
  if (data.type === 'mouths') { isl.mouths = data.mouths; return; }         // where caves open: nothing grows there
  if (data.type === 'caves') { postMessage({ type: 'caves', id: data.id, plan: planCaves(caveWorld(isl, new Ground(isl, FALL)), data.kit) }); return; }
  if (data.type === 'spawn') { spawn(data); return; }
  const fn = { tile, scatter, ledges, crags, grass, brush, tallgrass, wood, map, chart }[data.type];
  if (fn) fn(data);
};

/** How far up the sky the trees about a place reach (sine of the angle), from the forest 8-16 m round it. Worked
 *  out on a grid of the world's own, not the tile's, and smoothly in between: the water on both sides of a tile's
 *  edge must get the same, or what it mirrors changes along a dead straight line. */
function treeline(step) {
  const far = step > 24, c = far ? step : 8, rings = far ? [1] : [1, 2];       // (the coarsest tiles, far off: a cell about)
  const forest = new Map(), reach = new Map();
  const kept = (map, i, j, make) => {
    const k = i * 65536 + j;
    let v = map.get(k);
    if (v === undefined) map.set(k, v = make(i, j));
    return v;
  };
  const wood = (i, j) => isl.sample(i * c, j * c).forest;
  const about = (i, j) => {
    let s = 0;
    for (const r of rings) for (let b = -r; b <= r; b += r) for (let a = -r; a <= r; a += r) if (a || b) s += kept(forest, i + a, j + b, wood);
    return (s / (8 * rings.length)) * 0.8;
  };
  return (x, z) => {
    const i = Math.floor(x / c), j = Math.floor(z / c), u = x / c - i, w = z / c - j;
    let s = 0;
    for (const [a, b, q] of [[0, 0, (1 - u) * (1 - w)], [1, 0, u * (1 - w)], [0, 1, (1 - u) * w], [1, 1, u * w]]) if (q > 0) s += q * kept(reach, i + a, j + b, about);
    return s;
  };
}

/** A square of ground: heights and normals on an (n + 1)² grid, and surface hints. */
function tile({ id, x0, z0, size, n }) {
  const N = n + 1, B = N + 4, step = size / n;     // heights reach two cells past the tile, for its slopes
  const hb = new Float32Array(B * B);
  const surf = new Float32Array(N * N * 4);            // forest, shingle, dry, meadow
  const wet = new Float32Array(N * N * 4);             // the wet gravel at the water's edge; the water's depth here; a fall's spray; cliff (see below)
  const turf = new Float32Array(N * N);                // 0 bare sand .. 1 turf (island.js)
  const level = new Float32Array(N * N).fill(NaN);     // the water's surface (NaN: none)
  const low = new Float32Array(N * N).fill(NaN);       // a lower water's level, where two meet: over a fall's lip, or under a bank
  const flow = new Float32Array(N * N * 4);            // its current, m/s; how high the trees about stand in its sky; churn (plunge pools)
  const rapid = new Float32Array(N * N * 4);           // its white water and standing waves (rapids.js): white, waves, swell, waves a meter
  const lip = new Float32Array(N * N).fill(50);        // near a fall's lip: the water stops where it lies deeper than this over the ground (the rock has dropped away)
  const edgeL = new Float32Array(B * B).fill(NaN);      // the level of the water standing at each height in hb (at a brink, of that below it)
  let anyWater = false;
  // a channel's water is drawn a little past its edge (under the banks, out of sight), and further on
  // coarse tiles so a stream still shows when its width is less than a cell
  const band = 1.2 + 1.1 * step;
  for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) {
    const s = isl.sample(x0 + (i - 2) * step, z0 + (j - 2) * step, 1.5 * step);
    hb[j * B + i] = s.h;
    if (i > 0 && j > 0 && i <= N + 2 && j <= N + 2) {
      const w = s.water;
      // at the mouth it comes down to the sea and fades into it (riverWater.js); over a waterfall its own
      // falling water takes over (waterfalls.js)
      let lower = NaN;                               // (the level of a second water, under that)
      let L = w.near < band && w.river >= 0 && !w.fall ? w.river : NaN;
      // (and where the sea stands over its banks, down to it at the sides as well)
      if (L < 1.5 && w.near > 0.3) L *= 1 - smooth(0.3, band, w.near) * (1 - smooth(1, 1.5, L));
      if (!Number.isNaN(w.lake)) L = Number.isNaN(L) ? w.lake : Math.max(L, w.lake);
      // two waters meeting under the ground here: both levels, so each runs on into the bank between them
      const P = w.poolUnder, U = w.under;
      if (L > s.h) { if (P < L - 0.4) lower = P; else if (U < L - 0.4) lower = U; } else {
        let hi = L, lo = L;
        for (const q of [P, U]) { if (!(q <= hi)) hi = Number.isNaN(q) ? hi : q; if (!(q >= lo)) lo = Number.isNaN(q) ? lo : q; }
        L = hi;
        if (lo < hi - 0.4) lower = lo;
      }
      // coming up to a fall: level right up to the lip and one cell over it; the water shader cuts it off
      // where the rock falls away, and there waterfalls.js takes over
      const brink = !Number.isNaN(w.lip) && w.near < band && w.past < 1.3 * step;
      if (brink) { const below = Number.isNaN(w.poolUnder) ? (L < w.lip - 0.4 ? L : w.under) : w.poolUnder; lower = below < w.lip - 0.4 ? below : NaN; L = w.lip; }
      edgeL[j * B + i] = brink ? lower : L;
      if (i < 2 || j < 2 || i > N + 1 || j > N + 1) continue;
      const v = (j - 2) * N + (i - 2), k = v * 4;
      surf[k] = s.forest; surf[k + 1] = s.shingle; surf[k + 2] = s.dry; surf[k + 3] = s.meadow; turf[v] = s.turf;
      low[v] = lower;
      if (brink) lip[v] = 0.5;
      const under = Number.isNaN(L) || (brink && L - s.h > 0.8) ? (Number.isNaN(lower) ? -10 : lower - s.h) : L - s.h;
      wet[k] = w.bank; wet[k + 1] = under; wet[k + 2] = w.spray;
      if (!Number.isNaN(L)) { level[v] = L; flow[v * 4] = w.fx; flow[v * 4 + 1] = w.fz; flow[v * 4 + 3] = w.pool; rapid[v * 4] = w.white; rapid[v * 4 + 1] = w.waves; rapid[v * 4 + 2] = brink ? 0 : w.swell; rapid[v * 4 + 3] = w.wavesPerM; anyWater = true; }
    }
  }
  // no water ends in the air: on the finest tiles, where its edge still stands over lower ground (a corner of a
  // bank too sharp for the grid), the surface is brought down to that ground; where the ground is above it, it
  // runs on into it out of sight
  if (anyWater && step <= 1.5) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const v = j * N + i, c = (j + 2) * B + i + 2, h = hb[c];
    const has = level[v];
    if (has > h || lip[v] < 10 || !Number.isNaN(low[v])) continue;
    let on = NaN, down = false;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const q = c + b * B + a, L = edgeL[q];
      if (!(L - hb[q] > 0.1) || Math.abs(L - has) < 0.6 * step + 0.5) continue;       // (one it runs on into already: waterGrid.js, `steep`)
      if (L <= h) { if (!(L <= on)) on = L; } else if (L - h < 2.6 * step + 0.4) down = true;
    }
    const to = down ? Math.max(h - 0.05, 0) : on;
    if (Number.isNaN(to)) continue;
    if (!Number.isNaN(has)) low[v] = Math.min(has, to);
    level[v] = Number.isNaN(has) ? to : Math.max(has, to);
  }
  // what the water mirrors: the sky sees only open sky, so in the woods the trees on the banks have to be put in
  if (anyWater) {
    const trees = treeline(step);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const v = j * N + i;
      if (!Number.isNaN(level[v])) flow[v * 4 + 2] = trees(x0 + i * step, z0 + j * step);
    }
  }
  // cliff: 1 at every corner of a steep triangle (cut as in terrain.js), however level the ground on the
  // corner's other side. The normals can't tell: at a cliff's top or foot some corners' normals still say
  // grass, and the grass was drawn out from there in a long spike across the whole face. It fades over the
  // next 1.5 m or so of level ground (below 0 further out on coarse tiles, or their ledges would lose their
  // grass), smoothed, so the edge of the grass doesn't show the grid's steps.
  const cliff = new Float32Array(B * B);
  const mark = (dx, dz, a, b, c) => {
    const s = smooth(0.36, 0.46, 1 - step / Math.sqrt(dx * dx + dz * dz + step * step));
    if (s > cliff[a]) cliff[a] = s;
    if (s > cliff[b]) cliff[b] = s;
    if (s > cliff[c]) cliff[c] = s;
  };
  const fade = Math.max(step / 1.5, 1);
  for (let j = 0; j < B - 1; j++) for (let i = 0; i < B - 1; i++) {
    const a = j * B + i, b = a + 1, c = a + B, d = c + 1;
    mark(hb[b] - hb[a], hb[c] - hb[a], a, c, b);
    mark(hb[d] - hb[c], hb[d] - hb[b], b, c, d);
  }
  const heights = new Float32Array(N * N), normals = new Float32Array(N * N * 3);
  let lo = 1e9, hi = -1e9;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const c = (j + 2) * B + (i + 2), h = hb[c];
    heights[j * N + i] = h;
    if (h < lo) lo = h; if (h > hi) hi = h;
    const dx = hb[c + 1] - hb[c - 1], dz = hb[c + B] - hb[c - B];
    let nx = -dx, ny = 2 * step, nz = -dz;
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    nx /= l; ny /= l; nz /= l;
    const k = (j * N + i) * 3;
    normals[k] = nx; normals[k + 1] = ny; normals[k + 2] = nz;
    const k4 = (j * N + i) * 4;
    const near = Math.max(cliff[c], (4 * cliff[c] + 2 * (cliff[c - 1] + cliff[c + 1] + cliff[c - B] + cliff[c + B])
      + cliff[c - B - 1] + cliff[c - B + 1] + cliff[c + B - 1] + cliff[c + B + 1]) / 16);
    wet[k4 + 3] = 1 - (1 - near) * fade;
    surf[k4] *= 1 - smooth(0.32, 0.55, 1 - ny);         // no forest on steep ground
    surf[k4 + 3] *= 1 - smooth(0.2, 0.34, 1 - ny);      // nor tall grass
  }
  const water = anyWater ? { level, low, flow, rapid, lip } : null;
  postMessage({ type: 'tile', id, heights, normals, surf, wet, turf, water, lo, hi },
    [heights.buffer, normals.buffer, surf.buffer, wet.buffer, turf.buffer, ...(water ? [level.buffer, low.buffer, flow.buffer, rapid.buffer, lip.buffer] : [])]);
}

const slopeAt = (x, z, h) => slope(isl, x, z, h);


/** Trees and boulders on a square (the grid of cells is the world's, so squares join seamlessly).
 *  trees, rocks: [x, y, z, scale, rot, kind or look]; dead trees, on their own: the same and then [i, j], their name. */
function scatter({ id, x0, z0, size }) {
  const trees = [], dead = [], rocks = [];
  const cells = (c, fn) => {
    for (let j = Math.ceil(z0 / c); j < Math.ceil((z0 + size) / c); j++) for (let i = Math.ceil(x0 / c); i < Math.ceil((x0 + size) / c); i++) fn(i, j);
  };
  cells(TREE_CELL, (i, j) => {
    const t = treeAt(isl, i, j);
    if (!t) return;
    if (t.kind === DEAD) dead.push(t.x, t.y, t.z, t.scale, t.rot, t.look, i, j);
    else trees.push(t.x, t.y, t.z, t.scale, t.rot, t.kind);
  });
  cells(ROCK_CELL, (i, j) => {
    const r = rockAt(isl, i, j);
    if (r) rocks.push(r.x, r.y, r.z, r.scale, r.rot, r.look);
  });
  fallRocks(x0, z0, size, rocks);
  const R = isl.waterPlan?.rocks ?? [];                          // in the rapids (rapids.js)
  for (let k = 0; k < R.length; k += ROCK) if (R[k] >= x0 && R[k + 1] >= z0 && R[k] < x0 + size && R[k + 1] < z0 + size) rocks.push(R[k], R[k + 9], R[k + 1], R[k + 4], R[k + 6], R[k + 5]);
  const t = new Float32Array(trees), d = new Float32Array(dead), b = new Float32Array(rocks);
  postMessage({ type: 'scatter', id, trees: t, dead: d, rocks: b }, [t.buffer, d.buffer, b.buffer]);
}

/** The ledges on the cliffs of a square (ledges.js). */
let drawn = null;
function ledges({ id, x0, z0, size }) {
  const a = new Float32Array(ledgesIn(isl, (drawn ??= new Ground(isl, FALL)), x0, z0, size));
  postMessage({ type: 'ledges', id, ledges: a }, [a.buffer]);
}

/** Where the mountain goats of a square live, and all the ways over it (crags.js). kit: the ledges' shapes. */
function crags({ id, i, j, kit }) { postMessage({ type: 'crags', id, made: cragsOf(isl, (drawn ??= new Ground(isl, FALL)), kit, i, j) }); }

/** The herring's bay, and the places of all who come to it (game/herringSpawn.js, herringCrowd.js): some tenths of a second's work. */
async function spawn({ id }) {
  const [{ HerringSpawn }, { HerringCrowd }] = await Promise.all([import('../game/herringSpawn.js'), import('../game/herringCrowd.js')]);
  const of = new HerringSpawn({ island: isl }), place = of.place;
  postMessage({ type: 'spawn', id, place: place || null, places: place ? new HerringCrowd({ island: isl, spawn: of }).work() : null });
}

/** Boulders a waterfall has brought down: round its pool (leaving the outlet open), beside where it
 *  lands, and a few holding the stream in at the lip. */
function fallRocks(x0, z0, size, rocks) {
  const F = isl.waterPlan?.falls, { hash } = isl;
  if (!F) return;
  for (let f = 0, id = 0; f < F.length; f += FALL, id++) {
    if (F[f + 3] < x0 - 40 || F[f + 3] > x0 + size + 40 || F[f + 4] < z0 - 40 || F[f + 4] > z0 + size + 40) continue;
    const hw = F[f + 6], ux = F[f + 14], uz = F[f + 15], pool = F[f + 11] > 0;
    const R = pool ? F[f + 11] : hw + 1.2, cx = pool ? F[f + 9] : F[f + 3], cz = pool ? F[f + 10] : F[f + 4];
    const put = (x, z, scale, k) => {
      if (x < x0 || z < z0 || x >= x0 + size || z >= z0 + size) return;
      const h = isl.height(x, z);
      if (h > F[f + 2] + 1.5 || h < 0 || slopeAt(x, z, h) > 0.5) return;      // none hanging on the rock face
      rocks.push(x, h - 0.3 * scale, z, scale, hash(id, k, 262) * 6.2832, Math.floor(hash(id, k, 263) * 3));
    };
    const a0 = Math.atan2(uz, ux), n = pool ? 16 : 9;
    for (let k = 0; k < n; k++) {
      const a = a0 + 0.55 + (k + 0.8 * hash(id, k, 264)) / n * (2 * Math.PI - 1.1), q = hash(id, k, 265);
      if (Math.cos(a - a0) < -0.75) continue;                    // not behind the water, against the rock
      const r = R * (0.92 + 0.35 * hash(id, k, 266));
      put(cx + Math.cos(a) * r, cz + Math.sin(a) * r, 0.3 + 1.0 * q * q, k);
    }
    for (let k = 0; k < 4; k++) {                                // the big ones it lands among
      const side = k & 1 ? 1 : -1, off = side * (hw + 0.7 + 1.2 * hash(id, k, 267)), out = (hash(id, k, 268) - 0.3) * 2.5;
      put(F[f + 3] - uz * off + ux * out, F[f + 4] + ux * off + uz * out, 0.6 + 0.8 * hash(id, k, 269), 40 + k);
    }
    for (let k = 0; k < 4; k++) {
      const side = k & 1 ? 1 : -1, off = side * (hw + 0.5 + 0.5 * hash(id, k, 270)), back = 0.4 + (k >> 1) * 1.8 + hash(id, k, 271);
      put(F[f] - uz * off - ux * back, F[f + 1] + ux * off - uz * back, 0.3 + 0.35 * hash(id, k, 272), 50 + k);
    }
  }
}

/** Grass clumps on a small square: where it is not sand, rock, snow or deep forest.
 *  [x, y, z, scale, rot, look]: look is how dry (the fraction) and how bleached by the beach (tenths). */
const grassLook = (dry, bleach) => Math.floor(Math.min(bleach, 1) * 10) + Math.min(Math.max(dry, 0.02), 0.98);
function grass({ id, x0, z0, size, spacing }) {
  const { hash } = isl;
  const out = [];
  const n = Math.round(size / spacing);
  const gi = Math.round(x0 / spacing), gj = Math.round(z0 / spacing);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const I = gi + i, J = gj + j;
    const x = (I + hash(I, J, 221)) * spacing, z = (J + hash(I, J, 222)) * spacing;
    if (isl.mouths && inMouth(isl.mouths, x, z)) continue;
    const s = isl.sample(x, z);
    if (s.turf < 0.28 || s.h > 430 || s.water.depth > -0.12) continue;
    const { h, forest, dry, turf } = s;
    const slope = slopeAt(x, z, h);
    const keep = (1 - smooth(0.24, 0.36, slope)) * (1 - 0.8 * smooth(0.3, 0.7, forest)) * smooth(0.28, 0.6, turf) * (1 - 0.6 * smooth(0.2, 0.7, s.meadow)) * (1 - 0.85 * s.water.bank);
    if (hash(I, J, 223) > keep) continue;
    const edge = 1 - smooth(0.45, 0.95, turf);                  // toward the sand: smaller, and bleached
    out.push(x, h, z, (0.75 + 0.6 * hash(I, J, 224)) * (1 - 0.3 * edge), hash(I, J, 225) * 6.2832, grassLook(dry, edge));
    // along the edge small tufts crowd in between, so it is blades that meet the sand, not a colour
    if (edge > 0.02) for (let k = 0; k < 4; k++) {
      if (hash(I, J, 226 + k) > edge * 1.6) continue;
      const tx = x + (hash(I, J, 311 + k) - 0.5) * 1.1, tz = z + (hash(I, J, 315 + k) - 0.5) * 1.1;
      out.push(tx, isl.height(tx, tz), tz, 0.3 + 0.35 * hash(I, J, 319 + k), hash(I, J, 323 + k) * 6.2832, grassLook(dry, edge * (0.6 + 0.6 * hash(I, J, 327 + k))));
    }
  }
  const a = new Float32Array(out);
  postMessage({ type: 'grass', id, grass: a }, [a.buffer]);
}

/** Underbrush on a square (trees.js says what grows): [x, y, z, scale, rot, kind] each. */
function brush({ id, x0, z0, size }) {
  const out = [];
  const i0 = Math.ceil(x0 / BRUSH_CELL), i1 = Math.ceil((x0 + size) / BRUSH_CELL);
  const j0 = Math.ceil(z0 / BRUSH_CELL), j1 = Math.ceil((z0 + size) / BRUSH_CELL);
  for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
    const b = brushAt(isl, i, j);
    if (b) out.push(b.x, b.y, b.z, b.scale, b.rot, b.kind);
  }
  const a = new Float32Array(out);
  postMessage({ type: 'brush', id, brush: a }, [a.buffer]);
}

/** Tall grass on a square: clumps across the meadows, thick in their hearts, thinning at the edges;
 *  and shorter, paler dune grass along the top of the beach, in colonies reaching out over the sand.
 *  [x, y, z, scale, rot, dry, variant] with variant 0 leafy, 1 going to seed. */
const TALL_CELL = 0.7;
function tallgrass({ id, x0, z0, size }) {
  const { hash, noise } = isl;
  const out = [];
  const i0 = Math.ceil(x0 / TALL_CELL), i1 = Math.ceil((x0 + size) / TALL_CELL);
  const j0 = Math.ceil(z0 / TALL_CELL), j1 = Math.ceil((z0 + size) / TALL_CELL);
  for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
    const x = (i + 0.05 + 0.9 * hash(i, j, 251)) * TALL_CELL, z = (j + 0.05 + 0.9 * hash(i, j, 252)) * TALL_CELL;
    if (isl.mouths && inMouth(isl.mouths, x, z)) continue;
    const s = isl.sample(x, z);
    if (s.water.depth > -0.2) continue;
    if (s.turf > 0.1 && s.turf < 0.95) {
      const { h, turf, dry } = s;
      const colony = 0.12 + 0.88 * smooth(-0.15, 0.45, noise(x / 4.5, z / 4.5, 258));
      const q = smooth(0.1, 0.5, turf) * (1 - smooth(0.6, 0.95, turf)) * colony * (1 - 0.7 * s.forest) * (1 - 0.8 * s.shingle) * (1 - s.water.bank);
      if (hash(i, j, 254) < 0.75 * q && slopeAt(x, z, h) < 0.3) {
        out.push(x, h - 0.04, z, (0.34 + 0.32 * hash(i, j, 256)) * (0.7 + 0.3 * colony), hash(i, j, 257) * 6.2832, Math.min(0.5 + 0.4 * hash(i, j, 259) + 0.25 * dry, 1), hash(i, j, 255) < 0.3 ? 1 : 0);
        continue;
      }
    }
    if (s.meadow < 0.05) continue;
    const slope = slopeAt(x, z, s.h);
    const patchy = 0.6 + 0.4 * smooth(-0.4, 0.3, noise(x / 11, z / 11, 253));
    const p = smooth(0.05, 0.6, s.meadow) * (1 - smooth(0.2, 0.34, slope)) * patchy;
    if (hash(i, j, 254) > p) continue;
    const seedy = hash(i, j, 255) < 0.25 + 0.5 * s.dry ? 1 : 0;
    out.push(x, s.h - 0.03, z, (0.6 + 0.45 * hash(i, j, 256)) * (0.7 + 0.3 * p), hash(i, j, 257) * 6.2832, s.dry, seedy);
  }
  const a = new Float32Array(out);
  postMessage({ type: 'tallgrass', id, tall: a }, [a.buffer]);
}

/** Loose wood on a square (wood.js). [i, j, x, y, z, scale, rot, pitch, kind, look] */
function wood({ id, x0, z0, size }) {
  const out = [], n = Math.round(size / WOOD_CELL), gi = Math.round(x0 / WOOD_CELL), gj = Math.round(z0 / WOOD_CELL);
  for (let j = gj; j < gj + n; j++) for (let i = gi; i < gi + n; i++) {
    const w = woodAt(isl, i, j);
    if (w) out.push(i, j, w.x, w.y, w.z, w.scale, w.rot, w.pitch, w.kind, w.look);
  }
  const a = new Float32Array(out);
  postMessage({ type: 'wood', id, wood: a }, [a.buffer]);
}

// the map's inks, flat as a printed poster's
const INKS = {
  deep: [45, 86, 94], shelf: [74, 124, 126], shallow: [112, 158, 150], river: [62, 116, 130],
  sand: [222, 203, 154], turf: [158, 166, 104], wood: [88, 120, 84], rock: [158, 141, 116],
};
const BARE = 465;                      // m: about where the grass gives way to bare rock (terrainMaterial.js)
/** A square of the minimap (src/ui/minimap.js) as n × n dots of color: sea by depth, beaches, open ground,
 *  woods and rock, lit from the northwest in a few flat steps, with a contour line every `contour` m. Snow comes and goes,
 *  so the map lays that on itself: `high` is how high each dot is where snow can lie (m; NO_SNOW: it can't), and `lit`
 *  how lit it is, in hundredths, with WOODED added under trees. */
function chart({ id, x0, z0, size, n, contour }) {
  const px = new Uint8ClampedArray(n * n * 4), dot = size / n, B = n + 1;      // a row and column over, for the slopes
  const H = new Float32Array(B * B), ink = new Array(B * B), high = new Int16Array(n * n).fill(NO_SNOW), lit = new Uint8Array(n * n);
  for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) {
    const s = isl.sample(x0 + (i + 0.5) * dot, z0 + (j + 0.5) * dot), w = s.water, h = s.h;
    H[j * B + i] = h;
    ink[j * B + i] = h <= 0 ? (h > -2.5 ? INKS.shallow : h > -14 ? INKS.shelf : INKS.deep)
      : w.depth > 0 || (w.river >= 0 && w.near < dot * 0.4) ? INKS.river              // a stream narrower than a dot still shows
        : s.turf < 0.5 ? INKS.sand : s.forest > 0.4 ? INKS.wood : null;
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * B + i, o = (j * n + i) * 4, h = H[k], gx = (H[k + 1] - h) / dot, gz = (H[k + B] - h) / dot;
    const steep = gx * gx + gz * gz, c = ink[k] ?? (h > BARE || steep > 0.8 ? INKS.rock : INKS.turf);
    let light = 1;
    if (h > 0 && c !== INKS.river) {
      light = 1 + Math.min(Math.max(Math.round((gx + gz) * 2.4), -3), 2) * 0.09;      // ground rising away from the northwest faces it
      if (contour && (Math.floor(h / contour) !== Math.floor(H[k + 1] / contour) || Math.floor(h / contour) !== Math.floor(H[k + B] / contour))) light *= 0.84;
      if (steep < 1.8) high[j * n + i] = Math.round(h);          // (it slides off anything steeper)
    }
    lit[j * n + i] = Math.round(light * 100) + (c === INKS.wood ? WOODED : 0);
    px[o] = c[0] * light; px[o + 1] = c[1] * light; px[o + 2] = c[2] * light; px[o + 3] = 255;
  }
  postMessage({ type: 'chart', id, px, high, lit }, [px.buffer, high.buffer, lit.buffer]);
}

/** Heights, and the level of any river's water near its mouth (0: none, up to 2 m), on a size² grid over a square (x0, z0, span), by default the whole island at a coarse
 *  grid: for the sea's depth, the overview, and a sharper patch round the camera. */
function map({ id, size, x0 = -HALF, z0 = -HALF, span = 2 * HALF }) {
  const H = new Float32Array(size * size * 2), step = span / size;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const s = isl.sample(x0 + (i + 0.5) * step, z0 + (j + 0.5) * step), w = s.water, k = (j * size + i) * 2;
    H[k] = s.h;
    if (w.river > 0 && w.near < 4 && !w.fall) H[k + 1] = Math.min(w.river, 2) * (1 - smooth(0.5, 4, w.near));
  }
  postMessage({ type: 'map', id, heights: H, size }, [H.buffer]);
}
