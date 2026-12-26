// Checks the vehicles without the game: how the ATV drives and the boat runs, on made-up ground and water and on the
// island, and the rules of their seats: the ATV's one, the boat's helm and two benches, the canoe's stern and bow.
//   node tools/checkVehicles.mjs
import assert from 'node:assert/strict';
import { createIsland } from '../src/world/island.js';
import { Vehicles } from '../src/game/vehicles.js';
import { Float, TOP as BOAT_TOP, unfit } from '../src/game/boat.js';
import { CANOE, Paddled, Paddler, oar, seems, unfit as unfitCanoe } from '../src/game/canoe.js';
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

// ------------------------------------------------------------ the boat, on water of any depth: h(x, z) is the bottom, the sea at 0
const bottom = (h) => ({ sample: (x, z) => ({ h: h(x, z), water: { depth: -1e9 } }), height: h });
const run = (f, s, input, dt = 1 / 60, each = () => {}) => { for (let t = 0; t < s; t += dt) { f.step(dt, input); each(f); } return f; };
const launch = (h, yaw = 0, solids = null) => new Float(bottom(h), { x: 0, z: 0, yaw }, solids);
const deep = () => -6;
let f = run(launch(deep), 5, { go: 1 }); const boat5 = f.speed;
let trimmed = 0; run(f, 25, { go: 1 }, 1 / 60, (q) => { trimmed = Math.max(trimmed, q.pitch); });
assert(Math.abs(f.speed - BOAT_TOP) < 0.4 && f.z < -150 && Math.abs(f.x) < 1e-6, `${f.speed}`);            // it faces -z
assert(trimmed > 0.02 && trimmed < 0.12 && Math.abs(f.y) < 0.1 && !f.aground);                                // bow up a little, afloat
run(f, 20, {}); const coasted = f.speed; assert(coasted < 1 && coasted >= 0);                                   // with the throttle closed it glides to a stop
run(f, 10, { go: -1 }); const astern = f.speed; assert(astern < -1 && astern > -5);
// turning: about its own length when slow, wider when fast, to the right with D, and it leans into the turn
const circle = (v) => { const q = launch(deep); q.v = [0, 0, -v]; q.speed = v; let lean = 0; run(q, 4, { go: v > 6 ? 1 : 0.3, turn: 1 }, 1 / 60, (p) => { lean = Math.min(lean, p.roll); }); return [q.speed / q.turning, lean, q]; };
const [slowR] = circle(2), [fastR, lean, rq] = circle(BOAT_TOP);
assert(rq.yaw < 0 && slowR > 3 && slowR < 12 && fastR > slowR && lean < -0.02, `${slowR} ${fastR} ${lean}`);
f = run(launch(deep), 3, { turn: 1, go: 0.5 }); assert(f.yaw < -0.3);                                           // from a standstill the thrust swings the stern round
// toward a beach: it runs aground in the shallows and stops short of dry land, and backs off again
const beach = (x, z) => -4 - z * 0.1;                                                                          // dry ground from z = -40
f = run(launch(beach), 30, { go: 1 });
assert(f.aground && Math.abs(f.speed) < 0.6 && f.z > -40 && beach(f.x, f.z) < 0, `${f.z} ${f.speed}`);
run(f, 12, { go: -1 }); assert(!f.aground && f.z > -34);
// a swell lifts it and lets it down, and it never sinks under it nor leaves it
{ let clock = 0, hi = -9, lo = 9; sea.level = (x, z) => 0.6 * Math.sin(z / 8 - clock);
  f = launch(deep); run(f, 15, { go: 0.4 }, 1 / 60, (q) => { clock += 1 / 60; hi = Math.max(hi, q.y); lo = Math.min(lo, q.y); assert(Math.abs(q.y - q.on.y) < 0.15); });
  sea.level = () => 0; assert(hi > 0.3 && lo < -0.3); }
