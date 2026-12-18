"""Boulders and a grass clump.

    blender -b --factory-startup -P blender/rocks.py

Writes assets/models/boulders.glb (three boulders, objects boulder_0..2) and
assets/models/grass.glb (one clump; COLOR_0: R height up the blade, G occlusion, B tint).
The boulders carry no texture: the game paints them with the terrain's rock, triplanar.
"""
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402


def boulder(i, seed, size, squash):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=5, radius=1.0)
    off = Vector((seed * 3.1, seed * 1.7, seed * 2.3))
    for v in bm.verts:
        p = v.co.copy()
        big = noise.fractal(p * 0.9 + off, 0.5, 2.0, 4, noise_basis="PERLIN_ORIGINAL")
        mid = noise.ridged_multi_fractal(p * 2.2 + off, 0.6, 2.0, 4, 0.0, 2.0, noise_basis="PERLIN_ORIGINAL")
        r = 1.0 + 0.32 * big + 0.05 * mid
        v.co = p * r
        v.co.z *= squash
    # facets: snap the surface to a few planes, as broken stone does
    rnd = random.Random(seed)
    for _ in range(9):
        n = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-0.3, 1))).normalized()
        d = rnd.uniform(0.72, 0.9)
        for v in bm.verts:
            k = v.co.dot(n)
            if k > d:
                v.co -= n * (k - d) * 0.85
    # a flat foot to sit on the ground, sunk a little
    for v in bm.verts:
        if v.co.z < -0.35 * squash:
            v.co.z = -0.35 * squash + (v.co.z + 0.35 * squash) * 0.15
    for v in bm.verts:
        v.co *= size
        v.co.z += 0.3 * squash * size
    me = bpy.data.meshes.new(f"boulder_{i}")
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(f"boulder_{i}", me)
    bpy.context.scene.collection.objects.link(ob)
    mod = ob.modifiers.new("dec", "DECIMATE")
    mod.ratio = 0.25
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.modifier_apply(modifier="dec")
    bpy.ops.object.shade_smooth()
    ob.location.x = i * 4.0
    ob.data.materials.append(bpy.data.materials.get("rock") or bpy.data.materials.new("rock"))
    return ob


def grass_clump(seed=4):
    rnd = random.Random(seed)
    verts, faces, cols = [], [], []
    for b in range(26):
        a = rnd.random() * math.tau
        r0 = rnd.uniform(0.0, 0.12)
        base = Vector((math.cos(a) * r0, math.sin(a) * r0, 0))
        out = Vector((math.cos(a), math.sin(a), 0))
        h = rnd.uniform(0.22, 0.52)
        lean = rnd.uniform(0.15, 0.55)
        face_dir = rnd.random() * math.tau
        side = Vector((math.cos(face_dir), math.sin(face_dir), 0))
        tint = rnd.random()
        segs = 5
        row = []
        for s in range(segs + 1):
            t = s / segs
            c = base + out * (lean * h * t * t) + Vector((0, 0, h * t * (1 - 0.18 * t * t)))
            w = 0.017 * (1 - t) ** 0.8 + 0.001
            l = len(verts)
            verts += [c - side * w, c + side * w]
            occ = 0.35 + 0.65 * t
            cols += [(t, occ, tint, 1)] * 2
            row.append(l)
        for s in range(segs):
            faces.append((row[s], row[s] + 1, row[s + 1] + 1, row[s + 1]))
    me = bpy.data.meshes.new("grass")
    me.from_pydata(verts, [], faces)
    me.update()
    ca = me.color_attributes.new("Col", "BYTE_COLOR", "CORNER")
    for poly in me.polygons:
        for li in poly.loop_indices:
            ca.data[li].color = cols[me.loops[li].vertex_index]
    try:
        me.color_attributes.active_color = ca
    except Exception:
        pass
    ob = bpy.data.objects.new("grass", me)
    bpy.context.scene.collection.objects.link(ob)
    ob.data.materials.append(bpy.data.materials.new("grass"))
    print(f"grass: {len(faces) * 2} triangles")
    return ob


if __name__ == "__main__":
    C.reset()
    rocks = [boulder(0, 1, 1.6, 0.62), boulder(1, 2, 1.1, 0.8), boulder(2, 3, 2.4, 0.5)]
    for r in rocks:
        print(r.name, len(r.data.polygons), "faces")
    C.export_glb(os.path.join(C.MODEL_OUT, "boulders.glb"), rocks, colors=False)
    C.reset()
    g = grass_clump()
    C.export_glb(os.path.join(C.MODEL_OUT, "grass.glb"), [g])
