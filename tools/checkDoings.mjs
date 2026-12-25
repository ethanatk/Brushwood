// Checks the recordings and what plays them, without a browser or ears: that the files are whole and their sources noted,
// that every sound the game asks for exists, what's underfoot over the default island, and that lightning strikes at
// the same moments for every player.
//   node tools/checkDoings.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SOUNDS } from '../src/sound/synth.js';
import { samples } from '../src/sound/recordings.js';
import { underfoot } from '../src/sound/underfoot.js';
import { stride } from '../src/sound/doings.js';
import { createIsland, HALF } from '../src/world/island.js';

const isl = createIsland(1701);
isl.useWater(isl.planWater());

// the recordings: the files hold what the index says, and every take is sound, not clipped, and starts and ends quietly
const AT = new URL('../assets/sounds/', import.meta.url), index = JSON.parse(readFileSync(new URL('sounds.json', AT), 'utf8'));
for (const [name, { rate, takes }] of Object.entries(index)) {
  const b = readFileSync(new URL(`${name}.wav`, AT)), x = samples(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  assert.equal(b.readUInt32LE(24), rate, name);
  assert.equal(x.length, takes.reduce((s, n) => s + n, 0), `${name}: not as long as the index says`);
  assert(!SOUNDS[name], `${name}: both made and recorded`);
  let at = 0;
  for (const n of takes) {
    const t = x.subarray(at, (at += n)); let top = 0, lean = 0, sum = 0;
    for (const v of t) { top = Math.max(top, Math.abs(v)); lean += v / n; sum += v * v; }
    assert(top > 0.08 && top < 0.985, `${name}: ${top}`); assert(Math.abs(lean) < 0.01, `${name}: leans`);
    assert(Math.abs(t[0]) < 0.02 && Math.abs(t[n - 1]) < 0.02, `${name}: starts or ends with a click`);
  }
}
const src = readFileSync(new URL('SOURCES.md', AT), 'utf8');
for (const name of Object.keys(index)) assert(src.includes(name), `${name}: no source noted`);
assert(!src.includes('| ? |'), 'a recording without its author or license');
// everything the game asks for by name is there to be played
const asked = new Set(['doings', 'motors', 'strangers', 'tackle', 'supper', 'animals'].map((f) => readFileSync(new URL(`../src/sound/${f}.js`, import.meta.url), 'utf8')).join('\n').match(/(?<=(?:at|mine)\((?:'\w+'|what|down \? '\w+' : what), ')\w+(?=')/g));
for (const name of asked) assert(SOUNDS[name] || index[name], `${name}: asked for, but there's no such sound`);
console.log(`${Object.keys(index).length} recordings are in order, ${asked.size} names asked for`);

// what's underfoot, over the whole island: every kind of ground is somewhere, and the plain cases come out right
const calm = { wet: 0, snowCover: 0, snowLine: 470 }, tally = {};
for (let k = 0; k < 40000; k++) { const x = (isl.hash(k, 1, 5) - 0.5) * 2 * HALF, z = (isl.hash(k, 2, 5) - 0.5) * 2 * HALF; if (isl.height(x, z) < -0.5) continue; const u = underfoot(isl, x, z, calm); tally[u.on] = (tally[u.on] ?? 0) + 1; }
console.log('underfoot:', Object.entries(tally).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join('  '));
for (const k of ['grass', 'forest', 'sand', 'wetSand', 'rock', 'water']) assert(tally[k] > 0, `no ${k} anywhere`);
{ let snowy = 0, dry = 0; for (let k = 0; k < 3000; k++) { const x = (isl.hash(k, 3, 5) - 0.5) * HALF, z = (isl.hash(k, 4, 5) - 0.5) * HALF, h = isl.height(x, z); if (h < 6 || underfoot(isl, x, z, calm).on === 'water') continue; dry++; if (['snow', 'rock'].includes(underfoot(isl, x, z, { wet: 0, snowCover: 1, snowLine: 470 }).on)) snowy++; } assert(snowy > dry * 0.97, 'snow that isn’t underfoot'); }
for (let v = 0.2; v < 7; v += 0.1) assert(v / stride(v) < 3.4 && stride(v + 0.1) >= stride(v), 'an odd stride');

// lightning: the same moments for two players whose clocks run a little apart, however their frames fall, and not too often
{
  const bolt = readFileSync(new URL('../src/render/weather.js', import.meta.url), 'utf8').match(/\n  bolt\(dt, rate\) (\{[\s\S]*?\n  \})/)[1], run = new Function('dt', 'rate', bolt);
  const rate = 24 / (24 * 60), hear = (seed, fps, off) => { const w = { seed, slot: null, t: 100, nextFlash: 5 }, got = []; for (let s = 0; s < 1800; s += 1 / fps) { w.t = 100 + (s + off) * rate; const b = run.call(w, 1 / fps, rate); if (b) got.push([s + off, b.far, b.side]); } return got; };
  const a = hear(1701, 60, 0), b = hear(1701, 31, 0.02), far = a.map((p) => p[1]).sort((p, q) => p - q);
  assert.equal(a.length, b.length); a.forEach((p, i) => { assert(Math.abs(p[0] - b[i][0]) < 0.1); assert.equal(p[1], b[i][1]); });
  console.log(`lightning: ${a.length} in half an hour, ${far[0].toFixed(0)} to ${far.at(-1).toFixed(0)} m off, ${far.filter((f) => f < 1000).length} within a kilometer`);
  assert(a.length > 120 && a.length < 220 && far[0] >= 250);
}
