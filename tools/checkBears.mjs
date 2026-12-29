// Checks how the brown bear behaves without the game, on the real island: that he has places enough, and comes and goes unseen; that he minds how you come near, stands up only for a
// look and never comes toward anybody; that he does what he does where it can be done; that friends see the same; and what the animals that mind him do about him.
//   node tools/checkBears.mjs            (add a part's name to run only that: model, places, days, life, near, storm, friends, others, together; and a number for other luck)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createIsland } from '../src/world/island.js';
import { TREE_CELL, treeAt, trunk } from '../src/world/trees.js';
import { Deer } from '../src/game/deer.js';
import { Ravens } from '../src/game/ravens.js';
import { Seals } from '../src/game/seals.js';
import { ACT as SQ, Squirrels } from '../src/game/squirrels.js';
import { ACT, ACTS, Bears, DAYS, GONE, LONG, STANDS, STONE, TREE, TURN, turned } from '../src/game/bears.js';

const only = process.argv[2], part = (name, fn) => { if (!only || only === name) { const t = performance.now(); fn(); console.log(`  (${name}: ${((performance.now() - t) / 1000).toFixed(1)} s)`); } };
const isl = createIsland(1701);
isl.useWater(isl.planWater());
let seed = Number(process.argv[3] ?? 7);
const rand = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const D = 1 / 30, mid = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : NaN; }, far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const person = (x, z, mode = 'walk', id = 'host') => ({ id, x, z, yaw: 0, mode, y: isl.height(x, z) + 1.7 });
const places = new Map(), trees = new Map();
function game(all, more = {}) { let ms = 0; const g = new Bears({ island: isl, people: () => all, rand, hour: () => 9, day: () => 0, clock: () => (ms += 1e-6), net: { event() {} }, ...more }); g.places = places; g.trees = trees; return g; }
const made = JSON.parse(readFileSync(new URL('../assets/models/bear.json', import.meta.url)));

part('model', () => {
  for (const n of ['rise', 'drop', 'turnstone', 'shake', 'sitdown', 'lie', 'turnL', 'turnR']) assert(Math.abs(LONG[n] - made.clips[n].seconds) < 0.02, n);
  for (const n of ACTS) if (!['go', 'situp', 'getup'].includes(n)) assert(made.clips[n], n);
  assert.deepEqual(TURN, made.turn); assert.deepEqual(TREE, made.tree); for (const k of ['at', 'begin', 'end']) assert.deepEqual(STONE[k], made.stone[k]);
  const a = { x: 3, z: 4, yaw: 1 }, b = turned(turned(a, 1), -1); assert(far(a, b) < 1e-9 && Math.abs(b.yaw - 1) < 1e-9);
});

const some = [];
{ const g = game([]); for (let i = -14; i < 14; i++) for (let j = -14; j < 14; j++) { const p = g.place(i, j); if (p) some.push(p); } }
part('places', () => {
  let land = 0, near = 0;
  for (let k = 0; k < 4000; k++) { const x = (rand() - 0.5) * 8000, z = (rand() - 0.5) * 8000, s = isl.sample(x, z); if (s.h < 1 || s.h > 300) continue; land++; if (some.some((p) => { const d = Math.hypot(p.x - x, p.z - z); return d > 130 && d < 340; })) near++; }
  console.log(`places: ${some.length} (${some.filter((p) => p.kind === 'beach').length} beaches, ${some.filter((p) => p.kind === 'slope').length} slopes); from ${((100 * near) / land).toFixed(0)}% of the land one is 130 to 340 m off`);
  assert(some.length > 60 && some.filter((p) => p.kind === 'beach').length > 15);
  const g = game([]); g.places = new Map(); for (const p of some.slice(0, 10)) assert.deepEqual(g.place(...p.key.split(',').map(Number)), p);
});

