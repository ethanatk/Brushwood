"""Bald eagle: a grown bird and a dark young one on one skeleton; body sculpted, every feather that shows laid on it.

    blender -b --factory-startup -P blender/eagle.py       (add  -- look perch:0:side soar:0.3:under ...  for pictures in $EAGLE_PREVIEW: clip, moment, view; young  for the young one)

Writes assets/models/eagle.glb and eagle.json. Facing +Y here, which is -Z (three.js "forward") once exported.
Meshes, all on the same bones: "adult" and "young", and "adultFar" and "youngFar" (few triangles, for afar). Show one at a time.
Everything is coloured by COLOR_0. In the Painted style "plume", "claw" and "eyes" want the animals' own inks (carried(…, { coat: true })), "horn" and "skin" not: those
inks have no yellow. How it moves, and where the feathers are rooted: eagle_moves.py.

The size is a big Alaskan bird's: 0.86 m from bill to tail, 2.1 m across the wings. The young one is as it is in its second year, all brown and
mottled with white below, its bill still dark; the white head and tail take it about five years.
"""
import json
import math
import os
import sys
import time

import bpy
import numpy as np
from mathutils import Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402
import eagle_moves as M  # noqa: E402
import sculpt as S  # noqa: E402
from bigfoot import mix, ramp, shoot, stage, unit  # noqa: E402

J = M.J
HEAD = J["head"]
HR = S.turn("X", -M.FACE)                                   # the head's own axes: +Y along the face to the bill, +Z out of the crown
EYE, EYE_R = np.array((0.0225, 0.0535, 0.0105)), 0.0098
MATS = ("plume", "horn", "skin", "eyes", "claw")            # horn: a yellow bill. claw: claws, and a young one's dark bill
PLUME, HORN, SKIN, EYES, CLAWS = range(5)
A = lambda *v: np.array(v, dtype=float)  # noqa: E731

# colours (linear)
BROWN, EDGE, FLIGHT, SHAFT = A(0.050, 0.032, 0.0205), A(0.125, 0.084, 0.052), A(0.034, 0.0245, 0.0185), A(0.105, 0.078, 0.055)
WHITE, SHADE = A(0.74, 0.725, 0.68), A(0.53, 0.51, 0.47)
BILL, CERE, FOOT, CLAW, MOUTH = A(0.80, 0.405, 0.032), A(0.80, 0.485, 0.075), A(0.76, 0.425, 0.035), A(0.016, 0.014, 0.013), A(0.55, 0.23, 0.17)
Y_BROWN, Y_EDGE, Y_PALE, Y_BILL = A(0.062, 0.040, 0.026), A(0.155, 0.104, 0.064), A(0.50, 0.44, 0.36), A(0.045, 0.042, 0.042)


def H(p):
    return HEAD + np.asarray(p, dtype=float) @ HR.T


def fuzz(p, k, seed=0.0):
    return np.array([noise.noise(Vector((v[0] * k + seed, v[1] * k, v[2] * k))) for v in np.atleast_2d(p)])


def lut(x, xs, ys):
    return np.interp(x, xs, ys)


# ---------------------------------------------------------------- the sculpts

def trunk():
    f = S.Field((-0.14, -0.29, -0.14), (0.14, 0.36, 0.17), 0.0026)
    f.ball((0, 0.050, -0.018), (0.088, 0.130, 0.095), 0.02, S.turn("X", 6))                      # breast
    f.ball((0, -0.060, -0.003), (0.079, 0.135, 0.076), 0.07)
    f.ball((0, -0.155, 0.010), (0.050, 0.090, 0.040), 0.07)
    f.limb((0, 0.080, 0.050), (0, -0.120, 0.030), 0.036, 0.030, 0.05)                              # back
    for s in (-1, 1):
        f.ball((0.050 * s, 0.075, 0.034), (0.034, 0.080, 0.034), 0.05)
    for a, b, ra, rb in (((0, 0.105, 0.012), (0, 0.172, 0.030), 0.074, 0.057), ((0, 0.172, 0.030), (0, 0.235, 0.056), 0.057, 0.0415), ((0, 0.235, 0.058), (0, 0.283, 0.064), 0.0415, 0.028)):
        f.limb(a, b, ra, rb, 0.04)
    return f


def skull():
    """In the head's own axes. Flat-crowned, with the brow standing out over the eye and the bill as deep as the face."""
    f = S.Field((-0.045, -0.050, -0.050), (0.045, 0.150, 0.056), 0.00105)
    f.ball((0, 0.024, 0.003), (0.0315, 0.048, 0.0320), 0.01)
    f.ball((0, 0.050, 0.009), (0.0245, 0.036, 0.0215), 0.02)                                       # forehead, running level into the bill
    f.ball((0, 0.054, -0.007), (0.0205, 0.032, 0.0165), 0.018)                                      # cheeks
    f.limb((0, 0.004, -0.008), (0, -0.040, -0.016), 0.030, 0.036, 0.03)
    for s in (-1, 1):
        e = EYE * (s, 1, 1)
        f.ball(e + (0.004 * s, 0.004, -0.001), (0.0085, 0.0145, 0.0082), 0.007, cut=True)
        f.path([(0.0240 * s, 0.034, 0.0215), (0.0262 * s, 0.050, 0.0222), (0.0222 * s, 0.066, 0.0178), (0.0150 * s, 0.076, 0.0135)], [0.0040, 0.0044, 0.0038, 0.0022], 0.007)      # brow
        f.ball(e - (0.0085 * s, 0, 0), 0.0098, 0.004)
    line = [(0.072, 0.0045, 0.0165, 0.0135), (0.086, 0.0055, 0.0170, 0.0128), (0.099, 0.0040, 0.0160, 0.0112), (0.111, 0.0010, 0.0140, 0.0094), (0.1205, -0.0045, 0.0112, 0.0075),
            (0.1265, -0.0115, 0.0082, 0.0056), (0.1290, -0.0190, 0.0055, 0.0040), (0.1287, -0.0255, 0.0034, 0.0026), (0.1272, -0.0310, 0.0014, 0.0012)]
    for a, b in zip(line, line[1:]):
        for t in np.linspace(0, 1, 4, endpoint=False):
            y, z, h, w = (np.array(a) + (np.array(b) - a) * t)
            f.ball((0, y, z), (w, max(h * 0.75, 0.0015), h), 0.006)
    for s in (-1, 1):
        f.ball((0.0128 * s, 0.0835, 0.0085), (0.0022, 0.0036, 0.0019), 0.0015, S.turn("X", 40), cut=True)                 # nostril
        f.limb((0.0180 * s, 0.050, -0.0135), (0.0118 * s, 0.092, -0.0100), 0.0026, 0.0020, 0.004)                      # the gape, back below the eye
    f.ball((0, 0.095, -0.0250), (0.0088, 0.026, 0.0125), 0.003, cut=True)                                      # hollow under the upper half, for the lower to shut into
    return f


