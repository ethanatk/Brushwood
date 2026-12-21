"""The boat: a 4 m open skiff with a little outboard motor, seats for three.

    blender -b --factory-startup -P blender/boat.py            (add  -- preview  for pictures in $BOAT_PREVIEW)

Writes assets/models/boat.glb and boat.json. Facing +Y here, which is -Z (three.js "forward") once exported.
The waterline is z = 0: the game floats the boat with its origin on the water.
Objects, each with its origin where it turns:
  hull      the boat itself, benches, floor, oars and all
  motor     the outboard, its origin on the swivel at the top of the transom: it turns there to steer, and tips
            up there out of the shallows
  prop      the propeller, its origin on its hub, turning about y
Materials: "paint" is tinted by the game (white in the vertex colour); "kit" is matt and "gloss" shiny, coloured
by COLOR_0; "metal" is metal; "lamp" (white), "port" (red) and "star" (green) are the running lights' glass.
boat.json has the places the game needs, in its own axes (x right, y up, -z forward).
"""
import json
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import atv as A  # noqa: E402
import common as C  # noqa: E402

PAINT, KIT, METAL, GLOSS, LAMP, PORT, STAR = range(7)
NAMES = ["paint", "kit", "metal", "gloss", "lamp", "port", "star"]
WHITE = (1.0, 1.0, 1.0)
BOTTOM = (0.12, 0.035, 0.03)                 # antifouling, a deep oxblood
INSIDE = (0.52, 0.50, 0.44)                  # the inside of the hull: grey-white deck paint, weathered
TEAK, PINE, OAK = (0.30, 0.15, 0.06), (0.46, 0.28, 0.12), (0.36, 0.21, 0.09)
RUB = (0.03, 0.03, 0.03)
COWL, STRIPE = (0.018, 0.019, 0.021), (0.62, 0.55, 0.40)
STEEL, ALLOY = (0.36, 0.37, 0.38), (0.55, 0.56, 0.57)
TANK, ROPE = (0.42, 0.03, 0.02), (0.55, 0.46, 0.30)

STERN, BOW = -1.90, 2.02                     # m: the transom, and the stem's foot
FLOOR = 0.10                                 # the sole, above the water, so that none is ever seen inside
SEAT = 0.42                                  # the tops of the benches
BENCHES = (-1.40, -0.30, 0.80)               # y of each bench's middle: stern (the helm), middle, bow
HELM_X = -0.30                               # the helmsman sits to port of the tiller
TOP = 0.60                                   # the top of the transom
PIVOT = Vector((0, -2.03, TOP - 0.03))       # the motor's swivel
HUB = Vector((0, -2.37, -0.42))              # the propeller's
GRIP = Vector((0, -1.24, TOP + 0.185))       # the middle of the tiller's twist grip
THICK = 0.032


def smooth(a, b, x):
    t = min(max((x - a) / (b - a), 0.0), 1.0)
    return t * t * (3 - 2 * t)


def at_t(y):
    return (y - STERN) / (BOW - STERN)


def beam(t):
    """Half the beam at the gunwale."""
    if t <= 0.45:
        return 0.80 - 0.13 * ((0.45 - t) / 0.45) ** 2
    return max(0.80 * (1 - ((t - 0.45) / 0.55) ** 2.3), 0.006)


def sheer(t):
    """How high the gunwale is."""
    return 0.58 + (0.02 * ((0.35 - t) / 0.35) ** 2 if t < 0.35 else 0.28 * ((t - 0.35) / 0.65) ** 2.1)


def chine(t):
    return -0.04 + 0.42 * (max(t - 0.45, 0) / 0.55) ** 2.0


def keel(t):
    return -0.26 + 0.56 * (max(t - 0.62, 0) / 0.38) ** 2.4


def rake(t, z, zk, zg):
    """The stem leans forward toward its head: m added to y, near the bow."""
    return 0.30 * smooth(0.72, 1.0, t) * min(max((z - zk) / max(zg - zk, 1e-3), 0), 1) ** 1.3


