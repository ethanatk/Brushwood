"""The fishing rod everyone carries, the hands on it as its owner sees them, the float, and the fish.

    blender -b --factory-startup -P blender/fishing.py
    blender -b --factory-startup -P blender/fishing.py -- preview       pictures only, in $FISHING_PREVIEW
    blender -b --factory-startup -P blender/fishing.py -- models        everything but the icons

Writes
  assets/models/fishing.glb     rod         along +Z, held at the origin, its reel hanging toward +Y. The game bends it
                                crank       the reel's handle, turning about X through its origin (at CRANK on the rod)
                                handR       your own hand round the grip, and its sleeve; handL: the same, on the crank's knob (arms.py)
                                float       standing in the water, the waterline at the origin
                                cutthroat, dolly, steelhead, rockfish, lingcod, halibut, char, herring
                                            a fish 1 m long, its nose toward +Y, its middle at the origin (the halibut
                                            on edge, its dark side toward +X: the game lays it flat to swim)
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
from snags import tube  # noqa: E402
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


def fists(mat, show=None):
    """Your own hands (arms.py): the right one on the grip, the reel's stem between its middle fingers and the thumb up along the top; the left on
    the crank's knob, as on a handlebar."""
    import arms
    grip = arms.Grip((0.0118, 0.0118), 25, rise=0.42, back=(0.203, -0.558, -0.80), high=(0.0237, 0.0045, -0.0256, -0.0433),
                     thumb=[(-80, 0.0150, 0.036), (-104, 0.0118, 0.066), (-112, 0.0102, 0.092)], nail=None, seed=3)
    knob = arms.Grip((0.0105, 0.0105), sizes=[(0.0105, 0.0105)] * 2 + [(0.0060, 0.0060)] * 2, high=[z - 0.0262 for z in arms.HIGH],
                     thumb=[(-74, 0.0158, 0.0160), (-148, 0.0118, 0.0185), (170, 0.0238, 0.0110)], seed=4)
    return [arms.arm("handR", mat, grip, 1, show=show), arms.arm("handL", mat, knob, -1, frame=((0, 1, 0), (0, 0, 1), (1, 0, 0)), show=show)]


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
    # the sea's. A copper rockfish: brown and copper in clouds, a pale stripe along the back half of its side
    "rockfish": dict(back=(0.115, 0.060, 0.022), flank=(0.46, 0.185, 0.050), belly=(0.72, 0.58, 0.42), blush=(0.66, 0.44, 0.20), fin=(0.26, 0.105, 0.035), edge=None, slash=None),
    # a lingcod: gray-green and brown, blotched like the rock it lies on
    "lingcod": dict(back=(0.060, 0.062, 0.042), flank=(0.215, 0.200, 0.130), belly=(0.58, 0.55, 0.44), blush=(0.36, 0.27, 0.14), fin=(0.18, 0.150, 0.085), edge=None, slash=None),
    # a halibut: dark olive marbled like the sea bed above, white beneath
    "halibut": dict(back=(0.075, 0.068, 0.040), flank=(0.165, 0.145, 0.085), belly=(0.82, 0.80, 0.74), blush=(0.30, 0.27, 0.17), fin=(0.135, 0.115, 0.068), edge=None, slash=None),
    # a cave char: a char whose people have not seen the sun for ten thousand years, and have all but lost their color
    "char": dict(back=(0.40, 0.33, 0.31), flank=(0.62, 0.50, 0.45), belly=(0.82, 0.73, 0.67), blush=(0.74, 0.42, 0.36), spot=(0.88, 0.80, 0.73), every=0.030, fin=(0.68, 0.38, 0.31), edge=(0.90, 0.85, 0.79), slash=None),
    # a Pacific herring: blue-green above, all silver below, and not a spot on it
    "herring": dict(back=(0.022, 0.085, 0.115), flank=(0.52, 0.60, 0.62), belly=(0.86, 0.87, 0.84), blush=(0.60, 0.62, 0.66), fin=(0.40, 0.45, 0.43), edge=None, slash=None),
}
SPOTTED = ("cutthroat", "steelhead")         # dark, and on the fins as well; a char's are pale
# along it from the nose (0) to the root of the tail (1): half its height above and below its middle, half its width
BODY = [(0.0, 0.004, 0.004, 0.004), (0.012, 0.014, 0.015, 0.013), (0.04, 0.026, 0.028, 0.024), (0.09, 0.042, 0.044, 0.036), (0.16, 0.058, 0.060, 0.046), (0.25, 0.072, 0.074, 0.053), (0.38, 0.080, 0.084, 0.056),
        (0.52, 0.076, 0.080, 0.051), (0.66, 0.062, 0.064, 0.040), (0.80, 0.044, 0.045, 0.026), (0.91, 0.034, 0.035, 0.016), (1.0, 0.037, 0.038, 0.009)]
