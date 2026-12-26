// Checks how the thrushes, wrens and chickadees live without the game, on the real island: that the clips' own motion is the same here as in Blender; that there
// are enough of them; that they fly without jumping, or going through trunks or the ground, and come down on real limbs; how near they let people come; that they
// come to look at someone sitting still; when they sing.
//   node tools/checkSongbirds.mjs         (add a part's name to run only that: clips, homes, days, near, visit, song, night, friends; and a number for other luck)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createIsland } from '../src/world/island.js';
import { CHICKADEE, Chickadees, THRUSH, Thrushes, WREN, Wrens } from '../src/game/songbirds.js';
import { woodsOf } from '../src/game/woods.js';

const only = process.argv[2], part = (name, fn) => { if (!only || only === name) { const t = performance.now(); fn(); console.log(`  (${name}: ${((performance.now() - t) / 1000).toFixed(1)} s)`); } };
const isl = createIsland(1701);
isl.useWater(isl.planWater());
const woods = woodsOf(isl);
let seed = Number(process.argv[3] ?? 7);
const rand = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const D = 1 / 30, mid = (a, q = 0.5) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(Math.floor(s.length * q), s.length - 1)] : NaN; };
const person = (x, z, mode = 'walk', id = 'host') => ({ id, x, z, yaw: 0, mode, y: Math.max(isl.height(x, z), 0) + 1.7 });
const all = [{ name: 'thrushes', file: 'thrush', K: THRUSH, Kind: Thrushes }, { name: 'wrens', file: 'wren', K: WREN, Kind: Wrens }, { name: 'chickadees', file: 'chickadee', K: CHICKADEE, Kind: Chickadees }];
for (const b of all) {
  b.homes = []; b.took = [];
  const g = new b.Kind({ island: isl, net: {}, people: () => [], rand }), n = Math.ceil(1500 / b.K.CELL);          // the middle of the island is enough
  if (only !== 'clips') for (let i = -n; i < n; i++) for (let j = -n; j < n; j++) { const t = performance.now(), h = g.home(i, j); if (h) { b.homes.push(h); b.took.push(performance.now() - t); } }
}
const some = (b, n) => b.homes.filter((_, k) => k % Math.max(Math.floor(b.homes.length / n), 1) === 0).slice(0, n);
function game(b, home, who, more = {}) {
  let ms = 0;
  const g = new b.Kind({ island: isl, net: {}, people: () => who.concat(more.friend ?? []), rand, clock: () => (ms += 1e-6), ...more });
  for (let a = -8; a <= 8; a++) for (let c = -8; c <= 8; c++) woods.lower(Math.floor(home.x / 8) + a, Math.floor(home.z / 8) + c), woods.step();
  g.near = who; g.wake(home); g.gather = () => {};                                 // only this home's
  return { g, f: g.flocks.get(home.key) };
}

part('clips', () => {
  for (const { file, K, name: what } of all) {
    const info = JSON.parse(fs.readFileSync(new URL(`../assets/models/${file}.json`, import.meta.url)));
    assert(Math.abs(info.sole - K.SOLE) < 1e-6); assert.deepEqual(info.kinds, K.KINDS);
    for (const [name, list] of Object.entries(info.paths)) list.forEach(([a, u], i) => { const p = K.PATHS[name]((i / 10) * K.LONG[name]); assert(Math.hypot(p[0] - a, p[1] - u) < 1e-4, `${what}: ${name} goes another way than in Blender: ${p} there ${[a, u]}`); });
    assert.deepEqual(Object.keys(info.clips).sort(), [...K.ACTS].sort());
    assert(Math.abs(info.clips.hop.speed - K.GAITS[K.ACT.hop]) < 1e-6);
  }
});

part('homes', () => {
  for (const b of all) {
    let on = 0, near = 0;
    for (let k = 0; k < 20000; k++) { const x = (rand() - 0.5) * 2600, z = (rand() - 0.5) * 2600, s = isl.sample(x, z); if (s.h < 3 || s.h > 650 || s.forest < 0.4) continue; on++; if (b.homes.some((h) => Math.hypot(h.x - x, h.z - z) < 150)) near++; }
    console.log(`homes: ${b.homes.length} of ${b.name} in the middle 9 km², ${b.homes.reduce((s, h) => s + h.birds.length, 0)} birds; one takes ${mid(b.took).toFixed(1)} ms to look over, at most ${Math.max(...b.took).toFixed(0)}; within 150 m of ${((100 * near) / on).toFixed(0)}% of the woods`);
    assert(near / on > 0.6);
    const again = new b.Kind({ island: isl, net: {}, people: () => [], rand });
    for (const h of b.homes.slice(0, 3)) assert.deepEqual(again.home(...h.key.split(',').map(Number)), h);
  }
});

