"""The fishing rod everyone carries, the hands on it as its owner sees them, the float, and the fish.

    blender -b --factory-startup -P blender/fishing.py
    blender -b --factory-startup -P blender/fishing.py -- preview       pictures only, in $FISHING_PREVIEW

Writes
  assets/models/fishing.glb     rod         along +Z, held at the origin, its reel hanging toward +Y. The game bends it
                                crank       the reel's handle, turning about X through its origin (at CRANK on the rod)
                                handR       a fist round the grip, and its sleeve; handL: the same, on the crank's knob
                                float       standing in the water, the waterline at the origin
                                cutthroat, dolly, steelhead   a fish 1 m long, its nose toward +Y, its middle at the origin
  assets/models/fishing.json    where the crank and its knob are, and the top of the rod (three.js axes)
  assets/icons/<fish>.png       each fish in flat inks, for the pack

All of it is colored in the vertices (COLOR_0), with no textures. In three.js +Z here is +Y, and +Y is -Z.
"""
import json
import math
import os
import sys

import bpy
from mathutils import Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402
import wood as W  # noqa: E402
from snags import CUFF, SKIN, SLEEVE, tube  # noqa: E402
from trees import MB, ortho_camera, render_to  # noqa: E402

TAU = math.tau
X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
LENGTH = 2.1                          # m from the hand to the top
CRANK = Vector((-0.030, 0.092, 0.012))
KNOB = Vector((-0.040, 0.0, 0.052))    # from there, the crank as modeled
CORK, CORK_DARK, BLANK, WRAP, STEEL, DARK, BRASS = (0.52, 0.34, 0.18), (0.36, 0.22, 0.11), (0.035, 0.055, 0.035), (0.34, 0.045, 0.025), (0.45, 0.46, 0.47), (0.035, 0.037, 0.04), (0.5, 0.33, 0.1)
lerp = lambda a, b, t: a + (b - a) * t  # noqa: E731
clamp = lambda x, a=0.0, b=1.0: min(max(x, a), b)  # noqa: E731
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(clamp((x - a) / (b - a)))  # noqa: E731
mix = lambda a, b, t: tuple(lerp(p, q, clamp(t)) for p, q in zip(a, b))  # noqa: E731


def turned(mb, at, along, side, profile, sides=12):
    """Turned on a lathe: from `at` going `along`, profile [(how far, radius, color)]; each step a facet of its own."""
    up = along.cross(side)
    ring = [side * math.cos(TAU * k / sides) + up * math.sin(TAU * k / sides) for k in range(sides)]
    for (a, r, _), (b, q, color) in zip(profile, profile[1:]):
        s = Vector((b - a, r - q))
        s = s.normalized() if s.length > 1e-9 else Vector((1, 0))
        rows = [[mb.vert(at + along * t + o * w, (0, 0), color, (o * s.x + along * s.y).normalized()) for o in ring] for t, w in ((a, r), (b, q))]
        for k in range(sides):
            n = (k + 1) % sides
            mb.face(rows[0][k], rows[0][n], rows[1][n], rows[1][k])


# ---------------------------------------------------------------- the rod

