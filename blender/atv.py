"""The ATV: a one-seat utility quad about 2 m long, and its rider.

    blender -b --factory-startup -P blender/atv.py            (add  -- preview  for pictures in $ATV_PREVIEW)

Writes assets/models/atv.glb and atv.json. Facing +Y here, which is -Z (three.js "forward") once exported.
Objects, each with its origin where it turns:
  chassis         the machine itself; origin on the ground, midway between the four wheels
  bars            handlebars, on the steering stem      screen   the little display on them (its UVs run 0..1)
  wheel           one wheel, its outer side toward +X; the game uses it four times
  legs, torso     the rider, sitting (apart, because you see your own legs but not your own chest)
  arm_l, arm_r    from the shoulder (the origin) to a fist ARM m ahead of it, for the game to aim at a grip
Materials: "paint" and "shirt" are tinted by the game (their vertex colour is white but for the mud); "kit"
is matt and "metal" shiny, coloured by COLOR_0; "lamp" and "tail" are the lights' glass.
atv.json has the places the game needs, in its own axes (x right, y up, -z forward).
"""
import json
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402
import hiker as H  # noqa: E402

PAINT, KIT, METAL, LAMP, TAIL, SCREEN = range(6)
NAMES = ["paint", "kit", "metal", "lamp", "tail", "screen"]
WHITE = (1.0, 1.0, 1.0)
PLASTIC, RUBBER, VINYL = (0.032, 0.033, 0.035), (0.024, 0.023, 0.022), (0.04, 0.036, 0.033)
STEEL, ALLOY, ENGINE, SPRING = (0.075, 0.078, 0.082), (0.36, 0.37, 0.38), (0.15, 0.15, 0.155), (0.62, 0.42, 0.05)
MUD = (0.17, 0.115, 0.07)
CANVAS, STRAP = (0.12, 0.125, 0.06), (0.05, 0.045, 0.04)

AXLE, TRACK, TIRE, WIDE = 0.64, 0.44, 0.31, 0.25        # m: axles fore and aft of the middle; wheels either side; a tire's radius and width
STEM, RAKE = Vector((0, 0.40, 0.88)), math.radians(26)  # the steering stem, and how far it leans back
GRIP = Vector((0.335, 0.215, 1.10))                     # the middle of the right grip
HIP = Vector((0, -0.22, 0.94))                          # the rider's, sitting
LEAN = math.radians(-9)
ARM = 0.50


