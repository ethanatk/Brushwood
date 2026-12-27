// Checks how the loons, harlequins and goldeneyes live without the game, on the real island: that the clips' own motion is the same here as in
// Blender; that there are enough of them, on water that suits them; that they swim, dive and fly without jumping, running aground or going through
// hills or trees; how near they let people come, and that they come nearer to someone who keeps still; that the loons call; that friends see the same.
//   node tools/checkWaterbirds.mjs             (add a part's name to run only that: clips, homes, days, near, sit, night, voices, friends; and a number for other luck)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createIsland } from '../src/world/island.js';
import * as W from '../src/game/waterbirds.js';
import { AnimalSounds } from '../src/sound/animals.js';
import { LAUGH, LOON_FROM, TREMOR, WAIL } from '../src/sound/synth.js';

const only = process.argv[2], part = (name, fn) => { if (!only || only === name) { const t = performance.now(); fn(); console.log(`  (${name}: ${((performance.now() - t) / 1000).toFixed(1)} s)`); } };
const isl = createIsland(1701);
isl.useWater(isl.planWater());
let seed = Number(process.argv[3] ?? 7);
const rand = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const D = 1 / 30, mid = (a, q = 0.5) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(Math.floor(s.length * q), s.length - 1)] : NaN; };
const person = (x, z, mode = 'walk', id = 'host', y = 0) => ({ id, x, z, yaw: 0, mode, y: Math.max(isl.height(x, z), y) + 1.7 });
const all = [{ name: 'loon', K: W.LOON, Kind: W.Loons }, { name: 'harlequin', K: W.HARLEQUIN, Kind: W.Harlequins }, { name: 'goldeneye', K: W.GOLDENEYE, Kind: W.Goldeneyes }];
for (const b of all) {
  b.homes = []; b.took = []; b.bits = [];
  const g = new b.Kind({ island: isl, net: {}, people: () => [], rand }), n = Math.ceil(5400 / b.K.CELL);
  if (only !== 'clips') for (let i = -n; i < n; i++) for (let j = -n; j < n; j++) {
    const t = performance.now(), s = g.seek(i, j);
    let r, u = t;
    do { r = s.next(); const v = performance.now(); b.bits.push(v - u); u = v; } while (!r.done);
    b.took.push(performance.now() - t);
    if (r.value) b.homes.push(r.value);
  }
}
function game(b, home, people, more = {}) {
  let ms = 0;
  const g = new b.Kind({ island: isl, net: {}, people: () => people, rand, clock: () => (ms += 1e-6), wind: () => [2.5, 1.5], ...more });
  g.near = people; g.wake(home);
  g.gather = () => {};                                                             // only this home's
  return { g, f: g.flocks.get(home.key) };
}

part('clips', () => {
  for (const b of all) {
    const info = JSON.parse(fs.readFileSync(new URL(`../assets/models/${b.name}.json`, import.meta.url))), { K } = b, called = (n) => (n === 'glide' ? 'soar' : n);
    assert(Math.abs(info.sole - K.SOLE) < 1e-6 && Math.abs(info.afloat - K.AFLOAT) < 1e-6);
    for (const [name, list] of Object.entries(info.paths)) list.forEach(([a, u], i) => { const p = K.PATHS[name]((i / 10) * K.LONG[name]); assert(Math.hypot(p[0] - a, p[1] - u) < 1e-4, `${b.name}: ${name} goes another way than in Blender: ${p}, there ${[a, u]}`); });
    assert.deepEqual(Object.keys(info.clips).map(called).sort(), [...K.ACTS].sort(), b.name);
    assert.deepEqual(info.kinds, K.KINDS);
    for (const n in K.LASTS) if (info.clips[n] && n !== 'stretch') assert.equal(info.clips[n].seconds, K.LASTS[n], `${b.name} ${n}`);
  }
});

part('homes', () => {
  for (const b of all) {
    const H = b.homes, lakes = H.filter((h) => h.y > 0).length;
    let on = 0, near = 0;
    for (let k = 0; k < 40000; k++) { const x = (rand() - 0.5) * 9500, z = (rand() - 0.5) * 9500, s = isl.sample(x, z); if (s.h < 0.5 || s.e > 40) continue; on++; if (H.some((h) => Math.hypot(h.x - x, h.z - z) < 400)) near++; }
    console.log(`homes: ${H.length} of ${b.name}s (${lakes} on lakes), ${H.reduce((s, h) => s + h.birds.length, 0)} birds; ${(H.reduce((s, h) => s + h.waters.length, 0) / H.length).toFixed(1)} places to come down and ${(H.reduce((s, h) => s + h.rocks.length, 0) / H.length).toFixed(1)} rocks each; ${H.filter((h) => !h.waters.length).length} can't fly; within 400 m of ${((100 * near) / on).toFixed(0)}% of the shore; one takes ${mid(b.took).toFixed(0)} ms to look over, at most ${Math.max(...b.took).toFixed(0)}, 1 in 1000 bits of that ${mid(b.bits, 0.999).toFixed(1)}`);
    assert(near / on > 0.3 && mid(b.bits, 0.999) < 8);
    const again = new b.Kind({ island: isl, net: {}, people: () => [], rand });
    for (const h of H.slice(0, 3)) assert.deepEqual(again.home(...h.key.split(',').map(Number)), h);
  }
});

