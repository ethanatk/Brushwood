// Checks how the humpback whales pass, without the game, on the real island: that their numbers are those of the model; that there's a way past for them in deep enough water;
// that one movement begins just where the last ended, each in water deep enough for it, and none swims in the bottom or into another; how long they're down and how often they
// blow; that they keep clear of a boat and come up under nobody; how often they come; and that friends see the same.
//   node tools/checkHumpbacks.mjs            (add a part's name to run only that: made, ways, alone, near, days, friends)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createIsland } from '../src/world/island.js';
import { ACT, ACTS, END, Humpbacks, LONG, middle, NEEDS, showing, SIZES, SPEED, START, UNDER } from '../src/game/humpbacks.js';

const only = process.argv[2], part = (name, fn) => { if (!only || only === name) { const t = performance.now(); fn(); console.log(`  (${name}: ${((performance.now() - t) / 1000).toFixed(1)} s)`); } };
const isl = createIsland(1701);
isl.useWater(isl.planWater());
let seed = 7;
const rand = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const D = 1 / 30, RAD = Math.PI / 180, far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
const P = (x, z, mode, y = 1.6) => ({ id: 'host', x, z, y, yaw: 0, mode });
function game(all, more = {}) { let ms = 0; return new Humpbacks({ island: more.island ?? isl, people: () => all, rand, clock: () => (ms += 1000 / 15), net: { event() {} }, ...more }); }
/** Places on the shore, all round the island. */
function shores(I, n) { const out = []; for (let k = 0; out.length < n && k < 400000; k++) { const x = (rand() - 0.5) * 9000, z = (rand() - 0.5) * 9000, e = I.inland(x, z); if (e > 5 && e < 20 && I.height(x, z) > 0.8) out.push({ x, z }); } return out; }
const blowsIn = { rest: [2], breathe: [3], dive: [3], deep: [3], rise: [4.15] };

part('made', () => {
  const made = JSON.parse(readFileSync(new URL('../assets/models/humpback.json', import.meta.url)));
  assert.deepEqual(SIZES, made.whales.map((w) => w.size)); assert.equal(SPEED, made.clips.swim.speed); assert.equal(UNDER, made.depth);
  for (const n in LONG) assert.equal(LONG[n], made.clips[n].seconds, n);
  for (const n in NEEDS) assert.equal(NEEDS[n], made.clips[n].needs, n);
  for (const n in START) assert.deepEqual(START[n], [made.clips[n].start.up, made.clips[n].start.tip], n);
  for (const n in END) { const e = made.clips[n].end; assert.deepEqual(END[n], [e.on, e.up, e.tip], n); }
  for (const n in blowsIn) assert.deepEqual(blowsIn[n], made.clips[n].blows, n);
});

part('ways', () => {
  for (const s of [1701, 7, 42]) {
    const I = s === 1701 ? isl : createIsland(s), at = shores(I, 40), off = [], deep = [], ms = []; let sees = 0;
    for (const p of at) {
      const g = game([P(p.x, p.z, 'walk', I.height(p.x, p.z) + 1.6)], { island: I, day: () => 0 }); g.today = () => true;
      for (let k = 0; k < 400 && !g.pod; k++) { const t = performance.now(); g.watch(); ms.push(performance.now() - t); }
      if (!g.pod) continue;
      sees++; off.push(Math.min(...g.pod.way.map((q) => far(q, p)))); deep.push(Math.min(...g.pod.way.map((q) => g.deep(q.x, q.z))));
    }
    console.log(`ways: seed ${s}: past ${sees} of ${at.length} places on the shore, ${Math.min(...off).toFixed(0)} to ${Math.max(...off).toFixed(0)} m off at the nearest (middling ${median(off).toFixed(0)}); the shallowest on the way ${Math.min(...deep).toFixed(0)} m, middling ${median(deep).toFixed(0)}; a look takes at most ${Math.max(...ms).toFixed(1)} ms`);
    assert(sees > 20 && median(off) < 330);
  }
});