BODIES = {
    "rockfish": [(0.0, 0.006, 0.006, 0.006), (0.012, 0.020, 0.020, 0.016), (0.04, 0.040, 0.038, 0.030), (0.09, 0.070, 0.060, 0.046), (0.16, 0.106, 0.086, 0.061), (0.25, 0.134, 0.110, 0.071), (0.36, 0.145, 0.123, 0.073),
                 (0.50, 0.136, 0.120, 0.067), (0.64, 0.106, 0.096, 0.052), (0.78, 0.066, 0.060, 0.034), (0.90, 0.043, 0.041, 0.020), (1.0, 0.045, 0.045, 0.010)],
    "lingcod": [(0.0, 0.007, 0.009, 0.010), (0.012, 0.019, 0.023, 0.024), (0.04, 0.032, 0.038, 0.038), (0.09, 0.048, 0.054, 0.052), (0.16, 0.063, 0.067, 0.061), (0.25, 0.074, 0.076, 0.062), (0.36, 0.080, 0.082, 0.060),
                (0.52, 0.074, 0.074, 0.052), (0.68, 0.058, 0.056, 0.040), (0.82, 0.040, 0.040, 0.026), (0.92, 0.031, 0.031, 0.015), (1.0, 0.035, 0.035, 0.009)],
    "halibut": [(0.0, 0.008, 0.008, 0.006), (0.012, 0.021, 0.023, 0.012), (0.04, 0.043, 0.047, 0.019), (0.09, 0.075, 0.079, 0.026), (0.16, 0.112, 0.116, 0.033), (0.26, 0.149, 0.151, 0.038), (0.40, 0.168, 0.168, 0.040),
                (0.52, 0.160, 0.160, 0.038), (0.66, 0.119, 0.119, 0.031), (0.80, 0.066, 0.066, 0.022), (0.92, 0.033, 0.033, 0.013), (1.0, 0.037, 0.037, 0.008)],
    "herring": [(0.0, 0.005, 0.007, 0.005), (0.012, 0.014, 0.018, 0.013), (0.04, 0.028, 0.036, 0.023), (0.09, 0.046, 0.056, 0.033), (0.16, 0.063, 0.078, 0.041), (0.26, 0.077, 0.100, 0.046), (0.40, 0.083, 0.111, 0.046),
                (0.54, 0.077, 0.102, 0.041), (0.68, 0.059, 0.076, 0.031), (0.80, 0.041, 0.050, 0.021), (0.91, 0.028, 0.031, 0.012), (1.0, 0.030, 0.032, 0.007)],
}
PARTS = (0.205, 0.37, 0.53, 0.69, 0.86)      # where a cooked one comes apart (cooking.py): a long fin is in pieces that go with it
ROOT = 0.87                                  # of its length: where the tail fin begins


def girth(t, kind=None):
    B = BODIES.get(kind, BODY)
    i = max(k for k in range(len(B) - 1) if B[k][0] <= t)
    (a, *p), (b, *q) = B[i], B[i + 1]
    k = (t - a) / (b - a)
    m = lambda j, s: (B[min(j + 1, len(B) - 1)][s] - B[max(j - 1, 0)][s]) / (B[min(j + 1, len(B) - 1)][0] - B[max(j - 1, 0)][0]) * (b - a)  # noqa: E731
    return [p[s] * (2 * k**3 - 3 * k**2 + 1) + m(i, s + 1) * (k**3 - 2 * k**2 + k) + q[s] * (3 * k**2 - 2 * k**3) + m(i + 1, s + 1) * (k**3 - k**2) for s in range(3)]