// two frames at the same moment, and frame rate
f = run(launch(deep), 2, { go: 1 }); f.step(0, { go: 1 }); f.step(0.01, { go: 1 }); assert([f.x, f.y, f.z, f.yaw, f.pitch, f.roll].every(Number.isFinite));
const fat = (dt) => run(launch(deep), 8, { go: 1, turn: 0.4 }, dt);
assert(Math.hypot(fat(1 / 120).x - fat(1 / 20).x, fat(1 / 120).z - fat(1 / 20).z) < 3);
// into a post: it stops against it
{ const post = { update() {}, push(p, r) { const dx = p.x, dz = p.z + 40, k = Math.hypot(dx, dz), R = r + 0.4; if (k >= R) return false; p.x = (dx / k) * R; p.z = -40 + (dz / k) * R; return true; } };
  let nearest = 1e9; f = launch(deep, 0, post); run(f, 10, { go: 1 }, 1 / 60, (q) => { nearest = Math.min(nearest, Math.hypot(q.x, q.z + 40)); }); assert(f.bump > 3 && nearest > 0.9); }
// where it may be put
assert.equal(unfit(bottom(deep), 0, 0, 0), null); assert.equal(unfit(bottom(() => -0.2), 0, 0, 0), 'shallow'); assert.equal(unfit(bottom(() => 3), 0, 0, 0), 'shallow');

// ------------------------------------------------------------ the canoe: paddled, by one or by two
const paddles = (c, s, stern, bow = null, dt = 1 / 60, each = () => {}) => {
  c.ends ??= [new Paddler(1), new Paddler(-1)]; c.load = bow ? 2 : 1;
  for (let t = 0; t < s; t += dt) { c.ends[0].ask(...stern); c.ends[0].step(dt); if (bow) { c.ends[1].ask(...bow); c.ends[1].step(dt); } c.step(dt, c.ends[0], bow ? c.ends[1] : null); each(c); }
  return c;
};
const canoe = (h = deep, solids = null) => new Paddled(bottom(h), { x: 0, z: 0, yaw: 0 }, solids), GO = [1, 0], REST = [0, 0];
const pace = (c, ...who) => { paddles(c, 30, ...who); const z = c.z; paddles(c, 13.5, ...who); return Math.abs(c.z - z) / 13.5; };
const alone = pace(canoe(), GO), both = pace(canoe(), GO, GO), quiet = pace(canoe(), [1, 0, true]), backward = pace(canoe(), [-1, 0]);
assert(alone > 2.2 && alone < 2.8 && both > alone + 0.6 && both < 3.8 && quiet > 1 && quiet < 1.7 && backward > 1 && backward < alone);
{ // it goes by strokes, straight on, and glides
  let lo = 9, hi = 0; const c = paddles(canoe(), 20, GO); paddles(c, 5, GO, null, 1 / 60, (q) => { lo = Math.min(lo, q.speed); hi = Math.max(hi, q.speed); });
  assert(hi - lo > 0.15 && hi - lo < 0.9 && Math.abs(c.x) < 0.01);
  const z = c.z; paddles(c, 40, REST); assert(z - c.z > 10 && z - c.z < 22 && Math.abs(c.speed) < 0.05 && c.ends[0].dir === 0);
}
{ // turning: to the right with D, on the spot or under way, the paddle on the other side; a friend in the bow helps
  let c = paddles(canoe(), 4, [0, 1]); assert(c.yaw < -0.8 && Math.hypot(c.x, c.z) < 3 && c.ends[0].side === -1); const slow = c.yaw;
  c = paddles(canoe(), 4, [0, -1]); assert(Math.abs(c.yaw + slow) < 0.05 && c.ends[0].side === 1);
  c = paddles(canoe(), 4, [0, 1], [0, 1]); assert(c.yaw < slow * 1.2);
  c = paddles(canoe(), 4, REST, [1, 1]); assert(c.yaw < -0.2 && c.z < -2);                                      // the bow alone can take it along too
}
{ // it floats level to its waterline with two aboard, higher with one; goes where the boat can't, but not up the beach; and drifts with a current
  assert(Math.abs(paddles(canoe(), 4, REST, REST).y) < 0.02 && Math.abs(paddles(canoe(), 4, REST).y - 0.028) < 0.01);
  assert.equal(unfitCanoe(bottom(() => -0.3), 0, 0, 0), null); assert.equal(unfit(bottom(() => -0.3), 0, 0, 0), 'shallow'); assert.equal(unfitCanoe(bottom(() => -0.1), 0, 0, 0), 'shallow');
  const c = paddles(canoe((x, z) => -2 - z * 0.05), 60, GO, GO); assert(c.aground && bottom((x, z) => -2 - z * 0.05).height(c.x, c.z) < 0.1);
}
{ // frame rate, two frames at once, and a post in the way
  const end = (dt) => paddles(canoe(), 12, [1, 0.4], GO, dt), p = end(1 / 120), q = end(1 / 20); assert(Math.hypot(p.x - q.x, p.z - q.z) < 3);
  q.step(0, q.ends[0]); assert([q.x, q.y, q.z, q.yaw, q.pitch, q.roll].every(Number.isFinite));
  let nearest = 1e9; const post = { update() {}, push(o, r) { const dx = o.x, dz = o.z + 15, k = Math.hypot(dx, dz), R = r + 0.3; if (k >= R) return false; o.x = (dx / k) * R; o.z = -15 + (dz / k) * R; return true; } };
  paddles(canoe(deep, post), 20, GO, null, 1 / 60, (c) => { nearest = Math.min(nearest, Math.hypot(c.x, c.z + 15)); }); assert(nearest > 0.6);
}
// what's told of a paddle over the network is what a friend's shows; nonsense is a paddle at rest
for (const go of [-1, 0, 1]) for (const turn of [-1, 0, 1]) for (const easy of [false, true]) for (const side of [-1, 1]) {
  const p = new Paddler(side), q = new Paddler(-side); p.ask(go, turn, easy); assert(oar(p.told)); q.hear(JSON.parse(JSON.stringify(p.told)));
  assert.deepEqual(q.want, p.want); q.step(0.01); p.step(0.01); assert(q.dir === p.dir && q.side === p.side);
}
for (const bad of [0, 37, 2.5, NaN, 'x', null, undefined, [3]]) { const q = new Paddler(); q.hear(bad); q.step(0.1); assert(!oar(bad) && q.dir === 0); }
// the animals take easy strokes for someone sitting still, and hard ones for a slow walk; nobody else's pace is changed
assert(seems('canoe', quiet) < 0.5 && seems('bow', both) > 0.5 && seems('bow', both) < 1.45 && seems('boat', 9) === 9 && seems('walk', 2) === 2);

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

