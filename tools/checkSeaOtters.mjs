// Checks how the sea otters behave without the game, on the real island: that there are enough of them, in sheltered water; that a day of theirs has some of everything in it, and they're never
// aground, nor in the bottom, nor on top of one another; that they mind how you come near, paddle off, dive, and come up again well away; and that friends see the same.
//   node tools/checkSeaOtters.mjs            (add a part's name to run only that: made, homes, day, near, away, friends; and a number for other luck)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createIsland } from '../src/world/island.js';
import { ACT, ACTS, BACK, BLOWS, ENDS, GAITS, HAS, LONG, ROUND, STARTS, SeaOtters } from '../src/game/seaOtters.js';

const only = process.argv[2], part = (name, fn) => { if (!only || only === name) { const t = performance.now(); fn(); console.log(`  (${name}: ${((performance.now() - t) / 1000).toFixed(1)} s)`); } };
const isl = createIsland(1701);
isl.useWater(isl.planWater());
let seed = Number(process.argv[3] ?? 7);
const rand = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const D = 1 / 30, mid = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : NaN; };
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const person = (x, z, mode = 'canoe', id = 'host') => ({ id, x, z, yaw: 0, mode, y: Math.max(isl.height(x, z), 0) + 1.2 });
const homes = new Map(), list = [], took = [];
function game(all, more = {}) { let ms = 0; const g = new SeaOtters({ island: isl, people: () => all, rand, hour: () => 9, clock: () => (ms += 1e-6), net: { event() {} }, ...more }); g.homes = homes; return g; }

part('made', () => {
  const made = JSON.parse(readFileSync(new URL('../assets/models/seaotter.json', import.meta.url)));
  assert.deepEqual(Object.keys(made.clips).sort(), [...ACTS].sort());
  assert.deepEqual(made.starts, STARTS);
  assert.deepEqual(made.ends.dive, ENDS.dive);
  assert(Math.abs(STARTS.up.on + ENDS.up.on) < 1e-9 && Math.abs(STARTS.up.up + ENDS.up.up) < 1e-9);
  for (const n in GAITS) assert.equal(GAITS[n], made.clips[n].speed, n);
  for (const n in { ...LONG, ...ROUND }) assert.equal((LONG[n] ?? ROUND[n]), made.clips[n].seconds, n);
  assert.deepEqual(made.clips.crack.blows, BLOWS);
});

{
  const g = game([]), N = 6;
  for (let i = -N; i < N; i++) for (let j = -N; j < N; j++) { const it = g.seek(i, j); let r, t = performance.now(); do { r = it.next(); const n = performance.now(); took.push(n - t); t = n; } while (!r.done); homes.set(`${i},${j}`, r.value); if (r.value) list.push(r.value); }
}

part('homes', () => {
  let day = 0;
  const g = game([], { day: () => day }), n = list.flatMap((h) => h.birds), P = list.flatMap((h) => h.spots), shore = [], by = [], there = [];
  for (let k = 0; k < 400000 && shore.length < 400; k++) { const x = (rand() - 0.5) * 9000, z = (rand() - 0.5) * 9000; if (isl.height(x, z) < 6 && !g.wet(x, z) && g.sea(x + 14, z + 6, 0.3)) shore.push({ x, z }); }
  for (; day < 12; day++) { const on = list.filter((h) => g.here(h)); there.push(on.length); by.push(shore.filter((p) => on.some((h) => dist(h, p) < 300)).length / shore.length); }
  day = 0; took.sort((a, b) => a - b);
  console.log(`homes: ${list.length} rafts, ${n.length} otters (${list.filter((h) => h.birds.length === 1).length} alone, ${n.filter((b) => b.pup).length} with a pup), ${Math.min(...there)}–${Math.max(...there)} rafts there on a day; ${mid(P.map((p) => -isl.height(p.x, p.z))).toFixed(0)} m of water as a rule; from ${(100 * mid(by)).toFixed(0)}% of the sea's shores there's one within 300 m, on most days; a step of looking takes at most ${took.at(-3).toFixed(1)} ms`);
  assert(list.length > 8 && Math.min(...there) > 3 && mid(by) > 0.08 && mid(by) < 0.35);
  assert(n.some((b) => b.pup) && list.some((h) => h.birds.length === 1) && list.some((h) => h.birds.length > 3));
  for (const h of list) for (const p of h.spots) assert(g.sea(p.x, p.z, 3.4), h.key);
  const again = game([]);
  for (const h of list.slice(0, 6)) { again.homes = new Map(); assert.deepEqual(again.home(...h.key.split(',').map(Number)), h); }
});

