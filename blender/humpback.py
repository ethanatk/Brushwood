"""A humpback whale (Megaptera novaeangliae), sculpted, rigged and colored: one body, with several sets of flukes and back fins to tell whales apart.

    blender -b --factory-startup -P blender/humpback.py    (add  -- clay  for pictures of the bare sculpt, -- look  for the finished animal,
                                                            -- pose  for its postures, -- film  for evenly timed strips, in $HUMPBACK_PREVIEW;
                                                            with the names of views and clips, a set of flukes, a fin, far)

Writes assets/models/humpback.glb and humpback.json. Facing +Y here, which is -Z (three.js "forward") once exported. Life size: 13.8 m.
Meshes, all on the same bones: "body" (hide, horn, eyes, baleen), one of "fluke_*", one of "fin_*"; for afar "bodyFar", "flukeFar_*" and "finFar_*".
All colors are in COLOR_0. How it moves: humpback_moves.py.

What makes it this whale and no other: flippers nearly a third as long as it is, bumpy along the front; knobs on its flat snout and round its jaw; pleats from chin
to belly; a small fin on a hump, two thirds of the way back; broad flukes with a ragged hind edge, white beneath in a pattern each whale has to itself.
"""
import json
import math
import os
import sys
import time

import bmesh
import bpy
import numpy as np
from mathutils import Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402
import humpback_moves as M  # noqa: E402
import sculpt as S  # noqa: E402
from bigfoot import mix, ramp, shoot, stage, unit  # noqa: E402
from seal import ball_patch  # noqa: E402
from sealion import solid, thin  # noqa: E402

VOX = 0.027
J = M.J
LO, HI = (-4.95, -8.15, -2.15), (4.95, 6.85, 1.75)
YS = np.linspace(M.SECT[0][0], M.SECT[-1][0], 600)
SEC = np.array([[M.along(y, i) for y in YS] for i in (1, 2, 3)])
sec = lambda y: tuple(np.interp(y, YS, SEC[i]) for i in range(3))  # noqa: E731

# the head, by how far along it is: the lips' height; half the rostrum's width; its top
LIP = ((3.00, -0.62), (3.35, -0.46), (3.62, -0.24), (3.95, 0.02), (4.40, 0.15), (5.00, 0.17), (5.60, 0.10), (6.10, 0.02), (6.50, -0.04))
WIDE = ((3.0, 1.33), (3.5, 1.24), (4.0, 1.04), (4.6, 0.84), (5.2, 0.68), (5.7, 0.49), (6.1, 0.29), (6.34, 0.08))
TOP = ((3.0, 0.92), (3.6, 0.89), (3.95, 0.83), (4.25, 0.68), (4.8, 0.52), (5.4, 0.40), (6.0, 0.28), (6.34, 0.16))
table = lambda t, y: np.interp(y, *zip(*t))  # noqa: E731
GROOVES = 27                                                         # NOAA and others: 14 to 35


def oval(a, b, ra, rb):
    """About how far (a, b) is from an ellipse of those half-widths: exact near it."""
    k0 = np.sqrt((a / ra) ** 2 + (b / rb) ** 2)
    k1 = np.sqrt((a / ra ** 2) ** 2 + (b / rb ** 2) ** 2)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-6)


def pleats(x, y, z, w, c, low):
    """How deep the skin is folded there: long grooves from the chin to the navel, side by side."""
    a = np.arctan2(x / w, -(z - c) / low)                            # 0 underneath, ±pi/2 at the sides
    g = np.cos(a / (math.pi / 2) * math.pi * GROOVES / 2 * 0.98)
    much = ramp(1.24, 1.00, np.abs(a) + 0.42 * ramp(2.2, -1.2, y)) * ramp(-1.25, 0.0, y + 0.8 * np.abs(a)) * ramp(6.35, 5.8, y)
    return much * np.maximum(-g, -0.35)                              # broad ridges, narrow grooves


# ---------------------------------------------------------------- flippers and flukes: thin blades

class Blade:
    """The right flipper: its leading and trailing edges, by how far out along it one is."""
    U = np.linspace(0, 1, 160)

    def __init__(self):
        self.root, self.d, self.n = J["shoulder"], np.array(M.ARM_D), np.array(M.ARM_N)
        self.a = np.cross(self.n, self.d)                            # across it, toward its leading edge (checked below)
        if self.a[1] < 0:
            self.a = -self.a
        u = self.U
        lead = np.interp(u, (0, 0.10, 0.25, 0.45, 0.65, 0.82, 0.93, 1.0), (0.40, 0.44, 0.46, 0.43, 0.34, 0.20, 0.04, -0.20))
        trail = np.interp(u, (0, 0.08, 0.22, 0.40, 0.60, 0.80, 0.93, 1.0), (-0.46, -0.48, -0.53, -0.51, -0.44, -0.36, -0.30, -0.24))
        k = np.ones(9) / 9
        lead, trail = (np.convolve(np.pad(e, 4, mode="edge"), k, mode="valid") for e in (lead, trail))
        self.bumps = ((0.15, 0.085), (0.27, 0.062), (0.37, 0.070), (0.47, 0.090), (0.57, 0.058), (0.66, 0.056), (0.745, 0.050), (0.825, 0.044), (0.89, 0.034), (0.945, 0.024))
        for at, h in self.bumps:                                     # the knobs, the first and the fourth the largest
            lead = lead + h * np.exp(-((u - at) / 0.021) ** 2)
        rag = sum(h * np.sin(u * f + p) for h, f, p in ((0.016, 47, 0.4), (0.012, 83, 1.9), (0.007, 151, 4.0)))
        trail = trail + rag * ramp(0.35, 0.75, u)
        self.lead, self.trail = lead, trail
        self.thick = np.interp(u, (0, 0.12, 0.35, 0.7, 0.93, 1.0), (0.21, 0.175, 0.125, 0.080, 0.050, 0.028))

    def local(self, p, s=1):
        q = np.asarray(p, dtype=float) * (s, 1, 1) - self.root
        return q @ self.a, q @ self.d / M.ARM, q @ self.n

    def field(self, s):
        r, a, d, n = self.root, self.a, self.d, self.n

        def fn(x, y, z):
            q = (x * s - r[0], y - r[1], z - r[2])
            v, u, h = (q[0] * e[0] + q[1] * e[1] + q[2] * e[2] for e in (a, d, n))
            u = u / M.ARM
            uu = np.clip(u, 0, 1)
            le, tr, th = (np.interp(uu, self.U, e) for e in (self.lead, self.trail, self.thick))
            mid, half = (le + tr) / 2, (le - tr) / 2
            t = np.clip((v - mid) / half, -1, 1)
            th = th * (0.80 + 0.30 * t)                              # thickest toward its front, thin behind
            e = oval(v - mid, h + 0.03 * np.sin(uu * 3), half, th)
            past = np.maximum(np.maximum(-u, u - 1), 0) * M.ARM
            return np.where(past > 0, np.sqrt(np.maximum(e, 0) ** 2 + past ** 2), e).astype(np.float32)
        tip = r + d * M.ARM
        pts = np.array([p * (s, 1, 1) for e in (r, tip) for p in (e + a * 0.6 + n * 0.2, e - a * 0.6 - n * 0.2, e + a * 0.6 - n * 0.2, e - a * 0.6 + n * 0.2)])
        return pts.min(0), pts.max(0), fn


