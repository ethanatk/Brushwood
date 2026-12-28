"""Mountain goats (Oreamnos americanus) in their late-March coat: a nanny, a billy and last spring's young one on one skeleton; sculpted, furred and rigged.

    blender -b --factory-startup -P blender/goat.py      (add  -- clay  for pictures of the bare sculpt,  -- look  for the finished animal, each followed by nanny, billy
                                                          or young and names of views, or  -- look climb:0.3:side …  for moments of its clips; in $GOAT_PREVIEW)

Writes assets/models/goat.glb and goat.json. Facing +Y here, which is -Z (three.js "forward") once exported.
Meshes, all on the same bones, for each of "nanny", "billy" and "young": the animal itself (wool, face, hooves, horns, eyes), "…Coat" (the long hair over it, to be left
out from afar) and "…Far" (all of it in few triangles). Show one of the three at a time, at goat.json's size for it. Everything is coloured by COLOR_0.
How they move: goat_moves.py.

What makes it this animal and not a white deer, a farm goat or a sheep: a high hump at the shoulders and the head carried low before it; a deep narrow body on short stout
legs; hair that hangs in skirts under the belly and in "pantaloons" to below the knees, with short-haired shanks under them; a long narrow face with a full beard along the
jaw; short black horns, dagger-like, curving straight back (never out or round); black nose, lips and hooves; big spreading two-toed hooves, and dewclaws that touch rock.
A billy is heavier, with a higher hump, a slight bulge to the nose, and horns thick at the base, nearly touching, curved evenly all the way, a dark gland behind each; his rump
is stained. A nanny's horns are thin, set well apart, straight, then bent back near the tip. A ten-month-old has a short face, and horns shorter than its ears.
"""
import json
import math
import os
import sys
import time

import bpy
import numpy as np
from mathutils import Vector, kdtree, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402
import sculpt as S  # noqa: E402
from bigfoot import mix, ramp, shoot, stage, unit  # noqa: E402
from deer import curve, faced, heat, painted, solid  # noqa: E402
import goat_moves as M  # noqa: E402

VOX = 0.0030
J = M.J
POLL = J["head"]                                            # where the skull sits on the neck
R = S.turn("X", -M.TIPPED)                                  # the head's own axes: +Y along the face to the nose, +Z out of the forehead
EYE, EYE_R = np.array((0.0478, 0.098, 0.0080)), 0.0172
MATS = (("hide", 0.95), ("coat", 0.95), ("horn", 0.42), ("eyes", 0.08))

# size: of the whole animal; the rest are of its parts, against a nanny's. face: how long the face is; hump, chest, wool: how big; beard: how long;
# horn: length, base radius, how far each stands from the middle, degrees it lies back at the base, and how much further by the tip, and how late the bend comes
KINDS = {
    "nanny": dict(size=1.0, head=1.0, face=1.0, wide=1.0, roman=0.0, neck=1.0, hump=1.0, chest=1.0, wool=1.0, beard=0.85, stain=0.0, horn=(0.215, 0.0145, 0.0290, 47, 52, 3.4)),
    "billy": dict(size=1.13, head=1.03, face=1.02, wide=1.08, roman=1.0, neck=1.16, hump=1.75, chest=1.10, wool=1.12, beard=1.15, stain=1.0, horn=(0.215, 0.0215, 0.0262, 38, 66, 1.15)),
    "young": dict(size=0.74, head=1.10, face=0.84, wide=1.0, roman=-0.4, neck=0.92, hump=0.45, chest=0.93, wool=0.92, beard=0.28, stain=0.0, horn=(0.082, 0.0105, 0.0265, 42, 14, 1.5)),
}


class Head:
    """One kind's head: from its own axes to the animal's, and back. Measures are a nanny's; the others' are stretched to them."""
    def __init__(self, g):
        self.k, self.face, self.wide = g["head"], g["face"], g["wide"]

    def long(self, y):
        return np.where(y > 0.05, 0.05 + (y - 0.05) * self.face, y)

    def out(self, h):
        h = np.asarray(h, dtype=float)
        q = np.stack([h[..., 0] * self.wide, self.long(h[..., 1]), h[..., 2]], axis=-1) * self.k
        return POLL + q @ R.T

    def back(self, p):
        q = (np.asarray(p, dtype=float) - POLL) @ R / self.k
        y = q[..., 1]
        return np.stack([q[..., 0] / self.wide, np.where(y > 0.05, 0.05 + (y - 0.05) / self.face, y), q[..., 2]], axis=-1)


def onhead(h):
    """1 on the head, 0 on the neck, for points in the head's own axes."""
    return ramp(-0.040, 0.030, h[:, 1] - 0.30 * (h[:, 2] + 0.03)) * ramp(-0.170, -0.120, h[:, 2]) * (np.abs(h[:, 1]) < 0.35) * (np.abs(h[:, 0]) < 0.2)


# ---------------------------------------------------------------- the sculpt: the animal as its wool makes it, before the long hair

