"""Great horned owl, of the dark race that lives along this coast (Bubo virginianus saturatus). 0.56 m from bill to tail and 1.30 m across the wings.

    blender -b --factory-startup -P blender/owl.py       (birds.py says what else it takes)

Writes assets/models/owl.glb and owl.json. Unlike the other birds its head is a ball turning on its shoulders, so it can look right round behind it; its eyes look
ahead; and it has bones of its own for its ear tufts, its eyelids, and the white throat that swells when it hoots.
"""
import os
import sys

import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import birds  # noqa: E402
import birds_moves as M  # noqa: E402
import eagle as E  # noqa: E402
import sculpt as S  # noqa: E402
from bigfoot_moves import X, Y, Z, rot, sin, smooth  # noqa: E402
from birds import A, CLAWS, PLUME, facing, fuzz, mix, ramp, unit  # noqa: E402
from birds_moves import FPS, lerp  # noqa: E402

EYE, EYE_R = A(0.0275, 0.0400, 0.0090), 0.0135                         # in the head's axes: +Y out of its face
TUFT = A(0.0400, 0.0120, 0.0560)
BIB = A(0, 0.025, -0.045)                                              # what the throat swings out from, deep in the breast


class Species(M.Species):
    def skeleton(self):
        heads, tails, parents = super().skeleton()

        def bone(n, a, b, parent):
            heads[n], tails[n], parents[n] = tuple(a), tuple(b), parent
        h = self.J["head"]
        bone("bib", BIB, BIB + (0, 0.05, -0.02), "pelvis")
        for s, t in ((1, "R"), (-1, "L")):
            m = A(s, 1, 1)
            bone("ear" + t, h + TUFT * m, h + (TUFT + (0.012, -0.004, 0.05)) * m, "head")
            bone("lid" + t, h + EYE * m, h + (EYE + (0, 0.03, 0)) * m, "head")
        return heads, tails, parents


OWL = Species(
    "owl", stand=60, sole=0.178, afloat=0, face=0,
    joints={"neck1": (0, 0.072, 0.010), "neck2": (0, 0.092, 0.013), "neck3": (0, 0.112, 0.016), "head": (0, 0.134, 0.018), "tail": (0, -0.128, 0.010),
            "shoulder": (0.052, 0.078, 0.030), "elbow": (0.162, 0.018, 0.034), "wrist": (0.280, 0.086, 0.035), "tip": (0.368, 0.074, 0.034)},
    legs={"hip": (0.036, -0.030, -0.056), "knee": (0.046, 0.006, -0.096), "ankle": (0.043, -0.018, -0.140), "foot": (0.041, 0.0, -0.166)},
    toes={"in": (-16, 0.032, 0.022, 0.0100), "mid": (12, 0.036, 0.022, 0.0100), "out": (98, 0.030, 0.021, 0.0095), "back": (176, 0.022, 0.022, 0.0100)},
    p_dir=(78, 71, 63, 54, 44.5, 35, 26, 17.5, 9, 1), p_long=(0.206, 0.212, 0.224, 0.243, 0.263, 0.280, 0.288, 0.282, 0.258, 0.216),
    s_n=10, s_dir=(82, 97), s_long=(0.202, 0.196), t_long=(0.190, 0.184, 0.170), tail_n=6, tail_long=0.218, tail_open=4.8, tail_step=0.0050, fingers=range(6, 11),
    lay={"hum": ((0.200, -0.960, -0.150), (0.90, 0.20, 0.38)), "fore": ((-0.170, 0.940, -0.210), (0.93, 0.30, 0.0)), "hand": ((0.030, -0.990, 0.000), (0.96, 0.18, -0.16)),
         "P": ((0.040, 0.050), (-0.130, 0.140)), "S": ((0.060, 0.030), (-0.200, 0.070))})

DARK, BROWN, TAWNY = A(0.020, 0.0150, 0.0120), A(0.062, 0.045, 0.032), A(0.215, 0.120, 0.056)
GRAY, PALE, WHITE = A(0.165, 0.145, 0.120), A(0.385, 0.315, 0.225), A(0.60, 0.56, 0.49)
BILL, IRIS = A(0.030, 0.030, 0.034), A(0.80, 0.50, 0.025)
THIGH = A(9.0, 9.0, 9.0)                                                  # the point the leg asks its colour for
BARS = np.arange(0.30, 0.96, 0.066)                                        # where along a long feather its bars begin and end


def steps(*cols):
    """Colours at even steps along each small feather: (feathers, steps, 3)."""
    return np.stack(cols, 1)


