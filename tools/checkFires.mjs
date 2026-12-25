// Checks the campfire rules without the game: building, refusals and refunds, burning down, relighting,
// two players at once, joining late.
//   node tools/checkFires.mjs
import assert from 'node:assert/strict';
import { createIsland } from '../src/world/island.js';
import { ITEMS } from '../src/game/items.js';
import { Pack } from '../src/game/pack.js';
import { Fires, kindling, BUILD, MAX_FUEL, HOURS_EACH, RELIGHT, STICKS } from '../src/game/fires.js';
import { Vehicles } from '../src/game/vehicles.js';

const LOG = ITEMS.log.fuel, FULL = Math.floor((MAX_FUEL + 1 - BUILD) / LOG);     // a log's worth, and how many go on a new fire before one is too many
const isl = createIsland(1701);
isl.useWater(isl.planWater());

const line = [], people = {};
const flush = () => { while (line.length) line.shift()(); };
function player(id) {
  const me = { id, pack: new Pack(), why: [], spilt: 0 };
  const deliver = (q, e) => (q.id === 'host' ? q.fires.apply(structuredClone(e)) : line.push(() => q.fires.apply(structuredClone(e))));
  me.fires = new Fires({
    island: isl, pack: me.pack, vehicles: () => vehicles, people: () => [me.at ?? { x: 1e6, z: 1e6 }], spill: (_, n) => { me.spilt += n; },
    net: { request: (m) => line.push(() => people.host.fires.answer(id, structuredClone(m))), event: (e, to) => (to ? [people[to]] : Object.values(people)).forEach((q) => deliver(q, e)) },
  });
  me.fires.onBack = (why) => me.why.push(why);
  return (people[id] = me);
}
const vehicles = [];
const host = player('host'), a = player('p1'), b = player('p2');
const first = (q) => q.fires.all.values().next().value;

// places: how much of the land would take a fire
const why = { ok: 0 }, good = [];
for (let k = 0; k < 4000; k++) {
  const x = (isl.hash(k, 1, 77) - 0.5) * 8000, z = (isl.hash(k, 2, 77) - 0.5) * 8000;
  if (isl.height(x, z) < 0.5) continue;
  const r = host.fires.refuse(x, z) ?? 'ok';
  why[r] = (why[r] ?? 0) + 1;
  if (r === 'ok') good.push([x, z]);
}
console.log('places on land:', why);

// not under or right beside an ATV or a boat, whichever way it stands; a few steps off is fine
for (const [x, z] of good.slice(0, 200)) for (const [kind, long, wide] of [['atv', 0.95, 0.5], ['boat', 1.95, 0.78]]) for (let k = 0; k < 24; k++) {
  const rot = k * 1.3, a = k * 2.4, d = (k / 24) * 4, v = new Vehicles({ island: isl }), vx = x + Math.sin(a) * d, vz = z + Math.cos(a) * d;
  v.all.set('a1', { id: 'a1', kind, x: vx, z: vz, rot }); vehicles.splice(0, Infinity, ...v.spots());
  const dx = x - vx, dz = z - vz, across = Math.abs(dx * Math.cos(rot) - dz * Math.sin(rot)), along = Math.abs(dx * Math.sin(rot) + dz * Math.cos(rot));
  const gap = Math.hypot(Math.max(across - wide, 0), Math.max(along - long, 0)), r = host.fires.refuse(x, z);
  if (gap < 0.7) assert.equal(r, kind);
  if (gap > 1.4) assert.equal(r, null);
}
vehicles.length = 0;
assert(good.length > 300);
const [X, Z] = good[0];

// what each is worth: five sticks light a fire, sticks and driftwood burn briefly, a log for hours
assert.equal(STICKS, 5);
assert.deepEqual(['stick', 'driftwood', 'log'].map((i) => ITEMS[i].fuel * HOURS_EACH), [0.75, 1.5, 6]);

