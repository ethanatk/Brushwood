"""A northern sea otter (Enhydra lutris kenyoni), sculpted life size, furred dry and wet, with flippers behind, a pup and its food, and rigged.

    blender -b --factory-startup -P blender/sea_otter.py     (add  -- clay  for pictures of the bare sculpt, -- look  for the finished animal, each followed by names of
                                                              views, or  -- look crack:0.3:side …  for moments of its clips; "wet", "far" or "old" for those; in $SEAOTTER_PREVIEW)

Writes assets/models/seaotter.glb and seaotter.json. Facing +Y here, which is -Z (three.js "forward") once exported. A male: 1.36 m from nose to tail. A female is the same
animal at seaotter.json's sizes.female.
Meshes, all on the same bones: "seaotter" (hide, claws, eyes, whiskers), "seaotterCoat" (its hair, dry), "seaotterWet" (the same hair wet: in dark points; show one or the
other, and with it multiply the material "hide" by WET), "seaotterFar" (all of it in few triangles), "pup" (on its mother's chest) and what it eats: "urchin", "clam" and
"stone". seaotter.json's "shows" says in which clips each belongs. Everything is coloured by COLOR_0: an animal in its prime, its head brown. _HOARY holds the same points'
colours for an old one, its head and neck nearly white: mix the two for all those between. How it moves: sea_otter_moves.py.

It grows out of the river otter (otter.py): this file takes a copy of that one, refitted with these measures, for whatever is done the same way in both.
What makes it a sea otter and not a big river otter: three or four times the weight; a barrel of a body, no neck to speak of; a big round blunt head, paler than the rest, with
a wide nose and a thick drooping moustache; forepaws like mittens; hind feet that are flippers, the outer toe the longest; a short flat tail, as wide at the end as at the root.
"""
import json
import math
import os
import sys
import time

import bpy
import numpy as np
from mathutils import Vector, kdtree, noise
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402
import sculpt as S  # noqa: E402
from squirrel import tubes  # noqa: E402
from bigfoot import mix, ramp, shoot, stage, unit  # noqa: E402
from deer import faced, painted, solid  # noqa: E402
import sea_otter_moves as M  # noqa: E402

VOX = 0.0024
J, SECT = M.J, M.SECT
POLL = J["head"]
R = S.turn("X", M.NOD)                                      # the head's own axes: +Y along the face to the nose, +Z out of the forehead
EYE, LOOK, EYE_R = M.EYE, M.LOOK, 0.0092
EAR = np.array((0.0690, 0.0330, 0.0060))
ROOT, TIP = J["tail"], J["tailTip"]
WET = 0.50                                                  # how dark its hide goes, wet
FEMALE = 0.90                                               # her size against his
MOUTH = -0.0335                                             # how high the slit of the mouth is, in the head's axes
MATS = (("hide", 0.9), ("coat", 0.85), ("wet", 0.42), ("horn", 0.45), ("eyes", 0.05), ("whiskers", 0.5), ("prey", 0.55))
# the toes: (way it points, how long) from the inner to the outer, how far apart, how thick. Behind, the outer is the longest
TOES = {"F": (((-26, 0.026), (-12, 0.033), (0, 0.036), (12, 0.034), (26, 0.028)), 0.0118, 0.0092),
        "H": (((-15, 0.074), (-7, 0.092), (2, 0.108), (11, 0.122), (20, 0.134)), 0.0148, 0.0080)}
# colour (linear)
BACK, FLANK, BELLY = (np.array(c) for c in ((0.034, 0.0210, 0.0145), (0.048, 0.0310, 0.0215), (0.059, 0.0395, 0.0280)))
HEAD, FACE, CROWN = (np.array(c) for c in ((0.240, 0.175, 0.118), (0.330, 0.255, 0.180), (0.150, 0.104, 0.068)))              # in its prime
HOAR, HOARY_CROWN = np.array((0.450, 0.385, 0.295)), np.array((0.320, 0.262, 0.190))                                          # old
FOOT, NOSE, SKIN = np.array((0.030, 0.0200, 0.0150)), np.array((0.016, 0.013, 0.012)), np.array((0.050, 0.036, 0.031))


def H(x, y, z):
    return POLL + R @ np.array((x, y, z), dtype=float)


def skull(p):
    return (np.asarray(p) - POLL) @ R


def onhead(p):
    h = skull(p)
    return ramp(-0.030, 0.045, h[:, 1] - 0.25 * h[:, 2]) * ramp(-0.125, -0.090, h[:, 2])


def ontail(p):
    """How far along the tail (0..1), and 1 on it, 0 on the body."""
    d = TIP - ROOT
    t = ((p - ROOT) @ d) / (d @ d)
    off = np.linalg.norm(p - ROOT - np.clip(t, 0, 1)[:, None] * d, axis=1)
    return t, ramp(-0.10, 0.16, t) * ramp(0.095, 0.072, off - 0.012 * ramp(0.1, -0.1, t))


def onleg(p):
    """1 on the legs below the body, 0 on the body."""
    return ramp(0.064, 0.050, p[:, 2] - 0.048 * ramp(0.055, 0.095, np.abs(p[:, 0])))


# ---------------------------------------------------------------- the sculpt

