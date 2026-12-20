"""Dead standing trees (snags) to fell for firewood, and the axe that fells them.

    blender -b --factory-startup -P blender/snags.py [-- preview]      (preview: pictures only, to $SNAG_PREVIEW)

Writes
  assets/models/snags.glb    for each look 0..2:  stump_<i>  from the roots up to the cut (CUT m)
                                                  top_<i>    from the cut up; the same origin, at the roots
                                                  far_<i>    the whole tree, simply, for a distance
                             COLOR_0: R occlusion, G bare wood (0 bark .. 1 bare), B moss on bark, or
                             silvering on bare wood (0: freshly cut). The same as wood.glb.
  assets/models/snags.json   their sizes, checked against src/world/trees.js by tools/checkFelling.mjs
  assets/models/axe.glb      axe, and the hands that hold it: head up (+Y in the game), edge forward (-Z), the origin where the hand holds it
"""
import json
import math
import os
import random
import sys

import bpy
from mathutils import Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402
from trees import MB, perp, ortho_camera, render_to  # noqa: E402

TAU = math.tau
CUT = 0.72                      # m: where the axe goes in
NOTCH = 0.17                    # m either side of it that the game opens up as the tree is cut: needs close rings
lerp = lambda a, b, t: a + (b - a) * t  # noqa: E731
clamp = lambda x, a=0.0, b=1.0: max(a, min(b, x))  # noqa: E731


def n3(x, y, z):
    return noise.noise(Vector((x, y, z)))


class Snag:
    """The shape of one dead tree, so the near and far versions and both halves agree about it."""

    def __init__(self, look, seed, height, radius, lean, fork=None, bark=0.5, branches=30, reach=1.5, first=1.9, rise=-0.3, jag=0.5, once=None):
        self.look, self.seed, self.height, self.radius, self.lean = look, seed, height, radius, lean
        self.fork, self.bark, self.jag = fork, bark, jag
        self.once = once or height      # how tall it was before it snapped: it is still that thick at the break
        rnd = random.Random(seed)
        self.branches = []
        a = rnd.random() * TAU
        for k in range(branches):
            t = (k + rnd.random() * 0.8) / branches
            z = lerp(first, height * 0.95, t)
            a += 2.4 + rnd.uniform(-0.5, 0.5)
            # low ones have mostly snapped off short; the longest are in the middle
            ln = reach * (0.25 + 0.75 * math.sin(math.pi * clamp(0.12 + 0.8 * t))) * rnd.uniform(0.35, 1.1)
            if rnd.random() < 0.28 + 0.25 * (1 - t):
                ln *= 0.3
            self.branches.append((z, a, ln, rise + 0.5 * t + rnd.uniform(-0.2, 0.2), rnd.randrange(1 << 20)))

    def middle(self, z):
        t = z / self.height
        s = self.seed
        bend = self.lean * t * t
        return Vector((bend + 0.22 * t * n3(t * 2.6, s, 0.5), 0.22 * t * n3(t * 2.6, s, 7.5), z))

    def r(self, z):
        t = z / self.once
        return self.radius * (max(1 - t, 0.0) ** 0.8 * 0.86 + 0.14) * (1 + 0.75 * math.exp(-max(z, 0.0) * 4.2))

    def barky(self, x, y, z):
        """How much bark still clings here: patches low down, hardly any up high."""
        t = z / self.height
        k = n3(x * 1.3 + self.seed, y * 1.3, z * 0.75) * 1.5 + self.bark - 1.25 * t
        return clamp((k - 0.2) / 0.12)