def clouds(p, size, seed):
    """Soft blotches of all sizes, -1..1, at p."""
    q = Vector((p.x * 0.6, p.y, p.z)) / size + Vector((seed, seed * 1.3, seed * 0.7))
    return clamp(1.5 * (noise.noise(q) + 0.5 * noise.noise(q * 2.3)), -1, 1)


def sea_skin(kind, p, t, up, right):
    """The hide of the sea's fish. right: 1 on its right side, -1 on its left."""
    L = LOOKS[kind]
    big, small = clouds(p, 0.075, 3), clouds(p, 0.026, 11)
    if kind == "herring":
        c = mix(L["belly"], L["flank"], smooth(-0.75, -0.10, up + 0.05 * small))
        scale = 0.5 + 0.5 * math.sin(p.y * 330 + 0.9 * math.sin(p.z * 420)) * math.sin(p.z * 420)            # large loose scales, each with its own gleam
        c = mix(c, (0.92, 0.95, 0.95), 0.40 * scale * smooth(0.22, 0.28, t) * smooth(0.42, 0.15, up))
        c = mix(c, (0.20, 0.42, 0.44), 0.55 * smooth(0.16, 0.36, up) * smooth(0.60, 0.40, up))                    # a green sheen where the two meet
        c = mix(c, L["back"], smooth(0.34, 0.60, up + 0.05 * small))
        gill = 0.215 - 0.030 * up * up
    elif kind == "halibut":
        c = mix(L["flank"], L["back"], 0.5 + 0.55 * big + 0.25 * small)
        c = mix(c, L["blush"], 0.75 * spots(p, 0.060, 4, 0.55) + 0.45 * spots(p, 0.024, 7, 0.4))
        line = 0.030 * math.exp(-((t - 0.27) / 0.065) ** 2)                     # its side line, arched over the breast fin
        c = mix(c, L["back"], 0.7 * math.exp(-((p.z - line) / 0.0035) ** 2) * (t > 0.2))
        c = mix(L["belly"], c, smooth(-0.12, 0.16, right + 0.10 * small))
        gill = 0.205 - 0.055 * up * up
    elif kind == "rockfish":
        c = mix(L["belly"], L["flank"], smooth(-0.80, -0.35, up + 0.14 * big))
        c = mix(c, L["back"], smooth(-0.15, 0.55, up + 0.55 * big + 0.15 * small))
        c = mix(c, L["blush"], 0.75 * smooth(0.25, 0.7, clouds(p, 0.05, 23)) * smooth(-0.3, 0.1, up))
        c = mix(c, (0.80, 0.62, 0.40), 0.85 * math.exp(-((up - 0.10) / 0.10) ** 2) * smooth(0.42, 0.52, t))      # the clear stripe
        for k in range(3):                                                         # dark bars out from the eye, back over the cheek
            y = (up - 0.36) + (k - 1) * 0.42 + 2.4 * (t - 0.11) * (k - 1)
            c = mix(c, L["back"], 0.65 * math.exp(-(y / 0.07) ** 2) * smooth(0.11, 0.13, t) * smooth(0.235, 0.20, t))
        gill = 0.245 - 0.040 * up * up
    else:
        c = mix(L["belly"], L["flank"], smooth(-0.85, -0.40, up + 0.12 * big))
        c = mix(c, L["back"], smooth(0.0, 0.75, up + 0.35 * small))
        c = mix(c, L["back"], 0.85 * smooth(0.15, 0.45, big) * smooth(-0.55, -0.2, up))
        c = mix(c, L["blush"], 0.75 * spots(p, 0.030, 5, 0.6) * smooth(-0.6, -0.2, up))
        gill = 0.235 - 0.030 * up * up
    c = mix(c, tuple(v * 0.35 for v in L["back"]), 0.75 * math.exp(-((t - gill) / 0.006) ** 2) * smooth(0.95, 0.55, abs(up)) * (1 if kind != "halibut" or right > 0 else 0.3))
    long = {"lingcod": 0.150, "rockfish": 0.105, "halibut": 0.070, "herring": 0.050}[kind]                    # the mouth: a lingcod's is most of its head
    return mix(c, (0.03, 0.02, 0.015), 0.85 * math.exp(-((up + 0.10 + 1.5 * t) / 0.09) ** 2) * (0.008 < t < long))


