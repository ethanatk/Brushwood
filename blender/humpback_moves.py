"""How a humpback whale moves: forty tons, so everything takes its time.

Life size, in meters, for a whale of 13.8 m (size 1). +X its right, +Y ahead, +Z up; as sculpted it lies straight and level, the middle of its body at z = 0.
Every piece of the back is told which way to point in the world (pitch, yaw, roll), not against the piece before it, so that a pose reads as it looks. Where the
long body goes over the surface it is threaded along a line, every part passing the same place one after another. A breach is worked out from gravity, the water
it pushes aside and the drag on what is still in it (see leap()), so it rises and falls as fast as a real one.
"""
import math

from mathutils import Matrix, Quaternion, Vector
import numpy as np

import bigfoot_moves as B
from bigfoot_moves import X, Y, Z, cos, rot, sin, smooth
from otter_moves import Line

FPS = 20
LONG = 13.8                                                          # m, tip of the snout to the notch of the flukes

# (how far along it, half its width there, its top, its underside), the lower jaw included, the rostrum not
SECT = [(-7.10, 0.05, 0.03, -0.03), (-6.80, 0.12, 0.12, -0.11), (-6.30, 0.18, 0.28, -0.27), (-5.50, 0.27, 0.41, -0.37), (-4.50, 0.45, 0.57, -0.50), (-3.40, 0.70, 0.78, -0.68),
        (-2.30, 0.97, 1.00, -0.92), (-1.20, 1.23, 1.14, -1.18), (0.00, 1.44, 1.20, -1.40), (1.20, 1.52, 1.16, -1.50), (2.30, 1.47, 1.04, -1.46), (3.30, 1.34, 0.88, -1.34),
        (4.30, 1.18, 0.66, -1.16), (5.20, 0.93, 0.42, -0.94), (5.90, 0.62, 0.26, -0.70), (6.30, 0.34, 0.12, -0.46), (6.50, 0.12, 0.0, -0.24)]

# where each piece of the back begins, from the head to the flukes (its joint), and how gently one runs over into the next
CHAIN = [("head", 3.05, 0.55), ("neck", 2.10, 0.70), ("chest", 0.85, 0.80), ("pelvis", 0.0, 0.0), ("loin", -0.95, 0.80), ("rump", -2.15, 0.75), ("stern", -3.30, 0.65), ("tail1", -4.35, 0.55),
         ("tail2", -5.35, 0.50), ("fluke", -6.45, 0.40)]
NAMES = [n for n, _, _ in CHAIN]
AT = {n: y for n, y, _ in CHAIN}
FRONT, REAR = ("chest", "neck", "head"), ("loin", "rump", "stern", "tail1", "tail2", "fluke")
NOTCH = -7.35

J = {k: np.array(v, dtype=float) for k, v in {                       # the right side; the left is its mirror
    "jaw": (0, 3.42, -0.22), "shoulder": (1.22, 2.25, -0.62), "eye": (1.215, 3.42, -0.16),
}.items()}
ARM_D, ARM_N = Vector((0.80, -0.54, -0.26)).normalized(), Vector((0.30, 0.02, 0.95))          # how the right flipper lies as sculpted: the way it points, and out of its upper face
ARM_N = (ARM_N - ARM_D * ARM_N.dot(ARM_D)).normalized()
ARM = 4.15                                                           # m long: 0.30 of the whale
BENDS = (1.25, 2.55)                                                 # how far out along it a flipper bends
TIPS = (0.95, 1.65)                                                  # and how far out the flukes do
POUCH = (("pouch1", 4.75, -0.25), ("pouch2", 3.10, -0.20), ("pouch3", 1.15, -0.15))           # middles from which the throat swells: name, how far along, how high


def along(y, i):
    """The section's i-th measure at y, smooth between those given (Catmull-Rom)."""
    y = min(max(y, SECT[0][0]), SECT[-1][0])
    k = next(j for j in range(len(SECT) - 1) if y <= SECT[j + 1][0])
    a, b = SECT[k], SECT[k + 1]
    z, c = SECT[max(k - 1, 0)], SECT[min(k + 2, len(SECT) - 1)]
    w = b[0] - a[0]
    t = (y - a[0]) / w
    m0 = (b[i] - z[i]) / (b[0] - z[0]) * w
    m1 = (c[i] - a[i]) / (c[0] - a[0]) * w
    return (2 * t ** 3 - 3 * t * t + 1) * a[i] + (t ** 3 - 2 * t * t + t) * m0 + (3 * t * t - 2 * t ** 3) * b[i] + (t ** 3 - t * t) * m1


