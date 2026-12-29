// The sounds made in code: flames, wind, rain and water; engines; and something in the sky. (Most footsteps, wood, thunder and the like are recordings: recordings.js.)
//
// Each is worked out once, as plain samples, by a worker while the island loads (synthWorker.js), then played by
// engine.js. Nothing here needs a browser, so tools/checkSound.mjs can look the results over too.
//
// Nearly everything in nature that hisses, roars or patters is one of two things, and these are built from both:
//   - noise, shaped by filters, its loudness and brightness wandering the way the real thing's does
//   - thousands of tiny separate events: raindrops, sparks, bubbles. A bubble rings like a bell at a pitch set by
//     its size and dies away at a rate set by it too (van den Doel, "Physically based models for liquid sounds"),
//     which is what makes a stream sound wet rather than like static.
//
// A loop has no seam: noise is made a little too long and its end faded into its beginning, everything that wanders
// does so a whole number of times a loop, and events near the end ring on round into the start.
export const RATE = 44100;
const TAU = Math.PI * 2;

// ---------------------------------------------------------------- the workbench
/** Random numbers 0..1, the same ones every time for a seed. */
export function dice(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const len = (secs) => Math.round(secs * RATE);
const between = (r, a, b) => a + (b - a) * r();
/** Between a and b, as evenly over the octaves as over the hertz. */
const pitch = (r, a, b) => a * (b / a) ** r();
const smooth = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };

function white(n, r) { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = r() * 2 - 1; return o; }
/** Noise with as much in each octave as in the next (Paul Kellet's filter). */
function pink(n, r) {
  const o = new Float32Array(n);
  let a = 0, b = 0, c = 0;
  for (let i = 0; i < n + 2000; i++) {
    const w = r() * 2 - 1;
    a = 0.99765 * a + w * 0.099046; b = 0.963 * b + w * 0.2965164; c = 0.57 * c + w * 1.0526913;
    if (i >= 2000) o[i - 2000] = (a + b + c + w * 0.1848) * 0.25;
  }
  return o;
}

/** A second-order filter ('lp', 'hp' or 'bp' at f Hz), in place. */
function filt(x, type, f, q = 0.707) {
  const w = TAU * Math.min(f, RATE * 0.45) / RATE, al = Math.sin(w) / (2 * q), c = Math.cos(w), a0 = 1 + al;
  const [b0, b1, b2] = type === 'lp' ? [(1 - c) / 2, 1 - c, (1 - c) / 2] : type === 'hp' ? [(1 + c) / 2, -1 - c, (1 + c) / 2] : [al, 0, -al];
  const B0 = b0 / a0, B1 = b1 / a0, B2 = b2 / a0, A1 = (-2 * c) / a0, A2 = (1 - al) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const v = x[i], y = B0 * v + B1 * x1 + B2 * x2 - A1 * y1 - A2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = y; x[i] = y; }
  return x;
}

/** The same with a cutoff that moves: hz(i) is asked for every 32 samples. (A state-variable filter, Simper's.) */
function sweep(x, type, hz, q = 0.707) {
  const k = 1 / q;
  let s1 = 0, s2 = 0, a1 = 0, a2 = 0, a3 = 0;
  for (let i = 0; i < x.length; i++) {
    if (i % 32 === 0) { const g = Math.tan(Math.PI * Math.min(Math.max(hz(i), 15), RATE * 0.45) / RATE); a1 = 1 / (1 + g * (g + k)); a2 = g * a1; a3 = g * a2; }
    const v3 = x[i] - s2, v1 = a1 * s1 + a2 * v3, v2 = s2 + a2 * s1 + a3 * v3;
    s1 = 2 * v1 - s1; s2 = 2 * v2 - s2;
    x[i] = type === 'lp' ? v2 : type === 'bp' ? k * v1 : x[i] - k * v1 - v2;
  }
  return x;
}

/** A slow, never quite regular wandering about 0 (mostly within ±1), between lo and hi Hz, that comes round again every `secs`: at(i). */
function wander(secs, r, lo, hi, parts = 7) {
  const n = len(secs), P = [];
  for (let k = 0; k < parts; k++) P.push([Math.max(1, Math.round(between(r, lo, hi) * secs)) * TAU / n, r() * TAU]);
  const K = 1.3 / Math.sqrt(parts / 2) / 1.6, step = 32, table = new Float32Array(Math.ceil(n / step) + 2);
  for (let j = 0; j < table.length; j++) { let s = 0; for (const [w, p] of P) s += Math.sin(w * j * step + p); table[j] = s * K; }
  return (i) => { const u = (i % n) / step, j = u | 0; return table[j] + (table[j + 1] - table[j]) * (u - j); };
}

const FOLD = 0.5;           // s of a loop's end faded into its beginning
/** A seamless loop out of make(n), which is asked for a bit more than it needs. */
function loop(secs, make) {
  const n = len(secs), x = len(FOLD), a = make(n + x), o = a.slice(0, n);
  for (let i = 0; i < x; i++) { const t = i / x; o[i] = a[i] * Math.sqrt(t) + a[n + i] * Math.sqrt(1 - t); }
  return o;
}
const mul = (x, f) => { for (let i = 0; i < x.length; i++) x[i] *= f(i); return x; };
const add = (x, y, g = 1) => { const n = Math.min(x.length, y.length); for (let i = 0; i < n; i++) x[i] += y[i] * g; return x; };

/** Something that rings: f Hz, dying away over tau s, its pitch rising by `rise` of itself in each tau. Past the end it goes round to the start. */
function ping(o, at, f, tau, amp, rise = 0) {
  const n = Math.min(Math.ceil(tau * 6 * RATE), o.length), k = Math.exp(-1 / (tau * RATE)), up = rise / (tau * RATE);
  let e = (at | 0) & 1 ? amp : -amp, ph = 0;          // up first or down first, by chance: thousands all one way would push the whole sound off its middle
  for (let i = 0, j = at | 0; i < n; i++, j++) {
    if (j >= o.length) j -= o.length;
    o[j] += e * Math.sin(ph) * Math.min(1, i / 12);
    ph += (TAU * f * (1 + up * i)) / RATE; e *= k;
  }
}
/** A tap: a scrap of noise dying away over tau s, dulled above lp Hz and thinned below hp. */
function tap(o, at, r, tau, amp, lp = 12000, hp = 300) {
  const n = Math.min(Math.ceil(tau * 6 * RATE), o.length), k = Math.exp(-1 / (tau * RATE));
  const a = 1 - Math.exp((-TAU * lp) / RATE), b = 1 - Math.exp((-TAU * hp) / RATE);
  let e = amp, l = 0, h = 0;
  for (let i = 0, j = at | 0; i < n; i++, j++) {
    if (j >= o.length) j -= o.length;
    l += a * ((r() * 2 - 1) * e - l); h += b * (l - h);
    o[j] += l - h; e *= k;
  }
}
/** A bubble that rings at f Hz: how fast it dies away goes with its size. */
function bubble(o, at, f, amp, rise = 0.1) { const s = 3 / f; ping(o, at, f, 1 / (0.13 / s + 0.0072 * s ** -1.5), amp, rise); }
/** How loud one of many things scattered over the ground is: most are far off, a few are close by. */
const near = (r, most = 6) => Math.min(1 / Math.sqrt(r() + 1e-4), most) / most;

/** Bubbling water: a few spots, each burbling at its own pitch and in its own time. rate: bubbles a second in all. */
function burble(o, secs, r, rate, lo, hi, spots = 9) {
  for (let s = 0; s < spots; s++) {
    const f = pitch(r, lo, hi), pulse = wander(secs, r, 0.6, 5), drift = wander(secs, r, 0.1, 0.8), loud = between(r, 0.4, 1);
    for (let k = 0, n = (rate * secs) / spots; k < n; k++) {
      const at = Math.floor(r() * o.length), p = pulse(at);
      if (r() > 0.45 + 0.55 * p) continue;
      bubble(o, at, f * 2 ** (0.5 * drift(at) + (r() - 0.5) * 1.1), loud * (0.25 + 0.75 * r() ** 2) * Math.sqrt(500 / f + 0.3), between(r, 0.02, 0.3));
    }
  }
  return o;
}
/** Drops falling all over: each(at, how loud). */
function shower(secs, r, rate, each) { for (let k = 0, n = secs * rate; k < n; k++) each(Math.floor(r() * len(secs)), near(r)); }

// ---------------------------------------------------------------- fire
/** The breath of a fire: air drawn through it, nearly steady, swelling a little every few seconds. lo, hi: Hz. body: how much depth there is under it.
 *  (Let nothing quick move all of it at once: a flutter that takes the lows and the hiss along together is what wind does to a microphone.) */
function breath(secs, m, r, { lo, hi, body = 0, hiss = 0.04, swell = 0.12 }) {
  const slow = wander(secs, r, 0.09, 0.5), other = wander(secs, r, 0.09, 0.6);
  const o = mul(filt(filt(filt(pink(m, r), 'hp', lo), 'hp', lo), 'lp', hi), (i) => 1 + swell * slow(i));
  if (body) add(o, filt(filt(white(m, r), 'lp', 230), 'hp', 80), body);
  return add(o, mul(filt(filt(white(m, r), 'hp', 3000), 'lp', 9000), (i) => 1 + 1.5 * swell * other(i)), hiss);
}
/** Tiny ticks as the wood dries and splits, most of them faint: what moves in a real fire is these. rate: a second at most; flurry: how much they come and go, 0..1. */
function ticks(secs, r, rate, loud, flurry) {
  const o = new Float32Array(len(secs)), busy = wander(secs, r, 0.2, 2.5);
  for (let k = 0; k < rate * secs; k++) {
    const at = Math.floor(r() * o.length);
    if (r() < flurry * (0.5 - 0.5 * Math.max(-1, Math.min(1, busy(at))))) continue;
    tap(o, at, r, between(r, 0.0003, 0.0016), loud * near(r), 12000, pitch(r, 700, 3500));
  }
  return o;
}
/** A fire burning. air: how much of its breath is heard under the ticks. */
function flames(secs, r, { air, rate, loud, flurry, ...how }) {
  const o = loop(secs, (m) => breath(secs, m, r, how));
  return add(mul(o, () => air), ticks(secs, r, rate, loud, flurry));
}

/** One crackle or pop: wood splitting as the steam in it bursts out, and splinters following. */
function crackle(r, k) {
  const kind = k % 3, o = new Float32Array(len(kind === 2 ? 0.45 : 0.3)), at = 40;
  const crack = (t, a) => {
    tap(o, t, r, between(r, 0.0007, 0.0022), a * 1.5, 13000, 1100);
    ping(o, t, pitch(r, 1100, 3400), between(r, 0.0012, 0.003), a * 0.5);
  };
  crack(at, 1);
  if (kind !== 0) {                                                       // a pop has a hollow knock under it
    ping(o, at, pitch(r, 230, 520), between(r, 0.006, 0.013), 0.75, -0.25);
    tap(o, at, r, between(r, 0.004, 0.009), 0.55, 1800, 150);
  }
  const more = kind === 2 ? 5 + Math.floor(r() * 7) : Math.floor(r() * 4);
  let t = at;
  for (let j = 0; j < more; j++) { t += len(between(r, 0.006, 0.055)); if (t < o.length - 600) crack(t, between(r, 0.08, 0.45)); }
  return [o];
}

/** Fresh wood catching: air rushing up through it, and a burst of sparks. */
function flare(r) {
  const n = len(2.6), up = (i) => { const t = i / RATE; return smooth(0, 0.45, t) * Math.exp(-Math.max(0, t - 0.4) / 0.55); };
  const shake = wander(2.6, r, 6, 15), o = mul(sweep(pink(n, r), 'bp', (i) => 170 + 520 * up(i), 0.6), (i) => 1.5 * up(i) * (1 + 0.4 * shake(i)));
  add(o, mul(filt(white(n, r), 'lp', 130), (i) => 5 * up(i) * (1 + 0.5 * shake(i))));
  add(o, mul(filt(white(n, r), 'hp', 2800), (i) => 0.07 * up(i) ** 2));
  for (let k = 0; k < 75; k++) { const t = 0.12 + 1.9 * r() ** 1.7; tap(o, len(t), r, between(r, 0.0005, 0.002), 0.75 * near(r, 4) * up(len(t)) ** 0.5, 12000, 1400); }
  return [fade(o)];
}

/** Dying out: a last sigh and a hiss. */
function dying(r) {
  const n = len(3.2), e = (i) => { const t = i / RATE; return smooth(0, 0.25, t) * Math.exp(-t / 0.8); };
  const o = mul(sweep(pink(n, r), 'lp', (i) => 220 + 700 * e(i)), (i) => 1.3 * e(i));
  add(o, mul(sweep(white(n, r), 'hp', (i) => 2200 + 2600 * (i / n)), (i) => 0.16 * e(i) * smooth(0, 0.5, i / RATE)));
  for (let k = 0; k < 16; k++) tap(o, len(between(r, 0.2, 2.8)), r, between(r, 0.0006, 0.002), 0.3 * r(), 9000, 1500);
  return [fade(o)];
}

/** Coals ticking as they cool: tiny, glassy, in fits and starts. */
function coals(secs, r) {
  const o = new Float32Array(len(secs)), fits = wander(secs, r, 0.15, 0.9);
  for (let k = 0; k < secs * 11; k++) {
    const at = Math.floor(r() * o.length);
    if (r() > 0.25 + 0.6 * fits(at)) continue;
    const a = 0.12 + 0.88 * r() ** 3;
    ping(o, at, pitch(r, 2600, 7200), between(r, 0.0012, 0.0045), a * 0.6);
    tap(o, at, r, 0.0006, a, 12000, 2000);
  }
  return add(o, loop(secs, (m) => mul(filt(white(m, r), 'bp', 4200, 0.6), (i) => 0.012 * (1 + fits(i)))));
}

/** Rain on hot coals: each drop a spit of steam. */
function sizzle(secs, r) {
  const n = len(secs), e = new Float32Array(n);
  for (let k = 0; k < secs * 17; k++) {
    const at = Math.floor(r() * n), a = near(r, 5), T = between(r, 0.03, 0.2) * RATE;
    for (let i = 0; i < T * 5; i++) e[(at + i) % n] += a * Math.min(1, i / 60) * Math.exp(-i / T);
  }
  return loop(secs, (m) => mul(filt(filt(white(m, r), 'hp', 2700), 'lp', 9500), (i) => 0.06 + e[i % n]));
}

// ---------------------------------------------------------------- wind and rain: heard all round, so in stereo
/** Both ears: made twice, with the slow wandering partly shared. */
const pair = (make) => [make(0), make(1)];

function wind(secs, r, { lo, hi, swing, slow, fast, deep, air = 0 }) {
  const all = wander(secs, r, slow, fast);
  return pair(() => {
    const own = wander(secs, r, slow * 1.5, fast * 2), g = (i) => 0.75 * all(i) + 0.4 * own(i);
    return loop(secs, (m) => {
      const o = mul(filt(sweep(pink(m, r), 'lp', (i) => hi * 2 ** (swing * g(i)), 0.6), 'hp', lo), (i) => Math.max(0.15, 1 + deep * g(i)));
      return air ? add(o, mul(filt(white(m, r), 'bp', 5200, 0.5), (i) => Math.max(0, 0.6 + 0.6 * g(i)) ** 2), air) : o;
    });
  });
}

