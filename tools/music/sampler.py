"""Plays a score with the recordings in samples/ (see fetch-samples.mjs). Runs in Blender's Python, which has numpy
and an audio encoder (aud), so nothing else needs installing. theme.py is the score.

Each instrument is a set of recorded notes. A sustained part is played twice, from its quiet and its loud recordings, and
the two are mixed by the part's dynamics curve, so a crescendo changes the tone as well as the level."""
import glob, json, os, re
import numpy as np
import aud

SR = 44100
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
SAMPLES = os.path.join(ROOT, 'samples')
CACHE = os.path.join(SAMPLES, 'analysis.json')
STEP = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
rng = np.random.default_rng(1701)


def midi(name):
    m = re.fullmatch(r'([A-Ga-g])([#b]?)(-?\d)', name)
    return STEP[m[1].upper()] + {'#': 1, 'b': -1, '': 0}[m[2]] + 12 * (int(m[3]) + 1)


def hz(m): return 440 * 2 ** ((m - 69) / 12)
def db(x): return 10 ** (x / 20)


# ---------------------------------------------------------------- recordings
try: analysis = json.load(open(CACHE))
except Exception: analysis = {}
_loaded = {}


def load(path):
    """A recording as (stereo float array, its own rate)."""
    if path not in _loaded:
        s = aud.Sound(path)
        d = np.asarray(s.data(), np.float32)
        if d.ndim == 1: d = d[:, None]
        if d.shape[1] == 1: d = np.repeat(d, 2, 1)
        _loaded[path] = (d[:, :2], s.specs[0])
    return _loaded[path]


def envelope(x, sr, ms=10):
    n = int(sr * ms / 1000); k = len(x) // n
    return np.sqrt((x[:k * n].astype(np.float64) ** 2).sum(1).reshape(k, n).mean(1) + 1e-14)


def cents_off(x, sr, m, span=70):
    """How far (in cents) a recording of note m is from in tune, from its first harmonics."""
    n = min(len(x), int(sr * 2.5)); a = x[:n].sum(1) * np.hanning(n)
    size = 1 << 19
    f = np.abs(np.fft.rfft(a, size)); df = sr / size
    c = np.arange(-span, span + 1)
    score = np.zeros(len(c))
    for h in range(1, 9):
        fr = hz(m) * h * 2 ** (c / 1200)
        if fr[-1] > sr * .45: break
        v = np.interp(fr / df, np.arange(len(f)), f); score += v / (v.max() + 1e-12) * min(1, v.max() / f.max() * 6)
    return int(c[np.argmax(score)]), float(score.max())


def analyse(path, m):
    rel = os.path.relpath(path, SAMPLES).replace('\\', '/')
    key = f'{rel}@{m}'
    if key not in analysis:
        x, sr = load(path); e = envelope(x, sr); pk = e.max()
        on = int(np.argmax(e > pk * .03)); half = int(np.argmax(e > pk * .4))
        body = e[half + 10:half + 160]; lev = float(np.median(body)) if len(body) else float(pk)
        good = np.nonzero(e > lev * .5)[0]
        mid = x[int((half + 15) * .01 * sr):]
        c, conf = cents_off(mid if len(mid) > sr * .3 else x, sr, m) if m else (0, 0)
        analysis[key] = dict(on=on * .01, half=half * .01, level=lev, end=float(good[-1] * .01), peak=float(np.abs(x).max()), cents=c, conf=conf, length=len(x) / sr)
    return analysis[key]


def save_analysis():
    json.dump(analysis, open(CACHE, 'w'))


class Bank:
    """The recordings of one instrument: layers from quiet to loud, each {midi note: [paths]}."""
    def __init__(self, pattern, layers, octave=1, note=r'_([A-G]#?\d)[_.]', kind='sus'):
        self.kind = kind; self.layers = []
        files = sorted(glob.glob(os.path.join(SAMPLES, pattern)))
        for tag in layers:
            layer = {}
            for f in files:
                b = os.path.basename(f); n = re.search(note, b)
                if n and re.search(tag, b): layer.setdefault(midi(n[1][0].upper() + n[1][1:]) + 12 * octave, []).append(f)
            if not layer: raise SystemExit(f'no samples: {pattern} {tag}')
            self.layers.append(layer)

    def pick(self, layer, m, k=0, shift=0):
        """The nearest recording to note m (shift: rather one from a neighbouring note, so doubled players differ)."""
        L = self.layers[layer]
        near = sorted(L, key=lambda n: (abs(n - m), n))
        n = near[min(shift, len(near) - 1)]
        return L[n][k % len(L[n])], n


