"""Sooty grouse, of the race that lives in these woods (Dendragapus fuliginosus sitkensis). The male 0.50 m from bill to tail and 0.70 m across the wings, the hen
an eighth smaller (the game and design/grouse.html draw her so; here both are as large).

    blender -b --factory-startup -P blender/grouse.py       (birds.py says what else it takes)

Writes assets/models/grouse.glb and grouse.json. "male": slate, with a yellow comb over the eye, and on each side of his neck a yellow sac in a ring of white
feathers, which only shows when he hoots: the rest of the time it's inside his neck, on a bone of its own (sacR, sacL) that swings it out. "hen": barred brown.
"""
import math
import os
import sys

import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import birds  # noqa: E402
import birds_moves as M  # noqa: E402
import owl  # noqa: E402
import sculpt as S  # noqa: E402
from bigfoot_moves import X, Y, Z, cos, rot, sin, smooth  # noqa: E402
from birds import A, CLAWS, PLUME, SKIN, facing, fuzz, mix, ramp, unit  # noqa: E402
from birds_moves import FPS, lerp  # noqa: E402



def steps(*cols):
    """Colours at even steps along each small feather: (feathers, steps, 3)."""
    return np.stack(np.broadcast_arrays(*cols), 1)


EYE, EYE_R = A(0.0182, 0.0160, 0.0050), 0.0052                         # in the head's axes: +Y out of its face
# the neck's sacs: what they swing about, a point high over its back; where each is when it's out, and which way it then faces (the right one)
PIVOT, OUT, FACES = A(0, 0.0, 0.1642), A(0.060, 0.120, 0.056), unit(A(0.93, 0.36, 0.02))
IN = A(0.0, 0.088, 0.016)                                               # at the root of its neck, where that hardly bends
SWING = unit(np.cross(IN - PIVOT, OUT - PIVOT))
ANGLE = math.degrees(math.acos(np.dot(unit(IN - PIVOT), unit(OUT - PIVOT))))
BIB = A(0, 0.050, -0.020)                                               # and what the front of the neck swells from


class Species(M.Species):
    def skeleton(self):
        heads, tails, parents = super().skeleton()
        for n, at, parent in (("bib", BIB, "pelvis"), ("sacR", PIVOT + (0.002, 0, 0), "neck1"), ("sacL", PIVOT - (0.002, 0, 0), "neck1")):
            heads[n], tails[n], parents[n] = tuple(at), tuple(at + (0, 0.05, 0.02)), parent
        return heads, tails, parents


GROUSE = Species(
    "grouse", stand=24, sole=0.143, afloat=0, face=10, neck_rest=34,
    joints={"neck1": (0, 0.080, 0.020), "neck2": (0, 0.110, 0.038), "neck3": (0, 0.136, 0.056), "head": (0, 0.162, 0.075), "tail": (0, -0.122, 0.016),
            "shoulder": (0.050, 0.074, 0.028), "elbow": (0.118, 0.024, 0.032), "wrist": (0.188, 0.084, 0.034), "tip": (0.238, 0.072, 0.033)},
    legs={"hip": (0.034, -0.014, -0.036), "knee": (0.044, 0.018, -0.072), "ankle": (0.040, -0.022, -0.098), "foot": (0.038, 0.0, -0.137)},
    toes={"in": (-28, 0.034, 0.009, 0.0048), "mid": (2, 0.044, 0.010, 0.0050), "out": (33, 0.035, 0.009, 0.0046), "back": (178, 0.012, 0.007, 0.0038)},
    p_dir=(80, 73, 65, 56, 47, 38, 29, 20, 11, 3), p_long=(0.122, 0.126, 0.134, 0.143, 0.151, 0.155, 0.152, 0.143, 0.127, 0.106),
    s_n=9, s_dir=(82, 97), s_long=(0.122, 0.126), t_long=(0.132, 0.126, 0.114), tail_n=9, tail_long=0.168, tail_open=2.6, tail_step=0.0012, fingers=range(6, 10),
    lay={"hum": ((0.250, -0.940, -0.220), (0.92, 0.22, 0.34)), "fore": ((-0.230, 0.930, -0.250), (0.96, 0.16, 0.0)), "hand": ((0.090, -0.985, 0.040), (0.97, 0.05, -0.14)),
         "P": ((-0.020, 0.060), (-0.150, 0.150)), "S": ((0.020, 0.030), (-0.180, 0.080)), "T": ((-0.150, 0.065), (-0.140, 0.040))})

# the male's
SLATE, DUSK, ASH, UMBER = A(0.112, 0.119, 0.130), A(0.034, 0.034, 0.037), A(0.215, 0.222, 0.232), A(0.078, 0.060, 0.046)
BAND, WHITE = A(0.25, 0.255, 0.26), A(0.66, 0.65, 0.62)
COMB, SAC = A(0.84, 0.47, 0.030), A(0.78, 0.47, 0.055)
# the hen's
DARK, BROWN, RUST, BUFF, BELLY = A(0.022, 0.0180, 0.0150), A(0.084, 0.060, 0.043), A(0.180, 0.110, 0.066), A(0.345, 0.268, 0.182), A(0.150, 0.150, 0.150)
BILL, FOOT, NAIL = A(0.026, 0.026, 0.028), A(0.170, 0.145, 0.105), A(0.045, 0.038, 0.034)