def body(far=False):
    f = S.Field((-0.19, -0.84, -0.004), (0.19, 0.60, 0.385), VOX * (1.5 if far else 1))
    ys = np.array([s[0] for s in SECT])
    fy = np.linspace(ys[0], ys[-1], 240)
    fr = [np.array([M.along(y, i) for y in fy]) for i in (1, 2, 3)]

    def tube(x, y, z):
        yy = np.clip(y, ys[0], ys[-1])
        w, h, c = (np.interp(yy, fy, r).astype(np.float32) for r in fr)
        d = (np.sqrt((x / w) ** 2 + ((z - c) / h) ** 2) - 1) * np.minimum(w, h)
        past = np.maximum(np.maximum(ys[0] - y, y - ys[-1]), 0)
        return np.where(past > 0, np.sqrt(np.maximum(d, 0) ** 2 + past ** 2), d).astype(np.float32)
    f._blend((-0.14, ys[0], 0.08), (0.14, ys[-1], 0.37), tube, 0.04, False)
    B, L = f.ball, f.limb
    for s in (-1, 1):
        q = {k: np.array((v[0] * s, v[1], v[2])) for k, v in J.items()}
        P = lambda *p: np.array((p[0] * s, p[1], p[2]))  # noqa: E731
        # foreleg: short, most of it in the loose skin of the breast, ending in a mitten
        B(P(0.068, 0.190, 0.210), (0.050, 0.070, 0.066), 0.05, S.turn("X", -18))
        L(q["shoulder"] + (-0.006 * s, -0.008, 0), q["elbow"] + (-0.004 * s, 0.004, 0), 0.046, 0.036, 0.050)
        L(q["elbow"] + (-0.004 * s, 0.004, 0), q["wrist"] + (0, 0, 0.006), 0.0335, 0.0215, 0.030)
        L(q["wrist"], q["ballF"] + (0, -0.004, 0.006), 0.0215, 0.0200, 0.012)
        B(q["ballF"] + (0, 0.002, 0.004), (0.0330, 0.0240, 0.0150), 0.014)
        # hind leg: a heavy thigh inside the flank, a short shank, a flipper
        B(P(0.072, -0.370, 0.185), (0.050, 0.090, 0.078), 0.05, S.turn("X", 24))
        L(q["hip"] + (0.008 * s, 0.010, -0.004), q["knee"] + (-0.020 * s, -0.012, 0.004), 0.058, 0.044, 0.050)
        L(q["knee"] + (-0.020 * s, -0.016, 0.002), q["ankle"] + (0, 0.004, 0.008), 0.0420, 0.0235, 0.040)
        L(q["ankle"] + (0, 0, 0.001), q["ballH"] + (0, -0.006, 0.0060), 0.0225, 0.0180, 0.016)
        B(q["ankle"] + (0, -0.006, -0.014), (0.0190, 0.0210, 0.0210), 0.012)                          # heel
        B(q["ballH"] + (0, 0.000, 0.002), (0.0430, 0.0300, 0.0125), 0.016)
        for w in "FH":
            r = TOES[w][2]
            toes = list(O.digits(w, s))
            for a, b, c, _ in toes:
                L(a, b, r * 1.10, r, 0.008)
                L(b, c, r, r * 0.80, 0.006)
            for (a, b, c, _), (a2, b2, c2, _) in zip(toes, toes[1:]):                                 # the web, furred as the rest is, out to the ends of the toes
                for u, v, ra in ((a, b, 0.0050), (b, c, 0.0044)):
                    v2 = {id(a): a2, id(b): b2}[id(u)], {id(b): b2, id(c): c2}[id(v)]
                    for k in ((0.33, 0.67) if w == "H" else (0.5,)):
                        L(mix(u, v2[0], k), mix(u, v2[0], k) + (mix(v, v2[1], k) - mix(u, v2[0], k)) * (0.97 if u is b else 1.0), ra, ra * 0.86, 0.0075)
    head(f)
    z = f._part((-9, -9, -9), (9, 9, 9))[1][2]
    f.d = np.maximum(f.d, -(z - 0.0004) * np.ones_like(f.d))
    return f


def head(f):
    B = lambda c, r, m=0.02, turn=None, cut=False: f.ball(H(*c), r, m, R @ (turn if turn is not None else np.eye(3)), cut=cut)  # noqa: E731
    L = lambda a, b, ra, rb, m=0.015, cut=False: f.limb(H(*a), H(*b), ra, rb, m, cut=cut)  # noqa: E731
    B((0, 0.040, 0.002), (0.0730, 0.078, 0.0590), 0.045)                                              # a broad round skull
    B((0, 0.094, 0.004), (0.0590, 0.052, 0.0430), 0.030)                                              # brow
    L((0, 0.104, -0.012), (0, 0.130, -0.017), 0.0430, 0.0370, 0.024)                                  # a short blunt face
    L((0, 0.096, 0.0200), (0, 0.146, 0.0040), 0.0240, 0.0165, 0.022)                                  # its bridge
    L((0, 0.030, -0.034), (0, 0.120, -0.0400), 0.0480, 0.0250, 0.028)                                 # a deep jaw, for crushing shells
    B((0, 0.134, -0.0430), (0.0215, 0.0165, 0.0105), 0.011)                                           # chin
    B((0, 0.1590, 0.0010), (0.0195, 0.0105, 0.0125), 0.0055)                                          # the wide nose
    for s in (-1, 1):
        B((0.0430 * s, 0.060, -0.0200), (0.0370, 0.054, 0.0390), 0.026)                               # cheeks
        B((0.0215 * s, 0.1375, -0.0165), (0.0275, 0.0255, 0.0215), 0.013, S.turn("Z", 14 * s))        # the pads of its moustache, very full
        e = EYE * (s, 1, 1)
        B(e - LOOK * (s, 1, 1) * 0.0030, (EYE_R + 0.0034,) * 3, 0.020)
        B(e + LOOK * (s, 1, 1) * 0.0076, (0.0080, 0.0085, 0.0070), 0.0028, None, cut=True)
        L((0.0075 * s, 0.1685, -0.0005), (0.0145 * s, 0.1640, 0.0030), 0.0032, 0.0020, 0.0020, cut=True)      # nostrils
        pts = [(0.0010 * s, 0.1580, -0.0300), (0.0140 * s, 0.1530, -0.0335), (0.0270 * s, 0.1350, -0.0345), (0.0350 * s, 0.1100, -0.0300)]
        for a, b in zip(pts, pts[1:]):
            L(a, b, 0.0016, 0.0016, 0.0028, cut=True)                                                 # mouth
    B((0, 0.1220, MOUTH), (0.0300, 0.0360, 0.0022), 0.0014, cut=True)                                 # it opens: the jaw is parted from the rest within
    L((0, 0.1680, -0.0090), (0, 0.1610, -0.0290), 0.0015, 0.0015, 0.0028, cut=True)                   # the split lip


# ---------------------------------------------------------------- colour

