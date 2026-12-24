"""The four hikers players choose from, two men and two women: stylized people with real bodies under real clothes, each
sculpted, dressed, rigged and given its moves.

    blender -b --factory-startup -P blender/hikers.py -- build a b c d  the models (one Blender at a time: they share hikers.json)
    blender -b --factory-startup -P blender/hikers.py -- moves a b c d  only their moves, put into the models already made (seconds)
    blender -b --factory-startup -P blender/hikers.py -- face a b       pictures of the heads alone, in $HIKER_PREVIEW
    blender -b --factory-startup -P blender/hikers.py -- look a b cap   pictures of the whole hiker, standing at ease (in a hat)
    blender -b --factory-startup -P blender/hikers.py -- poses a        and of every move

Writes assets/models/hiker_<id>.glb for each and assets/models/hikers.json ($HIKER_OUT: somewhere else, to try something).
Facing +Y here, which is -Z (three.js "forward") once exported; the feet stand on the origin.

How they're made, and why:
  * Bodies are lofted: cross-sections taken at heights up a real figure (ribs, waist, hips, calf), each with its own
    width, front and back, so the outline is a person's and not a row of tubes. Cloth folds are cut where it bunches.
  * Every garment is its own surface, worn over the one below: the edge of a jacket is an edge.
  * Within a surface, a change of color (a yoke, a zip, the lips) is cut into the mesh along its line (cut_along), so it
    is as crisp as the drawing asks, however few triangles there are.
  * The hair is its own mesh, `hat_none`, and each hat brings the hair that shows under it: nothing pokes through a hat.
  * One skeleton (the same bone names for all four; their own proportions), whose clips are worked out from where the feet
    and hands must be (hiker_moves.py). The tools for all this are in hiker_kit.py.
"""
import json
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bigfoot_moves as BM  # noqa: E402
import common as C  # noqa: E402
import hiker_kit as K  # noqa: E402
import hiker_moves as MV  # noqa: E402
import sculpt as S  # noqa: E402
from hiker_kit import box, cap, clip, ell, mix, plane, ramp, side, unit  # noqa: E402

OUT = os.environ.get("HIKER_OUT", C.MODEL_OUT)
lin = lambda hx: np.array([((v / 255 + 0.055) / 1.055) ** 2.4 if v > 10 else v / 255 / 12.92 for v in bytes.fromhex(hx.lstrip("#"))])  # noqa: E731

# ---------------------------------------------------------------- who they are
# Widths in meters. chest, waist, hips: half-width, then how far the front and the back are from the middle.
# limb: how thick the arms and legs are; thigh: the thigh over that. head: its size (these are drawn a little large).
WHO = {
    "a": dict(label="Tall man, slim build, swept hair", sex="m", H=1.86, shoulders=0.190, hips=0.090, chest=(0.172, 0.112, 0.112), waist=(0.140, 0.094, 0.088),
              seat=(0.158, 0.098, 0.116), limb=0.97, thigh=1.0, neck=0.053, head=1.13, hair="swept", beard=None, jacket="shell", eye="#5b3a1e",
              face=dict(wide=0.97, jaw=1.06, chin=1.04, nose=1.04, lips=0.94, brow=1.0, cheek=0.96, eyes=0.96),
              trousers="#6d6450", boots="#5a3b25", sock="#b9ab8c", show=dict(jacket="#c0392b", skin="#e8bd9c", hair="#5e3b22", pack="#2f4a6b")),
    "b": dict(label="Man, broad and sturdy, beard", sex="m", H=1.76, shoulders=0.206, hips=0.098, chest=(0.200, 0.136, 0.130), waist=(0.184, 0.148, 0.112),
              seat=(0.180, 0.118, 0.128), limb=1.16, thigh=1.02, neck=0.063, head=1.14, hair="crop", beard="full", jacket="puffy", eye="#3f6480",
              face=dict(wide=1.05, jaw=1.12, chin=1.0, nose=1.14, lips=0.92, brow=1.2, cheek=1.06, eyes=0.94),
              trousers="#3c4148", boots="#3d2c20", sock="#8c5a3a", show=dict(jacket="#b7950b", skin="#c48862", hair="#1c1714", pack="#7a2e26")),
    "c": dict(label="Tall woman, athletic, ponytail", sex="f", H=1.72, shoulders=0.160, hips=0.094, chest=(0.140, 0.096, 0.096), waist=(0.108, 0.078, 0.074),
              seat=(0.166, 0.094, 0.122), limb=0.88, thigh=1.10, neck=0.041, head=1.12, bust=0.95, hair="ponytail", beard=None, jacket="soft", eye="#4d5a2c",
              face=dict(wide=0.95, jaw=1.00, chin=0.90, nose=0.86, lips=1.06, brow=0.62, cheek=0.94, eyes=1.10),
              trousers="#3f4a45", tuck=True, boots="#8a5f3c", sock="#d8cdb4", show=dict(jacket="#16a085", skin="#8b5637", hair="#1c1714", pack="#6b5a3a")),
    "d": dict(label="Woman, shorter and sturdy, bob", sex="f", H=1.62, shoulders=0.160, hips=0.100, chest=(0.156, 0.110, 0.106), waist=(0.134, 0.100, 0.088),
              seat=(0.184, 0.110, 0.132), limb=1.02, thigh=1.12, neck=0.043, head=1.12, bust=1.10, hair="bob", beard=None, jacket="fleece", eye="#4a2f1c",
              face=dict(wide=1.02, jaw=1.06, chin=0.90, nose=0.88, lips=1.02, brow=0.66, cheek=1.00, eyes=1.10),
              trousers="#8a7550", boots="#4c3527", sock="#a8452f", show=dict(jacket="#2e86c1", skin="#f3d5c0", hair="#7c3d1f", pack="#3d5a34")),
}
BUDGET = dict(jacket=3100, trousers=2000, pack=1100, head=3700, hair=2400, beard=750, hand=560, boot=620, hat=800)


def joints(h):
    """As hiker_kit.py's, with the head a little larger and the feet under the hips."""
    J, _ = K.joints(h)
    H, k = h["H"], h["H"] / 1.75
    hs = h["head"] * k ** 0.3 * 1.06
    J["_hs"] = hs
    for n in ("ankle", "heel", "ball"):
        J[n][0] += h["hips"] * 0.10
    J["knee"][0] = h["hips"] * 0.93
    J["skull"] = np.array((0, 0.004 * hs, H - 0.108 * hs))
    J["head"] = np.array((0, -0.012 * hs, J["skull"][2] - 0.062 * hs))
    return J


# ---------------------------------------------------------------- lofts: a surface through cross-sections

def curve(ts, vs, n=240):
    """A smooth way through the values vs at ts, that never overshoots them (monotone cubic)."""
    t, v = np.asarray(ts, float), np.asarray(vs, float)
    h, d = np.diff(t), np.diff(v) / np.diff(t)
    m = np.zeros_like(v)
    same = d[:-1] * d[1:] > 0
    w1, w2 = 2 * h[1:] + h[:-1], h[1:] + 2 * h[:-1]
    m[1:-1][same] = ((w1 + w2)[same] / (w1[same] / d[:-1][same] + w2[same] / d[1:][same]))
    m[0], m[-1] = d[0], d[-1]
    x = np.linspace(t[0], t[-1], n)
    i = np.clip(np.searchsorted(t, x, side="right") - 1, 0, len(h) - 1)
    q = (x - t[i]) / h[i]
    y = v[i] * (2 * q**3 - 3 * q**2 + 1) + h[i] * m[i] * (q**3 - 2 * q**2 + q) + v[i + 1] * (3 * q**2 - 2 * q**3) + h[i] * m[i + 1] * (q**3 - q**2)
    return lambda s: np.interp(s, x, y).astype(np.float32)


def loft(stations, o=(0, 0, 0), R=None, folds=(), quilt=None, n=2.2, grow=0.0, ends=0.012):
    """A surface through cross-sections along its own z axis (from o, turned by R).
    stations: (z, middle x, middle y, half-width, front, back). folds: (z, how wide, how deep (minus: a crease), toward
    which side (degrees round from the front), how narrow round it (0: all the way), slant). quilt: (spacing, depth)."""
    st = np.array(stations, dtype=float)
    st = st[np.argsort(st[:, 0])]
    z0, z1 = st[0, 0], st[-1, 0]
    cx, cy, w, fr, bk = (curve(st[:, 0], st[:, i] + (grow if i > 2 else 0)) for i in range(1, 6))
    o = np.asarray(o, np.float32)
    M = np.asarray(R if R is not None else np.eye(3), np.float32)

    def fn(x, y, z):
        p = (x - o[0], y - o[1], z - o[2])
        lx, ly, lz = (M[0, i] * p[0] + M[1, i] * p[1] + M[2, i] * p[2] for i in range(3))
        t = np.clip(lz, z0, z1)
        X, Y = lx - cx(t), ly - cy(t)
        a, b = w(t), np.where(Y > 0, fr(t), bk(t))
        u, v = np.abs(X) / a + 1e-5, np.abs(Y) / b + 1e-5
        q = (u**n + v**n) ** (1 / n)
        g = q ** (1 - n) * np.sqrt((u ** (n - 1) / a) ** 2 + (v ** (n - 1) / b) ** 2)
        d = (q - 1) / np.maximum(g, 1e-3)
        if folds or quilt:
            th = np.arctan2(X, Y)
            near = np.clip(1 - np.abs(d) / 0.05, 0, 1)
            for zf, sg, depth, toward, narrow, slant in folds:
                win = (0.5 + 0.5 * np.cos(th - math.radians(toward))) ** narrow if narrow else 1.0
                d = d - depth * win * near * np.exp(-(((lz - zf - slant * np.sin(th - math.radians(toward))) / sg) ** 2))
            if quilt:
                d = d - quilt[1] * near * (np.abs(np.sin(math.pi * lz / quilt[0])) ** 0.55 - 0.6)
        e = np.maximum(z0 - lz, lz - z1)                      # the ends, rounded over
        k = ends
        hh = np.maximum(k - np.abs(d - e), 0) / k
        return (np.maximum(d, e) + hh * hh * k * 0.25).astype(np.float32)
    r = max(st[:, 3].max() + np.abs(st[:, 1]).max(), st[:, 4].max() + np.abs(st[:, 2]).max(), st[:, 5].max() + np.abs(st[:, 2]).max()) + grow + 0.012
    cs = np.array([(x, y, z) for x in (-r, r) for y in (-r, r) for z in (z0, z1)]) @ M.T.astype(float) + o
    return fn, cs.min(0).astype(np.float32), cs.max(0).astype(np.float32)


def chain(pts, radii, n=10):
    """A smooth, tapering rope through points: (points, radii), n of them, for capsules to follow."""
    p = np.asarray(pts, float)
    t = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    s = np.linspace(0, t[-1], n)
    q = np.stack([spline(t, p[:, i], s) for i in range(3)], axis=1)
    return q, np.interp(s, np.linspace(0, t[-1], len(radii)), radii)


def spline(t, v, s):
    """Catmull-Rom through v at t, read at s."""
    t, v = np.asarray(t, float), np.asarray(v, float)
    m = np.gradient(v, t) if len(t) > 2 else np.full(len(t), (v[-1] - v[0]) / (t[-1] - t[0]))
    i = np.clip(np.searchsorted(t, s, side="right") - 1, 0, len(t) - 2)
    h = t[i + 1] - t[i]
    q = (s - t[i]) / h
    return v[i] * (2 * q**3 - 3 * q**2 + 1) + h * m[i] * (q**3 - 2 * q**2 + q) + v[i + 1] * (3 * q**2 - 2 * q**3) + h * m[i + 1] * (q**3 - q**2)


def rope(c, pts, radii, k=0.004, n=10, cut=False):
    q, r = chain(pts, radii, n)
    for a, b, ra, rb in zip(q, q[1:], r, r[1:]):
        c.add(cap(a, b, ra, rb), k, cut=cut)


def inside(f, g, k=0.006):
    """Both at once, smoothly: what's in f and in g (each a function of x, y, z)."""
    def fn(x, y, z):
        a, b = f(x, y, z), g(x, y, z)
        h = np.maximum(k - np.abs(a - b), 0) / k
        return (np.maximum(a, b) + h * h * k * 0.25).astype(np.float32)
    return fn


# ---------------------------------------------------------------- meshes: cutting along a line, ribbons and cords

def cut_along(P, F, g):
    """Cut a mesh along the line where g (a number at each point) crosses 0. Returns the part below 0 and the part above,
    each with its own points."""
    P, g = P.copy(), g.copy()
    E = np.unique(np.sort(np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), axis=1), axis=0)
    x = E[g[E[:, 0]] * g[E[:, 1]] < 0]
    t = g[x[:, 0]] / (g[x[:, 0]] - g[x[:, 1]])
    moved = np.zeros(len(P), bool)
    P0 = P.copy()
    for (i, j), q in zip(x, t):                             # a point all but on the line is put on it: no slivers
        for a, b, r in ((i, j, q), (j, i, 1 - q)):
            if r < 0.18 and not moved[a]:
                P[a], moved[a] = P0[a] + (P0[b] - P0[a]) * r, True
    g[moved] = 0
    new, at = [], {}

    def mid(i, j):
        key = (min(i, j), max(i, j))
        if key not in at:
            q = g[i] / (g[i] - g[j])
            at[key] = len(P) + len(new)
            new.append(P[i] + (P[j] - P[i]) * q)
        return at[key]
    s = np.sign(g).astype(int)
    parts = {-1: [], 1: []}
    for f in F:
        q = s[f]
        if q.min() >= 0 or q.max() <= 0:
            parts[1 if q.max() > 0 else -1].append(tuple(f))
            continue
        for r in range(3):
            a, b, c = (int(f[(r + i) % 3]) for i in range(3))
            if s[a] == 0:                                   # through a corner: two triangles
                m = mid(b, c)
                parts[s[b]].append((a, b, m))
                parts[s[c]].append((a, m, c))
                break
            if s[b] == s[c] == -s[a]:                       # one corner cut off: three
                m1, m2 = mid(a, b), mid(a, c)
                parts[s[a]].append((a, m1, m2))
                parts[s[b]] += [(m1, b, c), (m1, c, m2)]
                break
    P = np.concatenate([P, np.array(new).reshape(-1, 3)])
    out = []
    for sg in (-1, 1):
        f = np.array(parts[sg], dtype=int).reshape(-1, 3)
        use, inv = np.unique(f, return_inverse=True)
        out.append((P[use], inv.reshape(-1, 3)))
    return out


