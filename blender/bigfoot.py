"""Bigfoot: about 2.7 m tall (sculpted at 2.4, then grown by SIZE); sculpted, furred and rigged.

    blender -b --factory-startup -P blender/bigfoot.py       (add  -- clay head  or  -- clay body  for pictures of the bare sculpt in $BIGFOOT_PREVIEW)

Writes assets/models/bigfoot.glb and bigfoot.json. Facing +Y here, which is -Z (three.js "forward") once exported.
One skinned mesh on a skeleton (its origin on the ground between the feet), with four looping clips:
idle, walk, lope and run (bigfoot_moves.py). Materials: "fur" (the coat, and the hide under it), "skin"
(face, palms, soles) and "eyes", all coloured by COLOR_0. The coat is solid tufts, not see-through
cards: each is a pointed lock combed along the body, shaded mostly as the body beneath it is, so the
light falls on the creature as a whole. bigfoot.json has the clips' speeds, so its feet needn't slide.
"""
import json
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector, kdtree, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402
import bigfoot_moves as M  # noqa: E402
import sculpt as S  # noqa: E402

J = {  # joints, right side (+X), standing with the arms held out from the sides
    "hip": (0.165, 0.0, 1.12), "knee": (0.185, 0.035, 0.635), "ankle": (0.19, -0.04, 0.125), "ball": (0.215, 0.16, 0.04),
    "shoulder": (0.395, -0.03, 1.87), "elbow": (0.69, -0.055, 1.515), "wrist": (0.925, 0.02, 1.165),
    "pelvis": (0, -0.02, 1.13), "spine": (0, -0.02, 1.32), "chest": (0, -0.03, 1.60), "neck": (0, 0.0, 1.95), "head": (0, 0.09, 2.08),
}
J = {k: np.array(v, dtype=float) for k, v in J.items()}
SIZE = 1.10                                # how much bigger he is than all the measurements here: his height, feet and stride alike
HEAD = np.array((0, 0.15, 2.13))           # the middle of the skull


def side(p, s):
    return (p[0] * s, p[1], p[2])


def body():
    f = S.Field((-1.12, -0.50, 0.04), (1.12, 0.48, 2.30), 0.009)
    f.ball((0, -0.03, 1.17), (0.262, 0.195, 0.21), 0.02)
    f.ball((0, 0.045, 1.37), (0.285, 0.225, 0.30), 0.14)
    f.ball((0, 0.0, 1.66), (0.325, 0.235, 0.30), 0.16)
    f.ball((0, -0.10, 1.86), (0.27, 0.155, 0.19), 0.12)                    # the hump of the upper back
    f.limb((0, -0.05, 1.90), (0, 0.10, 2.10), 0.175, 0.13, 0.12)
    for s in (-1, 1):
        P = lambda *p: side(p, s)  # noqa: E731
        Q = {k: side(v, s) for k, v in J.items()}
        f.ball(P(0.155, 0.115, 1.775), (0.19, 0.095, 0.125), 0.11, S.turn("Y", 16 * s))      # chest
        f.ball(P(0.215, -0.07, 1.60), (0.125, 0.15, 0.29), 0.12, S.turn("Y", 8 * s))          # lats
        f.limb(P(0.04, -0.05, 2.03), P(0.33, -0.04, 1.945), 0.115, 0.10, 0.12)                # trapezius
        f.ball(P(0.40, -0.03, 1.865), (0.15, 0.15, 0.165), 0.08, S.turn("Y", -35 * s))       # shoulder
        # arm
        f.limb(Q["shoulder"], Q["elbow"], 0.125, 0.088, 0.06)
        f.ball(P(0.54, 0.015, 1.695), (0.075, 0.07, 0.15), 0.05, S.turn("Y", -39 * s))       # biceps
        f.ball(P(0.555, -0.105, 1.68), (0.075, 0.065, 0.16), 0.05, S.turn("Y", -39 * s))       # triceps
        f.limb(Q["elbow"], Q["wrist"], 0.088, 0.062, 0.05)
        f.ball(P(0.755, -0.035, 1.41), (0.096, 0.098, 0.17), 0.05, S.turn("Y", -34 * s))       # forearm
        # leg
        f.ball(P(0.115, -0.125, 1.09), (0.145, 0.135, 0.15), 0.07)                            # buttock
        f.limb(Q["hip"], Q["knee"], 0.17, 0.10, 0.09)
        f.ball(P(0.185, 0.055, 0.88), (0.115, 0.095, 0.22), 0.06)                             # thigh, front
        f.ball(P(0.17, -0.06, 0.86), (0.10, 0.085, 0.20), 0.06)                               # and back
        f.ball(P(0.185, 0.075, 0.635), (0.06, 0.045, 0.07), 0.05)                             # kneecap
        f.limb(Q["knee"], Q["ankle"], 0.088, 0.058, 0.05)
        f.ball(P(0.19, -0.055, 0.475), (0.082, 0.085, 0.17), 0.05)                            # calf
    return f


