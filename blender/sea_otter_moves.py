"""How a sea otter moves: nearly all of it on its back. It sleeps, washes, eats and carries its young lying in the water with its paws and hind feet in the air, kicks itself
along like that, and turns over on its front only to go somewhere or to dive. It never comes ashore here: they hardly do, so no movement on land was made.

Life size, in metres: a male. +X its right, +Y ahead (where its head is, also when it lies on its back), +Z up. z = 0 is the water's surface in every clip but "under".
It is posed as the river otter is (otter_moves.py): this file takes its own copy of that one and refits it with the measures below; the otter's own is left alone.
Lying on its back is a roll of 180 degrees; a piece's pitch is still how far its head end is lifted, so a head pitched past 90 looks back over its own chest at its feet.
"""
import importlib.util
import math

from mathutils import Quaternion, Vector
import numpy as np

import bigfoot_moves as B
from bigfoot_moves import X, Y, Z, cos, rot, sin, smooth

FPS = 30


def refit(name, **fit):
    """A copy of another animal's file, all to ourselves: its functions then work with these measures instead of their own."""
    spec = importlib.util.find_spec(name)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    vars(m).update(fit)
    return m


# (how far along it, half its width there, half its height, how high the middle is), hair not counted: one tube from the tip of the tail into the head
SECT = [(-0.800, 0.014, 0.007, 0.158), (-0.775, 0.030, 0.013, 0.160), (-0.710, 0.038, 0.018, 0.166), (-0.630, 0.042, 0.023, 0.176), (-0.555, 0.050, 0.034, 0.188),
        (-0.490, 0.074, 0.062, 0.199), (-0.410, 0.104, 0.096, 0.210), (-0.300, 0.136, 0.127, 0.214), (-0.170, 0.150, 0.141, 0.214), (-0.040, 0.149, 0.140, 0.218),
        (0.080, 0.138, 0.130, 0.225), (0.185, 0.117, 0.111, 0.236), (0.270, 0.098, 0.093, 0.246), (0.340, 0.087, 0.080, 0.256), (0.400, 0.074, 0.066, 0.262), (0.450, 0.050, 0.040, 0.258)]

J = {k: np.array(v, dtype=float) for k, v in {      # the right side; the left is its mirror
    "pelvis": (0, -0.400, 0.215), "loin": (0, -0.270, 0.228), "back": (0, -0.120, 0.234), "chest": (0, 0.040, 0.236), "neck": (0, 0.215, 0.242), "nape": (0, 0.305, 0.254),
    "head": (0, 0.390, 0.268), "jaw": (0, 0.445, 0.240),
    "scap": (0.045, 0.180, 0.285), "shoulder": (0.078, 0.225, 0.182), "elbow": (0.098, 0.138, 0.140), "wrist": (0.086, 0.196, 0.046), "ballF": (0.088, 0.226, 0.0165), "tipF": (0.090, 0.262, 0.008),
    "hip": (0.066, -0.400, 0.190), "knee": (0.114, -0.305, 0.140), "ankle": (0.088, -0.420, 0.050), "ballH": (0.094, -0.345, 0.0165), "tipH": (0.104, -0.232, 0.007),
    "tail": (0, -0.520, 0.196), "tailTip": (0, -0.800, 0.158), "fish": (0, 0.225, 0.175),
    "anvil": (0, 0.050, 0.060), "young": (0, -0.020, 0.031), "youngHead": (0, 0.088, 0.024),
}.items()}
V = {k: Vector(v) for k, v in J.items()}
TAILS = 5
AFLOAT = (30, 15, -3, -5, -5)                       # on its back: how the joints of its tail rise, so that it lies along the surface and not just under it (the game's water shines teal over what's a hair under)
EYE, LOOK = np.array((0.0440, 0.1120, 0.0190)), np.array((0.74, 0.60, 0.30)) / 0.9989       # the right eye, from the head's joint (in the head's own axes), and where it looks
NOD = -6                                                                                   # degrees the head's own axes are tipped, as it stands
SHUT = 112
HELD = np.array((0.0, 0.088, 0.030))               # where what it holds is, against its chest, till its arms (the bone "prey") swing it up

SWIM, SWIM_T, WAVE = 1.2, 0.80, 1.62               # m/s under water; s for a wave to run down it; how much faster the wave runs than it swims
SPEEDS = {"backstroke": 0.5, "cruise": 0.7, "under": SWIM}
ONCE = ("over", "settle", "dive", "up")
SHOWS = {"eat": ["urchin"], "crack": ["clam", "stone"], "up": ["urchin"], "cradle": ["pup"], "fuss": ["pup"], "ferry": ["pup"]}
SPEEDS["ferry"] = 0.35
STARTS, ENDS = {}, {}                              # how a clip played once meets "under": metres ahead and up, degrees nose down
BLOWS = []                                         # s: when the shell strikes the stone in "crack"


def skeleton():
    heads, tails, parents = _skeleton()
    for d in (heads, tails, parents):
        d["prey"] = d.pop("fish")
    parents["prey"] = "chest"
    for n, up in (("anvil", "chest"), ("young", "chest"), ("youngHead", "young")):
        heads[n], tails[n], parents[n] = tuple(J[n]), tuple(J[n] + (0, 0.06, 0)), up
    return heads, tails, parents


