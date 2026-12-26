"""Your own hands and sleeves, as you see them when you hold something: the axe (snags.py), the rod and its reel (fishing.py), the
binoculars (binoculars.py), and a helping of fish (cooking.py).

    blender -b --factory-startup -P blender/arms.py -- preview axe|rod|glass|food      (pictures only, of the hands on one of them, to $ARMS_PREVIEW)

A hand is sculpted closed round a handle, finger by finger, then skinned and thinned (sculpt.py, hiker_kit.py). The
sleeve is a surface of its own, worn over the wrist: a cuff, then cloth in folds.

It's all made for the right hand, standing by a handle that runs up +Z through the origin, the edge of the tool toward
+Y: the palm is to the right of the handle and behind it, the fingers go round the front of it and come back on the
left, and the thumb comes round the back and closes over them. The left hand is its mirror image. How it holds each thing is a
Grip; anything it holds is an oval in section, near enough.

Colors are as the hikers' are: each point has its own detail (Col), how much of your jacket and your skin goes on it
(_TINTA), and a base for the rest (_BASE). The game works out the rest (src/render/sleeves.js), and turns the arm from
the wrist on, so that it runs to your elbow however the thing is held.
"""
import math
import os
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402
import hiker_kit as K  # noqa: E402
import sculpt as S  # noqa: E402
from hiker_kit import cap, ell, mix, ramp, unit  # noqa: E402

VOX = 0.00095                      # m: the grain of the clay
HAND = 4200                        # triangles to a hand
SKIN, NAIL = 0, 1
THICK = (0.0094, 0.0097, 0.0091, 0.0081)                # the fingers, from the first to the little one
HIGH = (0.0292, 0.0100, -0.0091, -0.0268)               # and how high up the handle each is


class Grip:
    """How a hand holds something. Places round it are (degrees, how far off its surface), as seen from above, from its right side.

    size      half its width from side to side, and from front to back
    turned    how far round it the hand is from where it's sculpted (degrees)
    fingers   each one's joints, from the knuckle to the middle of the tip
    thumb     its two joints and tip, and how high each is
    high      how high up the handle each finger is; sizes: what each is closed on, if that isn't `size`
    rise      the hand lies aslant: this much higher for each m further forward
    back      the way the arm runs back from the wrist
    nail      which way the thumbnail faces, or None for straight out from the handle"""

    def __init__(self, size, turned=0.0, fingers=None, thumb=None, high=HIGH, sizes=None, rise=0.27, back=(0.242, -0.665, -0.707), nail=(-0.80, -0.42, 0.42), seed=0):
        self.size, self.turned, self.high, self.rise, self.nail, self.seed = size, turned, high, rise, nail, seed
        self.sizes = sizes or [size] * 4
        self.fingers = fingers or [
            ((-6, 0.0198), (59, 0.0192), (113, 0.0112), (170, 0.0083)), ((-7, 0.0202), (60, 0.0200), (116, 0.0115), (178, 0.0086)),
            ((-9, 0.0194), (59, 0.0186), (115, 0.0107), (177, 0.0081)), ((-12, 0.0172), (55, 0.0150), (110, 0.0095), (168, 0.0072))]
        self.thumb = thumb or [(-74, 0.0158, 0.0440), (-148, 0.0118, 0.0465), (170, 0.0238, 0.0375)]
        self.back = unit(back)
        # the palm bears on it whatever its size: sculpted for the axe's handle, it's moved out or in to meet this one
        self.off = np.array((self.edge(0) - 0.0115, 0.0189 - self.edge(-90), sum(high) / 4 - sum(HIGH) / 4))
        self.wrist = self.lift((0.0300, -0.0840, -0.0040))
        self.side, self.out = across(self.back)

    def edge(self, deg, size=None):
        """How far its surface is from its middle, that far round."""
        a, (x, y) = math.radians(deg), size or self.size
        return 1 / math.hypot(math.cos(a + math.radians(self.turned)) / x, math.sin(a + math.radians(self.turned)) / y)

    def lift(self, p):
        """A point of the hand given square to an axe's handle, as it is on this one with the hand aslant."""
        p = np.array(p, dtype=float) + self.off
        p[..., 2] += p[..., 1] * self.rise
        return p

    def spot(self, deg, off, z, size=None):
        a, q = math.radians(deg), self.edge(deg, size) + off
        y = math.sin(a) * q
        return np.array((math.cos(a) * q, y, z + y * self.rise))