// all round the real island's sea and lakes, flat out and turning: never up on dry land, never nonsense
let boatRuns = 0, boatSum = 0;
for (let k = 0; boatRuns < 30; k++) {
  const x = (isl.hash(k, 1, 97) - 0.5) * 7000, z = (isl.hash(k, 2, 97) - 0.5) * 7000, rot = isl.hash(k, 3, 97) * 6.28;
  if (unfit(isl, x, z, rot)) continue;
  boatRuns++;
  const q = new Float(isl, { x, z, yaw: rot });
  for (let t = 0; t < 900; t++) {
    q.step(1 / 60, { go: 1, turn: Math.sin(t / 110 + k) * 0.6 });
    assert([q.x, q.y, q.z, q.yaw, q.pitch, q.roll].every(Number.isFinite) && Math.abs(q.pitch) < 0.6 && Math.abs(q.roll) < 0.6);
    assert(isl.height(q.x, q.z) < 0.6 || q.on.least > -0.6, `aground on land at ${q.x}, ${q.z}`);
  }
  boatSum += Math.hypot(q.x - x, q.z - z) / 15;
}

// and the canoe on every kind of water it can be put on, rivers among them
let canoeRuns = 0;
for (let k = 0; canoeRuns < 40; k++) {
  const x = (isl.hash(k, 1, 98) - 0.5) * 7000, z = (isl.hash(k, 2, 98) - 0.5) * 7000, yaw = isl.hash(k, 3, 98) * 6.28;
  if (unfitCanoe(isl, x, z, yaw)) continue;
  canoeRuns++;
  const q = new Paddled(isl, { x, z, yaw });
  paddles(q, 20, [1, Math.sign(Math.sin(k))], k % 2 ? GO : null, 1 / 60, () => {
    assert([q.x, q.y, q.z, q.yaw, q.pitch, q.roll].every(Number.isFinite) && Math.abs(q.pitch) < 0.6 && Math.abs(q.roll) <= 0.6);
    assert(isl.height(q.x, q.z) < 0.6 || q.on.least > -0.6, `the canoe is aground on land at ${q.x}, ${q.z}`);
  });
}

