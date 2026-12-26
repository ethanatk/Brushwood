"""The small woodland birds of Southeast Alaska, as they are at the end of March:

thrush      varied thrush, 0.24 m from bill to tail: slate and burnt orange, a black band across the breast. "male", and "female", browner and paler.
wren        Pacific wren, 0.10 m: a round brown ball with its tail stuck up, barred all over.
chickadee   chestnut-backed chickadee, 0.115 m: sooty cap and bib, white cheek, chestnut back and sides.

    blender -b --factory-startup -P blender/songbirds.py -- thrush       (or wren, or chickadee; birds.py says what else it takes)

Writes assets/models/<name>.glb and .json. They're sculpted larger than life, about as large as the gull, and shrunk by birds.py at the end: every measure here is
in those larger metres, but for the paths of taking off and landing.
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
from bigfoot_moves import X, Y, Z, cos, rot, sin, smooth  # noqa: E402
from birds import A, CLAWS, SKIN, fuzz, mix, ramp, unit  # noqa: E402
from birds_moves import FPS, lerp  # noqa: E402

LAY = {"hum": ((0.320, -0.930, -0.100), (0.90, 0.20, 0.40)), "fore": ((-0.150, 0.970, -0.200), (0.95, 0.12, 0.16)), "hand": ((-0.060, -0.985, 0.030), (0.96, 0.02, 0.04)),
       "P": ((-0.030, 0.050), (-0.140, 0.110)), "S": ((0.040, 0.010), (-0.120, 0.080)), "T": ((-0.100, 0.060), (-0.110, 0.050))}


def species(name, scale, stand, sole, neck, tail, tail_long, wing, legs, toes, p_long, s_long, t_long, tail_step=0.001, tail_open=4.0, face=8, lay=None):
    (h1, h2, h3, h4), (sh, el, wr, tip) = neck, wing
    rise = math.degrees(math.atan2(h4[1] - h1[1], h4[0] - h1[0]))
    return M.Species(
        name, stand=stand, sole=sole, afloat=0, scale=scale, face=face, neck_rest=rise, lay={**LAY, **(lay or {})},
        joints={"neck1": (0, *h1), "neck2": (0, *h2), "neck3": (0, *h3), "head": (0, *h4), "tail": (0, *tail), "shoulder": sh, "elbow": el, "wrist": wr, "tip": tip},
        legs=legs, toes=toes, p_dir=(78, 71, 63, 54, 44, 34.5, 25.5, 17.5, 10, 4), p_long=p_long, s_n=6, s_dir=(82, 96), s_long=s_long, t_long=t_long,
        tail_n=6, tail_long=tail_long, tail_open=tail_open, tail_step=tail_step)


THRUSH = species(
    "thrush", 0.50, stand=36, sole=0.128, neck=((0.060, 0.014), (0.078, 0.024), (0.095, 0.034), (0.112, 0.044)), tail=(-0.100, 0.010), tail_long=0.172,
    wing=((0.038, 0.058, 0.024), (0.084, 0.026, 0.026), (0.152, 0.068, 0.027), (0.198, 0.062, 0.026)),
    legs={"hip": (0.020, -0.010, -0.022), "knee": (0.025, 0.004, -0.052), "ankle": (0.028, -0.026, -0.070), "foot": (0.026, 0.0, -0.121)},
    toes={"in": (-24, 0.026, 0.008, 0.0030), "mid": (3, 0.034, 0.009, 0.0030), "out": (28, 0.025, 0.008, 0.0028), "back": (178, 0.021, 0.012, 0.0032)},
    p_long=(0.150, 0.156, 0.164, 0.174, 0.186, 0.196, 0.200, 0.192, 0.170, 0.085), s_long=(0.146, 0.136), t_long=(0.122, 0.104, 0.084))
WREN = species(
    "wren", 0.28, stand=22, sole=0.118, neck=((0.048, 0.014), (0.061, 0.023), (0.074, 0.031), (0.086, 0.038)), tail=(-0.074, 0.016), tail_long=0.112,
    wing=((0.040, 0.046, 0.024), (0.070, 0.022, 0.026), (0.118, 0.052, 0.027), (0.150, 0.048, 0.026)),
    legs={"hip": (0.020, -0.010, -0.022), "knee": (0.025, 0.004, -0.050), "ankle": (0.028, -0.026, -0.064), "foot": (0.026, 0.0, -0.111)},
    toes={"in": (-24, 0.024, 0.009, 0.0026), "mid": (3, 0.032, 0.010, 0.0026), "out": (28, 0.024, 0.009, 0.0024), "back": (178, 0.021, 0.014, 0.0028)},
    p_long=(0.108, 0.111, 0.115, 0.120, 0.126, 0.130, 0.128, 0.118, 0.098, 0.060), s_long=(0.108, 0.104), t_long=(0.096, 0.084, 0.070), tail_step=0.004, tail_open=4.6)
CHICKADEE = species(
    "chickadee", 0.27, stand=34, sole=0.122, neck=((0.048, 0.014), (0.063, 0.024), (0.078, 0.034), (0.092, 0.043)), tail=(-0.082, 0.010), tail_long=0.166,
    wing=((0.041, 0.048, 0.024), (0.082, 0.020, 0.026), (0.140, 0.058, 0.027), (0.182, 0.053, 0.026)),
    legs={"hip": (0.021, -0.010, -0.024), "knee": (0.026, 0.004, -0.052), "ankle": (0.030, -0.026, -0.068), "foot": (0.028, 0.0, -0.115)},
    toes={"in": (-24, 0.023, 0.008, 0.0028), "mid": (3, 0.029, 0.009, 0.0028), "out": (28, 0.023, 0.008, 0.0026), "back": (178, 0.020, 0.012, 0.0032)},
    p_long=(0.138, 0.143, 0.150, 0.160, 0.170, 0.177, 0.178, 0.168, 0.144, 0.080), s_long=(0.136, 0.128), t_long=(0.114, 0.098, 0.080))


# ---------------------------------------------------------------- how they look

class Look:
    """What they share: a soft round body that runs into the head without a neck, and wings and tail of real feathers. A subclass gives the measures and plumage()."""
    LEG = (0.0130, 0.0078, 0.0050, 0.0029)
    THIGH = (0.036, -0.012, -0.030)                      # where on the body its colour is taken from
    CUFF, NAPE, MELT = 0.004, -0.020, 0.012
    FACES, LEG_FACES, CHIN_FACES = (3600, 5200), 1300, 420
    COVER, CHORD = (0.060, 0.036), (0.05, 0.045, 0.03)
    THICK = (0.017, 0.013, 0.0090, 0.0036)
    WIDE, POINT, TAIL_WIDE = (0.036, 0.034, 0.022, 0.040), 0.45, 0.034
    ROUGH = (0.85, 0.40, 0.60, 0.05, 0.42)
    GAP = 0.0084                                         # m between the small feathers laid on the body
    ZOOM = 0.66

    def __init__(self, sp):
        self.sp = sp
        self.J, self.HR = sp.J["head"], S.turn("X", -sp.face)
        J = sp.J
        x = (0.016, 0.6 * J["elbow"][0], J["elbow"][0], (J["elbow"][0] + J["wrist"][0]) / 2, J["wrist"][0], (J["wrist"][0] + J["tip"][0]) / 2, J["tip"][0])
        y = J["wrist"][1]
        self.FRONT = (x, (J["shoulder"][1] + 0.014, J["shoulder"][1] + 0.013, y - 0.002, y + 0.002, y + 0.010, y + 0.007, y - 0.003))
        rx, ry, rz = self.HEAD
        self.SEAM = dict(face=0.034, back=-0.012, trunk=-0.010, low=-(rz + 0.022), skull=-0.020)

    # ------------------------------------------------------------ shapes
    def trunk(self):
        f, J = S.Field((-0.10, -0.17, -0.10), (0.10, 0.20, 0.12), 0.0018), self.sp.J
        self.body(f)
        a, b, c = J["neck1"], J["neck2"], J["head"]
        r0, r1, r2 = self.NECK
        f.limb(a + (0, -0.006, -0.010), b, r0, r1, 0.035)
        f.limb(b, c + (0, -0.004, -0.004), r1, r2, 0.03)
        self.f = f
        return f

    def skull(self):
        """In the head's own axes: +Y along the bill."""
        rx, ry, rz = self.HEAD
        f = S.Field((-rx - 0.022, -0.036, -rz - 0.034), (rx + 0.022, 0.110, rz + 0.016), 0.0009)
        f.ball((0, 0.002, 0.002), (rx, ry, rz), 0.01)
        f.ball((0, ry * 0.58, -0.002), (rx * 0.74, ry * 0.68, rz * 0.66), 0.018)
        f.limb((0, -0.002, -0.004), (0, -0.026, -0.012), rx * 0.96, rx * 1.02, 0.02)
        y, z, r = self.EYE_AT                                                         # the eye set where the head's side is, just there
        xs = np.linspace(0, rx * 1.3, 160)
        d = f.at(np.stack([xs, np.full(160, y), np.full(160, z)], 1))
        self.EYE = A(xs[np.argmax(d > 0)] - 0.42 * r, y, z)
        for s in (-1, 1):
            e = self.EYE * (s, 1, 1)
            f.ball(e + (0.0038 * s, 0.0004, 0), (r * 0.95, r * 1.10, r * 1.02), 0.003, cut=True)
        for a, b in zip(self.BILL, self.BILL[1:]):
            for t in np.linspace(0, 1, 4, endpoint=False):
                y, z, h, w = (np.array(a) + (np.array(b) - a) * t)
                f.ball((0, y, z), (w, max(h * 0.8, 0.001), h), 0.004)
        return f

    def lower(self):
        y1 = self.BILL[-1][0]
        f = S.Field((-0.016, 0.004, -0.030), (0.016, y1 + 0.006, 0.004), 0.0008)
        for y, z, h, w in self.JAW:
            f.ball((0, y, z), (w, 0.0075, h), 0.004)
        return f

    # ------------------------------------------------------------ colours: plumage(p, q, n, kind) for points p on the body as sculpted, q the same in the head's axes
    def own(self, p):
        return (np.asarray(p, dtype=float) - self.J) @ self.HR

    def coat(self, p, n, kind, rng, smooth_=False):
        c = self.plumage(p, self.own(p), n, kind)
        v = rng.uniform(0.94, 1.06, len(p))[:, None]
        return c * 0.93 * v, c * v

    def face(self, h, n, kind):
        rx, ry, rz = self.HEAD
        c = self.plumage(self.J + h @ self.HR.T, h, n @ self.HR.T, kind)
        y0 = self.BILL[0][0]
        bill = ramp(y0 - 0.0010, y0 + 0.0022, h[:, 1] + 0.30 * np.abs(h[:, 0]) - 0.35 * np.clip(h[:, 2] - self.BILL[0][1], 0, 0.02))
        e = np.sqrt(((h - self.EYE * np.stack([np.sign(h[:, 0]), np.ones(len(h)), np.ones(len(h))], 1)) ** 2 * (0.5, 1, 1)).sum(1))
        w, z0, up = np.interp(h[:, 1], [b[0] for b in self.BILL], [b[3] for b in self.BILL]), self.BILL[0][1], self.BILL[0][2]
        off = np.sqrt((h[:, 0] / (w * 1.12)) ** 2 + (np.minimum(h[:, 2] - z0, 0) / (up * 2.4)) ** 2 + (np.maximum(h[:, 2] - z0, 0) / (up * 1.12)) ** 2)            # the bill, and not the face beside it
        bill = np.maximum(bill * ramp(1.15, 0.95, off), ramp(y0 + 0.006, y0 + 0.009, h[:, 1]))
        c = mix(c, self.RING, (ramp(self.EYE_AT[2] * 1.42, self.EYE_AT[2] * 1.10, e) * 0.8)[:, None])
        horn = self.HORN * (1 + 0.15 * fuzz(h, 300)[:, None])
        return mix(c, horn, bill[:, None]), bill

    def chin(self, h, n, kind):
        c = self.plumage(self.J + h @ self.HR.T, h, n @ self.HR.T, kind)
        bill = ramp(self.JAW[1][0] - 0.002, self.JAW[1][0] + 0.002, h[:, 1])
        horn = mix(self.LOWER, self.HORN, ramp(0.45, 0.75, (h[:, 1] - self.JAW[1][0]) / (self.JAW[-1][0] - self.JAW[1][0]))[:, None])
        c = mix(c, horn, bill[:, None])
        return np.where(((n[:, 2] > 0.5) & (np.abs(h[:, 0]) < 0.004) & (h[:, 1] > self.JAW[1][0]))[:, None], A(0.42, 0.20, 0.09), c), bill

    def beak(self, kind):
        return CLAWS

    def leg_mat(self, kind):
        return SKIN

    def foot(self, kind):
        return self.LEGS, self.NAIL

    def eye(self, kind):
        return self.EYE, self.EYE_AT[2], (A(0.004, 0.004, 0.005), A(0.016, 0.010, 0.007), self.RING * 0.5)

    # ------------------------------------------------------------ what's laid on the body
    def feathers(self, P, F, f, kind, rng):
        q = birds.scatter(P, F, lambda p: np.interp(self.own(p)[:, 1], (-0.10, -0.03), (self.GAP * 1.15, self.GAP * 0.80)), lambda p: (p[:, 1] > self.sp.J["tail"][1] - 0.02) & ((self.own(p)[:, 1] < -0.018) | (self.own(p)[:, 2] < self.SEAM["low"])), rng)
        at = self.own(q)
        q = q[(at[:, 1] < -0.070) | (at[:, 2] < self.SEAM["low"]) | self.plain(at, kind)]
        w = np.interp(self.own(q)[:, 1], (-0.10, -0.03), (self.GAP * 1.15, self.GAP * 0.80))
        m = f.slope(q).astype(float)
        d = np.stack([0.25 * q[:, 0] / 0.05, np.full(len(q), -1.0), np.full(len(q), -0.18)], 1) + rng.normal(0, 0.09, (len(q), 3))
        yield q, m, d, w * 2.5 * rng.uniform(0.9, 1.1, len(q)), w * 1.55, 0.010, 0.25, self.laid(q, m, kind, rng)

    def laid(self, q, m, kind, rng):
        return self.coat(q, m, kind, rng)

    def plain(self, q, kind):
        """Whether each point of the head is clear of the edges between its colours: a feather there would blur them."""
        look = lambda d: self.plumage(self.J + (q + d) @ self.HR.T, q + d, np.tile(A(0, 0, 1.0), (len(q), 1)), kind)  # noqa: E731
        c = np.stack([look(A(0, y, z)) for y, z in ((0, 0), (-0.005, 0), (-0.013, 0), (0, 0.004), (0, -0.004), (-0.011, 0.005), (-0.011, -0.005))])
        return (c.max(0) - c.min(0)).max(1) < 0.07 + 0.25 * c[0].max(1)

    def leg_feathers(self, P, F, f, kind, cuff, rng):
        return None

    def face_feathers(self, h, F, f, kind, rng):
        """Small soft ones all over the head, smaller to the front, clear of the eye and the bill."""
        gap = lambda p: np.interp(p[:, 1], (-0.02, 0.02, 0.034), (0.0068, 0.0052, 0.0038))  # noqa: E731
        y0, (y, z, r) = self.BILL[0][0], self.EYE_AT

        def on(p):
            return (np.hypot(p[:, 1] - y, p[:, 2] - z) > r * 1.55) & (np.hypot(p[:, 0], p[:, 2]) > 0.0125) & (p[:, 1] < y0 - 0.003) & (p[:, 1] > -0.022) & (p[:, 2] > -self.HEAD[2] - 0.028)
        q = birds.scatter(h, F, gap, on, rng)
        q = q[self.plain(q, kind)]
        m, g = f.slope(q).astype(float), gap(q)
        d = np.stack([0.5 * q[:, 0] / 0.03, np.full(len(q), -1.0), 0.02 - 0.75 * ramp(0.0, -0.02, q[:, 2])], 1) + rng.normal(0, 0.08, (len(q), 3))
        a, b = self.laid(self.J + q @ self.HR.T, m @ self.HR.T, kind, rng)
        yield q, m, d, g * 2.5 * rng.uniform(0.9, 1.1, len(q)), g * 1.4, 0.008, 0.25, (a, b)

    def onto(self, q, up=0.002):
        """Points moved to the body's surface, and which way is out there."""
        for _ in range(6):
            q = q - self.f.slope(q) * (self.f.at(q) - up)[:, None]
        return q, self.f.slope(q).astype(float)

    def over(self, kind, rng):
        sh, tail = self.sp.J["shoulder"], self.sp.J["tail"]
        for row in range(3):                                                          # the scapulars: over the wing's root, spread or shut
            t = np.linspace(0, 1, 6 - row)
            q, m = self.onto(np.stack([0.015 + 0.010 * row + 0.004 * t, sh[1] + 0.016 - 0.006 * row - 0.085 * t, 0.060 - 0.008 * row - 0.010 * t], 1))
            aim = np.stack([(0.10 + 0.08 * row) * np.ones(len(t)), np.full(len(t), -1.0), -0.10 - 0.10 * t], 1) + rng.normal(0, 0.03, (len(t), 3))
            yield q, m, aim, 0.032 + 0.010 * t, np.full(len(t), 0.021), self.laid(q, m, kind, rng), "trunk"
        for up in (1, -1):
            for y0, long in ((tail[1] + 0.022, 0.040), (tail[1] + 0.004, 0.046)):
                t = np.linspace(0.1, 1, 4)
                q, m = self.onto(np.stack([0.014 * t, y0 + 0.008 * t, tail[2] + 0.018 * up - 0.004 * up * t ** 2], 1), 0.001)
                aim = np.stack([0.24 * t, np.full(4, -1.0), np.full(4, -0.10 * up)], 1)
                yield q, unit(m + A(0, 0, 0.6 * up)), aim, np.full(4, long), np.full(4, 0.018), self.laid(q, m, kind, rng), "tail"


