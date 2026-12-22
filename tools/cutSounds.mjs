// Cuts the recordings the game uses out of the longer originals: finds each footfall, knock or splash, trims, filters and
// levels it, and writes them to assets/sounds: a .wav for each sound with its takes end to end, sounds.json to say where
// each begins, and SOURCES.md to say who recorded what.
//   node tools/cutSounds.mjs            (needs the originals; they stay out of the repository, in reference/sounds)
//
// The originals are Ogg Vorbis, which Node can't read: reference/sounds/wav holds them as 16-bit mono 44.1 kHz WAV files,
// decoded by a browser (decodeAudioData), under the same names.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), FROM = `${ROOT}reference/sounds/`, TO = `${ROOT}assets/sounds/`, RATE = 44100;

// find: so many of the loudest separate bursts (between the seconds `within`), at least `gap` s apart, each up to `len` s long, looked for above
// `ear` Hz, and begun at most `back` s before they're loudest; or at: where they are, [[s, how long], …]. hp, lp: Hz cut away below and above. fade: s at the end. rise: s at the start.
// loud: how loud the loudest tenth of a second of each is made (dB). every: keep one sample in so many, for what has no treble.
const CUTS = {
  turf:    { id: 'MOV-01', label: 'Footsteps: grass', file: 'Forest track 3', find: 8, gap: 0.5, len: 0.42, hp: 260, lp: 6500 },
  earth:   { id: 'MOV-02', label: 'Footsteps: forest floor', file: 'Forest track', find: 12, gap: 0.6, len: 0.36, hp: 110, lp: 5200 },
  stone:   { id: 'MOV-04', label: 'Footsteps: rock', file: 'Forest track 2', find: 12, gap: 0.42, len: 0.32, hp: 150, lp: 12000 },
  shingle: { id: 'MOV-11', label: 'Footsteps: shingle', file: 'Assorted gravel rock and stones', find: 10, gap: 0.7, len: 0.42, hp: 220 },
  shallow: { id: 'MOV-05', label: 'Footsteps: shallow water', file: 'Sloshing canister of water', find: 10, gap: 0.45, len: 0.4, hp: 160 },
  slosh:   { id: 'MOV-06, 14, 15', label: 'Wading and swimming strokes', file: 'Bathtub water splashes', at: [[6.62, 0.75], [7.0, 0.7], [12.55, 0.7], [21.0, 0.75], [25.25, 0.75], [30.4, 0.75], [37.6, 0.75], [42.25, 0.75]], rise: 0.09, fade: 0.4, hp: 130, lp: 6500 },
  plunge:  { id: 'MOV-17', label: 'Splash: dropping into water', file: 'Bathtub water splashes', at: [[6.54, 1.3], [12.25, 1.5], [16.94, 1.1], [20.83, 1.5], [25.0, 1.5], [30.2, 1.5], [42.04, 1.5]], fade: 0.7, hp: 60 },
  scrape:  { id: 'MOV-21', label: 'Climbing: a boot scraping up rock', file: 'Grinding and tapping ro', find: 8, within: [13, 18.6], gap: 0.5, len: 0.36, back: 0.12, hp: 260, fade: 0.15 },
  clack:   { id: 'FIR-04', label: 'Stone set down on stone', file: 'Grinding and tapping ro', at: [6.41, 6.7, 7.18, 8.01, 10.86, 11.22, 11.5, 11.99, 12.24, 12.51].map((t) => [t, 0.17]), hp: 180, fade: 0.1 },
  grit:    { id: 'MOV-22', label: 'Small stones trickling down', file: 'Small pebbles on concrete', at: [[0.86, 0.4], [1.02, 0.55], [1.22, 0.6]], hp: 1300, fade: 0.3 },
  thud:    { id: 'MOV-20', label: 'Landing: a dull thud', file: 'Dull thud', at: [[0.02, 0.36]], fade: 0.12, hp: 35 },
  knock:   { id: 'FIR-07', label: 'Heavy wood knocked', file: 'Knocking on wood or door', at: [[0.21, 0.2], [0.48, 0.24], [0.75, 0.4], [2.45, 0.19], [2.65, 0.19], [2.86, 0.4], [4.41, 0.19], [4.62, 0.19], [4.83, 0.4]] },
  stick:   { id: 'GAT-01, 04', label: 'A stick knocked', file: 'Hitting wooden pole', at: [[0.09, 0.2], [0.71, 0.22], [1.29, 0.26], [1.89, 0.22], [2.46, 0.18], [3.16, 0.19], [3.37, 0.18], [3.57, 0.2], [3.79, 0.18]] },
  snap:    { id: 'MOV-12', label: 'Twig snapping', file: 'Snapping twig', at: [[0.29, 0.16], [1.83, 0.14], [3.35, 0.14]], hp: 200, fade: 0.05 },
  crack:   { id: 'LAT-01', label: 'Wood cracking', file: 'Bones breaking wood fire ice crackling', find: 9, gap: 0.6, len: 0.35, ear: 700, hp: 160 },
  splinter: { id: 'LAT-01', label: 'A splinter falling', file: 'Splinter of wood falls on ground', at: [[0.39, 0.46]], hp: 380, fade: 0.2 },
  cloth:   { id: 'GAT-07, MOV-13', label: 'Cloth and canvas', file: 'Hanging laundry', at: [[4.15, 0.5], [22.62, 0.3], [23.64, 0.26], [23.92, 0.32], [34.28, 0.32], [35.31, 0.22], [35.57, 0.22], [36.97, 0.45], [41.3, 0.4], [43.02, 0.4]], hp: 220, fade: 0.12 },
  swish:   { id: 'UI-01, 02', label: 'Cord and canvas drawn along', file: 'Lace cord rope', at: [[5.35, 0.36], [7.2, 0.4], [9.55, 0.36], [12.1, 0.36], [14.22, 0.46]], hp: 300, rise: 0.03, fade: 0.15 },
};
const STORM = [1, 2, 3, 4].map((k) => `Thunderstorm after hot summer day 17 minutes 0${k} of 04`);

