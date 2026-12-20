// Checks the dead trees and the rules for cutting them down, without the game.
//   node tools/checkFelling.mjs [seed]
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createIsland, HALF } from '../src/world/island.js';
import { CUT, DEAD, SNAGS, TREE_CELL, snagNamed, treeAt, trunk } from '../src/world/trees.js';
import { FALL_TIME, Felling, tipped } from '../src/game/felling.js';
import { Loose } from '../src/game/loose.js';
import { Pack } from '../src/game/pack.js';

const isl = createIsland(Number(process.argv[2] ?? 1701)), twin = createIsland(Number(process.argv[2] ?? 1701));
for (const I of [isl, twin]) I.useWater(I.planWater());

// ---- the numbers here and in Blender agree
const made = JSON.parse(readFileSync(new URL('../assets/models/snags.json', import.meta.url)));
assert.equal(made.cut, CUT);
assert.deepEqual(made.looks, SNAGS.map(({ height, radius }) => ({ height, radius })));

// ---- how many, and that two machines agree
const dead = [], N = Math.floor((2 * HALF) / TREE_CELL);
let living = 0, woods = 0;
for (let j = -N / 2; j < N / 2; j += 1) for (let i = -N / 2; i < N / 2; i += 1) {
  if (isl.hash(i >> 4, j >> 4, 950) > 0.12) continue;               // a sample of 128 m squares
  const t = treeAt(isl, i, j);
  if (t && t.kind !== DEAD) living++;
  if (t?.kind === DEAD) dead.push({ ...t, id: `${i},${j}` });
  if (isl.sample(i * TREE_CELL, j * TREE_CELL).forest > 0.5) woods += TREE_CELL ** 2;
}
console.log(`${dead.length} dead to ${living} living (${((100 * dead.length) / (dead.length + living)).toFixed(1)}%); in the woods one about every ${Math.sqrt(woods / dead.length).toFixed(0)} m; looks`, [0, 1, 2].map((l) => dead.filter((t) => t.look === l).length));
for (const t of dead.slice(0, 200)) assert.deepEqual(snagNamed(twin, t.id), t);

// ---- where they fall: every one of them, pushed eight ways
const alone = (fires = []) => new Felling({ island: isl, net: {}, people: () => [], fires: () => fires, lay() {} });
let through = 0, wet = 0, turned = 0, n = 0;
const hits = (t, a) => {
  const L = SNAGS[t.look].height * t.scale, [i0, j0] = t.id.split(',').map(Number);
  for (let j = j0 - 2; j <= j0 + 2; j++) for (let i = i0 - 2; i <= i0 + 2; i++) {
    const o = (i !== i0 || j !== j0) && treeAt(isl, i, j);
    if (!o) continue;
    const dx = o.x - t.x, dz = o.z - t.z, s = Math.min(Math.max(dx * Math.cos(a) + dz * Math.sin(a), 0), L);
    if (Math.hypot(dx - Math.cos(a) * s, dz - Math.sin(a) * s) < trunk(o)) return 1;
  }
  return 0;
};
let straight = 0;
for (const t of dead.slice(0, 400)) for (let k = 0; k < 8; k++) {
  const want = k * 0.785, a = alone().choose(t, want), off = Math.abs(Math.atan2(Math.sin(a - want), Math.cos(a - want)));
  n++; through += hits(t, a); straight += hits(t, want); turned += off > 0.01;
  assert.ok(off < 1.4);
  if (!alone().dry(t.x + Math.cos(a) * 5, t.z + Math.sin(a) * 5)) wet++;
}
console.log(`falls: ${((100 * through) / n).toFixed(1)}% through a trunk (${((100 * straight) / n).toFixed(1)}% had they not turned aside), ${((100 * wet) / n).toFixed(1)}% into water, ${((100 * turned) / n).toFixed(0)}% turned`);
for (const t of dead.slice(0, 100)) {                                 // never over a campfire straight ahead
  const a = alone([{ x: t.x + 4, z: t.z }]).choose(t, 0);
  assert.ok(Math.abs(Math.sin(a)) * 4 > 1.5, 'a tree fell on a campfire');
}
assert.equal(tipped(0), 0); assert.ok(Math.abs(tipped(FALL_TIME - 1e-6) - 1) < 1e-3);

