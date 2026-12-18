// Background worker: makes terrain tiles, the trees and boulders on them, grass, and the overview
// height map. Everything comes from island.js, so each player's machine makes the same island.
import { createIsland, HALF, TREELINE } from './island.js';
import { smooth } from './noise.js';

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
  const fn = { tile, scatter, grass, brush, tallgrass, map }[data.type];
  if (fn) fn(data);
};

/** A square of ground: heights and normals on an (n + 1)² grid, and surface hints. */
function tile({ id, x0, z0, size, n }) {
  const N = n + 1, B = N + 2, step = size / n;
  const hb = new Float32Array(B * B);
  const surf = new Float32Array(N * N * 4);            // forest, shingle, dry, meadow
  const wet = new Float32Array(N * N * 2);             // the wet gravel at the water's edge; the water's depth here
  const level = new Float32Array(N * N).fill(NaN);     // the water's surface (NaN: none)
  const flow = new Float32Array(N * N * 4);            // its current, m/s; how high the trees about stand in its sky; churn (plunge pools)
  let anyWater = false;
  // a channel's water is drawn a little past its edge (under the banks, out of sight), and further on
  // coarse tiles so a stream still shows when its width is less than a cell
  const band = 1.2 + 1.1 * step;
  for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) {
    const s = isl.sample(x0 + (i - 1) * step, z0 + (j - 1) * step);
    hb[j * B + i] = s.h;
    if (i > 0 && j > 0 && i <= N && j <= N) {
      const v = (j - 1) * N + (i - 1), k = v * 4, w = s.water;
      surf[k] = s.forest; surf[k + 1] = s.shingle; surf[k + 2] = s.dry; surf[k + 3] = s.meadow;
      // at the mouth the sea takes over; over a waterfall its own falling water does (waterfalls.js)
      let L = w.near < band && w.river > 0.35 && !w.fall ? w.river : NaN;
      if (!Number.isNaN(w.lake)) L = Number.isNaN(L) ? w.lake : Math.max(L, w.lake);
      wet[v * 2] = w.bank; wet[v * 2 + 1] = Number.isNaN(L) ? -10 : L - s.h;
      if (!Number.isNaN(L)) { level[v] = L; flow[v * 4] = w.fx; flow[v * 4 + 1] = w.fz; flow[v * 4 + 3] = w.pool; anyWater = true; }
    }
  }
  // what the water mirrors: the sky sees only open sky, so in the woods the trees on the banks have to
  // be put in: from the forest 8-16 m about, how far up the sky they reach (sine of the angle)
  if (anyWater) {
    const r1 = Math.max(1, Math.round(8 / step)), r2 = Math.max(1, Math.round(16 / step));
    const f = (i, j) => surf[(Math.min(Math.max(j, 0), N - 1) * N + Math.min(Math.max(i, 0), N - 1)) * 4];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const v = j * N + i;
      if (Number.isNaN(level[v])) continue;
      let s = 0;
      for (const r of [r1, r2]) s += f(i + r, j) + f(i - r, j) + f(i, j + r) + f(i, j - r) + f(i + r, j + r) + f(i - r, j - r) + f(i + r, j - r) + f(i - r, j + r);
      flow[v * 4 + 2] = Math.min(s / 16, 1) * 0.8;
    }
  }
  const heights = new Float32Array(N * N), normals = new Float32Array(N * N * 3);
  let lo = 1e9, hi = -1e9;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const c = (j + 1) * B + (i + 1), h = hb[c];
    heights[j * N + i] = h;
    if (h < lo) lo = h; if (h > hi) hi = h;
    const dx = hb[c + 1] - hb[c - 1], dz = hb[c + B] - hb[c - B];
    let nx = -dx, ny = 2 * step, nz = -dz;
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    nx /= l; ny /= l; nz /= l;
    const k = (j * N + i) * 3;
    normals[k] = nx; normals[k + 1] = ny; normals[k + 2] = nz;
    const k4 = (j * N + i) * 4;
    surf[k4] *= 1 - smooth(0.32, 0.55, 1 - ny);         // no forest on steep ground
    surf[k4 + 3] *= 1 - smooth(0.2, 0.34, 1 - ny);      // nor tall grass
  }
  const water = anyWater ? { level, flow } : null;
  postMessage({ type: 'tile', id, heights, normals, surf, wet, water, lo, hi },
    [heights.buffer, normals.buffer, surf.buffer, wet.buffer, ...(water ? [level.buffer, flow.buffer] : [])]);
}

