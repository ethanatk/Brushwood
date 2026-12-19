"""The campfire: a ring of stones, a bed of ash and coals, and firewood stacked to burn.

    blender -b --factory-startup -P blender/campfire.py [-- preview]      (preview: only a picture, no files)

Writes
  assets/models/campfire.glb             one mesh, its middle at the origin, the ground at z = 0
                                         COLOR_0: R how readily this spot chars (or takes soot),
                                         G which piece it belongs to, / 16: 0 the stones and the bed,
                                         1.. the wood, in the order it is laid on (the game shows as many
                                         as there is fuel for), B how far up the piece, for falling in
  assets/textures/campfire_albedo.jpg    colour, with the soft shade where things meet
  assets/textures/campfire_data.png      RG tangent-space normal, B where embers show (cracks, gaps)
  assets/models/campfire.json            the pieces: where each lies, for sparks and steam
The surfaces are built from noise in 3D (stone, bark, split wood, end grain, ash) and baked down.
"""
import json
import math
import os
import random
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402

TAU = math.tau
RING = 0.66                 # m: the middle of the stones
BED = 0.56                  # m: the ash, to here
TEX = 2048
MATS = ["stone", "bark", "split", "end", "bed"]
STONE, BARK, SPLIT, END, ASH = range(5)

clamp = lambda x, a=0.0, b=1.0: max(a, min(b, x))  # noqa: E731


def smooth(a, b, x):
    t = clamp((x - a) / (b - a))
    return t * t * (3 - 2 * t)


def fbm(p, octaves=4):
    return noise.fractal(p, 0.9, 2.0, octaves, noise_basis="PERLIN_ORIGINAL")


class Build:
    """One mesh in the making. Every vertex carries loc, the place in its own stone or log that the
    surface patterns are drawn from, so they turn with the piece."""

    def __init__(self):
        self.v, self.loc, self.char, self.up, self.f, self.mat, self.piece, self.tint = [], [], [], [], [], [], [], []
        self.lumps = []

    def add(self, verts, locs, faces, mats, piece, tint, char, up=None):
        o = len(self.v)
        self.v += [tuple(p) for p in verts]
        self.loc += [tuple(p) for p in locs]
        self.char += char
        self.up += up or [0.0] * len(verts)
        self.f += [tuple(i + o for i in f) for f in faces]
        self.mat += mats
        self.piece += [piece] * len(faces)
        self.tint += [tint] * len(faces)

    def mesh(self):
        me = bpy.data.meshes.new("campfire")
        me.from_pydata(self.v, [], self.f)
        for m in MATS:
            me.materials.append(bpy.data.materials.new(m))
        me.polygons.foreach_set("material_index", self.mat)
        a = me.attributes.new("loc", "FLOAT_VECTOR", "POINT")
        a.data.foreach_set("vector", np.array(self.loc, np.float32).ravel())
        a = me.attributes.new("char", "FLOAT", "POINT")
        a.data.foreach_set("value", np.array(self.char, np.float32))
        a = me.attributes.new("tint", "FLOAT_VECTOR", "FACE")
        a.data.foreach_set("vector", np.array(self.tint, np.float32).ravel())
        me.update()
        me.validate()
        for p in me.polygons:
            p.use_smooth = True
        me.set_sharp_from_angle(angle=math.radians(42))
        ca = me.color_attributes.new("Col", "FLOAT_COLOR", "CORNER")
        for p in me.polygons:
            for li in p.loop_indices:
                vi = me.loops[li].vertex_index
                ca.data[li].color = (self.char[vi], self.piece[p.index] / 16, self.up[vi], 1.0)
        me.color_attributes.active_color = ca
        ob = bpy.data.objects.new("campfire", me)
        bpy.context.scene.collection.objects.link(ob)
        return ob


# ---------------------------------------------------------------- the stones