/** Wind over bare summits: edges of rock whistle, low and hollow, sliding up as it blows harder. */
function howl(secs, r) {
  const all = wander(secs, r, 0.06, 0.45), notes = [[330, 11], [505, 14], [760, 16]];
  return pair(() => {
    const own = notes.map(() => wander(secs, r, 0.08, 0.7));
    return loop(secs, (m) => {
      const o = new Float32Array(m);
      notes.forEach(([f, q], k) => add(o, mul(sweep(pink(m, r), 'bp', (i) => f * 2 ** (0.42 * all(i) + 0.12 * own[k](i)), q), (i) => Math.max(0, 0.4 + 0.55 * all(i) + 0.4 * own[k](i)) ** 2), 2.4 / (1 + k * 0.7)));
      return add(o, mul(filt(pink(m, r), 'lp', 300), (i) => 0.5 + 0.3 * all(i)), 0.45);
    });
  });
}

/** Rain: a wash of drops too many and too far to tell apart, and over it the near ones, each its own. */
function rain(secs, r, { rate, lo, hi, wash, drop }) {
  const ebb = wander(secs, r, 0.1, 0.6);
  return pair(() => {
    const o = loop(secs, (m) => mul(filt(filt(white(m, r), 'hp', lo, 0.5), 'lp', hi, 0.5), (i) => wash * (1 + 0.12 * ebb(i))));
    shower(secs, r, rate, (at, a) => drop(o, at, a, r));
    return o;
  });
}
const RAIN = {
  open: { rate: 420, lo: 700, hi: 5200, wash: 0.085, drop: (o, at, a, r) => tap(o, at, r, between(r, 0.0006, 0.0024), a, pitch(r, 2200, 9000), 500) },
  leaves: {
    rate: 190, lo: 420, hi: 3800, wash: 0.06,
    drop: (o, at, a, r) => { tap(o, at, r, between(r, 0.0008, 0.003), a, pitch(r, 1500, 6500), 350); if (r() < 0.6) ping(o, at, pitch(r, 420, 2100), between(r, 0.002, 0.006), a * 0.4, -0.1); },
  },
  heavy: { rate: 1000, lo: 170, hi: 4300, wash: 0.26, drop: (o, at, a, r) => tap(o, at, r, between(r, 0.0008, 0.003), a * 0.8, pitch(r, 1400, 7000), 300) },
  water: {
    rate: 230, lo: 1800, hi: 7500, wash: 0.035,
    drop: (o, at, a, r) => { tap(o, at, r, 0.0007, a * 0.6, 9000, 1500); if (r() < 0.45) bubble(o, at + len(0.004), pitch(r, 1300, 5200), a * 0.7, 0.15); },
  },
  // from inside a tent: every drop drums on the cloth
  canvas: {
    rate: 130, lo: 150, hi: 1100, wash: 0.07,
    drop: (o, at, a, r) => { ping(o, at, pitch(r, 130, 480), between(r, 0.005, 0.015), a * 0.7, -0.15); tap(o, at, r, between(r, 0.001, 0.003), a * 0.9, pitch(r, 1200, 4200), 200); },
  },
};

// ---------------------------------------------------------------- water
function flow(secs, r, { lo, hi, wash, rate, from, to, stir, bubbles, spots }) {
  const slow = wander(secs, r, 0.1, 0.7), quick = wander(secs, r, 2, 9);
  const o = loop(secs, (m) => mul(filt(filt(pink(m, r), 'hp', lo, 0.6), 'lp', hi, 0.5), (i) => wash * Math.max(0.2, 1 + stir * (0.6 * slow(i) + 0.5 * quick(i)))));
  const b = burble(new Float32Array(o.length), secs, r, rate, from, to, spots);
  return add(o, b, bubbles);
}

/** Water falling: sheets of it landing over and over, never quite steady. */
function falling(secs, r, { lo, hi, spray, splats, deep }) {
  const all = wander(secs, r, 0.3, 2.5), n = len(secs);
  return pair(() => {
    const own = wander(secs, r, 3, 12), o = loop(secs, (m) => {
      const x = mul(filt(filt(pink(m, r), 'hp', lo, 0.6), 'lp', hi, 0.5), (i) => 1 + 0.12 * all(i) + 0.14 * own(i));
      add(x, filt(filt(white(m, r), 'hp', 2500), 'lp', 9000), spray);
      return deep ? add(x, mul(filt(white(m, r), 'lp', 85), (i) => 1 + 0.35 * all(i)), deep) : x;
    });
    for (let k = 0; k < splats * secs; k++) tap(o, r() * n, r, between(r, 0.004, 0.02), 0.5 * near(r, 5), pitch(r, 900, 4500), 200);
    return o;
  });
}

/** The sea from a way off: one long wash after another, run together. */
function surf(secs, r) {
  const sets = wander(secs, r, 0.05, 0.16, 4);
  return pair(() => {
    const own = wander(secs, r, 0.07, 0.22, 5), g = (i) => 0.6 * sets(i) + 0.55 * own(i);
    return loop(secs, (m) => mul(filt(sweep(pink(m, r), 'lp', (i) => 520 * 2 ** (0.8 * g(i)), 0.55), 'hp', 45), (i) => Math.max(0.25, 1 + 0.5 * g(i))));
  });
}

const fade = (o, secs = 0.25) => { const n = Math.min(len(secs), o.length); for (let i = 0; i < n; i++) o[o.length - 1 - i] *= i / n; return o; };

export const BREAK_AT = 1.2;         // s into the sound of a breaker that it breaks
/** A wave breaking: it gathers, topples a stretch at a time, and rushes on in a mass of foam. */
function breaker(r) {
  const secs = 5.6, n = len(secs), falls = Array.from({ length: 5 }, (_, k) => ({ t: BREAK_AT + (k ? between(r, -0.3, 0.75) : 0), a: k ? between(r, 0.3, 0.7) : 1, side: r() }));
  return pair((ear) => {
    const churn = wander(secs, r, 1.5, 7), hit = falls.map((f) => ({ t: f.t, a: f.a * (0.55 + 0.45 * (ear ? f.side : 1 - f.side)) }));
    const e = new Float32Array(Math.ceil(n / 32) + 1), b = new Float32Array(e.length);          // loudness and brightness, every 32 samples
    for (let j = 0; j < e.length; j++) {
      const t = (j * 32) / RATE;
      let s = 0.22 * smooth(0, BREAK_AT, t) ** 2 * Math.exp(-Math.max(0, t - BREAK_AT) / 0.8), c = 0;
      for (const f of hit) if (t > f.t) { const u = t - f.t, x = f.a * smooth(0, 0.2, u); s += x * (0.55 * Math.exp(-u / 0.4) + 0.3 * Math.exp(-u / 1.3)); c += x * Math.exp(-u / 0.75); }
      e[j] = s; b[j] = c;
    }
    const at = (x) => (i) => x[(i / 32) | 0];
    const o = mul(sweep(pink(n, r), 'lp', (i) => 330 + 2300 * Math.min(at(b)(i), 1.4), 0.6), (i) => at(e)(i) * (1 + 0.22 * churn(i)));
    for (const f of hit) { const thud = mul(filt(white(n, r), 'bp', 75, 0.9), (i) => { const u = i / RATE - f.t; return u < 0 ? 0 : smooth(0, 0.03, u) * Math.exp(-u / 0.22); }); add(o, thud, 2 * f.a); }
    add(o, mul(filt(white(n, r), 'hp', 2400), (i) => 0.05 * at(b)(i) * (1 + 0.4 * churn(i))));
    return fade(o, 0.8);
  });
}

/** Water running up the sand as a sheet of foam, and draining back through it. */
function swash(r) {
  const secs = 7, n = len(secs), top = between(r, 1.7, 2.3), back = top + between(r, 1.4, 2);
  return pair(() => {
    const churn = wander(secs, r, 1, 6), T = (i) => i / RATE;
    const o = mul(sweep(white(n, r), 'bp', (i) => 1500 + 2900 * smooth(0, top, T(i)) - 1500 * smooth(top, secs, T(i)), 0.45), (i) => 0.5 * smooth(0, 0.7, T(i)) * Math.exp(-Math.max(0, T(i) - 0.7) / 1.25) * (1 + 0.25 * churn(i)));
    add(o, mul(filt(pink(n, r), 'bp', 620, 0.6), (i) => 0.4 * smooth(0, 0.4, T(i)) * Math.exp(-Math.max(0, T(i) - 0.4) / 0.8)));
    // drawing back: lower, sucking at the sand
    add(o, mul(sweep(pink(n, r), 'bp', (i) => 1500 - 750 * smooth(back - 1, secs, T(i)), 0.8), (i) => 0.33 * smooth(top, back, T(i)) * (1 - smooth(back + 0.3, secs - 0.4, T(i))) * (1 + 0.3 * churn(i))));
    // the foam: bubbles bursting, thousands of them
    for (let k = 0; k < 1700; k++) { const t = 0.3 + (secs - 1) * r() ** 1.5; tap(o, len(t), r, between(r, 0.0004, 0.0012), 0.2 * near(r) * (1 - smooth(3, secs, t)), 11000, 2500); }
    return fade(o, 1);
  });
}

/** A swell meeting rock: a boom in the hollows, the crash of it, and the spray coming down. */
function slam(r) {
  const secs = 4.5, n = len(secs), t0 = 0.35, more = [0, between(r, 0.15, 0.5), between(r, 0.5, 1)], boom = pitch(r, 46, 72);
  return pair(() => {
    const churn = wander(secs, r, 2, 9), e = (i, d) => { let s = 0; for (const [k, m] of more.entries()) { const u = i / RATE - t0 - m; if (u > 0) s += (smooth(0, 0.04, u) * Math.exp(-u / d)) / (1 + k); } return s; };
    const o = mul(sweep(pink(n, r), 'lp', (i) => 260 + 2600 * Math.min(e(i, 0.5), 1), 0.6), (i) => (0.12 * smooth(0, t0, i / RATE) * Math.exp(-i / RATE) + 0.9 * e(i, 0.55)) * (1 + 0.25 * churn(i)));
    add(o, mul(filt(white(n, r), 'bp', boom, 1.6), (i) => 7 * e(i, 0.3)));
    for (let k = 0; k < 900; k++) { const t = t0 + 0.35 + 2.6 * r() ** 1.4; tap(o, len(t), r, between(r, 0.0006, 0.003), 0.3 * near(r) * smooth(t0 + 0.3, t0 + 0.9, t) * (1 - smooth(1.8, 3.6, t)), pitch(r, 2000, 9000), 700); }
    return fade(o, 0.8);
  });
}

// ---------------------------------------------------------------- what there was no good recording of
/** A foot in something made of grains: thousands of them giving way, first under the heel, then the toe.
 *  slow: s the heel takes to sink; f: [low, high] Hz of a grain's scrape; body: the soft thump under it. */
function tread(r, { secs, many, slow, f, body, tau, hiss }) {
  const o = new Float32Array(len(secs)), toe = between(r, 0.1, 0.15), heel = between(r, 0.55, 0.8);
  for (let k = 0; k < many; k++) {
    const late = r() < 0.42, t = 0.008 + (late ? toe : 0) + slow * (r() + r()) * (late ? 0.9 : 0.6), at = len(t);
    tap(o, at, r, between(r, tau[0], tau[1]), (late ? 1 : heel) * near(r, 9), pitch(r, f[0], f[1]) * 1.6, f[0] * 0.7);
  }
  add(o, mul(filt(pink(o.length, r), 'bp', Math.sqrt(f[0] * f[1]), 0.6), (i) => { const t = i / RATE; return hiss * (heel * smooth(0, slow * 0.5, t) * (1 - smooth(slow * 0.6, slow * 1.6, t)) + smooth(toe, toe + slow * 0.6, t) * (1 - smooth(toe + slow * 0.8, toe + slow * 2.2, t))); }));
  if (body) { ping(o, 60, between(r, 70, 95), 0.02, body, -0.2); ping(o, len(toe), between(r, 80, 110), 0.016, body * 0.6, -0.2); }
  return [fade(o, 0.06)];
}
const sandStep = (r) => tread(r, { secs: 0.4, many: 900, slow: 0.075, f: [900, 4200], body: 0.5, tau: [0.0004, 0.0016], hiss: 1.5 });
/** Snow squeaks as well as crunching: its grains catch, and let go many times over, all together. */
function snowStep(r) {
  const [o] = tread(r, { secs: 0.46, many: 420, slow: 0.12, f: [500, 3000], body: 0.4, tau: [0.001, 0.004], hiss: 1.1 });
  let t = 0.03;
  for (let k = 0, gap = between(r, 0.0045, 0.007); t < 0.27; k++) { tap(o, len(t), r, 0.0016, 0.22 * Math.sin(Math.PI * (t - 0.03) / 0.24), pitch(r, 1500, 2600), 600); t += gap * between(r, 0.8, 1.25); gap *= 1.004; }
  return [fade(o, 0.06)];
}
/** A steel drawn down a flint: two or three quick scrapes throwing sparks, then the kindling catching. */
function strike(r) {
  const o = new Float32Array(len(1.5));
  let t = 0.01;
  for (let j = 0, n = 2 + Math.floor(r() * 2); j < n; j++) {
    const last = j === n - 1, d = between(r, 0.05, 0.085), a = last ? 1 : 0.6, x = new Float32Array(len(d + 0.03));
    for (let k = 0; k < 90; k++) tap(x, len(d * (k + r()) / 90), r, 0.0005, a * (0.4 + 0.6 * k / 90), 13000, 2600);
    add(x, mul(filt(white(x.length, r), 'bp', between(r, 4200, 5600), 1.4), (i) => 0.5 * a * smooth(0, 0.01, i / RATE) * (1 - smooth(d * 0.8, d + 0.02, i / RATE))));
    for (let i = 0, at = len(t); i < x.length; i++) o[at + i] += x[i];
    t += d + between(r, 0.12, 0.2);
  }
  add(o, mul(sweep(pink(o.length, r), 'lp', () => 900), (i) => 0.9 * smooth(t - 0.1, t + 0.15, i / RATE) * Math.exp(-Math.max(0, i / RATE - t - 0.1) / 0.25)));
  for (let k = 0; k < 22; k++) tap(o, len(t + 0.8 * r()), r, between(r, 0.0006, 0.002), 0.5 * near(r), 11000, 1300);
  return [fade(o, 0.3)];
}
/** Boots and seat sliding down bare rock. */
const slide = (secs, r) => loop(secs, (m) => {
  const catches = wander(secs, r, 3, 17, 20), o = mul(filt(filt(pink(m, r), 'hp', 280), 'lp', 3600), (i) => Math.max(0.15, 1 + 0.55 * catches(i)));
  for (let k = 0; k < secs * 160; k++) tap(o, Math.floor(r() * (m - 4000)), r, between(r, 0.0006, 0.003), 0.5 * near(r), pitch(r, 1500, 6000), 500);
  return o;
});