part('days', () => {
  let n = 0; for (let d = 0; d < 4000; d++) if (game([], { day: () => d }).today()) n++;
  // somebody walking about, day after day: how often does he come, and does anybody see him appear or vanish?
  const strolls = (p, to, v) => { const m = far(p, to.at); if (m < 3 || (to.left -= 1) < 0) { for (let k = 0; k < 30; k++) { const a = rand() * 6.28, r = 60 + rand() * 200, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, s = isl.sample(x, z); if (s.h > 1 && s.h < 200 && !(s.water.depth > 0)) { to.at = { x, z }; to.left = 3000; break; } } return; } p.x += ((to.at.x - p.x) / m) * v; p.z += ((to.at.z - p.z) / m) * v; p.y = isl.height(p.x, p.z) + 1.7; };
  let days = 0, came = 0, offs = [], stays = [], seenOut = 0; const kinds = {};
  for (let k = 0; k < 40; k++) {
    let day = 0; while (!game([], { day: () => day }).today() || rand() < 0.8) day++;
    const q = some[Math.floor(rand() * some.length)], a = rand() * 6.28, p = person(q.x + Math.cos(a) * 260, q.z + Math.sin(a) * 260); if (isl.height(p.x, p.z) < 1) continue;
    const at = { h: 5 }, to = { at: { x: p.x, z: p.z }, left: 0 }, g = game([p], { day: () => day, hour: () => at.h }); days++;
    let was = null, from = 0;
    for (let t = 0; t < 14 * 60; t += D * 2) {
      at.h = 5 + t / 60; if (t % 60 < 25) strolls(p, to, 3 * D * 2); g.step(D * 2); const d = g.bear;
      if (d && !was) { came++; from = t; kinds[d.place.kind] = (kinds[d.place.kind] ?? 0) + 1; assert(g.unseen(d.x, d.z, [p]), 'he appeared in plain sight'); offs.push(far(d.place, p)); }
      if (!d && was) { stays.push(t - from); assert(far(was, p) > GONE - 5 || g.unseen(was.x, was.z, [p]), 'he vanished in plain sight'); }
      if (d && !g.hidden(p, d.x, d.z)) seenOut += D * 2;
      was = d ? { ...d } : null;
    }
  }
  console.log(`days: he comes on ${((100 * n) / 4000).toFixed(1)}% of days; of ${days} such days to somebody strolling about he came on ${came} (${JSON.stringify(kinds)}), ${mid(offs).toFixed(0)} m off, about for ${(mid(stays) / 60).toFixed(1)} min, in sight ${(seenOut / Math.max(came, 1) / 60).toFixed(1)} min each time`);
  assert(Math.abs(n / 4000 - DAYS) < 0.03 && came > days * 0.35);
});

/** Is what he's doing all right where he is? */
function sound(g, d, was, dt, why) {
  const s = isl.sample(d.x, d.z); assert(s.h > 0.2 && !(s.water.depth > 0.7), `${why}: in the water at ${d.x.toFixed(0)},${d.z.toFixed(0)}`);
  const i = Math.floor(d.x / TREE_CELL), j = Math.floor(d.z / TREE_CELL);
  for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) { const t = treeAt(isl, a, b); if (t) assert(Math.hypot(t.x - d.x, t.z - d.z) > trunk(t) + 0.2, `${why}: in a tree`); }
  if (was && !(['turnL', 'turnR'].includes(ACTS[was.act]) && was.act !== d.act)) { assert(far(d, was) < 11 * dt + 0.06, `${why}: jumped ${far(d, was).toFixed(2)} m from ${ACTS[was.act]} to ${ACTS[d.act]}`); assert(Math.abs(Math.atan2(Math.sin(d.yaw - was.yaw), Math.cos(d.yaw - was.yaw))) < 2.3 * dt + 0.04, `${why}: spun`); }
}
const AFTER = { tall: ['rise', 'rub'], drop: ['tall', 'rub'], rub: ['tall'], sit: ['sitdown'], situp: ['sit'], rest: ['lie'], getup: ['rest'] };

