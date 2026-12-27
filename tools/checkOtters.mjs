// Checks how the river otters behave without the game, on the real island: that there are enough of them, each family at places it can get in and out of the water by;
// that they mind how you come near, get away into the water, come up to look, and come ashore again; that they never swim through the land or walk on the water; that a day of
// theirs has some of everything in it; and that friends see the same.
//   node tools/checkOtters.mjs            (add a part's name to run only that: made, homes, day, near, away, friends; and a number for other luck)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createIsland } from '../src/world/island.js';
import { ACT, ACTS, ENDS, GAITS, LAND, LONG, Otters } from '../src/game/otters.js';

const only = process.argv[2], part = (name, fn) => { if (!only || only === name) { const t = performance.now(); fn(); console.log(`  (${name}: ${((performance.now() - t) / 1000).toFixed(1)} s)`); } };
const isl = createIsland(1701);
isl.useWater(isl.planWater());
let seed = Number(process.argv[3] ?? 7);
const rand = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const D = 1 / 30, mid = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : NaN; };
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const person = (x, z, mode = 'walk', id = 'host') => ({ id, x, z, yaw: 0, mode, y: Math.max(isl.height(x, z), 0) + 1.7 });
function game(all, more = {}) { let ms = 0; const g = new Otters({ island: isl, people: () => all, rand, hour: () => 9, clock: () => (ms += 1e-6), net: { event() {} }, ...more }); g.homes = homes; return g; }

part('made', () => {
  const made = JSON.parse(readFileSync(new URL('../assets/models/otter.json', import.meta.url)));
  assert.deepEqual(Object.keys(made.clips).sort(), [...ACTS].sort()); assert.deepEqual(made.ends, ENDS);
  for (const n in GAITS) assert.equal(GAITS[n], made.clips[n].speed);
  for (const n in LONG) assert.equal(LONG[n], made.clips[n].seconds);
});

const homes = new Map(), list = [], took = [];
{
  const g = game([]), N = Math.ceil(5800 / 900);
  for (let i = -N; i < N; i++) for (let j = -N; j < N; j++) { const it = g.seek(i, j); let r, t = performance.now(); do { r = it.next(); const n = performance.now(); took.push(n - t); t = n; } while (!r.done); homes.set(`${i},${j}`, r.value); if (r.value) list.push(r.value); }
}
const today = (g) => list.filter((h) => g.here(h));

part('homes', () => {
  const g = game([]), n = list.reduce((s, h) => s + h.birds.length, 0), on = today(g), P = list.flatMap((h) => h.spots);
  let shore = 0, by = 0;
  for (let k = 0; k < 40000 && shore < 1200; k++) { const x = (rand() - 0.5) * 11000, z = (rand() - 0.5) * 11000; if (g.wet(x, z) || !g.wet(x + 12, z + 5)) continue; shore++; if (on.some((h) => h.spots.some((p) => Math.hypot(p.x - x, p.z - z) < 300))) by++; }
  took.sort((a, b) => a - b);
  console.log(`homes: ${list.length} families, ${n} otters, ${on.length} there today; ${list.filter((h) => h.spots[0].level > 0).length} on fresh water; ${(P.length / list.length).toFixed(1)} places each, ${P.filter((p) => p.steep).length} of ${P.length} with a bank to plunge from; from ${((100 * by) / shore).toFixed(0)}% of the shores there's a family within 300 m today; a step of looking takes at most ${took.at(-3).toFixed(1)} ms`);
  assert(list.length > 25 && by / shore > 0.12 && by / shore < 0.7);
  assert(P.some((p) => p.steep) && P.some((p) => !p.steep));
  const again = game([]);
  for (const h of list.slice(0, 6)) { again.homes = new Map(); assert.deepEqual(again.home(...h.key.split(',').map(Number)), h); }
});

/** Watch a family for so long, and see that nothing impossible happens. */
function watch(g, f, long, each = () => {}) {
  const bad = { wood: 0, land: 0, dry: 0, bed: 0, jump: 0, spin: 0 }, acts = {}, was = new Map();
  let what = '';
  for (let t = 0; t < long; t += D) {
    g.step(D);
    for (const d of f.birds) {
      const w = was.get(d.id), h = isl.height(d.x, d.z), q = g.wet(d.x, d.z), n = ACTS[d.act];
      assert([d.x, d.y, d.z, d.yaw, d.pitch, d.fish, d.since].every(Number.isFinite), `${n}: not a number`);
      acts[n] = (acts[n] ?? 0) + D;
      if (w) {
        const m = Math.hypot(d.x - w.x, d.z - w.z), u = Math.abs(d.y - w.y), v = Math.hypot(m, u) / D;
        if (v > bad.jump) { bad.jump = v; what = `${w.n} (${w.mood}) to ${n} (${d.mood}), ${m.toFixed(2)} m on, ${(d.y - w.y).toFixed(2)} m up, water ${q ? q.deep.toFixed(2) : 'none'}`; }
        bad.spin = Math.max(bad.spin, Math.abs(Math.atan2(Math.sin(d.yaw - w.yaw), Math.cos(d.yaw - w.yaw))) / D);
      }
      if ((n === 'rest' || n === 'groom' || n === 'roll' || n === 'eat') && Math.round(d.since / D) % 30 === 0 && g.strewn(d)) bad.wood++;
      if (LAND.has(d.act)) { if (q && q.deep > 0.45) bad.dry += D; } else if (n !== 'enter' && n !== 'out') { if (!q || q.deep < 0.08) bad.land += D; if (n === 'swim' && d.y < h) bad.bed += D; }
      was.set(d.id, { x: d.x, y: d.y, z: d.z, yaw: d.yaw, n, mood: d.mood });
    }
    each(t);
  }
  return { ...bad, what, acts };
}

