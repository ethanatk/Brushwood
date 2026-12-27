// Checks how the great blue herons live without the game, on the real island: that the clips' own motion is the same here as in Blender; that there are
// enough of them, by water that suits them, on some days; that they wade, fish and fly without jumping, going under or through hills and trees; how near they
// let people come, and that one comes to someone who keeps still; that they sleep in trees; that what is heard goes with the bill; that friends see the same.
//   node tools/checkHerons.mjs             (add a part's name to run only that: clips, homes, days, near, sit, night, voices, friends; and a number for other luck)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createIsland } from '../src/world/island.js';
import { ACT, ACTS, Herons, K, KINDS, LASTS } from '../src/game/herons.js';
import { AnimalSounds } from '../src/sound/animals.js';
import { FRAANK, HERON_FROM } from '../src/sound/synth.js';

const only = process.argv[2], part = (name, fn) => { if (!only || only === name) { const t = performance.now(); fn(); console.log(`  (${name}: ${((performance.now() - t) / 1000).toFixed(1)} s)`); } };
const isl = createIsland(1701);
isl.useWater(isl.planWater());
let seed = Number(process.argv[3] ?? 7);
const rand = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const D = 1 / 30, mid = (a, q = 0.5) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(Math.floor(s.length * q), s.length - 1)] : NaN; };
const turn = (a) => Math.atan2(Math.sin(a), Math.cos(a)), person = (x, z, mode = 'walk', id = 'host') => ({ id, x, z, yaw: 0, mode, y: Math.max(isl.height(x, z), 0) + 1.7 });
const homes = [], bits = [], world = { island: isl, net: {}, people: () => [], rand };
if (only !== 'clips') { const g = new Herons(world), n = Math.ceil(5400 / K.CELL); for (let i = -n; i < n; i++) for (let j = -n; j < n; j++) { const s = g.seek(i, j); let r, u = performance.now(); do { r = s.next(); const v = performance.now(); bits.push(v - u); u = v; } while (!r.done); if (r.value) homes.push(r.value); } }
function game(home, people, more = {}) {
  let ms = 0;
  const g = new Herons({ ...world, people: () => people, clock: () => (ms += 1e-6), wind: () => [2.5, 1.5], ...more });
  g.near = people; g.here = () => true; g.wake(home); g.gather = () => {};         // only this home's, and whatever the day
  return { g, f: g.flocks.get(home.key) };
}

part('clips', () => {
  const info = JSON.parse(fs.readFileSync(new URL('../assets/models/heron.json', import.meta.url)));
  assert.equal(info.sole, K.SOLE); assert.deepEqual(info.kinds, KINDS); assert.deepEqual(Object.keys(info.clips).sort(), [...ACTS].sort());
  for (const [name, list] of Object.entries(info.paths)) list.forEach(([a, u], i) => { const p = K.PATHS[name]((i / 10) * K.LONG[name]); assert(Math.hypot(p[0] - a, p[1] - u) < 1e-4, `${name} goes another way than in Blender: ${p}, there ${[a, u]}`); });
  for (const n in LASTS) assert.equal(info.clips[n].seconds, LASTS[n], n);
  for (const n of ['walk', 'wade']) assert.equal(info.clips[n].speed, K.GAITS[ACT[n]], n);
});

part('homes', () => {
  const g = new Herons(world), days = Array.from({ length: 30 }, (_, k) => { g.day = () => k; return homes.filter((h) => g.here(h)).length; });
  let on = 0, near = 0;
  for (let k = 0; k < 40000; k++) { const x = (rand() - 0.5) * 9500, z = (rand() - 0.5) * 9500, s = isl.sample(x, z); if (s.h < 0.5 || s.e > 40) continue; on++; if (homes.some((h) => Math.hypot(h.x - x, h.z - z) < 500)) near++; }
  console.log(`homes: ${homes.length} (${homes.filter((h) => h.spots[0].y > 1).length} on lakes and rivers), with ${homes.reduce((s, h) => s + h.birds.length, 0)} herons; on a day ${Math.min(...days)} to ${Math.max(...days)} of them; ${(homes.reduce((s, h) => s + h.spots.length, 0) / homes.length).toFixed(1)} spots and ${(homes.reduce((s, h) => s + h.trees.length, 0) / homes.length).toFixed(1)} trees each; within 500 m of ${((100 * near) / on).toFixed(0)}% of the shore; one bit of looking takes ${mid(bits, 0.999).toFixed(1)} ms at most but for 1 in 1000`);
  assert(homes.length > 15 && Math.min(...days) > 4 && Math.max(...days) < homes.length && mid(bits, 0.999) < 8);
  for (const h of homes) for (const p of h.spots) assert(g.shallow(p.x, p.z));
  const again = new Herons(world);
  for (const h of homes.slice(0, 3)) assert.deepEqual(again.home(...h.key.split(',').map(Number)), h);
  // not there on one day, and there on the next: but not all at once beside someone
  const p = [person(homes[0].x + 60, homes[0].z)], n = new Herons({ ...world, people: () => p });
  n.near = p; n.here = () => false; n.wake(homes[0]); assert.equal(n.flocks.size, 0); n.here = () => true; n.wake(homes[0]); assert.equal(n.flocks.size, 0); n.near = []; n.wake(homes[0]); assert.equal(n.flocks.size, 1);
});