def profile(t, inner=False):
    """One side of a section, from the gunwale down to the keel: [(x, z)], x >= 0."""
    b, c, zc, zk, zg = beam(t), beam(t) * 0.84, chine(t), keel(t), sheer(t)
    if inner:
        b, c, zc, zk = max(b - THICK * 1.1, 0.003), max(c - THICK * 1.2, 0.002), zc + THICK, zk + THICK * 1.4
    side = [(b, zg), (c + (b - c) * 0.78, zg - (zg - zc) * 0.3), (c + (b - c) * 0.45, zg - (zg - zc) * 0.62), (c + (b - c) * 0.12, zc + (zg - zc) * 0.12), (c, zc)]
    bottom = [(c * 0.93, zc - (zc - zk) * 0.03), (c * 0.62, zk + (zc - zk) * 0.48), (c * 0.30, zk + (zc - zk) * 0.18), (0.0, zk)]
    return side, bottom


def to3(t, x, z, zk, zg):
    y = STERN + t * (BOW - STERN)
    return Vector((x, y + rake(t, z, zk, zg), z))


def width_at(t, z, inner=True):
    """Half the width inside the hull at height z."""
    side, bottom = profile(t, inner)
    pts = side + bottom
    for (x0, z0), (x1, z1) in zip(pts, pts[1:]):
        if min(z0, z1) <= z <= max(z0, z1) and z0 != z1:
            return x0 + (x1 - x0) * (z - z0) / (z1 - z0)
    return pts[0][0] if z > pts[0][1] else 0.0


class Part(A.Part):
    def blob(self, m, mat, color, r=0.0):
        """A box set by a whole matrix (unit cube), its edges rounded off by r."""
        before = set(self.bm.verts)
        bmesh.ops.create_cube(self.bm, size=1.0, matrix=Matrix.Translation(-self.pivot) @ m)
        if r:
            mine = set(self.bm.verts) - before
            bmesh.ops.bevel(self.bm, geom=list({e for v in mine for e in v.link_edges}), offset=r, segments=2, profile=0.5, affect="EDGES")
        self._take(before, mat, color)

    def plate(self, outline, offset, mat, color):
        """A flat plate: the outline (a closed loop of points) and the same moved by offset, closed all round."""
        before = set(self.bm.verts)
        a = [self.bm.verts.new(self._at(q)) for q in outline]
        b = [self.bm.verts.new(self._at(Vector(q) + Vector(offset))) for q in outline]
        self.bm.faces.new(a)
        self.bm.faces.new(list(reversed(b)))
        n = len(a)
        for k in range(n):
            self.bm.faces.new((a[k], b[k], b[(k + 1) % n], a[(k + 1) % n]))
        self._take(before, mat, color, smooth=False)

    def slab(self, rows, offset, mat, color):
        """A surface over rows of points, made solid by its copy moved by offset."""
        before = set(self.bm.verts)
        top = [[self.bm.verts.new(self._at(q)) for q in row] for row in rows]
        bot = [[self.bm.verts.new(self._at(Vector(q) + Vector(offset))) for q in row] for row in rows]
        for g, flip in ((top, False), (bot, True)):
            for r0, r1 in zip(g, g[1:]):
                for k in range(len(r0) - 1):
                    f = (r0[k], r0[k + 1], r1[k + 1], r1[k])
                    self.bm.faces.new(tuple(reversed(f)) if flip else f)
        rim = [r[0] for r in top] + top[-1][1:] + [r[-1] for r in reversed(top)][1:] + list(reversed(top[0]))[1:-1]
        rimb = [r[0] for r in bot] + bot[-1][1:] + [r[-1] for r in reversed(bot)][1:] + list(reversed(bot[0]))[1:-1]
        n = len(rim)
        for k in range(n):
            self.bm.faces.new((rim[k], rim[(k + 1) % n], rimb[(k + 1) % n], rimb[k]))
        self._take(before, mat, color)


# ---------------------------------------------------------------- the hull

