// Checks how the minks behave without the game, on the real island: that there are enough of them, each with a beat along the water and a den; that they mind how you come near, get out
// of sight, and look out again; that they never go through a boulder or a tree, over the water or under the land; that a day of theirs has some of everything in it; and that friends see the same.
//   node tools/checkMinks.mjs            (add a part's name to run only that: made, homes, day, near, away, friends; and a number for other luck)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createIsland } from '../src/world/island.js';
import { ACT, ACTS, ENDS, FEMALE, GAITS, LAND, LONG, Minks } from '../src/game/minks.js';

const only = process.argv[2], part = (name, fn) => { if (!only || only === name) { const t = performance.now(); fn(); console.log(`  (${name}: ${((performance.now() - t) / 1000).toFixed(1)} s)`); } };
const isl = createIsland(1701);
isl.useWater(isl.planWater());
let seed = Number(process.argv[3] ?? 7);
const rand = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const D = 1 / 30, mid = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : NaN; };
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const person = (x, z, mode = 'walk', id = 'host') => ({ id, x, z, yaw: 0, mode, y: Math.max(isl.height(x, z), 0) + 1.7 });
function game(all, more = {}) { let ms = 0; const g = new Minks({ island: isl, people: () => all, rand, hour: () => 9, clock: () => (ms += 1e-6), net: { event() {} }, ...more }); g.homes = homes; return g; }

part('made', () => {
  const made = JSON.parse(readFileSync(new URL('../assets/models/mink.json', import.meta.url)));
  assert.deepEqual(Object.keys(made.clips).sort(), ACTS.filter((n) => n !== 'hid').sort()); assert.deepEqual(made.ends, ENDS); assert.equal(made.sizes.female, FEMALE);
  for (const n in GAITS) assert.equal(GAITS[n], made.clips[n].speed);
  for (const n in LONG) assert.equal(LONG[n], made.clips[n].seconds);
});

const homes = new Map(), list = [], took = [];
{
  const g = game([]), N = Math.ceil(5800 / g.K.CELL);
  for (let i = -N; i < N; i++) for (let j = -N; j < N; j++) { const it = g.seek(i, j); let r, t = performance.now(); do { r = it.next(); const n = performance.now(); took.push(n - t); t = n; } while (!r.done); homes.set(`${i},${j}`, r.value); if (r.value) list.push(r.value); }
}

part('homes', () => {
  const g = game([]), on = list.filter((h) => g.here(h)), P = list.flatMap((h) => h.posts), share = (n) => ((100 * n) / P.length).toFixed(0);
  let shore = 0, by = 0;
  for (let k = 0; k < 60000 && shore < 1200; k++) { const x = (rand() - 0.5) * 11000, z = (rand() - 0.5) * 11000; if (g.wet(x, z) || !g.wet(x + 12, z + 5)) continue; shore++; if (on.some((h) => h.posts.some((p) => Math.hypot(p.x - x, p.z - z) < 200))) by++; }
  took.sort((a, b) => a - b);
  console.log(`homes: ${list.length} minks, ${on.length} there today; ${list.filter((h) => h.posts[0].level > 0).length} on fresh water; beats of ${mid(list.map((h) => h.posts.length))} posts, ${mid(list.map((h) => h.dens.length))} dens; water to dive in at ${share(P.filter((p) => p.off).length)}% of posts, a bank to plunge from at ${share(P.filter((p) => p.steep).length)}%; from ${((100 * by) / shore).toFixed(0)}% of the shores there's one within 200 m today; ${(took.reduce((a, b) => a + b) / homes.size).toFixed(0)} ms to look a square over, a step of it ${took.at(-20).toFixed(1)} ms at most`);
  assert(list.length > 40 && by / shore > 0.12 && by / shore < 0.7);
  assert(P.some((p) => p.steep) && P.some((p) => p.off && !p.steep));
  let close = 1e9;
  for (const h of list) for (const o of list) if (o !== h && dist(h, o) < 400) for (const p of h.posts) for (const q of o.posts) close = Math.min(close, dist(p, q));
  console.log(`       no two beats nearer than ${close.toFixed(0)} m to one another`);
  assert(close > 6);
  const again = game([]);
  for (const h of list.slice(0, 6)) { again.homes = new Map(); assert.deepEqual(again.home(...h.key.split(',').map(Number)), h); }
});

