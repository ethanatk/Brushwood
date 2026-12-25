// Checks how the ravens and the gulls live without the game, on the real island: that the clips' own motion is the same here as in Blender;
// that there are enough of them; that they fly without jumping, or going through hills or trees; that ravens come to look at a camp, and
// gulls after a boat; how near they let people come.
//   node tools/checkBirds.mjs             (add a part's name to run only that: clips, homes, days, near, camp, boat, night, friends; and a number for other luck)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createIsland } from '../src/world/island.js';
import { TREE_CELL, treeAt } from '../src/world/trees.js';
import * as R from '../src/game/ravens.js';
import * as G from '../src/game/gulls.js';

const only = process.argv[2], part = (name, fn) => { if (!only || only === name) { const t = performance.now(); fn(); console.log(`  (${name}: ${((performance.now() - t) / 1000).toFixed(1)} s)`); } };
const isl = createIsland(1701);
isl.useWater(isl.planWater());
let seed = Number(process.argv[3] ?? 7);
const rand = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const D = 1 / 30, mid = (a, q = 0.5) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(Math.floor(s.length * q), s.length - 1)] : NaN; };
const person = (x, z, mode = 'walk', id = 'host') => ({ id, x, z, yaw: 0, mode, y: Math.max(isl.height(x, z), 0) + 1.7 });
const both = [{ name: 'ravens', M: R, Kind: R.Ravens }, { name: 'gulls', M: G, Kind: G.Gulls }];
for (const b of both) {
  b.homes = []; b.took = [];
  const g = new b.Kind({ island: isl, net: {}, people: () => [], rand }), n = Math.ceil(5000 / b.M.K.CELL);
  if (only !== 'clips') for (let i = -n; i < n; i++) for (let j = -n; j < n; j++) { const t = performance.now(), h = g.home(i, j); if (h) { b.homes.push(h); b.took.push(performance.now() - t); } }
}
function game(b, home, all, more = {}) {
  let ms = 0;
  const g = new b.Kind({ island: isl, net: {}, people: () => all, rand, clock: () => (ms += 1e-6), wind: () => [2.5, 1.5], ...more });
  for (const h of b.homes) g.homes.set(h.key, h);
  g.near = all; g.wake(home); g.flocks.get(home.key).only = true;
  g.gather = () => {};                                                             // only this home's
  return { g, f: g.flocks.get(home.key) };
}

part('clips', () => {
  for (const b of both) {
    const info = JSON.parse(fs.readFileSync(new URL(`../assets/models/${b.M === R ? 'raven' : 'gull'}.json`, import.meta.url))), K = b.M.K;
    assert(Math.abs(info.sole - K.SOLE) < 1e-6 && Math.abs(info.afloat - K.AFLOAT) < 1e-6);
    for (const [name, list] of Object.entries(info.paths)) list.forEach(([a, u], i) => { const p = K.PATHS[name]((i / 10) * K.LONG[name]); assert(Math.hypot(p[0] - a, p[1] - u) < 1e-4, `${b.name}: ${name} goes another way than in Blender: ${p} there ${[a, u]}`); });
    for (const n of Object.keys(info.clips)) assert(b.M.ACTS.includes(n), `${b.name}: no act ${n}`);
    for (const n of b.M.ACTS) assert(info.clips[n], `${b.name}: no clip ${n}`);
    for (const [a, v] of Object.entries(K.GAITS)) assert(Math.abs(info.clips[b.M.ACTS[a]].speed - v) < 1e-6);
  }
});

part('homes', () => {
  for (const b of both) {
    const H = b.homes, list = b.M === R ? `${H.reduce((s, h) => s + h.perches.length, 0)} trees and ${H.reduce((s, h) => s + h.ground.length, 0)} places on the ground` : `${H.reduce((s, h) => s + h.beaches.length, 0)} beaches (${H.filter((h) => h.beaches[0].places[0].y > 3).length} up on rocks), ${H.reduce((s, h) => s + h.waters.length, 0)} places on the sea`;
    let on = 0, near = 0;
    for (let k = 0; k < 30000; k++) { const x = (rand() - 0.5) * 9000, z = (rand() - 0.5) * 9000, s = isl.sample(x, z); if (s.h < 0.5 || (b.M === G && s.e > 60)) continue; on++; if (H.some((h) => Math.hypot(h.x - x, h.z - z) < 350)) near++; }
    console.log(`homes: ${H.length} of ${b.name}, ${H.reduce((s, h) => s + h.birds.length, 0)} birds; ${list}; one takes ${mid(b.took).toFixed(0)} ms to look over, at most ${Math.max(...b.took).toFixed(0)}; within 350 m of ${((100 * near) / on).toFixed(0)}% of ${b.M === R ? 'the land' : 'the shore'}`);
    assert(near / on > 0.5);
    const again = new b.Kind({ island: isl, net: {}, people: () => [], rand });
    for (const h of H.slice(0, 3)) assert.deepEqual(again.home(...h.key.split(',').map(Number)), h);
  }
});

