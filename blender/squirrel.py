"""An American red squirrel in its late-March coat, sculpted five times life size, furred, rigged and then shrunk.

    blender -b --factory-startup -P blender/squirrel.py     (add  -- clay  for pictures of the bare sculpt, -- look  for the finished animal, both followed by the
                                                             names of views, or  -- look stand:0.3:three …  for moments of its clips, in $SQUIRREL_PREVIEW)

Writes assets/models/squirrel.glb and squirrel.json. Facing +Y here, which is -Z (three.js "forward") once exported; +Z is away from whatever it stands on.
Meshes, all on the same bones: "squirrel" (hide, claws, eyes, whiskers), "squirrelCoat" (its hair and the brush of its tail), "squirrelFar" (all of it in few
triangles) and "cone" (the spruce cone it eats: show it only in the clip "eat"). Everything is coloured by COLOR_0. How it moves: squirrel_moves.py.

What makes it this squirrel, in winter hair: small, with a short round face; a broad rusty band from its crown down its back and tail, olive-grey flanks, a pale belly; a
bold white ring round the eye; tufts on its ears, which it sheds by summer; a flat tail, rust within, then black, then a pale edge.
"""
import json
import math
import os
import sys
import time

import bpy
import numpy as np
from mathutils import Matrix, Vector, kdtree, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402
import sculpt as S  # noqa: E402
import squirrel_moves as M  # noqa: E402
from bigfoot import mix, ramp, shoot, stage, unit  # noqa: E402
from deer import faced, heat, painted, solid  # noqa: E402

VOX = 0.0030
J = M.J
POLL = J["head"]
R = S.turn("X", -17)                                        # the head's own axes: +Y along the face to the nose, +Z out of the forehead
BIG = 1.10                                                  # the head, against the measures given for it below
EYE, EYE_R = np.array((0.0492, 0.112, 0.0165)), 0.0262
ROOT, TIP = J["tail"], J["tailTip"]
MATS = (("hide", 0.9), ("coat", 0.9), ("horn", 0.4), ("eyes", 0.05), ("whiskers", 0.5), ("cone", 0.9))


def H(x, y, z):
    return POLL + R @ np.array((x, y, z), dtype=float) * BIG


def skull(p):
    return (np.asarray(p) - POLL) @ R / BIG


def onhead(p):
    h = skull(p)
    return ramp(-0.030, 0.030, h[:, 1] - 0.35 * (h[:, 2] + 0.02)) * ramp(-0.135, -0.085, h[:, 2] - 0.2 * np.maximum(h[:, 1] - 0.06, 0))


def ontail(p):
    """How far along the tail (0..1), and 1 on it, 0 on the body."""
    d = TIP - ROOT
    t = ((p - ROOT) @ d) / (d @ d)
    off = np.linalg.norm(p - ROOT - np.clip(t, 0, 1)[:, None] * d, axis=1)
    return t, ramp(-0.01, 0.05, t) * ramp(0.20, 0.13, off)


# ---------------------------------------------------------------- the sculpt

def digits(w, s):
    """The toes of a foot: (knuckle, bend, tip) each. Four before, of which the middle two are longest; five behind."""
    ball, wrist = (J["ballF"], J["wrist"]) if w == "F" else (J["ballH"], J["ankle"])
    m = np.array((s, 1, 1))
    fan = ((-24, 0.044), (-7, 0.058), (9, 0.057), (26, 0.045)) if w == "F" else ((-30, 0.044), (-13, 0.072), (-1, 0.080), (11, 0.076), (27, 0.055))
    wide = 0.0105 if w == "F" else 0.0115
    for i, (a, ln) in enumerate(fan):
        k = i - (len(fan) - 1) / 2
        d = np.array((math.sin(math.radians(a)), math.cos(math.radians(a)), 0))
        p = ball + (wide * k, -0.008 - 0.004 * abs(k), 0.0)
        yield p * m, (p + d * ln * 0.55 + (0, 0, 0.007)) * m, (p + d * ln + (0, 0, -0.004)) * m, d * m


def body(far=False):
    f = S.Field((-0.215, -1.08 if far else -0.74, -0.004), (0.215, 0.60, 0.50), VOX * (1.4 if far else 1))
    B, L = f.ball, f.limb
    B((0, -0.258, 0.236), (0.118, 0.140, 0.128), 0.02, S.turn("X", 10))                             # hips
    B((0, -0.105, 0.258), (0.118, 0.175, 0.126), 0.08)                                              # belly and loin
    B((0, 0.080, 0.250), (0.101, 0.158, 0.114), 0.08, S.turn("X", 4))                               # chest
    f.path([(0, -0.29, 0.290), (0, -0.20, 0.322), (0, -0.10, 0.338), (0, 0.0, 0.338), (0, 0.10, 0.328), (0, 0.20, 0.312)], [0.044, 0.050, 0.052, 0.052, 0.050, 0.048], 0.07)       # the round of the back
    L((0, 0.165, 0.262), (0, 0.310, 0.322), 0.092, 0.076, 0.07)                                     # a short thick neck
    L((0, 0.200, 0.215), (0, 0.330, 0.285), 0.052, 0.044, 0.05)                                     # throat
    for s in (-1, 1):
        q = {k: np.array((v[0] * s, v[1], v[2])) for k, v in J.items()}
        P = lambda *p: np.array((p[0] * s, p[1], p[2]))  # noqa: E731
        # foreleg
        B(P(0.060, 0.180, 0.245), (0.044, 0.062, 0.082), 0.05, S.turn("X", -20))
        L(q["shoulder"] + (-0.006 * s, -0.012, 0), q["elbow"], 0.043, 0.030, 0.05)
        L(q["elbow"], q["wrist"], 0.0290, 0.0150, 0.025)
        L(q["wrist"] + (0, 0, 0.002), q["ballF"] + (0, -0.006, 0.006), 0.0155, 0.0150, 0.012)
        # haunch: the great round thigh a squirrel sits on
        B(P(0.074, -0.205, 0.198), (0.060, 0.128, 0.106), 0.05, S.turn("X", 24))
        B(P(0.090, -0.150, 0.165), (0.036, 0.078, 0.062), 0.05, S.turn("X", 24))
        L(q["knee"] + (-0.012 * s, -0.022, 0.0), q["ankle"] + (0, 0.004, 0.006), 0.040, 0.0180, 0.04)
        L(q["ankle"], q["ballH"] + (0, -0.010, 0.006), 0.0190, 0.0175, 0.014)
        B(q["ankle"] + (0, -0.010, -0.010), (0.0165, 0.0220, 0.0185), 0.010)                        # heel
        for w, r in (("F", 0.0088), ("H", 0.0096)):
            for a, b, c, d in digits(w, s):
                L(a, b, r * 1.05, r, 0.006)
                L(b, c, r, r * 0.86, 0.004)
                B(c + (0, 0, -0.0005), (r * 1.05, r * 1.25, r * 0.95), 0.004)                       # the pad
    if far:
        for t in np.linspace(0, 1.12, 26):
            w = brush(np.array(t))
            B(ROOT + (TIP - ROOT) * t, (0.80 * w, 0.05, 0.34 * w + 0.010), 0.03)
    else:
        L(ROOT + (0, 0.05, -0.004), ROOT + (0, -0.05, 0), 0.050, 0.030, 0.06)
        L(ROOT, (ROOT + TIP) / 2, 0.030, 0.019, 0.03)
    head(f)
    z = f._part((-9, -9, -9), (9, 9, 9))[1][2]
    f.d = np.maximum(f.d, -(z - 0.0005) * np.ones_like(f.d))                                        # flat underfoot
    return f


