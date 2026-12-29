"""How a Bigg's orca moves: three to five tons, quicker and livelier than the humpback, but still falling only as fast as things fall.

Life size, in meters, for a female of 6.4 m (size 1). +X its right, +Y ahead, +Z up; as sculpted it lies straight and level, the middle of its body at z = 0.
Built as humpback_moves.py is, and with what of it isn't tied to a humpback's measures (poses, easing, flippers). What is new: a stroke of its own, a line to
leap along (porpoise), and a fin that bends a little (sway()), worked out from how the back under it rolls, from the water dragging on it and from its own weight.

How fast to play a clip for a whale of another size (orca.json says which goes by which): "speed": (the speed wanted) / (the clip's × its size), so that a family keeps
together; "fall": 1 / sqrt(size), so that what falls falls as fast as it should.
"""
import math

from mathutils import Matrix, Quaternion, Vector
import numpy as np

import humpback_moves as H
from bigfoot_moves import X, Y, Z, cos, rot, sin
from humpback_moves import ARM_D, ARM_N, IX, N, NAMES, Pose, arm, ease, keyed, mixed, put  # noqa: F401 (the same names for the pieces of the back; its flippers are sculpted lying the same way)
from otter_moves import Line

FPS = 30
LONG = 6.4                                                           # m, tip of the snout to the notch of the flukes

# (how far along it, half its width there, its top, its underside)
SECT = [(-3.30, 0.028, 0.020, -0.020), (-3.05, 0.050, 0.070, -0.065), (-2.75, 0.085, 0.150, -0.150), (-2.35, 0.140, 0.235, -0.235), (-1.85, 0.240, 0.345, -0.355), (-1.25, 0.370, 0.460, -0.490),
        (-0.60, 0.490, 0.560, -0.605), (0.05, 0.560, 0.612, -0.668), (0.70, 0.585, 0.618, -0.680), (1.25, 0.565, 0.592, -0.645), (1.75, 0.510, 0.540, -0.575), (2.20, 0.430, 0.462, -0.480),
        (2.55, 0.340, 0.366, -0.392), (2.80, 0.250, 0.262, -0.318), (2.95, 0.170, 0.160, -0.250), (3.02, 0.110, 0.085, -0.200), (3.05, 0.050, 0.010, -0.140)]

# where each piece of the back begins, from the head to the flukes (its joint), and how gently one runs over into the next
CHAIN = [("head", 1.80, 0.30), ("neck", 1.20, 0.35), ("chest", 0.50, 0.40), ("pelvis", 0.0, 0.0), ("loin", -0.55, 0.40), ("rump", -1.10, 0.36), ("stern", -1.62, 0.32), ("tail1", -2.10, 0.28),
         ("tail2", -2.55, 0.24), ("fluke", -2.98, 0.17)]
assert [n for n, _, _ in CHAIN] == NAMES
AT = {n: y for n, y, _ in CHAIN}
FRONT, REAR = ("chest", "neck", "head"), ("loin", "rump", "stern", "tail1", "tail2", "fluke")
NOTCH = -3.35
FORE_ENDS = {"head": 2.95, "neck": AT["head"], "chest": AT["neck"], "pelvis": AT["chest"]}     # the far end of each piece
REAR_ENDS = {n: (AT[m] if m else NOTCH) for n, m in zip(REAR, (*REAR[1:], None))}

J = {k: np.array(v, dtype=float) for k, v in {"shoulder": (0.46, 1.36, -0.36), "eye": (0.372, 2.40, -0.060)}.items()}
ARM = 1.15                                                           # m long, a female's
BEND = 0.52                                                          # how far out along it a flipper bends (0..1)
TIPS = (0.36, 0.62)                                                  # and how far out the flukes do, m
RIDGE = 0.61                                                         # how high its back is under the fin
FINS = (("fin1", 0.0), ("fin2", 0.46), ("fin3", 0.92))               # where the fin bends, m above the back


def along(y, i, sect=SECT):
    """The section's i-th measure at y, smooth between those given (Catmull-Rom)."""
    y = min(max(y, sect[0][0]), sect[-1][0])
    k = next(j for j in range(len(sect) - 1) if y <= sect[j + 1][0])
    a, b, z, c = sect[k], sect[k + 1], sect[max(k - 1, 0)], sect[min(k + 2, len(sect) - 1)]
    w = b[0] - a[0]
    t = (y - a[0]) / w
    m0, m1 = (b[i] - z[i]) / (b[0] - z[0]) * w, (c[i] - a[i]) / (c[0] - a[0]) * w
    return (2 * t ** 3 - 3 * t * t + 1) * a[i] + (t ** 3 - 2 * t * t + t) * m0 + (3 * t * t - 2 * t ** 3) * b[i] + (t ** 3 - t * t) * m1


