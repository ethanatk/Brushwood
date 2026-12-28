"""How a Steller sea lion moves: heaped asleep on a rock, propped on its fore flippers, roaring, walking on all four; and in the water,
flying along on its fore flippers.

Angles are about the animal's own axes as it lies in sealion.py: +X its right, +Y ahead, +Z up. Turning about +X lifts what points ahead.
As sculpted the trunk is straight, the fore flippers are held out and down and the hind ones out to the sides: halfway between standing and
swimming. Unlike a seal it gets all four under it, so the flippers are placed first and the short limbs bent to reach them.

Bull and cow share the bones. The bull's bulk meets the ground, and his flippers his sides, elsewhere, so each clip is worked out for both:
"walk" is the cow's (and the young's), "bull_walk" the bull's. All lengths here are before `sizes`.
"""
import math

from mathutils import Matrix, Quaternion, Vector
import numpy as np

import bigfoot_moves as B
from bigfoot_moves import X, Y, Z, cos, rot, sin, smooth

FPS = B.FPS = 30

# (how far along it, half its width there, half its height, how high the middle is)
SECTS = {
    "cow": [(-1.090, 0.040, 0.036, 0.215), (-1.000, 0.088, 0.078, 0.215), (-0.880, 0.142, 0.130, 0.218), (-0.700, 0.192, 0.180, 0.230), (-0.450, 0.238, 0.226, 0.250),
            (-0.150, 0.268, 0.256, 0.270), (0.100, 0.274, 0.268, 0.282), (0.320, 0.252, 0.260, 0.290), (0.500, 0.208, 0.224, 0.300), (0.660, 0.166, 0.182, 0.316),
            (0.820, 0.134, 0.147, 0.333), (0.980, 0.114, 0.121, 0.344), (1.080, 0.092, 0.092, 0.345), (1.220, 0.055, 0.050, 0.338)],
    "bull": [(-1.090, 0.040, 0.036, 0.215), (-1.000, 0.090, 0.080, 0.215), (-0.880, 0.144, 0.132, 0.218), (-0.700, 0.194, 0.184, 0.232), (-0.450, 0.246, 0.236, 0.256),
             (-0.150, 0.298, 0.288, 0.292), (0.100, 0.338, 0.336, 0.326), (0.320, 0.350, 0.366, 0.346), (0.500, 0.326, 0.354, 0.350), (0.660, 0.284, 0.312, 0.352),
             (0.820, 0.232, 0.256, 0.354), (0.980, 0.166, 0.176, 0.354), (1.080, 0.116, 0.120, 0.350), (1.220, 0.070, 0.066, 0.338)],
}
SIZES = {"bull": 1.22, "cow": 1.0, "young": 0.66}
YOUNG_HEAD = 1.14


def along(sect, y, i):
    """The section's i-th measure at y, smooth between those given (Catmull-Rom)."""
    y = min(max(y, sect[0][0]), sect[-1][0])
    k = next(j for j in range(len(sect) - 1) if y <= sect[j + 1][0])
    a, b = sect[k], sect[k + 1]
    z, c = sect[max(k - 1, 0)], sect[min(k + 2, len(sect) - 1)]
    w = b[0] - a[0]
    t = (y - a[0]) / w
    m0 = (b[i] - z[i]) / (b[0] - z[0]) * w
    m1 = (c[i] - a[i]) / (c[0] - a[0]) * w
    return (2 * t ** 3 - 3 * t * t + 1) * a[i] + (t ** 3 - 2 * t * t + t) * m0 + (3 * t * t - 2 * t ** 3) * b[i] + (t ** 3 - t * t) * m1


J = {k: np.array(v, dtype=float) for k, v in {
    "back": (0, -0.100, 0.275), "chest": (0, 0.180, 0.290), "neck1": (0, 0.460, 0.300), "neck2": (0, 0.640, 0.318), "neck3": (0, 0.810, 0.334), "head": (0, 0.980, 0.345),
    "jaw": (0, 1.075, 0.318), "loin": (0, -0.100, 0.270), "rump": (0, -0.440, 0.250), "stern": (0, -0.860, 0.218), "tail": (0, -1.060, 0.215), "tailTip": (0, -1.190, 0.212),
    "arm": (0.150, 0.360, 0.220), "elbow": (0.238, 0.225, 0.080), "hand": (0.360, 0.270, -0.150),
    "leg": (0.090, -0.740, 0.200), "knee": (0.152, -0.695, 0.128), "foot": (0.185, -0.925, 0.075),
}.items()}

V = lambda *p: Vector(p)  # noqa: E731
FORE_D, FORE_N = V(0.80, -0.30, -0.52).normalized(), V(0.50, 0.0, 0.85)
HIND_D, HIND_N = V(0.92, -0.39, -0.06).normalized(), V(0.05, 0.0, 1.0)
FORE_N = (FORE_N - FORE_D * FORE_N.dot(FORE_D)).normalized()
HIND_N = (HIND_N - HIND_D * HIND_N.dot(HIND_D)).normalized()
PALM, TOES = 0.15, 0.11                                              # how far out along a flipper it bends
SOLE, HEEL = 0.034, 0.036                                            # how high the wrist and the ankle are over the ground with the flipper flat on it
HEADS = {"cow": (1.0, 1.0, 1.0), "bull": (1.32, 1.17, 1.27)}            # the head's width, length and height
LINE = [("stern", -9, 0), ("rump", -0.860, 0.090), ("loin", -0.440, 0.150), ("back", -0.100, 0.140), ("chest", 0.180, 0.140), ("neck1", 0.470, 0.100), ("neck2", 0.640, 0.085),
        ("neck3", 0.810, 0.080), ("head", 0.985, 0.090)]
EYES = {"cow": (0.0922, 1.1359, 0.3785), "bull": (0.1181, 1.1655, 0.3874)}
LOOK = np.array((0.80, 0.555, 0.225)) / 0.9995        # each one's right eye, and where it looks
SHUT = 105
CLOSED = 3.0                                                         # degrees the jaw comes up from the sculpt, whose lips are parted, to shut the mouth


def lid_turn(s, deg):
    return rot(Z.cross(Vector(LOOK) * Vector((s, 1, 1))).normalized(), deg)


