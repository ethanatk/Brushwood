"""A small family of Bigg's orcas (Orcinus rectipinnus, once called transients), sculpted, rigged and colored: five animals on one skeleton, each itself.

    blender -b --factory-startup -P blender/orca.py    (add  -- clay  for pictures of the bare sculpt, -- look  for the finished animals, -- pose  for moments of a clip,
                                                        -- check  to measure the movements, in $ORCA_PREVIEW; with the names of whales, views and clips, far, seconds)

Writes assets/models/orca.glb and orca.json. Facing +Y here, which is -Z (three.js "forward") once exported. Life size: 6.4 m at size 1; see WHALES for each.
One mesh a whale, "body_bull" and so on ("hide" and "eyes"), and "bodyFar_bull" for afar. All colors are in COLOR_0. How they move: orca_moves.py. Tools: humpback.py's and others'.

What makes them Bigg's and not residents: a fin with a wide base and a pointed tip; behind it a large saddle of one even gray that reaches forward under the fin; scars.
The black, the white and the gray meet at sharp borders: the triangles are cut along them (cut()), and each side has points of its own color.
"""
import json
import math
import os
import sys
import time

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402
import orca_moves as M  # noqa: E402
import sculpt as S  # noqa: E402
from bigfoot import mix, ramp, shoot, stage, unit  # noqa: E402
from humpback import fractal, on, oval, snap, three  # noqa: E402
from seal import ball_patch  # noqa: E402
from sealion import solid, thin  # noqa: E402

VOX = 0.0125
J, ARM = M.J, M.ARM
YS = np.linspace(M.SECT[0][0], M.SECT[-1][0], 500)
LIP = ((2.30, -0.185), (2.47, -0.180), (2.62, -0.150), (2.80, -0.128), (2.95, -0.112), (3.05, -0.100))       # how high the mouth is, from its corner forward
CORNER = 2.47
table = lambda t, y: np.interp(y, *zip(*t))  # noqa: E731

# ---------------------------------------------------------------- the five of them
# fin: its height, and its front and hind edges from the back up; nicks: (how high, how deep, how wide) in its hind edge; saddle: a line down one side, (along, down from the ridge, how wide), m
SADDLE = [(-0.86, 0.00, 0.22), (-0.66, 0.16, 0.24), (-0.40, 0.34, 0.20), (-0.14, 0.46, 0.145), (0.08, 0.47, 0.085)]
SHE = dict(front=((0, 0.45), (0.2, 0.29), (0.45, 0.09), (0.7, -0.12), (0.87, -0.29), (1, -0.47)), back=((0, -0.43), (0.2, -0.365), (0.45, -0.345), (0.7, -0.38), (0.87, -0.445), (1, -0.505)))
WHALES = {
    "mother": dict(size=1.02, who="the old mother", fat=1.03, arm=1.0, wide=1.0, span=0.86, curl=0.0, tall=0.84, fin=SHE, nicks=((0.52, 0.090, 0.075), (0.20, 0.028, 0.05)), saddle=SADDLE, eye=(0, 0, 1.0), seed=3,
                   rakes=(((0.36, -0.55, 0.45), (-0.15, -1, -0.25), 0.62, 3, 0.055), ((-0.34, -0.40, 0.45), (0.1, -1, -0.5), 0.55, 4, 0.05), ((0.50, 0.9, 0.2), (0, -1, 0.12), 0.8, 2, 0.06), ((-0.3, -1.4, 0.2), (0, -1, -0.2), 0.5, 3, 0.045))),
    "bull": dict(size=1.17, who="her son, the bull", fat=1.07, arm=1.34, wide=1.36, span=1.02, curl=0.11, tall=1.41, seed=11,
                 fin=dict(front=((0, 0.52), (0.12, 0.38), (0.35, 0.235), (0.6, 0.10), (0.8, -0.015), (0.93, -0.115), (1, -0.20)), back=((0, -0.47), (0.12, -0.405), (0.35, -0.350), (0.6, -0.300), (0.8, -0.268), (0.93, -0.250), (1, -0.235))),
                 nicks=((0.70, 0.085, 0.048), (0.27, 0.055, 0.034)), saddle=[(-0.90, 0.0, 0.25), (-0.68, 0.17, 0.27), (-0.38, 0.38, 0.22), (-0.06, 0.53, 0.155), (0.20, 0.50, 0.085)], eye=(0.01, 0.004, 1.06),
                 rakes=(((0.40, -0.25, 0.40), (0, -1, 0.10), 0.7, 4, 0.055), ((-0.42, -0.30, 0.38), (0, -1, 0.35), 0.6, 3, 0.06), ((-0.45, 0.8, 0.35), (0.1, -1, -0.1), 0.9, 3, 0.05))),
    "daughter": dict(size=0.95, who="her daughter", fat=1.0, arm=0.98, wide=0.98, span=0.85, curl=0.0, tall=0.80, seed=23,
                     fin=dict(front=((0, 0.44), (0.2, 0.31), (0.45, 0.145), (0.7, -0.035), (0.87, -0.175), (1, -0.31)), back=((0, -0.45), (0.2, -0.385), (0.45, -0.340), (0.7, -0.325), (0.87, -0.330), (1, -0.345))),
                     nicks=((0.86, 0.035, 0.035),), saddle=[(-0.80, 0.0, 0.17), (-0.62, 0.15, 0.20), (-0.38, 0.29, 0.17), (-0.18, 0.42, 0.13), (-0.02, 0.56, 0.095), (0.17, 0.60, 0.055)], eye=(-0.02, -0.006, 0.92),
                     rakes=(((0.33, -0.62, 0.44), (0, -1, -0.5), 0.35, 2, 0.05),), spot=((0.44, -0.16, 0.42), 0.038)),
    "young": dict(size=0.72, who="a half-grown one", fat=1.02, arm=0.98, wide=0.98, span=0.84, curl=0.0, tall=0.70, seed=31,
                  fin=dict(front=((0, 0.42), (0.2, 0.27), (0.45, 0.08), (0.7, -0.14), (0.87, -0.32), (1, -0.50)), back=((0, -0.40), (0.2, -0.36), (0.45, -0.355), (0.7, -0.405), (0.87, -0.475), (1, -0.535))),
                  nicks=(), saddle=[(-0.78, 0.0, 0.19), (-0.60, 0.15, 0.20), (-0.36, 0.30, 0.16), (-0.12, 0.40, 0.10)], eye=(0.0, 0.0, 1.0), rakes=()),
    "calf": dict(size=0.42, who="the daughter's calf", fat=1.05, arm=1.02, wide=1.04, span=0.82, curl=0.0, tall=0.56, seed=43,
                 fin=dict(front=((0, 0.42), (0.2, 0.28), (0.45, 0.10), (0.7, -0.09), (0.87, -0.24), (1, -0.40)), back=((0, -0.40), (0.2, -0.37), (0.45, -0.36), (0.7, -0.39), (0.87, -0.43), (1, -0.47))),
                 nicks=(), lean=0.10, saddle=[(-0.74, 0.0, 0.16), (-0.56, 0.14, 0.17), (-0.34, 0.27, 0.13), (-0.14, 0.36, 0.08)], eye=(0.0, 0.0, 1.05), rakes=()),
}