class Flukes:
    """Both lobes: their front and hind edges, by how far out to the side one is."""
    HALF = 2.36
    X_ = np.linspace(0, 1, 240)

    def __init__(self):
        x = self.X_
        lead = np.interp(x, (0, 0.05, 0.14, 0.30, 0.50, 0.70, 0.86, 0.95, 1.0), (-6.02, -6.14, -6.36, -6.58, -6.80, -7.04, -7.32, -7.56, -7.80))
        trail = np.interp(x, (0, 0.03, 0.10, 0.25, 0.42, 0.60, 0.78, 0.92, 1.0), (-7.30, -7.44, -7.66, -7.79, -7.80, -7.74, -7.71, -7.76, -7.86))
        k = np.ones(11) / 11
        lead, trail = (np.convolve(np.pad(e, 5, mode="edge"), k, mode="valid") for e in (lead, trail))
        rag = sum(h * np.sin(x * f + p) for h, f, p in ((0.030, 38, 0.0), (0.022, 71, 1.1), (0.014, 127, 2.0)))
        self.lead, self.trail = lead, trail + rag * ramp(0.05, 0.14, x) * ramp(1.0, 0.92, x)                      # ragged
        self.thick = np.interp(x, (0, 0.10, 0.3, 0.6, 0.9, 1.0), (0.150, 0.120, 0.085, 0.058, 0.034, 0.022))

    def __call__(self, x, y, z):
        q = np.abs(x) / self.HALF
        qq = np.clip(q, 0, 1)
        le, tr, th = (np.interp(qq, self.X_, e) for e in (self.lead, self.trail, self.thick))
        mid, half = (le + tr) / 2, np.maximum((le - tr) / 2, 0.02)
        t = np.clip((y - mid) / half, -1, 1)
        e = oval(y - mid, z - 0.05 * qq * qq, half, th * (0.72 + 0.42 * t))
        past = np.maximum(q - 1, 0) * self.HALF
        return np.where(past > 0, np.sqrt(np.maximum(e, 0) ** 2 + past ** 2), e).astype(np.float32)


BLADE, FLUKES = Blade(), Flukes()


# ---------------------------------------------------------------- the sculpt

def knobs():
    """Where the bumps on its head are: (on the rostrum, on the jaw), each (place, size). A stiff hair grows from each."""
    top, low = [], []
    for i, y in enumerate((4.55, 4.92, 5.28, 5.62, 5.95)):
        top.append(((0.03 * (-1) ** i, y, float(table(TOP, y))), 0.070))
    for s in (-1, 1):
        for i, y in enumerate((3.95, 4.32, 4.68, 5.02, 5.35, 5.66, 5.94, 6.16)):
            y = y + 0.05 * s * (-1) ** i
            top.append(((s * float(table(WIDE, y)) * 0.80, y, float(table(TOP, y)) - 0.17 + 0.02 * i / 8), 0.078 - 0.003 * i))
        for i, (y, down) in enumerate(((3.95, 0.30), (4.35, 0.22), (4.75, 0.34), (5.05, 0.20), (5.38, 0.32), (5.68, 0.18), (5.98, 0.30), (6.22, 0.17))):
            y = y - 0.06 * s * (-1) ** i
            w, _, bot = sec(y)
            z = float(table(LIP, y)) - down
            low.append(((s * float(w) * 1.05, y, z), 0.074 if down < 0.5 else 0.062))
    return top, low


def body(folds=True):
    """Two fields: all but the rostrum, and the rostrum with the crown of the head."""
    f, g = (S.Field(LO, HI, VOX) for _ in range(2))
    y0, y1 = YS[0], YS[-1]

    def trunk(x, y, z):
        yy = np.clip(y, y0, y1)
        w, top, bot = sec(yy)
        lip = table(LIP, yy)
        jaw = ramp(3.05, 3.75, yy)                                   # forward of here it is the lower jaw: a bowl, widest at the lips
        c = mix((top + bot) / 2, lip - 0.05, jaw)
        up = mix((top - bot) / 2, 0.16, jaw)
        low = c - bot
        hump = 0.10 * np.exp(-((yy + 2.35) / 0.75) ** 2) * np.exp(-(x / 0.42) ** 2) * (z > 0)
        keel = 0.05 * ramp(-3.0, -5.0, yy) * np.exp(-(x / 0.10) ** 2)
        dz = z - c
        h = np.where(dz > 0, up, low)
        e = oval(x, dz, w, h)
        q4 = ((np.abs(x) / w) ** 2.6 + (np.abs(dz) / h) ** 2.6) ** (1 / 2.6)
        e = mix(e, (q4 - 1) * np.minimum(w, h), 0.35 * ramp(2.5, 0.0, np.abs(yy - 1.0)))                       # a little squarer round the chest
        e = e - hump - keel
        if folds:
            e = e + 0.050 * pleats(x, yy, z, w, c, low)
        past = np.maximum(np.maximum(y0 - y, y - y1), 0)
        return np.where(past > 0, np.sqrt(np.maximum(e, 0) ** 2 + past ** 2), e).astype(np.float32)
    f._blend((-1.7, y0, -1.7), (1.7, y1, 1.5), trunk, 0.05, False)

    def mouth(x, y, z):                                              # hollow it out, down to the tongue
        yy = np.clip(y, 3.4, 6.40)
        w, _, bot = sec(yy)
        lip = table(LIP, yy)
        wall = np.maximum(w - 0.13 - 0.05 * ramp(5.6, 3.6, yy), 0.03)
        e = oval(x, z - lip - 0.05, wall, np.minimum((lip - bot) * 0.62, 0.72) + 0.05)
        past = np.maximum(np.maximum(3.55 - y, y - 6.36), 0)
        return np.where(past > 0, np.sqrt(np.maximum(e, 0) ** 2 + past ** 2), e).astype(np.float32)
    f._blend((-1.3, 3.4, -1.1), (1.3, 6.4, 0.9), mouth, 0.04, True)
    f._blend((-HI[0], -8.1, -0.3), (HI[0], -5.9, 0.35), FLUKES, 0.16, False)
    for s in (-1, 1):
        lo, hi, fn = BLADE.field(s)
        f._blend(lo, hi, fn, 0.26, False)
        f.ball((1.12 * s, 2.25, -0.55), (0.42, 0.55, 0.36), 0.30)                                               # shoulder

    def rostrum(x, y, z):
        yy = np.clip(y, 2.0, 6.34)
        w, top, bot = sec(yy)
        base = np.maximum(table(LIP, yy) - 0.10, -0.55)
        back = ramp(4.2, 2.9, yy)                                    # backward it becomes the head's crown
        ww, tt = mix(table(WIDE, yy), w * (0.985 - 0.10 * ramp(3.0, 2.2, yy)), back), mix(table(TOP, yy), top - 0.01 - 0.16 * ramp(3.0, 2.2, yy), back)
        dz = z - base
        up = tt - base
        d = oval(x, dz, ww, np.where(dz > 0, up, 0.16 + 0.10 * back))
        flat = np.maximum(np.abs(x) / ww, np.abs(dz) / np.where(dz > 0, up, 0.3)) - 1                          # flat on top, not domed
        d = mix(d, flat * np.minimum(ww, up), 0.30 * ramp(3.6, 4.5, yy))
        d = d - 0.050 * np.exp(-(x / 0.13) ** 2) * ramp(4.1, 4.5, yy) * ramp(6.3, 5.6, yy) * (dz > 0)           # the ridge down its middle
        past = np.maximum(np.maximum(2.0 - y, y - 6.34), 0)
        return np.where(past > 0, np.sqrt(np.maximum(d, 0) ** 2 + past ** 2), d).astype(np.float32)
    g._blend((-1.5, 2.0, -0.9), (1.5, 6.4, 1.2), rostrum, 0.05, False)
    g.ball((0, 3.98, 0.77), (0.24, 0.50, 0.13), 0.30)                                                           # the splash guard in front of the blowholes
    g.ball((0, 3.70, 0.80), (0.30, 0.40, 0.11), 0.24)
    for s in (-1, 1):                                                                                           # two slits, spreading backward
        g.path([(0.045 * s, 3.92, 0.955), (0.095 * s, 3.74, 0.95), (0.165 * s, 3.55, 0.93)], (0.030, 0.045, 0.026), 0.03, cut=True)
    top, low = knobs()
    for f_, lot in ((g, top), (f, low)):
        for p, r in lot:
            p = snap(f_, p)
            f_.ball(p, (r * 1.15, r * 1.3, r), 0.05)
    for s in (-1, 1):                                                                                           # the eye, low, just behind the corner of the mouth
        e = J["eye"] * (s, 1, 1)
        for f_ in (f,):
            f_.ball(e - np.array((0.035 * s, 0, 0)), (0.12, 0.19, 0.13), 0.09)
            f_.ball(e + np.array((0.075 * s, 0.01, -0.01)), (0.055, 0.085, 0.045), 0.02, cut=True)
    f.limb((0, 6.40, -0.18), (0, 6.34, -0.38), 0.12, 0.10, 0.16)                                                # the knob of its chin
    return f, g