part('day', () => {
  const all = {}, worst = { jump: 0 }; let time = 0, bad = [0, 0, 0], changes = 0, wood = 0;
  for (const h of today(game([])).filter((_, k) => k % 3 === 0)) {
    const p = person(h.x + 110, h.z), g = game([p]); g.step(D); g.wake(h);
    const f = g.flocks.get(h.key); let at = f.at;
    const r = watch(g, f, 900, () => { if (f.at !== at) { at = f.at; changes++; } });
    for (const n in r.acts) all[n] = (all[n] ?? 0) + r.acts[n];
    time += 900 * f.birds.length; bad = [bad[0] + r.land, bad[1] + r.dry, bad[2] + r.bed]; wood += r.wood; if (r.jump > worst.jump) Object.assign(worst, r);
  }
  console.log(`day: ${ACTS.map((n) => `${n} ${((100 * (all[n] ?? 0)) / time).toFixed(1)}%`).join(', ')}; ${changes} moves along the shore; ashore ${((100 * ACTS.reduce((s, n) => s + (LAND.has(ACT[n]) ? all[n] ?? 0 : 0), 0)) / time).toFixed(0)}%`);
  console.log(`     of ${time.toFixed(0)} otter-seconds ${bad[0].toFixed(1)} swimming on land, ${bad[1].toFixed(1)} walking in deep water, ${bad[2].toFixed(1)} in the bottom, ${wood} lying by a log within 1 m; at most ${worst.jump.toFixed(1)} m/s (${worst.what}), turning at ${worst.spin.toFixed(1)} rad/s`);
  assert(ACTS.every((n) => n === 'run' || n === 'alert' || all[n] > 0), `never: ${ACTS.filter((n) => !all[n])}`);
  assert(bad[0] < time * 0.002 && bad[1] < time * 0.002 && bad[2] < time * 0.002 && wood < time * 0.02 && worst.jump < 5.5);
});

const on = (f) => f.birds.filter((d) => LAND.has(d.act));
/** A family ashore, and somebody r m off along the shore. */
function meet(h, r, mode = 'walk') {
  const s = h.spots[0];
  for (let k = 0; k < 20; k++) {
    const a = Math.atan2(-s.out[1], -s.out[0]) + (mode === 'canoe' || mode === 'boat' ? Math.PI : 0) + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.14, x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r, g0 = game([]), w = g0.wet(x, z);
    if (mode === 'canoe' || mode === 'boat' ? !w || w.deep < 0.6 : w || Math.abs(isl.height(x, z) - s.y) > 8) continue;
    const p = person(x, z, mode), g = game([p], { rand });
    if (w) p.y = w.y + 1.2;
    g.here = () => true; g.step(D); h.none = false; g.wake(h);
    const f = g.flocks.get(h.key); f.at = s; g.turn(f, 'shore'); f.left = 1e4; f.worry = f.wary = f.trust = 0;
    for (const d of f.birds) { d.spot = s; const q = g.own(f, d); Object.assign(d, { act: ACT.stand, x: q.x, z: q.z, y: isl.height(q.x, q.z), fish: 0, spot: s, catch: false, fled: false, wading: false, landing: false, wait: 0, from: null }); g.idle(f, d); }
    return { g, f, p };
  }
  return null;
}
function approach(h, how, { mode = 'walk', r = 60, long = 90 } = {}) {
  const m = meet(h, r, mode); if (!m) return null;
  const { g, f, p } = m, out = { ...m, look: null, bolt: null, least: 1e9 };
  for (let t = 0; t < long; t += D) {
    const land = on(f).filter((q) => !q.fled);
    if (!land.length) { out.bolt = out.last; break; }
    const n = land.reduce((u, v) => (dist(u, p) < dist(v, p) ? u : v)), d = dist(n, p), v = how(f, d) * D;
    if (d > 0.5) { p.x += ((n.x - p.x) / d) * v; p.z += ((n.z - p.z) / d) * v; p.y = Math.max(isl.height(p.x, p.z), g.wet(p.x, p.z)?.y ?? -9) + 1.7; }
    out.last = d; out.least = Math.min(out.least, d);
    g.step(D);
    if (f.worry > 0.2) out.look ??= d;
  }
  return out;
}