assert(sum / runs > 6 && fastest < 75);

// ------------------------------------------------------------ the seat
const line = [], people = {}, places = {};
const flush = () => { while (line.length) line.shift()(); };
function player(id) {
  const me = { id, no: [] };
  const deliver = (q, e) => (q.id === 'host' ? q.vs.apply(structuredClone(e)) : line.push(() => q.vs.apply(structuredClone(e))));
  me.vs = new Vehicles({
    island: isl, me: () => id, nameOf: (who) => (people[who] ? `name of ${who}` : undefined), here: (who) => !!people[who], driverAt: (who) => places[who] ?? null, others: () => [],
    net: { request: (m) => line.push(() => people.host.vs.answer(id, structuredClone(m))), event: (e, to = null) => (to ? [people[to]] : Object.values(people)).forEach((q) => q && deliver(q, e)) },
  });
  me.vs.onNo = (why) => me.no.push(why);
  return (people[id] = me);
}
const host = player('host'), a = player('p1'), b = player('p2');
const tick = () => { for (const q of Object.values(people)) q.vs.update(1 / 30, 6, q.id === 'host'); flush(); };
let P = null;
for (let k = 0; !P; k++) { const x = (isl.hash(k, 1, 95) - 0.5) * 5000, z = (isl.hash(k, 2, 95) - 0.5) * 5000; if (isl.height(x, z) > 5 && host.vs.placeNear(x, z, 0)) P = { x, z }; }
a.vs.bring(a.vs.placeNear(P.x, P.z, 0)); flush();
for (const q of [host, a, b]) assert.equal(q.vs.all.size, 1);
const it = a.vs.mine(), ID = it.id; assert(!b.vs.mine() && it.owner === 'p1');
a.vs.bring(a.vs.placeNear(P.x, P.z, 2)); flush(); assert.equal(a.vs.all.size, 1); assert.equal(a.vs.mine().id, ID);        // one each: it moves
b.vs.bring(it); flush(); assert.deepEqual(b.no, ['full']);                                                                     // not on top of another
a.vs.getOn(ID, it.x + 9, it.z); flush(); assert.equal(it.by, null);                                                             // too far off
a.vs.getOn(ID, it.x, it.z); b.vs.getOn(ID, it.x, it.z); flush();                                                              // both at once: the first has it
for (const q of [host, a, b]) assert.equal(q.vs.all.get(ID).by, 'p1');
assert.equal(b.no.at(-1), 'taken');
places.p1 = { x: it.x + 30, z: it.z + 5, yaw: 1 }; tick();
assert.equal(b.vs.all.get(ID).x, places.p1.x);
b.vs.getOff(ID, 0, 0, 0); flush(); assert.equal(host.vs.all.get(ID).by, 'p1');                                                // only the rider gets off it
a.vs.bring(a.vs.placeNear(P.x, P.z, 0)); flush(); assert.equal(a.no.at(-1), 'on');
const late = player('p3'); late.vs.restore(structuredClone(host.vs.snapshot())); assert.equal(late.vs.riddenBy('p1').id, ID);
a.vs.getOff(ID, places.p1.x, places.p1.z, 1); flush(); delete places.p1; for (const q of [host, b, late]) assert.equal(q.vs.all.get(ID).by, null);
// a friend borrows it, and its owner leaves: it stays until they get off
const at1 = host.vs.all.get(ID); b.vs.getOn(ID, at1.x, at1.z); flush(); assert.equal(at1.by, 'p2');
a.vs.bring(a.vs.placeNear(P.x, P.z, 0)); flush(); assert.equal(a.no.at(-1), 'ridden');
delete people.p1; tick(); assert.equal(b.vs.all.size, 1);
b.vs.getOff(ID, at1.x, at1.z, 0); flush(); tick(); for (const q of Object.values(people)) assert.equal(q.vs.all.size, 0);
// someone leaves while riding: the seat is free again, and theirs goes with them
b.vs.bring(b.vs.placeNear(P.x, P.z, 0)); flush(); const mine = b.vs.mine(); host.vs.getOn(mine.id, mine.x, mine.z); flush(); assert.equal(mine.by, 'host');
host.vs.getOff(mine.id, mine.x, mine.z, 0); flush(); b.vs.getOn(mine.id, mine.x, mine.z); flush(); delete people.p2; tick(); assert.equal(host.vs.all.size, 0);
// nonsense from a guest is ignored
late.vs.bring(late.vs.placeNear(P.x, P.z, 0)); flush();
const was = JSON.stringify(host.vs.snapshot()), L = late.vs.mine().id;
for (const m of [null, {}, { t: 'bring' }, { t: 'bring', x: NaN, z: 0, rot: 0 }, { t: 'bring', x: 1e9, z: 0, rot: 0 }, { t: 'on', id: L }, { t: 'on', id: '__proto__', x: 0, z: 0 }, { t: 'off', id: L, x: 0, z: 0, rot: 0 }]) host.vs.answer('p3', m);
flush(); assert.equal(JSON.stringify(host.vs.snapshot()), was);
late.vs.restore(null); assert.equal(late.vs.all.size, 0);