def tint(p, n, old=False):
    """The dry coat's colour at p, where the hide faces n. The pale of the head runs down on to the throat, breast and shoulders."""
    y, z, up = p[:, 1], p[:, 2], n[:, 2]
    big = np.array([noise.fractal(Vector((v[0] * 17, v[1] * 9, v[2] * 17)), 1.0, 2.0, 3) for v in p])
    on = lambda c, col, m: mix(c, col, np.clip(m, 0, 1)[:, None])  # noqa: E731
    c = on(np.tile(BACK, (len(p), 1)), FLANK, ramp(0.75, -0.10, up + 0.12 * big))
    c = on(c, BELLY, 0.8 * ramp(0.0, -0.7, up + 0.12 * big))
    pale, crown = (HOAR, HOARY_CROWN) if old else (HEAD, CROWN)
    reach = 0.10 if old else 0.0                                                                      # how much farther back it goes on an old one
    under = ramp(0.35, -0.45, up + 0.15 * big)
    c = on(c, pale * (0.80 if old else 0.72), ramp(0.130 - reach, 0.330 - reach * 0.6, y + 0.030 * big) * (0.35 + 0.65 * under) * (1.0 if old else 0.85))
    legs = onleg(p)
    c = on(c, FOOT * 1.35, legs)
    c = on(c, FOOT, ramp(0.060, 0.040, z))
    h, hn = skull(p), n @ R
    a, hy, hz = np.abs(h[:, 0]), h[:, 1], h[:, 2]
    face = np.tile(pale, (len(p), 1))
    face = on(face, crown, ramp(0.012, 0.045, hz + 0.008 * big) * ramp(0.140, 0.095, hy))             # darker over the crown
    face = on(face, HOAR * 1.05 if old else FACE, ramp(0.088, 0.128, hy) * ramp(0.022, 0.004, hz) * ramp(-0.052, -0.040, hz))      # palest on the moustache
    face = on(face, pale * 0.86, ramp(-0.030, -0.048, hz))
    e = np.sqrt((hy - EYE[1]) ** 2 + (hz - EYE[2]) ** 2)
    face = on(face, crown * 0.55, 0.75 * ramp(0.026, 0.014, e) * ramp(0.022, 0.032, a))               # a shadow round the eyes
    face = on(face, NOSE * 1.3, ramp(0.0150, 0.0110, e) * ramp(0.026, 0.034, a))
    face = on(face, NOSE, ramp(0.1520, 0.1555, hy) * ramp(-0.0135, -0.0105, hz) * ramp(0.0225, 0.0200, a))
    face = on(face, np.array((0.110, 0.045, 0.040)), ramp(0.0036, 0.0020, np.abs(hz - MOUTH)) * ramp(0.45, 0.8, np.abs(hn[:, 2])) * ramp(0.088, 0.096, hy) * ramp(0.0290, 0.0260, a))
    c = on(c, face, onhead(p))
    t, tl = ontail(p)
    c = on(c, mix(BACK, FOOT, 0.4), tl * ramp(-0.05, 0.15, t))
    return c * (1 + 0.14 * big[:, None])


# ---------------------------------------------------------------- the coat

def comb(p):
    """Which way the hair lies, how long it is, how far apart its locks are."""
    N, z = len(p), p[:, 2]
    d = np.tile((0.0, -1.0, -0.16), (N, 1))
    ln, gap = np.full(N, 0.0310), np.full(N, 0.0096)
    legs, feet = onleg(p), ramp(0.050, 0.032, z)
    d = mix(mix(d, np.tile((0, -0.25, -1.0), (N, 1)), legs[:, None]), np.array((0, 1.0, -0.25)), feet[:, None])
    ln, gap = mix(mix(ln, 0.0190, legs), 0.0100, feet), mix(mix(gap, 0.0084, legs), 0.0070, feet)
    t, tl = ontail(p)
    d = mix(d, np.tile(unit(TIP - ROOT), (N, 1)), tl[:, None])
    ln, gap = mix(ln, 0.0200, tl), mix(gap, 0.0080, tl)
    hd, h = onhead(p), skull(p)
    hy = h[:, 1]
    d = mix(d, np.tile(R @ np.array((0, -1.0, -0.10)), (N, 1)), hd[:, None])
    ln, gap = mix(ln, mix(0.0270, 0.0080, ramp(0.01, 0.135, hy)), hd), mix(gap, mix(0.0078, 0.0046, ramp(0.03, 0.125, hy)), hd)
    e = np.linalg.norm(np.stack([np.abs(h[:, 0]), hy, h[:, 2]], axis=1) - EYE, axis=1)
    return d, ln * mix(1.0, mix(0.42, 1.0, ramp(0.013, 0.030, e)), hd), gap


def scatter(ob, f, rng, k=1.0, many=260000, bald=None, lie=comb, tight=None):
    """Where locks grow; k: how much farther apart than `lie` says; bald: where none do."""
    Q, T = S.points(ob), np.array([t.vertices for t in ob.data.loop_triangles])
    A, B, D = Q[T[:, 0]], Q[T[:, 1]], Q[T[:, 2]]
    area = np.linalg.norm(np.cross(B - A, D - A), axis=1) / 2
    n = int(area.sum() * many)
    i = rng.choice(len(T), n, p=area / area.sum())
    a, b = np.sqrt(rng.random(n))[:, None], rng.random(n)[:, None]
    p = A[i] * (1 - a) + B[i] * (a * (1 - b)) + D[i] * (a * b)
    m = f.slope(p)
    if bald is not None:
        keep = ~bald(p, m)
        p, m = p[keep], m[keep]
    d, ln, gap = lie(p)
    gap = gap * (mix(k, 1 + 0.35 * (k - 1), tight(p)) if tight else k)
    size, seen, keep = float(gap.max()) * 1.001, {}, []
    for j, (c, q) in enumerate(zip(np.floor(p / size).astype(int).tolist(), p.tolist())):
        g2 = gap[j] ** 2
        if all((q[0] - r[0]) ** 2 + (q[1] - r[1]) ** 2 + (q[2] - r[2]) ** 2 > g2
               for dx in (-1, 0, 1) for dy in (-1, 0, 1) for dz in (-1, 0, 1)
               for r in seen.get((c[0] + dx, c[1] + dy, c[2] + dz), ())):
            seen.setdefault(tuple(c), []).append(q)
            keep.append(j)
    return p[keep], m[keep].astype(float), d[keep], ln[keep], gap[keep]


