// Checks camping in the default island's caves without the game: where fires go and where they don't, things put down and picked up,
// two players at once, joining late, saving and loading, and that the hill over a cave knows nothing of any of it.
//   node tools/checkCaveCamps.mjs [seed]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { ashore } from '../src/game/ashore.js';
import { caveSpot } from '../src/game/caving.js';
import { Fires } from '../src/game/fires.js';
import { Loose } from '../src/game/loose.js';
import { Pack } from '../src/game/pack.js';
import { Solids } from '../src/game/solids.js';
import { kitPlan, readKit } from '../src/world/caveKit.js';
import { caveWorld, planCaves, turn, CELL } from '../src/world/caveSites.js';
import { Caves } from '../src/world/caves.js';
import { Ground } from '../src/world/ground.js';
import { createIsland } from '../src/world/island.js';
import { FALL } from '../src/world/rivers.js';

const seed = +(process.argv[2] ?? 1701), raw = zlib.inflateSync(fs.readFileSync(new URL('../assets/models/caves.bin', import.meta.url))), kit = readKit(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
const isl = createIsland(seed); isl.useWater(isl.planWater());
const ground = new Ground(isl, FALL), plan = planCaves(caveWorld(isl, ground), kitPlan(kit)), caves = new Caves(kit, plan, ground);
isl.mouths = plan.map((c) => c.site);

const line = [], people = {}, flush = () => { while (line.length) line.shift()(); };
function player(id) {
  const me = { id, pack: new Pack(), why: [] }, net = (part) => ({
    request: (m) => line.push(() => people.host[part].answer(id, structuredClone(m))),
    event: (e, to) => (to ? [people[to]] : Object.values(people)).forEach((q) => (q.id === 'host' ? q[part].apply(structuredClone(e)) : line.push(() => q[part].apply(structuredClone(e))))),
  });
  me.loose = new Loose({ island: isl, pack: me.pack, people: () => [me.at ?? { x: 1e6, z: 1e6 }], caves: () => caves, net: net('loose') });
  me.loose.spot = () => ({ ...me.at, rot: 0 });
  me.fires = new Fires({ island: isl, pack: me.pack, people: () => [me.at ?? { x: 1e6, z: 1e6 }], caves: () => caves, spill: (item, n) => me.loose.net.request({ t: 'drop', item, n, ...me.loose.spot() }), net: net('fires') });
  me.fires.onBack = (why) => me.why.push(why);
  return (people[id] = me);
}
const host = player('host'), a = player('p1');

// every half-meter-ish of floor in every cave: does it take a fire? a thing? and is what it stands on true?
const why = {}, put = {}, good = [], byPiece = {};
for (const c of caves.all) for (const e of c.pieces) if (!e.cap) {
  const L = c.lay, cells = new Map(e.kit.cells.map(([i, l, k]) => { const [u, v] = turn(e.rot, i, k); return [`${u},${l},${v}`, [u, l, v]]; }));
  for (const [i, l, k] of cells.values()) for (let p = 0; p < 6; p++) for (let q = 0; q < 6; q++) {
    const u = i * CELL + e.x + ((p + 0.5) / 6 - 0.5) * CELL, v = k * CELL + e.z + ((q + 0.5) / 6 - 0.5) * CELL, x = L.ox + u * L.cos + v * L.sin, z = L.oz - u * L.sin + v * L.cos;
    const y = L.oy + e.y + l * 3, s = caveSpot(caves, x, y, z);
    if (!s) continue;
    const r = host.fires.refuse(x, z, y) ?? 'ok', d = host.loose.refuse(x, z, y) ?? 'ok';
    why[r] = (why[r] ?? 0) + 1; put[d] = (put[d] ?? 0) + 1;
    if (s.mouth) assert(r !== 'ok' && d === 'cave', `a camp in the mouth of ${c.id}: ${r}, ${d}`);
    if (s.wet) assert(r !== 'ok' && d === (s.mouth ? 'cave' : 'wet'), 'a camp under water');
    if (r === 'ok') {
      good.push({ c, x, y: s.y, z, name: e.kit.name });
      byPiece[e.kit.name] = (byPiece[e.kit.name] ?? 0) + 1;
      assert(caves.roof(x, s.y + 0.3, z) - s.y >= 2.3 && caves.inside(x, s.y + 1, z));
      for (let g = 0; g < 16; g++) assert(!caves.solid(x + Math.cos(g * 0.3927) * 0.55, s.y + 0.9, z + Math.sin(g * 0.3927) * 0.55), `a fire half in the rock of ${e.kit.name}`);
    }
    if (d === 'ok') assert(Math.abs(caves.floor(x, z, y + 1) - s.y) < 1e-9);
  }
}
const with_ = new Set(good.map((g) => g.c)).size;
console.log(`${caves.all.length} caves. a fire: ${JSON.stringify(why)}\na thing put down: ${JSON.stringify(put)}\n${with_} of them take a fire somewhere; by piece ${JSON.stringify(byPiece)}`);
const deep = caves.all.filter((c) => c.pieces.filter((e) => !e.cap).length > 1);         // (the rest are no more than a mouth, and that's off limits)
assert(deep.every((c) => good.some((g) => g.c === c)), 'a cave with no room for a fire');
// every pool and lake has a place for one by the water
let waters = 0;
for (const c of caves.all) for (const e of c.pieces) if (e.kit.water !== undefined) {
  const L = c.lay, level = L.oy + e.y + e.kit.water; let found = false;
  waters++;
  for (const [i, , k] of e.kit.cells) { const [a, b] = turn(e.rot, i, k); for (let n = 0; n < 1024 && !found; n++) {
    const u = a * CELL + e.x + (((n % 32) + 0.5) / 32 - 0.5) * CELL, v = b * CELL + e.z + ((Math.floor(n / 32) + 0.5) / 32 - 0.5) * CELL;
    found = !host.fires.refuse(L.ox + u * L.cos + v * L.sin, L.oz - u * L.sin + v * L.cos, level + 0.4);
  } }
  if (!found) console.log(`${c.id}: no place for a fire by ${e.kit.name}`);
  if (!found) assert(e.kit.name === 'deep0', 'no fire by the water');           // (its banks are ledges: the passage to it has room)
}
console.log(`${caves.all.length - deep.length} caves are only a mouth; ${waters} waters`);

// a fire deep down, by a guest
const G = good.find((g) => g.name.startsWith('lake')) ?? good[0], first = (q) => [...q.fires.all.values()];
assert(isl.height(G.x, G.z) - G.y > 3);
a.at = { x: G.x + 1.5, y: G.y, z: G.z }; host.at = a.at;
a.pack.add('stick', 5);
assert(a.fires.build(G.x, G.z, 0.4, G.y + 0.2)); flush();
for (const q of [host, a]) { const [f] = first(q); assert(f?.cave && f.lit && Math.abs(f.y - G.y) < 0.01, 'the fire isn’t on the cave’s floor'); }
// one too near it is refused and paid back; one on the hill right over it isn't, if the hill allows it, and the other way round
a.pack.add('stick', 5); a.fires.build(G.x + 1, G.z, 0, G.y); flush();
assert(a.why.length === 1 && a.pack.count('stick') === 5, a.why.join());
assert(host.fires.refuse(G.x, G.z) !== 'near');
// nonsense: up in the roof, in the rock, no number
for (const y of [G.y + 40, NaN, null, 'x', Infinity]) host.fires.answer('p1', { t: 'build', x: G.x + 9, z: G.z, rot: 0, y, wood: [{ item: 'stick', n: 5 }] });
flush(); assert.equal(first(host).length, 1);
// in a mouth, however it's asked for
const M = caves.all[0], mx = M.lay.ox, mz = M.lay.oz;
assert(host.fires.refuse(mx, mz) === 'cave' && ['cave', 'wall'].includes(host.fires.refuse(mx, mz, M.lay.oy)));
assert(host.loose.refuse(mx, mz) === 'cave' && host.loose.refuse(mx, mz, M.lay.oy) === 'cave');

// feeding it, and relighting it
const was = first(host)[0].fuel; assert(a.fires.feed('f1', 'stick')); flush(); assert(first(host)[0].fuel > was);
for (let t = 0; t < 400; t++) for (const q of [host, a]) q.fires.update(1, 6, q === host);
flush(); assert(!first(host)[0].lit && !first(a)[0].lit);
assert(a.fires.feed('f1', 'stick')); flush(); assert(first(a)[0].lit);

// things put down lie on the floor, are found again, and are whole when taken
a.pack.add('log', 2);
assert(a.loose.drop(a.pack.slots.findIndex((s) => s?.item === 'log'), 2, G.x + 1.5, G.z, 1, G.y)); flush();
const lies = [...host.loose.drops.values()].filter((d) => d.cave);
assert(lies.length === 1 && Math.abs(lies[0].y - G.y) < 0.6 && a.pack.count('log') === 0);
assert.deepEqual([...a.loose.drops.values()].find((d) => d.id === lies[0].id), lies[0]);
host.loose.answer('p1', { t: 'take', id: lies[0].id, n: 1 }); flush();
assert(a.pack.count('log') === 1 && host.loose.drops.get(lies[0].id)?.n === 1 && a.loose.drops.get(lies[0].id)?.n === 1);

// walls: whatever is let go of anywhere in a cave ends up somewhere one can get to it
for (let k = 0; k < 400; k++) {
  const g = good[(k * 7919) % good.length], at = host.loose.rest(g.x + Math.cos(k) * (k % 7), g.z + Math.sin(k) * (k % 7), g.y);
  if (at.cave) assert.equal(host.loose.refuse(at.x, at.z, at.y), null);
}
// …from in a mouth, or swimming in any pool or lake, too: never up on the hill overhead
let let_go = 0;
for (const c of caves.all) {
  const L = c.lay, from = (u, v, y) => {
    const x = L.ox + u * L.cos + v * L.sin, z = L.oz - u * L.sin + v * L.cos, h = y ?? caves.floor(x, z, L.oy + 1);
    if (h === null || !caves.inside(x, h, z)) return;
    const d = { ...host.loose.rest(x, z, h), rot: 0 }; host.loose.settle(d); let_go++;
    assert(d.cave ? !host.loose.refuse(d.x, d.z, d.y) : Math.abs(d.y - h) < 2.5, `let go of in ${c.id}, it's ${(d.y - h).toFixed(1)} m up`);
  };
  for (const u of [-4, -2, 0, 2]) for (const v of [-1, 0, 1]) from(u, v);
  for (const e of c.pieces) if (e.kit.water !== undefined) for (const [i, , k] of e.kit.cells) {
    const [a, b] = turn(e.rot, i, k), u = a * CELL + e.x, v = b * CELL + e.z, w = L.oy + e.y + e.kit.water, bed = caves.floor(L.ox + u * L.cos + v * L.sin, L.oz - u * L.sin + v * L.cos, w + 0.2);
    if (bed !== null && bed < w - 1.5) from(u, v, w - 1.35);
  }
}
assert(let_go > 300);
// …and by a mouth, outside it
const by = host.loose.rest(mx, mz); assert(host.loose.refuse(by.x, by.z) === null);

// solids: the fire is in the way down there, and not up on the hill
const S = new Solids({ flora: { scatter: new Map(), species: [], rocks: [] }, snags: { around: () => [] }, felling: { down: new Map() }, fires: host.fires, island: isl, boulders: [], walls: () => [{ x: G.x, z: G.z, r: 0.6 }] });
S.gather(G.x, G.z);
const p = { x: G.x + 0.2, y: G.y + 1.7, z: G.z }; assert(S.push(p, undefined, -Infinity, true)); assert(Math.hypot(p.x - G.x, p.z - G.z) < 1.4);
S.walls = () => []; S.gather(G.x, G.z);
assert(!S.push({ x: G.x + 0.2, y: isl.height(G.x, G.z) + 1.7, z: G.z }), 'a cave’s fire in the way on the hill');

// joining late
const b = player('p2'); b.fires.restore(structuredClone(host.fires.snapshot())); b.loose.restore(structuredClone(host.loose.snapshot()));
assert.deepEqual(first(b).map(({ x, y, z, cave }) => [x, y, z, cave]), first(host).map(({ x, y, z, cave }) => [x, y, z, cave]));
assert.deepEqual([...b.loose.drops.values()], [...host.loose.drops.values()]);

// saved, and loaded by an island whose caves are as they were; and moved from an old island without losing them
const kept = JSON.parse(JSON.stringify({ f: host.fires.save(), d: host.loose.save() })), c2 = player('p3');
c2.fires.load(kept.f); c2.loose.load(kept.d);
assert(first(c2)[0].cave && Math.abs(first(c2)[0].y - G.y) < 0.01 && [...c2.loose.drops.values()].some((d) => d.cave && Math.abs(d.y - lies[0].y) < 0.01));
const still = { all: new Map(), onChange() {} }, parts = { fires: c2.fires, ground: c2.loose, tents: { ...still, spots: () => [], refuse: () => null }, vehicles: still };
ashore(parts, isl);
assert(first(c2)[0].cave && first(c2)[0].x === first(host)[0].x);
// …and a save with a hole in it
c2.fires.load({ ...kept.f, all: undefined }); c2.fires.load(JSON.parse(JSON.stringify(kept.f).replace(/"y":-?[\d.]+,/g, '')));
assert(!first(c2).length, 'a cave’s fire with no height');
console.log('PASS');
