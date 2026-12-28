"""An American mink (Neogale vison) in its winter coat, sculpted at twice life size and shrunk, furred dry and wet, and rigged.

    blender -b --factory-startup -P blender/mink.py     (add  -- clay  for pictures of the bare sculpt, -- look  for the finished animal, each followed by names of
                                                         views, or  -- look bound:0.3:side …  for moments of its clips; "wet" or "far" for those; in $MINK_PREVIEW)

Writes assets/models/mink.glb and mink.json. Facing +Y here, which is -Z (three.js "forward") once exported. Life size: a male, 0.62 m from nose to tail, 0.11 m at the
shoulder. A female is the same animal at mink.json's sizes.female.
Meshes, all on the same bones: "mink" (hide, claws, eyes, whiskers), "minkCoat" (its hair, dry), "minkWet" (the same hair wet: in dark spikes; show one or the other, and
with it multiply the material "hide" by WET), "minkFar" (all of it in few triangles), "gunnel" (its catch on the ground: show it only in the clip "eat") and "carried" (the
same in its jaws: only in "carry"). Everything is coloured by COLOR_0. How it moves: mink_moves.py.

It grows out of the river otter (otter.py): this file takes a copy of that one, refitted with the mink's measures, for whatever is done the same way in both.
What makes it a mink and not a small otter or a marten: a body as slim as a pipe, no broader at the hips; a small flat head running to a pointed nose; short round ears that
stand clear of the fur; a tail that is thin itself but bushy with long hair, as wide in the middle as where it begins; feet with little web; glossy dark chocolate all over,
under as well as on top, but for a white chin and a white fleck or two on throat and breast.
"""
import json
import math
import os
import struct
import sys
import time

import bpy
import numpy as np
from mathutils import Matrix, Vector, kdtree, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402
import sculpt as S  # noqa: E402
from squirrel import tubes  # noqa: E402
from bigfoot import mix, ramp, shoot, stage, unit  # noqa: E402
from deer import faced, painted, solid  # noqa: E402
import mink_moves as M  # noqa: E402

VOX = 0.0017
J, SECT = M.J, M.SECT
POLL = J["head"]
R = S.turn("X", M.NOD)                                      # the head's own axes: +Y along the face to the nose, +Z out of the forehead
EYE, LOOK, EYE_R = M.EYE, M.LOOK, 0.0064
EAR = np.array((0.0345, 0.0180, 0.0130))
ROOT, TIP = J["tail"], J["tailTip"]
WET = 0.55                                                  # how dark its hide goes, wet
FEMALE = 0.87                                               # her size against his
MATS = (("hide", 0.7), ("coat", 0.55), ("wet", 0.35), ("horn", 0.45), ("eyes", 0.05), ("whiskers", 0.5), ("fish", 0.35))
TOES = {"F": (((-32, 0.021), (-15, 0.030), (0, 0.033), (15, 0.030), (31, 0.022)), 0.0074, 0.0044),
        "H": (((-26, 0.031), (-12, 0.043), (1, 0.047), (14, 0.043), (29, 0.032)), 0.0080, 0.0047)}
# colour (linear)
BACK, FLANK, BELLY, TAIL = (np.array(c) for c in ((0.057, 0.0250, 0.0110), (0.079, 0.0362, 0.0162), (0.072, 0.0343, 0.0162), (0.022, 0.0108, 0.0057)))
WHITE, FOOT = np.array((0.66, 0.60, 0.50)), np.array((0.030, 0.0142, 0.0072))
NOSE, SKIN = np.array((0.020, 0.012, 0.011)), np.array((0.075, 0.045, 0.036))


def H(x, y, z):
    return POLL + R @ np.array((x, y, z), dtype=float)


def skull(p):
    return (np.asarray(p) - POLL) @ R


def onhead(p):
    h = skull(p)
    return ramp(-0.018, 0.028, h[:, 1] - 0.25 * h[:, 2]) * ramp(-0.075, -0.052, h[:, 2])


def ontail(p):
    """How far along the tail (0..1), and 1 on it, 0 on the body."""
    d = TIP - ROOT
    t = ((p - ROOT) @ d) / (d @ d)
    off = np.linalg.norm(p - ROOT - np.clip(t, 0, 1)[:, None] * d, axis=1)
    return t, ramp(-0.07, 0.07, t) * ramp(0.066, 0.050, off)