def grey(v, blue=0.0):
    return A(v * (1 - blue), v, v * (1 + blue))


class Thrush(Look):
    HEAD, NECK, EYE_AT = (0.0268, 0.0330, 0.0270), (0.044, 0.039, 0.031), (0.0185, 0.0050, 0.0062)
    BILL = [(0.036, 0.0008, 0.0078, 0.0075), (0.046, 0.0008, 0.0068, 0.0058), (0.057, 0.0004, 0.0056, 0.0042), (0.067, -0.0008, 0.0040, 0.0028), (0.0745, -0.0028, 0.0022, 0.0015), (0.0780, -0.0044, 0.0008, 0.0007)]
    JAW = [(0.026, -0.0100, 0.0050, 0.0095), (0.038, -0.0086, 0.0038, 0.0068), (0.050, -0.0078, 0.0032, 0.0048), (0.061, -0.0072, 0.0024, 0.0032), (0.0700, -0.0070, 0.0013, 0.0017), (0.0735, -0.0070, 0.0007, 0.0009)]
    HORN, LOWER, RING, LEGS, NAIL = A(0.026, 0.024, 0.025), A(0.34, 0.20, 0.055), A(0.030, 0.027, 0.028), A(0.40, 0.19, 0.075), A(0.07, 0.05, 0.04)
    COLS = {"male": dict(up=grey(0.122, 0.10), dark=A(0.020, 0.020, 0.023), orange=A(0.62, 0.205, 0.035), wing=A(0.050, 0.050, 0.056), pale=A(0.58, 0.55, 0.50), band=1.0),
            "female": dict(up=A(0.150, 0.122, 0.096), dark=A(0.085, 0.070, 0.058), orange=A(0.55, 0.245, 0.080), wing=A(0.082, 0.068, 0.056), pale=A(0.56, 0.53, 0.47), band=0.62)}

    def body(self, f):
        f.ball((0, 0.018, -0.008), (0.050, 0.078, 0.052), 0.012, S.turn("X", 8))
        f.ball((0, -0.040, -0.002), (0.043, 0.080, 0.042), 0.045)
        f.ball((0, -0.090, 0.005), (0.026, 0.050, 0.020), 0.045)
        for s in (-1, 1):
            f.ball((0.027 * s, 0.036, 0.018), (0.021, 0.048, 0.021), 0.03)

    def plumage(self, p, q, n, kind):
        k = self.COLS[kind]
        x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]
        hx, hy, hz = np.abs(q[:, 0]), q[:, 1], q[:, 2]
        wob = 0.0016 * fuzz(p, 90)
        side = 0.010 - 0.10 * np.clip(-y, 0, 1)                                       # above this line the back, below it the breast
        back = ramp(side - 0.004, side + 0.005, z + wob)
        c = mix(np.tile(k["orange"], (len(p), 1)), k["pale"], (ramp(-0.030, -0.075, y + 0.55 * z + 0.02) * 0.92)[:, None])       # belly and under the tail white,
        scale = ramp(0.35, 0.60, fuzz(p, 120, 4.0) + 0.45) * ramp(0.0, -0.05, y)
        c = mix(c, k["up"] * 1.4, (0.55 * scale * ramp(-0.045, -0.02, z))[:, None])                                                # its sides scaled with slate
        c = mix(c, k["up"], back[:, None])
        # the head: a slate crown, an orange brow, a dark mask down to the cheek, the throat orange
        head = ramp(-0.040, -0.026, hy)
        brow = 0.0118 + 0.10 * np.clip(-hy, 0, 0.04)                                       # its height, from above the eye back over the cheek
        top = np.where(hz + wob > brow, 1.0, 0.0)
        low = -0.0095 - 0.10 * np.clip(0.03 - hy, 0, 0.06)                                 # the mask's lower edge
        mask = ramp(low - 0.002, low + 0.002, hz + wob) * (1 - top)
        hc = mix(np.tile(k["orange"], (len(p), 1)), k["dark"], mask[:, None])
        hc = mix(hc, k["up"] * 0.92, ramp(brow + 0.0010, brow + 0.0035, hz + wob)[:, None])
        stripe = ramp(0.0040, 0.0024, np.abs(hz + wob - brow)) * ramp(0.022, 0.012, hy) * ramp(-0.045, -0.034, hy)
        hc = mix(hc, k["orange"] * 1.05, stripe[:, None])
        c = mix(c, hc, head[:, None])
        # the band: from behind the cheeks down and across the breast
        t = 0.80 * hz + 0.30 * hy
        at = -0.050 + 0.30 * np.clip(hx - 0.006, 0, 0.05)
        band = ramp(0.0085, 0.0058, np.abs(t - at + wob) - 0.05 * hx) * ramp(0.018, 0.006, z)
        return mix(c, k["dark"], (band * k["band"])[:, None])

    def wing(self, s, row, top, kind, rng):
        k, N = self.COLS[kind], len(s)
        v = rng.uniform(0.94, 1.06, N)[:, None]
        if not top:
            return np.tile(k["up"] * 1.5, (N, 1)) * v, np.tile(mix(k["up"] * 1.6, k["pale"], 0.25), (N, 1)) * v
        a = mix(np.tile(k["up"] * 0.85, (N, 1)), k["wing"], ramp(0.0, 0.2, row)[:, None])
        return a * v, mix(a, k["orange"] * 1.05, ((row > 0.12) * ramp(0.95, 0.75, s))[:, None]) * np.where(row > 0.12, 1.0, v[:, 0])[:, None]                    # two orange bars: the ends of two rows of coverts

    def slab(self, s, row, top, kind, rng):
        k = self.COLS[kind]
        if not top:
            return self.wing(s, row, top, kind, rng)
        bar = np.maximum(ramp(0.10, 0.04, np.abs(row - 0.50)), ramp(0.10, 0.04, np.abs(row - 0.95))) * ramp(0.95, 0.75, s)
        c = mix(mix(np.tile(k["up"] * 0.85, (len(s), 1)), k["wing"], ramp(0.0, 0.2, row)[:, None]), k["orange"], bar[:, None])
        return c, c

    def quill_tint(self, n, kind):
        k, first, i = self.COLS[kind], n[0], int(n[1:])

        def tint(t, x, top):
            if not top:
                return mix(k["wing"] * 1.9, k["pale"], 0.30 * (t < 0.55))
            c = k["wing"]
            lo, hi = (0.34, 0.52) if first == "P" else (0.55, 0.88)
            if lo < t < hi and x > 0 and (first != "P" or 2 <= i <= 8):
                c = mix(c, k["orange"], 0.9)                                          # orange edges, that make a patch on the shut wing
            elif x > 0.9:
                c = mix(c, k["up"] * 1.5, 0.6)
            return c
        return tint

    def tail_tint(self, i, kind):
        k = self.COLS[kind]
        return lambda t, x, top: mix(mix(k["wing"], k["up"], 0.45) * (1 if top else 1.5), k["pale"], 0.75 * (t > 0.93 and i >= 3))


