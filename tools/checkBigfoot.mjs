// Checks Bigfoot's behavior without the game, on the real island: that he comes unseen, watches, slips away, loses his
// temper only when he's given cause, never hits anyone, and is as rare as he should be.
//   node tools/checkBigfoot.mjs            (add a part's name to run only that: place, roam, moods, rocks, rarity, friends; and a number for other luck)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createIsland } from '../src/world/island.js';
import { TREE_CELL, treeAt, trunk } from '../src/world/trees.js';
import { Bigfoot, CROSS, FURIOUS, GIRTH, KNOCK, THROW, floor } from '../src/game/bigfoot.js';
import { Solids } from '../src/game/solids.js';

const only = process.argv[2], part = (name, fn) => { if (!only || only === name) { const t = performance.now(); fn(); console.log(`  (${name}: ${((performance.now() - t) / 1000).toFixed(1)} s)`); } };
const isl = createIsland(1701);
isl.useWater(isl.planWater());
let seed = Number(process.argv[3] ?? 7);
const rand = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
/** Solids as in the game, but knowing only the trees. */
const trunks = () => { const s = Object.create(Solids.prototype); return Object.assign(s, { near: [], at: { x: 1e9, z: 0 }, age: 0, gather(x, z) {
  this.at = { x, z }; this.near = [];
  const i0 = Math.floor(x / TREE_CELL), j0 = Math.floor(z / TREE_CELL);
  for (let i = i0 - 2; i <= i0 + 2; i++) for (let j = j0 - 2; j <= j0 + 2; j++) { const t = treeAt(isl, i, j); if (t) this.near.push({ x: t.x, z: t.z, r: trunk(t) }); }
} }); };
const person = (x, z, yaw = 0, mode = 'walk', id = 'host') => ({ id, x, z, yaw, mode, y: isl.height(x, z) + 1.7 });
/** What one try at finding him somewhere to hide, or a way to walk by, takes in the game on average, ms. He gets so many ms of trying a
 *  frame; here they're counted out by these and not by the real clock, or he'd find less, and the checks fail, whenever the computer is busy. */
const TRY = { spot: 0.009, seekRoute: 0.058 };
function game(all, more = {}) {
  let ms = 0;
  const told = [], b = new Bigfoot({ island: isl, people: () => all, rand, clock: () => (ms += 1e-6), net: { event: (m) => { told.push(m); b.apply(m); } }, ...more });
  for (const [k, cost] of Object.entries(TRY)) { const f = b[k]; b[k] = (...a) => { ms += cost; return f.apply(b, a); }; }
  b.solids = trunks(); b.search = 0.05;            // ms: here, only a few tries a step
  return { b, told };
}
const smooth = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
/** How much of your pace you keep going up a slope (rise over run), as in src/controls.js: nobody runs flat out up a mountain after him. */
const uphill = (up) => (up > 0.6 ? (1 - 0.7 * smooth(0.6, 1.2, up)) * Math.min(1, 1.2 / up) : 1);
const go = (p, v, dt) => { const fx = Math.sin(p.yaw) / 2, fz = Math.cos(p.yaw) / 2; v *= uphill(isl.height(p.x - fx, p.z - fz) - isl.height(p.x + fx, p.z + fz)); p.x -= Math.sin(p.yaw) * v * dt; p.z -= Math.cos(p.yaw) * v * dt; p.y = isl.height(p.x, p.z) + 1.7; };
const D = 1 / 30;
const sees = (b, p, off) => { const a = b.at, d = Math.hypot(a.x - p.x, a.z - p.z); return b.off(p, a.x, a.z) < off && b.open(p, a.x, a.y, a.z, b.plan?.tree) && d < 260; };