def skeleton():
    heads, tails, parents = {}, {}, {}

    def bone(n, a, b, parent):
        heads[n], tails[n], parents[n] = tuple(float(v) for v in a), tuple(float(v) for v in b), parent
    p = lambda y: np.array((0, y, 0.0))  # noqa: E731
    bone("root", p(0), p(1), None)
    bone("pelvis", p(0), p(0.6), "root")                             # carries it all, from its middle (its name is for animate())
    up = "pelvis"
    for n, m in zip(FRONT, (*FRONT[1:], None)):
        bone(n, p(AT[n]), p(AT[m] if m else 5.5), up)
        up = n
    up = "pelvis"
    for n, m in zip(REAR, (*REAR[1:], None)):
        bone(n, p(AT[n]), p(AT[m] if m else NOTCH), up)
        up = n
    bone("jaw", J["jaw"], J["jaw"] + (0, 2.4, 0), "head")
    for (n, y, z), up in zip(POUCH, ("jaw", "head", "chest")):
        bone(n, (0, y, z), (0, y + 0.5, z), up)
    for s, t in ((1, "R"), (-1, "L")):
        m, d = np.array((s, 1, 1)), np.array(ARM_D)
        up = "neck"
        for n, a, b in (("arm", 0, BENDS[0]), ("palm", BENDS[0], BENDS[1]), ("hand", BENDS[1], ARM)):
            bone(n + t, (J["shoulder"] + d * a) * m, (J["shoulder"] + d * b) * m, up)
            up = n + t
        up = "fluke"
        for n, a, b in (("lobe", TIPS[0], TIPS[1]), ("tip", TIPS[1], 2.35)):
            bone(n + t, np.array((a, -6.85, 0)) * m, np.array((b, -7.1, 0)) * m, up)
            up = n + t
    return heads, tails, parents


def rig(parents, heads, tails):
    ob = B.rig(parents, heads, tails)
    ob.data.name = "humpback"
    return ob


# ---------------------------------------------------------------- poses

SWIM, BEAT = 2.4, 4.0                                                # m/s and seconds a stroke (Gough et al. 2019: 2.6 m/s, 0.25 a second, the flukes going 2.63 m up and down)
DEPTH = 2.9                                                          # m its middle is under the surface between breaths
AFLOAT = 0.86                                                        # and as it lies resting
STEEP = {"dive": 38, "deep": 62, "rise": 36, "lunge": 60, "breach": 34}      # degrees it is tipped where such a clip ends or begins
ONCE = ("breathe", "dive", "deep", "rise", "slap", "lobtail", "spyhop", "lunge", "breach")
SPEEDS = {"swim": SWIM}
EXIT = 8.1                                                           # m/s its snout leaves the water in a breach (Segre et al. 2020: 8.1 for a whale of 14.8 m)
N = len(NAMES)
IX = {n: i for i, n in enumerate(NAMES)}
FORE_ENDS = {"head": 6.2, "neck": AT["head"], "chest": AT["neck"], "pelvis": AT["chest"]}      # the far end of each piece
REAR_ENDS = {n: (AT[m] if m else NOTCH) for n, m in zip(REAR, (*REAR[1:], None))}


def ease(a, b, x):
    return smooth(a, b, x)


def keyed(q, keys):
    """A value at q from [(time, value)], easing through each (monotone cubic, level at the ends)."""
    if q <= keys[0][0]:
        return keys[0][1]
    if q >= keys[-1][0]:
        return keys[-1][1]
    n = len(keys)
    k = next(i for i in range(n - 1) if q <= keys[i + 1][0])
    d = [(keys[i + 1][1] - keys[i][1]) / (keys[i + 1][0] - keys[i][0]) for i in range(n - 1)]

    def slope(i):
        if i in (0, n - 1) or d[i - 1] * d[i] <= 0:
            return 0.0
        return 2 * d[i - 1] * d[i] / (d[i - 1] + d[i])
    (t0, a), (t1, b) = keys[k], keys[k + 1]
    w = t1 - t0
    t = (q - t0) / w
    return (2 * t ** 3 - 3 * t * t + 1) * a + (t ** 3 - 2 * t * t + t) * w * slope(k) + (3 * t * t - 2 * t ** 3) * b + (t ** 3 - t * t) * w * slope(k + 1)


def basis(d, n):
    d = d.normalized()
    n = (n - d * n.dot(d)).normalized()
    return Matrix((d.cross(n), d, n)).transposed().to_quaternion()


REST_ARM = basis(ARM_D, ARM_N)


def arm(back, up, twist=0.0):
    """Where a flipper points, from the right shoulder: degrees behind straight out, degrees up; twist: its front edge down."""
    b, u = math.radians(back), math.radians(up)
    d = Vector((math.cos(u) * math.cos(b), -math.cos(u) * math.sin(b), math.sin(u)))
    n = Vector((-math.sin(u) * math.cos(b), math.sin(u) * math.sin(b), math.cos(u)))
    return Quaternion(d, math.radians(twist)) @ basis(d, n) @ REST_ARM.inverted()


class Pose:
    """P: where its middle is; pitch, yaw, roll: of each piece of the back, degrees in the world; arms: a turn for each flipper (as if both were the right one), and how
    its outer parts bend (degrees, tip up); jaw: degrees open; pouch: 0..1; flex: the flukes' tips, degrees down."""

    def __init__(self, P=(0, 0, 0), pitch=0.0, roll=0.0, yaw=0.0):
        self.P = Vector(P)
        self.pitch, self.roll, self.yaw = (np.full(N, float(v)) for v in (pitch, roll, yaw))
        self.arms, self.bend = [arm(52, -20), arm(52, -20)], [0.0, 0.0]
        self.jaw = self.pouch = self.flex = 0.0

    def set(self, **by):
        """Pitch of some pieces: from the head back."""
        for n, v in by.items():
            self.pitch[IX[n]] = v
        return self


