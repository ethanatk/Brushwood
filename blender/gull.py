"""Glaucous-winged gull, the everyday gull of Southeast Alaska: pearl-grey wings to their very tips, white body, pink legs, dark eye. 0.60 m from bill to
tail and 1.35 m across the wings. "adult", and "young": a bird of its first winter, mottled grey-brown all over, its bill black.

    blender -b --factory-startup -P blender/gull.py       (birds.py says what else it takes)

Writes assets/models/gull.glb and gull.json. Smooth-plumaged, so its body is one smooth surface, and only the wings and tail have feathers to be seen.
"""
import os
import sys

import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import birds  # noqa: E402
import birds_moves as M  # noqa: E402
import sculpt as S  # noqa: E402
from bigfoot_moves import X, Z, cos, rot, sin, smooth  # noqa: E402
from birds import A, CLAWS, HORN, SKIN, fuzz, mix, ramp, unit  # noqa: E402
from birds_moves import FPS, lerp  # noqa: E402

GULL = M.Species(
    "gull", stand=12, sole=0.182, afloat=0.040,
    joints={"neck1": (0, 0.078, 0.018), "neck2": (0, 0.108, 0.032), "neck3": (0, 0.136, 0.046), "head": (0, 0.163, 0.058), "tail": (0, -0.120, 0.014),
            "shoulder": (0.041, 0.080, 0.026), "elbow": (0.160, 0.028, 0.029), "wrist": (0.298, 0.104, 0.030), "tip": (0.394, 0.088, 0.029)},
    legs={"hip": (0.030, -0.014, -0.034), "knee": (0.042, 0.022, -0.066), "ankle": (0.035, -0.022, -0.112), "foot": (0.033, 0.0, -0.174)},
    toes={"in": (-28, 0.038, 0.006, 0.0036), "mid": (2, 0.046, 0.007, 0.0036), "out": (30, 0.041, 0.006, 0.0034), "back": (176, 0.008, 0.004, 0.0028)},
    p_dir=(80, 73, 65, 56.5, 47.5, 38.5, 30, 22, 15, 9), p_long=(0.148, 0.160, 0.178, 0.200, 0.226, 0.252, 0.274, 0.290, 0.300, 0.298),
    s_n=10, s_dir=(84, 97), s_long=(0.142, 0.150), t_long=(0.152, 0.150, 0.140), tail_n=6, tail_long=0.158, tail_open=5.0, tail_step=0.0008, face=8, neck_rest=26, web=True,
    lay={"hum": ((0.150, -0.970, -0.100), (0.90, 0.16, 0.40)), "fore": ((-0.150, 0.970, -0.130), (0.95, 0.24, 0.10)), "hand": ((0.050, -0.985, 0.060), (0.95, 0.24, -0.10)), "P": ((0.060, 0.090), (-0.085, 0.125)), "S": ((0.090, 0.050), (-0.100, 0.075))})

EYE, EYE_R = A(0.0172, 0.0190, 0.0062), 0.0050
WHITE, SHADE, GREY, PALE = A(0.66, 0.66, 0.645), A(0.50, 0.505, 0.50), A(0.33, 0.328, 0.322), A(0.45, 0.45, 0.442)      # (a gray without any blue: the painted look and the sky add that)
BILL, RED, PINK, NAIL, MOUTH = A(0.78, 0.47, 0.045), A(0.62, 0.050, 0.022), A(0.66, 0.31, 0.28), A(0.045, 0.040, 0.040), A(0.60, 0.17, 0.11)
Y_DARK, Y_MID, Y_LIGHT, Y_BILL, Y_FOOT = A(0.170, 0.135, 0.105), A(0.265, 0.220, 0.178), A(0.52, 0.47, 0.41), A(0.028, 0.025, 0.026), A(0.38, 0.20, 0.175)