def skeleton():
    heads, tails, parents = {}, {}, {}

    def bone(n, a, b, parent):
        heads[n], tails[n], parents[n] = tuple(a), tuple(b), parent
    bone("root", (0, 0, 0), (0, 0.4, 0), None)
    bone("pelvis", J["back"], J["back"] + (0, 0.08, 0), "root")                       # carries it all, from its middle (its name is for animate())
    bone("back", J["back"], J["chest"], "pelvis")
    bone("chest", J["chest"], J["neck1"], "back")
    bone("neck1", J["neck1"], J["neck2"], "chest")
    bone("neck2", J["neck2"], J["neck3"], "neck1")
    bone("neck3", J["neck3"], J["head"], "neck2")
    bone("head", J["head"], J["head"] + (0, 0.28, 0), "neck3")
    bone("jaw", J["jaw"], J["jaw"] + (0, 0.16, -0.02), "head")
    bone("loin", J["loin"], J["rump"], "pelvis")
    bone("rump", J["rump"], J["stern"], "loin")
    bone("stern", J["stern"], J["tail"], "rump")
    bone("tail", J["tail"], J["tailTip"], "stern")
    bone("throat", J["neck1"] + (0, -0.02, 0.05), J["neck1"] + (0, 0.02, -0.20), "chest")       # the loose fat: under the neck,
    bone("belly", (0, -0.20, 0.32), (0, -0.20, 0.05), "pelvis")                                  # and along the belly
    for s, t in ((1, "R"), (-1, "L")):
        m = np.array((s, 1, 1))
        for n, b in (("lid", "cow"), ("lidB", "bull")):                               # their eyes sit elsewhere, so each has lids of its own
            e = np.array(EYES[b])
            bone(n + t, e * m, (e + (0, 0.02, 0)) * m, "head")
        bone("arm" + t, J["arm"] * m, J["elbow"] * m, "chest")
        bone("elbow" + t, J["elbow"] * m, J["hand"] * m, "arm" + t)
        a = J["hand"] + np.array(FORE_D) * PALM
        bone("hand" + t, J["hand"] * m, a * m, "elbow" + t)
        bone("palm" + t, a * m, (a + np.array(FORE_D) * 0.2) * m, "hand" + t)
        bone("leg" + t, J["leg"] * m, J["knee"] * m, "rump")
        bone("knee" + t, J["knee"] * m, J["foot"] * m, "leg" + t)
        a = J["foot"] + np.array(HIND_D) * TOES
        bone("foot" + t, J["foot"] * m, a * m, "knee" + t)
        bone("toes" + t, a * m, (a + np.array(HIND_D) * 0.15) * m, "foot" + t)
    return heads, tails, parents


def rig(parents, heads, tails):
    ob = B.rig(parents, heads, tails)
    ob.data.name = "sealion"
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


def basis(d, n):
    """The turn that takes +Y to d and +Z as near n as may be."""
    d = d.normalized()
    n = (n - d * n.dot(d)).normalized()
    return Matrix((d.cross(n), d, n)).transposed().to_quaternion()


def mirror(v, s):
    return Vector((v.x * s, v.y, v.z))


def bump(u, *t):
    """0, up between t0 and t1, down again between t2 and t3."""
    return smooth(t[0], t[1], u) - smooth(t[2], t[3], u)


def lag(u, n, by):
    """sin(n u), a little late, and still 0 at 0."""
    return sin(u * n - by) + sin(by)


def blinks(u, *at):
    return min(sum(math.exp(-(((u - a) / 0.007) ** 2)) for a in at), 1)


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


class Body:
    """The bones worked out: where things get to, and limbs bent to reach."""

    def __init__(self, body="cow"):
        self.body, self.sect = body, SECTS[body]
        self.heads, _, self.parents = skeleton()
        self.H = {k: Vector(v) for k, v in self.heads.items()}
        self.worst, self.over, self.far = 0, 0, {}
        self.skin = []                                               # points round the trunk and under the head, by which it is laid on the ground
        for i, (n, b, _) in enumerate(LINE[:-1]):
            lo, hi = max(b, self.sect[0][0]), LINE[i + 1][1]
            for y in np.linspace(lo, hi, 5):
                w, h, c = (along(self.sect, y, k) for k in (1, 2, 3))
                for a in range(0, 360, 20):
                    r = math.radians(a)
                    self.skin.append((n, V(w * math.sin(r), y, c - h * math.cos(r))))
        k = HEADS[body]
        self.skin += [("head", V(x * k[0], 0.98 + y * k[1], 0.345 + z * k[2])) for x, y, z in
                      ((0, 0.12, -0.095), (0, 0.22, -0.084), (0.09, 0.09, -0.04), (-0.09, 0.09, -0.04), (0.055, 0.24, -0.045), (-0.055, 0.24, -0.045), (0, 0.29, -0.02))]
        self.flank = along(self.sect, 0.02, 1)

    def frame(self, out, P, bone):
        """(where the bone's joint has gone, how it is turned in all)"""
        if bone is None:
            return V(0, 0, 0), Quaternion()
        pb = self.parents[bone]
        at, q = self.frame(out, P, pb)
        base = self.H[pb] if pb else V(0, 0, 0)
        at = at + q @ (self.H[bone] - base)
        if bone == "pelvis":
            at = at + P
        return at, q @ out.get(bone, Quaternion())

    def point(self, out, P, bone, p):
        at, q = self.frame(out, P, bone)
        return at + q @ (Vector(p) - self.H[bone])

    def lay(self, out, P, sink=0.014, only=None):
        """Let it down till it lies on the ground, its fat giving a little."""
        fr = {b: self.frame(out, P, b) for b in {b for b, _ in self.skin}}
        low = min((fr[b][0] + fr[b][1] @ (v - self.H[b])).z for b, v in self.skin if only is None or b in only)
        return P - V(0, 0, low + sink)

    def reach(self, out, P, s, fore, want, Qf, bend=0, pole=None, part=0.42):
        """Bend a limb so its wrist (or ankle) gets to `want`, the flipper turned to Qf (from basis()); bend: its outer half curled up."""
        t = "R" if s > 0 else "L"
        a, b, c, d = (n + t for n in (("arm", "elbow", "hand", "palm") if fore else ("leg", "knee", "foot", "toes")))
        S, Qp = self.frame(out, P, self.parents[a])
        S = S + Qp @ (self.H[a] - self.H[self.parents[a]])
        v1, v2 = self.H[b] - self.H[a], self.H[c] - self.H[b]
        l1, l2 = v1.length, v2.length
        w = want - S
        full = l1 + l2
        self.worst = max(self.worst, w.length / full)
        if w.length > full * 0.998:
            self.over = max(self.over, w.length - full * 0.998)
            self.far[a] = max(self.far.get(a, 0), w.length / full)
            w = w * (full * 0.998 / w.length)
        D = max(w.length, abs(l1 - l2) * 1.02 + 0.01)
        e = w.normalized()
        x = (l1 * l1 - l2 * l2 + D * D) / (2 * D)
        h = math.sqrt(max(l1 * l1 - x * x, 0))
        pl = Qp @ mirror(pole or (V(0.55, -1, 0.15) if fore else V(0.8, 1.0, 0.1)), s)
        pl = (pl - e * pl.dot(e)).normalized()
        E = e * x + pl * h
        q1 = (Qp @ v1).rotation_difference(E) @ Qp
        q2 = (q1 @ v2).rotation_difference(e * D - E) @ q1
        rest = basis(mirror(FORE_D if fore else HIND_D, s), mirror(FORE_N if fore else HIND_N, s))
        q3 = Qf @ rest.inverted()
        ax = (e * D - E).normalized()                                 # half the flipper's twist is taken up along the forearm
        rel = q3 @ q2.inverted()
        if rel.w < 0:
            rel.negate()
        tw = 2 * math.atan2(V(rel.x, rel.y, rel.z).dot(ax), rel.w)
        tw = (tw + math.pi) % math.tau - math.pi
        q2 = Quaternion(ax, tw * part) @ q2
        out[a], out[b], out[c] = Qp.inverted() @ q1, q1.inverted() @ q2, q2.inverted() @ q3
        n, dd = mirror(FORE_N if fore else HIND_N, s), mirror(FORE_D if fore else HIND_D, s)
        out[d] = Quaternion(dd.cross(n), math.radians(bend))

    def flat(self, s, fore, back, tip=0, bank=0):
        """How a flipper is turned that lies on the ground: back: degrees its end points behind straight out; tip: its end lower than its root."""
        r = math.radians(back)
        d = V(math.cos(r) * s, -math.sin(r), 0)
        n = Z
        if tip:
            q = Quaternion(d.cross(Z), -math.radians(tip))
            d, n = q @ d, q @ n
        if bank:
            n = Quaternion(d, math.radians(bank) * s) @ n
        return basis(d, n)

    # ------------------------------------------------------------ parts

    def spine(self, out, fore=0, rear=0, yaw=0, tail=0):
        """fore: the forepart curled up from the middle; rear: the hind part up; yaw: the whole bent to its left, as a bow."""
        out["back"] = rot(Z, yaw * 0.25) @ rot(X, fore * 0.45)
        out["chest"] = rot(Z, yaw * 0.25) @ rot(X, fore * 0.55)
        out["loin"] = rot(Z, -yaw * 0.2) @ rot(X, -rear * 0.40)
        out["rump"] = rot(Z, -yaw * 0.3) @ rot(X, -rear * 0.45)
        out["stern"] = rot(X, -rear * 0.15 - tail)

    def neck(self, out, lift, yaw=0, nod=0, tilt=0):
        for n, a, b in (("neck1", 0.38, 0.20), ("neck2", 0.34, 0.25), ("neck3", 0.28, 0.27)):
            out[n] = rot(Z, yaw * b) @ rot(X, lift * a)
        out["head"] = rot(Z, yaw * 0.28) @ rot(X, nod) @ rot(Y, tilt)

    def eyes(self, out, shut):
        for s, t in ((1, "R"), (-1, "L")):
            out["lid" + t] = out["lidB" + t] = lid_turn(s, SHUT * min(max(shut, 0), 1))

    def fat(self, out, along_=0, side=0):
        """The loose fat, swung ahead and to its left (degrees)."""
        out["throat"] = rot(X, along_) @ rot(Y, side)
        out["belly"] = rot(X, along_ * 0.6) @ rot(Y, side * 0.6)