class Whale:
    """One of them: its measures."""

    def __init__(self, name):
        self.name = name
        self.__dict__.update(WHALES[name])
        calf, bull = name == "calf", name == "bull"
        sect = []
        for y, w, a, b in M.SECT:
            k = 1 + (self.fat - 1) * float(np.interp(y, (-2.6, -1.0, 2.2, 2.9), (0.4, 1, 1, 0.5)))
            if calf:                                                 # a big round head and a short thin tail stock
                k *= float(np.interp(y, (-2.6, -1.5, 0.5, 2.0, 2.7, 3.0), (0.90, 0.92, 1.0, 1.09, 1.13, 1.08)))
            if bull:                                                 # deep in the chest and thick in the tail stock
                k *= float(np.interp(y, (-3.0, -2.2, -1.2, 0.0, 1.2, 2.4), (1.05, 1.12, 1.05, 1.0, 1.02, 1.03)))
            sect.append((y, w * k, a * k, b * k))
        self.sect = sect
        self.SEC = np.array([[M.along(y, i, sect) for y in YS] for i in (1, 2, 3)])
        self.blade, self.flukes = Blade(self), Flukes(self)

    def sec(self, y):
        return tuple(np.interp(y, YS, self.SEC[i]) for i in range(3))

    def round(self, P):
        """Where on the skin of its trunk a point is: degrees round from the middle of the belly, and how far down from the ridge, m."""
        x, y, z = P.T
        w, top, bot = self.sec(y)
        c, up, low = (top + bot) / 2, (top - bot) / 2, (top - bot) / 2
        a = np.degrees(np.arctan2(np.abs(x) / w, -(z - c) / np.maximum(up, low)))
        return a, np.radians(180 - a) * (w + up) / 2, (w + up) / 2


class Blade:
    """The right flipper: a broad paddle."""
    U = np.linspace(0, 1, 120)

    def __init__(self, w):
        self.long = ARM * w.arm
        self.root, self.d, self.n = J["shoulder"], np.array(M.ARM_D), np.array(M.ARM_N)
        self.a = np.cross(self.n, self.d)                            # across it, toward its leading edge
        self.a *= np.sign(self.a[1])
        k = np.ones(9) / 9
        lead = np.interp(self.U, (0, 0.12, 0.35, 0.58, 0.78, 0.90, 0.97, 1.0), (0.215, 0.245, 0.285, 0.290, 0.250, 0.180, 0.085, -0.01))
        trail = np.interp(self.U, (0, 0.12, 0.35, 0.58, 0.78, 0.90, 0.97, 1.0), (-0.215, -0.255, -0.320, -0.345, -0.325, -0.275, -0.195, -0.11))
        self.lead, self.trail = (np.convolve(np.pad(e, 4, mode="edge"), k, mode="valid") * w.wide for e in (lead, trail))
        self.thick = np.interp(self.U, (0, 0.15, 0.4, 0.75, 1.0), (0.105, 0.085, 0.060, 0.038, 0.024)) * math.sqrt(w.wide)

    def local(self, p, s=1):
        q = np.asarray(p, dtype=float) * (s, 1, 1) - self.root
        return q @ self.a, q @ self.d / self.long, q @ self.n

    def field(self, s):
        r, a, d, n = self.root, self.a, self.d, self.n

        def fn(x, y, z):
            q = (x * s - r[0], y - r[1], z - r[2])
            v, u, h = (q[0] * e[0] + q[1] * e[1] + q[2] * e[2] for e in (a, d, n))
            u = u / self.long
            uu = np.clip(u, 0, 1)
            le, tr, th = (np.interp(uu, self.U, e) for e in (self.lead, self.trail, self.thick))
            mid, half = (le + tr) / 2, np.maximum((le - tr) / 2, 0.01)
            t = np.clip((v - mid) / half, -1, 1)
            e = oval(v - mid, h + 0.03 * uu * uu, half, th * (0.90 + 0.20 * t))
            past = np.maximum(np.maximum(-u, u - 1), 0) * self.long
            return np.where(past > 0, np.sqrt(np.maximum(e, 0) ** 2 + past ** 2), e).astype(np.float32)
        tip, w = r + d * self.long, float(np.abs(self.trail).max())
        pts = np.array([p * (s, 1, 1) for e in (r, tip) for p in (e + a * w + n * 0.12, e - a * w - n * 0.12, e + a * w - n * 0.12, e - a * w + n * 0.12)])
        return pts.min(0), pts.max(0), fn


