"""How a red squirrel moves: quick, in starts and stops, on the ground, on a limb and on the trunk of a tree.

Everything is in the larger-than-life metres of squirrel.py (five to one). +X its right, +Y ahead, +Z away from what it stands on: on a
trunk that is out of the bark, so the game turns the whole animal and these clips needn't know. Every foot is told where to be and the leg
is bent to reach it; the head and tail are told which way to point, whatever the back is doing.
"""
import math

from mathutils import Matrix, Quaternion, Vector
import numpy as np

import bigfoot_moves as B
from bigfoot_moves import X, Y, Z, cos, rot, sin, smooth

FPS = B.FPS = 60
SCALE = 0.2

J = {k: np.array(v, dtype=float) for k, v in {      # the right side; the left is its mirror
    "pelvis": (0, -0.260, 0.262), "loin": (0, -0.110, 0.285), "chest": (0, 0.050, 0.285), "neck": (0, 0.215, 0.290), "head": (0, 0.315, 0.338), "jaw": (0, 0.365, 0.292),
    "scap": (0.036, 0.120, 0.335), "shoulder": (0.070, 0.212, 0.232), "elbow": (0.090, 0.112, 0.135), "wrist": (0.086, 0.200, 0.034), "ballF": (0.088, 0.250, 0.012), "tipF": (0.090, 0.305, 0.004),
    "hip": (0.058, -0.262, 0.232), "knee": (0.116, -0.098, 0.150), "ankle": (0.104, -0.302, 0.040), "ballH": (0.110, -0.150, 0.013), "tipH": (0.114, -0.072, 0.004),
    "tail": (0, -0.385, 0.262), "tailTip": (0, -0.985, 0.250), "cone": (0, 0.335, 0.080),
}.items()}
V = {k: Vector(v) for k, v in J.items()}
TAILS = 7
FORE = [("scap", "scap", "shoulder"), ("hum", "shoulder", "elbow"), ("fore", "elbow", "wrist"), ("hand", "wrist", "ballF"), ("fing", "ballF", "tipF")]
HIND = [("fem", "hip", "knee"), ("tib", "knee", "ankle"), ("foot", "ankle", "ballH"), ("toe", "ballH", "tipH")]

# v: m/s in life; T: s a stride; on: when each foot lands (hind left, fore left, hind right, fore right); down: the part it stays down (hind, fore)
GAITS = {
    # flat out over the ground: off both hind feet, stretched through the air, caught on the forefeet one just after the other, the hind feet swung past them
    "bound": dict(v=2.6, T=0.25, on=(0.0, 0.52, 0.02, 0.59), down=(0.22, 0.15), lift=(0.025, 0.09), ahead=(0.03, -0.09), wide=(0.03, -0.02), z=lambda u: 0.022 + 0.056 * cos(u - 0.31), pitch=lambda u: 13 * cos(u - 0.27),
                  arch=lambda u: 4 - 25 * cos(u - 0.33), fling=0.12, head=lambda u: 4 * cos(u - 0.4), tail=(8, 16, 8, 0, -4, -6, -8), wave=9),
    # unhurried: a hop, a hop
    "hop": dict(v=0.8, T=0.34, on=(0.0, 0.52, 0.02, 0.58), down=(0.42, 0.32), lift=(0.035, 0.08), ahead=(0.03, -0.05), wide=(0.03, -0.01), z=lambda u: -0.012 + 0.036 * cos(u - 0.34), pitch=lambda u: 9 * cos(u - 0.32),
                arch=lambda u: 8 - 15 * cos(u - 0.38), fling=0.04, head=lambda u: 3 * cos(u - 0.45), tail=(25, 34, 26, 10, -4, -14, -20), wave=8),
    # up a trunk: low and spread, forefeet together, then hind feet together
    "climb": dict(v=1.0, T=0.20, on=(0.0, 0.50, 0.04, 0.55), down=(0.42, 0.38), lift=(0.055, 0.055), ahead=(-0.03, 0.02), wide=(0.075, 0.055), z=lambda u: -0.075 + 0.012 * cos(2 * u), pitch=lambda u: 4 * cos(u - 0.30),
                  arch=lambda u: 1 - 13 * cos(u - 0.36), fling=0.0, head=lambda u: 14 + 2 * cos(u), tail=(4, 5, 3, 0, 0, 2, 4), wave=6),
}
SPEEDS = {n: g["v"] for n, g in GAITS.items()}
FLAGS = (52, 100, 122, 118, 92, 60, 30)              # the tail as it's best known: up over the back, its end rolled outward