class Wren(Look):
    HEAD, NECK, EYE_AT = (0.0335, 0.0375, 0.0325), (0.049, 0.045, 0.038), (0.0215, 0.0045, 0.0062)
    BILL = [(0.042, -0.0004, 0.0064, 0.0062), (0.052, -0.0004, 0.0052, 0.0044), (0.063, -0.0008, 0.0040, 0.0030), (0.074, -0.0018, 0.0027, 0.0020), (0.0830, -0.0034, 0.0014, 0.0011), (0.0865, -0.0042, 0.0006, 0.0006)]
    JAW = [(0.030, -0.0100, 0.0050, 0.0095), (0.044, -0.0078, 0.0028, 0.0052), (0.056, -0.0068, 0.0023, 0.0035), (0.068, -0.0062, 0.0017, 0.0023), (0.0780, -0.0062, 0.0010, 0.0012), (0.0815, -0.0064, 0.0006, 0.0007)]
    HORN, LOWER, RING, LEGS, NAIL = A(0.050, 0.034, 0.024), A(0.30, 0.19, 0.10), A(0.060, 0.034, 0.020), A(0.25, 0.145, 0.085), A(0.12, 0.08, 0.05)
    FACES = (3400, 5200)
    COVER, WIDE, TAIL_WIDE = (0.050, 0.030), (0.030, 0.027, 0.018, 0.034), 0.030
    ALONG = A(0, 0.16, 0.24, 0.27, 0.35, 0.38, 0.46, 0.49, 0.57, 0.60, 0.68, 0.71, 0.79, 0.82, 0.90, 0.93, 1.0)
    UP, DARK, UNDER, PALE, BUFF = A(0.122, 0.056, 0.024), A(0.034, 0.018, 0.010), A(0.235, 0.122, 0.054), A(0.36, 0.225, 0.120), A(0.30, 0.17, 0.085)

    def body(self, f):
        f.ball((0, 0.008, -0.006), (0.053, 0.066, 0.055), 0.012, S.turn("X", 6))
        f.ball((0, -0.034, 0.000), (0.046, 0.066, 0.045), 0.045)
        f.ball((0, -0.066, 0.010), (0.028, 0.040, 0.022), 0.045)
        for s in (-1, 1):
            f.ball((0.028 * s, 0.024, 0.018), (0.022, 0.044, 0.022), 0.03)

    def plumage(self, p, q, n, kind):
        z = p[:, 2]
        hy, hz = q[:, 1], q[:, 2]
        wob = 0.0025 * fuzz(p, 100)
        back = ramp(-0.008, 0.014, z + wob)
        c = mix(np.tile(self.UNDER, (len(p), 1)), self.UP, back[:, None])
        head = ramp(-0.034, -0.018, hy)
        hc = mix(np.tile(self.PALE * 0.86, (len(p), 1)), self.UP * 0.95, ramp(-0.004, 0.004, hz + wob)[:, None])                       # throat pale, crown brown,
        hc = mix(hc, self.BUFF * 0.75, (0.5 * ramp(0.35, 0.60, fuzz(p, 230, 2.0) + 0.45) * ramp(0.008, 0.002, hz))[:, None])                 # cheeks flecked
        brow = 0.0135 + 0.05 * np.clip(-hy, 0, 0.04)
        hc = mix(hc, self.PALE * 1.05, (0.85 * ramp(0.0038, 0.0018, np.abs(hz + wob * 0.5 - brow)) * ramp(-0.030, -0.020, hy) * ramp(0.040, 0.032, hy))[:, None])
        hc = mix(hc, self.DARK * 1.4, (0.55 * ramp(0.0040, 0.0018, np.abs(hz - 0.0045)) * ramp(-0.022, -0.012, hy))[:, None])                # and a dark line through the eye
        return mix(c, hc, head[:, None])

    def laid(self, q, m, kind, rng):
        c = self.plumage(q, self.own(q), m, kind) * rng.uniform(0.92, 1.08, len(q))[:, None]
        rear = ramp(0.045, -0.02, q[:, 1])[:, None]                                   # barred behind: each feather's end dark, or pale
        dark = rng.random(len(q))[:, None] < 0.55
        return c, np.where(dark, mix(c, self.DARK, 0.75 * rear), mix(c, self.PALE, 0.35 * rear))

    def wing(self, s, row, top, kind, rng):
        N = len(s)
        c = np.tile(self.UP * 1.05 if top else self.BUFF, (N, 1)) * rng.uniform(0.9, 1.1, N)[:, None]
        dark = (np.arange(N) % 2 == 0)[:, None]
        return mix(c, self.DARK, 0.35 * dark), np.where(dark, mix(c, self.DARK, 0.5), mix(c, self.PALE, 0.55 if top else 0.2))

    def slab(self, s, row, top, kind, rng):
        c = np.tile(self.UP if top else self.BUFF, (len(s), 1))
        return c, c

    def _barred(self, t, top, hi, lo):
        dark = int(math.floor((t - 0.005) / 0.11 + 0.75)) % 2 == 0 if t > 0.1 else True
        return (lo if dark else hi) * (1 if top else 1.5)

    def quill_tint(self, n, kind):
        first = n[0] == "P"
        return lambda t, x, top: self._barred(t, top, mix(self.UP, self.PALE, 0.70 if first and x > 0 else 0.35), self.DARK * 1.15)

    def tail_tint(self, i, kind):
        return lambda t, x, top: self._barred(t, top, self.UP * 1.45, self.DARK * 1.1)


