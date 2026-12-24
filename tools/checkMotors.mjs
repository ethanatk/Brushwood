// Checks the engines without a browser or ears: that each loop fires as fast as it's said to, that the three of them join up
// into one engine from ticking over to flat out, that the revs follow a real drive over the default island, and that
// a friend's throttle can be told from how their speed changes.
//   node tools/checkMotors.mjs
import assert from 'node:assert/strict';
import { render, FIRES, RATE } from '../src/sound/synth.js';
import { Motors, wants, between, effort } from '../src/sound/motors.js';
import { Drive } from '../src/game/drive.js';
import { Float } from '../src/game/boat.js';
import { createIsland, HALF } from '../src/world/island.js';

// each loop comes round again at the rate its strokes should: the best match of the sound with itself, a stroke or two later
for (const [kind, F] of Object.entries(FIRES)) F.forEach((hz, k) => {
  const x = render(`${kind}${k}`)[0].channels[0], n = Math.min(RATE, x.length >> 1), like = (lag) => { let s = 0; for (let i = 0; i < n; i += 3) s += x[i] * x[i + lag]; return s; };
  let best = 0, at = 0;
  for (let lag = Math.round((RATE / hz) * 0.8); lag < (RATE / hz) * 1.25; lag++) { const s = like(lag); if (s > best) { best = s; at = lag; } }
  assert(Math.abs(RATE / at / hz - 1) < 0.02, `${kind}${k} fires at ${(RATE / at).toFixed(1)} Hz, not ${hz}`);
  assert(best > 0.35 * like(0), `${kind}${k}: no two strokes alike`);
});
// between them: always as loud, never far from its own speed, and all firing together
for (const kind of ['atv', 'boat']) for (let hz = FIRES[kind][0]; hz < FIRES[kind][2] * 1.25; hz *= 1.01) {
  const b = between(kind, hz);
  assert(Math.abs(Math.hypot(...b.map((q) => q[0])) - 1) < 1e-6);
  b.forEach(([g, rate], k) => { assert(Math.abs(rate * FIRES[kind][k] - hz) < 1e-9); assert(g < 0.3 || (rate > 0.55 && rate < 1.9), `${kind}${k} played at ${rate}`); });
  assert(between(kind, hz * 1.01).every(([g], k) => Math.abs(g - b[k][0]) < 0.08));
}
for (const kind of ['atv', 'boat']) for (let v = 0; v < 20; v++) assert(wants(kind, v, 1) > wants(kind, v, 0.5) && wants(kind, v, 0.5) > wants(kind, v, 0) - 1e-9 && wants(kind, v + 1, 1) >= wants(kind, v, 1));

// a pretend game round the real thing: what would be heard, from the seat or from beside the way
const isl = createIsland(1701);
isl.useWater(isl.planWater());
const DT = 1 / 60;
function listen(kind, a, now, idle = () => false) {
  const said = [], loops = {}, game = { time: 0, last: {} };
  const engine = { loop: (name) => (loops[name] = { gain: 0, set(g, how) { assert([g, ...Object.values(how ?? {})].every(Number.isFinite), `${name}: broken`); this.gain = g; Object.assign(this, how); }, end() { this.gain = 0; } }) };
  const doings = { get time() { return game.time; }, at: (what, name, x, y, z, how) => { assert([x, y, z, how.gain ?? 1].every(Number.isFinite)); said.push([+game.time.toFixed(2), what, name]); return true; }, rested(w, s, t) { if (t - (game.last[w] ?? -9) < s) return false; game.last[w] = t; return true; } };
  const scape = { x: 0, y: 0, z: 0, toEar: (dx, dz, d) => ({ pan: 0, cut: 19000 / (1 + d / 75) }) };
  const m = new Motors({ doings, engine, scape, island: isl, ground: (x, z) => isl.height(x, z), weather: { now: { wet: 0, snowCover: 0, snowLine: 470 } }, vehicles: { all: new Map([[a.id, a]]), idle }, rides: { atv: {}, boat: {} }, views: {} });
  m.now = now;
  return { m, said, loops, scape, step() { game.time += DT; m.update(DT); return m.all.get(a.id); } };
}

