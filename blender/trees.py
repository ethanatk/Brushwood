"""Trees: foliage cards rendered from modelled twigs, trees built from those cards, and an
impostor (a picture of the whole tree) for distant views.

    blender -b --factory-startup -P blender/trees.py [-- cards] [-- trees [fir_a fir_b alder]] [-- shapes alder ...]

(shapes: the models alone, for a change too small to show in the pictures of them from afar.
After either, run tools/findLimbs.mjs and then tools/findTrunks.mjs.)

Writes
  assets/textures/<card>_card_albedo.png   RGBA, alpha = coverage       (fir, leaf)
  assets/textures/<card>_card_normal.png   tangent-space normal
  assets/models/<tree>.glb                  materials 'bark' and 'foliage'
                                             COLOR_0: R wind weight, G occlusion, B phase
  assets/textures/<tree>_imp_albedo.png    side view of the whole tree (RGBA)
  assets/textures/<tree>_imp_normal.png
  assets/models/trees.json                  sizes of trees and impostors
Blender is Z-up; the glTF export turns it to Y-up.
"""
import json
import math
import os
import random
import sys

import bpy
import numpy as np
from mathutils import Vector, Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402

TAU = math.tau
lerp = lambda a, b, t: a + (b - a) * t  # noqa: E731


# ---------------------------------------------------------------- mesh building

class MB:
    """Collects vertices with uv, colour and a normal, then makes one mesh object."""

    def __init__(self):
        self.v, self.f, self.uv, self.col, self.n = [], [], [], [], []

    def vert(self, p, uv=(0, 0), col=(1, 1, 1, 1), n=None):
        self.v.append(tuple(p))
        self.uv.append(tuple(uv))
        self.col.append(tuple(col) if len(col) == 4 else (*col, 1.0))
        self.n.append(tuple(n) if n is not None else None)
        return len(self.v) - 1

    def face(self, *idx):
        self.f.append(idx)

    def build(self, name, material=None, custom_normals=False):
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.v, [], self.f)
        me.update()
        uvl = me.uv_layers.new(name="UVMap")
        ca = me.color_attributes.new("Col", "BYTE_COLOR", "CORNER")
        for poly in me.polygons:
            for li in poly.loop_indices:
                vi = me.loops[li].vertex_index
                uvl.data[li].uv = self.uv[vi]
                ca.data[li].color = self.col[vi]
        try:
            me.color_attributes.active_color = ca
            me.color_attributes.render_color_index = 0
        except Exception:
            pass
        if custom_normals and all(n is not None for n in self.n):
            for p in me.polygons:
                p.use_smooth = True
            me.normals_split_custom_set_from_vertices([Vector(n).normalized() for n in self.n])
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        if material:
            me.materials.append(material)
        return ob


def perp(d):
    a = Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((1, 0, 0))
    return d.cross(a).normalized()


# ---------------------------------------------------------------- rendering helpers

def ortho_camera(loc, rot, scale, w, h):
    cam = bpy.data.cameras.new("cam")
    cam.type = "ORTHO"
    cam.ortho_scale = scale
    cam.clip_end = 500
    ob = bpy.data.objects.new("cam", cam)
    ob.location = loc
    ob.rotation_euler = rot
    bpy.context.scene.collection.objects.link(ob)
    sc = bpy.context.scene
    sc.camera = ob
    sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.render.resolution_percentage = 100
    return ob


def render_to(path, raw=False):
    sc = bpy.context.scene
    sc.render.film_transparent = True
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"
    sc.render.image_settings.color_depth = "8"
    sc.view_settings.view_transform = "Raw" if raw else "Standard"
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


def dilate_png(path, iters=24):
    """Spread colour into the transparent area so mipmaps don't pull in dark fringes."""
    img = bpy.data.images.load(path)
    a = C.pixels(img).copy()
    bpy.data.images.remove(img)
    rgb, al = a[..., :3], a[..., 3]
    filled = al > 0.3
    out = rgb.copy()
    for _ in range(iters):
        s = np.zeros_like(out)
        cnt = np.zeros(out.shape[:2], np.float32)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            f = np.roll(np.roll(filled, dy, 0), dx, 1)
            s += np.roll(np.roll(out, dy, 0), dx, 1) * f[..., None]
            cnt += f
        new = (~filled) & (cnt > 0)
        out[new] = s[new] / cnt[new][:, None]
        filled |= new
    if (~filled).any():
        out[~filled] = rgb[al > 0.3].mean(0)
    C.save_png(np.concatenate([out, al[..., None]], -1), path)


