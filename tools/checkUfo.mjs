// Checks the UFO without the game, on the real island: that it comes only on clear nights and very seldom, that its light can be
// seen from where the players are, that it takes Bigfoot from open ground in plain sight of someone, and that he's himself again after.
//   node tools/checkUfo.mjs            (add a part's name to run only that: sky, take, scared, rarity, friends; and a number for other luck.
//   The parts do not depend on each other, so they can be run side by side)
import assert from 'node:assert/strict';
import { createIsland } from '../src/world/island.js';
import { TREE_CELL, treeAt, trunk } from '../src/world/trees.js';
import { ACT, Bigfoot } from '../src/game/bigfoot.js';
import { HOVER, Ufo } from '../src/game/ufo.js';
import { Solids } from '../src/game/solids.js';

const only = process.argv[2], part = (name, fn) => { if (!only || only === name) { const t = performance.now(); fn(); console.log(`  (${name}: ${((performance.now() - t) / 1000).toFixed(1)} s)`); } };
const isl = createIsland(1701);
isl.useWater(isl.planWater());
let seed = Number(process.argv[3] ?? 7);
const rand = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const trunks = () => { const s = Object.create(Solids.prototype); return Object.assign(s, { near: [], at: { x: 1e9, z: 0 }, age: 0, gather(x, z) {
  this.at = { x, z }; this.near = [];
  const i0 = Math.floor(x / TREE_CELL), j0 = Math.floor(z / TREE_CELL);
  for (let i = i0 - 2; i <= i0 + 2; i++) for (let j = j0 - 2; j <= j0 + 2; j++) { const t = treeAt(isl, i, j); if (t) this.near.push({ x: t.x, z: t.z, r: trunk(t) }); }
} }); };
const person = (x, z, yaw = 0, mode = 'walk', id = 'host') => ({ id, x, z, yaw, mode, y: isl.height(x, z) + 1.7 });
const NIGHT = { dark: true, left: Infinity, long: Infinity };
function game(all, night = () => NIGHT) {
  const told = [], hear = (o) => ({ event: (m) => { told.push(m); o().apply(m); } });
  const b = new Bigfoot({ island: isl, people: () => all, rand, net: hear(() => b) });
  const u = new Ufo({ island: isl, people: () => all, rand, bigfoot: b, night, net: hear(() => u) });
  b.solids = trunks(); b.search = 1.2;
  return { b, u, told, step: (dt) => { b.step(dt); u.step(dt, true); } };
}
const D = 1 / 30;

// where people are likely to be: walkable land, some of it by meadows
const spots = [];
while (spots.length < 60) {
  const x = (rand() - 0.5) * 6400, z = (rand() - 0.5) * 6400, s = isl.sample(x, z);
  if (s.h > 2 && s.h < 260 && s.water.depth < -1 && s.forest < 0.6) spots.push({ x, z });
}

/** How far off the middle of p's sight something is, across and up (rad), and whether a hill hides it. */
const looks = (p, a) => {
  const dx = a.x - p.x, dz = a.z - p.z, d = Math.hypot(dx, dz), up = Math.atan2(a.y - p.y, d), off = Math.atan2(p.x - a.x, p.z - a.z) - p.yaw;
  let hid = false;
  for (let s = 20; s < d && !hid; s *= 1.1) hid = isl.height(p.x + (dx * s) / d, p.z + (dz * s) / d) > p.y + Math.tan(up) * s;
  return { off: Math.abs(Math.atan2(Math.sin(off), Math.cos(off))), up, d, hid };
};
const onScreen = (l) => !l.hid && l.off < 0.82 && l.up < 0.54;      // looking level, 16:9

part('sky', () => {
  let shown = 0, n = 0, time = [], fast = [], darts = 0;
  for (const s of spots) for (let k = 0; k < 4; k++) {
    const p = person(s.x, s.z, rand() * 6.28), { u, told, step } = game([p]);
    u.begin('pass');
    const f = told.find((m) => m.t === 'fly'); assert(f && !f.stay);
    if (f.way.length > 2) darts++;
    let on = 0, t = 0, last = null;
    for (; u.plan && t < 20; t += D) {
      const a = u.place(); if (a) { const l = looks(p, a); if (onScreen(l) && a.bright > 0.3) on += D; assert(l.d > 1500, `${l.d}`); if (last) fast.push(Math.hypot(a.x - last.x, a.z - last.z) / l.d / D); last = a; }
      step(D);
    }
    assert(!u.plan && !u.fly && t < 13, 'still there');
    n++; time.push(t); if (on > 1) shown++;
  }
  fast.sort((a, b) => a - b);
  console.log(`${n} lights: over in ${Math.min(...time).toFixed(0)} to ${Math.max(...time).toFixed(0)} s, ${Math.round((fast[fast.length >> 1] * 180) / Math.PI)} degrees a second, ${darts} stopped and darted off; ${shown} of them on the screen of someone standing still and looking ahead`);
  assert(shown > n * 0.35 && shown < n * 0.95);
});

