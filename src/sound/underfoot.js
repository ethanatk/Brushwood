// What a foot comes down on: the graphics card paints the ground (terrainMaterial.js); this goes by the same slope, height
// and hints, more simply, so that a step sounds like what it looks like. No browser in here: tools/checkSound.mjs tries it.
import { waterAt } from '../game/swim.js';

const E = 0.35;                         // m either side the slope is taken over
const w = {};

/** At (x, z): { on: 'grass' | 'forest' | 'sand' | 'wetSand' | 'shingle' | 'rock' | 'snow' | 'water', depth of water (m), meadow, wet (0..1) }.
 *  weather: as Weather.now. ground(x, z): how high the ground is, if not the island's own. y: about how high the feet are, for
 *  ground.by(y) to say whether that's in a cave (main.js). */
export function underfoot(island, x, z, weather, ground = null, y = null) {
  const cave = y === null ? null : ground?.by?.(y);
  if (cave && cave.water(x, z) !== undefined) { const { depth } = waterAt(island, x, z, w, cave); return { on: depth > 0.05 ? 'water' : 'rock', depth, meadow: 0, wet: 0.6 }; }
  const s = island.sample(x, z), { h, forest, shingle, turf, meadow } = s, bank = s.water.depth > -0.5 ? 1 : 0;     // (one object, used again: read it now)
  const at = (px, pz) => island.height(px, pz);
  const grade = Math.hypot(at(x + E, z) - at(x - E, z), at(x, z + E) - at(x, z - E)) / (2 * E), slope = 1 - 1 / Math.sqrt(1 + grade * grade);
  const depth = waterAt(island, x, z, w, ground).depth;
  const out = { on: 'grass', depth, meadow, wet: Math.max(weather.wet ?? 0, bank) };
  const cover = weather.snowCover ?? 0, line = (weather.snowLine ?? 470) * (1 - cover) - 50 * cover;
  if (depth > 0.05) out.on = 'water';
  else if (h > 1 && ((h > line && slope < 0.55) || (cover > 0.4 && slope < 0.4))) out.on = 'snow';
  else if (slope > 0.34 || h > 470) out.on = 'rock';
  else if (turf < 0.5) out.on = shingle > 0.5 ? 'shingle' : h < 0.9 ? 'wetSand' : 'sand';
  else if (forest > 0.4) out.on = 'forest';
  return out;
}
