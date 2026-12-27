"""A North American river otter (Lontra canadensis) in its winter coat, sculpted life size, furred dry and wet, webbed and rigged.

    blender -b --factory-startup -P blender/otter.py     (add  -- clay  for pictures of the bare sculpt, -- look  for the finished animal, each followed by names of
                                                          views, or  -- look lope:0.3:side …  for moments of its clips; "wet" or "far" for those; in $OTTER_PREVIEW)

Writes assets/models/otter.glb and otter.json. Facing +Y here, which is -Z (three.js "forward") once exported. 1.15 m from nose to tail, 0.23 m at the shoulder.
Meshes, all on the same bones: "otter" (hide, webs, claws, eyes, whiskers), "otterCoat" (its hair, dry), "otterWet" (the same hair wet: in dark spikes; show one or the
other, and with it multiply the material "hide" by WET), "otterFar" (all of it in few triangles) and "fish" (show it only in the clip "eat"). Everything is coloured by
COLOR_0. How it moves: otter_moves.py.

What makes it this otter and not a sea otter or a mink: a long low body, broadest at the hips; a neck as wide as the head; a tail a third of its length, as thick as a leg
where it begins and tapering to a point; a broad flat head, small ears low on it, small eyes well forward, a big bare nose; heavy whiskers; five webbed toes to each
foot; dark brown, grayer and paler on muzzle, throat and breast.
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
from squirrel import tubes  # noqa: E402
from bigfoot import mix, ramp, shoot, stage, unit  # noqa: E402
from deer import faced, heat, painted, solid  # noqa: E402
import otter_moves as M  # noqa: E402

VOX = 0.0019
J, SECT = M.J, M.SECT
POLL = J["head"]
R = S.turn("X", M.NOD)                                      # the head's own axes: +Y along the face to the nose, +Z out of the forehead
EYE, LOOK, EYE_R = M.EYE, M.LOOK, 0.0074
EAR = np.array((0.0465, 0.0170, 0.0070))
ROOT, TIP = J["tail"], J["tailTip"]
WET = 0.46                                                  # how dark its hide goes, wet
MATS = (("hide", 0.85), ("coat", 0.8), ("wet", 0.40), ("horn", 0.45), ("eyes", 0.05), ("whiskers", 0.5), ("fish", 0.35))


def H(x, y, z):
    return POLL + R @ np.array((x, y, z), dtype=float)


def skull(p):
    return (np.asarray(p) - POLL) @ R


def onhead(p):
    h = skull(p)
    return ramp(-0.022, 0.030, h[:, 1] - 0.25 * h[:, 2]) * ramp(-0.085, -0.060, h[:, 2])


def ontail(p):
    """How far along the tail (0..1), and 1 on it, 0 on the body."""
    d = TIP - ROOT
    t = ((p - ROOT) @ d) / (d @ d)
    off = np.linalg.norm(p - ROOT - np.clip(t, 0, 1)[:, None] * d, axis=1)
    return t, ramp(-0.10, 0.10, t) * ramp(0.078, 0.060, off - 0.012 * ramp(0.1, -0.1, t))


def onleg(p):
    """1 on the legs below the body, 0 on the body."""
    return ramp(0.070, 0.054, p[:, 2] - 0.030 * ramp(0.055, 0.080, np.abs(p[:, 0])))


# ---------------------------------------------------------------- the sculpt

TOES = {"F": (((-34, 0.028), (-15, 0.039), (0, 0.042), (15, 0.039), (33, 0.030)), 0.0098, 0.0058),
        "H": (((-27, 0.043), (-12, 0.057), (1, 0.061), (14, 0.057), (30, 0.044)), 0.0112, 0.0064)}


def digits(w, s):
    """The toes of a foot: (knuckle, bend, tip, way it points) each, five before and behind."""
    ball = J["ballF"] if w == "F" else J["ballH"]
    fan, wide, _ = TOES[w]
    m = np.array((s, 1, 1))
    for i, (a, ln) in enumerate(fan):
        k = i - 2
        d = np.array((math.sin(math.radians(a)), math.cos(math.radians(a)), 0))
        p = ball + (wide * k, -0.004 - 0.0035 * abs(k), 0.0)
        yield p * m, (p + d * ln * 0.55 + (0, 0, 0.0035)) * m, (p + d * ln + (0, 0, -0.0035)) * m, d * m


def trunk(f):
    """From the tip of the tail to the back of the head, one tube."""
    ys = np.array([s[0] for s in SECT])
    fy = np.linspace(ys[0], ys[-1], 240)
    fr = [np.array([M.along(y, i) for y in fy]) for i in (1, 2, 3)]

    def tube(x, y, z):
        yy = np.clip(y, ys[0], ys[-1])
        w, h, c = (np.interp(yy, fy, r).astype(np.float32) for r in fr)
        dz = z - c
        q = np.sqrt((x / w) ** 2 + (dz / h) ** 2)
        d = (q - 1) * np.minimum(w, h)
        past = np.maximum(np.maximum(ys[0] - y, y - ys[-1]), 0)
        return np.where(past > 0, np.sqrt(np.maximum(d, 0) ** 2 + past ** 2), d).astype(np.float32)
    f._blend((-0.09, ys[0], 0.05), (0.09, ys[-1], 0.25), tube, 0.03, False)


def body(far=False):
    f = S.Field((-0.15, -0.71, -0.004), (0.15, 0.50, 0.262), VOX * (1.5 if far else 1))
    trunk(f)
    B, L = f.ball, f.limb
    for s in (-1, 1):
        q = {k: np.array((v[0] * s, v[1], v[2])) for k, v in J.items()}
        P = lambda *p: np.array((p[0] * s, p[1], p[2]))  # noqa: E731
        # foreleg: short and thick, the elbow held in the skin of the chest
        B(P(0.040, 0.142, 0.146), (0.032, 0.050, 0.050), 0.04, S.turn("X", -18))
        L(q["shoulder"] + (-0.004 * s, -0.010, 0), q["elbow"] + (0, 0.004, -0.002), 0.031, 0.0245, 0.040)
        L(q["elbow"] + (0, 0.004, -0.002), q["wrist"] + (0, 0, 0.004), 0.0235, 0.0142, 0.022)
        L(q["wrist"] + (0, 0, 0.001), q["ballF"] + (0, -0.004, 0.0045), 0.0145, 0.0130, 0.010)
        B(q["ballF"] + (0, -0.004, 0.003), (0.0265, 0.0150, 0.0095), 0.010)
        # hind leg: a heavy thigh, most of it in the flank
        B(P(0.050, -0.190, 0.128), (0.036, 0.066, 0.056), 0.04, S.turn("X", 24))
        L(q["hip"] + (0.006 * s, 0.010, -0.004), q["knee"] + (-0.012 * s, -0.008, 0), 0.040, 0.031, 0.040)
        L(q["knee"] + (-0.012 * s, -0.012, 0), q["ankle"] + (0, 0.004, 0.006), 0.0300, 0.0158, 0.030)
        L(q["ankle"] + (0, 0, 0.001), q["ballH"] + (0, -0.006, 0.0045), 0.0155, 0.0140, 0.012)
        B(q["ankle"] + (0, -0.006, -0.010), (0.0130, 0.0150, 0.0150), 0.009)                          # heel
        B(q["ballH"] + (0, -0.004, 0.003), (0.0305, 0.0190, 0.0100), 0.012)
        for w in "FH":
            r = TOES[w][2]
            for a, b, c, _ in digits(w, s):
                L(a, b, r * 1.08, r, 0.006)
                L(b, c, r, r * 0.82, 0.004)
                B(c + (0, 0, -0.0002), (r * 0.98, r * 1.15, r * 0.80), 0.003)
    head(f)
    z = f._part((-9, -9, -9), (9, 9, 9))[1][2]
    f.d = np.maximum(f.d, -(z - 0.0004) * np.ones_like(f.d))                                          # flat underfoot
    return f


def head(f):
    B = lambda c, r, m=0.02, turn=None, cut=False: f.ball(H(*c), r, m, R @ (turn if turn is not None else np.eye(3)), cut=cut)  # noqa: E731
    L = lambda a, b, ra, rb, m=0.015, cut=False: f.limb(H(*a), H(*b), ra, rb, m, cut=cut)  # noqa: E731
    B((0, 0.030, 0.000), (0.0480, 0.054, 0.0350), 0.030)                                              # a wide flat skull
    B((0, 0.068, 0.002), (0.0395, 0.038, 0.0275), 0.022)                                              # brow
    L((0, 0.078, -0.007), (0, 0.108, -0.011), 0.0275, 0.0210, 0.018)                                  # a short broad face
    L((0, 0.072, 0.0135), (0, 0.120, 0.0015), 0.0155, 0.0100, 0.016)                                   # its bridge
    L((0, 0.025, -0.021), (0, 0.098, -0.0265), 0.0290, 0.0145, 0.018)                                 # jaw
    B((0, 0.110, -0.0290), (0.0135, 0.0120, 0.0070), 0.008)                                           # chin
    B((0, 0.1245, 0.0010), (0.0128, 0.0080, 0.0088), 0.0045)                                          # the big nose
    for s in (-1, 1):
        B((0.0270 * s, 0.042, -0.0120), (0.0245, 0.036, 0.0245), 0.018)                               # cheeks
        B((0.0145 * s, 0.1070, -0.0115), (0.0185, 0.0190, 0.0142), 0.009, S.turn("Z", 14 * s))        # the whisker pads, full
        e = EYE * (s, 1, 1)
        B(e - LOOK * (s, 1, 1) * 0.0022, (EYE_R + 0.0024,) * 3, 0.014)
        B(e + LOOK * (s, 1, 1) * 0.0061, (0.0065, 0.0069, 0.0057), 0.0022, None, cut=True)
        L((0.0058 * s, 0.1318, -0.0005), (0.0104 * s, 0.1285, 0.0020), 0.0023, 0.0014, 0.0015, cut=True)      # nostrils
        pts = [(0.0008 * s, 0.1240, -0.0200), (0.0100 * s, 0.1200, -0.0225), (0.0190 * s, 0.1060, -0.0232), (0.0245 * s, 0.0880, -0.0205)]
        for a, b in zip(pts, pts[1:]):
            L(a, b, 0.0011, 0.0011, 0.0020, cut=True)                                                 # mouth
    B((0, 0.0980, -0.0226), (0.0215, 0.0260, 0.0016), 0.001, cut=True)                                # it opens: the jaw is parted from the rest within
    L((0, 0.1310, -0.0060), (0, 0.1265, -0.0190), 0.0011, 0.0011, 0.0020, cut=True)                   # the split lip


def thin(ob, faces, grow, near=0.135):
    """Fewer triangles, but plenty in the face: it's swollen for the thinning, which spares what is big, then let down again."""
    c = H(0, 0.075, -0.004)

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

