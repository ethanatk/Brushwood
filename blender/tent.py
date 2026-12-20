"""The tent: a one-person ridge tent of cotton canvas, with its poles, pegs and bedding.

    blender -b --factory-startup -P blender/tent.py [-- preview]      (preview: only pictures, into $TENT_PREVIEW)

Writes
  assets/models/tent_canvas.glb      the canvas as it was cut and sewn, standing perfectly taut. Objects:
                                     roofL, roofR, back, doorL, doorR. The game hangs it: every vertex here is a
                                     point of cloth there (src/render/canvas.js), and edges that are sewn together
                                     share their places exactly, which is how it knows to join them.
  assets/models/tent_kit.glb         pole, peg, slider (the wooden tensioner on a guy line), floor (groundsheet), bed
  assets/models/tent.json            the sizes the game needs
  assets/textures/tent_data.png      RG tangent-space normal, B how clean and dark the cloth is
  assets/textures/tent_marks.png     R undyed cotton tape, G brass, B how thick (hems, seams and patches: less light gets through)

All places here are in the game's own frame: x across, y up, z along, the door at +z; g() turns them to Blender's.
"""
import json
import math
import os
import random
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402

HALF_W, HALF_L, TOP = 0.75, 1.10, 1.25      # m: half the width and length of the floor, and the ridge's height
SLANT = math.hypot(HALF_W, TOP)             # m of cloth from eave to ridge
NU, NV = 30, 20                             # points of cloth along the roof, and up it
LAP = 0.06                                  # m one door flap laps over the other
ATLAS = 3.06                                # m of cloth across the texture
TEX = 2048
TAU = math.tau

g = lambda p: Vector((p[0], -p[2], p[1]))   # noqa: E731  game's x, y, z to Blender's
clamp = lambda x, a=0.0, b=1.0: max(a, min(b, x))  # noqa: E731


def smooth(a, b, x):
    t = clamp((x - a) / (b - a))
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- the canvas
# where each panel lies in the texture, in m from its corner
AT = {"roofL": (0.0, 0.0), "roofR": (0.0, 1.50), "door": (2.23, 0.0), "back": (2.23, 1.52)}


def panel(name, verts, uvs, faces):
    me = bpy.data.meshes.new(name)
    me.from_pydata([g(v) for v in verts], [], faces)
    uv = me.uv_layers.new(name="UVMap")
    for p in me.polygons:
        p.use_smooth = True
        for li in p.loop_indices:
            u, v = uvs[me.loops[li].vertex_index]
            uv.data[li].uv = (u / ATLAS, v / ATLAS)
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def roof(side):
    name = "roofL" if side < 0 else "roofR"
    ou, ov = AT[name]
    verts, uvs, faces = [], [], []
    for j in range(NV + 1):
        for i in range(NU + 1):
            u, v = i / NU, j / NV
            verts.append((side * HALF_W * (1 - v), TOP * v, HALF_L * (1 - 2 * u)))
            uvs.append((ou + u * 2 * HALF_L, ov + v * SLANT))
    at = lambda i, j: j * (NU + 1) + i  # noqa: E731
    for j in range(NV):
        for i in range(NU):
            q = (at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1))
            t = [(q[0], q[1], q[2]), (q[0], q[2], q[3])] if (i + j) % 2 else [(q[0], q[1], q[3]), (q[1], q[2], q[3])]
            faces += [f if side > 0 else f[::-1] for f in t]      # outside is the front
    return panel(name, verts, uvs, faces)


def stitch(rows, out):
    """Triangles between rows of unequal numbers of points. rows: [[index]], each from one side to the other."""
    faces = []
    for a, b in zip(rows, rows[1:]):
        i = j = 0
        while i < len(a) - 1 or j < len(b) - 1:
            ta = (i + 1) / max(len(a) - 1, 1) if i < len(a) - 1 else 9
            tb = (j + 1) / max(len(b) - 1, 1) if j < len(b) - 1 else 9
            if ta <= tb:
                f = (a[i], a[i + 1], b[j])
                i += 1
            else:
                f = (a[i], b[j + 1], b[j])
                j += 1
            faces.append(f if out else f[::-1])
    return faces


def back():
    ou, ov = AT["back"]
    verts, uvs, rows = [], [], []
    for j in range(NV + 1):
        v, n = j / NV, NV - j
        row = []
        for i in range(n + 1):
            x = HALF_W * (1 - v) * (2 * i / n - 1 if n else 0)
            row.append(len(verts))
            verts.append((x, TOP * v, -HALF_L))
            uvs.append((ou + abs(x), ov + TOP * v))
        rows.append(row)
    return panel("back", verts, uvs, stitch(rows, False))