def tube(mb, pts, radii, sides, color, cap=True, uv=0.6, seed=0):
    """A plain limb through pts. color(i) -> rgb."""
    rings, u, along = [], None, 0.0
    n = len(pts) - 1
    for i, p in enumerate(pts):
        d = (pts[min(i + 1, n)] - pts[max(i - 1, 0)]).normalized()
        u = perp(d) if u is None else (u - d * u.dot(d)).normalized()
        v = d.cross(u)
        if i:
            along += (p - pts[i - 1]).length
        ring = []
        for k in range(sides + 1):
            a = TAU * (k % sides) / sides
            o = u * math.cos(a) + v * math.sin(a)
            ring.append(mb.vert(p + o * radii[i], (k / sides * 0.5, along * uv), (*color(i), 1), o))
        rings.append(ring)
    for i in range(n):
        for k in range(sides):
            mb.face(rings[i][k], rings[i][k + 1], rings[i + 1][k + 1], rings[i + 1][k])
    if cap and radii[-1] > 0.006:
        d = (pts[-1] - pts[-2]).normalized()
        tip = mb.vert(pts[-1] + d * radii[-1] * 1.6, (0, 0), (0.95, 1, 0.75, 1), d)
        for k in range(sides):
            mb.face(rings[-1][k], rings[-1][k + 1], tip)


def trunk(mb, s, zs, sides, broken=0.0):
    """The trunk through heights zs, fluted and cracked, with plates of bark. Returns its rings."""
    rings = []
    for i, z in enumerate(zs):
        m = s.middle(z)
        ring = []
        for k in range(sides + 1):
            a = TAU * (k % sides) / sides
            ca, sa = math.cos(a), math.sin(a)
            foot = math.exp(-max(z, 0.0) * 3.2)                                                  # roots spread at the foot
            lobes = 1 + foot * 0.34 * n3(ca * 1.9 + s.seed, sa * 1.9, 0.2) * 1.8 + 0.1 * n3(ca * 2.2, sa * 2.2 + s.seed, z * 0.35)
            crack = -0.09 * max(0.0, n3(ca * 4.5 + s.seed, sa * 4.5, z * 0.3) - 0.12) * 2        # long drying cracks
            bk = s.barky(ca, sa, z)
            r = s.r(z) * (lobes + crack * (1 - bk)) + 0.014 * bk
            p = m + Vector((ca * r, sa * r, 0))
            if broken and i == len(zs) - 1:
                p.z += broken * (0.15 + 1.1 * abs(n3(ca * 2.4 + s.seed * 3, sa * 2.4, 4.0)) + 0.35 * random.Random(s.seed * 50 + k % sides).random())
            moss = clamp(n3(ca * 1.4, sa * 1.4, z * 1.1 + s.seed) * 2.4 + 0.3 - z * 0.6) * bk * 0.85
            occ = clamp(0.5 + 0.5 * min(1, z * 2.2 + 0.25)) * (1 + 2.6 * crack)
            silver = 0.62 + 0.3 * n3(ca * 2, sa * 2, z * 0.6 + 3)
            ring.append(mb.vert(p, (k / sides * 1.0, z * 0.6), (clamp(occ), 1 - bk, moss if bk > 0.5 else clamp(silver), 1), Vector((ca, sa, 0.0))))
        rings.append(ring)
    for i in range(len(zs) - 1):
        for k in range(sides):
            mb.face(rings[i][k], rings[i][k + 1], rings[i + 1][k + 1], rings[i + 1][k])
    return rings


def face(mb, s, ring, sides, up, rough, silver):
    """Close a trunk with splintered wood. up: which way it faces. The two halves of the cut get the same roughness."""
    at = [Vector(mb.v[j]) for j in ring[:-1]]
    mid = sum(at, Vector()) / sides
    loops = [[mb.vert(p, (0, 0), (0.95, 1, silver, 1), (0, 0, up)) for p in at]]
    for f in (0.66, 0.33):
        lp = []
        for k, p in enumerate(at):
            q = mid.lerp(p, f)
            q.z += rough * n3(q.x * 17 + s.seed, q.y * 17, 2.2)
            lp.append(mb.vert(q, (0, 0), (0.8 + 0.2 * f, 1, silver, 1), (n3(k * 1.7, f * 9, 1.0) * 0.5, n3(k * 1.7, f * 9, 6.0) * 0.5, up)))
        loops.append(lp)
    c = mb.vert(mid + Vector((0, 0, rough * 0.4)), (0, 0), (0.75, 1, silver, 1), (0, 0, up))
    for a, b in zip(loops, loops[1:]):
        for k in range(sides):
            j = (k + 1) % sides
            mb.face(*((a[k], a[j], b[j], b[k]) if up > 0 else (b[k], b[j], a[j], a[k])))
    for k in range(sides):
        j = (k + 1) % sides
        mb.face(*((loops[-1][k], loops[-1][j], c) if up > 0 else (c, loops[-1][j], loops[-1][k])))


