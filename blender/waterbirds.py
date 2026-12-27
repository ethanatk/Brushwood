"""The birds that live on the water, as they are at the end of March:

loon        common loon, 0.80 m from bill to tail and 1.30 m across the wings. "summer": black and white, checkered; "winter": gray and white. In March there are both.
harlequin   harlequin duck, 0.42 m. "drake": slate and chestnut with white marks edged in black; "hen": brown, with white spots on her face.
goldeneye   Barrow's goldeneye, 0.47 m. "drake": black and white, a white crescent on his face; "hen": gray, with a brown head and a yellow bill.

    blender -b --factory-startup -P blender/waterbirds.py -- loon       (or harlequin, or goldeneye; birds.py says what else it takes)

Writes assets/models/<name>.glb and .json. All are sculpted about 0.6 m long and brought to size by birds.py at the end (Species' `scale`): the measures here are in those
metres, but for the paths of diving, coming up, taking off and coming down, which are in real ones. The water is at z = 0 in every clip that begins or ends on it.
White marks with hard edges are strips laid on the plumage (Marks), so they stay crisp however few triangles are under them.
"""
import math
import os
import sys

import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import birds  # noqa: E402
import birds_moves as M  # noqa: E402
import sculpt as S  # noqa: E402
import songbirds as Small  # noqa: E402
from bigfoot_moves import X, Y, Z, cos, rot, sin, smooth  # noqa: E402
from birds import A, CLAWS, PLUME, SKIN, facing, fuzz, mix, ramp, unit  # noqa: E402
from birds_moves import FPS, lerp  # noqa: E402

LAY = {"hum": ((0.040, -0.990, -0.100), (0.86, 0.12, 0.50)), "fore": ((-0.060, 0.990, -0.090), (0.92, 0.16, 0.30)), "hand": ((0.020, -0.990, 0.050), (0.90, 0.14, 0.36)),
       "P": ((0.010, 0.060), (-0.120, 0.100)), "S": ((0.040, 0.030), (-0.130, 0.060)), "T": ((-0.120, 0.050), (-0.100, 0.040))}


class Species(M.Species):
    def J_foot(self):
        at = self.turn @ Vector(self.J["foot"])                    # a loon's are far behind the middle of it, not under it
        return np.array((at.x, at.y, -self.sole + 0.006))


def species(name, scale, stand, sole, afloat, neck, tail, tail_long, wing, legs, toes, p_long, s_long, t_long, tail_step=0.003, tail_open=5.0, face=8, lay=None):
    (h1, h2, h3, h4), (sh, el, wr, tip) = neck, wing
    return Species(
        name, stand=stand, sole=sole, afloat=afloat, scale=scale, face=face, neck_rest=math.degrees(math.atan2(h4[1] - h1[1], h4[0] - h1[0])), lay={**LAY, **(lay or {})}, web=True,
        joints={"neck1": (0, *h1), "neck2": (0, *h2), "neck3": (0, *h3), "head": (0, *h4), "tail": (0, *tail), "shoulder": sh, "elbow": el, "wrist": wr, "tip": tip},
        legs=legs, toes=toes, p_dir=(80, 73, 65, 56.5, 47.5, 38.5, 30, 22, 15, 9), p_long=p_long, s_n=9, s_dir=(84, 97), s_long=s_long, t_long=t_long,
        tail_n=7, tail_long=tail_long, tail_open=tail_open, tail_step=tail_step)


LOON = species(
    "loon", 1.33, stand=0, sole=0.146, afloat=0.024, neck=((0.112, 0.012), (0.142, 0.036), (0.170, 0.064), (0.196, 0.094)), tail=(-0.196, 0.006), tail_long=0.058,
    wing=((0.050, 0.092, 0.030), (0.150, 0.040, 0.033), (0.272, 0.100, 0.034), (0.350, 0.090, 0.033)),
    legs={"hip": (0.026, -0.120, -0.008), "knee": (0.044, -0.104, -0.024), "ankle": (0.050, -0.166, -0.062), "foot": (0.050, -0.158, -0.138)},
    toes={"in": (-22, 0.062, 0.006, 0.0040), "mid": (4, 0.078, 0.007, 0.0040), "out": (28, 0.080, 0.006, 0.0040), "back": (176, 0.012, 0.004, 0.0030)},
    p_long=(0.092, 0.098, 0.106, 0.116, 0.127, 0.138, 0.147, 0.153, 0.156, 0.152), s_long=(0.088, 0.088), t_long=(0.090, 0.088, 0.082))


DUCK_LEGS = {"hip": (0.038, -0.034, -0.030), "knee": (0.052, -0.006, -0.052), "ankle": (0.046, -0.036, -0.078), "foot": (0.042, 0.0, -0.108)}
DUCK_TOES = {"in": (-26, 0.050, 0.006, 0.0036), "mid": (3, 0.062, 0.007, 0.0036), "out": (29, 0.058, 0.006, 0.0034), "back": (176, 0.012, 0.004, 0.0028)}
DUCK_WING = ((0.050, 0.070, 0.030), (0.140, 0.026, 0.033), (0.248, 0.080, 0.034), (0.318, 0.070, 0.033))
HARLEQUIN = species(
    "harlequin", 0.72, stand=24, sole=0.116, afloat=0.018, neck=((0.088, 0.016), (0.104, 0.036), (0.119, 0.057), (0.133, 0.078)), tail=(-0.150, 0.014), tail_long=0.118,
    wing=DUCK_WING, legs=DUCK_LEGS, toes=DUCK_TOES, tail_step=0.009,
    p_long=(0.096, 0.101, 0.108, 0.117, 0.127, 0.137, 0.145, 0.150, 0.152, 0.148), s_long=(0.092, 0.094), t_long=(0.104, 0.100, 0.090))
GOLDENEYE = species(
    "goldeneye", 0.80, stand=24, sole=0.116, afloat=0.020, neck=((0.090, 0.016), (0.108, 0.036), (0.125, 0.057), (0.141, 0.078)), tail=(-0.156, 0.012), tail_long=0.092,
    wing=DUCK_WING, legs=DUCK_LEGS, toes=DUCK_TOES,
    p_long=(0.094, 0.099, 0.106, 0.115, 0.125, 0.135, 0.143, 0.149, 0.151, 0.147), s_long=(0.090, 0.092), t_long=(0.104, 0.100, 0.090))


# ---------------------------------------------------------------- how they look

class Marks:
    """Strips and squares of one colour laid on the bird's right side: points are moved to its surface, and follow it."""

    def __init__(self, mk, head=False):
        self.mk, self.head, self.f, self.parts = mk, head, mk.f["skull" if head else "trunk"], []

    def onto(self, q, up):
        for _ in range(8):
            q = q - self.f.slope(q) * (self.f.at(q) - up)[:, None]
        return q, self.f.slope(q).astype(float)

    def sheet(self, G, colour, up):
        """G: a grid of points (rows, across, 3)."""
        r, m = G.shape[:2]
        P, n = self.onto(G.reshape(-1, 3), up)
        P[:, 0] = np.maximum(P[:, 0], -0.0002)                                                # (not over the middle: the other side has its own)
        i, j = (x.ravel() for x in np.meshgrid(np.arange(r - 1), np.arange(m - 1), indexing="ij"))
        k = i * m + j
        F = np.concatenate([np.stack([k, k + 1, k + m], 1), np.stack([k + 1, k + m + 1, k + m], 1)])
        W = self.mk.trunk_w(self.mk.H(P) if self.head else P)
        if self.head:
            Q, n = self.mk.H(P), n @ self.mk.HR.T
        else:
            Q = P
        self.parts.append((Q, facing(Q, F, n), n, np.tile(colour, (len(P), 1)) * 1.0, W, PLUME))

    def strip(self, pts, wide, colour, up=0.0035, n=14, across=4):
        """Along a line through pts, as wide as `wide` says there."""
        pts, t = np.array(pts, dtype=float), np.linspace(0, 1, n)
        at = np.linspace(0, 1, len(pts))
        c = np.stack([self._curve(at, pts[:, i], t) for i in range(3)], 1)
        w = np.interp(t, np.linspace(0, 1, len(wide)), wide)
        c, m = self.onto(c, up)
        side = unit(np.cross(np.gradient(c, axis=0), m))
        e = np.linspace(-0.5, 0.5, across)
        self.sheet(c[:, None] + side[:, None] * (w[:, None] * e[None])[..., None], colour, up)

    @staticmethod
    def _curve(at, v, t):
        if len(at) < 3:
            return np.interp(t, at, v)
        return np.polyval(np.polyfit(at, v, len(at) - 1), t) if len(at) < 5 else np.interp(t, at, v)

    def spot(self, c, r, colour, up=0.0035, n=12):
        """Round; r: a radius, or two (along the body, and up it)."""
        c, m = self.onto(np.array([c], dtype=float), up)
        a = unit(np.cross(m, (0, 0, 1.0)) + 1e-6)
        b = np.cross(m, a)
        r = np.array(r) * np.ones(2)
        t = np.linspace(0, 2 * np.pi, n + 1)
        ring = np.stack([c[0] + a[0] * math.cos(q) * r[0] + b[0] * math.sin(q) * r[1] for q in t])
        self.sheet(np.stack([np.tile(c, (n + 1, 1)) + (ring - c) * k for k in (0.02, 0.6, 1.0)]), colour, up)


