"""Ledges and outcrops: rock that stands out from a cliff face, in the way of whoever climbs it, and flat enough on top to rest on.

    blender -b --factory-startup -P blender/ledges.py

Writes assets/models/ledges.glb (objects ledge_0..4, and far_0..4, plainer, to see from afar) and assets/models/ledges.json: for each, how high its top and its underside
are over a grid (cm), measured from the finished mesh, so that feet stand on the rock one sees (src/world/ledges.js).

In Blender: x along the face, -y out from it (0 is the face, + is into it), z up from the foot of the top. In the game that is
x along, z out, y up. Each runs well back into the rock, since a face is never flat.
They carry no texture: the game paints them as it does boulders.
"""
import json
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Vector, noise
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402

STEP = 0.125            # m between the points of the grid
BACK = 2.2              # m it runs into the face
# half width, how far out, how thick at the face, how far its outline wanders, seed: long thin shelves, then blunt outcrops
KINDS = [(2.9, 1.40, 1.35, 0.42, 3), (2.1, 1.60, 1.7, 0.36, 11), (3.5, 1.30, 1.5, 0.46, 23), (1.6, 1.70, 2.2, 0.30, 31), (2.3, 1.55, 2.5, 0.40, 47)]


def fbm(p, octaves=4):
    return noise.fractal(p, 0.55, 2.0, octaves, noise_basis="PERLIN_ORIGINAL")


