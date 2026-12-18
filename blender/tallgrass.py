"""Tall meadow grass for the lowland plains: two clumps of long arching blades and seed stalks.

    blender -b --factory-startup -P blender/tallgrass.py

Writes assets/models/tallgrass.glb, objects tallgrass_a (leafy) and tallgrass_b (going to seed).
COLOR_0: R height above the ground / 1.5 m (how much it sways), G occlusion,
         B < 0.7: a blade, its own tint; B >= 0.8: seed stalk and head.
"""
import math
import os
import random
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402

TOP = 1.5


def ribbon(verts, faces, cols, pts, widths, side, occ0, tint):
    """A flat strip through pts, width per point, facing `side`."""
    row = []
    for k, (c, w) in enumerate(zip(pts, widths)):
        t = k / (len(pts) - 1)
        l = len(verts)
        verts += [c - side * w, c + side * w]
        cols += [(min(c.z / TOP, 1.0), occ0 + (1 - occ0) * t, tint, 1)] * 2
        row.append(l)
    for k in range(len(pts) - 1):
        faces.append((row[k], row[k] + 1, row[k + 1] + 1, row[k + 1]))


def clump(name, seed, blades, stalks):
    rnd = random.Random(seed)
    verts, faces, cols = [], [], []
    for b in range(blades):
        a = rnd.random() * math.tau
        r0 = rnd.uniform(0.0, 0.16)
        out = Vector((math.cos(a), math.sin(a), 0))
        base = out * r0
        L = rnd.uniform(0.55, 1.15)
        rise = rnd.uniform(0.55, 0.95)            # how upright before it arches over
        side = Vector((-out.y, out.x, 0)).lerp(Vector((math.cos(a + 1), math.sin(a + 1), 0)), rnd.random()).normalized()
        tint = rnd.random() * 0.65
        pts, ws = [], []
        segs = 5
        for s in range(segs + 1):
            t = s / segs
            # rises, then the weight of the blade bends it outward and down
            ang = (math.pi / 2) * (1 - (1 - rise) * t - 0.55 * t * t)
            if s == 0:
                p = base.copy()
            else:
                p = pts[-1] + (out * math.cos(ang) + Vector((0, 0, math.sin(ang)))) * (L / segs)
            pts.append(p)
            ws.append(0.015 * (1 - t) ** 0.7 + 0.0008)
        ribbon(verts, faces, cols, pts, ws, side, 0.3, tint)
    for k in range(stalks):
        a = rnd.random() * math.tau
        out = Vector((math.cos(a), math.sin(a), 0))
        base = out * rnd.uniform(0.0, 0.1)
        H = rnd.uniform(0.95, 1.4)
        lean = rnd.uniform(0.05, 0.25)
        side = Vector((-out.y, out.x, 0))
        pts = [base + out * (lean * H * (i / 4) ** 2) + Vector((0, 0, H * i / 4)) for i in range(5)]
        ribbon(verts, faces, cols, pts, [0.0022, 0.002, 0.0018, 0.0016, 0.0014], side, 0.4, 0.85)
        # the head: two crossed, tapering cards (a loose panicle)
        top, d = pts[-1], (pts[-1] - pts[-2]).normalized()
        hl = rnd.uniform(0.09, 0.15)
        for sd in (side, d.cross(side).normalized()):
            hp = [top + d * (hl * i / 3) for i in range(4)]
            ribbon(verts, faces, cols, hp, [0.004, 0.008, 0.006, 0.001], sd, 0.8, 0.95)
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.update()
    ca = me.color_attributes.new("Col", "FLOAT_COLOR", "CORNER")
    for poly in me.polygons:
        for li in poly.loop_indices:
            ca.data[li].color = cols[me.loops[li].vertex_index]
    try:
        me.color_attributes.active_color = ca
    except Exception:
        pass
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    ob.data.materials.append(bpy.data.materials.get("tallgrass") or bpy.data.materials.new("tallgrass"))
    print(f"{name}: {len(faces) * 2} triangles, {max(v.z for v in verts):.2f} m tall")
    return ob


if __name__ == "__main__":
    C.reset()
    a = clump("tallgrass_a", 51, 38, 2)
    b = clump("tallgrass_b", 57, 30, 7)
    b.location.x = 3.0          # (the loader uses the geometry, which stays local)
    C.export_glb(os.path.join(C.MODEL_OUT, "tallgrass.glb"), [a, b])
