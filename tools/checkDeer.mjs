// Checks how the deer behave without the game, on the real island: that there are enough of them, each on fair ground; that
// they mind how you come near; that they get away and settle again; and that they never stand in a lake or a tree.
//   node tools/checkDeer.mjs            (add a part's name to run only that: homes, near, away, day, friends; and a number for other luck)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createIsland } from '../src/world/island.js';
import { TREE_CELL, treeAt, trunk } from '../src/world/trees.js';
import { ACT, Deer, KINDS, SIZE } from '../src/game/deer.js';

const only = process.argv[2], part = (name, fn) => { if (!only || only === name) { const t = performance.now(); fn(); console.log(`  (${name}: ${((performance.now() - t) / 1000).toFixed(1)} s)`); } };
const isl = createIsland(1701);
isl.useWater(isl.planWater());
let seed = Number(process.argv[3] ?? 7);
const rand = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const D = 1 / 30, mid = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : NaN; };
const person = (x, z, mode = 'walk', id = 'host') => ({ id, x, z, yaw: 0, mode, y: isl.height(x, z) + 1.7 });
function game(all, hour = 7, more = {}) {
  let ms = 0;
  const told = [], g = new Deer({ island: isl, people: () => all, rand, hour: () => hour, clock: () => (ms += 1e-6), net: { event: (m) => { told.push(m); g.apply(m); } }, ...more });
  return { g, told };
}
const made = JSON.parse(readFileSync(new URL('../assets/models/deer.json', import.meta.url)));
for (const k of KINDS) assert.equal(SIZE[k], made.sizes[k === 'antlers' ? 'buck' : k]);

const homes = [];
{ const { g } = game([]); for (let i = -14; i < 14; i++) for (let j = -14; j < 14; j++) { const h = g.home(i, j); if (h) homes.push(h); } }

part('homes', () => {
  let land = 0, nearIt = 0;
  for (let k = 0; k < 6000; k++) {
    const x = (rand() - 0.5) * 9000, z = (rand() - 0.5) * 9000, s = isl.sample(x, z);
    if (s.h < 2 || s.h > 250 || s.water.depth > 0) continue;
    land++; if (homes.some((h) => Math.hypot(h.feed.x - x, h.feed.z - z) < 300)) nearIt++;
  }
  const n = homes.flatMap((h) => h.deer), of = (k) => n.filter((q) => q === k).length;
  console.log(`homes: ${homes.length} bands, ${n.length} deer (${KINDS.map((k) => `${of(k)} ${k}`).join(', ')}); from ${((100 * nearIt) / land).toFixed(0)}% of the lowland one is within 300 m`);
  assert(homes.length > 40 && nearIt / land > 0.45);
  for (const h of homes) for (const q of [h.feed, h.bed]) { const s = isl.sample(q.x, q.z); assert(s.h > 2 && s.water.depth < -0.5); }
  const again = game([]).g;
  for (const h of homes.slice(0, 10)) assert.deepEqual(again.home(...h.key.split(',').map(Number)), h);
});

/** Come at a band from r m off. how(p, h, t, d): m/s now, straight at the nearest of them. */
function approach(home, how, { mode = 'walk', r = 90, long = 90, hour = 7, light = null } = {}) {
  const q = home.feed, a0 = rand() * 6.28;
  let p = null;
  for (let k = 0; k < 24 && !p; k++) { const a = a0 + k * 0.262, x = q.x + Math.cos(a) * r, z = q.z + Math.sin(a) * r, s = isl.sample(x, z); if (s.h > 2 && s.water.depth < -0.2 && Math.abs(s.h - isl.height(q.x, q.z)) < 14) p = person(x, z, mode); }
  if (!p) return null;
  const { g, told } = game([p], hour, hour > 21 ? { dark: () => true } : {});
  for (let i = 0; i < 60; i++) g.step(D);
  const h = g.herds.get(home.key);
  if (!h) return null;
  const first = {}, out = { look: null, shift: null, bolt: null, least: 1e9, h, g, told, p };
  for (let t = 0; t < long; t += D) {
    const n = h.deer.reduce((u, v) => (Math.hypot(u.x - p.x, u.z - p.z) < Math.hypot(v.x - p.x, v.z - p.z) ? u : v)), d = Math.hypot(n.x - p.x, n.z - p.z), v = how(p, h, t, d) * D;
    p.yaw = Math.atan2(p.x - n.x, p.z - n.z); if (light) p.light = [p.yaw, 0];
    if (d > 0.5) { p.x += ((n.x - p.x) / d) * v; p.z += ((n.z - p.z) / d) * v; p.y = isl.height(p.x, p.z) + 1.7; }
    g.step(D);
    out.least = Math.min(out.least, d);
    if (h.mood === 'watch') first.look ??= out.look = d;
    if (h.mood === 'shift') out.shift ??= d;
    if (h.mood === 'flee') { out.bolt = d; break; }
  }
  return out;
}

