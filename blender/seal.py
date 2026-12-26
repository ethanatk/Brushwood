"""A Pacific harbor seal, sculpted, rigged and spotted: one body, and a few coats painted for it.

    blender -b --factory-startup -P blender/seal.py       (add  -- clay  for pictures of the bare sculpt, -- look  for the finished animal, or
                                                           -- pose  for it in its postures, or  -- film  for it moving, in $SEAL_PREVIEW)

Writes assets/models/seal.glb, seal.json and seal_<coat>.jpg. Facing +Y here, which is -Z (three.js "forward") once exported.
Meshes, all on the same bones: "seal" (hide, horn, eyes, whiskers) and "sealFar" (few triangles, for afar). Its colour is the coat's
picture times COLOR_0, which has the shade in the folds, and the nose, claws and rims of the eyes. How it moves: seal_moves.py.

What makes it this seal and not a sea lion: no ear flaps, only a hole; short clawed fore flippers set far forward, and hind ones that
trail behind and can't be brought under it; a round head with a dished face; nostrils in a V that nearly meet below; spots and rings.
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
import seal_moves as M  # noqa: E402
import sculpt as S  # noqa: E402
from bigfoot import mix, ramp, shoot, stage, unit  # noqa: E402

VOX = 0.0024
SIZES = {"cow": 1.0, "bull": 1.07, "young": 0.70}
YOUNG_HEAD = 1.13

J, SECT = M.J, M.SECT
POLL = J["head"]
EYE, LOOK, EYE_R = M.EYE, M.LOOK, 0.0235


def H(x, y, z):
    return POLL + np.array((x, y, z), dtype=float)


def radii(y):
    """Half the width and height of the trunk at y, and how high its middle is."""
    return tuple(M.along(y, i) for i in (1, 2, 3))


# ---------------------------------------------------------------- flippers

class Flipper:
    """Five long toes fanned out in a plane, webbed. ahead: the way it points; up: out of its upper face."""

    def __init__(self, root, ahead, up, spread, lengths, base):
        self.root = np.array(root, dtype=float)
        self.d = unit(np.array(ahead, dtype=float))
        n = np.array(up, dtype=float)
        self.n = unit(n - self.d * (n @ self.d))
        self.a = np.cross(self.d, self.n)
        self.toes = []
        for i, (ang, ln) in enumerate(zip(spread, lengths)):
            t = (i - 2) / 2
            w = math.radians(ang)
            a = self.root + self.a * base * t
            self.toes.append((a, a + (self.d * math.cos(w) + self.a * math.sin(w)) * ln))

    def flip(self):
        """The left one of the pair."""
        o = Flipper.__new__(Flipper)
        m = np.array((-1, 1, 1))
        o.root, o.d, o.n, o.a = self.root * m, self.d * m, self.n * m, self.a * m
        o.toes = [(a * m, b * m) for a, b in self.toes]
        return o

    def local(self, p):
        q = np.asarray(p) - self.root
        return np.stack([q @ self.a, q @ self.d, q @ self.n], axis=-1)

    def sculpt(self, f, thick, tip, k=0.010):
        for a, b in self.toes:
            f.limb(a, b, thick, tip, k)
        for (a, b), (c, d) in zip(self.toes, self.toes[1:]):               # the web, thin and a little short of the tips
            for u in (0.2, 0.4, 0.6, 0.8):
                p, q = a + (b - a) * 0.97, c + (d - c) * 0.97
                r = min(thick, tip) * 0.72
                s = a + (c - a) * u
                e = p + (q - p) * u - self.d * 0.009 * (1 - (2 * u - 1) ** 2)
                f.limb(s, e, thick * 0.8, r, k)


def rx(v, deg):
    return S.turn("X", deg) @ np.array(v, dtype=float)


FORE = Flipper(J["hand"], M.FORE_D, M.FORE_N, (-15, -7, 1, 10, 19), (0.150, 0.152, 0.146, 0.134, 0.118), 0.034)
HIND = Flipper(J["foot"], M.HIND_D, M.HIND_N, (-24, -11, 0, 11, 24), (0.222, 0.192, 0.176, 0.192, 0.222), 0.024)


# ---------------------------------------------------------------- the sculpt

def body():
    f = S.Field((-0.40, -0.95, -0.02), (0.40, 0.84, 0.42), VOX)
    ys = np.array([s[0] for s in SECT])

    def trunk(x, y, z):
        yy = np.clip(y, ys.min(), ys.max())
        w, h, c = (np.interp(yy, FY, FR[i]).astype(np.float32) for i in range(3))
        inside = 1 - 0.22 * np.clip((yy - 0.500) / 0.060, 0, 1) ** 2                           # it ends within the head
        w, h = w * inside, h * inside
        dz = z - c
        low = np.clip(-dz / h * 1.6, 0, 1)
        low = low * low * (3 - 2 * low)
        # rounder above, flatter where it lies on its belly
        q = np.sqrt((x / w) ** 2 + (dz / h) ** 2)
        q4 = ((x / w) ** 4 * 0.9 + (dz / h) ** 4) ** 0.25
        g = q + (np.maximum(q4, q * 0.86) - q) * 0.45 * low
        d = (g - 1) * np.minimum(w, h)
        past = np.maximum(np.maximum(ys.min() - y, y - ys.max()), 0)
        return np.where(past > 0, np.sqrt(np.maximum(d, 0) ** 2 + past ** 2), d).astype(np.float32)
    f._blend((-0.24, ys.min(), 0.0), (0.24, ys.max(), 0.40), trunk, 0.03, False)
    # the shoulder blades' and the hips' faint shapes under the blubber
    for s in (-1, 1):
        P = lambda *p: np.array((p[0] * s, p[1], p[2]))  # noqa: E731
        f.ball(P(0.118, 0.285, 0.135), (0.060, 0.095, 0.075), 0.07)
        f.limb(P(*J["arm"]), P(*J["hand"]), 0.050, 0.026, 0.050)
        f.limb(P(*J["leg"]), P(*J["foot"]), 0.038, 0.021, 0.060)
    for fl in (FORE, FORE.flip()):
        fl.sculpt(f, 0.0125, 0.0068)
    for fl in (HIND, HIND.flip()):
        fl.sculpt(f, 0.0100, 0.0060)
    f.limb(J["tail"], J["tailTip"] - (0, -0.01, 0), 0.020, 0.013, 0.03)
    f.ball((J["tail"] + J["tailTip"]) / 2 + (0, -0.012, 0), (0.026, 0.044, 0.012), 0.015)
    head(f)
    s_, (x, y, z) = f._part((-9, -9, -9), (9, 9, 9))
    return f


def head(f):
    B = lambda c, r, m=0.03, turn=None, cut=False: f.ball(H(*c), r, m, turn, cut=cut)  # noqa: E731
    L = lambda a, b, ra, rb, m=0.02, cut=False: f.limb(H(*a), H(*b), ra, rb, m, cut=cut)  # noqa: E731
    L((0, -0.030, 0.000), (0, 0.040, 0.006), 0.0640, 0.0700, 0.06)                              # out of the neck
    B((0, 0.040, 0.012), (0.0840, 0.085, 0.0780), 0.05)                                         # braincase, wide and round
    B((0, 0.078, -0.016), (0.0740, 0.070, 0.0560), 0.04)                                        # cheeks
    B((0, 0.096, 0.034), (0.0520, 0.046, 0.0340), 0.035)                                         # brow
    L((0, 0.110, -0.004), (0, 0.182, -0.014), 0.0500, 0.0330, 0.035)                             # the short face
    L((0, 0.110, 0.030), (0, 0.198, 0.005), 0.0220, 0.0135, 0.025)                               # its bridge, dished below the brow
    B((0, 0.120, -0.040), (0.0500, 0.055, 0.0260), 0.025)                                       # jaw
    B((0, 0.172, -0.0455), (0.0245, 0.0310, 0.0150), 0.012)                                     # chin
    B((0, 0.2045, 0.0005), (0.0195, 0.0150, 0.0135), 0.014)                                     # nose
    for s in (-1, 1):
        B((0.0205 * s, 0.1800, -0.0190), (0.0255, 0.0340, 0.0215), 0.022, S.turn("Z", 16 * s))      # the whisker pads, puffed out
        B((0.0115 * s, 0.1970, -0.0180), (0.0145, 0.0180, 0.0155), 0.014)
        e = EYE * (s, 1, 1)
        k = LOOK * (s, 1, 1)
        B(e, (EYE_R + 0.0052,) * 3, 0.026)
        B(e + k * 0.0140 + (0, 0, 0.0004), (0.0192, 0.0192, 0.0166), 0.0050, None, cut=True)         # opened wide
        L(e + (0.0060 * s, 0.0200, -0.0060), e + (0.0010 * s, 0.0300, -0.0130), 0.0030, 0.0012, 0.003, cut=True)      # its inner corner
        L((0.0042 * s, 0.2235, -0.0085), (0.0098 * s, 0.2210, -0.0010), 0.0025, 0.0030, 0.003, cut=True)              # nostrils: a V, all but meeting at the bottom
        L((0.0098 * s, 0.2210, -0.0010), (0.0138 * s, 0.2150, 0.0062), 0.0030, 0.0016, 0.003, cut=True)
        pts = [(0.0010 * s, 0.2160, -0.0350), (0.0170 * s, 0.2070, -0.0405), (0.0330 * s, 0.1840, -0.0410), (0.0440 * s, 0.1560, -0.0350), (0.0520 * s, 0.1330, -0.0290)]
        for a, b in zip(pts, pts[1:]):
            L(a, b, 0.0020, 0.0020, 0.004, cut=True)                                            # mouth, turned up at its corner
        L((0.0830 * s, 0.0420, 0.0060), (0.0700 * s, 0.0480, 0.0060), 0.0034, 0.0024, 0.006, cut=True)                 # the ear: a hole
    L((0, 0.2250, -0.0100), (0, 0.2190, -0.0350), 0.0012, 0.0014, 0.004, cut=True)              # the groove below the nose


def fine():
    """The trunk's radii as a table, smooth between the sections."""
    ys = np.linspace(SECT[0][0], SECT[-1][0], 400)
    return ys, np.array([[M.along(y, i) for y in ys] for i in (1, 2, 3)])