def fish(kind, mat, rows=112, sides=44):
    L, mb = LOOKS[kind], MB()
    at = lambda t: 0.5 - t * ROOT  # noqa: E731                           # y, nose to tail

    def skin(p, t, up):
        """The color of the hide at p: `up` -1 at the belly .. 1 along the back."""
        if kind in BODIES:
            return sea_skin(kind, p, t, up, p.x / max(girth(t, kind)[2], 1e-4))
        grain = noise.noise(p * 26)
        c = mix(L["belly"], L["flank"], smooth(-0.78, -0.25, up + 0.08 * grain))
        c = mix(c, L["back"], smooth(0.10, 0.80, up + 0.12 * grain))
        band = math.exp(-((up + 0.05) / 0.20) ** 2) * smooth(0.12, 0.25, t)
        c = mix(c, L["blush"], 0.55 * band)
        if t > 0.2:
            many = {"cutthroat": lerp(0.30, 0.95, smooth(0.25, 0.9, t)), "steelhead": lerp(0.35, 0.75, smooth(0.25, 0.9, t))}.get(kind, 0.8)
            c = mix(c, L["spot"], 0.92 * spots(p, L["every"], 3 if kind in ("dolly", "char") else 9, many) * (smooth(0.02, 0.34, up) if kind == "steelhead" else smooth(-0.50, -0.20, up)))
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
        hi, lo, w = girth(t, kind)
        e = 0.004
        a_, b_ = girth(max(t - e, 0), kind), girth(min(t + e, 1), kind)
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

    def fin(root, tip, color, sweep=0.0, edge=None, lean=0.0, spotted=False, n=9, curve=0.012, spiny=False, mark=None):
        """A fin between two lines, [(y, z)] along its root and its tip, x out by `lean`: rays drawn into its color.
        curve: how far its edge bows out; spiny: cut down between its rays; mark: another color it's clouded with."""
        along, out = [root[1][j] - root[0][j] for j in (0, 1)], [tip[0][j] + tip[1][j] - root[0][j] - root[1][j] for j in (0, 1)]
        rises = 1 if along[0] * out[1] - along[1] * out[0] < 0 else -1          # which way round its faces go
        for side in (1, -1):
            grid = []
            for i in range(n + 1):
                u = i / n
                a, b = [Vector((0, *(lerp(q[0][j], q[1][j], u) for j in (0, 1)))) for q in (root, tip)]
                row = []
                for m in range(4):
                    v = m / 3
                    p = a.lerp(b, v * (0.66 if spiny and i % 2 else 1))
                    p.y -= sweep * math.sin(math.pi * u) * v
                    p += (b - a).normalized() * curve * math.sin(math.pi * u) * v          # its edge a curve
                    p.x += lean * v + side * 0.0016 * (1 - v)
                    ray = 0.80 + 0.20 * math.cos(u * n * math.pi)
                    c = tuple(x * ray for x in mix(tuple(x * 0.8 for x in color), color, v))
                    if mark:
                        c = mix(c, mark, 0.8 * smooth(0.05, 0.4, clouds(Vector((0, p.y, p.z)), 0.035, 31)))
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

    top = lambda t: (at(t), girth(t, kind)[0] - 0.004)  # noqa: E731
    low = lambda t: (at(t), -girth(t, kind)[1] + 0.004)  # noqa: E731
    if kind in BODIES:
        sea_fins(kind, fin, at, top, low, mb)
        eyes(kind, mb, at)
        ob = mb.build(kind, mat, custom_normals=True)
        print(kind, sum(len(f) - 2 for f in mb.f), "triangles")
        return ob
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


