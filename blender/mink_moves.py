"""How a mink moves: quick and in starts, never still for long; it bounds with its back in a hoop, pokes into every gap, stands up to look, and paddles with all four feet.

It is worked out at twice life size, in metres, and shrunk by SCALE as it is written out: at that size its legs, head and tail come out much as the river otter's do,
so the otter's way of posing (otter_moves.py) serves for it as it is. This file takes its own copy of that one and refits it with the measures below; the otter's own is
left alone. +X its right, +Y ahead, +Z up. Speeds in SPEEDS and GAITS are in the same big metres: times SCALE for life.
"""
import importlib.util
import math

from mathutils import Quaternion, Vector
import numpy as np

import bigfoot_moves as B
from bigfoot_moves import X, Z, cos, rot, sin, smooth

FPS = 60                                           # it is quick: a bound is over in a third of a second
SCALE = 0.5


def another(name, **fit):
    """A copy of another animal's file, all to ourselves, refitted: its functions then work with these measures instead of their own."""
    spec = importlib.util.find_spec(name)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    vars(m).update(fit)
    return m


# (how far along it, half its width there, half its height, how high the middle is), hair not counted: one tube from the tip of the tail into the head
SECT = [(-0.690, 0.004, 0.004, 0.092), (-0.640, 0.008, 0.008, 0.094), (-0.520, 0.0125, 0.0125, 0.101), (-0.400, 0.0155, 0.0155, 0.114), (-0.330, 0.021, 0.021, 0.126),
        (-0.285, 0.036, 0.037, 0.134), (-0.220, 0.053, 0.056, 0.141), (-0.130, 0.055, 0.059, 0.147), (-0.030, 0.051, 0.056, 0.150), (0.070, 0.049, 0.054, 0.151),
        (0.150, 0.051, 0.056, 0.152), (0.225, 0.046, 0.049, 0.159), (0.300, 0.040, 0.041, 0.169), (0.365, 0.038, 0.036, 0.175), (0.415, 0.028, 0.022, 0.172)]

J = {k: np.array(v, dtype=float) for k, v in {      # the right side; the left is its mirror
    "pelvis": (0, -0.232, 0.146), "loin": (0, -0.138, 0.155), "back": (0, -0.030, 0.158), "chest": (0, 0.078, 0.157), "neck": (0, 0.200, 0.161), "nape": (0, 0.292, 0.171),
    "head": (0, 0.375, 0.181), "jaw": (0, 0.417, 0.164),
    "scap": (0.022, 0.136, 0.184), "shoulder": (0.036, 0.180, 0.122), "elbow": (0.045, 0.106, 0.097), "wrist": (0.041, 0.156, 0.026), "ballF": (0.042, 0.183, 0.0095), "tipF": (0.044, 0.214, 0.004),
    "hip": (0.034, -0.232, 0.130), "knee": (0.056, -0.150, 0.101), "ankle": (0.046, -0.238, 0.035), "ballH": (0.049, -0.180, 0.0105), "tipH": (0.053, -0.132, 0.004),
    "tail": (0, -0.290, 0.134), "tailTip": (0, -0.690, 0.092), "fish": (0, 0.330, 0.014),
}.items()}
V = {k: Vector(v) for k, v in J.items()}
TAILS = 6
EYE, LOOK = np.array((0.0238, 0.0800, 0.0125)), np.array((0.78, 0.56, 0.28)) / 1.0003       # the right eye, from the head's joint (in the head's own axes), and where it looks
NOD = -6
SHUT = 112

# v: m/s; T: s a stride; on: when each foot lands (hind left, fore left, hind right, fore right); down: the part it stays down (hind, fore)
BOUND = dict(v=3.0, T=0.35, on=(0.0, 0.60, 0.03, 0.68), down=(0.27, 0.22), lift=(0.050, 0.066), ahead=(0.026, -0.006), wide=(-0.004, -0.010), z=lambda u: 0.030 + 0.036 * cos(u - 0.36),
             pitch=lambda u: 11 * cos(u - 0.27), arch=lambda u: 19 - 31 * cos(u - 0.36), sway=0, neck=(14, 12), head=lambda u: -4 + 4 * cos(u - 0.4), tail=(4, 8, 12, 14, 12, 8), wave=13, off=(62, 54))
