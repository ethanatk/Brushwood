// Checks how the mountain goats behave without the game, on the real island: that there are enough of them, each band with cliffs to go to; that every step and leap of theirs is
// on rock and within what they can do; that they mind how you come near, and go up when you come too near; that a day of theirs has some of everything in it; and that friends see the same.
//   node tools/checkGoats.mjs            (add a part's name to run only that: made, homes, day, near, away, friends; and a number for other luck)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createIsland } from '../src/world/island.js';
import { Ground } from '../src/world/ground.js';
import { FALL } from '../src/world/rivers.js';
import { LEAP, SIDE, cragsOf } from '../src/world/crags.js';
import { ACT, ACTS, Goats, KINDS, LONG, SIZE, TURN } from '../src/game/goats.js';

const only = process.argv[2], part = (name, fn) => { if (!only || only === name) { const t = performance.now(); fn(); console.log(`  (${name}: ${((performance.now() - t) / 1000).toFixed(1)} s)`); } };
const isl = createIsland(1701);
isl.useWater(isl.planWater());
const ground = new Ground(isl, FALL), kit = JSON.parse(readFileSync(new URL('../assets/models/ledges.json', import.meta.url)));
let seed = Number(process.argv[3] ?? 7);
const rand = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const D = 1 / 30, G = SIDE * SIDE, mid = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : NaN; };
const person = (x, z, mode = 'walk', id = 'host') => ({ id, x, z, yaw: 0, mode, y: isl.height(x, z) + 1.7 });
function game(all, more = {}) { let ms = 0; const g = new Goats({ island: isl, ground, kit: () => kit, map: (i, j) => cragsOf(isl, ground, kit, i, j), people: () => all, rand, hour: () => 8, clock: () => (ms += 1e-6), net: { event() {} }, ...more }); g.homes = homes; g.K = { ...g.K, WAKE: 0 }; return g; }

part('made', () => {
  const made = JSON.parse(readFileSync(new URL('../assets/models/goat.json', import.meta.url)));
  assert.deepEqual(made.sizes, SIZE); assert.equal(made.turn.on, TURN); assert.deepEqual(Object.keys(made.sizes).sort(), [...KINDS].sort());
  for (const n in LONG) assert.equal(LONG[n], made.clips[n].seconds, n);
});

const homes = new Map(), list = [], took = [];
{
  const g = game([]);
  for (let i = -10; i < 10; i++) for (let j = -10; j < 10; j++) { const t = performance.now(), h = g.home(i, j); if (h) { took.push(performance.now() - t); list.push(h); } }
}

part('homes', () => {
  const n = list.reduce((s, h) => s + h.birds.length, 0), sum = (fn) => list.reduce((s, h) => s + fn(h.crags), 0);
  let high = 0, by = 0;
  for (let k = 0; k < 60000 && high < 900; k++) { const x = (rand() - 0.5) * 9000, z = (rand() - 0.5) * 9000; if (isl.height(x, z) < 280) continue; high++; if (list.some((h) => Math.hypot(h.x - x, h.z - z) < 400)) by++; }
  console.log(`homes: ${list.length} bands, ${n} goats (${KINDS.map((k) => `${list.reduce((s, h) => s + h.birds.filter((b) => b.kind === k).length, 0)} ${k}`).join(', ')}); ${sum((c) => new Set([...c.kept.keys()].filter((k) => c.kept[k]).map((k) => c.spots[k * 5 + 3])).size)} ledges to stand on, ${sum((c) => (c.leaps.length + c.drops.length) / 2)} leaps; ${((100 * by) / high).toFixed(0)}% of the ground over 280 m has some within 400 m; a map takes ${mid(took).toFixed(0)} ms, at most ${Math.max(...took).toFixed(0)}`);
  assert(list.length > 20 && by / high > 0.35 && by / high < 0.95);
  // each map hangs together: there's a way from anywhere to anywhere
  let ways = 0, ms = 0, worst = 0, leaps = 0;
  for (const h of list) for (let k = 0; k < 6; k++) {
    const c = h.crags, a = c.feeds[Math.floor(rand() * c.feeds.length)], b = c.holds[Math.floor(rand() * c.holds.length)], [p, q] = k % 2 ? [a, b] : [b, a], t = performance.now(), w = c.way(p, q, k > 2, [], 1e9), e = performance.now() - t;
    ms += e; worst = Math.max(worst, e); ways++; leaps += w?.filter((s) => s.leap).length ?? 0;
    assert(p === q || w, `no way from ${p} to ${q} at home ${h.key}`);
  }
  console.log(`     a way over it takes ${(ms / ways).toFixed(1)} ms to find, at most ${worst.toFixed(0)}; ${(leaps / ways).toFixed(1)} leaps in one`);
  const again = cragsOf(isl, ground, kit, ...list[3].key.split(',').map(Number));
  assert.deepEqual(again.leaps, list[3].crags.leaps); assert.deepEqual(again.spots, list[3].crags.spots);
});

