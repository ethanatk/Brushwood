// Checks how the eagles live without the game, on the real island: that there are enough of them, with perches and water that
// suit; that they fly without jumping, or going through hills, trees or water; that they fish; that people hardly trouble them.
//   node tools/checkEagles.mjs            (add a part's name to run only that: homes, clips, days, near, night, friends; and a number for other luck)
import assert from 'node:assert/strict';
import { createIsland } from '../src/world/island.js';
import { TREE_CELL, treeAt } from '../src/world/trees.js';
import { ACT, ACTS, Eagles, PATHS, SOLE, along, curves, stands } from '../src/game/eagles.js';

const only = process.argv[2], part = (name, fn) => { if (!only || only === name) { const t = performance.now(); fn(); console.log(`  (${name}: ${((performance.now() - t) / 1000).toFixed(1)} s)`); } };
const isl = createIsland(1701);
isl.useWater(isl.planWater());
let seed = Number(process.argv[3] ?? 7);
const rand = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const D = 1 / 30, mid = (a, q = 0.5) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(Math.floor(s.length * q), s.length - 1)] : NaN; };
const person = (x, z, mode = 'walk', id = 'host') => ({ id, x, z, yaw: 0, mode, y: Math.max(isl.height(x, z), 0) + 1.7 });
const homes = [], took = [];
const plain = () => { const g = new Eagles({ island: isl, net: {}, people: () => [], rand }); for (const h of homes) g.homes.set(h.key, h); return g; };
{ const g = new Eagles({ island: isl, net: {}, people: () => [], rand }); for (let i = -8; i < 8; i++) for (let j = -8; j < 8; j++) { const t = performance.now(), h = g.home(i, j); if (h) { homes.push(h); took.push(performance.now() - t); } } }
/** One home awake, with these people about. */
function game(home, all, more = {}) {
  let ms = 0;
  const g = new Eagles({ island: isl, net: {}, people: () => all, rand, clock: () => (ms += 1e-6), ...more });
  for (const h of homes) g.homes.set(h.key, h);
  g.near = all; g.wake(home);
  return { g, f: g.flocks.get(home.key) };
}

part('homes', () => {
  const n = (k) => homes.reduce((s, h) => s + h[k].length, 0);
  console.log(`homes: ${homes.length} stretches, ${n('birds')} eagles; ${n('perches')} perches (${homes.flatMap((h) => h.perches).filter((p) => p.id).length} of them dead trees), ${n('beach')} places on beaches, ${n('water')} to fish; a stretch takes ${mid(took).toFixed(0)} ms to look over, at most ${Math.max(...took).toFixed(0)}`);
  let shore = 0, near = 0;
  for (let k = 0; k < 40000; k++) { const x = (rand() - 0.5) * 9000, z = (rand() - 0.5) * 9000, s = isl.sample(x, z); if (s.h < 0.5 || s.e > 60) continue; shore++; if (homes.some((h) => Math.hypot(h.x - x, h.z - z) < 450)) near++; }
  console.log(`       from ${((100 * near) / shore).toFixed(0)}% of the shore, a stretch is within 450 m`);
  assert(homes.length > 25 && near / shore > 0.6);
  const again = new Eagles({ island: isl, net: {}, people: () => [], rand });
  for (const h of homes.slice(0, 3)) assert.deepEqual(again.home(...h.key.split(',').map(Number)), h);
});

part('clips', () => {
  // the curves end where they should, and the clips that move join standing without a step
  for (let k = 0; k < 4000; k++) {
    const a = { x: rand() * 300, z: rand() * 300, h: rand() * 6.28 }, b = { x: rand() * 300, z: rand() * 300, h: rand() * 6.28 };
    for (const c of curves(a, b, 27)) { const e = along(a, c.parts, c.L); assert(Math.hypot(e.x - b.x, e.z - b.z) < 1e-6 && Math.abs(Math.sin(e.h - b.h)) < 1e-6, 'a curve goes astray'); }
  }
  assert(Math.abs(PATHS.takeoff(0)[1] - SOLE) < 1e-9 && Math.abs(PATHS.land(2.3)[1] - SOLE) < 1e-9);
});

