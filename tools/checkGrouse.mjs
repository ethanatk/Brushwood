// Checks how the sooty grouse live without the game, on the real island: that the clips' own motion is the same here as in Blender; that there are enough of
// them, in the woods; that they walk, feed, hoot, strut and fly without jumping or going through hills; how near they let people come; that they are up in
// trees at night; that what is heard goes with what they do; that friends see the same.
//   node tools/checkGrouse.mjs             (add a part's name to run only that: clips, homes, days, near, sit, night, voices, friends; and a number for other luck)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createIsland } from '../src/world/island.js';
import { ACT, ACTS, Grouse, HEN, K, KINDS, LASTS } from '../src/game/grouse.js';
import { AnimalSounds } from '../src/sound/animals.js';
import { BOOMS, BOW } from '../src/sound/synth.js';

const only = process.argv[2], part = (name, fn) => { if (!only || only === name) { const t = performance.now(); fn(); console.log(`  (${name}: ${((performance.now() - t) / 1000).toFixed(1)} s)`); } };
const isl = createIsland(1701);
isl.useWater(isl.planWater());
let seed = Number(process.argv[3] ?? 7);
const rand = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const D = 1 / 30, mid = (a, q = 0.5) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(Math.floor(s.length * q), s.length - 1)] : NaN; };
const turn = (a) => Math.atan2(Math.sin(a), Math.cos(a)), person = (x, z, mode = 'walk', id = 'host') => ({ id, x, z, yaw: 0, mode, y: Math.max(isl.height(x, z), 0) + 1.7 });
const homes = [], bits = [], world = { island: isl, net: {}, people: () => [], rand, hour: () => 10 };
if (only !== 'clips') { const g = new Grouse(world), n = Math.ceil(5400 / K.CELL); for (let i = -n; i < n; i++) for (let j = -n; j < n; j++) { const s = g.seek(i, j); let r, u = performance.now(); do { r = s.next(); const v = performance.now(); bits.push(v - u); u = v; } while (!r.done); if (r.value) homes.push(r.value); } }
function game(home, people, more = {}) {
  let ms = 0;
  const g = new Grouse({ ...world, people: () => people, clock: () => (ms += 1e-6), wind: () => [2.5, 1.5], ...more });
  g.near = people; g.wake(home); g.gather = () => {};                            // only this home's
  return { g, f: g.flocks.get(home.key) };
}

part('clips', () => {
  const info = JSON.parse(fs.readFileSync(new URL('../assets/models/grouse.json', import.meta.url)));
  assert.equal(info.sole, K.SOLE); assert.deepEqual(info.kinds, KINDS); assert.deepEqual(Object.keys(info.clips).sort(), [...ACTS].sort());
  for (const [name, list] of Object.entries(info.paths)) list.forEach(([a, u], i) => { const p = K.PATHS[name]((i / 10) * K.LONG[name]); assert(Math.hypot(p[0] - a, p[1] - u) < 1e-4, `${name} goes another way than in Blender: ${p}, there ${[a, u]}`); });
  for (const n in LASTS) assert.equal(info.clips[n].seconds, LASTS[n], n);
  for (const n in K.LONG) assert.equal(info.clips[n].seconds, K.LONG[n], n);
  assert.equal(info.clips.walk.speed, K.GAITS[ACT.walk]);
});

