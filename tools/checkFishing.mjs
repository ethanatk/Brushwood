// Checks fishing without the game: the cast, the bite and the fight, played over and over by pretend players of different
// skill; how big the fish run; and that the default island's lakes and rivers have fish in them, and can be fished.
// Then the sea: off the rocks, off the beaches and from a boat; and the logbook.
//   node tools/checkFishing.mjs
import assert from 'node:assert/strict';
import { Angler, DEEPEST, FURTHEST, NEAREST } from '../src/game/angler.js';
import { FISH, KINDS, feeding, holding, lengthOf, pick, risesNear, sizeWords, stocked } from '../src/game/fish.js';
import { ITEMS } from '../src/game/items.js';
import { Logbook, clock, whereabouts } from '../src/game/logbook.js';
import { createIsland } from '../src/world/island.js';
import { SEG } from '../src/world/rivers.js';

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
const late = (a, m, s) => { m.seen ??= []; m.seen.push(a.fish?.mode); return m.seen.at(-1 - Math.round(s / (m.step ?? DT))) ?? 'run'; };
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
  assert.equal(n.steelhead.length, 0, 'none in the lakes');
  console.log(`\n${name}:`, KINDS.filter((k) => n[k].length).map((k) => { const kg = n[k].map((f) => f.kg).sort((a, b) => a - b); return `${((100 * kg.length) / all.length).toFixed(0)}% ${FISH[k].name}, usually ${sizeWords(k, kg[kg.length >> 1])}, one in a hundred over ${sizeWords(k, kg[Math.floor(kg.length * 0.99)])}`; }).join('; '));
  if (w === shallow) assert(n.cutthroat.length > n.dolly.length * 2); else assert(n.dolly.length > n.cutthroat.length * 1.3);
}
assert(Math.abs(lengthOf('cutthroat', 1) - 46.4) < 0.5, `${lengthOf('cutthroat', 1)}`);        // 1 kg at K = 1 is 46 cm
assert(!pick({ depth: 3, lake: false }, r)               // (the sea)
  && !pick({ depth: 0.2, lake: true }, r));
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
  for (let a = 0; a < 6.28 && !any; a += 0.35) for (const d of [8, 14, 20]) { const q = holding(isl.sample(x + Math.cos(a) * d, z + Math.sin(a) * d)); if (pick(q, () => 0.5)) { any = true; break; } }
  if (any) fishy++;
  if (shores <= 150) { noon += risesNear(isl, 12, 12, x, z, 45).length; dusk += risesNear(isl, 18.3, 18.3, x, z, 45).length; }
}
console.log(`\n${shores} spots on lake shores, ${((100 * fishy) / shores).toFixed(0)}% with fish within a cast; rises in sight: ${(noon / 150).toFixed(1)} at noon, ${(dusk / 150).toFixed(1)} at dusk`);
assert(shores > 100 && fishy > shores * 0.9 && dusk > noon * 1.8 && dusk / 150 > 0.8);
assert.deepEqual(risesNear(isl, 18.3, 18.3, 235, 951, 200), risesNear(isl, 18.3, 18.3, 235, 951, 200));