FY, FR = fine()


def thin(ob, faces, grow=2.2, near=0.17):
    """Fewer triangles, but plenty in the face (as in deer.py)."""
    c = H(0, 0.13, 0)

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


# ---------------------------------------------------------------- where on the coat's picture each point is

W_, H_ = 1024, 1024
STRIP = 0.12                                                # the top of the picture is for the flippers, the rest for the body
Y0, Y1 = -0.80, 0.80


def axis(y):
    """How high the line down the middle of it is."""
    y = np.asarray(y, dtype=float)
    return np.where(y > SECT[-1][0], np.interp(y, (SECT[-1][0], 0.70, 0.80), (M.along(SECT[-1][0], 3), POLL[2], POLL[2] - 0.008)), np.interp(y, FY, FR[2]))


def wrap(p):
    """Round the body from the belly's middle, 0..1, and along it, 0..1."""
    u = np.arctan2(p[:, 0], -(p[:, 2] - axis(p[:, 1]))) / C.TAU % 1.0
    return u, np.clip((p[:, 1] - Y0) / (Y1 - Y0), 0, 1)


def offtrunk(p):
    """0 on the trunk itself, 1 clear of it."""
    w, h, c = (np.interp(p[:, 1], FY, FR[i]) for i in range(3))
    return ramp(1.02, 1.12, np.sqrt((p[:, 0] / w) ** 2 + ((p[:, 2] - c) / h) ** 2))