BACK, FLANK, BELLY = (np.array(c) for c in ((0.036, 0.0225, 0.0155), (0.052, 0.034, 0.024), (0.115, 0.084, 0.060)))
THROAT, MUZZLE, FOOT = (np.array(c) for c in ((0.275, 0.215, 0.157), (0.380, 0.315, 0.240), (0.026, 0.017, 0.013)))
NOSE, SKIN = np.array((0.016, 0.013, 0.012)), np.array((0.060, 0.042, 0.036))


def tint(p, n):
    """The dry coat's colour at p, where the hide faces n."""
    y, z, up = p[:, 1], p[:, 2], n[:, 2]
    big = np.array([noise.fractal(Vector((v[0] * 26, v[1] * 14, v[2] * 26)), 1.0, 2.0, 3) for v in p])
    on = lambda c, col, m: mix(c, col, np.clip(m, 0, 1)[:, None])  # noqa: E731
    c = on(np.tile(BACK, (len(p), 1)), FLANK, ramp(0.75, 0.0, up + 0.10 * big))
    low = ramp(0.05, -0.65, up + 0.10 * big)
    c = on(c, BELLY, 0.80 * low * ramp(-0.30, -0.12, y))
    # the pale of the throat runs down on to the breast and up the sides of the neck
    front = ramp(0.130, 0.290, y)
    c = on(c, THROAT, front * ramp(0.42, -0.30, up + 0.14 * big) * (0.40 + 0.60 * ramp(0.16, 0.30, y)))
    legs = onleg(p)
    c = on(c, FOOT * 1.25, legs)
    c = on(c, FOOT, ramp(0.040, 0.026, z))
    h, hn = skull(p), n @ R
    a, hy, hz = np.abs(h[:, 0]), h[:, 1], h[:, 2]
    face = np.tile(BACK * 1.10, (len(p), 1))
    edge = hz + 0.004 * big - np.interp(hy, (0.0, 0.05, 0.085, 0.120), (-0.004, -0.004, -0.0035, -0.0015))                 # dark above a line from ear to nose, pale below
    face = on(face, THROAT, ramp(0.006, -0.008, edge))
    face = on(face, MUZZLE, ramp(0.006, -0.008, edge) * ramp(0.055, 0.100, hy))
    face = on(face, mix(BACK, MUZZLE, 0.45), 0.5 * ramp(0.080, 0.108, hy) * ramp(0.014, 0.004, hz))
    face = on(face, THROAT * 0.85, ramp(-0.021, -0.028, hz) * ramp(0.07, 0.03, hy))
    e = np.sqrt((hy - EYE[1]) ** 2 + (hz - EYE[2]) ** 2)
    face = on(face, NOSE * 1.3, ramp(0.0125, 0.0090, e) * ramp(0.018, 0.024, a))
    face = on(face, NOSE, ramp(0.1195, 0.1225, hy) * ramp(-0.0105, -0.0080, hz) * ramp(0.0150, 0.0132, a))
    face = on(face, np.array((0.110, 0.045, 0.040)), ramp(0.0026, 0.0014, np.abs(hz + 0.0226)) * ramp(0.45, 0.8, np.abs(hn[:, 2])) * ramp(0.070, 0.076, hy))     # the inside of the mouth
    c = on(c, face, onhead(p))
    t, tl = ontail(p)
    c = on(c, mix(BACK, FLANK, 0.35 * ramp(0.2, -0.6, up)[:, None]), tl * ramp(-0.05, 0.10, t))
    return c * (1 + 0.14 * big[:, None])