// ------------------------------------------------------------ and its rivers, from their real banks
const S = isl.waterPlan.segs, chance = dice(3), STEP = 1 / 30;
const river = (x, z) => { const s = isl.sample(x, z), w = s.water, { depth, ...more } = holding(s), wet = w.depth > 0; return { ...more, ground: s.h, depth: Math.max(depth, 0), level: wet ? s.h + depth : depth > 0 ? 0 : -Infinity, fx: wet ? w.fx || 0 : 0, fz: wet ? w.fz || 0 : 0 }; };
/** Somewhere to stand beside a river lo..hi m wide: { x, z, y, px, pz (toward the other bank), ux, uz (downstream), hw }. */
function bank(lo, hi) {
  for (;;) {
    const o = SEG * Math.floor((chance() * S.length) / SEG), hw = S[o + 3], L = Math.hypot(S[o + 4] - S[o], S[o + 5] - S[o + 1]);
    if (2 * hw < lo || 2 * hw >= hi || S[o + 2] < 1.5 || !(L > 0)) continue;
    const s = chance() < 0.5 ? 1 : -1, px = (-(S[o + 5] - S[o + 1]) / L) * s, pz = ((S[o + 4] - S[o]) / L) * s;
    for (let u = hw * 0.6; u < hw + 9; u += 0.4) {
      const x = S[o] + px * u, z = S[o + 1] + pz * u, q = isl.sample(x, z), h = q.h;
      if (!(q.water.depth <= 0.05) || h > S[o + 2] + 2) continue;
      if (Math.abs(isl.height(x + 1, z) - h) < 0.8 && Math.abs(isl.height(x, z + 1) - h) < 0.8) return { x, z, y: h, px: -px, pz: -pz, ux: (S[o + 4] - S[o]) / L, uz: (S[o + 5] - S[o + 1]) / L, hw };
    }
  }
}
const stand = (b, dx, dz) => { const yaw = Math.atan2(-dx, -dz); return { yaw, feet: { x: b.x, y: b.y, z: b.z }, tip: { x: b.x - Math.sin(yaw) * 1.6, y: b.y + 2.6, z: b.z - Math.cos(yaw) * 1.6 } }; };
/** Cast that way, that far, and leave it till something takes it or the drift is over. */
function drift(b, dx, dz, far, seed) {
  const a = new Angler({ water: river, rnd: dice(seed) }), H = stand(b, dx, dz), log = new Set();
  a.on = (w) => log.add(w); a.take(); a.press();
  for (let t = 0; t < Math.min(Math.max((far - NEAREST) / (FURTHEST - NEAREST), 0.03), 1) * 1.1; t += STEP) a.update(STEP, H);
  a.lift();
  let t = 0;
  for (; t < 150 && (a.state === 'cast' || a.state === 'wait') && !log.has('end') && !log.has('take'); t += STEP) { a.update(STEP, H); assert([a.float.x, a.float.y, a.float.z, a.line].every(Number.isFinite), 'the float is lost'); }
  return { a, t, log };
}
/** The best cast to be made from there, by the look of the water: { dx, dz, far, good }. */
function aim(b) {
  let best = { good: -1 };
  for (let up = -0.4; up <= 1.4; up += 0.3) for (const far of [3, 5, 8, 12, 17, 23]) {
    const dx = b.px - b.ux * up, dz = b.pz - b.uz * up, l = Math.hypot(dx, dz);
    let x = b.x + (dx / l) * (far + 1.6), z = b.z + (dz / l) * (far + 1.6), good = 0;
    if (!(river(x, z).depth > 0.15)) continue;
    for (let k = 0; k < 20; k++) { const w = river(x, z); if (w.lake || !(w.depth > 0.1) || Math.hypot(x - b.x, z - b.z) > 31) break; good += stocked(w) / 20; x += w.fx * 0.9; z += w.fz * 0.9; }       // 20 s of it
    if (good > best.good) best = { dx, dz, far, good };
  }
  return best;
}
console.log('\nrivers, fished from the bank: any cast across, and a good cast from a good place');
const seenIn = {};
for (const [name, lo, hi] of [['streams', 3, 7], ['small rivers', 7, 17], ['rivers', 17, 30], ['the main river', 30, 60]]) {
  const kinds = Object.fromEntries(KINDS.map((k) => [k, 0])), waits = [], any = { n: 0, bit: 0, wet: 0 }, good = { n: 0, bit: 0, places: 0, of: 0 };
  for (let i = 0; i < 50; i++) {
    const b = bank(lo, hi), best = aim(b), up = 0.7 * chance() - 0.1;
    const r1 = drift(b, b.px - b.ux * up, b.pz - b.uz * up, Math.min(b.hw * 1.1, 22), i);
    any.n++; any.wet += r1.log.has('splash') ? 1 : 0; any.bit += r1.log.has('take') ? 1 : 0;
    good.of++;
    if (best.good < 0.35) continue;
    good.places++;
    for (let c = 0; c < 3; c++) { const g = drift(b, best.dx, best.dz, best.far, 100 * i + c); good.n++; if (g.log.has('take')) { good.bit++; waits.push(g.t); kinds[g.a.bite.kind]++; } }
  }
  seenIn[name] = { any, good, kinds };
  console.log(name.padEnd(15), `any cast: ${((100 * any.bit) / any.n).toFixed(0)}% get a bite; good places: ${((100 * good.places) / good.of).toFixed(0)}% of the banks, ${((100 * good.bit) / good.n).toFixed(0)}% of casts there, after ${mid(waits).toFixed(0)} s;`, KINDS.map((k) => `${kinds[k]} ${k}`).join(', '));
  assert(any.wet > any.n * 0.8, `${name}: the float lands in the water`);
  assert(good.places > good.of * 0.08 && good.bit > good.n * 0.4, `${name}: worth fishing`);
}
assert(!seenIn.streams.kinds.steelhead && seenIn['the main river'].kinds.steelhead > 5 && seenIn['the main river'].good.places > 25);