function slopeAt(x, z, h) {
  const e = 1.5;
  const dx = isl.height(x + e, z) - h, dz = isl.height(x, z + e) - h;
  return 1 - e / Math.sqrt(dx * dx + dz * dz + e * e);   // 1 - normal.y
}

export const SPECIES = ['fir_a', 'fir_b', 'alder'];
const TREE_CELL = 8, ROCK_CELL = 22;

/** Trees and boulders on a square (the grid of cells is the world's, so squares join seamlessly). */
function scatter({ id, x0, z0, size }) {
  const { hash } = isl;
  const trees = [], rocks = [];
  const i0 = Math.ceil(x0 / TREE_CELL), i1 = Math.ceil((x0 + size) / TREE_CELL);
  const j0 = Math.ceil(z0 / TREE_CELL), j1 = Math.ceil((z0 + size) / TREE_CELL);
  for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
    const r = hash(i, j, 201);
    if (r > 0.92) continue;
    const x = (i + 0.1 + 0.8 * hash(i, j, 202)) * TREE_CELL, z = (j + 0.1 + 0.8 * hash(i, j, 203)) * TREE_CELL;
    const s = isl.sample(x, z);
    if (s.h < 2.5 || s.h > TREELINE + 40 || s.water.depth > -1 || s.water.near < 2) continue;   // not in the water nor on its brink
    const { h, forest, m, dry, e } = s;
    const slope = slopeAt(x, z, h);
    if (slope > 0.5) continue;
    const dens = forest * (1 - smooth(0.3, 0.48, slope)) * 0.95 + 0.025 * smooth(8, 60, e) * (1 - smooth(0.2, 0.4, slope));
    if (r > dens) continue;
    const kind = h < 170 && m < 0.35 && hash(i, j, 204) < 0.45 * (1.2 - dry) ? 2 : hash(i, j, 205) < 0.55 ? 0 : 1;
    const high = smooth(TREELINE - 120, TREELINE + 20, h);    // smaller, stunted toward the tree line
    const scale = (0.7 + 0.55 * hash(i, j, 206)) * (1 - 0.45 * high);
    trees.push(x, h - 0.15, z, scale, hash(i, j, 207) * 6.2832, kind);
  }
  const k0 = Math.ceil(x0 / ROCK_CELL), k1 = Math.ceil((x0 + size) / ROCK_CELL);
  const l0 = Math.ceil(z0 / ROCK_CELL), l1 = Math.ceil((z0 + size) / ROCK_CELL);
  for (let j = l0; j < l1; j++) for (let i = k0; i < k1; i++) {
    const x = (i + hash(i, j, 211)) * ROCK_CELL, z = (j + hash(i, j, 212)) * ROCK_CELL;
    const s = isl.sample(x, z), h = s.h, bank = s.water.bank;
    if (h < -1.5) continue;
    const slope = slopeAt(x, z, h);
    const p = 0.3 * bank + 0.07 + 0.55 * smooth(0.25, 0.55, slope) + 0.25 * smooth(-1, 3, h) * (1 - smooth(3, 8, h));
    if (hash(i, j, 213) > p) continue;
    const scale = 0.35 + 1.4 * hash(i, j, 214) ** 2.2;
    rocks.push(x, h - 0.25 * scale, z, scale, hash(i, j, 215) * 6.2832, Math.floor(hash(i, j, 216) * 3));
  }
  const t = new Float32Array(trees), b = new Float32Array(rocks);
  postMessage({ type: 'scatter', id, trees: t, rocks: b }, [t.buffer, b.buffer]);
}

/** Grass clumps on a small square: where it is not sand, rock, snow or deep forest. */
function grass({ id, x0, z0, size, spacing }) {
  const { hash } = isl;
  const out = [];
  const n = Math.round(size / spacing);
  const gi = Math.round(x0 / spacing), gj = Math.round(z0 / spacing);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const I = gi + i, J = gj + j;
    const x = (I + hash(I, J, 221)) * spacing, z = (J + hash(I, J, 222)) * spacing;
    const s = isl.sample(x, z);
    if (s.h < 3.2 || s.h > 430 || s.water.depth > -0.12) continue;
    const { h, forest, dry } = s;
    const slope = slopeAt(x, z, h);
    const keep = (1 - smooth(0.24, 0.36, slope)) * (1 - 0.8 * smooth(0.3, 0.7, forest)) * smooth(3.2, 5, h) * (1 - 0.6 * smooth(0.2, 0.7, s.meadow)) * (1 - 0.85 * s.water.bank);
    if (hash(I, J, 223) > keep) continue;
    out.push(x, h, z, 0.75 + 0.6 * hash(I, J, 224), hash(I, J, 225) * 6.2832, dry);
  }
  const a = new Float32Array(out);
  postMessage({ type: 'grass', id, grass: a }, [a.buffer]);
}

