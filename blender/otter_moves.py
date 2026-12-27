"""How a river otter moves: low and hump-backed on land, all one long curve in the water.

Life size, in metres. +X its right, +Y ahead, +Z up. Turning about +X lifts what points ahead. Each piece of the back is told which way to point in
the world (pitch, yaw, roll), not against the piece before it, so a pose reads as it looks. Feet on the ground are told where to be and the leg is bent
to reach; the tail lies on the ground by itself wherever it would go through it. Where a long body goes over an edge (diving, going in, coming out) it is
threaded along a line, every part of it passing the same places one after another, as an otter does.

For the mink and the sea otter: the measures are all in SECT and J, and Poser takes them from there; what is an otter's own is in GAITS and the clips.
"""
import math

from mathutils import Matrix, Quaternion, Vector
import numpy as np

import bigfoot_moves as B
from bigfoot_moves import X, Y, Z, cos, rot, sin, smooth

FPS = B.FPS = 40

# (how far along it, half its width there, half its height, how high the middle is), hair not counted: one tube from the tip of the tail into the head
SECT = [(-0.675, 0.005, 0.005, 0.090), (-0.620, 0.011, 0.010, 0.093), (-0.520, 0.021, 0.018, 0.101), (-0.420, 0.031, 0.027, 0.112), (-0.340, 0.043, 0.038, 0.124),
        (-0.280, 0.061, 0.056, 0.135), (-0.210, 0.080, 0.076, 0.143), (-0.120, 0.082, 0.082, 0.147), (-0.030, 0.076, 0.078, 0.149), (0.060, 0.070, 0.072, 0.149),
        (0.140, 0.067, 0.069, 0.151), (0.210, 0.059, 0.060, 0.158), (0.280, 0.050, 0.050, 0.169), (0.340, 0.046, 0.043, 0.174), (0.385, 0.033, 0.026, 0.171)]

J = {k: np.array(v, dtype=float) for k, v in {      # the right side; the left is its mirror
    "pelvis": (0, -0.215, 0.148), "loin": (0, -0.125, 0.156), "back": (0, -0.025, 0.158), "chest": (0, 0.075, 0.156), "neck": (0, 0.195, 0.160), "nape": (0, 0.275, 0.170),
    "head": (0, 0.350, 0.180), "jaw": (0, 0.392, 0.163),
    "scap": (0.028, 0.130, 0.188), "shoulder": (0.047, 0.172, 0.122), "elbow": (0.060, 0.098, 0.098), "wrist": (0.056, 0.148, 0.027), "ballF": (0.058, 0.178, 0.0105), "tipF": (0.061, 0.218, 0.004),
    "hip": (0.045, -0.215, 0.132), "knee": (0.078, -0.137, 0.100), "ankle": (0.066, -0.226, 0.034), "ballH": (0.071, -0.168, 0.0115), "tipH": (0.078, -0.110, 0.004),
    "tail": (0, -0.265, 0.138), "tailTip": (0, -0.675, 0.090), "fish": (0, 0.360, 0.118),
}.items()}
V = {k: Vector(v) for k, v in J.items()}
TAILS = 8
SPINE = ("pelvis", "loin", "back", "chest", "neck", "nape", "head")
FORE = [("scap", "scap", "shoulder"), ("hum", "shoulder", "elbow"), ("fore", "elbow", "wrist"), ("hand", "wrist", "ballF"), ("fing", "ballF", "tipF")]
HIND = [("fem", "hip", "knee"), ("tib", "knee", "ankle"), ("foot", "ankle", "ballH"), ("toe", "ballH", "tipH")]
EYE, LOOK = np.array((0.0290, 0.0855, 0.0150)), np.array((0.74, 0.60, 0.30)) / 0.9989       # the right eye, from the head's joint (in the head's own axes), and where it looks
NOD = -6                                                                                   # degrees the head's own axes are tipped, as it stands
SHUT = 112                                                                                 # degrees a lid comes down

# v: m/s; T: s a stride; on: when each foot lands (hind left, fore left, hind right, fore right); down: the part it stays down (hind, fore)
GAITS = {
    # ambling: one foot after another, head low, the back a hump, the tail trailing
    "walk": dict(v=0.55, T=0.70, on=(0.0, 0.22, 0.5, 0.72), down=(0.64, 0.62), lift=(0.018, 0.026), ahead=(0.012, 0.004), wide=(0.0, -0.008), z=lambda u: -0.004 + 0.003 * cos(2 * u - 0.1),
                 pitch=lambda u: 1.5 * cos(2 * u), arch=lambda u: 13 + 1.5 * sin(2 * u), sway=5, neck=(10, 14), head=lambda u: -3 + 1.5 * cos(2 * u - 0.1), tail=(-16, -20, -14, -4, 4, 10, 12, 12), wave=3, off=(36, 40)),
    # its way of getting anywhere: both hind feet, then both fore, the back folding up and shooting out straight
    "lope": dict(v=1.9, T=0.45, on=(0.0, 0.50, 0.05, 0.58), down=(0.30, 0.26), lift=(0.040, 0.060), ahead=(0.020, -0.010), wide=(0.004, -0.010), z=lambda u: 0.014 + 0.024 * cos(u - 0.33),
                 pitch=lambda u: 9 * cos(u - 0.27), arch=lambda u: 15 - 25 * cos(u - 0.35), sway=0, neck=(8, 8), head=lambda u: -3 + 4 * cos(u - 0.4), tail=(-2, 0, 4, 8, 12, 14, 14, 12), wave=9, off=(58, 52)),
    # flat out for the water
    "run": dict(v=4.2, T=0.35, on=(0.0, 0.52, 0.03, 0.58), down=(0.19, 0.16), lift=(0.045, 0.070), ahead=(0.018, -0.024), wide=(0.004, -0.010), z=lambda u: 0.020 + 0.032 * cos(u - 0.33),
                pitch=lambda u: 11 * cos(u - 0.27), arch=lambda u: 12 - 29 * cos(u - 0.35), sway=0, neck=(8, 6), head=lambda u: -2 + 4 * cos(u - 0.4), tail=(4, 6, 8, 10, 10, 8, 6, 4), wave=11, off=(62, 55)),
}
SWIM, WAVE = 1.4, 1.62                             # m/s, and how much faster the wave runs down its tail than it swims (Fish 1994)
SPEEDS = {**{n: g["v"] for n, g in GAITS.items()}, "slide": 3.0, "paddle": 0.8, "swim": SWIM}
AFLOAT = ("paddle", "float", "dive", "swim")        # z = 0 is the surface in these (in swim, its own middle)
ONCE = ("shake", "enter", "out", "dive")
BANK = 0.10                                        # m the bank stands above the water it climbs out of
ENDS = {}                                          # where a clip played once leaves it: metres ahead and up, degrees it points down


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
        heads[n], tails[n], parents[n] = tuple(a), tuple(b), parent
    bone("root", (0, 0, 0), (0, 0.15, 0), None)
    for a, b, up in zip(SPINE, SPINE[1:], (None, *SPINE)):
        bone(a, J[a], J[b], up or "root")
    bone("head", J["head"], J["head"] + (0, 0.11, -0.012), "nape")
    bone("jaw", J["jaw"], J["jaw"] + (0, 0.06, -0.008), "head")
    bone("fish", J["fish"], J["fish"] + (0, 0.06, 0), "chest")
    for i in range(TAILS):
        a, b = (J["tail"] + (J["tailTip"] - J["tail"]) * k / TAILS for k in (i, i + 1))
        bone(f"tail{i + 1}", a, b, f"tail{i}" if i else "pelvis")
    R = np.array(Matrix.Rotation(math.radians(NOD), 3, "X"))
    for s, t in ((1, "R"), (-1, "L")):
        m = np.array((s, 1, 1))
        e = J["head"] + R @ EYE
        bone("lid" + t, e * m, (e + R @ LOOK * 0.02) * m, "head")
        for chain, top in ((FORE, "chest"), (HIND, "pelvis")):
            for n, a, b in chain:
                bone(n + t, J[a] * m, J[b] * m, top)
                top = n + t
    return heads, tails, parents


