"""The caves: every piece of cave_kit.py as a mesh, its colors, its occlusion, and where one can stand in it.

    blender -b --factory-startup -P blender/caves.py -- OUT.raw [--only mouth0,hall0] [--res 0.2]
    node tools/packCaves.mjs OUT.raw

The second writes assets/models/caves.bin. For each piece there is its mesh, its cells and openings, and a walk grid: where
the air is, column by column, every half meter. Run tools/checkCaves.mjs after any change.
"""
import os, sys, json, base64, time, zlib
import numpy as np
import bpy
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
import cave_kit as K

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
arg = lambda k, d=None: argv[argv.index(k) + 1] if k in argv else d
RES = float(arg('--res', 0.2))          # 0.2: every piece samples the same lattice (cells 8 m, levels 3 m, OVER 0.2), so pieces meet vertex for vertex
bpy.ops.wm.read_factory_settings(use_empty=True)


def sample(pc, P, chunk=400000):
    return np.concatenate([pc.field(P[i:i + chunk]) for i in range(0, len(P), chunk)]) if len(P) else np.zeros(0)


# ------------------------------------------------------------------ surface nets
CORNERS = np.array([(i, j, k) for k in (0, 1) for j in (0, 1) for i in (0, 1)])
EDGES = [(a, b) for a in range(8) for b in range(a + 1, 8) if np.abs(CORNERS[a] - CORNERS[b]).sum() == 1]


def nets(F, lo, h):
    nx, ny, nz = F.shape
    air = F < 0
    code = np.zeros((nx - 1, ny - 1, nz - 1), np.uint16)
    for b, (i, j, k) in enumerate(CORNERS):
        code |= air[i:nx - 1 + i, j:ny - 1 + j, k:nz - 1 + k].astype(np.uint16) << b
    act = (code != 0) & (code != 255)
    cells = np.argwhere(act)
    idx = np.full(act.shape, -1, np.int64); idx[act] = np.arange(len(cells))
    acc = np.zeros((len(cells), 3)); cnt = np.zeros(len(cells))
    for a, b in EDGES:
        pa, pb = cells + CORNERS[a], cells + CORNERS[b]
        fa, fb = F[pa[:, 0], pa[:, 1], pa[:, 2]], F[pb[:, 0], pb[:, 1], pb[:, 2]]
        m = (fa < 0) != (fb < 0)
        t = (fa / np.where(m, fa - fb, 1))[:, None]
        acc[m] += (pa + (pb - pa) * t)[m]; cnt[m] += 1
    V = lo + acc / np.maximum(cnt, 1)[:, None] * h
    quads = []
    for ax in range(3):
        e = np.zeros(3, int); e[ax] = 1
        o1, o2 = [d for d in range(3) if d != ax]
        sl0 = [slice(1, -1)] * 3; sl0[ax] = slice(0, -1)
        sl1 = [slice(1, -1)] * 3; sl1[ax] = slice(1, None)
        diff = air[tuple(sl0)] != air[tuple(sl1)]
        pts = np.argwhere(diff)
        pts[:, o1] += 1; pts[:, o2] += 1
        far_air = air[pts[:, 0] + e[0], pts[:, 1] + e[1], pts[:, 2] + e[2]]
        def c(d1, d2):
            q = pts.copy(); q[:, o1] -= d1; q[:, o2] -= d2
            return idx[q[:, 0], q[:, 1], q[:, 2]]
        Q = np.stack([c(1, 1), c(0, 1), c(0, 0), c(1, 0)], 1)
        n = np.cross(V[Q[:, 1]] - V[Q[:, 0]], V[Q[:, 2]] - V[Q[:, 0]])
        want = np.where(far_air, 1.0, -1.0)        # the normal points into the air
        flip = n[:, ax] * want < 0
        Q[flip] = Q[flip][:, ::-1]
        quads.append(Q)
    Q = np.concatenate(quads)
    T = np.concatenate([Q[:, [0, 1, 2]], Q[:, [0, 2, 3]]])
    return V, T


def grad(pc, P, e=0.04):
    g = np.zeros_like(P)
    for d in range(3):
        o = np.zeros(3); o[d] = e
        g[:, d] = (sample(pc, P + o) - sample(pc, P - o)) / (2 * e)
    return g


# ------------------------------------------------------------------ colour
def srgb(*c):
    c = np.asarray(c, float) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