// kindling: sticks before driftwood, never logs
a.pack.add('log', FULL + 1);
assert.equal(kindling(a.pack, BUILD), null);
assert.equal(a.fires.build(X, Z, 0), false);
a.pack.add('stick', 3); a.pack.add('driftwood', 2);
assert.deepEqual(kindling(a.pack, BUILD), [{ item: 'stick', n: 3 }, { item: 'driftwood', n: 1 }]);

// two people build on the same spot: one gets it, the other gets the wood back
b.pack.add('stick', 5);
assert(a.fires.build(X, Z, 0)); assert(b.fires.build(X + 1, Z, 0));
assert.equal(b.pack.count('stick'), 0);
flush();
for (const q of [host, a, b]) assert.equal(q.fires.all.size, 1);
assert.deepEqual(b.why, ['near']); assert.equal(b.pack.count('stick'), 5); assert.equal(a.pack.count('stick'), 0); assert.equal(a.pack.count('driftwood'), 1);

// feeding, up to full; the piece too many comes back
assert(a.fires.feed('f1', 'log')); flush();
assert.equal(first(b).fuel, BUILD + LOG);
for (let k = 1; k < FULL; k++) a.fires.feed('f1', 'log');
flush();
assert.deepEqual(a.why, []); assert.equal(a.pack.count('log'), 1);
a.fires.feed('f1', 'log'); assert.equal(a.pack.count('log'), 0); flush();
const full = Math.min(BUILD + FULL * LOG, MAX_FUEL);
assert.equal(first(b).fuel, full); assert.deepEqual(a.why, ['full']); assert.equal(a.pack.count('log'), 1);

// burning down: all of that at 6 real minutes a day, host and guests alike
const burn = (secs) => { for (let t = 0; t < secs; t += 0.5) for (const q of Object.values(people)) q.fires.update(0.5, 6, q === host); flush(); };
const secs = (full * HOURS_EACH * 6 * 60) / 24;
burn(secs - 5);
assert(first(a).lit && Math.abs(first(a).fuel - first(host).fuel) < 1e-6);
burn(8);
assert(!first(a).lit && !first(b).lit);

// someone joins late and sees the cold ring; a log won't light it, kindling will
const c = player('p3');
c.fires.restore(structuredClone(host.fires.snapshot()));
c.pack.add('log', 1);
assert.equal(c.fires.feed('f1', 'log'), false);
people.host.fires.answer('p3', { t: 'feed', id: 'f1', wood: [{ item: 'log', n: 1 }] }); flush();
assert.deepEqual(c.why, ['kindling']);
b.fires.feed('f1', 'stick'); flush();
assert(first(c).lit && first(c).fuel === RELIGHT && b.pack.count('stick') === 2);

// nonsense from a guest is ignored
for (const m of [null, {}, { t: 'build', wood: 'x' }, { t: 'build', x: NaN, z: 0, rot: 0, wood: [{ item: 'stick', n: 5 }] }, { t: 'feed', id: 'f1', wood: [{ item: '__proto__', n: 1 }] }, { t: 'feed', id: 'f1', wood: [{ item: 'stick', n: -3 }] }, { t: 'feed', id: 'f1', wood: [{ item: 'stick', n: 1e9 }] }]) host.fires.answer('p1', m);
flush();
assert.equal(first(host).fuel, RELIGHT);

// gone once it is cold, old, and nobody is about
burn(70); assert(!first(host).lit);
host.at = { x: X + 10, z: Z }; burn(800); assert.equal(host.fires.all.size, 1);
host.at = null; burn(6); for (const q of Object.values(people)) assert.equal(q.fires.all.size, 0);

// leaving a game: your own fires come back
c.fires.restore(null); assert.equal(c.fires.all.size, 0);
console.log(`a log burns ${LOG * HOURS_EACH} in-game hours, a full fire ${MAX_FUEL * HOURS_EACH}. PASS`);
