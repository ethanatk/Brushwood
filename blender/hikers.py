"""The four hikers players choose from: two men and two women, each sculpted, dressed, rigged and given its moves.

    blender -b --factory-startup -P blender/hikers.py                      all four
    blender -b --factory-startup -P blender/hikers.py -- a c               only some
    blender -b --factory-startup -P blender/hikers.py -- moves             only their moves, put into the models already made (seconds)
    blender -b --factory-startup -P blender/hikers.py -- clay a            pictures of one, bare, in $HIKER_PREVIEW
    blender -b --factory-startup -P blender/hikers.py -- look a            pictures of one, dressed and coloured

Writes assets/models/hiker_<id>.glb for each and assets/models/hikers.json. Facing +Y here, which is -Z
(three.js "forward") once exported; the feet stand on the origin.

How each is made, and why:
  * Sculpted with distance fields (sculpt.py), as Bigfoot is: smooth forms melted together, so the clothes
    drape and the face reads as one surface, not a stack of tubes and balls.
  * In pieces meshed at their own detail: the face finely, the boots and hands finely, the clothes coarser.
    The seams are hidden where real ones are: the neck goes into the collar, the hands into the cuffs, the
    trousers over the boots. Each piece is thinned to a triangle budget (BUDGET).
  * One skinned mesh on one skeleton (the same bone names for all four; their own proportions), whose
    clips are worked out from where the feet and hands must be (hiker_moves.py).
  * No textures: light and shade are painted into the vertex colours (creases darker, from the distance
    field), and the parts a player chooses are their own materials the game tints:
        jacket, skin, hair, pack     white-ish in the vertex colours, coloured by the game
        kit                          trousers, boots, straps: coloured here
        eyes                         coloured here
    Hats are separate meshes on the same skeleton (hat_bush, hat_beanie, hat_cap), shown one at a time.
"""
import json
import math
import os
import sys

import bmesh
import bpy
import numpy as np
import openvdb
from mathutils import Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bigfoot_moves as BM  # noqa: E402
import common as C  # noqa: E402
import hiker_moves as MV  # noqa: E402
import sculpt as S  # noqa: E402

# ---------------------------------------------------------------- who they are
# shoulders: half the width between the shoulder joints; hips: the same for the hip joints. chest, waist, seat:
# half-width and half-depth of the body in its clothes there. limb: how thick arms and legs are. head: the head's size.
HIKERS = {
    "a": dict(label="Tall man, slim build, short hair", sex="m", H=1.86, shoulders=0.186, hips=0.088, chest=(0.168, 0.112), waist=(0.142, 0.098),
              seat=(0.158, 0.106), limb=0.94, neck=0.060, head=1.00, hair="taper", beard=None, jacket="shell", eye=(0.22, 0.13, 0.06),
              face=dict(jaw=1.00, chin=1.08, brow=1.05, nose=1.06, lips=0.88, cheek=0.92, wide=0.97), trousers=(0.105, 0.098, 0.074), boots=(0.105, 0.062, 0.034)),
    "b": dict(label="Man, broad and sturdy, beard", sex="m", H=1.76, shoulders=0.200, hips=0.094, chest=(0.198, 0.140), waist=(0.184, 0.140),
              seat=(0.176, 0.122), limb=1.14, neck=0.068, head=1.04, hair="crop", beard="full", jacket="puffy", eye=(0.10, 0.16, 0.24),
              face=dict(jaw=1.16, chin=1.0, brow=1.12, nose=1.10, lips=0.95, cheek=1.08, wide=1.06), trousers=(0.038, 0.040, 0.042), boots=(0.068, 0.040, 0.024)),
    "c": dict(label="Tall woman, athletic, ponytail", sex="f", H=1.72, shoulders=0.170, hips=0.094, chest=(0.150, 0.104), waist=(0.122, 0.088),
              seat=(0.166, 0.112), limb=0.90, neck=0.050, head=0.96, bust=0.95, hair="ponytail", beard=None, jacket="soft", eye=(0.17, 0.16, 0.07),
              face=dict(jaw=0.84, chin=0.86, brow=0.62, nose=0.84, lips=1.06, cheek=1.10, wide=0.95), trousers=(0.052, 0.058, 0.044), boots=(0.140, 0.120, 0.105)),
    "d": dict(label="Woman, shorter and sturdy, bob", sex="f", H=1.62, shoulders=0.168, hips=0.100, chest=(0.168, 0.122), waist=(0.150, 0.112),
              seat=(0.186, 0.128), limb=1.04, neck=0.053, head=0.97, bust=1.15, hair="bob", beard=None, jacket="fleece", eye=(0.09, 0.05, 0.03),
              face=dict(jaw=0.88, chin=0.86, brow=0.64, nose=0.86, lips=1.04, cheek=1.16, wide=1.00), trousers=(0.135, 0.112, 0.072), boots=(0.085, 0.055, 0.035)),
}
BUDGET = {"body": 5600, "head": 4600, "hand": 760, "boot": 640, "hat": 560}
STRAP, SOLE, LACE, ROLL = (np.array(c) for c in ((0.022, 0.023, 0.024), (0.028, 0.024, 0.021), (0.20, 0.12, 0.05), (0.05, 0.085, 0.065)))
MATS = ("jacket", "kit", "skin", "hair", "pack", "eyes")
JACKET, KIT, SKIN, HAIR, PACK, EYES = range(6)