class Chickadee(Look):
    HEAD, NECK, EYE_AT = (0.0395, 0.0425, 0.0385), (0.051, 0.049, 0.043), (0.0265, 0.0060, 0.0066)
    BILL = [(0.045, -0.0010, 0.0078, 0.0078), (0.053, -0.0010, 0.0070, 0.0062), (0.061, -0.0016, 0.0056, 0.0045), (0.068, -0.0030, 0.0036, 0.0028), (0.0730, -0.0046, 0.0016, 0.0014), (0.0745, -0.0052, 0.0007, 0.0007)]
    JAW = [(0.034, -0.0120, 0.0055, 0.0105), (0.046, -0.0098, 0.0038, 0.0066), (0.054, -0.0090, 0.0034, 0.0050), (0.062, -0.0082, 0.0025, 0.0033), (0.0685, -0.0076, 0.0013, 0.0017), (0.0705, -0.0076, 0.0007, 0.0009)]
    HORN, LOWER, RING, LEGS, NAIL = A(0.020, 0.018, 0.018), A(0.022, 0.020, 0.020), A(0.016, 0.012, 0.010), A(0.060, 0.064, 0.072), A(0.03, 0.03, 0.032)
    FACES = (3600, 6000)
    CAP, BIB, WHITE, BACK, BELLY, WING, EDGE = A(0.030, 0.019, 0.013), A(0.013, 0.011, 0.011), A(0.72, 0.70, 0.66), A(0.215, 0.066, 0.024), A(0.48, 0.45, 0.41), A(0.062, 0.057, 0.054), A(0.33, 0.31, 0.29)

    def body(self, f):
        f.ball((0, 0.010, -0.008), (0.055, 0.068, 0.056), 0.012, S.turn("X", 8))
        f.ball((0, -0.036, -0.002), (0.047, 0.070, 0.045), 0.045)
        f.ball((0, -0.074, 0.005), (0.027, 0.044, 0.020), 0.045)
        for s in (-1, 1):
            f.ball((0.029 * s, 0.026, 0.018), (0.022, 0.044, 0.022), 0.03)

    def plumage(self, p, q, n, kind):
        x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]
        hx, hy, hz = np.abs(q[:, 0]), q[:, 1], q[:, 2]
        wob = 0.0022 * fuzz(p, 90)
        c = np.tile(self.BELLY, (len(p), 1))
        flank = ramp(-0.050, -0.030, z + 0.30 * (x - 0.03) + wob) * ramp(0.016, 0.030, x) * ramp(0.060, 0.040, y)            # chestnut sides, a pale belly between
        c = mix(c, self.BACK * 1.12, flank[:, None])
        c = mix(c, self.BACK, ramp(0.004, 0.014, z + wob - 0.25 * np.clip(y - 0.03, 0, 1))[:, None])
        # the head: a cap down to the eye, a white cheek running back into a point, a black bib
        cap = ramp(-0.0016, 0.0016, hz + wob * 0.6 - (-0.0030 + 0.10 * np.clip(0.010 - hy, 0, 0.05) - 0.5 * np.clip(hy - 0.034, 0, 0.02)))
        head = ramp(-0.048, -0.040, hy + wob + 0.35 * np.clip(hz, 0, 0.05))
        hc = np.tile(self.WHITE, (len(p), 1))
        hc = mix(hc, self.CAP, cap[:, None])
        under = -0.0145 - 0.45 * np.clip(0.036 - hy, 0, 0.012) - 0.16 * np.clip(0.024 - hy, 0, 0.05) + 1.2 * np.clip(hy - 0.034, 0, 0.02)
        bib = ramp(under + 0.0016, under - 0.0016, hz + wob * 0.6) * ramp(-0.030, -0.022, hy + 0.35 * np.clip(-hz - 0.02, 0, 0.05)) * ramp(0.0016, -0.0016, hx - 0.041 + 6.0 * np.clip(-hz - 0.058, 0, 0.02) ** 1.2)
        hc = mix(hc, self.BIB, bib[:, None])
        c = mix(c, hc, (head * ramp(-0.074, -0.068, hz + wob))[:, None])
        return c

    def wing(self, s, row, top, kind, rng):
        N = len(s)
        v = rng.uniform(0.94, 1.06, N)[:, None]
        if not top:
            return np.tile(self.EDGE * 0.8, (N, 1)) * v, np.tile(self.EDGE, (N, 1)) * v
        a = mix(np.tile(mix(self.WING, self.BACK, 0.45), (N, 1)), self.WING, ramp(-0.2, 0.2, row)[:, None])
        return a * v, mix(a, self.EDGE, 0.55 * ramp(0.0, 0.2, row)[:, None]) * v

    def slab(self, s, row, top, kind, rng):
        c = np.tile(self.WING * 1.4 if top else self.EDGE * 0.8, (len(s), 1))
        return c, c

    def quill_tint(self, n, kind):
        return lambda t, x, top: mix(self.WING * (1 if top else 2.6), self.EDGE, (0.9 if n[0] != "P" else 0.75) * (x > 0.9 and t > 0.12)) if top else self.WING * 2.8

    def tail_tint(self, i, kind):
        return lambda t, x, top: mix(self.WING * (1.1 if top else 2.4), self.EDGE, 0.6 * (x > 0.9))


