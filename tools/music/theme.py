"""Brushwood's theme song: the score, the orchestra and the mix.

  blender -b --factory-startup --python tools/music/theme.py                 play every part, mix, write assets/music/theme.mp3
  blender ... --python tools/music/theme.py -- vln1 horn                     play only these parts again, then mix
  blender ... --python tools/music/theme.py -- mix                           only mix again

It is built on one note, the F sharp the piano plays alone at the start. That note belongs to every chord in the song, so it
stays put while the harmony moves under it. The tune is that note and a four-step climb (A B D E) that always leads back to
it: the trail, and the camp at the end of it. Just before the full orchestra enters, everything stops and the note is alone
again; it also ends the piece, so the song can go round.

Notation: 'F#5:2' is a note for 2 beats; a length holds till the next one given; '+' joins a chord; 'R' rests; '|' ends a
4-beat bar (checked)."""
import os, subprocess, sys, tempfile, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sampler import *

WORK = os.path.join(SAMPLES, 'stems')
OUT = os.path.join(ROOT, 'assets', 'music', 'theme.mp3')

# ---------------------------------------------------------------- the shape: where each section starts, in beats
I, A1, A2, B1, C, H, T1, T2, K, O, END = 0, 20, 52, 84, 116, 132, 138, 170, 202, 218, 246
# (beat, beats a minute), gliding between
TEMPO = [(0, 60), (4, 66), (16, 66), (19.5, 54), (A1, 69), (A1 + 13, 70), (A1 + 15.5, 63), (A1 + 16, 70), (A1 + 28, 69), (A1 + 31.5, 61), (A2, 72), (A2 + 29, 73), (A2 + 31.5, 68),
         (B1, 75), (B1 + 16, 77), (C, 79), (C + 14, 84), (C + 16, 84), (H, 58), (H + 3.9, 58), (H + 4, 78), (H + 6, 76), (T1, 82), (T1 + 31, 82), (T2, 84), (T2 + 27, 84), (T2 + 32, 74),
         (K, 74), (K + 7, 70), (K + 8, 72), (K + 12, 70), (K + 16, 58), (O, 66), (O + 10, 66), (O + 15.5, 50), (O + 16, 58), (O + 20, 56), (END, 56)]
_b = np.arange(0, END + 1, 1 / 32)
_t = np.concatenate([[0], np.cumsum(60 / np.interp(_b[:-1] + 1 / 64, *zip(*TEMPO)) / 32)]) + .25
def at(b): return float(np.interp(b, _b, _t))
LENGTH = int((at(END) + 5.5) * SR)

# ---------------------------------------------------------------- reading the notation
def read(start, text, bars=True):
    """[(beat, [midi], beats)]"""
    out, b, d = [], start, 1.
    for bar in text.split('|'):
        was = b
        for w in bar.split():
            n, _, l = w.partition(':'); d = float(l) if l else d
            if n != 'R': out.append((b, [midi(x) for x in n.split('+')], d))
            b += d
        if bars and bar.strip() and abs(b - was - 4) > 1e-6: raise SystemExit(f'bar of {b - was} beats: {bar}')
    return out

# the tune, and the second one
TUNE = '''F#5:2 A4:.5 B4 D5 E5 | F#5:1.5 A5:.5 E5:1 D5 | D5:1.5 B4:.5 A4 B4 D5 E5 | E5:3 D5:.5 E5 |
          F#5:2 A4:.5 B4 D5 E5 | B5:1.5 A5:.5 F#5:1 D5 | G5:1 F#5:.5 E5 E5:1 D5:.5 C#5 | D5:4'''
SECOND = '''B4:1.5 D5:.5 G5:1 F#5 | E5:1.5 C#5:.5 A4:2 | D5:1.5 F#5:.5 B5:1 A5 | A5:1.5 F#5:.5 C#5:2 |
            G5:1.5 A5:.5 B5:1 D6 | A5:1.5 F#5:.5 D5:2 | G5:1 F#5 E5 G5 | F#5:1.5 E5:.5 E5:2'''
COUNTER = '''D4:.5 E4 F#4:1 A4:2 | B4:1.5 A4:.5 F#4:2 | G4:1 A4 B4:2 | A4:1 B4:.5 C#5 A4:2 |
             D4:.5 E4 F#4:1 A4:2 | G4:1.5 A4:.5 B4:2 | B4:2 A4:1 G4 | F#4:1 A4 D4:2'''
def octave(text, by): return re.sub(r'([A-G][#b]?)(\d)', lambda m: m[1] + str(int(m[2]) + by), text)

# chords, as (beats, name)
CH_TUNE = [(4, 'D'), (4, 'Bm7'), (4, 'G'), (4, 'A'), (4, 'D/F#'), (4, 'G'), (2, 'Em7'), (2, 'A'), (2, 'D'), (2, 'D/F#')]
CH_SECOND = [(4, 'G'), (4, 'A'), (4, 'Bm7'), (4, 'F#m7'), (4, 'G'), (4, 'D/F#'), (4, 'Em7'), (4, 'A')]
CH_CLIMB = [(4, 'Bb'), (4, 'C'), (8, 'D')]
def chords(start, seq):
    for d, c in seq: yield start, d, c; start += d

# ---------------------------------------------------------------- playing
class Part:
    """A held instrument: soft and loud recordings mixed by `dyn`, [(beat, 0..1)]."""
    def __init__(self, soft, loud, dyn, players=1, legato=True, detune=5, release=.22, span=22):
        self.b = [np.zeros((LENGTH, 2), np.float32) for _ in range(2)]
        self.banks = (soft, loud); self.dyn, self.players, self.legato, self.detune, self.release, self.span = dyn, players, legato, detune, release, span

    def play(self, notes, k=0, players=None, bank=None, legato=None, vel=1.):
        global rng
        prev = None
        for i, (b, ms, d) in enumerate(notes):
            t, e = at(b), at(b + d); joined = (self.legato if legato is None else legato) and prev and abs(prev[0] - b) < 1e-6 and prev[1] != ms
            strong = 1.05 if b % 4 == 0 else .97
            jit = rng.normal(0, .007)
            for m in ms:
                state = sampler.rng.bit_generator.state
                for layer, buf in enumerate(self.b):
                    sampler.rng.bit_generator.state = state           # both layers the same players, at the same moment
                    B, L = (bank or self.banks)[layer]
                    sustained(buf, B, L, m, t + jit, max(.12, e - t - (0 if d > .6 else .01)), vel * strong / np.sqrt(len(ms)) ** .7, joined, players or self.players, self.detune, k=k + i, release=self.release)
            prev = (b + d, ms)
        return self

    def done(self):
        ts = np.arange(0, LENGTH, 441) / SR; bs = np.interp(ts, _t, _b); d = np.interp(bs, *zip(*self.dyn))
        d = np.convolve(np.pad(d, 12, mode='edge'), np.ones(25) / 25, 'valid')
        w = np.clip((d - .3) / .55, 0, 1); w = w * w * (3 - 2 * w); g = db((d - 1) * self.span) * np.clip(d / .06, 0, 1)
        up = lambda v: np.interp(np.arange(LENGTH), ts * SR, v)[:, None].astype(np.float32)
        return self.b[0] * up(np.cos(w * np.pi / 2) * g) + self.b[1] * up(np.sin(w * np.pi / 2) * g)

