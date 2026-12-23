// Checks fishing without the game: the cast, the bite and the fight, played over and over by pretend players of different
// skill; how big the fish run; and that the default island's lakes have fish in them and rises on them.
//   node tools/checkFishing.mjs
import assert from 'node:assert/strict';
import { Angler, FURTHEST, NEAREST } from '../src/game/angler.js';
import { FISH, KINDS, feeding, lengthOf, pick, risesNear, sizeWords } from '../src/game/fish.js';
import { ITEMS } from '../src/game/items.js';
import { createIsland } from '../src/world/island.js';

const dice = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const mid = (a) => a.sort((x, y) => x - y)[a.length >> 1];
const DT = 1 / 40;

// ------------------------------------------------------------ made-up water: a lake at 10 m, its shore at z = 0, deeper toward -z
const lake = (lakeHere = true) => (x, z) => { const ground = 10 + z * 0.22, depth = Math.max(10 - ground, 0); return { ground, depth, level: depth > 0 ? 10 : -Infinity, fx: 0, fz: 0, lake: lakeHere }; };
const hand = { tip: { x: 0.3, y: 12.4, z: -1.2 }, feet: { x: 0, y: 10.2, z: 1 }, yaw: 0 };
function angler(seed, more = {}) { const a = new Angler({ water: lake(), rnd: dice(seed), ...more }); a.log = []; a.on = (what, x) => a.log.push([what, x]); a.take(); return a; }
function run(a, s, each = () => 0) { for (let t = 0; t < s; t += DT) { const lean = each(a, t) ?? 0; if (each.done) break; a.update(DT, hand, lean); } return a; }
function cast(a, s = 1.1) { a.press(); run(a, s); a.lift(); for (let t = 0; t < 4 && a.state === 'cast'; t += DT) a.update(DT, hand); return a; }

// the cast: further the longer it's held, and on the water
{
  const far = [0.05, 0.4, 0.8, 1.2].map((s) => { const a = cast(angler(1), s); assert.equal(a.state, 'wait'); return Math.hypot(a.float.x - hand.tip.x, a.float.z - hand.tip.z); });
  far.forEach((d, i) => assert(!i || d > far[i - 1] + 3, `${far}`));
  assert(Math.abs(far[0] - NEAREST) < 2 && Math.abs(far[3] - FURTHEST) < 1.5, `${far}`);
  const a = angler(2); a.press(); run(a, 1); a.lift();
  for (let t = 0; t < 6 && a.state !== 'ready'; t += DT) a.update(DT, { ...hand, yaw: Math.PI });       // the wrong way: onto the land, and back in by itself
  assert.equal(a.state, 'ready'); assert(a.log.some(([w]) => w === 'aground'));
  console.log(`casts: ${far.map((d) => d.toFixed(0)).join(', ')} m`);
}
// held, it's reeled in; where nothing lives nothing bites, and it says so once
{
  const a = cast(angler(3)); a.press(); run(a, 12); assert.equal(a.state, 'ready');
  const b = cast(angler(4, { water: lake(false) })); run(b, 120); assert.equal(b.state, 'wait'); assert.equal(b.log.filter(([w]) => w === 'quiet').length, 1);
}
// the bite: soon enough, always a nibble before it, missed if left, and spoiled if struck too soon
{
  const waits = [];
  for (let s = 0; s < 300; s++) {
    const a = cast(angler(100 + s)); let t = 0;
    for (; t < 90 && !a.log.some(([w]) => w === 'take'); t += DT) a.update(DT, hand);
    waits.push(t); assert(a.log.findIndex(([w]) => w === 'nip') < a.log.findIndex(([w]) => w === 'take') && a.log.some(([w]) => w === 'nip'));
    if (s < 40) { run(a, 2.2); assert(a.log.some(([w]) => w === 'missed') && a.state === 'wait'); }
  }
  const lo = Math.min(...waits), hi = Math.max(...waits);
  console.log(`bites: ${lo.toFixed(0)} to ${hi.toFixed(0)} s after the cast, ${mid(waits).toFixed(0)} usually`);
  assert(lo > 3 && hi < 45);
  const a = cast(angler(7)); for (let t = 0; t < 90 && a.bite?.phase !== 'nip'; t += DT) a.update(DT, hand);
  a.press(); a.lift(); assert(a.log.some(([w]) => w === 'early') && a.state === 'wait' && !a.fish);
}