def skeleton():
    heads, tails, parents = {}, {}, {}

    def bone(n, a, b, parent):
        heads[n], tails[n], parents[n] = tuple(float(v) for v in a), tuple(float(v) for v in b), parent
    p = lambda y: np.array((0, y, 0.0))  # noqa: E731
    bone("root", p(0), p(0.6), None)
    bone("pelvis", p(0), p(0.4), "root")                             # carries it all, from its middle
    for part, last in ((FRONT, 2.9), (REAR, NOTCH)):
        up = "pelvis"
        for n, m in zip(part, (*part[1:], None)):
            bone(n, p(AT[n]), p(AT[m] if m else last), up)
            up = n
    up = "pelvis"
    for (n, z), top in zip(FINS, (0.46, 0.92, 1.38)):
        bone(n, (0, -0.06, RIDGE + z), (0, -0.06 - 0.06 * top, RIDGE + top), up)
        up = n
    for s, t in ((1, "R"), (-1, "L")):
        m, d = np.array((s, 1, 1)), np.array(ARM_D)
        up = "neck"
        for n, a, b in (("arm", 0, BEND), ("hand", BEND, 1)):
            bone(n + t, (J["shoulder"] + d * a * ARM) * m, (J["shoulder"] + d * b * ARM) * m, up)
            up = n + t
        up = "fluke"
        for n, a, b in (("lobe", TIPS[0], TIPS[1]), ("tip", TIPS[1], 0.85)):
            bone(n + t, np.array((a, -3.2, 0)) * m, np.array((b, -3.35, 0)) * m, up)
            up = n + t
    return heads, tails, parents


def rig(parents, heads, tails):
    ob = H.rig(parents, heads, tails)
    ob.data.name = "orca"
    return ob


# ---------------------------------------------------------------- poses

SWIM, BEAT = 2.0, 2.0                                                # m/s (7.2 km/h: Dahlheim & White 2010) and seconds a stroke (0.3 to 1.28 a second, 0.55 on average: Spina et al. 2024)
DEPTH = 2.2                                                          # m its middle is under the surface between breaths (short dives go 2 to 4 m deep: Miller et al. 2010)
AFLOAT = 0.42                                                        # and as it lies resting
DRIFT = 0.5                                                          # m/s it still goes along, resting
RUSH, SPRAY = 5.8, 2.7                                               # m/s and seconds a leap, going fast
STEEP = {"dive": 42, "rise": 34, "breach": 40}                       # degrees it is tipped where such a clip ends or begins
ONCE = ("breathe", "pop", "dive", "rise", "rush", "slow", "spyhop", "lobtail", "breach")
SPEEDS = {"swim": SWIM, "porpoise": RUSH, "rest": DRIFT}
FALLS = ("rest", "porpoise", "rush", "slow", "spyhop", "lobtail", "breach")   # those that go by how fast things fall
EXIT = 7.9                                                           # m/s its snout leaves the water in a breach


def carry(back=46, up=-30, twist=0.0):
    return arm(back, up, twist)


REACH = [(-3.35, 0.50), (-2.98, 0.42), (-2.55, 0.32), (-2.10, 0.225), (-1.62, 0.145), (-1.10, 0.085), (-0.55, 0.045), (0.0, 0.030), (1.0, 0.040), (2.95, 0.085)]      # how far each part goes up and down with a stroke, m
swing = lambda y: float(np.interp(y, *zip(*REACH)))  # noqa: E731


def ends(n):
    return (AT["loin"], FORE_ENDS[n]) if n == "pelvis" else (AT[n], FORE_ENDS[n]) if n in FORE_ENDS else (REAR_ENDS[n], AT[n])


def stroke(p, u, much=1.0, U=SWIM, T=BEAT):
    """A wave running back along it and lifting its flukes; u: strokes so far."""
    if much == 0:
        return p
    late = lambda y: y / 7.4  # noqa: E731
    h = lambda y: much * swing(y) * sin(u + late(y))  # noqa: E731
    for n in NAMES[:-1]:
        a, b = ends(n)
        p.pitch[IX[n]] += math.degrees(math.atan2(h(b) - h(a), b - a))
    v = much * swing(-3.2) * math.tau / T * cos(u + late(-3.2))      # how fast the flukes go up
    p.pitch[IX["fluke"]] += math.degrees(math.atan2(v, U)) * 0.70
    p.flex += 8.0 * v / 1.6
    p.P = p.P + rot(X, p.pitch[IX["pelvis"]]) @ Vector((0, 0, h(0)))
    return p


def threaded(path, s, stiff=0.0):
    """Its body lying along a line, its middle s meters on; stiff: how much of the bend it doesn't follow."""
    p = Pose(path(s))
    for n in NAMES:
        a, b = ends(n)
        d = path(s + b) - path(s + a)
        p.pitch[IX[n]] = math.degrees(math.atan2(d.z, d.y))
    if stiff:
        d = path(s + 0.4) - path(s - 0.4)
        p.pitch += (math.degrees(math.atan2(d.z, d.y)) - p.pitch) * stiff
    return p


def swim(t, P=(0, 0, 0), tip=0.0, U=SWIM):
    """Under way; t: seconds since a stroke began. The pose most others begin and end in, moving."""
    r = math.radians(tip)
    p = stroke(Pose(Vector(P) + Vector((0, math.cos(r), math.sin(r))) * U * t, tip), t / BEAT)
    w = sin(t / BEAT - 0.1)
    p.arms, p.bend = [carry(46 + 3 * w, -30 + 4 * w, 3 * w)] * 2, [-5 * w] * 2
    return p


DROOP = dict(head=1.5, neck=0.5, chest=0.0, pelvis=0.5, loin=2.5, rump=6.0, stern=10.0, tail1=14.0, tail2=16.0, fluke=11.0)
RESTS, BREATH = 12.0, 1.5                                            # s for one breath of a resting whale, and when in it that it blows


