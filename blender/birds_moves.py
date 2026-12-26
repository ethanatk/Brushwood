"""How the middling and small birds move (raven.py, gull.py, songbirds.py; the eagle, made first, has its own): one skeleton and one set of movements, fitted to each by its Species.

As in the eagle, every flight feather is a bone of its own, so a wing really folds. As sculpted a bird flies level with its wings spread: +X its
right, +Y ahead, +Z up, the middle of its trunk at the origin, its legs as they'd be if it stood `stand` degrees steeper.

Where it stands the ground or branch is at 0, where it flies its trunk is, and where it floats the water. Taking off and landing go from one to the
other and move through the world by themselves: paths() here, and the same formulas in src/game/flight.js (tools/checkBirds.mjs compares them).
"""
import math

import numpy as np
from mathutils import Quaternion, Vector

import bigfoot_moves as B
from bigfoot_moves import X, Y, Z, cos, rot, sin, smooth
from eagle_moves import lerp, mirror, turned

FPS = B.FPS
NONE = Quaternion()

TAKEOFF, LAND, TOUCH, RISE, SETTLE = 1.2, 1.5, 0.85, 1.1, 1.5         # s


def path_takeoff(t, sole):
    """[m ahead, m up] of the trunk's middle, from where the feet are."""
    crouch, q = smooth(0, 0.16, t) * (1 - smooth(0.20, 0.30, t)), max(0.0, t - 0.28)
    return 0.02 * crouch + 0.06 * smooth(0.18, 0.30, t) + 2.4 * q + 2.6 * q * q, sole - 0.035 * crouch + 0.03 * smooth(0.20, 0.30, t) + 0.9 * q + 0.35 * q * q


def path_land(t, sole):
    q = min(0.0, t - TOUCH)
    sit = smooth(TOUCH - 0.02, TOUCH + 0.10, t) * (1 - smooth(TOUCH + 0.14, TOUCH + 0.40, t))
    return 0.02 * sit + 1.1 * q - 2.3 * q * q, sole - 0.035 * sit + 0.15 * q - 0.5 * q * q


def path_rise(t, float_):
    q = max(0.0, t - 0.12)
    return 2.0 * q + 2.7 * q * q, float_ + 0.55 * q + 0.5 * q * q


def path_settle(t, float_):
    q = min(0.0, t - TOUCH)
    dip = smooth(TOUCH - 0.02, TOUCH + 0.12, t) * (1 - smooth(TOUCH + 0.12, TOUCH + 0.45, t))
    return 1.1 * q - 2.3 * q * q + 0.10 * smooth(TOUCH, TOUCH + 0.5, t), float_ - 0.018 * dip + 0.35 * q * q - 0.25 * q


def out_dir(deg):
    a = math.radians(deg)
    return np.array((math.cos(a), -math.sin(a), 0.0))


