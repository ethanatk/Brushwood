// The fish: which there are, where each keeps, how big they grow, when they feed, and where they can be seen rising.
//
// There are no fishing holes placed by hand. Everything goes by the water at the spot (island.sample) and the hour, so
// new water needs nothing here but fish that suit it. The plan is in FISHING.md.
//
// In a river fish hold where the water does the work for them: in pools, along slow bends, behind boulders. None hold in
// white water or a strong current, and a small stream has only small ones. (The speeds are the surface's: they lie near the
// bed, where it runs about half as fast.)
//
// In a cave's pools and lakes lives a char found nowhere else, pale from never seeing the sun (there are such, cut off in the
// caves of Iceland since the ice went), and now and then a Dolly Varden that has found its way in.
//
// The sea's fish keep near the bottom, so the line is let down to it. Rockfish and lingcod want rock, where the coast drops
// off steeply, and so can be had from the shore; halibut want deep water over open ground, out where only a boat goes.
//
//   kg      [least, usual, most]
//   power   how hard it pulls for its weight · leap: how readily it jumps when hooked
//   round   how heavy for its length (Fulton's condition factor: 100 g / cm³)
//   tough   the most it can pull (1 if not said) · flat: a flatfish, which swims lying down
//   hint    where to look for one, for the logbook
//   likes   (water): how common it is there, 0 none .. about 1. water: as holding() has it, or STILL in a cave
const clamp = (x, a = 0, b = 1) => Math.min(Math.max(x, a), b);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** The water at a spot as fish see it, from s = island.sample(x, z): { depth, lake, speed (m/s), white (0..1), width (m, the river's),
 *  sea, rocky (0..1) }. (The pool under a waterfall is part of its river.) */
export function holding(s) {
  const w = s.water;
  if (!(w.depth > 0) && s.h < 0) return { depth: -s.h, lake: false, speed: 0, white: 0, width: 0, sea: true, rocky: s.cliffy };
  const lake = w.depth > 0 && !Number.isNaN(w.lake) && !(w.pool > 0);
  return { depth: w.depth, lake, speed: Math.hypot(w.fx || 0, w.fz || 0), white: w.white || 0, width: lake || Number.isNaN(w.river) && !(w.pool > 0) ? 0 : w.width || 0, sea: false, rocky: 0 };
}
/** The water of a cave, all but its depth. (Not `lake`: what lives in the lakes outside goes by that.) */
export const STILL = { cave: true, lake: false, speed: 0, white: 0, width: 0, sea: false, rocky: 0 };
const calm = (w) => 1 - smooth(0.25, 0.55, w.white);

export const FISH = {
  cutthroat: {
    name: 'Cutthroat trout', a: 'a cutthroat trout', kg: [0.15, 0.5, 2.6], power: 1, leap: 0.45, round: 1.0,
    hint: 'Along the edges of the lakes, and in quiet pools of the streams.',
    likes: (w) => (w.lake ? smooth(0.4, 1.2, w.depth) * (1 - 0.7 * smooth(5, 14, w.depth))      // along the edges
      : w.width > 0 ? smooth(0.25, 0.5, w.depth) * (1 - 0.75 * smooth(1.5, 3, w.depth)) * (1 - smooth(1.1, 2.1, w.speed)) * calm(w) * (1 - 0.6 * smooth(15, 30, w.width)) : 0),
  },
  dolly: {
    name: 'Dolly Varden', a: 'a Dolly Varden', kg: [0.25, 0.85, 4.2], power: 1.12, leap: 0.1, round: 0.95,
    hint: 'In the deeper water of the lakes, and the pools of the bigger rivers.',
    likes: (w) => (w.cave ? 0.16 * smooth(1.4, 2.4, w.depth) : w.lake ? 0.12 * smooth(0.8, 1.5, w.depth) + 0.75 * smooth(2.5, 9, w.depth)   // and further down
      : w.width > 0 ? 0.7 * smooth(0.6, 1.4, w.depth) * (1 - smooth(1.2, 2.1, w.speed)) * calm(w) * smooth(4, 9, w.width) : 0),
  },
  steelhead: {
    // a rainbow trout that has been to sea, back in spring to spawn: only in the larger rivers, in water as deep as a man's chest that moves at a walk
    name: 'Steelhead', a: 'a steelhead', kg: [1.8, 3.6, 9.5], power: 1.1, tough: 1.25, leap: 0.6, round: 1.0,
    hint: 'Only in the biggest rivers. Watch for one leaping.',
    likes: (w) => (w.width > 0 ? 0.26 * smooth(10, 20, w.width) * smooth(0.9, 1.6, w.depth) * smooth(0.12, 0.4, w.speed) * (1 - smooth(1.3, 2.1, w.speed)) * calm(w) : 0),
  },
  rockfish: {
    name: 'Copper rockfish', a: 'a copper rockfish', kg: [0.4, 1.1, 3.2], power: 0.66, leap: 0, round: 1.7,
    hint: 'In the sea, from rocks and cliffs where the bottom drops away.',
    likes: (w) => (w.sea ? 0.75 * smooth(0.3, 0.65, w.rocky) * smooth(3, 7, w.depth) * (1 - 0.75 * smooth(28, 50, w.depth)) : 0),
  },
  lingcod: {
    name: 'Lingcod', a: 'a lingcod', kg: [2, 5.5, 24], power: 0.62, tough: 1.2, leap: 0, round: 1.0,
    hint: 'From the same rocks as the rockfish, but deeper.',
    likes: (w) => (w.sea ? 0.36 * smooth(0.3, 0.65, w.rocky) * smooth(8, 18, w.depth) : 0),
  },
  halibut: {
    name: 'Halibut', a: 'a halibut', kg: [4, 12, 70], power: 0.58, tough: 1.3, leap: 0, round: 1.2, flat: true,
    hint: 'On the bottom of the deep sea. Take a boat out to the darkest water on your map.',
    likes: (w) => (w.sea ? 0.55 * smooth(20, 32, w.depth) * (1 - 0.8 * smooth(0.3, 0.7, w.rocky)) : 0),
  },
  // (new kinds go at the end: which one is on the line is sent as its place in this list)
  char: {
    name: 'Cave char', a: 'a cave char', kg: [0.12, 0.45, 3.0], power: 0.95, leap: 0.03, round: 0.95,
    hint: 'In the black water of caves, far from any daylight. Bring a flashlight.',
    likes: (w) => (w.cave ? 0.62 * smooth(0.45, 1.1, w.depth) : 0),
  },
  herring: {
    // only while they spawn (herringSpawn.js), and then they crowd out everything else
    name: 'Pacific herring', a: 'a herring', kg: [0.05, 0.12, 0.3], power: 0.9, leap: 0, round: 0.9,
    hint: 'By the thousand, but only for a day or two at a time, when some bay turns pale as milk and the gulls go wild.',
    likes: (w) => (w.sea ? 6 * (w.herring || 0) * smooth(0.3, 0.6, w.depth) : 0),
  },
};
export const KINDS = Object.keys(FISH);

/** How long one that weighs that much is, in cm. */
export const lengthOf = (kind, kg) => Math.cbrt((100 * kg * 1000) / FISH[kind].round);
/** "1.8 lb, 16 in" */
export const sizeWords = (kind, kg) => `${(kg * 2.20462).toFixed(1)} lb, ${Math.round(lengthOf(kind, kg) / 2.54)} in`;

/** How well they feed at that hour in that weather: 1 is an ordinary day. sun: [up, down], the hours of sunrise and sunset. */
export function feeding({ hour, sun = [5.72, 18.28], cloud = 0.4, rain = 0, fog = 0, wind = 1 }) {
  const near = (h) => Math.exp(-(((hour - h) / 1.1) ** 2)), day = hour > sun[0] && hour < sun[1];
  const noon = smooth(3.5, 0.5, Math.abs(hour - (sun[0] + sun[1]) / 2));
  return clamp((day ? 1 : 0.65) + 0.9 * Math.max(near(sun[0]), near(sun[1])) - 0.35 * noon * (1 - cloud)      // a bright midday keeps them down
    + 0.35 * smooth(0, 0.3, rain) * (1 - smooth(0.6, 1, rain)) + 0.2 * clamp(fog) - 0.35 * smooth(2.2, 3.4, wind), 0.35, 2.2);
}

/** How well stocked that water is: 0 no fish .. 1 as good as it gets. */
export const stocked = (water) => clamp(KINDS.reduce((sum, k) => sum + FISH[k].likes(water), 0) / 0.6);

/** Which fish takes, in that water, and how much it weighs; null if none live there. rnd(): 0..1. lucky: 0..1, whether fish show
 *  there (in a river it is a steelhead that shows). */
export function pick(water, rnd, lucky = 0) {
  const odds = KINDS.map((k) => FISH[k].likes(water) * (k === 'steelhead' ? 1 + 3 * lucky : 1)), all = odds.reduce((a, b) => a + b, 0);
  if (all < 0.02) return null;
  let r = rnd() * all, i = 0;
  while (i < odds.length - 1 && (r -= odds[i]) > 0) i++;
  const [lo, usual, hi] = FISH[KINDS[i]].kg, room = water.width > 0 && KINDS[i] !== 'steelhead' ? 0.4 + 0.7 * smooth(3, 20, water.width) : 1, bell = Math.sqrt(-2 * Math.log(1 - rnd() * 0.9999)) * Math.cos(6.2832 * rnd());
  return { kind: KINDS[i], kg: clamp(usual * room * Math.exp((KINDS[i] === 'steelhead' ? 0.32 : 0.48) * bell) * (1 + 0.15 * lucky) * (rnd() < 0.05 ? 1.9 : 1), lo, hi) };       // now and then an old one
}

// ---------------------------------------------------------------- rising
// Here and there on a lake fish come up to feed, for a minute or two at a time, and ring the water: cast there and they bite
// sooner. In the larger rivers it is steelhead that show, leaping clear now and then on their way up. Where and when goes by
// the seed and the clock, so everyone in a game sees the same ones.
const CELL = 30;                // m: at most one spot to a square of this
const SLOT = 1.6;               // game hours one lasts
export const RISE = 5;          // m from the middle of it that counts as in it

/** The spots within r m of (x, z) at game hour t (`hour` of the day): [{ x, z, level, key, leaps }]. leaps: steelhead, in a river. */
export function risesNear(island, t, hour, x, z, r, sun = [5.72, 18.28]) {
  const out = [], keen = Math.max(...sun.map((h) => Math.exp(-(((hour - h) / 1.3) ** 2)))), odds = 0.16 + 0.42 * keen;
  for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) {
    const slot = Math.floor(t / SLOT + island.hash(i, j, 911));              // (not all of them at once)
    if (island.hash(i, j + 7919 * (slot % 5003), 912) > odds) continue;
    // a river is narrow, and good water in it narrower: a few more tries for that
    for (let n = 0; n < 7; n++) {
      const px = (i + 0.15 + 0.7 * island.hash(i, j + slot % 5003, 913 + 2 * n)) * CELL, pz = (j + 0.15 + 0.7 * island.hash(i, j + slot % 5003, 914 + 2 * n)) * CELL;
      const s = island.sample(px, pz), w = s.water, here = holding(s), leaps = FISH.steelhead.likes(here) > 0.16;
      if (leaps && island.hash(i, j + slot % 5003, 931) > 0.6) break;       // (or every pool would be full of them)
      if (leaps || (n === 0 && here.lake && w.depth > 0.9)) { if (Math.hypot(px - x, pz - z) <= r) out.push({ x: px, z: pz, level: s.h + w.depth, key: `${i},${j},${slot}`, leaps }); break; }
      if (!(w.near < CELL) || Number.isNaN(w.river)) break;                  // no river about
    }
  }
  return out;
}
