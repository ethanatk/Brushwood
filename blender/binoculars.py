"""The binoculars every hiker carries: a pair of rubber-armored 8 x 42s, and the hands you see of your own as you lift them.

    blender -b --factory-startup -P blender/binoculars.py [-- preview]      (preview: pictures only, to $BINOCULARS_PREVIEW)

Writes
  assets/models/binoculars.glb   binoculars  the two barrels, the hinge between them and the focus wheel, colored by vertex
                                 lenses      the glass at the front and at the eyes
                                 handR handL the player's own fists on the barrels, with sleeves the game runs back to the shoulders
                                 The origin is midway between the eyecups, where the eyes go; they look forward (-Z in the game), up is +Y.
"""
import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402
from fishing import turned  # noqa: E402
from snags import CUFF, SKIN, SLEEVE, tube  # noqa: E402
from trees import MB, ortho_camera, render_to  # noqa: E402

TAU = math.tau
X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
APART = 0.032                       # m from the middle to the middle of each barrel: half as far as eyes are apart
ARMOR, RIB, BLACK, RING = (0.060, 0.085, 0.055), (0.045, 0.064, 0.042), (0.022, 0.023, 0.025), (0.30, 0.29, 0.26)
GLASS = (0.16, 0.10, 0.20)          # the violet a coated lens has


def binoculars(mat):
    mb = MB()
    for s in (-1, 1):
        # from the eyecup forward: the cup, the slim eyepiece, the armored body with its thumb rest, and the flare to the front lens
        turned(mb, X * APART * s, Y, Z, [
            (0.004, 0.0135, BLACK), (0.000, 0.0165, BLACK), (0.002, 0.0195, BLACK), (0.017, 0.0200, BLACK), (0.018, 0.0178, RING), (0.021, 0.0178, RING),
            (0.022, 0.0190, ARMOR), (0.034, 0.0225, ARMOR), (0.050, 0.0232, ARMOR), (0.052, 0.0222, RIB), (0.056, 0.0222, RIB), (0.058, 0.0232, ARMOR),
            (0.064, 0.0232, ARMOR), (0.066, 0.0222, RIB), (0.070, 0.0222, RIB), (0.072, 0.0232, ARMOR), (0.092, 0.0228, ARMOR), (0.122, 0.0262, ARMOR),
            (0.138, 0.0268, ARMOR), (0.141, 0.0255, BLACK), (0.141, 0.0222, BLACK), (0.132, 0.0212, BLACK)], 20)
        # the lug the neck strap goes through
        tube(mb, [Vector((s * (APART + 0.020), 0.036, 0.006)), Vector((s * (APART + 0.029), 0.038, 0.007)), Vector((s * (APART + 0.029), 0.050, 0.007)), Vector((s * (APART + 0.021), 0.052, 0.006))],
             [0.0026] * 4, 6, lambda _: BLACK, cap=False)
    # the bridge, its hinge, and the focus wheel in the middle of it
    for a, b in ((0.046, 0.060), (0.098, 0.112)):
        tube(mb, [Vector((-APART, (a + b) / 2, 0.004)), Vector((APART, (a + b) / 2, 0.004))], [0.0075, 0.0075], 10, lambda _: ARMOR, cap=False)
    turned(mb, Z * 0.006, Y, Z, [(0.040, 0, BLACK), (0.040, 0.0075, BLACK), (0.116, 0.0075, BLACK), (0.118, 0.0055, RING), (0.118, 0, RING)], 14)
    turned(mb, Z * 0.008, Y, Z, [(0.064, 0.008, BLACK), (0.064, 0.0125, BLACK), (0.066, 0.0140, BLACK), (0.086, 0.0140, BLACK), (0.088, 0.0125, BLACK), (0.088, 0.008, BLACK)], 18)
    body = mb.build("binoculars", mat, custom_normals=True)
    gl = MB()
    for s in (-1, 1):
        turned(gl, X * APART * s, Y, Z, [(0.133, 0.0214, GLASS), (0.1365, 0.0120, GLASS), (0.1375, 0, GLASS)], 20)
        turned(gl, X * APART * s, -Y, Z, [(-0.007, 0.0140, GLASS), (-0.006, 0, GLASS)], 14)
    lenses = gl.build("lenses", mat, custom_normals=True)
    print("binoculars", sum(len(f) - 2 for f in mb.f) + sum(len(f) - 2 for f in gl.f), "triangles")
    return body, lenses


