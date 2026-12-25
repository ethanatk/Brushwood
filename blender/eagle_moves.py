"""How a bald eagle moves: perched, calling, preening, eating, walking, taking off, flapping, soaring, taking a fish and landing.

Every flight feather is a bone of its own, as in the bird: the wing folds by bending at elbow and wrist while the feathers swing
round to lie along the body, and nothing is swapped or hidden. As sculpted (eagle.py) the bird flies level with its wings spread:
+X its right, +Y ahead, +Z up, the middle of its trunk at the origin. Its legs are then as they'd be if it stood STAND degrees steeper.

In the clips where it stands (perch, call, preen, eat, walk) the ground or branch is at 0; where it flies (flap, soar) its trunk is. Takeoff and land
go from one to the other, and the fish is taken from a surface at 0: those three move through the world by themselves.
"""
import math

import numpy as np
from mathutils import Matrix, Quaternion, Vector

import bigfoot_moves as B
from bigfoot_moves import X, Y, Z, cos, rot, sin, smooth

FPS = B.FPS = 30
STAND = 52                                      # degrees
TURN = Quaternion(X, math.radians(STAND))
NONE = Quaternion()


def lerp(a, b, t):
    return a + (b - a) * t


def upright(*p):
    """A point given as the bird stands, in the axes it's sculpted in."""
    return np.array(TURN.inverted() @ Vector(p))


J = {k: np.array(v, dtype=float) for k, v in {       # the right side; the left is its mirror
    "pelvis": (0, 0, 0), "neck1": (0, 0.125, 0.022), "neck2": (0, 0.178, 0.040), "neck3": (0, 0.226, 0.056), "head": (0, 0.272, 0.070),
    "tail": (0, -0.185, 0.018),
    "shoulder": (0.060, 0.125, 0.045), "elbow": (0.225, 0.035, 0.050), "wrist": (0.425, 0.125, 0.052), "tip": (0.575, 0.115, 0.050),
}.items()}
J["hip"] = upright(0.055, -0.015, -0.052)
J["knee"] = upright(0.074, 0.062, -0.128)
J["ankle"] = upright(0.062, -0.030, -0.235)
J["foot"] = upright(0.060, 0.000, -0.322)
SOLE = 0.334                                    # m from the trunk's middle down to what it stands on
# toes: which way each points (degrees out from ahead), how long it and its claw are, and how thick
TOES = {"in": (-32, 0.050, 0.034, 0.0092), "mid": (4, 0.070, 0.031, 0.0090), "out": (44, 0.055, 0.027, 0.0084), "back": (172, 0.036, 0.040, 0.0100)}

# ---------------------------------------------------------------- feathers: where each grows, which way it points (degrees back from straight out), how long and wide
P_AT = np.linspace(0.04, 0.97, 10)
P_DIR = (72, 65, 57, 48, 38.5, 29.5, 21, 13.5, 6.5, 0)
P_LONG = (0.355, 0.365, 0.385, 0.420, 0.462, 0.498, 0.522, 0.528, 0.500, 0.415)
S_N, T_N = 13, 3
S_AT = np.linspace(0.965, 0.03, S_N)            # along the forearm from the elbow: the first is next to the wrist
S_DIR = np.linspace(77, 96, S_N)
S_LONG = np.linspace(0.345, 0.310, S_N)
T_AT = np.linspace(0.90, 0.42, T_N)             # along the humerus
T_DIR = np.linspace(98, 104, T_N)
T_LONG = (0.300, 0.280, 0.250)
FINGERS = range(5, 11)                          # the primaries that part from one another, and bend at their ends
TAIL_N = 6                                      # a side
TAIL_LONG = 0.292


def out_dir(deg):
    a = math.radians(deg)
    return np.array((math.cos(a), -math.sin(a), 0.0))


FEATHERS = {}                                   # name: bone it's on, root, direction, length
for i in range(10):
    FEATHERS[f"P{i + 1}"] = ("hand", J["wrist"] + (J["tip"] - J["wrist"]) * P_AT[i] + (0, -0.010, 0), out_dir(P_DIR[i]), P_LONG[i])
for i in range(S_N):
    FEATHERS[f"S{i + 1}"] = ("fore", J["elbow"] + (J["wrist"] - J["elbow"]) * S_AT[i] + (0, -0.008, 0), out_dir(S_DIR[i]), S_LONG[i])
for i in range(T_N):
    FEATHERS[f"T{i + 1}"] = ("hum", J["shoulder"] + (J["elbow"] - J["shoulder"]) * T_AT[i] + (0, -0.008, 0), out_dir(T_DIR[i]), T_LONG[i])