import sampler
V = 'vsco/'
def bank2(pattern, a, b, **k): B = Bank(pattern, [a, b], **k); return (B, 0), (B, 1)
def violins(): return bank2(V + 'Strings/Violin Section/susVib/*.wav', '_v1', '_v2')
def violins_trem(): return bank2(V + 'Strings/Violin Section/Trem/*.wav', '_v1', '_v2')
def violas(): return bank2(V + 'Strings/Viola Section/susvib/*.wav', '_v1_', '_v2_')
def violas_trem(): return bank2(V + 'Strings/Viola Section/trem/*.wav', '_v1_', '_v2_')
def cellos(): return bank2(V + 'Strings/Cello Section/susvib/*.wav', '_v1_', '_v3_')

STRINGS_D = [(A1 + 16, 0), (A1 + 24, .3), (A1 + 32, .36), (A2, .4), (A2 + 14, .5), (A2 + 16, .46), (A2 + 28, .56), (A2 + 32, .5), (B1, .52), (B1 + 16, .68), (B1 + 28, .74), (B1 + 32, .66),
             (C, .5), (C + 14.5, .97), (C + 16, .97), (H, .97), (H + 4, .62), (H + 6, .95), (T1, 1), (T1 + 14, .93), (T1 + 16, 1), (T1 + 28, .92), (T2, .96), (T2 + 14, .95), (T2 + 24, 1), (T2 + 32, .98), (K, 1), (K + 8, 1.05), (K + 13, .98), (K + 16, .6),
             (O, .36), (O + 8, .4), (O + 16, .3), (O + 20, .24), (O + 24, .0), (END, 0)]

def vln1():
    p = Part(*violins(), STRINGS_D, players=3, detune=6)
    p.play(read(A1 + 16, 'R:4 | R:4 | R:4 | A4:4'), players=1)
    p.play(read(A2, 'A4:4 | A4:2 B4 | B4:4 | A4:4 | A4:4 | B4:4 | B4:2 A4 | A4:4'), players=2)
    p.play(read(B1, 'D5:4 | C#5:4 | D5:4 | C#5:2 E5 |' + SECOND.split('|\n')[1]), players=2)
    p.play(read(C, 'A4:.5 B4 D5 E5 A4 B4 D5 E5 | B4 D5 E5 F#5 B4 D5 E5 F#5 | D5 E5 F#5 A5 D5 E5 F#5 A5 | E5 F#5 A5 B5 D6 E6:.5 R:1'))
    p.play(read(H + 4, 'A4:.5 B4 D5 E5', False))
    p.play(read(T1, TUNE.rstrip()[:-4] + 'D5:2 F#5:1 A5'))
    p.play(read(T2, octave('B4:1.5 D5:.5 G5:1 F#5 | E5:1.5 C#5:.5 A4:2', 0) + '|' + SECOND.split('|', 2)[2]))
    p.play(read(K, 'D6:3 C6:.5 D6 | E6:3 D6:.5 E6 | F#6:4 | F#6:4'), players=2)
    p.play(read(K, 'D5:3 C5:.5 D5 | E5:3 D5:.5 E5 | F#5:4 | F#5:4'), players=2)
    p.play(read(O, 'D5:4 | D5:4 | B4:4 | A4:4 | A4:8', False), players=1)
    return p.done()

def vln2():
    p = Part(*violins(), STRINGS_D, players=2, detune=7)
    p.play(read(A1 + 16, 'R:4 | D4:4 | E4:2 E4 | F#4:4'), players=1)
    p.play(read(A2, 'F#4:4 | F#4:4 | G4:4 | E4:4 | F#4:4 | G4:4 | G4:2 E4 | F#4:4'))
    p.play(read(B1, 'B4:4 | A4:4 | F#4:2 B4 | A4:4 | D5:4 | A4:4 | B4:4 | D5:2 C#5'))
    p.play(read(C, 'B4+D5:4 | A4+C#5:4 | B4+D5:4 | C#5+E5:3 R:1'), bank=violins_trem(), legato=False)
    p.play(read(H + 4, 'A4:.5 B4 D5 E5', False))
    p.play(read(T1, octave(TUNE.rstrip()[:-4], -1).replace('A3', 'A3') + 'D4:2 F#4:1 A4'))
    p.play(read(T2, 'D5:4 | C#5:4 | F#5:4 | E5:4 | D5:4 | F#5:2 A5 | D5:4 | D5:2 C#5'))
    p.play(read(K, 'Bb4:4 | C5:4 | D5:4 | D5:4'))
    p.play(read(O, 'B4:4 | A4:4 | G4:4 | E4:4 | F#4:8', False), players=1)
    return p.done()

def vla():
    p = Part(*violas(), STRINGS_D, players=2)
    p.play(read(A1 + 16, 'A3:4 | B3:4 | B3:2 C#4 | A3:4'), players=1)
    p.play(read(A2, 'D4:4 | D4:4 | D4:4 | D4:2 C#4 | D4:4 | D4:4 | D4:2 C#4 | D4:4'))
    p.play(read(B1, 'G4:4 | E4:4 | D4:2 F#4 | E4:4 | B4:4 | F#4:4 | G4:4 | E4:4'))
    p.play(read(C, 'G4:4 | E4:4 | F#4:4 | G4:3 R:1'), bank=violas_trem(), legato=False)
    p.play(read(H + 4, 'A3:.5 B3 D4 E4', False))
    p.play(read(T1, 'A4+D5:4 | F#4+D5:4 | G4+B4:4 | A4+C#5:4 | A4+D5:4 | G4+D5:4 | G4+B4:2 G4+C#5 | F#4+A4:4'))
    p.play(read(T2, 'G4+B4:4 | E4+A4:4 | F#4+B4:4 | F#4+A4:4 | G4+B4:4 | F#4+A4:4 | G4+B4:4 | A4:4'))
    p.play(read(K, 'F4+Bb4:4 | G4+C5:4 | F#4+A4:4 | F#4+A4:4'))
    p.play(read(O, 'G4:4 | F#4:4 | D4:4 | D4:2 C#4 | D4:8', False), players=1)
    return p.done()