/** Underbrush on a square: ferns in clumps on the moist forest floor, shrubs along forest edges,
 *  young firs in the glades. [x, y, z, scale, rot, kind] with kind 0 fern, 1 shrub, 2 sapling. */
const BRUSH_CELL = 1.25;
function brush({ id, x0, z0, size }) {
  const { hash, noise } = isl;
  const out = [];
  const i0 = Math.ceil(x0 / BRUSH_CELL), i1 = Math.ceil((x0 + size) / BRUSH_CELL);
  const j0 = Math.ceil(z0 / BRUSH_CELL), j1 = Math.ceil((z0 + size) / BRUSH_CELL);
  for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
    const x = (i + 0.1 + 0.8 * hash(i, j, 241)) * BRUSH_CELL, z = (j + 0.1 + 0.8 * hash(i, j, 242)) * BRUSH_CELL;
    const s = isl.sample(x, z);
    if (s.h < 4 || s.h > TREELINE + 40 || s.water.depth > -0.3) continue;
    const { h, forest, dry, e } = s;
    const slope = slopeAt(x, z, h);
    if (slope > 0.42) continue;
    const ok = (1 - smooth(0.3, 0.42, slope)) * smooth(4, 7, h) * smooth(20, 60, e);
    const clump = smooth(-0.35, 0.35, noise(x / 9, z / 9, 243));          // ferns grow in drifts
    const edge = smooth(0.05, 0.35, forest) * (1 - smooth(0.55, 0.9, forest));
    const pF = smooth(0.15, 0.55, forest) * (0.6 + 0.4 * (1 - dry)) * (0.3 + 0.7 * clump) * 0.85 * ok;
    const pS = (0.5 * edge + 0.04 + 0.12 * smooth(0.6, 1, forest)) * (0.35 + 0.65 * smooth(-0.4, 0.3, noise(x / 14, z / 14, 244))) * ok;
    const pY = 0.045 * edge * ok;
    const r = hash(i, j, 245);
    let kind;
    if (r < pF) kind = 0; else if (r < pF + pS) kind = 1; else if (r < pF + pS + pY) kind = 2; else continue;
    const q = hash(i, j, 246);
    const scale = kind === 0 ? 0.8 + 0.6 * q : kind === 1 ? 0.55 + 0.6 * q : 0.4 + 0.7 * q;
    out.push(x, h - 0.05, z, scale, hash(i, j, 247) * 6.2832, kind);
  }
  const a = new Float32Array(out);
  postMessage({ type: 'brush', id, brush: a }, [a.buffer]);
}

/** Tall grass on a square: clumps across the meadows, thick in their hearts, thinning at the edges.
 *  [x, y, z, scale, rot, dry, variant] with variant 0 leafy, 1 going to seed. */
const TALL_CELL = 0.7;
function tallgrass({ id, x0, z0, size }) {
  const { hash, noise } = isl;
  const out = [];
  const i0 = Math.ceil(x0 / TALL_CELL), i1 = Math.ceil((x0 + size) / TALL_CELL);
  const j0 = Math.ceil(z0 / TALL_CELL), j1 = Math.ceil((z0 + size) / TALL_CELL);
  for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
    const x = (i + 0.05 + 0.9 * hash(i, j, 251)) * TALL_CELL, z = (j + 0.05 + 0.9 * hash(i, j, 252)) * TALL_CELL;
    const s = isl.sample(x, z);
    if (s.meadow < 0.05 || s.water.depth > -0.2) continue;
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

/** Heights on a size² grid over a square (x0, z0, span), by default the whole island at a coarse
 *  grid: for the sea's depth, the overview, and a sharper patch round the camera. */
function map({ id, size, x0 = -HALF, z0 = -HALF, span = 2 * HALF }) {
  const H = new Float32Array(size * size), step = span / size;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) H[j * size + i] = isl.height(x0 + (i + 0.5) * step, z0 + (j + 0.5) * step);
  postMessage({ type: 'map', id, heights: H, size }, [H.buffer]);
}