class Look(Small.Look):
    """The small birds' soft body and head, on a longer neck, and at home on the water."""
    LEG = (0.024, 0.016, 0.0100, 0.0056)
    CUFF, NAPE, MELT = 0.012, -0.020, 0.012
    FACES, LEG_FACES, CHIN_FACES = (6000, 5600), 1700, 420
    COVER, CHORD = (0.050, 0.030), (0.05, 0.045, 0.03)
    THICK = (0.021, 0.017, 0.0115, 0.0042)
    WIDE, POINT, TAIL_WIDE = (0.030, 0.028, 0.021, 0.034), 0.75, 0.028
    ROUGH = (0.72, 0.34, 0.50, 0.05, 0.36)
    GAP, ZOOM = 0.0108, 0.70
    FEATHERED = 0.50                                          # how far up the neck its feathers show
    EDGE = 0.05                                               # how sharp a change of colour may be under a small feather

    def __init__(self, sp):
        super().__init__(sp)
        a, b = sp.J["neck1"], sp.J["head"]
        self.up = unit(b - a)
        self.long = np.linalg.norm(b - a)
        self.ahead = A(0, self.up[2], -self.up[1])                        # square to the neck, out of its throat

    def trunk(self):
        f, J = S.Field((-0.13, -0.28, -0.12), (0.13, 0.26, 0.19), 0.0021), self.sp.J
        self.body(f)
        f.path([J["neck1"] + (0, -0.020, -0.012), J["neck1"] + (0, 0.004, 0), J["neck2"], J["neck3"], J["head"] + (0, -0.004, -0.006)], list(self.NECK), 0.03)
        self.f = f
        return f

    def skull(self):
        rx, ry, rz = self.HEAD
        f = S.Field((-rx - 0.022, -0.050, -rz - 0.034), (rx + 0.022, self.BILL[-1][0] + 0.012, rz + 0.024), 0.0009)
        f.ball((0, 0.002, 0.002), (rx, ry, rz), 0.01)
        f.ball((0, ry * 0.58, -0.002), (rx * 0.74, ry * 0.68, rz * 0.66), 0.018)
        self.crown(f)
        y, z, r = self.EYE_AT
        xs = np.linspace(0, rx * 1.3, 160)
        d = f.at(np.stack([xs, np.full(160, y), np.full(160, z)], 1))
        self.EYE = A(xs[np.argmax(d > 0)] - 0.42 * r, y, z)
        for s in (-1, 1):
            f.ball(self.EYE * (s, 1, 1) + (0.0038 * s, 0.0004, 0), (r * 0.95, r * 1.10, r * 1.02), 0.003, cut=True)
        for a, b in zip(self.BILL, self.BILL[1:]):
            for t in np.linspace(0, 1, 5, endpoint=False):
                y, z, h, w = (np.array(a) + (np.array(b) - a) * t)
                f.ball((0, y, z), (w, max(h * 0.8, 0.0012), h), 0.004)
        return f

    def crown(self, f):
        pass

    def lower(self):
        f = S.Field((-0.024, 0.000, -0.034), (0.024, self.JAW[-1][0] + 0.010, 0.006), 0.0008)
        for a, b in zip(self.JAW, self.JAW[1:]):
            for t in (0, 0.5):
                y, z, h, w = (np.array(a) + (np.array(b) - a) * t)
                f.ball((0, y, z), (w, 0.0075, h), 0.004)
        return f

    def nape(self, p):
        """Of points: how far up the neck they are (0 at its root, 1 at the head), and how far toward the throat (m)."""
        d = p - self.sp.J["neck1"]
        return d @ self.up / self.long, d @ self.ahead

    # ------------------------------------------------------------ what's laid on the body
    def feathers(self, P, F, f, kind, rng):
        gap = lambda p: np.interp(self.nape(p)[0], (-0.1, 0.5), (self.GAP, self.GAP * 0.62))  # noqa: E731
        q = birds.scatter(P, F, gap, lambda p: (p[:, 1] > self.sp.J["tail"][1] - 0.02) & ((self.own(p)[:, 1] < -0.018) | (self.own(p)[:, 2] < self.SEAM["low"])), rng)
        q = q[self.plain(self.own(q), kind) & (self.nape(q)[0] < self.FEATHERED)]
        w, m = gap(q), f.slope(q).astype(float)
        on = ramp(-0.05, 0.3, self.nape(q)[0])[:, None]
        d = mix(np.stack([0.20 * q[:, 0] / 0.05, np.full(len(q), -1.0), np.full(len(q), -0.10)], 1), -np.tile(self.up, (len(q), 1)), on) + rng.normal(0, 0.06, (len(q), 3))
        for on_, lift in ((on[:, 0] < 0.5, 0.006), (on[:, 0] >= 0.5, 0.0)):                 # the neck's lie close, like velvet
            if on_.any():
                yield q[on_], m[on_], d[on_], (w * 2.4 * rng.uniform(0.9, 1.1, len(q)))[on_], (w * 1.5)[on_], lift, 0.2, self.laid(q[on_], m[on_], kind, rng)

    def face_feathers(self, h, F, f, kind, rng):
        return ()

    def plain(self, q, kind):
        look = lambda d: self.plumage(self.J + (q + d) @ self.HR.T, q + d, np.tile(A(0, 0, 1.0), (len(q), 1)), kind)  # noqa: E731
        c = np.stack([look(A(0, y, z)) for y, z in ((0, 0), (-0.008, 0), (-0.018, 0), (0, 0.007), (0, -0.007), (-0.012, 0.008), (-0.012, -0.008))])
        return (c.max(0) - c.min(0)).max(1) < self.EDGE + 0.25 * c[0].max(1)

    def over(self, kind, rng):
        sh, tail = self.sp.J["shoulder"], self.sp.J["tail"]
        for row in range(4):                                                          # the scapulars, long, over the wing's root whether it's spread or shut
            t = np.linspace(0, 1, 8 - row)
            q, m = self.onto(np.stack([0.018 + 0.013 * row + 0.004 * t, sh[1] + 0.004 - 0.006 * row - 0.135 * t, 0.070 - 0.009 * row - 0.008 * t], 1))
            aim = np.stack([(0.08 + 0.07 * row) * np.ones(len(t)), np.full(len(t), -1.0), -0.04 - 0.10 * t], 1) + rng.normal(0, 0.02, (len(t), 3))
            yield q, m, aim, 0.044 + 0.014 * t, np.full(len(t), 0.027), self.laid(q, m, kind, rng), "trunk"
        for up in (1, -1):
            for y0, long in ((tail[1] + 0.026, 0.046), (tail[1] + 0.006, 0.050)):
                t = np.linspace(0.1, 1, 5)
                q, m = self.onto(np.stack([0.022 * t, y0 + 0.008 * t, tail[2] + 0.018 * up - 0.004 * up * t ** 2], 1), 0.001)
                yield q, unit(m + A(0, 0, 0.6 * up)), np.stack([0.24 * t, np.full(5, -1.0), np.full(5, -0.10 * up)], 1), np.full(5, long * (1.0 if up > 0 else 0.7)), np.full(5, 0.020), self.laid(q, m, kind, rng), "tail"

    def extra(self, mk, kind, far, rng):
        a, b = Marks(mk), Marks(mk, head=True)
        self.marks(a, b, kind, far)
        return a.parts + b.parts

    def marks(self, body, head, kind, far):
        pass

    def slab(self, s, row, top, kind, rng):
        a, b = self.wing(s, row, top, kind, rng)
        return a, a


