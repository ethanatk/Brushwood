// Checks the made sounds without a browser or ears: that each is sound as samples (nothing broken, too loud, or with a
// click where a loop comes round), that the breakers keep time with the waves that are drawn, and that rivers,
// falls and the sea fade with distance as they should on the default island.
//   node tools/checkSound.mjs          (the recordings, footsteps and thunder: checkDoings.mjs)
import assert from 'node:assert/strict';
import { SOUNDS, render, RATE } from '../src/sound/synth.js';
import { Waters } from '../src/sound/fields.js';
import { surfAt, shoreLevel } from '../src/render/shore.js';
import { createIsland, HALF } from '../src/world/island.js';
import { FALL, SEG } from '../src/world/rivers.js';

const db = (v) => 20 * Math.log10(v);
for (const [name, s] of Object.entries(SOUNDS)) {
  const takes = render(name);
  assert.equal(takes.length, s.n, name);
  for (const { channels } of takes) {
    for (const c of channels) {
      let sum = 0, top = 0, step = 0, lean = 0;
      for (let i = 0; i < c.length; i++) { const v = c[i]; assert(Number.isFinite(v), `${name}: a broken sample`); sum += v * v; lean += v; top = Math.max(top, Math.abs(v)); if (i) step += (v - c[i - 1]) ** 2; }
      const rms = Math.sqrt(sum / c.length), usual = Math.sqrt(step / c.length);
      assert(top < 0.99, `${name}: too loud (${top})`);
      assert(Math.abs(lean / c.length) < 0.01, `${name}: leans to one side`);
      if (s.loop) {
        assert(Math.abs(db(rms / s.rms)) < 1.5, `${name}: ${db(rms).toFixed(1)} dB, wanted ${db(s.rms).toFixed(1)}`);
        assert(Math.abs(c[0] - c.at(-1)) < 6 * usual + 1e-4, `${name}: clicks where it comes round`);
        // no lull or swell at the seam either: a quarter second across it is as loud as other quarter seconds are
        const part = (at) => { let e = 0; for (let i = 0; i < RATE / 4; i++) e += c[(at + i + c.length) % c.length] ** 2; return Math.sqrt(e / (RATE / 4)); };
        const all = Array.from({ length: 40 }, (_, k) => part(Math.floor((k / 40) * c.length))), seam = part(-Math.round(RATE / 8));
        assert(seam >= Math.min(...all) * 0.6 && seam <= Math.max(...all) * 1.6, `${name}: uneven where it comes round`);
      } else { assert(Math.abs(c[0]) < 0.02 && Math.abs(c.at(-1)) < 0.02, `${name}: starts or ends with a click`); }
    }
  }
}
// the breath of a fire is steady: when all of it flutters at once it sounds like wind on a microphone
for (const name of ['flames', 'roar']) {
  const x = render(name)[0].channels[0], w = RATE / 20, e = [];
  let l = 0, h = 0, s = 0;
  for (let i = 0; i < x.length; i++) { l += 0.055 * (x[i] - l); h += 0.011 * (l - h); s += (l - h) ** 2; if (i % w === w - 1) { e.push(10 * Math.log10(s / w)); s = 0; } }      // (about 80 to 400 Hz, 20 times a second)
  const mid = e.reduce((a, b) => a + b) / e.length, swing = Math.sqrt(e.reduce((a, b) => a + (b - mid) ** 2, 0) / e.length);
  console.log(`${name}: its lows swing by ${swing.toFixed(1)} dB`);
  assert(swing < 2.2, `${name}: flutters like wind`);
}
const again = render('crackle')[3].channels[0], once = render('crackle')[3].channels[0];
assert.deepEqual(again, once);
console.log(`${Object.keys(SOUNDS).length} sounds are in order`);