def body(kind):
    g = KINDS[kind]
    f = S.Field((-0.27, -0.62, -0.004), (0.27, 0.90, 1.17), VOX)
    n, c, w, hump = g["neck"], g["chest"], g["wool"], g["hump"]
    # trunk: deep and narrow, highest over the shoulders, the back falling away to a round rump
    f.ball((0, 0.185, 0.610), (0.146 * c, 0.200, 0.225 * c), 0.02, S.turn("X", 6))
    f.ball((0, 0.02, 0.612), (0.164 * c, 0.220, 0.205), 0.08)
    f.ball((0, -0.15, 0.630), (0.156, 0.200, 0.180), 0.08)
    f.ball((0, -0.310, 0.640), (0.140 * (0.5 + c / 2), 0.166, 0.160), 0.08, S.turn("X", 10))
    f.ball((0, 0.150, 0.750 + 0.032 * hump), (0.084, 0.250, 0.115 + 0.014 * hump), 0.10, S.turn("X", 4))            # the hump: the spines of the withers, and what grows on them
    f.limb((0, 0.350, 0.795), (0, 0.170, 0.810 + 0.036 * hump), 0.060, 0.052, 0.12)
    f.limb((0, 0.020, 0.780), (0, -0.320, 0.748), 0.060, 0.062, 0.10)
    f.ball((0, 0.325, 0.540), (0.090 * c, 0.084, 0.150), 0.10)                                 # brisket
    f.ball((0, 0.070, 0.470), (0.112, 0.250, 0.088 * w), 0.08)                                 # the skirt under the belly
    f.ball((0, -0.170, 0.510), (0.104, 0.160, 0.080 * w), 0.08)
    # neck: thick with wool, reaching forward more than up
    path = [np.array(p) for p in ((0, 0.250, 0.690), (0, 0.360, 0.732), (0, 0.455, 0.800), (0, 0.530, 0.874))]
    for a, b, (w0, d0), (w1, d1) in zip(path, path[1:], ((0.112, 0.190), (0.096, 0.158), (0.079, 0.124)), ((0.096, 0.158), (0.079, 0.124), (0.060, 0.086))):
        for t in np.linspace(0, 1, 5):
            p, wd, d = a + (b - a) * t, w0 + (w1 - w0) * t, d0 + (d1 - d0) * t
            f.ball(p, (wd * n, 0.065, d * (1 + (n - 1) * 0.7)), 0.030, S.turn("X", math.degrees(math.atan2((b - a)[2], (b - a)[1]))))
    for s in (-1, 1):
        P = lambda *p: np.array((p[0] * s, p[1], p[2]))  # noqa: E731
        q = {k: np.array((v[0] * s, v[1], v[2])) for k, v in J.items()}
        # shoulder and foreleg, its trousers reaching below the knee
        f.ball(P(0.100, 0.265, 0.620), (0.058, 0.098, 0.165), 0.07, S.turn("X", -22))
        f.limb(q["shoulder"] + (-0.012 * s, -0.030, 0.010), q["elbow"] + (0, 0.008, -0.010), 0.068, 0.076 * w, 0.07)
        f.limb(q["elbow"] + (-0.004 * s, 0.010, -0.010), q["carpus"] + (0, -0.006, 0.030), 0.076 * w, 0.060 * w, 0.05)
        f.limb(q["carpus"] + (0, -0.006, 0.030), q["carpus"] + (0, -0.008, -0.036), 0.060 * w, 0.044 * w, 0.03)
        f.limb(q["carpus"], q["fetF"], 0.0215, 0.0185, 0.016)
        f.limb(q["carpus"] + (0, -0.012, -0.02), q["fetF"] + (0, -0.014, 0.016), 0.0120, 0.0125, 0.014)
        # haunch and hind leg, in the same
        f.ball(P(0.082, -0.310, 0.590), (0.080, 0.150, 0.170), 0.06, S.turn("X", 14))
        f.ball(P(0.076, -0.400, 0.550), (0.064, 0.080, 0.150 * w), 0.06, S.turn("X", 8))
        f.limb(q["hip"] + (-0.006 * s, 0, 0), q["stifle"] + (-0.024 * s, -0.040, 0.0), 0.094, 0.072, 0.07)
        f.limb(q["stifle"] + (-0.020 * s, -0.045, -0.010), q["hock"] + (0, 0.022, 0.040), 0.080 * w, 0.056 * w, 0.06)
        f.limb(P(0.090, -0.340, 0.430), q["heel"] + (0, 0.018, 0.010), 0.055 * w, 0.0300, 0.05)
        f.limb(q["hock"] + (0, 0.016, 0.030), q["hock"] + (0, 0.004, -0.030), 0.046 * w, 0.030 * w, 0.03)
        f.limb(q["heel"], q["hock"] + (0, 0.006, -0.014), 0.0185, 0.0235, 0.016)
        f.limb(q["hock"] + (0, 0.004, 0), q["fetH"], 0.0255, 0.0190, 0.016)
        f.limb(q["heel"] + (0, 0.004, -0.02), q["fetH"] + (0, -0.014, 0.016), 0.0130, 0.0125, 0.016)
        # feet: broad, two thick toes that spread, and long dewclaws set low
        for fet, cof, toe in (("fetF", "cofF", "toeF"), ("fetH", "cofH", "toeH")):
            a, b, t = q[fet], q[cof], q[toe]
            f.ball(a, (0.0225, 0.0240, 0.0260), 0.014)
            f.limb(a, b + (0, -0.004, 0.016), 0.0200, 0.0220, 0.012)
            for e in (-1, 1):
                f.limb(a + (0.0130 * e, -0.0190, -0.014), a + (0.0145 * e, -0.0290, -0.036), 0.0100, 0.0068, 0.006)
                o = np.array((0.0140 * e, 0, 0))
                f.limb(b + o + (0, -0.020, -0.014), b + o + (0, 0.004, 0.006), 0.0160, 0.0175, 0.008)
                f.limb(b + o + (0, 0.004, 0.003), t + o * 0.86 + (0, -0.014, 0.012), 0.0168, 0.0112, 0.007)
                f.limb(b + o + (0, -0.020, -0.022), t + o * 0.86 + (0, -0.013, 0.007), 0.0150, 0.0104, 0.007)
            f.limb(t + (0, 0.004, 0.016), t + (0, -0.044, 0.004), 0.0030, 0.0016, 0.003, cut=True)          # the cleft between them
    # tail: short, a tuft
    for t in np.linspace(0, 1, 6):
        f.ball(J["tail"] + (J["tailTip"] - J["tail"]) * t, (0.030 - 0.010 * t, 0.020, 0.026), 0.030, S.turn("X", -24))
    head(f, g)
    s_, (x, y, z) = f._part((-9, -9, -9), (9, 9, 9))
    f.d = np.maximum(f.d, -(z - 0.0005) * np.ones_like(f.d))                                    # flat underfoot
    return f


def head(f, g):
    K = Head(g)
    k = K.k
    B = lambda c, r, m=0.03, turn=None, cut=False: f.ball(K.out(c), np.array(r) * (k * K.wide, k * (K.face if c[1] > 0.05 else 1), k), m, R @ (turn if turn is not None else np.eye(3)), cut=cut)  # noqa: E731
    L = lambda a, b, ra, rb, m=0.02, cut=False: f.limb(K.out(a), K.out(b), ra * k, rb * k, m, cut=cut)  # noqa: E731
    B((0, 0.030, -0.006), (0.0520, 0.062, 0.050), 0.035)                                       # braincase, and the wool on it
    B((0, 0.088, 0.006), (0.0500, 0.055, 0.038), 0.03)                                         # brow
    L((0, -0.010, -0.090), (0, 0.020, -0.030), 0.050, 0.044, 0.035)                            # into the neck
    L((0, 0.095, -0.012), (0, 0.232, -0.026), 0.0410, 0.0250, 0.03)                            # the face: long, narrow, straight
    L((0, 0.090, 0.018), (0, 0.228, -0.007), 0.0215, 0.0150, 0.022)
    if g["roman"]:
        L((0, 0.140, 0.010 + 0.0045 * g["roman"]), (0, 0.200, 0.001 + 0.0045 * g["roman"]), 0.0190, 0.0170, 0.024)          # a billy's nose bulges a little; a young one's is dished
    B((0, 0.066, -0.060), (0.0400, 0.060, 0.046), 0.030)                                       # the deep back of the jaw, woolly
    L((0, 0.090, -0.064), (0, 0.215, -0.052), 0.0290, 0.0165, 0.028)                           # jaw
    B((0, 0.243, -0.031), (0.0290, 0.0260, 0.0245), 0.016)                                     # muzzle
    B((0, 0.262, -0.020), (0.0225, 0.0130, 0.0150), 0.010)                                     # nose
    B((0, 0.236, -0.0570), (0.0180, 0.0210, 0.0110), 0.010)                                    # chin
    for t in np.linspace(0, 1, 6):                                                             # what the beard hangs from: the chin and all along the jaw, back to the throat
        B((0, 0.214 - 0.165 * t, -0.074 - 0.024 * t - 0.018 * g["beard"]), (0.0165 + 0.021 * t, 0.030, 0.016 + (0.022 + 0.016 * t) * g["beard"]), 0.026, S.turn("X", M.TIPPED - 12))
    for s in (-1, 1):
        B((0.0330 * s, 0.092, -0.028), (0.0190, 0.050, 0.028), 0.028)                          # cheekbone
        B((0.0400 * s, 0.092, 0.0285), (0.0155, 0.028, 0.0090), 0.018)                         # the ridge over the eye
        e = EYE * (s, 1, 1)
        f.ball(K.out(e), EYE_R * k + 0.0026, 0.014)
        f.ball(K.out(e + (0.0150 * s, 0.003, 0.0004)), np.array((0.0145, 0.0165, 0.0122)) * k, 0.004, R @ S.turn("Z", -14 * s) @ S.turn("X", 9), cut=True)          # opened by an almond
        L((0.0125 * s, 0.2725, -0.0165), (0.0190 * s, 0.2560, -0.0130), 0.0042, 0.0022, 0.004, cut=True)        # nostril
        pts = [(0.0040 * s, 0.2670, -0.0405), (0.0170 * s, 0.2530, -0.0430), (0.0255 * s, 0.2280, -0.0445), (0.0295 * s, 0.2020, -0.0430)]
        for a, b in zip(pts, pts[1:]):
            L(a, b, 0.0014, 0.0014, 0.003, cut=True)                                           # mouth
        L((0.043 * s, 0.012, 0.006), (0.060 * s, 0.004, 0.018), 0.0200, 0.0125, 0.018)         # the root of the ear
        if g["roman"] > 0.5:
            B((0.024 * s, 0.006, 0.040), (0.0200, 0.0190, 0.0150), 0.012)                      # the gland behind the horn, swollen in a billy


