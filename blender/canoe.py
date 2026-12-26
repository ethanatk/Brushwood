"""The canoe: a 4.9 m cedar-and-canvas prospector for two, and its paddles.

    blender -b --factory-startup -P blender/canoe.py            (add  -- preview  for pictures in $CANOE_PREVIEW)

Writes assets/models/canoe.glb and canoe.json. Facing +Y here, which is -Z (three.js "forward") once exported.
The waterline with two aboard is z = 0: its origin is on the water, as the boat's is (boat.py).
Objects:
  hull      the canoe itself, seats, yoke and all
  paddle    one paddle lying flat, its blade ahead; its origin is at the throat, where the lower hand goes.
            The game uses it twice
  dry       a lid over the opening, never to be seen. The floor is below the waterline, so the game must keep the
            water out of there: draw this after the hull and before the water, into the depth buffer only
Materials: "paint" is tinted by the game (grey in the vertex colour, for the deep tone of painted canvas); "kit" is matt, "varnish" shiny wood and
"metal" brass, coloured by COLOR_0.
canoe.json has the places the game needs, in its own axes (x right, y up, -z forward).
"""
import json
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import boat as B  # noqa: E402
import common as C  # noqa: E402

PAINT, KIT, VARNISH, METAL, DRY = range(5)
NAMES = ["paint", "kit", "varnish", "metal", "dry"]
CEDAR, RIB = (0.27, 0.115, 0.038), (0.41, 0.20, 0.068)
ASH, CHERRY = (0.44, 0.255, 0.092), (0.17, 0.05, 0.018)
BRASS, ROPE, LACE = (0.62, 0.43, 0.16), (0.48, 0.38, 0.22), (0.50, 0.33, 0.14)
CREAM = (0.86, 0.80, 0.66)

HALF = 0.455                                 # m: half the beam
DRAFT = 0.12                                 # how deep the keel is, with two aboard
SHELL, RIBS = 0.010, 0.020                   # the skin's thickness, and the ribs' inner face from the outside
SEAT = 0.21                                  # the tops of the seats
BOW_SEAT, STERN_SEAT = 0.84, -1.30           # y of their middles
YOKE, THWART = 0.0, -0.78
DECK = 1.98                                  # where the decks begin, either end
smooth = B.smooth


# ---------------------------------------------------------------- the hull's shape
# u runs from stern (-1) to bow (1), s from the keel (0) to the gunwale (1). Both ends are alike.

def stem(h):
    """How far from the middle the end of the hull is, h of the way up it: a rounded forefoot, curling back at the top."""
    return 1.94 + 0.51 * math.sqrt(1 - (1 - min(h / 0.80, 1)) ** 2) - 0.05 * smooth(0.68, 1.0, h)


def keel(u):
    return -DRAFT + 0.055 * abs(u) ** 2.6


def sheer(u):
    a = abs(u)
    return 0.245 + 0.035 * a * a + 0.25 * a ** 5.5


def outside(u, s):
    a = min(abs(u), 1.0)
    th = s * math.pi / 2
    w = a ** 3.2                                                    # round amidships, a V at the ends
    x = (1 - w) * math.sin(th) ** 0.74 + w * s ** 0.8
    h = (1 - w) * (1 - max(math.cos(th), 0) ** 0.74) + w * s
    fine, full = (1 - a ** 2.2) ** 1.25, 1 - a ** 2.1
    x *= HALF * (fine + (full - fine) * smooth(0, 0.8, h)) * (1 - 0.03 * smooth(0.6, 1, h))
    x += 0.011 * a ** 6 * min(s * 6, 1)
    return Vector((x, u * stem(h), keel(u) + (sheer(u) - keel(u)) * h))