// somewhere flat and dry with room to run
let start = null;
for (let k = 0; k < 20000 && !start; k++) {
  const x = (isl.hash(k, 1, 9) - 0.5) * HALF, z = (isl.hash(k, 2, 9) - 0.5) * HALF, h = isl.height(x, z);
  if (h < 5) continue;
  let ok = true;
  for (let d = 0; d < 240 && ok; d += 8) { const s = isl.sample(x, z - d); ok = Math.abs(s.h - isl.height(x, z - d - 8)) < 1 && s.water.depth <= 0 && s.h > 3; }
  if (ok) start = { x, z };
}
assert(start, 'no flat ground');
{
  const a = { id: 'a1', kind: 'atv', by: null, ...start }, d = new Drive(isl, { ...start, yaw: 0 }), me = listen('atv', a, () => ({ d, mine: true, gas: Math.abs(d.gas) }));
  const go = (s, input) => { let q; for (let t = 0; t < s; t += DT) { d.step(DT, input); Object.assign(a, { x: d.x, z: d.z }); Object.assign(me.scape, { x: d.x, y: d.y + 1.6, z: d.z }); q = me.step(); } return q; };
  const loud = () => Math.hypot(...['atv0', 'atv1', 'atv2'].map((n) => me.loops[n]?.gain ?? 0));
  go(1, {}); assert.equal(loud(), 0, 'it runs with nobody on it');
  a.by = 'host'; go(2, {}); const idle = [me.m.all.get('a1').hz, loud()];
  go(0.5, { go: 1 }); const off = [me.m.all.get('a1').hz, loud(), d.speed];
  go(7, { go: 1 }); const fast = [me.m.all.get('a1').hz, loud(), d.speed];
  go(1, {}); const lift = [me.m.all.get('a1').hz, loud(), d.speed];
  go(1, { skid: true }); const skid = me.loops.skid?.gain ?? 0;
  go(4, { skid: true }); a.by = null; go(1.5, {}); const dead = loud();
  const say = ([hz, g, v]) => `${hz.toFixed(0)} Hz at ${g.toFixed(2)}${v === undefined ? '' : ` (${v.toFixed(0)} m/s)`}`;
  console.log(`ATV: ticking over ${say(idle)}, pulling away ${say(off)}, flat out ${say(fast)}, off the gas ${say(lift)}, skidding ${skid.toFixed(2)}, off ${dead.toFixed(3)}`);
  assert(Math.abs(idle[0] - FIRES.atv[0]) < 1 && off[0] > 1.8 * idle[0] && fast[0] > 1.4 * off[0] && lift[0] < 0.75 * fast[0]);
  assert(idle[1] < 0.5 * fast[1] && lift[1] < 0.8 * fast[1] && skid > 0.1 && dead < 0.01);
  assert.deepEqual(me.said.filter((q) => q[1] === 'starter').length, 1);
  assert(!me.said.some((q) => q[1] === 'bump'), 'braking sounds like a crash');
}
// a friend's, seen as the network has it: smoothed. How often is the throttle guessed right?
{
  const d = new Drive(isl, { ...start, yaw: 0 }), a = { id: 'a1', kind: 'atv', by: 'p2', ...start }, seen = { ...d, speed: 0, on: d.on }, him = listen('atv', a, () => ({ d: seen, mine: false, gas: null }));
  Object.assign(him.scape, { x: start.x + 12, y: d.y + 1.7, z: start.z - 60 });
  let right = 0, all = 0, t = 0, near = [0, 0], first = 0;
  for (const [s, gas] of [[2, 0], [5, 1], [2, 0], [3, 1], [3, 0], [2, 1], [4, 0]]) for (let k = 0; k < s; k += DT) {
    d.step(DT, { go: gas }); t += DT;
    Object.assign(seen, { x: d.x, y: d.y, z: d.z, yaw: d.yaw, on: d.on, pitch: d.pitch }); seen.speed += (d.speed - seen.speed) * (1 - Math.exp(-DT * 10));
    Object.assign(a, { x: d.x, z: d.z });
    const q = him.step(), g = him.loops.atv2?.gain ?? 0;
    if (t < 1) first = Math.max(first, him.loops.atv0?.gain ?? 0);
    if (g > near[0]) near = [g, Math.hypot(d.x - him.scape.x, d.z - him.scape.z)];
    if (k > 0.6) { all++; if ((q.gas > 0.5) === (gas === 1)) right++; }
  }
  console.log(`a friend's ATV: the throttle guessed right ${((100 * right) / all).toFixed(0)}% of the time; ${first.toFixed(3)} from 60 m, at most ${near[0].toFixed(2)}, ${near[1].toFixed(0)} m off`);
  assert(right / all > 0.85 && !him.said.some((q) => q[1] === 'starter'), 'one already running was heard to start');
}
// the boat, out at sea
{
  let at = null;
  for (let k = 0; k < 9000 && !at; k++) { const x = (isl.hash(k, 5, 9) - 0.5) * 2 * HALF, z = (isl.hash(k, 6, 9) - 0.5) * 2 * HALF; let deep = true; for (let q = 0; q < 200 && deep; q += 20) deep = isl.height(x, z - q) < -3; if (deep) at = { x, z }; }
  let fishing = false;
  const f = new Float(isl, { ...at, yaw: 0 }), a = { id: 'a2', kind: 'boat', by: 'host', ...at }, me = listen('boat', a, () => ({ d: { x: f.x, y: f.y, z: f.z, yaw: f.yaw, speed: f.speed, throttle: f.throttle, least: f.on.least, aground: f.aground }, mine: true, gas: Math.abs(f.throttle) }), () => fishing);
  const go = (s, g) => { let q; for (let t = 0; t < s; t += DT) { f.step(DT, { go: g }); Object.assign(a, { x: f.x, z: f.z }); Object.assign(me.scape, { x: f.x, y: f.y + 1.2, z: f.z }); q = me.step(); } return [q.hz, Math.hypot(...['boat0', 'boat1', 'boat2'].map((n) => me.loops[n]?.gain ?? 0)), me.loops.wash?.gain ?? 0]; };
  const idle = go(2, 0), fast = go(9, 1), back = go(5, -1);
  console.log(`boat: ticking over ${idle[0].toFixed(0)} Hz at ${idle[1].toFixed(2)}, flat out ${fast[0].toFixed(0)} Hz at ${fast[1].toFixed(2)} with the water at ${fast[2].toFixed(2)}, astern ${back[0].toFixed(0)} Hz`);
  assert(Math.abs(idle[0] - 14) < 1 && fast[0] > 80 && fast[2] > 0.3 && fast[1] > 2 * idle[1] && !me.said.some((q) => q[1] === 'bump'));
  // its driver takes out a rod: the motor stops, and is started again after
  const pulls = () => me.said.filter((q) => q[2] === 'cord').length, was = pulls();
  fishing = true; const quiet = go(6, 0); assert(quiet[1] < 0.01 && pulls() === was, `fishing beside a running motor: ${quiet[1]}`);
  fishing = false; assert(Math.abs(go(3, 0)[1] - idle[1]) < 0.05 && pulls() === was + 1, 'the motor never started again');
}
assert(effort(0, 0, 0) < 0.2 && effort(10, -2.5, 0) === 0 && effort(3, 5, 0) > 0.9);
console.log('engines are in order');
