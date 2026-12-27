"""Great blue heron, of the dark race of this coast (Ardea herodias fannini): about 1 m tall as it stands, 1.85 m across the wings.
"adult", as it is in March, with its long plumes on; and "young", a bird of its first winter: grayer, dark-crowned, without plumes.

    blender -b --factory-startup -P blender/heron.py       (birds.py says what else it takes)

Writes assets/models/heron.glb and heron.json. Sculpted about as large as the gull and brought to size by birds.py at the end (`scale`): the measures here are in those
metres, but for the paths of taking off and coming down, which are in real ones.

What only it has: a neck of eight bones, given as the slope of each (SHAPES), so it can stand in an S, fold up in flight and be thrown out straight; and two bones for what
hangs loose: "crest", the two black plumes of its nape, and "beard", those at the foot of its neck.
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
import waterbirds as W  # noqa: E402
from bigfoot_moves import X, Y, Z, cos, rot, sin, smooth  # noqa: E402
from birds import A, CLAWS, PLUME, facing, fuzz, mix, ramp, unit  # noqa: E402
from birds_moves import FPS, NONE, lerp  # noqa: E402

SCALE = 1.42
JOINTS, REST, LONG = 8, 35.0, 0.334                                     # the neck: how many bones, how steep it's sculpted (straight), how long
NECK = [f"neck{i + 1}" for i in range(JOINTS)]
BASE = A(0, 0.094, 0.020)
UP = A(0, math.cos(math.radians(REST)), math.sin(math.radians(REST)))
TAKEOFF, LAND = 1.8, 2.0                                                # s
SLOW_OFF, SLOW_ON = TAKEOFF / M.TAKEOFF, LAND / M.LAND                  # the middling birds' ways of doing it, that much slower
TOUCH = M.TOUCH * SLOW_ON


def path_takeoff(t, base):
    """[m ahead, m up] of the trunk's middle; real metres."""
    s, q = t / SLOW_OFF, max(0.0, t - 0.42)
    crouch = smooth(0, 0.16, s) * (1 - smooth(0.20, 0.30, s))
    return 0.03 * crouch + 0.088 * smooth(0.18, 0.30, s) + 1.7 * q + 1.5 * q * q, base - 0.085 * crouch + 0.045 * smooth(0.20, 0.30, s) + 0.85 * q + 0.25 * q * q


def path_land(t, base):
    s, q = t / SLOW_ON, min(0.0, t - TOUCH)
    sit = smooth(M.TOUCH - 0.02, M.TOUCH + 0.10, s) * (1 - smooth(M.TOUCH + 0.14, M.TOUCH + 0.40, s))
    return 0.03 * sit + 1.0 * q - 1.6 * q * q, base - 0.070 * sit + 0.12 * q - 0.55 * q * q


class Species(W.Species):
    def __init__(self, *a, **k):
        super().__init__(*a, **k)
        J = self.J
        way = lambda a, b: math.degrees(math.atan2(J[b][2] - J[a][2], J[b][1] - J[a][1]))  # noqa: E731
        now = way("hip", "knee"), way("knee", "ankle"), way("ankle", "foot"), -self.stand
        turn = lambda *to: tuple(b - a for a, b in zip(now, to))  # noqa: E731
        self.aimed = turn
        self.tuck = turn(-28, -177, -178, -168)                         # trailing straight out behind it; which way each bone points (0 ahead, -90 down), its toes last
        self.fwd = turn(-62, -128, -112, -34)                           # let down to land, its body steep by then
        self.hang = turn(-48, -112, -118, -76)                          # dangling, as it leaves

    def skeleton(self):
        heads, tails, parents = super().skeleton()
        J = self.J
        joints = [J[n] for n in NECK] + [J["head"]]
        for i, n in enumerate(NECK):
            heads[n], tails[n], parents[n] = tuple(joints[i]), tuple(joints[i + 1]), NECK[i - 1] if i else "pelvis"
        parents["head"] = NECK[-1]
        for n, at, d, on in (("crest", J["crest"], A(0, -0.05, -0.01), "head"), ("beard", J["beard"], -UP * 0.05, "neck2")):
            heads[n], tails[n], parents[n] = tuple(at), tuple(at + d), on
        order = ["root", "pelvis", *NECK, "head", "jaw", "crest", "beard"]
        order += [n for n in heads if n not in order]
        return {n: heads[n] for n in order}, {n: tails[n] for n in order}, {n: parents[n] for n in order}


