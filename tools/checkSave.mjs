// Checks saving without the game: every part comes back as it was, what is damaged or out of date does no harm,
// only one tab saves, and a full store is said once.
//   node tools/checkSave.mjs
import assert from 'node:assert/strict';
import { createIsland } from '../src/world/island.js';
import { DEAD, SNAGS, TREE_CELL, snagNamed, treeAt } from '../src/world/trees.js';
import { woodAt } from '../src/world/wood.js';
import { Loose } from '../src/game/loose.js';
import { Fires } from '../src/game/fires.js';
import { Cooking } from '../src/game/cooking.js';
import { Felling } from '../src/game/felling.js';
import { STEPS, Tents, isUp } from '../src/game/tents.js';
import { Vehicles } from '../src/game/vehicles.js';
import { Pack } from '../src/game/pack.js';
import { Logbook } from '../src/game/logbook.js';
import { Save } from '../src/game/save.js';
import { ashore, nearest, said as saying, standing } from '../src/game/ashore.js';
import { SEG } from '../src/world/rivers.js';

const isl = createIsland(1701);
isl.useWater(isl.planWater());
const DAY = 6;                          // minutes

/** A whole game's worth of parts, alone or hosting. */
function game() {
  const g = { pack: new Pack(), told: [], names: { host: 'Ann', p1: 'Bo' }, keys: { host: 'k-ann', p1: 'k-bo' }, far: [{ x: 1e5, z: 1e5 }] };
  const line = (part) => ({ request: (m) => g.parts[part].answer('host', m), event: (m, to = null) => { if (to === null || to === 'host') g.parts[part].apply(m); } });
  const people = () => g.far;
  const loose = new Loose({ island: isl, pack: g.pack, people, net: line('ground') });
  const tents = new Tents({ island: isl, net: line('tents'), me: () => 'host', fires: () => fires.all.values(), nameOf: (id) => g.names[id], keyOf: (id) => g.keys[id] ?? null });
  const fires = new Fires({ island: isl, pack: g.pack, people, net: line('fires'), spill: () => {} });
  const cooking = new Cooking({ fires, pack: g.pack, net: line('cooking'), spill: () => {} });
  const trees = new Felling({ island: isl, people, net: line('trees'), fires: () => [], lay: (item, x, z, rot) => loose.answer('host', { t: 'drop', item, n: 1, x, z, rot }) });
  const vehicles = new Vehicles({ island: isl, net: line('vehicles'), me: () => 'host', nameOf: (id) => g.names[id], here: (id) => id in g.names, driverAt: () => null, others: () => [] });
  g.parts = { ground: loose, fires, cooking, trees, tents, vehicles };
  g.run = (days) => { for (let s = 0; s < days * DAY * 60; s += 1) for (const p of Object.values(g.parts)) p.update(1, DAY, true); };
  g.save = () => JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(g.parts).map(([k, p]) => [k, p.save()]))));
  g.load = (s) => { for (const [k, p] of Object.entries(g.parts)) p.load(s[k]); return g; };
  return g;
}