part('days', () => {
  // whole days with someone standing about
  const did = {}, spent = new Array(ACTS.length).fill(0), high = [], took = [], seen = [], strikes = [], fast = [], turn = []; let jump = 0, hits = 0, under = 0, flown = 0, meals = 0, n = 0, stuck = 0, bankMost = 0;
  const some = homes.filter((_, k) => k % 3 === 0), long = 600;
  for (const home of some) {
    const a = rand() * 6.28, p = person(home.x + Math.cos(a) * 60, home.z + Math.sin(a) * 60), { g, f } = game(home, [p], { wind: () => [2.5, 1.5] });
    const was = f.birds.map((d) => ({ ...d })); n += f.birds.length;
    for (let t = 0; t < long; t += D) {
      const t0 = performance.now(); g.step(D); took.push(performance.now() - t0);
      f.birds.forEach((d, k) => {
        const w = was[k], v = Math.hypot(d.x - w.x, d.y - w.y, d.z - w.z) / D;
        if (t > 0) {
          if (v > 19) { jump++; if (jump < 6) console.log(`  a jump: ${ACTS[w.act]} → ${ACTS[d.act]}, ${(v * D).toFixed(2)} m, up ${(d.y - w.y).toFixed(2)}, ${d.ring ? 'ring' : 'leg'} ${isl.height(d.x, d.z).toFixed(0)} ${d.y.toFixed(0)}`); }
          const a = Math.abs(Math.atan2(Math.sin(d.yaw - w.yaw), Math.cos(d.yaw - w.yaw))) / D;
          if (a > 1.2) { jump++; if (jump < 6) console.log(`  a sudden turn: ${ACTS[w.act]} → ${ACTS[d.act]}, ${(a * D).toFixed(2)} rad`); }
        }
        if (d.act !== w.act) did[ACTS[d.act]] = (did[ACTS[d.act]] ?? 0) + 1;
        spent[d.act] += D; bankMost = Math.max(bankMost, Math.abs(d.bank));
        if (d.act === ACT.strike && w.act !== ACT.strike) strikes.push(Math.hypot(d.foot.x - p.x, d.foot.z - p.z));
        if (d.act === ACT.eat && w.act !== ACT.eat) meals++;
        if (!stands(d.act)) {
          flown += D; if (d.ring) high.push(d.y); fast.push(v);
          const s = isl.sample(d.x, d.z), top = Math.max(s.h, s.water.depth > 0 ? s.h + s.water.depth : 0, 0);
          if (d.y < top + 0.1) { under += D; if (under < 5 * D) console.log(`  in the ground: ${ACTS[d.act]} ${(d.y - top).toFixed(2)} m, ${d.since.toFixed(2)} s in, going to ${Object.keys(d.goal ?? {})}, ${d.ring ? "circling" : d.leg ? `${d.leg.s.toFixed(0)} of ${d.leg.L.toFixed(0)} m, heights ${d.leg.ys.map((y) => y.toFixed(0))}, from ${JSON.stringify(d.leg.from)}` : ""}`); }
          const i = Math.floor(d.x / TREE_CELL), j = Math.floor(d.z / TREE_CELL), tr = d.y - top < 33 ? treeAt(isl, i, j) : null;
          if (tr && tr.kind !== 3) { const H = [24.3, 15.3, 14.1][tr.kind] * tr.scale, over = tr.y + H - d.y, off = Math.hypot(tr.x - d.x, tr.z - d.z); if (over > 0.8 && off < [5.2, 4, 6.8][tr.kind] * tr.scale * Math.min(1, over / (0.8 * H)) * 0.8 && !(d.foot && Math.hypot(d.foot.x - tr.x, d.foot.z - tr.z) < 1.5)) hits += D; }
        } else seen.push(Math.hypot(d.x - p.x, d.z - p.z));
        Object.assign(w, { x: d.x, y: d.y, z: d.z, yaw: d.yaw, act: d.act });
      });
    }
  }
  const all = spent.reduce((a, b) => a + b);
  console.log(`days: ${n} birds, ${long / 60} min each: ${ACTS.map((k, i) => `${k} ${((100 * spent[i]) / all).toFixed(0)}%`).join(', ')}`);
  console.log(`      times each did it, to 10 min: ${Object.entries(did).map(([k, v]) => `${k} ${(v / n).toFixed(1)}`).join(', ')}; ${(meals / n).toFixed(1)} meals`);
  console.log(`      circling at ${mid(high, 0.1).toFixed(0)}..${mid(high, 0.9).toFixed(0)} m; flying ${mid(fast, 0.1).toFixed(1)}..${mid(fast, 0.9).toFixed(1)} m/s; leaning ${((bankMost * 180) / Math.PI).toFixed(0)}° at most; struck ${mid(strikes).toFixed(0)} m from the player (nearest ${Math.min(...strikes).toFixed(0)}); sat ${mid(seen).toFixed(0)} m off`);
  console.log(`      ${jump} jumps; ${under.toFixed(2)} s in the ground and ${hits.toFixed(1)} s in trees, of ${flown.toFixed(0)} s flying; a step takes ${mid(took).toFixed(4)} ms, at worst ${mid(took, 0.9999).toFixed(1)}`);
  assert(jump === 0 && under < 0.5 && hits < flown * 0.004);
  assert(did.strike / n > 1 && meals / n > 0.5 && did.land / n > 3 && did.call / n > 1 && did.preen / n > 2);
});