def resample(x, ratio, start, count):
    """count samples of x read from `start`, at `ratio` of its speed (4-point Hermite)."""
    p = start + np.arange(count) * ratio
    p = p[p < len(x) - 3]; i = p.astype(np.int64); f = (p - i)[:, None].astype(np.float32); i = np.maximum(i, 1)
    a, b, c, d = x[i - 1], x[i], x[i + 1], x[i + 2]
    return ((((b - c) * 1.5 + (d - a) * .5) * f + (a - 2.5 * b + 2 * c - .5 * d)) * f + (c - a) * .5) * f + b


def lengthen(x, sr, a, seconds):
    """Make a held note last longer by going back into its middle, crossfaded."""
    end = int(min(a['end'], a['length']) * sr) - int(.1 * sr); back = int(max(a['half'] + .6, a['end'] * .35) * sr); xf = int(.35 * sr)
    if end - back < 2 * xf: return x
    out = x[:end]; w = np.sin(np.linspace(0, np.pi / 2, xf))[:, None].astype(np.float32)
    while len(out) < seconds * sr:
        out = np.concatenate([out[:-xf], out[-xf:] * w[::-1] + x[back:back + xf] * w, x[back + xf:end]])
    return out


def place(buf, y, at):
    if at < 0: y = y[-at:]; at = 0
    y = y[:len(buf) - at]; buf[at:at + len(y)] += y


def fades(y, attack, release):
    n = min(int(attack * SR), len(y)); r = min(int(release * SR), len(y))
    if n > 1: y[:n] *= (np.sin(np.linspace(0, np.pi / 2, n)) ** 2)[:, None]
    if r > 1: y[-r:] *= (np.cos(np.linspace(0, np.pi / 2, r)) ** 2)[:, None]
    return y


def sustained(buf, bank, layer, m, t, dur, vel=1., legato=False, players=1, detune=5, spread=.014, k=0, release=.22):
    """One held note, at an even loudness (the dynamics are put on afterwards), by one or more players."""
    for p in range(players):
        path, n = bank.pick(layer, m, k, p if p < 3 else p % 3)
        a = analyse(path, n); x, sr = load(path)
        cents = a['cents'] if a['conf'] > 1 else 0
        off = (rng.normal(0, detune) if players > 1 else 0)
        ratio = 2 ** ((m - n) / 12 + (off - cents) / 1200) * sr / SR
        late = rng.normal(0, spread) + (abs(rng.normal(0, spread)) if p else 0)
        lead = min(max(a['half'] - a['on'], 0), .13)
        start = a['on'] + (lead * .75 if legato else 0); early = lead * .25 if legato else lead
        length = dur + early + release * (.75 if dur > .3 else .5)
        need = (start + length * ratio * SR / sr) + .1
        if need > a['end']: x = lengthen(x, sr, a, need + .2)
        y = resample(x, ratio, start * sr, int(length * SR))
        y = fades(y.copy(), .06 if legato else .012, release)
        place(buf, y * (vel * .08 / a['level'] / np.sqrt(players)), int((t + late - early) * SR))


def sing(y, rate, most, least=0):
    """Make a struck note ring on: let it fade at `rate` dB a second, by lifting it at most `most` dB (and holding it back at most -least)."""
    n = SR // 100; k = len(y) // n
    if k < 12: return y
    e = np.sqrt((y[:k * n].astype(np.float64) ** 2).sum(1).reshape(k, n).mean(1) + 1e-14); e = np.sqrt(np.convolve(np.pad(e ** 2, 4, mode='edge'), np.ones(9) / 9, 'valid'))
    top = int(np.argmax(e[:40])); goal = e[top] * db(-rate * np.maximum(0, np.arange(k) - top) * .01 - 3 * (np.arange(k) > top))
    g = np.clip(20 * np.log10(goal / e), least, most); g[:top + 1] = 0; g = np.convolve(np.pad(g, 10, mode='edge'), np.ones(21) / 21, 'valid')
    return y * db(np.interp(np.arange(len(y)), np.arange(k) * n + n / 2, g))[:, None].astype(np.float32)