def emission_material(name, build):
    """build(n) -> (colour socket, alpha socket or None). Emission over transparency."""
    m = bpy.data.materials.new(name)
    n = C.Nodes(m)
    col, alpha = build(n)
    em = n.new("ShaderNodeEmission")
    n.link(col, em.inputs["Color"])
    if alpha is None:
        n.link(em.outputs[0], n.out.inputs["Surface"])
    else:
        tr = n.new("ShaderNodeBsdfTransparent")
        mix = n.new("ShaderNodeMixShader")
        n.link(alpha, mix.inputs[0])
        n.link(tr.outputs[0], mix.inputs[1])
        n.link(em.outputs[0], mix.inputs[2])
        n.link(mix.outputs[0], n.out.inputs["Surface"])
    return m


def ao(n, colour, dist=0.4, amount=1.0):
    node = n.new("ShaderNodeAmbientOcclusion", only_local=True)
    node.inputs["Distance"].default_value = dist
    f = n.mix_float(amount, 1.0, node.outputs["AO"])
    mul = n.new("ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY", clamp_factor=True)
    mul.inputs["Factor"].default_value = 1.0
    n.feed(mul.inputs[6], colour)
    n.link(f, mul.inputs[7])
    return mul.outputs[2]


def normal_colour(n, flip_y_to_z=False):
    """The shading normal as a colour. flip_y_to_z: for a camera looking along +Y (side view),
    the picture's tangent space is (x, z, -y)."""
    geo = n.new("ShaderNodeNewGeometry")
    v = geo.outputs["Normal"]
    if flip_y_to_z:
        sep = n.new("ShaderNodeSeparateXYZ")
        n.link(v, sep.inputs[0])
        comb = n.new("ShaderNodeCombineXYZ")
        n.link(sep.outputs["X"], comb.inputs["X"])
        n.link(sep.outputs["Z"], comb.inputs["Y"])
        n.link(n.mul(sep.outputs["Y"], -1.0), comb.inputs["Z"])
        v = comb.outputs[0]
    vm = n.new("ShaderNodeVectorMath", operation="MULTIPLY_ADD")
    n.link(v, vm.inputs[0])
    vm.inputs[1].default_value = (0.5, 0.5, 0.5)
    vm.inputs[2].default_value = (0.5, 0.5, 0.5)
    return vm.outputs[0]


# ---------------------------------------------------------------- foliage cards
# A card's picture covers x 0..1 (base to tip) and y -0.5..0.5, seen from +Z.

def strip(mb, a, b, w0, w1, col, z=0.0):
    d = (b - a).normalized()
    s = Vector((-d.y, d.x, 0))
    i = mb.vert(a + s * w0 + Vector((0, 0, z)), col=col)
    j = mb.vert(a - s * w0 + Vector((0, 0, z)), col=col)
    k = mb.vert(b - s * w1 + Vector((0, 0, z)), col=col)
    l = mb.vert(b + s * w1 + Vector((0, 0, z)), col=col)
    mb.face(i, j, k, l)


def needle(mb, p, d, ln, w, col, z):
    s = Vector((-d.y, d.x, 0))
    tip = p + d * ln
    mid = p + d * (ln * 0.45)
    b = mb.vert(p + Vector((0, 0, z)), col=col)
    t = mb.vert(tip + Vector((0, 0, z)), col=col)
    l = mb.vert(mid + s * w + Vector((0, 0, z - w * 0.8)), col=col)
    r = mb.vert(mid - s * w + Vector((0, 0, z - w * 0.8)), col=col)
    mb.face(b, l, t)
    mb.face(b, t, r)


def rot2(d, a):
    c, s = math.cos(a), math.sin(a)
    return Vector((d.x * c - d.y * s, d.x * s + d.y * c, 0)).normalized()


