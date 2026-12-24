"""The caves' kit: natural pieces of cave that the game lays out on a grid and joins at standard openings. From the
kit of the RPG this game grew out of, less all that people had built there, and the pits that had no other way out.

Every piece is sculpted as a field: negative in the air, positive in the rock. Passages are a standard
arch swept along a curve; halls are blobs; stalagmites and ledges are
rock taken back. Noise roughs the walls and ceilings and less the floors, and
fades to nothing within a couple of metres of each opening, where every piece has exactly the same
arch, so that two pieces meet without a seam (each runs 0.2 m past its opening, into the other).

Coordinates here are the game's: x east, y up, z south; a cell is CELL square and a level LEVEL high.
A piece's origin is the middle of its first cell, on the floor of level 0. Portals are (i, l, k, dir)
with dir one of 'E' (+x), 'W' (-x), 'S' (+z), 'N' (-z).
"""
import math
import numpy as np

CELL, LEVEL = 8.0, 3.0
# the standard arch: an ellipse cut by a flat floor
AW, AH, AC = 2.213, 2.417, 1.193    # half-width, half-height, height of the middle above the floor (off the 0.2 m lattice: no lattice point exactly on the arch)
OVER = 0.2                           # how far a piece runs past its openings (one step of the build's grid)
PURE = 0.9                           # within this of an opening, every piece is the standard arch exactly
NECK = 1.3                           # ... with this much rock round it
DIRS = {'E': (1, 0), 'W': (-1, 0), 'S': (0, 1), 'N': (0, -1)}


# ------------------------------------------------------------------ noise (vectorised gradient noise)
class Noise:
    def __init__(self, seed):
        r = np.random.default_rng(seed)
        self.p = np.concatenate([r.permutation(256)] * 2)
        g = r.normal(size=(256, 3)); self.g = g / np.linalg.norm(g, axis=1, keepdims=True)

    def __call__(self, P):
        P = np.asarray(P, float)
        i = np.floor(P).astype(np.int64); f = P - i; i &= 255
        u = f * f * f * (f * (f * 6 - 15) + 10)
        p, g = self.p, self.g
        out = 0
        for dx in (0, 1):
            for dy in (0, 1):
                for dz in (0, 1):
                    h = p[p[p[i[:, 0] + dx] + i[:, 1] + dy] + i[:, 2] + dz]
                    d = (f[:, 0] - dx) * g[h, 0] + (f[:, 1] - dy) * g[h, 1] + (f[:, 2] - dz) * g[h, 2]
                    w = (u[:, 0] if dx else 1 - u[:, 0]) * (u[:, 1] if dy else 1 - u[:, 1]) * (u[:, 2] if dz else 1 - u[:, 2])
                    out = out + w * d
        return out

    def fbm(self, P, octaves=4, lac=2.03, gain=0.5):
        s, a, t = 1.0, 1.0, 0
        for o in range(octaves):
            t = t + a * self(P * s + o * 17.3)
            s *= lac; a *= gain
        return t