def normals(P, F):
    n = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    N = np.zeros_like(P)
    for i in range(3):
        np.add.at(N, F[:, i], n)
    return unit(N)


def sweep(Q, N, w, th, ring=((-1, -0.5), (-1, 0.55), (-0.72, 1), (0.72, 1), (1, 0.55), (1, -0.5)), loop=False):
    """A strip along points Q, its face toward N: w half-widths, th thicknesses. ring: its cross-section."""
    Q, N = np.asarray(Q, float), np.asarray(N, float)
    m, r = len(Q), len(ring)
    w, th = np.broadcast_to(w, m), np.broadcast_to(th, m)
    T = np.roll(Q, -1, 0) - np.roll(Q, 1, 0) if loop else np.gradient(Q, axis=0)
    T = unit(T)
    N = unit(N - T * (N * T).sum(1, keepdims=True))
    B = np.cross(T, N)
    P = np.concatenate([Q[i] + np.outer([a * w[i] for a, _ in ring], B[i]) + np.outer([b * th[i] for _, b in ring], N[i]) for i in range(m)])
    F = []
    for i in range(m if loop else m - 1):
        j = (i + 1) % m
        for a in range(r):
            b = (a + 1) % r
            F += [(i * r + a, i * r + b, j * r + b), (i * r + a, j * r + b, j * r + a)]
    if not loop:
        F += [(0, a + 1, a) for a in range(1, r - 1)] + [((m - 1) * r, (m - 1) * r + a, (m - 1) * r + a + 1) for a in range(1, r - 1)]
    F = np.array(F)
    c = P.mean(0) if loop else None
    vol = (P[F[:, 0]] * np.cross(P[F[:, 1]], P[F[:, 2]])).sum()
    if vol < 0:
        F = F[:, ::-1]
    del c
    return P, F


ROUND = tuple((math.cos(a), math.sin(a)) for a in np.linspace(0, math.tau, 7)[:-1][::-1])


# ---------------------------------------------------------------- the parts of a hiker

class Part:
    """Some of a hiker: a mesh, what color it is (which of the player's four colors, if any, and the shade of it), and which bones
    move it (rides: body, head, pack, handR.. or bootR..)."""
    def __init__(self, P, F, color, tint=None, rides="body", N=None, group="hiker", ao=1.0):
        self.P, self.F, self.tint, self.rides, self.group, self.ao = np.asarray(P, float), np.asarray(F, int), tint, rides, group, ao
        self.N = N if N is not None else normals(self.P, self.F)
        self.color = np.broadcast_to(np.asarray(color, float), self.P.shape).copy()


JACKET, SKIN, HAIR, PACK = range(4)


def meshed(c, name, faces, detail=None, mirror=False, at=(0, 0, 0), k=1.0):
    """A clay's surface as arrays, in place."""
    if detail:
        c.detail = detail
    ob = c.mesh(name, faces, mirror)
    ob.data.calc_loop_triangles()
    P = S.points(ob).astype(float)
    F = np.array([t.vertices for t in ob.data.loop_triangles])
    bpy.data.objects.remove(ob)
    A = np.linalg.norm(np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]), axis=1)
    return P, F[A > 1e-10]


def field_at(c, p):
    """c's field at points p, far where p is off its grid."""
    d = c.at(p)
    hi = c.lo + (c.n - 1) * c.vox
    return np.where(((p >= c.lo) & (p <= hi)).all(1), d, 0.2)


