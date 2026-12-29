// Checks how the orca family passes, without the game, on the real island: that the numbers are those of the model; that there's a way past in deep enough water; that one movement
// begins just where the last ended, each in water deep enough for it, and none swims in the bottom or into another; that they keep together but don't breathe all at once; that they
// keep clear of a boat and come up under nobody; that they never come on a day with humpbacks; and that friends see the same.
// And that seals, sea lions and sea otters take to the shore, the rock and each other as they pass, and are themselves again after it.
//   node tools/checkOrcas.mjs            (add a part's name to run only that: made, ways, alone, near, days, friends, dread)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createIsland } from '../src/world/island.js';
import { ACT as LION, SeaLions } from '../src/game/seaLions.js';
import { ACT as OTTER, SeaOtters } from '../src/game/seaOtters.js';
import { ACT as SEAL, Seals } from '../src/game/seals.js';
import { Humpbacks } from '../src/game/humpbacks.js';
import { ACTS, BLOWS, END, FAMILY, LEAPS, LONG, middle, NEEDS, Orcas, PLACES, rate, showing, SIZES, SPEED, START, UNDER } from '../src/game/orcas.js';

const only = process.argv[2], part = (name, fn) => { if (!only || only === name) { const t = performance.now(); fn(); console.log(`  (${name}: ${((performance.now() - t) / 1000).toFixed(1)} s)`); } };
const isl = createIsland(1701);
isl.useWater(isl.planWater());
let seed = 7;
const rand = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const D = 1 / 30, RAD = Math.PI / 180, far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
const P = (x, z, mode, y = 1.6) => ({ id: 'host', x, z, y, yaw: 0, mode });
function game(all, more = {}) { let ms = 0; return new Orcas({ island: more.island ?? isl, people: () => all, rand, clock: () => (ms += 1000 / 15), net: { event() {} }, ...more }); }
/** Places on the shore, all round the island. */
function shores(I, n) { const out = []; for (let k = 0; out.length < n && k < 400000; k++) { const x = (rand() - 0.5) * 9000, z = (rand() - 0.5) * 9000, e = I.inland(x, z); if (e > 5 && e < 20 && I.height(x, z) > 0.8) out.push({ x, z }); } return out; }

part('made', () => {
  const made = JSON.parse(readFileSync(new URL('../assets/models/orca.json', import.meta.url)));
  assert.deepEqual(FAMILY, made.whales.map((w) => w.name)); assert.deepEqual(SIZES, made.whales.map((w) => w.size)); assert.equal(SPEED, made.clips.swim.speed); assert.equal(LEAPS, made.clips.porpoise.speed); assert.equal(UNDER, made.depth);
  for (const n in made.clips) { assert.equal(LONG[n], made.clips[n].seconds, n); if (n !== 'swim') assert.equal(NEEDS[n], made.clips[n].needs, n); assert.equal(rate(n, 0.72), made.clips[n].goes === 'fall' ? 1 / Math.sqrt(0.72) : 1 / 0.72, n); }
  for (const n in START) assert.deepEqual(START[n], [made.clips[n].start.up, made.clips[n].start.tip], n);
  for (const n in END) { const e = made.clips[n].end; assert.deepEqual(END[n], [e.on, e.up, e.tip], n); }
  for (const n in BLOWS) assert.equal(BLOWS[n], made.clips[n].blows[0], n);
  for (const n in PLACES) { const p = made.family.places[n]; assert.deepEqual(PLACES[n], [n === 'calf' ? 7.9 : p.right, p.behind, p.late, p.vary], n); }          // (the calf a little wider, for the room to swerve)
});