class Look:
    ONE_NECK = True
    LEG = (0.029, 0.018, 0.0118, 0.0090)
    CUFF, NAPE = -0.030, -0.024                            # feathered down to its toes
    FACES = (4200, 3800)
    COVER = (0.070, 0.040)
    CHORD = (0.085, 0.070, 0.045)
    FRONT = ((0.02, 0.06, 0.118, 0.155, 0.188, 0.215, 0.238), (0.090, 0.092, 0.078, 0.084, 0.095, 0.090, 0.076))
    THICK = (0.022, 0.017, 0.0120, 0.0045)
    WIDE, POINT, TAIL_WIDE = (0.036, 0.034, 0.024, 0.040), 0.30, 0.037
    MELT = 0.009
    ROUGH = (0.86, 0.40, 0.55, 0.05, 0.38)
    ZOOM = 0.82

    lay = owl.Look.lay

    # ------------------------------------------------------------ shapes
    def trunk(self):
        f = S.Field((-0.11, -0.20, -0.115), (0.11, 0.22, 0.13), 0.0019)
        f.ball((0, 0.028, -0.014), (0.068, 0.098, 0.068), 0.012, S.turn("X", 8))
        f.ball((0, -0.050, -0.008), (0.062, 0.096, 0.063), 0.045)
        f.ball((0, -0.112, 0.006), (0.034, 0.058, 0.028), 0.045)
        f.limb((0, 0.050, 0.032), (0, -0.090, 0.018), 0.032, 0.022, 0.03)
        for s in (-1, 1):
            f.ball((0.040 * s, 0.044, 0.014), (0.024, 0.054, 0.026), 0.03)
        f.limb((0, 0.066, 0.004), (0, 0.108, 0.034), 0.050, 0.0335, 0.03)
        f.limb((0, 0.108, 0.034), (0, 0.138, 0.056), 0.0335, 0.0265, 0.025)
        f.limb((0, 0.138, 0.056), (0, 0.166, 0.075), 0.0265, 0.0225, 0.02)
        return f

    def skull(self):
        """Small and round for its body, the bill short, stout and hooked over."""
        f = S.Field((-0.042, -0.034, -0.062), (0.042, 0.068, 0.042), 0.00080)
        f.ball((0, 0.004, 0.0035), (0.0208, 0.0275, 0.0232), 0.01)
        f.ball((0, 0.019, 0.0015), (0.0160, 0.0200, 0.0160), 0.012)
        f.ball((0, 0.006, 0.0170), (0.0120, 0.0210, 0.0110), 0.014)                                  # the crown, a little peaked
        f.ball((0, 0.018, -0.0070), (0.0135, 0.0185, 0.0110), 0.012)
        f.limb((0, -0.002, -0.004), (0, -0.024, -0.009), 0.0205, 0.0235, 0.02)
        for s in (-1, 1):
            e = EYE * (s, 1, 1)
            f.ball(e + (0.0025 * s, 0.001, 0), (0.0045, 0.0066, 0.0052), 0.004, cut=True)
            f.ball(e - (0.0046 * s, 0, 0), 0.0054, 0.003)
        line = [(0.029, 0.0010, 0.0076, 0.0070), (0.0355, 0.0010, 0.0070, 0.0058), (0.0415, 0.0000, 0.0057, 0.0045), (0.0460, -0.0022, 0.0040, 0.0030), (0.0492, -0.0050, 0.0021, 0.0017), (0.0504, -0.0074, 0.0008, 0.0007)]
        for a, b in zip(line, line[1:]):
            for t in np.linspace(0, 1, 4, endpoint=False):
                y, z, h, w = np.array(a) + (np.array(b) - a) * t
                f.ball((0, y, z), (w, max(h * 0.75, 0.001), h), 0.004)
        f.ball((0, 0.0400, -0.0104), (0.0048, 0.015, 0.0054), 0.002, cut=True)
        return f

    def lower(self):
        f = S.Field((-0.014, 0.008, -0.020), (0.014, 0.060, 0.002), 0.0007)
        for y, z, h, w in ((0.021, -0.0096, 0.0048, 0.0084), (0.030, -0.0094, 0.0043, 0.0068), (0.036, -0.0092, 0.0034, 0.0046), (0.0415, -0.0088, 0.0025, 0.0030), (0.0452, -0.0082, 0.0012, 0.0015)):
            f.ball((0, y, z), (w, 0.0070, h), 0.003)
        return f

    # ------------------------------------------------------------ colours
    def above(self, p):
        """1 on its back and shoulders, 0 on breast, sides and belly."""
        return ramp(0.012, 0.026, p[:, 2] - 0.75 * np.clip(p[:, 1] - 0.075, 0, 1))

    def _back(self, N, kind, rng):
        """Steps along each feather of its back: dusky, waved across with gray and brown."""
        v, h = rng.uniform(0.82, 1.2, N)[:, None], rng.uniform(0, 1, N)[:, None]
        if kind == "male":
            a, b = mix(DUSK, SLATE, 0.30 + 0.35 * h) * v, mix(ASH, UMBER, 0.55 * h) * v * 0.85
            return steps(a, a, mix(a, b, 0.75), a * 0.9, mix(a, b, 0.55), mix(a, b, 0.25))
        a, b = mix(DARK, BROWN, 0.35 * h) * v, mix(RUST, BUFF, 0.35 * h) * v
        return steps(mix(BROWN, RUST, 0.4), b, a, a, b, mix(b, BUFF, 0.5))

    def _below(self, q, kind, rng):
        """And of its breast, sides and belly."""
        N, x, y, z = len(q), np.abs(q[:, 0]), q[:, 1], q[:, 2]
        v, belly = rng.uniform(0.88, 1.12, N)[:, None], (ramp(0.045, 0.0, y) * ramp(-0.028, -0.052, z))[:, None]
        if kind == "male":
            side = (ramp(0.02, -0.03, y) * ramp(0.030, 0.046, x) * (rng.random(N) < 0.75))[:, None]                # white at the ends, along its sides
            a = mix(mix(SLATE, DUSK, 0.16), ASH, 0.18 + 0.18 * belly) * v
            return steps(a * 0.85, a, a, mix(a, DUSK, 0.30 * side), mix(a, WHITE, 0.70 * side), mix(a, WHITE, 0.80 * side))
        warm = ramp(0.02, 0.10, y)[:, None]
        light, bar = mix(BUFF, RUST, 0.35 + 0.35 * warm) * v, mix(DARK, BROWN, 0.45) * v
        c = steps(light, bar, light, bar, light, mix(light, WHITE, 0.45))
        return mix(c, np.repeat((mix(BELLY, BUFF, 0.12) * v)[:, None], 6, 1), 0.85 * belly[:, None])

    def coat(self, p, n, kind, rng, smooth_=False):
        up, belly = self.above(p)[:, None], (ramp(0.045, 0.0, p[:, 1]) * ramp(-0.028, -0.052, p[:, 2]))[:, None]
        if kind == "male":
            c = mix(mix(SLATE, ASH, 0.15), mix(DUSK, UMBER, 0.45), 0.7 * up) * 0.85
        else:
            c = mix(mix(mix(BUFF, RUST, 0.5) * 0.55, BELLY * 0.85, belly), mix(BROWN, RUST, 0.3), up)
        return c, c

    def wing(self, s, row, top, kind, rng):
        N = len(s)
        v, h = rng.uniform(0.85, 1.18, N)[:, None], rng.uniform(0, 1, N)[:, None]
        if kind == "male":
            return (mix(DUSK, UMBER, 0.35 + 0.4 * h) * v, mix(mix(UMBER, ASH, 0.55), ASH, 0.6 * (h > 0.6)) * v) if top else (mix(SLATE, ASH, 0.5) * v, mix(ASH, WHITE, 0.2) * v)
        return (mix(DARK, BROWN, 0.55) * v, mix(RUST, BUFF, 0.25 + 0.6 * (h > 0.55)) * v) if top else (mix(BELLY, BROWN, 0.3) * v, mix(BELLY, BUFF, 0.4) * v)

    def quill_tint(self, n, kind):
        p, v = n[0] == "P", 0.92 + 0.16 * ((int(n[1:]) * 7) % 5) / 5
        dark, light = (mix(DUSK, UMBER, 0.65), mix(UMBER, ASH, 0.60)) if kind == "male" else (mix(DARK, BROWN, 0.6), mix(RUST, BUFF, 0.4))

        def tint(t, x, top):
            c = dark if top else mix(dark, BELLY, 0.65)
            if p:
                return mix(c, light, 0.55 * (x > 0.9) * (0.3 < t < 0.9)) * v                              # their outer edges pale
            return mix(c, light, 0.55 * (abs(t - 0.50) < 0.03 or abs(t - 0.76) < 0.03) + 0.75 * (t > 0.95)) * v
        return tint

    def tail_tint(self, i, kind):
        def tint(t, x, top):
            band = float(ramp(0.83, 0.875, np.array(t)))                                                   # sooty black, and a broad pale band across its end
            if kind == "male":
                return mix(DUSK * (0.85 if top else 1.1), BAND * (1 if top else 0.85), band)
            c = mix(DARK, BROWN, 0.45) if i > 1 or t > 0.8 else mix(mix(DARK, BROWN, 0.6), RUST, 0.6 * (int(t * 11) % 2))
            return mix(c, mix(BAND, BUFF, 0.2) * 0.9, band * 0.85)
        return tint

    def _head(self, h, kind):
        """Its pattern, at points of the head."""
        x, y, z = np.abs(h[:, 0]), h[:, 1], h[:, 2]
        e = np.hypot(y - EYE[1], z - EYE[2])
        m = np.clip(0.5 + 1.4 * fuzz(h, 330, 3.0), 0, 1)[:, None]
        if kind == "male":
            c = mix(np.tile(SLATE, (len(h), 1)), DUSK, (0.55 * ramp(0.004, 0.014, z))[:, None])                  # darker on the crown
            c = mix(c, DUSK * 0.8, (0.8 * ramp(0.0105, 0.0075, e) + 0.7 * ramp(0.0035, 0.0018, np.abs(z - EYE[2] + 0.0015)) * ramp(0.030, 0.016, y) * (y > -0.012))[:, None].clip(0, 1))
            fleck = ramp(-0.0045, -0.0095, z) * ramp(-0.012, 0.0, y) * ramp(-0.034, -0.020, z)
            return mix(c, WHITE * 0.75, (0.62 * fleck)[:, None] * ramp(0.35, 0.75, m))                        # chin and cheeks flecked with white
        c = mix(mix(DARK, BROWN, 0.5), mix(RUST, BUFF, 0.35), m)
        c = mix(c, DARK, (0.6 * ramp(0.010, 0.018, z))[:, None])
        c = mix(c, mix(BUFF, WHITE, 0.25), (0.75 * ramp(-0.0055, -0.0105, z) * ramp(-0.014, -0.002, y) * ramp(-0.036, -0.022, z))[:, None])
        return mix(c, BUFF, (0.6 * ramp(0.0075, 0.0090, e) * ramp(0.0125, 0.0105, e))[:, None])

    def face(self, h, n, kind):
        x, y, z = np.abs(h[:, 0]), h[:, 1], h[:, 2]
        bill = ramp(0.0305, 0.0330, y + 0.35 * np.clip(-z - 0.001, 0, 0.02) - 0.35 * np.clip(z - 0.004, 0, 0.02))
        gape = ramp(0.0022, 0.0012, np.abs(z + 0.0062)) * ramp(0.022, 0.026, y) * (x > 0.004)
        c = mix(self._head(h, kind), BILL * (1 + 0.4 * fuzz(h, 300)[:, None]), bill[:, None])
        c = mix(c, BILL * 2.4, (0.5 * bill * ramp(0.4, 1.0, n[:, 2]))[:, None])
        return mix(c, BILL * 0.5, (0.7 * gape)[:, None]), bill

    def chin(self, h, n, kind):
        bill = ramp(0.0275, 0.0300, h[:, 1])
        return mix(self._head(h, kind), BILL, bill[:, None]), bill

    def beak(self, kind):
        return CLAWS

    def leg_mat(self, kind):
        return SKIN

    def foot(self, kind):
        return FOOT, NAIL

    def eye(self, kind):
        return EYE - (0.0024, 0, 0), EYE_R, (A(0.003, 0.003, 0.004), A(0.085, 0.045, 0.022), DUSK * 0.6 if kind == "male" else BROWN * 0.7)

    # ------------------------------------------------------------ what's laid on the body
    def also(self, mk, P, W):
        """Its neck swells: the sides go a little way out with the sacs, and the front with a bone of its own."""
        up = ramp(0.082, 0.104, P[:, 1] + 0.3 * P[:, 2]) * ramp(0.158, 0.136, P[:, 1] + 0.3 * P[:, 2])
        side, front = 0.30 * up * ramp(0.010, 0.030, np.abs(P[:, 0])), 0.85 * ramp(0.066, 0.096, P[:, 1]) * ramp(0.152, 0.124, P[:, 1]) * ramp(0.020, -0.014, P[:, 2] - 0.55 * (P[:, 1] - 0.10))
        W = W * (1 - np.minimum(side + front, 0.92))[:, None]
        over = np.maximum((side + front) / 0.92, 1)
        W[:, mk.ix["bib"]] += front / over
        W[:, mk.ix["sacR"]] += side / over * (P[:, 0] > 0)
        W[:, mk.ix["sacL"]] += side / over * (P[:, 0] <= 0)
        return W / W.sum(1, keepdims=True)

    def feathers(self, P, F, f, kind, rng):
        gap = lambda p: np.interp(p[:, 1], (-0.12, -0.02, 0.06, 0.12, 0.16), (0.0145, 0.0140, 0.0115, 0.0080, 0.0062))  # noqa: E731
        q = birds.scatter(P, F, gap, lambda p: p[:, 1] > -0.158, rng)
        m, g, N = f.slope(q).astype(float), gap(q), len(q)
        neck = ramp(0.060, 0.110, q[:, 1])[:, None]                                                      # down along the neck, and back along the body
        d = mix(np.stack([0.22 * q[:, 0] / 0.06, np.full(N, -1.0), np.full(N, -0.12)], 1), np.stack([0.1 * q[:, 0] / 0.04, np.full(N, -0.82), np.full(N, -0.57)], 1), neck) + rng.normal(0, 0.06, (N, 3))
        up = self.above(q) + rng.normal(0, 0.12, N) > 0.5
        c = np.where(up[:, None, None], self._back(N, kind, rng), self._below(q, kind, rng))
        yield q, m, d, g * 2.5 * rng.uniform(0.9, 1.15, N), g * 1.7, 0.040, 0.15, (c, None)

    def leg_feathers(self, P, F, f, kind, cuff, rng):
        q = birds.scatter(P, F, lambda p: np.interp(p[:, 2], (-0.14, -0.06), (0.0062, 0.0115)), lambda p: p[:, 2] > cuff + 0.003, rng)
        g, N = np.interp(q[:, 2], (-0.14, -0.06), (0.0062, 0.0115)), len(q)
        base = (mix(SLATE, ASH, rng.uniform(0.0, 0.5, N)[:, None]) * 0.95) if kind == "male" else mix(BROWN, BUFF, rng.uniform(0.10, 0.45, N)[:, None])
        d = np.tile(A(0, -0.16, -1.0), (N, 1)) + rng.normal(0, 0.08, (N, 3))
        return q, f.slope(q).astype(float), d, g * 2.3, g * 1.6, 0.04, 0.25, (steps(base * 0.85, base, base, mix(base, WHITE, 0.12)), None)

    def face_feathers(self, h, F, f, kind, rng):
        def bare(p):
            e = np.hypot(p[:, 1] - EYE[1], p[:, 2] - EYE[2])
            comb = (kind == "male") & (p[:, 1] > EYE[1] - 0.0095) & (p[:, 1] < EYE[1] + 0.0125) & (p[:, 2] > EYE[2] - 0.001) & (p[:, 2] < EYE[2] + 0.0130)
            return ((e < 0.0072) | comb | (np.hypot(p[:, 1] - EYE[1] - 0.005, p[:, 2] - EYE[2]) < 0.0060)) & (np.abs(p[:, 0]) > 0.008) | (p[:, 1] > 0.0285)
        gap = lambda p: np.interp(p[:, 1], (-0.015, 0.02), (0.0054, 0.0038))  # noqa: E731
        q = birds.scatter(h, F, gap, lambda p: ~bare(p), rng)
        N, g, crown = len(q), gap(q), ramp(0.012, 0.022, q[:, 2])[:, None]
        d = mix(np.stack([0.25 * q[:, 0] / 0.02, np.full(N, -1.0), -0.15 - 0.5 * ramp(0.004, -0.012, q[:, 2])], 1), np.tile(A(0, -1.0, 0.16), (N, 1)), crown) + rng.normal(0, 0.07, (N, 3))
        d = mix(d, np.stack([0.1 * q[:, 0] / 0.02, np.full(N, -0.45), np.full(N, -1.0)], 1), ramp(-0.012, -0.024, q[:, 2])[:, None])                   # and down the neck
        c = self._head(q, kind) * rng.uniform(0.85, 1.15, N)[:, None]
        yield q, f.slope(q).astype(float), d, g * mix(2.4, 3.0, crown[:, 0]), g * 1.6, 0.035, 0.2, (steps(c * 0.9, c, c, c * 1.08), None)

    def over(self, kind, rng):
        for row in range(3):                                                          # over the wing's root, spread or shut
            t = np.linspace(0, 1, 6 - row)
            N = len(t)
            q = np.stack([0.024 + 0.014 * row + 0.004 * t, 0.080 - 0.008 * row - 0.112 * t, 0.0555 - 0.009 * row - 0.018 * t ** 2 - 0.004 * (1 - t)], 1)
            aim = np.stack([(0.10 + 0.07 * row) * np.ones(N), np.full(N, -1.0), -0.08 - 0.14 * t], 1) + rng.normal(0, 0.03, (N, 3))
            yield q, unit(np.stack([(0.35 + 0.25 * row) * np.ones(N), 0.05 - 0.2 * t, np.ones(N)], 1)), aim, 0.040 + 0.018 * t, np.full(N, 0.028), (self._back(N, kind, rng), None), "trunk"
        for top in (True, False):
            for row, (y0, long) in enumerate(((-0.088, 0.062), (-0.106, 0.070), (-0.124, 0.074)) if not top else ((-0.092, 0.060), (-0.114, 0.068))):
                t = np.linspace(0.08, 1, 5)
                q = np.stack([(0.029 if top else 0.019) * t, y0 + 0.014 * t, (0.0290 if top else -0.0180) - (0.009 if top else -0.005) * t ** 2 - (0.004 * row if top else -0.0060 * row)], 1)
                aim = np.stack([(0.30 if top else 0.06) * t, np.full(5, -1.0), np.full(5, -0.10 if top else 0.16)], 1)
                if top:
                    c = self._back(5, kind, rng)
                elif kind == "male":                                                  # under the tail: dark, with broad white ends, for when it's fanned
                    a = np.tile(mix(SLATE, DUSK, 0.4), (5, 1))
                    c = steps(a, a, a, mix(a, WHITE, 0.15), WHITE * np.ones((5, 1)), WHITE * np.ones((5, 1)))
                else:
                    a = np.tile(mix(BROWN, BUFF, 0.25), (5, 1))
                    c = steps(a, a, DARK * np.ones((5, 1)), a, mix(a, WHITE, 0.6), WHITE * 0.85 * np.ones((5, 1)))
                yield q, unit(np.stack([0.5 * t, np.full(5, -0.12), np.full(5, 1.0 if top else -1.0)], 1)), aim, np.full(5, long), np.full(5, 0.027), (c, None), "tail"

    def extra(self, mk, kind, far, rng):
        """The male's: the comb over the right eye, and the right sac with its white feathers, put away inside his neck."""
        if kind != "male":
            return []
        out = []
        # the comb: a fleshy crescent, beaded along its edge
        rows, cols = (4, 5) if far else (13, 8)
        P, n = [], []
        for i in range(rows):
            u = i / (rows - 1)
            a = math.radians(lerp(28, 152, u))
            mid, fat = EYE + A(0.0004 - 0.0026 * abs(2 * u - 1) ** 2, 0.0102 * math.cos(a), 0.0028 + 0.0078 * math.sin(a)), math.sin(math.pi * min(max(u, 0.03), 0.97)) ** 0.55
            r = (0.0036, 0.0044 * (1 + (0.12 * math.sin(i * 2.6) if not far else 0)))
            for j in range(cols):
                w = 2 * math.pi * j / cols
                o = A(math.cos(w) * r[0], math.sin(w) * r[1] * math.cos(a) * 0.9, math.sin(w) * r[1] * math.sin(a)) * fat
                P.append(mid + o)
                n.append(unit(o))
        P, n = np.array(P), np.array(n)
        i, j = (k.ravel() for k in np.meshgrid(np.arange(rows - 1), np.arange(cols), indexing="ij"))
        a, b = i * cols + j, i * cols + (j + 1) % cols
        F = facing(P, np.concatenate([np.stack([a, b, a + cols], 1), np.stack([b, b + cols, a + cols], 1)]), n)
        out.append((mk.H(P), F, n @ mk.HR.T, np.tile(COMB, (len(P), 1)) * (0.85 + 0.15 * np.abs(n[:, :1])), mk.all(len(P), "head"), SKIN))
        # the sac: as it is when it's out, then swung in
        turn = np.array(rot(Vector(SWING), -ANGLE).to_matrix())
        away = lambda p: PIVOT + (p - PIVOT) @ turn.T  # noqa: E731
        ahead = unit(np.cross((0, 0, 1.0), FACES))
        rise = np.cross(FACES, ahead)
        rings, m = (3, 8) if far else (8, 20)
        P, c = [], []
        for i in range(rings):
            r = i / (rings - 1)
            for j in range(m):
                w = 2 * math.pi * j / m
                lump = 0 if far or r > 0.95 else 0.0016 * math.sin(3.1 * i + 0.4) * math.cos(m * w / 2.5 + i * 1.7)
                o = ahead * math.cos(w) * 0.0165 * r + rise * math.sin(w) * 0.0215 * r
                P.append(OUT + o + FACES * (0.0115 * math.sqrt(max(0, 1 - r * r)) + lump - 0.003))
                c.append(SAC * (1.0 - 0.22 * (lump < -0.0004)) if r < 0.9 else SAC * 0.75)
        P = np.array(P)
        n = unit(P - (OUT - FACES * 0.016))
        i, j = (k.ravel() for k in np.meshgrid(np.arange(rings - 1), np.arange(m), indexing="ij"))
        a, b = i * m + j, i * m + (j + 1) % m
        F = np.concatenate([np.stack([a, b, a + m], 1), np.stack([b, b + m, a + m], 1)])
        area = np.linalg.norm(np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]), axis=1)
        F = facing(P, F[area > 1e-10], n)
        out.append((away(P), F, n @ turn.T, np.array(c), mk.all(len(P), "sacR"), SKIN))
        # white feathers all round it, turned inside out like a rose; the outermost with dusky ends
        for ring, (r, long, count, lift) in enumerate(((0.0195, 0.024, 9, 0.10),) if far else ((0.0225, 0.0200, 22, 0.02), (0.0190, 0.0185, 20, 0.12), (0.0155, 0.0160, 17, 0.24))):
            w = np.linspace(0, 2 * math.pi, count, endpoint=False) + 0.13 * ring + rng.normal(0, 0.04, count)
            o = np.outer(np.cos(w), ahead) + np.outer(np.sin(w), rise)
            q = OUT + (np.outer(np.cos(w) * r * 0.86, ahead) + np.outer(np.sin(w) * r * 1.12, rise)) - FACES * (0.0045 - 0.0012 * ring)
            aim = o - FACES * (0.42 - 0.18 * ring)
            nn = unit(FACES + o * 0.45)
            pale = WHITE * rng.uniform(0.92, 1.05, count)[:, None]
            tip = mix(pale, SLATE, 0.75) if ring == 0 else pale
            wide = np.full(count, (0.020 if far else 0.0105))
            p_, F, m_, col, _ = self.lay(q, nn, aim, long * rng.uniform(0.92, 1.08, count), wide, steps(pale * 0.9, pale, pale, pale, tip), None, rng, lift=lift)
            for flip in (1, -1):
                out.append((away(p_ - nn[0] * 0), F if flip > 0 else F[:, ::-1], (m_ * flip) @ turn.T, col, mk.all(len(p_), "sacR"), PLUME))
        return out


