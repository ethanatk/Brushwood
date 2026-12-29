// Tries out the herring spawn without a browser:  node tools/checkHerring.mjs [when | bay | course | people | friends | fish] [seed]
//
// when it comes; the bay it picks; that everyone comes, stays and goes without a jump, and no seal swims over land; that they mind people, and settle
// again; that a friend's game has them all in the same places as the host's; and that there are herring to catch there, and nowhere else.
import assert from 'node:assert/strict';
import { createIsland } from '../src/world/island.js';
import { spawnBays } from '../src/world/spawnBay.js';
import { ENDS, HerringSpawn, begun, course } from '../src/game/herringSpawn.js';
import { COME, HerringCrowd } from '../src/game/herringCrowd.js';
import { K as GULL } from '../src/game/gulls.js';
import { K as EAGLE } from '../src/game/eagles.js';
import { K as RAVEN } from '../src/game/ravens.js';
import { fishingWater } from '../src/game/fishingWater.js';
import { FISH, pick, stocked } from '../src/game/fish.js';

const only = process.argv[2], seed = Number(process.argv[3] ?? 1701);
const part = (name, fn) => { if (only && only !== name) return; const t = performance.now(); fn(); console.log(`  (${name}: ${((performance.now() - t) / 1000).toFixed(1)} s)`); };
const isl = createIsland(seed);
isl.useWater(isl.planWater());
const birds = { gull: GULL, eagle: EAGLE, raven: RAVEN };

/** One player's game: its clock (h since the island began; one is a minute), and whoever its messages go to. */
function game({ from = 24, people = () => [], rough = () => 0 } = {}) {
  const g = { h: from, t: 1000, sent: [], friends: [] };
  const net = (into) => ({ event(m) { g.sent.push(m); g[into].apply(m); for (const f of g.friends) f.late.push([g.t + 0.12, into, JSON.parse(JSON.stringify(m))]); }, request(m) { g[into].answer('host', m); } });
  g.herring = new HerringSpawn({ island: isl, now: () => g.h, net: net('herring') });
  g.crowd = new HerringCrowd({ island: isl, spawn: g.herring, net: net('crowd'), people, time: () => g.t, hour: () => g.h % 24, rough });
  g.run = (dt) => { g.t += dt; g.h += dt / 60; g.crowd.step(dt); };
  return g;
}
const called = (at, o) => { const g = game({ from: 24 * 30 + at % 24, ...o }); g.herring.have(at); return g; };

part('when', () => {
  let n = 0, last = null; const N = 4000, starts = [];
  for (let d = 0; d < N; d++) { const b = begun(isl, d); if (b === d) { starts.push(d); if (last !== null) assert(d - last >= 4, 'one begins only when the last is over'); last = d; n++; } }
  console.log(`when: the first on day ${starts[0] + 1} of the island, then day ${starts.slice(1, 7).map((d) => d + 1).join(', ')} …; one begins on ${((100 * n) / N).toFixed(0)}% of days`);
  assert(starts[0] === 1 || starts[0] === 2); assert(n / N > 0.17 && n / N < 0.24);
  for (let s = 0; s < 60; s++) { const I = { hash: createIsland(s).hash }; assert([1, 2].includes(Array.from({ length: 4 }, (_, d) => begun(I, d)).find((b) => b !== null))); }
  assert(course(ENDS).eggs === 0 && course(ENDS).crowd === 0 && course(5).crowd === 0);
  // called up, ended, put by and brought back
  const g = game({ from: 24 * (starts[1] - 1) + 12 });                                 // the day before one, as the first has long been over
  assert.equal(g.herring.at !== null && g.herring.at < ENDS, starts[1] - starts[0] - 1 < 3.5);
  g.herring.have(20); assert(Math.abs(g.herring.at - 20) < 1e-9);
  const b = game({ from: g.h }); b.herring.load(JSON.parse(JSON.stringify(g.herring.save()))); assert(Math.abs(b.herring.at - 20) < 1e-9);
  g.h += 10; assert(Math.abs(g.herring.at - 30) < 1e-9); g.herring.have(null); assert.equal(g.herring.at, null); g.h += 1; assert.equal(g.herring.at, null);
  g.h = 24 * starts[3] + 9; assert(Math.abs(g.herring.at - 9) < 1e-9, 'the next comes by itself');
  g.herring.have(null); assert.equal(g.herring.at, null); g.h = 24 * starts[4] + 9; assert(Math.abs(g.herring.at - 9) < 1e-9);
  // joining a friend, and back again
  const f = game({ from: g.h }); f.herring.have(30); f.herring.restore({}); assert(Math.abs(f.herring.at - 9) < 1e-9); f.herring.restore(null); assert(Math.abs(f.herring.at - 30) < 1e-9);
});