def fir_spray(seed=3):
    rnd = random.Random(seed)
    mb = MB()
    twig_col = (0.06, 0.035, 0.02, 1)
    twigs = []                       # (start, dir, length, rank, t0)
    main = (Vector((0.0, 0.0, 0)), Vector((1, 0.03, 0)).normalized(), 0.98, 0)
    twigs.append(main)
    t = 0.05
    side = 1
    while t < 0.9:
        p = main[0] + main[1] * (main[2] * t)
        L = 0.47 * (1 - t) ** 0.5 * rnd.uniform(0.88, 1.08) + 0.04
        d = rot2(main[1], side * math.radians(rnd.uniform(44, 58)))
        # keep the spray inside the card
        tip = p + d * L
        if abs(tip.y) > 0.46:
            L *= 0.46 / abs(tip.y)
        twigs.append((p, d, L, 1))
        for u in (0.35, 0.62):
            if L > 0.12:
                q = p + d * (L * u)
                for sg in (-1, 1):
                    d2 = rot2(d, sg * math.radians(rnd.uniform(40, 55)))
                    L2 = L * rnd.uniform(0.22, 0.32)
                    if abs((q + d2 * L2).y) < 0.48:
                        twigs.append((q, d2, L2, 2))
        side = -side
        t += rnd.uniform(0.032, 0.046)
    for (p, d, L, rank) in twigs:
        w = (0.006, 0.004, 0.0025)[rank]
        strip(mb, p, p + d * L, w, w * 0.4, twig_col, z=0.0)
        n_needles = int(L / 0.0036)
        for i in range(n_needles):
            u = (i + rnd.random() * 0.5) / max(n_needles, 1)
            q = p + d * (L * u)
            sg = 1 if i % 2 else -1
            ang = sg * math.radians(rnd.uniform(38, 78))
            nd = rot2(d, ang)
            tipness = u ** 3 * (1.0 if rank else 0.6)
            g = rnd.uniform(0.85, 1.15)
            col = (lerp(0.016, 0.06, tipness) * g, lerp(0.048, 0.135, tipness) * g, lerp(0.02, 0.04, tipness) * g, 1)
            ln = rnd.uniform(0.032, 0.046) * (1 - 0.25 * u)
            needle(mb, q, nd, ln, 0.003, col, z=0.003 + rnd.random() * 0.006)
    return mb


def leaf_spray(seed=5):
    rnd = random.Random(seed)
    mb = MB()
    twig_col = (0.07, 0.05, 0.035, 1)
    main_d = Vector((1, -0.04, 0)).normalized()
    strip(mb, Vector((0, 0, 0)), main_d * 0.9, 0.006, 0.0025, twig_col)
    pts = []
    t = 0.08
    side = 1
    while t < 0.92:
        p = main_d * (0.9 * t)
        d = rot2(main_d, side * math.radians(rnd.uniform(35, 65)))
        L = rnd.uniform(0.08, 0.15)
        strip(mb, p, p + d * L, 0.003, 0.0015, twig_col)
        pts.append((p + d * L, rot2(d, side * math.radians(rnd.uniform(-10, 25))), t))
        side = -side
        t += rnd.uniform(0.04, 0.058)
    pts.append((main_d * 0.9, main_d, 1.0))
    for (p, d, t) in pts:
        for k in range(rnd.choice((2, 3))):
            dd = rot2(d, math.radians(rnd.uniform(-40, 40)))
            ll = rnd.uniform(0.17, 0.25) * (1 - 0.2 * t)
            wmax = ll * rnd.uniform(0.36, 0.46)
            if abs((p + dd * ll).y) > 0.48:
                ll *= 0.48 / abs((p + dd * ll).y)
            g = rnd.uniform(0.85, 1.15)
            yel = rnd.random() ** 4
            col = (lerp(0.035, 0.12, yel) * g, lerp(0.085, 0.14, yel) * g, lerp(0.018, 0.03, yel) * g, 1)
            z = 0.004 + rnd.random() * 0.01
            s = Vector((-dd.y, dd.x, 0))
            segs = 7
            mid, left, right = [], [], []
            for i in range(segs + 1):
                u = i / segs
                hw = wmax * math.sin(math.pi * min(u * 1.08, 1.0)) ** 0.8 * (1 - 0.25 * u)
                c = p + dd * (ll * u)
                mid.append(mb.vert(c + Vector((0, 0, z + 0.004)), col=col))
                left.append(mb.vert(c + s * hw + Vector((0, 0, z)), col=col))
                right.append(mb.vert(c - s * hw + Vector((0, 0, z)), col=col))
            for i in range(segs):
                mb.face(mid[i], left[i], left[i + 1], mid[i + 1])
                mb.face(mid[i], mid[i + 1], right[i + 1], right[i])
    return mb


