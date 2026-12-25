"""How a deer moves: standing alert, grazing, stamping, walking, trotting, bounding, galloping and lying down, worked out from where the hooves must be.

Each gait says when each hoof touches and lifts; the legs are bent to reach (so a planted hoof stays put), and the
back, neck and head follow. Angles are about the animal's own axes as it stands in deer.py: +X its right, +Y ahead,
+Z up. Turning about +X lifts what points ahead, and swings what hangs down forward.

The joints bend as a deer's do. The foreleg: the shoulder blade slides on the ribs, the elbow gives, and the knee
(really its wrist) only folds back. The hind leg: stifle and hock are tied together by tendon, so they fold as one.
The bound (stotting) is the black-tail's own: all four feet leave and land together, and it hangs in the air between.
"""
import math

from mathutils import Matrix, Quaternion, Vector
import numpy as np

import bigfoot_moves as B
from bigfoot_moves import X, Y, Z, cos, rot, sin, smooth

FPS = B.FPS = 60               # a galloping hoof is on the ground for a fifteenth of a second

J = {k: np.array(v, dtype=float) for k, v in {      # the right side; the left is its mirror
    "pelvis": (0, -0.270, 0.700), "loin": (0, -0.130, 0.705), "chest": (0, 0.060, 0.690),
    "neck1": (0, 0.290, 0.628), "neck2": (0, 0.380, 0.752), "neck3": (0, 0.442, 0.872), "head": (0, 0.500, 0.985), "jaw": (0, 0.520, 0.935),
    "tail": (0, -0.408, 0.715), "tail2": (0, -0.436, 0.650), "tailTip": (0, -0.448, 0.585),
    "scap": (0.052, 0.205, 0.735), "shoulder": (0.090, 0.325, 0.545), "elbow": (0.092, 0.225, 0.452), "carpus": (0.083, 0.245, 0.262),
    "fetF": (0.080, 0.241, 0.080), "cofF": (0.081, 0.268, 0.026), "toeF": (0.081, 0.305, 0.0),
    "hip": (0.080, -0.290, 0.640), "stifle": (0.102, -0.180, 0.468), "hock": (0.080, -0.392, 0.292), "heel": (0.079, -0.420, 0.322),
    "fetH": (0.078, -0.366, 0.080), "cofH": (0.079, -0.338, 0.026), "toeH": (0.079, -0.300, 0.0),
}.items()}
V = {k: Vector(v) for k, v in J.items()}
FORE = [("scap", "scap", "shoulder"), ("hum", "shoulder", "elbow"), ("fore", "elbow", "carpus"), ("canF", "carpus", "fetF"), ("pasF", "fetF", "cofF"), ("hoofF", "cofF", "toeF")]
HIND = [("fem", "hip", "stifle"), ("tib", "stifle", "hock"), ("canH", "hock", "fetH"), ("pasH", "fetH", "cofH"), ("hoofH", "cofH", "toeH")]