# ---------------------------------------------------------------- the movements

# m/s, and seconds for one round of the limbs (before `sizes`). Those on land are guesses: no source gave any
GAITS = {"walk": (0.55, 1.05), "hurry": (1.45, 0.62), "climb": (0.36, 1.35), "cruise": (1.2, 1.7), "swim": (2.2, 1.7), "porpoise": (4.2, 1.4)}
SPEEDS = {k: v for k, (v, _) in GAITS.items()}
DROP, LEDGE = 0.8, 0.35                                              # how high over the water a plunge begins, and a hauling out ends (m, before `sizes`)
STEEP = 38                                                           # degrees down as a dive or a plunge ends, and up as `surface` begins
WATER = ("bob", "cruise", "swim", "porpoise", "dive", "surface")
ONCE = ("rise", "lie", "plunge", "haul", "dive", "surface")
# where in a clip a sound belongs, 0..1
MARKS = {"roar": (0.16, 0.50), "threat": (0.12, 0.45, 0.74), "grumble": (0.40,), "plunge": (0.62,), "haul": (0.36,)}
STILLS = {"sleep": (0.0,), "side": (0.0, 0.5), "doze": (0.1, 0.62), "prop": (0.0, 0.35), "preen": (0.0, 0.5), "roar": (0.24,), "threat": (0.18, 0.5), "grumble": (0.42,), "walk": (0.0, 0.25, 0.5, 0.75),
          "hurry": (0.0, 0.25, 0.5, 0.75), "climb": (0.0, 0.5), "slide": (0.0,), "rise": (0.3, 0.6), "lie": (0.5,), "plunge": (0.2, 0.4, 0.55, 0.7, 0.999), "haul": (0.0, 0.2, 0.35, 0.5, 0.65, 0.8, 0.999),
          "bob": (0.0,), "cruise": (0.0, 0.5), "swim": (0.0, 0.45, 0.7, 0.85), "porpoise": (0.0, 0.25, 0.5, 0.75), "dive": (0.0, 0.35, 0.7, 0.999), "surface": (0.0, 0.4, 0.75)}

NONE = dict(x=0.0, y=0.0, z=0.0, pitch=0.0, roll=0.0, head=0.0, fore=0.0, rear=0.0, bow=0.0, tail=0.0, lift=0.0, turn=0.0, nod=0.0, tilt=0.0, jaw=0.0, shut=0.0, fat=0.0, slop=0.0)
SIDES = ((1, "R"), (-1, "L"))
LIMBS = [(fore, s) for fore in (True, False) for s in (1, -1)]


