// Checks how the great horned owls live without the game, on the real island: that the clips' own motion, and the moments of its hoots, are the same here as in Blender;
// that there are enough of them; that through many nights they fly without jumping, or going through hills or trees; how much they hoot, and that by day and in storms they
// keep still and quiet; how near they let people come, and how long a light; that one comes to see whoever stays in a place; that friends are told.
//   node tools/checkOwls.mjs              (add a part's name to run only that: clips, homes, nights, near, light, visit, storm, friends; and a number for other luck)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createIsland } from '../src/world/island.js';
import { TREE_CELL, treeAt } from '../src/world/trees.js';
import { OWL_NOTES } from '../src/sound/synth.js';
import { ACT, ACTS, HOOTS, K, Owls, roostsOf } from '../src/game/owls.js';

const only = process.argv[2], part = (name, fn) => { if (!only || only === name) { const t = performance.now(); fn(); console.log(`  (${name}: ${((performance.now() - t) / 1000).toFixed(1)} s)`); } };
const isl = createIsland(1701);
isl.useWater(isl.planWater());
let seed = Number(process.argv[3] ?? 7);
const rand = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const D = 1 / 30, mid = (a, q = 0.5) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(Math.floor(s.length * q), s.length - 1)] : NaN; };
const person = (x, z, mode = 'walk', id = 'host') => ({ id, x, z, yaw: 0, mode, light: null, y: Math.max(isl.height(x, z), 0) + 1.7 });
const homes = [], took = [];
{ const g = new Owls({ island: isl, net: {}, people: () => [], rand }), n = Math.ceil(5000 / K.CELL); if (only !== 'clips') for (let i = -n; i < n; i++) for (let j = -n; j < n; j++) { const t = performance.now(), h = g.home(i, j); if (h) { homes.push(h); took.push(performance.now() - t); } } }
function game(home, all, more = {}) {
  let ms = 0;
  const g = new Owls({ island: isl, net: {}, people: () => all, rand, clock: () => (ms += 1e-6), wind: () => [2.5, 1.5], ...more });
  g.near = all; g.wake(home); g.gather = () => {};                                   // only this home's
  return { g, f: g.flocks.get(home.key) };
}

part('clips', () => {
  const info = JSON.parse(fs.readFileSync(new URL('../assets/models/owl.json', import.meta.url)));
  assert(Math.abs(info.sole - K.SOLE) < 1e-6);
  for (const [name, list] of Object.entries(info.paths)) list.forEach(([a, u], i) => { const p = K.PATHS[name]((i / 10) * K.LONG[name]); assert(Math.hypot(p[0] - a, p[1] - u) < 1e-4, `${name} goes another way than in Blender: ${p} there ${[a, u]}`); });
  assert.deepEqual(Object.keys(info.clips).sort(), [...ACTS].sort());
  const py = fs.readFileSync(new URL('../blender/owl.py', import.meta.url), 'utf8').match(/for a, b in (\(\(0\.17.*?\)\))\)/)[1].match(/[\d.]+/g).map(Number).filter((_, i) => i % 2 === 0);
  HOOTS.forEach((t, i) => assert(Math.abs(t - py[i] * info.clips.hoot.seconds) < 1e-6, `hoot ${i} begins at another time than in Blender`));
  HOOTS.forEach((t, i) => assert(Math.abs(t - OWL_NOTES[i][0]) < 0.01, `hoot ${i} is heard at another time than it's seen`));
});

part('homes', () => {
  let on = 0, heard = 0;
  for (let k = 0; k < 30000; k++) { const x = (rand() - 0.5) * 9000, z = (rand() - 0.5) * 9000, s = isl.sample(x, z); if (s.h < 0.5) continue; on++; if (homes.some((h) => Math.hypot(h.x - x, h.z - z) < 550)) heard++; }
  const all = homes.flatMap((h) => h.perches);
  console.log(`homes: ${homes.length} pairs; ${all.length} perches (${all.filter((p) => p.id).length} dead trees), ${homes.reduce((s, h) => s + h.roosts.length, 0)} roosts; one takes ${mid(took).toFixed(0)} ms to look over, at most ${Math.max(...took).toFixed(0)}; within 550 m of ${((100 * heard) / on).toFixed(0)}% of the land`);
  assert(heard / on > 0.5);
  const again = new Owls({ island: isl, net: {}, people: () => [], rand });
  for (const h of homes.slice(0, 3)) assert.deepEqual(again.home(...h.key.split(',').map(Number)), h);
  for (const h of homes) for (const r of h.roosts) {                                  // the figure finds its bough again from where it sits (owlView.js)
    let least = 1e9;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const p of roostsOf(treeAt(isl, Math.floor(r.x / TREE_CELL) + a, Math.floor(r.z / TREE_CELL) + b))) least = Math.min(least, Math.hypot(p.x - r.x, p.y - r.y, p.z - r.z));
    assert(least < 1e-6);
  }
});

