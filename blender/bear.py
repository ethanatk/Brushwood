"""The brown bear (Ursus arctos) of Admiralty, Baranof and Chichagof, in late March: one grown male just out of his den; sculpted, furred and rigged.

    blender -b --factory-startup -P blender/bear.py      (add  -- clay  for pictures of the bare sculpt,  -- look  for the finished animal, each followed by names of views, or
                                                          -- look walk:0.3:side …  for moments of his clips; in $BEAR_PREVIEW)

Writes assets/models/bear.glb and bear.json. Facing +Y here, which is -Z (three.js "forward") once exported. Life-size.
Meshes, all on the same bones: "bear" (skin, face, paws, claws, eyes), "bearCoat" (the long hair over it, to be left out from afar) and "bearFar" (all of it in few
triangles, instead of the other two). Everything is colored by COLOR_0. How he moves: bear_moves.py.

What makes him a coastal brown bear and not a black one: a hump of muscle over the shoulders, the highest point of him; a broad head with a dished face, the forehead rising
steeply from a long muzzle; small round furry ears set wide apart; claws as long as a finger, pale at the tips; hind feet like a man's, flat from heel to toe. And not an
inland grizzly: bigger, longer-legged than a denned-up Kodiak in fall, and dark, nearly one brown all over, his legs darkest, without the silver tips.
"""
import json
import math
import os
import re
import struct
import sys
import time

import bpy
import numpy as np
from mathutils import Vector, kdtree, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402
import sculpt as S  # noqa: E402
from bigfoot import mix, ramp, shoot, stage, unit  # noqa: E402
from deer import faced, heat, painted, solid  # noqa: E402
import bear_moves as M  # noqa: E402

VOX = 0.0038
J = M.J
POLL = J["head"]                                            # where the skull sits on the neck
R = S.turn("X", -M.TIPPED)                                  # the head's own axes: +Y along the face to the nose, +Z out of the forehead
EYE, EYE_R = np.array((0.0660, 0.2080, 0.0480)), 0.0140
EAR = np.array((0.118, 0.022, 0.098))
MATS = (("hide", 0.95), ("coat", 0.95), ("horn", 0.40), ("eyes", 0.06))
out_ = lambda h: POLL + np.asarray(h, dtype=float) @ R.T  # noqa: E731
back_ = lambda p: (np.asarray(p, dtype=float) - POLL) @ R  # noqa: E731


def onhead(h):
    """1 on the head, 0 on the neck, for points in the head's own axes."""
    return ramp(-0.02, 0.07, h[:, 1] - 0.25 * (h[:, 2] + 0.05)) * ramp(-0.24, -0.17, h[:, 2]) * (h[:, 1] < 0.6) * (np.abs(h[:, 0]) < 0.3)


# ---------------------------------------------------------------- the sculpt: the animal as his underfur makes him, before the long hair

def body():
    f = S.Field((-0.42, -1.00, -0.006), (0.42, 1.42, 1.34), VOX)
    # trunk: long and deep, slab-sided after a winter without a meal
    f.ball((0, 0.250, 0.785), (0.238, 0.350, 0.315), 0.03, S.turn("X", 4))
    f.ball((0, -0.060, 0.805), (0.240, 0.360, 0.270), 0.12)
    f.ball((0, -0.340, 0.835), (0.222, 0.280, 0.245), 0.12)
    f.ball((0, -0.550, 0.845), (0.226, 0.240, 0.245), 0.12)
    f.ball((0, -0.660, 0.790), (0.175, 0.160, 0.200), 0.12)
    f.ball((0, 0.325, 1.045), (0.150, 0.225, 0.232), 0.15, S.turn("X", -4))                    # the hump
    f.limb((0, 0.160, 1.020), (0, -0.500, 1.010), 0.075, 0.085, 0.14)                          # the back
    f.ball((0, 0.500, 0.720), (0.170, 0.170, 0.220), 0.16)                                     # brisket
    # neck: as thick as the head is broad
    path = [np.array(p) for p in ((0, 0.460, 0.920), (0, 0.660, 0.940), (0, 0.800, 0.958), (0, 0.900, 0.966))]
    for a, b, (w0, d0), (w1, d1) in zip(path, path[1:], ((0.190, 0.275), (0.176, 0.232), (0.160, 0.198)), ((0.176, 0.232), (0.160, 0.198), (0.138, 0.158))):
        for t in np.linspace(0, 1, 5):
            f.ball(a + (b - a) * t, (w0 + (w1 - w0) * t, 0.110, d0 + (d1 - d0) * t), 0.050, S.turn("X", math.degrees(math.atan2((b - a)[2], (b - a)[1]))))
    for s in (-1, 1):
        P = lambda *p: np.array((p[0] * s, p[1], p[2]))  # noqa: E731
        q = {k: np.array((v[0] * s, v[1], v[2])) for k, v in J.items()}
        # shoulder and foreleg: a column, bowed a little, hardly narrower at the wrist
        f.ball(P(0.160, 0.440, 0.820), (0.092, 0.165, 0.245), 0.11, S.turn("X", -24))
        f.limb(q["shoulder"] + (-0.012 * s, -0.035, 0.0), q["elbow"] + (-0.004 * s, 0.012, 0.0), 0.116, 0.104, 0.10)
        f.limb(q["elbow"] + (-0.004 * s, 0.012, -0.010), P(0.186, 0.415, 0.290), 0.112, 0.090, 0.08)
        f.limb(P(0.186, 0.415, 0.290), q["wrist"] + (0, 0.004, 0), 0.090, 0.080, 0.05)
        f.limb(q["wrist"] + (0, 0.004, 0), q["ballF"] + (0, -0.005, 0.016), 0.080, 0.058, 0.04)
        foot(f, q["ballF"], s, 0.086, 0.086, 1.14, (0.014, 0.0))
        # haunch and hind leg, long hair on the thigh
        f.ball(P(0.142, -0.450, 0.700), (0.100, 0.205, 0.255), 0.11, S.turn("X", 16))
        f.limb(q["hip"] + (-0.010 * s, 0, 0), q["knee"] + (-0.024 * s, -0.030, 0.020), 0.130, 0.100, 0.10)
        f.limb(q["knee"] + (-0.020 * s, -0.030, 0.0), q["ankle"] + (0, 0.020, 0.075), 0.116, 0.084, 0.08)
        f.limb(q["ankle"] + (0, 0.020, 0.075), q["ankle"] + (0, 0.004, -0.020), 0.084, 0.066, 0.05)
        f.limb(q["heel"] + (0, 0.018, 0.022), q["ballH"] + (0, -0.02, 0.018), 0.058, 0.060, 0.03)                 # the sole, heel to ball
        f.limb(q["ankle"] + (0, 0.020, -0.010), q["ballH"] + (0, -0.02, 0.026), 0.070, 0.052, 0.05)
        foot(f, q["ballH"], s, 0.080, 0.082, 1.06, (0.016, 0.0))
    f.limb(J["tail"] + (0, 0.02, 0), J["tailTip"], 0.050, 0.030, 0.06)
    head(f)
    s_, (x, y, z) = f._part((-9, -9, -9), (9, 9, 9))
    f.d = np.maximum(f.d, -(z - 0.0005) * np.ones_like(f.d))                                   # flat underfoot
    return f