def bare(p, m):
    """Nose, lips, eyes and the pads of the forepaws; everything else is furred, the flippers too."""
    h, hd = skull(p), onhead(p) > 0.5
    e = np.linalg.norm(np.stack([np.abs(h[:, 0]), h[:, 1], h[:, 2]], axis=1) - EYE, axis=1)
    pads = (p[:, 2] < 0.014) & (m[:, 2] < 0.1) & (p[:, 1] > 0.1)
    edge = (p[:, 2] < 0.022) & (p[:, 1] < 0) & (np.abs(m[:, 2]) < 0.55)                                # (nor along the rim of a flipper)
    return pads | edge | (hd & ((h[:, 1] > 0.1515) & (np.abs(h[:, 0]) < 0.024) | (e < EYE_R + 0.0030))) | (hd & (np.abs(h[:, 2] - MOUTH) < 0.0036) & (h[:, 1] > 0.092))


def silvered(LP, LC, own, spots, rng, wet):
    """The long guard hairs are tipped with silver, more of them on some spots than on others."""
    k = LC.shape[0] // len(spots[0])
    some = np.array([noise.noise(Vector(v) * 13.0) for v in spots[0]])
    on = np.clip(rng.random(len(some)) * 1.3 - 0.75 + 0.5 * some, 0, 0.5) * (1 - onhead(spots[0])) * (1 - onleg(spots[0])) * (0.35 if wet else 1.0)
    tip = np.zeros(k)
    tip[-1], tip[-3:-1] = 1.0, 0.35
    m = (on[:, None] * tip[None]).reshape(-1, 1)
    return LC * (1 - m) + np.array((0.27, 0.235, 0.19)) * m


# ---------------------------------------------------------------- whiskers, claws

def whiskers(rng):
    """The moustache: thick, pale, long, thrown forward and out and drooping at the ends; a few over the eyes."""
    lines = []
    for s in (-1, 1):
        for r in range(5):
            for c in range(7):
                a = H((0.0290 + 0.0026 * c) * s, 0.1555 - 0.0062 * c, -0.0045 - 0.0052 * r)
                d = R @ unit(np.array((s * 0.95, 0.42 - 0.17 * c + rng.normal(0, 0.05), -0.04 - 0.22 * r + rng.normal(0, 0.05))))
                ln = rng.uniform(0.058, 0.080) * (0.72 + 0.08 * c)
                lines.append(([a, a + d * ln * 0.5 + (0, -0.002, -0.004), a + d * ln + (0, -0.010, -0.024)], (0.00085, 0.00066, 0.00012)))
        for i in range(4):
            a = H((0.0400 + 0.003 * i) * s, 0.120 - 0.005 * i, 0.0340)
            lines.append(([a, a + R @ np.array((0.012 * s, 0.004 - 0.005 * i, 0.012)), a + R @ np.array((0.028 * s, -0.002 - 0.010 * i, 0.017))], (0.00060, 0.00045, 0.0001)))
    return tubes(lines, 3, lambda u: np.array((0.62, 0.56, 0.46)) * (0.75 + 0.35 * u))


def claws(s):
    lines = []
    for _, _, tip, d in O.digits("F", s):
        a = tip + d * 0.0045 + (0, 0, 0.0020)
        lines.append(([a, a + d * 0.0045 + (0, 0, 0.0004), a + d * 0.0080 + (0, 0, -0.0022)], (0.0024, 0.0018, 0.0003)))
    return tubes(lines, 5, lambda u: mix(np.array((0.050, 0.036, 0.028)), np.array((0.18, 0.14, 0.10)), u))


# the river otter's file, all to ourselves, with this animal's measures: its trunk's joining to the bones, locks, ears, eyes and lids serve here as they are
O = M.refit("otter", M=M, J=J, SECT=SECT, POLL=POLL, R=R, EYE=EYE, LOOK=LOOK, EYE_R=EYE_R, EAR=EAR, ROOT=ROOT, TIP=TIP, WET=WET, TOES=TOES, BACK=CROWN * 0.75, FLANK=HEAD * 0.8,
            NOSE=NOSE, SKIN=SKIN, H=H, skull=skull, onhead=onhead, ontail=ontail, onleg=onleg, tint=tint)


# ---------------------------------------------------------------- its hold on the skeleton