export function wav(name) {
  const b = readFileSync(`${FROM}wav/${name}.wav`), n = b.readUInt32LE(40) / 2, o = new Float32Array(n);
  for (let i = 0; i < n; i++) o[i] = b.readInt16LE(44 + i * 2) / 32768;
  return o;
}

function filt(x, type, f, rate = RATE) {
  const w = (2 * Math.PI * Math.min(f, rate * 0.45)) / rate, al = Math.sin(w) / 1.414, c = Math.cos(w), a0 = 1 + al, s = type === 'lp' ? 1 - c : 1 + c;
  const B0 = s / 2 / a0, B1 = (type === 'lp' ? s : -s) / a0, A1 = (-2 * c) / a0, A2 = (1 - al) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const v = x[i], y = B0 * v + B1 * x1 + B0 * x2 - A1 * y1 - A2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = y; x[i] = y; }
  return x;
}

/** How loud x is, `per` times a second, over `span` s about each moment. */
function loudness(x, per, span) {
  const hop = Math.round(RATE / per), half = Math.round((span * RATE) / 2), sum = new Float64Array(x.length + 1), out = [];
  for (let i = 0; i < x.length; i++) sum[i + 1] = sum[i] + x[i] * x[i];
  for (let i = 0; i < x.length; i += hop) { const a = Math.max(i - half, 0), b = Math.min(i + half, x.length); out.push(Math.sqrt((sum[b] - sum[a]) / (b - a))); }
  return out;
}