def render_card(name, mb):
    C.reset()
    sc = C.cycles(48)
    sc.cycles.transparent_max_bounces = 64
    sc.render.filter_size = 1.0
    ob = mb.build(name)
    alb = emission_material("alb", lambda n: (ao(n, n.new("ShaderNodeVertexColor", layer_name="Col").outputs[0], 0.03, 0.8), None))
    ob.data.materials.append(alb)
    ortho_camera((0.5, 0.0, 5.0), (0, 0, 0), 1.0, 512, 512)
    p_alb = os.path.join(C.TEX_OUT, f"{name}_card_albedo.png")
    render_to(p_alb)
    dilate_png(p_alb)
    ob.data.materials[0] = emission_material("nrm", lambda n: (normal_colour(n), None))
    p_n = os.path.join(C.TEX_OUT, f"{name}_card_normal.png")
    sc.cycles.samples = 16
    render_to(p_n, raw=True)
    dilate_png(p_n)


# ---------------------------------------------------------------- trees

def card(mb, base, d, L, W, roll, droop, crown_mid, phase, ao_base, hfrac, taper=1.0):
    side = perp(d)
    side = (Matrix.Rotation(roll, 3, d) @ side).normalized()
    nrm = d.cross(side).normalized()
    if nrm.z < 0:
        nrm, side = -nrm, -side
    segs = 3
    ids = []
    for i in range(segs + 1):
        s = i / segs
        c = base + d * (L * s) - Vector((0, 0, droop * L * s * s))
        row = []
        for j, sg in ((0, -1), (1, 1)):
            p = c + side * (W * 0.5 * sg * lerp(1.0, taper, s))
            out = Vector((p.x, p.y, (p.z - crown_mid) * 0.45))
            out = out.normalized() if out.length > 1e-4 else Vector((0, 0, 1))
            n = (nrm * 0.35 + out * 0.65 + Vector((0, 0, 0.3))).normalized()
            wind = min(1.0, (L * s / 4.0) ** 1.3 * (0.4 + 0.6 * hfrac) + 0.15 * hfrac)
            occ = min(1.0, ao_base + (1 - ao_base) * (0.35 + 0.65 * s))
            row.append(mb.vert(p, uv=(s, j), col=(wind, occ, phase, 1), n=n))
        ids.append(row)
    for i in range(segs):
        mb.face(ids[i][0], ids[i + 1][0], ids[i + 1][1], ids[i][1])


def tube(mb, a, b, r0, r1, sides, v0, hfa, hfb, occ=0.85):
    d = (b - a)
    L = d.length
    d.normalize()
    s = perp(d)
    t = d.cross(s)
    rings = []
    for (p, r, v, hf) in ((a, r0, v0, hfa), (b, r1, v0 + L / 1.4, hfb)):
        ring = []
        for k in range(sides + 1):
            ang = TAU * k / sides
            nn = s * math.cos(ang) + t * math.sin(ang)
            ring.append(mb.vert(p + nn * r, uv=(2 * k / sides, v), col=(0.06 * hf, occ, 0, 1), n=nn))
        rings.append(ring)
    for k in range(sides):
        mb.face(rings[0][k], rings[0][k + 1], rings[1][k + 1], rings[1][k])
    return v0 + L / 1.4


def pipe(mb, pts, radii, sides, us, vs, hfs, occ=0.85, start=None):
    """A bent tube in one piece: the lengths on either side of a bend share its ring, which is turned halfway between
    them. (Separate tubes, each cut square to its own length, leave a slit open at every bend.)
    start: a ring to carry on from (as returned), instead of making the first one. Returns the last ring's places."""
    ds = [(b - a).normalized() for a, b in zip(pts, pts[1:])]
    s = perp(ds[0]) if start is None else start[0] - sum(start[1:], start[0]) / len(start)
    rings, last = [], None
    for i, p in enumerate(pts):
        n = (ds[max(i - 1, 0)] + ds[min(i, len(ds) - 1)]).normalized()
        s = (s - n * s.dot(n)).normalized()          # carried along, so the bark doesn't twist
        t = n.cross(s)
        ring, at = [], []
        for k in range(sides + 1):
            nn = s * math.cos(TAU * k / sides) + t * math.sin(TAU * k / sides)
            q = start[k % sides] if i == 0 and start is not None else p + nn * radii[i]
            at.append(q)
            ring.append(mb.vert(q, uv=(us * k / sides, vs[i]), col=(0.06 * hfs[i], occ, 0, 1), n=nn))
        rings.append(ring)
        last = at[:sides]
    for r0, r1 in zip(rings, rings[1:]):
        for k in range(sides):
            mb.face(r0[k], r0[k + 1], r1[k + 1], r1[k])
    return last