// places to stand: open ground with woods near, and in the woods
const spots = [];
while (spots.length < 60) {
  const x = (rand() - 0.5) * 5200, z = (rand() - 0.5) * 5200, s = isl.sample(x, z), h = s.h, f = s.forest;
  if (h < 3 || s.water.depth > -1) continue;
  let woods = 0;
  for (let a = 0; a < 6.28; a += 0.52) if (isl.sample(x + Math.cos(a) * 50, z + Math.sin(a) * 50).forest > 0.4) woods++;
  if (woods >= 3) spots.push({ x, z, forest: f });
}

// the moves as made in Blender: the blow and the throw land when the game thinks they do
const made = JSON.parse(readFileSync(new URL('../assets/models/bigfoot.json', import.meta.url)));
assert(Math.abs(made.moment.knock - KNOCK.at) < 0.01 && Math.abs(made.moment.throw - THROW.at) < 0.01 && Math.abs(made.clips.knock.seconds - KNOCK.long) < 0.01 && Math.abs(made.clips.throw.seconds - THROW.long) < 0.01);

part('place', () => {
  let found = 0, dist = []; const took = [];
  for (const kind of ['watch', 'knock', 'rocks']) for (const s of spots) {
    const p = person(s.x, s.z, rand() * 6.28), { b } = game([p]);
    b.search = 1.2; b.begin(kind);        // as in the game
    for (let i = 0; i < 6 / D && !b.at; i++) { const t = performance.now(); b.step(D); took.push(performance.now() - t); }
    if (!b.at) continue;
    found++;
    const d = Math.hypot(b.at.x - p.x, b.at.z - p.z); dist.push(d);
    assert(!sees(b, p, 1.05), 'came into view');
    assert(b.open(p, b.at.x, b.at.y, b.at.z, b.plan.tree), 'where he could never be seen');
    assert(d > 28 && d < 85 && Math.abs(b.at.y - floor(isl, b.at.x, b.at.z)) < 1e-6, `${d}`);
  }
  dist.sort((a, b) => a - b); took.sort((a, b) => a - b);
  console.log(`a hiding place within 6 s at ${found} of ${spots.length * 3} spots by the woods, ${dist[0].toFixed(0)} to ${dist.at(-1).toFixed(0)} m off (mostly ${dist[dist.length >> 1].toFixed(0)}); searching takes ${took[took.length >> 1].toFixed(1)} ms a frame, ${took[Math.floor(took.length * 0.99)].toFixed(1)} at the 99th percentile`);
  assert(found > spots.length * 1.2);
});

part('roam', () => {
  let found = 0, near = 1e9, off = 0, quick = 0, open = 0, steps = 0, left = 0, sight = [], took = [], met = 0, fled = 0;
  for (const s of spots) {
    const p = person(s.x, s.z, rand() * 6.28), { b, told } = game([p]);
    b.search = 1.2; b.begin('roam', { anger: 0, wait: 1 });
    for (let t = 0; t < 12 && !b.at; t += D) { const u = performance.now(); b.step(D); took.push(performance.now() - u); }
    if (!b.at) continue;
    found++;
    assert(!sees(b, p, 1.05), 'came into view');
    let t = 0, seen = 0;
    for (; t < 200 && b.plan; t += D) {
      if (b.plan.phase === 'roam') {
        const d = Math.hypot(b.at.x - p.x, b.at.z - p.z); near = Math.min(near, d); off = Math.max(off, d); quick = Math.max(quick, b.speed); steps++;
        const g = isl.sample(b.at.x, b.at.z); if (g.forest < 0.2) open++;
        assert(b.at.y >= g.h - 1e-6);
        p.yaw = Math.atan2(p.x - b.at.x, p.z - b.at.z);
      }
      b.step(D); seen = b.plan?.seen ?? seen;
    }
    sight.push(seen); if (!b.plan) left++;
    assert(told.every((m) => m.t === 'stir'));
  }
  sight.sort((a, b) => a - b); took.sort((a, b) => a - b);
  console.log(`walks by at ${found} of ${spots.length} spots, ${near.toFixed(0)} to ${off.toFixed(0)} m off, at ${quick.toFixed(1)} m/s at most, ${Math.round((100 * open) / steps)}% of it over open ground; in sight for ${sight[sight.length >> 1].toFixed(0)} s (${sight[0]} to ${sight.at(-1)}); gone after in ${left}; looking took ${took[Math.floor(took.length * 0.99)].toFixed(1)} ms a frame at the 99th percentile`);
  assert(found >= 6 && near > 60 && quick < 2.2 && left === found && sight[sight.length >> 1] > 5);
  // go toward him and he's off, unless he was out of sight before you got near
  for (const s of spots) {
    const p = person(s.x, s.z), { b } = game([p]);
    b.search = 0.5; b.begin('roam', { anger: 0, wait: 1 });
    for (let t = 0; t < 8 && !b.at; t += D) b.step(D);
    if (b.at) met++;
    for (let t = 0; t < 60 && b.at && !b.plan.scared; t += D) { p.yaw = Math.atan2(p.x - b.at.x, p.z - b.at.z); go(p, 6, D); b.step(D); if (b.plan?.scared) fled++; }
  }
  console.log(`gone toward: ${fled} of ${met} times he fled`);
  assert(met > 4 && fled / met > 0.8, `fled ${fled} of ${met}`);
});