# ---------------------------------------------------------------- how it moves

TAKEOFF, LAND = 1.0, 1.2                                                 # s
QUICK, SOFT = M.TAKEOFF / TAKEOFF, M.LAND / LAND                         # the middling birds' ways of doing it, that much quicker
LEAP, TOUCH = 0.28 / QUICK, M.TOUCH / SOFT


def path_takeoff(t, base):
    """[m ahead, m up] of the trunk's middle, from where the feet are: it bursts up."""
    s, q = t * QUICK, max(0.0, t - LEAP)
    crouch = smooth(0, 0.16, s) * (1 - smooth(0.20, 0.30, s))
    return 0.02 * crouch + 0.035 * smooth(0.18, 0.30, s) + 2.6 * q + 3.6 * q * q, base - 0.040 * crouch + 0.018 * smooth(0.20, 0.30, s) + 2.0 * q + 0.5 * q * q


def path_land(t, base):
    """The same, coming in: down from a little above, since it lands on the ground as often as on a bough."""
    s, q = t * SOFT, min(0.0, t - TOUCH)
    sit = smooth(M.TOUCH - 0.02, M.TOUCH + 0.10, s) * (1 - smooth(M.TOUCH + 0.14, M.TOUCH + 0.40, s))
    return 0.02 * sit + 1.4 * q - 3.6 * q * q, base - 0.040 * sit - 0.20 * q + 0.35 * q * q