def stone(B, at, size, turn, seed, tint):
    """A river cobble, knocked flat in places, bedded in the ground. size: along, across, up (m, half)."""
    rnd = random.Random(seed)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=4, radius=1.0)
    off = Vector((seed * 3.1, seed * 1.7, seed * 2.3))
    cuts = []
    for _ in range(10):
        n = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-0.35, 1))).normalized()
        cuts.append((n, rnd.uniform(0.66, 0.9)))
    for v in bm.verts:
        p = v.co.copy()
        q = p * (1 + 0.24 * fbm(p * 1.1 + off) + 0.06 * fbm(p * 3.4 + off))
        for n, d in cuts:
            k = q.dot(n) - d
            if k > 0:
                q -= n * k * 0.93
        v.co = Vector((q.x * size[0], q.y * size[1], q.z * size[2]))
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -size[2] * 0.62], context="VERTS")   # underground
    tri = bmesh.ops.triangulate(bm, faces=bm.faces)  # noqa: F841
    me = bpy.data.meshes.new("s")
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new("s", me)
    bpy.context.scene.collection.objects.link(ob)
    ob.modifiers.new("d", "DECIMATE").ratio = 0.26
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    M = Matrix.Translation(at) @ Matrix.Rotation(turn, 4, "Z") @ Matrix.Rotation(rnd.uniform(-0.16, 0.16), 4, "X") @ Matrix.Rotation(rnd.uniform(-0.12, 0.12), 4, "Y")
    R = M.to_3x3()
    verts = [M @ v.co for v in ev.vertices]
    char = []
    for v, w in zip(ev.vertices, verts):
        inward = -(R @ v.normal).dot(Vector((w.x, w.y, 0)).normalized())
        soot = smooth(-0.35, 0.5, inward + 0.35 * fbm(w * 9 + off)) * (0.55 + 0.45 * smooth(0.0, 0.12, w.z))
        char.append(clamp(soot))
    B.add(verts, [v.co + off for v in ev.vertices], [tuple(p.vertices) for p in ev.polygons], [STONE] * len(ev.polygons), 0, tint, char)
    ob.to_mesh_clear()
    bpy.data.objects.remove(ob)


def ring(B, seed=11):
    rnd = random.Random(seed)
    tints = [(0.15, 0.15, 0.155), (0.23, 0.185, 0.14), (0.10, 0.11, 0.13), (0.28, 0.25, 0.20), (0.19, 0.13, 0.10), (0.14, 0.15, 0.135)]
    sizes = [(0.2, 0.115, 0.15, 0.095, 0.18, 0.125, 0.105, 0.19, 0.14, 0.09, 0.165, 0.12, 0.155, 0.1)[i] for i in range(14)]
    k = TAU / sum(2 * s for s in sizes)
    a = 0.3
    for i, s in enumerate(sizes):
        a += s * k
        r = RING + rnd.uniform(-0.03, 0.04)
        h = 0.045 + s * rnd.uniform(0.5, 0.8)
        stone(B, Vector((math.cos(a) * r, math.sin(a) * r, h * rnd.uniform(0.3, 0.42))), (s * 1.06, s * rnd.uniform(0.74, 0.92), h), a + math.pi / 2 + rnd.uniform(-0.2, 0.2), seed * 10 + i, tints[rnd.randrange(6)])
        a += s * k
    for i in range(7):                                   # small ones, wedged in behind
        a = rnd.random() * TAU
        s = rnd.uniform(0.045, 0.075)
        r = RING + rnd.uniform(0.17, 0.27)
        stone(B, Vector((math.cos(a) * r, math.sin(a) * r, s * 0.3)), (s * 1.2, s, s * 0.8), rnd.random() * 6, 500 + i, tints[rnd.randrange(6)])


# ---------------------------------------------------------------- the bed of ash and coals

def bed_height(x, y):
    r = math.hypot(x, y)
    h = 0.075 * (1 - smooth(0.05, BED, r)) + 0.012 * fbm(Vector((x * 9, y * 9, 1.0)))
    return h * (1 - smooth(BED * 0.9, BED, r)) - 0.02 * smooth(BED * 0.86, BED, r)


def bed(B, seed=5):
    rnd = random.Random(seed)
    nr, na = 18, 44
    verts, faces = [Vector((0, 0, bed_height(0, 0)))], []
    for i in range(1, nr + 1):
        for j in range(na):
            a, r = TAU * (j + 0.5 * (i % 2)) / na, BED * (i / nr) ** 0.85
            x, y = math.cos(a) * r, math.sin(a) * r
            verts.append(Vector((x, y, bed_height(x, y))))
    at = lambda i, j: 0 if i == 0 else 1 + (i - 1) * na + j % na  # noqa: E731
    for j in range(na):
        faces.append((0, at(1, j), at(1, j + 1)))
        for i in range(1, nr):
            if i % 2:
                faces += [(at(i, j), at(i + 1, j), at(i, j + 1)), (at(i + 1, j), at(i + 1, j + 1), at(i, j + 1))]
            else:
                faces += [(at(i, j), at(i + 1, j), at(i + 1, j + 1)), (at(i, j), at(i + 1, j + 1), at(i, j + 1))]
    char = [1 - smooth(0.14, 0.5, math.hypot(v.x, v.y) + 0.07 * fbm(v * 11)) for v in verts]
    B.add(verts, verts, faces, [ASH] * len(faces), 0, (0, 0, 0), char)
    for i in range(LUMPS):                               # lumps of charcoal: these are baked, the rest are copies
        c = bmesh.new()
        bmesh.ops.create_cube(c, size=2.0)
        bmesh.ops.bevel(c, geom=c.edges[:], offset=0.35, segments=1, affect="EDGES")
        bmesh.ops.triangulate(c, faces=c.faces)
        shape = [v.co * (1 + 0.24 * noise.noise(v.co * 1.3 + Vector((i * 7, 0, 0)))) for v in c.verts]
        faces = [tuple(v.index for v in f.verts) for f in c.faces]
        c.free()
        M, hot = lump_place(rnd, 0.1 + 0.3 * i / LUMPS)
        vs = [M @ p for p in shape]
        B.lumps.append((shape, len(B.f), faces))
        B.add(vs, vs, faces, [ASH] * len(faces), 0, (1, 0, 0), [hot] * len(vs))