class Look:
    LEG = (0.0205, 0.0130, 0.0066, 0.0041)
    CUFF, NAPE = 0.013, -0.024
    FACES = (4200, 4600)
    COVER = (0.088, 0.045)
    CHORD = (0.09, 0.075, 0.05)
    FRONT = ((0.02, 0.07, 0.160, 0.225, 0.298, 0.350, 0.394), (0.096, 0.098, 0.086, 0.094, 0.116, 0.110, 0.092))
    THICK = (0.023, 0.018, 0.0125, 0.0045)
    WIDE, POINT, TAIL_WIDE = (0.040, 0.038, 0.027, 0.046), 0.75, 0.043
    MELT = 0.009                                        # m: head and neck are one surface, melted together so far about the join
    ROUGH = (0.78, 0.34, 0.55, 0.06, 0.40)

    # ------------------------------------------------------------ shapes
    def trunk(self):
        f = S.Field((-0.10, -0.20, -0.105), (0.10, 0.22, 0.12), 0.0018)
        f.ball((0, 0.030, -0.012), (0.056, 0.092, 0.060), 0.012, S.turn("X", 7))
        f.ball((0, -0.050, -0.002), (0.049, 0.092, 0.046), 0.045)
        f.ball((0, -0.108, 0.008), (0.030, 0.062, 0.022), 0.045)
        f.limb((0, 0.055, 0.032), (0, -0.085, 0.019), 0.023, 0.017, 0.03)
        for s in (-1, 1):
            f.ball((0.032 * s, 0.048, 0.020), (0.022, 0.054, 0.022), 0.03)
        f.limb((0, 0.070, 0.004), (0, 0.108, 0.026), 0.047, 0.037, 0.03)
        f.limb((0, 0.108, 0.026), (0, 0.142, 0.046), 0.037, 0.0295, 0.025)
        f.limb((0, 0.142, 0.046), (0, 0.168, 0.057), 0.0295, 0.0235, 0.02)
        return f

    def skull(self):
        """Mild and round, the bill deepest near its end."""
        f = S.Field((-0.042, -0.034, -0.062), (0.042, 0.104, 0.038), 0.00085)
        f.ball((0, 0.004, 0.0030), (0.0225, 0.0300, 0.0232), 0.01)
        f.ball((0, 0.022, 0.0030), (0.0175, 0.0230, 0.0168), 0.014)
        f.ball((0, 0.021, -0.0060), (0.0150, 0.0210, 0.0110), 0.012)
        f.limb((0, -0.002, -0.004), (0, -0.024, -0.009), 0.0215, 0.0235, 0.02)
        for s in (-1, 1):
            e = EYE * (s, 1, 1)
            f.ball(e + (0.0025 * s, 0.001, 0), (0.0045, 0.0064, 0.0050), 0.004, cut=True)
            f.ball(e - (0.0046 * s, 0, 0), 0.0052, 0.003)
            f.path([(0.0160 * s, 0.013, 0.0118), (0.0160 * s, 0.021, 0.0122), (0.0140 * s, 0.029, 0.0098)], [0.0018, 0.0020, 0.0014], 0.005)
        line = [(0.036, 0.0004, 0.0094, 0.0072), (0.048, 0.0010, 0.0088, 0.0060), (0.060, 0.0010, 0.0082, 0.0050), (0.071, 0.0002, 0.0076, 0.0044), (0.080, -0.0018, 0.0060, 0.0036),
                (0.0870, -0.0052, 0.0036, 0.0024), (0.0905, -0.0088, 0.0018, 0.0014), (0.0915, -0.0112, 0.0007, 0.0006)]
        for a, b in zip(line, line[1:]):
            for t in np.linspace(0, 1, 4, endpoint=False):
                y, z, h, w = (np.array(a) + (np.array(b) - a) * t)
                f.ball((0, y, z), (w, max(h * 0.75, 0.001), h), 0.004)
        for s in (-1, 1):
            f.ball((0.0052 * s, 0.056, 0.0028), (0.0014, 0.0052, 0.0011), 0.0012, S.turn("X", -6), cut=True)                          # nostril, a slit
        f.ball((0, 0.064, -0.0135), (0.0052, 0.030, 0.0072), 0.002, cut=True)
        return f

    def lower(self):
        f = S.Field((-0.015, 0.010, -0.024), (0.015, 0.094, 0.002), 0.0008)
        for y, z, h, w in ((0.024, -0.0102, 0.0050, 0.0090), (0.036, -0.0100, 0.0046, 0.0074), (0.048, -0.0100, 0.0042, 0.0058), (0.060, -0.0104, 0.0046, 0.0046), (0.069, -0.0110, 0.0050, 0.0040), (0.077, -0.0106, 0.0036, 0.0030), (0.083, -0.0102, 0.0018, 0.0016)):
            f.ball((0, y, z), (w, 0.0080, h), 0.004)
        f.ball((0, 0.054, -0.0056), (0.0036, 0.024, 0.0020), 0.002, cut=True)
        return f

    # ------------------------------------------------------------ colours
    def _brown(self, p, rng, scale=130):
        """A young one's: each feather mid-brown and edged with buff, in no order."""
        m = np.clip(0.5 + 1.1 * fuzz(p, scale, 3.0) + 0.6 * fuzz(p, scale * 0.4, 7.0), 0, 1)[:, None]
        return m

    def coat(self, p, n, kind, rng, smooth_=False):
        x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]
        if kind == "young":
            m = self._brown(p, rng)
            pale = ramp(0.10, 0.17, y)[:, None] * 0.4 + ramp(-0.10, -0.14, y)[:, None] * 0.35
            c = mix(mix(Y_MID, Y_DARK, 0.30), Y_LIGHT, 0.15 + 0.50 * m)
            return mix(c, Y_LIGHT, pale), mix(c, Y_LIGHT, 0.2 + pale)
        back = (ramp(0.024, 0.032, z + 0.10 * np.clip(y - 0.03, 0, 1)) * ramp(0.086, 0.076, y) * ramp(-0.105, -0.092, y))[:, None]
        under = (ramp(-0.2, -0.9, n[:, 2]) if n is not None else np.zeros(len(p)))[:, None]
        w = mix(WHITE, SHADE, 0.30 * under)
        return mix(w, GREY, back), mix(w, GREY, back)

    def wing(self, s, row, top, kind, rng):
        N = len(s)
        v = rng.uniform(0.96, 1.04, N)[:, None]
        if kind == "young":
            m = rng.uniform(0, 1, N)[:, None]
            c = mix(Y_DARK, Y_MID, 0.4 + 0.5 * m) if top else mix(Y_MID, Y_LIGHT, 0.25 + 0.2 * m)
            return c * v, mix(c, Y_LIGHT, 0.75 if top else 0.35) * v
        g = GREY if top else WHITE * 0.90
        end = np.full((N, 1), 0.10)
        return np.tile(g, (N, 1)) * v, mix(np.tile(g, (N, 1)), WHITE, end) * v

    def quill_tint(self, n, kind):
        first, i = n[0], int(n[1:])
        if kind == "young":
            return lambda t, x, top: mix(mix(Y_DARK, Y_MID, 0.45 if top else 0.9), Y_LIGHT, 0.65 * (t > 0.95) + 0.25 * (abs(x) > 0.9))
        if first != "P":                                                          # grey with a broad white end: a white line down the back of the wing
            return lambda t, x, top: mix(GREY if top else PALE * 1.1, WHITE, float(ramp(0.78, 0.84, np.array(t))))
        dark = GREY * (0.90 - 0.012 * i)

        def tint(t, x, top):
            c = dark if top else mix(PALE, WHITE, 0.25)
            c = mix(c, WHITE, float(ramp(0.955, 0.975, np.array(t))))                    # white at the very end, and on the longest a white spot before it
            if i >= 9:
                c = mix(c, WHITE, float(ramp(0.74, 0.78, np.array(t)) * ramp(0.90, 0.87, np.array(t))))
            return c
        return tint

    def tail_tint(self, i, kind):
        if kind == "young":
            return lambda t, x, top: mix(mix(Y_MID, Y_DARK, 0.5), Y_LIGHT, 0.5 * (t > 0.95))
        return lambda t, x, top: WHITE * (1.0 if top else 0.94)

    def face(self, h, n, kind):
        x, y, z = np.abs(h[:, 0]), h[:, 1], h[:, 2]
        bill = ramp(0.0345, 0.0372, y + 0.35 * np.clip(-z - 0.001, 0, 0.02) - 0.5 * np.clip(z - 0.004, 0, 0.02))
        e = np.sqrt(((h - EYE * np.stack([np.sign(h[:, 0]), np.ones(len(h)), np.ones(len(h))], 1)) ** 2 * (0.6, 1, 1)).sum(1))
        gape = ramp(0.0026, 0.0014, np.abs(z + 0.0066)) * ramp(0.026, 0.030, y) * (x > 0.005)
        slit = ramp(0.0020, 0.0008, np.abs(z - 0.0028 + 0.1 * (y - 0.056))) * ramp(0.0062, 0.0045, np.abs(y - 0.056)) * (x > 0.002)
        if kind == "young":
            m = self._brown(h, None, 260)
            c, horn, ring = mix(Y_MID, Y_LIGHT, 0.25 + 0.45 * m), np.tile(Y_BILL, (len(h), 1)), Y_DARK
            horn = mix(horn, A(0.30, 0.17, 0.14), (0.7 * ramp(0.054, 0.040, y))[:, None])                     # paler and pinkish at its root
        else:
            c, horn, ring = np.tile(WHITE, (len(h), 1)), BILL * (0.95 + 0.10 * fuzz(h, 260)[:, None]), A(0.52, 0.25, 0.24)
            horn = mix(horn, BILL * A(0.86, 0.92, 1.8), ramp(0.078, 0.088, y)[:, None])
        c = mix(c, ring, (ramp(0.0084, 0.0064, e) * 0.9)[:, None])
        c = mix(mix(c, horn, bill[:, None]), horn * 0.55, (0.7 * gape)[:, None])
        c = mix(c, NAIL * 1.4, (slit * bill)[:, None])
        return mix(c, MOUTH, ((n[:, 2] < -0.6) * (y > 0.040) * (x < 0.0045) * (z > -0.010))[:, None] * 0.9), bill

    def chin(self, h, n, kind):
        y, z = h[:, 1], h[:, 2]
        bill = ramp(0.031, 0.034, y)
        if kind == "young":
            c = mix(np.tile(mix(Y_MID, Y_LIGHT, 0.45), (len(h), 1)), Y_BILL, bill[:, None])
        else:
            spot = ramp(0.0068, 0.0052, np.sqrt((y - 0.0685) ** 2 + ((z + 0.0132) * 1.2) ** 2))                       # the red spot its chicks peck at
            c = mix(mix(np.tile(WHITE, (len(h), 1)), BILL, bill[:, None]), RED, spot[:, None])
        return np.where(((n[:, 2] > 0.4) & (np.abs(h[:, 0]) < 0.0042))[:, None], MOUTH, c), bill

    def beak(self, kind):
        return HORN if kind == "adult" else CLAWS

    def leg_mat(self, kind):
        return SKIN

    def foot(self, kind):
        return (PINK if kind == "adult" else Y_FOOT), NAIL

    def eye(self, kind):
        return EYE - (0.0026, 0, 0), EYE_R, (A(0.004, 0.004, 0.005), A(0.050, 0.032, 0.022), A(0.30, 0.14, 0.13) if kind == "adult" else Y_DARK * 0.6)

    # ------------------------------------------------------------ what's laid on the body
    def feathers(self, P, F, f, kind, rng):
        if kind == "young":                                                           # scaly with buff edges; a grown one is all smooth
            q = birds.scatter(P, F, lambda p: np.interp(p[:, 1], (0.0, 0.12), (0.0125, 0.0095)), lambda p: (p[:, 1] > -0.14) & (p[:, 1] < 0.125), rng)
            w = np.interp(q[:, 1], (0.0, 0.12), (0.0125, 0.0095))
            yield q, f.slope(q).astype(float), np.stack([0.2 * q[:, 0] / 0.05, np.full(len(q), -1.0), np.full(len(q), -0.3)], 1) + rng.normal(0, 0.07, (len(q), 3)), w * 2.4, w * 1.5, 0.004, 0.2, self.coat(q, None, kind, rng)

    def leg_feathers(self, P, F, f, kind, cuff, rng):
        return None

    def face_feathers(self, h, F, f, kind, rng):
        return ()

    def over(self, kind, rng):
        for row in range(3):                                                          # the scapulars, long and white-ended at the back: over the wing's root, spread or shut
            t = np.linspace(0, 1, 6 - row)
            q = np.stack([0.020 + 0.012 * row + 0.004 * t, 0.080 - 0.008 * row - 0.105 * t, 0.0555 - 0.007 * row - 0.018 * t ** 2 - 0.004 * (1 - t)], 1)
            aim = np.stack([(0.10 + 0.07 * row) * np.ones(len(t)), np.full(len(t), -1.0), -0.08 - 0.13 * t], 1) + rng.normal(0, 0.02, (len(t), 3))
            if kind == "young":
                a, b = mix(Y_DARK, Y_MID, rng.uniform(0.2, 0.9, (len(t), 1))), np.tile(Y_LIGHT, (len(t), 1))
            else:
                a, b = np.tile(GREY, (len(t), 1)), mix(GREY, WHITE, (0.9 * (t > 0.75))[:, None])
            yield q, unit(np.stack([(0.35 + 0.25 * row) * np.ones(len(t)), 0.05 - 0.2 * t, np.ones(len(t))], 1)), aim, 0.044 + 0.022 * t, np.full(len(t), 0.030), (a, b), "trunk"
        for top in (True, False):
            for y0, long in ((-0.092, 0.066), (-0.112, 0.072)):
                t = np.linspace(0.1, 1, 4)
                q = np.stack([0.019 * t, y0 + 0.012 * t, (0.0245 if top else -0.0115) - (0.006 if top else -0.003) * t ** 2], 1)
                aim = np.stack([0.24 * t, np.full(4, -1.0), np.full(4, -0.10 if top else 0.16)], 1)
                a = np.tile(WHITE * 0.98, (4, 1)) if kind == "adult" else mix(Y_MID, Y_LIGHT, rng.uniform(0.3, 0.8, (4, 1)))
                yield q, unit(np.stack([0.5 * t, np.full(4, -0.12), np.full(4, 1.0 if top else -1.0)], 1)), aim, np.full(4, long), np.full(4, 0.024), (a, a), "tail"