class Hiker:
    def __init__(self, hid):
        self.id, self.h = hid, WHO[hid]
        self.J = joints(self.h)
        self.H, self.k, self.f = self.h["H"], self.h["H"] / 1.75, self.h["limb"]
        self.parts, self.fields = [], []                    # fields: (clay, where, size), for the shade between parts
        self.fem = self.h["sex"] == "f"

    def add(self, *a, **kw):
        self.parts.append(Part(*a, **kw))
        return self.parts[-1]

    def surface(self, c, name, faces, regions, rides="body", group="hiker", detail=None, mirror=True, at=(0, 0, 0), k=1.0, shade=True):
        """Mesh a clay and color it. regions: [(line, color, tint)]: line(P) is below 0 where that color goes, the first that
        claims a place having it; the last has line None: everything else."""
        P, F = meshed(c, name, faces, detail, mirror)
        if shade:
            self.fields.append((c, np.asarray(at, float), k))
        made = []
        for line, color, tint in regions:
            if line is None:
                mine = (P, F)
            else:
                mine, (P, F) = cut_along(P, F, line(P))
            if not len(mine[1]):
                continue
            p, f = mine
            col = color(p) if callable(color) else color
            made.append(self.add(p * k + at, f, col, tint, rides, unit(c.slope(p)), group))
        return made

    def ribbon(self, c, pts, w, th, color, tint=None, n=24, off=0.0, rides="body", loop=False, group="hiker", ring=None):
        """A strap laid over clay c through pts."""
        q, _ = chain(pts, [1, 1], n)
        if loop:
            q = q[:-1]
        q = c.snap(q, off)
        for _ in range(2):                                  # drawn tight: it bridges hollows
            m = (np.roll(q, 1, 0) + np.roll(q, -1, 0)) / 2
            if not loop:
                m[0], m[-1] = q[0], q[-1]
            d = field_at(c, m)
            q = np.where((d > off)[:, None], m, c.snap(m, off))
        kw = {"ring": ring} if ring else {}
        ww = np.interp(np.linspace(0, 1, len(q)), np.linspace(0, 1, len(w)), w) if np.ndim(w) else w
        P, F = sweep(q, c.slope(q), ww, th, loop=loop, **kw)
        return self.add(P, F, color, tint, rides, group=group)

    # ------------------------------------------------------------ trousers

    def trousers(self):
        h, J, H, f, k = self.h, self.J, self.H, self.f, self.k
        c = K.Clay((-0.34, -0.24, 0.045 * H), (0.34, 0.24, 0.64 * H), 0.0062)
        c.of = 0
        ww, wf, wb = h["waist"]
        sw, sf, sb = h["seat"]
        c.add(loft([(0.440 * H, 0, -0.004, sw * 0.62, sf * 0.55, sb * 0.62), (0.470 * H, 0, -0.002, sw * 0.90, sf * 0.86, sb * 0.92), (0.505 * H, 0, 0, sw * 1.00, sf * 0.97, sb * 1.00),
                    (0.545 * H, 0, 0, sw * 0.97, sf, sb * 0.92), (0.590 * H, 0, 0, ww * 0.99, wf * 0.96, wb * 0.98), (0.625 * H, 0, 0, ww * 0.95, wf * 0.93, wb * 0.95)], n=2.3), 0.03)
        t = h["thigh"]
        tuck = h.get("tuck")
        z0 = 0.118 if tuck else 0.074                        # how low they come
        ay = J["ankle"][1] - 0.008 * k                       # the boot's shaft, which they hang round
        for s in (-1, 1):
            hip, knee, ank = (side(J[n], s) for n in ("hip", "knee", "ankle"))
            cx = curve([ank[2], knee[2], hip[2]], [ank[0], knee[0], hip[0]])
            x = lambda z: float(cx(z * H))  # noqa: E731
            c.add(ell((s * sw * 0.46, -sb * 0.50, 0.488 * H), (sw * 0.47, sb * 0.52, 0.056 * H)), 0.04)                 # seat
            c.add(loft([
                *([(z0 * H, x(z0), ay, 0.043 * f, 0.043 * f, 0.043 * f), (0.140 * H, x(0.14), ay, 0.047 * f, 0.045 * f, 0.050 * f)] if tuck else
                  [(z0 * H, x(z0), ay, 0.0600 * f, 0.066 * f, 0.064 * f), (0.092 * H, x(0.092), ay, 0.0595 * f, 0.063 * f, 0.063 * f), (0.130 * H, x(0.13), ay + 0.004, 0.0560 * f, 0.054 * f, 0.061 * f)]), (0.180 * H, x(0.18), -0.012, 0.057 * f, 0.051 * f, 0.062 * f),
                (0.230 * H, x(0.23) + 0.003 * s, -0.010, 0.062 * f, 0.054 * f, 0.069 * f), (0.284 * H, x(0.284), 0.002, 0.062 * f, 0.065 * f, 0.058 * f),
                (0.330 * H, x(0.33), 0.004, 0.069 * f, 0.070 * f, 0.063 * f), (0.400 * H, x(0.40) + 0.004 * s, 0.004, 0.083 * f * t, 0.079 * f * t ** 0.5, 0.077 * f * t),
                (0.460 * H, x(0.46) + 0.006 * s, 0.000, 0.092 * f * t, 0.085 * f * t ** 0.5, 0.090 * f * t), (0.510 * H, x(0.506) + 0.002 * s, -0.002, 0.086 * f * t, 0.080 * f, 0.090 * f * t)],
                folds=[(0.268 * H, 0.010, -0.0085, 180, 1.4, 0.010), (0.292 * H, 0.010, -0.0090, 180, 1.4, -0.008), (0.250 * H, 0.013, -0.0060, 160, 2, 0.02),       # behind the knee
                       (0.300 * H, 0.030, 0.0050, 0, 3, 0),                                                                       # the kneecap
                       (0.104 * H, 0.010, -0.0085 * (not tuck), 20 * s, 0.6, 0.014), (0.130 * H, 0.011, -0.0075 * (not tuck), 150 * s, 0.8, -0.016), (0.156 * H, 0.013, -0.0060, -30 * s, 1.0, 0.020),       # breaking over the boot
                       (0.440 * H, 0.014, -0.0075, -40 * s, 2.5, 0.05), (0.466 * H, 0.013, -0.0070, -35 * s, 2.5, 0.055),            # from the crotch
                       (0.436 * H, 0.012, -0.0065, 180, 2.0, 0.018)], n=2.15), 0.028)
        # two legs, parted from just under the crotch
        top, full = 0.448 * H, 0.400 * H
        half = lambda z: -0.015 + (K.GAP / 2 + 0.015) * np.clip((top - z) / (top - full), 0, 1)  # noqa: E731
        c.add(((lambda x, y, z: (np.abs(x) - half(z)) * np.ones_like(y)), (-0.03, -0.30, 0.0), (0.03, 0.30, top + 0.02)), 0.012, cut=True)
        if h["jacket"] == "fleece":                          # cargo pockets
            for s in (-1, 1):
                m = mix(side(J["hip"], s), side(J["knee"], s), 0.58)
                on = c.snap([m + (s * 0.12, 0, 0)])[0]
                c.add(box(on + (0, 0.004, 0), (0.011, 0.056, 0.074), 0.009, S.turn("Z", 3 * s) @ S.turn("Y", 4 * s)), 0.006)
                c.add(box(on + (0.003 * s, 0.004, 0.056), (0.013, 0.060, 0.022), 0.009, S.turn("Z", 3 * s) @ S.turn("Y", 4 * s)), 0.004)
        col = lin(h["trousers"])
        kz, ax = J["knee"][2], np.array(J["knee"])
        patch = lambda P: np.maximum(np.abs(P[:, 2] - kz - 0.012) - 0.078 * k, 0.012 - P[:, 1]) if h["jacket"] in ("shell", "puffy") else np.ones(len(P))  # noqa: E731
        hem = lambda P: P[:, 2] - (z0 + 0.012) * H  # noqa: E731
        joint = lambda P: 0.35 * ramp(0.12, 0.04, np.abs(P[:, 2] - kz)) + 0.25 * ramp(0.11, 0.05, np.abs(P[:, 2] - 0.47 * H))  # noqa: E731
        del ax
        self.c_legs = c
        self.surface(c, "trousers", BUDGET["trousers"], [(hem, col * 0.74, None), (patch, col * 0.74, None), (None, col, None)], detail=joint)

    # ------------------------------------------------------------ the jacket

    def torso(self, grow=0.0, folds=True, quilt=None):
        """The jacket's body: its cross-sections, up from the hem."""
        h, H = self.h, self.H
        (cw, cf, cb), (ww, wf, wb), (sw, sf, sb) = h["chest"], h["waist"], h["seat"]
        out = max(sw, ww) + 0.014
        snug = 0.006 if self.fem else 0.012
        st = [(0.512 * H, 0, 0, out + 0.004, max(sf, wf) + 0.018, sb + 0.012), (0.540 * H, 0, 0, out + 0.001, max(sf, wf) + 0.016, sb * 0.96 + 0.012),
              (0.582 * H, 0, 0, mix(ww, sw, 0.36) + 0.006, wf + 0.008, wb + 0.008), (0.612 * H, 0, 0, ww + snug, wf + snug + 0.002, wb + snug), (0.650 * H, 0, 0, mix(ww, cw, 0.35) + snug * 0.8, mix(wf, cf, 0.4) + snug * 0.8, mix(wb, cb, 0.4) + snug * 0.7),
              (0.700 * H, 0, 0, mix(ww, cw, 0.82) + 0.006, cf * 0.97 + 0.004, cb + 0.002), (0.742 * H, 0, 0, cw, cf, cb), (0.780 * H, 0, -0.004, cw * 0.93, cf * 0.84, cb * 0.94),
              (0.808 * H, 0, -0.010, cw * 0.66, cf * 0.62, cb * 0.74), (0.832 * H, 0, -0.014, cw * 0.40, cf * 0.48, cb * 0.52)]
        fo = [(0.598 * H, 0.012, -0.0050, 60, 1.2, 0.012), (0.598 * H, 0.012, -0.0050, -60, 1.2, -0.012), (0.632 * H, 0.013, -0.0042, 75, 2.0, 0.022), (0.632 * H, 0.013, -0.0042, -75, 2.0, -0.022),
              (0.668 * H, 0.014, -0.0030, 90, 2.5, 0.03), (0.668 * H, 0.014, -0.0030, -90, 2.5, -0.03), (0.553 * H, 0.016, -0.0040, 35, 3, 0.03), (0.553 * H, 0.016, -0.0040, -35, 3, -0.03)] if folds else []
        return loft(st, folds=fo, quilt=quilt, n=2.35, grow=grow)

    def sleeve(self, s, grow=0.0, quilt=None, folds=True):
        J, f = self.J, self.f * (0.95 if self.fem else 1.0)
        sh, el, wr = (side(J[n], s) for n in ("shoulder", "elbow", "wrist"))
        ax = unit(sh - wr)
        fwd = unit(np.array((0, 1, 0)) - ax * ax[1])
        R = np.stack([np.cross(fwd, ax), fwd, ax], axis=1)   # local z runs up the arm, y ahead
        L = np.linalg.norm(sh - wr)
        e = R.T @ (el - wr)
        self.arm_axis = getattr(self, "arm_axis", {})
        self.arm_axis[s] = (wr, ax, L)
        m = lambda t: (e[0], e[1]) if t == "e" else (0, 0)  # noqa: E731
        ex, ey = m("e")
        puff = 1.10 if self.h["jacket"] == "puffy" else 1.0
        st = [(-0.010, 0, 0, 0.0315 * f, 0.0345 * f, 0.0325 * f), (0.022, ex * 0.10, ey * 0.10, 0.0325 * f, 0.0355 * f, 0.0335 * f), (0.060, ex * 0.3, ey * 0.3, 0.0370 * f * puff, 0.0390 * f * puff, 0.0370 * f * puff),
              (e[2] * 0.66, ex * 0.75, ey * 0.75, 0.0430 * f * puff, 0.0440 * f * puff, 0.0430 * f * puff), (e[2], ex, ey, 0.0415 * f * puff, 0.0410 * f * puff, 0.0460 * f * puff),
              (mix(e[2], L, 0.45), ex * 0.6, ey * 0.6 + 0.002, 0.0465 * f * puff, 0.0490 * f * puff, 0.0490 * f * puff), (L - 0.060, ex * 0.12, 0.002, 0.0510 * f, 0.0570 * f, 0.0570 * f),
              (L - 0.018, 0, 0, 0.0490 * f, 0.0570 * f, 0.0580 * f), (L + 0.014 * f, -0.008 * s, 0, 0.0400 * f, 0.0470 * f, 0.0480 * f), (L + 0.030 * f, -0.016 * s, 0, 0.0250 * f, 0.0330 * f, 0.0340 * f)]
        fo = [(e[2] + 0.012, 0.010, -0.0052, 0, 1.6, 0.008), (e[2] - 0.014, 0.010, -0.0050, 10, 1.6, -0.008), (e[2] + 0.040, 0.012, -0.0036, -15, 2.0, 0.018), (e[2] - 0.042, 0.012, -0.0034, 20, 2.0, -0.016),
              (0.042, 0.010, -0.0046, 60, 0.7, 0.010), (0.072, 0.012, -0.0034, -90, 1.0, -0.012), (L - 0.095, 0.013, -0.0040, -90 * s, 1.6, 0.03)] if folds and not quilt else []
        return loft(st, wr, R, folds=fo, quilt=quilt, n=2.1, grow=grow, ends=0.010)

    def jacket(self):
        h, J, H, f, k = self.h, self.J, self.H, self.f, self.k
        c = K.Clay((-0.62, -0.26, 0.42 * H), (0.62, 0.26, 0.90 * H), 0.0060)
        c.of = 0
        cw, cf, cb = h["chest"]
        nk, puffy = h["neck"], h["jacket"] == "puffy"
        q = (0.062, 0.011) if puffy else None
        c.add(self.torso(quilt=q), 0.02)
        if h.get("bust"):
            b = h["bust"]
            for s in (-1, 1):
                c.add(ell((s * 0.056 * k, cf * 0.50, 0.722 * H), (0.060 * b, 0.052 * b, 0.054 * b), S.turn("Z", -10 * s)), 0.045)
            c.add(ell((0, cf * 0.46, 0.716 * H), (cw * 0.55, 0.048 * b, 0.046 * b)), 0.05)
        else:
            for s in (-1, 1):
                c.add(ell((s * 0.070 * k, cf * 0.46, 0.748 * H), (0.078 * k, 0.056, 0.050 * k), S.turn("Z", -12 * s)), 0.05)
        neck = J["neck"]
        for s in (-1, 1):
            sh = side(J["shoulder"], s)
            c.add(cap(neck + (s * 0.016, -0.010, 0.030), sh + (-s * 0.026, -0.004, -0.008), 0.040 * f ** 0.4, 0.043 * f ** 0.6), 0.045)         # the slope from the neck
            c.add(ell(sh + (-s * 0.052, 0.004, -0.030), (0.070, 0.070 * f ** 0.5, 0.062)), 0.04)                                          # filling the shoulder to the chest
            c.add(self.sleeve(s, quilt=q), 0.028)
        # hollow under the hem, so the cloth has an edge
        c.add(clip(self.torso(-0.016 if puffy else -0.009, False), lambda x, y, z: (z - 0.534 * H) * np.ones_like(x * y)), 0.004, cut=True)
        # the collar, standing round the neck, higher behind, open a little at the throat
        top = plane((0, 0, neck[2] + 0.068 * k), (0, 0.34, 0.94))
        thick = 0.013 if puffy else 0.007 if h["jacket"] != "fleece" else 0.010
        c.add(clip(cap((0, -0.014, neck[2] - 0.02), (0, 0.006, neck[2] + 0.12), nk + 0.012 + thick, nk + 0.010 + thick), top), 0.014)
        c.add(cap((0, -0.012, neck[2] - 0.03), (0, 0.008, neck[2] + 0.15), nk + 0.008, nk + 0.009), 0.006, cut=True)
        c.add(ell((0, nk + 0.030, neck[2] + 0.080 * k), (0.017, 0.040, 0.050)), 0.008, cut=True)
        if h["jacket"] == "shell":                 # a hood, lying back over the shoulders
            z = neck[2]
            rope(c, [(-nk - 0.022, 0.036, z + 0.010), (-nk - 0.036, -0.020, z + 0.028), (-0.052, -nk - 0.050, z + 0.034), (0, -nk - 0.066, z + 0.026), (0.052, -nk - 0.050, z + 0.034), (nk + 0.036, -0.020, z + 0.028), (nk + 0.022, 0.036, z + 0.010)],
                 (0.008, 0.020, 0.028, 0.032, 0.028, 0.020, 0.008), 0.008, 16)
        self.c_jacket = c
        # where its colors change
        one = np.ones(3)
        body = one * 0.92
        cuffs = lambda P: np.minimum(*[(P - wr) @ ax - 0.020 for wr, ax, L in self.arm_axis.values()])  # noqa: E731
        hem = lambda P: P[:, 2] - 0.527 * H  # noqa: E731
        regions = []
        if h["jacket"] == "shell":                           # a darker yoke over the shoulders and hood, dipping to the front
            yoke = lambda P: 0.776 * H - 0.05 * np.abs(P[:, 0]) / 0.2 * (P[:, 1] > 0) - P[:, 2]  # noqa: E731
            regions += [(cuffs, one * 0.46, JACKET), (yoke, one * 0.52, JACKET), (hem, one * 0.62, JACKET)]
        elif puffy:
            regions += [(cuffs, one * 0.42, JACKET), (hem, one * 0.45, JACKET)]
        elif h["jacket"] == "soft":                          # darker down the sides and under the arms
            flank = lambda P: np.maximum(np.maximum(0.092 * k + 0.12 * np.abs(P[:, 2] - 0.63 * H) - np.abs(P[:, 0]), P[:, 2] - 0.755 * H), np.abs(P[:, 0]) - cw - 0.028)  # noqa: E731
            regions += [(cuffs, one * 0.50, JACKET), (flank, one * 0.50, JACKET)]
        else:                                                # fleece: a contrasting collar, cuffs and hem
            collar = lambda P: neck[2] + 0.016 * k - 0.34 * P[:, 1] - P[:, 2] + 100 * (np.abs(P[:, 0]) > 0.10)  # noqa: E731
            regions += [(cuffs, one * 0.50, JACKET), (collar, one * 0.50, JACKET), (hem, one * 0.50, JACKET)]
        regions.append((None, body, JACKET))
        el = [side(J["elbow"], s) for s in (-1, 1)]
        detail = lambda P: np.maximum(0.45 * ramp(0.10, 0.04, np.minimum(*[np.linalg.norm(P - e, axis=1) for e in el])), 0.5 * ramp(0.14, 0.08, np.linalg.norm(P - (0, 0, neck[2] + 0.03), axis=1)))  # noqa: E731
        self.surface(c, "jacket", BUDGET["jacket"], regions, detail=detail)
        z1 = neck[2] + (0.030 if h["jacket"] != "fleece" else 0.026) * k
        zs = [(0, cf + 0.07, z) for z in np.linspace(0.519 * H if h["jacket"] != "fleece" else 0.745 * H, z1, 9)]                 # the zip, on its placket (a fleece's only to the chest)
        n = 18 if h["jacket"] != "fleece" else 10
        self.ribbon(c, zs, 0.0125, 0.0028, one * (0.70 if h["jacket"] != "puffy" else 0.60), JACKET, n)
        self.ribbon(c, zs, 0.0034, 0.0046, one * 0.12, JACKET, n)
        if h["jacket"] == "fleece":                          # a chest pocket, and its flap
            self.patch(c, (0.078 * k, 0.3, 0.728 * H), 0.034, 0.040, one * 0.50)
        elif h["jacket"] != "puffy":                         # a chest pocket's zip
            x = 0.050 * k
            self.ribbon(c, [(-x, 0.25, 0.752 * H), (-x - 0.012, 0.25, 0.724 * H), (-x - 0.020, 0.25, 0.700 * H)], 0.0032, 0.0016, one * 0.16, JACKET, 6)

    def patch(self, c, at, w, hh, color):
        """A pocket: a small cloth square lying on clay c."""
        n = 6
        g = np.array([(at[0] + w * (2 * i / n - 1), at[1], at[2] + hh * (2 * j / n - 1)) for j in range(n + 1) for i in range(n + 1)])
        q = g.copy()
        for _ in range(60):                                   # in from the front, straight back
            q[:, 1] -= np.clip(field_at(c, q), -0.01, 0.02) * 0.8
        e = np.array([max(abs(2 * i / n - 1), abs(2 * j / n - 1)) for j in range(n + 1) for i in range(n + 1)])
        q[:, 1] += np.where(e > 0.99, -0.003, 0.0045)
        F = []
        for j in range(n):
            for i in range(n):
                a = j * (n + 1) + i
                F += [(a, a + n + 2, a + 1), (a, a + n + 1, a + n + 2)]
        F = np.array(F)
        if normals(q, F)[:, 1].mean() < 0:
            F = F[:, ::-1]
        self.add(q, F, color, JACKET)

    # ------------------------------------------------------------ the pack and its straps

    def pack(self):
        h, H, k = self.h, self.H, self.k
        cw, cf, cb = h["chest"]
        p = k ** 0.7
        back = -(cb + 0.012)
        m = np.array((0, back - 0.082 * p, 0.688 * H))
        c = K.Clay(m - (0.24, 0.17, 0.33), m + (0.24, 0.13, 0.30), 0.0055)
        c.of = 0
        lo, hi = -0.235 * p, 0.185 * p
        st = [(lo, 0, 0.004, 0.118 * p, 0.066 * p, 0.066 * p), (lo + 0.05, 0, 0, 0.138 * p, 0.080 * p, 0.088 * p), (0, 0, 0, 0.146 * p, 0.082 * p, 0.096 * p), (hi - 0.03, 0, 0, 0.138 * p, 0.080 * p, 0.086 * p), (hi + 0.02, 0, 0, 0.122 * p, 0.074 * p, 0.074 * p)]
        c.add(loft(st, m, n=3.6, ends=0.05, folds=[(0.10 * p, 0.014, -0.004, 200, 2, 0.02), (0.135 * p, 0.014, -0.004, 160, 2, -0.02)]), 0.01)
        c.add(K.stuffed(box(m + (0, -0.090 * p, -0.095 * p), (0.100 * p, 0.034 * p, 0.098 * p), 0.030 * p), 0.012), 0.006)               # the front pocket
        for s in (-1, 1):
            c.add(K.stuffed(box(m + (s * 0.142 * p, 0.0, -0.140 * p), (0.030 * p, 0.056 * p, 0.080 * p), 0.024 * p), 0.008), 0.005)     # side pockets
        lid = loft([(0, 0, 0, 0.142 * p, 0.090 * p, 0.108 * p), (0.030 * p, 0, 0, 0.150 * p, 0.094 * p, 0.114 * p), (0.066 * p, 0, 0.004, 0.128 * p, 0.080 * p, 0.090 * p), (0.082 * p, 0, 0.006, 0.090 * p, 0.056 * p, 0.060 * p)],
                   m + (0, 0, hi - 0.018), S.turn("X", -5), n=3.2, ends=0.018)
        c.add(lid, 0.003)
        lidz = m[2] + hi - 0.012
        P = lambda dark: np.ones(3) * dark  # noqa: E731
        isfront = lambda P_: np.maximum(np.abs(P_[:, 0]) - 0.104 * p, np.maximum(P_[:, 1] - (m[1] - 0.093 * p), P_[:, 2] - (m[2] + 0.008)))  # noqa: E731
        self.surface(c, "pack", BUDGET["pack"], [(lambda q: lidz - q[:, 2], P(0.68), PACK), (isfront, P(0.74), PACK), (None, P(0.95), PACK)], rides="pack")
        self.c_pack = c
        web, pad = lin("#26282a"), lin("#34373a")
        # the sleeping pad, rolled up underneath, and its two straps
        r, z, y = 0.054 * p, m[2] + lo - 0.030 * p, m[1] - 0.006
        x = np.linspace(-0.190 * p, 0.190 * p, 9)
        g = np.linspace(0, math.tau, 15)[:-1]
        prof = np.interp(np.abs(x), [0, 0.176 * p, 0.190 * p], [r, r, r * 0.90])
        for a in (-0.085 * p, 0.085 * p):
            prof[np.argmin(np.abs(x - a))] *= 0.95
        Pp = np.array([(xi, y + ri * math.cos(a), z + ri * math.sin(a)) for xi, ri in zip(x, prof) for a in g])
        Fp = [(i * 14 + a, i * 14 + (a + 1) % 14, (i + 1) * 14 + (a + 1) % 14) for i in range(8) for a in range(14)] + [(i * 14 + a, (i + 1) * 14 + (a + 1) % 14, (i + 1) * 14 + a) for i in range(8) for a in range(14)]
        self.add(Pp, self.out(Pp, np.array(Fp)), lin("#5f7a5c"), rides="pack")
        for s in (-1, 1):                                    # its ends: the roll seen end on
            rings = [(r * 0.90, 0.36), (r * 0.62, 0.36), (r * 0.60, 0.9), (r * 0.30, 0.9), (r * 0.28, 0.36), (0.001, 0.36)]
            Pe = np.array([(s * (0.190 * p + (0.0025 if i else 0)), y + a * math.cos(t), z + a * math.sin(t)) for i, (a, _) in enumerate(rings) for t in g])
            Fe = [f for i in range(5) for a in range(14) for f in ((i * 14 + a, i * 14 + (a + 1) % 14, (i + 1) * 14 + (a + 1) % 14), (i * 14 + a, (i + 1) * 14 + (a + 1) % 14, (i + 1) * 14 + a))]
            Fe = np.array(Fe)
            if (np.cross(Pe[Fe[:, 1]] - Pe[Fe[:, 0]], Pe[Fe[:, 2]] - Pe[Fe[:, 0]])[:, 0] * s).sum() < 0:
                Fe = Fe[:, ::-1]
            self.add(Pe, Fe, np.repeat([lin("#5f7a5c") * d for _, d in rings], 14, axis=0), rides="pack", N=np.tile((s * 1.0, 0, 0), (len(Pe), 1)))
            a = s * 0.085 * p
            Q = np.array([(a, y + (r + 0.001) * math.cos(t), z + (r + 0.001) * math.sin(t)) for t in np.linspace(0, math.tau, 17)[:-1]])
            self.add(*sweep(Q, Q - (a, y, z), 0.011, 0.004, loop=True), web, rides="pack")
            # and the lid's, down the back
            x0 = s * 0.066 * p
            self.ribbon(c, [(x0, m[1] - 0.10, lidz + 0.075 * p), (x0, m[1] - 0.16, lidz + 0.02 * p), (x0, m[1] - 0.15, lidz - 0.04 * p), (x0, m[1] - 0.17, m[2] + 0.055 * p), (x0, m[1] - 0.16, m[2] + 0.012 * p)],
                        0.0095, 0.004, web, n=11, rides="pack")
            b = c.snap([(x0, m[1] - 0.17, lidz - 0.075 * p)], 0.004)[0]
            self.block(b, (0.015, 0.005, 0.012), lin("#6b6d6c"), "pack")
        # a bottle in one side pocket
        bx, by, bz = 0.158 * p, m[1] + 0.002, m[2] - 0.095 * p
        prof = [(0, 0.0315), (0.090, 0.0315), (0.104, 0.027), (0.112, 0.018), (0.116, 0.021), (0.140, 0.021), (0.143, 0.017), (0.144, 0.0005)]
        Pb = np.array([(bx + a * math.cos(t), by + a * math.sin(t), bz + zz) for zz, a in prof for t in np.linspace(0, math.tau, 13)[:-1]])
        Fb = np.array([f for i in range(7) for a in range(12) for f in ((i * 12 + a, i * 12 + (a + 1) % 12, (i + 1) * 12 + (a + 1) % 12), (i * 12 + a, (i + 1) * 12 + (a + 1) % 12, (i + 1) * 12 + a))])
        self.add(Pb, self.out(Pb, Fb), np.repeat([lin("#9fb0b4") if i < 4 else lin("#2b2d2f") for i in range(8)], 12, axis=0), rides="pack")
        # ---- what holds it on: padded shoulder straps, a strap across the chest, and the hip belt
        j, ww, wf, wb = self.c_jacket, *h["waist"]
        for s in (-1, 1):
            sx = 0.092 * k if not self.fem else 0.086 * k
            pts = [(s * 0.066, back + 0.012, 0.782 * H), (s * 0.076, -0.060, 0.850 * H), (s * 0.084, 0.000, 0.852 * H), (s * sx, cf * 0.80, 0.800 * H), (s * (sx + 0.010), cf + 0.06, 0.745 * H), (s * (sx + 0.018), cf + 0.05, 0.700 * H), (s * (sx + 0.034), cf + 0.02, 0.664 * H)]
            self.ribbon(j, pts, (0.024, 0.026, 0.027, 0.026, 0.025, 0.023, 0.016), 0.011, pad, n=16)
            pts = [(s * (sx + 0.032), cf + 0.02, 0.668 * H), (s * (cw * 0.90), cf * 0.62, 0.642 * H), (s * (cw + 0.02), 0.0, 0.624 * H), (s * (cw * 0.86), -cb * 0.95, 0.612 * H)]
            self.ribbon(j, pts, 0.0095, 0.004, web, n=12, off=0.001)
            e = j.snap([(s * (sx + 0.032), cf + 0.02, 0.667 * H)], 0.009)[0]
            self.block(e, (0.014, 0.005, 0.010), lin("#6b6d6c"), "body", j.slope(np.array([e]))[0])
        z = 0.752 * H
        self.ribbon(j, [(-0.080 * k, cf + 0.08, z), (-0.03, cf + 0.08, z - 0.002), (0.03, cf + 0.08, z - 0.002), (0.080 * k, cf + 0.08, z)], 0.0075, 0.004, web, n=11, off=0.006)
        e = j.snap([(0, cf + 0.08, z - 0.002)], 0.010)[0]
        self.block(e, (0.015, 0.005, 0.010), lin("#6b6d6c"), "body")
        z = 0.584 * H
        a = np.linspace(-math.pi, math.pi, 13)
        pts = [(math.sin(t) * (ww + 0.05), math.cos(t) * (wf + 0.05), z - 0.006 * math.cos(t)) for t in a]
        w = [0.016 if abs(t) > 2.6 else 0.027 if abs(t) > 1.15 else 0.013 for t in a]
        self.ribbon(j, pts, w, 0.008, pad, n=27, loop=True)
        e = j.snap([(0, wf + 0.08, z - 0.006)], 0.010)[0]
        self.block(e, (0.024, 0.006, 0.016), lin("#7a7c7a"), "body")

    @staticmethod
    def out(P, F):
        """F with every triangle facing out from the middle."""
        c = P.mean(0)
        n = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
        if (n * (P[F].mean(1) - c)).sum() < 0:
            return F[:, ::-1]
        return F

    def block(self, at, half, color, rides, n=(0, 1, 0)):
        """A buckle: a small block, its corners taken off."""
        n = unit(np.asarray(n, float) if rides != "pack" else np.array((0, -1.0, 0)))
        x = unit(np.cross((0, 0, 1), n))
        R = np.stack([x, n, np.cross(x, n)], axis=1)
        q = []
        for y, a in ((-1, 1), (0.3, 1), (1, 0.78)):
            for u, v in ((-1, -0.6), (-0.7, -1), (0.7, -1), (1, -0.6), (1, 0.6), (0.7, 1), (-0.7, 1), (-1, 0.6)):
                q.append((u * a * half[0], y * half[1], v * a * half[2]))
        P = np.array(q) @ R.T + at
        F = [f for i in range(2) for a in range(8) for f in ((i * 8 + a, i * 8 + (a + 1) % 8, (i + 1) * 8 + (a + 1) % 8), (i * 8 + a, (i + 1) * 8 + (a + 1) % 8, (i + 1) * 8 + a))]
        F += [(16, 16 + a, 17 + a) for a in range(1, 7)]
        F = np.array(F)
        self.add(P, self.out(P, F), color, rides=rides)

    # ------------------------------------------------------------ hands and boots

    def hands(self):
        h, J = self.h, self.J
        J["_frames"] = {}
        for s, t in ((1, "R"), (-1, "L")):
            c, F = K.hand(h, J, s)
            J["_frames"]["hand" + t] = F
            nails = None
            self.surface(c, "hand" + t, BUDGET["hand"], [(nails, lambda p: np.ones(3) * (0.95, 0.89, 0.835), SKIN)], rides="hand" + t, mirror=False, shade=False)

    def boots(self):
        h, J, H = self.h, self.J, self.H
        k = self.k * (1.05 if not self.fem else 0.96)
        leather, sole = lin(h["boots"]), lin("#1f1d1b")
        for s, t in ((1, "R"), (-1, "L")):
            a = side(J["ankle"], s)
            R = S.turn("Z", -3 * s)
            A = lambda x, y, z: np.array((a[0], a[1], 0)) + R @ (np.array((x * s, y, z)) * (k, k, 1))  # noqa: E731
            top = (0.104 if h.get("tuck") else 0.098) * H
            c = K.Clay(np.array((a[0] - 0.12, a[1] - 0.14, -0.012)), np.array((a[0] + 0.12, a[1] + 0.27, top + 0.045)), 0.0026)
            c.of = 0
            o = np.array((a[0], a[1], 0))
            # the upper: cross-sections from the heel to the toe
            Rf = R @ np.stack([(1, 0, 0), (0, 0, 1), (0, 1, 0)], axis=1)       # local z ahead, y up
            half = lambda z, x, up, w: (z * k, x * s * k, 0.030, w * k, up - 0.030, 0.030)  # noqa: E731
            c.add(loft([half(-0.092, 0, 0.066, 0.030), half(-0.075, 0, 0.092, 0.041), half(-0.03, 0, 0.104, 0.043), half(0.025, 0.001, 0.100, 0.043), half(0.070, 0.002, 0.082, 0.046),
                        half(0.115, 0.002, 0.068, 0.051), half(0.150, 0.000, 0.063, 0.050), half(0.182, -0.004, 0.056, 0.041), half(0.202, -0.007, 0.044, 0.024)], o, Rf, n=2.4, ends=0.016), 0.012)
            c.add(loft([(0.055, 0, -0.012 * k, 0.043 * k, 0.052 * k, 0.050 * k), (0.085, 0, -0.012 * k, 0.041 * k, 0.050 * k, 0.047 * k), (top - 0.018, 0, -0.010 * k, 0.044 * k, 0.049 * k, 0.047 * k), (top, 0, -0.010 * k, 0.046 * k, 0.050 * k, 0.048 * k)],
                       o, R, n=2.2, ends=0.008), 0.022)
            # the sole, waisted at the instep, with a heel
            st = [(-0.098, 0, 0.034), (-0.075, 0, 0.044), (-0.02, 0, 0.043), (0.04, 0.001, 0.042), (0.10, 0.003, 0.053), (0.15, 0, 0.053), (0.185, -0.004, 0.044), (0.208, -0.008, 0.026)]
            c.add(loft([(y * k, x * s * k, 0.012, w * k, 0.014, 0.0135) for y, x, w in st], o, Rf, n=4, ends=0.012), 0.003)
            c.add(box(A(0, 0.030, -0.002), (0.07 * k, 0.018 * k, 0.0085), 0.004, R), 0.004, cut=True)
            c.add(cap(A(0, -0.010, top - 0.050), A(0, -0.010, top + 0.06), 0.034 * k, 0.036 * k), 0.004, cut=True)
            loc = lambda P: (P - o) @ R / k  # noqa: E731
            toe = lambda P: np.maximum(0.146 - 0.35 * np.abs(loc(P)[:, 0]) - loc(P)[:, 1], P[:, 2] - 0.060)  # noqa: E731
            heel = lambda P: np.maximum(loc(P)[:, 1] + 0.052, P[:, 2] - 0.070)  # noqa: E731
            collar = lambda P: top - 0.020 - P[:, 2]  # noqa: E731
            tongue = lambda P: np.maximum(np.abs(loc(P)[:, 0]) - 0.0165, np.maximum(0.018 - loc(P)[:, 1], np.maximum(loc(P)[:, 1] - 0.118, 0.05 - P[:, 2])))  # noqa: E731
            self.surface(c, "boot" + t, BUDGET["boot"], [(lambda P: P[:, 2] - 0.0255, sole, None), (collar, leather * 0.55, None), (toe, leather * 0.50, None), (heel, leather * 0.62, None), (tongue, leather * 0.55, None), (None, leather, None)],
                         rides="boot" + t, mirror=False)
            for i in range(5):                                # laces, across the tongue
                y = 0.106 - 0.018 * i
                q = np.array([A(x, y - abs(x) * 0.10, 0.125) for x in np.linspace(-0.021, 0.021, 5)])
                for _ in range(50):                           # straight down onto the tongue
                    q[:, 2] -= np.clip(field_at(c, q) - 0.0006, -0.006, 0.006) * 0.8
                self.add(*sweep(q, c.slope(q), 0.0030, 0.0034, ROUND), lin("#c9a46a"), rides="boot" + t)
            if not h.get("tuck"):
                continue
            # the sock, turned down over the boot's top, the trousers tucked into it
            zs = [(top - 0.030, 0.0395), (top - 0.002, 0.0415), (top + 0.004, 0.0465), (top + 0.016, 0.0490), (top + 0.028, 0.0480), (top + 0.034, 0.0470), (top + 0.060, 0.0525), (top + 0.082, 0.0590), (top + 0.090, 0.0590), (top + 0.092, 0.0440)]
            g = np.linspace(0, math.tau, 21)[:-1]
            P = np.array([A(r * math.cos(b), -0.010 + r * 1.06 * math.sin(b), z) for z, r in zs for b in g])
            F = np.array([f for i in range(len(zs) - 1) for b in range(20) for f in ((i * 20 + b, i * 20 + (b + 1) % 20, (i + 1) * 20 + (b + 1) % 20), (i * 20 + b, (i + 1) * 20 + (b + 1) % 20, (i + 1) * 20 + b))])
            self.add(P, self.out(P, F), lin(h["sock"]), rides="boot" + t)

    # ------------------------------------------------------------ the head

    def head(self):
        """Sculpted round the skull's middle at one size, 23 cm from crown to chin, and put in place grown by `head`. A drawn face,
        not a photographed one: the planes of a real head, large clear eyes, and few, clean features."""
        h, J = self.h, self.J
        fc, fem = h["face"], self.fem
        W, jaw, chin, nose, lips, cheek = (fc[n] for n in ("wide", "jaw", "chin", "nose", "lips", "cheek"))
        at, hs = J["skull"], J["_hs"]
        c = K.Clay((-0.115, -0.145, -0.250), (0.115, 0.150, 0.125), 0.0018)
        c.of = 0
        c.add(ell((0, -0.016, 0.022), (0.0745 * W, 0.0960, 0.0850)), 0.02)                                                     # the skull
        cz = -0.1235 - 0.004 * (chin - 1)
        # the face, from the forehead to the chin: z, half-width, how far forward
        face = [(cz, 0.016 * jaw ** 0.6, 0.066), (-0.114, 0.030 * jaw ** 0.8, 0.0800 + 0.004 * (chin - 1)), (-0.100, 0.0405 * jaw, 0.0830), (-0.080, 0.0515 * jaw ** 0.9, 0.0850), (-0.056, 0.0600 * jaw ** 0.5 * cheek ** 0.5, 0.0865),
                (-0.034, 0.0655 * cheek ** 0.5, 0.0875), (-0.010, 0.0680, 0.0860), (0.012, 0.0695, 0.0895 + (0 if fem else 0.0016)), (0.034, 0.0690, 0.0880), (0.058, 0.0640, 0.0765), (0.080, 0.0500, 0.0560)]
        f0 = loft([(z, 0, 0, w * W, y, 0.045) for z, w, y in face], n=2.35, ends=0.016)
        under = plane((0, 0.072, cz + 0.004), (0, -0.30, -0.95))                                                               # under the jaw, up to its corner
        c.add((inside(f0[0], under, 0.016), f0[1], f0[2]), 0.030)
        for s in (-1, 1):
            c.add(ell((s * 0.0465 * W, 0.056, -0.034), (0.0175 * cheek, 0.0225, 0.0200)), 0.028)                              # cheeks
            c.add(cap((s * 0.012, 0.0850, 0.0120), (s * 0.048 * W, 0.0700, 0.0140), 0.0085, 0.0070), 0.014) if not fem else None  # brow ridge
        # the neck, down into the collar
        nk = h["neck"] / hs
        c.add(loft([(-0.250, 0, -0.022, nk * 1.10, nk * 1.0, nk * 1.05), (-0.180, 0, -0.018, nk * 0.98, nk * 0.96, nk * 1.0), (-0.120, 0, -0.012, nk * 0.96, nk * 0.95, nk * 1.05), (-0.060, 0, -0.010, nk * 1.0, nk * 0.9, nk * 1.15)], n=2.1), 0.016)
        if not fem:
            c.add(ell((0, 0.0245, -0.158), (0.007, 0.0065, 0.012)), 0.018)
        # the eyes: each a ball in a shallow hollow, lids over it, and an almond opening
        self.eyes_(c, W, fc["eyes"])
        # the nose
        t = nose
        c.add(cap((0, 0.0840, 0.0060), (0, 0.1010 + 0.004 * (t - 1), -0.0340), 0.0062 * t, 0.0078 * t), 0.012)
        c.add(ell((0, 0.1035 + 0.010 * (t - 1), -0.0415), (0.0098 * t, 0.0098 * t, 0.0088 * t)), 0.008)
        for s in (-1, 1):
            c.add(ell((s * 0.0125 * t, 0.0940, -0.0445), (0.0072 * t, 0.0090, 0.0064 * t)), 0.007)
            c.add(ell((s * 0.0062 * t, 0.1010, -0.0512), (0.0032, 0.0046, 0.0022)), 0.0025, cut=True)
        # the mouth: closed, a trace of a smile
        mw, mz = 0.0245 * lips ** 0.5 * W, -0.0765
        self.mouth = lambda x: (mz + 0.0052 * (np.abs(x) / mw) ** 2.2, np.sqrt(np.maximum(0.0905**2 - (x * 1.35) ** 2, 1e-6)) - 0.0022)  # height and depth of the line where the lips meet
        X = np.linspace(-1, 1, 9)
        mz_, my_ = self.mouth(X * mw)
        full = 0.0046 * lips
        c.add(ell((0, 0.078, mz), (0.030, 0.0115, 0.0200)), 0.018)
        for i in range(8):
            r = lambda q: full * (1 - 0.72 * abs(q) ** 1.6)  # noqa: E731
            a, b = X[i], X[i + 1]
            c.add(cap((a * mw, my_[i] - 0.0022, mz_[i] + r(a) * 0.75), (b * mw, my_[i + 1] - 0.0022, mz_[i + 1] + r(b) * 0.75), r(a), r(b)), 0.004)
            c.add(cap((a * mw * 0.92, my_[i] - 0.0024, mz_[i] - r(a) * 1.0), (b * mw * 0.92, my_[i + 1] - 0.0024, mz_[i + 1] - r(b) * 1.0), r(a) * 1.22, r(b) * 1.22), 0.004)
        for i in range(8):
            c.add(cap((X[i] * mw * 1.06, my_[i] + 0.0030, mz_[i]), (X[i + 1] * mw * 1.06, my_[i + 1] + 0.0030, mz_[i + 1]), 0.0014, 0.0014), 0.0024, cut=True)
        c.add(ell((0, 0.0925, mz - 0.0165), (0.013, 0.0055, 0.0042)), 0.006, cut=True)                                         # under the lower lip
        # ears
        for s in (-1, 1):
            R = S.turn("Z", -20 * s) @ S.turn("X", -10)
            e = np.array((s * 0.0735 * W, -0.008, -0.020))
            c.add(ell(e, (0.0085, 0.0165, 0.0270), R), 0.006)
            c.add(ell(e + (s * 0.0010, 0.004, -0.021), (0.0065, 0.0080, 0.0095)), 0.006)                                      # lobe
            c.add(ell(e + (s * 0.0075, 0.002, 0.003), (0.0056, 0.0098, 0.0170), R), 0.003, cut=True)
        self.c_head = c
        # colors
        lipc = np.array((0.90, 0.60, 0.58)) if fem else np.array((0.88, 0.70, 0.67))
        E = [np.array((s * self.eye_at[0], self.eye_at[1], self.eye_at[2])) for s in (-1, 1)]

        def skin(P):
            col = np.ones((len(P), 3)) * (0.97, 0.91, 0.855)
            blush = np.maximum(ramp(0.030, 0.006, np.linalg.norm((np.abs(P) * (1, 1, 0) + P * (0, 0, 1) - (0.045 * W, 0.066, -0.036)) * (1, 0.8, 1.2), axis=1)) * (0.75 if fem else 0.45),
                               ramp(0.018, 0.004, np.linalg.norm(P - (0, 0.110, -0.040), axis=1)) * 0.55)
            blush = np.maximum(blush, ramp(0.068, 0.076, np.abs(P[:, 0])) * (np.abs(P[:, 2] + 0.02) < 0.035) * (P[:, 1] < 0.02) * 0.5)
            col *= 1 - blush[:, None] * (0.0, 0.20, 0.22)
            d = np.min([np.linalg.norm((P - e) * (1, 1, 1.25), axis=1) for e in E], axis=0)
            col *= 1 - 0.13 * ramp(0.030, 0.016, d)[:, None]
            if not fem and not h["beard"]:
                stub = ramp(-0.055, -0.080, P[:, 2]) * ramp(0.0, 0.05, P[:, 1]) * ramp(-0.140, -0.122, P[:, 2])
                col *= 1 - stub[:, None] * (0.10, 0.08, 0.05)
            return col

        def lipline(P):
            x = P[:, 0]
            zz, _ = self.mouth(x)
            q = np.clip(1 - (np.abs(x) / mw) ** 2.0, 0, 1)
            bow = 0.0014 * np.exp(-((x / 0.0034) ** 2))
            up, low = zz + (full * 1.75) * q ** 0.8 - bow, zz - (full * 2.35) * q ** 0.7
            return np.maximum(np.maximum(P[:, 2] - up, low - P[:, 2]), np.maximum(np.abs(x) - mw, 0.05 - P[:, 1]))

        def detail(P):
            f = ramp(0.066, 0.040, np.linalg.norm((P - (0, 0.085, -0.035)) * (1.0, 1.0, 0.78), axis=1)) * 0.55
            e = np.max([ramp(0.026, 0.017, np.linalg.norm(P - q, axis=1)) for q in E], axis=0)
            m = ramp(0.032, 0.020, np.linalg.norm((P - (0, 0.09, mz)) * (0.9, 1, 1.6), axis=1))
            ears = ramp(0.034, 0.020, np.linalg.norm(np.abs(P) * (1, 0, 0) + P * (0, 1, 1) - (0.075, -0.008, -0.02), axis=1)) * 0.4
            return np.max([f, e * 0.9, m * 0.85, ears], axis=0) * (P[:, 1] > -0.05)
        self.surface(c, "head", BUDGET["head"], [(lipline, lipc, SKIN), (None, skin, SKIN)], rides="head", detail=detail, at=at, k=hs)
        put = lambda P: np.asarray(P) * hs + at  # noqa: E731
        q, _ = chain(np.stack([X * mw * 1.02, my_ + 0.0002, mz_], 1), [1, 1], 13)
        q = c.snap(q, 0.0002)
        w = 0.0012 * (1 - 0.6 * np.abs(np.linspace(-1, 1, 13)) ** 2)
        P, F = sweep(q, c.slope(q), w, 0.0012)
        self.add(put(P), F, (0.16, 0.05, 0.045), SKIN, "head", ao=0)
        self.eye_parts(put)
        self.brows(c, put)

    def eyes_(self, c, W, size):
        r = 0.0152 * size
        self.eye_r, self.eye_at = r, np.array((0.0318 * W, 0.0668 - 0.4 * (r - 0.0152), -0.0070))
        a, up, low = r * 1.03, r * (0.55 if self.fem else 0.50), r * 0.46
        tilt = 5 if self.fem else 2
        self.lid = (a, up, low, tilt)
        for s in (-1, 1):
            e = self.eye_at * (s, 1, 1)
            c.add(ell(e + (0, 0.0235, 0.0015), (0.0200, 0.0110, 0.0125)), 0.014, cut=True)                                    # the hollow
            c.add(ell(e, r * 1.10), 0.0045)                                                                                    # lids
            R = S.turn("Y", -tilt * s)

            def almond(x, y, z, e=e, R=R):
                u, v = (R[0, 0] * (x - e[0]) + R[2, 0] * (z - e[2])), (R[0, 2] * (x - e[0]) + R[2, 2] * (z - e[2]))
                ru, rl = (a * a + up * up) / (2 * up), (a * a + low * low) / (2 * low)
                d = np.maximum(np.sqrt(u * u + (v - up + ru) ** 2) - ru, np.sqrt(u * u + (v + low - rl) ** 2) - rl)
                return np.maximum(d, e[1] + 0.25 * r - y).astype(np.float32)
            c.add((almond, (e - (a, 0, a)).astype(np.float32), (e + (a, 0.05, a)).astype(np.float32)), 0.0012, cut=True)

    def lidline(self, s, height, out, n=9, reach=1.0, flick=0.0):
        """Points along a lid: an arc over the eye rising to `height` at its middle, `out` eye-radii from its middle."""
        a, _, _, tilt = self.lid
        e, r = self.eye_at * (s, 1, 1), self.eye_r
        a = a * reach
        R = S.turn("Y", -tilt * s)
        u = np.linspace(-a, a, n)
        rr = (a * a + height * height) / (2 * abs(height))
        v = np.sign(height) * (np.sqrt(np.maximum(rr * rr - u * u, 0)) - rr + abs(height))
        y = np.sqrt(np.maximum((r * out) ** 2 - u * u - v * v, (0.35 * r) ** 2))
        p = np.stack([u, y, v], 1)
        if flick:
            p[-1 if s > 0 else 0] += (s * flick, -flick * 0.3, flick * 0.7)
        return p @ np.asarray(R, float).T + e

    def eye_parts(self, put):
        """The eyeballs, a point of light in each, and the lashes."""
        h, r, m = self.h, self.eye_r, 14
        iris = lin(h["eye"])
        white = np.array((0.80, 0.78, 0.75))
        rings = ((13.5, (0.004, 0.004, 0.004)), (13.6, iris * 0.75), (26, iris * 1.5), (32.0, iris * 0.8), (33, iris * 0.22), (36, iris * 0.22), (37, white), (70, white * 0.93))
        a, up, low, tilt = self.lid
        for s in (-1, 1):
            e = self.eye_at * (s, 1, 1)
            P, Cc = [(0, 1, 0)], [rings[0][1]]
            for deg, col in rings:
                t = math.radians(deg)
                for i in range(m):
                    b = math.tau * i / m
                    P.append((math.sin(t) * math.cos(b), math.cos(t), math.sin(t) * math.sin(b)))
                    k = 1 - 0.38 * ramp(0.20, 0.62, P[-1][2])                                                               # in the upper lid's shade
                    Cc.append(np.array(col) * k)
            F = [(0, 1 + (i + 1) % m, 1 + i) for i in range(m)]
            for j in range(len(rings) - 1):
                for i in range(m):
                    p, q = 1 + j * m + i, 1 + j * m + (i + 1) % m
                    F += [(p, q, q + m), (p, q + m, p + m)]
            P = np.array(P)
            self.add(put(P * r + e), F, np.array(Cc), None, "head", N=P, ao=0)
            # the light in them, up and to one side in both alike
            d = unit(np.array((-0.17, 1, 0.20)))
            x = unit(np.cross(d, (0, 0, 1)))
            y = np.cross(x, d)
            L = np.array([d * r * 1.012] + [d * r * 1.006 + (x * math.cos(b) + y * math.sin(b)) * r * 0.125 for b in np.linspace(0, math.tau, 9)[:-1]])
            Fl = np.array([(0, 1 + i, 1 + (i + 1) % 8) for i in range(8)])
            self.add(put(L + e), self.out(np.concatenate([L, [d * 0]]), Fl), (1, 1, 1), None, "head", N=np.tile(d, (9, 1)), ao=0)
            # lashes: a dark line along the upper lid, winging out a little for the women
            n = 11
            q = self.lidline(s, up * 1.05, 1.115, n, 1.02, 0.0024 if self.fem else 0)
            t = np.linspace(0, 1, n) if s > 0 else np.linspace(1, 0, n)                                                       # 0 at the nose
            w = (0.0016 if self.fem else 0.0010) * (0.35 + 0.65 * np.sin(np.pi * np.clip(t * 0.72 + 0.10, 0, 1)) ** 0.8) * (1 if self.fem else 0.95)
            P, F = sweep(q, q - e, w, 0.0011)
            self.add(put(P), F, (0.012, 0.009, 0.008), None, "head", ao=0)
            q = self.lidline(s, -low * 1.05, 1.10, 9, 0.98)
            P, F = sweep(q, q - e, 0.0006, 0.0005)
            self.add(put(P), F, (0.52, 0.34, 0.30), SKIN, "head", ao=0)

    def brows(self, c, put):
        b, W = self.h["face"]["brow"], self.h["face"]["wide"]
        fem = self.fem
        for s in (-1, 1):
            pts = [(s * 0.0130 * W, 0.12, 0.0150 + 0.0015 * fem), (s * 0.024 * W, 0.12, 0.0180 + 0.002 * fem), (s * 0.037 * W, 0.11, 0.0185 + 0.0025 * fem), (s * 0.0515 * W, 0.095, 0.0120 + 0.002 * fem)]
            q, _ = chain(pts, [1, 1], 10)
            for _ in range(80):
                q[:, 1] -= np.clip(field_at(c, q), -0.004, 0.004) * 0.7
            w = 0.0046 * b ** 0.7 * np.interp(np.linspace(0, 1, 10), [0, 0.12, 0.45, 0.8, 1], [0.45, 0.95, 1.0, 0.62, 0.12])
            P, F = sweep(q, c.slope(q), w, 0.0028 * b ** 0.4, ((-1, -0.6), (-0.8, 0.5), (0, 1), (0.8, 0.5), (1, -0.6)))
            self.add(put(P), F, (0.62, 0.62, 0.62), HAIR, "head", ao=0)

    # ------------------------------------------------------------ hair, beard and hats

    def hair(self):
        """Sculpted in locks. The whole of it is `hat_none`; what shows below each hat goes with that hat."""
        h, J = self.h, self.J
        W, at, hs = h["face"]["wide"], J["skull"], J["_hs"]
        lo, hi = (-0.125, -0.190, -0.215), (0.125, 0.140, 0.150)
        c = K.Clay(lo, hi, 0.0020)
        c.of = 0
        skull = K.frozen(self.c_head, lo, hi)
        st = h["hair"]
        hl = 0.066 if not self.fem else 0.063                                                                                 # the hairline over the brows
        front = lambda x, y, z: (y - 0.076) * 0.50 - (z - hl) * 0.87 + 0.28 * np.maximum(np.abs(x) - 0.038, 0)  # noqa: E731
        burn = {"swept": -0.034, "crop": -0.075}.get(st, 0.002)                                                               # how low the sideburns come

        def cover(x, y, z):
            """Below 0 where hair grows: back from the forehead, or back from the temples, the two run together in a curve."""
            a = front(x, y, z)
            b = y - (0.036 if not self.fem else 0.040) + 0.30 * np.maximum(z - 0.02, 0) + (0.45 * np.maximum(0.034 - z, 0) if self.fem else 0)
            b = np.maximum(b, np.where(y > 0.010, burn - z + 0.5 * (y - 0.030), -1.0))
            b = np.maximum(b, np.where(z < -0.020, y + 0.014 - 0.5 * (z + 0.03), -1.0) if st != "crop" else -1.0)              # and not forward under the ear
            hh = np.maximum(0.022 - np.abs(a - b), 0) / 0.022
            return np.minimum(a, b) - hh * hh * 0.0055

        def shell(t, keep, fade=0.010):
            def fn(x, y, z):
                kp = keep(x, y, z)
                th = t(x, y, z) if callable(t) else t
                return np.maximum(skull(x, y, z) - th * np.clip(-kp / fade, 0, 1) ** 0.6, kp).astype(np.float32)
            return fn, np.array(lo, np.float32) + 0.01, np.array(hi, np.float32) - 0.01
        ear = lambda x, y, z: 0.030 - np.sqrt((y + 0.006) ** 2 + ((z + 0.022) * 0.85) ** 2)  # noqa: E731  room round the ears
        nape = lambda z0, tip: (lambda x, y, z: (z0 + tip * y - z) * 0.95)  # noqa: E731
        on = lambda p, off=0.0: K.Clay.snap(self.c_head, [p], off)[0]  # noqa: E731
        g = self.c_head

        def lock(pts, radii, off, k=0.0032, n=9):
            """A lock of hair: through points put `off` above the scalp (a number each, or None to leave one where it is)."""
            q = [np.array(p, float) if o is None else g.snap([p], o)[0].astype(float) for p, o in zip(pts, off)]
            rope(c, q, radii, k, n)
        if st == "swept":                                    # short at the sides, longer on top, swept up and across from a side parting
            c.add(shell(lambda x, y, z: 0.0045 + 0.005 * ramp(0.0, 0.05, z), lambda x, y, z: np.maximum(np.maximum(cover(x, y, z), nape(-0.062, -0.10)(x, y, z)), ear(x, y, z))), 0.004)
            for i, y0 in enumerate(np.linspace(0.074, -0.052, 8)):                                                            # from the parting over to the other side
                e = i / 7
                lift, j = 0.019 - 0.014 * e, 0.003 * ((i * 37) % 5 - 2) / 2
                z0 = 0.066 + 0.045 * math.sin(math.pi * min(e * 1.25 + 0.05, 1)) ** 0.8 - 0.022 * max(e - 0.7, 0) / 0.3
                lock([(-0.046, y0 * 0.86 - 0.006, z0 - 0.004), (-0.018, y0 * 1.04 + 0.004, z0 + 0.012), (0.026, y0 * 1.02 + 0.002 + j, z0 + 0.008), (0.058, y0 * 0.84 - 0.008, z0 - 0.016), (0.072, y0 * 0.70 - 0.014, 0.022 + j - 0.01 * e)],
                     (0.0080, 0.0130, 0.0145, 0.0125, 0.0050), (0.001, lift, lift * 0.85, 0.008, 0.001), 0.0045, 11)
        elif st == "crop":
            c.add(shell(lambda x, y, z: 0.0060 + 0.006 * ramp(0.0, 0.06, z), lambda x, y, z: np.maximum(np.maximum(cover(x, y, z) - 0.001, nape(-0.064, -0.10)(x, y, z)), ear(x, y, z))), 0.004)
            for i, x0 in enumerate(np.linspace(-0.048, 0.048, 8)):
                j = 0.005 * ((i * 53) % 7 - 3) / 3
                lock([(x0, 0.074 - 0.12 * abs(x0) + j, 0.072), (x0 * 1.02, 0.050, 0.100), (x0, -0.004 + j, 0.115), (x0 * 0.9, -0.060, 0.098)], (0.0050, 0.0105, 0.0105, 0.005), (0.002, 0.0060, 0.0050, 0.001), 0.006, 9)
        elif st == "ponytail":                               # drawn back to a high tail
            tie = np.array((0, -0.100, 0.076))
            c.add(shell(lambda x, y, z: 0.0055 + 0.004 * ramp(0.0, 0.06, z), lambda x, y, z: np.maximum(np.maximum(cover(x, y, z), nape(-0.074, -0.35)(x, y, z)), ear(x, y, z))), 0.004)
            for i, t in enumerate(np.linspace(-1, 1, 11)):                                                                    # combed from the hairline to the tie
                ang = t * 1.62
                p0 = (math.sin(ang) * 0.074 * W, 0.012 + 0.050 * math.cos(ang), 0.068 - 0.058 * abs(t) ** 2.2)
                mid_ = (math.sin(ang) * 0.076, -0.030 + 0.030 * math.cos(ang), 0.100 - 0.082 * abs(t) ** 1.7)
                lock([p0, mid_, (math.sin(ang) * 0.032, -0.086, 0.086 - 0.030 * abs(t))], (0.0050, 0.0125, 0.0080), (-0.004, 0.0005, 0.002), 0.0040, 9)
            for t in np.linspace(-1, 1, 5):                                                                                  # and up from the nape
                lock([(t * 0.052, -0.066 + 0.02 * abs(t), -0.070), (t * 0.050, -0.098, -0.020), (t * 0.016, -0.100, 0.056)], (0.0050, 0.0110, 0.008), (-0.004, 0.000, 0.002), 0.0040, 8)
            for i, (dx, dz) in enumerate(((0, 0.010), (0.014, 0.0), (-0.014, 0.0), (0.008, -0.012), (-0.008, -0.012))):
                e = 1 - 0.12 * i
                rope(c, [tie + (dx * 0.3, 0.004, dz * 0.3), tie + (dx, -0.026, dz + 0.026), tie + (dx * 1.6, -0.058, dz + 0.004), tie + (dx * 1.7, -0.066, dz - 0.066 * e), tie + (dx * 1.1, -0.052, -0.150 * e), tie + (dx * 0.3 + 0.004, -0.060, -0.226 * e)],
                     (0.0085, 0.0165, 0.0200, 0.0195, 0.0145, 0.0020), 0.0045, 15)
            for s in (-1, 1):                                                                                                # a strand let fall by the face
                q = [np.array(v) * (s, 1, 1) for v in ((0.040, 0.066, 0.066), (0.062, 0.052, 0.047), (0.0735, 0.042, 0.012), (0.0755, 0.038, -0.030), (0.0690, 0.046, -0.066))]
                rope(c, q, (0.0060, 0.0070, 0.0062, 0.0050, 0.0012), 0.004, 13)
        elif st == "bob":                                    # parted at one side, falling to the jaw and turning under
            part = -0.026
            c.add(shell(lambda x, y, z: 0.010, lambda x, y, z: np.maximum(cover(x, y, z), nape(-0.070, -0.10)(x, y, z))), 0.004)
            for i, t in enumerate(np.linspace(0, 1, 17)):
                a = math.radians(-146 + 292 * t) + math.pi                                                                   # round the back, from one side of the face to the other
                sx, sy = math.sin(a), math.cos(a)
                near = max(0.0, sy)                                                                                           # toward the face
                r = 0.0165
                z1 = -0.118
                lock([(part * 0.8 + 0.010 * sx, 0.020 + 0.035 * sy, 0.112), (sx * 0.066, -0.008 + 0.072 * sy, 0.070), (sx * 0.0830 * W, -0.014 + 0.090 * sy * (1 if sy < 0 else 0.62), 0.004),
                      (sx * 0.0850 * W, -0.014 + 0.089 * sy * (1 if sy < 0 else 0.60), -0.052), (sx * 0.0740 * W, -0.012 + 0.078 * sy * (1 if sy < 0 else 0.68), z1)],
                     (0.010, 0.0160, r * 1.05, r * 1.10, 0.0105), (0.003, 0.004, None, None, None), 0.0060, 12)
            # the fringe, swept from the parting across the forehead, both ways
            lock([(part, 0.066, 0.092), (0.012, 0.086, 0.066), (0.046, 0.074, 0.040), (0.070, 0.050, 0.008), (0.080, 0.036, -0.030)], (0.009, 0.0130, 0.0130, 0.0110, 0.0060), (0.003, 0.004, 0.004, 0.005, 0.007), 0.004, 12)
            lock([(part, 0.056, 0.098), (0.020, 0.074, 0.082), (0.054, 0.056, 0.054), (0.076, 0.030, 0.012)], (0.010, 0.0140, 0.0140, 0.010), (0.004, 0.006, 0.006, 0.006), 0.004, 10)
            lock([(part, 0.066, 0.092), (-0.044, 0.074, 0.062), (-0.066, 0.052, 0.026), (-0.077, 0.038, -0.020)], (0.009, 0.0120, 0.0110, 0.0060), (0.003, 0.004, 0.005, 0.006), 0.004, 10)
            s_, (x, y, z) = c._part(c.lo, c.lo + c.vox * (c.n - 1))                                                           # cut level, a little longer toward the face
            c.d = inside(lambda *_: c.d, lambda x, y, z: -0.094 - 0.10 * y - z, 0.010)(x, y, z)
        self.c_hair = c
        tone = lambda P: np.ones(3) * (0.70 + 0.22 * ramp(-0.05, 0.11, P[:, 2]))[:, None] * (1 + 0.10 * K.wobble(P * (1, 0.4, 0.4), 120, 2))[:, None]  # noqa: E731
        put = lambda P: np.asarray(P) * hs + at  # noqa: E731
        full = [(None, tone, HAIR)]
        self.surface(c, "hair", BUDGET["hair"], full, rides="head", group="hat_none", at=at, k=hs, mirror=False)
        if st == "ponytail":
            t = np.linspace(0, math.tau, 13)[:-1]
            Q = np.array([(0.0135 * math.cos(a), -0.112 - 0.008 * math.sin(a), 0.088 + 0.0110 * math.sin(a)) for a in t])
            for grp in ("hat_none", "hat_cap"):
                self.add(put(sweep(Q, Q - (0, -0.112, 0.088), 0.0050, 0.0045, loop=True)[0]), sweep(Q, Q - (0, -0.112, 0.088), 0.0050, 0.0045, loop=True)[1], lin("#7a2f2a"), rides="head", group=grp, ao=0)
        if h["beard"]:
            b = K.Clay((-0.10, -0.04, -0.175), (0.10, 0.13, 0.012), 0.0019)
            b.of = 0
            mw = 0.0245
            keep = lambda x, y, z: np.maximum.reduce([z + 0.069 - 0.60 * np.maximum(np.abs(x) - 0.026, 0) - 1.2 * np.maximum(np.abs(x) - 0.060, 0) * np.ones_like(y), 0.016 + 0.42 * np.maximum(-0.056 - z, 0) - y + 0.0 * x, -(z + 0.150) * np.ones_like(x * y)])  # noqa: E731
            fn = lambda x, y, z: np.maximum(skull(x, y, z) - 0.0115 * np.clip(-keep(x, y, z) / 0.030, 0, 1) ** 0.8, keep(x, y, z)).astype(np.float32)  # noqa: E731
            b.add((fn, np.array((-0.095, -0.03, -0.165), np.float32), np.array((0.095, 0.125, 0.005), np.float32)), 0.004)
            for i, t in enumerate(np.linspace(-1, 1, 11)):                                                                    # locks, down and in to the chin
                x = t * 0.060 * W
                y0 = 0.080 * math.sqrt(max(1 - (t * 0.86) ** 2, 0)) + 0.004
                p = [(x, y0 + 0.02, -0.086 + 0.030 * abs(t)), (x * 0.90, y0 + 0.016, -0.112 + 0.022 * abs(t)), (x * 0.62, y0 * 0.92, -0.146 + 0.022 * abs(t) + 0.004 * ((i * 31) % 3 - 1))]
                q = [g.snap([p[0]], 0.002)[0], g.snap([p[1]], 0.005)[0], np.array(p[2])]
                rope(b, q, (0.0050, 0.0120, 0.0065), 0.007, 7)
            zc, yc = self.mouth(np.array(0.0))
            b.add(ell((0, float(yc) + 0.004, float(zc) - 0.0030), (mw * 0.98, 0.024, 0.0092)), 0.003, cut=True)                 # clear of the mouth
            for s in (-1, 1):                                                                                                # the moustache
                q = [np.array((s * 0.002, 0.0965, -0.0625)), np.array((s * 0.014, 0.0945, -0.0660)), np.array((s * 0.027, 0.0850, -0.0755)), np.array((s * 0.034, 0.0760, -0.0900))]
                rope(b, q, (0.0050, 0.0066, 0.0056, 0.0030), 0.003, 9)
            self.surface(b, "beard", BUDGET["beard"], [(None, lambda P: np.ones(3) * (0.66 + 0.16 * ramp(-0.15, -0.05, P[:, 2]))[:, None], HAIR)], rides="head", at=at, k=hs)
        self.hats(put)

    def hats(self, put):
        """Each hat, fitted to the head over flattened hair, with the hair that shows below it."""
        h = self.h
        W, at, hs = h["face"]["wide"], self.J["skull"], self.J["_hs"]
        up = 0.010 if self.h["hair"] != "crop" else 0.007
        R = np.array((0.0745 * W + up, 0.0960 + up, 0.0850 + up))
        mid = np.array((0, -0.014, 0.022))
        dome = lambda g=0.0, dz=0.0: ell(mid + (0, 0, dz), R + g)  # noqa: E731
        c = {}
        # ---- the bush hat: a pinched crown, a band, and a wide brim turned down at the front and back
        b = K.Clay((-0.215, -0.235, -0.030), (0.215, 0.215, 0.165), 0.0026)
        b.of = 0
        tilt = lambda y: -0.06 * y  # noqa: E731
        rim = 0.042
        crown = loft([(rim - 0.010, 0, -0.012, R[0] + 0.005, R[1] + 0.007, R[1] + 0.003), (rim + 0.030, 0, -0.012, R[0] + 0.002, R[1] + 0.002, R[1]), (rim + 0.062, 0, -0.012, R[0] * 0.90, R[1] * 0.90, R[1] * 0.92), (rim + 0.088, 0, -0.012, R[0] * 0.70, R[1] * 0.76, R[1] * 0.80)], n=2.2, ends=0.026)
        b.add(crown, 0.003)
        b.add(ell((0, -0.014, rim + 0.096), (0.013, 0.070, 0.017)), 0.016, cut=True)                                          # the crease on top
        for s in (-1, 1):
            b.add(ell((s * 0.056, 0.046, rim + 0.080), (0.017, 0.026, 0.024)), 0.020, cut=True)                                # and the pinches at the front

        def brim(x, y, z):
            q = np.sqrt((x / 0.176) ** 2 + ((y + 0.010) / 0.196) ** 2)
            sag = 0.030 * q ** 2 * (0.35 + 0.65 * (y + 0.01) ** 2 / (x * x + (y + 0.01) ** 2 + 1e-5)) - 0.020 * q ** 3 * (x * x / (x * x + (y + 0.01) ** 2 + 1e-5))
            d1 = np.abs(z - rim + 0.004 + sag) - 0.0030
            d2 = (q - 1) * 0.18
            return (np.sqrt(np.maximum(d1, 0) ** 2 + np.maximum(d2, 0) ** 2) + np.minimum(np.maximum(d1, d2), 0) - 0.0015).astype(np.float32)
        b.add((brim, np.array((-0.185, -0.215, 0.0), np.float32), np.array((0.185, 0.195, 0.07), np.float32)), 0.008)
        hollow = ell(mid + (0, 0, -0.012), R - 0.003)
        b.add(clip(hollow, lambda x, y, z: (z - rim - 0.022) * np.ones_like(x * y)), 0.003, cut=True)
        del tilt
        felt, band = lin("#8a7450"), lin("#3b2a1c")
        c["bush"] = (b, [(None, felt, None)], rim - 0.004)
        # ---- the beanie: ribbed, with a deep turned-up cuff
        b = K.Clay((-0.125, -0.145, -0.040), (0.125, 0.130, 0.165), 0.0021)
        b.of = 0
        slope = lambda y: 0.16 * (y + 0.014)  # noqa: E731  lower behind than at the brow
        base = 0.020
        knit = ell(mid + (0, -0.006, 0.006), R + (0.006, 0.006, 0.016))
        b.add(((lambda x, y, z: np.maximum(knit[0](x, y, z) + 0.0015 * np.cos(np.arctan2(x, y + 0.014) * 40) * np.clip((0.115 - z) / 0.05, 0, 1), base - 0.004 + slope(y) - z).astype(np.float32)), knit[1], knit[2]), 0.003)
        cuff = ell(mid + (0, -0.004, -0.010), R + (0.0125, 0.0125, 0.040))
        b.add(((lambda x, y, z: inside(lambda x, y, z: cuff[0](x, y, z) + 0.0017 * np.cos(np.arctan2(x, y + 0.014) * 40), lambda x, y, z: np.abs(z - slope(y) - base - 0.014) - 0.0185, 0.010)(x, y, z)), cuff[1], cuff[2]), 0.0025)
        b.add(clip(ell(mid + (0, 0, -0.010), R - 0.0005), lambda x, y, z: (z - base - 0.030) * np.ones_like(x * y)), 0.003, cut=True)
        wool, turn = lin("#4c5a66"), lin("#3a4650")
        c["beanie"] = (b, [(lambda P: np.maximum(P[:, 2] - slope(P[:, 1]) - base - 0.0315, 0.02 - np.hypot(P[:, 0], P[:, 1] + 0.014)), turn, None), (None, wool, None)], base)
        # ---- the cap: a rounded front, a curved peak, a button on top
        b = K.Clay((-0.125, -0.140, -0.020), (0.125, 0.205, 0.150), 0.0022)
        b.of = 0
        rm = lambda y: 0.034 + 0.10 * (y + 0.014)  # noqa: E731
        d0 = ell(mid + (0, 0.002, 0.004), R + (0.0025, 0.0045, 0.010))
        b.add(((lambda x, y, z: np.maximum(d0[0](x, y, z) + 0.0010 * np.exp(-((np.arctan2(np.abs(x), y + 0.014) % (math.pi / 3) - math.pi / 6) / 0.03) ** 2), rm(y) - z).astype(np.float32)), d0[1], d0[2]), 0.003)

        def peak(x, y, z):
            q = np.sqrt((x / 0.078) ** 2 + (np.maximum(y - 0.066, 0) / 0.098) ** 2)
            d1 = np.abs(z - 0.0475 + 3.3 * x * x + 0.16 * (y - 0.08)) - 0.0022
            d2 = np.maximum((q - 1) * 0.078, 0.060 - y)
            return (np.sqrt(np.maximum(d1, 0) ** 2 + np.maximum(d2, 0) ** 2) + np.minimum(np.maximum(d1, d2), 0) - 0.0014).astype(np.float32)
        b.add((peak, np.array((-0.085, 0.05, 0.005), np.float32), np.array((0.085, 0.175, 0.06), np.float32)), 0.005)
        b.add(clip(ell(mid + (0, 0, -0.008), R - 0.0005), lambda x, y, z: (z - 0.058) * np.ones_like(x * y)), 0.003, cut=True)
        b.add(ell(mid + (0, 0.002, 0.004 + R[2] + 0.010), (0.0075, 0.0075, 0.0040)), 0.002)
        cloth = lin("#5d6b3f")
        c["cap"] = (b, [(None, cloth, None)], 0.036)
        for name, (cl, regions, z0) in c.items():
            self.surface(cl, "hat " + name, BUDGET["hat"], regions, rides="head", group="hat_" + name, at=at, k=hs, shade=False)
            if name == "bush":                                # its band
                t = np.linspace(0, math.tau, 25)[:-1]
                Q = cl.snap(np.array([(math.sin(a) * (R[0] + 0.012), -0.012 + math.cos(a) * (R[1] + 0.012), rim + 0.019) for a in t]), 0.0)
                n = np.stack([np.sin(t), np.cos(t), 0 * t], 1)
                Pb, Fb = sweep(Q, n, 0.0085, 0.0028, loop=True)
                self.add(put(Pb), Fb, band, rides="head", group="hat_bush", ao=0)
            # the hair under it: pressed flat inside the hat, as it is below
            e = K.Clay(self.c_hair.lo, self.c_hair.lo + self.c_hair.vox * (self.c_hair.n - 1), self.c_hair.vox)
            e.d = self.c_hair.d.copy()
            e.parts, e.of = self.c_hair.parts, 0
            s, (x, y, z) = e._part(e.lo, e.lo + e.vox * (e.n - 1))
            rise = {"bush": 0 * y, "beanie": slope(y), "cap": 0.10 * (y + 0.014)}[name]
            head = ell(mid, R - 0.005)[0](x, y, z)
            tail = (y < -0.112 - 0.0 * x) if h["hair"] == "ponytail" and name == "cap" else np.zeros_like(x * y * z, bool)      # a cap lets the tail through
            above = np.clip((z - z0 - rise + 0.010) / 0.012, 0, 1)                                                              # 0 below the hat, 1 in it
            press = np.where(tail, -1.0, head * above - (1 - above) * 0.05)
            e.d = np.maximum(e.d, press).astype(np.float32)
            e.d = np.maximum(e.d, np.where(tail, -1.0, z - z0 - rise - 0.022)).astype(np.float32)                                  # and none of it where it can't be seen
            if h["hair"] == "ponytail" and name != "cap":     # under the others it's tied low, at the nape
                e.d = np.maximum(e.d, np.where(y < -0.108, 0.02, -1.0) * np.ones_like(e.d)).astype(np.float32)
                for dx, dz in ((0, 0.006), (0.012, 0.0), (-0.012, 0.0), (0.0, -0.008)):
                    rope(e, [(dx * 0.6, -0.082, -0.030 + dz), (dx, -0.112, -0.040 + dz), (dx * 1.5, -0.134, -0.082 + dz), (dx * 1.3, -0.132, -0.135), (dx * 0.4, -0.124, -0.196)], (0.012, 0.0110, 0.0170, 0.0145, 0.0020), 0.0045, 12)
                t = np.linspace(0, math.tau, 13)[:-1]
                m_, ax = np.array((0, -0.111, -0.041)), unit(np.array((0, -0.94, -0.34)))
                v = np.cross(ax, (1, 0, 0))
                Q = np.array([m_ + 0.0185 * math.cos(a) * np.array((1, 0, 0)) + 0.0135 * math.sin(a) * v for a in t])
                self.add(put(sweep(Q, Q - m_, 0.0045, 0.0040, loop=True)[0]), sweep(Q, Q - m_, 0.0045, 0.0040, loop=True)[1], lin("#7a2f2a"), rides="head", group="hat_" + name, ao=0)
            tone = lambda P: np.ones(3) * (0.70 + 0.22 * ramp(-0.05, 0.11, P[:, 2]))[:, None]  # noqa: E731
            self.surface(e, "hair under " + name, round(BUDGET["hair"] * 0.6), [(None, tone, HAIR)], rides="head", group="hat_" + name, at=at, k=hs, mirror=False, shade=False)

    # ------------------------------------------------------------ all of it

    def make(self, only=None):
        if only == "head":
            self.head()
            self.hair()
        else:
            self.trousers()
            self.jacket()
            self.pack()
            self.hands()
            self.boots()
            self.head()
            self.hair()
        self.shade()
        return self

    def shade(self):
        """Darken each point by how closed in it is: creases, under the collar, behind the straps."""
        for p in self.parts:
            if not p.ao:
                continue
            total = np.zeros(len(p.P))
            reach = (0.006, 0.014, 0.030, 0.060)
            for r in reach:
                q = p.P + p.N * r
                d = np.full(len(q), r)
                for c, at, k in self.fields:
                    if c is getattr(self, "c_hair", None) and p.group not in ("hiker", "hat_none"):
                        continue
                    d = np.minimum(d, field_at(c, ((q - at) / k).astype(np.float32)) * k)
                total += np.clip(d / r, 0, 1) / len(reach)
            low = 0.40 if p.tint != SKIN else 0.58
            p.color = p.color * (low + (1 - low) * np.clip(total * 1.08, 0, 1) ** 0.9)[:, None]

    def groups(self):
        """The parts put together by mesh: {name: (P, F, N, detail, tints, base, [(rides, how many points)])}."""
        out = {}
        for p in self.parts:
            out.setdefault(p.group, []).append(p)
        made = {}
        for g, ps in out.items():
            at, F = 0, []
            for p in ps:
                F.append(p.F + at)
                at += len(p.P)
            T = np.zeros((at, 4))
            col = np.concatenate([p.color for p in ps])
            chosen = np.concatenate([np.full(len(p.P), -1 if p.tint is None else p.tint) for p in ps])
            for t in range(4):
                T[chosen == t, t] = 1
            has = (chosen >= 0)[:, None]
            made[g] = (np.concatenate([p.P for p in ps]), np.concatenate(F), np.concatenate([p.N for p in ps]), np.where(has, col, 0), T, np.where(has, 0, col), [(p.rides, len(p.P)) for p in ps])
        return made