LUMPS = 12


def lump_place(rnd, r):
    """Where a lump lies, r m from the middle, and how hot it is there."""
    a, s = rnd.random() * TAU, rnd.uniform(0.013, 0.04) * (1.25 - 1.3 * r)
    x, y = math.cos(a) * r, math.sin(a) * r
    M = Matrix.Translation((x, y, bed_height(x, y) + s * 0.35)) @ Matrix.Rotation(rnd.random() * 6, 4, Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1))).normalized()) @ Matrix.Diagonal((s * rnd.uniform(1, 1.9), s, s * rnd.uniform(0.6, 1), 1))
    return M, clamp(1.2 - r * 2.0 + rnd.uniform(-0.25, 0.15))


def more_lumps(ob, count, seed=8):
    """Copies of the baked lumps, sharing their piece of the texture, strewn over the bed."""
    rnd = random.Random(seed)
    src = ob.data.uv_layers.active.data
    verts, faces, uvs, cols = [], [], [], []
    for i in range(count):
        shape, f0, fs = B.lumps[rnd.randrange(LUMPS)]
        M, hot = lump_place(rnd, 0.47 * rnd.random() ** 0.62)
        o = len(verts)
        verts += [M @ p for p in shape]
        for k, f in enumerate(fs):
            faces.append(tuple(j + o for j in f))
            uvs += [tuple(src[li].uv) for li in ob.data.polygons[f0 + k].loop_indices]
            cols += [(hot, 0.0, 0.0, 1.0)] * len(f)
    me = bpy.data.meshes.new("lumps")
    me.from_pydata(verts, [], faces)
    uv = me.uv_layers.new(name=ob.data.uv_layers.active.name)
    uv.data.foreach_set("uv", np.array(uvs, np.float32).ravel())
    ca = me.color_attributes.new("Col", "FLOAT_COLOR", "CORNER")
    ca.data.foreach_set("color", np.array(cols, np.float32).ravel())
    for p in me.polygons:
        p.use_smooth = True
    me.set_sharp_from_angle(angle=math.radians(42))
    me.materials.append(ob.data.materials[0])            # the same one, or the join makes a second mesh
    o2 = bpy.data.objects.new("lumps", me)
    bpy.context.scene.collection.objects.link(o2)
    bpy.ops.object.select_all(action="DESELECT")
    o2.select_set(True)
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.join()


# ---------------------------------------------------------------- the firewood