class Moves(M.Poser):
    """A gull's own: level on its legs, at home on the water, and never short of something to say."""
    own, high, tailed = 11, 64, 0
    ALOFT = ("flap", "soar")
    SPEEDS = {"walk": 0.50, "flap": 11.5, "soar": 10.5}
    GAIT = dict(v=0.50, T=0.60, down=0.60, lift=0.028, sway=0.009, nod=2)
    BEAT = dict(up=31, high=8, flex=0.50, wrist=20, fingers=12)
    GLIDE = dict(up=13, elbow=-7, wrist=-9, flex=0.10, fingers=4, sweep=4, tail=1.6)            # raised at the elbow and drooped from the wrist: a gull's own shape
    EVERY = 10

    def call(self, u):
        """The long call: the head bowed to its breast, then flung up, and a run of loud notes, each shaking it."""
        low = smooth(0.03, 0.12, u) * (1 - smooth(0.20, 0.30, u))
        up = smooth(0.22, 0.34, u) * (1 - smooth(0.84, 0.95, u))
        notes = smooth(0.06, 0.09, u) * (1 - smooth(0.82, 0.87, u))
        k = max(0, sin(u * 13)) ** 0.6 * notes
        out, P = self.stood(self.own + 8 * low + 5 * up + 1.5 * k, (0, 0.004 * low, -0.004 * low))
        self.shut(out, 0.05 * up + 0.03 * k)
        self.tail(out, 0.4 + 0.3 * k, pitch=-4 * k)
        self.neck(out, out["pelvis"], up=self.high - 40 * low + 4 * up, look=-52 * low + 34 * up + 7 * k)
        out["jaw"] = rot(X, -notes * (8 + 20 * k))
        return out, P

    def rest(self, u):
        """Hunched against the wind, neck drawn in, one eye on things."""
        br = sin(u * 4)
        yaw, look, tip = self.glances(u, ((0.22, 24, -4, 0), (0.40, -10, 0, 0), (0.62, -40, -3, 0), (0.84, 0, 0, 0)))
        out, P = self.stood(self.own - 2 + 0.7 * br, (0, 0, -0.014 + 0.001 * br), lean=0)
        self.shut(out, 0.004 + 0.003 * br)
        self.tail(out, 0.3, pitch=2)
        self._drawn_in(out, yaw, look, tip)
        return out, P

    def _drawn_in(self, out, yaw=0, look=0, tip=0, k=1.0):
        """The neck folded back into an S, so the head sits on the shoulders."""
        body = out["pelvis"]
        a, b, c = rot(X, 78 * k), rot(X, 92 * k), rot(X, 34 * k)
        out["neck1"], out["neck2"], out["neck3"] = a, a.inverted() @ b, b.inverted() @ c
        out["head"] = c.inverted() @ body.inverted() @ (rot(Z, yaw) @ rot(X, look) @ rot(M.Y, tip)) @ rot(X, self.sp.face)

    def floats(self, u, pitch=3.0, z=0.0, paddle=1.0):
        out, P = {"pelvis": rot(X, pitch) @ rot(M.Y, 1.5 * sin(u))}, Vector((0, 0, self.sp.afloat + z))
        self.afloat(out, u * 4, paddle)
        self.shut(out, 0.004)
        self.tail(out, 0.3, pitch=-9)
        return out, P

    def float(self, u):
        out, P = self.floats(u, 3 + 1.2 * sin(2 * u), 0.002 * sin(2 * u))
        yaw, look, tip = self.glances(u, ((0.12, 30, 0, 0), (0.34, -20, -6, 0), (0.52, -52, 0, 0), (0.70, 12, 3, 0), (0.88, 0, 0, 0)))
        self.neck(out, out["pelvis"], up=self.high - 4, look=look, yaw=yaw)
        return out, P

    def dip(self, u):
        """At something on the water: twice down with the bill, and a shake of the head."""
        k = u / 0.33 % 1.0 if u < 0.66 else 0.0
        down = smooth(0.10, 0.34, k) * (1 - smooth(0.46, 0.80, k))
        shake = smooth(0.70, 0.73, u) * (1 - smooth(0.84, 0.90, u))
        out, P = self.floats(u, 3 - 9 * down, -0.004 * down)
        self.neck(out, out["pelvis"], up=lerp(self.high - 4, -34, down), look=lerp(0, -66, down), yaw=22 * shake * sin(u * 26))
        out["jaw"] = rot(X, -12 * down)
        return out, P

    def ways(self):
        s, w = self.sp.sole, self.sp.afloat
        return {"takeoff": (M.path_takeoff, M.TAKEOFF, s), "land": (M.path_land, M.LAND, s), "rise": (M.path_rise, M.RISE, w), "settle": (M.path_settle, M.SETTLE, w)}

    def clips(self):
        yield "perch", 10 * FPS, self.perch
        yield "call", 4 * FPS, self.call
        yield "preen", 7 * FPS, self.preen
        yield "peck", 4 * FPS, self.peck
        yield "rest", 8 * FPS, self.rest
        yield "walk", round(self.GAIT["T"] * FPS), self.walk
        yield "float", 8 * FPS, self.float
        yield "dip", 3 * FPS, self.dip
        yield "takeoff", round(M.TAKEOFF * FPS), self.once(self.takeoff)
        yield "rise", round(M.RISE * FPS), self.once(self.rise)
        yield "flap", self.EVERY, self.flap                                         # 3 beats a second
        yield "soar", 6 * FPS, self.soar
        yield "land", round(M.LAND * FPS), self.once(self.land)
        yield "settle", round(M.SETTLE * FPS), self.once(self.settle)


if __name__ == "__main__":
    birds.make(GULL, Look(), Moves, ["adult", "young"])
