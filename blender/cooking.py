"""Fish cooking by the campfire: each on a sharpened stick, in helpings that come away down to the bones; and a helping in the hand.

    blender -b --factory-startup -P blender/cooking.py
    blender -b --factory-startup -P blender/cooking.py -- preview       pictures only, in $COOKING_PREVIEW

Writes assets/models/cooking.glb
  each fish          the stick, its foot going into the ground at the origin, +Y up along it (three.js axes), the fire toward -Z;
                     on it the fish of blender/fishing.py, nose up, its middle HOLD m along
  piece              a helping, in the fist at the origin, sticking up out of it (+Y)
  handE              the hand that holds it, and its sleeve

Colored in the vertices (COLOR_0), as a raw fish is; the game browns and chars them (render/cookingView.js). What each point is,
is in its UV:  u  = what it's made of (WOOD, SKIN, FLESH, BONE) * 8 + which helping it goes with (1..4 from the head; 0 stays)
               v  = 1 - how soon it browns, 0..1
and COLOR_0's alpha is 1 less how far it's in one of the cuts scored in the flanks, which open as it cooks.
"""
import math
import os
import random
import sys

import bpy
from mathutils import Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402
import fishing as F  # noqa: E402
from snags import CUFF, SKIN as HAND, SLEEVE, tube  # noqa: E402
from trees import MB, ortho_camera, render_to  # noqa: E402

TAU = math.tau
WOOD, SKIN, FLESH, BONE = 0, 1, 2, 3
HOLD = 0.70                            # m up the stick that the middle of the fish is
SIZE = {"cutthroat": 0.46, "dolly": 0.49, "steelhead": 0.57, "rockfish": 0.42, "lingcod": 0.57, "halibut": 0.52, "char": 0.43}      # m long
ROWS, SIDES = 84, 36
CUTS = (0.205, 0.37, 0.53, 0.69, 0.86)         # along it, nose to tail: the head, four helpings, the tail
SCORES = (0.30, 0.45, 0.61)
MEAT = {"cutthroat": (0.74, 0.36, 0.20), "dolly": (0.78, 0.47, 0.30), "steelhead": (0.80, 0.33, 0.17), "rockfish": (0.82, 0.74, 0.60), "lingcod": (0.74, 0.76, 0.66), "halibut": (0.84, 0.79, 0.68), "char": (0.84, 0.60, 0.47)}      # (the sea's are white fish)
lerp, clamp, smooth, mix = F.lerp, F.clamp, F.smooth, F.mix


def code(what, helping=0):
    return what * 8 + helping


class Made(MB):
    """An MB whose points say what they are."""

    def point(self, p, n, color, what, helping=0, soon=0.5, cut=0.0):
        return self.vert(p, (code(what, helping), soon), (*color, 1 - cut), n)


def dress(mb, first, what, helping=0, soon=0.5):
    """Say what the points from `first` on are, for those made by helpers that don't."""
    for i in range(first, len(mb.v)):
        mb.uv[i] = (code(what, helping), soon)
        mb.col[i] = (*mb.col[i][:3], 1.0)


def stick(mb):
    """A green stick, peeled and whittled to a point at the top, its foot in the ground."""
    pts, rad, col = [], [], []
    for i in range(23):
        z = lerp(-0.12, 0.985, i / 22)
        w = noise.noise_vector(Vector((z * 2.1, 4.7, 1.3))) * 0.013 * smooth(0.0, 0.3, z) * (1 - smooth(0.36, 0.5, z))
        knot = 0.0016 * max(noise.noise(Vector((z * 13, 2.2, 0.7))), 0)
        pts.append(Vector((w.x, w.y, z)))
        rad.append(lerp(0.0100, 0.0066, clamp(z)) + knot)
        bark = mix((0.13, 0.085, 0.05), (0.21, 0.145, 0.09), 0.5 + noise.noise(Vector((z * 19, 0, 0))))
        col.append(bark if z < 0.42 else mix((0.55, 0.40, 0.22), (0.44, 0.30, 0.15), 0.5 + 0.8 * noise.noise(Vector((z * 11, 3, 0)))))
    first = len(mb.v)
    tube(mb, pts, rad, 8, lambda i: col[i], cap=False)
    # the point: cut with a few strokes of a knife, so in flats
    top, tip = pts[-1], pts[-1] + Vector((0.001, 0.0005, 0.055))
    for k in range(5):
        a, b = [TAU * (k + j) / 5 for j in (0, 1)]
        p, q = [top + Vector((math.cos(t), math.sin(t), 0)) * rad[-1] * 1.04 for t in (a, b)]
        n = (q - p).cross(tip - p).normalized()
        c = mix((0.60, 0.45, 0.26), (0.50, 0.35, 0.18), k % 2)
        mb.face(*(mb.vert(v, (0, 0), c, n) for v in (p, q, tip)))
    dress(mb, first, WOOD, 0, 0.5)