def fir(seed, H, Lmax, r0, crown0):
    rnd = random.Random(seed)
    bark, fol = MB(), MB()
    # trunk, with a flared foot
    zs = [0, 0.4, 1.2] + [lerp(2.0, H, i / 10) for i in range(11)]
    v = 0.0
    prev = None
    for z in zs:
        r = r0 * (1 - z / H) ** 1.05 + 0.015
        r *= 1 + 0.55 * math.exp(-z * 2.5)
        if prev:
            v = tube(bark, Vector((0, 0, prev[0])), Vector((0, 0, z)), prev[1], r, 10, v, prev[0] / H, z / H)
        prev = (z, r)
    crown_mid = lerp(crown0, H, 0.4)
    z = crown0
    while z < H - 0.3:
        t = (z - crown0) / (H - crown0)
        top = max(0.0, (t - 0.8) / 0.2)             # the young top: shorter branches, reaching up
        L = Lmax * (1 - t) ** 0.95 * rnd.uniform(0.85, 1.08) + lerp(0.45, 0.1, top)
        n = rnd.randint(4, 6)                       # an airier crown: fewer branches, sky between whorls
        a0 = rnd.random() * TAU
        for k in range(n):
            a = a0 + k * TAU / n + rnd.uniform(-0.35, 0.35)
            pitch = lerp(-0.38, 0.12, t) + 0.6 * top + rnd.uniform(-0.12, 0.1)
            d = Vector((math.cos(a) * math.cos(pitch), math.sin(a) * math.cos(pitch), math.sin(pitch)))
            rr = r0 * (1 - z / H) + 0.02
            base = Vector((0, 0, z)) + Vector((d.x, d.y, 0)).normalized() * rr * 0.6
            phase = rnd.random()
            occ = lerp(0.3, 0.7, t)
            card(fol, base, d, L, L * 0.95, rnd.uniform(-0.3, 0.3), lerp(0.22, 0.05, t), crown_mid, phase, occ, z / H)
            if t >= 0.72 or rnd.random() < 0.4:    # the crossing card: on some branches, and all near the top, or it is bare from the side
                card(fol, base, d, L * 0.85, L * 0.55, 1.25 + rnd.uniform(-0.2, 0.2), lerp(0.2, 0.05, t), crown_mid, phase, occ, z / H)
        z += rnd.uniform(0.4, 0.58) * (1 - 0.35 * t)
    # the leader: one upright shoot narrowing to a point, as two crossed cards
    a, phase = rnd.random() * TAU, rnd.random()
    for k in range(2):
        card(fol, Vector((0, 0, H - 1.0)), Vector((0, 0, 1)), 1.25, 0.55, a + k * TAU / 4, 0.0, crown_mid, phase, 0.8, 1.0, taper=0.25)
    return bark, fol, Lmax + 0.6


