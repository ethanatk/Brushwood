"""A Steller sea lion, sculpted, rigged and colored: a bull and a cow on one skeleton; the cow smaller, with a bigger head, is the young one.

    blender -b --factory-startup -P blender/sealion.py    (add  -- clay  for pictures of the bare sculpt, -- look  for the finished animal,
                                                           -- pose  for its postures, -- film  for evenly timed strips, in $SEALION_PREVIEW;
                                                           with cow or bull, the names of views and clips, a coat's name, wet)

Writes assets/models/sealion.glb and sealion.json. Facing +Y here, which is -Z (three.js "forward") once exported.
Meshes, all on the same bones: "bull" and "cow" (hide, horn, eyes, whiskers) and "bullFar" and "cowFar" (few triangles, for afar).
The coat is COLOR_0, to be multiplied by one of `coats` and, wet, by `wet`; bare skin is nearly black, so both leave it so. How it moves: sealion_moves.py.

What makes it this animal: small ears that stick out; long bare fore flippers that hold up the chest, hind ones that turn forward under it (a
harbor seal has neither); a broad blunt face with hardly a forehead, small eyes set wide, and a pale coat, also when wet (a California
sea lion has a narrow dog's face, a high crown and goes nearly black). A bull is all neck and chest, in a mane of coarse hair.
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
import sealion_moves as M  # noqa: E402
import sculpt as S  # noqa: E402
from bigfoot import mix, ramp, shoot, stage, unit  # noqa: E402
from seal import Flipper, ball_patch  # noqa: E402

VOX = 0.0042
J = M.J
POLL = J["head"]
LOOK = M.LOOK
EYE_R = 0.0172
BODIES = ("cow", "bull")

FORE = Flipper(J["hand"], M.FORE_D, M.FORE_N, (-5, -1, 4, 10, 18), (0.440, 0.405, 0.340, 0.265, 0.185), 0.074)
HIND = Flipper(J["foot"], M.HIND_D, M.HIND_N, (-15, -6, 0, 6, 15), (0.310, 0.268, 0.256, 0.262, 0.300), 0.050)


class Shape:
    """One of the bodies: its trunk's sections as a table, and where things are on its head."""

    def __init__(self, body):
        self.body, self.sect, self.k = body, M.SECTS[body], np.array(M.HEADS[body])
        self.ys = np.linspace(self.sect[0][0], self.sect[-1][0], 500)
        self.r = np.array([[M.along(self.sect, y, i) for y in self.ys] for i in (1, 2, 3)])
        self.eye = np.array(M.EYES[body])
        self.er = EYE_R * (1.06 if body == "bull" else 1.0)

    def H(self, x, y, z):
        return POLL + np.array((x, y, z), dtype=float) * self.k

    def radii(self, y):
        return tuple(np.interp(y, self.ys, self.r[i]) for i in range(3))


# ---------------------------------------------------------------- the sculpt

def tufts(seed=5, n=768):
    """Coarse hair lying backward, as a table over (round the neck, along it): long narrow clumps, about -1..1."""
    rng = np.random.default_rng(seed)
    fa, fy = np.fft.fftfreq(n)[:, None] * n, np.fft.fftfreq(n)[None] * n
    out = 0
    for a, y, w in ((52, 5, 1.0), (95, 9, 0.6), (22, 3, 0.7)):                # clumps about that many round it, and along a table's length of 1.2 m
        g = np.fft.fft2(rng.normal(0, 1, (n, n))) * np.exp(-((np.hypot(fa / a, fy / y) - 0.8) / 0.45) ** 2)
        g = np.fft.ifft2(g).real
        out = out + w * g / g.std()
    return np.clip(out / out.std() / 2.2, -1, 1).astype(np.float32)


TUFTS = tufts()
MANE = (-0.12, 0.46, 0.93, 1.10)                                              # it begins, is full, thins out and ends, so far along him


def mane_at(x, y, z, c):
    """How shaggy it is at a point, and the clump there."""
    much = ramp(MANE[0], MANE[1], y) * ramp(MANE[3], MANE[2], y)
    a = np.arctan2(x, -(z - c)) / C.TAU % 1.0
    n = len(TUFTS)
    return much, TUFTS[(a * n).astype(int) % n, (np.clip(y / 1.2, 0, 0.999) * n).astype(int)]


def paddle(f, fl, thick, tip, k, short=0.985):
    """A flipper: its toes hardly show in the thick skin, and it ends in one long curve; short: how far out the skin between the toes comes."""
    for a, b in fl.toes:
        f.limb(a, b, thick, tip, k)
    for (a, b), (c, d) in zip(fl.toes, fl.toes[1:]):
        for u in (0.2, 0.4, 0.6, 0.8):
            e = b + (d - b) * u
            s = a + (c - a) * u
            f.limb(s, s + (e - s) * (1 - (1 - short) * (1 - (2 * u - 1) ** 2)), thick * 0.95, tip * 0.92, k)