def limbs(mb, s, near):
    for z, a, ln, pitch, seed in s.branches:
        rnd = random.Random(seed)
        if not near and ln < 0.4:
            continue
        d = Vector((math.cos(a) * math.cos(pitch), math.sin(a) * math.cos(pitch), math.sin(pitch)))
        p = s.middle(z) + Vector((d.x, d.y, 0)).normalized() * s.r(z) * 0.55
        r0 = min(0.012 + 0.026 * ln, s.r(z) * 0.42)
        segs = 4 if near else 2
        pts, q, dd = [p], p, d.copy()
        for i in range(segs):
            dd = (dd + Vector((rnd.uniform(-0.2, 0.2), rnd.uniform(-0.2, 0.2), rnd.uniform(-0.1, 0.22))) * (1 if near else 0.4)).normalized()
            q = q + dd * (ln / segs)
            pts.append(q)
        silver = rnd.uniform(0.5, 0.95)
        col = lambda i: (0.72 + 0.28 * i / segs, 1.0, silver)  # noqa: E731
        tube(mb, pts, [r0 * (1 - 0.72 * i / segs) for i in range(segs + 1)], 5 if near else 3, col, cap=near)
        if near and ln > 0.45:
            for k in range(2 + (ln > 0.95) * 2):
                i = rnd.randint(1, segs - 1)
                base = pts[i].lerp(pts[i + 1], rnd.random())
                w = (pts[i + 1] - pts[i]).normalized()
                side = (w + perp(w).lerp(w.cross(perp(w)), rnd.random()) * rnd.choice((-1, 1)) * rnd.uniform(0.6, 1.1) + Vector((0, 0, -0.2))).normalized()
                tl = ln * rnd.uniform(0.18, 0.4)
                kink = (side + Vector((rnd.uniform(-0.4, 0.4), rnd.uniform(-0.4, 0.4), rnd.uniform(-0.2, 0.3)))).normalized()
                tube(mb, [base, base + side * tl * 0.55, base + side * tl * 0.55 + kink * tl * 0.45], [r0 * 0.42, r0 * 0.3, r0 * 0.1], 3, lambda i: (0.9, 1.0, silver), cap=False)


def forked(mb, s, near):
    """A second leader splitting off partway up."""
    if not s.fork:
        return
    z, a, ln = s.fork
    p = s.middle(z)
    d = Vector((math.cos(a) * 0.62, math.sin(a) * 0.62, 0.8)).normalized()
    n = 6 if near else 3
    pts = [p]
    for i in range(n):
        d = (d + Vector((n3(i, s.seed, 1) * 0.3, n3(i, s.seed, 2) * 0.3, 0.12))).normalized()
        pts.append(pts[-1] + d * (ln / n))
    r0 = s.r(z) * 0.72
    tube(mb, pts, [r0 * (1 - 0.8 * i / n) for i in range(n + 1)], 7 if near else 4, lambda i: (0.9, 1.0, 0.75))