def rod(mat):
    mb = MB()
    turned(mb, Vector((0, 0, 0)), Z, X, [
        (-0.34, 0, DARK), (-0.34, 0.012, DARK), (-0.325, 0.015, DARK), (-0.325, 0.0125, CORK_DARK), (-0.29, 0.0145, CORK), (-0.17, 0.0125, CORK), (-0.075, 0.0125, CORK),
        (-0.075, 0.0135, STEEL), (-0.066, 0.0135, STEEL), (-0.066, 0.0110, DARK), (0.045, 0.0110, DARK), (0.045, 0.0135, STEEL), (0.054, 0.0135, STEEL),
        (0.054, 0.0125, CORK), (0.10, 0.0140, CORK), (0.16, 0.0085, CORK), (0.16, 0.0068, BRASS), (0.172, 0.0068, BRASS)])
    # the blank, in short lengths so it bends in a curve, bound in red at each ring
    n, r = 34, lambda z: lerp(0.0056, 0.0011, ((z - 0.172) / (LENGTH - 0.172)) ** 0.8)  # noqa: E731
    zs = [lerp(0.172, LENGTH, (i / n)) for i in range(n + 1)]
    turned(mb, Vector((0, 0, 0)), Z, X, [(z, r(z), BLANK) for z in zs] + [(LENGTH, 0, BLANK)], 8)
    for i, t in enumerate((0.20, 0.42, 0.60, 0.75, 0.87, 0.95, 1.0)):
        z, big = lerp(0.172, LENGTH, t) - (0.004 if t == 1.0 else 0), lerp(0.017, 0.0045, t ** 0.6)
        w = 0.022 * (1 - 0.5 * t)
        turned(mb, Vector((0, 0, z - w)), Z, X, [(0, r(z) + 0.0002, WRAP), (0.002, r(z) + 0.0010, WRAP), (2 * w - 0.002, r(z) + 0.0010, WRAP), (2 * w, r(z) + 0.0002, WRAP)], 8)
        mid = Vector((0, r(z) + big * 1.05, z))
        tube(mb, [mid + (X * math.cos(a) + Y * math.sin(a)) * big for a in (TAU * k / 12 for k in range(13))], [max(big * 0.10, 0.0007)] * 13, 5, lambda _: STEEL, cap=False)
        tube(mb, [Vector((0, 0, z - w * 0.6)), mid - Y * big], [0.0010] * 2, 4, lambda _: STEEL, cap=False)
    # the reel: its foot, its stem, the body, and the spool on ahead of it with the line wound on
    foot = Vector((0, 0.012, 0.0))
    tube(mb, [foot + Z * -0.045, foot + Z * 0.035], [0.0045, 0.0045], 8, lambda _: DARK)
    tube(mb, [foot, Vector((0, 0.045, 0.004)), Vector((0, 0.078, 0.0))], [0.0065, 0.0055, 0.0090], 10, lambda _: DARK)
    c = Vector((0, 0.092, 0.012))
    turned(mb, c, Z, X, [(-0.042, 0, DARK), (-0.040, 0.013, DARK), (-0.026, 0.021, DARK), (0.012, 0.022, DARK), (0.012, 0.028, STEEL), (0.026, 0.028, STEEL), (0.026, 0.0215, STEEL),
                         (0.029, 0.0215, BRASS), (0.031, 0.018, (0.62, 0.66, 0.6)), (0.055, 0.018, (0.62, 0.66, 0.6)), (0.057, 0.0215, BRASS), (0.061, 0.020, BRASS), (0.063, 0.009, DARK), (0.071, 0.008, DARK), (0.072, 0, DARK)], 18)
    tube(mb, [c + Vector((0.026, 0, 0.018)), c + Vector((0.034, 0.004, 0.045)), c + Vector((0.020, 0.024, 0.062)), c + Vector((-0.010, 0.030, 0.062)), c + Vector((-0.029, 0.010, 0.046)), c + Vector((-0.026, 0, 0.018))], [0.0013] * 6, 5, lambda _: STEEL, cap=False)
    tube(mb, [c - X * 0.016, c - X * 0.028], [0.008, 0.0065], 10, lambda _: DARK)
    ob = mb.build("rod", mat, custom_normals=True)

    mb = MB()
    tube(mb, [Vector((0.004, 0, 0)), Vector((-0.010, 0, 0)), Vector((-0.014, 0, 0.010)), Vector((-0.016, 0, 0.052))], [0.0042, 0.0045, 0.0042, 0.0036], 8, lambda _: STEEL)
    turned(mb, Vector((-0.016, 0, KNOB.z)), -X, Z, [(-0.004, 0, STEEL), (-0.004, 0.0045, STEEL), (0.004, 0.0045, STEEL), (0.004, 0.007, CORK), (0.016, 0.0105, CORK), (0.032, 0.0100, CORK), (0.038, 0.006, CORK), (0.038, 0, CORK)])
    return ob, mb.build("crank", mat, custom_normals=True)