# v: speed, m/s; T: s for one stride; on: when each hoof lands (0..1: hind left, fore left, hind right, fore right); down: the part of
# the stride each stays on the ground (hind, fore); lift: how high it is carried; knee: how far the foreleg folds; off: the hoof's tilt
# as it leaves; air: how far it swings on past where it left and will land; z, pitch, arch: how the body rises, tips up in front and rounds its back, through the stride
GAITS = {
    # four even beats, each hind foot set down where the forefoot has just left
    "walk": dict(v=1.05, T=0.96, on=(0.0, 0.24, 0.5, 0.74), down=(0.63, 0.61), lift=(0.065, 0.075), knee=62, off=48, sink=0.018, ahead=(0.015, -0.015), scap=11, air=(1.0, 1.0), sway=0.012, roll=2.2, yaw=2.6,
                 z=lambda u: 0.006 * cos(2 * (u - 0.08)), pitch=lambda u: 0.7 * cos(2 * (u - 0.2)), arch=lambda u: 0, neck=-25, bob=3.2, beat=2, ears=8, tail=0),
    # diagonal pairs, springy, knees high
    "trot": dict(v=3.0, T=0.56, on=(0.0, 0.5, 0.5, 0.0), down=(0.40, 0.37), lift=(0.110, 0.140), knee=92, off=62, sink=0.030, ahead=(0.02, -0.03), scap=16, air=(0.6, 0.6), sway=0.005, roll=1.4, yaw=2.4,
                 z=lambda u: -0.024 * cos(2 * (u - 0.205)), pitch=lambda u: 0.8 * sin(2 * u), arch=lambda u: 0, neck=-6, bob=1.2, beat=2, ears=4, tail=18),
    # all four together, off the ground four fifths of the time
    "bound": dict(v=5.0, T=0.73, on=(0.0, 0.025, 0.008, 0.033), down=(0.215, 0.20), lift=(0.13, 0.17), knee=84, off=58, sink=0.030, ahead=(0.0, -0.03), scap=17, air=(0.18, 0.10), sway=0, roll=0, yaw=0,
                  z=lambda u: hop(u, 0.215, 0.37), pitch=lambda u: 3.5 * cos(u - 0.38), arch=lambda u: -5 + 9 * cos(u - 0.02), neck=2, bob=3.0, beat=1, ears=2, tail=62),
    # two leaps to a stride: stretched out after the hind feet push, gathered up after the forefeet
    "gallop": dict(v=10.2, T=0.42, on=(0.0, 0.50, 0.085, 0.42), down=(0.200, 0.160), lift=(0.17, 0.17), knee=104, off=72, sink=0.078, ahead=(0.06, -0.04), scap=24, air=(0.55, 0.22), sway=0, roll=0, yaw=1.5,
                   z=lambda u: 0.036 * cos(2 * (u - 0.35)) + 0.022 * cos(u - 0.35), pitch=lambda u: 6.0 * cos(u - 0.20), arch=lambda u: 3 + 15 * cos(u - 0.90), neck=-34, bob=4.0, beat=1, ears=-48, tail=34),
}


def hop(u, down, high):
    """Height over a leap: a true arc in the air, and a matching give of the legs on the ground."""
    u %= 1.0
    if u < down:
        return -high * 4 * down / (math.pi * (1 - down)) * math.sin(math.pi * u / down)
    q = (u - down) / (1 - down)
    return high * 4 * q * (1 - q)


def skeleton():
    heads, tails, parents = {}, {}, {}

    def bone(n, a, b, parent):
        heads[n], tails[n], parents[n] = tuple(a), tuple(b), parent
    bone("root", (0, 0, 0), (0, 0.25, 0), None)
    bone("pelvis", J["pelvis"], J["loin"], "root")
    bone("loin", J["loin"], J["chest"], "pelvis")
    bone("chest", J["chest"], J["neck1"], "loin")
    bone("neck1", J["neck1"], J["neck2"], "chest")
    bone("neck2", J["neck2"], J["neck3"], "neck1")
    bone("neck3", J["neck3"], J["head"], "neck2")
    bone("head", J["head"], J["head"] + (0, 0.16, -0.10), "neck3")
    bone("jaw", J["jaw"], J["jaw"] + (0, 0.10, -0.07), "head")
    bone("tail", J["tail"], J["tail2"], "pelvis")
    bone("tail2", J["tail2"], J["tailTip"], "tail")
    for s, t in ((1, "R"), (-1, "L")):
        m = np.array((s, 1, 1))
        bone("ear" + t, J["head"] + (0.047 * s, 0.022, 0.022), J["head"] + (0.13 * s, 0.0, 0.10), "head")
        for chain, top in ((FORE, "chest"), (HIND, "pelvis")):
            for n, a, b in chain:
                bone(n + t, J[a] * m, J[b] * m, top)
                top = n + t
    return heads, tails, parents


def rig(parents, heads, tails):
    ob = B.rig(parents, heads, tails)
    ob.data.name = "deer"
    return ob


animate = B.animate