def skeleton():
    heads, tails, parents = {}, {}, {}

    def bone(n, a, b, parent):
        heads[n], tails[n], parents[n] = tuple(a), tuple(b), parent
    bone("root", (0, 0, 0), (0, 0.15, 0), None)
    bone("pelvis", J["pelvis"], J["loin"], "root")
    bone("loin", J["loin"], J["chest"], "pelvis")
    bone("chest", J["chest"], J["neck"], "loin")
    bone("neck", J["neck"], J["head"], "chest")
    bone("head", J["head"], J["head"] + (0, 0.17, -0.06), "neck")
    bone("jaw", J["jaw"], J["jaw"] + (0, 0.10, -0.04), "head")
    bone("cone", J["cone"], J["cone"] + (0.09, 0, 0), "chest")
    for i in range(TAILS):
        a, b = (J["tail"] + (J["tailTip"] - J["tail"]) * k / TAILS for k in (i, i + 1))
        bone(f"tail{i + 1}", a, b, f"tail{i}" if i else "pelvis")
    for s, t in ((1, "R"), (-1, "L")):
        m = np.array((s, 1, 1))
        bone("ear" + t, J["head"] + (0.044 * s, 0.018, 0.050), J["head"] + (0.075 * s, 0.0, 0.15), "head")
        for chain, top in ((FORE, "chest"), (HIND, "pelvis")):
            for n, a, b in chain:
                bone(n + t, J[a] * m, J[b] * m, top)
                top = n + t
    return heads, tails, parents


def rig(parents, heads, tails):
    ob = B.rig(parents, heads, tails)
    ob.data.name = "squirrel"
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


def steps(u, looks, quick=0.012):
    """A glance here, a glance there: the value holds, then snaps to the next. looks: (when, value)."""
    v = looks[-1][1]
    for (at, to), (_, was) in zip(looks, [looks[-1], *looks]):
        v += (to - was) * smooth(at, at + quick, u)
    return v


def pulse(u, at, w):
    return math.exp(-(((u - at) / w) ** 2))