# ---------------------------------------------------------------- the coat

def comb(p):
    """Which way the hair lies, how long it is, how far apart its locks are."""
    N = len(p)
    z = p[:, 2]
    d = np.tile((0.0, -1.0, -0.22), (N, 1))
    ln, gap = np.full(N, 0.0205), np.full(N, 0.0060)
    legs = onleg(p)
    d = mix(d, np.tile((0, -0.25, -1.0), (N, 1)), legs[:, None])
    feet = ramp(0.030, 0.018, z)
    d = mix(d, np.array((0, 1.0, -0.25)), feet[:, None])
    ln, gap = mix(mix(ln, 0.0130, legs), 0.0085, feet), mix(mix(gap, 0.0054, legs), 0.0044, feet)
    t, tl = ontail(p)
    d = mix(d, np.tile(unit(TIP - ROOT), (N, 1)), tl[:, None])
    ln, gap = mix(ln, mix(0.022, 0.016, np.clip(t, 0, 1)), tl), mix(gap, mix(0.0060, 0.0048, np.clip(t, 0, 1)), tl)
    hd = onhead(p)
    h = skull(p)
    hy = h[:, 1]
    d = mix(d, np.tile(R @ np.array((0, -1.0, -0.10)), (N, 1)), hd[:, None])
    ln, gap = mix(ln, mix(0.0155, 0.0052, ramp(0.0, 0.10, hy)), hd), mix(gap, mix(0.0052, 0.0033, ramp(0.02, 0.09, hy)), hd)
    e = np.linalg.norm(np.stack([np.abs(h[:, 0]), h[:, 1], h[:, 2]], axis=1) - EYE, axis=1)
    ln = ln * mix(1.0, mix(0.45, 1.0, ramp(0.010, 0.022, e)), hd)
    return d, ln, gap


def scatter(ob, f, rng, k=1.0):
    """Where locks grow; k: how much farther apart than comb() says."""
    V, T = S.points(ob), np.array([t.vertices for t in ob.data.loop_triangles])
    A, B, D = V[T[:, 0]], V[T[:, 1]], V[T[:, 2]]
    area = np.linalg.norm(np.cross(B - A, D - A), axis=1) / 2
    n = int(area.sum() * 360000)
    i = rng.choice(len(T), n, p=area / area.sum())
    a, b = np.sqrt(rng.random(n))[:, None], rng.random(n)[:, None]
    p = A[i] * (1 - a) + B[i] * (a * (1 - b)) + D[i] * (a * b)
    h, m = skull(p), f.slope(p)
    e = np.linalg.norm(np.stack([np.abs(h[:, 0]), h[:, 1], h[:, 2]], axis=1) - EYE, axis=1)
    hd = onhead(p) > 0.5
    toes = (p[:, 2] < 0.017) & ((p[:, 1] > J["ballF"][1] + 0.012) | ((p[:, 1] > J["ballH"][1] + 0.016) & (p[:, 1] < 0.0)))
    bare = ((p[:, 2] < 0.013) & (m[:, 2] < 0.2)) | toes | (hd & ((h[:, 1] > 0.1190) | (e < EYE_R + 0.0024))) | (hd & (np.abs(h[:, 2] + 0.0226) < 0.0025) & (h[:, 1] > 0.072))
    p, m = p[~bare], m[~bare]
    d, ln, gap = comb(p)
    gap = gap * mix(k, 1 + 0.35 * (k - 1), onhead(p))
    size, seen, keep = 0.0061 * k, {}, []
    cells, pts = np.floor(p / size).astype(int).tolist(), p.tolist()
    for j, (c, q) in enumerate(zip(cells, pts)):
        g2 = gap[j] ** 2
        if all((q[0] - r[0]) ** 2 + (q[1] - r[1]) ** 2 + (q[2] - r[2]) ** 2 > g2
               for dx in (-1, 0, 1) for dy in (-1, 0, 1) for dz in (-1, 0, 1)
               for r in seen.get((c[0] + dx, c[1] + dy, c[2] + dz), ())):
            seen.setdefault(tuple(c), []).append(q)
            keep.append(j)
    return p[keep], m[keep].astype(float), d[keep], ln[keep], gap[keep]