/** Watches a party for jumps, and what it goes through. */
function watcher(b) {
  const { K } = b, { ACTS, ACT } = K, S = { did: {}, spent: {}, jump: 0, ground: 0, hits: 0, flown: 0, dives: [], deepest: 0, took: [], wail: 0 }, was = new Map();
  S.step = (g, f) => {
    const t0 = performance.now(); g.step(D); S.took.push(performance.now() - t0);
    for (const d of f.birds) {
      assert([d.x, d.y, d.z, d.yaw, d.pitch, d.bank].every(Number.isFinite), `${b.name}: lost, ${ACTS[d.act]}`);
      const w = was.get(d), name = ACTS[d.act];
      S.spent[name] = (S.spent[name] ?? 0) + D;
      if (w) {
        const v = Math.hypot(d.x - w.x, d.y - w.y, d.z - w.z) / D, most = K.STANDS.has(d.act) && K.STANDS.has(w.act) ? 1.9 : ['dive', 'under', 'surface'].includes(name) ? 3.4 : 25, spin = Math.abs(turn(d.yaw - w.yaw)) / D;
        if (v > most || spin > (name === 'takeoff' ? 13 : 9)) { S.jump++; if (S.jump < 7) console.log(`  ${b.name}: a jump: ${ACTS[w.act]} → ${name}, ${(v * D).toFixed(2)} m, up ${(d.y - w.y).toFixed(2)}, round ${(spin * D).toFixed(2)}`); }
        if (d.act !== w.act) { S.did[name] = (S.did[name] ?? 0) + 1; if (name === 'dive') w.down = 0; if (name === 'surface') S.dives.push(w.down); }
        w.down = (w.down ?? 0) + D;
      }
      if (name === 'under') S.deepest = Math.max(S.deepest, f.home.y - d.y);
      const s = isl.sample(d.x, d.z), up = d.y - Math.max(s.h, s.water.depth > 0 ? s.water.lake || 0 : 0);
      if (K.WET.has(d.act) || ['dive', 'under', 'surface'].includes(name)) { if (!(g.deep(d.x, d.z, f.home.y) > 0.25) && d.act !== ACT.patter) S.ground += D; if (name === 'under' && d.y < s.h) S.hits += D; }
      else if (name === 'flap' || name === 'soar') { S.flown += D; if (up < (K.RUN ? 0.04 : 0.2)) { if (S.hits > 0.3 && S.hits < 0.4) console.log(`  low: ${name} ${up.toFixed(2)} m over ${s.h.toFixed(2)}, at ${d.x.toFixed(0)}, ${d.z.toFixed(0)}, ${d.ring ? `ring ${JSON.stringify(d.ring)}` : `leg ${d.leg?.s.toFixed(0)} of ${d.leg?.L.toFixed(0)}`}`); S.hits += D; } }          // (a loon skims it)
      was.set(d, { ...w, x: d.x, y: d.y, z: d.z, yaw: d.yaw, act: d.act });
    }
  };
  S.tell = () => { const n = Object.values(S.spent).reduce((a, v) => a + v, 0); return Object.entries(S.spent).sort((p, q) => q[1] - p[1]).map(([k, v]) => `${k} ${((100 * v) / n).toFixed(v / n < 0.02 ? 1 : 0)}%`).join(', '); };
  return S;
}
const turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));

part('days', () => {
  for (const b of all) {
    const S = watcher(b), some = b.homes.filter((h, k) => k % Math.ceil(b.homes.length / 16) === 0);
    for (const h of some) { const { g, f } = game(b, h, []); for (let t = 0; t < 900; t += D) S.step(g, f); }
    console.log(`days: ${b.name}: ${S.tell()}\n      dives of ${mid(S.dives).toFixed(0)} s, down to ${S.deepest.toFixed(1)} m; a step takes ${mid(S.took).toFixed(3)} ms, 1 in 1000 ${mid(S.took, 0.999).toFixed(1)}, at most ${S.took.reduce((a, v) => Math.max(a, v), 0).toFixed(1)}`);
    assert.equal(S.jump, 0); assert.equal(S.ground, 0, 'aground'); assert(S.hits < 0.3, `through the ground for ${S.hits} s`);
    assert(S.did.dive > 20 && S.did.surface > 20 && S.did.flap > 0);
    if (b.name === 'harlequin') assert(S.spent.perch > 60 && S.did.land > 3 && S.did.takeoff > 3);
  }
});

