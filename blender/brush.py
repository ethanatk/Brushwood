"""Underbrush: sword ferns, a broadleaf shrub (salal-like) and young firs, for the forest floor.

    blender -b --factory-startup -P blender/brush.py

Writes
  assets/textures/fern_card_albedo.png, fern_card_normal.png    one frond, 4:1
  assets/textures/shrub_card_albedo.png, shrub_card_normal.png  a leafy twig
  assets/models/brush.glb   objects: fern, shrub_bark, shrub_foliage, sapling_bark, sapling_foliage
                            COLOR_0 as the trees: R wind weight, G occlusion, B phase
  assets/models/brush.json  sizes and triangle counts
The sapling reuses the fir card made by trees.py.
"""
import json
import math
import os
import random
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402
from trees import MB, card, tube, fir, strip, rot2, perp, ortho_camera, render_to, dilate_png, \
    emission_material, ao, normal_colour  # noqa: E402

TAU = math.tau
lerp = lambda a, b, t: a + (b - a) * t  # noqa: E731


# ---------------------------------------------------------------- cards

def leaflet(mb, p, d, ln, wmax, col, z, round_=0.8, segs=6):
    """A flat leaf: a midrib with two halves, widest a little below the middle."""
    s = Vector((-d.y, d.x, 0))
    mid, left, right = [], [], []
    for i in range(segs + 1):
        u = i / segs
        hw = wmax * math.sin(math.pi * min(u * 1.06, 1.0)) ** round_ * (1 - 0.3 * u)
        c = p + d * (ln * u)
        mid.append(mb.vert(c + Vector((0, 0, z + wmax * 0.15)), col=col))
        left.append(mb.vert(c + s * hw + Vector((0, 0, z)), col=col))
        right.append(mb.vert(c - s * hw + Vector((0, 0, z)), col=col))
    for i in range(segs):
        mb.face(mid[i], left[i], left[i + 1], mid[i + 1])
        mb.face(mid[i], mid[i + 1], right[i + 1], right[i])


def fern_frond(seed=9):
    """A sword-fern frond, base at x=0, tip at x=1, inside y ±0.09 (the card is 16:3)."""
    rnd = random.Random(seed)
    mb = MB()
    rachis = (0.05, 0.07, 0.03, 1)
    strip(mb, Vector((0, 0, 0)), Vector((1.0, 0, 0)), 0.0045, 0.0012, rachis)
    t, side = 0.04, 1
    while t < 0.97:
        p = Vector((t, 0, 0))
        # pinnae: short at the foot, longest a third of the way up, tapering to the tip
        L = 0.078 * math.sin(math.pi * min(1.0, 0.18 + 0.95 * t)) ** 0.7 * (1 - 0.35 * t) + 0.01
        ang = math.radians(rnd.uniform(62, 74) - 18 * t)
        d = rot2(Vector((1, 0, 0)), side * ang)
        if abs((p + d * L).y) > 0.088:
            L *= 0.088 / abs((p + d * L).y)
        g = rnd.uniform(0.88, 1.12)
        young = t ** 3
        col = (lerp(0.022, 0.07, young) * g, lerp(0.07, 0.15, young) * g, lerp(0.02, 0.035, young) * g, 1)
        leaflet(mb, p, d, L, L * 0.17, col, z=0.003 + 0.004 * rnd.random(), round_=0.6)
        side = -side
        t += rnd.uniform(0.019, 0.024) * (1.0 if side > 0 else 0.0) + 0.001   # pairs, nearly opposite
    return mb


