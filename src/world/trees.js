// Where the island's trees stand. The island is cut into small squares and each may hold one tree,
// worked out from the seed alone: so everyone has the same trees, a tree's square is its name ("i,j"),
// and the host can look up any tree it's asked about (src/game/felling.js).
//
// A few are dead: bare silver snags among the living, the only ones that can be cut down.
import { inMouth } from './caveSites.js';
import { TREELINE } from './island.js';
import { smooth } from './noise.js';

export const TREE_CELL = 8, ROCK_CELL = 22;                // m
export const SPECIES = ['fir_a', 'fir_b', 'alder'];        // the living, by kind
export const DEAD = 3;                                     // the kind of a dead one
const TRUNK = [0.42, 0.27, 0.26];                          // m: how thick the living stand at chest height (blender/trees.py)

export const CUT = 0.72;                                   // m up: where the axe goes in (blender/snags.py)
/** The three dead trees, as modelled in blender/snags.py.
 *  chops to fell one; the logs and sticks it breaks into. */
export const SNAGS = [
  { height: 9.4, radius: 0.205, chops: 6, logs: 4, sticks: 5 },      // tall and bony
  { height: 5.4, radius: 0.235, chops: 5, logs: 3, sticks: 1 },      // snapped off in a storm
  { height: 7.8, radius: 0.2, chops: 5, logs: 3, sticks: 4 },        // crooked, with two leaders
];

/** How thick a tree stands where you'd bump into it, m from its middle. */
export const trunk = (t) => (t.kind === DEAD ? SNAGS[t.look].radius * 1.05 : TRUNK[t.kind]) * t.scale;

/** 1 - the upward part of the ground's normal at (x, z), where its height is h: 0 flat, 1 sheer. */
export function slopeAt(isl, x, z, h) {
  const e = 1.5;
  const dx = isl.height(x + e, z) - h, dz = isl.height(x, z + e) - h;
  return 1 - e / Math.sqrt(dx * dx + dz * dz + e * e);
}

/** The tree square (i, j) grows, or null: { x, y, z, scale, rot, kind, look }. */
export function treeAt(isl, i, j) {
  const { hash } = isl;
  const r = hash(i, j, 201);
  if (r > 0.92) return null;
  const x = (i + 0.1 + 0.8 * hash(i, j, 202)) * TREE_CELL, z = (j + 0.1 + 0.8 * hash(i, j, 203)) * TREE_CELL;
  if (isl.mouths && inMouth(isl.mouths, x, z)) return null;
  const s = isl.sample(x, z);                              // reused by the next call: read it now
  if (s.h < 2.5 || s.h > TREELINE + 40 || s.water.depth > -1 || s.water.near < 2 || s.water.spray > 0.1) return null;   // not in the water nor on its brink
  const { h, forest, m, dry, e } = s;
  const slope = slopeAt(isl, x, z, h);
  if (slope > 0.5) return null;
  const dens = forest * (1 - smooth(0.3, 0.48, slope)) * 0.95 + 0.025 * smooth(8, 60, e) * (1 - smooth(0.2, 0.4, slope));
  if (r > dens) return null;
  const high = smooth(TREELINE - 120, TREELINE + 20, h);    // smaller, stunted toward the tree line
  const rot = hash(i, j, 207) * 6.2832, q = hash(i, j, 206);
  // the dead: more of them in dry woods and up by the tree line, none where one couldn't be worked at
  if (slope < 0.25 && hash(i, j, 208) < 0.028 + 0.02 * dry + 0.05 * high) {
    const l = hash(i, j, 209);
    return { x, y: h - 0.05, z, scale: (0.88 + 0.3 * q) * (1 - 0.2 * high), rot, kind: DEAD, look: l < 0.42 ? 0 : l < 0.68 ? 1 : 2 };
  }
  const kind = h < 170 && m < 0.35 && hash(i, j, 204) < 0.45 * (1.2 - dry) ? 2 : hash(i, j, 205) < 0.55 ? 0 : 1;
  return { x, y: h - 0.15, z, scale: (0.7 + 0.55 * q) * (1 - 0.45 * high), rot, kind, look: 0 };
}