def sea_fins(kind, fin, at, top, low, mb):
    L = LOOKS[kind]
    F, dark, pale = L["fin"], L["back"], L["blush"]

    def ridge(t0, t1, high, side=1, sweep=0.030, **more):
        """One long fin along the back (or, side -1, under the belly) from t0 to t1, high(u) at u of the way along; in pieces, as the fish is served."""
        ends = [t0, *(t for t in PARTS if t0 + 0.02 < t < t1 - 0.02), t1]
        ts = [t0]
        for a, b in zip(ends, ends[1:]):
            k = max(1, round((b - a) / 0.045))
            ts += [lerp(a, b, (i + 1) / k) for i in range(k)]
        for a, b in zip(ts, ts[1:]):
            root = (top if side > 0 else low)
            tip = lambda t: (at(t) - sweep, root(t)[1] + side * max(high((t - t0) / (t1 - t0)), 0.008))  # noqa: E731
            fin((root(a), root(b)), (tip(a), tip(b)), F, n=2, curve=0.0, mark=pale if kind != "rockfish" else dark, **more)

    def pair(root, tip, lean, off=0.0, n=8, only=(1, -1), mark=None):
        for s in only:
            n0 = len(mb.v)
            fin(root, tip, F if kind != "halibut" or s > 0 else L["belly"], lean=lean * s, n=n, mark=mark)              # (a halibut's blind side is white all over)
            for j in range(n0, len(mb.v)):
                x, y, z = mb.v[j]
                mb.v[j] = (x + off * s, y, z)

    tail = lambda wide, end, notch, n=9: [fin(((at(0.985), (0.031 if kind == "herring" else 0.040) * s), (at(0.985), 0.0)), ((end, wide * s), (end + notch, 0.0)), F, n=n, curve=0.004, mark=dark if kind != "lingcod" else pale) for s in (1, -1)]  # noqa: E731
    if kind == "rockfish":
        ridge(0.27, 0.63, lambda u: 0.030 + 0.085 * math.sin(math.pi * min(u * 1.15 + 0.12, 1)) ** 0.8, spiny=True)
        ridge(0.64, 0.88, lambda u: 0.090 * math.sin(math.pi * (0.22 + 0.70 * u)) ** 0.8)
        ridge(0.68, 0.86, lambda u: 0.098 * math.sin(math.pi * (0.26 + 0.66 * u)) ** 0.8, side=-1)
        pair((low(0.36), low(0.42)), ((at(0.50), -0.205), (at(0.545), -0.150)), 0.030)
        pair(((at(0.262), -0.018), (at(0.290), -0.090)), ((at(0.480), -0.035), (at(0.440), -0.135)), 0.060, 0.062, 10, mark=dark)
        tail(0.090, -0.492, 0.006)
    elif kind == "lingcod":
        ridge(0.225, 0.565, lambda u: 0.022 + 0.040 * math.sin(math.pi * min(u * 0.95 + 0.15, 1)) ** 0.7, spiny=True)
        ridge(0.585, 0.90, lambda u: 0.066 * math.sin(math.pi * (0.20 + 0.72 * u)) ** 0.7)
        ridge(0.60, 0.89, lambda u: 0.048 * math.sin(math.pi * (0.16 + 0.76 * u)) ** 0.7, side=-1)
        pair((low(0.27), low(0.31)), ((at(0.385), -0.135), (at(0.420), -0.105)), 0.028)
        pair(((at(0.240), -0.002), (at(0.265), -0.062)), ((at(0.395), -0.008), (at(0.375), -0.112)), 0.075, 0.052, 10, mark=pale)
        tail(0.074, -0.494, 0.006)
    elif kind == "herring":
        ridge(0.47, 0.60, lambda u: 0.078 * (1 - 0.72 * u) * smooth(-0.25, 0.10, u), sweep=0.034)
        ridge(0.77, 0.90, lambda u: 0.026 * (1 - 0.6 * u), side=-1, sweep=0.018)
        pair((low(0.53), low(0.56)), ((at(0.600), -0.128), (at(0.612), -0.112)), 0.014, n=5)
        pair(((at(0.225), -0.074), (at(0.243), -0.082)), ((at(0.345), -0.112), (at(0.340), -0.098)), 0.026, 0.024, 6)
        tail(0.112, -0.498, 0.078)
    else:
        ridge(0.085, 0.905, lambda u: 0.012 + 0.066 * math.sin(math.pi * u ** 0.92) ** 1.1)
        ridge(0.255, 0.905, lambda u: 0.012 + 0.066 * math.sin(math.pi * u ** 0.80) ** 1.1, side=-1)
        pair(((at(0.228), 0.012), (at(0.242), -0.018)), ((at(0.345), 0.022), (at(0.335), -0.028)), 0.030, 0.036, 6)
        tail(0.100, -0.496, 0.028)