def toes(ball, s, k):
    """Where the five toes lie before the ball of a foot, the innermost first: (middle, how far it is turned out). On a bear the outer one is the biggest."""
    out = []
    for i in range(5):
        a = (i - 2) / 2
        out.append((ball + np.array((a * 0.057 * k * s, (0.064 - 0.016 * a * a + 0.005 * a) * k, -0.010)), a * 9 * s, (0.88, 0.96, 1.0, 1.02, 1.06)[i] * k))
    return out


def foot(f, ball, s, wide, long, k, lift):
    f.ball(ball + (0, -0.022, lift[0]), (wide, long, 0.047), 0.03)
    for c, a, r in toes(ball, s, k):
        f.ball(c, (0.0165 * r, 0.034 * r, 0.0225 * r), 0.011, S.turn("Z", -a))
        f.ball(c + (0, 0.022 * r, 0.004), (0.0130 * r, 0.016 * r, 0.0165 * r), 0.010, S.turn("Z", -a))


def head(f):
    B = lambda c, r, m=0.04, turn=None, cut=False: f.ball(out_(c), np.array(r, dtype=float), m, R @ (turn if turn is not None else np.eye(3)), cut=cut)  # noqa: E731
    L = lambda a, b, ra, rb, m=0.03, cut=False: f.limb(out_(a), out_(b), ra, rb, m, cut=cut)  # noqa: E731
    B((0, 0.065, 0.012), (0.128, 0.130, 0.116), 0.06)                                          # braincase
    B((0, 0.145, 0.052), (0.092, 0.072, 0.062), 0.05)                                          # the forehead, rising steeply from the nose
    L((0, 0.215, -0.022), (0, 0.360, -0.034), 0.0720, 0.0560, 0.045)                           # muzzle: deep, square at its end
    L((0, 0.255, 0.018), (0, 0.386, 0.008), 0.0300, 0.0270, 0.030)                             # its bridge
    B((0, 0.366, -0.030), (0.0540, 0.044, 0.0460), 0.020)
    B((0, 0.406, -0.002), (0.0330, 0.0180, 0.0220), 0.010)                                     # nose
    L((0, 0.110, -0.090), (0, 0.325, -0.084), 0.0700, 0.0390, 0.040)                           # jaw
    B((0, 0.352, -0.0850), (0.0320, 0.0290, 0.0190), 0.016)                                    # chin
    L((0, -0.020, -0.090), (0, 0.100, -0.090), 0.130, 0.090, 0.06)                             # throat
    for s in (-1, 1):
        B((0.092 * s, 0.085, -0.030), (0.078, 0.105, 0.098), 0.045)                            # the broad cheeks
        L((0.062 * s, 0.180, -0.030), (0.040 * s, 0.300, -0.036), 0.0420, 0.0360, 0.040)
        B((0.0560 * s, 0.180, 0.0700), (0.0260, 0.030, 0.0130), 0.030)                         # brow: soft, higher toward the middle, or he scowls
        B((0.0780 * s, 0.200, 0.0360), (0.0160, 0.028, 0.0200), 0.024)
        e = EYE * (s, 1, 1)
        f.ball(out_(e), EYE_R + 0.0035, 0.016)
        f.ball(out_(e + (0.0120 * s, 0.006, 0.0005)), (0.0110, 0.0165, 0.0118), 0.004, R @ S.turn("Z", -30 * s) @ S.turn("X", 8), cut=True)          # opened by an almond
        L((0.0145 * s, 0.4270, -0.0020), (0.0240 * s, 0.4110, -0.0010), 0.0070, 0.0035, 0.004, cut=True)               # nostril
        pts = [(0.0040 * s, 0.4090, -0.0570), (0.0280 * s, 0.3980, -0.0610), (0.0500 * s, 0.3600, -0.0660), (0.0620 * s, 0.3000, -0.0670), (0.0720 * s, 0.2350, -0.0590)]
        for a, b in zip(pts, pts[1:]):
            L(a, b, 0.0024, 0.0022, 0.004, cut=True)                                           # mouth
        L((0.0025 * s, 0.4200, -0.0220), (0.0020 * s, 0.4100, -0.0570), 0.0016, 0.0016, 0.003, cut=True)               # the cleft of the lip
        L(EAR * (s, 1, 1) + (-0.020 * s, 0.004, -0.030), EAR * (s, 1, 1) + (0.004 * s, 0, 0.004), 0.0440, 0.0360, 0.030)          # the root of the ear


# ---------------------------------------------------------------- color (linear)

def hexed(h):
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


BROWN, WARM, DEEP, LEG = hexed("#51402f"), hexed("#63513a"), hexed("#403226"), hexed("#322820")
SNOUT, SNOUT_TOP, FRINGE = hexed("#7d6546"), hexed("#675037"), hexed("#6e5c45")
# what the painted look should draw him in, by way of the deer's inks (render/paint.js): the deer's own darkest are near black, and made a black bear of him on the shaded side
INKS = ["#3c2a1f", "#483427", "#574131", "#664f3d", "#785f4b", "#90745c", "#aa8f70", "#c3ae92", "#dccfb1", "#4f453b", "#786b5c"]
BLACK, PAD, CLAW, TIP = hexed("#1b1817"), hexed("#2b2320"), hexed("#4d4136"), hexed("#cdbd9c")


def clouds(p, *k, seed=0.0):
    return np.array([noise.fractal(Vector((v[0] * k[0] + seed, v[1] * k[1], v[2] * k[2])), 1.0, 2.0, 3) for v in p])