# ---------------------------------------------------------------- how they move

TAKEOFF, LEAP, LAND, TOUCH = 0.50, 0.10, 0.60, 0.38                # s, for all three; life-sized metres in the paths


def path_takeoff(t, sole):
    """[m ahead, m up] of the trunk's middle, from where the feet are: down, and off, steeply."""
    crouch, q = smooth(0, 0.07, t) * (1 - smooth(0.075, 0.11, t)), max(0.0, t - LEAP)
    return 1.6 * q + 4.0 * q * q, sole * (1 - 0.26 * crouch) + 1.3 * q + 0.4 * q * q


def path_land(t, sole):
    q = min(0.0, t - TOUCH)
    sit = smooth(TOUCH - 0.01, TOUCH + 0.05, t) * (1 - smooth(TOUCH + 0.06, TOUCH + 0.17, t))
    return 0.8 * q - 5.0 * q * q, sole * (1 - 0.24 * sit) - 0.25 * q + 0.3 * q * q


def arch(k):
    """Up and down again, once, for k of 0..1."""
    return max(0.0, math.sin(math.pi * min(max(k, 0), 1)))


class Moves(M.Poser):
    """Quick, in stops and starts. The clips with wingbeats in them are drawn out by PACE, so that a beat has 8 frames, and quickened again at the end."""
    ALOFT = ("flap", "bound")
    BEATS = 11                                           # wingbeats a second
    CRUISE = 8.0
    HOP = dict(long=0.13, high=0.040, T=0.30)                  # m a hop, how high, and s (landing and gathering in between)
    BEAT = dict(up=48, high=10, flex=0.60, wrist=20, fingers=24)
    LOOKS = ((0.05, 40, 2, 0), (0.13, 18, -12, 14), (0.22, -34, 4, 0), (0.31, -62, -2, -8), (0.38, -20, 10, 0), (0.49, 28, -16, 18), (0.57, 58, 0, 0), (0.68, 10, 6, -10), (0.79, -40, 0, 0), (0.91, 0, 0, 0))
    EVERY = 8

    def __init__(self, sp):
        super().__init__(sp)
        self.high = self.own + sp.neck_rest + self.lifted
        self.PACE = self.BEATS * self.EVERY / FPS
        self.PACES = {n: self.PACE for n in ("takeoff", "flap", "land")} | {"hop": 3}
        self.SPEEDS = {"hop": self.HOP["long"] * sp.scale / self.HOP["T"], "flap": self.CRUISE, "bound": self.CRUISE}
    own, lifted, tailed = 38, 6, 0

    # ------------------------------------------------------------ perched
    def perch(self, u):
        br, puff = sin(u * 8), math.exp(-(((u - 0.74) / 0.02) ** 2))
        yaw, look, tip = self.glances(u, self.LOOKS, 0.009)
        flick = sum(math.exp(-(((u - a) / 0.006) ** 2)) for a in (0.14, 0.32, 0.58, 0.80))
        turn = 10 * (smooth(0.36, 0.37, u) - smooth(0.90, 0.91, u))                                  # shifts a little on its feet
        out, P = self.stood(self.own + 0.8 * br + 4 * puff + 3 * flick, (0, 0, -0.004 * flick + 0.003 * puff), yaw=turn * 0.6)
        self.shut(out, 0.004 + 0.05 * flick + 0.10 * puff)
        self.tail(out, 0.3 + 0.35 * flick + 0.5 * puff, pitch=self.tailed + br - 9 * flick, yaw=5 * sin(9 * u) * puff)
        self.neck(out, out["pelvis"], up=self.high, look=look, yaw=yaw, tip=tip)
        return out, P

    def preen(self, u):
        """At its breast, then over its shoulder into the wing: short in the neck, so it's the head that does it."""
        a, b = smooth(0.05, 0.09, u) * (1 - smooth(0.42, 0.46, u)), smooth(0.56, 0.60, u) * (1 - smooth(0.91, 0.95, u))
        nib, draw = (a + b) * max(0, sin(u * 36)), sin(u * 7)
        out, P = self.stood(self.own + 10 * a + 2 * b, (0, 0, 0), roll=-5 * b)
        self.shut(out, 0.02 + 0.12 * b)
        self.tail(out, 0.4 + 0.5 * b, pitch=self.tailed - 4 * b)
        self.neck(out, out["pelvis"], up=self.high + 4 * a, look=-(54 + 7 * draw) * a - (34 + 9 * draw) * b, yaw=34 * a - 94 * b)
        out["jaw"] = rot(X, -8 * nib)
        return out, P

    # ------------------------------------------------------------ hopping
    def hop(self, u):
        """Both feet together, and a stop between: gather, up, down."""
        g, sp, f = self.HOP, self.sp, self.foot()
        k = min(max((u - 0.12) / 0.68, 0), 1)                 # on the ground from 0.80 round to 0.12
        up, dip, air = g["high"] * arch(k), arch((u + 0.20) % 1 / 0.32) * ((u + 0.20) % 1 < 0.32), smooth(0.12, 0.26, u) * (1 - smooth(0.64, 0.80, u))
        out = {"pelvis": rot(X, self.own * 0.72 + 9 * cos(u + 0.1))}
        P = Vector((0, 0, sp.sole * (0.92 - 0.10 * dip) + up))
        for s in (-1, 1):                                                              # the feet stay where they are while the bird, held in place, goes on over them
            y = g["long"] * (-u if u < 0.12 else lerp(-0.12, 0.20, smooth(0, 1, k)) if u < 0.80 else 1.0 - u) - 0.04 * g["long"]
            self.leg(out, P, s, (f.x * s, f.y + y, f.z + up * 1.03), lerp(0, -14, air), rot(X, -26 * air))
            self.grip(out, s, 30 * air)
        self.shut(out, 0.02 + 0.06 * air)
        self.tail(out, 0.3 + 0.3 * air, pitch=self.tailed - 8 * sin(u))
        self.neck(out, out["pelvis"], up=self.high - 8 + 5 * cos(u), look=-3)
        return out, P

    # ------------------------------------------------------------ flying
    def flap(self, u):
        out, P = self.flying(8 - 2 * cos(u - 0.1), z=-0.010 * sin(u - 0.02), up=self.sp.neck_rest * 0.6, tail=(0.7, -2 + 4 * sin(u - 0.1), 0))
        self.beat(out, u, 1.1)
        return out, P

    def bound(self, u):
        """Between bursts of beats: wings shut, a small dart going up and over."""
        out, P = self.flying(3 + 1.5 * sin(u), up=self.sp.neck_rest * 0.5, tail=(0.2, 0, 0))
        self.shut(out, 0.10 + 0.01 * sin(2 * u))
        return out, P

    def takeoff(self, u):
        sp, f, t = self.sp, self.foot(), u * TAKEOFF
        y, z = path_takeoff(t, sp.sole * sp.scale)
        P = Vector((0, y / sp.scale, z / sp.scale))
        q = max(0.0, t - LEAP)
        go = smooth(0.05, 0.11, t)
        out = {"pelvis": rot(X, lerp(self.own - 12 * smooth(0, 0.06, t), 48, go) - 36 * smooth(0.14, 0.42, t))}
        self.neck(out, out["pelvis"], up=lerp(self.high, 26, smooth(0.04, 0.30, t)), look=0)
        self.tail(out, 0.3 + 1.6 * go * (1 - smooth(0.20, 0.42, t)) + 0.3 * go, pitch=lerp(self.tailed, -4, go) - 12 * go * (1 - smooth(0.15, 0.35, t)))
        stand, air = dict(out), {}
        off = P if t < LEAP + 0.004 else Vector((0, 0.004 / sp.scale, sp.sole * 1.02))
        for s in (-1, 1):
            self.leg(stand, off, s, (f.x * s, f.y, f.z), lerp(0, -26, smooth(0.05, LEAP, t)), rot(X, -34 * smooth(0.07, LEAP, t)))
            self.grip(stand, s, 10)
        k = smooth(LEAP, 0.30, t)
        for s in (-1, 1):
            self.carried(air, s, *(lerp(a, b, k) for a, b in zip((sp.tuck[0] * 0.3, -20, -30, -50), sp.tuck)))
            self.grip(air, s, 30 + 10 * k)
        for n in air:
            out[n] = stand[n].slerp(air[n], smooth(LEAP, LEAP + 0.02, t))
        self.beat(out, max(0.0, (t - 0.085) * self.BEATS), lerp(1.45, 1.1, smooth(0.15, 0.45, t)), 1 - smooth(0.035, 0.09, t))
        return out, P

    def land(self, u):
        sp, f, t = self.sp, self.foot(), u * LAND
        near, done = smooth(0.02, 0.28, t), smooth(TOUCH + 0.01, TOUCH + 0.18, t)
        y, z = path_land(t, sp.sole * sp.scale)
        P = Vector((0, y / sp.scale, z / sp.scale))
        out = {"pelvis": rot(X, lerp(lerp(8, 56, near), self.own, done))}
        self.neck(out, out["pelvis"], up=lerp(lerp(20, 62, near), self.high, done), look=-8 * (1 - done))
        fan = near * (1 - smooth(TOUCH + 0.01, TOUCH + 0.14, t))
        self.tail(out, 0.6 + 2.0 * fan - 0.3 * done, pitch=lerp(-2, self.tailed, done) - 18 * fan)
        fwd, air, stand = smooth(0.12, 0.33, t), {}, dict(out)
        for s in (-1, 1):
            self.carried(air, s, *(lerp(a, b, fwd) for a, b in zip(sp.tuck, sp.fwd)))
            self.grip(air, s, lerp(40, -8, fwd))
            self.leg(stand, P if t > TOUCH - 0.02 else Vector((0, -0.03, sp.sole)), s, (f.x * s, f.y, f.z), 0)
            self.grip(stand, s, 10)
        for n in air:
            out[n] = air[n].slerp(stand[n], smooth(TOUCH - 0.025, TOUCH, t))
        self.beat(out, t * self.BEATS, lerp(1.0, 1.3, near), smooth(TOUCH - 0.01, TOUCH + 0.09, t))
        return out, P

    def ways(self):
        return {"takeoff": (path_takeoff, TAKEOFF, self.sp.sole * self.sp.scale), "land": (path_land, LAND, self.sp.sole * self.sp.scale)}

    def clips(self):
        yield "perch", 9 * FPS, self.perch
        yield from self.doings()
        yield "preen", 5 * FPS, self.preen
        yield "hop", round(3 * self.HOP["T"] * FPS), self.hop
        yield "takeoff", round(TAKEOFF * self.PACE * FPS), self.once(self.takeoff)
        yield "flap", self.EVERY, self.flap
        yield "bound", FPS, self.bound
        yield "land", round(LAND * self.PACE * FPS), self.once(self.land)