def vc():
    d = [(b, min(1.05, v + (.14 if A2 <= b < B1 else .1 if B1 <= b < C else 0))) for b, v in STRINGS_D]
    p = Part(*cellos(), d, players=2)
    p.play(read(A2, 'A3:4 | B3:2 D4 | B3:2 G3 | A3:2 C#4 | D4:3 A3:1 | B3:2 D4 | E4:2 C#4 | D4:2 A3:1 B3'))
    p.play(read(B1, octave(SECOND, -1)))
    p.play(read(C, 'A2:4 | A2:4 | A2:4 | A2:3 R:1'), legato=False)
    p.play(read(H + 4, 'A3:.5 B3 D4 E4', False))
    p.play(read(T1, octave(COUNTER, -1) if False else COUNTER))
    p.play(read(T2, 'G3:4 | A3:4 | B3:4 | F#3:2 A3 | G3:2 B3 | D4:2 A3 | E3:2 G3 | A3:4'))
    p.play(read(K, 'Bb2+F3:4 | C3+G3:4 | D3+A3:4 | D3+A3:4'))
    p.play(read(O, 'G3:4 | F#3:4 | E3:4 | A3:4 | D3:8', False), players=1)
    return p.done()

def cb():
    B = Bank(V + 'Strings/Solo Contrabass/SusVib/*.wav', ['_v1_', '_v3_'])
    d = [(b, min(1.05, v + (.1 if b < C else 0))) for b, v in STRINGS_D]
    p = Part((B, 0), (B, 1), d, players=2, detune=4)
    p.play(read(A2 + 16, 'F#2:4 | G2:4 | E2:2 A2 | D2:2 F#2'), players=1)
    p.play(read(B1, 'G2:4 | A2:4 | B2:4 | F#2:4 | G2:4 | F#2:4 | E2:4 | A1:4'))
    p.play(read(C, 'A1:4 | A1:4 | A1:4 | A1:3 R:1'), legato=False)
    p.play(read(T1, 'D2:4 | B1:4 | G1:4 | A1:4 | F#1:4 | G1:4 | E1:2 A1 | D2:2 F#1'))
    p.play(read(T2, 'G1:4 | A1:4 | B1:4 | F#1:4 | G1:4 | F#1:4 | E1:4 | A1:4'))
    p.play(read(K, 'Bb1:4 | C2:4 | D2:4 | D2:4'))
    p.play(read(O, 'G2:4 | F#2:4 | E2:4 | A1:4 | D2:8', False), players=1)
    return p.done()

def short(buf, bank, seq, level=.3, per=2):
    """Bouncing bows: [(beat, midi, how hard)]"""
    for i, (b, m, v) in enumerate(seq):
        for p in range(per):
            path, n = bank.pick(1 if v > .55 else 0, m, i + p, p)
            struck(buf, path, n, m, at(b) + rng.normal(0, .007) + p * .006, v / np.sqrt(per), ring=.5, level=level)