def onleg(p):
    """1 on the legs below the body, 0 on the body."""
    return ramp(0.082, 0.064, p[:, 2] - 0.030 * ramp(0.044, 0.064, np.abs(p[:, 0])))


# ---------------------------------------------------------------- the sculpt

def body(far=False):
    f = S.Field((-0.12, -0.73, -0.004), (0.12, 0.53, 0.262), VOX * (1.5 if far else 1))
    O.trunk(f)
    B, L = f.ball, f.limb
    for s in (-1, 1):
        q = {k: np.array((v[0] * s, v[1], v[2])) for k, v in J.items()}
        P = lambda *p: np.array((p[0] * s, p[1], p[2]))  # noqa: E731
        # foreleg: short, the elbow held in the skin of the chest
        B(P(0.030, 0.152, 0.143), (0.025, 0.044, 0.044), 0.035, S.turn("X", -18))
        L(q["shoulder"] + (-0.003 * s, -0.008, 0), q["elbow"] + (0, 0.004, -0.002), 0.0245, 0.0185, 0.034)
        L(q["elbow"] + (0, 0.004, -0.002), q["wrist"] + (0, 0, 0.004), 0.0175, 0.0108, 0.020)
        L(q["wrist"] + (0, 0, 0.001), q["ballF"] + (0, -0.004, 0.0040), 0.0112, 0.0104, 0.008)
        B(q["ballF"] + (0, -0.003, 0.003), (0.0198, 0.0125, 0.0085), 0.008)
        # hind leg: a lean thigh, most of it in the flank
        B(P(0.036, -0.206, 0.130), (0.028, 0.056, 0.048), 0.035, S.turn("X", 24))
        L(q["hip"] + (0.004 * s, 0.010, -0.004), q["knee"] + (-0.008 * s, -0.008, 0), 0.032, 0.0235, 0.034)
        L(q["knee"] + (-0.008 * s, -0.010, 0), q["ankle"] + (0, 0.003, 0.006), 0.0225, 0.0118, 0.026)
        L(q["ankle"] + (0, 0, 0.001), q["ballH"] + (0, -0.006, 0.0040), 0.0118, 0.0108, 0.010)
        B(q["ankle"] + (0, -0.005, -0.010), (0.0102, 0.0125, 0.0135), 0.008)                          # heel
        B(q["ballH"] + (0, -0.003, 0.003), (0.0215, 0.0150, 0.0088), 0.010)
        for w in "FH":
            r = TOES[w][2]
            for a, b, c, _ in O.digits(w, s):
                L(a, b, r * 1.12, r, 0.007)                                                           # webbed only at their feet: the melting does it
                L(b, c, r, r * 0.84, 0.0035)
                B(c + (0, 0, -0.0002), (r * 0.98, r * 1.15, r * 0.82), 0.0025)
    head(f)
    z = f._part((-9, -9, -9), (9, 9, 9))[1][2]
    f.d = np.maximum(f.d, -(z - 0.0004) * np.ones_like(f.d))                                          # flat underfoot
    return f