def head(f):
    B = lambda c, r, m=0.03, turn=None, cut=False: f.ball(H(*c), np.array(r) * BIG, m, R @ (turn if turn is not None else np.eye(3)), cut=cut)  # noqa: E731
    L = lambda a, b, ra, rb, m=0.02, cut=False: f.limb(H(*a), H(*b), ra * BIG, rb * BIG, m, cut=cut)  # noqa: E731
    B((0, 0.048, 0.006), (0.0650, 0.078, 0.064), 0.05)                                         # a round crown
    B((0, 0.104, 0.012), (0.0545, 0.056, 0.047), 0.04)                                         # brow
    L((0, 0.110, -0.010), (0, 0.192, -0.028), 0.0440, 0.0250, 0.04)                            # a short face
    L((0, 0.118, 0.026), (0, 0.202, -0.012), 0.0240, 0.0140, 0.030)                            # the bridge, a little bowed
    L((0, 0.060, -0.046), (0, 0.160, -0.052), 0.0380, 0.0190, 0.035)                           # jaw
    B((0, 0.194, -0.030), (0.0250, 0.0220, 0.0200), 0.016)                                     # lips
    B((0, 0.214, -0.0180), (0.0125, 0.0095, 0.0090), 0.007)                                    # nose
    B((0, 0.182, -0.0580), (0.0135, 0.0165, 0.0090), 0.012)                                    # chin
    for s in (-1, 1):
        B((0.034 * s, 0.086, -0.034), (0.0350, 0.052, 0.038), 0.035)                           # full cheeks
        B((0.0145 * s, 0.196, -0.030), (0.0150, 0.0190, 0.0150), 0.010)                        # where the whiskers stand
        e = EYE * (s, 1, 1)
        B(e - (0.004 * s, 0, 0), (EYE_R + 0.0045,) * 3, 0.016)
        B(e + (0.0190 * s, 0.003, 0.001), (0.0200, 0.0232, 0.0212), 0.005, S.turn("Z", -20 * s) @ S.turn("X", -8), cut=True)
        L((0.0070 * s, 0.2230, -0.0180), (0.0115 * s, 0.2130, -0.0150), 0.0028, 0.0018, 0.003, cut=True)       # nostril
        pts = [(0.0010 * s, 0.2160, -0.0400), (0.0120 * s, 0.2060, -0.0440), (0.0220 * s, 0.1850, -0.0450)]
        for a, b in zip(pts, pts[1:]):
            L(a, b, 0.0014, 0.0014, 0.003, cut=True)                                           # mouth
        L((0.040 * s, 0.016, 0.034), (0.052 * s, 0.012, 0.060), 0.0240, 0.0190, 0.022)         # the root of the ear
    B((0, 0.180, -0.0448), (0.0420, 0.0560, 0.0034), 0.002, cut=True)                          # it opens: the jaw is parted from the rest within
    L((0, 0.2235, -0.0250), (0, 0.2160, -0.0385), 0.0014, 0.0014, 0.003, cut=True)             # the split lip


def thin(ob, faces, grow, near=0.26):
    """Fewer triangles, but plenty in the face: it's swollen for the thinning, which spares what is big, then let down again."""
    c = H(0, 0.12, -0.01)

    def put(P):
        ob.data.vertices.foreach_set("co", P.astype(np.float32).ravel())
        ob.data.update()
    P = S.points(ob).astype(float)
    r = np.linalg.norm(P - c, axis=1, keepdims=True)
    put(c + (P - c) * np.where(r < near, 1 + grow, 1 + grow * near / np.maximum(r, near)))
    ob.data.calc_loop_triangles()
    mod = ob.modifiers.new("thin", "DECIMATE")
    mod.ratio = faces / len(ob.data.loop_triangles)
    out = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    ob.modifiers.clear()
    ob.data = out
    out.validate()
    P = S.points(ob).astype(float)
    r = np.linalg.norm(P - c, axis=1, keepdims=True)
    put(c + (P - c) * np.where(r < near * (1 + grow), 1 / (1 + grow), 1 - grow * near / np.maximum(r, 1e-6)))
    out.calc_loop_triangles()


# ---------------------------------------------------------------- colour (linear)

RUST, OLIVE, BELLY = (np.array(c) for c in ((0.236, 0.093, 0.036), (0.176, 0.140, 0.090), (0.600, 0.575, 0.520)))
FOOT, WHITE, BLACK = (np.array(c) for c in ((0.240, 0.132, 0.062), (0.700, 0.670, 0.610), (0.014, 0.012, 0.011)))
EDGE, DUSK, NOSE = (np.array(c) for c in ((0.640, 0.500, 0.300), (0.055, 0.042, 0.032), (0.060, 0.034, 0.030)))