def firewood(B, piece, a, b, radius, split, roll, seed):
    """A piece from a (its foot) to b. split: 0 a round branch, else the part of the round it was split
    to (0.5 half, 0.25 quarter)."""
    rnd = random.Random(seed)
    a, b = Vector(a), Vector(b)
    L = (b - a).length
    x = (b - a) / L
    y = Vector((0, 0, 1)).cross(x).normalized() if abs(x.z) < 0.95 else Vector((1, 0, 0))
    z = x.cross(y)
    c, s = math.cos(roll), math.sin(roll)
    y, z = y * c + z * s, z * c - y * s
    # the cut across: the bark's arc, then the split faces back to the heart
    sect, kinds = [], []
    if split:
        arc = TAU * split
        n = max(5, round(18 * split))
        for i in range(n + 1):
            t = -arc / 2 + arc * i / n
            sect.append((math.cos(t), math.sin(t)))
            kinds.append(BARK)
        kinds[-1] = SPLIT
        for p, q, m in ((sect[n], (0.0, 0.0), 3), ((0.0, 0.0), sect[0], 3)):
            if split >= 0.5 and q == (0.0, 0.0):
                m = 3
            for i in range(1, m + 1):
                if p == (0.0, 0.0) and i == m:
                    break
                t = i / m
                sect.append((p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t))
                kinds.append(SPLIT)
        mid = sum(p[0] for p in sect) / len(sect)
        sect = [(p[0] - mid, p[1]) for p in sect]
    else:
        mid, n = 0.0, 11
        sect = [(math.cos(TAU * i / n), math.sin(TAU * i / n)) for i in range(n)]
        kinds = [BARK] * n
    ns, seg = len(sect), 16
    verts, locs, char, up = [], [], [], []
    off = Vector((seed * 1.3, seed * 2.9, seed * 0.7))
    bend = Vector((0, rnd.uniform(-1, 1), rnd.uniform(-1, 1))) * 0.045 * L

    def put(t, u, w, jut=0.0):
        taper = 1 - 0.16 * t
        bump = 1 + 0.1 * noise.noise(Vector((t * 3.1, u * 1.4, w * 1.4)) + off) + 0.05 * noise.noise(Vector((t * 11, u * 3, w * 3)) + off)
        k = bend * math.sin(math.pi * t)
        p = a + x * (t * L + jut) + y * (u * radius * taper * bump + k.y) + z * (w * radius * taper * bump + k.z)
        verts.append(p)
        locs.append(Vector((t * L, (u + mid) * radius, w * radius)) + off)
        d = math.hypot(p.x, p.y)
        heat = (1.12 - d / 0.36) * smooth(-0.02, 0.08, p.z) + 0.28 * fbm(p * 8 + off, 3)
        char.append(clamp(heat))
        up.append(t)

    ring_ = lambda i, j: i * ns + j % ns  # noqa: E731
    for i in range(seg + 1):
        for j, (u, w) in enumerate(sect):
            jut = 0.0
            if i in (0, seg):                            # ends not sawn quite true, and splintered a little
                jut = (1 if i else -1) * (0.012 * noise.noise(Vector((u * 2.2, w * 2.2, seed + i))) + 0.008 * u)
            put(i / seg, u, w, jut)
    faces, mats = [], []
    for i in range(seg):
        for j in range(ns):
            faces.append((ring_(i, j), ring_(i, j + 1), ring_(i + 1, j + 1), ring_(i + 1, j)))
            mats.append(kinds[j])
    for i in (0, seg):                                   # end grain: rings of points in to the heart
        base = len(verts)
        for f in (0.55,):
            for u, w in sect:
                put(i / seg, u * f, w * f, (1 if i else -1) * 0.004)
        put(i / seg, 0, 0, (1 if i else -1) * 0.006)
        heart = len(verts) - 1
        for j in range(ns):
            q = [ring_(i, j), ring_(i, j + 1), base + (j + 1) % ns, base + j]
            t = [base + j, base + (j + 1) % ns, heart]
            faces += [tuple(q if i == 0 else q[::-1])[::-1], tuple(t if i == 0 else t[::-1])[::-1]]
            mats += [END, END]
    B.add(verts, locs, faces, mats, piece, (rnd.random(), rnd.random(), 0), char, up)
    return {"foot": [round(v, 3) for v in (a.x, a.z, -a.y)], "tip": [round(v, 3) for v in (b.x, b.z, -b.y)], "radius": radius}


def lean(turn, foot, height, over, side, dip=0.035):
    """Foot on the ground at this bearing, leaning in over the middle and past it a little, a hand's
    breadth to one side so the tips pass each other."""
    c, s = math.cos(turn), math.sin(turn)
    tip = (-c * over - s * side, -s * over + c * side, height)
    return (c * foot, s * foot, dip), tip


def wood(B):
    P = []
    # what is always there, charred through: two old logs across the coals
    P.append(firewood(B, 1, (-0.36, -0.13, 0.085), (0.33, 0.02, 0.1), 0.062, 0.0, 0.3, 21))
    P.append(firewood(B, 2, (-0.1, 0.33, 0.1), (0.1, -0.31, 0.15), 0.055, 0.5, 2.0, 22))
    # kindling
    P.append(firewood(B, 3, *lean(0.5, 0.36, 0.47, 0.08, 0.05), 0.02, 0.0, 0.0, 23))
    P.append(firewood(B, 4, *lean(2.7, 0.35, 0.5, 0.07, 0.06), 0.023, 0.0, 1.0, 24))
    P.append(firewood(B, 5, *lean(4.6, 0.37, 0.46, 0.09, 0.05), 0.019, 0.0, 2.0, 25))
    P.append(firewood(B, 6, *lean(1.55, 0.34, 0.44, 0.1, -0.05), 0.022, 0.0, 2.0, 26))
    # logs, split and round, leaned up round it
    P.append(firewood(B, 7, *lean(3.65, 0.42, 0.58, 0.07, 0.10), 0.075, 0.25, 0.4, 27))
    P.append(firewood(B, 8, *lean(5.5, 0.43, 0.6, 0.06, 0.10), 0.052, 0.0, 1.3, 28))
    P.append(firewood(B, 9, *lean(1.05, 0.42, 0.62, 0.07, 0.11), 0.072, 0.5, 2.6, 29))
    P.append(firewood(B, 10, *lean(2.15, 0.43, 0.57, 0.08, 0.10), 0.078, 0.25, 5.0, 30))
    return P


