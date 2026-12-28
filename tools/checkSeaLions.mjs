// Checks the skerries and the sea lions on them without the game, on the real island: that the rocks are low, bare and out at sea, and nothing else of the
// island has them; that each sea lion lies on ground that bears it, clear of the others, and has a way to the sea; that left alone they do
// all they can do and never walk in the sea, swim in the rock or lie in the air; how near they let you; that they get away and come back; and that friends see the same.
//   node tools/checkSeaLions.mjs            (add a part's name to run only that: made, rocks, homes, alone, near, away, day, friends)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createIsland, HALF } from '../src/world/island.js';
import { ACT, ACTS, CARRY, COATS, DROP, LONG, SeaLions, SIZE, TIPPED, UNDER, WEARS } from '../src/game/seaLions.js';

const only = process.argv[2], part = (name, fn) => { if (!only || only === name) { const t = performance.now(); fn(); console.log(`  (${name}: ${((performance.now() - t) / 1000).toFixed(1)} s)`); } };
const isl = createIsland(1701);
isl.useWater(isl.planWater());
let seed = 7;
const rand = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const D = 1 / 30, far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
function game(all, hour = 13, more = {}) { let ms = 0; return new SeaLions({ island: isl, people: () => all, rand, hour: () => hour, clock: () => (ms += 1e-6), net: { event() {} }, ...more }); }
const homes = []; { const g = game([]); for (let i = -9; i < 9; i++) for (let j = -9; j < 9; j++) { const h = g.home(i, j); if (h) homes.push(h); } }

part('made', () => {
  const made = JSON.parse(readFileSync(new URL('../assets/models/sealion.json', import.meta.url)));
  assert.deepEqual(SIZE, made.sizes); assert.deepEqual([...COATS].sort(), Object.keys(made.coats).sort()); assert.deepEqual(WEARS, made.wears); assert.deepEqual([...ACTS].sort(), Object.keys(made.clips).sort());
  for (const n in LONG) assert(Math.abs(LONG[n] - made.clips[n].seconds) < 1e-3, n);
  assert.deepEqual(CARRY.plunge, [made.ends.plunge.on, made.ends.plunge.up]); assert.deepEqual(CARRY.dive, [made.ends.dive.on, made.ends.dive.up]); assert.deepEqual(CARRY.surface, [-made.starts.surface.on, -made.starts.surface.up]);
  assert.equal(DROP, made.drop); assert.equal(UNDER, -made.ends.dive.up); assert(Math.abs((TIPPED * 180) / Math.PI - made.ends.dive.down) < 1e-9);
});

part('rocks', () => {
  for (const s of [1701, 7, 42, 99]) {
    const I = s === 1701 ? isl : createIsland(s), R = I.skerries.reefsIn(-HALF, -HALF, HALF, HALF), tops = [];
    let steep = 0;
    for (const r of R) {
      let top = -9;
      for (let x = -40; x <= 40; x += 1) for (let z = -40; z <= 40; z += 1) { const q = I.sample(r.x + x, r.z + z); if (q.skerry < 0.9) continue; top = Math.max(top, q.h); assert(q.turf < 0.05 && q.forest === 0, 'something grows on a skerry'); if (q.h > 4.6) steep++; }
      tops.push(top); assert(I.inland(r.x, r.z) < -60, 'a skerry on the shore'); assert(top > 0.8 && top < 4.6, `a skerry ${top.toFixed(1)} m high`);
    }
    console.log(`rocks: seed ${s} has ${R.length} reefs, their tops ${tops.map((t) => t.toFixed(1)).join(' ')} m`);
    assert(R.length >= 3 && R.length < 45);
  }
});

part('homes', () => {
  const n = homes.flatMap((h) => h.seals), of = (k) => n.filter((q) => q.kind === k).length;
  console.log(`homes: ${homes.length} skerries with ${homes.map((h) => h.seals.length).join(', ')}: ${of('bull')} bulls, ${of('cow')} females, ${of('young')} young; ${n.filter((q) => q.edge !== null).length} would plunge off an edge; the way to the sea takes ${median(n.map((q) => q.calm.length)) * 0.75} m or so`);
  assert(homes.length >= 3 && homes.length <= 9);
  for (const h of homes) for (const q of h.seals) {
    assert(isl.height(q.x, q.z) > 0.7, 'one lies in the swash');
    for (const W of [q.calm, q.quick]) for (let k = 1; k < W.length; k++) { const m = Math.hypot(W[k][0] - W[k - 1][0], W[k][1] - W[k - 1][1]); assert(m < (k === 1 ? 1.7 : 1.1) && Math.abs(Math.max(isl.height(...W[k]), -0.4) - Math.max(isl.height(...W[k - 1]), -0.4)) / Math.max(m, 0.4) < 0.7, 'a way over too steep a step'); }
  }
});