def body(sh):
    f = S.Field((-0.84, -1.30, -0.46), (0.84, 1.36, 0.76), VOX)
    y0, y1 = sh.ys[0], sh.ys[-1]

    def trunk(x, y, z):
        yy = np.clip(y, y0, y1)
        w, h, c = (np.interp(yy, sh.ys, sh.r[i]).astype(np.float32) for i in range(3))
        inside = np.sqrt(1 - 0.97 * np.clip((yy - 1.12) / 0.10, 0, 1) ** 2)                      # it ends, rounded, within the head
        w, h = w * inside, h * inside
        dz = z - c
        low = np.clip(-dz / h * 1.6, 0, 1)
        low = low * low * (3 - 2 * low)
        q = np.sqrt((x / w) ** 2 + (dz / h) ** 2)
        q4 = ((x / w) ** 4 * 0.9 + (dz / h) ** 4) ** 0.25                                       # rounder above, flatter below, where it lies on it
        g = q + (np.maximum(q4, q * 0.86) - q) * 0.35 * low
        d = (g - 1) * np.minimum(w, h)
        if sh.body == "bull":
            much, clump = mane_at(x, yy, z, c)
            d = d - 0.0070 * much * clump - 0.005 * much
        past = np.maximum(np.maximum(y0 - y, y - y1), 0)
        return np.where(past > 0, np.sqrt(np.maximum(d, 0) ** 2 + past ** 2), d).astype(np.float32)
    f._blend((-0.42, y0, -0.06), (0.42, y1, 0.74), trunk, 0.03, False)
    big = 1.20 if sh.body == "bull" else 1.0
    for s in (-1, 1):
        P = lambda *p: np.array((p[0] * s, p[1], p[2]))  # noqa: E731
        if sh.body == "cow":
            f.ball(P(0.165, 0.330, 0.235), (0.095, 0.150, 0.130), 0.10)                         # shoulder
        f.limb(P(*J["arm"]), P(*J["elbow"]), 0.100 * big, 0.080 * big, 0.10)
        f.limb(P(*J["elbow"]), P(*J["hand"]), 0.082 * big, 0.050 * big, 0.065)
        f.limb(P(0.318, 0.215, -0.085), P(0.400, 0.210, -0.180), 0.026, 0.020, 0.05)             # the skin behind the wrist, running into the trailing edge
        f.limb(P(*J["leg"]), P(*J["knee"]), 0.080, 0.056, 0.12)
        f.limb(P(*J["knee"]), P(*J["foot"]), 0.060, 0.038, 0.09)
    for fl in (FORE, FORE.flip()):
        paddle(f, fl, 0.0250 * big ** 0.6, 0.0090, 0.024)
        a, b = fl.toes[0]
        f.limb(a, a + (b - a) * 0.90, 0.0290, 0.0110, 0.024)                                    # its thick leading edge
    for fl in (HIND, HIND.flip()):
        paddle(f, fl, 0.0185, 0.0085, 0.018, 0.92)
    f.limb(J["tail"], J["tailTip"], 0.030, 0.013, 0.03)
    head(f, sh)
    return f