def hull():
    p = Part("hull", (0, 0, 0))
    # the shell: one closed ring per section, outside and in, so that it is solid and its faces all face out
    ts = [i / 40 for i in range(41)]
    ts = [t ** 1.0 for t in ts]
    rows, kinds = [], None
    for t in ts:
        zk, zg = keel(t), sheer(t)
        so, bo = profile(t)
        si, bi = profile(t, True)
        zki = bi[-1][1]
        outer_s = so + bo                                  # starboard, gunwale to keel
        outer_p = [(-x, z) for x, z in reversed(outer_s[:-1])]      # port, keel (shared) to gunwale
        inner_p = [(-x, z) for x, z in si + bi[:-1]]       # port inside, gunwale to keel
        inner_s = [(x, z) for x, z in reversed(si + bi)]   # starboard inside, keel to gunwale
        ring = outer_s + outer_p + inner_p + inner_s
        rows.append([to3(t, x, z, zk if z < zki + 0.5 else zk, zg) for x, z in ring])
        if kinds is None:
            n_s, n_b = len(so), len(bo)
            kinds = (["paint"] * (n_s - 1) + ["bottom"] * n_b + ["bottom"] * n_b + ["paint"] * (n_s - 1) + ["rail"]
                     + ["inside"] * (len(si) + len(bi) - 1) + ["inside"] * (len(si) + len(bi) - 1) + ["rail"])
    vs = [[p.bm.verts.new(p._at(q)) for q in row] for row in rows]
    n = len(vs[0])
    look = {"paint": (PAINT, WHITE), "bottom": (KIT, BOTTOM), "rail": (KIT, TEAK), "inside": (KIT, INSIDE)}
    for a, b in zip(vs, vs[1:]):
        for k in range(n):
            f = p.bm.faces.new((a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]))
            mat, col = look[kinds[k]]
            f.material_index, f.smooth = mat, kinds[k] != "rail"
            for lo in f.loops:
                lo[p.col] = (*col, 1)
    tr = p.bm.faces.new(list(reversed(vs[0])))              # the transom
    tr.material_index = PAINT
    for lo in tr.loops:
        lo[p.col] = (*WHITE, 1)
    p.bm.faces.new(vs[-1])
    bmesh.ops.recalc_face_normals(p.bm, faces=p.bm.faces)
    si, bi = profile(0.0, True)
    half = si + bi[:-1]
    loop = [(-x, z) for x, z in half] + [bi[-1]] + [(x, z) for x, z in reversed(half)]
    p.plate([Vector((x, STERN, z)) for x, z in loop], (0, THICK, 0), PAINT, WHITE)

    def gunwale(t, side, out=0.0, dz=0.0):
        so, _ = profile(t)
        x, z = so[0]
        return to3(t, side * (x + out), z + dz, keel(t), sheer(t))

    # rub rails along the gunwales, and a band of white just below them
    for s in (-1, 1):
        p.tube([gunwale(t, s, 0.012, -0.018) for t in [i / 30 * 0.985 for i in range(31)]], 0.016, KIT, RUB, segs=6)
    # the sole: solid from side to side, so the water under it never shows, and a bulkhead closing off the bow
    ys = [STERN + THICK + (1.42 - STERN - THICK) * i / 24 for i in range(25)]
    edge = [(width_at(at_t(y), FLOOR) - 0.002, y) for y in ys]
    p.plate([Vector((x, y, FLOOR)) for x, y in edge] + [Vector((-x, y, FLOOR)) for x, y in reversed(edge)], (0, 0, -0.02), KIT, INSIDE)
    tb = at_t(1.42)
    zs = [FLOOR - 0.02 + (sheer(tb) - FLOOR + 0.02) * i / 10 for i in range(11)]
    side = [(width_at(tb, z) - 0.002, z) for z in zs]
    p.plate([Vector((x, 1.42, z)) for x, z in side] + [Vector((-x, 1.42, z)) for x, z in reversed(side)], (0, 0.02, 0), KIT, INSIDE)
    # floorboards: slats over the sole, from the transom to forward of the middle bench
    for k in range(7):
        x = (k - 3) * 0.105
        y0, y1 = STERN + 0.12, 1.30
        segs = []
        for y in (y0 + (y1 - y0) * i / 8 for i in range(9)):
            w = width_at(at_t(y), FLOOR + 0.02) - 0.02
            if abs(x) + 0.045 < w:
                segs.append(y)
        if len(segs) >= 2:
            p.rbox((x, (segs[0] + segs[-1]) / 2, FLOOR + 0.01), (0.09, segs[-1] - segs[0], 0.02), 0.004, KIT, PINE if k % 2 else OAK)
    # benches: a plank across, on a cleat at each end, and a knee under its middle
    for i, y in enumerate(BENCHES):
        t = at_t(y)
        w = width_at(t, SEAT - 0.02) - 0.005
        p.rbox((0, y, SEAT - 0.018), (2 * w, 0.26 if i else 0.30, 0.036), 0.008, KIT, TEAK)
        for s in (-1, 1):
            p.rbox((s * (w - 0.025), y, SEAT - 0.06), (0.04, 0.24, 0.05), 0.006, KIT, OAK)
        p.rbox((0, y, (SEAT + FLOOR) / 2 - 0.02), (0.05, 0.05, SEAT - FLOOR - 0.03), 0.006, KIT, OAK)
    # a foredeck over the bow, crowned a little
    t0 = at_t(1.40)
    deck = []
    for i in range(13):
        t = t0 + (0.995 - t0) * i / 12
        so, _ = profile(t, True)
        x, z = so[0]
        deck.append([to3(t, -x, z - 0.004, keel(t), sheer(t)), to3(t, 0, z + 0.03, keel(t), sheer(t)), to3(t, x, z - 0.004, keel(t), sheer(t))])
    p.slab(deck, (0, 0, -0.02), KIT, TEAK)
    so, _ = profile(t0, True)
    p.rbox((0, 1.40, sheer(t0) - 0.02), (2 * so[0][0], 0.04, 0.05), 0.008, KIT, OAK)          # the deck beam
    # the transom's knee, and a pad of hardwood where the motor clamps on
    p.rbox((0, STERN + 0.06, (FLOOR + TOP) / 2), (0.06, 0.12, TOP - FLOOR), 0.008, KIT, OAK)
    p.rbox((0, STERN - 0.006, TOP - 0.04), (0.30, 0.03, 0.10), 0.006, KIT, OAK)
    # the motor's clamp bracket, which stays with the boat
    for s in (-1, 1):
        p.rbox((s * 0.07, STERN - 0.04, TOP - 0.07), (0.025, 0.09, 0.15), 0.006, METAL, STEEL)
        p.cyl((s * 0.07, STERN + 0.04, TOP - 0.11), 0.022, 0.022, 0.02, KIT, RUB, segs=10, rot=("X", math.pi / 2))      # the clamp screws' pads
        p.tube([(s * 0.07, STERN + 0.03, TOP - 0.11), (s * 0.07, STERN + 0.10, TOP - 0.11), (s * 0.07 + 0.04, STERN + 0.10, TOP - 0.11)], 0.006, METAL, STEEL, segs=6)
    p.rbox((0, STERN - 0.08, TOP - 0.03), (0.16, 0.06, 0.05), 0.008, METAL, STEEL)
    # oarlocks, and the oars shipped along each side
    for s in (-1, 1):
        t = at_t(-0.30)
        so, _ = profile(t)
        q = to3(t, s * (so[0][0] - 0.02), so[0][1], keel(t), sheer(t))
        p.cyl(q + Vector((0, 0, 0.035)), 0.012, 0.012, 0.07, METAL, ALLOY, segs=8)
        p.tube([q + Vector((s * 0.0, -0.02, 0.06)), q + Vector((0, -0.03, 0.10)), q + Vector((0, 0.03, 0.10)), q + Vector((0, 0.02, 0.06))], 0.006, METAL, ALLOY, segs=6, bend=0.02)
        a, b = Vector((s * 0.50, -1.55, SEAT + 0.03)), Vector((s * 0.58, 1.05, SEAT + 0.065))
        p.tube([a, a.lerp(b, 0.07), a.lerp(b, 0.1), a.lerp(b, 0.72)], [0.017, 0.019, 0.022, 0.022], KIT, PINE, segs=8)
        p.tube([a.lerp(b, 0.36), a.lerp(b, 0.43)], 0.026, KIT, (0.12, 0.10, 0.08), segs=8)       # the leather
        d = (b - a).normalized()
        blade = a.lerp(b, 0.86)
        side = d.cross(Vector((0, 0, 1))).normalized()
        m = Matrix((side, d, Vector((0, 0, 1)))).transposed().to_4x4()
        m.translation = blade
        p.blob(m @ Matrix.Diagonal((0.13, 0.42, 0.014, 1)), KIT, PINE, r=0.004)
    # a fuel tank on the floor, its hose to the motor
    p.rbox((0.36, -1.62, FLOOR + 0.12), (0.30, 0.42, 0.22), 0.03, GLOSS, TANK)
    p.cyl((0.42, -1.48, FLOOR + 0.24), 0.03, 0.028, 0.03, GLOSS, (0.02, 0.02, 0.02), segs=12)
    p.tube([(0.30, -1.80, FLOOR + 0.20), (0.22, -1.86, FLOOR + 0.18), (0.10, -1.85, FLOOR + 0.10), (0.06, -1.88, TOP - 0.2), (0.06, -1.93, TOP + 0.02)], 0.009, KIT, (0.02, 0.02, 0.02), segs=6, bend=0.06)
    # a coil of rope on the foredeck, made fast to a cleat
    for k in range(3):
        r = 0.11 - k * 0.022
        p.tube([(0.0 + math.cos(a) * r, 1.62 + math.sin(a) * r * 0.9, sheer(at_t(1.62)) + 0.05 + 0.012 * k) for a in [C.TAU * i / 24 for i in range(25)]], 0.011, KIT, ROPE, segs=6)
    p.rbox((0, 1.86, sheer(at_t(1.86)) + 0.03), (0.035, 0.12, 0.02), 0.006, METAL, ALLOY)
    # running lights: red and green in the bow, a white one on a staff at the stern
    zb = sheer(at_t(1.92)) + 0.032
    yb = 1.92 + rake(at_t(1.92), zb, keel(at_t(1.92)), sheer(at_t(1.92))) - 0.17
    p.rbox((0, yb, zb + 0.02), (0.08, 0.07, 0.04), 0.012, GLOSS, (0.02, 0.02, 0.02))
    for s, m in ((-1, PORT), (1, STAR)):
        p.ball((s * 0.032, yb + 0.012, zb + 0.022), 0.022, m, WHITE, scale=(0.7, 1.0, 0.8), segs=10)
    p.cyl((0.55, STERN + 0.08, TOP + 0.26), 0.011, 0.013, 0.50, METAL, ALLOY, segs=8)
    p.ball((0.55, STERN + 0.08, TOP + 0.53), 0.032, LAMP, WHITE, scale=(1, 1, 1.25), segs=12)
    p.cyl((0.55, STERN + 0.08, TOP + 0.575), 0.03, 0.026, 0.016, GLOSS, (0.02, 0.02, 0.02), segs=12)
    p.rbox((0.55, STERN + 0.08, TOP + 0.02), (0.05, 0.05, 0.03), 0.006, METAL, ALLOY)
    # a bow eye
    p.tube([(0, BOW - 0.01, keel(1.0) + 0.03), (0, BOW + 0.035, keel(1.0) + 0.06), (0, BOW - 0.005, keel(1.0) + 0.09)], 0.008, METAL, ALLOY, segs=6, bend=0.02)
    return p