def onflipper(p):
    """How far onto a flipper a point is, 0..1, fore and hind; and where on it."""
    q = np.array(p) * (1, 1, 1)
    q[:, 0] = np.abs(q[:, 0])
    a, b = FORE.local(q), HIND.local(q)
    fore = ramp(-0.030, 0.030, a[:, 1]) * (np.abs(a[:, 2]) < 0.045) * (np.abs(a[:, 0]) < 0.115) * (a[:, 1] < 0.2) * offtrunk(p)
    hind = ramp(-0.015, 0.035, b[:, 1]) * (np.abs(b[:, 2]) < 0.034) * (np.abs(b[:, 0]) < 0.17)
    tail = ramp(0.030, 0.020, np.abs(p[:, 0])) * ramp(-0.70, -0.715, p[:, 1])
    return fore, hind * (1 - tail), a, b


def unwrap(P, F):
    """The picture's coordinates at each corner of each triangle."""
    fore, hind, a, b = onflipper(P)
    limb = np.maximum(fore, hind)
    on = limb[F].mean(axis=1) > 0.55
    u, v = wrap(P)
    U = u[F]
    wide = (U.max(axis=1) - U.min(axis=1)) > 0.5
    U = np.where(wide[:, None] & (U < 0.5), U + 1, U)                                          # across the seam under the belly
    V = v[F] * (1 - STRIP)
    q = np.where((fore > hind)[:, None], a, b)
    fu = np.where(fore > hind, 0.06, 0.56) + np.clip(q[:, 0] + 0.19, 0, 0.38) + np.where(P[:, 0] > 0, 0.02, 0)
    fv = 1 - STRIP + STRIP * (0.10 + 0.80 * np.clip(q[:, 1] / 0.25, 0, 1))
    return np.where(on[:, None, None], np.stack([fu[F], fv[F]], axis=-1), np.stack([U, V], axis=-1))


# ---------------------------------------------------------------- the coats

COATS = {
    # base: the ground colour along the back, on the sides, under the belly; marks: spots and rings, how many to a square meter at most, their radius (m)
    "silver": dict(back=(0.250, 0.238, 0.212), side=(0.430, 0.412, 0.368), belly=(0.560, 0.535, 0.470), spot=(0.038, 0.037, 0.037), ring=(0.50, 0.48, 0.43),
                   spots=1500, size=(0.005, 0.0165), rings=60, bold=0.55, seed=3),
    "dark": dict(back=(0.062, 0.060, 0.058), side=(0.098, 0.093, 0.086), belly=(0.235, 0.215, 0.185), spot=(0.020, 0.020, 0.021), ring=(0.440, 0.415, 0.360),
                 spots=500, size=(0.007, 0.018), rings=300, bold=0.92, seed=8),
    "tawny": dict(back=(0.215, 0.146, 0.080), side=(0.350, 0.248, 0.144), belly=(0.560, 0.435, 0.280), spot=(0.046, 0.034, 0.024), ring=(0.600, 0.490, 0.335),
                  spots=1050, size=(0.006, 0.019), rings=190, bold=0.75, seed=21),
}


def surface(f):
    """Where on the animal each dot of the picture is: found by going out from the line down its middle. Worked out on a coarser grid."""
    nu, nv = 256, 400
    us, vs = (np.arange(nu) + 0.5) / nu, (np.arange(nv) + 0.5) / nv
    y = Y0 + vs * (Y1 - Y0)
    a = us * C.TAU
    dx, dz = np.sin(a), -np.cos(a)
    c = axis(y)
    r = np.zeros((nv, nu))
    done = np.zeros((nv, nu), dtype=bool)
    step = 0.0030
    for i in range(1, 84):
        p = np.stack([np.broadcast_to(dx * i * step, (nv, nu)), np.broadcast_to(y[:, None], (nv, nu)), c[:, None] + dz * i * step], axis=-1).reshape(-1, 3)
        inside = (f.at(p) < 0).reshape(nv, nu)
        done |= ~inside
        r = np.where(done, r, i * step)
    # the flippers stand in the way there: keep to the trunk
    lim = np.interp(y, FY, np.maximum(FR[0], FR[1])) * 1.10
    r = np.where((y < 0.46)[:, None], np.minimum(r, lim[:, None]), r)
    big = lambda g: (np.kron(g, np.ones((1, 1))))  # noqa: E731
    yy, xx = (np.arange(int(H_ * (1 - STRIP))) + 0.5) / int(H_ * (1 - STRIP)) * nv - 0.5, (np.arange(W_) + 0.5) / W_ * nu - 0.5
    i0, j0 = np.clip(np.floor(yy).astype(int), 0, nv - 2), np.floor(xx).astype(int)
    fy, fx = np.clip(yy - i0, 0, 1)[:, None], (xx - j0)[None]
    j1 = (j0 + 1) % nu
    j0 = j0 % nu
    g = big(r)
    R = (g[i0][:, j0] * (1 - fx) + g[i0][:, j1] * fx) * (1 - fy) + (g[i0 + 1][:, j0] * (1 - fx) + g[i0 + 1][:, j1] * fx) * fy
    A = (np.arange(W_) + 0.5) / W_ * C.TAU
    Y = Y0 + (np.arange(R.shape[0]) + 0.5) / R.shape[0] * (Y1 - Y0)
    return np.stack([np.sin(A)[None] * R, np.broadcast_to(Y[:, None], R.shape), axis(Y)[:, None] - np.cos(A)[None] * R], axis=-1), R


def wavy(P, scale, seed, oct=3):
    """Smooth noise over the surface: worked out at every sixth dot, and filled in."""
    h, w = P.shape[:2]
    a, b = np.arange(0, h + 6, 6).clip(0, h - 1), np.arange(0, w, 4)
    q = P[a][:, b].reshape(-1, 3) * scale + seed * 7.3
    g = np.array([noise.fractal(Vector(v), 1.0, 2.0, oct) for v in q]).reshape(len(a), len(b))
    yy, xx = np.arange(h) / 6, np.arange(w) / 4
    i, j = np.floor(yy).astype(int), np.floor(xx).astype(int)
    fy, fx = (yy - i)[:, None], (xx - j)[None]
    i1, j1 = np.minimum(i + 1, len(a) - 1), (j + 1) % len(b)
    return (g[i][:, j] * (1 - fx) + g[i][:, j1] * fx) * (1 - fy) + (g[i1][:, j] * (1 - fx) + g[i1][:, j1] * fx) * fy