def axe(thick, turned=0.0, seed=0):
    return Grip((thick * 0.72, thick * 1.18), turned, seed=seed)


def melt(a, b, k):
    """Two fields run together where they meet."""
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def across(back):
    """The wrist's own axes: across it (toward the thumb), and out of its back."""
    out = unit(np.array((1.0, 0.10, 0)) - back * np.dot((1.0, 0.10, 0), back))
    side = unit(np.cross(out, back))
    return (side if side[2] - side[1] * 0.5 > 0 else -side), out


def sculpt(g):
    """The hand's field, and what its skin is like where: [(point, reach, how red)]. g: its Grip."""
    rnd = np.random.default_rng(g.seed)
    lift, spot, side, out, BACK, WRIST = g.lift, g.spot, g.side, g.out, g.back, g.wrist
    jig = rnd.uniform(-0.0007, 0.0007, (4, 4))
    joints = [[spot(d, off, z + j, size) for (d, off), j in zip(f, js)] for f, z, size, js in zip(g.fingers, g.high, g.sizes, jig)]
    t = [lift((0.0190, -0.0600, 0.0180))] + [spot(*q) for q in g.thumb]
    ends = np.array([p for f in joints for p in f] + t + [WRIST, WRIST + BACK * 0.075, lift((0.0205, -0.052, -0.022))])
    lo, hi = ends.min(axis=0) - 0.030, ends.max(axis=0) + 0.030
    palm, near, far = (K.Clay(lo, hi, VOX) for _ in range(3))
    palm.of = near.of = far.of = SKIN
    blush, creases = [], []
    # ---- the palm: its bones fanned out from the wrist, the pads on the inside of it, and the web to the thumb
    for i, (P, r) in enumerate(zip(joints, THICK)):
        palm.add(cap(lift((0.031, -0.074, HIGH[i] * 0.50)), P[0], 0.0125, r + 0.0014), 0.013 if i else 0.02)
    palm.add(ell(lift((0.0235, -0.036, 0.001)), (0.0120, 0.040, 0.034)), 0.014)
    palm.add(ell(lift((0.0205, -0.052, -0.022)), (0.0135, 0.028, 0.0155)), 0.014)      # the heel, under the little finger
    palm.add(ell(lift((0.0135, -0.0335, 0.004)), (0.0140, 0.0165, 0.0330)), 0.012)      # where the palm bears on the handle
    palm.add(ell(mix(t[0], t[1], 0.42) + (0.000, 0.003, -0.012), (0.0160, 0.0215, 0.0235)), 0.018)      # the ball of the thumb
    palm.add(cap(t[0], t[1], 0.0165, 0.0128), 0.016)
    palm.add(cap(mix(t[0], t[1], 0.75) + (0.004, 0, -0.006), mix(lift((0.031, -0.074, 0.0146)), joints[0][0], 0.76), 0.0085, 0.0090), 0.016)
    # ---- the wrist, wider than it's thick, and the arm on into the sleeve
    for s in (-1, 1):
        a = WRIST + side * 0.0095 * s
        palm.add(cap(a - BACK * 0.012, a + BACK * 0.075, 0.0178, 0.0190), 0.020)
    palm.add(ell(WRIST + BACK * 0.012 - side * 0.018 + out * 0.012, 0.0085), 0.010)    # the knob of the wrist
    # ---- the fingers: from the knuckle to the middle joint they run on out of the hand…
    nails = []
    for P, r in zip(joints, THICK):
        push = [unit((p[0], p[1], 0)) for p in P]
        near.add(cap(P[0], P[1], r + 0.0010, r), 0.0012)
        near.add(ell((P[0] * 0.55 + P[1] * 0.45) - push[1] * 0.0035, r * 0.98), 0.0012)
        palm.add(ell(P[0] + (0.0042, 0.0020, 0), r * 0.98), 0.010)                     # the knuckle
        # …and from there round the handle, each joint a little thicker than the bone between
        far.add(ell(P[1] + push[1] * 0.0007, r * 1.03), 0.0012)
        far.add(cap(P[1], P[2], r * 0.97, r * 0.90), 0.0012)
        far.add(ell(mix(P[1], P[2], 0.5) - unit(push[1] + push[2]) * 0.0030, r * 0.90), 0.0012)
        far.add(ell(P[2], r * 0.935), 0.0012)
        far.add(cap(P[2], P[3], r * 0.89, r * 0.80), 0.0012)
        u = unit(P[3] - P[2])
        o = unit(push[3] - u * push[3].dot(u))
        far.add(ell(mix(P[2], P[3], 0.8) - o * 0.0016, r * 0.86), 0.0012)              # the pad of the tip
        nails.append((P[3], u, o, r * 0.80, r))
        blush += [(P[0] + (0.010, 0.004, 0), 0.0095, 0.8), (P[1] + push[1] * 0.007, 0.0090, 1.0), (P[2] + push[2] * 0.006, 0.0070, 0.6), (P[3] + u * 0.004, 0.0100, 0.9)]
        for q, d in ((P[1], unit(P[2] - P[0])), (P[2], unit(P[3] - P[1]))):
            creases.append((q, d, r))
    # ---- the thumb, over the first two fingers
    far.add(cap(t[1], t[2], 0.0122, 0.0110), 0.0012)
    far.add(ell(t[2], 0.0114), 0.0012)
    far.add(cap(t[2], t[3], 0.0106, 0.0090), 0.0012)
    u = unit(t[3] - t[2])
    o = np.array(g.nail if g.nail is not None else (t[3][0], t[3][1], 0.0))
    o = unit(o - u * o.dot(u))
    w = np.cross(u, o)
    far.add(ell(mix(t[2], t[3], 0.72), (0.0116, 0.0135, 0.0088), np.stack([w, u, o], axis=1)), 0.005)
    nails.append((t[3], u, o, 0.0090, 0.0118))
    blush += [(t[1], 0.012, 0.5), (t[2] + o * 0.008, 0.0100, 0.9), (t[3] + u * 0.004, 0.0110, 0.8)]
    creases.append((t[2], unit(t[3] - t[1]), 0.0112))
    # ---- together: the fingers' roots melt into the hand; the rest only touch
    c = K.Clay(lo, hi, VOX)
    c.d = melt(melt(palm.d, near.d, 0.009), far.d, 0.0020)
    thumb = K.Clay(lo, hi, VOX)
    thumb.add(cap(t[0], t[1], 0.0160, 0.0125), 0.001, SKIN)
    thumb.add(cap(t[1], t[2], 0.0122, 0.0110), 0.001, SKIN)
    c.d = np.minimum(c.d, melt(palm.d, thumb.d, 0.010))
    c.parts = palm.parts + near.parts + far.parts
    for tip, u, o, r, big in nails:            # each a plate a little proud of the skin, curved across
        w = np.cross(u, o)
        up = tip + np.outer(np.linspace(0, 0.016, 65), o)
        top = up[np.argmax(c.at(up) > 0)]
        c.add(ell(top - o * 0.0030 + u * 0.0004, (big * 0.66, big * 0.80, 0.0036), np.stack([w, u, o], axis=1)), 0.0005, NAIL)
    return c, blush, creases