class Part(H.Part):
    """hiker.py's shapes, and a few more."""

    def _take(self, before, mat, color, smooth=True):
        self._finish(set(self.bm.verts) - before, mat, color, smooth)

    def rbox(self, loc, size, r, mat, color, rot=None):
        """A box with its edges rounded off, r m."""
        before = set(self.bm.verts)
        bmesh.ops.create_cube(self.bm, size=1.0, matrix=Matrix.Diagonal((*size, 1)))
        mine = set(self.bm.verts) - before
        bmesh.ops.bevel(self.bm, geom=list({e for v in mine for e in v.link_edges}), offset=r, segments=2, profile=0.5, affect="EDGES")
        mine = set(self.bm.verts) - before
        m = Matrix.Translation(Vector(self._at(loc)))
        if rot:
            m = m @ Matrix.Rotation(rot[1], 4, rot[0])
        for v in mine:
            v.co = m @ v.co
        self._take(before, mat, color)

    def grid(self, rows, mat, color, closed=False, caps=False, color_at=None):
        """A skin over rows of points; closed: each row is a ring."""
        before = set(self.bm.verts)
        vs = [[self.bm.verts.new(self._at(p)) for p in row] for row in rows]
        n = len(vs[0])
        for a, b in zip(vs, vs[1:]):
            for k in range(n if closed else n - 1):
                self.bm.faces.new((a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]))
        if caps:
            self.bm.faces.new(list(reversed(vs[0])))
            self.bm.faces.new(vs[-1])
        self._take(before, mat, color)
        return vs

    def tube(self, pts, r, mat, color, segs=8, closed=False, bend=0.0):
        """A pipe through the points; bend: m of rounding at each corner."""
        pts = [Vector(p) for p in pts]
        if bend:
            out = [pts[0]]
            for a, p, b in zip(pts, pts[1:], pts[2:]):
                u, v = (a - p), (b - p)
                cut = min(bend, u.length * 0.45, v.length * 0.45)
                s, e = p + u.normalized() * cut, p + v.normalized() * cut
                out += [s.lerp(p, t).lerp(p.lerp(e, t), t) for t in (0.0, 0.33, 0.67, 1.0)]
            pts = out + [pts[-1]]
        rr = r if isinstance(r, (list, tuple)) else [r] * len(pts)
        rings, side = [], None
        for i, p in enumerate(pts):
            d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            if side is None:
                side = d.cross(Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((1, 0, 0))).normalized()
            side = (side - d * side.dot(d)).normalized()
            up = side.cross(d)
            rings.append([p + (side * math.cos(a) + up * math.sin(a)) * rr[i] for a in (C.TAU * k / segs for k in range(segs))])
        self.grid(rings, mat, color, closed=True, caps=True)

    def loft(self, sections, mat, color, n=16, power=3.2):
        """A rounded body along y. sections: (y, half width, bottom, top); power: 2 an oval, more is boxier."""
        rows = []
        for y, w, lo, hi in sections:
            row = []
            for k in range(n):
                a = C.TAU * k / n
                c, s = math.cos(a), math.sin(a)
                row.append((math.copysign(abs(c) ** (2 / power), c) * w, y, (lo + hi) / 2 + math.copysign(abs(s) ** (2 / power), s) * (hi - lo) / 2))
            rows.append(row)
        self.grid(rows, mat, color, closed=True, caps=True)

    def fender(self, side, yc, spans, mat, color):
        """An arch over a wheel: (angle from straight ahead, how far out from the axle, how high its inner edge lifts)."""
        rows, rim = [], []
        fine = []                                          # twice as many ribs as given, on a smooth curve through them
        for i, b in enumerate(spans[:-1]):
            z, c, d = spans[max(i - 1, 0)], spans[i + 1], spans[min(i + 2, len(spans) - 1)]
            fine += [b, tuple((9 * (b[j] + c[j]) - z[j] - d[j]) / 16 for j in range(3))]
        for deg, r, lift in fine + [spans[-1]]:
            a = math.radians(deg)
            rim.append((side * 0.588, yc + math.cos(a) * (r - 0.036), TIRE + math.sin(a) * (r - 0.036)))
            row = []
            for x, up, out in ((0.17, lift, 0.0), (0.26, lift * 0.75, 0.0), (0.36, lift * 0.25, 0.0), (0.47, 0.0, 0.0), (0.555, -0.006, 0.0), (0.585, -0.022, 0.0), (0.592, -0.05, 0.0)):
                q = r + (up if math.sin(a) > 0.5 else up * math.sin(a) * 2)
                row.append((side * x, yc + math.cos(a) * q, TIRE + math.sin(a) * q))
            # and back along the underside, so it has some thickness
            for x, up in ((0.575, -0.05), (0.565, -0.03), (0.47, -0.016), (0.36, lift * 0.25 - 0.016), (0.17, lift - 0.016)):
                q = r + (up if math.sin(a) > 0.5 else up * math.sin(a) * 2)
                row.append((side * x, yc + math.cos(a) * q, TIRE + math.sin(a) * q))
            rows.append(row if side > 0 else list(reversed(row)))
        self.grid(rows, mat, color, closed=True, caps=True)
        self.tube(rim, 0.017, KIT, PLASTIC, segs=8)        # the flare along its outer edge

    def mud(self, low, high, most):
        """Dried mud, thick below `low` and gone by `high` (m up)."""
        for f in self.bm.faces:
            for l in f.loops:
                p = l.vert.co + self.pivot
                k = min(max((high - p.z) / (high - low), 0), 1) * min(max(0.75 + noise.noise(p * 7) * 1.5, 0), 1) * most
                c = l[self.col]
                l[self.col] = (*(c[j] + (MUD[j] - c[j]) * k for j in range(3)), 1)

    def build(self, mats, sharp=38):
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        ob = super().build(mats)
        ob.data.set_sharp_from_angle(angle=math.radians(sharp))
        return ob


# ---------------------------------------------------------------- the machine