def supper(kind, mat):
    """The fish of fishing.py cut up: each part's skin, the flesh where it's cut, the bones within, and the stick."""
    raw = F.fish(kind, mat, ROWS, SIDES)
    me, S, L = raw.data, SIZE[kind], F.LOOKS[kind]
    me.calc_loop_triangles()
    P = [v.co.copy() for v in me.vertices]
    N, K = [None] * len(P), [None] * len(P)
    paint = me.color_attributes["Col"].data
    for loop in me.loops:
        N[loop.vertex_index] = Vector(me.corner_normals[loop.index].vector)
        K[loop.vertex_index] = tuple(paint[loop.index].color)[:3]
    body = (ROWS + 1) * SIDES
    along = lambda p: (0.5 - p.y) / F.ROOT  # noqa: E731
    row_at = [(i / ROWS) ** 1.12 for i in range(ROWS + 1)]
    cuts = [min(range(ROWS + 1), key=lambda i, c=c: abs(row_at[i] - c)) for c in CUTS]
    for row in cuts:                                          # torn, not sawn
        for k in range(SIDES):
            p = P[row * SIDES + k]
            p.y += 0.0085 * clamp(1.8 * noise.noise(Vector((p.x * 42, p.z * 42, row * 1.7))), -1, 1)
    part = lambda row: 0 if row < cuts[0] or row >= cuts[4] else 1 + max(k for k in range(4) if cuts[k] <= row)  # noqa: E731
    # onto the stick: nose up it, one flank to the fire (a halibut's white one)
    q = -1 if kind == "halibut" else 1
    put = lambda p: Vector((p.z * q, p.x * q, p.y)) * S + Vector((0, 0, HOLD))  # noqa: E731
    way = lambda n: Vector((n.z * q, n.x * q, n.y))  # noqa: E731

    # fins, eyes: each goes whole with the helping its middle is in
    home = {}
    links = {}
    for f in me.polygons:
        vs = list(f.vertices)
        if min(vs) >= body:
            for v in vs:
                links.setdefault(v, set()).update(vs)
    for v in links:
        if v in home:
            continue
        group, todo = set(), [v]
        while todo:
            w = todo.pop()
            if w not in group:
                group.add(w)
                todo += links[w] - group
        t = along(sum((P[w] for w in group), Vector()) / len(group))
        for w in group:
            home[w] = 0 if t < CUTS[0] or t > 0.90 else 1 + max(k for k in range(4) if CUTS[k] <= t)

    mb = Made()
    new = {}

    def skin(v, helping):
        if (v, helping) not in new:
            p, t = P[v], along(P[v])
            soon = clamp(0.5 + 0.55 * noise.noise(p * 11) + 0.35 * noise.noise(p * 34))
            up = 0.0
            if v < body:
                hi, lo, _ = F.girth(clamp(t), kind)
                up = p.z / (hi if p.z > 0 else lo)
                soon = clamp(soon + 0.20 * abs(up) ** 3 + 0.25 * smooth(0.8, 1.0, t) - 0.10)
            else:
                soon = clamp(0.75 + 0.3 * soon)               # thin things first: fins crisp and blacken
            cut = 0.0
            if v < body and helping:
                for s in SCORES:
                    cut = max(cut, math.exp(-((t - s - 0.055 * up) / 0.0085) ** 2) * smooth(-0.75, -0.55, up) * smooth(0.62, 0.42, up))
            q = p - N[v] * 0.007 * cut
            new[v, helping] = mb.point(put(q), way(N[v]), K[v], SKIN, helping, soon, cut)
        return new[v, helping]

    for f in me.polygons:
        vs = list(f.vertices)
        if min(vs) >= body:
            helping = home[vs[0]]
        elif len(vs) > 4:
            helping = 0                                       # the ends of the nose and the tail
        else:
            helping = part(min(v // SIDES for v in vs))
        mb.face(*(skin(v, helping) for v in vs))

    # the flesh, where one part comes away from the next: flakes, a little ragged
    meat = MEAT[kind]
    for j, row in enumerate(cuts):
        ring = [P[row * SIDES + k] for k in range(SIDES)]
        mid = Vector((0, ring[0].y, sum(p.z for p in ring) / SIDES))
        for helping, face in ((j, -1), (j + 1 if j < 4 else 0, 1)):          # the end of the part before, facing the tail; and the start of the next
            rows = []
            for r in (1.0, 0.97, 0.72, 0.42, 0.12):
                line = []
                for k in range(SIDES):
                    p = mid.lerp(ring[k], r)
                    flake = noise.noise(Vector((p.x * 60, p.z * 38, j * 3.1 + face))) + 0.6 * math.sin(r * 21 + 3 * noise.noise(p * 30))
                    p = p + Vector((0, face * (0.011 * flake * (r < 0.99) - 0.010 * (r < 0.99)), 0))
                    c = mix(tuple(v * 0.62 for v in meat), mix(meat, (0.90, 0.74, 0.56), 0.35), 0.55 + 0.45 * flake)
                    if r > 0.9:
                        c = mix(c, (0.30, 0.17, 0.09), 0.5)
                    n = Vector((0.5 * noise.noise(p * 50), face, 0.5 * noise.noise(p * 50 + Vector((9, 0, 0))))).normalized()
                    line.append(mb.point(put(p), way(n), c, FLESH, helping, 0.25 + 0.6 * (r > 0.9)))
                rows.append(line)
            for a, b in zip(rows, rows[1:]):
                for k in range(SIDES):
                    n = (k + 1) % SIDES
                    mb.face(*((a[k], a[n], b[n], b[k]) if face > 0 else (b[k], b[n], a[n], a[k])))
            mb.face(*(rows[-1] if face > 0 else reversed(rows[-1])))

    # the bones: the back, a rib to each side all down the belly, and the spines above and below
    bone = (0.72, 0.62, 0.45)
    first = len(mb.v)
    y = lambda t: 0.5 - t * F.ROOT  # noqa: E731
    back = 0.036                                              # the back runs a little above the middle, beside the stick
    ts = [lerp(0.16, 0.91, i / 30) for i in range(31)]
    limb = lambda pts, rad, sides=5: tube(mb, [put(p) for p in pts], rad, sides, lambda _: bone, cap=False)  # noqa: E731
    limb([Vector((0, y(t), back * (1 - smooth(0.7, 0.95, t)))) for t in ts], [S * lerp(0.0105, 0.0060, i / 30) * (1.22 if i % 2 else 0.86) for i in range(31)], 7)
    rnd = random.Random(5)
    for i in range(13):
        t = lerp(0.215, 0.60, i / 12)
        hi, lo, w = F.girth(t, kind)
        for s in (1, -1):
            pts = []
            for k in range(6):
                a = lerp(0.10, 0.93, k / 5) * math.pi * 0.80 * rnd.uniform(0.97, 1.03)
                pts.append(Vector((s * w * 0.72 * math.sin(a), y(t + 0.055 * k / 5), back * 0.8 + (back + lo * 0.80) * 0.5 * (math.cos(a) - 1))))
            limb(pts, [S * lerp(0.0048, 0.0022, k / 5) for k in range(6)], 4)
    for i in range(22):
        t = lerp(0.21, 0.86, i / 21)
        hi, lo, _ = F.girth(t, kind)
        a = Vector((0, y(t), back * (1 - smooth(0.7, 0.95, t))))
        limb([a, Vector((0, y(t + 0.035), hi * 0.80))], [S * 0.0042, S * 0.0018], 4)
        if t > 0.60:
            limb([a, Vector((0, y(t + 0.035), -lo * 0.80))], [S * 0.0042, S * 0.0018], 4)
    dress(mb, first, BONE, 0, 0.35)
    stick(mb)
    bpy.data.objects.remove(raw)
    ob = mb.build(kind, mat, custom_normals=True)
    print(kind, sum(len(f) - 2 for f in mb.f), "triangles")
    return ob


def piece(mat):
    """A helping: flakes of flesh with a strip of crisp skin down the side away from you, to be gone in three bites from the top."""
    mb, sides = Made(), 22
    lo, hi, bites = -0.030, 0.092, (0.092, 0.066, 0.036, -0.030)
    meat = (0.76, 0.43, 0.26)

    def ring(z, helping, r=1.0, dip=0.0, face=0):
        out = []
        t = (z - lo) / (hi - lo)
        w = 0.0245 * (1 - 0.80 * smooth(0.72, 1.03, t) ** 2) * (0.80 + 0.20 * smooth(0, 0.35, t))
        for k in range(sides):
            a = TAU * k / sides
            c, s = math.cos(a), math.sin(a)
            lump = 1 + 0.10 * noise.noise(Vector((c * 1.6, s * 1.6, z * 46))) + 0.035 * math.sin(z * 520 + 3 * c)       # flakes, lying across it
            p = Vector((c * w * 1.10 * lump * r, s * w * 0.72 * lump * r, z - dip * (1 - r * r) + 0.004 * r * noise.noise(Vector((c * 3, s * 3, z * 70)))))
            crisp = smooth(0.35, 0.62, s) * (r > 0.85)
            f = 0.5 + 0.5 * math.sin(z * 520 + 3 * c)
            col = mix(mix(tuple(v * 0.70 for v in meat), (0.90, 0.72, 0.52), 0.30 + 0.45 * f), (0.40, 0.27, 0.10), crisp)
            n = Vector((c * 0.72, s * 1.10, 0.0)) if not face else Vector((c * r * 0.5, s * r * 0.5, face))
            out.append(mb.point(p, n.normalized(), col, SKIN if crisp > 0.5 and not face else FLESH, helping, 0.3 + 0.6 * crisp))
        return out

    def join(a, b):
        for k in range(sides):
            n = (k + 1) % sides
            mb.face(a[k], a[n], b[n], b[k])

    for b in range(3):
        top, low = bites[b], bites[b + 1]
        rows = [ring(lerp(low, top, i / 5), b + 1) for i in range(6)]
        for p, q in zip(rows, rows[1:]):
            join(p, q)
        # the top of it: rounded for the first, hollowed by teeth for the rest
        caps = [ring(top, b + 1, r, 0.0 if b == 0 else 0.013, 1) for r in (1.0, 0.75, 0.45, 0.15)]
        if b == 0:
            for row, r in zip(caps, (1.0, 0.75, 0.45, 0.15)):
                for v in row:
                    x, y, z = mb.v[v]
                    mb.v[v] = (x, y, z + 0.006 * (1 - r * r))
        for p, q in zip(caps, caps[1:]):
            join(p, q)
        mb.face(*caps[-1])
        if b == 2:
            foot = ring(low, b + 1, 1.0, 0, -1)
            mb.face(*reversed(foot))
    return mb.build("piece", mat, custom_normals=True)


def hand(mat):
    """The hand round it: the fingers across the far side, the thumb up along the near one."""
    mb = MB()

    def blob(c, r, squash=(1, 1, 1), turn=0.0):
        rows, co, si = [], math.cos(turn), math.sin(turn)
        spin = lambda v: Vector((v[0] * co - v[2] * si, v[1], v[0] * si + v[2] * co))  # noqa: E731
        for i in range(8):
            p = math.pi * i / 7
            row = []
            for k in range(12):
                a = TAU * k / 12
                n = Vector((math.sin(p) * math.cos(a), math.sin(p) * math.sin(a), math.cos(p)))
                row.append(mb.vert(Vector(c) + spin([n[j] * squash[j] for j in range(3)]) * r, (0, 0), HAND, spin([n[j] / squash[j] for j in range(3)]).normalized()))
            rows.append(row)
        for a, b in zip(rows, rows[1:]):
            for k in range(12):
                mb.face(a[k], b[k], b[(k + 1) % 12], a[(k + 1) % 12])

    for k in range(4):                                         # the fingers, curling round from the right
        z = 0.022 - k * 0.0205
        blob((-0.004 - 0.001 * k, 0.0225 - 0.002 * k, z), 0.0138, (1.95, 0.95, 0.80), 0.10)
        blob((-0.027, 0.006 - 0.001 * k, z + 0.002), 0.0118, (0.90, 1.25, 0.82))
    blob((0.022, -0.004, -0.012), 0.036, (0.72, 0.86, 1.15))
    blob((0.012, -0.022, 0.010), 0.0165, (1.05, 0.90, 1.55), 0.55)
    blob((-0.001, -0.0225, 0.036), 0.0125, (1.0, 0.85, 1.75), 0.35)
    wrist, d = Vector((0.026, -0.014, -0.040)), Vector((0.3, -0.35, -0.9)).normalized()
    pts = [wrist - d * 0.012, wrist + d * 0.05, wrist + d * 0.052, wrist + d * 0.085, wrist + d * 0.09, wrist + d * 0.6]
    rad, col = [0.026, 0.028, 0.038, 0.04, 0.037, 0.058], [HAND, HAND, CUFF, CUFF, SLEEVE, SLEEVE]
    tube(mb, pts, rad, 14, lambda i: col[i], cap=False)
    return mb.build("handE", mat, custom_normals=True)


# ---------------------------------------------------------------- pictures

def without(ob, helpings):
    """A copy of it with those helpings gone."""
    o = bpy.data.objects.new(ob.name + "_eaten", ob.data.copy())
    bpy.context.scene.collection.objects.link(o)
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(o.data)
    uv = bm.loops.layers.uv.active
    gone = [f for f in bm.faces if round(f.loops[0][uv].uv.x) % 8 in helpings]
    bmesh.ops.delete(bm, geom=gone, context="FACES")
    bm.to_mesh(o.data)
    return o


def preview(made, folder):
    C.cycles(24)
    obs = [made["cutthroat"], without(made["cutthroat"], (1, 2)), without(made["cutthroat"], (1, 2, 3, 4)), made["dolly"], without(made["dolly"], (1,))]
    if os.environ.get("COOKING_SEA"):
        obs = [made["rockfish"], made["lingcod"], without(made["lingcod"], (1, 2)), made["halibut"], without(made["halibut"], (2,))]
    F.lit(list(made.values()) + obs)
    for k, o in enumerate(obs):
        o.location.x = 0.27 * (k - 2)
    for o in made.values():
        o.hide_render = o not in obs
    ortho_camera((0, -6, 0.45), (math.pi / 2, 0, 0), 1.45, 1300, 1050)
    render_to(os.path.join(folder, "supper.png"))
    for o in obs:
        o.hide_render = True
    eaten = [made["piece"], without(made["piece"], (1,)), without(made["piece"], (1, 2)), without(made["piece"], (1, 2, 3))]
    hands = [made["handE"]] + [bpy.data.objects.new(f"h{k}", made["handE"].data) for k in range(3)]
    F.lit(eaten)
    for k, (o, h_) in enumerate(zip(eaten, hands)):
        if k:
            bpy.context.scene.collection.objects.link(h_)
        o.hide_render = h_.hide_render = False
        o.location.x = h_.location.x = 0.16 * (k - 1.5)
    ortho_camera((0, -6, 2.6), (math.pi / 2 - 0.40, 0, 0), 0.68, 1300, 560)
    render_to(os.path.join(folder, "hand.png"))


if __name__ == "__main__":
    C.reset()
    paint = bpy.data.materials.new("cooking")
    made = {o.name: o for o in (*(supper(k, paint) for k in SIZE), piece(paint), hand(paint))}
    if "preview" in sys.argv:
        preview(made, os.environ["COOKING_PREVIEW"])
        sys.exit()
    C.export_glb(os.path.join(C.MODEL_OUT, "cooking.glb"), list(made.values()))