part('near', () => {
  const tell = (name, runs) => {
    const s = runs.filter(Boolean), m = (k) => mid(s.map((r) => r[k]).filter((v) => v !== null)), b = s.filter((r) => r.bolt !== null).length;
    console.log(`near: ${name.padEnd(28)} look up at ${m('look').toFixed(0)} m, bolt at ${m('bolt').toFixed(0)} m (${b} of ${s.length}), nearest ${m('least').toFixed(1)} m`);
    return { look: m('look'), bolt: m('bolt'), least: m('least'), often: b / s.length };
  };
  const some = homes.filter((_, k) => k % 2 === 0);
  const walk = tell('walking straight at them', some.map((h) => approach(h, () => 3.6)));
  const run = tell('running', some.map((h) => approach(h, () => 6, { r: 130 })));
  const atv = tell('on an ATV', some.map((h) => approach(h, () => 11, { mode: 'atv', r: 200 })));
  // a few steps while they feed, stock still while they look
  const easy = tell('in a canoe, easy strokes', some.map((h) => approach(h, () => 1.4, { mode: 'canoe', r: 60, long: 120 })));
  const creep = tell('stopping when they look', some.map((h) => approach(h, (p, b, t, d) => (b.mood === 'calm' && b.worry < 0.12 && d > 9 ? 3.6 : 0), { long: 300 })));
  const sit = tell('sitting still, 25 m off', some.map((h) => approach(h, () => 0, { r: 25, long: 200 })));
  const night = tell('by night, with a flashlight', some.map((h) => approach(h, () => 3.6, { hour: 22, light: true })));
  assert(run.bolt > walk.bolt + 8 && atv.bolt > run.bolt && walk.look > walk.bolt + 8 && walk.often > 0.9);
  assert(!(easy.bolt > walk.bolt / 2));
  assert(creep.least < 14 && creep.least < walk.bolt - 5);
  assert(sit.often < 0.15);
});