def head():
    f = S.Field(HEAD + (-0.20, -0.24, -0.24), HEAD + (0.20, 0.24, 0.27), 0.0034)
    H = lambda x, y, z: HEAD + (x, y, z)  # noqa: E731
    f.ball(H(0, -0.035, 0.040), (0.118, 0.150, 0.125), 0.01)                                   # skull
    f.ball(H(0, -0.085, 0.095), (0.080, 0.130, 0.105), 0.12, S.turn("X", 14))                  # crest, highest at the back
    f.limb(H(0, -0.06, -0.03), H(0, -0.13, -0.17), 0.120, 0.15, 0.06)                          # into the neck
    f.ball(H(0, 0.040, -0.108), (0.104, 0.105, 0.066), 0.06)                                   # jaw
    f.ball(H(0, 0.105, -0.070), (0.078, 0.070, 0.062), 0.06)                                   # muzzle
    f.ball(H(0, 0.118, -0.140), (0.046, 0.036, 0.028), 0.04)                                   # chin
    f.path([H(-0.096, 0.072, 0.034), H(-0.052, 0.118, 0.049), H(0, 0.130, 0.043), H(0.052, 0.118, 0.049), H(0.096, 0.072, 0.034)],
           [0.019, 0.026, 0.023, 0.026, 0.019], 0.045)                                         # brow, a shelf over the eyes
    for s in (-1, 1):
        P = lambda x, y, z: HEAD + (x * s, y, z)  # noqa: E731
        f.ball(P(0.074, 0.075, -0.034), (0.040, 0.040, 0.028), 0.055, S.turn("Y", 20 * s))     # cheekbone
        f.ball(P(0.064, 0.080, -0.078), (0.040, 0.050, 0.045), 0.055)                          # cheek
        f.ball(P(0.048, 0.146, 0.004), (0.032, 0.028, 0.021), 0.030, cut=True)                 # eye socket
    # nose: broad and flat, the wings wider than the tip
    f.limb(H(0, 0.124, 0.026), H(0, 0.162, -0.022), 0.017, 0.022, 0.030)
    f.ball(H(0, 0.171, -0.032), (0.026, 0.020, 0.018), 0.018)
    for s in (-1, 1):
        P = lambda x, y, z: HEAD + (x * s, y, z)  # noqa: E731
        f.ball(P(0.029, 0.158, -0.036), (0.017, 0.019, 0.015), 0.016)
        f.ball(P(0.0155, 0.181, -0.046), (0.0090, 0.011, 0.0068), 0.006, S.turn("Y", -18 * s), cut=True)
    # mouth: long upper lip, a wide quiet line, a fuller lower lip
    f.ball(H(0, 0.154, -0.073), (0.054, 0.024, 0.021), 0.030)
    f.ball(H(0, 0.149, -0.109), (0.050, 0.021, 0.013), 0.020)
    line = [H(x, 0.1790 - 8.5 * x * x, -0.0915 + 0.9 * x * x - 260 * x ** 4) for x in np.linspace(-0.070, 0.070, 15)]
    f.path(line, [0.0015, 0.0025] + [0.0032] * 11 + [0.0025, 0.0015], 0.008, cut=True)
    # eyes: lids round a ball, opened by an almond
    for s in (-1, 1):
        P = lambda x, y, z: HEAD + (x * s, y, z)  # noqa: E731
        e = P(*EYE)
        f.ball(e, EYE_R + 0.0045, 0.016)
        f.path([P(0.022, 0.126, 0.014), P(0.048, 0.134, 0.0215), P(0.074, 0.108, 0.010)], [0.003, 0.0055, 0.003], 0.016)              # upper lid
        f.path([P(0.026, 0.125, -0.014), P(0.050, 0.127, -0.023), P(0.074, 0.104, -0.014)], [0.002, 0.004, 0.002], 0.016)             # bag beneath
        f.ball(e + (0.001 * s, 0.024, -0.0025), (0.0205, 0.020, 0.0094), 0.004, S.turn("Y", 8 * s), cut=True)
        # ears, mostly lost in the fur
        f.ball(P(0.121, -0.015, -0.002), (0.012, 0.026, 0.036), 0.010, S.turn("Z", -22 * s))
        f.ball(P(0.135, -0.008, 0.000), (0.008, 0.015, 0.023), 0.006, S.turn("Z", -22 * s), cut=True)
    return f


EYE, EYE_R = (0.048, 0.110, 0.002), 0.0205
BIG = {"head": 1.14, "hand": 1.2, "foot": 1.42}  # each is sculpted at one size, then grown about its joint; the feet are his namesake
J["ball"] = J["ankle"] * (1, 1, 0) + np.array((0.023, 0.182, 0.028)) * BIG["foot"]      # where the foot bends, and where it strikes: they grow with it
J["heel"] = J["ankle"] * (1, 1, 0) + np.array((0, -0.095, 0)) * BIG["foot"]


def grow(ob, c, k):
    ob.data.transform(Matrix.Translation(Vector(c)) @ Matrix.Scale(k, 4) @ Matrix.Translation(-Vector(c)))
    return ob


