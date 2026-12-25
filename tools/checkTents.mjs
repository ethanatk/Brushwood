// Checks the tent rules without the game: where one can go, the order of pitching, helping hands, what only
// the owner may do, joining late, leaving and coming back.
//   node tools/checkTents.mjs
import assert from 'node:assert/strict';
import { createIsland } from '../src/world/island.js';
import { HALF_L, HALF_W, STEPS, Tents, frame, isDone, isOpen, isStanding, isUp } from '../src/game/tents.js';
import { Vehicles } from '../src/game/vehicles.js';

const isl = createIsland(1701);
isl.useWater(isl.planWater());

const line = [], people = {}, fires = [], vehicles = [];
const flush = () => { while (line.length) line.shift()(); };
function player(id) {
  const me = { id, no: [] };
  const deliver = (q, e) => (q.id === 'host' ? q.tents.apply(structuredClone(e)) : line.push(() => q.tents.apply(structuredClone(e))));
  me.tents = new Tents({
    island: isl, me: () => id, nameOf: (who) => `name of ${who}`, keyOf: (who) => people[who].key, fires: () => fires, vehicles: () => vehicles,
    net: { request: (m) => line.push(() => people.host.tents.answer(id, structuredClone(m))), event: (e, to = null) => (to ? [people[to]] : Object.values(people)).forEach((q) => deliver(q, e)) },
  });
  me.key = `key-${id}`;
  me.tents.onNo = (why) => me.no.push(why);
  return (people[id] = me);
}
const host = player('host'), a = player('p1'), b = player('p2');
const only = (q) => q.tents.all.values().next().value;

// places: how much of the land would take a tent
const why = { ok: 0 }, good = [];
for (let k = 0; k < 6000; k++) {
  const x = (isl.hash(k, 1, 91) - 0.5) * 8000, z = (isl.hash(k, 2, 91) - 0.5) * 8000, rot = isl.hash(k, 3, 91) * 6.28;
  if (isl.height(x, z) < 0.5) continue;
  const r = host.tents.refuse(x, z, rot) ?? 'ok';
  why[r] = (why[r] ?? 0) + 1;
  if (r === 'ok') good.push([x, z, rot]);
}
console.log('places on land:', why);
assert(good.length > 250);

// its frame: square, upright enough, there and back again, and close to the ground
let worst = 0;
for (const [x, z, rot] of good.slice(0, 200)) {
  const f = frame(isl, { x, z, rot }), dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  assert(Math.abs(dot(f.across, f.along)) < 1e-9 && Math.abs(dot(f.up, f.along)) < 1e-9 && Math.abs(dot(f.across, f.across) - 1) < 1e-9);
  assert(f.up[1] > 0.97 && f.along[0] * Math.sin(rot) + f.along[2] * Math.cos(rot) > 0.97);
  const w = f.toWorld(0.4, 0.2, -0.9), l = f.toLocal(...w);
  assert(Math.hypot(l[0] - 0.4, l[1] - 0.2, l[2] + 0.9) < 1e-9);
  for (const [lx, lz] of [[0.75, 1.1], [-0.75, 1.1], [0.75, -1.1], [-0.75, -1.1]]) { const p = f.toWorld(lx, 0, lz); worst = Math.max(worst, Math.abs(isl.height(p[0], p[2]) - p[1])); }
}
assert(worst < 0.2);

// laying it out: one each, not on top of another's, not by a fire
const [X, Z, R] = good[0], C = '#c9b48a';
a.tents.lay(X, Z, R, C); b.tents.lay(X + 1, Z, R, C); flush();
for (const q of [host, a, b]) assert.equal(q.tents.all.size, 1);
assert.deepEqual(b.no, ['tent']);
a.tents.lay(good[9][0], good[9][1], 0, C); flush();
assert.deepEqual(a.no, ['have']);
fires.push({ x: good[9][0] + 1, z: good[9][1] });
b.tents.lay(...good[9], C); flush();
assert.deepEqual(b.no, ['tent', 'fire']);
fires.length = 0;
assert(a.tents.mine && !b.tents.mine && only(b).name === 'name of p1');
assert(a.tents.nearFire(X, Z) && !a.tents.nearFire(X + 6, Z));

// pitching, in order
const T = only(a).id, hit = (q, k, n = 1) => { for (let i = 0; i < n; i++) q.tents.hit(T, k, X, Z); flush(); };
for (const k of [4, 5, 6, 7, 8, 9]) { hit(a, k); assert.equal(only(b).got[k], 0); }        // nothing before the corners
hit(a, 0, 2); hit(b, 0, 1);                                                                 // a friend's blow counts
assert(isDone(only(host), 0) && !isDone(only(host), 1));
hit(a, 0, 5); assert.equal(only(a).got[0], 3);                                              // home is home
hit(a, 1, 3); hit(a, 2, 3); hit(b, 3, 3);
assert(!isStanding(only(a)) && isOpen(only(a), 4) && !isOpen(only(a), 6) && !isOpen(only(a), 8));
hit(a, 4); assert(isStanding(only(a)) && isOpen(only(a), 6) && !isOpen(only(a), 7));
hit(a, 5); hit(a, 6, 3); hit(a, 7, 3); hit(a, 8, 3);
a.tents.door(T, true); flush(); assert.equal(only(b).open, false);                          // not till it's up
assert(!isUp(only(b))); hit(b, 9, 3); assert(isUp(only(b)) && isUp(only(host)));

// the owner's alone
b.tents.dye(T, '#112233'); b.tents.door(T, true); b.tents.strike(T); host.tents.strike(T); flush();
assert(only(a).color === C && !only(a).open && a.tents.all.size === 1);
a.tents.dye(T, '#9c2f2a'); a.tents.door(T, true); flush();
for (const q of [host, a, b]) assert(only(q).color === '#9c2f2a' && only(q).open);