GAITS = {
    # one foot after another, back in a low hump, nose down and going from side to side (gait() sees to that)
    "walk": dict(v=0.76, T=0.50, on=(0.0, 0.22, 0.5, 0.72), down=(0.62, 0.60), lift=(0.020, 0.028), ahead=(0.012, 0.000), wide=(-0.002, -0.008), z=lambda u: 0.000 + 0.004 * cos(2 * u - 0.1),
                 pitch=lambda u: 1.6 * cos(2 * u), arch=lambda u: 17 + 2 * sin(2 * u), sway=6, neck=(6, 2), head=lambda u: -16 + 2 * cos(2 * u - 0.1), tail=(-14, -18, -10, 0, 8, 10), wave=4, off=(38, 42)),
    # its way of getting anywhere: the forefeet touch and are gone, the hind feet come down in their prints, and off it goes again with its back folded in a hoop
    "bound": BOUND,
    # the same with a catch held up clear of the ground, shorter and stiffer
    "carry": {**BOUND, "v": 2.4, "T": 0.35, "lift": (0.042, 0.056), "z": lambda u: 0.026 + 0.028 * cos(u - 0.36), "arch": lambda u: 17 - 25 * cos(u - 0.36), "pitch": lambda u: 8 * cos(u - 0.27),
              "neck": (26, 26), "head": lambda u: 2 + 3 * cos(u - 0.4)},
    # flat out for a hole or the water
    "run": dict(v=5.2, T=0.30, on=(0.0, 0.56, 0.03, 0.63), down=(0.19, 0.16), lift=(0.050, 0.070), ahead=(0.026, -0.016), wide=(-0.004, -0.010), z=lambda u: 0.016 + 0.030 * cos(u - 0.35),
                pitch=lambda u: 11 * cos(u - 0.27), arch=lambda u: 13 - 32 * cos(u - 0.35), sway=0, neck=(6, 4), head=lambda u: 0 + 4 * cos(u - 0.4), tail=(8, 10, 10, 10, 8, 6), wave=10, off=(62, 55)),
    # through a gap between rocks: flat to the ground, the body going round the corners like a snake
    "slip": dict(v=1.0, T=0.50, on=(0.0, 0.24, 0.5, 0.74), down=(0.62, 0.60), lift=(0.014, 0.016), ahead=(0.018, 0.006), wide=(0.014, 0.008), z=lambda u: -0.022 + 0.003 * cos(2 * u),
                 pitch=lambda u: 1.0 * cos(2 * u), arch=lambda u: 1.5 * sin(2 * u), sway=14, neck=(1, 1), head=lambda u: 1.0 + 1 * cos(2 * u), tail=(-6, -4, 0, 2, 4, 4), wave=1, off=(30, 32)),
}
SWIM, SWIM_T, PADDLE_T = 1.2, 0.45, 0.45           # m/s under water; s for one round of its feet, under it and on top
SPEEDS = {**{n: g["v"] for n, g in GAITS.items()}, "paddle": 1.0, "swim": SWIM}
AFLOAT = ("paddle", "float", "dive", "swim")        # z = 0 is the surface in these (in swim, its own middle)
ONCE = ("shake", "enter", "out", "dive")
BANK = 0.14                                        # m the bank stands above the water it climbs out of

O = another("otter_moves", FPS=FPS, SECT=SECT, J=J, V=V, TAILS=TAILS, EYE=EYE, LOOK=LOOK, NOD=NOD, SHUT=SHUT, GAITS=GAITS, SPEEDS=SPEEDS, BANK=BANK)
SPINE, ENDS, FORE, HIND = O.SPINE, O.ENDS, O.FORE, O.HIND
along, skeleton, lid_turn, put, holds, pulse, Line = O.along, O.skeleton, O.lid_turn, O.put, O.holds, O.pulse, O.Line
FLUFF = 0.012                                      # m the hair of its tail keeps it off the ground


def rig(parents, heads, tails):
    ob = B.rig(parents, heads, tails)
    ob.data.name = "mink"
    return ob