# ---------------------------------------------------------------- the surfaces, in nodes

class S(C.Nodes):
    """Adds plain 3D noise, drawn from the piece's own loc."""

    def attr(self, name, out="Vector"):
        n = self.new("ShaderNodeAttribute", attribute_name=name)
        return n.outputs[out]

    def scaled(self, v, s):
        n = self.new("ShaderNodeVectorMath", operation="MULTIPLY")
        self.link(v, n.inputs[0])
        n.inputs[1].default_value = s
        return n.outputs[0]

    def n3(self, v, scale, detail=5.0, rough=0.55, distort=0.0):
        n = self.new("ShaderNodeTexNoise", noise_dimensions="3D")
        self.link(v, n.inputs["Vector"])
        n.inputs["Scale"].default_value = scale
        n.inputs["Detail"].default_value = detail
        n.inputs["Roughness"].default_value = rough
        n.inputs["Distortion"].default_value = distort
        return n.outputs["Fac"]

    def v3(self, v, scale, feature="DISTANCE_TO_EDGE", out="Distance"):
        n = self.new("ShaderNodeTexVoronoi", voronoi_dimensions="3D", feature=feature)
        self.link(v, n.inputs["Vector"])
        n.inputs["Scale"].default_value = scale
        return n.outputs[out]

    def warp(self, v, scale, amount):
        n = self.new("ShaderNodeTexNoise", noise_dimensions="3D")
        self.link(v, n.inputs["Vector"])
        n.inputs["Scale"].default_value = scale
        a = self.new("ShaderNodeVectorMath", operation="SUBTRACT")
        self.link(n.outputs["Color"], a.inputs[0])
        a.inputs[1].default_value = (0.5, 0.5, 0.5)
        m = self.new("ShaderNodeVectorMath", operation="SCALE")
        self.link(a.outputs[0], m.inputs[0])
        m.inputs["Scale"].default_value = amount
        p = self.new("ShaderNodeVectorMath", operation="ADD")
        self.link(v, p.inputs[0])
        self.link(m.outputs[0], p.inputs[1])
        return p.outputs[0]


def rgb(*c): return (*c, 1.0)