def head(f):
    B = lambda c, r, m=0.02, turn=None, cut=False: f.ball(H(*c), r, m, R @ (turn if turn is not None else np.eye(3)), cut=cut)  # noqa: E731
    L = lambda a, b, ra, rb, m=0.015, cut=False: f.limb(H(*a), H(*b), ra, rb, m, cut=cut)  # noqa: E731
    B((0, 0.026, 0.000), (0.0385, 0.050, 0.0305), 0.026)                                              # a small flat skull
    B((0, 0.062, 0.001), (0.0300, 0.038, 0.0235), 0.020)                                              # brow
    L((0, 0.074, -0.006), (0, 0.112, -0.0105), 0.0215, 0.0135, 0.016)                                 # a face running to a point
    L((0, 0.070, 0.0100), (0, 0.120, -0.0035), 0.0120, 0.0062, 0.014)                                 # its bridge, straight down to the nose
    L((0, 0.025, -0.0190), (0, 0.096, -0.0245), 0.0235, 0.0098, 0.016)                                # jaw
    B((0, 0.108, -0.0268), (0.0095, 0.0110, 0.0056), 0.007)                                           # chin
    B((0, 0.1250, -0.0040), (0.0082, 0.0068, 0.0064), 0.0035)                                         # a small nose
    for s in (-1, 1):
        B((0.0205 * s, 0.040, -0.0105), (0.0200, 0.034, 0.0210), 0.016)                               # cheeks
        B((0.0092 * s, 0.1070, -0.0128), (0.0125, 0.0170, 0.0104), 0.008, S.turn("Z", 16 * s))        # the whisker pads
        e = EYE * (s, 1, 1)
        B(e - LOOK * (s, 1, 1) * 0.0022, (EYE_R + 0.0022,) * 3, 0.012)
        B(e + LOOK * (s, 1, 1) * 0.0058, (0.0062, 0.0066, 0.0054), 0.0022, None, cut=True)
        L((0.0040 * s, 0.1310, -0.0052), (0.0074 * s, 0.1282, -0.0036), 0.0016, 0.0010, 0.0012, cut=True)     # nostrils
        pts = [(0.0006 * s, 0.1230, -0.0212), (0.0072 * s, 0.1190, -0.0226), (0.0135 * s, 0.1040, -0.0230), (0.0180 * s, 0.0850, -0.0205)]
        for a, b in zip(pts, pts[1:]):
            L(a, b, 0.0010, 0.0010, 0.0018, cut=True)                                                 # mouth
    B((0, 0.0980, -0.0226), (0.0160, 0.0250, 0.0015), 0.001, cut=True)                                # it opens: the jaw is parted from the rest within


# ---------------------------------------------------------------- the dry coat's colours

def tint(p, n):
    """Dark chocolate, hardly paler below; near black on feet and tail; white under the chin, and flecks of it on throat and breast."""
    y, up = p[:, 1], n[:, 2]
    big = np.array([noise.fractal(Vector((v[0] * 26, v[1] * 14, v[2] * 26)), 1.0, 2.0, 3) for v in p])
    on = lambda c, col, m: mix(c, col, np.clip(m, 0, 1)[:, None])  # noqa: E731
    c = on(np.tile(BACK, (len(p), 1)), FLANK, ramp(0.70, -0.10, up + 0.12 * big))
    c = on(c, BELLY, ramp(-0.10, -0.70, up + 0.10 * big))
    legs = onleg(p)
    c = on(c, FOOT * 1.45, legs)
    c = on(c, FOOT, ramp(0.050, 0.028, p[:, 2]))
    for (fy, fz, wide, long, side) in ((0.262, 0.128, 0.0150, 0.026, 0.004), (0.166, 0.092, 0.0120, 0.017, -0.006)):       # throat, breast: ragged, and off to one side
        d = np.sqrt(((p[:, 0] - side) / wide) ** 2 + ((y - fy) / long) ** 2) + 0.55 * big
        c = on(c, WHITE * 0.92, ramp(1.05, 0.75, d) * ramp(-0.35, -0.65, up) * (p[:, 2] < fz + 0.03))
    h, hn = skull(p), n @ R
    a, hy, hz = np.abs(h[:, 0]), h[:, 1], h[:, 2]
    face = np.tile(BACK * 1.10, (len(p), 1))
    face = on(face, FLANK * 1.10, ramp(0.006, -0.012, hz) * ramp(0.10, 0.03, hy))
    face = on(face, FOOT * 1.3, 0.6 * ramp(0.082, 0.112, hy))                                        # darker toward the nose
    low = ramp(-0.0195, -0.0215, hz) * ramp(0.036, 0.052, hy + 0.012 * big)                          # the chin and the lower lip
    face = on(face, WHITE, low * ramp(0.0280, 0.0230, a + 0.006 * big))
    e = np.sqrt((hy - EYE[1]) ** 2 + (hz - EYE[2]) ** 2)
    face = on(face, NOSE * 1.0, ramp(0.0115, 0.0085, e) * ramp(0.014, 0.019, a))
    face = on(face, NOSE, ramp(0.1200, 0.1225, hy) * ramp(-0.0120, -0.0100, hz) * ramp(0.0105, 0.0090, a))
    face = on(face, np.array((0.150, 0.055, 0.048)), ramp(0.0022, 0.0012, np.abs(hz + 0.0226)) * ramp(0.45, 0.8, np.abs(hn[:, 2])) * ramp(0.074, 0.079, hy) * ramp(0.0165, 0.0150, a))
    c = on(c, face, onhead(p))
    t, tl = ontail(p)
    c = on(c, mix(BACK * 0.8, TAIL, ramp(0.05, 0.75, t)[:, None]), tl * ramp(-0.05, 0.12, t))
    return c * (1 + 0.14 * big[:, None])


