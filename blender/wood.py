"""Loose wood to gather: fallen sticks, logs and driftwood, and a poster-style icon of each item.

    blender -b --factory-startup -P blender/wood.py

Writes
  assets/models/wood.glb            stick_0/1, log_0/1, driftwood_0/1. Each lies along X, its underside
                                    at z = 0, its middle at the origin.
                                    COLOR_0: R occlusion, G bare wood (0 bark .. 1 bare), B moss on
                                    bark, or silvering on bare wood
  assets/icons/<item>.png           the item in flat inks, for the pack (src/game/items.js)
"""
import math
import os
import random
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402
from trees import MB, perp, ortho_camera, render_to  # noqa: E402

ICON = 192


def spine(a, b, n, wander, seed):
    """Points from a to b, wandering off the straight line but not at the ends."""
    out = []
    for i in range(n + 1):
        t = i / n
        p = a.lerp(b, t)
        k = wander * math.sin(math.pi * t) ** 0.6
        o = noise.noise_vector(Vector((t * 2.3 + seed, seed * 1.7, 0.3))) * k
        out.append(p + Vector((o.x * 0.2, o.y, o.z * 0.55)))
    return out


def limb(mb, pts, radius, sides, seed, paint, rough=0.08, broken=0.0, uv=0.5):
    """A tube of bark along pts with broken, bare ends. radius(t); paint(t, up) -> (occ, bare, b)."""
    n = len(pts) - 1
    rings = []
    along = 0.0
    u = None
    for i, p in enumerate(pts):
        d = (pts[min(i + 1, n)] - pts[max(i - 1, 0)]).normalized()
        u = perp(d) if u is None else (u - d * u.dot(d)).normalized()
        v = d.cross(u)
        if i:
            along += (p - pts[i - 1]).length
        t = i / n
        ring = []
        for k in range(sides + 1):
            a = math.tau * (k % sides) / sides
            o = u * math.cos(a) + v * math.sin(a)
            r = radius(t) * (1 + rough * noise.noise(Vector((o.x * 1.7 + seed, o.y * 1.7 + t * 5, o.z * 1.7))))
            q = p + o * r
            if broken and i in (0, n):
                q += d * (1 if i else -1) * random.Random(seed * 100 + i * 37 + k % sides).uniform(0, broken)
            ring.append(mb.vert(q, (k / sides * max(1, round(uv * 4)) * 0.5, along * uv), (*paint(t, o.z), 1), o))
        rings.append(ring)
    for i in range(n):
        for k in range(sides):
            mb.face(rings[i][k], rings[i][k + 1], rings[i + 1][k + 1], rings[i + 1][k])
    # the ends: splintered wood, a point in the middle, facing out
    for i, s in ((0, -1), (n, 1)):
        d = (pts[min(i + 1, n)] - pts[max(i - 1, 0)]).normalized() * s
        silver = paint(i / n, 0.0)
        b = silver[2] if silver[1] > 0.5 else 0.0
        ring = [mb.vert(mb.v[j], (0, 0), (0.95, 1, b, 1), d) for j in rings[i][:-1]]
        mid = mb.vert(pts[i] + d * broken * 0.3, (0, 0), (0.7, 1, b, 1), d)
        for k in range(sides):
            a, c = ring[k], ring[(k + 1) % sides]
            mb.face(*((a, c, mid) if s > 0 else (c, a, mid)))


def settle(mb):
    """Put the underside on the ground, sunk in a little, and the middle over the origin."""
    v = np.array(mb.v)
    lo, hi = v.min(0), v.max(0)
    v -= [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2] + (hi[2] - lo[2]) * 0.04]
    mb.v = [tuple(p) for p in v]


def stick(i, seed, length, thick):
    mb, rnd = MB(), random.Random(seed)
    paint = lambda t, up: (0.55 + 0.45 * max(up, 0), 0.0, 0.15)  # noqa: E731
    main = spine(Vector((-length / 2, 0, 0)), Vector((length / 2, 0, 0)), 8, 0.11, seed)
    limb(mb, main, lambda t: thick * (1 - 0.55 * t), 6, seed, paint, 0.18, 0.03, 1.2)
    side = 1 if rnd.random() < 0.5 else -1
    for k, at in enumerate((3, 5, 6)):
        side = -side
        L = length * rnd.uniform(0.2, 0.36) * (1 - 0.1 * k)
        d = Vector((rnd.uniform(0.7, 1.0), side * rnd.uniform(0.55, 0.8), rnd.uniform(0.05, 0.4))).normalized()
        limb(mb, spine(main[at], main[at] + d * L, 3, 0.04, seed + k + 9), lambda t: thick * 0.48 * (1 - 0.6 * t), 5, seed + k + 3, paint, 0.15, 0.015, 1.2)
    settle(mb)
    return mb.build(f"stick_{i}", WOOD, custom_normals=True)