def surface(n, kind):
    """(colour, height in m, embers 0..1) of one surface. Charring is the game's to add; what is here
    is the fresh surface, with the cracks that char will open cut into its relief."""
    P, char = n.attr("loc"), n.attr("char", "Fac")
    if kind == STONE:
        tint = n.attr("tint", "Color")
        broad, mid, fine = n.n3(P, 5, 4), n.n3(P, 22, 6, 0.65), n.n3(P, 120, 3, 0.7)
        shade = n.add(0.15, n.add(n.mul(broad, 0.9), n.mul(mid, 0.8)))
        col = n.new("ShaderNodeVectorMath", operation="SCALE")
        n.link(tint, col.inputs[0])
        n.link(shade, col.inputs["Scale"])
        col = col.outputs[0]
        col = n.mix_color(n.mul(n.smooth(0.6, 0.74, fine), 0.35), col, rgb(0.42, 0.4, 0.37))      # crystals
        col = n.mix_color(n.mul(n.smooth(0.42, 0.3, fine), 0.65), col, rgb(0.07, 0.07, 0.075))
        vein = n.smooth(0.03, 0.0, n.math("ABSOLUTE", n.sub(n.n3(n.warp(P, 6, 0.1), 4, 2), 0.52)))
        col = n.mix_color(n.mul(vein, 0.3), col, rgb(0.4, 0.37, 0.32))
        geo = n.new("ShaderNodeNewGeometry")
        sep = n.new("ShaderNodeSeparateXYZ")
        n.link(geo.outputs["Normal"], sep.inputs[0])
        lichen = n.mul(n.mul(n.smooth(0.57, 0.66, n.n3(P, 13, 5, 0.7)), n.smooth(0.0, 0.6, sep.outputs["Z"])), n.smooth(0.35, 0.05, char))
        col = n.mix_color(n.mul(lichen, 0.75), col, rgb(0.27, 0.29, 0.13))
        soot = n.mul(char, n.smooth(0.2, 0.62, n.add(n.mul(mid, 0.6), n.mul(char, 0.5))))
        col = n.mix_color(n.mul(soot, 0.93), col, rgb(0.016, 0.014, 0.013))
        pits = n.smooth(0.02, 0.12, n.v3(P, 30, "F1"))
        h = n.add(n.mul(mid, 0.022), n.add(n.mul(fine, 0.0016), n.mul(pits, 0.002)))
        return col, h, 0.0
    along = n.scaled(P, (0.22, 1.0, 1.0))
    plates = n.v3(n.warp(n.scaled(P, (0.75, 1.0, 1.0)), 14, 0.035), 62)      # char splits into little blocks
    small = n.v3(n.warp(P, 30, 0.02), 130)
    patch = n.smooth(0.4, 0.66, n.n3(P, 13, 4, 0.6))                         # some places open wide, some hardly
    wide = n.smooth(0.13, 0.0, plates)
    crack = n.add(n.mul(wide, n.add(0.08, n.mul(patch, 0.92))), n.mul(n.mul(n.smooth(0.1, 0.0, small), patch), 0.35))
    if kind == BARK:
        ridge = n.v3(n.warp(along, 12, 0.02), 44)
        fur, fine = n.smooth(0.0, 0.16, ridge), n.n3(n.scaled(P, (0.4, 1, 1)), 90, 5, 0.65)
        tone = n.n3(P, 9, 4)
        col = n.ramp(n.add(n.mul(tone, 0.55), n.mul(fine, 0.45)), [(0.3, (0.075, 0.05, 0.036)), (0.5, (0.17, 0.115, 0.078)), (0.72, (0.30, 0.22, 0.155))])
        col = n.mix_color(n.mul(n.sub(1.0, fur), 0.7), col, rgb(0.025, 0.017, 0.012))
        moss = n.mul(n.smooth(0.55, 0.68, n.n3(P, 7, 5, 0.65)), n.smooth(0.3, 0.0, char))
        col = n.mix_color(n.mul(moss, 0.6), col, rgb(0.12, 0.145, 0.045))
        h = n.add(n.mul(fur, 0.0052), n.mul(fine, 0.0024))
    elif kind == SPLIT:
        grain = n.n3(n.warp(n.scaled(P, (0.035, 1.0, 1.0)), 5, 0.008), 170, 4, 0.6)
        wide = n.n3(n.scaled(P, (0.12, 1.0, 1.0)), 22, 3)
        col = n.ramp(n.add(n.mul(grain, 0.6), n.mul(wide, 0.4)), [(0.28, (0.28, 0.135, 0.055)), (0.48, (0.56, 0.33, 0.155)), (0.7, (0.78, 0.55, 0.31))])
        splint = n.n3(n.scaled(P, (0.05, 1.0, 1.0)), 60, 2)
        h = n.add(n.mul(grain, 0.0028), n.mul(splint, 0.006))
    elif kind == END:
        rings = n.new("ShaderNodeTexWave", wave_type="RINGS", rings_direction="X", wave_profile="SAW")
        n.link(n.warp(n.attr("heart"), 14, 0.005), rings.inputs["Vector"])
        rings.inputs["Scale"].default_value = 34
        r = rings.outputs["Fac"]
        fine = n.n3(P, 160, 3, 0.7)
        col = n.ramp(n.add(n.mul(r, 0.6), n.mul(fine, 0.4)), [(0.2, (0.80, 0.58, 0.33)), (0.5, (0.62, 0.39, 0.19)), (0.72, (0.30, 0.15, 0.065))])
        check = n.mul(n.smooth(0.02, 0.0, n.v3(n.warp(P, 20, 0.02), 15)), n.smooth(0.45, 0.6, n.n3(P, 18, 2)))          # cracks from drying
        col = n.mix_color(n.mul(check, 0.8), col, rgb(0.08, 0.042, 0.022))
        h = n.add(n.mul(r, -0.0018), n.add(n.mul(fine, 0.0014), n.mul(check, -0.006)))
    else:
        lump = n.attr("tint", "Fac")
        big, fine = n.n3(P, 16, 6, 0.65), n.n3(P, 110, 4, 0.7)
        ash = n.ramp(n.add(n.mul(big, 0.6), n.mul(fine, 0.4)), [(0.3, (0.12, 0.112, 0.105)), (0.5, (0.36, 0.345, 0.325)), (0.68, (0.62, 0.60, 0.57))])
        coal = n.ramp(fine, [(0.35, (0.012, 0.011, 0.011)), (0.65, (0.05, 0.046, 0.044))])
        bits = n.smooth(0.5, 0.58, n.n3(P, 42, 4, 0.7))
        col = n.mix_color(n.math("MAXIMUM", n.mul(bits, n.smooth(0.0, 0.5, char)), lump), ash, coal)
        col = n.mix_color(n.mul(n.mul(lump, n.smooth(0.5, 0.62, big)), 0.7), col, rgb(0.42, 0.40, 0.385))   # ash on the lumps
        col = n.mix_color(n.smooth(0.12, 0.0, char), col, rgb(0.085, 0.065, 0.05))                            # dirt at the rim
        hot = n.smooth(0.42, 0.68, n.n3(n.warp(P, 12, 0.06), 19, 5, 0.6))
        speck = n.smooth(0.5, 0.72, n.n3(P, 85, 4, 0.7))
        edge = n.smooth(0.2, 0.0, n.v3(n.warp(P, 25, 0.03), 46))
        ember = n.add(n.mul(hot, n.add(0.3, n.mul(speck, 0.7))), n.mul(n.mul(lump, edge), 0.45))
        h = n.add(n.mul(big, 0.014), n.add(n.mul(fine, 0.005), n.mul(n.mul(lump, edge), -0.004)))
        return col, h, n.math("MINIMUM", ember, 1.0)
    ember = n.mul(crack, 0.95)
    return col, h, n.math("MINIMUM", ember, 1.0)