def horn_line(g, s):
    """The middle line of a horn and its thickness: it leaves the skull lying back, then bends further back, in one plane, a little apart from its fellow."""
    K = Head(g)
    long, r0, apart, lies, bend, late = g["horn"]
    n = 26
    p, P, rr = np.array((apart * s / K.wide, 0.034, 0.034)), [], []
    for i in range(n + 1):
        u = i / n
        P.append(p.copy())
        rr.append(r0 * (1 - u ** 1.5) ** 0.8 + 0.0012)
        a, o = math.radians(lies + bend * ((u + 0.5 / n) ** late)), math.radians(9 * (1 - 0.6 * u))
        p = p + np.array((math.sin(o) * s, -math.sin(a) * math.cos(o), math.cos(a) * math.cos(o))) * long / n / K.k
    return np.array([K.out(q) for q in P]), rr


def horns(g):
    """Black and round, ringed in their lower half: (points, triangles, normals, colours)."""
    P, F, Nn, Cc, m = [], [], [], [], 14
    long = g["horn"][0]
    for s in (-1, 1):
        line, rr = horn_line(g, s)
        # finer steps along it, so the rings can be seen
        t0 = np.linspace(0, 1, len(line))
        t = np.linspace(0, 1, 60)
        at = np.stack([np.interp(t, t0, line[:, i]) for i in range(3)], axis=1)
        r = np.interp(t, t0, rr)
        d = unit(np.gradient(at, axis=0))
        side = unit(np.cross(d, np.tile((0, 0, 1.0), (60, 1)) @ R.T))
        up = np.cross(side, d)
        ring = ramp(0.62, 0.30, t) * ramp(0.0, 0.04, t) * np.maximum(0, np.sin(t * long * math.tau / 0.0125)) ** 3
        base = len(P)
        for i in range(60):
            for j in range(m):
                a = math.tau * j / m
                n = side[i] * math.cos(a) * 0.94 + up[i] * math.sin(a) * 1.10          # deeper than wide
                P.append(at[i] + n * r[i] * (1 + 0.075 * ring[i]))
                Nn.append(n)
                Cc.append(np.array((0.020, 0.018, 0.017)) * (1 + 0.9 * ring[i] + 0.8 * ramp(0.10, 0.0, t[i])) * (0.8 + 0.4 * ((i * 7 + j * 3) % 5) / 5))
        for i in range(59):
            for j in range(m):
                a, b, c, e = base + i * m + j, base + i * m + (j + 1) % m, base + (i + 1) * m + (j + 1) % m, base + (i + 1) * m + j
                F += [(a, b, c), (a, c, e)]
        f0 = F[-2 * m * 59]
        if np.dot(np.cross(P[f0[1]] - P[f0[0]], P[f0[2]] - P[f0[0]]), Nn[f0[0]]) < 0:
            F[-2 * m * 59:] = [(a, c, b) for a, b, c in F[-2 * m * 59:]]
    return np.array(P), np.array(F), unit(np.array(Nn)), np.array(Cc)


def thin(ob, K, faces, grow=1.9, near=0.18):
    """Fewer triangles, but plenty in the face: it's swollen for the thinning, which spares what is big, then let down again."""
    c = K.out((0, 0.14, -0.02))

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


# ---------------------------------------------------------------- colour (linear)

WHITE, CREAM, STRAW = (np.array(c) for c in ((0.700, 0.668, 0.590), (0.640, 0.588, 0.480), (0.500, 0.420, 0.290)))
GRAY, STAIN, DIRT = (np.array(c) for c in ((0.330, 0.300, 0.255), (0.215, 0.160, 0.105), (0.330, 0.270, 0.195)))
BLACK, HOOF, PINK = (np.array(c) for c in ((0.014, 0.013, 0.013), (0.034, 0.029, 0.025), (0.300, 0.220, 0.185)))


def clouds(p, *k, seed=0.0):
    return np.array([noise.fractal(Vector((v[0] * k[0] + seed, v[1] * k[1], v[2] * k[2])), 1.0, 2.0, 3) for v in p])


