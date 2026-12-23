// The fish: which there are, where each keeps, how big they grow, when they feed, and where they can be seen rising.
//
// There are no fishing holes placed by hand. Everything goes by the water at the spot (island.sample) and the hour, so
// new water needs nothing here but fish that suit it. The plan for rivers and the sea is in FISHING.md.
//
//   kg      [least, usual, most]
//   power   how hard it pulls for its weight · leap: how readily it jumps when hooked
//   round   how heavy for its length (Fulton's condition factor: 100 g / cm³)
//   likes   (water): how common it is there, 0 none .. about 1
const clamp = (x, a = 0, b = 1) => Math.min(Math.max(x, a), b);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

export const FISH = {
  cutthroat: {
    name: 'Cutthroat trout', a: 'a cutthroat trout', kg: [0.15, 0.5, 2.6], power: 1, leap: 0.45, round: 1.0,
    likes: (w) => (w.lake ? smooth(0.4, 1.2, w.depth) * (1 - 0.7 * smooth(5, 14, w.depth)) : 0),      // along the edges
  },
  dolly: {
    name: 'Dolly Varden', a: 'a Dolly Varden', kg: [0.25, 0.85, 4.2], power: 1.12, leap: 0.1, round: 0.95,
    likes: (w) => (w.lake ? 0.12 * smooth(0.8, 1.5, w.depth) + 0.75 * smooth(2.5, 9, w.depth) : 0),   // and further down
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

/** Which fish takes, in that water, and how much it weighs; null if none live there. rnd(): 0..1. */
export function pick(water, rnd, lucky = 0) {
  const odds = KINDS.map((k) => FISH[k].likes(water)), all = odds.reduce((a, b) => a + b, 0);
  if (all < 0.02) return null;
  let r = rnd() * all, i = 0;
  while (i < odds.length - 1 && (r -= odds[i]) > 0) i++;
  const [lo, usual, hi] = FISH[KINDS[i]].kg, bell = Math.sqrt(-2 * Math.log(1 - rnd() * 0.9999)) * Math.cos(6.2832 * rnd());
  return { kind: KINDS[i], kg: clamp(usual * Math.exp(0.48 * bell) * (1 + 0.15 * lucky) * (rnd() < 0.05 ? 1.9 : 1), lo, hi) };       // now and then an old one
}

// ---------------------------------------------------------------- rising
// Here and there on a lake fish come up to feed, for a minute or two at a time, and ring the water: cast there and they bite
// sooner. Where and when goes by the seed and the clock, so everyone in a game sees the same ones.
const CELL = 30;                // m: at most one spot to a square of this
const SLOT = 1.6;               // game hours one lasts
export const RISE = 5;          // m from the middle of it that counts as in it

/** The spots within r m of (x, z) at game hour t (`hour` of the day): [{ x, z, level, key }]. */
export function risesNear(island, t, hour, x, z, r, sun = [5.72, 18.28]) {
  const out = [], keen = Math.max(...sun.map((h) => Math.exp(-(((hour - h) / 1.3) ** 2)))), odds = 0.16 + 0.42 * keen;
  for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) {
    const slot = Math.floor(t / SLOT + island.hash(i, j, 911));              // (not all of them at once)
    if (island.hash(i, j + 7919 * (slot % 5003), 912) > odds) continue;
    const px = (i + 0.15 + 0.7 * island.hash(i, j + slot % 5003, 913)) * CELL, pz = (j + 0.15 + 0.7 * island.hash(i, j + slot % 5003, 914)) * CELL;
    if (Math.hypot(px - x, pz - z) > r) continue;
    const s = island.sample(px, pz), w = s.water;
    if (w.depth > 0.9 && !Number.isNaN(w.lake)) out.push({ x: px, z: pz, level: s.h + w.depth, key: `${i},${j},${slot}` });
  }
  return out;
}