/** Watch one for so long, and see that nothing impossible happens. */
function watch(g, f, long, each = () => {}) {
  const d = f.birds[0], bad = { through: 0, land: 0, dry: 0, bed: 0, jump: 0, stuck: 0 }, acts = {};
  let w = null, what = '', still = 0;
  for (let t = 0; t < long; t += D) {
    g.step(D);
    const h = isl.height(d.x, d.z), q = g.wet(d.x, d.z), n = ACTS[d.act];
    assert([d.x, d.y, d.z, d.yaw, d.pitch, d.bank, d.fish, d.since].every(Number.isFinite), `${n}: not a number`);
    acts[n] = (acts[n] ?? 0) + D;
    if (w && n !== 'hid' && w.n !== 'hid') {                              // (what it does under there is its own business)
      const m = Math.hypot(d.x - w.x, d.z - w.z), v = Math.hypot(m, d.y - w.y) / D;
      if (v > bad.jump) { bad.jump = v; what = `${w.n} (${w.mood}) to ${n} (${d.mood}), ${m.toFixed(2)} m on, ${(d.y - w.y).toFixed(2)} m up, water ${q ? q.deep.toFixed(2) : 'none'}`; }
      still = d.mood === 'go' && !d.pause && m < 0.002 ? still + D : 0; bad.stuck = Math.max(bad.stuck, still);
    }
    if (n !== 'hid' && Math.round(t / D) % 6 === 0 && g.solids(d, -0.12).some((s) => !f.home.dens.some((o) => o.x === s.x && o.z === s.z))) bad.through += 6 * D;
    if (LAND.has(d.act)) { if (q && q.deep > 0.2) bad.dry += D; } else if (n !== 'enter' && n !== 'out') { if (!q || q.deep < 0.04) bad.land += D; if (n === 'swim' && d.y < h) bad.bed += D; }
    w = { x: d.x, y: d.y, z: d.z, n, mood: d.mood };
    each(t);
  }
  return { ...bad, what, acts };
}
const HOW = (time, r) => `of ${time.toFixed(0)} s ${r.land.toFixed(1)} swimming on land, ${r.dry.toFixed(1)} walking in deep water, ${r.bed.toFixed(1)} in the bottom, ${r.through.toFixed(1)} in a trunk or a boulder, stuck for ${r.stuck.toFixed(1)}; at most ${r.jump.toFixed(1)} m/s (${r.what})`;
const sum = (all) => { const o = { through: 0, land: 0, dry: 0, bed: 0, jump: 0, stuck: 0 }; for (const r of all) { for (const n of ['through', 'land', 'dry', 'bed']) o[n] += r[n]; o.stuck = Math.max(o.stuck, r.stuck); if (r.jump > o.jump) { o.jump = r.jump; o.what = r.what; } } return o; };
const fine = (time, r) => assert(r.land < time * 0.002 && r.dry < time * 0.003 && r.bed < time * 0.003 && r.through < time * 0.004 && r.stuck < 2 && r.jump < 4.5);