part('homes', () => {
  let on = 0, near = 0;
  for (let k = 0; k < 20000; k++) { const x = (rand() - 0.5) * 9500, z = (rand() - 0.5) * 9500, s = isl.sample(x, z); if (s.h < 4 || s.h > 600 || s.forest < 0.2) continue; on++; if (homes.some((h) => Math.hypot(h.x - x, h.z - z) < 450)) near++; }
  const av = (f) => (homes.reduce((s, h) => s + f(h), 0) / homes.length).toFixed(1);
  console.log(`homes: ${homes.length}, with ${homes.reduce((s, h) => s + h.birds.length, 0)} grouse (${homes.reduce((s, h) => s + h.birds.length - 1, 0)} hens); each ${av((h) => h.spots.length)} places on the ground, ${av((h) => h.boughs.length)} boughs, ${av((h) => h.posts.length)} dead trees; a male within 450 m of ${((100 * near) / on).toFixed(0)}% of the woods; one bit of looking takes ${mid(bits, 0.999).toFixed(1)} ms at most but for 1 in 1000`);
  assert(homes.length > 25 && near / on > 0.5 && mid(bits, 0.999) < 8);
  for (const h of homes) { assert.equal(h.birds[0].kind, 'male'); for (const b of h.birds.slice(1)) assert(b.kind === 'hen' && Math.abs(b.size - HEN) < 0.04); }
  const again = new Grouse(world);
  for (const h of homes.slice(0, 3)) assert.deepEqual(again.home(...h.key.split(',').map(Number)), h);
});

/** Watches them for jumps, and what they go through. */
function watcher() {
  const S = { did: {}, his: {}, spent: {}, jump: 0, hits: 0, struts: 0, shown: 0, took: [], ground: 0, all: 0 }, was = new Map();
  S.step = (g, f) => {
    const t0 = performance.now(); g.step(D); S.took.push(performance.now() - t0);
    for (const d of f.birds) {
      assert([d.x, d.y, d.z, d.yaw, d.pitch, d.bank].every(Number.isFinite), `lost, ${ACTS[d.act]}`);
      const w = was.get(d), name = ACTS[d.act];
      S.spent[name] = (S.spent[name] ?? 0) + D; S.all += D;
      if (d.perch?.flat) S.ground += D;
      if (w) {
        const v = Math.hypot(d.x - w.x, d.y - w.y, d.z - w.z) / D, both = K.STANDS.has(d.act) && K.STANDS.has(w.act), spin = Math.abs(turn(d.yaw - w.yaw)) / D;
        if (v > (both ? 1.2 : 19) || spin > (both ? 3.2 : 17)) { S.jump++; if (S.jump < 7) console.log(`  a jump: ${ACTS[w.act]} → ${name}, ${(v * D).toFixed(2)} m, up ${(d.y - w.y).toFixed(2)}, round ${(spin * D).toFixed(2)}`); }
        if (d.act !== w.act || d.since < w.since) {
          S.did[name] = (S.did[name] ?? 0) + 1;
          if (d.act === ACT.strut || d.act === ACT.hoot) assert.equal(d.kind, 'male', `a hen, ${name}`);
          if (d.act === ACT.hoot) assert(!d.perch.flat, 'hooting on the ground');
          if (d.act === ACT.browse) assert(d.perch.bough, 'eating needles where there are none');
          if (d.act === ACT.strut) { S.struts++; const her = f.birds.find((o) => o !== d && o.perch?.flat && Math.hypot(o.x - d.x, o.z - d.z) < 7); if (her) S.shown++; }
        }
      }
      if (K.STANDS.has(d.act) && d.perch.flat) assert(Math.abs(d.y - K.SOLE * d.size - isl.height(d.x, d.z)) < 0.02);
      if (name === 'flap' || name === 'soar') { const s = isl.sample(d.x, d.z), up = d.y - Math.max(s.h, s.h + s.water.depth, 0); if (up < 0.2) S.hits += D; }
      was.set(d, { x: d.x, y: d.y, z: d.z, yaw: d.yaw, act: d.act, since: d.since });
    }
  };
  S.tell = () => { const n = S.all; return Object.entries(S.spent).sort((p, q) => q[1] - p[1]).map(([k, v]) => `${k} ${((100 * v) / n).toFixed(v / n < 0.02 ? 1 : 0)}%`).join(', '); };
  S.sound = () => { assert.equal(S.jump, 0); assert(S.hits < 0.3, `through the ground for ${S.hits} s`); };
  return S;
}