/** Lets them live, and looks out for what can't be. */
function watch(g, T, each = () => {}, all = []) {
  const why = {}, wrong = { dry: 0, bottom: 0, air: 0, fast: 0, over: 0 }, seen = {}, was = new Map(); let n = 0, worst = 0;
  for (let t = 0; t < T; t += D) {
    each(t); g.step(D);
    for (const G of g.groups.values()) for (const d of G.seals) {
      n++; seen[ACTS[d.act]] = (seen[ACTS[d.act]] ?? 0) + D;
      const deep = g.deep(d.x, d.z), h = isl.height(d.x, d.z), w = was.get(d.id);
      if (g.afloat(d) && !(deep > (d.out || d.mood === 'home' ? 0.12 : 0.5))) { wrong.dry++; const k = `${d.mood}${d.out ? ' out' : ''}`; why[k] = (why[k] ?? 0) + 1; }
      if (d.y < -0.6 && d.y < h - 0.35) wrong.bottom++;
      if (!g.afloat(d) && d.mood !== 'plunge' && d.y > h + 0.7) wrong.air++;
      if (w) { const v = Math.hypot(d.x - w.x, d.z - w.z) / D; worst = Math.max(worst, v); if (v > 6) wrong.fast++; }
      was.set(d.id, { x: d.x, z: d.z });
      if (d.mood === 'rest') for (const o of G.seals) if (o.id > d.id && o.mood === 'rest' && far(o, d) < 0.45 * (o.size + d.size)) wrong.over++;
    }
  }
  if (process.env.WHY) console.log(why);
  return { wrong, seen, n, worst };
}
const P = (x, z, mode, y = 1.2) => ({ id: 'host', x, z, y, yaw: 0, mode });