def snap(f, p):
    """The nearest place on the surface, or close to it."""
    p = np.array(p, dtype=float)
    for _ in range(12):
        p = p - f.slope(p[None])[0] * float(f.at(p[None])[0]) * 0.8
    return p


def joined(f, g):
    o = S.Field(LO, HI, VOX)
    # the crown melts into the back; forward, rostrum and lips stay apart
    y = o.lo[1] + VOX * np.arange(o.n[1], dtype=np.float32)
    k = (0.004 + 0.32 * ramp(4.05, 3.3, y) * ramp(2.9, 3.4, y))[None, :, None]
    h = np.maximum(k - np.abs(f.d - g.d), 0) / k
    both = np.minimum(f.d, g.d) - h * h * k * 0.25
    o.d = mix(f.d, both, ramp(2.1, 3.05, y)[None, :, None]).astype(np.float32)                                  # (two skins at one depth would swell where they meet)
    return o


# ---------------------------------------------------------------- back fins

FINS = {  # its front and hind edges at several heights, and its height: hooked; hardly there; with a piece gone
    "hook": (0.37, ((0, -2.02, -3.05), (0.3, -2.38, -3.02), (0.6, -2.70, -3.08), (0.85, -2.96, -3.20), (1.0, -3.14, -3.28))),
    "low": (0.22, ((0, -1.95, -3.12), (0.35, -2.20, -3.00), (0.7, -2.45, -2.92), (1.0, -2.68, -2.84))),
    "nick": (0.35, ((0, -2.05, -3.12), (0.30, -2.32, -3.03), (0.48, -2.46, -2.99), (0.60, -2.56, -2.90), (0.70, -2.64, -2.93), (0.85, -2.78, -3.03), (1.0, -2.92, -3.05))),
}


def fin(name, whole, faces):
    """A fin grown out of the back, as a cap of its own: (points, triangles, normals)."""
    tall, prof = FINS[name]
    f = S.Field((-0.55, -3.75, 0.45), (0.55, -1.45, 1.75), 0.017)
    ax = [f.lo[i] + f.vox * np.arange(f.n[i]) for i in range(3)]
    P = np.stack(np.meshgrid(*ax, indexing="ij"), axis=-1).reshape(-1, 3)
    f.d = whole.at(P).reshape(f.n).astype(np.float32)
    q_, fr, bk = zip(*prof)
    ridge = lambda y: np.interp(y, YS, SEC[1]) + 0.09 * np.exp(-((y + 2.35) / 0.75) ** 2)  # noqa: E731

    def blade(x, y, z):
        q = (z - ridge(np.clip(y, -3.3, -1.9)) + 0.02) / tall
        qq = np.clip(q, 0, 1)
        a, b = np.interp(qq, q_, fr), np.interp(qq, q_, bk)
        mid, half = (a + b) / 2, np.maximum((a - b) / 2, 0.02)
        e = oval(y - mid, x, half, 0.085 - 0.055 * qq)
        past = np.maximum(q - 1, 0) * tall
        return np.where(past > 0, np.sqrt(np.maximum(e, 0) ** 2 + past ** 2), e).astype(np.float32)
    f._blend((-0.2, -3.4, 0.7), (0.2, -1.8, 1.6), blade, 0.11, False)
    ob = f.mesh("fin", 1e9)
    P, F = S.points(ob).astype(float), None
    up = whole.at(P) > 0.010                                         # what stands clear of the bare back
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not up[v.index]], context="VERTS")
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.calc_loop_triangles()
    mod = ob.modifiers.new("thin", "DECIMATE")
    mod.ratio = min(faces / len(ob.data.loop_triangles), 1)
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(ob)
    me.calc_loop_triangles()
    P = np.array([v.co for v in me.vertices], dtype=float)
    F = np.array([t.vertices for t in me.loop_triangles])
    n = f.slope(P).astype(float)
    rim = whole.at(P) < 0.022                                        # its rim is tucked into the skin
    P[rim] -= whole.slope(P[rim]) * 0.05
    return P, F, n


# ---------------------------------------------------------------- the skin's colors

BACK, SIDE, PALE = (0.034, 0.037, 0.042), (0.047, 0.050, 0.055), (0.66, 0.67, 0.65)
PINK = (0.36, 0.20, 0.18)


def fractal(P, scale, seed, oct=3):
    return np.array([noise.fractal(Vector(v), 1.0, 2.0, oct) for v in np.asarray(P) * scale + seed * 7.3])


def bowl(P):
    """How far a point is from the hollow of the mouth."""
    yy = np.clip(P[:, 1], 3.4, 6.40)
    w, _, bot = sec(yy)
    lip = table(LIP, yy)
    wall = np.maximum(w - 0.13 - 0.05 * ramp(5.6, 3.6, yy), 0.03)
    return oval(P[:, 0], P[:, 2] - lip - 0.05, wall, np.minimum((lip - bot) * 0.62, 0.72) + 0.05)


