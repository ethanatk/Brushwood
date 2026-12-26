// Checks how the red squirrels live without the game, on the real island: that the game knows the clips as Blender made them; that there are enough of them; that
// they never jump, sink into a trunk or go through a tree, whatever way they take; how near they let people come, and that whoever they scold can see who it is; that
// they're in by night and out again by day; and that friends are told.
//   node tools/checkSquirrels.mjs         (add a part's name to run only that: clips, bark, homes, days, near, night, friends; and a number for other luck)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createIsland } from '../src/world/island.js';
import { barkAt, barkCurve, barkWay, clearance, seenFrom, topOf } from '../src/game/bark.js';
import { ACT, BARKS, SQUIRREL as K, Squirrels } from '../src/game/squirrels.js';

const only = process.argv[2], part = (name, fn) => { if (!only || only === name) { const t = performance.now(); fn(); console.log(`  (${name}: ${((performance.now() - t) / 1000).toFixed(1)} s)`); } };
const isl = createIsland(1701);
isl.useWater(isl.planWater());
let seed = Number(process.argv[3] ?? 7);
const rand = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const D = 1 / 30, mid = (a, q = 0.5) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(Math.floor(s.length * q), s.length - 1)] : NaN; }, pct = (a, b) => `${((100 * a) / Math.max(b, 1)).toFixed(0)}%`;
const person = (x, z, id = 'host') => ({ id, x, z, yaw: 0, mode: 'walk', y: Math.max(isl.height(x, z), 0) + 1.7 });
const make = (who, more) => new Squirrels({ island: isl, net: {}, people: () => who, rand, clock: () => 0, ...more });
const homes = [], took = [];
{ const g = make([]), n = Math.ceil(1500 / K.CELL); if (only !== 'clips' && only !== 'bark') for (let i = -n; i < n; i++) for (let j = -n; j < n; j++) { const t = performance.now(), h = g.home(i, j); took.push(performance.now() - t); if (h) homes.push(h); } }
const some = (n) => homes.filter((_, k) => k % Math.max(Math.floor(homes.length / n), 1) === 0).slice(0, n);
function game(home, who, more = {}) {
  let ms = 0;
  const g = make(who, { clock: () => (ms += 1e-6), ...more }), w = g.woods;
  for (let a = -8; a <= 8; a++) for (let c = -8; c <= 8; c++) { w.lower?.(Math.floor(home.x / 8) + a, Math.floor(home.z / 8) + c); w.step(); }
  g.near = who; g.wake(home); g.gather = () => {};
  const f = g.flocks.get(home.key);
  return { g, f, d: f.birds[0] ?? f.inside };
}
/** Steps it for s seconds, and sees that it goes as an animal must. */
function watch({ g, f, d }, s, each = () => {}) {
  let was = null;
  for (let i = 0; i < s / D; i++) {
    each(i * D); g.step(D);
    for (const n of ['x', 'y', 'z', 'yaw', 'pitch', 'bank']) assert(Number.isFinite(d[n]), `${n} is ${d[n]}`);
    const now = { x: d.x, y: d.y, z: d.z, k: d.route?.[0].k ?? d.at?.k, turn: d.pitch < 0.3 ? d.yaw + d.bank : d.bank, flat: d.pitch < 0.3 };
    if (was && f.birds.includes(d)) {
      const v = Math.hypot(now.x - was.x, now.y - was.y, now.z - was.z) / D;
      assert(v < 7.5, `it went ${(v * D).toFixed(2)} m at once, from ${was.k} to ${now.k}`);
      if (now.k === 'ground') assert(Math.abs(d.y - isl.height(d.x, d.z)) < 0.35, `${(d.y - isl.height(d.x, d.z)).toFixed(2)} m over the ground`);
      if (now.flat === was.flat) { const t = Math.abs(Math.atan2(Math.sin(now.turn - was.turn), Math.cos(now.turn - was.turn))) / D; assert(t < 30, `it turned at ${t.toFixed(0)} rad/s, ${was.k} to ${now.k}`); }
    }
    was = f.birds.includes(d) ? now : null;
  }
}