/** Lets them live, and looks out for what can't be. */
function watch(g, T, each = () => {}) {
  const wrong = { jump: 0, join: 0, bottom: 0, shallow: 0, into: 0, air: 0 }, seen = {}, was = new Map(), blows = new Map(), starts = {}, say = []; let n = 0, worst = 0, close = 1e9;
  for (let t = 0; t < T; t += D) {
    if (each(t) === false) break; g.step(D);
    const W = g.pod?.whales ?? []; if (!g.pod && t > 1) break;
    for (const d of W) {
      n++; const a = ACTS[d.act], w = was.get(d.id), m = middle(d), S = d.size; seen[a] = (seen[a] ?? 0) + D;
      const deep = g.deep(d.x, d.z);
      if (a === 'swim' && -d.y > deep - 1.2 * S) { wrong.bottom++; if (process.env.WHY) say.push(`bottom ${d.mood} y ${d.y.toFixed(1)} deep ${deep.toFixed(0)}`); }
      if (d.y > 0.01 || (!['swim', 'settle', 'sink'].includes(a) && (d.y !== 0 || d.tip !== 0))) wrong.air++;
      if (w && w.act !== a) {
        starts[a] = (starts[a] ?? 0) + 1;
        if (a in START) { const y = w.act === 'swim' ? w.y : NaN; const e = Math.abs(y - START[a][0] * S), q = Math.abs(w.tip - START[a][1] * RAD); worst = Math.max(worst, e); if (!(e < 0.12 && q < 0.04)) { wrong.join++; if (process.env.WHY) say.push(`join ${w.act}→${a} ${e.toFixed(2)} m ${q.toFixed(2)}`); } }
        if (a in NEEDS) { const on = (END[a]?.[0] ?? 0) * S; let least = 999; for (let s = 0; s <= on; s += 4) least = Math.min(least, g.deep(d.x - Math.sin(d.yaw) * s, d.z - Math.cos(d.yaw) * s)); if (least < NEEDS[a] * S) { wrong.shallow++; if (process.env.WHY) say.push(`shallow ${a} ${least.toFixed(0)}`); } }
      }
      if (w && w.act === a && Math.hypot(d.x - w.x, d.z - w.z) > 4.6 * D) wrong.jump++;                  // (what carries it along moves nothing here until it's done)
      for (const at of blowsIn[a] ?? []) if (d.at >= at && !(w && w.act === a && w.at >= at)) (blows.get(d.id) ?? blows.set(d.id, []).get(d.id)).push(t);
      was.set(d.id, { act: a, at: d.at, x: d.x, y: d.y, z: d.z, tip: d.tip });
      for (const o of W) if (o.id > d.id && showing(d) && showing(o)) { const e = far(middle(o), m); close = Math.min(close, e); if (e < 6) wrong.into++; }
    }
  }
  if (process.env.WHY) console.log([...new Set(say)].slice(0, 30));
  return { wrong, seen, n, worst, blows, starts, close };
}

part('alone', () => {
  const total = {}, wrong = {}, starts = {}, gaps = [], dives = [], lasts = [], many = []; let n = 0, worst = 0, close = 1e9, near = 0, tried = 0;
  for (const p of shores(isl, 60)) {
    const g = game([P(p.x, p.z, 'walk', isl.height(p.x, p.z) + 1.6)]); let at = null;
    for (let k = 0; k < 60 && !at; k++) { const a = rand() * 6.28, r = 150 + rand() * 400, q = { x: p.x + Math.cos(a) * r, z: p.z + Math.sin(a) * r }; if (g.passing({ ...p, y: 3 }, q.x, q.z) > -3.6 && g.begin(q)) at = q; }
    if (!at) continue;
    tried++; many.push(g.pod.whales.length);
    let t1 = 0, best = 1e9; const r = watch(g, 3000, (t) => { t1 = t; for (const d of g.pod?.whales ?? []) if (showing(d)) best = Math.min(best, far(middle(d), p)); });
    n += r.n; worst = Math.max(worst, r.worst); close = Math.min(close, r.close); lasts.push(t1); if (best < 560) near++;
    for (const k in r.seen) total[k] = (total[k] ?? 0) + r.seen[k]; for (const k in r.wrong) wrong[k] = (wrong[k] ?? 0) + r.wrong[k]; for (const k in r.starts) starts[k] = (starts[k] ?? 0) + r.starts[k];
    for (const b of r.blows.values()) for (let k = 1; k < b.length; k++) (b[k] - b[k - 1] > 45 ? dives : gaps).push(b[k] - b[k - 1]);
  }
  const sum = Object.values(total).reduce((a, b) => a + b, 0), hours = lasts.reduce((a, b) => a + b, 0) / 3600;
  console.log(`alone: ${tried} times past, ${[1, 2, 3].map((k) => many.filter((m) => m === k).length).join('/')} times one, two and three of them; ${(median(lasts) / 60).toFixed(0)} min each (${(Math.min(...lasts) / 60).toFixed(0)} to ${(Math.max(...lasts) / 60).toFixed(0)}); seen within 560 m ${near} times`);
  console.log(`  ${Object.entries(total).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${((v / sum) * 100).toFixed(1)}%`).join(', ')}; begun: ${Object.entries(starts).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  console.log(`  blows ${median(gaps).toFixed(0)} s apart (${Math.min(...gaps).toFixed(0)} to ${Math.max(...gaps).toFixed(0)}), ${median(dives).toFixed(0)} s down (${Math.min(...dives).toFixed(0)} to ${Math.max(...dives).toFixed(0)}); one follows on another within ${(worst * 100).toFixed(1)} cm; never nearer than ${close.toFixed(0)} m to each other; of ${n} moments wrong: ${JSON.stringify(wrong)}`);
  assert(tried > 30); assert.equal(wrong.jump, 0); assert.equal(wrong.join, 0); assert.equal(wrong.shallow, 0); assert.equal(wrong.air, 0); assert(wrong.bottom < n * 0.001); assert(wrong.into < n * 0.002);
  for (const a of ['rest', 'breathe', 'deep', 'rise', 'slap', 'lobtail', 'spyhop', 'settle', 'sink']) assert(starts[a] > 0, `never seen: ${a}`);
  assert(hours > 1 && near > tried * 0.75);
});