part('moods', () => {
  let left = 0, watched = 0, stroll = 0, chased = 0, caught = 0, deep = 0, longest = 0;
  for (const s of spots) {
    // looked at, he goes: quietly, and out of sight before he's gone
    const p = person(s.x, s.z), { b, told } = game([p]);
    b.search = 0.3; b.begin('watch'); b.plan.stay = 60;
    let last = null, was = false, t = 0;
    for (; t < 200 && b.plan && (was || t < 8); t += D) {
      if (b.at && t % 1 < D) { for (const o of b.solids.near) if (b.plan.phase === 'go' && !o.reach) deep = Math.max(deep, o.r + GIRTH - Math.hypot(o.x - b.at.x, o.z - b.at.z)); }
      if (b.at) { was = true; last = { ...b.at }; if (t > 4) p.yaw = Math.atan2(p.x - b.at.x, p.z - b.at.z); if (b.plan.phase === 'go') stroll = Math.max(stroll, b.speed); }
      b.step(D);
    }
    if (!was) continue;
    watched++;
    assert.equal(told.filter((m) => m.t !== 'stir').length, 0, 'calm, yet he knocked or threw');
    if (!b.plan) { left++; longest = Math.max(longest, t); }
  }
  console.log(`looked at: ${left} of ${watched} times he slipped away, in ${longest.toFixed(0)} s at most, never faster than ${stroll.toFixed(1)} m/s; ${Math.max(deep, 0).toFixed(2)} m into a trunk`);
  assert(watched > 7 && left / watched > 0.9 && stroll < 2.2 && deep < 0.1);

  // run after, he runs, and it makes him angry
  let angry = 0, threw = 0;
  for (const s of spots) {
    const p = person(s.x, s.z), { b, told } = game([p]);
    b.search = 0.3; b.begin('watch');
    let was = false;
    for (let t = 0; t < 90 && b.plan && (was || t < 10); t += D) { if (b.at) { was = true; p.yaw = Math.atan2(p.x - b.at.x, p.z - b.at.z); go(p, 6, D); if (Math.hypot(p.x - b.at.x, p.z - b.at.z) < 3) caught++; } b.step(D); }
    if (!was) continue;
    chased++; if (b.anger > 0.25) angry++; if (told.some((m) => m.t === 'rock')) threw++;
  }
  console.log(`run after: ${angry} of ${chased} times it angered him, ${threw} times enough to throw something`);
  assert(caught === 0, 'caught'); assert(angry > chased / 3);

  // his temper: felling, and camping in the woods; and how it cools
  const wood = spots.find((s) => s.forest > 0.6), open = spots.find((s) => s.forest < 0.05), p = person(wood.x, wood.z);
  let camps = [{ x: wood.x + 5, z: wood.z, fire: true }];
  const { b } = game([p], { camps: () => camps });
  const live = (min) => { for (let t = 0; t < min * 60; t += 0.5) { p.yaw = t / 50; b.wait = 1e6; b.stepped = b.clock(); b.update(0.5, 6, true); } };
  live(30); const half = b.anger; live(600); const full = b.anger;
  assert(half > 0.2 && half < CROSS && full > CROSS && full < FURIOUS, `${half} ${full}`);
  camps = [{ x: open.x, z: open.z, fire: true }]; b.anger = 0; p.x = open.x; p.z = open.z; live(60); assert.equal(b.anger, 0);
  const trees = [1, 2, 3, 4, 5, 6].map(() => { b.felled(wood); return b.anger; });
  assert(trees[1] < CROSS && trees[2] > CROSS && trees[3] < FURIOUS && trees[4] >= FURIOUS); b.anger = 0; b.felled(open); assert.equal(b.anger, 0);
  b.anger = 0.8; camps = []; live(40); assert(Math.abs(b.anger - 0.4) < 0.01);
  console.log(`camped by a fire in the woods: ${half.toFixed(2)} cross after 30 min, ${full.toFixed(2)} at most; 3 trees felled make him knock, 5 throw; it halves in 40 min`);
});