def weigh(f, rig, names, P):
    soft = [n for n in names if n in M.SPINE[:-1] or n.startswith(("scap", "hum", "fore", "fem", "tib"))]
    for b in rig.data.bones:
        b.use_deform = b.name in soft
    Q, H_ = O.heat(f, rig, names)
    for b in rig.data.bones:
        b.use_deform = True
    tree = kdtree.KDTree(len(Q))
    for i, v in enumerate(Q):
        tree.insert(v, i)
    tree.balance()
    W = np.zeros((len(P), len(names)))
    for i, v in enumerate(P):
        for _, k, dist in tree.find_n(v, 8):
            W[i] += H_[k] / (dist + 0.006) ** 2
    W /= W.sum(1, keepdims=True)
    ix = {n: i for i, n in enumerate(names)}
    for t, s in (("R", 1), ("L", -1)):
        far = ramp(0.006, -0.006, P[:, 0] * s)
        for n in names:
            if n.endswith(t) and n != "root":
                W[:, ix[n]] *= 1 - far
    W /= np.maximum(W.sum(1, keepdims=True), 1e-6)
    # a leg moves what is on it and close about it, not the whole side of the barrel it is set in
    for t, s in (("R", 1), ("L", -1)):
        for n, a, b, near, wide in (("scap", "scap", "shoulder", 0.030, 0.085), ("hum", "shoulder", "elbow", 0.050, 0.105), ("fore", "elbow", "wrist", 0.045, 0.090),
                                    ("fem", "hip", "knee", 0.060, 0.125), ("tib", "knee", "ankle", 0.050, 0.100)):
            p, q = J[a] * (s, 1, 1), J[b] * (s, 1, 1)
            u = np.clip((P - p) @ (q - p) / ((q - p) @ (q - p)), 0, 1)
            W[:, ix[n + t]] *= ramp(wide, near, np.linalg.norm(P - p - u[:, None] * (q - p), axis=1))
    # what the back holds is shared by how far along it is, each piece running over smoothly into the next
    spine = list(M.SPINE[:-1])
    own = 1 - W[:, [i for n, i in ix.items() if n not in spine]].sum(1)
    mids = np.array([(J[a][1] + J[b][1]) / 2 for a, b in zip(M.SPINE, M.SPINE[1:])])
    y = np.clip(P[:, 1], mids[0], mids[-1])
    k = np.clip(np.searchsorted(mids, y) - 1, 0, len(mids) - 2)
    w = (y - mids[k]) / (mids[k + 1] - mids[k])
    w = w * w * (3 - 2 * w)
    W[:, [ix[n] for n in spine]] = 0
    for i in range(len(P)):
        W[i, ix[spine[k[i]]]] += own[i] * (1 - w[i])
        W[i, ix[spine[k[i] + 1]]] += own[i] * w[i]

    def hold(name, m):
        nonlocal W
        W *= (1 - m)[:, None]
        W[:, ix[name]] += m
    h, hd = skull(P), onhead(P)
    hold("head", hd)
    hold("jaw", hd * ramp(MOUTH + 0.0006, MOUTH - 0.0010, h[:, 2]) * ramp(0.055, 0.105, h[:, 1]))
    for t, s in (("R", 1), ("L", -1)):
        mine = (P[:, 0] * s > 0) * 1.0
        for a, b, two, long in (("wrist", "ballF", ("hand", "fing"), 0.07), ("ankle", "ballH", ("foot", "toe"), 0.19)):
            y1 = J[b][1]
            shank, sole = (unit(np.array((0, *(J[k] - J[a])[1:]))) for k in ("elbow" if a == "wrist" else "knee", b))
            score = (P - J[a]) @ unit(sole - shank)                                                    # past the plane that halves the bend of the joint
            low = mine * ramp(-0.012, 0.012, score) * ramp(0.084, 0.064, P[:, 2] + 0.032 * ramp(0.03, 0.09, P[:, 1] - J[a][1])) * (P[:, 1] > J[a][1] - 0.06) * (P[:, 1] < y1 + long)
            hold(two[0] + t, low)
            hold(two[1] + t, mine * ramp(-0.012, 0.012 if a == "wrist" else 0.050, P[:, 1] - y1 - 0.004) * ramp(0.052, 0.036, P[:, 2]) * (P[:, 1] < y1 + long))
    t, tl = ontail(P)
    return O.tailed(W, names, t, tl)


# ---------------------------------------------------------------- the pup: some weeks old, all fluff

PUP_VOX = 0.0022
LAID = lambda p: np.asarray(p) * (-1.0, 1.0, -1.0) + J["young"]  # noqa: E731   belly to belly under its mother as she stands: on her chest as she lies


def pup_body():
    """Its own axes: +Y its head, +Z its back, the origin in its middle."""
    f = S.Field((-0.13, -0.25, -0.085), (0.13, 0.25, 0.10), PUP_VOX)
    B, L = f.ball, f.limb
    B((0, -0.045, 0.002), (0.056, 0.105, 0.046), 0.03)
    B((0, 0.045, 0.004), (0.050, 0.075, 0.043), 0.03)
    L((0, -0.135, -0.006), (0, -0.215, -0.020), 0.019, 0.011, 0.03)
    c = np.array((0, 0.140, 0.020))
    B(c, (0.046, 0.050, 0.041), 0.022)
    L(c + (0, 0.020, -0.006), c + (0, 0.045, -0.011), 0.029, 0.022, 0.016)
    B(c + (0, 0.066, -0.002), (0.0105, 0.006, 0.0070), 0.003)
    for s in (-1, 1):
        B(c + (0.012 * s, 0.054, -0.013), (0.0150, 0.0140, 0.0115), 0.008)
        B(c + (0.045 * s, 0.006, 0.010), (0.007, 0.010, 0.010), 0.006)
        L((0.040 * s, 0.075, -0.012), (0.064 * s, 0.105, -0.036), 0.018, 0.013, 0.02)
        L((0.038 * s, -0.110, -0.010), (0.062 * s, -0.150, -0.026), 0.024, 0.014, 0.02)
        L((0.062 * s, -0.150, -0.028), (0.076 * s, -0.205, -0.034), 0.013, 0.010, 0.012)
    return f


PUP_EYE = np.array((0.0270, 0.1780, 0.0300))


def pup_tint(p, n):
    c = np.tile((0.360, 0.240, 0.125), (len(p), 1))
    c = mix(c, np.array((0.250, 0.160, 0.085)), (0.6 * ramp(0.1, 0.9, n[:, 2]) * ramp(0.10, 0.02, p[:, 1]))[:, None])
    c = mix(c, np.array((0.460, 0.345, 0.215)), ramp(0.09, 0.15, p[:, 1])[:, None])
    c = mix(c, NOSE, (ramp(0.2010, 0.2030, p[:, 1]) * ramp(0.0135, 0.0115, np.abs(p[:, 0])) * ramp(0.008, 0.011, p[:, 2]))[:, None])
    e = np.linalg.norm(np.abs(p * (1, 0, 0)) + p * (0, 1, 1) - PUP_EYE, axis=1)
    return mix(c, NOSE * 2, ramp(0.0125, 0.0085, e)[:, None])