def tint(p, n):
    """The coat's color at p, where it faces n: one deep brown, a little lighter over the shoulders and neck, darkest on the legs, palest on the snout."""
    x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]
    big, fine = clouds(p, 3.5, 3, 3.5), clouds(p, 10, 8, 10, seed=7.0)
    on = lambda c, col, m: mix(c, col, np.clip(m, 0, 1)[:, None])  # noqa: E731
    c = np.tile(BROWN, (len(p), 1))
    c = on(c, WARM, 0.75 * ramp(0.86, 1.06, z) * ramp(-0.25, 0.15, y) * ramp(-0.45, 0.4, big + 0.4 * fine))
    c = on(c, DEEP, 0.7 * ramp(0.05, -0.45, y) * ramp(-0.5, 0.5, big))
    c = on(c, DEEP, 0.9 * ramp(0.72, 0.52, z))
    c = on(c, LEG, ramp(0.60, 0.36, z))
    h, hn = back_(p), n @ R
    a, hy, hz = np.abs(h[:, 0]), h[:, 1], h[:, 2]
    face = np.tile(mix(BROWN, WARM, 0.35), (len(p), 1))
    face = on(face, BROWN * 0.92, 0.6 * ramp(0.02, 0.08, hz) * ramp(0.20, 0.10, hy))                               # the crown a little darker
    face = on(face, SNOUT, 0.95 * ramp(0.215, 0.290, hy + 0.25 * np.clip(-hz, -0.05, 0.08)))
    face = on(face, SNOUT_TOP, 0.55 * ramp(0.018, 0.034, hz) * ramp(0.20, 0.26, hy))
    e = np.sqrt((hy - EYE[1]) ** 2 + ((hz - EYE[2]) * 1.15) ** 2)
    face = on(face, DEEP * 0.8, 0.75 * ramp(0.040, 0.024, e) * ramp(0.040, 0.054, a))
    face = on(face, BLACK * 1.2, ramp(0.0205, 0.0165, e) * ramp(0.048, 0.056, a))
    nose = ramp(0.3930, 0.4020, hy + 0.10 * np.clip(hz, -1, 0.004)) * ramp(-0.0300, -0.0240, hz)
    lips = ramp(0.0085, 0.0045, np.abs(hz + 0.0640 - 0.06 * np.clip(0.30 - hy, 0, 1))) * ramp(0.225, 0.260, hy)
    split = ramp(0.0060, 0.0030, a) * ramp(0.388, 0.398, hy) * ramp(-0.060, -0.050, hz)
    face = on(face, BLACK, np.maximum(np.maximum(nose, 0.9 * lips), 0.8 * split))
    ear = np.sqrt((a - EAR[0]) ** 2 + (hy - EAR[1]) ** 2 + (hz - EAR[2]) ** 2)
    face = on(face, DEEP, 0.7 * ramp(0.055, 0.030, ear))
    return on(c, face, onhead(h)) * (1 + 0.10 * big[:, None])


def padded(p, n):
    """1 on the bare soles of the feet."""
    return ramp(0.030, 0.018, p[:, 2]) * ramp(-0.35, -0.70, n[:, 2])


# ---------------------------------------------------------------- the coat

def comb(p):
    """Which way the hair lies, how long it is, how far apart its locks are, how far it stands off, and how much its weight bends it down."""
    N = len(p)
    x, y, z, sgn = np.abs(p[:, 0]), p[:, 1], p[:, 2], np.sign(p[:, 0])
    col = lambda *v: np.array(v, dtype=float)  # noqa: E731
    d = np.tile((0.0, -0.95, -0.55), (N, 1)) + np.stack([sgn * 0.10, np.zeros(N), np.zeros(N)], axis=1)
    ln, gap, lift, sag = np.full(N, 0.092), np.full(N, 0.0212), np.full(N, 0.15), np.full(N, 0.45)
    low = ramp(0.80, 0.58, z)
    d = mix(d, col(0, -0.55, -1.0), low[:, None])
    ln = mix(ln, 0.105, low)
    crest = ramp(0.17, 0.06, x) * ramp(0.98, 1.08, z) * ramp(-0.10, 0.10, y) * ramp(0.80, 0.62, y)          # longest over the hump and down the back of the neck
    d = mix(d, np.stack([sgn * 0.25, np.full(N, -0.95), np.full(N, 0.05)], axis=1), crest[:, None])
    ln, lift = mix(ln, 0.118, crest), mix(lift, 0.26, crest)
    neck = ramp(0.52, 0.68, y) * ramp(0.55, 0.65, z)
    d = mix(d, col(0, -0.75, -0.80), (neck * (1 - 0.6 * crest))[:, None])
    ln, lift = mix(ln, 0.100, neck), mix(lift, 0.20, neck)
    rump = ramp(-0.62, -0.74, y) * ramp(0.55, 0.65, z)
    d = mix(d, col(0, -0.25, -1.0), rump[:, None])
    # legs: long hair at the back of the thigh and forearm, short below, very short on the feet
    legs = ramp(0.60, 0.46, z)
    d = mix(d, col(0, -0.30, -1.0), legs[:, None])
    ln = mix(ln, 0.082, legs)
    shank = ramp(0.36, 0.16, z)
    ln, gap, lift = mix(ln, 0.046, shank), mix(gap, 0.0195, shank), mix(lift, 0.10, shank)
    paw = ramp(0.125, 0.075, z)
    d = mix(d, col(0, 0.75, -0.65), paw[:, None])
    ln, gap = mix(ln, 0.024, paw), mix(gap, 0.0135, paw)
    # head: short on the snout, longer up the face, a ruff of it on the cheeks and jaw
    h = back_(p)
    hd = onhead(h)
    d = mix(d, np.tile(R @ col(0, -1.0, -0.05), (N, 1)) + np.stack([sgn * 0.25, np.zeros(N), np.zeros(N)], axis=1), hd[:, None])
    f_ = ramp(0.22, 0.10, h[:, 1])
    ln, gap, lift, sag = mix(ln, 0.0150 + 0.024 * f_, hd), mix(gap, 0.0100 + 0.0045 * f_, hd), mix(lift, 0.04 + 0.06 * f_, hd), mix(sag, 0.15, hd)
    ruff = hd * ramp(0.165, 0.080, h[:, 1]) * ramp(0.050, -0.010, h[:, 2])
    d = mix(d, np.stack([sgn * 0.30, np.full(N, -0.80), np.full(N, -0.55)], axis=1), (ruff * 0.8)[:, None])
    ln, gap, lift, sag = mix(ln, 0.080, ruff), mix(gap, 0.0190, ruff), mix(lift, 0.24, ruff), mix(sag, 0.35, ruff)
    by = np.linalg.norm(np.stack([x, h[:, 1], h[:, 2]], axis=1) - EAR, axis=1)
    ln = mix(ln, 0.024, ramp(0.135, 0.085, by))                         # none long enough to hang over an ear
    return d, ln, gap, lift, sag