/** Watches a flock for jumps, and what it goes through. */
function watcher(b) {
  const { ACTS, K } = b.M, W = { did: {}, spent: new Array(ACTS.length).fill(0), jump: 0, under: 0, hits: 0, flown: 0, high: [], fast: [], took: [], n: 0 }, was = new Map();
  W.step = (g, f) => {
    const t0 = performance.now(); g.step(D); W.took.push(performance.now() - t0);
    for (const d of f.birds) {
      const w = was.get(d);
      if (w) {
        const v = Math.hypot(d.x - w.x, d.y - w.y, d.z - w.z) / D;
        if (v > 18) { W.jump++; if (W.jump < 6) console.log(`  a jump: ${ACTS[w.act]} → ${ACTS[d.act]}, ${(v * D).toFixed(2)} m, up ${(d.y - w.y).toFixed(2)}, ${d.ring ? 'ring' : d.chase ? 'chase' : 'leg'}`); }
        if (d.act !== w.act) W.did[ACTS[d.act]] = (W.did[ACTS[d.act]] ?? 0) + 1;
        if (!K.STANDS.has(d.act)) {
          W.flown += D; W.fast.push(v);
          const s = isl.sample(d.x, d.z), top = Math.max(s.h, s.water.depth > 0 ? s.h + s.water.depth : 0, 0);
          if (d.ring) W.high.push(d.y - top);
          if (d.y < top - 0.02) { W.under += D; if (W.under < 5 * D) console.log(`  in the ground: ${ACTS[d.act]} ${(d.y - top).toFixed(2)} m, ${d.since.toFixed(2)} s in, ${d.ring ? 'ring' : d.chase ? 'chase' : 'leg'} foot ${JSON.stringify(d.foot)} at ${d.x.toFixed(2)},${d.z.toFixed(2)} ground ${s.h.toFixed(2)} water ${s.water.depth.toFixed(2)}`); }
          const tr = d.y - top < 33 ? treeAt(isl, Math.floor(d.x / TREE_CELL), Math.floor(d.z / TREE_CELL)) : null;
          if (tr && tr.kind !== 3) { const H = [24.3, 15.3, 14.1][tr.kind] * tr.scale, over = tr.y + H - d.y, off = Math.hypot(tr.x - d.x, tr.z - d.z); if (over > 0.8 && off < [5.2, 4, 6.8][tr.kind] * tr.scale * Math.min(1, over / (0.8 * H)) * 0.8 && !(d.foot && Math.hypot(d.foot.x - tr.x, d.foot.z - tr.z) < 1.5)) W.hits += D; }
        }
      }
      W.spent[d.act] += D; was.set(d, { x: d.x, y: d.y, z: d.z, act: d.act });
    }
  };
  W.say = (what) => {
    const all = W.spent.reduce((p, q) => p + q);
    console.log(`${what}: ${ACTS.map((k, i) => `${k} ${((100 * W.spent[i]) / all).toFixed(0)}%`).join(', ')}`);
    console.log(`      each did it, in 10 min: ${Object.entries(W.did).map(([k, v]) => `${k} ${((v * 600) / all).toFixed(1)}`).join(', ')}`);
    console.log(`      circling ${mid(W.high, 0.1).toFixed(0)}..${mid(W.high, 0.9).toFixed(0)} m up, flying ${mid(W.fast, 0.1).toFixed(1)}..${mid(W.fast, 0.9).toFixed(1)} m/s; ${W.jump} jumps, ${W.under.toFixed(2)} s in the ground, ${W.hits.toFixed(1)} s in trees, of ${W.flown.toFixed(0)} flying; a step takes ${mid(W.took).toFixed(3)} ms, at worst ${mid(W.took, 0.9998).toFixed(1)}`);
    assert(W.jump === 0 && W.under < 0.5 && W.hits < W.flown * 0.012);
  };
  return W;
}