def rest(t, P=(0, 0, 0)):
    """Lying at the surface, fin and back awash, breathing."""
    u = t / RESTS
    p = Pose(Vector(P) + Vector((0, 0, -AFLOAT + 0.075 * cos(u - BREATH / RESTS) + 0.02 * sin(2 * u + 0.1))))
    p.set(**DROOP)
    p.pitch += 1.2 * sin(u + 0.05)
    p.pitch[IX["head"]] += 3.0 * cos(u - BREATH / RESTS)
    p.roll += 1.8 * sin(u + 0.4)
    stroke(p, 2 * u, 0.26, T=RESTS / 2)
    w = sin(u + 0.2)
    p.arms = [carry(36 + 6 * w, -42 + 5 * w, 4 * w), carry(36 - 5 * w, -42 + 4 * w, -3 * w)]
    p.bend = [-6 - 4 * sin(u), -6 + 4 * sin(u + 0.3)]
    return p


# ---------------------------------------------------------------- the breach, worked out as the humpback's is

def leap(v0=EXIT, tip=66.0, spin=-9.0, long=3.6, dt=1 / 240):
    """From when its snout touches the surface: [(t, y, z, degrees tipped)] of its middle, as a stiff body, and how much of its length came out at most. (See humpback_moves.leap().)"""
    snout, ys = 3.0, np.linspace(-3.2, 3.0, 46)
    w, a, b = (np.array([along(y, i) for y in ys]) for i in (1, 2, 3))
    vol, wide = math.pi / 4 * 2 * w * (a - b) * (ys[1] - ys[0]), w + (a - b) / 2
    m = vol * 1025.0
    M_, mid = m.sum(), (m * ys).sum() / m.sum()
    r = ys - mid
    inertia = (m * (r ** 2 + (wide / 4) ** 2)).sum()
    th = math.radians(tip)
    d = np.array((math.cos(th), math.sin(th)))
    c = -d * (snout - mid)
    v, om = d * v0, math.radians(spin)
    dl, out, most = ys[1] - ys[0], [], 0
    for i in range(int(long / dt) + 1):
        d, n = np.array((math.cos(th), math.sin(th))), np.array((-math.sin(th), math.cos(th)))
        at = c + np.outer(r, d)
        under = np.clip(0.5 - at[:, 1] / wide, 0, 1)
        p = c - d * mid
        out.append((i * dt, p[0], p[1], math.degrees(th)))
        most = max(most, float((at[:, 1] > 0).mean()))
        speed = v @ n + om * r
        side = -0.5 * 1025 * 1.1 * wide * dl * speed * np.abs(speed) * under
        go = v @ d
        push = 0.7 * M_ * under[0] if go > 0 and i * dt < 0.8 else 0
        F = np.array((0, -9.81)) * M_ + np.array((0, 9.81)) * (m @ under) + n * side.sum() + d * (push - 0.5 * 1025 * 0.05 * 1.25 * go * abs(go) * under.mean())
        turn = (9.81 * m * under * r).sum() * d[0] + (side * r).sum()
        v, om = v + F / (M_ * (1 + 0.15 * under.mean())) * dt, om + turn / (inertia * (1 + 0.5 * under.mean())) * dt
        c, th = c + v * dt, th + om * dt
    return np.array(out), most, M_


class Bound:
    """The line of its leaps, going fast: thrown up, falling freely while its middle is out, and turned round under water. From the deepest point of one to that of the next."""
    TIP = 34.0                                                       # degrees it leaves the water

    def __init__(self):
        up = RUSH * math.tan(math.radians(self.TIP))
        self.air = 2 * up / 9.81
        self.sea = SPRAY - self.air
        self.deep = up * self.sea / math.pi
        self.high = up * up / 2 / 9.81
        self.up = up
        t = np.arange(0, SPRAY + 1e-9, 1 / 480)
        z = np.array([self.height(q) for q in t])
        y = RUSH * t
        s = np.concatenate([[0], np.cumsum(np.hypot(np.diff(y), np.diff(z)))])
        self.long, self.s, self.y, self.z, self.t = s[-1], s, y, z, t

    def height(self, t):
        t = t % SPRAY
        h = self.sea / 2
        if h < t < h + self.air:
            q = t - h
            return self.up * q - 9.81 * q * q / 2
        q = t + h if t <= h else t - h - self.air                    # since it went under
        return -self.up * self.sea / math.pi * math.sin(math.pi * q / self.sea)

    def __call__(self, s):
        k = math.floor(s / self.long)
        q = s - k * self.long
        return Vector((0, k * RUSH * SPRAY + float(np.interp(q, self.s, self.y)), float(np.interp(q, self.s, self.z))))

    def at(self, t):
        k = math.floor(t / SPRAY)
        return k * self.long + float(np.interp(t - k * SPRAY, self.t, self.s))


# ---------------------------------------------------------------- the clips

