// Checks the cooking rules without the game: putting fish on and being told no, how long they take, helping yourself, two
// players after the last helping, a fire that goes out, bones, joining late, saving; that no fish is ever lost; and that
// the constants and the model agree with the Blender scripts.
//   node tools/checkCooking.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createIsland } from '../src/world/island.js';
import { ITEMS } from '../src/game/items.js';
import { Pack } from '../src/game/pack.js';
import { Fires } from '../src/game/fires.js';
import { BITES, CHARRED, Cooking, DONE, EAT, GOLDEN, HELPINGS, SPOTS, blackened, browned, spotAt } from '../src/game/cooking.js';
import { listed, mealAt } from '../src/game/cookHands.js';
import { frying } from '../src/sound/supper.js';

const isl = createIsland(1701), DAY = 24, FISH = Object.keys(ITEMS).filter((k) => ITEMS[k].fish);
isl.useWater(isl.planWater());
const line = [], people = {};
const flush = () => { while (line.length) line.shift()(); };
function player(id) {
  const me = { id, pack: new Pack(), back: [], sorry: [], ready: [], helped: [], spilt: 0 };
  const net = (part) => ({
    request: (m) => line.push(() => people.host[part].answer(id, structuredClone(m))),
    event: (e, to) => (to ? [people[to]] : Object.values(people)).forEach((q) => (q.id === 'host' ? q[part].apply(structuredClone(e)) : line.push(() => q[part].apply(structuredClone(e))))),
  });
  me.fires = new Fires({ island: isl, pack: me.pack, people: () => [{ x: 1e6, z: 1e6 }], spill: () => {}, net: net('fires') });
  me.cooking = new Cooking({ fires: me.fires, pack: me.pack, net: net('cooking'), spill: (_, n) => { me.spilt += n; } });
  me.cooking.onBack = (item, why) => me.back.push(why); me.cooking.onSorry = (why) => me.sorry.push(why);
  me.cooking.onReady = (c) => me.ready.push(c.id); me.cooking.onHelped = (c, by) => me.helped.push(by);
  return (people[id] = me);
}
const host = player('host'), a = player('p1'), b = player('p2'), all = () => Object.values(people);
/** In-game hours go by for everyone. */
const pass = (hours) => { for (let h = 0; h < hours - 1e-9; h += 1 / 60) { for (const q of all()) for (const p of ['fires', 'cooking']) q[p].update((DAY * 60) / 24 / 60, DAY, q.id === 'host'); flush(); } };
const same = () => { for (const q of [a, b]) assert.deepEqual(q.cooking.snapshot().map((c) => [c.id, c.fire, c.spot, c.item, c.left]), host.cooking.snapshot().map((c) => [c.id, c.fire, c.spot, c.item, c.left])); };

// two fires
const places = [];
for (let k = 0; places.length < 4; k++) { const x = (isl.hash(k, 1, 77) - 0.5) * 8000, z = (isl.hash(k, 2, 77) - 0.5) * 8000; if (isl.height(x, z) > 0.5 && !host.fires.refuse(x, z)) places.push([x, z]); }
const build = (q, [x, z], logs) => { q.pack.add('stick', 5); q.pack.add('log', logs); assert(q.fires.build(x, z, 0.3)); flush(); const f = [...host.fires.all.values()].at(-1); for (let k = 0; k < logs; k++) { q.fires.feed(f.id, 'log'); flush(); } return f.id; };
const F = build(a, places[0], 2), G = build(b, places[1], 0);

// what may be put on: a fish, from the pack, over a fire that burns
assert.equal(a.cooking.put(F, FISH[0], 0), false, 'a fish that isn’t there');
a.pack.add(FISH[0], 6); b.pack.add(FISH[1], 3);
assert.equal(a.cooking.put('f99', FISH[0], 0), false);
host.cooking.answer('p1', { t: 'put', fire: F, item: 'log', side: 0 }); host.cooking.answer('p1', { t: 'put', fire: F, item: FISH[0], side: NaN }); host.cooking.answer('p1', null); host.cooking.answer('p1', { t: 'help', id: 'c77' });
flush();
assert.equal(host.cooking.all.size, 0); assert.deepEqual(a.sorry.splice(0), ['gone']);