def fists(mat):
    """As the ones on the axe (snags.py): a fist, and the sleeve running back from it, which the game turns toward the shoulder."""
    def blob(mb, c, r, squash=(1, 1, 1)):
        rows = []
        for i in range(7):
            p = math.pi * i / 6
            rows.append([mb.vert(Vector(c) + Vector((math.sin(p) * math.cos(a) * squash[0], math.sin(p) * math.sin(a) * squash[1], math.cos(p) * squash[2])) * r, (0, 0), SKIN,
                                 (math.sin(p) * math.cos(a), math.sin(p) * math.sin(a), math.cos(p))) for a in (TAU * k / 10 for k in range(10))])
        for a, b in zip(rows, rows[1:]):
            for k in range(10):
                mb.face(a[k], b[k], b[(k + 1) % 10], a[(k + 1) % 10])

    def sleeve(mb, wrist, back):
        d = back.normalized()
        pts = [wrist, wrist + d * 0.05, wrist + d * 0.052, wrist + d * 0.085, wrist + d * 0.09, wrist + d * 0.6]
        rad, col = [0.027, 0.029, 0.038, 0.04, 0.037, 0.058], [SKIN, SKIN, CUFF, CUFF, SLEEVE, SLEEVE]
        tube(mb, pts, rad, 12, lambda i: col[i], cap=False)

    right = MB()                              # on the grip, the reel's stem between the middle fingers
    for k in range(4):
        blob(right, (0.004, 0.020, (k - 1.5) * 0.0225 + (0.004 if k > 1 else -0.004)), 0.0150, (1.75, 1.1, 0.8))
    blob(right, (0.012, -0.018, 0.0), 0.038, (0.85, 0.75, 1.15))
    blob(right, (-0.004, -0.019, 0.050), 0.0155, (0.85, 0.85, 1.9))          # the thumb lies along the top
    sleeve(right, Vector((0.014, -0.026, -0.030)), Vector((0.3, -0.35, -0.9)))
    left = MB()                               # a loose fist about the knob
    for k in range(4):
        blob(left, (0.004 - k * 0.0025, 0.017 - 0.004 * k, 0.018 - k * 0.0170), 0.0135, (1.5, 1.05, 0.8))
    blob(left, (-0.018, -0.002, -0.010), 0.034, (0.75, 0.80, 1.05))
    blob(left, (0.006, -0.006, 0.024), 0.0140, (1.5, 0.9, 0.85))
    sleeve(left, Vector((-0.024, -0.012, -0.030)), Vector((-0.3, -0.35, -0.9)))
    return right.build("handR", mat, custom_normals=True), left.build("handL", mat, custom_normals=True)


def bobber(mat):
    red, white, tip = (0.62, 0.035, 0.02), (0.80, 0.78, 0.70), (0.95, 0.22, 0.03)
    mb, prof = MB(), []
    for i in range(11):                       # a round body, red over white
        a = math.pi * i / 10
        z = -0.020 * math.cos(a)
        prof.append((z + 0.002, max(0.0185 * math.sin(a), 0.0016), white if z < 0.001 else red))
    turned(mb, Vector((0, 0, 0)), Z, X, [(-0.042, 0, white), (-0.040, 0.0016, white)] + prof + [(0.050, 0.0016, white), (0.050, 0.0030, tip), (0.062, 0.0030, tip), (0.063, 0, tip)], 14)
    return mb.build("float", mat, custom_normals=True)


# ---------------------------------------------------------------- the fish

def spots(p, size, seed, share):
    """Round spots strewn over a surface: 0..1 at p. size: m from one to the next; share: how many of them there are."""
    q = Vector((p.x * 0.55, p.y, p.z)) / size           # (the flanks are seen from the side: not stretched across them)
    d, at = noise.voronoi(q + Vector((seed, seed * 1.7, seed * 0.6)))
    here = noise.cell(at[0] * 7.3 + Vector((seed, 0, 0)))
    return (1 - smooth(0.20, 0.36, d[0])) * (abs(here) * 7.77 % 1 < share)