def on(img, col, m):
    return mix(img, np.array(col, dtype=float), np.clip(m, 0, 1)[:, None])


def skin(P, n, f, g, whole):
    """COLOR_0 of the body: slate black, paler and blotched with white below; flippers dark above and white beneath."""
    x, y, z = P.T
    w, top, bot = sec(y)
    down = np.clip(-(z - (top + bot) / 2) / np.maximum((top - bot) / 2, 0.1), -1, 1)
    broad, small, fine = fractal(P, 0.55, 1), fractal(P, 2.4, 2), fractal(P, 7.0, 3, 2)
    img = mix(np.array(BACK), np.array(SIDE), ramp(-0.6, 0.4, down + 0.5 * broad)[:, None])
    img = img * (1 + 0.22 * small + 0.12 * fine)[:, None]
    white = ramp(0.42, 0.62, down + 0.55 * broad + 0.22 * small + 0.08 * fine - 0.20 + 0.10 * ramp(3.0, 5.0, y)) * ramp(-3.6, -1.0, y)
    img = on(img, PALE, 0.80 * white)
    c, low = (top + bot) / 2, (top - bot) / 2
    jaw = ramp(3.05, 3.75, y)
    c2 = mix(c, table(LIP, y) - 0.05, jaw)
    fold = pleats(x, y, z, w, c2, np.maximum(c2 - bot, 0.1))
    trunk = np.abs(whole.at(P)) < 0.2
    img = on(img, np.array(PINK) * 0.75, 0.55 * np.clip(fold, 0, 1) * white * trunk)
    img = img * (1 - 0.45 * np.clip(fold, 0, 1) * (1 - white) * trunk)[:, None]
    for s in (1, -1):                                                # flippers
        v, u, h = BLADE.local(P, s)
        near = (u > -0.05) & (x * s > 1.0)
        out = ramp(0.02, 0.16, u + 0.03 * small) * near
        under = ramp(-0.15, 0.20, -(n * (s, 1, 1)) @ BLADE.n)
        lead = np.interp(u, BLADE.U, BLADE.lead)
        img = on(img, PALE, out * under * (0.94 - 0.5 * ramp(0.22, 0.45, small + 0.4 * fine)))
        img = on(img, PALE, 0.55 * near * (1 - under) * ramp(0.25, 0.55, u) * ramp(0.12, 0.02, lead - v + 0.06 * small))                 # knobs worn white
        img = on(img, PALE, 0.60 * near * (1 - under) * ramp(0.28, 0.50, small + 0.5 * fine + 0.30 * ramp(0.75, 1.0, u)) * ramp(0.45, 0.8, u))
    up = np.where(g.at(P) < f.at(P), 1.0, 0.0)
    for p, r in KNOBS:                                               # the knobs a little paler, scuffed
        img = on(img, (0.16, 0.165, 0.17), 0.7 * ramp(r * 1.7, r * 0.7, np.linalg.norm(P - p, axis=1)))
    img = on(img, (0.004, 0.004, 0.005), ramp(0.055, 0.02, np.minimum.reduce([np.linalg.norm(P - np.array((q * a, b, d)), axis=1) for q in (-1, 1) for a, b, d in ((0.05, 3.9, 0.93), (0.075, 3.8, 0.92), (0.10, 3.7, 0.92), (0.135, 3.62, 0.90), (0.165, 3.55, 0.89))])))
    ao = whole.openness(P, n, (0.05, 0.12, 0.28, 0.55))
    img = img * (0.45 + 0.55 * ao)[:, None]
    inner = (np.abs(bowl(P)) < 0.05) * (y > 3.5) * (z < table(LIP, y) - 0.02) * (1 - up) * (oval(x, z - table(LIP, y), w, np.maximum(table(LIP, y) - bot, 0.05)) < -0.06) * (y < 6.33)
    img = on(img, PINK, inner * 0.9)
    img = on(img, np.array(PINK) * 1.15, up * (y > 3.5) * (n[:, 2] < -0.6) * (z < table(LIP, y) - 0.06) * (y < 6.2) * 0.9)
    e = np.minimum(*(np.linalg.norm(P - J["eye"] * (s, 1, 1), axis=1) for s in (1, -1)))
    img = on(img, (0.02, 0.02, 0.022), 0.8 * ramp(0.16, 0.07, e))
    return np.clip(img, 0.003, 1)


FLUKE_KINDS = ("white", "wings", "dusk", "speckled", "black")         # the undersides, from mostly white to nearly all black


def fluke_skin(P, n, whole, kind):
    """The flukes: dark above; beneath, each whale's own pattern of white, bordered in black, with rings and scratches."""
    x, y, z = P.T
    q = np.clip(np.abs(x) / FLUKES.HALF, 0, 1)
    le, tr = (np.interp(q, FLUKES.X_, e) for e in (FLUKES.lead, FLUKES.trail))
    v = np.clip((le - y) / np.maximum(le - tr, 0.05), 0, 1)          # 0 at the front edge, 1 at the hind one
    i = FLUKE_KINDS.index(kind)
    broad, small, fine = fractal(P, 1.1, 11 + i), fractal(P, 3.6, 17 + i), fractal(P, 10.0, 23 + i, 2)
    img = np.array(BACK) * (1 + 0.22 * small + 0.12 * fine)[:, None]
    under = ramp(0.10, 0.45, -n[:, 2]) * ramp(-6.10, -6.45, y)
    rag = 0.55 * broad + 0.30 * small + 0.12 * fine
    edge = lambda d: ramp(0.0, 0.10, v - d) * ramp(1.0, 0.90, v + d)  # noqa: E731
    if kind == "white":
        w = ramp(0.10, 0.17, q + 0.10 * rag) * edge(0.05 + 0.07 * small) * ramp(1.02, 0.94, q)
        w = w * (1 - 0.7 * ramp(0.30, 0.42, small + 0.5 * fine))
    elif kind == "wings":
        w = ramp(0.27, 0.36, q + 0.16 * rag) * ramp(0.93, 0.82, q + 0.10 * rag) * edge(0.16 + 0.12 * small)
    elif kind == "dusk":
        w = 0.42 * ramp(0.14, 0.40, q + 0.3 * rag) * edge(0.10) * ramp(-0.35, 0.25, rag) + 0.8 * ramp(0.72, 0.86, q + 0.15 * rag) * edge(0.08)
    elif kind == "speckled":
        w = ramp(0.02, 0.16, small + 0.35 * fine - 0.10 + 0.40 * q - 0.6 * np.abs(v - 0.55)) * ramp(0.10, 0.24, q) * edge(0.03)
        w = np.where(x > 0, w, w * ramp(0.45, 0.70, q + 0.2 * rag))                                             # one side darker
    else:
        w = 0.75 * ramp(0.46, 0.56, small + 0.6 * fine) * edge(0.05)
    img = on(img, PALE, 0.93 * w * under)
    rng = np.random.default_rng(70 + i)
    for _ in range(9):                                               # rings where barnacles sat, and scratches: dark on white, white on black
        c = np.array((rng.uniform(-0.85, 0.85) * FLUKES.HALF, 0, 0))
        c[1] = np.interp(abs(c[0]) / FLUKES.HALF, FLUKES.X_, FLUKES.lead * 0.5 + FLUKES.trail * 0.5) + rng.uniform(-0.25, 0.25)
        d = np.hypot(x - c[0], y - c[1])
        if rng.random() < 0.45:
            m = np.exp(-((d - rng.uniform(0.06, 0.09)) / 0.028) ** 2)
        else:
            a = rng.uniform(-0.5, 0.5) + (math.pi / 2)
            t = np.clip((x - c[0]) * math.cos(a) + (y - c[1]) * math.sin(a), -0.42, 0.42)
            m = np.exp(-(np.hypot(x - c[0] - t * math.cos(a), y - c[1] - t * math.sin(a)) / 0.030) ** 2)
        img = mix(img, np.where((w > 0.4)[:, None], 0.10, 0.45), (0.65 * m * under)[:, None])
    img = on(img, PALE, 0.5 * ramp(0.965, 1.0, q))                   # barnacles on the tips
    return np.clip(img * (0.75 + 0.25 * whole.openness(P, n, (0.05, 0.12)))[:, None], 0.003, 1)


