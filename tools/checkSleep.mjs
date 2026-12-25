// Checks sleeping without the game: only once everyone is in their bedroll, six hours, no more and no less; someone getting up,
// coming in or leaving; and everyone's fires and cooking the same afterwards.
//   node tools/checkSleep.mjs
import assert from 'node:assert/strict';
import { DOZE, HOURS, Sleep } from '../src/game/sleep.js';
import { Fires } from '../src/game/fires.js';
import { Cooking } from '../src/game/cooking.js';

const DAY = 24, people = {}, line = [], tents = new Set();
const flush = () => { while (line.length) line.shift()(); };
const parts = ['fires', 'cooking', 'sleep'];
function player(id) {
  const me = { id, hour: 22, day: 0, log: [], woke: 0 };
  const lineFor = (part) => ({
    request: (m) => line.push(() => people.host[part].answer(id, structuredClone(m))),
    event: (e, to = null) => { for (const q of to ? [people[to]] : Object.values(people)) { const c = structuredClone(e); if (q.id === 'host') q[part].apply(c); else line.push(() => { if (people[q.id] === q) q[part].apply(c); }); } },
  });
  const pack = { add: () => 0 };
  me.fires = new Fires({ island: {}, pack, people: () => [{ x: 0, z: 0 }], caves: () => null, net: lineFor('fires'), nearTent: () => false, spill() {} });
  me.cooking = new Cooking({ fires: me.fires, pack, net: lineFor('cooking'), spill() {} });
  me.sleep = new Sleep({
    net: lineFor('sleep'), me: () => id, here: () => Object.keys(people), bed: (who) => tents.has(who),
    pass: (hours) => { me.hour += hours; if (me.hour >= 24) { me.hour -= 24; me.day++; } for (const p of ['fires', 'cooking']) me[p].update((hours * DAY * 60) / 24, DAY, id === 'host'); },
  });
  me.sleep.onAsleep = (on) => me.log.push(on ? 'shut' : 'open');
  me.sleep.onWake = (h) => { me.woke += h; };
  return (people[id] = me);
}
/** s seconds of the host's time. */
const run = (s) => { for (let t = 0; t < s; t += 1 / 30) people.host.sleep.update(1 / 30, DAY, true); flush(); };
const each = (f) => Object.values(people).forEach(f);
const turn = (q, on) => { q.sleep.turn(on); flush(); };
const reset = () => each((q) => { q.hour = 22; q.day = 0; q.log = []; q.woke = 0; });

// alone
const host = player('host');
turn(host, true); run(10);
assert.equal(host.hour, 22, 'no tent, no bedroll');
tents.add('host');
run(10); assert.equal(host.hour, 22, 'a tent isn’t enough: you have to get into the bedroll');
turn(host, true); run(DOZE - 0.3);
assert(host.sleep.asleep && host.hour === 22, 'dark first');
run(0.5); assert.equal(host.hour, 4); assert.equal(host.day, 1); assert.equal(HOURS, 6);
run(20);
assert(!host.sleep.asleep && host.woke === 6 && host.sleep.ids.size === 0 && host.hour === 4, 'once, and out of bed again');
console.log('ok   alone: 22:00 to 4:00 the next day, once');

// three of them
const a = player('p1'), b = player('p2');
reset(); tents.add('p1');
turn(host, true); turn(a, true); run(30);
each((q) => { assert.equal(q.hour, 22); assert.deepEqual(q.sleep.waiting(), ['p2']); assert(!q.sleep.asleep); });
turn(b, true); run(5);
assert.equal(b.hour, 22, 'one of them has no tent');
tents.add('p2'); turn(b, true); run(DOZE + 5);
each((q) => { assert.equal(q.hour, 4); assert.equal(q.woke, 6); assert.deepEqual(q.log, ['shut', 'open']); assert.equal(q.sleep.ids.size, 0); });
console.log('ok   three: only when the last is in bed, and all together');

// up again before they're asleep, and somebody coming in just then
reset(); each((q) => q.sleep.turn(true)); flush(); run(1);
assert(a.sleep.asleep);
turn(a, false); run(20);
each((q) => { assert(!q.sleep.asleep); assert.equal(q.hour, 22); assert.deepEqual(q.sleep.waiting(), ['p1']); });
turn(a, true); run(1);
const late = player('p3'); late.sleep.restore(structuredClone(host.sleep.snapshot())); host.sleep.arrived(); flush(); run(20);
each((q) => { assert(!q.sleep.asleep); assert.equal(q.hour, 22); assert.deepEqual(q.sleep.waiting(), ['p3']); });
console.log('ok   called off when someone gets up, or comes into the game');

// the one they wait for leaves; one in bed leaves; a tent is taken from over someone
delete people.p3; host.sleep.departed('p3'); run(DOZE + 5);
each((q) => assert.equal(q.hour, 4));
reset(); turn(host, true); turn(a, true); delete people.p1; host.sleep.departed('p1'); flush(); run(10);
each((q) => { assert.equal(q.hour, 22); assert.deepEqual([...q.sleep.ids], ['host']); });
tents.delete('host'); run(1);
each((q) => assert.equal(q.sleep.ids.size, 0));
tents.add('host');
console.log('ok   leaving, and losing a tent');

// asleep already: too late to get up, or for a newcomer to stop it
reset(); turn(host, true); turn(b, true); run(DOZE + 0.5);
assert(host.sleep.asleep); turn(b, false); host.sleep.arrived(); run(10);
each((q) => { assert.equal(q.hour, 4); assert.equal(q.woke, 6); });

// fires and fish: one fire goes out on the way, a fish cooks and chars, another is left half done when its fire dies
reset();
each((q) => {
  q.fires.all = new Map([['f1', { id: 'f1', x: 0, y: 0, z: 0, rot: 0, fuel: 8, lit: true }], ['f2', { id: 'f2', x: 9, y: 0, z: 0, rot: 0, fuel: 0.7, lit: true }]]);
  q.cooking.all = new Map([['c1', { id: 'c1', fire: 'f1', spot: 0, item: 'trout', done: 0.2, left: 4, bones: 0 }], ['c2', { id: 'c2', fire: 'f2', spot: 0, item: 'trout', done: 0, left: 4, bones: 0 }], ['c3', { id: 'c3', fire: 'f1', spot: 1, item: 'trout', done: 2, left: 0, bones: 0 }]]);
});
turn(host, true); turn(b, true); run(DOZE + 5);
const now = (q) => ({ fires: [...q.fires.all.values()].map(({ id, fuel, lit }) => ({ id, lit, fuel: +fuel.toFixed(4) })), fish: [...q.cooking.all.values()].map(({ id, done }) => ({ id, done: +done.toFixed(4) })) });
assert.deepEqual(now(b), now(host));
const got = now(host);
assert(Math.abs(got.fires[0].fuel - 4) < 0.01 && got.fires[0].lit, 'six hours of fuel gone');
assert(!got.fires[1].lit && got.fish[1].done > 0.7 && got.fish[1].done < 1.5, 'out, with a fish left raw');
assert(got.fish[0].done > 5 && got.fish.length === 2, 'well done, and the old bones cleared away');
console.log('ok   fires and cooking the same for everyone:', JSON.stringify(got));
console.log('PASS');