part('days', () => {
  for (const b of both) {
    const W = watcher(b), some = b.homes.filter((_, k) => k % Math.ceil(b.homes.length / 14) === 0);
    for (const home of some) { const a = rand() * 6.28, { g, f } = game(b, home, [person(home.x + Math.cos(a) * 45, home.z + Math.sin(a) * 45)]); for (let t = 0; t < 420; t += D) W.step(g, f); }
    W.say(`days of ${b.name}`);
  }
});

part('near', () => {
  for (const b of both) for (const [name, v, mode] of [['creeping', 1, 'walk'], ['walking', 3.6, 'walk'], ['running', 6, 'walk'], ['an ATV', 11, 'atv']]) {
    const at = [], edged = []; let stayed = 0, after = [];
    for (const home of b.homes.filter((_, k) => k % 4 === 0)) {
      const q = b.M === R ? home.ground[0] : home.beaches[0].places[0];
      if (!q) continue;
      const p = person(q.x + 50, q.z, mode), { g, f } = game(b, home, [p]), d = f.birds[0];
      f.birds.length = 1; if (b.M === G) f.at = home.beaches[0]; g.sit(d, q, 500);
      let gone = null, walked = null;
      for (let t = 0; t < 50 / v + 8; t += D) {
        const m = Math.hypot(d.x - p.x, d.z - p.z);
        if (m > 0.6 && gone === null) { p.x += ((d.x - p.x) / m) * v * D; p.z += ((d.z - p.z) / m) * v * D; p.y = Math.max(isl.height(p.x, p.z), 0) + 1.7; }
        g.step(D); d.rest = 500;
        if (d.shy && walked === null) walked = m;
        if (gone === null && !b.M.K.STANDS.has(d.act)) gone = m;
      }
      if (gone === null) stayed++; else { at.push(gone); after.push(Math.hypot(d.x - p.x, d.z - p.z)); }
      if (walked !== null) edged.push(walked);
    }
    console.log(`near: ${b.name}, ${name.padEnd(9)} ${stayed} stayed; they edge off at ${mid(edged).toFixed(1)} m and fly at ${mid(at).toFixed(1)} (${mid(at, 0.1).toFixed(1)}..${mid(at, 0.9).toFixed(1)})`);
    assert(stayed <= 2 && mid(at) > 1);
  }
});

part('camp', () => {
  // someone by a fire, moving about a little: do ravens come, how soon, how near, how long?
  const b = both[0], W = watcher(b), first = [], near = [], down = [], time = []; let came = 0, n = 0, ground = 0;
  for (const home of b.homes.filter((_, k) => k % 3 === 0)) {
    let at = null;
    for (let k = 0; k < 200 && !at; k++) { const a = rand() * 6.28, r = 60 + 200 * rand(), x = home.x + Math.cos(a) * r, z = home.z + Math.sin(a) * r, s = isl.sample(x, z); if (s.h > 1 && s.water.depth < -1 && Math.abs(isl.height(x + 2, z) - isl.height(x - 2, z)) < 0.6) at = { x, z, fire: true }; }
    if (!at) continue;
    n++;
    const p = person(at.x + 2, at.z), { g, f } = game(b, home, [p], { camps: () => [at] });
    let seen = null, least = 1e9, low = false, spent = 0;
    for (let t = 0; t < 600; t += D) {
      if (t % 20 < D) { p.x = at.x + 4 * (rand() - 0.5); p.z = at.z + 4 * (rand() - 0.5); }
      W.step(g, f);
      for (const d of f.birds) if (d.perch) { const m = Math.hypot(d.x - p.x, d.z - p.z); if (m < 60) { seen ??= t; spent += D / 2; } least = Math.min(least, m); if (d.perch.flat && m < 20) low = true; }
    }
    if (seen !== null) { came++; first.push(seen); near.push(least); time.push(spent); } if (low) ground++;
  }
  console.log(`camp: ravens came to ${came} of ${n} camps within 10 min, after ${mid(first).toFixed(0)} s, as near as ${mid(near).toFixed(0)} m, down on the ground at ${ground}; there for ${((100 * mid(time)) / 600).toFixed(0)}% of the time`);
  W.say('camp');
  assert(came > n * 0.7 && ground > n * 0.2);
});