/** The loudest separate bursts, in the order they come: [[s, how long], …] */
export function bursts(x, { find, gap, len, ear = 1000, within = [0, 1e9], span = 0.05, back = 0.055 }) {
  const PER = 200, e = loudness(filt(Float32Array.from(x), 'hp', ear), PER, span), got = [];
  const lo = Math.max(0, Math.round(within[0] * PER)), hi = Math.min(e.length, Math.round(within[1] * PER));
  const order = Array.from({ length: hi - lo }, (_, i) => lo + i).sort((a, b) => e[b] - e[a]);
  for (const i of order) {
    if (got.length >= find) break;
    if (got.some((g) => Math.abs(g.i - i) < gap * PER)) continue;
    let a = i, b = i;
    while (a > lo && i - a < back * PER && e[a] > e[i] * 0.22) a--;                 // back to where it began
    while (b < hi - 1 && b - a < len * PER && e[b] > e[i] * 0.05) b++;              // and on till it has died away
    if (a / PER + len * 0.5 > x.length / RATE) continue;
    got.push({ i, a, b });
  }
  return got.sort((p, q) => p.i - q.i).map(({ a, b }) => [a / PER, Math.max((b - a) / PER, 0.1)]);
}

/** One take: cut out, filtered, brought to its loudness, its ends faded. */
export function take(x, [at, len], { hp = 80, lp, fade = 0.08, rise = 0.006, loud = -17, every = 1 }) {
  const a = Math.max(Math.round((at - 0.012) * RATE), 0), n = Math.min(Math.round((len + 0.012) * RATE), x.length - a), lead = Math.min(a, 4000);
  let y = Float32Array.from(x.subarray(a - lead, a + n));                            // (a little run-up, for the filters to settle)
  filt(filt(y, 'hp', hp), 'hp', hp);
  if (lp) filt(y, 'lp', lp);
  y = y.slice(lead);
  let mean = 0;
  for (const v of y) mean += v / y.length;
  const f = Math.min(fade * RATE, n / 2), r = rise * RATE;
  for (let i = 0; i < n; i++) y[i] = (y[i] - mean) * Math.min(1, i / r) * Math.sin((Math.PI / 2) * Math.min(1, (n - 1 - i) / f)) ** 2;
  const top = Math.max(...loudness(y, 200, 0.1)), g = 10 ** (loud / 20) / top;
  for (let i = 0; i < n; i++) { const v = y[i] * g, m = Math.abs(v); y[i] = m < 0.6 ? v : Math.sign(v) * (0.6 + 0.36 * Math.tanh((m - 0.6) / 0.36)); }
  if (every === 1) return y;
  filt(filt(y, 'lp', (RATE / every) * 0.42), 'lp', (RATE / every) * 0.42);
  return Float32Array.from({ length: Math.floor(n / every) }, (_, i) => y[i * every]);
}

function write(name, rate, takes) {
  const n = takes.reduce((s, t) => s + t.length, 0), b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  let o = 44;
  for (const t of takes) for (const v of t) { b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), o); o += 2; }
  writeFileSync(`${TO}${name}.wav`, b);
  return b.length;
}