part('days', () => {
  const S = watcher(); let birds = 0;
  for (const h of homes) { const { g, f } = game(h, []); birds += f.birds.length; for (let t = 0; t < 1200; t += D) S.step(g, f); }
  console.log(`days: ${S.tell()}\n      on the ground ${((100 * S.ground) / S.all).toFixed(0)}% of the time; each male hoots ${(S.did.hoot / homes.length / 20).toFixed(2)} times a minute, and struts ${(S.struts / homes.length / 20 * 60).toFixed(1)} an hour (${((100 * S.shown) / S.struts).toFixed(0)}% beside a hen); flies ${((60 * S.did.land) / birds / 20).toFixed(1)} times an hour; a step takes ${mid(S.took).toFixed(3)} ms, 1 in 1000 ${mid(S.took, 0.999).toFixed(1)}, at most ${S.took.reduce((a, v) => Math.max(a, v), 0).toFixed(1)}`);
  S.sound();
  assert(S.did.hoot / homes.length / 20 > 0.6 && S.struts > homes.length && S.shown > S.struts * 0.85 && S.did.land > birds * 2 && S.ground / S.all > 0.25);
});

part('near', () => {
  for (const [name, mode, v, r, sits] of [['creeping', 'walk', 0.8, 30], ['walking', 'walk', 2.4, 40], ['walking, sat', 'walk', 2.4, 40, true], ['running', 'walk', 5.5, 50], ['on an ATV', 'atv', 7, 70]]) {
    const at = [], up = [], S = watcher(), after = [];
    for (const h of homes) {
      const people = [person(h.x + 500, h.z, mode)], [p] = people, { g, f } = game(h, people), d = f.birds.at(-1);
      g.sit(d, h.spots[0], 1e9); d.left = 40; if (sits) { g.start(d, ACT.rest); d.left = 200; }
      const a = rand() * 6.28; p.x = d.x + Math.cos(a) * r; p.z = d.z + Math.sin(a) * r;
      let alert = null, went = null;
      for (let t = 0; t < 90; t += D) {
        const m = Math.hypot(d.x - p.x, d.z - p.z);
        if (m > 0.5) { p.x += ((d.x - p.x) / m) * v * D; p.z += ((d.z - p.z) / m) * v * D; p.y = Math.max(isl.height(p.x, p.z), 0) + 1.7; }
        d.rest = 1e9; S.step(g, f);
        if (d.act === ACT.watch) alert ??= m;
        if (d.act === ACT.takeoff) { went = m; break; }
      }
      if (alert !== null) up.push(alert);
      if (went !== null) at.push(went);
      for (let t = 0; t < 20; t += D) S.step(g, f);
      after.push(Math.hypot(d.x - p.x, d.z - p.z));
    }
    console.log(`near: ${name.padEnd(13)} neck up at ${mid(up).toFixed(0)} m, goes at ${mid(at).toFixed(1)} m (${at.length} of ${homes.length} went); 20 s later ${mid(after).toFixed(0)} m off`);
    S.sound(); assert(at.length > homes.length * 0.85);
    if (name === 'walking') assert(mid(at) > 1.5 && mid(at) < 8);
  }
});

part('sit', () => {
  const got = [], S = watcher();
  for (const h of homes) {
    const s = h.spots[0], p = person(s.x + 11, s.z), { g, f } = game(h, [p]); let least = 1e9;
    for (let t = 0; t < 900; t += D) { S.step(g, f); for (const d of f.birds) if (d.perch?.flat) least = Math.min(least, Math.hypot(d.x - p.x, d.z - p.z)); }
    got.push(least);
  }
  console.log(`sit: for someone sitting still in a clearing of theirs 15 minutes, the nearest one on the ground came: ${mid(got).toFixed(0)} m (${got.map((q) => q.toFixed(0)).join(' ')})`);
  S.sound(); assert(mid(got) < 30);
});

