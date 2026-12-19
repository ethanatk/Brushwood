// Checks the loose wood and the rules for picking it up, without the game.
//   node tools/checkWood.mjs [seed]
import assert from 'node:assert/strict';
import { createIsland, HALF } from '../src/world/island.js';
import { WOOD, WOOD_CELL, woodAt } from '../src/world/wood.js';
import { Pack } from '../src/game/pack.js';
import { Loose } from '../src/game/loose.js';

const seed = Number(process.argv[2] ?? 1701);
const isl = createIsland(seed), twin = createIsland(seed);
for (const I of [isl, twin]) I.useWater(I.planWater());

// ---- how much there is, over a sample of 128 m squares; and two machines agree about it
const N = 32, found = { stick: 0, log: 0, driftwood: 0 };
let woods = 0, beach = 0, cells = 0, ms = 0;
const pieces = [];
for (let b = 0; b < 900; b++) {
  const bi = Math.floor(isl.hash(b, 1, 901) * ((2 * HALF) / 128)) - HALF / 128, bj = Math.floor(isl.hash(b, 2, 901) * ((2 * HALF) / 128)) - HALF / 128;
  const t0 = performance.now();
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const I = bi * N + i, J = bj * N + j, w = woodAt(isl, I, J);
    if (w) { found[WOOD[w.kind]]++; pieces.push([I, J, w]); }
  }
  ms += performance.now() - t0; cells += N * N;
  for (let j = 0; j < N; j += 2) for (let i = 0; i < N; i += 2) {
    const s = isl.sample((bi * N + i) * WOOD_CELL, (bj * N + j) * WOOD_CELL);
    if (s.h > 0 && s.forest > 0.5) woods += 4 * WOOD_CELL ** 2;
    if (s.h > 0.9 && s.h < 4 && s.turf < 0.6) beach += 4 * WOOD_CELL ** 2;
  }
}
console.log(`${cells} squares, ${((ms * 1000) / cells).toFixed(1)} µs each:`, found);
console.log(`woods: a stick every ${(woods / found.stick).toFixed(0)} m², a log every ${(woods / found.log).toFixed(0)} m²; beach: driftwood every ${(beach / found.driftwood).toFixed(0)} m²`);
for (const [i, j, w] of pieces.slice(0, 500)) assert.deepEqual(woodAt(twin, i, j), w);

// ---- the pack
const p = new Pack();
assert.equal(p.add('stick', 30), 0);
assert.deepEqual(p.slots.slice(0, 4), [{ item: 'stick', n: 12 }, { item: 'stick', n: 12 }, { item: 'stick', n: 6 }, null]);
assert.equal(p.room('stick'), 6 + 5 * 12);
p.move(2, 7); assert.equal(p.slots[7].n, 6); assert.equal(p.slots[2], null);
p.takeFrom(0, 5); p.move(7, 0); assert.equal(p.slots[0].n, 12); assert.equal(p.slots[7].n, 1);
assert.equal(p.add('log', 100), 100 - 5 * 3);
assert.equal(p.room('log'), 0);

// ---- a host and two friends, over a pretend network that takes its time
const line = [];
const flush = () => { while (line.length) line.shift()(); };
const people = {}, everyone = () => Object.values(people);
function player(id) {
  const me = { id, pack: new Pack(), got: 0, missed: 0 };
  // the host applies its own events at once, as net.js does; everyone else hears later
  const deliver = (q, e) => (q.id === 'host' ? q.loose.apply(structuredClone(e)) : line.push(() => q.loose.apply(structuredClone(e))));
  me.loose = new Loose({
    island: id === 'host' ? isl : twin, pack: me.pack, people: () => [{ x: 1e6, z: 1e6 }],
    net: { request: (m) => line.push(() => people.host.loose.answer(id, structuredClone(m))), event: (e, to) => (to ? [people[to]] : everyone()).forEach((q) => deliver(q, e)) },
  });
  me.loose.onGot = (_, n) => { me.got += n; }; me.loose.onMissed = () => me.missed++;
  return (people[id] = me);
}
const host = player('host'), a = player('p1'), b = player('p2');
const same = () => { for (const q of everyone()) assert.deepEqual(q.loose.snapshot(), host.loose.snapshot()); };
const [i, j, log] = pieces.find(([, , w]) => WOOD[w.kind] === 'log'), id = `${i},${j}`;
a.loose.take(id, 'log'); b.loose.take(id, 'log'); flush();       // both at once
assert.deepEqual([a.got, b.got, a.missed, b.missed], [1, 0, 0, 1]); same();
assert.equal(b.loose.find(id), null);
a.loose.drop(0, 1, log.x, log.z, 1); flush(); same();              // put down for a friend
b.loose.take('d1', 'log'); flush(); same();
assert.equal(b.pack.count('log'), 1); assert.equal(a.pack.count('log'), 0); assert.equal(host.loose.drops.size, 0);
// part of a stack, when only part fits
b.pack.slots = [...Array(7).fill({ item: 'log', n: 3 }), { item: 'stick', n: 10 }];
a.pack.add('stick', 9); a.loose.drop(0, 9, log.x, log.z, 0); flush();
b.loose.take('d2', 'stick'); flush(); same();
assert.equal(b.pack.count('stick'), 12); assert.equal(host.loose.drops.get('d2').n, 7);
// nonsense from the network changes nothing
const before = JSON.stringify(host.loose.snapshot());
for (const m of [null, {}, { t: 'take', id: '__proto__', n: 1 }, { t: 'take', id: '-0,0', n: 1 }, { t: 'take', id: 'd2', n: -4 }, { t: 'take', id: 'd2', n: 1e99 * 1e300 }, { t: 'drop', item: 'constructor', n: 1, x: 0, z: 0, rot: 0 }, { t: 'drop', item: 'log', n: 99, x: 0, z: 0, rot: 0 }, { t: 'drop', item: 'log', n: 1, x: NaN, z: 0, rot: 0 }]) host.loose.answer('p1', m);
flush(); assert.equal(JSON.stringify(host.loose.snapshot()), before);
// someone who joins late sees the same ground, and gets their own back on leaving
const late = player('p3'); late.loose.gone.set('1,1', 0);
late.loose.restore(structuredClone(host.loose.snapshot())); same();
late.loose.restore(null); assert.deepEqual([...late.loose.gone.keys()], ['1,1']); delete people.p3;
// and wood grows back after two days
host.loose.update(60 * 6 * 1.9, 6, true); flush(); assert.ok(host.loose.gone.has(id));
host.loose.update(60 * 6 * 0.2, 6, true); flush(); assert.ok(!host.loose.gone.has(id)); same();
console.log('pack, pickups, drops, joining late and growing back: all as they should be');