class Flukes:
    X_ = np.linspace(0, 1, 160)

    def __init__(self, w):
        self.half, self.curl = w.span, w.curl
        x = self.X_
        lead = np.interp(x, (0, 0.06, 0.16, 0.35, 0.58, 0.78, 0.92, 1.0), (-2.72, -2.80, -2.93, -3.04, -3.15, -3.27, -3.40, -3.52))
        trail = np.interp(x, (0, 0.04, 0.12, 0.30, 0.55, 0.80, 0.94, 1.0), (-3.33, -3.40, -3.49, -3.535, -3.53, -3.52, -3.54, -3.56))
        k = np.ones(7) / 7
        self.lead, self.trail = (np.convolve(np.pad(e, 3, mode="edge"), k, mode="valid") for e in (lead, trail))
        self.thick = np.interp(x, (0, 0.12, 0.35, 0.7, 1.0), (0.066, 0.052, 0.038, 0.028, 0.020))

    def mid(self, q):
        return -self.curl * np.maximum(q - 0.25, 0) ** 2 * 1.6       # a grown bull's droop at the tips

    def plan(self, x, y):
        """How far inside its edges, seen from above."""
        q = np.abs(x) / self.half
        qq = np.clip(q, 0, 1)
        le, tr = (np.interp(qq, self.X_, e) for e in (self.lead, self.trail))
        return np.minimum(np.minimum((le - y) * 0.86, y - tr), (1 - q) * self.half * 0.6)

    def __call__(self, x, y, z):
        q = np.abs(x) / self.half
        qq = np.clip(q, 0, 1)
        le, tr, th = (np.interp(qq, self.X_, e) for e in (self.lead, self.trail, self.thick))
        mid, half = (le + tr) / 2, np.maximum((le - tr) / 2, 0.012)
        t = np.clip((y - mid) / half, -1, 1)
        e = oval(y - mid, z - self.mid(qq), half, th * (0.86 + 0.24 * t))
        past = np.maximum(q - 1, 0) * self.half
        return np.where(past > 0, np.sqrt(np.maximum(e, 0) ** 2 + past ** 2), e).astype(np.float32)


# ---------------------------------------------------------------- the sculpt

def finned(w, q):
    """Its fin's front and hind edge at q (0 at the back, 1 at the tip)."""
    a, b = table(w.fin["front"], q), table(w.fin["back"], q)
    for at, deep, wide in w.nicks:
        b = b + deep * np.clip(1.35 - 1.35 * np.abs(q - at) / wide * (1 + 0.5 * (q > at)), 0, 1)               # a torn place: steeper above than below
    return a, np.minimum(b, a - 0.012)


def sculpt(w):
    f = S.Field((-1.85, -3.66, -1.32 - 0.12 * w.arm), (1.85, 3.16, 0.72 + w.tall), VOX)
    y0, y1 = YS[0], YS[-1]

    def trunk(x, y, z):
        yy = np.clip(y, y0, y1)
        a, top, bot = w.sec(yy)
        c, h = (top + bot) / 2, (top - bot) / 2
        e = oval(x, z - c, a, h)
        e = e - 0.028 * ramp(-1.0, -2.2, yy) * np.exp(-(x / 0.05) ** 2)                                        # the keel of its tail stock, over and under
        past = np.maximum(np.maximum(y0 - y, y - y1), 0)
        return np.where(past > 0, np.sqrt(np.maximum(e, 0) ** 2 + past ** 2), e).astype(np.float32)
    f._blend((-0.8, y0, -0.9), (0.8, y1, 0.8), trunk, 0.02, False)
    f._blend((-w.span - 0.02, -3.60, -0.25), (w.span + 0.02, -2.70, 0.10), w.flukes, 0.075, False)
    for s in (-1, 1):
        lo, hi, fn = w.blade.field(s)
        f._blend(lo, hi, fn, 0.10, False)
    base = lambda y: np.interp(y, YS, w.SEC[1])  # noqa: E731

    def fin(x, y, z):
        q = (z - base(np.clip(y, -0.8, 0.8)) + 0.03) / w.tall
        qq = np.clip(q, 0, 1)
        a, b = finned(w, qq)
        mid, half = (a + b) / 2, (a - b) / 2
        t = np.clip((y - mid) / half, -1, 1)
        x = x - getattr(w, "lean", 0) * qq ** 2                      # (a small calf's flops a little)
        e = oval(y - mid, x, half, (0.088 - 0.064 * qq ** 0.8) * (0.92 + 0.18 * t))
        past = np.maximum(q - 1, 0) * w.tall
        return np.where(past > 0, np.sqrt(np.maximum(e, 0) ** 2 + past ** 2), e).astype(np.float32)
    f._blend((-0.14, -0.75, 0.45), (0.24, 0.62, 0.66 + w.tall), fin, 0.085, False)
    # the head: a hint of a beak, the mouth, the eye, one blowhole
    for s in (-1, 1):
        pts = []
        for y in (3.035, 2.98, 2.88, 2.74, 2.60, CORNER):
            a, top, bot = w.sec(y)
            z = float(table(LIP, y))
            pts.append(snap(f, (s * float(a) * 0.98, y, z)))
        f.path(pts, [0.012, 0.014, 0.014, 0.013, 0.012, 0.009], 0.012, cut=True)
        e = J["eye"] * (s, 1, 1)
        e = snap(f, e)
        f.ball(e - (0.030 * s, 0, 0), (0.050, 0.075, 0.050), 0.04)
    hole = snap(f, (-0.015, 2.36, 0.45))
    f.ball(hole + (0, -0.03, -0.060), (0.13, 0.26, 0.058), 0.16)
    f.path([hole + (-0.050, 0.030, 0.012), hole + (0, -0.012, 0.018), hole + (0.050, 0.030, 0.012)], [0.012, 0.016, 0.012], 0.010, cut=True)
    return f


# ---------------------------------------------------------------- the markings

def capsules(u, v, path):
    """How far inside a line of a certain width (u, v, width at each point) a place is."""
    best = np.full(len(u), -9.0)
    for (a, b, r), (c, d, q) in zip(path, path[1:]):
        l2 = (c - a) ** 2 + (d - b) ** 2
        t = np.clip(((u - a) * (c - a) + (v - b) * (d - b)) / l2, 0, 1)
        e = (r + (q - r) * t) - np.hypot(u - a - (c - a) * t, v - b - (d - b) * t)
        h = np.maximum(0.05 - np.abs(best - e), 0) / 0.05            # one runs smoothly over into the next
        best = np.maximum(best, e) + h * h * 0.05 * 0.25
    return best


BELLY = ((-2.15, -30), (-2.02, 0), (-1.9, 9), (-1.6, 13), (-1.1, 16), (-0.5, 24), (-0.1, 24), (0.3, 20), (0.8, 20), (1.15, 25), (1.45, 36), (1.75, 50), (2.05, 63), (2.30, 74), (2.47, 82))      # how far round from the middle of the belly the white goes, degrees
FLANK = [(-0.15, 12, 0.10), (-0.55, 28, 0.20), (-0.92, 47, 0.245), (-1.26, 64, 0.225), (-1.54, 77, 0.155), (-1.74, 86, 0.070)]      # the lobe that sweeps up its side: along, degrees round, width