def lower():
    f = S.Field((-0.024, 0.030, -0.034), (0.024, 0.126, 0.002), 0.0010)
    for y, z, h, w in ((0.048, -0.0165, 0.0065, 0.0135), (0.062, -0.0168, 0.0068, 0.0122), (0.076, -0.0168, 0.0066, 0.0106), (0.090, -0.0160, 0.0060, 0.0090), (0.102, -0.0150, 0.0048, 0.0070), (0.112, -0.0138, 0.0028, 0.0040)):
        f.ball((0, y, z), (w, 0.013, h), 0.006)
    f.ball((0, 0.086, -0.0085), (0.0062, 0.026, 0.0035), 0.003, cut=True)
    return f


def leg():
    """The right leg as the bird stands, about the trunk's middle: feathered to halfway down the shank, then bare."""
    f = S.Field((-0.01, -0.105, -M.SOLE - 0.006), (0.160, 0.145, -0.01), 0.00125)
    up = M.TURN
    q = {k: np.array(up @ Vector(J[k])) for k in ("hip", "knee", "ankle", "foot")}
    f.limb(q["hip"], q["knee"] + (-0.010, -0.014, 0.004), 0.046, 0.036, 0.03)
    f.limb(q["knee"] + (-0.010, -0.016, 0.0), q["ankle"] + (0, 0.004, 0.012), 0.037, 0.0165, 0.04)
    f.ball(q["knee"] * 0.62 + q["ankle"] * 0.38 + (0, -0.016, 0), (0.028, 0.032, 0.052), 0.04, S.turn("X", -38))
    f.limb(q["ankle"] + (0, 0.004, 0.012), q["ankle"] * 0.55 + q["foot"] * 0.45, 0.0165, 0.0112, 0.012)
    f.limb(q["ankle"] * 0.6 + q["foot"] * 0.4, q["foot"] + (0, 0, 0.004), 0.0100, 0.0098, 0.01)
    f.ball(q["foot"] + (0, 0, 0.001), (0.0150, 0.0155, 0.0110), 0.010)
    base = np.array((0.060, 0.0, -M.SOLE + 0.012))
    for n, (deg, long, claw, r) in M.TOES.items():
        a = math.radians(deg)
        d, z = np.array((math.sin(a), math.cos(a), 0.0)), np.array((0, 0, 1.0))
        P = lambda t, h: base + d * t + z * h  # noqa: E731
        f.path([P(0.004, 0.001), P(0.008 + long * 0.28, 0.0025), P(0.008 + long * 0.52, 0.0005), P(0.008 + long * 0.80, 0.0018), P(0.008 + long, -0.0002)], [r, r * 0.86, r * 0.92, r * 0.76, r * 0.74], 0.004)
        for t in (0.30, 0.56, 0.90):                                                       # pads
            f.ball(P(0.008 + long * t, -0.0050), (r * 0.80, r * 0.85, 0.0060), 0.004)
        e = 0.008 + long
        f.path([P(e, 0.0014), P(e + claw * 0.30, 0.0046), P(e + claw * 0.58, 0.0010), P(e + claw * 0.74, -0.0060), P(e + claw * 0.77, -0.0115)], [r * 0.66, r * 0.56, r * 0.40, r * 0.20, 0.0005], 0.002)
    return f


def skinned(f, name, faces):
    ob = f.mesh(name, faces)
    ob.data.calc_loop_triangles()
    P, F = S.points(ob).astype(float), np.array([t.vertices for t in ob.data.loop_triangles])
    n = f.slope(P).astype(float)
    bpy.data.objects.remove(ob)
    return P, F, n


# ---------------------------------------------------------------- weights

class Bones:
    def __init__(self):
        self.names = list(M.skeleton()[0])
        self.ix = {n: i for i, n in enumerate(self.names)}
        self.other = [self.ix[n[:-1] + {"R": "L", "L": "R"}[n[-1]]] if n[-1] in "RL" else i for i, n in enumerate(self.names)]

    def all(self, n, name):
        return np.eye(len(self.names))[np.full(n, self.ix[name])]

    def trunk(self, P):
        """The trunk stiff, and the neck bending evenly along its length."""
        W = np.zeros((len(P), len(self.names)))
        line = J["head"] - J["neck1"]
        long = np.linalg.norm(line)
        up = (P - J["neck1"]) @ (line / long)
        marks = [np.linalg.norm((J[k] - J["neck1"])) for k in ("neck1", "neck2", "neck3", "head")]
        a = [ramp(m - w, m + w, up) for m, w in zip(marks, (0.045, 0.034, 0.030, 0.026))]
        held = 1.0
        for n, k in zip(("pelvis", "neck1", "neck2", "neck3"), a):
            W[:, self.ix[n]] = held * (1 - k)
            held = held * k
        W[:, self.ix["head"]] = held
        return W

    def leg(self, P):
        """P: as it stands."""
        W = np.zeros((len(P), len(self.names)))
        up = M.TURN
        q = {k: np.array(up @ Vector(J[k])) for k in ("hip", "knee", "ankle", "foot")}
        z, y = P[:, 2], P[:, 1]
        k1 = ramp(q["knee"][2] + 0.035, q["knee"][2] - 0.035, z - 0.5 * (y - q["knee"][1]))
        k2 = ramp(q["ankle"][2] + 0.013, q["ankle"][2] - 0.013, z)
        k3 = ramp(q["foot"][2] + 0.014, q["foot"][2] + 0.002, z)
        W[:, self.ix["femR"]] = 1 - k1
        W[:, self.ix["tibR"]] = k1 * (1 - k2)
        W[:, self.ix["tarR"]] = k2 * (1 - k3)
        base = np.array((0.060, 0.0, 0.0))
        near = np.full(len(P), 9.0)
        toe = np.zeros_like(W)
        for n, (deg, long, claw, r) in M.TOES.items():
            a = math.radians(deg)
            d = np.array((math.sin(a), math.cos(a), 0.0))
            t = (P - base) @ d
            off = np.linalg.norm((P - base - np.outer(np.maximum(t, 0), d))[:, :2], axis=1)
            mine = off < near
            near = np.where(mine, off, near)
            a_, b_ = ramp(0.004, 0.017, t), ramp(0.008 + long * 0.52 - 0.007, 0.008 + long * 0.52 + 0.007, t)
            row = np.zeros_like(W)
            row[:, self.ix["footR"]], row[:, self.ix[f"a_{n}R"]], row[:, self.ix[f"b_{n}R"]] = 1 - a_, a_ * (1 - b_), a_ * b_
            toe = np.where(mine[:, None], row, toe)
        return W + toe * k3[:, None]


def level(P):
    """From standing axes to the ones the bird is sculpted in."""
    return P @ S.turn("X", M.STAND)


def mirrored(part, bones):
    P, F, n, c, W, m = part
    return P * (-1, 1, 1), F[:, ::-1], n * (-1, 1, 1), c, W[:, bones.other], m


# ---------------------------------------------------------------- feathers