def fists(mat):
    """The fingers over the top of each barrel and the thumb under it, as the fists on the rod are made (fishing.py)."""
    def blob(mb, c, r, squash=(1, 1, 1)):
        rows = []
        for i in range(7):
            p = math.pi * i / 6
            rows.append([mb.vert(Vector(c) + Vector((math.sin(p) * math.cos(a) * squash[0], math.sin(p) * math.sin(a) * squash[1], math.cos(p) * squash[2])) * r, (0, 0), SKIN,
                                 (math.sin(p) * math.cos(a), math.sin(p) * math.sin(a), math.cos(p))) for a in (TAU * k / 10 for k in range(10))])
        for a, b in zip(rows, rows[1:]):
            for k in range(10):
                mb.face(a[k], b[k], b[(k + 1) % 10], a[(k + 1) % 10])

    out = []
    for s, name in ((1, "handR"), (-1, "handL")):
        mb = MB()
        for k in range(4):                       # over the top, the forefinger toward the wheel
            blob(mb, (s * (APART + 0.004 - 0.003 * (3 - k)), 0.048 + 0.0195 * k, 0.0255 - 0.001 * abs(k - 1.5)), 0.0135, (1.75, 0.76, 0.85))
            blob(mb, (s * (APART + 0.0255), 0.046 + 0.0195 * k, 0.012), 0.0145, (0.95, 0.76, 1.35))
        blob(mb, (s * (APART + 0.027), 0.073, -0.014), 0.034, (0.62, 1.18, 0.86))      # the hand itself, down the outside
        blob(mb, (s * (APART - 0.004), 0.056, -0.0270), 0.0145, (1.7, 0.95, 0.80))    # the thumb, underneath
        wrist, d = Vector((s * (APART + 0.034), 0.062, -0.036)), Vector((s * 0.30, -0.42, -0.86)).normalized()
        pts = [wrist, wrist + d * 0.05, wrist + d * 0.052, wrist + d * 0.085, wrist + d * 0.09, wrist + d * 0.6]
        rad, col = [0.027, 0.029, 0.038, 0.04, 0.037, 0.058], [SKIN, SKIN, CUFF, CUFF, SLEEVE, SLEEVE]
        tube(mb, pts, rad, 12, lambda i: col[i], cap=False)
        out.append(mb.build(name, mat, custom_normals=True))
    return out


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
    sun = bpy.data.lights.new("sun", "SUN"); sun.energy = 4.0
    so = bpy.data.objects.new("sun", sun); so.rotation_euler = (-0.7, 0.4, 0.3)
    bpy.context.scene.collection.objects.link(so)
    w = bpy.data.worlds.new("w"); bpy.context.scene.world = w; w.color = (0.5, 0.52, 0.56)
    at = Vector((0, 0.07, 0))
    for name, d, wide, hands in (("front", (0.55, 0.75, 0.45), 0.21, False), ("back", (-0.35, -0.85, 0.42), 0.21, False), ("held", (-0.10, -0.90, 0.35), 0.40, True)):
        for o in obs[2:]:
            o.hide_render = not hands
        d = Vector(d).normalized()
        ortho_camera(tuple(at + d * 2), tuple((-d).to_track_quat("-Z", "Y").to_euler()), wide, 760, 640)
        render_to(os.path.join(path, f"binoculars_{name}.png"))


if __name__ == "__main__":
    C.reset()
    paint = bpy.data.materials.new("binoculars")
    made = [*binoculars(paint), *fists(paint)]
    if "preview" in sys.argv:
        preview(made, os.environ["BINOCULARS_PREVIEW"])
        sys.exit()
    C.export_glb(os.path.join(C.MODEL_OUT, "binoculars.glb"), made)