def tint(p, n):
    """The coat's colour at p, where the hide faces n."""
    x, y, z, sgn = np.abs(p[:, 0]), p[:, 1], p[:, 2], np.sign(p[:, 0])
    big = np.array([noise.fractal(Vector((v[0] * 14, v[1] * 9, v[2] * 14)), 1.0, 2.0, 3) for v in p])
    on = lambda c, col, m: mix(c, col, np.clip(m, 0, 1)[:, None])  # noqa: E731
    c = np.tile(OLIVE, (len(p), 1))
    c = on(c, RUST, 0.45 * ramp(0.10, 0.6, n[:, 2]) * ramp(0.24, 0.29, z))                                          # a little rust spills down the flanks
    # the belly, its edge climbing toward the throat, with the last of the dark line above it
    line = np.interp(y, (-0.40, -0.10, 0.10, 0.22, 0.34), (0.150, 0.185, 0.185, 0.215, 0.262)) + 0.010 * big
    inner = ramp(0.15, 0.7, -n[:, 0] * sgn) * ramp(0.24, 0.19, z)
    legs = ramp(0.175, 0.135, z) * ramp(0.050, 0.080, x)
    c = on(c, DUSK * 1.6, 0.50 * ramp(0.030, 0.008, np.abs(z - line - 0.022)) * ramp(-0.16, -0.06, y) * ramp(0.20, 0.10, y))
    low = ramp(0.012, -0.012, z - line) * ramp(0.35, -0.10, n[:, 2]) * (1 - ramp(0.080, 0.098, x) * ramp(0.02, -0.06, y))
    c = on(c, BELLY, low * (1 - legs * ramp(-0.35, 0.15, n[:, 0] * sgn)))
    c = on(c, FOOT * 0.85, legs * ramp(-0.3, 0.2, n[:, 0] * sgn))
    c = on(c, BELLY * 0.92, 0.9 * inner)
    c = on(c, FOOT, ramp(0.060, 0.035, z) * ramp(-0.8, -0.3, n[:, 2]))
    # the band down the back
    wide = np.interp(y, (-0.42, -0.25, 0.05, 0.20, 0.34), (0.060, 0.074, 0.066, 0.050, 0.044)) * (1 + 0.16 * big)
    band = ramp(wide + 0.016, wide - 0.016, x) * ramp(0.27, 0.31, z + 0.16 * ramp(-0.3, -0.42, y)) * ramp(-0.1, 0.3, n[:, 2] + 0.8 * ramp(-0.34, -0.42, y))
    c = on(c, RUST, band)
    # head
    h, hn = skull(p), n @ R
    a, hy, hz = np.abs(h[:, 0]), h[:, 1], h[:, 2]
    face = np.tile(OLIVE * (1.10, 1.02, 0.95), (len(p), 1))
    face = on(face, RUST * 0.80, 0.80 * ramp(0.040, 0.022, a) * ramp(-0.01, 0.02, hz + 0.30 * np.maximum(hy - 0.10, 0)))
    face = on(face, mix(FOOT, OLIVE, 0.25) * 1.15, 0.75 * ramp(0.120, 0.165, hy))                                     # a warm muzzle
    face = on(face, WHITE, ramp(-0.034, -0.048, hz + 0.012 * ramp(0.10, 0.18, hy)))
    e = np.sqrt((hy - EYE[1]) ** 2 + ((hz - EYE[2]) * 1.10) ** 2)
    ring = 0.0022 + 0.0042 * np.abs(hz - EYE[2]) / np.maximum(e, 1e-4)                                             # widest above and below, thin at its corners
    face = on(face, WHITE * (0.74, 0.69, 0.60), ramp(0.0275 + ring + 0.0035, 0.0275 + ring - 0.0010, e) * ramp(0.024, 0.034, a))
    face = on(face, BLACK * 1.5, ramp(0.0282, 0.0258, e) * ramp(0.030, 0.038, a))
    face = on(face, WHITE * 0.9, 0.8 * ramp(0.186, 0.198, hy) * ramp(-0.024, -0.032, hz))
    face = on(face, NOSE, ramp(0.2085, 0.2130, hy) * ramp(-0.0290, -0.0255, hz) * ramp(0.0150, 0.0125, a))
    face = on(face, np.array((0.130, 0.040, 0.036)), ramp(0.0045, 0.0030, np.abs(hz + 0.0448)) * ramp(0.45, 0.75, np.abs(hn[:, 2])) * ramp(0.120, 0.130, hy))     # the inside of the mouth
    c = on(c, face, onhead(p))
    t, tl = ontail(p)
    c = on(c, RUST * 0.85, tl)
    return c * (1 + 0.13 * big[:, None])


def sunned(c):
    """The brown hair as dark as the island's strong sun calls for, or it bleaches; what is pale is left as it is."""
    t = ramp(0.22, 0.44, c[:, 1])[:, None]
    return c * (np.array((0.50, 0.49, 0.46)) * (1 - t) + 0.80 * t)


# ---------------------------------------------------------------- the coat

def comb(p):
    """Which way the hair lies, how long it is, how far apart its locks are."""
    N = len(p)
    y, z = p[:, 1], p[:, 2]
    d = np.tile((0.0, -1.0, -0.30), (N, 1))
    ln, gap = np.full(N, 0.056), np.full(N, 0.0150)
    fold = ramp(-0.24, -0.16, y) * ramp(0.02, -0.05, y) * ramp(0.27, 0.22, z) * ramp(0.05, 0.08, np.abs(p[:, 0]))         # thicker before the thigh, where the hide is drawn out as it runs
    ln, gap = ln * (1 + 0.25 * fold), gap * (1 - 0.30 * fold)
    legs = ramp(0.150, 0.090, z)
    d = mix(d, np.where((y > 0.0)[:, None], np.array((0, 0.25, -1.0)), np.array((0, 0.0, -1.0))), legs[:, None])
    feet = ramp(0.052, 0.034, z)
    d = mix(d, np.array((0, 1.0, -0.35)), feet[:, None])
    ln, gap = mix(mix(ln, 0.028, legs), 0.016, feet), mix(mix(gap, 0.0120, legs), 0.0098, feet)
    hd = onhead(p)
    hy = skull(p)[:, 1]
    d = mix(d, np.tile(R @ np.array((0, -1.0, -0.12)), (N, 1)), hd[:, None])
    ln, gap = mix(ln, mix(0.040, 0.013, ramp(0.03, 0.17, hy)), hd), mix(gap, mix(0.0120, 0.0078, ramp(0.05, 0.15, hy)), hd)
    h = skull(p)
    e = np.sqrt((h[:, 1] - EYE[1]) ** 2 + (h[:, 2] - EYE[2]) ** 2)
    ln = ln * mix(1.0, mix(0.35, 1.0, ramp(0.028, 0.060, e)), hd)                                # short about the eye
    return d, ln, gap


