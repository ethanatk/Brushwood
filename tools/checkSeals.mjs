// Checks how the seals behave without the game, on the real island: that there are enough of them, each on a beach it can get off;
// that they mind how you come near; that they get away into the sea, come up to look, nearer for someone who keeps still, and haul out
// again; that they never swim through the land; and that friends see the same.
//   node tools/checkSeals.mjs            (add a part's name to run only that: made, homes, near, away, nosy, day, friends, rocks; and a number for other luck)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createIsland } from '../src/world/island.js';
import { ACT, ACTS, COATS, DIVE, KINDS, Seals, SIZE } from '../src/game/seals.js';
import { SeaLions } from '../src/game/seaLions.js';
import { ROCKS } from '../src/game/skerryHomes.js';

const only = process.argv[2], part = (name, fn) => { if (!only || only === name) { const t = performance.now(); fn(); console.log(`  (${name}: ${((performance.now() - t) / 1000).toFixed(1)} s)`); } };
const isl = createIsland(1701);
isl.useWater(isl.planWater());
let seed = Number(process.argv[3] ?? 7);
const rand = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const D = 1 / 30, mid = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : NaN; };
const person = (x, z, mode = 'walk', id = 'host') => ({ id, x, z, yaw: 0, mode, y: Math.max(isl.height(x, z), 0) + 1.7 });
function game(all, hour = 13, more = {}) {
  let ms = 0;
  return new Seals({ island: isl, people: () => all, rand, hour: () => hour, clock: () => (ms += 1e-6), net: { event() {} }, ...more });
}
const LAND = new Set(['rest', 'down', 'up']), dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

part('made', () => {
  const made = JSON.parse(readFileSync(new URL('../assets/models/seal.json', import.meta.url)));
  assert.deepEqual(SIZE, made.sizes); assert.deepEqual(COATS, made.coats); assert.deepEqual(Object.keys(made.clips), ACTS);
  assert.equal(DIVE.on, made.dive.on); assert.equal(DIVE.under, made.dive.under); assert(Math.abs((DIVE.down * 180) / Math.PI - made.dive.down) < 1e-9); assert.equal(DIVE.long, made.clips.dive.seconds);
});

const homes = [], took = [];
{ const g = game([]); for (let i = -14; i < 14; i++) for (let j = -14; j < 14; j++) { const t = performance.now(), h = g.home(i, j); took.push(performance.now() - t); if (h) homes.push(h); } }

part('homes', () => {
  const n = homes.flatMap((h) => h.seals), of = (k) => n.filter((q) => q.kind === k || q.coat === k).length;
  let shore = 0, nearIt = 0;
  for (let k = 0; k < 60000 && shore < 1500; k++) {
    const x = (rand() - 0.5) * 11000, z = (rand() - 0.5) * 11000, s = isl.sample(x, z);
    if (s.e < 2 || s.e > 25 || s.h > 5) continue;
    shore++; if (homes.some((h) => Math.hypot(h.at.x - x, h.at.z - z) < 400)) nearIt++;
  }
  took.sort((a, b) => a - b);
  console.log(`homes: ${homes.length} companies, ${n.length} seals (${[...KINDS, ...COATS].map((k) => `${of(k)} ${k}`).join(', ')}); from ${((100 * nearIt) / shore).toFixed(0)}% of the low shore one is within 400 m; a square takes at most ${took.at(-1).toFixed(1)} ms`);
  assert(homes.length > 20 && nearIt / shore > 0.5);
  for (const h of homes) for (const q of h.seals) {
    const s = isl.sample(q.x, q.z), y = s.h; assert(y > 0.35 && y < 1 && s.water.depth < -0.4);
    let sea = null; for (let m = 0; m < 16 && sea === null; m += 0.5) if (isl.height(q.x + h.out[0] * m, q.z + h.out[1] * m) < -0.42) sea = m;
    assert(sea !== null, 'one lies too far from the water');
  }
  const again = game([]);
  for (const h of homes.slice(0, 10)) assert.deepEqual(again.home(...h.key.split(',').map(Number)), h);
});

