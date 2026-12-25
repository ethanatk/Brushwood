"""Common raven: glossy black, with a deep bill, a shaggy throat and a wedge of a tail. 0.64 m from bill to tail and 1.25 m across the wings.

    blender -b --factory-startup -P blender/raven.py       (birds.py says what else it takes)

Writes assets/models/raven.glb and raven.json. A crow it is not: twice the weight, the bill as long as the head, the wings fingered and the tail a wedge.
"""
import os
import sys

import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import birds  # noqa: E402
import birds_moves as M  # noqa: E402
import sculpt as S  # noqa: E402
from bigfoot_moves import X, Y, cos, rot, sin, smooth  # noqa: E402
from birds import A, CLAWS, fuzz, mix, ramp, unit  # noqa: E402
from birds_moves import FPS, lerp  # noqa: E402

RAVEN = M.Species(
    "raven", stand=40, sole=0.180, afloat=0,
    joints={"neck1": (0, 0.082, 0.016), "neck2": (0, 0.116, 0.027), "neck3": (0, 0.148, 0.037), "head": (0, 0.180, 0.046), "tail": (0, -0.118, 0.012),
            "shoulder": (0.040, 0.085, 0.030), "elbow": (0.138, 0.030, 0.033), "wrist": (0.252, 0.090, 0.034), "tip": (0.342, 0.083, 0.033)},
    legs={"hip": (0.034, -0.008, -0.030), "knee": (0.044, 0.030, -0.060), "ankle": (0.038, -0.030, -0.114), "foot": (0.036, 0.0, -0.172)},
    toes={"in": (-26, 0.031, 0.012, 0.0045), "mid": (3, 0.040, 0.013, 0.0045), "out": (31, 0.031, 0.011, 0.0042), "back": (178, 0.024, 0.017, 0.0048)},
    p_dir=(76, 69, 61, 52, 42, 32.5, 23.5, 15.5, 8, 1), p_long=(0.212, 0.218, 0.232, 0.258, 0.290, 0.316, 0.328, 0.320, 0.282, 0.200),
    s_n=9, s_dir=(80, 96), s_long=(0.205, 0.190), t_long=(0.182, 0.176, 0.160), tail_n=6, tail_long=0.238, tail_open=4.6, tail_step=0.0085, fingers=range(5, 10), face=12)

EYE, EYE_R = A(0.0172, 0.0215, 0.0050), 0.0060
BLACK, SHEEN, DULL = A(0.0105, 0.0108, 0.0135), A(0.026, 0.030, 0.046), A(0.0125, 0.0115, 0.0115)
BILL, FOOT = A(0.017, 0.0165, 0.018), A(0.018, 0.0172, 0.0175)