def head(f, sh):
    k, km = sh.k, float(np.prod(sh.k) ** (1 / 3))
    H = sh.H
    B = lambda c, r, m=0.03, turn=None, cut=False: f.ball(H(*c), np.array(r) * k, m * km, turn, cut=cut)  # noqa: E731
    L = lambda a, b, ra, rb, m=0.02, cut=False: f.limb(H(*a), H(*b), ra * km, rb * km, m * km, cut=cut)  # noqa: E731
    B((0, 0.020, 0.008), (0.110, 0.150, 0.108), 0.10)                                           # braincase: broad and flat, hardly higher than the neck
    B((0, 0.110, -0.016), (0.102, 0.110, 0.076), 0.06)                                          # cheeks
    B((0, 0.120, 0.034), (0.076, 0.095, 0.042), 0.06)                                           # the low brow, running straight on into
    L((0, 0.110, 0.026), (0, 0.256, 0.006), 0.0520, 0.0370, 0.05)                               # the bridge
    L((0, 0.120, -0.014), (0, 0.240, -0.018), 0.0760, 0.0500, 0.05)                             # the thick muzzle, nearly as wide in front
    L((0, 0.080, -0.050), (0, 0.222, -0.058), 0.0500, 0.0310, 0.035)                            # jaw
    B((0, 0.238, -0.060), (0.036, 0.034, 0.022), 0.02)                                          # chin
    B((0, 0.280, 0.0050), (0.0320, 0.0190, 0.0220), 0.020)                                      # nose
    for s in (-1, 1):
        B((0.026 * s, 0.246, -0.020), (0.035, 0.048, 0.029), 0.035, S.turn("Z", 12 * s))        # the whisker pads
        L((0.050 * s, 0.200, 0.036), (0.080 * s, 0.140, 0.050), 0.0080, 0.0110, 0.025)          # a heavy brow over the eye
    # what follows is set on the surface as it has come out
    out = snap(f, sh.eye) - sh.eye
    print(f"{sh.body}: the eye's middle is {float(-f.at(sh.eye[None])[0]) * 1000:.1f} mm under the skin; nearest skin {np.round(out, 4)}")
    skin = lambda p, deep=0.0: snap(f, p) - f.slope(snap(f, p)[None])[0] * deep  # noqa: E731
    for s in (-1, 1):
        e, l = sh.eye * (s, 1, 1), LOOK * (s, 1, 1)
        f.ball(e, (sh.er + 0.0060,) * 3, 0.016 * km)
        f.ball(e + l * 0.0130, (0.0160, 0.0160, 0.0128), 0.0050, None, cut=True)
        f.limb(e + (-0.002 * s, 0.0150, -0.0035), e + (-0.0090 * s, 0.0260, -0.0090), 0.0034, 0.0016, 0.004, cut=True)          # its inner corner
        n = [skin(H(*q)) for q in ((0.0060 * s, 0.31, -0.0050), (0.0140 * s, 0.31, 0.0040), (0.0235 * s, 0.30, 0.0100))]
        f.path(n, (0.0046 * km, 0.0062 * km, 0.0034 * km), 0.005, cut=True)                     # nostrils
        a = skin(H(0.115 * s, 0.045, 0.022), 0.004)                                             # the ear: a small rolled leaf, pointing back and a little down
        d = unit(np.array((0.62 * s, -0.78, -0.16)))
        ln = 0.056 * km ** 0.5
        f.limb(a, a + d * ln * 0.55, 0.0085, 0.0112, 0.010)
        f.limb(a + d * ln * 0.55, a + d * ln, 0.0112, 0.0050, 0.006)
        o = np.array((0.0040 * s, 0.0080, -0.0040))
        f.limb(a + d * ln * 0.25 + o, a + d * ln * 0.80 + o, 0.0052, 0.0040, 0.004, cut=True)
    lips = np.array([[np.interp(t, np.linspace(0, 1, len(LIPS)), LIPS[:, i]) for i in range(3)] for t in np.linspace(0, 1, 26)])
    ends = [skin(H(*q)) for q in lips]
    for i, a in enumerate(ends):                                                                # the mouth, cut right through from side to side, a little open
        r = np.interp(i, (0, 21, 25), (0.0056, 0.0056, 0.0036))
        a = a + (0.006 if i < 22 else 0.0, 0, 0)
        f.limb(a, a * (-1, 1, 1), r, r, 0.0045, cut=True)
    f.limb(ends[0], ends[0] + (0, 0.03, 0), 0.0056, 0.0056, 0.0045, cut=True)
    f.limb(skin(H(0, 0.32, -0.010)), skin(H(0, 0.31, -0.036)), 0.0022, 0.0022, 0.006, cut=True)   # the groove below the nose


LIPS = np.array([(0.001, 0.310, -0.0430), (0.0220, 0.300, -0.0450), (0.0480, 0.265, -0.0480), (0.0750, 0.215, -0.0460), (0.0900, 0.170, -0.0390), (0.0980, 0.146, -0.0320)])


def snap(f, p):
    """The nearest place on the surface, or close to it."""
    p = np.array(p, dtype=float)
    for _ in range(8):
        p = p - f.slope(p[None])[0] * float(f.at(p[None])[0]) * 0.9
    return p


def thin(ob, faces, c, grow=2.0, near=0.24):
    """Fewer triangles, but plenty in the face (as in seal.py)."""
    def put(P):
        ob.data.vertices.foreach_set("co", P.astype(np.float32).ravel())
        ob.data.update()
    P = S.points(ob).astype(float)
    r = np.linalg.norm(P - c, axis=1, keepdims=True)
    put(c + (P - c) * np.where(r < near, 1 + grow, 1 + grow * near / np.maximum(r, near)))
    ob.data.calc_loop_triangles()
    have = len(ob.data.loop_triangles)
    mod = ob.modifiers.new("thin", "DECIMATE")
    mod.ratio = faces / have
    out = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    ob.modifiers.clear()
    ob.data = out
    out.validate()
    P = S.points(ob).astype(float)
    r = np.linalg.norm(P - c, axis=1, keepdims=True)
    put(c + (P - c) * np.where(r < near * (1 + grow), 1 / (1 + grow), 1 - grow * near / np.maximum(r, 1e-6)))
    out.calc_loop_triangles()
    print(f"{have} → {len(out.loop_triangles)} triangles")


# ---------------------------------------------------------------- the coat

BACK, SIDE, UNDER = (0.545, 0.405, 0.245), (0.495, 0.352, 0.202), (0.285, 0.182, 0.104)         # buff above, tawny, browner on the chest and belly
BARE = (0.034, 0.029, 0.027)
# what COLOR_0 is multiplied by, for one animal or another
COATS = {"buff": (1.0, 1.0, 1.0), "blond": (1.10, 1.13, 1.20), "tawny": (0.82, 0.76, 0.70), "russet": (0.70, 0.55, 0.45), "young": (0.52, 0.45, 0.42)}
WEARS = {"bull": ("tawny", "buff", "russet"), "cow": ("buff", "blond", "tawny"), "young": ("young",)}
WET = (0.72, 0.72, 0.74)
# For whoever has them live on the island (m for one of size 1, degrees): the ground they can lie on, as the trunk only tilts as a whole; how near each other, middle to middle, side by side and in a
# line, and how near two bulls; how much they can turn their heads. First guesses by eye, none found written down; the slopes have only been tried on the design page's ramp.
LIES = {"slope": 18, "climbs": 30, "tilt": 10, "bump": 0.10, "room": [3.0, 1.2], "apart": {"side": 1.2, "line": 2.0, "bulls": 3.2}, "highest": 4.0, "lowest": 0.5, "looks": 1.0}
INKS = ["#15110d", "#2b2019", "#463424", "#64492f", "#85633f", "#a67f52", "#c29c6b", "#d8b98a", "#ead5ae", "#f5ead0", "#3a3330", "#6b5d4e", "#8f8270", "#b5a892"]     # for the Painted look: the deer's and the seal's turned tawny khaki