/** Watches a flock for jumps, and what it goes through. */
function watcher(b) {
  const { ACTS, K } = b, W = { did: {}, spent: new Array(K.ACTS.length).fill(0), jump: 0, under: 0, hits: 0, flown: 0, fast: [], took: [], high: [], spin: 0, legs: 0, flits: 0 }, was = new Map();
  W.step = (g, f) => {
    const t0 = performance.now(); g.step(D); W.took.push(performance.now() - t0);
    for (const d of f.birds) {
      const w = was.get(d);
      if (w) {
        const v = Math.hypot(d.x - w.x, d.y - w.y, d.z - w.z) / D, dy = Math.abs(Math.atan2(Math.sin(d.yaw - w.yaw), Math.cos(d.yaw - w.yaw)));
        if (v > K.CRUISE + 3) { W.jump++; if (W.jump < 6) console.log(`  a jump: ${K.ACTS[w.act]} → ${K.ACTS[d.act]}, ${(v * D).toFixed(2)} m, up ${(d.y - w.y).toFixed(2)}, ${d.since.toFixed(2)} s in`); }
        if (d.act !== w.act) { W.did[K.ACTS[d.act]] = (W.did[K.ACTS[d.act]] ?? 0) + 1; if (d.act === K.ACT.takeoff) W.legs++; else if (d.flit && !w.flit) W.flits++; }
        if (!K.STANDS.has(d.act)) {
          W.flown += D; W.fast.push(v); if (d.leg && d.act !== K.ACT.takeoff && dy > 0.6) { W.spin++; }
          const y = isl.height(d.x, d.z);
          if (d.y < y) { W.under += D; if (W.under < 4 * D) console.log(`  in the ground: ${K.ACTS[d.act]} ${(d.y - y).toFixed(2)} m, ${d.since.toFixed(2)} s in, ${d.flit ? 'flit' : ''}`); }
          if (woods.trunkAt(d.x, d.y, d.z, -0.02, () => true)) W.hits += D;
        } else { const h = d.foot.y - isl.height(d.foot.x, d.foot.z); W.high.push(h); assert(d.perch.flat ? Math.abs(h) < 0.02 : h > 0.5, `${b.name}: it stands ${h.toFixed(2)} m over the ground`); }
      }
      W.spent[d.act] += D; was.set(d, { x: d.x, y: d.y, z: d.z, act: d.act, yaw: d.yaw, flit: !!d.flit });
    }
  };
  W.say = (what) => {
    const sum = W.spent.reduce((p, q) => p + q), per = (v) => ((v * 600) / sum).toFixed(1);
    console.log(`${what}: ${K.ACTS.map((k, i) => `${k} ${((100 * W.spent[i]) / sum).toFixed(0)}%`).join(', ')}`);
    console.log(`      each in 10 min: ${per(W.legs)} flights, ${per(W.flits)} flits, ${Object.entries(W.did).filter(([k]) => K.STANDS.has(K.ACT[k])).map(([k, v]) => `${k} ${per(v)}`).join(', ')}`);
    console.log(`      ${mid(W.high, 0.1).toFixed(1)}..${mid(W.high).toFixed(1)}..${mid(W.high, 0.9).toFixed(1)} m up, flying ${mid(W.fast, 0.1).toFixed(1)}..${mid(W.fast, 0.9).toFixed(1)} m/s; ${W.jump} jumps, ${W.spin} sharp turns, ${W.under.toFixed(2)} s in the ground, ${W.hits.toFixed(2)} s in trunks, of ${W.flown.toFixed(0)} flying; a step takes ${mid(W.took).toFixed(3)} ms, 1 in 1000 ${mid(W.took, 0.999).toFixed(1)}, at worst ${W.took.reduce((p, q) => Math.max(p, q)).toFixed(1)}`);
    assert(W.jump === 0 && W.under < 0.3 && W.hits < W.flown * 0.004 && W.spin < W.legs * 0.05);
  };
  return W;
}

part('days', () => {
  for (const b of all) {
    const W = watcher(b);
    for (const home of some(b, 14)) { const { g, f } = game(b, home, [], { hour: () => 11 }); for (let t = 0; t < 420; t += D) W.step(g, f); }
    W.say(`days of ${b.name}`);
  }
});

part('near', () => {
  for (const b of all) for (const [name, v, mode] of [['creeping', 1, 'walk'], ['walking', 3.6, 'walk'], ['running', 6, 'walk'], ['an ATV', 11, 'atv']]) {
    const at = [], after = []; let stayed = 0;
    for (const home of some(b, 30)) {
      const p = person(home.x + 40, home.z, mode), { g, f } = game(b, home, [p], { hour: () => 11 }), d = f.birds[0], q = g.floor(home.x, home.z, 0, 15)[0];
      if (!q) continue;
      f.birds.length = 1; f.oddIn = 1e9; g.put(d, q);
      let gone = null;
      for (let t = 0; t < 65 / v + 6; t += D) {
        const m = Math.hypot(d.x - p.x, d.z - p.z);
        if (m > 0.4 && gone === null) { p.x += ((d.x - p.x) / m) * v * D; p.z += ((d.z - p.z) / m) * v * D; p.y = Math.max(isl.height(p.x, p.z), 0) + 1.7; }
        g.step(D); d.rest = 500; f.oddIn = 1e9; f.moveIn = 1e9;
        if (gone === null && !b.K.STANDS.has(d.act)) gone = m;
      }
      if (gone === null) stayed++; else { at.push(gone); after.push(Math.hypot(d.x - p.x, d.z - p.z)); }
    }
    console.log(`near: ${b.name}, ${name.padEnd(9)} ${stayed} of ${at.length + stayed} stayed; they fly at ${mid(at).toFixed(1)} m (${mid(at, 0.1).toFixed(1)}..${mid(at, 0.9).toFixed(1)}), and are then ${mid(after).toFixed(0)} m off`);
    assert(stayed <= at.length * 0.12);
  }
});