part('near', () => {
  // coming up to one that sits, straight at it
  const come = (name, v, mode, which) => {
    const at = [], under = []; let stayed = 0, n = 0;
    for (const home of homes) for (const q of (which === 'beach' ? home.beach : home.perches.filter((p) => (which === 'low' ? p.id : !p.low))).slice(0, 1)) {
      const p = person(q.x + 60, q.z, mode), { g, f } = game(home, [p]), d = f.birds[0];
      f.birds.length = 1; g.sit(d, q, 500);
      let gone = null, least = 1e9;
      for (let t = 0; t < 60 / v + 6; t += D) {
        const m = Math.hypot(q.x - p.x, q.z - p.z);
        if (m > 0.6) { p.x += ((q.x - p.x) / m) * v * D; p.z += ((q.z - p.z) / m) * v * D; p.y = Math.max(isl.height(p.x, p.z), 0) + 1.7; }
        g.step(D); d.rest = 500;
        if (!stands(d.act)) { gone = m; break; }
        least = Math.min(least, m);
      }
      n++; if (gone === null) stayed++; else at.push(gone); under.push(least);
    }
    console.log(`near: ${name.padEnd(36)} ${stayed} of ${n} stayed; the others went at ${at.length ? mid(at).toFixed(0) : '-'} m`);
    return { stayed: stayed / n, at: mid(at) };
  };
  const top = come('walking under a tall fir', 3.6, 'walk', 'high'); come('an ATV under a tall fir', 11, 'atv', 'high');
  const low = come('walking up to a dead tree', 3.6, 'walk', 'low'); come('running up to a dead tree', 6, 'walk', 'low');
  const sand = come('walking up to one on the beach', 3.6, 'walk', 'beach'); const slow = come('creeping up to one on the beach', 1.4, 'walk', 'beach');
  // its tree is felled under it, and one crashes down nearby
  const cut = homes.flatMap((h) => h.perches.filter((p) => p.id).map((p) => [h, p])); let went = 0, frightened = 0;
  for (const [home, p] of cut) {
    let up = true;
    const { g, f } = game(home, [person(home.x + 200, home.z)], { standing: (id) => up || id !== p.id }), [d, e] = f.birds;
    g.sit(d, p, 500); g.sit(e, home.perches.find((q) => q !== p && !q.id), 500); g.step(D); up = false; g.startle(e.x, e.z, 5);
    for (let t = 0; t < 3; t += D) g.step(D);
    if (!stands(d.act)) went++; if (!stands(e.act)) frightened++;
  }
  console.log(`near: ${went} of ${cut.length} left a tree as it was felled, ${frightened} another as one fell close by`);
  assert(went > cut.length * 0.8 && frightened > cut.length * 0.8);
  assert(top.stayed > 0.9 && sand.at > 6 && sand.at < 30 && sand.at >= low.at - 3); void slow;
});

part('night', () => {
  let dark = false, low = 0, n = 0, up = 0;
  for (const home of homes.slice(0, 14)) {
    const { g, f } = game(home, [person(home.x, home.z)], { dark: () => dark }); dark = false;
    for (let t = 0; t < 100; t += D) g.step(D);
    dark = true;
    for (let t = 0; t < 150; t += D) g.step(D);
    for (const d of f.birds) { n++; if (!stands(d.act)) up++; else if (d.perch.low) low++; }
  }
  console.log(`night: 2½ min after dark, of ${n}: ${up} still in the air, ${low} sitting low, the rest high in firs`);
  assert(up <= n * 0.08 && low <= n * 0.12);
});

part('friends', () => {
  const home = homes[2], p = person(home.x + 40, home.z), { g, f } = game(home, [p]), friend = plain();
  let bytes = 0, off = 0, wrong = 0, t = 0, secs = 240;
  for (let i = 0; i < 30 * secs; i++) {
    t += D; g.step(D);
    if (i % 2) continue;
    const m = JSON.parse(JSON.stringify({ d: g.tell() })).d;
    bytes += JSON.stringify(m ?? '').length;
    if (rand() > 0.05) friend.hear(t, m);                    // (some are lost on the way)
    if (i > 60) for (const s of friend.where(true, t)) { const d = g.where(false).find((q) => q.id === s.id); if (!d) continue; off = Math.max(off, Math.hypot(d.x - s.x, d.y - s.y, d.z - s.z)); if (d.act !== s.act) wrong++; }
  }
  console.log(`friends: ${(bytes / secs / 1000).toFixed(2)} KB/s for ${g.where(false).length} eagles; never more than ${off.toFixed(2)} m out`);
  assert.equal(friend.where(true, t).length, g.where(false).length); assert(off < 4);
  friend.hear(t + 1, ['x']); friend.hear(t + 2, [0, 5, null, ['a', 9, 1]]);                  // nonsense does no harm
  g.flocks.clear(); for (let i = 0; i < 16; i++) friend.hear((t += 1 / 15) + 2, g.tell());
  assert.equal(friend.where(true, t + 2).length, 0);
});