def ribbons(rows, nn, wide, across, colours, bow=0.0):
    """Flat pointed locks, all alike in shape: rows is a list of (places, share of the width), the last a point. bow: how far the light is
    made to run round each, as if it were a cord."""
    P, Nn, Cc = [], [], []
    for (c, w), col, m in zip(rows, colours, nn):
        for sx in ((-1, 1) if w else (0,)):
            P.append(c + across * (wide * w * sx * 0.5)[:, None])
            Nn.append(unit(m + across * sx * bow))
            Cc.append(col)
    N, K = len(rows[0][0]), len(P)
    P, Nn, Cc = (np.stack(a, axis=1).reshape(-1, 3) for a in (P, Nn, Cc))
    one = []
    for r in range(len(rows) - 1):
        a = 2 * r
        one += [(a, a + 1, a + 3), (a, a + 3, a + 2)] if rows[r + 1][1] else [(a, a + 1, a + 2)]
    F = (np.arange(N)[:, None, None] * K + np.array(one)[None]).reshape(-1, 3)
    a, b, c = (P[F[:, i]] for i in range(3))
    back = np.einsum("ij,ij->i", np.cross(b - a, c - a), np.repeat(nn[0], len(one), axis=0)) < 0
    F[back] = F[back][:, ::-1]
    return P, F, Nn, Cc, np.repeat(np.arange(N), K)


def locks(f, spots, rng, wet=False):
    p, n, d, ln, gap = spots
    N = len(p)
    swirl = np.array([noise.noise_vector(Vector(v) * (34.0 if wet else 24.0)) for v in p])
    t = unit(d) + swirl * (0.42 if wet else 0.20) + rng.normal(0, 0.07 if wet else 0.10, (N, 3))
    t = unit(t - n * (t * n).sum(1, keepdims=True))
    if wet:
        L, wide, lift = ln * rng.uniform(1.0, 1.45, N), gap * rng.uniform(0.60, 0.95, N), rng.uniform(0.02, 0.09, N)
    else:
        L, wide, lift = ln * rng.uniform(0.78, 1.22, N), gap * rng.uniform(0.55, 0.85, N), rng.uniform(0.05, 0.13, N)
    shut = np.mean([np.clip(f.at(p + n * h) / h, 0, 1) for h in (0.008, 0.02, 0.04)], axis=0)
    shut = np.maximum(mix(shut, 0.55 + 0.45 * shut, onhead(p)), 0.55)
    base = tint(p, n) * ((0.62 + 0.38 * shut) * rng.uniform(0.86, 1.14, N))[:, None]
    shape = ((0.0, 0.55, 0.70), (0.35, 1.0, 0.95), (0.72, 0.62, 1.10), (1.0, 0.0, 1.35)) if wet else ((0.0, 0.8, 0.74), (0.5, 1.0, 0.98), (1.0, 0.0, 1.38))
    if wet:
        base = base * WET * np.array((1.0, 0.94, 0.88))
    rows, tones, nn = [], [], []
    for u, w, tone in shape:                                                                          # dark at the foot, paler at the tip
        c = p + t * (L * u)[:, None] + n * (L * lift * u + (-0.0012 if u == 0 else 0.0006))[:, None]
        if u:
            c = c + n * np.maximum(0.0008 - f.at(c), 0)[:, None]
        rows.append((c, w))
        tones.append(base * tone)
        nn.append(unit(n + t * 0.10 * u))
    return ribbons(rows, nn, wide, np.cross(t, n), tones, 0.75 if wet else 0.0)


# ---------------------------------------------------------------- ears, eyes, lids, webs, claws, whiskers, a fish

def ear(s, rng):
    """A small round flap low on the side of the head, laid close, furred behind."""
    root = H(*(EAR * (s, 1, 1)))
    up = R @ unit(np.array((0.62 * s, -0.42, 0.66)))
    ahead = R @ unit(np.array((0.72 * s, 0.66, -0.10)))
    ahead = unit(ahead - up * (ahead @ up))
    side = np.cross(up, ahead)
    long, nu, nv = 0.0215, 7, 9
    P, Nn, Cc, F = [], [], [], []
    for face in (0, 1):
        g = np.zeros((nu, nv, 3))
        for i in range(nu):
            u = i / (nu - 1)
            w = 0.0145 * math.cos(math.pi / 2 * u ** 2.6) + 0.0006
            for j in range(nv):
                v = 2 * j / (nv - 1) - 1
                g[i, j] = root + up * (long * u - 0.004) + side * w * v + ahead * (0.0050 * v * v - 0.0025 * math.sin(math.pi * u) - (0.0 if face else 0.0016) * (1 - v * v) * (1 - u * u))
        nn = np.tile(ahead * (1 if face else -1), (nu * nv, 1)).reshape(nu, nv, 3)
        base = len(P)
        for i in range(nu):
            for j in range(nv):
                u, e = i / (nu - 1), abs(2 * j / (nv - 1) - 1)
                P.append(g[i, j])
                Nn.append(unit(nn[i, j] + side * (2 * j / (nv - 1) - 1) * (-0.5 if face else 0.5)))
                Cc.append(mix(SKIN * 0.6, FLANK * 1.1, max(e, u) ** 2) if face else BACK * 1.25)
        q = lambda i, j: base + i * nv + j  # noqa: E731
        flip = np.dot(np.cross(P[q(2, 4)] - P[q(1, 4)], P[q(2, 5)] - P[q(1, 4)]), Nn[q(1, 4)]) < 0
        for i in range(nu - 1):
            for j in range(nv - 1):
                a, b, c, d = q(i, j), q(i + 1, j), q(i + 1, j + 1), q(i, j + 1)
                F += [(a, c, b), (a, d, c)] if flip else [(a, b, c), (a, c, d)]
    for _ in range(130):                                                                              # fur on it, and round its edge
        u, v = rng.uniform(0.0, 1.0), rng.uniform(-1, 1)
        k = min(int(u * (nu - 1)), nu - 1) * nv + min(int((v + 1) / 2 * nv), nv - 1)
        a, o = np.array(P[k]), -ahead
        dr = unit(up + side * v * 0.5 + rng.normal(0, 0.15, 3))
        x = unit(np.cross(dr, o)) * rng.uniform(0.0008, 0.0014)
        b, col = len(P), BACK * rng.uniform(1.0, 1.7)
        P.extend([a - x + o * 0.0003, a + x + o * 0.0003, a + dr * rng.uniform(0.005, 0.008) + o * 0.0008])
        Nn.extend([o] * 3)
        Cc.extend([col * 0.8, col * 0.8, col * 1.4])
        F.append(faced(P, b, o))
    return np.array(P), np.array(F), unit(np.array(Nn)), np.array(Cc)