STONE, FLOW, MUD, WET, MOSS = srgb(146, 134, 114), srgb(208, 194, 164), srgb(92, 76, 58), srgb(58, 50, 42), srgb(86, 92, 52)


def paint(pc, P, N):
    n = pc.noise
    fd = pc.fade(P)
    y = P[:, 1]
    k = 0.5 + 0.5 * np.clip(n(P * np.array([0.9, 0.12, 0.9]) + 9) * 1.6, -1, 1) * fd                          # patches
    band = 0.93 + 0.08 * np.sin(y * 7.5 + 2.0 * n(P * 0.3) * fd) + 0.05 * np.sin(y * 19.0)                    # beds of the rock
    C = STONE[None] * band[:, None] * (0.85 + 0.3 * k[:, None])
    flow = smooth_np(0.25, 0.6, n(P * 0.35 + 3) * fd) * smooth_np(0.5, 0.0, np.abs(N[:, 1]))                    # flowstone down the walls
    C = C * (1 - flow[:, None]) + FLOW[None] * flow[:, None]
    up = smooth_np(0.55, 0.85, N[:, 1])                                                                          # floors: clay and grit
    C = C * (1 - up[:, None] * 0.75) + MUD[None] * (up[:, None] * 0.75) * (0.8 + 0.4 * k[:, None])
    low = smooth_np(0.9, 0.0, y - floor_below(pc, P)) * (1 - up)                                                  # damp at the foot of the walls
    C = C * (1 - 0.5 * low[:, None]) + WET[None] * 0.5 * low[:, None]
    lv = pc.extra.get('water')
    if lv is not None:                                                                                            # under the water dark and slick; a pale rim of calcite at its edge
        under = smooth_np(lv + 0.04, lv - 0.35, y)
        C = C * (1 - 0.55 * under[:, None]) + WET[None] * 0.55 * under[:, None]
        rim = smooth_np(lv + 0.22, lv + 0.04, y) * smooth_np(lv - 0.06, lv + 0.02, y)
        C = C * (1 - 0.45 * rim[:, None]) + FLOW[None] * 0.45 * rim[:, None]
    if pc.kind == 'mouth':                                                                                        # green where the day reaches
        day = smooth_np(-2.0, -6.5, P[:, 0]) * smooth_np(-0.2, 0.6, N[:, 1] + 0.3 * n(P * 0.8))
        C = C * (1 - 0.6 * day[:, None]) + MOSS[None] * 0.6 * day[:, None]
    return np.clip(C, 0, 1)


