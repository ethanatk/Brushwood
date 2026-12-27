// Checks the ledges on the cliffs without the game: that they're where they should be, that one can always climb round them,
// and that one can stand on top of them and not walk off by accident. The real controls (controls.js), on the island's own cliffs.
//   node tools/checkLedges.mjs [seed]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';

registerHooks({ resolve: (spec, ctx, next) => (spec === 'three' ? { url: new URL('./threeStub.mjs', import.meta.url).href, shortCircuit: true } : next(spec, ctx)) });
const on = { addEventListener() {} };
globalThis.addEventListener = () => {}; globalThis.document = on;
const { Vector3, Camera } = await import('three');
const { Controls } = await import('../src/controls.js');
const { Swim } = await import('../src/game/swim.js');
const { Caving } = await import('../src/game/caving.js');
const { STEEP } = await import('../src/game/jump.js');
const { barred, rock } = await import('../src/game/climb.js');
const { createIsland } = await import('../src/world/island.js');
const { Ground } = await import('../src/world/ground.js');
const { FALL } = await import('../src/world/rivers.js');
const { GAP, LEDGE, LOOKS, Ledges, ROOM, ledgesIn } = await import('../src/world/ledges.js');

const kit = JSON.parse(fs.readFileSync(new URL('../assets/models/ledges.json', import.meta.url)));
kit.forEach((k, i) => { for (const q of ['hw', 'out', 'thick']) assert(Math.abs(k[q] - LOOKS[i][q]) < 0.011, `LOOKS[${i}].${q} in ledges.js is ${LOOKS[i][q]}, but the model's is ${k[q]}`); });

const seed = +(process.argv[2] ?? 1701), island = createIsland(seed), water = island.planWater();
delete water.debug; island.useWater(water);
const ground = new Ground(island, FALL), ledges = new Ledges(kit), S = 128, all = [];
const steep = [];
for (let i = -22; i < 22; i++) for (let j = -22; j < 22; j++) if ((i * 5 + j * 11) % 9 === 0) steep.push([i, j]);
for (const [i, j] of steep) {
  const L = [];
  for (const [a, b] of [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]]) {
    const k = `${i + a},${j + b}`;
    if (ledges.squares.has(k)) continue;
    const l = ledgesIn(island, ground, (i + a) * S, (j + b) * S, S);
    ledges.add(k, l);
    if (!a && !b) L.push(...l); else for (let t = 0; t < l.length; t += LEDGE) all.push(l.slice(t, t + LEDGE).concat(0));
  }
  for (let t = 0; t < L.length; t += LEDGE) all.push(L.slice(t, t + LEDGE).concat(1));
}
// room between them, always
let tight = Infinity;
for (let a = 0; a < all.length; a++) for (let b = a + 1; b < all.length; b++) {
  const A = all[a], B = all[b];
  const low = (l) => l[1] - LOOKS[l[5]].thick * l[3];
  if (low(A) - B[1] >= ROOM || low(B) - A[1] >= ROOM || Math.abs(A[0] - B[0]) > 16 || Math.abs(A[2] - B[2]) > 16) continue;
  tight = Math.min(tight, Math.hypot(A[0] - B[0], A[2] - B[2]) - LOOKS[A[5]].hw * A[3] - LOOKS[B[5]].hw * B[3]);
}
assert(tight > GAP - 1, `two ledges ${tight} m apart`);
console.log(`${all.length} ledges looked at; side by side, never less than ${tight.toFixed(1)} m of rock between them`);

function player(x, y, z, yaw) {
  const cave = new Caving(ground), h = (x, z) => cave.height(x, z), c = new Controls(new Camera(), on, h);
  cave.ledges = c.ledges = ledges; c.cave = cave; c.ground = ground;
  c.solids = { update() {}, push: () => false };
  c.swim = new Swim(island, h);
  cave.at(x, y, z);
  c.place(new Vector3(x, y + 1.7, z), new Vector3(x - Math.sin(yaw), y + 1.7, z - Math.cos(yaw)), 'walk');
  return c;
}
const frame = (c, keys, dt = 1 / 60) => { c.keys = new Set(keys); c.update(dt); };