TAIL = {}
for i in range(TAIL_N):
    a = math.radians(2.0 + 4.6 * i)             # as sculpted, a little open
    TAIL[f"R{i + 1}"] = (J["tail"] + (0.0025 + 0.0052 * i, -0.004, 0.004 - 0.0022 * i), np.array((math.sin(a), -math.cos(a), 0.0)), TAIL_LONG * (1 - 0.006 * i * i))


def frame(d, n):
    """Leading edge, along, and up, as columns."""
    d = Vector(d).normalized()
    n = Vector(n)
    n = (n - d * n.dot(d)).normalized()
    m = Matrix((n.cross(d), d, n)).transposed()
    return m


def turned(d0, d1, n1):
    """The turn that takes a thing pointing along d0 with its back up to pointing along d1 with its back toward n1."""
    return (frame(d1, n1) @ frame(d0, (0, 0, 1)).transposed()).to_quaternion()


# folded against the body: which way each bone and feather then points, and which way its back faces
def _folded():
    whole = {"hum": turned(J["elbow"] - J["shoulder"], (0.200, -0.960, -0.150), (0.90, 0.16, 0.40)),
             "fore": turned(J["wrist"] - J["elbow"], (-0.200, 0.925, -0.240), (0.93, 0.30, 0.0)),
             "hand": turned(J["tip"] - J["wrist"], (0.095, -0.985, 0.010), (0.95, 0.24, -0.16))}
    for i in range(10):
        t = i / 9
        whole[f"P{i + 1}"] = turned(FEATHERS[f"P{i + 1}"][2], (lerp(0.095, -0.060, t), -1, lerp(0.060, 0.165, t)), (0.97, lerp(0.34, 0, t ** 0.6), lerp(-0.14, 0.06, t)))
    for i in range(S_N):
        t = i / (S_N - 1)
        whole[f"S{i + 1}"] = turned(FEATHERS[f"S{i + 1}"][2], (lerp(0.120, -0.120, t ** 0.7), -1, lerp(0.030, 0.075, t)), (0.95, lerp(0.36, 0, t), lerp(-0.08, 0.60, t)))
    for i in range(T_N):
        t = i / (T_N - 1)
        whole[f"T{i + 1}"] = turned(FEATHERS[f"T{i + 1}"][2], (lerp(-0.125, -0.080, t), -1, lerp(0.065, 0.040, t)), (lerp(0.74, 0.45, t), 0, lerp(0.67, 0.89, t)))
    own = {"hum": whole["hum"], "fore": whole["hum"].inverted() @ whole["fore"], "hand": whole["fore"].inverted() @ whole["hand"]}
    for n, (on, *_) in FEATHERS.items():
        own[n] = whole[on].inverted() @ whole[n]
    return own


FOLDED = _folded()
# partly drawn in, still flat, as in a fast glide or on the upstroke: degrees each turns back in the wing's plane
TUCK = (-16, -40, -45, -84)                       # the legs drawn up under the tail in flight: degrees thigh, shin, shank and foot swing back
FLEX = {"hum": -40, "fore": 34, "hand": -46}


def skeleton():
    heads, tails, parents = {}, {}, {}

    def bone(n, a, b, parent):
        heads[n], tails[n], parents[n] = tuple(a), tuple(b), parent
    bone("root", (0, 0, 0), (0, 0.1, 0), None)
    bone("pelvis", J["pelvis"], (0, 0.1, 0.01), "root")                       # the whole trunk: a bird's is one stiff box
    bone("neck1", J["neck1"], J["neck2"], "pelvis")
    bone("neck2", J["neck2"], J["neck3"], "neck1")
    bone("neck3", J["neck3"], J["head"], "neck2")
    bone("head", J["head"], J["head"] + (0, 0.08, -0.03), "neck3")
    bone("jaw", J["head"] + (0, 0.028, -0.022), J["head"] + (0, 0.08, -0.045), "head")
    bone("tail", J["tail"], J["tail"] + (0, -0.03, 0), "pelvis")
    for s, t in ((1, "R"), (-1, "L")):
        m = np.array((s, 1, 1))
        for n, (at, d, long) in TAIL.items():
            bone(n + t, at * m, (at + d * 0.08) * m, "tail")
        bone("hum" + t, J["shoulder"] * m, J["elbow"] * m, "pelvis")
        bone("fore" + t, J["elbow"] * m, J["wrist"] * m, "hum" + t)
        bone("hand" + t, J["wrist"] * m, J["tip"] * m, "fore" + t)
        for n, (on, at, d, long) in FEATHERS.items():
            bone(n + t, at * m, (at + d * 0.08) * m, on + t)
            if n[0] == "P" and int(n[1:]) in FINGERS:
                bone("E" + n[1:] + t, (at + d * long * 0.45) * m, (at + d * long * 0.7) * m, n + t)
        bone("fem" + t, J["hip"] * m, J["knee"] * m, "pelvis")
        bone("tib" + t, J["knee"] * m, J["ankle"] * m, "fem" + t)
        bone("tar" + t, J["ankle"] * m, J["foot"] * m, "tib" + t)
        bone("foot" + t, J["foot"] * m, (J["foot"] + upright(0, 0.02, 0)) * m, "tar" + t)
        for n, (deg, long, claw, thick) in TOES.items():
            a, b = toe(n)
            bone("a_" + n + t, a * m, b * m, "foot" + t)
            bone("b_" + n + t, b * m, (b + (b - a) * 0.5) * m, "a_" + n + t)
    return heads, tails, parents