# ---------------------------------------------------------------- barnacles, scars, baleen, eyes

def barnacles(f, g, whole, rng):
    """Low gray cones in clumps: on its chin and jaw, its snout and the front of its flippers."""
    spots = []
    for c, spread, m in (((0, 6.40, -0.35), 0.15, 13), ((0.35, 6.15, -0.42), 0.12, 5), ((-0.38, 6.10, -0.45), 0.12, 6), ((0.05, 6.10, 0.26), 0.08, 3), ((0.88, 4.9, -0.12), 0.12, 4), ((-0.95, 4.75, -0.25), 0.12, 4)):
        spots += [(np.array(c) + rng.normal(0, spread, 3) * (1, 0.8, 0.8), rng.uniform(0.028, 0.050)) for _ in range(m)]
    for s in (1, -1):
        for at, h in BLADE.bumps[2:]:
            for _ in range(rng.integers(1, 4)):
                u = at + rng.uniform(-0.012, 0.012)
                p = BLADE.root + BLADE.d * u * M.ARM + BLADE.a * np.interp(u, BLADE.U, BLADE.lead) + BLADE.n * rng.uniform(-0.03, 0.03)
                spots.append((p * (s, 1, 1), rng.uniform(0.020, 0.034)))
    P, F, N, Cc = [], [], [], []
    for p, r in spots:
        p = snap(whole, p)
        if abs(float(whole.at(p[None])[0])) > 0.03:
            continue
        d = whole.slope(p[None])[0]
        a = unit(np.cross(d, (0.3, 0.2, 0.9)))
        b = np.cross(d, a)
        k = len(P)
        for rr, hh, col, up in ((1.0, -0.2, 0.30, 0.3), (0.50, 0.62, 0.55, 0.7)):
            for i in range(5):
                q = a * math.cos(C.TAU * i / 5) + b * math.sin(C.TAU * i / 5)
                P.append(p + q * r * rr + d * r * hh)
                N.append(unit(q * (1 - up) + d * up))
                Cc.append(np.array((1.0, 0.97, 0.88)) * col)
        P.append(p + d * r * 0.30)
        N.append(d)
        Cc.append(np.array((0.05, 0.045, 0.04)))
        for i in range(5):
            j = (i + 1) % 5
            F += [(k + i, k + j, k + 5 + j), (k + i, k + 5 + j, k + 5 + i), (k + 5 + i, k + 5 + j, k + 10)]
    return np.array(P), np.array(F), np.array(N), np.array(Cc)


def scars(whole, rng):
    """Pale lines healed into its flanks and tail stock: a few long ones, and the three together that an orca's teeth leave."""
    P, F, N, Cc = [], [], [], []
    lines = [((1.2, 0.8, 0.6), (-0.1, -1, 0.10), 1.1), ((-1.2, -0.6, 0.4), (0, -1, -0.35), 0.8), ((0.6, 1.8, 1.0), (0.3, -1, 0), 0.7), ((-0.5, 2.4, 0.9), (-0.2, -1, 0), 0.6), ((1.0, -1.6, 0.3), (0, -0.8, -0.6), 0.6)]
    lines += [((0.6, -4.2 - 0.10 * i, 0.32 - 0.05 * i), (0, -0.7, -0.7), 0.5) for i in range(3)]
    for p, d, ln in lines:
        p, d = snap(whole, p), unit(np.array(d, dtype=float))
        m = max(int(ln / 0.11), 3)
        k = len(P)
        for i in range(m + 1):
            n = whole.slope(p[None])[0].astype(float)
            d = unit(d - n * (d @ n) + rng.normal(0, 0.05, 3))
            a = np.cross(n, d)
            wide = 0.016 * math.sin(math.pi * (i + 0.6) / (m + 1.2))
            for g in (-1, 1):
                P.append(p + a * g * wide + n * 0.010)
                N.append(n)
                Cc.append(np.array((0.24, 0.245, 0.245)))
            p = snap(whole, p + d * ln / m)
        for i in range(m):
            q = k + 2 * i
            F += [(q, q + 3, q + 1), (q, q + 2, q + 3)]
    return np.array(P), np.array(F), np.array(N), np.array(Cc)


def baleen():
    """Two dark curtains hanging from the roof of the mouth, and a tongue."""
    P, F, N, Cc = [], [], [], []
    ys = np.linspace(3.72, 6.12, 49)
    for s in (1, -1):
        k = len(P)
        for i, y in enumerate(ys):
            w, z = float(table(WIDE, y)) - 0.10, float(table(LIP, y)) - 0.12
            ln = np.interp(y, (3.72, 4.2, 5.0, 5.8, 6.12), (0.30, 0.60, 0.56, 0.30, 0.12))
            shade = 0.75 + 0.5 * (i % 2)
            for q, inw in ((0, 0), (0.55, 0.05), (1, 0.13)):
                P.append((s * max(w - inw, 0.03), y, z - ln * q))
                N.append((s * 0.95, 0.1 * (-1) ** i, -0.1))
                Cc.append(np.array(((0.060, 0.056, 0.048), (0.075, 0.068, 0.055), (0.20, 0.17, 0.12))[int(q * 2)]) * shade)
        for i in range(len(ys) - 1):
            for j in (0, 1):
                a = k + 3 * i + j
                F += [(a, a + 3, a + 4), (a, a + 4, a + 1)]
    return np.array(P), np.array(F), unit(np.array(N)), np.array(Cc)