def fractal(P, scale, seed, oct=3):
    return np.array([noise.fractal(Vector(v), 1.0, 2.0, oct) for v in np.asarray(P) * scale + seed * 7.3])


def limbs(P):
    """The point on the right side; how it lies to the fore and the hind flipper; how far it is from each limb's bones."""
    q = np.array(P, dtype=float)
    q[:, 0] = np.abs(q[:, 0])

    def dist(a, b):
        ab = b - a
        t = np.clip((q - a) @ ab / (ab @ ab), 0, 1)
        return np.linalg.norm(q - a - ab * t[:, None], axis=1), t
    a, b = FORE.local(q), HIND.local(q)
    fore = ramp(-0.040, 0.030, a[:, 1]) * (np.abs(a[:, 2]) < 0.075) * (np.abs(a[:, 0] - 0.04) < 0.22) * (q[:, 2] < 0.02)
    hind = ramp(-0.030, 0.030, b[:, 1]) * (np.abs(b[:, 2]) < 0.060) * (np.abs(b[:, 0]) < 0.17) * (q[:, 0] > 0.12)
    return q, a, b, fore, hind, dist


def coat(P, n, f, sh):
    """COLOR_0: buff to tawny, browner below; bare black flippers and nose; the shade in its folds; the inside of the mouth."""
    y, z = P[:, 1], P[:, 2]
    w, h, c = sh.radii(y)
    up = (z - c) / np.maximum(h, 0.05)
    broad, small = fractal(P, 3.2, 1), fractal(P, 26, 2, 2)
    back, side, under = (np.array(v) for v in (BACK, SIDE, UNDER))
    img = mix(side, back, ramp(-0.05, 0.9, up + 0.35 * broad)[:, None])
    img = mix(img, under, (0.85 * ramp(0.10, -0.85, up + 0.30 * broad))[:, None])
    rear = ramp(-0.55, -0.95, y)
    img = mix(img, mix(side, under, 0.45), (0.6 * rear)[:, None])                                # browner toward the hind flippers
    img = img * (1 + 0.16 * broad + 0.10 * small)[:, None]
    if sh.body == "bull":
        much, clump = mane_at(P[:, 0], y, z, c)
        img = img * (1 + 0.17 * much * clump)[:, None]
        img = mix(img, np.array(under) * 0.9, (0.45 * ramp(0.05, -0.5, up) * ramp(0.2, 0.5, y) * ramp(1.0, 0.8, y))[:, None])
    k = (P - POLL) / sh.k
    x, ky, kz = np.abs(k[:, 0]), k[:, 1], k[:, 2]
    face = ramp(0.09, 0.17, ky)
    img = mix(img, mix(side, under, 0.35), (0.45 * face * ramp(-0.03, 0.02, kz))[:, None])       # the face a little darker above,
    img = mix(img, back * 0.95, (0.6 * ramp(0.19, 0.235, ky) * ramp(0.004, -0.012, kz) * ramp(-0.075, -0.05, kz))[:, None])    # the whisker pads pale
    on = lambda img, col, m: mix(img, np.array(col, dtype=float), np.clip(m, 0, 1)[:, None])  # noqa: E731
    e = np.linalg.norm(np.stack([np.abs(P[:, 0]), y, z], axis=1) - sh.eye, axis=1)
    img = on(img, under * 0.6, 0.75 * ramp(0.046, 0.024, e))
    for row, (dz, m) in enumerate(((-0.012, 4), (-0.021, 5), (-0.030, 4))):                      # the whiskers' dark roots
        for i in range(m):
            q = np.array((0.030 + 0.0075 * i, 0.284 - 0.0145 * i, dz))
            img = on(img, (0.05, 0.035, 0.025), 0.45 * ramp(0.0075, 0.003, np.linalg.norm(np.stack([x, ky, kz], axis=1) - q, axis=1)))
    ear = np.linalg.norm(np.stack([x - 0.128, ky - 0.018, kz - 0.016], axis=1), axis=1)
    img = on(img, under * 0.75, 0.5 * ramp(0.045, 0.02, ear))
    q, a, b, fore, hind, dist = limbs(P)
    rag = 0.028 * small + 0.020 * broad
    img = on(img, under * 0.62, 0.85 * ramp(-0.17, -0.03, a[:, 1] + rag) * (dist(J["elbow"], J["hand"])[0] < 0.12))              # hair thins out down the forearm,
    img = on(img, BARE, ramp(-0.035, 0.050, a[:, 1] + rag) * (fore > 0))                          # and the flippers are bare
    img = on(img, under * 0.62, 0.85 * ramp(-0.12, -0.01, b[:, 1] + rag) * (dist(J["knee"], J["foot"])[0] < 0.10))
    img = on(img, BARE, ramp(-0.020, 0.050, b[:, 1] + rag) * (hind > 0))
    img = on(img, (0.022, 0.020, 0.020), ramp(0.281, 0.289, ky) * ramp(-0.024, -0.014, kz) * ramp(0.036, 0.029, x))             # nose
    ao = f.openness(P, n, (0.008, 0.02, 0.05, 0.11))
    img = img * (0.50 + 0.50 * ao)[:, None]
    # inside the mouth: whatever faces the slit from within the lips
    lx, lz = np.interp(ky, LIPS[::-1, 1], LIPS[::-1, 0]), np.interp(ky, LIPS[::-1, 1], LIPS[::-1, 2])
    inner = (np.abs(kz - lz) < 0.012) * ramp(0.004, -0.004, x - lx) * ramp(0.140, 0.150, ky) * (np.abs(n[:, 2]) > 0.6)
    img = on(img, (0.230, 0.085, 0.080), inner)
    img = on(img, (0.050, 0.030, 0.026), (np.abs(kz - lz) < 0.010) * ramp(0.140, 0.150, ky) * (1 - inner) * ramp(0.95, 0.75, ao) * 0.8)       # the lips' dark edge
    return np.clip(img, 0.004, 1)


