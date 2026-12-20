// Checks the ATV without the game: how it drives on made-up ground and on the island, and the rules of its one seat.
//   node tools/checkAtvs.mjs
import assert from 'node:assert/strict';
import { createIsland } from '../src/world/island.js';
import { Atvs } from '../src/game/atvs.js';
import { Drive, TOP, lie, sea } from '../src/game/drive.js';

// ------------------------------------------------------------ driving, on ground of any shape: h(x, z)
const land = (h) => ({ sample: (x, z) => ({ h: h(x, z), water: { depth: -1e9 } }), height: h });
const drive = (d, s, input, dt = 1 / 60, each = () => {}) => { for (let t = 0; t < s; t += dt) { d.step(dt, input); each(d); } return d; };
const start = (h, yaw = 0, solids = null) => new Drive(land(h), { x: 0, z: 0, yaw }, solids);
const mph = (v) => `${(v * 2.237).toFixed(0)} mph`;

const flat = () => 10;
let d = drive(start(flat), 4, { go: 1 });
const in4 = d.speed;
drive(d, 30, { go: 1 });
assert(Math.abs(d.speed - TOP) < 0.6 && d.z < -100 && Math.abs(d.x) < 1e-6);                          // it faces -z
const from = d.z; drive(d, 5, { go: -1 }, 1 / 60, (q) => { if (q.speed <= 0.5 && !q.stopAt) q.stopAt = q.z; });
const stop = from - d.stopAt;
assert(stop > 15 && stop < 40 && d.speed < -2 && d.speed > -5.5);                                     // stops, then backs up
d = drive(start(flat), 3, { go: 1 }); const coast = d.speed; drive(d, 12, {}); assert(coast > 10 && Math.abs(d.speed) < 0.01);

// turning: tight when slow, wide when fast, and to the right with D
d = drive(start(flat), 1, { go: 0.2, turn: 1 }); assert(d.yaw < 0 && d.x > 0);
const radius = (v) => { const q = start(flat); q.v = [0, 0, -v]; drive(q, 0.6, { go: 0.5, turn: 1 }); return q.speed / q.turning; };
assert(radius(3) < 4 && radius(20) > 30);
// the hand brake swings it round further than steering does
const swing = (skid) => { const q = start(flat); q.v = [0, 0, -14]; drive(q, 1, { turn: 1, skid }); return -q.yaw; };
assert(swing(true) > swing(false) * 1.2);

// hills: up 30 degrees, not up 50, and left standing on 25 it stays
const ramp = (deg) => (x, z) => 500 - z * Math.tan((deg * Math.PI) / 180);
d = drive(start(ramp(30)), 8, { go: 1 }); const uphill = d.speed; assert(uphill > 8 && uphill < 18);
d = drive(start(ramp(50)), 4, { go: 1 }); assert(d.z > -1);
d = drive(start(ramp(25)), 5, {}); assert(Math.abs(d.z) < 0.05);
d = drive(start(ramp(20), Math.PI / 2), 5, {}); assert(Math.abs(d.z) < 0.05);                          // nor slips sideways across one
d = drive(start(ramp(-30)), 6, { go: 1 }); assert(d.speed > TOP && d.speed < 40);

// a crest taken fast is a jump, and it comes down again; taken slowly it isn't
const crest = (x, z) => (z > -60 ? 10 - Math.max(0, -z - 40) * -0.25 : 15 - Math.min(-z - 60, 40) * 0.25);
const hop = (go) => { let most = 0, air = 0; const q = start(crest); drive(q, 14, { go }, 1 / 60, (p) => { most = Math.max(most, p.y - p.on.y); if (!p.grounded) air += 1 / 60; }); assert(q.grounded); return [most, air]; };
const [high, air] = hop(1);
assert(high > 0.3 && hop(0.07)[0] < 0.15);
// rattling over bumps at speed, the rider is shaken far less than the wheels, and is carried along level ground just so
{
  const bumps = (x, z) => 10 + 0.06 * Math.sin(z * 1.9) + 0.05 * Math.sin(z * 0.83), q = start(bumps), wheels = [], rider = [];
  drive(q, 3, { go: 1 }); drive(q, 5, { go: 1 }, 1 / 60, (p) => { wheels.push(p.y); rider.push(p.ride.at); assert(Math.abs(p.sag) <= 0.12 && Math.abs(p.ride.at - p.y) < 0.36); });
  const shake = (a) => Math.max(...a.slice(3).map((v, i) => Math.abs(v - 3 * a[i + 2] + 3 * a[i + 1] - a[i])));
  assert(shake(rider) < shake(wheels) / 3, `${shake(rider)} of ${shake(wheels)}`);
  const level = drive(start(flat), 5, { go: 1 }); assert(Math.abs(level.eyes.up + level.sag) < 1e-3);
}
// two frames at the same moment do no harm
d = drive(start(flat), 2, { go: 1 }); d.step(0, { go: 1 }); d.step(0.01, { go: 1 });
assert([d.x, d.y, d.pitch, d.squat, d.heel, d.sag, d.steer].every(Number.isFinite));
// frame rate makes little difference
const at = (dt) => drive(start((x, z) => 10 + Math.sin(x / 9) + Math.sin(z / 13)), 5, { go: 1, turn: 0.15 }, dt);
assert(Math.hypot(at(1 / 120).x - at(1 / 20).x, at(1 / 120).z - at(1 / 20).z) < 3);