# ---------------------------------------------------------------- the coat

def comb(p):
    """Which way the hair lies, how long it is, how far apart its locks are: few and broad, for it is a small animal, never seen from very near."""
    N = len(p)
    z = p[:, 2]
    d = np.tile((0.0, -1.0, -0.26), (N, 1))
    ln, gap = np.full(N, 0.0290), np.full(N, 0.0084)
    legs = onleg(p)
    d = mix(d, np.tile((0, -0.25, -1.0), (N, 1)), legs[:, None])
    feet = ramp(0.030, 0.018, z)
    d = mix(d, np.array((0, 1.0, -0.25)), feet[:, None])
    ln, gap = mix(mix(ln, 0.0150, legs), 0.0085, feet), mix(mix(gap, 0.0066, legs), 0.0052, feet)
    t, tl = ontail(p)
    u = np.clip(t, 0, 1)
    d = mix(d, np.tile(unit(TIP - ROOT), (N, 1)), tl[:, None])
    ln, gap = mix(ln, 0.044 + 0.014 * np.sin(np.pi * u ** 0.8), tl), mix(gap, mix(0.0064, 0.0042, u), tl)
    hd, h = onhead(p), skull(p)
    hy = h[:, 1]
    d = mix(d, np.tile(R @ np.array((0, -1.0, -0.10)), (N, 1)), hd[:, None])
    ln, gap = mix(ln, mix(0.0185, 0.0052, ramp(-0.01, 0.095, hy)), hd), mix(gap, mix(0.0060, 0.0037, ramp(0.01, 0.09, hy)), hd)
    e = np.linalg.norm(np.stack([np.abs(h[:, 0]), h[:, 1], h[:, 2]], axis=1) - EYE, axis=1)
    ln = ln * mix(1.0, mix(0.45, 1.0, ramp(0.010, 0.022, e)), hd)
    return d, ln, gap


def locks(f, spots, rng, wet):
    """The otter's locks, those of the tail stood out from it when dry: they are what makes it bushy."""
    P, F, N, c, own = O.locks(f, spots, rng, wet)
    if wet:
        return P, F, N, c, own
    p, n, _, ln, _ = spots
    t, tl = ontail(p)
    puff = 0.34 * ln * tl * ramp(-0.02, 0.14, t) * rng.uniform(0.55, 1.15, len(p))
    share = np.array((0.0, 0.0, 0.42, 0.42, 1.0))
    P = (P.reshape(len(p), 5, 3) + n[:, None] * share[None, :, None] * puff[:, None, None]).reshape(-1, 3)
    P[:, 2] = np.maximum(P[:, 2], 0.001)
    return P, F, N, c, own


O = M.another("otter", M=M, J=J, SECT=SECT, POLL=POLL, R=R, EYE=EYE, LOOK=LOOK, EYE_R=EYE_R, EAR=EAR, ROOT=ROOT, TIP=TIP, WET=WET, TOES=TOES, BACK=BACK, FLANK=FLANK, NOSE=NOSE, SKIN=SKIN,
              onhead=onhead, ontail=ontail, onleg=onleg, tint=tint, comb=comb)


# ---------------------------------------------------------------- ears, claws, whiskers, a gunnel

def ear(s, rng):
    """The otter's, but rounder and a little bigger, standing clear of the fur."""
    P, F, N, c = O.ear(s, rng)
    root = H(*(EAR * (s, 1, 1)))
    return root + (P - root) * 1.15, F, N, c


def claws(w, s):
    lines = []
    for _, _, tip, d in O.digits(w, s):
        a = tip + d * 0.0020 + (0, 0, 0.0022)
        lines.append(([a, a + d * 0.0055 + (0, 0, 0.0006), a + d * 0.0095 + (0, 0, -0.0020)], (0.0017, 0.0012, 0.0003)))
    return tubes(lines, 3, lambda u: mix(np.array((0.060, 0.042, 0.032)), np.array((0.26, 0.21, 0.16)), u))