class ThrushMoves(Moves):
    own, lifted, tailed, BEATS, CRUISE = 31, 8, -3, 10, 9.0
    HOP = dict(long=0.24, high=0.045, T=0.34)

    def sing(self, u):
        """One long note on one pitch, drawn out of the whole bird: head up, bill open, trembling."""
        on = smooth(0.04, 0.14, u) * (1 - smooth(0.80, 0.94, u))
        note = smooth(0.16, 0.20, u) * (1 - smooth(0.70, 0.76, u))
        shiver = note * sin(u * 45)
        out, P = self.stood(self.own + 8 * on + 0.5 * shiver, (0, 0, 0.003 * on))
        self.shut(out, 0.05 * on + 0.006 * shiver)
        self.tail(out, 0.35 + 0.2 * note, pitch=self.tailed + 7 * on + 1.2 * shiver)
        self.neck(out, out["pelvis"], up=self.high + 6 * on, look=20 * on)
        out["jaw"] = rot(X, -13 * note)
        return out, P

    def toss(self, u):
        """After what's under the fallen leaves: takes one in its bill, flings it aside with a jerk backward; looks; then has what's there."""
        out_ = lambda a: smooth(a, a + 0.03, u) * (1 - smooth(a + 0.10, a + 0.13, u))  # noqa: E731
        a, b, c = out_(0.06), out_(0.30), out_(0.62) + out_(0.70)
        fling = [math.exp(-(((u - t) / 0.014) ** 2)) for t in (0.165, 0.405)]
        down = min(a + b + c, 1)
        jerk = fling[0] + fling[1]
        yaw, look, tip = self.glances(u, ((0.20, 24, -20, 24), (0.27, 0, 0, 0), (0.47, -30, -26, -24), (0.56, 0, 0, 0), (0.86, 36, 4, 0), (0.95, 0, 0, 0)), 0.012)
        out, P = self.stood(self.own - 52 * down + 12 * jerk, (0, -0.020 * down - 0.014 * jerk, -0.026 * down))
        self.shut(out, 0.02 + 0.10 * jerk)
        self.tail(out, 0.3 + 0.5 * jerk, pitch=self.tailed - 6 * down)
        swing = 70 * fling[0] - 70 * fling[1]
        self.neck(out, out["pelvis"], up=lerp(self.high, -46, down), look=lerp(look, -60, down) + 20 * jerk, yaw=yaw * (1 - down) + swing, tip=tip * (1 - down))
        out["jaw"] = rot(X, -10 * down * (1 - jerk) * abs(sin(u * 20)))
        return out, P

    def doings(self):
        yield "sing", 3 * FPS, self.sing
        yield "toss", 5 * FPS, self.toss