def chassis():
    p = Part("chassis", (0, 0, 0))
    both = (-1, 1)
    # frame rails, skid plate, engine
    for s in both:
        p.tube([(s * 0.15, 0.82, 0.50), (s * 0.15, 0.55, 0.36), (s * 0.15, -0.45, 0.36), (s * 0.13, -0.80, 0.60)], 0.018, METAL, STEEL, bend=0.08)
    p.rbox((0, 0.05, 0.335), (0.30, 0.95, 0.02), 0.006, METAL, STEEL)
    p.rbox((0, 0.04, 0.47), (0.25, 0.40, 0.22), 0.03, METAL, ENGINE)
    for k in range(6):
        p.rbox((0, 0.14, 0.585 + k * 0.018), (0.21, 0.19, 0.007), 0.002, METAL, ENGINE)
    for s in both:
        p.cyl((s * 0.15, 0.0, 0.46), 0.085, 0.075, 0.05, METAL, ENGINE, segs=18, rot=("Y", s * math.pi / 2))
    # exhaust, down the right side to a silencer under the rack
    p.tube([(0.10, 0.22, 0.55), (0.19, 0.22, 0.50), (0.19, -0.20, 0.50), (0.20, -0.48, 0.60)], 0.017, METAL, (0.23, 0.19, 0.15), bend=0.07)
    p.tube([(0.20, -0.46, 0.595), (0.20, -0.50, 0.61), (0.20, -0.84, 0.66), (0.20, -0.88, 0.665)], [0.02, 0.05, 0.05, 0.03], METAL, ALLOY, segs=14)
    p.tube([(0.20, -0.87, 0.664), (0.20, -0.92, 0.672)], 0.016, METAL, (0.02, 0.02, 0.02))
    # footwells: a ribbed floor each side, and a guard in front of and behind the boot
    for s in both:
        p.rbox((s * 0.36, 0.01, 0.365), (0.27, 0.50, 0.022), 0.008, KIT, PLASTIC)
        for k in range(8):
            p.rbox((s * 0.36, -0.19 + k * 0.057, 0.379), (0.21, 0.014, 0.012), 0.003, METAL, STEEL)
        p.rbox((s * 0.36, 0.275, 0.46), (0.27, 0.02, 0.22), 0.008, KIT, PLASTIC, rot=("X", math.radians(-24)))
        p.rbox((s * 0.36, -0.255, 0.45), (0.27, 0.02, 0.20), 0.008, KIT, PLASTIC, rot=("X", math.radians(24)))
        p.tube([(s * 0.50, 0.30, 0.50), (s * 0.505, 0.24, 0.355), (s * 0.505, -0.22, 0.355), (s * 0.50, -0.28, 0.50)], 0.013, METAL, STEEL, bend=0.06)
    # bodywork
    p.loft([(0.985, 0.13, 0.60, 0.68), (0.96, 0.20, 0.555, 0.74), (0.86, 0.245, 0.52, 0.805), (0.70, 0.235, 0.50, 0.85), (0.50, 0.185, 0.54, 0.895),
            (0.34, 0.15, 0.58, 0.895), (0.18, 0.135, 0.60, 0.865), (0.05, 0.14, 0.60, 0.80)], PAINT, WHITE, n=20)
    p.loft([(0.10, 0.12, 0.58, 0.70), (-0.10, 0.17, 0.58, 0.74), (-0.45, 0.22, 0.58, 0.78), (-0.75, 0.25, 0.60, 0.79), (-0.95, 0.22, 0.64, 0.77), (-0.985, 0.14, 0.67, 0.74)], PAINT, WHITE, n=20)
    for s in both:
        p.fender(s, AXLE, [(30, 0.425, 0.05), (45, 0.42, 0.075), (62, 0.42, 0.08), (80, 0.42, 0.075), (98, 0.42, 0.07), (116, 0.425, 0.06), (134, 0.43, 0.03), (152, 0.44, 0.0), (166, 0.455, 0.0)], PAINT, WHITE)
        p.fender(s, -AXLE, [(14, 0.455, 0.0), (28, 0.44, 0.0), (46, 0.43, 0.03), (64, 0.425, 0.06), (82, 0.425, 0.07), (100, 0.425, 0.075), (118, 0.425, 0.075), (134, 0.43, 0.07), (148, 0.435, 0.05)], PAINT, WHITE)
    # black plastic: the nose and grille, side panels, a stripe down the tank
    p.loft([(1.0, 0.11, 0.60, 0.655), (0.985, 0.175, 0.57, 0.675), (0.93, 0.215, 0.53, 0.68), (0.80, 0.20, 0.46, 0.66), (0.62, 0.17, 0.42, 0.60)], KIT, PLASTIC, n=20)
    for k in range(4):
        p.rbox((0, 1.002 - abs(k - 1.5) * 0.004, 0.585 + k * 0.021), (0.17, 0.016, 0.009), 0.003, METAL, STEEL)
    p.loft([(0.46, 0.04, 0.80, 0.906), (0.38, 0.062, 0.82, 0.912), (0.24, 0.058, 0.82, 0.893), (0.10, 0.07, 0.80, 0.856)], KIT, PLASTIC, n=14)
    p.cyl((0, 0.27, 0.905), 0.034, 0.03, 0.028, KIT, (0.02, 0.02, 0.02), segs=14)                  # fuel cap
    for s in both:
        p.loft([(0.36, 0.02, 0.52, 0.66), (0.20, 0.035, 0.50, 0.71), (0.0, 0.04, 0.48, 0.68), (-0.16, 0.02, 0.50, 0.62)], KIT, PLASTIC, n=12)
    # the seat: narrow at the knees, broad and dished where you sit, kicked up behind
    p.loft([(0.16, 0.085, 0.78, 0.850), (0.10, 0.115, 0.74, 0.862), (-0.05, 0.135, 0.73, 0.858), (-0.22, 0.165, 0.73, 0.862), (-0.38, 0.18, 0.73, 0.880), (-0.50, 0.18, 0.74, 0.912), (-0.58, 0.165, 0.76, 0.922), (-0.63, 0.12, 0.79, 0.905)], KIT, VINYL, n=20, power=3.0)
    # lights: a pair in the nose, in black bezels; a red bar behind
    for s in both:
        p.ball((s * 0.152, 0.952, 0.722), 0.062, KIT, (0.02, 0.02, 0.02), scale=(1.22, 0.62, 0.80), segs=16)
        p.ball((s * 0.152, 0.966, 0.722), 0.051, LAMP, WHITE, scale=(1.2, 0.60, 0.76), segs=16)
        p.rbox((s * 0.13, -0.985, 0.725), (0.10, 0.03, 0.035), 0.008, TAIL, WHITE)
    # bull bar
    p.tube([(-0.17, 0.84, 0.44), (-0.17, 1.03, 0.47), (-0.20, 1.065, 0.66), (-0.12, 1.06, 0.78), (0.12, 1.06, 0.78), (0.20, 1.065, 0.66), (0.17, 1.03, 0.47), (0.17, 0.84, 0.44)], 0.015, METAL, STEEL, bend=0.06)
    p.tube([(-0.195, 1.06, 0.62), (0.195, 1.06, 0.62)], 0.012, METAL, STEEL)
    p.tube([(-0.175, 1.035, 0.50), (0.175, 1.035, 0.50)], 0.012, METAL, STEEL)
    # racks
    for y0, y1, z in ((0.50, 0.97, 0.895), (-0.56, -1.00, 0.925)):
        a, b = min(y0, y1), max(y0, y1)
        p.tube([(-0.2, a, z), (-0.36, a, z), (-0.36, b, z), (0.36, b, z), (0.36, a, z), (0.2, a, z)] if y0 > 0 else [(-0.2, b, z), (-0.36, b, z), (-0.36, a, z), (0.36, a, z), (0.36, b, z), (0.2, b, z)], 0.012, METAL, STEEL, bend=0.05)
        for k in range(6):
            x = -0.27 + k * 0.108
            in_way = abs(x) < 0.19                         # the bars stop short of the stem and the seat
            lo, hi = (a + (0.10 if in_way and y0 > 0 else 0.0), b) if y0 > 0 else (a, b - (0.08 if in_way else 0.0))
            p.tube([(x, lo, z), (x, hi, z)], 0.008, METAL, STEEL, segs=6)
        p.tube([(-0.36, (a + b) / 2 + 0.02, z - 0.004), (0.36, (a + b) / 2 + 0.02, z - 0.004)], 0.009, METAL, STEEL, segs=6)
        for s in both:
            for y in (a + 0.09, b - 0.08):
                p.tube([(s * 0.25, y, z), (s * 0.20, y, z - 0.21)], 0.010, METAL, STEEL, segs=6)
    # a tarpaulin rolled up and strapped on behind: it's a camping trip
    p.tube([(-0.315, -0.84, 1.005), (-0.31, -0.84, 1.005), (0.31, -0.84, 1.005), (0.315, -0.84, 1.005)], [0.045, 0.068, 0.068, 0.045], KIT, CANVAS, segs=14)
    for s in both:
        p.cyl((s * 0.17, -0.84, 1.005), 0.072, 0.072, 0.03, KIT, STRAP, segs=14, rot=("Y", math.pi / 2))
        p.rbox((s * 0.17, -0.84, 0.945), (0.03, 0.15, 0.02), 0.004, KIT, STRAP)
    # what holds the wheels on: two arms each, a shock in its spring, the half shafts
    for s in both:
        for y in (AXLE, -AXLE):
            hub = Vector((s * (TRACK - 0.13), y, TIRE))
            for dy in (0.11, -0.11):
                p.tube([(s * 0.13, y + dy, 0.385), hub + Vector((0, 0, -0.03))], 0.014, METAL, STEEL, segs=6)
                p.tube([(s * 0.14, y + dy, 0.50), hub + Vector((0, 0, 0.07))], 0.012, METAL, STEEL, segs=6)
            p.tube([(s * 0.10, y, 0.40), hub], 0.013, METAL, STEEL, segs=6)
            p.cyl(hub + Vector((s * 0.02, 0, 0)), 0.055, 0.055, 0.07, METAL, STEEL, segs=12, rot=("Y", math.pi / 2))
            top, foot = Vector((s * 0.175, y - 0.02, 0.70)), Vector((s * 0.275, y - 0.02, 0.40))
            p.tube([top, foot], 0.013, METAL, ALLOY, segs=8)
            coil = [top.lerp(foot, 0.16 + 0.62 * t / 60) + Vector((math.cos(t * 0.72), math.sin(t * 0.72), 0)) * 0.034 for t in range(61)]
            p.tube(coil, 0.0065, METAL, SPRING, segs=5)
    p.mud(0.30, 0.68, 0.75)
    return p


