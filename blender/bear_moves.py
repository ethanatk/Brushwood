"""How the brown bear moves: flat-footed and rolling, worked out from where the paws must be.

A pose is a set of numbers (HOLD has them all, standing at ease), and a movement says what they are at each moment; pose_of() turns them into a skeleton. So two movements
that begin and end with the same numbers join exactly. Angles are about the animal's own axes as it stands in bear.py: +X its right, +Y ahead, +Z up. Turning about +X
lifts what points ahead, and swings what hangs down forward.

What makes it a bear's: hind feet set down flat, heel and all; both legs of a side going nearly together, so that the whole body rolls from side to side; forepaws turned
in and swung round in an arc from the wrist; the head carried low and swinging; and a loose skin of fur and fat (the bones hump, belly and rump) that arrives after the rest.
There is no trot: a bear goes from a walk to a quick, running walk and then to a lope (Shine et al. 2015).

Slopes are in the clips, as with the mountain goat: "climb", "descend", "acrossL" and "acrossR" and the stands that go with them are played with the root upright.
"""
import math

from mathutils import Quaternion, Vector
import numpy as np

import bigfoot_moves as B
from bigfoot_moves import X, Y, Z, cos, rot, sin, smooth
from goat_moves import pose, track  # noqa: F401  (pose: for bear.py's pictures)

FPS = B.FPS = 60
TIPPED = 27                                                 # degrees the face slopes down as it stands in bear.py
J = {k: np.array(v, dtype=float) for k, v in {              # the right side; the left is its mirror
    "pelvis": (0, -0.480, 0.900), "loin": (0, -0.180, 0.915), "chest": (0, 0.140, 0.900),
    "neck1": (0, 0.500, 0.900), "neck2": (0, 0.660, 0.930), "neck3": (0, 0.790, 0.962), "head": (0, 0.900, 0.990), "jaw": (0, 0.975, 0.905),
    "tail": (0, -0.790, 0.900), "tailTip": (0, -0.870, 0.810),
    "hump": (0, 0.330, 0.860), "humpTop": (0, 0.330, 1.200), "belly": (0, -0.080, 0.900), "bellyLow": (0, -0.080, 0.540), "rump": (0, -0.480, 0.860), "rumpEnd": (0, -0.790, 0.860),
    "scap": (0.095, 0.360, 1.080), "shoulder": (0.165, 0.570, 0.770), "elbow": (0.195, 0.365, 0.550), "wrist": (0.182, 0.425, 0.150),
    "ballF": (0.178, 0.505, 0.038), "toeF": (0.176, 0.580, 0.022), "clawF": (0.176, 0.655, 0.004),
    "hip": (0.145, -0.480, 0.830), "knee": (0.195, -0.275, 0.470), "ankle": (0.170, -0.505, 0.115), "heel": (0.166, -0.575, 0.030),
    "ballH": (0.172, -0.360, 0.034), "toeH": (0.174, -0.280, 0.020), "clawH": (0.174, -0.235, 0.004),
}.items()}
V = {k: Vector(v) for k, v in J.items()}
FORE = [("scap", "scap", "shoulder"), ("hum", "shoulder", "elbow"), ("fore", "elbow", "wrist"), ("pawF", "wrist", "ballF"), ("toesF", "ballF", "toeF")]
HIND = [("fem", "hip", "knee"), ("tib", "knee", "ankle"), ("pawH", "ankle", "ballH"), ("toesH", "ballH", "toeH")]
MID = Vector((0, -0.05, 0.90))                              # the middle of the trunk: it tips and turns about this
NOSE = rot(X, -TIPPED) @ Vector((0, 0.415, -0.020))         # from the poll
FEET = ("FR", "FL", "HR", "HL")


def skeleton():
    heads, tails, parents = {}, {}, {}

    def bone(n, a, b, parent):
        heads[n], tails[n], parents[n] = tuple(a), tuple(b), parent
    bone("root", (0, 0, 0), (0, 0.4, 0), None)
    bone("pelvis", J["pelvis"], J["loin"], "root")
    bone("loin", J["loin"], J["chest"], "pelvis")
    bone("chest", J["chest"], J["neck1"], "loin")
    bone("neck1", J["neck1"], J["neck2"], "chest")
    bone("neck2", J["neck2"], J["neck3"], "neck1")
    bone("neck3", J["neck3"], J["head"], "neck2")
    bone("head", J["head"], J["head"] + (0, 0.27, -0.14), "neck3")
    bone("jaw", J["jaw"], J["jaw"] + (0, 0.18, -0.10), "head")
    bone("tail", J["tail"], J["tailTip"], "pelvis")
    bone("hump", J["hump"], J["humpTop"], "chest")
    bone("belly", J["belly"], J["bellyLow"], "loin")
    bone("rump", J["rump"], J["rumpEnd"], "pelvis")
    for s, t in ((1, "R"), (-1, "L")):
        m = np.array((s, 1, 1))
        root = J["head"] + np.array((0.110 * s, 0.035, 0.085))
        bone("ear" + t, root, root + np.array((0.05 * s, -0.01, 0.09)), "head")
        for chain, top in ((FORE, "chest"), (HIND, "pelvis")):
            for n, a, b in chain:
                bone(n + t, J[a] * m, J[b] * m, top)
                top = n + t
    return heads, tails, parents


def rig(parents, heads, tails):
    ob = B.rig(parents, heads, tails)
    ob.data.name = "bear"
    return ob


# ---------------------------------------------------------------- how he stands, and what each number of a pose is

# trunk: x, y, z how far it's moved; pitch up ahead, arch rounded up, bend curled to his left, roll, yaw. neck: its lean, 0 as sculpted, whatever the trunk does; curve: more toward
# the head; look: how far the head keeps from tipping with it; nod, turn, tilt, jaw. Each foot: x outward, y ahead, z up, p pitched (below 0 up on its toes, about the ball; above, toes up),
# w toes turned in, c toes curled. Forefeet: g how far the leg is free of the ground, and then h, e, q the turns of upper arm, forearm and paw, o held outward. Hind: s knees apart.
HOLD = {"x": 0, "y": 0, "z": -0.022, "pitch": 0, "arch": 0, "bend": 0, "roll": 0, "yaw": 0,
        "neck": -13, "curve": -3, "look": 0.55, "nod": 0, "turn": 0, "tilt": 0, "jaw": 0, "swivel": 0, "ears": 0, "tail": 0, "grade": 0, "side": 0,
        **{n + k: 0.0 for n in FEET for k in "xzpc"}, **{n + "w": 13.0 if n[0] == "F" else 2.0 for n in FEET}, "FRy": 0.050, "FLy": -0.030, "HRy": -0.060, "HLy": 0.050,
        **{n + k: 0.0 for n in ("FR", "FL") for k in "ghequo"}, "HRs": 0.0, "HLs": 0.0}