def whiskers(rng):
    lines = []
    for s in (-1, 1):
        for r in range(3):
            for c in range(4):
                a = H((0.0155 + 0.0016 * c) * s, 0.1165 - 0.0062 * c, -0.0085 - 0.0040 * r)
                d = R @ unit(np.array((s * 0.95, 0.30 - 0.24 * c + rng.normal(0, 0.05), 0.04 - 0.22 * r + rng.normal(0, 0.05))))
                ln = rng.uniform(0.040, 0.056) * (0.75 + 0.10 * c)
                lines.append(([a, a + d * ln * 0.5 + (0, -0.002, -0.0015), a + d * ln + (0, -0.010, -0.011)], (0.00042, 0.00030, 0.00006)))
    return tubes(lines, 3, lambda u: np.array((0.34, 0.27, 0.20)) * (0.8 + 0.3 * u))


def gunnel(path, up0):
    """A crescent gunnel, the eel-like fish under every stone of the shore, 14 cm long: olive gold, barred, pale below; swept along `path`, its head first."""
    q = np.array(path, dtype=float)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))])
    at = lambda v: np.array([np.interp(v, s, q[:, i]) for i in range(3)])  # noqa: E731
    long, rows, m, P, N, c, F = s[-1], 22, 8, [], [], [], []
    for i in range(rows):
        u = i / (rows - 1)
        o = sum(at(u * long + k) for k in (-0.012, 0, 0.012)) / 3
        d = unit(at(u * long + 0.012) - at(u * long - 0.012))
        up = unit(np.array(up0) - d * np.dot(up0, d))
        side = np.cross(d, up)
        high = 0.0135 * min(1, (u + 0.012) / 0.10) ** 0.5 * min(1, (1.04 - u) / 0.45) ** 0.6
        for j in range(m):
            a = C.TAU * j / m
            k = math.sin(a)
            P.append(o + side * high * 0.50 * math.cos(a) + up * high * k)
            N.append(unit(side * math.cos(a) * 2 + up * k))
            col = mix(np.array((0.42, 0.30, 0.12)), np.array((0.150, 0.105, 0.035)), float(ramp(-0.5, 0.5, np.array(k))))
            c.append(col * (0.62 if i % 3 == 0 and k > -0.3 else 1.0) if i else np.array((0.10, 0.07, 0.03)))
    for i in range(rows - 1):
        for j in range(m):
            a, b = i * m + j, i * m + (j + 1) % m
            F += [(a, b, b + m), (a, b + m, a + m)]
    t = F[len(F) // 2]
    if np.dot(np.cross(P[t[1]] - P[t[0]], P[t[2]] - P[t[0]]), N[t[0]]) < 0:
        F = [t[::-1] for t in F]
    return np.array(P), np.array(F), np.array(N), np.array(c)


# ---------------------------------------------------------------- all of it, on its skeleton

def build(rig, names):
    rng = np.random.default_rng(31)
    one = lambda n, name: np.eye(len(names))[np.full(n, names.index(name))]  # noqa: E731
    f = body()
    ob = f.mesh("sculpt", 1e9)
    O.thin(ob, 7600, 1.3)
    P, F = S.points(ob).astype(float), np.array([t.vertices for t in ob.data.loop_triangles])
    n = f.slope(P).astype(float)
    W = O.weigh(f, rig, names, P)
    col = tint(P, n) * 0.88 * O.shaded(f, P, n, (0.004, 0.010, 0.025, 0.05))
    h = skull(P)
    wet = (h[:, 1] > 0.1205) & (h[:, 2] > -0.0115) & (np.abs(h[:, 0]) < 0.0095)
    parts = [(P, F, n, col, W, np.where(wet[F].all(axis=1), 1, 0))]
    for s, t in ((1, "R"), (-1, "L")):
        for a, b, m in ((ear(s, rng), "head", 0), (O.eye(s), "head", 2), (O.lid(s), "lid", 0), (claws("F", s), "fing", 1), (claws("H", s), "toe", 1)):
            parts.append((*a, one(len(a[0]), b if b == "head" else b + t), m))
    a = whiskers(rng)
    parts.append((*a, one(len(a[0]), "head"), 3))
    skin = solid("mink", parts, names, rig, ("hide", "horn", "eyes", "whiskers"))
    # the hair, dry and wet
    tree = kdtree.KDTree(len(P))
    for i, v in enumerate(P):
        tree.insert(v, i)
    tree.balance()
    coats = []
    for name, mat, k, soaked in (("minkCoat", "coat", 1.0, False), ("minkWet", "wet", 1.35, True)):
        spots = O.scatter(ob, f, rng, k)
        LP, LF, LN, LC, _ = locks(f, spots, rng, soaked)
        LW = np.zeros((len(LP), len(names)))                                                           # each point of a lock goes with the hide beneath it, so it bends as that does
        for i, v in enumerate(LP):
            for _, j, dist in tree.find_n(v, 3):
                LW[i] += W[j] / (dist + 0.002)
        coats.append(solid(name, [(LP, LF, LN, LC, LW, 0)], names, rig, (mat,)))
    bpy.data.objects.remove(ob)
    skin.name = "mink"
    # few triangles, for afar: as thick as if it had its hair
    g = body(far=True)
    ob = g.mesh("sculpt2", 1e9)
    O.thin(ob, 1500, 0.35)
    P, F = S.points(ob).astype(float), np.array([t.vertices for t in ob.data.loop_triangles])
    n = g.slope(P).astype(float)
    W = O.weigh(g, rig, names, P)
    c = tint(P, n) * (0.55 + 0.45 * g.openness(P, n, (0.01, 0.025, 0.05))[:, None])
    t, tl = ontail(P)
    P = P + n * (0.0045 * (1 - onhead(P)) * ramp(0.03, 0.06, P[:, 2]) * (1 - tl) + tl * 0.017 * ramp(-0.05, 0.15, t) * ramp(1.06, 0.72, t))[:, None]
    bpy.data.objects.remove(ob)
    parts = [(P, F, n, c, W, 0)]
    for s in (1, -1):
        a = O.few_ear(s)
        root = H(*(EAR * (s, 1, 1)))
        parts.append((root + (a[0] - root) * 1.2, *a[1:], one(len(a[0]), "head"), 0))
    far = solid("minkFar", parts, names, rig, ("hide",))
    y = J["fish"]
    a = gunnel([y + v for v in ((0, 0.126, 0.000), (0.002, 0.045, 0.000), (0.000, -0.020, -0.004), (-0.022, -0.068, -0.008), (-0.064, -0.096, -0.008), (-0.110, -0.088, -0.008), (-0.140, -0.056, -0.008))], (0.25, 0, 1))
    prey = solid("gunnel", [(*a, one(len(a[0]), "fish"), 0)], names, rig, ("fish",))
    a = gunnel([H(*v) for v in ((-0.092, 0.080, -0.070), (-0.062, 0.096, -0.040), (-0.024, 0.103, -0.0265), (0.024, 0.103, -0.0265), (0.066, 0.096, -0.042), (0.104, 0.078, -0.078), (0.122, 0.064, -0.112))], (0, 0.3, 1))
    held = solid("carried", [(*a, one(len(a[0]), "head"), 0)], names, rig, ("fish",))
    return [skin, *coats, far, prey, held]


# ---------------------------------------------------------------- out

def slerped(a, b, k):
    d = float(np.dot(a, b))
    if d < 0:
        b, d = -b, -d
    if d > 0.9999999:
        return unit(a + (b - a) * k)
    w = math.acos(min(d, 1))
    return (a * math.sin((1 - k) * w) + b * math.sin(k * w)) / math.sin(w)


def few_keys(v, turn, slack):
    """Which keys are worth keeping: the rest come out of those between them, to within slack (radians, or metres)."""
    keep, todo = {0, len(v) - 1}, [(0, len(v) - 1)]
    while todo:
        a, b = todo.pop()
        if b - a < 2:
            continue
        k = (np.arange(a + 1, b) - a) / (b - a)
        if turn:
            q = np.array([slerped(v[a], v[b], x) for x in k])
            off = 2 * np.arccos(np.clip(np.abs((q * v[a + 1:b]).sum(1)), 0, 1))
        else:
            off = np.linalg.norm(v[a] + (v[b] - v[a]) * k[:, None] - v[a + 1:b], axis=1)
        i = int(np.argmax(off))
        if off[i] > slack:
            m = a + 1 + i
            keep.add(m)
            todo += [(a, m), (m, b)]
    return sorted(keep)


def lean(path):
    """The file written again without what it can do without: keys that lie between their neighbours, bones that keep still, and the bones' hold in bytes instead of floats."""
    raw = open(path, "rb").read()
    n = struct.unpack("<I", raw[12:16])[0]
    doc, blob = json.loads(raw[20:20 + n]), raw[28 + n:]
    kinds, wide = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}, {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}

    def read(i):
        a, v = doc["accessors"][i], None
        v = doc["bufferViews"][a["bufferView"]]
        k = wide[a["type"]]
        return np.frombuffer(blob, kinds[a["componentType"]], a["count"] * k, v.get("byteOffset", 0) + a.get("byteOffset", 0)).reshape(a["count"], k)
    out, views, accs, seen = bytearray(), [], [], {}

    def write(d, like, target=None, **more):
        key = (d.tobytes(), str(d.dtype), like["type"])
        if key in seen:
            return seen[key]
        while len(out) % 4:
            out.append(0)
        views.append({"buffer": 0, "byteOffset": len(out), "byteLength": d.nbytes, **({"target": target} if target else {})})
        out.extend(d.tobytes())
        a = {"bufferView": len(views) - 1, "componentType": next(k for k, v in kinds.items() if v == d.dtype), "count": len(d), "type": like["type"], **more}
        if "min" in like:
            a["min"], a["max"] = d.min(0).tolist(), d.max(0).tolist()
        accs.append(a)
        seen[key] = len(accs) - 1
        return seen[key]
    keys = [0, 0]
    for m in doc["meshes"]:
        for p in m["primitives"]:
            for k, i in p["attributes"].items():
                a, d = doc["accessors"][i], read(i)
                more = {"normalized": True} if a.get("normalized") else {}
                if k.startswith("WEIGHTS"):
                    w = np.round(d * 255).astype(int)
                    w[np.arange(len(w)), w.argmax(1)] += 255 - w.sum(1)
                    d, more = w.astype(np.uint8), {"normalized": True}
                p["attributes"][k] = write(d, a, 34962, **more)
            p["indices"] = write(read(p["indices"]), doc["accessors"][p["indices"]], 34963)
    for s in doc["skins"]:
        s["inverseBindMatrices"] = write(read(s["inverseBindMatrices"]), doc["accessors"][s["inverseBindMatrices"]])
    for an in doc["animations"]:
        chans, sams = [], []
        for c in an["channels"]:
            s, what = an["samplers"][c["sampler"]], c["target"]["path"]
            t, v = read(s["input"]), read(s["output"]).astype(float)
            node = doc["nodes"][c["target"]["node"]]
            rest = np.array(node.get(what, {"rotation": (0, 0, 0, 1), "translation": (0, 0, 0), "scale": (1, 1, 1)}[what]))
            keys[0] += len(v)
            same = np.abs(v - rest).max() if what != "rotation" else min(np.abs(v - rest).max(), np.abs(v + rest).max())
            if same < 1e-5:
                continue                                                                              # it stays as it is at rest
            keep = few_keys(v, what == "rotation", 0.0012 if what == "rotation" else 0.00004) if s["interpolation"] == "LINEAR" else list(range(len(v)))
            keys[1] += len(keep)
            sams.append({"input": write(t[keep], doc["accessors"][s["input"]]), "output": write(v[keep].astype(np.float32), doc["accessors"][s["output"]]), "interpolation": s["interpolation"]})
            chans.append({"sampler": len(sams) - 1, "target": c["target"]})
        an["channels"], an["samplers"] = chans, sams
    while len(out) % 4:
        out.append(0)
    doc["bufferViews"], doc["accessors"], doc["buffers"] = views, accs, [{"byteLength": len(out)}]
    js = json.dumps(doc, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    with open(path, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, 28 + len(js) + len(out)) + struct.pack("<I4s", len(js), b"JSON") + js + struct.pack("<I4s", len(out), b"BIN\0") + out)
    print(f"leaner: {len(raw) // 1024} → {os.path.getsize(path) // 1024} KB; {keys[0]} → {keys[1]} keys")


