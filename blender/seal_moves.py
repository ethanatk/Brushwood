"""How a harbor seal moves: asleep on its belly or its side, bowed like a banana, watching, humping along over the rocks; and in the water,
upright with its head out, and swimming with its hind flippers.

Angles are about the animal's own axes as it lies in seal.py: +X its right, +Y ahead, +Z up. Turning about +X lifts what points ahead.
It is straight as sculpted. On land it can't get its hind flippers under it: the chest and the hips take turns to carry it, the back
arching between them, and the fore flippers only help. In the water the hind flippers do the work, swept from side to side by the
whole rear of it, one spread while the other is shut; the fore ones are held flat to its sides.
"""
import math

from mathutils import Matrix, Quaternion, Vector
import numpy as np

import bigfoot_moves as B
from bigfoot_moves import X, Y, Z, cos, rot, sin, smooth

FPS = B.FPS = 30

# (how far along it, half its width there, half its height, how high the middle is): 88 kg or so
SECT = [(-0.690, 0.034, 0.030, 0.104), (-0.600, 0.070, 0.062, 0.108), (-0.500, 0.108, 0.098, 0.122), (-0.380, 0.146, 0.134, 0.144), (-0.230, 0.184, 0.164, 0.166),
        (-0.060, 0.206, 0.182, 0.182), (0.100, 0.202, 0.182, 0.184), (0.240, 0.172, 0.163, 0.180), (0.350, 0.140, 0.138, 0.181), (0.450, 0.111, 0.112, 0.186), (0.560, 0.088, 0.088, 0.194)]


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


J = {k: np.array(v, dtype=float) for k, v in {
    "pelvis": (0, -0.400, 0.140), "loin": (0, -0.230, 0.166), "back": (0, -0.050, 0.182), "chest": (0, 0.130, 0.184),
    "neck1": (0, 0.290, 0.180), "neck2": (0, 0.385, 0.183), "neck3": (0, 0.475, 0.188), "head": (0, 0.560, 0.194), "jaw": (0, 0.640, 0.165),
    "rump": (0, -0.400, 0.140), "stern": (0, -0.540, 0.115), "tail": (0, -0.675, 0.112), "tailTip": (0, -0.755, 0.116),
    "arm": (0.095, 0.315, 0.125), "hand": (0.168, 0.268, 0.078), "leg": (0.036, -0.560, 0.108), "foot": (0.062, -0.672, 0.100),
}.items()}

HALF = 42                                                            # degrees the fore flippers are turned as sculpted, from flat out to laid against its side
FORE_D = (0.86, -0.49, -0.12)
FORE_N = tuple(rot(Vector(FORE_D).normalized(), -HALF) @ Vector((0.14, 0.0, 0.99)))          # the way the right fore flipper points, and out of its back
HIND_D, HIND_N = (0.16, -0.98, 0.02), (0.97, 0.16, 0.12)
LINE = [("stern", -9, 0), ("rump", -0.540, 0.060), ("loin", -0.330, 0.085), ("back", -0.140, 0.085), ("chest", 0.050, 0.085), ("neck1", 0.270, 0.055), ("neck2", 0.375, 0.040),
        ("neck3", 0.465, 0.040), ("head", 0.560, 0.045)]
SPEEDS = {"hump": 0.52, "swim": 1.4}
CLIPS = ("sleep", "banana", "loll", "watch", "hump", "slide", "bob", "dive", "swim")
DOWN, ON, UNDER = 52, 0.62, 0.62                                      # a dive ends pointing so many degrees down, so far (m) ahead of where it hung, and so deep
STILLS = {"sleep": (0.0,), "banana": (0.1,), "loll": (0.0, 0.52), "watch": (0.05, 0.42), "hump": (0.0, 0.17, 0.33, 0.50, 0.67, 0.83), "bob": (0.0,), "slide": (0.0,), "dive": (0.0, 0.2, 0.35, 0.5, 0.65, 0.8, 0.999), "swim": (0.0, 0.25, 0.5)}
EYE, LOOK = np.array((0.0465, 0.1235, 0.0235)), np.array((0.70, 0.66, 0.27)) / 0.9995         # the right eye, from the head's joint, and where it looks
SHUT = 110                                                           # degrees a lid comes down


def lid_turn(s, deg):
    """A lid turned down by so much, about the line from corner to corner of its eye."""
    return rot(Z.cross(Vector(LOOK) * Vector((s, 1, 1))).normalized(), deg)