part('take', () => {
  let took = 0, tries = 0, dist = [], long = [], walked = [], view = 0;
  for (const s of spots) {
    const p = person(s.x, s.z, rand() * 6.28), { b, u, told, step } = game([p]);
    b.anger = 0.3; b.wait = 5000;
    u.begin('take'); tries++;
    let t = 0;
    for (; t < 5 && !b.at; t += D) step(D);
    if (!b.at) continue;
    const site = b.plan.site, g = isl.sample(site.x, site.z), start = { ...b.at };
    assert(g.forest <= 0.15 && g.water.depth < 0, 'not in the open');
    let high = 0, off = 0, beams = 0, w = 0, seen = 0, up = 0, lastY = null;
    for (; t < 150 && u.plan; t += D) {
      step(D);
      if (u.plan?.phase === 'lure') w += D;
      if (b.at && u.beam) {
        const ship = u.place(); beams += D;
        if (u.beam.t > 1.5) off = Math.max(off, Math.hypot(ship.x - b.at.x, ship.z - b.at.z));
        high = Math.max(high, b.at.y - isl.height(b.at.x, b.at.z));
        if (u.beam.t > 1.5) assert(b.act === ACT.lifted);
        if (lastY !== null) up = Math.max(up, (b.at.y - lastY) / D); lastY = b.at.y;
        const l = looks(p, { x: b.at.x, y: b.at.y + 1.5, z: b.at.z }); if (!l.hid) seen += D;
      }
    }
    assert(!u.plan && !u.fly && !u.beam && !b.at && !b.plan, 'something left behind');
    assert(told.filter((m) => m.t === 'beam').length === 2 && high > HOVER && off < 0.05 && up < 6, `${high} ${off} ${up}`);
    assert(b.anger === 0 && b.wait > 0);
    took++; dist.push(Math.hypot(site.x - p.x, site.z - p.z)); long.push(t); walked.push(Math.hypot(site.x - start.x, site.z - start.z)); if (seen > beams * 0.95) view++;
  }
  dist.sort((a, b) => a - b); long.sort((a, b) => a - b);
  console.log(`taken at ${took} of ${tries} places, ${dist[0].toFixed(0)} to ${dist.at(-1).toFixed(0)} m off, after walking ${Math.min(...walked).toFixed(0)} to ${Math.max(...walked).toFixed(0)} m; ${long[0].toFixed(0)} to ${long.at(-1).toFixed(0)} s from first to last; no hill in the way in ${view}`);
  assert(took > tries * 0.3 && view > took * 0.9 && long.at(-1) < 90);
});

part('scared', () => {
  let fled = 0, came = 0;
  for (const s of spots) {
    // go after him before the beam and he's off, and the saucer leaves without him
    const p = person(s.x, s.z, rand() * 6.28), { b, u, told, step } = game([p]);
    b.anger = 0.3; b.wait = 5000; u.begin('take');
    let t = 0;
    for (; t < 5 && !b.at; t += D) step(D);
    if (!b.at) continue;
    for (; t < 200 && (u.plan || b.plan); t += D) {
      if (b.at && !u.beam && b.plan.phase !== 'go') { p.yaw = Math.atan2(p.x - b.at.x, p.z - b.at.z); p.x -= Math.sin(p.yaw) * 9 * D; p.z -= Math.cos(p.yaw) * 9 * D; p.y = isl.height(p.x, p.z) + 1.7; }
      step(D);
    }
    assert(!u.plan && !b.plan && !u.fly);
    if (told.some((m) => m.t === 'beam')) continue;
    fled++; if (told.some((m) => m.t === 'fly')) came++;
    assert(b.wait === 5000 && b.anger > 0.29, 'his own time was lost');
  }
  console.log(`gone after: ${fled} times he got away, and ${came} of those times the saucer had come for nothing`);
  assert(fled > 3);
});