/** Watch a band for so long, and see that nothing impossible happens. */
function watch(g, f, long, each = () => {}) {
  const bad = { air: 0, fast: 0, spin: 0, in: 0, steep: 0 }, acts = {}, was = new Map(), leaps = [];
  let what = '';
  for (let t = 0; t < long; t += D) {
    g.step(D);
    for (const d of f.birds) {
      const w = was.get(d.id), n = ACTS[d.act], fl = f.C.floor(d.x, d.y, d.z);
      assert([d.x, d.y, d.z, d.yaw, d.pitch, d.fish, d.since].every(Number.isFinite), `${n}: not a number`);
      acts[n] = (acts[n] ?? 0) + D;
      if (n === 'fly') { if (d.y < fl - 0.12) bad.in += D; if (w && w.n !== 'fly') leaps.push([Math.hypot(d.leap.to.x - d.leap.x, d.leap.to.z - d.leap.z), d.leap.end - d.leap.y, d.leap.T]); } else if (Math.abs(d.y - fl) > (d.way && (d.way[d.i]?.k < G) !== (d.k < G) ? 0.7 : 0.16)) bad.air += D;
      if (w) {
        const m = Math.hypot(d.x - w.x, d.z - w.z), v = Math.hypot(m, d.y - w.y) / D;
        if (n === 'fly' || w.n === 'fly') assert(v < 9.8, `${v.toFixed(1)} m/s in a leap`);          // (as fast as a drop of 2.6 m makes one)
        else if (v > bad.fast && !w.n.startsWith('turn')) { bad.fast = v; what = `${w.n} to ${n}, ${m.toFixed(2)} m on, ${(d.y - w.y).toFixed(2)} m up`; }
        if (!n.startsWith('stand') || !w.n.startsWith('turn')) bad.spin = Math.max(bad.spin, Math.abs(Math.atan2(Math.sin(d.yaw - w.yaw), Math.cos(d.yaw - w.yaw))) / D);
      }
      was.set(d.id, { x: d.x, y: d.y, z: d.z, yaw: d.yaw, n });
    }
    each(t);
  }
  return { ...bad, what, acts, leaps };
}
const bring = (h, p, more) => { const g = game(p, more); g.step(D); g.wake(h); return { g, f: g.flocks.get(h.key) }; };

part('day', () => {
  for (const [hour, name] of [[8, 'feeding'], [13, 'midday']]) {
    const all = {}, worst = { fast: 0 }, leaps = []; let time = 0, air = 0, within = 0, spin = 0, on = 0;
    for (const h of list.filter((_, k) => k % 2 === 0)) {
      const { g, f } = bring(h, [person(h.x + 300, h.z)], { hour: () => hour }), r = watch(g, f, 600, () => { for (const d of f.birds) if (d.k >= G) on += D; });
      for (const n in r.acts) all[n] = (all[n] ?? 0) + r.acts[n];
      time += 600 * f.birds.length; air += r.air; within += r.in; spin = Math.max(spin, r.spin); leaps.push(...r.leaps); if (r.fast > worst.fast) Object.assign(worst, r);
    }
    console.log(`${name}: ${ACTS.map((n) => `${n} ${((100 * (all[n] ?? 0)) / time).toFixed(1)}%`).join(', ')}; on ledges ${((100 * on) / time).toFixed(0)}%`);
    console.log(`     of ${time.toFixed(0)} goat-seconds ${air.toFixed(1)} off the ground, ${within.toFixed(1)} in it while leaping; ${leaps.length} leaps, to ${Math.max(...leaps.map((l) => l[0])).toFixed(1)} m; at most ${worst.fast.toFixed(1)} m/s (${worst.what}), turning at ${spin.toFixed(1)} rad/s`);
    assert(air < time * 0.001 && within < 2 && worst.fast < 8.5 && spin < 4.5);
    assert(leaps.every(([d, r]) => d <= LEAP.most + 0.3 && r <= LEAP.rise + 0.2 && r >= -LEAP.drop - 0.2));
    assert(hour === 8 ? (all.graze ?? 0) > time * 0.3 : (all.rest ?? 0) > time * 0.35);
  }
});

/** A band feeding, and somebody r m off on open ground; then they come on as `how` says. */
function approach(h, how, { mode = 'walk', r = 75, long = 90, above = null } = {}) {
  const p = person(h.x + 400, h.z, mode), { g, f } = bring(h, [p]), m = g.middle(f);
  let at = null;
  for (let k = 0; k < 40 && !at; k++) { const a = k * 2.399, x = m.x + Math.cos(a) * r, z = m.z + Math.sin(a) * r, y = isl.height(x, z) - m.y; if (Math.abs(y) < 22 && !g.hidden({ x, y: isl.height(x, z) + 1.7, z }, m.x, m.y, m.z)) at = [x, z]; }
  if (!at) return null;
  [p.x, p.z] = at; p.y = isl.height(p.x, p.z) + 1.7;
  const out = { g, f, p, look: null, bolt: null, least: 1e9 };
  for (let t = 0; t < long; t += D) {
    const n = f.birds.reduce((u, v) => (Math.hypot(u.x - p.x, u.z - p.z) < Math.hypot(v.x - p.x, v.z - p.z) ? u : v)), d = Math.hypot(n.x - p.x, n.y + 1 - p.y, n.z - p.z), v = how(f, d) * D;
    if (d > 1) { p.x += ((n.x - p.x) / d) * v; p.z += ((n.z - p.z) / d) * v; p.y = isl.height(p.x, p.z) + 1.7; }
    out.least = Math.min(out.least, d);
    g.step(D);
    if (f.worry > 0.2) out.look ??= d;
    if (f.mood === 'flee') { out.bolt = d; break; }
  }
  return out;
}