def struck(buf, path, n, m, t, gain, ring=None, release=.25, tune=True, level=None, sings=None):
    """One struck or plucked note at its natural decay. level: bring its peak to this. sings: (rate, most), see sing()."""
    a = analyse(path, n); x, sr = load(path)
    cents = a['cents'] if tune and n and a['conf'] > 1 else 0
    ratio = 2 ** (((m or 0) - (n or 0)) / 12 - cents / 1200) * sr / SR
    length = (len(x) / sr - a['on']) * sr / SR / ratio
    if ring is not None: length = min(length, ring + release)
    y = resample(x, ratio, max(0, a['on'] - .004) * sr, int(length * SR)).copy()
    if sings: y = sing(y, *sings)
    fades(y, .001, release)
    if level: gain = gain * level / a['peak']
    place(buf, y * gain, int(t * SR))


# ---------------------------------------------------------------- mixing
def fft_size(n):
    """The next length made of small factors, which is quick to transform."""
    best = 1 << int(np.ceil(np.log2(n)))
    for a in (1, 3, 5, 9, 15, 25, 27, 45, 75, 81, 125):
        best = min(best, a << max(0, int(np.ceil(np.log2(n / a)))))
    return best


def eq(x, curve):
    """Filter a whole track: curve(frequencies) is the gain at each."""
    n = len(x); size = fft_size(n + SR); f = np.fft.rfftfreq(size, 1 / SR); g = curve(f).astype(np.float32)
    return np.stack([np.fft.irfft(np.fft.rfft(x[:, c].astype(np.float32), size) * g, size)[:n] for c in (0, 1)], 1).astype(np.float32)


def shelf(f, at, gain_db, high=True, width=1.):
    s = 1 / (1 + (np.maximum(f, 1) / at) ** (-2 / width if high else 2 / width)); return 10 ** (gain_db * s / 20)
def bell(f, at, gain_db, octaves=1.): return 10 ** (gain_db * np.exp(-.5 * (np.log2(np.maximum(f, 1) / at) / (octaves / 2)) ** 2) / 20)
def cut_low(f, at): return 1 / np.sqrt(1 + (at / np.maximum(f, 1)) ** 4)
def cut_high(f, at): return 1 / np.sqrt(1 + (f / at) ** 4)


def pan(x, p, width=1.):
    """p from -1 (left) to 1 (right); width narrows a recording's own stereo first."""
    mid = x.mean(1); side = (x[:, 0] - x[:, 1]) * .5 * width; a = (p + 1) * np.pi / 4
    return np.stack([(mid + side * (1 - abs(p) * .5)) * np.cos(a), (mid - side * (1 - abs(p) * .5)) * np.sin(a)], 1).astype(np.float32) * 1.414


def hall(seconds=2.7, seed=7):
    """A concert hall's echo: a few early reflections, then a tail that dies away faster the higher it is."""
    r = np.random.default_rng(seed); n = int(SR * seconds * 1.4); t = np.arange(n) / SR; out = np.zeros((n, 2))
    for c in (0, 1):
        spec = np.fft.rfft(r.normal(size=n)); f = np.fft.rfftfreq(n, 1 / SR)
        for lo, hi, rt in ((60, 200, 1.05), (200, 500, 1.05), (500, 1200, 1.), (1200, 2800, .86), (2800, 6000, .6), (6000, 14000, .36)):
            band = np.fft.irfft(spec * (1 / (1 + (lo / np.maximum(f, 1)) ** 6)) * (1 / (1 + (f / hi) ** 6)), n)
            out[:, c] += band * 10 ** (-3 * t / (seconds * rt))
        out[:, c] *= np.minimum(1, t / .035) ** 1.5
        out[:, c] /= np.sqrt((out[:, c] ** 2).sum())
        for _ in range(11):
            d = r.uniform(.011, .085); out[int(d * SR), c] += r.choice([-1, 1]) * .17 * np.exp(-d * 18)
    pre = int(.022 * SR); out = np.concatenate([np.zeros((pre, 2)), out])
    return out