# ---------------------------------------------------------------- eyes, lids, whiskers, teeth

def eye(s, sh):
    """Dark brown, with the sky in it."""
    def colour(deg, b):
        turn_ = (b / C.TAU if s > 0 else (0.5 - b / C.TAU) % 1)
        if deg in (24, 36) and 0.10 < turn_ < 0.24:
            return 0.55, 0.62, 0.68
        return (0.003, 0.003, 0.004) if deg <= 24 else (0.030, 0.015, 0.008) if deg <= 48 else (0.012, 0.008, 0.006)
    m = np.array((s, 1, 1))
    return ball_patch(sh.eye * m, sh.er, unit(LOOK * m), (0, 12, 24, 36, 50, 70, 95), 16, colour)


def lid(s, sh, hue):
    """A cup over the ball, tucked up under the brow till its bone turns it down (as in seal.py)."""
    m = np.array((s, 1, 1))
    c, look = sh.eye * m, LOOK * m
    P, F, N, _ = ball_patch(c, sh.er + 0.0042, look, (0, 10, 20, 30, 40, 50, 60), 18, lambda deg, b: (1.0,) * 3)
    d = unit(P - c)
    high = np.degrees(np.arcsin(np.clip(d[:, 2], -1, 1)))
    Cc = mix(np.tile(hue * 0.86, (len(P), 1)), np.full(3, 0.02), ramp(9, 3, np.abs(high + 14))[:, None])
    q = np.array(M.lid_turn(s, -M.SHUT).to_matrix())
    return c + (P - c) @ q.T, F, N @ q.T, Cc


def whiskers(rng, sh):
    """Long, pale and stiff, swept back and down from the pads."""
    P, F, N, Cc = [], [], [], []
    for s in (-1, 1):
        for dz, m in ((-0.012, 4), (-0.021, 5), (-0.030, 4)):
            for i in range(m):
                a = snap(sh.f, sh.H((0.030 + 0.0075 * i) * s, 0.284 - 0.0145 * i, dz))
                d = unit(np.array((s * rng.uniform(0.95, 1.1), 0.34 - 0.20 * i, dz * 9 + rng.uniform(-0.06, 0.10))))
                ln = (0.090 + 0.030 * i) * rng.uniform(0.85, 1.15) * float(sh.k[0])
                o = unit(np.cross(d, (0, 0.2, 1)))
                for across in (o, unit(np.cross(d, o))):                                       # two crossed blades, so it's never seen edge on
                    b = len(P)
                    for j in range(5):
                        t = j / 4
                        c = a + d * ln * t + np.array((0, -0.30, -0.62)) * ln * t * t * 0.55
                        for g in (-1, 1):
                            P.append(c + across * g * 0.0013 * (1 - 0.8 * t))
                            N.append(unit(np.array((s * 0.35, 0.35, 1))))
                            Cc.append(np.array((0.74, 0.68, 0.56)) * (0.7 + 0.3 * t))
                    for j in range(4):
                        k = b + j * 2
                        F.extend(((k, k + 1, k + 3), (k, k + 3, k + 2)))
    return np.array(P), np.array(F), np.array(N), np.array(Cc)


def cone(a, b, r, colour, m=6):
    d = unit(b - a)
    u = unit(np.cross(d, (0.3, 1, 0.1)))
    v = np.cross(d, u)
    ring = [u * math.cos(C.TAU * i / m) + v * math.sin(C.TAU * i / m) for i in range(m)]
    P = [a + q * r for q in ring] + [a + (b - a) * 0.55 + q * r * 0.72 for q in ring] + [b]
    N = ring + ring + [d]
    F = [t for i in range(m) for j in ((i + 1) % m,) for t in ((i, j, j + m), (i, j + m, i + m), (i + m, j + m, 2 * m))]
    return np.array(P), np.array(F), np.array(N), np.tile(np.array(colour, dtype=float), (len(P), 1))