class Species:
    """All the measures of one kind of bird, in metres and degrees."""

    def __init__(self, name, stand, sole, afloat, joints, legs, toes, p_dir, p_long, s_n, s_dir, s_long, t_long, tail_n, tail_long, tail_open, tail_step, fingers=(), face=14, neck_rest=17, flex=None, lay=None, web=False, scale=1):
        self.scale = scale                                # how much smaller than here it really is
        self.name, self.stand, self.sole, self.afloat, self.toes, self.face, self.neck_rest, self.web = name, stand, sole, afloat, toes, face, neck_rest, web
        self.turn = Quaternion(X, math.radians(stand))
        self.J = J = {k: np.array(v, dtype=float) for k, v in joints.items()}
        J["pelvis"] = np.zeros(3)
        for k, v in legs.items():                          # hip, knee, ankle, foot: given as it stands
            J[k] = self.upright(*v)
        self.fingers = fingers
        self.flex = flex or {"hum": -40, "fore": 34, "hand": -46}
        back = 52 - stand
        femur = J["knee"] - J["hip"]
        up = math.degrees(math.atan2(-femur[2], femur[1])) - 15                       # what brings the knee up against the belly
        self.tuck = (up, *(a - back for a in (-40, -45, -84)))               # the legs in flight, and swung forward to land: degrees each bone turns forward
        self.fwd = (up * 0.8, *(a - back for a in (24, 22, 8)))
        self.F = F = {}                                    # feather: bone it's on, root, direction, length
        self.s_n, self.t_n = s_n, len(t_long)
        for i, at in enumerate(np.linspace(0.04, 0.97, 10)):
            F[f"P{i + 1}"] = ("hand", J["wrist"] + (J["tip"] - J["wrist"]) * at + (0, -0.006, 0), out_dir(p_dir[i]), p_long[i])
        for i, at in enumerate(np.linspace(0.95, 0.05, s_n)):
            t = i / (s_n - 1)
            F[f"S{i + 1}"] = ("fore", J["elbow"] + (J["wrist"] - J["elbow"]) * at + (0, -0.005, 0), out_dir(lerp(*s_dir, t)), lerp(*s_long, t))
        for i, at in enumerate(np.linspace(0.88, 0.22, self.t_n)):
            F[f"T{i + 1}"] = ("hum", J["shoulder"] + (J["elbow"] - J["shoulder"]) * at + (0, -0.005, 0), out_dir(98 + 4 * i), t_long[i])
        self.tail_n, self.tail_open = tail_n, tail_open
        self.tail = {}
        for i in range(tail_n):
            a = math.radians(1.5 + tail_open * i)
            self.tail[f"R{i + 1}"] = (J["tail"] + (0.0018 + 0.0036 * i, -0.003, 0.0026 - 0.0014 * i), np.array((math.sin(a), -math.cos(a), 0.0)), tail_long - tail_step * i)
        self.folded = self._folded(lay or {})

    def upright(self, *p):
        return np.array(self.turn.inverted() @ Vector(p))

    def toe(self, n):
        deg, long, claw, thick = self.toes[n]
        a, at = math.radians(deg), self.J_foot()
        d = np.array((math.sin(a), math.cos(a), 0))
        return self.upright(*(at + d * 0.004)), self.upright(*(at + d * (0.004 + long * 0.5)))

    def J_foot(self):
        x = (self.turn @ Vector(self.J["foot"])).x
        return np.array((x, 0.0, -self.sole + 0.006))

    def _folded(self, lay):
        """Against the body: which way each bone and feather then points, and which way its back faces."""
        J, F = self.J, self.F
        g = {"hum": ((0.200, -0.960, -0.150), (0.90, 0.16, 0.40)), "fore": ((-0.200, 0.925, -0.240), (0.93, 0.30, 0.0)), "hand": ((0.095, -0.985, 0.010), (0.95, 0.24, -0.16)),
             "P": ((0.095, 0.060), (-0.060, 0.165)), "S": ((0.120, 0.030), (-0.120, 0.075)), "T": ((-0.125, 0.065), (-0.080, 0.040)), **lay}
        whole = {"hum": turned(J["elbow"] - J["shoulder"], *g["hum"]), "fore": turned(J["wrist"] - J["elbow"], *g["fore"]), "hand": turned(J["tip"] - J["wrist"], *g["hand"])}
        for n, (on, at, d, long) in F.items():
            i, many = int(n[1:]) - 1, {"P": 10, "S": self.s_n, "T": self.t_n}[n[0]]
            t = i / max(many - 1, 1)
            (x0, z0), (x1, z1) = g[n[0]]
            k = t ** 0.7 if n[0] == "S" else t
            faces = {"P": (0.97, lerp(0.34, 0, t ** 0.6), lerp(-0.14, 0.06, t)), "S": (0.95, lerp(0.36, 0, t), lerp(-0.08, 0.60, t)), "T": (lerp(0.74, 0.45, t), 0, lerp(0.67, 0.89, t))}[n[0]]
            whole[n] = turned(d, (lerp(x0, x1, k), -1, lerp(z0, z1, t)), faces)
        own = {"hum": whole["hum"], "fore": whole["hum"].inverted() @ whole["fore"], "hand": whole["fore"].inverted() @ whole["hand"]}
        for n, (on, *_) in F.items():
            own[n] = whole[on].inverted() @ whole[n]
        return own

    def skeleton(self):
        J, heads, tails, parents = self.J, {}, {}, {}

        def bone(n, a, b, parent):
            heads[n], tails[n], parents[n] = tuple(a), tuple(b), parent
        bone("root", (0, 0, 0), (0, 0.1, 0), None)
        bone("pelvis", J["pelvis"], (0, 0.06, 0.006), "root")
        bone("neck1", J["neck1"], J["neck2"], "pelvis")
        bone("neck2", J["neck2"], J["neck3"], "neck1")
        bone("neck3", J["neck3"], J["head"], "neck2")
        bone("head", J["head"], J["head"] + (0, 0.05, -0.015), "neck3")
        bone("jaw", J["head"] + (0, 0.016, -0.012), J["head"] + (0, 0.05, -0.025), "head")
        bone("tail", J["tail"], J["tail"] + (0, -0.02, 0), "pelvis")
        for s, t in ((1, "R"), (-1, "L")):
            m = np.array((s, 1, 1))
            for n, (at, d, long) in self.tail.items():
                bone(n + t, at * m, (at + d * 0.05) * m, "tail")
            bone("hum" + t, J["shoulder"] * m, J["elbow"] * m, "pelvis")
            bone("fore" + t, J["elbow"] * m, J["wrist"] * m, "hum" + t)
            bone("hand" + t, J["wrist"] * m, J["tip"] * m, "fore" + t)
            for n, (on, at, d, long) in self.F.items():
                bone(n + t, at * m, (at + d * 0.05) * m, on + t)
            bone("fem" + t, J["hip"] * m, J["knee"] * m, "pelvis")
            bone("tib" + t, J["knee"] * m, J["ankle"] * m, "fem" + t)
            bone("tar" + t, J["ankle"] * m, J["foot"] * m, "tib" + t)
            bone("foot" + t, J["foot"] * m, (J["foot"] + self.upright(0, 0.012, 0)) * m, "tar" + t)
            for n in self.toes:
                a, b = self.toe(n)
                bone("a_" + n + t, a * m, b * m, "foot" + t)
        return heads, tails, parents