class Loon(Look):
    HEAD, NECK = (0.0265, 0.0400, 0.0275), (0.050, 0.043, 0.0330, 0.0290, 0.0275)
    EYE_AT = (0.0190, 0.0060, 0.0062)
    BILL = [(0.042, 0.0010, 0.0110, 0.0082), (0.056, 0.0014, 0.0098, 0.0064), (0.071, 0.0008, 0.0080, 0.0050), (0.086, -0.0010, 0.0056, 0.0036), (0.098, -0.0034, 0.0030, 0.0020), (0.1045, -0.0050, 0.0010, 0.0009)]
    JAW = [(0.030, -0.0120, 0.0060, 0.0110), (0.046, -0.0104, 0.0056, 0.0072), (0.062, -0.0098, 0.0056, 0.0052), (0.076, -0.0094, 0.0046, 0.0038), (0.089, -0.0078, 0.0026, 0.0022), (0.1000, -0.0062, 0.0008, 0.0009)]
    LEGS, NAIL = A(0.050, 0.054, 0.060), A(0.03, 0.03, 0.032)
    BLACK, WHITE, GRAY, PALE = A(0.0125, 0.0135, 0.0140), A(0.68, 0.67, 0.65), A(0.088, 0.082, 0.076), A(0.24, 0.225, 0.205)
    THIGH = (0.05, -0.12, 0.02)
    LEG = (0.018, 0.013, 0.0095, 0.0058)

    def body(self, f):
        """Long, low and flat-backed, deepest behind the breast."""
        f.ball((0, 0.030, -0.008), (0.078, 0.112, 0.062), 0.012, S.turn("X", 4))
        f.ball((0, -0.070, -0.004), (0.079, 0.135, 0.060), 0.05)
        f.ball((0, -0.166, 0.002), (0.046, 0.066, 0.034), 0.05)
        for s in (-1, 1):
            f.ball((0.044 * s, 0.040, 0.016), (0.034, 0.082, 0.034), 0.04)

    def crown(self, f):
        f.ball((0, 0.022, 0.0140), (0.0165, 0.0170, 0.0135), 0.014)                          # a steep forehead, flat behind it
        f.ball((0, -0.012, 0.0110), (0.0215, 0.0250, 0.0170), 0.014)

    def plumage(self, p, q, n, kind):
        y, z = p[:, 1], p[:, 2]
        hy, hz = q[:, 1], q[:, 2]
        up, throat = self.nape(p)
        wob = 0.0020 * fuzz(p, 90)
        line = -0.022 + 0.75 * np.clip(y - 0.070, 0, 0.08) + 0.10 * np.clip(-y - 0.12, 0, 0.1)                     # dark above, white below; the line climbs over the breast
        back = ramp(line - 0.002, line + 0.002, z + wob)
        if kind == "summer":
            neck = ramp(0.16, 0.20, up + 0.02 * wob)
            return mix(np.tile(self.WHITE, (len(p), 1)), self.BLACK, np.maximum(back, neck)[:, None])
        c = mix(np.tile(self.WHITE, (len(p), 1)), self.GRAY, back[:, None])
        # winter: gray down the back of the head and neck, white throat, and a dark notch halfway up the neck's side
        side = -0.004 + 0.016 * np.exp(-(((up - 0.34) / 0.10) ** 2)) - 0.010 * np.exp(-(((up - 0.58) / 0.10) ** 2))
        on = ramp(side + 0.004, side - 0.004, throat + wob) * ramp(0.02, 0.12, up)
        front = ramp(side - 0.004, side + 0.004, throat + wob) * ramp(0.04, 0.14, up)
        c = mix(mix(c, self.WHITE * 0.96, front[:, None]), self.GRAY * 0.92, on[:, None])
        head = ramp(-0.030, -0.010, hy)
        cap = ramp(-0.003, 0.004, hz + wob + 0.25 * np.clip(-hy + 0.006, 0, 0.04))
        ring = ramp(0.0135, 0.0105, np.hypot(hy - self.EYE_AT[0], hz - self.EYE_AT[1]))                          # pale about the eye
        hc = mix(mix(np.tile(self.WHITE, (len(p), 1)), self.GRAY * 0.85, cap[:, None]), self.PALE * 1.5, (0.6 * ring)[:, None])
        return mix(c, hc, head[:, None])

    def laid(self, q, m, kind, rng):
        a, b = self.coat(q, m, kind, rng)
        if kind == "winter":                                                              # each feather of its back pale at the end, in scales
            on = (b.max(1) < 0.13) & (self.nape(q)[0] < 0.10)
            b = np.where(on[:, None], mix(b, self.PALE, 0.62), b)
        return a, b

    def face(self, h, n, kind):
        self.HORN, self.RING = (A(0.020, 0.021, 0.023), A(0.010, 0.010, 0.010)) if kind == "summer" else (A(0.30, 0.31, 0.32), A(0.09, 0.08, 0.075))
        c, bill = super().face(h, n, kind)
        if kind == "winter":                                                              # its ridge dark
            c = mix(c, A(0.05, 0.05, 0.052), (bill * ramp(0.0040, 0.0085, h[:, 2] + 0.10 * (h[:, 1] - 0.05)))[:, None] * 0.85)
        return c, bill

    def chin(self, h, n, kind):
        self.HORN, self.LOWER = (A(0.020, 0.021, 0.023),) * 2 if kind == "summer" else (A(0.32, 0.33, 0.34), A(0.38, 0.385, 0.385))
        return super().chin(h, n, kind)

    def eye(self, kind):
        return self.EYE, self.EYE_AT[2], (A(0.004, 0.003, 0.003), A(0.36, 0.012, 0.006) if kind == "summer" else A(0.10, 0.018, 0.010), A(0.006, 0.006, 0.006) if kind == "summer" else A(0.06, 0.055, 0.05))

    def wing(self, s, row, top, kind, rng):
        N = len(s)
        v = rng.uniform(0.92, 1.08, N)[:, None]
        if not top:
            a = mix(np.tile(self.WHITE * 0.92, (N, 1)), self.edge(kind), self.lining(s, row)) * v
            return a, a
        a = np.tile(self.BLACK * 1.3 if kind == "summer" else self.GRAY * 0.8, (N, 1)) * v
        if kind == "summer":
            return a, a
        return a, mix(a, self.PALE, 0.4)

    def edge(self, kind):
        return self.BLACK * 1.3 if kind == "summer" else self.GRAY * 0.8

    def lining(self, s, row):
        """The white under the wing stops short of its front edge and its root: that much shows when it's shut."""
        return np.maximum(ramp(0.22, 0.02, row), ramp(0.34, 0.22, s))[:, None]

    def slab(self, s, row, top, kind, rng):
        if not top:
            c = mix(np.tile(self.WHITE * 0.9, (len(s), 1)), self.edge(kind), self.lining(s, row))
            return c, c
        c = np.tile((self.BLACK * 1.3 if kind == "summer" else self.GRAY * 0.8) if top else self.WHITE * 0.9, (len(s), 1))
        return c, c

    def quill_tint(self, n, kind):
        d = A(0.024, 0.022, 0.021) if kind == "summer" else A(0.045, 0.040, 0.036)
        return lambda t, x, top: d if top else mix(A(0.20, 0.19, 0.18), self.WHITE, 0.4 * (t < 0.6))

    def tail_tint(self, i, kind):
        d = A(0.020, 0.019, 0.019) if kind == "summer" else A(0.055, 0.050, 0.046)
        return lambda t, x, top: mix(d, self.WHITE, 0.25 * (t > 0.97)) if top else d * 2

    def foot(self, kind):
        return self.LEGS, self.NAIL

    def marks(self, body, head, kind, far):
        if kind != "summer":
            return
        # the checkers: rows of white squares across the shoulders, dwindling to dots toward the tail and down the sides
        for j, y in enumerate(np.arange(0.088, -0.172, -0.0170)):
            for i in range(6):
                x = 0.0085 + 0.0142 * i
                big = np.interp(y, (-0.17, -0.09, -0.02, 0.06, 0.09), (0.0030, 0.0048, 0.0088, 0.0098, 0.0060)) * np.interp(i, (0, 3, 5), (0.96, 1.0, 0.62))
                if i > 4 and y > 0.07 or (y < -0.12 and i > 3):
                    continue
                c = np.array([[x, y - 0.0035 * i ** 1.2 * 0.6, 0.075 - 0.10 * max(x - 0.04, 0)]])
                c, m = body.onto(c, 0.005)
                across = unit(np.cross((0, 1.0, 0), m))[0]
                e = (-0.5, 0.5)
                body.sheet(np.array([[c[0] + across * big * 1.12 * a + A(0, big * b, 0) for a in e] for b in e]), self.WHITE, 0.0052)
        # the necklace: fine white uprights round each side of the neck; and a short one under the chin
        J = self.sp.J
        for at, half, a0, a1, many, w in ((0.46, 0.085, 24, 128, 9, 0.0034), (0.79, 0.034, 4, 50, 5, 0.0026)):
            mid = J["neck1"] + self.up * self.long * at
            for a in np.linspace(a0, a1, many):
                out = self.ahead * math.cos(math.radians(a)) + A(1, 0, 0) * math.sin(math.radians(a))
                k = half * self.long * (1.0 - 0.35 * abs((a - a0) / (a1 - a0) - 0.4))
                body.strip([mid + out * 0.034 - self.up * k, mid + out * 0.034 + self.up * k], [w * 0.7, w, w * 0.7], self.WHITE, 0.0036, n=3 if far else 6, across=2)
        for i in range(7):                                                                # and fine black lines on the white of the breast's sides
            y, z = 0.126 - 0.0085 * i, 0.012 - 0.0052 * i
            body.strip([(0.05, y + 0.010, z + 0.004), (0.06, y - 0.004, z - 0.006), (0.066, y - 0.020, z - 0.013)], [0.0006, 0.0015, 0.0006], self.BLACK, 0.0030, n=6, across=2)