def tint(p, n, kind):
    """The coat's colour at p, where it faces n: cream, not white, yellower and dirtier below; only the face and shanks are clean."""
    g = KINDS[kind]
    x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]
    big, fine = clouds(p, 6, 5, 6), clouds(p, 16, 13, 16, seed=7.0)
    on = lambda c, col, m: mix(c, col, np.clip(m, 0, 1)[:, None])  # noqa: E731
    c = np.tile(WHITE if kind == "young" else mix(WHITE, CREAM, 0.35 + 0.35 * g["stain"]), (len(p), 1))
    c = on(c, CREAM, 0.75 * ramp(-0.1, 0.5, big) * ramp(0.40, 0.55, z))
    c = on(c, STRAW, (0.40 + 0.25 * g["stain"]) * ramp(0.62, 0.42, z) * ramp(0.24, 0.34, z) * ramp(-0.5, 0.4, fine))
    c = on(c, STRAW * 1.05, 0.30 * ramp(0.25, 0.05, x) * ramp(0.30, 0.42, y) * ramp(0.72, 0.55, z))              # the breast
    c = on(c, DIRT, 0.45 * ramp(0.10, 0.045, z) * ramp(-0.4, 0.5, fine))
    if g["stain"]:                                                                                                # from bedding and the rut's wallows
        m = ramp(-0.18, -0.34, y) * ramp(0.74, 0.60, z) * ramp(0.20, 0.36, z) * ramp(-0.35, 0.55, fine + 0.5 * big)
        c = on(c, STAIN, 0.62 * m)
        c = on(c, DIRT, 0.22 * ramp(0.52, 0.44, z) * ramp(0.34, 0.42, z) * ramp(0.25, 0.0, np.abs(y)) * ramp(-0.2, 0.5, fine))
    # head
    K = Head(g)
    h, hn = K.back(p), n @ R
    a, hy, hz = np.abs(h[:, 0]), h[:, 1], h[:, 2]
    face = np.tile(mix(WHITE, CREAM, 0.12), (len(p), 1))
    face = on(face, CREAM * 0.90, 0.6 * ramp(0.14, 0.21, hy) * ramp(-0.030, -0.004, hz))                          # the bridge of the nose a little dingy
    e = np.sqrt((hy - EYE[1]) ** 2 + ((hz - EYE[2]) * 1.2) ** 2)
    face = on(face, GRAY * 0.8, 0.55 * ramp(0.034, 0.024, e) * ramp(0.030, 0.042, a))
    face = on(face, BLACK * 1.3, ramp(0.0225, 0.0185, e) * ramp(0.036, 0.044, a))
    tear = np.abs(hz - EYE[2] + 0.010 + (hy - 0.115) * 0.25)
    face = on(face, GRAY * 0.7, 0.6 * ramp(0.010, 0.003, tear) * ramp(0.112, 0.120, hy) * ramp(0.150, 0.128, hy))
    face = on(face, GRAY * 0.85, 0.75 * ramp(0.236, 0.252, hy) * ramp(-0.050, -0.042, hz))                         # round the nostrils it shows gray skin
    nose = ramp(0.2475, 0.2555, hy + 0.12 * np.clip(hz + 0.020, -1, 0.004)) * ramp(-0.0400, -0.0355, hz)
    lips = ramp(0.0065, 0.0035, np.abs(hz + 0.0430 + 0.05 * (0.253 - hy) * (hy > 0.253))) * ramp(0.205, 0.225, hy)
    chin = ramp(0.232, 0.246, hy) * ramp(-0.040, -0.046, hz) * ramp(-0.064, -0.058, hz)
    face = on(face, BLACK, np.maximum(np.maximum(nose, lips), 0.75 * chin))
    if g["stain"]:
        gland = np.sqrt((a - 0.024) ** 2 + (hy - 0.004) ** 2 + (hz - 0.046) ** 2)
        face = on(face, BLACK * 1.6, 0.95 * ramp(0.0235, 0.0175, gland))
    return on(c, face, onhead(h)) * (1 + 0.10 * big[:, None])


def hoofed(p):
    """1 on horn (hooves and dewclaws), 0 on hair."""
    out = np.zeros(len(p))
    for fet, cof, toe in (("fetF", "cofF", "toeF"), ("fetH", "cofH", "toeH")):
        b, a = J[cof], J[fet]
        near = np.abs(p[:, 1] - b[1]) < 0.075
        line = b[2] + 0.006 - (p[:, 1] - b[1]) * 0.22
        out = np.maximum(out, near * ramp(line + 0.004, line - 0.004, p[:, 2]) * (p[:, 2] < 0.065))
        d = np.sqrt((np.abs(np.abs(p[:, 0]) - a[0]) - 0.0145) ** 2 + (p[:, 1] - a[1] + 0.030) ** 2 + ((p[:, 2] - a[2] + 0.034) * 0.8) ** 2)
        out = np.maximum(out, ramp(0.0175, 0.0135, d))
    return out


# ---------------------------------------------------------------- the coat

def comb(p, kind):
    """Which way the hair lies, how long it is, how far apart its locks are, how far it stands off, and how much its weight bends it down."""
    g = KINDS[kind]
    N = len(p)
    x, y, z, sgn = np.abs(p[:, 0]), p[:, 1], p[:, 2], np.sign(p[:, 0])
    col = lambda *v: np.array(v, dtype=float)  # noqa: E731
    d = np.tile((0.0, -0.75, -0.85), (N, 1)) + np.stack([sgn * 0.10, np.zeros(N), np.zeros(N)], axis=1)
    ln, gap, lift, sag = np.full(N, 0.090), np.full(N, 0.0148), np.full(N, 0.13), np.full(N, 0.55)
    w = g["wool"]
    low = ramp(0.66, 0.50, z)
    d = mix(d, col(0, -0.35, -1.0), low[:, None])
    ln = mix(ln, 0.120 * w, low)                                                                 # skirts
    crest = ramp(0.075, 0.030, x) * ramp(0.76, 0.82, z) * ramp(-0.42, -0.28, y) * ramp(0.46, 0.34, y)          # the mane along the spine, standing up
    high = crest * ramp(-0.16, 0.05, y)
    d = mix(d, np.stack([sgn * 0.30, np.full(N, -0.90), np.full(N, 0.25)], axis=1), crest[:, None])
    ln, lift, sag = mix(ln, 0.075 + 0.035 * high * (0.5 + 0.5 * g["hump"]), crest), mix(lift, 0.22 + 0.22 * high, crest), mix(sag, 0.45, crest)
    gap = mix(gap, 0.0125, crest)
    neck = ramp(0.30, 0.42, y) * ramp(0.52, 0.62, z)
    d = mix(d, col(0, -0.40, -1.0), neck[:, None])
    ln = mix(ln, 0.095 + 0.030 * ramp(0.74, 0.60, z), neck * (1 - high))
    rump = ramp(-0.36, -0.42, y) * ramp(0.42, 0.52, z)
    d = mix(d, col(0, -0.12, -1.0), rump[:, None])
    ln = mix(ln, 0.100, rump)
    # the trousers: hanging, longest behind; under them the shanks are short-haired
    front = y > 0.05
    edge = np.where(front, 0.245, 0.285)
    legs = ramp(0.46, 0.38, z)
    d = mix(d, col(0, -0.20, -1.0), legs[:, None])
    ln = mix(ln, np.where(front, 0.105, 0.095) * w * (0.75 + 0.25 * g["hump"]), legs)
    gap = mix(gap, 0.0135, legs)
    shank = ramp(edge + 0.012, edge - 0.022, z)
    ln, gap, lift = mix(ln, 0.020, shank), mix(gap, 0.0088, shank), mix(lift, 0.05, shank)
    # head: short and smooth, longer on the cheeks, the beard longest
    h = Head(g).back(p)
    hd = onhead(h)
    d = mix(d, np.tile(R @ col(0, -1.0, -0.10), (N, 1)), hd[:, None])
    ln, gap, lift, sag = mix(ln, 0.0170, hd), mix(gap, 0.0072, hd), mix(lift, 0.03, hd), mix(sag, 0.1, hd)
    cheek = hd * ramp(0.105, 0.045, h[:, 1]) * (0.35 + 0.65 * ramp(0.030, 0.0, h[:, 2]))
    d = mix(d, np.tile(col(0, -0.55, -0.85), (N, 1)), (cheek * 0.8)[:, None])
    ln, gap, lift, sag = mix(ln, 0.050, cheek), mix(gap, 0.0100, cheek), mix(lift, 0.16, cheek), mix(sag, 0.4, cheek)
    beard = hd * ramp(-0.062, -0.078, h[:, 2] - 0.18 * (h[:, 1] - 0.10) * (h[:, 1] < 0.10)) * ramp(0.236, 0.222, h[:, 1])
    d = mix(d, np.tile(col(0, -0.18, -1.0), (N, 1)), beard[:, None])
    ln, gap, lift, sag = mix(ln, 0.030 + 0.090 * g["beard"] * ramp(0.0, 0.10, h[:, 1]) + 0.030, beard), mix(gap, 0.0085, beard), mix(lift, 0.06, beard), mix(sag, 0.7, beard)
    td = J["tailTip"] - J["tail"]
    t = ((p - J["tail"]) @ td) / (td @ td)
    off = np.linalg.norm(p - J["tail"] - np.clip(t, 0, 1)[:, None] * td, axis=1)
    tail = ramp(0.042, 0.032, off) * (t > 0.0)
    d = mix(d, unit(td) + np.stack([sgn * 0.25, np.zeros(N), np.zeros(N)], axis=1), tail[:, None])
    ln, gap = mix(ln, 0.080, tail), mix(gap, 0.0100, tail)
    return d, ln, gap, lift, sag