def lid_look(s):
    """Which way a lid's cup faces with the eye open: up and back, under the brow."""
    return np.array(lid_turn(s, -SHUT) @ (Vector(LOOK) * Vector((s, 1, 1))))


def skeleton():
    heads, tails, parents = {}, {}, {}

    def bone(n, a, b, parent):
        heads[n], tails[n], parents[n] = tuple(a), tuple(b), parent
    bone("root", (0, 0, 0), (0, 0.25, 0), None)
    bone("pelvis", J["back"], J["back"] + (0, 0.05, 0), "root")                    # carries it all, from its middle, where it lies (its name is for animate())
    bone("back", J["back"], J["chest"], "pelvis")
    bone("chest", J["chest"], J["neck1"], "back")
    bone("neck1", J["neck1"], J["neck2"], "chest")
    bone("neck2", J["neck2"], J["neck3"], "neck1")
    bone("neck3", J["neck3"], J["head"], "neck2")
    bone("head", J["head"], J["head"] + (0, 0.20, 0), "neck3")
    bone("jaw", J["jaw"], J["jaw"] + (0, 0.10, -0.01), "head")
    bone("loin", J["back"], J["loin"], "pelvis")
    bone("rump", J["loin"], J["stern"], "loin")
    bone("stern", J["stern"], J["tail"], "rump")
    bone("tail", J["tail"], J["tailTip"], "stern")
    hd, fd = Vector(FORE_D).normalized(), Vector(HIND_D).normalized()
    for s, t in ((1, "R"), (-1, "L")):
        m = np.array((s, 1, 1))
        e = J["head"] + EYE
        bone("lid" + t, e * m, (e + (0, 0.02, 0)) * m, "head")
        bone("arm" + t, J["arm"] * m, J["hand"] * m, "chest")
        mid = J["hand"] + np.array(hd) * 0.075
        bone("hand" + t, J["hand"] * m, mid * m, "arm" + t)
        bone("palm" + t, mid * m, (mid + np.array(hd) * 0.08) * m, "hand" + t)
        bone("leg" + t, J["leg"] * m, J["foot"] * m, "stern")
        a = J["foot"] + np.array(fd) * 0.045
        bone("foot" + t, J["foot"] * m, a * m, "leg" + t)
        for n, up in (("toeA", 0.4), ("toeC", 0.0), ("toeE", -0.4)):
            across = np.cross(np.array(fd), np.array(Vector(HIND_N).normalized()))
            bone(n + t, a * m, (a + np.array(fd) * 0.12 + across * up * 0.12) * m, "foot" + t)
    return heads, tails, parents


def rig(parents, heads, tails):
    ob = B.rig(parents, heads, tails)
    ob.data.name = "seal"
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