// ---------------------------------------------------------------- engines
/** What f makes of a loop, filters and all, with no seam where it comes round: they've been running a whole time round already. */
function round(x, f) { const n = x.length, y = new Float32Array(n * 2); y.set(x); y.set(x, n); return f(y).slice(n); }

/** An engine running steadily: hz times a second a cylinder fires, and the exhaust rings with it.
 *  pipe: [Hz, s, how loud] of each thing that rings; uneven: how unlike one cylinder is to the other; rough: how unlike one
 *  stroke is to the next; puff: the gas itself; air: what it draws in; whine: [times hz, how loud], the gears and belt. */
function motor(secs, r, { hz, pipe, uneven = 0, rough = 0.12, puff = 0.2, air = 0.1, whine = [], hard = 1.2, bubbles = 0 }) {
  const n = len(secs), many = 2 * Math.round((secs * hz) / 2), every = n / many, o = new Float32Array(n);
  for (let k = 0; k < many; k++) {
    const amp = (1 + uneven * (k % 2 ? -1 : 1)) * (1 + rough * (r() * 2 - 1)), at = Math.floor(every * (k + 0.5 + 0.06 * rough * (r() * 2 - 1))) % n;           // (it comes round between two strokes)
    for (const [f, tau, a] of pipe) {                       // (like ping, but every stroke pushes the same way)
      const w = (TAU * f * (1 + 0.02 * rough * (r() * 2 - 1))) / RATE, d = Math.exp(-1 / (tau * RATE)), long = Math.min(Math.ceil(tau * 6 * RATE), n);
      for (let i = 0, j = at, e = amp * a; i < long; i++, j++) { if (j >= n) j -= n; o[j] += e * Math.sin(w * i) * Math.min(1, i / 20); e *= d; }
    }
    tap(o, at, r, Math.min(0.3 / hz, 0.008), puff * amp, 3200, 180);
    if (bubbles) for (let b = 0; b < 3; b++) bubble(o, (at + r() * every) % n, pitch(r, 180, 900), bubbles * near(r) * 3, 0.15);
  }
  const drawn = loop(secs, (m) => filt(filt(pink(m, r), 'hp', 240), 'lp', 2600));
  add(o, mul(drawn, (i) => 0.55 + 0.45 * Math.cos((TAU * i) / every)), air * 4);
  for (const [times, a] of whine) { const f = Math.round(hz * times * secs) / secs, w = wander(secs, r, 0.5, 3), b = TAU * Math.round(secs * 1.5) / n; for (let i = 0; i < n; i++) o[i] += a * (1 + 0.4 * w(i)) * Math.sin((TAU * f * i) / RATE + 2.5 * Math.sin(b * i)); }
  let sum = 0;
  for (const v of o) sum += v * v;
  const g = hard / (2 * Math.sqrt(sum / n));
  return round(o, (x) => filt(filt(mul(x, () => 1).map((v) => Math.tanh(v * g)), 'hp', 38), 'lp', 7500));
}
// the ATV: one big cylinder. The outboard: two small ones, letting go under water
const ATV = { pipe: [[78, 0.018, 0.5], [172, 0.012, 0.85], [390, 0.007, 0.8], [930, 0.0035, 0.55]], uneven: 0.04 };
const BOAT = { pipe: [[108, 0.013, 0.9], [245, 0.008, 0.7], [610, 0.004, 0.3], [1450, 0.002, 0.14]], uneven: 0.16 };
/** How fast each of their loops fires (Hz), from ticking over to nearly flat out: motors.js goes between them. */
export const FIRES = { atv: [12.5, 28, 56], boat: [14, 38, 80] };

/** An electric starter turning the engine over until it catches. */
function starter(r) {
  const secs = 0.62, o = new Float32Array(len(secs)), hz = between(r, 9, 11);
  let ph = 0;
  for (let i = 0; i < o.length; i++) { const t = i / RATE, load = Math.abs(Math.sin(Math.PI * hz * t)), up = smooth(0, 0.06, t) * (1 - smooth(0.47, 0.56, t)); ph += (TAU * (330 - 90 * load)) / RATE; o[i] = up * (0.35 * Math.sin(ph) + 0.2 * Math.sin(2.02 * ph) + 0.12 * Math.sin(5 * ph)) * (0.5 + 0.5 * load); }
  add(o, mul(filt(pink(o.length, r), 'bp', 1300, 0.6), (i) => { const t = i / RATE; return 0.8 * smooth(0, 0.04, t) * (1 - smooth(0.46, 0.56, t)) * (0.3 + 0.7 * Math.abs(Math.sin(Math.PI * hz * t))); }));
  tap(o, 100, r, 0.004, 0.7, 3500, 300);
  for (const t of [0.44, 0.5]) { ping(o, len(t), 82, 0.03, 0.8); tap(o, len(t), r, 0.012, 0.5, 2200, 100); }
  return [fade(o, 0.06)];
}
/** A cord pulled: the ratchet spinning up, the engine coughing, the cord running back. */
function cord(r) {
  const secs = 0.85, o = new Float32Array(len(secs));
  for (let t = 0.02, k = 0; t < 0.33; k++) { tap(o, len(t), r, 0.0014, 0.3 + 0.5 * smooth(0, 0.25, t), 6500, 700); t += 0.021 - 0.013 * smooth(0, 0.22, t); }
  add(o, mul(sweep(pink(o.length, r), 'bp', (i) => 700 + 1900 * smooth(0, 0.3, i / RATE), 0.8), (i) => 1.1 * smooth(0, 0.2, i / RATE) * (1 - smooth(0.28, 0.38, i / RATE))));
  for (const t of [0.2, 0.31, 0.39]) { ping(o, len(t), between(r, 95, 125), 0.022, 0.8); tap(o, len(t), r, 0.01, 0.5, 2400, 120); }
  for (let t = 0.46; t < 0.74; t += 0.017) tap(o, len(t), r, 0.001, 0.13, 7000, 1500);
  return [fade(o, 0.08)];
}
/** Knobbly tires rolling over earth, and flinging bits of it up under the fenders. */
const tires = (secs, r) => loop(secs, (m) => {
  const w = wander(secs, r, 1, 9, 12), o = mul(filt(filt(pink(m, r), 'hp', 60), 'lp', 900), (i) => 1.6 * Math.max(0.3, 1 + 0.4 * w(i)));
  for (let k = 0; k < secs * 230; k++) tap(o, Math.floor(r() * (m - 4000)), r, between(r, 0.001, 0.005), 0.5 * near(r), pitch(r, 700, 4000), 180);
  return o;
});
/** Locked or sliding tires tearing at the ground. */
const skid = (secs, r) => loop(secs, (m) => {
  const w = wander(secs, r, 4, 23, 20), o = mul(filt(filt(pink(m, r), 'hp', 260), 'lp', 3000), (i) => 1.7 * Math.max(0.25, 1 + 0.5 * w(i)));
  for (let k = 0; k < secs * 520; k++) tap(o, Math.floor(r() * (m - 4000)), r, between(r, 0.0008, 0.004), 0.6 * near(r), pitch(r, 1200, 6500), 350);
  return o;
});
/** Springs, racks and levers shaken all at once. */
function clank(r) {
  const o = new Float32Array(len(0.5));
  for (let k = 0, m = 4 + Math.floor(r() * 3); k < m; k++) {
    const at = len(0.004 + 0.15 * (k / m) ** 1.2 + 0.012 * r()), a = 0.8 * 0.72 ** k, f = pitch(r, 300, 620);
    for (const [q, b] of [[1, 1], [2.32, 0.7], [4.25, 0.45], [6.63, 0.2]]) ping(o, at, f * q * between(r, 0.98, 1.02), between(r, 0.018, 0.045) / Math.sqrt(q), a * b);
    tap(o, at, r, 0.003, a, 5000, 400);
  }
  return [fade(o, 0.1)];
}

// ---------------------------------------------------------------- fishing
/** A reel's clicks, `rate` a second: a pawl dropping off one tooth after another. hard: how bright each is. */
function clicks(secs, r, rate, hard, body) {
  const o = new Float32Array(len(secs)), n = Math.round(secs * rate), slow = wander(secs, r, 0.5, 3);
  for (let k = 0; k < n; k++) {
    const at = Math.floor((k / n) * o.length + between(r, 0, 0.0012) * RATE), a = (0.75 + 0.25 * r()) * (1 + 0.15 * slow(at));
    tap(o, at, r, 0.0007, 0.9 * a, 5200 * hard, 900);
    ping(o, at, body * between(r, 0.97, 1.03), 0.0035, 0.35 * a); ping(o, at, body * 2.7, 0.0018, 0.2 * a * hard);
  }
  return o;
}
/** Line singing under strain: a thin note with the wind in it, wavering. */
const taut = (secs, r) => loop(secs, (m) => {
  const w = wander(secs, r, 3, 11), v = wander(secs, r, 0.5, 2), o = filt(filt(pink(m, r), 'bp', 940, 16), 'bp', 940, 8);
  mul(o, (i) => 6 * (1 + 0.3 * w(i)));
  add(o, mul(filt(filt(pink(m, r), 'bp', 1890, 20), 'bp', 1890, 8), (i) => 3 * (1 + 0.3 * v(i))));
  return add(o, filt(filt(pink(m, r), 'bp', 420, 2), 'hp', 250), 0.12);
});
/** Something small dropping into still water: the slap, and the bubble it takes down with it. */
function plop(r) {
  const o = new Float32Array(len(0.35)), f = pitch(r, 420, 640);
  tap(o, 40, r, 0.004, 0.5, 3500, 250);
  bubble(o, len(0.018), f, 1, 0.35); bubble(o, len(between(r, 0.05, 0.08)), f * between(r, 1.5, 2), 0.35, 0.3);
  return [fade(o, 0.05)];
}
/** Line running off the reel as the float flies: quick at first, then slowing. */
function whirr(r) {
  const o = new Float32Array(len(0.9));
  for (let t = 0.004, gap = 0.0062; t < 0.8; t += gap) { tap(o, len(t), r, 0.0008, 0.6 * (1 - t / 0.85), 4200, 800); ping(o, len(t), 1500, 0.002, 0.2 * (1 - t / 0.85)); gap *= 1.011; }
  add(o, mul(filt(pink(o.length, r), 'bp', 2600, 0.8), (i) => 0.35 * smooth(0, 0.05, i / RATE) * (1 - smooth(0.2, 0.8, i / RATE))));
  return [fade(o, 0.1)];
}
/** The line parting. */
function twang(r) {
  const o = new Float32Array(len(0.6)), f = between(r, 300, 360);
  tap(o, 20, r, 0.0012, 1, 9000, 700);
  for (const [k, a, t] of [[1, 0.55, 0.07], [2.01, 0.35, 0.05], [3.03, 0.2, 0.03]]) ping(o, 30, f * k, t, a, -0.12);
  return [fade(o, 0.1)];
}

// ---------------------------------------------------------------- supper
/** Fat frying: a thick, close patter of tiny pops over a soft hiss, with a few that jump out. */
function fry(secs, r) {
  const n = len(secs), o = loop(secs, (m) => { const g = wander(m / RATE, r, 0.8, 7); return mul(filt(filt(white(m, r), 'hp', 3200), 'lp', 8800), (i) => 0.035 * (1 + 0.45 * g(i))); });
  shower(secs, r, 210, (at, loud) => tap(o, at, r, between(r, 0.0006, 0.0025), 0.5 * loud, 8500, 1500));
  shower(secs, r, 7, (at, loud) => { tap(o, at, r, 0.004, 0.55 * loud, 5200, 700); ping(o, at, pitch(r, 700, 1700), 0.004, 0.2 * loud); });
  return o.length === n ? o : o.slice(0, n);
}
/** A drop of fat falls in the flames: a crack, and a hiss that flares and dies. */
function spit(r) {
  const T = between(r, 0.12, 0.3), o = mul(filt(filt(white(len(0.9), r), 'hp', 1900), 'lp', 8200), (i) => { const t = i / RATE; return 0.5 * smooth(0, 0.02, t) * Math.exp(-t / T); });
  tap(o, 30, r, 0.0015, 0.9, 9000, 900);
  for (let k = 0; k < 9; k++) tap(o, len(0.03 + 0.4 * r() ** 1.5), r, between(r, 0.0008, 0.003), between(r, 0.15, 0.6), 7500, 1100);
  return [fade(o, 0.2)];
}
/** Teeth through crisp skin: a quick run of little cracks, and something softer under them. */
function bite(r) {
  const o = new Float32Array(len(0.32));
  for (let k = 0, t = 0.006; k < 15 && t < 0.13; k++, t += between(r, 0.003, 0.013)) tap(o, len(t), r, between(r, 0.0012, 0.004), between(r, 0.25, 1) * (1 - t * 4), 4800, 500);
  add(o, mul(filt(filt(pink(o.length, r), 'lp', 850), 'hp', 130), (i) => 0.55 * smooth(0, 0.02, i / RATE) * Math.exp(-(i / RATE) / 0.05)));
  return [fade(o, 0.08)];
}
/** One close of the jaw, mouth shut: soft and dull, with a crackle left in it. */
function chew(r) {
  const T = between(r, 0.035, 0.05), o = mul(filt(filt(pink(len(0.3), r), 'lp', 720), 'hp', 110), (i) => { const t = i / RATE; return smooth(0, 0.045, t) * Math.exp(-Math.max(t - 0.045, 0) / T); });
  for (let k = 0; k < 5; k++) tap(o, len(between(r, 0.02, 0.11)), r, 0.0022, between(r, 0.02, 0.09), 2300, 350);
  return [fade(o, 0.08)];
}

// ---------------------------------------------------------------- animals
/** A deer's alarm: breath blown hard through the nose. It bursts out, and what follows is rougher and duller, with a little whistle in it. */
function snort(r) {
  const T = between(r, 0.09, 0.14), n = len(0.75), shape = (i) => { const t = i / RATE; return smooth(0, 0.012, t) * (Math.exp(-t / 0.03) * 0.8 + Math.exp(-t / T)) * smooth(0.7, 0.4, t); };
  const flap = between(r, 46, 62), f = between(r, 1500, 1900), o = mul(sweep(white(n, r), 'bp', (i) => f * (0.62 + 0.75 * Math.exp(-(i / RATE) / 0.12)), 0.9), (i) => shape(i) * (0.8 + 0.2 * Math.sin((TAU * flap * i) / RATE)));
  add(o, mul(filt(filt(white(n, r), 'hp', 2600), 'lp', 7500), shape), 0.28);
  add(o, mul(filt(pink(n, r), 'lp', 420), shape), 0.5);
  let ph = 0;
  for (let i = 0; i < n; i++) { ph += (TAU * f * (1.25 - 0.35 * smooth(0, 0.3, i / RATE))) / RATE; o[i] += 0.05 * shape(i) * Math.sin(ph); }
  return [fade(o, 0.1)];
}