def smooth(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


# ------------------------------------------------------------------ shapes
def portal_frame(portal):
    """Point on the portal plane at floor level (middle), the way out (unit, xz), and the way across."""
    i, l, k, d = portal
    ox, oz = DIRS[d]
    c = np.array([i * CELL + ox * CELL / 2, l * LEVEL, k * CELL + oz * CELL / 2])
    return c, np.array([ox, 0.0, oz]), np.array([-oz, 0.0, ox])


def arch(u, v, sw=1.0, sh=1.0):
    """Field of the standard arch in its own plane (u across, v up from the floor); negative inside."""
    e = np.sqrt((u / (AW * sw)) ** 2 + ((v - AC * sh) / (AH * sh)) ** 2) - 1
    return np.maximum(e * np.minimum(AW * sw, AH * sh), 0.013 - v)      # the floor just off the build's lattice: no point lies exactly on it


def resample(pts, step=0.5):
    P = np.asarray(pts, float)
    seg = np.linalg.norm(np.diff(P, axis=0), axis=1)
    s = np.concatenate([[0], np.cumsum(seg)])
    n = max(2, int(math.ceil(s[-1] / step)) + 1)
    t = np.linspace(0, s[-1], n)
    return np.array([np.interp(t, s, P[:, k]) for k in range(3)]).T


def catmull(pts, n=10):
    """A smooth curve through the points (the ends kept)."""
    P = [np.asarray(p, float) for p in pts]
    P = [P[0] * 2 - P[1]] + P + [P[-1] * 2 - P[-2]]
    out = []
    for a in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[a - 1], P[a], P[a + 1], P[a + 2]
        for t in np.linspace(0, 1, n, endpoint=False):
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    out.append(P[-2])
    return np.array(out)


class Tube:
    """The arch swept along a curve of floor points; width and height may swell along it (sw, sh: fn of 0..1)."""
    def __init__(self, pts, sw=None, sh=None):
        self.C = resample(pts, 0.35)
        L = np.linalg.norm(np.diff(self.C, axis=0), axis=1)
        self.s = np.concatenate([[0], np.cumsum(L)]) / max(L.sum(), 1e-9)
        self.sw, self.sh = sw, sh

    def field(self, P):
        C = self.C
        A, B = C[:-1], C[1:]
        AB = B - A; ABh = AB.copy(); ABh[:, 1] = 0
        best = np.full(len(P), 1e9); out_u = np.zeros(len(P)); out_v = np.zeros(len(P)); out_t = np.zeros(len(P))
        for j in range(len(A)):           # nearest segment, measured flat (xz), the floor height along it
            d = P - A[j]
            l2 = max(ABh[j] @ ABh[j], 1e-9)
            t = np.clip((d[:, 0] * ABh[j, 0] + d[:, 2] * ABh[j, 2]) / l2, 0, 1)
            qx, qz = A[j, 0] + AB[j, 0] * t, A[j, 2] + AB[j, 2] * t
            dist = np.hypot(P[:, 0] - qx, P[:, 2] - qz)
            fy = A[j, 1] + AB[j, 1] * t
            m = dist < best
            best[m] = dist[m]
            out_v[m] = (P[:, 1] - fy)[m]
            out_t[m] = (self.s[j] + (self.s[j + 1] - self.s[j]) * t)[m]
        sw = self.sw(out_t) if self.sw else 1.0
        sh = self.sh(out_t) if self.sh else 1.0
        return arch(best, out_v, sw, sh)


def blob(P, c, r, floor_y=None):
    """An ellipsoid of air (radii r), cut flat at floor_y."""
    q = (P - np.asarray(c)) / np.asarray(r)
    d = (np.linalg.norm(q, axis=1) - 1) * min(r)
    if floor_y is not None:
        d = np.maximum(d, floor_y - P[:, 1])
    return d


def cone(P, base, h, r, up=1):
    """A stalagmite (up=1, from base upward) or stalactite (up=-1): a field negative in the rock."""
    b = np.asarray(base, float)
    y = (P[:, 1] - b[1]) * up
    rr = r * np.clip(1 - y / h, 0, 1) ** 1.3 + 0.03
    d = np.hypot(P[:, 0] - b[0], P[:, 2] - b[2]) - rr
    return np.maximum(d, np.maximum(-y - 0.3, y - h))


def box(P, lo, hi):
    lo, hi = np.asarray(lo, float), np.asarray(hi, float)
    c, e = (lo + hi) / 2, (hi - lo) / 2
    q = np.abs(P - c) - e
    return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(1), 0)


