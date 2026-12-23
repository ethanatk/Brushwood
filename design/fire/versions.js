// New versions of the campfire to choose from (design/fire.html), each small and big, beside what it had before.
// Chosen: 2 for a small fire and 1 for a big one (flames and roar in src/sound/synth.js, where they've since been tuned).
// They're built from the same workbench as the game's sounds (src/sound/synth.js), which keeps it to itself: so it's
// loaded here with its tools handed out, and a version that's chosen can be moved in there as it stands.
//
// What was wrong with the old flames: one flutter, up to 13 times a second, drove the whole sound from the lowest rumble
// to the hiss, and the rumble was overdriven. That is just what wind does to a microphone. In recordings of real fires the
// breath of the flames is nearly steady, and what moves is hundreds of tiny separate ticks.
const TOOLS = ['len', 'between', 'pitch', 'smooth', 'white', 'pink', 'filt', 'wander', 'loop', 'mul', 'add', 'ping', 'tap', 'near'];
const from = async () => {
  const src = await (await fetch(new URL('../../src/sound/synth.js', import.meta.url), { cache: 'no-cache' })).text();
  const url = URL.createObjectURL(new Blob([src, `\nexport { ${TOOLS.join(', ')} };`], { type: 'text/javascript' }));
  try { return await import(url); } finally { URL.revokeObjectURL(url); }
};
const { render, RATE, dice, len, between, pitch, smooth, white, pink, filt, wander, loop, mul, add, tap, near } = await from();

const SECS = 12;
/** The breath of the fire: air drawn steadily through it, swelling a little every few seconds. */
function breath(m, r, { lo, hi, swell = 0.12, body = 0, hiss = 0.1 }) {
  const slow = wander(SECS, r, 0.09, 0.5), other = wander(SECS, r, 0.09, 0.6);
  const o = mul(filt(filt(filt(pink(m, r), 'hp', lo), 'hp', lo), 'lp', hi), (i) => 1 + swell * slow(i));
  if (body) add(o, filt(filt(white(m, r), 'lp', 230), 'hp', 80), body);
  return add(o, mul(filt(filt(white(m, r), 'hp', 3000), 'lp', 9000), (i) => 1 + 1.5 * swell * other(i)), hiss);
}
/** Tiny ticks as the wood dries and splits: they come in flurries, most of them faint. rate: a second. */
function ticks(r, rate, loud, flurry = 0.6) {
  const o = new Float32Array(len(SECS)), busy = wander(SECS, r, 0.2, 2.5);
  for (let k = 0; k < rate * SECS; k++) {
    const at = Math.floor(r() * o.length);
    if (r() < flurry * (0.5 - 0.5 * Math.max(-1, Math.min(1, busy(at))))) continue;
    tap(o, at, r, between(r, 0.0003, 0.0016), loud * near(r), 12000, pitch(r, 700, 3500));
  }
  return o;
}
/** Single tongues of flame, each a soft puff at its own pitch and in its own time, so they never surge together. */
function tongues(r, rate, lo, hi) {
  const o = new Float32Array(len(SECS));
  for (let k = 0; k < rate * SECS; k++) {
    const n = len(between(r, 0.14, 0.55)), p = filt(pink(n, r), 'bp', pitch(r, lo, hi), 0.9), a = between(r, 0.3, 1), at = Math.floor(r() * o.length);
    for (let i = 0; i < n; i++) o[(at + i) % o.length] += p[i] * a * Math.sin((Math.PI * i) / n) ** 2;
  }
  return o;
}
const over = (bed, ...round) => loop(SECS, (m) => { const o = bed(m); for (const x of round) for (let i = 0; i < m; i++) o[i] += x[i % x.length]; return o; });

/** A recording, thinned of the room's hum, as a loop. */
let taken;
const recording = async () => (taken ??= (async () => {
  const b = await new OfflineAudioContext(1, RATE, RATE).decodeAudioData(await (await fetch(new URL('forge.ogg', import.meta.url))).arrayBuffer());
  const x = new Float32Array(b.length);
  for (let c = 0; c < b.numberOfChannels; c++) add(x, b.getChannelData(c), 1 / b.numberOfChannels);
  const o = filt(filt(filt(x, 'hp', 260), 'hp', 260), 'lp', 10000).slice(len(0.3), -len(0.3));
  // (a few snaps are many times louder than the rest: those are held down)
  const top = o.map(Math.abs).sort()[Math.floor(o.length * 0.9995)];
  return o.map((v) => top * Math.tanh(v / top));
})());
const level = (x, rms) => { let s = 0; for (const v of x) s += v * v; const g = rms / Math.sqrt(s / x.length); return x.map((v) => v * g); };

