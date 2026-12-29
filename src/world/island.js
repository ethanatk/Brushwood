// The island: every height and surface computed from the seed and the spot, nothing stored,
// so any part can be made alone, in any order, on any player's machine, and always comes out
// the same. Same arithmetic rules as noise.js: + - * / sqrt and integer hashing only.
//
// From the shore inward:
//   coast      beaches, shingle and sea cliffs, with sea stacks standing off the cliffs, and low skerries off the open points (skerries.js)
//   lowland    rolling ground that rises from the shore
//   mountains  relief.js (from the RPG): valley floors, flanks, horns, tables and cliff bands;
//              valleys follow the zero lines of a slow noise, as the RPG's paths did

import { createNoise, smooth, lerp } from './noise.js';
import { createRelief } from './relief.js';
import { createSkerries } from './skerries.js';
import { planRivers, riverQuery, GRID } from './rivers.js';

export const ISLAND_R = 3500;      // m: about how far the shore lies from the middle
export const HALF = 6144;          // m: the generated square is ±HALF, open sea beyond
export const TREELINE = 300;       // m: about where trees give out
export const SEA_FLOOR = -90;

export function createIsland(seed = 1701) {
  const { hash, noise, fbm } = createNoise(seed);
  const relief = createRelief({ hash, noise, fbm });

  /** Metres inland from the shore (negative out at sea). */
  function inland(x, z) {
    const wx = x + 850 * noise(x / 2400, z / 2400, 101) + 260 * noise(x / 640, z / 640, 102);
    const wz = z + 850 * noise(x / 2400 + 5.3, z / 2400, 103) + 260 * noise(x / 640 + 2.1, z / 640, 104);
    // bays and headlands: a bent noise, so they curve rather than bulge
    const bx = x + 500 * noise(x / 1100, z / 1100, 106), bz = z + 500 * noise(x / 1100 + 7.7, z / 1100, 107);
    return ISLAND_R + 2100 * fbm(bx / 1800, bz / 1800, 4, 105) + 130 * noise(x / 290, z / 290, 109) - Math.sqrt(wx * wx + wz * wz);
  }

  /** 0 on sand, 1 where the sea meets cliffs. */
  const cliffiness = (x, z) => smooth(-0.08, 0.28, fbm(x / 1300, z / 1300, 2, 131));

  // ---- valleys: the lines where a slow, bent noise crosses zero
  function valleyField(x, z) {
    const wx = x + 170 * noise(x / 700, z / 700, 111), wz = z + 170 * noise(x / 700 + 3.7, z / 700, 112);
    return fbm(wx / 1500, wz / 1500, 3, 113) + 0.3 * noise(wx / 520, wz / 520, 114);
  }
  /** Distance to the nearest valley line (m): close to exact near it, rough far away.
   *  Not simply |f| / slope: that runs off to infinity wherever the field levels out between two valleys, and
   *  raised a needle of rock there. The field is taken to bend back toward zero by BEND per m², as it does on
   *  average, which keeps the distance finite and the tops rounded. */
  const BEND = 3e-6;
  function valleyDist(x, z) {
    const e = 3, f = valleyField(x, z), a = Math.abs(f);
    const gx = (valleyField(x + e, z) - f) / e, gz = (valleyField(x, z + e) - f) / e, g2 = gx * gx + gz * gz;
    return Math.min(2 * a / (Math.sqrt(g2) + Math.sqrt(g2 + 2 * BEND * a) + 1e-9), 900);
  }

  /** How far a place belongs to the mountains: 0 by the shore and in the lowland, 1 among the summits. */
  function mountainness(x, z, e) {
    return Math.min(smooth(150, 1900, e) * smooth(-0.5, 0.25, fbm(x / 2300, z / 2300, 2, 106)), 1);
  }

  function mountains(x, z, m) {
    if (m <= 0.002) return 0;
    let h = relief.floorOf(m) + relief.flanks(x, z, valleyDist(x, z), m, 0);
    return relief.strata(x, z, h, relief.banded(x, z, m));
  }

  /** The coast's own rise (e > 0) or the sea bed (e < 0). */
  function coast(x, z, e, cliffy) {
    let beach, cliff;
    if (e >= 0) {
      // a beach face that climbs out of the water (about 1 in 7), then dry sand rising gently behind it
      beach = 1.4 * e / (e + 10) + e * 0.022;
      const ec = e + 9 * noise(x / 38, z / 38, 133) + 4 * noise(x / 11, z / 11, 134);
      const H = 20 + 34 * (0.5 + 0.5 * noise(x / 480, z / 480, 132));
      cliff = H * smooth(-5, 16, ec) + 0.25 * H * smooth(16, 120, ec) + e * 0.01;
    } else {
      // and below the waterline the same face carries on down into the surf before the bed flattens
      const u = -e;
      beach = -Math.min(1.8 * u / (u + 12) + u * 0.035, 11) - Math.max(u - 260, 0) * 0.11;
      cliff = -Math.min(-e * 0.55, 24) - Math.max(-e - 50, 0) * 0.1;
    }
    return Math.max(lerp(beach, cliff, cliffy), SEA_FLOOR);
  }

  /** Rolling ground over the whole island, with small detail for walking close. */
  function lowland(x, z, e) {
    const rise = smooth(0, 650, e);
    return rise * (16 + 24 * fbm(x / 640, z / 640, 4, 121)) + smooth(-20, 40, e) * (1.4 * fbm(x / 42, z / 42, 3, 122) + 0.35 * noise(x / 6.5, z / 6.5, 123));
  }

  // ---- sea stacks: pillars of rock off the cliffs
  const STACK = 170;
  function stacks(x, z) {
    const ci = Math.floor(x / STACK), cj = Math.floor(z / STACK);
    let best = -1e9;
    for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) {
      if (hash(i, j, 141) > 0.42) continue;
      const cx = (i + 0.2 + 0.6 * hash(i, j, 142)) * STACK, cz = (j + 0.2 + 0.6 * hash(i, j, 143)) * STACK;
      const R = 7 + 15 * hash(i, j, 144);
      const dx = x - cx, dz = z - cz;
      if (dx * dx + dz * dz > 4 * R * R) continue;
      const ec = inland(cx, cz);
      if (ec > -25 || ec < -320 || cliffiness(cx, cz) < 0.45) continue;
      const d = Math.sqrt(dx * dx + dz * dz) + 3.5 * noise(x / 7, z / 7, 146) + 2 * noise(x / 2.5, z / 2.5, 147);
      const H = 12 + 40 * hash(i, j, 145);
      const y = (H + 8) * smooth(R * 1.2, R * 0.8, d) - 8 + 2.5 * noise(x / 6, z / 6, 148) - 1.6 * Math.max(d - R * 1.2, 0);      // (its foot runs down to the sea bed)
      if (y > best) best = y;
    }
    return best;
  }

  // ---- skerries: low bare rocks off the open points
  const skerries = createSkerries({ hash, noise }, { inland, cliffiness, stacks });

  const out = { h: 0, e: 0, m: 0, cliffy: 0, forest: 0, shingle: 0, dry: 0, meadow: 0, turf: 0, skerry: 0, water: null };

  /** The land as it lies before the water shapes it. */
  function bare(x, z) {
    const e = inland(x, z);
    const cliffy = cliffiness(x, z);
    let h = coast(x, z, e, cliffy);
    let m = 0;
    if (e > -30) {
      m = mountainness(x, z, e);
      h += lowland(x, z, e) + mountains(x, z, m);
    }
    if (e < 30 && cliffy > 0.4) h = Math.max(h, stacks(x, z));
    out.skerry = 0;                     // 1 on a skerry's rock
    if (e < -10 && e > -350) {
      const s = skerries.at(x, z);
      if (s > h - 2) { out.skerry = smooth(-1.5, 0.5, s - h); h = 0.5 * (h + s + Math.sqrt((h - s) * (h - s) + 0.6 * smooth(-1, -4, h))); }     // (its foot runs out into the sea bed)
    }
    out.h = h; out.e = e; out.m = m; out.cliffy = cliffy;
    return h;
  }

  // streams, rivers and lakes (rivers.js): planned over the whole island once its plan is given
  let water = null, waterPlan = null;
  const noWater = { h: 0, lake: NaN, river: NaN, near: 1e9, width: 0, depth: -1e9, bank: 0, fx: 0, fz: 0, fall: 0, pool: 0, lip: NaN, past: 0, spray: 0, under: NaN, poolUnder: NaN, white: 0, waves: 0, wavesPerM: 0, swell: 0, bar: 0 };
  /** Plan the water from the bare land (about half a second). */
  const planWater = () => planRivers((x, z) => bare(x, z), -HALF, -HALF, Math.round(2 * HALF / GRID) + 1, { noise, hash });
  /** Use a plan (made here or in a worker: the same seed always gives the same one). */
  function useWater(plan) { water = plan ? riverQuery(plan, { noise, hash }) : null; waterPlan = plan; }

  /** Everything about a spot (reuses one object): height, inland distance, mountainness, surface hints
   *  and the water (`out.water`, and `margin`: see rivers.js). */
  function sample(x, z, margin) {
    let h = bare(x, z);
    const { e, m, cliffy } = out;
    if (water && e > -40) { out.water = water.at(x, z, h, margin); h = out.water.h; }
    else { noWater.h = h; out.water = noWater; }
    out.h = h;
    // surface hints, finished off with the slope by the worker
    out.forest = smooth(-0.12, 0.22, fbm(x / 620, z / 620, 3, 151) + 0.18 * (1 - m)) * (1 - smooth(TREELINE - 70, TREELINE + 30, h)) * smooth(25, 110, e);
    const wet = out.water;
    if (wet.depth > -3) out.forest *= smooth(-0.5, -3, wet.depth);                 // no forest floor under water or at its edge
    // glades: big openings every few hundred metres, small gaps between stands of trees
    if (out.forest > 0) out.forest *= smooth(-0.34, -0.06, fbm(x / 130, z / 130, 2, 171)) * (0.5 + 0.5 * smooth(-0.55, -0.1, noise(x / 34, z / 34, 181)));
    out.shingle = smooth(0.2, 0.45, cliffy);
    out.dry = 0.5 + 0.5 * fbm(x / 280, z / 280, 2, 161);
    // tall-grass meadows: open lowland away from the shore, in broad drifts with shorter turf between
    out.meadow = (1 - smooth(0.12, 0.4, out.forest)) * smooth(5, 10, h) * (1 - smooth(120, 190, h)) * smooth(40, 140, e) *
      (1 - smooth(0.3, 0.55, m)) * smooth(-0.3, 0.12, fbm(x / 170, z / 170, 2, 191)) * (1 - wet.bank);
    // the beach's edge: 0 bare sand, 0.5 where the turf ends, 1 turf all over. It wanders in and out over
    // some metres. The ground's colour (terrainMaterial.js) and the grass standing on it (tileWorker.js)
    // both go by this, so they thin out together.
    out.turf = h < 0.5 ? 0 : h > 6 ? 1 : Math.min(Math.max(0.5 + 0.34 * (h - 3.1 + 1.1 * noise(x / 19, z / 19, 301) + 0.55 * noise(x / 5.5, z / 5.5, 302)), 0), 1);
    if (out.skerry > 0) { out.turf *= 1 - out.skerry; out.shingle += out.skerry; }       // (over 1: bare rock, washed by the sea: terrainMaterial.js)
    return out;
  }

  const height = (x, z) => sample(x, z).h;

  return { seed, sample, height, inland, cliffiness, skerries, hash, noise, fbm, planWater, useWater, get waterPlan() { return waterPlan; } };
}