part('clips', () => {
  const info = JSON.parse(fs.readFileSync(new URL('../assets/models/squirrel.json', import.meta.url)));
  assert.deepEqual([...Object.keys(info.clips), 'rattle'].sort(), [...K.ACTS].sort());
  assert.equal(info.clips.scold.seconds, 3); assert.equal(info.clips.scoldDown.seconds, 3); assert.equal(info.clips.leap.seconds, 0.7); assert.equal(BARKS.length, 9);
});

part('bark', () => {
  let n = 0, tight = 0, long = 0;
  for (const [kind, look] of [[0, 0], [1, 0], [2, 0], [3, 0], [3, 1], [3, 2]]) for (let k = 0; k < 300; k++) {
    const t = { x: 0, y: 0, z: 0, rot: rand() * 6.28, scale: 0.8 + 0.5 * rand(), kind, look }, spot = () => [0.6 + (Math.min(topOf(t), 9) - 0.6) * rand(), rand() * 6.28], clear = () => { let s = spot(); for (let q = 0; q < 60 && clearance(t, ...s, 0.17) < 0.5; q++) s = spot(); return s; };
    const a = clear(), b = clear(), c = barkCurve(t, barkWay(t, a, b));
    assert(Math.abs(c.P.at(-1)[0] - b[0]) < 1e-6 && Math.cos(c.P.at(-1)[1] - b[1]) > 0.9999);
    long = Math.max(long, c.L / (Math.abs(a[0] - b[0]) * t.scale + 2));
    for (const [h, w] of c.P) { const p = barkAt(t, h, w); assert(p.r > 0.02 && h > 0 && h <= topOf(t) + 0.4); n++; if (clearance(t, h, w, 0.05) * p.r < 0.04) tight++; }
  }
  console.log(`bark: ${pct(tight, n)} of the way over it is through a bough; no way is more than ${long.toFixed(1)} times as long as it need be`);
  assert(tight / n < 0.03);
});

part('homes', () => {
  const g = make([]); let wood = 0, by = 0;
  for (let k = 0; k < 4000; k++) { const x = (rand() - 0.5) * 2600, z = (rand() - 0.5) * 2600, s = isl.sample(x, z); if (s.h < 3 || s.h > 620 || s.forest < 0.3) continue; wood++; if (homes.some((h) => Math.hypot(h.x - x, h.z - z) < 80)) by++; }
  console.log(`homes: ${homes.length} squirrels in the middle 9 km²; one within 80 m of ${pct(by, wood)} of the woods; a square takes ${mid(took).toFixed(2)} ms, at most ${Math.max(...took).toFixed(1)}`);
  assert(by / wood > 0.6); void g;
});

part('days', () => {
  const did = {}, where = {}; let leaps = 0, secs = 0;
  for (const home of some(12)) {
    const s = game(home, [person(home.x + 14, home.z)]); let was = -1;
    watch(s, 420, () => { const a = K.ACTS[s.d.act], k = s.d.route?.[0].k ?? s.d.at.k; did[a] = (did[a] ?? 0) + D; where[k] = (where[k] ?? 0) + D; secs += D; if (s.d.act === ACT.leap && was !== ACT.leap) leaps++; was = s.d.act; assert(Math.hypot(s.d.x - home.x, s.d.z - home.z) < 60); });
  }
  const say = (o) => Object.entries(o).sort((p, q) => q[1] - p[1]).map(([k, v]) => `${k} ${pct(v, secs)}`).join(', ');
  console.log(`days: with someone sitting by: ${say(did)}; on: ${say(where)}; a leap from tree to tree every ${(secs / 60 / Math.max(leaps, 1)).toFixed(0)} min`);
});