/** Watches a pair for jumps, and what they go through. */
function watcher() {
  const W = { did: {}, spent: new Array(ACTS.length).fill(0), jump: 0, under: 0, hits: 0, flown: 0, over: [], fast: [], took: [], turned: 0 }, was = new Map();
  W.step = (g, f) => {
    const t0 = performance.now(); g.step(D); W.took.push(performance.now() - t0);
    for (const d of f.birds) {
      for (const n of ['x', 'y', 'z', 'yaw', 'pitch', 'bank']) assert(Number.isFinite(d[n]), `${n} is ${d[n]}`);
      const w = was.get(d);
      if (w) {
        const v = Math.hypot(d.x - w.x, d.y - w.y, d.z - w.z) / D, flies = !K.STANDS.has(d.act), turn = Math.abs(Math.atan2(Math.sin(d.yaw - w.yaw), Math.cos(d.yaw - w.yaw))) / D;
        if (v > 15) { W.jump++; if (W.jump < 6) console.log(`  a jump: ${ACTS[w.act]} → ${ACTS[d.act]}, ${(v * D).toFixed(2)} m, up ${(d.y - w.y).toFixed(2)}`); }
        if (turn > 15) W.turned++;
        if (d.act !== w.act) W.did[ACTS[d.act]] = (W.did[ACTS[d.act]] ?? 0) + 1;
        if (flies) {
          W.flown += D; W.fast.push(v);
          const s = isl.sample(d.x, d.z), top = Math.max(s.h, s.water.depth > 0 ? s.h + s.water.depth : 0, 0), t = d.y - top < 33 ? treeAt(isl, Math.floor(d.x / TREE_CELL), Math.floor(d.z / TREE_CELL)) : null;
          W.over.push(d.y - top); if (d.y < top + 0.3) { W.under += D; }
          if (t && t.kind !== 3) { const H = [24.3, 15.3, 14.1][t.kind] * t.scale, over = t.y + H - d.y, off = Math.hypot(t.x - d.x, t.z - d.z); if (over > 0.8 && off < [5.2, 4, 6.8][t.kind] * t.scale * Math.min(1, over / (0.8 * H)) * 0.8 && !(d.foot && Math.hypot(d.foot.x - t.x, d.foot.z - t.z) < 2.2)) W.hits += D; }       // (its own tree is no hindrance)
        }
      }
      W.spent[d.act] += D; was.set(d, { x: d.x, y: d.y, z: d.z, yaw: d.yaw, act: d.act });
    }
  };
  W.say = (what) => {
    const all = W.spent.reduce((p, q) => p + q);
    console.log(`${what}: ${ACTS.map((k, i) => `${k} ${((100 * W.spent[i]) / all).toFixed(0)}%`).join(', ')}`);
    console.log(`      flying ${mid(W.fast, 0.1).toFixed(1)}..${mid(W.fast, 0.9).toFixed(1)} m/s, ${mid(W.over, 0.1).toFixed(0)}..${mid(W.over, 0.9).toFixed(0)} m up; ${W.jump} jumps, ${W.turned} sudden turns, ${W.under.toFixed(2)} s in the ground, ${W.hits.toFixed(1)} s in trees, of ${W.flown.toFixed(0)} flying; a step takes ${mid(W.took).toFixed(3)} ms, one in a thousand ${mid(W.took, 0.999).toFixed(1)}, at worst ${mid(W.took, 0.9998).toFixed(1)}`);
    assert(W.jump === 0 && W.under < 0.5 && W.hits < W.flown * 0.015);
  };
  return W;
}