part('rocks', () => {
  let rocks = 0, knocks = 0, runs = 0, nearest = 1e9, furthest = 0, high = 0;
  for (const s of spots) {
    const way = rand() * 6.28, p = person(s.x, s.z, way), o = person(s.x + 9, s.z + 4, 0, 'walk', 'p1'), { b, told } = game([p, o], { clear: () => [{ x: s.x + 3, z: s.z }] });
    b.anger = 0.95; b.begin('rocks');
    const flying = []; let was = false;
    for (let t = 0; t < 150 && b.plan; t += D) {
      was ||= !!b.at;
      const v = Math.floor(t / 9) % 3 === 1 ? 3.6 : Math.floor(t / 9) % 3 === 2 ? 6 : 0;        // stands, walks and runs by turns, back and forth
      p.yaw = way + (Math.floor(t / 27) % 2) * Math.PI; go(p, v, D);
      const n = told.length; b.step(D);
      for (const m of told.slice(n)) if (m.t === 'rock') flying.push({ m, t });
      for (const f of [...flying]) {
        const k = (t - f.t) / f.m.s, u = t - f.t;
        if (k > 1.02) { flying.splice(flying.indexOf(f), 1); furthest = Math.max(furthest, Math.min(...[p, o].map((q) => Math.hypot(q.x - f.m.b[0], q.z - f.m.b[2])))); continue; }
        const x = f.m.a[0] + (f.m.b[0] - f.m.a[0]) * k, z = f.m.a[2] + (f.m.b[2] - f.m.a[2]) * k, y = f.m.a[1] + (f.m.b[1] - f.m.a[1]) * k + 4.9 * u * (f.m.s - u);
        for (const q of [p, o]) nearest = Math.min(nearest, Math.hypot(q.x - x, q.z - z, Math.min(Math.max(y, q.y - 1.7), q.y + 0.2) - y));
      }
    }
    if (was) runs++;
    rocks += told.filter((m) => m.t === 'rock').length; knocks += told.filter((m) => m.t === 'knock').length;
    for (const m of told) if (m.t === 'rock') { assert(Math.hypot(m.b[0] - s.x - 3, m.b[2] - s.z) > 2.3); high = Math.max(high, m.s); }
  }
  console.log(`furious: ${runs} times, ${knocks} knocks and ${rocks} rocks; the nearest passed ${nearest.toFixed(1)} m from anyone, and all came down within ${furthest.toFixed(1)} m of someone; ${high.toFixed(1)} s in the air at most`);
  assert(runs > 25 && rocks > runs / 2 && knocks > runs * 2 && nearest > 0.6);      // under half a metre would be a hit
});