part('ways', () => {
  for (const s of [1701, 7, 42]) {
    const I = s === 1701 ? isl : createIsland(s), at = shores(I, 40), off = [], deep = [], ms = []; let sees = 0;
    for (const p of at) {
      const g = game([P(p.x, p.z, 'walk', I.height(p.x, p.z) + 1.6)], { island: I }); g.today = () => true;
      for (let k = 0; k < 400 && !g.pod; k++) { const t = performance.now(); g.watch(); ms.push(performance.now() - t); }
      if (!g.pod) continue;
      sees++; off.push(Math.min(...g.pod.way.map((q) => far(q, p)))); deep.push(Math.min(...g.pod.way.map((q) => g.deep(q.x, q.z))));
    }
    console.log(`ways: seed ${s}: past ${sees} of ${at.length} places on the shore, ${Math.min(...off).toFixed(0)} to ${Math.max(...off).toFixed(0)} m off at the nearest (middling ${median(off).toFixed(0)}); the shallowest on the way ${Math.min(...deep).toFixed(0)} m, middling ${median(deep).toFixed(0)}; a look takes at most ${Math.max(...ms).toFixed(1)} ms`);
    assert(sees > 20 && median(off) < 280);
  }
});

/** Lets them live, and looks out for what can't be. */
function watch(g, T, each = () => {}) {
  const wrong = { jump: 0, join: 0, bottom: 0, shallow: 0, into: 0, air: 0, turn: 0 }, seen = {}, was = new Map(), blows = new Map(), starts = {}, say = [], spread = []; let n = 0, worst = 0, close = 1e9;
  const tell = (s) => { if (process.env.WHY) say.push(s); };
  for (let t = 0; t < T; t += D) {
    if (each(t) === false) break; g.step(D);
    const W = g.pod?.whales ?? []; if (!g.pod && t > 1) break;
    if (Math.round(t / D) % 60 === 0 && W.length) spread.push(Math.max(...W.map((d) => far(middle(d), middle(W[0])))));
    if (process.env.WHY && Math.round(t / D) % 300 === 0) for (const d of W) { const e = far(middle(d), middle(W[0])); if (e > 45) say.push(`far ${d.name} ${ACTS[d.act]} ${d.mood} what ${d.what} linger ${d.linger} phase ${g.pod.phase} gone ${g.pod.gone} mother ${ACTS[W[0].act]} ${W[0].mood} deep ${g.deep(d.x, d.z).toFixed(1)} off ${e.toFixed(1)}`); }
    for (const d of W) {
      n++; const a = ACTS[d.act], w = was.get(d.id), m = middle(d), S = d.size; seen[a] = (seen[a] ?? 0) + D;
      if (a === 'swim' && -d.y > g.deep(d.x, d.z) - 0.9 * S) { wrong.bottom++; tell(`bottom ${d.name} ${d.mood} y ${d.y.toFixed(1)} deep ${g.deep(d.x, d.z).toFixed(1)}`); }
      if (d.y > 0.01 || (!['swim', 'settle', 'sink'].includes(a) && (d.y !== 0 || d.tip !== 0))) wrong.air++;
      if (w && w.act !== a) {
        starts[a] = (starts[a] ?? 0) + 1;
        if (a in START) { const e = w.act === 'swim' ? Math.abs(w.y - START[a][0] * S) : NaN, q = Math.abs(w.tip - START[a][1] * RAD); worst = Math.max(worst, e); if (!(e < 0.13 && q < 0.05)) { wrong.join++; tell(`join ${w.act}→${a} ${d.name} ${e.toFixed(2)} m ${q.toFixed(2)}`); } }
        if (a in NEEDS) { const on = (END[a]?.[0] ?? 0) * S; let least = 999; for (let s = 0; s <= on; s += 3) least = Math.min(least, g.deep(d.x - Math.sin(d.yaw) * s, d.z - Math.cos(d.yaw) * s)); if (least < NEEDS[a] * S) { wrong.shallow++; tell(`shallow ${a} ${d.name} ${least.toFixed(1)}`); } }
      }
      if (w) { const v = far(w.m, m) / D; if (v > 9.5) { wrong.jump++; tell(`jump ${w.act}→${a} ${d.name} ${v.toFixed(1)} m/s`); } if (Math.abs(Math.atan2(Math.sin(d.yaw - w.yaw), Math.cos(d.yaw - w.yaw))) / D > 0.45) { wrong.turn++; tell(`turn ${a} ${d.name}`); } }
      if (a in BLOWS && d.at >= BLOWS[a] && !(w && w.act === a && w.at >= BLOWS[a] && w.at <= d.at)) (blows.get(d.name) ?? blows.set(d.name, []).get(d.name)).push(t);
      was.set(d.id, { act: a, at: d.at, x: d.x, y: d.y, z: d.z, yaw: d.yaw, tip: d.tip, m });
      for (const o of W) if (o.whale > d.whale && Math.abs(o.y - d.y) < 2.5 && showing(d) && showing(o)) {          // side by side they may lie close: how far apart across, or along
        const q = middle(o), dx = q.x - m.x, dz = q.z - m.z, fx = -Math.sin(d.yaw), fz = -Math.cos(d.yaw), on = Math.abs(dx * fx + dz * fz), over = Math.abs(dx * -fz + dz * fx), room = over / (0.75 * (S + o.size)) ; if (on < 2.6 * (S + o.size)) close = Math.min(close, over - 0.5 * (S + o.size)); if (on < 2.6 * (S + o.size) && room < 1) { wrong.into++; tell(`into ${d.name} ${a} ${o.name} ${ACTS[o.act]} ${over.toFixed(1)}`); }
      }
    }
  }
  if (process.env.WHY) { const c = {}; for (const s of say) { const k = s.replace(/-?\d+\.\d+/g, '#'); (c[k] ??= [0, s])[0]++; } console.log(Object.values(c).sort((a, b) => b[0] - a[0]).slice(0, 25).map(([k, s]) => `${k}× ${s}`).join('\n')); }
  return { wrong, seen, n, worst, blows, starts, close, spread };
}