// the waves: as one is said to land, the edge of the water turns and starts up the sand
let on = 0, all = 0;
for (let k = 0; k < 40; k++) {
  const x = k * 173 - 3000, z = 2500 - k * 91;
  for (let t = 100; t < 200; t += 0.05) {
    if (Math.floor(surfAt(x, z, t).trains[0].came) === Math.floor(surfAt(x, z, t + 0.05).trains[0].came)) continue;
    all++;
    if (shoreLevel(x, z, -0.5, t + 1.5) > shoreLevel(x, z, -0.5, t) + 0.05) on++;
  }
}
console.log(`waves: ${on} of ${all} heard as they run up the sand`);
assert(on > all * 0.95);

// the island's water
const isl = createIsland(1701);
isl.useWater(isl.planWater());
const size = 256, H = new Float32Array(size * size * 2), step = (2 * HALF) / size;
for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) H[(j * size + i) * 2] = isl.height(-HALF + (i + 0.5) * step, -HALF + (j + 0.5) * step);
const W = new Waters(isl);
W.setMap(H, size);
console.log(`${W.shore.length} spots along the shore`);
assert(W.shore.length > 400);
const show = (what, h) => console.log(what.padEnd(34), Object.entries(h).filter(([, s]) => s.g > 0.01).map(([k, s]) => `${k} ${s.g.toFixed(2)}`).join('  ') || 'nothing');
const ear = (x, z, up = 1.7) => W.hear(x, Math.max(isl.height(x, z), 0) + up, z);

const F = isl.waterPlan.falls;
let best = 0;
for (let f = 0; f < F.length; f += FALL) if (F[f + 2] - F[f + 5] > F[best + 2] - F[best + 5]) best = f;
let last = Infinity;
for (const d of [5, 30, 100, 250, 600]) {
  const h = ear(F[best + 3] + F[best + 14] * d, F[best + 4] + F[best + 15] * d);
  show(`the tallest falls, ${d} m off`, h);
  assert(h.cataract.g < last * 1.02); last = h.cataract.g;
}
assert(last < 0.1);

const beach = W.shore.map((s) => W.settle(s)).find((s) => s.cliff < 0.05);
const sandy = W.shore.filter((s) => s.cliff < 0.2), wet = sandy.filter((s) => Math.abs(isl.height(s.x, s.z)) < 0.5);
assert(wet.length > sandy.length * 0.95, 'spots on a beach stand at the water’s edge');     // (a few are on little ledges)
const inl = Math.hypot(beach.x, beach.z);
for (const d of [3, 100, 400, 1200]) show(`the shore, ${d} m inland`, ear(beach.x * (1 - d / inl), beach.z * (1 - d / inl)));
assert(ear(beach.x, beach.z).surf.g > 4 * ear(beach.x * (1 - 700 / inl), beach.z * (1 - 700 / inl)).surf.g);
assert.equal(W.shoreNear(beach.x, beach.z, 95, 5)[0].id, beach.id);

// beside a wide, quick river; standing in the middle of it, it comes from all round
const S = isl.waterPlan.segs, bank = [];
for (let o = 0; o < S.length; o += SEG) if (S[o + 11] < 0 && S[o + 9] > 1 && S[o + 3] > 3) bank.push(o);
const o = bank[Math.floor(bank.length / 2)], ux = S[o + 4] - S[o], uz = S[o + 5] - S[o + 1], ul = Math.hypot(ux, uz);
const by = (d) => W.hear(S[o] - (uz / ul) * d, S[o + 2] + 1.7, S[o + 1] + (ux / ul) * d), both = (h) => Math.hypot(h.river.g, h.rapids.g);          // (another stream may be near by then)
for (const d of [0, 8, 40, 150]) show(`a wide river, ${d} m off`, by(d));
assert(both(by(8)) > both(by(40)) && both(by(40)) > 2 * both(by(150)));
const t0 = performance.now();
for (let k = 0; k < 100; k++) W.hear(k * 20, 50, k * 10);
console.log(`listening takes ${((performance.now() - t0) / 100).toFixed(2)} ms, four times a second`);