def bars():
    p = Part("bars", STEM)
    g = GRIP
    for s in (-1, 1):
        m = lambda x, y, z: (s * x, y, z)  # noqa: E731
        p.tube([m(0.0, 0.335, 0.985), m(0.09, 0.335, 0.985), m(0.185, 0.285, 1.085), m(g.x - 0.07, g.y + 0.012, g.z), m(g.x + 0.07, g.y - 0.012, g.z)], 0.0125, METAL, STEEL, bend=0.05)
        a, b = Vector(m(g.x - 0.06, g.y + 0.010, g.z)), Vector(m(g.x + 0.068, g.y - 0.0115, g.z))
        p.tube([a, a.lerp(b, 0.03), a.lerp(b, 0.07), a.lerp(b, 0.09), a.lerp(b, 0.96), b], [0.024, 0.026, 0.026, 0.0185, 0.0185, 0.021], KIT, RUBBER, segs=12)
        p.rbox(m(g.x - 0.10, g.y + 0.018, g.z - 0.002), (0.06, 0.045, 0.045), 0.010, KIT, PLASTIC)                # switches, or the thumb throttle
        p.tube([m(g.x - 0.09, g.y + 0.045, g.z - 0.004), m(g.x - 0.055, g.y + 0.075, g.z - 0.010), m(g.x + 0.07, g.y + 0.055, g.z - 0.014)], 0.0065, METAL, ALLOY, segs=6, bend=0.02)      # brake lever
        p.tube([m(g.x - 0.10, g.y + 0.03, g.z - 0.02), m(0.13, 0.35, 0.99), m(0.05, 0.40, 0.90)], 0.005, KIT, RUBBER, segs=5, bend=0.06)      # its cable
    p.tube([(0.275, g.y - 0.004, g.z - 0.014), (0.262, g.y - 0.034, g.z - 0.028)], 0.007, KIT, PLASTIC, segs=6)    # thumb throttle
    p.tube([STEM + Vector((0, 0.035, -0.09)), Vector((0, 0.335, 0.99))], 0.024, METAL, STEEL, segs=12)
    p.rbox((0, 0.332, 0.99), (0.10, 0.05, 0.04), 0.008, METAL, ALLOY, rot=("X", -RAKE))
    # the display's housing, its face toward the rider
    p.rbox((0, 0.335, 1.055), (0.165, 0.045, 0.095), 0.014, KIT, PLASTIC, rot=("X", -SCREEN_TILT))
    return p