# ------------------------------------------------------------------ pieces
class Piece:
    """name; cells [(i, l, k)]; portals [(i, l, k, dir)]; air(P) -> field before roughing; rock(P) -> rock fields to take back."""
    def __init__(self, name, cells, portals, seed, kind='pass', rough=1.0, open_box=False, box_=None, extra=None):
        self.name, self.cells, self.portals, self.seed, self.kind, self.rough = name, cells, portals, seed, kind, rough
        self.open_box, self.box_, self.extra = open_box, box_, extra or {}
        self.noise = Noise(seed)
        self.parts, self.rocks = [], []          # air parts (fn P -> field), rock parts (fn P -> field, negative in rock)
        self.floor_rough = 0.10

    def bounds(self):
        if self.box_ is not None:
            return np.array(self.box_[0], float), np.array(self.box_[1], float)
        c = np.array(self.cells, float)
        lo = np.array([c[:, 0].min() * CELL - CELL / 2, c[:, 1].min() * LEVEL - 1.2 - self.extra.get('deep', 0.0), c[:, 2].min() * CELL - CELL / 2])   # (deep: a basin sunk below the floor, a multiple of 0.2)
        hi = np.array([c[:, 0].max() * CELL + CELL / 2, c[:, 1].max() * LEVEL + LEVEL + 1.4, c[:, 2].max() * CELL + CELL / 2])
        for p in self.portals:
            o, out, _ = portal_frame(p)
            lo = np.minimum(lo, o + out * OVER); hi = np.maximum(hi, o + out * OVER)          # exactly: the lattice must line up
        return lo, hi

    def stub(self, p, inward=2.6):
        """The opening's own straight run of standard arch, from just outside it to `inward` metres in."""
        o, out, _ = portal_frame(p)
        return Tube([o + out * (OVER + 0.3), o - out * inward])

    def fade(self, P):
        """0 at the openings (nothing roughened), 1 a couple of metres in."""
        f = np.ones(len(P))
        for p in self.portals:
            o, out, across = portal_frame(p)
            d = P - o
            w = -(d @ out)                                  # how far in
            near = np.hypot(d @ across, d[:, 1] - AC) < 4.2
            f = np.where(near, np.minimum(f, smooth(0.4, 2.4, w)), f)
        return f

    def canon(self, P):
        """At each opening, the standard arch alone, straight through: (field, how much the piece's own shape counts).
        Within PURE metres of an opening's plane the piece is exactly this, so two pieces meet without a seam."""
        Fc = np.full(len(P), 1e3); b = np.ones(len(P))
        for p in self.portals:
            o, out, across = portal_frame(p)
            d = P - o
            w = -(d @ out)
            f = arch(np.abs(d @ across), d[:, 1])
            # the arch and a sleeve of rock round it (NECK thick); beyond that, the piece's own shape (for the mouth: open air)
            near = (np.abs(d @ across) < 5.0) & (d[:, 1] > -2.0) & (d[:, 1] < AC + AH + 2.0) & (w < 3.0) & (f < NECK)
            Fc = np.where(near, np.minimum(Fc, f), Fc)
            b = np.where(near, np.minimum(b, smooth(PURE, PURE + 1.4, w)), b)
        return Fc, b

    def field(self, P):
        F = np.full(len(P), 1e3)
        for a in self.parts:
            F = smin(F, a(P), 0.9)
        n = self.noise
        fd = self.fade(P) * self.rough
        # walls and roof rough, the floor less: find the floor by how far below the point the air goes on
        wall = n.fbm(P * np.array([0.42, 0.55, 0.42]), 4) * 0.55 + n(P * 1.9 + 7.1) * 0.12
        F = F + wall * fd
        for r in self.rocks:
            F = smax(F, -r(P), 0.25)
        F = F + n(P * 3.1 + 3.3) * self.floor_rough * fd * 0.5
        if self.portals:
            Fc, b = self.canon(P)
            F = Fc * (1 - b) + F * b
        # rock all round the box, except through the openings and where the piece is open (the mouth)
        if not self.open_box:
            lo, hi = self.bounds()
            inner = np.minimum(np.minimum(P - lo, hi - P).min(1), 1e3)
            keep = np.zeros(len(P), bool)
            for p in self.portals:
                o, out, across = portal_frame(p)
                d = P - o
                keep |= (np.abs(d @ out) < OVER + 0.6) & (np.abs(d @ across) < AW + 0.9) & (d[:, 1] > -0.8) & (d[:, 1] < AC + AH + 0.6)
            F = np.where(keep, F, np.maximum(F, 0.55 - inner))
        return F