def door(side):
    ou, ov = AT["door"]
    verts, uvs, rows = [], [], []
    for j in range(NV + 1):
        v = j / NV
        w = HALF_W * (1 - v) + LAP * min(1, (1 - v) * 5)
        n = max(1, round(w / 0.075)) if j < NV else 0
        row = []
        for i in range(n + 1):
            d = w * i / n if n else 0                             # from the slope toward the middle, and past it
            x = side * (HALF_W * (1 - v) - d)
            row.append(len(verts))
            verts.append((x, TOP * v, HALF_L + (0.008 * side * d / w if n else 0)))
            uvs.append((ou + w - d, ov + TOP * v))
        rows.append(row)
    return panel("doorL" if side < 0 else "doorR", verts, uvs, stitch(rows, side < 0))


# ---------------------------------------------------------------- its texture: cloth, seams, hems, patches, brass

def field(rng, sx, sy, n=TEX):
    """Smooth noise about 0, deviation 1: features sx by sy pixels."""
    f = np.fft.rfft2(rng.standard_normal((n, n)))
    ky, kx = np.fft.fftfreq(n)[:, None], np.fft.rfftfreq(n)[None, :]
    f *= np.exp(-2 * (math.pi ** 2) * ((kx * sx) ** 2 + (ky * sy) ** 2))
    out = np.fft.irfft2(f, s=(n, n))
    return (out / out.std()).astype(np.float32)