def ball_patch(c, r, look, rings, m, colour):
    """Part of a ball round the direction `look`, out to the last of `rings` (degrees)."""
    u = unit(np.cross((0, 0, 1), look))
    v = np.cross(look, u)
    P, Cc = [], []
    for deg in rings:
        for i in range(m if deg else 1):
            b, a = C.TAU * i / m, math.radians(deg)
            P.append(c + r * (look * math.cos(a) + (u * math.cos(b) + v * math.sin(b)) * math.sin(a)))
            Cc.append(colour(deg, b))
    F = [(0, 1 + i, 1 + (i + 1) % m) for i in range(m)]
    for j in range(len(rings) - 2):
        for i in range(m):
            a, b = 1 + j * m + i, 1 + j * m + (i + 1) % m
            F += [(a, a + m, b + m), (a, b + m, b)]
    P, F = np.array(P), np.array(F)
    if np.dot(np.cross(P[F[0][1]] - P[F[0][0]], P[F[0][2]] - P[F[0][0]]), look) < 0:
        F = F[:, ::-1]
    return P, F, unit(P - c), np.array(Cc)


def gaze(s):
    return R @ unit(LOOK * (s, 1, 1))


def eye(s):
    """Small, black and wet."""
    def colour(deg, b):
        turn_ = (b / C.TAU if s > 0 else (0.5 - b / C.TAU) % 1)
        if deg in (26, 38) and 0.10 < turn_ < 0.26:
            return 0.42, 0.47, 0.52                                                                    # the sky in it
        return (0.004, 0.003, 0.003) if deg <= 38 else (0.020, 0.010, 0.006) if deg <= 54 else (0.010, 0.007, 0.006)
    return ball_patch(H(*(EYE * (s, 1, 1))), EYE_R, gaze(s), (0, 14, 26, 38, 54, 72, 95), 16, colour)


def lid(s):
    """A cup over the ball in the colour of the face, tucked up under the brow till its bone turns it down."""
    c, look = H(*(EYE * (s, 1, 1))), gaze(s)
    P, F, N, _ = ball_patch(c, EYE_R + 0.0011, look, tuple(range(0, 71, 10)), 20, lambda deg, b: (1.0,) * 3)
    d = unit(P - c)
    level = unit(np.cross((0, 0, 1), look))
    high = np.degrees(np.arcsin(np.clip(d @ np.cross(look, level), -1, 1)))
    line = ramp(9, 3, np.abs(high + 12))
    Cc = mix(np.tile(BACK * 1.05, (len(P), 1)), NOSE, line[:, None])
    q = np.array(M.lid_turn(s, -M.SHUT).to_matrix())
    return c + (P - c) @ q.T, F, N @ q.T, Cc


def webs(w, s):
    """Skin between the toes, out to near their tips, hollowed between."""
    toes = list(digits(w, s))
    P, F, N, Cc = [], [], [], []
    reach = 0.80 if w == "H" else 0.66
    along = lambda a, b, c, u: a + (b - a) * min(u / 0.55, 1) + (c - b) * max(u - 0.55, 0) / 0.45  # noqa: E731
    for (a, b, c, _), (a2, b2, c2, _) in zip(toes, toes[1:]):
        for up in (1, -1):
            base = len(P)
            for i in range(5):
                for j in range(5):
                    u, v = i / 4 * (reach - 0.17 * (1 - (j / 2 - 1) ** 2)), j / 4
                    p = mix(along(a, b, c, u), along(a2, b2, c2, u), v)
                    P.append((p[0], p[1], max(p[2] - 0.0006 - 0.0012 * (1 - (2 * v - 1) ** 2), 0.0016) + 0.0004 * up))
                    N.append((0, 0, up))
                    Cc.append(SKIN * (0.62 if up > 0 else 0.80) * (1.0 + 0.25 * i / 4))
            for i in range(4):
                for j in range(4):
                    q = base + i * 5 + j
                    for t in ((q, q + 1, q + 6), (q, q + 6, q + 5)):
                        x, y, z = (np.array(P[v]) for v in t)
                        F.append(t if np.cross(y - x, z - x)[2] * up > 0 else t[::-1])
    return np.array(P), np.array(F), np.array(N, dtype=float), np.array(Cc)


def claws(w, s):
    lines = []
    for _, _, tip, d in digits(w, s):
        a = tip + d * 0.0025 + (0, 0, 0.0030)
        lines.append(([a, a + d * 0.0055 + (0, 0, 0.0008), a + d * 0.0095 + (0, 0, -0.0018)], (0.0021, 0.0016, 0.0003)))
    return tubes(lines, 5, lambda u: mix(np.array((0.050, 0.036, 0.028)), np.array((0.20, 0.16, 0.12)), u))


