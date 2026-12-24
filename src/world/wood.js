// Loose wood lying about the island: sticks under the trees, now and then a log, and driftwood along
// the top of the beach. The island is cut into small squares and each may hold one piece, worked out
// from the seed alone. So every player sees the same wood, a piece's square is its name ("i,j"), and
// the host can look up any piece it's asked about (src/game/loose.js).
import { inMouth } from './caveSites.js';
import { TREELINE } from './island.js';
import { smooth } from './noise.js';

export const WOOD_CELL = 4;                                // m
export const WOOD = ['stick', 'log', 'driftwood'];         // item ids (src/game/items.js), by kind
const HALF_LENGTH = [0.45, 0.62, 0.5];                     // m, roughly, for resting on sloping ground

/** How something long lies at (x, z), pointing along rot: its height, and its tilt end to end. */
export function lie(isl, x, z, rot, half = 0.5) {
  const ux = Math.cos(rot) * half, uz = -Math.sin(rot) * half;
  const a = isl.height(x + ux, z + uz), b = isl.height(x - ux, z - uz);
  return { y: (a + b) / 2, pitch: Math.atan2(a - b, 2 * half) };
}

/** The piece of wood square (i, j) grows, or null: { x, y, z, scale, rot, pitch, kind, look }. */
export function woodAt(isl, i, j) {
  const r = isl.hash(i, j, 401);
  if (r > 0.5) return null;                                // nothing is ever likelier than this
  const x = (i + 0.1 + 0.8 * isl.hash(i, j, 402)) * WOOD_CELL, z = (j + 0.1 + 0.8 * isl.hash(i, j, 403)) * WOOD_CELL;
  if (isl.mouths && inMouth(isl.mouths, x, z)) return null;
  const s = isl.sample(x, z);                              // reused by the next call: read it now
  const { h, e, forest, turf } = s;
  if (h < 0.9 || h > TREELINE || s.water.depth > -0.35) return null;
  const strand = smooth(0.9, 1.5, h) * (1 - smooth(3, 4.4, h)) * (1 - smooth(0.35, 0.8, turf)) * (1 - smooth(60, 120, e));
  const woods = smooth(0.12, 0.55, forest);
  const pLog = 0.005 * woods;
  const pStick = 0.3 * woods + 0.025 * smooth(0.5, 1, turf) * smooth(10, 50, e);
  const pDrift = strand * (0.03 + 0.34 * smooth(0.05, 0.5, isl.noise(x / 27, z / 27, 404)));   // washed up in drifts
  const kind = r < pLog ? 1 : r < pLog + pStick ? 0 : r < pLog + pStick + pDrift ? 2 : -1;
  if (kind < 0) return null;
  const rot = isl.hash(i, j, 405) * 6.2832;
  const along = lie(isl, x, z, rot, HALF_LENGTH[kind]), across = lie(isl, x, z, rot + Math.PI / 2, HALF_LENGTH[kind]);
  if (Math.abs(along.pitch) > 0.6 || Math.abs(across.pitch) > 0.6) return null;                // it would have rolled away
  return { x, y: along.y, z, scale: 0.85 + 0.35 * isl.hash(i, j, 406), rot, pitch: along.pitch, kind, look: isl.hash(i, j, 407) < 0.5 ? 0 : 1 };
}