O = refit("otter_moves", FPS=FPS, SECT=SECT, J=J, V=V, TAILS=TAILS, EYE=EYE, LOOK=LOOK, NOD=NOD, SHUT=SHUT, SPEEDS=SPEEDS, SWIM=SWIM, SWIM_T=SWIM_T, WAVE=WAVE, ENDS=ENDS)
_skeleton = O.skeleton
O.skeleton = skeleton
SPINE, FORE, HIND = O.SPINE, O.FORE, O.HIND
along, lid_turn, put, holds, pulse, turned, Line = O.along, O.lid_turn, O.put, O.holds, O.pulse, O.turned, O.Line
SIDES = ((1, "R"), (-1, "L"))


def rig(parents, heads, tails):
    ob = B.rig(parents, heads, tails)
    ob.data.name = "seaotter"
    return ob


def animate(ob, poser):
    B.FPS = FPS
    return B.animate(ob, poser)


def lerp(a, b, k):
    return tuple(x + (y - x) * k for x, y in zip(a, b))


class Poser(O.Poser):
    # ------------------------------------------------------------ on its back
    #      which way each piece points, tail end to head: (lifted, turned, rolled). A shallow dish: hips and chest awash, head and feet up
    LYING = {"pelvis": (-3, 0, 180), "loin": (0, 0, 180), "back": (6, 0, 180), "chest": (13, 0, 180), "neck": (36, 0, 180), "nape": (66, 0, 180), "head": (128, 0, 180)}
    DEEP = -0.078                                    # how high its spine is at the chest

    def lie(self, out, u, more=None, deep=0.0, tilt=0.0, bob=0.004, beats=2):
        """Laid on its back in the water, breathing. more: { piece: (lifted, turned, rolled) to add }; tilt: rolled a little to one side, all of it."""
        br = sin(u * beats)
        A = {}
        for n in SPINE:
            a, m = self.LYING[n], (more or {}).get(n, (0, 0, 0))
            A[n] = (a[0] + m[0] + (0.6 * br if n == "chest" else 0), a[1] + m[1], a[2] + m[2] + tilt)
        self.spine(out, A)
        return self.bring(out, "chest", V["chest"], (0, V["chest"].y, self.DEEP + deep + bob * br))

    def paw(self, out, P, s, at, point=60.0, out_=0.0, curl=20.0, pole=None, roll=0.0):
        """A forepaw's wrist at a place given as the chest has it when it stands (z less than 0.11 is off the chest: in the air, when on its back)."""
        self.limb(out, P, s, "F", tuple(a - b for a, b in zip(at, J["wrist"])), point=point, out_=out_, curl=curl, roll=roll, pole=pole or (1.0 * s, -0.5, 0.1))

    def flipper(self, out, P, s, at, point=118.0, out_=0.0, curl=0.0, pole=None, roll=0.0):
        """The same for a hind foot's ankle, as the hips have it. point 90: straight up from its belly, 180: straight back."""
        self.limb(out, P, s, "H", tuple(a - b for a, b in zip(at, J["ankle"])), point=point, out_=out_, curl=curl, roll=roll, pole=pole or (1.0 * s, 0.7, 0.2))

    PAWS = (0.046, 0.150, 0.084)                     # both wrists together on its breast
    FEET = (0.070, -0.505, 0.066)                    # ankles just clear of the water

    def idle(self, out, P, u, sway=1.0, lift=0.0, slack=0.0):
        """Paws together over the breast, hind feet up, swaying a little, each in its own time. slack: how far the paws have sunk on to it."""
        for s in (-1, 1):
            d = 0.23 * (s > 0)
            self.paw(out, P, s, (self.PAWS[0] + 0.004 * slack, self.PAWS[1] - (0.014 + 0.030 * (s > 0)) * slack, self.PAWS[2] + 0.003 * sin(u + d) + 0.010 * slack), point=24 - 22 * slack, out_=-48 - 14 * slack, curl=30 - 26 * slack)
            k = sin(u + d) * sway
            self.flipper(out, P, s, (self.FEET[0] + 0.004 * k, self.FEET[1], self.FEET[2] - lift), point=116 + 5 * k, out_=8 + 4 * sin(u * 2 + d) * sway, curl=-6 + 6 * k)
        self.stern(out, P, u)

    def stern(self, out, P, u, lift=0.0, swing=6.0):
        """The tail, flat on the water behind it, sculling slowly."""
        self.tail(out, P, [AFLOAT[i] + lift + 2.0 * sin(u - 0.1 * i) for i in range(TAILS)], side=[swing * (i + 1) / TAILS * sin(u - 0.10 * i) for i in range(TAILS)], roll=180, floor=None)

    def drift(self, u):
        """Nine seconds awake on its back: it lifts its head, looks one way and the other, and at its feet. Other clips begin and end here."""
        out = {}
        yaw = holds(u, ((0.10, 34), (0.34, 12), (0.48, -38), (0.74, -8), (0.90, 0)), 0.06)
        up = holds(u, ((0.10, 12), (0.34, 2), (0.48, 14), (0.74, 4), (0.90, 0)), 0.06)
        P = self.lie(out, u, {"neck": (up * 0.3, -yaw * 0.10, 0), "nape": (up * 0.7, -yaw * 0.25, yaw * 0.15), "head": (up, 0, -yaw)}, tilt=1.5 * sin(u))
        self.idle(out, P, u)
        self.blink(out, u, 0.09, 0.30, 0.47, 0.73, 0.89)
        return out, P

    def rest(self, u):
        """Twelve seconds asleep: chin on its chest, everything slack, turning a little with the water."""
        out = {}
        P = self.lie(out, u, {"neck": (-6, 0, 0), "nape": (-10, 3, 0), "head": (-14 + 1.2 * sin(u * 3), 6, 8)}, tilt=3.0 * sin(u), beats=3, bob=0.005)
        self.idle(out, P, u, sway=0.7, lift=-0.010, slack=1.0)
        self.eyes(out, 1)
        return out, P

    def doze(self, u):
        """Eleven seconds asleep the other way: forepaws laid over its eyes, one hind foot in the air and one let down in the water."""
        out = {}
        P = self.lie(out, u, {"loin": (0, 3, 0), "chest": (2, -3, 0), "neck": (6, -4, 0), "nape": (12, -6, 0), "head": (22, -6, -8)}, tilt=-5 + 2.0 * sin(u), beats=3, bob=0.005)
        m = sin(u * 3) * 0.002
        for s in (-1, 1):
            self.reachto(out, P, s, self.point(out, P, "head", self.skull(0.046 * s, 0.118, 0.034 + m)), "head", (-0.40 * s, -0.55, 0.25), pole=(1.0 * s, -0.6, -0.2), curl=16, scap=30)
        k = sin(u)
        self.flipper(out, P, 1, (0.074, -0.505, 0.060), point=112 + 4 * k, out_=12, curl=-4)
        self.flipper(out, P, -1, (0.074, -0.520, 0.150), point=150 + 4 * k, out_=16, curl=6)
        self.stern(out, P, u, swing=8)
        self.eyes(out, 1)
        return out, P

    def skull(self, x, y, z):
        """A point given in the head's own axes, as the skeleton stands."""
        return V["head"] + rot(X, NOD) @ Vector((x, y, z))

    def reachto(self, out, P, s, to, bone, lay, pole=None, curl=10.0, scap=0.0):
        """A forepaw's pads to a place in the world, fingers pointing as `lay` says in the axes of `bone`."""
        Q = self.where(out, P, bone)[1]
        d = (Q @ Vector(lay)).normalized()
        chest = self.where(out, P, "chest")[1]
        hand = (V["tipF"] - V["wrist"])
        hand = Vector((hand.x * s, hand.y, hand.z))
        Qf = (chest @ hand).rotation_difference(d) @ chest
        ball = self.own("ballF", s) - self.own("wrist", s)
        self.step_(out, P, s, "F", to - Qf @ ball, Qf, Qf @ rot(X, -curl), chest @ Vector(pole or (1.0 * s, -0.6, 0.1)), scap)

    def groom(self, u):
        """Eight seconds washing its face and head: both paws round and round over cheeks, ears and crown, then rubbed on its breast."""
        out = {}
        low = smooth(0.60, 0.68, u) - smooth(0.90, 0.98, u)                          # 1: paws on the breast
        fast = u * 16
        nod = 7 * sin(u * 4) * (1 - low)
        P = self.lie(out, u, {"chest": (4, 0, 0), "neck": (6, 0, 0), "nape": (8, 4 * sin(u * 4), 0), "head": (6 + nod - 12 * low, 0, 16 * sin(u * 4 + 0.1) * (1 - low))}, tilt=3 * sin(u * 2), beats=4)
        for s in (-1, 1):
            a = fast + (0.5 if s > 0 else 0)
            over = 0.5 + 0.5 * sin(u * 4 + 0.25)                                    # from the cheeks back over the ears
            face = self.point(out, P, "head", self.skull((0.074 + 0.004 * over) * s, 0.095 - 0.060 * over + 0.014 * cos(a), 0.004 + 0.034 * over + 0.014 * sin(a)))
            Cp, Cq = self.where(out, P, "chest")
            breast = Cp + Cq @ (Vector(((0.050 + 0.012 * sin(a)) * s, 0.150 + 0.034 * cos(a), 0.108)) - self.heads["chest"])
            to = face.lerp(breast, low)
            self.reachto(out, P, s, to, "chest", (-0.35 * s, 0.55 + 0.2 * low, -0.45 * (1 - low)), pole=(1.0 * s, -0.7, 0.0), scap=26 * (1 - low))
            self.flipper(out, P, s, (0.072, -0.510, 0.070), point=120 + 5 * sin(u * 2 + 0.2 * s), out_=10, curl=-4)
        self.stern(out, P, u * 2)
        self.eyes(out, 0.75 * (1 - low))
        return out, P

    def scrub(self, u):
        """Seven seconds bent up double, working at its belly and the root of its tail with mouth and paws, rocking."""
        out = {}
        up = 0.90 + 0.10 * sin(u * 2)
        side = 14 * sin(u)
        fast = u * 21
        self.spine(out, {"pelvis": (-30 * up, 0, 180 + side), "loin": (-6, 0, 180 + side), "back": (26 * up, 0, 180 + side * 0.9), "chest": (52 * up, 0, 180 + side * 0.8),
                         "neck": (86 * up, 0, 180 + side * 0.7), "nape": (116 * up, 0, 180 + side * 0.6), "head": (166 + 4 * sin(fast), 4 * sin(u * 2), 180 + side * 0.6)})
        P = self.bring(out, "back", V["back"], (0, V["back"].y + 0.03, -0.090 + 0.006 * sin(u * 2)))
        for s in (-1, 1):
            a = fast + (0.5 if s > 0 else 0)
            p, q = self.where(out, P, "back")
            to = p + q @ (Vector(((0.062 + 0.010 * sin(a)) * s, 0.010 + 0.030 * cos(a), 0.092)) - self.heads["back"])
            self.reachto(out, P, s, to, "back", (-0.2 * s, -0.6, 0.0), pole=(1.0 * s, 0.2, 0.0))
            self.flipper(out, P, s, (0.085, -0.480, 0.074), point=100 + 5 * sin(u * 2 + 0.2 * s), out_=16, curl=-8)
        self.tail(out, P, [18 + 4 * sin(u * 2 - 0.1 * i) - 4 * i for i in range(TAILS)], side=0.0, roll=180, floor=None)
        out["jaw"] = rot(X, -5 - 4 * sin(fast))
        self.eyes(out, 0.5)
        return out, P

    def roll(self, u):
        """Three and a half seconds: once right round on its long axis, paws held in, to rinse; the head goes first and the hips come after. Begins and ends as drift does."""
        a, Pa = self.drift(0.0)
        t = {n: 360 * smooth(0.10 + 0.10 * k, 0.76 + 0.14 * k, u) for n, k in zip(SPINE, (1, 0.85, 0.6, 0.35, 0.2, 0.1, 0))}
        in_ = smooth(0.0, 0.14, u) - smooth(0.86, 1.0, u)
        out = {}
        straight = {"pelvis": -1, "loin": 0, "back": 2, "chest": 4, "neck": 8, "nape": 14, "head": 24}
        self.spine(out, {n: (self.LYING[n][0] + (straight[n] - self.LYING[n][0]) * in_, 0, 180 + t[n]) for n in SPINE})
        P = self.bring(out, "chest", V["chest"], (0, V["chest"].y, self.DEEP - 0.012 * in_))
        for s in (-1, 1):
            self.paw(out, P, s, lerp((self.PAWS[0], self.PAWS[1], self.PAWS[2] + 0.003 * sin(0.23 * (s > 0))), (0.044, 0.180, 0.096), in_), point=24 + 36 * in_, out_=-48 + 18 * in_, curl=30)
            k = sin(0.23 * (s > 0))
            self.flipper(out, P, s, lerp((self.FEET[0] + 0.004 * k, self.FEET[1], self.FEET[2]), (0.062, -0.540, 0.150), in_), point=116 + 5 * k + 46 * in_, out_=8 + 4 * sin(0.23 * (s > 0)) * (1 - in_), curl=-6 + 6 * k * (1 - in_))
        self.stern(out, P, 0.0)
        q = self.tailroll(out, P, 180 + t["pelvis"])
        out.update(q)
        self.eyes(out, in_)
        return out, P

    def tailroll(self, out, P, r, lift=None):
        o = dict(out)
        self.tail(o, P, [AFLOAT[i] + 2.0 * sin(-0.1 * i) for i in range(TAILS)] if lift is None else lift, side=[6.0 * (i + 1) / TAILS * sin(-0.10 * i) for i in range(TAILS)], roll=r, floor=None)
        return {f"tail{i + 1}": o[f"tail{i + 1}"] for i in range(TAILS)}

    # ------------------------------------------------------------ at table: what it holds hangs on the bone "prey", which swings from the shoulders as its arms do
    def table(self, out, P, swing, tip=0.0, wide=0.034, breathe=0.0):
        """Both paws on what it holds, that swung `swing` degrees up from the chest toward its mouth."""
        out["prey"] = rot(X, swing) @ rot(Y, tip)
        for s in (-1, 1):
            at = self.point(out, P, "prey", Vector(HELD) + Vector((wide * s, 0.010, 0.0)))
            self.reachto(out, P, s, at, "prey", (-0.35 * s, -0.55, -0.45), pole=(1.0 * s, -0.8, 0.2), curl=24)

    def eat(self, u):
        """Seven seconds at an urchin held to its mouth: bites and chews with its head on one side, holds it off, turns it, and at it again."""
        out = {}
        off = smooth(0.40, 0.46, u) - smooth(0.60, 0.67, u)
        side = holds(u, ((0.48, -1.0), (0.89, 1.0)), 0.10)
        chew = 0.5 - 0.5 * cos(u * 18)
        tug = (pulse(u, 0.14, 0.02) + pulse(u, 0.30, 0.02) + pulse(u, 0.76, 0.02) + pulse(u, 0.90, 0.02))
        P = self.lie(out, u, {"chest": (3, 0, 0), "neck": (6 + 2 * tug, 0, 0), "nape": (10, 0, 0), "head": (-11 - 6 * tug + 2 * chew + 28 * off, 0, 13 * side * (1 - off))}, tilt=1.5 * sin(u), beats=3)
        self.table(out, P, 64 - 32 * off - 4 * tug, tip=13 * side + 2 * chew)
        out["jaw"] = rot(X, -4 - 13 * chew * (1 - 0.6 * tug))
        for s in (-1, 1):
            k = sin(u + 0.23 * (s > 0))
            self.flipper(out, P, s, (0.074 + 0.004 * k, -0.505, 0.068), point=118 + 5 * k, out_=10, curl=-6 + 6 * k)
        self.stern(out, P, u)
        self.blink(out, u, 0.08, 0.42, 0.70)
        return out, P

    HITS = (0.10, 0.19, 0.28, 0.37, 0.46, 0.55, 0.64)

    def crack(self, u):
        """Four and a half seconds: a clam brought down with both paws on a stone on its chest, seven times, and then a try at it with its teeth."""
        out = {}
        hit = 0.0
        for a, b in zip(self.HITS, self.HITS[1:]):
            if a <= u < b:
                q = (u - a) / (b - a)
                hit = math.sin(math.pi * q ** 0.62)                                 # up slower than down
        first, last = self.HITS[0], self.HITS[-1]
        if u < first:
            hit = 1 - smooth(0.02, first, u) ** 2
        elif u >= last:
            hit = smooth(last, last + 0.10, u)
        bite = smooth(last + 0.06, last + 0.14, u) - smooth(0.96, 1.0, u)
        near = 1.0 - smooth(0.0, first, u) + smooth(last, last + 0.10, u)
        jolt = sum(pulse(u, h + 0.008, 0.010) for h in self.HITS)
        gnaw = 0.5 - 0.5 * cos(u * 22)
        P = self.lie(out, u, {"chest": (2 - 1.0 * jolt, 0, 0), "neck": (3, 0, 0), "nape": (5, 0, 0), "head": (6 + 4 * near + 2 * jolt - 24 * bite, 0, 14 * bite)}, beats=1, bob=0.003, deep=-0.004 * jolt)
        self.table(out, P, (54 + 6 * bite) * hit, tip=12 * bite, wide=0.036)
        out["jaw"] = rot(X, -13 * bite * gnaw)
        for s in (-1, 1):
            k = sin(u + 0.23 * (s > 0))
            self.flipper(out, P, s, (0.074, -0.505, 0.068 - 0.004 * jolt), point=118 + 4 * k - 3 * jolt, out_=10, curl=-6 + 5 * k - 6 * jolt)
        self.stern(out, P, u)
        self.eyes(out, min(0.75 * jolt, 1))
        return out, P

    # ------------------------------------------------------------ a mother and her pup
    def held(self, out, P, u, lick=0.0):
        """The pup on her chest, breathing in its own time, her paws either side of it."""
        br = sin(u * 4 + 0.3)
        out["young"] = rot(X, 9 - 6 * lick + 1.0 * br) @ rot(Z, 3 * sin(u))
        out["youngHead"] = rot(X, 4 + 2 * br) @ rot(Z, 12 * sin(u + 0.2) * (1 - lick))
        for s in (-1, 1):
            at = self.point(out, P, "young", V["young"] + Vector((0.066 * s, 0.070 + 0.012 * lick + 0.014 * lick * sin(u * 6 + 0.5 * (s > 0)), 0.004)))
            self.reachto(out, P, s, at, "young", (-0.45 * s, -0.7, -0.25), pole=(1.0 * s, -0.5, 0.2), curl=16)

    def cradle(self, u):
        """Ten seconds with her pup asleep on her chest: a look at it, a look about."""
        out = {}
        yaw = holds(u, ((0.20, 34), (0.45, 0), (0.66, -32), (0.88, 0)), 0.07)
        about = holds(u, ((0.20, 1), (0.45, 0), (0.66, 1), (0.88, 0)), 0.07)
        P = self.lie(out, u, {"neck": (4, 0, 0), "nape": (8, -yaw * 0.2, 0), "head": (18 - 14 * about, 0, -yaw)}, tilt=1.5 * sin(u), beats=3)
        self.held(out, P, u)
        for s in (-1, 1):
            k = sin(u + 0.23 * (s > 0))
            self.flipper(out, P, s, (0.074 + 0.004 * k, -0.505, 0.066), point=116 + 5 * k, out_=9, curl=-6 + 6 * k)
        self.stern(out, P, u)
        self.blink(out, u, 0.19, 0.44, 0.65, 0.87)
        return out, P

    def fuss(self, u):
        """Six seconds licking and blowing in its fur, holding it up to her."""
        out = {}
        lick = sin(u * 9)
        P = self.lie(out, u, {"chest": (3, 0, 0), "neck": (12, 0, 0), "nape": (20, 6 * sin(u), 0), "head": (34 + 5 * lick, 0, 12 * sin(u))}, beats=3)
        self.held(out, P, u, 1.0)
        out["jaw"] = rot(X, -5 - 4 * lick)
        for s in (-1, 1):
            k = sin(u * 2 + 0.23 * (s > 0))
            self.flipper(out, P, s, (0.074, -0.505, 0.068), point=118 + 5 * k, out_=10, curl=-6 + 6 * k)
        self.stern(out, P, u)
        self.eyes(out, 0.45)
        return out, P

    # ------------------------------------------------------------ going along
    def kick(self, out, P, u, big=1.0):
        """On its back: the hind feet, just under, push by turns; spread as they push and folded as they come back."""
        for s in (-1, 1):
            q = u + (0.5 if s > 0 else 0)
            k, open_ = cos(q), 0.5 - 0.5 * sin(q)
            self.flipper(out, P, s, (0.080 + 0.010 * open_, -0.520 - 0.034 * k * big, 0.150 - 0.034 * sin(q) * big), point=146 + 32 * k * big, out_=6 + 12 * open_, curl=-20 * sin(q) * big, pole=(1.0 * s, 0.7, -0.1))

    def backstroke(self, u):
        """On its back, head first, kicking: how it moves about when it's in no hurry. The head up, to see where it has been."""
        out = {}
        a = lambda d: sin(u - d)  # noqa: E731
        P = self.lie(out, u, {"pelvis": (-3, 2.5 * a(0.3), 3 * a(0.2)), "loin": (-1, 1.5 * a(0.2), 2 * a(0.2)), "chest": (1, -1.5 * a(0), 0), "neck": (4, 0, 0), "nape": (6, 0, 0), "head": (8, 0, 0)}, beats=2, bob=0.003)
        for s in (-1, 1):
            self.paw(out, P, s, self.PAWS, point=24, out_=-48, curl=30)
        self.kick(out, P, u)
        self.tail(out, P, [AFLOAT[i] - 5 + 2 * sin(2 * u - 0.1 * i) for i in range(TAILS)], side=[5 * a(0.3 + 0.08 * i) for i in range(TAILS)], roll=180, floor=None)
        self.eyes(out, 0)
        return out, P

    def ferry(self, u):
        """The same, slower, with her pup aboard."""
        out = {}
        a = lambda d: sin(u - d)  # noqa: E731
        P = self.lie(out, u, {"pelvis": (-3, 2 * a(0.3), 2 * a(0.2)), "loin": (-1, 1 * a(0.2), 0), "neck": (4, 0, 0), "nape": (8, 0, 0), "head": (12, 0, 0)}, beats=2, bob=0.003)
        self.held(out, P, u)
        out["young"] = rot(X, 9 + 1.0 * sin(u * 2 + 0.3))
        out["youngHead"] = rot(X, 4 + 2 * sin(u * 2))
        self.kick(out, P, u, 0.8)
        self.tail(out, P, [AFLOAT[i] - 5 + 2 * sin(2 * u - 0.1 * i) for i in range(TAILS)], side=[5 * a(0.3 + 0.08 * i) for i in range(TAILS)], roll=180, floor=None)
        self.eyes(out, 0)
        return out, P

    def folded(self, out, P, s, row=0.0):
        """Forepaws held against its breast, as whenever it swims: they do no work."""
        self.paw(out, P, s, (0.052, 0.166 + 0.006 * row, 0.136), point=6, out_=-36, curl=4, pole=(1.0 * s, -0.7, 0.6))

    def cruise(self, u):
        """On its front, for getting somewhere: head and shoulders out, the back awash, both hind feet beating together."""
        out = {}
        w = lambda d: sin(u - d)  # noqa: E731
        self.spine(out, {"pelvis": -1 + 5 * w(0.30), "loin": 3 + 3 * w(0.20), "back": 6 + 1.5 * w(0.10), "chest": 8 - 1.0 * w(0.0), "neck": 19 - 1.0 * w(0.0), "nape": 24, "head": 2})
        P = self.bring(out, "chest", V["chest"], (0, V["chest"].y, -0.062 + 0.004 * sin(u + 0.1)))
        for s in (-1, 1):
            self.folded(out, P, s)
            self.oar(out, P, s, u - 0.42)
        self.tail(out, P, [2 - 7 * w(0.42 + 0.05 * i) for i in range(TAILS)], side=0.0, floor=None)
        self.eyes(out, 0)
        return out, P

    def oar(self, out, P, s, u, big=1.0):
        """A hind foot trailing sole up, beating up and down with the back like half of a whale's tail."""
        self.flipper(out, P, s, (0.072, -0.545, 0.160 + 0.034 * sin(u) * big), point=172 + 20 * cos(u) * big, out_=8 + 4 * cos(u), curl=16 * sin(u) * big, pole=(1.0 * s, 0.5, -0.4))

    def under(self, u):
        """Under water: forepaws in, a wave running down the back and out through the hind feet, spread like a fluke. z = 0 is its own middle."""
        out = {}
        long = WAVE * SWIM * SWIM_T
        top = lambda y: 0.008 + 0.052 * smooth(0.30, -0.80, y) ** 1.2  # noqa: E731
        z = lambda y: top(y) * sin(u + y / long)  # noqa: E731
        ys = [J[n][1] for n in SPINE] + [J["head"][1] + 0.14]
        lean = [math.degrees(math.atan2(z(b) - z(a), b - a)) for a, b in zip(ys, ys[1:])]
        self.spine(out, dict(zip(SPINE, lean)))
        P = Vector((0, 0, -J["pelvis"][2] + z(ys[0])))
        ys = np.linspace(J["tail"][1], J["tailTip"][1], TAILS + 1)
        self.tail(out, P, [math.degrees(math.atan2(z(b) - z(a), a - b)) for a, b in zip(ys, ys[1:])], floor=None)
        for s in (-1, 1):
            self.folded(out, P, s, sin(u))
            self.oar(out, P, s, u - 0.38, 1.1)
        self.eyes(out, 0)
        return out, P

    swim = under                                     # what the otter's own under() reads when it joins a plunge to it

    def rear(self, u):
        """Eight seconds stood up in the water to look: head and neck out, then up to the breast, paws hanging, a stare, and down again."""
        out = {}
        up = smooth(0.14, 0.24, u) - smooth(0.72, 0.86, u)
        yaw = holds(u, ((0.05, 14), (0.30, -10), (0.46, 24), (0.62, 0), (0.92, 0)), 0.05)
        tread = u * 8
        self.spine(out, {"pelvis": 60 + 14 * up, "loin": 64 + 14 * up, "back": 68 + 12 * up, "chest": 70 + 12 * up, "neck": (72 + 6 * up, yaw * 0.2, 0), "nape": (58 + 4 * up, yaw * 0.5, 0), "head": (3 + 2 * up, yaw, 0)})
        P = self.bring(out, "head", V["head"], (0, 0.10, 0.075 + 0.150 * up + 0.006 * sin(u * 4)))
        for s in (-1, 1):
            self.paw(out, P, s, (0.050, 0.200, 0.070), point=100 - 14 * up, out_=-20, curl=30)
            q = tread + (0.5 if s > 0 else 0)
            self.flipper(out, P, s, (0.085, -0.480 - 0.030 * cos(q), 0.110 - 0.024 * sin(q)), point=128 + 26 * cos(q), out_=18, curl=-14 * sin(q))
        self.tail(out, P, [-62 - 10 * up + 6 * sin(u * 4 - 0.1 * i) for i in range(TAILS)], side=[5 * sin(u * 4 - 0.08 * i) for i in range(TAILS)], floor=None)
        self.blink(out, u, 0.04, 0.45, 0.88)
        return out, P

    # ------------------------------------------------------------ from the one to the other, once
    def turnover(self, k, dip):
        """k 0: on its back as drift begins; 1: on its front as cruise begins. The head leads."""
        A, B_ = self.LYING, {"pelvis": -1 + 5 * sin(-0.30), "loin": 3 + 3 * sin(-0.20), "back": 6 + 1.5 * sin(-0.10), "chest": 8.0, "neck": 19.0, "nape": 24.0, "head": 2.0}
        out = {}
        spine = {}
        for n, late in zip(SPINE, (0.30, 0.26, 0.18, 0.12, 0.06, 0.03, 0.0)):
            r = smooth(late, 0.70 + late, k)
            spine[n] = (A[n][0] + (B_[n] - A[n][0]) * smooth(0.0, 0.75, k), 0, 180 * (1 - r))
        self.spine(out, spine)
        P = self.bring(out, "chest", V["chest"], (0, V["chest"].y, self.DEEP + (-0.062 + 0.004 * sin(0.1) - self.DEEP) * k - dip * math.sin(math.pi * k)))
        a, b = self.drift(0.0)[0], self.cruise(0.0)[0]
        for t in "RL":
            for n in ("scap", "hum", "fore", "hand", "fing", "fem", "tib", "foot", "toe"):
                out[n + t] = a.get(n + t, Quaternion()).slerp(b.get(n + t, Quaternion()), smooth(0.10, 0.90, k))
        ra = [AFLOAT[i] + 2.0 * sin(-0.1 * i) for i in range(TAILS)]
        rb = [2 - 7 * sin(-(0.42 + 0.05 * i)) for i in range(TAILS)]
        m = smooth(0.2, 1.0, k)
        o = dict(out)
        self.tail(o, P, [x + (y - x) * m for x, y in zip(ra, rb)], side=[6.0 * (i + 1) / TAILS * sin(-0.10 * i) * (1 - m) for i in range(TAILS)], roll=spine["pelvis"][2], floor=None)
        out.update({f"tail{i + 1}": o[f"tail{i + 1}"] for i in range(TAILS)})
        self.eyes(out, 0)
        return out, P

    def over(self, q):
        """From its back on to its front, to go."""
        return self.turnover(q, 0.020)

    def settle(self, q):
        """From its front on to its back again."""
        return self.turnover(1 - q, 0.020)

    def tipped(self, line, s, tilt):
        """As under() begins, its hips s along a line, the whole of it tipped nose up by tilt."""
        out, P = self.under(0.0)
        Q, hip = rot(X, tilt), line(s)
        at = hip - Q @ (V["pelvis"] + P)
        out = dict(out)
        out["pelvis"] = Q @ out["pelvis"]
        return out, hip - V["pelvis"], at

    def dive(self, q):
        """From swimming on its front: the back humps and rolls under after the head, and last the hind feet wave in the air."""
        a = self.cruise(0.0)
        z0 = a[1].z + J["pelvis"][2]
        line = Line(J["pelvis"][1], z0, ((-0.10, 2), (0.36, 14), (0.58, 26), (0.72, 12), (1.16, -68), (1.4, -68)))
        end = 2.05
        out, P = self.between(a, self.thread(line, end * (0.55 * q + 0.45 * q * q)), smooth(0.0, 0.30, q))
        for s in (-1, 1):
            self.folded(out, P, s)
            self.oar(out, P, s, -0.42, 1 - smooth(0.0, 0.5, q))
        out, P = self.between(a, (out, P), smooth(0.0, 0.20, q))
        tilt = math.degrees(math.atan2(line(end + 0.02).z - line(end - 0.02).z, line(end + 0.02).y - line(end - 0.02).y))
        last, Pl, at = self.tipped(line, end, tilt)
        ENDS["dive"] = {"on": round(at.y, 4), "up": round(at.z, 4), "down": round(-tilt, 2)}
        out, P = self.between((out, P), (last, Pl), smooth(0.76, 1.0, q))
        self.eyes(out, 0)
        return out, P

    def up(self, q):
        """Up from below with its catch held to its breast: the head breaks out, it rolls half over as it comes, and lies back to eat. Begins as under does, tipped; ends as eat begins."""
        tilt, deep = 58.0, 1.05
        c, s_ = math.cos(math.radians(tilt)), math.sin(math.radians(tilt))
        end, Pe = self.eat(0.0)
        # the hips go up along a slope, slowing, then the body falls back about them
        hip1 = V["pelvis"] + Pe
        hip0 = Vector((0, hip1.y - deep * c / s_ * 0.55, hip1.z - deep))
        straight = lambda s: Vector((0, hip0.y + c * s, hip0.z + s_ * s))  # noqa: E731
        first, Pf, at = self.tipped(straight, 0.0, tilt)
        STARTS["up"] = {"on": round(at.y, 4), "up": round(at.z, 4), "down": round(-tilt, 2)}
        rise = smooth(-0.35, 0.62, q)
        rise = (rise - smooth(-0.35, 0.62, 0.0)) / (1 - smooth(-0.35, 0.62, 0.0))
        fall = smooth(0.40, 0.92, q)
        up_ = {n: tilt + k * smooth(0.0, 0.4, q) for n, k in zip(SPINE, (4, 6, 8, 10, 6, -6, -34))}
        lie = {n: self.LYING[n][0] + {"chest": 3, "neck": 6, "nape": 10, "head": 1}.get(n, 0) for n in SPINE}
        out = {}
        spine = {}
        for n, late in zip(SPINE, (0.16, 0.13, 0.10, 0.06, 0.03, 0.01, 0.0)):
            r = smooth(0.12 + late, 0.66 + late, q)
            spine[n] = (up_[n] + (lie[n] - up_[n]) * fall, 0, 180 * r)
        self.spine(out, spine)
        hip = Vector((0, hip0.y + (hip1.y - hip0.y) * rise, hip0.z + (hip1.z - hip0.z) * rise - 0.40 * rise * (1 - smooth(0.42, 0.90, q))))        # (its hips stay deep till it lies back: only head and shoulders come out)
        P = hip - V["pelvis"]
        for s in (-1, 1):
            self.oar(out, P, s, -0.38 + 2.2 * q, 1.1 * (1 - smooth(0.3, 0.6, q)))
        self.table(out, P, 4 + 54 * smooth(0.60, 0.96, q))
        k = smooth(0.50, 0.95, q)
        for n in ("fem", "tib", "foot", "toe"):
            for w in "RL":
                out[n + w] = out.get(n + w, Quaternion()).slerp(end.get(n + w, Quaternion()), k)
        o = dict(out)
        ra = [-tilt] * TAILS
        rb = [AFLOAT[i] + 2.0 * sin(-0.1 * i) for i in range(TAILS)]
        self.tail(o, P, [x + (y - x) * fall for x, y in zip(ra, rb)], side=[6.0 * (i + 1) / TAILS * sin(-0.10 * i) * fall for i in range(TAILS)], roll=spine["pelvis"][2], floor=None)
        out.update({f"tail{i + 1}": o[f"tail{i + 1}"] for i in range(TAILS)})
        out, P = self.between((first, Pf), (out, P), smooth(0.0, 0.16, q))
        out, P = self.between((out, P), (end, Pe), smooth(0.84, 1.0, q))
        return out, P

    # ------------------------------------------------------------ the lot
    def clips(self):
        for n, s in (("drift", 9), ("rest", 12), ("doze", 11), ("groom", 8), ("scrub", 7), ("roll", 3.5), ("eat", 7), ("crack", 4.5), ("cradle", 10), ("fuss", 6), ("rear", 8),
                     ("backstroke", 1.1), ("ferry", 1.4), ("cruise", 0.9), ("under", SWIM_T)):
            yield n, round(s * FPS), getattr(self, n)
            if n == "crack":
                BLOWS[:] = [round(h * round(s * FPS) / FPS, 3) for h in self.HITS]
        for n, s in (("over", 1.2), ("settle", 1.4), ("dive", 1.7), ("up", 2.4)):
            yield n, round(s * FPS), self.once(getattr(self, n))


# for the game. The surface is at z = 0 in every clip but "under", which has its own middle there. waves: it is lifted by the mean height of the water at its head end and its
# tail end (long: metres ahead and behind) and tilted by the difference between them; across, the same (wide: to each side), but by only part of the slope (roll), as it keeps
# itself level. deep: how fast that dies away with depth, below. raft: how far apart they lie, middle to middle, and how far each may drift from its place.
WATER = {"water": 0.0, "waves": {"long": 0.45, "wide": 0.16, "roll": 0.6, "deep": 0.8}, "raft": {"apart": [1.6, 3.5], "drift": 0.4}, "murk": 5}