class Poser(Body):
    """A pose is a dict of numbers for the trunk (see trunk()) and, for each limb, where its flipper is: on the ground ("g", place, turn, bend),
    or held as it would be in the resting body ("b", place, line, back, bend)."""

    def __init__(self, body="cow"):
        super().__init__(body)
        self.bull = body == "bull"
        self.kept = {}

    def trunk(self, p):
        out = {}
        out["pelvis"] = rot(Z, p["head"]) @ rot(X, p["pitch"]) @ rot(Y, p["roll"])
        self.spine(out, p["fore"], p["rear"], p["bow"], p["tail"])
        self.neck(out, p["lift"], p["turn"], p["nod"], p["tilt"])
        self.eyes(out, p["shut"])
        self.fat(out, p["fat"], p["slop"])
        out["jaw"] = rot(X, CLOSED - p["jaw"])
        return out, V(p["x"], p["y"], p["z"])

    def held(self, e, out, P, fore, s):
        if e[0] == "g":
            return e[1], e[2], e[3]
        o, q = self.frame(out, P, "chest" if fore else "rump")
        return o + q @ (mirror(Vector(e[1]), s) - self.H["chest" if fore else "rump"]), q @ basis(mirror(Vector(e[2]), s), mirror(Vector(e[3]), s)), e[4]

    def pose(self, p, L):
        out, P = self.trunk(p)
        for fore, s in LIMBS:
            at, q, bend = self.held(L[fore, s], out, P, fore, s)
            self.reach(out, P, s, fore, at, q, bend)
        return out, P

    def series(self, q, keys):
        """The pose at q from [(time, numbers, limbs)], each number running smoothly through them."""
        p = {k: keyed(q, [(t, a[k]) for t, a, _ in keys]) for k in NONE}
        out, P = self.trunk(p)
        i = max(j for j in range(len(keys)) if keys[j][0] <= q + 1e-9)
        for fore, s in LIMBS:
            at, qf, bend = self.held(keys[i][2][fore, s], out, P, fore, s)
            if i + 1 < len(keys):
                k = smooth(keys[i][0], keys[i + 1][0], q)
                at2, q2, b2 = self.held(keys[i + 1][2][fore, s], out, P, fore, s)
                at, qf, bend = at.lerp(at2, k), qf.slerp(q2, k), bend + (b2 - bend) * k
            self.reach(out, P, s, fore, at, qf, bend)
        return out, P

    def low(self, p, only=None):
        out, P = self.trunk(p)
        fr = {b: self.frame(out, P, b) for b in {b for b, _ in self.skin}}
        return min((fr[b][0] + fr[b][1] @ (v - self.H[b])).z for b, v in self.skin if only is None or b in only)

    def down(self, p, key, lo, hi, sink=0.016, only=None):
        """Lay the trunk on the ground, and turn `key` till the head lies there as well."""
        trunk = ("stern", "rump", "loin", "back", "chest")
        p = {**p, "z": 0.0}
        p["z"] = -self.low(p, only or trunk) - sink
        if key:
            up = self.low({**p, key: lo}, ("head",)) > -0.008
            for _ in range(24):
                mid = (lo + hi) / 2
                if (self.low({**p, key: mid}, ("head",)) > -0.008) == up:
                    lo = mid
                else:
                    hi = mid
            p[key] = lo
        return p

    def joint(self, p, bone):
        out, P = self.trunk(p)
        return self.point(out, P, bone if bone in ("chest", "rump") else self.parents[bone], self.H[bone])

    # ------------------------------------------------------------ the poses that others begin or end with

    def keep(self, name, fn):
        if name not in self.kept:
            self.kept[name] = fn()
        return self.kept[name]

    def asleep(self):
        """Flat on its belly, chin on the rock."""
        def make():
            p = self.down({**NONE, "pitch": -3, "fore": -4, "rear": -3, "turn": 16, "tilt": 7, "nod": 12, "shut": 1, "fat": 2}, "lift", 20, -60)
            wx = self.flank + (0.055 if not self.bull else 0.035)
            y = 0.175 if not self.bull else 0.215
            L = {(True, s): ("g", V((wx + (0.02 if s > 0 else 0)) * s, y - (0.03 if s > 0 else 0), SOLE), self.flat(s, True, 74 if s > 0 else 62), 0) for s in (1, -1)}
            L.update({(False, s): ("g", V(0.185 * s, -0.955, HEEL), self.flat(s, False, 58 if s > 0 else 48), 0) for s in (1, -1)})
            return p, L
        return self.keep("asleep", make)

    def propped(self):
        """Up on its fore flippers, the hind ones turned forward under it, looking about."""
        def make():
            p = {**NONE, "pitch": 16.5, "fore": 13, "rear": 13.5, "lift": 50, "nod": -72}
            if self.bull:
                p.update(pitch=13, fore=12, rear=11, lift=46, nod=-66)
            p = self.down(p, None, 0, 0, only=("stern", "rump", "loin"))
            a, h = self.joint(p, "armR"), self.joint(p, "legR")
            wx = 0.330 if not self.bull else 0.400
            L = {(True, s): ("g", V(wx * s, a.y - 0.045, SOLE), self.flat(s, True, 32), 0) for s in (1, -1)}
            L.update({(False, s): ("g", V(0.265 * s, h.y - 0.075, HEEL), self.flat(s, False, -44), 0) for s in (1, -1)})
            return p, L
        return self.keep("propped", make)

    TUCK = ("b", (0.30, 0.055, 0.115), (0.02, -0.99, -0.16), (0.97, 0.02, 0.24), 4)
    TRAIL = ("b", (0.115, -1.060, 0.165), (0.10, -0.99, 0.02), (0.35, 0.03, 0.94), 0)

    def tuck(self):
        a = self.TUCK
        return ("b", (self.flank + 0.018, a[1][1] + (0.05 if self.bull else 0), a[1][2]), *a[2:])

    def floating(self):
        """At the surface, its back awash and its face out."""
        top = along(self.sect, 0.0, 2) + along(self.sect, 0.0, 3)
        return {**NONE, "z": -top + 0.045, "pitch": 3, "fore": 3, "lift": 23, "nod": -23, "rear": -5}, {(f, s): self.tuck() if f else self.TRAIL for f, s in LIMBS}

    def sunk(self):
        """Under water, stretched out; its middle at the height 0."""
        return {**NONE, "z": -J["back"][2], "fore": 1, "lift": 1, "nod": -1}, {(f, s): self.tuck() if f else self.TRAIL for f, s in LIMBS}

    def tip(self, p, deg, on, up):
        """The same pose, tipped nose up about its middle and moved."""
        return {**p, "pitch": p["pitch"] + deg, "y": p["y"] + on, "z": p["z"] + up}

    # ------------------------------------------------------------ ashore

    def sleep(self, u):
        p, L = self.asleep()
        br = sin(u * 3)
        peek = bump(u, 0.62, 0.64, 0.72, 0.75)
        return self.pose({**p, "fore": p["fore"] + 0.9 * br, "lift": p["lift"] - 0.8 * br, "slop": 0.8 * lag(u, 3, 0.1), "shut": 1 - 0.5 * peek, "nod": p["nod"] + 0.4 * br}, L)

    def side(self, u):
        """Rolled on its side, belly out, one flipper on its flank; now and then it lifts that and rubs itself."""
        def make():
            p = self.down({**NONE, "roll": 78, "fore": 4, "rear": -5, "bow": -4, "shut": 1, "nod": -6}, "turn", 30, -80)
            return p, None
        p, _ = self.keep("side", make)
        br = sin(u * 3)
        itch = bump(u, 0.36, 0.42, 0.62, 0.70)
        rub = itch * sin(u * 26)
        w = self.flank
        top = ("b", (w + 0.010 + 0.05 * itch, 0.075 + 0.09 * itch, 0.150 - 0.16 * itch + 0.018 * rub), (0.05 - 0.10 * itch, -0.99 + 0.45 * itch, -0.12 - 0.85 * itch), (0.98, 0.05, 0.20), 5 + 14 * itch)
        under = ("b", (0.225 if not self.bull else 0.300, 0.300, -0.105 if not self.bull else -0.095), (0.06, -0.42, -0.90), (0.99, 0.0, 0.06), 0)
        L = {(True, -1): top, (True, 1): under,
             (False, -1): ("b", (0.130, -1.030, 0.120 + 0.012 * sin(u * 2)), (0.10, -0.95, -0.30), (0.95, 0.1, 0.2), 6 + 6 * sin(u * 2 + 0.2)),
             (False, 1): ("b", (0.150, -1.020, 0.130), (0.10, -0.90, -0.42), (0.98, 0.1, 0.1), 0)}
        return self.pose({**p, "fore": p["fore"] + 1.0 * br, "slop": 1.2 * sin(u * 3 - 0.1) + 1.5 * rub, "roll": p["roll"] + 0.5 * rub}, L)

    def doze(self, u):
        """Asleep sitting up, its nose to the sky; it sags, little by little, and catches itself."""
        p, L = self.propped()
        br = sin(u * 3)
        sag = keyed(u, [(0, 0), (0.12, 0.04), (0.50, 0.55), (0.64, 1.0), (0.70, -0.10), (0.80, 0.03), (1.0, 0)])
        return self.pose({**p, "x": 0.012 * sin(u), "bow": 2 * sin(u + 0.1), "fore": p["fore"] + 1.0 * br - 2 * sag, "lift": p["lift"] + 17 - 22 * sag + br, "nod": p["nod"] + 52 - 26 * sag, "turn": 8 * sin(u + 0.2) * (1 - 0.5 * sag),
                          "tilt": 7 * sag, "shut": 1 - 0.7 * bump(u, 0.665, 0.685, 0.72, 0.76), "fat": -4 * sag + 0.8 * br, "slop": 1.2 * sin(u - 0.1)}, L)

    def prop(self, u):
        """Up on its fore flippers, looking one way and then the other."""
        p, L = self.propped()
        br = sin(u * 3)
        a, b = bump(u, 0.14, 0.23, 0.46, 0.55), bump(u, 0.62, 0.70, 0.88, 0.97)
        late = bump(u, 0.17, 0.27, 0.49, 0.59) * 46 - bump(u, 0.65, 0.74, 0.91, 1.0) * 38
        yaw = 46 * a - 38 * b
        return self.pose({**p, "turn": yaw, "bow": 0.10 * yaw, "x": -0.012 * a + 0.012 * b, "fore": p["fore"] + 0.8 * br, "lift": p["lift"] + 3 * a - 6 * b + 0.8 * br, "nod": p["nod"] + 2 * a + 5 * b, "tilt": -3 * a + 4 * b,
                          "fat": 0.7 * lag(u, 3, 0.1), "slop": 0.09 * (late - yaw), "shut": blinks(u, 0.34, 0.60, 0.80)}, L)

    def preen(self, u):
        """Its neck bent right round, rubbing its shoulder with its muzzle."""
        p, L = self.propped()
        r = bump(u, 0.02, 0.16, 0.84, 0.98)
        rub = r * (0.5 + 0.5 * bump(u, 0.18, 0.26, 0.44, 0.50) + 0.5 * bump(u, 0.54, 0.60, 0.74, 0.80))
        w = rub * sin(u * 12)
        return self.pose({**p, "turn": 136 * r + 5 * w, "bow": 18 * r, "x": -0.012 * r, "fore": p["fore"] - 6 * r, "lift": p["lift"] - (34 if not self.bull else 30) * r + 6 * w, "nod": p["nod"] + 26 * r + 7 * rub * sin(u * 12 - 0.15), "tilt": 16 * r + 5 * w,
                          "jaw": 3 * rub, "shut": 0.75 * rub, "fat": 1.5 * w, "slop": -5 * r + 2 * rub * sin(u * 12 - 0.2)}, L)

    def roar(self, u):
        """Two long roars, the head thrown up and the neck pumping."""
        p, L = self.propped()

        def one(t):
            return bump(u, t, t + 0.07, t + 0.22, t + 0.32)
        a, b = one(0.10), one(0.45)
        r = a + b
        gulp = bump(u, 0.03, 0.08, 0.09, 0.14) + bump(u, 0.38, 0.43, 0.44, 0.49)
        shake = r * sin(u * 30)
        return self.pose({**p, "y": 0.012 * r - 0.012 * gulp, "fore": p["fore"] + 1.5 * r - 3 * gulp, "lift": p["lift"] + 9 * r - 9 * gulp + 0.9 * shake, "nod": p["nod"] + 34 * r - 8 * gulp, "turn": 16 * a - 20 * b, "jaw": 27 * r + 1.8 * shake + 2 * gulp,
                          "shut": 0.45 * r, "fat": 5 * r - 6 * gulp + 2.6 * r * sin(u * 30 - 0.2), "slop": 1.5 * sin(u * 2)}, L)

    def threat(self, u):
        """Squaring up to a neighbor in front of it: mouth wide open, neck low, weaving, and three lunges that stop short."""
        p, L = self.propped()

        def one(t):
            return bump(u, t, t + 0.045, t + 0.07, t + 0.20)
        a, b, c = one(0.10), one(0.43), one(0.72)
        g = a + b + c
        late = one(0.13) + one(0.46) + one(0.75)
        weave = 20 * sin(u * 2 + 0.08)
        return self.pose({**p, "pitch": p["pitch"] - 3 - 2 * g, "y": 0.02 + 0.055 * g, "fore": p["fore"] - 4 - 3 * g, "lift": p["lift"] - 13 - 13 * g, "nod": p["nod"] + 17 + 17 * g, "turn": weave - 6 * a + 9 * b - 8 * c, "tilt": 9 * sin(u * 2 + 0.2), "bow": 0.12 * weave,
                          "jaw": 15 + 12 * g + 1.5 * sin(u * 9), "fat": 9 * (g - late) + 2, "slop": -3 * cos(u * 2 + 0.05), "shut": 0.15 * g}, L)

    def grumble(self, u):
        """Woken by a neighbor: the head comes up, it gapes and complains to that side, and drops back to sleep."""
        p, L = self.asleep()
        r = keyed(u, [(0, 0), (0.12, 0), (0.24, 1), (0.60, 0.92), (0.76, 0.10), (0.80, 0), (1, 0)])
        g = bump(u, 0.32, 0.37, 0.46, 0.55)
        thud = math.exp(-(((u - 0.80) / 0.02) ** 2))
        up = 44 if not self.bull else 38
        return self.pose({**p, "fore": p["fore"] + 6 * r, "lift": p["lift"] + (up - p["lift"]) * r + 5 * g + 0.8 * sin(u * 2) * (1 - r), "nod": p["nod"] - 42 * r + 12 * g, "turn": p["turn"] + 34 * r + 8 * g, "tilt": p["tilt"] * (1 - r), "jaw": 22 * g + 3 * r,
                          "shut": 1 - 0.95 * bump(u, 0.12, 0.17, 0.72, 0.86), "fat": 2 - 4 * r + 4 * g + 5 * thud, "slop": 2 * thud}, L)

    def step(self, q, down, reach, lift, peel):
        """A flipper's round: (ahead, up, how far its heel has peeled off). It meets and leaves the ground at the ground's own speed."""
        if q < down:
            t = q / down
            return reach * (0.5 - t), 0.0, peel * smooth(0.68, 1.0, t)
        t = (q - down) / (1 - down)
        m = -reach / down * (1 - down)
        h00, h10, h01, h11 = 2 * t ** 3 - 3 * t * t + 1, t ** 3 - 2 * t * t + t, -2 * t ** 3 + 3 * t * t, t ** 3 - t * t
        return reach * (h01 - h00) / 2 + (h10 + h11) * m, lift * math.sin(math.pi * t) ** 1.5, peel * (1 - smooth(0.0, 0.75, t))

    def gait(self, u, name, p, when, down, lift, peel, stance):
        """All four flippers for a gait. when: at what u each comes down; stance: (hip height; how far out and ahead of its joint each pair is set)."""
        v, T = GAITS[name]

        def make():
            q = {**NONE, **p}
            q["z"] = 0.0
            q["z"] = stance[0] - self.joint(q, "legR").z
            return q, self.joint(q, "armR"), self.joint(q, "legR")
        base, arm, leg = self.keep(name, make)
        self.stance = (when, down)
        L = {}
        for fore, s in LIMBS:
            f = 0 if fore else 1
            y, up, off = self.step((u - when[fore, s]) % 1.0, down[f], v * T * down[f], lift[f], peel[f])
            x, ahead = stance[1 + f]
            j = arm if fore else leg
            long = PALM if fore else TOES                                                       # it peels off the ground from the wrist, on the outer half
            r = math.radians(off)
            back = 30 if fore else -38
            d = V(math.cos(math.radians(back)) * s, -math.sin(math.radians(back)), 0)
            at = V(x * s, j.y + ahead + y, (SOLE if fore else HEEL) + up) + d * long * (1 - math.cos(r)) + Z * long * math.sin(r)
            flop = 26 * up / lift[f]
            L[fore, s] = ("g", at, self.flat(s, fore, back, tip=off + flop * 0.5), -off * 0.95 - flop * 0.5)
        return base, L

    def walk(self, u):
        """One flipper after another, the weight rolling from side to side and the heavy head swinging against it."""
        p, L = self.gait(u, "walk", dict(pitch=10 if not self.bull else 8.5, fore=10, rear=12, lift=36, nod=-54), {(False, 1): 0.0, (True, 1): 0.25, (False, -1): 0.5, (True, -1): 0.75}, (0.64, 0.64), (0.075, 0.055), (34, 30),
                         (0.255, (0.315 if not self.bull else 0.345, -0.012), (0.215, -0.015)))
        return self.pose({**p, "x": 0.030 * sin(u - 0.10), "z": p["z"] + 0.012 * cos(2 * (u - 0.42)), "roll": 4.5 * sin(u - 0.06), "head": 4 * cos(u + 0.02), "bow": 9 * cos(u - 0.42), "turn": -9 * cos(u - 0.42) + 5 * sin(u - 0.1),
                          "pitch": p["pitch"] + 1.5 * cos(2 * (u - 0.30)), "lift": p["lift"] + 5 * sin(2 * (u - 0.40)), "nod": p["nod"] - 3 * sin(2 * (u - 0.46)), "tilt": -4 * sin(u - 0.1), "fat": 2.5 * sin(2 * (u - 0.18)), "slop": -5 * sin(u - 0.20)}, L)

    def climb(self, u):
        """Up a slope, slowly: it hoists its chest, and then its hips. To be tipped with the rock."""
        p, L = self.gait(u, "climb", dict(pitch=8 if not self.bull else 6, fore=9, rear=12, lift=24, nod=-38), {(False, 1): 0.0, (True, 1): 0.28, (False, -1): 0.5, (True, -1): 0.78}, (0.70, 0.68), (0.095, 0.065), (34, 30),
                         (0.250, (0.315 if not self.bull else 0.380, -0.012), (0.215, -0.020)))
        heave = sin(2 * (u - 0.35))
        return self.pose({**p, "x": 0.034 * sin(u - 0.10), "y": 0.014 * heave, "z": p["z"] + 0.016 * cos(2 * (u - 0.46)), "roll": 5.5 * sin(u - 0.06), "head": 5 * cos(u + 0.02), "bow": 10 * cos(u - 0.42), "turn": -8 * cos(u - 0.42),
                          "pitch": p["pitch"] + 2.5 * cos(2 * (u - 0.36)), "lift": p["lift"] - 9 * heave, "nod": p["nod"] + 5 * sin(2 * (u - 0.41)), "fat": 4 * sin(2 * (u - 0.22)), "slop": -6 * sin(u - 0.20)}, L)

    def hurry(self, u):
        """Lumbering along: the fore flippers down together and then the hind ones, the back arching between, everything on it shaking."""
        p, L = self.gait(u, "hurry", dict(pitch=8 if not self.bull else 5, fore=9, rear=10, lift=35, nod=-52), {(True, 1): 0.0, (True, -1): 0.07, (False, 1): 0.50, (False, -1): 0.53}, (0.42, 0.42), (0.10, 0.085), (34, 32),
                         (0.246, (0.315 if not self.bull else 0.380, 0.0), (0.215, -0.010)))
        a, late = cos(u - 0.72), cos(u - 0.86)                                                  # the chest is highest just before it lands on it
        arch = 0.5 + 0.5 * cos(u - 0.55)
        return self.pose({**p, "z": p["z"] + 0.016 * cos(2 * (u - 0.40)), "pitch": p["pitch"] + 6.5 * a, "fore": p["fore"] - 7 * arch, "rear": p["rear"] - 11 * arch, "lift": p["lift"] - 10 * a + 2, "nod": p["nod"] + 6 * cos(u - 0.80), "roll": 1.5 * sin(u),
                          "fat": -8 * late + 2 * sin(2 * u), "slop": 2 * sin(u - 0.2), "jaw": 2}, L)

    def slide(self, u):
        """Down a wet slope on its belly, chest up, the fore flippers out to steer."""
        def make():
            p = self.down({**NONE, "pitch": 3, "fore": 15, "rear": 6, "lift": 26, "nod": -40}, None, 0, 0)
            return p, self.joint(p, "armR")
        p, a = self.keep("slide", make)
        wob = sin(u * 2)
        L = {(True, s): ("g", V((0.375 if not self.bull else 0.430) * s, a.y - 0.12, SOLE + 0.012 + 0.008 * sin(u * 2 + 0.2 * s)), self.flat(s, True, 52, tip=-3), 3) for s in (1, -1)}
        L.update({(False, s): self.TRAIL for s in (1, -1)})
        return self.pose({**p, "fore": p["fore"] + 1.2 * wob, "lift": p["lift"] + 2 * sin(u * 2 - 0.1), "roll": 1.5 * sin(u), "fat": 3 * sin(u * 2 - 0.2), "slop": 3 * sin(u - 0.2)}, L)

    def rise(self, q):
        """From sleep: the head comes up, then one flipper and the other are set, and it pushes its chest up."""
        (a, La), (b, Lb) = self.asleep(), self.propped()
        mid = {**a, "shut": 0.0, "lift": 26, "nod": -26, "turn": 4, "tilt": 0, "fore": 9, "fat": -3}
        mid = self.down(mid, None, 0, 0)
        near = {**b, "pitch": b["pitch"] * 0.55, "fore": b["fore"] + 3, "rear": b["rear"] * 0.6, "lift": b["lift"] - 12, "nod": b["nod"] + 14, "fat": 4, "z": (mid["z"] + b["z"]) / 2, "x": 0.02}
        Lm = {(True, s): ("g", La[True, s][1].lerp(Lb[True, s][1], 0.6 if s > 0 else 0.35) + V(0.02 * s, 0, 0.05 if s > 0 else 0.0), La[True, s][2].slerp(Lb[True, s][2], 0.6 if s > 0 else 0.3), -14 if s > 0 else 0) for s in (1, -1)}
        Lm.update({(False, s): ("g", La[False, s][1].lerp(Lb[False, s][1], 0.5) + V(0.03 * s, 0, 0.02), La[False, s][2].slerp(Lb[False, s][2], 0.5), -8) for s in (1, -1)})
        return self.series(q, [(0.0, a, La), (0.34, mid, La), (0.62, near, {**Lm}), (0.86, {**b, "fore": b["fore"] + 2, "lift": b["lift"] + 3, "fat": -3}, Lb), (1.0, b, Lb)])

    def lie(self, q):
        """It lets itself down on its chest, its fat running on when it lands, and stretches its neck out."""
        (a, La), (b, Lb) = self.propped(), self.asleep()
        low = self.down({**b, "shut": 0.5, "lift": 12, "nod": -10, "turn": 6, "tilt": 0, "fat": 8}, None, 0, 0)
        Lm = {k: ("g", La[k][1].lerp(Lb[k][1], 0.55) + V(0.03 * k[1], 0, 0.035), La[k][2].slerp(Lb[k][2], 0.55), -10) for k in LIMBS}
        half = {**a, "pitch": a["pitch"] * 0.5, "fore": 6, "rear": a["rear"] * 0.5, "lift": 34, "nod": -44, "z": (a["z"] + low["z"]) / 2 + 0.01, "fat": -5}
        return self.series(q, [(0.0, a, La), (0.30, half, La), (0.48, low, Lm), (0.62, {**low, "fat": -4, "lift": 2, "nod": 4}, Lb), (0.78, {**b, "fat": 4}, Lb), (1.0, b, Lb)])

    # ------------------------------------------------------------ between rock and water

    def plunge(self, q):
        """Off a rock, head first: it leans out, shoves off and goes in. It begins as prop() does, at the edge; the water is DROP lower."""
        (a, La), (b, Lb) = self.propped(), self.sunk()
        air = {k: self.tuck() if k[0] else self.TRAIL for k in LIMBS}
        push = {k: ("g", La[k][1] + V(0, 0.03, 0.02), La[k][2], 0) if k[0] else self.TRAIL for k in LIMBS}
        lean = {k: La[k] if k[0] else ("g", La[k][1] + V(0, 0.04, 0.03), La[k][2], -10) for k in LIMBS}
        off = {k: ("b", (0.40, 0.20, -0.02), (0.70, -0.65, -0.30), (0.45, 0.10, 0.88), -8) if k[0] else ("b", (0.15, -1.03, 0.11), (0.35, -0.93, -0.05), (0.2, 0.05, 0.97), 0) for k in LIMBS}
        z = a["z"]
        under = self.tip(b, -STEEP, 2.55, -DROP - 1.05)
        keys = [(0.0, a, La),
                (0.20, {**a, "pitch": 9, "y": 0.10, "z": z - 0.01, "fore": 2, "lift": 10, "nod": -30, "fat": 3}, lean),
                (0.36, {**a, "pitch": -5, "y": 0.27, "z": z + 0.02, "fore": -3, "rear": 8, "lift": -4, "nod": -14, "fat": 5}, push),
                (0.52, {**b, "pitch": -32, "y": 0.90, "z": z - 0.20, "fore": -10, "rear": -8, "lift": -8, "nod": -8}, off),
                (0.74, {**b, "pitch": -48, "y": 1.75, "z": -DROP - 0.42, "fore": 0, "rear": 2, "lift": 0}, air),
                (1.0, under, Lb)]
        return self.series(q, keys)

    def haul(self, q):
        """Out of the water onto a ledge: a surge, the chest lands on the edge, the fore flippers take hold and the rest is heaved up after.
        It ends as prop() begins; the edge is EDGE behind its middle there, the water LEDGE lower."""
        (a, La), (b, Lb) = self.floating(), self.propped()
        start = {**a, "y": -2.75, "z": a["z"] - LEDGE}
        z = b["z"]
        wet = {k: self.tuck() if k[0] else self.TRAIL for k in LIMBS}
        out_ = {k: ("b", (0.40, 0.40, 0.04), (0.80, 0.15, -0.45), (0.45, -0.15, 0.88), -6) if k[0] else self.TRAIL for k in LIMBS}
        fy = Lb[True, 1][1].y
        grip = {k: ("g", V(Lb[k][1].x * 1.06, fy - 0.62, SOLE), Lb[k][2], 0) if k[0] else self.TRAIL for k in LIMBS}
        on = {k: ("g", V(Lb[k][1].x, fy - 0.30, SOLE + 0.05), Lb[k][2], -12) if k[0] else ("g", V(0.24 * k[1], Lb[k][1].y - 0.33, HEEL + 0.05), self.flat(k[1], False, -5), -6) for k in LIMBS}
        near = {k: ("g", Lb[k][1] + V(0, 0, 0.0), Lb[k][2], 0) if k[0] else ("g", Lb[k][1] - V(0, 0.16, -0.03), self.flat(k[1], False, -30), -6) for k in LIMBS}
        keys = [(0.0, start, La),
                (0.16, {**start, "y": -2.10, "z": start["z"] - 0.10, "pitch": 14, "lift": 14, "nod": -14}, wet),
                (0.32, {**b, "pitch": 31, "y": -1.22, "z": z - 0.02, "fore": 4, "rear": -4, "lift": 12, "nod": -24, "fat": -4}, out_),
                (0.44, {**b, "pitch": b["pitch"] - 2, "y": -0.78, "z": z + 0.01, "fore": 10, "rear": 4, "lift": 30, "nod": -46, "fat": 8}, grip),
                (0.60, {**b, "pitch": b["pitch"] - 6, "y": -0.54, "z": z + 0.01, "fore": 12, "rear": 2, "lift": 30, "nod": -46, "fat": -4}, grip),
                (0.76, {**b, "pitch": b["pitch"] - 6, "y": -0.20, "z": z + 0.045, "fore": 9, "rear": 12, "lift": 34, "nod": -50, "fat": 4}, on),
                (0.88, {**b, "y": -0.02, "z": z + 0.03, "pitch": b["pitch"] - 3, "fat": -3}, near),
                (1.0, b, Lb)]
        return self.series(q, keys)

    # ------------------------------------------------------------ in the water (z = 0: the surface, but in swim() its own middle)

    def bob(self, u):
        """Upright, head and neck out, looking about; the fore flippers scull."""
        yaw = 40 * bump(u, 0.12, 0.20, 0.42, 0.50) - 36 * bump(u, 0.60, 0.67, 0.86, 0.95)
        p = {**NONE, "pitch": 62, "fore": 6, "rear": -10 + 5 * sin(u * 2), "lift": 8, "nod": -72, "turn": 0.4 * yaw, "bow": 0.10 * yaw, "shut": blinks(u, 0.30, 0.72), "tail": 3 * sin(u * 2 - 0.1), "roll": 0.32 * yaw}
        out, P = self.trunk(p)
        eye = self.point(out, P, "head", V(0, *EYES[self.body][1:]))
        p.update(y=-eye.y, z=(0.33 if not self.bull else 0.36) + 0.014 * sin(u * 2 + 0.15) - eye.z)
        w = sin(u * 4)
        L = {(True, s): ("b", (0.36 if not self.bull else 0.41, 0.24 + 0.03 * w, 0.06), (0.86, -0.42 + 0.22 * w, -0.10), (0.15, 0.22 * cos(u * 4), 0.97), 6 * cos(u * 4)) for s in (1, -1)}
        L.update({(False, s): ("b", (0.135, -1.045, 0.150), (0.26, -0.96, 0.10 * sin(u * 2 + 0.25 * s)), (0.3, 0.05, 0.95), 8 * sin(u * 2 + 0.1 + 0.25 * s)) for s in (1, -1)})
        return self.pose(p, L)

    def stroke(self, u, deep=1.0):
        """The fore flippers flying: a long glide with them at its sides, then out and ahead, and down and back in one wide sweep."""
        t = self.tuck()
        wide = 0.05 if self.bull else 0.0
        keys = [(0.0, t), (0.34, t), (0.50, ("b", (0.42 + wide, 0.30, 0.10), (0.80, -0.55, 0.10), (0.10, 0.10, 0.98), -8)),
                (0.62, ("b", (0.47 + wide, 0.44, 0.17), (0.93, 0.10, 0.22), (-0.10, -0.25, 0.95), 4)),
                (0.76, ("b", (0.44 + wide, 0.33, -0.03), (0.66, -0.12, -0.74), (0.72, 0.28, 0.62), 12)),
                (0.88, ("b", (0.335 + wide, 0.12, 0.02), (0.22, -0.72, -0.66), (0.94, 0.10, 0.20), 14)), (1.0, t)]
        a = [("b",) + tuple(tuple(keyed(u, [(k, e[i][j] if e[0] else 0) for k, e in keys]) for j in range(3)) for i in (1, 2, 3)) + (keyed(u, [(k, e[4]) for k, e in keys]),)][0]
        if deep < 1:
            a = ("b", tuple(x + (y - x) * deep for x, y in zip(t[1], a[1])), tuple(x + (y - x) * deep for x, y in zip(t[2], a[2])), tuple(x + (y - x) * deep for x, y in zip(t[3], a[3])), t[4] + (a[4] - t[4]) * deep)
        trail = lambda s: ("b", (0.115, -1.060, 0.165 + 0.012 * lag(u, 1, -0.1)), (0.10, -0.99, 0.02 + 0.10 * lag(u, 1, 0.05)), (0.35, 0.03, 0.94), 7 * lag(u, 1, 0.15))  # noqa: E731
        return {(f, s): a if f else trail(s) for f, s in LIMBS}

    def swim(self, u):
        p, _ = self.sunk()
        push = bump(u, 0.62, 0.76, 0.84, 1.0)
        L = self.stroke(u)
        w = sin(u) - sin(0)
        return self.pose({**p, "pitch": 2.0 * w, "z": p["z"] + 0.018 * w, "fore": p["fore"] + 2.5 * w + 0 * push, "rear": -4 * sin(u - 0.1) - 4 * sin(0.1), "lift": p["lift"] - 3 * w, "nod": p["nod"] + 1.5 * w, "tail": 3 * (sin(u - 0.2) + sin(0.2))}, L)

    def cruise(self, u):
        """Along the surface, its face out, breathing."""
        p, _ = self.floating()
        w = sin(u)
        return self.pose({**p, "z": p["z"] + 0.016 * w, "pitch": p["pitch"] + 1.6 * w, "lift": p["lift"] - 2.2 * w, "rear": p["rear"] - 3 * w, "turn": 5 * w * w * sin(u)}, self.stroke(u, 0.62))

    def porpoise(self, u):
        """Leaping clear in low arcs to breathe on the run. Its middle follows a wave, and it lies along it."""
        p, _ = self.sunk()
        v, T = GAITS["porpoise"]
        A = 0.50
        slope = math.degrees(math.atan2(A * math.tau / T * cos(u), v))
        bend = -sin(u)
        L = self.stroke((u + 0.02) % 1.0)                                                       # it pulls as it comes up from below
        return self.pose({**p, "z": p["z"] - 0.12 + A * sin(u), "pitch": slope, "fore": 11 * bend, "rear": 14 * -sin(u - 0.10), "lift": 9 * bend + 6 * cos(u), "nod": -5 * cos(u) - 2 * bend, "tail": 5 * -sin(u - 0.15), "jaw": 5 * bump(u, 0.16, 0.22, 0.28, 0.36)}, L)

    ON, UNDER = 1.55, 1.05                                                                      # a dive goes so far ahead, and so deep; `surface` comes up the same way

    def dive(self, q):
        """From the surface: the head goes under, the back rolls over after it, the hind flippers last. It ends as swim() begins, STEEP nose down."""
        (a, La), (b, Lb) = self.floating(), self.sunk()
        keys = [(0.0, a, La), (0.22, {**a, "y": 0.30, "z": a["z"] + 0.03, "pitch": 5, "fore": -8, "lift": -6, "nod": -14, "rear": -2}, La),
                (0.52, {**b, "y": 0.78, "z": a["z"] - 0.05, "pitch": -20, "fore": -12, "lift": -12, "nod": -8, "rear": -20}, La),
                (0.78, {**b, "y": 1.18, "z": -0.60 + b["z"], "pitch": -40, "fore": -2, "lift": -3, "rear": -9}, Lb), (1.0, self.tip(b, -STEEP, self.ON, -self.UNDER), Lb)]
        return self.series(q, keys)

    def surface(self, q):
        """Up from below, level off, face out and a breath. It begins as swim() does, STEEP nose up."""
        (a, La), (b, Lb) = self.sunk(), self.floating()
        keys = [(0.0, self.tip(a, STEEP, -self.ON, -self.UNDER), La), (0.36, {**a, "y": -0.88, "z": b["z"] - 0.34, "pitch": 32, "fore": 2, "lift": 4, "nod": 0, "rear": 4}, La),
                (0.62, {**b, "y": -0.44, "z": b["z"] + 0.05, "pitch": 15, "lift": 20, "nod": -20, "jaw": 9, "rear": 7}, Lb), (0.82, {**b, "y": -0.14, "z": b["z"] - 0.02, "pitch": 1, "jaw": 4}, Lb), (1.0, b, Lb)]
        return self.series(q, keys)

    def once(self, fn):
        """A clip that isn't a loop: animate() comes back to 0 for the last frame, where this gives the end."""
        begun = []

        def at(u):
            q = 1.0 if u == 0 and begun else u
            begun.append(u)
            return fn(q)
        return at

    def list(self):
        long = {"sleep": 12, "side": 13, "doze": 12, "prop": 10, "preen": 8, "roar": 8, "threat": 5.5, "grumble": 7, "slide": 1.0, "rise": 1.9, "lie": 1.8, "plunge": 1.3, "haul": 3.0, "bob": 9, "dive": 1.4, "surface": 1.5}
        long.update({k: t for k, (_, t) in GAITS.items()})
        for n in ("sleep", "side", "doze", "prop", "preen", "roar", "threat", "grumble", "walk", "hurry", "climb", "slide", "rise", "lie", "plunge", "haul", "bob", "cruise", "swim", "porpoise", "dive", "surface"):
            yield n, round(long[n] * FPS), getattr(self, n)

    def clips(self):
        for n, frames, fn in self.list():
            yield ("bull_" if self.bull else "") + n, frames, self.once(fn) if n in ONCE else fn


CLIPS = ("sleep", "side", "doze", "prop", "preen", "roar", "threat", "grumble", "walk", "hurry", "climb", "slide", "rise", "lie", "plunge", "haul", "bob", "cruise", "swim", "porpoise", "dive", "surface")