SCREEN_TILT = math.radians(38)


def screen():
    """The display: a flat face 0.13 x 0.065 m."""
    n = Matrix.Rotation(-SCREEN_TILT, 3, "X")
    mid = Vector((0, 0.335, 1.055)) + n @ Vector((0, -0.0235, 0.002))
    p = Part("screen", STEM)
    uv = p.bm.loops.layers.uv.new("UVMap")
    vs = [p.bm.verts.new(p._at(mid + n @ Vector((x * 0.065, 0, z * 0.0325)))) for x, z in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    f = p.bm.faces.new(vs)
    f.material_index = SCREEN
    for l, c in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
        l[uv].uv = c
        l[p.col] = (1, 1, 1, 1)
    return p


def wheel():
    """Its axle along x."""
    p = Part("wheel", (0, 0, 0))
    w = WIDE / 2

    def lathe(profile, mat, color, n=36):
        p.grid([[(x, math.cos(a) * r, math.sin(a) * r) for x, r in profile] for a in (C.TAU * k / n for k in range(n + 1))], mat, color)

    R = TIRE - 0.018
    lathe([(-w * 0.80, 0.160), (-w * 0.98, 0.185), (-w, 0.225), (-w * 0.93, R - 0.030), (-w * 0.74, R - 0.008), (-w * 0.35, R), (w * 0.35, R), (w * 0.74, R - 0.008), (w * 0.93, R - 0.030), (w, 0.225), (w * 0.98, 0.185), (w * 0.80, 0.160)], KIT, RUBBER)
    # tread: staggered lugs, raked back to either side, and the shoulder blocks
    n = 20
    for k in range(n):
        for s in (-1, 1):
            a = C.TAU * (k + (0.5 if s > 0 else 0)) / n
            for x, r, size, skew in ((s * w * 0.28, R + 0.004, (0.074, 0.034, 0.030), s * 0.45), (s * w * 0.80, R - 0.010, (0.060, 0.030, 0.034), s * 0.18)):
                before = set(p.bm.verts)
                m = Matrix.Rotation(a, 4, "X") @ Matrix.Translation((x, 0, r)) @ Matrix.Rotation(s * 0.28 if abs(x) > w * 0.5 else 0, 4, "Y") @ Matrix.Rotation(skew, 4, "Z") @ Matrix.Diagonal((*size, 1))
                bmesh.ops.create_cube(p.bm, size=1.0, matrix=m)
                p._take(before, KIT, RUBBER, smooth=False)
    # the rim: a barrel, a dished face with spokes
    lathe([(-w * 0.80, 0.163), (-w * 0.84, 0.150), (-w * 0.5, 0.140), (w * 0.45, 0.140), (w * 0.84, 0.150), (w * 0.86, 0.160), (w * 0.80, 0.166)], METAL, STEEL)
    lathe([(w * 0.30, 0.142), (w * 0.28, 0.0)], METAL, (0.03, 0.03, 0.032), n=24)
    lathe([(-w * 0.45, 0.142), (-w * 0.45, 0.0)], METAL, (0.03, 0.03, 0.032), n=24)
    for k in range(6):
        a = C.TAU * k / 6
        d = Vector((0, math.cos(a), math.sin(a)))
        e = Vector((0, -math.sin(a), math.cos(a)))
        for t in (-1, 1):
            p.tube([Vector((w * 0.62, 0, 0)) + d * 0.035 + e * 0.010 * t, Vector((w * 0.60, 0, 0)) + d * 0.09 + e * 0.016 * t, Vector((w * 0.74, 0, 0)) + d * 0.150 + e * 0.034 * t], 0.011, METAL, ALLOY, segs=6)
        p.ball(Vector((w * 0.72, 0, 0)) + d * 0.040, 0.008, METAL, STEEL, segs=6)
    p.cyl((w * 0.56, 0, 0), 0.058, 0.052, 0.05, METAL, ALLOY, segs=18, rot=("Y", math.pi / 2))
    p.cyl((w * 0.80, 0, 0), 0.026, 0.022, 0.03, KIT, PLASTIC, segs=12, rot=("Y", math.pi / 2))
    # mud caked between the lugs
    for f in p.bm.faces:
        if f.material_index != KIT:
            continue
        for l in f.loops:
            r = math.hypot(l.vert.co.y, l.vert.co.z)
            k = min(max((R + 0.012 - r) / 0.05, 0), 1) * min(max(0.45 + noise.noise(l.vert.co * 9), 0), 1) * (0.75 if r > 0.17 else 0)
            c = l[p.col]
            l[p.col] = (*(c[j] + (MUD[j] - c[j]) * k for j in range(3)), 1)
    return p


# ---------------------------------------------------------------- the rider

def legs():
    p = Part("legs", (0, 0, 0))
    h = HIP
    p.cyl((0, h.y, h.z - 0.02), 0.155, 0.165, 0.17, H.KIT, H.TROUSERS, segs=14, scale=(1, 0.8))
    for s in (-1, 1):
        hip, knee, heel = Vector((s * 0.09, h.y + 0.02, h.z - 0.02)), Vector((s * 0.245, 0.185, 0.815)), Vector((s * 0.33, 0.005, 0.50))
        p.tube([hip, hip.lerp(knee, 0.5), knee.lerp(hip, 0.1), knee, knee.lerp(heel, 0.12), knee.lerp(heel, 0.6), heel], [0.088, 0.082, 0.070, 0.066, 0.064, 0.060, 0.060], H.KIT, H.TROUSERS, segs=10)
        p.tube([heel + Vector((0, -0.005, 0.03)), Vector((s * 0.34, -0.015, 0.43)), Vector((s * 0.342, -0.015, 0.40))], [0.064, 0.060, 0.056], H.KIT, H.BOOTS, segs=10)
        p.box((s * 0.345, 0.035, 0.425), (0.108, 0.26, 0.085), H.KIT, H.BOOTS)
    return p


def torso():
    """The hiker's own body, pack and hat, leaning a little into the wind."""
    p = H.body()
    p.name = "torso"
    bmesh.ops.delete(p.bm, geom=[v for v in p.bm.verts if v.co.z < 0.9 and abs(v.co.y) < 0.12], context="VERTS")
    m = Matrix.Translation(HIP) @ Matrix.Rotation(LEAN, 4, "X") @ Matrix.Translation((0, 0, -0.94))
    for v in p.bm.verts:
        v.co = m @ v.co
    return p


SHOULDER = Matrix.Translation(HIP) @ Matrix.Rotation(LEAN, 4, "X") @ Vector((0.222, 0.0, 1.405 - 0.94))


def arm(name, side):
    """Reaching straight ahead (+Y), the elbow dropped and out, the fist closed on a grip that lies across it."""
    p = Part(name, (0, 0, 0))
    elbow = Vector((side * 0.075, ARM * 0.47, -0.10))
    wrist = Vector((0, ARM - 0.075, 0.012))
    p.ball((0, 0, 0), 0.060, H.SHIRT, WHITE, segs=12)
    p.tube([Vector((0, 0.0, 0)), elbow * 0.5, elbow.lerp(Vector(), 0.08), elbow, elbow.lerp(wrist, 0.12), elbow.lerp(wrist, 0.55), elbow.lerp(wrist, 0.86), elbow.lerp(wrist, 0.90)], [0.056, 0.053, 0.050, 0.049, 0.048, 0.042, 0.036, 0.034], H.SHIRT, WHITE, segs=12)
    p.tube([elbow.lerp(wrist, 0.84), elbow.lerp(wrist, 0.98)], 0.039, H.SHIRT, (0.8, 0.8, 0.8), segs=12)    # cuff
    p.tube([elbow.lerp(wrist, 0.9), wrist, wrist + Vector((0, 0.03, 0.006))], [0.025, 0.027, 0.030], H.KIT, H.SKIN, segs=10)
    p.ball((0, ARM - 0.030, 0.020), 0.040, H.KIT, H.SKIN, scale=(1.05, 0.95, 0.62), segs=12)                     # the back of the hand
    for k in range(4):                                                                                          # fingers, over the grip and down the front of it
        x = (k - 1.5) * 0.0205 + side * 0.004
        p.tube([(x, ARM - 0.012, 0.026), (x, ARM + 0.018, 0.018), (x, ARM + 0.027, -0.006), (x, ARM + 0.010, -0.024)], [0.0105, 0.0105, 0.0100, 0.0090], H.KIT, H.SKIN, segs=7)
    p.tube([(-side * 0.034, ARM - 0.034, 0.010), (-side * 0.046, ARM - 0.016, -0.010), (-side * 0.030, ARM + 0.006, -0.024)], [0.0125, 0.0115, 0.0095], H.KIT, H.SKIN, segs=7)    # thumb, under it
    return p


# ---------------------------------------------------------------- pictures to judge it by

def preview(obs, folder):
    for m in bpy.data.materials:
        n = C.Nodes(m)
        col = n.new("ShaderNodeVertexColor", layer_name="Col").outputs["Color"]
        tint = {"paint": (0.53, 0.04, 0.024, 1), "shirt": (0.53, 0.04, 0.024, 1)}.get(m.name)
        b = n.new("ShaderNodeBsdfPrincipled")
        if tint:
            x = n.new("ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY")
            x.inputs["Factor"].default_value = 1
            n.link(col, x.inputs[6])
            x.inputs[7].default_value = tint
            col = x.outputs[2]
        n.link(col, b.inputs["Base Color"])
        b.inputs["Roughness"].default_value = {"paint": 0.35, "metal": 0.45, "lamp": 0.1}.get(m.name, 0.8)
        b.inputs["Metallic"].default_value = 0.6 if m.name == "metal" else 0
        n.link(b.outputs[0], n.out.inputs["Surface"])
    w = obs["wheel"]
    for x, y in ((1, 1), (1, -1), (-1, -1)):
        o = w.copy()
        o.location = (x * TRACK, y * AXLE, TIRE)
        o.rotation_euler = (0, 0, 0 if x > 0 else math.pi)
        bpy.context.scene.collection.objects.link(o)
    w.location, w.rotation_euler = (-TRACK, AXLE, TIRE), (0, 0, math.pi)
    for s, o in ((-1, obs["arm_l"]), (1, obs["arm_r"])):
        a, b = Vector((s * SHOULDER.x, SHOULDER.y, SHOULDER.z)), Vector((s * GRIP.x, GRIP.y, GRIP.z))
        o.location = a
        o.rotation_mode = "QUATERNION"
        o.rotation_quaternion = (b - a).to_track_quat("Y", "Z")
        o.scale = (1, (b - a).length / ARM, 1)
    sc = C.cycles(40)
    sc.cycles.use_denoising = True
    floor = bpy.data.meshes.new("floor")
    floor.from_pydata([(-9, -9, 0), (9, -9, 0), (9, 9, 0), (-9, 9, 0)], [], [(0, 1, 2, 3)])
    bpy.context.scene.collection.objects.link(bpy.data.objects.new("floor", floor))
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
    sc.render.resolution_x, sc.render.resolution_y = 1000, 720
    hide = [obs[n] for n in ("torso", "legs", "arm_l", "arm_r")]
    for name, at, to, lens, rider in (("front", (2.2, 3.0, 1.5), (0, 0.05, 0.55), 46, False), ("back", (-2.4, -2.7, 1.7), (0, -0.05, 0.6), 46, False), ("ridden", (-2.9, 2.3, 1.5), (0, 0, 0.85), 42, True),
                                      ("side", (4.6, 0, 1.0), (0, 0, 0.8), 60, True), ("eyes", (0, -0.34, 1.54), (0, 0.9, 0.95), 24, None)):
        for o in hide:
            o.hide_render = rider is False or (rider is None and o.name == "torso")
        cam.location = at
        cam.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
        cam.data.lens, cam.data.clip_start = lens, 0.05
        sc.render.filepath = os.path.join(folder, f"atv_{name}.png")
        bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    C.reset()
    mats = [bpy.data.materials.new(n) for n in NAMES]
    skin = [bpy.data.materials.new("shirt"), mats[KIT]]            # in hiker.py's order
    machine = [chassis().build(mats), bars().build(mats, 45), screen().build(mats), wheel().build(mats)]
    person = [p.build(skin) for p in (legs(), torso(), arm("arm_l", -1), arm("arm_r", 1))]
    obs = machine + person
    if "preview" in sys.argv:
        preview({o.name: o for o in obs}, os.environ["ATV_PREVIEW"])
        sys.exit()
    C.export_glb(os.path.join(C.MODEL_OUT, "atv.glb"), obs, materials="EXPORT")
    game = lambda v: [round(v[0], 4), round(v[2], 4), round(-v[1], 4)]  # noqa: E731
    with open(os.path.join(C.MODEL_OUT, "atv.json"), "w") as f:
        json.dump({"axle": AXLE, "track": TRACK, "tire": TIRE, "stem": game(STEM), "stemAxis": game((0, -math.sin(RAKE), math.cos(RAKE))),
                   "grip": game(GRIP), "shoulder": game(SHOULDER), "arm": ARM, "lamps": game((0.152, 1.0, 0.722))}, f, indent=1)