def hull_at(u, s, deep=0.0):
    """A point on the starboard side, `deep` m in from the outside."""
    p = outside(u, s)
    if not deep:
        return p
    v = max(min(u, 0.97), -0.97)
    du = outside(v + 0.01, s) - outside(v - 0.01, s)
    ds = outside(v, min(s + 0.02, 1)) - outside(v, max(s - 0.02, 0))
    if s < 0.02:
        ds = Vector((1, 0, 0))
    n = du.cross(ds).normalized()                                   # inward: up from the bottom, in from the side
    if n.dot(Vector((-1, 0, 0.5))) < 0:
        n = -n
    q = p + n * deep
    if s == 0:
        q.x = 0
    if s > 0 and abs(u) > 0.85:                                     # at the stems there's no room for all of it: never out through the skin
        q.x = min(q.x, p.x - 0.002)
    q.x = max(q.x, 0.0 if s == 0 else 0.001 * min(s * 5, 1))
    return q


def across(y, s, deep=0.0):
    """The same, by how far along the canoe it is instead of u."""
    lo, hi = -1.0, 1.0
    for _ in range(26):
        m = (lo + hi) / 2
        if hull_at(m, s, deep).y < y:
            lo = m
        else:
            hi = m
    return hull_at((lo + hi) / 2, s, deep)


def inside_at(y, z, deep=RIBS):
    """Half the width inside at height z."""
    lo, hi = 0.0, 1.0
    for _ in range(18):
        m = (lo + hi) / 2
        if across(y, m, deep).z < z:
            lo = m
        else:
            hi = m
    return across(y, lo, deep).x


def port(p):
    return Vector((-p.x, p.y, p.z))


def shade(c, k):
    return tuple(v * k for v in c)


class Part(B.Part):
    def __init__(self, name, pivot):
        super().__init__(name, pivot)
        self.unseen = []

    def sweep(self, rows, mat, color, hidden=None):
        """A bar of flat faces along rows of corner points; hidden: which side is against something, to be left out."""
        before = set(self.bm.verts)
        vs = [[self.bm.verts.new(self._at(q)) for q in row] for row in rows]
        n = len(vs[0])
        for a, b in zip(vs, vs[1:]):
            for k in range(n):
                f = self.bm.faces.new((a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]))
                if k == hidden:
                    self.unseen.append(f)
        self.bm.faces.new(list(reversed(vs[0])))
        self.bm.faces.new(vs[-1])
        self._take(before, mat, color)

    def build(self, mats, sharp=38):
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        if self.unseen:                      # (only now, since what is closed can be told inside from out)
            bmesh.ops.delete(self.bm, geom=self.unseen, context="FACES_ONLY")
        ob = B.A.H.Part.build(self, mats)
        ob.data.set_sharp_from_angle(angle=math.radians(sharp))
        return ob


# ---------------------------------------------------------------- the hull