_J = {n: BASE + UP * LONG * i / JOINTS for i, n in enumerate(NECK)}
_J["head"] = BASE + UP * LONG
_J["crest"] = _J["head"] + A(0, -0.026, 0.012)
_J["beard"] = BASE + UP * LONG * 0.27 + A(0, UP[2], -UP[1]) * 0.018
HERON = Species(
    "heron", scale=SCALE, stand=40, sole=0.325, afloat=0.03, face=8, neck_rest=REST, web=False,
    joints={**_J, "tail": (0, -0.124, 0.010), "shoulder": (0.042, 0.072, 0.030), "elbow": (0.168, 0.004, 0.034), "wrist": (0.304, 0.084, 0.035), "tip": (0.396, 0.070, 0.034)},
    legs={"hip": (0.024, -0.012, -0.026), "knee": (0.034, 0.024, -0.052), "ankle": (0.033, -0.006, -0.198), "foot": (0.032, 0.008, -0.317)},
    toes={"in": (-30, 0.044, 0.008, 0.0031), "mid": (-2, 0.056, 0.009, 0.0033), "out": (27, 0.049, 0.008, 0.0031), "back": (172, 0.030, 0.011, 0.0031)},
    p_dir=(82, 75, 67, 59, 51, 42.5, 34, 26, 18, 10), p_long=(0.180, 0.186, 0.196, 0.208, 0.221, 0.234, 0.245, 0.250, 0.246, 0.226), s_n=12, s_dir=(86, 97), s_long=(0.178, 0.182), t_long=(0.186, 0.186, 0.184, 0.180, 0.172),
    tail_n=6, tail_long=0.116, tail_open=5.0, tail_step=0.0012, fingers=(7, 8, 9, 10),
    lay={"hum": ((0.110, -0.975, -0.140), (0.88, 0.14, 0.44)), "fore": ((-0.110, 0.975, -0.110), (0.93, 0.20, 0.22)), "hand": ((0.030, -0.990, -0.030), (0.93, 0.18, 0.12)),
         "P": ((0.020, 0.030), (-0.090, 0.070)), "S": ((0.060, 0.020), (-0.120, 0.050)), "T": ((-0.120, 0.050), (-0.090, 0.030))})