class Duck(Look):
    THIGH = (0.05, -0.05, -0.03)
    LEG = (0.016, 0.0125, 0.0090, 0.0056)
    NAIL = A(0.05, 0.05, 0.05)

    def body(self, f):
        """Plump and buoyant, highest over the shoulders, drawn up to the tail."""
        f.ball((0, 0.022, -0.006), (0.080, 0.092, 0.064), 0.012, S.turn("X", 6))
        f.ball((0, -0.048, -0.004), (0.078, 0.100, 0.058), 0.05)
        f.ball((0, -0.118, 0.008), (0.046, 0.060, 0.030), 0.05)
        for s in (-1, 1):
            f.ball((0.044 * s, 0.026, 0.014), (0.034, 0.068, 0.034), 0.04)

    def beak(self, kind):
        return CLAWS

    def spots(self, body, line, colour, up=0.0046):
        for c, a, b in line:
            body.spot(c, (a, b), colour, up)


class Harlequin(Duck):
    HEAD, NECK = (0.0345, 0.0400, 0.0365), (0.050, 0.041, 0.0335, 0.0310, 0.0325)
    FEATHERED = 0.12
    EYE_AT = (0.0205, 0.0065, 0.0062)
    BILL = [(0.040, -0.0050, 0.0120, 0.0118), (0.050, -0.0072, 0.0092, 0.0108), (0.061, -0.0098, 0.0064, 0.0104), (0.070, -0.0118, 0.0044, 0.0088), (0.0755, -0.0130, 0.0026, 0.0050)]
    JAW = [(0.030, -0.0190, 0.0055, 0.0125), (0.042, -0.0176, 0.0040, 0.0108), (0.054, -0.0166, 0.0030, 0.0098), (0.064, -0.0160, 0.0024, 0.0086), (0.0715, -0.0158, 0.0014, 0.0048)]
    LEGS = A(0.115, 0.130, 0.150)
    SLATE, DEEP, CHEST, BLACK, WHITE = A(0.066, 0.086, 0.118), A(0.030, 0.037, 0.053), A(0.255, 0.070, 0.026), A(0.010, 0.010, 0.012), A(0.70, 0.70, 0.69)
    BROWN, DUSK, BELLY = A(0.098, 0.074, 0.056), A(0.062, 0.047, 0.037), A(0.30, 0.255, 0.21)

    def crown(self, f):
        f.ball((0, 0.018, 0.0180), (0.0230, 0.0190, 0.0170), 0.016)                          # a steep forehead

    def plumage(self, p, q, n, kind):
        y, z = p[:, 1], p[:, 2]
        hx, hy, hz = np.abs(q[:, 0]), q[:, 1], q[:, 2]
        up, throat = self.nape(p)
        wob = 0.0018 * fuzz(p, 80)
        head = ramp(-0.040, -0.024, hy) * ramp(0.35, 0.6, up)
        if kind == "hen":
            c = mix(np.tile(self.BROWN, (len(p), 1)), self.BELLY, (ramp(-0.026, -0.050, z + 3 * wob) * ramp(0.09, 0.05, y) * 0.8)[:, None])
            c = mix(c, self.DUSK, ramp(0.012, 0.034, z + wob)[:, None])
            hc = np.tile(self.DUSK, (len(p), 1))
            front = np.hypot(hy - 0.036, (hz + 0.013) * 1.1)                                   # pale, in a smudge before and below the eye, and a clean spot behind it
            hc = mix(hc, self.BELLY * 1.35, (0.9 * ramp(0.0135, 0.0065, front + wob) + 0.55 * ramp(0.0070, 0.0035, np.hypot(hy - 0.035, hz - 0.011) + wob))[:, None].clip(0, 1))
            return mix(c, hc, head[:, None])
        c = np.tile(self.SLATE, (len(p), 1))
        flank = ramp(0.022, 0.014, z + wob + 0.10 * np.clip(-y, 0, 0.2)) * ramp(0.052, 0.040, y + 0.3 * z) * ramp(-0.128, -0.112, y)                     # chestnut sides
        c = mix(c, self.CHEST, flank[:, None])
        c = mix(c, self.DEEP * 0.8, (ramp(-0.110, -0.124, y))[:, None])                                                             # black about the tail,
        c = mix(c, self.DEEP, (ramp(-0.036, -0.050, z) * 0.6)[:, None])
        c = mix(c, self.DEEP, (ramp(0.034, 0.050, z) * ramp(0.075, 0.05, y) * 0.75)[:, None])                                                     # and dark down the back
        hc = np.tile(self.SLATE * 0.92, (len(p), 1))
        ridge = ramp(0.0105, 0.0085, hx + wob) * ramp(0.004, 0.014, hz) + ramp(0.010, 0.007, hx) * ramp(-0.010, -0.018, hy) * ramp(-0.030, -0.010, hz)                       # a black stripe over the crown and down the nape,
        hc = mix(hc, self.BLACK, ridge.clip(0, 1)[:, None])
        return mix(c, hc, head[:, None])

    def face(self, h, n, kind):
        self.HORN, self.RING = (A(0.165, 0.185, 0.205), A(0.030, 0.036, 0.048)) if kind == "drake" else (A(0.090, 0.088, 0.086), A(0.045, 0.034, 0.027))
        return super().face(h, n, kind)

    def chin(self, h, n, kind):
        self.HORN = self.LOWER = A(0.15, 0.17, 0.19) if kind == "drake" else A(0.085, 0.083, 0.081)
        return super().chin(h, n, kind)

    def eye(self, kind):
        return self.EYE, self.EYE_AT[2], (A(0.004, 0.004, 0.004), A(0.060, 0.022, 0.012), A(0.018, 0.020, 0.026) if kind == "drake" else A(0.030, 0.023, 0.018))

    def wing(self, s, row, top, kind, rng):
        N = len(s)
        v = rng.uniform(0.92, 1.08, N)[:, None]
        base = self.DEEP * 1.25 if kind == "drake" else self.DUSK
        a = np.tile(base if top else base * 1.9, (N, 1)) * v
        return a, mix(a, self.SLATE if kind == "drake" else self.BROWN, 0.5)

    def quill_tint(self, n, kind):
        first, i = n[0], int(n[1:])
        d = self.DEEP * 0.8 if kind == "drake" else self.DUSK * 0.85
        if kind == "drake" and first == "S":
            return lambda t, x, top: mix(d, A(0.035, 0.055, 0.130), 0.8 * (t > 0.5)) if top else d * 2                      # a blue sheen
        if kind == "drake" and first == "T":
            return lambda t, x, top: self.WHITE * 0.95 if top and 0.42 < t and x < 0.5 else d * (1 if top else 2)            # the innermost white, a stripe along the shut wing
        return lambda t, x, top: d if top else d * 2.2

    def tail_tint(self, i, kind):
        d = self.BLACK * 1.5 if kind == "drake" else self.DUSK * 0.9
        return lambda t, x, top: d if top else d * 1.6

    def foot(self, kind):
        return self.LEGS if kind == "drake" else self.LEGS * 0.75, self.NAIL

    def marks(self, body, head, kind, far):
        n = 7 if far else 16
        if kind == "hen":
            head.spot((0.04, -0.0085, 0.0000), 0.0062, self.WHITE * 0.92, 0.0016)                                              # the ear spot
            return
        W, K = self.WHITE, self.BLACK
        # the face: a white crescent from the brow down before the eye to the chin
        head.strip([(0.013, 0.0330, 0.0215), (0.025, 0.0330, 0.0070), (0.027, 0.0290, -0.0100), (0.018, 0.0260, -0.0250)], [0.0040, 0.0125, 0.0155, 0.0105, 0.0030], W, 0.0016, n, 5)
        head.spot((0.04, -0.0060, 0.0025), 0.0056, W, 0.0016)                                                                   # behind the eye a round spot,
        head.strip([(0.013, 0.0240, 0.0330), (0.0165, 0.0060, 0.0370), (0.0180, -0.0140, 0.0320), (0.0150, -0.0330, 0.0180)], [0.0020, 0.0052, 0.0072, 0.0030], self.CHEST * 1.15, 0.0014, n, 4)        # chestnut either side of the crown
        J = self.sp.J
        for w, c, up in ((1.0, K, 0.0030), (0.58, W, 0.0044)):                                                                     # and down the side of the neck a stripe
            head.strip([(0.036, -0.0150, 0.0050), (0.038, -0.0210, -0.0130), (0.040, -0.0230, -0.0300)], [0.0050 * w, 0.0100 * w, 0.0080 * w, 0.0040 * w], c, up - 0.0014, n, 4)
        for w, c, up in ((1.0, K, 0.0044), (0.56, W, 0.0060)):
            # a collar about the root of the neck, open behind and before
            ring = [J["neck1"] + self.up * (0.027 + 0.006 * math.cos(math.radians(a))) + (self.ahead * math.cos(math.radians(a)) + A(1, 0, 0) * math.sin(math.radians(a))) * 0.050 for a in (14, 45, 80, 115, 146)]
            body.strip(ring, [0.0040 * w, 0.0110 * w, 0.0130 * w, 0.0120 * w, 0.0040 * w], c, up - 0.0024, n, 4)
            # a bar down the breast's side, before the wing
            body.strip([(0.040, 0.070, 0.050), (0.074, 0.064, 0.026), (0.080, 0.062, 0.000), (0.070, 0.066, -0.030)], [0.0060 * w, 0.0170 * w, 0.0190 * w, 0.0150 * w, 0.0060 * w], c, up, n, 5)
            # the shoulder's stripe, along the back
            body.strip([(0.030, 0.046, 0.066), (0.034, 0.010, 0.066), (0.036, -0.024, 0.064), (0.033, -0.054, 0.058)], [0.0050 * w, 0.0150 * w, 0.0165 * w, 0.0130 * w, 0.0050 * w], c, up + 0.0022, n, 4)
        body.spot((0.052, -0.118, 0.012), (0.0080, 0.0075), W, 0.0046)                                                              # and a spot before the tail