def shell(p):
    """Canvas outside, cedar planking inside: one closed skin."""
    N, S = 30, 13
    us = [math.sin(math.pi / 2 * k / N) * 0.35 + k / N * 0.65 for k in range(-N, N + 1)]       # closer together at the ends
    ss = [(k / S) ** 0.92 for k in range(S + 1)]
    rows = []
    for u in us:
        o = [hull_at(u, s) for s in ss]
        i = [hull_at(u * 0.985, s, SHELL) for s in ss]
        i[-1].z = o[-1].z
        rows.append([p.bm.verts.new(p._at(q)) for q in list(reversed(o)) + [port(q) for q in o[1:]] + [port(q) for q in reversed(i)] + i[1:]])
    n, rng, joints = len(rows[0]), random.Random(4), {}
    for r, (a, b) in enumerate(zip(rows, rows[1:])):
        for k in range(n):
            f = p.bm.faces.new((a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]))
            f.smooth = True
            out = k < 2 * S
            if out:                                                 # painted canvas, a little uneven, scuffed underneath
                f.material_index = PAINT
                for lo in f.loops:
                    q = lo.vert.co
                    v = 0.76 + 0.04 * noise.noise(q * 3.1) - 0.09 * smooth(0.02, -0.10, q.z) * max(0.4 + noise.noise(Vector((q.x * 9, q.y * 2.2, 3))), 0)
                    lo[p.col] = (v, v, v, 1)
            else:                                                   # planks, each its own shade, their ends staggered
                f.material_index = KIT
                key = (k, (r + k * 7) // 14)
                joints.setdefault(key, rng.uniform(0.80, 1.16))
                for lo in f.loops:
                    lo[p.col] = (*shade(CEDAR, joints[key]), 1)
    for row in (rows[0], rows[-1]):                                 # the two ends, closed in strips from the outside to the inside
        for j in range(2 * S):
            f = p.bm.faces.new((row[j], row[j + 1], row[4 * S - j], row[4 * S + 1 - j]))
            f.material_index = KIT                                  # (the brass covers it outside; inside, it's in the dark under the deck)
            for lo in f.loops:
                lo[p.col] = (*shade(CEDAR, 0.8), 1)


def ribs(p):
    rng, n = random.Random(9), 12
    y = -1.90
    while y < 1.91:
        w = 0.027 - 0.004 * abs(y) / 1.9                             # half a rib's width, narrower toward the ends
        rows = []
        for k in range(-n, n + 1):
            s = abs(k) / n
            row = []
            for dy, deep in ((-w, SHELL - 0.002), (-w + 0.005, RIBS), (w - 0.005, RIBS), (w, SHELL - 0.002)):
                q = across(y + dy, s, deep)
                row.append(q if k >= 0 else port(q))
            rows.append(row)
        p.sweep(rows, KIT, shade(RIB, rng.uniform(0.86, 1.10)), hidden=3)
        y += 0.0927


def rails(p):
    """The gunwales: a rail outside the skin and one inside the ribs, both ash."""
    N = 44
    us = [math.sin(math.pi / 2 * k / N) * 0.4 + k / N * 0.6 for k in range(-N, N + 1)]
    for side in (1, -1):
        for a, b, most in ((-0.002, 0.020, 1.0), (-0.040, -0.0195, 0.93)):
            rows = []
            for u in us:
                u *= most
                q, d = hull_at(u, 1), hull_at(min(u + 0.01, 1), 1) - hull_at(max(u - 0.01, -1), 1)
                n = Vector((d.y, -d.x, 0)).normalized()             # outward, level
                row = []
                for off, dz in ((a, 0.005), (b - 0.004, 0.005) if b > 0 else (b, 0.005), (b, 0.001), (b, -0.016), (b - 0.005 if b > 0 else b, -0.021), (a, -0.021)):
                    e = q + n * off
                    row.append(Vector((side * max(e.x, 0.001), e.y, q.z + dz)))
                rows.append(row)
            p.sweep(rows, VARNISH, ASH)


def bar(p, y, z, half, shape, mat, color, n=16):
    """A shaped bar right across, half m to each side; shape(x) → (half its width, half its thickness, how far forward, how far up)."""
    rows = []
    for k in range(n + 1):
        x = half * (2 * k / n - 1)
        w, t, fwd, up = shape(x)
        rows.append([Vector((x, y + fwd + c * w, z + up + e * t)) for c, e in ((-1, 0.4), (-0.75, 1), (0.75, 1), (1, 0.4), (1, -0.4), (0.75, -1), (-0.75, -1), (-1, -0.4))])
    p.grid(rows, mat, color, closed=True, caps=True)


def bolt(p, q):
    p.cyl(q, 0.008, 0.007, 0.004, METAL, BRASS, segs=8)


def fittings(p):
    top = lambda y: across(y, 1).z  # noqa: E731
    wide = lambda y: across(y, 1).x - 0.022  # noqa: E731
    # the yoke, carved to sit on the shoulders with room for the neck; a plain thwart behind it; a handle by each deck
    def yoke(x):
        a = abs(x)
        pad = math.exp(-((a - 0.135) / 0.062) ** 2)
        return 0.027 + 0.026 * pad, 0.011 + 0.002 * pad, 0.018 * math.exp(-(a / 0.075) ** 2), -0.010 * math.exp(-(a / 0.17) ** 2)
    for y, shape in ((YOKE, yoke), (THWART, lambda x: (0.021 + 0.013 * smooth(0.12, 0.30, abs(x)), 0.010, 0, 0)), (1.80, lambda x: (0.016, 0.010, 0, 0)), (-1.80, lambda x: (0.016, 0.010, 0, 0))):
        bar(p, y, top(y) - 0.032, wide(y), shape, VARNISH, shade(ASH, 0.92), n=28 if y == YOKE else 12)
        for s in (-1, 1):
            bolt(p, (s * (wide(y) - 0.008), y, top(y) + 0.006))
    # the seats: an ash frame hung from the inner rails on bolts, laced with rawhide
    for y in (BOW_SEAT, STERN_SEAT):
        deep, z = 0.135, SEAT - 0.012
        in_w = min(0.21, inside_at(y - math.copysign(deep, -y), z) - 0.05)
        for dy in (-deep, deep):
            half = inside_at(y + dy, z) - 0.004
            bar(p, y + dy, z, half, lambda x: (0.018, 0.012, 0, 0), VARNISH, ASH, n=4)
            for s in (-1, 1):
                hang = wide(y + dy) - 0.010
                p.cyl((s * hang, y + dy, (SEAT + top(y + dy) - 0.02) / 2), 0.009, 0.009, max(top(y + dy) - 0.02 - SEAT, 0.004), VARNISH, ASH, segs=8)
                bolt(p, (s * hang, y + dy, top(y + dy) + 0.006))
        for s in (-1, 1):
            p.rbox((s * in_w, y, z), (0.034, 2 * deep - 0.03, 0.022), 0.004, VARNISH, ASH)
        lacing(p, y, z + 0.004, in_w - 0.012, deep - 0.012)
    # the decks, cut to a curve at their inner ends, crowned a little
    for e in (1, -1):
        rows = []
        for r in range(9):
            row = []
            for c in range(-5, 6):
                c /= 5
                y = (DECK + 0.085 * (1 - c * c)) * (1 - r / 8) + 2.390 * r / 8
                q = across(y, 1)
                row.append(Vector((c * (q.x + 0.001) * (1 if e > 0 else -1), e * y, q.z + 0.006 + 0.015 * (1 - c * c) * min(q.x / 0.09, 1))))
            rows.append(row)
        p.slab(rows, (0, 0, -0.018), VARNISH, CHERRY)
        # a block over the very tip, where the rails and the deck come together
        q = outside(e, 1)
        p.rbox((0, q.y - e * 0.024, q.z - 0.012), (0.062, 0.078, 0.034), 0.007, VARNISH, ASH, rot=("X", e * math.atan(0.60)))
        # brass down the stem and a little way along the keel
        line = [outside(e, 0.955 * (1 - k / 16)) for k in range(17)] + [outside(e * (1 - k * 0.02), 0) for k in range(1, 9)]
        band = []
        for k, q in enumerate(line):
            d = line[min(k + 1, len(line) - 1)] - line[max(k - 1, 0)]
            n = Vector((0, d.z, -d.y)).normalized() * -e
            if n.y * e < 0 and n.z > 0:
                n = -n
            w = 0.0085 if k < 17 else 0.0085 - 0.0004 * (k - 16)
            q = Vector((0, q.y, q.z))
            band.append([q + n * a + Vector((b, 0, 0)) for a, b in ((-0.004, -w - 0.003), (0.004, -w * 0.7), (0.004, w * 0.7), (-0.004, w + 0.003))])
        p.sweep(band, METAL, BRASS)
        # a loop of rope through the stem, to haul it up a beach by
        q = outside(e, 0.70)
        p.tube([Vector((0.036 * math.cos(a), q.y + e * (0.012 + 0.052 * math.sin(a)), q.z + 0.012 - 0.030 * math.sin(a))) for a in [C.TAU * k / 18 for k in range(19)]], 0.0065, KIT, ROPE, segs=6)
    # a shallow keel strip, painted with the hull
    rows = []
    for k in range(-20, 21):
        q = outside(k / 20 * 0.86, 0)
        f = 1 - 0.8 * smooth(14, 20, abs(k))                         # (fading out into the brass)
        rows.append([Vector((x * (0.5 + 0.5 * f), q.y, q.z + dz)) for x, dz in ((-0.014, 0.006), (-0.010, -0.010 * f), (0.010, -0.010 * f), (0.014, 0.006))])
    p.sweep(rows, PAINT, (0.70, 0.70, 0.70))


def lacing(p, y, z, w, d):
    """Rawhide laced three ways, like a snowshoe: across, and on both slants."""
    def strip(a, b, lift):
        a, b = Vector((*a, z + lift)), Vector((*b, z + lift))
        n = Vector((0, 0, 1)).cross((b - a).normalized()) * 0.0032
        t = Vector((0, 0, 0.0016))
        p.sweep([[q - n - t, q + n - t, q + n + t, q - n + t] for q in (a, b)], KIT, LACE, hidden=0)
    step = 0.034
    k = -int(d / step)
    while k * step <= d:
        strip((-w, y + k * step), (w, y + k * step), 0.0)
        k += 1
    lean = d * 2 / math.sqrt(3)                                      # 60 degrees
    for way in (-1, 1):
        x = -w - lean
        while x < w + lean:
            pts = []
            for t in (0, 1):
                pts.append([x - way * lean / 2 + way * lean * t, y - d + 2 * d * t])
            (x0, y0), (x1, y1) = pts
            t0, t1 = sorted(((-w - x0) / (x1 - x0), (w - x0) / (x1 - x0)))
            t0, t1 = max(t0, 0), min(t1, 1)
            if t1 - t0 > 0.04:
                strip((x0 + (x1 - x0) * t0, y0 + (y1 - y0) * t0), (x0 + (x1 - x0) * t1, y0 + (y1 - y0) * t1), 0.0022 * way)
            x += step / math.sin(math.pi / 3)


def hull():
    p = Part("hull", (0, 0, 0))
    shell(p)
    ribs(p)
    rails(p)
    fittings(p)
    return p


def dry():
    """From rail to rail and under both decks."""
    p = Part("dry", (0, 0, 0))
    vs = []
    for k in range(-24, 25):
        q = hull_at(k / 24 * 0.95, 0.97, SHELL * 0.5)
        vs.append([p.bm.verts.new(q), p.bm.verts.new(port(q))])
    for a, b in zip(vs, vs[1:]):
        p.bm.faces.new((a[0], b[0], b[1], a[1])).material_index = DRY
    return p


# ---------------------------------------------------------------- a paddle

LONG, THROAT = 1.52, 0.80                    # m: all of it, and how far down the blade begins


def paddle():
    """A beavertail: a palm grip, an oval shaft and a long blade, its tip in the owner's colour under a cream band."""
    p = Part("paddle", (0, 0, 0))
    marks = [0, 0.006, 0.02, 0.04, 0.06, 0.09, 0.13, 0.30, 0.55, 0.74, THROAT]
    n_tip = 0.72
    ts = [0.06, 0.13, 0.21, 0.30, 0.40, 0.50, 0.60, 0.67, n_tip, 0.77, 0.82, 0.88, 0.93, 0.965, 0.985, 1.0]
    rows, looks = [], []
    for y in marks + [THROAT + (LONG - THROAT) * t for t in ts]:
        if y <= THROAT:
            g = math.sqrt(max(1 - ((y - 0.04) / 0.041) ** 2, 0)) if y < 0.04 else 1 - smooth(0.04, 0.14, y)
            w = 0.0145 * smooth(-0.05, 0.05, y) + 0.017 * g if y >= 0.02 else 0.008 + 0.021 * g
            t = 0.0145 * smooth(-0.03, 0.10, y) if y > 0.006 else 0.006
            rib, look = 0, (VARNISH, ASH)
        else:
            k = (y - THROAT) / (LONG - THROAT)
            w = 0.0145 + (0.079 - 0.0145) * smooth(-0.05, 0.62, k)
            if k > 0.62:
                w = 0.079 * max(1 - ((k - 0.62) / 0.385) ** 2.5, 0.0) ** 0.5
            t, rib = 0.0145 + (0.0042 - 0.0145) * smooth(0, 0.75, k), 1
            look = (PAINT, (0.76, 0.76, 0.76)) if k > n_tip + 1e-6 else (KIT, CREAM) if k > 0.67 + 1e-6 else (VARNISH, shade(ASH, 1.05))
        row = []
        for j in range(12):
            a = C.TAU * j / 12
            c, s = math.cos(a), math.sin(a)
            thick = t if not rib else 0.0024 + (t - 0.0024) * max(1 - abs(c) ** 1.2, 0)
            row.append(p.bm.verts.new((c * w, y - THROAT, thick * (s if not rib else math.copysign(min(abs(s) * 2, 1), s) if abs(s) > 1e-6 else 0))))
        rows.append(row)
        looks.append(look)
    for a, b, (mat, col) in zip(rows, rows[1:], looks[1:]):
        for j in range(12):
            f = p.bm.faces.new((a[j], a[(j + 1) % 12], b[(j + 1) % 12], b[j]))
            f.material_index, f.smooth = mat, True
            for lo in f.loops:
                lo[p.col] = (*col, 1)
    for f, (mat, col) in ((p.bm.faces.new(list(reversed(rows[0]))), looks[0]), (p.bm.faces.new(rows[-1]), looks[-1])):
        f.material_index = mat
        for lo in f.loops:
            lo[p.col] = (*col, 1)
    return p


def stowed():
    """Where the two paddles lie when nobody has them: flat on the thwarts, a blade to either side of the yoke's middle."""
    z = across(YOKE, 1).z - 0.032 + 0.011 + 0.0135
    return [(Vector((0.215, -0.42, z)), 2.0), (Vector((-0.215, -0.42, z)), -2.0)]


# ---------------------------------------------------------------- pictures to judge it by

def preview(obs, folder, tint=(0.03, 0.16, 0.11)):
    for m in bpy.data.materials:
        n = C.Nodes(m)
        col = n.new("ShaderNodeVertexColor", layer_name="Col").outputs["Color"]
        b = n.new("ShaderNodeBsdfPrincipled")
        if m.name == "paint":
            x = n.new("ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY")
            x.inputs["Factor"].default_value = 1
            n.link(col, x.inputs[6])
            x.inputs[7].default_value = (*tint, 1)
            col = x.outputs[2]
        n.link(col, b.inputs["Base Color"])
        b.inputs["Roughness"].default_value = {"paint": 0.38, "varnish": 0.38, "metal": 0.35}.get(m.name, 0.8)
        b.inputs["Metallic"].default_value = 0.8 if m.name == "metal" else 0
        n.link(b.outputs[0], n.out.inputs["Surface"])
    sc = C.cycles(20)
    sc.cycles.use_denoising = True
    obs["dry"].hide_render = True
    for ob, (at, turn) in zip((obs["paddle"], obs["paddle"].copy()), stowed()):
        if not ob.users_collection:
            sc.collection.objects.link(ob)
        ob.location, ob.rotation_euler = at, (0, 0, math.radians(turn))
    # water with a hole in it the shape of the canoe
    ring = [Vector((max(inside_at(y, 0, 0) - 0.004, 0.001), y, 0)) for y in (-2.2 + 4.4 * k / 60 for k in range(61))]
    hole = ring + [port(q) for q in reversed(ring)]
    me = bpy.data.meshes.new("water")
    far = [Vector((q.x, q.y, 0)) + Vector((math.copysign(9, q.x), q.y * 3, 0)) for q in hole]
    m = len(hole)
    me.from_pydata([tuple(q) for q in hole + far], [], [(k, (k + 1) % m, m + (k + 1) % m, m + k) for k in range(m)])
    wo = bpy.data.objects.new("water", me)
    wm = bpy.data.materials.new("water")
    nw = C.Nodes(wm)
    bw = nw.new("ShaderNodeBsdfPrincipled")
    bw.inputs["Base Color"].default_value, bw.inputs["Roughness"].default_value = (0.03, 0.09, 0.10, 1), 0.12
    nw.link(bw.outputs[0], nw.out.inputs["Surface"])
    me.materials.append(wm)
    sc.collection.objects.link(wo)
    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy, sun.angle = 3.6, 0.05
    so = bpy.data.objects.new("sun", sun)
    so.rotation_euler = (0.75, 0.25, 0.9)
    sc.collection.objects.link(so)
    sc.world = bpy.data.worlds.new("w")
    sc.world.color = (0.42, 0.47, 0.55)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.render.resolution_x, sc.render.resolution_y = 1100, 640
    only = os.environ.get("CANOE_SHOTS", "").split()
    for name, at, to, lens, wet in (("quarter", (3.6, 4.2, 2.0), (0, 0.1, 0.05), 40, True), ("side", (7.5, 0.0, 0.5), (0, 0, 0.15), 50, False), ("above", (0, -0.01, 6.6), (0, 0, 0), 42, True),
                                    ("inside", (0.0, -2.7, 1.35), (0, 0.3, 0.0), 30, True), ("end", (1.0, 3.5, 0.75), (0, 2.1, 0.25), 45, True), ("under", (3.2, 3.6, -1.8), (0, 0.1, 0.05), 40, False), ("seat", (0.75, 0.15, 1.05), (0, 0.95, 0.12), 35, True)):
        if only and name not in only:
            continue
        wo.hide_render = not wet
        cam.location = at
        cam.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
        if name == "above":
            cam.rotation_euler = (0, 0, math.pi / 2)
        cam.data.lens, cam.data.clip_start = lens, 0.05
        so.rotation_euler = (math.pi - 0.75, 0.25, 0.9) if name == "under" else (0.75, 0.25, 0.9)
        sc.render.filepath = os.path.join(folder, f"canoe_{name}.png")
        bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    C.reset()
    mats = [bpy.data.materials.new(n) for n in NAMES]
    obs = [hull().build(mats), paddle().build(mats, 50), dry().build(mats)]
    for o in obs:
        o.data.calc_loop_triangles()
        print(o.name, len(o.data.loop_triangles), "triangles", [round(v, 3) for v in o.dimensions])
    if "preview" in sys.argv:
        preview({o.name: o for o in obs}, os.environ["CANOE_PREVIEW"])
        sys.exit()
    C.export_glb(os.path.join(C.MODEL_OUT, "canoe.glb"), obs, materials="EXPORT")
    game = lambda v: [round(v[0], 4), round(v[2], 4), round(-v[1], 4)]  # noqa: E731
    feet = [across(y + 0.38, 0.0, RIBS).z for y in (STERN_SEAT, BOW_SEAT)]
    with open(os.path.join(C.MODEL_OUT, "canoe.json"), "w") as f:
        json.dump({"length": round(2 * stem(0.8), 3), "beam": HALF, "draft": DRAFT, "seat": SEAT,
                   "seats": [game((0, y, z)) for y, z in zip((STERN_SEAT, BOW_SEAT), feet)],      # stern first: whoever steers; where their feet rest, below their hips
                   "gunwales": [round(across(y, 1).z, 4) for y in (STERN_SEAT, BOW_SEAT)],
                   "yoke": game((0, YOKE, across(YOKE, 1).z - 0.032)),
                   "paddle": {"grip": game((0, 0.03 - THROAT, 0)), "throat": [0, 0, 0], "tip": game((0, LONG - THROAT, 0))},
                   "stowed": [{"at": game(at), "turn": round(math.radians(t), 4)} for at, t in stowed()]}, f, indent=1)