def small(p, n, d, L, w, root, tip, rng, lift=0.055, f=None, sharp=0.0):
    """Small overlapping feathers at p: lying along d on a surface facing n; coloured root to tip. Returns points, triangles, normals, colours, and whose each point is."""
    N = len(p)
    d = unit(d - n * (d * n).sum(1, keepdims=True))
    across = np.cross(d, n)
    Ps, Ns, Cs = [], [], []
    for u, wide, side, tone in ((0.0, 0.62, (-1, 1), 0.0), (0.52, 1.0, (-1, 1), 0.10), (0.84, 0.72 - 0.35 * sharp, (-1, 1), 0.75), (1.0, 0, (0,), 1.0)):
        q = p + d * (L * u)[:, None] + n * (-0.0016 + L * lift * u ** 0.8 + 0.0022 * min(u * 4, 1))[:, None]
        if f is not None and u:
            for _ in range(2):                                              # laid to the curve of the body, its end a little free
                off = 0.0012 + (0.0012 + L * lift * 0.5) * u - f.at(q)
                q = q + f.slope(q) * (off * np.where(off > 0, 1, 1 - 0.35 * u))[:, None]
        for s in side:
            Ps.append(q + across * (w * wide * s * 0.5)[:, None] - n * (abs(s) * w * 0.05 * (u > 0))[:, None])
            Ns.append(unit(n + d * 0.16 * u + across * 0.22 * s))
            Cs.append(mix(root, tip, tone))
    K = len(Ps)
    P, Nn, Cc = (np.stack(a, axis=1).reshape(-1, 3) for a in (Ps, Ns, Cs))
    one = np.array([(0, 1, 3), (0, 3, 2), (2, 3, 5), (2, 5, 4), (4, 5, 6)])
    F = (np.arange(N)[:, None, None] * K + one[None]).reshape(-1, 3)
    a, b, c = P[F[0]]
    if np.dot(np.cross(b - a, c - a), Nn[F[0]].mean(0)) < 0:
        F = F[:, ::-1]
    return P, F, Nn, np.clip(Cc, 0, 1), np.repeat(np.arange(N), K)


def scatter(P, F, gap, keep, rng, dense=5.0):
    """Points spread evenly over a mesh, `gap(p)` apart where keep(p)."""
    a, b, c = P[F[:, 0]], P[F[:, 1]], P[F[:, 2]]
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2
    probe = (a + b + c) / 3
    share = area / gap(probe) ** 2 * keep(probe)
    n = int(share.sum() * dense)
    i = rng.choice(len(F), n, p=share / share.sum())
    u, v = np.sqrt(rng.random(n))[:, None], rng.random(n)[:, None]
    p = a[i] * (1 - u) + b[i] * (u * (1 - v)) + c[i] * (u * v)
    g = gap(p)
    size, seen, out = float(g.max()), {}, []
    for j, (cell, q) in enumerate(zip(np.floor(p / size).astype(int).tolist(), p.tolist())):
        if all((q[0] - r[0]) ** 2 + (q[1] - r[1]) ** 2 + (q[2] - r[2]) ** 2 > g[j] ** 2
               for dx in (-1, 0, 1) for dy in (-1, 0, 1) for dz in (-1, 0, 1) for r in seen.get((cell[0] + dx, cell[1] + dy, cell[2] + dz), ())):
            seen.setdefault(tuple(cell), []).append(q)
            out.append(j)
    return p[out]


def coat(p, kind, rng):
    """A body feather's colour at its root and at its edge, for feathers rooted at p (as sculpted)."""
    N = len(p)
    v = rng.uniform(0.82, 1.2, N)[:, None]
    y, z = p[:, 1], p[:, 2]
    if kind == "adult":
        root, tip = BROWN * v, EDGE * v * rng.uniform(0.75, 1.2, N)[:, None]
        white = (y - 0.10 * (z - 0.03) + 0.016 * fuzz(p, 38) + rng.normal(0, 0.005, N) > 0.186) | (y < -0.178 + 0.010 * fuzz(p, 40))
        w = white[:, None]
        return np.where(w, SHADE * 1.10, root), np.where(w, WHITE * rng.uniform(0.94, 1.04, N)[:, None], tip)
    root, tip = Y_BROWN * v, Y_EDGE * v
    m = ramp(0.02, -0.03, z) * ramp(0.12, 0.05, y) * ramp(-0.30, -0.10, y)                              # its belly and back blotched with white
    m = np.maximum(m, 0.42 * ramp(0.05, 0.07, z) * ramp(0.10, 0.04, y))
    pale = (rng.random(N) < 0.62 * m)[:, None]
    return np.where(pale, Y_PALE * v * 0.8, root), np.where(pale, Y_PALE * v, mix(tip, Y_PALE, 0.25 * m[:, None]))


def bare(p, kind):
    """The skin under the feathers, soft-edged."""
    a, b = coat(p, kind, np.random.default_rng(3))
    return mix(a, b, 0.25) * 0.8


# ---------------------------------------------------------------- the wing: a thin body with rows of coverts, and the long feathers out of its back edge