class Moves(M.Poser):
    """A grouse's own: slow and deliberate on its feet, still as a knot of wood when it's uneasy, and gone with a roar of wings."""
    own, high, tailed = 17, 76, 7
    ALOFT = ("flap", "soar")
    SPEEDS = {"walk": 0.34, "flap": 15.0, "soar": 14.0}
    GAIT = dict(v=0.34, T=0.70, down=0.62, lift=0.026, sway=0.011, nod=4)
    BEAT = dict(up=38, high=10, flex=0.48, wrist=16, fingers=26)
    GLIDE = dict(up=4, elbow=-5, wrist=-12, flex=0.05, fingers=9, sweep=1, tail=1.1)                      # set, and bowed down at the ends
    EVERY = 8
    PACES = {"flap": 2.4, "takeoff": 2.4, "land": 2.0}                                     # nine beats a second
    HOOTS = tuple(0.14 + 0.112 * i for i in range(6))

    def held(self, out, sacs=0.0, swell=0.0):
        """sacs: 0 inside the neck, 1 out. swell: how far the front of the neck is."""
        for t, s in (("R", 1), ("L", -1)):
            q = rot(Vector(SWING), ANGLE * sacs)
            out["sac" + t] = q if s > 0 else M.mirror(q)
        out["bib"] = rot(X, -17 * swell)
        return out

    def droop(self, out, a, back=0.0):
        """The shut wings let down from the shoulder."""
        for t, s in (("R", 1), ("L", -1)):
            q = rot(X, back) @ rot(Y, a)
            out["hum" + t] = (q if s > 0 else M.mirror(q)) @ out["hum" + t]

    def tail(self, out, open_=0.0, pitch=0.0, yaw=0.0, roll=0.0):
        """Shut, its feathers lie like the two sides of a roof; spread, flat."""
        super().tail(out, open_, pitch, yaw, roll)
        k = 1 - smooth(0.3, 1.6, open_)
        for i in range(self.sp.tail_n):
            out[f"R{i + 1}R"], out[f"R{i + 1}L"] = out[f"R{i + 1}R"] @ rot(Y, (3 + 2.6 * i) * k), out[f"R{i + 1}L"] @ rot(Y, -(3 + 2.6 * i) * k)

    LOOKS = ((0.08, 30, 2, 0), (0.24, 44, -6, 0), (0.38, -14, 3, 0), (0.52, -50, 0, 0), (0.68, -30, -12, 8), (0.80, 16, 2, 0), (0.92, 0, 0, 0))

    def perch(self, u):
        br = sin(u * 4)
        yaw, look, tip = self.glances(u, self.LOOKS, 0.025)
        flick = sum(math.exp(-(((u - a) / 0.012) ** 2)) for a in (0.40, 0.70))
        out, P = self.stood(self.own + 0.8 * br, (0, 0.002 * sin(u), 0))
        self.shut(out, 0.004 + 0.003 * br)
        self.tail(out, 0.3 + 0.5 * flick, pitch=self.tailed - 7 * flick)
        self.neck(out, out["pelvis"], up=self.high, look=look, yaw=yaw, tip=tip)
        return self.held(out), P

    def watch(self, u):
        """Someone's there: the neck straight up, the tail a little cocked, and not a movement but the head's, now and then."""
        yaw, look, tip = self.glances(u, ((0.20, 14, 0, 0), (0.50, -18, 2, 0), (0.78, 0, 0, 0)), 0.03)
        out, P = self.stood(self.own + 12, (0, 0.002, 0.012), grip=4)
        self.shut(out)
        self.tail(out, 0.25, pitch=self.tailed - 16)
        self.neck(out, out["pelvis"], up=self.high + 24, look=look + 3, yaw=yaw, tip=tip)
        return self.held(out), P

    def rest(self, u):
        """Down on the bough or the ground like a hen on eggs, the head drawn in."""
        br = sin(u * 4)
        yaw, look, tip = self.glances(u, ((0.26, 22, -3, 0), (0.48, -8, 0, 0), (0.66, -32, -2, 0), (0.86, 0, 0, 0)), 0.03)
        out, P = self.stood(12 + 0.6 * br, (0, -0.004, -0.060 + 0.001 * br), lean=-40)
        self.shut(out, 0.006 + 0.003 * br)
        self.tail(out, 0.35, pitch=-2)
        body, k = out["pelvis"], 1.0
        a, b, c = rot(X, 58 * k), rot(X, 66 * k), rot(X, 26 * k)
        out["neck1"], out["neck2"], out["neck3"] = a, a.inverted() @ b, b.inverted() @ c
        out["head"] = c.inverted() @ body.inverted() @ (rot(Z, yaw) @ rot(X, look) @ rot(Y, tip)) @ rot(X, self.sp.face)
        return self.held(out), P

    def hoot(self, u):
        """High in a tree: he leans out along the bough, neck blown up, tail half spread, and gives six deep hoots, his bill shut."""
        on = smooth(0.02, 0.11, u) * (1 - smooth(0.84, 0.96, u))
        k = sum(smooth(a, a + 0.022, u) * (1 - smooth(a + 0.050, a + 0.095, u)) for a in self.HOOTS)
        out, P = self.stood(self.own - 12 * on - 2.5 * k, (0, -0.004 * on, -0.024 * on - 0.003 * k), grip=lerp(10, 22, on))
        self.shut(out, 0.03 * on + 0.012 * k)
        self.droop(out, 9 * on + 2 * k)
        self.tail(out, 0.3 + 1.25 * on + 0.25 * k, pitch=self.tailed + 4 * on - 4 * k)
        self.neck(out, out["pelvis"], up=self.high - 14 * on - 5 * k, look=-13 * on - 5 * k)
        return self.held(out, 0.80 * on + 0.20 * k, 0.62 * on + 0.38 * k), P

    def strut(self, u):
        """On the ground, before a hen: the tail up in a full fan and tilted toward her, wings trailing; then a bow, and one hoot."""
        on = smooth(0.03, 0.14, u) * (1 - smooth(0.88, 0.98, u))
        bow = smooth(0.50, 0.60, u) * (1 - smooth(0.72, 0.82, u))
        k = smooth(0.60, 0.63, u) * (1 - smooth(0.67, 0.73, u))
        lean = 14 * sin(u) * on
        out, P = self.stood(self.own - 4 * on - 12 * bow, (0, -0.006 * on, -0.018 * on - 0.012 * bow), roll=0.25 * lean)
        self.shut(out, 0.05 * on)
        self.droop(out, 17 * on, 9 * on)
        self.tail(out, 0.3 + 3.5 * on, pitch=self.tailed - 74 * on - 6 * bow, roll=lean, yaw=0.4 * lean)
        self.neck(out, out["pelvis"], up=self.high + 14 * on - 46 * bow, look=-8 * on - 16 * bow, yaw=0.8 * lean)
        return self.held(out, 0.88 * on + 0.12 * k, 0.70 * on + 0.30 * k), P

    def browse(self, u):
        """At the needles beside it: reaches out, nips, tugs, and swallows."""
        k = u * 3 % 1.0
        side = (24, -30, 6)[min(int(u * 3), 2)]
        go = smooth(0.06, 0.28, k) * (1 - smooth(0.56, 0.74, k))
        tug = smooth(0.34, 0.38, k) * (1 - smooth(0.44, 0.54, k))
        nib = smooth(0.70, 0.76, k) * (1 - smooth(0.90, 0.97, k)) * max(0, sin(k * 12))
        out, P = self.stood(self.own - 9 * go, (0, 0.010 * go - 0.008 * tug, -0.004 * go), grip=16)
        self.shut(out, 0.02 * tug)
        self.tail(out, 0.3 + 0.3 * tug, pitch=self.tailed + 3 * go)
        self.neck(out, out["pelvis"], up=self.high - 30 * go + 10 * tug, look=8 * go - 10 * tug, yaw=side * go, tip=0.5 * side * go)
        out["jaw"] = rot(X, -13 * go * (1 - smooth(0.28, 0.33, k)) - 7 * nib)
        return self.held(out), P

    def _beats(self, out, t, start, every):
        self.beat(out, max(0.0, (t - start) * 9 / QUICK), lerp(1.35, 1.0, smooth(0.35, 1.1, t)), 1 - smooth(start - 0.16, start, t))

    def takeoff(self, u):
        keep, M.path_takeoff = M.path_takeoff, lambda t, base: path_takeoff(t / QUICK, base)
        try:
            return super().takeoff(u)
        finally:
            M.path_takeoff = keep

    def land(self, u):
        self.EVERY = FPS * SOFT / 7                                                       # seven beats a second
        try:
            return self._come(u * M.LAND, self.sp.sole, lambda t, base: path_land(t / SOFT, base), True)
        finally:
            del self.EVERY

    def tucked(self, out, k=1.0):
        for s in (-1, 1):
            self.carried(out, s, *(a * k for a in self.sp.tuck))
            self.grip(out, s, 55 * k)

    def put_away(self, fn):
        def at(u):
            out, P = fn(u)
            return self.held(out), P
        return at

    def ways(self):
        return {"takeoff": (path_takeoff, TAKEOFF, self.sp.sole), "land": (path_land, LAND, self.sp.sole)}

    def clips(self):
        own = self.put_away
        yield "perch", 11 * FPS, self.perch
        yield "watch", 8 * FPS, self.watch
        yield "rest", 9 * FPS, self.rest
        yield "hoot", 5 * FPS, self.hoot
        yield "strut", 6 * FPS, self.strut
        yield "browse", 7 * FPS, self.browse
        yield "peck", 4 * FPS, own(self.peck)
        yield "preen", 7 * FPS, own(self.preen)
        yield "walk", round(self.GAIT["T"] * FPS), own(self.walk)
        yield "takeoff", round(TAKEOFF * self.PACES["takeoff"] * FPS), own(self.once(self.takeoff))
        yield "flap", self.EVERY, own(self.flap)
        yield "soar", 6 * FPS, own(self.soar)
        yield "land", round(LAND * self.PACES["land"] * FPS), own(self.once(self.land))


birds.VIEWS.update({"tall": ((-1.35, 1.9, 0.32), (0, 0.02, -0.02), 92), "tallside": ((2.4, 0.03, 0.05), (0, -0.03, 0.0), 92), "behind": ((-1.1, -2.0, 0.5), (0, 0, 0.0), 85), "neck": ((0.75, 0.62, 0.16), (0, 0.10, 0.11), 100),
                    "bill": ((0.52, 0.42, 0.26), (0, 0.13, 0.16), 115), "aloft": ((-1.2, 1.7, 0.5), (0, 0, 0), 62), "aloftside": ((2.0, 0, 0.1), (0, 0, 0), 62), "below": ((0.3, 0.4, -2.0), (0, -0.05, 0), 60), "topwing": ((-0.4, -0.7, 1.6), (0, -0.03, 0), 58)})

if __name__ == "__main__":
    birds.make(GROUSE, Look(), Moves, ["male", "hen"])