/** A seal comes up and breathes: blown out through the nose in one puff, wet at the start, and a softer breath in. */
function puff(r) {
  const n = len(1.1), out = between(r, 0.16, 0.24), f = between(r, 820, 1100), flap = between(r, 38, 55);
  const blow = (t) => smooth(0, 0.02, t) * Math.exp(-Math.max(t - 0.05, 0) / out), draw = (t) => 0.32 * smooth(0.42, 0.56, t) * (1 - smooth(0.66, 0.92, t));
  const o = mul(sweep(white(n, r), 'bp', (i) => f * (0.8 + 0.6 * Math.exp(-(i / RATE) / 0.1) + 0.35 * smooth(0.4, 0.6, i / RATE)), 0.7), (i) => { const t = i / RATE; return blow(t) * (1 - 0.35 * Math.exp(-t / 0.09) * (0.5 + 0.5 * Math.sin(TAU * flap * t))) + draw(t); });
  add(o, mul(filt(pink(n, r), 'lp', 500), (i) => blow(i / RATE)), 0.45);
  add(o, mul(filt(filt(white(n, r), 'hp', 2400), 'lp', 6500), (i) => blow(i / RATE)), 0.14);
  return [fade(filt(o, 'hp', 90), 0.1)];
}

/** What seals have to say to one another on the beach, which isn't much: a grunt, deep in the throat, or a longer rumbling one like a belch. */
function grunt(r, k) {
  const long = k % 3 === 2, T = long ? between(r, 0.7, 1.0) : between(r, 0.24, 0.4), o = new Float32Array(len(T + 0.4)), f0 = between(r, 84, 118);
  voiced(o, 0.01, T, r, {
    hz: (t) => f0 * (1.12 - 0.3 * (t / T) + 0.08 * Math.sin((Math.PI * t) / T)), buzz: long ? 0.8 : 0.6, buzzAt: between(r, 22, 34), breath: 0.35,
    tone: (f) => 0.9 * hump(f, 330, 190) + 0.5 * hump(f, 760, 240) + 0.18 * hump(f, 1500, 420) + 0.3 * hump(f, 120, 90),
    loud: (u) => smooth(0, 0.12, u) * (1 - smooth(0.6, 1, u)),
  });
  return [fade(filt(o, 'hp', 60), 0.08)];
}

/** A Steller sea lion roars: no bark, as other sea lions have, but a long, low, rough bellow with a rattle in it, that swells as its mouth opens and dies away in its throat.
 *  Bulls' are these played lower, young ones' higher. */
function bellow(r, k) {
  const T = between(r, 1.25, 1.9), o = new Float32Array(len(T + 0.7)), f0 = between(r, 88, 112), beat = between(r, 23, 31), top = between(r, 0.32, 0.5), open = (u) => smooth(0, 0.28, u) * (1 - smooth(0.62, 1, u));
  const loud = (u) => smooth(0, 0.16, u) * (1 - smooth(0.6, 1, u)) * (0.86 + 0.14 * Math.sin(5 * u + k));
  voiced(o, 0.02, T, r, {
    hz: (t) => f0 * (0.84 + 0.26 * Math.sin(Math.PI * Math.min(t / T / (2 * top), 1)) - 0.14 * smooth(0.6, 1, t / T)), buzz: 0.82, buzzAt: beat, breath: 0.5,
    tone: (f) => 0.8 * hump(f, 300, 170) + 0.75 * hump(f, 620, 230) + 0.36 * hump(f, 1150, 330) + 0.2 * hump(f, 1900, 500) + 0.25 * hump(f, 130, 90), loud,
  });
  // the breath that tears through it, opening with the mouth
  let ph = 0;
  add(o, mul(sweep(pink(o.length, r), 'bp', (i) => 380 + 520 * open(Math.max(i / RATE - 0.02, 0) / T), 0.9), (i) => { const t = i / RATE - 0.02, u = t / T; ph += (TAU * beat * (1 + 0.12 * Math.sin(7 * t))) / RATE; return t < 0 || u > 1 ? 0 : 1.5 * loud(u) * (0.45 + 0.55 * Math.sin(ph) ** 2); }));
  return [fade(filt(filt(o, 'hp', 48), 'lp', 4200), 0.12)];
}

/** ... and growls at one that lies too close: short, wet and grudging, or two run together. */
function grouch(r, k) {
  const o = new Float32Array(len(1.5)), f0 = between(r, 92, 120), mouth = between(r, 0.92, 1.08);
  for (const [at, T, g] of k % 2 ? [[0.01, between(r, 0.3, 0.42), 0.8], [between(r, 0.46, 0.56), between(r, 0.4, 0.6), 1]] : [[0.01, between(r, 0.55, 0.9), 1]]) voiced(o, at, T, r, {
    hz: (t) => f0 * (1.06 - 0.22 * (t / T)), buzz: 0.88, buzzAt: between(r, 26, 38), breath: 0.6,
    tone: (f) => 0.9 * hump(f, 270 * mouth, 150) + 0.5 * hump(f, 560 * mouth, 190) + 0.2 * hump(f, 1300, 380), loud: (u) => g * smooth(0, 0.14, u) * (1 - smooth(0.55, 1, u)),
  });
  return [fade(filt(o, 'hp', 55), 0.08)];
}

/** A humpback breathes: some hundreds of liters of air out in under a second, a deep hollow rush with spray in it; then a longer, sighing breath in. */
function spout(r) {
  const n = len(3.4), out = between(r, 0.34, 0.46), f = between(r, 0.9, 1.1), at = out + between(r, 0.62, 0.8), T = between(r, 0.8, 1.05), wob = between(r, 5, 9);
  const blow = (t) => smooth(0, 0.035, t) * Math.exp(-Math.max(t - 0.16, 0) / out), draw = (t) => smooth(at, at + 0.22, t) * (1 - smooth(at + T * 0.6, at + T, t));
  const o = mul(sweep(white(n, r), 'bp', (i) => f * (340 + 520 * Math.exp(-(i / RATE) / 0.22)), 0.8), (i) => blow(i / RATE));            // the rush of it
  add(o, mul(filt(pink(n, r), 'lp', 260), (i) => blow(i / RATE)), 1.1);                                                                  // so big a chest
  add(o, mul(filt(filt(white(n, r), 'hp', 1500), 'lp', 5200), (i) => { const t = i / RATE; return blow(t) * (0.75 + 0.25 * Math.sin(TAU * 31 * t + 3 * Math.sin(wob * t))); }), 0.17);       // wet
  add(o, mul(filt(filt(white(n, r), 'hp', 2600), 'lp', 8000), (i) => { const t = i / RATE; return smooth(0.3, 0.8, t) * Math.exp(-Math.max(t - 0.8, 0) / 0.55); }), 0.035);                 // the mist falling
  add(o, mul(sweep(white(n, r), 'bp', (i) => f * (300 + 210 * smooth(at, at + T, i / RATE)), 2.6), (i) => draw(i / RATE)), 0.5);
  return [fade(filt(o, 'hp', 45), 0.2)];
}

/** A brown bear huffs: a deep breath blown out hard through the nose and mouth, with the chest behind it; now and then a second one after it. No growl in it: he's uneasy, not angry. */
function whoof(r, k) {
  const two = k % 3 === 2, n = len(two ? 1.35 : 0.85), o = new Float32Array(n);
  const one = (at, g) => {
    const f = between(r, 430, 560), out = between(r, 0.1, 0.15), blow = (i) => { const t = i / RATE - at; return t < 0 ? 0 : g * smooth(0, 0.022, t) * Math.exp(-Math.max(t - 0.07, 0) / out); };
    add(o, mul(sweep(white(n, r), 'bp', (i) => f * (0.8 + 0.9 * Math.exp(-Math.max(i / RATE - at, 0) / 0.09)), 0.75), blow));
    add(o, mul(filt(pink(n, r), 'lp', 300), blow), 1.1);
    add(o, mul(filt(filt(white(n, r), 'hp', 1900), 'lp', 5200), blow), 0.12);
  };
  one(0, 1); if (two) one(between(r, 0.5, 0.62), 0.7);
  return [fade(filt(o, 'hp', 55), 0.12)];
}
/** ... and tries the air: four to six short sniffs, in through a wide wet nose, and a breath let go. */
function snuffle(r) {
  const many = 4 + Math.floor(r() * 3), step = between(r, 0.19, 0.25), n = len(many * step + 1.1), o = new Float32Array(n), end = many * step + 0.12;
  const one = (at, g, f, long) => { const e = (i) => { const u = (i / RATE - at) / long; return u < 0 || u > 1 ? 0 : g * Math.sin(Math.PI * u) ** 1.4; }; add(o, mul(sweep(white(n, r), 'bp', (i) => f * (0.85 + 0.5 * Math.min(Math.max((i / RATE - at) / long, 0), 1)), 1.6), e)); add(o, mul(filt(filt(white(n, r), 'hp', 2500), 'lp', 6500), e), 0.16); };
  for (let k = 0; k < many; k++) one(k * step + between(r, 0, 0.03), between(r, 0.6, 1), between(r, 900, 1250), between(r, 0.1, 0.14));
  const go = (i) => { const t = i / RATE - end; return t < 0 ? 0 : 0.55 * smooth(0, 0.1, t) * Math.exp(-Math.max(t - 0.12, 0) / 0.2); };
  add(o, mul(filt(pink(n, r), 'bp', 480, 0.6), go), 1.6);
  return [fade(filt(o, 'hp', 120), 0.1)];
}

/** An orca breathes: a hard, short "kwoof" that starts all at once, and a quick breath in right after it. */
function kwoof(r) {
  const n = len(1.9), out = between(r, 0.13, 0.18), f = between(r, 0.92, 1.08), at = out + between(r, 0.3, 0.38), T = between(r, 0.38, 0.5);
  const blow = (t) => smooth(0, 0.012, t) * Math.exp(-Math.max(t - 0.07, 0) / out), draw = (t) => smooth(at, at + 0.1, t) * (1 - smooth(at + T * 0.55, at + T, t));
  const o = mul(sweep(white(n, r), 'bp', (i) => f * (560 + 980 * Math.exp(-(i / RATE) / 0.10)), 0.8), (i) => blow(i / RATE));            // the rush of it
  add(o, mul(filt(pink(n, r), 'lp', 420), (i) => blow(i / RATE)), 0.8);
  add(o, mul(filt(filt(white(n, r), 'hp', 2200), 'lp', 7500), (i) => { const t = i / RATE; return blow(t) * (0.72 + 0.28 * Math.sin(TAU * 43 * t)); }), 0.22);       // wet
  add(o, mul(filt(filt(white(n, r), 'hp', 3000), 'lp', 8500), (i) => { const t = i / RATE; return smooth(0.15, 0.4, t) * Math.exp(-Math.max(t - 0.4, 0) / 0.3); }), 0.025);                 // the mist falling
  add(o, mul(sweep(white(n, r), 'bp', (i) => f * (620 + 420 * smooth(at, at + T, i / RATE)), 2.2), (i) => draw(i / RATE)), 0.36);
  return [fade(filt(o, 'hp', 70), 0.12)];
}

/** Tons of it coming down flat on the water: a crack, a boom under it, and the spray raining back. Played higher for a flipper, much lower for the whole whale. */
function smack(r) {
  const n = len(3.6), hz = between(r, 62, 76), tail = between(r, 0.5, 0.75);
  const o = mul(filt(white(n, r), 'lp', 3400), (i) => { const t = i / RATE; return smooth(0, 0.003, t) * Math.exp(-t / 0.045); });
  add(o, mul(filt(pink(n, r), 'lp', 420), (i) => { const t = i / RATE; return smooth(0, 0.01, t) * Math.exp(-t / 0.2); }), 1.5);
  let ph = 0; for (let i = 0; i < n; i++) { const t = i / RATE; ph += (TAU * hz * (0.75 + 0.5 * Math.exp(-t / 0.08))) / RATE; o[i] += 0.75 * smooth(0, 0.008, t) * Math.exp(-t / 0.17) * Math.sin(ph); }
  const patter = filt(filt(white(n, r), 'hp', 700), 'lp', 5200);
  let g = 0; add(o, mul(patter, (i) => { const t = i / RATE; if (i % 900 === 0) g = between(r, 0.55, 1); return g * smooth(0.02, 0.4, t) * Math.exp(-Math.max(t - 0.4, 0) / tail); }), 0.26);
  return [fade(filt(o, 'hp', 32), 0.25)];
}

/** A bald eagle: not the scream the films give it, but a thin, high chatter. A few notes apart, then a run of them, falling and hurrying, that gives out.
 *  They come when its bill opens (the call in blender/eagle_moves.py: 21 to its 4 s, from the third to the eighteenth). */
function chatter(r) {
  const o = new Float32Array(len(3.9)), voice = between(r, 0.94, 1.07), skips = r() < 0.5 ? [3, 5] : [3];
  for (let k = 2; k < 18; k++) {
    if (skips.includes(k)) continue;
    const run = smooth(5, 8, k), t0 = ((k + 0.25) / 21) * 4 - 0.055 + between(r, -0.008, 0.008), T = (0.125 - 0.035 * run) * between(r, 0.9, 1.1), f = voice * (2550 + 620 * smooth(2, 7, k) - 900 * smooth(8, 17, k)) * between(r, 0.98, 1.02);
    const loud = (0.6 + 0.4 * smooth(2, 7, k)) * (1 - 0.65 * smooth(12, 18, k)), n = len(T), at = len(t0), crack = between(r, 60, 90);
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const u = i / n, hz = f * (0.80 + 0.30 * Math.sin(Math.PI * Math.min(u * 1.25, 1)) - 0.16 * smooth(0.6, 1, u)) + crack * Math.sin((TAU * 95 * i) / RATE);
      ph += (TAU * hz) / RATE;
      const e = smooth(0, 0.14, u) * (1 - smooth(0.55, 1, u)) * loud;
      o[at + i] += e * (Math.sin(ph) + 0.30 * Math.sin(2 * ph + 0.6) + 0.13 * Math.sin(3 * ph) + 0.05 * (r() * 2 - 1));
    }
  }
  return [fade(filt(o, 'hp', 900), 0.1)];
}

/** What a voice makes at pitch hz(t), t s in: its overtones up to 9 kHz, each as loud as tone(frequency) has it, with rough(t) of a rattle in it. */
function voiced(o, at, T, r, { hz, tone, loud, buzz = 0, buzzAt = 80, breath = 0 }) {
  const n = len(T), a0 = len(at), most = 24, hiss = breath ? filt(white(n, r), 'bp', 1900, 0.8) : null;
  let ph = 0, wander = 0, rattle = 0;
  const gains = new Float32Array(most + 1);
  for (let i = 0; i < n && a0 + i < o.length; i++) {
    const t = i / RATE, f = hz(t) * (1 + wander);
    wander = wander * 0.9985 + (r() - 0.5) * 0.0016;
    if (i % 64 === 0) for (let k = 1; k <= most; k++) gains[k] = k * f < 9000 ? tone(k * f, k) : 0;
    ph += (TAU * f) / RATE; rattle += (TAU * buzzAt * (1 + 6 * wander)) / RATE;
    let v = 0;
    for (let k = 1; k <= most; k++) if (gains[k] > 0.002) v += gains[k] * Math.sin(k * ph + k * k * 0.7);
    o[a0 + i] += loud(t / T) * (v * (1 - buzz * (0.5 + 0.5 * Math.sin(rattle)) ** 2) + (hiss ? breath * hiss[i] : 0));
  }
}
const hump = (f, at, wide) => Math.exp(-(((f - at) / wide) ** 2));