part('life', () => {
  const spent = {}, steep = []; let n = 0, over = 0, rubs = 0, worst = 0, least = 1e9, off = 0;
  for (let k = 0; k < 24; k++) {
    const q = some[Math.floor((k * some.length) / 24)], a = rand() * 6.28, p = person(q.x + Math.cos(a) * 200, q.z + Math.sin(a) * 200, 'tent'), at = { h: 11 }, g = game([p], { hour: () => at.h });
    if (!g.begin(q, [p], true)) continue;
    g.bear.stay = 460; n++;
    let was = null, near0 = far(g.bear, p);
    for (let t = 0; t < 450 && g.bear; t += D) {
      const t0 = performance.now(); g.step(D); worst = Math.max(worst, performance.now() - t0);
      const d = g.bear; if (!d) break;
      sound(g, d, was, D, 'life'); const name = ACTS[d.act];
      if (was && was.act !== d.act && AFTER[name]) assert(AFTER[name].includes(ACTS[was.act]), `${ACTS[was.act]} → ${name}`);
      if (name === 'rub' && ACTS[was?.act] !== 'rub') { rubs++; const c = { x: d.x + Math.sin(d.yaw) * 1.04, z: d.z + Math.cos(d.yaw) * 1.04 }, tr = [...g.treesBy(c.x, c.z, 1)][0]; assert(tr, 'no tree behind him'); off = Math.max(off, Math.abs(Math.hypot(tr.x - d.x, tr.z - d.z) - trunk(tr) - 0.84)); }
      if (d.mood === 'calm') { spent[name] = (spent[name] ?? 0) + D; if (name === 'go') steep.push(g.slope(d.x, d.z)); least = Math.min(least, far(d, p) - Math.min(near0, 150)); }
      was = { ...d };
    }
    over += g.stones.filter((s) => s.over > 0.99).length;
  }
  const all = Object.values(spent).reduce((x, y) => x + y, 0);
  console.log(`life: ${n} mornings undisturbed: ${Object.entries(spent).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${((100 * v) / all).toFixed(0)}%`).join(', ')}; ${over} stones turned, ${rubs} backs scratched, the bark ${(off * 100).toFixed(1)} cm out at most; a step took ${worst.toFixed(1)} ms at most`);
  assert(over > n * 0.4 && rubs > n * 0.15 && off < 0.02 && spent.graze > all * 0.2);
});

/** Come at him from r m off. how(p, d, t, m): m/s now, straight at him. */
function approach(q, how, { mode = 'walk', r = 220, long = 220, wind = [0, 0] } = {}) {
  const a0 = rand() * 6.28; let p = null;
  const probe = game([]);
  for (let k = 0; k < 40 && !p; k++) { const a = a0 + k * 0.157, x = q.x + Math.cos(a) * r, z = q.z + Math.sin(a) * r, s = isl.sample(x, z); if (s.h > 1 && !(s.water.depth > -0.2)) { const c = person(x, z, mode); if (!probe.hidden(c, q.x, q.z)) p = c; } }
  if (!p) return null;
  const g = game([p], { wind: () => wind }); if (!g.begin(q, [p], true)) return null;
  g.bear.steps = [{ do: 'graze', for: 1e4 }]; g.bear.stay = 1e9;
  const out = { look: null, go: null, tall: 0, stands: [], least: 1e9, closer: 0, gait: 0, vanished: false };
  let was = null, upAt = 0;
  for (let t = 0; t < long && g.bear; t += D) {
    const d = g.bear, m = far(d, p), v = how(p, d, t, m) * D;
    if (m > 0.5 && v) { const k = Math.min(v / m, 1); p.x += (d.x - p.x) * k; p.z += (d.z - p.z) * k; p.y = isl.height(p.x, p.z) + 1.7; }
    const before = { x: d.x, z: d.z, m: far(d, p) }; g.step(D); const e = g.bear;
    if (!e) { out.vanished = true; assert(g.unseen(d.x, d.z, [p]) || m > GONE - 5, 'he vanished in plain sight'); break; }
    sound(g, e, was, D, 'near');
    if (e.mood === 'leave' && out.go === null) { out.go = m; out.at = t; }
    if (e.mood === 'watch') out.look ??= m;
    if (ACTS[e.act] === 'rise' && ACTS[was?.act] !== 'rise' && e.mood !== 'calm') { out.tall++; out.stands.push(m); upAt = t; }
    if (ACTS[e.act] === 'drop' && ACTS[was?.act] !== 'drop' && upAt && e.mood !== 'calm') out.long = Math.max(out.long ?? 0, t - upAt);
    out.closer += Math.max(before.m - far(e, p), 0) * (ACTS[was?.act]?.startsWith('turn') ? 0 : 1); out.least = Math.min(out.least, m);
    if (e.mood === 'leave') out.gait = Math.max(out.gait, e.speed);
    was = { ...e };
  }
  return out;
}
part('near', () => {
  const tell = (name, runs) => {
    const s = runs.filter(Boolean), m = (k) => mid(s.map((r) => r[k]).filter((v) => v !== null)), went = s.filter((r) => r.go !== null).length, stands = s.flatMap((r) => r.stands);
    console.log(`near: ${name.padEnd(30)} looks up at ${m('look').toFixed(0)} m, leaves at ${m('go').toFixed(0)} m (${went} of ${s.length}; ${s.filter((r) => r.vanished).length} out of sight), stands up ${stands.length}× (${stands.length ? `${Math.min(...stands).toFixed(0)}–${Math.max(...stands).toFixed(0)} m, ${Math.max(...s.map((r) => r.long ?? 0)).toFixed(1)} s at most` : '-'}), up to ${m('gait').toFixed(1)} m/s, came ${Math.max(...s.map((r) => r.closer)).toFixed(1)} m closer at most, nearest ${m('least').toFixed(0)} m`);
    for (const r of s) assert(r.closer < 28, 'he came toward somebody');            // (all told, over minutes of being followed)
    for (const x of stands) assert(x > STANDS[0] - 1 && x < STANDS[1] + 1);
    return { look: m('look'), go: m('go'), often: went / s.length, tall: stands.length / s.length, least: m('least'), n: s.length };
  };
  const set = some.filter((_, k) => k % 4 === 0).slice(0, 26), run = (how, more) => set.map((q) => approach(q, how, more));
  const walk = tell('walking straight at him', run(() => 3.6)), jog = tell('running', run(() => 6)), atv = tell('on an ATV', run(() => 11, { mode: 'atv', r: 300 }));
  const slow = tell('walking slowly', run(() => 1.4, { long: 300 }));
  const creep = tell('stopping when he looks', run((p, d, t, m) => (d.mood === 'calm' && m > 42 ? 3 : 0), { long: 420 }));
  const sit = tell('sitting still, 90 m off', run(() => 0, { r: 90, long: 200 }));
  const [up, down] = [1, -1].map((s) => tell(s > 0 ? 'walking, the wind behind you' : 'walking, against the wind', set.map((q) => { let w = [0, 0]; return approach(q, (p, d) => { const m = far(p, d) || 1; w[0] = (s * (d.x - p.x)) / m; w[1] = (s * (d.z - p.z)) / m; return 3.6; }, { wind: w }); })));
  assert(walk.often > 0.95 && jog.go > walk.go && atv.go > jog.go && walk.look > walk.go + 15);
  assert(creep.least < walk.go - 10 && creep.often < 0.6 && sit.often < 0.15 && up.look > down.look + 15);
  assert(walk.tall + slow.tall > 0.3); void slow;
});

part('storm', () => {
  const q = some[3], p = person(q.x + 200, q.z), bad = { is: false }, g = game([p], { rough: () => bad.is }); g.begin(q, [p], true);
  for (let t = 0; t < 20; t += D) g.step(D); assert(g.bear); bad.is = true; let t = 0; for (; t < 400 && g.bear; t += D) g.step(D);
  console.log(`storm: gone ${t.toFixed(0)} s after it broke`); assert(!g.bear);
  g.begin(q, [p], true); g.passed(); assert(!g.bear && !g.where(false).length);
});

part('friends', () => {
  let off = 0, bytes = 0, n = 0;
  for (let k = 0; k < 6; k++) {
    const q = some[(k * 7) % some.length], p = person(q.x + 150, q.z + 60, 'tent'), g = game([p]), friend = game([]); if (!g.begin(q, [p], true)) continue;
    const past = []; let t = 0; if (g.stones.length) g.bear.steps = [];
    for (let i = 0; i < 30 * 200; i++) {
      t += D; if (i === 4500) p.mode = 'walk'; if (i > 4500 && g.bear) { p.x += (g.bear.x - p.x) * 0.002; p.z += (g.bear.z - p.z) * 0.002; } g.step(D);
      past.push(g.bear ? { ...g.bear, t } : { t }); if (past.length > 30) past.shift();
      if (i % 2) continue;
      const m = JSON.parse(JSON.stringify({ d: g.tell() })).d; bytes += JSON.stringify(m ?? '').length; if (rand() > 0.05) friend.hear(t, m);
      if (i < 60) continue;
      const s = friend.where(true, t - 0.15)[0], w = past.reduce((a, b) => (Math.abs(b.t - t + 0.15) < Math.abs(a.t - t + 0.15) ? b : a));
      if (s && w.x !== undefined) { off = Math.max(off, far(s, w)); n++; }
      if (i % 60 === 0) assert.equal(friend.lying(true).length, g.stones.length);
    }
    g.passed(); for (let i = 0; i < 20; i++) friend.hear((t += 1 / 15), g.tell()); assert.equal(friend.where(true, t).length, 0);
  }
  console.log(`friends: ${(bytes / 6 / 200 / 1000).toFixed(2)} KB/s; never more than ${off.toFixed(2)} m out in ${n} looks`); assert(off < 1 && n > 5000);
  const f = game([]); for (const bad of [null, 3, [], [[1, 2]], [[1, 2, 3, 99, 0]], ['x', 'y'], [[NaN, 0, 0, 0, 0], [[1]]]]) f.hear(1, bad); assert.equal(f.where(true, 1).length, 0);
});
void ACT;

/** The others' side of it: what those that mind him do about it (deer.js, squirrels.js, ravens.js, seals.js). He's led where he's wanted: what's looked at is them. */
part('others', () => {
  const say = { push: (s) => console.log(s) }, line = { event() {} }, clock = () => { let ms = 0; return () => (ms += 1e-6); };
  const led = (x, z) => ({ id: 'bear', mode: 'beast', x, z, y: isl.height(x, z) + 1.2 }), put = (b, x, z) => { b.x = x; b.z = z; b.y = isl.height(x, z) + 1.2; };
  const dry = (x, z) => { const s = isl.sample(x, z); return s.h > 1.2 && s.water.depth < -0.2; };

  { // deer: he walks straight at a band, and past others at a distance
    const g0 = new Deer({ island: isl, net: line, people: () => [], rand, hour: () => 7, clock: clock() }), looks = [], shifts = [], runs = []; let bands = 0, watched = 0, fed = 0, ran = 0, calmed = [];
    for (let i = -12; i < 12; i++) for (let j = -12; j < 12; j++) {
      const home = g0.home(i, j); if (!home || (bands > 40)) continue;
      const q = home.feed, a = rand() * 6.28, from = { x: q.x + Math.cos(a) * 150, z: q.z + Math.sin(a) * 150 }; if (!dry(from.x, from.z)) continue;
      for (const how of ['at', 'by']) {
        const b = led(from.x, from.z), p = person(q.x + Math.cos(a + 1.6) * 200, q.z + Math.sin(a + 1.6) * 200, 'tent'); let here = true;
        const g = new Deer({ island: isl, net: line, people: () => [p], beast: () => (here ? b : null), rand, hour: () => 7, clock: clock() }); g.homes = g0.homes; g.trees = g0.trees;
        for (let k = 0; k < 60; k++) g.step(D);
        const h = g.herds.get(home.key); if (!h) continue;
        if (how === 'at') bands++;
        let look = null, shift = null, run = null, off = 1e9;
        for (let t = 0; t < 240; t += D) {
          const n = h.deer.reduce((u, v) => (far(u, b) < far(v, b) ? u : v)); off = far(n, b);
          if (off > (how === 'at' ? 4 : 85)) { const x = b.x + ((n.x - b.x) / off) * 1.15 * D, z = b.z + ((n.z - b.z) / off) * 1.15 * D; put(b, x, z); }
          g.step(D);
          if (h.mood === 'watch' && h.who === b) look ??= off; if (h.mood === 'shift') shift ??= off; if (h.mood === 'flee') run ??= off;
          if (how === 'by' && off < 90 && !g.hidden(b, n.x, n.z)) { if (h.mood === 'watch') watched += D; else if (h.mood === 'calm') fed += D; else ran += D; }
          for (const d of h.deer) assert(Number.isFinite(d.x + d.z));
        }
        if (how === 'at') { if (look) looks.push(look); if (shift) shifts.push(shift); if (run) runs.push(run); }
        here = false; let t = 0; for (; t < 400 && h.mood !== 'calm' && g.herds.has(home.key); t += D) g.step(D); if (g.herds.has(home.key)) calmed.push(t);
      }
    }
    say.push(`deer: he goes straight at ${bands} bands: they look up at ${mid(looks).toFixed(0)} m (${looks.length}), move off at ${mid(shifts).toFixed(0)} m (${shifts.length}), run at ${mid(runs).toFixed(0)} m (${runs.length}); with him 85 m off they watch ${((100 * watched) / (watched + fed + ran)).toFixed(0)}%, feed ${((100 * fed) / (watched + fed + ran)).toFixed(0)}% of the time; calm ${mid(calmed).toFixed(0)} s after he's gone (${Math.max(...calmed).toFixed(0)} at most)`);
    assert(looks.length > bands * 0.8 && mid(looks) > mid(shifts) && mid(shifts) > (mid(runs) || 0) && watched > 0.25 * (watched + fed) && fed > 0.15 * (watched + fed) && Math.max(...calmed) < 200);
  }

  { // squirrels: he walks through their woods, with somebody 200 m off
    let woods = 0, told = 0, up = 0, said = 0, bouts = [], firsts = [], quiet = 0; const homes = new Map();
    for (let k = 0; k < 40; k++) {
      const q = some[Math.floor(rand() * some.length)], w0 = { x: q.x, z: q.z }, a = rand() * 6.28, dir = { x: Math.cos(a), z: Math.sin(a) }; let from = null;
      for (let r = 20; r < 160 && !from; r += 10) { const x = w0.x + dir.x * r, z = w0.z + dir.z * r; if (isl.sample(x, z).forest > 0.5) from = { x: x + dir.x * 40, z: z + dir.z * 40 }; }
      if (!from || !dry(from.x, from.z)) continue;
      const b = led(from.x, from.z), p = person(from.x - dir.x * 210, from.z - dir.z * 210, 'tent'), g = new Squirrels({ island: isl, net: line, people: () => [p], beast: () => b, rand, hour: () => 9, clock: clock() }); g.homes = homes;
      let best = 0, first = null, close = 0;
      for (let t = 0; t < 90; t += D) {
        if (t > 15) { const m = Math.hypot(w0.x - b.x, w0.z - b.z); if (m > 2) put(b, b.x + ((w0.x - b.x) / m) * 1.15 * D, b.z + ((w0.z - b.z) / m) * 1.15 * D); }
        g.step(D);
        for (const f of g.flocks.values()) for (const d of f.birds) { if (far(d, b) < 25) close += D; if ((d.act === SQ.scold || d.act === SQ.scoldDown) && d.who?.beast) { best += D; first ??= far(d, b); if (d.y - isl.height(d.x, d.z) > 1.2) up += D; said += D; } }
      }
      if (!close) { quiet++; continue; }
      woods++; if (best > 2) { told++; bouts.push(best); firsts.push(first); }
    }
    say.push(`squirrels: on ${woods} ways through woods with one within 25 m of him (and ${quiet} without), ${told} were told of him, first from ${mid(firsts).toFixed(0)} m, for ${mid(bouts).toFixed(0)} s in all; ${((100 * up) / said).toFixed(0)}% of it from up a tree`);
    assert(told > woods * 0.6);
  }

  { // ravens: he digs for a while at his place, then walks on
    let tries = 0, came = 0, down = 0, near = [], after = 0, times = []; const homes = new Map();
    for (let k = 0; k < 24; k++) {
      const q = some[(k * 7) % some.length], a = rand() * 6.28, b = led(q.x, q.z); let dug = null, t0 = 0;
      const p = person(q.x + Math.cos(a) * 200, q.z + Math.sin(a) * 200, 'tent'), g = new Ravens({ island: isl, net: line, people: () => [p], beast: () => b, finds: () => dug, rand, hour: () => 10, clock: clock() }); g.homes = homes;
      g.home(Math.floor(q.x / 700), Math.floor(q.z / 700)); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) g.home(Math.floor(q.x / 700) + i, Math.floor(q.z / 700) + j);
      for (let t = 0; t < 30; t += D) g.step(D);
      if (![...g.flocks.values()].some((f) => far(f.home, q) < 480)) continue;
      tries++; let got = null, least = 1e9, looked = 0;
      for (let t = 0; t < 260; t += D) {
        if (t < 90) dug = { x: q.x + 1, z: q.z }; else if (t > 190) dug = null;
        if (t > 90 && t < 150) put(b, b.x + Math.cos(a + 3) * 1.15 * D, b.z + Math.sin(a + 3) * 1.15 * D);
        g.step(D);
        for (const f of g.flocks.values()) for (const d of f.birds) { if (!g.K.STANDS.has(d.act)) continue; const m = far(d, b); if (d.perch.flat && d.perch.look) { least = Math.min(least, m); got ??= t; if (t > 90 && Math.hypot(d.x - q.x - 1, d.z - q.z) < 7) looked += D; } else if (d.perch.look) got ??= t; }
      }
      if (got !== null) { came++; times.push(got); } if (least < 1e9) { down++; near.push(least); } if (looked > 3) after++;
    }
    say.push(`ravens: of ${tries} digs with a pair in reach they came to ${came}, after ${mid(times).toFixed(0)} s, and down to the ground at ${down}; nearest to him ${Math.min(...near).toFixed(1)} m (middling ${mid(near).toFixed(1)}); looked the place over afterward at ${after}`);
    assert(came > tries * 0.6 && Math.min(...near) > 1.8);
  }

  { // seals: he comes along the beach
    const g0 = new Seals({ island: isl, net: line, people: () => [], rand, clock: clock() }), home = []; for (let i = -14; i < 14; i++) for (let j = -14; j < 14; j++) { const h = g0.home(i, j); if (h) home.push(h); }
    let n = 0, off = [], heads = [], all = 0, left = 0, back = []; 
    for (const h of home.slice(0, 24)) {
      const side = [-h.out[1], h.out[0]]; let from = null; for (const s of [1, -1]) for (const up of [18, 30, 8]) { const x = h.at.x + side[0] * s * 130 - h.out[0] * up, z = h.at.z + side[1] * s * 130 - h.out[1] * up; if (!from && dry(x, z)) from = { x, z }; }
      if (!from) continue;
      const b = led(from.x, from.z), p = person(h.at.x - h.out[0] * 180, h.at.z - h.out[1] * 180, 'tent'); let here = true;
      const g = new Seals({ island: isl, net: line, people: () => [p], beast: () => (here ? b : null), rand, hour: () => 13, clock: clock() }); g.homes = g0.homes;
      for (let k = 0; k < 30; k++) g.step(D);
      const c = g.groups.get(h.key); if (!c) continue; const land = () => c.seals.filter((d) => g.lying(d)); if (!land().length) continue;
      n++; let look = null, go = null; const goal = { x: h.at.x - h.out[0] * 12, z: h.at.z - h.out[1] * 12 };
      for (let t = 0; t < 200; t += D) { const m = far(b, goal); if (m > 1) put(b, b.x + ((goal.x - b.x) / m) * 1.15 * D, b.z + ((goal.z - b.z) / m) * 1.15 * D); g.step(D); const e = far(b, h.at); if (c.worry > 0.2) look ??= e; if (c.seals.some((d) => d.mood === 'down' && d.fled)) go ??= e; }
      if (look) heads.push(look); if (go) off.push(go); if (!land().length) all++; left += land().length;
      here = false; let t = 0; for (; t < 600 && !land().length; t += D * 2) g.step(D * 2); back.push(t);
    }
    say.push(`seals: along ${n} beaches with some ashore, heads come up at ${mid(heads).toFixed(0)} m, the first goes at ${mid(off).toFixed(0)} m, and all had gone from ${all} (${left} stayed); the first is ashore again ${(mid(back) / 60).toFixed(1)} min after he's gone`);
    assert(all > n * 0.9 && mid(heads) > mid(off));
  }
});