# ---------------------------------------------------------------- bones

def weights(H, rig, names):
    """The clothes' weights: worked out once on a plain figure (jacket and trousers as one), and read off it by everything worn, so
    a strap moves just as the cloth under it does."""
    h, J = H.h, H.J
    c = K.Clay((-0.62, -0.26, 0.05 * H.H), (0.62, 0.26, 0.90 * H.H), 0.0085)
    c.of = 0
    s, (x, y, z) = c._part(c.lo, c.lo + c.vox * (c.n - 1))
    p = np.stack([a.ravel() for a in np.broadcast_arrays(x, y, z)], 1).astype(np.float32)
    c.d = np.minimum(field_at(H.c_jacket, p), field_at(H.c_legs, p)).reshape(c.n).astype(np.float32)
    c.parts = [(0, lambda x, y, z: x * 0, np.array(c.lo), np.array(c.lo))]
    P, F = meshed(c, "plain", 9000)
    me = bpy.data.meshes.new("plain")
    me.from_pydata(P.tolist(), [], F.tolist())
    ob = bpy.data.objects.new("plain", me)
    bpy.context.scene.collection.objects.link(ob)
    W = K.heat(ob, rig, names)
    bpy.data.objects.remove(ob)
    apart = np.clip((0.440 * H.H - P[:, 2]) / (0.025 * H.H), 0, 1)
    for tag, wrong in (("L", P[:, 0] > 0), ("R", P[:, 0] < 0)):
        for bn in ("thigh", "shin", "foot"):
            W[wrong, names.index(bn + tag)] *= 1 - apart[wrong]
    lost = W.sum(1) < 0.01
    W[lost, names.index("spine")] = 1
    W /= W.sum(1, keepdims=True)
    tree = BVHTree.FromPolygons([Vector(v) for v in P], F.tolist())

    def at(Q):
        out = np.zeros((len(Q), len(names)))
        for i, q in enumerate(Q):
            loc, _, f, _ = tree.find_nearest(Vector(q))
            a, b, d = P[F[f]]
            v0, v1, v2 = b - a, d - a, np.array(loc) - a
            d00, d01, d11, d20, d21 = v0 @ v0, v0 @ v1, v1 @ v1, v2 @ v0, v2 @ v1
            den = max(d00 * d11 - d01 * d01, 1e-14)
            u, w = (d11 * d20 - d01 * d21) / den, (d00 * d21 - d01 * d20) / den
            out[i] = np.clip(1 - u - w, 0, 1) * W[F[f][0]] + np.clip(u, 0, 1) * W[F[f][1]] + np.clip(w, 0, 1) * W[F[f][2]]
        return out / np.maximum(out.sum(1, keepdims=True), 1e-9)
    return at