LOOKS = {
    # back, flank, belly; how the flank is spotted; fins; the edge of the lower fins
    "cutthroat": dict(back=(0.085, 0.095, 0.030), flank=(0.40, 0.29, 0.085), belly=(0.62, 0.52, 0.30), blush=(0.52, 0.16, 0.085), spot=(0.012, 0.012, 0.010), every=0.024, fin=(0.30, 0.17, 0.07), edge=None, slash=(0.70, 0.035, 0.02)),
    "dolly": dict(back=(0.040, 0.070, 0.070), flank=(0.20, 0.24, 0.20), belly=(0.66, 0.60, 0.50), blush=(0.30, 0.27, 0.21), spot=(0.75, 0.42, 0.33), every=0.033, fin=(0.34, 0.13, 0.07), edge=(0.85, 0.82, 0.74), slash=None),
    # fresh from the sea: a back like blued steel, bright sides with only a breath of rose, small dark spots above
    "steelhead": dict(back=(0.045, 0.085, 0.105), flank=(0.44, 0.48, 0.49), belly=(0.80, 0.79, 0.75), blush=(0.56, 0.33, 0.31), spot=(0.016, 0.020, 0.024), every=0.019, fin=(0.30, 0.31, 0.28), edge=None, slash=None),
}
SPOTTED = ("cutthroat", "steelhead")         # dark, and on the fins as well; a char's are pale
# along it from the nose (0) to the root of the tail (1): half its height above and below its middle, half its width
BODY = [(0.0, 0.004, 0.004, 0.004), (0.012, 0.014, 0.015, 0.013), (0.04, 0.026, 0.028, 0.024), (0.09, 0.042, 0.044, 0.036), (0.16, 0.058, 0.060, 0.046), (0.25, 0.072, 0.074, 0.053), (0.38, 0.080, 0.084, 0.056),
        (0.52, 0.076, 0.080, 0.051), (0.66, 0.062, 0.064, 0.040), (0.80, 0.044, 0.045, 0.026), (0.91, 0.034, 0.035, 0.016), (1.0, 0.037, 0.038, 0.009)]
ROOT = 0.87                                  # of its length: where the tail fin begins


def girth(t):
    i = max(k for k in range(len(BODY) - 1) if BODY[k][0] <= t)
    (a, *p), (b, *q) = BODY[i], BODY[i + 1]
    k = (t - a) / (b - a)
    m = lambda j, s: (BODY[min(j + 1, len(BODY) - 1)][s] - BODY[max(j - 1, 0)][s]) / (BODY[min(j + 1, len(BODY) - 1)][0] - BODY[max(j - 1, 0)][0]) * (b - a)  # noqa: E731
    return [p[s] * (2 * k**3 - 3 * k**2 + 1) + m(i, s + 1) * (k**3 - 2 * k**2 + k) + q[s] * (3 * k**2 - 2 * k**3) + m(i + 1, s + 1) * (k**3 - k**2) for s in range(3)]