def teeth():
    """Four fangs: the upper pair, then the lower."""
    lines = [([H(0.0085 * s, 0.1147, -0.0208), H(0.0085 * s, 0.1152, -0.0278)], (0.0015, 0.0003)) for s in (-1, 1)]
    lines += [([H(0.0070 * s, 0.1113, -0.0250), H(0.0070 * s, 0.1118, -0.0190)], (0.0014, 0.0003)) for s in (-1, 1)]
    return tubes(lines, 5, lambda u: np.array((0.66, 0.62, 0.50)))


def whiskers(rng):
    """Many, stiff and pale, swept back and down from the pads; a few over the eyes and at the corners of the mouth."""
    lines = []
    for s in (-1, 1):
        for r in range(4):
            for c in range(6):
                a = H((0.0215 + 0.0016 * c) * s, 0.1185 - 0.0048 * c, -0.0060 - 0.0040 * r)
                d = R @ unit(np.array((s * 0.95, 0.34 - 0.17 * c + rng.normal(0, 0.05), -0.02 - 0.20 * r + rng.normal(0, 0.05))))
                ln = rng.uniform(0.042, 0.062) * (0.70 + 0.10 * c)
                lines.append(([a, a + d * ln * 0.5 + (0, -0.002, -0.0015), a + d * ln + (0, -0.011, -0.013)], (0.00045, 0.00034, 0.00006)))
        for i in range(3):
            a = H((0.0265 + 0.002 * i) * s, 0.093 - 0.003 * i, 0.0255)
            lines.append(([a, a + R @ np.array((0.010 * s, 0.002 - 0.004 * i, 0.011)), a + R @ np.array((0.022 * s, -0.003 - 0.008 * i, 0.017))], (0.00036, 0.00026, 0.00006)))
        for i in range(3):
            a = H((0.0480 - 0.001 * i) * s, 0.052 - 0.006 * i, -0.0190)
            lines.append(([a, a + R @ np.array((0.014 * s, -0.004, -0.007)), a + R @ np.array((0.026 * s, -0.012, -0.018))], (0.00036, 0.00026, 0.00006)))
    return tubes(lines, 3, lambda u: np.array((0.50, 0.43, 0.33)) * (0.8 + 0.3 * u))


