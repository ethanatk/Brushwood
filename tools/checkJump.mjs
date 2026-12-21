// Checks jumping and falling without the game: on made-up ground and water, and walking about the island.
//   node tools/checkJump.mjs
import assert from 'node:assert/strict';
import { createIsland } from '../src/world/island.js';
import { G, JUMP, Jump, leapPose } from '../src/game/jump.js';
import { SINK, Swim } from '../src/game/swim.js';

// ------------------------------------------------------------ made-up ground h(x, z), with water up to `top` where it's lower
const land = (h, top = -Infinity) => ({
  sample: (x, z) => ({ h: h(x, z), water: { depth: Math.max(top - h(x, z), 0), fx: 0, fz: 0 } }),
  height: h,
});
/** As Controls does: going `run` m/s along +x for s seconds, Space pressed at the moments in `press`.
 *  each(jump, swim, feet, x, t) every frame. */
function go(island, s, { run = 0, x = 0, press = [], dt = 1 / 60, each = () => {} } = {}) {
  const swim = new Swim(island), jump = new Jump(), h = island.height;
  let feet = swim.footing(x, 0), known = false, v = 0, t = 0;
  const left = [...press];
  for (; t < s; t += dt) {
    if (left.length && t >= left[0]) { left.shift(); jump.ask(); }
    v += (run - v) * (1 - Math.exp(-dt * (jump.on ? 1.8 : 10)));
    const moved = Math.abs(v * dt);
    x += v * dt;
    feet = jump.move(swim, h, x, 0, dt, Math.abs(v), feet, known, moved, h(x, 0));
    known = true;
    each(jump, swim, feet, x, t);
  }
  return { swim, jump, feet, x };
}

// standing still on the flat, a jump: as high and as long as it should be, and down on the ground again exactly
{
  let top = 0, up = null, down = null, hard = 0;
  const r = go(land(() => 5), 2, { press: [0.2], each: (j, s, y, x, t) => { top = Math.max(top, y - 5); if (j.on && up === null) up = t; if (!j.on && up !== null && down === null) down = t; hard = Math.max(hard, j.landed); } });
  const high = (JUMP * JUMP) / (2 * G), long = (2 * JUMP) / G;
  assert(Math.abs(top - high) < 0.02 && Math.abs(down - up - long) < 0.04, `top ${top}, in the air ${down - up}`);
  assert(r.feet === 5 && !r.jump.on && Math.abs(hard - JUMP) < 0.15, `landed at ${r.feet}, ${hard} m/s`);
  console.log(`a standing jump: ${top.toFixed(2)} m high, ${(down - up).toFixed(2)} s in the air`);
}
// running: about as far as one runs in that time; a press just before landing jumps again at once
{
  let from = null, to = null, jumps = 0, was = false;
  go(land(() => 10), 3, { run: 6, press: [1, 1.7], each: (j, s, y, x) => { if (j.on && !was) { jumps++; from ??= x; } if (!j.on && was && to === null) to = x; was = j.on; } });
  assert(to - from > 4 && to - from < 4.8 && jumps === 2, `${to - from} m, ${jumps} jumps`);
  console.log(`a running jump: ${(to - from).toFixed(1)} m long`);
}
// down a 35° slope at a run, and over bumps: never off the ground
for (const h of [(x) => 50 - x * 0.7, (x) => 10 + 0.25 * Math.sin(x * 2)]) go(land(h), 6, { run: 6, each: (j, s, y, x) => assert(!j.on && y === h(x)) });
// off a 5 m ledge: a fall, as long as falling 5 m takes, and a hard landing
{
  const step = (x) => (x < 3 ? 5 : 0);
  let off = null, on = null, hard = 0, low = Infinity;
  go(land(step), 3, { run: 3.6, each: (j, s, y, x, t) => { low = Math.min(low, y - step(x)); if (j.on && off === null) off = t; if (!j.on && off !== null && on === null) on = t; hard = Math.max(hard, j.landed); } });
  assert(off !== null && Math.abs(on - off - Math.sqrt(10 / G)) < 0.05 && hard > 9 && low > -1e-9, `${on - off} s, ${hard} m/s`);
}
// down a cliff face too steep to stand on: sliding, never through it, no faster than one slides
{
  const cliff = (x) => Math.max(40 - x * 2.5, 0);
  let fast = 0;
  go(land(cliff), 6, { run: 3.6, each: (j, s, y, x) => { assert(y >= cliff(x) - 1e-9); fast = Math.max(fast, -j.vy); } });
  assert(fast <= 8 + 1e-9, `slid at ${fast}`);
}
// in water: lower in half a meter of it, not at all in more than a meter
{
  let top = 0;
  go(land(() => 0, 0.5), 2, { press: [0.2], each: (j, s, y) => { top = Math.max(top, y); } });
  assert(top > 0.3 && top < 0.6, `top ${top}`);
  let jumped = false;
  go(land(() => 0, 1.2), 2, { press: [0.2], each: (j) => { jumped ||= j.on; } });
  assert(!jumped);
}
// off a bank into a deep lake: a splash, and then afloat
{
  const bank = (x) => (x < 2 ? 13 : 0);
  let splash = 0;
  const r = go(land(bank, 10), 6, { run: 3.6, each: (j, s) => { s.onSplash = (v) => { splash = Math.max(splash, v); }; } });
  assert(splash > 5 && r.swim.on && Math.abs(r.feet - (10 - SINK)) < 0.1, `splash ${splash}, feet ${r.feet}`);
  console.log(`jumping off a 3 m bank into a lake: a splash at ${splash.toFixed(1)} m/s, then swimming`);
}
// how a figure in the air looks, by how fast it's rising
assert(leapPose(JUMP) === 0 && leapPose(0) === 0.5 && leapPose(-JUMP) === 1 && leapPose(-20) === 1);

// ------------------------------------------------------------ the island: walking and running about it, the feet stay right
const island = createIsland(1701);
let falls = 0, gone = 0, spots = 0;
for (let i = 0; i < 400; i++) {
  const x0 = ((i * 7919) % 6000) - 3000, z = ((i * 104729) % 6000) - 3000, s = island.sample(x0, z);
  if (!(s.h > 2) || s.water.depth > 0) continue;
  spots++;
  let was = false;
  const r = go({ sample: (x) => island.sample(x, z), height: (x) => island.height(x, z) }, 8, {
    x: x0, run: i % 2 ? 6 : 3.6, press: [2, 5],
    each: (j, sw, y, x) => { if (!j.on && !sw.wet) assert(Math.abs(y - island.height(x, z)) < 1e-6); if (j.on) assert(y >= island.height(x, z) - 1e-6); if (j.on && !was && j.vy === 0) falls++; was = j.on; },
  });
  gone += Math.abs(r.x - x0);
}
assert(spots > 150);
console.log(`about the island: ${spots} walks, ${(gone / 1000).toFixed(1)} km; ${falls} falls off something, one every ${falls ? (gone / falls).toFixed(0) : '∞'} m`);
console.log('Jumping is right.');