// bed(big): the flames, to go on without a break. pops: how loud the game's separate crackles are over them (beside before).
function flapping(secs, r, { low, floor, mid, slow, fast, hiss, fizz }) {
  // (many parts: with few, the flapping falls into a beat, and the fire chugs like an engine)
  const flap = wander(secs, r, slow, fast, 24), breath = wander(secs, r, 0.2, 1.4), lick = wander(secs, r, 1, 7), n = len(secs);
  return loop(secs, (m) => {
    // the body of the fire: air tumbling through it, so low you half feel it
    const o = mul(filt(filt(white(m, r), 'lp', low), 'hp', floor), (i) => 5 * Math.max(0.2, 0.72 + 0.27 * flap(i)) * (1 + 0.25 * breath(i)));
    for (let i = 0; i < m; i++) o[i] = Math.tanh(o[i] * 1.6);           // flames snap taut as they flap
    // the breath of it above that, and gas hissing out of the wood now and then
    add(o, mul(filt(pink(m, r), 'bp', mid, 0.5), (i) => Math.max(0, 0.55 + 0.35 * flap(i + 900)) ** 1.5 * (1 + 0.3 * breath(i))), 1.1);
    add(o, mul(filt(filt(white(m, r), 'hp', 2600), 'lp', 8500), (i) => Math.max(0, 0.35 + 0.5 * lick(i)) ** 3), hiss);
    const bits = new Float32Array(n);
    for (let k = 0; k < fizz * secs; k++) tap(bits, r() * n, r, between(r, 0.0004, 0.0016), 0.35 * near(r), 11000, 1800);
    for (let i = 0; i < m; i++) o[i] += bits[i % n];
    return o;
  });
}
const before = {
  small: () => level(flapping(11, dice(3), { low: 260, floor: 95, mid: 620, slow: 0.8, fast: 13, hiss: 0.12, fizz: 30 }), 0.1),
  big: () => level(flapping(13, dice(4), { low: 150, floor: 45, mid: 380, slow: 0.5, fast: 10, hiss: 0.12, fizz: 45 }), 0.13),
};
export const VERSIONS = [
  { id: 'before', name: 'Before', about: 'What was in the game until 23 December 2026.', pops: 1,
    bed: (big) => { const a = before.small(), b = big && before.big(); return (i) => (big ? 0.34 * a[i % a.length] + 0.73 * b[i % b.length] : 0.62 * a[i % a.length]); } },
  { id: 'soft', name: '1. Soft and steady', about: 'A smooth, even breath of flame, with fine ticking over it.', pops: 1,
    bed: (big, r) => level(big ? over((m) => breath(m, r, { lo: 110, hi: 700, body: 0.35, hiss: 0.04 }), ticks(r, 70, 3.2)) : over((m) => breath(m, r, { lo: 200, hi: 950, hiss: 0.045 }), ticks(r, 45, 3)), big ? 0.034 : 0.022) },
  { id: 'crackly', name: '2. Mostly crackle', about: 'The flames are only a whisper. Dry wood snapping and ticking does the work.', pops: 1.3,
    bed: (big, r) => level(big ? over((m) => mul(breath(m, r, { lo: 120, hi: 750, body: 0.3, hiss: 0.03 }), () => 0.25), ticks(r, 120, 3, 0.9)) : over((m) => mul(breath(m, r, { lo: 220, hi: 1000, hiss: 0.03 }), () => 0.16), ticks(r, 70, 2.8, 0.95)), big ? 0.024 : 0.016) },
  { id: 'tongues', name: '3. Licking flames', about: 'Livelier: many separate soft puffs, each tongue of flame in its own time.', pops: 1,
    bed: (big, r) => level(big ? over((m) => mul(breath(m, r, { lo: 120, hi: 700, body: 0.2, hiss: 0.03 }), () => 0.7), tongues(r, 40, 110, 800), ticks(r, 65, 3.4)) : over((m) => mul(breath(m, r, { lo: 200, hi: 900, hiss: 0.04 }), () => 0.7), tongues(r, 32, 210, 1300), ticks(r, 45, 3)), big ? 0.034 : 0.022) },
  { id: 'real', name: '4. Real recording', about: 'A real fire of wood and coke in a blacksmith’s forge. Big adds a second, slower copy and a little depth from version 1.', pops: 0.6,
    bed: async (big, r) => {
      const x = await recording(), secs = 16, a = loop(secs, (m) => x.slice(0, m));
      if (!big) return level(a, 0.035);
      const b = loop(secs, (m) => Float32Array.from({ length: m }, (_, i) => { const u = (i * 0.8 + len(3)) % (x.length - 1), j = u | 0; return x[j] + (x[j + 1] - x[j]) * (u - j); }));
      const deep = level(over((m) => breath(m, r, { lo: 120, hi: 1400, body: 0.35, hiss: 0 })), 0.03), rec = level(add(a, b, 1.2), 0.042);
      return (i) => rec[i % rec.length] + deep[i % deep.length];
    } },
];

const LONG = 24;            // s, each of them here
/** The flames and the crackles over them, apart but the same length: as at a small campfire, or a big one, in the game (soundscape.js). */
export async function mix(v, big) {
  const r = dice(big ? 71 : 17), bed = await v.bed(big, r), at = typeof bed === 'function' ? bed : (i) => bed[i % bed.length];
  const flames = loop(LONG, (m) => Float32Array.from({ length: m }, (_, i) => at(i)));
  const crackles = new Float32Array(flames.length), takes = render('crackle'), s = big ? 1 : 0.45, q = dice(5);
  for (let k = 0; k < (0.7 + 5 * s * s) * LONG; k++) {
    const x = takes[Math.floor(q() * takes.length)].channels[0], g = 0.5 * v.pops * (0.1 + 0.9 * q() ** 2.6), rate = 0.8 + 0.5 * q(), start = Math.floor(q() * crackles.length);
    for (let i = 0; i * rate < x.length - 1; i++) { const u = i * rate, j = u | 0; crackles[(start + i) % crackles.length] += g * (x[j] + (x[j + 1] - x[j]) * (u - j)); }
  }
  return { flames, crackles };
}
export { RATE };