def log(i, seed, length, thick):
    mb = MB()

    def paint(t, up):
        moss = max(0.0, up) * min(1.0, max(0.0, 0.75 + 1.1 * noise.noise(Vector((t * 4 + seed, up, 1.5)))))
        return 0.45 + 0.55 * max(up * 0.6 + 0.4, 0), 0.0, moss

    main = spine(Vector((-length / 2, 0, 0)), Vector((length / 2, 0, 0)), 10, 0.05, seed)
    limb(mb, main, lambda t: thick * (1 - 0.16 * t), 12, seed, paint, 0.16, 0.07, 1.0)
    for at, y, z, L in ((3, 0.85, 0.5, 0.17), (7, -0.7, 0.7, 0.13)):            # stubs of branches
        d = Vector((0.35, y, z)).normalized()
        a = main[at] + d * thick * 0.6
        limb(mb, [a, a + d * (L + thick * 0.4)], lambda t: thick * 0.26 * (1 - 0.25 * t), 6, seed + at, paint, 0.1, 0.03, 1.0)
    settle(mb)
    return mb.build(f"log_{i}", WOOD, custom_normals=True)


def driftwood(i, seed, length, thick):
    mb = MB()
    paint = lambda t, up: (0.55 + 0.45 * max(up, 0), 1.0, 0.8)  # noqa: E731
    main = spine(Vector((-length / 2, 0, 0)), Vector((length / 2, 0, 0)), 10, 0.3, seed)
    limb(mb, main, lambda t: thick * (0.35 + 0.75 * math.sin(math.pi * (0.16 + 0.74 * t)) ** 0.8), 8, seed, paint, 0.35, 0.02, 1.0)
    d = Vector((-0.6, 0.75, 0.28)).normalized()
    limb(mb, spine(main[6], main[6] + d * length * 0.34, 5, 0.1, seed + 4), lambda t: thick * 0.6 * (1 - 0.7 * t), 6, seed + 2, paint, 0.3, 0.01, 1.0)
    settle(mb)
    return mb.build(f"driftwood_{i}", WOOD, custom_normals=True)


# ---------------------------------------------------------------- icons

INKS = {     # dark to light: shade, body, lit, highlight. Near the Painted look's own inks (paint.js)
    "stick": ("#4a332a", "#96603f", "#cf9d68", "#f4dfae"),
    "log": ("#33261f", "#6b4632", "#a8744a", "#f2c98a"),
    "driftwood": ("#4f4a4c", "#8f8a86", "#c9c2b4", "#f4ecd6"),
}
# how far the camera looks down, how far round it stands, and how much the piece is fattened to read when small
VIEW = {"stick": (0.7, 0.5, 1.5), "log": (0.5, 0.95, 1.25), "driftwood": (0.7, 0.5, 1.35)}


def hexrgb(h):
    return np.array([int(h[k:k + 2], 16) / 255 for k in (1, 3, 5)], np.float32)


def bundle(a, b):
    """A handful of sticks: one alone is too thin to read in the pack."""
    parts = []
    for k, (src, turn, x, y, z) in enumerate(((a, 0.0, 0.0, 0.0, 0.0), (b, 0.2, 0.02, 0.1, 0.02), (a, 2.95, 0.03, -0.1, 0.03), (b, -0.12, -0.03, 0.02, 0.1))):
        o = bpy.data.objects.new(f"bundle_{k}", src.data.copy())
        o.matrix_world = Matrix.Translation((x, y, z)) @ Matrix.Rotation(turn, 4, "Z") @ Matrix.Diagonal((1, 1, 1.5, 1))
        bpy.context.scene.collection.objects.link(o)
        parts.append(o)
    bpy.ops.object.select_all(action="DESELECT")
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    return parts[0]