// the spot nearest where you asked; two at once don't get the same one; a fifth is handed back
const f = host.fires.all.get(F), side = spotAt(f, 2).a;
assert(a.cooking.put(F, FISH[0], side + 0.2)); assert(b.cooking.put(F, FISH[1], side));
assert.equal(a.pack.count(FISH[0]), 5);
flush();
assert.deepEqual(host.cooking.at(F).map((c) => c.spot)[0], 2); assert.equal(new Set(host.cooking.at(F).map((c) => c.spot)).size, 2);
for (let k = 0; k < 3; k++) assert(a.cooking.put(F, FISH[0], k));         // asked together: there's room for two
flush();
assert.equal(host.cooking.at(F).length, SPOTS); assert.deepEqual(a.back.splice(0), ['full']); assert.equal(a.pack.count(FISH[0]), 3);
assert.equal(a.cooking.free(F), null); assert.equal(a.cooking.put(F, FISH[0], 0), false);
same();

// raw: no helping. Cooked in its time, said once to each, golden for a good while, then black
const [c1, c2] = host.cooking.at(F);
a.cooking.help(c1.id); flush();
assert.deepEqual(a.sorry.splice(0), ['raw']);
pass(DONE - 0.1); assert.equal(a.ready.length, 0); assert(browned(c1.done) > 0.9 && browned(c1.done) < 1 && frying(c1) > frying({ done: 0, left: 4 }) * 3);
b.cooking.all.get(c1.id).done = 0.2; a.cooking.all.get(c1.id).done = DONE - 0.001;           // one player's browser slept, another's runs fast
pass(0.2); for (const q of all()) { assert.equal(q.ready.length, SPOTS); assert(q.cooking.all.get(c1.id).done >= DONE); }
assert(blackened(c1.done) === 0 && blackened(GOLDEN) === 0 && blackened((GOLDEN + CHARRED) / 2) === 0.5 && blackened(CHARRED) === 1);

// four helpings, for anyone; two reach for the last one
a.cooking.help(c1.id); b.cooking.help(c1.id); host.cooking.help(c1.id); flush(); same();
assert.equal(c1.left, HELPINGS - 3); assert.deepEqual(a.helped, ['p1', 'p2', 'host']);
assert.deepEqual(a.cooking.company(F, 'p1'), ['p2', 'host']); assert.deepEqual(a.cooking.company(G, 'p1'), []);
a.cooking.help(c1.id); b.cooking.help(c1.id); flush(); same();
assert.equal(host.cooking.all.get(c1.id).left, 0); assert.deepEqual(b.sorry.splice(0), ['gone']); assert.deepEqual(a.sorry, []);
pass(0.5); assert(host.cooking.all.has(c1.id), 'its bones are still there');
// bones make way for another fish
const bones = c1.spot;
assert.equal(a.cooking.free(F, 0), bones); assert(a.cooking.put(F, FISH[0], 0)); flush(); same();
assert(!host.cooking.all.has(c1.id) && host.cooking.at(F).some((c) => c.spot === bones && c.left === HELPINGS && c.done === 0));
for (let k = 0; k < HELPINGS; k++) b.cooking.help(c2.id); flush(); pass(1.1); same();
assert(!host.cooking.all.has(c2.id), 'bones that never go');
pass(2.6); assert.deepEqual(a.cooking.company(F, 'p1'), [], 'long gone from the table');

// left on too long: black, and still food
pass(3); const black = host.cooking.at(F)[0];
assert.equal(black.done, CHARRED); assert.equal(black.left, HELPINGS);
a.cooking.help(black.id); flush(); assert.equal(black.left, HELPINGS - 1); assert.deepEqual(a.sorry, []);

// a fire that goes out: the fish waits, raw; can be had back once, by one; and cooks on when it's lit again
assert(b.fires.all.get(G) === undefined || !b.fires.all.get(G).lit); assert.equal(b.cooking.put(G, FISH[1], 0), false, 'over a dead fire');
const H = build(b, places[2], 0);
b.cooking.put(H, FISH[1], 0); b.cooking.put(H, FISH[1], 2); flush(); pass(0.8);
const [r1, r2] = host.cooking.at(H);
b.cooking.takeBack(r1.id); flush(); assert(host.cooking.all.has(r1.id), 'not out of the flames');
host.fires.all.get(H).fuel = 0.001; for (const q of [a, b]) q.fires.all.get(H).fuel = 0.001; pass(0.1);
assert(!host.fires.all.get(H).lit); const at = r2.done; pass(2); assert.equal(r2.done, at, 'cooking on cold ashes');
const had = a.pack.count(FISH[1]);
a.cooking.takeBack(r1.id); b.cooking.takeBack(r1.id); flush(); same();
assert.equal(a.pack.count(FISH[1]), had + 1); assert.equal(b.pack.count(FISH[1]), 0); assert.deepEqual(a.back.splice(0), [null]);
b.pack.add('stick', 8); while (!host.fires.all.get(H).lit) { b.fires.feed(H, 'stick'); flush(); } pass(DONE - at + 0.05);
assert(r2.done >= DONE);