// play a while
const g = game(), wood = [], snags = [];
for (let j = -400; j < 400 && wood.length < 6; j++) for (let i = -400; i < 400 && wood.length < 6; i++) if (woodAt(isl, i, j)) wood.push(`${i},${j}`);
for (let j = -300; j < 300 && snags.length < 3; j++) for (let i = -300; i < 300 && snags.length < 3; i++) if (treeAt(isl, i, j)?.kind === DEAD) snags.push(`${i},${j}`);
wood.slice(0, 3).forEach((id) => g.parts.ground.take(id, g.parts.ground.find(id).item) ?? (g.parts.ground.asking = 0));
g.run(1);
wood.slice(3).forEach((id) => { g.parts.ground.take(id, g.parts.ground.find(id).item); g.parts.ground.asking = 0; });
const chop = (id, times) => { const t = snagNamed(isl, id); for (let k = 0; k < times; k++) g.parts.trees.answer('host', { t: 'chop', id, x: t.x + 1, z: t.z }); };
const spots = [];                       // where a tent would go
for (let k = 0; spots.length < 40; k++) {
  const x = (isl.hash(k, 1, 91) - 0.5) * 6000, z = (isl.hash(k, 2, 91) - 0.5) * 6000;
  if (isl.height(x, z) > 0.8 && !g.parts.tents.refuse(x, z, 1)) spots.push([x, z]);
}
const pitch = (who, [x, z], steps) => {
  g.parts.tents.answer(who, { t: 'lay', x, z, rot: 1, color: '#2f7393' });
  const t = [...g.parts.tents.all.values()].at(-1);
  STEPS.slice(0, steps).forEach((s, k) => { for (let n = 0; n < s.blows; n++) g.parts.tents.answer(who, { t: 'hit', id: t.id, step: k, x, z }); });
  return t;
};
pitch('host', spots[0], STEPS.length); pitch('p1', spots[1], 5);
g.parts.tents.answer('host', { t: 'door', id: 't1', open: true });
g.parts.fires.answer('host', { t: 'build', x: spots[2][0], z: spots[2][1], rot: 0, wood: [{ item: 'driftwood', n: 12 }] });
g.parts.fires.answer('host', { t: 'build', x: spots[3][0], z: spots[3][1], rot: 0, wood: [{ item: 'stick', n: 5 }] });
g.parts.cooking.answer('host', { t: 'put', fire: 'f1', item: 'cutthroat', side: 1 }); g.parts.cooking.answer('p1', { t: 'put', fire: 'f2', item: 'dolly', side: 2 });
g.run(0.5);                             // the small one burns out
g.parts.cooking.answer('p1', { t: 'help', id: 'c1' });
for (const who of ['host', 'p1']) for (const [x, z] of spots.slice(4)) { if ([...g.parts.vehicles.all.values()].some((a) => a.owner === who)) break; g.parts.vehicles.answer(who, { t: 'bring', kind: 'atv', x, z, rot: 0 }); }
for (let k = 0; !g.parts.vehicles.mine('boat'); k++) g.parts.vehicles.answer('host', { t: 'bring', kind: 'boat', x: (isl.hash(k, 1, 92) - 0.5) * 7000, z: (isl.hash(k, 2, 92) - 0.5) * 7000, rot: 0.3 });
g.parts.ground.answer('host', { t: 'drop', item: 'log', n: 2, x: spots[5][0], z: spots[5][1], rot: 0.4 });
chop(snags[0], 2); chop(snags[1], SNAGS[snagNamed(isl, snags[1]).look].chops);      // the second is falling now
g.pack.add('log', 4); g.pack.select(2);
const fires = [...g.parts.fires.all.values()];
assert(fires.length === 2 && fires[0].lit && !fires[1].lit && g.parts.trees.landing.length === 1 && g.parts.tents.all.size === 2 && g.parts.vehicles.all.size === 3);

// save, and load into a fresh game
const s = g.save(), b = game().load(s);
assert(s.cooking.length === 2 && s.cooking[0].left === 3);
b.pack.load(JSON.parse(JSON.stringify(g.pack.save())));
assert.deepEqual(b.pack.slots, g.pack.slots); assert.equal(b.pack.selected, 2);
const again = b.save();
again.ground.gone.forEach(([, age], k) => assert(Math.abs(age - s.ground.gone[k][1]) < 0.002));
assert.deepEqual(again, s);
assert(isUp(b.parts.tents.all.get('t1')) && b.parts.tents.mine.id === 't1' && b.parts.tents.mine.open);
assert.equal(b.parts.tents.all.get('t2').owner, null); assert.equal(b.parts.tents.all.get('t2').name, 'Bo');
assert(b.parts.vehicles.all.size === 2 && b.parts.vehicles.mine('atv') && b.parts.vehicles.mine('boat').crew.length === 2);
console.log(`${s.ground.gone.length} pieces taken, ${s.ground.drops.length} dropped, ${s.fires.length} fires, ${s.cooking.length} fish over them, ${s.trees.down.length + s.trees.cuts.length} trees, ${s.tents.length} tents, ${s.vehicles.length} vehicles: back as they were`);

