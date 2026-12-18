"""The figure other players see: a hiker with a backpack and a brimmed hat, about 1.78 m tall.

    blender -b --factory-startup -P blender/hiker.py

Writes assets/models/hiker.glb. Facing +Y here, which is -Z (three.js "forward") once exported.
Objects: body (origin at the feet), legL / legR (origin at the hip), armL / armR (origin at the
shoulder), so the game can swing the limbs. Two materials: "shirt", tinted per player in the game
(its vertex colour is white), and "kit", everything else, coloured by COLOR_0.
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402

SHIRT, KIT = 0, 1
WHITE = (1.0, 1.0, 1.0)
SKIN = (0.50, 0.33, 0.25)
TROUSERS = (0.11, 0.10, 0.085)
BOOTS = (0.075, 0.048, 0.032)
PACK = (0.10, 0.13, 0.065)
ROLL = (0.24, 0.075, 0.045)
HAT = (0.33, 0.26, 0.16)
BAND = (0.06, 0.05, 0.04)
STRAP = (0.045, 0.045, 0.045)

HIP_Z, SHOULDER_Z, HIP_X, SHOULDER_X = 0.92, 1.40, 0.095, 0.225


def M(loc=(0, 0, 0), scale=(1, 1, 1), rot=None):
    m = Matrix.Translation(Vector(loc))
    if rot:
        m = m @ Matrix.Rotation(rot[1], 4, rot[0])
    return m @ Matrix.Diagonal((*scale, 1.0))


class Part:
    """One object being built from simple shapes, each with a material and a colour."""

    def __init__(self, name, pivot):
        self.name, self.pivot = name, Vector(pivot)
        self.bm = bmesh.new()
        self.col = self.bm.loops.layers.float_color.new("Col")

    def _finish(self, geom, mat, color, smooth):
        faces = {f for v in geom for f in v.link_faces}
        for f in faces:
            f.material_index = mat
            f.smooth = smooth
            for l in f.loops:
                l[self.col] = (*color, 1.0)

    def _at(self, loc):
        return tuple(Vector(loc) - self.pivot)

    def cyl(self, loc, r1, r2, depth, mat, color, segs=10, scale=(1, 1), rot=None):
        before = set(self.bm.verts)
        bmesh.ops.create_cone(self.bm, cap_ends=True, segments=segs, radius1=r1, radius2=r2, depth=depth,
                              matrix=M(self._at(loc), (scale[0], scale[1], 1), rot))
        self._finish(set(self.bm.verts) - before, mat, color, True)

    def ball(self, loc, r, mat, color, scale=(1, 1, 1), segs=12):
        before = set(self.bm.verts)
        bmesh.ops.create_uvsphere(self.bm, u_segments=segs, v_segments=segs // 2 + 1, radius=r,
                                  matrix=M(self._at(loc), scale))
        self._finish(set(self.bm.verts) - before, mat, color, True)

    def box(self, loc, size, mat, color, rot=None):
        before = set(self.bm.verts)
        bmesh.ops.create_cube(self.bm, size=1.0, matrix=M(self._at(loc), size, rot))
        self._finish(set(self.bm.verts) - before, mat, color, False)

    def build(self, mats):
        me = bpy.data.meshes.new(self.name)
        self.bm.normal_update()
        self.bm.to_mesh(me)
        self.bm.free()
        for m in mats:
            me.materials.append(m)
        # both "active" and "render": with real materials the exporter writes the render one as
        # COLOR_0, and a blank white one if there isn't any
        ca = me.color_attributes
        ca.active_color = ca["Col"]
        ca.render_color_index = ca.active_color_index
        ob = bpy.data.objects.new(self.name, me)
        ob.location = self.pivot
        bpy.context.scene.collection.objects.link(ob)
        print(f"{self.name}: {sum(len(p.vertices) - 2 for p in me.polygons)} triangles")
        return ob


def leg(name, side):
    p = Part(name, (side * HIP_X, 0, HIP_Z))
    x = side * HIP_X
    p.cyl((x, 0, HIP_Z - 0.40), 0.058, 0.082, 0.80, KIT, TROUSERS)              # trouser leg, wider at the hip
    p.cyl((x, 0.005, 0.13), 0.064, 0.06, 0.12, KIT, BOOTS)                     # boot cuff
    p.box((x, 0.035, 0.045), (0.11, 0.25, 0.09), KIT, BOOTS)                    # boot, toe forward
    return p


def arm(name, side):
    p = Part(name, (side * SHOULDER_X, 0, SHOULDER_Z))
    x = side * (SHOULDER_X + 0.01)
    p.ball((x, 0, SHOULDER_Z), 0.058, SHIRT, WHITE, segs=10)                    # shoulder
    p.cyl((x, 0, SHOULDER_Z - 0.27), 0.043, 0.054, 0.52, SHIRT, WHITE)          # sleeve
    p.ball((x, 0.01, SHOULDER_Z - 0.58), 0.046, KIT, SKIN, scale=(0.8, 1, 1.2), segs=10)   # hand
    return p


def body():
    p = Part("body", (0, 0, 0))
    p.cyl((0, 0, 0.94), 0.16, 0.165, 0.16, KIT, TROUSERS, scale=(1, 0.68))      # hips
    p.cyl((0, 0, 1.18), 0.165, 0.19, 0.42, SHIRT, WHITE, scale=(1, 0.62))       # torso
    p.ball((0, 0, 1.39), 0.19, SHIRT, WHITE, scale=(1.05, 0.62, 0.42))          # shoulders
    p.cyl((0, 0, 1.49), 0.045, 0.05, 0.1, KIT, SKIN)                            # neck
    p.ball((0, 0.008, 1.615), 0.1, KIT, SKIN, scale=(0.92, 1, 1.12), segs=14)   # head
    p.ball((0, -0.01, 1.66), 0.103, KIT, (0.09, 0.06, 0.04), scale=(0.94, 1.0, 0.9), segs=12)  # hair under the hat
    p.cyl((0, 0, 1.705), 0.175, 0.175, 0.014, KIT, HAT, segs=16)                # brim
    p.cyl((0, 0, 1.75), 0.105, 0.088, 0.085, KIT, HAT, segs=14)                 # crown
    p.cyl((0, 0, 1.722), 0.107, 0.106, 0.024, KIT, BAND, segs=14)               # band
    # the pack, its bedroll and its straps
    p.box((0, -0.19, 1.16), (0.3, 0.17, 0.46), KIT, PACK)
    p.box((0, -0.27, 1.08), (0.22, 0.05, 0.2), KIT, (0.08, 0.10, 0.05))         # front pocket
    p.cyl((0, -0.19, 1.455), 0.072, 0.072, 0.36, KIT, ROLL, segs=10, rot=("Y", math.pi / 2))
    for s in (-1, 1):
        p.box((s * 0.095, 0.105, 1.22), (0.045, 0.012, 0.36), KIT, STRAP)
        p.box((s * 0.095, -0.02, 1.43), (0.045, 0.26, 0.012), KIT, STRAP)
    p.box((0, 0.105, 1.18), (0.2, 0.012, 0.025), KIT, STRAP)                    # chest strap
    return p


if __name__ == "__main__":
    C.reset()
    shirt = bpy.data.materials.new("shirt")
    kit = bpy.data.materials.new("kit")
    mats = [shirt, kit]
    obs = [body().build(mats), leg("legL", -1).build(mats), leg("legR", 1).build(mats),
           arm("armL", -1).build(mats), arm("armR", 1).build(mats)]
    C.export_glb(os.path.join(C.MODEL_OUT, "hiker.glb"), obs, materials="EXPORT")   # the game finds "shirt" by name