// ------------------------------------------------------------ the boat's three seats
{
  const host = player('host'), a = player('p1'), b = player('p2'), c = player('p3'), d = player('p4');
  let W = null;
  for (let k = 0; !W; k++) { const x = (isl.hash(k, 1, 99) - 0.5) * 7000, z = (isl.hash(k, 2, 99) - 0.5) * 7000; if (!host.vs.refuse('boat', x, z, 0)) W = { x, z }; }
  a.vs.bring({ kind: 'boat', x: W.x + 200, z: W.z, rot: 0 }); flush();                                   // on land, or wherever: only if it floats
  const dry = isl.height(W.x + 200, W.z) > 0.5; if (dry) assert.equal(a.no.at(-1), 'shallow');
  a.vs.bring({ kind: 'boat', ...W, rot: 0 }); flush();
  const boat = host.vs.all.get(a.vs.mine('boat').id), B = boat.id;
  assert(boat.kind === 'boat' && boat.crew.length === 2 && !a.vs.mine('atv'));
  b.vs.bring({ kind: 'boat', x: W.x + 1, z: W.z, rot: 0 }); flush(); assert.equal(b.no.at(-1), 'full');           // not on top of another
  a.vs.getOn(B, W.x + 1, W.z); b.vs.getOn(B, W.x, W.z + 1); c.vs.getOn(B, W.x - 1, W.z); d.vs.getOn(B, W.x, W.z); flush();
  for (const q of [host, a, b, c]) { const v = q.vs.all.get(B); assert.equal(v.by, 'p1'); assert.deepEqual(v.crew, ['p2', 'p3']); }
  assert.equal(d.no.at(-1), 'taken'); assert.deepEqual(b.vs.seatOf('p3').seat, 2);
  b.vs.takeHelm(B); flush(); assert.equal(boat.by, 'p1');                                                 // the helm isn't free
  host.vs.idle = (id) => id === 'p1';                                                                     // unless its driver is fishing: they change places
  c.vs.takeHelm(B); flush(); for (const q of [host, a, b, c]) { const v = q.vs.all.get(B); assert.equal(v.by, 'p3'); assert.deepEqual(v.crew, ['p2', 'p1']); }
  assert.equal(a.vs.seatOf('p1').seat, 2); host.vs.idle = () => true; a.vs.takeHelm(B); flush(); host.vs.idle = () => false;
  assert.equal(boat.by, 'p1'); assert.deepEqual(boat.crew, ['p2', 'p3']);
  a.vs.bring({ kind: 'boat', x: W.x + 30, z: W.z, rot: 0 }); flush(); assert.equal(a.no.at(-1), 'on');
  places.p1 = { x: W.x + 25, z: W.z + 5, yaw: 1 }; tick(); assert.equal(c.vs.all.get(B).x, places.p1.x);   // where its driver says it is
  a.vs.getOff(B, places.p1.x, places.p1.z, 1); flush(); delete places.p1;
  assert(boat.by === null && Math.abs(boat.x - W.x - 25) < 0.01 && boat.crew[0] === 'p2');
  c.vs.takeHelm(B); b.vs.takeHelm(B); flush();                                                            // the first to ask has it
  for (const q of [host, b, c]) { const v = q.vs.all.get(B); assert.equal(v.by, 'p3'); assert.deepEqual(v.crew, ['p2', null]); }
  a.vs.getOn(B, boat.x, boat.z); flush(); assert.deepEqual(boat.crew, ['p2', 'p1']);                        // its owner, on a bench in their own
  const later = player('p5'); later.vs.restore(structuredClone(host.vs.snapshot())); assert.deepEqual(later.vs.seatOf('p1'), { v: later.vs.all.get(B), seat: 2 });
  // the owner leaves while others are aboard: it stays till they're out; one at the helm leaves, and the helm is free
  delete people.p1; tick(); assert(host.vs.all.has(B) && boat.crew[1] === null);
  delete people.p3; tick(); assert(host.vs.all.has(B) && boat.by === null);
  b.vs.getOff(B, 0, 0, 0); flush(); tick(); assert(!host.vs.all.has(B));
  // the host's is kept with the island, with its kind
  host.vs.bring({ kind: 'boat', ...W, rot: 0.5 }); flush();
  const kept = host.vs.save(); assert(kept.length === 1 && kept[0].kind === 'boat');
  const back = player('p6'); back.vs.load([...kept, { id: 'a40', x: 1, z: 2, rot: 0, name: 'old' }, { id: 'a41', kind: 'boat', x: 1, z: 2, rot: 0 }]);
  assert.deepEqual([...back.vs.all.values()].map((v) => [v.kind, v.crew.length]), [['boat', 2], ['atv', 0]]);      // one of each, older ones without kind an ATV
}