part('alone', () => {
  const total = {}, wrong = {}, starts = {}, gaps = [], dives = [], lasts = [], spread = [], after = []; let n = 0, worst = 0, close = 1e9, near = 0, tried = 0;
  for (const p of shores(isl, 60)) {
    const g = game([P(p.x, p.z, 'walk', isl.height(p.x, p.z) + 1.6)]); let at = null;
    for (let k = 0; k < 60 && !at; k++) { const a = rand() * 6.28, r = 100 + rand() * 350, q = { x: p.x + Math.cos(a) * r, z: p.z + Math.sin(a) * r }; if (g.passing({ ...p, y: 3 }, q.x, q.z) > -3.6 && g.begin(q)) at = q; }
    if (!at) continue;
    tried++;
    let t1 = 0, best = 1e9; const r = watch(g, 3000, (t) => { t1 = t; for (const d of g.pod?.whales ?? []) if (showing(d)) best = Math.min(best, far(middle(d), p)); });
    n += r.n; worst = Math.max(worst, r.worst); close = Math.min(close, r.close); lasts.push(t1); spread.push(...r.spread); if (best < 400) near++;
    for (const k in r.seen) total[k] = (total[k] ?? 0) + r.seen[k]; for (const k in r.wrong) wrong[k] = (wrong[k] ?? 0) + r.wrong[k]; for (const k in r.starts) starts[k] = (starts[k] ?? 0) + r.starts[k];
    const M = r.blows.get('mother') ?? [];
    for (let k = 1; k < M.length; k++) (M[k] - M[k - 1] > 38 ? dives : gaps).push(M[k] - M[k - 1]);
    for (const [who, b] of r.blows) if (who !== 'mother') for (const t of b) { const e = Math.min(...M.map((q) => Math.abs(q - t))); if (e < 12) after.push(e); }
  }
  const sum = Object.values(total).reduce((a, b) => a + b, 0), one = after.filter((e) => e < 0.15).length / after.length;
  console.log(`alone: ${tried} times past, ${(median(lasts) / 60).toFixed(0)} min each (${(Math.min(...lasts) / 60).toFixed(0)} to ${(Math.max(...lasts) / 60).toFixed(0)}); seen within 400 m ${near} times; from the mother to whoever is furthest off: middling ${median(spread).toFixed(0)} m, at most ${Math.max(...spread).toFixed(0)}`);
  console.log(`  ${Object.entries(total).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${((v / sum) * 100).toFixed(1)}%`).join(', ')}; begun: ${Object.entries(starts).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  console.log(`  the mother blows ${median(gaps).toFixed(0)} s apart (${Math.min(...gaps).toFixed(0)} to ${Math.max(...gaps).toFixed(0)}), ${median(dives).toFixed(0)} s down (${Math.min(...dives).toFixed(0)} to ${Math.max(...dives).toFixed(0)}); the others middling ${median(after).toFixed(1)} s from her, ${(one * 100).toFixed(0)}% at the same moment; one follows on another within ${(worst * 100).toFixed(1)} cm; never less than ${close.toFixed(1)} m of water between two; of ${n} moments wrong: ${JSON.stringify(wrong)}`);
  assert(tried > 30); for (const k of ['jump', 'join', 'shallow', 'air', 'turn']) assert.equal(wrong[k], 0, k); assert(wrong.bottom < n * 0.001); assert(wrong.into < n * 0.002); assert(one < 0.15);
  for (const a of ACTS) assert(a === 'swim' || starts[a] > 0, `never seen: ${a}`);
  assert(near > tried * 0.75);
});