part('away', () => {
  let bad = 0, most = 0, took = [], calm = 0, n = 0, fast = 0, turned = 0, past = 1; const ends = [];
  for (const home of homes.filter((_, k) => k % 3 === 0)) {
    const r = approach(home, () => 6, { r: 60 });
    if (!r?.bolt) continue;
    n++;
    const { g, h, p } = r, was = h.deer.map((d) => ({ ...d }));
    assert(r.told.some((e) => e.t === 'snort'));
    let end = null, near0 = Math.min(...h.deer.map((d) => Math.hypot(d.x - p.x, d.z - p.z)));
    for (let t = 0; t < 240; t += D) {
      const t0 = performance.now(); g.step(D); took.push(performance.now() - t0);
      h.deer.forEach((d, k) => {
        const m = Math.hypot(d.x - was[k].x, d.z - was[k].z), s = isl.sample(d.x, d.z);
        fast = Math.max(fast, m / D); turned = Math.max(turned, Math.abs(Math.atan2(Math.sin(d.yaw - was[k].yaw), Math.cos(d.yaw - was[k].yaw))) / D);
        assert(m < 0.75, `one jumped ${m.toFixed(2)} m`);
        if (s.water.depth > 1.1 || s.h < 0) bad += D;
        const tr = treeAt(isl, Math.floor(d.x / TREE_CELL), Math.floor(d.z / TREE_CELL));
        if (tr) assert(Math.hypot(tr.x - d.x, tr.z - d.z) > trunk(tr) + 0.1);
        Object.assign(was[k], { x: d.x, z: d.z, yaw: d.yaw });
      });
      if (end === null) past = Math.min(past, Math.min(...h.deer.map((d) => Math.hypot(d.x - p.x, d.z - p.z))) / near0);
      if (end === null && h.mood !== 'flee') end = { t, d: Math.min(...h.deer.map((d) => Math.hypot(d.x - p.x, d.z - p.z))) };
    }
    if (end) ends.push(end);
    if (h.mood === 'calm') calm++;
    most = Math.max(most, ...h.deer.map((d) => Math.hypot(d.x - h.at.x, d.z - h.at.z)));
  }
  took.sort((a, b) => a - b);
  console.log(`away: ${n} put to flight; stopped after ${mid(ends.map((e) => e.t)).toFixed(0)} s, ${mid(ends.map((e) => e.d)).toFixed(0)} m off; ${calm} calm again within 4 min; at most ${fast.toFixed(1)} m/s; ${past.toFixed(2)} of the way off when nearest again; ${bad.toFixed(1)} deer-seconds in deep water; a step takes ${took[Math.floor(took.length * 0.5)].toFixed(3)} ms, at worst ${took[Math.floor(took.length * 0.999)].toFixed(2)}`);
  assert(ends.length === n && calm > n * 0.9 && bad < n); assert(past > 0.6, 'one ran by whoever it was running from');
});

part('day', () => {
  // nobody bothers them: from before dawn to after dusk, a minute of play to the hour
  const home = homes.find((h) => h.deer.length >= 3), p = person(home.feed.x + 120, home.feed.z), at = { h: 3.5 }, { g } = game([p], 0, { hour: () => at.h });
  const row = [];
  for (; at.h < 23; at.h += D / 60) {
    g.step(D);
    const h = g.herds.get(home.key);
    if (Math.abs((at.h * 2) % 1) < D / 30 && at.h % 1.5 < 0.02) row.push(`${at.h.toFixed(0)}h ${h.deer.map((d) => 'agmrbw'[d.act] + (d.speed > 0.1 ? '>' : '')).join('')} ${Math.min(...h.deer.map((d) => Math.hypot(d.x - home.feed.x, d.z - home.feed.z))).toFixed(0)}/${Math.min(...h.deer.map((d) => Math.hypot(d.x - home.bed.x, d.z - home.bed.z))).toFixed(0)}`);
  }
  console.log(`day: (what each does, m from the meadow / from bed; ${Math.hypot(home.feed.x - home.bed.x, home.feed.z - home.bed.z).toFixed(0)} m apart)\n     ${row.join('  ')}`);
});

part('friends', () => {
  const home = homes[5], p = person(home.feed.x + 60, home.feed.z), { g } = game([p]), friend = game([]).g;
  let bytes = 0, off = 0, t = 0;
  for (let i = 0; i < 30 * 60; i++) {
    t += D; if (i > 900) { p.x -= 4 * D; }
    g.step(D);
    if (i % 2) continue;
    const m = JSON.parse(JSON.stringify({ d: g.tell() })).d;
    bytes += JSON.stringify(m ?? '').length;
    if (rand() > 0.05) friend.hear(t, m);                    // (some are lost on the way)
    if (i > 60) for (const s of friend.where(true, t)) { const d = g.where(false).find((q) => q.id === s.id); if (d) off = Math.max(off, Math.hypot(d.x - s.x, d.z - s.z)); }
  }
  console.log(`friends: ${(bytes / 60 / 1000).toFixed(2)} KB/s for ${g.where(false).length} deer; never more than ${off.toFixed(2)} m out`);
  assert.equal(friend.where(true, t).length, g.where(false).length); assert(off < 2.5);
  g.herds.clear(); for (let i = 0; i < 16; i++) friend.hear((t += 1 / 15), g.tell());
  assert.equal(friend.where(true, t).length, 0);
});
void ACT;