def scatter(ob, f, rng):
    V, T = S.points(ob), np.array([t.vertices for t in ob.data.loop_triangles])
    A, B, D = V[T[:, 0]], V[T[:, 1]], V[T[:, 2]]
    area = np.linalg.norm(np.cross(B - A, D - A), axis=1) / 2
    n = int(area.sum() * 60000)
    i = rng.choice(len(T), n, p=area / area.sum())
    a, b = np.sqrt(rng.random(n))[:, None], rng.random(n)[:, None]
    p = A[i] * (1 - a) + B[i] * (a * (1 - b)) + D[i] * (a * b)
    h, m = skull(p), f.slope(p)
    e = np.sqrt((h[:, 1] - EYE[1]) ** 2 + (h[:, 2] - EYE[2]) ** 2)
    hd = onhead(p) > 0.5
    toes = (p[:, 2] < 0.030) & ((p[:, 1] > J["ballF"][1] - 0.01) | ((p[:, 1] > J["ballH"][1]) & (p[:, 1] < 0.05)))
    bare = (p[:, 2] < 0.040) | toes | (hd & ((h[:, 1] > 0.196) | (e < 0.0295))) | (ontail(p)[0] > 0.03) | (hd & (np.abs(h[:, 2] + 0.045) < 0.005) & (h[:, 1] > 0.17))
    p, m = p[~bare], m[~bare]
    d, ln, gap = comb(p)
    size, seen, keep = 0.0152, {}, []
    cells, pts = np.floor(p / size).astype(int).tolist(), p.tolist()
    for j, (c, q) in enumerate(zip(cells, pts)):
        g2 = gap[j] ** 2
        if all((q[0] - r[0]) ** 2 + (q[1] - r[1]) ** 2 + (q[2] - r[2]) ** 2 > g2
               for dx in (-1, 0, 1) for dy in (-1, 0, 1) for dz in (-1, 0, 1)
               for r in seen.get((c[0] + dx, c[1] + dy, c[2] + dz), ())):
            seen.setdefault(tuple(c), []).append(q)
            keep.append(j)
    return p[keep], m[keep].astype(float), d[keep], ln[keep], gap[keep]


def ribbons(rows, nn, wide, across, colours):
    """Flat pointed locks, all alike in shape: rows is a list of (places, share of the width), the last a point."""
    P, Nn, Cc = [], [], []
    for (c, w), col, m in zip(rows, colours, nn):
        for sx in ((-1, 1) if w else (0,)):
            P.append(c + across * (wide * w * sx * 0.5)[:, None])
            Nn.append(m)
            Cc.append(col)
    N, K = len(rows[0][0]), len(P)
    P, Nn, Cc = (np.stack(a, axis=1).reshape(-1, 3) for a in (P, Nn, Cc))
    one = []
    for r in range(len(rows) - 1):
        a = 2 * r
        one += [(a, a + 1, a + 3), (a, a + 3, a + 2)] if rows[r + 1][1] else [(a, a + 1, a + 2)]
    F = (np.arange(N)[:, None, None] * K + np.array(one)[None])
    a, b, c = (P[F[:, 0, i]] for i in range(3))
    back = np.einsum("ij,ij->i", np.cross(b - a, c - a), Nn[F[:, 0, 0]]) < 0
    F[back] = F[back][:, :, ::-1]
    return P, F.reshape(-1, 3), Nn, Cc, np.repeat(np.arange(N), K)


def locks(f, spots, rng):
    p, n, d, ln, gap = spots
    N = len(p)
    stray = np.array([noise.noise_vector(Vector(v) * 12.0) for v in p]) * 0.25 + rng.normal(0, 0.11, (N, 3))
    t = unit(d) + stray
    t = unit(t - n * (t * n).sum(1, keepdims=True))
    L, wide = ln * rng.uniform(0.75, 1.25, N), gap * rng.uniform(0.42, 0.70, N)
    lift = rng.uniform(0.03, 0.11, N) + 0.06 * ramp(-0.2, -0.8, n[:, 2])
    shut = np.mean([np.clip(f.at(p + n * h) / h, 0, 1) for h in (0.015, 0.04, 0.08)], axis=0)
    shut = mix(shut, 0.55 + 0.45 * shut, onhead(p))
    shut = mix(shut, 0.5 + 0.5 * shut, ramp(0.0, -0.6, n[:, 2]) * ramp(0.09, 0.07, np.abs(p[:, 0])))              # the belly shows when it sits up
    shut = np.maximum(shut, 0.55)
    base = tint(p, n) * ((0.66 + 0.34 * shut) * rng.uniform(0.87, 1.13, N))[:, None]
    rows, tones, nn = [], [], []
    for u, w, tone in ((0.0, 0.8, 0.80), (0.5, 1.0, 0.98), (1.0, 0.0, 1.30)):                    # dark at the foot, pale at the tip: the grizzle
        c = p + t * (L * u)[:, None] + n * (L * lift * u + (-0.003 if u == 0 else 0.0014))[:, None]
        if u:
            c = c + n * np.maximum(0.0018 - f.at(c), 0)[:, None]
        rows.append((c, w))
        tones.append(base * tone)
        nn.append(unit(n + t * 0.12 * u))
    return ribbons(rows, nn, wide, np.cross(t, n), tones)


def brush(t):
    """Half the tail's width, hair and all, t of the way along it."""
    return np.interp(t, (0, 0.10, 0.30, 0.65, 0.95, 1.06, 1.14, 1.20), (0.055, 0.088, 0.130, 0.146, 0.128, 0.098, 0.058, 0.010))


def striped(p, red, shift=0.0):
    """The tail's three stripes, by how far out from the bone p is: rust, black, and a pale edge, which goes round its end too."""
    t = ((p - ROOT) @ (TIP - ROOT)) / ((TIP - ROOT) @ (TIP - ROOT))
    e = np.abs(p[:, 0]) / np.maximum(brush(np.clip(t, 0, 1.10)), 1e-3)
    e = np.maximum(e, 0.98 * ramp(0.88, 1.22, t)) + shift
    dark = mix(red, BLACK * 2.4, (0.92 * ramp(0.46, 0.62, e) * ramp(0.04, 0.22, t))[:, None])
    return mix(dark, EDGE, ramp(0.76, 0.90, e)[:, None])