def animate(ob, poser):
    B.FPS = FPS
    return B.animate(ob, poser)


class Poser(O.Poser):
    LOW = (-24, -26, -14, -2, 6, 8)                  # the tail let down to the ground and along it
    STAND = Vector((0, 0.0, -0.002))
    PLANT = dict(hind=(0.022, -0.014), fore=(-0.010, 0.014))

    def __init__(self):
        super().__init__()
        self.low = False
        self.skin = [(b, v) for b, v in self.skin if b != "head"]
        self.skin += [("head", V["head"] + rot(X, NOD) @ Vector(p)) for p in ((0, 0.03, -0.036), (0, 0.105, -0.031), (0.036, 0.04, -0.015), (-0.036, 0.04, -0.015), (0, 0.03, 0.032), (0, 0.13, 0))]

    def tail(self, out, P, lift, side=0.0, roll=0.0, floor=0.0):
        super().tail(out, P, lift, side, roll, None if floor is None else floor + FLUFF)

    def leg(self, out, P, s, w, *a, pole=None, **k):
        """As the otter's, but in a crouch (self.low) with elbows and knees out to the sides, not down through the ground."""
        if self.low and pole is None:
            pole = (1.1 * s, -0.8, 0.45) if w == "F" else (0.5 * s, 0.9, 0.15)
        super().leg(out, P, s, w, *a, pole=pole, **k)

    # ------------------------------------------------------------ on land
    def stood(self, u=0.0, **more):
        """How it stands, as angles: other clips begin and end here. The back in its hump, the neck carried low ahead."""
        br = sin(u * 5)
        A = {"pelvis": 20.0, "loin": 12 + 0.5 * br, "back": -5 + 0.4 * br, "chest": -16.0, "neck": 12.0, "nape": 24.0, "head": 0.0}
        return {n: (A[n] + more.get(n, (0, 0, 0))[0], more.get(n, (0, 0, 0))[1], more.get(n, (0, 0, 0))[2]) for n in SPINE}

    def stand(self, u):
        """Six seconds on all fours, sniffing: quick turns of the head, the nose up and down, never long the same way."""
        out = {}
        yaw = holds(u, ((0.08, 30), (0.24, 12), (0.36, -26), (0.52, -40), (0.64, 8), (0.90, 0)), 0.035)
        up = holds(u, ((0.08, 10), (0.24, -14), (0.36, 4), (0.52, 12), (0.64, -10), (0.90, 0)), 0.035)
        sniff = 2.0 * sin(u * 30) * (smooth(0.26, 0.29, u) - smooth(0.33, 0.36, u) + smooth(0.67, 0.70, u) - smooth(0.84, 0.89, u))
        P = self.STAND + Vector((0, 0.004 * sin(u), 0.0012 * sin(u * 5)))
        self.spine(out, self.stood(u, neck=(up * 0.7, yaw * 0.35, 0), nape=(up, yaw * 0.7, 0), head=(up * 0.8 + sniff, yaw, yaw * 0.10)))
        self.four(out, P, **self.PLANT)
        self.tail(out, P, self.LOW, side=14 * sin(u))
        self.blink(out, u, 0.075, 0.51, 0.89)
        return out, P

    def alert(self, u):
        """Five seconds stock still with the neck run up and the head level, but for two quick looks."""
        out, br = {}, sin(u * 5)
        yaw = holds(u, ((0.22, 34), (0.50, -30), (0.80, 0)), 0.035)
        P = self.STAND + Vector((0, 0.010, -0.040))
        self.spine(out, {"pelvis": 9, "loin": 9, "back": 10 + 0.5 * br, "chest": 19 + 0.5 * br, "neck": (58, yaw * 0.25, 0), "nape": (66, yaw * 0.6, 0), "head": (4, yaw, 0)})
        self.four(out, P, **self.PLANT)
        self.tail(out, P, self.LOW, side=5 * sin(u))
        self.blink(out, u, 0.21, 0.64)
        return out, P

    def sit(self, u):
        """Six seconds bolt upright on its haunches, slim as a post, paws hung on its chest, looking over the rocks."""
        out, br = {}, sin(u * 5)
        yaw = holds(u, ((0.12, -42), (0.34, 36), (0.62, 10), (0.86, 0)), 0.04)
        lean = 2.0 * sin(u) + holds(u, ((0.12, 3), (0.34, 0), (0.62, 4), (0.86, 0)), 0.06)
        self.spine(out, {"pelvis": 62, "loin": 72 + 0.5 * lean, "back": 79 + 0.5 * br + lean, "chest": 84 + 0.5 * br + lean, "neck": (84 + lean, yaw * 0.2, 0), "nape": (68, yaw * 0.5, 0), "head": (2, yaw, 0)})
        P = self.bring(out, "pelvis", V["pelvis"], (0, -0.216, 0.092))
        for s in (-1, 1):
            self.leg(out, P, s, "H", (0.012, 0.040, 0), yaw=14, pole=(0.8 * s, 1, 0.7))
            self.limb(out, P, s, "F", (-0.012, 0.010 + 0.002 * sin(u * 4), 0.016), point=118, out_=-12, curl=20)
        self.tail(out, P, (-10, -4, 2, 6, 8, 8), side=8 * sin(u))
        self.blink(out, u, 0.115, 0.50, 0.85)
        return out, P

    def forage(self, u):
        """Seven seconds of poking about under stones: nose down into one gap and then the next, a forepaw reaching in after it, and up for a quick look round."""
        out = {}
        up = pulse(u, 0.50, 0.050) + pulse(u, 0.0, 0.040) + pulse(u, 1.0, 0.040)                        # head up, to look about
        side = holds(u, ((0.02, -1.0), (0.52, 1.0)), 0.07)                                              # into the gap on its left, then on its right
        dip = 1 - min(up, 1)
        poke = dip * (0.5 - 0.5 * cos(u * 8))
        dig = (smooth(0.20, 0.24, u) - smooth(0.38, 0.42, u)) + (smooth(0.68, 0.72, u) - smooth(0.86, 0.90, u))
        yaw = side * 26 * dip
        self.spine(out, {"pelvis": 22 + 3 * dip, "loin": (12 + 2 * dip, yaw * 0.10, 0), "back": (-8 - 8 * dip, yaw * 0.2, 0), "chest": (-18 - 12 * dip, yaw * 0.4, 0), "neck": (2 - 16 * dip - 4 * poke + 22 * up, yaw * 0.8, 0),
                         "nape": (20 - 32 * dip + 4 * poke + 14 * up, yaw * 1.2, 0), "head": (-2 - 40 * dip + 8 * poke, yaw * 1.5 + 5 * dip * sin(u * 9), 22 * side * dip)})
        P = self.STAND + Vector((0, 0.012 * dip + 0.008 * poke, -0.010 * dip))
        self.low = True
        self.four(out, P, **self.PLANT)
        for s in (-1, 1):                                                                               # the paw on that side goes in after it
            k = dig * (0.5 + 0.5 * s * side)
            if k > 0:
                r = sin(u * 28)
                self.leg(out, P, s, "F", (0.004 + 0.014 * k, self.PLANT["fore"][s > 0] + k * (0.050 + 0.020 * r), k * (0.014 + 0.012 * cos(u * 28))), heel=18 * k, yaw=8 + 14 * k)
        self.low = False
        self.tail(out, P, [a + 5 * poke for a in self.LOW], side=[-side * 5 * (i + 1) * dip for i in range(TAILS)])
        self.blink(out, u, 0.035, 0.535)
        return out, P

    def groom(self, u):
        """Five seconds sat back washing its face: both forepaws over the muzzle and down, quickly, then a lick at them."""
        out = {}
        lick = smooth(0.44, 0.50, u) - smooth(0.68, 0.74, u)
        rub = 1 - lick
        a = u * 14
        side = holds(u, ((0.0, 1.0), (0.24, -1.0), (0.76, 1.0)), 0.05)
        down = 0.5 - 0.5 * cos(a)                                                                       # 0 with the paws up by the eyes, 1 at the end of the nose
        self.spine(out, {"pelvis": 66, "loin": 63, "back": 48, "chest": 28, "neck": (4 - 6 * lick, 4 * side * rub, 0), "nape": (-28 - 8 * lick, 8 * side * rub, 0),
                         "head": (-70 - 6 * lick + 7 * rub * (0.5 - down) + 2.0 * lick * sin(u * 30), 10 * side * rub, 14 * side * rub)})
        P = self.bring(out, "pelvis", V["pelvis"], (0, -0.216, 0.084))
        p, q = self.where(out, P, "head")
        c, Qc = self.where(out, P, "chest")
        for s in (-1, 1):
            self.leg(out, P, s, "H", (0.014, 0.046, 0), yaw=16, pole=(0.8 * s, 1, 0.7))
            face = p + q @ (rot(X, NOD) @ Vector((0.031 * s, 0.046 + 0.040 * down * rub + 0.034 * lick, -0.030 - 0.016 * lick - 0.006 * down)))
            at = Qc.inverted() @ (face - c) + V["chest"] - self.own("wrist", s)
            self.limb(out, P, s, "F", (at.x * s, at.y, at.z), point=-8 + 30 * down * rub + 10 * lick, out_=-34, curl=14, pole=(1.0 * s, -0.5, -0.5))
        out["jaw"] = rot(X, -(5 + 5 * sin(u * 30)) * lick)
        self.tail(out, P, (-10, -4, 2, 6, 8, 8), side=[-14 - 5 * i for i in range(TAILS)])
        self.eyes(out, 0.75 * rub * (1 - down) + 0.35)
        return out, P

    def shake(self, q):
        """A second, played once: the water flung off, a twist that starts at the head and runs out at the tail."""
        out, T, hz, r = {}, 1.1, 8.0, {}
        for n, big, late in zip(SPINE, (18, 26, 32, 36, 42, 48, 52), (0.20, 0.16, 0.13, 0.10, 0.05, 0.02, 0.0)):
            on = smooth(0.06 + late * 0.7, 0.20 + late * 0.7, q) * (1 - smooth(0.62 + late, 0.76 + late, q))
            r[n] = big * on * sin(q * T * hz - late * 2.0)
        low = smooth(0.0, 0.10, q) - smooth(0.82, 1.0, q)
        self.spine(out, self.stood(0, **{n: ((-12 if n in ("neck", "nape") else -8 if n == "head" else 0) * low, 0, r[n]) for n in SPINE}))
        P = self.STAND + Vector((0, 0, -0.012 * low))
        for s in (-1, 1):
            self.leg(out, P, s, "H", (0.010 * low, self.PLANT["hind"][s > 0], 0), heel=4, yaw=10)
            self.leg(out, P, s, "F", (0.006 * low, self.PLANT["fore"][s > 0], 0), yaw=8)
        on = smooth(0.24, 0.40, q) * (1 - smooth(0.84, 0.97, q))
        self.tail(out, P, [a + 14 * low for a in self.LOW], side=[(9 + 5 * i) * on * sin(q * T * hz - 0.5 - 0.07 * i) for i in range(TAILS)])
        self.eyes(out, low)
        return out, P

    CROUCH, HUNCH = {"pelvis": 12, "loin": 6, "back": -6, "chest": -14}, Vector((0, 0, -0.022))         # how it lies over what it eats

    def eat(self, u):
        """Five seconds crouched over a gunnel, pinned under its forepaws: gnawed with the side of the mouth, a pull, then the other side."""
        out = {}
        side = holds(u, ((0.30, -1.0), (0.80, 1.0)), 0.06)
        tug = pulse(u, 0.25, 0.030) + pulse(u, 0.29, 0.020) * 0.4 + pulse(u, 0.75, 0.030) + pulse(u, 0.79, 0.020) * 0.4
        chew = 0.5 - 0.5 * cos(u * 22)
        self.spine(out, {**self.CROUCH, "neck": (-7 + 9 * tug, 3 * side, 0), "nape": (-17 + 11 * tug, 6 * side, 0), "head": (-34 + 12 * tug + 2.0 * chew, 9 * side, -24 * side)})
        P = self.HUNCH
        m = self.point(out, P, "head", V["head"] + rot(X, NOD) @ Vector((0, 0.108, -0.026)))
        d = m - self.where(out, P, "fish")[0]                                                             # its head stays in the mouth, whatever that does
        out["fish"] = self.where(out, P, "chest")[1].inverted() @ rot(Z, math.degrees(math.atan2(-d.x, d.y))) @ rot(X, math.degrees(math.atan2(d.z, math.hypot(d.x, d.y))))
        for s in (-1, 1):
            self.leg(out, P, s, "F", (-0.012, 0.062 + 0.012 * s, 0.010), heel=6, yaw=-16, toes=-8, pole=(1.1 * s, -0.8, 0.45))
            self.leg(out, P, s, "H", (0.010, 0.026 + 0.014 * s, 0), heel=4, yaw=16)
        out["jaw"] = rot(X, -5 - 16 * chew * (1 - min(tug, 1)))
        if u in (0, 0.25):                                                                              # (to see that mouth and fish meet)
            print("eating: from the paws to the mouth is", round(d.length, 3))
        self.tail(out, P, self.LOW, side=16 * sin(u))
        self.eyes(out, 0.35 * chew * (1 - min(tug, 1)) + pulse(u, 0.5, 0.012))
        return out, P

    # ------------------------------------------------------------ going somewhere on foot
    def gait(self, u, g):
        self.low = g is GAITS["slip"]
        out, P = super().gait(u, g)
        self.low = False
        if g is GAITS["walk"]:                                                                          # the nose casting about as it goes
            out["nape"] = rot(Z, 7 * sin(u)) @ out["nape"]
            out["head"] = rot(Z, 7 * sin(u - 0.06)) @ out["head"]
        if g is GAITS["carry"]:
            out["jaw"] = rot(X, -13)
        return out, P

    # ------------------------------------------------------------ in the water; z = 0 is the surface
    def row(self, out, P, s, f, h, wide=0.0):
        """The strokes: each foot back with its toes spread, forward again folded. f, h: how far on fore and hind are."""
        self.limb(out, P, s, "F", (0.004 + wide, 0.022 + 0.046 * cos(f), 0.022 + 0.024 * sin(-f)), point=66 - 48 * cos(f - 0.12), curl=8 - 24 * sin(f), pole=(0.8 * s, -1, 0.4))
        self.limb(out, P, s, "H", (0.004 + wide, -0.026 + 0.054 * cos(h), 0.026 + 0.024 * sin(-h)), point=108 - 52 * cos(h - 0.12), curl=10 - 28 * sin(h), pole=(0.8 * s, 1, 0.1))

    def paddle(self, u):
        """Along the surface, all four feet going in turn, the head up, the back awash and the tail trailing on the water."""
        out = {}
        a = lambda d: sin(u - d)  # noqa: E731
        self.spine(out, {"pelvis": (0, 5.0 * a(0.3), 0), "loin": (2, 3.0 * a(0.2), 0), "back": (3, -2.0 * a(0.1), 0), "chest": (5, -4.0 * a(0), 0), "neck": (16, -1.5 * a(0), 0), "nape": (20, 0, 0), "head": (2, 0, 0)})
        P = self.bring(out, "head", V["head"], (0, V["head"].y, 0.050 + 0.003 * sin(2 * u)))
        for s in (-1, 1):
            q = u + (0.5 if s > 0 else 0)
            self.row(out, P, s, q, q + 0.5)
        self.tail(out, P, [2 + 3 * sin(2 * u - 0.12 * i) for i in range(TAILS)], side=[9 * a(0.40 + 0.11 * i) for i in range(TAILS)], floor=None)
        self.eyes(out, 0)
        return out, P

    def float(self, u):
        """Six seconds in one place, treading water, the head turning; once it lifts itself to see better."""
        out = {}
        up = smooth(0.34, 0.42, u) - smooth(0.64, 0.74, u)
        yaw = holds(u, ((0.06, 28), (0.24, 0), (0.44, -36), (0.58, 28), (0.80, 0)), 0.05)
        slow = sin(u * 3)
        self.spine(out, {"pelvis": 26 + 20 * up + 2 * slow, "loin": 26 + 22 * up, "back": 27 + 28 * up, "chest": 32 + 32 * up, "neck": (50 + 22 * up, yaw * 0.25, 0), "nape": (50 + 14 * up, yaw * 0.55, 0), "head": (4, yaw, 0)})
        P = self.bring(out, "head", V["head"], (0, 0.26, 0.054 + 0.062 * up + 0.006 * sin(u * 3 + 0.1)))
        for s in (-1, 1):
            q = u * 10 + (0.5 if s > 0 else 0)
            self.limb(out, P, s, "F", (0.006, 0.022 + 0.024 * cos(q), 0.016 + 0.016 * sin(q)), point=66 - 28 * cos(q - 0.1), curl=10, pole=(0.9 * s, -1, 0.2))
            self.limb(out, P, s, "H", (0.010, -0.004 - 0.040 * cos(q), 0.014 - 0.020 * sin(q)), point=70 + 36 * cos(q - 0.1), curl=6 + 18 * sin(q), out_=8, pole=(0.9 * s, 1, 0.2))
        self.tail(out, P, [-20 - 12 * up + 5 * i + 6 * sin(u * 3 - 0.1 * i) for i in range(TAILS)], side=[11 * sin(u * 3 + 0.2 - 0.09 * i) for i in range(TAILS)], floor=None)
        self.blink(out, u, 0.05, 0.43, 0.79)
        return out, P

    def swim(self, u):
        """Under water: still by its feet, all four in turn, with only a slight wave down the back; an otter does it with the wave alone."""
        out = {}
        long = 0.95
        top = lambda y: 0.005 + 0.024 * smooth(0.25, -0.70, y) ** 1.2  # noqa: E731
        z = lambda y: top(y) * sin(2 * u + y / long)  # noqa: E731
        ys = [J[n][1] for n in SPINE] + [J["head"][1] + 0.12]
        lean = [math.degrees(math.atan2(z(b) - z(a), b - a)) for a, b in zip(ys, ys[1:])]
        w = lambda d: sin(u - d)  # noqa: E731
        yaws = (4.0 * w(0.3), 2.5 * w(0.2), -1.5 * w(0.1), -3.5 * w(0), -1.0 * w(0), 0.0, 0.0)
        self.spine(out, {n: (a, b, 0) for n, a, b in zip(SPINE, lean, yaws)})
        P = Vector((0, 0, -J["pelvis"][2] + z(ys[0])))
        ys = np.linspace(J["tail"][1], J["tailTip"][1], TAILS + 1)
        self.tail(out, P, [math.degrees(math.atan2(z(b) - z(a), a - b)) for a, b in zip(ys, ys[1:])], side=[8 * w(0.40 + 0.11 * i) for i in range(TAILS)], floor=None)
        for s in (-1, 1):
            q = u + (0.5 if s > 0 else 0)
            self.row(out, P, s, q, q + 0.5, 0.006)
        self.eyes(out, 0)
        return out, P

    # ------------------------------------------------------------ the lot
    def clips(self):
        for n, s in (("stand", 6), ("alert", 5), ("sit", 6), ("forage", 7), ("groom", 5), ("eat", 5)):
            yield n, s * FPS, getattr(self, n)
        yield "shake", round(1.1 * FPS), self.once(self.shake)
        for n, g in GAITS.items():
            yield n, round(g["T"] * FPS), lambda u, g=g: self.gait(u, g)
        yield "enter", round(0.8 * FPS), self.once(self.enter)
        yield "paddle", round(PADDLE_T * FPS), self.paddle
        yield "float", 6 * FPS, self.float
        yield "dive", round(0.9 * FPS), self.once(self.dive)
        yield "swim", round(SWIM_T * FPS), self.swim
        yield "out", round(1.1 * FPS), self.once(self.out)


def laid(at):
    """Where the bone of its catch must be, as the animal stands, to be at `at` when it crouches to eat: the chest carries it."""
    p, out = Poser(), {}
    p.spine(out, {**dict.fromkeys(SPINE, 0), **Poser.CROUCH})
    c, q = p.where(out, Poser.HUNCH, "chest")
    return np.array(q.inverted() @ (Vector(at) - c) + V["chest"])


J["fish"] = laid(J["fish"])
V["fish"] = Vector(J["fish"])