def scatter(ob, f, rng):
    V, T = S.points(ob), np.array([t.vertices for t in ob.data.loop_triangles])
    A, B, D = V[T[:, 0]], V[T[:, 1]], V[T[:, 2]]
    nz = np.cross(B - A, D - A)
    area = np.linalg.norm(nz, axis=1) / 2
    n = int(area.sum() * 45000)
    i = rng.choice(len(T), n, p=area / area.sum())
    a, b = np.sqrt(rng.random(n))[:, None], rng.random(n)[:, None]
    p = A[i] * (1 - a) + B[i] * (a * (1 - b)) + D[i] * (a * b)
    h = back_(p)
    e = np.sqrt((h[:, 1] - EYE[1]) ** 2 + (h[:, 2] - EYE[2]) ** 2)
    hd = onhead(h) > 0.5
    bare = (p[:, 2] < 0.050) | (hd & ((h[:, 1] > 0.300) | (e < 0.030) | ((h[:, 1] > 0.215) & (np.abs(h[:, 2] + 0.064) < 0.012))))
    p = p[~bare]
    d, ln, gap, lift, sag = comb(p)
    size, seen, keep = 0.0260, {}, []
    cells, pts = np.floor(p / size).astype(int).tolist(), p.tolist()
    for j, (c, q) in enumerate(zip(cells, pts)):
        g2 = gap[j] ** 2
        if all((q[0] - r[0]) ** 2 + (q[1] - r[1]) ** 2 + (q[2] - r[2]) ** 2 > g2
               for dx in (-1, 0, 1) for dy in (-1, 0, 1) for dz in (-1, 0, 1)
               for r in seen.get((c[0] + dx, c[1] + dy, c[2] + dz), ())):
            seen.setdefault(tuple(c), []).append(q)
            keep.append(j)
    p = p[keep]
    return p, f.slope(p).astype(float), d[keep], ln[keep], gap[keep], lift[keep], sag[keep]


def locks(f, spots, rng):
    """A pointed lock at each spot, bending down as it hangs, lit nearly as the wool beneath it is; the ends paler, sun-bleached since last summer's molt."""
    p, n, d, ln, gap, lift, sag = spots
    N, long = len(p), ln > 0.045
    k = np.clip(ln / 0.09, 0, 1)[:, None]
    stray = np.array([noise.noise_vector(Vector(v) * 6.5) for v in p]) * (0.16 + 0.24 * k) + rng.normal(0, 0.10, (N, 3))
    t = unit(d) + stray
    into = (t * n).sum(1, keepdims=True)
    t = unit(t - n * np.where(into > 0, into * 0.35, into))
    across = unit(np.cross(t, n) + 1e-6)
    L, wide = ln * rng.uniform(0.70, 1.25, N), gap * mix(rng.uniform(0.45, 0.68, N), rng.uniform(0.52, 0.92, N), k[:, 0])
    lift = lift * rng.uniform(0.6, 1.3, N)
    shut = np.mean([np.clip(f.at(p + n * h) / h, 0, 1) for h in (0.03, 0.08, 0.16)], axis=0)
    shut = mix(shut, 0.70 + 0.30 * shut, onhead(back_(p)))
    base = tint(p, n) * ((0.62 + 0.38 * shut) * (1 + (rng.uniform(0.86, 1.12, N) - 1) * mix(0.35, 1.0, k[:, 0])))[:, None]
    tilt = rng.normal(0, 1, N)[:, None]
    P, Nn, Cc, W, F = [], [], [], [], []
    at = 0
    down = np.array((0, 0, -1.0))
    for which, steps in ((long, ((0.0, 0.45, 0.74), (0.38, 1.0, 0.92), (0.74, 0.72, 1.10), (1.0, 0.0, 1.30))), (~long, ((0.0, 0.5, 0.94), (0.5, 1.0, 1.0), (1.0, 0.0, 1.10)))):
        i = np.nonzero(which)[0]
        rows = []
        for u, w, tone in steps:
            c = p[i] + t[i] * (L[i] * u)[:, None] + n[i] * (L[i] * lift[i] * u * (1.35 - 0.7 * u) + (-0.012 if u == 0 else 0.003))[:, None]
            c = c + (down * (L[i] * sag[i] * 0.42 * u * u)[:, None])
            if u:
                c = c + n[i] * np.clip(0.0045 + 0.0060 * k[i, 0] - f.at(c), 0, 0.045)[:, None]
            c[:, 2] = np.maximum(c[:, 2], 0.004)
            m = unit(n[i] + t[i] * 0.12 * u + across[i] * tilt[i] * 0.16 * k[i])
            for sx in ((-1, 1) if w else (0,)):
                rows.append((c + across[i] * (wide[i] * w * sx * 0.5)[:, None], m, base[i] * tone))
        K = len(rows)
        A, B, D = (np.stack([r[j] for r in rows], axis=1).reshape(-1, 3) for j in range(3))
        one = [(0, 1, 3), (0, 3, 2), (2, 3, 4)] if K == 5 else [(0, 1, 3), (0, 3, 2), (2, 3, 5), (2, 5, 4), (4, 5, 6)]
        G = (np.arange(len(i))[:, None, None] * K + np.array(one)[None]).reshape(-1, 3)
        a, b, c = A[G[0]]
        if np.dot(np.cross(b - a, c - a), B[G[0]].mean(0)) < 0:
            G = G[:, ::-1]
        P.append(A)
        Nn.append(B)
        Cc.append(D)
        W.append(np.repeat(i, K))
        F.append(G + at)
        at += len(A)
    return tuple(np.concatenate(a) for a in (P, F, Nn, Cc, W))


# ---------------------------------------------------------------- claws, ears, eyes

def claws(few=False):
    """Five to a foot: as long as a finger in front, half that behind; dark at the root, pale at the tip. Returns pieces, each with the bone that carries it."""
    parts, steps, m = [], 5 if few else 11, 4 if few else 9
    for ball, k, long, r0, first, bend, bone in ((J["ballF"], 1.14, 0.078, 0.0088, 6, 76, "toesF"), (J["ballH"], 1.06, 0.044, 0.0074, 0, 74, "toesH")):
        for s, t in ((1, "R"), (-1, "L")):
            b = ball * (s, 1, 1)
            for c, turned, r in toes(b, s, k):
                p, P, rr, dirs = c + (0, 0.030 * r, 0.008), [], [], []
                L, w = long * (0.90 + 0.10 * r / k), math.radians(turned)
                for i in range(steps + 1):
                    u = i / steps
                    a = math.radians(first - bend * u)
                    d = np.array((math.sin(w) * math.cos(a), math.cos(w) * math.cos(a), math.sin(a)))
                    P.append(p.copy())
                    dirs.append(d)
                    rr.append(r0 * (1 - u ** 1.6) ** 0.75 + 0.0008)
                    p = p + d * L / steps
                side = np.array((math.cos(w), -math.sin(w), 0))
                A, B, D, F = [], [], [], []
                for i in range(steps + 1):
                    up = np.cross(side, dirs[i])
                    for j in range(m):
                        q = math.tau * j / m
                        n = side * math.cos(q) * 0.80 + up * math.sin(q) * 1.15              # deeper than wide
                        v = P[i] + n * rr[i]
                        A.append((v[0], v[1], max(v[2], 0.001)))
                        B.append(n)
                        D.append(mix(CLAW, TIP, float(ramp(0.10, 0.80, np.array(i / steps)))) * (0.9 + 0.2 * (math.sin(q) > 0)))
                for i in range(steps):
                    for j in range(m):
                        a, b_, c_, e = i * m + j, i * m + (j + 1) % m, (i + 1) * m + (j + 1) % m, (i + 1) * m + j
                        F += [(a, b_, c_), (a, c_, e)]
                A, B, F = np.array(A), unit(np.array(B)), np.array(F)
                if np.dot(np.cross(A[F[0][1]] - A[F[0][0]], A[F[0][2]] - A[F[0][0]]), B[F[0][0]]) < 0:
                    F = F[:, ::-1]
                parts.append((A, F, B, np.array(D), bone + t))
    return parts