def plume(rng, N=1900):
    """The tail: hair combed out to both sides of the bone, rust at its foot, then black, then a pale tip, so the tail has three stripes and a frosted edge."""
    t = np.sort(rng.random(N)) ** 0.92
    up = rng.random(N) < 0.55
    a = np.radians(rng.triangular(-8, 14, 88, N)) * np.where(up, 1, -1)                    # out from the flat of it
    s = np.where(rng.random(N) < 0.5, -1, 1)
    axis = unit(TIP - ROOT)
    out = np.stack([np.cos(a) * s, np.zeros(N), np.sin(a)], axis=1)
    core = np.interp(t, (0, 0.15, 1), (0.028, 0.016, 0.006))
    foot = ROOT + np.outer(t, TIP - ROOT) + out * core[:, None] * 0.6
    sweep = np.radians(mix(48, 38, t) + rng.normal(0, 7, N) + 40 * ramp(0.88, 1.0, t))      # laid back along it, and straight on at the end
    flat = 0.42 + 0.58 * np.abs(np.cos(a))
    L = brush(np.minimum(t + 0.10, 1.0)) * flat * rng.uniform(0.85, 1.12, N) / np.maximum(np.sin(np.minimum(np.pi / 2, sweep * 0 + np.radians(56))), 0.3)
    d = unit(out * np.cos(sweep)[:, None] * 1.15 + axis * np.sin(sweep)[:, None])
    d2 = unit(d + axis * 0.35)                                                               # the tips curve back
    n = unit(np.stack([0.40 * out[:, 0], np.zeros(N), np.where(up, 1.0, -1.0) * 0.9], axis=1) + 0.12 * rng.normal(0, 1, (N, 3)))
    across = unit(np.cross(d, n))
    tone = rng.uniform(0.82, 1.18, N)[:, None]
    under = np.where(up, 1.0, 0.86)[:, None]
    end = ramp(0.80, 0.98, t)[:, None]
    red = mix(RUST, RUST * 0.62 + OLIVE * 0.30, 1 - np.where(up, 0.75, 0.25)[:, None])
    shift = rng.normal(0, 0.07, N)
    rows, tones, nn = [], [], []
    for u, w in zip((0.0, 0.36, 0.60, 0.80, 1.0), (0.6, 1.0, 0.95, 0.80, 0.0)):
        q = foot + d * (L * min(u, 0.6))[:, None] + d2 * (L * max(u - 0.6, 0))[:, None]
        c = striped(q, red, shift + 0.10 * (u - 0.6)) * (0.65 if u == 0 else 1.12 if u == 1 else 1.0)
        rows.append((q, w))
        tones.append(c * tone * under)
        nn.append(n)
    return (*ribbons(rows, nn, rng.uniform(0.010, 0.018, N), across, tones), t)


# ---------------------------------------------------------------- ears, eyes, claws, whiskers, a cone

def ear(s, rng):
    """A rounded cup open forward and out, rust behind, and in its winter tuft: long dark hair standing past its tip."""
    root = H(0.049 * s, 0.012, 0.048)
    up = unit(np.array((0.36 * s, -0.10, 0.93)))
    ahead = np.array((0.55 * s, 0.83, 0.0))
    ahead = unit(ahead - up * (ahead @ up))
    side = np.cross(up, ahead)
    long, nu, nv = 0.082, 11, 11
    P, Nn, Cc, F = [], [], [], []
    for face in (0, 1):
        g = np.zeros((nu, nv, 3))
        for i in range(nu):
            u = i / (nu - 1)
            w = 0.0345 * math.sin(math.pi * (0.24 + 0.76 * u) ** 1.12) ** 0.62 if u < 1 else 0.003
            curl = math.radians(128 - 74 * u)
            for j in range(nv):
                v = 2 * j / (nv - 1) - 1
                a = curl * v
                thick = 0.0028 * (1 - abs(v) ** 3) * (1 - u ** 4) if face else 0
                r = w / math.sin(min(curl, math.pi / 2)) - thick
                g[i, j] = root + up * long * u + side * r * math.sin(a) + ahead * (0.45 * w - r * math.cos(a) - 0.006 * u)
        nn = unit(np.cross(np.gradient(g, axis=0), np.gradient(g, axis=1)))
        want = unit(g - g.mean(axis=1, keepdims=True) + 1e-6) * (-1 if face else 1)
        if (nn * want).sum() < 0:
            nn = -nn
        base = len(P)
        for i in range(nu):
            for j in range(nv):
                u, e = i / (nu - 1), abs(2 * j / (nv - 1) - 1)
                c = mix(np.array((0.34, 0.235, 0.165)), WHITE * 0.75, float(ramp(0.45, 0.95, np.array(e)))) * (0.45 + 0.55 * u) if face else mix(RUST * 0.80, DUSK * 1.6, 0.65 * u ** 1.5)
                P.append(g[i, j])
                Nn.append(nn[i, j])
                Cc.append(c)
        q = lambda i, j: base + i * nv + j  # noqa: E731
        flip = np.dot(np.cross(P[q(0, 1)] - P[q(0, 0)], P[q(1, 1)] - P[q(0, 0)]), Nn[q(0, 0)]) < 0
        for i in range(nu - 1):
            for j in range(nv - 1):
                a, b, c, d = q(i, j), q(i, j + 1), q(i + 1, j + 1), q(i + 1, j)
                F += [(a, c, b), (a, d, c)] if flip else [(a, b, c), (a, c, d)]

    def hair(a, d, ln, w, n, c0, c1):
        b = len(P)
        x = unit(np.cross(d, n)) * w
        P.extend([a - x, a + x, a + unit(d) * ln])
        Nn.extend([unit(n)] * 3)
        Cc.extend([c0, c0, c1])
        F.append(faced(P, b, Nn[b]))
    back = -ahead
    for _ in range(330):                                                                     # fur on the back of it, longer toward the tip
        u, v = rng.uniform(0.0, 0.98), rng.uniform(-1, 1)
        k = min(int(u * (nu - 1)), nu - 2) * nv + min(int((v + 1) / 2 * (nv - 1)), nv - 1)
        col = Cc[k] * rng.uniform(0.85, 1.2)
        hair(np.array(P[k]) + Nn[k] * 0.0006, up + side * v * 0.45 + rng.normal(0, 0.13, 3), rng.uniform(0.018, 0.028), rng.uniform(0.002, 0.0034), Nn[k], col, col * 1.2)
    for _ in range(85):                                                                      # the tuft
        v = rng.normal(0, 0.45)
        a = root + up * long * (1 - 0.16 * v * v) * rng.uniform(0.86, 1.0) + side * 0.020 * v + back * 0.010
        hair(a, up + side * 0.16 * v + back * 0.10 + rng.normal(0, 0.07, 3), rng.uniform(0.022, 0.046) * math.exp(-0.5 * v * v), rng.uniform(0.0018, 0.003), back + 0.3 * side * v, DUSK * 1.3, mix(DUSK, RUST * 0.6, rng.random()))
    for _ in range(60):                                                                      # pale hair across the opening
        v, u = rng.choice((-1, 1)), rng.uniform(0.02, 0.6)
        a = root + up * long * u + side * v * 0.024 + ahead * 0.004
        hair(a, -side * v * 0.8 + up * rng.uniform(0.6, 1.3) + ahead * 0.2, rng.uniform(0.018, 0.030), 0.0018, ahead, WHITE * 0.55, WHITE * 0.9)
    return np.array(P), np.array(F), unit(np.array(Nn)), np.array(Cc)