def straight(name, seed, swell=0.25):
    pc = Piece(name, [(0, 0, 0)], [(0, 0, 0, 'W'), (0, 0, 0, 'E')], seed)
    r = np.random.default_rng(seed)
    mid = np.array([0, 0, r.uniform(-1.0, 1.0)])
    t = Tube(catmull([[-4 - OVER - 0.3, 0, 0], [-2, 0, 0], mid, [2, 0, 0], [4 + OVER + 0.3, 0, 0]], 8),
             sw=lambda s: 1 + swell * np.sin(np.pi * s) * (0.6 + 0.4 * np.sin(9 * s + seed)), sh=lambda s: 1 + 0.22 * np.sin(np.pi * s))
    pc.parts += [t.field]
    return pc


def bend(name, seed):
    pc = Piece(name, [(0, 0, 0)], [(0, 0, 0, 'W'), (0, 0, 0, 'S')], seed)
    t = Tube(catmull([[-4 - OVER - 0.3, 0, 0], [-2.2, 0, 0], [-0.3, 0, 0.5], [0, 0, 2.2], [0, 0, 4 + OVER + 0.3]], 8),
             sw=lambda s: 1 + 0.3 * np.sin(np.pi * s), sh=lambda s: 1 + 0.25 * np.sin(np.pi * s))
    pc.parts += [t.field]
    return pc


def junction(name, seed, dirs):
    pc = Piece(name, [(0, 0, 0)], [(0, 0, 0, d) for d in dirs], seed)
    for p in pc.portals:
        o, out, _ = portal_frame(p)
        pc.parts.append(Tube([o + out * (OVER + 0.3), o * 0.5, np.array([0, 0, 0.0])], sw=lambda s: 1 + 0.25 * s, sh=lambda s: 1 + 0.2 * s).field)
    pc.parts.append(lambda P: blob(P, (0, 1.4, 0), (3.2, 3.0, 3.2), floor_y=0.0))
    return pc


def dead_end(name, seed):
    pc = Piece(name, [(0, 0, 0)], [(0, 0, 0, 'W')], seed)
    r = np.random.default_rng(seed)
    end = np.array([1.6, 0.0, r.uniform(-1.2, 1.2)])
    pc.parts.append(Tube(catmull([[-4 - OVER - 0.3, 0, 0], [-1.5, 0, 0], end], 8), sw=lambda s: 1 + 0.35 * np.sin(np.pi * s), sh=lambda s: 1 + 0.15 * s).field)
    pc.parts.append(lambda P: blob(P, end + [0.6, 1.2, 0], (2.3, 2.2, 2.6), floor_y=0.0))
    return pc


def slope(name, seed):
    """Two cells; the floor goes down a level from the west opening to the east one."""
    pc = Piece(name, [(0, 0, 0), (1, 0, 0), (0, -1, 0), (1, -1, 0)], [(0, 0, 0, 'W'), (1, -1, 0, 'E')], seed)
    pts = []
    for x in np.linspace(-4 - OVER - 0.3, 12 + OVER + 0.3, 24):
        t = smooth(-1.5, 9.5, x)
        pts.append([x, -LEVEL * t, 0.8 * math.sin(x * 0.35 + seed)* smooth(-2, 2, x) * smooth(10, 6, x)])
    pc.parts.append(Tube(pts, sw=lambda s: 1 + 0.3 * np.sin(np.pi * s), sh=lambda s: 1 + 0.35 * np.sin(np.pi * s)).field)
    return pc