def canvas_textures(write=True):
    rng = np.random.default_rng(7)
    m = ATLAS / TEX
    X, Y = np.meshgrid((np.arange(TEX) + 0.5) * m, (np.arange(TEX) + 0.5) * m)
    H = np.zeros((TEX, TEX), np.float32)                         # m, how far the surface stands up
    trim, brass, thick = np.zeros_like(H), np.zeros_like(H), np.zeros_like(H)
    tone = np.full_like(H, 0.86)
    ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))  # noqa: E731
    soft = 0.0011

    def over(mask, h):                                           # another layer of cloth
        nonlocal H, thick
        H += mask * h
        thick = np.minimum(1, thick + mask * 0.5)

    def sewn(d, along, where):                                   # a row of stitches, d m from it
        nonlocal H, tone
        dash = ss(0.25, 0.4, np.abs((along / 0.0065) % 1 - 0.5) * 2)
        row = where * np.exp(-((d / 0.0013) ** 2))
        H -= row * 0.0005
        H += row * dash * 0.00085
        tone += row * (dash * 0.20 - 0.09)

    def eyelet(cx, cy, where):
        nonlocal H, brass, tone
        r = np.hypot(X - cx, Y - cy)
        ring = where * ss(0.0055, 0.0065, r) * (1 - ss(0.012, 0.0132, r))
        brass = np.maximum(brass, ring)
        H += ring * 0.0012 * np.sqrt(np.clip(1 - ((r - 0.0092) / 0.0042) ** 2, 0, 1))
        hole = where * (1 - ss(0.005, 0.006, r))
        tone -= hole * 0.8
        tone -= where * 0.10 * np.exp(-((r - 0.013) / 0.004) ** 2) * (r > 0.013)

    creep = field(rng, 60, 60)
    for name in ("roofL", "roofR"):
        ou, ov = AT[name]
        p, q = X - ou, Y - ov
        on = ((p > -0.02) & (p < 2 * HALF_L + 0.02) & (q > -0.02) & (q < SLANT + 0.02)).astype(np.float32)
        L = 2 * HALF_L
        for d in (p, L - p):                                     # hems at the ends
            over(on * (1 - ss(0.026, 0.026 + soft, d)), 0.0009)
            sewn(d - 0.023, q, on)
            sewn(d - 0.005, q, on)
        over(on * (1 - ss(0.034, 0.034 + soft, q)), 0.0011)      # and along the eave
        sewn(q - 0.030, p, on)
        sewn(q - 0.006, p, on)
        tape = on * ss(SLANT - 0.036 - soft, SLANT - 0.036, q)   # cotton tape over the ridge
        over(tape, 0.0012)
        trim = np.maximum(trim, tape)
        sewn(q - (SLANT - 0.031), p, on)
        sewn(q - (SLANT - 0.008), p, on)
        for s in (L / 3, 2 * L / 3):                             # the widths of cloth, felled together
            over(on * (1 - ss(0.008, 0.008 + soft, np.abs(p - s))), 0.0010)
            sewn(p - s - 0.0055, q, on)
            sewn(p - s + 0.0055, q, on)
        for cx in (0.0, L):                                      # patches where it's pulled from
            a = np.abs(p - cx)
            e = a + q - 0.20
            over(on * (1 - ss(0, soft, e)), 0.0009)
            sewn(e / 1.414 + 0.006, (a - q) / 1.414, on * (e < 0.02))
            e = a * 0.9 + (SLANT - q) - 0.24
            over(on * (1 - ss(0, soft, e)), 0.0009)
            sewn(e / 1.345 + 0.006, a - (SLANT - q), on * (e < 0.02))
            eyelet(ou + (0.017 if cx == 0 else L - 0.017), ov + 0.019, on)
        r = np.hypot(p - L / 2, q)
        over(on * (1 - ss(0.10, 0.10 + soft, r)), 0.0009)
        sewn(r - 0.094, np.arctan2(q, p - L / 2) * 0.094, on)
        eyelet(ou + L / 2, ov + 0.019, on)
        # the marks of having been folded away, and the pull of the corners
        for c in (0.31, 0.62, 0.93, 1.24):
            d = q - c + 0.004 * creep
            H += on * 0.0013 * np.exp(-np.abs(d) / 0.006) * (0.6 + 0.4 * np.tanh(field(rng, 90, 20)))
        for c in (0.37, 1.10, 1.83):
            d = p - c + 0.004 * creep
            H -= on * 0.0012 * np.exp(-np.abs(d) / 0.006) * (0.6 + 0.4 * np.tanh(field(rng, 20, 90)))
        for cx, cy in ((0, 0), (L, 0), (0, SLANT), (L, SLANT), (L / 2, 0)):
            r, a = np.hypot(p - cx, q - cy), np.arctan2(q - cy, p - cx)
            H += on * 0.0016 * np.sin(a * 17 + 2.2 * creep) * ss(0.03, 0.12, r) * np.exp(-r / 0.16)
        tone += on * (0.07 * ss(0.7, SLANT, q) - 0.17 * np.exp(-q / 0.11) * (0.8 + 0.3 * creep))      # bleached above, splashed below
    for name in ("door", "back"):
        ou, ov = AT[name]
        p, q = X - ou, Y - ov
        w = HALF_W * (1 - q / TOP) + (LAP * np.minimum(1, (1 - q / TOP) * 5) if name == "door" else 0)
        edge = (w - p) * (TOP / SLANT)
        on = ((p > -0.03) & (edge > -0.03) & (q > -0.02) & (q < TOP + 0.03)).astype(np.float32)
        over(on * (1 - ss(0.022, 0.022 + soft, edge)), 0.0009)
        sewn(edge - 0.019, q, on)
        over(on * (1 - ss(0.030, 0.030 + soft, q)), 0.0010)
        sewn(q - 0.026, p, on)
        sewn(q - 0.005, p, on)
        if name == "door":
            over(on * (1 - ss(0.032, 0.032 + soft, p)), 0.0010)
            sewn(p - 0.028, q, on)
            sewn(p - 0.006, q, on)
            for c in (0.42, 0.80):                               # tape for the ties
                t = on * (1 - ss(0.011, 0.011 + soft, np.abs(q - c))) * (1 - ss(0.06, 0.06 + soft, p))
                over(t, 0.0012)
                trim = np.maximum(trim, t)
        else:
            over(on * (1 - ss(0.008, 0.008 + soft, np.abs(p))), 0.0010)
            sewn(p - 0.0055, q, on)
        for c in (0.31, 0.62, 0.93):
            H += on * 0.0012 * np.exp(-np.abs(q - c + 0.004 * creep) / 0.006) * (0.6 + 0.4 * np.tanh(field(rng, 60, 20)))
        tone += on * (0.06 * ss(0.6, TOP, q) - 0.17 * np.exp(-q / 0.11) * (0.8 + 0.3 * creep))

    # the weave itself: uneven yarn both ways, pulled into little waves
    H += 0.00006 * field(rng, 15, 0.7) + 0.00006 * field(rng, 0.7, 15) + 0.0011 * field(rng, 46, 46) + 0.0004 * field(rng, 13, 13)
    tone += 0.009 * field(rng, 15, 0.7) + 0.009 * field(rng, 0.7, 15) + 0.022 * field(rng, 90, 90) + 0.012 * field(rng, 8, 8)
    tone -= 0.05 * ss(1.2, 2.2, field(rng, 38, 38))              # an old water mark or two
    tone -= 0.06 * np.clip(thick - 0.4, 0, 1)

    gy, gx = np.gradient(H, m)
    n = np.dstack((-gx, -gy, np.ones_like(H)))
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    one = np.ones_like(H)
    data = np.dstack((n[..., 0] * 0.5 + 0.5, n[..., 1] * 0.5 + 0.5, np.clip(tone, 0, 1), one))
    marks = np.dstack((trim, brass, thick, one))
    if write:
        C.save_png(data, os.path.join(C.TEX_OUT, "tent_data.png"))
        C.save_png(marks, os.path.join(C.TEX_OUT, "tent_marks.png"))
    return data, marks