/** Thunder: every peal in the storm; the near ones start with a crack (treble), the far ones only rumble. */
function thunder() {
  const all = [];
  for (const file of STORM) {
    const x = wav(file), low = loudness(filt(Float32Array.from(x), 'lp', 250), 10, 0.6), high = loudness(filt(Float32Array.from(x), 'hp', 1500), 10, 0.3);
    const quiet = [...low].sort((a, b) => a - b)[Math.floor(low.length * 0.3)], hiss = [...high].sort((a, b) => a - b)[Math.floor(high.length * 0.4)];
    const order = low.map((_, i) => i).sort((a, b) => low[b] - low[a]), got = [];
    for (const i of order) {
      if (low[i] < quiet * 5 || got.length >= 12) break;
      if (got.some((g) => i > g.a - 20 && i < g.b + 20)) continue;
      let a = i, b = i;
      while (a > 0 && i - a < 60 && low[a] > Math.max(low[i] * 0.1, quiet * 1.6)) a--;
      while (b < low.length - 1 && b - a < 140 && low[b] > Math.max(low[i] * 0.06, quiet * 1.6)) b++;
      if (got.some((g) => a < g.b && b > g.a)) continue;                                // (part of one already taken)
      const crack = Math.max(...high.slice(a, b + 1)) / hiss;
      let at = a;                                                                       // when it cracks: a near one is cut from there
      while (high[at] < crack * hiss * 0.4) at++;
      got.push({ file, a, b, loud: low[i], over: low[i] / quiet, crack, at: Math.max(at - 2, a), soon: (i - a) / 10 });
    }
    all.push(...got);
  }
  return all;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1].replaceAll('/', '\\')) {
  mkdirSync(TO, { recursive: true });
  const index = {}, used = new Map(), miss = [];
  let bytes = 0;
  const add = (name, c, rate, takes, files) => { index[name] = { id: c.id, label: c.label, rate, takes: takes.map((t) => t.length) }; bytes += write(name, rate, takes); for (const f of files) used.set(f, [...(used.get(f) ?? []), name]); };
  for (const [name, c] of Object.entries(CUTS)) {
    if (!existsSync(`${FROM}wav/${c.file}.wav`)) { miss.push(c.file); continue; }
    const x = wav(c.file), at = c.at ?? bursts(x, c);
    console.log(name.padEnd(9), at.map(([s, l]) => `${s.toFixed(2)}+${l.toFixed(2)}`).join(' '));
    add(name, c, RATE, at.map((p) => take(x, p, c)), [c.file]);
  }
  if (STORM.every((f) => existsSync(`${FROM}wav/${f}.wav`))) {
    const all = thunder();
    if (process.argv.includes('--thunder')) for (const p of all) console.log(p.file.slice(-8), `${p.a / 10}-${p.b / 10}s`, `over ${p.over.toFixed(0)}`, `crack ${p.crack.toFixed(1)}`, `top after ${p.soon}`);
    const from = new Map(STORM.map((f) => [f, wav(f)])), cut = (every) => (p) => take(from.get(p.file), [p.a / 10, (p.b - p.a) / 10], { hp: 28, fade: 2.5, rise: every === 2 ? 0.05 : 0.5, loud: -13, every });
    const near = all.filter((p) => p.b - p.at > 35).sort((a, b) => b.crack - a.crack).slice(0, 5), far = all.filter((p) => !near.includes(p) && p.b - p.a > 45 && p.over > 6).sort((a, b) => a.crack - b.crack).slice(0, 6);
    add('thunder', { id: 'WEA-07', label: 'Thunder, close' }, RATE / 2, near.map((p) => cut(2)({ ...p, a: p.at })), [...new Set(near.map((p) => p.file))]);
    add('rumble', { id: 'WEA-08', label: 'Thunder, far off' }, RATE / 4, far.map(cut(4)), [...new Set(far.map((p) => p.file))]);
  } else miss.push('the thunderstorm');
  writeFileSync(`${TO}sounds.json`, `${JSON.stringify(index, null, 1)}\n`);
  const src = existsSync(`${FROM}pdsounds/sources.json`) ? new Map(JSON.parse(readFileSync(`${FROM}pdsounds/sources.json`, 'utf8')).map((s) => [s.file.replace(/\.ogg$/, ''), s])) : new Map();
  const row = ([f, names]) => { const s = src.get(f); return `| ${s ? `[${f}](${s.page})` : f} | ${s?.author ?? '?'} | ${s?.license ?? '?'} | ${names.join(', ')} |`; };
  writeFileSync(`${TO}SOURCES.md`, `# Where the recordings come from\n\nCut from recordings on Wikimedia Commons (its PDsounds.org collection) by \`tools/cutSounds.mjs\`, which writes this list.\nThe other sounds in the game are made in code (\`src/sound/synth.js\`).\n\n| Recording | Recorded by | License | Used for |\n|---|---|---|---|\n${[...used].sort(([a], [b]) => a.localeCompare(b)).map(row).join('\n')}\n`);
  console.log(`${Object.keys(index).length} sounds, ${Object.values(index).reduce((s, v) => s + v.takes.length, 0)} takes, ${(bytes / 1e6).toFixed(1)} MB${miss.length ? `; still missing: ${miss.join(', ')}` : ''}`);
}
