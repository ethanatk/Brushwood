// Checks what the rivers are like, without the game: that a seed always gives the same ones; that their water only ever runs
// downhill, has a bed under it and banks above it; that they range from steep brooks to one or two broad, deep rivers (RIVERS.md);
// and that boulders in the rapids leave a way through and have slack water behind them, for fish and tired swimmers.
//   node tools/checkPlan.mjs [seeds, comma separated: 1701]
import assert from 'node:assert/strict';
import { createIsland } from '../src/world/island.js';
import { ROCK } from '../src/world/rapids.js';
import { FALL, SEG } from '../src/world/rivers.js';

const pct = (a, p) => a[Math.min(Math.floor(a.length * p), a.length - 1)];
for (const seed of (process.argv[2] ?? '1701').split(',').map(Number)) {
  const isl = createIsland(seed), plan = isl.planWater(), { segs: S, falls: F, rocks: R } = plan;
  if (seed === 1701) { const again = createIsland(seed).planWater(); for (const k of ['segs', 'falls', 'rocks']) assert.deepEqual(again[k], plan[k], `the same seed gives the same ${k}`); }
  isl.useWater(plan);

  // the levels
  let rises = 0, dry = 0, over = 0, n = 0; const where = [];
  for (let o = 0; o < S.length; o += SEG) {
    if (S[o + 6] > S[o + 2] + 1e-3) rises++;
    if (o + SEG < S.length && S[o + SEG + 10] === S[o + 10] && S[o + SEG + 2] > S[o + 6] + 0.02) rises++;
    if (S[o + 11] >= 0) continue;
    const x = (S[o] + S[o + 4]) / 2, z = (S[o + 1] + S[o + 5]) / 2;
    if (S[o + 6] < 0.05 && isl.height(x, z) < 0) continue;            // out in the sea
    n++;
    const dx = S[o + 4] - S[o], dz = S[o + 5] - S[o + 1], l = Math.hypot(dx, dz) || 1, L = (S[o + 2] + S[o + 6]) / 2;
    if (!(isl.sample(x, z).water.depth > 0)) { dry++; where.push(`dry ${x.toFixed(0)},${z.toFixed(0)}`); }
    for (const side of [-1, 1]) {                               // past the edge the ground comes up to the water somewhere, or there is more water
      let held = false, low = 1e9;
      for (const past of [0.5, 1, 1.5, 2, 2.5]) {
        const e = side * (Math.max(S[o + 3], S[o + 7]) + past), q = isl.sample(x - (dz / l) * e, z + (dx / l) * e);
        low = Math.min(low, q.h); held ||= q.h > L - 0.1 || q.water.depth > 0 || (q.h < 0 && L < 2);      // (at its mouth, the sea)
      }
      if (!held && L > 0.6) { over++; where.push(`over ${x.toFixed(0)},${z.toFixed(0)}:${(L - low).toFixed(1)}m`); }
    }
  }
  assert.equal(rises, 0, `seed ${seed}: water runs uphill at ${rises} places`);
  assert(dry <= n * 0.003, `seed ${seed}: ${dry} of ${n} stretches are dry: ${where.slice(0, 14)}`);
  assert(over <= n * 0.001, `seed ${seed}: at ${over} of ${n} places the water stands above its bank: ${where.filter((w) => w[0] === 'o').slice(0, 14)}`);

  // the kinds, by length
  const kinds = { brooks: [0, 8], 'small rivers': [8, 18], rivers: [18, 30], 'main rivers': [30, 99] }, got = {};
  for (const k in kinds) got[k] = { m: 0, deep: [], fast: [], wide: [] };
  for (let o = 0; o < S.length; o += SEG) {
    if (S[o + 11] >= 0) continue;
    const w = 2 * S[o + 3], l = Math.hypot(S[o + 4] - S[o], S[o + 5] - S[o + 1]), k = Object.keys(kinds).find((q) => w >= kinds[q][0] && w < kinds[q][1]), s = isl.sample(S[o], S[o + 1]).water;
    if (!(s.depth > 0) || !Number.isNaN(s.lake)) continue;                 // (and not where it runs on out into a lake)
    got[k].m += l; got[k].wide.push(w); got[k].deep.push(s.depth); got[k].fast.push(Math.hypot(s.fx, s.fz));
  }
  for (const k in got) { const g = got[k]; for (const q of ['deep', 'fast', 'wide']) g[q].sort((a, b) => a - b); }
  const say = (a, d = 1) => `${pct(a, 0.05).toFixed(d)}-${pct(a, 0.98).toFixed(d)}`;
  console.log(`seed ${seed}: ` + Object.entries(got).filter(([, g]) => g.m > 50).map(([k, g]) => `${(g.m / 1000).toFixed(1)} km of ${k} (${say(g.wide, 0)} m wide, ${say(g.deep)} deep, ${say(g.fast)} m/s)`).join('; ') + `; ${F.length / FALL} falls, ${R.length / ROCK} boulders`);
  assert(got.brooks.m > 2000 && got['small rivers'].m > 1500);
  if (seed === 1701) {
    const m = got['main rivers'];
    // (wider only where it opens out into the sea)
    assert(m.m > 2000 && pct(m.wide, 0.5) > 34 && pct(m.wide, 0.5) < 45 && pct(m.wide, 0.9) < 48, `main rivers of 30-45 m or so: ${say(m.wide)}`);
    assert(pct(m.deep, 0.95) > 3 && pct(m.deep, 0.95) < 5.6 && pct(m.fast, 0.1) < 1 && pct(m.fast, 0.97) > 3.2, `with slow pools 3-5 m deep, and rapids: ${JSON.stringify([pct(m.deep, 0.97), pct(m.deep, 1), pct(m.fast, 0.1), pct(m.fast, 0.97)])}`);
  }

  // boulders: in the water, clear of the way through a big river; slack behind, quicker beside
  let lee = 0, stands = 0, inWay = 0, big = 0;
  for (let k = 0; k < R.length; k += ROCK) {
    const [x, z, r, up] = R.slice(k, k + 4), ux = R[k + 7], uz = R[k + 8], speed = (a, c) => { const w = isl.sample(x + ux * a - uz * c, z + uz * a + ux * c).water; return w.depth > 0 ? Math.hypot(w.fx, w.fz) : NaN; };
    if (up > 0.05) { const back = speed(1.6 * r, 0), side = speed(0, 2.2 * r); if (back === back && side === side && side > 0.6) { stands++; if (back < 0.45 * side) lee++; } }
    let o = -1, d = 1e9;
    for (let q = 0; q < S.length; q += SEG) if (Math.abs(S[q] - x) < 40 && Math.abs(S[q + 1] - z) < 40) { const e = Math.hypot(S[q] - x, S[q + 1] - z); if (e < d) { d = e; o = q; } }
    if (o < 0 || S[o + 3] < 12) continue;
    big++;
    const dx = S[o + 4] - S[o], dz = S[o + 5] - S[o + 1], l = Math.hypot(dx, dz) || 1, off = ((z - S[o + 1]) * dx - (x - S[o]) * dz) / l;
    if (Math.abs(off + 0.3 * S[o + 3] * S[o + 14]) < r + 0.8) inWay++;
  }
  assert(lee > stands * 0.85, `slack water behind only ${lee} of ${stands} boulders`);
  assert(inWay <= big * 0.05, `${inWay} of ${big} boulders of big rivers stand in the way through`);
}
console.log('The rivers are right.');