class Goldeneye(Duck):
    HEAD, NECK = (0.0365, 0.0430, 0.0385), (0.050, 0.041, 0.0335, 0.0310, 0.0330)
    FEATHERED = 0.16
    EYE_AT = (0.0215, 0.0075, 0.0064)
    BILL = [(0.043, -0.0060, 0.0130, 0.0118), (0.053, -0.0086, 0.0098, 0.0106), (0.064, -0.0112, 0.0068, 0.0102), (0.074, -0.0134, 0.0046, 0.0086), (0.0800, -0.0146, 0.0026, 0.0048)]
    JAW = [(0.032, -0.0205, 0.0055, 0.0125), (0.045, -0.0192, 0.0040, 0.0106), (0.057, -0.0182, 0.0030, 0.0096), (0.068, -0.0176, 0.0024, 0.0084), (0.0760, -0.0174, 0.0014, 0.0046)]
    LEGS = A(0.42, 0.205, 0.045)
    BLACK, GLOSS, WHITE = A(0.0105, 0.0100, 0.0120), A(0.024, 0.0125, 0.040), A(0.70, 0.695, 0.68)
    HEAD_B, GRAY, SIDE, PALE = A(0.090, 0.043, 0.023), A(0.100, 0.096, 0.092), A(0.205, 0.198, 0.190), A(0.56, 0.55, 0.53)

    def crown(self, f):
        f.ball((0, 0.016, 0.0200), (0.0260, 0.0200, 0.0180), 0.016)                          # the forehead steep, highest in front,
        f.ball((0, -0.022, -0.0040), (0.0300, 0.0260, 0.0300), 0.018)                        # and a mane puffed out over the nape

    def plumage(self, p, q, n, kind):
        x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]
        hy, hz = q[:, 1], q[:, 2]
        up, throat = self.nape(p)
        wob = 0.0018 * fuzz(p, 80)
        cut = 0.60 if kind == "drake" else 0.56
        head = ramp(cut - 0.03, cut + 0.03, up + 3 * wob + 0.10 * ramp(0.02, -0.03, throat))
        if kind == "hen":
            c = mix(np.tile(self.SIDE, (len(p), 1)), self.GRAY, ramp(0.012, 0.030, z + wob)[:, None])
            c = mix(c, self.WHITE, ramp(-0.026, -0.036, z + wob)[:, None])                               # belly and collar white
            collar = ramp(0.10, 0.18, up) * (1 - 0.35 * ramp(0.01, -0.03, throat))
            c = mix(c, self.PALE, collar[:, None])
            return mix(c, self.HEAD_B, head[:, None])
        c = np.tile(self.WHITE, (len(p), 1))
        back = ramp(0.032, 0.038, z + wob + 0.10 * np.clip(-y - 0.05, 0, 0.2) - 0.55 * np.clip(y - 0.050, 0, 0.1)) * ramp(0.42, 0.30, up)
        back = np.maximum(back, ramp(-0.112, -0.124, y) * ramp(-0.030, -0.014, z))
        c = mix(c, self.BLACK, back[:, None])
        c = mix(c, A(0.12, 0.12, 0.12), (0.7 * ramp(-0.095, -0.115, y) * ramp(0.0, -0.02, z))[:, None])
        return mix(c, mix(self.BLACK, self.GLOSS, 0.75), head[:, None])

    def face(self, h, n, kind):
        self.HORN, self.RING = (A(0.020, 0.020, 0.022), A(0.012, 0.010, 0.014)) if kind == "drake" else (A(0.60, 0.30, 0.045), A(0.050, 0.025, 0.014))
        c, bill = super().face(h, n, kind)
        if kind == "hen":
            c = mix(c, A(0.05, 0.04, 0.03), (bill * np.maximum(ramp(0.047, 0.0435, h[:, 1]), ramp(0.0765, 0.0785, h[:, 1])))[:, None] * 0.8)
        return c, bill

    def chin(self, h, n, kind):
        self.HORN = self.LOWER = A(0.020, 0.020, 0.022) if kind == "drake" else A(0.52, 0.26, 0.045)
        return super().chin(h, n, kind)

    def eye(self, kind):
        return self.EYE, self.EYE_AT[2], (A(0.004, 0.004, 0.004), A(0.86, 0.60, 0.030) if kind == "drake" else A(0.72, 0.55, 0.10), A(0.012, 0.010, 0.012))

    def wing(self, s, row, top, kind, rng):
        N = len(s)
        v = rng.uniform(0.94, 1.06, N)[:, None]
        base = self.BLACK * 1.4 if kind == "drake" else self.GRAY * 0.75
        a = np.tile(base if top else self.GRAY * 0.8, (N, 1)) * v
        if top:                                                                              # white on the inner wing's coverts
            w = (ramp(0.20, 0.26, s) * ramp(0.56, 0.50, s) * ramp(-0.42, -0.34, row) * (1.0 if kind == "drake" else 0.75))[:, None]
            a = mix(a, self.WHITE, w)
        return a, a

    def quill_tint(self, n, kind):
        first, i = n[0], int(n[1:])
        d = self.BLACK * 1.5 if kind == "drake" else self.GRAY * 0.55
        if first == "S" and i > 2:
            return lambda t, x, top: self.WHITE * (0.97 if top else 0.85)
        return lambda t, x, top: d if top else mix(d, self.GRAY, 0.7)

    def tail_tint(self, i, kind):
        d = A(0.030, 0.029, 0.030) if kind == "drake" else self.GRAY * 0.7
        return lambda t, x, top: d if top else d * 1.6

    def foot(self, kind):
        return self.LEGS, self.NAIL

    def marks(self, body, head, kind, far):
        if kind == "hen":
            return
        n = 7 if far else 16
        head.strip([(0.014, 0.0400, 0.0180), (0.028, 0.0375, 0.0040), (0.030, 0.0350, -0.0090), (0.022, 0.0330, -0.0240)], [0.0024, 0.0100, 0.0155, 0.0135, 0.0030], self.WHITE, 0.0016, n, 5)        # the crescent
        body.strip([(0.052, 0.066, 0.050), (0.070, 0.060, 0.030), (0.078, 0.056, 0.008), (0.078, 0.054, -0.012)], [0.0200, 0.0170, 0.0130, 0.0040], self.BLACK, 0.0040, n, 4)                                  # a black spur down before the wing
        for i in range(7):                                                                     # a row of white spots along the shoulder
            y = 0.034 - 0.0185 * i
            k = math.sin(math.pi * (i + 1.2) / 8.4)
            body.spot((0.047 + 0.003 * k, y, 0.060 - 0.0010 * i), (0.0070 * (0.6 + 0.4 * k), 0.0052 * (0.6 + 0.4 * k)), self.WHITE, 0.0062, 10)