def mixed(a, b, t):
    if t <= 0:
        return a
    if t >= 1:
        return b
    o = Pose()
    o.P = a.P.lerp(b.P, t)
    o.pitch, o.roll, o.yaw = (p + (q - p) * t for p, q in ((a.pitch, b.pitch), (a.roll, b.roll), (a.yaw, b.yaw)))
    o.arms = [p.slerp(q, t) for p, q in zip(a.arms, b.arms)]
    o.bend = [p + (q - p) * t for p, q in zip(a.bend, b.bend)]
    o.jaw, o.pouch, o.flex = (p + (q - p) * t for p, q in ((a.jaw, b.jaw), (a.pouch, b.pouch), (a.flex, b.flex)))
    return o


REACH = [(-7.35, 1.30), (-6.45, 1.02), (-5.35, 0.72), (-4.35, 0.48), (-3.3, 0.29), (-2.15, 0.16), (-0.95, 0.09), (0.0, 0.06), (2.1, 0.09), (6.2, 0.20)]      # how far each part goes up and down with a stroke, m
swing = lambda y: float(np.interp(y, *zip(*REACH)))  # noqa: E731


def stroke(p, u, much=1.0, U=SWIM, T=BEAT):
    """A wave running back along it and lifting its flukes; u: strokes so far."""
    if much == 0:
        return p
    late = lambda y: y / 15.5  # noqa: E731
    h = lambda y: much * swing(y) * sin(u + late(y))  # noqa: E731
    for n in NAMES[:-1]:
        a, b = (-0.95, FORE_ENDS[n]) if n == "pelvis" else (AT[n], FORE_ENDS[n]) if n in FORE_ENDS else (REAR_ENDS[n], AT[n])
        p.pitch[IX[n]] += math.degrees(math.atan2(h(b) - h(a), b - a))
    v = much * swing(-7.0) * math.tau / T * cos(u + late(-7.0))      # how fast the flukes go up
    p.pitch[IX["fluke"]] += math.degrees(math.atan2(v, U)) * 0.72
    p.flex += 9.0 * v / 2.0
    tip = p.pitch[IX["pelvis"]]
    p.P = p.P + rot(X, tip) @ Vector((0, 0, h(0)))
    return p


def threaded(path, s):
    """Its body lying along a line, its middle s meters on."""
    p = Pose(path(s))
    at = {y: path(s + y) for y in {*AT.values(), *FORE_ENDS.values(), *REAR_ENDS.values()}}
    for n in NAMES:
        a, b = (-0.95, FORE_ENDS[n]) if n == "pelvis" else (AT[n], FORE_ENDS[n]) if n in FORE_ENDS else (REAR_ENDS[n], AT[n])
        d = at[b] - at[a]
        p.pitch[IX[n]] = math.degrees(math.atan2(d.z, d.y))
    return p


def swim(t, P=(0, 0, 0), tip=0.0, U=SWIM):
    """Under way; t: seconds since a stroke began. The pose most others begin and end in, moving."""
    r = math.radians(tip)
    p = stroke(Pose(Vector(P) + Vector((0, math.cos(r), math.sin(r))) * U * t, tip), t / BEAT)
    w = sin(t / BEAT - 0.1)
    p.arms = [arm(52 + 3 * w, -20 + 5 * w, 3 * w)] * 2
    p.bend = [-4 * w] * 2
    return p


DROOP = dict(head=3.0, neck=2.0, chest=1.0, pelvis=1.0, loin=3.0, rump=6.0, stern=10.0, tail1=13.0, tail2=15.0, fluke=11.0)
RESTS, BREATH = 16.0, 2.0                                            # s for one breath of a resting whale, and when in it that it blows


def rest(t, P=(0, 0, 0)):
    """Lying at the surface, its back awash, breathing."""
    u = t / RESTS
    p = Pose(Vector(P) + Vector((0, 0, -AFLOAT + 0.10 * cos(u - BREATH / RESTS) + 0.03 * sin(2 * u + 0.1))))
    p.set(**DROOP)
    p.pitch += 0.9 * sin(u + 0.05)
    p.pitch[IX["head"]] += 2.0 * cos(u - BREATH / RESTS)
    p.roll += 1.6 * sin(u + 0.4)
    stroke(p, 2 * u, 0.16, T=RESTS / 2)
    w = sin(u + 0.2)
    p.arms = [arm(38 + 6 * w, -38 + 5 * w, 4 * w), arm(38 - 5 * w, -38 + 4 * w, -3 * w)]
    p.bend = [-6 - 4 * sin(u), -6 + 4 * sin(u + 0.3)]
    return p


# ---------------------------------------------------------------- the breach, worked out