def assemble(hid):
    """A hiker on their skeleton, with every move: (meshes by name, rig, clip lengths, H)."""
    H = Hiker(hid).make()
    h, J = H.h, H.J
    heads, tails, parents = K.skeleton(h, J)
    names = list(heads)
    rig = MV.rig("hiker_" + hid, parents, heads, tails)
    on_body = weights(H, rig, names)
    tint = {k: tuple(lin(v)) for k, v in h["show"].items()}
    obs = {}
    for g, (P, F, N, Cc, T, B, rides) in H.groups().items():
        W, at = [], 0
        for r, n in rides:
            p = P[at:at + n]
            at += n
            if r == "pack":
                w = np.zeros((n, len(names)))
                w[:, names.index("chest")], w[:, names.index("spine")] = 0.8, 0.2
            elif r == "body":
                w = on_body(p)
            else:
                w = K.weigh(h, J, r, p, names)
            W.append(w)
        obs[g] = K.skinned(g, P, F, N, Cc, T, B, np.concatenate(W), names, rig, K.tinted(Cc, T, B, tint))
    poser = MV.Poser({k: v for k, v in J.items() if k[0] != "_"}, K.CLAV(h), h["H"], hang(h, J))
    lengths = BM.animate(rig, poser)
    J["_k"] = poser.k
    print(f"{hid}:", ", ".join(f"{k} {len(v.data.polygons)}" for k, v in obs.items()), "triangles")
    return obs, rig, lengths, H