SNAGS = [
    Snag(0, 5, 9.4, 0.205, 0.35, bark=0.62, branches=40, reach=1.75, first=1.9, rise=-0.42),                  # a fir, tall and bony
    Snag(1, 14, 5.4, 0.235, -0.18, bark=0.95, branches=13, reach=0.9, first=2.0, rise=-0.2, jag=0.75, once=10.5),       # snapped off in some old storm
    Snag(2, 27, 7.8, 0.2, 0.75, fork=(4.1, 2.6, 3.3), bark=0.35, branches=24, reach=1.5, first=2.1, rise=0.1),  # weathered and crooked, with two leaders
]


def build(s, mat):
    sides = 16
    near_cut = [NOTCH, 0.125, 0.085, 0.045]
    low = [-0.35, 0.0, 0.1, 0.24, 0.4] + [CUT - d for d in near_cut] + [CUT]
    n = round((s.height - 1.2) / 0.42)
    high = [CUT] + [CUT + d for d in reversed(near_cut)] + [lerp(1.2, s.height, i / n) for i in range(n + 1)]
    stump, top, far = MB(), MB(), MB()
    r = trunk(stump, s, low, sides)
    face(stump, s, r[-1], sides, 1, 0.05, 0.0)
    r = trunk(top, s, high, sides, broken=s.jag)
    face(top, s, r[0], sides, -1, 0.05, 0.0)
    face(top, s, r[-1], sides, 1, 0.2, 0.8)
    limbs(top, s, True)
    forked(top, s, True)
    trunk(far, s, [-0.35, 0.3, s.height * 0.35, s.height * 0.7, s.height + s.jag * 0.6], 5)
    limbs(far, s, False)
    forked(far, s, False)
    out = []
    for name, mb in (("stump", stump), ("top", top), ("far", far)):
        ob = mb.build(f"{name}_{s.look}", mat, custom_normals=True)
        out.append(ob)
        print(ob.name, sum(len(f) - 2 for f in mb.f), "triangles", tuple(round(x, 2) for x in ob.dimensions))
    return out


# ---------------------------------------------------------------- the axe

HICKORY, HICKORY_DARK, STEEL, EDGE, RED = (0.5, 0.29, 0.115), (0.3, 0.16, 0.06), (0.13, 0.14, 0.15), (0.62, 0.64, 0.65), (0.42, 0.05, 0.028)