def scatter(ob, f, kind, rng):
    V, T = S.points(ob), np.array([t.vertices for t in ob.data.loop_triangles])
    A, B, D = V[T[:, 0]], V[T[:, 1]], V[T[:, 2]]
    area = np.linalg.norm(np.cross(B - A, D - A), axis=1) / 2
    n = int(area.sum() * 110000)
    i = rng.choice(len(T), n, p=area / area.sum())
    a, b = np.sqrt(rng.random(n))[:, None], rng.random(n)[:, None]
    p = A[i] * (1 - a) + B[i] * (a * (1 - b)) + D[i] * (a * b)
    h = Head(KINDS[kind]).back(p)
    e = np.sqrt((h[:, 1] - EYE[1]) ** 2 + (h[:, 2] - EYE[2]) ** 2)
    bare = (p[:, 2] < 0.112) | ((onhead(h) > 0.5) & (((h[:, 1] > 0.185) & (h[:, 2] > -0.066)) | (h[:, 1] > 0.244) | (e < 0.031)))
    p = p[~bare]
    d, ln, gap, lift, sag = comb(p, kind)
    size, seen, keep = 0.0150, {}, []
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


def locks(f, spots, kind, rng):
    """A pointed lock at each spot, bending down as it hangs, lit nearly as the wool beneath it is: shaggy, but not a hedgehog."""
    p, n, d, ln, gap, lift, sag = spots
    N, long = len(p), ln > 0.035
    k = np.clip(ln / 0.08, 0, 1)[:, None]
    # neighbours lean together, so that the coat falls in tresses
    stray = np.array([noise.noise_vector(Vector(v) * 11.0) for v in p]) * (0.20 + 0.22 * k) + rng.normal(0, 0.10, (N, 3))
    t = unit(d) + stray
    into = (t * n).sum(1, keepdims=True)
    t = unit(t - n * np.where(into > 0, into * 0.35, into))                          # lying along it, or hanging free of it, but never into it
    across = unit(np.cross(t, n) + 1e-6)
    L, wide = ln * rng.uniform(0.70, 1.25, N), gap * mix(rng.uniform(0.40, 0.62, N), rng.uniform(0.55, 0.95, N), k[:, 0])
    wide = wide * (1 + 1.1 * np.clip((lift - 0.17) / 0.12, 0, 1))                    # the mane stands against the sky: broad locks, or it's drawn as a row of dots
    lift = lift * rng.uniform(0.6, 1.3, N)
    shut = np.mean([np.clip(f.at(p + n * h) / h, 0, 1) for h in (0.02, 0.05, 0.11)], axis=0)
    shut = mix(shut, 0.70 + 0.30 * shut, onhead(Head(KINDS[kind]).back(p)))
    base = tint(p, n, kind) * ((0.60 + 0.40 * shut) * (1 + (rng.uniform(0.90, 1.08, N) - 1) * mix(0.35, 1.0, k[:, 0])))[:, None]
    y, z = p[:, 1], p[:, 2]
    dark = (rng.random(N) < 0.11 * ramp(0.62, 0.80, z) * ramp(0.42, 0.30, y)) & (np.abs(p[:, 0]) < 0.11)          # a few brown hairs along the back
    base = np.where(dark[:, None], mix(base, GRAY, 0.45), base)
    tilt = rng.normal(0, 1, N)[:, None]
    P, Nn, Cc, W, F = [], [], [], [], []
    at = 0
    down = np.array((0, 0, -1.0))
    for which, steps in ((long, ((0.0, 0.45, 0.76), (0.38, 1.0, 0.92), (0.74, 0.72, 1.02), (1.0, 0.0, 1.10))), (~long, ((0.0, 0.5, 0.96), (0.5, 1.0, 1.0), (1.0, 0.0, 1.03)))):
        i = np.nonzero(which)[0]
        rows = []
        for u, w, tone in steps:
            c = p[i] + t[i] * (L[i] * u)[:, None] + n[i] * (L[i] * lift[i] * u * (1.35 - 0.7 * u) + (-0.008 if u == 0 else 0.002))[:, None]
            c = c + (down * (L[i] * sag[i] * 0.42 * u * u)[:, None])
            if u:
                c = c + n[i] * np.clip(0.0030 + 0.0040 * k[i, 0] - f.at(c), 0, 0.03)[:, None]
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


# ---------------------------------------------------------------- ears, eyes