def teeth(sh):
    """(what hangs on the head, what hangs on the jaw): the four big canines, a few behind them, and a tongue."""
    top, low = [], []
    ivory = (0.62, 0.52, 0.34)
    for s in (-1, 1):
        for x, y, up_, dn, r in ((0.026, 0.262, 0.030, 0.026, 0.0070), (0.042, 0.226, 0.014, 0.013, 0.0055), (0.050, 0.202, 0.013, 0.012, 0.0055), (0.058, 0.180, 0.011, 0.010, 0.0050)):
            z = np.interp(y, LIPS[::-1, 1], LIPS[::-1, 2])
            a = sh.H(x * s, y, z + 0.004)
            top.append(cone(a, a + (0, -0.004, -up_ * sh.k[2]), r * sh.k[0], ivory))
            a = sh.H((x - 0.002) * s, y + (0.012 if y > 0.25 else 0.010), z - 0.005)
            low.append(cone(a, a + (0, -0.003, dn * sh.k[2]), r * sh.k[0] * 0.95, ivory))
    P, F, N, Cc = ball_patch(np.zeros(3), 1.0, np.array((0, 0, 1.0)), (0, 30, 60, 90), 12, lambda deg, b: (0.330, 0.120, 0.110))
    low.append((sh.H(0, 0.205, -0.0520) + P * np.array((0.036, 0.052, 0.009)) * sh.k, F, N, Cc))
    return top, low


# ---------------------------------------------------------------- how the bones hold the hide

def weigh(P, names, sh, F=None):
    """The trunk by how far along it a point is, each bone running over into the next; the limbs by how near they are, the flippers by how far out."""
    ix = {n: i for i, n in enumerate(names)}
    W = np.zeros((len(P), len(names)))
    y = P[:, 1]
    line = M.LINE
    past = [np.ones(len(P))] + [ramp(b - w, b + w, y) for _, b, w in line[1:]] + [np.zeros(len(P))]
    for i, (n, _, _) in enumerate(line):
        W[:, ix[n]] = past[i] * (1 - past[i + 1])
    W /= W.sum(1, keepdims=True)

    def hold(name, m):
        nonlocal W
        W *= (1 - m)[:, None]
        W[:, ix[name]] += m
    w, h, c = sh.radii(y)
    low = ramp(0.0, -0.8, (P[:, 2] - c) / h)
    hold("throat", 0.55 * low * ramp(0.22, 0.42, y) * ramp(0.88, 0.70, y))
    hold("belly", 0.50 * low * ramp(-0.62, -0.40, y) * ramp(0.24, 0.05, y))
    hold("tail", ramp(-1.02, -1.09, y) * (np.abs(P[:, 0]) < 0.05))
    q, a, b, fore, hind, dist = limbs(P)
    big = 1.15 if sh.body == "bull" else 1.0
    da, _ = dist(J["arm"], J["elbow"])
    db, tb = dist(J["elbow"], J["hand"])
    dc, _ = dist(J["leg"], J["knee"])
    dd, td = dist(J["knee"], J["foot"])
    under = ramp(0.10, -0.02, q[:, 2])                                                           # the forearm proper, out from under the chest
    parts = [("arm", 0.80 * ramp(0.21 * big, 0.08 * big, da) * ramp(0.02, 0.12, q[:, 0])), ("elbow", np.maximum(ramp(0.13 * big, 0.075 * big, db) * ramp(0.10, 0.55, tb), under * ramp(0.17, 0.11, db) * ramp(0.05, 0.4, tb))),
             ("hand", fore), ("palm", ramp(M.PALM - 0.070, M.PALM + 0.080, a[:, 1]) * (fore > 0)),
             ("leg", 0.60 * ramp(0.17, 0.06, dc) * ramp(0.03, 0.11, q[:, 0])), ("knee", ramp(0.105, 0.055, dd) * ramp(0.05, 0.50, td) * ramp(0.06, 0.12, q[:, 0])),
             ("foot", hind), ("toes", ramp(M.TOES - 0.060, M.TOES + 0.070, b[:, 1]) * (hind > 0))]
    for sg, t in ((1, "R"), (-1, "L")):
        own = P[:, 0] * sg > 0
        for n, m in parts:
            hold(n + t, m * own)
    if F is not None:                                                                            # evened out over the skin, so that nothing creases where one takes over from another
        E = np.unique(np.sort(np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), axis=1), axis=0)
        near = (y < 0.95)[:, None]
        for _ in range(5):
            G, m = np.zeros_like(W), np.zeros(len(P))
            np.add.at(G, E[:, 0], W[E[:, 1]])
            np.add.at(G, E[:, 1], W[E[:, 0]])
            np.add.at(m, E.ravel(), 1)
            W = np.where(near, 0.5 * W + 0.5 * G / np.maximum(m, 1)[:, None], W)
    k = (P - POLL) / sh.k
    lz = np.interp(k[:, 1], LIPS[::-1, 1], LIPS[::-1, 2])
    front = ramp(0.125, 0.160, k[:, 1])
    wide = 0.030 - 0.0285 * front                                                                # split at the lips, melting away behind their corner
    hold("jaw", ramp(wide, -wide, k[:, 2] - lz) * ramp(0.060, 0.150, k[:, 1]))
    return W