# ---------------------------------------------------------------- how they move

DIVE, SURFACE, DEEP = 1.3, 1.0, 0.45                              # s, s, and how far down (m) the one leaves it and the other finds it


def path_dive(t, afloat):
    """[m ahead, m up] of the trunk's middle, from where it floated: up a hand's breadth, over, and under."""
    k = max(0.0, t - 0.30)
    return 0.55 * k + 0.25 * k * k, afloat + 0.02 * smooth(0.05, 0.28, t) * (1 - smooth(0.30, 0.50, t)) - (DEEP + afloat) * smooth(0.28, DIVE + 0.25, t) / smooth(0.28, DIVE + 0.25, DIVE)


def path_surface(t, afloat):
    return 0.6 * t - 0.22 * t * t, lerp(-DEEP, afloat, smooth(-0.15, 0.42, t) if t < 0.42 else 1) + (0.035 * math.sin(9 * (t - 0.42)) * math.exp(-3.5 * (t - 0.42)) if t > 0.42 else 0)


class Moves(M.Poser):
    """On the water: `own` how the trunk sits, `high` how the neck rises. Real metres in the paths, sculpted ones in the poses."""
    ALOFT = ("flap", "glide")
    own, high, BEATS, CRUISE, SWIM = 3, 80, 4.3, 18.0, 0.65
    RISE, SETTLE, TOUCH, SKID, FAST = 1.1, 2.4, 0.9, 0.45, 6.0
    EVERY = 8
    KICK = (-6, -10, -34, -30)                                           # how the legs hang as it rests
    BEAT = dict(up=27, high=5, flex=0.34, wrist=13, fingers=14)
    GLIDE = dict(up=8, elbow=-2, wrist=-5, flex=0.05, fingers=6, sweep=0, tail=1.4)

    def __init__(self, sp):
        super().__init__(sp)
        self.PACE = self.BEATS * self.EVERY / FPS
        self.PACES = {"flap": self.PACE}
        self.SPEEDS = {"swim": self.SWIM, "under": 1.3, "flap": self.CRUISE, "glide": self.CRUISE * 0.85}

    def real(self, path):
        """A path in real metres, as the poses want it."""
        k = self.sp.scale
        return lambda t, base: tuple(v / k for v in path(t, base * k))

    # ------------------------------------------------------------ on the water
    def paddle(self, out, u, hard=1.0, both=False):
        """The feet: back in a stroke with the web spread, forward with it shut."""
        f, a, b, c = self.KICK
        for s in (-1, 1):
            q = (u + (0 if s > 0 or both else 0.5)) % 1.0
            k = (1 - 2 * smooth(0, 0.42, q) if q < 0.42 else -1 + 2 * smooth(0.42, 1.0, q)) * hard
            self.carried(out, s, f + 5 * k, a + 8 * k, b + 34 * k, c + 40 * k - 18 * hard * (q > 0.42) * math.sin(math.pi * (q - 0.42) / 0.58))
            self.grip(out, s, 26 * hard * (q > 0.42) * math.sin(math.pi * (q - 0.42) / 0.58))

    def sits(self, u, pitch=None, z=0.0, y=0.0, roll=0.0, kick=0.12, rate=2, ease=0.0, tail=(0.4, -4, 0)):
        out = {"pelvis": rot(X, self.own if pitch is None else pitch) @ rot(Y, roll)}
        self.paddle(out, u * rate, kick)
        self.shut(out, ease)
        self.tail(out, tail[0], pitch=tail[1], yaw=tail[2])
        return out, Vector((0, y, self.sp.afloat + z))

    def float(self, u):
        yaw, look, tip = self.glances(u, ((0.10, 34, 0, 0), (0.27, -16, 4, 0), (0.40, -58, 0, 0), (0.58, -24, -4, 0), (0.70, 26, 2, 0), (0.90, 0, 0, 0)), 0.03)
        out, P = self.sits(u, self.own + 0.8 * sin(2 * u), 0.0018 * sin(2 * u + 0.1), roll=1.4 * sin(u))
        self.neck(out, out["pelvis"], up=self.high, look=look + 2, yaw=yaw)
        return out, P

    def swim(self, u):
        out, P = self.sits(u, self.own + 0.7 * sin(2 * u), 0.001 * sin(2 * u), roll=1.0 * sin(u), kick=0.9, rate=1)
        self.neck(out, out["pelvis"], up=self.high - 5 + self.NOD * sin(2 * u + 0.1), look=1)
        return out, P
    NOD = 2.0

    def peer(self, u):
        """Its face under the water, looking for fish: this way and that, up for a breath, and down again."""
        down = smooth(0.06, 0.13, u) * (1 - smooth(0.52, 0.58, u)) + smooth(0.68, 0.75, u) * (1 - smooth(0.92, 0.98, u))
        yaw = 26 * sin(u * 3) * down
        out, P = self.sits(u, self.own - self.BOW * down, kick=0.35, rate=5)
        self.neck(out, out["pelvis"], up=lerp(self.high, self.PEER[0], down), look=lerp(2, self.PEER[1], down), yaw=yaw, reach=(lerp(0.45, 0.26, down), lerp(0.85, 0.66, down), 1.0))
        return out, P
    PEER, BOW = (-40, -44), 7

    def rest(self, u):
        """Asleep, its head turned round and laid on its back."""
        br = sin(u * 3)
        out, P = self.sits(u, self.own + 0.4 * br, 0.0015 * sin(2 * u), roll=1.6 * sin(u), kick=0.05)
        self.tucked_in(out, 1.0, br)
        return out, P

    def tucked_in(self, out, k, br=0.0):
        body = out["pelvis"]
        way = [rot(Z, a * k) @ rot(X, b * k) for a, b in self.SLEEP[:3]]
        prev = M.NONE
        for n, q in zip(("neck1", "neck2", "neck3"), way):
            out[n], prev = prev.inverted() @ q, q
        a, b = self.SLEEP[3]
        out["head"] = prev.inverted() @ body.inverted() @ (rot(Z, a * k) @ rot(X, b * k + 0.6 * br)) @ rot(X, self.sp.face)
    SLEEP = ((8, 58), (40, 92), (110, 118), (158, -8))

    def preen(self, u):
        """Rolled on its side to get at its belly, the white of it out of the water, one foot in the air."""
        on = smooth(0.06, 0.18, u) * (1 - smooth(0.80, 0.93, u))
        nib = on * max(0, sin(u * 26))
        out, P = self.sits(u, self.own + 2 * on, -0.004 * on, roll=-62 * on, kick=0.25, rate=4)
        self.neck(out, out["pelvis"], up=lerp(self.high, 34, on), look=lerp(2, -30 - 8 * sin(u * 5), on), yaw=(112 + 12 * sin(u * 3)) * on, tip=-30 * on)
        out["jaw"] = rot(X, -7 * nib)
        return out, P

    def stretch(self, u):
        """Up on its tail out of the water, wings beating, and down again with a shake."""
        up = smooth(0.08, 0.24, u) * (1 - smooth(0.68, 0.82, u))
        beat = smooth(0.16, 0.24, u) * (1 - smooth(0.66, 0.74, u))
        shake = smooth(0.84, 0.87, u) * (1 - smooth(0.95, 0.99, u))
        out, P = self.sits(u, lerp(self.own, self.REAR, up), self.LIFT * up + 0.004 * sin(u * 12) * up, y=-0.05 * up, kick=0.2 + 0.8 * up, rate=10, roll=5 * shake * sin(u * 40), tail=(0.4 + 1.6 * up, -4 - 10 * up, 24 * shake * sin(u * 40)))
        self.neck(out, out["pelvis"], up=lerp(self.high, 84, up), look=lerp(2, 16, up), yaw=16 * shake * sin(u * 40 + 0.2))
        for s in (-1, 1):                                                                  # its feet stay beneath it
            t = "R" if s > 0 else "L"
            out["fem" + t] = rot(X, -0.85 * (self.REAR - self.own) * up) @ out["fem" + t]
        flap = {}
        self.beat(flap, (u - 0.18) * self.FLAPS / 0.52, 1.35)
        still = {}
        for s in (-1, 1):
            self.wing(still, s, fold=1)
        for n in flap:
            out[n] = still[n].slerp(flap[n], beat)
        return out, P
    REAR, LIFT, FLAPS = 58, 0.075, 6

    # ------------------------------------------------------------ under it
    def dive(self, u):
        t, sp = u * DIVE, self.sp
        y, z = self.real(path_dive)(t, sp.afloat)
        over, flat = smooth(0.22, 0.72, t), smooth(0.80, DIVE, t)
        gather = smooth(0.0, 0.22, t) * (1 - smooth(0.24, 0.42, t))
        out = {"pelvis": rot(X, lerp(lerp(self.own + 8 * gather, self.STEEP, over), -24, flat))}
        self.shut(out, self.FLICK * smooth(0.16, 0.30, t) * (1 - smooth(0.50, 0.80, t)))
        self.tail(out, 0.4 + 1.2 * over * (1 - flat), pitch=-4 + 14 * gather - 8 * over)
        dip = smooth(0.14, 0.42, t)
        self.neck(out, out["pelvis"], up=lerp(lerp(self.high + 6 * gather, self.STEEP - 26, dip), -20, flat), look=lerp(lerp(4 * gather, self.STEEP - 20, dip), -18, flat))
        self.paddle(out, 0.10 + 1.5 * smooth(0.2, DIVE, t), lerp(0.3, 1.25, over), both=True)
        return out, Vector((0, y, z))
    STEEP, FLICK = -52, 0.0

    def under(self, u):
        """Swimming beneath: stretched out like an arrow, both feet kicking at once and a glide between."""
        q = smooth(0, 0.4, u) - smooth(0.4, 1.0, u)
        out = {"pelvis": rot(X, 1.5 * sin(u))}
        self.shut(out, 0.0)
        self.tail(out, 0.7, pitch=2)
        self.neck(out, out["pelvis"], up=2, look=0, yaw=5 * sin(u))
        self.paddle(out, u, 1.3, both=True)
        return out, Vector((0, 0.012 * q, 0.004 * sin(u)))

    def surface(self, u):
        t, sp = u * SURFACE, self.sp
        y, z = self.real(path_surface)(t, sp.afloat)
        up = smooth(0.32, 0.62, t)
        out = {"pelvis": rot(X, lerp(32, self.own, up) + 3 * math.exp(-4 * max(0, t - 0.5)) * sin(1.4 * (t - 0.5)) * up)}
        self.shut(out, 0.0)
        self.tail(out, 0.5, pitch=-4)
        self.neck(out, out["pelvis"], up=lerp(34, self.high, smooth(0.28, 0.62, t)), look=lerp(20, 2, up), yaw=0)
        self.paddle(out, t * 1.6, lerp(1.0, 0.15, up))
        return out, Vector((0, y, z))

    # ------------------------------------------------------------ up from it, and back
    def path_rise(self, t, afloat):
        q = max(0.0, t - 0.12)
        return 2.0 * q + 2.7 * q * q, afloat + 0.55 * q + 0.5 * q * q

    def path_settle(self, t, afloat):
        q = t - self.TOUCH
        if q < 0:
            return self.FAST * q - 1.2 * q * q, afloat + 0.02 - self.SINK * q
        return self.FAST * self.SKID * (1 - math.exp(-q / self.SKID)), afloat + 0.02 * math.exp(-3 * q) - 0.03 * math.exp(-2.2 * q) * math.sin(min(q * 5, math.pi))
    SINK = 0.9

    def rise(self, u):
        t = u * self.RISE
        out, P, q = self._leave(t, 0.14, self.sp.afloat, self.real(self.path_rise), False)
        k = smooth(0.55, self.RISE - 0.05, t)
        run = {}
        self.running(run, t * 5, 1 - k)
        for s in (-1, 1):
            self.carried(out, s, *self.sp.tuck)
            self.grip(out, s, 30)
        for n in run:
            out[n] = run[n].slerp(out[n], k)
        self._beats(out, t, 0.14, 1 / self.BEATS)
        return out, P

    def running(self, out, u, hard=1.0):
        """Feet slapping along the water, one after the other."""
        for s in (-1, 1):
            q = sin(u + (0 if s > 0 else 0.5)) * hard
            lift = max(0, cos(u + (0 if s > 0 else 0.5))) * hard
            self.carried(out, s, *(a + k * q + l * lift for a, k, l in self.RUN))
            self.grip(out, s, 18 * lift)
    RUN = ((-4, 12, 8), (-14, 18, 6), (-36, 34, -10), (-30, 40, -34))

    def settle(self, u):
        t, sp = u * self.SETTLE, self.sp
        y, z = self.real(self.path_settle)(t, sp.afloat)
        near, on, done = smooth(0.10, 0.75, t), smooth(self.TOUCH - 0.03, self.TOUCH + 0.20, t), smooth(self.TOUCH + 0.55, self.TOUCH + 1.15, t)
        out = {"pelvis": rot(X, lerp(lerp(3, self.FLARE, near), self.own + 4 * (1 - done) * on, smooth(self.TOUCH, self.TOUCH + 0.45, t)))}
        self.neck(out, out["pelvis"], up=lerp(lerp(0, self.CRANE, near), self.high, done), look=lerp(-4, 2, done))
        self.tail(out, lerp(0.8 + 1.4 * near, 0.4, done), pitch=-4 - 12 * near * (1 - done))
        air, down = {}, {}
        for s in (-1, 1):
            self.carried(air, s, *(lerp(a, b, near) for a, b in zip(sp.tuck, self.REACH)))
            self.grip(air, s, lerp(30, -6, near))
        self.paddle(down, (t - self.TOUCH) * 1.4, 0.35)
        for n in air:
            out[n] = air[n].slerp(down[n], smooth(self.TOUCH + 0.1, self.TOUCH + 0.8, t))
        flap, held, shut = {}, {}, {}
        self.beat(flap, t * self.BEATS, 0.9)
        for s in (-1, 1):
            self.wing(held, s, flex=0.10, up=self.VEE, elbow=4, wrist=6, twist=8, sweep=6, fingers=14)
            self.wing(shut, s, fold=1)
        hold, close = smooth(0.35, 0.60, t), smooth(self.TOUCH + 0.45, self.TOUCH + 1.05, t)
        for n in flap:
            out[n] = flap[n].slerp(held[n], hold).slerp(shut[n], close)
        return out, Vector((0, y, z))
    FLARE, CRANE, VEE, REACH = 9, 6, 30, (-4, -14, -70, -150)

    # ------------------------------------------------------------ flying
    def flap(self, u):
        out, P = self.flying(3 - 1.2 * cos(u - 0.1), z=-0.008 * sin(u - 0.02), up=self.OUT, look=-1, tail=(0.7, -2 + 2 * sin(u - 0.1), 0))
        self.beat(out, u, 1.0)
        return out, P
    OUT = -4

    def glide(self, u):
        g, a, b = self.GLIDE, sin(u), sin(2 * u + 0.2)
        out, P = self.flying(3, z=0.004 * b, up=self.OUT, look=-4, roll=4 * a, tail=(g["tail"], b, 4 * a))
        for s in (-1, 1):
            self.wing(out, s, flex=g["flex"], up=g["up"] + b - s * a, elbow=g["elbow"], wrist=g["wrist"] + b, twist=3, sweep=g["sweep"], fingers=g["fingers"])
        return out, P

    def ways(self):
        w = self.sp.afloat * self.sp.scale
        return {"dive": (path_dive, DIVE, w), "surface": (path_surface, SURFACE, w), "rise": (self.path_rise, self.RISE, w), "settle": (self.path_settle, self.SETTLE, w)}

    def clips(self):
        yield "float", 9 * FPS, self.float
        yield "swim", round(FPS / 1.1), self.swim
        yield "peer", 7 * FPS, self.peer
        yield "rest", 8 * FPS, self.rest
        yield "preen", 6 * FPS, self.preen
        yield "stretch", 4 * FPS, self.stretch
        yield from self.doings()
        yield "dive", round(DIVE * FPS), self.once(self.dive)
        yield "under", 24, self.under
        yield "surface", round(SURFACE * FPS), self.once(self.surface)
        yield "rise", round(self.RISE * FPS), self.once(self.rise)
        yield "flap", self.EVERY, self.flap
        yield "glide", 3 * FPS, self.glide
        yield "settle", round(self.SETTLE * FPS), self.once(self.settle)

    def doings(self):
        return ()