/** Watch a raft for so long, and see that nothing impossible happens. */
function watch(g, f, long, each = () => {}) {
  const bad = { land: 0, bed: 0, high: 0, touch: 0, hold: 0, jump: 0, spin: 0 }, acts = {}, was = new Map();
  let what = '';
  for (let t = 0; t < long; t += D) {
    g.step(D);
    for (const d of f.birds) {
      const w = was.get(d.id), n = ACTS[d.act], h = isl.height(d.x, d.z);
      assert([d.x, d.y, d.z, d.yaw, d.pitch, d.bank, d.fish, d.since].every(Number.isFinite), `${n}: not a number`);
      acts[n] = (acts[n] ?? 0) + D;
      if (!g.sea(d.x, d.z, 0.7)) bad.land += D;
      if (d.y < h + 0.1) bad.bed += D;
      if (d.y > 0.001 || (d.y < -0.05 && !['dive', 'under', 'up', 'cruise'].includes(n))) bad.high += D;
      if ((n === 'eat' && d.bank !== HAS.urchin && d.bank !== HAS.clam) || (n === 'crack' && d.bank !== HAS.clam) || ((n === 'cradle' || n === 'fuss' || n === 'ferry') !== (d.pup && BACK.has(d.act)) && BACK.has(d.act)) || (d.pup !== (d.bank === HAS.pup))) bad.hold += D;
      if (BACK.has(d.act)) for (const o of f.birds) if (o.id > d.id && BACK.has(o.act) && dist(o, d) < 0.9) bad.touch += D;
      if (w) {
        const v = Math.hypot(d.x - w.x, d.y - w.y, d.z - w.z) / D;
        if (v > bad.jump) { bad.jump = v; what = `${w.n} (${w.mood}) to ${n} (${d.mood})`; }
        bad.spin = Math.max(bad.spin, Math.abs(Math.atan2(Math.sin(d.yaw - w.yaw), Math.cos(d.yaw - w.yaw))) / D);
      }
      was.set(d.id, { x: d.x, y: d.y, z: d.z, yaw: d.yaw, n, mood: d.mood });
    }
    each(t);
  }
  return { ...bad, what, acts };
}
const sum = (o, r, time) => { for (const k of ['land', 'bed', 'high', 'touch', 'hold']) o[k] = (o[k] ?? 0) + r[k]; if (!(o.jump >= r.jump)) { o.jump = r.jump; o.what = r.what; } o.spin = Math.max(o.spin ?? 0, r.spin); o.time = (o.time ?? 0) + time; };
const said = (o) => `of ${o.time.toFixed(0)} otter-seconds ${o.land.toFixed(1)} aground, ${o.bed.toFixed(1)} in the bottom, ${o.high.toFixed(1)} at the wrong height, ${o.touch.toFixed(1)} on top of another, ${o.hold.toFixed(1)} holding the wrong thing; at most ${o.jump.toFixed(1)} m/s (${o.what}), turning at ${o.spin.toFixed(1)} rad/s`;
const sound = (o, most) => assert(o.land < o.time * 0.002 && o.bed < o.time * 0.002 && o.high < o.time * 0.002 && o.touch < o.time * 0.01 && o.hold < 0.1 && o.jump < most && o.spin < 3);
const only1 = (h, p, more) => { const g = game([p], more); g.here = () => true; g.gather = () => {}; g.step(D); h.none = false; g.wake(h); return { g, f: g.flocks.get(h.key), p }; };

part('day', () => {
  const cost = [];
  for (const [when, hour] of [['morning', 9], ['midday', 13], ['night', 23]]) {
    const all = {}, o = {}, apart = [], down = [];
    for (const h of list.filter((_, k) => k % 2 === 0)) {
      const { g, f } = only1(h, person(h.x + 200, h.z), { hour: () => hour });
      const since = new Map(); let n = 0; const t0 = performance.now();
      const r = watch(g, f, 900, () => { for (const d of f.birds) { if (d.act === ACT.dive && !since.has(d)) since.set(d, 0); else if (d.act === ACT.under) since.set(d, since.get(d) + D); else if (d.act === ACT.up && since.has(d)) { down.push(since.get(d)); since.delete(d); } } if (n++ % 300 === 0 && f.phase === 'rest' && f.birds.length > 1) { const b = f.birds.filter((d) => BACK.has(d.act)); for (const d of b) { const m = Math.min(...b.filter((q) => q !== d).map((q) => dist(q, d))); if (m < 1e9) apart.push(m); } } });
      cost.push((performance.now() - t0) / (900 / D));
      for (const n in r.acts) all[n] = (all[n] ?? 0) + r.acts[n];
      sum(o, r, 900 * f.birds.length);
    }
    console.log(`day, ${when}: ${ACTS.map((n) => `${n} ${((100 * (all[n] ?? 0)) / o.time).toFixed(1)}%`).join(', ')}`);
    console.log(`     asleep ${((100 * (all.rest + all.doze)) / o.time).toFixed(0)}%, on its back ${((100 * ACTS.reduce((s, n) => s + (BACK.has(ACT[n]) ? all[n] ?? 0 : 0), 0)) / o.time).toFixed(0)}%; dives of ${mid(down).toFixed(0)} s (${Math.max(...down).toFixed(0)} at most); resting ${mid(apart).toFixed(1)} m from the next one`);
    console.log(`     ${said(o)}`);
    sound(o, 4);
    if (hour === 9) assert(ACTS.every((n) => n === 'rear' || all[n] > 0), `never: ${ACTS.filter((n) => !all[n])}`);
  }
  console.log(`     a raft costs the host ${mid(cost).toFixed(3)} ms a step`);
});

