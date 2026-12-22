// The snow on the map: where it lies just now, laid over the bare ground the workers chart (tileWorker.js, `chart`).
// It goes by the same snow line as the ground itself (terrainMaterial.js), so the two agree as it falls and melts.
export const NO_SNOW = -32768;          // a dot's height where snow never lies: water, and faces too steep for it
export const WOODED = 128;              // added to how lit a dot is, if it's under trees
const SNOW = [240, 234, 218];           // its ink
const UNDER_TREES = 0.5;                // how much of it shows among them
const PATCHY = 8;                       // m: the ground's snow line wanders, and lies this much above the weather's on the whole

/** How high (m) the ground must be for snow to lie on it. line, cover: the weather's (weatherModel.js, `ground`). */
export function snowFrom({ line, cover }) {
  if (cover > 0.5) return 2;                                  // down to the beach
  return Math.round(line + (-50 - line) * cover + PATCHY);
}

/** Lay snow on the dots higher than `from`. bare: their colors without it, RGBA; high, lit: as from the worker. Returns their colors. */
export function snowed({ bare, high, lit }, from) {
  const px = new Uint8ClampedArray(bare);
  for (let k = 0; k < high.length; k++) {
    if (high[k] <= from) continue;
    const wooded = lit[k] >= WOODED, light = (lit[k] - (wooded ? WOODED : 0)) / 100, some = wooded ? UNDER_TREES : 1;
    for (let e = 0; e < 3; e++) px[k * 4 + e] += (SNOW[e] * light - px[k * 4 + e]) * some;
  }
  return px;
}