part('rarity', () => {
  // hundreds of hours of play: by the woods some of the time, out of them the rest, looking about; now and then felling
  let hours = 0, met = 0, tries = 0, gaps = [], last = 0, kinds = { watch: 0, roam: 0, knock: 0, rocks: 0 };
  const p = person(spots[0].x, spots[0].z), { b } = game([p]), away = person(0, 0); let k = 0;
  const begin = b.begin.bind(b), end = b.end.bind(b);
  b.begin = (kind, f) => { tries++; begin(kind, f); };
  b.end = () => { if (b.plan.seen > 0.7) { met++; kinds[b.plan.kind]++; gaps.push(hours - last); last = hours; } end(); };
  while (hours < 250) {
    const dt = b.plan ? 1 / 15 : 1;
    if (!b.at && rand() < dt / 240) { const s = spots[k++ % spots.length]; Object.assign(p, person(s.x, s.z)); }      // somewhere else every few minutes
    if (!b.plan && rand() < 1 / 1500) b.felled(spots.find((s) => s.forest > 0.6));                                        // a tree every 25 min or so
    if (rand() < dt / 4) p.yaw = rand() * 6.28;
    b.stepped = -1e9; b.update(dt, 6, true); hours += dt / 3600;
  }
  gaps.sort((x, y) => x - y);
  const mean = hours / met;
  console.log(`${hours.toFixed(0)} hours of play: noticed once in ${mean.toFixed(1)} h (a tenth of them within ${gaps[Math.floor(gaps.length / 10)].toFixed(1)} h, a tenth after more than ${gaps[Math.floor(gaps.length * 0.9)].toFixed(1)} h); ${tries} visits, ${met} noticed: ${kinds.watch} watching, ${kinds.roam} walking by, ${kinds.knock} knocking, ${kinds.rocks} throwing`);
  assert(met > 40 && mean > 1.6 && mean < 2.5, `once in ${mean} h`);
  assert(kinds.roam < kinds.watch / 4 && kinds.rocks < kinds.knock && kinds.knock < kinds.watch);
});

part('friends', () => {
  const b = new Bigfoot({ island: isl, people: () => [], net: { event() {} } });
  // told where he is, in order; he goes when the host says there's no one there; put elsewhere, he doesn't fly there
  b.hear(1, [0, 10, 0, 0, 1]); b.hear(2, [4, 10, 0, 1, 2]); b.hear(1.5, [99, 0, 0, 0, 0]);
  assert(b.where(true, 1.5).x === 2 && b.where(true, 3).act === 2);
  b.hear(3, [80, 10, 0, 1, 1]); assert.equal(b.where(true, 2.9).x, 80);
  b.hear(4, null); assert.equal(b.where(true, 4), null); assert.equal(b.tell(), null);
  // kept with the island; nonsense isn't; trying him out leaves no mark
  b.anger = 0.5; b.wait = 1234; const s = JSON.parse(JSON.stringify(b.save()));
  const c = new Bigfoot({ island: isl, people: () => [person(spots[0].x, spots[0].z)], net: { event() {} } }); c.load(s); assert(c.anger === 0.5 && c.wait === 1234);
  c.load(null); c.load({ anger: 'x', wait: null }); c.load({ anger: NaN, wait: 3 }); assert(c.anger === 0.5 && c.wait === 1234);
  c.call('rocks'); assert.deepEqual(c.save(), s); c.call('knock'); c.end(); assert.deepEqual(c.save(), s);
  c.begin('watch'); c.restore({}); assert(c.at === null && c.plan === null);
  // joined to a friend's game, his own island's Bigfoot bides his time
  const w = c.wait; c.update(1, 6, false); assert.equal(c.wait, w);
});
console.log('PASS');