def spic():
    """Cellos and violas driving underneath, once the whole orchestra is in."""
    buf = np.zeros((LENGTH, 2), np.float32)
    lo = Bank(V + 'Strings/Cello Section/spic/*.wav', ['_v1_', '_v2_'], note=r'_([A-G]#?\d)_'); hi = Bank(V + 'Strings/Viola Section/spic/*.wav', ['_v1_', '_v2_'])
    fig = {'D': 'D2 A2 D3 A2 F#3 A2 D3 A2', 'Bm7': 'B2 F#3 B3 F#3 D4 F#3 B3 F#3', 'G': 'G2 D3 G3 D3 B3 D3 G3 D3', 'A': 'A2 E3 A3 E3 C#4 E3 A3 E3', 'D/F#': 'F#2 D3 A3 D3 D4 D3 A3 D3',
           'Em7': 'E2 B2 E3 B2 G3 B2 E3 B2', 'F#m7': 'F#2 C#3 F#3 C#3 A3 C#3 F#3 C#3', 'Bb': 'Bb2 F3 Bb3 F3 D4 F3 Bb3 F3', 'C': 'C3 G3 C4 G3 E4 G3 C4 G3'}
    up = {'D': 'A4 D5', 'Bm7': 'B4 D5', 'G': 'G4 B4', 'A': 'A4 C#5', 'D/F#': 'A4 D5', 'Em7': 'G4 B4', 'F#m7': 'A4 C#5', 'Bb': 'F4 Bb4', 'C': 'G4 C5'}
    low, high = [], []
    for s, seq in ((T1, CH_TUNE), (T2, CH_SECOND), (K, CH_CLIMB[:2])):
        for b, d, c in chords(s, seq):
            f = [midi(x) for x in fig[c].split()]; u = [midi(x) for x in up[c].split()]
            for i in range(int(d * 2)): low.append((b + i / 2, f[i % 8], 1. if i % 4 == 0 else .72))
            if s != T1: high += [(b + i / 4, u[(i // 2) % 2], .8 if i % 4 == 0 else .5) for i in range(int(d * 4))]
    for i in range(24): low.append((C + 2 + i / 2 if i < 24 else 0, midi('A2'), .4 + i * .024))
    short(buf, lo, low); short(buf, hi, high, .2)
    return buf

def horn():
    B = Bank(V + 'Brass/F Horn/sus/*.wav', ['_v1_', '_v3_|A0_v1|D4_v1|F4_v1'])
    p = Part((B, 0), (B, 1), [(B1 - 1, .5), (B1, .56), (B1 + 16, .68), (B1 + 26, .76), (B1 + 32, .62), (C, .5), (C + 14.5, .95), (C + 16, .9), (H + 4, .7), (H + 6, .98), (T1, .95), (T2, 1), (K, 1), (K + 8, 1.05), (K + 13, 1), (K + 16, .55), (O, .4)], players=4, detune=6)
    p.play(read(B1, octave(SECOND, -1)), players=2)
    p.play(read(C, 'A3:4 | A3:2 C#4 | D4:4 | E4:3 R:1'))
    p.play(read(H + 4, 'A3:.5 B3 D4 E4', False))
    p.play(read(T1, COUNTER))
    p.play(read(T2, octave(SECOND, -1)))
    p.play(read(K, 'F4:4 | G4:4 | F#4:2 A3:.5 B3 D4 E4 | F#4:4'))
    return p.done()

def trpt():
    B = Bank(V + 'Brass/Trumpet/susvib/*.wav', ['_v1_', '_v2_'])
    p = Part((B, 0), (B, 1), [(C + 4, .4), (C + 14.5, .92), (H + 4, .6), (H + 6, .92), (T1, .92), (T1 + 28, .88), (T2, .8), (T2 + 14, .84), (T2 + 16, .95), (K, .97), (K + 8, 1.02), (K + 13, 1), (K + 16, .55), (O, .4)], players=2, detune=5)
    p.play(read(C, 'R:4 | R:4 | F#4:4 | A4:3 R:1'))
    p.play(read(H + 4, 'A3:.5 B3 D4 E4', False))
    p.play(read(T1, octave(TUNE, -1)))
    p.play(read(T2, 'F#4:4 | R:2 E4:.5 F#4 A4:1 | F#4:4 | R:2 C#4:.5 E4 F#4:1 |' + octave(SECOND.split('|\n')[1], -1)))
    p.play(read(K, 'D5:3 C5:.5 D5 | E5:3 D5:.5 E5 | F#5:4 | F#5:4'))
    return p.done()

LOW = {'D': 'D3+F#3+A3', 'Bm7': 'B2+F#3+A3', 'G': 'G2+D3+B3', 'A': 'A2+E3+C#4', 'D/F#': 'F#2+D3+A3', 'Em7': 'E3+G3+B3', 'F#m7': 'F#2+C#3+A3', 'Bb': 'Bb2+F3+D4', 'C': 'C3+G3+E4'}
def tbn():
    B = Bank(V + 'Brass/Tenor Trombone/sus/*.wav', ['_v1_', '_v3_|A#0_v2|C#1_v2'])
    p = Part((B, 0), (B, 1), [(C, .4), (C + 14.5, .92), (T1 - .1, .92), (T1 + 28, .88), (T2, .88), (T2 + 24, .95), (K, .98), (K + 8, 1.04), (K + 13, 1), (K + 16, .5)], players=1)
    p.play(read(C, 'R:4 | A2+E3:4 | A2+F#3:4 | A2+E3+G3:3 R:1'))
    for s, seq in ((T1, CH_TUNE), (T2, CH_SECOND), (K, CH_CLIMB)):
        p.play([(b, [midi(x) for x in LOW[c].split('+')], d) for b, d, c in chords(s, seq)])
    return p.done()

def tuba():
    B = Bank(V + 'Brass/Tuba/sus/*.wav', ['_v1_', '_v3_|F0_v1|D3_v1'])
    p = Part((B, 0), (B, 1), [(C, .4), (C + 14.5, .9), (T1 - .1, .9), (T2, .9), (K, .98), (K + 13, 1), (K + 16, .5)], players=1)
    p.play(read(C + 8, 'A1:4 | A1:3 R:1'))
    p.play(read(T1, 'D2:4 | B1:4 | G1:4 | A1:4 | F#1:4 | G1:4 | E2:2 A1 | D2:2 F#1'))
    p.play(read(T2, 'G1:4 | A1:4 | B1:4 | F#1:4 | G1:4 | F#1:4 | E2:4 | A1:4'))
    p.play(read(K, 'Bb1:4 | C2:4 | D2:4 | D2:4'))
    return p.done()

def winds():
    """Flute, oboe and clarinet: answers and doublings."""
    F = Bank(V + 'Woodwinds/Flute/susvib/*.wav', ['_v1_']); Ob = Bank(V + 'Woodwinds/Oboe/Vib/*.wav', ['_v1_', '_v3_']); Cl = Bank(V + 'Woodwinds/Clarinet/susLong/*.wav', ['_v1_', '_v3_'])
    f = Part((F, 0), (F, 0), [(A2 + 15, .6), (A2 + 24, .72), (A2 + 32, .6), (B1, .6), (C, .7), (C + 14, .95), (H + 4, .8), (T1, 1), (K + 13, 1), (K + 16, .6)], detune=4)
    f.play(read(A2 + 16, TUNE.split('|\n')[1]))
    f.play(read(B1, 'R:4 | R:2 E5:.5 F#5 A5:1 | R:4 | R:2 E5:.5 F#5 A5:1 | R:4 | R:2 D5:.5 E5 F#5:1 | R:4 | R:2 A4:.5 B4 D5 E5'))
    f.play(read(C + 8, 'D5:.5 E5 F#5 A5 D5 E5 F#5 A5 | E5 F#5 A5 B5 D6 E6:.5 R:1')); f.play(read(T1, octave(TUNE, 1)))
    f.play(read(T2 + 16, octave(SECOND.split('|\n')[1], 1).replace('D7', 'D6'))); f.play(read(K, 'D6:3 C6:.5 D6 | E6:3 D6:.5 E6 | F#6:4 | F#6:4'))
    o = Part((Ob, 0), (Ob, 1), [(B1, .55), (B1 + 32, .7), (C, .6), (C + 14, .9), (T1, .9), (K + 13, .95), (K + 16, .5)])
    o.play(read(B1, 'R:4 | R:2 C#5:.5 D5 E5:1 | R:4 | R:2 C#5:.5 E5 F#5:1 | B4:4 | A4:4 | B4:4 | A4:4')); o.play(read(T1, TUNE)); o.play(read(T2, SECOND)); o.play(read(K, 'Bb4:4 | C5:4 | D5:4 | D5:4'))
    c = Part((Cl, 0), (Cl, 1), [(A2 + 16, .45), (A2 + 32, .5), (B1, .5), (B1 + 32, .65), (T1, .85), (K + 13, .9), (K + 16, .5)])
    c.play(read(A2 + 16, 'A4:4 | G4:4 | G4:2 E4 | F#4:4')); c.play(read(B1, 'D4:4 | C#4:4 | D4:4 | C#4:4 | G4:4 | F#4:4 | G4:4 | E4:4'))
    c.play(read(T1, octave(COUNTER, 0))); c.play(read(T2, 'D5:4 | C#5:4 | D5:4 | C#5:4 | D5:4 | D5:4 | B4:4 | C#5:4'))
    return pan(f.done(), -.2) * 1. + pan(o.done(), .12) * .6 + pan(c.done(), .22) * .6

# ---------------------------------------------------------------- piano, guitar, harp
LH = {'D': 'D2 A2 D3 F#3 A3 F#3 D3 A2', 'Bm7': 'B1 F#2 D3 F#3 A3 F#3 D3 F#2', 'G': 'G2 D3 G3 B3 D4 B3 G3 D3', 'A': 'A2 E3 A3 B3 C#4 B3 A3 E3', 'D/F#': 'F#2 D3 A3 D4 F#4 D4 A3 D3', 'Em7': 'E2 B2 G3 D4', 'F#m7': 'F#2 C#3 A3 C#4 E4 C#4 A3 C#3'}
P_LAYERS = [(.1, 2), (.3, 5), (.5, 8), (.68, 11), (.86, 14), (1., 16)]

def piano():
    buf = np.zeros((LENGTH, 2), np.float32)
    banks = [Bank('salamander/Samples/*.flac', [f'v{l}\\.'], 0, r'^([A-G]#?\d)v') for _, l in P_LAYERS]
    pedal = sorted({0, 4, 8, 12, 16, 18, H, H + 4, *(b for s, q in ((A1, CH_TUNE), (A2, CH_TUNE), (B1, CH_SECOND), (T1, CH_TUNE), (T2, CH_SECOND), (K, CH_CLIMB)) for b, _, _ in chords(s, q)), *range(C, C + 16, 4), O, O + 4, O + 8, O + 12, O + 16, O + 20, END + 9})
    def hit(b, m, v, late=0., ring=None, d=0):
        """v: how hard, 0..1. The pedal holds it to the next change of chord."""
        i = int(np.argmin([abs(v - x) for x, _ in P_LAYERS])); path, n = banks[i].pick(0, m)
        up = next(x for x in pedal if x > b + 1e-6); end = max(at(up), at(b + d)) + .05
        struck(buf, path, n, m, at(b) + late + rng.normal(0, .004), db((v - P_LAYERS[i][0]) * 22), ring=(ring or end - at(b)), release=.35, tune=False, sings=(9, 12) if m >= 70 else None)
    def line(start, text, v, bars=True, late=.008):
        for b, ms, d in read(start, text, bars):
            top = max(ms); soft = (0 if b % 2 == 0 else -.05) + rng.normal(0, .015) + (top - 76) * .004
            for m in ms: hit(b, m, v + soft - (0 if m == top else .16), late, d=d)
    note = midi('F#5')
    far = hall(5.5, 11)
    def alone(b, v, seconds, late=0.):
        """The note by itself: this recording dies away fast, so its overtones are each made to ring on, in a bigger hall."""
        i = int(np.argmin([abs(v - x) for x, _ in P_LAYERS])); y = np.zeros((int((seconds + .6) * SR), 2), np.float32)
        for near, much in ((0, 1.), (1, .45), (2, .3)):                 # the notes either side, brought to this pitch, fill it out
            path, n = banks[i].pick(0, note, shift=near); struck(y, path, n, note, .01, much * db((v - P_LAYERS[i][0]) * 22), tune=False)
        f0 = hz(note); out = np.zeros_like(y)
        for lo, hi, rate, most in ((0, .6, 0, 0), (.6, 1.5, 4.5, 40), (1.5, 2.5, 7, 30), (2.5, 4.5, 10, 20), (4.5, 99, 0, 0)):
            band = eq(y, lambda f: np.sqrt(1 / (1 + (f / (hi * f0)) ** 16)) * (np.sqrt(1 / (1 + (lo * f0 / np.maximum(f, 1)) ** 16)) if lo else 1))
            out += sing(band, rate, most) if most else band
        fades(out, .001, .6); full = np.zeros((len(out) + 5 * SR, 2), np.float32); full[:len(out)] = out
        place(buf, sing(full + convolve(full, far) * .3, 5, 6, -9)[:len(out) + SR // 5] if b != O + 21 else sing(full + convolve(full, far) * .3, 5, 6, -9), int((at(b) + late) * SR))
    # alone; then the same note as the chords arrive under it
    alone(0, .74, at(4) - at(0)); hit(4, note, .58); hit(8, note, .55); hit(12, note, .57); hit(16, note, .5)
    line(4, 'G2+D3:1 B3 D4 B3 | B2+F#3:1 A3 D4 A3 | E2+B2:1 G3 D4 G3 | A2+E3:1 B3 R:2', .34)
    line(18, 'A4:.5 B4 D5 E5', .42, False)
    def left(s, seq, v, swell=0.):
        for b, d, c in chords(s, seq):
            f = LH[c].split(); f = f[:4] if d == 2 else f
            for i, x in enumerate(f[:int(d * 2)]): hit(b + i / 2, midi(x), v + swell * (b - s) / 32 + (.07 if i == 0 else 0) + rng.normal(0, .02) - (.03 if i % 2 else 0))
    # the tune, by itself
    line(A1, TUNE, .56)
    line(A1, 'A4+D5:4 | D5:4 | G4:4 | A4+C#5:4 | A4+D5:4 | D5+G5:4 | B4:2 G4 | F#4+A4:4', .3); left(A1, CH_TUNE, .33, .06)
    # again, with friends: simpler underneath, where the guitar has the arpeggio
    line(A2, octave(TUNE.split('|\n')[0], 0) + '| R:4 | R:4 | R:4 | R:4', .6)
    line(A2, 'D3+A3:2 A4 | B2+F#3:2 A4 | G2+D3:2 G4 | A2+E3:2 A4 | F#2+D3:2 A4 | G2+D3:2 G4 | E2+B2:2 A2+E3 | D3+A3:2 F#2+D3', .42)
    line(A2 + 16, 'F#5:2 D5 | B5:2 F#5 | G5:2 E5 | D5:4', .4)
    # the note tolls through the second tune, whatever the chord
    for i in range(8): hit(B1 + i * 4, note, .55 + i * .02); hit(B1 + i * 4 + 2, note, .42 + i * .02)
    left(B1, CH_SECOND[:-2], .42, .15); line(B1 + 24, 'E2:.5 B2 G3 B3 E4 B3 G3 B2 | A2 E3 A3 C#4 E4 C#4 A3 E3', .56)
    line(C, 'A1+A2:1 E3 A3 E3 | A1+A2:1 E3 A3 E3 | A1+A2:1 F#3 A3 F#3 | A1+A2:1 G3 A3:1 R', .62); line(C, 'D5:.5 E5 F#5 A5 D5 E5 F#5 A5 | ' * 3 + 'E5 F#5 A5 B5 D6 E6 R:1', .58)
    # alone again
    alone(H, .82, at(H + 4) - at(H) + .4, .1)
    line(H + 4, 'A4:.5 B4 D5 E5', .7, False)
    root = {'D': 'D2', 'Bm7': 'B1', 'G': 'G1', 'A': 'A1', 'D/F#': 'F#1', 'Em7': 'E1', 'F#m7': 'F#1', 'Bb': 'A#1', 'C': 'C2'}
    tri = {'D': 'A4+D5+F#5', 'Bm7': 'B4+D5+F#5', 'G': 'B4+D5+G5', 'A': 'A4+C#5+E5', 'D/F#': 'A4+D5+F#5', 'Em7': 'B4+D5+G5', 'F#m7': 'A4+C#5+F#5', 'Bb': 'A#4+D5+F5', 'C': 'C5+E5+G5'}
    for s, seq in ((T1, CH_TUNE), (T2, CH_SECOND), (K, CH_CLIMB)):
        for b, d, c in chords(s, seq):
            r = midi(root[c]); hit(b, r, .88); hit(b, r + 12, .85)
            for q in range(int(d)):
                if s == K and q > 3: break
                for m in tri[c].split('+'): hit(b + q, midi(m), .8 if q == 0 else .66); hit(b + q + .5, midi(m) + 12, .5) if m == tri[c].split('+')[1] or s != T1 else None
    # and home
    line(O, 'F#5:2 A4:.5 B4 D5 E5 | F#5:2 D5 | G5:1 F#5 E5 D5 | E5:2 A4:.5 B4 D5 E5 |', .47)
    line(O, 'G2:.5 D3 G3 B3 D4:2 | F#2:.5 D3 A3 D4 A3:2 | E2:.5 B2 G3 B3 D4:2 | A2:.5 E3 A3 C#4 R:2 | D2+A2:1 D3 A3 D4', .3)
    hit(O + 16, note, .46, .03); alone(O + 21, .56, 6.5)
    return buf

GTR = {'D': 'D3 A3 D4 F#4', 'Bm7': 'B2 F#3 A3 D4 F#4', 'G': 'G2 B2 D3 G3 B3 G4', 'A': 'A2 E3 A3 C#4 E4', 'D/F#': 'F#2 A2 D3 A3 D4 F#4', 'Em7': 'E2 B2 E3 G3 D4 E4', 'F#m7': 'F#2 C#3 E3 A3 C#4', 'Bb': 'Bb2 F3 Bb3 D4 F4', 'C': 'C3 E3 G3 C4 E4'}
def gtr():
    """The campfire guitar: picked quietly, then strummed under the whole orchestra."""
    buf = np.zeros((LENGTH, 2), np.float32); B = Bank('shinyguitar/Samples/acoustic/*_1.wav', [f'_vl{i}_' for i in (1, 2, 3, 4)], 0, r'^([a-g]b?\d)_'); n = [0]
    def pluck(b, m, v, late, ring):
        n[0] += 1; path, k = B.pick(min(3, int(v * 4)), m, n[0]); struck(buf, path, k, m, at(b) + late + rng.normal(0, .005), v ** 1.2, ring=ring, release=.2, level=.4)
    def pick(s, seq, v, until=99):
        for b, d, c in chords(s, seq):
            if b - s >= until: break
            g = [midi(x) for x in GTR[c].split()]; top = g[-3:]; bass = [g[0], g[1]]
            for i in range(int(d * 2)):
                m = bass[(i // 4) % 2] if i % 4 == 0 else top[(0, 1, 2, 1)[i % 4] if i % 8 < 4 else (0, 2, 1, 2)[i % 4]]
                pluck(b + i / 2, m, v + (.12 if i % 4 == 0 else 0) + rng.normal(0, .03), 0, at(b + d) - at(b + i / 2) if i % 4 == 0 else 1.6)
    pick(A2, CH_TUNE, .5); pick(B1, CH_SECOND, .55)
    for s, seq in ((T1, CH_TUNE), (T2, CH_SECOND), (K, CH_CLIMB)):
        for b, d, c in chords(s, seq):
            g = [midi(x) for x in GTR[c].split()]
            for q, down, v in ((0, 1, .85), (1, 1, .6), (1.5, 0, .5), (2.5, 0, .5), (3, 1, .7), (3.5, 0, .5)):
                if q >= min(d, 4): break
                for i, m in enumerate(g if down else g[::-1][:4]): pluck(b + q, m, v, i * (.011 if down else .008), 1.2 if q or s != K else 4)
    pick(O, [(4, 'G'), (4, 'D/F#'), (4, 'Em7'), (4, 'A')], .38)
    for i, m in enumerate(GTR['D'].split()): pluck(O + 16, midi(m), .4, i * .05, 6)
    return buf

def harp():
    """Harp runs into the big moments, and bells on the note."""
    buf = np.zeros((LENGTH, 2), np.float32); B = Bank(V + 'Strings/Harp/*.wav', ['KS'], 0); G = Bank(V + 'Percussion/Glock/*.wav', ['glock'], 1)
    def h(b, m, v, late=0): path, n = B.pick(0, m); struck(buf, path, n, m, at(b) + late, v, ring=2.5, level=.4)
    def g(b, m, v): path, n = G.pick(0, m); struck(buf, path, n, m, at(b), v, ring=4, level=.25)
    run = [midi(x) for x in 'D3 E3 F#3 A3 B3 D4 E4 F#4 A4 B4 D5 E5 F#5 A5 B5 D6 E6'.split()]
    for b, d, v in ((B1, 1.5, .4), (T1, 1.6, .8), (T1 + 16, 1.4, .7), (T2, 1.6, .75), (T2 + 16, 1.4, .75), (K + 8, 2, .9)):
        for i, m in enumerate(run): h(b - d + d * i / len(run), m, v * (.6 + .4 * i / len(run)))
    for s, seq in ((A2 + 16, CH_TUNE[4:]), (B1, CH_SECOND)):
        for b, d, c in chords(s, seq):
            for i, x in enumerate(GTR[c].split()[-3:]): h(b + (i + 1) * .5 if d == 2 else b + 1 + i * .5, midi(x) + 12, .42)
    for i in range(4, 8): g(B1 + i * 4, midi('F#6'), .35 + (i - 4) * .05)
    for b in (T1, T1 + 16, *range(T2, T2 + 32, 4), K + 8): g(b, midi('F#6'), .8)
    for b, ms, d in read(T1, octave(TUNE, 1)):
        if ms[0] <= midi('B6') and d >= 1: g(b, ms[0], .5)
    return buf

def perc():
    buf = np.zeros((LENGTH, 2), np.float32); P = V + 'VSCO 1 Percussion/'
    f = lambda p: os.path.join(SAMPLES, p)
    drums = {1: 41.46, 2: 46.81, 3: 49.49, 4: 52.42, 5: 54.58}
    def timp(b, name, v, roll=0):
        m = midi(name); i = min(drums, key=lambda k: abs(drums[k] - m)); up = m - drums[i]; hard = 'v3' if v > .45 or i == 1 else 'v1'
        if roll:
            x, sr = load(f(V + f'Percussion/Timpani/Rolls/Timpani{i}_Roll_{"v4" if i == 5 else "v5"}_rr1_Sum.wav')); r = 2 ** (up / 12) * sr / SR; n = int((at(b + roll) - at(b)) * SR)
            y = resample(x, r, .2 * sr, n + int(.3 * SR)).copy(); y *= np.interp(np.arange(len(y)), [0, n], [db(-26), 1])[:, None] ** (1 if v > 0 else 0); fades(y, .05, .3); place(buf, y * abs(v) * 1.6, int(at(b) * SR))
        else: struck(buf, f(V + f'Percussion/Timpani/Timpani{i}_Hit_{hard}_rr{1 + int(b * 2) % 2}_Sum.wav'), 0, up, at(b), v, ring=3, tune=False, level=.6)
    def hit(name, b, v, ring=None, level=.6): struck(buf, f(P + name + '.wav'), 0, 0, at(b), v, ring=ring, release=.6, tune=False, level=level)
    def swell(b, v, length):
        """A cymbal roll that grows till beat b."""
        x, sr = load(f(P + 'varMetal/Cymbals/susp/susp_hit_softmall_roll4_fff_long.wav')); n = int((at(b) - at(b - length)) * SR); y = resample(x, sr / SR, 9.4 * sr - n * sr / SR, n + int(1.2 * SR)).copy()
        y *= np.interp(np.arange(len(y)), [0, n, n + int(1.2 * SR)], [.02, 1, 0])[:, None] ** 1.5; place(buf, y * v, int(at(b) * SR) - n)
    swell(A2, .16, 4); swell(B1, .28, 6); swell(B1 + 16, .25, 5); swell(C + 15, 1., 12); swell(T1, .95, 2); swell(T2, .8, 5); swell(K, .8, 4); swell(K + 8, 1., 6)
    for b, n in ((B1 + 16, 'G2'), (B1 + 20, 'F#2'), (B1 + 24, 'E2'), (B1 + 28, 'A2')): timp(b, n, .3)
    timp(C, 'A2', .8, 15); timp(H + 4, 'A2', .8, 2)
    roots = {'D': 'D3', 'Bm7': 'B2', 'G': 'G2', 'A': 'A2', 'D/F#': 'F#2', 'Em7': 'E2', 'F#m7': 'F#2', 'Bb': 'Bb2', 'C': 'C3'}
    for s, seq in ((T1, CH_TUNE), (T2, CH_SECOND), (K, CH_CLIMB[:2])):
        for b, d, c in chords(s, seq):
            timp(b, roots[c], .85)
            if d == 4: timp(b + 2.5, roots[c], .45); timp(b + 3, roots[c], .55); (timp(b + 3.5, 'A2', .5) if (b - s) % 8 == 4 else None)
            hit('drums/bass/bdrum_ff_1' if (b - s) % 8 == 0 else 'drums/bass/bdrum_mp_1', b, .8 if (b - s) % 8 == 0 else .5, 2.5)
    timp(K + 8, 'D3', 1.); timp(K + 8, 'D3', .8, 8); hit('drums/bass/bdrum_fff_1', K + 8, 1.); hit('drums/bass/bdrum_fff_1', K + 16, .5)
    for b, v in ((T1, .9), (T1 + 16, .6), (T2, .8), (T2 + 16, .65), (K, .7), (K + 4, .7), (K + 8, 1.)): hit('varMetal/Cymbals/clash/crash_hit_fff_loose' if v > .75 else 'varMetal/Cymbals/clash/crash_hit_ff_loose', b, v)
    hit('varMetal/triangle/1/triangle1_hit_mp', A2, .1); hit('varMetal/triangle/1/triangle1_hit_mp', B1, .12)
    return buf

# ---------------------------------------------------------------- the mix
# where: left to right. level: how loud it is (LUFS) over the section named. wet: how much hall.
STEMS = {
    #         play   where  width level  section    wet   tone
    'piano': (piano, -.16, .85, -20.5, (A1, A2), .26, lambda f: cut_low(f, 28) * bell(f, 280, -1.5) * shelf(f, 5000, 1.5)),
    'gtr':   (gtr, .32, .8, -26.5, (A2, B1), .22, lambda f: cut_low(f, 75) * bell(f, 200, -2) * shelf(f, 5000, 2)),
    'vln1':  (vln1, -.42, .9, -18.5, (T1, T2), .34, lambda f: cut_low(f, 150) * bell(f, 3000, -1.5) * shelf(f, 9000, 1.5)),
    'vln2':  (vln2, -.16, .9, -22.5, (T1, T2), .34, lambda f: cut_low(f, 140) * bell(f, 3000, -1)),
    'vla':   (vla, .18, .9, -24, (T1, T2), .34, lambda f: cut_low(f, 100)),
    'vc':    (vc, .4, .9, -23, (T1, T2), .32, lambda f: cut_low(f, 50) * bell(f, 250, -1.5)),
    'cb':    (cb, .45, .6, -23.5, (T1, T2), .25, lambda f: cut_low(f, 28)),
    'spic':  (spic, .25, .9, -25, (T1, T2), .26, lambda f: cut_low(f, 60)),
    'horn':  (horn, -.3, .9, -20.5, (T1, T2), .42, lambda f: cut_low(f, 70) * bell(f, 350, -1.5)),
    'trpt':  (trpt, .2, .7, -21, (T1, T2), .38, lambda f: cut_low(f, 120) * bell(f, 3200, -1.5) * cut_high(f, 13000)),
    'tbn':   (tbn, .34, .8, -23.5, (T1, T2), .36, lambda f: cut_low(f, 55) * bell(f, 300, -1)),
    'tuba':  (tuba, .38, .6, -27, (T1, T2), .32, lambda f: cut_low(f, 32)),
    'winds': (winds, -.05, 1., -24.5, (T1, T2), .36, lambda f: cut_low(f, 170)),
    'harp':  (harp, -.5, .9, -29, (T1, T2), .36, lambda f: cut_low(f, 90)),
    'perc':  (perc, .05, 1., -21, (T1, T2), .32, lambda f: cut_low(f, 28) * shelf(f, 6000, -1.5)),
}
# parts that step back (or forward) along the way: [(beat, dB)]
RIDES = {
    'piano': [(B1 - 1, 0), (B1, -5.5), (C, -5.5), (C + 15, -4), (H - .1, -4), (H, 0), (H + 4, 0), (T1, -7), (K, -7), (K + 14, -5), (O, 0)],
    'gtr': [(B1 - 1, 0), (B1, -3), (C, -3), (T1, -6.5), (K + 12, -6.5), (O, -1)],
    'vln1': [(A2, 0), (B1, 0), (T1, 0), (K - .5, 0), (K, -3.5), (END, -3.5)],
    'horn': [(B1, 3.5), (C, 2), (T1, 0)],
    'vc': [(A1, 2.5), (B1, 2.5), (C, 1), (T1, 0)],
    'winds': [(A2, 2), (B1, 4), (C, 2), (T1, 0)],
    'harp': [(A2, 3), (B1, 5), (C, 0), (K, 0), (K + 8, -2)],
}
SECTIONS = dict(intro=(I, A1), piano=(A1, A2), guitar=(A2, B1), second=(B1, C), build=(C, H), hush=(H, H + 4), full=(T1, T2), full2=(T2, K), peak=(K, O), home=(O, END))

def curve(points):
    """A level that glides between (beat, dB) points, as a gain for every sample."""
    s = np.arange(0, LENGTH + 441, 441); v = db(np.interp(np.interp(s / SR, _t, _b), *zip(*points)))
    return np.interp(np.arange(LENGTH), s, v)[:, None].astype(np.float32)

def mix():
    from concurrent.futures import ThreadPoolExecutor
    dry = np.zeros((LENGTH, 2), np.float32); wet = np.zeros((LENGTH, 2), np.float32); began = time.time()
    spans = [(at(a), at(b)) for a, b in SECTIONS.values()]
    def ready(name):
        _, where, width, level, over, _, tone = STEMS[name]
        x = pan(eq(np.load(os.path.join(WORK, name + '.npy')), tone), where, width); x -= x.mean(0)
        if name in RIDES: x *= curve(RIDES[name])
        ref = (at(over[0]), at(over[1])); _, _, (r, *each) = loudness(x, [ref, *spans]); return name, x * np.float32(db(level - r)), [v + level - r for v in each]
    print('loudness by section   ' + ' '.join(f'{s:>7}' for s in SECTIONS))
    with ThreadPoolExecutor(4) as pool:
        names = list(STEMS)
        for i in range(0, len(names), 4):                          # a few at a time, to go easy on memory
            for name, x, row in pool.map(ready, names[i:i + 4]):
                dry += x; wet += x * STEMS[name][5]; print(f'  {name:18}  ' + ' '.join(f'{v:7.1f}' if v > -65 else '      .' for v in row))
    echo = eq(convolve(wet, hall()), lambda f: cut_low(f, 130) * cut_high(f, 9000))
    x = dry + echo * 1.0
    x = eq(x, lambda f: bell(f, 320, -1, 1.5) * shelf(f, 90, 1, False) * shelf(f, 3500, 2.5))
    # ride the quiet beginning up a little, so it isn't lost beside the end
    ts = [at(b) for b in (0, A2, B1, C, H, H + 4, T1, O, O + 4, END)]; ride = [0, 0, .5, 0, 2, 0, .3, 1.8, 1.5, 1.5]
    x *= db(np.interp(np.arange(LENGTH) / SR, ts, ride))[:, None].astype(np.float32)
    x *= db(-15.5 - loudness(x)[1]); x, c = compress(x, -13, 1.6); x *= db(-15.5 - loudness(x)[1]); x, l = limit(x, db(-2.4))
    x = x[:int((at(END) + 2) * SR)]; n = int(2 * SR); x[-n:] *= (np.cos(np.linspace(0, np.pi / 2, n)) ** 2)[:, None]
    np.save(os.path.join(WORK, 'mix.npy'), x)
    _, total, each = loudness(x, spans)
    print('  the whole           ' + ' '.join(f'{v:7.1f}' for v in each))
    print('  starts at (s)       ' + ' '.join(f'{a:7.1f}' for a, _ in spans))
    print(f'{len(x) / SR:.1f} s, {total:.1f} LUFS, peak {20 * np.log10(np.abs(x).max()):.1f} dB; compressor at most {c:.1f} dB, limiter {l:.1f} dB')
    write(OUT, x, 'mp3', 160); print('wrote', OUT, os.path.getsize(OUT) // 1024, f'KB; mixed in {time.time() - began:.0f} s')

if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    os.makedirs(WORK, exist_ok=True); began = time.time()
    if args[:1] == ['play']:                                       # one process's share of the parts
        for n in args[1:]:
            sampler.rng = rng = np.random.default_rng(sum(map(ord, n))); t = time.time(); x = STEMS[n][0]()
            np.save(os.path.join(WORK, n + '.npy'), x.astype(np.float32)); print(f'  {n} {time.time() - t:.0f} s, peak {np.abs(x).max():.2f}', flush=True)
            sampler._loaded.clear()
        json.dump(analysis, open(CACHE + '.' + args[1], 'w'))
    else:
        want = [a for a in args if a != 'mix'] or ([] if args else list(STEMS)); import bpy
        weight = dict(vln1=9, horn=8, vln2=6, vla=6, vc=5, spic=6, piano=7, gtr=4, winds=5, trpt=4, tbn=4, cb=4, perc=3, harp=2, tuba=2); shares = [[] for _ in range(4)]
        for n in sorted(want, key=lambda n: -weight[n]): min(shares, key=lambda s: sum(weight[k] for k in s)).append(n)
        jobs = [subprocess.Popen([bpy.app.binary_path, '-b', '--factory-startup', '--python-exit-code', '1', '--python', os.path.abspath(__file__), '--', 'play', *s], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True) for s in shares if s]
        bad = False
        for j in jobs:
            out = j.communicate()[0]; bad |= j.returncode != 0
            print('\n'.join(l for l in out.splitlines() if l.strip() and (j.returncode or l.startswith('  ')) and 'Blender' not in l))
        for f in glob.glob(CACHE + '.*'): analysis.update(json.load(open(f))); os.remove(f)
        save_analysis()
        if bad: raise SystemExit('a part failed')
        print(f'parts played in {time.time() - began:.0f} s'); mix(); print(f'{time.time() - began:.0f} s in all')