def hand(s):
    """The right (s = 1) or left hand, hanging relaxed, palm in, thumb forward."""
    w, e = Vector(side(J["wrist"], s)), Vector(side(J["elbow"], s))
    F = S.frame((w - e), (-s, 0.0, -0.6))      # across, along, palm side
    if F[1, 0] < 0:                            # "across" runs toward the thumb: forward
        F[:, 0] *= -1
    A = lambda a, b, c: np.array(w) + F @ np.array((a, b, c))  # noqa: E731
    f = S.Field(np.array(w) - (0.19, 0.19, 0.31), np.array(w) + (0.19, 0.19, 0.10), 0.0042)
    f.limb(A(0, -0.10, 0), A(0, 0.02, 0), 0.055, 0.046, 0.01)
    f.ball(A(0.0, 0.072, -0.002), (0.060, 0.074, 0.030), 0.045, F)
    f.ball(A(0.038, 0.050, 0.016), (0.024, 0.042, 0.022), 0.025, F)                            # heel of the thumb
    f.ball(A(-0.036, 0.055, 0.012), (0.022, 0.046, 0.020), 0.025, F)
    for i, (a, l) in enumerate(((0.043, 0.92), (0.0145, 1.02), (-0.0145, 0.96), (-0.042, 0.78))):
        p = A(a, 0.120, -0.004)
        ang = math.radians(10 + 4 * i)
        r = 0.0185 - 0.0012 * i
        pts = [p]
        for seg, bend in ((0.060, 14), (0.042, 24), (0.034, 16)):
            pts.append(pts[-1] + F @ np.array((a * 0.10, math.cos(ang), math.sin(ang))) * seg * l)
            ang += math.radians(bend)
        f.path([A(a * 0.8, 0.06, -0.012), p], [0.013, r], 0.02)                                # knuckle's tendon
        f.path(pts, [r, r * 0.95, r * 0.90, r * 0.76], 0.004)
        f.ball(pts[1], r * 1.06, 0.006)
    t = [A(0.044, 0.028, 0.012), A(0.078, 0.066, 0.026), A(0.092, 0.104, 0.036), A(0.094, 0.134, 0.044)]
    f.path(t, [0.023, 0.021, 0.019, 0.0145], 0.012)
    return f, F


def foot(s):
    a = side(J["ankle"], s)
    R = S.turn("Z", -7 * s)
    A = lambda x, y, z: np.array((a[0], a[1], 0)) + R @ np.array((x * s, y, z))  # noqa: E731  x: toward the outside
    f = S.Field(np.array((a[0] - 0.17, a[1] - 0.17, -0.02)), np.array((a[0] + 0.17, a[1] + 0.36, 0.30)), 0.0045)
    k = 1.1 / BIG["foot"]                                                                      # the ankle keeps to the shin's size
    f.limb(A(0, 0.0, 0.27 * k), A(0, 0.005, 0.10), 0.064 * k, 0.064 * k, 0.01)
    f.ball(A(0, -0.055, 0.052), (0.058, 0.072, 0.054), 0.05)                                   # heel
    f.limb(A(0, 0.02, 0.085), A(-0.012, 0.155, 0.050), 0.060, 0.040, 0.05)                     # instep
    f.ball(A(0.018, 0.09, 0.036), (0.056, 0.12, 0.038), 0.04)
    f.ball(A(-0.004, 0.175, 0.036), (0.079, 0.062, 0.034), 0.035)                              # ball of the foot
    for i, (x, y, l, r) in enumerate(((-0.054, 0.215, 0.068, 0.0270), (-0.014, 0.225, 0.056, 0.0205), (0.018, 0.218, 0.048, 0.0190),
                                      (0.046, 0.204, 0.042, 0.0175), (0.070, 0.184, 0.036, 0.0165))):
        f.path([A(x * 0.95, y - 0.03, 0.034), A(x, y + l * 0.45, 0.034), A(x * 1.03, y + l, r + 0.001)], [r, r * 0.98, r * 0.94], 0.007)
    s_, (x, y, z) = f._part((-9, -9, -9), (9, 9, 9))
    f.d = np.maximum(f.d, -(z - 0.002) * np.ones_like(f.d))                                    # flat underneath
    return f


# ---------------------------------------------------------------- the coat

HIDE, TIP, RUST, DARK = (np.array(c) for c in ((0.040, 0.021, 0.012), (0.245, 0.130, 0.064), (0.120, 0.056, 0.027), (0.050, 0.027, 0.016)))
SKIN, SKIN_DEEP, SKIN_LIT = (np.array(c) for c in ((0.135, 0.092, 0.074), (0.030, 0.018, 0.015), (0.225, 0.155, 0.122)))
BUDGET = {"body": 7000, "head": 12000, "handR": 2600, "handL": 2600, "footR": 2600, "footL": 2600}   # triangles under the fur