class Heron(W.Look):
    HEAD = (0.0158, 0.0300, 0.0162)
    EYE_AT = (0.0125, 0.0040, 0.0050)
    BILL = [(0.0270, 0.0006, 0.0092, 0.0082), (0.040, 0.0008, 0.0076, 0.0062), (0.060, 0.0006, 0.0058, 0.0045), (0.080, 0.0000, 0.0041, 0.0031), (0.100, -0.0010, 0.0024, 0.0018), (0.1160, -0.0020, 0.0006, 0.0006)]
    JAW = [(0.0220, -0.0090, 0.0052, 0.0080), (0.040, -0.0078, 0.0044, 0.0058), (0.060, -0.0068, 0.0036, 0.0043), (0.080, -0.0058, 0.0028, 0.0030), (0.100, -0.0046, 0.0015, 0.0016), (0.1140, -0.0036, 0.0006, 0.0006)]
    THROAT = (0.043, 0.036, 0.0285, 0.0232, 0.0200, 0.0180, 0.0166, 0.0156, 0.0150, 0.0146)        # how thick the neck is, from in the breast up to the head
    LEG, CUFF = (0.0215, 0.0150, 0.0066, 0.0044), 0.050
    THIGH = (0.30, -0.05, -0.30)                                       # (nowhere on it: plumage() gives the thigh's colour there)
    FACES, LEG_FACES, CHIN_FACES = (7600, 6000), 2600, 420
    COVER, CHORD = (0.100, 0.052), (0.05, 0.045, 0.03)
    THICK = (0.024, 0.019, 0.0130, 0.0048)
    WIDE, POINT, TAIL_WIDE = (0.044, 0.044, 0.036, 0.046), 0.45, 0.040
    ROUGH = (0.80, 0.38, 0.55, 0.05, 0.40)
    GAP, FEATHERED, MELT = 0.0118, 0.93, 0.010
    ZOOM = 1.0
    BACK, NECKED, SLATE, UNDER = A(0.123, 0.140, 0.160), A(0.245, 0.217, 0.206), A(0.026, 0.029, 0.036), A(0.105, 0.115, 0.130)
    WHITE, BLACK, RUST, SILVER = A(0.66, 0.655, 0.64), A(0.0125, 0.0130, 0.0150), A(0.190, 0.077, 0.037), A(0.33, 0.345, 0.365)
    Y_BACK, Y_NECK, Y_EDGE = A(0.128, 0.126, 0.128), A(0.212, 0.184, 0.163), A(0.270, 0.190, 0.132)

    # ------------------------------------------------------------ shapes
    def body(self, f):
        """Deep-chested, narrow, drawn out toward the tail."""
        f.ball((0, 0.020, -0.004), (0.051, 0.088, 0.055), 0.012, S.turn("X", 8))
        f.ball((0, -0.052, 0.002), (0.046, 0.086, 0.042), 0.045)
        f.ball((0, -0.112, 0.006), (0.027, 0.054, 0.019), 0.04)
        f.limb((0, 0.050, 0.034), (0, -0.085, 0.018), 0.020, 0.014, 0.03)
        for s in (-1, 1):
            f.ball((0.030 * s, 0.044, 0.018), (0.021, 0.052, 0.022), 0.03)
            f.ball((0.026 * s, 0.012, -0.038), (0.024, 0.044, 0.026), 0.03)                          # the flank, over the top of the thigh

    def trunk(self):
        f = S.Field((-0.085, -0.200, -0.095), (0.085, 0.410, 0.255), 0.0019)
        self.body(f)
        J = self.sp.J
        f.path([J["neck1"] - UP * 0.034 + A(0, 0, -0.004), *(J[n] for n in NECK), J["head"] + A(0, -0.004, -0.004)], list(self.THROAT), 0.03)
        self.f = f
        return f

    def crown(self, f):
        f.ball((0, 0.012, 0.0085), (0.0120, 0.0260, 0.0085), 0.010)                          # flat along the top, running into the bill

    def also(self, mk, P, _):
        """The neck's own weights: a bone to a stretch of it, each running into the next."""
        out = np.zeros((len(P), len(mk.names)))
        u = (P - BASE) @ UP / LONG * JOINTS
        held = np.ones(len(P))
        for i, n in enumerate(["pelvis", *NECK]):
            w = 0.75 if i == 0 else 0.62
            a = ramp(i - w, i + w, u)
            out[:, mk.ix[n]] = held * (1 - a)
            held = held * a
        out[:, mk.ix["head"]] = held
        return out

    # ------------------------------------------------------------ colours
    def plumage(self, p, q, n, kind):
        x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]
        hx, hy, hz = np.abs(q[:, 0]), q[:, 1], q[:, 2]
        up, throat = self.nape(p)
        wob = 0.0022 * fuzz(p, 85)
        grown = kind == "adult"
        back, neck = (self.BACK, self.NECKED) if grown else (self.Y_BACK, self.Y_NECK)
        c = np.tile(back, (len(p), 1))
        c = mix(c, mix(back, self.WHITE, 0.16), (ramp(0.012, -0.012, z + 3 * wob))[:, None])                                      # paler down the sides,
        under = ramp(-0.018, -0.030, z + 2 * wob)
        c = mix(c, self.BLACK * 1.6 if grown else self.Y_NECK * 0.8, (under * 0.92)[:, None])                                            # black along the belly
        c = mix(c, self.WHITE * 0.92, (ramp(0.0125, 0.0085, x + wob) * under)[:, None])                                              # with a white middle, and white under the tail
        c = mix(c, self.WHITE * 0.92, (ramp(-0.086, -0.098, y) * ramp(0.004, -0.004, z))[:, None])
        if grown:                                                                          # the black patch at its shoulder, before the bend of the wing
            patch = ramp(1.15, 0.85, np.hypot((y - 0.084 + 0.5 * (z - 0.002)) / 0.017, (z - 0.002) / 0.027) + 40 * wob) * ramp(0.020, 0.028, x)
            c = mix(c, self.BLACK * 1.4, patch[:, None])
        on = ramp(-0.03, 0.09, up + 3 * wob)
        front = np.arctan2(x, throat + 0.002)                                                                                  # 0 at the middle of its throat, pi at the nape
        nc = mix(np.tile(neck, (len(p), 1)), neck * 0.80, (ramp(1.9, 2.7, front))[:, None])
        nc = mix(nc, self.WHITE * (1.0 if grown else 0.72), (ramp(0.86, 0.62, front + 20 * wob))[:, None])                                       # a white stripe down the front
        if not grown:
            nc = mix(nc, self.Y_EDGE * 0.6, (0.45 * ramp(0.2, 0.7, fuzz(p, 170)) * ramp(1.4, 0.9, front))[:, None])
        c = mix(c, nc, on[:, None])
        head = ramp(-0.044, -0.030, hy) * ramp(0.7, 0.86, up)
        if grown:
            hc = np.tile(self.WHITE, (len(p), 1))
        else:
            hc = mix(np.tile(self.WHITE * 0.70, (len(p), 1)), self.SLATE * 1.7, ramp(0.0055, 0.0085, hz + 0.05 * (0.012 - hy) + wob)[:, None])               # a dark cap
            hc = mix(hc, neck, (ramp(-0.012, -0.026, hy) * 0.7)[:, None])
        c = mix(c, hc, head[:, None])
        c = mix(c, back * 0.62, ramp(0.2, 0.25, x)[:, None])                                         # (x 0.30: the skin of the thigh, that only shows between its feathers; x 0.40: they)
        return mix(c, self.RUST if grown else mix(self.RUST, self.Y_NECK, 0.45), ramp(0.33, 0.37, x)[:, None])

    def face(self, h, n, kind):
        self.HORN, self.RING = (A(0.62, 0.400, 0.055), A(0.115, 0.150, 0.135)) if kind == "adult" else (A(0.070, 0.066, 0.060), A(0.13, 0.125, 0.085))
        c, bill = super().face(h, n, kind)
        lore = ramp(0.0165, 0.0200, h[:, 1]) * (1 - bill) * ramp(0.0062, 0.0035, np.abs(h[:, 2] - 0.0005))                         # bare skin before the eye, greenish blue in spring
        c = mix(c, self.RING, (0.85 * lore)[:, None])
        if kind == "adult":                                                                # the ridge of the bill dusky
            c = mix(c, A(0.085, 0.066, 0.040), (0.85 * bill * ramp(0.0026, 0.0052, h[:, 2] + 0.045 * (h[:, 1] - 0.03)))[:, None])
        return c, bill

    def chin(self, h, n, kind):
        self.HORN = self.LOWER = A(0.64, 0.425, 0.065) if kind == "adult" else A(0.36, 0.265, 0.095)
        return super().chin(h, n, kind)

    def eye(self, kind):
        return self.EYE, self.EYE_AT[2], (A(0.004, 0.004, 0.004), A(0.70, 0.460, 0.030) if kind == "adult" else A(0.55, 0.40, 0.06), A(0.020, 0.022, 0.020))

    def foot(self, kind):
        return (A(0.078, 0.066, 0.044) if kind == "adult" else A(0.080, 0.080, 0.068)), A(0.025, 0.022, 0.020)

    def wing(self, s, row, top, kind, rng):
        N = len(s)
        v = rng.uniform(0.93, 1.07, N)[:, None]
        if not top:
            a = np.tile(self.UNDER, (N, 1)) * v
            return a, a * 1.06
        if kind == "young":
            a = np.tile(self.Y_BACK * 1.05, (N, 1)) * v
            return a, mix(a, self.Y_EDGE, 0.42 * (row < 0.2)[:, None])
        a = np.tile(mix(self.BACK, self.SILVER, 0.16), (N, 1)) * v
        bend = ramp(-0.42, -0.60, row) * ramp(0.50, 0.58, s) * ramp(0.86, 0.72, s)                    # white, and rust, at the bend of the wing
        a = mix(a, mix(self.WHITE, self.RUST, 0.45), (0.8 * bend)[:, None])
        a = mix(a, self.SLATE * 1.8, (0.75 * ramp(0.74, 0.80, s))[:, None])                                                  # the outer hand dark
        return a, mix(a, self.SILVER, 0.22)

    def leg_feathers(self, P, F, f, kind, cuff, rng):
        """Loose ones over the thigh, shorter down the shin."""
        top = (self.sp.turn @ Vector(self.sp.J["hip"])).z
        gap = lambda p: np.interp(p[:, 2], (cuff, top), (0.0060, 0.0078))  # noqa: E731
        q = birds.scatter(P, F, gap, lambda p: p[:, 2] > cuff + 0.004, rng)
        m, g = f.slope(q).astype(float), gap(q)
        d = np.stack([np.zeros(len(q)), np.full(len(q), -0.25), np.full(len(q), -1.0)], 1) + rng.normal(0, 0.08, (len(q), 3))
        a, b = self.coat(np.tile(A(0.40, -0.05, -0.30), (len(q), 1)), m, kind, rng)
        pale = ramp(-0.085, -0.150, q[:, 2])[:, None] * 0.55                                  # the rust fades to gray toward the bare shin
        gray = mix(self.NECKED, self.BACK, 0.4)
        flank = mix(self.BACK, self.BLACK, 0.35) if kind == "adult" else self.Y_BACK * 0.8
        high = ramp(-0.088, -0.046, q[:, 2])[:, None]                 # and at its top it runs into the flank
        a, b = (mix(mix(c, gray, pale), flank, high) for c in (a, b))
        return q, m, d, g * 3.0, g * 1.9, 0.008, 0.2, (a, b)

    def slab(self, s, row, top, kind, rng):
        a, b = self.wing(s, row, top, kind, rng)
        return a, a

    def quill_tint(self, n, kind):
        d = self.SLATE if kind == "adult" else self.SLATE * 1.25
        if n[0] == "T":
            d = self.BACK if kind == "adult" else self.Y_BACK
        elif n[0] == "S":
            d = mix(d, self.BACK, 0.10 + 0.05 * max(int(n[1:]) - 6, 0))
        return lambda t, x, top: d if top else mix(d, self.UNDER, 0.42)

    def tail_tint(self, i, kind):
        d = self.BACK * 0.92 if kind == "adult" else self.Y_BACK * 0.95
        return lambda t, x, top: d if top else mix(d, self.UNDER, 0.6)

    # ------------------------------------------------------------ what hangs and trails
    @staticmethod
    def ribbon(line, wide, colour, W_, out, n=9):
        """A long narrow plume, seen from both sides. line: points it goes through; wide: how wide along it; colour(t); W_(t): its weights; out: which way its face is."""
        line, t = np.array(line, dtype=float), np.linspace(0, 1, n)
        c = np.stack([W.Marks._curve(np.linspace(0, 1, len(line)), line[:, i], t) for i in range(3)], 1)
        w = np.interp(t, np.linspace(0, 1, len(wide)), wide)
        along = unit(np.gradient(c, axis=0))
        side = unit(np.cross(along, np.asarray(out, dtype=float)))
        face, parts = unit(np.cross(side, along)), []
        col, own = np.array([colour(k) for k in t]), np.array([W_(k) for k in t])
        for sgn in (1, -1):
            P = np.stack([c - side * w[:, None] / 2, c + side * w[:, None] / 2, ], 1).reshape(-1, 3) + np.repeat(face, 2, 0) * 0.0004 * sgn
            m = np.repeat(face * sgn, 2, 0)
            k = np.arange(n - 1) * 2
            F = np.concatenate([np.stack([k, k + 1, k + 2], 1), np.stack([k + 1, k + 3, k + 2], 1)])
            parts.append((P, facing(P, F, m), m, np.repeat(col, 2, 0), np.repeat(own, 2, 0), PLUME))
        return parts

    def marks(self, body, head, kind, far):
        grown = kind == "adult"
        if grown:
            head.strip([(0.013, 0.0185, 0.0098), (0.0145, 0.004, 0.0098), (0.0150, -0.014, 0.0088), (0.0120, -0.031, 0.0070)], [0.0020, 0.0070, 0.0098, 0.0080], self.BLACK, 0.0022, n=10)          # the black stripe from over the eye
        J = self.sp.J
        rng = np.random.default_rng(7)
        for side in (0.36, 0.74):                                                          # fine black streaks down the front of its neck, in rows
            for u in np.arange(0.20 + 0.05 * (side > 0.5), 0.86, 0.088 if not far else 0.176):
                u, a = u + rng.uniform(-0.012, 0.012), side + rng.uniform(-0.06, 0.06)
                way = A(math.sin(a), 0, 0) + self.ahead * math.cos(a)
                at = [J["neck1"] + UP * LONG * v + way * 0.02 for v in (u - 0.050, u, u + 0.050)]
                body.strip(at, [0.0008, 0.0032, 0.0026, 0.0006], (self.BLACK if rng.random() < 0.7 else self.RUST * 0.6) if grown else self.Y_EDGE * 0.45, 0.0026, n=7, across=2)

    def extra(self, mk, kind, far, rng):
        parts = super().extra(mk, kind, far, rng)
        if kind != "adult":
            return parts
        w = lambda **k: sum(mk.all(1, n)[0] * v for n, v in k.items())  # noqa: E731
        J, H, n = self.sp.J, mk.H, 5 if far else 11
        # the two plumes of the nape: one to a side
        parts += self.ribbon([H(q) for q in ((0.0070, -0.020, 0.0130), (0.0085, -0.045, 0.0100), (0.0078, -0.085, 0.0020), (0.0060, -0.132, -0.0080))], [0.0062, 0.0056, 0.0040, 0.0008],
                             lambda t: self.BLACK, lambda t: w(head=1 - min(t * 4, 1), crest=min(t * 4, 1)), (0.5, 0, 1), n)
        # those at the foot of the neck, white and gray, hanging over the breast
        for i in range(4 if far else 9):
            a, long = rng.uniform(0.0, 1.0), rng.uniform(0.070, 0.118)
            way = A(math.sin(a), 0, 0) + self.ahead * math.cos(a)
            u = rng.uniform(0.16, 0.34)
            at, _ = self.onto((BASE + UP * LONG * u + way * 0.03)[None], 0.0015)
            at, tone = at[0], rng.uniform(0, 1)
            parts += self.ribbon([at, at - UP * long * 0.33 + way * 0.010, at - UP * long * 0.68 + way * 0.013, at - UP * long + way * 0.012], [0.0060, 0.0072, 0.0050, 0.0006],
                                 lambda t, k=tone: mix(self.WHITE * 0.95, self.NECKED, 0.55 * k), lambda t: w(neck2=1 - min(t * 3, 1), beard=min(t * 3, 1)), way, n if far else 8)
        # and the long pale ones of the shoulders, over the shut wing
        for i in range(5 if far else 13):
            k = i / (4 if far else 12)
            y, x0, long = 0.050 - 0.080 * k + rng.uniform(-0.006, 0.006), 0.030 + 0.012 * math.sin(k * 7), rng.uniform(0.130, 0.165)
            at, m = self.onto(A(x0, y, 0.055)[None], 0.0035)
            at, tone, out = at[0], rng.uniform(0.35, 1.0), rng.uniform(0.010, 0.036)
            parts += self.ribbon([at, at + (out * 0.6, -long * 0.35, 0.0075), at + (out, -long * 0.7, 0.0035), at + (out * 1.15, -long, -0.010 - 0.10 * out)], [0.0070, 0.0088, 0.0066, 0.0006],
                                 lambda t, c=tone: mix(self.BACK, self.SILVER, c * (0.35 + 0.65 * t)), lambda t: w(pelvis=1.0), (0.45, 0, 1), n if far else 8)
        return parts