# ---------------------------------------------------------------- putting it together

MATS = ("hide", "horn", "eyes", "whiskers")


def solid(name, parts, names, rig, mats):
    """One mesh from (points, triangles, normals, colours, weights, material) pieces."""
    at, out = 0, []
    for P, F, Nn, Cc, W, m in parts:
        out.append((P, F + at, Nn, Cc, W, np.full(len(F), m)))
        at += len(P)
    P, F, Nn, Cc, W, mat = (np.concatenate(a) for a in zip(*out))
    least = np.sort(W, axis=1)[:, -4][:, None]
    W = np.where(W >= np.maximum(least, 1e-3), W, 0)
    W /= W.sum(1, keepdims=True)
    me = bpy.data.meshes.new(name)
    me.from_pydata(P.tolist(), [], F.tolist())
    for m in mats:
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


FACES = {"cow": (13000, 1700), "bull": (18000, 2000)}


def build(which, rig, names):
    sh = Shape(which)
    rng = np.random.default_rng(41)
    one = lambda n, name: np.eye(len(names))[np.full(n, names.index(name))]  # noqa: E731
    f = sh.f = body(sh)
    obs = []
    for n_, (faces, grow) in enumerate(zip(FACES[which], (2.0, 0.4))):
        ob = f.mesh("sculpt", 1e9)
        thin(ob, faces, sh.H(0, 0.16, 0), grow)
        P, F = S.points(ob).astype(float), np.array([t.vertices for t in ob.data.loop_triangles])
        bpy.data.objects.remove(ob)
        n = f.slope(P).astype(float)
        Cc = coat(P, n, f, sh)
        parts = [(P, F, n, Cc, weigh(P, names, sh, F), 0)]
        if n_ == 0:
            near = np.linalg.norm(P - sh.eye, axis=1)
            hue = np.median(Cc[(near > 0.019) & (near < 0.029)], axis=0)
            for s, t in ((1, "R"), (-1, "L")):
                a = eye(s, sh)
                parts.append((*a, one(len(a[0]), "head"), 2))
                a = lid(s, sh, hue)
                parts.append((*a, one(len(a[0]), ("lidB" if which == "bull" else "lid") + t), 0))
            for bone, lot in zip(("head", "jaw"), teeth(sh)):
                parts += [(*a, one(len(a[0]), bone), 1 if len(a[0]) < 20 else 0) for a in lot]
            a = whiskers(rng, sh)
            parts.append((*a, one(len(a[0]), "head"), 3))
        obs.append(solid(which + ("Far" if n_ else ""), parts, names, rig, MATS if n_ == 0 else MATS[:1]))
    return obs


def materials(tint=(1, 1, 1), wet=False):
    """For the pictures here."""
    for name, rough in (("hide", 0.32 if wet else 0.80), ("horn", 0.35), ("eyes", 0.04), ("whiskers", 0.5)):
        m = bpy.data.materials.get(name)
        n = C.Nodes(m)
        b = n.new("ShaderNodeBsdfPrincipled")
        col = n.new("ShaderNodeVertexColor", layer_name="Col").outputs[0]
        if name == "hide":
            mul = n.new("ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY")
            mul.inputs[0].default_value = 1.0
            t = np.array(tint) * (WET if wet else (1, 1, 1))
            mul.inputs[7].default_value = (*t, 1)
            n.link(col, mul.inputs[6])
            col = mul.outputs[2]
        n.link(col, b.inputs["Base Color"])
        b.inputs["Roughness"].default_value = rough
        n.link(b.outputs[0], n.out.inputs["Surface"])