def eye(s):
    m = np.array((s, 1, 1))
    look = unit(np.array((1.0, 0.18, -0.10))) * m
    tone = lambda deg, b: (0.45, 0.50, 0.55) if deg == 28 and 0.08 < (b / C.TAU if s > 0 else (0.5 - b / C.TAU) % 1) < 0.24 else (0.004, 0.004, 0.005) if deg <= 40 else (0.035, 0.020, 0.012) if deg <= 60 else (0.012, 0.012, 0.013)  # noqa: E731
    return ball_patch(EYE * m, 0.062, look, (0, 28, 42, 60, 85), 12, tone)


# ---------------------------------------------------------------- how the bones hold the skin

def weigh(P, names, f=None, g=None):
    ix = {n: i for i, n in enumerate(names)}
    W = np.zeros((len(P), len(names)))
    x, y, z = P.T
    line = M.CHAIN                                                   # from the head back; the pelvis is the piece between the chest's joint and the loin's
    past = [ramp(b - w, b + w, y) for n, b, w in line if n != "pelvis"]                                         # 1 ahead of each joint
    cuts = [n for n, _, _ in line if n != "pelvis"]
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
    w, top, bot = sec(y)
    lip = table(LIP, y)
    if f is not None:
        lower = np.where(f.at(P) <= g.at(P) + 1e-4, 1.0, 0.0)
        c = mix((top + bot) / 2, lip - 0.05, ramp(3.05, 3.75, y))
        low = ramp(0.02, 0.75, (c - z) / np.maximum(c - bot, 0.1))
        hold("jaw", lower * ramp(3.02, 3.95, y) * ramp(lip + 0.22, lip - 0.12, z))
        away = np.ones(len(P))
        for s in (1, -1):
            _, u, _ = BLADE.local(P, s)
            away *= 1 - ramp(0.0, 0.10, u) * (x * s > 1.1)
        for n, a, b, c_, d in (("pouch3", -1.6, 0.6, 1.5, 2.6), ("pouch2", 1.5, 2.6, 3.4, 4.3), ("pouch1", 3.4, 4.3, 5.4, 6.35)):
            hold(n, 0.96 * lower * low * away * ramp(a, b, y) * ramp(d, c_, y))
    for s, t in ((1, "R"), (-1, "L")):
        v, u, h = BLADE.local(P, s)
        u = u * M.ARM
        own = (x * s > 0.9)
        near = ramp(0.75, 0.15, np.maximum(np.abs(v) - 0.30, 0) + np.maximum(np.abs(h) - 0.10, 0))
        hold("arm" + t, own * near * ramp(-0.30, 0.55, u))
        hold("palm" + t, own * near * ramp(M.BENDS[0] - 0.45, M.BENDS[0] + 0.45, u))
        hold("hand" + t, own * near * ramp(M.BENDS[1] - 0.45, M.BENDS[1] + 0.45, u))
        back = y < -5.9
        hold("lobe" + t, back * ramp(M.TIPS[0] - 0.35, M.TIPS[0] + 0.35, x * s))
        hold("tip" + t, back * ramp(M.TIPS[1] - 0.35, M.TIPS[1] + 0.35, x * s))
    return W


# ---------------------------------------------------------------- putting it together

MATS = ("hide", "horn", "eyes")
CUT = -5.95                                                          # behind this, the mesh belongs to the flukes
NEAR, AFAR = (21000, 2100), None


