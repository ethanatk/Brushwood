// Checks how the brown bear behaves without the game, on the real island: that he has places enough, and comes and goes unseen; that he minds how you come near, stands up only for a
// look and never comes toward anybody; that he does what he does where it can be done; and that friends see the same.
//   node tools/checkBears.mjs            (add a part's name to run only that: model, places, days, life, near, storm, friends; and a number for other luck)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createIsland } from '../src/world/island.js';
import { TREE_CELL, treeAt, trunk } from '../src/world/trees.js';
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