/** Somebody r m from where they lie, along the beach or behind it. */
function by(home, r, mode = 'walk') {
  const a0 = Math.atan2(-home.out[1], -home.out[0]);
  for (let k = 0; k < 14; k++) for (const s of [1, -1]) {
    const a = a0 + (mode === 'boat' ? Math.PI : 0) + s * (mode === 'boat' ? k * 0.1 : 1.45 - k * 0.12), x = home.at.x + Math.cos(a) * r, z = home.at.z + Math.sin(a) * r, q = isl.sample(x, z);
    if (mode === 'boat' ? q.h < -1 : q.h > 0.5 && q.h < 8 && q.water.depth < -0.2) return person(x, z, mode);
  }
  return null;
}
const on = (g) => g.seals.filter((d) => LAND.has(d.mood) && d.mood !== 'down');

/** Come at them from r m off. how(p, group, t, d): m/s now, straight at the nearest one ashore. */
function approach(home, how, { mode = 'walk', r = 80, long = 90 } = {}) {
  const p = by(home, r, mode);
  if (!p) return null;
  const s = game([p]);
  for (let i = 0; i < 60; i++) s.step(D);
  const g = s.groups.get(home.key);
  if (!g || on(g).length < 2) return null;
  const out = { look: null, first: null, bolt: null, least: 1e9, s, g, p };
  let d0 = null;
  for (let t = 0; t < long; t += D) {
    const land = on(g);
    if (!land.length) { out.bolt = d0; break; }
    const n = land.reduce((u, v) => (dist(u, p) < dist(v, p) ? u : v)), d = (d0 = dist(n, p)), v = how(p, g, t, d) * D;
    if (d > 0.5) { p.x += ((n.x - p.x) / d) * v; p.z += ((n.z - p.z) / d) * v; p.y = Math.max(isl.height(p.x, p.z), 0) + 1.7; }
    s.step(D);
    out.least = Math.min(out.least, d);
    if (g.worry > 0.2) out.look ??= d;
    if (g.seals.some((q) => q.mood === 'down' && q.fled)) out.first ??= d;
    if (g.worry >= 1) { out.bolt = d; break; }
  }
  return out;
}

part('near', () => {
  const tell = (name, runs) => {
    const s = runs.filter(Boolean), m = (k) => mid(s.map((r) => r[k]).filter((v) => v !== null)), b = s.filter((r) => r.bolt !== null).length;
    console.log(`near: ${name.padEnd(26)} look up at ${m('look').toFixed(0)} m, the first goes at ${m('first').toFixed(0)} m, all at ${m('bolt').toFixed(0)} m (${b} of ${s.length}), nearest ${m('least').toFixed(1)} m`);
    return { look: m('look'), bolt: m('bolt'), least: m('least'), often: b / s.length };
  };
  const walk = tell('walking straight at them', homes.map((h) => approach(h, () => 3.6)));
  const run = tell('running', homes.map((h) => approach(h, () => 6, { r: 110 })));
  const boat = tell('in a boat, motor on', homes.map((h) => approach(h, () => 6, { mode: 'boat', r: 105 })));
  const paddled = tell('in a canoe, paddling hard', homes.map((h) => approach(h, () => 2.6, { mode: 'canoe', r: 90 })));
  const easy = tell('in a canoe, easy strokes', homes.map((h) => approach(h, () => 1.4, { mode: 'canoe', r: 60, long: 120 })));
  const creep = tell('stopping when they look', homes.map((h) => approach(h, (p, g, t, d) => (g.worry < 0.15 && d > 9 ? 1.8 : 0), { long: 300 })));
  const sit = tell('sitting still, 20 m off', homes.map((h) => approach(h, () => 0, { r: 20, long: 200 })));
  assert(run.bolt > walk.bolt + 5 && boat.bolt > run.bolt && walk.look > walk.bolt + 8 && walk.often > 0.9);
  assert(creep.least < 13 && creep.least < walk.bolt - 1);
  assert(sit.often < 0.1);
  assert(paddled.bolt < boat.bolt / 2 && easy.least < 8 && (easy.often < 0.1 || easy.bolt < walk.bolt / 2));
});

