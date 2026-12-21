"""The saucer that very seldom comes for Bigfoot (src/game/ufo.js): the kind on the covers of old paperbacks, 16 m across.

    blender -b --factory-startup -P blender/ufo.py            (with $UFO_PREVIEW set to a folder: pictures too)

Writes assets/models/ufo.glb. Up is +Z here, +Y once exported. Its origin is the middle of the hatch in its belly.
Objects:
  hull    the plated body; COLOR_0 is the metal's own tone, and each plate's differs a little
  glow    what shines and stays put: the dome, the portholes round its collar, the light inside the hatch
  lamps   the lamps under the rim, which the game sends round and round
In glow and lamps COLOR_0 is the light itself; the game says how bright.
"""
import math
import os
import random
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import atv as A  # noqa: E402
import common as C  # noqa: E402

PLATES, SEAM = 20, 0.012            # plates round the hull; half the width of the gap between two, rad
HATCH = 1.75                        # m: half the width of the opening in its belly
STEEL, DARK = (0.30, 0.32, 0.35), (0.055, 0.06, 0.07)
ICE, MINT, AMBER, DIM = (0.70, 0.95, 1.0), (0.45, 1.0, 0.80), (1.0, 0.62, 0.22), (0.10, 0.16, 0.18)
# the hull from the hatch out to the rim and back up to the dome: (how far out, how high), and whether a groove runs there
SKIN = [(HATCH, 0.50, 1), (HATCH, 0.02, 1), (1.95, -0.06, 1), (2.30, -0.02, 0), (3.10, 0.12, 0), (3.18, 0.17, 1), (4.60, 0.42, 0), (6.10, 0.78, 0), (6.18, 0.84, 1),
        (6.95, 1.06, 1), (7.55, 1.30, 0), (7.90, 1.50, 0), (8.00, 1.64, 0), (7.92, 1.78, 0), (7.60, 1.93, 0), (7.50, 1.94, 1), (6.30, 2.24, 0), (5.10, 2.50, 0), (5.02, 2.49, 1),
        (4.00, 2.74, 0), (3.45, 2.92, 0), (3.30, 3.02, 0), (3.16, 3.40, 0), (3.02, 3.46, 1), (2.80, 3.46, 1)]


def turned(p, profile, angles, mat, color, closed=True):
    """A skin turned on the upright axis."""
    p.grid([[(r * math.cos(a), r * math.sin(a), z) for a in angles] for r, z in profile], mat, color, closed=closed)


def hull():
    p = A.Part("hull", (0, 0, 0))
    angles = []
    for k in range(PLATES):                 # each plate in four, and a narrow gap
        a, b = C.TAU * k / PLATES + SEAM, C.TAU * (k + 1) / PLATES - SEAM
        angles += [a + (b - a) * j / 4 for j in range(5)]
    turned(p, [s[:2] for s in SKIN], angles, 0, STEEL)
    rng = random.Random(4)
    tone = {}
    band = [0]
    for s in SKIN[1:]:
        band.append(band[-1] + s[2])
    where = {(round(s[0], 3), round(s[1], 3)): i for i, s in enumerate(SKIN)}
    n = len(angles)
    for f in p.bm.faces:                    # tones: plate by plate, dark in the gaps and the grooves
        rows, cols = set(), set()
        for v in f.verts:
            r = math.hypot(v.co.x, v.co.y)
            rows.add(min(range(len(SKIN)), key=lambda i: abs(SKIN[i][0] - r) + abs(SKIN[i][1] - v.co.z)))
            a = math.atan2(v.co.y, v.co.x) % C.TAU
            cols.add(min(range(n), key=lambda i: min(abs(angles[i] - a), C.TAU - abs(angles[i] - a))))
        i, wrap = max(rows), 0 in cols and n - 1 in cols
        c = n - 1 if wrap else min(cols)
        gap = c % 5 == 4 and 3 < i < len(SKIN) - 4
        groove = SKIN[i][2] == 1
        if gap or groove:
            col = DARK
        else:
            k = tone.setdefault((band[i], c // 5), rng.uniform(0.78, 1.12))
            col = tuple(x * k for x in STEEL)
        for l in f.loops:
            l[p.col] = (*col, 1)
    for k in range(3):                      # three blisters under it, as they always have
        a = C.TAU * (k + 0.5) / 3
        p.ball((4.7 * math.cos(a), 4.7 * math.sin(a), 0.36), 0.80, 0, tuple(x * 0.8 for x in STEEL), scale=(1, 1, 0.62), segs=20)
    p.tube([(0, 0, 5.05), (0, 0, 5.75)], [0.07, 0.025], 0, STEEL, segs=8)
    return p


def glow():
    p = A.Part("glow", (0, 0, 0))
    ring = [C.TAU * k / 40 for k in range(40)]
    dome = [(2.86 * math.cos(t), 3.44 + 1.72 * math.sin(t)) for t in (math.pi / 2 * k / 9 for k in range(9))]
    turned(p, dome, ring, 0, (0.20, 0.36, 0.34))
    p.ball((0, 0, 5.13), 0.52, 0, (0.20, 0.36, 0.34), scale=(1, 1, 0.08), segs=20)
    for k in range(12):                     # portholes
        a = C.TAU * (k + 0.5) / 12
        p.ball((3.23 * math.cos(a), 3.23 * math.sin(a), 3.22), 0.17, 0, AMBER, scale=(1, 1, 1), segs=10)
    p.cyl((0, 0, 0.46), HATCH, HATCH, 0.06, 0, ICE, segs=40)
    return p


def lamps():
    p = A.Part("lamps", (0, 0, 0))
    for k in range(20):
        a = C.TAU * (k + 0.5) / 20
        p.ball((7.22 * math.cos(a), 7.22 * math.sin(a), 1.13), 0.25, 0, MINT if k % 5 == 0 else ICE if k % 5 in (1, 4) else DIM, scale=(1, 1, 0.8), segs=10)
    return p


def pictures(out, obs):
    import bigfoot as B
    for o in obs:
        for m in o.data.materials:
            n = C.Nodes(m)
            at = n.new("ShaderNodeVertexColor", layer_name="Col")
            if m.name == "hull":
                b = n.new("ShaderNodeBsdfPrincipled")
                b.inputs["Metallic"].default_value = 0.6
                b.inputs["Roughness"].default_value = 0.42
                n.link(at.outputs[0], b.inputs["Base Color"])
            else:
                b = n.new("ShaderNodeEmission")
                b.inputs["Strength"].default_value = 2
                n.link(at.outputs[0], b.inputs["Color"])
            n.link(b.outputs[0], n.out.inputs["Surface"])
        o.location.z += 12
    sc, cam = B.stage((900, 560), 16)
    B.shoot(sc, cam, out + "/ufo_side.png", (6, 30, 15), (0, 0, 14.2), 55)
    B.shoot(sc, cam, out + "/ufo_below.png", (8, 20, 1.7), (0, 0, 13), 45)
    B.shoot(sc, cam, out + "/ufo_above.png", (10, 20, 24), (0, 0, 13.6), 50)


if __name__ == "__main__":
    C.reset()
    mats = {n: bpy.data.materials.new(n) for n in ("hull", "glow", "lamps")}
    obs = [hull().build([mats["hull"]], 30), glow().build([mats["glow"]]), lamps().build([mats["lamps"]])]
    path = os.path.join(C.MODEL_OUT, "ufo.glb")
    C.export_glb(path, obs, materials="EXPORT")
    print(os.path.getsize(path) // 1024, "KB")
    if os.environ.get("UFO_PREVIEW"):
        pictures(os.environ["UFO_PREVIEW"], obs)