part('near', () => {
  const say = [];
  for (const [mode, v] of [['boat', 9], ['boat', 3], ['canoe', 2.4], ['canoe', 0.6]]) {
    const at = [], under = []; let tried = 0;
    for (const s of shores(isl, 26)) {
      const p = P(s.x, s.z, mode), g = game([p]), q = g.call(s.x, s.z); if (!q) continue;
      tried++; let hit = 1e9, asked = false;
      const W0 = g.pod.way[g.pod.near + 3]; p.x = W0.x; p.z = W0.z;                              // out in the boat, by their way
      watch(g, 700, (t) => {
        const up = (g.pod?.whales ?? []).filter(showing); if (!g.pod) return false;
        if (t > 40 && up.length) {                                                              // after whoever's up, straight at it
          const m = up.map((d) => middle(d)).reduce((a, b) => (far(a, p) < far(b, p) ? a : b)), e = far(m, p), c = e > 4 ? (v * D) / e : 0; p.x += (m.x - p.x) * c; p.z += (m.z - p.z) * c;
          if (!asked && g.pod.met) { asked = true; at.push(e); }
        }
        for (const d of up) { const a = ACTS[d.act]; if ((a === 'rise' || a === 'breach') && d.at < 1.9 * D) hit = Math.min(hit, far(p, middle({ ...d, at: a === 'rise' ? 2.3 : 3.5 }))); }          // (as they set about it: where they'd come out)
      });
      if (hit < 1e9) under.push(hit);
    }
    say.push(`${mode} at ${v} m/s: they go at ${at.length ? `${median(at).toFixed(0)} m` : 'no distance'} (${at.length} of ${tried} times), and come up ${under.length ? `no nearer than ${Math.min(...under).toFixed(0)} m, middling ${median(under).toFixed(0)}` : 'no more'}`);
    if (under.length) assert(Math.min(...under) > 18, 'one came up under a boat');
  }
  console.log(`near: ${say.join('; ')}`);
});

part('days', () => {
  for (const s of [1701, 7, 42]) {
    const I = s === 1701 ? isl : createIsland(s); let n = 0; const first = [];
    for (let k = 0; k < 300; k++) { const more = { island: I, day: () => k, net: {}, people: () => [] }, h = new Humpbacks(more), o = new Orcas({ ...more, kept: () => h.today() }); if (o.today() && !o.kept()) { n++; if (first.length < 6) first.push(k); } }
    console.log(`days: seed ${s}: on ${n} of 300 days, the first of them days ${first.join(', ')}`); assert(n > 35 && n < 85);
  }
  let day = 0, hour = 9; const p = shores(isl, 30).find((q) => { const g = game([P(q.x, q.z, 'walk', 4)]); g.today = () => true; for (let k = 0; k < 400 && !g.pod; k++) g.step(0.2); return g.pod; }), all = [P(p.x, p.z, 'walk', 4)], h = new Humpbacks({ island: isl, net: {}, people: () => [], day: () => day }), g = game(all, { day: () => day, hour: () => hour, kept: () => h.today() }); let came = 0;
  for (day = 0; day < 30; day++) { for (let k = 0; k < 400; k++) g.step(0.2); if (g.pod) { came++; assert(!h.today(), 'with humpbacks'); } g.passed(); for (let k = 0; k < 400; k++) g.step(0.2); assert(!g.pod, 'twice in a day'); }
  console.log(`  somebody on the shore from morning on saw them come on ${came} of 30 days`); assert(came > 0);
  hour = 23; day = 40; for (let k = 0; k < 3000; k++) { if (k % 500 === 0) day++; g.step(0.2); } assert(!g.pod, 'they came at night');
});