class Look:
    LEG = (0.0225, 0.0130, 0.0080, 0.0044)
    CUFF, NAPE = 0.004, -0.026
    FACES = (2600, 3600)
    COVER = (0.082, 0.048)                              # m the coverts reach over the long feathers: along the arm, and at the wing's tip
    CHORD = (0.09, 0.075, 0.05)
    FRONT = ((0.02, 0.07, 0.138, 0.19, 0.252, 0.300, 0.342), (0.103, 0.104, 0.092, 0.092, 0.103, 0.100, 0.088))
    THICK = (0.022, 0.017, 0.0120, 0.0045)
    WIDE, POINT, TAIL_WIDE = (0.040, 0.044, 0.030, 0.043), 0.3, 0.048
    MELT = 0
    ROUGH = (0.46, 0.38, 0.55, 0.06, 0.42)

    # ------------------------------------------------------------ shapes
    def trunk(self):
        f = S.Field((-0.10, -0.20, -0.10), (0.10, 0.23, 0.11), 0.0018)
        f.ball((0, 0.032, -0.010), (0.054, 0.088, 0.057), 0.012, S.turn("X", 6))
        f.ball((0, -0.045, -0.002), (0.047, 0.090, 0.045), 0.045)
        f.ball((0, -0.102, 0.007), (0.030, 0.060, 0.024), 0.045)
        f.limb((0, 0.055, 0.032), (0, -0.080, 0.018), 0.023, 0.018, 0.03)
        for s in (-1, 1):
            f.ball((0.032 * s, 0.050, 0.022), (0.022, 0.052, 0.022), 0.03)
        f.limb((0, 0.070, 0.006), (0, 0.116, 0.022), 0.048, 0.041, 0.025)
        f.limb((0, 0.116, 0.022), (0, 0.158, 0.037), 0.041, 0.034, 0.025)
        f.limb((0, 0.158, 0.037), (0, 0.186, 0.044), 0.034, 0.026, 0.02)
        f.limb((0, 0.110, -0.004), (0, 0.168, 0.018), 0.027, 0.021, 0.03)              # the shaggy throat
        return f

    def skull(self):
        """In the head's own axes: +Y along the bill."""
        f = S.Field((-0.034, -0.036, -0.034), (0.034, 0.116, 0.038), 0.00085)
        f.ball((0, 0.004, 0.0035), (0.0235, 0.0325, 0.0245), 0.01)
        f.ball((0, 0.024, 0.0045), (0.0180, 0.0260, 0.0170), 0.014)
        f.ball((0, 0.022, -0.0060), (0.0165, 0.0240, 0.0125), 0.012)
        f.limb((0, -0.002, -0.004), (0, -0.026, -0.009), 0.0225, 0.0265, 0.02)
        for s in (-1, 1):
            e = EYE * (s, 1, 1)
            f.ball(e + (0.0025 * s, 0.002, 0), (0.0052, 0.0078, 0.0055), 0.004, cut=True)
            f.path([(0.0168 * s, 0.013, 0.0118), (0.0172 * s, 0.022, 0.0124), (0.0150 * s, 0.032, 0.0096)], [0.0020, 0.0024, 0.0016], 0.005)
            f.ball(e - (0.0050 * s, 0, 0), 0.0060, 0.003)
        line = [(0.036, 0.0020, 0.0130, 0.0100), (0.050, 0.0030, 0.0127, 0.0088), (0.064, 0.0026, 0.0115, 0.0074), (0.078, 0.0006, 0.0095, 0.0057), (0.090, -0.0026, 0.0064, 0.0040),
                (0.0985, -0.0062, 0.0040, 0.0026), (0.1035, -0.0098, 0.0020, 0.0014), (0.1055, -0.0122, 0.0008, 0.0007)]
        for a, b in zip(line, line[1:]):
            for t in np.linspace(0, 1, 4, endpoint=False):
                y, z, h, w = (np.array(a) + (np.array(b) - a) * t)
                f.ball((0, y, z), (w, max(h * 0.75, 0.001), h), 0.004)
        f.path([(0, 0.030, 0.0165), (0, 0.044, 0.0142), (0, 0.060, 0.0118)], [0.0052, 0.0044, 0.0018], 0.005)                  # the bristles over its nostrils, half way down the bill
        for s in (-1, 1):
            f.path([(0.0088 * s, 0.036, 0.0070), (0.0082 * s, 0.050, 0.0066), (0.0062 * s, 0.063, 0.0060)], [0.0044, 0.0036, 0.0012], 0.004)
        f.ball((0, 0.072, -0.0150), (0.0070, 0.034, 0.0080), 0.002, cut=True)
        return f

    def lower(self):
        f = S.Field((-0.017, 0.012, -0.026), (0.017, 0.106, 0.002), 0.0008)
        for y, z, h, w in ((0.026, -0.0112, 0.0056, 0.0098), (0.040, -0.0112, 0.0056, 0.0086), (0.054, -0.0112, 0.0052, 0.0072), (0.068, -0.0114, 0.0046, 0.0056), (0.080, -0.0118, 0.0036, 0.0040), (0.090, -0.0124, 0.0022, 0.0024), (0.096, -0.0130, 0.0010, 0.0012)):
            f.ball((0, y, z), (w, 0.0095, h), 0.004)
        f.ball((0, 0.060, -0.0062), (0.0046, 0.026, 0.0022), 0.002, cut=True)
        return f

    # ------------------------------------------------------------ colours: (at the feather's root, at its edge)
    def _black(self, N, rng, gloss=1.0):
        v = rng.uniform(0.8, 1.25, N)[:, None]
        hue = rng.uniform(0, 1, N)[:, None]                                    # violet to blue-green, in turn
        return np.tile(BLACK, (N, 1)) * v, mix(DULL * 1.3, mix(SHEEN, SHEEN * A(1.15, 0.85, 1.05), hue), gloss) * v

    def coat(self, p, n, kind, rng, smooth_=False):
        return self._black(len(p), rng, (0.35 + 0.65 * ramp(-0.01, 0.03, p[:, 2]))[:, None])

    def wing(self, s, row, top, kind, rng):
        return self._black(len(s), rng, 1.0 if top else 0.15)

    def quill_tint(self, n, kind):
        v = 0.9 + 0.2 * ((int(n[1:]) * 7) % 5) / 5
        return lambda t, x, top: (mix(BLACK, SHEEN, 0.55 + 0.25 * x) if top else mix(DULL * 1.7, A(0.040, 0.038, 0.040), 0.5)) * v

    def tail_tint(self, i, kind):
        return lambda t, x, top: mix(BLACK, SHEEN, 0.5) if top else DULL * 1.7

    def face(self, h, n, kind):
        x, y, z = np.abs(h[:, 0]), h[:, 1], h[:, 2]
        bill = ramp(0.0335, 0.0360, y + 0.5 * np.clip(-z - 0.002, 0, 0.02) - 0.9 * np.clip(z - 0.004, 0, 0.02) * (y < 0.062))
        r, t = self._black(len(h), np.random.default_rng(4), 0.6)
        c = mix(mix(r, t, 0.4), BILL * (1.0 + 0.25 * fuzz(h, 300)[:, None]), bill[:, None])
        c = mix(c, BILL * 1.9, (0.5 * bill * ramp(0.7, 1.0, n[:, 2]))[:, None])                      # its ridge catches the light
        c = mix(c, A(0.10, 0.055, 0.05), ((n[:, 2] < -0.6) * (y > 0.040) * (x < 0.006) * (z > -0.012))[:, None] * 0.8)
        return c, bill

    def chin(self, h, n, kind):
        bill = ramp(0.030, 0.033, h[:, 1])
        c = mix(np.tile(BLACK * 1.2, (len(h), 1)), BILL, bill[:, None])
        return np.where(((n[:, 2] > 0.4) & (np.abs(h[:, 0]) < 0.006))[:, None], A(0.085, 0.045, 0.043), c), bill

    def beak(self, kind):
        return CLAWS

    def leg_mat(self, kind):
        return CLAWS

    def foot(self, kind):
        return FOOT, BILL

    def eye(self, kind):
        return EYE - (0.0030, 0, 0), EYE_R, (A(0.004, 0.004, 0.005), A(0.030, 0.016, 0.010), BLACK)

    # ------------------------------------------------------------ what's laid on the body: (points, facing, along, how long, how wide, lift, sharpness, colours)
    def feathers(self, P, F, f, kind, rng):
        gap = lambda p: np.interp(p[:, 1], (-0.14, -0.02, 0.09, 0.17), (0.0135, 0.0130, 0.0105, 0.0080))  # noqa: E731
        q = birds.scatter(P, F, gap, lambda p: (p[:, 1] < 0.196) & (p[:, 1] > -0.155), rng)
        m, g = f.slope(q).astype(float), gap(q)
        d = np.stack([0.22 * q[:, 0] / 0.05, np.full(len(q), -1.0), -0.10 * np.ones(len(q))], 1) + rng.normal(0, 0.08, (len(q), 3))
        shag = ramp(0.075, 0.115, q[:, 1]) * ramp(0.012, -0.004, q[:, 2] - 0.30 * (q[:, 1] - 0.10))               # long and pointed at the throat, and standing out
        yield q, m, d + shag[:, None] * A(0, 0, -0.35), g * mix(2.3, 3.9, shag) * rng.uniform(0.85, 1.2, len(q)), g * mix(1.5, 0.75, shag) * rng.uniform(0.9, 1.1, len(q)), 0.05, 0.6, self.coat(q, m, kind, rng)

    def leg_feathers(self, P, F, f, kind, cuff, rng):
        g = lambda p: np.interp(p[:, 2], (cuff, cuff + 0.07), (0.0062, 0.0105))  # noqa: E731
        q = birds.scatter(P, F, g, lambda p: p[:, 2] > cuff + 0.004, rng)
        d, w = A(0, -0.30, -1.0) + rng.normal(0, 0.08, (len(q), 3)), g(q)
        return q, f.slope(q).astype(float), d, np.minimum(w * 2.7, np.maximum(q[:, 2] - cuff + 0.013, 0.008)), w * 1.5, 0.03, 0.5, self._black(len(q), rng, 0.5)

    def face_feathers(self, h, F, f, kind, rng):
        def on(p):
            e = np.sqrt((p[:, 1] - EYE[1]) ** 2 + (p[:, 2] - EYE[2]) ** 2)
            return (p[:, 1] < 0.034) & ~((e < 0.0080) & (np.abs(p[:, 0]) > 0.009)) & (p[:, 1] > -0.028) & ~((np.abs(p[:, 2] + 0.0078) < 0.002) & (p[:, 1] > 0.024))
        q = birds.scatter(h, F, lambda p: np.interp(p[:, 1], (-0.02, 0.02, 0.034), (0.0066, 0.0050, 0.0036)), on, rng)
        m, g = f.slope(q).astype(float), np.interp(q[:, 1], (-0.02, 0.02, 0.034), (0.0066, 0.0050, 0.0036))
        d = np.stack([0.5 * q[:, 0] / 0.02, np.full(len(q), -1.0), 0.05 - 0.6 * ramp(0.005, -0.012, q[:, 2])], 1) + rng.normal(0, 0.09, (len(q), 3))
        yield q, m, d, g * 2.7 * rng.uniform(0.85, 1.15, len(q)), g * 1.25, 0.035, 0.4, self._black(len(q), rng, 0.6)
        n = 14                                                                      # the bristles, laid forward along the bill
        s, t = np.tile((-1, 1), n // 2), np.repeat(np.linspace(0, 1, n // 2), 2)
        q = np.stack([s * lerp(0.003, 0.0105, t), 0.031 + 0.002 * (1 - t), lerp(0.0190, 0.0050, t)], 1)
        yield q, unit(np.stack([s * lerp(0.2, 1, t), 0 * t, lerp(1, 0.2, t)], 1)), np.stack([-s * 0.10, np.ones(n), -0.16 * (1 - t)], 1), np.full(n, 0.026), np.full(n, 0.0050), 0.0, 0.9, self._black(n, rng, 0.3)

    def over(self, kind, rng):
        for row in range(3):                                                          # over the wing's root, spread or shut
            t = np.linspace(0, 1, 6 - row)
            q = np.stack([0.020 + 0.011 * row + 0.004 * t, 0.084 - 0.008 * row - 0.105 * t, 0.0565 - 0.007 * row - 0.019 * t ** 2 - 0.004 * (1 - t)], 1)
            aim = np.stack([(0.10 + 0.07 * row) * np.ones(len(t)), np.full(len(t), -1.0), -0.08 - 0.14 * t], 1) + rng.normal(0, 0.03, (len(t), 3))
            yield q, unit(np.stack([(0.35 + 0.25 * row) * np.ones(len(t)), 0.05 - 0.2 * t, np.ones(len(t))], 1)), aim, 0.042 + 0.022 * t, np.full(len(t), 0.026), self._black(len(t), rng), "trunk"
        for top in (True, False):
            for row, (y0, long) in enumerate(((-0.090, 0.075), (-0.112, 0.085))):
                t = np.linspace(0.1, 1, 4)
                q = np.stack([0.019 * t, y0 + 0.012 * t, (0.0245 if top else -0.0125) - (0.006 if top else -0.003) * t ** 2], 1)
                aim = np.stack([0.24 * t, np.full(4, -1.0), np.full(4, -0.10 if top else 0.16)], 1)
                yield q, unit(np.stack([0.5 * t, np.full(4, -0.12), np.full(4, 1.0 if top else -1.0)], 1)), aim, np.full(4, long), np.full(4, 0.022), self._black(4, rng, 0.7), "tail"


class Moves(M.Poser):
    """A raven's own: it struts, hops, croaks with its whole body, and turns on its back in the air for the fun of it."""
    own, high, tailed = 41, 56, -10
    ALOFT = ("flap", "soar", "tumble")
    SPEEDS = {"walk": 0.55, "hop": 0.84, "flap": 12.0, "soar": 11.5, "tumble": 12.0}
    GAIT = dict(v=0.55, T=0.70, down=0.62, lift=0.030, sway=0.012, nod=5)
    BEAT = dict(up=34, high=8, flex=0.55, wrist=15, fingers=34)
    GLIDE = dict(up=3, elbow=1, wrist=0, flex=0.05, fingers=22, sweep=2, tail=2.0)

    def call(self, u):
        """The croak, three to a time: leaning out, throat swollen and wings lifted, the whole bird heaving with each."""
        on = smooth(0.03, 0.12, u) * (1 - smooth(0.84, 0.97, u))
        k = sum(smooth(a, a + 0.05, u) * (1 - smooth(a + 0.13, a + 0.20, u)) for a in (0.14, 0.38, 0.62))
        out, P = self.stood(self.own - 22 * on - 7 * k, (0, 0.004 * on, -0.006 * on))
        self.shut(out, 0.06 * on + 0.09 * k)
        self.tail(out, 0.4 + 1.1 * k + 0.3 * on, pitch=-3 - 9 * k)
        self.neck(out, out["pelvis"], up=self.high - 30 * on - 8 * k, look=2 + 9 * k)
        out["jaw"] = rot(X, -20 * k)
        return out, P

    def tok(self, u):
        """The knock, like water dropping in a barrel: the head thrown up, then a bow, wings half open."""
        on = smooth(0.02, 0.14, u) * (1 - smooth(0.82, 0.96, u))
        k = sum(smooth(a, a + 0.04, u) * (1 - smooth(a + 0.10, a + 0.20, u)) for a in (0.22, 0.52))
        out, P = self.stood(self.own - 6 * on - 16 * k, (0, 0, -0.008 * k))
        self.shut(out, 0.05 * on + 0.20 * k)
        self.tail(out, 0.5 + 1.8 * k, pitch=-3 + 8 * k)
        self.neck(out, out["pelvis"], up=self.high + 6 * on - 44 * k, look=16 * on - 40 * k)
        out["jaw"] = rot(X, -12 * k)
        return out, P

    def hop(self, u):
        """Both feet together, a little sideways, wings ready."""
        sp, f = self.sp, self.foot()
        long, air = self.SPEEDS["hop"] * 0.5, smooth(0.20, 0.30, u) * (1 - smooth(0.72, 0.80, u))
        k = min(max((u - 0.24) / 0.52, 0), 1)
        up = 0.085 * math_sin(k)
        dip = math_sin(min(u / 0.24, 1)) * (u < 0.24) + 0.8 * math_sin((u - 0.76) / 0.24) * (u > 0.76)
        out = {"pelvis": rot(X, 34 + 8 * cos(u)) @ rot(Y, 4)}
        P = Vector((0, 0, sp.sole - 0.018 - 0.016 * dip + up))
        for s in (-1, 1):
            y = long * (-u if u < 0.24 else lerp(-0.24, 0.24, smooth(0, 1, k)) if u < 0.76 else 1.0 - u)
            self.leg(out, P, s, (f.x * s, f.y + y + 0.012, f.z + max(up * 1.02, 0) + 0.012 * air), lerp(0, -16, air), rot(X, -24 * air))
            self.grip(out, s, 26 * air)
        self.shut(out, 0.10 * air + 0.03)
        self.tail(out, 0.35 + 0.4 * air, pitch=-2 - 8 * sin(u))
        self.neck(out, out["pelvis"], up=self.high - 14 + 5 * cos(u), look=-3)
        return out, P

    def tumble(self, u):
        """In the air: wings half shut, over onto its back, a moment so, and round upright again."""
        go = smooth(0.10, 0.36, u) * 180 - smooth(0.58, 0.86, u) * 180
        shut = smooth(0.04, 0.16, u) * (1 - smooth(0.34, 0.44, u)) + smooth(0.52, 0.62, u) * (1 - smooth(0.84, 0.96, u))
        out, P = self.flying(4, z=0, look=-3, roll=go, tail=(1.0 + 1.2 * shut, 0, 6 * sin(u)))
        for s in (-1, 1):
            self.wing(out, s, flex=0.10 + 0.75 * shut, up=6 + 20 * shut, elbow=2, wrist=2, twist=3, sweep=3, fingers=18)
        return out, P

    def ways(self):
        return {"takeoff": (M.path_takeoff, M.TAKEOFF, self.sp.sole), "land": (M.path_land, M.LAND, self.sp.sole)}

    def clips(self):
        yield "perch", 10 * FPS, self.perch
        yield "call", 3 * FPS, self.call
        yield "tok", round(2.4 * FPS), self.tok
        yield "preen", 7 * FPS, self.preen
        yield "peck", 4 * FPS, self.peck
        yield "walk", round(self.GAIT["T"] * FPS), self.walk
        yield "hop", 15, self.hop
        yield "takeoff", round(M.TAKEOFF * FPS), self.once(self.takeoff)
        yield "flap", self.EVERY, self.flap                                         # 3¾ beats a second
        yield "soar", 6 * FPS, self.soar
        yield "tumble", round(1.8 * FPS), self.once(self.tumble)
        yield "land", round(M.LAND * FPS), self.once(self.land)


def math_sin(k):
    """Up and down again, once, for k of 0..1."""
    return max(0.0, float(np.sin(np.pi * k)))


if __name__ == "__main__":
    birds.make(RAVEN, Look(), Moves, ["adult"])