/** One croak of a raven's, from deep in its throat: hoarse, and falling at the end. */
function croaked(o, at, r, voice, T, g) {
  const f0 = 235 * voice, mouth = between(r, 0.94, 1.06);
  voiced(o, at, T, r, {
    hz: (t) => f0 * (0.86 + 0.24 * Math.sin(Math.PI * Math.min((t / T) * 1.15, 1)) - 0.12 * smooth(0.6, 1, t / T)), buzz: 0.72, buzzAt: between(r, 72, 90), breath: 0.55,
    tone: (f) => 0.9 * hump(f, 1050 * mouth, 420) + 0.55 * hump(f, 1750 * mouth, 380) + 0.22 * hump(f, 2900, 700) + 0.16 * hump(f, 420, 260),
    loud: (u) => g * smooth(0, 0.10, u) * (1 - smooth(0.62, 1, u)) * (0.85 + 0.15 * Math.sin(9 * u)),
  });
}
/** Three to a time, as its bill opens (the call in blender/raven.py); or, on the wing, one or two. */
function croaks(r) {
  const o = new Float32Array(len(2.5)), voice = between(r, 0.92, 1.08);
  [0.14, 0.38, 0.62].forEach((u, k) => croaked(o, u * 3 + 0.05 + between(r, -0.01, 0.01), r, voice, between(r, 0.34, 0.42), [0.9, 1, 0.85][k]));
  return [fade(filt(o, 'hp', 220), 0.08)];
}
function croak(r, k) {
  const o = new Float32Array(len(1.1)), voice = between(r, 0.92, 1.12);
  croaked(o, 0.01, r, voice, between(r, 0.26, 0.36), 1);
  if (k % 2) croaked(o, between(r, 0.42, 0.5), r, voice * 0.97, between(r, 0.24, 0.32), 0.85);
  return [fade(filt(o, 'hp', 220), 0.08)];
}
/** Its knock, as of water dropping in a barrel: two hollow notes, the second lower, twice over (the tok in blender/raven.py). */
function tok(r) {
  const o = new Float32Array(len(1.9)), v = between(r, 0.92, 1.1);
  for (const u of [0.22, 0.52]) for (const [late, f, g] of [[0, 960, 1], [0.105, 690, 0.8]]) {
    const at = u * 2.4 + 0.04 + late, n = len(0.16), a0 = len(at);
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / RATE, hz = f * v * (1 + 0.45 * Math.exp(-t / 0.007) - 0.10 * smooth(0, 0.1, t)), e = g * smooth(0, 0.003, t) * Math.exp(-t / 0.030);
      ph += (TAU * hz) / RATE;
      o[a0 + i] += e * (Math.sin(ph) + 0.28 * Math.sin(2 * ph) + 0.12 * Math.sin(3.02 * ph)) + 0.25 * g * Math.exp(-t / 0.0025) * (r() * 2 - 1);
    }
  }
  return [fade(filt(o, 'lp', 5200), 0.08)];
}

/** One note of a gull's: up, over, and down, bright and a little cracked. */
function mewed(o, at, r, f, T, g, bend = 0.3) {
  voiced(o, at, T, r, {
    hz: (t) => { const u = t / T; return f * (1 - bend * 0.55 + bend * Math.sin(Math.PI * Math.min(u * 1.5 + 0.08, 1) ** 0.8) - bend * 0.7 * smooth(0.55, 1, u)); }, buzz: 0.22, buzzAt: between(r, 48, 66), breath: 0.10,
    tone: (f1, k) => 0.35 * hump(f1, 900, 420) + 0.95 * hump(f1, 2300, 800) + 0.55 * hump(f1, 3500, 800) + (k === 1 ? 0.25 : 0),
    loud: (u) => g * smooth(0, 0.09, u) * (1 - smooth(0.68, 1, u)),
  });
}
/** The long call: low and drawn out with its head down, then loud ones flung out as it comes up, quicker and quicker (the call in blender/gull.py: 13 notes to its 4 s). */
function longCall(r) {
  const o = new Float32Array(len(4)), v = between(r, 0.92, 1.08);
  for (let k = 1; k < 11; k++) {
    const at = ((k + 0.25) / 13) * 4 - 0.11, up = smooth(1.5, 4.5, k), T = k < 3 ? 0.27 : 0.235 - 0.05 * smooth(4, 10, k);
    mewed(o, at + between(r, -0.008, 0.008), r, v * (620 + 330 * up - 90 * smooth(7, 11, k)) * between(r, 0.98, 1.02), T, (0.45 + 0.55 * up) * (1 - 0.35 * smooth(7, 11, k)), 0.26 + 0.1 * up);
  }
  return [fade(filt(o, 'hp', 480), 0.1)];
}
/** A single cry, as they give on the wing. */
function mew(r, k) {
  const o = new Float32Array(len(1.1)), v = between(r, 0.88, 1.12);
  mewed(o, 0.01, r, v * 860, between(r, 0.34, 0.52), 1, between(r, 0.28, 0.42));
  if (k % 3 === 2) mewed(o, 0.56, r, v * 800, 0.3, 0.7, 0.3);
  return [fade(filt(o, 'hp', 480), 0.1)];
}
/** Uneasy: a few short low ones, one after another. */
function kek(r) {
  const o = new Float32Array(len(1)), v = between(r, 0.9, 1.1), n = 3 + Math.floor(r() * 2);
  for (let k = 0; k < n; k++) mewed(o, 0.01 + k * between(r, 0.15, 0.18), r, v * 560 * (1 - 0.03 * k), 0.09, 1 - 0.12 * k, 0.25);
  return [fade(filt(o, 'hp', 380), 0.1)];
}

/** Hundreds of gulls at once, some way off (herringSpawn.js): a couple of dozen cries, thrown together over and over at all pitches, most of them far
 *  back and a few near. rate: how many a second. */
function gullery(secs, r, rate = 17) {
  const cries = [...Array.from({ length: 16 }, (_, k) => mew(r, k)[0]), ...Array.from({ length: 5 }, () => kek(r)[0]), ...Array.from({ length: 5 }, () => longCall(r)[0])];
  const n = len(secs), out = pair(() => new Float32Array(n)), dull = pair(() => new Float32Array(n)), busy = wander(secs, r, 0.1, 0.4);
  for (let k = 0; k < secs * rate; k++) {
    const at = Math.floor(r() * n);
    if (r() > 0.72 + 0.28 * busy(at)) continue;                    // (it comes and goes)
    const q = r(), c = cries[q < 0.72 ? Math.floor(r() * 16) : q < 0.84 ? 16 + Math.floor(r() * 5) : 21 + Math.floor(r() * 5)], v = between(r, 0.84, 1.16), g = near(r, 7), side = r(), to = g < 0.3 ? dull : out;
    for (let i = 0, m = Math.floor(c.length / v) - 2; i < m; i++) {
      const u = i * v, j = u | 0, x = (c[j] + (c[j + 1] - c[j]) * (u - j)) * g, a = (at + i) % n;
      to[0][a] += x * Math.sqrt(1 - side); to[1][a] += x * Math.sqrt(side);
    }
  }
  // the far ones have lost their edge, and run together
  return out.map((o, k) => { const far = dull[k], d = len(0.09), was = far.slice(); for (let i = 0; i < n; i++) far[i] += 0.5 * was[(i - d + n) % n] + 0.3 * was[(i - 2.7 * d + 2 * n | 0) % n]; return add(o, round2(far, 2600)); });
}
/** Dulled above hz, going round a loop without a seam. */
function round2(x, hz) { const lead = len(0.05), y = new Float32Array(x.length + lead); y.set(x.subarray(x.length - lead)); y.set(x, lead); return filt(y, 'lp', hz).slice(lead); }
/** Thousands of small fish at the top of the water: a crisp, quick patter that runs over it in flurries, like a shower that never quite falls. */
function patter(secs, r) {
  return pair(() => {
    const o = new Float32Array(len(secs)), runs = wander(secs, r, 0.25, 1.6), other = wander(secs, r, 0.8, 3);
    shower(secs, r, 330, (at, g) => { const w = clamp01(0.42 + 0.5 * runs(at) + 0.25 * other(at)); if (r() < w) tap(o, at, r, between(r, 0.0012, 0.004), g * (0.4 + 0.6 * w), pitch(r, 2600, 8000), 700); });
    shower(secs, r, 70, (at, g) => { if (r() < clamp01(0.4 + 0.6 * runs(at))) bubble(o, at, pitch(r, 900, 3200), 0.45 * g, between(r, 0.05, 0.3)); });
    return o;
  });
}
const clamp01 = (x) => Math.min(Math.max(x, 0), 1);

// ---------------------------------------------------------------- the small birds
/** A whistled note from `at`, T s long: hz(u) its pitch and loud(u) how loud, u being 0..1 through it; second: how much of the octave over it. */
function whistle(o, at, T, hz, loud, second = 0.06) {
  const n = len(T), a0 = len(at);
  let ph = 0;
  for (let i = 0; i < n && a0 + i < o.length; i++) { const u = i / n; ph += (TAU * hz(u)) / RATE; o[a0 + i] += loud(u) * (Math.sin(ph) + second * Math.sin(2 * ph + 0.5)); }
}
const swell = (u, on = 0.15, off = 0.4) => smooth(0, on, u) * (1 - smooth(1 - off, 1, u));

/** The varied thrush: one long note, on one pitch, a whistle and a hum at once, coming out of nowhere and going again. Each time another pitch. (The sing in blender/songbirds.py.) */
function longNote(r, k) {
  const T = between(r, 1.6, 1.85), o = new Float32Array(len(T + 0.1)), f = [2750, 3900, 3150, 4400, 2350, 3500][k % 6] * between(r, 0.98, 1.02), buzz = between(r, 95, 135), deep = [0.75, 0.35, 0.85, 0.5, 0.9, 0.2][k % 6], drift = between(r, -0.008, 0.006);
  let shake = 0;
  whistle(o, 0, T, (u) => f * (1 + drift * u), (u) => { shake += (TAU * buzz) / RATE; return swell(u, 0.22, 0.34) * (1 - deep * (0.5 + 0.5 * Math.sin(shake)) ** 1.5); }, 0.04);
  whistle(o, 0, T, (u) => f * (1 + drift * u) + 1.5 * buzz, (u) => 0.28 * swell(u, 0.3, 0.4), 0);      // the other half of its voice
  return [fade(o, 0.05)];
}
/** Put up: a low, soft chuck. */
function chuck(r) {
  const o = new Float32Array(len(0.4)), v = between(r, 0.92, 1.1);
  for (let k = 0; k < 1 + Math.floor(r() * 2); k++) voiced(o, 0.005 + 0.15 * k, 0.07, r, { hz: (t) => v * (900 - 3200 * t), tone: (f) => hump(f, 1700, 900) + 0.4 * hump(f, 3200, 700), loud: (u) => swell(u, 0.08, 0.6), buzz: 0.3, buzzAt: 120, breath: 0.25 });
  return [fade(o, 0.05)];
}

/** Two seconds of a wren: some fifteen notes a second, tumbling over one another, with a trill now and then. Three make a song (the sing in blender/songbirds.py). */
function tumbling(r) {
  const o = new Float32Array(len(2.05));
  let t = 0.004;
  while (t < 1.9) {
    if (r() < 0.45) {                                                            // a trill: one note, over and over
      const f = pitch(r, 3600, 6800), n = 6 + Math.floor(r() * 9), gap = between(r, 0.042, 0.062), bend = between(r, -0.28, 0.28), g = between(r, 0.6, 0.95);
      for (let k = 0; k < n && t < 1.95; k++, t += gap) whistle(o, t, gap * 0.78, (u) => f * (1 + bend * (u - 0.5)), (u) => g * swell(u, 0.2, 0.45), 0.05);
    } else {
      const n = 3 + Math.floor(r() * 5);
      for (let k = 0; k < n && t < 1.95; k++) { const T = between(r, 0.035, 0.085), f = pitch(r, 3300, 7600), to = f * between(r, 0.68, 1.35), g = between(r, 0.5, 1); whistle(o, t, T, (u) => f + (to - f) * u, (u) => g * swell(u, 0.18, 0.4), 0.05); t += T + between(r, 0.008, 0.024); }
    }
  }
  return [fade(o, 0.03)];
}
/** What it says to whoever comes too near: hard, dry, and mostly twice. */
function timp(r) {
  const o = new Float32Array(len(0.6)), v = between(r, 0.94, 1.08), n = r() < 0.75 ? 2 : 3;
  for (let k = 0; k < n; k++) { const at = 0.004 + k * between(r, 0.13, 0.17); whistle(o, at, 0.032, (u) => v * (5600 - 2100 * u), (u) => swell(u, 0.06, 0.8), 0.3); whistle(o, at, 0.020, (u) => v * (3300 - 700 * u), (u) => 0.5 * swell(u, 0.06, 0.8), 0.2); }
  return [fade(o, 0.03)];
}

/** Chick-a, dee, dee: two quick high notes and two hoarse ones (the call in blender/songbirds.py, whose bill opens at 0, 0.20, 0.48 and 0.92 s of this). */
function chickadee(r) {
  const o = new Float32Array(len(1.35)), v = between(r, 0.95, 1.06);
  whistle(o, 0.01, 0.07, (u) => v * (7600 - 1700 * u), (u) => 0.8 * swell(u, 0.12, 0.5), 0.05);
  whistle(o, 0.21, 0.065, (u) => v * (6500 - 1500 * u), (u) => 0.75 * swell(u, 0.12, 0.5), 0.05);
  for (const at of [0.49, 0.93]) voiced(o, at, between(r, 0.22, 0.26), r, { hz: (t) => v * (560 - 120 * t), tone: (f) => 0.9 * hump(f, 4100 * v, 850) + 0.4 * hump(f, 5900, 900), loud: (u) => 0.75 * swell(u, 0.10, 0.35), buzz: 0.25, buzzAt: 70, breath: 0 });
  return [fade(filt(o, 'hp', 1800), 0.04)];
}
/** What the flock says all the time, to keep together: thin, high, hardly there. */
function tsip(r) {
  const o = new Float32Array(len(0.45)), n = 1 + Math.floor(r() * 3), v = between(r, 0.92, 1.08);
  for (let k = 0; k < n; k++) whistle(o, 0.004 + k * between(r, 0.10, 0.13), between(r, 0.035, 0.06), (u) => v * (8000 - 1500 * u), (u) => between(r, 0.85, 0.9) * swell(u, 0.2, 0.5), 0);
  return [fade(o, 0.03)];
}