def slices(n=46):
    """Its body as disks: (how far along, thickness, how wide)."""
    ys = np.linspace(-7.0, 6.4, n)
    w, a, b = (np.array([along(y, i) for y in ys]) for i in (1, 2, 3))
    return ys, math.pi / 4 * 2 * w * (a - b) * (ys[1] - ys[0]), (w + (a - b) / 2)


def leap(v0=EXIT, tip=64.0, spin=-3.0, long=5.0, dt=1 / 240):
    """From when its snout touches the surface: [(t, y, z, degrees tipped)] of its middle, as a stiff body, and how much of it came out at most.

    Every slice weighs what water does, is held up by what it pushes aside while under, and dragged when it moves sideways through the water (that includes the blow of falling flat).
    Its flukes go on driving as long as they are in the water."""
    ys, vol, wide = slices()
    m = vol * 1025.0
    M_, mid = m.sum(), (m * ys).sum() / m.sum()
    r = ys - mid
    inertia = (m * (r ** 2 + (wide / 4) ** 2)).sum()
    th = math.radians(tip)
    d = np.array((math.cos(th), math.sin(th)))
    c = -d * (6.4 - mid)                                             # its middle, with the snout at the surface
    v, om = d * v0, math.radians(spin)
    dl, out, most = ys[1] - ys[0], [], 0
    for i in range(int(long / dt) + 1):
        d, n = np.array((math.cos(th), math.sin(th))), np.array((-math.sin(th), math.cos(th)))
        at = c + np.outer(r, d)
        under = np.clip(0.5 - at[:, 1] / wide, 0, 1)
        p = c - d * mid
        out.append((i * dt, p[0], p[1], math.degrees(th)))
        most = max(most, float((at[:, 1] > 0).mean()))              # by length, as it was measured on real ones
        speed = v @ n + om * r                                       # each slice's own, sideways
        side = -0.5 * 1025 * 1.1 * wide * dl * speed * np.abs(speed) * under
        go = v @ d
        push = 0.7 * M_ * under[0] if go > 0 and i * dt < 1.2 else 0
        F = np.array((0, -9.81)) * M_ + np.array((0, 9.81)) * (m @ under) + n * side.sum() + d * (push - 0.5 * 1025 * 0.05 * 7.0 * go * abs(go) * under.mean())
        turn = (9.81 * m * under * r).sum() * d[0] + (side * r).sum()
        v, om = v + F / (M_ * (1 + 0.15 * under.mean())) * dt, om + turn / (inertia * (1 + 0.5 * under.mean())) * dt
        c, th = c + v * dt, th + om * dt
    return np.array(out), most


# ---------------------------------------------------------------- the clips