# ---------------------------------------------------------------- how it moves

class Moves(M.Poser):
    """Slow, deliberate and still; but for the strike. SHAPES: how steep each bone of the neck is, degrees over level, from the breast up (over 90: leaning back)."""
    ALOFT = ("flap", "soar")
    own, high, tailed = 40, 72, 4
    SHAPES = dict(
        s=(22, 52, 88, 116, 122, 104, 78, 52), tall=(58, 76, 86, 92, 93, 91, 86, 76), hunch=(14, 58, 118, 154, 168, 128, 58, 12), fly=(-28, -8, 48, 126, 170, 176, 120, 34),
        wade=(18, 38, 66, 94, 104, 88, 60, 34), aim=(6, 16, 44, 92, 122, 104, 58, 10), coil=(10, 34, 82, 132, 150, 118, 54, 0), struck=(-6, -16, -23, -28, -31, -33, -35, -36),
        out=(24, 34, 40, 42, 40, 36, 30, 24), up=(40, 64, 82, 92, 94, 90, 84, 80), under=(4, -8, -22, -38, -56, -76, -96, -112), side=(18, 50, 84, 92, 74, 42, 4, -32))
    EVERY = 13                                                         # frames to a wingbeat: 2.3 a second
    BEAT = dict(up=36, high=8, flex=0.44, wrist=16, fingers=22)
    GLIDE = dict(up=11, elbow=-9, wrist=-13, flex=0.10, fingers=10, sweep=2, tail=1.3)
    WADE, WALK = dict(v=0.16, T=3.2, down=0.70, lift=0.080), dict(v=0.50, T=1.2, down=0.60, lift=0.055)        # real m/s; s to two steps; how much of it a foot is down; how high it's lifted (as sculpted)
    SPEEDS = {"wade": 0.16, "walk": 0.50, "flap": 10.0, "soar": 9.5}

    # ------------------------------------------------------------ the neck
    def shape(self, *mixed):
        """Of names and shares: ("s", 0.7, "tall", 0.3)."""
        return tuple(sum(self.SHAPES[n][i] * k for n, k in zip(mixed[::2], mixed[1::2])) for i in range(JOINTS))

    def bent(self, out, angles, look=0.0, yaw=0.0, tip=0.0, share=None, hang=-106, sway=0.0):
        """The neck so; the head to look `look` over level, turned by yaw. share: how much of the turn each bone has. hang: which way the plumes at its foot fall."""
        body = out.get("pelvis", NONE)
        prev = NONE
        for i, n in enumerate(NECK):
            k = (max(0, (i - 2) / 6) * 0.72) if share is None else share[i]
            q = body.inverted() @ rot(Z, yaw * k) @ rot(X, angles[i] - REST)
            out[n] = prev.inverted() @ q
            if i == 1:
                out["beard"] = q.inverted() @ body.inverted() @ rot(Y, sway * 2) @ rot(X, hang + 180 - REST)
            prev = q
        turn = rot(Z, yaw) @ rot(X, look) @ rot(Y, tip)
        out["head"] = prev.inverted() @ body.inverted() @ turn @ rot(X, self.sp.face)
        out["crest"] = rot(X, 22 - (0.7 if look < 0 else 0.35) * max(look, -95) + sway) @ rot(Z, sway)                       # they hang, more or less, whichever way its head is

    def neck(self, out, body, up=72, look=0.0, yaw=0.0, tip=0.0, reach=None):
        """For the shared ways of taking off and landing: from folded (up 10 and less) by way of stretched out to its S."""
        k = min(max((up - 10) / (self.high - 10), 0), 1)
        a = self.shape("fly", 1 - 2 * k, "out", 2 * k) if k < 0.5 else self.shape("out", 2 - 2 * k, "s", 2 * k - 1)
        self.bent(out, a, look, yaw, tip, hang=lerp(-168, -97, k))

    # ------------------------------------------------------------ standing
    def perch(self, u):
        br = sin(u * 3)
        yaw, look, tip = self.glances(u, ((0.10, 34, -4, 0), (0.30, 52, 2, 0), (0.46, -8, -10, 0), (0.62, -46, -2, 0), (0.86, 0, 0, 0)), 0.035)
        out, P = self.stood(self.own + 0.7 * br, (0, 0.002 * sin(u), 0))
        self.shut(out, 0.004 + 0.003 * br)
        self.tail(out, 0.25, pitch=self.tailed)
        self.bent(out, self.shape("s", 1 - 0.05 * sin(u), "tall", 0.05 * sin(u)), look, yaw, tip, sway=2 * sin(2 * u))
        return out, P

    def watch(self, u):
        """It has seen someone: drawn up thin and straight, and quite still."""
        yaw, look, tip = self.glances(u, ((0.16, 12, 0, 0), (0.44, -16, 2, 0), (0.72, 6, 0, 0), (0.92, 0, 0, 0)), 0.03)
        out, P = self.stood(self.own + 14, (0, 0.004, 0.006), grip=6)
        self.shut(out)
        self.tail(out, 0.15, pitch=self.tailed + 2)
        self.bent(out, self.shape("tall", 1.0), look + 4, yaw, tip, sway=1.5 * sin(u))
        return out, P

    def rest(self, u):
        """Hunched, the neck folded away, one leg drawn up into its feathers."""
        br = sin(u * 3)
        yaw, look, tip = self.glances(u, ((0.30, 16, -5, 0), (0.58, -20, -2, 0), (0.84, 0, 0, 0)), 0.03)
        out, P = self.stood(self.own + 8 + 0.8 * br, (-0.020, 0.004, -0.004), roll=-3)
        f = self.foot()
        self.leg(out, P, -1, (-f.x, f.y, f.z), 2)
        air = {}
        lean = self.own + 8
        self.carried(air, 1, *self.sp.aimed(2 - lean, -104 - lean, 78 - lean, 74 - lean))
        self.grip(air, 1, 62)
        out.update(air)
        self.shut(out, 0.004 + 0.004 * br)
        self.tail(out, 0.2, pitch=self.tailed)
        self.bent(out, self.SHAPES["hunch"], look - 4, yaw, tip, hang=-88)
        return out, P

    def preen(self, u):
        a, b = smooth(0.05, 0.14, u) * (1 - smooth(0.42, 0.50, u)), smooth(0.55, 0.65, u) * (1 - smooth(0.90, 0.98, u))
        nib, draw = (a + b) * max(0, sin(u * 22)), sin(u * 4)
        out, P = self.stood(self.own + 3 * a, roll=-3 * b)
        self.shut(out, 0.02 + 0.07 * b)
        self.tail(out, 0.35 + 0.3 * b, pitch=self.tailed)
        self.bent(out, self.shape("s", 1 - a - b, "under", a, "side", b), look=-(112 + 9 * draw) * a - (50 + 12 * draw) * b, yaw=6 * a - 142 * b, share=[0.02, 0.10, 0.24, 0.40, 0.56, 0.72, 0.86, 0.95], hang=-97 + 8 * a)
        out["jaw"] = rot(X, -6 * nib)
        return out, P

    def call(self, u):
        """A harsh croak or two, head thrown forward."""
        on = smooth(0.06, 0.20, u) * (1 - smooth(0.78, 0.96, u))
        k = sum(smooth(a, a + 0.04, u) * (1 - smooth(a + 0.13, a + 0.20, u)) for a in (0.24, 0.50))
        out, P = self.stood(self.own + 4 * on, (0, 0, 0))
        self.shut(out, 0.02 * on)
        self.tail(out, 0.25 + 0.2 * k, pitch=self.tailed)
        self.bent(out, self.shape("s", 1 - 0.75 * on, "up", 0.75 * on), look=10 * on + 6 * k, sway=4 * k)
        out["jaw"] = rot(X, -20 * k)
        return out, P

    # ------------------------------------------------------------ wading
    def step(self, u, g, pitch, low):
        """One turn of a slow walk: each foot drawn up out of the water with its toes shut, carried ahead, and let down without a ripple."""
        f, long = self.foot(), g["v"] * g["T"] / SCALE
        out = {"pelvis": rot(Z, 2.5 * sin(u + 0.05)) @ rot(X, pitch + 1.2 * sin(2 * u)) @ rot(Y, 2.5 * sin(u + 0.02))}
        P = Vector((0.008 * sin(u + 0.02), 0, self.sp.sole - low + 0.003 * cos(2 * (u - 0.31))))
        d = g["down"]
        for s, at in ((1, 0.0), (-1, 0.5)):
            q = (u - at) % 1.0
            if q < d:
                y, z, lean, curl, tilt = long * (d / 2 - q), 0.0, lerp(16, -36, q / d), 4, 0
            else:
                k = (q - d) / (1 - d)
                w = math.sin(math.pi * k)
                y, z = long * lerp(-d / 2, d / 2, smooth(0.08, 0.95, k)), g["lift"] * math.sin(math.pi * k ** 0.85) ** 0.9
                curl, tilt, lean = 48 * w, -58 * math.sin(math.pi * min(k * 1.2, 1)), lerp(-36, 16, smooth(0.15, 1, k)) - 26 * math.sin(math.pi * min(k * 1.25, 1))
            self.leg(out, P, s, (f.x * 0.70 * s, f.y + y, f.z + z), lean, rot(X, tilt))
            self.grip(out, s, curl)
        self.shut(out, 0.004)
        self.tail(out, 0.2, pitch=self.tailed + 2)
        return out, P

    def wade(self, u):
        out, P = self.step(u, self.WADE, 27, 0.020)
        n = sin(2 * u + 0.12)
        self.bent(out, self.shape("wade", 0.86 - 0.14 * n, "aim", 0.14 + 0.14 * n), look=-14, yaw=5 * sin(u), sway=2 * sin(2 * u))
        return out, P

    def walk(self, u):
        out, P = self.step(u, self.WALK, 32, 0.022)
        n = sin(2 * u + 0.10)
        self.bent(out, self.shape("s", 0.62 - 0.12 * n, "wade", 0.38 + 0.12 * n), look=-3, sway=3 * sin(2 * u))
        return out, P

    def poised(self, u, k=1.0, more=None):
        """Bent over the water, its neck drawn back, k: how far into it."""
        f = self.foot()
        out = {"pelvis": rot(X, lerp(self.own, 12, k))}
        P = Vector((0, lerp(0, -0.012, k), self.sp.sole - 0.026 * k))
        for s in (-1, 1):
            self.leg(out, P, s, (f.x * s, f.y + 0.030 * s * k, f.z), lerp(0, -6 - 5 * s, k))
            self.grip(out, s, 6)
        self.shut(out, 0.004)
        self.tail(out, 0.2, pitch=self.tailed + 3 * k)
        return out, P

    def aim(self, u):
        out, P = self.poised(u)
        self.bent(out, self.shape("aim", 1 - 0.10 * (0.5 - 0.5 * cos(u)), "coil", 0.10 * (0.5 - 0.5 * cos(u))), look=-30 - 3 * sin(u), yaw=5 * sin(u) + 3 * sin(2 * u), sway=1.5 * sin(u))
        return out, P

    def strike(self, u):
        """Drawn back a little further; thrown out, head and neck under; and up again, the bill level and shut on whatever it got."""
        t = u * 3.0
        coil = smooth(0, 0.34, t) * (1 - smooth(0.42, 0.50, t))
        hit = smooth(0.42, 0.53, t) * (1 - smooth(0.74, 1.10, t))
        back = smooth(0.80, 2.2, t)
        out, P = self.poised(u, 1 - back)
        pitch = lerp(lerp(12, self.own, back), -9, hit)
        out["pelvis"], P = rot(X, pitch), P + Vector((0, 0.045 * hit - 0.010 * coil, -0.050 * hit))
        f = self.foot()
        for s in (-1, 1):
            self.leg(out, P, s, (f.x * s, f.y + 0.030 * s * (1 - back), f.z), lerp(-6 - 5 * s, 0, back) - 9 * hit)
        rise = smooth(0.80, 1.35, t) * (1 - smooth(1.55, 2.3, t))
        base = self.shape("aim", 1 - back, "s", back)
        a = tuple(lerp(lerp(lerp(b, c, coil), q, rise * 0.55), h, hit) for b, c, q, h in zip(base, self.SHAPES["coil"], self.SHAPES["out"], self.SHAPES["struck"]))
        self.bent(out, a, look=lerp(lerp(-30, 0, smooth(0.9, 1.6, t)), -52, hit) + 8 * rise, hang=lerp(-97, -84, hit), yaw=7 * sin(t * 5) * smooth(1.1, 1.25, t) * (1 - smooth(1.5, 1.7, t)))
        ease = 0.10 * hit
        self.shut(out, 0.004 + ease)
        out["jaw"] = rot(X, -15 * smooth(0.40, 0.47, t) * (1 - smooth(0.52, 0.60, t)) - 4 * smooth(0.55, 0.62, t))
        return out, P

    def swallow(self, u):
        """What it has is turned head first, the bill put up, and gulped down the length of its neck."""
        up = smooth(0.18, 0.34, u) * (1 - smooth(0.62, 0.86, u))
        toss = sum(math.exp(-(((u - a) / 0.022) ** 2)) for a in (0.10, 0.17, 0.30))
        gulp = smooth(0.36, 0.40, u) * (1 - smooth(0.58, 0.66, u))
        out, P = self.stood(self.own + 5 * up, (0, 0, 0))
        self.shut(out, 0.004)
        self.tail(out, 0.25, pitch=self.tailed)
        a = [v + 9 * gulp * math.exp(-(((i / 7) - lerp(1.0, 0.0, smooth(0.38, 0.62, u))) / 0.22) ** 2) for i, v in enumerate(self.shape("s", 1 - up, "up", up))]
        self.bent(out, a, look=44 * up + 9 * toss, yaw=10 * toss, sway=5 * toss)
        out["jaw"] = rot(X, -4 * (1 - smooth(0.30, 0.42, u)) * smooth(0, 0.01, u + 0.01) - 11 * toss - 7 * gulp * max(0, sin(u * 16)))
        return out, P

    # ------------------------------------------------------------ flying
    def tucked(self, out, k=1.0):
        for s in (-1, 1):
            self.carried(out, s, *(a * k for a in self.sp.tuck))
            self.grip(out, s, 16 * k)

    def flying(self, pitch, z=0.0, y=0.0, up=4, look=-3, yaw=0.0, roll=0.0, legs=1.0, tail=(0.8, 0, 0)):
        out = {"pelvis": rot(X, pitch) @ rot(Y, roll)}
        self.bent(out, self.SHAPES["fly"], look, yaw, hang=-172)
        self.tail(out, tail[0], pitch=tail[1], yaw=tail[2])
        self.tucked(out, legs)
        return out, Vector((0, y, z))

    def flap(self, u):
        out, P = self.flying(5 - 2.5 * cos(u - 0.1), z=-0.024 * sin(u - 0.02), tail=(0.5, -2 + 3 * sin(u - 0.1), 0))
        self.beat(out, u)
        self.bent(out, [a + 2.5 * sin(u - 0.02) * (i < 3) for i, a in enumerate(self.SHAPES["fly"])], look=-1, hang=-172)
        for s in (-1, 1):
            self.carried(out, s, *(a + b * sin(u - 0.15) for a, b in zip(self.sp.tuck, (0, 1.5, 3, 5))))
        return out, P

    def _beats(self, out, t, start, every):
        self.beat(out, max(0.0, (t - start) / (self.EVERY / FPS / SLOW_OFF)), lerp(1.25, 1.0, smooth(0.45, 1.1, t)), 1 - smooth(start - 0.16, start, t))

    def takeoff(self, u):
        path = lambda t, base: tuple(v / SCALE for v in path_takeoff(t * SLOW_OFF, base * SCALE))  # noqa: E731
        keep, M.path_takeoff = M.path_takeoff, path
        try:
            out, P = super().takeoff(u)
        finally:
            M.path_takeoff = keep
        t = u * M.TAKEOFF
        out["jaw"] = rot(X, -17 * smooth(0.40, 0.44, t) * (1 - smooth(0.56, 0.62, t)))                                      # it croaks as it goes
        return out, P

    def land(self, u):
        return self._come(u * M.LAND, self.sp.sole, lambda t, base: tuple(v / SCALE for v in path_land(t * SLOW_ON, base * SCALE)), True)

    def ways(self):
        s = self.sp.sole * SCALE
        return {"takeoff": (path_takeoff, TAKEOFF, s), "land": (path_land, LAND, s)}

    def clips(self):
        yield "perch", 12 * FPS, self.perch
        yield "watch", 8 * FPS, self.watch
        yield "rest", 10 * FPS, self.rest
        yield "preen", 9 * FPS, self.preen
        yield "call", round(2.4 * FPS), self.call
        yield "walk", round(self.WALK["T"] * FPS), self.walk
        yield "wade", round(self.WADE["T"] * FPS), self.wade
        yield "aim", 8 * FPS, self.aim
        yield "strike", 3 * FPS, self.once(self.strike)
        yield "swallow", 4 * FPS, self.swallow
        yield "takeoff", round(TAKEOFF * FPS), self.once(self.takeoff)
        yield "flap", self.EVERY, self.flap
        yield "soar", 6 * FPS, self.soar
        yield "land", round(LAND * FPS), self.once(self.land)


birds.VIEWS.update({"root": ((0.2, 0.1, -1.2), (0.03, -0.08, 0), 70), "topwing": ((-0.5, -0.9, 1.9), (0, -0.03, 0), 50), "thigh": ((0.9, 0.5, 0.0), (0, 0.02, -0.08), 90), "tall": ((-1.5, 2.1, 0.30), (0, 0.06, -0.02), 80), "tallside": ((2.6, 0.03, 0.05), (0, 0.03, 0.0), 80), "bill": ((0.62, 0.42, 0.36), (0, 0.17, 0.27), 105), "neck": ((0.85, 0.65, 0.25), (0, 0.10, 0.17), 90),
                    "behind": ((-1.1, -2.2, 0.75), (0, 0, 0.0), 80), "aloft": ((-1.7, 2.3, 0.5), (0, 0, 0), 55), "aloftside": ((2.7, 0, 0.1), (0, 0, 0), 60), "below": ((0.4, 0.4, -2.7), (0, -0.05, 0), 55)})

if __name__ == "__main__":
    birds.make(HERON, Heron(HERON), Moves, ["adult", "young"])