part('alone', () => {
  const total = {}, wrong = {}; let n = 0, worst = 0;
  for (const h of homes) { const p = P(h.at.x + 300, h.at.z, 'boat', 40), g = game([p]), r = watch(g, 900); n += r.n; worst = Math.max(worst, r.worst); for (const k in r.seen) total[k] = (total[k] ?? 0) + r.seen[k]; for (const k in r.wrong) wrong[k] = (wrong[k] ?? 0) + r.wrong[k]; }
  const sum = Object.values(total).reduce((a, b) => a + b, 0);
  console.log(`alone: ${Object.entries(total).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${((v / sum) * 100).toFixed(1)}%`).join(', ')}; at most ${worst.toFixed(1)} m/s; of ${n} moments afloat on the rock ${wrong.dry}, in the bottom ${wrong.bottom}, in the air ${wrong.air}, too fast ${wrong.fast}, on one another ${wrong.over}`);
  for (const k in wrong) assert(wrong[k] < n * 0.001, `they ${k}`);
  for (const a of ['sleep', 'side', 'doze', 'prop', 'preen', 'roar', 'threat', 'grumble', 'walk', 'climb', 'rise', 'lie', 'bob', 'cruise', 'swim', 'dive', 'surface']) assert(total[a] > 0, `never seen: ${a}`);
});

part('near', () => {
  const say = []; let boat = [];
  for (const [mode, v, y] of [['canoe', 0.9, 1], ['canoe', 2.6, 1], ['boat', 9, 1.6], ['swim', 1.1, 0.2]]) {
    const heads = [], first = [], every = [];
    for (const h of homes) {
      const [ox, oz] = h.out, p = P(h.at.x + ox * 150, h.at.z + oz * 150, mode, y), g = game([p]); for (let k = 0; k < 9; k++) g.step(0.2);
      const G = [...g.groups.values()][0]; if (!G) continue; const ashore = G.seals.filter((d) => g.lying(d)).length; if (!ashore) continue;
      let a = null, b = null, c = null, near = 0;
      for (let t = 0; t < 400 && c === null; t += D) {
        near = Math.min(...G.seals.map((d) => far(d.spot, p))); if (near < 3 || far(p, h.at) < 8) break;
        p.x -= ox * v * D; p.z -= oz * v * D; g.step(D);
        if (a === null && G.worry > 0.2) a = near; if (b === null && G.seals.some((d) => d.fled)) b = near; if (G.worry >= 1) c = near;
      }
      if (a !== null) heads.push(a); if (b !== null) first.push(b); if (c !== null) every.push(c);
    }
    const m = (a) => (a.length ? `${median(a).toFixed(0)} m` : 'never');
    say.push(`${mode} at ${v} m/s: heads up at ${m(heads)}, the first goes at ${m(first)}, all at ${m(every)}`);
    if (mode === 'boat') boat = every;
  }
  console.log(`near: ${say.join('; ')}`);
  assert(median(boat) > 25 && median(boat) < 90, 'a boat');
});

part('away', () => {
  const secs = [], back = [], acts = {}, wrong = {}; let n = 0, look = 0;
  for (const h of homes) {
    const [ox, oz] = h.out, p = P(h.at.x + ox * 28, h.at.z + oz * 28, 'boat', 1.6), g = game([p]); for (let k = 0; k < 9; k++) g.step(0.2); const G = [...g.groups.values()][0]; let all = null, on = null, up = false;
    const r = watch(g, 560, (t) => {
      if (t > 1 && t < 4) { p.x += ox * 6 * D; p.z += oz * 6 * D; G.worry = 1; }
      if (t > 60) { p.x = h.at.x + 320; p.z = h.at.z; }
      const land = G.seals.filter((d) => g.lying(d) || d.mood === 'go').length;
      if (all === null && t > 2 && !land) all = t; if (all !== null && t < 60 && G.seals.some((d) => d.mood === 'hang' && far(d, p) < 80)) up = true;
      if (all !== null && on === null && G.seals.some((d) => d.mood === 'rest')) on = t;
    });
    if (up) look++; assert(all !== null, 'some never got away'); secs.push(all); if (on !== null) back.push(on); n += r.n; for (const k in r.seen) acts[k] = 1; for (const k in r.wrong) wrong[k] = (wrong[k] ?? 0) + r.wrong[k];
  }
  console.log(`away: all in the sea after ${secs.map((s) => s.toFixed(0)).join(', ')} s; heads up looking back within a minute at ${look} of ${homes.length}; the first on the rock again after ${back.map((s) => s.toFixed(0)).join(', ')} s; of ${n} moments wrong: ${JSON.stringify(wrong)}`);
  assert(Math.max(...secs) < 45 && back.length === homes.length); for (const k in wrong) assert(wrong[k] < n * 0.002, `they ${k}`);
  for (const a of ['hurry', 'plunge', 'porpoise', 'slide']) assert(acts[a], `never seen: ${a}`);
});

part('day', () => {
  const say = [];
  for (const [hour, rough] of [[2], [8], [13], [18], [13, true]]) { let on = 0, n = 0; for (const h of homes) { const g = game([P(h.at.x + 300, h.at.z, 'boat', 40)], hour, { rough: () => !!rough }); for (let k = 0; k < 9; k++) g.step(0.02 + 0.2 * (k < 8)); for (const G of g.groups.values()) for (const d of G.seals) { n++; if (g.lying(d)) on++; } } say.push(`${hour}h${rough ? ' in a storm' : ''} ${Math.round((on / n) * 100)}%`); if (rough) assert.equal(on, 0); }
  console.log(`day: on the rock at ${say.join(', ')}`);
});

part('friends', () => {
  const h = homes[0], g = game([P(h.at.x + 120, h.at.z, 'boat', 5)]), f = game([]); let bytes = 0, off = 0, n = 0;
  for (let k = 0; k < 900; k++) { g.step(D); if (k % 2 === 0) { const s = g.tell(); if (s) { bytes += JSON.stringify(s).length; f.hear(k * D, JSON.parse(JSON.stringify(s))); } } }
  const A = g.where(false), B = new Map(f.where(true, 900 * D).map((d) => [d.id, d]));
  for (const d of A) { const o = B.get(d.id); if (!o) continue; n++; off = Math.max(off, far(o, d)); assert.equal(o.kind, d.kind); assert.equal(o.coat, d.coat); }
  console.log(`friends: ${n} of ${A.length}, at most ${off.toFixed(2)} m from where they are; ${(bytes / 30 / 1024).toFixed(1)} KB/s`);
  assert.equal(n, A.length); assert(off < 1);
});
console.log('ok');