/** Watch a company for so long, and see that nothing impossible happens. */
function watch(s, g, long, each = () => {}) {
  const was = g.seals.map((d) => ({ ...d })), bad = { fast: 0, land: 0, dry: 0, bed: 0, spin: 0 };
  for (let t = 0; t < long; t += D) {
    s.step(D);
    g.seals.forEach((d, k) => {
      const w = was[k], h = isl.height(d.x, d.z), m = dist(d, w);
      bad.fast = Math.max(bad.fast, m / D); bad.spin = Math.max(bad.spin, Math.abs(Math.atan2(Math.sin(d.yaw - w.yaw), Math.cos(d.yaw - w.yaw))) / D);
      assert(m < 0.2 && Math.abs(d.y - w.y) < 0.25, `one jumped from ${w.mood} to ${d.mood}: ${m.toFixed(2)} m, ${(d.y - w.y).toFixed(2)} m up`);
      if (LAND.has(d.mood)) { if (d.mood === 'rest') assert(h > 0.2); } else { if (h > -0.25) bad.land += D; if (d.mood !== 'hang' && d.y < h - 0.02) bad.bed += D; if (d.mood === 'hang' && h > -0.9) bad.dry += D; }
      Object.assign(w, { x: d.x, y: d.y, z: d.z, yaw: d.yaw, mood: d.mood });
    });
    each(t);
  }
  return bad;
}

part('away', () => {
  const gone = [], back = [], up = []; let n = 0, land = 0, dry = 0, bed = 0, fast = 0, all = 0;
  for (const home of homes.filter((_, k) => k % 2 === 0)) {
    const r = approach(home, () => 5, { r: 50 });
    if (r?.bolt == null) continue;
    n++;
    const { s, g, p } = r;
    let out = null, seen = null, again = null;
    const bad = watch(s, g, 420, (t) => {
      if (out === null && !g.seals.some((d) => LAND.has(d.mood))) out = t;
      if (out !== null && seen === null && g.seals.some((d) => d.mood === 'hang' && dist(d, p) < 60)) seen = t;
      if (t > 60 && t < 75) { p.x -= home.out[0] * 5 * D; p.z -= home.out[1] * 5 * D; }                    // and they go away again
      if (out !== null && again === null && g.seals.filter((d) => d.mood === 'rest').length >= 1) again = t;
    });
    if (out !== null) gone.push(out); if (seen !== null) up.push(seen); if (again !== null) back.push(again);
    land += bad.land; dry += bad.dry; bed += bad.bed; fast = Math.max(fast, bad.fast); all += g.seals.length * 420;
  }
  console.log(`away: ${n} companies put to flight; ${gone.length} all in the water, after ${mid(gone).toFixed(0)} s (at most ${Math.max(...gone).toFixed(0)}); a head up within 60 m of them after ${mid(up).toFixed(0)} s (${up.length}); the first ashore again after ${mid(back).toFixed(0)} s (${back.length} within 7 min); at most ${fast.toFixed(1)} m/s; of ${all.toFixed(0)} seal-seconds ${land.toFixed(1)} swimming on land, ${bed.toFixed(1)} in the bottom, ${dry.toFixed(1)} upright where it's too shallow`);
  assert(gone.length === n && up.length > n * 0.85 && back.length > n * 0.7 && land < all * 0.002 && dry < all * 0.01 && bed < all * 0.005 && fast < 4);
});