class Shrunk:
    """The poser, its shifts brought down to life size."""

    def __init__(self, poser):
        self.p = poser

    worst = property(lambda s: s.p.worst, lambda s, v: setattr(s.p, "worst", v))

    def clips(self):
        for n, k, fn in self.p.clips():
            yield n, k, lambda u, fn=fn: (lambda t, s: (t, s * M.SCALE))(*fn(u))


def shrink(obs, rig):
    m = Matrix.Scale(M.SCALE, 4)
    for o in obs:
        o.data.transform(m)
    rig.data.transform(m)


def export(obs, rig, lengths):
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs + [rig]:
        o.hide_set(False)
        o.select_set(True)
    bpy.context.view_layer.objects.active = rig
    path = os.path.join(C.MODEL_OUT, "mink.glb")
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format="GLB", export_yup=True, export_texcoords=False,
                              export_normals=True, export_materials="EXPORT", export_vertex_color="ACTIVE", export_animations=True,
                              export_animation_mode="ACTIONS", export_force_sampling=True, export_def_bones=False, export_skins=True)
    lean(path)
    k = M.SCALE
    ends = {n: {"on": round(e["on"] * k, 4), "up": round(e["up"] * k, 4), "down": e["down"]} for n, e in M.ENDS.items()}
    with open(os.path.join(C.MODEL_OUT, "mink.json"), "w") as f:
        json.dump({"wet": WET, "bank": M.BANK * k, "sizes": {"male": 1, "female": FEMALE}, "shows": {"gunnel": ["eat"], "carried": ["carry"]}, "ends": ends,
                   "clips": {n: {"seconds": round(t, 4), "speed": round(M.SPEEDS.get(n, 0) * k * (M.GAITS[n]["T"] / t if n in M.GAITS else 1), 3), **({"once": True} if n in M.ONCE else {}),
                   **({"afloat": True} if n in M.AFLOAT else {})} for n, t in lengths.items()}}, f, indent=1)