part('day', () => {
  const all = {}, got = []; let time = 0, roam = [];
  for (const h of list.filter((_, k) => k % 2 === 0)) {
    const p = person(h.x + 110, h.z), g = game([p], { rand }); g.here = () => true; g.step(D); h.none = false; g.wake(h);
    const f = g.flocks.get(h.key), seen = new Set(), r = watch(g, f, 900, () => seen.add(f.birds[0].at));
    for (const n in r.acts) all[n] = (all[n] ?? 0) + r.acts[n];
    time += 900; got.push(r); roam.push(seen.size / h.posts.length);
  }
  const r = sum(got), out = 1 - all.hid / time;
  console.log(`day: ${ACTS.map((n) => `${n} ${((100 * (all[n] ?? 0)) / time).toFixed(1)}%`).join(', ')}; out of its den ${(100 * out).toFixed(0)}%; goes over ${(100 * mid(roam)).toFixed(0)}% of its beat in 15 min`);
  console.log(`     ${HOW(time, r)}`);
  assert(ACTS.every((n) => n === 'run' || n === 'alert' || all[n] > 0), `never: ${ACTS.filter((n) => !all[n])}`);
  assert(out > 0.4 && out < 0.85); fine(time, r);
});

/** One out at a post, and somebody r m off. */
function meet(h, r, mode = 'walk') {
  for (let k = 0; k < 40; k++) {
    const n = Math.floor(rand() * h.posts.length), s = h.posts[n], a = Math.atan2(-s.out[1], -s.out[0]) + (mode === 'boat' || mode === 'canoe' ? Math.PI : 0) + (rand() - 0.5) * 2.4, x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r, g0 = game([]), w = g0.wet(x, z);
    if (mode === 'canoe' || mode === 'boat' ? !w || w.deep < 0.6 : w || Math.abs(isl.height(x, z) - s.y) > 8) continue;
    const p = person(x, z, mode), g = game([p], { rand });
    if (w) p.y = w.y + 1.2;
    g.here = () => true; g.step(D); h.none = false; g.wake(h);
    const f = g.flocks.get(h.key), d = f.birds[0]; f.phase = 'out'; f.left = 1e4; f.worry = f.wary = f.trust = 0;
    Object.assign(d, { x: s.x, z: s.z, y: s.y, at: n, spot: s, act: ACT.stand, mood: 'stay', left: 1, fish: 0, bank: 0, fled: false, busy: 1, pause: 0 });
    return { g, f, p, d };
  }
  return null;
}
function approach(h, how, { mode = 'walk', r = 45, long = 60 } = {}) {
  const m = meet(h, r, mode); if (!m) return null;
  const { g, f, p, d } = m, out = { ...m, look: null, bolt: null, least: 1e9 };
  for (let t = 0; t < long; t += D) {
    const n = dist(d, p), v = how(f, n) * D;
    if (d.fled) { out.bolt = n; break; }
    if (d.act === ACT.hid || !LAND.has(d.act)) break;
    if (n > 0.5) { p.x += ((d.x - p.x) / n) * v; p.z += ((d.z - p.z) / n) * v; p.y = Math.max(isl.height(p.x, p.z), g.wet(p.x, p.z)?.y ?? -9) + 1.7; }
    out.least = Math.min(out.least, n);
    g.step(D);
    if (f.worry > 0.2) out.look ??= n;
  }
  return out;
}

part('near', () => {
  const tell = (name, how, more) => {
    const s = list.map((h) => approach(h, how, more)).filter(Boolean), m = (k) => mid(s.map((r) => r[k]).filter((v) => v !== null)), b = s.filter((r) => r.bolt !== null).length;
    console.log(`near: ${name.padEnd(26)} looks up at ${m('look').toFixed(0)} m, off at ${m('bolt').toFixed(0)} m (${b} of ${s.length}), nearest ${m('least').toFixed(1)} m`);
    return { look: m('look'), bolt: m('bolt'), least: m('least'), often: b / s.length };
  };
  const walk = tell('walking straight at it', () => 2.4), run = tell('running', () => 5.5, { r: 60 }), boat = tell('in a boat, motor on', () => 6, { mode: 'boat', r: 60 });
  const creep = tell('stopping when it looks', (f, d) => (f.worry < 0.12 && d > 5 ? 1.3 : 0), { long: 200 }), sit = tell('sitting still, 8 m off', () => 0, { r: 8, long: 120 });
  assert(run.bolt > walk.bolt + 3 && boat.bolt > run.bolt && walk.look > walk.bolt + 3 && walk.often > 0.6);
  assert(creep.least < 9 && sit.often < 0.15);
});