class Poser:
    def __init__(self):
        self.heads, _, self.parents = skeleton()
        self.heads = {k: Vector(v) for k, v in self.heads.items()}
        self.worst = 0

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

    # ------------------------------------------------------------ legs
    def solve(self, v1, w, lo, hi, want):
        """The bend at which v1 and w(bend) together are as long as `want`, and the turn that points them along it."""
        full = max((v1 + w(lo)).length, 1e-6)
        self.worst = max(self.worst, want.length / full)
        D = min(want.length, full * 0.999)
        for _ in range(28):
            k = (lo + hi) / 2
            lo, hi = (k, hi) if (v1 + w(k)).length > D else (lo, k)
        u = v1 + w(lo)
        q = rot(X, math.degrees(math.atan2(want.y, -want.z) - math.atan2(u.y, -u.z)))
        return lo, (q @ u).rotation_difference(want) @ q

    def foot(self, out, shift, s, w, toe, hoof, pastern, scap=0.0, knee=0.0):
        """Set one foot's toe at `toe` (as an offset from where it stands), with the hoof and pastern tilted so."""
        t = "R" if s > 0 else "L"
        m = lambda k: Vector((V[k].x * s, V[k].y, V[k].z))  # noqa: E731
        Qh, Qp = rot(X, hoof), rot(X, pastern)
        cof, fet = m("cof" + w), m("fet" + w)
        want = m("toe" + w) + Vector(toe) + Qh @ (cof - m("toe" + w)) + Qp @ (fet - cof)
        if w == "F":
            out["scap" + t] = rot(X, scap)
            p, Q = self.where(out, shift, "scap" + t)
            top = p + Q @ (m("shoulder") - m("scap"))
            v1, v2, v3 = m("elbow") - m("shoulder"), m("carpus") - m("elbow"), fet - m("carpus")
            k, q = self.solve(v1, lambda k: rot(X, k) @ (v2 + rot(X, -knee) @ v3), -50, 118, want - top)
            names, bends = ("hum", "fore", "can"), (None, rot(X, k), rot(X, -knee))
        else:
            p, Q = self.where(out, shift, "pelvis")
            top = p + Q @ (m("hip") - V["pelvis"])
            v1, v2, v3 = m("stifle") - m("hip"), m("hock") - m("stifle"), fet - m("hock")
            k, q = self.solve(v1, lambda k: rot(X, -k) @ (v2 + rot(X, k * 0.95) @ v3), -48, 105, want - top)
            names, bends = ("fem", "tib", "can"), (None, rot(X, -k), rot(X, k * 0.95))
        out[names[0] + t] = Q.inverted() @ q
        out[names[1] + t] = bends[1]
        out[names[2] + w + t] = bends[2]
        shank = q @ bends[1] @ bends[2]
        out["pas" + w + t] = shank.inverted() @ Qp
        out["hoof" + w + t] = Qp.inverted() @ Qh

    # ------------------------------------------------------------ neck, ears, tail
    def neck(self, out, shift, pitch, curve=0.0, nod=0.0, yaw=0.0, tilt=0.0, look=0.0, share=(1.0, 0.0, 0.0)):
        """pitch: the neck's lean, 0 as it stands alert and down as it goes below; curve: more of it toward the head; look: how far the
        head keeps from tipping with the neck; yaw: the whole look to one side; share: how the lean is spread up the neck."""
        _, Qc = self.where(out, shift, "chest")
        out["neck1"] = Qc.inverted() @ rot(Z, yaw * 0.22) @ rot(X, pitch * share[0])
        out["neck2"] = rot(Z, yaw * 0.20) @ rot(X, curve * 0.45 + pitch * share[1])
        out["neck3"] = rot(Z, yaw * 0.22) @ rot(X, curve * 0.55 + pitch * share[2])
        out["head"] = rot(Z, yaw * 0.36) @ rot(Y, tilt) @ rot(X, -(pitch + curve) * look + nod)

    def ear(self, out, s, swivel=0.0, back=0.0, droop=0.0):
        """swivel: turned outward to the side; back: laid along the neck; droop: let down sideways."""
        up = Vector((0.74 * s, -0.16, 0.66)).normalized()
        out["earR" if s > 0 else "earL"] = rot(Y, droop * s) @ rot(X, back) @ Quaternion(up, math.radians(-swivel * s))

    def tail(self, out, lift=0.0, side=0.0, curl=0.5):
        out["tail"] = rot(Y, side * 0.6) @ rot(X, -lift)
        out["tail2"] = rot(Y, side) @ rot(X, -lift * curl)

    # ------------------------------------------------------------ going somewhere
    def gait(self, u, g):
        out, v, T = {}, g["v"], g["T"]
        P = Vector((g["sway"] * sin(u - 0.31), 0, g["z"](u) - g["sink"]))
        pitch, arch = g["pitch"](u), g["arch"](u)
        yaw, roll = g["yaw"] * cos(u - 0.06), g["roll"] * sin(u - 0.31)
        # turned about the middle of the trunk, not the hips
        out["pelvis"] = rot(Z, yaw) @ rot(Y, roll) @ rot(X, pitch + arch)
        mid = Vector((0, 0.0, 0.69))
        P += mid + out["pelvis"] @ (V["pelvis"] - mid) - V["pelvis"]
        out["loin"] = rot(Z, -yaw) @ rot(Y, -roll * 0.8) @ rot(X, -arch * 0.8)
        out["chest"] = rot(Z, -yaw * 0.9) @ rot(Y, -roll * 0.9) @ rot(X, -arch * 0.45)
        for i, (s, w) in enumerate(((-1, "H"), (-1, "F"), (1, "H"), (1, "F"))):
            n = 0 if w == "H" else 1
            down, ahead, lift = g["down"][n], g["ahead"][n], g["lift"][n]
            p = (u - g["on"][i]) % 1.0
            reach = v * T * down
            front, back = ahead + reach / 2, ahead - reach / 2
            if p < down:                                     # on the ground, going back with it
                q = p / down
                y, up = front - reach * q, 0.0
                heel = smooth(0.70, 1.0, q) ** 1.4
                hoof = -g["off"] * 0.62 * heel
                pastern = (10 + 1.2 * v) * math.sin(math.pi * min(q / 0.86, 1)) - g["off"] * 0.75 * heel          # the fetlock sinks under the weight
                knee = 0.0
            else:                                            # carried forward; leaves and lands at the ground's own speed
                q = (p - down) / (1 - down)
                m = -v * T * (1 - down)
                m *= g["air"][n]                                # in a leap there's time to spare: it needn't whip through
                y = (2 * q**3 - 3 * q**2 + 1) * back + (q**3 - 2 * q**2 + q) * m + (-2 * q**3 + 3 * q**2) * front + (q**3 - q**2) * m
                fold = math.sin(math.pi * q ** 0.80) ** 1.35
                up = lift * fold + max(g["z"](u), 0) * smooth(0, 0.10, q) * (1 - smooth(0.90, 1, q)) + (max(g["z"](u), 0) if g is GAITS["bound"] else 0) * (1 - smooth(0, 0.10, q) * (1 - smooth(0.90, 1, q)))
                hoof = -g["off"] * (0.62 * (1 - smooth(0, 0.35, q)) + 0.95 * fold * (1 - 0.35 * q)) * (1 - smooth(0.80, 1.0, q)) + 3 * smooth(0.85, 1, q) * (1 - smooth(0.97, 1, q))
                pastern = -g["off"] * (0.75 * (1 - smooth(0, 0.35, q)) + 0.80 * fold * (1 - 0.35 * q)) * (1 - smooth(0.80, 1.0, q))
                knee = g["knee"] * math.sin(math.pi * min(q * 1.12, 1) ** 0.85) ** 1.5
            # the blade swings back while the foot is down and forward as it's carried
            sc = g["scap"] * (y - ahead) / (reach / 2)
            self.foot(out, P, s, w, (-0.012 * s * min(v / 3, 1), y, up), hoof, pastern, scap=max(min(sc, g["scap"]), -g["scap"]), knee=knee)
        b = g["beat"]
        self.neck(out, P, g["neck"] + g["bob"] * cos(b * u - 0.12), curve=g["bob"] * 0.6 * cos(b * u - 0.2), look=0.92, nod=-0.4 * g["bob"] * cos(b * u - 0.2))
        for s in (-1, 1):
            self.ear(out, s, swivel=18 + 5 * sin(u + 0.2 * s), back=min(g["ears"], 0) + 2.5 * cos(b * u - 0.25), droop=max(g["ears"], 0) + 2 * cos(b * u - 0.3))
        self.tail(out, g["tail"] + 5 * cos(b * u - 0.3), side=5 * sin(u - 0.1))
        return out, P

    # ------------------------------------------------------------ staying put
    def stand(self, out, P, feet={}, bend={}):
        """All four feet flat; feet: how far one is moved from where it stands, by "FR" and so on."""
        for s, t in ((1, "R"), (-1, "L")):
            for w in "FH":
                x, y = feet.get(w + t, (0, 0))
                self.foot(out, P, s, w, (x * s, y, 0), 0, 3, scap=y * 45)

    def idle(self, u):
        """Ten seconds alert: head up, ears working, a quick turn to look, a flick of the tail."""
        out, br = {}, sin(u * 4)
        turn = lambda a, b, to: to * (smooth(a, a + 0.035, u) - smooth(b, b + 0.04, u))  # noqa: E731  deer turn quickly, then hold quite still
        yaw = turn(0.16, 0.42, 38) + turn(0.58, 0.80, -30)
        P = Vector((0.010 * sin(u), 0.004 * sin(u + 0.2), -0.004 + 0.0015 * br))
        out["pelvis"] = rot(Y, 0.9 * sin(u))
        out["loin"] = rot(X, 0.25 * br)
        out["chest"] = rot(Y, -0.5 * sin(u)) @ rot(X, 0.3 * br)
        self.stand(out, P, {"FL": (0.0, 0.035), "HR": (0.0, -0.045)})
        self.neck(out, P, 2 + 0.5 * br + 0.06 * abs(yaw), curve=1.5, look=0.5, yaw=yaw, tilt=0.05 * yaw, nod=1 - 0.06 * abs(yaw))
        flick = lambda c, w=0.012: math.exp(-(((u - c) / w) ** 2))  # noqa: E731
        self.ear(out, 1, swivel=6 + 46 * (smooth(0.30, 0.33, u) - smooth(0.50, 0.54, u)) - 30 * flick(0.70), back=-26 * flick(0.90))
        self.ear(out, -1, swivel=8 + 58 * (smooth(0.08, 0.10, u) - smooth(0.24, 0.28, u)) + 40 * (smooth(0.66, 0.69, u) - smooth(0.86, 0.90, u)), back=-30 * flick(0.46))
        w = smooth(0.50, 0.52, u) - smooth(0.60, 0.63, u)
        self.tail(out, 3 + 14 * w, side=26 * w * sin(u * 34))
        return out, P

    def graze(self, u):
        """Twelve seconds feeding: one forefoot ahead, cropping here and there, with small tugs of the head."""
        out = {}
        slow, bite = sin(u), sin(u * 14)
        side = 15 * slow + 6 * sin(2 * u + 0.2)
        P = Vector((0.008 * slow, 0.030, -0.026))
        out["pelvis"] = rot(X, -4.0) @ rot(Y, 0.6 * slow)
        out["loin"] = rot(X, -6.0)
        out["chest"] = rot(X, -9.0)
        self.stand(out, P, {"FR": (0.02, 0.150), "FL": (0.02, -0.050), "HR": (0, -0.040), "HL": (0, 0.050)})
        tug = max(bite, 0) ** 2 * (0.6 + 0.4 * sin(3 * u))
        lips = 0.012 + 0.020 * tug                                       # how far off the ground the mouth is
        lo, hi = -165.0, -60.0
        for _ in range(26):                                              # let the neck down until it's there
            a = (lo + hi) / 2
            self.neck(out, P, a, curve=0, look=0, nod=-46 - a + 6 * tug, yaw=side, tilt=0.15 * side, share=(0.46, 0.32, 0.22))          # the face hangs almost straight down
            low = self.point(out, P, "head", V["head"] + rot(X, -33) @ Vector((0, 0.222, -0.040))).z
            lo, hi = (a, hi) if low < lips else (lo, a)
        if u == 0:
            print(f"grazing: neck let down {-a:.0f} degrees, lips {low:.3f} m off the ground")
        out["jaw"] = rot(X, -5 - 5 * sin(u * 14 + 0.25)) @ rot(Z, 3 * sin(u * 14))
        flick = lambda c, w=0.010: math.exp(-(((u - c) / w) ** 2))  # noqa: E731
        self.ear(out, 1, swivel=40 + 12 * sin(2 * u), droop=14, back=-8 - 30 * flick(0.31) - 24 * flick(0.35))
        self.ear(out, -1, swivel=48 + 14 * sin(3 * u + 0.3), droop=14, back=-8 - 30 * flick(0.74))
        w = smooth(0.40, 0.42, u) - smooth(0.52, 0.55, u)
        self.tail(out, 2 + 12 * w, side=30 * w * sin(u * 42))
        return out, P

    def stamp(self, u):
        """Uneasy: staring, a forefoot raised slowly and brought down hard, the head bobbed to see better."""
        out = {}
        up = smooth(0.10, 0.36, u) * (1 - smooth(0.50, 0.545, u))
        jolt = math.exp(-(((u - 0.565) / 0.022) ** 2))
        bob = smooth(0.66, 0.74, u) - smooth(0.80, 0.90, u)
        P = Vector((-0.016 * smooth(0.02, 0.14, u) * (1 - smooth(0.60, 0.85, u)), -0.006 * up, -0.004 - 0.004 * jolt))
        out["pelvis"] = rot(X, 0.6 * up)
        out["loin"], out["chest"] = rot(X, 0.4 * up), rot(X, 0.5 * up - 0.8 * jolt)
        self.stand(out, P, {"FL": (0.0, 0.01), "HR": (0.0, -0.045)})
        self.foot(out, P, 1, "F", (0, 0.045 * up, 0.150 * up), -52 * up, -46 * up, scap=9 * up, knee=74 * up)
        self.neck(out, P, 4 - 20 * bob - 1.5 * jolt, curve=2 - 6 * bob, look=0.8, nod=1)
        for s in (-1, 1):
            self.ear(out, s, swivel=2 + 3 * up, back=3)
        self.tail(out, 6 + 10 * up, side=5 * sin(u * 3))
        return out, P

    def rest(self, u):
        """Bedded down with its legs folded under, chewing the cud."""
        out, br = {}, sin(u * 3)
        P = Vector((0.0, 0.0, -0.435))
        out["pelvis"] = rot(Y, 7) @ rot(X, 7)
        out["loin"] = rot(Y, -2) @ rot(X, -2 + 0.4 * br)
        out["chest"] = rot(Y, -4) @ rot(X, -3 + 0.5 * br)
        for s, t in ((1, "R"), (-1, "L")):
            out["scap" + t] = rot(X, 6)
            out["hum" + t] = rot(Y, -7 * s) @ rot(X, 14)
            out["fore" + t] = rot(X, 66 + 3 * s)
            out["canF" + t] = rot(X, -171)
            out["pasF" + t] = rot(X, -28)
            out["hoofF" + t] = rot(X, -14)
            out["fem" + t] = rot(Y, -(20 if s > 0 else 12) * s) @ rot(X, 22)
            out["tib" + t] = rot(X, -57)
            out["canH" + t] = rot(X, 107)
            out["pasH" + t] = rot(X, -22)
            out["hoofH" + t] = rot(X, -14)
        yaw = 20 * (smooth(0.12, 0.20, u) - smooth(0.52, 0.60, u)) - 14 * (smooth(0.68, 0.74, u) - smooth(0.90, 0.97, u))
        self.neck(out, P, -4 + 0.6 * br, curve=-3, look=0.7, yaw=yaw, nod=-3)
        out["jaw"] = rot(X, -4 - 4 * sin(u * 11)) @ rot(Z, 6 * sin(u * 11 + 0.22))              # round and round, not up and down
        flick = lambda c, w=0.012: math.exp(-(((u - c) / w) ** 2))  # noqa: E731
        self.ear(out, 1, swivel=36 + 16 * sin(u), droop=6, back=-26 * flick(0.44))
        self.ear(out, -1, swivel=50 + 18 * sin(2 * u + 0.3), droop=6, back=-28 * flick(0.80))
        self.tail(out, -6)
        return out, P

    def lie(self, q):
        """Lying down, from standing (0) to bedded (1): onto its knees, then the haunches down and the legs folded under. Played
        backward it is getting up, haunches first, as deer do."""
        (a, Pa), (b, Pb) = self.idle(0.0), self.rest(0.0)
        fore, hind = smooth(0.10, 0.50, q), smooth(0.40, 0.90, q)
        whole = smooth(0.15, 0.95, q)
        out = {}
        for n in {**a, **b}:
            x, y = a.get(n, Quaternion()), b.get(n, Quaternion())
            limb = n[:-1] if n[-1] in "RL" and not n.startswith("ear") else ""
            k = whole
            if limb:
                one = 0.05 if n.endswith("R") else 0.0              # one knee a little before the other
                front = limb in ("scap", "hum", "fore", "canF", "pasF", "hoofF")
                k = smooth(0.10 - one, 0.48 - one, q) if front else smooth(0.40 - one, 0.88 - one, q)
            out[n] = x.slerp(y if x.dot(y) >= 0 else -y, k)
        dip = smooth(0.0, 0.25, q) * (1 - smooth(0.55, 0.95, q))      # the head goes down and forward to balance it
        out["neck1"] = out["neck1"] @ rot(X, -26 * dip)
        out["head"] = out["head"] @ rot(X, 14 * dip)
        roll = a["pelvis"].slerp(b["pelvis"], whole)

        def lowest(points, P):
            return min(self.point(out, P, bone, at).z - off for bone, at, off in points)
        side = lambda k, t: Vector((V[k].x * (1 if t == "R" else -1), V[k].y, V[k].z))  # noqa: E731
        front = [(n + t, side(k, t), o) for t in "RL" for n, k, o in (("hoofF", "toeF", 0.0), ("canF", "fetF", 0.024), ("canF", "carpus", 0.030), ("fore", "elbow", 0.045))]
        back = [(n + t, side(k, t), o) for t in "RL" for n, k, o in (("hoofH", "toeH", 0.0), ("canH", "fetH", 0.024), ("canH", "heel", 0.012), ("canH", "hock", 0.030), ("tib", "stifle", 0.050))]
        front.append(("chest", Vector((0, 0.10, 0.445)), 0.0))
        back.append(("pelvis", Vector((0, -0.16, 0.470)), 0.0))
        P, tip = Pa.lerp(Pb, whole), 0.0
        for _ in range(14):                                          # let down until the lowest of each end is on the ground
            out["pelvis"] = rot(X, tip) @ roll
            P.z -= lowest(back, P)
            out["pelvis"] = rot(X, tip) @ roll
            tip -= math.degrees(lowest(front, P) / 0.50) * 0.8
            tip = max(min(tip, 12), -34)
        end = smooth(0.86, 1.0, q)                                   # and into just how it lies
        start = 1 - smooth(0.0, 0.10, q)
        out["pelvis"] = out["pelvis"].slerp(b["pelvis"], end).slerp(a["pelvis"], start)
        P = P.lerp(Pb, end).lerp(Pa, start)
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
        yield "lie", round(2.6 * FPS), self.once(self.lie)
        yield "stand", 10 * FPS, self.idle
        yield "graze", 12 * FPS, self.graze
        yield "stamp", 3 * FPS, self.stamp
        yield "rest", 10 * FPS, self.rest
        for name, g in GAITS.items():
            yield name, round(g["T"] * FPS), lambda u, g=g: self.gait(u, g)