def broadleaf(seed, H):
    rnd = random.Random(seed)
    bark, fol = MB(), MB()
    ends = []
    crown_mid = H * 0.62

    def limb(p, d, L, r, depth, start=None):
        """A branch with leafy twigs along it; it forks into two smaller ones, one from its side and one that carries on
        from its end, from the ring `start`."""
        bend = Vector((rnd.uniform(-0.12, 0.12), rnd.uniform(-0.12, 0.12), -0.06))
        b = p + (d + bend).normalized() * L
        end = pipe(bark, [p, b], [r, r * 0.7], len(start) if start else 6 if depth > 1 else 5, 2, [0.0, (b - p).length / 1.4], [p.z / H, b.z / H], start=start)
        dd = (b - p).normalized()
        if depth <= 1:
            for u in (0.55, 0.85, 1.0):
                ends.append((p.lerp(b, u), dd))
        if depth == 0:
            return
        for u, sg in ((0.6, 1), (1.0, -1)):
            q = p.lerp(b, u)
            side = perp(dd) * sg
            nd = (dd + side * rnd.uniform(0.45, 0.75) + Vector((0, 0, 0.35))).normalized()
            limb(q, nd, L * rnd.uniform(0.55, 0.72), r * 0.6, depth - 1, start=end if u == 1.0 else None)

    # a central stem nearly to the top, with limbs off it all the way up
    top = H * 0.92
    lean = Vector((rnd.uniform(-0.04, 0.04), rnd.uniform(-0.04, 0.04), 1))
    pts = [Vector((0, 0, 0))]
    for i in range(1, 9):
        pts.append(Vector((lean.x * top * i / 8, lean.y * top * i / 8, top * i / 8)) + Vector((rnd.uniform(-0.12, 0.12), rnd.uniform(-0.12, 0.12), 0)))
    vs = [0.0]
    for a, b in zip(pts, pts[1:]):
        vs.append(vs[-1] + (b - a).length / 1.4)
    pipe(bark, pts, [lerp(0.24, 0.03, i / 8) * (1.4 if i == 0 else 1) for i in range(9)], 8, 2, vs, [i / 8 for i in range(9)])
    ends.append((pts[-1], Vector((0, 0, 1))))

    def middle(z):
        """The middle of the stem at this height: it leans, and the limbs grow from it, not from straight above its foot."""
        i = next(i for i in range(8) if z <= pts[i + 1].z)
        return pts[i].lerp(pts[i + 1], (z - pts[i].z) / (pts[i + 1].z - pts[i].z))

    z = H * 0.24
    a = rnd.random() * TAU
    while z < H * 0.86:
        t = (z - H * 0.24) / (H * 0.62)
        a += rnd.uniform(1.9, 2.6)
        pitch = lerp(0.35, 0.95, t) + rnd.uniform(-0.15, 0.15)
        d = Vector((math.cos(a) * math.cos(pitch), math.sin(a) * math.cos(pitch), math.sin(pitch)))
        L = lerp(H * 0.3, H * 0.12, t) * rnd.uniform(0.8, 1.1)
        limb(middle(z), d, L, lerp(0.1, 0.035, t), 2 if t < 0.6 else 1)
        z += rnd.uniform(0.45, 0.8)
    for (p, d) in ends:
        for k in range(rnd.randint(2, 4)):
            out = Vector((p.x, p.y, (p.z - crown_mid) * 0.6))
            out = out.normalized() if out.length > 1e-3 else Vector((0, 0, 1))
            dd = (d * 0.5 + out * 0.5 + Vector((rnd.uniform(-0.6, 0.6), rnd.uniform(-0.6, 0.6), rnd.uniform(-0.2, 0.5)))).normalized()
            L = rnd.uniform(1.1, 1.6)
            card(fol, p, dd, L, L, rnd.uniform(-0.6, 0.6), 0.12, crown_mid, rnd.random(), lerp(0.45, 0.8, p.z / H), p.z / H)
    xs = [abs(v[0]) for v in fol.v] + [abs(v[1]) for v in fol.v]
    return bark, fol, max(xs) + 0.3


TREES = {
    "fir_a": lambda: fir(11, 24.0, 4.6, 0.42, 3.2),
    "fir_b": lambda: fir(23, 15.0, 3.4, 0.26, 1.4),
    "alder": lambda: broadleaf(7, 13.0),
}


def tree_materials():
    bark_img = bpy.data.images.load(os.path.join(C.TEX_OUT, "bark_albedo.png"))

    def bark_col(n):
        tx = n.new("ShaderNodeTexImage", image=bark_img)
        vc = n.new("ShaderNodeVertexColor", layer_name="Col")
        sep = n.new("ShaderNodeSeparateColor")
        n.link(vc.outputs[0], sep.inputs[0])
        c = ao(n, tx.outputs["Color"], 1.2, 0.8)
        mul = n.new("ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY", clamp_factor=True)
        mul.inputs["Factor"].default_value = 1.0
        n.link(c, mul.inputs[6])
        n.link(sep.outputs[1], mul.inputs[7])
        return mul.outputs[2], None

    return bark_col