def export(obs, rig, lengths):
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs + [rig]:
        o.hide_set(False)
        o.select_set(True)
    bpy.context.view_layer.objects.active = rig
    path = os.path.join(C.MODEL_OUT, "sealion.glb")
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format="GLB", export_yup=True, export_texcoords=False,
                              export_normals=True, export_materials="EXPORT", export_image_format="NONE", export_vertex_color="ACTIVE", export_animations=True,
                              export_animation_mode="ACTIONS", export_force_sampling=True, export_def_bones=False, export_skins=True)
    r = lambda v: [round(float(x), 4) for x in v] if hasattr(v, "__len__") else round(float(v), 4)  # noqa: E731
    clips = {}
    for n in M.CLIPS:
        c = clips[n] = {"seconds": r(lengths[n]), "speed": M.SPEEDS.get(n, 0)}
        if n in M.ONCE:
            c["once"] = True
        if n in M.MARKS:
            c["marks"] = list(M.MARKS[n])
    poser = M.Poser("cow")
    with open(os.path.join(C.MODEL_OUT, "sealion.json"), "w") as f:
        json.dump({"sizes": M.SIZES, "youngHead": M.YOUNG_HEAD, "bullPrefix": "bull_", "coats": COATS, "wears": WEARS, "wet": WET, "water": 0.0,
                   "ends": {"plunge": {"on": 2.55, "up": r(-M.DROP - 1.05), "down": M.STEEP}, "dive": {"on": poser.ON, "up": -poser.UNDER, "down": M.STEEP}},
                   "edge": {"plunge": 0.60, "haul": -0.75}, "drop": M.DROP, "ledge": M.LEDGE, "lies": LIES, "inks": INKS,
                   "starts": {"haul": {"on": -2.75, "up": -M.LEDGE}, "surface": {"on": -poser.ON, "up": -poser.UNDER, "down": -M.STEEP}},
                   "clips": clips}, f, indent=1)
    print("wrote sealion.glb,", os.path.getsize(path) // 1024, "KB")


VIEWS = {"side": ((4.9, 0.05, 0.75), (0, 0.05, 0.14), 58), "three": ((2.7, 3.3, 1.35), (0, 0.10, 0.14), 58), "back": ((-2.5, -3.3, 1.4), (0, 0.0, 0.12), 58), "top": ((0.01, 0.0, 5.6), (0, 0, 0.1), 62),
         "front": ((0.0, 4.2, 0.55), (0, 0.4, 0.16), 75), "face": ((0.72, 2.25, 0.52), (0, 1.12, 0.33), 78), "straight": ((0.0, 2.45, 0.42), (0, 1.1, 0.33), 80), "profile": ((1.45, 1.12, 0.42), (0, 1.10, 0.33), 70),
         "low": ((3.6, 2.4, 0.35), (0, 0.10, 0.30), 58)}


if __name__ == "__main__" and "clay" in sys.argv:
    C.reset()
    out = os.environ["SEALION_PREVIEW"]
    args = sys.argv[sys.argv.index("--") + 1:]
    which = next((b for b in BODIES if b in args), "cow")
    t = time.time()
    ob = body(Shape(which)).mesh("clay", 1e9)
    ob.data.shade_smooth()
    print("sculpted", round(time.time() - t, 1), "s")
    sc, cam = stage((900, 600), 12)
    bpy.data.objects["floor"].location.z = -0.45
    for v in [a for a in args if a in VIEWS] or ["side", "three", "face", "profile"]:
        shoot(sc, cam, f"{out}/clay_{which}_{v}.png", *VIEWS[v])
    sys.exit()


if __name__ == "__main__":
    C.reset()
    out = os.environ.get("SEALION_PREVIEW", "")
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    t = time.time()
    heads, tails, parents = M.skeleton()
    rig = M.rig(parents, heads, tails)
    names = list(heads)
    which = [b for b in BODIES if b in args] or list(BODIES)
    if "look" in args:
        sc, cam = stage((900, 600), 24)
        bpy.data.objects["floor"].location.z = -0.45
        for b in which:
            obs = build(b, rig, names)
            obs[1 if "far" not in args else 0].hide_render = True
            materials(COATS[next((c for c in COATS if c in args), "buff")], "wet" in args)
            for v in [a for a in args if a in VIEWS] or ["side", "three", "face", "profile"]:
                shoot(sc, cam, f"{out}/look_{b}_{v}.png", *VIEWS[v])
            for o in obs:
                bpy.data.objects.remove(o)
        print("done", round(time.time() - t, 1), "s")
        sys.exit()
    if {"pose", "film"} & set(args):
        sc, cam = stage((560, 400), 16)
        floor = bpy.data.objects["floor"]
        for b in which:
            obs = build(b, rig, names)
            materials(COATS[next((c for c in COATS if c in args), "buff")], "wet" in args)
            obs[1].hide_render = True
            poser = M.Poser(b)
            for name, frames, fn in poser.list():
                if name not in args and "all" not in args:
                    continue
                poser.worst, poser.over = 0, 0
                floor.hide_render = name in M.WATER
                n = 8
                when = M.STILLS[name] if "pose" in args else [i / (n if name not in M.ONCE else n - 1) for i in range(n)]
                for i, u in enumerate(when):
                    turns, shift = fn(min(u, 1.0))
                    M.put(rig, turns, shift)
                    bpy.context.view_layer.update()
                    y = shift.y if name in ("plunge", "haul", "dive", "surface") else 0
                    z = shift.z + 0.2 if name in ("plunge", "bob", "cruise", "swim", "porpoise", "dive", "surface") else 0.05
                    for v in [a for a in args if a in VIEWS] or ["low"]:
                        frm, to, lens = VIEWS[v]
                        shoot(sc, cam, f"{out}/{'pose' if 'pose' in args else 'film'}_{b}_{name}_{i}_{v}.png", (frm[0], frm[1] + y, frm[2] + z + 0.35), (to[0], to[1] + y, to[2] + z), lens * 0.80)
                print(f"{b} {name}: limbs reach at most {poser.worst:.3f}, fall short by {poser.over * 1000:.0f} mm")
            for o in obs:
                bpy.data.objects.remove(o)
        print("done", round(time.time() - t, 1), "s")
        sys.exit()
    obs = [o for b in BODIES for o in build(b, rig, names)]
    print("built", round(time.time() - t, 1), "s")
    lengths = {}
    for b in BODIES:
        lengths.update(M.animate(rig, M.Poser(b)))
    export(obs, rig, lengths)
    print("done", round(time.time() - t, 1), "s")