def eye(s):
    """Large, black and shining, looking out to the side."""
    c = EYE * (s, 1, 1)
    look = unit(np.array((0.90 * s, 0.38, 0.14)))
    u = unit(np.cross((0, 0, 1), look))
    v = np.cross(look, u)
    rings, m = (0, 14, 26, 38, 52, 70, 95), 24
    P, Cc = [], []
    for deg in rings:
        for i in range(m if deg else 1):
            b, a = C.TAU * i / m, math.radians(deg)
            P.append(c + EYE_R * (look * math.cos(a) + (u * math.cos(b) + v * math.sin(b)) * math.sin(a)))
            lit = deg in (26, 38) and 0.10 < (b / C.TAU if s > 0 else (0.5 - b / C.TAU) % 1) < 0.24            # the sky in it, up and ahead
            Cc.append((0.16, 0.19, 0.22) if lit else (0.006, 0.005, 0.005) if deg <= 38 else (0.020, 0.011, 0.007))
    F = [(0, 1 + i, 1 + (i + 1) % m) for i in range(m)]
    for j in range(len(rings) - 2):
        for i in range(m):
            a, b = 1 + j * m + i, 1 + j * m + (i + 1) % m
            F += [(a, a + m, b + m), (a, b + m, b)]
    P, F = np.array(P), np.array(F)
    if np.dot(np.cross(P[F[0][1]] - P[F[0][0]], P[F[0][2]] - P[F[0][0]]), look) < 0:
        F = F[:, ::-1]
    return POLL + P @ R.T * BIG, F, unit(P - c) @ R.T, np.array(Cc)


def tubes(lines, sides, colour):
    """Tapered tubes: lines is a list of (points, radii)."""
    P, F, Nn, Cc = [], [], [], []
    for pts, rad in lines:
        pts = np.array(pts, dtype=float)
        base = len(P)
        for i, (p, r) in enumerate(zip(pts, rad)):
            d = unit(pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)])
            a = unit(np.cross(d, (0.31, 0.2, 0.93)))
            b = np.cross(d, a)
            for j in range(sides):
                w = C.TAU * j / sides
                n = a * math.cos(w) + b * math.sin(w)
                P.append(p + n * r)
                Nn.append(n)
                Cc.append(colour(i / (len(pts) - 1)))
        for i in range(len(pts) - 1):
            for j in range(sides):
                k = (j + 1) % sides
                A, B_, C_, D = base + i * sides + j, base + i * sides + k, base + (i + 1) * sides + k, base + (i + 1) * sides + j
                F += [(A, B_, C_), (A, C_, D)]
    P, F, Nn = np.array(P), np.array(F), np.array(Nn)
    a, b, c = (P[F[:, i]] for i in range(3))
    if (np.cross(b - a, c - a) * Nn[F].mean(1)).sum() < 0:
        F = F[:, ::-1]
    return P, F, Nn, np.array(Cc)


def claws(w, s):
    lines = []
    for _, _, tip, d in digits(w, s):
        a = tip + d * 0.004 + (0, 0, 0.004)
        lines.append(([a, a + d * 0.012 + (0, 0, 0.0035), a + d * 0.022 + (0, 0, -0.0015), a + d * 0.027 + (0, 0, -0.0075)], (0.0042, 0.0036, 0.0022, 0.0004)))
    return tubes(lines, 5, lambda u: mix(np.array((0.040, 0.030, 0.024)), np.array((0.13, 0.10, 0.08)), u))


def teeth():
    lines = [([H(0.0032 * s, 0.2010, -0.0360), H(0.0030 * s, 0.2045, -0.0440), H(0.0026 * s, 0.2020, -0.0530)], (0.0030, 0.0030, 0.0016)) for s in (-1, 1)]
    return tubes(lines, 6, lambda u: np.array((0.62, 0.36, 0.10)))


def whiskers(rng):
    lines = []
    for s in (-1, 1):
        for i in range(15):
            r, c = i % 3, i // 3
            a = H((0.0215 + 0.0012 * c) * s, 0.202 - 0.0055 * c, -0.0235 - 0.0058 * r)
            d = R @ unit(np.array((s * 0.90, 0.36 - 0.17 * c + rng.normal(0, 0.05), 0.20 - 0.17 * r + rng.normal(0, 0.05))))
            ln = rng.uniform(0.11, 0.16) * (0.72 + 0.09 * c)
            lines.append(([a, a + d * ln * 0.5 + (0, -0.004, 0.002), a + d * ln + (0, -0.020, -0.012)], (0.00085, 0.0006, 0.0001)))
        for i in range(3):                                                                   # over the eye
            a = H(0.040 * s, 0.128 - 0.004 * i, 0.044)
            lines.append(([a, a + R @ np.array((0.030 * s, 0.006 - 0.012 * i, 0.034)), a + R @ np.array((0.062 * s, -0.004 - 0.022 * i, 0.052))], (0.0007, 0.0005, 0.0001)))
    return tubes(lines, 3, lambda u: BLACK * 1.4)


def spruce_cone():
    """A Sitka spruce cone, about 60 mm in life: slim, with thin papery scales, half of them already stripped away."""
    P, F, Nn, Cc = [], [], [], []
    o = J["cone"]
    lines = [([o + (-0.150, 0, 0), o + (0, 0, 0), o + (0.140, 0, 0)], (0.010, 0.0125, 0.006))]
    core = tubes(lines, 7, lambda u: np.array((0.150, 0.072, 0.034)))
    rng = np.random.default_rng(4)
    for i in range(120):
        k = i / 119
        x = 0.022 - 0.170 * k                                                                 # whole at its left end, gnawed to the core at its right
        w = i * 2.39996
        r = 0.0405 * math.sin(math.pi * min(0.30 + 0.62 * k, 1)) ** 0.6
        n = np.array((0.0, math.cos(w), math.sin(w)))
        side = np.cross((1, 0, 0), n)
        a, tip = o + (x + 0.030, 0, 0) + n * 0.010, o + (x - 0.004, 0, 0) + n * r * rng.uniform(0.92, 1.08)
        mid = (a + tip) / 2 + n * 0.004
        b = len(P)
        P += [a, mid - side * 0.013, mid + side * 0.013, tip - side * 0.007, tip + side * 0.007]
        m = unit(n + np.array((0.5, 0, 0)))
        Nn += [m] * 5
        c = np.array((0.30, 0.165, 0.080)) * rng.uniform(0.8, 1.2)
        Cc += [c * 0.45, c * 0.8, c * 0.8, c * 1.25, c * 1.25]
        for tri in ((0, 1, 2), (1, 3, 4), (1, 4, 2)):
            q = [b + v for v in tri]
            F.append(q if np.dot(np.cross(P[q[1]] - P[q[0]], P[q[2]] - P[q[0]]), m) > 0 else q[::-1])
    at = len(core[0])
    return np.concatenate([core[0], P]), np.concatenate([core[1], np.array(F) + at]), np.concatenate([core[2], Nn]), np.concatenate([core[3], Cc])


