"""The flashlight every hiker wears: an angle-head camp light, clipped upright to a pack strap, its beam
going out level from the top.

    blender -b --factory-startup -P blender/flashlight.py [-- preview]      (preview: a picture only, to $FLASHLIGHT_PREVIEW)

Writes
  assets/models/flashlight.glb   flashlight  the case, the bezel and the clip, colored by vertex
                                 lens        the glass, on its own so the game can light it up
                                 The origin is on the strap, behind the clip; the beam goes forward (-Z in the game), up is +Y.
"""
import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402
from trees import MB, ortho_camera, render_to  # noqa: E402

TAU = math.tau
ORANGE, DARK, STEEL, GLASS = (0.62, 0.17, 0.03), (0.035, 0.035, 0.04), (0.42, 0.42, 0.42), (0.85, 0.83, 0.74)
SIDES = 14
OUT = 0.022                     # m from the strap to the middle of the case
HEAD = 0.036                    # m up from the clip to the middle of the beam


def turned(mb, at, along, side, profile):
    """A shape turned on a lathe: from `at` going `along`, profile [(how far, radius, color)]. Each step is a facet of its own, for crisp edges."""
    up = along.cross(side)
    round_ = [side * math.cos(TAU * k / SIDES) + up * math.sin(TAU * k / SIDES) for k in range(SIDES)]
    for (a, r, _), (b, q, color) in zip(profile, profile[1:]):
        slope = Vector((b - a, r - q)).normalized()          # (out, along)
        rows = [[mb.vert(at + along * t + o * w, (0, 0), color, (o * slope.x + along * slope.y).normalized()) for o in round_] for t, w in ((a, r), (b, q))]
        for k in range(SIDES):
            n = (k + 1) % SIDES
            mb.face(rows[0][k], rows[0][n], rows[1][n], rows[1][k])


def block(mb, lo, hi, color):
    for axis in range(3):
        for end in (0, 1):
            u, v = (axis + 1) % 3, (axis + 2) % 3
            n = Vector((0, 0, 0)); n[axis] = 1 if end else -1
            q = []
            for a, b in ((0, 0), (1, 0), (1, 1), (0, 1)):
                p = Vector((0, 0, 0)); p[axis] = (lo, hi)[end][axis]; p[u] = (lo, hi)[a][u]; p[v] = (lo, hi)[b][v]
                q.append(mb.vert(p, (0, 0), color, n))
            mb.face(*(q if end else reversed(q)))


def flashlight(mat):
    X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
    mb = MB()
    # the case, standing up along the strap, its dark screw cap at the foot
    turned(mb, Vector((0, OUT, -0.082)), Z, X, [
        (0, 0, DARK), (0, 0.0135, DARK), (0.003, 0.0165, DARK), (0.016, 0.0165, DARK), (0.016, 0.0150, DARK), (0.019, 0.0150, DARK),
        (0.019, 0.0160, ORANGE), (0.126, 0.0160, ORANGE), (0.134, 0.0115, ORANGE), (0.134, 0, ORANGE)])
    # the head, square to it: a flare, and the dark bezel round the glass, which stands a little back in it
    turned(mb, Vector((0, OUT - 0.018, HEAD)), Y, Z, [
        (0, 0, ORANGE), (0, 0.0125, ORANGE), (0.003, 0.0155, ORANGE), (0.030, 0.0165, ORANGE), (0.038, 0.0215, ORANGE),
        (0.038, 0.0235, DARK), (0.050, 0.0235, DARK), (0.050, 0.0195, DARK), (0.046, 0.0190, DARK)])
    block(mb, Vector((-0.0045, OUT + 0.014, -0.006)), Vector((0.0045, OUT + 0.0195, 0.010)), DARK)             # its switch
    block(mb, Vector((-0.0070, -0.003, -0.050)), Vector((0.0070, 0.0010, 0.020)), STEEL)                       # the clip, and what holds it on
    block(mb, Vector((-0.0070, -0.003, 0.016)), Vector((0.0070, OUT - 0.010, 0.020)), STEEL)
    ob = mb.build("flashlight", mat, custom_normals=True)
    glass = MB()
    turned(glass, Vector((0, OUT + 0.028, HEAD)), Y, Z, [(-0.0005, 0.0192, GLASS), (0.0012, 0.0110, GLASS), (0.0016, 0, GLASS)])
    lens = glass.build("lens", mat, custom_normals=True)
    print("flashlight", sum(len(f) - 2 for f in mb.f) + sum(len(f) - 2 for f in glass.f), "triangles")
    return ob, lens


def preview(obs, path):
    C.cycles(48)
    m = bpy.data.materials.new("paint")
    n = C.Nodes(m)
    col = n.new("ShaderNodeVertexColor", layer_name="Col")
    b = n.new("ShaderNodeBsdfDiffuse")
    n.link(col.outputs["Color"], b.inputs["Color"])
    n.link(b.outputs[0], n.out.inputs["Surface"])
    for o in obs:
        o.data.materials.clear(); o.data.materials.append(m)
    sun = bpy.data.lights.new("sun", "SUN"); sun.energy = 3.0
    so = bpy.data.objects.new("sun", sun); so.rotation_euler = (-0.7, 0.4, 0.3)
    bpy.context.scene.collection.objects.link(so)
    w = bpy.data.worlds.new("w"); bpy.context.scene.world = w; w.color = (0.3, 0.32, 0.36)
    at = Vector((0, OUT, -0.01)); a, e = math.radians(35), math.radians(12)            # from the front, a little to one side and above
    d = Vector((math.sin(a) * math.cos(e), math.cos(a) * math.cos(e), math.sin(e)))
    ortho_camera(tuple(at + d * 2), tuple((-d).to_track_quat("-Z", "Y").to_euler()), 0.17, 600, 700)
    render_to(path)


if __name__ == "__main__":
    C.reset()
    made = flashlight(bpy.data.materials.new("flashlight"))
    if "preview" in sys.argv:
        preview(made, os.path.join(os.environ["FLASHLIGHT_PREVIEW"], "flashlight.png"))
        sys.exit()
    C.export_glb(os.path.join(C.MODEL_OUT, "flashlight.glb"), list(made))