part('near', () => {
  const tell = (name, how, more) => {
    const s = list.map((h) => approach(h, how, more)).filter(Boolean), m = (k) => mid(s.map((r) => r[k]).filter((v) => v !== null)), b = s.filter((r) => r.bolt !== null).length;
    console.log(`near: ${name.padEnd(26)} heads up at ${m('look').toFixed(0)} m, off at ${m('bolt').toFixed(0)} m (${b} of ${s.length}), nearest ${m('least').toFixed(1)} m`);
    return { look: m('look'), bolt: m('bolt'), least: m('least'), often: b / s.length };
  };
  const walk = tell('walking straight at them', () => 2.4), run = tell('running', () => 5.5, { r: 100 });
  const creep = tell('stopping when they look', (f, d) => (f.worry < 0.12 && d > 12 ? 1.4 : 0), { long: 400 }), sit = tell('sitting still, 22 m off', () => 0, { r: 22, long: 200 });
  assert(run.bolt > walk.bolt + 3 && walk.look > walk.bolt + 10 && walk.often > 0.85 && creep.least < walk.bolt && sit.often < 0.15);
});

part('away', () => {
  const gone = [], end = [], safe = [], up = [], leaps = [], back = []; let n = 0, worst = { fast: 0 }, time = 0, air = 0, within = 0;
  for (const h of list) {
    const r = approach(h, () => 4, { r: 60 }); if (r?.bolt == null) continue;
    n++;
    const { g, f, p } = r, y0 = g.middle(f).y; let there = null, fed = null;
    const w = watch(g, f, 420, (t) => {
      if (there === null && f.mood !== 'flee') { there = t; end.push(Math.min(...f.birds.map((d) => Math.hypot(d.x - p.x, d.z - p.z)))); safe.push(f.birds.reduce((s, d) => s + f.C.safe[d.k], 0) / f.birds.length); up.push(g.middle(f).y - y0); }
      if (there !== null && fed === null && f.birds.some((d) => d.act === ACT.graze)) fed = t;
    });
    if (there !== null) gone.push(there); if (fed !== null) back.push(fed); leaps.push(w.leaps.length / f.birds.length);
    time += 420 * f.birds.length; air += w.air; within += w.in; if (w.fast > worst.fast) worst = w;
  }
  console.log(`away: ${n} bands put to flight; up on the rock after ${mid(gone).toFixed(0)} s (at most ${Math.max(...gone).toFixed(0)}), then ${mid(end).toFixed(0)} m off and ${mid(up).toFixed(0)} m higher, ${mid(safe).toFixed(2)} hard to come at; ${mid(leaps).toFixed(1)} leaps each; ${back.length} feeding again within 7 min, after ${mid(back).toFixed(0)} s`);
  console.log(`     ${air.toFixed(1)} s off the ground, ${within.toFixed(1)} s in it, of ${time}; at most ${worst.fast.toFixed(1)} m/s (${worst.what})`);
  assert(gone.length === n && mid(gone) < 40 && mid(safe) > 0.6 && mid(end) > 24 && back.length > n * 0.5 && air < time * 0.001 && within < 2);
});

part('friends', () => {
  const h = list.find((q) => q.birds.length > 3), r = approach(h, () => 4, { r: 60 }), { g, f, p } = r, friend = game([]), other = { ...p, id: 'b' };
  g.people = () => [p, other];
  let bytes = 0, off = 0, t = 0;
  for (let i = 0; i < 30 * 150; i++) {
    t += D; g.step(D);
    if (i % 2) continue;
    const m = JSON.parse(JSON.stringify({ l: g.tell() ?? null })).l; bytes += JSON.stringify(m ?? '').length;
    if (rand() > 0.05) friend.hear(t, m);                    // (some are lost on the way)
    if (i > 90) for (const q of friend.where(true, t)) { const d = g.where(false).find((o) => o.id === q.id); assert(d && d.size === q.size && d.kind === q.kind); off = Math.max(off, Math.hypot(d.x - q.x, d.y - q.y, d.z - q.z)); }
  }
  console.log(`friends: ${friend.where(true, t).length} of ${g.where(false).length} goats, at most ${off.toFixed(2)} m from where they are; ${(bytes / 150 / 1000).toFixed(1)} KB/s`);
  assert(off < 1.6 && friend.where(true, t).length === g.where(false).length);
  g.restore(); assert.equal(g.where(false).length, 0);
});
console.log('ok');