part('near', () => {
  const say = [];
  for (const [mode, v] of [['boat', 9], ['boat', 3], ['canoe', 2.4], ['canoe', 0.6]]) {
    const at = [], under = [], left = [];
    for (const s of shores(isl, 26)) {
      const p = P(s.x, s.z, mode), g = game([p]), q = g.call(s.x, s.z); if (!q) continue;
      let hit = 1e9, gone = null, n0 = g.pod.whales.length, asked = false;
      const W0 = g.pod.way[g.pod.near + 3]; p.x = W0.x; p.z = W0.z;                              // out in the boat, by their way
      watch(g, 700, (t) => {
        const up = (g.pod?.whales ?? []).filter(showing); if (!g.pod) return false;
        if (t > 40 && up.length) {                                                              // after whoever's up, straight at it
          const m = up.map((d) => middle(d)).reduce((a, b) => (far(a, p) < far(b, p) ? a : b)), e = far(m, p), c = e > 4 ? (v * D) / e : 0; p.x += (m.x - p.x) * c; p.z += (m.z - p.z) * c;
          if (!asked && g.pod.met) { asked = true; at.push(e); }
        }
        for (const d of up) { const a = ACTS[d.act]; if ((a === 'rise' || a === 'breach') && d.at < 1.9 * D) hit = Math.min(hit, far(p, middle({ ...d, at: a === 'rise' ? 4 : 5 }))); }          // (as they set about it: where they'd come out)
      });
      if (hit < 1e9) under.push(hit); left.push(gone ?? 0);
    }
    say.push(`${mode} at ${v} m/s: they go at ${at.length ? `${median(at).toFixed(0)} m` : 'no distance'} (${at.length} of ${left.length} times), and come up ${under.length ? `no nearer than ${Math.min(...under).toFixed(0)} m, middling ${median(under).toFixed(0)}` : 'no more'}`);
    if (process.env.WHY) console.log(mode, under.map((u) => u.toFixed(0)).join(' '));
    if (under.length) assert(Math.min(...under) > 25, 'one came up under a boat');
  }
  console.log(`near: ${say.join('; ')}`);
});

part('days', () => {
  for (const s of [1701, 7, 42]) { const I = s === 1701 ? isl : createIsland(s); let n = 0; const first = []; for (let k = 0; k < 300; k++) if (game([], { island: I, day: () => k }).today()) { n++; if (first.length < 6) first.push(k); } console.log(`days: seed ${s}: on ${n} of 300 days, the first of them days ${first.join(', ')}`); assert(n > 75 && n < 130); }
  let day = 0, hour = 9; const p = shores(isl, 1)[0], all = [P(p.x, p.z, 'walk', 4)], g = game(all, { day: () => day, hour: () => hour }); let came = 0;
  for (day = 0; day < 12; day++) { for (let k = 0; k < 400; k++) g.step(0.2); if (g.pod) came++; g.passed(); for (let k = 0; k < 400; k++) g.step(0.2); assert(!g.pod, 'twice in a day'); }
  console.log(`  somebody on the shore from morning on saw them come on ${came} of 12 days`);
  hour = 23; day = 20; for (let k = 0; k < 3000; k++) { if (k % 500 === 0) day++; g.step(0.2); } assert(!g.pod, 'they came at night');
});

part('friends', () => {
  const s = shores(isl, 1)[0], g = game([P(s.x, s.z, 'walk', 4)]), f = game([]); assert(g.call(s.x, s.z)); let bytes = 0, off = 0, n = 0, acts = 0; const past = [], T = 420, LATE = 0.12;
  for (let k = 0; k < T / D; k++) {
    g.step(D); const t = k * D; past.push([t, g.where(false).map((d) => ({ ...d, m: middle(d) }))]); if (past.length > 30) past.shift();
    if (k % 2 === 0) { const s = g.tell(); if (s) { bytes += JSON.stringify(s).length; f.hear(t, JSON.parse(JSON.stringify(s))); } }
    if (t < 1) continue;
    const at = past.reduce((a, b) => (Math.abs(b[0] - (t - LATE)) < Math.abs(a[0] - (t - LATE)) ? b : a)), B = f.where(true, at[0]);
    for (const d of at[1]) { const o = B.find((q) => q.id === d.id); if (!o) continue; n++; if (o.act !== d.act) { acts++; continue; } off = Math.max(off, far(middle(o), d.m), Math.abs(o.y - d.y)); }
  }
  console.log(`friends: ${n} looks, at most ${off.toFixed(2)} m from where they are; ${acts} times still at the one thing when the other had begun; ${(bytes / T / 1024).toFixed(1)} KB/s`);
  assert(n > 1000 && off < 0.6 && acts < n * 0.004);
  g.passed(); for (let k = 0; k < 40; k++) { const s = g.tell(); if (s) f.hear(1e4 + k, s); } assert.equal(f.where(true, 1e5).length, 0, 'still there for friends');
});
console.log('ok');