class Wing:
    """Measured along it by station s (from the shoulder out, one to a flight feather) and by c, m behind the line the flight feathers are rooted on."""

    def __init__(self, bones):
        order = [f"T{i}" for i in range(M.T_N, 0, -1)] + [f"S{i}" for i in range(M.S_N, 0, -1)] + [f"P{i}" for i in range(1, 11)]
        sh = J["shoulder"]
        el = J["elbow"]
        root, d, W, g, long = [], [], [], [], []
        for k, frac in enumerate((-0.16, 0.12)):                          # at the shoulder itself
            root.append(sh + (el - sh) * frac + (0, -0.008, 0))
            d.append(M.out_dir(100))
            W.append(bones.all(1, "pelvis")[0] * (0.6 - 0.35 * k) + bones.all(1, "T3R")[0] * (0.4 + 0.35 * k))
            g.append(0.13)
            long.append(0.24)
        for n in order:
            _, at, dd, L = M.FEATHERS[n]
            root.append(at)
            d.append(dd)
            W.append(bones.all(1, n + "R")[0])
            i = int(n[1:])
            g.append({"T": 0.140, "S": 0.142}.get(n[0]) or lut(i, (1, 5, 10), (0.140, 0.135, 0.085)))
            long.append(L)
        self.order = order
        self.root, self.d, self.W, self.g, self.long = (np.array(a, dtype=float) for a in (root, d, W, g, long))
        x = self.root[:, 0]
        front = np.interp(x, (0.03, 0.10, 0.20, 0.30, 0.425, 0.50, 0.575), (0.150, 0.150, 0.144, 0.141, 0.139, 0.135, 0.121))
        self.edge = np.stack([x + np.interp(x, (0.40, 0.575), (0, 0.022)), front, self.root[:, 2] - 0.003], axis=1)
        self.lead = np.linalg.norm(self.edge - self.root, axis=1)
        self.th = np.interp(x, (0.03, 0.15, 0.225, 0.425, 0.50, 0.575), (0.034, 0.030, 0.0245, 0.0190, 0.0140, 0.0070))
        self.n = len(x)

    def get(self, a, s):
        i = np.clip(np.floor(s).astype(int), 0, self.n - 2)
        t = np.clip(s - i, 0, 1)
        t = t[:, None] if a.ndim > 1 else t
        return a[i] * (1 - t) + a[i + 1] * t

    def place(self, s, c, top, lift=0.0):
        """The point at s, c on the upper or the under surface."""
        s, c = np.broadcast_arrays(np.asarray(s, dtype=float), np.asarray(c, dtype=float))
        r, d, e, l, g, th = self.get(self.root, s), unit(self.get(self.d, s)), self.get(self.edge, s), self.get(self.lead, s), self.get(self.g, s), self.get(self.th, s)
        ahead = np.clip(-c / l, 0, 1)[:, None]
        p = r + d * np.maximum(c, 0)[:, None] + (e - r) * ahead
        v = np.clip((c + l) / (l + g), 0, 1)
        h = v ** 0.5 * (1 - v) ** 1.2 / 0.357
        z = th * h * 0.92 + 0.0030 * np.minimum(v * 8, 1) if top else -(th * h * 0.42 + 0.0030 * np.minimum(v * 8, 1))
        p[:, 2] += z - 0.10 * np.maximum(c, 0) ** 2 + (lift if top else -lift)
        return p

    def facing(self, s, c, top):
        e = 0.004
        a = self.place(s, c + e, top) - self.place(s, c - e, top)
        b = self.place(s + 0.2, c, top) - self.place(s - 0.2, c, top)
        n = unit(np.cross(a, b))
        n = np.where(n[:, 2:3] * (1 if top else -1) < 0, -n, n)
        round_ = np.clip(1 - (c + self.get(self.lead, s)) / 0.012, 0, 1)[:, None]         # rounded over at the front
        return unit(n + (0, 0.9, 0) * round_)

    def tint(self, s, c, top, kind, rng):
        N = len(s)
        v = rng.uniform(0.80, 1.22, N)[:, None]
        if kind == "adult":
            return (BROWN * v, EDGE * v * rng.uniform(0.7, 1.15, N)[:, None]) if top else (BROWN * 0.92 * v, EDGE * 0.62 * v)
        root, tip = Y_BROWN * v, Y_EDGE * v
        if top:
            pale = (rng.random(N) < 0.07)[:, None]
        else:                                                            # its wing linings are streaked with white, most at the armpit
            row = c / self.get(self.g, s)
            pale = (rng.random(N) < np.where(row > -0.05, 0.62, 0.30) * np.interp(s, (0, 6, 17, 26), (1.25, 1, 0.8, 0.2)))[:, None]
        return np.where(pale, Y_PALE * 0.8 * v, root), np.where(pale, Y_PALE * v, tip)

    def slab(self, kind, far):
        """The wing's own body, under its feathers."""
        rng = np.random.default_rng(5)
        S_ = np.linspace(0, self.n - 1, 15 if far else (self.n - 1) * 2 + 1)
        V = np.array((0, 0.10, 0.30, 0.62, 1.0)) if far else np.array((0, 0.05, 0.13, 0.25, 0.42, 0.65, 1.0))
        parts = []
        for top in (True, False):
            s, v = (a.ravel() for a in np.meshgrid(S_, V, indexing="ij"))
            c = -self.get(self.lead, s) + v * (self.get(self.lead, s) + self.get(self.g, s) * 0.96)
            P, n = self.place(s, c, top, -0.0012 * (v > 0) if not far else 0), self.facing(s, c, top)
            a, b = self.tint(s, c, top, kind, rng)
            if far:
                a, b = (np.broadcast_to(x.mean(0), x.shape) for x in (a, b))
            col = mix(a, b, 0.35) * (1.0 if far else 0.8)
            i, j = (x.ravel() for x in np.meshgrid(np.arange(len(S_) - 1), np.arange(len(V) - 1), indexing="ij"))
            k = i * len(V) + j
            F = np.concatenate([np.stack([k, k + 1, k + len(V)], 1), np.stack([k + 1, k + len(V) + 1, k + len(V)], 1)])
            F = facing(P, F, n)
            parts.append((P, F, n, col, self.get(self.W, s), PLUME))
        return parts

    def coverts(self, kind, rng):
        parts = []
        for top in (True, False):
            rows = [(-0.99 + 0.99 * j / 5.0, None) for j in range(5)] + [("m", 0.090), ("g", 1.0)]
            if not top:
                rows = rows[::2] + [rows[-2], rows[-1]][1:0] + ([rows[5]] if rows[5] not in rows[::2] else [])
            for j, (at, L) in enumerate(rows):
                step = 1.0 if at in ("m", "g") else 0.62
                s = np.arange(0.15 + 0.5 * step * (j % 2), self.n - 1.02, step) + 0
                s = np.clip(s + rng.normal(0, 0.05, len(s)), 0, self.n - 1.05)
                lead, g = self.get(self.lead, s), self.get(self.g, s)
                gap = np.linalg.norm(self.place(np.minimum(s + step, self.n - 1), np.zeros(len(s)), top) - self.place(s, np.zeros(len(s)), top), axis=1)
                if at == "g":
                    c0, long, lift = np.full(len(s), 0.004), g * rng.uniform(0.95, 1.03, len(s)) - 0.004, 0.0004
                elif at == "m":
                    c0, long, lift = np.full(len(s), -0.012), 0.55 * g + 0.012, 0.0014
                else:
                    c0, long, lift = lead * at, np.minimum(0.040 + 0.22 * lead, 0.34 * g + 0.018), 0.0020
                long = long * rng.uniform(0.92, 1.08, len(s))
                wide = np.maximum(gap * 1.65, long * (0.40 if at in ("m", "g") else 0.52))
                a, b = self.tint(s, c0, top, kind, rng)
                stray = rng.normal(0, 0.05, len(s))
                Ps, Ns, Cs = [], [], []
                for u, w, side, tone in ((0.0, 0.70, (-1, 1), 0.0), (0.45, 1.0, (-1, 1), 0.05), (0.82, 0.86, (-1, 1), 0.55), (0.95, 0.50, (-1, 1), 0.95), (1.0, 0, (0,), 1.0)):
                    c = c0 + long * u
                    q = self.place(s, c, top, lift + 0.0022 * u - (0.0016 if u == 0 else 0))
                    n = self.facing(s, c, top)
                    d = unit(self.get(self.d, s))
                    across = np.cross(d, (0, 0, 1.0))
                    for e in side:
                        Ps.append(q + across * ((wide * w * e * 0.5) + stray * long * u)[:, None] - n * (abs(e) * wide * 0.03 * (u > 0))[:, None])
                        Ns.append(unit(n + d * 0.10 * u + across * 0.16 * e))
                        Cs.append(mix(a, b, tone))
                K = len(Ps)
                P, Nn, Cc = (np.stack(x, axis=1).reshape(-1, 3) for x in (Ps, Ns, Cs))
                one = np.array([(0, 1, 3), (0, 3, 2), (2, 3, 5), (2, 5, 4), (4, 5, 7), (4, 7, 6), (6, 7, 8)])
                F = (np.arange(len(s))[:, None, None] * K + one[None]).reshape(-1, 3)
                parts.append((P, facing(P, F, Nn), Nn, Cc, np.repeat(self.get(self.W, s), K, axis=0), PLUME))
        return parts

    def flights(self, kind, bones, far):
        parts, rng = [], np.random.default_rng(11)
        for k, n in enumerate(self.order):
            _, root, d, L = M.FEATHERS[n]
            i, first = int(n[1:]), n[0]
            finger = first == "P" and i in M.FINGERS
            if kind == "young":
                L = L * (1.05 if first == "S" else 1.0)                              # its wing is a little broader
            wide = {"P": lut(i, (1, 5, 10), (0.062, 0.070, 0.050)), "S": 0.062, "T": 0.066}[first]
            tail_ = 0.0 if first == "S" else 0.3
            shape = lambda t, side: quill(t, wide, side, notch=(0.46 - 0.012 * (i - 5)) if finger else None, pointed=tail_)  # noqa: E731
            v = rng.uniform(0.88, 1.14)
            if kind == "adult":
                up, under = FLIGHT * v, mix(FLIGHT * 1.7, A(0.075, 0.066, 0.058), 0.6) * v
            else:
                up, under = FLIGHT * 1.15 * v, mix(FLIGHT * 1.9, Y_PALE, 0.10 + 0.16 * rng.random()) * v
            W = lambda t: finger_weights(bones, n + "R", "E" + n[1:] + "R", t) if finger else bones.all(len(t), n + "R")  # noqa: E731
            parts += vane(root - d * 0.012, d, L + 0.012, shape, up, under, W, far, stack=0.0011 * (len(self.order) / 2 - k) * (0.35 if first == "P" else 0.12), roll=3.0, camber=0.10, rng=rng)
        return parts