def pup(rig, names, rng):
    f = pup_body()
    ob = f.mesh("pupbody", 1500)
    ob.data.calc_loop_triangles()
    P, F = S.points(ob).astype(float), np.array([t.vertices for t in ob.data.loop_triangles])
    n = f.slope(P).astype(float)
    hold = lambda y: np.stack([1 - ramp(0.080, 0.125, y), ramp(0.080, 0.125, y)], axis=1) @ np.array([np.eye(len(names))[names.index(b)] for b in ("young", "youngHead")])  # noqa: E731

    def lie(p):
        d = np.tile((0.0, -1.0, 0.10), (len(p), 1))
        hd = ramp(0.10, 0.15, p[:, 1])
        return d, mix(0.024, mix(0.018, 0.007, ramp(0.150, 0.190, p[:, 1])), hd), mix(0.0088, mix(0.0078, 0.0052, ramp(0.150, 0.190, p[:, 1])), hd)
    bald = lambda p, m: (p[:, 1] > 0.2005) | (np.linalg.norm(np.abs(p * (1, 0, 0)) + p * (0, 1, 1) - PUP_EYE, axis=1) < 0.0085)  # noqa: E731
    spots = scatter(ob, f, rng, 1.0, lie=lie, bald=bald)
    p, m, d, ln, gap = spots
    N = len(p)
    t = unit(d + np.array([noise.noise_vector(Vector(v) * 30.0) for v in p]) * 0.6 + rng.normal(0, 0.18, (N, 3)))
    t = unit(t - m * (t * m).sum(1, keepdims=True) * 0.55 + m * 0.42)                                 # it stands off: that is the fluff
    base = pup_tint(p, m) * rng.uniform(0.84, 1.18, N)[:, None]
    ln = ln * rng.uniform(0.75, 1.25, N)
    rows = [(p + t * (ln * u)[:, None], w) for u, w in ((0.0, 0.85), (0.55, 1.0), (1.0, 0.0))]
    LP, LF, LN, LC, _ = O.ribbons(rows, [unit(m + t * 0.2 * u) for u in (0, 1, 2)], gap * 0.75, unit(np.cross(t, m)), [base * k for k in (0.66, 0.98, 1.40)])
    turned = lambda v: np.asarray(v) * (-1.0, 1.0, -1.0)  # noqa: E731
    parts = [(LAID(P), F, turned(n), pup_tint(P, n) * 0.75, hold(P[:, 1]), 0), (LAID(LP), LF, turned(LN), LC, hold(LP[:, 1]), 0)]
    for s in (-1, 1):
        a = O.ball_patch(PUP_EYE * (s, 1, 1), 0.0062, unit(np.array((0.70 * s, 0.62, 0.35))), (0, 20, 40, 65, 95), 10, lambda deg, b: (0.40, 0.45, 0.50) if deg == 40 and 1.0 < b < 2.0 else (0.006, 0.005, 0.004))
        parts.append((LAID(a[0]), a[1], turned(a[2]), a[3], hold(a[0][:, 1]), 1))
    bpy.data.objects.remove(ob)
    return solid("pup", parts, names, rig, ("coat", "eyes"))


# ---------------------------------------------------------------- what it eats, held at M.HELD as if by its paws

def egg(c, r, m, k, shape, colour):
    """A closed lump: rings from pole to pole, pushed about by shape(direction) and coloured by colour(direction)."""
    P, F, Cc = [], [], []
    for i in range(1, k):
        th = math.pi * i / k
        for j in range(m):
            w = C.TAU * j / m
            P.append(np.array((math.sin(th) * math.cos(w), math.sin(th) * math.sin(w), math.cos(th))))
    P += [np.array((0, 0, 1.0)), np.array((0, 0, -1.0))]
    top, low = len(P) - 2, len(P) - 1
    for j in range(m):
        n = (j + 1) % m
        F += [(top, j, n), (low, (k - 2) * m + n, (k - 2) * m + j)]
        for i in range(k - 2):
            F += [(i * m + j, (i + 1) * m + j, (i + 1) * m + n), (i * m + j, (i + 1) * m + n, i * m + n)]
    Cc = [colour(d) for d in P]
    P, F = np.array([c + d * r * shape(d) for d in P]), np.array(F)
    N = np.zeros_like(P)
    x = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    for i in range(3):
        np.add.at(N, F[:, i], x)
    N = unit(N + (P - c) * 1e-9)
    if (N * (P - c)).sum() < 0:
        N, F = -N, F[:, ::-1]
    return P, F, N, np.array(Cc)


def food(rig, names, rng):
    one = lambda n, name: np.eye(len(names))[np.full(n, names.index(name))]  # noqa: E731
    out = []
    # a red sea urchin, small: a flattened ball, bristling
    c, r = M.HELD, np.array((0.030, 0.030, 0.022))
    a = egg(c, r, 14, 8, lambda d: 1.0, lambda d: np.array((0.085, 0.018, 0.024)))
    lines = []
    for i in range(150):
        z = 1 - 2 * (i + 0.5) / 150
        w = i * 2.39996
        d = np.array((math.sqrt(1 - z * z) * math.cos(w), math.sqrt(1 - z * z) * math.sin(w), z))
        g = unit(d / r + rng.normal(0, 6.0, 3))
        b = c + d * r * 0.96
        lines.append(([b, b + g * rng.uniform(0.016, 0.026)], (0.00125, 0.0002)))
    q = tubes(lines, 3, lambda u: mix(np.array((0.135, 0.026, 0.036)), np.array((0.30, 0.075, 0.085)), u))
    out.append(solid("urchin", [(*a, one(len(a[0]), "prey"), 0), (*q, one(len(q[0]), "prey"), 0)], names, rig, ("prey",)))
    # a butter clam: two ribbed shells shut, gray-white and stained
    def ribs(d):
        return 1.0 + 0.018 * math.sin(26 * math.acos(max(min(d[1] * 0.9 + 0.1 * abs(d[2]), 1), -1))) - 0.10 * max(d[1], 0) ** 3
    a = egg(M.HELD, np.array((0.040, 0.031, 0.020)), 24, 14, ribs,
            lambda d: mix(np.array((0.44, 0.41, 0.35)), np.array((0.20, 0.17, 0.13)), 0.5 + 0.5 * noise.noise(Vector((d[0] * 2, d[1] * 9, d[2] * 2)))) * (0.35 if abs(d[2]) < 0.10 else 1.0))
    out.append(solid("clam", [(*a, one(len(a[0]), "prey"), 0)], names, rig, ("prey",)))
    # its stone: flat, beach-worn, gray
    a = egg(J["anvil"] + (0, 0.012, 0.004), np.array((0.066, 0.056, 0.021)), 16, 9, lambda d: 1 + 0.13 * noise.noise(Vector(d) * 1.6 + Vector((3, 1, 7))),
            lambda d: np.array((0.145, 0.145, 0.140)) * (1 + 0.5 * noise.fractal(Vector(d) * 3.0, 1.0, 2.0, 3)))
    out.append(solid("stone", [(*a, one(len(a[0]), "anvil"), 0)], names, rig, ("prey",)))
    return out