class Look:
    LEG = (0.036, 0.029, 0.0175, 0.0140)
    CUFF, NAPE = -0.20, -0.60                              # feathered to the claws; and the head all of a piece, not drawn out into the neck
    THIGH, GAZE = tuple(THIGH), (0.20, 0.98, 0.0)
    FACES = (2600, 3600)
    COVER = (0.095, 0.055)
    CHORD = (0.10, 0.085, 0.055)
    FRONT = ((0.02, 0.07, 0.162, 0.22, 0.280, 0.330, 0.368), (0.100, 0.102, 0.090, 0.095, 0.110, 0.106, 0.088))
    THICK = (0.027, 0.021, 0.0150, 0.0050)
    WIDE, POINT, TAIL_WIDE = (0.050, 0.054, 0.036, 0.050), 0.15, 0.054
    MELT = 0
    ROUGH = (0.92, 0.36, 0.55, 0.05, 0.34)
    ALONG = np.concatenate([[0, 0.16], *[(b - 0.007, b + 0.007) for b in BARS], [0.988, 1.0]])
    ZOOM = 0.8

    # ------------------------------------------------------------ shapes
    def trunk(self):
        f = S.Field((-0.13, -0.22, -0.13), (0.13, 0.22, 0.13), 0.0022)
        f.ball((0, 0.036, -0.012), (0.090, 0.104, 0.085), 0.012, S.turn("X", 5))
        f.ball((0, -0.050, -0.004), (0.080, 0.110, 0.073), 0.05)
        f.ball((0, -0.118, 0.004), (0.044, 0.066, 0.034), 0.05)
        for s in (-1, 1):
            f.ball((0.052 * s, 0.048, 0.020), (0.032, 0.060, 0.030), 0.04)                          # where the wing's muscles are
        f.limb((0, 0.080, 0.006), (0, 0.128, 0.016), 0.072, 0.058, 0.03)
        return f

    def skull(self):
        """In the head's own axes, +Y out of the face: a ball flattened in front, dished about each eye."""
        f = S.Field((-0.084, -0.074, -0.076), (0.084, 0.092, 0.086), 0.0014)
        f.ball((0, -0.004, 0.0040), (0.0680, 0.0560, 0.0610), 0.01)
        f.ball((0, 0.018, 0.0060), (0.0650, 0.0360, 0.0520), 0.02)
        for s in (-1, 1):
            f.ball((0.032 * s, 0.028, 0.0040), (0.0370, 0.0220, 0.0440), 0.012)                       # the disc of the face, two saucers side by side
            f.ball((0.036 * s, 0.070, 0.0030), (0.0290, 0.0235, 0.0330), 0.010, cut=True)
            f.path([(0.005 * s, 0.053, 0.020), (0.020 * s, 0.052, 0.0270), (0.038 * s, 0.040, 0.0440), (0.043 * s, 0.022, 0.0560)], [0.0058, 0.0068, 0.0072, 0.0070], 0.010)   # the brow, running up to the tuft
            f.ball(EYE * (s, 1, 1) - (0, 0.0035, 0), 0.0148, 0.004)
            f.ball(EYE * (s, 1, 1) + (0, 0.0075, 0), (0.0120, 0.0090, 0.0118), 0.003, cut=True)
        f.path([(0, 0.044, 0.030), (0, 0.054, 0.012), (0, 0.054, -0.004)], [0.0100, 0.0090, 0.0085], 0.010)
        f.path([(0, 0.053, 0.0100), (0, 0.063, 0.0060), (0, 0.0690, -0.0020), (0, 0.0690, -0.0110), (0, 0.0655, -0.0185), (0, 0.0635, -0.0215)], [0.0078, 0.0072, 0.0058, 0.0040, 0.0020, 0.0008], 0.003)
        f.ball((0, 0.034, -0.0260), (0.0290, 0.0200, 0.0200), 0.02)
        return f

    def lower(self):
        f = S.Field((-0.018, 0.030, -0.034), (0.018, 0.078, 0.006), 0.0009)
        f.path([(0, 0.048, -0.0070), (0, 0.057, -0.0120), (0, 0.0615, -0.0165)], [0.0066, 0.0046, 0.0018], 0.003)
        return f

    # ------------------------------------------------------------ colours
    def _mottled(self, N, rng, light=0.0):
        """The back's: each feather blackish down the middle, freckled gray and tawny at its sides. Steps along it."""
        v, h = rng.uniform(0.75, 1.30, N)[:, None], rng.uniform(0, 1, N)[:, None]
        edge = mix(GRAY, TAWNY, 0.25 + 0.5 * h) * (0.75 + light)
        a = mix(DARK, BROWN, 0.35) * v
        return steps(a, mix(a, edge, 0.75), a, a * 0.9, mix(a, edge, 0.9 * v), mix(BROWN * v, edge, 0.45))

    def coat(self, p, n, kind, rng, smooth_=False):
        if len(p) and np.allclose(p[0], THIGH):
            return np.tile(mix(PALE, TAWNY, 0.45) * 0.72, (len(p), 1)), np.tile(mix(PALE, TAWNY, 0.30) * 0.72, (len(p), 1))
        c = mix(np.tile(mix(PALE, TAWNY, 0.4) * 0.55, (len(p), 1)), BROWN, self.above(p)[:, None])
        c = mix(c, WHITE * 0.85, (ramp(0.066, 0.074, p[:, 1] - 0.9 * np.maximum(np.abs(p[:, 0]) - 0.022, 0)) * ramp(-0.020, -0.034, p[:, 2]))[:, None])
        return c, c

    def above(self, p):
        """1 on its back and shoulders, 0 on its breast and belly."""
        return ramp(-0.016, 0.006, p[:, 2] - 0.10 * np.clip(p[:, 1] - 0.05, 0, 1))

    def wing(self, s, row, top, kind, rng):
        N = len(s)
        v, h = rng.uniform(0.75, 1.3, N)[:, None], rng.uniform(0, 1, N)[:, None]
        if top:
            return mix(DARK, BROWN, 0.8) * v, mix(mix(BROWN, GRAY, 0.45 + 0.45 * h), mix(PALE, TAWNY, 0.3), (h > 0.62) * 0.7) * v
        return mix(PALE, TAWNY, 0.35) * 0.75 * v, mix(PALE, BROWN, 0.55 * (h > 0.5)) * v

    def _barred(self, dark, light, first=0.30):
        def tint(t, x, top):
            if t in (0.45, 0.86):                                             # (the light model's own points: the two mixed)
                return mix(dark(top), light(top), 0.45)
            k = int(np.searchsorted(BARS, t))
            c = light(top) if t < first else (dark(top) if k % 2 else light(top))
            return mix(c, light(top), 0.35 * (x < -0.9)) if top else c
        return tint

    def quill_tint(self, n, kind):
        v = 0.9 + 0.2 * ((int(n[1:]) * 7) % 5) / 5
        p = n[0] == "P"
        return self._barred(lambda top: (mix(DARK, BROWN, 0.65) if top else mix(BROWN, GRAY, 0.35)) * v,
                            lambda top: (mix(mix(GRAY, TAWNY, 0.34 if p else 0.24), BROWN, 0.12) if top else mix(PALE, TAWNY, 0.18) * 0.92) * v)

    def tail_tint(self, i, kind):
        return self._barred(lambda top: mix(DARK, BROWN, 0.45) if top else mix(BROWN, GRAY, 0.35), lambda top: mix(mix(GRAY, TAWNY, 0.28), BROWN, 0.12) if top else mix(PALE, TAWNY, 0.18) * 0.9)

    def mask(self, h):
        """The face's pattern at points of the head: (colour, how much a point belongs to the disc)."""
        x, y, z = np.abs(h[:, 0]), h[:, 1], h[:, 2]
        e = np.sqrt((x - EYE[0]) ** 2 + ((z - EYE[2]) * 0.86) ** 2)
        front = ramp(0.016, 0.024, y)
        c = mix(np.tile(mix(TAWNY, GRAY, 0.35) * 1.45, (len(h), 1)), mix(TAWNY, GRAY, 0.45) * 1.05, ramp(0.022, 0.034, e)[:, None])
        c = mix(c, DARK * 1.3, (ramp(0.0165, 0.0140, e))[:, None])                                     # smoky about the eye
        rim = ramp(0.0350, 0.0385, e) * (x > 0.018) * ramp(0.046, 0.030, z)
        c = mix(c, DARK, np.clip(rim, 0, 1)[:, None])                                                   # its black border, down the sides
        brow = ramp(0.0060, 0.0030, np.abs(z - np.interp(x, (0.004, 0.020, 0.040), (0.020, 0.0310, 0.0500)))) * (x < 0.041)
        lores = ramp(0.0150, 0.0100, x) * ramp(0.026, 0.018, z) * ramp(-0.036, -0.028, z)
        c = mix(c, WHITE * 0.86, np.clip(brow * 0.85 + lores * 0.9, 0, 1)[:, None])                     # white between the eyes and up over them
        chin = ramp(-0.030, -0.038, z) * ramp(0.034, 0.024, x)
        c = mix(c, WHITE, chin[:, None])
        top = ramp(0.030, 0.042, z - np.interp(x, (0.0, 0.020, 0.040), (0.0, 0.004, 0.016)))
        return c, front * (1 - top) * np.where(x > 0.030, ramp(0.0475, 0.0445, e), 1)

    def face(self, h, n, kind):
        x, y, z = np.abs(h[:, 0]), h[:, 1], h[:, 2]
        bill = ramp(0.0560, 0.0590, y) * (x < 0.0095) * (z < 0.013) * (z > -0.026)
        c, on = self.mask(h)
        c = mix(np.tile(BROWN, (len(h), 1)), c, on[:, None])
        c = mix(c, BILL * (1 + 0.3 * fuzz(h, 300)[:, None]), bill[:, None])
        return mix(c, BILL * 2.2, (0.4 * bill * ramp(0.6, 1.0, n[:, 1]))[:, None]), bill

    def chin(self, h, n, kind):
        bill = ramp(0.050, 0.053, h[:, 1])
        return mix(np.tile(WHITE * 0.7, (len(h), 1)), BILL, bill[:, None]), bill

    def beak(self, kind):
        return CLAWS

    def leg_mat(self, kind):
        return PLUME

    def foot(self, kind):
        return mix(PALE, TAWNY, 0.4) * 0.6, BILL * 0.8

    def eye(self, kind):
        return EYE, EYE_R, (A(0.003, 0.003, 0.004), IRIS, DARK * 0.6)

    # ------------------------------------------------------------ what's laid on the body
    def lay(self, p, n, d, L, w, root, tip, rng, lift=0.055, f=None, sharp=0.0):
        """eagle.small, for feathers with a pattern along them: `root` then has the colours at even steps, and `tip` is None."""
        if tip is not None:
            return E.small(p, n, d, L, w, root, tip, rng, lift=lift, f=f, sharp=sharp)
        N, rows = len(p), root.shape[1]
        d = unit(d - n * (d * n).sum(1, keepdims=True))
        across = np.cross(d, n)
        Ps, Ns, Cs = [], [], []
        for i, u in enumerate(np.linspace(0, 1, rows)):
            q = p + d * (L * u)[:, None] + n * (-0.0016 + L * lift * u ** 0.8 + 0.0022 * min(u * 4, 1))[:, None]
            if f is not None and u:
                for _ in range(2):
                    off = 0.0012 + (0.0012 + L * lift * 0.5) * u - f.at(q)
                    q = q + f.slope(q) * (off * np.where(off > 0, 1, 1 - 0.35 * u))[:, None]
            wide = np.interp(u, (0, 0.5, 0.84, 1.0), (0.62, 1.0, 0.72 - 0.35 * sharp, 0))
            for s in (-1, 1) if i < rows - 1 else (0,):
                Ps.append(q + across * (w * wide * s * 0.5)[:, None] - n * (abs(s) * w * 0.05 * (u > 0))[:, None])
                Ns.append(unit(n + d * 0.16 * u + across * 0.22 * s))
                Cs.append(root[:, i])
        K = len(Ps)
        P, Nn, Cc = (np.stack(a, axis=1).reshape(-1, 3) for a in (Ps, Ns, Cs))
        one = [t for i in range(rows - 2) for t in ((2 * i, 2 * i + 1, 2 * i + 3), (2 * i, 2 * i + 3, 2 * i + 2))] + [(K - 3, K - 2, K - 1)]
        F = (np.arange(N)[:, None, None] * K + np.array(one)[None]).reshape(-1, 3)
        a, b, c = P[F[0]]
        if np.dot(np.cross(b - a, c - a), Nn[F[0]].mean(0)) < 0:
            F = F[:, ::-1]
        return P, F, Nn, np.clip(Cc, 0, 1), np.repeat(np.arange(N), K)

    def also(self, mk, P, W):
        """The throat hangs on a bone of its own, most of all in its middle."""
        k = 0.95 * ramp(0.052, 0.098, P[:, 1]) * ramp(0.150, 0.110, P[:, 1]) * ramp(-0.012, -0.050, P[:, 2]) * ramp(0.070, 0.022, np.abs(P[:, 0]))
        W = W * (1 - k)[:, None]
        W[:, mk.ix["bib"]] += k
        return W

    def feathers(self, P, F, f, kind, rng):
        gap = lambda p: np.interp(p[:, 1], (-0.14, -0.02, 0.05, 0.10), (0.0165, 0.0155, 0.0130, 0.0095))  # noqa: E731
        q = birds.scatter(P, F, gap, lambda p: (p[:, 1] > -0.165) & (p[:, 1] < 0.158), rng)
        m, g, N = f.slope(q).astype(float), gap(q), len(q)
        d = np.stack([0.20 * q[:, 0] / 0.07, np.full(N, -1.0), np.full(N, -0.06)], 1) + rng.normal(0, 0.06, (N, 3))
        x, y, up = np.abs(q[:, 0]), q[:, 1], self.above(q) > 0.5
        v = rng.uniform(0.82, 1.18, N)[:, None]
        # below: buff, with narrow dark bars right across it
        base, bar = mix(mix(PALE, TAWNY, 0.42 * ramp(-0.02, 0.05, y)[:, None]), TAWNY, (0.35 * rng.random(N))[:, None]) * v, mix(DARK, BROWN, 0.6) * v
        under = steps(mix(base, TAWNY, 0.6), base, bar, base, mix(base, WHITE, 0.25), bar, base * 0.95)
        # the breast under the bib: heavy dark blotches
        blot = ((rng.random(N) < 0.62 * ramp(0.028, 0.052, y)) & (q[:, 2] < 0))[:, None, None]
        dark = steps(base, base * 0.8, bar, bar * 0.8, bar * 0.8, bar, mix(base, bar, 0.4))
        # the throat: white, swelling out under the chin
        bib = (y - 0.9 * np.maximum(x - 0.022, 0) + rng.normal(0, 0.003, N) > 0.100) & (q[:, 2] < -0.026)
        bib = bib[:, None, None]
        white = np.repeat((WHITE * rng.uniform(0.9, 1.05, N)[:, None])[:, None], 7, 1)
        c = np.where(bib, white, np.where(blot, dark, under))
        yield q[~up], m[~up], d[~up], (g * 2.5)[~up] * rng.uniform(0.9, 1.15, (~up).sum()), (g * 1.75)[~up], 0.045, 0.2, (c[~up], None)
        yield q[up], m[up], d[up], (g * 2.6)[up] * rng.uniform(0.9, 1.15, up.sum()), (g * 1.7)[up], 0.045, 0.25, (self._mottled(up.sum(), rng), None)

    def leg_feathers(self, P, F, f, kind, cuff, rng):
        low = -OWL.sole
        gap = lambda p: np.interp(p[:, 2], (low + 0.02, low + 0.10), (0.0062, 0.0130))  # noqa: E731
        ends = max(0.004 + t[1] for t in OWL.toes.values())
        q = birds.scatter(P, F, gap, lambda p: (p[:, 2] > low + 0.006) & ((np.hypot(p[:, 0] - OWL.J_foot()[0], p[:, 1]) < ends - 0.006) | (p[:, 2] > low + 0.03)), rng)
        g, N = gap(q), len(q)
        toe = ramp(low + 0.030, low + 0.018, q[:, 2])[:, None]
        away = unit((q - OWL.J_foot()) * (1, 1, 0))
        d = mix(np.tile(A(0, -0.12, -1.0), (N, 1)), away + (0, 0, -0.5), toe) + rng.normal(0, 0.08, (N, 3))
        base = mix(PALE, TAWNY, rng.uniform(0.15, 0.55, N)[:, None]) * 0.85
        bar = mix(base, BROWN, (0.75 * (rng.random(N) < 0.55))[:, None])
        return q, f.slope(q).astype(float), d, g * mix(2.6, 1.7, toe[:, 0]), g * 1.7, 0.04, 0.3, (steps(base * 0.8, base, bar, base, base), None)

    def face_feathers(self, h, F, f, kind, rng):
        def off_eye(p):
            e = np.sqrt((np.abs(p[:, 0]) - EYE[0]) ** 2 + (p[:, 2] - EYE[2]) ** 2)
            return ~((e < 0.0135) & (p[:, 1] > 0)) & ~((np.abs(p[:, 0]) < 0.0085) & (p[:, 1] > 0.052) & (p[:, 2] < 0.014))
        # the disc: fine and hairy, laid outward from each eye
        q = birds.scatter(h, F, lambda p: np.full(len(p), 0.0043), lambda p: off_eye(p) & (self.mask(p)[1] > 0.5) & (p[:, 2] > -0.046), rng)
        m, N, s = f.slope(q).astype(float), len(q), np.where(q[:, 0] < 0, -1.0, 1.0)
        d = unit((q - EYE * np.stack([s, np.ones(N), np.ones(N)], 1)) * (1, 0, 1))
        near = ramp(0.018, 0.010, np.abs(q[:, 0]))[:, None]                                       # by the bill they stand forward and down, like whiskers
        d = mix(d, np.stack([s * 0.35, np.full(N, 0.5), np.where(q[:, 2] > 0.022, 1.0, -0.7)], 1), near) + (0, -0.10, 0) + rng.normal(0, 0.06, (N, 3))
        c = self.mask(q + d * 0.007)[0] * rng.uniform(0.85, 1.15, N)[:, None]
        yield q, m, d, np.full(N, 0.0125) * rng.uniform(0.85, 1.2, N), np.full(N, 0.0056), 0.02, 0.5, (c * 0.92, c)
        # the rest: over the crown and down the back of the head
        q = birds.scatter(h, F, lambda p: np.full(len(p), 0.0088), lambda p: off_eye(p) & (self.mask(p)[1] < 0.5), rng)
        m, N = f.slope(q).astype(float), len(q)
        d = np.stack([0.35 * q[:, 0] / 0.05, np.full(N, -1.0), 0.10 - 1.0 * ramp(0.035, -0.02, q[:, 2])], 1) + rng.normal(0, 0.08, (N, 3))
        yield q, m, d, np.full(N, 0.0088 * 2.6) * rng.uniform(0.85, 1.15, N), np.full(N, 0.0088 * 1.5), 0.045, 0.3, (self._mottled(N, rng, 0.05), None)

    def over(self, kind, rng):
        for row in range(3):                                                          # over the wing's root, spread or shut: some with a broad pale edge
            t = np.linspace(0, 1, 6 - row)
            N = len(t)
            q = np.stack([0.030 + 0.016 * row + 0.004 * t, 0.092 - 0.008 * row - 0.120 * t, 0.0640 - 0.009 * row - 0.020 * t ** 2 - 0.004 * (1 - t)], 1)
            aim = np.stack([(0.10 + 0.07 * row) * np.ones(N), np.full(N, -1.0), -0.08 - 0.14 * t], 1) + rng.normal(0, 0.03, (N, 3))
            c = self._mottled(N, rng)
            if row == 2:
                c[:, 3:5] = mix(c[:, 3:5], PALE, 0.55)
            yield q, unit(np.stack([(0.35 + 0.25 * row) * np.ones(N), 0.05 - 0.2 * t, np.ones(N)], 1)), aim, 0.050 + 0.024 * t, np.full(N, 0.034), (c, None), "trunk"
        for top in (True, False):
            for row, (y0, long) in enumerate(((-0.100, 0.078), (-0.124, 0.088))):
                t = np.linspace(0.1, 1, 5)
                q = np.stack([0.030 * t, y0 + 0.014 * t, (0.0310 if top else -0.0230) - (0.010 if top else -0.006) * t ** 2 - (0.004 * row if top else -0.006 * row)], 1)
                aim = np.stack([0.24 * t, np.full(5, -1.0), np.full(5, -0.12 if top else 0.18)], 1)
                base = np.tile(mix(PALE, TAWNY, 0.25) * 0.9, (5, 1))
                c = self._mottled(5, rng) if top else steps(base, base, mix(base, BROWN, 0.7), base, mix(base, BROWN, 0.7), base)
                yield q, unit(np.stack([0.5 * t, np.full(5, -0.12), np.full(5, 1.0 if top else -1.0)], 1)), aim, np.full(5, long), np.full(5, 0.030), (c, None), "tail"

    def extra(self, mk, kind, far, rng):
        """The right ear tuft, and the right eyelid."""
        out = []
        N = 3 if far else 8
        t = np.linspace(0, 1, N)
        mid = 1 - np.abs(2 * t - 1) ** 1.5                                          # longest in the middle, and all drawn in to one point
        q = TUFT + np.stack([lerp(-0.0085, 0.0085, t), rng.uniform(-0.003, 0.003, N), -0.010 - 0.004 * t], 1)
        long = lerp(0.054, 0.072, mid) * rng.uniform(0.95, 1.05, N)
        aim = np.stack([0.34 - lerp(-0.0085, 0.0085, t) * 0.95 / long, np.full(N, -0.22), np.ones(N)], 1) + rng.normal(0, 0.02, (N, 3))
        edge = mix(TAWNY, GRAY, 0.3) * 0.8
        for side in (1, -1):
            c = steps(*[np.tile(k, (N, 1)) for k in (BROWN, DARK, DARK, DARK * 0.8, DARK * 0.8)])
            if not far:
                c[[0, 1, -1], 1:4] = edge                                              # tawny at the tuft's two sides
            n = unit(np.stack([np.full(N, 0.15), np.full(N, 1.0 * side), np.full(N, 0.2)], 1))
            P, F, m, col, _ = self.lay(q - n * 0.0010 * side, n, aim, long, np.full(N, 0.030 if far else 0.0215), c, None, rng, lift=0.0, sharp=0.5)
            out.append((mk.H(P), F, m @ mk.HR.T, col, mk.all(len(P), "earR"), PLUME))
        # the lid: part of a shell about the eye, kept up inside the brow till it shuts
        (rows, cols), P = (3, 5) if far else (6, 11), []
        for i in range(rows):
            for j in range(cols):
                up, side = np.radians(lerp(58, 176, i / (rows - 1))), np.radians(lerp(-72, 72, j / (cols - 1)))
                P.append(A(np.sin(side), np.cos(side) * np.cos(up), np.cos(side) * np.sin(up)))
        P = np.array(P)
        i, j = (a.ravel() for a in np.meshgrid(np.arange(rows - 1), np.arange(cols - 1), indexing="ij"))
        k = i * cols + j
        F = facing(P, np.concatenate([np.stack([k, k + 1, k + cols], 1), np.stack([k + 1, k + cols + 1, k + cols], 1)]), P)
        col = np.tile(mix(TAWNY, GRAY, 0.5) * 0.8, (len(P), 1))
        col[:cols] = DARK
        out.append((mk.H(EYE + P * EYE_R * 1.045), F, P @ mk.HR.T, col, mk.all(len(P), "lidR"), PLUME))
        return out