# ---------------------------------------------------------------- its hold on the skeleton

def weigh(f, rig, names, P):
    soft = [n for n in names if not n.startswith(("root", "head", "jaw", "ear", "tail", "cone", "hand", "fing", "foot", "toe"))]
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
    for t, s in (("R", 1), ("L", -1)):                                                       # a leg moves only the points of its own side
        far = ramp(0.004, -0.004, P[:, 0] * s)
        for n in names:
            if n.endswith(t) and not n.startswith("ear"):
                W[:, ix[n]] *= 1 - far
    W /= np.maximum(W.sum(1, keepdims=True), 1e-6)

    def hold(name, m):
        nonlocal W
        W *= (1 - m)[:, None]
        W[:, ix[name]] += m
    h = skull(P)
    hd = onhead(P)
    hold("head", hd)
    hold("jaw", hd * ramp(-0.0442, -0.0454, h[:, 2]) * ramp(0.095, 0.135, h[:, 1]))
    for t, s in (("R", 1), ("L", -1)):
        own = (P[:, 0] * s > 0) * 1.0
        for a, b, names2 in (("wrist", "ballF", ("hand", "fing")), ("ankle", "ballH", ("foot", "toe"))):
            y0, y1 = J[a][1], J[b][1]
            shank, sole = (unit(np.array((0, *(J[k] - J[a])[1:]))) for k in ("elbow" if a == "wrist" else "knee", b))
            score = (P - J[a] - (0, 0, 0)) @ unit(sole - shank)                                   # past the plane that halves the bend of the joint
            low = own * ramp(-0.009, 0.009, score) * ramp(0.085, 0.070, P[:, 2]) * (np.abs(P[:, 1] - (y0 + y1) / 2) < 0.16)
            hold(names2[0] + t, low)
            hold(names2[1] + t, own * ramp(-0.012, 0.012, P[:, 1] - y1 + 0.004) * (P[:, 2] < 0.04) * (P[:, 1] < y1 + 0.13))
    t, tl = ontail(P)
    return tailed(W, names, t, tl)


def tailed(W, names, t, m):
    """Points on the tail share themselves between its two nearest bones."""
    ix = [names.index(f"tail{i + 1}") for i in range(M.TAILS)]
    W = W * (1 - m)[:, None]
    k = np.clip(np.clip(t, 0, 1) * M.TAILS - 0.5, 0, M.TAILS - 1)
    lo = np.minimum(k.astype(int), M.TAILS - 2)
    for i in range(len(t)):
        if m[i] > 0:
            W[i, ix[lo[i]]] += m[i] * (1 - (k[i] - lo[i]))
            W[i, ix[lo[i] + 1]] += m[i] * (k[i] - lo[i])
    return W


def build(rig, names):
    rng = np.random.default_rng(23)
    one = lambda n, name: np.eye(len(names))[np.full(n, names.index(name))]  # noqa: E731
    f = body()
    ob = f.mesh("sculpt", 1e9)
    thin(ob, 13000, 1.1)
    P, F = S.points(ob).astype(float), np.array([t.vertices for t in ob.data.loop_triangles])
    n = f.slope(P).astype(float)
    W = weigh(f, rig, names, P)
    ao = f.openness(P, n, (0.008, 0.02, 0.05, 0.09))[:, None]
    ao = mix(ao, 0.55 + 0.45 * ao, onhead(P)[:, None])
    col = sunned(tint(P, n) * 0.92) * (0.52 + 0.48 * ao)
    h = skull(P)
    wet = (h[:, 1] > 0.2085) & (h[:, 2] > -0.029) & (np.abs(h[:, 0]) < 0.0145)
    parts = [(P, F, n, col, W, np.where(wet[F].all(axis=1), 1, 0))]
    for s, t in ((1, "R"), (-1, "L")):
        a = ear(s, rng)
        parts.append((a[0], a[1], a[2], sunned(a[3]), one(len(a[0]), "ear" + t), 0))
        a = eye(s)
        parts.append((*a, one(len(a[0]), "head"), 2))
        for w, b in (("F", "fing"), ("H", "toe")):
            a = claws(w, s)
            parts.append((*a, one(len(a[0]), b + t), 1))
    a = teeth()
    parts.append((*a, one(len(a[0]), "head"), 1))
    a = whiskers(rng)
    parts.append((*a, one(len(a[0]), "head"), 3))
    skin = solid("squirrel", parts, names, rig, ("hide", "horn", "eyes", "whiskers"))
    # the hair
    spots = scatter(ob, f, rng)
    tree = kdtree.KDTree(len(P))
    for i, v in enumerate(P):
        tree.insert(v, i)
    tree.balance()
    RW = np.zeros((len(spots[0]), len(names)))
    for i, v in enumerate(spots[0]):
        for _, j, dist in tree.find_n(v, 3):
            RW[i] += W[j] / (dist + 0.003)
    LP, LF, LN, LC, who = locks(f, spots, rng)
    TP, TF, TN, TC, tw, t = plume(rng)
    TW = tailed(np.zeros((len(t), len(names))), names, t, np.ones(len(t)))
    coat = solid("squirrelCoat", [(LP, LF, LN, sunned(LC), RW[who], 0), (TP, TF, TN, sunned(TC), TW[tw], 0)], names, rig, ("coat",))
    bpy.data.objects.remove(ob)
    skin.name = "squirrel"
    # few triangles, for afar: as thick as if it had its hair
    g = body(far=True)
    ob = g.mesh("sculpt2", 1e9)
    thin(ob, 2200, 0.3)
    P, F = S.points(ob).astype(float), np.array([t.vertices for t in ob.data.loop_triangles])
    n = g.slope(P).astype(float)
    W = weigh(f, rig, names, P)
    c = tint(P, n)
    t, tl = ontail(P)
    c = mix(c, striped(P * (1.2, 1, 1), np.tile(RUST * 0.85, (len(P), 1))), (tl * ramp(0.0, 0.12, t))[:, None])
    c = sunned(c) * (0.60 + 0.40 * g.openness(P, n, (0.02, 0.05, 0.09))[:, None])
    P = P + n * (0.012 * (1 - onhead(P)) * (1 - tl) * ramp(0.08, 0.16, P[:, 2]))[:, None]
    bpy.data.objects.remove(ob)
    parts = [(P, F, n, c, W, 0)]
    for s, t in ((1, "R"), (-1, "L")):
        a = few_ear(s)
        parts.append((a[0], a[1], a[2], sunned(a[3]), one(len(a[0]), "ear" + t), 0))
    far = solid("squirrelFar", parts, names, rig, ("hide",))
    a = spruce_cone()
    cone = solid("cone", [(*a, one(len(a[0]), "cone"), 0)], names, rig, ("cone",))
    return [skin, coat, far, cone]