def facing(c, P, e=0.0016):
    """As Field.slope(), over a wider step: the skin's own way, not the grain's."""
    g = np.stack([c.at(P + e * np.array(a)) - c.at(P - e * np.array(a)) for a in ((1, 0, 0), (0, 1, 0), (0, 0, 1))], axis=1)
    return unit(g)


def closeness(c, P, N, g):
    """How open to the light each point of a hand is, what it holds being there too: 0..1."""
    from copy import copy
    d = copy(c)
    d.d = c.d.copy()
    d.parts = []
    (ax, ay), k = g.size, math.radians(g.turned)
    big, co, si = max(ax, ay) + 0.001, math.cos(k), math.sin(k)
    d._blend(np.array((-big, -big, -0.12)), np.array((big, big, 0.09)), lambda x, y, z: (np.sqrt(((x * co - y * si) / ax) ** 2 + ((x * si + y * co) / ay) ** 2) - 1) * min(ax, ay) + 0 * z, 1e-4, False)
    return d.openness(P, N, (0.0016, 0.004, 0.009, 0.018))


def hand(g, s=1):
    """(points, faces, normals, detail, (jacket, skin), base) of the right (s = 1) or left hand, bare to a little way up the arm."""
    c, blush, creases = sculpt(g)
    c.detail = lambda P: 0.55 * ramp(0.60, 0.25, c.openness(P.astype(np.float32), c.slope(P), (0.002, 0.005)))
    ob = c.mesh("hand", HAND)
    P = S.points(ob).astype(float)
    ob.data.calc_loop_triangles()
    F = np.array([t.vertices for t in ob.data.loop_triangles], dtype=int)
    bpy.data.objects.remove(ob)
    N = facing(c, P)
    a, da, b, db = c.nearest2(P, 0.01)
    nail = a == NAIL
    shade = 0.42 + 0.58 * ramp(0.05, 0.62, closeness(c, P, N, g))      # (only true creases: a dark skin shaded any more than the light does it comes out plum when it's painted)
    red = np.zeros(len(P))
    for q, reach, k in blush:
        red = np.maximum(red, k * np.exp(-((P - q) ** 2).sum(axis=1) / reach ** 2 * 1.4))
    palmar = ramp(0.2, 0.8, -N[:, 0]) * (P[:, 0] > 0.004)
    D = np.stack([shade] * 3, axis=1) * (1 - red[:, None] * (0.02, 0.17, 0.20)) * (1 + palmar[:, None] * (0.02, 0.0, -0.02))
    for q, d, r in creases:                    # the wrinkles over each joint
        x = (P - q) @ d
        on = (np.linalg.norm(P - q, axis=1) < r * 1.35) & ~nail
        D[on] *= (1 - 0.13 * np.exp(-(x[on] / 0.0011) ** 2) - 0.08 * np.exp(-((np.abs(x[on]) - 0.0034) / 0.0010) ** 2))[:, None]
    rim = ~nail & (b == NAIL)
    D[rim] *= (1 - 0.34 * ramp(0.0020, 0.0002, db[rim] - da[rim]))[:, None]
    T = np.zeros((len(P), 2))
    T[:, 1] = 1
    B = np.zeros((len(P), 3))
    T[nail, 1] = 0.88                          # nails: paler, and pinker, whatever your skin
    B[nail] = np.array((0.095, 0.050, 0.045)) * shade[nail][:, None]
    N[nail] = unit(N[nail] + c.slope(P[nail]))
    return mirror((P, F, N, D, T, B), s)