// A great horned owl's five hoots, "hoo, hoo-hoo, hoo, hoo": [when each begins, s into its movement, how long it lasts] (the hoot in blender/owl.py; tools/checkOwls.mjs compares them)
export const OWL_NOTES = [[0.85, 0.42], [1.575, 0.2], [1.975, 0.43], [2.65, 0.46], [3.35, 0.5]];
export const OWL_FROM = 0.75;           // s into its movement that the sound begins
/** Deep and soft, hardly more than one pure tone with breath about it, each swelling and sinking away; and the woods giving back a little of it. He's the bigger voice of the two, though she's the bigger bird. */
const hooting = (f0) => (r) => {
  const n = len(4.6), o = new Float32Array(n), f = f0 * between(r, 0.97, 1.03), air = filt(filt(white(n, r), 'bp', f * 1.1, 1.6), 'lp', f * 3);
  OWL_NOTES.forEach(([t, long], k) => {
    const at = len(t - OWL_FROM), m = len(long), short = long < 0.3, g = [0.72, 0.62, 1, 0.92, 0.86][k] * between(r, 0.94, 1.04), v = f * (short ? 1.03 : 1) * (1 - 0.008 * k);
    let ph = 0;
    for (let i = 0; i < m; i++) {
      const u = i / m, s = i / RATE, e = g * smooth(0, short ? 0.35 : 0.24, u) * (1 - smooth(short ? 0.4 : 0.5, 1, u));
      ph += (TAU * v * (0.955 + 0.06 * Math.sin(Math.PI * Math.min(u * 1.35, 1)) - 0.035 * smooth(0.6, 1, u))) / RATE;
      o[at + i] += e * (1 + 0.05 * Math.sin(TAU * 11 * s)) * (Math.sin(ph) + 0.15 * Math.sin(2 * ph + 0.5) + 0.035 * Math.sin(3 * ph)) + 0.5 * e * air[at + i];
    }
  });
  const back = filt(Float32Array.from(o), 'lp', f * 2.2);                          // off the trunks round about, duller and later
  for (const [late, g] of [[0.083, 0.14], [0.151, 0.12], [0.237, 0.10], [0.352, 0.075], [0.49, 0.05], [0.66, 0.03]]) { const d = len(late * between(r, 0.92, 1.08)); for (let i = d; i < n; i++) o[i] += g * back[i - d]; }
  return [fade(o, 0.1)];
};

// A loon's two calls: when each part begins and ends, s into its movement (the wail and the laugh in blender/waterbirds.py, whose throat goes by the same; tools/checkWaterbirds.mjs compares them)
export const LOON_FROM = { wail: 0.6, laugh: 0.2 };      // s into its movement that the sound begins
export const WAIL = [[0.68, 1.44], [1.52, 3.24]], LAUGH = [0.28, 1.56], TREMOR = 8;              // TREMOR: beats a second
/** The hills and the far shore giving it back, duller and later. */
function answered(o, r, list, dull) {
  const back = filt(filt(Float32Array.from(o), 'lp', dull), 'hp', 300), n = o.length;
  for (const [late, g] of list) { const d = len(late * between(r, 0.94, 1.06)); for (let i = d; i < n; i++) o[i] += g * back[i - d]; }
  return [fade(o, 0.25)];
}
/** The wail: one low note, and up from it, hardly breaking, to a long high one that sinks again at the end. Nearly a pure tone, with a little breath: a wolf's howl on the water. */
function wailing(r, k) {
  const o = new Float32Array(len(5.4)), v = between(r, 0.96, 1.04), low = 690 * v, high = low * [1.5, 1.42, 1.56, 1.47][k % 4], [[a0, a1], [b0, b1]] = WAIL, from = LOON_FROM.wail, end = b1 - from + 0.18;
  const n = len(end), air = filt(filt(white(n, r), 'bp', high * 1.2, 1.4), 'lp', 3600), falls = k % 4 !== 2;
  let ph = 0;
  for (let i = len(a0 - from); i < n; i++) {
    const t = i / RATE + from, up = smooth(a1 - 0.10, b0 + 0.13, t), down = falls ? smooth(b1 - 0.75, b1 - 0.20, t) : 0.2 * smooth(b1 - 0.6, b1, t);
    const hz = low * (0.93 + 0.07 * smooth(a0, a0 + 0.22, t)) + (high - low) * up * (1 - 0.72 * down) + 4 * Math.sin(TAU * 5.2 * t) * smooth(b0 + 0.3, b0 + 0.8, t);
    const e = smooth(a0, a0 + 0.20, t) * (1 - smooth(b1 - 0.35, b1 + 0.16, t)) * (0.55 + 0.45 * up) * (1 - 0.45 * Math.exp(-(((t - (a1 + b0) / 2) / 0.05) ** 2))) * (1 - 0.35 * down);
    ph += (TAU * hz) / RATE;
    o[i] += e * (Math.sin(ph) + 0.16 * Math.sin(2 * ph + 0.4) + 0.05 * Math.sin(3 * ph) + 0.16 * air[i]);
  }
  return answered(o, r, [[0.31, 0.13], [0.62, 0.11], [0.98, 0.10], [1.45, 0.06], [2.0, 0.035]], 1500);
}
/** The tremolo, that sounds like someone laughing out of their mind: something has worried it. */
function laughing(r) {
  const o = new Float32Array(len(3)), v = between(r, 0.95, 1.06), [a, b] = LAUGH, from = LOON_FROM.laugh;
  let ph = 0;
  for (let i = len(a - from); i < len(b - from); i++) {
    const t = i / RATE + from, u = (t - a) / (b - a), beat = 0.5 + 0.5 * Math.sin(TAU * TREMOR * t), hz = v * (930 + 200 * Math.sin(Math.PI * Math.min(u * 1.25, 1)) + 330 * beat), e = smooth(0, 0.07, u) * (1 - smooth(0.80, 1, u)) * (0.28 + 0.72 * beat);
    ph += (TAU * hz) / RATE;
    o[i] += e * (Math.sin(ph) + 0.30 * Math.sin(2 * ph + 0.3) + 0.10 * Math.sin(3 * ph));
  }
  return answered(o, r, [[0.29, 0.11], [0.60, 0.09], [0.95, 0.07], [1.35, 0.04]], 1900);
}
/** A soft short "hoo", said to each other, close by. */
function hooing(r) {
  const o = new Float32Array(len(0.6)), v = between(r, 0.95, 1.06);
  whistle(o, 0.01, between(r, 0.24, 0.34), (u) => v * 560 * (0.94 + 0.10 * Math.sin(Math.PI * u)), (u) => swell(u, 0.25, 0.45), 0.12);
  return [fade(o, 0.05)];
}
/** A harlequin's squeak: more like a mouse than a duck, and several at once. */
function squealing(r) {
  const o = new Float32Array(len(1.7)), v = between(r, 0.92, 1.1), n = 3 + Math.floor(r() * 3);
  for (let k = 0, t = 0.01; k < n; k++) { const T = between(r, 0.07, 0.13); whistle(o, t, T, (u) => v * (2350 + 750 * Math.sin(Math.PI * u) - 500 * u), (u) => between(r, 0.96, 1) * (0.7 + 0.3 * (k % 2)) * swell(u, 0.12, 0.45), 0.24); t += T + between(r, 0.08, 0.2); }
  return [fade(o, 0.04)];
}
/** A goldeneye drake's call as he flings his head back: a short, harsh, double buzz through the nose. */
function peent(r) {
  const o = new Float32Array(len(0.75)), v = between(r, 0.95, 1.06);
  for (const [at, T, f, g] of [[0.01, 0.16, 640, 0.75], [0.20, 0.34, 760, 1]]) voiced(o, at, T, r, { hz: (t) => v * f * (1 + 0.10 * smooth(0, 0.05, t) - 0.10 * (t / T)), tone: (h) => 0.7 * hump(h, 1500, 500) + 0.8 * hump(h, 2700, 700), loud: (u) => g * swell(u, 0.08, 0.35), buzz: 0.5, buzzAt: 92, breath: 0.12 });
  return [fade(filt(o, 'hp', 500), 0.05)];
}
/** A sea duck put up: a few low hoarse croaks. */
function growl(r) {
  const o = new Float32Array(len(0.8)), v = between(r, 0.92, 1.08), n = 2 + Math.floor(r() * 2);
  for (let k = 0; k < n; k++) voiced(o, 0.01 + 0.2 * k, 0.12, r, { hz: (t) => v * (330 - 500 * t), tone: (h) => hump(h, 1100, 500) + 0.4 * hump(h, 2300, 700), loud: (u) => (1 - 0.15 * k) * swell(u, 0.1, 0.5), buzz: 0.45, buzzAt: 58, breath: 0.35 });
  return [fade(filt(o, 'hp', 300), 0.06)];
}
/** A goldeneye's wings: "the whistler", hunters call it. A thin ringing whistle at each beat, nine a second (blender/waterbirds.py). It comes and goes at the ends, to run on into the next. */
function whistler(r) {
  const T = 1.2, n = len(T), o = new Float32Array(n), v = between(r, 0.97, 1.03), air = filt(white(n, r), 'bp', 2500 * v, 5);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / RATE, u = (t * 9) % 1, beat = smooth(0, 0.16, u) * (1 - smooth(0.42, 0.85, u)), e = Math.sin((Math.PI * i) / n) ** 0.7;
    ph += (TAU * v * (2050 + 420 * beat)) / RATE;
    o[i] = e * (0.12 + 0.88 * beat) * (0.55 * Math.sin(ph) + 0.18 * Math.sin(1.503 * ph) + 1.1 * air[i]);
  }
  return [fade(o, 0.02)];
}

// A sooty grouse's hoots: when each begins, s into its movement, and the one as he bows to a hen (the hoot and the strut in blender/grouse.py; tools/checkGrouse.mjs compares them)
export const BOOMS = [0.70, 1.26, 1.82, 2.38, 2.94, 3.50], BOW = 3.6;
export const GROUSE_FROM = 0.6;         // s into his hooting that the sound begins
/** One of them: as low as a big drum, soft at both ends, like breath over the mouth of a jug. The notes above it are there so that small speakers have something of it. */
function boomed(o, at, r, f, T, g) {
  const n = len(T), a0 = len(at), air = filt(filt(white(n, r), 'bp', f * 2, 1.2), 'lp', f * 4);
  let ph = 0;
  for (let i = 0; i < n && a0 + i < o.length; i++) {
    const u = i / n, e = g * smooth(0, 0.26, u) * (1 - smooth(0.42, 1, u));
    ph += (TAU * f * (0.90 + 0.13 * Math.sin(Math.PI * Math.min(u * 1.2, 1)) - 0.05 * smooth(0.6, 1, u))) / RATE;
    o[a0 + i] += e * (Math.sin(ph) + 0.42 * Math.sin(2 * ph + 0.4) + 0.16 * Math.sin(3 * ph + 0.9) + 0.05 * Math.sin(4 * ph)) + 0.35 * e * air[i];
  }
}
/** Six, the first ones softer; and the woods giving back a little. */
function booms(r) {
  const n = len(4.3), o = new Float32Array(n), f = between(r, 112, 126);
  BOOMS.forEach((t, k) => boomed(o, t - GROUSE_FROM, r, f * (1 + 0.012 * Math.min(k, 3)), between(r, 0.40, 0.46), [0.55, 0.75, 0.92, 1, 1, 0.86][k] * between(r, 0.95, 1.04)));
  const back = filt(Float32Array.from(o), 'lp', 260);
  for (const [late, g] of [[0.11, 0.13], [0.21, 0.10], [0.34, 0.07], [0.5, 0.04]]) { const d = len(late * between(r, 0.92, 1.08)); for (let i = d; i < n; i++) o[i] += g * back[i - d]; }
  return [fade(o, 0.15)];
}
/** One, close to her. */
function boom(r) { const o = new Float32Array(len(0.8)); boomed(o, 0.02, r, between(r, 114, 128), 0.52, 1); return [fade(o, 0.05)]; }
/** Put up: short stiff wings beating nine times a second, each beat a thud and a rush of air. It makes one jump. */
function burst(r) {
  const T = 2.1, n = len(T), o = new Float32Array(n), air = filt(white(n, r), 'bp', 620, 0.7), thin = filt(white(n, r), 'bp', 2100, 0.8), low = filt(white(n, r), 'lp', 190), rate = 9 * between(r, 0.96, 1.05);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / RATE, b = t * rate, u = b % 1, e = smooth(0, 0.02, t) * (1 - 0.35 * smooth(0.4, 1, t)) * (1 - smooth(0.9, T, t)) ** 1.4;
    const down = smooth(0, 0.12, u) * (1 - smooth(0.24, 0.52, u)), back = 0.4 * smooth(0.5, 0.62, u) * (1 - smooth(0.7, 0.95, u));
    if (u < rate / RATE) ph = 0;
    ph += (TAU * (118 - 60 * Math.min(u * 3, 1))) / RATE;
    o[i] = e * ((down + back) * (2.2 * air[i] + 1.1 * thin[i]) + down * (2.4 * low[i] + 0.32 * Math.sin(ph)) + 0.12 * air[i]);
  }
  return [fade(o, 0.05)];
}

// A great blue heron's croaks: when each begins, s into its call (the clip in blender/heron.py; tools/checkHerons.mjs compares them); and when the sound of each movement begins
export const FRAANK = [0.576, 1.2], HERON_FROM = { call: 0.5, takeoff: 0.6 };
/** One of them: deep in a long throat, a rasp more than a note, wide open in the middle and choked off at the end. "Fraaank." */
function fraanked(o, at, r, voice, T, g) {
  const f0 = 148 * voice, mouth = between(r, 0.94, 1.06), n = len(T), a0 = len(at), rasp = filt(filt(white(n, r), 'bp', 1150 * mouth, 1.1), 'lp', 4200), hz = between(r, 46, 56);
  voiced(o, at, T, r, {
    hz: (t) => f0 * (0.80 + 0.32 * Math.sin(Math.PI * Math.min((t / T) * 1.05, 1)) ** 0.7 - 0.16 * smooth(0.7, 1, t / T)), buzz: 0.88, buzzAt: hz, breath: 0.7,
    tone: (f) => 0.55 * hump(f, 520 * mouth, 260) + 0.95 * hump(f, 1080 * mouth, 380) + 0.5 * hump(f, 1900 * mouth, 460) + 0.2 * hump(f, 3000, 700),
    loud: (u) => g * smooth(0, 0.07, u) * (1 - 0.35 * smooth(0.3, 0.75, u)) * (1 - smooth(0.80, 1, u)),
  });
  for (let i = 0; i < n && a0 + i < o.length; i++) { const u = i / n, t = i / RATE; o[a0 + i] += 1.5 * g * rasp[i] * smooth(0, 0.07, u) * (1 - smooth(0.72, 1, u)) * (0.25 + 0.75 * (0.5 + 0.5 * Math.sin(TAU * hz * t)) ** 2); }
}
/** Two, as it stands with its neck stretched. */
function fraanks(r) {
  const o = new Float32Array(len(1.9)), voice = between(r, 0.93, 1.07);
  FRAANK.forEach((t, k) => fraanked(o, t - HERON_FROM.call, r, voice * (1 - 0.03 * k), between(r, 0.38, 0.46), [1, 0.85][k]));
  return [fade(filt(o, 'hp', 170), 0.08)];
}
/** One, as it goes: harder, and put out about it. */
function fraank(r) {
  const o = new Float32Array(len(0.8)), voice = between(r, 0.96, 1.14);
  fraanked(o, 0.005, r, voice, between(r, 0.36, 0.5), 1);
  return [fade(filt(o, 'hp', 170), 0.08)];
}