def build_tree(name, pictures=True):
    C.reset()
    sc = C.cycles(32)
    sc.cycles.transparent_max_bounces = 96
    bark_mb, fol_mb, half_w = TREES[name]()
    kind = "leaf" if name == "alder" else "fir"
    m_bark = bpy.data.materials.new("bark")
    m_fol = bpy.data.materials.new("foliage")
    b = bark_mb.build(name + "_bark", m_bark, custom_normals=True)
    f = fol_mb.build(name + "_foliage", m_fol, custom_normals=True)
    H = max(v[2] for v in fol_mb.v + bark_mb.v)
    tris = sum(len(x) - 2 for x in bark_mb.f) + sum(len(x) - 2 for x in fol_mb.f)
    C.export_glb(os.path.join(C.MODEL_OUT, name + ".glb"), [b, f])
    if not pictures:
        return {"height": round(H, 2), "halfWidth": round(half_w, 2), "triangles": tris}

    # ---- impostor: the tree seen from the side, for distant views
    card_img = bpy.data.images.load(os.path.join(C.TEX_OUT, f"{kind}_card_albedo.png"))
    bark_col = tree_materials()

    def fol_col(n):
        tx = n.new("ShaderNodeTexImage", image=card_img)
        vc = n.new("ShaderNodeVertexColor", layer_name="Col")
        sep = n.new("ShaderNodeSeparateColor")
        n.link(vc.outputs[0], sep.inputs[0])
        c = ao(n, tx.outputs["Color"], 1.5, 0.7)
        mul = n.new("ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY", clamp_factor=True)
        mul.inputs["Factor"].default_value = 1.0
        n.link(c, mul.inputs[6])
        n.link(n.add(n.mul(sep.outputs[1], 0.6), 0.4), mul.inputs[7])
        return mul.outputs[2], n.smooth(0.35, 0.55, tx.outputs["Alpha"])

    def fol_nrm(n):
        tx = n.new("ShaderNodeTexImage", image=card_img)
        return normal_colour(n, True), n.smooth(0.35, 0.55, tx.outputs["Alpha"])

    imp_w, imp_h = half_w * 2.1, H * 1.03
    res_x = int(min(512, max(128, round(512 * imp_w / imp_h / 32) * 32)))
    imp_w = imp_h * res_x / 512          # the picture keeps whole pixels
    ortho_camera((0, -80, imp_h / 2), (math.pi / 2, 0, 0), max(imp_w, imp_h), res_x, 512)
    b.data.materials[0] = emission_material("ba", bark_col)
    f.data.materials[0] = emission_material("fa", fol_col)
    p = os.path.join(C.TEX_OUT, f"{name}_imp_albedo.png")
    render_to(p)
    dilate_png(p)
    b.data.materials[0] = emission_material("bn", lambda n: (normal_colour(n, True), None))
    f.data.materials[0] = emission_material("fn", fol_nrm)
    sc.cycles.samples = 16
    p = os.path.join(C.TEX_OUT, f"{name}_imp_normal.png")
    render_to(p, raw=True)
    dilate_png(p)
    print(f"{name}: height {H:.1f} m, half width {half_w:.1f} m, {tris} triangles")
    return {"height": round(H, 2), "halfWidth": round(half_w, 2), "triangles": tris,
            "impostor": {"width": round(imp_w, 3), "height": round(imp_h, 3)}, "card": kind}


if __name__ == "__main__":
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if not argv or "cards" in argv:
        render_card("fir", fir_spray())
        render_card("leaf", leaf_spray())
    if "shapes" in argv:
        path = os.path.join(C.MODEL_OUT, "trees.json")
        info = json.load(open(path))
        for name in [name for name in TREES if name in argv]:
            info[name] |= build_tree(name, pictures=False)
        with open(path, "w") as fh:
            json.dump(info, fh, indent=2)
    if not argv or "trees" in argv:
        path = os.path.join(C.MODEL_OUT, "trees.json")
        only = [name for name in TREES if name in argv]
        info = json.load(open(path)) if only else {}
        for name in only or TREES:
            info[name] = build_tree(name)
        with open(path, "w") as fh:
            json.dump(info, fh, indent=2)
        print("wrote assets/models/trees.json")