class Poser:
    where, point = H.Poser.where, H.Poser.point

    def __init__(self):
        self.heads, _, self.parents = skeleton()
        self.heads = {k: Vector(v) for k, v in self.heads.items()}
        self.lines, self.facts, self.ways, self.sways = {}, {}, {}, {}
        self.lines["breathe"] = self.hump(-0.30, 8.0, (3.9, 3.9), None, None)
        self.lines["pop"] = self.hump(0.0, 7.0, (3.2, 3.2), None, None)
        self.lines["dive"] = self.hump(-0.20, 8.0, (3.9, 0), None, -STEEP["dive"])
        self.lines["rise"] = self.hump(-0.28, 8.0, (0, 3.9), STEEP["rise"], None)
        self.bound = Bound()
        self.sim, self.facts["out"], self.facts["mass"] = leap()

    def hump(self, top, apex, wide, up, down):
        """A line over the surface, highest (`top`) `apex` meters along it. up or down: degrees of a straight way in or out; None: from or to level, DEPTH down, as steeply as that takes."""
        rise, bend = top + DEPTH, 2.7

        def turns(a, b):
            t = [(-99, 0 if up is None else up)]
            if up is None:
                w = wide[0]
                t += [(apex - 2 * w, 0)] + [(apex - 2 * w + 2 * w * q, a * math.sin(math.pi * q) ** 2) for q in np.linspace(0.05, 0.95, 19)]
            else:
                t += [(apex - bend, up)] + [(apex - bend + bend * q, up * (1 - H.smooth(0, 1, q))) for q in np.linspace(0.05, 0.95, 12)]
            t.append((apex, 0))
            if down is None:
                w = wide[1]
                t += [(apex + 2 * w * q, -b * math.sin(math.pi * q) ** 2) for q in np.linspace(0.05, 0.95, 19)] + [(apex + 2 * w, 0), (199, 0)]
            else:
                t += [(apex + bend * q, down * H.smooth(0, 1, q)) for q in np.linspace(0.05, 0.95, 12)] + [(apex + bend, down), (199, down)]
            return t
        lo, hi = 2.0, 60.0
        for _ in range(26):                                          # as steep as brings it to the right height
            q = (lo + hi) / 2
            ln = Line(0, 0, turns(q, q), 0.02, 14, 40)
            got = (ln(apex).z - ln(apex - 2 * wide[0]).z) if up is None else (ln(apex).z - ln(apex + 2 * wide[1]).z)
            lo, hi = (q, hi) if got < rise else (lo, q)
        self.facts[f"slope {top}"] = round(q, 1)
        ln = Line(0, 0, turns(q, q), 0.02, 14, 40)
        return Line(-ln(0).y, top - ln(apex).z, turns(q, q), 0.02, 14, 40)

    # ------------------------------------------------------------ from a pose to the bones
    def solve(self, p):
        world = {n: rot(Z, p.yaw[i]) @ rot(X, p.pitch[i]) @ rot(Y, p.roll[i]) for n, i in IX.items()}
        out = {n: (world[self.parents[n]].inverted() @ world[n] if n != "pelvis" else world[n]) for n in NAMES}
        for k, (s, t) in enumerate(((1, "R"), (-1, "L"))):
            q = p.arms[k]
            out["arm" + t] = q if s > 0 else Quaternion((q.w, q.x, -q.y, -q.z))
            ax = Vector((ARM_D.x * s, ARM_D.y, ARM_D.z)).cross(Vector((ARM_N.x * s, ARM_N.y, ARM_N.z)))
            out["hand" + t] = Quaternion(ax, math.radians(p.bend[k] * 0.7))
            out["lobe" + t], out["tip" + t] = rot(Y, s * p.flex * 0.8), rot(Y, s * p.flex)
        f = getattr(p, "fin", 0.0)
        for (n, _), share in zip(FINS, (0.10, 0.35, 0.55)):
            out[n] = rot(Y, f * share)
        return out, p.P.copy(), {}

    # ------------------------------------------------------------ over the surface
    def over(self, name, t, long, calm, bent=None):
        """Along its line, strokes easing off between the times `calm`. Begins and ends as `swim`."""
        p = threaded(self.lines[name], SWIM * t)
        if bent:
            bent(t, p)
        a, b, c, d = calm
        k = 1 - (ease(a, b, t) - ease(c, d, t))
        stroke(p, t / BEAT, 0.30 + 0.70 * k)
        w = sin(t / BEAT - 0.1) * k
        p.arms, p.bend = [carry(46 + 3 * w + 12 * (1 - k), -30 + 4 * w, 3 * w)] * 2, [-5 * w] * 2
        if name not in self.ways:
            self.ways[name] = self.lines[name](0), self.lines[name](SWIM * long)
        a, b = self.ways[name]
        p = mixed(swim(t, a, STEEP["rise"] if name == "rise" else 0), p, ease(0, 1.0, t))
        return mixed(p, swim(t - long, b, -STEEP["dive"] if name == "dive" else 0), ease(long - 1.2, long - 0.05, t))

    def breathe(self, t):
        return self.over("breathe", t, 8, (1.6, 2.8, 5.2, 7.0))

    def pop(self, t):
        """The breath of a small one: head and all thrown out, and down with a slap of the chin."""
        def nod(t, p):
            k = ease(1.1, 2.0, t) - ease(2.5, 3.2, t)
            for n, v in (("head", 17), ("neck", 13), ("chest", 6)):
                p.pitch[IX[n]] += v * k
        return self.over("pop", t, 8, (1.4, 2.4, 4.6, 6.4), nod)

    def dive(self, t):
        """Its back humped high, the tail stock drawn up after it: down for minutes."""
        def hump(t, p):
            k = ease(3.6, 4.8, t) - ease(5.4, 7.0, t)
            for i, n in enumerate(REAR):
                p.pitch[IX[n]] -= (2, 5, 7, 6, 2, -10)[i] * k
        return self.over("dive", t, 8, (1.6, 2.8, 5.8, 7.4), hump)

    def rise(self, t):
        return self.over("rise", t, 8, (1.8, 3.0, 5.2, 7.0))

    # ------------------------------------------------------------ going fast
    HASTE = 4.0

    def fast(self, t, much=1.0):
        """Leaping along: three strokes to a leap, all but idle in the air."""
        b = self.bound
        p = threaded(b, b.at(t), 0.42)
        q = t % SPRAY
        h = b.sea / 2
        out = ease(h - 0.15, h + 0.2, q) - ease(h + b.air - 0.05, h + b.air + 0.35, q)
        # the strokes run through quicker under water, and hang while it's out
        u = 3 * t / SPRAY - 0.10 * math.sin(math.tau * t / SPRAY) * 1.6
        stroke(p, u, 1.12 * (1 - 0.72 * out), U=RUSH, T=SPRAY / 3)
        w = sin(u - 0.1) * (1 - out)
        p.arms, p.bend = [carry(60 + 2 * w - 14 * out, -26 + 3 * w)] * 2, [-4 * w] * 2
        return p

    def porpoise(self, t):
        p = self.fast(t)
        p.P.y -= RUSH * t
        return p

    def pace(self, t, back=False):
        """Between swimming along and leaping: how far on, strokes."""
        T = self.HASTE
        k = lambda q: q ** 3 - q ** 4 / 2  # noqa: E731 (what 3q² - 2q³ adds up to)
        q = min(max(t / T, 0), 1)
        fast = 3 / SPRAY * (1 - 0.10 * 1.6 * math.tau / 3)           # strokes a second at the bottom of a leap
        a, b, f0, f1 = (SWIM, RUSH, 1 / BEAT, fast) if not back else (RUSH, SWIM, fast, 1 / BEAT)
        y, u = a * t + (b - a) * T * k(q), f0 * t + (f1 - f0) * T * k(q)
        whole = f0 * T + (f1 - f0) * T * 0.5
        u += (round(whole) - whole) * H.smooth(0, 1, q)
        return y, u

    def change(self, t, back):
        T = self.HASTE
        y, u = self.pace(t, back)
        k = ease(0, T, t) if not back else 1 - ease(0, T, t)
        deep = -DEPTH + (-self.bound.deep + DEPTH) * k
        p = stroke(Pose((0, y, deep)), u, 1.0 + 0.12 * k, U=SWIM + (RUSH - SWIM) * k, T=BEAT + (SPRAY / 3 - BEAT) * k)
        w = sin(u - 0.1)
        p.arms, p.bend = [carry(46 + 14 * k + 3 * w, -30 + 4 * k + 4 * w, 3 * w * (1 - k))] * 2, [-5 * w] * 2
        go = self.fast(t if back else t - T)
        go.P.y += 0 if back else RUSH * T * 0 + self.pace(T, False)[0]
        slow_ = swim(t, (0, 0, -DEPTH)) if not back else swim(t - T, (0, self.pace(T, True)[0], -DEPTH))
        a, b = (slow_, go) if not back else (go, slow_)
        return mixed(mixed(a, p, ease(0, 0.7, t)), b, ease(T - 0.7, T, t))

    def rush(self, t):
        return self.change(t, False)

    def slow(self, t):
        return self.change(t, True)

    # ------------------------------------------------------------ at rest, and from it
    def adrift(self, t, long, stop=2.0):
        """How far it has drifted: at DRIFT, to a stop while it does what it does, and on again."""
        f = lambda q: q - (q / stop) ** 3 * stop + (q / stop) ** 4 * stop / 2 if q < stop else stop / 2  # noqa: E731
        return DRIFT * (f(t) + (stop / 2 - f(max(long - t, 0)) if t > long - stop else 0))

    def resting(self, t, long, p, inn=1.6, out=2.0):
        """A pose of its own between two of `rest`."""
        go = self.adrift(t, long)
        end = self.adrift(long, long)
        p.P.y += go
        a, b = rest(t, (0, go, 0)), rest(t - long, (0, go, 0))
        if t <= 0:
            a = rest(t, (0, DRIFT * t, 0))
        if t >= long:
            b = rest(t - long, (0, end + DRIFT * (t - long), 0))
        return mixed(mixed(a, p, ease(0, inn, t)), b, ease(long - out, long, t))

    def spyhop(self, t):
        """Up on end till its eyes are well out, a look round, and it slips back."""
        long = 13.0
        k = ease(0.7, 4.2, t) - ease(7.8, 11.8, t)
        p = Pose((0, 0.4 * k, -AFLOAT + (-1.18 + AFLOAT) * k))
        for i, n in enumerate(NAMES):
            late = 0.07 * abs(i - 6)
            q = ease(0.7 + late, 4.2 + late * 0.6, t) - ease(7.8 + 0.06 * i, 11.3 + 0.05 * i, t)
            p.pitch[i] = DROOP[n] * (1 - q) + (82 + 2.0 * (i < 3)) * q
        p.roll += 42 * keyed(t, [(3.6, 0), (5.0, 1), (5.5, 1), (7.2, -0.9), (7.7, -0.9), (9.8, 0)])
        stroke(p, t / 2.6, 0.30 * k, T=2.6)                          # treading water
        p.P.z += 0.07 * sin(t / 2.6) * k
        w = sin(t / 2.6)
        p.arms = [carry(36, -42).slerp(arm(14 + 10 * w, -6), k), carry(36, -42).slerp(arm(14 - 10 * w, -6), k)]
        p.bend = [-8 * k * sin(t / 2.6 + 0.2), 8 * k * sin(t / 2.6 + 0.2)]
        return self.resting(t, long, p)

    BEATS = (3.6, 5.9, 8.2)
    RAISED = dict(head=-12, neck=-16, chest=-21, pelvis=-28, loin=-38, rump=-48, stern=-55, tail1=-55, tail2=-47, fluke=-20)
    STRUCK = dict(head=-9, neck=-11, chest=-13, pelvis=-16, loin=-19, rump=-18, stern=-13, tail1=-7, tail2=-2, fluke=6)

    def lobtail(self, t):
        """Its tail up in the air, and down flat on the water, three times."""
        long = 12.5
        up = ease(0.6, 2.7, t) - ease(9.0, 11.8, t)
        a, b, r = (np.array([d[n] for n in NAMES], dtype=float) for d in (self.RAISED, self.STRUCK, DROOP))
        p = Pose((0, 0.25 * up, 0))
        whip, T = 0, 0.62                                            # s it takes to come down: as if it fell from there
        for i, n in enumerate(NAMES):
            fall = 0.0
            for at in self.BEATS:
                late = max(i - 3, 0) * 0.022
                x = min(max((t - (at - T + late)) / (T - late * 0.4), 0), 1) ** 2.0
                fall = max(fall, x * (1 - ease(at + 0.35 + late * 2, at + 1.6 + late * 2, t)))
            v = a[i] + (b[i] - a[i]) * fall
            p.pitch[i] = r[i] + (v - r[i]) * up
            whip = fall
        for at in self.BEATS:
            p.pitch[IX["fluke"]] += up * (-24 * math.exp(-(((t - at + 0.21) / 0.17) ** 2)) + 20 * math.exp(-(((t - at - 1.0) / 0.35) ** 2)))
            p.flex += up * (-11 * math.exp(-(((t - at + 0.13) / 0.15) ** 2)) + 9 * math.exp(-(((t - at - 0.95) / 0.4) ** 2)))
        p.P.z = -AFLOAT - 0.52 * up + 0.10 * up * whip
        p.arms = [carry(36, -42).slerp(arm(16, -28, -10), up)] * 2
        return self.resting(t, long, p)

    # ------------------------------------------------------------ the breach
    RUN = 2.4                                                        # s of speeding up under water
    BREACH = 12.0

    def approach(self):
        """The way up, worked back from where it leaves the water: [(t, y, z, degrees tipped)]."""
        _, y, z, th0 = self.sim[0]
        th, rows, dt = th0, [], 1 / 240
        n = round(self.RUN / dt)
        for i in range(n + 1):
            t = self.RUN - i * dt
            rows.append((t, y, z, th))
            q = t / self.RUN
            th = STEEP["breach"] + (th0 - STEEP["breach"]) * H.smooth(0.12, 1.0, q)
            v = SWIM + (EXIT - SWIM) * H.smooth(0.0, 1.05, q)
            y, z = y - math.cos(math.radians(th)) * v * dt, z - math.sin(math.radians(th)) * v * dt
        return np.array(rows[::-1])

    def breach(self, t):
        """Out of the water all but its flukes, turning in the air, and down on its side."""
        if not hasattr(self, "way"):
            a, b = self.approach(), self.sim[1:].copy()
            b[:, 0] += self.RUN
            v, more = (b[-1] - b[-61]) / (b[-1, 0] - b[-61, 0]), np.arange(1, 240 * 8) / 240                   # and afterward it glides to a stop
            w = np.concatenate([a, b, np.stack([b[-1, 0] + more] + [b[-1, i] + v[i] * 1.0 * (1 - np.exp(-more / 1.0)) for i in (1, 2, 3)], axis=1)])
            w[:, 1] -= w[0, 1]
            self.way = w
        w, T0, long = self.way, self.RUN, self.BREACH
        at = lambda q: [float(np.interp(q, w[:, 0], w[:, i])) for i in (1, 2, 3)]  # noqa: E731
        y, z, _ = at(t)
        p = Pose((0, y, z))
        air = ease(T0 - 0.2, T0 + 0.7, t) - ease(T0 + 1.5, T0 + 2.4, t)
        for i, n in enumerate(NAMES):
            c = AT[n] if n in REAR else FORE_ENDS[n]
            p.pitch[i] = at(t - 0.030 * max(i - 3, 0))[2] + air * (3.0 * c if c > 0 else 3.4 * c)              # its back bent hollow
            late = 0.035 * i
            p.roll[i] = 112 * ease(T0 - 0.35 + late, T0 + 1.9 + late, t) - 112 * ease(T0 + 3.0 + late, T0 + 6.4 + late, t)
        k = 1 - ease(T0 + 0.1, T0 + 0.7, t)
        stroke(p, t / BEAT + max(t - 0.3, 0) ** 2 * 0.17, k, U=5.0, T=1.2)
        q = carry(46, -30).slerp(arm(70, -16), ease(0.2, 1.2, t)).slerp(arm(14, 14), ease(T0 + 0.2, T0 + 1.1, t)).slerp(arm(42, -8), ease(T0 + 1.8, T0 + 3.4, t))
        p.arms, p.bend = [q, q.slerp(arm(24, -10), 0.6 * air)], [-10 * air] * 2
        p = mixed(swim(t, (0, 0, w[0, 2]), STEEP["breach"]), p, ease(0, 0.8, t))
        on = swim(t - long, (0, w[-1, 1] + 7.0, -DEPTH))             # down there it rights itself and swims on
        k = ease(T0 + 2.6, long - 0.6, t)
        on.roll = p.roll.copy()
        q = mixed(p, on, k)
        if 0 < k < 1:                                                # a little deeper on the way, all its bulk having gone in
            q.P.z -= 0.9 * math.sin(math.pi * k)
            q.pitch -= 9 * math.sin(math.tau * k)
        return q

    # ------------------------------------------------------------ the fin
    def sway(self, name, long, fn):
        """How far its fin is bent to the side all through a clip, in degrees at the tip: a springy thing, pushed over by the water when it's rolled through it, and by its own weight once it's out."""
        if name in self.sways:
            return self.sways[name]
        dt, loop = 1 / 240, name not in ONCE
        n = round(long / dt)
        i = IX["pelvis"]
        poses = [fn(k * dt) for k in range(n + 1)]
        roll = np.radians([p.roll[i] for p in poses])
        tip = np.radians([p.pitch[i] for p in poses])
        P = np.array([p.P for p in poses])
        turn = np.gradient(roll, dt)
        V = np.gradient(P, dt, axis=0)
        high = P[:, 2] - (DEPTH if name == "swim" else 0) + (RIDGE + 0.55) * np.cos(roll) * np.cos(tip)                                           # the middle of the fin over the water
        wet = 1 - np.array([H.smooth(-0.35, 0.35, h) for h in high])
        side = turn * (RIDGE + 0.75) - V[:, 2] * np.sin(roll)                                                 # how fast it goes sideways, m/s
        t = np.arange(n + 1) * dt
        flow = 1.3 * np.sin(math.tau * t / (long if loop else BEAT * round(long / BEAT)) * (round(long / BEAT) if name != "rest" else 2)) * (wet if name != "rest" else 0.6)
        come = np.zeros(n + 1)                                       # the shiver when it breaks out of the water
        for k in np.nonzero((high[1:] > 0) & (high[:-1] <= 0))[0]:
            q = t - t[k]
            come += np.where(q > 0, 3.6 * np.exp(-q / 0.5) * np.sin(math.tau * q * 1.5), 0)
        want = np.clip(-4.2 * side * np.abs(side), -26, 26) * wet + 11 * np.sin(roll) * (1 - wet) + flow + come
        f, v, out = want[0], 0.0, np.zeros(n + 1)
        for _ in range(4 if loop else 1):                            # (a loop: until it repeats itself)
            for k in range(n + 1):
                out[k] = f
                w0, z = math.tau * (1.7 - 0.5 * wet[k]), 0.22 + 0.75 * wet[k]
                v += (w0 * w0 * (want[k] - f) - 2 * z * w0 * v) * dt
                f += v * dt
        if loop:
            out += (out[0] - out[-1]) * np.linspace(0, 1, n + 1)
        self.sways[name] = out
        return out

    def flow(self, name, t):
        """The fin's bend where another clip takes over: as it is in `swim`, `porpoise` or `rest` there."""
        long, fn = self.raw[name]
        s = self.sway(name, long, fn)
        return float(np.interp((t % long) * 240, np.arange(len(s)), s))

    BETWEEN = {"rush": ("swim", "porpoise"), "slow": ("porpoise", "swim"), "spyhop": ("rest", "rest"), "lobtail": ("rest", "rest")}

    def finned(self, name, t):
        long, fn = self.raw[name]
        p = fn(t)
        s = self.sway(name, long, fn)
        f = float(np.interp((t % long if name not in ONCE else min(max(t, 0), long)) * 240, np.arange(len(s)), s))
        if name in ONCE:
            a, b = self.BETWEEN.get(name, ("swim", "swim"))
            f = self.flow(a, t) + (f - self.flow(a, t)) * ease(0, 0.8, t)
            g = self.flow(b, t - long)
            f += (g - f) * ease(long - 0.9, long, t)
        p.fin = f
        return p

    # ------------------------------------------------------------
    def list(self):
        """(name, seconds, fn(seconds) giving a Pose)"""
        self.raw = {"swim": (BEAT, lambda t: swim(t, U=0)), "rest": (RESTS, rest), "breathe": (8.0, self.breathe), "pop": (8.0, self.pop), "dive": (8.0, self.dive), "rise": (8.0, self.rise),
                    "rush": (self.HASTE, self.rush), "porpoise": (SPRAY, self.porpoise), "slow": (self.HASTE, self.slow), "spyhop": (13.0, self.spyhop), "lobtail": (12.5, self.lobtail), "breach": (self.BREACH, self.breach)}
        for name, (long, _) in self.raw.items():
            yield name, long, (lambda t, name=name: self.finned(name, t))