part('rarity', () => {
  // hundreds of hours with the clock running, on foot, looking about
  let hour = 12, clear = true, hours = 0, passes = 0, seen = 0, takes = 0, byDay = 0, gave = 0;
  const night = () => { const h = (hour + 4.8) % 24, a = 15; return { dark: h < 9.6 && clear, left: (9.6 - h) * a, long: 9.6 * a }; };        // 6 minutes a day
  const p = person(spots[0].x, spots[0].z), { b, u, told } = game([p], night);
  b.update = () => {}; b.search = 0.05; let k = 0, on = 0;
  const until = performance.now() + 25000;
  while (hours < 4000 && performance.now() < until) {
    const dt = u.plan ? (u.plan.phase === 'lure' ? 1 / 10 : 1 / 15) : 1;
    hour = (hour + dt / 15) % 24; hours += dt / 3600;
    if (rand() < dt / 900) clear = rand() < 0.7;
    if (!b.at && !u.fly && rand() < dt / 200) { const s = spots[k++ % spots.length]; Object.assign(p, person(s.x, s.z)); }
    if (rand() < dt / 4) p.yaw = rand() * 6.28;
    const n = told.length;
    b.step(dt); u.stepped = -1e9; u.update(dt, 6, true);
    for (const m of told.slice(n)) {
      if (m.t === 'fly' && !m.stay && u.plan?.kind === 'pass') { passes++; on = 0; if (!night().dark) byDay++; }
      if (m.t === 'beam' && m.at) { takes++; }
      if (m.t === 'fly' && !m.stay && u.plan?.kind === 'take') gave++;
    }
    if (u.fly && u.plan?.kind === 'pass') { const a = u.place(); if (onScreen(looks(p, a)) && a.bright > 0.3) { if (on < 1 && on + dt >= 1) seen++; on += dt; } }
    told.length = 0;
  }
  console.log(`${hours.toFixed(0)} hours of play at 6 minutes a day: a light every ${(hours / passes).toFixed(1)} h, on the screen once in ${(hours / seen).toFixed(1)} h; Bigfoot taken ${takes} times, once in ${(hours / Math.max(takes, 1)).toFixed(0)} h`);
  assert(byDay === 0 && hours / seen > 2 && hours / seen < 7);
  assert(takes > 3 && hours / takes > 12 && hours / takes < 60);
});

part('friends', () => {
  // by day, or under cloud, its time stands still
  const p = person(spots[0].x, spots[0].z);
  let dark = false; const { b, u, told, step } = game([p], () => ({ ...NIGHT, dark }));
  u.wait = 30; u.kind = null; for (let i = 0; i < 100; i++) u.update(1, 6, true); assert(u.wait === 30 && !told.length);
  dark = true; b.still = 200; u.update(1, 6, true); assert(u.wait === 30); b.still = 0;
  // someone who joins in the middle of it sees it where the host does; and so does one who was there from the start
  u.begin('pass'); const early = game([p]).u; early.apply(JSON.parse(JSON.stringify(told.find((m) => m.t === 'fly'))));
  for (let i = 0; i < 40; i++) { step(D); early.step(D, false); }
  const late = game([p]).u; late.restore(JSON.parse(JSON.stringify(u.snapshot()))); step(D); early.step(D, false); late.step(D, false);
  for (const o of [early, late]) assert(Math.hypot(o.place().x - u.place().x, o.place().y - u.place().y) < 0.1);
  late.restore(null); assert(!late.place() && !late.snapshot());
  // kept with the island; nonsense isn't; trying it out leaves no mark on it or on him
  u.drop(); u.wait = 777; u.kind = null; const was = JSON.stringify([u.save(), b.save()]);
  u.call('pass'); step(D); assert(u.fly); assert.equal(JSON.stringify([u.save(), b.save()]), was);
  u.call('take'); for (let i = 0; i < 60; i++) step(D); assert(b.plan); u.call('pass'); assert(!b.plan); u.drop();
  assert.equal(JSON.stringify([u.save(), b.save()]), was);
  const c = game([p]).u; c.load(JSON.parse(JSON.stringify(u.save()))); assert(c.wait === 777);
  c.load(null); c.load({ wait: 'x' }); c.load({ wait: NaN }); assert(c.wait === 777);
  // off to someone else's game in the middle of it
  u.call('take'); for (let i = 0; i < 60; i++) step(D); b.restore({}); u.restore(null); step(D); assert(!u.plan && !b.plan && !u.fly); assert.equal(JSON.stringify([u.save(), b.save()]), was);
});
console.log('PASS');