def finger_weights(bones, a, b, t):
    k = ramp(0.37, 0.58, t)[:, None]
    return bones.all(len(t), a) * (1 - k) + bones.all(len(t), b) * k


def facing(P, F, n):
    """Triangles wound to face the way their points' normals do."""
    a, b, c = P[F[:, 0]], P[F[:, 1]], P[F[:, 2]]
    back = (np.cross(b - a, c - a) * n[F].mean(1)).sum(1) < 0
    return np.where(back[:, None], F[:, ::-1], F)


def quill(t, wide, side, notch=None, pointed=0.0):
    """How far a flight feather's web reaches from its shaft at t: side 1 is its leading edge, the narrower."""
    k = (0.36 if side > 0 else 0.64) * wide
    if notch:                                                             # drawn in toward the tip, so the wing's end is fingered
        k *= (0.52 if side < 0 else 0.62) + (0.48 if side < 0 else 0.38) * (1 - ramp(notch, notch + 0.13, t))
    root = 0.30 + 0.70 * ramp(0.0, 0.16, t)
    end = np.sqrt(np.clip(1 - np.clip((t - (0.90 - 0.10 * pointed)) / (0.10 + 0.10 * pointed), 0, 1) ** 2, 0, 1))
    return k * root * end


def vane(root, d, L, shape, up, under, W, far, stack=0.0, roll=0.0, camber=0.0, rng=None, tip=None, edge=1.35, mottle=None):
    """One long feather: an upper and an under side, a pale shaft, and a web either side."""
    d = unit(np.asarray(d, dtype=float))
    lead = np.cross((0, 0, 1.0), d)
    T = np.array((0, 0.45, 0.88, 1.0)) if far else np.array((0, 0.10, 0.22, 0.34, 0.46, 0.55, 0.66, 0.78, 0.88, 0.95, 0.985, 1.0))
    X = (-1.0, 0.0, 1.0) if far else (-1.0, -0.5, -0.055, 0.055, 0.55, 1.0)
    parts = []
    for top in (True, False):
        P, n, c, tt = [], [], [], []
        for t in T:
            for x in X:
                o = float(shape(np.array(t), 1 if x > 0 else -1)) * x
                z = stack + math.tan(math.radians(roll)) * o - camber * (t * L) ** 2 - 1.6 * o * o / 0.03 * 0.10
                z += 0.0005 * (1 if top else -1) + (0.0006 if abs(x) < 0.1 and not far else 0) * (1 if top else -1)
                P.append(root + d * (L * t) + lead * o + (0, 0, z))
                n.append(np.array((0, 0, 1.0 if top else -1.0)) + lead * (0.25 * x * (1 if top else -1)) + d * (2 * camber * t * L) * (1 if top else -1))
                col = np.array(up if top else under)
                if abs(x) < 0.1 and not far:
                    col = mix(col, SHAFT * (1 if top else 1.8), 0.55) if tip is None else col * 0.93
                elif abs(x) == 1.0:
                    col = col * edge
                if tip is not None:
                    col = mix(col, tip(t, x), 1.0)
                if t > 0.93:
                    col = col * 1.12
                c.append(col)
                tt.append(t)
        P, n, c, tt = np.array(P), unit(np.array(n)), np.array(c), np.array(tt)
        i, j = (x.ravel() for x in np.meshgrid(np.arange(len(T) - 1), np.arange(len(X) - 1), indexing="ij"))
        k = i * len(X) + j
        F = np.concatenate([np.stack([k, k + 1, k + len(X)], 1), np.stack([k + 1, k + len(X) + 1, k + len(X)], 1)])
        area = np.linalg.norm(np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]), axis=1)
        parts.append((P, facing(P, F[area > 1e-9], n), n, c, W(tt), PLUME))
    return parts


def tail(kind, bones, far, rng):
    parts = []
    for i in range(M.TAIL_N):
        at, d, L = M.TAIL[f"R{i + 1}"]
        shape = lambda t, side: quill(t, 0.058, side, pointed=0.35) * (1.25 if side > 0 else 0.90)  # noqa: E731
        W = lambda t, i=i: bones.all(len(t), f"R{i + 1}R")  # noqa: E731
        if kind == "adult":
            up, under, tip = WHITE * rng.uniform(0.93, 1.0), WHITE * 0.92, None
        else:                                                              # smudged white, dark at the edges and the end
            up, under = A(0.30, 0.25, 0.19), A(0.36, 0.31, 0.25)
            blot = rng.uniform(0, 9)
            tip = lambda t, x, b=blot: mix(A(0.36, 0.31, 0.25), Y_BROWN * 0.8, float(np.clip(ramp(0.70, 0.90, np.array(t)) + 0.75 * (abs(x) > 0.9) + 0.6 * max(0, noise.noise(Vector((t * 7, x * 1.5, b)))), 0, 1)))  # noqa: E731
        parts += vane(at, d, L, shape, up, under, W, far, stack=0.0006 * (3 - i), roll=-2.0, camber=0.05, rng=rng, tip=tip, edge=0.95 if kind == "adult" else 1.0)
    return parts


# ---------------------------------------------------------------- eye