class Poser:
    def __init__(self):
        self.heads, _, self.parents = skeleton()
        self.heads = {k: Vector(v) for k, v in self.heads.items()}
        self.worst = 0
        self.lines, self.facts, self.ways = {}, {}, {}
        self.top = -0.60                                             # how high its middle gets as it rolls over
        # breathe: up from between breaths and back: a hump whose height is right
        self.lines["breathe"] = self.hump(14.4, (6.4, 6.4), None, None)
        self.lines["dive"] = self.hump(14.4, (6.4, 0), None, -STEEP["dive"])
        self.lines["deep"] = self.hump(14.4, (6.4, 0), None, -STEEP["deep"])
        self.lines["rise"] = self.hump(16.0, (0, 6.4), STEEP["rise"], None)
        self.sim, self.facts["out"] = leap()

    def hump(self, apex, wide, up, down):
        """A line over the surface, highest `apex` meters along it. up or down: degrees of a straight way in or out; None: from or to level, DEPTH down, as steeply as that takes."""
        rise = self.top + DEPTH

        def turns(a, b):
            t = []
            if up is None:
                w = wide[0]
                t += [(-99, 0), (apex - 2 * w, 0)] + [(apex - 2 * w + 2 * w * q, a * math.sin(math.pi * q) ** 2) for q in np.linspace(0.05, 0.95, 19)]
            else:
                t += [(-99, up), (apex - 5.0, up)] + [(apex - 5.0 + 5.0 * q, up * (1 - smooth(0, 1, q))) for q in np.linspace(0.05, 0.95, 12)]
            t.append((apex, 0))
            if down is None:
                w = wide[1]
                t += [(apex + 2 * w * q, -b * math.sin(math.pi * q) ** 2) for q in np.linspace(0.05, 0.95, 19)] + [(apex + 2 * w, 0), (199, 0)]
            else:
                t += [(apex + 4.6 * q, down * smooth(0, 1, q)) for q in np.linspace(0.05, 0.95, 12)] + [(apex + 4.6, down), (199, down)]
            return t
        lo, hi = 2.0, 45.0
        for _ in range(26):                                          # as steep as brings it to the right height
            q = (lo + hi) / 2
            ln = Line(0, 0, turns(q, q), 0.04, 30, 60)
            got = (ln(apex).z - ln(apex - 2 * wide[0]).z) if up is None else (ln(apex).z - ln(apex + 2 * wide[1]).z) if down is None else rise
            lo, hi = (q, hi) if got < rise else (lo, q)
        ln = Line(0, 0, turns(q, q), 0.04, 30, 60)
        return Line(-ln(0).y, self.top - ln(apex).z, turns(q, q), 0.04, 30, 60)

    # ------------------------------------------------------------ from a pose to the bones
    def solve(self, p):
        world = {n: rot(Z, p.yaw[i]) @ rot(X, p.pitch[i]) @ rot(Y, p.roll[i]) for n, i in IX.items()}
        out = {n: (world[self.parents[n]].inverted() @ world[n] if n != "pelvis" else world[n]) for n in NAMES}
        for k, (s, t) in enumerate(((1, "R"), (-1, "L"))):
            q = p.arms[k]
            out["arm" + t] = q if s > 0 else Quaternion((q.w, q.x, -q.y, -q.z))
            ax = Vector((ARM_D.x * s, ARM_D.y, ARM_D.z)).cross(Vector((ARM_N.x * s, ARM_N.y, ARM_N.z)))
            for n, m in (("palm", 0.4), ("hand", 0.6)):
                out[n + t] = Quaternion(ax, math.radians(p.bend[k] * m))
            out["lobe" + t], out["tip" + t] = rot(Y, s * p.flex * 0.8), rot(Y, s * p.flex)
        out["jaw"] = rot(X, -p.jaw)
        q = p.pouch
        scale = {"pouch1": (1 + 0.42 * q, 1, 1 + 0.75 * q), "pouch2": (1 + 0.52 * q, 1, 1 + 1.00 * q), "pouch3": (1 + 0.36 * q, 1, 1 + 0.62 * q)}
        return out, p.P.copy(), scale

    def where(self, out, P, name):
        if name == "root":
            return Vector((0, 0, 0)), Quaternion()
        up = self.parents[name]
        a, q = self.where(out, P, up)
        at = a + q @ (self.heads[name] - self.heads[up])
        return (at + P if name == "pelvis" else at), q @ out.get(name, Quaternion())

    def point(self, out, P, bone, at):
        a, q = self.where(out, P, bone)
        return a + q @ (Vector(at) - self.heads[bone])

    # ------------------------------------------------------------ over the surface
    def over(self, name, t, long, s, calm, bent=None):
        """Along its line, strokes easing off between the times `calm`; bent: what else to do to its back. Begins and ends as `swim`."""
        def line(t, s):
            p = threaded(self.lines[name], s)
            if bent:
                bent(t, p)
            return p
        p = line(t, s)
        a, b, c, d = calm
        stroke(p, t / BEAT, 1 - 0.72 * (ease(a, b, t) - ease(c, d, t)))
        w, k = sin(t / BEAT - 0.1), 1 - (ease(a, b, t) - ease(c, d, t))
        p.arms = [arm(52 + 3 * w * k, -20 + 5 * w * k - 8 * (1 - k), 3 * w * k)] * 2
        p.bend = [-4 * w * k] * 2
        if name not in self.ways:
            far = self.gone[-1] if name == "deep" else SWIM * long
            self.ways[name] = self.lines[name](0), self.lines[name](far)
        a, b = self.ways[name]
        p = mixed(swim(t, a, STEEP["rise"] if name == "rise" else 0), p, ease(0, 2.0, t))
        return mixed(p, swim(t - long, b, -STEEP.get(name, 0) if name != "rise" else 0), ease(long - 2.2, long - 0.1, t))

    def breathe(self, t):
        return self.over("breathe", t, 12, SWIM * t, (2.0, 4.0, 9.4, 11.7))

    def dive(self, t):
        return self.over("dive", t, 12, SWIM * t, (2.0, 4.0, 9.4, 11.7))

    def rise(self, t):
        return self.over("rise", t, 12, SWIM * t, (2.5, 4.5, 9.4, 11.7))

    GOING = [(0, 2.4), (4.6, 2.4), (7.0, 1.75), (8.4, 0.70), (10.4, 0.60), (12.6, 1.7), (14.5, 2.4), (16, 2.4)]

    def deep(self, t):
        if not hasattr(self, "gone"):
            self.gone = np.concatenate([[0], np.cumsum([keyed((i + 0.5) / 200, self.GOING) / 200 for i in range(16 * 200)])])
        s = float(np.interp(t * 200, np.arange(len(self.gone)), self.gone))

        def tail(t, p):                                              # over the top its back is bent double; then it straightens from the front backward, and that swings the tail up into the air
            for i, n in enumerate(REAR):
                k = ease(6.7 + 0.30 * i, 9.3 + 0.34 * i, t)
                p.pitch[IX[n]] += (-STEEP["deep"] - p.pitch[IX[n]]) * k
        p = self.over("deep", t, 16, s, (2.0, 4.0, 13.4, 15.6), tail)
        k = ease(6.8, 8.6, t) - ease(9.0, 11.3, t)                   # the flukes trail behind the stock on the way up, and tip over last
        p.pitch[IX["tail2"]] += 10 * k
        p.pitch[IX["fluke"]] += 34 * k - 10 * (ease(9.6, 11.2, t) - ease(12.0, 13.5, t))
        p.flex += 7 * (ease(7.6, 9.0, t) - ease(11.2, 12.8, t))      # and droop at the tips by their own weight
        a = ease(5.0, 8.0, t) - ease(12, 15, t)
        p.arms = [p.arms[0].slerp(arm(24, -12, -10), a)] * 2
        return p

    # ------------------------------------------------------------ at rest, and from it
    def resting(self, t, long, p, inn=2.0, out=2.5):
        """A pose of its own between two of `rest`."""
        return mixed(mixed(rest(t), p, ease(0, inn, t)), rest(t - long), ease(long - out, long, t))

    SLAPS = (7.2, 10.8, 14.4)

    def slap(self, t):
        """On its side, one flipper up in the air like a sail, and down flat."""
        r = ease(0.6, 5.0, t) - ease(16.0, 20.4, t)
        p = Pose((0, 0, -AFLOAT))
        p.set(**{k: v * (1 - 0.7 * r) for k, v in DROOP.items()})
        p.roll += -97 * r
        p.roll[IX["head"]] += 6 * r
        for i, n in enumerate(REAR):
            late = 0.10 * i
            p.roll[IX[n]] = -97 * (ease(0.6 + late, 5.0 + 2 * late, t) - ease(16.0 + late, 20.2 + late, t)) + 4 * i * r
        p.yaw += 5 * r * np.linspace(1, -1, N)
        k, up = 0, ease(3.2, 5.6, t)
        fall = 0.0
        for at in self.SLAPS:
            down = min(max((t - (at - 1.25)) / 1.25, 0), 1) ** 1.7   # it falls, faster and faster,
            fall = max(fall, down * (1 - ease(at + 0.55, at + 2.15, t)))                                         # lies there a moment, and comes up slowly
        last = ease(self.SLAPS[-1] + 0.4, self.SLAPS[-1] + 3.0, t)
        high = 12 - 124 * fall
        q = arm(12 + 6 * sin(t / 5), high, 0)
        p.arms = [arm(38, -38).slerp(q, up * (1 - last)), arm(38, -38).slerp(arm(60, -25), r)]
        speed = sum(math.exp(-(((t - at + 0.45) / 0.28) ** 2)) for at in self.SLAPS)
        lift = sum(math.exp(-(((t - at - 1.60) / 0.5) ** 2)) for at in self.SLAPS)
        p.bend = [up * (1 - last) * (26 * speed - 22 * lift + 5 * sin(t / 3)), 0]
        p.pitch[IX["head"]] += 2 * r
        return self.resting(t, 22, p)

    BEATS = (6.4, 10.2, 14.0)
    RAISED = dict(head=-14, neck=-17, chest=-21, pelvis=-26, loin=-35, rump=-44, stern=-50, tail1=-48, tail2=-40, fluke=-14)
    STRUCK = dict(head=-10, neck=-12, chest=-15, pelvis=-18, loin=-22, rump=-22, stern=-17, tail1=-11, tail2=-4, fluke=8)

    def lobtail(self, t):
        """Head down, its tail in the air, bringing the flukes down flat on the water."""
        up = ease(1.0, 5.0, t) - ease(15.2, 19.6, t)
        a, b, r = (np.array([d[n] for n in NAMES], dtype=float) for d in (self.RAISED, self.STRUCK, DROOP))
        p = Pose((0, 0.5 * up, 0))
        whip = 0
        for i, n in enumerate(NAMES):
            fall = 0.0
            for at in self.BEATS:
                late = max(i - 3, 0) * 0.035
                x = min(max((t - (at - 0.95 + late)) / (0.95 - late * 0.4), 0), 1) ** 2.0
                fall = max(fall, x * (1 - ease(at + 0.7 + late * 2, at + 2.7 + late * 2, t)))
            v = a[i] + (b[i] - a[i]) * fall
            p.pitch[i] = r[i] + (v - r[i]) * up
            whip = fall
        for at in self.BEATS:
            p.pitch[IX["fluke"]] += up * (-26 * math.exp(-(((t - at + 0.32) / 0.26) ** 2)) + 22 * math.exp(-(((t - at - 1.7) / 0.55) ** 2)))
            p.flex += up * (-13 * math.exp(-(((t - at + 0.20) / 0.22) ** 2)) + 10 * math.exp(-(((t - at - 1.6) / 0.6) ** 2)))
        p.P.z = -AFLOAT - 1.30 * up + 0.16 * up * whip
        p.arms = [arm(38, -38).slerp(arm(14, -22, -12), up)] * 2
        return self.resting(t, 21, p)

    def spyhop(self, t):
        """Slowly up on end till its eyes are out, a look about, and slowly down again."""
        k = ease(1.0, 8.2, t) - ease(14.6, 21.8, t)
        p = Pose((0, 0.9 * k, -AFLOAT + (-3.05 + AFLOAT) * k))
        for i, n in enumerate(NAMES):
            late = 0.12 * abs(i - 6)                                 # the tail sinks first, and the head is last to follow
            q = ease(1.0 + late, 8.2 + late * 0.6, t) - ease(14.6 + 0.10 * i, 21.0 + 0.09 * i, t)
            p.pitch[i] = DROOP[n] * (1 - q) + (81 + 3.0 * (i < 3)) * q
        p.roll += 38 * keyed(t, [(7.0, 0), (9.6, 1), (10.6, 1), (13.4, -0.9), (14.2, -0.9), (17.5, 0)])
        stroke(p, t / 5.5, 0.22 * k, T=5.5)
        p.P.z += 0.10 * sin(t / 5.5) * k
        p.arms = [arm(38, -38).slerp(arm(6 + 8 * sin(t / 5.5), 8, 0), k), arm(38, -38).slerp(arm(6 - 8 * sin(t / 5.5), 8, 0), k)]
        p.bend = [-8 * k * sin(t / 5.5 + 0.2), 8 * k * sin(t / 5.5 + 0.2)]
        return self.resting(t, 24, p)

    # ------------------------------------------------------------ feeding
    LUNGE_Z = [(0, -11.6), (1.0, -9.35), (2.0, -6.7), (3.0, -4.0), (4.0, -2.25), (5.0, -1.62), (5.8, -1.60), (7.4, -1.75), (9.6, -1.15), (12.0, -0.90), (14, -AFLOAT)]
    LUNGE_Y = [(0, 0), (1.0, 1.35), (2.0, 3.0), (3.0, 4.7), (4.0, 6.0), (5.0, 7.0), (6.2, 8.1), (8.0, 9.6), (10.5, 10.6), (13.0, 11.0)]

    def lunge(self, t):
        """Up through a shoal, its mouth wide open and its throat filling, till head and shoulders are out; then it closes, sinks back level and strains the water out."""
        tip = keyed(t, [(0, 60), (2.6, 63), (4.8, 58), (6.4, 40), (9.2, 6), (11, 0)])
        p = Pose((0, keyed(t, self.LUNGE_Y), keyed(t, self.LUNGE_Z)))
        lie = ease(6.5, 11, t)
        for i, n in enumerate(NAMES):
            late = 0.20 * max(i - 3, 0)
            p.pitch[i] = keyed(t - late, [(0, 60), (2.6, 63), (4.8, 58), (6.4, 40), (9.2, 6), (11, 0)]) + DROOP[n] * lie
        wide = ease(2.0, 3.3, t) - ease(4.7, 7.2, t)
        p.jaw = 58 * wide
        p.pitch[IX["head"]] += 17 * wide
        p.pitch[IX["neck"]] += 7 * wide
        p.pouch = keyed(t, [(2.3, 0), (4.7, 1.0), (7.0, 0.92), (11, 0.35), (15.5, 0)])
        p.roll += 14 * (ease(2.6, 5.0, t) - ease(7.0, 11.0, t))
        fast = BEAT / 2.2
        stroke(p, t / BEAT + (t - 1.1 + math.hypot(t - 1.1, 0.4) + 1.1 - math.hypot(1.1, 0.4)) / 2 * (1 / fast - 1 / BEAT), (1 - ease(3.2, 5.2, t)) * 0.95, U=3.4, T=fast)
        stroke(p, 2 * t / RESTS, 0.16 * ease(9, 12, t), T=RESTS / 2)
        out = ease(2.2, 4.2, t) - ease(7.5, 11, t)
        q = arm(52, -20).slerp(arm(38, -38), lie)
        p.arms = [q.slerp(arm(20, 4, -8), out)] * 2
        start = swim(t, (0, 0, self.LUNGE_Z[0][1]), STEEP["lunge"])
        p = mixed(start, p, ease(0, 1.4, t))
        return mixed(p, rest(t - 18, (0, 11.0, 0)), ease(12.5, 17.0, t))

    # ------------------------------------------------------------ the breach
    RUN, LAND = 3.4, 5.0                                             # s of speeding up under water; of the leap, till it lies in the water again
    BREACH = 18.0

    def approach(self):
        """The way up, worked back from where it leaves the water: [(t, y, z, degrees tipped)]."""
        _, y, z, th = self.sim[0]
        rows, dt = [], 1 / 240
        n = int(self.RUN / dt)
        for i in range(n + 1):
            t = self.RUN - i * dt
            rows.append((t, y, z, th))
            q = t / self.RUN
            th = STEEP["breach"] + (self.sim[0][3] - STEEP["breach"]) * smooth(0.12, 1.0, q)
            v = SWIM + (EXIT - SWIM) * smooth(0.0, 1.05, q)
            y, z = y - math.cos(math.radians(th)) * v * dt, z - math.sin(math.radians(th)) * v * dt
        return np.array(rows[::-1])

    def breach(self, t):
        """Out of the water nearly whole, a slow roll in the air, and down on its side and back."""
        if not hasattr(self, "way"):
            a = self.approach()
            b = self.sim[1:].copy()
            b[:, 0] += self.RUN
            v, more = (b[-1] - b[-121]) / (b[-1, 0] - b[-121, 0]), np.arange(1, 240 * 9) / 240                 # and afterward it glides to a stop
            tail = np.stack([b[-1, 0] + more] + [b[-1, i] + v[i] * 1.6 * (1 - np.exp(-more / 1.6)) for i in (1, 2, 3)], axis=1)
            b = np.concatenate([b, tail])
            w = np.concatenate([a, b])
            w[:, 1] -= w[0, 1]
            self.way = w
        w = self.way
        at = lambda q: [float(np.interp(q, w[:, 0], w[:, i])) for i in (1, 2, 3)]  # noqa: E731
        T0 = self.RUN
        y, z, _ = at(t)
        p = Pose((0, y, z))
        air = ease(T0 - 0.3, T0 + 1.2, t) - ease(T0 + 3.4, T0 + 4.6, t)
        for i, n in enumerate(NAMES):
            p.pitch[i] = at(t - 0.05 * max(i - 3, 0))[2]
            c = AT[n] if n in REAR else FORE_ENDS[n]
            p.pitch[i] += air * (2.0 * c if c > 0 else 1.3 * c)       # its back bent hollow
            late = 0.07 * i
            p.roll[i] = 128 * ease(T0 - 0.7 + late, T0 + 3.3 + late, t) - 128 * ease(T0 + 5.0 + late, T0 + 11.0 + late, t)
        k = 1 - ease(T0 + 0.2, T0 + 1.3, t)
        beats = t / BEAT + (max(t - 0.4, 0) ** 2) * 0.062
        stroke(p, beats, k, U=5.0, T=2.4)
        fold = arm(72, -12)
        fling = arm(8, 22, 0)
        q = arm(52, -20).slerp(fold, ease(0.3, 1.8, t)).slerp(fling, ease(T0 + 0.3, T0 + 2.0, t)).slerp(arm(45, 0), ease(T0 + 3.5, T0 + 6.5, t))
        p.arms = [q, q.slerp(arm(20, -8), 0.6 * air)]
        p.bend = [-14 * air + 30 * (ease(T0 + 2.6, T0 + 3.5, t) - ease(T0 + 3.7, T0 + 5.2, t))] * 2
        p = mixed(swim(t, (0, 0, w[0, 2]), STEEP["breach"]), p, ease(0, 1.2, t))
        # down there it rights itself and swims on
        end = (0, w[-1, 1] + 10.0, -DEPTH)
        on = swim(t - self.BREACH, end)
        k = ease(T0 + 4.0, self.BREACH - 2.0, t)
        on.roll = p.roll.copy()
        q = mixed(p, on, k)
        if 0 < k < 1:                                                # a little deeper on the way, all its bulk having gone in
            q.P.z -= 1.6 * math.sin(math.pi * k)
            q.pitch -= 9 * math.sin(math.tau * k)
        return q

    # ------------------------------------------------------------
    def list(self):
        """(name, seconds, fn(seconds) giving a Pose)"""
        yield "swim", BEAT, lambda t: swim(t, U=0)
        yield "rest", RESTS, rest
        yield "breathe", 12.0, self.breathe
        yield "dive", 12.0, self.dive
        yield "deep", 16.0, self.deep
        yield "rise", 12.0, self.rise
        yield "slap", 22.0, self.slap
        yield "lobtail", 21.0, self.lobtail
        yield "spyhop", 24.0, self.spyhop
        yield "lunge", 18.0, self.lunge
        yield "breach", self.BREACH, self.breach