part('away', () => {
  const gone = [], up = [], where = { hid: 0, water: 0, still: 0 }, got = [], offs = []; let n = 0, time = 0;
  for (const h of [...list, ...list]) {
    const r = approach(h, () => 3, { r: 35 }); if (r?.bolt == null) continue;
    n++;
    const { g, f, d, p } = r; let out = null, again = null, most = 0;
    got.push(watch(g, f, 150, (t) => {
      if (out === null && (d.act === ACT.hid || d.act === ACT.swim)) { out = t; where[d.act === ACT.hid ? 'hid' : 'water']++; }
      if (out !== null && again === null && t > out + 1 && d.act !== ACT.hid && d.act !== ACT.swim && dist(d, p) < 45) again = t;
      most = Math.max(most, dist(d, p));
      if (t > 5 && t < 9) { const m = dist(d, p) || 1; p.x += ((p.x - d.x) / m) * 2 * D; p.z += ((p.z - d.z) / m) * 2 * D; p.y = isl.height(p.x, p.z) + 1.7; }           // and they step back
    }));
    time += 150; if (out !== null) gone.push(out); else { where.still++; offs.push(most); } if (again !== null) up.push(again);
  }
  const r = sum(got);
  console.log(`away: ${n} put to flight; ${where.hid} under a boulder, ${where.water} under water, after ${mid(gone).toFixed(1)} s (at most ${Math.max(...gone).toFixed(1)}), ${where.still} never (they were ${mid(offs).toFixed(0)} m off by then); looking out again after ${mid(up).toFixed(0)} s (${up.length})`);
  console.log(`     ${HOW(time, r)}`);
  assert(gone.length > n * 0.8 && mid(gone) < 6 && up.length > n * 0.7); fine(time, r);
});

part('quiet', () => {
  // somebody sitting on the shore, right by its beat: how near does it come?
  const least = [], first = []; let fled = 0;
  for (const h of list) {
    const m = meet(h, 9); if (!m) continue;
    const { g, f, d, p } = m; f.phase = 'out'; let n = 1e9;
    for (let t = 0; t < 600; t += D) { g.step(D); if (d.fled) fled++; if (d.act !== ACT.hid && d.act !== ACT.swim) n = Math.min(n, dist(d, p)); }
    least.push(n);
  }
  console.log(`quiet: to somebody sitting still 9 m from it, it comes within ${mid(least).toFixed(1)} m in ten minutes (${least.filter((v) => v < 5).length} of ${least.length} within 5 m); running from them ${(fled * D).toFixed(1)} s in all`);
  assert(mid(least) < 9 && fled * D < least.length);
});

part('friends', () => {
  const { g, f, p, d } = meet(list.find((q) => q.posts.some((s) => s.off)), 30), friend = game([]), other = { ...p, id: 'b' };
  g.people = () => [p, other];
  let bytes = 0, off = 0, t = 0, n = 0;
  for (let i = 0; i < 30 * 200; i++) {
    t += D; g.step(D);
    if (i % 2) continue;
    const m = JSON.parse(JSON.stringify({ l: g.tell() ?? null })).l; bytes += JSON.stringify(m ?? '').length;
    if (rand() > 0.05) friend.hear(t, m);                    // (some are lost on the way)
    if (i > 90) for (const q of friend.where(true, t)) { const o = g.where(false).find((k) => k.id === q.id); assert(o && o.size === q.size); if (o.act !== ACT.hid) { n++; off = Math.max(off, Math.hypot(o.x - q.x, o.y - q.y, o.z - q.z)); } }
  }
  console.log(`friends: at most ${off.toFixed(2)} m from where it is, in ${n} looks; ${(bytes / 200 / 1000).toFixed(2)} KB/s`);
  assert(n > 100 && off < 1);
  g.restore(); assert.equal(g.where(false).length, 0);
});
console.log('ok');