def fish(kind, mat, rows=112, sides=44):
    L, mb = LOOKS[kind], MB()
    at = lambda t: 0.5 - t * ROOT  # noqa: E731                           # y, nose to tail

    def skin(p, t, up):
        """The color of the hide at p: `up` -1 at the belly .. 1 along the back."""
        grain = noise.noise(p * 26)
        c = mix(L["belly"], L["flank"], smooth(-0.78, -0.25, up + 0.08 * grain))
        c = mix(c, L["back"], smooth(0.10, 0.80, up + 0.12 * grain))
        band = math.exp(-((up + 0.05) / 0.20) ** 2) * smooth(0.12, 0.25, t)
        c = mix(c, L["blush"], 0.55 * band)
        if t > 0.2:
            many = {"cutthroat": lerp(0.30, 0.95, smooth(0.25, 0.9, t)), "steelhead": lerp(0.35, 0.75, smooth(0.25, 0.9, t))}.get(kind, 0.8)
            c = mix(c, L["spot"], 0.92 * spots(p, L["every"], 3 if kind == "dolly" else 9, many) * (smooth(0.02, 0.34, up) if kind == "steelhead" else smooth(-0.50, -0.20, up)))
        else:                                                       # the head: smoother, the cheek a little bright, the edge of the gill dark
            c = mix(c, L["blush"], 0.45 * smooth(0.10, 0.16, t) * smooth(-0.55, -0.1, up) * (1 - smooth(0.1, 0.45, up)))
            c = mix(c, tuple(v * 0.35 for v in L["back"]), 0.8 * math.exp(-((t - 0.192 + 0.018 * up * up) / 0.006) ** 2) * smooth(0.75, 0.45, abs(up)))
        mouth = math.exp(-((up + 0.16 + 1.6 * t) / 0.10) ** 2) * (t < 0.105) * (t > 0.008)
        c = mix(c, (0.03, 0.02, 0.015), 0.85 * mouth)
        if L["slash"]:
            c = mix(c, L["slash"], smooth(0.045, 0.06, t) * (1 - smooth(0.12, 0.14, t)) * math.exp(-((up + 0.80) / 0.13) ** 2))
        return c

    rings = []
    for i in range(rows + 1):
        t = (i / rows) ** 1.12
        hi, lo, w = girth(t)
        e = 0.004
        a_, b_ = girth(max(t - e, 0)), girth(min(t + e, 1))
        run = (min(t + e, 1) - max(t - e, 0)) * ROOT
        ring = []
        for k in range(sides):
            a = TAU * k / sides
            s, c = math.sin(a), math.cos(a)
            h = hi if s > 0 else lo
            p = Vector((w * c * (1 - 0.10 * s * s), at(t), h * s))
            slope = ((b_[0 if s > 0 else 1] - a_[0 if s > 0 else 1]) * abs(s) + (b_[2] - a_[2]) * abs(c)) / run
            n = Vector((c / max(w, 1e-3), 0, s / max(h, 1e-3))).normalized()
            ring.append(mb.vert(p, (0, 0), skin(p, t, s), (n + Y * slope).normalized()))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for k in range(sides):
            mb.face(a[k], a[(k + 1) % sides], b[(k + 1) % sides], b[k])
    mb.face(*reversed(rings[0]))
    mb.face(*rings[-1])

    def fin(root, tip, color, sweep=0.0, edge=None, lean=0.0, spotted=False, n=9):
        """A fin between two lines, [(y, z)] along its root and its tip, x out by `lean`: rays drawn into its color."""
        rises = 1 if tip[0][1] > root[0][1] or tip[1][1] > root[1][1] + 0.02 else -1
        for side in (1, -1):
            grid = []
            for i in range(n + 1):
                u = i / n
                a, b = [Vector((0, *(lerp(q[0][j], q[1][j], u) for j in (0, 1)))) for q in (root, tip)]
                row = []
                for m in range(4):
                    v = m / 3
                    p = a.lerp(b, v)
                    p.y -= sweep * math.sin(math.pi * u) * v
                    p += (b - a).normalized() * 0.012 * math.sin(math.pi * u) * v          # its edge a curve
                    p.x += lean * v + side * 0.0016 * (1 - v)
                    ray = 0.80 + 0.20 * math.cos(u * n * math.pi)
                    c = tuple(x * ray for x in mix(tuple(x * 0.8 for x in color), color, v))
                    if edge and u < 0.12:
                        c = edge
                    if spotted and spots(Vector((0, p.y, p.z)), 0.026, 5, 0.8) > 0.4:
                        c = L["spot"]
                    row.append(mb.vert(p, (0, 0), c, Vector((side, 0, 0.25 * (1 if p.z > 0 else -1)))))
                grid.append(row)
            for a, b in zip(grid, grid[1:]):
                for m in range(3):
                    q = (a[m], b[m], b[m + 1], a[m + 1])
                    mb.face(*(q if side * rises < 0 else reversed(q)))

    top = lambda t: (at(t), girth(t)[0] - 0.004)  # noqa: E731
    low = lambda t: (at(t), -girth(t)[1] + 0.004)  # noqa: E731
    F, E, dark = L["fin"], L["edge"], mix(L["back"], L["flank"], 0.6)
    fin((top(0.45), top(0.60)), ((at(0.50), 0.150), (at(0.635), 0.108)), dark, spotted=kind in SPOTTED)
    fin((top(0.81), top(0.835)), ((at(0.855), 0.066), (at(0.880), 0.058)), dark, n=4)                                        # the little fatty one that marks a trout's kin
    fin((low(0.75), low(0.85)), ((at(0.815), -0.118), (at(0.885), -0.074)), F, edge=E)
    for s in (1, -1):
        fin((low(0.53), low(0.58)), ((at(0.60), -0.125), (at(0.635), -0.100)), F, edge=E, lean=0.030 * s, n=6)
        a, b = Vector((0.030 * s, 0)), None
        n0 = len(mb.v)
        fin(((at(0.205), -0.052), (at(0.235), -0.058)), ((at(0.325), -0.100), (at(0.345), -0.078)), F, edge=E, lean=0.040 * s, n=6)
        for j in range(n0, len(mb.v)):                               # the breast fins stand out from the sides
            x, y, z = mb.v[j]
            mb.v[j] = (x + a.x, y, z)
    tail = tuple(lerp(p, q, 0.35) for p, q in zip(dark, F))
    fin(((at(0.985), 0.034), (at(0.985), 0.0)), ((-0.495, 0.098), (-0.462, 0.0)), tail, spotted=kind in SPOTTED, n=8)
    fin(((at(0.985), -0.034), (at(0.985), 0.0)), ((-0.495, -0.098), (-0.462, 0.0)), tail, spotted=kind in SPOTTED, n=8)
    # the eye: gold, with a big dark pupil
    for s in (1, -1):
        t = 0.072
        w, h = girth(t)[2], 0.40 * girth(t)[0]
        turned(mb, Vector((s * w * 0.80, at(t), h)), X * s, Y, [(0, 0.0125, (0.45, 0.30, 0.07)), (0.0045, 0.0115, (0.45, 0.30, 0.07)), (0.0065, 0.0078, (0.55, 0.38, 0.10)), (0.0068, 0.0076, (0.004, 0.004, 0.004)), (0.0082, 0, (0.004, 0.004, 0.004))], 14)
    ob = mb.build(kind, mat, custom_normals=True)
    print(kind, sum(len(f) - 2 for f in mb.f), "triangles")
    return ob