console.log('\na fight in a river (landed, usual s, longest):');
const EASY = { 'only holds the button': PLAYERS['only holds the button'], 'eases off': PLAYERS['eases off, half a second late'], 'and leans': PLAYERS['and leans against it'], 'watches only the rod': PLAYERS['watches only the rod'] };
for (const [size, kind, kg, lo, hi] of [['small trout', 'cutthroat', 0.25, 3, 17], ['usual steelhead', 'steelhead', 3.6, 30, 60], ['huge steelhead', 'steelhead', 8, 30, 60]]) {
  const row = {};
  for (const [who, play] of Object.entries(EASY)) {
    const ts = [], why = {};
    let n = 0;
    for (let i = 0; i < 24; i++) {
      const b = bank(lo, hi), a = new Angler({ water: river, rnd: dice(900 + i) }), m = { step: STEP };
      let H = stand(b, b.px, b.pz), lost = 'never ends';
      a.on = (w, x) => { if (w === 'lost') lost = x.why; }; a.take(); a.press();
      for (let t = 0; t < Math.min(b.hw * 0.7, 20) / 23; t += STEP) a.update(STEP, H);
      a.lift(); for (let t = 0; t < 5 && a.state === 'cast'; t += STEP) a.update(STEP, H);
      if (a.state !== 'wait') continue;
      n++; a.bite = { kind, kg, phase: 'take', left: 1 }; a.press();
      let t = 0;
      for (; t < 200 && a.state === 'fight'; t += STEP) { const q = a.fish; assert([q.x, q.y, q.z, a.strain].every(Number.isFinite)); H = stand(b, q.x - b.x, q.z - b.z); a.update(STEP, H, play(a, m)); }
      if (a.state === 'show') { ts.push(t); assert(Math.hypot(a.caught.x - b.x, a.caught.z - b.z) < 5, 'landed at your feet'); } else why[lost] = (why[lost] ?? 0) + 1;
    }
    row[who] = { p: ts.length / n, t: mid(ts) };
    console.log(size.padEnd(16), who.padEnd(22), `${((100 * ts.length) / n).toFixed(0).padStart(3)}% ${ts.length ? `${mid(ts).toFixed(0)}s, ${Math.max(...ts).toFixed(0)}s` : ''}`, JSON.stringify(why));
  }
  if (kind === 'steelhead') { assert(row['only holds the button'].p < 0.1); assert(row['eases off'].p > (kg > 6 ? 0.35 : 0.85) && row['and leans'].p > 0.9 && row['watches only the rod'].p > 0.85); assert(row['eases off'].t < 100 && row['eases off'].t > 25); }
  else assert(Object.values(row).every((q) => q.p > 0.9));
}
// steelhead show in the bigger rivers, and nowhere else
let shows = 0;
for (let i = 0; i < 40; i++) { const b = bank(30, 60); for (const s of risesNear(isl, 18.3, 18.3, b.x, b.z, 48)) if (s.leaps) { shows++; assert(FISH.steelhead.likes(holding(isl.sample(s.x, s.z))) > 0.1); } }
console.log(`\nsteelhead showing within sight of the main river's banks at dusk: ${(shows / 40).toFixed(1)}`);
assert(shows > 12);