part('bay', () => {
  const B = spawnBays(isl), b = B[0];
  assert(b, 'no bay'); console.log(`bay: ${B.length} spots would do; the best at ${Math.round(b.x)}, ${Math.round(b.z)}: ${(100 * b.shut).toFixed(0)}% shut in, ${(100 * b.low).toFixed(0)}% beach, a view from ${Math.round(b.up)} m`);
  const g = called(20), P = g.crowd.places;
  console.log(`     ${P.gulls.length} gulls, ${P.gulls.filter((d) => d.home.how === 'stand').length} of them on the beach; ${P.perches.length} eagles in firs, ${P.lions.length} sea lions, ${P.seals.length} seals, ${P.ducks.length} ducks, ${P.ravens.length} ravens, ${P.whales.length} places for ${COME.whales} whales; ${g.crowd.groups.size} groups`);
  for (const d of P.gulls) if (d.home.how !== 'stand') assert(d.bed < -0.29, 'a gull aground');
  // worked out by a worker and sent over, it must be the same (structuredClone is what postMessage does)
  const h = called(20); h.herring.find = () => null; h.herring.bay = structuredClone(g.herring.place); h.herring.places = structuredClone(h.crowd.work()); h.crowd.plan = null;
  assert.deepEqual(h.crowd.now(birds).gulls.slice(0, 50).map((d) => [d.x, d.y, d.z]), g.crowd.now(birds).gulls.slice(0, 50).map((d) => [d.x, d.y, d.z]));
});

/** Follows everyone from frame to frame, for jumps. */
function follow(limits) {
  const was = new Map(), worst = {};
  return { worst, look(out, dt, on = () => {}) {
    const here = new Set(), begun = was.size > 0;
    for (const k in limits) for (const d of out?.[k] ?? []) {
      here.add(d.id);
      const w = was.get(d.id), hidden = k === 'whales' || d.y < -0.35;
      assert([d.x, d.y, d.z, d.yaw, d.since ?? d.at].every(Number.isFinite), `${d.id}: ${JSON.stringify(d)}`);
      if (w) { const v = Math.hypot(d.x - w.x, d.y - w.y, d.z - w.z) / dt; if (v > (worst[k]?.v ?? 0)) worst[k] = { v, id: d.id, t: w.n }; if (k !== 'whales' && v > limits[k]) assert.fail(`${d.id} went ${v.toFixed(1)} m/s: ${JSON.stringify([w, { x: d.x, y: d.y, z: d.z, act: d.act, how: d.how }])}`); }
      else if (begun && !hidden && (k === 'ducks' || !d.how)) assert.fail(`${d.id} came out of nowhere: ${JSON.stringify([d.x, d.y, d.z])}`);
      else if (begun && k !== 'ducks' && d.how && d.home) assert(Math.hypot(d.x - d.home.x, d.z - d.home.z) > 200, `${d.id} appeared at the bay itself`);
      on(d, k);
      was.set(d.id, { x: d.x, y: d.y, z: d.z, act: d.act });
    }
    for (const id of was.keys()) if (!here.has(id)) was.delete(id);
  } };
}
const LIMITS = { gulls: 42, eagles: 42, ravens: 42, ducks: 9, lions: 9, seals: 9, whales: 1e9 };