VIEWS = {**O.VIEWS, "s": ((3.6, 0.0, 0.34), (0, 0.0, 0.15), 108), "q": ((1.9, 2.6, 0.95), (0, 0.0, 0.11), 130), "h": ((2.2, 2.6, 0.7), (0, 0.0, 0.26), 100), "a": ((0.01, 0.0, 4.0), (0, 0.0, 0.1), 120), "face": ((0.40, 1.18, 0.30), (0, 0.435, 0.178), 120), "profile": ((1.0, 0.46, 0.22), (0, 0.44, 0.172), 120), "straight": ((0, 1.35, 0.21), (0, 0.44, 0.17), 120), "chin": ((0.35, 1.10, -0.10), (0, 0.42, 0.16), 120)}


if __name__ == "__main__":
    C.reset()
    out = os.environ.get("MINK_PREVIEW", "")
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    want = [a for a in args if a in VIEWS] or ["side", "three", "face", "profile"]
    t = time.time()
    if "clay" in args:
        ob = body("far" in args).mesh("clay", 1e9)
        ob.data.shade_smooth()
        print("sculpted", round(time.time() - t, 1), "s")
        sc, cam = stage((760, 560), 12)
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
        sc, cam = stage((760, 560), 20)
        few, wet = "far" in args, "wet" in args
        if wet:                                                                                        # the hide, darkened as the game would
            tree = bpy.data.materials["hide"].node_tree
            b = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
            source = b.inputs["Base Color"].links[0].from_socket
            mul = tree.nodes.new("ShaderNodeMix")
            mul.data_type, mul.blend_type = "RGBA", "MULTIPLY"
            mul.inputs[0].default_value, mul.inputs[7].default_value = 1.0, (WET, WET, WET, 1)
            tree.links.new(source, mul.inputs[6])
            tree.links.new(mul.outputs[2], b.inputs["Base Color"])
            b.inputs["Roughness"].default_value = 0.4
        for o, on in zip(obs, (not few, not few and not wet, not few and wet, few, False, False)):
            o.hide_render = not on
        moments = [a for a in args if ":" in a]
        if not moments:
            for v in want:
                shoot(sc, cam, f"{out}/look_{v}.png", *VIEWS[v])
        clips = {n: fn for n, _, fn in poser.clips()}
        for i, a in enumerate(moments):
            clip, u, v = a.split(":")
            poser.worst = 0
            M.put(rig, *(getattr(poser, clip) if clip in M.ONCE else clips[clip])(float(u)))
            obs[4].hide_render, obs[5].hide_render = clip != "eat", clip != "carry"
            bpy.data.objects["floor"].hide_render = clip in M.AFLOAT or clip in ("enter", "out")
            shoot(sc, cam, f"{out}/pose_{i:02d}.png", *VIEWS[v])
            print(a, "reach", round(poser.worst, 2))
        sys.exit()
    shrink(obs, rig)
    lengths = M.animate(rig, Shrunk(poser))
    export(obs, rig, lengths)
    print("done", round(time.time() - t, 1), "s")