// ---- a host and two friends, over a pretend network that takes its time
const line = [], flush = () => { while (line.length) line.shift()(); };
const people = {}, everyone = () => Object.values(people);
function player(id) {
  const me = { id, pack: new Pack() }, isle = id === 'host' ? isl : twin;
  const net = (part) => ({
    request: (m) => line.push(() => people.host[part].answer(id, structuredClone(m))),
    event: (e, to) => (to ? [people[to]] : everyone()).forEach((q) => (q.id === 'host' ? q[part].apply(structuredClone(e)) : line.push(() => q[part].apply(structuredClone(e))))),
  });
  me.loose = new Loose({ island: isle, pack: me.pack, people: () => [{ x: 1e6, z: 1e6 }], net: net('loose') });
  me.trees = new Felling({ island: isle, people: () => [{ x: 1e6, z: 1e6 }], fires: () => [], net: net('trees'), lay: (item, x, z, rot) => me.loose.answer('host', { t: 'drop', item, n: 1, x, z, rot }) });
  return (people[id] = me);
}
const host = player('host'), a = player('p1'), b = player('p2');
const same = () => { for (const q of everyone()) { assert.deepEqual(q.trees.snapshot(), host.trees.snapshot()); assert.deepEqual(q.loose.snapshot(), host.loose.snapshot()); } };
const t = dead.find((d) => d.look === 0), S = SNAGS[0];
for (let k = 0; k < S.chops - 1; k++) (k % 2 ? a : b).trees.chop(t.id, t.x - 2, t.z);       // two of them, turn about
flush(); same();
assert.equal(host.trees.cuts.get(t.id).n, S.chops - 1); assert.ok(a.trees.find(t.id));
a.trees.chop(t.id, t.x - 2, t.z); b.trees.chop(t.id, t.x + 2, t.z); flush(); same();       // both strike the last stroke: one tree falls, once
assert.equal(host.trees.landing.length, 1); assert.equal(a.trees.find(t.id), null); assert.equal(host.trees.cuts.size, 0);
assert.ok(Math.cos(host.trees.down.get(t.id).a) > 0, 'it should fall away from the one who struck');
host.trees.update(FALL_TIME * 0.9, 6, true); flush(); assert.equal(host.loose.drops.size, 0);
const late = player('p3');                                           // joins while it is falling
late.trees.down.set('1,1', { a: 0, c: 0, day: 0 });
late.trees.restore(structuredClone(host.trees.snapshot())); late.loose.restore(structuredClone(host.loose.snapshot()));
host.trees.update(FALL_TIME * 0.2, 6, true); flush(); same();
const got = { log: 0, stick: 0 };
for (const d of host.loose.drops.values()) { got[d.item]++; assert.ok(Math.hypot(d.x - t.x, d.z - t.z) < S.height * t.scale + 1.5); }
assert.deepEqual(got, { log: S.logs, stick: S.sticks });
late.trees.restore(null); assert.deepEqual([...late.trees.down.keys()], ['1,1']); delete people.p3;
// nonsense, living trees, stumps and reaching too far change nothing
const alive = (() => { for (let i = 0; ; i++) { const o = treeAt(isl, i, 20); if (o && o.kind !== DEAD) return [`${i},20`, o]; } })();
const before = JSON.stringify(host.trees.snapshot()), other = dead.find((d) => d.id !== t.id);
for (const m of [null, {}, { t: 'chop' }, { t: 'chop', id: '__proto__', x: 0, z: 0 }, { t: 'chop', id: alive[0], x: alive[1].x + 1, z: alive[1].z }, { t: 'chop', id: t.id, x: t.x + 1, z: t.z }, { t: 'chop', id: other.id, x: other.x + 9, z: other.z }, { t: 'chop', id: other.id, x: NaN, z: 0 }]) host.trees.answer('p1', m);
flush(); assert.equal(JSON.stringify(host.trees.snapshot()), before);
// and it stands again after four days
host.trees.update(60 * 6 * 3.9, 6, true); flush(); assert.equal(a.trees.find(t.id), null);
host.trees.update(60 * 6 * 0.2, 6, true); flush(); assert.ok(a.trees.find(t.id)); same();
console.log('cutting together, the fall, the wood, joining late, refusals and growing back: PASS');