part('nights', () => {
  // two whole days and nights with each of some pairs, someone walking about nearby now and then
  const W = watcher(), hoots = [], near = [], byHour = new Array(24).fill(0), some = homes.filter((_, k) => k % 3 === 0), late = [];
  for (const home of some) {
    const clock = { h: 16 }, a = rand() * 6.28, p = person(home.x + Math.cos(a) * 60, home.z + Math.sin(a) * 60), { g, f } = game(home, [p], { hour: () => clock.h });
    let n = 0, was = new Map(), night = 0;
    for (let t = 0; t < 2 * 1440; t += D) {
      clock.h = (16 + t / 60) % 24;
      if (t % 90 < 30) { const q = person(p.x + 1.4 * D * Math.cos(t / 40), p.z + 1.4 * D * Math.sin(t / 40)); p.x = q.x; p.z = q.z; p.y = q.y; }
      W.step(g, f);
      const day = clock.h > 7.5 && clock.h < 18.2;
      for (const d of f.birds) {
        if (d.act === ACT.hoot && was.get(d) !== ACT.hoot) { n++; byHour[Math.floor(clock.h)]++; assert(!day, `it hooted at ${clock.h.toFixed(1)}`); near.push(Math.hypot(d.x - p.x, d.z - p.z)); }
        was.set(d, d.act);
        if (clock.h > 7.5 && clock.h < 7.5 + D / 60) late.push(d.perch?.roost ? 1 : 0);
      }
      if (clock.h > 12 && clock.h < 12 + D / 60) { hoots.push(n); n = 0; night++; }
    }
  }
  console.log(`nights: a pair hoots ${mid(hoots)} times a night (${Math.min(...hoots)}..${Math.max(...hoots)}), ${mid(near, 0.1).toFixed(0)}..${mid(near, 0.9).toFixed(0)} m from someone in their woods; by the hour: ${byHour.map((v, h) => (v ? `${h}h ${v}` : '')).filter(Boolean).join(', ')}`);
  console.log(`      on their roosts by half past seven: ${late.reduce((p, q) => p + q, 0)} of ${late.length}`);
  W.say('days and nights');
  assert(W.turned === 0, 'it turned too suddenly');
  assert(late.reduce((p, q) => p + q, 0) > late.length * 0.9 && mid(hoots) >= 8);
});

part('near', () => {
  for (const [name, v, mode] of [['creeping', 1, 'walk'], ['walking', 3.6, 'walk'], ['running', 6, 'walk'], ['an ATV', 11, 'atv']]) for (const where of ['dead tree', 'treetop', 'roost']) {
    const at = [], stare = []; let stayed = 0, n = 0;
    for (const home of homes) {
      const q = where === 'roost' ? home.roosts[0] : home.perches.find((p) => (where === 'dead tree' ? p.id : !p.id && !p.low));
      if (!q) continue;
      n++;
      const p = person(q.x + 60, q.z, mode), { g, f } = game(home, [p], { hour: () => (where === 'roost' ? 12 : 23) }), d = f.birds[0];
      f.birds.length = 1; g.sit(d, q, 500); g.think = () => {}; if (where === 'roost') { d.act = ACT.roost; d.left = 500; }
      let gone = null, looked = null;
      for (let t = 0; t < 60 / v + 6; t += D) {
        const m = Math.hypot(d.x - p.x, d.z - p.z);
        if (m > 0.6 && gone === null) { p.x += ((d.x - p.x) / m) * v * D; p.z += ((d.z - p.z) / m) * v * D; p.y = Math.max(isl.height(p.x, p.z), 0) + 1.7; }
        g.step(D); d.rest = 500;
        if (looked === null && (d.act === ACT.stare || (where === 'roost' && d.act === ACT.perch))) looked = m;
        if (gone === null && !K.STANDS.has(d.act)) gone = m;
      }
      if (gone === null) stayed++; else at.push(gone); if (looked !== null) stare.push(looked);
    }
    console.log(`near: ${name.padEnd(9)} to a ${where.padEnd(9)} ${stayed} of ${n} stayed${at.length ? `; the others went at ${mid(at).toFixed(1)} m (${Math.min(...at).toFixed(1)}..${Math.max(...at).toFixed(1)})` : ''}; ${stare.length} looked at them, from ${mid(stare).toFixed(0)} m`);
  }
});

part('light', () => {
  const secs = []; let looked = 0, n = 0;
  for (const home of homes) {
    const q = home.perches.find((p) => p.id); if (!q) continue;
    n++;
    const p = person(q.x + 22, q.z), { g, f } = game(home, [p], { hour: () => 23 }), d = f.birds[0]; f.birds.length = 1; g.sit(d, q, 500); g.think = () => {};
    let gone = null, saw = false;
    for (let t = 0; t < 60 && gone === null; t += D) { p.light = [Math.atan2(p.x - d.x, p.z - d.z), Math.atan2(d.y - p.y, Math.hypot(d.x - p.x, d.z - p.z))]; g.step(D); d.rest = 500; if (d.act === ACT.stare) saw = true; if (!K.STANDS.has(d.act)) gone = t; }
    if (gone !== null) secs.push(gone); if (saw) looked++;
  }
  console.log(`light: of ${n} with a flashlight on them ${looked} stared, and ${secs.length} left, after ${mid(secs).toFixed(0)} s (${Math.min(...secs).toFixed(0)}..${Math.max(...secs).toFixed(0)})`);
  assert(looked === n && secs.length > n * 0.8 && Math.min(...secs) > 10);
});