def ramp(a, b, x):
    t = np.clip((np.asarray(x, dtype=float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    return a + (b - a) * t


def unit(v):
    v = np.asarray(v, dtype=float)
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def side(p, s):
    return np.array((p[0] * s, p[1], p[2]), dtype=float)


# ---------------------------------------------------------------- shapes, each with the name of what it's made of

def ell(c, r, rot=None):
    c, r = np.asarray(c, np.float32), np.asarray(r, np.float32) * np.ones(3, np.float32)
    R = np.asarray(rot, np.float32).T if rot is not None else np.eye(3, dtype=np.float32)

    def fn(x, y, z):
        p = [x - c[0], y - c[1], z - c[2]]
        q = [R[i, 0] * p[0] + R[i, 1] * p[1] + R[i, 2] * p[2] for i in range(3)]
        k0 = np.sqrt(sum((q[i] / r[i]) ** 2 for i in range(3)))
        k1 = np.sqrt(sum((q[i] / r[i] ** 2) ** 2 for i in range(3)))
        return (k0 * (k0 - 1) / np.maximum(k1, 1e-6)).astype(np.float32)
    ext = np.sqrt(((R.T * r) ** 2).sum(axis=1))
    return fn, c - ext, c + ext


def cap(a, b, ra, rb):
    """A capsule from a to b, its radius going from ra to rb."""
    a, b = np.asarray(a, np.float32), np.asarray(b, np.float32)
    ba = b - a
    l2 = float(ba @ ba)

    def fn(x, y, z):
        px, py, pz = x - a[0], y - a[1], z - a[2]
        t = np.clip((px * ba[0] + py * ba[1] + pz * ba[2]) / l2, 0, 1)
        d = np.sqrt((px - ba[0] * t) ** 2 + (py - ba[1] * t) ** 2 + (pz - ba[2] * t) ** 2)
        return (d - (ra + (rb - ra) * t)).astype(np.float32)
    r = max(ra, rb)
    return fn, np.minimum(a, b) - r, np.maximum(a, b) + r


def box(c, half, r, rot=None):
    """A box with rounded edges (r), half its size each way; rot turns it."""
    c, half = np.asarray(c, np.float32), np.asarray(half, np.float32)
    R = np.asarray(rot, np.float32).T if rot is not None else np.eye(3, dtype=np.float32)
    inner = half - r

    def fn(x, y, z):
        p = [x - c[0], y - c[1], z - c[2]]
        q = [np.abs(R[i, 0] * p[0] + R[i, 1] * p[1] + R[i, 2] * p[2]) - inner[i] for i in range(3)]
        out = np.sqrt(sum(np.maximum(qi, 0) ** 2 for qi in q))
        inside = np.minimum(np.maximum(np.maximum(q[0], q[1]), q[2]), 0)
        return (out + inside - r).astype(np.float32)
    ext = np.sqrt(((R.T * half) ** 2).sum(axis=1))
    return fn, c - ext, c + ext


def stuffed(shape, by):
    """A shape filled out so its flat sides bulge, by up to `by` at their middles. (Nothing here should be quite flat:
    the thinning folds triangles over on a flat side, where it costs nothing, and they show as dark flecks.)"""
    fn, lo, hi = shape
    mid, half = (np.asarray(lo) + hi) / 2, (np.asarray(hi) - lo) / 2

    def out(x, y, z):
        u = [np.clip(np.abs(v - mid[i]) / half[i], 0, 1) for i, v in enumerate((x, y, z))]
        two = np.sort(np.stack(np.broadcast_arrays(*[(1 - q * q) for q in u])), axis=0)      # least across the side faced: use the other two
        return (fn(x, y, z) - by * two[1] * two[2]).astype(np.float32)
    return out, lo - by, hi + by


def clip(shape, keep):
    """A shape kept only where keep(x, y, z) is negative (a half-space, say)."""
    fn, lo, hi = shape
    return (lambda x, y, z: np.maximum(fn(x, y, z), keep(x, y, z)).astype(np.float32)), lo, hi


def above(z0):
    return lambda x, y, z: (z0 - z) * np.ones_like(x * y)


def below(z0):
    return lambda x, y, z: (z - z0) * np.ones_like(x * y)


def frozen(c, lo, hi):
    """The field as it is now, as a shape's function (for shells that follow a surface already made)."""
    d, flo, vox, n = c.d.copy(), np.asarray(c.lo, dtype=np.float32), c.vox, np.asarray(c.n)

    def fn(x, y, z):
        x, y, z = np.broadcast_arrays(x, y, z)
        p = np.stack([x.ravel(), y.ravel(), z.ravel()], axis=1).astype(np.float32)
        q = np.clip((p - flo) / vox, 0, n - 1.001)
        i = q.astype(int)
        f = q - i
        out = np.zeros(len(q), dtype=np.float32)
        for k in range(8):
            o = np.array([(k >> 2) & 1, (k >> 1) & 1, k & 1])
            out += np.prod(np.where(o, f, 1 - f), axis=1) * d[i[:, 0] + o[0], i[:, 1] + o[1], i[:, 2] + o[2]]
        return out.reshape(x.shape)
    return fn


def both_(f, g):
    """Where both keep: the larger of two keep-functions."""
    return lambda x, y, z: np.maximum(f(x, y, z), g(x, y, z))


def plane(p0, n):
    """Negative on the side n points away from: keeps what's behind the plane through p0."""
    n = unit(n)
    return lambda x, y, z: (x - p0[0]) * n[0] + (y - p0[1]) * n[1] + (z - p0[2]) * n[2]


GAP = 0.014           # m between the trouser legs, below the crotch: enough for the mesher (vox ≈ 6 mm) to keep them apart
KEEP = 6e-4           # how strongly the thinning spares the points marked to keep (Blender adds edge length × this to a squared distance)


class Clay(S.Field):
    """A field that remembers what each of its shapes is made of, so its surface can be told apart afterward."""

    def __init__(self, lo, hi, vox):
        super().__init__(lo, hi, vox)
        self.parts = []                    # (made of, fn, lo, hi)
        self.of = None

    def add(self, shape, k=0.02, of=None, cut=False):
        fn, lo, hi = shape
        self._blend(lo, hi, fn, k, cut)
        if not cut:
            self.parts.append((of if of is not None else self.of, fn, np.asarray(lo), np.asarray(hi)))

    def made_of(self, p, reach=0.03):
        """For each point, what the nearest of the shapes is made of."""
        best = np.full(len(p), 1e9)
        out = np.zeros(len(p), dtype=int)
        for of, fn, lo, hi in self.parts:
            near = ((p > lo - reach) & (p < hi + reach)).all(axis=1)
            if not near.any():
                continue
            q = p[near]
            d = fn(q[:, 0], q[:, 1], q[:, 2])
            cur = best[near]
            win = d < cur
            cur[win] = d[win]
            best[near] = cur
            o = out[near]
            o[win] = of
            out[near] = o
        return out

    def nearest2(self, p, reach=0.03):
        """For each point, the two nearest materials and how far each is: (first, its distance, second, its)."""
        labels = sorted({of for of, *_ in self.parts})
        D = np.full((len(p), len(labels)), 1e9)
        for of, fn, lo, hi in self.parts:
            j = labels.index(of)
            near = ((p > lo - reach) & (p < hi + reach)).all(axis=1)
            if near.any():
                q = p[near]
                D[near, j] = np.minimum(D[near, j], fn(q[:, 0], q[:, 1], q[:, 2]))
        o = np.argsort(D, axis=1)
        r = np.arange(len(p))
        L = np.array(labels)
        two = len(labels) > 1
        return L[o[:, 0]], D[r, o[:, 0]], L[o[:, 1 if two else 0]], D[r, o[:, 1 if two else 0]] + (0 if two else 1e9)

    detail = None          # optional: fn(points) → 0..1, where fine shape matters most (the face's features)

    def mesh(self, name, faces, mirror=False):
        """As sculpt.py's, but thinned with care. Where one material meets another, and wherever `detail` says,
        points are held back from the thinning: a hairline, a strap's edge or a lip keeps its line, and the
        triangles saved there come out of plain cloth instead. A symmetric piece is thinned the same on both
        sides, or its face comes out lopsided."""
        band = 4 * self.vox
        g = openvdb.FloatGrid(band)
        g.copyFromArray(np.clip(self.d, -band, band).astype(np.float32))
        pts, tris, quads = g.convertToPolygons(isovalue=0.0, adaptivity=0.0)
        pts = pts * self.vox + self.lo
        me = bpy.data.meshes.new(name)
        me.from_pydata(pts.tolist(), [], tris.tolist() + quads.tolist())
        me.validate()
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me)
        bm.free()
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        have = sum(len(p.vertices) - 2 for p in me.polygons)
        if have > faces:
            P = S.points(ob).astype(float)
            E = np.empty(len(me.edges) * 2, dtype=np.int32)
            me.edges.foreach_get("vertices", E)
            E = E.reshape(-1, 2)
            of = self.made_of(P)
            seam = np.zeros(len(P))
            cross = E[of[E[:, 0]] != of[E[:, 1]]]
            seam[cross.ravel()] = 1.0
            for _ in range(2):                                        # and a little either side of it
                grow = np.zeros(len(P))
                np.maximum.at(grow, E[:, 0], seam[E[:, 1]] * 0.6)
                np.maximum.at(grow, E[:, 1], seam[E[:, 0]] * 0.6)
                seam = np.maximum(seam, grow)
            keep = np.minimum(np.maximum(seam, self.detail(P) if self.detail else 0), 0.9)   # (at 1 a point is never thinned)
            vg = ob.vertex_groups.new(name="keep")
            for w in np.unique(np.round(keep, 2)):                     # (to Blender a group's weight means "thin here")
                vg.add(np.nonzero(np.round(keep, 2) == w)[0].tolist(), float(w), "REPLACE")
            mod = ob.modifiers.new("thin", "DECIMATE")
            mod.ratio = faces / have
            mod.use_symmetry, mod.symmetry_axis = mirror, "X"
            mod.vertex_group, mod.vertex_group_factor, mod.invert_vertex_group = "keep", KEEP, True
            dg = bpy.context.evaluated_depsgraph_get()
            out = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
            ob.modifiers.clear()
            ob.vertex_groups.clear()
            ob.data = out
        print(f"{name}: {have} → {sum(len(p.vertices) - 2 for p in ob.data.polygons)} triangles")
        return ob

    def snap(self, p, off=0.0):
        """Points moved onto the surface, or off above it, a short step at a time (far from every shape the
        field is flat, and a long step would fling them)."""
        p = np.atleast_2d(np.asarray(p, dtype=np.float32))
        for _ in range(40):
            p = p - self.slope(p) * np.clip(self.at(p) - off, -0.006, 0.006)[:, None]
        return p


# ---------------------------------------------------------------- the skeleton's joints, from each one's measurements

def joints(h):
    H, k = h["H"], h["H"] / 1.75
    hs = h["head"] * k ** 0.3 * 1.06
    J = {}
    J["ankle"] = (h["hips"] * 0.80, -0.012 * k, 0.046 * H)
    J["heel"] = (h["hips"] * 0.80, -0.062 * k, 0.012)
    J["ball"] = (h["hips"] * 0.80 + 0.012, 0.128 * k * (1.04 if h["sex"] == "m" else 0.96), 0.022)
    J["knee"] = (h["hips"] * 0.86, 0.012 * k, 0.284 * H)
    J["hip"] = (h["hips"], 0.0, 0.506 * H)
    J["pelvis"] = (0, -0.008, 0.538 * H)
    J["spine"] = (0, -0.014, 0.615 * H)
    J["chest"] = (0, -0.022, 0.706 * H)
    J["neck"] = (0, -0.030, 0.822 * H)
    J["skull"] = (0, -0.006 * hs, H - 0.106 * hs)                     # the middle of the skull: its crown at the height
    J["head"] = (0, -0.020 * hs, J["skull"][2] - 0.060 * hs)          # where the head turns on the neck
    J["shoulder"] = (h["shoulders"], -0.018, 0.803 * H)               # a little below the neck's foot: shoulders slope
    a, f = 0.186 * H, 0.146 * H
    out, fwd = math.radians(28), math.radians(3)                     # held out only as far as sculpting needs: they mostly hang
    d1 = np.array((math.sin(out), math.sin(fwd), -math.cos(out)))
    d2 = unit(d1 + (0, 0.14, 0))                                     # the elbow a little bent
    J["elbow"] = tuple(np.array(J["shoulder"]) + unit(d1) * a)
    J["wrist"] = tuple(np.array(J["elbow"]) + d2 * f)
    J = {n: np.array(v, dtype=float) for n, v in J.items()}
    return J, hs


# ---------------------------------------------------------------- the body in its clothes, and the pack

def body(h, J):
    H, k, f = h["H"], h["H"] / 1.75, h["limb"]
    sex = h["sex"]
    c = Clay((-0.62, -0.50, 0.04 * H), (0.62, 0.34, 0.885 * H), 0.0062)
    cw, cd = h["chest"]
    ww, wd = h["waist"]
    sw, sd = h["seat"]
    hem = 0.548 * H                                                  # where the jacket ends
    # ---- trousers
    c.of = KIT
    c.add(ell((0, -0.012, 0.528 * H), (sw, sd, 0.070 * H)), 0.03)
    for s in (-1, 1):
        q = {n: side(v, s) for n, v in J.items() if n[0] != "_"}
        hipz = q["hip"] + (s * 0.012, 0, 0.0)
        c.add(ell((s * sw * 0.42, -0.050 * (sd / 0.11), 0.500 * H), (sw * 0.50, sd * 0.62, 0.070 * H)), 0.035)        # seat
        c.add(cap(hipz + (s * 0.004, 0.004, -0.010), q["knee"] + (0, 0.004, 0.012), 0.098 * f * (1.05 if sex == "f" else 1), 0.068 * f), 0.035)
        c.add(ell(mix(hipz, q["knee"], 0.36) + (s * 0.012, 0.010, 0), (0.074 * f, 0.072 * f, 0.13 * H)), 0.04)       # thigh
        c.add(cap(q["knee"] + (0, 0.006, 0.010), q["ankle"] + (0, 0.004, 0.095 * H - J["ankle"][2]), 0.066 * f, 0.062 * f), 0.03)
        c.add(ell(q["knee"] + (0, 0.024, 0.006), (0.050 * f, 0.044 * f, 0.054 * f)), 0.025)                            # knee
        c.add(ell(mix(q["knee"], q["ankle"], 0.30) + (0, -0.018, 0), (0.058 * f, 0.060 * f, 0.10 * H)), 0.035)        # calf, through the cloth
        c.add(cap(q["ankle"] + (0, 0.004, 0.120 * H - J["ankle"][2]), q["ankle"] + (0, 0.010, 0.082 * H - J["ankle"][2]), 0.062 * f, 0.066 * f), 0.01)  # the hem, over the boot
        if h["jacket"] == "fleece":                                  # cargo pockets on the thighs
            c.add(box(mix(hipz, q["knee"], 0.55) + (s * 0.072 * f, 0.004, 0), (0.016, 0.060, 0.085), 0.014, S.turn("Z", 4 * s)), 0.02)
    c.add(ell((0, 0.004, 0.476 * H), (0.070, 0.070, 0.040)), 0.04)                                                    # crotch
    # The legs are two legs: a slot between them from just under the crotch to the ground, so the mesh has a surface
    # down each inner leg and they part when they swing, instead of a web between the knees like a skirt. Nothing at
    # the crotch (a crease runs into it), widening to GAP; smoothed, so the inner sides read as cloth pressed together.
    top, full = 0.452 * H, 0.405 * H
    half = lambda z: -0.015 + (GAP / 2 + 0.015) * np.clip((top - z) / (top - full), 0, 1)    # noqa: E731
    c.add(((lambda x, y, z: (np.abs(x) - half(z)) * np.ones_like(y)), (-0.03, -0.30, 0.0), (0.03, 0.30, top + 0.02)), 0.012, cut=True)
    # ---- the jacket
    c.of = JACKET
    lower = (max(sw, ww) + 0.010, max(sd, wd) + 0.008, 0.074 * H)
    c.add(clip(ell((0, -0.008, 0.590 * H), lower), above(hem)), 0.012)                                               # its skirt, a little loose
    c.add(ell((0, 0.000, 0.618 * H), (ww, wd, 0.075 * H)), 0.05)
    if h.get("bust"):
        b = h["bust"]
        c.add(ell((0, -0.004, 0.690 * H), (cw * 0.93, cd * 0.94, 0.090 * H)), 0.05)
        for s in (-1, 1):
            c.add(ell((s * 0.054 * k, cd * 0.42, 0.720 * H), (0.064 * b, 0.050 * b, 0.056 * b), S.turn("Z", -8 * s)), 0.05)
        c.add(ell((0, cd * 0.34, 0.702 * H), (cw * 0.70, 0.060 * b, 0.050 * b)), 0.05)                                 # the cloth drawn over them
    else:
        c.add(ell((0, -0.004, 0.692 * H), (cw * 0.95, cd, 0.094 * H)), 0.05)
        for s in (-1, 1):
            c.add(ell((s * 0.066 * k, cd * 0.40, 0.746 * H), (0.074 * k * f, 0.040, 0.050 * k), S.turn("Z", -10 * s)), 0.045)   # chest
    if h["beard"]:                                                   # a little stomach
        c.add(ell((0, wd * 0.30, 0.612 * H), (ww * 0.88, wd * 0.86, 0.070 * H)), 0.05)
    c.add(ell((0, -0.010, 0.758 * H), (cw, cd * 0.88, 0.058 * H)), 0.05)                                               # upper chest
    c.add(ell((0, -cd * 0.48, 0.752 * H), (cw * 0.86, cd * 0.62, 0.080 * H)), 0.05)                                   # shoulder blades
    neck = J["neck"]
    for s in (-1, 1):
        q = {n: side(v, s) for n, v in J.items() if n[0] != "_"}
        c.add(cap(neck + (s * 0.026, -0.010, 0.022), q["shoulder"] + (-s * 0.034, -0.002, -0.002), 0.040 * f ** 0.5, 0.042 * f ** 0.5), 0.05)   # sloping from the neck to the shoulder
        c.add(ell(q["shoulder"] + (-s * 0.010, 0.002, -0.014), (0.046 * f, 0.051 * f, 0.054 * f)), 0.035)             # shoulder
        # the sleeve: one long taper from the shoulder to the cuff (a bulge halfway down reads as a puffed sleeve)
        c.add(cap(q["shoulder"] + (-s * 0.004, 0, -0.016), q["elbow"], 0.048 * f, 0.041 * f), 0.03)
        c.add(cap(q["elbow"], q["wrist"] + unit(q["wrist"] - q["elbow"]) * 0.004, 0.041 * f, 0.036 * f), 0.012)
        c.add(ell(mix(q["elbow"], q["wrist"], 0.25), (0.041 * f, 0.075 * f, 0.042 * f), S.frame(q["wrist"] - q["elbow"], (0, 1, 0))), 0.02)     # (long the way of the arm: frame's second axis)
        c.add(cap(q["wrist"] - unit(q["wrist"] - q["elbow"]) * 0.030, q["wrist"] + unit(q["wrist"] - q["elbow"]) * 0.004, 0.038 * f, 0.039 * f), 0.008)  # cuff
        # the armpit: the sleeve meets the side, not a ball on a stick
        c.add(cap(q["shoulder"] + (-s * 0.07, -0.01, -0.08), (s * cw * 0.80, -0.01, 0.700 * H), 0.040 * f, 0.050), 0.05)
    # the collar, standing up round the neck, open at the throat
    nk = h["neck"]
    col = (0, -0.006, neck[2] + 0.030)
    top = plane((0, 0, neck[2] + 0.074), (0, 0.38, 0.92))           # higher at the back than at the chin
    c.add(clip(cap((0, -0.012, neck[2] - 0.010), (0, 0.004, neck[2] + 0.100), nk + 0.017, nk + 0.012), top), 0.02)
    c.add(clip(cap((0, -0.012, neck[2] + 0.030), (0, 0.004, neck[2] + 0.100), nk + 0.021, nk + 0.017), lambda x, y, z: np.maximum(top(x, y, z), -top(x, y, z) - 0.008)), 0.004)   # its rolled edge
    c.add(cap((0, -0.012, neck[2] - 0.02), (0, 0.006, neck[2] + 0.12), nk + 0.003, nk + 0.001), 0.003, cut=True)
    if h["jacket"] == "puffy":                                       # quilted: the baffles bulge between their seams
        fn0, lo0, hi0 = ell((0, -0.004, 0.672 * H), (cw * 1.01, cd * 1.03, 0.150 * H))
        c.add(clip((lambda x, y, z: fn0(x, y, z) + 0.0045 * np.cos(z * math.tau / 0.072), lo0, hi0), above(hem + 0.03)), 0.03)
    # ---- the pack, and its straps
    pk = k ** 0.6
    back = -(cd + 0.028)
    pc = np.array((0, back - 0.098 * pk, 0.688 * H))
    tilt = S.turn("X", -1)                                           # flat along the back
    c.of = PACK
    c.add(stuffed(box(pc, (0.150 * pk, 0.095 * pk, 0.215 * pk), 0.055 * pk, tilt), 0.012), 0.02)
    c.add(stuffed(box(pc + (0, 0.006, 0.232 * pk), (0.152 * pk, 0.104 * pk, 0.040 * pk), 0.034 * pk, tilt), 0.008), 0.015)               # the lid
    c.add(stuffed(box(pc + (0, -0.098 * pk, -0.060 * pk), (0.112 * pk, 0.034 * pk, 0.100 * pk), 0.026 * pk, tilt), 0.012), 0.012)        # front pocket
    for s in (-1, 1):
        c.add(stuffed(box(pc + (s * 0.150 * pk, -0.006, -0.110 * pk), (0.028 * pk, 0.060 * pk, 0.080 * pk), 0.022 * pk), 0.008), 0.01)    # side pockets
    c.of = KIT
    c.add(cap(pc + (-0.180 * pk, -0.010, -0.262 * pk), pc + (0.180 * pk, -0.010, -0.262 * pk), 0.056 * pk, 0.056 * pk), 0.008, ROLL_OF)   # sleeping pad
    # straps: laid on the jacket where it really is
    for s in (-1, 1):
        pts = [(s * 0.080, back + 0.004, 0.786 * H), (s * 0.088, -0.050, 0.838 * H), (s * 0.094, 0.030, 0.832 * H), (s * 0.098, cd * 0.82, 0.776 * H),
               (s * 0.104, cd * 0.92, 0.712 * H), (s * 0.112, cd * 0.86, 0.664 * H), (s * cw * 0.86, cd * 0.20, 0.626 * H), (s * cw * 0.80, back * 0.8, 0.608 * H)]
        on = c.snap(np.array(pts, dtype=np.float32), 0.004)
        for a, b in zip(on, on[1:]):
            c.add(cap(a, b, 0.0115, 0.0115), 0.006, STRAP_OF)
    sternum = c.snap(np.array([(-0.10, cd * 0.9, 0.738 * H), (0.10, cd * 0.9, 0.738 * H)], dtype=np.float32), 0.010)
    c.add(cap(sternum[0], sternum[1], 0.007, 0.007), 0.004, STRAP_OF)
    belt = [c.snap(np.array([(math.sin(a) * (ww + 0.03), math.cos(a) * (wd + 0.03), 0.578 * H)], dtype=np.float32), 0.006)[0] for a in np.linspace(-2.1, 2.1, 9)]
    for a, b in zip(belt, belt[1:]):
        c.add(cap(a, b, 0.014, 0.014), 0.008, STRAP_OF)
    c.add(box(belt[4] + (0, 0.010, 0), (0.026, 0.010, 0.018), 0.006), 0.004, STRAP_OF)                                 # buckle
    return c


STRAP_OF = 6          # made of: straps (kit, coloured as straps)
ROLL_OF = 14          # made of: the sleeping pad (kit)


# ---------------------------------------------------------------- the head, its face and its hair

def head(h, J):
    """Sculpted at one size round the skull's middle, which is the origin here; placed and grown by Piece.

    Laid out from a real face's landmarks (a man's, 23 cm from crown to chin): the eyes halfway down, the base
    of the nose two thirds, the lips' meeting at 0.078 under the middle, the chin at 0.124; the ears from
    brow to nose base, set back at the middle of the head's length. A woman's is narrower in the jaw and chin,
    softer at the brow, fuller at the lips (HIKERS[...]["face"])."""
    fc = h["face"]
    P = lambda x, y, z: np.array((x, y, z), dtype=float)  # noqa: E731
    c = Clay(P(-0.13, -0.17, -0.27), P(0.13, 0.17, 0.13), 0.0019)
    W, jaw, brow, nose, lips, cheek, chin = fc["wide"], fc["jaw"], fc["brow"], fc["nose"], fc["lips"], fc["cheek"], fc["chin"]
    male = h["sex"] == "m"
    op = 1.0 if male else 1.12                                       # how open the eyes are
    c.of = SKIN
    # the skull, the forehead tilting back from the brow, and the face below
    c.add(ell(P(0, -0.012, 0.020), (0.074 * W, 0.097, 0.086)), 0.02)
    c.add(ell(P(0, 0.038, 0.034), (0.066 * W, 0.058, 0.060)), 0.03)                                         # forehead
    c.add(ell(P(0, 0.050, -0.030), (0.058 * W, 0.050, 0.050)), 0.03)                                        # upper jaw, under the cheeks
    under = plane(P(0, -0.004, -0.084), (0, -0.43, -0.90))              # the jaw's underside, angle to chin
    c.add(clip(ell(P(0, 0.026, -0.074), (0.051 * W * jaw, 0.060, 0.056)), under), 0.024)                    # the lower jaw
    c.add(ell(P(0, 0.074, -0.074), (0.030, 0.020, 0.024)), 0.02)                                            # round the mouth
    c.add(ell(P(0, 0.074, -0.106 * chin ** 0.5), (0.020 * jaw ** 0.7, 0.014, 0.015 * chin)), 0.018)         # chin
    for s in (-1, 1):
        c.add(ell(P(s * 0.050 * W, 0.058, -0.018), (0.023 * cheek, 0.018, 0.016 * cheek), S.turn("Z", 22 * s)), 0.02)    # cheekbone
        c.add(ell(P(s * 0.040 * W, 0.064, -0.050), (0.024 * cheek, 0.020, 0.028)), 0.026)                  # the cheek's flesh
        c.add(cap(P(s * 0.010, 0.091, 0.010), P(s * 0.050 * W, 0.078, 0.013), 0.0090 * brow, 0.0070 * brow), 0.012)   # brow
    # the neck, from under the jaw on into the collar
    nk = h["neck"] / J["_hs"]
    c.add(cap(P(0, -0.016, -0.050), P(0, -0.014, -0.250), nk * 0.90, nk * 1.04), 0.012)
    c.add(cap(P(0, 0.016, -0.128), P(0, 0.010, -0.230), nk * 0.55, nk * 0.70), 0.010)                      # the throat, in front
    if male:
        c.add(ell(P(0, 0.044, -0.150), (0.008, 0.008, 0.012)), 0.012)                                      # Adam's apple
    # eyes: a shallow socket, lids over the eyeball, and the almond slit between them
    for s in (-1, 1):
        e = P(s * EYE[0] * W, EYE[1], EYE[2])
        c.add(ell(e + (0, 0.019, 0.002), (0.016, 0.008, 0.0105)), 0.012, cut=True)
        c.add(ell(e, EYE_R * 1.10), 0.004)
        c.add(ell(e + (0, EYE_R * 0.96, 0.0008), (0.0128 * op ** 0.5, 0.0095, 0.0057 * op), S.turn("Y", -5 * s)), 0.0016, cut=True)
        c.add(cap(e + (-s * 0.009, 0.0105, 0.0090), e + (s * 0.011, 0.0090, 0.0078), 0.0026, 0.0022), 0.003)         # upper lid's fold
        c.add(cap(e + (-s * 0.009, 0.0110, -0.0080), e + (s * 0.010, 0.0090, -0.0072), 0.0020, 0.0018), 0.003)        # lower lid
    # the nose: bridge, tip, wings, nostrils
    nb = 0.060 * nose ** 0.5                                         # how far down its base is
    nw = nose ** 1.5                                                 # and how big it is
    c.add(cap(P(0, 0.088, -0.004), P(0, 0.114 * nose ** 0.4, -nb + 0.016), 0.0068 * nw, 0.0088 * nw), 0.008)
    c.add(ell(P(0, 0.115 * nose ** 0.4, -nb + 0.012), np.array((0.0096, 0.0098, 0.0094)) * nw), 0.006)
    c.add(ell(P(0, 0.106 * nose ** 0.4, -nb + 0.004), (0.0060, 0.0080, 0.0045)), 0.004)                    # under the tip
    for s in (-1, 1):
        c.add(ell(P(s * 0.0150 * nw, 0.101 * nose ** 0.4, -nb + 0.006), np.array((0.0080, 0.0090, 0.0072)) * nw), 0.006)   # its wings
        c.add(ell(P(s * 0.0068, 0.106 * nose ** 0.4, -nb + 0.0010), (0.0034, 0.0052, 0.0024)), 0.002, cut=True)   # nostrils
    # the mouth
    c.add(cap(P(-0.021 * lips, 0.091, -0.0730), P(0.021 * lips, 0.091, -0.0730), 0.0046 * lips, 0.0046 * lips), 0.006, LIP_OF)
    c.add(ell(P(0, 0.0955, -0.0722), (0.0125 * lips, 0.0055, 0.0048 * lips)), 0.006, LIP_OF)              # the upper lip's bow
    c.add(ell(P(0, 0.0900, -0.0840), (0.0170 * lips, 0.0068, 0.0060 * lips)), 0.006, LIP_OF)
    c.add(cap(P(-0.026 * lips, 0.090, -0.0785), P(0.026 * lips, 0.090, -0.0785), 0.0015, 0.0015), 0.0012, cut=True)   # where they meet
    for s in (-1, 1):
        c.add(ell(P(s * 0.026 * lips, 0.086, -0.0786), (0.0018, 0.0022, 0.0018)), 0.002, cut=True)       # its corners
    c.add(ell(P(0, 0.1015, -0.0645), (0.0034, 0.0022, 0.0050)), 0.002, cut=True)                          # the groove above
    c.add(ell(P(0, 0.0895, -0.0925), (0.012, 0.004, 0.004)), 0.004, cut=True)                              # the dip under the lower lip
    # ears, set back, from the brow to the base of the nose
    for s in (-1, 1):
        R = S.turn("Z", -14 * s) @ S.turn("X", -12)
        e = P(s * 0.075 * W, -0.006, -0.026)
        c.add(ell(e, (0.0095, 0.018, 0.031), R), 0.005)
        c.add(ell(e + (s * 0.0062, 0.003, 0.003), (0.0050, 0.0115, 0.0185), R), 0.0025, cut=True)
        c.add(ell(e + (-s * 0.003, 0.012, -0.004), (0.006, 0.006, 0.009)), 0.004)                         # where it joins the cheek
    hair(h, c, P, 1.0)
    def detail(p):                                                    # noqa: E306  the eyes, nose and mouth; less, the ears
        face = ramp(0.075, 0.045, np.linalg.norm((p - (0, 0.090, -0.040)) * (1.0, 1.4, 0.75), axis=1)) * (p[:, 1] > 0.04)
        ears = ramp(0.036, 0.020, np.linalg.norm(np.abs(p) - (0.075, 0.006, 0.026), axis=1)) * 0.5
        return np.maximum(face, ears)
    c.detail = detail
    return c


EYE = (0.0320, 0.066, -0.006)       # the eyeballs' middles, from the skull's
EYE_R = 0.0118
LIP_OF = 7            # made of: lips (skin, coloured redder)
BROW_OF = 8           # made of: eyebrows (hair)


def hair(h, c, P, hs):
    """The hair, the eyebrows, and a beard if there is one. Each style sits only so far proud of the skull
    (PROUD), so the hats, made to fit over it, don't cut through."""
    c.of = HAIR
    W = h["face"]["wide"]
    style = h["hair"]
    fine, arch = (0.70, 0.003) if h["sex"] == "f" else (1.0, 0.0)
    for s in (-1, 1):                                                 # eyebrows, along the brow; a woman's finer, and arched
        c.add(cap(P(s * 0.014, 0.0980, 0.0140), P(s * 0.032, 0.0955, 0.0160 + arch), 0.0042 * fine, 0.0040 * fine), 0.003, BROW_OF)
        c.add(cap(P(s * 0.032, 0.0955, 0.0160 + arch), P(s * 0.051, 0.0830, 0.0110), 0.0040 * fine, 0.0022 * fine), 0.003, BROW_OF)
    head_now = frozen(c, (-0.13, -0.17, -0.27), (0.13, 0.17, 0.13))
    box_ = ((-0.13, -0.17, -0.20), (0.13, 0.17, 0.15))

    def shell(t, keep, fade=0.006):
        """The head grown by t (a number, or fn(x, y, z)) where keep is negative; thinning to nothing toward
        keep's edge, as hair does at a hairline, so there's no rim."""
        def fn(x, y, z):
            th = t(x, y, z) if callable(t) else t
            return np.maximum(head_now(x, y, z) - th * np.clip(-keep(x, y, z) / fade, 0, 1), keep(x, y, z))
        return fn, *box_
    hl = 0.068 if h["sex"] == "m" else 0.064                         # the hairline, 5 to 6 cm over the brows,
    temples = lambda x, y, z: (np.abs(x) - 0.045) * 0.55 + (y - 0.062) * 0.75 - (z - hl + 0.010) * 0.36  # noqa: E731  curving back at the temples
    line = both_(plane(P(0, 0.084, hl), (0, 0.50, -0.87)), temples)
    nape = lambda z0, tip: plane(P(0, 0, z0), (0, tip, -1))           # noqa: E731  and round the back, at the ears' tops in front
    both = both_
    if style == "taper":                                              # short at the back and sides, fuller on top, swept up in front
        c.add(shell(lambda x, y, z: 0.006 + 0.012 * ramp(-0.01, 0.07, z) * ramp(-0.08, -0.02, y), both(line, nape(-0.040, 0.30)), 0.009), 0.004)
        c.add(clip(ell(P(0, 0.060, 0.074), (0.050, 0.034, 0.030)), plane(P(0, 0.090, 0.050), (0, 0.6, -0.8))), 0.02)   # a little lift at the front
        for s in (-1, 1):
            sb = c.snap(np.array([P(s * 0.070 * W, 0.024, -0.002), P(s * 0.066 * W, 0.030, -0.030)]), 0.001)
            c.add(cap(sb[0], sb[1], 0.0045, 0.0035), 0.004)                                                         # sideburns
    elif style == "crop":
        c.add(shell(0.0065, both(lambda x, y, z: line(x, y, z) - 0.003, nape(-0.048, 0.28))), 0.004)
        for s in (-1, 1):
            sb = c.snap(np.array([P(s * 0.070 * W, 0.024, -0.002), P(s * 0.066 * W, 0.030, -0.040)]), 0.001)
            c.add(cap(sb[0], sb[1], 0.005, 0.0045), 0.005)
    elif style == "ponytail":                                         # drawn back smooth, tied at the back of the head
        pl = line
        c.add(shell(lambda x, y, z: 0.006 + 0.006 * ramp(-0.02, 0.06, z), both(pl, nape(-0.066, 0.45))), 0.004)
        c.add(ell(P(0, -0.096, -0.030), (0.026, 0.020, 0.024)), 0.014)                                        # gathered
        c.add(cap(P(0, -0.104, -0.034), P(0, -0.112, -0.030), 0.0115, 0.0115), 0.002, TIE_OF)                # the tie
        tail = [P(0, -0.112, -0.036), P(0, -0.126, -0.070), P(0, -0.132, -0.115), P(0, -0.128, -0.160), P(0, -0.118, -0.196)]
        for a, b, ra, rb in zip(tail, tail[1:], (0.015, 0.022, 0.022, 0.017), (0.022, 0.022, 0.017, 0.007)):
            c.add(cap(a, b, ra, rb), 0.016)
    elif style == "bob":                                              # to the jaw, hanging straight from the head's widest
        face = lambda x, y, z: -ell(P(0, 0.100, -0.035), (0.074 * W, 0.090, 0.100))[0](x, y, z)  # noqa: E731
        bottom = plane(P(0, 0, -0.090), (0, -0.25, -0.97))
        front = both_(plane(P(0, 0.086, hl - 0.006), (0, 0.62, -0.78)), temples)
        c.add(shell(0.016, both(face, front), 0.010), 0.006)
        c.add(shell(0.006, both(face, front)), 0.004)
        c.add(clip(ell(P(0, -0.012, 0.000), (0.088 * W, 0.110, 0.400)), both(both(face, bottom), both(below(0.030), plane(P(0, 0.036, 0), (0, 0.96, 0.28))))), 0.010)   # the curtain, hanging straight, behind the cheekbones
    if h["beard"] == "full":                                          # close and full, round the jaw, over the lip, clear of the mouth
        jawline = ell(P(0, 0.040, -0.074), (0.064 * W * h["face"]["jaw"], 0.074, 0.060))
        mouth = lambda x, y, z: -ell(P(0, 0.104, -0.080), (0.022, 0.030, 0.011))[0](x, y, z)  # noqa: E731
        c.add(clip(jawline, both(both(plane(P(0, 0, -0.036), (0, -0.40, 0.92)), mouth), lambda x, y, z: plane(P(0, 0.100, 0), (0, 1, 0))(x, y, z) - 0.010)), 0.008)
        c.add(ell(P(0, 0.088, -0.116), (0.030, 0.024, 0.026)), 0.016)                                         # fuller at the chin
        for s in (-1, 1):
            c.add(cap(P(s * 0.004, 0.1075, -0.0665), P(s * 0.027, 0.0985, -0.0745), 0.0050, 0.0042), 0.005)    # moustache
    return c


PROUD = {"taper": 0.020, "crop": 0.009, "ponytail": 0.014, "bob": 0.026}     # how far the hair stands off the skull, at most, on top


TIE_OF = 9            # made of: a hair tie (kit)


# ---------------------------------------------------------------- hands and boots

def hand(h, J, s):
    """Relaxed, fingers a little curled, palm in, thumb forward. Sized to the hiker."""
    w, e = J["wrist"] * (s, 1, 1), J["elbow"] * (s, 1, 1)
    k = (h["H"] / 1.75) * h["limb"] ** 0.25 * (1.04 if h["sex"] == "m" else 0.93)
    F = S.frame(w - e, (-s, 0.0, -0.4))          # across (toward the thumb), along, palm side
    if F[1, 0] < 0:
        F[:, 0] *= -1
    A = lambda a, b, cc: w + F @ (np.array((a, b, cc)) * k)  # noqa: E731
    c = Clay(w - 0.16, w + 0.16, 0.0021)
    c.of = SKIN
    c.add(cap(A(0, -0.050, 0), A(0, 0.012, 0), 0.026 * k, 0.024 * k), 0.01)                  # wrist, into the cuff
    c.add(ell(A(0.0, 0.048, -0.001), np.array((0.040, 0.046, 0.0145)) * k, F), 0.022)     # palm
    c.add(ell(A(0.026, 0.034, 0.008), np.array((0.015, 0.028, 0.013)) * k, F), 0.016)     # heel of the thumb
    for i, (a, ln) in enumerate(((0.027, 0.95), (0.009, 1.04), (-0.009, 0.98), (-0.026, 0.80))):
        p = A(a, 0.084, -0.002)
        ang = math.radians(9 + 4 * i)
        r = 0.0092 - 0.0006 * i
        pts = [p]
        for seg, bend in ((0.040, 17), (0.026, 20), (0.020, 14)):
            pts.append(pts[-1] + F @ np.array((a * 0.08, math.cos(ang), math.sin(ang))) * seg * ln * k)
            ang += math.radians(bend)
        for q0, q1, r0, r1 in zip(pts, pts[1:], (r, r * 0.92, r * 0.84), (r * 0.94, r * 0.86, r * 0.74)):
            c.add(cap(q0, q1, r0 * k, r1 * k), 0.004)
    t = [A(0.026, 0.018, 0.010), A(0.040, 0.044, 0.020), A(0.044, 0.068, 0.028), A(0.041, 0.087, 0.034)]    # the thumb lies by the first finger
    for q0, q1, r0, r1 in zip(t, t[1:], (0.0128, 0.0112, 0.0098), (0.0115, 0.0100, 0.0082)):
        c.add(cap(q0, q1, r0 * k, r1 * k), 0.008)
    return c, F


def boot(h, J, s):
    a = J["ankle"] * (s, 1, 1)
    k = (h["H"] / 1.75) * (1.03 if h["sex"] == "m" else 0.95)
    R = S.turn("Z", -6 * s)
    A = lambda x, y, z: np.array((a[0], a[1], 0)) + R @ (np.array((x * s, y, z)) * (k, k, 1))  # noqa: E731
    lo = 0.105 * h["H"]
    c = Clay(np.array((a[0] - 0.12, a[1] - 0.14, -0.01)), np.array((a[0] + 0.12, a[1] + 0.26, lo + 0.03)), 0.0024)
    c.of = KIT
    c.add(box(A(0.002, 0.050, 0.016), (0.052, 0.150, 0.016), 0.012), 0.004, SOLE_OF)                 # the sole
    c.add(ell(A(0, -0.050, 0.060), (0.046, 0.054, 0.050)), 0.03)                                     # heel
    c.add(cap(A(0, -0.010, 0.070), A(-0.004, 0.132, 0.052), 0.048, 0.036), 0.03)                     # instep and vamp
    c.add(ell(A(0.000, 0.150, 0.046), (0.050, 0.058, 0.030)), 0.03)                                  # the toe box
    c.add(ell(A(0.000, 0.158, 0.040), (0.048, 0.050, 0.026)), 0.01, RAND_OF)                         # toe cap, rubber
    c.add(cap(A(0, -0.012, 0.070), A(0, -0.006, lo), 0.050, 0.047), 0.02)                            # the shaft, up under the trousers
    c.add(cap(A(0, -0.008, lo - 0.024), A(0, -0.004, lo - 0.004), 0.051, 0.051), 0.006)              # padded collar
    c.add(cap(A(0, 0.040, 0.094), A(0, 0.006, lo - 0.010), 0.024, 0.020), 0.012)                     # the tongue and laces
    return c


SOLE_OF, RAND_OF = 10, 11


# ---------------------------------------------------------------- hats, made to fit over each one's hair

def hats(h, J):
    """Each sculpted round the skull's middle, as the head is."""
    hs = 1.0
    C0 = np.zeros(3)
    P = lambda x, y, z: np.array((x, y, z), dtype=float)  # noqa: E731
    W = h["face"]["wide"]
    proud = PROUD[h["hair"]]
    head_ = (0.074 * W + proud * 0.8 + 0.004, 0.097 + proud * 0.8 + 0.004, 0.086 + proud + 0.004)
    out = {}
    # the bush hat: a pinched crown and a wide, gently turned-down brim
    c = Clay(P(-0.20, -0.20, -0.02), P(0.20, 0.20, 0.16), 0.0022 * hs)
    c.of = HATBAND_OF
    c.add(clip(ell(P(0, -0.008, 0.030), np.array(head_) + 0.004), lambda x, y, z: np.maximum(below(P(0, 0, 0.060)[2])(x, y, z), above(P(0, 0, 0.036)[2])(x, y, z))), 0.004)
    c.of = HAT_OF
    c.add(clip(ell(P(0, -0.008, 0.040), np.array(head_) + 0.003), above(P(0, 0, 0.058)[2])), 0.008)
    c.add(ell(P(0, -0.008, 0.096), (head_[0] * 0.92, head_[1] * 0.94, 0.048)), 0.03)
    c.add(ell(P(0, -0.008, 0.130), (head_[0] * 0.55, head_[1] * 0.80, 0.012)), 0.02, cut=True)        # the crease along the top
    brim = lambda x, y, z: ell(P(0, -0.008, 0.036), (0.165, 0.180, 0.010))[0](x, y, z) + 0.012 * ((x - C0[0]) ** 2 + (y - C0[1]) ** 2) * 8  # noqa: E731
    lo_, hi_ = P(-0.17, -0.19, 0.0), P(0.17, 0.19, 0.06)
    c.add((lambda x, y, z: brim(x, y, z + 0.022 * ((x - C0[0]) ** 2 + (y - C0[1]) ** 2) * 30), lo_, hi_), 0.012)
    c.add(clip(ell(P(0, -0.008, 0.030), np.array(head_) - 0.002), lambda x, y, z: -np.ones_like(x * y * z)), 0.004, cut=True)
    c.add(ell(P(0, -0.008, 0.010), np.array(head_) - 0.002), 0.004, cut=True)                          # hollow, to sit on the head
    out["bush"] = c
    # the beanie: knit, down over the ears, with a turned-up cuff
    c = Clay(P(-0.14, -0.15, -0.06), P(0.14, 0.15, 0.15), 0.0020 * hs)
    c.of = HAT_OF
    knit = ell(P(0, -0.010, 0.026), np.array(head_) + (0.004, 0.004, 0.012))
    c.add(clip((lambda x, y, z: knit[0](x, y, z) + 0.0016 * np.cos(np.arctan2(x - C0[0], y - C0[1]) * 46), knit[1], knit[2]), above(P(0, 0, -0.012)[2] + 0.0)), 0.004)
    c.add(clip(ell(P(0, -0.010, 0.006), np.array(head_) + (0.010, 0.010, 0.0)), lambda x, y, z: np.maximum(below(P(0, 0, 0.026)[2])(x, y, z), above(P(0, 0, -0.016)[2])(x, y, z))), 0.004, HATBAND_OF)
    c.add(ell(P(0, -0.008, -0.010), np.array(head_) - 0.002), 0.004, cut=True)
    out["beanie"] = c
    # the cap: six panels' dome, a button, and a curved peak
    c = Clay(P(-0.13, -0.14, -0.02), P(0.13, 0.22, 0.14), 0.0020 * hs)
    c.of = HAT_OF
    c.add(clip(ell(P(0, -0.004, 0.026), np.array(head_) + (0.002, 0.002, 0.000)), above(P(0, 0, 0.022)[2])), 0.004)
    c.add(ell(P(0, -0.004, 0.026 + head_[2] + 0.001), (0.007, 0.007, 0.004)), 0.003, HATBAND_OF)
    peak = lambda x, y, z: box(P(0, 0.140, 0.030), (0.090, 0.060, 0.0045), 0.004)[0](x, y, z + 0.9 * (x - C0[0]) ** 2 / hs)  # noqa: E731
    c.add(clip((peak, P(-0.10, 0.07, 0.0), P(0.10, 0.21, 0.05)), lambda x, y, z: -ell(P(0, -0.004, 0.026), np.array(head_) + 0.001)[0](x, y, z)), 0.006)
    c.add(ell(P(0, -0.004, 0.006), np.array(head_) - 0.002), 0.004, cut=True)
    out["cap"] = c
    return out


HAT_OF, HATBAND_OF = 12, 13


# ---------------------------------------------------------------- pieces: each sculpt, where it goes and how big

class Piece:
    def __init__(self, name, clay, at=(0, 0, 0), k=1.0, budget=None):
        self.name, self.clay, self.at, self.k = name, clay, np.asarray(at, dtype=float), k
        self.budget = budget or BUDGET[name.rstrip("LR")]

    def local(self, p):
        return (np.asarray(p) - self.at) / self.k

    def mesh(self, faces=None):
        ob = self.clay.mesh(self.name, faces or self.budget, mirror=self.name in ("body", "head", "hat"))
        me = ob.data
        P = S.points(ob).astype(float) * self.k + self.at
        me.vertices.foreach_set("co", P.astype(np.float32).ravel())
        me.update()
        return ob


def eyeball(h, J, s):
    """An eyeball looking ahead: a white, the iris in its own colour with a darker rim, and the pupil."""
    hs, W = J["_hs"], h["face"]["wide"]
    c = J["skull"] + hs * np.array((EYE[0] * W * s, EYE[1], EYE[2]))
    r, m = EYE_R * hs, 16
    iris = np.array(h["eye"])
    rings = ((14, (0.006, 0.005, 0.005)), (17, iris * 0.8), (27, iris), (31, iris * 0.45), (36, (0.62, 0.58, 0.54)), (70, (0.72, 0.68, 0.64)), (115, (0.50, 0.44, 0.40)))
    P, Cc = [c + (0, r, 0)], [rings[0][1]]
    for deg, col in rings:
        a = math.radians(deg)
        for i in range(m):
            b = C.TAU * i / m
            P.append(c + r * np.array((math.sin(a) * math.cos(b), math.cos(a), math.sin(a) * math.sin(b))))
            Cc.append(col)
    F = [(0, 1 + (i + 1) % m, 1 + i) for i in range(m)]
    for j in range(len(rings) - 1):
        for i in range(m):
            a_, b_ = 1 + j * m + i, 1 + j * m + (i + 1) % m
            F += [(a_, b_, b_ + m), (a_, b_ + m, a_ + m)]
    P = np.array(P)
    return P, np.array(F), unit(P - c), np.array(Cc, dtype=float)


def pieces(h):
    J, hs = joints(h)
    J["_hs"] = hs
    out = [Piece("body", body(h, J)), Piece("head", head(h, J), J["skull"], hs)]
    for s, t in ((1, "R"), (-1, "L")):
        cl, F = hand(h, J, s)
        p = Piece("hand" + t, cl)
        p.frame = F
        out.append(p)
        out.append(Piece("boot" + t, boot(h, J, s)))
    return out, J


# ---------------------------------------------------------------- dressing: what each point is made of, and its colour

MAT_OF = {JACKET: JACKET, KIT: KIT, SKIN: SKIN, HAIR: HAIR, PACK: PACK, STRAP_OF: KIT, ROLL_OF: KIT, LIP_OF: SKIN, BROW_OF: HAIR,
          TIE_OF: KIT, SOLE_OF: KIT, RAND_OF: KIT, HAT_OF: 0, HATBAND_OF: 0}
HAT_LOOK = {"bush": ((0.28, 0.22, 0.13), (0.045, 0.035, 0.026)), "beanie": ((0.055, 0.060, 0.066), (0.050, 0.055, 0.060)),
            "cap": ((0.085, 0.100, 0.060), (0.060, 0.070, 0.040))}


def wobble(P, scale, oct=3):
    return np.array([noise.fractal(Vector(v) * scale, 1.0, 2.0, oct) for v in P])


TINT_OF = {JACKET: 0, SKIN: 1, LIP_OF: 1, HAIR: 2, BROW_OF: 2, PACK: 3}      # the four colours a player chooses
SOFT = 0.0010          # how soft the line between two materials is, in a piece's own units


def paint(h, piece, P, q, of):
    """Each point's own colour, as if it were made of `of`. Where a player's colour goes on top (TINT_OF),
    this is near white: the detail the tint is multiplied into."""
    col = np.ones((len(P), 3)) * 0.9
    H = h["H"]
    is_ = lambda *labels: np.isin(of, labels)  # noqa: E731
    # the jacket and the pack; their zips and seams darker
    jk = is_(JACKET)
    col[jk & (np.abs(P[:, 0]) < 0.0055) & (P[:, 1] > 0) & (P[:, 2] < 0.86 * H) & (P[:, 2] > 0.55 * H)] = 0.30
    if h["jacket"] == "puffy":
        seam = ramp(0.90, 0.99, -np.cos(P[:, 2] * math.tau / 0.072)) * (P[:, 2] > 0.58 * H) * (P[:, 2] < 0.81 * H)
        col[jk] *= (1 - 0.40 * seam[jk])[:, None]
    col[is_(PACK)] = 0.86
    kit = is_(KIT)
    col[kit] = np.array(h["trousers"])
    knees = ramp(0.05, 0.0, np.abs(P[:, 2] - 0.29 * H)) * (P[:, 1] > 0.03)
    col[kit] *= (1 + 0.25 * knees[kit])[:, None]
    col[is_(STRAP_OF, TIE_OF)] = STRAP
    col[is_(ROLL_OF)] = ROLL
    col[is_(SOLE_OF)] = SOLE
    col[is_(RAND_OF)] = SOLE * 1.3
    if piece.name.startswith("boot"):
        col[kit] = np.array(h["boots"])
        a = piece.ankle
        lace = kit & (P[:, 1] - a[1] > 0.022) & (np.abs(P[:, 0] - a[0]) < 0.020) & (P[:, 2] > 0.05)
        on = np.sin(P[:, 2] * math.tau / 0.014) > 0.2
        col[lace & on] = LACE
        col[lace & ~on] *= 0.5
    # skin: warmer where blood shows (lips, nose, cheeks, ears), darker in the lids' creases
    sk = is_(SKIN, LIP_OF)
    if piece.name == "head":
        L = q
        warm = np.maximum.reduce([ramp(0.030, 0.012, np.linalg.norm((L - (0, 0.118, -0.046)) * (1, 1, 1.2), axis=1)) * 0.5,
                                  ramp(0.032, 0.010, np.linalg.norm(np.abs(L) - (0.044, -0.064, 0.040), axis=1)) * 0.40,
                                  ramp(0.016, 0.004, np.abs(np.abs(L[:, 0]) - 0.080)) * (np.abs(L[:, 2] + 0.026) < 0.035) * 0.45])
        col[sk] *= (1 - warm[sk, None] * (0, 0.20, 0.24))
        lid = ramp(0.0055, 0.0, np.minimum(*(np.linalg.norm(L - (s_ * EYE[0] * h["face"]["wide"], EYE[1] + EYE_R * 1.02, EYE[2]), axis=1) - EYE_R * 0.92 for s_ in (-1, 1))))
        col[sk] *= (1 - 0.45 * lid[sk])[:, None]
        if h["sex"] == "m" and not h["beard"]:                        # a day's growth
            jaw = ramp(-0.050, -0.074, L[:, 2]) * ramp(0.02, 0.06, L[:, 1])
            col[sk] *= (1 - 0.05 * jaw[sk])[:, None]
        col[is_(LIP_OF)] *= np.array((0.93, 0.74, 0.72))
    # hair: strands that catch the light
    hr = is_(HAIR, BROW_OF)
    col[hr] = 0.80 * (1 + 0.25 * wobble(q[hr] * (1, 1, 0.3), 260, 2))[:, None]
    col[is_(BROW_OF)] *= 0.85
    if piece.name == "hat":
        main, band = HAT_LOOK[piece.style]
        col[is_(HAT_OF)] = main
        col[is_(HATBAND_OF)] = band
        if piece.style == "beanie":
            col *= (1 + 0.10 * np.sin(np.arctan2(q[:, 0], q[:, 1]) * 46))[:, None]
    tint = np.zeros((len(P), 4))
    for lab, t in TINT_OF.items():
        tint[of == lab, t] = 1.0
    return col, tint


def dress(h, piece, ob):
    """The piece as arrays: points, triangles, normals, detail, tints and base. The game shows each point as
    detail × (its share of each chosen colour) + base: the chosen colours go on the jacket, skin, hair and pack,
    the base is what isn't chosen (straps, trousers, boots).

    Where two materials meet the colour fades from one to the other over a couple of millimetres, worked out
    from how near each point is to the nearest shape of each, so a hairline or a strap's edge is soft rather
    than following the triangles' ragged edges."""
    me = ob.data
    me.calc_loop_triangles()
    P = S.points(ob).astype(float)
    F = np.array([t.vertices for t in me.loop_triangles])
    cl = piece.clay
    k = piece.k
    q = piece.local(P)
    n = cl.slope(q)
    ao = cl.openness(q, n, tuple(r / k for r in (0.004, 0.010, 0.024, 0.05)))
    l1, d1, l2, d2 = cl.nearest2(q)
    c1, t1 = paint(h, piece, P, q, l1)
    c2, t2 = paint(h, piece, P, q, l2)
    w2 = (0.5 * np.exp(-(d2 - d1) / (SOFT / max(k, 0.5))))[:, None]
    w1 = 1 - w2
    on1, on2 = t1.sum(axis=1, keepdims=True), t2.sum(axis=1, keepdims=True)      # 1 where a player's colour goes
    tw = w1 * on1 + w2 * on2
    detail = (w1 * on1 * c1 + w2 * on2 * c2) / np.maximum(tw, 1e-6)
    base = w1 * (1 - on1) * c1 + w2 * (1 - on2) * c2
    tint = w1 * t1 + w2 * t2
    shade = (0.42 + 0.58 * ao ** 0.85)[:, None] * (1 + 0.06 * wobble(P, 90)[:, None])
    return P, F, unit(n), np.clip(detail * shade, 0, 1), tint, np.clip(base * shade, 0, 1), l1


def assemble(h, with_hats=True):
    """The hiker as arrays (body, head, hands and boots together), its eyes, and its hats apart."""
    ps, J = pieces(h)
    parts = []
    for p in ps:
        if p.name.startswith("boot"):
            p.ankle = J["ankle"] * ((1 if p.name.endswith("R") else -1), 1, 1)
        ob = p.mesh()
        parts.append((p.name,) + dress(h, p, ob))
        bpy.data.objects.remove(ob)
    J["_frames"] = {p.name: p.frame for p in ps if hasattr(p, "frame")}
    eyes = [eyeball(h, J, s) for s in (-1, 1)]
    hs = {}
    if with_hats:
        for name, cl in hats(h, J).items():
            hp = Piece("hat", cl, J["skull"], J["_hs"])
            hp.style = name
            ob = hp.mesh()
            hs[name] = dress(h, hp, ob)
            bpy.data.objects.remove(ob)
    return parts, eyes, hs, J


def merge(parts):
    """Pieces in one: points, triangles, normals, colours, tints, and which piece each point came from."""
    out = [[], [], [], [], [], [], [], []]
    at = 0
    for name, P, F, N, Cc, T, B, L in parts:
        for o, a in zip(out, (P, F + at, N, Cc, T, B, L, np.full(len(P), name, dtype=object))):
            o.append(a)
        at += len(P)
    return [np.concatenate(a) for a in out]


def tinted(Cc, T, B, tint):
    """The colours as the game shows them."""
    rgb = np.array([tint[n] for n in ("jacket", "skin", "hair", "pack")])
    return Cc * (T @ rgb) + B


def to_mesh(name, P, F, N, Cc, mat_name="hiker"):
    me = bpy.data.meshes.new(name)
    me.from_pydata(P.tolist(), [], F.tolist())
    me.materials.append(bpy.data.materials.get(mat_name) or bpy.data.materials.new(mat_name))
    me.shade_smooth()
    ca = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
    ca.data.foreach_set("color", np.concatenate([np.clip(Cc, 0, 1), np.ones((len(Cc), 1))], axis=1).astype(np.float32).ravel())
    me.color_attributes.active_color = ca
    me.color_attributes.render_color_index = me.color_attributes.active_color_index
    me.normals_split_custom_set_from_vertices(np.asarray(N).tolist())
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


# ---------------------------------------------------------------- the skeleton, and what each bone moves

def skeleton(h, J):
    heads, tails, parents = {}, {}, {}
    H = h["H"]

    def bone(n, a, b, parent):
        heads[n], tails[n], parents[n] = tuple(map(float, a)), tuple(map(float, b)), parent
    bone("root", (0, 0, 0), (0, 0.2, 0), None)
    bone("pelvis", J["pelvis"], J["spine"], "root")
    bone("spine", J["spine"], J["chest"], "pelvis")
    bone("chest", J["chest"], J["neck"], "spine")
    bone("neck", J["neck"], J["head"], "chest")
    bone("head", J["head"], J["head"] + (0, 0.02, 0.20), "neck")
    for s, t in ((1, "R"), (-1, "L")):
        q = {k: side(v, s) for k, v in J.items() if k[0] != "_"}
        F = J["_frames"]["hand" + t]
        k = (h["H"] / 1.75) * h["limb"] ** 0.25 * (1.04 if h["sex"] == "m" else 0.93)
        knuckles = q["wrist"] + F[:, 1] * 0.084 * k
        bone("clavicle" + t, side(CLAV(h), s), q["shoulder"], "chest")
        bone("upperArm" + t, q["shoulder"], q["elbow"], "clavicle" + t)
        bone("foreArm" + t, q["elbow"], q["wrist"], "upperArm" + t)
        bone("hand" + t, q["wrist"], knuckles, "foreArm" + t)
        bone("fingers" + t, knuckles, knuckles + F[:, 1] * 0.07 * k, "hand" + t)
        bone("thigh" + t, q["hip"], q["knee"], "pelvis")
        bone("shin" + t, q["knee"], q["ankle"], "thigh" + t)
        ball = q["ball"] * (1, 1, 0) + (0, 0, 0.022)
        bone("foot" + t, q["ankle"], ball, "shin" + t)
        bone("toes" + t, ball, ball + (0, 0.06 * H / 1.75, 0), "foot" + t)
    return heads, tails, parents


def CLAV(h):                     # noqa: N802  where the right collarbone starts, by the neck
    return np.array((0.024, -0.016, 0.806 * h["H"]))


def hang_out(h, J):
    """How far out from the side the arms must hang to lie along the body, not in it: degrees, no less than 5."""
    sh, H = J["shoulder"], h["H"]
    past = lambda half, arm, z: math.degrees(math.atan2(half + arm * h["limb"] - sh[0], sh[2] - z * H))  # noqa: E731
    return max(5.0, past(h["waist"][0], 0.045, 0.618), past(h["seat"][0], 0.055, 0.528))


def weigh(h, J, name, P, names):
    """How much each bone moves each point of the head, a hand or a boot (or a hat, or the eyes): (n, bones)."""
    W = np.zeros((len(P), len(names)))
    ix = {n: i for i, n in enumerate(names)}
    t = name[-1]
    if name in ("head", "hat", "eye"):
        q = (P - J["skull"]) / J["_hs"]
        axis = np.hypot(q[:, 0], q[:, 1] + 0.014)                  # how far from the middle of the neck
        low = ramp(-0.095, -0.160, q[:, 2]) * ramp(0.085, 0.068, axis)   # the neck goes with the neck (not a ponytail)
        deep = low * ramp(-0.205, -0.245, q[:, 2])                     # and its foot, inside the collar, with the chest
        W[:, ix["head"]], W[:, ix["neck"]], W[:, ix["chest"]] = 1 - low, low - deep, deep
    elif name.startswith("hand"):
        F = J["_frames"][name]
        k = (h["H"] / 1.75) * h["limb"] ** 0.25 * (1.04 if h["sex"] == "m" else 0.93)
        a = ((P - J["wrist"] * ((1 if t == "R" else -1), 1, 1)) @ F) / k
        fore = ramp(0.004, -0.036, a[:, 1])
        fin = ramp(0.080, 0.104, a[:, 1]) * ramp(0.042, 0.032, a[:, 0])
        W[:, ix["foreArm" + t]], W[:, ix["fingers" + t]], W[:, ix["hand" + t]] = fore, fin, 1 - fore - fin
    else:
        an = J["ankle"] * ((1 if t == "R" else -1), 1, 1)
        up = ramp(an[2] + 0.02, an[2] + 0.075, P[:, 2])
        toe = ramp(J["ball"][1] - 0.012, J["ball"][1] + 0.035, P[:, 1]) * (1 - up)
        W[:, ix["shin" + t]], W[:, ix["toes" + t]], W[:, ix["foot" + t]] = up, toe, 1 - up - toe
    return W


def heat(ob, rig, names):
    """The body's weights, spread from its bones by Blender (bone heat)."""
    for b in rig.data.bones:
        b.use_deform = b.name.rstrip("LR") not in ("root", "fingers", "toes", "hand", "head")
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.parent_set(type="ARMATURE_AUTO")
    W = np.zeros((len(ob.data.vertices), len(names)))
    gn = {g.index: names.index(g.name) for g in ob.vertex_groups}
    for v in ob.data.vertices:
        for g in v.groups:
            W[v.index, gn[g.group]] = g.weight
    for b in rig.data.bones:
        b.use_deform = True
    lost = int((W.sum(1) < 0.01).sum())
    print("body points no bone reached:", lost)
    return W


def four(W):
    """Four bones a point at most, adding to one."""
    least = np.sort(W, axis=1)[:, -4][:, None]
    W = np.where(W >= np.maximum(least, 1e-4), W, 0)
    return W / np.maximum(W.sum(1, keepdims=True), 1e-9)


def skinned(name, P, F, N, Cc, T, B, W, names, rig, show=None):
    """A mesh on the skeleton, carrying what the game needs to colour it: Col (the detail), _TINTA and _TINTB
    (shares of the jacket and skin, the hair and pack colours) and _BASE (colour that isn't chosen)."""
    me = bpy.data.meshes.new(name)
    me.from_pydata(P.tolist(), [], F.tolist())
    me.materials.append(bpy.data.materials.get("hiker") or bpy.data.materials.new("hiker"))
    me.shade_smooth()
    for an, kind, val in (("_TINTA", "FLOAT2", T[:, :2]), ("_TINTB", "FLOAT2", T[:, 2:]), ("_BASE", "FLOAT_VECTOR", B)):
        a = me.attributes.new(an, kind, "POINT")
        a.data.foreach_set("vector", np.asarray(val, dtype=np.float32).ravel())
    if show is not None:                                              # (for pictures only: the colours as shown)
        sa = me.color_attributes.new("Show", "FLOAT_COLOR", "POINT")
        sa.data.foreach_set("color", np.concatenate([np.clip(show, 0, 1), np.ones((len(show), 1))], axis=1).astype(np.float32).ravel())
    ca = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
    ca.data.foreach_set("color", np.concatenate([np.clip(Cc, 0, 1), np.ones((len(Cc), 1))], axis=1).astype(np.float32).ravel())
    me.color_attributes.active_color = ca
    me.color_attributes.render_color_index = me.color_attributes.active_color_index
    me.normals_split_custom_set_from_vertices(np.asarray(N).tolist())
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    W = four(W)
    for i, n in enumerate(names):
        g = ob.vertex_groups.new(name=n)
        for wv in np.unique(np.round(W[:, i], 3)):
            if wv > 0:
                g.add(np.nonzero(np.round(W[:, i], 3) == wv)[0].tolist(), float(wv), "REPLACE")
    ob.parent = rig
    ob.modifiers.new("rig", "ARMATURE").object = rig
    return ob


def build(hid, tint=None):
    """One hiker, rigged, skinned and moving; and its hats. Returns (mesh, hats, rig, clip lengths, J)."""
    h = HIKERS[hid]
    parts, eyes, hs, J = assemble(h)
    heads, tails, parents = skeleton(h, J)
    names = list(heads)
    rig = MV.rig("hiker_" + hid, parents, heads, tails)
    Ws = []
    for name, P, F, N, Cc, T, B, L in parts:
        if name == "body":
            tmp = bpy.data.meshes.new("tmp")
            tmp.from_pydata(P.tolist(), [], F.tolist())
            tob = bpy.data.objects.new("tmp", tmp)
            bpy.context.scene.collection.objects.link(tob)
            W = heat(tob, rig, names)
            bpy.data.objects.remove(tob)
            back = np.isin(L, (PACK, ROLL_OF)) | (np.isin(L, (STRAP_OF,)) & (P[:, 1] < -h["chest"][1] * 0.8))
            W[back] = 0
            W[back, names.index("chest")], W[back, names.index("spine")] = 0.8, 0.2    # the pack rides on the back
            # below the crotch each leg moves with its own bones only, or the other leg would drag its inside along
            # (faded in from where the slot between them opens: above it, where they still meet, a hard line down the
            # middle would tear the crotch into a zigzag)
            apart = np.clip((0.440 * h["H"] - P[:, 2]) / (0.025 * h["H"]), 0, 1)
            for tag, wrong in (("L", P[:, 0] > 0), ("R", P[:, 0] < 0)):
                for bn in ("thigh", "shin", "foot", "toes"):
                    if bn + tag in names:
                        j = names.index(bn + tag)
                        W[wrong, j] *= 1 - apart[wrong]
            lost = W.sum(1) < 0.01
            W[lost, names.index("spine")] = 1
        else:
            W = weigh(h, J, name, P, names)
        Ws.append(W)
    P, F, N, Cc, T, B, L, _ = merge(parts)
    W = np.concatenate(Ws)
    at = len(P)
    eP, eF, eN, eC = (np.concatenate(a) for a in zip(*[(e[0], e[1] + i * len(eyes[0][0]), e[2], e[3]) for i, e in enumerate(eyes)]))
    P, F, N = np.concatenate([P, eP]), np.concatenate([F, eF + at]), np.concatenate([N, eN])
    Cc, T, B = np.concatenate([Cc, np.zeros_like(eC)]), np.concatenate([T, np.zeros((len(eP), 4))]), np.concatenate([B, eC])
    W = np.concatenate([W, weigh(h, J, "eye", eP, names)])
    tint = {**TRY, **(tint or {})}
    ob = skinned("hiker", P, F, N, Cc, T, B, W, names, rig, tinted(Cc, T, B, tint))
    hats_ = {}
    for style, (hP, hF, hN, hC, hT, hB, _) in hs.items():
        hats_[style] = skinned("hat_" + style, hP, hF, hN, hC, hT, hB, weigh(h, J, "hat", hP, names), names, rig, tinted(hC, hT, hB, tint))
    poser = MV.Poser({k: v for k, v in J.items() if k[0] != "_"}, CLAV(h), h["H"], hang_out(h, J))
    lengths = BM.animate(rig, poser)
    J["_k"] = poser.k
    print(f"{hid}: {len(F)} triangles, hats {', '.join(f'{k} {len(v.data.polygons)}' for k, v in hats_.items())}; {P[:, 2].max():.2f} m tall")
    return ob, hats_, rig, lengths, J


def export(hid, ob, hats_, rig, lengths, J):
    for o in [ob, *hats_.values()]:
        sa = o.data.color_attributes.get("Show")
        if sa:
            o.data.color_attributes.remove(sa)
    bpy.ops.object.select_all(action="DESELECT")
    for o in (ob, rig, *hats_.values()):
        o.select_set(True)
    bpy.context.view_layer.objects.active = rig
    path = os.path.join(C.MODEL_OUT, f"hiker_{hid}.glb")
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format="GLB", export_yup=True, export_texcoords=False,
                              export_normals=True, export_materials="EXPORT", export_vertex_color="ACTIVE", export_attributes=True,
                              export_animations=True, export_animation_mode="ACTIONS", export_force_sampling=True,
                              export_def_bones=False, export_skins=True)
    print(f"wrote hiker_{hid}.glb,", os.path.getsize(path) // 1024, "KB")
    h = HIKERS[hid]
    F = J["_frames"]["handR"]
    k = (h["H"] / 1.75) * h["limb"] ** 0.25 * (1.04 if h["sex"] == "m" else 0.93)
    game = lambda v: [round(float(v[0]), 4), round(float(v[2]), 4), round(float(-v[1]), 4)]  # noqa: E731  Blender's axes to the game's
    grip = J["wrist"] + F @ (np.array((0.004, 0.062, 0.012)) * k)       # the middle of the closed fist
    return {"label": h["label"], "sex": h["sex"], "height": round(h["H"], 3),
            "hand": {"grip": game(grip), "across": game(F[:, 0]), "along": game(F[:, 1])},
            "eye": round(float(J["skull"][2] + EYE[2] * J["_hs"]), 3),
            "clips": paces(lengths, J["_k"])}


def paces(lengths, k):
    """How long each clip is, and how fast it goes over the ground or through the water."""
    speed = lambda n, t: (MV.GAITS[n]["v"] * MV.GAITS[n]["T"] * k / t if n in MV.GAITS else MV.SWIMS[n]["v"] if n in MV.SWIMS  # noqa: E731
                          else MV.CLIMB["rise"] * k / t if n == "climb" else 0)
    return {n: {"seconds": round(t, 4), "speed": round(speed(n, t), 3)} for n, t in lengths.items()}


def moves(hid):
    """Work the clips out afresh on the bare skeleton, and put them into the finished model in place of its old ones."""
    import graft
    h = HIKERS[hid]
    J, _ = joints(h)
    J["_frames"] = {"hand" + t: hand(h, J, s)[1] for s, t in ((1, "R"), (-1, "L"))}
    rig = MV.rig("hiker_" + hid, *(skeleton(h, J)[i] for i in (2, 0, 1)))
    poser = MV.Poser({k: v for k, v in J.items() if k[0] != "_"}, CLAV(h), h["H"], hang_out(h, J))
    lengths = BM.animate(rig, poser)
    tmp = os.path.join(bpy.app.tempdir, f"moves_{hid}.glb")
    bpy.ops.export_scene.gltf(filepath=tmp, export_format="GLB", export_yup=True, export_animations=True, export_animation_mode="ACTIONS",
                              export_force_sampling=True, export_def_bones=False)
    path = os.path.join(C.MODEL_OUT, f"hiker_{hid}.glb")
    graft.animations(tmp, path)
    print(f"new moves in hiker_{hid}.glb,", os.path.getsize(path) // 1024, "KB")
    return paces(lengths, poser.k)


def poses(hid, ob, hats_, rig, lengths, J, out, hat=None):
    """Pictures of each clip at a telling moment, to judge the moves."""
    for o in hats_.values():
        o.hide_render = True
    if hat:
        hats_[hat].hide_render = False
    m = bpy.data.materials.get("hiker")
    n = C.Nodes(m)
    b = n.new("ShaderNodeBsdfPrincipled")
    a = n.new("ShaderNodeAttribute", attribute_name="Show")
    n.link(a.outputs["Color"], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = 0.8
    n.link(b.outputs[0], n.out.inputs["Surface"])
    H = HIKERS[hid]["H"]
    sc, cam = stage((420, 600), 16)
    sc.render.fps = MV.FPS
    shots = (("idle", 0.15), ("walk", 0.12), ("jog", 0.12), ("run", 0.12), ("chop", 0.30), ("chop", MV.CHOP_AT), ("sit", 0.1), ("crawl", 0.25), ("ride", 0.1),
             ("tread", 0.2), ("breast", 0.3), ("swim", 0.8), ("jump", 0.0), ("jump", 0.5), ("jump", 0.97),
             ("climb", 0.0), ("climb", 0.31), ("climb", 0.5), ("climb", 0.81), ("bench", 0.18), ("helm", 0.1), ("fish", 0.1), ("eat", 0.1), ("eat", MV.BITES[0] / MV.EAT))
    only = os.environ.get("HIKER_SHOTS")                     # e.g. climb: only that clip's pictures
    wall = None
    for clip, u in shots:
        if only and clip not in only.split(","):
            continue
        rig.animation_data.action = bpy.data.actions[clip]
        sc.frame_set(round(u * lengths[clip] * MV.FPS))
        if clip == "climb":                                   # with the rock it's on, from behind and from the side
            if wall is None:
                bpy.ops.mesh.primitive_plane_add(size=1, location=(0, MV.WALL + 0.01, H * 0.6), rotation=(math.pi / 2, 0, 0))
                wall = bpy.context.active_object
                wall.scale = (1.6, 3.0, 1)
                wm = bpy.data.materials.new("rock")
                wm.diffuse_color = (0.35, 0.33, 0.3, 1)
                wall.data.materials.append(wm)
            wall.hide_render = False
            tag = f"climb_{round(u * 100):02d}"
            shoot(sc, cam, f"{out}/{hid}_{tag}_back.png", (2.6, -3.6, H * 0.75), (0, 0.1, H * 0.55), 60)
            shoot(sc, cam, f"{out}/{hid}_{tag}_side.png", (4.4, 0.0, H * 0.6), (0, 0.15, H * 0.55), 60)
            continue
        if wall is not None:
            wall.hide_render = True
        tag = f"{clip}{'' if clip not in ('chop', 'eat') else f'_{round(u * 100):02d}' if clip == 'eat' else ('_up' if u < 0.4 else '_hit')}"
        shoot(sc, cam, f"{out}/{hid}_{tag}.png", (4.2, 3.0, H * 0.62), (0, 0.1, H * 0.42), 60)
    if only:
        return
    # the run with the legs furthest apart, side on and from the front: where trouser legs that are stuck together show
    rig.animation_data.action = bpy.data.actions["run"]
    sc.frame_set(round(0.36 * lengths["run"] * MV.FPS))
    shoot(sc, cam, f"{out}/{hid}_run_split.png", (4.6, 0.25, H * 0.50), (0, 0.05, H * 0.40), 60)
    shoot(sc, cam, f"{out}/{hid}_run_front.png", (2.4, 3.9, H * 0.40), (0, 0.05, H * 0.40), 60)


# ---------------------------------------------------------------- pictures, to judge the sculpt

def stage(res, samples=16):
    import bigfoot as BF
    return BF.stage(res, samples)


def shoot(sc, cam, path, frm, to, lens=60):
    import bigfoot as BF
    BF.shoot(sc, cam, path, frm, to, lens)


def clay(ids, out, hat=None):
    import time
    for hid in ids:
        t = time.time()
        C.reset()
        h = HIKERS[hid]
        ps, J = pieces(h)
        obs = [p.mesh() for p in ps]
        for s in (-1, 1):
            P, F, _, _ = eyeball(h, J, s)
            me = bpy.data.meshes.new("eye")
            me.from_pydata(P.tolist(), [], F.tolist())
            ob = bpy.data.objects.new("eye", me)
            bpy.context.scene.collection.objects.link(ob)
            obs.append(ob)
        if hat:
            hp = Piece("hat", hats(h, J)[hat], J["skull"], J["_hs"])
            obs.append(hp.mesh())
        m = bpy.data.materials.new("clay")
        n = C.Nodes(m)
        b = n.new("ShaderNodeBsdfPrincipled")
        b.inputs["Base Color"].default_value = (0.50, 0.40, 0.33, 1)
        b.inputs["Roughness"].default_value = 0.6
        n.link(b.outputs[0], n.out.inputs["Surface"])
        for o in obs:
            o.data.materials.clear()
            o.data.materials.append(m)
            o.data.shade_smooth()
        tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in obs)
        print(f"{hid}: sculpted in {time.time() - t:.1f} s, {tris} triangles")
        H = h["H"]
        sc, cam = stage((520, 760), 16)
        shoot(sc, cam, f"{out}/{hid}_front.png", (0.0, 7.0, H * 0.55), (0, 0, H * 0.52), 85)
        shoot(sc, cam, f"{out}/{hid}_side.png", (6.2, 2.6, H * 0.55), (0, 0, H * 0.52), 85)
        shoot(sc, cam, f"{out}/{hid}_back.png", (-3.6, -6.0, H * 0.62), (0, 0, H * 0.52), 85)
        sk = J["skull"]
        sc.render.resolution_x, sc.render.resolution_y = 520, 600
        shoot(sc, cam, f"{out}/{hid}_face.png", tuple(sk + (0.0, 1.25, -0.02)), tuple(sk + (0, 0, -0.03)), 85)
        shoot(sc, cam, f"{out}/{hid}_face34.png", tuple(sk + (0.80, 0.98, 0.02)), tuple(sk + (0, 0, -0.03)), 85)
        shoot(sc, cam, f"{out}/{hid}_faceside.png", tuple(sk + (1.25, 0.05, 0.0)), tuple(sk + (0, -0.01, -0.03)), 85)


SKINS = ["#f3d5c0", "#e8bd9c", "#d8a27c", "#c48862", "#a86f4a", "#8b5637", "#6c4029", "#4b2b1c"]     # skin tones, light to deep
HAIRS = ["#1c1714", "#3b2719", "#5e3b22", "#7c3d1f", "#9c7446", "#cba66d", "#8f8a85"]                # black, browns, auburn, blond, grey
TRY = {"jacket": (0.42, 0.10, 0.045), "skin": (0.50, 0.32, 0.24), "hair": (0.060, 0.035, 0.020), "pack": (0.10, 0.17, 0.26)}


def look(ids, out, hat=None, tint=None):
    """Dressed and coloured, with a sample of the colours a player might choose."""
    tint = {**TRY, **(tint or {})}
    for hid in ids:
        C.reset()
        h = HIKERS[hid]
        parts, eyes, hs, J = assemble(h, with_hats=bool(hat))
        P, F, N, Cc, T, B, _, _ = merge(parts)
        for name, rough in (("hiker", 0.8), ("eyes", 0.2)):
            m = bpy.data.materials.new(name)
            n = C.Nodes(m)
            b = n.new("ShaderNodeBsdfPrincipled")
            a = n.new("ShaderNodeAttribute", attribute_name="Col")
            n.link(a.outputs["Color"], b.inputs["Base Color"])
            b.inputs["Roughness"].default_value = rough
            n.link(b.outputs[0], n.out.inputs["Surface"])
        to_mesh(hid, P, F, N, tinted(Cc, T, B, tint))
        tris = len(F)
        for k, (eP, eF, eN, eC) in enumerate(eyes):
            to_mesh(f"eye{k}", eP, eF, eN, eC, "eyes")
            tris += len(eF)
        if hat:
            hP, hF, hN, hC, hT, hB, _ = hs[hat]
            to_mesh("hat", hP, hF, hN, tinted(hC, hT, hB, tint))
            tris += len(hF)
        print(f"{hid}: {tris} triangles")
        Hh = h["H"]
        sc, cam = stage((520, 760), 24)
        shoot(sc, cam, f"{out}/{hid}_front.png", (0.0, 7.0, Hh * 0.55), (0, 0, Hh * 0.52), 85)
        shoot(sc, cam, f"{out}/{hid}_side.png", (6.2, 2.6, Hh * 0.55), (0, 0, Hh * 0.52), 85)
        shoot(sc, cam, f"{out}/{hid}_back.png", (-3.6, -6.0, Hh * 0.62), (0, 0, Hh * 0.52), 85)
        sk = J["skull"]
        sc.render.resolution_x, sc.render.resolution_y = 520, 600
        shoot(sc, cam, f"{out}/{hid}_face.png", tuple(sk + (0.0, 1.25, -0.02)), tuple(sk + (0, 0, -0.03)), 85)
        shoot(sc, cam, f"{out}/{hid}_face34.png", tuple(sk + (0.80, 0.98, 0.02)), tuple(sk + (0, 0, -0.03)), 85)
        shoot(sc, cam, f"{out}/{hid}_faceside.png", tuple(sk + (1.25, 0.05, 0.0)), tuple(sk + (0, -0.01, -0.03)), 85)


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if args and args[0] in ("build", "poses"):
        ids = [a for a in args[1:] if a in HIKERS] or list(HIKERS)
        info = {}
        out = os.environ.get("HIKER_PREVIEW", os.path.join(C.ROOT, "..", "hiker-preview"))
        for hid in ids:
            C.reset()
            made = build(hid)
            if args[0] == "poses":
                poses(hid, *made, out, next((a for a in args if a in ("bush", "beanie", "cap")), None))
            else:
                info[hid] = export(hid, *made)
        if args[0] == "build":
            path = os.path.join(C.MODEL_OUT, "hikers.json")
            old = json.load(open(path)) if os.path.exists(path) else {}
            old.setdefault("hikers", {}).update(info)
            old.update(chopAt=round(MV.CHOP * MV.CHOP_AT, 3), skins=SKINS, hairs=HAIRS)
            with open(path, "w") as f:
                json.dump(old, f, indent=1)
        sys.exit()
    if args and args[0] == "moves":
        path = os.path.join(C.MODEL_OUT, "hikers.json")
        info = json.load(open(path))
        for hid in [a for a in args[1:] if a in HIKERS] or list(HIKERS):
            C.reset()
            info["hikers"][hid]["clips"] = moves(hid)
        with open(path, "w") as f:
            json.dump(info, f, indent=1)
        sys.exit()
    if args and args[0] == "look":
        ids = [a for a in args[1:] if a in HIKERS] or list(HIKERS)
        hat = next((a for a in args if a in ("bush", "beanie", "cap")), None)
        look(ids, os.environ.get("HIKER_PREVIEW", os.path.join(C.ROOT, "..", "hiker-preview")), hat)
        sys.exit()
    if args and args[0] == "clay":
        ids = [a for a in args[1:] if a in HIKERS] or list(HIKERS)
        hat = next((a for a in args if a in ("bush", "beanie", "cap")), None)
        clay(ids, os.environ.get("HIKER_PREVIEW", os.path.join(C.ROOT, "..", "hiker-preview")), hat)
        sys.exit()