part('friends', () => {
  const s = shores(isl, 30).find((q) => game([P(q.x, q.z, 'walk', 4)]).call(q.x, q.z)), g = game([P(s.x, s.z, 'walk', 4)]), f = game([]); assert(g.call(s.x, s.z)); let bytes = 0, off = 0, n = 0, acts = 0; const past = [], T = 420, LATE = 0.12;
  for (let k = 0; k < T / D; k++) {
    g.step(D); const t = k * D; past.push([t, g.where(false).map((d) => ({ ...d, m: middle(d) }))]); if (past.length > 30) past.shift();
    if (k % 2 === 0) { const s = g.tell(); if (s) { bytes += JSON.stringify(s).length; f.hear(t, JSON.parse(JSON.stringify(s))); } }
    if (t < 1) continue;
    const at = past.reduce((a, b) => (Math.abs(b[0] - (t - LATE)) < Math.abs(a[0] - (t - LATE)) ? b : a)), B = f.where(true, at[0]);
    for (const d of at[1]) { const o = B.find((q) => q.id === d.id); if (!o) continue; n++; if (o.act !== d.act) { acts++; continue; } off = Math.max(off, far(middle(o), d.m), Math.abs(o.y - d.y)); }
  }
  console.log(`friends: ${n} looks, at most ${off.toFixed(2)} m from where they are; ${acts} times still at the one thing when the other had begun; ${(bytes / T / 1024).toFixed(1)} KB/s`);
  assert(n > 5000 && off < 0.6 && acts < n * 0.004);
  g.passed(); for (let k = 0; k < 40; k++) { const s = g.tell(); if (s) f.hear(1e4 + k, s); } assert.equal(f.where(true, 1e5).length, 0, 'still there for friends');
});