def hall(name, seed, n=2, levels=2, pillars=6):
    """n x n cells, `levels` high; an opening may be made in the middle of any outer side of any edge cell."""
    cells = [(i, l, k) for i in range(n) for k in range(n) for l in range(levels)]
    portals = []
    for t in range(n):
        portals += [(0, 0, t, 'W'), (n - 1, 0, t, 'E'), (t, 0, 0, 'N'), (t, 0, n - 1, 'S')]
    pc = Piece(name, cells, portals, seed, kind='hall', rough=1.25)
    r = np.random.default_rng(seed)
    c = np.array([(n - 1) * CELL / 2, 0, (n - 1) * CELL / 2])
    R = n * CELL / 2 - 1.0
    H = levels * LEVEL + 0.4
    pc.parts.append(lambda P: blob(P, c + [0, H * 0.35, 0], (R, H * 0.75, R * 0.92), floor_y=None))
    for p in portals:
        o, out, _ = portal_frame(p)
        pc.parts.append(pc.stub(p, 3.2).field)
    # the floor: gently uneven, lower towards the middle
    def floor_air(P):
        d = np.hypot(P[:, 0] - c[0], P[:, 2] - c[2]) / R
        fy = -0.5 * (1 - np.clip(d, 0, 1) ** 2) + 0.25 * pc.noise(P * 0.25 + 40)
        return fy - P[:, 1]
    base = pc.parts[0]
    pc.parts[0] = lambda P: np.maximum(base(P), floor_air(P))
    # stalagmites and stalactites, kept off the ways between the openings and the middle
    lanes = [portal_frame(p)[0] for p in portals]
    for i in range(pillars * 3):
        x, z = c[0] + r.uniform(-R, R) * 0.85, c[2] + r.uniform(-R, R) * 0.85
        q = np.array([x, 0, z])
        if np.hypot(x - c[0], z - c[2]) > R * 0.85: continue
        if min(np.abs(np.cross((q - c)[[0, 2]], (o - c)[[0, 2]])) / (np.linalg.norm((o - c)[[0, 2]]) + 1e-9) for o in lanes) < 1.8: continue
        if np.hypot(x - c[0], z - c[2]) < 2.2: continue
        h, rr = r.uniform(0.8, 2.6), r.uniform(0.25, 0.6)
        pc.rocks.append(lambda P, q=q, h=h, rr=rr: cone(P, q + [0, -0.6, 0], h + 0.6, rr))
        if r.random() < 0.7:
            top = H * 0.35 + H * 0.75 * math.sqrt(max(1 - ((x - c[0]) / R) ** 2 - ((z - c[2]) / (R * 0.92)) ** 2, 0)) + 0.5
            pc.rocks.append(lambda P, q=q, top=top, h=r.uniform(0.6, 2.0), rr=r.uniform(0.15, 0.4): cone(P, [q[0], top, q[2]], h + 0.5, rr, up=-1))
        pillars -= 1
        if pillars <= 0: break
    return pc


# How the mouths differ (img/cavern_11.png: with one shape they all looked like a fort's gate). c: the outcrop's middle (x, y);
# r: its radii; tilt: how far its top leans out over the way in (per metre up); sw0, sh0: the arch at the face, wider and higher
# than the standard one it narrows to inside (sw0 at most 1.45: the land before it is kept below the floor over +-2.8 m only,
# caveSites.siteAt); butt: how big the buttresses either side are; block: a fallen block beside the way in (side, size).
MOUTHS = [
    dict(c=(0.5, 2.2), r=(6.2, 5.6, 8.0), tilt=0.0, sw0=1.45, sh0=1.55, butt=(1.0, 1.0), shear=0.1, lump=0.9, block=None),       # a round boulder
    dict(c=(0.2, 1.5), r=(7.6, 4.1, 8.6), tilt=0.12, sw0=1.45, sh0=1.22, butt=(0.85, 1.1), shear=-0.06, lump=1.1, block=None),     # a low, wide slab: a long dark mouth
    dict(c=(0.8, 2.8), r=(5.4, 5.8, 6.8), tilt=-0.08, sw0=1.12, sh0=1.85, butt=(1.15, 0.9), shear=0.22, lump=0.8, block=None),    # a tall cleft, narrow and leaning
    dict(c=(0.6, 2.5), r=(6.6, 5.0, 7.6), tilt=0.25, sw0=1.35, sh0=1.5, butt=(1.2, 0.75), shear=-0.12, lump=1.0, block=None),      # an overhang leaning out over the way in
    dict(c=(0.5, 2.0), r=(5.8, 5.2, 7.2), tilt=0.05, sw0=1.4, sh0=1.42, butt=(0.8, 1.0), shear=0.15, lump=1.2, block=(1, 1.0)),   # broken: a fallen block to one side
    dict(c=(0.9, 2.4), r=(7.0, 6.0, 8.8), tilt=0.15, sw0=1.3, sh0=1.68, butt=(1.0, 1.2), shear=-0.18, lump=0.9, block=(-1, 0.8)),  # a great rounded knoll
]