def toe(n):
    """Where a toe starts, and its middle joint."""
    deg, long, claw, thick = TOES[n]
    a = math.radians(deg)
    d = np.array((math.sin(a), math.cos(a), 0))
    p = np.array((0.060, 0.000, -SOLE + 0.012))
    return upright(*(p + d * 0.008)), upright(*(p + d * (0.008 + long * 0.52) + (0, 0, 0.000)))


def rig(parents, heads, tails):
    ob = B.rig(parents, heads, tails)
    ob.data.name = "eagle"
    return ob


animate = B.animate


def mirror(q):
    return Quaternion((q.w, q.x, -q.y, -q.z))


class Poser:
    def __init__(self):
        self.heads, _, self.parents = skeleton()
        self.heads = {k: Vector(v) for k, v in self.heads.items()}
        self.worst = 0

    def where(self, out, shift, name):
        """A bone's place and turn, given the pose so far."""
        if name == "root":
            return Vector((0, 0, 0)), Quaternion()
        up = self.parents[name]
        p, q = self.where(out, shift, up)
        at = p + q @ (self.heads[name] - self.heads[up])
        return (at + shift if name == "pelvis" else at), q @ out.get(name, NONE)

    # ------------------------------------------------------------ the wing
    def wing(self, out, s, fold=0.0, flex=0.0, up=0.0, elbow=0.0, wrist=0.0, twist=0.0, sweep=0.0, fingers=0.0, part=1.0, hold=None):
        """fold: 0 spread, 1 against the body. flex: drawn in, but flat. up, elbow, wrist: degrees raised at each joint. twist: leading edge up.
        sweep: degrees the whole wing is brought forward. fingers: how far the ends of the long primaries bend up. part: how far they're spread from one
        another. hold: how far the hand is folded, if not as the rest."""
        t = "R" if s > 0 else "L"
        put = (lambda n, q: out.__setitem__(n + t, q)) if s > 0 else (lambda n, q: out.__setitem__(n + t, mirror(q)))
        net = {k: v * flex for k, v in FLEX.items()}
        flat = {"hum": rot(Y, -up) @ rot(Z, net["hum"] + sweep) @ rot(X, twist),
                "fore": rot(Y, -elbow) @ rot(Z, net["fore"] - net["hum"]),
                "hand": rot(Y, -wrist) @ rot(Z, net["hand"] - net["fore"])}
        h = fold if hold is None else hold
        k = {"hum": smooth(0, 1, fold), "fore": smooth(0, 1, fold), "hand": smooth(0, 1, h)}
        for n, q in flat.items():
            put(n, q.slerp(FOLDED[n], k[n]))
        for n, (on, at, d, long) in FEATHERS.items():
            i = int(n[1:])
            if n[0] == "P":
                turn = -flex * lerp(13, 56, (i - 1) / 9) - net["hand"] + (1 - part) * lerp(0, -20, (i - 1) / 9)
                bend = fingers * max(0, (i - 3) / 7) * 0.45
            elif n[0] == "S":
                turn, bend = -flex * lerp(9, 0, (i - 1) / (S_N - 1)) - net["fore"], 0
            else:
                turn, bend = -net["hum"] * 0.9 - sweep, 0
            lead = Vector((d[1], -d[0], 0))                 # across the feather: turning about it lifts or lowers its end
            put(n, (rot(Z, turn) @ rot(lead, bend)).slerp(FOLDED[n], k[on]))
            if n[0] == "P" and i in FINGERS:
                put("E" + n[1:], rot(lead, fingers * (0.35 + 0.13 * (i - 5)) * (1 - k["hand"])))

    def tail(self, out, open_=0.0, pitch=0.0, yaw=0.0, roll=0.0):
        """open_: 0 shut, 1 as sculpted, 3 a full fan."""
        out["tail"] = rot(X, pitch) @ rot(Z, yaw) @ rot(Y, roll)
        for i in range(TAIL_N):
            a = (2.0 + 4.6 * i) * (open_ - 1)
            out[f"R{i + 1}R"], out[f"R{i + 1}L"] = rot(Z, a), rot(Z, -a)

    def neck(self, out, body, up=70, look=0.0, yaw=0.0, tip=0.0, reach=None):
        """The neck set to rise at `up` degrees in the world, the head to look `look` degrees above level, turned by yaw and tipped sideways.
        reach: how evenly the bend is shared, from the root of the neck to its top."""
        rest = 18                                          # how the neck lies as sculpted
        whole = rot(X, up - rest)                         # in the world
        way = body.inverted() @ whole
        a = reach or (0.45, 0.85, 1.0)
        prev = NONE
        for n, k in zip(("neck1", "neck2", "neck3"), a):
            q = rot(Z, yaw * k * 0.42) @ Quaternion(way.axis, (way.angle if way.angle < math.pi else way.angle - math.tau) * k)
            out[n] = prev.inverted() @ q
            prev = q
        head = body.inverted() @ (rot(Z, yaw) @ rot(X, look) @ rot(Y, tip)) @ rot(X, FACE)
        out["head"] = prev.inverted() @ head

    # ------------------------------------------------------------ legs
    def leg(self, out, P, s, at, lean=0.0, foot=NONE):
        """A foot set down at `at` (where its joint is, in the world), the shank leaning back by `lean` degrees."""
        t = "R" if s > 0 else "L"
        m = lambda k: Vector((J[k][0] * s, J[k][1], J[k][2]))  # noqa: E731
        body = out.get("pelvis", NONE)
        shank = rot(X, lean) @ TURN
        ankle = Vector(at) + shank @ (m("ankle") - m("foot"))
        hip = P + body @ m("hip")
        a, b = (m("knee") - m("hip")).length, (m("ankle") - m("knee")).length
        want = ankle - hip
        self.worst = max(self.worst, want.length / (a + b))
        D = min(want.length, (a + b) * 0.995)
        ahead = (body @ Vector((0, 1, 0)) + Vector((0.28 * s, 0.35, 0)))
        ahead = (ahead - want * (ahead.dot(want) / want.length_squared)).normalized()
        c = (a * a + D * D - b * b) / (2 * a * D)
        knee = hip + want.normalized() * (a * c) + ahead * (a * math.sqrt(max(0, 1 - c * c)))

        def aim(v, w, q):                                  # q, corrected so that v points along w
            return (q @ v).rotation_difference(w) @ q
        fem = aim(m("knee") - m("hip"), knee - hip, TURN)
        tib = aim(m("ankle") - m("knee"), ankle - knee, TURN)
        out["fem" + t] = body.inverted() @ fem
        out["tib" + t] = fem.inverted() @ tib
        out["tar" + t] = tib.inverted() @ shank
        out["foot" + t] = shank.inverted() @ foot @ TURN

    def carried(self, out, s, fem, tib, tar, foot):
        """A leg in the air, each bone turned so many degrees forward from how it's sculpted, about the body's own axes."""
        t = "R" if s > 0 else "L"
        out["fem" + t], out["tib" + t], out["tar" + t], out["foot" + t] = rot(X, fem), rot(X, tib - fem), rot(X, tar - tib), rot(X, foot - tar)

    def grip(self, out, s, a, b, back=None):
        """Toes curled down: at the root, and at the middle joint."""
        t = "R" if s > 0 else "L"
        for n, (deg, *_) in TOES.items():
            r = math.radians(deg)
            axis = TURN.inverted() @ Vector((math.cos(r), -math.sin(r), 0))              # across the toe; turning about it lifts its end
            if s < 0:
                axis = Vector((axis.x, -axis.y, -axis.z))
            k = 1 if n != "back" or back is None else back
            out["a_" + n + t], out["b_" + n + t] = rot(axis, -a * k), rot(axis, -b * k)

    def tucked(self, out, k=1.0):
        for s in (-1, 1):
            self.carried(out, s, lerp(0, TUCK[0], k), lerp(0, TUCK[1], k), lerp(0, TUCK[2], k), lerp(0, TUCK[3], k))
            self.grip(out, s, 30 * k, 55 * k)

    # ------------------------------------------------------------ standing
    def stood(self, pitch, at=(0, 0, 0), spread=0.0, lean=0.0, grip=(12, 30), roll=0.0, yaw=0.0):
        """Standing, its trunk pitched so. Returns the pose so far, and where the trunk is."""
        out = {"pelvis": rot(Z, yaw) @ rot(X, pitch) @ rot(Y, roll)}
        P = Vector((0, 0, SOLE)) + Vector(at)
        for s in (-1, 1):
            self.leg(out, P, s, (0.060 * s + spread * s, 0.0, 0.012), lean)
            self.grip(out, s, *grip)
        return out, P

    def shut(self, out, ease=0.0):
        for s in (-1, 1):
            self.wing(out, s, fold=1 - ease)

    def perch(self, u):
        """On its perch: still, but for its breath and its head, which goes from one thing to the next in quick turns and holds there."""
        br = sin(u * 3)
        steps = ((0.10, 34, 2), (0.24, 52, -6), (0.38, -8, 4), (0.52, -44, -14), (0.60, -52, -10), (0.76, 14, 0), (0.92, 0, 0))
        yaw = look = tip = 0.0
        for at, y, p in steps:
            k = smooth(at, at + 0.017, u)
            yaw, look = lerp(yaw, y, k), lerp(look, p, k)
        tip = 12 * (smooth(0.545, 0.56, u) - smooth(0.65, 0.665, u))
        settle = math.exp(-(((u - 0.82) / 0.022) ** 2))                          # a hitch of the wings, to lie better
        out, P = self.stood(60 + 0.7 * br + 2.5 * settle, (0, 0.004 * sin(u) - 0.012, 0.004 * settle))
        self.shut(out, 0.07 * settle + 0.004 * br + 0.004)
        self.tail(out, 0.35 + 0.5 * settle, pitch=-6 + 0.8 * br - 8 * settle, yaw=3 * sin(6 * u) * settle)
        self.neck(out, out["pelvis"], up=80, look=look - 3, yaw=yaw, tip=tip)
        return out, P

    def call(self, u):
        """The call: neck stretched out low, then the head thrown back, the bill open and trembling with each thin note."""
        low = smooth(0.04, 0.14, u) * (1 - smooth(0.24, 0.38, u))
        back = smooth(0.28, 0.46, u) * (1 - smooth(0.80, 0.94, u))
        notes = smooth(0.08, 0.12, u) * (1 - smooth(0.80, 0.86, u))
        chirp = max(0, sin(u * 21)) ** 0.7
        out, P = self.stood(60 - 16 * low + 5 * back + 0.8 * notes * chirp, (0, -0.012 + 0.012 * low, -0.012 * low))
        self.shut(out, 0.02 * notes)
        self.tail(out, 0.4 + 0.3 * notes, pitch=-6 - 3 * notes * chirp)
        self.neck(out, out["pelvis"], up=80 - 38 * low + 10 * back, look=-3 - 12 * low + 62 * back + 2.5 * notes * chirp)
        out["jaw"] = rot(X, -notes * (9 + 15 * chirp))
        return out, P

    def preen(self, u):
        """Seeing to its breast, then its shoulder: the bill run down through the feathers in small nibbles, with a look round between."""
        a = smooth(0.05, 0.14, u) * (1 - smooth(0.42, 0.49, u))
        b = smooth(0.56, 0.65, u) * (1 - smooth(0.90, 0.98, u))
        nib = (a + b) * max(0, sin(u * 34))
        draw = sin(u * 5)
        out, P = self.stood(60 - 4 * a - 3 * b, (0, -0.012, 0), roll=-3 * b)
        self.shut(out, 0.02 + 0.05 * b)
        self.tail(out, 0.4, pitch=-6)
        rise, look = 80 - 24 * a - 18 * b, -3 - (104 + 7 * draw) * a - (58 + 6 * draw) * b
        self.neck(out, out["pelvis"], up=rise, look=look, yaw=16 * a - 100 * b + 18 * (smooth(0.50, 0.505, u) - smooth(0.54, 0.545, u)), reach=(0.5 + 0.5 * a, 0.9 + 0.5 * a, 1.0 + 0.3 * a))
        out["jaw"] = rot(X, -7 * nib)
        return out, P

    def eat(self, u):
        """A fish under its feet: bent down over it, the bill hooked in, a pull upward, a swallow; and now and then a look about, upright."""
        k = (u * 4) % 1.0
        meal = float(u < 0.75)                                                  # three bites; the fourth turn is the look about
        over = 1 - smooth(0.75, 0.79, u) * (1 - smooth(0.95, 1.0, u))            # leaning over its fish
        down = meal * smooth(0.0, 0.18, k) * (1 - smooth(0.58, 0.72, k))
        tug = meal * max(0, sin((k - 0.24) * 5)) * smooth(0.24, 0.30, k) * (1 - smooth(0.54, 0.60, k))
        gulp = meal * smooth(0.68, 0.76, k) * (1 - smooth(0.84, 0.98, k))
        nip = down * (1 - smooth(0.24, 0.30, k))
        low = over * (0.62 + 0.38 * down)
        out, P = self.stood(60 - 40 * low - 26 * down + 10 * tug, (0, -0.012 - 0.045 * low, -0.055 * low - 0.050 * down + 0.014 * tug), lean=-6 * low)
        self.shut(out, 0.02 * low + 0.05 * tug)
        self.tail(out, 0.4 + 0.4 * low, pitch=-6 + 10 * low - 8 * tug)
        up = lerp(lerp(80, 52, over), -66, down) + 15 * tug + 20 * gulp
        look = lerp(-3, -98, down) + 22 * tug + 26 * gulp
        self.neck(out, out["pelvis"], up=up, look=look, yaw=8 * sin(u * 2) * (1 - down) - 30 * (smooth(0.80, 0.815, u) - smooth(0.90, 0.915, u)))
        out["jaw"] = rot(X, -13 * nip * max(0, sin(k * 9)) - 11 * gulp * max(0, sin(k * 12)))
        return out, P

    WALK = dict(v=0.42, T=0.90, down=0.62)

    def walk(self, u):
        """On the ground it's no great walker: upright, rolling from foot to foot."""
        g = self.WALK
        long, body = g["v"] * g["T"], 34
        out = {"pelvis": rot(Z, 4 * sin(u + 0.05)) @ rot(X, body + 1.5 * sin(2 * u)) @ rot(Y, 7.0 * sin(u + 0.02))}
        P = Vector((0.026 * sin(u + 0.02), 0.012, SOLE - 0.030 + 0.007 * cos(2 * (u - 0.31))))
        for s, at in ((1, 0.0), (-1, 0.5)):
            q = (u - at) % 1.0
            if q < g["down"]:
                y, z, lean, curl, tilt = long * (g["down"] / 2 - q), 0.0, lerp(22, -26, q / g["down"]), 4, 0
            else:
                k = (q - g["down"]) / (1 - g["down"])
                y = long * lerp(-g["down"] / 2, g["down"] / 2, smooth(0, 1, k))
                z, curl, tilt = 0.062 * math.sin(math.pi * k) ** 0.9, 34 * math.sin(math.pi * k), -40 * math.sin(math.pi * min(k * 1.25, 1))
                lean = lerp(-26, 22, smooth(0, 1, k)) - 18 * math.sin(math.pi * k)
            self.leg(out, P, s, (0.045 * s, y + 0.010, 0.012 + z), lean, rot(X, tilt))
            self.grip(out, s, curl, curl * 1.2)
        self.shut(out, 0.02 + 0.012 * sin(2 * u))
        self.tail(out, 0.3, pitch=4, yaw=-4 * sin(u))
        self.neck(out, out["pelvis"], up=66 + 3 * cos(2 * u), look=-6, yaw=0)
        return out, P

    # ------------------------------------------------------------ flying
    def beat(self, out, u, hard=1.0, fold=0.0):
        """The wings at u of a beat (0: at the top). Down they go spread, the ends of the primaries bent up; up they come drawn in, wrist first."""
        high = cos(u)
        down, rise = max(0, sin(u)), max(0, -sin(u))
        for s in (-1, 1):
            self.wing(out, s, fold=fold, flex=0.62 * rise ** 0.9 + 0.05, up=(9 + 36 * high) * hard, elbow=(-4 + 9 * cos(u - 0.10)) * hard,
                      wrist=(16 * cos(u - 0.20) - 6) * hard, twist=-9 * down * hard + 13 * rise * hard, sweep=8 * sin(u - 0.12) * hard, fingers=(38 * down - 12 * rise) * hard, part=0.85 + 0.15 * down - 0.3 * rise)

    def flying(self, pitch, z=0.0, y=0.0, up=6, look=-3, yaw=0.0, roll=0.0, legs=1.0, tail=(0.8, 0, 0)):
        out = {"pelvis": rot(X, pitch) @ rot(Y, roll)}
        self.neck(out, out["pelvis"], up=up, look=look, yaw=yaw)
        self.tail(out, tail[0], pitch=tail[1], yaw=tail[2])
        self.tucked(out, legs)
        return out, Vector((0, y, z))

    def flap(self, u):
        out, P = self.flying(5 - 2 * cos(u - 0.1), z=-0.026 * sin(u - 0.02), tail=(0.7, -5 + 4 * sin(u - 0.1), 0))
        self.beat(out, u)
        return out, P

    def soar(self, u):
        """Held flat and wide, a plank against the sky, trimming a little as the air shifts; it looks down and about for fish."""
        a, b = sin(u), sin(2 * u + 0.2)
        roll = 5 * a + 2 * b
        yaw = 28 * (smooth(0.15, 0.20, u) - smooth(0.42, 0.47, u)) - 34 * (smooth(0.58, 0.63, u) - smooth(0.86, 0.91, u))
        down = 24 * (smooth(0.15, 0.20, u) - smooth(0.42, 0.47, u)) + 30 * (smooth(0.58, 0.63, u) - smooth(0.86, 0.91, u))
        out, P = self.flying(2, z=0.010 * b, look=-4 - down, yaw=yaw, roll=roll, tail=(2.5, 1 + 2 * b, 7 * sin(u - 0.08)))
        for s in (-1, 1):
            self.wing(out, s, flex=0.02 + 0.03 * (1 + s * a), up=1.5 + 1.2 * b - s * 1.2 * a, elbow=0.5, wrist=1.5 + 1.0 * b, twist=2 + 1.5 * s * a, sweep=3, fingers=26 + 4 * b)
        return out, P

    STRIKE_AT = 0.46

    def strike(self, u):
        """A fish taken from the top of the water: down in a glide with the wings held up, the feet swung forward, and snatched back as they close."""
        t, hit = u, self.STRIKE_AT
        fwd = smooth(hit - 0.24, hit - 0.05, t) * (1 - smooth(hit + 0.02, hit + 0.17, t))
        shut_ = smooth(hit - 0.012, hit + 0.025, t)
        flare = smooth(hit - 0.25, hit - 0.04, t) * (1 - smooth(hit + 0.05, hit + 0.24, t))
        drag = smooth(hit, hit + 0.03, t) * (1 - smooth(hit + 0.05, hit + 0.18, t))
        out, _ = self.flying(3 + 19 * flare - 8 * drag, up=6 + 14 * flare, look=-10 - 38 * smooth(0, 0.22, t) * (1 - smooth(hit + 0.03, hit + 0.16, t)), legs=0, tail=(1 + 2 * flare, -10 * flare - 2, 0))
        for s in (-1, 1):
            self.carried(out, s, lerp(lerp(TUCK[0], -6, shut_), 26, fwd), lerp(lerp(TUCK[1], -20, shut_), 74, fwd), lerp(lerp(TUCK[2], -44, shut_), 88 + 4 * s, fwd), lerp(lerp(TUCK[3], -46, shut_), 60, fwd))
            open_ = fwd * (1 - shut_)
            self.grip(out, s, lerp(lerp(30, 34, shut_), -16, open_), lerp(lerp(55, 40, shut_), -6, open_))
        on = smooth(hit + 0.035, hit + 0.13, t)                                      # and off again with deep beats
        beat = max(0.0, (t - hit - 0.045) * self.STRIKE / 0.42)
        glide, flap = {}, {}
        for s in (-1, 1):
            self.wing(glide, s, flex=0.30 - 0.25 * flare, up=8 + 26 * flare, elbow=2, wrist=4 + 6 * flare, twist=3 + 12 * flare, sweep=4 + 8 * flare, fingers=20 + 26 * flare)
        self.beat(flap, beat, 1.08)
        for n in glide:
            out[n] = glide[n].slerp(flap[n], on)
        q = (t - hit) * self.STRIKE                                                       # s from the snatch
        low = 0.335                                                                  # the trunk's height as the feet go in
        z = low + (0.42 * q * q * 1.6 + 0.10 * abs(q) if q < 0 else 0.62 * q * q + 0.05 * q) - 0.02 * sin(beat) * on
        return out, Vector((0, 9.5 * q - 0.5 * drag, z))
    STRIKE = 2.4                                                                     # s

    TAKEOFF = 1.7

    def takeoff(self, u):
        """A look ahead, a crouch, and away: the wings are up and open as the legs push, and it drops a little before the air holds it."""
        t = u * self.TAKEOFF
        crouch = smooth(0.0, 0.26, t) * (1 - smooth(0.32, 0.44, t))
        go = smooth(0.24, 0.44, t)
        q = max(0.0, t - 0.42)                                                        # s in the air
        pitch = lerp(60, 22, smooth(0.0, 0.30, t)) + 20 * go * (1 - smooth(0.45, 0.95, t)) - 15 * smooth(0.55, 1.35, t)
        y = -0.012 + 0.035 * crouch + 0.12 * smooth(0.28, 0.44, t) + 2.6 * q + 2.3 * q * q
        z = SOLE - 0.075 * crouch + 0.055 * smooth(0.32, 0.44, t) + 0.55 * q - 1.15 * q * q * (1 - smooth(0.3, 1.1, q)) + 0.10 * smooth(0.3, 1.2, q)
        P = Vector((0, y, z))
        out = {"pelvis": rot(X, pitch)}
        self.neck(out, out["pelvis"], up=lerp(80, 12, smooth(0.05, 0.75, t)), look=-4)
        self.tail(out, 0.35 + 1.6 * go * (1 - smooth(0.8, 1.6, t)) + 0.35 * smooth(0.9, 1.6, t), pitch=-6 - 14 * go * (1 - smooth(0.7, 1.3, t)))
        off = smooth(0.40, 0.46, t)
        stand, air = dict(out), {}
        for s in (-1, 1):
            self.leg(stand, P if t < 0.44 else Vector((0, 0.143, SOLE + 0.055)), s, (0.060 * s, 0, 0.012), lerp(0, -30, smooth(0.2, 0.44, t)), rot(X, -34 * smooth(0.33, 0.44, t)))
            self.grip(stand, s, 12, 30)
        k = smooth(0.42, 1.15, t)
        for s in (-1, 1):
            self.carried(air, s, lerp(-20, TUCK[0], k), lerp(-10, TUCK[1], k), lerp(-22, TUCK[2], k), lerp(-46, TUCK[3], k))
            self.grip(air, s, 24 + 6 * k, 40 + 15 * k)
        for n in air:
            out[n] = stand[n].slerp(air[n], off)
        # the wings: opened upward, then beating, harder at first
        fold = 1 - smooth(0.16, 0.38, t)
        beat = max(0.0, (t - 0.40) / 0.40)                                              # at the top as it leaves; three and a quarter beats after that it's flying
        hard = lerp(1.22, 1.0, smooth(0.5, 1.6, t))
        self.beat(out, beat, hard, fold)
        return out, P

    LAND = 2.3
    TOUCH = 1.30

    def land(self, u):
        """Up to its perch from a little below: the body stood on its tail, wings beating forward, feet first; then a bend of the legs, and the wings shut one over the other."""
        t = u * self.LAND
        q = min(0.0, t - self.TOUCH)                                                  # s to go
        near = smooth(0.10, 0.95, t)
        sit = smooth(self.TOUCH - 0.02, self.TOUCH + 0.16, t) * (1 - smooth(self.TOUCH + 0.22, self.TOUCH + 0.62, t))
        done = smooth(self.TOUCH + 0.05, self.TOUCH + 0.75, t)
        pitch = lerp(lerp(8, 60, near), 60, done) - 24 * sit
        P = Vector((0, -0.012 * done - 0.03 * (1 - near) + 0.045 * sit + 1.0 * q - 1.55 * q * q, SOLE - 0.075 * sit + 0.10 * q - 0.42 * q * q))
        out = {"pelvis": rot(X, pitch)}
        self.neck(out, out["pelvis"], up=lerp(lerp(8, 58, near), 80, done), look=-12 * (1 - done) - 3)
        fan = near * (1 - smooth(self.TOUCH + 0.1, self.TOUCH + 0.6, t))
        self.tail(out, 0.8 + 2.1 * fan - 0.45 * done, pitch=-6 - 22 * fan)
        stand, air = dict(out), {}
        fwd = smooth(0.35, 1.15, t)
        for s in (-1, 1):
            self.leg(stand, P if t > self.TOUCH - 0.12 else Vector((0, -0.10, SOLE)), s, (0.060 * s, 0, 0.012), 0)
            self.grip(stand, s, 12, 30)
            self.carried(air, s, lerp(TUCK[0], 14, fwd), lerp(TUCK[1], 24, fwd), lerp(TUCK[2], 22, fwd), lerp(TUCK[3], 8, fwd))
            self.grip(air, s, lerp(30, -14, fwd), lerp(55, 0, fwd))
        on = smooth(self.TOUCH - 0.10, self.TOUCH, t)
        for n in air:
            out[n] = air[n].slerp(stand[n], on)
        fold = smooth(self.TOUCH + 0.14, self.TOUCH + 0.74, t)
        glide, flap, own = {}, {}, {}
        for s in (-1, 1):
            self.wing(glide, s, flex=0.12, up=6 + 16 * near, elbow=2, wrist=4, twist=4 + 12 * near, sweep=4 + 10 * near, fingers=24 + 20 * near)
        beating = smooth(0.35, 0.60, t) * (1 - smooth(self.TOUCH - 0.04, self.TOUCH + 0.12, t))
        self.beat(flap, (t - 0.50) / 0.36, 0.82)
        for s in (-1, 1):
            self.wing(own, s, fold=fold, flex=0.12 * (1 - fold), up=34 * (1 - fold), elbow=6, wrist=8, twist=8, sweep=14 * (1 - fold), fingers=20 * (1 - fold), hold=smooth(self.TOUCH + 0.06, self.TOUCH + 0.62, t))
        shut_ = smooth(self.TOUCH - 0.02, self.TOUCH + 0.16, t)
        for n in glide:
            out[n] = glide[n].slerp(flap[n], beating).slerp(own[n], shut_)
        return out, P

    def once(self, fn):
        """A clip that isn't a loop: animate() comes back to 0 for the last frame, where this gives the end."""
        begun = []

        def at(u):
            q = 1.0 if u == 0 and begun else u
            begun.append(u)
            return fn(q)
        return at

    def clips(self):
        yield "perch", 12 * FPS, self.perch
        yield "call", round(4.0 * FPS), self.call
        yield "preen", 9 * FPS, self.preen
        yield "eat", 8 * FPS, self.eat
        yield "walk", round(self.WALK["T"] * FPS), self.walk
        yield "takeoff", round(self.TAKEOFF * FPS), self.once(self.takeoff)
        yield "flap", 12, self.flap                                                    # 2.5 beats a second
        yield "soar", 8 * FPS, self.soar
        yield "strike", round(self.STRIKE * FPS), self.once(self.strike)
        yield "land", round(self.LAND * FPS), self.once(self.land)


FACE = 20                                       # degrees the face slopes down as sculpted
SPEEDS = {"walk": Poser.WALK["v"], "flap": 13.0, "soar": 12.5}