class WrenMoves(Moves):
    own, lifted, tailed, BEATS, CRUISE = 22, 6, -62, 20, 6.5
    HOP = dict(long=0.20, high=0.035, T=0.20)

    def perch(self, u):
        """Never still: bobbing on its legs, tail up."""
        out, P = super().perch(u)
        bob = sum(math.exp(-(((u - a) / 0.007) ** 2)) for a in (0.06, 0.085, 0.27, 0.45, 0.475, 0.50, 0.70, 0.87, 0.895))
        out2, P2 = self.stood(self.own - 5 * bob, (0, 0, -0.020 * bob))
        for n in ("pelvis", *(b + t for b in ("fem", "tib", "tar", "foot") for t in "RL")):
            out[n] = out2[n]
        self.tail(out, 0.35, pitch=self.tailed - 12 * bob + 2 * sin(5 * u))
        return out, P2

    def sing(self, u):
        """Seven seconds without a breath, the whole of it shaking."""
        on = smooth(0.01, 0.05, u) * (1 - smooth(0.93, 0.98, u))
        note = smooth(0.05, 0.06, u) * (1 - smooth(0.90, 0.92, u))
        trill = note * sin(u * 91) * (0.5 + 0.5 * abs(sin(u * 4)))
        out, P = self.stood(self.own + 20 * on + 0.8 * trill, (0, 0, 0.004 * on))
        self.shut(out, 0.06 * on + 0.012 * trill)
        self.tail(out, 0.5 * on + 0.35, pitch=self.tailed + 22 * on + 3 * trill)
        self.neck(out, out["pelvis"], up=self.high + 12 * on, look=26 * on + 2 * trill, yaw=26 * on * sin(u * 2))
        out["jaw"] = rot(X, -note * (13 + 7 * sin(u * 45.5)))
        return out, P

    def poke(self, u):
        """Into the moss and the cracks for spiders: down, in, out, and round to the next."""
        n = 4
        i, k = int(u * n) % n, u * n % 1.0
        side = (0, 34, -30, 14)
        yaw = lerp(side[i - 1], side[i], smooth(0, 0.10, k))
        down = smooth(0.12, 0.24, k) * (1 - smooth(0.74, 0.88, k))
        stab = down * (smooth(0.26, 0.32, k) - smooth(0.38, 0.46, k) + smooth(0.52, 0.58, k) - smooth(0.62, 0.72, k))
        out, P = self.stood(self.own - 30 * down - 14 * stab, (0, -0.010 * down, -0.022 * down - 0.008 * stab))
        self.shut(out, 0.01 + 0.02 * stab)
        self.tail(out, 0.35, pitch=self.tailed + 6 * down)
        self.neck(out, out["pelvis"], up=lerp(self.high, lerp(12, -30, stab), down), look=lerp(0, -30 - 24 * stab, down), yaw=yaw)
        out["jaw"] = rot(X, -8 * stab)
        return out, P

    def doings(self):
        yield "sing", 7 * FPS, self.sing
        yield "poke", 4 * FPS, self.poke