// someone joins late and sees it as it is; the owner leaves and it waits for them
const c = player('p3');
c.tents.restore(structuredClone(host.tents.snapshot()));
assert(isUp(only(c)) && only(c).color === '#9c2f2a' && only(c).owner === 'p1');
delete people.p1; host.tents.departed('p1'); flush();
assert.equal(only(c).owner, null);
c.tents.strike(T); flush(); assert.equal(c.tents.all.size, 1);
const back = player('p4'); back.key = 'key-p1';
back.tents.restore(structuredClone(host.tents.snapshot())); host.tents.arrived('p4', back.key); flush();
assert.equal(back.tents.mine?.id, T); assert.equal(only(c).owner, 'p4');
assert(!JSON.stringify(host.tents.snapshot()).includes('key-'));                             // nobody else learns the key

// nonsense from a guest is ignored
const was = JSON.stringify(host.tents.snapshot());
for (const m of [null, {}, { t: 'lay' }, { t: 'lay', x: NaN, z: 0, rot: 0, color: C }, { t: 'lay', x: 1, z: 1, rot: 1, color: 'red;' }, { t: 'hit', id: T, step: -1, x: X, z: Z }, { t: 'hit', id: T, step: '__proto__', x: X, z: Z }, { t: 'hit', id: 't99', step: 0 }, { t: 'dye', id: T, color: null }]) host.tents.answer('p4', m);
flush();
assert.equal(JSON.stringify(host.tents.snapshot()), was);

// brought from afar: gone there and laid out here to be pitched, in its color; refused, it stays as it is; nobody else's goes
const ids = (q) => [...q.tents.all.keys()], here = good.find(([x, z]) => Math.hypot(x - X, z - Z) > 50);
b.tents.lay(...here, C, true); flush(); assert.equal(host.tents.all.size, 2); b.tents.strike(b.tents.mine.id); flush();
fires.push({ x: here[0], z: here[1] }); back.no.length = 0;
back.tents.lay(...here, '#9c2f2a', true); flush();
assert.deepEqual(back.no, ['fire']); assert(ids(host).includes(T) && isUp(back.tents.mine));
fires.length = 0;
back.tents.lay(...here, '#9c2f2a', true); flush();
for (const q of [host, b, c, back]) { assert.equal(q.tents.all.size, 1); assert(!ids(q).includes(T) && only(q).got.every((n) => n === 0) && only(q).color === '#9c2f2a' && Math.abs(only(q).x - here[0]) < 1e-3); }
assert.equal(back.tents.mine.owner, 'p4');
back.tents.lay(here[0] + 0.5, here[1], here[2], C, true); flush();                           // a step aside: not in its own way
assert(host.tents.all.size === 1 && !back.no.includes('tent'));

// packed up, gone for everyone, and free to go elsewhere
back.tents.strike(back.tents.mine.id); flush();
for (const q of Object.values(people)) assert.equal(q.tents.all.size, 0);
back.tents.lay(...good[9], C); flush(); assert(back.tents.mine);
c.tents.restore(null); assert.equal(c.tents.all.size, 0);

// not on an ATV or a boat, whichever way they stand; beside one is fine; and no poles up through one driven onto it while flat
const parked = (kind, x, z, rot) => { const v = new Vehicles({ island: isl }); v.all.set('a1', { id: 'a1', kind, x, z, rot }); vehicles.splice(0, Infinity, ...v.spots()); };
host.tents.all.clear();
for (const [x, z, rot] of good.slice(0, 200)) for (const [kind, long, wide] of [['atv', 0.95, 0.5], ['boat', 1.95, 0.78]]) for (let k = 0; k < 24; k++) {
  const vr = k * 1.3, a = k * 2.4, d = (k / 24) * 5, vx = x + Math.sin(a) * d, vz = z + Math.cos(a) * d;
  parked(kind, vx, vz, vr);
  let over = false;                                                                         // any of it over the canvas?
  for (let i = -1; i <= 1; i += 0.25) for (let j = -1; j <= 1; j += 0.125) {
    const px = vx + Math.cos(vr) * i * wide + Math.sin(vr) * j * long - x, pz = vz - Math.sin(vr) * i * wide + Math.cos(vr) * j * long - z;
    if (Math.abs(px * Math.cos(rot) - pz * Math.sin(rot)) < HALF_W && Math.abs(px * Math.sin(rot) + pz * Math.cos(rot)) < HALF_L) over = true;
  }
  const r = host.tents.refuse(x, z, rot);
  if (over) assert.equal(r, kind);
  if (d > 4.7) assert.equal(r, null);
}
vehicles.length = 0;
const [PX, PZ, PR] = good[3], blow = (k, n) => { for (let i = 0; i < n; i++) b.tents.hit(b.tents.mine.id, k, PX, PZ); flush(); };
host.tents.all.clear(); b.tents.all.clear(); b.no.length = 0;
parked('atv', PX, PZ, 1); b.tents.lay(PX, PZ, PR, C); flush();
assert.deepEqual(b.no, ['atv']); assert(!b.tents.mine);
vehicles.length = 0; b.tents.lay(PX, PZ, PR, C); flush(); assert(b.tents.mine);
parked('atv', PX, PZ, 1);
for (const k of [0, 1, 2, 3]) blow(k, 3);
blow(4, 1); assert(!isStanding(b.tents.mine)); assert.deepEqual(b.no, ['atv', 'atv']);
vehicles.length = 0; blow(4, 1); assert(isStanding(b.tents.mine));
console.log(`${STEPS.reduce((n, s) => n + s.blows, 0)} things to do in ${STEPS.length} steps; corners within ${(worst * 100).toFixed(0)} cm of the ground. PASS`);