def white(w, P, n, f):
    """How far inside the white a place on its skin is, m: chin and belly, the lobe on its flank, the patch behind the eye, the underside of its flukes."""
    x, y, z = P.T
    a, down, R = w.round(P)
    rng = np.random.default_rng(w.seed)
    j = rng.normal(0, 1, 12)
    wob = 0.012 * fractal(P, 1.7, w.seed, 2)
    lip = table(LIP, y)
    belly = np.where(y > CORNER, (lip - z), np.minimum(np.radians(table(BELLY, y) + 2.0 * j[0] - a) * R, 0.35))
    blend = ramp(CORNER - 0.12, CORNER + 0.02, y)
    belly = np.where((y > CORNER - 0.12) & (y <= CORNER), mix(belly, lip - z, blend), belly)
    lobe = capsules(y + 0.03 * j[1], np.radians(a) * R, [(p, math.radians(q + 2.5 * j[2]) * float((lambda s: (s[0] + (s[1] - s[2]) / 2) / 2)(w.sec(p))), r * (1 + 0.05 * j[3])) for p, q, r in FLANK])
    dy, dz, k = w.eye
    side = np.where(np.abs(x) > 0.08, 0, -1.0)
    patch = capsules(y - dy, z - dz - 0.02 * (w.name == "calf"), [(2.36, 0.055, 0.062 * k), (2.22, 0.098, 0.098 * k), (2.02, 0.140, 0.108 * k), (1.86, 0.165, 0.080 * k)]) + side
    h = np.maximum(0.06 - np.abs(belly - lobe), 0) / 0.06
    out = np.maximum(np.maximum(belly, lobe) + h * h * 0.015 + wob, patch + wob * 0.12)
    for s in (1, -1):                                                # flippers are black on both sides
        v, u, hh = w.blade.local(P, s)
        out = np.where((u > 0.03) & (x * s > 0.40) & (np.abs(hh) < 0.18) & (np.abs(v) < 0.42 * w.wide), np.minimum(out, -0.03 - 0.1 * np.clip(u, 0, 1)), out)
    under = np.minimum(w.flukes.plan(x, y) - 0.045 - 0.6 * wob, np.minimum((-n[:, 2] - 0.25) * 0.12, (-2.93 - y) + 0.02))
    return np.where(y < -2.55, under, out)


def saddle(w, P):
    x, y, z = P.T
    a, down, R = w.round(P)
    e = capsules(y, down, w.saddle) + 0.030 * fractal(P, 2.2, w.seed + 5, 3)
    return np.where(np.abs(y) < 1.6, np.minimum(e, 0.035 - (z - np.interp(y, YS, w.SEC[1]))), -1.0)            # (not on the fin)


def refine(P, F, field, longest, reach=0.25):
    """Split the triangles' long edges near such a border, till it can be drawn smoothly."""
    for _ in range(5):
        v = field(P)
        E = np.sort(np.stack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]], axis=1), axis=2)                      # triangle, side, ends
        U, back = np.unique(E.reshape(-1, 2), axis=0, return_inverse=True)
        a, b = U.T
        ln = np.linalg.norm(P[a] - P[b], axis=1)
        long = (ln > longest) & (np.minimum(np.abs(v[a]), np.abs(v[b])) < ln * reach) | (ln > longest) & (v[a] * v[b] < 0)
        if not long.any():
            break
        no = np.full(len(U), -1)
        no[long] = len(P) + np.arange(long.sum())
        P = np.concatenate([P, (P[a[long]] + P[b[long]]) / 2])
        out = []
        for tri, m in zip(F, no[back.reshape(-1, 3)]):
            k = int((m >= 0).sum())
            if k == 0:
                out.append(tri)
                continue
            if k == 3:
                (i, j, q), (x, y, z) = tri, m
                out += [(i, x, z), (x, j, y), (z, y, q), (x, y, z)]
                continue
            o = int(np.argmax(m >= 0)) if k == 1 else (int(np.argmin(m >= 0)) + 1) % 3                         # so that the first side is split (and, of two, the second)
            i, j, q = (tri[(o + d) % 3] for d in range(3))
            x, y = m[o], m[(o + 1) % 3]
            out += [(i, x, q), (x, j, q)] if k == 1 else [(x, j, y), (i, x, y), (i, y, q)]
        F = np.array(out)
    return P, F


def cut(P, F, tag, field, bit, near=0.28):
    """Cut the triangles along the border where a function of the place turns from + to -: points close to it are moved onto it, the rest are split. tag: a number for each triangle, to
    which `bit` is added inside. Returns (points, triangles, tags)."""
    P, F = P.copy(), F.copy()
    v = field(P)
    E = np.sort(np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), axis=1)
    E = np.unique(E, axis=0)
    a, b = E.T
    x = v[a] * v[b] < 0
    a, b = a[x], b[x]
    t = v[a] / (v[a] - v[b])
    moved = {}
    for i, j, q in zip(a, b, t):
        for p, o, k in ((i, j, q), (j, i, 1 - q)):
            if k < near and k < moved.get(p, (9,))[0]:
                moved[p] = (k, o)
    Q = P.copy()
    for p, (k, o) in moved.items():
        Q[p] = P[p] + (P[o] - P[p]) * k
        v[p] = 0
    P = Q
    out, tags, more, new = [], [], {}, []

    def at(i, j):
        key = (min(i, j), max(i, j))
        if key not in more:
            q = v[key[0]] / (v[key[0]] - v[key[1]])
            more[key] = len(P) + len(new)
            new.append(P[key[0]] + (P[key[1]] - P[key[0]]) * q)
        return more[key]
    for tri, g in zip(F, tag):
        s = np.sign(v[tri])
        if s.max() <= 0 or s.min() >= 0:
            out.append(tuple(tri))
            tags.append(g + (bit if s.sum() > 0 else 0))
            continue
        k = int(np.argmin(s * s)) if (s == 0).any() else next(i for i in range(3) if s[i] != s[(i + 1) % 3] and s[i] != s[(i + 2) % 3])
        i, j, m = (int(tri[(k + d) % 3]) for d in range(3))
        if s[k] == 0:
            e = at(j, m)
            parts = [((i, j, e), v[j]), ((i, e, m), v[m])]
        else:
            e, d = at(i, j), at(m, i)
            parts = [((i, e, d), v[i]), ((e, j, m), v[j]), ((e, m, d), v[j])]
        for q, sign in parts:
            out.append(q)
            tags.append(g + (bit if sign > 0 else 0))
    return (np.concatenate([P, np.array(new)]) if new else P), np.array(out), np.array(tags)