def rig(parents, heads, tails):
    ob = B.rig(parents, heads, tails)
    ob.data.name = "otter"
    return ob


animate = B.animate


def put(ob, turns, shift):
    """Set it in one pose, for a picture."""
    rest = {b.name: b.matrix_local.to_quaternion() for b in ob.data.bones}
    for pb in ob.pose.bones:
        pb.matrix_basis = Matrix.Identity(4)
    for b, q in turns.items():
        pb = ob.pose.bones[b]
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = rest[b].inverted() @ q @ rest[b]
    ob.pose.bones["pelvis"].location = rest["pelvis"].inverted() @ shift


def framed(d, n):
    d, n = d.normalized(), n.normalized()
    return Matrix((d, n, d.cross(n))).transposed()


def turned(pitch=0.0, yaw=0.0, roll=0.0):
    """Which way a piece points: rolled about its own length, then lifted, then turned to its left."""
    return rot(Z, yaw) @ rot(X, pitch) @ rot(Y, roll)


def lid_turn(s, deg):
    look = rot(X, NOD) @ Vector(LOOK * (s, 1, 1))
    return rot(Z.cross(look).normalized(), deg)


def pulse(u, at, w):
    return math.exp(-(((u - at) / w) ** 2))


def holds(u, looks, quick=0.05):
    """A look here, a look there: the value holds, then goes to the next. looks: (when, value)."""
    v = looks[-1][1]
    for (at, to), (_, was) in zip(looks, [looks[-1], *looks]):
        v += (to - was) * smooth(at, at + quick, u)
    return v


class Line:
    """A line through the air and the water to thread the body along, from how it bends: turns is a list of (where along it, degrees it points up there)."""

    def __init__(self, y, z, turns, step=0.004, back=1.2, on=3.0):
        self.step, self.back = step, back
        s = np.arange(-back, on, step)
        at, deg = zip(*turns)
        a = np.radians(np.interp(s, at, deg))
        k = np.ones(15) / 15                                                        # no corners
        a = np.convolve(np.pad(a, 7, mode="edge"), k, mode="valid")
        ys, zs = np.cumsum(np.cos(a)) * step, np.cumsum(np.sin(a)) * step
        o = int(back / step)
        self.y, self.z = ys - ys[o] + y, zs - zs[o] + z

    def __call__(self, s):
        q = (s + self.back) / self.step
        return Vector((0, float(np.interp(q, np.arange(len(self.y)), self.y)), float(np.interp(q, np.arange(len(self.z)), self.z))))