# ---------------------------------------------------------------- the whole of it

def hoary(ob, colours):
    """The old one's colours for the same points, as an attribute of its own."""
    a = ob.data.attributes.new("_HOARY", "FLOAT_VECTOR", "POINT")
    a.data.foreach_set("vector", np.clip(np.concatenate(colours), 0, 1).astype(np.float32).ravel())


def beneath(P, F, W, Q):
    """The hold of the hide right beneath each point of the coat, worked out across the triangle it is over: so the hair bends just as the hide does and never sinks into it."""
    tree = BVHTree.FromPolygons(P.tolist(), F.tolist())
    near = [tree.find_nearest(q) for q in Q]
    at, i = np.array([n[0] for n in near]), np.array([n[2] for n in near])
    a, b, c = (P[F[i, k]] for k in range(3))
    n = np.cross(b - a, c - a)
    k = (n * n).sum(1) + 1e-18
    u = (np.cross(c - b, at - b) * n).sum(1) / k
    v = (np.cross(a - c, at - c) * n).sum(1) / k
    w = np.clip(np.stack([u, v, 1 - u - v], axis=1), 0, 1)
    return sum(W[F[i, j]] * w[:, j:j + 1] for j in range(3))


def build(rig, names):
    rng = np.random.default_rng(47)
    one = lambda n, name: np.eye(len(names))[np.full(n, names.index(name))]  # noqa: E731
    f = body()
    ob = f.mesh("sculpt", 1e9)
    O.thin(ob, 13000, 1.1, 0.19)
    P, F = S.points(ob).astype(float), np.array([t.vertices for t in ob.data.loop_triangles])
    n = f.slope(P).astype(float)
    W = weigh(f, rig, names, P)
    shade = 0.88 * O.shaded(f, P, n, (0.005, 0.014, 0.035, 0.07))
    col = [tint(P, n, old) * shade for old in (False, True)]
    h = skull(P)
    wet = (h[:, 1] > 0.1530) & (h[:, 2] > -0.0125) & (np.abs(h[:, 0]) < 0.0215)
    parts, aged = [(P, F, n, col[0], W, np.where(wet[F].all(axis=1), 1, 0))], [col[1]]

    def add(a, w, m, old=None):
        parts.append((*a, w, m))
        aged.append(a[3] if old is None else old)
    for s, t in SIDES:
        O.BACK, O.FLANK = CROWN * 0.75, HEAD * 0.8
        a = ear(s, rng)
        add(a, one(len(a[0]), "head"), 0, np.clip(a[3] * (HOARY_CROWN / CROWN) * 0.8, 0, 1))
        a = O.eye(s)
        add(a, one(len(a[0]), "head"), 2)
        O.BACK = CROWN * 0.55
        a = O.lid(s)
        add(a, one(len(a[0]), "lid" + t), 0, np.clip(a[3] * 1.8, 0, 1))
        a = claws(s)
        add(a, one(len(a[0]), "fing" + t), 1)
    a = whiskers(rng)
    add(a, one(len(a[0]), "head"), 3)
    skin = solid("seaotter", parts, names, rig, ("hide", "horn", "eyes", "whiskers"))
    hoary(skin, aged)
    coats = []
    for name, mat, k, soaked in (("seaotterCoat", "coat", 1.0, False), ("seaotterWet", "wet", 1.42, True)):
        spots = scatter(ob, f, rng, k, bald=bare, tight=onhead)
        keep = rng.bit_generator.state
        both = []
        for old in (False, True):                                                                     # the same locks twice, in the two shades
            rng.bit_generator.state = keep
            O.tint = lambda p, n, old=old: tint(p, n, old)
            LP, LF, LN, LC, own = O.locks(f, spots, rng, soaked)
            both.append(silvered(LP, LC, own, spots, np.random.default_rng(5), soaked))
        coat = solid(name, [(LP, LF, LN, both[0], beneath(P, F, W, LP), 0)], names, rig, (mat,))
        hoary(coat, [both[1]])
        coats.append(coat)
    bpy.data.objects.remove(ob)
    skin.name = "seaotter"
    # few triangles, for afar: as thick as if it had its hair
    g = body(far=True)
    ob = g.mesh("sculpt2", 1e9)
    O.thin(ob, 2300, 0.30, 0.19)
    P, F = S.points(ob).astype(float), np.array([t.vertices for t in ob.data.loop_triangles])
    n = g.slope(P).astype(float)
    W = weigh(g, rig, names, P)
    dim = 0.55 + 0.45 * g.openness(P, n, (0.015, 0.035, 0.07))[:, None]
    parts, aged = [], []
    dim = dim * mix(0.66, 1.0, onhead(P))[:, None]                                                     # (from afar the paint makes everything paler, and it should lie dark on the water)
    c, c2 = tint(P, n) * dim, tint(P, n, True) * dim
    P = P + n * (0.0050 * (1 - onhead(P) * 0.5) * ramp(0.04, 0.08, P[:, 2]))[:, None]
    add((P, F, n, c), W, 0, c2)
    for s in (1, -1):
        r = H(*(EAR * (s, 1, 1)))
        up, o = R @ unit(np.array((0.72 * s, -0.42, 0.56))), R @ unit(np.array((0.62 * s, 0.76, -0.10)))
        side = unit(np.cross(up, o))
        Q = [r - side * 0.010, r + side * 0.010, r + up * 0.014]
        T = faced(Q, 0, o)
        a = (np.array(Q + Q), np.array([T, tuple(3 + i for i in T[::-1])]), np.array([o] * 3 + [-o] * 3), np.array([CROWN * 0.7] * 6))
        add(a, one(6, "head"), 0, np.array([HOARY_CROWN * 0.7] * 6))
    bpy.data.objects.remove(ob)
    far = solid("seaotterFar", parts, names, rig, ("hide",))
    hoary(far, aged)
    return [skin, *coats, far, pup(rig, names, rng), *food(rig, names, rng)]


SIDES = M.SIDES


def ear(s, rng):
    """The otter's, small on this big head: thick, pointed a little, set low and laid back."""
    P, F, N, c = O.ear(s, rng)
    root = H(*(EAR * (s, 1, 1)))
    return root + (P - root) * 1.10, F, N, c