class LoonMoves(Moves):
    """Low in the water, and long in getting off it."""
    RISE = 1.0

    def __init__(self, sp):
        super().__init__(sp)
        sp.tuck = (2, -14, -80, -166)                                   # its feet trail out behind its tail
        self.PACES = {"flap": self.PACE, "patter": self.PACE}
        self.SPEEDS |= {"patter": 7.0}

    def path_rise(self, t, afloat):
        """Only as far as running: `patter` takes it from there, as long as it needs."""
        q = max(0.0, t - 0.12)
        return 3.98 * q * q, afloat + 0.050 * smooth(0.10, 0.70, t)

    def _leave(self, t, start, base, path, legs):
        out, P, q = super()._leave(t, start, base, path, legs)
        out["pelvis"] = rot(X, lerp(self.own, 9, smooth(0.05, 0.5, t)))
        self.neck(out, out["pelvis"], up=lerp(self.high, 14, smooth(0.05, 0.6, t)), look=0)
        self.tail(out, 0.5, pitch=-4)
        return out, P, q

    def rise(self, u):
        out, P = super().rise(u)
        self.running(out, u * self.RISE * self.BEATS)
        return out, P

    def patter(self, u):
        """Running on the water, wings beating: for tens of metres, before it can fly."""
        out = {"pelvis": rot(X, 9 - 1.5 * cos(u))}
        self.neck(out, out["pelvis"], up=14, look=0)
        self.tail(out, 0.5, pitch=-4)
        self.beat(out, u, 1.08)
        self.running(out, u)
        return out, Vector((0, 0, self.sp.afloat + 0.050 / self.sp.scale + 0.006 * sin(2 * u)))

    def wail(self, u):
        """The long call, that carries for miles: neck up and out, bill a little open, the throat full."""
        on = smooth(0.05, 0.16, u) * (1 - smooth(0.84, 0.95, u))
        note = smooth(0.17, 0.21, u) * (1 - smooth(0.33, 0.36, u)) + smooth(0.38, 0.41, u) * (1 - smooth(0.76, 0.81, u))
        high = smooth(0.36, 0.44, u) * (1 - smooth(0.68, 0.80, u))
        out, P = self.sits(u, self.own + 2 * on, kick=0.1)
        self.neck(out, out["pelvis"], up=lerp(self.high, 58, on) + 6 * high, look=lerp(2, 12, on) + 8 * high)
        out["jaw"] = rot(X, -(5 + 6 * high) * note)
        return out, P

    def laugh(self, u):
        """The tremolo, alarmed: a wavering laugh, the bill trembling."""
        on = smooth(0.04, 0.14, u) * (1 - smooth(0.80, 0.94, u))
        note = smooth(0.14, 0.18, u) * (1 - smooth(0.72, 0.78, u))
        k = max(0, sin(u * 16)) * note
        out, P = self.sits(u, self.own + 1 * on, kick=0.3, rate=4)
        self.neck(out, out["pelvis"], up=self.high + 4 * on, look=2 + 8 * on + 2 * k)
        out["jaw"] = rot(X, -(4 * note + 9 * k))
        return out, P

    def doings(self):
        yield "wail", 4 * FPS, self.wail
        yield "laugh", 2 * FPS, self.laugh
        yield "patter", self.EVERY, self.patter