class Poser:
    def __init__(self):
        self.heads, _, self.parents = skeleton()
        self.heads = {k: Vector(v) for k, v in self.heads.items()}
        self.worst = 0
        # points round the trunk, neck and head, by which it is laid on the ground
        self.skin = []
        for a, b in zip(SPINE[:-1], (*SPINE[1:-1], "head")):
            for y in np.linspace(J[a][1] - (0.045 if a == "pelvis" else 0), J[b][1], 5)[:-1]:
                w, h, c = (along(y, k) for k in (1, 2, 3))
                for d in range(0, 360, 20):
                    self.skin.append((a, Vector((w * math.sin(math.radians(d)), y, c - h * math.cos(math.radians(d))))))
        self.skin += [("head", V["head"] + rot(X, NOD) @ Vector(p)) for p in ((0, 0.03, -0.042), (0, 0.105, -0.036), (0.045, 0.04, -0.015), (-0.045, 0.04, -0.015), (0.03, 0.105, -0.02), (-0.03, 0.105, -0.02),
                                                                          (0, 0.03, 0.038), (0.04, 0.03, 0.02), (-0.04, 0.03, 0.02), (0, 0.13, 0))]

    # ------------------------------------------------------------ where things are
    def where(self, out, P, name):
        """A bone's place and turn, given the pose so far."""
        if name == "root":
            return Vector((0, 0, 0)), Quaternion()
        up = self.parents[name]
        p, q = self.where(out, P, up)
        at = p + q @ (self.heads[name] - self.heads[up])
        return (at + P if name == "pelvis" else at), q @ out.get(name, Quaternion())

    def point(self, out, P, bone, at):
        p, q = self.where(out, P, bone)
        return p + q @ (Vector(at) - self.heads[bone])

    def bring(self, out, bone, at, to):
        """The shift that brings a point held by a bone to a place."""
        return Vector(to) - self.point(out, Vector(), bone, at)

    def lay(self, out, P, sink=0.0):
        """Let down till it lies on the ground, its flesh giving a little."""
        held = {}
        low = 9.0
        for b, v in self.skin:
            if b not in held:
                held[b] = self.where(out, P, b)
            p, q = held[b]
            low = min(low, (p + q @ (v - self.heads[b])).z)
        P = P.copy()
        P.z -= low + sink
        return P

    # ------------------------------------------------------------ back and tail
    def spine(self, out, A):
        """A: which way each piece of the back, neck and head points, in the world: (pitch, yaw, roll)."""
        q0 = Quaternion()
        for n in SPINE:
            a = A[n]
            q = a if isinstance(a, Quaternion) else turned(*a) if isinstance(a, tuple) else turned(a)
            out[n] = q0.inverted() @ q
            q0 = q

    def tail(self, out, P, lift, side=0.0, roll=0.0, floor=0.0):
        """lift: degrees each joint of it points up from straight behind; side: degrees each points to its right. It never goes through the ground, if there is one."""
        q0 = self.where(out, P, "pelvis")[1]
        p = self.point(out, P, "pelvis", V["tail"])
        step = (V["tailTip"] - V["tail"]) / TAILS
        side = side if hasattr(side, "__len__") else [side * (i + 1) / TAILS for i in range(TAILS)]
        for i, a in enumerate(lift):
            y = J["tail"][1] + step.y * (i + 1)
            r = along(y, 2) + 0.004
            at = lambda a: rot(Z, side[i]) @ rot(X, -a) @ rot(Y, roll)  # noqa: E731
            if floor is not None and (p + at(a) @ step).z < floor + r:
                lo, hi = a, 89.0
                for _ in range(14):
                    m = (lo + hi) / 2
                    lo, hi = (lo, m) if (p + at(m) @ step).z > floor + r else (m, hi)
                a = hi
            q = at(a)
            out[f"tail{i + 1}"] = q0.inverted() @ q
            p, q0 = p + q @ step, q

    def eyes(self, out, shut):
        for s, t in ((1, "R"), (-1, "L")):
            out["lid" + t] = lid_turn(s, SHUT * min(max(shut, 0), 1))

    def blink(self, out, u, *when, w=0.008):
        self.eyes(out, min(sum(pulse(u, a, w) for a in when), 1))

    # ------------------------------------------------------------ legs
    def reach(self, out, P, names, top, joints, to, pole):
        """Bend a two-boned limb so that it ends at `to`, its middle joint toward `pole`; or, where that is a number (1 ahead, -1 behind), square to the limb
        that way and a little out, however it swings. Returns the lower bone's turn."""
        a, b, c = joints
        r, Q = self.where(out, P, top)
        r = r + Q @ (a - self.heads[top])
        l1, l2, d = (b - a).length, (c - b).length, to - r
        self.worst = max(self.worst, d.length / (l1 + l2))
        D = min(max(d.length, abs(l1 - l2) * 1.05), (l1 + l2) * 0.998)
        d = d.normalized()
        if not isinstance(pole, Vector):
            pole = Vector((0, -d.z, d.y)) * pole + Vector((math.copysign(0.42, a.x), 0, 0))
        side = (pole - d * pole.dot(d)).normalized()
        x = (l1 * l1 - l2 * l2 + D * D) / (2 * D)
        mid = r + d * x + side * math.sqrt(max(l1 * l1 - x * x, 0))
        n0, n1 = (c - a).cross(b - a), d.cross(side)
        up = (framed(mid - r, n1) @ framed(b - a, n0).transposed()).to_quaternion()
        low = (framed(r + d * D - mid, n1) @ framed(c - b, n0).transposed()).to_quaternion()
        out[names[0]], out[names[1]] = Q.inverted() @ up, up.inverted() @ low
        return low

    @staticmethod
    def own(k, s):
        return Vector((V[k].x * s, V[k].y, V[k].z))

    def step_(self, out, P, s, w, to, Qf, Qt, pole, scap=0.0):
        t, m = "R" if s > 0 else "L", lambda k: self.own(k, s)
        if w == "F":
            out["scap" + t] = rot(X, scap)
            low = self.reach(out, P, ("hum" + t, "fore" + t), "scap" + t, (m("shoulder"), m("elbow"), m("wrist")), to, pole)
            out["hand" + t], out["fing" + t] = low.inverted() @ Qf, Qf.inverted() @ Qt
        else:
            low = self.reach(out, P, ("fem" + t, "tib" + t), "pelvis", (m("hip"), m("knee"), m("ankle")), to, pole)
            out["foot" + t], out["toe" + t] = low.inverted() @ Qf, Qf.inverted() @ Qt

    def leg(self, out, P, s, w, at=(0, 0, 0), heel=0.0, yaw=0.0, toes=0.0, scap=0.0, pole=None):
        """A foot on the ground (or stepping): its ball `at`, off from where it stands as sculpted; the heel raised so many degrees; turned out by yaw."""
        ends, ball = ("wrist", "ballF") if w == "F" else ("ankle", "ballH")
        turn = rot(Z, -yaw * s)
        Qf = turn @ rot(X, -heel)
        to = self.own(ball, s) + Vector((at[0] * s, at[1], at[2])) + Qf @ (self.own(ends, s) - self.own(ball, s))
        self.step_(out, P, s, w, to, Qf, turn @ rot(X, toes), Vector(pole) if pole else -1.0 if w == "F" else 1.0, scap)

    def limb(self, out, P, s, w, at, point=0.0, out_=0.0, curl=0.0, pole=None, roll=0.0):
        """A leg off the ground: its wrist or ankle `at`, off from where it is as sculpted, as the chest or the hips see it; the foot pointing so many degrees
        down from ahead (90 down, 180 straight back), and turned out by out_."""
        top, end = ("chest", "wrist") if w == "F" else ("pelvis", "ankle")
        p, Q = self.where(out, P, top)
        to = p + Q @ (self.own(end, s) + Vector((at[0] * s, at[1], at[2])) - self.heads[top])
        Qf = Q @ rot(Z, -out_ * s) @ rot(X, -point) @ rot(Y, roll * s)
        self.step_(out, P, s, w, to, Qf, Qf @ rot(X, -curl), Q @ Vector(pole or ((0.6 * s, -1, 0.1) if w == "F" else (0.7 * s, 1, 0.3))))

    def four(self, out, P, hind=(0, 0), fore=(0, 0), wide=0.0, flat=4):
        """All four feet planted. hind, fore: how far ahead of its place each is, (left, right)."""
        for s in (-1, 1):
            self.leg(out, P, s, "H", (wide, hind[s > 0], 0), heel=flat, yaw=10)
            self.leg(out, P, s, "F", (wide * 0.6, fore[s > 0], 0), yaw=8)

    # ------------------------------------------------------------ on land
    def stood(self, u=0.0, **more):
        """How it stands, as angles: other clips begin and end here."""
        br = sin(u * 4)
        A = {"pelvis": 15.0, "loin": 7 + 0.4 * br, "back": -5 + 0.3 * br, "chest": -10.0, "neck": 14.0, "nape": 22.0, "head": 0.0}
        return {n: (A[n] + more.get(n, (0, 0, 0))[0], more.get(n, (0, 0, 0))[1], more.get(n, (0, 0, 0))[2]) for n in SPINE}

    LOW = (-22, -26, -18, -8, 0, 6, 8, 8)            # the tail let down to the ground and along it
    STAND = Vector((0, 0.0, -0.006))
    PLANT = dict(hind=(0.020, -0.012), fore=(-0.010, 0.012))

    def stand(self, u):
        """Eight seconds on all fours, nosing about: a look one way, then the other, the nose working."""
        out = {}
        yaw = holds(u, ((0.12, 26), (0.30, 8), (0.46, -30), (0.66, -10), (0.86, 0)), 0.06)
        up = holds(u, ((0.12, 6), (0.30, -8), (0.46, 5), (0.86, 0)), 0.06)
        sniff = 1.6 * sin(u * 24) * (smooth(0.30, 0.36, u) - smooth(0.42, 0.46, u) + smooth(0.66, 0.70, u) - smooth(0.80, 0.86, u))
        P = self.STAND + Vector((0, 0.003 * sin(u), 0.001 * sin(u * 4)))
        self.spine(out, self.stood(u, neck=(up * 0.6, yaw * 0.35, 0), nape=(up, yaw * 0.7, 0), head=(up + sniff, yaw, yaw * 0.10)))
        self.four(out, P, **self.PLANT)
        self.tail(out, P, self.LOW, side=10 * sin(u))
        self.blink(out, u, 0.09, 0.44, 0.84)
        return out, P

    def alert(self, u):
        """Six seconds with its neck run up like a post, staring: it holds quite still."""
        out, br = {}, sin(u * 4)
        yaw = holds(u, ((0.20, 32), (0.48, -26), (0.78, 0)), 0.05)
        P = self.STAND + Vector((0, 0.012, -0.022))
        self.spine(out, {"pelvis": 10, "loin": 9, "back": 11 + 0.4 * br, "chest": 20 + 0.4 * br, "neck": (52, yaw * 0.25, 0), "nape": (64, yaw * 0.6, 0), "head": (5, yaw, 0)})
        self.four(out, P, **self.PLANT)
        self.tail(out, P, self.LOW, side=4 * sin(u))
        self.blink(out, u, 0.19, 0.60)
        return out, P

    def sit(self, u):
        """Seven seconds up on its haunches, propped on its tail, paws hanging, looking over the grass."""
        out, br = {}, sin(u * 4)
        yaw = holds(u, ((0.14, -38), (0.40, 34), (0.68, 6), (0.88, 0)), 0.06)
        self.spine(out, {"pelvis": 60, "loin": 66, "back": 72 + 0.4 * br, "chest": 78 + 0.4 * br, "neck": (80, yaw * 0.2, 0), "nape": (66, yaw * 0.5, 0), "head": (4, yaw, 0)})
        P = self.bring(out, "pelvis", V["pelvis"], (0, -0.200, 0.092))
        for s in (-1, 1):
            self.leg(out, P, s, "H", (0.016, 0.044, 0), yaw=18, pole=(0.9 * s, 1, 0.7))
            self.limb(out, P, s, "F", (-0.020, 0.006 + 0.002 * sin(u * 3), 0.012), point=112, out_=-14, curl=16)
        self.tail(out, P, (-12, -8, 0, 4, 6, 8, 8, 8), side=6 * sin(u))
        self.blink(out, u, 0.13, 0.55, 0.86)
        return out, P

    def rest(self, u):
        """Ten seconds curled nose to tail, asleep. Once it opens its eyes and shuts them."""
        out, br = {}, sin(u * 3)
        self.spine(out, {"pelvis": (0, -80, -5), "loin": (3, -34, -7), "back": (2 + 0.7 * br, 18, -7), "chest": (-3 + 0.5 * br, 74, -5), "neck": (3, 124, -6), "nape": (2, 160, 0), "head": (-8, 188, 8)})
        P = self.lay(out, Vector(), 0.004)
        c = self.where(out, P, "back")[0]
        P.x, P.y = P.x - c.x, P.y - c.y - 0.10
        for s in (-1, 1):
            self.limb(out, P, s, "F", (-0.030, 0.020, 0.078), point=2, pole=(0.5 * s, -1, 0.2))
            self.limb(out, P, s, "H", (-0.012, -0.006, 0.066), point=0, pole=(0.35 * s, 1, -0.5))
        self.tail(out, P, (-10, -8, 0, 4, 6, 8, 8, 8), side=[-96 - 25 * i for i in range(TAILS)])
        peek = smooth(0.62, 0.64, u) - smooth(0.74, 0.78, u)
        self.eyes(out, 1 - 0.7 * peek)
        return out, P

    def groom(self, u):
        """Six seconds sat round on one hip, nibbling along its flank, up and down it."""
        out = {}
        go = 0.5 - 0.5 * cos(u)                                                    # 0 at the hip, 1 at the ribs
        fast = sin(u * 26)
        self.spine(out, {"pelvis": (12, -40, -16), "loin": (15, -8, -14), "back": (18, 32, -10), "chest": (18, 78, -4), "neck": (18, 128 - 6 * go, 0), "nape": (-10, 166 - 8 * go, 0),
                         "head": (-42 + 12 * go + 1.8 * fast, 196 - 14 * go, 10 * sin(u * 2))})
        P = self.bring(out, "pelvis", V["pelvis"], (0, -0.150, 0.086))
        for s in (-1, 1):
            self.leg(out, P, s, "H", (0.012 + 0.02 * (s > 0), 0.065 + 0.03 * s, 0), yaw=16 + 30 * s, pole=(0.9 * s, 1, 0.7))
            p = self.point(out, P, "chest", self.own("shoulder", s))
            self.leg(out, P, s, "F", (p.x * s - J["ballF"][0], p.y - J["ballF"][1] + 0.018, 0), yaw=-60 * s)
        out["jaw"] = rot(X, -7 - 6 * fast)
        self.tail(out, P, self.LOW, side=[-48 - 7 * i for i in range(TAILS)])
        self.eyes(out, 0.55)
        return out, P

    def roll(self, u):
        """Seven seconds: over on its back in the moss, squirming, paws in the air, and back over on its belly."""
        out = {}
        over = smooth(0.06, 0.22, u) - smooth(0.80, 0.95, u)
        late = smooth(0.10, 0.27, u) - smooth(0.77, 0.92, u)                       # the hips follow the shoulders
        squirm = over * late
        w = lambda d: 17 * sin(u * 7 - d) * squirm  # noqa: E731
        r = {n: 180 * (over + (late - over) * k) for n, k in zip(SPINE, (1, 0.75, 0.5, 0.25, 0.1, 0.05, 0))}
        A = {"pelvis": (0, w(0.0), r["pelvis"]), "loin": (2 * over, w(0.12), r["loin"]), "back": (0, w(0.24), r["back"]), "chest": (4 - 8 * over, -w(0.0), r["chest"]), "neck": (10 - 16 * over, -w(0.10), r["neck"]),
             "nape": (10 - 16 * over, -w(0.2), r["nape"]), "head": (-2 - 10 * over, -w(0.3), r["head"])}
        self.spine(out, A)
        P = self.lay(out, Vector())
        P.x = 0.10 * over
        for s in (-1, 1):
            k, h = sin(u * 9 + 0.25 * s), sin(u * 7 + 0.3 * s)
            f = Vector((0.018, 0.046, 0.066)).lerp(Vector((-0.004 + 0.006 * k, 0.022 + 0.016 * k, 0.020)), over)
            b = Vector((0.034, 0.030, 0.066)).lerp(Vector((0.022, 0.030 + 0.020 * h, 0.012)), late)
            under = max(s * math.sin(math.radians(r["chest"])), 0), max(s * math.sin(math.radians(r["pelvis"])), 0)        # on the side it is lying on, drawn in
            f.x, b.x = f.x - 0.062 * under[0], b.x - 0.084 * under[1]
            self.limb(out, P, s, "F", f, out_=-26 * under[0], point=8 + 62 * over, curl=26 * over, pole=(1.0 * s, -1, 0.3))
            self.limb(out, P, s, "H", b, point=4 + 38 * late, out_=14 - 44 * under[1], pole=((0.55 + 0.45 * late) * s, 1, 0.4 * late))
        low = min(self.point(out, P, b + t, self.own(k, s) + Vector((s * x, 0, 0))).z - w for s, t in ((1, "R"), (-1, "L"))           # it goes over on its own folded legs, not through them
                  for b, k, x, w in (("hum", "elbow", 0, 0.022), ("fing", "tipF", 0.018, 0.004), ("fem", "knee", 0, 0.026), ("toe", "tipH", 0.026, 0.004), ("toe", "tipH", -0.026, 0.004)))
        P.z += math.log1p(math.exp(-low / 0.004)) * 0.004                          # (softly, or it would jolt)
        self.tail(out, P, (-6, -6, -2, 2, 4, 6, 6, 6), side=[1.2 * w(-0.06 * i) for i in range(TAILS)], roll=r["pelvis"])
        self.eyes(out, 0.45 * squirm + pulse(u, 0.03, 0.01))
        return out, P

    def shake(self, q):
        """A second and a half, played once: the water flung off, a twist that starts at the head and runs out at the tail."""
        out = {}
        T, hz = 1.5, 5.6
        r = {}
        for n, big, late in zip(SPINE, (17, 24, 30, 34, 42, 50, 56), (0.20, 0.16, 0.13, 0.10, 0.05, 0.02, 0.0)):
            on = smooth(0.06 + late * 0.7, 0.20 + late * 0.7, q) * (1 - smooth(0.62 + late, 0.76 + late, q))
            r[n] = big * on * sin(q * T * hz - late * 2.0)
        low = smooth(0.0, 0.10, q) - smooth(0.82, 1.0, q)
        self.spine(out, self.stood(0, **{n: ((-12 if n in ("neck", "nape") else -8 if n == "head" else 0) * low, 0, r[n]) for n in SPINE}))
        P = self.STAND + Vector((0, 0, -0.010 * low))
        k = 0.012 * low
        for s in (-1, 1):
            self.leg(out, P, s, "H", (k, self.PLANT["hind"][s > 0], 0), heel=4, yaw=10)
            self.leg(out, P, s, "F", (k * 0.6, self.PLANT["fore"][s > 0], 0), yaw=8)
        on = smooth(0.24, 0.40, q) * (1 - smooth(0.84, 0.97, q))
        self.tail(out, P, [a + 14 * low for a in self.LOW], side=[(8 + 3.2 * i) * on * sin(q * T * hz - 0.5 - 0.055 * i) for i in range(TAILS)])
        self.eyes(out, low)
        return out, P

    def eat(self, u):
        """Six seconds with a fish between its forepaws: chewed with the side of the mouth, head on one side, a tug, and the other side."""
        out = {}
        side = holds(u, ((0.30, -1.0), (0.80, 1.0)), 0.10)
        tug = pulse(u, 0.27, 0.035) + pulse(u, 0.77, 0.035)
        chew = 0.5 - 0.5 * cos(u * 20)
        self.spine(out, {"pelvis": -10, "loin": -12, "back": -4, "chest": 12, "neck": (50 + 5 * tug, 3 * side, 0), "nape": (30 + 8 * tug, 6 * side, 0), "head": (-40 + 16 * tug + 1.5 * chew, 9 * side, -24 * side)})
        P = self.lay(out, Vector())
        out["fish"] = rot(X, 8 * tug) @ rot(Z, 7 * side)
        for s in (-1, 1):
            self.limb(out, P, s, "F", (J["fish"][0] + 0.030 - J["wrist"][0], J["fish"][1] - 0.030 - J["wrist"][1], J["fish"][2] - 0.050 - J["wrist"][2]), point=4 + 8 * tug, out_=-24, curl=10, pole=(1.0 * s, -0.7, -0.5))
            self.leg(out, P, s, "H", (0.030, 0.030, 0), heel=0, yaw=22, pole=(0.55 * s, 1, 0.0))
        out["jaw"] = rot(X, -4 - 15 * chew * (1 - tug))
        if u == 0:
            c, Qc = self.where(out, P, "chest")
            m = self.point(out, P, "head", V["head"] + rot(X, NOD) @ Vector((0, 0.118, -0.024)))
            print("eating: the mouth is at", [round(v, 3) for v in Qc.inverted() @ (m - c) + V["chest"]], "as the chest sees it, the fish's head at", J["fish"])
        self.tail(out, P, self.LOW, side=12 * sin(u))
        self.eyes(out, 0.35 * chew * (1 - tug) + pulse(u, 0.5, 0.01))
        return out, P

    # ------------------------------------------------------------ going somewhere on foot
    def gait(self, u, g):
        out, stride = {}, g["v"] * g["T"]
        pitch, arch, sway = g["pitch"](u), g["arch"](u), g["sway"] * sin(u + 0.08)
        hd = g["head"](u)
        self.spine(out, {"pelvis": (pitch + arch, sway, 0), "loin": (pitch + arch * 0.55, sway * 0.4, 0), "back": (pitch - arch * 0.35, -sway * 0.4, 0), "chest": (pitch - arch * 0.72, -sway, 0),
                         "neck": (g["neck"][0] + pitch * 0.4 - arch * 0.15, -sway * 0.5, 0), "nape": (g["neck"][1] + pitch * 0.15, 0, 0), "head": (hd, 0, 0)})
        mid = Vector((0, 0.000, 0.155))
        P = self.bring(out, "back", mid, mid + Vector((0, 0, g["z"](u) + 0.0017 * max(arch, 0) - (0.008 if g["sway"] else 0))))
        for i, (s, w) in enumerate(((-1, "H"), (-1, "F"), (1, "H"), (1, "F"))):
            n = 0 if w == "H" else 1
            down, ahead, off = g["down"][n], g["ahead"][n], g["off"][n]
            q = (u - g["on"][i]) % 1.0
            r = stride * down
            front, back = ahead + r / 2, ahead - r / 2
            first = 6 if n == 0 else 2
            if q < down:
                q /= down
                y, up, toes = front - r * q, 0.0, 0
                heel = first + (off - first) * smooth(0.42, 1.0, q)
            else:
                q = (q - down) / (1 - down)
                y = back + (front - back) * smooth(0.0, 0.95, q)
                up = g["lift"][n] * math.sin(math.pi * q ** 0.62) ** 1.1 + max(g["z"](u), 0) * math.sin(math.pi * q)
                heel = off * (1 - smooth(0.0, 0.62, q)) + first * smooth(0.5, 1, q) - 10 * n * pulse(q, 0.85, 0.12)
                toes = -30 * min(g["lift"][n] / 0.040, 1) ** 2 * pulse(q, 0.42, 0.17)
            self.leg(out, P, s, w, (g["wide"][n], y, up), heel=heel, toes=toes, yaw=8, scap=70 * (y - ahead))
        self.tail(out, P, [a + g["wave"] * (0.4 + 0.12 * i) * sin((2 if g["sway"] else 1) * u - 0.1 - 0.07 * i) for i, a in enumerate(g["tail"])], side=[-g["sway"] * 1.6 * sin(u - 0.05 * i) for i in range(TAILS)])
        self.eyes(out, 0)
        return out, P

    def slide(self, u):
        """On its belly down a wet bank or over snow: stretched flat, forelegs laid back along it, hind feet trailing."""
        out = {}
        w = lambda d: 2.2 * sin(u - d)  # noqa: E731
        self.spine(out, {"pelvis": (0, w(0.3), 0), "loin": (0, w(0.2), 0), "back": (1, w(0.1), 0), "chest": (3, w(0), 0), "neck": (10, -w(0), 0), "nape": (12, -w(0), 0), "head": (1, 0, 0)})
        P = self.lay(out, Vector())
        for s in (-1, 1):
            self.limb(out, P, s, "F", (0.016, -0.098, 0.074), point=172, out_=-3, pole=(1.0 * s, -0.5, 1.0))
            self.limb(out, P, s, "H", (-0.006, -0.108, 0.066), point=172 + 2 * sin(u + 0.2 * s), out_=-5, pole=(1.0 * s, 0.6, 0.2))
        self.tail(out, P, (-6, -5, -2, 2, 4, 5, 5, 5), side=[1.4 * w(0.35 + 0.06 * i) for i in range(TAILS)])
        self.eyes(out, 0.15)
        return out, P

    # ------------------------------------------------------------ in the water; z = 0 is the surface
    def tucked(self, out, P, s, k=1.0, row=0.0, kick=0.0):
        """Forelegs laid back against the chest, hind feet trailing: how they go when the back does the swimming."""
        self.limb(out, P, s, "F", (0.006, -0.050 + 0.02 * row, 0.052), point=168, out_=-4, pole=(1.0 * s, -0.6, 0.9))
        self.limb(out, P, s, "H", (-0.004, -0.092 + 0.016 * kick, 0.074 - 0.018 * kick), point=172 - 26 * kick, out_=-2, pole=(0.9 * s, 0.8, -0.2))

    def paddle(self, u):
        """Along the surface, all four feet working in turn, head and a strip of the back out."""
        out = {}
        a = lambda d: sin(u - d)  # noqa: E731
        self.spine(out, {"pelvis": (6, 2.5 * a(0.3), 0), "loin": (7, 1.5 * a(0.2), 0), "back": (7, -1.0 * a(0.1), 0), "chest": (6, -2.0 * a(0), 0), "neck": (13, 0, 0), "nape": (15, 0, 0), "head": (1, 0, 0)})
        P = self.bring(out, "head", V["head"], (0, V["head"].y, 0.022 + 0.003 * sin(2 * u)))
        for s in (-1, 1):
            q = u + (0.5 if s > 0 else 0)
            f, h = q, q + 0.5
            self.limb(out, P, s, "F", (-0.004, 0.016 + 0.040 * cos(f), 0.022 + 0.022 * sin(-f)), point=64 - 44 * cos(f - 0.12), curl=8 - 20 * sin(f), pole=(0.8 * s, -1, 0.4))
            self.limb(out, P, s, "H", (0.004, -0.030 + 0.052 * cos(h), 0.026 + 0.022 * sin(-h)), point=108 - 50 * cos(h - 0.12), curl=10 - 26 * sin(h), pole=(0.8 * s, 1, 0.1))
        self.tail(out, P, [-8 + 5 * sin(2 * u - 0.09 * i) for i in range(TAILS)], side=[5 * a(0.40 + 0.08 * i) for i in range(TAILS)], floor=None)
        self.eyes(out, 0)
        return out, P

    def float(self, u):
        """Nine seconds hung in the water looking about, feet treading; once it stands up out of it to the shoulders to see better."""
        out = {}
        up = smooth(0.34, 0.44, u) - smooth(0.66, 0.78, u)
        yaw = holds(u, ((0.06, 24), (0.26, 0), (0.46, -34), (0.60, 26), (0.80, 0)), 0.07)
        slow = sin(u * 3)
        self.spine(out, {"pelvis": 34 + 22 * up + 2 * slow, "loin": 32 + 26 * up, "back": 30 + 34 * up, "chest": 34 + 38 * up, "neck": (56 + 22 * up, yaw * 0.25, 0), "nape": (52 + 14 * up, yaw * 0.55, 0), "head": (4, yaw, 0)})
        P = self.bring(out, "head", V["head"], (0, 0.24, 0.066 + 0.082 * up + 0.006 * sin(u * 3 + 0.1)))
        for s in (-1, 1):
            f, h = u * 9 + (0.5 if s > 0 else 0), u * 9 + (0 if s > 0 else 0.5)
            self.limb(out, P, s, "F", (0.004, 0.018 + 0.020 * cos(f), 0.016 + 0.014 * sin(f)), point=66 - 24 * cos(f - 0.1), curl=10, pole=(0.9 * s, -1, 0.2))
            self.limb(out, P, s, "H", (0.012, -0.004 + 0.036 * cos(h), 0.014 + 0.018 * sin(h)), point=70 - 32 * cos(h - 0.1), curl=6 - 16 * sin(h), out_=8, pole=(0.9 * s, 1, 0.2))
        self.tail(out, P, [-34 - 14 * up + 4 * i + 6 * sin(u * 3 - 0.08 * i) for i in range(TAILS)], side=[9 * sin(u * 3 + 0.2 - 0.07 * i) for i in range(TAILS)], floor=None)
        self.blink(out, u, 0.05, 0.45, 0.79)
        return out, P

    def swim(self, u):
        """Under water: no legs, a wave running down the back and out along the tail, up and down."""
        out = {}
        long = WAVE * SWIM * SWIM_T
        top = lambda y: 0.006 + 0.052 * smooth(0.25, -0.72, y) ** 1.3  # noqa: E731
        z = lambda y: top(y) * sin(u + y / long)  # noqa: E731
        ys = [J[n][1] for n in SPINE] + [J["head"][1] + 0.12]
        lean = [math.degrees(math.atan2(z(b) - z(a), b - a)) for a, b in zip(ys, ys[1:])]
        self.spine(out, dict(zip(SPINE, lean)))
        P = Vector((0, 0, -J["pelvis"][2] + z(ys[0])))
        ys = np.linspace(J["tail"][1], J["tailTip"][1], TAILS + 1)
        self.tail(out, P, [math.degrees(math.atan2(z(b) - z(a), a - b)) for a, b in zip(ys, ys[1:])], floor=None)
        for s in (-1, 1):
            self.tucked(out, P, s, row=0.2 * sin(u), kick=0.5 + 0.5 * sin(u - 0.35))
        self.eyes(out, 0)
        return out, P

    # ------------------------------------------------------------ over an edge: threaded along a line, once
    def thread(self, line, s):
        """Every joint on the line, the hips s along it."""
        out, at = {}, lambda y: line(s + y - J["pelvis"][1])  # noqa: E731
        ys = [J[n][1] for n in SPINE] + [J["head"][1] + 0.12]
        pts = [at(y) for y in ys]
        self.spine(out, {n: math.degrees(math.atan2(b.z - a.z, b.y - a.y)) for n, a, b in zip(SPINE, pts, pts[1:])})
        P = pts[0] - V["pelvis"]
        ys = np.linspace(J["tail"][1], J["tailTip"][1], TAILS + 1)
        pts = [at(y) for y in ys]
        self.tail(out, P, [math.degrees(math.atan2(b.z - a.z, a.y - b.y)) for a, b in zip(pts, pts[1:])], floor=None)
        return out, P

    def between(self, a, b, k):
        (A, Pa), (C, Pb) = a, b
        q = lambda D, n: D.get(n, Quaternion())  # noqa: E731
        return {n: q(A, n).slerp(q(C, n), k) for n in {**A, **C}}, Pa.lerp(Pb, k)

    def under(self, name, line, s):
        """How a plunge ends: as swim() begins, but tipped nose down as the line is there. Notes for the game where that leaves it."""
        a, b = line(s - 0.02), line(s + 0.02)
        down = -math.degrees(math.atan2(b.z - a.z, b.y - a.y))
        out, P = self.swim(0.0)
        Q = rot(X, -down)
        hip = line(s)
        root = hip - Q @ (V["pelvis"] + P)
        out = dict(out)
        out["pelvis"] = Q @ out["pelvis"]
        ENDS[name] = {"on": round(root.y, 4), "up": round(root.z, 4), "down": round(down, 2)}
        return out, hip - V["pelvis"]

    def dive(self, q):
        """From paddling: the head ducks, the back comes over after it in a hoop, the hind feet, and last the tail whips under."""
        z0 = self.paddle(0.0)[1].z + J["pelvis"][2]
        line = Line(J["pelvis"][1], z0, ((-0.10, 0), (0.24, 14), (0.42, 30), (0.52, 24), (0.98, -62), (1.0, -62)))
        go = 1.62 * (0.62 * q + 0.38 * q * q)
        a, b = self.paddle(0.0), self.thread(line, go)
        out, P = self.between(a, b, smooth(0.0, 0.30, q))
        for s in (-1, 1):
            self.tucked(out, P, s, kick=pulse(q, 0.42, 0.12))
        out, P = self.between(a, (out, P), smooth(0.0, 0.22, q))
        out, P = self.between((out, P), self.under("dive", line, 1.62), smooth(0.78, 1.0, q))
        self.eyes(out, 0)
        return out, P

    def enter(self, q):
        """In off the bank, no splash to speak of: nose first, the rest of it pouring in after."""
        a = self.stand(0.0)
        line = Line(J["pelvis"][1], J["pelvis"][2] + a[1].z, ((-0.1, 0), (0.34, 4), (0.50, 0), (0.90, -50), (1.0, -50)))
        end = 1.55
        go = end * (0.30 * q + 0.70 * q * q) / 1.0
        out, P = self.between(a, self.thread(line, go), smooth(0.0, 0.35, q))
        # the forefeet leave the edge as the chest goes over it, the hind feet give a last shove
        for s in (-1, 1):
            legs, Pl = dict(out), P
            self.tucked(legs, Pl, s, kick=pulse(q, 0.62, 0.10))
            step = 0.10 * smooth(0.0, 0.10, q - 0.03 * (s > 0))
            ground = dict(out)
            y = self.PLANT["fore"][s > 0] + step
            self.leg(ground, Pl, s, "F", (0, y, 0.02 * math.sin(math.pi * smooth(0, 0.12, q - 0.03 * (s > 0)))), heel=40 * smooth(0.12, 0.36, q), yaw=8)
            hop = smooth(0.16, 0.32, q - 0.02 * (s > 0))
            self.leg(ground, Pl, s, "H", (0, self.PLANT["hind"][s > 0] + 0.17 * hop, 0.03 * math.sin(math.pi * hop)), heel=4 + 58 * smooth(0.36, 0.54, q), yaw=10)
            t = "R" if s > 0 else "L"
            for names, k in (((*("scap", "hum", "fore", "hand", "fing"),), smooth(0.12, 0.34, q)), (("fem", "tib", "foot", "toe"), smooth(0.48, 0.66, q))):
                for n in names:
                    out[n + t] = ground.get(n + t, Quaternion()).slerp(legs.get(n + t, Quaternion()), k)
        lie = {}
        lie.update(out)
        self.tail(lie, P, self.LOW, side=0)                                         # the tail comes off the ground after the hips
        for i in range(TAILS):
            n = f"tail{i + 1}"
            out[n] = lie[n].slerp(out[n], smooth(0.10, 0.45, q))
        out, P = self.between((out, P), self.under("enter", line, end), smooth(0.80, 1.0, q))
        self.eyes(out, 0)
        return out, P

    def out(self, q):
        """From paddling up on to a low bank: forepaws on the edge, a heave, the hind feet hopped up under it."""
        a, b = self.paddle(0.0), self.stand(0.0)
        z0, top = a[1].z + J["pelvis"][2], BANK + J["pelvis"][2] + b[1].z
        on, edge = 0.74, 0.40                                                       # m ahead it ends; where the bank begins
        hip = Line(J["pelvis"][1], z0, ((-0.1, 4), (0.20, 14), (0.34, 46), (0.52, 48), (0.70, 0), (1.0, 0)))
        k = (top - z0) / (hip(1.0).z - z0)                                           # made to come out level at the top
        line = lambda s: Vector((0, hip(s).y, z0 + (hip(s).z - z0) * k))  # noqa: E731
        s_end = next(s for s in np.arange(0.4, 1.6, 0.002) if line(s).y >= J["pelvis"][1] + on)
        go = s_end * smooth(0.0, 0.94, q)
        out, P = self.between(a, self.thread(line, go), smooth(0.0, 0.25, q))
        end = ({**b[0]}, b[1] + Vector((0, on, BANK)))
        out, P = self.between((out, P), end, smooth(0.66, 0.94, q))
        for s in (-1, 1):
            t, late = "R" if s > 0 else "L", 0.05 * (s > 0)
            # forefeet: reach the edge, hold it while the chest comes over, then a step on to their places
            hold_y, last_y = edge + 0.035 - J["ballF"][1], on + self.PLANT["fore"][s > 0]
            step = smooth(0.46, 0.64, q - late)
            y, up = hold_y + (last_y - hold_y) * step, 0.030 * math.sin(math.pi * step)
            g = dict(out)
            self.leg(g, P, s, "F", (0, y, BANK + up), heel=30 * pulse(step, 0.35, 0.3), yaw=8)
            grip = smooth(0.10, 0.26, q - late)
            hy, last = edge + 0.055 - J["ballH"][1], on + self.PLANT["hind"][s > 0]
            hop = smooth(0.46, 0.62, q - late)
            hy = hy + (last - hy) * smooth(0.72, 0.88, q - late)
            up = 0.026 * math.sin(math.pi * smooth(0.72, 0.88, q - late)) + 0.02 * (1 - hop)
            self.leg(g, P, s, "H", (0, hy, BANK + up), heel=4 + 30 * (1 - hop), yaw=10)
            w = dict(out)
            self.tucked(w, P, s, kick=0.5 + 0.5 * sin(q * 5 + 0.25 * s))
            p0 = self.paddle(0.0)[0]
            for n in ("scap", "hum", "fore", "hand", "fing"):
                out[n + t] = p0.get(n + t, Quaternion()).slerp(g[n + t], grip)
            for n in ("fem", "tib", "foot", "toe"):
                out[n + t] = p0.get(n + t, Quaternion()).slerp(w[n + t], smooth(0.0, 0.2, q)).slerp(g[n + t], hop)
        lie = dict(out)
        self.tail(lie, P, self.LOW, side=0, floor=BANK)
        for i in range(TAILS):
            n = f"tail{i + 1}"
            out[n] = out[n].slerp(lie[n], smooth(0.74, 1.0, q))
        self.eyes(out, 0)
        ENDS["out"] = {"on": on, "up": BANK, "down": 0.0}
        return out, P

    # ------------------------------------------------------------ the lot
    def once(self, fn):
        """A clip that isn't a loop: animate() comes back to 0 for the last frame, where this gives the end."""
        begun = []

        def at(u):
            q = 1.0 if u == 0 and begun else u
            begun.append(u)
            return fn(q)
        return at

    def clips(self):
        for n, s in (("stand", 8), ("alert", 6), ("sit", 7), ("rest", 10), ("groom", 6), ("roll", 7), ("eat", 6)):
            yield n, s * FPS, getattr(self, n)
        yield "shake", round(1.5 * FPS), self.once(self.shake)
        for n, g in GAITS.items():
            yield n, round(g["T"] * FPS), lambda u, g=g: self.gait(u, g)
        yield "slide", 1 * FPS, self.slide
        yield "enter", round(1.1 * FPS), self.once(self.enter)
        yield "paddle", round(0.8 * FPS), self.paddle
        yield "float", 9 * FPS, self.float
        yield "dive", round(1.3 * FPS), self.once(self.dive)
        yield "swim", round(SWIM_T * FPS), self.swim
        yield "out", round(1.5 * FPS), self.once(self.out)


SWIM_T = 0.475                                     # s for one wave to pass: it is 1.08 m long, a little under the animal