class Poser:
    def __init__(self):
        self.heads, _, self.parents = skeleton()
        self.heads = {k: Vector(v) for k, v in self.heads.items()}
        self.worst = 0

    def where(self, out, P, name):
        """A bone's place and turn, given the pose so far."""
        if name == "root":
            return Vector((0, 0, 0)), Quaternion()
        up = self.parents[name]
        p, q = self.where(out, P, up)
        at = p + q @ (self.heads[name] - self.heads[up])
        return (at + P if name == "pelvis" else at), q @ out.get(name, Quaternion())

    # ------------------------------------------------------------ legs
    def reach(self, out, P, names, top, joints, to, pole):
        """Bend a two-boned limb so that it ends at `to`, its middle joint toward `pole`. Returns the lower bone's turn."""
        a, b, c = joints
        r, Q = self.where(out, P, top)
        r = r + Q @ (a - self.heads[top])
        l1, l2, d = (b - a).length, (c - b).length, to - r
        self.worst = max(self.worst, d.length / (l1 + l2))
        D = min(max(d.length, abs(l1 - l2) * 1.05), (l1 + l2) * 0.998)
        d = d.normalized()
        side = pole - d * pole.dot(d)
        side = side.normalized()
        x = (l1 * l1 - l2 * l2 + D * D) / (2 * D)
        mid = r + d * x + side * math.sqrt(max(l1 * l1 - x * x, 0))
        n0, n1 = (c - a).cross(b - a), d.cross(side)
        up = (framed(mid - r, n1) @ framed(b - a, n0).transposed()).to_quaternion()
        low = (framed(r + d * D - mid, n1) @ framed(c - b, n0).transposed()).to_quaternion()
        out[names[0]], out[names[1]] = Q.inverted() @ up, up.inverted() @ low
        return low

    def leg(self, out, P, s, w, at=(0, 0, 0), heel=0.0, yaw=0.0, toes=0.0, curl=0.0, scap=0.0, pole=None, free=None):
        """Set the ball of a foot `at` (off from where it stands), the heel raised so many degrees, the foot turned out by yaw. free: (place of
        the wrist, turn of the hand) instead, for a hand in the air."""
        t = "R" if s > 0 else "L"
        m = lambda k: Vector((V[k].x * s, V[k].y, V[k].z))  # noqa: E731
        fore = w == "F"
        ends, ball = ("wrist", "ballF") if fore else ("ankle", "ballH"), "ballF" if fore else "ballH"
        if free:
            to, Qf = free
            Qt = Qf @ rot(X, -curl)
        else:
            turn = rot(Z, -yaw * s)
            Qf = turn @ rot(X, -heel)
            to = m(ball) + Vector((at[0] * s, at[1], at[2])) + Qf @ (m(ends[0]) - m(ball))
            Qt = turn @ rot(X, toes)
        if fore:
            out["scap" + t] = rot(X, scap)
            low = self.reach(out, P, ("hum" + t, "fore" + t), "scap" + t, (m("shoulder"), m("elbow"), m("wrist")), to, Vector(pole or (0.45 * s, -1, 0.15)))
            out["hand" + t], out["fing" + t] = low.inverted() @ Qf, Qf.inverted() @ Qt
        else:
            low = self.reach(out, P, ("fem" + t, "tib" + t), "pelvis", (m("hip"), m("knee"), m("ankle")), to, Vector(pole or (0.45 * s, 1, 0.45)))
            out["foot" + t], out["toe" + t] = low.inverted() @ Qf, Qf.inverted() @ Qt

    # ------------------------------------------------------------ head, ears, tail
    def look(self, out, P, pitch=0.0, yaw=0.0, tilt=0.0, share=0.5):
        """Which way the face points, whatever the body does: pitch 0 is level, + up."""
        Qc = self.where(out, P, "chest")[1]
        want = rot(Z, yaw) @ rot(X, pitch) @ rot(Y, tilt)
        half = Qc.slerp(want, share)
        out["neck"] = Qc.inverted() @ half
        out["head"] = half.inverted() @ want

    def ear(self, out, s, back=0.0, out_=0.0):
        out["earR" if s > 0 else "earL"] = rot(Y, out_ * s) @ rot(X, back)

    def tail(self, out, P, lift, side=0.0, sway=0.0):
        """lift: degrees each joint of it points up from straight behind (90 up, 180 forward over the back); side: all of it to one side; sway: more so to its end."""
        q0 = self.where(out, P, "pelvis")[1]
        for i, a in enumerate(lift):
            k = (i + 1) / TAILS
            q = rot(Z, side * min(1, k * 2)) @ rot(Y, sway * k) @ rot(X, -a) @ rot(Z, sway * k)
            out[f"tail{i + 1}"] = q0.inverted() @ q
            q0 = q

    # ------------------------------------------------------------ going somewhere
    def gait(self, u, g):
        out, stride = {}, g["v"] * g["T"] / SCALE
        P = Vector((0, 0, g["z"](u)))
        pitch, arch = g["pitch"](u), g["arch"](u)
        out["pelvis"] = rot(X, pitch + arch)                                      # turned about the middle of the trunk
        mid = Vector((0, -0.03, 0.27))
        P += mid + out["pelvis"] @ (V["pelvis"] - mid) - V["pelvis"]
        P.z += 0.0010 * arch
        P.y += 0.0011 * arch                                                      # rounding its back brings the hips forward
        out["loin"], out["chest"] = rot(X, -arch * 0.95), rot(X, -arch * 0.75)
        for i, (s, w) in enumerate(((-1, "H"), (-1, "F"), (1, "H"), (1, "F"))):
            n = 0 if w == "H" else 1
            down, ahead = g["down"][n], g["ahead"][n]
            q = (u - g["on"][i]) % 1.0
            r = stride * down
            front, back = ahead + r / 2, ahead - r / 2
            off = (62, 55)[n]
            if q < down:
                q /= down
                y, up = front - r * q, 0.0
                heel = (14 if n == 0 else 4) + (off - 14) * smooth(0.45, 1.0, q)
                toes = 0
            else:
                q = (q - down) / (1 - down)
                y = back + (front - back) * smooth(0.0, 0.94, q)
                up = g["lift"][n] * math.sin(math.pi * q ** 0.8) ** 1.2
                away = pulse(q, 0.16, 0.13)                                        # flung out behind as it leaves, not left hanging
                y, up = y - g["fling"] * away, up + max(P.z, 0) * math.sin(math.pi * q) ** 0.5 + g["fling"] * 0.35 * away
                heel = off * (1 - smooth(0.05, 0.70, q)) + 14 * (1 - n) * smooth(0.5, 1, q) - 12 * n * pulse(q, 0.85, 0.12)
                toes = -30 * pulse(q, 0.25, 0.2)
            self.leg(out, P, s, w, (g["wide"][n], y, up), heel=heel, toes=toes, yaw=8 if g["wide"][n] < 0.05 else 24, scap=22 * (y - ahead) / (r / 2 + 1e-6))
        self.look(out, P, g["head"](u))
        for s in (-1, 1):
            self.ear(out, s, back=16)
        self.tail(out, P, [a + g["wave"] * (0.4 + 0.12 * i) * sin(u - 0.1 - 0.09 * i) for i, a in enumerate(g["tail"])])
        return out, P

    # ------------------------------------------------------------ on four feet
    def four(self, out, P, wide=0.0, hind=(0, 0), fore=(0, 0), flat=10):
        for s in (-1, 1):
            self.leg(out, P, s, "H", (0.012 + wide, hind[s > 0], 0), heel=flat, yaw=14 + 160 * wide)
            self.leg(out, P, s, "F", (wide * 0.7, fore[s > 0], 0), heel=2, yaw=6 + 160 * wide, scap=fore[s > 0] * 60)

    def flicked(self, lift, beats, u, hard=26, w=0.012):
        """The tail jerked once at each beat; the jerk runs out along it."""
        return [a + hard * (0.35 + 0.13 * i) * sum(pulse(u, b + 0.004 * i, w) - 0.45 * pulse(u, b + 0.03 + 0.004 * i, w * 1.6) for b in beats) for i, a in enumerate(lift)]

    def stand(self, u):
        """Eight seconds on all fours, alert: dead still, but for looks that snap from one thing to the next, and the tail."""
        out, br = {}, sin(u * 16)
        yaw = steps(u, ((0.10, 34), (0.27, 6), (0.44, -42), (0.52, -18), (0.72, 20), (0.90, 0)))
        lift = steps(u, ((0.27, 10), (0.52, -6), (0.72, 6), (0.90, 0)))
        P = Vector((0, 0.004 * sin(u), -0.012 + 0.0012 * br))
        out["pelvis"], out["loin"], out["chest"] = rot(X, 22), rot(X, -22 + 0.5 * br), rot(X, -10 + 0.3 * br)
        self.four(out, P, hind=(0.05, 0.01), fore=(-0.10, -0.05))
        self.look(out, P, 4 + lift, yaw, tilt=0.12 * yaw)
        self.ear(out, 1, back=-10 * pulse(u, 0.47, 0.02), out_=12 * pulse(u, 0.3, 0.03))
        self.ear(out, -1, back=-10 * pulse(u, 0.13, 0.02), out_=12 * pulse(u, 0.6, 0.03))
        self.tail(out, P, self.flicked(FLAGS, (0.45, 0.475, 0.73), u, 18, 0.006), sway=5 * sin(u))
        return out, P

    def forage(self, u):
        """Six seconds with its nose in the moss: sniffing here, there, then both forepaws digging."""
        out = {}
        dig = smooth(0.56, 0.60, u) - smooth(0.80, 0.84, u)
        fast = sin(u * 54)
        P = Vector((0, -0.01 - 0.02 * dig, 0.0))
        nose = lambda: (lambda a: (a[0] + a[1] @ (rot(X, -17) @ Vector((0, 0.236, -0.020)))).z)(self.where(out, P, "head"))  # noqa: E731
        yaw = steps(u, ((0.10, 24), (0.22, 10), (0.36, -22), (0.50, -4), (0.90, 0)), 0.03) * (1 - dig)
        lo, hi = -40.0, 30.0
        for _ in range(16):                                                       # the chest let down until the nose is in the moss
            a = (lo + hi) / 2
            out["pelvis"], out["loin"], out["chest"] = rot(X, 6 + a * 0.3), rot(X, a * 0.4), rot(X, a * 0.3 + 1.2 * dig * fast)
            self.look(out, P, -44 + 2.5 * sin(u * 42) * (1 - dig), yaw, share=0.55)
            lo, hi = (lo, a) if nose() > 0.020 + 0.018 * dig else (a, hi)
        for s in (-1, 1):
            self.leg(out, P, s, "H", (0.02, 0.03 * s, 0), heel=8, yaw=16)
            beat = sin(u * 54 + (0.25 if s > 0 else -0.25))
            self.leg(out, P, s, "F", (0.01 - 0.02 * dig, 0.03 * s * (1 - dig) + dig * (0.03 + 0.055 * beat), dig * 0.03 * max(cos(u * 54 + (0.25 if s > 0 else -0.25)), 0)), heel=6 + 26 * dig * (0.5 - 0.5 * beat), toes=0, scap=-6)
        for s in (-1, 1):
            self.ear(out, s, back=8)
        self.tail(out, P, [30 + 3 * dig * fast, 48, 46, 30, 12, -2, -12], side=8 * sin(u), sway=6 * sin(u * 2))
        return out, P

    # ------------------------------------------------------------ sitting up
    def upright(self, u, lean=0.0, breath=16):
        """On its haunches, its back rounded, the tail laid up along it."""
        out, br = {}, sin(u * breath)
        P = Vector((0, -0.010, -0.092))
        out["pelvis"], out["loin"], out["chest"] = rot(X, 58 - lean * 0.3), rot(X, 2 - lean * 0.4 + 0.5 * br), rot(X, -4 - lean * 0.3 + 0.4 * br)
        for s in (-1, 1):
            self.leg(out, P, s, "H", (0.022, 0.060, 0), heel=0, yaw=16, pole=(0.75 * s, 1, 0.9))
        return out, P

    def held(self, out, P, s, at, turn=None, curl=30, pole=None):
        """A hand held in the air, its wrist at `at` measured from the chest as it lies at rest."""
        p, Q = self.where(out, P, "chest")
        self.leg(out, P, s, "F", free=(p + Q @ (Vector((at[0] * s, at[1], at[2])) - V["chest"]), Q @ (turn or Quaternion())), curl=curl, pole=pole or tuple(Q @ Vector((0.55 * s, -0.6, -0.8))))

    def sit(self, u):
        """Seven seconds sitting up with its paws at its chest, looking about."""
        out, P = self.upright(u)
        yaw = steps(u, ((0.12, -36), (0.30, -8), (0.46, 40), (0.66, 14), (0.86, 0)))
        for s in (-1, 1):
            self.held(out, P, s, (0.036, 0.262, 0.135 + 0.002 * sin(u * 14)), rot(Z, 24 * s) @ rot(X, -62), 34)
        self.look(out, P, 6 + steps(u, ((0.30, 8), (0.66, -5), (0.86, 0))), yaw, tilt=0.12 * yaw)
        for s in (-1, 1):
            self.ear(out, s, back=-9 * pulse(u, 0.5 + 0.2 * s, 0.02), out_=6)
        self.tail(out, P, self.flicked((18, 74, 104, 106, 84, 40, -6), (0.47, 0.50), u, 16, 0.007), sway=5 * sin(u))
        return out, P

    def eat(self, u):
        """Six seconds with a spruce cone: turned in the paws, gnawed, turned again, the scales falling."""
        out, P = self.upright(u, lean=14)
        turned = math.floor(u * 6) + smooth(0.62, 0.95, u * 6 % 1)
        gnaw = 1 - (smooth(0.58, 0.66, u * 6 % 1) - smooth(0.90, 1.0, u * 6 % 1))
        out["cone"] = rot(X, turned * 120) @ rot(Z, 5 * sin(turned))
        shake = 0.003 * sin(u * 66) * gnaw
        for s in (-1, 1):
            roll = 16 * sin(turned * 1.0) * (1 - gnaw)
            self.held(out, P, s, (0.066, J["cone"][1] - 0.045 + shake, J["cone"][2] - 0.034 + 0.006 * s * (1 - gnaw)), rot(Z, 34 * s) @ rot(X, 26 + roll * s), 50)
        self.look(out, P, -16 + 5 * (1 - gnaw) + 1.3 * sin(u * 66) * gnaw, 5 * sin(u * 2), tilt=9 * sin(turned * 0.5), share=0.42)
        out["jaw"] = rot(X, -5 - 5 * sin(u * 66) * gnaw)
        for s in (-1, 1):
            self.ear(out, s, back=4 - 12 * pulse(u, 0.4 + 0.15 * s, 0.02))
        if u == 0:
            (h, Qh), (c, Qc) = self.where(out, P, "head"), self.where(out, P, "chest")
            m = h + Qh @ (rot(X, -17) @ Vector((0, 0.236, -0.049)))
            print("eating: the mouth is at", [round(v, 3) for v in Qc.inverted() @ (m - c) + V["chest"]], "as the chest sees it, the cone at", J["cone"])
        self.tail(out, P, [a + 1.0 * sin(u * 66) * gnaw for a in (18, 76, 108, 112, 90, 44, -4)], sway=4 * sin(u))
        return out, P

    def groom(self, u):
        """Four seconds washing its face: both paws licked, then drawn down over the ears and nose, over and over."""
        out, P = self.upright(u, lean=12)
        k = 0.5 - 0.5 * cos(u * 8)                                                # 0 at the mouth, 1 behind the ears
        for s in (-1, 1):
            self.held(out, P, s, (0.034 + 0.030 * math.sin(math.pi * k), 0.372 + 0.034 * k, 0.142 + 0.105 * k), rot(Z, 48 * s) @ rot(X, 46 + 30 * k), 26)
        self.look(out, P, -30 - 16 * k, 4 * sin(u * 2), tilt=14 * sin(u), share=0.42)
        for s in (-1, 1):
            self.ear(out, s, back=22 * smooth(0.5, 1.0, k), out_=16 * smooth(0.5, 1.0, k))
        self.tail(out, P, (18, 74, 104, 106, 84, 40, -6), sway=4 * sin(u))
        return out, P

    # ------------------------------------------------------------ scolding
    BARKS = tuple(0.03 + i / 9 for i in range(9))

    def bark(self, out, u, size=1.0):
        """Each chuck throws the whole animal: the jaw, a jolt of the chest."""
        j = sum(pulse(u, b, 0.011) for b in self.BARKS)
        out["jaw"] = rot(X, -17 * j)
        return j * size

    def scold(self, u):
        """Three seconds on a limb, scolding: a chuck, a jerk of the tail and often a stamp of both hind feet, three to the second."""
        out = {}
        j = self.bark(out, u)
        P = Vector((0, 0.010 * j, -0.030 - 0.010 * j))
        out["pelvis"], out["loin"], out["chest"] = rot(X, 6 + 2 * j), rot(X, -4 - 5 * j), rot(X, 1 - 3 * j)
        for s in (-1, 1):
            up = sum(pulse(u, b - 0.022, 0.010) for i, b in enumerate(self.BARKS) if i % 3 != 2)
            self.leg(out, P, s, "H", (0.02, 0.0, 0.035 * up), heel=10 + 14 * up, yaw=16)
            self.leg(out, P, s, "F", (0.0, 0.02 * s, 0), heel=2, yaw=8)
        self.look(out, P, 2 + 7 * j, 10 + steps(u, ((0.36, 7), (0.72, 0))))
        for s in (-1, 1):
            self.ear(out, s, back=-6 + 10 * j)
        self.tail(out, P, self.flicked(FLAGS, self.BARKS, u, 34, 0.018), sway=4 * sin(u))
        return out, P

    # ------------------------------------------------------------ on a trunk; +Z is out of the bark
    def cling(self, u):
        """Six seconds flat to the trunk, head up it: frozen, then peering round."""
        out, br = {}, sin(u * 14)
        yaw = steps(u, ((0.18, 40), (0.42, 12), (0.60, -36), (0.84, 0)))
        P = Vector((0, 0, -0.085 + 0.0015 * br))
        out["pelvis"], out["loin"], out["chest"] = rot(X, 2), rot(X, -2 + 0.5 * br), rot(X, 5 + 0.4 * br)
        self.four(out, P, wide=0.075, hind=(-0.13, -0.05), fore=(0.09, 0.05), flat=14)
        self.look(out, P, 26 + steps(u, ((0.18, 8), (0.60, 14), (0.84, 0))), yaw, tilt=0.1 * yaw)
        for s in (-1, 1):
            self.ear(out, s, back=-6 * pulse(u, 0.5 + 0.2 * s, 0.03))
        self.tail(out, P, self.flicked((2, 4, 4, 2, 0, 0, 4), (0.61, 0.64), u, 20, 0.008), sway=6 * sin(u))
        return out, P

    def hung(self, out, P, spread=0.075):
        """Head down the trunk, held by the hind feet, which turn right round at the ankle to point back up it."""
        for s in (-1, 1):
            self.leg(out, P, s, "H", (spread, -0.300 + 0.03 * s, 0), heel=12, yaw=158, pole=(1.0 * s, 0.75, 0.30))
            self.leg(out, P, s, "F", (0.055, 0.05 - 0.03 * s, 0), heel=2, yaw=34)

    def scoldDown(self, u):
        """Three seconds head down on the trunk, face lifted square out from the bark, scolding whoever is below."""
        out = {}
        j = self.bark(out, u)
        P = Vector((0, 0.008 * j, -0.080 + 0.006 * j))
        out["pelvis"], out["loin"], out["chest"] = rot(X, 0), rot(X, 5 - 2 * j), rot(X, 15 - 3 * j)
        self.hung(out, P)
        self.look(out, P, 52 + 7 * j, 9 + steps(u, ((0.36, -8), (0.72, 0))), share=0.45)
        for s in (-1, 1):
            self.ear(out, s, back=-6 + 10 * j)
        self.tail(out, P, self.flicked((26, 72, 108, 116, 96, 62, 30), self.BARKS, u, 34, 0.018), sway=4 * sin(u))
        return out, P

    def leap(self, q):
        """From tree to tree, 0.7 s and played once: gathered, flung out flat with every leg spread, and all four feet reaching for the bark."""
        out = {}
        crouch = 1 - smooth(0.0, 0.16, q)
        gone, reach = smooth(0.12, 0.26, q), smooth(0.62, 0.90, q)
        P = Vector((0, -0.05 * smooth(0.0, 0.1, q) * (1 - gone), -0.050 * crouch + 0.02 * gone))
        out["pelvis"] = rot(X, 14 * (1 - gone) + 4 * gone + 26 * reach)
        out["loin"], out["chest"] = rot(X, -8 * crouch - 2 * gone + 6 * reach), rot(X, -4 * crouch + 5 * gone - 4 * reach)
        for s in (-1, 1):
            h = Vector((0.02, 0, 0)).lerp(Vector((0.09, -0.24, 0.12)), gone).lerp(Vector((0.08, 0.12, 0.02)), reach)
            f = Vector((0.0, 0.02, 0)).lerp(Vector((0.10, 0.10, 0.12)), gone).lerp(Vector((0.07, 0.03, 0.26)), reach)
            self.leg(out, P, s, "H", h, heel=12 + 50 * gone * (1 - reach) - 30 * reach, yaw=14 + 12 * gone, toes=-20 * gone * (1 - reach), pole=(0.9 * s, 1, 0.3))
            self.leg(out, P, s, "F", f, heel=4 - 34 * gone, yaw=8 + 20 * gone, toes=26 * gone, scap=14 * gone)
        self.look(out, P, 6 + 8 * reach)
        for s in (-1, 1):
            self.ear(out, s, back=18 * gone)
        self.tail(out, P, [a * (1 - gone) + b * gone + 24 * reach + 5 * gone * sin(q * 2 - 0.1 * i) for i, (a, b) in enumerate(zip((30, 50, 50, 34, 16, 4, -4), (4, 6, 4, 2, 0, 0, 0)))])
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
        for n, s in (("stand", 8), ("sit", 7), ("eat", 6), ("groom", 4), ("forage", 6), ("scold", 3), ("cling", 6), ("scoldDown", 3)):
            yield n, s * FPS, getattr(self, n)
        yield "leap", round(0.7 * FPS), self.once(self.leap)
        for n, g in GAITS.items():
            yield n, round(g["T"] * FPS), lambda u, g=g: self.gait(u, g)