/** A raft at rest, and somebody r m off over open water. */
function meet(h, r, mode) {
  for (const s of h.spots) for (let k = 0; k < 24; k++) {
    const a = k * 0.2618 * 5, p = person(s.x + Math.cos(a) * r, s.z + Math.sin(a) * r, mode), g0 = game([]);
    if (!g0.sea(p.x, p.z, 0.8) || !g0.open(s, p, 0, 0.8)) continue;
    const m = only1(h, p), { g, f } = m;
    f.spot = s; f.at = { x: s.x, z: s.z }; g.turn(f, 'rest'); f.left = 1e4; f.worry = f.wary = f.trust = 0;
    for (const d of f.birds) { const q = g.slot(f, d.n); Object.assign(d, { x: q.x, z: q.z, y: 0, act: ACT.drift, mood: 'stay', fled: false, dash: 0, fish: 0 }); g.lie(f, d); }
    return m;
  }
  return null;
}
const middle = (f) => ({ x: f.birds.reduce((s, d) => s + d.x, 0) / f.birds.length, z: f.birds.reduce((s, d) => s + d.z, 0) / f.birds.length });
function approach(h, how, { mode = 'canoe', r = 70, long = 120 } = {}) {
  const m = meet(h, r, mode); if (!m) return null;
  const { g, f, p } = m, out = { ...m, look: null, off: null, dive: null, least: 1e9 };
  for (let t = 0; t < long && out.dive === null; t += D) {
    const up = f.birds.filter((d) => d.act !== ACT.dive && d.act !== ACT.under);
    if (!up.length) { out.dive = out.last; break; }
    const n = up.reduce((u, v) => (dist(u, p) < dist(v, p) ? u : v)), d = dist(n, p), v = how(f, d) * D;
    if (d > 0.5) { p.x += ((n.x - p.x) / d) * v; p.z += ((n.z - p.z) / d) * v; }
    out.last = d; out.least = Math.min(out.least, d);
    g.step(D);
    if (f.worry > 0.2) out.look ??= d;
    if (f.birds.some((q) => q.mood === 'paddle') && f.worry > 0.45) out.off ??= d;
    if (f.birds.some((q) => q.act === ACT.dive && q.dash > 0)) out.dive ??= d;
  }
  return out;
}

part('near', () => {
  const tell = (name, how, more) => {
    const s = list.map((h) => approach(h, how, more)).filter(Boolean), m = (k) => mid(s.map((r) => r[k]).filter((v) => v !== null)), b = s.filter((r) => r.dive !== null).length;
    console.log(`near: ${name.padEnd(26)} awake at ${m('look').toFixed(0)} m, paddling off at ${m('off').toFixed(0)} m, diving at ${m('dive').toFixed(0)} m (${b} of ${s.length}), nearest ${m('least').toFixed(1)} m`);
    return { look: m('look'), off: m('off'), dive: m('dive'), least: m('least'), often: b / s.length };
  };
  const easy = tell('in a canoe, easy strokes', () => 1.2, { r: 60 }), hard = tell('in a canoe, paddling hard', () => 2.8, { r: 80 });
  const boat = tell('in a boat, motor on', () => 6, { mode: 'boat', r: 150 }), swim = tell('swimming at them', () => 1, { mode: 'swim', r: 50 });
  const creep = tell('stopping when they look', (f, d) => (f.worry < 0.12 && d > 10.5 ? 1.2 : 0), { r: 50, long: 300 }), sit = tell('sitting still, 15 m off', () => 0, { r: 15, long: 240 });
  assert(boat.dive > hard.dive + 10 && boat.look > boat.dive && easy.look > easy.dive + 4);
  assert(creep.least < 13 && sit.often < 0.15 && swim.often > 0.5);
});