part('nosy', () => {
  // someone sitting at the water's edge, 30 m along from where they lie: how near do heads come up?
  const early = [], late = [], seen = [];
  for (const home of homes.filter((_, k) => k % 2 === 1)) {
    const p = by(home, 30); if (!p) continue;
    const s = game([p]); for (let i = 0; i < 40; i++) s.step(D); const g = s.groups.get(home.key); if (!g) continue;
    let a = 1e9, b = 1e9, up = 0;
    watch(s, g, 480, (t) => { for (const d of g.seals) if (d.mood === 'hang' && d.since > 1.5) { const m = dist(d, p); if (t < 90) a = Math.min(a, m); else if (t > 200) b = Math.min(b, m); if (m < 60) up += D; } });
    early.push(a); late.push(b); seen.push(up / 480);
  }
  console.log(`nosy: for someone sitting still by the water, a head comes up as near as ${mid(early).toFixed(0)} m in the first minute and a half, ${mid(late).toFixed(0)} m later on; heads within 60 m: ${mid(seen).toFixed(1)} on average`);
  if (only) console.log(early.map((v) => v.toFixed(0)).join(' '), '|', late.map((v) => v.toFixed(0)).join(' '), '|', seen.map((v) => v.toFixed(1)).join(' '));
  assert(mid(late) < 21 && mid(late) > 5);
});

part('day', () => {
  const row = [];
  for (const [h, more] of [[2], [7], [10], [13], [17], [21], [13, { rough: () => true }]]) {
    let land = 0, n = 0;
    for (const home of homes) { const p = person(home.at.x - home.out[0] * 90, home.at.z - home.out[1] * 90), s = game([p], h, more ?? {}); for (let i = 0; i < 12; i++) s.step(D); const g = s.groups.get(home.key); if (g) { n += g.seals.length; land += on(g).length; } }
    row.push([`${h}h${more ? ' in a storm' : ''}`, land / n]);
  }
  console.log(`day: ashore at ${row.map(([h, k]) => `${h} ${(100 * k).toFixed(0)}%`).join(', ')}`);
  assert(row[3][1] > 0.55 && row[0][1] < 0.5 && row.at(-1)[1] === 0);
});