# ---------------------------------------------------------------- pictures

def lit(obs, name="paint"):
    m = bpy.data.materials.new(name)
    n = C.Nodes(m)
    col = n.new("ShaderNodeVertexColor", layer_name="Col")
    b = n.new("ShaderNodeBsdfDiffuse")
    n.link(col.outputs["Color"], b.inputs["Color"])
    n.link(b.outputs[0], n.out.inputs["Surface"])
    for o in obs:
        o.data.materials.clear()
        o.data.materials.append(m)
    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy = 3.4
    so = bpy.data.objects.new("sun", sun)
    so.rotation_euler = (0.5, 0.55, 0.3)
    bpy.context.scene.collection.objects.link(so)
    w = bpy.data.worlds.new("w")
    bpy.context.scene.world = w
    w.color = (0.35, 0.36, 0.38)


def preview(made, folder):
    C.cycles(32)
    lit(made.values())
    show = lambda *names: [setattr(o, "hide_render", k not in names) for k, o in made.items()]  # noqa: E731
    made["dolly"].location.z = -0.34
    made["steelhead"].location.z = -0.68
    show(*LOOKS)
    ortho_camera((8, 0, -0.34), (math.pi / 2, 0, math.pi / 2), 1.1, 1300, 1230)
    render_to(os.path.join(folder, "fish.png"))
    show("rod", "crank", "handR", "handL")
    made["crank"].location = CRANK
    made["handL"].location = CRANK + KNOB
    d = Vector((-0.75, 0.35, 0.35)).normalized()
    ortho_camera(tuple(d * 5 + Vector((0, 0.04, 0.0))), tuple((-d).to_track_quat("-Z", "Y").to_euler()), 0.62, 900, 900)
    render_to(os.path.join(folder, "reel.png"))


INKS = {
    "cutthroat": ("#2f3320", "#8a6a2c", "#d99a4e", "#f6e2ae"),
    "dolly": ("#22393a", "#4d7270", "#9fb8a6", "#f6e6cf"),
    "steelhead": ("#1d3040", "#4f7286", "#a9bcc0", "#f3efe2"),
}


if __name__ == "__main__":
    C.reset()
    paint = bpy.data.materials.new("fishing")
    made = {o.name: o for o in (*rod(paint), *fists(paint), bobber(paint), *(fish(k, paint) for k in LOOKS))}
    if "preview" in sys.argv:
        preview(made, os.environ["FISHING_PREVIEW"])
        sys.exit()
    C.export_glb(os.path.join(C.MODEL_OUT, "fishing.glb"), list(made.values()))
    three = lambda v: [round(v.x, 4), round(v.z, 4), round(-v.y, 4)]  # noqa: E731
    with open(os.path.join(C.MODEL_OUT, "fishing.json"), "w") as f:
        json.dump({"length": LENGTH, "crank": three(CRANK), "knob": three(KNOB)}, f, indent=1)
    C.cycles(96)
    lit(made.values(), "print")
    for k in LOOKS:
        W.INKS[k], W.VIEW[k] = INKS[k], (0.12, math.pi / 2 - 0.12, 1.12)
        W.icon(k, made[k], os.path.join(bpy.app.tempdir, "icon.png"))