class Poser:
    def __init__(self, sp):
        self.sp, self.J, self.worst = sp, sp.J, 0

    # ------------------------------------------------------------ the parts of it
    def wing(self, out, s, fold=0.0, flex=0.0, up=0.0, elbow=0.0, wrist=0.0, twist=0.0, sweep=0.0, fingers=0.0, part=1.0, hold=None):
        """As the eagle's: fold: 0 spread, 1 against the body. flex: drawn in, but flat. up, elbow, wrist: degrees raised at each joint. twist: leading edge up.
        sweep: degrees brought forward. fingers: how far the ends of the wing bend up. hold: how far the hand is folded, if not as the rest."""
        sp, t = self.sp, "R" if s > 0 else "L"
        put = (lambda n, q: out.__setitem__(n + t, q)) if s > 0 else (lambda n, q: out.__setitem__(n + t, mirror(q)))
        net = {k: v * flex for k, v in sp.flex.items()}
        flat = {"hum": rot(Y, -up) @ rot(Z, net["hum"] + sweep) @ rot(X, twist), "fore": rot(Y, -elbow) @ rot(Z, net["fore"] - net["hum"]), "hand": rot(Y, -wrist) @ rot(Z, net["hand"] - net["fore"])}
        h = fold if hold is None else hold
        k = {"hum": smooth(0, 1, fold), "fore": smooth(0, 1, fold), "hand": smooth(0, 1, h)}
        for n, q in flat.items():
            put(n, q.slerp(sp.folded[n], k[n]))
        for n, (on, at, d, long) in sp.F.items():
            i = int(n[1:])
            bend = 0
            if n[0] == "P":
                turn, bend = -flex * lerp(13, 56, (i - 1) / 9) - net["hand"] + (1 - part) * lerp(0, -20, (i - 1) / 9), fingers * max(0, (i - 2) / 8) * 0.7
            elif n[0] == "S":
                turn = -flex * lerp(9, 0, (i - 1) / (sp.s_n - 1)) - net["fore"]
            else:
                turn = -net["hum"] * 0.9 - sweep
            put(n, (rot(Z, turn) @ rot(Vector((d[1], -d[0], 0)), bend)).slerp(sp.folded[n], k[on]))

    def tail(self, out, open_=0.0, pitch=0.0, yaw=0.0, roll=0.0):
        """open_: 0 shut, 1 as sculpted, 3 a full fan."""
        out["tail"] = rot(X, pitch) @ rot(Z, yaw) @ rot(Y, roll)
        for i in range(self.sp.tail_n):
            a = (1.5 + self.sp.tail_open * i) * (open_ - 1)
            out[f"R{i + 1}R"], out[f"R{i + 1}L"] = rot(Z, a), rot(Z, -a)

    def neck(self, out, body, up=70, look=0.0, yaw=0.0, tip=0.0, reach=(0.45, 0.85, 1.0)):
        """The neck to rise at `up` degrees in the world, the head to look `look` degrees above level, turned by yaw and tipped sideways."""
        way = body.inverted() @ rot(X, up - self.sp.neck_rest)
        prev = NONE
        for n, k in zip(("neck1", "neck2", "neck3"), reach):
            q = rot(Z, yaw * k * 0.42) @ Quaternion(way.axis, (way.angle if way.angle < math.pi else way.angle - math.tau) * k)
            out[n] = prev.inverted() @ q
            prev = q
        out["head"] = prev.inverted() @ body.inverted() @ (rot(Z, yaw) @ rot(X, look) @ rot(Y, tip)) @ rot(X, self.sp.face)

    def leg(self, out, P, s, at, lean=0.0, foot=NONE):
        """A foot set down at `at` (where its joint is, in the world), the shank leaning back by `lean` degrees."""
        t, J, turn = "R" if s > 0 else "L", self.J, self.sp.turn
        m = lambda k: Vector((J[k][0] * s, J[k][1], J[k][2]))  # noqa: E731
        body = out.get("pelvis", NONE)
        shank = rot(X, lean) @ turn
        ankle, hip = Vector(at) + shank @ (m("ankle") - m("foot")), P + body @ m("hip")
        a, b, want = (m("knee") - m("hip")).length, (m("ankle") - m("knee")).length, ankle - hip
        self.worst = max(self.worst, want.length / (a + b))
        D = min(max(want.length, abs(a - b) * 1.02), (a + b) * 0.995)
        ahead = body @ Vector((0, 1, 0)) + Vector((0.28 * s, 0.35, 0))
        ahead = (ahead - want * (ahead.dot(want) / want.length_squared)).normalized()
        c = (a * a + D * D - b * b) / (2 * a * D)
        knee = hip + want.normalized() * (a * c) + ahead * (a * math.sqrt(max(0, 1 - c * c)))

        def aim(v, w, q):
            return (q @ v).rotation_difference(w) @ q
        fem = aim(m("knee") - m("hip"), knee - hip, turn)
        tib = aim(m("ankle") - m("knee"), ankle - knee, turn)
        out["fem" + t], out["tib" + t], out["tar" + t], out["foot" + t] = body.inverted() @ fem, fem.inverted() @ tib, tib.inverted() @ shank, shank.inverted() @ foot @ turn

    def carried(self, out, s, fem, tib, tar, foot):
        t = "R" if s > 0 else "L"
        out["fem" + t], out["tib" + t], out["tar" + t], out["foot" + t] = rot(X, fem), rot(X, tib - fem), rot(X, tar - tib), rot(X, foot - tar)

    def grip(self, out, s, a):
        """Toes curled down, a degrees."""
        t = "R" if s > 0 else "L"
        for n, (deg, *_) in self.sp.toes.items():
            r = math.radians(deg)
            axis = self.sp.turn.inverted() @ Vector((math.cos(r), -math.sin(r), 0))
            out["a_" + n + t] = rot(axis if s > 0 else Vector((axis.x, -axis.y, -axis.z)), -a)

    def tucked(self, out, k=1.0):
        for s in (-1, 1):
            self.carried(out, s, *(a * k for a in self.sp.tuck))
            self.grip(out, s, 40 * k)

    def stood(self, pitch, at=(0, 0, 0), lean=0.0, grip=10, roll=0.0, yaw=0.0):
        """Standing, its trunk pitched so. Returns the pose so far, and where the trunk is."""
        out, P, f = {"pelvis": rot(Z, yaw) @ rot(X, pitch) @ rot(Y, roll)}, Vector((0, 0, self.sp.sole)) + Vector(at), self.foot()
        for s in (-1, 1):
            self.leg(out, P, s, (f.x * s, f.y, f.z), lean)
            self.grip(out, s, grip)
        return out, P

    def foot(self):
        """Where the right foot's joint is, standing, from the ground beneath the trunk."""
        return self.sp.turn @ Vector(self.J["foot"]) + Vector((0, 0, self.sp.sole))

    def shut(self, out, ease=0.0):
        for s in (-1, 1):
            self.wing(out, s, fold=1 - ease)

    # ------------------------------------------------------------ standing: `own` is how steep the trunk is, `high` how the neck rises
    own, high, tailed = 45, 72, -3                    # and how far the tail's held up from its line (up: less than 0)

    def glances(self, u, steps, quick=0.02):
        """The head going from one thing to the next in quick turns: (when, yaw, look, tip)."""
        yaw = look = tip = 0.0
        for at, y, p, t in steps:
            k = smooth(at, at + quick, u)
            yaw, look, tip = lerp(yaw, y, k), lerp(look, p, k), lerp(tip, t, k)
        return yaw, look, tip

    LOOKS = ((0.08, 38, 2, 0), (0.20, 22, -10, 16), (0.33, -30, 4, 0), (0.46, -58, -4, -8), (0.58, -12, 8, 0), (0.70, 30, -14, 20), (0.80, 50, 0, 0), (0.92, 0, 0, 0))

    def perch(self, u):
        br, settle = sin(u * 4), math.exp(-(((u - 0.64) / 0.02) ** 2))
        yaw, look, tip = self.glances(u, self.LOOKS)
        out, P = self.stood(self.own + 0.8 * br + 3 * settle, (0, 0.002 * sin(u), 0.003 * settle))
        self.shut(out, 0.10 * settle + 0.003 * br + 0.003)
        self.tail(out, 0.3 + 0.5 * settle, pitch=self.tailed + br - 8 * settle, yaw=4 * sin(8 * u) * settle)
        self.neck(out, out["pelvis"], up=self.high, look=look, yaw=yaw, tip=tip)
        return out, P

    def preen(self, u):
        a, b = smooth(0.05, 0.13, u) * (1 - smooth(0.42, 0.49, u)), smooth(0.56, 0.64, u) * (1 - smooth(0.90, 0.98, u))
        nib, draw = (a + b) * max(0, sin(u * 30)), sin(u * 5)
        out, P = self.stood(self.own + 2 * a, (0, 0, 0), roll=-4 * b)
        self.shut(out, 0.02 + 0.10 * b)
        self.tail(out, 0.4 + 0.5 * b, pitch=self.tailed - 4 * b)
        self.neck(out, out["pelvis"], up=self.high - 8 * a - 6 * b, look=-(96 + 8 * draw) * a - (40 + 10 * draw) * b, yaw=14 * a - 128 * b, reach=(0.5, 0.9 + 0.3 * a, 1.0 + 0.2 * a))
        out["jaw"] = rot(X, -8 * nib)
        return out, P

    def peck(self, u):
        """At something on the ground: three quick stabs and a tug, and up again to look about."""
        k = min(u / 0.62, 1) * 3 % 1.0 if u < 0.62 else 0.0
        over = smooth(0, 0.07, u) * (1 - smooth(0.60, 0.70, u))
        stab = over * smooth(0.10, 0.28, k) * (1 - smooth(0.50, 0.85, k))
        yaw = 34 * (smooth(0.74, 0.76, u) - smooth(0.94, 0.97, u)) - 60 * (smooth(0.84, 0.86, u) - smooth(0.94, 0.97, u))
        gulp = smooth(0.66, 0.70, u) * (1 - smooth(0.72, 0.78, u))
        out, P = self.stood(self.own - (self.own - 2) * 0.75 * over - 26 * stab, (0, -0.010 * over - 0.012 * stab, -0.014 * over - 0.020 * stab))
        self.shut(out, 0.03 * over + 0.03 * stab)
        self.tail(out, 0.35, pitch=self.tailed + 8 * over)
        self.neck(out, out["pelvis"], up=lerp(lerp(self.high, 30, over), -62, stab), look=lerp(lerp(0, -34, over), -82, stab) + 30 * gulp, yaw=yaw + 9 * sin(u * 3) * over)
        out["jaw"] = rot(X, -10 * over * smooth(0.2, 0.3, k) * (1 - smooth(0.34, 0.44, k)) - 8 * gulp * max(0, sin(u * 40)))
        return out, P

    GAIT = dict(v=0.5, T=0.62, down=0.60, lift=0.032, sway=0.010, nod=5)

    def walk(self, u):
        g, f, body = self.GAIT, self.foot(), self.own * 0.62
        long = g["v"] * g["T"]
        out = {"pelvis": rot(Z, 5 * sin(u + 0.05)) @ rot(X, body + 1.5 * sin(2 * u)) @ rot(Y, 5 * sin(u + 0.02))}
        P = Vector((g["sway"] * sin(u + 0.02), 0, self.sp.sole - 0.008 + 0.004 * cos(2 * (u - 0.31))))
        for s, at in ((1, 0.0), (-1, 0.5)):
            q = (u - at) % 1.0
            if q < g["down"]:
                y, z, lean, curl, tilt = long * (g["down"] / 2 - q), 0.0, lerp(24, -30, q / g["down"]), 0, 0
            else:
                k = (q - g["down"]) / (1 - g["down"])
                w = math.sin(math.pi * k)
                y, z, curl, tilt = long * lerp(-g["down"] / 2, g["down"] / 2, smooth(0, 1, k)), g["lift"] * w ** 0.9, 30 * w, -38 * math.sin(math.pi * min(k * 1.25, 1))
                lean = lerp(-30, 24, smooth(0, 1, k)) - 18 * w
            self.leg(out, P, s, (f.x * 0.72 * s, f.y + y, f.z + z), lean, rot(X, tilt))
            self.grip(out, s, curl)
        self.shut(out, 0.01 + 0.01 * sin(2 * u))
        self.tail(out, 0.3, pitch=4, yaw=-5 * sin(u))
        n = sin(2 * u + 0.10)                                                         # the head thrust forward at each step, and held while the body catches up
        self.neck(out, out["pelvis"], up=self.high - 12 + g["nod"] * 1.6 * n, look=-4)
        return out, P

    # ------------------------------------------------------------ flying
    BEAT = dict(up=34, high=7, flex=0.62, wrist=17, fingers=26)

    def beat(self, out, u, hard=1.0, fold=0.0):
        g, high = self.BEAT, cos(u)
        down, rise = max(0, sin(u)), max(0, -sin(u))
        for s in (-1, 1):
            self.wing(out, s, fold=fold, flex=g["flex"] * rise ** 0.9 + 0.05, up=(g["high"] + g["up"] * high) * hard, elbow=(-4 + 9 * cos(u - 0.10)) * hard,
                      wrist=(g["wrist"] * cos(u - 0.20) - 6) * hard, twist=-9 * down * hard + 13 * rise * hard, sweep=7 * sin(u - 0.12) * hard, fingers=(g["fingers"] * down - 10 * rise) * hard, part=0.85 + 0.15 * down - 0.3 * rise)

    def flying(self, pitch, z=0.0, y=0.0, up=4, look=-3, yaw=0.0, roll=0.0, legs=1.0, tail=(0.8, 0, 0)):
        out = {"pelvis": rot(X, pitch) @ rot(Y, roll)}
        self.neck(out, out["pelvis"], up=up, look=look, yaw=yaw)
        self.tail(out, tail[0], pitch=tail[1], yaw=tail[2])
        self.tucked(out, legs)
        return out, Vector((0, y, z))

    def flap(self, u):
        out, P = self.flying(4 - 2 * cos(u - 0.1), z=-0.014 * sin(u - 0.02), tail=(0.6, -4 + 4 * sin(u - 0.1), 0))
        self.beat(out, u)
        return out, P

    GLIDE = dict(up=4, elbow=1, wrist=-2, flex=0.06, fingers=16, sweep=3, tail=1.9)

    def soar(self, u):
        g, a, b = self.GLIDE, sin(u), sin(2 * u + 0.2)
        roll = 6 * a + 2 * b
        yaw = 34 * (smooth(0.15, 0.18, u) - smooth(0.40, 0.43, u)) - 40 * (smooth(0.58, 0.61, u) - smooth(0.84, 0.87, u))
        down = 24 * (smooth(0.15, 0.18, u) - smooth(0.40, 0.43, u)) + 30 * (smooth(0.58, 0.61, u) - smooth(0.84, 0.87, u))
        out, P = self.flying(2, z=0.006 * b, look=-3 - down, yaw=yaw, roll=roll, tail=(g["tail"], 1 + 2 * b, 9 * sin(u - 0.08)))
        for s in (-1, 1):
            self.wing(out, s, flex=g["flex"] + 0.05 * (1 + s * a), up=g["up"] + 1.4 * b - s * 1.4 * a, elbow=g["elbow"], wrist=g["wrist"] + b, twist=2 + 1.5 * s * a, sweep=g["sweep"], fingers=g["fingers"] + 3 * b)
        return out, P

    def _leave(self, t, start, base, path, legs):
        """Off, wings open and beating: t s in, the wings opened by `start`."""
        y, z = path(t, base)
        q = max(0.0, t - start)
        go = smooth(start - 0.12, start + 0.02, t)
        pitch = lerp(self.own if legs else 6, 30, smooth(0, start, t)) + 12 * go * (1 - smooth(0.1, 0.5, q)) - 22 * smooth(0.25, 0.8, q)
        out = {"pelvis": rot(X, pitch)}
        self.neck(out, out["pelvis"], up=lerp(self.high, 10, smooth(0.05, 0.6, t)), look=0)
        self.tail(out, 0.35 + 1.5 * go * (1 - smooth(0.4, 0.9, q)) + 0.3 * smooth(0.5, 0.9, q), pitch=-4 - 14 * go * (1 - smooth(0.2, 0.7, q)))
        return out, Vector((0, y, z)), q

    def _beats(self, out, t, start, every):
        self.beat(out, max(0.0, (t - start) / every), lerp(1.45, 1.0, smooth(0.35, 1.1, t)), 1 - smooth(start - 0.16, start, t))

    EVERY = 8                                                                          # frames to a wingbeat

    def takeoff(self, u):
        t, f, sp = u * TAKEOFF, self.foot(), self.sp
        out, P, q = self._leave(t, 0.28, sp.sole, path_takeoff, True)
        stand, air = dict(out), {}
        for s in (-1, 1):
            self.leg(stand, P if t < 0.29 else Vector((0, 0.062, sp.sole + 0.028)), s, (f.x * s, f.y, f.z), lerp(0, -30, smooth(0.12, 0.29, t)), rot(X, -36 * smooth(0.21, 0.29, t)))
            self.grip(stand, s, 10)
        k = smooth(0.28, 0.85, t)
        for s in (-1, 1):
            self.carried(air, s, *(lerp(a, b, k) for a, b in zip((sp.tuck[0] * 0.3, -20, -30, -50), sp.tuck)))
            self.grip(air, s, 30 + 10 * k)
        off = smooth(0.27, 0.32, t)
        for n in air:
            out[n] = stand[n].slerp(air[n], off)
        self._beats(out, t, 0.27, self.EVERY / FPS * 1.02)
        return out, P

    def rise(self, u):
        """Up off the water, its feet pattering."""
        t = u * RISE
        out, P, q = self._leave(t, 0.14, self.sp.afloat, path_rise, False)
        k = smooth(0.45, 0.95, t)
        for s in (-1, 1):
            run = (1 - k) * 26 * sin(t * 4 + (0.25 if s > 0 else 0.75))
            self.carried(out, s, *(lerp(a, b, k) for a, b in zip((self.sp.tuck[0] * 0.4 + 0.4 * run, 6 + run, -10 + run, -26 + run), self.sp.tuck)))
            self.grip(out, s, 20 * k)
        self._beats(out, t, 0.14, self.EVERY / FPS * 1.02)
        return out, P

    def _come(self, t, base, path, legs):
        """In to land: the body stood on its tail, wings beating forward, feet first; then the wings shut one over the other."""
        sp, near = self.sp, smooth(0.05, 0.62, t)
        done = smooth(TOUCH + 0.02, TOUCH + 0.50, t)
        y, z = path(t, base)
        P = Vector((0, y, z))
        top = 52 if legs else 38
        rest = self.own if legs else 3
        out = {"pelvis": rot(X, lerp(lerp(6, top, near), rest, done))}
        self.neck(out, out["pelvis"], up=lerp(lerp(6, 50, near), self.high, done), look=-10 * (1 - done))
        fan = near * (1 - smooth(TOUCH + 0.05, TOUCH + 0.40, t))
        self.tail(out, 0.7 + 2.0 * fan - 0.4 * done, pitch=-4 - 22 * fan)
        fwd = smooth(0.20, 0.72, t)
        air = {}
        for s in (-1, 1):
            self.carried(air, s, *(lerp(a, b, fwd) for a, b in zip(sp.tuck, sp.fwd)))
            self.grip(air, s, lerp(40, -8, fwd))
        if legs:
            stand, f = dict(out), self.foot()
            for s in (-1, 1):
                self.leg(stand, P if t > TOUCH - 0.08 else Vector((0, -0.06, sp.sole)), s, (f.x * s, f.y, f.z), 0)
                self.grip(stand, s, 10)
            on = smooth(TOUCH - 0.07, TOUCH, t)
            for n in air:
                out[n] = air[n].slerp(stand[n], on)
        else:
            under = {}
            self.afloat(under)
            for n in air:
                out[n] = air[n].slerp(under[n], smooth(TOUCH, TOUCH + 0.25, t))
        fold = smooth(TOUCH + 0.08, TOUCH + 0.50, t)
        glide, flap, own = {}, {}, {}
        for s in (-1, 1):
            self.wing(glide, s, flex=0.12, up=8 + 16 * near, elbow=2, wrist=4, twist=4 + 12 * near, sweep=4 + 8 * near, fingers=18 + 16 * near)
            self.wing(own, s, fold=fold, flex=0.12 * (1 - fold), up=36 * (1 - fold), elbow=6, wrist=8, twist=8, sweep=12 * (1 - fold), fingers=16 * (1 - fold), hold=smooth(TOUCH + 0.02, TOUCH + 0.40, t))
        self.beat(flap, (t - 0.30) / (self.EVERY / FPS), 0.9)
        beating, shut_ = smooth(0.18, 0.34, t) * (1 - smooth(TOUCH - 0.04, TOUCH + 0.08, t)), smooth(TOUCH - 0.02, TOUCH + 0.12, t)
        for n in glide:
            out[n] = glide[n].slerp(flap[n], beating).slerp(own[n], shut_)
        return out, P

    def land(self, u):
        return self._come(u * LAND, self.sp.sole, path_land, True)

    def settle(self, u):
        return self._come(u * SETTLE, self.sp.afloat, path_settle, False)

    # ------------------------------------------------------------ on the water
    def afloat(self, out, u=0.0, hard=0.0):
        for s in (-1, 1):
            k = hard * 24 * sin(u + (0.0 if s > 0 else 0.5))
            self.carried(out, s, -10 - self.sp.stand * 0.2, -4 + 0.3 * k, 14 + k, 6 + k)
            self.grip(out, s, 0)

    def once(self, fn):
        """A clip that isn't a loop: animate() comes back to 0 for the last frame, where this gives the end."""
        begun = []

        def at(u):
            q = 1.0 if u == 0 and begun else u
            begun.append(u)
            return fn(q)
        return at