part('away', () => {
  const gone = [], up = [], safe = [], back = [], reared = [], o = {}; let n = 0;
  for (const h of list) {
    const r = approach(h, () => 6, { mode: 'boat', r: 120 }); if (r?.dive == null) continue;
    n++;
    const { g, f, p } = r; let out = null, seen = null, again = null;
    const w = watch(g, f, 420, (t) => {
      const under = f.birds.filter((d) => d.act === ACT.under || d.act === ACT.dive);
      if (out === null && f.birds.every((d) => d.pup || under.includes(d) || dist(d, p) > 60)) out = t;
      if (out !== null && seen === null && t > out + 3 && f.birds.some((d) => BACK.has(d.act))) { seen = t; safe.push(Math.min(...f.birds.filter((d) => BACK.has(d.act)).map((d) => dist(d, p)))); }
      if (seen !== null && again === null && f.worry < 0.1 && f.birds.every((d) => BACK.has(d.act) && dist(d, f.at) < 9)) again = t;
    });
    if (again === null && process.argv.includes('tell')) console.log(h.key, f.phase, f.left.toFixed(0), 'worry', f.worry.toFixed(2), 'wary', f.wary.toFixed(0), f.birds.map((d) => `${ACTS[d.act]}/${d.mood} ${dist(d, f.at).toFixed(0)}m${d.fled ? ' fled' : ''}`).join(', '));
    if (out !== null) gone.push(out); if (seen !== null) up.push(seen); if (again !== null) back.push(again);
    sum(o, w, 420 * f.birds.length);
  }
  console.log(`away: ${n} rafts put to flight by a boat that then stops; ${gone.length} all under or well off after ${mid(gone).toFixed(1)} s (at most ${Math.max(...gone).toFixed(1)}); the first up again after ${mid(up).toFixed(0)} s, ${mid(safe).toFixed(0)} m from it; together again after ${mid(back).toFixed(0)} s (${back.length} within 7 min)`);
  console.log(`     ${said(o)}`);
  assert(gone.length === n && mid(safe) > 30 && back.length >= n * 0.5);
  sound(o, 4);
  for (const h of list.slice(0, 10)) { const m = meet(h, 18, 'canoe'); if (!m) continue; m.g.turn(m.f, 'preen'); m.f.left = 1e4; let t = null; watch(m.g, m.f, 300, (s) => { if (t === null && m.f.birds.some((d) => d.act === ACT.rear)) t = s; }); reared.push(t); }
  console.log(`     to somebody sitting still in a canoe 18 m off, one stood up to look within 5 min in ${reared.filter((t) => t !== null).length} of ${reared.length} rafts`);
  assert(reared.filter((t) => t !== null).length > reared.length * 0.4);
});

part('friends', () => {
  const h = list.find((q) => q.birds.length > 2 && q.birds.some((b) => b.pup) && meet(q, 60, 'canoe')) ?? list.find((q) => q.birds.length > 2), { g, f, p } = meet(h, 60, 'canoe'), friend = game([]), other = { ...p, id: 'b' };
  g.people = () => [p, other]; g.turn(f, 'feed');
  let bytes = 0, off = 0, tip = 0, t = 0;
  for (let i = 0; i < 30 * 200; i++) {
    t += D; if (i > 4000 && i < 4600) { const m = dist(f.at, p); p.x += ((f.at.x - p.x) / m) * 3 * D; p.z += ((f.at.z - p.z) / m) * 3 * D; }
    g.step(D);
    if (i % 2) continue;
    const m = JSON.parse(JSON.stringify({ l: g.tell() ?? null })).l; bytes += JSON.stringify(m ?? '').length;
    if (rand() > 0.05) friend.hear(t, m);                    // (some are lost on the way)
    if (i > 90) for (const q of friend.where(true, t)) { const d = g.where(false).find((o) => o.id === q.id); assert(d && d.size === q.size); off = Math.max(off, Math.hypot(d.x - q.x, d.y - q.y, d.z - q.z)); if (q.act === ACT.under && d.act === ACT.under) tip = Math.max(tip, Math.abs(q.pitch - d.pitch)); }
  }
  console.log(`friends: ${friend.where(true, t).length} of ${g.where(false).length} otters, at most ${off.toFixed(2)} m from where they are, and ${tip.toFixed(2)} rad from how they're tipped under water; ${(bytes / 200 / 1000).toFixed(1)} KB/s`);
  assert(off < 1.2 && tip < 0.6 && friend.where(true, t).length === g.where(false).length);
  g.restore(); assert.equal(g.where(false).length, 0);
});
console.log('ok');