def axe(mat):
    mb = MB()
    # the handle: oval, gently curved, swelling to a knob at the end. The hand holds it at the origin.
    zs = [-0.16, -0.15, -0.12, -0.08, 0.0, 0.1, 0.2, 0.3, 0.4, 0.47, 0.54]
    fat = [0.011, 0.018, 0.021, 0.0175, 0.016, 0.0155, 0.0155, 0.016, 0.0165, 0.016, 0.0145]
    bend = lambda z: 0.022 * math.sin((z + 0.16) * 6.0)  # noqa: E731
    rings = []
    for z, r in zip(zs, fat):
        ring = []
        for k in range(10):
            a = TAU * k / 10
            o = Vector((math.cos(a) * 0.72, math.sin(a) * 1.18, 0))
            g = 0.5 + 0.5 * n3(math.cos(a) * 2, math.sin(a) * 2, z * 9)
            c = tuple(lerp(HICKORY_DARK[j], HICKORY[j], clamp(0.35 + g * 0.8 - (0.5 if z < -0.13 else 0))) for j in range(3))
            ring.append(mb.vert(Vector((o.x * r, o.y * r + bend(z), z)), (0, 0), c, Vector((o.x, o.y, 0)).normalized()))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for k in range(10):
            mb.face(a[k], a[(k + 1) % 10], b[(k + 1) % 10], b[k])
    mb.face(*reversed(rings[0]))
    mb.face(*rings[-1])
    # the head: cheeks tapering from the eye to a flared edge, painted red but for the ground bevel
    y0 = bend(0.49)
    prof = [(-0.062, 0.457, 0.523, 0.0135, RED), (-0.02, 0.455, 0.525, 0.0165, RED), (0.018, 0.457, 0.523, 0.0155, RED),
            (0.062, 0.448, 0.529, 0.0095, RED), (0.094, 0.436, 0.537, 0.0062, RED), (0.094, 0.436, 0.537, 0.0062, EDGE), (0.122, 0.428, 0.545, 0.0006, EDGE)]
    for sx in (-1, 1):
        for (y1, a1, b1, w1, c1), (y2, a2, b2, w2, c2) in zip(prof, prof[1:]):
            if y1 == y2:
                continue
            nrm = Vector((sx, (w1 - w2) / (y2 - y1), 0)).normalized()
            q = [mb.vert(Vector((sx * w, y0 + y, z)), (0, 0), c2, nrm) for y, z, w in ((y1, a1, w1), (y2, a2, w2), (y2, b2, w2), (y1, b1, w1))]
            mb.face(*(q if sx > 0 else reversed(q)))
    for hi in (0, 1):                          # top and bottom
        for (y1, a1, b1, w1, c1), (y2, a2, b2, w2, c2) in zip(prof, prof[1:]):
            if y1 == y2:
                continue
            z1, z2 = (b1, b2) if hi else (a1, a2)
            q = [mb.vert(Vector((x, y0 + y, z)), (0, 0), STEEL if c2 is RED else EDGE, (0, 0, 1 if hi else -1)) for x, y, z in ((-w1, y1, z1), (w1, y1, z1), (w2, y2, z2), (-w2, y2, z2))]
            mb.face(*(q if hi else reversed(q)))
    y, a, b, w, _ = prof[0]                    # the poll
    q = [mb.vert(Vector((x, y0 + y, z)), (0, 0), STEEL, (0, -1, 0)) for x, z in ((-w, a), (w, a), (w, b), (-w, b))]
    mb.face(*q)
    ob = mb.build("axe", mat, custom_normals=True)
    print("axe", sum(len(f) - 2 for f in mb.f), "triangles")
    return ob


SKIN, CUFF, SLEEVE = (0.50, 0.33, 0.25), (0.2, 0.17, 0.115), (0.28, 0.235, 0.15)


def hands(mat):
    """Two fists round the handle and the sleeves running back from them, for the player's own view."""
    mb = MB()

    def blob(c, r, color, squash=(1, 1, 1)):
        rows = []
        for i in range(7):
            p = math.pi * i / 6
            rows.append([mb.vert(Vector(c) + Vector((math.sin(p) * math.cos(a) * squash[0], math.sin(p) * math.sin(a) * squash[1], math.cos(p) * squash[2])) * r, (0, 0), color,
                                 (math.sin(p) * math.cos(a), math.sin(p) * math.sin(a), math.cos(p))) for a in (TAU * k / 10 for k in range(10))])
        for a, b in zip(rows, rows[1:]):
            for k in range(10):
                mb.face(a[k], b[k], b[(k + 1) % 10], a[(k + 1) % 10])

    for z, side, back in ((-0.085, -1, Vector((-0.34, -0.8, -0.42))), (0.13, 1, Vector((0.3, -0.85, -0.36)))):
        y = 0.022 * math.sin((z + 0.16) * 6.0)
        for k in range(4):                     # fingers wrapped over the front
            blob((0.006 * side, y + 0.02, z + (k - 1.5) * 0.0215), 0.0155, SKIN, (1.7, 1.25, 0.8))
        blob((side * 0.012, y - 0.018, z), 0.04, SKIN, (0.85, 0.8, 1.1))                    # the back of the hand
        blob((-side * 0.022, y + 0.002, z + 0.042), 0.0165, SKIN, (0.9, 1.6, 0.9))          # the thumb
        d = back.normalized()
        wrist = Vector((side * 0.014, y - 0.035, z))
        pts = [wrist, wrist + d * 0.05, wrist + d * 0.052, wrist + d * 0.085, wrist + d * 0.09, wrist + d * 0.6]
        rad, col = [0.027, 0.029, 0.038, 0.04, 0.037, 0.058], [SKIN, SKIN, CUFF, CUFF, SLEEVE, SLEEVE]
        tube(mb, pts, rad, 10, lambda i: col[i], cap=False)
    ob = mb.build("hands", mat, custom_normals=True)
    print("hands", sum(len(f) - 2 for f in mb.f), "triangles")
    return ob