def refine(ob, field, where, longest):
    """Split the long edges there, and lay the new points on the surface, so that colors have points enough."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    for _ in range(4):
        E = [e for e in bm.edges if e.calc_length() > longest and where((e.verts[0].co + e.verts[1].co) / 2)]
        if not E:
            break
        out = bmesh.ops.subdivide_edges(bm, edges=E, cuts=1)
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
        V = [v for v in out["geom_inner"] if isinstance(v, bmesh.types.BMVert)]
        if V:
            P = np.array([v.co for v in V], dtype=float)
            P -= field.slope(P) * np.clip(field.at(P), -0.02, 0.02)[:, None] * 0.9
            for v, p in zip(V, P):
                v.co = p
    bm.to_mesh(ob.data)
    bm.free()


def pieces(P, F, keep):
    """Only some of the triangles, and the points they need."""
    F = F[keep]
    used, G = np.unique(F, return_inverse=True)
    return used, G.reshape(F.shape)


KNOBS, EYE = [], None


def build(rig, names):
    global KNOBS, EYE
    rng = np.random.default_rng(7)
    one = lambda n, name: np.eye(len(names))[np.full(n, names.index(name))]  # noqa: E731
    obs = []
    for far in (False, True):
        f, g = body(not far)
        whole = joined(f, g)
        tag = "Far" if far else ""
        if not far:
            KNOBS = [(snap(f_, p), r) for f_, lot in zip((g, f), knobs()) for p, r in lot]
            EYE = J["eye"] + np.array((0.055, 0.01, -0.01))
        ob = whole.mesh("sculpt", 1e9)
        thin(ob, NEAR[far], np.array((0, 4.9, -0.1)), 0.45 if not far else 0.15, 2.6)
        if not far:
            refine(ob, whole, lambda p: p.y < -6.15 and abs(p.x) > 0.12, 0.105)
            refine(ob, whole, lambda p: abs(p.x) > 1.75 and p.y > -2, 0.17)
        else:
            refine(ob, whole, lambda p: p.y < -6.15 and abs(p.x) > 0.15, 0.40)
        ob.data.calc_loop_triangles()
        P, F = S.points(ob).astype(float), np.array([t.vertices for t in ob.data.loop_triangles])
        bpy.data.objects.remove(ob)
        n, W = whole.slope(P).astype(float), weigh(P, names, f, g)
        col = skin(P, n, f, g, whole)
        tail = P[F][:, :, 1].mean(1) < CUT
        i, G = pieces(P, F, ~tail)
        parts = [(P[i], G, n[i], col[i], W[i], 0)]
        if not far:
            a = barnacles(f, g, whole, rng)
            parts.append((*a, weigh(a[0], names, f, g), 1))
            a = scars(whole, rng)
            parts.append((*a, weigh(a[0], names, f, g), 0))
            a = baleen()
            parts.append((*a, one(len(a[0]), "head"), 1))
            for s in (1, -1):
                a = eye(s)
                parts.append((*a, one(len(a[0]), "head"), 2))
        obs.append(solid("body" + tag, parts, names, rig, MATS if not far else MATS[:1]))
        i, G = pieces(P, F, tail)
        for kind in FLUKE_KINDS:
            cc = fluke_skin(P[i], n[i], whole, kind)
            cc = mix(col[i], cc, ramp(CUT + 0.05, CUT - 0.30, P[i][:, 1])[:, None])                             # the same as the body where they meet
            obs.append(solid(f"fluke{tag}_{kind}", [(P[i], G, n[i], cc, W[i], 0)], names, rig, MATS[:1]))
        for kind in FINS:
            Q, G, m = fin(kind, whole, 420 if not far else 60)
            cc = np.array(BACK) * (1 + 0.22 * fractal(Q, 2.4, 2) + 0.12 * fractal(Q, 7.0, 3, 2))[:, None]
            cc = on(cc, (0.17, 0.175, 0.18), 0.5 * ramp(0.24, 0.36, Q[:, 2] - 1.06))                            # worn pale at the tip
            obs.append(solid(f"fin{tag}_{kind}", [(Q, G, m, cc, weigh(Q, names), 0)], names, rig, MATS[:1]))
    return obs


def show(obs, kind="wings", fin_="hook", far=False):
    want = {("bodyFar" if far else "body"), f"fluke{'Far' if far else ''}_{kind}", f"fin{'Far' if far else ''}_{fin_}"}
    for o in obs:
        o.hide_render = o.name not in want


# what the game needs to know, all in the axes of the finished file: x to its right, y up, z behind it
INKS = ["#0e1114", "#1a1f25", "#272e36", "#37414b", "#4c5864", "#677480", "#8795a0", "#a9b5bd", "#c9d1d4", "#e6e9e6", "#f8f8f2", "#5a4a46", "#8a716a", "#b3a596"]      # for the Painted look: slate and white, first guess
WHALES = [{"size": 1.0, "fluke": "wings", "fin": "hook"}, {"size": 1.08, "fluke": "white", "fin": "low"}, {"size": 0.94, "fluke": "black", "fin": "hook"},
          {"size": 1.03, "fluke": "dusk", "fin": "nick"}, {"size": 0.80, "fluke": "speckled", "fin": "hook"}, {"size": 0.88, "fluke": "white", "fin": "nick"}]
three = lambda v: [round(float(v[0]), 3), round(float(v[2]), 3), round(float(-v[1]), 3)]  # noqa: E731


def outline():
    """Points on its skin from which water runs when they come out, and that break the surface when they go in: (bone, place, how wide a piece it stands for)."""
    out = []
    for y in np.arange(-5.6, 5.7, 0.8):
        w, top, bot = sec(y)
        b = min((n for n in M.NAMES if n != "pelvis"), key=lambda n: abs((M.AT[n] + (M.FORE_ENDS.get(n) or M.REAR_ENDS.get(n))) / 2 - y))
        b = "pelvis" if -0.95 < y < 0.85 else b
        for s in (1, -1):
            out.append((b, (s * w * 0.75, y, (top + bot) / 2 + (top - bot) / 2 * 0.62), 0.8))
        if -5 < y < 4.6:
            out.append((b if y < 3.4 else "jaw", (0, y, bot), 1.0))
    for s, t in ((1, "R"), (-1, "L")):
        for q, b in ((0.03, "fluke"), (0.22, "fluke"), (0.42, "lobe" + t), (0.62, "lobe" + t), (0.80, "tip" + t), (0.98, "tip" + t)):
            out.append((b, (s * q * FLUKES.HALF, float(np.interp(q, FLUKES.X_, FLUKES.trail)) + 0.04, 0), 0.5))
        for u, b in ((0.25, "arm"), (0.45, "palm"), (0.62, "palm"), (0.80, "hand"), (0.98, "hand")):
            p = BLADE.root + BLADE.d * u * M.ARM + BLADE.a * float(np.interp(u, BLADE.U, BLADE.trail))
            out.append((b + t, p * (s, 1, 1), 0.7))
        for y in (4.0, 4.9, 5.7):
            out.append(("jaw", (s * sec(y)[0], y, float(table(LIP, y))), 0.8))
    return [{"bone": b, "at": three(p), "wide": w} for b, p, w in out]


BLOWHOLE = ("head", (0, 3.75, 0.95))
HITS = {"slap": (("handR", tuple(BLADE.root + BLADE.d * 3.3)), 0.45), "lobtail": (("fluke", (0, -7.2, 0)), 0.65), "breach": (("neck", (0, 2.4, 0)), 1.0), "lunge": (("head", (0, 5.4, -0.2)), 0.30)}


def happenings(poser):
    """When and where in each clip it blows, something strikes the water, and its flukes leave a footprint; how deep the sea must be; where the clips meet."""
    clips, dt = {}, 1 / 60
    for name, long, fn in poser.list():
        c = clips[name] = {"seconds": long, "speed": M.SPEEDS.get(name, 0)}
        if name in M.ONCE:
            c["once"] = True
        ts = np.arange(0, long + dt / 2, dt)
        got = {"blow": [], "hit": [], "notch": [], "low": 0}
        for t in ts:
            o, P, _ = poser.solve(fn(t))
            got["blow"].append(poser.point(o, P, *BLOWHOLE))
            got["notch"].append(poser.point(o, P, "fluke", (0, -7.3, 0)))
            tips = [poser.point(o, P, "head", (0, 6.4, -0.3)).z, got["notch"][-1].z, poser.point(o, P, "handR", tuple(BLADE.root + BLADE.d * M.ARM)).z, poser.point(o, P, "handL", tuple((BLADE.root + BLADE.d * M.ARM) * (-1, 1, 1))).z]
            got["low"] = min(got["low"], *tips)
            if name in HITS:
                got["hit"].append(poser.point(o, P, *HITS[name][0]))
        zb = np.array([p.z for p in got["blow"]])
        if name == "rest":
            c["blows"] = [M.BREATH]
        elif name == "lunge":
            c["blows"] = [13.6]
        elif name in ("breathe", "dive", "deep", "rise"):
            c["blows"] = [round(float(ts[np.nonzero(zb > 0.0)[0][0]]), 2)]
        if got["hit"]:
            z = np.array([p.z for p in got["hit"]])
            level = 0.45 if name == "breach" else 0.12
            c["splashes"] = [{"t": round(float(ts[i]), 2), "at": three((got["hit"][i].x, got["hit"][i].y, 0)), "size": HITS[name][1], "speed": round(float((z[i - 1] - z[i]) / dt), 1)}
                             for i in range(1, len(z)) if z[i] <= level < z[i - 1] and z[i - 1] - z[i] > (0.8 if name == "lunge" else 2.6) * dt]
        zn = np.array([p.z for p in got["notch"]])
        if name != "swim":
            c["prints"] = [{"t": round(float(ts[i]), 2), "at": three((0, got["notch"][i].y, 0)), "size": 1.0 if zn[i - 1] > 0 else round(float(np.clip(1.15 + zn[i] / 5, 0.4, 1)), 2)}
                           for i in range(1, len(zn) - 1) if name in ("breathe", "dive", "deep", "rise") and ((zn[i] >= zn[i - 1] and zn[i] > zn[i + 1] and -3.2 < zn[i] < 0) or (zn[i] <= -0.3 < zn[i - 1] and zn[max(i - 60, 0)] > 0))]
            c["needs"] = round(-got["low"] + 1.0, 1)
        a, b = fn(0.0), fn(long)
        tip = lambda p: round(float(p.pitch[M.IX["loin"]] - M.swim(0).pitch[M.IX["loin"]]), 1)  # noqa: E731
        if name in M.ONCE:
            rests = name in ("slap", "lobtail", "spyhop")
            c["from"], c["to"] = ("rest" if rests else "swim"), ("rest" if rests or name == "lunge" else "swim")
            c["start"] = {"on": 0, "up": round(float(a.P.z), 3) if c["from"] == "swim" else 0, "tip": tip(a) if c["from"] == "swim" else 0}
            c["end"] = {"on": round(float(b.P.y), 3), "up": round(float(b.P.z), 3) if c["to"] == "swim" else 0, "tip": tip(b) if c["to"] == "swim" else 0}
    return clips


def export(obs, rig, lengths, poser):
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs + [rig]:
        o.hide_set(False)
        o.hide_render = False
        o.select_set(True)
    bpy.context.view_layer.objects.active = rig
    path = os.path.join(C.MODEL_OUT, "humpback.glb")
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format="GLB", export_yup=True, export_texcoords=False,
                              export_normals=True, export_materials="EXPORT", export_image_format="NONE", export_vertex_color="ACTIVE", export_animations=True,
                              export_animation_mode="ACTIONS", export_force_sampling=True, export_def_bones=False, export_skins=True)
    clips = happenings(poser)
    b, p = BLOWHOLE
    with open(os.path.join(C.MODEL_OUT, "humpback.json"), "w") as f:
        json.dump({"long": M.LONG, "whales": WHALES, "flukes": list(FLUKE_KINDS), "fins": list(FINS), "water": 0.0, "depth": M.DEPTH, "afloat": M.AFLOAT, "stroke": M.BEAT,
                   "blowhole": {"bone": b, "at": three(p)}, "eye": three(J["eye"]), "points": outline(), "inks": INKS, "breach": {"out": round(poser.facts["out"], 2), "exit": M.EXIT}, "clips": clips}, f, indent=1)
    print("wrote humpback.glb,", os.path.getsize(path) // 1024, "KB")


def materials():
    """For the pictures here."""
    for name, rough in (("hide", 0.34), ("horn", 0.75), ("eyes", 0.05)):
        m = bpy.data.materials.get(name)
        n = C.Nodes(m)
        b = n.new("ShaderNodeBsdfPrincipled")
        n.link(n.new("ShaderNodeVertexColor", layer_name="Col").outputs[0], b.inputs["Base Color"])
        b.inputs["Roughness"].default_value = rough
        n.link(b.outputs[0], n.out.inputs["Surface"])


VIEWS = {"side": ((22, -0.6, 0.6), (0, -0.6, -0.3), 52), "three": ((11.5, 13.5, 4.5), (0, 0.2, -0.3), 50), "back": ((-10, -15, 6.5), (0, -1.2, -0.2), 50), "top": ((0.01, -0.6, 24), (0, -0.6, 0), 52),
         "under": ((5.0, 5.0, -22), (0, -0.6, 0), 52), "front": ((2.5, 19, 1.2), (0, 0, -0.2), 60), "face": ((6.2, 9.8, 2.4), (0, 4.4, -0.1), 60), "profile": ((9.5, 4.6, 0.3), (0, 4.6, -0.2), 60),
         "tail": ((2.6, -15.5, 4.2), (0, -6.6, 0), 62), "below": ((1.5, -13.2, -7.0), (0, -6.9, 0), 62), "chin": ((4.5, 9.5, -5.5), (0, 3.0, -0.6), 48), "fin": ((5.0, -4.2, 2.6), (0, -2.8, 0.9), 60)}


if __name__ == "__main__" and "clay" in sys.argv:
    C.reset()
    out = os.environ["HUMPBACK_PREVIEW"]
    args = sys.argv[sys.argv.index("--") + 1:]
    t = time.time()
    ob = joined(*body()).mesh("clay", 60000 if "thin" in args else 1e9)
    ob.data.shade_smooth()
    print("sculpted", round(time.time() - t, 1), "s")
    sc, cam = stage((1000, 560), 12)
    bpy.data.objects["floor"].hide_render = True
    for v in [a for a in args if a in VIEWS] or ["side", "three", "top", "under"]:
        shoot(sc, cam, f"{out}/clay_{v}.png", *VIEWS[v])
    sys.exit()


if __name__ == "__main__":
    C.reset()
    out = os.environ.get("HUMPBACK_PREVIEW", "")
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    t = time.time()
    heads, tails, parents = M.skeleton()
    rig = M.rig(parents, heads, tails)
    obs = build(rig, list(heads))
    materials()
    print("built", round(time.time() - t, 1), "s")
    kind, fin_ = next((k for k in FLUKE_KINDS if k in args), "wings"), next((k for k in FINS if k in args), "hook")
    if "look" in args:
        sc, cam = stage((1000, 560), 24)
        bpy.data.objects["floor"].hide_render = True
        lamp = bpy.data.objects.new("up", bpy.data.lights.new("up", "SUN"))
        lamp.data.energy, lamp.rotation_euler = 1.5, (math.radians(170), 0, 0)
        sc.collection.objects.link(lamp)
        for v in [a for a in args if a in VIEWS] or ["side", "three", "face", "under"]:
            show(obs, kind, fin_, "far" in args)
            shoot(sc, cam, f"{out}/look_{v}.png", *VIEWS[v])
        if "flukes" in args:
            for k in FLUKE_KINDS:
                show(obs, k, fin_, "far" in args)
                shoot(sc, cam, f"{out}/look_fluke_{k}.png", *VIEWS["below"])
        if "fins" in args:
            for k in FINS:
                show(obs, kind, k, "far" in args)
                shoot(sc, cam, f"{out}/look_fin_{k}.png", *VIEWS["fin"])
        sys.exit()
    poser = M.Poser()
    if {"pose", "film"} & set(args):
        sc, cam = stage((640, 400), 16)
        bpy.data.objects["floor"].hide_render = True
        me = bpy.data.meshes.new("sea")
        me.from_pydata([(-60, -60, 0), (60, -60, 0), (60, 90, 0), (-60, 90, 0)], [], [(0, 1, 2, 3)])
        m = bpy.data.materials.new("sea")
        n = C.Nodes(m)
        b = n.new("ShaderNodeBsdfPrincipled")
        b.inputs["Base Color"].default_value, b.inputs["Roughness"].default_value, b.inputs["Alpha"].default_value = (0.05, 0.13, 0.16, 1), 0.3, 0.55
        n.link(b.outputs[0], n.out.inputs["Surface"])
        me.materials.append(m)
        sc.collection.objects.link(bpy.data.objects.new("sea", me))
        show(obs, kind, fin_, "far" in args)
        num = [float(a) for a in args if a.replace(".", "", 1).isdigit()]
        for name, long, fn in poser.list():
            if name not in args and "all" not in args:
                continue
            when = num or [long * i / 11 for i in range(12)]
            sc.objects["sea"].hide_render = name == "swim"
            for i, q in enumerate(when):
                p = fn(q)
                M.put(rig, *poser.solve(p))
                bpy.context.view_layer.update()
                at = Vector((0, p.P.y, p.P.z if name == "swim" else 0.6))
                for v in [a for a in args if a in VIEWS] or ["three"]:
                    frm, to, lens = VIEWS[v]
                    shoot(sc, cam, f"{out}/film_{name}_{i:02d}_{v}.png", at + Vector(frm) * 1.15, at + Vector(to), lens * 0.92)
        sys.exit()
    export(obs, rig, M.animate(rig, poser), poser)
    print("done", round(time.time() - t, 1), "s")