def eye(kind, bones, far):
    """A ball, coloured outward from the pupil; set to look a little ahead."""
    look = unit(A(0.90, 0.44, 0.02))
    a = unit(np.cross(look, (0, 0, 1.0)))
    b = np.cross(a, look)
    rings, n = (0, 0.40, 0.44, 0.78, 1.00, 1.08, 1.7) if not far else (0, 0.44, 1.0, 1.6), 20 if not far else 8
    iris = A(0.78, 0.60, 0.20) if kind == "adult" else A(0.17, 0.095, 0.045)
    cols = {0: CLAW * 0.4, 0.40: CLAW * 0.4, 0.44: iris * 0.75, 0.78: iris, 1.00: iris * 0.70, 1.08: CLAW, 1.6: CLAW, 1.7: CLAW}
    P, c, F = [], [], []
    for r in rings:
        for k in range(n):
            q = C.TAU * k / n
            P.append(look * math.cos(r) + (a * math.cos(q) + b * math.sin(q)) * math.sin(r))
            c.append(cols[r])
    P = np.array(P)
    for i in range(len(rings) - 1):
        for k in range(n):
            q, w = i * n + k, i * n + (k + 1) % n
            F += [(q, w, q + n), (w, w + n, q + n)]
    F = facing(P, np.array(F), P)
    if True:
        area = np.linalg.norm(np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]), axis=1)
        F = F[area > 1e-9]
    at = EYE - (0.0075, 0, 0)
    return H(at + P * EYE_R), F, P @ HR.T, np.array(c), bones.all(len(P), "head"), EYES


# ---------------------------------------------------------------- the whole bird

FIELDS = {}


def fields():
    if not FIELDS:
        FIELDS.update(trunk=trunk(), skull=skull(), lower=lower(), leg=leg())
    return FIELDS


def head_tint(h, n, kind):
    """The head's skin, in its own axes: face feathered, bill and cere horn."""
    x, y, z = np.abs(h[:, 0]), h[:, 1], h[:, 2]
    N = len(h)
    e = np.sqrt(((h - EYE * np.stack([np.sign(h[:, 0]), np.ones(N), np.ones(N)], 1)) ** 2 * (0.6, 1, 1)).sum(1))
    start = 0.0725 + 0.10 * np.clip(-z - 0.002, 0, 0.02) - 0.5 * np.clip(z - 0.010, 0, 0.01)
    bill = ramp(start - 0.0012, start + 0.0012, y)
    gape = ramp(0.0040, 0.0022, np.abs(z + 0.0125)) * ramp(0.046, 0.050, y) * (x > 0.0085)
    cere = ramp(start + 0.0165, start + 0.0145, y - 0.20 * z)
    lore = ramp(0.0105, 0.0065, np.abs(z - 0.004)) * ramp(0.058, 0.066, y) * (1 - bill)
    if kind == "adult":
        face, horn, soft, ring = WHITE * 0.92, BILL, CERE, A(0.40, 0.33, 0.17)
    else:
        face, horn, soft, ring = Y_BROWN * 1.15, Y_BILL, A(0.13, 0.105, 0.070), Y_BROWN * 0.6
    c = np.repeat(face[None], N, 0)
    c = mix(c, ring, (0.75 * lore)[:, None])
    c = mix(c, ring * 0.45, ramp(0.0135, 0.0100, e)[:, None])
    b = mix(horn * (0.90 + 0.12 * fuzz(h, 240)[:, None]), soft, cere[:, None])
    if kind == "adult":
        b = mix(b, horn * A(0.80, 0.72, 0.8), (0.6 * ramp(-0.012, -0.028, z) * (y > 0.11))[:, None])
    c = mix(c, b, bill[:, None])
    c = mix(c, soft, gape[:, None])
    c = mix(c, MOUTH * 0.7, ((n[:, 2] < -0.6) * (y > 0.066) * (x < 0.0085) * (z > -0.020) * (z < -0.006))[:, None] * 1.0)
    nostril = np.sqrt((y - 0.0835) ** 2 + ((z - 0.0085) * 1.6) ** 2)
    c = mix(c, CLAW * 2, (ramp(0.0036, 0.0018, nostril) * (x > 0.008))[:, None])
    return c, bill > 0.5