# up on his hind legs to see and smell better: paws hanging before his chest
UP = {**HOLD, "y": -0.310, "z": 0.385, "pitch": 77, "arch": -9, "neck": 44, "curve": 0, "look": 0.92, "nod": 2,
      "FRg": 1, "FLg": 1, "FRh": -58, "FLh": -53, "FRe": 12, "FLe": 8, "FRq": -34, "FLq": -40, "FRo": -4, "FLo": -4, "HRs": 7, "HLs": 7, "HRw": -7, "HLw": -7}
SAT = {**HOLD, "y": -0.170, "z": -0.212, "pitch": 29, "arch": 14, "neck": 8, "curve": 2, "look": 0.75, "nod": -2,
       "HRy": 0.420, "HLy": 0.400, "HRx": 0.090, "HLx": 0.090, "HRp": 26, "HLp": 26, "HRw": -14, "HLw": -14, "HRs": 24, "HLs": 24, "FRy": 0.020, "FLy": -0.030}
BEDDED = {**HOLD, "y": 0.0, "z": -0.512, "pitch": 6, "arch": 5, "neck": -30, "curve": -4, "look": 0.95, "nod": 0,
          "FRy": 0.400, "FLy": 0.340, "FRx": -0.030, "FLx": -0.020, "FRp": 40, "FLp": 40, "FRc": -40, "FLc": -40, "FRw": 16, "FLw": 22,
          "HRy": 0.470, "HLy": 0.430, "HRx": 0.190, "HLx": 0.190, "HRs": 55, "HLs": 55, "HRw": -20, "HLw": -20}

# v: speed along the ground, m/s; T: s for one stride; on: when each foot lands (0..1: hind left, fore left, hind right, fore right); down: the part of it each stays on the ground (hind, fore);
# off: how far a foot tips up onto its toes as it leaves; hang: how far a carried forepaw droops; arc: how far it swings in; ahead: how far forward the feet are set; track: how far in under him;
# sway, roll, yaw: of the whole body from side to side; swing: of the head; bob: its nodding; z, pitch, arch: how the body rises, tips and rounds its back through the stride
LEVEL = dict(grade=0, side=0, tilt=0, curve=-4, look=0.50, scap=13, arch=lambda u: 0, air=(1.0, 1.0), ears=0, ahead=(0.02, -0.01), track=(0.035, 0.030), arc=16, pin=13, arch0=0)
GAITS = {
    # both legs of a side nearly together, the hind foot coming down past where the forefoot stood; the weight rolled from side to side, the head low
    "walk": {**LEVEL, **dict(v=1.15, T=1.22, on=(0.0, 0.17, 0.5, 0.67), down=(0.64, 0.63), lift=(0.085, 0.105), off=(44, 50), hang=66, sink=0.042, sway=0.038, roll=4.2, yaw=4.0,
                             z=lambda u: 0.010 * cos(2 * (u - 0.32)), pitch=lambda u: 1.0 * cos(2 * (u - 0.12)), neck=-24, bob=3.2, swing=7, beat=2)},
    # the running walk: the same feet in the same order, quicker, with moments on two of them only
    "amble": {**LEVEL, **dict(v=2.30, T=0.80, on=(0.0, 0.19, 0.5, 0.69), down=(0.47, 0.46), lift=(0.120, 0.150), off=(52, 58), hang=78, sink=0.052, sway=0.026, roll=3.4, yaw=3.4,
                              z=lambda u: 0.016 * cos(2 * (u - 0.36)), pitch=lambda u: 1.4 * cos(2 * (u - 0.10)), neck=-19, bob=3.4, swing=4, beat=2, scap=16, air=(0.8, 0.8), ears=-8)},
    # a rolling canter, heavy in front: how he leaves
    "lope": {**LEVEL, **dict(v=4.2, T=0.62, on=(0.0, 0.34, 0.20, 0.52), down=(0.36, 0.35), lift=(0.150, 0.180), off=(58, 64), hang=88, sink=0.085, sway=0.010, roll=1.6, yaw=2.0,
                             z=lambda u: 0.034 * cos(u - 0.86), pitch=lambda u: 5.5 * cos(u - 0.24), arch=lambda u: 2 + 7 * cos(u - 0.94), neck=-12, bob=6.0, swing=0, beat=1, scap=20, air=(0.7, 0.55), ears=-22, ahead=(0.06, -0.03))},
    # and flat out, back bending and stretching, hind feet landing ahead of the fore
    "run": {**LEVEL, **dict(v=8.5, T=0.47, on=(0.0, 0.48, 0.10, 0.38), down=(0.225, 0.215), lift=(0.190, 0.210), off=(62, 66), hang=96, sink=0.166, sway=0, roll=0, yaw=1.6,
                            z=lambda u: 0.040 * cos(2 * (u - 0.36)) + 0.020 * cos(u - 0.80), pitch=lambda u: 8.0 * cos(u - 0.20), arch=lambda u: 3 + 13 * cos(u - 0.92), neck=-10, bob=7.5, swing=0, beat=1, scap=26,
                            air=(0.55, 0.30), ears=-40, ahead=(0.08, -0.08))},
    # up a slope, pushing from behind, and down one, haunches low
    "climb": {**LEVEL, **dict(grade=25, tilt=18, v=0.85, T=1.30, on=(0.0, 0.18, 0.5, 0.68), down=(0.68, 0.66), lift=(0.095, 0.120), off=(46, 40), hang=62, sink=0.098, sway=0.036, roll=4.0, yaw=4.4,
                              z=lambda u: 0.012 * cos(2 * (u - 0.34)), pitch=lambda u: 1.4 * cos(2 * (u - 0.20)), neck=-16, bob=3.6, swing=5, beat=2, ahead=(0.080, 0.000))},
    "descend": {**LEVEL, **dict(grade=-25, tilt=-16, v=0.80, T=1.30, on=(0.0, 0.20, 0.5, 0.70), down=(0.70, 0.69), lift=(0.085, 0.105), off=(34, 34), hang=56, sink=0.180, sway=0.040, roll=4.2, yaw=3.6,
                                z=lambda u: 0.010 * cos(2 * (u - 0.14)), pitch=lambda u: 1.2 * cos(2 * (u - 0.24)), neck=-30, bob=2.6, swing=6, beat=2, ahead=(0.040, -0.060))},
}
for t_, s_ in (("L", 1), ("R", -1)):                        # across one: the ground rises on his left, or his right
    GAITS["across" + t_] = {**GAITS["walk"], **dict(side=25 * s_, v=0.90, T=1.30, down=(0.68, 0.67), sink=0.105, track=(0.050, 0.045), sway=0.026, roll=3.0, off=(36, 40))}