def ear(s):
    """Small, round and thick with fur: a cup held up and a little out, facing ahead."""
    root = out_(EAR * (s, 1, 1) + (0.002 * s, 0, 0.004))
    up = unit(R @ np.array((0.40 * s, -0.24, 0.90)))
    ahead = R @ np.array((0.34 * s, 0.90, 0.10))
    ahead = unit(ahead - up * (ahead @ up))
    across = np.cross(up, ahead) * s
    long, wide, nu, nv = 0.078, 0.044, 12, 13
    P, Nn, Cc, F, grids = [], [], [], [], []
    for face in (0, 1):
        q = np.zeros((nu, nv, 3))
        for i in range(nu):
            u = i / (nu - 1)
            w = wide * math.sqrt(max(1 - ((u - 0.42) / 0.585) ** 2, 0.0004))
            for j in range(nv):
                v = 2 * j / (nv - 1) - 1
                thick = 0.0075 * (1 - abs(v) ** 3) * (1 - u ** 5) if face else 0
                q[i, j] = root + up * long * u + across * w * math.sin(v * 1.35) / math.sin(1.35) + ahead * (0.030 * (v * v) * (w / wide) - 0.012 + 0.010 * u * u + thick)
        nn = unit(np.cross(np.gradient(q, axis=0), np.gradient(q, axis=1)))
        if (nn @ ahead).sum() * (1 if face else -1) < 0:
            nn = -nn
        base = len(P)
        for i in range(nu):
            for j in range(nv):
                e, u = abs(2 * j / (nv - 1) - 1), i / (nu - 1)
                P.append(q[i, j])
                Nn.append(nn[i, j])
                Cc.append(mix(DEEP * 0.55, FRINGE, float(ramp(0.35, 0.95, np.array(max(e, u))))) if face else DEEP * 1.05)
        flip = np.dot(np.cross(P[base + 1] - P[base], P[base + nv + 1] - P[base]), Nn[base]) < 0
        for i in range(nu - 1):
            for j in range(nv - 1):
                a, b, c, d = base + i * nv + j, base + i * nv + j + 1, base + (i + 1) * nv + j + 1, base + (i + 1) * nv + j
                F += [(a, c, b), (a, d, c)] if flip else [(a, b, c), (a, c, d)]
        grids.append((q, nn))
    rng = np.random.default_rng(5)
    for m in range(620):                                                            # fur over the back of it, past its rim, and within
        inside = m % 3 == 0
        q, nn = grids[1 if inside else 0]
        i, j = (rng.integers(0, nu - 1), rng.integers(0, nv - 1)) if m % 4 else (rng.integers(nu // 2, nu - 1), rng.integers(0, nv - 1))
        a, nrm, v = (q[i, j] + q[i + 1, j + 1]) / 2, nn[i, j], 2 * j / (nv - 1) - 1
        on_, sd = unit(q[min(i + 1, nu - 2), nv // 2] - q[0, nv // 2]), across * (1 if v > 0 else -1)
        w = unit(np.cross(on_, nrm)) * rng.uniform(0.0030, 0.0055)
        tip = a + unit(on_ * 0.8 + sd * abs(v) * 0.9 + rng.normal(0, 0.18, 3)) * rng.uniform(0.018, 0.032) + nrm * (0.010 if inside else 0.006)
        b = len(P)
        P += [a - w + nrm * 0.001, a + w + nrm * 0.001, tip]
        Nn += [nrm] * 3
        tone = mix(DEEP * 0.8, FRINGE, float(ramp(0.3, 0.9, np.array(max(abs(v), i / nu))))) if inside else mix(DEEP, FRINGE, 0.35)
        Cc += [tone * 0.85, tone * 0.9, tone * 1.15]
        F += [faced(P, b, nrm)]
    return np.array(P), np.array(F), unit(np.array(Nn)), np.array(Cc)


def eye(s):
    """Small, dark brown and round, a light in each."""
    c, r = out_(EYE * (s, 1, 1)), EYE_R
    look = R @ unit(np.array((0.74 * s, 0.66, 0.10)))
    level = unit(np.cross((0, 0, 1), look))
    v = np.cross(look, level)
    rings, m = (0, 16, 30, 44, 58, 75, 98), 18
    P, Cc = [], []
    for deg in rings:
        for i in range(m if deg else 1):
            b, a = C.TAU * i / m, math.radians(deg)
            P.append(c + r * (look * math.cos(a) + (level * math.cos(b) + v * math.sin(b)) * math.sin(a)))
            lit = deg in (30, 44) and 0.14 < (b / C.TAU if s > 0 else (0.5 - b / C.TAU) % 1) < 0.27
            Cc.append((0.42, 0.46, 0.50) if lit else (0.004, 0.004, 0.005) if deg <= 16 else (0.052, 0.024, 0.010) if deg <= 44 else (0.010, 0.008, 0.007))
    F = [(0, 1 + i, 1 + (i + 1) % m) for i in range(m)]
    for j in range(len(rings) - 2):
        for i in range(m):
            a, b = 1 + j * m + i, 1 + j * m + (i + 1) % m
            F += [(a, a + m, b + m), (a, b + m, b)]
    P, F = np.array(P), np.array(F)
    if np.dot(np.cross(P[F[0][1]] - P[F[0][0]], P[F[0][2]] - P[F[0][0]]), look) < 0:
        F = F[:, ::-1]
    return P, F, unit(P - c), np.array(Cc)


# ---------------------------------------------------------------- the skeleton's hold on it

SHAKES = ("hump", "belly", "rump")


def loose(P):
    """How much of each point goes with the loose flesh: over the shoulders, under the belly, on the haunches."""
    x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]
    return {"hump": 0.75 * ramp(0.90, 1.14, z) * ramp(0.02, 0.20, y) * ramp(0.62, 0.46, y),
            "belly": 0.70 * ramp(0.78, 0.60, z) * ramp(-0.42, -0.25, y) * ramp(0.24, 0.10, y) * ramp(0.24, 0.17, x),
            "rump": 0.60 * ramp(-0.42, -0.62, y) * ramp(0.62, 0.78, z)}


def weigh(f, rig, names, P):
    """Spread from the bones by Blender, then the neck evened out, the loose flesh given to its bones, and the head, jaw and toes held as they should be."""
    soft = [n for n in names if not n.startswith(("root", "head", "jaw", "ear", "toes", *SHAKES))]
    for b in rig.data.bones:
        b.use_deform = b.name in soft
    Q, H_ = heat(f, rig, names)
    for b in rig.data.bones:
        b.use_deform = True
    tree = kdtree.KDTree(len(Q))
    for i, v in enumerate(Q):
        tree.insert(v, i)
    tree.balance()
    W = np.zeros((len(P), len(names)))
    for i, v in enumerate(P):
        for _, k, dist in tree.find_n(v, 5):
            W[i] += H_[k] / (dist + 0.004) ** 2
    W /= W.sum(1, keepdims=True)
    ix = {n: i for i, n in enumerate(names)}
    for t, s in (("R", 1), ("L", -1)):                      # a leg moves only the points of its own side
        far = ramp(0.010, -0.010, P[:, 0] * s)
        for n in names:
            if n.endswith(t) and not n.startswith("ear"):
                W[:, ix[n]] *= 1 - far
    W /= np.maximum(W.sum(1, keepdims=True), 1e-6)
    # the neck bends evenly along its whole length
    line = [J[k] for k in ("neck1", "neck2", "neck3", "head")]
    up, near, far_ = np.zeros(len(P)), np.full(len(P), 9.0), 0.0
    for i, (a, b) in enumerate(zip(line, line[1:])):
        d = b - a
        t = ((P - a) * (0, 1, 1)) @ d / (d @ d)
        t = np.clip(t, -9 if i == 0 else 0, 9 if i == 2 else 1)
        off = np.linalg.norm((P - a - t[:, None] * d) * (0, 1, 1), axis=1)
        up = np.where(off < near, far_ + t * np.linalg.norm(d), up)
        near = np.minimum(near, off)
        far_ += np.linalg.norm(d)
    neck = ["chest", "neck1", "neck2", "neck3"]
    held = W[:, [ix[n] for n in neck]].sum(1)
    marks = [0.0] + list(np.cumsum([np.linalg.norm(b - a) for a, b in zip(line, line[1:])]))[:2]
    past = [ramp(m - w, m + w, up) for m, w in zip(marks, (0.170, 0.110, 0.095))]
    for n, v in zip(neck, (1 - past[0], past[0] - past[0] * past[1], past[0] * past[1] * (1 - past[2]), past[0] * past[1] * past[2])):
        W[:, ix[n]] = held * v

    def hold(name, m):
        nonlocal W
        W *= (1 - m)[:, None]
        W[:, ix[name]] += m
    trunk = W[:, [ix[n] for n in ("pelvis", "loin", "chest")]].sum(1)
    for n, m in loose(P).items():
        hold(n, m * (0.35 + 0.65 * trunk))
    h = back_(P)
    hd = onhead(h)
    hold("head", hd)
    hold("jaw", hd * ramp(-0.0620, -0.0680, h[:, 2]) * ramp(0.120, 0.200, h[:, 1]))
    for t, s in (("R", 1), ("L", -1)):
        own = P[:, 0] * s > 0
        for w in "FH":
            b, a = J["ball" + w], J["wrist" if w == "F" else "ankle"]
            near = own * (np.abs(P[:, 1] - b[1]) < 0.30) * (P[:, 2] < 0.20)
            hold("paw" + w + t, near * ramp(a[2] + 0.02, a[2] - 0.05, P[:, 2]) * ((P[:, 1] < 0.0) == (w == "H")))
            hold("toes" + w + t, near * ramp(b[1] + 0.000, b[1] + 0.040, P[:, 1]) * ((P[:, 1] < 0.0) == (w == "H")) * (P[:, 2] < 0.12))
    return W


def thin(ob, faces, grow=1.6, near=0.30):
    """Fewer triangles, but plenty in the face: it's swollen for the thinning, which spares what is big, then let down again."""
    c = out_((0, 0.20, -0.02))

    def put(P):
        ob.data.vertices.foreach_set("co", P.astype(np.float32).ravel())
        ob.data.update()
    P = S.points(ob).astype(float)
    r = np.linalg.norm(P - c, axis=1, keepdims=True)
    put(c + (P - c) * np.where(r < near, 1 + grow, 1 + grow * near / np.maximum(r, near)))
    ob.data.calc_loop_triangles()
    have = len(ob.data.loop_triangles)
    ob.modifiers.new("thin", "DECIMATE").ratio = faces / have
    out = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    ob.modifiers.clear()
    ob.data = out
    out.validate()
    P = S.points(ob).astype(float)
    r = np.linalg.norm(P - c, axis=1, keepdims=True)
    put(c + (P - c) * np.where(r < near * (1 + grow), 1 / (1 + grow), 1 - grow * near / np.maximum(r, 1e-6)))
    out.calc_loop_triangles()
    print(f"{have} → {len(out.loop_triangles)} triangles")


def build(rig, names):
    rng = np.random.default_rng(57)
    one = lambda n, name: np.eye(len(names))[np.full(n, names.index(name))]  # noqa: E731
    f = body()
    ob = f.mesh("bear", 1e9)
    thin(ob, 21000)
    ob.data.calc_loop_triangles()
    P, F = S.points(ob).astype(float), np.array([t.vertices for t in ob.data.loop_triangles])
    n = f.slope(P).astype(float)
    W = weigh(f, rig, names, P)
    h = back_(P)
    hd = onhead(h)[:, None]
    ao = f.openness(P, n, (0.012, 0.03, 0.08, 0.16))[:, None]
    ao = mix(ao, 0.70 + 0.30 * ao, hd)
    col = mix(tint(P, n) * (0.50 + 0.50 * ao) * mix(0.84, 0.98, hd), PAD * (0.6 + 0.6 * ao), padded(P, n)[:, None])
    wet = (h[:, 1] > 0.3985) & (h[:, 2] > -0.026) & (hd[:, 0] > 0.9)
    parts = [(P, F, n, col, W, np.where(wet[F].all(axis=1), 1, 0))]
    for A, G, B, D, bone in claws():
        parts.append((A, G, B, D, one(len(A), bone), 1))
    for s, t in ((1, "R"), (-1, "L")):
        a = ear(s)
        parts.append((*a, one(len(a[0]), "ear" + t), 0))
        a = eye(s)
        parts.append((*a, one(len(a[0]), "head"), 2))
    skin = solid("bear", parts, names, rig, ("hide", "horn", "eyes"))
    spots = scatter(ob, f, rng)
    tree = kdtree.KDTree(len(P))
    for i, v in enumerate(P):
        tree.insert(v, i)
    tree.balance()
    RW = np.zeros((len(spots[0]), len(names)))
    for i, v in enumerate(spots[0]):
        for _, j, dist in tree.find_n(v, 3):
            RW[i] += W[j] / (dist + 0.004)
    LP, LF, LN, LC, who = locks(f, spots, rng)
    HW = RW[who] / RW[who].sum(1, keepdims=True)
    coat = solid("bearCoat", [(LP, LF, LN, LC, HW, 0)], names, rig, ("coat",))
    bpy.data.objects.remove(ob)
    skin.name = "bear"
    return [skin, coat, lighter(f, names, rig, W, P, (spots, LP, LN, LC, HW, who), rng)]


def lighter(f, names, rig, W, P0, hair, rng):
    """The same animal in few triangles, for afar: swollen to the length of his coat, with some broad locks to break his edges."""
    one = np.eye(len(names))
    ob = f.mesh("far", 1e9)
    thin(ob, 2100, 0.4)
    P = S.points(ob).astype(float)
    ob.data.calc_loop_triangles()
    F = np.array([t.vertices for t in ob.data.loop_triangles])
    n = f.slope(P).astype(float)
    ao = f.openness(P, n, (0.03, 0.08, 0.16))[:, None]
    col = mix(tint(P, n) * (0.60 + 0.40 * ao), PAD, padded(P, n)[:, None])
    hd = onhead(back_(P))
    ln = comb(P)[1]
    P2 = P + n * (ln * 0.26 * ramp(0.05, 0.12, P[:, 2]))[:, None]
    tree = kdtree.KDTree(len(P0))
    for i, v in enumerate(P0):
        tree.insert(v, i)
    tree.balance()
    FW = np.array([W[tree.find(v)[1]] for v in P])
    bits = [(P2, F, n, col, FW, 0)]
    (p, pn, _, ln, *_), LP, LN, LC, HW, who = hair
    first = np.unique(who, return_index=True)
    at = dict(zip(first[0].tolist(), first[1].tolist()))
    long = np.nonzero(ln > 0.060)[0]
    q = p[long]
    free = np.clip(ramp(0.66, 0.56, q[:, 2]) + ramp(0.10, 0.04, np.abs(q[:, 0])) * (q[:, 2] > 0.98) + (q[:, 1] < -0.72), 0, 1)
    part = 1 + 1.2 * free
    for j in rng.choice(len(long), 640, replace=False, p=part / part.sum()):
        a, wide = at[long[j]], 3.6
        L, m = LP[a:a + 7], (LP[a + 2] + LP[a + 3]) / 2
        E = np.array([(L[0] + L[1]) / 2, m + (L[2] - m) * wide, m + (L[3] - m) * wide, L[6] + (L[6] - m) * 0.35]) + pn[long[j]] * 0.012
        N4, C4, W4 = (np.array([X_[a], X_[a + 2], X_[a + 3], X_[a + 6]]) for X_ in (LN, LC, HW))
        C4 = C4 * np.array((0.9, 1.0, 1.0, 0.95))[:, None]
        EF = np.array([(0, 1, 2), (1, 3, 2)])
        if np.dot(np.cross(E[1] - E[0], E[2] - E[0]), pn[long[j]]) < 0:
            EF = EF[:, ::-1]
        bits.append((E, EF, N4, C4, W4, 0))
        if free[j] > 0.4:
            bits.append((E, EF[:, ::-1], N4, C4, W4, 0))
    for A, G, B, D, bone in claws(True):
        if "F" in bone:
            bits.append((A, G, B, D, one[np.full(len(A), names.index(bone))], 0))
    for s, t in ((1, "R"), (-1, "L")):                                              # ears: a round flap of six triangles, seen from both sides
        root = out_(EAR * (s, 1, 1) + (0.002 * s, 0, -0.004))
        up, ahead = unit(R @ np.array((0.40 * s, -0.24, 0.90))), unit(R @ np.array((0.34 * s, 0.90, 0.10)))
        across = unit(np.cross(up, ahead))
        rim = [root + up * 0.050 + (across * math.cos(a) + up * math.sin(a)) * 0.054 for a in np.arange(7) * math.pi / 6 * 1.35 - 0.55]
        E = np.array([root, *rim])
        EF = np.array([(0, i, i + 1) for i in range(1, 7)])
        for side in (1, -1):
            G = EF if np.dot(np.cross(E[1] - E[0], E[2] - E[0]), ahead * side) > 0 else EF[:, ::-1]
            bits.append((E, G, np.tile(ahead * side, (8, 1)), np.tile(DEEP if side < 0 else mix(DEEP, FRINGE, 0.3), (8, 1)), one[np.full(8, names.index("ear" + t))], 0))
        e = out_(EYE * (s, 1, 1))
        look = R @ unit(np.array((0.74 * s, 0.66, 0.10)))
        u, v = unit(np.cross((0, 0, 1), look)), np.array((0, 0, 1.0))
        c = e + look * EYE_R * 1.3
        E = np.array([c - u * 0.013, c + v * 0.012, c + u * 0.013, c - v * 0.012])
        EF = np.array([(0, 1, 2), (0, 2, 3)])
        if np.dot(np.cross(E[1] - E[0], E[2] - E[0]), look) < 0:
            EF = EF[:, ::-1]
        bits.append((E, EF, np.tile(look, (4, 1)), np.tile(BLACK * 0.5, (4, 1)), one[np.full(4, names.index("head"))], 0))
    bpy.data.objects.remove(ob)
    return solid("bearFar", bits, names, rig, ("hide",))


# ---------------------------------------------------------------- out

def leaner(path, bend=0.02, slide=0.00008):
    """Leave out of every movement the moments that lie on a straight line between their neighbors: within `bend` degrees, or `slide` meters. Returns the file's size before and after."""
    raw = open(path, "rb").read()
    n = struct.unpack("<I", raw[12:16])[0]
    J_, bin_ = json.loads(raw[20:20 + n]), raw[28 + n:]
    acc, views = J_["accessors"], J_["bufferViews"]

    def read(i):
        a = acc[i]
        v, w = views[a["bufferView"]], {"SCALAR": 1, "VEC3": 3, "VEC4": 4}[a["type"]]
        return np.frombuffer(bin_, np.float32, a["count"] * w, v.get("byteOffset", 0) + a.get("byteOffset", 0)).reshape(-1, w).astype(float)
    moved = {s_[k] for a in J_["animations"] for s_ in a["samplers"] for k in ("input", "output")}
    keep, blobs, back = [i for i in range(len(acc)) if i not in moved], [], {}
    new_acc, new_views, out, used = [], [], bytearray(), {}

    def put(b, view):
        while len(out) % 4:
            out.append(0)
        new_views.append({**view, "buffer": 0, "byteOffset": len(out), "byteLength": len(b)})
        out.extend(b)
        return len(new_views) - 1
    for i in keep:
        a = dict(acc[i])
        if "bufferView" in a:
            if a["bufferView"] not in used:
                v = views[a["bufferView"]]
                at = v.get("byteOffset", 0)
                used[a["bufferView"]] = put(bin_[at:at + v["byteLength"]], {k: x for k, x in v.items() if k in ("byteStride", "target")})
            a["bufferView"] = used[a["bufferView"]]
        back[i] = len(new_acc)
        new_acc.append(a)
    for a in J_["animations"]:
        for ch in a["channels"]:
            s_ = a["samplers"][ch["sampler"]]
            t, v = read(s_["input"])[:, 0], read(s_["output"])
            turn = ch["target"]["path"] == "rotation"
            at, i, m = [0], 0, len(t)
            while i < m - 1:                                 # as far on from each moment kept as a straight line will do
                best, step = i + 1, 1
                while i + step + 1 < m:
                    j = i + step + 1
                    k = ((t[i:j + 1] - t[i]) / (t[j] - t[i]))[:, None]
                    line = v[i] * (1 - k) + v[j] * k
                    if turn:
                        line /= np.linalg.norm(line, axis=1, keepdims=True)
                        off = np.degrees(2 * np.sqrt(np.clip(((line - v[i:j + 1]) ** 2).sum(1), 0, 4))).max() * 1.0
                        ok = off < bend
                    else:
                        ok = np.abs(line - v[i:j + 1]).max() < slide
                    if not ok or step > 40:
                        break
                    best, step = j, step + 1
                at.append(best)
                i = best
            if len(at) == 2 and np.abs(v[0] - v[-1]).max() < 1e-7:
                at = [0, m - 1]
            T, O = t[at].astype(np.float32), v[at].astype(np.float32)
            new_acc.append({"bufferView": put(T.tobytes(), {}), "componentType": 5126, "count": len(T), "type": "SCALAR", "min": [float(T.min())], "max": [float(T.max())]})
            new_acc.append({"bufferView": put(O.tobytes(), {}), "componentType": 5126, "count": len(O), "type": "VEC4" if turn else "VEC3"})
            s_["input"], s_["output"], s_["interpolation"] = len(new_acc) - 2, len(new_acc) - 1, "LINEAR"
    for me in J_["meshes"]:
        for p in me["primitives"]:
            p["indices"] = back[p["indices"]]
            p["attributes"] = {k: back[i] for k, i in p["attributes"].items()}
    for sk in J_["skins"]:
        if "inverseBindMatrices" in sk:
            sk["inverseBindMatrices"] = back[sk["inverseBindMatrices"]]
    while len(out) % 4:
        out.append(0)
    J_["accessors"], J_["bufferViews"], J_["buffers"] = new_acc, new_views, [{"byteLength": len(out)}]
    text = json.dumps(J_, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, 28 + len(text) + len(out)) + struct.pack("<II", len(text), 0x4E4F534A) + text + struct.pack("<II", len(out), 0x004E4942) + bytes(out))
    return len(raw), 28 + len(text) + len(out)


def export(obs, rig, lengths, extra):
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs + [rig]:
        o.hide_set(False)
        o.select_set(True)
    bpy.context.view_layer.objects.active = rig
    path = os.path.join(C.MODEL_OUT, "bear.glb")
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format="GLB", export_yup=True, export_texcoords=False,
                              export_normals=True, export_materials="EXPORT", export_vertex_color="ACTIVE", export_animations=True,
                              export_animation_mode="ACTIONS", export_force_sampling=True, export_def_bones=False, export_skins=True)
    a, b = leaner(path)
    with open(os.path.join(C.MODEL_OUT, "bear.json"), "w") as f:
        text = json.dumps({"size": 1.0, **extra, "inks": INKS, "clips": {n: {"seconds": round(t, 4), **M.INFO.get(n, {"speed": 0})} for n, t in lengths.items()}}, indent=1)
        f.write(re.sub(r"\[[^\]]*\]", lambda m: re.sub(r"\s+", " ", m[0]), text) + "\n")
    print(f"wrote bear.glb, {a // 1024} KB made {b // 1024}")


VIEWS = {"side": ((6.6, 0.24, 0.95), (0, 0.24, 0.66), 85), "left": ((-8.6, 0.20, 1.05), (0, 0.20, 0.66), 85), "three": ((4.6, 6.4, 1.7), (0, 0.25, 0.62), 85), "back": ((-4.0, -6.9, 1.9), (0, 0.05, 0.62), 85),
         "front": ((0.0, 6.6, 1.35), (0, 0.10, 0.66), 85), "face": ((1.3, 2.75, 1.10), (0, 1.02, 0.92), 85), "profile": ((2.5, 1.10, 0.98), (0, 1.05, 0.93), 85),
         "nose": ((0.0, 3.4, 1.00), (0, 1.05, 0.93), 85), "feet": ((1.5, 1.9, 0.55), (0.05, 0.10, 0.12), 60), "tall": ((7.4, 7.4, 1.6), (0, 0.10, 1.20), 70), "tallside": ((10.5, 0.1, 1.5), (0, 0.10, 1.20), 70),
         "top": ((0.01, 0.2, 9.0), (0, 0.2, 0.6), 85)}


if __name__ == "__main__":
    C.reset()
    out = os.environ.get("BEAR_PREVIEW", "")
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    want = [a for a in args if a in VIEWS] or ["side", "three", "face", "profile"]
    t = time.time()
    if "clay" in args:
        sc, cam = stage((760, 760), 12)
        ob = body().mesh("clay", 1e9)
        ob.data.shade_smooth()
        for v in want:
            shoot(sc, cam, f"{out}/clay_{v}.png", *VIEWS[v])
        print("sculpted", round(time.time() - t, 1), "s")
        sys.exit()
    heads, tails, parents = M.skeleton()
    rig = M.rig(parents, heads, tails)
    names = list(heads)
    if "look" in args:
        obs = build(rig, names)
        moments = [a.split(":") for a in args if ":" in a]
        sc, cam = stage((900, 900), 24)
        obs[2 if "far" not in args else 0].hide_render = True
        if "far" in args:
            obs[1].hide_render = True
        for m, r in MATS:
            painted(m, r)
        for v in want if not moments else []:
            shoot(sc, cam, f"{out}/look_{v}.png", *VIEWS[v])
        poser = M.Poser()
        for name, u, v in moments:
            got = poser.frames(name)
            M.pose(rig, *got[round(float(u) * (len(got) - 1))])
            bpy.data.objects["floor"].rotation_euler[:2] = [math.radians(M.INFO.get(name, {}).get(k, 0)) for k in ("grade", "side")]
            shoot(sc, cam, f"{out}/look_{name}_{u}_{v}.png", *VIEWS[v])
            print(name, u, "legs reach", round(poser.worst, 3))
        print("done", round(time.time() - t, 1), "s")
        sys.exit()
    obs = build(rig, names)
    print("built", round(time.time() - t, 1), "s")
    poser = M.Poser()
    lengths = M.animate(rig, poser)
    export(obs, rig, lengths, poser.extra())
    print("done", round(time.time() - t, 1), "s")