/** Watches them for jumps, and what they go through. */
function watcher() {
  const S = { did: {}, spent: {}, jump: 0, hits: 0, sunk: 0, dry: 0, wading: 0, caught: 0, struck: 0, took: [] }, was = new Map();
  S.step = (g, f) => {
    const t0 = performance.now(); g.step(D); S.took.push(performance.now() - t0);
    for (const d of f.birds) {
      assert([d.x, d.y, d.z, d.yaw, d.pitch, d.bank].every(Number.isFinite), `lost, ${ACTS[d.act]}`);
      const w = was.get(d), name = ACTS[d.act];
      S.spent[name] = (S.spent[name] ?? 0) + D;
      if (w) {
        const v = Math.hypot(d.x - w.x, d.y - w.y, d.z - w.z) / D, both = K.STANDS.has(d.act) && K.STANDS.has(w.act), spin = Math.abs(turn(d.yaw - w.yaw)) / D;
        if (v > (both ? 1.2 : 16) || spin > (both ? 1 : 13)) { S.jump++; if (S.jump < 7) console.log(`  a jump: ${ACTS[w.act]} → ${name}, ${(v * D).toFixed(2)} m, up ${(d.y - w.y).toFixed(2)}, round ${(spin * D).toFixed(2)}`); }
        if (d.act !== w.act) { S.did[name] = (S.did[name] ?? 0) + 1; if (name === 'strike') { S.struck++; if (d.fish) S.caught++; if (!g.bites(d)) S.dry++; } }
      }
      if (K.STANDS.has(d.act) && d.perch.flat) { const deep = g.deep(d.x, d.z); if (deep > 0.29) S.sunk += D; if (deep > 0) S.wading += D; assert(Math.abs(d.y - K.SOLE * d.size - isl.height(d.x, d.z)) < 0.02); }
      if (d.fish) assert(name === 'strike' || name === 'swallow', `a fish while ${name}`);
      if (name === 'flap' || name === 'soar') { const s = isl.sample(d.x, d.z), up = d.y - Math.max(s.h, s.h + s.water.depth, 0); if (up < 0.2) S.hits += D; }
      was.set(d, { x: d.x, y: d.y, z: d.z, yaw: d.yaw, act: d.act });
    }
  };
  S.tell = () => { const n = Object.values(S.spent).reduce((a, v) => a + v, 0); return Object.entries(S.spent).sort((p, q) => q[1] - p[1]).map(([k, v]) => `${k} ${((100 * v) / n).toFixed(v / n < 0.02 ? 1 : 0)}%`).join(', '); };
  S.sound = () => { assert.equal(S.jump, 0); assert.equal(S.sunk, 0, 'too deep'); assert.equal(S.dry, 0, 'struck the ground'); assert(S.hits < 0.3, `through the ground for ${S.hits} s`); };
  return S;
}

part('days', () => {
  const S = watcher(); let birds = 0;
  for (const h of homes) { const { g, f } = game(h, []); birds += f.birds.length; for (let t = 0; t < 1200; t += D) S.step(g, f); }
  console.log(`days: ${S.tell()}\n      each strikes ${(S.struck / birds / 20).toFixed(2)} times a minute, and has a fish ${((100 * S.caught) / S.struck).toFixed(0)}% of the time; in the water ${((100 * S.wading) / (birds * 1200)).toFixed(0)}%; a step takes ${mid(S.took).toFixed(3)} ms, 1 in 1000 ${mid(S.took, 0.999).toFixed(1)}, at most ${S.took.reduce((a, v) => Math.max(a, v), 0).toFixed(1)}`);
  S.sound();
  assert(S.struck > birds * 5 && Math.abs(S.did.swallow - S.caught) <= birds && S.did.land > birds * 2);
});