def icon(item, ob, tmp):
    """Light the model once in white clay, then print it in four flat inks with a pale keyline."""
    for o in bpy.context.scene.objects:
        if o.type == "MESH":
            o.hide_render = o is not ob
    tilt, turn, fat = VIEW[item]
    ob.scale = (1, fat, fat)
    old = [o for o in bpy.context.scene.objects if o.type in ("CAMERA",)]
    for o in old:
        bpy.data.objects.remove(o)
    rot = (math.pi / 2 - tilt, -0.55, turn)
    cam = ortho_camera((0, 0, 0), rot, 1, ICON * 2, ICON * 2)
    bpy.context.view_layer.update()
    corners = np.array([cam.matrix_world.inverted() @ (ob.matrix_world @ v.co) for v in ob.data.vertices])
    mid = (corners.min(0) + corners.max(0)) / 2
    cam.data.ortho_scale = float((corners.max(0) - corners.min(0))[:2].max()) * 1.14
    cam.location = cam.matrix_world @ Vector((mid[0], mid[1], 20))
    render_to(tmp)
    img = bpy.data.images.load(tmp)
    a = C.pixels(img).copy()
    bpy.data.images.remove(img)
    al = a[..., 3]
    lum = np.where(al > 0.01, a[..., :3].mean(-1), 0)
    inside = lum[al > 0.5]
    cuts = np.quantile(inside, (0.3, 0.68, 0.9))
    inks = [hexrgb(h) for h in INKS[item]]
    level = (lum[..., None] > cuts).sum(-1)
    rgb = np.stack(inks)[level]
    solid = al > 0.5
    grown = solid.copy()                                  # the keyline
    for _ in range(4):
        g = grown.copy()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            g |= np.roll(np.roll(grown, dy, 0), dx, 1)
        grown = g
    rgb = np.where(solid[..., None], rgb, hexrgb("#14211d"))
    out = np.concatenate([rgb * grown[..., None], grown[..., None].astype(np.float32)], -1)
    out = out.reshape(ICON, 2, ICON, 2, 4).mean((1, 3))   # halve it: smooth edges
    out[..., :3] /= np.maximum(out[..., 3:], 1e-4)
    C.save_png(out, os.path.join(C.ROOT, "assets", "icons", f"{item}.png"))


if __name__ == "__main__":
    C.reset()
    os.makedirs(os.path.join(C.ROOT, "assets", "icons"), exist_ok=True)
    WOOD = bpy.data.materials.new("wood")
    obs = [stick(0, 3, 1.05, 0.026), stick(1, 8, 0.85, 0.03),
           log(0, 5, 1.35, 0.14), log(1, 12, 1.15, 0.17),
           driftwood(0, 7, 1.25, 0.065), driftwood(1, 15, 0.95, 0.075)]
    for o in obs:
        print(o.name, sum(len(p.vertices) - 2 for p in o.data.polygons), "triangles", tuple(round(d, 2) for d in o.dimensions))
    C.export_glb(os.path.join(C.MODEL_OUT, "wood.glb"), obs)

    C.cycles(96)
    n = C.Nodes(WOOD)
    col = n.new("ShaderNodeVertexColor", layer_name="Col")
    sep = n.new("ShaderNodeSeparateColor")
    n.link(col.outputs["Color"], sep.inputs[0])
    bsdf = n.new("ShaderNodeBsdfDiffuse")                 # bare ends print paler than the bark
    g = n.mix_float(sep.outputs[1], 0.45, 0.8)
    comb = n.new("ShaderNodeCombineColor")
    for k in range(3):
        n.link(g, comb.inputs[k])
    n.link(comb.outputs[0], bsdf.inputs["Color"])
    glow = n.new("ShaderNodeEmission")                    # a fresh break stays the palest thing, even in shade
    n.link(n.mul(n.mul(sep.outputs[1], n.sub(1.0, sep.outputs[2])), 0.5), glow.inputs["Strength"])
    both = n.new("ShaderNodeAddShader")
    n.link(bsdf.outputs[0], both.inputs[0])
    n.link(glow.outputs[0], both.inputs[1])
    n.link(both.outputs[0], n.out.inputs["Surface"])
    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy = 3.0
    so = bpy.data.objects.new("sun", sun)
    so.rotation_euler = (0.7, -0.5, 0.3)
    bpy.context.scene.collection.objects.link(so)
    w = bpy.data.worlds.new("w")
    bpy.context.scene.world = w
    w.color = (0.12, 0.12, 0.12)
    tmp = os.path.join(bpy.app.tempdir, "icon.png")
    for item, ob in (("stick", bundle(obs[0], obs[1])), ("log", obs[3]), ("driftwood", obs[4])):
        icon(item, ob, tmp)