def mouth(name, seed, st):
    """The way in, under a lip of rock that stands out of the hill. The outside is to the west. `st`: one of MOUTHS."""
    pc = Piece(name, [(0, 0, 0)], [(0, 0, 0, 'E')], seed, kind='mouth', open_box=True,
               box_=((-9.0, -4.4, -10.4), (4.0 + OVER, 10.0, 10.4)))       # multiples of 0.2: the lattice lines up at the opening; the same for every mouth (the game's map of their air)
    r = np.random.default_rng(seed)
    rk = Noise(seed + 101)
    lean = r.uniform(-0.4, 0.4)
    cx, cy = st['c']; RX, RY, RZ = st['r']; tilt = st['tilt']
    def outcrop(P):    # negative in the rock: a boulder closed all round within the box (seen from the hill above
        # it must not be a shell); at its back only the tunnel's sleeve of rock goes on to the next piece, deep in the hill
        q = P - np.array([cx, cy, 0])
        q[:, 0] = q[:, 0] + tilt * np.maximum(q[:, 1], 0)                  # its top out over the way in
        d = (np.sqrt((q[:, 0] / RX) ** 2 + (q[:, 1] / RY) ** 2 + (q[:, 2] / RZ) ** 2) - 1) * min(RX, RY)
        d = d + rk.fbm(P * 0.18, 4) * 1.4 + lean * P[:, 2] * 0.03
        if st['block']:                                                     # a block fallen beside the way in, half buried
            sd, k = st['block']
            b = np.array([-4.6, 0.6 * k, sd * 5.6])
            bd = (np.linalg.norm((P - b) / (np.array([2.0, 1.6, 1.7]) * k), axis=1) - 1) * 1.6 * k + rk.fbm(P * 0.5 + 13, 2) * 0.35
            d = smin(d, bd, 0.8)
        d = smax(d, P[:, 0] - 3.4, 1.0)                 # rounded off at the back, past where the sleeve blends in
        return smax(d, -3.6 - P[:, 1], 0.6)             # and closed underneath, well below the floor
    z1, z2 = r.uniform(-0.3, 0.3), r.uniform(-0.25, 0.25)
    sw0, sh0 = st['sw0'], st['sh0']
    t = Tube(catmull([[-8.5, 0, 0], [-5.0, 0, z1], [-1.5, 0, z2], [2.0, 0, 0], [4 + OVER + 0.3, 0, 0]], 6),
             sw=lambda s: sw0 - (sw0 - 1) * smooth(0.0, 0.7, s), sh=lambda s: sh0 - (sh0 - 1) * smooth(0.0, 0.7, s))
    # the opening itself: not a doorway. Toward the face the arch leans to one side and its outline is broken up in big lumps
    # (a sagging lintel, a bulging cheek); a few metres in it is the standard arch again, which the next piece meets
    shear, lump = st['shear'], st['lump']
    def opening(P):
        k = smooth(-1.0, -5.5, P[:, 0])                                    # 0 inside .. 1 at the face
        Q = P.copy(); Q[:, 2] = Q[:, 2] - shear * k * np.maximum(P[:, 1], 0)
        f = t.field(Q)
        return f + k * lump * (rk.fbm(P * np.array([0.22, 0.3, 0.22]) + 47, 3) + 0.25) * smooth(0.3, 1.2, P[:, 1])   # (the floor left alone)
    def tread(P):      # air: before the face, above the sill's ramp and below the floor. The outcrop's foot (and a fallen
        # block) reached out past the face below floor level: the floor ran out onto it and then dropped up to 1 m to the
        # ramp, a step too high to walk up (mouth1, mouth2; caves 3,3 and 4,-2 of seed 1701). The way in is worn down to the ramp.
        az = np.abs(P[:, 2]); ramp = np.minimum(-0.05, 0.55 * (P[:, 0] + 4.9) - 0.25 * az / 3.4) + 0.04
        return smax(smax(smax(az - 2.9, ramp - P[:, 1], 0.3), P[:, 0] + 4.6, 0.3), P[:, 1] - 0.02, 0.3)
    pc.parts = [opening, lambda P: -outcrop(P), tread]
    # buttresses: rock either side of the arch from the face inward, down into the hill, and a bed of rock under the floor
    # there. Without them the face recedes at its foot under the overhanging lip, and the hillside runs into that pocket
    # beside the floor, where the game must leave the land out (in the mouth's air) with nothing behind it: one saw the sky
    # through the ground (img/cavern_07.png). Rounded and of different sizes either side, not a fort's gate (img/cavern_11.png)
    sides = []
    for sd, k in ((-1, st['butt'][0]), (1, st['butt'][1])):
        sides.append((np.array([r.uniform(-2.2, -1.6), r.uniform(0.6, 1.4) * k, sd * r.uniform(3.4, 3.9)]),
                      np.array([r.uniform(3.9, 4.5), r.uniform(3.0, 4.0) * k, r.uniform(2.1, 2.6) * max(k, 0.9)])))
    def jamb(P):          # negative in the rock, never in the tunnel
        b = box(P, [-5.7, -3.6, -4.8], [0.5, -0.3, 4.8]) - 0.3          # the bed under the floor (lifts it at the face a smooth 0.1 m)
        for c, rad in sides:
            e = (np.linalg.norm((P - c) / rad, axis=1) - 1) * rad.min()
            b = smin(b, e, 0.9)
        b = b + 0.5 * rk.fbm(P * 0.33 + 9, 3) + 0.5 * rk.fbm(P * 0.14 + 31, 2)
        # before the face, as wide as the floor, nothing above the sill's own ramp: one walks up it into the mouth, not up a step
        # (img/cavern_10.png); below it the rock stays, so no pocket opens beside the floor
        az = np.abs(P[:, 2]); ramp = np.minimum(-0.05, 0.55 * (P[:, 0] + 4.9) - 0.25 * az / 3.4) + 0.04
        approach = smax(smax(az - 2.9, ramp - P[:, 1], 0.3), P[:, 0] + 4.4, 0.3)   # negative above the ramp, in the middle, before the face
        return np.maximum(np.maximum(b, -opening(P) + 0.02), -approach)
    pc.rocks.append(jamb)
    # a short sill of rock at the face, level with the floor: the land meets it there (the game opens the land only
    # behind the face, in the tunnel: countryMap's ground shader)
    # (out to x -8.5, with its rounding just inside the piece's box at -9: to -7.8 its end stood up to 0.65 m over land that falls
    # away faster than it, cave 3,3 of 1701)
    pc.rocks.append(lambda P: np.maximum(box(P, [-8.5, -3.0, -3.4], [-3.0, 0.2, 3.4]) - 0.35, (P[:, 1] - np.minimum(-0.05, 0.55 * (P[:, 0] + 4.9) - 0.25 * np.abs(P[:, 2]) / 3.4)) * 0.85) + 0.2 * rk(P * 0.9 + 5))   # a ramp down, about one in two, lower at the sides: walked up from the land
    pc.rough = 0.8
    return pc