part('friends', () => {
  const home = homes.find((h) => h.seals.length > 5), p = by(home, 45), s = game([p]), friend = game([]);
  let bytes = 0, off = 0, t = 0;
  for (let i = 0; i < 30 * 90; i++) {
    t += D; if (i > 600 && i < 900) { p.x += home.out[0] * 0; p.x += ((home.at.x - p.x) / dist(home.at, p)) * 4 * D; p.z += ((home.at.z - p.z) / dist(home.at, p)) * 4 * D; }
    s.step(D);
    if (i % 2) continue;
    const m = JSON.parse(JSON.stringify({ l: s.tell() })).l;
    bytes += JSON.stringify(m ?? '').length;
    if (rand() > 0.05) friend.hear(t, m);                    // (some are lost on the way)
    if (i > 60) for (const q of friend.where(true, t)) { const d = s.where(false).find((o) => o.id === q.id); assert(d && d.kind === q.kind && d.coat === q.coat); off = Math.max(off, Math.hypot(d.x - q.x, d.y - q.y, d.z - q.z)); }
  }
  console.log(`friends: ${friend.where(true, t).length} of ${s.where(false).length} seals, at most ${off.toFixed(2)} m from where they are; ${(bytes / 90 / 1000).toFixed(1)} KB/s`);
  assert(off < 1.2 && friend.where(true, t).length === s.where(false).length);
  for (const junk of [null, 3, [1, [1, 2]], [1, ['a', 99, 0, 0, 0, 0, 0]], [0, ['a', 1, null, 0, 0, 0, 1]], [0, ['a', 1, 0, 0, 0, 0, 77]]]) friend.hear(t, junk);
  s.restore(); assert.equal(s.where(false).length, 0);
});
// those on the skerries
const SPAN = 12, rocksOf = (g) => { const out = []; for (let i = -SPAN; i < SPAN; i++) for (let j = -SPAN; j < SPAN; j++) { const h = g.rock(i, j); if (h) out.push(h); } return out; };
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
part('rocks', () => {
  const rocks = rocksOf(game([])), n = rocks.flatMap((h) => h.seals);
  console.log(`rocks: ${rocks.length} skerries with ${rocks.map((h) => h.seals.length).join(', ')} seals, lying ${Math.min(...n.map((q) => isl.height(q.x, q.z))).toFixed(1)} to ${Math.max(...n.map((q) => isl.height(q.x, q.z))).toFixed(1)} m up`);
  assert(rocks.length >= 3); assert.deepEqual(rocksOf(game([])), rocks);
  // on this island and others: never with sea lions, on rock, in reach of the sea by ways they can go; and every skerry has one or the other
  for (const seed of [1701, 7, 42]) {
    const I = seed === 1701 ? isl : createIsland(seed), o = { island: I, people: () => [], net: { event() {} } }, g = new Seals(o), L = new SeaLions(o); let free = 0, used = 0;
    for (let i = -SPAN; i < SPAN; i++) for (let j = -SPAN; j < SPAN; j++) {
      if (!I.skerries.reefOf(i, j)) { assert(!g.rock(i, j)); continue; }
      const lions = L.home(i, j), h = g.rock(i, j);
      assert(!(lions && h), 'seals and sea lions on one rock'); if (!lions) { free++; if (h) used++; }
      if (!h) continue;
      assert(h.seals.length >= 3);
      for (const q of h.seals) {
        const y = I.height(q.x, q.z); assert(y > 0.35 && y < 2 && I.sample(q.x, q.z).skerry !== 0);
        for (const W of [q.calm, q.quick]) {
          assert(W.some((w) => I.height(...w) < -0.42), 'a way that ends dry');
          for (let k = 1; k < W.length; k++) { const m = Math.hypot(W[k][0] - W[k - 1][0], W[k][1] - W[k - 1][1]); const a = I.height(...W[k - 1]), b = I.height(...W[k]); assert(m < 1.6 && (k === 1 || b < -0.4 || Math.abs(b - a) / m < 0.5), `too steep: ${a.toFixed(2)} to ${b.toFixed(2)} in ${m.toFixed(2)}`); }
        }
        for (const p of h.seals) assert(p === q || far(p, q) > 1);
      }
    }
    console.log(`rocks: seed ${seed}: ${used} of the ${free} skerries without sea lions have seals`);
    assert(used >= free * 0.7);
  }
  const at = (h, r, mode, a) => person(h.at.x + Math.cos(a) * r, h.at.z + Math.sin(a) * r, mode);
  // come at them by water
  for (const [name, mode, v] of [['motorboat', 'boat', 6], ['canoe, paddling hard', 'canoe', 2.6], ['canoe, easy strokes', 'canoe', 1.3], ['swimming', 'swim', 1.1]]) {
    const look = [], bolt = [], least = [];
    for (const h of rocks) for (let k = 0; k < 6; k++) {
      const a = Math.atan2(h.out[1], h.out[0]) + (k - 2.5) * 0.5, p = at(h, 115, mode, a), g = game([p]); g.step(D); for (let i = 0; i < 60; i++) g.step(D);
      const G = g.groups.get(h.key); if (!G || on(G).length < 2) continue;
      let l = null, b = null, m = 0;
      for (let t = 0; t < 130 && b === null; t += D) {
        const land = on(G); if (!land.length) { b = m; break; }
        const n = land.reduce((u, w) => (far(u, p) < far(w, p) ? u : w)); m = far(n, p); if (m < 4 || (isl.height(p.x, p.z) > -0.6 && m < 30)) break;
        p.x += ((n.x - p.x) / m) * v * D; p.z += ((n.z - p.z) / m) * v * D; g.step(D);
        if (l === null && G.worry > 0.2) l = m; if (G.worry >= 1) b = m;
      }
      if (l !== null) look.push(l); if (b !== null) bolt.push(b); least.push(m);
    }
    console.log(`rocks: ${name}: heads up at ${mid(look).toFixed(0)} m, all go at ${mid(bolt).toFixed(0)} m (${bolt.length} of ${least.length}); nearest ${mid(least).toFixed(0)} m`);
    if (mode === 'boat') assert(bolt.length === least.length && mid(bolt) > 30);
  }
  // put to flight: into the sea, and back again; never through the rock, nor over it in the air, nor stuck
  const gone = [], back = []; let off = 0, land = 0, bed = 0, deepest = 0, fast = 0, walks = 0, all = 0, late = 0;
  for (const h of rocks) for (let k = 0; k < 4; k++) {
    const a = Math.atan2(h.out[1], h.out[0]) + (k - 1.5) * 0.8, p = at(h, 60, 'boat', a), g = game([p]); g.step(D); const G = g.groups.get(h.key); for (let i = 0; i < 20; i++) g.step(D);
    let out = null, first = null; const was = G.seals.map((d) => ({ ...d }));
    for (let t = 0; t < 1500; t += D) {
      if (t < 6) { p.x -= Math.cos(a) * 6 * D; p.z -= Math.sin(a) * 6 * D; } else if (t > 20 && t < 50) { p.x += Math.cos(a) * 6 * D; p.z += Math.sin(a) * 6 * D; }
      g.step(D);
      G.seals.forEach((d, n) => {
        const w = was[n], y = isl.height(d.x, d.z), m = far(d, w), ashore = LAND.has(d.mood); all += D;
        assert(m < 0.2 && Math.abs(d.y - w.y) < 0.25, `jumped, ${w.mood} to ${d.mood}: ${m.toFixed(2)}, from ${w.y.toFixed(2)} to ${d.y.toFixed(2)}, bed ${isl.height(w.x, w.z).toFixed(2)} to ${y.toFixed(2)}, speed ${d.speed.toFixed(2)}`); fast = Math.max(fast, m / D);
        if (ashore) { if (y > 0) { off = Math.max(off, Math.abs(d.y - y)); } if (d.mood !== 'rest') { walks++; if (d.t > 60) late++; } } else { if (y > -0.25) land += D; if (d.y < y - 0.02) { bed += D; deepest = Math.max(deepest, y - d.y); } }
        if (d.mood === 'rest') assert(far(d, d.spot) < 0.8, 'it lies somewhere else');
        Object.assign(w, { x: d.x, y: d.y, z: d.z, mood: d.mood });
      });
      if (out === null && !G.seals.some((d) => LAND.has(d.mood))) out = t; if (out !== null && first === null && G.seals.some((d) => d.mood === 'rest')) first = t;
    }
    if (out !== null) gone.push(out); if (first !== null) back.push(first);
  }
  console.log(`rocks: put to flight ${gone.length} times of ${rocks.length * 4}; all in after ${mid(gone).toFixed(0)} s (at most ${Math.max(...gone).toFixed(0)}); the first back up after ${(mid(back) / 60).toFixed(1)} min (${back.length}); at most ${fast.toFixed(1)} m/s; off the ground by at most ${off.toFixed(2)} m on the rock; swimming through rock ${((100 * (land + bed)) / all).toFixed(2)}% of the time, ${deepest.toFixed(2)} m deep at most; ${((100 * late) / walks).toFixed(1)}% of the climbing takes over a minute`);
  assert(gone.length === rocks.length * 4 && back.length > gone.length * 0.8 && off < 0.35 && late / walks < 0.03 && (land + bed) / all < 0.005);
  // friends, the panel, a storm
  const h = rocks[0], p = at(h, 80, 'boat', 1), g = game([p]); for (let i = 0; i < 9; i++) g.step(D);
  const f = game([]); f.hear(0, JSON.parse(JSON.stringify(g.tell()))); assert.equal(f.where(true, 0).filter((d) => d.id.startsWith('r')).length, h.seals.length);
  assert(g.homesNear(h.at.x, h.at.z, 300).some((q) => q.home.key === h.key));
  const s = game([p], 13, { rough: () => true }); for (let i = 0; i < 9; i++) s.step(D); assert(!s.groups.get(h.key).seals.some((d) => LAND.has(d.mood)));
  // looked over a little at a time
  const q = { ...p }, sl = new Seals({ island: createIsland(1701), people: () => [q], rand, hour: () => 13, net: { event() {} } }), ts = [];
  for (let i = 0; i < 400 && !sl.groups.has(h.key); i++) { const t = performance.now(); sl.gather(); ts.push(performance.now() - t); }
  assert(sl.groups.has(h.key)); console.log(`rocks: a skerry is looked over in ${ts.length} goes, ${Math.max(...ts.slice(8)).toFixed(0)} ms at most`);
});
console.log('ok');