def build(kind, rig, bones, far=False):
    rng = np.random.default_rng(41)
    f = fields()
    parts, beak = [], HORN if kind == "adult" else CLAWS
    # trunk and neck
    P, F, n = skinned(f["trunk"], "trunk", 700 if far else 5200)
    ao = f["trunk"].openness(P, n)[:, None]
    col = bare(P, kind) * (0.75 + 0.25 * ao)
    if far:
        a, b = coat(P, kind, np.random.default_rng(3))
        col = mix(a, b, 0.45)
    parts.append((P, F, n, col, bones.trunk(P), PLUME))
    if not far:
        def gap(p):
            y = p[:, 1]
            return np.interp(y, (-0.20, -0.05, 0.10, 0.18, 0.27, 0.32), (0.0215, 0.0205, 0.0165, 0.0120, 0.0092, 0.0088))
        q = scatter(P, F, gap, lambda p: (p[:, 1] < 0.306) & (p[:, 1] > -0.232), rng)
        m = f["trunk"].slope(q).astype(float)
        g = gap(q)
        d = np.stack([0.22 * q[:, 0] / 0.08 * ramp(0.2, 0.0, q[:, 1]), np.full(len(q), -1.0), -0.10 * np.ones(len(q))], 1) + rng.normal(0, 0.09, (len(q), 3))
        hackle = ramp(0.13, 0.20, q[:, 1])
        L = g * mix(2.35, 3.1, hackle) * rng.uniform(0.85, 1.2, len(q))
        a, b = coat(q, kind, rng)
        fp, ff, fn, fc, who = small(q, m, d, L, g * mix(1.55, 1.15, hackle) * rng.uniform(0.9, 1.15, len(q)), a, b, rng, f=f["trunk"])
        parts.append((fp, ff, fn, fc, bones.trunk(q)[who], PLUME))
        for row in range(3):                                                 # scapulars: over the wing's root, spread or shut
            t = np.linspace(0, 1, 7 - row)
            for e in (-1, 1):
                q = np.stack([(0.030 + 0.017 * row + 0.006 * t) * e, 0.128 - 0.012 * row - 0.165 * t, 0.0865 - 0.011 * row - 0.030 * t ** 2 - 0.006 * (1 - t)], 1)
                aim = np.stack([(0.10 + 0.07 * row) * e * np.ones(len(t)), np.full(len(t), -1.0), -0.08 - 0.14 * t], 1) + rng.normal(0, 0.03, (len(t), 3))
                face = unit(np.stack([(0.35 + 0.25 * row) * e * np.ones(len(t)), 0.05 - 0.2 * t, np.ones(len(t))], 1))
                a, b = coat(q * (1, 0.6, 1), kind, rng)
                fp, ff, fn, fc, who = small(q, face, aim, 0.062 + 0.034 * t, np.full(len(t), 0.040), a, b, rng, lift=0.02)
                parts.append((fp, ff, fn, fc, bones.trunk(q)[who], PLUME))
        # the coverts of the tail
        for top in (True, False):
            for row, (y0, long, many) in enumerate(((-0.130, 0.110, 7), (-0.158, 0.125, 8), (-0.180, 0.145, 8))):
                t = np.linspace(-1, 1, many) + (row % 2) * 0.06
                x = 0.030 * t
                q = np.stack([x, y0 + 0.02 * np.abs(t), (0.040 if top else -0.018) - (0.010 if top else -0.004) * t ** 2 + (0.0 if top else 0.004) * row + 0 * t], 1)
                aim = np.stack([0.24 * t, np.full(many, -1.0), np.full(many, -0.10 if top else 0.16)], 1)
                face = unit(np.stack([0.5 * t, np.full(many, -0.12), np.full(many, 1.0 if top else -1.0)], 1))
                if kind == "adult":
                    a, b = np.repeat(SHADE[None] * 1.2, many, 0), np.repeat(WHITE[None], many, 0)
                    if row == 0:
                        a, b = coat(q * (1, 0, 0) + (0, -0.12, 0.03), kind, rng)
                else:
                    a, b = coat(q, kind, rng)
                fp, ff, fn, fc, who = small(q, face, aim, np.full(many, long), np.full(many, 0.034), a, b, rng, lift=0.0)
                parts.append((fp, ff, fn, fc, bones.all(len(fp), "tail") * 0.7 + bones.all(len(fp), "pelvis") * 0.3, PLUME))
    # head
    h, F, n = skinned(f["skull"], "skull", 700 if far else 7000)
    ao = f["skull"].openness(h, n, (0.002, 0.004, 0.008))[:, None]
    col, horn = head_tint(h, n, kind)
    col = col * (0.62 + 0.38 * ao)
    W = bones.all(len(h), "head")
    k = ramp(0.004, -0.040, h[:, 1])[:, None] * 0.6
    W = W * (1 - k) + bones.all(len(h), "neck3") * k
    parts.append((H(h), F, n @ HR.T, col, W, np.where(horn[F].mean(1) > 0.5, beak, PLUME)))
    if not far:
        def gap(p):
            return np.interp(p[:, 1], (-0.03, 0.02, 0.066), (0.0092, 0.0066, 0.0036))

        def feathered(p):
            e = np.sqrt((p[:, 1] - EYE[1]) ** 2 + (p[:, 2] - EYE[2]) ** 2)
            lore = (np.abs(p[:, 2] - 0.004) < 0.007) & (p[:, 1] > 0.060)
            mouth = (np.abs(p[:, 2] + 0.0125) < 0.004) & (p[:, 1] > 0.044)
            return (p[:, 1] < 0.0705 - 0.5 * np.clip(p[:, 2] - 0.010, 0, 0.01)) & ~((e < 0.0125) & (np.abs(p[:, 0]) > 0.012)) & ~lore & ~mouth & (p[:, 1] > -0.040)
        q = scatter(h, F, gap, feathered, rng)
        m = f["skull"].slope(q).astype(float)
        d = np.stack([0.5 * q[:, 0] / 0.03, np.full(len(q), -1.0), 0.05 - 0.8 * ramp(0.01, -0.02, q[:, 2])], 1) + rng.normal(0, 0.10, (len(q), 3))
        g = gap(q)
        v = rng.uniform(0.92, 1.05, len(q))[:, None]
        a, b = (SHADE * 1.18 * v, WHITE * v) if kind == "adult" else (Y_BROWN * v * v, Y_EDGE * 0.9 * v * v)
        fp, ff, fn, fc, who = small(q, m, d, g * 3.0 * rng.uniform(0.85, 1.15, len(q)), g * 1.25, a, b, rng, lift=0.04, f=f["skull"], sharp=0.5)
        k = ramp(0.004, -0.040, q[:, 1])[:, None] * 0.6
        W = bones.all(len(q), "head") * (1 - k) + bones.all(len(q), "neck3") * k
        parts.append((H(fp), ff, fn @ HR.T, fc, W[who], PLUME))
    h, F, n = skinned(f["lower"], "lower", 120 if far else 1100)
    inside = ((n[:, 2] > 0.4) & (np.abs(h[:, 0]) < 0.0075))[:, None]
    chin = ramp(0.0700, 0.0670, h[:, 1])[:, None]
    base = (WHITE * 0.9, BILL * 0.96) if kind == "adult" else (Y_BROWN, Y_BILL)
    col = np.where(inside, MOUTH, mix(np.broadcast_to(base[1], (len(h), 3)), base[0], chin))
    parts.append((H(h), F, n @ HR.T, col, bones.all(len(h), "jaw"), np.where((h[F][:, :, 1].mean(1) > 0.068), beak, PLUME)))
    e = eye(kind, bones, far)
    parts += [e, mirrored(e, bones)]
    # legs
    both = []
    P, F, n = skinned(f["leg"], "leg", 420 if far else 5200)
    ao = f["leg"].openness(P, n, (0.003, 0.008, 0.02))[:, None]
    line = J["ankle"] * 0.62 + J["foot"] * 0.38
    top = np.array(M.TURN @ Vector(line))[2]
    skin = ramp(top + 0.004, top - 0.004, P[:, 2] + 0.004 * fuzz(P, 120))
    claw = np.zeros(len(P))
    for nm, (deg, long, cl, r) in M.TOES.items():
        a = math.radians(deg)
        t = (P - (0.060, 0, 0)) @ np.array((math.sin(a), math.cos(a), 0))
        off = np.abs((P - (0.060, 0, 0)) @ np.array((math.cos(a), -math.sin(a), 0)))
        claw = np.maximum(claw, ramp(0.008 + long + 0.0035, 0.008 + long + 0.0060, t) * (off < 0.012) * (P[:, 2] < -M.SOLE + 0.03))
    scute = 0.86 + 0.14 * np.sin(np.linalg.norm((P - (0.060, 0, -M.SOLE + 0.012)), axis=1) * 1500)
    a, b = coat(np.zeros((len(P), 3)), kind, np.random.default_rng(3))
    col = mix(mix(a, b, 0.3) * 0.85, FOOT * scute[:, None], skin[:, None])
    col = mix(col, np.broadcast_to(CLAW, col.shape), claw[:, None]) * (0.6 + 0.4 * ao)
    mat = np.where(claw[F].mean(1) > 0.5, CLAWS, np.where(skin[F].mean(1) > 0.5, SKIN, PLUME))
    turn = S.turn("X", M.STAND)
    both.append((P @ turn, F, n @ turn, col, bones.leg(P), mat))
    if not far:
        q = scatter(P, F, lambda p: np.interp(p[:, 2], (-0.27, -0.12), (0.0095, 0.0165)), lambda p: p[:, 2] > top + 0.006, rng)
        m = f["leg"].slope(q).astype(float)
        g = np.interp(q[:, 2], (-0.27, -0.12), (0.0095, 0.0165))
        d = np.array((0, -0.28, -1.0)) + rng.normal(0, 0.10, (len(q), 3))
        a, b = coat(np.zeros((len(q), 3)), kind, rng)
        L = np.minimum(g * 2.6, np.maximum(q[:, 2] - top + 0.020, 0.012)) * rng.uniform(0.85, 1.1, len(q))
        fp, ff, fn, fc, who = small(q, m, d, L, g * 1.5, a, b * 0.9, rng, f=f["leg"], lift=0.02)
        both.append((fp @ turn, ff, fn @ turn, fc, bones.leg(q)[who], PLUME))
    # wings and tail
    w = Wing(bones)
    both += w.slab(kind, far) + w.flights(kind, bones, far) + tail(kind, bones, far, rng)
    if not far:
        both += w.coverts(kind, rng)
    for p in both:
        parts += [p, mirrored(p, bones)]
    return solid(kind + ("Far" if far else ""), parts, bones.names, rig)