// a friend comes back to their tent; a new one gets its own name
b.parts.tents.arrived('p1', 'k-bo'); assert.equal(b.parts.tents.all.get('t2').owner, 'p1');
b.names.p2 = 'Cy'; b.parts.tents.arrived('p2', 'k-cy');
b.parts.tents.answer('p2', { t: 'lay', x: spots[6][0], z: spots[6][1], rot: 1, color: '#2f7393' });
assert(b.parts.tents.all.has('t3') && b.parts.tents.all.size === 3);

// the falling tree lands and leaves its logs, once; and things grow back when they would have
const t = snagNamed(isl, snags[1]), S = SNAGS[t.look], before = b.parts.ground.drops.size;
b.run(0.01); assert.equal(b.parts.ground.drops.size, before + S.logs + S.sticks);
assert.equal(game().load(b.save()).parts.trees.landing.length, 0);
b.run(0.6); assert.equal(b.parts.ground.gone.size, 3, 'the first three were taken a day before the rest');
b.run(1.1); assert.equal(b.parts.ground.gone.size, 0);

// a camp from before the rivers were made over, pitched in the middle of what is now the biggest of them: all of it is moved to dry ground near by,
// together, once, and one that stands well is left alone
{
  const S0 = isl.waterPlan.segs; let deep = 0;
  for (let k = 0; k < S0.length; k += SEG) if (S0[k + 3] > S0[deep + 3] && S0[k + 2] > 3 && isl.sample(S0[k], S0[k + 1]).water.depth > 1.5) deep = k;
  const [x, z] = [S0[deep], S0[deep + 1]], old = { ground: { gone: [], drops: [{ id: 'd1', item: 'log', n: 2, x: x + 3, z, rot: 0 }] }, cooking: [], trees: { cuts: [], down: [], landing: [] },
    tents: [{ id: 't1', x, z, rot: 1, color: '#2f7393', open: false, got: STEPS.map((q) => q.blows), name: 'Ann', key: 'k-ann', mine: true }], fires: [{ id: 'f1', x: x + 4, z: z + 1, rot: 0, fuel: 1, lit: true, cold: 0 }],
    vehicles: [{ id: 'a1', kind: 'atv', x: x - 4, z, rot: 0, name: 'Ann' }, { id: 'a2', kind: 'boat', x: spots[7][0], z: spots[7][1], rot: 0, name: 'Ann' }] };
  const q = game().load(old), m = ashore(q.parts, isl), t = q.parts.tents.all.get('t1'), f = q.parts.fires.all.get('f1'), a = q.parts.vehicles.all.get('a1'), b2 = q.parts.vehicles.all.get('a2'), d = q.parts.ground.drops.get('d1');
  assert.deepEqual(m, { tent: 1, fire: 1, atv: 1, boat: 1, canoe: 0, things: 1 });
  const wrong = [q.parts.tents.refuse(t.x, t.z, t.rot, 't1'), !q.parts.ground.dry(f.x, f.z) && 'fire', !q.parts.ground.dry(d.x, d.z) && 'log', q.parts.vehicles.refuse('atv', a.x, a.z, a.rot, 'a1'), b2 && q.parts.vehicles.refuse('boat', b2.x, b2.z, b2.rot, 'a2')].filter(Boolean);
  assert.deepEqual(wrong, []);
  assert(Math.hypot(t.x - x, t.z - z) < 120 && [f, a, d].every((o) => Math.hypot(o.x - t.x, o.z - t.z) < 25), 'the camp stays together');
  assert(/tent/.test(saying(m)) && saying(ashore(q.parts, isl)) === null);
  assert.equal(saying(ashore(game().load(s).parts, isl)), null, 'a camp that stands well is left alone');
  const me = nearest(x, z, standing(isl)); assert(me && !(isl.sample(me.x, me.z).water.depth > 0));
}