def preview(obs, ax, folder):
    """The three of them and the axe, in plain light, to judge the shapes by."""
    C.cycles(48)
    for o in obs:
        kind, i = o.name.split("_")
        o.location.x = int(i) * 4.6 + (15 if kind == "far" else 0)
        o.data.materials[0] = None
    m = bpy.data.materials.new("clay")
    n = C.Nodes(m)
    col = n.new("ShaderNodeVertexColor", layer_name="Col")
    sep = n.new("ShaderNodeSeparateColor")
    n.link(col.outputs["Color"], sep.inputs[0])
    b = n.new("ShaderNodeBsdfDiffuse")
    mix = n.new("ShaderNodeMix", data_type="RGBA")
    mix.inputs[6].default_value = (0.09, 0.06, 0.04, 1)
    mix.inputs[7].default_value = (0.55, 0.52, 0.47, 1)
    n.link(sep.outputs[1], mix.inputs["Factor"])
    n.link(mix.outputs[2], b.inputs["Color"])
    n.link(b.outputs[0], n.out.inputs["Surface"])
    paint = bpy.data.materials.new("paint")
    n = C.Nodes(paint)
    col = n.new("ShaderNodeVertexColor", layer_name="Col")
    b = n.new("ShaderNodeBsdfDiffuse")
    n.link(col.outputs["Color"], b.inputs["Color"])
    n.link(b.outputs[0], n.out.inputs["Surface"])
    for o in obs:
        o.data.materials.clear(); o.data.materials.append(m)
    fists = bpy.data.objects["hands"]
    fists.location = (0, 0, 100)
    fists.data.materials.clear(); fists.data.materials.append(paint)
    ax.data.materials.clear(); ax.data.materials.append(paint)
    sun = bpy.data.lights.new("sun", "SUN"); sun.energy = 3.2
    so = bpy.data.objects.new("sun", sun); so.rotation_euler = (0.8, -0.4, 0.5)
    bpy.context.scene.collection.objects.link(so)
    w = bpy.data.worlds.new("w"); bpy.context.scene.world = w; w.color = (0.25, 0.28, 0.33)
    ax.location = (0, 0, 100)
    ortho_camera((12, -60, 5.2), (math.pi / 2, 0, 0), 30, 1500, 560)
    render_to(os.path.join(folder, "snags.png"))
    ortho_camera((0, -60, 1.2), (math.pi / 2, 0, 0), 3.2, 700, 700)
    render_to(os.path.join(folder, "foot.png"))
    ortho_camera((-60, 0, 100.19), (math.pi / 2, 0, -math.pi / 2), 0.85, 600, 700)
    render_to(os.path.join(folder, "axe.png"))


if __name__ == "__main__":
    C.reset()
    mat = bpy.data.materials.new("wood")
    obs = [o for s in SNAGS for o in build(s, mat)]
    tool = bpy.data.materials.new("axe")
    ax, fists = axe(tool), hands(tool)
    if "preview" in sys.argv:
        preview(obs, ax, os.environ["SNAG_PREVIEW"])
        sys.exit()
    C.export_glb(os.path.join(C.MODEL_OUT, "snags.glb"), obs)
    C.export_glb(os.path.join(C.MODEL_OUT, "axe.glb"), [ax, fists])
    with open(os.path.join(C.MODEL_OUT, "snags.json"), "w") as f:
        json.dump({"cut": CUT, "notch": NOTCH, "looks": [{"height": s.height, "radius": s.radius} for s in SNAGS]}, f, indent=1)