def hang(h, J):
    """How far out the arms hang, to lie along the body, not in it: degrees."""
    sh, H = J["shoulder"], h["H"]
    past = lambda half, arm, z: math.degrees(math.atan2(half + arm * h["limb"] - sh[0], sh[2] - z * H))  # noqa: E731
    return max(6.0, past(h["waist"][0] + 0.012, 0.044, 0.618), past(max(h["seat"][0], h["waist"][0]) + 0.018, 0.036, 0.530))


# ---------------------------------------------------------------- pictures

def stage(res=(760, 1160), samples=24):
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE"
    sc.eevee.taa_render_samples = samples
    sc.eevee.use_raytracing = True
    sc.view_settings.view_transform = "Standard"
    m = bpy.data.materials.new("floor")
    n = C.Nodes(m)
    b = n.new("ShaderNodeBsdfPrincipled")
    b.inputs["Base Color"].default_value = (0.30, 0.31, 0.27, 1)
    b.inputs["Roughness"].default_value = 1
    n.link(b.outputs[0], n.out.inputs["Surface"])
    me = bpy.data.meshes.new("floor")
    me.from_pydata([(-30, -30, 0), (30, -30, 0), (30, 30, 0), (-30, 30, 0)], [], [(0, 1, 2, 3)])
    me.materials.append(m)
    sc.collection.objects.link(bpy.data.objects.new("floor", me))
    for name, e, ang, rot, col in (("sun", 3.0, 0.12, (52, 0, 148), (1, 0.95, 0.87)), ("rim", 1.4, 0.3, (62, 0, -45), (0.75, 0.85, 1))):
        li = bpy.data.lights.new(name, "SUN")
        li.energy, li.angle, li.color = e, ang, col
        o = bpy.data.objects.new(name, li)
        o.rotation_euler = [math.radians(a) for a in rot]
        sc.collection.objects.link(o)
    sc.world = bpy.data.worlds.new("w")
    sc.world.use_nodes = True
    bg = sc.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value, bg.inputs[1].default_value = (0.55, 0.62, 0.70, 1), 0.8
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.render.resolution_x, sc.render.resolution_y = res
    return sc, cam