# ---------------------------------------------------------------- the motor

def motor():
    p = Part("motor", PIVOT)
    y0, U = PIVOT.y, TOP - 0.40                    # (drawn first for a transom 0.40 m high)
    # the swivel and the leg down into the water
    p.rbox((0, y0 - 0.04, U + 0.37), (0.08, 0.08, 0.10), 0.01, GLOSS, COWL)
    p.loft([(y0 + 0.02, 0.04, -0.28, U + 0.42), (y0 - 0.04, 0.05, -0.28, U + 0.42), (y0 - 0.12, 0.05, -0.28, U + 0.42), (y0 - 0.19, 0.035, -0.28, U + 0.42), (y0 - 0.21, 0.015, -0.28, U + 0.42)], GLOSS, COWL, n=14, power=2.6)
    # the plate over the propeller, which keeps the air from it
    p.rbox((0, y0 - 0.14, -0.29), (0.24, 0.32, 0.012), 0.004, GLOSS, COWL)
    # the gearcase, a torpedo, and the skeg under it
    hub = HUB.z
    p.loft([(y0 + 0.07, 0.008, hub - 0.012, hub + 0.012), (y0 + 0.04, 0.035, hub - 0.04, hub + 0.04), (y0 - 0.04, 0.052, hub - 0.054, hub + 0.054), (y0 - 0.20, 0.048, hub - 0.05, hub + 0.05), (y0 - 0.30, 0.036, hub - 0.036, hub + 0.036), (y0 - 0.32, 0.02, hub - 0.02, hub + 0.02)], GLOSS, COWL, n=16, power=2.0)
    p.loft([(y0 - 0.02, 0.006, hub - 0.06, hub - 0.03), (y0 - 0.10, 0.007, hub - 0.15, hub - 0.03), (y0 - 0.22, 0.006, hub - 0.17, hub - 0.03), (y0 - 0.27, 0.004, hub - 0.16, hub - 0.03)], GLOSS, COWL, n=8, power=2.2)
    p.rbox((0, y0 - 0.06, -0.20), (0.022, 0.05, 0.12), 0.006, GLOSS, COWL)          # the water intake's fairing
    # the powerhead under its cowl
    p.loft([(y0 + 0.05, 0.10, U + 0.42, U + 0.62), (y0 + 0.03, 0.15, U + 0.42, U + 0.74), (y0 - 0.06, 0.17, U + 0.42, U + 0.80), (y0 - 0.22, 0.17, U + 0.42, U + 0.81), (y0 - 0.36, 0.15, U + 0.43, U + 0.78), (y0 - 0.42, 0.11, U + 0.45, U + 0.71), (y0 - 0.44, 0.05, U + 0.48, U + 0.64)], GLOSS, COWL, n=20, power=2.8)
    p.loft([(y0 + 0.035, 0.155, U + 0.405, U + 0.455), (y0 - 0.06, 0.175, U + 0.405, U + 0.455), (y0 - 0.22, 0.175, U + 0.405, U + 0.455), (y0 - 0.38, 0.15, U + 0.41, U + 0.46), (y0 - 0.43, 0.10, U + 0.42, U + 0.47)], METAL, ALLOY, n=20, power=3.5)      # the band where the cowl meets the leg
    for s in (-1, 1):
        p.rbox((s * 0.172, y0 - 0.17, U + 0.66), (0.01, 0.30, 0.035), 0.004, KIT, STRIPE)        # its stripe
    p.rbox((0, y0 - 0.43, U + 0.60), (0.08, 0.02, 0.05), 0.006, METAL, ALLOY)                     # the starter's handle
    # the tiller, forward from the front of the cowl, with its twist grip
    a, g = Vector((0, y0 + 0.06, U + 0.53)), GRIP
    p.tube([a, a + Vector((0, 0.10, 0.012)), g + Vector((0, -0.12, -0.004))], [0.03, 0.026, 0.022], GLOSS, COWL, segs=12)
    p.tube([g + Vector((0, -0.13, -0.004)), g + Vector((0, -0.12, -0.004)), g + Vector((0, 0.10, 0.002)), g + Vector((0, 0.11, 0.002))], [0.026, 0.028, 0.026, 0.02], KIT, (0.02, 0.02, 0.02), segs=12)
    p.cyl(a + Vector((0, 0.06, 0.03)), 0.016, 0.014, 0.02, KIT, (0.5, 0.06, 0.03), segs=10)      # the kill switch
    return p