def sleeve(g, s=1):
    """The jacket's sleeve from the cuff back, as long as a forearm; the same parts as hand()."""
    side, out, BACK, WRIST = g.side, g.out, g.back, g.wrist
    n = 30
    rows = []                                  # how far along; the radius; how dark; which color; 1: an edge, sharp on both sides
    rows += [(0.062, 0.0262, 0.20), (0.0450, 0.0285, 0.34), (0.0415, 0.0305, 0.44), (0.0405, 0.0325, 0.50), (0.0415, 0.0345, 0.50), (0.0450, 0.0356, 0.48),
             (0.0560, 0.0362, 0.46), (0.0680, 0.0362, 0.46), (0.0755, 0.0356, 0.42), (0.0775, 0.0348, 0.30)]
    cloth = len(rows)
    ts = np.concatenate([[0.0780, 0.0800, 0.0835], np.linspace(0.088, 0.30, 26), [0.36, 0.44, 0.52, 0.62]])
    rows += [(t, float(np.interp(t, (0.078, 0.080, 0.0835, 0.092, 0.13, 0.30, 0.62), (0.0352, 0.0374, 0.0390, 0.0402, 0.0420, 0.0500, 0.0600))), 1.0) for t in ts]
    rnd = np.random.default_rng(100 + g.seed)
    ph = rnd.uniform(0, math.tau, 8)
    P, A = np.zeros((len(rows), n, 3)), np.arange(n) * math.tau / n
    sink = np.zeros((len(rows), n))
    for i, (t, r, _) in enumerate(rows):
        rr = np.full(n, r)
        if i >= cloth:                         # folds: rucked up against the cuff, long and slack further back, none quite going all the way round
            tight = np.exp(-(t - 0.080) / 0.055)
            swing = 0.9 * np.sin(A + ph[0]) + 0.5 * np.sin(2 * A + ph[1])
            fold = np.sin(t * 165 + swing * 1.5 + ph[2]) * (0.55 + 0.45 * np.sin(A * 1 + ph[3] + t * 20))
            slack = np.sin(t * 62 + 2.2 * np.sin(A + ph[4]) + ph[5]) * (0.6 + 0.4 * np.sin(2 * A + ph[6]))
            soft = ramp(0.079, 0.088, t) * ramp(0.62, 0.30, t)
            push = soft * (0.0034 * tight * fold + 0.0030 * (1 - tight) * slack)
            rr = rr + push
            sink[i] = push / 0.0034
        else:
            rr = rr * (1 + 0.006 * np.sin(3 * A + ph[7]))
        c = WRIST + BACK * t
        P[i] = c + np.outer(np.cos(A) * rr * 1.10, side) + np.outer(np.sin(A) * rr * 0.93, out)
    V = P.reshape(-1, 3)
    F = []
    for i in range(len(rows) - 1):
        for k in range(n):
            a, b, c_, d = i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k
            F += [(a, b, c_), (a, c_, d)] if (i + k) % 2 else [(a, b, d), (b, c_, d)]
    F = np.array(F)
    mid = V[F].mean(axis=1)                    # facing out, all but the inside of the cuff
    fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    axis = WRIST + np.outer((mid - WRIST) @ BACK, BACK)
    plain = np.repeat(np.arange(len(rows) - 1) >= 8, n * 2)
    if ((fn * (mid - axis)).sum(axis=1)[plain]).sum() < 0:
        F, fn = F[:, ::-1], -fn
    N = np.zeros_like(V)
    for j in range(3):
        np.add.at(N, F[:, j], fn)
    N = unit(N)
    dark = np.repeat([d for *_, d in rows], n) * (1 + 0.20 * np.clip(sink.ravel(), -1.6, 0.6))
    dark[(cloth * n):(cloth + 1) * n] *= 0.6   # tucked in under the cuff
    T = np.zeros((len(V), 2))
    T[:, 0] = 1
    return mirror((V, F, N, np.stack([dark] * 3, axis=1), T, np.zeros((len(V), 3))), s)