def cap(name, seed):
    """Rock fallen into an opening that leads nowhere: closes the arch from the side of the piece it stands in.
    Built facing -x (into the piece), its back on the opening's plane at x = 0."""
    pc = Piece(name, [], [], seed, kind='cap', open_box=True, box_=((-2.6, -0.6, -AW - 1.0), (0.25, AC + AH + 0.7, AW + 1.0)))
    r = np.random.default_rng(seed)
    nz = Noise(seed + 7)
    def rockfall(P):   # negative in the rock
        d = P[:, 0] - (-0.6 + 0.5 * nz.fbm(P * 0.6, 3))
        stones = np.full(len(P), 1e3)
        for _ in range(9):
            c = np.array([r.uniform(-1.6, -0.4), r.uniform(0, 1.2), r.uniform(-2.0, 2.0)])
            stones = np.minimum(stones, np.linalg.norm((P - c) / [0.6, 0.45, 0.7], axis=1) * 0.5 - 0.5 + 0.12 * nz(P * 3))
        return np.minimum(d, stones)
    pc.parts = [lambda P: -rockfall(P)]
    pc.rough = 0.0
    return pc


# ------------------------------------------------------------------ water (stage 1c): twins of the dry pieces, the same
# cells and openings (the game swaps them in after laying a cave out), with a basin sunk below the floor. Each keeps
# its openings dry: extra['water'] is the level the basin fills to (piece frame), just below the floor at its openings.
def bowl(pc, c, r, depth, cap=0.3, wob=0.35):
    """Air sunk below a floor at height c[1]: half an ellipsoid (radii r[0] across x, r[1] across z, `depth` deep), roughed
    by the piece's noise. Above the floor it reaches only `cap`: a notch cut by the water, no more."""
    def f(P):
        q = np.column_stack([(P[:, 0] - c[0]) / r[0], (P[:, 1] - c[1]) / depth, (P[:, 2] - c[2]) / r[1]])
        d = (np.linalg.norm(q, axis=1) - 1) * min(r[0], r[1], depth) + wob * pc.noise(P * 0.33 + 61)
        return np.maximum(d, P[:, 1] - (c[1] + cap))
    return f