part('near', () => {
  const ways = [['walking', 'swim', 2.4, 40], ['in a canoe, easy', 'canoe', 1.4, 60], ['in a canoe, hard', 'canoe', 3, 60], ['in a boat', 'boat', 7, 110]];
  for (const b of all) {
    const told = [];
    for (const [name, mode, v, r] of ways) {
      const at = [], how = {}, S = watcher(b);
      for (const h of b.homes.filter((q, k) => k % Math.ceil(b.homes.length / 14) === 0)) {
        const p = person(h.x + r, h.z, mode, 'host', h.y), { g, f } = game(b, h, [p]);
        const a = rand() * 6.28; p.x = h.x + Math.cos(a) * r; p.z = h.z + Math.sin(a) * r;
        for (const d of f.birds) d.rest = 1e9;
        let went = null;
        for (let t = 0; t < 90; t += D) {
          const up = f.birds.filter((d) => d.perch && b.K.STANDS.has(d.act));
          if (!up.length) break;
          const n = up.reduce((x, y) => (Math.hypot(x.x - p.x, x.z - p.z) < Math.hypot(y.x - p.x, y.z - p.z) ? x : y)), m = Math.hypot(n.x - p.x, n.z - p.z), before = n.worry;
          if (m > 0.5) { p.x += ((n.x - p.x) / m) * v * D; p.z += ((n.z - p.z) / m) * v * D; }
          S.step(g, f);
          if (before > 0.8 && (n.act === b.K.ACT.dive || n.going || n.act === b.K.ACT.takeoff)) { went = m; how[n.act === b.K.ACT.dive ? 'dived' : 'flew'] = (how[n.act === b.K.ACT.dive ? 'dived' : 'flew'] ?? 0) + 1; break; }
        }
        if (went !== null) at.push(went);
        for (let t = 0; t < 25; t += D) S.step(g, f);
        const m = Math.min(...f.birds.map((d) => Math.hypot(d.x - p.x, d.z - p.z)));
        told.push(m);
      }
      assert.equal(S.jump, 0); assert(S.hits < 0.5, `through the ground for ${S.hits} s`); assert(S.ground < 0.2);
      console.log(`near: ${b.name.padEnd(9)} ${name.padEnd(17)} goes at ${mid(at).toFixed(0)} m (${JSON.stringify(how)} of 14 or so)`);
    }
  }
});

part('sit', () => {
  for (const b of all) {
    const got = [];
    for (const h of b.homes.filter((q, k) => k % Math.ceil(b.homes.length / 14) === 0)) {
      let p = null;
      for (let r = 20; r < 110 && !p; r += 5) for (let a = 0; a < 6.28 && !p; a += 0.4) { const x = h.x + Math.cos(a) * r, z = h.z + Math.sin(a) * r, s = isl.sample(x, z); if (s.h > h.y + 0.5 && !(s.water.depth > 0)) p = person(x, z); }
      if (!p) continue;
      const { g, f } = game(b, h, [p]), S = watcher(b);
      let least = 1e9, first = null;
      for (let t = 0; t < 600; t += D) { S.step(g, f); if (t > 5) for (const d of f.birds) if (d.perch) { const m = Math.hypot(d.x - p.x, d.z - p.z); first ??= m; least = Math.min(least, m); } }
      got.push([first, least]);
      assert.equal(S.jump, 0);
    }
    console.log(`sit: ${b.name.padEnd(9)} for someone sitting still by the water 10 minutes: at first ${mid(got.map((q) => q[0])).toFixed(0)} m off, at the nearest ${mid(got.map((q) => q[1])).toFixed(0)} m (${got.map((q) => q[1].toFixed(0)).join(' ')})`);
    assert(mid(got.map((q) => q[1])) < 32);
  }
});

part('night', () => {
  for (const b of all) for (const [name, hour, dark, bad] of [['noon', 12, false, false], ['dusk', 19, true, false], ['midnight', 0.5, true, false], ['storm', 14, false, true]]) {
    const S = watcher(b); let n = 0;
    for (const h of b.homes.slice(0, 8)) { const { g, f } = game(b, h, [], { hour: () => hour, dark: () => dark, rough: () => bad }); n++; for (let t = 0; t < 600; t += D) S.step(g, f); }
    console.log(`night: ${b.name.padEnd(9)} ${name.padEnd(8)} ${S.did.wail !== undefined ? `${(S.did.wail / n / 10).toFixed(2)} wails a minute from each party; ` : ''}${S.tell()}`);
    if (dark || bad) assert(!(S.did.rise > n));
    if (b.name === 'loon' && name === 'dusk') assert(S.did.wail > 2 * n);
    if (bad) assert(!S.did.wail);
  }
});