def materials(show, image=None, burn=0.0):
    """Set every material to show one thing: 'albedo', 'ember', 'normal', or 'all' for a picture."""
    for k, name in enumerate(MATS):
        m = bpy.data.materials[name]
        n = S(m)
        col, h, ember = surface(n, k)
        if show in ("albedo", "ember"):
            em = n.new("ShaderNodeEmission")
            if show == "ember":
                n.feed(em.inputs["Color"], ember if isinstance(ember, float) is False else rgb(0, 0, 0))
            else:
                ao = n.new("ShaderNodeAmbientOcclusion", samples=8)
                ao.inputs["Distance"].default_value = 0.16
                f = n.add(0.28, n.mul(ao.outputs["AO"], 0.72))
                mul = n.new("ShaderNodeVectorMath", operation="SCALE")
                n.link(col, mul.inputs[0])
                n.link(f, mul.inputs["Scale"])
                n.link(mul.outputs[0], em.inputs["Color"])
            n.link(em.outputs[0], n.out.inputs["Surface"])
        else:
            bsdf = n.new("ShaderNodeBsdfPrincipled")
            bump = n.new("ShaderNodeBump")
            bump.inputs["Distance"].default_value = 1.0
            bump.inputs["Strength"].default_value = 1.0
            n.feed(bump.inputs["Height"], h)
            n.link(bump.outputs[0], bsdf.inputs["Normal"])
            if show == "all":
                if k in (BARK, SPLIT, END) and burn:
                    c = n.smooth(0.0, 0.35, n.sub(n.attr("char", "Fac"), 1 - burn))
                    col = n.mix_color(c, col, rgb(0.018, 0.016, 0.015))
                    n.feed(bsdf.inputs["Emission Strength"], n.mul(n.mul(c, ember), 7.0 * burn))
                    bsdf.inputs["Emission Color"].default_value = rgb(1.0, 0.16, 0.02)
                elif k == ASH and burn:
                    n.feed(bsdf.inputs["Emission Strength"], n.mul(n.mul(n.attr("char", "Fac"), ember), 9.0 * burn))
                    bsdf.inputs["Emission Color"].default_value = rgb(1.0, 0.2, 0.03)
                n.link(col, bsdf.inputs["Base Color"])
                bsdf.inputs["Roughness"].default_value = 0.85
            n.link(bsdf.outputs[0], n.out.inputs["Surface"])
        if image:
            t = n.new("ShaderNodeTexImage", image=image)
            n.nt.nodes.active = t


def picture(path, burn, dark=False):
    sc = C.cycles(28)
    sc.cycles.use_denoising = True
    sc.view_settings.view_transform = "AgX"
    materials("all", burn=burn)
    for o in list(bpy.context.scene.objects):
        if o.type != "MESH" or o.name == "ground":
            bpy.data.objects.remove(o)
    bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 0, 0))
    g = bpy.context.object
    g.name = "ground"
    gm = bpy.data.materials.new("g")
    gm.use_nodes = True
    gm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = rgb(0.09, 0.075, 0.05)
    g.data.materials.append(gm)
    w = bpy.data.worlds.new("w")
    sc.world = w
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = rgb(0.35, 0.5, 0.8) if not dark else rgb(0.03, 0.05, 0.12)
    w.node_tree.nodes["Background"].inputs[1].default_value = 0.7
    if dark:
        l = bpy.data.lights.new("l", "POINT")
        l.energy, l.color, l.shadow_soft_size = 45, (1, 0.5, 0.18), 0.12
        lo = bpy.data.objects.new("l", l)
        lo.location = (0, 0, 0.62)
    else:
        l = bpy.data.lights.new("l", "SUN")
        l.energy, l.color, l.angle = 4.2, (1, 0.9, 0.75), 0.02
        lo = bpy.data.objects.new("l", l)
        lo.rotation_euler = (0.95, 0.1, 0.7)
    sc.collection.objects.link(lo)
    cam = bpy.data.cameras.new("c")
    cam.lens = 52
    co = bpy.data.objects.new("c", cam)
    co.location = (1.55, -1.9, 1.35)
    co.rotation_euler = (Vector((0, 0, 0.17)) - co.location).to_track_quat("-Z", "Y").to_euler()
    sc.collection.objects.link(co)
    sc.camera = co
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = 1000, 716, 100
    sc.render.image_settings.file_format = "PNG"
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(g)