def small_fish():
    """A young Dolly Varden, 19 cm: olive back, pale spots, pale belly. Its head is at the bone, the rest of it hanging down and ahead."""
    d = unit(np.array((0.10, 0.58, -0.80)))
    side = np.array((1.0, -0.172, 0.0))
    side = unit(side - d * (side @ d))
    up = np.cross(side, d)
    o = J["fish"] - d * 0.012
    secs = [(0.0, 0.002, 0.002), (0.010, 0.0065, 0.0080), (0.030, 0.0095, 0.0135), (0.065, 0.0110, 0.0175), (0.100, 0.0095, 0.0155), (0.135, 0.0058, 0.0100), (0.158, 0.0030, 0.0062), (0.166, 0.0018, 0.0066)]
    m, P, N, Cc, F = 14, [], [], [], []
    rng = np.random.default_rng(3)
    for y, w, h in secs:
        for j in range(m):
            a = C.TAU * j / m
            P.append(o + d * y + side * w * math.cos(a) + up * h * math.sin(a))
            N.append(unit(side * math.cos(a) / w + up * math.sin(a) / h))
            k = math.sin(a)
            c = mix(np.array((0.42, 0.40, 0.34)), np.array((0.060, 0.070, 0.048)), float(ramp(-0.35, 0.55, np.array(k))))
            Cc.append(c * rng.uniform(0.85, 1.15) + (np.array((0.22, 0.14, 0.09)) if rng.random() < 0.16 and -0.3 < k < 0.8 and y > 0.02 else 0))
    for i in range(len(secs) - 1):
        for j in range(m):
            a, b = i * m + j, i * m + (j + 1) % m
            F += [(a, b, b + m), (a, b + m, a + m)]
    t = F[len(F) // 2]
    if np.dot(np.cross(P[t[1]] - P[t[0]], P[t[2]] - P[t[0]]), N[t[0]]) < 0:
        F = [t[::-1] for t in F]

    def fin(pts, c):
        for sg in (1, -1):
            b = len(P)
            for q in pts:
                P.append(o + d * q[0] + up * q[1] + side * sg * 0.0002)
                N.append(side * sg)
                Cc.append(np.array(c) * (1.0 if abs(q[1]) < 0.012 else 0.8))
            for i in range(1, len(pts) - 1):
                t = (b, b + i, b + i + 1)
                F.append(t if np.dot(np.cross(P[t[1]] - P[t[0]], P[t[2]] - P[t[0]]), side * sg) > 0 else t[::-1])
    fin(((0.160, 0.0), (0.166, 0.006), (0.190, 0.019), (0.186, 0.002), (0.190, -0.019), (0.166, -0.006)), (0.10, 0.10, 0.07))
    fin(((0.068, 0.015), (0.076, 0.030), (0.092, 0.026), (0.094, 0.014)), (0.09, 0.09, 0.06))
    fin(((0.112, -0.012), (0.122, -0.025), (0.130, -0.021), (0.128, -0.010)), (0.40, 0.20, 0.12))
    fin(((0.082, -0.014), (0.094, -0.026), (0.100, -0.022), (0.094, -0.014)), (0.40, 0.20, 0.12))
    for s in (1, -1):
        a = ball_patch(o + d * 0.012 + up * 0.0025 + side * 0.0058 * s, 0.0024, side * s, (0, 40, 85), 8, lambda deg, b: (0.01, 0.01, 0.01) if deg < 60 else (0.35, 0.30, 0.16))
        F += [tuple(int(v) + len(P) for v in t) for t in a[1]]
        P += list(a[0])
        N += list(a[2])
        Cc += list(a[3])
    return np.array(P), np.array(F), np.array(N), np.array(Cc)


# ---------------------------------------------------------------- its hold on the skeleton

def weigh(f, rig, names, P):
    soft = [n for n in names if not n.startswith(("root", "head", "jaw", "lid", "tail", "fish", "hand", "fing", "foot", "toe"))]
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
        for _, k, dist in tree.find_n(v, 6):
            W[i] += H_[k] / (dist + 0.003) ** 2
    W /= W.sum(1, keepdims=True)
    ix = {n: i for i, n in enumerate(names)}
    for t, s in (("R", 1), ("L", -1)):                                                                # a leg moves only the points of its own side
        far = ramp(0.004, -0.004, P[:, 0] * s)
        for n in names:
            if n.endswith(t):
                W[:, ix[n]] *= 1 - far
    W /= np.maximum(W.sum(1, keepdims=True), 1e-6)
    # what the back holds is shared by how far along it is, each piece running over smoothly into the next
    spine = list(M.SPINE[:-1])
    own = W[:, [ix[n] for n in spine]].sum(1)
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
    h = skull(P)
    hd = onhead(P)
    hold("head", hd)
    hold("jaw", hd * ramp(-0.0221, -0.0231, h[:, 2]) * ramp(0.045, 0.080, h[:, 1]))
    for t, s in (("R", 1), ("L", -1)):
        mine = (P[:, 0] * s > 0) * 1.0
        for a, b, two in (("wrist", "ballF", ("hand", "fing")), ("ankle", "ballH", ("foot", "toe"))):
            y0, y1 = J[a][1], J[b][1]
            shank, sole = (unit(np.array((0, *(J[k] - J[a])[1:]))) for k in ("elbow" if a == "wrist" else "knee", b))
            score = (P - J[a]) @ unit(sole - shank)                                                    # past the plane that halves the bend of the joint
            low = mine * ramp(-0.007, 0.007, score) * ramp(0.052, 0.040, P[:, 2]) * (np.abs(P[:, 1] - (y0 + y1) / 2) < 0.105)
            hold(two[0] + t, low)
            hold(two[1] + t, mine * ramp(-0.007, 0.007, P[:, 1] - y1 - 0.002) * (P[:, 2] < 0.026) * (P[:, 1] < y1 + 0.085))
    t, tl = ontail(P)
    return tailed(W, names, t, tl)


def tailed(W, names, t, m):
    """Points on the tail share themselves between its two nearest bones; the first runs over into the hips."""
    ix = [names.index("pelvis")] + [names.index(f"tail{i + 1}") for i in range(M.TAILS)]
    W = W * (1 - m)[:, None]
    k = np.clip(np.clip(t, -0.2, 1) * M.TAILS + 0.5, 0, M.TAILS)
    lo = np.minimum(k.astype(int), M.TAILS - 1)
    for i in np.nonzero(m > 0)[0]:
        W[i, ix[lo[i]]] += m[i] * (1 - (k[i] - lo[i]))
        W[i, ix[lo[i] + 1]] += m[i] * (k[i] - lo[i])
    return W


def shaded(f, P, n, reach):
    ao = f.openness(P, n, reach)[:, None]
    return mix(0.45 + 0.55 * ao, 0.62 + 0.38 * ao, onhead(P)[:, None])


def build(rig, names):
    rng = np.random.default_rng(31)
    one = lambda n, name: np.eye(len(names))[np.full(n, names.index(name))]  # noqa: E731
    f = body()
    ob = f.mesh("sculpt", 1e9)
    thin(ob, 13000, 1.3)
    P, F = S.points(ob).astype(float), np.array([t.vertices for t in ob.data.loop_triangles])
    n = f.slope(P).astype(float)
    W = weigh(f, rig, names, P)
    col = tint(P, n) * 0.88 * shaded(f, P, n, (0.004, 0.010, 0.025, 0.05))
    h = skull(P)
    wet = (h[:, 1] > 0.1200) & (h[:, 2] > -0.0095) & (np.abs(h[:, 0]) < 0.0140)
    parts = [(P, F, n, col, W, np.where(wet[F].all(axis=1), 1, 0))]
    for s, t in ((1, "R"), (-1, "L")):
        a = ear(s, rng)
        parts.append((*a, one(len(a[0]), "head"), 0))
        a = eye(s)
        parts.append((*a, one(len(a[0]), "head"), 2))
        a = lid(s)
        parts.append((*a, one(len(a[0]), "lid" + t), 0))
        for w, b, up in (("F", "fing", "hand"), ("H", "toe", "foot")):
            a = claws(w, s)
            parts.append((*a, one(len(a[0]), b + t), 1))
            a = webs(w, s)
            k = ramp(-0.007, 0.007, a[0][:, 1] - J["ballF" if w == "F" else "ballH"][1] - 0.002)[:, None]
            parts.append((*a, one(len(a[0]), up + t) * (1 - k) + one(len(a[0]), b + t) * k, 0))
    a = teeth()
    low = np.arange(len(a[0])) >= len(a[0]) // 2
    parts.append((*a, np.where(low[:, None], one(len(low), "jaw"), one(len(low), "head")), 1))
    a = whiskers(rng)
    parts.append((*a, one(len(a[0]), "head"), 3))
    skin = solid("otter", parts, names, rig, ("hide", "horn", "eyes", "whiskers"))
    # the hair, dry and wet
    tree = kdtree.KDTree(len(P))
    for i, v in enumerate(P):
        tree.insert(v, i)
    tree.balance()
    coats = []
    for name, mat, k, wet in (("otterCoat", "coat", 1.0, False), ("otterWet", "wet", 1.6, True)):
        spots = scatter(ob, f, rng, k)
        LP, LF, LN, LC, _ = locks(f, spots, rng, wet)
        LW = np.zeros((len(LP), len(names)))                                                           # each point of a lock goes with the hide beneath it, so it bends as that does
        for i, v in enumerate(LP):
            for _, j, dist in tree.find_n(v, 3):
                LW[i] += W[j] / (dist + 0.002)
        coats.append(solid(name, [(LP, LF, LN, LC, LW, 0)], names, rig, (mat,)))
    bpy.data.objects.remove(ob)
    skin.name = "otter"
    # few triangles, for afar: as thick as if it had its hair
    g = body(far=True)
    ob = g.mesh("sculpt2", 1e9)
    thin(ob, 2300, 0.35)
    P, F = S.points(ob).astype(float), np.array([t.vertices for t in ob.data.loop_triangles])
    n = g.slope(P).astype(float)
    W = weigh(f, rig, names, P)
    c = tint(P, n) * (0.55 + 0.45 * g.openness(P, n, (0.01, 0.025, 0.05))[:, None])
    P = P + n * (0.0030 * (1 - onhead(P)) * ramp(0.03, 0.06, P[:, 2]))[:, None]
    bpy.data.objects.remove(ob)
    parts = [(P, F, n, c, W, 0)]
    for s in (1, -1):
        a = few_ear(s)
        parts.append((*a, one(len(a[0]), "head"), 0))
    far = solid("otterFar", parts, names, rig, ("hide",))
    a = small_fish()
    fish = solid("fish", [(*a, one(len(a[0]), "fish"), 0)], names, rig, ("fish",))
    return [skin, *coats, far, fish]


def few_ear(s):
    """For afar: an ear in a handful of triangles."""
    r = H(*(EAR * (s, 1, 1)))
    up, o = R @ unit(np.array((0.62 * s, -0.42, 0.66))), R @ unit(np.array((0.72 * s, 0.66, -0.10)))
    side = unit(np.cross(up, o))
    P = [r - side * 0.012, r + side * 0.012, r + up * 0.013 - side * 0.010, r + up * 0.013 + side * 0.010, r + up * 0.019]
    F = [(0, 1, 3), (0, 3, 2), (2, 3, 4)]
    F = [tuple(t[i] for i in faced([P[i] for i in t], 0, o)) for t in F]
    return np.array(P + P), np.array(F + [tuple(5 + i for i in t[::-1]) for t in F]), np.array([o] * 5 + [-o] * 5), np.array([FLANK] * 5 + [BACK * 1.2] * 5)


# ---------------------------------------------------------------- out

def export(obs, rig, lengths):
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs + [rig]:
        o.hide_set(False)
        o.select_set(True)
    bpy.context.view_layer.objects.active = rig
    path = os.path.join(C.MODEL_OUT, "otter.glb")
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format="GLB", export_yup=True, export_texcoords=False,
                              export_normals=True, export_materials="EXPORT", export_vertex_color="ACTIVE", export_animations=True,
                              export_animation_mode="ACTIONS", export_force_sampling=True, export_def_bones=False, export_skins=True)
    with open(os.path.join(C.MODEL_OUT, "otter.json"), "w") as f:
        json.dump({"wet": WET, "bank": M.BANK, "ends": M.ENDS, "clips": {n: {"seconds": round(t, 4), "speed": round(M.SPEEDS.get(n, 0) * (M.GAITS[n]["T"] / t if n in M.GAITS else 1), 3), **({"once": True} if n in M.ONCE else {}),
                   **({"afloat": True} if n in M.AFLOAT else {})} for n, t in lengths.items()}}, f, indent=1)
    print("wrote otter.glb,", os.path.getsize(path) // 1024, "KB")


VIEWS = {"side": ((3.6, -0.10, 0.34), (0, -0.10, 0.12), 85), "three": ((1.9, 2.6, 0.95), (0, -0.05, 0.11), 85), "back": ((-1.6, -2.8, 1.1), (0, -0.12, 0.11), 85), "front": ((0.0, 3.1, 0.40), (0, 0, 0.14), 100),
         "top": ((0.01, -0.10, 4.0), (0, -0.10, 0.1), 85), "face": ((0.42, 1.22, 0.30), (0, 0.41, 0.175), 105), "profile": ((1.0, 0.44, 0.22), (0, 0.42, 0.17), 105), "straight": ((0, 1.35, 0.21), (0, 0.42, 0.17), 105),
         "hand": ((0.42, 0.62, 0.28), (0.058, 0.19, 0.02), 100), "foot": ((0.62, 0.20, 0.30), (0.075, -0.15, 0.025), 100), "high": ((1.7, 2.3, 0.9), (0, -0.04, 0.22), 78), "over": ((1.5, 1.8, 2.6), (0, -0.05, 0.05), 78),
         "close": ((1.1, 1.05, 0.42), (0.02, 0.10, 0.13), 85), "flank": ((1.5, 0.0, 0.12), (0, 0.0, 0.12), 85), "leftc": ((-1.1, 0.75, 0.45), (0, 0.0, 0.12), 80), "left": ((-2.2, 1.6, 0.9), (0, 0, 0.12), 80), "low": ((2.6, 1.6, 0.10), (0, -0.05, 0.10), 78), "sea": ((3.8, 0.3, 0.10), (0, 0.25, -0.10), 70), "wake": ((2.0, 2.4, 0.75), (0, 0.10, -0.02), 80)}


if __name__ == "__main__":
    C.reset()
    out = os.environ.get("OTTER_PREVIEW", "")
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
            b.inputs["Roughness"].default_value = 0.52
        for o, on in zip(obs, (not few, not few and not wet, not few and wet, few, False)):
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
            obs[4].hide_render = clip != "eat"
            bpy.data.objects["floor"].hide_render = clip in M.AFLOAT or clip in ("enter", "out")
            shoot(sc, cam, f"{out}/pose_{i:02d}.png", *VIEWS[v])
            print(a, "reach", round(poser.worst, 2))
        sys.exit()
    M.B.FPS = M.FPS                                                                                    # (the squirrel's file, read above, sets its own)
    lengths = M.animate(rig, poser)
    export(obs, rig, lengths)
    print("done", round(time.time() - t, 1), "s")