part('course', () => {
  // the whole of it, from the first gray to when the last have gone: a tenth of a second at a time
  const g = called(4.5), f = follow(LIMITS), most = {}; let ms = 0, n = 0;
  g.crowd.now(birds);
  for (let k = 0; k < 41 * 600; k++) {
    g.run(0.1);
    const t0 = performance.now(), out = g.crowd.now(birds); ms += performance.now() - t0; n++;
    f.look(out, 0.1, (d, k2) => { if (k2 === 'seals' || k2 === 'lions' || k2 === 'ducks') { const h = isl.height(d.x, d.z); assert(h < -0.25, `${d.id} is on land (${h.toFixed(2)})`); } });
    if (k % 1800 === 0 && out) console.log(`     hour ${String(Math.round(g.herring.at * 10) / 10).padEnd(4)}: ${Object.keys(LIMITS).map((q) => `${out[q].length} ${q}`).join(', ')}; ${(100 * out.up).toFixed(0)}% of the gulls on the wing`);
    if (out) for (const q in LIMITS) most[q] = Math.max(most[q] ?? 0, out[q].length);
  }
  assert.equal(g.crowd.now(birds), null, 'all gone in the end');
  for (const q in COME) if (q !== 'soaring') assert(most[q] >= COME[q] || q === 'eagles' && most[q] === COME.eagles + COME.soaring, `${q}: at most ${most[q]}`);
  assert.equal(g.sent.length - 1, 0, 'nothing to tell while nobody is about');
  console.log(`course: fastest ${Object.entries(f.worst).filter(([k]) => k !== 'whales').map(([k, w]) => `${k} ${w.v.toFixed(0)} m/s`).join(', ')}; everyone's place takes ${(ms / n).toFixed(2)} ms`);
  assert(ms / n < 2);
});

part('people', () => {
  // along the beach at a walk, among the gulls; then a stand; then away
  const me = { id: 'host', x: 0, y: 1.7, z: 0, mode: 'walk' }, g = called(16, { people: () => [me] }), P = g.crowd.places, stand = P.gulls.filter((d) => d.home.how === 'stand'), f = follow(LIMITS);
  const to = stand[3].home, away = Math.atan2(to.z - P.mid.z, to.x - P.mid.x);
  me.x = to.x + Math.cos(away) * 40; me.z = to.z + Math.sin(away) * 40;
  let least = 1e9, air = 0;
  const go = (s, vx, vz, on) => { for (let k = 0; k < s * 20; k++) { me.x += vx / 20; me.z += vz / 20; g.run(0.05); const out = g.crowd.now(birds); f.look(out, 0.05, (d, k2) => { if ((k2 === 'seals' || k2 === 'lions' || k2 === 'ducks') && isl.height(d.x, d.z) > -0.25) assert.fail(`${d.id} is on land`); }); on?.(out); } };
  const down = () => stand[3].how !== 'fly', off = () => Math.hypot(stand[3].x - me.x, stand[3].y - me.y, stand[3].z - me.z);
  go(4, 0, 0); assert(down(), 'nobody near: it stays');
  let left = null; go(40 / 1.4, -Math.cos(away) * 1.4, -Math.sin(away) * 1.4, () => { least = Math.min(least, off()); if (left === null && !down()) left = off(); });
  assert(left > 6 && left < 14, `it went up at ${left} m`); assert(least > 3, `it came within ${least} m`);
  go(20, 0, 0); air = stand[3].y; assert(!down() && air > 3, 'up while somebody stands where it stood');
  me.x += Math.cos(away) * 60; me.z += Math.sin(away) * 60; go(45, 0, 0); assert(down(), 'and down again when they have gone');
  console.log(`people: a gull on the beach goes up from a walker ${left.toFixed(1)} m off, and is back within 45 s`);
  // a boat straight at each seal, sea lion and flock of ducks: they go down, and come up well off, never on land
  let sent = 0, n = 0;
  for (const d of [...P.seals, ...P.lions, P.ducks[0], P.ducks[1], P.ducks[2], P.ducks[3]]) {
    if (!d) continue;
    me.mode = 'boat'; me.x = d.home.x + 90; me.z = d.home.z; n++;
    go(3, 0, 0); go(14, -6, 0); const before = g.crowd.moves.get(d.group)?.length ?? 0; if (before) sent++;
    me.x = d.home.x + 400; go(60, 0, 0);
    const m = g.crowd.moves.get(d.group)?.at(-1); if (before) assert(m.x === 0 && m.z === 0, `${d.group} never came back`);
  }
  console.log(`        ${sent} of ${n} seals, sea lions and flocks of ducks got out of the way of a boat, and came back`); assert(sent >= n * 0.8);
  // a boat lying where a whale would come up
  g.herring.have(20); me.mode = 'boat'; const spot = P.whales[0]; me.x = spot.x; me.z = spot.z; let under = 1e9;
  go(260, 0, 0, (out) => { for (const w of out.whales) under = Math.min(under, Math.hypot(w.x - me.x, w.z - me.z)); });
  console.log(`        the nearest a whale came to a boat lying at its place: ${under.toFixed(0)} m`); assert(under > 40);
  console.log(`        ${g.sent.length} messages in ${((g.t - 1000) / 60).toFixed(0)} minutes, all of it among them`);
});