part('near', () => {
  const tell = (name, how, more) => {
    const s = list.filter((_, k) => k % 2).map((h) => approach(h, how, more)).filter(Boolean), m = (k) => mid(s.map((r) => r[k]).filter((v) => v !== null)), b = s.filter((r) => r.bolt !== null).length;
    console.log(`near: ${name.padEnd(26)} heads up at ${m('look').toFixed(0)} m, all off at ${m('bolt').toFixed(0)} m (${b} of ${s.length}), nearest ${m('least').toFixed(1)} m`);
    return { look: m('look'), bolt: m('bolt'), least: m('least'), often: b / s.length };
  };
  const walk = tell('walking straight at them', () => 2.4), run = tell('running', () => 5.5, { r: 80 });
  const boat = tell('in a boat, motor on', () => 6, { mode: 'boat', r: 80 }), easy = tell('in a canoe, easy strokes', () => 1.4, { mode: 'canoe', r: 50, long: 120 });
  const creep = tell('stopping when they look', (f, d) => (f.worry < 0.12 && d > 8.5 ? 1.4 : 0), { long: 300 }), sit = tell('sitting still, 15 m off', () => 0, { r: 15, long: 200 });
  assert(run.bolt > walk.bolt + 4 && boat.bolt > run.bolt && walk.look > walk.bolt + 5 && walk.often > 0.9);
  assert(creep.least < 11 && sit.often < 0.15 && easy.least < walk.bolt);
});

part('away', () => {
  const gone = [], up = [], back = []; let n = 0, worst = { jump: 0 }, time = 0, bad = [0, 0, 0];
  for (const h of list.filter((_, k) => k % 2 === 0)) {
    const r = approach(h, () => 4, { r: 45 }); if (r?.bolt == null) continue;
    n++;
    const { g, f, p } = r; let out = null, seen = null, again = null;
    const w = watch(g, f, 400, (t) => {
      if (out === null && !on(f).length) out = t;
      if (out !== null && seen === null && f.birds.some((d) => d.act === ACT.float && dist(d, p) < 60)) seen = t;
      if (t > 40 && t < 50) { p.x -= f.at.out[0] * 0; const s = h.spots[0]; p.x -= s.out[0] * 4 * D; p.z -= s.out[1] * 4 * D; }                    // and they step back
      if (out !== null && again === null && f.birds.some((d) => LAND.has(d.act))) again = t;
    });
    if (out !== null) gone.push(out); if (seen !== null) up.push(seen); if (again !== null) back.push(again);
    time += 400 * f.birds.length; bad = [bad[0] + w.land, bad[1] + w.dry, bad[2] + w.bed]; if (w.jump > worst.jump) worst = w;
  }
  console.log(`away: ${n} families put to flight; ${gone.length} all in the water, after ${mid(gone).toFixed(1)} s (at most ${Math.max(...gone).toFixed(1)}); a head up to look within 60 m after ${mid(up).toFixed(0)} s (${up.length}); ashore again after ${mid(back).toFixed(0)} s (${back.length} within 7 min)`);
  console.log(`     ${bad[0].toFixed(1)} s swimming on land, ${bad[1].toFixed(1)} walking in deep water, ${bad[2].toFixed(1)} in the bottom, of ${time}; at most ${worst.jump.toFixed(1)} m/s (${worst.what})`);
  assert(gone.length === n && Math.max(...gone) < 14 && up.length > n * 0.7 && back.length > n * 0.6);
  assert(bad[0] < time * 0.002 && bad[1] < time * 0.002 && bad[2] < time * 0.002 && worst.jump < 6);
});

part('friends', () => {
  const h = list.find((q) => q.birds.length > 2), { g, f, p } = meet(h, 40), friend = game([]), other = { ...p, id: 'b' };
  g.people = () => [p, other];
  let bytes = 0, off = 0, t = 0;
  for (let i = 0; i < 30 * 150; i++) {
    t += D; if (i > 600 && i < 1000) { const s = h.spots[0], m = dist(s, p); p.x += ((s.x - p.x) / m) * 3 * D; p.z += ((s.z - p.z) / m) * 3 * D; }
    g.step(D);
    if (i % 2) continue;
    const m = JSON.parse(JSON.stringify({ l: g.tell() ?? null })).l; bytes += JSON.stringify(m ?? '').length;
    if (rand() > 0.05) friend.hear(t, m);                    // (some are lost on the way)
    if (i > 90) for (const q of friend.where(true, t)) { const d = g.where(false).find((o) => o.id === q.id); assert(d && d.size === q.size); off = Math.max(off, Math.hypot(d.x - q.x, d.y - q.y, d.z - q.z)); }
  }
  console.log(`friends: ${friend.where(true, t).length} of ${g.where(false).length} otters, at most ${off.toFixed(2)} m from where they are; ${(bytes / 150 / 1000).toFixed(1)} KB/s`);
  assert(off < 1.2 && friend.where(true, t).length === g.where(false).length);
  g.restore(); assert.equal(g.where(false).length, 0);
});
console.log('ok');