def shrub_spray(seed=13):
    """A salal-like twig: a zigzag stem with broad, glossy, alternate leaves."""
    rnd = random.Random(seed)
    mb = MB()
    stem = (0.09, 0.05, 0.03, 1)
    p, d = Vector((0.0, 0.0, 0)), Vector((1, 0.0, 0))
    side = 1
    while p.x < 0.86:
        q = p + rot2(d, side * math.radians(rnd.uniform(4, 10))) * rnd.uniform(0.075, 0.1)
        q.y = max(-0.15, min(0.15, q.y))
        strip(mb, p, q, 0.006, 0.005, stem)
        ll = rnd.uniform(0.3, 0.4) * (1 - 0.25 * q.x)
        ld = rot2(Vector((1, 0, 0)), side * math.radians(rnd.uniform(32, 62)))
        if abs((q + ld * ll).y) > 0.47:
            ll *= 0.47 / abs((q + ld * ll).y)
        g = rnd.uniform(0.85, 1.15)
        red = rnd.random() ** 6                    # now and then a reddish new leaf
        col = (lerp(0.025, 0.11, red) * g, lerp(0.065, 0.06, red) * g, lerp(0.022, 0.025, red) * g, 1)
        leaflet(mb, q, ld, ll, ll * 0.36, col, z=0.004 + 0.008 * rnd.random(), round_=0.9, segs=8)
        p, side = q, -side
    leaflet(mb, p, Vector((1, 0, 0)), min(0.24, 0.98 - p.x), 0.08, (0.04, 0.09, 0.03, 1), z=0.01, segs=8)
    return mb


def render_card(name, mb, w, h):
    """Card picture: x 0..1 is base to tip; the height covers y ±(h/w)/2."""
    C.reset()
    sc = C.cycles(48)
    sc.cycles.transparent_max_bounces = 64
    sc.render.filter_size = 1.0
    ob = mb.build(name)
    ob.data.materials.append(emission_material("alb", lambda n: (ao(n, n.new("ShaderNodeVertexColor", layer_name="Col").outputs[0], 0.02, 0.7), None)))
    ortho_camera((0.5, 0.0, 5.0), (0, 0, 0), 1.0, w, h)
    p_alb = os.path.join(C.TEX_OUT, f"{name}_card_albedo.png")
    render_to(p_alb)
    dilate_png(p_alb)
    ob.data.materials[0] = emission_material("nrm", lambda n: (normal_colour(n), None))
    sc.cycles.samples = 16
    p_n = os.path.join(C.TEX_OUT, f"{name}_card_normal.png")
    render_to(p_n, raw=True)
    dilate_png(p_n)


# ---------------------------------------------------------------- plants

def frond(mb, a, pitch, L, droop, phase, occ0):
    """One arching frond as a 16:3 strip of 7 segments, rising then curling over."""
    d = Vector((math.cos(a) * math.cos(pitch), math.sin(a) * math.cos(pitch), math.sin(pitch)))
    side = Vector((-math.sin(a), math.cos(a), 0))
    W = L * 96 / 512
    segs = 7
    rows = []
    for i in range(segs + 1):
        s = i / segs
        c = Vector((0, 0, 0.02)) + d * (L * s) - Vector((0, 0, droop * L * s * s))
        # the blade tilts with the arch; its normal leans up and out
        tang = (d * L - Vector((0, 0, 2 * droop * L * s))).normalized()
        nrm = tang.cross(side).normalized()
        if nrm.z < 0:
            nrm = -nrm
        n = (nrm * 0.55 + Vector((math.cos(a), math.sin(a), 0)) * 0.25 + Vector((0, 0, 0.35))).normalized()
        wind = min(1.0, 0.1 + 0.9 * s ** 1.4) * 0.55
        occ = lerp(occ0, 1.0, s ** 0.7)
        row = []
        for j, sg in ((0, -1), (1, 1)):
            row.append(mb.vert(c + side * (W * 0.5 * sg), uv=(s, j), col=(wind, occ, phase, 1), n=n))
        rows.append(row)
    for i in range(segs):
        mb.face(rows[i][0], rows[i + 1][0], rows[i + 1][1], rows[i][1])