def animate(ob, poser):
    """Key every clip onto the skeleton. Returns { name: seconds }. (humpback_moves.animate(), at 30 pictures a second and without a throat to swell.)"""
    import bpy
    bpy.context.scene.render.fps = FPS
    rest_ = {b.name: b.matrix_local.to_quaternion() for b in ob.data.bones}
    ob.animation_data_create()
    made = {}
    for name, seconds, fn in poser.list():
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        ob.animation_data.action = act
        frames, last = round(seconds * FPS), {}
        assert abs(frames / FPS - seconds) < 1e-6, name
        for i in range(frames + 1):
            turns, shift, _ = poser.solve(fn(i / FPS))
            for b, q in turns.items():
                pb = ob.pose.bones[b]
                pb.rotation_mode = "QUATERNION"
                r = rest_[b].inverted() @ q @ rest_[b]
                if b in last and last[b].dot(r) < 0:
                    r.negate()
                last[b] = r.copy()
                pb.rotation_quaternion = r
                pb.keyframe_insert("rotation_quaternion", frame=i)
            pb = ob.pose.bones["pelvis"]
            pb.location = rest_["pelvis"].inverted() @ shift
            pb.keyframe_insert("location", frame=i)
        made[name] = frames / FPS
        print(f"{name}: {frames} frames")
    for pb in ob.pose.bones:
        pb.matrix_basis = Matrix.Identity(4)
    return made