// into a tree
const post = { update() {}, push(p, r) { const dx = p.x - 0.1, dz = p.z + 30, k = Math.hypot(dx, dz), R = r + 0.4; if (k >= R) return false; p.x = 0.1 + (dx / k) * R; p.z = -30 + (dz / k) * R; return true; } };
d = start(flat, 0, post); let least = 1e9; drive(d, 6, { go: 1 }, 1 / 60, (q) => { least = Math.min(least, Math.hypot(q.x - 0.1, q.z + 30)); });
assert(d.bump > 5 && least > 0.75);

// water: it slows, floats and paddles, and can come out again
const shore = { sample: (x, z) => ({ h: 2 + z * 0.08, water: { depth: -1e9 } }) };
d = new Drive(shore, { x: 0, z: 0, yaw: 0 }); drive(d, 40, { go: 1 }); const paddle = d.speed;
assert(paddle > 0.8 && paddle < 2.5 && d.y > -0.7 && d.on.depth > 1);
let up = -9, down = 9; let clock = 0; sea.swell = (x, z) => Math.sin(z / 9 - clock);                              // on a swell it rides up and down with the water
drive(d, 12, {}, 1 / 60, (q) => { clock += 1 / 60; up = Math.max(up, q.y); down = Math.min(down, q.y); assert(q.y - q.on.y < 0.3); });
assert(up > 0.4 && down < -1.2); sea.swell = () => 0;
drive(d, 120, { go: -1 }); assert(d.on.depth === 0);

// all over the real island, at full tilt: never through the ground, never nonsense, never faster than falling explains
const isl = createIsland(1701);
isl.useWater(isl.planWater());
let sum = 0, runs = 0, fastest = 0, leaps = 0;
const t0 = performance.now(); let steps = 0;
for (let k = 0; runs < 60; k++) {
  const x = (isl.hash(k, 1, 93) - 0.5) * 6500, z = (isl.hash(k, 2, 93) - 0.5) * 6500;
  if (isl.height(x, z) < 2) continue;
  runs++;
  const q = new Drive(isl, { x, z, yaw: isl.hash(k, 3, 93) * 6.28 });
  let jumped = false;
  for (let t = 0; t < 900; t++) {
    q.step(1 / 60, { go: 1, turn: Math.sin(t / 130 + k) * 0.5 }); steps++;
    assert([q.x, q.y, q.z, q.yaw, q.pitch, q.roll, q.sag].every(Number.isFinite));
    assert(q.y >= lie(isl, q.x, q.z, q.yaw).y - 1e-6 && Math.abs(q.pitch) < 1.1 && Math.abs(q.roll) < 1.1);
    fastest = Math.max(fastest, Math.hypot(...q.v)); if (q.y - q.on.y > 0.5) jumped = true;
  }
  sum += Math.hypot(q.x - x, q.z - z) / 15; leaps += jumped;
}
const us = ((performance.now() - t0) * 1000) / steps;
assert(sum / runs > 6 && fastest < 75);