def convolve(x, ir):
    size = fft_size(len(x) + len(ir))
    return np.stack([np.fft.irfft(np.fft.rfft(x[:, c], size) * np.fft.rfft(ir[:, c], size), size)[:len(x)] for c in (0, 1)], 1).astype(np.float32)


def loudness(x, spans=(), hop=.1, win=.4):
    """Loudness over time in LUFS-like units (K weighting), the whole's gated loudness, and that of each (from, to) in seconds."""
    y = eq(x, lambda f: cut_low(f, 38) * shelf(f, 1700, 4))
    n = int(hop * SR); p = (y.astype(np.float64) ** 2).sum(1); k = len(p) // n; p = p[:k * n].reshape(k, n).mean(1)
    w = int(win / hop); s = np.convolve(p, np.ones(w) / w, 'same') + 1e-12; lufs = lambda v: -.691 + 10 * np.log10(v)
    def gated(v):
        g = v[lufs(v) > -70]
        return float(lufs(g[lufs(g) > lufs(g.mean()) - 10].mean())) if len(g) else -99.
    return lufs(s), gated(s), [gated(s[int(a / hop):int(b / hop)]) for a, b in spans]


def smooth_gain(want, up, down):
    """Follow a gain curve (one value per block), falling at `down` and recovering at `up` per block."""
    g = np.empty_like(want); v = want[0]
    for i, w in enumerate(want): v += (w - v) * (down if w < v else up); g[i] = v
    return g


def compress(x, over_db, ratio, block=64):
    k = len(x) // block + 1; p = np.zeros((k * block, 2), np.float32); p[:len(x)] = x
    e = np.sqrt((p.astype(np.float64) ** 2).sum(1).reshape(k, block).mean(1) + 1e-12); e = np.sqrt(np.convolve(e ** 2, np.ones(40) / 40, 'same'))
    want = -np.maximum(0, 20 * np.log10(e) - over_db) * (1 - 1 / ratio)
    g = smooth_gain(want, .004, .03)
    return x * db(np.interp(np.arange(len(x)), np.arange(k) * block + block / 2, g))[:, None].astype(np.float32), float(g.min())


def limit(x, ceiling, block=32):
    k = len(x) // block + 1; p = np.zeros(k * block, np.float32); p[:len(x)] = np.abs(x).max(1)
    pk = p.reshape(k, block).max(1); want = np.minimum(1, ceiling / np.maximum(pk, 1e-9)); look = 6
    pad = np.pad(want, look, constant_values=1); low = np.min(np.stack([pad[i:i + k] for i in range(2 * look + 1)]), 0)
    g = smooth_gain(low, .004, 1.); g = np.convolve(np.pad(g, 3, mode='edge'), np.ones(7) / 7, 'valid')
    y = x * np.interp(np.arange(len(x)), np.arange(k) * block + block / 2, g)[:, None]
    return np.clip(y, -ceiling, ceiling).astype(np.float32), float(20 * np.log10(g.min()))


def write(path, x, codec='mp3', kbps=192):
    c = {'mp3': (aud.CONTAINER_MP3, aud.CODEC_MP3, aud.FORMAT_S16), 'ogg': (aud.CONTAINER_OGG, aud.CODEC_VORBIS, aud.FORMAT_FLOAT32), 'wav': (aud.CONTAINER_WAV, aud.CODEC_PCM, aud.FORMAT_S16)}[codec]
    os.makedirs(os.path.dirname(path), exist_ok=True)
    aud.Sound.buffer(np.ascontiguousarray(x, np.float32), SR).write(path, SR, aud.CHANNELS_STEREO, c[2], c[0], c[1], kbps * 1000)