def shown():
    m = bpy.data.materials.get("hiker") or bpy.data.materials.new("hiker")
    n = C.Nodes(m)
    b = n.new("ShaderNodeBsdfPrincipled")
    a = n.new("ShaderNodeAttribute", attribute_name="Show")
    n.link(a.outputs["Color"], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = 0.8
    n.link(b.outputs[0], n.out.inputs["Surface"])
    return m


def shoot(sc, cam, path, frm, to, lens=85):
    K.shoot(sc, cam, path, frm, to, lens)


def faces(ids, out, hat="none"):
    for hid in ids:
        C.reset()
        shown()
        H = Hiker(hid).make("head")
        tint = {k: tuple(lin(v)) for k, v in H.h["show"].items()}
        for g, (P, F, N, Cc, T, B, _) in H.groups().items():
            if g not in ("hiker", "hat_" + hat):
                continue
            ob = K.to_mesh(g, P, F, N, K.tinted(Cc, T, B, tint))
            ob.data.color_attributes[0].name = "Show"
            print(hid, g, len(F))
        sc, cam = stage((560, 640))
        sk, hs = H.J["skull"], H.J["_hs"]
        for name, d in (("front", (0, 1.30, -0.02)), ("three", (0.80, 1.02, 0.03)), ("side", (1.30, 0.03, 0.0)), ("behind", (-0.85, -1.0, 0.18))):
            shoot(sc, cam, f"{out}/{hid}_f_{name}.png", tuple(sk + np.array(d) * hs), tuple(sk + np.array((0, -0.01 if name != "side" else -0.02, -0.03)) * hs), 100)


def eye_shot(ids, out):
    """A close look at an eye."""
    faces(ids, out)
    H = Hiker(ids[-1])
    sk, hs = H.J["skull"], H.J["_hs"]
    shoot(bpy.context.scene, bpy.context.scene.camera, f"{out}/eye.png", tuple(sk + np.array((0.25, 1.2, 0.0)) * hs), tuple(sk + np.array((0.015, 0, -0.03)) * hs), 230)


def pose(rig, clip_, u, lengths):
    rig.animation_data.action = bpy.data.actions[clip_]
    bpy.context.scene.frame_set(round(u * lengths[clip_] * MV.FPS))


def show_hat(obs, hat):
    for n, o in obs.items():
        o.hide_render = n.startswith("hat_") and n != "hat_" + hat


def looks(ids, out, hat="none"):
    for hid in ids:
        C.reset()
        shown()
        obs, rig, lengths, H = assemble(hid)
        show_hat(obs, hat)
        sc, cam = stage()
        sc.render.fps = MV.FPS
        pose(rig, "idle", 0.0, lengths)
        z = H.H * 0.5
        for name, d in (("front", (0, 6.2)), ("three", (3.9, 4.8)), ("side", (6.2, 0.3)), ("back", (-3.7, -5.0))):
            shoot(sc, cam, f"{out}/{hid}_{name}.png", (d[0], d[1], z + 0.12), (0, 0, z), 95)


def poses(ids, out, hat="none"):
    for hid in ids:
        C.reset()
        shown()
        obs, rig, lengths, H = assemble(hid)
        show_hat(obs, hat)
        sc, cam = stage((460, 560), 12)
        sc.render.fps = MV.FPS
        z = H.H
        only = os.environ.get("HIKER_SHOTS")
        for clip_, u in (("walk", 0.12), ("walk", 0.4), ("jog", 0.12), ("run", 0.36), ("chop", 0.30), ("chop", MV.CHOP_AT), ("sit", 0.1), ("crawl", 0.25), ("ride", 0.1), ("tread", 0.2), ("breast", 0.3), ("swim", 0.8),
                         ("jump", 0.5), ("climb", 0.31), ("bench", 0.18), ("helm", 0.1), ("fish", 0.1), ("eat", MV.BITES[0] / MV.EAT)):
            if only and clip_ not in only.split(","):
                continue
            pose(rig, clip_, u, lengths)
            shoot(sc, cam, f"{out}/{hid}_p_{clip_}_{round(u * 100):02d}.png", (4.2, 3.4, z * 0.66), (0, 0.08, z * 0.46), 62)


def build(ids):
    """The models, and what the game must know of them (hikers.json: each hiker's part is put into it, so build one at a time)."""
    os.makedirs(OUT, exist_ok=True)
    C.MODEL_OUT = OUT
    path = os.path.join(OUT, "hikers.json")
    for hid in ids:
        C.reset()
        obs, rig, lengths, H = assemble(hid)
        body = obs.pop("hiker")
        info = K.export(hid, H.h, body, obs, rig, lengths, H.J, H.eye_at[2] * H.J["_hs"] + H.J["skull"][2])
        all_ = json.load(open(path)) if os.path.exists(path) else {}
        all_.setdefault("hikers", {})[hid] = info
        all_.update(chopAt=round(MV.CHOP * MV.CHOP_AT, 3), skins=K.SKINS, hairs=K.HAIRS)
        with open(path, "w") as f:
            json.dump(all_, f, indent=1)



def moves(ids):
    """Work the clips out afresh on the bare skeleton, and put them into the finished models in place of their old ones."""
    import graft
    C.MODEL_OUT = OUT
    path = os.path.join(OUT, "hikers.json")
    for hid in ids:
        C.reset()
        h = WHO[hid]
        J = joints(h)
        J["_frames"] = {"hand" + t: K.hand(h, J, s)[1] for s, t in ((1, "R"), (-1, "L"))}
        heads, tails, parents = K.skeleton(h, J)
        rig = MV.rig("hiker_" + hid, parents, heads, tails)
        poser = MV.Poser({k: v for k, v in J.items() if k[0] != "_"}, K.CLAV(h), h["H"], hang(h, J))
        lengths = BM.animate(rig, poser)
        tmp, model = os.path.join(bpy.app.tempdir, f"moves_{hid}.glb"), os.path.join(OUT, f"hiker_{hid}.glb")
        bpy.ops.export_scene.gltf(filepath=tmp, export_format="GLB", export_yup=True, export_animations=True, export_animation_mode="ACTIONS",
                                  export_force_sampling=True, export_def_bones=False)
        graft.animations(tmp, model)
        print(f"new moves in hiker_{hid}.glb,", os.path.getsize(model) // 1024, "KB")
        all_ = json.load(open(path))
        all_["hikers"][hid]["clips"] = K.paces(lengths, poser.k)
        with open(path, "w") as f:
            json.dump(all_, f, indent=1)


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ids_ = [a for a in args[1:] if a in WHO] or list(WHO)
    hat_ = next((a for a in args if a in ("bush", "beanie", "cap")), "none")
    out_ = os.environ.get("HIKER_PREVIEW", os.path.join(C.ROOT, "..", "hiker-preview"))
    what = args[0] if args else "build"
    if what in ("build", "moves"):
        (build if what == "build" else moves)(ids_)
    else:
        {"face": faces, "look": looks, "poses": poses}[what](ids_, out_, hat_) if what != "eye" else eye_shot(ids_, out_)