part('near', () => {
  for (const [name, mode, v, r] of [['creeping', 'walk', 0.8, 45], ['walking', 'walk', 2.4, 60], ['running', 'walk', 5.5, 80], ['in a canoe, easy', 'canoe', 1.4, 60], ['in a boat', 'boat', 7, 120]]) {
    const at = [], up = [], S = watcher(), after = [];
    for (const h of homes) {
      const people = [person(h.x + 500, h.z, mode)], [p] = people, { g, f } = game(h, people), d = f.birds[0];
      g.sit(d, h.spots[0], 1e9); d.left = 20;
      const a = rand() * 6.28; p.x = d.x + Math.cos(a) * r; p.z = d.z + Math.sin(a) * r;
      let alert = null, went = null;
      for (let t = 0; t < 120; t += D) {
        const m = Math.hypot(d.x - p.x, d.z - p.z);
        if (m > 0.5) { p.x += ((d.x - p.x) / m) * v * D; p.z += ((d.z - p.z) / m) * v * D; p.y = Math.max(isl.height(p.x, p.z), 0) + 1.7; }
        d.rest = 1e9; S.step(g, f);
        if (d.act === ACT.watch) alert ??= m;
        if (d.act === ACT.takeoff) { went = m; break; }
      }
      if (alert !== null) up.push(alert);
      if (went !== null) at.push(went);
      for (let t = 0; t < 30; t += D) S.step(g, f);
      after.push(Math.hypot(d.x - p.x, d.z - p.z));
    }
    console.log(`near: ${name.padEnd(17)} neck up at ${mid(up).toFixed(0)} m, goes at ${mid(at).toFixed(0)} m (${at.length} of ${homes.length} went); half a minute later ${mid(after).toFixed(0)} m off`);
    S.sound(); assert(at.length > homes.length * 0.8);
  }
});

part('sit', () => {
  const got = [], S = watcher();
  for (const h of homes) {
    let p = null; const s = h.spots[1];
    for (let r = 14; r < 60 && !p; r += 3) for (let a = 0; a < 6.28 && !p; a += 0.4) { const x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r, q = isl.sample(x, z); if (q.h > 0.5 && q.water.depth < -0.4) p = person(x, z); }
    if (!p) continue;
    const { g, f } = game(h, [p]); let least = 1e9;
    for (let t = 0; t < 900; t += D) { S.step(g, f); for (const d of f.birds) if (d.perch) least = Math.min(least, Math.hypot(d.x - p.x, d.z - p.z)); }
    got.push(least);
  }
  console.log(`sit: for someone sitting still by the water 15 minutes, the nearest one came: ${mid(got).toFixed(0)} m (${got.map((q) => q.toFixed(0)).join(' ')})`);
  S.sound(); assert(mid(got) < 40);
});

part('night', () => {
  for (const [name, dark, bad] of [['midnight', true, false], ['storm', false, true]]) {
    const S = watcher(); let up = 0, n = 0, trees = 0;
    for (const h of homes) { const { g, f } = game(h, []); g.dark = () => dark; g.rough = () => bad; for (let t = 0; t < 300; t += D) S.step(g, f); for (const d of f.birds) { n++; if (h.trees.length) { trees++; if (d.perch && !d.perch.flat) up++; } } }
    console.log(`night: ${name.padEnd(8)} five minutes after it sets in ${up} of ${trees} with trees by them are up in one; ${S.tell()}`);
    S.sound(); if (dark) assert(up > trees * 0.8);
  }
});

part('voices', () => {
  // what is heard is when the bill opens for it in blender/heron.py
  const py = fs.readFileSync(new URL('../blender/heron.py', import.meta.url), 'utf8'), ups = py.split('def call(self, u):')[1].match(/for a in \(([\d., ]+)\)/)[1].split(',').map(Number), off = py.match(/rot\(X, -17 \* smooth\(([\d.]+), [\d.]+, t\)/)[1] * (K.LONG.takeoff / 1.2);
  ups.forEach((u, k) => assert(Math.abs(FRAANK[k] - u * LASTS.call) < 0.05, `a croak at ${FRAANK[k]} s, its bill at ${u * LASTS.call}`)); assert(Math.abs(HERON_FROM.takeoff - off) < 0.03);
  const said = {}, S = { x: 0, y: 0, z: 0 };
  for (const home of homes.slice(0, 12)) {
    const people = [], { g, f } = game(home, people), about = [], was = performance.now; Object.assign(S, { x: home.x + 25, y: home.spots[0].y + 1.7, z: home.z });
    const ears = { scape: S, cried: {}, tall: new Map(), doings: { at: (kind, name) => { said[name] = (said[name] ?? 0) + 1; } }, heronView: { about } };
    let now = 0; performance.now = () => now * 1000;
    try { for (; now < 600; now += D) { if (now > 500) { const q = f.birds[0]; people[0] = person(q.x + 15 - (now % 15), q.z); } g.step(D); about.length = 0; about.push(...g.where(false).map((q) => ({ ...q }))); AnimalSounds.prototype.herons.call(ears); } } finally { performance.now = was; }
  }
  console.log(`voices: near one place, each ten minutes: ${Object.entries(said).map(([k, v]) => `${k} ${(v / 12).toFixed(1)}`).join(', ')}`);
  for (const k of ['fraank', 'fraanks', 'cloth']) assert(said[k] > 0, `no ${k}`);
});

part('friends', () => {
  const h = homes.find((q) => q.birds.length > 1), { g, f } = game(h, [person(h.x + 90, h.z, 'walk', 'guest')]), guest = new Herons(world), past = [];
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