def ramp(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    return a + (b - a) * t


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


class Piece:
    """One sculpted part, grown to its final size: its field, and where it is."""

    def __init__(self, name, field, centre, k=1.0, frame=None):
        self.name, self.f, self.c, self.k, self.frame = name, field, np.array(centre, dtype=float), k, frame
        self.lo = self.c + (field.lo - self.c) * k
        self.hi = self.c + (field.lo + field.vox * (field.n - 1) - self.c) * k

    def back(self, p):
        return self.c + (np.asarray(p) - self.c) / self.k

    def at(self, p):
        p = np.asarray(p)
        inside = ((p > self.lo) & (p < self.hi)).all(axis=1)
        out = np.full(len(p), 1.0)
        if inside.any():
            out[inside] = self.f.at(self.back(p[inside])) * self.k
        return out

    def slope(self, p):
        return self.f.slope(self.back(p))


def bare(piece, p, n):
    """1 where skin shows (face, ears, palms, fingers, soles), 0 under fur."""
    q = piece.back(p)
    if piece.name == "head":
        h = q - HEAD
        r = (np.abs(h[:, 0]) / 0.083) ** 3.4 + (np.abs(h[:, 2] + 0.030) / np.where(h[:, 2] > -0.03, 0.082, 0.086)) ** 3.4
        w = np.array([noise.noise(Vector(v) * 45) for v in h]) * 0.16
        face = ramp(1.12, 0.92, r + w) * ramp(0.035, 0.055, h[:, 1])
        far = np.sqrt((np.abs(h[:, 0]) - 0.132) ** 2 + (h[:, 1] + 0.012) ** 2 + (h[:, 2] * 0.75) ** 2)
        return np.maximum(face, ramp(0.030, 0.022, far) * ramp(0.119, 0.124, np.abs(h[:, 0])))
    if piece.name.startswith("hand"):
        a = (q - piece.c) @ piece.frame                     # across, along, toward the palm
        palm = ramp(-0.25, 0.10, (n @ piece.frame)[:, 2]) * ramp(-0.015, 0.02, a[:, 1])
        return np.maximum(palm, np.maximum(ramp(0.085, 0.115, a[:, 1]), ramp(0.055, 0.070, a[:, 0])))
    if piece.name.startswith("foot"):
        return np.maximum(ramp(0.10, 0.145, q[:, 1] - piece.c[1]), ramp(0.062, 0.040, q[:, 2]))
    return np.zeros(len(p))


def comb(piece, p):
    """Which way the fur lies at each point, how long it is, and how far apart its tufts are."""
    N = len(p)
    d = np.tile((0.0, -0.10, -1.0), (N, 1))
    ln, gap = np.full(N, 0.11), np.full(N, 0.0235)
    x, y, z, sgn = np.abs(p[:, 0]), p[:, 1], p[:, 2], np.sign(p[:, 0])
    if piece.name == "body":
        S0, E0, W0 = J["shoulder"], J["elbow"], J["wrist"]
        ap = np.stack([x, y, z], axis=1)
        t1 = ((ap - S0) @ (E0 - S0)) / ((E0 - S0) @ (E0 - S0))
        t2 = ((ap - E0) @ (W0 - E0)) / ((W0 - E0) @ (W0 - E0))
        arm = ramp(0.02, 0.35, t1) * ramp(0.36, 0.46, x)
        along = np.where((t2 > 0)[:, None], unit(W0 - E0), unit(E0 - S0)) * np.stack([sgn, np.ones(N), np.ones(N)], axis=1)
        d = mix(d, along + (0, -0.22, 0), arm[:, None])                             # down the arm, and a little back
        ln = np.where(z > 1.70, 0.135, ln)                                          # shoulders and upper back
        ln = mix(ln, 0.085, ramp(0.05, 0.14, y) * ramp(1.05, 1.2, z))               # shorter down the front
        ln = mix(ln, 0.120 + 0.045 * np.clip(t2 * 2, 0, 1) * (t2 < 0.8), arm)       # long on the forearm
        ln = np.where(z < 0.55, 0.135, ln)                                          # shaggy shins
    elif piece.name == "head":
        h = piece.back(p) - HEAD
        up = ramp(0.02, 0.09, h[:, 2])
        d = np.stack([h[:, 0] * 2.2, -0.55 - 0.5 * up, -1.0 + 0.95 * up], axis=1)    # swept back over the crown, down past the cheeks
        chin = ramp(-0.10, -0.13, h[:, 2]) * ramp(0.02, 0.06, h[:, 1])
        d = mix(d, np.array((0, -0.12, -1.0)), chin[:, None])
        edge = np.maximum.reduce([np.abs(h[:, 0]) - 0.083, h[:, 2] - 0.052, -h[:, 2] - 0.112, 0.06 - h[:, 1]])
        near = ramp(0.0, 0.055, edge)                                               # short round the face
        ln = 0.034 + 0.062 * near + 0.030 * ramp(-0.06, -0.14, h[:, 2])
        gap = 0.0125 + 0.0075 * near
    elif piece.name.startswith("hand"):
        a = (piece.back(p) - piece.c) @ piece.frame
        d = np.tile(piece.frame[:, 1], (N, 1))
        ln = 0.095 - 0.055 * ramp(-0.02, 0.09, a[:, 1])
        gap = np.full(N, 0.0155)
    elif piece.name.startswith("foot"):
        fwd = ramp(0.10, 0.05, z)
        d = np.stack([sgn * 0.15, 0.25 + 0.9 * fwd * (y > piece.c[1] + 0.05), -1.0 + 0.6 * fwd], axis=1)
        ln = 0.045 + 0.080 * ramp(0.11, 0.21, z)           # short over the foot, so its size shows
        gap = np.full(N, 0.0175)
    return d, ln, gap


def tint(p):
    """The coat's own colour at p: rust and umber, lighter over the back and shoulders, dark on the limbs' ends."""
    k = np.array([noise.fractal(Vector((v[0] * 2.4, v[1] * 2.4, v[2] * 1.7)), 1.0, 2.0, 3) for v in p]) * 0.55 + 0.35
    c = mix(RUST, TIP, np.clip(k, 0, 1)[:, None])
    ends = np.maximum(ramp(0.75, 0.15, p[:, 2]), ramp(0.72, 0.98, np.abs(p[:, 0])))
    c = mix(c, DARK, 0.62 * ends[:, None])
    back = ramp(0.05, -0.20, p[:, 1]) * ramp(1.35, 1.80, p[:, 2]) * ramp(0.55, 0.30, np.abs(p[:, 0]))
    return mix(c, TIP * 1.12, 0.40 * back[:, None])


def scatter(piece, ob, others, rng):
    """Places for tufts, evenly spaced, closer together where the fur is short."""
    V = S.points(ob)
    T = np.array([t.vertices for t in ob.data.loop_triangles])
    A, B, D = V[T[:, 0]], V[T[:, 1]], V[T[:, 2]]
    area = np.linalg.norm(np.cross(B - A, D - A), axis=1) / 2
    n = int(area.sum() * (9000 if piece.name == "body" else 24000))
    i = rng.choice(len(T), n, p=area / area.sum())
    a, b = np.sqrt(rng.random(n))[:, None], rng.random(n)[:, None]
    p = A[i] * (1 - a) + B[i] * (a * (1 - b)) + D[i] * (a * b)
    ok = np.ones(n, bool)
    for o in others:
        ok &= o.at(p) > -0.004                              # not where another part covers it
    p = p[ok]
    p = p[bare(piece, p, piece.slope(p)) < 0.5]
    d, ln, gap = comb(piece, p)
    size, seen, keep = 0.034, {}, []
    cells, pts = np.floor(p / size).astype(int).tolist(), p.tolist()
    for j, (c, q) in enumerate(zip(cells, pts)):
        g2 = gap[j] ** 2
        if all((q[0] - r[0]) ** 2 + (q[1] - r[1]) ** 2 + (q[2] - r[2]) ** 2 > g2
               for dx in (-1, 0, 1) for dy in (-1, 0, 1) for dz in (-1, 0, 1)
               for r in seen.get((c[0] + dx, c[1] + dy, c[2] + dz), ())):
            seen.setdefault(tuple(c), []).append(q)
            keep.append(j)
    p = p[keep]
    return p, piece.slope(p), d[keep], ln[keep], gap[keep]


def tufts(field_at, spots, rng):
    """A pointed, ridged lock at each spot: two rows of left, ridge, right, then a third, then the tip."""
    p, n, d, ln, gap = spots
    N = len(p)
    stray = np.array([noise.noise_vector(Vector(v) * 5.0) for v in p]) * 0.55 + rng.normal(0, 0.16, (N, 3))      # clumps, and strays
    t = unit(d) + stray * 0.62
    t = unit(t - n * (t * n).sum(1, keepdims=True))
    across = np.cross(t, n)
    L = ln * rng.uniform(0.78, 1.28, N)
    wide = (gap * 0.66 + L * 0.040) * rng.uniform(0.8, 1.2, N)
    lift = rng.uniform(0.14, 0.34, N)
    # how shut in the root is: armpits, between the legs, under the jaw
    shut = np.mean([np.clip(field_at(p + n * h) / h, 0, 1) for h in (0.04, 0.09, 0.16)], axis=0)
    shade = ((0.60 + 0.40 * shut) * rng.uniform(0.80, 1.20, N))[:, None]
    warm = rng.normal(0, 0.06, N)
    base = tint(p) * np.stack([1 + warm, np.ones(N), 1 - warm], axis=1)

    def spine(u):
        c = p + t * (L * u)[:, None] + n * (L * lift * (u - 0.62 * u * u))[:, None]
        for _ in range(2):                                  # follow the body round: never sink into it
            c = c + n * np.maximum(0.006 + 0.02 * u - field_at(c), 0)[:, None]
        return c
    P, Nn, Cc = [], [], []
    for u, w, sink in ((0.0, 0.85, -0.010), (0.36, 1.0, 0.0), (0.72, 0.58, 0.0)):
        c, w = spine(u) + n * sink, (wide * w)[:, None]
        for sx, hump in ((-1, 0.0), (0, 0.34), (1, 0.0)):
            P.append(c + across * w * sx * 0.5 + n * w * hump)
            Nn.append(unit(n * 0.9 + across * sx * 0.42 + t * 0.10))
            Cc.append(mix(HIDE, base, 0.25 + 0.75 * min(u * 1.6, 1)) * (0.93 if sx else 1.06) * shade)
    P.append(spine(1.0))
    Nn.append(unit(n * 0.9 + t * 0.35))
    Cc.append(mix(base, TIP, 0.35) * 1.22 * shade)
    K = len(P)
    P, Nn, Cc = (np.stack(a, axis=1).reshape(-1, 3) for a in (P, Nn, Cc))
    one = []
    for a in (0, 3):
        b = a + 3
        one += [(a, a + 1, b + 1), (a, b + 1, b), (a + 1, a + 2, b + 2), (a + 1, b + 2, b + 1), (a + 2, a, b), (a + 2, b, b + 2)]
    one += [(6, 7, 9), (7, 8, 9), (8, 6, 9)]
    F = (np.arange(N)[:, None, None] * K + np.array(one)[None]).reshape(-1, 3)
    a, b, c = P[F[0]]
    if np.dot(np.cross(b - a, c - a), Nn[F[0]].mean(0)) < 0:            # wound the wrong way round
        F = F[:, ::-1]
    return P, F, Nn, Cc, np.repeat(np.arange(N), K)


def eye(s, about, k):
    """An eyeball looking ahead: pupil, amber iris, its dark rim, and a brown white."""
    c = about + (HEAD + np.array((EYE[0] * s, EYE[1], EYE[2])) - about) * k
    r, m = EYE_R * k, 20
    rings = ((13, (0.004, 0.003, 0.003)), (16, (0.13, 0.052, 0.015)), (32, (0.23, 0.105, 0.028)), (37, (0.030, 0.014, 0.008)),
             (43, (0.12, 0.080, 0.060)), (70, (0.13, 0.08, 0.06)), (110, (0.08, 0.05, 0.04)))
    P, Cc = [c + (0, r, 0)], [rings[0][1]]
    for deg, col in rings:
        a = math.radians(deg)
        for i in range(m):
            b = C.TAU * i / m
            P.append(c + r * np.array((math.sin(a) * math.cos(b), math.cos(a), math.sin(a) * math.sin(b))))
            Cc.append(col)
    F = [(0, 1 + (i + 1) % m, 1 + i) for i in range(m)]
    for j in range(len(rings) - 1):
        for i in range(m):
            a, b = 1 + j * m + i, 1 + j * m + (i + 1) % m
            F += [(a, b, b + m), (a, b + m, a + m)]
    P = np.array(P)
    return P, np.array(F), unit(P - c), np.array(Cc)


# ---------------------------------------------------------------- the skeleton

def skeleton():
    heads, tails, parents = {}, {}, {}

    def bone(n, a, b, parent):
        heads[n], tails[n], parents[n] = tuple(a), tuple(b), parent
    bone("root", (0, 0, 0), (0, 0.25, 0), None)
    bone("pelvis", J["pelvis"], J["spine"], "root")
    bone("spine", J["spine"], J["chest"], "pelvis")
    bone("chest", J["chest"], J["neck"], "spine")
    bone("neck", J["neck"], J["head"], "chest")
    bone("head", J["head"], J["head"] + (0, 0.02, 0.30), "neck")
    for s, t in ((1, "R"), (-1, "L")):
        q = {k: np.array(side(v, s)) for k, v in J.items()}
        w = unit(q["wrist"] - q["elbow"])
        knuckles = q["wrist"] + w * 0.12 * BIG["hand"]
        bone("clavicle" + t, (0.08 * s, 0.0, 1.88), q["shoulder"], "chest")
        bone("upperArm" + t, q["shoulder"], q["elbow"], "clavicle" + t)
        bone("foreArm" + t, q["elbow"], q["wrist"], "upperArm" + t)
        bone("hand" + t, q["wrist"], knuckles, "foreArm" + t)
        bone("fingers" + t, knuckles, knuckles + w * 0.13, "hand" + t)
        bone("thigh" + t, q["hip"], q["knee"], "pelvis")
        bone("shin" + t, q["knee"], q["ankle"], "thigh" + t)
        bone("foot" + t, q["ankle"], q["ball"], "shin" + t)
        bone("toes" + t, q["ball"], q["ball"] + (0, 0.12, 0), "foot" + t)
    return heads, tails, parents


def weigh(piece, p, names):
    """How much each bone moves each point of the head, a hand or a foot: (n, bones)."""
    W = np.zeros((len(p), len(names)))
    ix = {n: i for i, n in enumerate(names)}
    q, t = piece.back(p), piece.name[-1]
    if piece.name == "head":
        h = q - HEAD
        low = ramp(-0.05, -0.17, h[:, 2] + 0.55 * np.clip(h[:, 1], -0.06, 0.2))       # the throat and nape stay with the neck
        W[:, ix["head"]], W[:, ix["neck"]] = 1 - low, low
    elif piece.name.startswith("hand"):
        a = (q - piece.c) @ piece.frame
        fore, fin = ramp(0.015, -0.045, a[:, 1]), ramp(0.095, 0.135, a[:, 1]) * ramp(0.066, 0.052, a[:, 0])
        W[:, ix["foreArm" + t]], W[:, ix["fingers" + t]], W[:, ix["hand" + t]] = fore, fin, 1 - fore - fin
    else:
        up, toe = ramp(0.105, 0.185, q[:, 2]), ramp(0.165, 0.225, q[:, 1] - piece.c[1])
        W[:, ix["shin" + t]], W[:, ix["toes" + t]], W[:, ix["foot" + t]] = up, toe * (1 - up), (1 - toe) * (1 - up)
    return W


def heat(ob, rig, names):
    """The body's weights, spread from its bones by Blender."""
    for b in rig.data.bones:
        b.use_deform = b.name.rstrip("LR") not in ("root", "fingers", "toes", "hand", "foot", "head")
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.parent_set(type="ARMATURE_AUTO")
    W = np.zeros((len(ob.data.vertices), len(names)))
    gn = {g.index: names.index(g.name) for g in ob.vertex_groups}
    for v in ob.data.vertices:
        for g in v.groups:
            W[v.index, gn[g.group]] = g.weight
    for b in rig.data.bones:
        b.use_deform = True
    lost = int((W.sum(1) < 0.01).sum())
    print("body points no bone reached:", lost)
    assert lost < 20, "the bones' heat did not spread through the body"
    return W


# ---------------------------------------------------------------- putting it together

def build():
    rng = np.random.default_rng(1967)
    neck = J["neck"] + (0, 0.02, 0.05)
    hr, hl = hand(1), hand(-1)
    ank = J["ankle"]
    pieces = [Piece("body", body(), (0, 0, 0)), Piece("head", head(), neck, BIG["head"]),
              Piece("handR", hr[0], J["wrist"], BIG["hand"], hr[1]), Piece("handL", hl[0], side(J["wrist"], -1), BIG["hand"], hl[1]),
              Piece("footR", foot(1), (ank[0], ank[1], 0), BIG["foot"]), Piece("footL", foot(-1), (-ank[0], ank[1], 0), BIG["foot"])]
    field_at = lambda p: np.min([o.at(p) for o in pieces], axis=0)  # noqa: E731
    heads, tails, parents = skeleton()
    rig = M.rig(parents, heads, tails)
    names = list(heads)
    parts, at, count = [], 0, 0

    def put(P, F, Nn, Cc, W, mat):
        nonlocal at
        parts.append((P, F + at, Nn, Cc, W, mat if isinstance(mat, np.ndarray) else np.full(len(F), mat)))
        at += len(P)
    for pc in pieces:
        ob = grow(pc.f.mesh(pc.name, BUDGET[pc.name]), pc.c, pc.k)
        ob.data.calc_loop_triangles()
        P = S.points(ob).astype(float)
        F = np.array([t.vertices for t in ob.data.loop_triangles])
        n = pc.slope(P)
        b = bare(pc, P, n)
        ao = pc.f.openness(pc.back(P), n, (0.004, 0.010, 0.025, 0.05))[:, None]
        mottle = np.array([noise.fractal(Vector(v) * 26, 1.0, 2.0, 3) for v in P])[:, None] * 0.16
        skin = mix(SKIN_DEEP, mix(SKIN, SKIN_LIT, ramp(0.86, 1.0, ao) * 0.5), ramp(0.25, 0.95, ao)) * (1 + mottle)
        col = mix(HIDE * 1.5 * (0.5 + 0.5 * ao), skin, ramp(0.25, 0.75, b)[:, None])
        spots = scatter(pc, ob, [o for o in pieces if o is not pc], rng)
        if pc.name == "body":
            W = heat(ob, rig, names)
            tree = kdtree.KDTree(len(P))
            for i, v in enumerate(P):
                tree.insert(v, i)
            tree.balance()
            R = np.zeros((len(spots[0]), len(names)))         # each tuft goes with the hide it grows from
            for i, v in enumerate(spots[0]):
                for _, j, dist in tree.find_n(v, 3):
                    R[i] += W[j] / (dist + 0.004)
        else:
            W, R = weigh(pc, P, names), weigh(pc, spots[0], names)
        put(P, F, n, col, W, (b[F].mean(1) > 0.5).astype(int))
        TP, TF, TN, TC, who = tufts(field_at, spots, rng)
        put(TP, TF, TN, TC, R[who], 0)
        count += len(spots[0])
        bpy.data.objects.remove(ob)
    for s in (-1, 1):
        P, F, Nn, Cc = eye(s, neck, BIG["head"])
        W = np.zeros((len(P), len(names)))
        W[:, names.index("head")] = 1
        put(P, F, Nn, Cc, W, 2)
    P, F, Nn, Cc, W, mat = (np.concatenate(a) for a in zip(*parts))
    least = np.sort(W, axis=1)[:, -4][:, None]                # four bones a point at most, adding to one
    W = np.where(W >= np.maximum(least, 1e-4), W, 0)
    W /= W.sum(1, keepdims=True)
    me = bpy.data.meshes.new("bigfoot")
    me.from_pydata(P.tolist(), [], F.tolist())
    for name in ("fur", "skin", "eyes"):
        me.materials.append(bpy.data.materials.new(name))
    me.polygons.foreach_set("material_index", mat.astype(np.int32))
    me.shade_smooth()
    ca = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
    ca.data.foreach_set("color", np.concatenate([np.clip(Cc, 0, 1), np.ones((len(Cc), 1))], axis=1).astype(np.float32).ravel())
    me.color_attributes.active_color = ca
    me.color_attributes.render_color_index = me.color_attributes.active_color_index
    me.normals_split_custom_set_from_vertices(Nn.tolist())
    ob = bpy.data.objects.new("bigfoot", me)
    bpy.context.scene.collection.objects.link(ob)
    for i, n in enumerate(names):
        g = ob.vertex_groups.new(name=n)
        for v in np.nonzero(W[:, i] > 0)[0].tolist():
            g.add([v], W[v, i], "REPLACE")
    ob.parent = rig
    ob.modifiers.new("rig", "ARMATURE").object = rig
    print(f"{count} tufts, {len(P)} points, {len(F)} triangles, {P[:, 2].max():.2f} m tall")
    return ob, rig


def export(ob, rig, lengths):
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    rig.scale = (SIZE, SIZE, SIZE)                            # carried by the skeleton's own node, so whoever loads him gets his true size
    path = os.path.join(C.MODEL_OUT, "bigfoot.glb")
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format="GLB", export_yup=True, export_texcoords=False,
                              export_normals=True, export_materials="EXPORT", export_vertex_color="ACTIVE", export_animations=True,
                              export_animation_mode="ACTIONS", export_force_sampling=True, export_def_bones=False, export_skins=True)
    top = max(v.co.z for v in ob.data.vertices)
    with open(os.path.join(C.MODEL_OUT, "bigfoot.json"), "w") as f:
        json.dump({"height": round(top * SIZE, 3),
                   "moment": {"knock": round(M.KNOCK * M.KNOCK_AT, 3), "throw": round(M.THROW * M.THROW_AT, 3)},      # s into the clip: the blow lands, the rock flies
                   "clips": {n: {"seconds": round(t, 4), "speed": round(M.GAITS[n]["v"] * M.GAITS[n]["T"] / t * SIZE, 3) if n in M.GAITS else 0} for n, t in lengths.items()}}, f, indent=1)
    print("wrote bigfoot.glb,", os.path.getsize(path) // 1024, "KB")


# ---------------------------------------------------------------- pictures

def stage(res=(900, 1100), samples=24):
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE"                      # on the graphics card: far quicker than Cycles here
    sc.eevee.taa_render_samples = samples
    sc.eevee.use_raytracing = True
    sc.view_settings.view_transform = "Standard"
    fl = bpy.data.meshes.new("floor")
    fl.from_pydata([(-30, -30, 0), (30, -30, 0), (30, 30, 0), (-30, 30, 0)], [], [(0, 1, 2, 3)])
    m = bpy.data.materials.new("floor")
    n = C.Nodes(m)
    b = n.new("ShaderNodeBsdfPrincipled")
    b.inputs["Base Color"].default_value = (0.16, 0.17, 0.13, 1)
    b.inputs["Roughness"].default_value = 1
    n.link(b.outputs[0], n.out.inputs["Surface"])
    fl.materials.append(m)
    sc.collection.objects.link(bpy.data.objects.new("floor", fl))
    for name, e, ang, rot, col in (("sun", 3.6, 0.06, (math.radians(52), 0, math.radians(142)), (1, 0.93, 0.82)),
                                   ("rim", 1.6, 0.2, (math.radians(65), 0, math.radians(-50)), (0.7, 0.82, 1))):
        l = bpy.data.lights.new(name, "SUN")
        l.energy, l.angle, l.color = e, ang, col
        o = bpy.data.objects.new(name, l)
        o.rotation_euler = rot
        sc.collection.objects.link(o)
    sc.world = bpy.data.worlds.new("w")
    sc.world.color = (0.36, 0.42, 0.50)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.render.resolution_x, sc.render.resolution_y = res
    return sc, cam


def shoot(sc, cam, path, frm, to, lens=60, res=None):
    if res:
        sc.render.resolution_x, sc.render.resolution_y = res
    cam.location = frm
    cam.data.lens = lens
    cam.rotation_euler = (Vector(to) - Vector(frm)).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


def clay(out, what):
    """Bare shapes, to judge the sculpt: `-- clay head`, `-- clay body`."""
    import time
    t = time.time()
    obs = []
    neck = J["neck"] + (0, 0.02, 0.05)
    if "head" in what:
        obs.append(grow(head().mesh("head", 40000), neck, BIG["head"]))
        for s in (-1, 1):
            bpy.ops.mesh.primitive_uv_sphere_add(radius=EYE_R, location=HEAD + np.array((EYE[0] * s, EYE[1], EYE[2])), segments=32, ring_count=16)
            bpy.ops.object.transform_apply()
            obs.append(grow(bpy.context.object, neck, BIG["head"]))
    if "body" in what:
        obs.append(body().mesh("body", 1e9))
        for s in (-1, 1):
            obs.append(grow(hand(s)[0].mesh("hand", 1e9), side(J["wrist"], s), BIG["hand"]))
            obs.append(grow(foot(s).mesh("foot", 1e9), (J["ankle"][0] * s, J["ankle"][1], 0), BIG["foot"]))
    m = bpy.data.materials.new("clay")
    n = C.Nodes(m)
    b = n.new("ShaderNodeBsdfPrincipled")
    b.inputs["Base Color"].default_value = (0.42, 0.30, 0.24, 1)
    b.inputs["Roughness"].default_value = 0.6
    n.link(b.outputs[0], n.out.inputs["Surface"])
    for o in obs:
        o.data.materials.clear()
        o.data.materials.append(m)
        o.data.shade_smooth()
    print("sculpted", round(time.time() - t, 1), "s")
    sc, cam = stage((560, 680), 12)
    if "body" in what:
        shoot(sc, cam, out + "/clay_front.png", (0.0, 7.5, 1.5), (0, 0, 1.2), 85)
        shoot(sc, cam, out + "/clay_side.png", (6.5, 3.2, 1.5), (0, 0, 1.2), 85)
        shoot(sc, cam, out + "/clay_back.png", (-4, -6.2, 1.8), (0, 0, 1.2), 85)
    else:
        shoot(sc, cam, out + "/clay_face.png", (0.15, 1.9, 2.15), (0, 0.1, 2.14), 85)
        shoot(sc, cam, out + "/clay_face2.png", (1.2, 1.4, 2.25), (0, 0.1, 2.14), 85)
        shoot(sc, cam, out + "/clay_face3.png", (1.9, 0.12, 2.15), (0, 0.1, 2.14), 85)
    print("done", round(time.time() - t, 1), "s")


if __name__ == "__main__":
    C.reset()
    out = os.environ.get("BIGFOOT_PREVIEW", "")
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if "clay" in args:
        clay(out, args)
        sys.exit()
    import time
    t = time.time()
    ob, rig = build()
    print("built", round(time.time() - t, 1), "s")
    lengths = M.animate(rig, M.Poser(J))
    export(ob, rig, lengths)
    print("done", round(time.time() - t, 1), "s")