def few_ear(s):
    """For afar: an ear and its tuft in a handful of triangles."""
    r = H(0.049 * s, 0.012, 0.048)
    up, side = unit(np.array((0.36 * s, -0.10, 0.93))), unit(np.array((0.83, -0.55 * s, 0.0)))
    ahead = np.cross(up, side)
    P = [r - side * 0.026, r + side * 0.026, r + up * 0.055 - side * 0.032 - ahead * 0.006, r + up * 0.055 + side * 0.032 - ahead * 0.006, r + up * 0.122 - ahead * 0.010]
    F = [(0, 1, 3), (0, 3, 2), (2, 3, 4)]
    front = [faced([P[i] for i in t], 0, ahead) for t in F]
    F = [tuple(t[i] for i in o) for t, o in zip(F, front)]
    Cc = [RUST * 0.8, RUST * 0.8, RUST * 0.6, RUST * 0.6, DUSK]
    return np.array(P + P), np.array(F + [tuple(5 + i for i in t[::-1]) for t in F]), np.array([ahead] * 5 + [-ahead] * 5), np.array([mix(WHITE, c, 0.6) for c in Cc] + Cc)


# ---------------------------------------------------------------- out

class Small:
    """The poser, for the shrunk skeleton."""

    def __init__(self, poser):
        self.poser, self.worst = poser, 0

    def clips(self):
        def small(fn):
            def at(u):
                turns, shift = fn(u)
                self.worst = self.poser.worst
                return turns, shift * M.SCALE
            return at
        for n, frames, fn in self.poser.clips():
            self.poser.worst = 0
            yield n, frames, small(fn)


def export(obs, rig, lengths):
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs + [rig]:
        o.hide_set(False)
        o.select_set(True)
    bpy.context.view_layer.objects.active = rig
    path = os.path.join(C.MODEL_OUT, "squirrel.glb")
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format="GLB", export_yup=True, export_texcoords=False,
                              export_normals=True, export_materials="EXPORT", export_vertex_color="ACTIVE", export_animations=True,
                              export_animation_mode="ACTIONS", export_force_sampling=True, export_def_bones=False, export_skins=True)
    with open(os.path.join(C.MODEL_OUT, "squirrel.json"), "w") as f:
        json.dump({"clips": {n: {"seconds": round(t, 4), "speed": round(M.SPEEDS.get(n, 0) * (M.GAITS[n]["T"] / t if n in M.GAITS else 1), 3)} for n, t in lengths.items()}}, f, indent=1)
    print("wrote squirrel.glb,", os.path.getsize(path) // 1024, "KB")


VIEWS = {"side": ((3.9, -0.15, 0.40), (0, -0.15, 0.26), 85), "three": ((2.1, 2.8, 0.95), (0, -0.04, 0.24), 85), "back": ((-1.7, -3.0, 1.3), (0, -0.15, 0.24), 85), "front": ((0.0, 3.4, 0.45), (0, 0, 0.26), 85),
         "top": ((0.01, -0.25, 4.6), (0, -0.25, 0.2), 85), "face": ((0.72, 1.50, 0.52), (0, 0.42, 0.33), 100), "profile": ((1.45, 0.46, 0.42), (0, 0.42, 0.33), 100), "straight": ((0, 1.7, 0.36), (0, 0.42, 0.33), 100),
         "hand": ((0.75, 0.85, 0.35), (0.085, 0.24, 0.05), 100), "foot": ((1.0, 0.35, 0.40), (0.11, -0.16, 0.05), 100), "high": ((1.9, 2.5, 1.0), (0, -0.10, 0.36), 78), "over": ((1.6, 1.9, 2.6), (0, -0.10, 0.10), 78)}


if __name__ == "__main__":
    C.reset()
    out = os.environ.get("SQUIRREL_PREVIEW", "")
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    want = [a for a in args if a in VIEWS] or ["side", "three", "face", "profile"]
    t = time.time()
    if "clay" in args:
        ob = body("far" in args).mesh("clay", 1e9)
        ob.data.shade_smooth()
        print("sculpted", round(time.time() - t, 1), "s")
        sc, cam = stage((760, 620), 12)
        for v in want:
            shoot(sc, cam, f"{out}/clay_{v}.png", *VIEWS[v])
        sys.exit()
    heads, tails, parents = M.skeleton()
    rig = M.rig(parents, heads, tails)
    names = list(heads)
    obs = build(rig, names)
    print("built", round(time.time() - t, 1), "s")
    poser = M.Poser()
    if "look" in args:
        for m, r in MATS:
            painted(m, r)
        sc, cam = stage((760, 620), 20)
        few = "far" in args
        moments = [a for a in args if ":" in a]
        for o, on in zip(obs, (not few, not few, few, False)):
            o.hide_render = not on
        if not moments:
            for v in want:
                shoot(sc, cam, f"{out}/look_{v}.png", *VIEWS[v])
        clips = {n: fn for n, _, fn in poser.clips()}
        for i, a in enumerate(moments):
            clip, u, v = a.split(":")
            poser.worst = 0
            M.put(rig, *clips[clip](float(u)))
            obs[3].hide_render = clip != "eat"
            bpy.data.objects["floor"].hide_render = clip == "leap"
            shoot(sc, cam, f"{out}/pose_{i:02d}.png", *VIEWS[v])
            print(a, "reach", round(poser.worst, 2))
        sys.exit()
    for o in [*obs, rig]:
        o.data.transform(Matrix.Scale(M.SCALE, 4))
    lengths = M.animate(rig, Small(poser))
    export(obs, rig, lengths)
    print("done", round(time.time() - t, 1), "s")