# ---------------------------------------------------------------- the kit: built from turned shapes and surfaces, coloured by vertex

class Part:
    def __init__(self, name):
        self.name, self.v, self.f, self.c, self.flat = name, [], [], [], []

    def add(self, verts, faces, color, flat=False):
        """color: one, or a function of (index, place)."""
        o = len(self.v)
        self.v += [tuple(p) for p in verts]
        self.c += [color(i, p) if callable(color) else color for i, p in enumerate(verts)]
        self.f += [tuple(i + o for i in f) for f in faces]
        self.flat += [flat] * len(faces)

    def lathe(self, prof, color, at=(0, 0, 0), sides=14, squash=(1, 1), wob=None, M=None):
        """prof: [(radius, height)] from the bottom up."""
        verts, faces = [], []
        for r, y in prof:
            for k in range(sides):
                a = TAU * k / sides
                p = Vector((math.cos(a) * r * squash[0], y, math.sin(a) * r * squash[1]))
                if wob:
                    p = wob(p)
                if M:
                    p = M @ p
                verts.append(p + Vector(at))
        n = len(prof)
        for i in range(n - 1):
            for k in range(sides):
                a, b = i * sides + k, i * sides + (k + 1) % sides
                faces.append((a, a + sides, b + sides, b))
        faces += [tuple(range(sides)), tuple(range((n - 1) * sides, n * sides))[::-1]]
        self.add(verts, faces, color)

    def surf(self, nu, nv, fn, color, closed=False, flip=False):
        verts = [Vector(fn(i / nu, j / nv)) for j in range(nv + 1) for i in range(nu + 1)]
        faces = []
        for j in range(nv):
            for i in range(nu):
                a = j * (nu + 1) + i
                f = (a, a + 1, a + nu + 2, a + nu + 1)
                faces.append(f[::-1] if flip else f)
        self.add(verts, faces, (lambda i, p: color((i % (nu + 1)) / nu, (i // (nu + 1)) / nv, p)) if callable(color) else color)

    def build(self, angle=40):
        me = bpy.data.meshes.new(self.name)
        me.from_pydata([g(v) for v in self.v], [], self.f)
        ca = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
        ca.data.foreach_set("color", np.array([(*c, 1.0) for c in self.c], np.float32).ravel())
        me.color_attributes.active_color = ca
        for p in me.polygons:
            p.use_smooth = True
        me.validate()
        me.set_sharp_from_angle(angle=math.radians(angle))
        ob = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(ob)
        print(f"{self.name}: {sum(len(p.vertices) - 2 for p in me.polygons)} triangles")
        return ob


ASH, ASH_DARK = (0.50, 0.335, 0.17), (0.33, 0.20, 0.095)
BRASS, IRON = (0.52, 0.34, 0.10), (0.10, 0.10, 0.11)
mix = lambda a, b, t: tuple(x + (y - x) * t for x, y in zip(a, b))  # noqa: E731


def grain(seed, long=(6, 1.2, 6), k=1.0):
    off = Vector((seed * 3.7, seed * 1.3, seed * 2.1))

    def c(_, p):
        n = noise.fractal(Vector((p[0] * 60 * long[0] / 6, p[1] * 5 * long[1], p[2] * 60 * long[2] / 6)) + off, 0.8, 2.0, 3)
        return mix(ASH, ASH_DARK, clamp(0.28 + 0.75 * n) * k)
    return c


def pole():
    """Ash, in two lengths that join in a brass sleeve; a spike at the top goes through the ridge's eyelet."""
    p = Part("pole")
    r = 0.0155
    ys = [0.0, 0.006, 0.02] + [0.02 + (0.56 - 0.02) * i / 8 for i in range(1, 9)]
    prof = [(r * 0.75, 0.0), (r * 1.02, 0.008)] + [(r * (1 + 0.04 * math.sin(y * 9)), y) for y in ys[2:]]
    p.lathe(prof, grain(1))
    p.lathe([(r * 0.98, 0.64)] + [(r * (0.99 + 0.03 * math.sin(y * 11)), y) for y in [0.66 + (TOP - 0.035 - 0.66) * i / 8 for i in range(9)]] + [(r * 0.7, TOP - 0.022)], grain(2))
    p.lathe([(r * 1.02, 0.55), (r * 1.18, 0.553), (r * 1.18, 0.558), (r * 1.12, 0.562), (r * 1.12, 0.65), (r * 1.2, 0.654), (r * 1.2, 0.66), (r * 1.0, 0.664)], lambda i, v: mix(BRASS, (0.3, 0.17, 0.05), 0.5 * abs(noise.noise(Vector(v) * 60))))
    p.lathe([(r * 1.0, TOP - 0.06), (r * 1.1, TOP - 0.058), (r * 1.1, TOP - 0.026), (r * 0.5, TOP - 0.020), (0.0042, TOP - 0.018), (0.004, TOP + 0.030), (0.0015, TOP + 0.036)], BRASS, sides=12)
    p.lathe([(r * 1.1, 0.0), (r * 1.13, 0.004), (r * 1.13, 0.03), (r * 1.0, 0.032)], IRON)
    return p.build()


def peg():
    """Split and carved from ash: flat, pointed below, a notch to one side for the loop, its head bruised by mallets. The ground is at y = 0 when it is home."""
    p = Part("peg")
    ys = [(-0.235, 0.08), (-0.215, 0.30), (-0.16, 0.66), (-0.10, 0.88), (-0.04, 1), (0.0, 1), (0.018, 1), (0.026, 1), (0.034, 1), (0.041, 1), (0.056, 1), (0.070, 0.97), (0.077, 0.78)]
    outline = [(1, 0.6), (0.8, 1), (0.0, 1.08), (-0.8, 1), (-1, 0.6), (-1, -0.6), (-0.8, -1), (0.0, -1.08), (0.8, -1), (1, -0.6)]
    wood = grain(5, (8, 3, 8))
    verts, faces, n = [], [], len(outline)
    for y, k in ys:
        for a, b in outline:
            x = a * 0.0185 * k
            if a > 0 and 0.020 < y < 0.040:                      # the notch, hooked downward
                x *= 0.18 if y < 0.030 else 0.42
            q = Vector((x, y, b * 0.0085 * (0.5 + 0.5 * k)))
            q *= 1 + 0.05 * noise.noise(Vector((x * 90, y * 30, b * 3)))
            q.y = y + (0.005 * noise.noise(Vector((a * 2.3, 3, b * 2.1))) if y > 0.065 else 0)
            verts.append(q)
    for i in range(len(ys) - 1):
        for k in range(n):
            faces.append((i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k))
    m = len(ys)
    faces += [tuple(range(n))[::-1], tuple(range((m - 1) * n, m * n))]
    p.add(verts, faces, lambda i, v: mix(wood(i, v), (0.60, 0.47, 0.30), 0.6 * smooth(0.062, 0.072, v[1])) if v[1] > -0.02 else mix(wood(i, v), (0.12, 0.075, 0.045), 0.6))
    return p.build(50)


def slider():
    """The tensioner on a guy line: a slip of wood the line runs through twice. Along y."""
    p = Part("slider")
    prof = [(0.004, -0.032), (0.0085, -0.029), (0.0095, -0.018), (0.0088, 0.0), (0.0095, 0.018), (0.0085, 0.029), (0.004, 0.032)]
    p.lathe(prof, grain(8, (6, 3, 6)), sides=10, squash=(1, 0.55))
    return p.build(50)


def floor():
    """The groundsheet: waxed cloth, hemmed, a little rucked. The game lays it over the ground."""
    p = Part("floor")
    w, l = HALF_W + 0.015, HALF_L + 0.015
    wax, worn = (0.052, 0.046, 0.034), (0.095, 0.082, 0.058)

    def at(u, v):
        x, z = (2 * u - 1) * w, (2 * v - 1) * l
        n = noise.fractal(Vector((x * 3.1, 0, z * 2.3)), 0.8, 2.0, 3)
        return (x, 0.012 + 0.006 * max(n, -0.6), z)

    def col(u, v, pt):
        e = min(u, 1 - u) * 2 * w, min(v, 1 - v) * 2 * l
        n = noise.fractal(Vector(pt) * 5, 0.8, 2.0, 4)
        c = mix(wax, worn, clamp(0.35 + 0.6 * n))
        return mix(c, (0.14, 0.11, 0.07), 0.6) if min(e) < 0.05 else c
    p.surf(26, 38, at, col, flip=True)
    return p.build(80)


def bed():
    """A quilted sleeping bag turned down at the head, a pillow, and a wool blanket folded over the foot. Head at -z."""
    p = Part("bed")
    Z0, Z1 = 0.90, -0.98                                         # foot, head
    quilt, lining, cream = (0.030, 0.052, 0.085), (0.36, 0.20, 0.10), (0.56, 0.49, 0.37)
    wide = lambda t: 0.235 + 0.075 * smooth(0.0, 0.55, t)        # noqa: E731  half width, foot to head

    def slab(t0, t1, y0, thick, color, nu=40, nv=90, puff=0.0, hang=0.0, grow=0.0, seed=0.0, quilted=True):
        """A soft layer from t0 to t1 (foot 0, head 1), bulging over its stitching. Its sides come round and under."""
        def at(u, v):
            t = t0 + (t1 - t0) * v
            end = min(v, 1 - v) * abs(t1 - t0) * abs(Z1 - Z0)
            round_ = math.sqrt(clamp(1 - (1 - min(end / 0.05, 1)) ** 2))
            a = (u - 0.5) * 2
            w = (wide(t) + grow) * (0.90 + 0.10 * round_)
            side = abs(a)
            x = math.copysign(min(side / 0.84, 1) ** 0.96, a) * w if side < 0.84 else math.copysign(1 + 0.05 * math.sin((side - 0.84) / 0.16 * math.pi), a) * w
            over = math.sqrt(clamp(1 - (min(side / 0.84, 1)) ** 3.2)) if side < 0.84 else 0
            z = Z0 + (Z1 - Z0) * t
            y = y0 + thick * (0.42 + 0.58 * over) * (0.25 + 0.75 * round_)
            if quilted:
                d = abs((z * 7.2 + 0.3) % 1 - 0.5) * 2               # 0 midway .. 1 on the stitching
                y -= puff * d ** 5 * (over * 0.9 + 0.1)
                dx = abs((x * 5.6 + 0.5) % 1 - 0.5) * 2
                y -= puff * 0.75 * (dx ** 6) * over
            y += (0.010 * noise.noise(Vector((x * 7, seed, z * 5))) + 0.004 * noise.noise(Vector((x * 23, seed, z * 19)))) * over
            if side >= 0.84:
                s = (side - 0.84) / 0.16
                y = y0 + (y - y0) * (1 - s) - hang * s
            return (x, y, z)
        p.surf(nu, nv, at, color, flip=False)

    def shade(base, seed, check=None):
        def c(u, v, q):
            n = noise.fractal(Vector((q[0] * 9, seed, q[2] * 9)), 0.8, 2.0, 3)
            col = mix(base, tuple(x * 0.72 for x in base), clamp(0.3 + 0.8 * n))
            if check:
                a = (q[0] * 13) % 1 < 0.36, (q[2] * 13) % 1 < 0.36
                col = mix(col, check, 0.42 * a[0] + 0.42 * a[1])
            e = min(u, 1 - u)
            return mix(tuple(x * 0.5 for x in col), col, smooth(0.0, 0.10, e))   # shade where it meets the ground
        return c

    slab(0.0, 1.0, 0.016, 0.055, shade(lining, 1, (0.10, 0.045, 0.03)), puff=0.004, seed=1, nu=24, nv=60)
    slab(-0.005, 0.74, 0.030, 0.105, shade(quilt, 2), puff=0.020, grow=0.012, seed=2, nu=34, nv=72)
    slab(0.60, 0.755, 0.088, 0.062, shade(lining, 3, (0.10, 0.045, 0.03)), puff=0.0, grow=0.018, seed=3, nu=34, nv=18, quilted=False)     # turned down

    def pillow(u, v):
        """A section (v) drawn across the bed (u), so that nothing comes to a point on top."""
        s, a = math.sin((u - 0.5) * math.pi), v * TAU
        pw = lambda x, e: math.copysign(abs(x) ** e, x)  # noqa: E731
        x, z = 0.235 * s * (1 - 0.05 * math.sin(a) ** 2), 0.145 * pw(math.cos(a), 0.62) * clamp(1 - abs(s) ** 9) ** 0.2
        y = 0.062 * pw(math.sin(a), 0.75) * clamp(1 - abs(s) ** 3) ** 0.6
        k = math.exp(-((x / 0.11) ** 2 + (z / 0.08) ** 2))
        y = y * (1 - 0.38 * k * (y > 0)) + 0.008 * noise.noise(Vector((x * 14, y * 4, z * 14))) * (y > 0)
        return (x + 0.012, 0.118 + y, -0.815 + z + 0.06 * x)
    p.surf(26, 28, pillow, shade(cream, 4))

    stripes = [(0.30, (0.20, 0.045, 0.030)), (0.42, (0.30, 0.19, 0.035)), (0.54, (0.030, 0.085, 0.065))]
    wool = (0.50, 0.45, 0.35)

    def blanket(k):
        """One fold: a flat loop of wool in section (v), drawn across the bed (u)."""
        def at(u, v):
            x = (2 * u - 1) * (0.245 - 0.004 * k)
            end = math.sqrt(clamp(1 - (1 - min(min(u, 1 - u) / 0.02, 1)) ** 2))
            a = v * TAU
            pw = lambda x, e: math.copysign(abs(x) ** e, x)  # noqa: E731
            z, y = (0.150 - 0.005 * k) * pw(math.cos(a), 0.30), 0.0135 * pw(math.sin(a), 0.55) * (0.1 + 0.9 * end)
            y += 0.006 * noise.noise(Vector((x * 8, k * 3, z * 8)))
            return (x, 0.130 + 0.0235 * k + y - 0.10 * max(0, abs(x) - 0.15) ** 1.2, 0.60 + z + 0.03 * x)
        return at

    def woolly(u, v, q):
        t = (q[0] + 0.25) / 0.5
        c = wool
        for s, col in stripes:
            if abs(t - s) < 0.045:
                c = col
        n = noise.fractal(Vector(q) * 40, 0.8, 2.0, 3)
        return mix(c, tuple(x * 0.7 for x in c), clamp(0.3 + 0.7 * n))
    for k in range(3):
        p.surf(44, 22, blanket(k), woolly, flip=True)
    return p.build(60)


# ---------------------------------------------------------------- pictures, to judge it by

def preview(cloth, kit, data, marks):
    out = os.environ.get("TENT_PREVIEW", C.ROOT)
    sc = C.cycles(48)
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = 1100, 800
    world = sc.world or bpy.data.worlds.new("w")
    sc.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.35, 0.48, 0.65, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.6
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy, sun.data.color, sun.data.angle = 4.0, (1, 0.9, 0.74), 0.01
    sun.rotation_euler = (math.radians(48), 0, math.radians(38))
    sc.collection.objects.link(sun)

    def image(a, name):
        im = C.float_image(name, TEX, TEX)
        im.pixels.foreach_set(a.astype(np.float32).ravel())
        return im
    mat = bpy.data.materials.new("cloth")
    n = C.Nodes(mat)
    bsdf, trans, add = n.new("ShaderNodeBsdfPrincipled"), n.new("ShaderNodeBsdfTranslucent"), n.new("ShaderNodeMixShader")
    td, tm = n.new("ShaderNodeTexImage"), n.new("ShaderNodeTexImage")
    td.image, tm.image = image(data, "d"), image(marks, "m")
    sd, sm = n.new("ShaderNodeSeparateColor"), n.new("ShaderNodeSeparateColor")
    n.link(td.outputs[0], sd.inputs[0])
    n.link(tm.outputs[0], sm.inputs[0])
    comb = n.new("ShaderNodeCombineColor")
    n.link(sd.outputs[0], comb.inputs[0])
    n.link(sd.outputs[1], comb.inputs[1])
    comb.inputs[2].default_value = 1
    nm = n.new("ShaderNodeNormalMap")
    n.link(comb.outputs[0], nm.inputs["Color"])
    dye = n.mix_color(sm.outputs[0], (0.60, 0.29, 0.045, 1), (0.6, 0.5, 0.35, 1))
    dye = n.mix_color(sm.outputs[1], dye, (*BRASS, 1))
    tint = n.new("ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY")
    tint.inputs[0].default_value = 1
    n.link(dye, tint.inputs[6])
    gray = n.new("ShaderNodeCombineColor")
    for k in range(3):
        n.link(sd.outputs[2], gray.inputs[k])
    n.link(gray.outputs[0], tint.inputs[7])
    for b in (bsdf, trans):
        n.link(tint.outputs[2], b.inputs[0])
        n.link(nm.outputs[0], b.inputs["Normal"])
    bsdf.inputs["Roughness"].default_value = 0.9
    n.feed(add.inputs[0], n.math("SUBTRACT", 0.34, n.mul(sm.outputs[2], 0.16)))
    n.link(bsdf.outputs[0], add.inputs[1])
    n.link(trans.outputs[0], add.inputs[2])
    n.link(add.outputs[0], n.out.inputs[0])
    for o in cloth:
        o.data.materials.append(mat)
    vc = bpy.data.materials.new("kit")
    n = C.Nodes(vc)
    b, a = n.new("ShaderNodeBsdfPrincipled"), n.new("ShaderNodeAttribute", attribute_name="Col")
    b.inputs["Roughness"].default_value = 0.75
    n.link(a.outputs[0], b.inputs[0])
    n.link(b.outputs[0], n.out.inputs[0])
    gm = bpy.data.materials.new("ground")
    n = C.Nodes(gm)
    b = n.new("ShaderNodeBsdfPrincipled")
    b.inputs[0].default_value = (0.10, 0.14, 0.05, 1)
    n.link(b.outputs[0], n.out.inputs[0])
    bpy.ops.mesh.primitive_plane_add(size=30)
    bpy.context.object.data.materials.append(gm)
    for o in kit.values():
        o.data.materials.append(vc)

    def put(o, at, tilt=0.0, turn=0.0):
        c = o.copy()
        c.matrix_world = Matrix.Translation(g(at)) @ Matrix.Rotation(turn, 4, "Z") @ Matrix.Rotation(tilt, 4, "X")
        sc.collection.objects.link(c)
    for z in (HALF_L, -HALF_L):
        put(kit["pole"], (0, 0, z - 0.02 * z))
    for x, z in ((0.83, 1.18), (-0.83, 1.18), (0.83, -1.18), (-0.83, -1.18), (0.86, 0), (-0.86, 0)):
        put(kit["peg"], (x, 0, z))
    for n_ in ("pole", "peg", "slider"):
        kit[n_].location = (0, 0, -50)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam

    def shot(name, frm, to, lens=35, hide=()):
        for o in cloth:
            o.hide_render = o.name in hide
        cam.location = g(frm)
        cam.rotation_euler = (g(to) - g(frm)).to_track_quat("-Z", "Y").to_euler()
        cam.data.lens, cam.data.clip_start = lens, 0.02
        sc.render.filepath = os.path.join(out, name + ".png")
        bpy.ops.render.render(write_still=True)
        print("wrote", sc.render.filepath)
    if os.environ.get("TENT_SHOTS") == "kit":
        shot_ = shot
        shot = lambda name, *a: shot_(name, *a) if name in ("tent_bed", "tent_kit", "tent_close") else None  # noqa: E731
    shot("tent_out", (2.6, 1.5, 3.0), (0, 0.5, 0))
    shot("tent_close", (1.25, 0.65, 1.55), (0.45, 0.28, 0.75), 45)
    shot("tent_bed", (1.35, 1.35, 1.9), (0, 0.1, -0.05), 35, ("doorL", "doorR", "roofR", "roofL"))
    shot("tent_in", (-0.06, 0.8, -0.5), (0.0, 0.45, 1.0), 20)
    for n_, at in (("pole", (0, 0, 0)), ("peg", (0.12, 0.24, 0)), ("slider", (0.2, 0.04, 0))):
        kit[n_].location = g(Vector(at) + Vector((0, 20, 0)))
    shot("tent_kit", (0.35, 20.35, 0.75), (0.1, 20.13, 0), 50)


if __name__ == "__main__":
    C.reset()
    only = "preview" in sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else False
    cloth = [roof(-1), roof(1), back(), door(-1), door(1)]
    kit = {o.name: o for o in (pole(), peg(), slider(), floor(), bed())}
    print("points of cloth:", sum(len(o.data.vertices) for o in cloth))
    data, marks = canvas_textures(not only)
    if not only:
        C.export_glb(os.path.join(C.MODEL_OUT, "tent_canvas.glb"), cloth, colors=False)
        C.export_glb(os.path.join(C.MODEL_OUT, "tent_kit.glb"), list(kit.values()))
        with open(os.path.join(C.MODEL_OUT, "tent.json"), "w") as f:
            json.dump({"halfW": HALF_W, "halfL": HALF_L, "top": TOP, "slant": round(SLANT, 5), "lap": LAP}, f)
        print("wrote tent.json")
    else:
        preview(cloth, kit, data, marks)