// from under each of many of them, straight up: stopped by it, round it, and on up
let tried = 0, round = 0, stopped = 0, stuck = [], inRock = 0, jumps = 0, near = 0, blind = 0, frames = 0;
const pick = all.filter((l) => l[6]).filter((_, i, a) => i % Math.ceil(a.length / 400) === 0);
for (const [lx, ly, lz, s, rot, look] of pick) {
  const nx = Math.sin(rot), nz = Math.cos(rot);
  // where the face is some meters under it
  let v = 0;
  while (v < 8 && ground.height(lx + nx * v, lz + nz * v) > ly - LOOKS[look].thick * s - 2.6) v += 0.05;
  const x = lx + nx * v, z = lz + nz * v, y = ground.height(x, z), g = rock((a, b) => ground.height(a, b), x, z, 0.3, {});
  if (g.s < 1.8 || island.sample(x, z).water.depth > 0 || barred(ledges, g, x, y, z)) continue;
  tried++;
  const c = player(x, y, z, Math.atan2(-g.x, -g.z));
  c.feet = y; c.hold(g, 1);
  let way = 'KeyD', t = 0, held = 0, best = y, since = 0, was = null, done = false, tries = 0, met = false;
  for (; t < 60 && !done; t += 1 / 60) {
    if (c.stopped > 0) { met = true; held = 0.35; }
    held -= 1 / 60;
    c.yaw = Math.atan2(-c.face.x, -c.face.z);                                       // facing the rock, as one would
    frame(c, held > 0 ? [way] : ['KeyW']);
    frames++;
    const b = c.base, feet = b.y;
    if (c.climbing) {
      if (was !== null && Math.abs(feet - was) > 0.15) jumps++;
      if (barred(ledges, c.face, b.x, b.y, b.z)) inRock++;
      const p = c.camera.position;
      if (ledges.solid(p.x, p.y, p.z)) blind++;
      if ([[0, 0, 0], [0, 0.3, 0], [0, -0.3, 0], [0.3, 0, 0], [-0.3, 0, 0], [0, 0, 0.3], [0, 0, -0.3]].some(([a, b, d]) => ledges.solid(p.x + a, p.y + b, p.z + d))) near++;
      was = feet;
    } else was = null;
    if (feet > best + 0.05) { best = feet; since = t; }
    if (t - since > 14) { if (tries++) break; way = 'KeyA'; since = t; }                  // no good that way: try the other
    done = feet > ly + 1.5 || (!c.climbing && !c.jump.on && !c.resting && t > 0.5 && rock((a, b) => ground.height(a, b), b.x, b.z, 0.5, {}).s < 1.5);
  }
  if (met) stopped++;
  if (done) round++; else stuck.push([lx.toFixed(1), ly.toFixed(1), lz.toFixed(1), look, `best ${(best - ly).toFixed(1)}`, c.climbing]);
}
console.log({ tried, stopped, round, frames, inRock, jumps, near, blind }, stuck.slice(0, 8));

// on top of them: put down there, one stays, whichever way one runs; Space takes one off
let stood = 0, tops = 0, fell = [], offs = 0;
for (const [lx, ly, lz, s, rot, look] of pick) {
  const nx = Math.sin(rot), nz = Math.cos(rot), x = lx + nx * 0.5 * s, z = lz + nz * 0.5 * s, y = ledges.top(x, z, ly + 0.3);
  if (y === -Infinity || ground.height(x, z) > y) continue;
  tops++;
  let ok = true;
  for (let k = 0; k < 8; k++) {
    const c = player(x, y, z, (k / 8) * 6.2832);
    frame(c, []);
    if (Math.abs(c.base.y - y) > 0.3 || c.jump.on) { ok = false; fell.push(['put', k, c.base.y - y]); break; }
    for (let t = 0; t < 3 && ok; t += 1 / 60) { frame(c, ['KeyW']); if (c.base.y < y - 1 && (c.jump.on || rock((a, b) => ground.height(a, b), c.base.x, c.base.z, 0.3, {}).s >= STEEP)) { ok = false; fell.push([lx.toFixed(1), ly.toFixed(1), lz.toFixed(1), look, k, `at ${t.toFixed(2)}`, (c.base.y - y).toFixed(2)]); } if (c.climbing || c.base.y < y - 1) break; }      // (it's no fall to walk off the end on to a hillside)
  }
  if (ok) stood++;
  const c = player(x, y, z, Math.atan2(-nx, -nz));
  frame(c, []); c.jump.ask();
  for (let t = 0; t < 1.2; t += 1 / 60) frame(c, ['KeyW']);
  if (c.base.y < y - 1) offs++;
}
// from the top of one, on to the rock behind it, and then thinking better of it: never put down on the bare rock below in one go
let backed = 0, dropped = [];
for (const [lx, ly, lz, s, rot] of pick) {
  const nx = Math.sin(rot), nz = Math.cos(rot), x = lx + nx * 0.5 * s, z = lz + nz * 0.5 * s, y = ledges.top(x, z, ly + 0.3);
  if (y === -Infinity || ground.height(x, z) > y) continue;
  for (const up of [0, 0.4]) for (const keys of [['KeyS'], ['KeyD'], ['KeyA', 'KeyS'], ['KeyW', 'KeyD']]) {
    const c = player(x, y, z, Math.atan2(nx, nz));
    let t = 0;
    for (; t < 3 && !c.climbing; t += 1 / 60) frame(c, ['KeyW']);
    if (!c.climbing) continue;
    for (t = 0; t < up; t += 1 / 60) frame(c, ['KeyW']);
    backed++;
    for (t = 0; t < 2.5; t += 1 / 60) {
      const was = c.base.y, air = c.jump.on;
      frame(c, keys);
      if (!air && !c.jump.on && was - c.base.y > 0.8) { dropped.push([lx.toFixed(1), ly.toFixed(1), lz.toFixed(1), keys.join('+'), (c.base.y - was).toFixed(1)]); break; }
    }
  }
}
console.log({ backed, dropped: dropped.length }, dropped.slice(0, 6));
console.log({ tops, stood, offs }, fell.slice(0, 8));
assert(tried > 60 && stopped > tried * 0.9 && round >= tried - 1, `${round} of ${tried} climbed round, ${stopped} of them stopped by a ledge first`);
assert(!blind, `the eyes in the rock of a ledge in ${blind} of ${frames} frames`);
assert(near < frames * 0.01, `the eyes by the rock of a ledge in ${near} of ${frames} frames`);
assert(tops > 60 && stood >= tops - 1 && offs === tops, `${stood} of ${tops} ledges stood on, ${offs} jumped off`);
assert(backed > 200 && !dropped.length, `${dropped.length} drops in ${backed} goes at backing off the rock behind a ledge`);
console.log('ledges: all good');