def ear(s, g):
    """A narrow pointed leaf held out to the side, cupped forward, woolly at its edges."""
    K = Head(g)
    long, wide = 0.112 * K.k, 0.025 * K.k
    root = K.out((0.054 * s, 0.006, 0.014))
    up = unit(np.array((0.90 * s, -0.22, 0.34)))
    ahead = np.array((0.25 * s, 0.90, 0.10))
    ahead = unit(ahead - up * (ahead @ up))
    out = np.cross(up, ahead) * s
    nu, nv = 12, 11
    P, Nn, Cc, F = [], [], [], []
    grids = []
    for face in (0, 1):                                                             # 0 the back of it, 1 the inside
        q = np.zeros((nu, nv, 3))
        for i in range(nu):
            u = i / (nu - 1)
            w = wide * (math.sin(math.pi * min(u * 0.84 + 0.16, 1) ** 0.95) ** 0.75 * 0.98 + 0.02) if u < 1 else 0.0012
            curl = math.radians(168 - 100 * u ** 0.6)
            r = w / math.sin(min(curl, math.pi / 2)) if curl < math.pi / 2 else w
            for j in range(nv):
                a = curl * (2 * j / (nv - 1) - 1)
                thick = 0.0024 * (1 - abs(2 * j / (nv - 1) - 1) ** 3) * (1 - u ** 4) if face else 0
                q[i, j] = root + up * long * u + out * (r - thick) * math.sin(a) + ahead * (r * 0.55 - (r - thick) * math.cos(a) + 0.006 * u * u)
        nn = unit(np.cross(np.gradient(q, axis=0), np.gradient(q, axis=1)))
        want = unit(q - q.mean(axis=1, keepdims=True) + 1e-6) * (-1 if face else 1)
        if (nn * want).sum() < 0:
            nn = -nn
        base = len(P)
        for i in range(nu):
            for j in range(nv):
                e, u = abs(2 * j / (nv - 1) - 1), i / (nu - 1)
                c = mix(PINK * 0.75, WHITE * 0.92, float(ramp(0.10, 0.60, np.array(e)))) * (0.5 + 0.5 * float(ramp(0.0, 0.5, np.array(u)))) if face else WHITE * 0.95
                P.append(q[i, j])
                Nn.append(nn[i, j])
                Cc.append(c)
        flip = np.dot(np.cross(P[base + 1] - P[base], P[base + nv + 1] - P[base]), Nn[base]) < 0
        for i in range(nu - 1):
            for j in range(nv - 1):
                a, b, c, d = base + i * nv + j, base + i * nv + j + 1, base + (i + 1) * nv + j + 1, base + (i + 1) * nv + j
                F += [(a, c, b), (a, d, c)] if flip else [(a, b, c), (a, c, d)]
        grids.append((q, nn))
    rng = np.random.default_rng(5)
    for m in range(420):                                                            # hair over the back of it, past its rim, and across the opening
        inside = m % 4 == 0
        q, nn = grids[1 if inside else 0]
        i, j = rng.integers(0, nu - 1), rng.integers(0, nv - 1) if m % 3 else rng.choice((0, nv - 2))
        a, nrm, v = (q[i, j] + q[i + 1, j + 1]) / 2, nn[i, j], 2 * j / (nv - 1) - 1
        on_, sd = unit(q[i + 1, j] - q[i, j]), unit(q[i, j + 1] - q[i, j]) * (1 if v > 0 else -1)
        w = unit(np.cross(on_, nrm)) * rng.uniform(0.0014, 0.0026)
        tip = a + unit(on_ + sd * (0.7 if abs(v) > 0.7 else 0.1) + down_ * 0.25 + rng.normal(0, 0.15, 3)) * rng.uniform(0.014, 0.026) + nrm * (0.006 if inside else 0.003)
        b = len(P)
        P += [a - w + nrm * 0.0006, a + w + nrm * 0.0006, tip]
        Nn += [nrm] * 3
        Cc += [WHITE * 0.85, WHITE * 0.9, WHITE * 1.05]
        F += [faced(P, b, nrm)]
    return np.array(P), np.array(F), unit(np.array(Nn)), np.array(Cc)


down_ = np.array((0, 0, -1.0))


def eye(s, g):
    """Dark amber, with the long level pupil of its kind."""
    K = Head(g)
    c, r = K.out(EYE * (s, 1, 1)), EYE_R * K.k
    look = R @ unit(np.array((0.90 * s, 0.40, 0.06)))
    level = unit(np.cross((0, 0, 1), look))
    v = np.cross(look, level)
    rings, m = (0, 12, 24, 38, 50, 70, 95), 20
    P, Cc = [], []
    for deg in rings:
        for i in range(m if deg else 1):
            b, a = C.TAU * i / m, math.radians(deg)
            P.append(c + r * (look * math.cos(a) + (level * math.cos(b) + v * math.sin(b)) * math.sin(a)))
            pupil = deg <= 12 or (deg <= 24 and abs(math.cos(b)) > 0.75)
            lit = deg in (24, 38) and 0.10 < (b / C.TAU if s > 0 else (0.5 - b / C.TAU) % 1) < 0.22
            Cc.append((0.36, 0.42, 0.48) if lit else (0.004, 0.004, 0.006) if pupil else (0.075, 0.036, 0.013) if deg <= 38 else (0.014, 0.010, 0.008))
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

def weigh(f, rig, names, P, g):
    """Spread from the bones by Blender, then the neck evened out, and the head, jaw, beard and hooves held as they should be."""
    soft = [n for n in names if not n.startswith(("root", "head", "jaw", "beard", "ear", "hoof"))]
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
            W[i] += H_[k] / (dist + 0.003) ** 2
    W /= W.sum(1, keepdims=True)
    ix = {n: i for i, n in enumerate(names)}
    for t, s in (("R", 1), ("L", -1)):                      # a leg moves only the points of its own side
        far = ramp(0.004, -0.004, P[:, 0] * s)
        for n in names:
            if n.endswith(t) and not n.startswith("ear"):
                W[:, ix[n]] *= 1 - far
    W /= np.maximum(W.sum(1, keepdims=True), 1e-6)

    # the neck bends evenly along its whole length: what the chest and neck hold between them is shared out by how far up it a point is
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
    past = [ramp(m - w, m + w, up) for m, w in zip(marks, (0.120, 0.080, 0.070))]
    for n, v in zip(neck, (1 - past[0], past[0] - past[0] * past[1], past[0] * past[1] * (1 - past[2]), past[0] * past[1] * past[2])):
        W[:, ix[n]] = held * v

    def hold(name, m):
        nonlocal W
        W *= (1 - m)[:, None]
        W[:, ix[name]] += m
    h = Head(g).back(P)
    hd = onhead(h)
    hold("head", hd)
    hold("jaw", hd * ramp(-0.0405, -0.0455, h[:, 2]) * ramp(0.055, 0.125, h[:, 1]))
    hold("beard", hd * ramp(-0.072, -0.115, h[:, 2]) * ramp(0.02, 0.08, h[:, 1]) * 0.85)
    for t, s in (("R", 1), ("L", -1)):
        own = P[:, 0] * s > 0
        for w, cof in (("F", "cofF"), ("H", "cofH")):
            near = own * (np.abs(P[:, 1] - J[cof][1]) < 0.085)
            hold("hoof" + w + t, near * ramp(0.054, 0.036, P[:, 2]))
    return W


def build(kind, rig, names):
    g, rng = KINDS[kind], np.random.default_rng(57)
    K = Head(g)
    one = lambda n, name: np.eye(len(names))[np.full(n, names.index(name))]  # noqa: E731
    f = body(kind)
    ob = f.mesh(kind, 1e9)
    thin(ob, K, 21000, 2.4)
    ob.data.calc_loop_triangles()
    P, F = S.points(ob).astype(float), np.array([t.vertices for t in ob.data.loop_triangles])
    n = f.slope(P).astype(float)
    W = weigh(f, rig, names, P, g)
    h = K.back(P)
    hd = onhead(h)[:, None]
    ao = f.openness(P, n, (0.008, 0.02, 0.05, 0.11))[:, None]
    ao = mix(ao, 0.70 + 0.30 * ao, hd)
    horn = hoofed(P)
    col = mix(tint(P, n, kind) * (0.50 + 0.50 * ao) * mix(0.86, 0.98, hd), HOOF * (0.6 + 0.6 * ao), horn[:, None])
    wet = (h[:, 1] > 0.2520) & (h[:, 2] > -0.040) & (hd[:, 0] > 0.9)
    mat = np.where((horn[F].mean(1) > 0.5) | wet[F].all(axis=1), 1, 0)
    parts = [(P, F, n, col, W, mat)]
    a = horns(g)
    parts.append((*a, one(len(a[0]), "head"), 1))
    for s, t in ((1, "R"), (-1, "L")):
        a = ear(s, g)
        parts.append((*a, one(len(a[0]), "ear" + t), 0))
        a = eye(s, g)
        parts.append((*a, one(len(a[0]), "head"), 2))
    skin = solid(kind, parts, names, rig, ("hide", "horn", "eyes"))
    spots = scatter(ob, f, kind, rng)
    tree = kdtree.KDTree(len(P))
    for i, v in enumerate(P):
        tree.insert(v, i)
    tree.balance()
    RW = np.zeros((len(spots[0]), len(names)))
    for i, v in enumerate(spots[0]):
        for _, j, dist in tree.find_n(v, 3):
            RW[i] += W[j] / (dist + 0.003)
    LP, LF, LN, LC, who = locks(f, spots, kind, rng)
    HW = RW[who] / RW[who].sum(1, keepdims=True)
    # the beard's hair swings with its bone, the more the further down it is
    hh = K.back(LP)
    m = onhead(K.back(spots[0]))[who] * ramp(-0.075, -0.150, hh[:, 2]) * ramp(0.0, 0.06, hh[:, 1]) * 0.9
    HW = HW * (1 - m)[:, None]
    HW[:, names.index("beard")] += m
    coat = solid(kind + "Coat", [(LP, LF, LN, LC, HW, 0)], names, rig, ("coat",))
    bpy.data.objects.remove(ob)
    skin.name = kind
    return [skin, coat, lighter(f, kind, names, rig, W, P, (spots, LP, LN, LC, HW, who), rng)]