part('voices', () => {
  // what is heard is when the bill opens for it in blender/waterbirds.py
  const py = fs.readFileSync(new URL('../blender/waterbirds.py', import.meta.url), 'utf8'), note = (name) => [...py.split(`def ${name}(self, u):`)[1].match(/note = (.*)/)[1].matchAll(/smooth\(([\d.]+), ([\d.]+), u\)/g)].map((m) => [Number(m[1]), Number(m[2])]);
  const same = (t, q, long, what) => assert(Math.abs(t - q * long) < 0.03, `${what}: heard at ${t} s, seen at ${(q * long).toFixed(2)}`), w = note('wail'), l = note('laugh');
  same(WAIL[0][0], w[0][0], 4, 'the wail’s low note'); same(WAIL[0][1], w[1][1], 4, 'its end'); same(WAIL[1][0], w[2][0], 4, 'the high note'); same(WAIL[1][1], w[3][1], 4, 'its end');
  same(LAUGH[0], l[0][0], 2, 'the laugh'); same(LAUGH[1], l[1][1], 2, 'its end');
  assert.equal(Number(py.split('def laugh(self, u):')[1].match(/sin\(u \* (\d+)\)/)[1]) / 2, TREMOR);
  assert(LOON_FROM.wail < WAIL[0][0] && LOON_FROM.laugh < LAUGH[0]);
  // ten minutes by each of a few parties, 40 m off, and someone who then walks up to them: what is heard of it
  for (const b of all) {
    const said = {}, n = Math.min(b.homes.length, 10);
    let last = -9, thick = 0, parties = 0;
    for (const home of b.homes.slice(0, n)) {
      const people = [], { g, f } = game(b, home, people, b.name === 'loon' && ++parties % 2 ? { hour: () => 19, dark: () => true } : { hour: () => 12, dark: () => false }), S = { x: f.home.x + 40, y: f.home.y + 1.7, z: f.home.z };
      let now = 0; last = -9;
      const about = [], view = { B: { K: b.K }, about }, was = performance.now;
      const ears = { scape: S, cried: {}, fowl: new Map(), doings: { at: (kind, name) => { said[name] = (said[name] ?? 0) + 1; if (name === 'wail') { if (now - last < 1) thick++; last = now; } } }, waterfowl: {} };
      performance.now = () => now * 1000;
      try {
        for (; now < 600; now += D) {
          if (now > 480) { const q = g.where(false)[0]; if (q) { people[0] = person(q.x + 20 - (now % 20), q.z, 'boat', 'host', f.home.y); g.near = people; } }
          g.step(D); about.length = 0; for (const q of g.where(false)) about.push({ ...q });
          const heard = new Map(); AnimalSounds.prototype.afloat.call(ears, b.name, view, heard); ears.fowl = heard;
        }
      } finally { performance.now = was; }
    }
    console.log(`voices: ${b.name.padEnd(9)} near one party, each ten minutes: ${Object.entries(said).map(([k, v]) => `${k} ${(v / n).toFixed(1)}`).join(', ')}${thick ? ` (${thick} wails at once)` : ''}`);
    for (const k of { loon: ['wail', 'laugh', 'loonHoo', 'cloth'], harlequin: ['squeal', 'cloth'], goldeneye: ['peent', 'whistler', 'cloth'] }[b.name]) assert(said[k] > 0, `no ${k} from the ${b.name}s`);
  }
});

part('friends', () => {
  for (const b of all) {
    const { g, f } = game(b, b.homes[2], [person(b.homes[2].x + 90, b.homes[2].z, 'swim', 'guest', b.homes[2].y)]), guest = new b.Kind({ island: isl, net: {}, people: () => [] });
    let off = 0, sent = 0, n = 0;
    const past = [];
    for (let k = 0; k < 30 * 300; k++) {
      g.step(D); const t = k * D;
      past.push(f.birds.map((d) => ({ id: d.id, x: d.x, y: d.y, z: d.z, act: d.act })));
      if (k % 2 === 0) { const m = g.tell(); if (m) { sent += JSON.stringify(m).length; guest.hear(t, JSON.parse(JSON.stringify(m))); } }
      if (k > 90) { const seen = guest.where(true, t - 0.3), then = past[k - 9]; assert.equal(seen.length, then.length); for (const s of seen) { const q = then.find((o) => o.id === s.id); off = Math.max(off, Math.hypot(q.x - s.x, q.y - s.y, q.z - s.z)); n++; } }
    }
    console.log(`friends: ${b.name}: seen at most ${off.toFixed(2)} m from where they were; ${(sent / 300).toFixed(0)} bytes a second for ${f.birds.length}`);
    assert(off < 1.6);
  }
});