part('boat', () => {
  const b = both[1], W = watcher(b), most = [], away = [], back = [];
  for (const home of b.homes.filter((h, k) => h.waters.length && k % 5 === 0)) {
    const w = home.waters[0], a = Math.atan2(w.z - home.z, w.x - home.x), p = { ...person(w.x, w.z, 'boat'), y: 1.6 }, { g, f } = game(b, home, [p]);
    let n = 0;
    for (let t = 0; t < 130; t += D) {                                           // up and down off the beach, then it stops
      const v = t < 70 ? 8.5 : 0, turn = Math.sin(t * 0.11) * 0.25;
      p.h = (p.h ?? a + 1.57) + turn * D; const x = p.x + Math.cos(p.h) * v * D, z = p.z + Math.sin(p.h) * v * D;
      if (isl.sample(x, z).h < -1) { p.x = x; p.z = z; } else p.h += 2 * D;
      W.step(g, f);
      const after = f.birds.filter((d) => d.chase); n = Math.max(n, after.length);
      if (t > 25 && t < 70) for (const d of after) away.push(Math.hypot(d.x - p.x, d.z - p.z));
    }
    most.push(n); back.push(f.birds.filter((d) => d.chase).length);
  }
  console.log(`boat: ${mid(most)} gulls after it (${Math.min(...most)}..${Math.max(...most)}), ${mid(away, 0.1).toFixed(0)}..${mid(away, 0.9).toFixed(0)} m from it; a minute after it stopped ${mid(back)} still about it`);
  W.say('boat');
  assert(mid(most) >= 2 && mid(away) < 25);
  // and to a fish that was landed
  let came = 0; const homes = b.homes.filter((_, k) => k % 6 === 0);
  for (const home of homes) { const p = person(home.x + 40, home.z), { g, f } = game(b, home, [p]); g.lure(p.x, p.z); let near = 0; for (let t = 0; t < 45; t += D) { g.step(D); near = Math.max(near, f.birds.filter((d) => d.ring && Math.hypot(d.x - p.x, d.z - p.z) < 32).length); } if (near >= 2) came++; }
  console.log(`boat: when a fish was landed, two or more came over at ${came} of ${homes.length}`);
  assert(came > homes.length * 0.7);
});

part('night', () => {
  for (const b of both) {
    let dark = false, up = 0, low = 0, n = 0;
    for (const home of b.homes.filter((_, k) => k % Math.ceil(b.homes.length / 10) === 0)) {
      const { g, f } = game(b, home, [person(home.x + 40, home.z)], { dark: () => dark });
      for (let t = 0; t < 60; t += D) g.step(D);
      dark = true; for (let t = 0; t < 150; t += D) g.step(D); dark = false;
      for (const d of f.birds) { n++; if (!d.perch) up++; else if (d.perch.flat) low++; }
    }
    console.log(`night: 2½ min after dark, of ${n} ${b.name} ${up} in the air, ${low} on the ground or the sea`);
    assert(up <= n * 0.1);
  }
});

part('friends', () => {
  for (const b of both) {
    const home = b.homes[2], p = person(home.x + 40, home.z), { g, f } = game(b, home, [p]), friend = new b.Kind({ island: isl, net: {}, people: () => [], rand }), secs = 240;
    let bytes = 0, off = 0, t = 0;
    for (let i = 0; i < 30 * secs; i++) {
      t += D; g.step(D);
      if (i % 2) continue;
      const m = JSON.parse(JSON.stringify({ d: g.tell() })).d;
      bytes += JSON.stringify(m ?? '').length;
      if (rand() > 0.03) friend.hear(t, m);
      if (i > 90) for (const s of friend.where(true, t)) { const d = f.birds.find((q) => q.id === s.id); if (d) off = Math.max(off, Math.hypot(d.x - s.x, d.y - s.y, d.z - s.z)); }
    }
    console.log(`friends: ${(bytes / secs / 1000).toFixed(2)} KB/s for ${f.birds.length} ${b.name}; never more than ${off.toFixed(2)} m out`);
    assert.equal(friend.where(true, t).length, f.birds.length); assert(off < 7);
    friend.hear(t + 1, ['x']); friend.hear(t + 2, [0, 5, null, ['a', 9, 1]]);
  }
});