// ------------------------------------------------------------ the canoe's two seats
{
  for (const k of Object.keys(people)) delete people[k];
  const host = player('host'), a = player('p1'), b = player('p2'), c = player('p3');
  let W = null;
  for (let k = 0; !W; k++) { const x = (isl.hash(k, 1, 96) - 0.5) * 7000, z = (isl.hash(k, 2, 96) - 0.5) * 7000; if (!host.vs.refuse('canoe', x, z, 0)) W = { x, z }; }
  a.vs.bring({ kind: 'canoe', ...W, rot: 0 }); flush();
  const it = host.vs.all.get(a.vs.mine('canoe').id); assert(it.kind === 'canoe' && it.crew.length === 1);
  for (const q of [a, b, c]) { q.vs.getOn(it.id, W.x, W.z); flush(); }
  assert(it.by === 'p1' && it.crew[0] === 'p2' && c.no.at(-1) === 'taken');
  host.vs.idle = () => true; b.vs.takeHelm(it.id); flush(); assert.equal(it.by, 'p1'); host.vs.idle = () => false;          // fishing in the stern isn't leaving it
  a.vs.getOff(it.id, W.x, W.z, 0); flush(); b.vs.takeHelm(it.id); flush(); assert(it.by === 'p2' && it.crew[0] === null);
  host.vs.bring({ kind: 'canoe', x: W.x + 6, z: W.z, rot: 0 }); flush();
  const mine = host.vs.mine('canoe'); if (mine) { const later = player('p9'); later.vs.load(host.vs.save()); assert.equal([...later.vs.all.values()][0].kind, 'canoe'); }
  assert.equal(CANOE.hull.length, 8);
}

console.log(`0 to ${mph(in4)} in 4 s, ${mph(TOP)} flat out, ${mph(uphill)} up 30 degrees, stops in ${stop.toFixed(0)} m, jumps ${high.toFixed(1)} m for ${air.toFixed(1)} s, paddles at ${mph(paddle)}.`);
console.log(`${runs} blind runs over the island: ${mph(sum / runs)} as the crow flies, ${mph(fastest)} at most, ${leaps} with a leap; ${us.toFixed(0)} µs a frame. PASS`);
console.log(`The boat: 0 to ${mph(boat5)} in 5 s, ${mph(BOAT_TOP)} flat out, ${mph(-astern)} astern; turns in ${slowR.toFixed(1)} m slow, ${fastR.toFixed(0)} m flat out; ${boatRuns} runs round the island at ${mph(boatSum / boatRuns)} as the crow flies. PASS`);
console.log(`The canoe: ${(alone * 2.237).toFixed(1)} mph alone, ${(both * 2.237).toFixed(1)} with two, ${(quiet * 2.237).toFixed(1)} on easy strokes, ${(backward * 2.237).toFixed(1)} back; ${canoeRuns} runs on the island's water. PASS`);