// ------------------------------------------------------------ the sea, let down to the bottom: from the shore, and from a boat
const coast = [];
for (let k = 0; k < 1440; k++) {
  const b = (k / 1440) * 2 * Math.PI, dx = Math.cos(b), dz = Math.sin(b);
  let edge = 0, land = 0;                                                      // where the island begins, not some rock out in the sea
  for (let q = 5200; q > 0 && land < 120; q -= 2) { if (isl.height(dx * q, dz * q) < 0.4) land = 0; else { if (!land) edge = q; land += 2; } }
  for (let q = edge; q > edge - 20; q--) {                                     // somewhere to stand: the shore, or the top of a cliff that's not too high
    const x = dx * q, z = dz * q, h = isl.height(x, z);
    if (h < 0.4 || h > 30 || Math.hypot(isl.height(x + 1, z) - h, isl.height(x, z + 1) - h) > 1) continue;
    coast.push({ x, z, y: h, dx, dz, rocky: isl.sample(dx * edge, dz * edge).cliffy });
    break;
  }
}
/** A boat out there, turned any way, and someone on its middle bench. */
const boatAt = (x, z, rot) => ({ x, z, y: 0.3, boat: { x, z, rot, hw: 0.78, hl: 1.95 } });
const sit = (b, dx, dz, way = 0) => ({ ...stand(b, dx, dz), ...(b.boat ? { hull: b.boat, way } : {}) });
/** Let a line down off that way, that far. each(a, t, H): what else goes on. */
function letDown(b, dx, dz, far, seed, secs = 75, each = () => {}) {
  const H = sit(b, dx, dz), a = new Angler({ water: river, rnd: dice(seed) }), log = [];
  a.on = (w, x) => log.push([w, x]); a.take(); a.press();
  for (let t = 0; t < Math.max((far - NEAREST) / (FURTHEST - NEAREST), 0.03) * 1.1; t += STEP) a.update(STEP, H);
  a.lift();
  let t = 0;
  for (; t < secs && ['cast', 'wait'].includes(a.state) && !log.some(([w]) => w === 'take'); t += STEP) { each(a, t, H); a.update(STEP, H); assert([a.float.x, a.float.y, a.float.z, a.line, a.strain].every(Number.isFinite)); }
  return { a, t, H, bit: log.some(([w]) => w === 'take'), told: log.find(([w]) => w === 'quiet')?.[1], deep: log.find(([w]) => w === 'bottom')?.[1].depth, log };
}
console.log('\nthe sea, a good cast out, or straight down from a boat:');
const sea = {}, rocks = coast.filter((c) => c.rocky > 0.6);
console.log(`(${coast.length} places to stand round the shore, ${rocks.length} of them rocky, up to ${Math.max(...rocks.map((c) => c.y)).toFixed(0)} m up)`);
assert(rocks.length > 60);
const out = (lo, hi, n) => { const got = []; while (got.length < n) { const c = coast[Math.floor(chance() * coast.length)], d = 60 + 500 * chance(), x = c.x + c.dx * d, z = c.z + c.dz * d, s = isl.sample(x, z); if (-s.h > lo && -s.h < hi && s.cliffy < 0.3) got.push({ ...boatAt(x, z, 6.28 * chance()), dx: Math.cos(got.length), dz: Math.sin(got.length) }); } return got; };
const some = (list, n) => Array.from({ length: n }, () => list[Math.floor(chance() * list.length)]);
for (const [name, places, far] of [['off the rocks', some(coast.filter((c) => c.rocky > 0.6), 60), 20], ['off the beaches', some(coast.filter((c) => c.rocky < 0.2), 40), 22], ['a boat, 25-55 m', out(25, 55, 60), NEAREST], ['a boat, too deep', out(66, 89, 20), NEAREST]]) {
  const kinds = Object.fromEntries(KINDS.map((k) => [k, 0])), waits = [], depths = []; let bit = 0, told = 0;
  places.forEach((b, i) => { const g = letDown(b, b.dx, b.dz, far, 300 + i); if (g.bit) { bit++; waits.push(g.t); kinds[g.a.bite.kind]++; } if (g.told) told++; if (g.deep) depths.push(g.deep); });
  sea[name] = { bit: bit / places.length, told: told / places.length, kinds };
  console.log(name.padEnd(18), `${((100 * bit) / places.length).toFixed(0)}% get a bite, after ${waits.length ? mid(waits).toFixed(0) : '-'} s, in ${depths.length ? mid(depths).toFixed(0) : '-'} m; ${((100 * told) / places.length).toFixed(0)}% are told why not;`, KINDS.filter((k) => kinds[k]).map((k) => `${kinds[k]} ${k}`).join(', '));
}
assert(sea['off the rocks'].bit > 0.6 && sea['off the rocks'].kinds.rockfish > 15 && sea['off the rocks'].kinds.lingcod > 4, 'the rocks are worth fishing');
assert(sea['off the beaches'].bit < 0.1 && sea['off the beaches'].told > 0.85, 'off a beach there is nothing, and it says so');
assert(sea['a boat, 25-55 m'].bit > 0.9 && sea['a boat, 25-55 m'].kinds.halibut > 45, 'halibut, out in the deep');
assert(sea['a boat, too deep'].bit === 0 && sea['a boat, too deep'].told === 1);
// it gets to the bottom and is felt in the rod; reeled in it comes up; and nothing bites under way
{
  const [b] = out(30, 40, 1), felt = [], g = letDown(b, 1, 0, NEAREST, 5, 75, (a) => { if (a.bite?.phase === 'nip') felt.push(a.strain); });
  for (let t = 0; t < 0.6; t += STEP) g.a.update(STEP, g.H);
  assert(g.a.strain > 0.6 && Math.max(...felt) > 0.15 && Math.max(...felt) < 0.6, `felt: ${Math.max(...felt)}, ${g.a.strain}`);
  const up = letDown(b, 1, 0, NEAREST, 6, 9); assert.equal(up.a.low, 'down'); up.a.press(); let t = 0; for (; t < 30 && up.a.state === 'wait'; t += STEP) up.a.update(STEP, up.H);
  assert(up.a.state === 'ready' && t < 9, `reeled in from ${up.deep} m in ${t.toFixed(1)} s`);
  let behind = 0; const tow = letDown(b, 1, 0, NEAREST, 7, 90, (a, t, H) => { if (t < 9) return; H.way = 3; for (const p of [H.tip, H.feet, H.hull]) p.x += 3 * STEP; if (a.low) behind = Math.max(behind, Math.hypot(a.float.x - H.tip.x, a.float.z - H.tip.z)); });       // (and on up the beach in the end)
  assert(!tow.bit && tow.log.filter(([w]) => w === 'towed').length === 1 && behind > 3 && behind < 6, `towed along ${behind} m behind, with nothing taking it`);
  // set adrift from the deep to too deep: the line reaches as far as it does
  const [far] = out(70, 88, 1), l = letDown(far, 0, 1, NEAREST, 8, 25); assert(Math.abs(l.a.float.y + DEEPEST) < 0.01);
}
console.log('\na fight in the sea (landed, usual s, longest):');
for (const [size, kind, kg, places] of [['usual rockfish', 'rockfish', 1.1, coast.filter((c) => c.rocky > 0.6)], ['usual lingcod', 'lingcod', 5.5, coast.filter((c) => c.rocky > 0.6)], ['usual halibut', 'halibut', 12, out(28, 50, 24)], ['huge halibut', 'halibut', 45, out(28, 50, 24)]]) {
  const row = {};
  for (const [who, play] of Object.entries(EASY)) {
    const ts = [], why = {}; let n = 0;
    for (let i = 0; n < 24 && i < 200; i++) {
      const b = places[i % places.length], a = new Angler({ water: river, rnd: dice(1900 + i) }), m = { step: STEP };
      let H = sit(b, b.dx, b.dz), lost = 'never ends';
      a.on = (w, x) => { if (w === 'lost') lost = x.why; }; a.take(); a.press();
      for (let t = 0; t < (b.boat ? 0.03 : 0.9); t += STEP) a.update(STEP, H);
      a.lift(); for (let t = 0; t < 18 && a.low !== 'down'; t += STEP) a.update(STEP, H);
      if (a.low !== 'down' || a.water(a.float.x, a.float.z).depth < 6) continue;
      n++; a.bite = { kind, kg, phase: 'take', left: 1 }; a.press();
      let t = 0;
      for (; t < 240 && a.state === 'fight'; t += STEP) {
        const q = a.fish; assert([q.x, q.y, q.z, q.down, a.strain].every(Number.isFinite)); H = sit(b, q.x - b.x, q.z - b.z); a.update(STEP, H, play(a, m));
        if (a.fish && b.boat && a.fish.down < 0.6) { const h = b.boat, s = Math.sin(h.rot), c = Math.cos(h.rot), dx = a.fish.x - h.x, dz = a.fish.z - h.z; assert(Math.abs(c * dx - s * dz) > h.hw - 0.15 || Math.abs(s * dx + c * dz) > h.hl - 0.15, 'not up through the boat'); }
      }
      if (a.state === 'show') { ts.push(t); assert(Math.hypot(a.caught.x - b.x, a.caught.z - b.z) < 5, 'landed beside you'); } else why[lost] = (why[lost] ?? 0) + 1;
    }
    row[who] = { p: ts.length / n, t: ts.length ? mid(ts) : NaN };
    console.log(size.padEnd(16), who.padEnd(22), `${((100 * ts.length) / n).toFixed(0).padStart(3)}% ${ts.length ? `${mid(ts).toFixed(0)}s, ${Math.max(...ts).toFixed(0)}s` : ''}`, JSON.stringify(why));
  }
  assert(row['eases off'].p > (kg > 30 ? 0.4 : 0.85) && row['and leans'].p > 0.9 && row['watches only the rod'].p > 0.8, size);
  if (kg > 10) assert(row['only holds the button'].p < 0.35 && row['and leans'].t < 100);
}