def put(ob, turns, shift, scale=None):
    """Set it in one pose, for a picture."""
    rest_ = {b.name: b.matrix_local.to_quaternion() for b in ob.data.bones}
    for pb in ob.pose.bones:
        pb.matrix_basis = Matrix.Identity(4)
    for b, q in turns.items():
        pb = ob.pose.bones[b]
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = rest_[b].inverted() @ q @ rest_[b]
    for b, s in (scale or {}).items():
        ob.pose.bones[b].scale = s
    ob.pose.bones["pelvis"].location = rest_["pelvis"].inverted() @ shift


def animate(ob, poser):
    """Key every clip onto the skeleton. Returns { name: seconds }."""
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
        for i in range(frames + 1):
            turns, shift, scale = poser.solve(fn(i / FPS))
            for b, q in turns.items():
                pb = ob.pose.bones[b]
                pb.rotation_mode = "QUATERNION"
                r = rest_[b].inverted() @ q @ rest_[b]
                if b in last and last[b].dot(r) < 0:
                    r.negate()
                last[b] = r.copy()
                pb.rotation_quaternion = r
                pb.keyframe_insert("rotation_quaternion", frame=i)
            for b, s in scale.items():
                ob.pose.bones[b].scale = s
                ob.pose.bones[b].keyframe_insert("scale", frame=i)
            pb = ob.pose.bones["pelvis"]
            pb.location = rest_["pelvis"].inverted() @ shift
            pb.keyframe_insert("location", frame=i)
        made[name] = frames / FPS
        print(f"{name}: {frames} frames")
    for pb in ob.pose.bones:
        pb.matrix_basis = Matrix.Identity(4)
    return made