class Moves(M.Poser):
    """An owl's own: it sits bolt upright and does everything slowly but turn its head."""
    own, high, tailed = 62, 78, 2
    ALOFT = ("flap", "soar")
    SPEEDS = {"flap": 9.5, "soar": 9.0}
    BEAT = dict(up=36, high=6, flex=0.55, wrist=14, fingers=20)
    GLIDE = dict(up=2, elbow=1, wrist=-3, flex=0.05, fingers=12, sweep=1, tail=2.0)
    EVERY = 10                                                                         # three beats a second, deep and soft

    def held(self, out, ears=0.0, lids=0.22, bib=0.0, spread=0.0):
        """ears: degrees laid back. lids: 0 open, 1 shut. bib: how far the throat's swollen."""
        for s, t in ((1, "R"), (-1, "L")):
            out["ear" + t] = rot(X, ears) @ rot(Y, spread * s)
            out["lid" + t] = rot(X, -lerp(0, 100, lids))
        out["bib"] = rot(X, -26 * bib)
        return out

    def blinks(self, u, at, long=0.018):
        return max(smooth(a - long, a - long * 0.3, u) * (1 - smooth(a + long * 0.4, a + long * 1.6, u)) for a in at)

    def neck(self, out, body, yaw=0.0, **k):
        """The head turns by itself, a ball on the shoulders: neither neck nor breast is wrung round with it."""
        super().neck(out, body, **k)
        on = body @ out["neck1"] @ out["neck2"] @ out["neck3"]
        out["head"] = on.inverted() @ rot(Z, yaw) @ on @ out["head"]

    LOOKS = ((0.07, 52, -4, 0), (0.22, 20, -20, 0), (0.36, -68, 0, 0), (0.50, -150, -2, 0), (0.66, -30, -26, -10), (0.80, 34, 2, 0), (0.93, 0, 0, 0))

    def sits(self, u, pitch=0.0, at=(0, 0, 0), ease=0.0):
        br = sin(u)
        out, P = self.stood(self.own + pitch + 0.5 * br, at, grip=24)
        self.shut(out, 0.004 + 0.003 * br + ease)
        self.tail(out, 0.3, pitch=self.tailed + 0.6 * br)
        return out, P

    def perch(self, u):
        """Looking about: a quick smooth swing of the head, then a long stare; once right round behind it."""
        yaw, look, tip = self.glances(u, self.LOOKS, 0.035)
        settle = float(np.exp(-(((u - 0.72) / 0.018) ** 2)))
        out, P = self.sits(u * 4, 3 * settle, (0, 0, 0.002 * settle), 0.08 * settle)
        self.neck(out, out["pelvis"], up=self.high, look=look, yaw=yaw, tip=tip)
        return self.held(out, 6 * settle, 0.22 + 0.78 * self.blinks(u, (0.09, 0.38, 0.505, 0.67, 0.94)), 0), P

    def hoot(self, u):
        """Five hoots, "hoo, hoo-hoo, hoo, hoo": it leans right out, tail cocked, throat white and round, bill all but shut."""
        on = smooth(0.02, 0.13, u) * (1 - smooth(0.80, 0.95, u))
        k = sum(smooth(a, a + 0.025, u) * (1 - smooth(a + b, a + b + 0.045, u)) for a, b in ((0.17, 0.055), (0.315, 0.02), (0.395, 0.055), (0.53, 0.06), (0.67, 0.06)))
        out, P = self.stood(self.own - 35 * on - 3 * k, (0, -0.030 * on, -0.032 * on), grip=24)
        self.shut(out, 0.03 * on + 0.025 * k)
        self.tail(out, 0.3 + 0.5 * on + 0.2 * k, pitch=self.tailed - 22 * on - 7 * k)
        self.neck(out, out["pelvis"], up=self.high - 42 * on - 3 * k, look=-6 * on - 4 * k)
        out["jaw"] = rot(X, -3 * k)
        return self.held(out, 24 * on, 0.22 + 0.24 * k, 0.55 * on + 0.45 * k), P

    def stare(self, u):
        """At something it can't make out: body still, the head slid from side to side, bobbed and tipped, never looking away."""
        side = 34 * (smooth(0.10, 0.18, u) - 2 * smooth(0.28, 0.40, u) + smooth(0.52, 0.60, u))
        bob, tip = smooth(0.60, 0.66, u) * (1 - smooth(0.70, 0.78, u)), 38 * smooth(0.80, 0.85, u) * (1 - smooth(0.93, 0.99, u))
        out, P = self.stood(self.own + 3 - 10 * bob, (0, 0, -0.006 * bob), grip=24, roll=0.25 * side)
        self.shut(out, 0.004)
        self.tail(out, 0.3, pitch=self.tailed)
        self.neck(out, out["pelvis"], up=self.high - 8 * bob, look=-14, tip=tip)
        was = out["neck1"] @ out["neck2"] @ out["neck3"] @ out["head"]
        out["neck1"] = rot(Y, side) @ out["neck1"]                                      # the neck leans over, and the head's kept level
        out["head"] = (out["neck1"] @ out["neck2"] @ out["neck3"]).inverted() @ was
        return self.held(out, -6, 0.06 + 0.94 * self.blinks(u, (0.45, 0.88))), P

    def roost(self, u):
        """By day: drawn up thin against the trunk, tufts high, eyes shut to slits, and opened now and then."""
        yaw, look, tip = self.glances(u, ((0.30, -24, -3, 0), (0.72, 0, 0, 0)), 0.08)
        peep = smooth(0.30, 0.34, u) * (1 - smooth(0.46, 0.56, u))
        out, P = self.sits(u * 3, 9)
        self.neck(out, out["pelvis"], up=self.high + 7, look=look - 2, yaw=yaw)
        return self.held(out, -8, 0.84 - 0.44 * peep, 0, -7), P

    def preen(self, u):
        out, P = super().preen(u)
        return self.held(out, 70, 0.55), P

    def flying(self, *a, **k):
        out, P = super().flying(*a, **{**k, "up": 2})
        return self.held(out, 84, 0.08), P

    def going(self, fn, ear):
        def at(u):
            out, P = fn(u)
            return self.held(out, ear(u), 0.08), P
        return at

    def ways(self):
        return {"takeoff": (M.path_takeoff, M.TAKEOFF, self.sp.sole), "land": (M.path_land, M.LAND, self.sp.sole)}

    def clips(self):
        yield "perch", 14 * FPS, self.perch
        yield "hoot", 5 * FPS, self.hoot
        yield "stare", 7 * FPS, self.stare
        yield "roost", 12 * FPS, self.roost
        yield "preen", 8 * FPS, self.preen
        yield "takeoff", round(M.TAKEOFF * FPS), self.once(self.going(self.takeoff, lambda u: 84 * smooth(0.05, 0.4, u)))
        yield "flap", self.EVERY, self.flap
        yield "soar", 7 * FPS, self.soar
        yield "land", round(M.LAND * FPS), self.once(self.going(self.land, lambda u: 84 * (1 - smooth(0.6, 0.95, u))))


if __name__ == "__main__":
    birds.make(OWL, Look(), Moves, ["adult"])