def lighter(f, kind, names, rig, W, P0, hair, rng):
    """The same animal in few triangles, for afar: skirts, trousers, beard and crest as solid shapes, with some broad locks to break their edges. Horns are kept, thinner of mesh."""
    g = KINDS[kind]
    K = Head(g)
    keep = f.d.copy()
    w, hump = g["wool"], g["hump"]
    f.ball((0, 0.060, 0.445), (0.098, 0.230, 0.092 * w), 0.05)
    f.ball((0, -0.170, 0.475), (0.098, 0.150, 0.080 * w), 0.05)
    f.ball((0, 0.335, 0.500), (0.080 * g["chest"], 0.075, 0.130), 0.05)
    f.ball((0, 0.110, 0.800 + 0.036 * hump), (0.040, 0.230, 0.052 + 0.016 * hump), 0.05, S.turn("X", 5))
    a, b = K.out((0, 0.180, -0.080)), K.out((0, 0.075, -0.105))
    f.limb(a, a + (0, -0.012, -0.120 * g["beard"]), 0.026, 0.010, 0.02)
    f.limb(b, b + (0, 0.004, -0.120 * g["beard"]), 0.036, 0.014, 0.03)
    f.limb((a + b) / 2, (a + b) / 2 + (0, 0, -0.125 * g["beard"]), 0.034, 0.014, 0.03)
    f.limb(J["tail"], J["tailTip"] + (0, -0.010, -0.040), 0.034, 0.016, 0.03)
    for s in (-1, 1):
        q = {k: np.array((v[0] * s, v[1], v[2])) for k, v in J.items()}
        f.limb(q["elbow"] + (0, 0.004, -0.010), q["carpus"] + (0, -0.010, 0.010), 0.086 * w, 0.074 * w, 0.03)
        f.limb(q["carpus"] + (0, -0.010, 0.010), q["carpus"] + (0, -0.014, -0.050), 0.074 * w, 0.046 * w, 0.02)
        f.limb(q["stifle"] + (-0.010 * s, -0.060, -0.010), q["hock"] + (0, 0.010, 0.040), 0.088 * w, 0.074 * w, 0.04)
        f.limb(q["hock"] + (0, 0.010, 0.040), q["hock"] + (0, 0.002, -0.030), 0.070 * w, 0.040 * w, 0.02)
    ob = f.mesh("far", 1e9)
    thin(ob, K, 1800, 0.5)
    P = S.points(ob).astype(float)
    ob.data.calc_loop_triangles()
    F = np.array([t.vertices for t in ob.data.loop_triangles])
    n = f.slope(P).astype(float)
    f.d = keep
    ao = f.openness(P, n, (0.02, 0.05, 0.11))[:, None]
    horn = hoofed(P)[:, None]
    col = mix(tint(P, n, kind) * (0.55 + 0.45 * ao) * 0.97, HOOF, horn)
    hd = onhead(K.back(P))
    P2 = P + n * (0.016 * ramp(0.26, 0.40, P[:, 2]) * (1 - hd) + 0.014 * hd * ramp(-0.075, -0.10, K.back(P)[:, 2]))[:, None]
    tree = kdtree.KDTree(len(P0))
    for i, v in enumerate(P0):
        tree.insert(v, i)
    tree.balance()
    FW = np.array([W[tree.find(v)[1]] for v in P])
    bits = [(P2, F, n, col, FW, 0)]
    (p, pn, _, ln, *_), LP, LN, LC, HW, who = hair                                   # and some of the coat's own long locks, much broader, all over: seen from both sides where they hang free
    first = np.unique(who, return_index=True)
    at = dict(zip(first[0].tolist(), first[1].tolist()))
    long = np.nonzero(ln > 0.052)[0]
    q, chin = p[long], onhead(K.back(p[long]))
    free = np.clip(ramp(0.50, 0.40, q[:, 2]) + ramp(0.05, 0.02, np.abs(q[:, 0])) * (q[:, 2] > 0.78) + (q[:, 1] < -0.42) + chin, 0, 1)
    part = np.where(chin > 0.5, 3.0, 1 + 0.8 * free)
    for j in rng.choice(len(long), 640, replace=False, p=part / part.sum()):
        a, wide, more = at[long[j]], 3.0 if chin[j] > 0.5 else 4.6, 0.10 if chin[j] > 0.5 else 0.35
        L, m = LP[a:a + 7], (LP[a + 2] + LP[a + 3]) / 2
        E = np.array([(L[0] + L[1]) / 2, m + (L[2] - m) * wide, m + (L[3] - m) * wide, L[6] + (L[6] - m) * more]) + pn[long[j]] * 0.012 * (chin[j] < 0.5)
        N4, C4, W4 = (np.array([X_[a], X_[a + 2], X_[a + 3], X_[a + 6]]) for X_ in (LN, LC, HW))
        C4 = C4 * np.array((0.86, 1.0, 1.0, 1.06))[:, None]
        EF = np.array([(0, 1, 2), (1, 3, 2)])
        if np.dot(np.cross(E[1] - E[0], E[2] - E[0]), pn[long[j]]) < 0:
            EF = EF[:, ::-1]
        bits.append((E, EF, N4, C4, W4, 0))
        if free[j] > 0.4:
            bits.append((E, EF[:, ::-1], N4, C4, W4, 0))
    for s in (-1, 1):                                                               # horns: five sides, eight steps
        line, rr = horn_line(g, s)
        HP, HF = [], []
        for i in range(0, 27, 3):
            d = unit(line[min(i + 1, 26)] - line[max(i - 1, 0)])
            u = unit(np.cross(d, (1, 0, 0)))
            v = np.cross(d, u)
            HP += [(line[i] + (u * math.cos(a) + v * math.sin(a)) * rr[i] * 1.12, u * math.cos(a) + v * math.sin(a)) for a in np.arange(5) * math.tau / 5]
        for i in range(8):
            for j in range(5):
                a, b, c, e = i * 5 + j, i * 5 + (j + 1) % 5, i * 5 + 5 + (j + 1) % 5, i * 5 + 5 + j
                HF += [(a, b, c), (a, c, e)]
        A, B = np.array([q[0] for q in HP]), np.array([q[1] for q in HP])
        HF = np.array(HF)
        if np.dot(np.cross(A[HF[0][1]] - A[HF[0][0]], A[HF[0][2]] - A[HF[0][0]]), B[0]) < 0:
            HF = HF[:, ::-1]
        one = np.eye(len(names))
        bits.append((A, HF, B, np.tile((0.024, 0.021, 0.020), (len(A), 1)), one[np.full(len(A), names.index("head"))], 0))
        root, up = K.out((0.054 * s, 0.006, 0.014)), unit(np.array((0.90 * s, -0.22, 0.34)))            # ears: a leaf of two triangles, seen from both sides
        ahead = np.array((0.0, 1.0, 0.0))
        across = unit(np.cross(up, ahead)) * 0.027 * K.k
        E = np.array([root - across * 0.5, root + across * 0.5, root + up * 0.05 * K.k - across, root + up * 0.05 * K.k + across, root + up * 0.125 * K.k])
        EF = np.array([(0, 1, 3), (0, 3, 2), (2, 3, 4)])
        for side in (1, -1):
            G = EF if np.dot(np.cross(E[1] - E[0], E[3] - E[0]), ahead * side) > 0 else EF[:, ::-1]
            bits.append((E, G, np.tile(ahead * side, (5, 1)), np.tile(WHITE * 0.85, (5, 1)), one[np.full(5, names.index("ear" + ("R" if s > 0 else "L")))], 0))
        e = K.out(EYE * (s, 1, 1))                                                  # eyes: a dark diamond
        look = R @ unit(np.array((0.90 * s, 0.40, 0.06)))
        u, v = unit(np.cross((0, 0, 1), look)), np.array((0, 0, 1.0))
        c = e + look * EYE_R * 1.05
        E = np.array([c - u * 0.017, c + v * 0.013, c + u * 0.017, c - v * 0.013])
        EF = np.array([(0, 1, 2), (0, 2, 3)])
        if np.dot(np.cross(E[1] - E[0], E[2] - E[0]), look) < 0:
            EF = EF[:, ::-1]
        bits.append((E, EF, np.tile(look, (4, 1)), np.tile(BLACK, (4, 1)), one[np.full(4, names.index("head"))], 0))
    bpy.data.objects.remove(ob)
    return solid(kind + "Far", bits, names, rig, ("hide",))