# ---------------------------------------------------------------- measuring

MARKS = [("head", (0, 2.95, 0)), ("head", (0, 2.3, 0.4)), ("neck", (0.4, 1.4, 0)), ("pelvis", (0, 0, 0)), ("fin3", (0, -0.2, 1.95)), ("rump", (0, -1.4, 0.4)), ("tail2", (0, -2.8, 0)), ("fluke", (0, -3.3, 0)),
         ("tipR", (0.84, -3.45, 0)), ("tipL", (-0.84, -3.45, 0)), ("handR", tuple(J["shoulder"] + np.array(ARM_D) * ARM)), ("handL", tuple((J["shoulder"] + np.array(ARM_D) * ARM) * (-1, 1, 1)))]


def check():
    """How well loops close and one clip runs on into the next, in place and in speed, at twelve points on the body."""
    po = Poser()
    clips = {n: (long, fn) for n, long, fn in po.list()}
    print("facts", po.facts, "leap: air", round(po.bound.air, 3), "s, high", round(po.bound.high, 2), "deep", round(po.bound.deep, 2))

    def marks(fn, t, go=0.0, tip=0.0, up=0.0, back=None):
        """The marks at t, the root going along at `go` m/s, tipped so."""
        o, P, _ = po.solve(fn(t))
        r = math.radians(tip)
        q = rot(X, tip)
        off = Vector((0, math.cos(r), math.sin(r))) * go * t + Vector((0, 0, up))
        A = [q @ po.point(o, P, b, at) + off for b, at in MARKS]
        return np.array(A)
    e = 1e-3
    worst = [0, 0]

    def compare(what, a, b):
        d = a[1] - b[1]
        d -= d[3]                                                    # (where it stands in the sea is the game's to say; its height is not)
        d[:, 2] += (a[1] - b[1])[3, 2]
        va, vb = (a[2] - a[0]) / (2 * e), (b[2] - b[0]) / (2 * e)
        g, v = np.abs(d).max(), np.linalg.norm(va - vb, axis=1).max()
        worst[0], worst[1] = max(worst[0], g), max(worst[1], v)
        print(f"  {what}: {g * 1000:.3f} mm, {v:.4f} m/s")
    loops = {"swim": (SWIM, -DEPTH), "rest": (DRIFT, 0), "porpoise": (RUSH, 0)}
    for n, (go, up) in loops.items():
        long, fn = clips[n]
        three = lambda t0: [marks(fn, t0 + k * e, go, 0, up) for k in (-1, 0, 1)]  # noqa: E731
        compare(f"{n} closes", three(long), three(0))
    for n in ONCE:
        long, fn = clips[n]
        a, b = {"rush": ("swim", "porpoise"), "slow": ("porpoise", "swim"), "spyhop": ("rest", "rest"), "lobtail": ("rest", "rest")}.get(n, ("swim", "swim"))
        for which, t0, side in ((a, 0, "from"), (b, long, "to")):
            go, up = loops[which]
            tip = {("rise", "from"): STEEP["rise"], ("dive", "to"): -STEEP["dive"], ("breach", "from"): STEEP["breach"]}.get((n, side), 0)
            lf = clips[which][1]
            if which == "swim":
                up = fn(t0).P.z - (rot(X, tip) @ lf(0).P).z
            compare(f"{n} {side} {which}", [marks(fn, t0 + k * e) for k in (-1, 0, 1)], [marks(lf, k * e, go, tip, up) for k in (-1, 0, 1)])
    print(f"worst: {worst[0] * 1000:.3f} mm, {worst[1]:.4f} m/s")
    # nothing goes faster than it could: the speediest any point moves, and the hardest its middle is pulled about while out of the water
    for n, (long, fn) in clips.items():
        ts = np.arange(0, long, 1 / 60)
        A = np.array([marks(fn, t, loops.get(n, (0, 0))[0]) for t in ts])
        V = np.linalg.norm(np.diff(A, axis=0), axis=2) * 60
        bend = np.array([np.abs(np.diff(fn(t).pitch)).max() for t in ts])
        fin = np.array([fn(t).fin for t in ts])
        i, j = np.unravel_index(V.argmax(), V.shape)
        print(f"  {n}: fastest {V.max():.1f} m/s ({MARKS[j][0]} at {ts[i]:.2f} s), highest {A[:, :, 2].max() - (DEPTH if n == 'swim' else 0):.2f}, lowest {A[:, :, 2].min():.2f} m, most bent between two pieces {bend.max():.0f}°, fin {fin.min():.1f} to {fin.max():.1f}°")
    z = np.array([clips["breach"][1](t).P.z for t in np.arange(0, 12, 1 / 240)])
    acc = np.diff(z, 2) * 240 ** 2
    print("breach: middle highest", round(z.max(), 2), "m at", round(z.argmax() / 240, 2), "s; pulled down there at", round(-acc[z.argmax() - 24:z.argmax() + 24].mean(), 2), "m/s²")