/** A red squirrel's bark at whoever is under its tree: short, sharp and hoarse, falling as it goes. One to each jerk of its body (the scold in blender/squirrel_moves.py). */
function chk(r) {
  const o = new Float32Array(len(0.2)), v = between(r, 0.93, 1.08), T = between(r, 0.055, 0.075), n = len(T);
  whistle(o, 0.004, T, (u) => v * (4300 - 2500 * Math.pow(u, 0.6)), (u) => 0.75 * swell(u, 0.05, 0.75), 0.35);
  whistle(o, 0.004, T * 0.8, (u) => v * (2300 - 1250 * Math.pow(u, 0.6)), (u) => 0.55 * swell(u, 0.05, 0.75), 0.3);
  add(o, mul(filt(filt(white(n, r), 'hp', 1500), 'lp', 7000), (i) => { const u = i / n; return smooth(0, 0.05, u) * Math.pow(1 - u, 1.8); }), 0.5);
  return [fade(filt(o, 'hp', 700), 0.03)];
}
/** Whose woods these are: a long hard rattle, some fourteen notes a second, sinking and slowing at the end. */
function rattling(r) {
  const T = between(r, 2.2, 2.9), o = new Float32Array(len(T + 0.15)), v = between(r, 0.94, 1.06);
  for (let t = 0.004; t < T;) {
    const u = t / T, gap = (0.062 + 0.018 * smooth(0.6, 1, u)) * between(r, 0.96, 1.04), g = smooth(0, 0.12, u) * (1 - 0.8 * smooth(0.7, 1, u)) * between(r, 0.85, 1), f = v * (5200 - 900 * u);
    whistle(o, t, 0.034, (w) => f * (1 - 0.42 * w), (w) => 0.7 * g * swell(w, 0.1, 0.6), 0.4);
    whistle(o, t, 0.028, (w) => f * 0.52 * (1 - 0.35 * w), (w) => 0.45 * g * swell(w, 0.1, 0.6), 0.35);
    t += gap;
  }
  return [fade(filt(o, 'hp', 1100), 0.04)];
}
/** As it bolts: one thin squeak. */
function squeak(r) {
  const o = new Float32Array(len(0.22)), v = between(r, 0.92, 1.08);
  whistle(o, 0.004, between(r, 0.08, 0.13), (u) => v * (6300 + 900 * Math.sin(Math.PI * Math.min(u * 1.6, 1)) - 1900 * u), (u) => swell(u, 0.12, 0.5), 0.12);
  return [fade(o, 0.03)];
}
/** Claws on bark: a dry little scrabble. */
function claws(r) {
  const T = 0.09, o = new Float32Array(len(T + 0.05)), many = 3 + Math.floor(r() * 3);
  for (let k = 0; k < many; k++) { const n = len(between(r, 0.006, 0.014)), at = len(between(r, 0, T)), g = between(r, 0.35, 1), b = filt(filt(white(n, r), 'hp', between(r, 1300, 2600)), 'lp', between(r, 5200, 8000)); for (let i = 0; i < n && at + i < o.length; i++) o[at + i] += g * b[i] * Math.pow(1 - i / n, 1.5); }
  return [fade(o, 0.02)];
}

/** A river otter up from a dive with somebody near: blown out hard through nose and mouth, a "hah!", and a sniff after it. */
function huff(r) {
  const n = len(0.75), f = between(r, 1050, 1350), out = between(r, 0.07, 0.10), blow = (t) => smooth(0, 0.012, t) * Math.exp(-Math.max(t - 0.035, 0) / out), sniff = (t) => 0.16 * smooth(0.36, 0.41, t) * (1 - smooth(0.46, 0.56, t));
  const o = mul(sweep(white(n, r), 'bp', (i) => f * (0.85 + 0.7 * Math.exp(-(i / RATE) / 0.05) + 0.8 * smooth(0.3, 0.4, i / RATE)), 0.8), (i) => blow(i / RATE) + sniff(i / RATE));
  add(o, mul(filt(pink(n, r), 'lp', 620), (i) => blow(i / RATE)), 0.55);
  add(o, mul(filt(filt(white(n, r), 'hp', 2600), 'lp', 7500), (i) => blow(i / RATE)), 0.2);
  return [fade(filt(o, 'hp', 110), 0.08)];
}
/** Otters keeping track of one another: one short clear chirp, almost a bird's, up and down again; sometimes two. */
function chirp(r, k) {
  const o = new Float32Array(len(0.75)), v = between(r, 0.93, 1.08), one = (at, g) => {
    const T = between(r, 0.13, 0.18), hz = (u) => v * (2350 + 1500 * Math.sin(Math.PI * Math.min(u * 1.25, 1)) - 500 * u);
    whistle(o, at, T, hz, (u) => g * swell(u, 0.12, 0.45), 0.35);
    whistle(o, at, T, (u) => hz(u) * 3.01, (u) => 0.12 * g * swell(u, 0.15, 0.5), 0.1);
  };
  one(0.005, 0.9);
  if (k % 3 === 2) one(between(r, 0.26, 0.34), 0.75);
  return [fade(filt(o, 'hp', 900), 0.05)];
}
/** ... and among themselves, at play or lying close: a low chuckling mumble. */
function chuckle(r) {
  const many = 4 + Math.floor(r() * 4), o = new Float32Array(len(many * 0.13 + 0.3)), f0 = between(r, 215, 280);
  let t = 0.005;
  for (let k = 0; k < many; k++) {
    const T = between(r, 0.05, 0.085), f = f0 * between(r, 0.9, 1.12), g = between(r, 0.6, 1) * (1 - (0.35 * k) / many);
    voiced(o, t, T, r, { hz: (s) => f * (1.12 - 0.3 * (s / T)), buzz: 0.45, buzzAt: between(r, 48, 62), breath: 0.3, tone: (h) => 0.8 * hump(h, 520, 260) + 0.45 * hump(h, 1250, 380) + 0.2 * hump(h, 2300, 600), loud: (u) => g * smooth(0, 0.18, u) * (1 - smooth(0.55, 1, u)) });
    t += T + between(r, 0.025, 0.06);
  }
  return [fade(filt(o, 'hp', 140), 0.06)];
}

/** A mink with somebody too near: a dry hiss, sharp at first and let out slowly, with a catch or two in it. */
function hiss(r) {
  const T = between(r, 0.38, 0.62), n = len(T + 0.1), f = between(r, 3400, 4300), c1 = between(r, 0.3, 0.5) * T, c2 = between(r, 0.6, 0.8) * T;
  const o = mul(sweep(white(n, r), 'bp', (i) => f * (1.15 - (0.35 * i) / n), 0.9), (i) => { const t = i / RATE; return smooth(0, 0.018, t) * (1 - smooth(0.35 * T, T, t)) * (1 - 0.6 * hump(t, c1, 0.012) - 0.5 * hump(t, c2, 0.014)); });
  add(o, mul(filt(white(n, r), 'hp', 6000), (i) => smooth(0, 0.01, i / RATE) * Math.exp(-(i / RATE) / (0.4 * T))), 0.35);
  return [fade(filt(o, 'hp', 1200), 0.05)];
}
/** ... and as it bolts: one short harsh screech, falling. */
function screech(r) {
  const T = between(r, 0.15, 0.24), o = new Float32Array(len(T + 0.08)), f = between(r, 1150, 1450);
  voiced(o, 0.004, T, r, { hz: (s) => f * (1.05 + 0.22 * Math.sin(Math.PI * Math.min((s / T) * 1.7, 1)) - 0.3 * (s / T)), buzz: 0.65, buzzAt: between(r, 95, 130), breath: 0.35, tone: (h) => 0.55 * hump(h, 1500, 600) + 0.6 * hump(h, 3200, 900) + 0.28 * hump(h, 5600, 1300), loud: (u) => smooth(0, 0.07, u) * (1 - smooth(0.55, 1, u)) });
  return [fade(filt(o, 'hp', 700), 0.03)];
}
/** A sea otter's pup: a thin, high cry, near a gull's, over and over: "wee, wee, wee". */
function whee(r) {
  const many = 2 + Math.floor(r() * 3), o = new Float32Array(len(many * 0.62 + 0.3)), f0 = between(r, 1750, 2150);
  let t = 0.005;
  for (let k = 0; k < many; k++) {
    const T = between(r, 0.3, 0.44), f = f0 * between(r, 0.96, 1.05), g = between(r, 0.75, 1), at = between(r, 0, TAU), shake = between(r, 17, 23), hz = (u) => f * (0.72 + 0.42 * Math.sin(Math.PI * Math.min(u * 1.15, 1) ** 0.7) + 0.012 * Math.sin(TAU * shake * u * T + at));
    whistle(o, t, T, hz, (u) => 0.7 * g * swell(u, 0.16, 0.4), 0.3);
    whistle(o, t, T, (u) => hz(u) * 2.005, (u) => 0.42 * g * swell(u, 0.2, 0.45), 0.2);
    whistle(o, t, T, (u) => hz(u) * 3.01, (u) => 0.16 * g * swell(u, 0.2, 0.5), 0.2);
    t += T + between(r, 0.1, 0.22);
  }
  return [fade(filt(o, 'hp', 700), 0.05)];
}
/** ... and its mother to it: a low soft murmur, one or two. */
function coo(r) {
  const many = 1 + Math.floor(r() * 2.4), o = new Float32Array(len(many * 0.6 + 0.3)), f0 = between(r, 255, 320);
  let t = 0.005;
  for (let k = 0; k < many; k++) {
    const T = between(r, 0.3, 0.46), f = f0 * between(r, 0.94, 1.06), g = 1 - 0.2 * k;
    voiced(o, t, T, r, { hz: (s) => f * (0.95 + 0.16 * Math.sin(Math.PI * Math.min((s / T) * 1.2, 1))), buzz: 0.2, buzzAt: between(r, 24, 32), breath: 0.28, tone: (h) => 0.85 * hump(h, 380, 220) + 0.25 * hump(h, 950, 320) + 0.06 * hump(h, 2100, 500), loud: (u) => g * smooth(0, 0.25, u) * (1 - smooth(0.5, 1, u)) });
    t += T + between(r, 0.08, 0.16);
  }
  return [fade(filt(o, 'hp', 130), 0.06)];
}
/** A mountain goat to her young, or the other way about: a short low bleat, through the nose, trembling a little. They're quiet animals. */
function bleat(r) {
  const T = between(r, 0.42, 0.62), o = new Float32Array(len(T + 0.1)), f = between(r, 205, 245), shake = between(r, 10, 13), at = between(r, 0, TAU);
  voiced(o, 0.005, T, r, { hz: (s) => f * (0.93 + 0.12 * Math.sin(Math.PI * Math.min((s / T) * 1.3, 1)) + 0.025 * Math.sin(TAU * shake * s + at)), buzz: 0.4, buzzAt: shake, breath: 0.22, tone: (h) => 0.5 * hump(h, 420, 200) + 0.7 * hump(h, 980, 330) + 0.32 * hump(h, 2350, 520) + 0.1 * hump(h, 3300, 600), loud: (u) => smooth(0, 0.14, u) * (1 - smooth(0.6, 1, u)) });
  return [fade(filt(o, 'hp', 170), 0.06)];
}

// ---------------------------------------------------------------- the thing in the sky
/** A low hum that is never quite one note, with something higher wavering in it. Every pitch comes round whole. */
function hum(secs, r) {
  const n = len(secs), whole = (f) => Math.round(f * secs) / secs;
  const parts = [[61, 0.45, 0.3], [91.5, 0.45, 0.5], [122.3, 0.6, 0.6], [123.1, 0.5, 0.4], [183.5, 0.55, 1], [246, 0.45, 1.4], [368, 0.3, 2], [552, 0.24, 5], [829, 0.1, 8]];
  return pair(() => {
    const o = new Float32Array(n);
    for (const [f, a, deep] of parts) {
      const w = (TAU * whole(f)) / RATE, slow = (TAU * whole(between(r, 0.2, 0.7))) / RATE, beat = (TAU * whole(between(r, 0.15, 1.6))) / RATE, p = r() * TAU, q = r() * TAU, s = r() * TAU;
      for (let i = 0; i < n; i++) o[i] += a * (0.68 + 0.32 * Math.sin(beat * i + q)) * Math.sin(w * i + p + deep * Math.sin(slow * i + s));
    }
    return add(o, loop(secs, (m) => filt(pink(m, r), 'bp', 420, 0.8)), 0.25);
  });
}
/** The beam: a glassy shimmer, trembling, with a rush of air in it. */
function beam(secs, r) {
  const n = len(secs), whole = (f) => Math.round(f * secs) / secs, air = wander(secs, r, 0.4, 3);
  return pair(() => {
    const o = new Float32Array(n);
    for (const f of [368, 552, 736, 1104, 1473, 1662, 2209]) {
      const w = (TAU * whole(f * between(r, 0.994, 1.006))) / RATE, shake = (TAU * whole(between(r, 5.5, 8.5))) / RATE, p = r() * TAU, q = r() * TAU, a = 0.5 * (368 / f) ** 0.75;
      for (let i = 0; i < n; i++) o[i] += a * (0.6 + 0.4 * Math.sin(shake * i + q)) * Math.sin(w * i + p + 0.8 * Math.sin(shake * i));
    }
    return add(o, loop(secs, (m) => mul(filt(pink(m, r), 'bp', 1500, 0.7), (i) => Math.max(0.2, 1 + 0.4 * air(i)))), 0.7);
  });
}
/** The beam coming on (up: from low to high) or going off. */
const zap = (up) => (r) => {
  const secs = up ? 1.1 : 0.8, o = new Float32Array(len(secs)), rise = up ? 0.42 : 0.34;
  let ph = 0;
  for (let i = 0; i < o.length; i++) {
    const t = i / RATE, k = smooth(0, rise, t), f = up ? 95 * (736 / 95) ** k : 736 * (70 / 736) ** k;
    ph += (TAU * f * (1 + 0.012 * Math.sin(TAU * 27 * t))) / RATE;
    o[i] = smooth(0, up ? 0.12 : 0.01, t) * Math.exp(-Math.max(0, t - rise) / (up ? 0.17 : 0.1)) * (0.5 * Math.sin(ph) + 0.25 * Math.sin(1.503 * ph) + 0.14 * Math.sin(3.01 * ph));
  }
  ping(o, len(up ? rise : 0.01), 58, 0.09, 0.7, -0.15);                          // it lands on the ground, or lets go of it
  add(o, mul(sweep(pink(o.length, r), 'bp', (i) => (up ? 300 + 2600 * smooth(0, rise, i / RATE) : 2600 - 2200 * smooth(0, rise, i / RATE)), 0.8), (i) => 0.8 * smooth(0, 0.08, i / RATE) * Math.exp(-Math.max(0, i / RATE - rise) / 0.15)));
  return [fade(o, 0.25)];
};
/** Gone, faster than anything goes: the air closing up behind it. */
function rush(r) {
  const secs = 4, top = 0.95;
  return pair(() => {
    const churn = wander(secs, r, 2, 11), T = (i) => i / RATE, e = (t) => smooth(0, top, t) ** 2.2 * Math.exp(-Math.max(0, t - top) / 0.55);
    const o = mul(sweep(pink(len(secs), r), 'lp', (i) => (T(i) < top ? 250 + 4200 * smooth(0.1, top, T(i)) ** 2 : 150 + 4300 * Math.exp(-(T(i) - top) / 0.4)), 0.8), (i) => 1.3 * e(T(i)) * (1 + 0.25 * churn(i)));
    let ph = 0;
    for (let i = 0; i < o.length; i++) { const t = T(i); ph += (TAU * (t < top ? 90 + 620 * smooth(0, top, t) ** 2 : 60 + 650 * Math.exp(-(t - top) / 0.22))) / RATE; o[i] += 0.4 * e(t) * Math.sin(ph); }
    add(o, mul(filt(white(o.length, r), 'bp', 55, 0.9), (i) => { const u = T(i) - top - 0.05; return u < 0 ? 0 : 5 * smooth(0, 0.03, u) * Math.exp(-u / 0.35); }));
    return fade(o, 1);
  });
}