// ------------------------------------------------------------ the fight, by how it's played
const PLAYERS = {
  'only holds the button': (a) => { hold(a, true); return 0; },
  'never reels': (a) => { hold(a, false); return 0; },
  'eases off, half a second late': (a, m) => { hold(a, late(a, m, 0.5) === 'rest'); return 0; },
  'and leans against it': (a, m) => { hold(a, late(a, m, 0.35) === 'rest'); return a.fish ? -a.fish.side : 0; },
  'leans the wrong way': (a, m) => { hold(a, late(a, m, 0.5) === 'rest'); return a.fish ? a.fish.side : 0; },
  'watches only the rod': (a) => { hold(a, a.held === null ? a.strain < 0.35 : a.strain < 0.8); return 0; },
};
const hold = (a, on) => { if (on && a.held === null) a.press(); else if (!on && a.held !== null) a.lift(); };
const late = (a, m, s) => { m.seen ??= []; m.seen.push(a.fish?.mode); return m.seen.at(-1 - Math.round(s / DT)) ?? 'run'; };
function fight(play, seed, kind, kg) {
  const a = cast(angler(seed)), m = {};
  a.bite = { kind, kg, phase: 'take', left: 1 }; a.press();
  let t = 0;
  for (; t < 240 && a.state === 'fight'; t += DT) { const lean = play(a, m); a.update(DT, hand, lean); const q = a.fish; if (q) assert([q.x, q.y, q.z, a.strain].every(Number.isFinite) && a.water(q.x, q.z).depth > 0); }
  return { won: a.state === 'show', t, why: a.log.findLast(([w]) => w === 'lost')?.[1].why ?? (a.state === 'show' ? '' : 'never ends') };
}
const SIZES = [['small', 'cutthroat', 0.25], ['usual', 'cutthroat', 0.55], ['good', 'dolly', 1.6], ['huge', 'dolly', 4]], got = {};
console.log('\nlanded, and the usual s it takes:');
for (const [who, play] of Object.entries(PLAYERS)) {
  got[who] = SIZES.map(([, kind, kg]) => { const all = Array.from({ length: 150 }, (_, s) => fight(play, 1000 + s, kind, kg)), won = all.filter((r) => r.won); return { p: won.length / all.length, t: won.length ? mid(won.map((r) => r.t)) : NaN, why: all.filter((r) => !r.won).reduce((m, r) => ({ ...m, [r.why]: (m[r.why] ?? 0) + 1 }), {}) }; });
  console.log(who.padEnd(32), got[who].map((r, i) => `${SIZES[i][0]} ${(r.p * 100).toFixed(0).padStart(3)}% ${Number.isNaN(r.t) ? ' –' : r.t.toFixed(0).padStart(2)}s`).join('   '), JSON.stringify(got[who].at(-1).why));
}
const [holds, never, eases, leans, wrong, rod] = Object.values(got);
assert(holds[0].p > 0.9, 'anyone can land a little one');
assert(holds[2].p < 0.35 && holds[3].p < 0.1, 'a big one won’t be dragged in');
assert(never.every((r) => r.p < 0.1), 'it won’t come in by itself');
assert(eases.every((r) => r.p > 0.9) && leans.every((r) => r.p > 0.95), 'easing off lands them');
assert(leans[3].t < eases[3].t * 0.92 && wrong[3].t > leans[3].t * 1.1, 'leaning against it is worth it');
assert(rod.every((r) => r.p > 0.85), 'the rod alone tells you enough');
assert(leans[0].t < 16 && leans[3].t > 20 && eases[3].t < 90, 'seconds for a small one, about a minute for the biggest');

// ------------------------------------------------------------ the fish
const r = dice(5), shallow = { depth: 2, lake: true }, deep = { depth: 12, lake: true };
for (const [name, w] of [['2 m of water', shallow], ['12 m', deep]]) {
  const all = Array.from({ length: 4000 }, () => pick(w, r)), n = Object.fromEntries(KINDS.map((k) => [k, all.filter((f) => f.kind === k)]));
  console.log(`\n${name}:`, KINDS.map((k) => { const kg = n[k].map((f) => f.kg).sort((a, b) => a - b); return `${((100 * kg.length) / all.length).toFixed(0)}% ${FISH[k].name}, usually ${sizeWords(k, kg[kg.length >> 1])}, one in a hundred over ${sizeWords(k, kg[Math.floor(kg.length * 0.99)])}`; }).join('; '));
  if (w === shallow) assert(n.cutthroat.length > n.dolly.length * 2); else assert(n.dolly.length > n.cutthroat.length * 1.3);
}
assert(Math.abs(lengthOf('cutthroat', 1) - 46.4) < 0.5, `${lengthOf('cutthroat', 1)}`);        // 1 kg at K = 1 is 46 cm
assert(!pick({ depth: 3, lake: false }, r) && !pick({ depth: 0.2, lake: true }, r));
for (const k of KINDS) assert(ITEMS[k] && ITEMS[k].fish, `${k} can’t be kept`);
const feed = (hour, more) => feeding({ hour, ...more });
assert(feed(18.3) > feed(15) && feed(5.7) > feed(9) && feed(12, { cloud: 0 }) < feed(12, { cloud: 1 }) && feed(14, { rain: 0.3 }) > feed(14) && feed(14, { wind: 3.5 }) < feed(14));

// ------------------------------------------------------------ the default island: every lake has fish, and rises that everyone sees alike
const isl = createIsland(1701); isl.useWater(isl.planWater());
let shores = 0, fishy = 0, noon = 0, dusk = 0;
for (let k = 0; k < 60000; k++) {
  const x = (isl.hash(k, 1, 77) - 0.5) * 7000, z = (isl.hash(k, 2, 77) - 0.5) * 7000, w = isl.sample(x, z).water;
  if (Number.isNaN(w.lake) || w.depth > -0.1 || w.depth < -1.2) continue;                  // dry, at the edge of a lake
  shores++;
  let any = false;
  for (let a = 0; a < 6.28 && !any; a += 0.35) for (const d of [8, 14, 20]) { const q = isl.sample(x + Math.cos(a) * d, z + Math.sin(a) * d).water; if (pick({ depth: q.depth, lake: !Number.isNaN(q.lake) }, () => 0.5)) { any = true; break; } }
  if (any) fishy++;
  if (shores <= 150) { noon += risesNear(isl, 12, 12, x, z, 45).length; dusk += risesNear(isl, 18.3, 18.3, x, z, 45).length; }
}
console.log(`\n${shores} spots on lake shores, ${((100 * fishy) / shores).toFixed(0)}% with fish within a cast; rises in sight: ${(noon / 150).toFixed(1)} at noon, ${(dusk / 150).toFixed(1)} at dusk`);
assert(shores > 100 && fishy > shores * 0.9 && dusk > noon * 1.8 && dusk / 150 > 0.8);
assert.deepEqual(risesNear(isl, 18.3, 18.3, 235, 951, 200), risesNear(isl, 18.3, 18.3, 235, 951, 200));
console.log('PASS');