part('friends', () => {
  const me = { id: 'host', x: 0, y: 1.7, z: 0, mode: 'walk' }, g = called(18, { people: () => [me] }), P = g.crowd.places, a = P.gulls[2].home, b = P.lions[0].home;
  const joined = () => { const f = game({ from: g.h }); f.late = []; f.herring.restore(JSON.parse(JSON.stringify(g.herring.snapshot()))); f.crowd.restore(JSON.parse(JSON.stringify(g.crowd.snapshot()))); return f; };
  const early = joined(); g.friends.push(early);
  const long = 240; let late = null, worst = 0, seen = 0, missing = 0;
  for (let k = 0; k < long * 20; k++) {
    const u = (k / (long * 20)) * 2; me.x = a.x + (b.x - a.x) * Math.abs(1 - u); me.z = a.z + (b.z - a.z) * Math.abs(1 - u); if (k === long * 11) { late = joined(); g.friends.push(late); }
    g.run(0.05); const out = g.crowd.now(birds);
    for (const f of g.friends) {
      f.t = g.t; f.h = g.h; while (f.late.length && f.late[0][0] <= f.t) { const [, into, m] = f.late.shift(); f[into].apply(m); }
      const his = f.crowd.now(birds);
      for (const q of ['gulls', 'eagles', 'ravens', 'ducks', 'lions', 'seals', 'whales']) { const by = new Map(his[q].map((d) => [d.id, d])); for (const d of out[q]) { const o = by.get(d.id); if (!o) { missing++; continue; } seen++; worst = Math.max(worst, Math.hypot(d.x - o.x, d.y - o.y, d.z - o.z)); } }
    }
  }
  console.log(`friends: ${seen} looks at both; at most ${worst.toFixed(2)} m apart (news is 0.12 s on the way), ${missing} times one was missing; a friend who joined halfway sees the same`);
  assert(worst < 1.2 && missing < seen * 0.002);
});

part('fish', () => {
  const g = called(22), P = g.crowd.places, water = fishingWater(isl, undefined, (x, z) => g.herring.thick(x, z, g.t));
  let n = 0, had = 0; const kg = [];
  for (const r of P.rafts) { const w = water(r.x, r.z); if (!(w.depth > 0.5)) continue; n++; if (stocked(w) > 0.9) had++; for (let k = 0; k < 200; k++) { const f = pick(w, Math.random, 1); if (f?.kind === 'herring') kg.push(f.kg); } }
  const shoal = g.herring.shoals(g.t)[0], s = water(shoal.x, shoal.z), out = water(P.whales[0].x, P.whales[0].z), dry = game({ from: 2 });
  assert(had === n && kg.length > n * 190, `${had} of ${n}, ${kg.length}`); assert(stocked(s) > 0.9); assert(!out.herring);
  assert.equal(dry.herring.thick(P.rafts[0].x, P.rafts[0].z, 0), 0);
  kg.sort((a, b) => a - b);
  console.log(`fish: herring at every raft of gulls and in the shoals, ${(kg[0] * 1000).toFixed(0)} to ${(kg.at(-1) * 1000).toFixed(0)} g, usually ${(kg[kg.length >> 1] * 1000).toFixed(0)}; none out where the whales are, nor on other days`);
  assert(FISH.herring.likes({ sea: true, depth: 5, rocky: 0 }) === 0);
});
console.log('The herring spawn is as it should be.');