def wet(pc, level, deep):
    pc.extra['water'] = level
    pc.extra['deep'] = deep
    return pc


def pool_end(name, like, seed):
    """A dead end whose chamber holds a pool, deep enough to swim, the way in still dry."""
    pc = wet(dead_end(name, seed), -0.05, 1.6)
    end = np.array([1.6, 0.0, np.random.default_rng(seed).uniform(-1.2, 1.2)])
    pc.parts.append(bowl(pc, end + [0.5, 0, 0], (2.5, 2.5), 2.0))
    return pc


def deep_pass(name, seed):
    """A straight passage with a pool across it, wall to wall: one wades in and swims a few strokes."""
    pc = wet(straight(name, seed, 0.3), -0.05, 1.6)
    mid = np.random.default_rng(seed).uniform(-1.0, 1.0)
    pc.parts.append(bowl(pc, (0, 0, mid * 0.6), (2.6, 3.4), 2.1))
    return pc


def lake_hall(name, seed, n, levels, pillars, rx, depth):
    """A hall with a lake across its middle, wall to wall: what lies beyond is reached by swimming."""
    pc = wet(hall(name, seed, n, levels, pillars), -0.05, 2.0 if depth < 2.6 else 2.4)
    c = (n - 1) * CELL / 2; R = n * CELL / 2 - 1.0
    band = bowl(pc, (c, 0, c), (rx, R * 1.6), depth, wob=0.6)
    inside = lambda P: (np.hypot((P[:, 0] - c) / R, (P[:, 2] - c) / (R * 0.92)) - 1) * R + 0.9   # within the hall's own floor
    pc.parts.append(lambda P: np.maximum(band(P), inside(P)))
    return pc


def build_all():
    return [
        *[mouth(f'mouth{k}', 11 + k, st) for k, st in enumerate(MOUTHS)],
        straight('straight0', 21), straight('straight1', 22, 0.4),
        bend('bend0', 31), bend('bend1', 32),
        junction('tee0', 41, 'WES'), junction('cross0', 42, 'WESN'),
        dead_end('end0', 51), dead_end('end1', 52),
        slope('slope0', 61), slope('slope1', 62),
        hall('hall0', 71, 2, 2, 6), hall('hall1', 72, 2, 2, 4),
        hall('great0', 81, 3, 4, 12),
        cap('cap0', 111), cap('cap1', 112),
        # water (stage 1c)
        pool_end('pool0', 'end', 53), deep_pass('deep0', 23),
        lake_hall('lake0', 71, 2, 2, 6, 1.6, 2.2), lake_hall('lake1', 81, 3, 4, 12, 5.4, 2.8),
    ]