part('visit', () => {
  const W = watcher(), first = [], near = [], high = [], stay = []; let came = 0, n = 0, hooted = 0;
  for (const home of homes.filter((_, k) => k % 2 === 0)) {
    let at = null;
    for (let k = 0; k < 300 && !at; k++) { const a = rand() * 6.28, r = 60 + 240 * rand(), x = home.x + Math.cos(a) * r, z = home.z + Math.sin(a) * r, s = isl.sample(x, z); if (s.h > 1 && s.water.depth < -1 && s.forest < 0.6 && Math.abs(isl.height(x + 2, z) - isl.height(x - 2, z)) < 0.6) at = { x, z }; }
    if (!at) continue;
    n++;
    const clock = { h: 18 }, p = person(at.x, at.z), { g, f } = game(home, [p], { hour: () => clock.h });
    let seen = null, spent = 0, said = false;
    for (let t = 0; t < 720; t += D) {                                             // from dusk to dawn about a fire
      clock.h = (18 + t / 60) % 24;
      if (t % 20 < D) { p.x = at.x + 4 * (rand() - 0.5); p.z = at.z + 4 * (rand() - 0.5); }
      W.step(g, f);
      const d = f.birds[0];
      if (d.perch?.look) { if (seen === null) { seen = t; near.push(Math.hypot(d.x - p.x, d.z - p.z)); high.push(d.y - p.y); } spent += D; if (d.act === ACT.hoot) said = true; }
    }
    if (seen !== null) { came++; first.push(seen); stay.push(spent); if (said) hooted++; }
  }
  console.log(`visit: one came to ${came} of ${n} camps in a night, after ${mid(first).toFixed(0)} s, to a tree ${mid(near).toFixed(0)} m off (${Math.min(...near).toFixed(0)}..${Math.max(...near).toFixed(0)}), ${mid(high).toFixed(0)} m up; for ${mid(stay).toFixed(0)} s; ${hooted} hooted there`);
  W.say('visit');
  assert(came > n * 0.2 && came < n * 0.95);
});

part('storm', () => {
  let wild = false, home = 0, n = 0, hoots = 0;
  for (const h of homes.filter((_, k) => k % 3 === 0)) {
    const { g, f } = game(h, [person(h.x + 40, h.z)], { hour: () => 22, rough: () => wild });
    for (let t = 0; t < 40; t += D) g.step(D);
    wild = true; for (let t = 0; t < 120; t += D) { g.step(D); if (t > 60) hoots += f.birds.filter((d) => d.act === ACT.hoot).length; } wild = false;
    for (const d of f.birds) { n++; if (d.perch?.roost) home++; }
  }
  console.log(`storm: two minutes in, ${home} of ${n} were on their roosts`);
  assert(home > n * 0.8 && hoots === 0);
});

part('friends', () => {
  const home = homes[2], p = person(home.x + 40, home.z), { g, f } = game(home, [p], { hour: () => 21 }), friend = new Owls({ island: isl, net: {}, people: () => [], rand }), secs = 300;
  let bytes = 0, off = 0, t = 0, told = 0;
  const heard = new Map();
  for (let i = 0; i < 30 * secs; i++) {
    t += D; g.step(D);
    if (i % 2) continue;
    const m = JSON.parse(JSON.stringify({ d: g.tell() })).d;
    bytes += JSON.stringify(m ?? '').length;
    if (rand() > 0.03) friend.hear(t, m);
    if (i > 90) for (const s of friend.where(true, t)) { const d = f.birds.find((q) => q.id === s.id); if (d) off = Math.max(off, Math.hypot(d.x - s.x, d.y - s.y, d.z - s.z)); if (s.act === ACT.hoot && heard.get(s.id) !== ACT.hoot) { told++; assert(s.since < 0.6); } heard.set(s.id, s.act); }
  }
  console.log(`friends: ${(bytes / secs / 1000).toFixed(2)} KB/s for a pair; never more than ${off.toFixed(2)} m out; ${told} hoots heard`);
  assert.equal(friend.where(true, t).length, 2); assert(off < 7);
  friend.hear(t + 1, ['x']); friend.hear(t + 2, [0, 5, null, ['a', 9, 1]]);
});