# ---------------------------------------------------------------- out

def export(obs, rig, lengths):
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs + [rig]:
        o.hide_set(False)
        o.select_set(True)
    bpy.context.view_layer.objects.active = rig
    path = os.path.join(C.MODEL_OUT, "seaotter.glb")
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format="GLB", export_yup=True, export_texcoords=False, export_attributes=True,
                              export_normals=True, export_materials="EXPORT", export_vertex_color="ACTIVE", export_animations=True,
                              export_animation_mode="ACTIONS", export_force_sampling=True, export_def_bones=False, export_skins=True)
    clips = {}
    for n, t in lengths.items():
        clips[n] = {"seconds": round(t, 4), "speed": M.SPEEDS.get(n, 0)}
        if n in M.ONCE:
            clips[n]["once"] = True
        if n in M.SHOWS:
            clips[n]["shows"] = M.SHOWS[n]
        if n == "crack":
            clips[n]["blows"] = M.BLOWS
    with open(os.path.join(C.MODEL_OUT, "seaotter.json"), "w") as f:
        json.dump({"wet": WET, "sizes": {"male": 1.0, "female": FEMALE}, **M.WATER, "starts": M.STARTS, "ends": M.ENDS, "clips": clips}, f, indent=1)
    print("wrote seaotter.glb,", os.path.getsize(path) // 1024, "KB")


VIEWS = {"side": ((4.4, -0.12, 0.46), (0, -0.12, 0.17), 85), "three": ((2.3, 3.1, 1.15), (0, -0.05, 0.16), 85), "back": ((-1.9, -3.4, 1.3), (0, -0.15, 0.16), 85), "front": ((0.0, 3.6, 0.50), (0, 0, 0.20), 100),
         "top": ((0.01, -0.12, 4.9), (0, -0.12, 0.1), 85), "face": ((0.60, 1.62, 0.42), (0, 0.50, 0.255), 105), "profile": ((1.45, 0.52, 0.31), (0, 0.49, 0.25), 105), "straight": ((0, 1.85, 0.32), (0, 0.50, 0.25), 105),
         "foot": ((0.95, 0.20, 0.55), (0.10, -0.30, 0.03), 90), "sole": ((0.3, 0.1, -1.2), (0.05, -0.2, 0.05), 60),
         # afloat, z = 0 the surface
         "s": ((4.4, 0.0, 0.42), (0, -0.05, 0.05), 90), "q": ((2.3, -2.7, 1.25), (0, 0.0, 0.03), 85), "h": ((1.7, 2.9, 1.15), (0, 0.02, 0.02), 85), "a": ((0.01, -0.05, 5.0), (0, -0.05, 0), 90),
         "c": ((1.25, -0.85, 0.85), (0, 0.22, 0.06), 80), "e": ((-1.25, -0.95, 0.55), (0, 0.25, 0.08), 80), "w": ((4.9, 0.0, 0.10), (0, 0.0, -0.25), 65), "t": ((2.4, 3.0, 0.45), (0, 0.05, 0.05), 75)}


if __name__ == "__main__":
    C.reset()
    out = os.environ.get("SEAOTTER_PREVIEW", "")
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    want = [a for a in args if a in VIEWS] or ["side", "three", "face", "profile"]
    t = time.time()
    if "clay" in args:
        f = pup_body() if "pup" in args else body("far" in args)
        ob = f.mesh("clay", 1e9)
        ob.data.shade_smooth()
        print("sculpted", round(time.time() - t, 1), "s")
        sc, cam = stage((700, 520), 12)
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
        sc, cam = stage((640, 480), 16)
        few, wet = "far" in args, "wet" in args
        if "old" in args:
            for o in obs[:4]:
                v = np.empty(len(o.data.vertices) * 3, dtype=np.float32)
                o.data.attributes["_HOARY"].data.foreach_get("vector", v)
                o.data.color_attributes["Col"].data.foreach_set("color", np.concatenate([v.reshape(-1, 3), np.ones((len(v) // 3, 1))], axis=1).astype(np.float32).ravel())
        if wet:                                                                                        # the hide, darkened as the game would
            tree = bpy.data.materials["hide"].node_tree
            b = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
            source = b.inputs["Base Color"].links[0].from_socket
            mul = tree.nodes.new("ShaderNodeMix")
            mul.data_type, mul.blend_type = "RGBA", "MULTIPLY"
            mul.inputs[0].default_value, mul.inputs[7].default_value = 1.0, (WET, WET, WET, 1)
            tree.links.new(source, mul.inputs[6])
            tree.links.new(mul.outputs[2], b.inputs["Base Color"])
            b.inputs["Roughness"].default_value = 0.52
        for o, on in zip(obs, (not few, not few and not wet, not few and wet, few, False, False, False, False)):
            o.hide_render = not on
        moments = [a for a in args if ":" in a]
        fl = bpy.data.objects["floor"]
        if not moments:
            for v in want:
                shoot(sc, cam, f"{out}/look_{v}.png", *VIEWS[v])
        else:                                                                                          # the floor is the water's surface, see-through
            m = bpy.data.materials["floor"]
            b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
            b.inputs["Base Color"].default_value = (0.05, 0.13, 0.15, 1)
            b.inputs["Alpha"].default_value = 0.62
            b.inputs["Roughness"].default_value = 0.25
            m.surface_render_method = "BLENDED"
        clips = {n: fn for n, _, fn in poser.clips()}
        for i, a in enumerate(moments):
            clip, u, v = a.split(":")
            poser.worst = 0
            M.put(rig, *(getattr(poser, clip) if clip in M.ONCE else clips[clip])(float(u)))
            for o in obs[4:]:
                o.hide_render = o.name not in M.SHOWS.get(clip, ())
            fl.location.z = 0.6 if clip == "under" else 0
            shoot(sc, cam, f"{out}/pose_{i:02d}.png", *VIEWS[v])
            print(a, "reach", round(poser.worst, 2))
        sys.exit()
    lengths = M.animate(rig, poser)
    export(obs, rig, lengths)
    print("done", round(time.time() - t, 1), "s")