part('night', () => {
  for (const [name, hour, bad] of [['midnight', 0, false], ['storm', 11, true]]) {
    const S = watcher(); let up = 0, n = 0;
    for (const h of homes) { let H = 12, rough = false; const { g, f } = game(h, [], { hour: () => H, rough: () => rough }); for (let t = 0; t < 30; t += D) S.step(g, f); H = hour; rough = bad; for (let t = 0; t < 300; t += D) { S.step(g, f); if (t > 15) for (const d of f.birds) assert(d.act !== ACT.hoot && d.act !== ACT.strut); } for (const d of f.birds) { n++; if (d.perch?.bough && d.act === ACT.rest) up++; } }
    console.log(`night: ${name.padEnd(8)} five minutes after it sets in ${up} of ${n} sit in a fir; ${S.tell()}`);
    S.sound(); assert(up > n * 0.85);
  }
});

part('voices', () => {
  // what is heard is when his neck swells for it in blender/grouse.py
  const py = fs.readFileSync(new URL('../blender/grouse.py', import.meta.url), 'utf8'), [, from, gap] = py.match(/HOOTS = tuple\(([\d.]+) \+ ([\d.]+) \* i/).map(Number), bow = Number(py.split('def strut(self, u):')[1].match(/k = smooth\(([\d.]+),/)[1]);
  BOOMS.forEach((t, k) => assert(Math.abs(t - (from + gap * k) * LASTS.hoot) < 0.01, `a hoot at ${t} s`)); assert(Math.abs(BOW - bow * LASTS.strut) < 0.01);
  const said = {}, S = { x: 0, y: 0, z: 0 }; let hoots = 0, struts = 0, ups = 0;
  for (const home of homes.slice(0, 14)) {
    const people = [], { g, f } = game(home, people), about = [], real = performance.now, acts = new Map();
    const ears = { scape: S, grouse: new Map(), doings: { at: (kind, name) => { said[name] = (said[name] ?? 0) + 1; } }, grouseView: { about } };
    let now = 0; performance.now = () => now * 1000;
    try {
      for (; now < 900; now += D) {
        const q = f.birds[0]; Object.assign(S, { x: q.x + 25, y: q.y, z: q.z });
        g.step(D); about.length = 0; about.push(...g.where(false).map((o) => ({ ...o })));
        for (const d of f.birds) { const a = acts.get(d); if (a && (a[0] !== d.act || a[1] > d.since)) { if (d.act === ACT.hoot) hoots++; if (d.act === ACT.strut) struts++; if (d.act === ACT.takeoff) ups++; } acts.set(d, [d.act, d.since]); }
        AnimalSounds.prototype.hens.call(ears);
      }
    } finally { performance.now = real; }
  }
  console.log(`voices: near a male, each quarter of an hour: ${Object.entries(said).map(([k, v]) => `${k} ${(v / 14).toFixed(1)}`).join(', ')} (he hooted ${(hoots / 14).toFixed(1)} times, strutted ${(struts / 14).toFixed(1)}; they went up ${(ups / 14).toFixed(1)})`);
  assert(Math.abs(said.booms - hoots) <= 1); assert(said.boom <= struts && said.boom >= struts - 14);                   // (each may be in the middle of one as time runs out)
  assert(said.burst > 0 && said.cloth > 0);
});

part('friends', () => {
  const h = homes.find((q) => q.birds.length > 2) ?? homes[0], { g, f } = game(h, [person(h.x + 60, h.z, 'walk', 'guest')]), guest = new Grouse(world), past = [];
  let off = 0, sent = 0;
  for (let k = 0; k < 30 * 400; k++) {
    g.step(D); const t = k * D;
    past.push(f.birds.map((d) => ({ id: d.id, x: d.x, y: d.y, z: d.z })));
    if (k % 2 === 0) { const m = g.tell(); if (m) { sent += JSON.stringify(m).length; guest.hear(t, JSON.parse(JSON.stringify(m))); } }
    if (k > 90) { const seen = guest.where(true, t - 0.3), then = past[k - 9]; assert.equal(seen.length, then.length); for (const s of seen) { const q = then.find((o) => o.id === s.id); off = Math.max(off, Math.hypot(q.x - s.x, q.y - s.y, q.z - s.z)); } }
  }
  console.log(`friends: seen at most ${off.toFixed(2)} m from where they were; ${(sent / 400).toFixed(0)} bytes a second for ${f.birds.length}`);
  assert(off < 1.6);
});