part('visit', () => {
  // someone sits down in their woods: do they come, how soon, how near, and could they be seen?
  for (const b of all) {
    const W = watcher(b), first = [], least = [], time = []; let came = 0, n = 0, onFloor = 0, clear = 0;
    for (const home of some(b, 20)) {
      let at = null;
      for (let k = 0; k < 60 && !at; k++) { const a = rand() * 6.28, r = b.K.HEED * (0.3 + 0.5 * rand()), x = home.x + Math.cos(a) * r, z = home.z + Math.sin(a) * r, s = isl.sample(x, z); if (s.h > 1 && s.water.depth < -1 && woods.around(x, z, 10, 1, 6).length > 4 && !woods.trunkAt(x, s.h + 1, z, 0.5, () => true)) at = { x, z }; }
      if (!at) continue;
      n++;
      const p = person(at.x, at.z), { g, f } = game(b, home, [p], { hour: () => 11 });
      let seen = null, near = 1e9, spent = 0;
      for (let t = 0; t < 420; t += D) {
        W.step(g, f);
        const m = Math.min(...f.birds.map((d) => (b.K.STANDS.has(d.act) ? Math.hypot(d.x - p.x, d.y - p.y, d.z - p.z) : 1e9)));
        for (const d of f.birds) if (d.perch && Math.hypot(d.x - p.x, d.z - p.z) < b.K.LOOK[1] + 3) { onFloor++; if ((d.perch.flat ? woods.open(d.foot.x, d.foot.y, d.foot.z, p) : woods.shown(d.perch, p)) > 0.4) clear++; }
        if (m < b.K.LOOK[1] + 3) { seen ??= t; spent += D; } near = Math.min(near, m);
      }
      least.push(near); time.push(spent); if (seen !== null) { came++; first.push(seen); }
    }
    console.log(`visit: ${b.name} came within ${b.K.LOOK[1] + 3} m of ${came} of ${n} people sitting still, after ${mid(first).toFixed(0)} s, as near as ${mid(least).toFixed(1)} m; there for ${((100 * mid(time)) / 420).toFixed(0)}% of 7 min${onFloor ? `; standing in plain sight ${((100 * clear) / onFloor).toFixed(0)}% of the time` : ''}`);
    W.say('visit');
    assert(came >= n * 0.75);
  }
});

part('song', () => {
  for (const b of all.slice(0, 2)) for (const [when, hour] of [['first light', 5.9], ['late morning', 11], ['toward dusk', 17.8]]) {
    let songs = 0, secs = 0, silent = 0;
    for (const home of some(b, 16)) { const { g, f } = game(b, home, [], { hour: () => hour }); let mine = 0; for (let t = 0; t < 600; t += D) { const was = f.birds.map((d) => d.act); g.step(D); f.birds.forEach((d, k) => { if (d.act === b.K.ACT.sing && was[k] !== d.act) mine++; }); } songs += mine; secs += 600; if (!mine) silent++; }
    console.log(`song: a home of ${b.name}, ${when.padEnd(12)} ${((songs * 60) / secs).toFixed(2)} songs a minute; ${silent} of 16 silent for 10 min`);
    assert(songs > 0);
  }
});

part('night', () => {
  for (const b of all) {
    let dark = false, up = 0, low = 0, n = 0, moves = 0;
    for (const home of some(b, 10)) {
      const { g, f } = game(b, home, [], { dark: () => dark });
      for (let t = 0; t < 40; t += D) g.step(D);
      dark = true; for (let t = 0; t < 150; t += D) g.step(D);
      for (const d of f.birds) { n++; if (!d.perch) up++; else if (d.perch.flat) low++; }
      for (let t = 0; t < 60; t += D) { const was = f.birds.map((d) => !!d.perch); g.step(D); f.birds.forEach((d, k) => { if (was[k] && !d.perch) moves++; }); }
      dark = false;
    }
    console.log(`night: 2½ min after dark, of ${n} ${b.name} ${up} in the air, ${low} on the ground; ${moves} moved in the next minute`);
    assert(up + low <= n * 0.15);
  }
});

part('friends', () => {
  for (const b of all) {
    const home = b.homes[2], { g, f } = game(b, home, [person(home.x + 20, home.z, 'walk', 'pal')], { hour: () => 11 }), friend = new b.Kind({ island: isl, net: {}, people: () => [], rand }), secs = 240;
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
    assert.equal(friend.where(true, t).length, f.birds.length); assert(off < 4);
    friend.hear(t + 1, ['x']); friend.hear(t + 2, [0, 5, null, ['a', 9, 1]]);
  }
});