def ledge(i, hw, out, thick, wander, seed):
    """A slab, its edge broken by a few straight cracks, its top nearly level and its underside cut back toward the face."""
    rnd = random.Random(seed)
    off = Vector((seed * 2.7, seed * 1.3, seed * 0.9))
    # straight breaks across its plan: (along, out) directions, and how far from the middle
    breaks = [(math.sin(a), math.cos(a), (hw * abs(math.sin(a)) + out * math.cos(a)) * rnd.uniform(0.74, 0.92)) for a in [rnd.uniform(-1.25, 1.25) for _ in range(5)]]

    def rim(x):
        """How far out the top reaches at x along."""
        t = min(abs(x) / hw, 1.0)
        r = out * (1.0 - t ** 5) ** 0.5 + wander * fbm(Vector((x * 0.55, 0, 0)) + off) * (1.0 - t ** 4)
        for sx, sy, d in breaks:
            if sy > 0.05:
                r = min(r, (d - sx * x) / sy)
        return max(r, -0.4)

    nx, ns = 56, 26
    bm = bmesh.new()
    rows = []
    for a in range(nx + 1):
        x = hw * (a / nx * 2 - 1)
        r, row = rim(x), []
        t = abs(x) / hw
        deep = thick * (1.0 - 0.55 * t ** 2.5) * (1.0 + 0.3 * fbm(Vector((x * 0.5, 7, 0)) + off))
        for b in range(ns + 1):
            s = b / ns                                          # from the back of the top, over the rim, to the back of the underside
            if s < 0.42:
                q = s / 0.42
                y, z = -BACK + (r + BACK) * q, 0.0
            elif s < 0.62:
                q = (s - 0.42) / 0.2                              # the broken front: nearly plumb, stepping back under
                y, z = r + 0.10 * math.sin(q * math.pi) - 0.10 * q * q, -deep * 0.5 * q
            else:
                q = (s - 0.62) / 0.38                             # the underside, cut back to the face and on into it
                y, z = (r - 0.10) + (-BACK - r + 0.10) * q, -deep * (0.5 + 0.75 * min(q * 1.35, 1.0) ** 0.8)
            row.append(bm.verts.new((x, -y, z)))
        rows.append(row)
    for a in range(nx):
        for b in range(ns):
            bm.faces.new((rows[a][b], rows[a + 1][b], rows[a + 1][b + 1], rows[a][b + 1]))
    bm.faces.new(rows[0])
    bm.faces.new(list(reversed(rows[-1])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    # broken stone: lumps, snapped to beds and blocks; far less of it on top, where one stands
    for v, n in [(v, v.normal.copy()) for v in bm.verts]:
        p, top = v.co.copy(), max(n.z, 0.0) ** 2
        lump = 0.30 * fbm(p * 0.75 + off) + 0.06 * noise.ridged_multi_fractal(p * 1.9 + off, 0.7, 2.0, 3, 0.0, 2.0, noise_basis="PERLIN_ORIGINAL") - 0.06
        block = noise.cell(Vector((p.x * 0.9, p.y * 0.9, p.z * 2.1)) + off) - 0.5
        v.co += n * (lump + 0.05 * block) * (1.0 - 0.8 * top)
        if top > 0.3:
            v.co.z += 0.16 * fbm(p * 0.9 + off * 2) + 0.05 * p.y      # and it falls away a little toward the rim
    me = bpy.data.meshes.new(f"ledge_{i}")
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(f"ledge_{i}", me)
    bpy.context.scene.collection.objects.link(ob)
    mod = ob.modifiers.new("dec", "DECIMATE")
    mod.ratio = 0.24
    bpy.context.view_layer.objects.active = ob
    for o in bpy.context.selected_objects:
        o.select_set(False)
    ob.select_set(True)
    bpy.ops.object.modifier_apply(modifier="dec")
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(38))
    ob.data.materials.append(bpy.data.materials.get("rock") or bpy.data.materials.new("rock"))
    return ob


def grid(ob):
    """Its top and underside over a grid from the face (z 0 in the game) out, and a little way back in: cm, None where there's nothing."""
    me = ob.data
    tree = BVHTree.FromPolygons([v.co for v in me.vertices], [p.vertices for p in me.polygons])
    x1 = max(abs(v.co.x) for v in me.vertices)
    z1 = max(-v.co.y for v in me.vertices)
    n = math.ceil(x1 / STEP)
    nx, nz, z0 = 2 * n + 1, math.ceil((z1 + 1.5) / STEP) + 1, -1.5
    top, low = [], []
    for a in range(nx):
        for b in range(nz):
            x, y = (a - n) * STEP, -(z0 + b * STEP)
            d, up = tree.ray_cast(Vector((x, y, 9)), Vector((0, 0, -1)))[:2]
            if d is not None and up.z < 0.6:                      # the broken front of it, which slopes too much to stand on
                d = None
            u = tree.ray_cast(Vector((x, y, -9)), Vector((0, 0, 1)))[0]
            top.append(None if d is None else round(d.z * 100))
            low.append(None if u is None else round(u.z * 100))
    return {"hw": round(x1, 2), "out": round(z1, 2), "thick": round(-min(v.co.z for v in me.vertices), 2), "x0": -n * STEP, "z0": z0, "step": STEP, "nx": nx, "nz": nz, "top": top, "low": low}


if __name__ == "__main__":
    C.reset()
    obs = [ledge(i, *k) for i, k in enumerate(KINDS)]
    far = []
    for i, o in enumerate(obs):
        f = bpy.data.objects.new(f"far_{i}", o.data.copy())
        bpy.context.scene.collection.objects.link(f)
        f.modifiers.new("dec", "DECIMATE").ratio = 0.2             # (applied on the way out)
        far.append(f)
    info = [grid(o) for o in obs]
    for o, g in zip(obs, info):
        print("LEDGE", o.name, len(o.data.polygons), "faces", {k: g[k] for k in ("hw", "out", "thick", "nx", "nz")}, "top", min(t for t in g["top"] if t is not None), max(t for t in g["top"] if t is not None))
    C.export_glb(os.path.join(C.MODEL_OUT, "ledges.glb"), obs + far, colors=False)
    with open(os.path.join(C.MODEL_OUT, "ledges.json"), "w") as f:
        json.dump(info, f, separators=(",", ":"))
    if "--look" in sys.argv:                                     # a picture of them side by side, to judge the shapes by
        out = sys.argv[-1]
        for f in far:
            f.hide_render = True
        for i, o in enumerate(obs):
            o.location.x = (i - 2) * 7.5
        sc = bpy.context.scene
        w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True
        w.node_tree.nodes["Background"].inputs[0].default_value = (0.5, 0.6, 0.8, 1)
        sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN")); sun.data.energy = 3; sun.rotation_euler = (0.7, 0.3, 0.6)
        cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); cam.location = (0, -27, 9); cam.rotation_euler = (math.radians(73), 0, 0); cam.data.lens = 26
        for o in (sun, cam):
            sc.collection.objects.link(o)
        wall = bpy.data.meshes.new("wall"); wall.from_pydata([(-22, 0, -4), (22, 0, -4), (22, 0, 4), (-22, 0, 4)], [], [(0, 1, 2, 3)])
        sc.collection.objects.link(bpy.data.objects.new("wall", wall))
        sc.camera = cam
        C.cycles(24)
        sc.render.resolution_x, sc.render.resolution_y = 1600, 500
        sc.render.filepath = out
        bpy.ops.render.render(write_still=True)