// ---------------------------------------------------------------- the list
// id: what it's called in SOUNDS.md; n: how many different ones; rms: how loud a loop is made, 0..1, peak: how high a hit goes.
const L = (id, label, make, rms = 0.1) => ({ id, label, loop: true, n: 1, rms, make: (r) => { const o = make(r); return Array.isArray(o) ? o : [o]; } });
const H = (id, label, n, make, peak = 0.85) => ({ id, label, loop: false, n, peak, make });
export const SOUNDS = {
  flames: L('FIR-01', 'Flames, small fire', (r) => flames(19, r, { air: 0.16, lo: 220, hi: 1000, hiss: 0.03, rate: 70, loud: 2.8, flurry: 0.95 }), 0.025),
  roar: L('FIR-02', 'Flames, big fire', (r) => flames(13, r, { air: 1, lo: 110, hi: 700, body: 0.35, rate: 70, loud: 3.2, flurry: 0.6 }), 0.06),
  crackle: H('FIR-03', 'Crackles and pops', 15, crackle),
  flare: H('FIR-08', 'Flare-up', 3, flare),
  dying: H('FIR-10', 'Dying out', 2, dying, 0.6),
  coals: L('FIR-11', 'Coals ticking', (r) => coals(17, r), 0.02),
  sizzle: L('FIR-12', 'Rain on hot coals', (r) => sizzle(9, r), 0.06),

  surf: L('WAT-01', 'Surf in the distance', (r) => surf(29, r)),
  breaker: H('WAT-02', 'A wave breaking', 6, breaker),
  swash: H('WAT-03', 'Running up the sand, draining back', 6, swash, 0.6),
  stream: L('WAT-04', 'Stream', (r) => flow(14, r, { lo: 500, hi: 3200, wash: 0.16, stir: 0.35, rate: 230, from: 480, to: 2300, bubbles: 0.3, spots: 11 }), 0.08),
  river: L('WAT-05', 'River', (r) => flow(13, r, { lo: 160, hi: 1500, wash: 0.55, stir: 0.25, rate: 330, from: 260, to: 1100, bubbles: 0.22, spots: 12 })),
  rapids: L('WAT-06', 'Rapids', (r) => flow(12, r, { lo: 170, hi: 3400, wash: 0.8, stir: 0.3, rate: 420, from: 300, to: 1500, bubbles: 0.2, spots: 14 })),
  falls: L('WAT-07', 'Small waterfall', (r) => falling(10, r, { lo: 240, hi: 3600, spray: 0.1, splats: 90, deep: 0 })),
  cataract: L('WAT-08', 'Big waterfall', (r) => falling(12, r, { lo: 50, hi: 1900, spray: 0.07, splats: 60, deep: 2.6 }), 0.13),
  slam: H('WAT-10', 'Waves hitting cliffs', 5, slam),

  breeze: L('WEA-01', 'Light breeze', (r) => wind(23, r, { lo: 70, hi: 420, swing: 0.7, slow: 0.06, fast: 0.4, deep: 0.45 })),
  gale: L('WEA-02', 'Strong wind', (r) => wind(19, r, { lo: 50, hi: 560, swing: 0.95, slow: 0.07, fast: 0.6, deep: 0.5, air: 0.02 }), 0.12),
  firs: L('WEA-03', 'Wind through firs', (r) => wind(21, r, { lo: 210, hi: 1500, swing: 0.55, slow: 0.05, fast: 0.35, deep: 0.45, air: 0.05 })),
  rain: L('WEA-04', 'Rain on open ground', (r) => rain(10, r, RAIN.open)),
  leaves: L('WEA-05', 'Rain on leaves and branches', (r) => rain(11, r, RAIN.leaves)),
  downpour: L('WEA-06', 'Downpour', (r) => rain(9, r, RAIN.heavy), 0.12),
  howl: L('WEA-09', 'Wind over summits', (r) => howl(27, r)),
  grass: L('WEA-11', 'Tall grass in the wind', (r) => pair(() => { const g = wander(13, r, 0.5, 4); return loop(13, (m) => mul(filt(filt(white(m, r), 'hp', 1700, 0.6), 'lp', 6500, 0.6), (i) => Math.max(0.3, 1 + 0.35 * g(i)))); }), 0.06),
  onWater: L('WEA-13', 'Rain on water', (r) => rain(10, r, RAIN.water), 0.08),
  canvas: L('WEA-16', 'Rain on the tent, from inside', (r) => rain(12, r, RAIN.canvas), 0.12),
  sand: H('MOV-03', 'Footsteps: dry sand', 8, sandStep, 0.6),
  snow: H('MOV-07', 'Footsteps: snow', 8, snowStep, 0.6),
  strike: H('FIR-05', 'Lighting the kindling', 3, strike, 0.7),
  slide: L('MOV-23', 'Sliding down rock', (r) => slide(6, r)),

  atv0: L('VEH-01', 'ATV engine, ticking over', (r) => motor(5, r, { ...ATV, hz: FIRES.atv[0], rough: 0.3, puff: 0.3, air: 0.05, whine: [[23, 0.012]] })),
  atv1: L('VEH-01', 'ATV engine, pulling', (r) => motor(3, r, { ...ATV, hz: FIRES.atv[1], rough: 0.17, puff: 0.35, air: 0.14, whine: [[11.4, 0.03]], hard: 1.6 })),
  atv2: L('VEH-01', 'ATV engine, flat out', (r) => motor(3, r, { ...ATV, hz: FIRES.atv[2], rough: 0.12, puff: 0.4, air: 0.2, whine: [[9.7, 0.05]], hard: 1.9 })),
  starter: H('VEH-02', 'ATV starter', 3, starter, 0.6),
  tires: L('VEH-04', 'Tires on earth', (r) => tires(7, r)),
  skid: L('VEH-05', 'Skidding', (r) => skid(5, r)),
  clank: H('VEH-06', 'Racks and springs shaken', 5, clank, 0.6),
  boat0: L('VEH-10', 'Outboard, ticking over', (r) => motor(5, r, { ...BOAT, hz: FIRES.boat[0], rough: 0.26, puff: 0.2, air: 0.03, bubbles: 0.14 })),
  boat1: L('VEH-10', 'Outboard, under way', (r) => motor(3, r, { ...BOAT, hz: FIRES.boat[1], rough: 0.14, puff: 0.3, air: 0.12, whine: [[13, 0.03]], bubbles: 0.07, hard: 1.5 })),
  boat2: L('VEH-10', 'Outboard, flat out', (r) => motor(3, r, { ...BOAT, hz: FIRES.boat[2], rough: 0.1, puff: 0.35, air: 0.18, whine: [[8, 0.045]], hard: 1.8 })),
  cord: H('VEH-11', 'Outboard pulled to life', 3, cord, 0.6),
  wash: L('VEH-13', 'Water off the hull', (r) => flow(9, r, { lo: 320, hi: 4600, wash: 0.95, stir: 0.42, rate: 260, from: 350, to: 1900, bubbles: 0.15, spots: 10 })),

  reel: L('LAT-03', 'Reel, winding in', (r) => clicks(3, r, 21, 0.8, 1300)),
  drag: L('LAT-03', 'Reel, a fish taking line', (r) => clicks(3, r, 74, 1.1, 1900)),
  taut: L('LAT-03', 'Line under strain', (r) => taut(5, r)),
  plop: H('LAT-03', 'Float on the water, and fish rising', 4, plop, 0.7),
  whirr: H('LAT-03', 'Line running off the reel', 3, whirr, 0.6),
  twang: H('LAT-03', 'Line snapping', 2, twang, 0.8),

  fry: L('LAT-04', 'Fish frying', (r) => fry(7, r), 0.07),
  spit: H('LAT-04', 'Fat spitting in the fire', 5, spit, 0.7),
  bite: H('LAT-04', 'A bite', 4, bite, 0.7),
  chew: H('LAT-04', 'Chewing', 5, chew, 0.6),

  snort: H('AMB-15', 'A deer’s alarm', 4, snort, 0.8),
  puff: H('AMB-17', 'A seal comes up for breath', 5, puff, 0.6),
  grunt: H('AMB-17', 'A seal grunts', 6, grunt, 0.7),
  bellow: H('AMB-26', 'A sea lion roars', 6, bellow, 0.85),
  grouch: H('AMB-26', 'A sea lion growls', 5, grouch, 0.7),
  spout: H('AMB-27', 'A humpback blows', 5, spout, 0.8),
  kwoof: H('AMB-28', 'An orca blows', 6, kwoof, 0.8),

  whoof: H('AMB-29', 'A brown bear huffs', 6, whoof, 0.7),
  snuffle: H('AMB-29', 'A brown bear tries the air', 5, snuffle, 0.45),
  smack: H('AMB-27', 'A humpback’s flukes strike the water', 4, smack, 0.9),
  chatter: H('AMB-10', 'A bald eagle’s call', 4, chatter, 0.7),
  croaks: H('AMB-08', 'A raven croaks', 4, croaks, 0.75),
  croak: H('AMB-08', 'A raven, on the wing', 4, croak, 0.75),
  tok: H('AMB-08', 'A raven knocks', 4, tok, 0.6),
  longCall: H('AMB-03', 'A gull’s long call', 5, longCall, 0.7),
  gullery: L('AMB-30', 'Hundreds of gulls at the herring', (r) => gullery(23, r), 0.08),
  patter: L('AMB-31', 'Herring at the top of the water', (r) => patter(9, r), 0.05),
  mew: H('AMB-03', 'A gull cries', 6, mew, 0.7),
  kek: H('AMB-03', 'A gull, uneasy', 4, kek, 0.6),
  longNote: H('AMB-01', 'A varied thrush sings', 6, longNote, 0.6),
  chuck: H('AMB-01', 'A varied thrush, put up', 4, chuck, 0.6),
  tumbling: H('AMB-01', 'A wren sings', 7, tumbling, 0.6),
  timp: H('AMB-01', 'A wren scolds', 4, timp, 0.6),
  chickadee: H('AMB-01', 'A chickadee calls', 5, chickadee, 0.6),
  tsip: H('AMB-01', 'Chickadees keeping together', 6, tsip, 0.5),

  hoot: H('AMB-05', 'A great horned owl hoots: he', 4, hooting(262), 0.7),
  hootHer: H('AMB-05', 'A great horned owl hoots: she', 4, hooting(345), 0.7),

  wail: H('AMB-07', 'A loon wails', 4, wailing, 0.7),
  laugh: H('AMB-07', 'A loon laughs, uneasy', 4, laughing, 0.7),
  loonHoo: H('AMB-07', 'A loon to its mate', 4, hooing, 0.5),
  squeal: H('AMB-19', 'Harlequin ducks squeak', 5, squealing, 0.6),
  peent: H('AMB-19', 'A goldeneye drake calls', 4, peent, 0.6),
  growl: H('AMB-19', 'A sea duck, put up', 4, growl, 0.6),
  whistler: H('AMB-19', 'A goldeneye’s wings', 4, whistler, 0.5),

  fraanks: H('AMB-20', 'A great blue heron croaks', 4, fraanks, 0.75),
  fraank: H('AMB-20', 'A great blue heron, put up', 5, fraank, 0.75),

  booms: H('AMB-21', 'A sooty grouse hoots', 5, booms, 0.8),
  boom: H('AMB-21', 'A sooty grouse, to his hen', 3, boom, 0.7),
  burst: H('AMB-21', 'A grouse bursts up', 5, burst, 0.8),

  chk: H('AMB-18', 'A red squirrel scolds', 6, chk, 0.65),
  rattle: H('AMB-18', 'A red squirrel’s rattle', 4, rattling, 0.6),
  squeak: H('AMB-18', 'A red squirrel bolts', 3, squeak, 0.5),
  claws: H('AMB-18', 'Claws on bark', 6, claws, 0.5),

  huff: H('AMB-22', 'An otter huffs at you', 5, huff, 0.65),
  chirp: H('AMB-22', 'An otter chirps to the others', 6, chirp, 0.55),
  chuckle: H('AMB-22', 'Otters chuckling together', 5, chuckle, 0.55),

  bleat: H('AMB-23', 'A mountain goat bleats', 6, bleat, 0.5),

  hiss: H('AMB-24', 'A mink hisses', 5, hiss, 0.45),
  screech: H('AMB-24', 'A mink bolts', 4, screech, 0.5),

  whee: H('AMB-25', 'A sea otter pup cries', 5, whee, 0.5),
  coo: H('AMB-25', 'A sea otter murmurs to her pup', 5, coo, 0.5),

  hum: L('UFO-01', 'The saucer', (r) => hum(16, r)),
  beam: L('UFO-02', 'Its beam', (r) => beam(8, r)),
  beamOn: H('UFO-03', 'The beam comes on', 1, zap(true), 0.7),
  beamOff: H('UFO-04', 'The beam goes off', 1, zap(false), 0.7),
  rush: H('UFO-05', 'Gone', 1, rush),
};

/** Make one: [{ channels: [Float32Array, …] }, …], as many as it has versions, brought to its level. Always the same. */
export function render(name) {
  const s = SOUNDS[name];
  let h = 2166136261;
  for (const c of name) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return Array.from({ length: s.n }, (_, k) => {
    const channels = s.make(dice(h + k * 7919), k);
    let sum = 0, top = 0, n = 0;
    for (const c of channels) for (let i = 0; i < c.length; i++) { sum += c[i] * c[i]; n++; const a = Math.abs(c[i]); if (a > top) top = a; }
    const g = s.loop ? s.rms / Math.sqrt(sum / n) : s.peak / top;
    // the odd stray peak is rounded off rather than turning the whole thing down
    for (const c of channels) for (let i = 0; i < c.length; i++) { const v = c[i] * g, a = Math.abs(v); c[i] = a < 0.6 ? v : Math.sign(v) * (0.6 + 0.38 * Math.tanh((a - 0.6) / 0.38)); }
    return { channels };
  });
}