def fern(seed):
    rnd = random.Random(seed)
    mb = MB()
    n = 18
    for k in range(n):
        a = k * TAU / n * 2.618 % TAU + rnd.uniform(-0.15, 0.15)       # spread round evenly
        inner = k % 3 == 0                                             # a few short upright fronds inside
        pitch = rnd.uniform(1.2, 1.38) if inner else rnd.uniform(0.85, 1.15)
        L = rnd.uniform(0.75, 0.95) if inner else rnd.uniform(1.0, 1.3)
        frond(mb, a, pitch, L, rnd.uniform(0.38, 0.55) if not inner else 0.25, rnd.random(), 0.35)
    xs = [max(abs(v[0]), abs(v[1])) for v in mb.v]
    return mb, max(xs), max(v[2] for v in mb.v)


def shrub(seed):
    rnd = random.Random(seed)
    bark, fol = MB(), MB()
    crown_mid = 0.75
    ends = []
    for k in range(7):
        a = k * TAU / 7 + rnd.uniform(-0.3, 0.3)
        lean = rnd.uniform(0.35, 0.7)
        top = Vector((math.cos(a) * lean, math.sin(a) * lean, rnd.uniform(0.9, 1.35)))
        mid = top * 0.5 + Vector((rnd.uniform(-0.08, 0.08), rnd.uniform(-0.08, 0.08), 0.05))
        tube(bark, Vector((0, 0, 0)), mid, 0.018, 0.013, 5, 0.0, 0.0, 0.4)
        tube(bark, mid, top, 0.013, 0.006, 5, 0.6, 0.4, 0.9)
        for u in (0.45, 0.65, 0.82, 1.0):
            ends.append(Vector((0, 0, 0)).lerp(mid, u * 2) if u <= 0.5 else mid.lerp(top, (u - 0.5) * 2))
    for p in ends:
        for k in range(rnd.randint(2, 3)):
            out = Vector((p.x, p.y, (p.z - crown_mid) * 0.5))
            out = out.normalized() if out.length > 1e-3 else Vector((0, 0, 1))
            d = (out + Vector((rnd.uniform(-0.7, 0.7), rnd.uniform(-0.7, 0.7), rnd.uniform(-0.1, 0.6)))).normalized()
            L = rnd.uniform(0.38, 0.52)
            card(fol, p, d, L, L, rnd.uniform(-0.7, 0.7), 0.15, crown_mid, rnd.random(), lerp(0.35, 0.75, p.z / 1.3), p.z / 1.3 * 0.5)
    xs = [max(abs(v[0]), abs(v[1])) for v in fol.v]
    return bark, fol, max(xs), max(v[2] for v in fol.v)


def tris(mb):
    return sum(len(f) - 2 for f in mb.f)


if __name__ == "__main__":
    render_card("fern", fern_frond(), 512, 96)
    render_card("shrub", shrub_spray(), 512, 512)

    C.reset()
    info = {}
    objs = []
    m_f = bpy.data.materials.new("foliage")
    m_b = bpy.data.materials.new("bark")

    fmb, r, h = fern(31)
    objs.append(fmb.build("fern", m_f, custom_normals=True))
    info["fern"] = {"radius": round(r, 2), "height": round(h, 2), "triangles": tris(fmb), "card": "fern"}

    b, f, r, h = shrub(37)
    objs += [b.build("shrub_bark", m_b, custom_normals=True), f.build("shrub_foliage", m_f, custom_normals=True)]
    info["shrub"] = {"radius": round(r, 2), "height": round(h, 2), "triangles": tris(b) + tris(f), "card": "shrub"}

    b, f, r = fir(41, 3.2, 1.05, 0.055, 0.3)
    objs += [b.build("sapling_bark", m_b, custom_normals=True), f.build("sapling_foliage", m_f, custom_normals=True)]
    info["sapling"] = {"radius": round(r, 2), "height": 3.2, "triangles": tris(b) + tris(f), "card": "fir"}

    C.export_glb(os.path.join(C.MODEL_OUT, "brush.glb"), objs)
    with open(os.path.join(C.MODEL_OUT, "brush.json"), "w") as fh:
        json.dump(info, fh, indent=2)
    for k, v in info.items():
        print(f"{k}: {v}")