def prop():
    p = Part("prop", HUB)
    p.cyl(HUB + Vector((0, -0.03, 0)), 0.034, 0.024, 0.08, METAL, ALLOY, segs=14, rot=("X", math.pi / 2))
    p.ball(HUB + Vector((0, -0.075, 0)), 0.024, METAL, ALLOY, scale=(1, 1.3, 1), segs=12)
    for k in range(3):
        a = C.TAU * k / 3
        d = Vector((math.cos(a), 0, math.sin(a)))
        chord = Vector((-math.sin(a), 0, math.cos(a)))
        pitch = math.radians(28)
        c = chord * math.cos(pitch) + Vector((0, 1, 0)) * math.sin(pitch)            # the chord, turned toward the axis
        n = d.cross(c).normalized()
        m = Matrix((d.to_4d(), c.to_4d(), n.to_4d(), Vector((0, 0, 0, 1)))).transposed()
        m.translation = HUB + d * 0.078 + Vector((0, -0.03, 0))
        p.blob(m @ Matrix.Diagonal((0.10, 0.075, 0.008, 1)), METAL, ALLOY, r=0.003)
    return p


# ---------------------------------------------------------------- pictures to judge it by

def preview(obs, folder):
    for m in bpy.data.materials:
        n = C.Nodes(m)
        col = n.new("ShaderNodeVertexColor", layer_name="Col").outputs["Color"]
        b = n.new("ShaderNodeBsdfPrincipled")
        if m.name == "paint":
            x = n.new("ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY")
            x.inputs["Factor"].default_value = 1
            n.link(col, x.inputs[6])
            x.inputs[7].default_value = (0.07, 0.22, 0.32, 1)
            col = x.outputs[2]
        n.link(col, b.inputs["Base Color"])
        b.inputs["Roughness"].default_value = {"paint": 0.35, "gloss": 0.3, "metal": 0.4, "lamp": 0.1}.get(m.name, 0.85)
        b.inputs["Metallic"].default_value = 0.7 if m.name == "metal" else 0
        if m.name in ("port", "star"):
            b.inputs["Base Color"].default_value = (0.8, 0.02, 0.02, 1) if m.name == "port" else (0.02, 0.6, 0.1, 1)
        n.link(b.outputs[0], n.out.inputs["Surface"])
    sc = C.cycles(32)
    sc.cycles.use_denoising = True
    water = bpy.data.meshes.new("water")
    water.from_pydata([(-9, -9, 0), (9, -9, 0), (9, 9, 0), (-9, 9, 0)], [], [(0, 1, 2, 3)])
    wo = bpy.data.objects.new("water", water)
    wm = bpy.data.materials.new("water")
    nw = C.Nodes(wm)
    bw = nw.new("ShaderNodeBsdfPrincipled")
    bw.inputs["Base Color"].default_value = (0.05, 0.12, 0.14, 1)
    bw.inputs["Roughness"].default_value = 0.15
    bw.inputs["Alpha"].default_value = 0.55
    nw.link(bw.outputs[0], nw.out.inputs["Surface"])
    water.materials.append(wm)
    bpy.context.scene.collection.objects.link(wo)
    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy, sun.angle = 3.4, 0.05
    so = bpy.data.objects.new("sun", sun)
    so.rotation_euler = (0.8, 0.25, 0.9)
    sc.collection.objects.link(so)
    sc.world = bpy.data.worlds.new("w")
    sc.world.color = (0.42, 0.47, 0.55)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.render.resolution_x, sc.render.resolution_y = 1000, 640
    for name, at, to, lens, wet in (("quarter", (4.2, 4.4, 2.3), (0, 0.1, 0.2), 38, True), ("stern", (-3.2, -4.6, 1.6), (0, -0.6, 0.25), 40, True), ("side", (6.5, 0.0, 0.6), (0, 0.05, 0.2), 50, False),
                                    ("above", (0.0, -0.4, 6.0), (0, -0.35, 0), 34, True), ("helm", (HELM_X, -1.36, FLOOR + 1.21), (0.0, 1.5, 0.25), 20, True)):
        wo.hide_render = not wet
        cam.location = at
        cam.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
        cam.data.lens, cam.data.clip_start = lens, 0.05
        sc.render.filepath = os.path.join(folder, f"boat_{name}.png")
        bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    C.reset()
    mats = [bpy.data.materials.new(n) for n in NAMES]
    h, m, pr = hull(), motor(), prop()
    obs = [h.build(mats), m.build(mats, 45), pr.build(mats, 60)]
    if "preview" in sys.argv:
        preview({o.name: o for o in obs}, os.environ["BOAT_PREVIEW"])
        sys.exit()
    C.export_glb(os.path.join(C.MODEL_OUT, "boat.glb"), obs, materials="EXPORT")
    game = lambda v: [round(v[0], 4), round(v[2], 4), round(-v[1], 4)]  # noqa: E731
    seats = [(HELM_X, BENCHES[0]), (0.0, BENCHES[1]), (0.0, BENCHES[2])]
    with open(os.path.join(C.MODEL_OUT, "boat.json"), "w") as f:
        json.dump({"length": round(BOW + 0.3 - STERN, 3), "beam": 0.80, "floor": FLOOR, "seat": SEAT,
                   "seats": [game((x, y + 0.02, FLOOR)) for x, y in seats],             # where each sitter's feet are, below their hips
                   "pivot": game(PIVOT), "hub": game(HUB), "grip": game(GRIP),
                   "stern": game((0.55, STERN + 0.08, TOP + 0.53)), "bow": game((0, 1.75, sheer(at_t(1.92)) + 0.06))}, f, indent=1)
