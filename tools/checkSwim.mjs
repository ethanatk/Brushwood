// Checks wading and swimming without the game: on made-up water, and in the island's own lakes and rivers.
//   node tools/checkSwim.mjs
import assert from 'node:assert/strict';
import { createIsland } from '../src/world/island.js';
import { sea } from '../src/game/drive.js';
import { CRAWL, EASY, SINK, Swim, wading, waterAt } from '../src/game/swim.js';

// ------------------------------------------------------------ made-up water: a lake at 10 m over ground h(x, z)
const lake = (h, fx = 0, fz = 0, top = 10) => ({ sample: (x, z) => ({ h: h(x, z), water: { depth: top - h(x, z), fx, fz } }) });
/** Walk or swim along +x for s seconds, as Controls does. each(swim, feet, x) every frame. */
function go(island, x, s, { run = true, along = 1, land = 6, dt = 1 / 60, each = () => {}, swim = new Swim(island), feet } = {}) {
  let v = 0, y = feet ?? swim.footing(x, 0), z = 0;
  for (let t = 0; t < s; t += dt) {
    const want = along ? swim.pace(land, run, along) * Math.sign(along) : 0;
    v += (want - v) * (1 - Math.exp(-dt * (swim.on ? 2.4 : 10)));
    x += (v * swim.surge() + swim.carry.x) * dt; z += swim.carry.z * dt;
    const was = y; y = swim.settle(x, z, dt, Math.abs(v), y);
    each(swim, y, x, was, v);
  }
  return { swim, x, z, y, v };
}

// standing on dry land nothing changes, to the millimeter
const dry = go(lake((x) => 20 + Math.sin(x)), 0, 3, { each: (s, y, x) => assert(!s.on && y === 20 + Math.sin(x)) });
assert(Math.abs(dry.v - 6) < 0.01);

// down a beach into a lake: slower the deeper, afloat once out of one's depth, and never a jump
const beach = lake((x) => 11 - x * 0.12);
let last = null, began = null, most = 0;
const out = go(beach, 0, 25, { each: (s, y, x, was) => { most = Math.max(most, Math.abs(y - was)); if (s.on && began === null) began = s.at.depth; if (last && !last.on && x > 9) assert(s.speed < 6.01); last = s; } });
assert(out.swim.on && began > 1.3 && began < 1.6 && most < 0.06, `began ${began}, most ${most}`);
assert(Math.abs(out.y - (10 - SINK)) < 0.06 && Math.abs(out.v - CRAWL) < 0.05);
assert(Math.abs(6 * wading(SINK) - CRAWL) < 0.15 && wading(0) === 1);            // wading out of one's depth, one is going as fast as one swims
// ashore: up on one's feet, on the ground exactly once dry
const shore = lake((x) => 5 + x * 0.12); most = 0;
const landed = go(shore, 20, 40, { each: (s, y, x, was) => { most = Math.max(most, Math.abs(y - was)); } });
assert(!landed.swim.on && landed.y === 5 + landed.x * 0.12 && most < 0.09, `most ${most}`);

// the strokes' own speeds, on average
const far = lake(() => 0);
const mean = (o) => { const a = go(far, 0, 6, o), b = go(far, a.x, 18, { ...o, swim: a.swim }); return (b.x - a.x) / 18; };
assert(Math.abs(mean({}) - CRAWL) < 0.15 && Math.abs(mean({ run: false }) - EASY) < 0.1 && Math.abs(mean({ along: -1 })) < 0.85);
// at rest one stays put, and up
const rest = go(far, 0, 10, { along: 0, each: (s, y) => assert(Math.abs(y - (10 - SINK)) < 0.03) }); assert(Math.abs(rest.x) < 1e-6);

// no flicker between standing and swimming where the depth is just about one's own
for (const d of [1.25, 1.32, 1.36, 1.41, 1.45]) { let n = 0, was = null; go(lake(() => 10 - d), 0, 8, { each: (s) => { if (was !== null && was !== s.on) n++; was = s.on; } }); assert(n <= 1, `${d}: ${n}`); }

// a current carries a swimmer whole, tugs at a wader, and leaves ankles alone
const drift = (d) => go(lake(() => 10 - d, 0, 1.2), 0, 10, { along: 0 }).z / 10;
assert(drift(4) > 0.95 && drift(1) > 0.1 && drift(1) < 0.45 && drift(0.3) === 0);

// dropped in from 2 m up: a splash, under a little, up again; the eyes are kept clear of it
{
  const s = new Swim(far); let hit = 0, low = 1e9; s.onSplash = (v) => { hit = v; };
  const end = go(far, 0, 5, { along: 0, swim: s, feet: 12, each: (q, y) => { low = Math.min(low, y); } });
  assert(hit > 1.5 && low > 10 - SINK - 0.9 && Math.abs(end.y - (10 - SINK)) < 0.03, `${hit} ${low}`);
  assert(s.brim(0, 0, 1, 0) > 10.2);
}
// waves: up and down with them, eyes above
{
  let t = 0; const deep = { sample: () => ({ h: -20, water: { depth: -1e9 } }) };
  sea.level = () => 0.8 * Math.sin(t * 0.94);
  let worst = 0;
  go(deep, 0, 40, { each: (s, y) => { t += 1 / 60; if (t > 4) worst = Math.max(worst, Math.abs(y - (s.at.level - SINK))); } });
  assert(worst < 0.12, `trails the waves by ${worst}`);
  sea.level = () => 0;
}
// a slow machine swims the same
const at = (dt) => go(beach, 0, 20, { dt }).x; assert(Math.abs(at(1 / 120) - at(1 / 12)) < 1.2);

// ------------------------------------------------------------ the island
const island = createIsland(1701);
island.useWater(island.planWater());
let lakes = 0, waded = 0, seas = 0;
for (let x = -3200; x < 2400; x += 40) for (let z = -3200; z < 3200; z += 40) {
  const w = waterAt(island, x, z);
  if (!(w.depth > 0)) { assert(w.level === -Infinity && new Swim(island).footing(x, z) === w.ground); continue; }
  const s = new Swim(island), y = s.settle(x, z, 1 / 60, 0, s.footing(x, z));
  assert([w.ground, w.level, w.fx, w.fz, y].every(Number.isFinite));
  assert(y >= w.ground - 1e-6 && Math.abs(y - Math.max(w.ground, w.level - SINK)) < 0.05);
  if (s.on && w.ground < 0 && w.level < 0.1) seas++; else if (s.on) lakes++; else waded++;
}
assert(lakes > 200 && seas > 200 && waded > 20);
console.log(`Swimming is right: crawl ${CRAWL} m/s, breaststroke ${EASY} m/s, afloat from ${began.toFixed(2)} m; ${lakes} spots of lake and ${seas} of sea swum, ${waded} waded.`);