class ChickadeeMoves(Moves):
    own, lifted, tailed, BEATS, CRUISE = 29, 9, -3, 18, 7.0
    HOP = dict(long=0.22, high=0.040, T=0.20)

    def call(self, u):
        """Chick-a, dee, dee: a quick bow and two hoarse notes, wings flicking."""
        on = smooth(0.02, 0.10, u) * (1 - smooth(0.86, 0.97, u))
        k = [smooth(a, a + 0.03, u) * (1 - smooth(a + w, a + w + 0.04, u)) for a, w in ((0.16, 0.04), (0.26, 0.04), (0.40, 0.12), (0.62, 0.12))]
        s = sum(k)
        out, P = self.stood(self.own - 6 * on - 4 * s, (0, 0, -0.004 * s))
        self.shut(out, 0.03 * on + 0.05 * (k[0] + k[1]))
        self.tail(out, 0.35 + 0.3 * s, pitch=self.tailed - 5 * s)
        self.neck(out, out["pelvis"], up=self.high - 8 * on, look=6 * on + 4 * s, yaw=14 * on * sin(u))
        out["jaw"] = rot(X, -16 * s)
        return out, P

    def hammer(self, u):
        """A seed held down under its toes, and hammered open."""
        over = smooth(0.02, 0.07, u) * (1 - smooth(0.62, 0.68, u))
        k = u / 0.60 * 10 % 1.0
        hit = over * smooth(0.0, 0.35, k) * (1 - smooth(0.45, 0.90, k)) * (0 if 0.28 < u < 0.36 else 1)
        yaw, look, tip = self.glances(u, ((0.72, 40, 4, 0), (0.80, -30, 0, 12), (0.93, 0, 0, 0)), 0.012)
        eat = smooth(0.66, 0.68, u) * (1 - smooth(0.78, 0.82, u))
        out, P = self.stood(self.own - 26 * over - 18 * hit, (0, -0.026 * over, -0.026 * over - 0.010 * hit))
        self.shut(out, 0.01 + 0.02 * hit)
        self.tail(out, 0.3, pitch=self.tailed - 6 * over)
        self.neck(out, out["pelvis"], up=lerp(self.high, lerp(-2, -56, hit), over), look=lerp(look, -62 - 22 * hit, over), yaw=yaw, tip=tip)
        out["jaw"] = rot(X, -9 * eat * max(0, sin(u * 34)))
        return out, P

    def hang(self, u):
        """Upside down from the end of a twig, picking it over. The twig is where the ground was."""
        sway = sin(u)
        n = 5
        k = u * n % 1.0
        peck = smooth(0.30, 0.40, k) * (1 - smooth(0.46, 0.62, k)) * (int(u * n) % n != 3)
        yaw, look, tip = self.glances(u, ((0.10, 24, 0, 0), (0.30, -26, 0, 14), (0.50, 10, 0, 0), (0.62, 60, 14, 0), (0.80, -14, 0, 0), (0.95, 0, 0, 0)), 0.015)
        out, P = self.stood(self.own + 14, (0, 0, -0.012 - 0.006 * peck), grip=52)
        self.shut(out, 0.02 + 0.015 * peck)
        self.tail(out, 0.45, pitch=self.tailed - 12)
        self.neck(out, out["pelvis"], up=lerp(self.high - 20, 6, peck), look=lerp(-18, -70, peck) + look, yaw=yaw, tip=tip)
        over = rot(X, 158 + 5 * sway) @ rot(Y, 3 * sin(u - 0.2))
        out["pelvis"] = over @ out["pelvis"]
        return out, over @ P

    def doings(self):
        yield "call", 2 * FPS, self.call
        yield "hammer", 5 * FPS, self.hammer
        yield "hang", 7 * FPS, self.hang


ALL = {"thrush": (THRUSH, Thrush, ThrushMoves, ["male", "female"]), "wren": (WREN, Wren, WrenMoves, ["adult"]), "chickadee": (CHICKADEE, Chickadee, ChickadeeMoves, ["adult"])}

if __name__ == "__main__":
    name = next(n for n in ALL if n in sys.argv)
    sp, look, moves, kinds = ALL[name]
    birds.make(sp, look(sp), moves, kinds)