class Poser:
    def __init__(self):
        self.heads, _, self.parents = skeleton()
        self.worst = 0
        # points along the belly, back and sides, by which it is laid on the ground
        self.skin = []
        for i, (n, b, _) in enumerate(LINE):
            lo, hi = max(b, SECT[0][0]), (LINE[i + 1][1] if i + 1 < len(LINE) else 0.60)
            for y in np.linspace(lo, hi, 4):
                w, h, c = (along(y, k) for k in (1, 2, 3))
                for a in range(0, 360, 30):
                    self.skin.append((n, Vector((w * math.sin(math.radians(a)), y, c - h * math.cos(math.radians(a))))))
        self.skin += [("head", Vector((x, 0.56 + y, 0.194 + z))) for x, y, z in ((0, 0.12, -0.064), (0, 0.185, -0.060), (0.07, 0.08, -0.03), (-0.07, 0.08, -0.03), (0.03, 0.19, -0.035), (-0.03, 0.19, -0.035))]

    def point(self, out, P, bone, at):
        """Where a point held by a bone has gone."""
        v = Vector(at)
        while bone:
            h = Vector(self.heads[bone])
            v = h + out.get(bone, Quaternion()) @ (v - h)
            if bone == "pelvis":
                v = v + P
            bone = self.parents[bone]
        return v

    def lay(self, out, P, sink=0.012):
        """Let it down till it lies on the ground, its fat giving a little."""
        P = P.copy()
        P.z -= min(self.point(out, P, b, v).z for b, v in self.skin) + sink
        return P

    # ------------------------------------------------------------ parts

    def neck(self, out, lift, yaw=0, nod=0, tilt=0):
        """lift: how far the neck rises, shared out along it; nod: the head on it; yaw: looking round, to its left."""
        for n, a, b in (("neck1", 0.36, 0.22), ("neck2", 0.34, 0.26), ("neck3", 0.30, 0.26)):
            out[n] = rot(Z, yaw * b) @ rot(X, lift * a)
        out["head"] = rot(Z, yaw * 0.26) @ rot(X, nod) @ rot(Y, tilt)

    def eyes(self, out, shut):
        for s, t in ((1, "R"), (-1, "L")):
            out["lid" + t] = lid_turn(s, SHUT * min(shut, 1))

    def fore(self, out, s, back=0, down=0, twist=0, bend=0):
        """back: swept back along its side; down: lowered from it; twist: from flat (0) to its leading edge down (-90); bend: the toes curled under."""
        t = "R" if s > 0 else "L"
        along_ = Vector(FORE_D) * Vector((s, 1, 1))
        out["arm" + t] = rot(Z, -back * 0.35 * s) @ rot(Y, down * 0.45 * s) @ rot(along_, (twist + HALF) * 0.22 * s)
        out["hand" + t] = rot(Z, -back * 0.65 * s) @ rot(Y, down * 0.55 * s) @ rot(along_, (twist + HALF) * 0.78 * s)
        across = Vector(FORE_D).cross(Vector(FORE_N))
        out["palm" + t] = rot(Vector((across.x, across.y * s, across.z * s)), bend)

    def hind(self, out, s, spread=0, out_=0, up=0):
        """spread: degrees each outer toe is opened from the middle one (less than 0 shuts it); out_: swung out to its side; up: lifted."""
        t = "R" if s > 0 else "L"
        n = Vector((HIND_N[0], HIND_N[1] * s, HIND_N[2] * s))
        out["leg" + t] = rot(Z, out_ * 0.4 * s) @ rot(X, -up * 0.4)
        out["foot" + t] = rot(Z, out_ * 0.6 * s) @ rot(X, -up * 0.6)
        out["toeA" + t], out["toeE" + t] = rot(n, -spread), rot(n, spread)

    # ------------------------------------------------------------ on land

    def sleep(self, u):
        """Flat out on its belly, chin down, eyes shut, breathing slowly; now and then an eye opens."""
        out, br = {}, sin(u * 3)
        out["back"], out["chest"] = rot(X, 1.0 + 0.7 * br), rot(X, -1.0 + 0.5 * br)
        out["loin"], out["rump"], out["stern"] = rot(X, 0.5), rot(X, -1), rot(X, -3)
        self.neck(out, -7 - 0.6 * br, yaw=14, nod=5 + 0.3 * br, tilt=5)
        peek = smooth(0.70, 0.72, u) - smooth(0.80, 0.83, u)
        self.eyes(out, 1 - 0.55 * peek)
        for s in (-1, 1):
            self.fore(out, s, back=40, down=3, twist=-84, bend=3)
            self.hind(out, s, spread=-13, out_=2)
        return out, self.lay(out, Vector())

    def banana(self, u):
        """Head and hind flippers held up off the wet rock, bowed like a banana; the flippers opened and shut."""
        out, br = {}, sin(u * 3)
        out["back"], out["chest"] = rot(X, 5 + 0.6 * br), rot(X, 11 + 0.5 * br)
        out["loin"], out["rump"], out["stern"] = rot(X, -8), rot(X, -21), rot(X, -24)
        yaw = 26 * (smooth(0.20, 0.27, u) - smooth(0.52, 0.60, u)) - 20 * (smooth(0.68, 0.74, u) - smooth(0.92, 0.98, u))
        self.neck(out, 30 + br, yaw=yaw, nod=-30)
        blink = math.exp(-(((u - 0.40) / 0.008) ** 2)) + math.exp(-(((u - 0.86) / 0.008) ** 2))
        self.eyes(out, 0.12 + 0.88 * min(blink, 1))
        open_ = smooth(0.30, 0.42, u) - smooth(0.62, 0.76, u)
        for s in (-1, 1):
            self.fore(out, s, back=40, down=0, twist=-82)
            self.hind(out, s, spread=-12 + 24 * open_, out_=4 + 10 * open_, up=14)
        return out, self.lay(out, Vector())

    def loll(self, u):
        """Rolled half over, its belly to the sun, a fore flipper laid on its chest that scratches a little."""
        out, br = {}, sin(u * 3)
        out["pelvis"] = rot(Y, 74)
        out["back"], out["chest"] = rot(X, 2 + 0.6 * br), rot(X, 3)
        out["loin"], out["rump"], out["stern"] = rot(Z, 5) @ rot(X, -3), rot(Z, 9) @ rot(X, -6), rot(Z, 8) @ rot(X, -6)
        for n, down, lift in (("neck1", -15, 3), ("neck2", -12, 3), ("neck3", -4, 2), ("head", 15, 0)):       # it sinks to the ground beside it, and the head lies level there
            out[n] = rot(Z, down) @ rot(X, lift)
        self.eyes(out, 1)
        itch = smooth(0.40, 0.46, u) - smooth(0.62, 0.68, u)
        self.fore(out, 1, back=43, down=0, twist=-84)
        self.fore(out, -1, back=40 - 30 * itch, down=2 + (44 + 9 * sin(u * 24)) * itch, twist=-82 * (1 - itch), bend=3 + 20 * itch)
        for s in (-1, 1):
            self.hind(out, s, spread=-10 + 3 * sin(u * 2 + s), out_=3 + 3 * s)
        return out, self.lay(out, Vector())

    def watch(self, u):
        """Head up and staring, first one way and then the other, the chest just off the ground, ready to go."""
        out, br = {}, sin(u * 3)
        out["back"], out["chest"] = rot(X, 5 + 0.5 * br), rot(X, 15)
        out["loin"], out["rump"], out["stern"] = rot(X, -2), rot(X, -4), rot(X, -5)
        yaw = 40 * (smooth(0.18, 0.24, u) - smooth(0.50, 0.57, u)) - 34 * (smooth(0.62, 0.68, u) - smooth(0.90, 0.96, u))
        self.neck(out, 52, yaw=yaw, nod=-62 + 2 * br)
        blink = math.exp(-(((u - 0.33) / 0.008) ** 2)) + math.exp(-(((u - 0.80) / 0.008) ** 2))
        self.eyes(out, min(blink, 1))
        for s in (-1, 1):
            self.fore(out, s, back=6, down=20, bend=-10)
            self.hind(out, s, spread=-10, out_=2)
        return out, self.lay(out, Vector())

    def hump(self, u):
        """Over the ground: the chest thrown forward and down, then the hips drawn up after it, the back arching between."""
        out = {}
        a, b = cos(u), cos(u - 0.30)                          # a: the forepart, up at 0; b: the rear follows
        arch = 0.5 - 0.5 * cos(u - 0.08)                       # the back humped, most when the hips have come up
        out["pelvis"] = rot(X, 5 * a)
        out["back"], out["chest"] = rot(X, 5 * a - 7 * arch), rot(X, 9 + 8 * a - 11 * arch)
        out["loin"], out["rump"], out["stern"] = rot(X, 11 * arch), rot(X, 14 * arch - 4 - 4 * b), rot(X, 4 * arch - 9 - 6 * b)
        self.neck(out, 30 + 9 * sin(u + 0.55), nod=-34 - 14 * a + 9 * arch)
        self.eyes(out, 0)
        for s in (-1, 1):
            self.fore(out, s, back=10 - 26 * cos(u + 0.10), down=20 + 13 * a, bend=-8)
            self.hind(out, s, spread=-13, out_=2, up=5 + 5 * b)
        P = self.lay(out, Vector())
        P.y = 0.055 * sin(u - 0.02)
        P.z += 0.016 * max(sin(u - 0.10), 0)
        return out, P

    def slide(self, u):
        """Down the wet stones into the water on its belly, stretched out, flippers laid back."""
        out = {}
        out["back"], out["chest"] = rot(X, 3 + sin(u)), rot(X, 6 + 1.5 * sin(u - 0.1))
        out["loin"], out["rump"], out["stern"] = rot(X, 1 + 2 * sin(u - 0.2)), rot(X, -3 + 2 * sin(u - 0.3)), rot(X, -5)
        self.neck(out, 20 + 2 * sin(u - 0.1), nod=-20)
        self.eyes(out, 0)
        for s in (-1, 1):
            self.fore(out, s, back=38, down=4, twist=-80)
            self.hind(out, s, spread=-12, out_=1)
        return out, self.lay(out, Vector())

    # ------------------------------------------------------------ in the water (z = 0: the surface)

    def bob(self, u):
        """Upright in the water with its head out, looking, hanging there; the flippers scull."""
        out, br = {}, sin(u * 2)
        out["pelvis"] = rot(X, 66)
        out["back"], out["chest"] = rot(X, 5), rot(X, 5)
        out["loin"], out["rump"], out["stern"] = rot(X, 4 + 2 * br), rot(X, 5 + 4 * sin(u * 2 - 0.1)), rot(X, 6 + 5 * sin(u * 2 - 0.2))
        yaw = 34 * (smooth(0.12, 0.20, u) - smooth(0.42, 0.50, u)) - 30 * (smooth(0.60, 0.67, u) - smooth(0.88, 0.96, u))
        self.neck(out, 6, nod=-79)
        for n, k in (("neck2", 0.40), ("neck3", 0.60)):         # upright, it looks round by turning about its own length
            out[n] = rot(Y, yaw * k) @ out[n]
        blink = math.exp(-(((u - 0.30) / 0.008) ** 2)) + math.exp(-(((u - 0.74) / 0.008) ** 2))
        self.eyes(out, min(blink, 1))
        for s in (-1, 1):
            self.fore(out, s, back=-6 + 14 * sin(u * 4 + 0.2 * s), down=10 + 6 * cos(u * 4), twist=12 * sin(u * 4))
            self.hind(out, s, spread=6 * sin(u * 2 + s * 0.25), out_=5)
        P = Vector()
        eye = self.point(out, P, "head", Vector((0, 0.56 + EYE[1], 0.194 + EYE[2])))
        return out, Vector((-eye.x * 0, -eye.y, 0.105 + 0.012 * sin(u * 2 + 0.15) - eye.z))

    def dive(self, q):
        """From hanging upright: up a little, then over forward and down head first, the back rolling through after it. It ends as swim()
        begins, turned nose down about the middle of the ground under it, ON further and UNDER deeper."""
        (a, Pa), (b, _) = self.bob(0.0), self.swim(0.0)
        k = smooth(0.12, 0.90, q)
        out = {n: a.get(n, Quaternion()).slerp(b.get(n, Quaternion()), k) for n in {**a, **b}}
        turn = 66 - (66 + DOWN) * smooth(0.16, 0.92, q)
        curl = math.sin(math.pi * smooth(0.06, 0.98, q))
        out["pelvis"] = rot(X, turn)
        for n, w in (("back", -10), ("chest", -13), ("neck1", -9), ("neck2", -8), ("neck3", -7), ("head", -4)):       # the head leads
            out[n] = rot(X, w * curl) @ out[n]
        for n, w in (("loin", 11), ("rump", 15), ("stern", 13)):                                  # and the tail comes last
            out[n] = rot(X, w * curl) @ out[n]
        h = Vector(self.heads["pelvis"])
        end = rot(X, -DOWN) @ h - h + Vector((0, ON, -UNDER))
        P = Pa.lerp(end, smooth(0.10, 1.0, q))
        P.z += 0.20 * math.sin(math.pi * smooth(0.0, 0.62, q)) + 0.36 * math.sin(math.pi * smooth(0.22, 1.0, q))          # (so that its back comes out as it goes over)
        return out, P

    def once(self, fn):
        """A clip that isn't a loop: animate() comes back to 0 for the last frame, where this gives the end."""
        begun = []

        def at(u):
            q = 1.0 if u == 0 and begun else u
            begun.append(u)
            return fn(q)
        return at

    def swim(self, u):
        """Gliding: the rear swept from side to side, the flipper that pushes spread wide and the other shut."""
        out = {}
        w = sin(u)
        out["pelvis"] = rot(Z, -2.5 * sin(u - 0.42))
        out["back"], out["chest"] = rot(Z, 2.0 * sin(u - 0.45)), rot(Z, 2.0 * sin(u - 0.45))
        out["loin"], out["rump"], out["stern"] = rot(Z, 7 * w), rot(Z, 14 * sin(u - 0.06)), rot(Z, 18 * sin(u - 0.13))
        self.neck(out, 2, yaw=1.5 * sin(u - 0.40), nod=-2)
        self.eyes(out, 0)
        for s in (-1, 1):
            self.fore(out, s, back=36, down=6, twist=-80)
            push = 0.5 + 0.5 * s * cos(u - 0.10)
            self.hind(out, s, spread=-13 + 27 * push, out_=0)
            t = "R" if s > 0 else "L"
            out["foot" + t] = rot(Z, 24 * sin(u - 0.22)) @ out["foot" + t]
        return out, Vector((0, 0, 0))

    def clips(self):
        yield "sleep", 12 * FPS, self.sleep
        yield "banana", 14 * FPS, self.banana
        yield "loll", 14 * FPS, self.loll
        yield "watch", 9 * FPS, self.watch
        yield "hump", round(0.66 * FPS), self.hump
        yield "slide", FPS, self.slide
        yield "bob", 10 * FPS, self.bob
        yield "dive", round(1.5 * FPS), self.once(self.dive)
        yield "swim", round(1.0 * FPS), self.swim
