"""What the hikers are made with (hikers.py): the shapes and the clay they're sculpted in, the joints and bones, how the
skin follows the bones, and the way out to the game.

Colors: a model has no textures. Each point carries its own detail (Col), how much of each of the four colors a player
chooses goes on it (_TINTA: jacket, skin; _TINTB: hair, pack), and a base for what isn't chosen (_BASE). The game works
out the rest (src/render/hikers.js).
"""
import math
import os
import sys

import bmesh
import bpy
import numpy as np
import openvdb
from mathutils import Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402
import hiker_moves as MV  # noqa: E402
import sculpt as S  # noqa: E402

# ---------------------------------------------------------------- numbers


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


# ---------------------------------------------------------------- shapes (each a distance function, and the box it's in)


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


def plane(p0, n):
    """Negative on the side n points away from: keeps what's behind the plane through p0."""
    n = unit(n)
    return lambda x, y, z: (x - p0[0]) * n[0] + (y - p0[1]) * n[1] + (z - p0[2]) * n[2]


GAP = 0.014           # m between the trouser legs, below the crotch: enough for the mesher (vox ≈ 6 mm) to keep them apart


KEEP = 6e-4           # how strongly the thinning spares the points marked to keep (Blender adds edge length × this to a squared distance)


# ---------------------------------------------------------------- the clay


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


# ---------------------------------------------------------------- the body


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




def hand(h, J, s):
    """Relaxed, fingers a little curled, palm in, thumb forward. Sized to the hiker."""
    w, e = J["wrist"] * (s, 1, 1), J["elbow"] * (s, 1, 1)
    k = (h["H"] / 1.75) * h["limb"] ** 0.25 * (1.04 if h["sex"] == "m" else 0.93)
    F = S.frame(w - e, (-s, 0.0, -0.4))          # across (toward the thumb), along, palm side
    if F[1, 0] < 0:
        F[:, 0] *= -1
    A = lambda a, b, cc: w + F @ (np.array((a, b, cc)) * k)  # noqa: E731
    c = Clay(w - 0.16, w + 0.16, 0.0021)
    c.of = 0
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


# ---------------------------------------------------------------- color, and meshes that carry it


def wobble(P, scale, oct=3):
    return np.array([noise.fractal(Vector(v) * scale, 1.0, 2.0, oct) for v in P])


def tinted(Cc, T, B, tint):
    """The colors as the game shows them."""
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
    """A mesh on the skeleton, carrying what the game needs to color it: Col (the detail), _TINTA and _TINTB
    (shares of the jacket and skin, the hair and pack colors) and _BASE (color that isn't chosen)."""
    me = bpy.data.meshes.new(name)
    me.from_pydata(P.tolist(), [], F.tolist())
    me.materials.append(bpy.data.materials.get("hiker") or bpy.data.materials.new("hiker"))
    me.shade_smooth()
    for an, kind, val in (("_TINTA", "FLOAT2", T[:, :2]), ("_TINTB", "FLOAT2", T[:, 2:]), ("_BASE", "FLOAT_VECTOR", B)):
        a = me.attributes.new(an, kind, "POINT")
        a.data.foreach_set("vector", np.asarray(val, dtype=np.float32).ravel())
    if show is not None:                                              # (for pictures only: the colors as shown)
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


# ---------------------------------------------------------------- out to the game


def export(hid, h, ob, hats_, rig, lengths, J, eye):
    """Write the model; returns what the game must know of it (eye: how high their eyes are, m)."""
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
    F = J["_frames"]["handR"]
    k = (h["H"] / 1.75) * h["limb"] ** 0.25 * (1.04 if h["sex"] == "m" else 0.93)
    game = lambda v: [round(float(v[0]), 4), round(float(v[2]), 4), round(float(-v[1]), 4)]  # noqa: E731  Blender's axes to the game's
    grip = J["wrist"] + F @ (np.array((0.004, 0.062, 0.012)) * k)       # the middle of the closed fist
    return {"label": h["label"], "sex": h["sex"], "height": round(h["H"], 3),
            "hand": {"grip": game(grip), "across": game(F[:, 0]), "along": game(F[:, 1])},
            "eye": round(float(eye), 3),
            "clips": paces(lengths, J["_k"])}


def paces(lengths, k):
    """How long each clip is, and how fast it goes over the ground or through the water."""
    speed = lambda n, t: (MV.GAITS[n]["v"] * MV.GAITS[n]["T"] * k / t if n in MV.GAITS else MV.SWIMS[n]["v"] if n in MV.SWIMS  # noqa: E731
                          else MV.CLIMB["rise"] * k / t if n == "climb" else 0)
    return {n: {"seconds": round(t, 4), "speed": round(speed(n, t), 3)} for n, t in lengths.items()}


SKINS = ["#f3d5c0", "#e8bd9c", "#d8a27c", "#c48862", "#a86f4a", "#8b5637", "#6c4029", "#4b2b1c"]     # skin tones, light to deep


HAIRS = ["#1c1714", "#3b2719", "#5e3b22", "#7c3d1f", "#9c7446", "#cba66d", "#8f8a85"]                # black, browns, auburn, blond, gray


# ---------------------------------------------------------------- pictures

def shoot(sc, cam, path, frm, to, lens=60):
    import bigfoot as BF
    BF.shoot(sc, cam, path, frm, to, lens)