def smooth_np(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def floor_below(pc, P, step=0.15, reach=2.4):
    """How high the floor is under each point (the first rock met going down), within reach."""
    fy = P[:, 1] - reach
    hit = np.zeros(len(P), bool)
    for s in np.arange(step, reach + 1e-6, step):
        Q = P.copy(); Q[:, 1] -= s
        rock = sample(pc, Q) > 0
        new = rock & ~hit
        fy[new] = Q[new, 1]; hit |= rock
    return fy


def occlusion(pc, P, N):
    occ = np.ones(len(P)); near = np.ones(len(P))
    for h in (0.35, 1.0, 2.2):
        k = np.clip(0.35 + 0.65 * (-sample(pc, P + N * h)) / h, 0.2, 1) ** 0.75
        occ *= k
        if h < 0.5: near *= k
    if pc.portals:              # at the openings only what is close counts: the same in every piece that meets there
        _, b = pc.canon(P)
        occ = near * (1 - b) + occ * b
    return occ


# ------------------------------------------------------------------ where one can stand
def walk(pc, step=0.5, dy=0.05):
    lo, hi = pc.bounds()
    xs = np.arange(lo[0] + step / 2, hi[0], step); zs = np.arange(lo[2] + step / 2, hi[2], step); ys = np.arange(lo[1], hi[1] + 1e-6, dy)
    X, Z = np.meshgrid(xs, zs, indexing='ij')
    cols = np.column_stack([X.ravel(), Z.ravel()])
    out = np.zeros((len(cols), 4), np.int16)
    B = 4000
    for s0 in range(0, len(cols), B):
        c = cols[s0:s0 + B]
        P = np.column_stack([np.repeat(c[:, 0], len(ys)), np.tile(ys, len(c)), np.repeat(c[:, 1], len(ys))])
        air = (sample(pc, P) < 0).reshape(len(c), len(ys))
        for q in range(len(c)):
            a = air[q]
            runs = []
            j = 0
            while j < len(ys):
                if a[j]:
                    s = j
                    while j < len(ys) and a[j]: j += 1
                    if (j - s) * dy >= 0.6: runs.append((s, j - 1))
                else: j += 1
            row = [-32768, -32768, -32768, -32768]
            for r, (s, e) in enumerate(runs[-2:]):          # the two highest
                row[r * 2] = -32767 if s == 0 else int(round(ys[s] * 100))
                row[r * 2 + 1] = 32767 if e == len(ys) - 1 else int(round(ys[e] * 100))
            out[s0 + q] = row
    return {'x0': round(float(lo[0] + step / 2), 3), 'z0': round(float(lo[2] + step / 2), 3), 'nx': len(xs), 'nz': len(zs), 'step': step,
            'data': base64.b64encode(out.astype('<i2').tobytes()).decode()}


RINGS = {}


def rims(pc, V, keep=False):
    """The vertices on each opening's outer edge (the plane OVER past it): they must survive simplifying, and be the same
    ring at every opening of every piece (across the arch made symmetric, in mm)."""
    out = []
    for p in pc.portals:
        o, d, a = K.portal_frame(p)
        q = V - o; w = q @ d
        sel = (w > K.OVER - 0.2 + 1e-3) & (np.abs(q @ a) < 3.6) & (q[:, 1] > -0.6) & (q[:, 1] < 4.4) & (K.arch(np.abs(q @ a), q[:, 1]) < 0.4)   # the outermost layer of the lattice's cubes, on this arch (not the rock round it)
        out.append(int(sel.sum()))
        if keep:
            ring = frozenset((int(round(abs(x) * 1000)), int(round(y * 1000))) for x, y in zip(q[sel] @ a, q[sel][:, 1]))
            RINGS.setdefault(ring, []).append(f'{pc.name}:{p[3]}')
    return out


# ------------------------------------------------------------------ build
def to_blender(P):          # game (x, y up, z south) -> Blender (x, y north, z up)
    return np.column_stack([P[:, 0], -P[:, 2], P[:, 1]])


def from_blender(P):
    return np.column_stack([P[:, 0], P[:, 2], -P[:, 1]])


col = bpy.data.collections.new('Caves'); bpy.context.scene.collection.children.link(col)
mat = bpy.data.materials.new('rock'); mat.use_nodes = True
bsdf = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'); bsdf.inputs['Roughness'].default_value = .9
vc = mat.node_tree.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'Col'; mat.node_tree.links.new(vc.outputs['Color'], bsdf.inputs['Base Color'])

only = arg('--only')
pieces = [p for p in K.build_all() if not only or p.name in only.split(',')]
items, meta, objs = [], [], {}
TARGET = {'hall': 16000, 'mouth': 14000, 'cap': 4000}   # (lake1, the great hall with a lake, takes the great hall's 16000)
for pc in pieces:
    t0 = time.time()
    lo, hi = pc.bounds()
    n = np.ceil((hi - lo) / RES).astype(int) + 1
    gx, gy, gz = [lo[d] + np.arange(n[d]) * RES for d in range(3)]
    G = np.stack(np.meshgrid(gx, gy, gz, indexing='ij'), -1).reshape(-1, 3)
    F = sample(pc, G).reshape(n)
    V, T = nets(F, lo, RES)
    # to Blender, simplified there
    me = bpy.data.meshes.new(pc.name); me.from_pydata(to_blender(V).tolist(), [], T.tolist()); me.update()
    ob = bpy.data.objects.new(pc.name, me); col.objects.link(ob)
    target = TARGET.get(pc.kind, 10000)
    rim0 = rims(pc, V[np.unique(T)])
    if len(T) > target:
        # simplified everywhere but near the openings, which must stay vertex for vertex as built
        _, b = pc.canon(V) if pc.portals else (None, np.ones(len(V)))
        vg = ob.vertex_groups.new(name='keep')
        vg.add([int(i) for i in np.where(b < 1)[0]], 1.0, 'REPLACE')
        md = ob.modifiers.new('dec', 'DECIMATE'); md.ratio = target / len(T)
        md.vertex_group = 'keep'; md.invert_vertex_group = True; md.vertex_group_factor = 1000.0
        bpy.context.view_layer.objects.active = ob
        dg = bpy.context.evaluated_depsgraph_get()
        me2 = bpy.data.meshes.new_from_object(ob.evaluated_get(dg)); ob.modifiers.clear(); ob.data = me2
    me = ob.data
    Pb = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', Pb); P = from_blender(Pb.reshape(-1, 3))
    me.calc_loop_triangles()
    Tb = np.empty(len(me.loop_triangles) * 3, np.int64); me.loop_triangles.foreach_get('vertices', Tb); T = Tb.reshape(-1, 3)
    rim1 = rims(pc, P[np.unique(T)], keep=True)      # (only vertices in use: the raw mesh keeps a few loose ones at its edges)
    if rim0 != rim1: print(f'  !! {pc.name}: the openings changed in simplifying: {rim0} -> {rim1}')
    g = grad(pc, P); N = -g / (np.linalg.norm(g, axis=1, keepdims=True) + 1e-9)        # into the air
    # keep the winding facing the air
    fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    flip = np.einsum('ij,ij->i', fn, N[T].mean(1)) < 0          # an SDF's gradient is sure of itself: each face by it
    T[flip] = T[flip][:, ::-1]
    C = paint(pc, P, N)
    ao = occlusion(pc, P, N)
    CA = np.column_stack([C, ao])
    me.shade_smooth()
    ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    ca.data.foreach_set('color', np.column_stack([C * (0.45 + 0.55 * ao[:, None]), np.ones(len(P))]).astype(np.float32).ravel())
    me.materials.append(mat)
    items.append((pc.name, P, N, CA, T))
    m = {'name': pc.name, 'kind': pc.kind, 'cells': pc.cells, 'portals': [list(p) for p in pc.portals], 'box': [list(map(float, lo)), list(map(float, hi))]}
    if pc.kind != 'cap':
        m['walk'] = walk(pc)
    if pc.extra.get('water') is not None:
        m['water'] = pc.extra['water']
    meta.append(m)
    objs[pc.name] = ob
    print(f'{pc.name:10s} {pc.kind:6s} grid {tuple(n)} verts {len(P):6d} tris {len(T):6d}  {time.time() - t0:5.1f}s')

_R = list(RINGS); [print('  ring difference:', sorted(_R[0] ^ _R[i])) for i in range(1, len(_R))]
print(f'RINGS: {len(RINGS)} different ring(s) at the openings' + ('' if len(RINGS) == 1 else ': ' + ' | '.join(f'{len(r)} verts: ' + ','.join(v[:6]) for r, v in RINGS.items())))


# ------------------------------------------------------------------ out
def oct_enc(n):
    n = n / (np.abs(n).sum(1, keepdims=True) + 1e-12)
    xy = n[:, :2].copy()
    neg = n[:, 2] < 0
    s = np.where(xy >= 0, 1.0, -1.0)
    xy[neg] = ((1 - np.abs(n[:, [1, 0]])) * s)[neg]
    return np.round(np.clip(xy, -1, 1) * 127).astype(np.int8)

def pack(items, path, extra):
    """Separate streams, delta-coded, deflated (read by src/world/caveKit.js)."""
    head, blob = {'assets': [], **extra}, bytearray()
    for name, P, N, C, T in items:
        lo, hi = P.min(0), P.max(0)
        mid = (lo + hi) / 2; ext = float((hi - lo).max() / 2 + 1e-4)
        head['assets'].append({'n': name, 'k': 'static', 'mid': [round(float(x), 5) for x in mid], 'ext': round(ext, 5), 'v': len(P), 't': len(T), 'l': 0})
        q = np.round((P - mid) / ext * 32767).astype(np.int16)
        c = C.copy(); c[:, :3] = np.sqrt(np.clip(c[:, :3], 0, 1))       # square-root coded: no banding in the darks
        for a in (np.diff(q, axis=0, prepend=np.zeros((1, 3), np.int16)).astype(np.int16).T, oct_enc(N).T, np.round(np.clip(c, 0, 1) * 255).astype(np.uint8).T,
                  np.diff(T.astype(np.int32).ravel(), prepend=0).astype(np.int16)):
            blob.extend(a.copy().tobytes())
    h = json.dumps(head, separators=(',', ':')).encode()
    with open(path, 'wb') as fh:
        fh.write(zlib.compress(len(h).to_bytes(4, 'little') + h + bytes(blob), 9))


pack(items, argv[0], {'caves': meta, 'cell': K.CELL, 'level': K.LEVEL})