/** How much there would be to see: his visits, with all of them where the seed has them. */
part('together', () => {
  const line = { event() {} }, clock = () => { let ms = 0; return () => (ms += 1e-6); }, H = { deer: new Map(), sq: new Map(), rv: new Map(), se: new Map() }, by = { deer: 0, squirrel: 0, raven: 0, seal: 0, any: 0 }; let visits = 0, worst = 0;
  for (let k = 0; k < 30; k++) {
    const q = some[Math.floor(rand() * some.length)], a = rand() * 6.28, p = person(q.x + Math.cos(a) * 200, q.z + Math.sin(a) * 200, 'tent'), hour = 7 + rand() * 9; if (!(isl.height(p.x, p.z) > 0.5)) continue;
    const g = game([p], { hour: () => hour }), more = { island: isl, net: line, people: () => [p], beast: () => g.beast(), rand, hour: () => hour, clock: clock() };
    const deer = new Deer(more), sq = new Squirrels(more), rv = new Ravens({ ...more, finds: () => g.finds() }), se = new Seals(more); deer.homes = H.deer; sq.homes = H.sq; rv.homes = H.rv; se.homes = H.se;
    g.begin(q, [p], true); if (!g.bear) continue; visits++; const saw = {};
    for (let t = 0; t < 330 && g.bear; t += D) {
      g.step(D); const t0 = performance.now(); deer.step(D); sq.step(D); rv.step(D); se.step(D); if (t > 60) worst = Math.max(worst, performance.now() - t0);
      if (!g.bear) break;
      for (const h of deer.herds.values()) if (h.mood !== 'calm' && h.who?.mode === 'beast') saw.deer = 1;
      for (const f of sq.flocks.values()) for (const d of f.birds) if (d.who?.beast && (d.act === SQ.scold || d.act === SQ.scoldDown)) saw.squirrel = 1;
      for (const f of rv.flocks.values()) for (const d of f.birds) if (d.perch?.look && rv.K.STANDS.has(d.act)) saw.raven = 1;
      for (const c of se.groups.values()) if (c.seals.some((d) => d.fled && d.mood === 'down')) saw.seal = 1;
    }
    for (const n in saw) by[n]++; if (Object.keys(saw).length) by.any++;
  }
  console.log(`together: on ${visits} visits, the deer minded him on ${by.deer}, a squirrel scolded him on ${by.squirrel}, ravens came on ${by.raven}, seals left on ${by.seal}; something on ${by.any}. A step of all four took ${worst.toFixed(1)} ms at most`);
});