# ---------------------------------------------------------------- out

def export(obs, rig, lengths, extra):
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs + [rig]:
        o.hide_set(False)
        o.select_set(True)
    bpy.context.view_layer.objects.active = rig
    path = os.path.join(C.MODEL_OUT, "goat.glb")
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format="GLB", export_yup=True, export_texcoords=False,
                              export_normals=True, export_materials="EXPORT", export_vertex_color="ACTIVE", export_animations=True,
                              export_animation_mode="ACTIONS", export_force_sampling=True, export_def_bones=False, export_skins=True)
    with open(os.path.join(C.MODEL_OUT, "goat.json"), "w") as f:
        json.dump({"sizes": {k: g["size"] for k, g in KINDS.items()}, **extra, "clips": {n: {"seconds": round(t, 4), **M.INFO.get(n, {"speed": 0})} for n, t in lengths.items()}}, f, indent=1)
    print("wrote goat.glb,", os.path.getsize(path) // 1024, "KB")


VIEWS = {"left": ((-5.4, -0.8, 0.95), (0, 0.08, 0.62), 85), "side": ((5.4, 0.08, 0.72), (0, 0.08, 0.56), 85), "three": ((3.0, 4.0, 1.15), (0, 0.08, 0.54), 85), "back": ((-2.6, -4.4, 1.25), (0, 0.0, 0.54), 85),
         "front": ((0.0, 5.4, 0.95), (0, 0.10, 0.56), 85), "face": ((0.85, 1.55, 1.02), (0, 0.62, 0.88), 85), "profile": ((1.7, 0.66, 0.95), (0, 0.62, 0.90), 85),
         "nose": ((0.0, 2.0, 0.95), (0, 0.62, 0.90), 85), "feet": ((0.9, 1.1, 0.30), (0.0, 0.0, 0.12), 60)}


def horn_mesh(g):
    P, F, N, Cc = horns(g)
    me = bpy.data.meshes.new("horns")
    me.from_pydata(P.tolist(), [], F.tolist())
    me.shade_smooth()
    ob = bpy.data.objects.new("horns", me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


if __name__ == "__main__":
    C.reset()
    out = os.environ.get("GOAT_PREVIEW", "")
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    kinds = [a for a in args if a in KINDS]
    want = [a for a in args if a in VIEWS] or ["side", "three", "face", "profile"]
    t = time.time()
    if "clay" in args:
        sc, cam = stage((760, 760), 12)
        for kind in kinds or ["nanny"]:
            ob = body(kind).mesh("clay", 1e9)
            ob.data.shade_smooth()
            h = horn_mesh(KINDS[kind])
            for v in want:
                shoot(sc, cam, f"{out}/clay_{kind}_{v}.png", *VIEWS[v])
            bpy.data.objects.remove(ob)
            bpy.data.objects.remove(h)
        print("sculpted", round(time.time() - t, 1), "s")
        sys.exit()
    heads, tails, parents = M.skeleton()
    rig = M.rig(parents, heads, tails)
    names = list(heads)
    if "look" in args:
        moments = [a.split(":") for a in args if ":" in a]
        sc, cam = stage((900, 900), 24)
        for kind in kinds or ["nanny"]:
            obs = build(kind, rig, names)
            obs[2 if "far" not in args else 0].hide_render = True
            if "far" in args:
                obs[1].hide_render = True
            for m, r in MATS:
                painted(m, r)
            for v in want if not moments else []:
                shoot(sc, cam, f"{out}/{kind}_{v}.png", *VIEWS[v])
            if moments:
                poser = M.Poser()
                clips = {n: fn for n, _, fn in poser.clips()}
                for name, u, v in moments:
                    M.pose(rig, *clips[name](float(u)))
                    bpy.data.objects["floor"].rotation_euler[:2] = [math.radians(M.INFO.get(name, {}).get(k, 0)) for k in ("grade", "side")]
                    shoot(sc, cam, f"{out}/{kind}_{name}_{u}_{v}.png", *VIEWS[v])
            for o in obs:
                bpy.data.objects.remove(o)
        print("done", round(time.time() - t, 1), "s")
        sys.exit()
    obs = [o for kind in KINDS for o in build(kind, rig, names)]
    print("built", round(time.time() - t, 1), "s")
    poser = M.Poser()
    lengths = M.animate(rig, poser)
    export(obs, rig, lengths, poser.extra)
    print("done", round(time.time() - t, 1), "s")