part('dread', () => {
  const H = isl.height, busy = new Set(['groom', 'scrub', 'roll', 'eat', 'crack', 'dive', 'under', 'over', 'cruise', 'rear'].map((n) => OTTER[n]));
  /** The mean of what `now(g)` tells of each company over [from, to) s, with a family that passes 150 m off, at 2 m/s, nearest at 600 s. */
  const pass = (Kind, find, out, tell, hour) => {
    const sums = [0, 0, 0, 0].map(() => ({ n: 0 })), when = [[100, 380], [480, 700], [700, 740], [1150, 1500]]; let homes = 0;
    for (const h of find()) {
      let whales = [], ms = 0; const at = h.home?.at ?? h.at ?? h, [ox, oz] = out(h), who = [{ id: 'host', x: at.x - ox * 70, z: at.z - oz * 70, y: H(at.x - ox * 70, at.z - oz * 70) + 1.6, yaw: 0, mode: 'walk' }];
      const g = new Kind({ island: isl, net: { event() {} }, people: () => who, hour: () => hour, day: () => 0, rand, clock: () => (ms += 5), dread: () => whales }); if (g.here) g.here = () => true;
      for (let t = 0; t < 1500; t += D) {
        const u = (t - 600) * 2; whales = Math.abs(u) < 900 ? [0, 8, 17].map((k) => ({ x: at.x + ox * (150 + k) - oz * u, z: at.z + oz * (150 + k) + ox * u })) : [];
        g.step(D); if (Math.round(t / D) % 15) continue;
        const c = [...(g.groups ?? g.flocks).values()].find((q) => q.home.key === (h.home ?? h).key); if (!c) continue;
        when.forEach(([a, b], k) => { if (t >= a && t < b) { const r = tell(c); sums[k].n++; for (const n in r) sums[k][n] = (sums[k][n] ?? 0) + r[n]; } });
      }
      homes++;
    }
    return { homes, say: ['before', 'near', 'just past', 'later'].map((n, k) => `${n}: ${Object.keys(sums[k]).filter((q) => q !== 'n').map((q) => `${q} ${(sums[k][q] / sums[k].n).toFixed(2)}`).join(', ')}`).join(' | '), at: (k, q) => sums[k][q] / sums[k].n };
  };
  const share = (L, f) => L.filter(f).length / L.length, blank = { island: isl, net: {}, people: () => [], rand };
  const s = new Seals(blank), l = new SeaLions(blank), o = new SeaOtters(blank);
  const beaches = () => { const out = []; for (let i = -8; i < 8; i++) for (let j = -8; j < 8; j++) { const h = s.home(i, j); if (h) out.push({ home: h }); } return out.slice(0, 14); };
  const rocks = (g) => () => g.homesNear(0, 0, 6000).filter((q) => g !== s || q.home.rock).slice(0, 6);
  const seals = (c) => ({ ashore: share(c.seals, (d) => ['rest', 'up'].includes(d.mood)), 'heads up': share(c.seals, (d) => d.mood === 'rest' && d.act === SEAL.watch), swimming: share(c.seals, (d) => !['rest', 'up', 'down'].includes(d.mood)) });
  const A = pass(Seals, beaches, (h) => h.home.out, seals, 9), B = pass(Seals, () => s.rocksNear(0, 0, 6000).slice(0, 5), (h) => h.home.out ?? h.home.seals[0].out, seals, 9);
  const C = pass(SeaLions, rocks(l), (h) => { const q = h.home.seals[0].spot ?? h.home.seals[0], [x, z] = [q.off.x - h.at.x, q.off.z - h.at.z], m = Math.hypot(x, z); return [x / m, z / m]; }, (c) => ({ 'on the rock': share(c.seals, (d) => c.home && ['rest', 'go'].includes(d.mood)), swimming: share(c.seals, (d) => !['rest', 'go'].includes(d.mood)), higher: share(c.seals, (d) => d.high), lying: share(c.seals, (d) => d.mood === 'rest' && [LION.sleep, LION.side, LION.doze].includes(d.act)), roaring: share(c.seals, (d) => d.act === LION.roar) }), 9);
  const bays = () => { const out = []; for (let i = -5; i < 5; i++) for (let j = -5; j < 5; j++) { const it = o.seek(i, j); let r; do r = it.next(); while (!r.done); if (r.value) out.push(r.value); } return out.slice(0, 8); };
  const E = pass(SeaOtters, bays, (h) => { const d = Math.hypot(h.x, h.z) || 1; return [h.x / d, h.z / d]; }, (c) => ({ busy: share(c.birds, (d) => busy.has(d.act)), apart: Math.max(...c.birds.map((d) => far(d, c.at))) }), 8);
  console.log(`dread: ${A.homes} beaches of seals: ${A.say}\n  ${B.homes} rocks of seals: ${B.say}\n  ${C.homes} rocks of sea lions: ${C.say}\n  ${E.homes} bays of sea otters: ${E.say}`);
  for (const X of [A, B]) { assert(X.homes > 2); assert(X.at(1, 'swimming') < 0.12 && X.at(1, 'heads up') > 0.6, 'seals'); assert(X.at(3, 'swimming') > X.at(0, 'swimming') * 0.4, 'seals back'); }
  assert(C.at(1, 'swimming') < C.at(0, 'swimming') * 0.4 && C.at(1, 'higher') > 0.1 && C.at(1, 'lying') < 0.1 && C.at(3, 'swimming') > C.at(0, 'swimming') * 0.35 && C.at(3, 'higher') < 0.05, 'sea lions');
  assert(E.at(1, 'busy') < E.at(0, 'busy') * 0.4 && E.at(1, 'apart') < 10 && E.at(3, 'busy') > E.at(0, 'busy') * 0.5, 'sea otters');
});
console.log('ok');