def paint(P, R, k):
    """One coat's picture, linear."""
    c = COATS[k]
    rng = np.random.default_rng(c["seed"])
    h, w = R.shape
    x, y, z = np.abs(P[..., 0]), P[..., 1], P[..., 2]
    up = (z - axis(y[:, 0])[:, None]) / np.maximum(R, 0.01)                                     # 1 along the back, -1 under the belly
    broad, small, hair = wavy(P, 5.0, c["seed"]), wavy(P, 45.0, c["seed"] + 1), rng.normal(0, 1, (h, w))
    hair = (hair + np.roll(hair, 1, 0) + np.roll(hair, 2, 0) + np.roll(hair, 3, 0)) / 2           # combed toward the tail
    back, side, belly, spot, ring = (np.array(c[n]) for n in ("back", "side", "belly", "spot", "ring"))
    isH = ramp(0.52, 0.62, y)
    t = ramp(-0.15, 0.95, up + 0.35 * broad)[..., None]
    img = mix(side, back, t)
    img = mix(img, belly, (ramp(0.05, -0.80, up + 0.25 * broad))[..., None])
    marks, pale = np.zeros((h, w)), np.zeros((h, w))
    dv, area = (Y1 - Y0) / h, None
    # where marks may be: all over the back, fewer to the belly, small and few in the face
    area = R * C.TAU / w * dv
    dens = area * (0.30 + 0.70 * ramp(-0.75, 0.25, up)) * (1 + 0.9 * np.clip(broad * 1.6, -0.7, 1.2)) * ramp(0.745, 0.70, y)
    total = float(area.sum())
    even = area * ramp(-0.70, 0.15, up) * (1 + 0.45 * np.clip(broad * 1.6, -0.8, 1)) * ramp(0.63, 0.57, y)      # rings keep off the face

    def blob(n, size, fn, where):
        flat = np.cumsum((where / where.sum()).ravel())
        for q in np.searchsorted(flat, rng.random(n)):
            i, j = divmod(int(min(q, h * w - 1)), w)
            r = size(rng) * (1 - 0.45 * float(isH[i, j])) * (0.72 + 0.28 * float(ramp(-0.6, 0.3, up[i, j])))
            rr = R[i, j]
            hi = int(r * 2.0 / dv) + 2
            wi = min(int(r * 2.0 / max(rr * C.TAU / w, 1e-5)) + 2, w // 2 - 1)
            I = np.arange(max(i - hi, 0), min(i + hi + 1, h))
            Jj = np.arange(j - wi, j + wi + 1) % w
            d = P[np.ix_(I, Jj)] - P[i, j]
            ang = rng.uniform(0, 6.3)
            along, over = d[..., 1], (np.arange(-wi, wi + 1) * rr * C.TAU / w)[None]
            a, b = along * math.cos(ang) + over * math.sin(ang), over * math.cos(ang) - along * math.sin(ang)
            st = rng.uniform(1.0, 1.55)
            e = np.sqrt((a / st) ** 2 + b ** 2) / r + 0.42 * small[np.ix_(I, Jj)]
            fn(np.ix_(I, Jj), e)

    def dot(ix, e):
        marks[ix] = np.maximum(marks[ix], ramp(1.10, 0.72, e))

    def hoop(ix, e):
        o = ramp(0.62, 0.78, e) * ramp(1.16, 0.98, e) * float(rng.uniform(0.65, 1.0))
        pale[ix] = np.maximum(pale[ix] * ramp(0.35, 0.62, e), o * ramp(-0.75, 0.25, small[ix] + 0.5 * broad[ix]))                                # one ring over another breaks it
        marks[ix] = np.maximum(marks[ix] * ramp(1.0, 1.15, e), 0.75 * ramp(0.74, 0.55, e))
    lo, hi_ = c["size"]
    blob(int(c["spots"] * total), lambda g: lo + (hi_ - lo) * g.random() ** 1.7, dot, dens)
    blob(int(c["rings"] * total), lambda g: g.uniform(0.015, 0.031), hoop, even)
    img = mix(img, spot, (marks * 0.93)[..., None])
    img = mix(img, ring, (pale * c["bold"])[..., None])
    # the face: plainer, the muzzle and round the eyes paler, a darker crown
    face = ramp(0.655, 0.700, y)
    muzzle = ramp(0.720, 0.750, y) * ramp(0.205, 0.180, z)
    fair = mix(side, belly, 0.55)
    img = mix(img, mix(side, back, 0.45), (face * ramp(0.1, 0.7, up) * 0.55)[..., None])
    img = mix(img, fair, (np.maximum(muzzle * 0.85, 0) * ramp(0.60, -0.1, up))[..., None])
    e = np.sqrt((x - EYE[0] - 0.008) ** 2 + (y - POLL[1] - EYE[1]) ** 2 + (z - POLL[2] - EYE[2]) ** 2)
    img = mix(img, fair, (0.62 * ramp(0.044, 0.030, e))[..., None])
    for row, (dz, n) in enumerate(((-0.010, 5), (-0.017, 6), (-0.024, 5), (-0.031, 4))):         # the whiskers' dark roots, in rows
        for i in range(n):
            q = H(0.026 + 0.005 * i, 0.206 - 0.0105 * i, dz - 0.0006 * i)
            g = np.sqrt((x - q[0]) ** 2 * 0.4 + (y - q[1]) ** 2 + (z - q[2]) ** 2)
            img = mix(img, spot * 1.4, (0.6 * ramp(0.0026, 0.0012, g))[..., None])
    # toward the flippers it goes over into their colour
    limb = mix(side, back, 0.55)
    q = np.stack([x, y, z], axis=-1).reshape(-1, 3)
    near = np.maximum(ramp(0.115, 0.055, np.linalg.norm(q - J["hand"], axis=1)), ramp(-0.63, -0.69, q[:, 1])).reshape(h, w)
    img = mix(img, limb, (near * 0.9)[..., None])
    img = img * (1 + 0.045 * hair + 0.10 * small)[..., None]
    # and the strip for the flippers themselves
    n = H_ - h
    strip = np.tile(limb, (n, W_, 1)) * (1 + 0.07 * rng.normal(0, 1, (n, W_, 1)))
    strip *= np.linspace(1.0, 0.66, n)[:, None, None]
    return np.clip(np.concatenate([img, strip], axis=0), 0, 1)


def picture(name, img, path=None):
    im = bpy.data.images.new(name, W_, H_, alpha=False, float_buffer=False)
    a = np.concatenate([C.to_srgb(img), np.ones((H_, W_, 1))], axis=2).astype(np.float32)
    im.pixels.foreach_set(a.ravel())
    im.update()
    if path:
        im.filepath_raw, im.file_format = path, "JPEG"
        im.save(quality=88)
        print("wrote", os.path.basename(path), os.path.getsize(path) // 1024, "KB")
    else:
        im.pack()
    return im


# ---------------------------------------------------------------- eyes, lids, whiskers, claws

def ball_patch(c, r, look, rings, m, colour, flat=1.0):
    """Part of a ball round the direction `look`, out to the last of `rings` (degrees)."""
    u = unit(np.cross((0, 0, 1), look))
    v = np.cross(look, u)
    P, Cc = [], []
    for deg in rings:
        for i in range(m if deg else 1):
            b, a = C.TAU * i / m, math.radians(deg)
            P.append(c + r * (look * math.cos(a) + (u * math.cos(b) + v * math.sin(b) * flat) * math.sin(a)))
            Cc.append(colour(deg, b))
    F = [(0, 1 + i, 1 + (i + 1) % m) for i in range(m)]
    for j in range(len(rings) - 2):
        for i in range(m):
            a, b = 1 + j * m + i, 1 + j * m + (i + 1) % m
            F += [(a, a + m, b + m), (a, b + m, b)]
    P, F = np.array(P), np.array(F)
    if np.dot(np.cross(P[F[0][1]] - P[F[0][0]], P[F[0][2]] - P[F[0][0]]), look) < 0:
        F = F[:, ::-1]
    return P, F, unit(P - c), np.array(Cc)


def eye(s):
    """Very large and dark: a brown to be told from the pupil only close by, and the sky in it."""
    def colour(deg, b):
        turn_ = (b / C.TAU if s > 0 else (0.5 - b / C.TAU) % 1)
        if deg in (24, 36) and 0.10 < turn_ < 0.24:
            return 0.55, 0.62, 0.68
        return (0.003, 0.003, 0.004) if deg <= 24 else (0.026, 0.013, 0.007) if deg <= 48 else (0.010, 0.007, 0.006)
    m = np.array((s, 1, 1))
    return ball_patch(H(*EYE) * m, EYE_R, unit(LOOK * m), (0, 12, 24, 36, 48, 62, 78, 100), 22, colour)


def lid(s):
    """A cup over the ball, coloured as the skin about it, with a dark line across where shut lids meet. It is tucked away up under the
    brow till its bone turns it down."""
    m = np.array((s, 1, 1))
    c, look = H(*EYE) * m, LOOK * m
    P, F, N, _ = ball_patch(c, EYE_R + 0.0056, look, tuple(range(0, 63, 5)), 36, lambda deg, b: (1.0,) * 3)
    d = unit(P - c)
    P = P + d * (0.0010 * ramp(60, 25, np.degrees(np.arccos(np.clip(d @ look, -1, 1)))))[:, None]
    level = unit(np.cross((0, 0, 1), look))
    high, across = np.degrees(np.arcsin(np.clip(d @ np.cross(look, level), -1, 1))), np.degrees(np.arcsin(np.clip(d @ level, -1, 1)))
    line = ramp(4.6, 1.2, np.abs(high + 13 - 0.007 * across ** 2)) * ramp(43, 34, np.abs(across))
    Cc = mix(np.full((len(P), 3), 0.93), np.full(3, 0.07), line[:, None])
    q = np.array(M.lid_turn(s, -M.SHUT).to_matrix())
    u, v = wrap((H(EYE[0] + 0.012, EYE[1] - 0.006, EYE[2] + 0.030) * m)[None])
    uv = np.array((u[0], v[0] * (1 - STRIP)))
    N = unit(N + look * 0.8 * ramp(25, 55, np.degrees(np.arccos(np.clip(d @ look, -1, 1))))[:, None])       # its edge takes the light as the skin beside it does
    return c + (P - c) @ q.T, F, N @ q.T, Cc, np.tile(uv, (len(F), 3, 1))


def whiskers(rng):
    """Long, pale and stiff, swept back and down from the pads; and a few over each eye."""
    P, F, N, Cc = [], [], [], []

    def one(a, d, ln, w, droop):
        d = unit(np.array(d, dtype=float))
        o = unit(np.cross(d, (0, 0.2, 1)))
        for across in (o, unit(np.cross(d, o))):                                               # two crossed blades, so it's never seen edge on
            b = len(P)
            for i in range(6):
                t = i / 5
                c = a + d * ln * t + np.array((0, -0.30, droop)) * ln * t * t * 0.55
                for q in (-1, 1):
                    P.append(c + across * q * w * (1 - 0.8 * t))
                    N.append(unit(np.array((np.sign(a[0]) * 0.35, 0.35, 1))))
                    Cc.append(np.array((0.80, 0.77, 0.70)) * (0.75 + 0.25 * t))
            for i in range(5):
                k = b + i * 2
                F.extend(((k, k + 1, k + 3), (k, k + 3, k + 2)))
    for s in (-1, 1):
        for dz, n in ((-0.010, 5), (-0.017, 6), (-0.024, 5), (-0.031, 4)):
            for i in range(n):
                a = H((0.022 + 0.0062 * i) * s, 0.205 - 0.0105 * i, dz - 0.0006 * i)
                ln = (0.050 + 0.0115 * i) * rng.uniform(0.85, 1.12)
                one(a, (s * rng.uniform(0.95, 1.1), 0.42 - 0.17 * i, 0.10 + dz * 9 + rng.uniform(-0.06, 0.06)), ln, 0.00075, -0.55)
        for i in range(4):
            a = H((0.034 + 0.005 * i) * s, 0.128 - 0.007 * i, 0.0455 - 0.001 * i)
            one(a, (s * (0.35 + 0.18 * i), 0.10 - 0.1 * i, 1.0), rng.uniform(0.024, 0.036), 0.0006, 0.0)
    return np.array(P), np.array(F), np.array(N), np.array(Cc)


def claws(fl, long, r):
    """A curved dark claw on each toe."""
    P, F, N, Cc = [], [], [], []
    m = 7
    for a, b in fl.toes:
        d = unit(b - a)
        o = b - d * 0.010 + fl.n * 0.0035
        b0 = len(P)
        for i, t in enumerate((0, 0.4, 0.75)):
            c = o + d * long * t + fl.n * (0.0025 * math.sin(t * 2.6) - 0.006 * t * t)
            rr = r * (1 - 0.72 * t)
            for j in range(m):
                q = C.TAU * j / m
                n = np.cross(d, fl.n) * math.cos(q) * 0.85 + fl.n * math.sin(q)
                P.append(c + n * rr)
                N.append(unit(n))
                Cc.append((0.055, 0.046, 0.038) if i < 2 else (0.11, 0.095, 0.075))
        P.append(o + d * long - fl.n * 0.0055)
        N.append(d)
        Cc.append((0.14, 0.12, 0.095))
        for i in range(2):
            for j in range(m):
                q, w = b0 + i * m + j, b0 + i * m + (j + 1) % m
                F += [(q, w, w + m), (q, w + m, q + m)]
        F += [(b0 + 2 * m + j, b0 + 2 * m + (j + 1) % m, b0 + 3 * m) for j in range(m)]
    P, F, N = np.array(P), np.array(F), np.array(N)
    t = F[0]
    if np.dot(np.cross(P[t[1]] - P[t[0]], P[t[2]] - P[t[0]]), N[t[0]]) < 0:
        F = F[:, ::-1]
    return P, F, N, np.array(Cc)


# ---------------------------------------------------------------- how the bones hold the hide

def weigh(P, names):
    """The trunk by how far along it a point is, each bone running over into the next; the flippers by how far out."""
    ix = {n: i for i, n in enumerate(names)}
    W = np.zeros((len(P), len(names)))
    y, s = P[:, 1], np.sign(P[:, 0] + 1e-9)
    line = M.LINE                                                                               # [(bone, where it begins, how far either side it runs over)]
    past = [np.ones(len(P))] + [ramp(b - w, b + w, y) for _, b, w in line[1:]] + [np.zeros(len(P))]
    for i, (n, _, _) in enumerate(line):
        W[:, ix[n]] = past[i] * (1 - past[i + 1])
    W /= W.sum(1, keepdims=True)

    def hold(name, m):
        nonlocal W
        W *= (1 - m)[:, None]
        W[:, ix[name]] += m
    h = P - POLL
    hold("jaw", ramp(-0.0385, -0.0425, h[:, 2] - 0.06 * np.maximum(0.17 - h[:, 1], 0)) * ramp(0.075, 0.135, h[:, 1]))
    tail = ramp(0.034, 0.022, np.abs(P[:, 0])) * ramp(-0.655, -0.700, y)
    q = P.copy()
    q[:, 0] = np.abs(q[:, 0])
    a, b = FORE.local(q), HIND.local(q)
    dist = np.linalg.norm(q - (J["arm"] + (J["hand"] - J["arm"]) * 0.45), axis=1)
    arm = ramp(0.125, 0.045, dist)
    fa = (np.abs(a[:, 2]) < 0.050) * (np.abs(a[:, 0]) < 0.115) * (a[:, 1] < 0.22) * offtrunk(P)
    hand, palm = ramp(-0.030, 0.030, a[:, 1]) * fa, ramp(0.050, 0.105, a[:, 1]) * fa
    legs = ramp(-0.575, -0.660, y) * (1 - tail)
    fb = (y < -0.60) * (1 - tail)
    foot, toes = ramp(-0.030, 0.025, b[:, 1]) * fb, ramp(0.015, 0.100, b[:, 1]) * fb
    ang = np.degrees(np.arctan2(b[:, 0], np.maximum(b[:, 1], 0.02)))
    one, five = ramp(3, 22, ang), ramp(-3, -22, ang)
    for sg, t in ((1, "R"), (-1, "L")):
        own = ramp(-0.004, 0.004, P[:, 0] * sg)
        hold("arm" + t, arm * own * 0.85)
        hold("hand" + t, hand * own)
        hold("palm" + t, palm * own)
        hold("leg" + t, legs * own)
        hold("foot" + t, foot * own)
        hold("toeA" + t, toes * one * own)
        hold("toeC" + t, toes * (1 - one) * (1 - five) * own)
        hold("toeE" + t, toes * five * own)
    hold("tail", tail)
    return W


# ---------------------------------------------------------------- putting it together

def solid(name, parts, names, rig, mats):
    """One mesh from (points, triangles, normals, colours, weights, material, corners in the picture) pieces."""
    at, out = 0, []
    for P, F, Nn, Cc, W, m, UV in parts:
        out.append((P, F + at, Nn, Cc, W, m if isinstance(m, np.ndarray) else np.full(len(F), m), UV))
        at += len(P)
    P, F, Nn, Cc, W, mat, UV = (np.concatenate(a) for a in zip(*out))
    least = np.sort(W, axis=1)[:, -4][:, None]
    W = np.where(W >= np.maximum(least, 1e-3), W, 0)
    W /= W.sum(1, keepdims=True)
    me = bpy.data.meshes.new(name)
    me.from_pydata(P.tolist(), [], F.tolist())
    for m in mats:
        me.materials.append(bpy.data.materials.get(m) or bpy.data.materials.new(m))
    me.polygons.foreach_set("material_index", mat.astype(np.int32))
    me.shade_smooth()
    me.uv_layers.new(name="UV").data.foreach_set("uv", UV.astype(np.float32).ravel())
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


def shade(P, n, f):
    """COLOR_0: the shade in its folds; black on the nose, in the nostrils, along the lips and round the eyes, a dark dot at the ear."""
    ao = f.openness(P, n, (0.006, 0.015, 0.04, 0.09))
    c = np.tile((0.52 + 0.48 * ao)[:, None], (1, 3))
    on = lambda c, col, m: mix(c, np.array(col, dtype=float) * np.ones(3), np.clip(m, 0, 1)[:, None])  # noqa: E731
    h = P - POLL
    x, y, z = np.abs(h[:, 0]), h[:, 1], h[:, 2]
    nose = ramp(0.2060, 0.2110, y - 0.25 * np.maximum(z - 0.004, 0)) * ramp(-0.0150, -0.0110, z) * ramp(0.0170, 0.0138, x)
    c = on(c, (0.026, 0.024, 0.024), nose)
    e = np.stack([x, y, z], axis=1) - EYE                                                       # only the walls of the opening, or a ring shows round a shut eye
    c = on(c, (0.060, 0.055, 0.052), ramp(0.0286, 0.0268, np.linalg.norm(e, axis=1)) * (e @ LOOK > 0.008))
    mouth = ramp(0.0045, 0.0015, np.abs(z + 0.0405 - 0.10 * np.maximum(0.17 - y, 0) - 0.3 * np.maximum(y - 0.205, 0))) * ramp(0.128, 0.140, y)
    c = on(c, (0.16, 0.14, 0.135), mouth * 0.8 * ramp(0.95, 0.6, ao))
    ear = np.linalg.norm(np.stack([x - 0.0765, y - 0.044, z - 0.006], axis=1), axis=1)
    c = on(c, (0.10, 0.09, 0.09), ramp(0.0085, 0.0045, ear))
    # the soles are bare and dark, and so are the webs' edges
    fore, hind, a, b = onflipper(P)
    q = np.where(P[:, 0] > 0, 1, -1)
    sole = np.maximum(fore * ramp(-0.2, -0.7, n @ FORE.n * 0 + (n * (np.stack([FORE.n[0] * q, np.full(len(P), FORE.n[1]), np.full(len(P), FORE.n[2])], axis=1))).sum(1)),
                      hind * ramp(-0.2, -0.7, (n * (np.stack([HIND.n[0] * q, np.full(len(P), HIND.n[1]), np.full(len(P), HIND.n[2])], axis=1))).sum(1)))
    c = c * (1 - 0.45 * sole)[:, None]
    return c


def build(rig, names):
    rng = np.random.default_rng(41)
    one = lambda n, name: np.eye(len(names))[np.full(n, names.index(name))]  # noqa: E731
    f = body()
    ob = f.mesh("sculpt", 1e9)
    thin(ob, 17000)
    ob.data.calc_loop_triangles()
    P, F = S.points(ob).astype(float), np.array([t.vertices for t in ob.data.loop_triangles])
    n = f.slope(P).astype(float)
    W = weigh(P, names)
    bpy.data.objects.remove(ob)
    parts = [(P, F, n, shade(P, n, f), W, 0, unwrap(P, F))]
    none = lambda F: np.zeros((len(F), 3, 2))  # noqa: E731
    for s, t in ((1, "R"), (-1, "L")):
        a = eye(s)
        parts.append((*a, one(len(a[0]), "head"), 2, none(a[1])))
        a = lid(s)
        parts.append((*a[:4], one(len(a[0]), "lid" + t), 0, a[4]))
        for fl, long, r, bone in ((FORE, 0.030, 0.0042, "palm"), (HIND, 0.012, 0.0030, None)):
            q = claws(fl if s > 0 else fl.flip(), long, r)
            parts.append((*q, one(len(q[0]), bone + t) if bone else weigh(q[0], names), 1, none(q[1])))
    q = whiskers(rng)
    parts.append((*q, one(len(q[0]), "head"), 3, none(q[1])))
    skin = solid("seal", parts, names, rig, ("hide", "horn", "eyes", "whiskers"))
    # few triangles, for afar: no whiskers, claws or lids
    ob = f.mesh("sculpt2", 1e9)
    thin(ob, 2600, 0.5)
    ob.data.calc_loop_triangles()
    P, F = S.points(ob).astype(float), np.array([t.vertices for t in ob.data.loop_triangles])
    n = f.slope(P).astype(float)
    bpy.data.objects.remove(ob)
    far = solid("sealFar", [(P, F, n, shade(P, n, f), weigh(P, names), 0, unwrap(P, F))], names, rig, ("hide",))
    return f, [skin, far]


def export(obs, rig, lengths):
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs + [rig]:
        o.hide_set(False)
        o.select_set(True)
    bpy.context.view_layer.objects.active = rig
    path = os.path.join(C.MODEL_OUT, "seal.glb")
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format="GLB", export_yup=True, export_texcoords=True,
                              export_normals=True, export_materials="EXPORT", export_image_format="NONE", export_vertex_color="ACTIVE", export_animations=True,
                              export_animation_mode="ACTIONS", export_force_sampling=True, export_def_bones=False, export_skins=True)
    with open(os.path.join(C.MODEL_OUT, "seal.json"), "w") as f:
        json.dump({"dive": {"down": M.DOWN, "on": M.ON, "under": M.UNDER}, "sizes": SIZES, "youngHead": YOUNG_HEAD, "coats": list(COATS),
                   "clips": {n: {"seconds": round(t, 4), "speed": M.SPEEDS.get(n, 0)} for n, t in lengths.items()}}, f, indent=1)
    print("wrote seal.glb,", os.path.getsize(path) // 1024, "KB")


VIEWS = {"side": ((3.6, 0.0, 0.50), (0, -0.05, 0.17), 62), "three": ((1.9, 2.5, 0.85), (0, 0.05, 0.14), 62), "top": ((0.01, -0.05, 4.2), (0, -0.05, 0.1), 68), "back": ((-1.7, -2.6, 0.9), (0, -0.05, 0.14), 62),
         "front": ((0.0, 2.6, 0.30), (0, 0.4, 0.17), 85), "face": ((0.42, 1.52, 0.30), (0, 0.69, 0.20), 85), "straight": ((0.0, 1.65, 0.24), (0, 0.70, 0.195), 85), "profile": ((0.95, 0.72, 0.24), (0, 0.67, 0.19), 78),
         "sea": ((4.4, 0.6, 0.3), (0, 0.1, -0.35), 62), "fore": ((0.95, 0.85, 0.60), (0.20, 0.20, 0.09), 85), "hind": ((0.75, -1.45, 0.55), (0, -0.72, 0.11), 85)}


def materials(coat, wet=False):
    """For the pictures here: the coat's picture times the points' own colour."""
    for name, rough in (("hide", 0.30 if wet else 0.78), ("horn", 0.4), ("eyes", 0.04), ("whiskers", 0.5)):
        m = bpy.data.materials.get(name)
        n = C.Nodes(m)
        b = n.new("ShaderNodeBsdfPrincipled")
        col = n.new("ShaderNodeVertexColor", layer_name="Col").outputs[0]
        if name == "hide":
            tex = n.new("ShaderNodeTexImage", image=coat)
            mul = n.new("ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY")
            mul.inputs[0].default_value = 1.0
            n.link(tex.outputs[0], mul.inputs[6])
            n.link(col, mul.inputs[7])
            col = mul.outputs[2]
            if wet:
                g = n.new("ShaderNodeGamma")
                g.inputs[1].default_value = 1.35
                n.link(col, g.inputs[0])
                col = g.outputs[0]
        n.link(col, b.inputs["Base Color"])
        b.inputs["Roughness"].default_value = rough
        n.link(b.outputs[0], n.out.inputs["Surface"])


if __name__ == "__main__":
    C.reset()
    out = os.environ.get("SEAL_PREVIEW", "")
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    want = [a for a in args if a in VIEWS] or ["side", "three", "face", "straight", "profile", "top", "fore", "hind"]
    t = time.time()
    if "clay" in args:
        ob = body().mesh("clay", 1e9)
        ob.data.shade_smooth()
        print("sculpted", round(time.time() - t, 1), "s")
        sc, cam = stage((900, 640), 12)
        for v in want:
            shoot(sc, cam, f"{out}/clay_{v}.png", *VIEWS[v])
        sys.exit()
    heads, tails, parents = M.skeleton()
    rig = M.rig(parents, heads, tails)
    names = list(heads)
    f, obs = build(rig, names)
    P, R = surface(f)
    if {"look", "pose", "film"} & set(args):
        k = next((a for a in args if a in COATS), "silver")
        im = picture(k, paint(P, R, k))
        materials(im, "wet" in args)
        obs[1].hide_render = True
        print("built", round(time.time() - t, 1), "s")
        sc, cam = stage((900, 640), 24)
        if "look" in args:
            for v in want:
                shoot(sc, cam, f"{out}/{k}_{v}.png", *VIEWS[v])
            sys.exit()
        bpy.data.objects["floor"].hide_render = "nofloor" in args
        poser = M.Poser()
        if "film" in args:
            for name, frames, fn in poser.clips():
                if name not in args:
                    continue
                bpy.data.objects["floor"].hide_render = name in ("bob", "swim")
                every, times = (2, 4) if frames < 60 else (4, 1)
                for i in range(0, frames * times, every):
                    turns, shift = fn(i / frames % 1.0)
                    shift.y += M.SPEEDS["hump"] * (i / M.FPS - frames * times / M.FPS / 2) if name == "hump" else 0
                    M.put(rig, turns, shift)
                    bpy.context.view_layer.update()
                    shoot(sc, cam, f"{out}/film_{name}_{i:04d}.png", *{"bob": ((0.7, 2.7, 0.15), (0, 0.05, -0.42), 50), "swim": ((2.6, 1.9, 1.5), (0, -0.1, 0.1), 60)}.get(name, ((2.9, 1.6, 0.75), (0, 0, 0.15), 55)), res=(480, 340))
            sys.exit()
        for name, frames, fn in poser.clips():
            only = [a for a in args if a in M.CLIPS]
            if only and name not in only:
                continue
            for i, u in enumerate(M.STILLS.get(name, (0.0,))):
                M.put(rig, *fn(u))
                bpy.context.view_layer.update()
                if name in ("bob", "dive", "swim"):
                    bpy.data.objects["floor"].hide_render = True
                for v in [a for a in args if a in VIEWS] or ["three"]:
                    shoot(sc, cam, f"{out}/pose_{name}_{i}_{v}.png", *VIEWS[v])
        sys.exit()
    for k in COATS:
        picture(k, paint(P, R, k), os.path.join(C.MODEL_OUT, f"seal_{k}.jpg"))
    print("built", round(time.time() - t, 1), "s")
    lengths = M.animate(rig, M.Poser())
    export(obs, rig, lengths)
    print("done", round(time.time() - t, 1), "s")