// asked for as it goes out: it comes back, and into the grass if the pack is full
const I = build(b, places[3], 0);
b.pack.add(FISH[1], 1); assert(b.cooking.put(I, FISH[1], 0)); host.fires.all.get(I).lit = false;
while (!b.pack.add('log', 1)); flush();
assert.deepEqual(b.back.splice(0), ['out']); assert.equal(b.pack.count(FISH[1]) + b.spilt, 1);

// a ring with fish at it is never cleared away, however long; an empty one is
host.fires.all.get(H).fuel = 0.001; pass(0.1); host.fires.all.get(H).cold = host.fires.all.get(I).cold = 99; pass(0.1);
assert(host.fires.all.has(H) && !host.fires.all.has(I)); same();

// joining late, from an island of your own, and going home again
const late = player('p3'); late.fires.all.set('f1', { id: 'f1', x: 0, y: 0, z: 0, rot: 0, fuel: 1, lit: true, cold: 0 });
late.cooking.all.set('c1', { id: 'c1', fire: 'f1', spot: 0, item: FISH[0], done: 1, left: 4, bones: 0 });
const mine = late.cooking.save();
late.fires.restore(structuredClone(host.fires.snapshot())); late.cooking.restore(structuredClone(host.cooking.snapshot()));
assert.deepEqual(late.cooking.snapshot(), host.cooking.snapshot());
late.fires.restore(null); late.cooking.restore(null); assert.deepEqual(late.cooking.save(), mine);
delete people.p3;

// saved and loaded; what's damaged is left out
const s = JSON.parse(JSON.stringify(host.cooking.save())), ok = s[0];
const again = new Cooking({ fires: host.fires, pack: host.pack, net: {}, spill() {} });
again.load(s); assert.deepEqual(again.save(), s); assert(+again.next > Math.max(...s.map((c) => +c.id.slice(1))) - 1e-9);
again.load([null, 3, { ...ok, id: 'x' }, { ...ok, fire: 'f99' }, { ...ok, item: 'log' }, { ...ok, item: '__proto__' }, { ...ok, spot: 4 }, { ...ok, left: 9 }, { ...ok, done: 'x' }, ok, { ...ok, id: 'c500' }]);
assert.deepEqual(again.save(), [ok]);
again.load(undefined); assert.equal(again.all.size, 0);

// words
assert.deepEqual([1, 8, 12, 19, 23].map(mealAt), ['A midnight snack', 'Breakfast', 'Lunch', 'Dinner', 'A midnight snack']);
assert.deepEqual([['Sam'], ['Sam', 'Alex'], ['Sam', 'Alex', 'Jo']].map(listed), ['Sam', 'Sam and Alex', 'Sam, Alex and Jo']);

// the Blender scripts and what they made
const moves = readFileSync(new URL('../blender/hiker_moves.py', import.meta.url), 'utf8').match(/^EAT, BITES = ([\d.]+), \(([^)]+)\)/m);
assert.equal(+moves[1], EAT); assert.deepEqual(moves[2].split(',').map(Number), BITES);
assert(JSON.stringify(JSON.parse(readFileSync(new URL('../assets/models/hikers.json', import.meta.url), 'utf8'))).includes('"eat"'), 'hikers that can’t eat');
const glb = readFileSync(new URL('../assets/models/cooking.glb', import.meta.url)), json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString()), bin = 28 + glb.readUInt32LE(12);
for (const k of FISH) {
  const mesh = json.meshes[json.nodes.find((n) => n.name === k).mesh].primitives[0], acc = json.accessors[mesh.attributes.TEXCOORD_0], view = json.bufferViews[acc.bufferView], pos = json.accessors[mesh.attributes.POSITION], count = {};
  for (let i = 0; i < acc.count; i++) { const u = glb.readFloatLE(bin + (view.byteOffset ?? 0) + (acc.byteOffset ?? 0) + i * (view.byteStride ?? 8)); assert(Math.abs(u - Math.round(u)) < 1e-4); const h = Math.round(u) % 8; count[h] = (count[h] ?? 0) + 1; }
  assert.deepEqual(Object.keys(count).map(Number), Array.from({ length: HELPINGS + 1 }, (_, h) => h), `${k}: not in ${HELPINGS} helpings`);
  assert(pos.min[1] < -0.1 && pos.max[1] > 0.9 && pos.max[1] < 1.2, `${k}: not on a stick`);
}
console.log(`cooked in ${DONE} h, golden till ${GOLDEN}, black at ${CHARRED}; ${SPOTS} round a fire, ${HELPINGS} helpings each: all as it should be`);