// nonsense does no harm
const bad = { ground: { gone: [['x', 1], ['1,1', null], 7, null], drops: [{ id: 'd1', item: '__proto__', n: 1, x: 0, z: 0, rot: 0 }, { id: 'd2', item: 'log', n: 99, x: 0, z: 0, rot: 0 }, null] }, fires: [{ id: 'f1' }, null, 3], trees: { cuts: [['0,0', 1, 1, 1], null], down: 'no', landing: ['1,1'] }, tents: [{ id: 't1', x: 0, z: 0, rot: 0, color: 'red', got: [] }, {}], vehicles: [{ id: 'a1', x: null }, { id: 'a2', kind: 'plane', x: 0, z: 0, rot: 0 }] };
const c = game().load(bad);
assert.deepEqual([c.parts.ground.gone.size, c.parts.ground.drops.size, c.parts.fires.all.size, c.parts.trees.cuts.size, c.parts.trees.down.size, c.parts.trees.landing.length, c.parts.tents.all.size, c.parts.vehicles.all.size], [0, 1, 0, 0, 0, 0, 0, 0]);
assert.equal(c.parts.ground.drops.get('d2').n, 3); c.run(0.1);
const p = new Pack(); p.load({ slots: [{ item: 'gold', n: 1 }, { item: 'stick', n: -2 }, { item: 'stick', n: 5 }], selected: 'x' });
assert.deepEqual(p.slots, [null, null, { item: 'stick', n: 5 }, null, null, null, null, null]); p.load(null); p.load({});

// where it's kept: the store, a second tab, and leaving your own island
class Store { constructor(m = {}) { this.m = m; } getItem(k) { return this.m[k] ?? null; } setItem(k, v) { if (this.full) throw new Error('quota'); this.m[k] = String(v); } removeItem(k) { delete this.m[k]; } }
const locks = { held: false, request(name, { signal }, fn) { if (!this.held) { this.held = true; return fn(); } return new Promise((_, no) => signal.addEventListener('abort', () => no(signal.reason))); } };
const store = new Store(), said = [];
let home = true, n = 1;
const tab = (over = {}) => new Save({ seed: 1701, island: () => ({ n }), pack: () => ({ p: n }), home: () => home, say: (x) => said.push(x), store, locks, ...over });
const one = tab();
one.write(); assert.deepEqual(store.m, {}, 'nothing is written before it has been read');
assert.deepEqual(await one.open(), { island: null, pack: null });
one.update(3); assert.deepEqual(store.m, {}); one.update(3);
assert.deepEqual(Object.keys(store.m), ['camping.island.1701', 'camping.pack']);
home = false; n = 2; one.write();
const waiting = setTimeout(() => {}, 5000);              // (node alone wouldn't stay for the lock's timeout)
const two = tab(), got = await two.open();
clearTimeout(waiting);
assert(got.island.n === 1 && got.pack.p === 2, 'away from home only the pack is saved');
n = 3; home = true; two.write(); two.clear(); assert.equal(JSON.parse(store.m['camping.pack']).p, 2); assert.equal(said.length, 1);
store.full = true; one.write(); one.write(); assert.equal(said.length, 2); store.full = false; one.write(); assert.equal(JSON.parse(store.m['camping.pack']).p, 3);
one.clear(); one.write(); assert.deepEqual(store.m, {});
for (const text of ['{"v":1,', '{"v":99}', 'null']) {
  const st = new Store({ 'camping.pack': text }), q = tab({ store: st, locks: null });
  assert.equal((await q.open()).pack, null); assert.equal(st.m['camping.pack.unread'], text);
}
console.log('one tab saves; damaged or newer saves are set aside. PASS');