def mirror(m, s):
    P, F, N, D, T, B = m
    return m if s > 0 else (P * (-1, 1, 1), F[:, ::-1], N * (-1, 1, 1), D, T, B)


def arm(name, mat, g, s=1, frame=None, at=(0, 0, 0), place=lambda P: P, show=None):
    """One hand and its sleeve as one object: the right (s = 1) or the left, holding on as Grip g says. frame: which ways the hand's
    right, front and up go on the tool (columns), at: where what it holds has its middle there; place(points): any last change to that.
    show: (jacket, skin) to color it for a picture."""
    parts = [hand(g, s), sleeve(g, s)]
    k, faces = 0, []
    for p in parts:
        faces.append(p[1] + k)
        k += len(p[0])
    P, N, D, T, B = (np.concatenate([p[j] for p in parts]) for j in (0, 2, 3, 4, 5))
    F = np.concatenate(faces)
    R = (np.eye(3) if frame is None else np.array(frame, dtype=float).T) @ S.turn("Z", g.turned * s)
    P, N = place(P @ R.T + at), N @ R.T
    ob = K.to_mesh(name, P, F, N, D if show is None else D * (T @ np.array(show)) + B, mat.name)
    me = ob.data
    for an, kind, val in (("_TINTA", "FLOAT2", T), ("_BASE", "FLOAT_VECTOR", B)):
        me.attributes.new(an, kind, "POINT").data.foreach_set("vector", np.asarray(val, dtype=np.float32).ravel())
    w, b = place((R @ (g.wrist * (s, 1, 1)) + at)[None])[0], R @ (g.back * (s, 1, 1))
    game = lambda v: ", ".join(f"{x:.4f}" for x in (v[0], v[2], -v[1]))  # noqa: E731
    print(f"{name} {len(F)} triangles; wrist: V({game(w)}), back: V({game(b)})     (for ARMS in the game)")
    return ob


# ---------------------------------------------------------------- pictures