// ------------------------------------------------------------ the seat
const line = [], people = {}, places = {};
const flush = () => { while (line.length) line.shift()(); };
function player(id) {
  const me = { id, no: [] };
  const deliver = (q, e) => (q.id === 'host' ? q.atvs.apply(structuredClone(e)) : line.push(() => q.atvs.apply(structuredClone(e))));
  me.atvs = new Atvs({
    island: isl, me: () => id, nameOf: (who) => (people[who] ? `name of ${who}` : undefined), here: (who) => !!people[who], riderAt: (who) => places[who] ?? null, others: () => [],
    net: { request: (m) => line.push(() => people.host.atvs.answer(id, structuredClone(m))), event: (e, to = null) => (to ? [people[to]] : Object.values(people)).forEach((q) => q && deliver(q, e)) },
  });
  me.atvs.onNo = (why) => me.no.push(why);
  return (people[id] = me);
}
const host = player('host'), a = player('p1'), b = player('p2');
const tick = () => { for (const q of Object.values(people)) q.atvs.update(1 / 30, 6, q.id === 'host'); flush(); };
let P = null;
for (let k = 0; !P; k++) { const x = (isl.hash(k, 1, 95) - 0.5) * 5000, z = (isl.hash(k, 2, 95) - 0.5) * 5000; if (isl.height(x, z) > 5 && host.atvs.placeNear(x, z, 0)) P = { x, z }; }
a.atvs.bring(a.atvs.placeNear(P.x, P.z, 0)); flush();
for (const q of [host, a, b]) assert.equal(q.atvs.all.size, 1);
const it = a.atvs.mine, ID = it.id; assert(!b.atvs.mine && it.owner === 'p1');
a.atvs.bring(a.atvs.placeNear(P.x, P.z, 2)); flush(); assert.equal(a.atvs.all.size, 1); assert.equal(a.atvs.mine.id, ID);        // one each: it moves
b.atvs.bring(it); flush(); assert.deepEqual(b.no, ['full']);                                                                     // not on top of another
a.atvs.getOn(ID, it.x + 9, it.z); flush(); assert.equal(it.by, null);                                                             // too far off
a.atvs.getOn(ID, it.x, it.z); b.atvs.getOn(ID, it.x, it.z); flush();                                                              // both at once: the first has it
for (const q of [host, a, b]) assert.equal(q.atvs.all.get(ID).by, 'p1');
assert.equal(b.no.at(-1), 'taken');
places.p1 = { x: it.x + 30, z: it.z + 5, yaw: 1 }; tick();
assert.equal(b.atvs.all.get(ID).x, places.p1.x);
b.atvs.getOff(ID, 0, 0, 0); flush(); assert.equal(host.atvs.all.get(ID).by, 'p1');                                                // only the rider gets off it
a.atvs.bring(a.atvs.placeNear(P.x, P.z, 0)); flush(); assert.equal(a.no.at(-1), 'on');
const late = player('p3'); late.atvs.restore(structuredClone(host.atvs.snapshot())); assert.equal(late.atvs.riddenBy('p1').id, ID);
a.atvs.getOff(ID, places.p1.x, places.p1.z, 1); flush(); delete places.p1; for (const q of [host, b, late]) assert.equal(q.atvs.all.get(ID).by, null);
// a friend borrows it, and its owner leaves: it stays until they get off
const at1 = host.atvs.all.get(ID); b.atvs.getOn(ID, at1.x, at1.z); flush(); assert.equal(at1.by, 'p2');
a.atvs.bring(a.atvs.placeNear(P.x, P.z, 0)); flush(); assert.equal(a.no.at(-1), 'ridden');
delete people.p1; tick(); assert.equal(b.atvs.all.size, 1);
b.atvs.getOff(ID, at1.x, at1.z, 0); flush(); tick(); for (const q of Object.values(people)) assert.equal(q.atvs.all.size, 0);
// someone leaves while riding: the seat is free again, and theirs goes with them
b.atvs.bring(b.atvs.placeNear(P.x, P.z, 0)); flush(); const mine = b.atvs.mine; host.atvs.getOn(mine.id, mine.x, mine.z); flush(); assert.equal(mine.by, 'host');
host.atvs.getOff(mine.id, mine.x, mine.z, 0); flush(); b.atvs.getOn(mine.id, mine.x, mine.z); flush(); delete people.p2; tick(); assert.equal(host.atvs.all.size, 0);
// nonsense from a guest is ignored
late.atvs.bring(late.atvs.placeNear(P.x, P.z, 0)); flush();
const was = JSON.stringify(host.atvs.snapshot()), L = late.atvs.mine.id;
for (const m of [null, {}, { t: 'bring' }, { t: 'bring', x: NaN, z: 0, rot: 0 }, { t: 'bring', x: 1e9, z: 0, rot: 0 }, { t: 'on', id: L }, { t: 'on', id: '__proto__', x: 0, z: 0 }, { t: 'off', id: L, x: 0, z: 0, rot: 0 }]) host.atvs.answer('p3', m);
flush(); assert.equal(JSON.stringify(host.atvs.snapshot()), was);
late.atvs.restore(null); assert.equal(late.atvs.all.size, 0);

console.log(`0 to ${mph(in4)} in 4 s, ${mph(TOP)} flat out, ${mph(uphill)} up 30 degrees, stops in ${stop.toFixed(0)} m, jumps ${high.toFixed(1)} m for ${air.toFixed(1)} s, paddles at ${mph(paddle)}.`);
console.log(`${runs} blind runs over the island: ${mph(sum / runs)} as the crow flies, ${mph(fastest)} at most, ${leaps} with a leap; ${us.toFixed(0)} µs a frame. PASS`);