def eyes(kind, mb, at):
    """Gold, with a big dark pupil; a halibut's are both on its right."""
    white = kind == "halibut"
    gold, ring = ((0.62, 0.64, 0.58), (0.74, 0.74, 0.64)) if kind == "herring" else ((0.40, 0.30, 0.10), (0.50, 0.38, 0.14)) if white else ((0.45, 0.28, 0.06), (0.58, 0.38, 0.09))
    where = {"rockfish": [(s, 0.098, 0.50, 0.0215) for s in (1, -1)], "lingcod": [(s, 0.082, 0.60, 0.0125) for s in (1, -1)], "halibut": [(1, 0.066, 0.52, 0.0125), (1, 0.083, -0.02, 0.0125)], "herring": [(s, 0.090, 0.22, 0.0175) for s in (1, -1)]}[kind]
    for s, t, up, r in where:
        hi, lo, w = girth(t, kind)
        h = up * (hi if up > 0 else lo)
        k = r / 0.0125
        turned(mb, Vector((s * w * (1 - up * up) ** 0.5 * (1 - 0.1 * up * up) - s * 0.0035 * k, at(t), h)), X * s, Y,
               [(0, 0.0125 * k, gold), (0.0045 * k, 0.0115 * k, gold), (0.0065 * k, 0.0080 * k, ring), (0.0068 * k, 0.0078 * k, (0.004, 0.004, 0.004)), (0.0082 * k, 0, (0.004, 0.004, 0.004))], 16)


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
    made["char"].location.z = 0.34
    made["herring"].location.z = 0.64
    show("char", "cutthroat", "dolly", "steelhead", "herring")
    ortho_camera((8, 0, 0.0), (math.pi / 2, 0, math.pi / 2), 1.72, 1300, 1720)
    render_to(os.path.join(folder, "fish.png"))
    made["lingcod"].location.z = -0.36
    made["halibut"].location.z = -0.78
    show("rockfish", "lingcod", "halibut")
    ortho_camera((8, 0, -0.40), (math.pi / 2, 0, math.pi / 2), 1.32, 1300, 1560)
    render_to(os.path.join(folder, "sea.png"))
    ortho_camera((6, 5.5, 1.6), Vector((-6, -5.5, -2.0)).to_track_quat("-Z", "Y").to_euler(), 1.55, 1100, 1300)
    render_to(os.path.join(folder, "sea2.png"))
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
    "rockfish": ("#3a2015", "#94481d", "#d98a48", "#f6dfb4"),
    "lingcod": ("#262a1f", "#5c6243", "#a19a6c", "#ece2c0"),
    "halibut": ("#2b281b", "#5d553a", "#938763", "#e9dfc2"),
    "char": ("#5b3f3c", "#a9786b", "#dbb3a0", "#f8e8da"),
    "herring": ("#17394a", "#4a7f8c", "#b4c8c9", "#f6f5ea"),
}


if __name__ == "__main__":
    C.reset()
    paint = bpy.data.materials.new("fishing")
    made = {o.name: o for o in (*rod(paint), *fists(paint), bobber(paint), *(fish(k, paint) for k in LOOKS))}
    if "preview" in sys.argv:
        preview(made, os.environ["FISHING_PREVIEW"])
        sys.exit()
    C.export_glb(os.path.join(C.MODEL_OUT, "fishing.glb"), list(made.values()), attributes=True)
    three = lambda v: [round(v.x, 4), round(v.z, 4), round(-v.y, 4)]  # noqa: E731
    with open(os.path.join(C.MODEL_OUT, "fishing.json"), "w") as f:
        json.dump({"length": LENGTH, "crank": three(CRANK), "knob": three(KNOB)}, f, indent=1)
    if "models" in sys.argv:
        sys.exit()
    C.cycles(96)
    lit(made.values(), "print")
    for k in LOOKS:
        W.INKS[k], W.VIEW[k] = INKS[k], (0.12, math.pi / 2 - 0.12, 1.12)
        W.icon(k, made[k], os.path.join(bpy.app.tempdir, "icon.png"))