STONE = dict(at=(0.10, 1.13), across=0.40, high=0.22, way=(0.86, -0.51), over=104, begin=0.36, end=0.55)      # the stone he turns over: how it lies before him, which way it goes and how far, and when
TURNS = dict(degrees=150, pivot=-0.28)
TREE = dict(radius=0.20, y=-1.04)                           # the trunk he rubs his back on: behind where he stands
ONCE = ("rise", "drop", "turnstone", "shake", "sitdown", "lie", "turnL", "turnR")
STANDS = {"uphill": {"grade": 25}, "downhill": {"grade": -25}, "haltL": {"side": 25}, "haltR": {"side": -25}}
INFO = {n: {"speed": g["v"], **{k: g[k] for k in ("grade", "side") if g[k]}} for n, g in GAITS.items()}
INFO.update({n: {"speed": 0, **k} for n, k in STANDS.items()})
INFO.update({n: {"speed": 0, "once": True} for n in ONCE})
bump = lambda a, b, c, d, u: smooth(a, b, u) - smooth(c, d, u)  # noqa: E731


class Poser:
    def __init__(self):
        self.heads, _, self.parents = skeleton()
        self.heads = {k: Vector(v) for k, v in self.heads.items()}
        self.worst, self.made = 0, {}

    # ------------------------------------------------------------ where things are
    def where(self, out, shift, name):
        """A bone's place and turn, given the pose so far."""
        if name == "root":
            return Vector((0, 0, 0)), Quaternion()
        up = self.parents[name]
        p, q = self.where(out, shift, up)
        at = p + q @ (self.heads[name] - self.heads[up])
        return (at + shift if name == "pelvis" else at), q @ out.get(name, Quaternion())

    def point(self, out, shift, name, rest):
        """Where a point fixed to a bone has got to."""
        p, q = self.where(out, shift, name)
        return p + q @ (Vector(rest) - self.heads[name])

    # ------------------------------------------------------------ the pieces
    def trunk(self, out, k):
        """Set the back, turned about the middle of the trunk; returns the pelvis's shift."""
        a, b = k["arch"], k["bend"]
        out["pelvis"] = rot(Z, k["yaw"] - b) @ rot(Y, k["roll"]) @ rot(X, k["pitch"] + a)
        out["loin"] = rot(Z, -k["yaw"] * 0.9 + b) @ rot(Y, -k["roll"] * 0.5) @ rot(X, -a * 0.8)
        out["chest"] = rot(Z, -k["yaw"] * 0.9 + b) @ rot(Y, -k["roll"] * 0.8) @ rot(X, -a * 0.45)
        return Vector((k["x"], k["y"], k["z"])) + MID + out["pelvis"] @ (V["pelvis"] - MID) - V["pelvis"]

    def solve(self, v1, v2, way, want):
        """The bend at which v1 and v2 together are as long as `want`, and the turn that points them along it. way: 1 a knee, -1 an elbow."""
        w = lambda k: rot(X, -way * k) @ v2  # noqa: E731
        lo, hi = -60.0, 150.0
        full = max((v1 + w(k)).length for k in range(-60, 40, 2))
        lo = max(range(-60, 40, 2), key=lambda k: (v1 + w(k)).length)
        self.worst = max(self.worst, want.length / full)
        D = min(want.length, full * 0.9995)
        for _ in range(28):
            k = (lo + hi) / 2
            lo, hi = (k, hi) if (v1 + w(k)).length > D else (lo, k)
        u = v1 + w(lo)
        q = rot(X, math.degrees(math.atan2(want.y, -want.z) - math.atan2(u.y, -u.z)))
        return rot(X, -way * lo), (q @ u).rotation_difference(want) @ q

    def ground(self, k, x, y):
        return y * math.tan(math.radians(k["grade"])) - x * math.tan(math.radians(k["side"]))

    def foot(self, out, shift, name, k, at=None):
        """Set one foot down (or carry it) where the pose says; at: its place on the level, if not beside where it was sculpted."""
        w, t = name
        s = 1 if t == "R" else -1
        g = lambda c, d=0.0: k.get(name + c, d)  # noqa: E731
        m = lambda n: Vector((V[n].x * s, V[n].y, V[n].z))  # noqa: E731
        ball, joint = m("ball" + w), m("wrist" if w == "F" else "ankle")
        P, C = g("p"), g("c")
        lie = rot(Y, k["side"]) @ rot(X, k["grade"]) @ rot(Z, g("w") * s)
        Q = lie @ rot(X, P)
        x, y = at if at else (ball.x + g("x") * s, ball.y + g("y"))
        up = g("z")
        if P < 0:                                            # up on his toes, which stay flat until he lifts them; carried, claws clear of the ground
            flat = 1 - 0.70 * smooth(0.0, 0.10, up)
            C -= P * flat
            tip = rot(X, P + C) @ (m("claw" + w) - ball)
            up += max(-(tip.z + ball.z), 0) * smooth(0.0, 0.05, up)
        base = Vector((x, y, self.ground(k, x, y) + up))
        if P > 0 and w == "H":                               # back on the heel
            heel = m("heel")
            floor = Vector((0, heel.y - ball.y, 0))
            target = base + lie @ floor + Q @ (joint - Vector((ball.x, heel.y, 0)))
        else:
            target = base + lie @ Vector((0, 0, ball.z)) + Q @ (joint - ball)
        if w == "F":
            out["scap" + t] = rot(X, g("k") * (1 - g("g")))
            p, Qp = self.where(out, shift, "scap" + t)
            top = p + Qp @ (m("shoulder") - m("scap"))
            bend, q = self.solve(m("elbow") - m("shoulder"), joint - m("elbow"), -1, target - top)
            names = ("hum", "fore")
        else:
            p, Qp = self.where(out, shift, "pelvis")
            top = p + Qp @ (m("hip") - V["pelvis"])
            splay = rot(Z, -g("s") * s)
            bend, q = self.solve(m("knee") - m("hip"), joint - m("knee"), 1, splay.inverted() @ (target - top))
            q = splay @ q
            names = ("fem", "tib")
        turns = {names[0] + t: Qp.inverted() @ q, names[1] + t: bend, "paw" + w + t: (q @ bend).inverted() @ Q, "toes" + w + t: rot(X, C)}
        free = g("g")
        if free > 0:
            held = {names[0] + t: rot(Y, -g("o") * s) @ rot(X, g("h")), names[1] + t: rot(X, g("e")), "paw" + w + t: rot(X, g("q")), "toes" + w + t: rot(X, g("q") * 0.25)}
            turns = {n: (a.slerp(held[n] if a.dot(held[n]) >= 0 else -held[n], free)) for n, a in turns.items()}
        out.update(turns)

    def neck(self, out, shift, k, pitch=None):
        a, c, y = k["neck"] if pitch is None else pitch, k["curve"], k["turn"]
        _, Qc = self.where(out, shift, "chest")
        out["neck1"] = Qc.inverted() @ rot(Z, y * 0.20) @ rot(X, a * 0.80)
        out["neck2"] = rot(Z, y * 0.22) @ rot(X, a * 0.12 + c * 0.45)
        out["neck3"] = rot(Z, y * 0.22) @ rot(X, a * 0.08 + c * 0.55)
        out["head"] = rot(Z, y * 0.36) @ rot(Y, k["tilt"]) @ rot(X, -(a + c) * k["look"] + k["nod"])
        out["jaw"] = rot(X, -k["jaw"])

    def pose_of(self, k, at={}):
        """The skeleton in the pose those numbers give: ({ bone: turn }, the pelvis's shift). A "nose" among them is how high the nose is to be, and the neck is let down to it."""
        out = {}
        P = self.trunk(out, k)
        for n in FEET:
            self.foot(out, P, n, k, at.get(n))
        self.neck(out, P, k)
        if k.get("nose") is not None:
            lo, hi = -120.0, 40.0
            for _ in range(24):
                a = (lo + hi) / 2
                self.neck(out, P, k, a)
                lo, hi = (a, hi) if self.point(out, P, "head", V["head"] + NOSE).z < k["nose"] else (lo, a)
            if k.get("blend", 1) < 1:
                self.neck(out, P, k, k["neck"] + (a - k["neck"]) * k["blend"])
        for s, t in ((1, "R"), (-1, "L")):
            out["ear" + t] = rot(Z, (k["ears"] - k["swivel"]) * s) @ rot(X, -k["ears"] * 0.5)
        out["tail"] = rot(X, -k["tail"])
        return out, P

    def keyed(self, u, keys, **more):
        """The pose at u, from keys: smooth lines through them that never overshoot, lying flat at either end."""
        k = {n: track(keys, n, u) for n in keys[0][1]}
        k.update(more)
        return k

    # ------------------------------------------------------------ going somewhere
    def gait(self, u, g):
        v, T, A = g["v"], g["T"], math.radians(g["grade"])
        k = {**HOLD, "grade": g["grade"], "side": g["side"], "x": g["sway"] * sin(u - 0.30) + g["side"] * 0.0006, "y": 0, "z": g["z"](u) - g["sink"], "pitch": g["tilt"] + g["pitch"](u), "arch": g["arch"](u),
             "roll": g["roll"] * sin(u - 0.27) + g["side"] * 0.12, "yaw": g["yaw"] * cos(u - 0.04), "bend": 1.6 * g["yaw"] / 4 * sin(u - 0.30)}
        at = {}
        for i, name in enumerate(("HL", "FL", "HR", "FR")):
            n, s = (0 if name[0] == "H" else 1), (1 if name[1] == "R" else -1)
            ball, down, ahead, off = V["ball" + name[0]], g["down"][n], g["ahead"][n], g["off"][n]
            p = (u - g["on"][i]) % 1.0
            reach = v * T * down * math.cos(A)
            front, back = ahead + reach / 2, ahead - reach / 2
            pin, x = g["pin"] if n else 2.0, g["track"][n]
            strike = 0 if n else 7
            if p < down:                                     # on the ground, going back with it: down flat, then up over the toes
                q = p / down
                y, up = front - reach * q, 0.0
                pitch = strike * (1 - smooth(0, 0.14, q)) - off * smooth(0.60, 1.0, q) ** 1.35
                w = pin
            else:                                            # carried forward; leaves and lands at the ground's own speed
                q = (p - down) / (1 - down)
                m = -v * T * (1 - down) * math.cos(A) * g["air"][n]
                y = (2 * q**3 - 3 * q**2 + 1) * back + (q**3 - 2 * q**2 + q) * m + (-2 * q**3 + 3 * q**2) * front + (q**3 - q**2) * m
                fold = math.sin(math.pi * q ** 0.84) ** 1.7
                up = g["lift"][n] * fold
                pitch = -off * (1 - smooth(0.0, 0.55, q)) * 1.0 - (g["hang"] if n else off * 0.45) * fold * (1 - 0.55 * q) + strike * smooth(0.72, 1.0, q)
                w = pin + g["arc"] * fold * (1 if n else 0.2)               # a forepaw is swung round in an arc, toes in
                x -= 0.030 * fold if n else 0.012 * fold
            sc = max(min((y - ahead) / (reach / 2), 1.2), -1.2) * g["scap"]
            k.update({name + "z": up, name + "p": pitch, name + "w": w, name + "k": sc - g["grade"] * 0.10})
            at[name] = ((ball.x - x) * s, ball.y + y)
        b = g["beat"]
        k.update(neck=g["neck"] + g["tilt"] * 0.5 + g["bob"] * cos(b * u - 0.10), curve=g["curve"] + 0.5 * g["bob"] * cos(b * u - 0.20), look=g["look"], nod=-0.35 * g["bob"] * cos(b * u - 0.24),
                 turn=g["swing"] * sin(u - 0.42), tilt=0.35 * g["roll"] * sin(u - 0.36), ears=-g["ears"], jaw=1.5, tail=3 * sin(b * u))
        return self.pose_of(k, at)

    # ------------------------------------------------------------ staying put
    def idle(self, u):
        """Ten seconds at ease, the head hanging, looking about slowly; the weight goes from side to side."""
        br = sin(u * 3)
        turn = 24 * bump(0.10, 0.22, 0.36, 0.48, u) - 28 * bump(0.54, 0.66, 0.80, 0.94, u)
        return self.pose_of({**HOLD, "x": 0.016 * sin(u), "roll": 1.0 * sin(u), "z": HOLD["z"] + 0.003 * (br - 0), "pitch": 0.25 * br, "neck": HOLD["neck"] + 0.7 * br, "turn": turn, "tilt": 0.10 * turn,
                             "swivel": 16 * bump(0.24, 0.27, 0.40, 0.44, u)})

    def sniff(self, u):
        """Eight seconds scenting: the nose lifted and worked from side to side into the wind."""
        br, up = sin(u * 4), 0.86 + 0.14 * cos(u)
        small = sin(u * 14) * (0.5 - 0.5 * cos(u * 2))
        return self.pose_of({**HOLD, "z": HOLD["z"] + 0.012 + 0.003 * br, "pitch": 1.5, "neck": 15 * up + 1.3 * small, "curve": 5, "look": 0.42, "nod": 17 * up + 2.4 * small,
                             "turn": 19 * sin(u) + 6 * sin(2 * u), "tilt": 3 * sin(u - 0.1), "jaw": 1 + 0.8 * small})

    def watch(self, u):
        """Seven seconds after noticing somebody: head up and still, ears forward."""
        br = sin(u * 2)
        turn = 6 * bump(0.34, 0.40, 0.66, 0.73, u)
        return self.pose_of({**HOLD, "z": HOLD["z"] + 0.012 + 0.003 * br, "pitch": 1.0, "neck": 15 + 0.6 * br, "curve": 3, "look": 0.80, "nod": 2 + 1.2 * sin(u * 9) * bump(0.72, 0.76, 0.90, 0.95, u),
                             "turn": turn, "tilt": 2.5 * bump(0.42, 0.50, 0.64, 0.72, u), "ears": -6})

    def tall(self, u):
        """Nine seconds up on his hind legs, looking and smelling this way and that. Curious, not cross: the arms hang, the mouth is shut."""
        br = sin(u * 3)
        turn = 30 * bump(0.12, 0.24, 0.38, 0.50, u) - 26 * bump(0.56, 0.66, 0.80, 0.93, u)
        nose = 6 * bump(0.24, 0.30, 0.44, 0.50, u) + 6 * bump(0.66, 0.72, 0.86, 0.92, u)
        return self.pose_of({**UP, "x": 0.018 * sin(u), "roll": 1.3 * sin(u), "z": UP["z"] + 0.004 * br, "pitch": UP["pitch"] + 0.6 * br, "turn": turn, "nod": UP["nod"] + nose + 1.2 * sin(u * 16) * nose / 6,
                             "FRh": UP["FRh"] + 1.5 * sin(u), "FLh": UP["FLh"] + 1.5 * sin(2 * u), "FRq": UP["FRq"] + 2.5 * sin(2 * u), "FLq": UP["FLq"] + 2.5 * sin(u), "tilt": 0.08 * turn})

    def rise(self, u):
        """Up onto his hind legs: rocked back over his haunches, a push off the forepaws, and straightened."""
        free = lambda n, t: [(t, {n + "g": 0.0, n + "z": 0.0, n + "y": HOLD[n + "y"], n + "p": 0.0, n + "h": UP[n + "h"], n + "e": 20.0, n + "q": -30.0, n + "o": 0.0}),  # noqa: E731
                             (t + 0.13, {n + "z": 0.22, n + "p": -50.0}), (t + 0.32, {n + "g": 1.0, n + "z": 0.45, n + "y": -0.10, n + "p": -60.0})]
        keys = [(0.0, HOLD), (0.20, {"y": -0.120, "z": -0.095, "pitch": 5.0, "neck": 6.0, "arch": 4.0, "look": 0.6}), *free("FR", 0.26), *free("FL", 0.29), (0.46, {"y": -0.255, "z": 0.030, "pitch": 34.0, "arch": -4.0}),
                (0.80, {"y": -0.345, "z": 0.300, "pitch": 76.0}), (1.0, UP)]
        return self.pose_of(self.keyed(u, sorted(keys, key=lambda a: a[0])))

    def drop(self, u):
        """And down again, onto both forepaws, one just after the other; shoulders and all give under the weight."""
        land = lambda n, t: [(0.10, {n + "g": 1.0, n + "z": 0.45, n + "y": 0.10, n + "p": -30.0}), (t - 0.14, {n + "g": 0.25, n + "z": 0.26, n + "p": -12.0}), (t, {n + "g": 0.0, n + "z": 0.0, n + "y": HOLD[n + "y"], n + "p": 0.0})]  # noqa: E731
        keys = [(0.0, {**UP, "FRz": 0.45, "FLz": 0.45, "FRy": 0.10, "FLy": 0.10, "FRp": -30.0, "FLp": -30.0}), (0.12, {"y": -0.300, "z": 0.300, "pitch": 70.0}), *land("FR", 0.53), *land("FL", 0.58),
                (0.54, {"y": -0.055, "z": -0.005, "pitch": 7.0, "arch": 0.0, "neck": 8.0}), (0.68, {"y": 0.030, "z": -0.095, "pitch": -4.5, "neck": -20.0}), (0.88, {"y": 0.004, "z": -0.016, "pitch": 0.6}), (1.0, HOLD)]
        return self.pose_of(self.keyed(u, sorted(keys, key=lambda a: a[0])))

    def graze(self, u):
        """Twelve seconds on the sedge: muzzle down, cropping with a sideways tug, now and then a look up from under his brow."""
        slow, bite = sin(u), sin(u * 13)
        side = 13 * slow + 6 * sin(2 * u + 0.2)
        tug = max(bite, 0) ** 2 * (0.6 + 0.4 * sin(3 * u))
        return self.pose_of({**HOLD, "x": 0.010 * slow, "y": 0.030, "z": -0.090, "pitch": -7.0, "arch": -2.0, "FRy": 0.170, "FLy": -0.080, "FRx": 0.02, "FLx": 0.02,
                             "nose": 0.060 + 0.026 * tug, "neck": -60, "curve": -14, "look": 0.10, "nod": 6 + 5 * tug, "turn": side, "tilt": 0.25 * side + 9 * tug, "jaw": 5 + 5 * sin(u * 13 + 0.25), "swivel": 10 * sin(2 * u)})

    def dig(self, u):
        """Digging for roots or clams: two rakes with one forepaw, two with the other, the shoulders behind them."""
        k = {**HOLD, "z": -0.100, "pitch": -7.5, "FRy": 0.100, "FLy": 0.100, "HRy": -0.080, "HLy": 0.000, "FRx": 0.01, "FLx": 0.01, "curve": -8, "look": 0.35, "nod": -2, "jaw": 2}
        drive = 0.0
        for n, first in (("FR", 0.0), ("FL", 0.5)):
            q = ((u - first) % 1.0) * 4
            s = 1 if n == "FR" else -1
            if q < 2:
                f = q % 1.0
                if f < 0.50:                                 # up and out
                    e = f / 0.50
                    y0 = 0.100 if q < 1 else -0.040
                    k.update({n + "y": y0 + (0.300 - y0) * smooth(0, 1, e), n + "z": 0.150 * math.sin(math.pi * e) ** 1.7, n + "p": -52 * math.sin(math.pi * e) ** 1.5})
                else:                                        # and raked back, claws in
                    e = (f - 0.50) / 0.50
                    k.update({n + "y": 0.300 - 0.340 * smooth(-0.10, 1.0, e) if e > 0.12 else 0.300 - 0.340 * smooth(-0.10, 1.0, 0.12) * (e / 0.12) ** 2, n + "z": -0.030 * math.sin(math.pi * e) ** 2, n + "p": -30 * smooth(0, 0.4, e) * (1 - smooth(0.70, 1.0, e)), n + "c": -14 * math.sin(math.pi * e)})
                    drive += math.sin(math.pi * e)
                k["roll"] += 2.2 * s * -math.sin(math.pi * q / 2)
                k["x"] += -0.030 * s * math.sin(math.pi * q / 2)
            elif q < 2.7:                                    # set back where it stands
                e = (q - 2) / 0.7
                k.update({n + "y": -0.040 + 0.140 * smooth(0, 1, e), n + "z": 0.050 * math.sin(math.pi * e) ** 1.7, n + "p": -30 * math.sin(math.pi * e) ** 1.5})
        k.update(y=-0.030 * drive, neck=-48 + 3 * sin(4 * u), turn=6 * sin(u - 0.2), nose=None)
        k["pitch"] -= 1.2 * drive
        return self.pose_of(k)

    def stone(self, u):
        """The stone's own turning, degrees, and where his paw has hold of it."""
        a = STONE["over"] * track([(STONE["begin"], {"a": 0.0}), (STONE["end"], {"a": 1.0})], "a", u) if STONE["begin"] < u < STONE["end"] else 0.0 if u <= STONE["begin"] else STONE["over"]
        d, r = Vector((*STONE["way"], 0)), STONE["across"] / 2
        c = Vector((*STONE["at"], 0))
        hinge = c + d * r * 0.8
        grip = c - d * r * 0.62 + Vector((0, 0, STONE["high"] * 0.92))
        ax = Vector((-d.y, d.x, 0)).normalized()
        return a, hinge + Quaternion(ax, math.radians(a)) @ (grip - hinge)

    def turnstone(self, u):
        """A beach stone nosed, hooked by its far edge with the right forepaw and rolled aside, and what lived under it licked up."""
        ball = V["ballF"]
        free = HOLD["FRy"]
        touch, let = STONE["begin"] - 0.02, STONE["begin"] + 0.62 * (STONE["end"] - STONE["begin"])
        held = lambda t: (lambda g: {"FRx": g.x - ball.x, "FRy": g.y - 0.055 - ball.y, "FRz": g.z})(self.stone(t)[1])  # noqa: E731
        keys = [(0.0, {**HOLD, "nose": 0.72, "blend": 0.0}),
                (0.17, {"y": 0.050, "z": -0.090, "pitch": -5.0, "nose": 0.30, "blend": 1.0, "turn": -4.0, "FRz": 0.0, "FRx": 0.0, "FRy": free, "FRp": 0.0, "x": 0.0, "roll": 0.0, "FRc": 0.0, "FRk": 0.0}),
                (0.22, {"x": -0.055, "nose": 0.32, "roll": -2.5}), (0.27, {"FRz": 0.26, "FRp": -46.0, "FRy": 0.36, "FRx": -0.05}), (touch, {**held(touch), "FRp": -20.0, "FRc": -16.0, "y": 0.095, "z": -0.085, "roll": -4.0, "FRk": 16.0, "turn": -10.0, "nose": 0.44}),
                (let, {**held(let), "FRp": -26.0, "y": 0.040, "roll": -1.0, "turn": 8.0, "nose": 0.48, "FRk": 4.0}), (0.55, {"FRz": 0.10, "FRp": -34.0, "FRy": 0.20, "FRx": 0.10, "FRc": 0.0}),
                (0.61, {"FRz": 0.0, "FRp": 0.0, "FRy": free, "FRx": 0.0, "x": 0.0, "roll": 0.0, "FRk": 0.0}), (0.66, {"y": 0.070, "z": -0.110, "pitch": -7.0, "nose": 0.075, "turn": -5.0}), (0.86, {"y": 0.070, "z": -0.110, "pitch": -7.0, "nose": 0.075, "turn": -7.0, "blend": 1.0}),
                (1.0, {**HOLD, "nose": 0.72, "blend": 0.0})]
        k = self.keyed(u, keys)
        if touch < u < let:                                  # the paw goes just where the stone's edge goes
            k.update(held(u))
        lick = bump(0.65, 0.69, 0.83, 0.87, u)
        k.update(jaw=lick * (6 + 5 * sin(u * 16)), look=0.45 - 0.2 * lick, curve=-3 - 8 * bump(0.10, 0.2, 0.86, 0.98, u))
        k["look"] = HOLD["look"] + (k["look"] - HOLD["look"]) * bump(0.05, 0.17, 0.86, 1.0, u)
        k["nose"] += 0.018 * lick * sin(u * 16)
        return self.pose_of(k)

    def rub(self, u):
        """Up against a tree, scratching his back on it: down and up twice, leaning into it, with his nose in the air."""
        w = sin(2 * u)
        return self.pose_of({**UP, "y": -0.395, "z": 0.225 + 0.065 * cos(2 * u), "pitch": 86 + 1.5 * cos(2 * u), "arch": -8 + 4 * cos(2 * u), "x": 0.045 * w, "roll": 4.5 * sin(2 * u - 0.12), "bend": 5 * sin(2 * u - 0.1),
                             "neck": 62 + 4 * cos(2 * u - 0.1), "nod": 14 + 5 * sin(2 * u), "turn": 16 * sin(u), "tilt": 12 * sin(2 * u - 0.2), "ears": 14, "jaw": 4,
                             "FRh": -46 + 9 * sin(2 * u - 0.15), "FLh": -46 - 9 * sin(2 * u - 0.15), "FRe": 14, "FLe": 14, "FRq": -58 + 8 * sin(2 * u - 0.3), "FLq": -58 - 8 * sin(2 * u - 0.3), "FRo": 4, "FLo": 4, "HRs": 16, "HLs": 16})

    def shake(self, u):
        """Wet, or just up: shaken from the head back, about four times a second."""
        T = 2.1
        on = lambda a: smooth(0.10 + a, 0.24 + a, u) * (1 - smooth(0.66 + a, 0.86 + a, u))  # noqa: E731
        w = lambda late: sin(4.1 * T * u - late)  # noqa: E731
        low = bump(0.0, 0.14, 0.80, 1.0, u)
        k = {**HOLD, "z": HOLD["z"] - 0.030 * low, "neck": HOLD["neck"] - 5 * low, "tilt": 34 * on(-0.04) * w(0), "turn": 6 * on(-0.04) * w(0.2), "roll": 7 * on(0.08) * w(0.55), "yaw": 2.5 * on(0.05) * w(0.4), "ears": 16 * low, "x": 0.012 * on(0.05) * w(0.4)}
        out, P = self.pose_of(k)
        out["chest"] = out["chest"] @ rot(Y, 5 * on(0.0) * w(0.22))
        for n in ("FR", "FL"):                               # the forefeet stay put
            self.foot(out, P, n, k)
        self.neck(out, P, k)
        out["skin"] = (22 * on(0.0) * w(0.34), 24 * on(0.04) * w(0.48), 20 * on(0.08) * w(0.66))
        return out, P

    def step(self, n, a, b, frm, to, up=0.07):
        """Keys that lift a foot at a, and set it down at b where `to` has it."""
        ks = [c for c in "xywscp" if n + c in frm]
        return [(a, {**{n + c: frm[n + c] for c in ks}, n + "z": 0.0}), ((a + b) / 2, {n + "z": up}), (b, {**{n + c: to[n + c] for c in ks}, n + "z": 0.0})]

    def sitdown(self, u):
        """Back onto his haunches."""
        keys = [(0.0, HOLD), *self.step("HR", 0.10, 0.30, HOLD, SAT), *self.step("HL", 0.32, 0.52, HOLD, SAT), *self.step("FR", 0.56, 0.70, HOLD, SAT, 0.05), *self.step("FL", 0.68, 0.82, HOLD, SAT, 0.05),
                (0.30, {"z": -0.075, "y": -0.040, "pitch": 8.0, "arch": 8.0}), (0.52, {"z": -0.140, "y": -0.100, "pitch": 18.0, "arch": 14.0}), (0.86, {"z": SAT["z"] - 0.012, "pitch": 30.0}), (1.0, SAT)]
        return self.pose_of(self.keyed(u, sorted(keys, key=lambda a: a[0])))

    def sit(self, u):
        """Nine seconds sat, looking about, his weight on his forepaws."""
        br = sin(u * 3)
        turn = 30 * bump(0.12, 0.24, 0.42, 0.54, u) - 24 * bump(0.60, 0.70, 0.84, 0.96, u)
        return self.pose_of({**SAT, "x": 0.008 * sin(u), "roll": 1.2 * sin(u), "arch": SAT["arch"] + 0.7 * br, "neck": SAT["neck"] + 0.8 * br, "turn": turn, "tilt": 0.08 * turn, "nod": SAT["nod"] + 8 * bump(0.26, 0.31, 0.38, 0.44, u)})

    def lie(self, u):
        """Down to rest: the haunches first, then the forelegs walked out before him, and his chin after them."""
        keys = [(0.0, HOLD), *self.step("HR", 0.05, 0.19, HOLD, BEDDED), *self.step("HL", 0.20, 0.34, HOLD, BEDDED), (0.34, {"z": -0.210, "y": -0.030, "pitch": 11.0, "arch": 10.0, "neck": -10.0}), (0.44, {"z": -0.290, "pitch": 13.0, "arch": 9.0}),
                *self.step("FR", 0.44, 0.60, HOLD, BEDDED, 0.06), *self.step("FL", 0.60, 0.74, HOLD, BEDDED, 0.06), (0.62, {"z": -0.420, "pitch": 11.0}), (0.84, {"z": -0.518, "pitch": 6.0, "neck": -20.0, "look": 0.9}), (1.0, BEDDED)]
        return self.pose_of(self.keyed(u, sorted(keys, key=lambda a: a[0])))

    def rest(self, u):
        """Twelve seconds lying on his belly, chin on his forepaws; once he lifts his head to look, and lays it down again."""
        br = sin(u * 3)
        up = bump(0.30, 0.40, 0.66, 0.80, u)
        turn = 26 * bump(0.40, 0.47, 0.58, 0.68, u)
        return self.pose_of({**BEDDED, "arch": BEDDED["arch"] + 1.1 * br, "neck": BEDDED["neck"] + 24 * up + 0.4 * br, "look": BEDDED["look"] - 0.25 * up, "nod": 4 * up, "turn": turn, "tilt": 0.1 * turn, "swivel": 18 * bump(0.12, 0.14, 0.20, 0.24, u)})

    def slope(self, u, how):
        """Eight seconds stood on a slope, facing up it or down, or across it."""
        br, g = sin(u * 3), how.get("grade", 0)
        d = GAITS["climb" if g > 0 else "descend" if g < 0 else "acrossL"]
        side = how.get("side", 0)
        turn = (26 if side <= 0 else -26) * bump(0.16, 0.28, 0.60, 0.74, u)
        a, b = d["ahead"]
        return self.pose_of({**HOLD, **how, "x": 0.010 * sin(u) + side * 0.0006, "z": -d["sink"] + 0.012 + 0.003 * br, "pitch": d["tilt"] + 0.3 * br, "roll": 0.8 * sin(u) + side * 0.12, "neck": (HOLD["neck"] if g >= 0 else -22) + d["tilt"] * 0.5 + 0.6 * br, "turn": turn,
                             "tilt": 0.1 * turn, "FRy": b + 0.05, "FLy": b - 0.04, "HRy": a - 0.05, "HLy": a + 0.05})

    # ------------------------------------------------------------ turning away
    def about(self, u, side):
        """Round to go: the head first, then the forepaws in four steps and the hind in three, about a point near his haunches. side: 1 to his left."""
        C = Vector((0, TURNS["pivot"], 0))
        full = side * TURNS["degrees"]
        a = lambda u: full * smooth(0.05, 0.93, u)  # noqa: E731
        world = lambda p, d: C + rot(Z, d) @ (p - C)  # noqa: E731
        inn, outer = ("L", "R") if side > 0 else ("R", "L")
        steps = {"F" + inn: [(0.05, 0.16), (0.27, 0.38), (0.49, 0.60), (0.71, 0.82)], "F" + outer: [(0.16, 0.27), (0.38, 0.49), (0.60, 0.71), (0.82, 0.93)],
                 "H" + outer: [(0.13, 0.26), (0.43, 0.56), (0.70, 0.83)], "H" + inn: [(0.28, 0.41), (0.57, 0.70), (0.84, 0.97)]}
        k, at = {**HOLD}, {}
        go = bump(0.0, 0.14, 0.80, 1.0, u)
        lead = bump(0.02, 0.20, 0.62, 0.96, u)
        k.update(turn=side * 40 * lead, bend=side * 11 * lead, z=HOLD["z"] - 0.078 * go + 0.007 * go * sin(u * 6), roll=side * -3.0 * go + 1.6 * go * sin(u * 3), neck=HOLD["neck"] - 4 * go, x=side * 0.020 * go)
        for n in FEET:
            s = 1 if n[1] == "R" else -1
            ball = V["ball" + n[0]]
            home = Vector((ball.x * s, ball.y + HOLD[n + "y"], 0))
            marks = [0.0] + [full * f for f in ((0.26, 0.54, 0.82, 1.0) if n[0] == "F" else (0.36, 0.72, 1.0))]
            put, deg, up, pitch = home, 0.0, 0.0, 0.0
            for j, (t0, t1) in enumerate(steps[n]):
                if u >= t1:
                    put, deg = world(home, marks[j + 1]), marks[j + 1]
                elif u > t0:
                    q = (u - t0) / (t1 - t0)
                    e = smooth(0, 1, q)
                    deg = marks[j] + (marks[j + 1] - marks[j]) * e
                    put = world(home, marks[j]).lerp(world(home, marks[j + 1]), e)
                    up, pitch = 0.085 * math.sin(math.pi * q) ** 1.6, (-50 if n[0] == "F" else -24) * math.sin(math.pi * q) ** 1.4
                    break
                else:
                    break
            here = C + rot(Z, -a(u)) @ (put - C)
            at[n] = (here.x, here.y)
            k.update({n + "z": up, n + "p": pitch, n + "w": HOLD[n + "w"] + (deg - a(u)) * s})      # (turned in is counterclockwise for the right foot)
        out, P = self.pose_of(k, at)
        Q = rot(Z, a(u))
        P = C + Q @ (V["pelvis"] + P - C) - V["pelvis"]
        out["pelvis"] = Q @ out["pelvis"]
        return out, P

    # ------------------------------------------------------------ what comes after the rest: fur and fat over the shoulders, under the belly and on the haunches
    def follow(self, frames, loop):
        """Hang the loose flesh on every frame of a clip, on springs: it's thrown about by how the bone under it speeds up and slows, and comes to rest late."""
        N, dt = len(frames), 1 / FPS
        for i, (name, top, end, f, damp, gain) in enumerate((("hump", "hump", "humpTop", 3.0, 0.26, 1.5), ("belly", "belly", "bellyLow", 2.1, 0.24, 1.0), ("rump", "rump", "rumpEnd", 2.7, 0.26, 1.2))):
            at = [self.point(o, P, self.parents[name], V[end]) for o, P in frames]
            turned = [self.where(o, P, self.parents[name])[1] for o, P in frames]
            n = N if loop else N
            get = (lambda j: at[j % N]) if loop else (lambda j: at[min(max(j, 0), N - 1)])
            push = [turned[j].inverted() @ ((get(j + 1) - 2 * get(j) + get(j - 1)) / dt**2) for j in range(n)]
            # (evened out a little: a paw set down is a knock, not a hammer blow)
            push = [sum((push[(j + d) % N if loop else min(max(j + d, 0), N - 1)] * w for d, w in ((-2, 0.1), (-1, 0.2), (0, 0.4), (1, 0.2), (2, 0.1))), Vector()) for j in range(n)]
            x, v, w0, sub = Vector(), Vector(), math.tau * f, 4
            long = (V[end] - V[top]).length
            most = math.tan(math.radians(11)) * long
            for turn_ in range(8 if loop else 1):
                for j in range(n):
                    for _ in range(sub):
                        v += (-w0 * w0 * x - 2 * damp * w0 * v - push[j] * gain) * dt / sub
                        x += v * dt / sub
                    if turn_ == (7 if loop else 0):
                        k = 1.0 if loop else smooth(0.0, 0.04, j / n) * (1 - smooth(0.88, 1.0, j / (n - 1)))
                        s = x * (k / (1 + x.length / most))
                        o, d = frames[j][0], 180 / math.pi / long
                        skin = o.get("skin", (0, 0, 0))[i]
                        if name == "hump":
                            o[name] = rot(Y, s.x * d + skin) @ rot(X, -(s.y + 0.5 * s.z) * d)
                        elif name == "belly":
                            o[name] = rot(Y, -s.x * d + skin) @ rot(X, (s.y + 0.7 * s.z) * d)
                        else:
                            o[name] = rot(Z, s.x * d) @ rot(Y, skin) @ rot(X, -s.z * d)
        for o, _ in frames:
            o.pop("skin", None)
        return frames

    def moves(self):
        yield "stand", 10.0, self.idle
        yield "sniff", 8.0, self.sniff
        yield "watch", 7.0, self.watch
        yield "rise", 2.3, self.rise
        yield "tall", 9.0, self.tall
        yield "drop", 1.8, self.drop
        yield "graze", 12.0, self.graze
        yield "dig", 2.8, self.dig
        yield "turnstone", 6.2, self.turnstone
        yield "rub", 4.6, self.rub
        yield "shake", 2.1, self.shake
        yield "sitdown", 2.6, self.sitdown
        yield "sit", 9.0, self.sit
        yield "lie", 3.6, self.lie
        yield "rest", 12.0, self.rest
        for name, g in GAITS.items():
            yield name, g["T"], lambda u, g=g: self.gait(u, g)
        for name, how in STANDS.items():
            yield name, 8.0, lambda u, how=how: self.slope(u, how)
        yield "turnL", 3.2, lambda u: self.about(u, 1)
        yield "turnR", 3.2, lambda u: self.about(u, -1)

    def extra(self):
        """What bear.json tells of him besides the clips: how high he is, where his feet stand, and where the stone, the tree and the turns go. Meters, ahead is +y here."""
        got = {n: self.frames(n)[0] for n in ("stand", "watch", "tall")}
        eye = lambda n: round(self.point(*got[n], "head", V["head"] + rot(X, -TIPPED) @ Vector((0, 0.208, 0.048))).z, 3)  # noqa: E731
        beats = [STONE["begin"] + (STONE["end"] - STONE["begin"]) * i / 16 for i in range(17)]
        return {"eyes": {n: eye(n) for n in got}, "feet": {"fore": round(J["ballF"][1], 3), "hind": round(J["ballH"][1], 3), "side": round(J["ballF"][0], 3)},
                "turn": {"degrees": TURNS["degrees"], "pivot": TURNS["pivot"]}, "tree": dict(TREE),
                "stone": {**{k: list(v) if isinstance(v, tuple) else v for k, v in STONE.items()}, "degrees": [round(self.stone(u)[0], 1) for u in beats]}}

    def frames(self, name):
        """Every frame of a clip, sixty to the second; a loop's last is its first again."""
        if name not in self.made:
            long, fn = next((t, f) for n, t, f in self.moves() if n == name)
            n = round(long * FPS)
            self.worst = 0
            loop = name not in ONCE
            got = self.follow([fn(i / n) for i in range(n if loop else n + 1)], loop)
            self.made[name] = got + got[:1] if loop else got
        return self.made[name]


def animate(ob, poser):
    """Key every clip onto the skeleton. Returns { name: seconds }."""
    import bpy
    bpy.context.scene.render.fps = FPS
    rest = {b.name: b.matrix_local.to_quaternion() for b in ob.data.bones}
    ob.animation_data_create()
    made = {}
    for name, _, _ in poser.moves():
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        ob.animation_data.action = act
        last, got = {}, poser.frames(name)
        for i, (turns, shift) in enumerate(got):
            for b, q in turns.items():
                pb = ob.pose.bones[b]
                pb.rotation_mode = "QUATERNION"
                r = rest[b].inverted() @ q @ rest[b]
                if b in last and last[b].dot(r) < 0:
                    r.negate()
                last[b] = r.copy()
                pb.rotation_quaternion = r
                pb.keyframe_insert("rotation_quaternion", frame=i)
            pb = ob.pose.bones["pelvis"]
            pb.location = rest["pelvis"].inverted() @ shift
            pb.keyframe_insert("location", frame=i)
        made[name] = (len(got) - 1) / FPS
        print(f"{name}: {len(got) - 1} frames, legs reach at most {poser.worst:.3f} of their length")
    return made