# ---------------------------------------------------------------- colors

BLACK, PALE, GRAY = (0.0125, 0.0135, 0.0155), (0.80, 0.80, 0.77), (0.250, 0.258, 0.268)
PEACH = (0.80, 0.505, 0.290)                                         # a small calf's: the blood shows through its thin blubber
WHITE_, SADDLE_ = 1, 2


def paint(w, P, n, tag, f):
    """COLOR_0. tag: 1 white, 2 saddle, 0 black."""
    x, y, z = P.T
    broad, small, fine = fractal(P, 0.9, w.seed), fractal(P, 4.5, w.seed + 1), fractal(P, 14.0, w.seed + 2, 2)
    calf = w.name == "calf"
    black = np.array(BLACK) * (2.2 if calf else 1.0) * (1 + 0.25 * broad + 0.20 * small)[:, None]
    pale = np.array(PEACH if calf else PALE) * (1 + 0.03 * broad + 0.03 * small)[:, None]
    if calf:
        pale = pale * (1 - 0.14 * ramp(0.1, 0.5, broad)[:, None] * np.array((0.2, 0.7, 1.0)))
    a, down, R = w.round(P)
    long = fractal(P * (1, 0.30, 1), 9.0, w.seed + 4, 3)              # streaks along it
    edge = np.clip(saddle(w, P) / 0.12, 0, 1)
    gray = np.array(GRAY) * {"young": 0.86, "calf": 0.42}.get(w.name, 1.0) * ((0.74 + 0.30 * edge) * (1 + 0.22 * long + 0.08 * fine))[:, None]
    img = np.where((tag == 1)[:, None], pale, np.where((tag >= 2)[:, None], gray, black))
    ao = f.openness(P, n, (0.03, 0.07, 0.15, 0.28))
    img = img * (0.62 + 0.38 * ao)[:, None]
    e = np.minimum(*(np.linalg.norm(P - J["eye"] * (s, 1, 1), axis=1) for s in (1, -1)))
    img = on(img, (0.030, 0.030, 0.034), 0.7 * ramp(0.09, 0.05, e) * (tag == 0))
    img = on(img, (0.003, 0.003, 0.004), ramp(0.030, 0.012, np.minimum.reduce([np.linalg.norm(P - np.array((q, 2.36 + abs(q) * 0.7, w.sec(2.36)[1] + 0.012)), axis=1) for q in (-0.055, -0.03, -0.012, 0.012, 0.03)])))
    return np.clip(img, 0.002, 1)


def rakes(w, f):
    """Pale lines other orcas' teeth have left, side by side, as thin ribbons on the skin; and a round scar."""
    P, F, N, Cc = [], [], [], []
    rng = np.random.default_rng(w.seed + 60)
    for at, way, ln, k, apart in w.rakes:
        way = unit(np.array(way, dtype=float))
        p0 = snap(f, np.array(at) * (1.0, 1, 1))
        n0 = f.slope(p0[None])[0].astype(float)
        over = unit(np.cross(n0, way))
        for i in range(k):
            long, p, d = ln * rng.uniform(0.65, 1.0), snap(f, p0 + over * apart * (i - (k - 1) / 2) + way * rng.uniform(-0.05, 0.05)), way
            m = max(int(long / 0.05), 4)
            q0 = len(P)
            for j in range(m + 1):
                n = f.slope(p[None])[0].astype(float)
                d = unit(d - n * (d @ n) + rng.normal(0, 0.007, 3))
                a = np.cross(n, d)
                wide = 0.0085 * math.sin(math.pi * (j + 0.5) / (m + 1)) ** 0.6 * rng.uniform(0.8, 1.15)
                tone = 0.44 if saddle(w, p[None])[0] > 0 else 0.15
                for g in (-1, 1):
                    P.append(p + a * g * wide + n * 0.0045)
                    N.append(n)
                    Cc.append(np.array((1, 1.01, 1.02)) * tone)
                p = snap(f, p + d * long / m)
            for j in range(m):
                q = q0 + 2 * j
                F += [(q, q + 3, q + 1), (q, q + 2, q + 3)]
    if hasattr(w, "spot"):
        at, r = w.spot
        p = snap(f, np.array(at))
        n = f.slope(p[None])[0].astype(float)
        a = unit(np.cross(n, (0, 0, 1)))
        b = np.cross(n, a)
        k = len(P)
        P.append(p + n * 0.006)
        N.append(n)
        Cc.append(np.array((0.40, 0.405, 0.41)))
        for i in range(10):
            t = C.TAU * i / 10
            P.append(snap(f, p + (a * math.cos(t) * 1.35 + b * math.sin(t)) * r) + n * 0.004)
            N.append(n)
            Cc.append(np.array((0.34, 0.345, 0.35)))
        F += [(k, k + 1 + i, k + 1 + (i + 1) % 10) for i in range(10)]
    if not P:
        return None
    P, F, N, Cc = (np.array(q) for q in (P, F, N, Cc))
    wrong = np.einsum("ij,ij->i", np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]), N[F[:, 0]]) < 0
    F[wrong] = F[wrong][:, ::-1]
    return P, F, N, Cc


def eye(f, s):
    m = np.array((s, 1, 1))
    look = unit(np.array((1.0, 0.16, -0.12))) * m
    c = snap(f, J["eye"] * m) - look * 0.006
    tone = lambda deg, b: (0.40, 0.44, 0.48) if deg == 28 and 0.08 < (b / C.TAU if s > 0 else (0.5 - b / C.TAU) % 1) < 0.24 else (0.004, 0.004, 0.005) if deg <= 40 else (0.040, 0.026, 0.018) if deg <= 60 else (0.012, 0.012, 0.013)  # noqa: E731
    return ball_patch(c, 0.030, look, (0, 28, 42, 60, 85), 10, tone)


# ---------------------------------------------------------------- how the bones hold the skin