class DuckMoves(Moves):
    """Corks: high on the water, quick, and off it in a few metres."""
    own, high, BEATS, CRUISE, SWIM = 5, 74, 9.0, 17.0, 0.55
    SETTLE, SKID, FAST, SINK = 2.0, 0.34, 3.6, 0.7
    KICK = None
    BEAT = dict(up=34, high=6, flex=0.45, wrist=15, fingers=14)
    NOD, STEEP, PEER, BOW = 5.0, -60, (-24, -58), 13
    REAR, LIFT, FLAPS = 52, 0.070, 7
    FLARE, CRANE, VEE = 34, 40, 34
    SLEEP = ((8, 62), (40, 100), (104, 120), (152, -6))
    OUT = 28
    tailed = -4

    def __init__(self, sp):
        super().__init__(sp)
        s = sp.stand
        self.KICK = (sp.tuck[0] * 0.45, -8, -8 - s * 0.3, -10 - s * 0.3)
        self.REACH = (sp.tuck[0] * 0.6, 6, 26, 40)
        self.RUN = tuple((a, *k) for a, k in zip((sp.tuck[0] * 0.5, -6, -22, -20), ((12, 8), (18, 6), (34, -10), (40, -34))))
        self.PACES = {n: self.PACE for n in ("flap", "rise", "stretch")}
        self.PACES["stretch"] = 1.6

    def float(self, u):
        out, P = super().float(u)
        out2, _ = self.sits(u, self.own + 1.4 * sin(2 * u), 0.003 * sin(2 * u + 0.1), roll=2.4 * sin(u))
        head = out["pelvis"] @ out["neck1"]
        out["neck1"] = out2["pelvis"].inverted() @ head
        out["pelvis"] = out2["pelvis"]
        return out, Vector((0, 0, self.sp.afloat + 0.003 * sin(2 * u + 0.1)))

    def clips(self):
        for n, frames, fn in super().clips():
            if n == "rise":
                frames = round(self.RISE * self.PACE * FPS)
            if n == "stretch":
                frames = round(frames * 1.1)
            yield n, frames, fn


class HarlequinMoves(DuckMoves):
    """At home in rough water and on wet rocks. Its wings help it dive."""
    FLICK = 0.42

    def under(self, u):
        out, P = super().under(u)
        for s in (-1, 1):
            self.wing(out, s, fold=0.55 + 0.20 * sin(u), up=-4 + 16 * cos(u), flex=0.5, twist=6 * sin(u))
        return out, P

    def nod(self, u):
        """The drake to his hen: head thrown up and round in quick circles."""
        on = smooth(0.03, 0.10, u) * (1 - smooth(0.88, 0.97, u))
        a, b = sin(u * 6), cos(u * 6)
        out, P = self.sits(u, self.own + 1.5 * a * on, kick=0.4, rate=4)
        self.neck(out, out["pelvis"], up=self.high + (2 + 16 * a) * on, look=(4 - 10 * b) * on, yaw=0)
        out["jaw"] = rot(X, -8 * on * max(0, b))
        return out, P

    def perch(self, u):
        return super().perch(u)
    LOOKS = ((0.08, 38, 2, 0), (0.24, 10, -6, 0), (0.36, -44, 4, 0), (0.55, -10, 0, 0), (0.66, 30, -8, 8), (0.82, 0, 0, 0))

    def stands(self, fn):
        """A clip on its feet: it sits steeper there than afloat."""
        def at(u):
            own, high, self.own, self.high = self.own, self.high, 20, 78
            try:
                return fn(u)
            finally:
                self.own, self.high = own, high
        return at

    def ways(self):
        k, s = self.sp.scale, self.sp.sole
        real = lambda path: lambda t, base: tuple(v * k for v in path(t, base / k))  # noqa: E731
        return {**super().ways(), "takeoff": (real(M.path_takeoff), M.TAKEOFF, s * k), "land": (real(M.path_land), M.LAND, s * k)}

    def doings(self):
        yield "nod", 3 * FPS, self.nod
        yield "perch", 9 * FPS, self.stands(self.perch)
        yield "takeoff", round(M.TAKEOFF * FPS), self.once(self.stands(self.takeoff))
        yield "land", round(M.LAND * FPS), self.once(self.stands(self.land))


class GoldeneyeMoves(DuckMoves):
    def throw(self, u):
        """The drake's show: forward, then his head flung back till the crown lies on his rump and the bill points to the sky, a call, and a kick that sends up the water."""
        crouch = smooth(0.06, 0.16, u) * (1 - smooth(0.20, 0.26, u))
        back = smooth(0.21, 0.30, u) * (1 - smooth(0.52, 0.66, u))
        call = smooth(0.32, 0.35, u) * (1 - smooth(0.48, 0.52, u))
        kick = smooth(0.40, 0.43, u) * (1 - smooth(0.46, 0.56, u))
        out, P = self.sits(u, self.own - 3 * crouch + 5 * back - 9 * kick, 0.004 * kick, y=0.02 * kick, kick=0.2, rate=3, tail=(0.4 + 0.8 * kick, -4 - 12 * back, 0))
        self.neck(out, out["pelvis"], up=lerp(self.high + 4 - 40 * crouch, 158, back), look=lerp(2 + 4 * crouch, 104, back), reach=(0.55, 0.95, 1.05))
        out["jaw"] = rot(X, -16 * call)
        for s in (-1, 1):
            f, a, b, c = self.KICK
            leg = {}
            self.carried(leg, s, f, a - 14, b - 72, c - 118)
            for n in leg:
                out[n] = out[n].slerp(leg[n], kick)
        return out, P

    def doings(self):
        yield "throw", 3 * FPS, self.throw


ALL = {"loon": (LOON, Loon, LoonMoves, ["summer", "winter"]), "harlequin": (HARLEQUIN, Harlequin, HarlequinMoves, ["drake", "hen"]), "goldeneye": (GOLDENEYE, Goldeneye, GoldeneyeMoves, ["drake", "hen"])}

if __name__ == "__main__":
    name = next(n for n in ALL if n in sys.argv)
    sp, look, moves, kinds = ALL[name]
    birds.make(sp, look(sp), moves, kinds)