EYES = {                           # for each: where to look from (Blender's axes; the first few as you do in the game), at what, and how close
    "axe": {"ready": ((-0.64, -0.38, 0.23), (0, -0.01, 0.03), 85), "back": ((-0.60, -0.32, -0.10), (0, -0.01, 0.03), 85), "thumb": ((-0.5, -0.05, 0.25), (0, -0.01, 0.13), 130), "outside": ((0.6, 0.35, 0.15), (0, -0.01, 0.13), 130)},
    "rod": {"wait": ((-0.25, -0.56, -0.40), (-0.02, 0.03, 0.02), 100), "show": ((-0.19, -0.62, 0.14), (-0.02, 0.03, 0.02), 100), "left": ((-0.6, 0.0, 0.25), (-0.02, 0.05, 0.02), 110), "right": ((0.6, 0.2, 0.2), (0, 0.02, 0.0), 110)},
    "glass": {"low": ((-0.02, -0.465, 0.04), (0, 0.07, -0.01), 80), "near": ((-0.01, -0.195, 0.13), (0, 0.07, -0.01), 80), "front": ((0.35, 0.6, 0.30), (0, 0.07, 0), 95), "under": ((0.2, -0.3, -0.5), (0, 0.07, 0), 95)},
    "food": {"low": ((-0.22, -0.56, 0.30), (0, 0, 0.02), 110), "mouth": ((-0.06, -0.31, 0.44), (0, 0, 0.02), 110), "left": ((-0.6, 0.15, 0.12), (0, 0, 0.02), 110), "right": ((0.6, 0.2, 0.1), (0, 0, 0.0), 110)},
}


def held(what, m, show):
    """The thing, and the hands on it, colored."""
    if what == "axe":
        import snags
        return [snags.axe(m), *snags.hands(m, show)]
    if what == "rod":
        import fishing as F
        rod, crank = F.rod(m)
        crank.location = F.CRANK
        return [rod, crank, *F.fists(m, show)]
    if what == "glass":
        import binoculars as G
        return [*G.binoculars(m), *G.fists(m, show)]
    import cooking as E
    from mathutils import Matrix
    bit = E.piece(m)
    bit.data.transform(Matrix.Diagonal((1.25, 1.25, 1.22, 1)) @ Matrix.Rotation(1.75, 4, "Z"))      # as render/cookingView.js has it
    return [bit, E.hand(m, show)]


def preview(folder, what):
    lin = lambda h: tuple(((int(h[i:i + 2], 16) / 255 + 0.055) / 1.055) ** 2.4 for i in (1, 3, 5))  # noqa: E731
    C.cycles(40)
    m = bpy.data.materials.new("paint")
    n = C.Nodes(m)
    col = n.new("ShaderNodeVertexColor", layer_name="Col")
    b = n.new("ShaderNodeBsdfDiffuse")
    n.link(col.outputs["Color"], b.inputs["Color"])
    n.link(b.outputs[0], n.out.inputs["Surface"])
    for o in held(what, m, (lin("#c0392b"), lin("#d8a27c"))):
        o.data.materials.clear()
        o.data.materials.append(m)
        if o.name == "handL" and what == "rod":
            import fishing as F
            o.location = F.CRANK + F.KNOB
    for energy, rot, ang in ((3.6, (0.75, -0.55, 0.3), 0.05),):
        sun = bpy.data.lights.new("sun", "SUN")
        sun.energy, sun.angle = energy, ang
        so = bpy.data.objects.new("sun", sun)
        so.rotation_euler = rot
        bpy.context.scene.collection.objects.link(so)
    w = bpy.data.worlds.new("w")
    bpy.context.scene.world = w
    w.color = (0.32, 0.35, 0.42)
    sc = bpy.context.scene
    sc.render.resolution_x = sc.render.resolution_y = 760
    sc.render.film_transparent = False
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.clip_start = 0.01
    sc.collection.objects.link(cam)
    sc.camera = cam
    import bigfoot as BF
    for name, (eye, to, lens) in EYES[what].items():
        BF.shoot(sc, cam, os.path.join(folder, f"arms_{name}.png"), eye, to, lens)


if __name__ == "__main__":
    C.reset()
    preview(os.environ["ARMS_PREVIEW"], sys.argv[-1])