def weigh(w, P, names):
    ix = {n: i for i, n in enumerate(names)}
    W = np.zeros((len(P), len(names)))
    x, y, z = P.T
    past = [ramp(b - k, b + k, y) for n, b, k in M.CHAIN if n != "pelvis"]                                      # 1 ahead of each joint
    cuts = [n for n, _, _ in M.CHAIN if n != "pelvis"]
    ahead = np.zeros(len(P))
    for n, p in zip(cuts[:3], past[:3]):                              # head, neck, chest
        W[:, ix[n]] = np.maximum(p - ahead, 0)
        ahead = np.maximum(ahead, p)
    W[:, ix["pelvis"]] = past[3] - ahead
    for i, n in enumerate(cuts[3:], 3):
        W[:, ix[n]] = (1 - past[i]) * (past[i + 1] if i + 1 < len(past) else 1)
    W = np.maximum(W, 0)
    W /= W.sum(1, keepdims=True)

    def hold(name, m):
        nonlocal W
        W *= (1 - m)[:, None]
        W[:, ix[name]] += m
    up = z - np.interp(y, YS, w.SEC[1])
    fin = (np.abs(x) < 0.30) * (np.abs(y) < 1.0)
    hold("fin1", fin * ramp(0.02, 0.24, up))
    hold("fin2", fin * ramp(0.30, 0.64, up))
    hold("fin3", fin * ramp(0.74, 1.12, up))
    for s, t in ((1, "R"), (-1, "L")):
        v, u, h = w.blade.local(P, s)
        u = u * w.blade.long
        own = (x * s > 0.36)
        near = ramp(0.32, 0.05, np.maximum(np.abs(v) - 0.36 * w.wide, 0) + np.maximum(np.abs(h) - 0.05, 0))
        hold("arm" + t, own * near * ramp(-0.10, 0.24, u))
        hold("hand" + t, own * near * ramp(M.BEND * ARM - 0.22, M.BEND * ARM + 0.22, u))
        back = y < -2.7
        hold("lobe" + t, back * ramp(M.TIPS[0] - 0.13, M.TIPS[0] + 0.13, x * s))
        hold("tip" + t, back * ramp(M.TIPS[1] - 0.13, M.TIPS[1] + 0.13, x * s))
    return W


# ---------------------------------------------------------------- putting it together

MATS = ("hide", "eyes")
NEAR, AFAR = 9500, 950