// ------------------------------------------------------------ the logbook
{
  let day = 2; const log = new Logbook({ now: () => ({ seed: 1701, day, hour: 18.25, friends: ['Ada'] }) }), rocks = { ...river(...(() => { const c = coast.find((q) => q.rocky > 0.6); return [c.x + c.dx * 15, c.z + c.dz * 15]; })()), x: 10.4, z: -3.6 };
  assert.equal(log.add('lingcod', 5, rocks, false), 'first'); day = 3; assert.equal(log.add('lingcod', 4, rocks, 'boat'), null); assert.equal(log.add('lingcod', 6, rocks, 'boat'), 'best');
  assert.deepEqual(log.get('lingcod'), { n: 3, best: { kg: 6, x: 10, z: -4, place: 'At sea, from the boat', seed: 1701, day: 3, hour: 18.25, friends: ['Ada'] } });
  const kept = JSON.parse(JSON.stringify(log.save())), other = new Logbook({ now: () => ({}) }); other.load(kept); assert.deepEqual(other.save(), log.save());
  other.load({ fish: { lingcod: { n: 'x' }, trout: kept.fish.lingcod, halibut: { n: 1, best: { kg: 1e9, x: 0, z: 0, place: 'x', seed: 1, day: 0, hour: 1, friends: [7] } } } });
  assert(other.found === 1 && other.get('halibut').best.kg === 70 && !other.get('halibut').best.friends.length); other.load(null); assert.equal(other.found, 0);
  assert.deepEqual([clock(18.25), clock(0), clock(12.5), clock(23.999)], ['6:15 PM', '12:00 AM', '12:30 PM', '11:59 PM']);
  assert.equal(whereabouts(rocks, false), 'Off the rocks');
}
console.log('PASS');