def solid(name, parts, names, rig):
    """One mesh from (points, triangles, normals, colours, weights, material) pieces."""
    at, out = 0, []
    for P, F, Nn, Cc, W, m in parts:
        out.append((P, F + at, Nn, Cc, W, m if isinstance(m, np.ndarray) else np.full(len(F), m)))
        at += len(P)
    P, F, Nn, Cc, W, mat = (np.concatenate(a) for a in zip(*out))
    least = np.sort(W, axis=1)[:, -4][:, None]
    W = np.where(W >= np.maximum(least, 1e-3), W, 0)
    W /= W.sum(1, keepdims=True)
    me = bpy.data.meshes.new(name)
    me.from_pydata(P.tolist(), [], F.tolist())
    for m in MATS:
        me.materials.append(bpy.data.materials.get(m) or bpy.data.materials.new(m))
    me.polygons.foreach_set("material_index", mat.astype(np.int32))
    me.shade_smooth()
    ca = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
    ca.data.foreach_set("color", np.concatenate([np.clip(Cc, 0, 1), np.ones((len(Cc), 1))], axis=1).astype(np.float32).ravel())
    me.color_attributes.active_color = ca
    me.color_attributes.render_color_index = me.color_attributes.active_color_index
    me.normals_split_custom_set_from_vertices(Nn.tolist())
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    for i, n in enumerate(names):
        g = ob.vertex_groups.new(name=n)
        for v in np.nonzero(W[:, i] > 0)[0].tolist():
            g.add([v], W[v, i], "REPLACE")
    ob.parent = rig
    ob.modifiers.new("rig", "ARMATURE").object = rig
    print(f"{name}: {len(P)} points, {len(F)} triangles")
    return ob


# ---------------------------------------------------------------- out

def export(obs, rig, lengths):
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs + [rig]:
        o.hide_set(False)
        o.select_set(True)
    bpy.context.view_layer.objects.active = rig
    path = os.path.join(C.MODEL_OUT, "eagle.glb")
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format="GLB", export_yup=True, export_texcoords=False,
                              export_normals=True, export_materials="EXPORT", export_vertex_color="ACTIVE", export_animations=True,
                              export_animation_mode="ACTIONS", export_force_sampling=True, export_def_bones=False, export_skins=True)
    with open(os.path.join(C.MODEL_OUT, "eagle.json"), "w") as f:
        json.dump({"clips": {n: {"seconds": round(t, 4), "speed": M.SPEEDS.get(n, 0)} for n, t in lengths.items()}}, f, indent=1)
    print("wrote eagle.glb,", os.path.getsize(path) // 1024, "KB")


# from, to (about the bird's trunk), lens
VIEWS = {"side": ((3.4, 0.0, 0.10), (0, 0, -0.02), 100), "three": ((1.9, 2.6, 0.35), (0, 0, -0.02), 95), "back": ((-1.6, -2.8, 0.6), (0, 0, -0.04), 95), "front": ((0, 3.4, 0.1), (0, 0, -0.02), 95),
         "face": ((0.75, 0.85, 0.36), (0, 0.10, 0.30), 110), "profile": ((1.1, 0.10, 0.32), (0, 0.10, 0.31), 110), "feet": ((0.55, 0.75, -0.12), (0, 0.02, -0.28), 85),
         "wide": ((2.6, 3.6, 1.3), (0, 0, 0), 62), "under": ((0.3, 0.6, -2.8), (0, -0.05, 0), 62), "over": ((0.0, -1.2, 4.4), (0, -0.05, 0), 75),
         "throat": ((0.9, 0.7, 0.12), (0, 0.10, 0.26), 110), "wing": ((1.5, 0.2, 0.25), (0, 0, 0.02), 85), "nape": ((-0.7, -1.5, 0.5), (0, 0, 0.0), 85), "chest": ((0.35, 1.6, 0.25), (0, 0, 0.05), 85), "top": ((0.3, -0.3, 1.6), (0, 0, 0.0), 85), "ahead": ((0.2, 4.6, 0.2), (0, 0, 0), 62), "beam": ((4.4, 0.4, 0.2), (0, 0, 0), 62)}


def painted(name, rough):
    m = bpy.data.materials.get(name)
    n = C.Nodes(m)
    b = n.new("ShaderNodeBsdfPrincipled")
    n.link(n.new("ShaderNodeVertexColor", layer_name="Col").outputs[0], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = rough
    n.link(b.outputs[0], n.out.inputs["Surface"])


def pose(rig, turns, shift):
    for pb in rig.pose.bones:
        q = turns.get(pb.name, M.NONE)
        r = rig.data.bones[pb.name].matrix_local.to_quaternion()
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = r.inverted() @ q @ r
    r = rig.data.bones["pelvis"].matrix_local.to_quaternion()
    rig.pose.bones["pelvis"].location = r.inverted() @ shift


if __name__ == "__main__":
    C.reset()
    t = time.time()
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    heads, tails, parents = M.skeleton()
    rig = M.rig(parents, heads, tails)
    bones = Bones()
    if "look" in args:
        kind = "young" if "young" in args else "adult"
        build(kind, rig, bones, "far" in args)
        for m, r in zip(MATS, (0.85, 0.38, 0.62, 0.08, 0.38)):
            painted(m, r)
        print("built", round(time.time() - t, 1), "s")
        sc, cam = stage((900, 900), 16)
        bpy.data.objects["floor"].location.z = -3 if "air" in args else 0
        for i, a in enumerate(x for x in args if ":" in x):
            clip, u, v = a.split(":")
            clips = {n: fn for n, _, fn in M.Poser().clips()}
            turns, shift = clips[clip](float(u)) if clip in clips else ({}, Vector((0, 0, 0)))
            fly = clip not in clips or clip in ("flap", "soar")
            pose(rig, turns, shift)
            bpy.data.objects["floor"].location.z = -9 if fly else 0
            c = np.array(shift)
            frm, to, lens = VIEWS[v]
            shoot(sc, cam, f"{os.environ['EAGLE_PREVIEW']}/{i:02d}.png", tuple(c + frm), tuple(c + to), lens)
        sys.exit()
    obs = [build(k, rig, bones, far) for k in ("adult", "young") for far in (False, True)]
    print("built", round(time.time() - t, 1), "s")
    lengths = M.animate(rig, M.Poser())
    export(obs, rig, lengths)
    print("done", round(time.time() - t, 1), "s")