def skinned(w, f, far):
    """The points, triangles and what color each is, cut along the borders."""
    ob = f.mesh("sculpt", 1e9)
    thin(ob, AFAR if far else NEAR, np.array((0, 2.45, 0.0)), *((0.15, 1.2) if far else (0.75, 0.95)))
    ob.data.calc_loop_triangles()
    P, F = S.points(ob).astype(float), np.array([t.vertices for t in ob.data.loop_triangles])
    bpy.data.objects.remove(ob)
    edges = ((lambda q: white(w, q, f.slope(q).astype(float), f), WHITE_), (lambda q: saddle(w, q), SADDLE_))
    for fn, _ in edges:
        P, F = refine(P, F, fn, 0.26 if far else 0.070)
        P = P - f.slope(P) * np.clip(f.at(P), -0.02, 0.02)[:, None] * 0.9
    tag = np.zeros(len(F), dtype=int)
    for fn, bit in edges:
        P, F, tag = cut(P, F, tag, fn, bit)
        P = P - f.slope(P) * np.clip(f.at(P), -0.01, 0.01)[:, None] * (0.0 if far else 0.9)
    area = np.linalg.norm(np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]), axis=1)
    F, tag = F[area > 1e-7], tag[area > 1e-7]
    tag = np.where(tag == 3, 1, tag)
    keys = F.astype(np.int64) * 4 + tag[:, None]                      # each point once for each color it borders on
    used, G = np.unique(keys, return_inverse=True)
    return P[used // 4], G.reshape(F.shape), used % 4


def build(rig, names, who=None, fars=(False, True)):
    one = lambda n, name: np.eye(len(names))[np.full(n, names.index(name))]  # noqa: E731
    obs = []
    for name in who or WHALES:
        t = time.time()
        w = Whale(name)
        f = sculpt(w)
        for far in fars:
            P, F, tag = skinned(w, f, far)
            n = f.slope(P).astype(float)
            parts = [(P, F, n, paint(w, P, n, tag, f), weigh(w, P, names), 0)]
            if not far:
                a = rakes(w, f)
                if a:
                    parts.append((*a, weigh(w, a[0], names), 0))
                for s in (1, -1):
                    a = eye(f, s)
                    parts.append((*a, one(len(a[0]), "head"), 1))
            obs.append(solid(f"body{'Far' if far else ''}_{name}", parts, names, rig, MATS if not far else MATS[:1]))
        print(name, round(time.time() - t, 1), "s")
    return obs


def show(obs, name, far=False):
    for o in obs:
        o.hide_render = o.name != f"body{'Far' if far else ''}_{name}"


# ---------------------------------------------------------------- what the game needs to know, all in the axes of the finished file: x to its right, y up, z behind it

INKS = ["#0b0d10", "#14181c", "#20262b", "#2f373d", "#465058", "#68727a", "#8a9399", "#abb3b6", "#cdd2d2", "#e8eae6", "#fbfaf4", "#6b4a34", "#c58a5e", "#eebd92"]      # for the Painted look (tried on island 1701, 28DEC2026): the last three are the calf's peach
GLOSS, MURK = 0.7, 9                    # there: how rough the wet hide is (at the humpback's 0.34 the sun's sheen looked like white markings); how soon it is lost under water, as for the humpback


def outline(w):
    """Points on its skin from which water runs when they come out, and that break the surface when they go in: (bone, place, how wide a piece it stands for)."""
    out = []
    for y in np.arange(-2.8, 2.9, 0.42):
        a, top, bot = w.sec(y)
        b = "pelvis" if -0.55 < y < 0.5 else min((n for n in M.NAMES if n != "pelvis"), key=lambda n: abs((M.AT[n] + (M.FORE_ENDS.get(n) or M.REAR_ENDS.get(n))) / 2 - y))
        for s in (1, -1):
            out.append((b, (s * a * 0.75, y, (top + bot) / 2 + (top - bot) / 2 * 0.62), 0.8))
        if -2.4 < y < 2.8:
            out.append((b, (0, y, bot), 1.0))
    for q, b in ((0.3, "fin1"), (0.62, "fin2"), (0.92, "fin3")):
        out.append((b, (0, float(finned(w, q)[1]), M.RIDGE + q * w.tall), 0.5))
    for s, t in ((1, "R"), (-1, "L")):
        for q, b in ((0.05, "fluke"), (0.30, "fluke"), (0.60, "lobe" + t), (0.92, "tip" + t)):
            out.append((b, (s * q * w.span, float(np.interp(q, w.flukes.X_, w.flukes.trail)) + 0.02, 0), 0.5))
        for u, b in ((0.35, "arm"), (0.65, "hand"), (0.95, "hand")):
            p = w.blade.root + w.blade.d * u * w.blade.long + w.blade.a * float(np.interp(u, w.blade.U, w.blade.trail))
            out.append((b + t, p * (s, 1, 1), 0.6))
    return [{"bone": b, "at": three(p), "wide": round(0.45 * q, 2)} for b, p, q in out]                 # (smaller than a humpback, and drops show more on black)


BLOWHOLE = ("head", (0, 2.36, 0.44))
# what strikes the water, how hard (as the humpback's: 1 its breach, before `stir` takes it down to an orca's), and how high it is when it does
HITS = {"lobtail": (("fluke", (0, -3.3, 0)), 0.80, 0.06, 2.2), "breach": (("neck", (0, 1.2, 0)), 0.92, 0.30, 2.0), "pop": (("head", (0, 2.8, -0.2)), 0.18, 0.02, 0.8), "porpoise": (("head", (0, 2.9, -0.1)), 0.42, 0.0, 1.5)}


def happenings(poser):
    """When and where in each clip it blows, something strikes the water, and its flukes leave a footprint; how deep the sea must be; where the clips meet. (As humpback.py's.)"""
    clips, dt = {}, 1 / 60
    for name, long, fn in poser.list():
        c = clips[name] = {"seconds": long, "speed": M.SPEEDS.get(name, 0), "goes": "fall" if name in M.FALLS else "speed"}
        if name in M.ONCE:
            c["once"] = True
        ts = np.arange(0, long + dt / 2, dt)
        blow, hit, notch, low, high = [], [], [], 0, -9
        for t in ts:
            o, P, _ = poser.solve(fn(t))
            blow.append(poser.point(o, P, *BLOWHOLE))
            notch.append(poser.point(o, P, "fluke", (0, -3.34, 0)))
            z = [poser.point(o, P, "head", (0, 2.95, -0.2)).z, notch[-1].z, *(poser.point(o, P, "hand" + s, tuple((J["shoulder"] + np.array(M.ARM_D) * ARM * 1.3) * (k, 1, 1))).z for s, k in (("R", 1), ("L", -1)))]
            low, high = min(low, *z), max(high, *z)
            if name in HITS:
                hit.append(poser.point(o, P, *HITS[name][0]))
        zb, zn = (np.array([p.z for p in q]) for q in (blow, notch))
        if name == "rest":
            c["blows"] = [M.BREATH]
        elif name in ("breathe", "pop", "dive", "rise", "porpoise"):
            c["blows"] = [round(float(ts[np.nonzero(zb > 0.02)[0][0]]) + 0.05, 2)]
        if hit:
            _, size, level, least = HITS[name]
            z = np.array([p.z for p in hit])
            c["splashes"] = [{"t": round(float(ts[i]), 2), "at": three((hit[i].x, hit[i].y, 0)), "size": size, "speed": round(float((z[i - 1] - z[i]) / dt), 1)}
                             for i in range(1, len(z)) if z[i] <= level < z[i - 1] and z[i - 1] - z[i] > least * dt]
        if name != "swim":
            c["prints"] = [{"t": round(float(ts[i]), 2), "at": three((0, notch[i].y, 0)), "size": round(float(np.clip(1.0 + zn[i] / 3, 0.4, 1)), 2)}
                           for i in range(1, len(zn) - 1) if name in ("breathe", "pop", "dive", "rise", "rush") and zn[i] >= zn[i - 1] and zn[i] > zn[i + 1] and -1.7 < zn[i] < 0]
            c["needs"] = round(-low + 0.6, 1)
        a, b = fn(0.0), fn(long)
        base = {q: poser.raw[q][1](0).pitch[M.IX["loin"]] for q in ("swim", "porpoise", "rest")}
        if name in M.ONCE:
            frm, to = poser.BETWEEN.get(name, ("swim", "swim"))
            z0 = {q: poser.raw[q][1](0).P.z for q in base}
            c["from"], c["to"] = frm, to
            tip = lambda p, q: round(float(p.pitch[M.IX["loin"]] - base[q]), 1)  # noqa: E731
            c["start"] = {"on": 0, "up": round(float(a.P.z), 3) if frm == "swim" else 0, "tip": tip(a, frm) if frm == "swim" else 0}
            c["end"] = {"on": round(float(b.P.y), 3), "up": round(float(b.P.z), 3) if to == "swim" else 0, "tip": tip(b, to) if to == "swim" else 0}
            assert abs(z0["porpoise"] + poser.bound.deep) < 0.1
    return clips


# how they go together, m and s at these animals' own sizes; for whoever has them live on the island
FAMILY = {
    "speed": 2.0, "rush": 5.8, "rushes": ["mother", "daughter", "young", "bull"],   # m/s; a calf this small can't leap along at that speed: with it, they don't rush
    # where each keeps, from the old mother: to her right, behind her; how much later than hers it comes up to breathe, and by how much that varies from one breath to the next
    "places": {"mother": {"right": 0, "behind": 0, "late": 0, "vary": 0.5}, "daughter": {"right": 5.5, "behind": 3.0, "late": 0.9, "vary": 0.6}, "calf": {"right": 7.2, "behind": 3.6, "late": 1.5, "vary": 0.5, "by": "daughter"},
               "young": {"right": -5.0, "behind": 6.0, "late": 2.1, "vary": 1.0}, "bull": {"right": 17.0, "behind": 8.0, "late": 3.4, "vary": 1.5}},
    # resting: side by side in a line, close, breathing nearly together
    "line": {"mother": {"right": 0, "behind": 0, "late": 0}, "daughter": {"right": 2.7, "behind": 0.5, "late": 0.8}, "calf": {"right": 4.2, "behind": 0.9, "late": 1.6}, "young": {"right": -2.4, "behind": 0.8, "late": 1.3}, "bull": {"right": 6.9, "behind": 0.2, "late": 0.4}},
    "breaths": [4, 6], "between": [14, 24], "under": [240, 300],      # breaths before a long dive, s under water between two, s a long dive lasts (in life)
    "room": 1.6,                                                     # m, middle to middle, no two nearer (at size 1)
}


def export(obs, rig, poser):
    M.animate(rig, poser)
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs + [rig]:
        o.hide_set(False)
        o.hide_render = False
        o.select_set(True)
    bpy.context.view_layer.objects.active = rig
    path = os.path.join(C.MODEL_OUT, "orca.glb")
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format="GLB", export_yup=True, export_texcoords=False, export_normals=True, export_materials="EXPORT", export_image_format="NONE",
                              export_vertex_color="ACTIVE", export_animations=True, export_animation_mode="ACTIONS", export_force_sampling=True, export_def_bones=False, export_skins=True)
    b, p = BLOWHOLE
    whales = [{"name": k, "who": w["who"], "size": w["size"], "fin": round(w["tall"] * w["size"], 2)} for k, w in WHALES.items()]
    with open(os.path.join(C.MODEL_OUT, "orca.json"), "w", newline="\n") as f:
        json.dump({"long": M.LONG, "whales": whales, "water": 0.0, "stir": 0.42, "depth": M.DEPTH, "afloat": M.AFLOAT, "stroke": M.BEAT, "blowhole": {"bone": b, "at": three(p)}, "eye": three(J["eye"]),
                   "points": outline(Whale("mother")), "inks": INKS, "rough": GLOSS, "murk": MURK, "breach": {"out": round(poser.facts["out"], 2), "exit": M.EXIT}, "family": FAMILY, "clips": happenings(poser)}, f, indent=1)
    print("wrote orca.glb,", os.path.getsize(path) // 1024, "KB")


def materials():
    """For the pictures here."""
    for name, rough in (("hide", 0.28), ("eyes", 0.05)):
        n = C.Nodes(bpy.data.materials.get(name))
        b = n.new("ShaderNodeBsdfPrincipled")
        n.link(n.new("ShaderNodeVertexColor", layer_name="Col").outputs[0], b.inputs["Base Color"])
        b.inputs["Roughness"].default_value = rough
        n.link(b.outputs[0], n.out.inputs["Surface"])


VIEWS = {"side": ((11.5, -0.2, 0.9), (0, -0.2, 0.25), 50), "left": ((-11.5, -0.2, 0.9), (0, -0.2, 0.25), 50), "three": ((6.2, 7.2, 2.6), (0, 0.2, 0.15), 50), "back": ((-5.0, -7.5, 3.6), (0, -0.5, 0.2), 50), "top": ((0.01, -0.2, 12), (0, -0.2, 0), 52),
         "under": ((2.0, 1.0, -11), (0, -0.2, 0), 52), "front": ((1.2, 9, 0.7), (0, 0, 0.2), 55), "face": ((3.0, 5.0, 0.9), (0, 2.1, 0), 62), "profile": ((4.2, 2.3, 0.15), (0, 2.2, 0), 60), "fin": ((3.4, -3.4, 2.2), (0, -0.3, 0.9), 45),
         "tail": ((0.8, -6.6, -2.6), (0, -3.1, 0), 62)}


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    out = os.environ.get("ORCA_PREVIEW", "")
    if "check" in args:
        M.check()
        sys.exit()
    C.reset()
    t = time.time()
    who = [k for k in WHALES if k in args]
    views = [a for a in args if a in VIEWS]
    if "clay" in args:
        sc, cam = stage((1000, 560), 12)
        bpy.data.objects["floor"].hide_render = True
        for k in who or ["mother", "bull"]:
            ob = sculpt(Whale(k)).mesh("clay", 1e9)
            ob.data.shade_smooth()
            for v in views or ["side", "three"]:
                shoot(sc, cam, f"{out}/clay_{k}_{v}.png", *VIEWS[v])
            bpy.data.objects.remove(ob)
        sys.exit()
    heads, tails, parents = M.skeleton()
    rig = M.rig(parents, heads, tails)
    look, pose = "look" in args, "pose" in args
    obs = build(rig, list(heads), who if look or pose else None, ("far" in args,) if look or pose else (False, True))
    materials()
    print("built", round(time.time() - t, 1), "s")
    if look or pose:
        sc, cam = stage((1000, 560) if look else (640, 400), 24 if look else 14)
        bpy.data.objects["floor"].hide_render = True
        lamp = bpy.data.objects.new("up", bpy.data.lights.new("up", "SUN"))
        lamp.data.energy, lamp.rotation_euler = 1.2, (math.radians(170), 0, 0)
        sc.collection.objects.link(lamp)
    if look:
        for k in who or WHALES:
            show(obs, k, "far" in args)
            for v in views or ["side", "three", "face"]:
                shoot(sc, cam, f"{out}/look_{k}_{v}.png", *VIEWS[v])
        sys.exit()
    poser = M.Poser()
    if pose:
        me = bpy.data.meshes.new("sea")
        me.from_pydata([(-40, -40, 0), (40, -40, 0), (40, 60, 0), (-40, 60, 0)], [], [(0, 1, 2, 3)])
        m = bpy.data.materials.new("sea")
        n = C.Nodes(m)
        b = n.new("ShaderNodeBsdfPrincipled")
        b.inputs["Base Color"].default_value, b.inputs["Roughness"].default_value, b.inputs["Alpha"].default_value = (0.05, 0.13, 0.16, 1), 0.3, 0.55
        n.link(b.outputs[0], n.out.inputs["Surface"])
        me.materials.append(m)
        sc.collection.objects.link(bpy.data.objects.new("sea", me))
        num = [float(a) for a in args if a.replace(".", "", 1).isdigit()]
        for name, long, fn in poser.list():
            if name not in args and "all" not in args:
                continue
            sc.objects["sea"].hide_render = name in ("swim", "rush", "slow")
            for k in who:
                show(obs, k, "far" in args)
                for i, q in enumerate(num or [long * i / 11 for i in range(12)]):
                    p = fn(q)
                    M.put(rig, *poser.solve(p))
                    bpy.context.view_layer.update()
                    at = Vector((0, p.P.y, p.P.z if name in ("swim", "rush", "slow") else 0.2))
                    for v in views or ["side"]:
                        frm, to, lens = VIEWS[v]
                        shoot(sc, cam, f"{out}/pose_{name}_{k}_{i:02d}_{v}.png", at + Vector(frm) * 1.2, at + Vector(to), lens * 0.95)
        sys.exit()
    export(obs, rig, poser)
    print("done", round(time.time() - t, 1), "s")