def heart(ob):
    """The end grain's rings need the log's own axis: each piece's loc, less the place it was moved to."""
    me = ob.data
    loc = np.empty(len(me.vertices) * 3, np.float32)
    me.attributes["loc"].data.foreach_get("vector", loc)
    loc = loc.reshape(-1, 3)
    out = loc.copy()
    piece = np.zeros(len(me.vertices), int)
    for p in me.polygons:
        piece[list(p.vertices)] = B.piece[p.index]
    seeds = {1: 21, 2: 22, 3: 23, 4: 24, 5: 25, 6: 26, 7: 27, 8: 28, 9: 29, 10: 30}
    for k, s in seeds.items():
        out[piece == k] -= np.array([s * 1.3, s * 2.9, s * 0.7], np.float32)
    a = me.attributes.new("heart", "FLOAT_VECTOR", "POINT")
    a.data.foreach_set("vector", out.ravel())


def bake(show, name):
    img = bpy.data.images.new(name, TEX, TEX, alpha=False, float_buffer=True)
    img.colorspace_settings.name = "Non-Color"
    materials(show, img)
    sc = C.cycles(16 if show == "albedo" else 4)
    sc.render.bake.margin = 12
    sc.render.bake.use_clear = True
    bpy.ops.object.bake(type="NORMAL" if show == "normal" else "EMIT")
    a = C.pixels(img).copy()
    bpy.data.images.remove(img)
    return a


if __name__ == "__main__":
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    C.reset()
    B = Build()
    ring(B)
    bed(B)
    pieces = wood(B)
    ob = B.mesh()
    heart(ob)
    ch = np.array([B.char[i] for f, m in zip(B.f, B.mat) if m == STONE for i in f])
    print("soot on the stones:", np.round(np.quantile(ch, (0, 0.25, 0.5, 0.75, 1)), 2))
    tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    print("campfire:", tris, "triangles")
    out = os.environ.get("CAMPFIRE_PREVIEW", bpy.app.tempdir)
    if "preview" in argv:
        picture(os.path.join(out, "fresh.png"), 0.0)
        picture(os.path.join(out, "burning.png"), 0.8, dark=True)
        sys.exit()

    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.003)
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(rotate=True, margin=0.003)
    bpy.ops.object.mode_set(mode="OBJECT")

    alb, ember, nrm = bake("albedo", "a"), bake("ember", "e"), bake("normal", "n")
    data = np.concatenate([nrm[..., :2], ember[..., :1], np.ones_like(ember[..., :1])], -1)
    half = (data[::2, ::2] + data[1::2, ::2] + data[::2, 1::2] + data[1::2, 1::2]) / 4      # half the colour's size is plenty
    C.save_png(half, os.path.join(C.TEX_OUT, "campfire_data.png"))
    img = bpy.data.images.new("j", TEX, TEX, alpha=False)
    img.colorspace_settings.name = "Non-Color"
    img.pixels.foreach_set(np.concatenate([C.to_srgb(alb[..., :3]), np.ones_like(alb[..., :1])], -1).astype(np.float32).ravel())
    img.filepath_raw = os.path.join(C.TEX_OUT, "campfire_albedo.jpg")
    img.file_format = "JPEG"
    img.save(quality=93)
    one = bpy.data.materials.new("campfire")
    ob.data.materials.clear()
    ob.data.materials.append(one)
    ob.data.polygons.foreach_set("material_index", [0] * len(ob.data.polygons))
    more_lumps(ob, 170)
    ob.data.color_attributes.active_color = ob.data.color_attributes["Col"]
    print("with all its charcoal:", sum(len(p.vertices) - 2 for p in ob.data.polygons), "triangles")
    C.export_glb(os.path.join(C.MODEL_OUT, "campfire.glb"), [ob])
    with open(os.path.join(C.MODEL_OUT, "campfire.json"), "w") as f:
        json.dump({"ring": RING, "bed": BED, "pieces": pieces}, f, indent=1)
    print("done")