part('near', () => {
  for (const [name, v] of [['creeping up', 0.9], ['walking up', 2.4], ['running up', 5]]) {
    const at = []; let n = 0, tree = 0, scolded = 0, secs = 0, seen = 0, first = [], loud = [];
    for (const home of some(45)) {
      const me = person(home.x + 300, home.z), s = game(home, [me]), { g, d } = s; watch(s, 20); n++;
      const a = rand() * 6.28; Object.assign(me, person(d.x + Math.cos(a) * 30, d.z + Math.sin(a) * 30)); g.pace.clear();
      let bolted = null, say = 0, start = null, up = false;
      watch(s, 90, (t) => {
        const e = Math.hypot(d.x - me.x, d.z - me.z);
        if (bolted === null && e > 1.2) Object.assign(me, person(me.x + ((d.x - me.x) / e) * v * D, me.z + ((d.z - me.z) / e) * v * D));
        if (bolted === null && d.mood === 'flee') { bolted = t; at.push(e); }
        if (d.at?.k !== 'ground') up = true;
        if (d.act !== ACT.scoldDown && d.act !== ACT.scold) return;
        say += D; start ??= t;
        const p = g.spot(d); if (p) seen += (p.flat ? g.woods.open(p.x, p.y, p.z, me) : g.woods.shown(p, me)) > 0.3 ? D : 0;
      });
      if (up) tree++; if (say) { scolded++; secs += say; loud.push(say); if (bolted !== null) first.push(start - bolted); }
    }
    console.log(`near: ${name}, ${pct(at.length, n)} bolt, at ${mid(at, 0.1).toFixed(1)}..${mid(at).toFixed(1)}..${mid(at, 0.9).toFixed(1)} m; ${pct(tree, n)} take to a tree; ${pct(scolded, n)} scold, from ${mid(first).toFixed(0)} s after, for ${mid(loud).toFixed(0)} s; in plain sight ${pct(seen, secs)} of that time`);
  }
});

part('night', () => {
  let dark = false, foul = false; const s = some(20).map((h) => game(h, [person(h.x + 12, h.z)], { dark: () => dark, rough: () => foul })), out = () => s.filter((q) => q.f.birds.length).length;
  for (const q of s) watch(q, 20); assert.equal(out(), s.length);
  dark = true; for (const q of s) watch(q, 240); const night = out(); dark = false; for (const q of s) watch(q, 150); const day = out();
  foul = true; for (const q of s) watch(q, 240); const rain = out(); foul = false; for (const q of s) watch(q, 150);
  console.log(`night: of ${s.length} squirrels ${night} still about 4 minutes after dark, ${day} out by morning; ${rain} about in heavy rain, ${out()} after it`);
  assert(night <= 1 && rain <= 1 && day === s.length && out() === s.length);
});

part('friends', () => {
  const home = homes[2], pal = person(home.x + 10, home.z, 'pal'), s = game(home, [pal]), friend = make([]);
  let bytes = 0, off = 0, t = 0;
  watch(s, 240, (q) => {
    t = q; if (q % 40 < 4) Object.assign(pal, person(pal.x + (s.d.x - pal.x) * 0.02, pal.z + (s.d.z - pal.z) * 0.02, 'pal'));
    if (Math.round(q / D) % 2) return;
    const m = JSON.parse(JSON.stringify({ d: s.g.tell() })).d; bytes += JSON.stringify(m ?? '').length;
    if (rand() > 0.03) friend.hear(q, m);
    if (q > 3) for (const p of friend.where(true, q)) off = Math.max(off, Math.hypot(p.x - s.d.x, p.y - s.d.y, p.z - s.d.z));
  });
  console.log(`friends: ${(bytes / 240 / 1000).toFixed(2)} KB/s for one; never more than ${off.toFixed(2)} m out`);
  assert.equal(friend.where(true, t).length, 1); assert(off < 2.5); friend.hear(t + 1, ['x']); friend.hear(t + 2, [0, 5, null, ['a', 9, 1]]);
});
void seenFrom;