/** The boulder of square (i, j), or null: { x, y, z, scale, rot, look }. Waterfalls bring down more (tileWorker.js). */
export function rockAt(isl, i, j) {
  const { hash } = isl;
  const x = (i + hash(i, j, 211)) * ROCK_CELL, z = (j + hash(i, j, 212)) * ROCK_CELL;
  if (isl.mouths && inMouth(isl.mouths, x, z)) return null;
  const s = isl.sample(x, z), h = s.h, bank = s.water.bank;
  if (h < -1.5 || s.skerry > 0.3) return null;             // (the sea has rolled them off a skerry)
  const slope = slopeAt(isl, x, z, h);
  if (slope > 0.55) return null;                           // nothing would stay on rock that sheer
  const p = 0.3 * bank + 0.07 + 0.55 * smooth(0.25, 0.55, slope) + 0.25 * smooth(-1, 3, h) * (1 - smooth(3, 8, h));
  if (hash(i, j, 213) > p) return null;
  const scale = 0.35 + 1.4 * hash(i, j, 214) ** 2.2;
  return { x, y: h - 0.25 * scale, z, scale, rot: hash(i, j, 215) * 6.2832, look: Math.floor(hash(i, j, 216) * 3) };
}

/** What grows under the trees in the small square (i, j), or null: ferns in clumps on the moist forest floor, shrubs along
 *  forest edges, young firs in the glades. { x, y, z, scale, rot, kind }, kind 0 fern, 1 shrub, 2 sapling. */
export const BRUSH_CELL = 1.25;
export function brushAt(isl, i, j) {
  const { hash, noise } = isl;
  const x = (i + 0.1 + 0.8 * hash(i, j, 241)) * BRUSH_CELL, z = (j + 0.1 + 0.8 * hash(i, j, 242)) * BRUSH_CELL;
  if (isl.mouths && inMouth(isl.mouths, x, z)) return null;
  const s = isl.sample(x, z);
  if (s.h < 4 || s.h > TREELINE + 40 || s.water.depth > -0.3) return null;
  const { h, forest, dry, e } = s;
  const slope = slopeAt(isl, x, z, h);
  if (slope > 0.42) return null;
  const ok = (1 - smooth(0.3, 0.42, slope)) * smooth(4, 7, h) * smooth(20, 60, e);
  const clump = smooth(-0.35, 0.35, noise(x / 9, z / 9, 243));          // ferns grow in drifts
  const edge = smooth(0.05, 0.35, forest) * (1 - smooth(0.55, 0.9, forest));
  const pF = smooth(0.15, 0.55, forest) * (0.6 + 0.4 * (1 - dry)) * (0.3 + 0.7 * clump) * 0.85 * ok;
  const pS = (0.5 * edge + 0.04 + 0.12 * smooth(0.6, 1, forest)) * (0.35 + 0.65 * smooth(-0.4, 0.3, noise(x / 14, z / 14, 244))) * ok;
  const pY = 0.045 * edge * ok;
  const r = hash(i, j, 245);
  let kind;
  if (r < pF) kind = 0; else if (r < pF + pS) kind = 1; else if (r < pF + pS + pY) kind = 2; else return null;
  const q = hash(i, j, 246);
  const scale = kind === 0 ? 0.8 + 0.6 * q : kind === 1 ? 0.55 + 0.6 * q : 0.4 + 0.7 * q;
  return { x, y: h - 0.05, z, scale, rot: hash(i, j, 247) * 6.2832, kind };
}

const NAME = /^-?\d{1,5},-?\d{1,5}$/;
/** The dead tree with this name, or null: { id, …treeAt }. */
export function snagNamed(isl, id) {
  if (typeof id !== 'string' || !NAME.test(id)) return null;
  const [i, j] = id.split(',').map(Number);
  if (`${i},${j}` !== id) return null;                     // "-0,1" and "01,1" are other names for the same tree
  const t = treeAt(isl, i, j);
  return t?.kind === DEAD ? { ...t, id } : null;
}
