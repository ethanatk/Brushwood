"""How the hikers move: standing about, walking, jogging and running, chopping, sitting and crawling in a tent,
riding the ATV, sitting in the boat, paddling a canoe, fishing, swimming, in the air and climbing rock, worked out from where the feet and hands must be.

The same scheme as bigfoot_moves.py: each gait says where the feet touch and lift, the legs are bent to reach
(so a planted foot stays put) and the rest follows. A hiker isn't Bigfoot, though: they stand at their full height,
the ear over the shoulder over the hip, on legs all but straight (a leg only 1% short of its length already has
its knee well bent), and their arms hang from the shoulders, the hands beside the thighs.

Each pose is a turn for each bone, relative to its parent and about the armature's own axes as the hiker stands
in hikers.py (+X their right, +Y ahead, +Z up), and how far the pelvis has moved.
"""
import math

from mathutils import Matrix, Quaternion, Vector

FPS = 30
X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
rot = lambda axis, deg: Quaternion(axis, math.radians(deg))  # noqa: E731
sin = lambda u: math.sin(math.tau * u)  # noqa: E731
cos = lambda u: math.cos(math.tau * u)  # noqa: E731

# v: speed, m/s; T: s for a full stride (two steps); down: the part of it each foot is on the ground;
# sink: how much lower the pelvis rides than standing; bob: its rise and fall; lift: how high a foot is carried;
# lean: degrees forward; arm: swing, and back: how far behind hanging straight down its middle is (arms go further
# back than forward); elbow: bend, trailing and leading; loose: wrist flop; twist, roll: the hips';
# strike: toes up at heel strike; off: toes down at push off; ahead: feet land this far ahead; sway: side to side
GAITS = {
    "walk": dict(v=1.45, T=1.06, down=0.58, sink=0.034, bob=0.022, lift=0.075, lean=2, arm=16, back=5, elbow=(12, 26), loose=6, twist=7, roll=3.0, strike=18, off=30, ahead=0.03, sway=0.020, narrow=0.032),
    "jog": dict(v=3.6, T=0.76, down=0.36, sink=0.070, bob=0.032, lift=0.20, lean=5, arm=26, back=10, elbow=(76, 98), loose=5, twist=7, roll=2.2, strike=10, off=40, ahead=0.05, sway=0.010, narrow=0.050),
    "run": dict(v=6.0, T=0.66, down=0.27, sink=0.090, bob=0.042, lift=0.34, lean=9, arm=39, back=12, elbow=(80, 108), loose=7, twist=9, roll=1.8, strike=6, off=52, ahead=0.07, sway=0.006, narrow=0.058),
}
STRAIGHT = 0.9985               # of its length: how far a leg stood on is stretched (its knee just off locked)
CHOP, CHOP_AT = 1.05, 0.46       # s for one stroke of the axe, and when in it the blade bites (0..1)
ATV_HIP = Vector((0, -0.22, 0.94))           # on the ATV, in its own frame (atv.py): the hips,
ATV_HEEL = Vector((0.33, 0.005, 0.50))       # the heels on the footrests,
ATV_GRIP = Vector((0.335, 0.215, 1.10))      # the right grip,
# in the boat (boat.py), from the sole under the hips: the hips on a bench, and the tiller's grip for the one at the helm
BOAT_HIP = 0.41
BOAT_TILLER = Vector((0.30, 0.14, 0.685))
# in the canoe (canoe.py), from the sole under the hips: the hips on a seat, and a stroke of the paddle on the right. When in the
# stroke (0..1), where the hand on the grip is and which way from it the blade lies. In the water till PULL (src/game/canoe.js)
CANOE_HIP = 0.385
STROKE, PULL = 1.35, 0.44       # s
SHAFT = 0.58                    # m from the upper hand to the lower
STROKES = (
    (0.00, (0.13, 0.33, 1.10), (0.26, 0.42, -0.60)),        # the catch: reaching ahead, the blade just going in
    (0.11, (0.16, 0.37, 1.10), (0.20, 0.21, -0.73)),
    (0.27, (0.17, 0.39, 1.06), (0.19, -0.07, -0.75)),       # past the knees, upright
    (0.42, (0.15, 0.38, 0.98), (0.26, -0.40, -0.58)),       # and out by the hip
    (0.54, (0.06, 0.36, 0.90), (0.60, -0.34, -0.34)),
    (0.72, (0.01, 0.32, 0.88), (0.70, 0.08, -0.32)),        # swung forward low over the water
    (0.88, (0.06, 0.31, 1.00), (0.52, 0.32, -0.42)),
)
SWIMS = {                       # v: m/s; T: s for a full stroke
    "breast": dict(v=1.2, T=1.8),
    "swim": dict(v=2.1, T=1.15),
}
TREAD = 1.7                     # s for one round of the hands and feet, treading water
WATER = 1.36                    # m: how high the water's surface is over the figure's origin, swimming (SINK in src/game/swim.js)
ATV_LEAN = -9                                # and the rider's lean (degrees, back)
EAT, BITES = 6.0, (1.25, 2.95, 4.65)        # s to eat a helping, and when it's bitten (src/game/cooking.js)
HELD = Vector((0.461, 0.189, -0.867)), Vector((-0.071, 0.982, 0.176))      # which way the right hand's fingers and thumb point as sculpted (hikers.json, `hand`)
JUMP = 1.0                      # s: the in-air clip, played through by how fast they're rising or falling (src/game/jump.js leapPose)
# in the air: lift: m each foot is drawn up (right, left); ahead: m forward of where it stands; point: degrees the
# toes point down; arm: swing forward; elbow; apart: degrees out from the side; lean: forward
LEAPS = (
    (0.0, dict(lift=(0.04, 0.02), ahead=(-0.12, -0.03), point=42, arm=58, elbow=32, apart=12, lean=7)),     # just off the ground
    (0.5, dict(lift=(0.30, 0.22), ahead=(0.10, -0.05), point=22, arm=38, elbow=62, apart=18, lean=10)),     # at the top, knees up
    (1.0, dict(lift=(0.09, 0.05), ahead=(0.15, 0.05), point=10, arm=18, elbow=30, apart=34, lean=2)),       # reaching down for the ground
)
# climbing a rock face, its surface WALL ahead of the figure's origin (WALL in src/game/climb.js), straight up as far as the
# figure goes: the game leans the whole figure into a face less steep than that. T: s for a round, in which each hand and
# foot moves up once; rise: m each moves up the rock in it (so it goes rise / T up the rock); hold: the part of the round
# each is on the rock; hand, foot: m up the rock the middle of their reach is; away: m a hand or foot comes off the rock
CLIMB = dict(T=0.9, rise=0.60, hold=0.62, hand=1.70, foot=0.30, away=0.07)
WALL = 0.30


def smooth(a, b, x):
    t = min(max((x - a) / (b - a), 0), 1)
    return t * t * (3 - 2 * t)


def through(keys, u):
    """A smooth way through places at given moments of a round, [(u, (x, y, z))], and back to the first."""
    n = len(keys)
    at = lambda i: (keys[i % n][0] + i // n, Vector(keys[i % n][1]))  # noqa: E731
    i = max((k for k in range(n) if keys[k][0] <= u), default=-1)
    (t0, a), (t1, b), (t2, c), (t3, d) = (at(i + k) for k in (-1, 0, 1, 2))
    h = t2 - t1
    q = (u - t1) / h
    m1, m2 = (c - a) / (t2 - t0) * h, (d - b) / (t3 - t1) * h
    return b * (2 * q**3 - 3 * q**2 + 1) + m1 * (q**3 - 2 * q**2 + q) + c * (3 * q**2 - 2 * q**3) + m2 * (q**3 - q**2)


def aim(d0, p0, d1, p1):
    """The turn taking direction d0 to d1, and with it p0 (across d0) as near p1 as it will go."""
    def frame(d, p):
        d = d.normalized()
        p = (p - d * p.dot(d)).normalized()
        return Matrix((d, p, d.cross(p))).transposed()
    return (frame(d1, p1) @ frame(d0, p0).transposed()).to_quaternion()


class Poser:
    def __init__(self, J, clav, height=1.80, apart=5):
        self.J = {k: Vector(v) for k, v in J.items() if k[0] != "_"}
        self.k = (height / 1.80) ** 0.75                # a shorter hiker takes shorter, quicker steps
        self.clav = Vector(clav)                     # where the right collarbone starts, by the neck
        self.apart = apart                           # degrees out from the side the arms hang, to clear the hips
        self.worst = 0

    def at(self, name, s):
        p = self.J[name]
        return Vector((p.x * s, p.y, p.z))

    # ---- limbs

    def leg(self, out, s, tag, P, Qp, ankle, Qfoot, splay):
        """Bend one leg so its ankle gets to `ankle` (as bigfoot_moves.py)."""
        hip0, knee0, ank0 = (self.at(k, s) for k in ("hip", "knee", "ankle"))
        v1, v2 = knee0 - hip0, ank0 - knee0
        H = P + Qp @ (hip0 - self.J["pelvis"])
        want = ankle - H
        full = (v1 + v2).length
        self.worst = max(self.worst, want.length / full)
        D = min(want.length, full * 0.9995)
        lo, hi = -4.0, 160.0
        for _ in range(30):
            k = (lo + hi) / 2
            lo, hi = (k, hi) if (v1 + rot(X, -k) @ v2).length > D else (lo, k)
        qk = rot(X, -lo)
        base = rot(Z, -splay * s)
        u, w = v1 + qk @ v2, base.inverted() @ want
        fwd = math.degrees(math.atan2(w.y, -w.z) - math.atan2(u.y, -u.z))
        q = rot(X, fwd)
        q = (q @ u).rotation_difference(w) @ q
        Qt = base @ q
        out["thigh" + tag] = Qp.inverted() @ Qt
        out["shin" + tag] = qk
        out["foot" + tag] = (Qt @ qk).inverted() @ Qfoot

    def stand(self, P, Qp, ankles):
        """The pelvis's height with both feet where they are and the leg that bears the weight all but straight."""
        z = []
        for s, a in ankles.items():
            hip, knee, ank = (self.at(k, s) for k in ("hip", "knee", "ankle"))
            H = P + Qp @ (hip - self.J["pelvis"])
            L = ((knee - hip).length + (ank - knee).length) * STRAIGHT
            z.append(P.z + a.z - H.z + math.sqrt(L * L - (a.x - H.x) ** 2 - (a.y - H.y) ** 2))
        return min(z)

    def arm(self, out, s, tag, swing, elbow, apart=7, turn=15, wrist=0, curl=0):
        """An arm by its own angles, however it was sculpted: 0 all round is hanging straight down, the elbow
        straight and the palm to the thigh. swing: forward; apart: out from the side; elbow: its bend; turn: the
        arm turned in about its own length, the palm toward behind."""
        a, f = self.at("elbow", s) - self.at("shoulder", s), self.at("wrist", s) - self.at("elbow", s)
        ax = a.cross(f).normalized()                         # the elbow's hinge as sculpted, and its bend there
        out["upperArm" + tag] = rot(X, swing) @ rot(Y, -s * apart) @ rot(Z, s * turn) @ aim(a, ax, -Z, X)
        out["foreArm" + tag] = Quaternion(ax, math.radians(elbow) - a.angle(f))
        out["hand" + tag] = Quaternion(ax, math.radians(wrist))
        out["fingers" + tag] = rot(Y, s * curl)

    def chain(self, out, P, s):
        """Where the shoulder is, and how the collarbone is turned, with the torso posed as in out."""
        J = self.J
        Wp = out["pelvis"]
        Ws = Wp @ out.get("spine", Quaternion())
        Wc = Ws @ out.get("chest", Quaternion())
        tag = "R" if s > 0 else "L"
        Wk = Wc @ out.get("clavicle" + tag, Quaternion())
        spine = P + Wp @ (J["spine"] - J["pelvis"])
        chest = spine + Ws @ (J["chest"] - J["spine"])
        c0 = Vector((self.clav.x * s, self.clav.y, self.clav.z))
        clav = chest + Wc @ (c0 - J["chest"])
        return clav + Wk @ (self.at("shoulder", s) - c0), Wk

    def reach(self, out, P, s, target, pole, hand=None, curl=50):
        """Put one hand's wrist at `target` (the elbow toward `pole`), the torso already posed."""
        tag = "R" if s > 0 else "L"
        sh0, el0, wr0 = (self.at(k, s) for k in ("shoulder", "elbow", "wrist"))
        a, f = (el0 - sh0).length, (wr0 - el0).length
        sh, Wk = self.chain(out, P, s)
        to = target - sh
        D = min(to.length, (a + f) * 0.999)
        self.worst = max(self.worst, to.length / (a + f))
        u = to.normalized()
        v = (pole - u * pole.dot(u)).normalized()
        al = math.acos(min(max((a * a + D * D - f * f) / (2 * a * D), -1), 1))
        el = sh + (u * math.cos(al) + v * math.sin(al)) * a
        wr = sh + u * D
        line = (wr0 - sh0).normalized()
        bend0 = (el0 - sh0) - line * (el0 - sh0).dot(line)
        if bend0.length < 1e-4:
            bend0 = Vector((0, -1, 0))
        Wu = aim(el0 - sh0, bend0, el - sh, el - (sh + u * (el - sh).dot(u)))
        Wf = aim(wr0 - el0, bend0, wr - el, el - (sh + u * (el - sh).dot(u)))
        out["upperArm" + tag] = Wk.inverted() @ Wu
        out["foreArm" + tag] = Wu.inverted() @ Wf
        out["hand" + tag] = Wf.inverted() @ hand if hand is not None else Quaternion()
        out["fingers" + tag] = rot(Y, s * curl)

    def torso(self, out, spine, chest, neck, head):
        out["spine"], out["chest"], out["neck"], out["head"] = spine, chest, neck, head

    # ---- clips

    def gait(self, u, g):
        J, out = self.J, {}
        v, T, down = g["v"], g["T"] * self.k, g["down"]
        reach = v * T * down
        P = J["pelvis"] + Vector((g["sway"] * sin(u - 0.06), 0, -g["sink"] - g["bob"] * cos(2 * (u - 0.06))))
        Qp = rot(Z, g["twist"] * cos(u)) @ rot(Y, -0.6 * g["roll"] * sin(u)) @ rot(X, -g["lean"] * 0.4)
        out["pelvis"] = Qp
        for s, tag in ((1, "R"), (-1, "L")):
            half = 0 if s > 0 else 0.5
            p = (u + half) % 1.0
            ank0, ball0, heel0 = self.at("ankle", s), self.at("ball", s), self.at("heel", s)
            ball0.z = heel0.z = 0
            front, back = g["ahead"] + reach / 2, g["ahead"] - reach / 2
            if p < down:                                         # on the ground, going back with it
                q = p / down
                y, up = front - reach * q, 0.0
                pitch = g["strike"] * (1 - smooth(0, 0.18, q)) - g["off"] * smooth(0.60, 1.0, q) ** 1.3
            else:                                                # through the air
                q = (p - down) / (1 - down)
                m = -v * T * (1 - down)
                h00, h10, h01, h11 = 2 * q**3 - 3 * q**2 + 1, q**3 - 2 * q**2 + q, -2 * q**3 + 3 * q**2, q**3 - q**2
                y = h00 * back + h10 * m + h01 * front + h11 * m
                up = g["lift"] * (math.sin(math.pi * q ** 0.8) ** 1.4) * (1 - 0.3 * q)
                pitch = -g["off"] * (1 - smooth(0.05, 0.6, q)) + g["strike"] * smooth(0.55, 1.0, q)
            Qf = rot(Z, -4 * s) @ rot(X, pitch)
            pivot0 = ball0 if pitch < 0 else heel0
            pivot = Vector((pivot0.x - g["narrow"] * s, y + (pivot0.y - ball0.y), up))
            self.leg(out, s, tag, P, Qp, pivot + Qf @ (ank0 - pivot0), Qf, 2)
            out["toes" + tag] = rot(X, min(max(-pitch, 0), 50) * (1 if p < down else 1 - smooth(down + 0.03, down + 0.2, p)))
            w = u + half - 0.04
            sw = -cos(w)
            fold = (0.5 - 0.5 * cos(w - 0.08)) ** 1.3
            lo, hi = g["elbow"]
            self.arm(out, s, tag, g["arm"] * sw - g["back"], lo + (hi - lo) * fold, apart=self.apart + 2 - 2 * sw, turn=14,
                     wrist=-g["loose"] * sin(w - 0.05), curl=12 + 20 * (lo > 40))
            out["clavicle" + tag] = rot(Z, s * 4 * sw) @ rot(Y, s * (1.5 * cos(2 * (u - 0.08))))
        k = g["twist"]
        self.torso(out,
                   rot(Z, -k * 1.0 * cos(u - 0.02)) @ rot(Y, g["roll"] * sin(u - 0.03)) @ rot(X, -g["lean"] * 0.3),
                   rot(Z, -k * 1.1 * cos(u - 0.05)) @ rot(Y, 0.5 * g["roll"] * sin(u - 0.06)) @ rot(X, -g["lean"] * 0.3 + 1.2 * cos(2 * (u - 0.04))),
                   rot(Z, k * 0.5 * cos(u - 0.04)) @ rot(X, g["lean"] * 0.4 - 0.8 * cos(2 * u - 0.1)),
                   rot(Z, k * 0.6 * cos(u - 0.04)) @ rot(X, g["lean"] * 0.5 - 1.0 * cos(2 * u - 0.15)))
        return out, P - J["pelvis"]

    def idle(self, u):
        """Eight seconds of standing about at ease, breathing and looking round: the weight on one leg, that hip a little out
        and up, the other knee loose and its foot a little out and ahead; the shoulders tip the other way, and the arms hang
        bent, not alike."""
        J, out = self.J, {}
        br = sin(u * 3)
        sway = sin(u)
        P = J["pelvis"] + Vector((-0.026 + 0.008 * sway, 0.004, 0.0))
        Qp = rot(Y, 3.2 - 0.6 * sway) @ rot(Z, -5 + 1.0 * sin(u - 0.1))
        out["pelvis"] = Qp
        feet = {-1: self.at("ankle", -1) + Vector((0.004, -0.012, 0)), 1: self.at("ankle", 1) + Vector((0.046, 0.050, 0))}
        P.z = self.stand(P, Qp, {-1: feet[-1]})
        for s, tag in ((1, "R"), (-1, "L")):
            self.leg(out, s, tag, P, Qp, feet[s], rot(Z, -14 if s > 0 else 5), 9 if s > 0 else 3)
            self.arm(out, s, tag, (3 if s > 0 else -4) + 1.2 * sin(u - 0.10 + 0.05 * s) - 0.6 * br, (25 if s > 0 else 18) + 2 * sin(u - 0.20), apart=self.apart + (3.5 if s > 0 else 1.5) + 0.6 * br, turn=16,
                     wrist=4 + 3 * sin(u - 0.28), curl=16 + 4 * sin(u + 0.2 * s))
            out["clavicle" + tag] = rot(Y, s * (2.5 - 1.4 * br))
        look = 30 * (smooth(0.12, 0.22, u) - smooth(0.40, 0.50, u)) - 24 * (smooth(0.58, 0.68, u) - smooth(0.84, 0.95, u))
        self.torso(out, rot(Y, -3.4 + 0.5 * sway) @ rot(Z, 2) @ rot(X, 0.3 * br), rot(Y, -2.4 + 0.4 * sway) @ rot(Z, 2) @ rot(X, 1.2 * br),
                   rot(Y, 1.2) @ rot(Z, look * 0.35), rot(Y, 1.4) @ rot(Z, look * 0.65) @ rot(X, -1.2 * br + 6 * abs(look) / 30 * (u > 0.5)))
        return out, P - J["pelvis"]

    def chop(self, u):
        """One stroke of the axe (held in the right hand) down onto something ahead and a little low: drawn up
        over the right shoulder, brought down hard, and back up. The blade bites at CHOP_AT."""
        J, out = self.J, {}
        up = smooth(0.0, 0.36, u) * (1 - smooth(0.36, CHOP_AT, u))       # drawn back and up
        hit = smooth(0.36, CHOP_AT, u)                                  # the stroke
        back = smooth(CHOP_AT + 0.08, 1.0, u)                           # recovering
        hit *= 1 - back
        P = J["pelvis"] + Vector((0.0, -0.02 * up + 0.03 * hit, -0.035 - 0.03 * hit))
        Qp = rot(Z, -10 * up + 8 * hit) @ rot(X, -4 - 6 * hit)
        out["pelvis"] = Qp
        self.stance(out, P, Qp, (0.07, -0.10), (0.05, 0.16))
        # at the bite the wrist snaps down (toward the little finger), so the handle runs on from the arm into the cut
        self.arm(out, 1, "R", 30 + 128 * up + 10 * hit, 34 + 84 * up - 24 * hit, apart=10 + 12 * up, turn=-10 - 14 * up,
                 wrist=-38 * up - 45 * hit, curl=70)
        self.arm(out, -1, "L", 14 + 34 * up + 34 * hit, 36 + 38 * up, apart=14, turn=10, curl=30)
        out["clavicleR"] = rot(Z, 3 - 10 * up + 12 * hit) @ rot(Y, -10 * up)
        self.torso(out, rot(Z, -12 * up + 14 * hit) @ rot(X, 6 * up - 13 * hit),
                   rot(Z, -14 * up + 16 * hit) @ rot(X, 6 * up - 15 * hit),
                   rot(Z, 10 * up - 12 * hit) @ rot(X, 7 * hit + 1),
                   rot(Z, 12 * up - 14 * hit) @ rot(X, 12 * hit + 4))
        return out, P - J["pelvis"]

    def stance(self, out, P, Qp, right, left, splay=6):
        """Both feet flat: how far each is moved from where it stands, (out, ahead)."""
        for s, tag, (x, y) in ((1, "R", right), (-1, "L", left)):
            self.leg(out, s, tag, P, Qp, self.at("ankle", s) + Vector((x * s, y, 0)), rot(Z, -8 * s), splay)

    def sit(self, u):
        """Sitting on the tent floor, knees up, forearms resting on them; breathing, looking about."""
        J, out = self.J, {}
        br = sin(u * 2)
        hip = J["hip"].z
        P = Vector((0, -0.08, J["pelvis"].z - hip + 0.10 + 0.002 * br))
        Qp = rot(X, 22)
        out["pelvis"] = Qp
        for s, tag in ((1, "R"), (-1, "L")):
            ank = Vector((0.16 * s, 0.40 * hip / 0.9, self.J["ankle"].z))
            self.leg(out, s, tag, P, Qp, ank, rot(Z, -10 * s), 10)
            self.arm(out, s, tag, 58, 66 + 2 * br, apart=4, turn=24, wrist=10, curl=40)
            out["clavicle" + tag] = rot(Z, s * 5) @ rot(Y, s * (1 - br))
        look = 22 * (smooth(0.15, 0.25, u) - smooth(0.45, 0.55, u)) - 18 * (smooth(0.6, 0.7, u) - smooth(0.85, 0.95, u))
        self.torso(out, rot(X, -16 + 0.5 * br), rot(X, -14 + 1.2 * br), rot(Z, look * 0.35) @ rot(X, 14), rot(Z, look * 0.65) @ rot(X, 10 - br))
        return out, P - J["pelvis"]

    def crawl(self, u):
        """On hands and knees, as through a tent's door: the knee and the hand across from it move together."""
        J, out = self.J, {}
        hip = J["hip"].z
        thigh = (J["knee"] - J["hip"]).length
        P = Vector((0, 0, thigh + 0.07)) + Vector((0, 0.012 * sin(2 * u), 0.008 * cos(2 * u)))
        Qp = rot(Z, 3 * cos(u)) @ rot(X, -84)
        out["pelvis"] = Qp
        for s, tag in ((1, "R"), (-1, "L")):
            ph = u + (0 if s > 0 else 0.5)
            step = -0.10 * cos(ph)                               # forward while it's lifted
            lift = 0.035 * max(sin(ph), 0)
            knee_on = Vector((0.11 * s, step, 0.05 + lift))
            shin = (J["ankle"] - J["knee"]).length
            self.leg(out, s, tag, P, Qp, knee_on + Vector((0, -shin * 0.97, 0.03)), rot(X, -70), 4)
            out["toes" + tag] = rot(X, 30)
        self.torso(out, rot(Z, -3 * cos(u)) @ rot(X, 4), rot(Z, -2 * cos(u)) @ rot(X, 2), rot(X, 34), rot(X, 22))
        for s, tag in ((1, "R"), (-1, "L")):
            ph = u + (0.5 if s > 0 else 0)                       # the hand across from each knee
            sh, _ = self.chain(out, P, s)
            palm = Vector((0.15 * s, sh.y + 0.04 - 0.09 * cos(ph), 0.04 + 0.03 * max(sin(ph), 0)))
            self.reach(out, P, s, palm, Vector((0.4 * s, -1, 0)), hand=rot(X, -80) @ rot(Z, -10 * s), curl=10)
        return out, P - J["pelvis"]

    def ride(self, u):
        """On the ATV, its own frame (atv.py): hips on the seat, feet on the rests, hands on the grips, leaning
        a little forward; a little sway as it goes."""
        J, out = self.J, {}
        br = sin(u * 2)
        hip0 = (J["hip"] - J["pelvis"]) * Vector((0, 1, 1))
        P = ATV_HIP - hip0 + Vector((0.006 * sin(u), 0, 0.004 * br))
        Qp = rot(X, 6)
        out["pelvis"] = Qp
        for s, tag in ((1, "R"), (-1, "L")):
            heel = Vector((ATV_HEEL.x * s, ATV_HEEL.y, ATV_HEEL.z))
            ank = heel + (self.at("ankle", s) - self.at("heel", s)) * Vector((0, 1, 1))
            self.leg(out, s, tag, P, Qp, ank, rot(Z, -12 * s), 18)
        self.torso(out, rot(X, -ATV_LEAN * 0.0 - 10 + 0.4 * br), rot(X, -8 + 1.0 * br), rot(X, 9), rot(X, 9 - 0.8 * br))
        for s, tag in ((1, "R"), (-1, "L")):
            out["clavicle" + tag] = rot(Z, s * 6)
            grip = Vector((ATV_GRIP.x * s, ATV_GRIP.y, ATV_GRIP.z))
            self.reach(out, P, s, grip, Vector((0.7 * s, -0.4, -0.6)), hand=rot(Y, 90 * s) @ rot(X, -10), curl=85)
        return out, P - J["pelvis"]

    def bench(self, u, helm=False, hip=BOAT_HIP, feet=(0.15, 0.38)):
        """Sitting on a bench in the boat, feet on the sole, hands on the thighs, looking about; at the helm, the right
        hand on the tiller and the eyes ahead."""
        J, out = self.J, {}
        br = sin(u * 2)
        hip0 = (J["hip"] - J["pelvis"]) * Vector((0, 1, 1))
        P = Vector((0, 0, hip)) - hip0 + Vector((0, 0, 0.003 * br))
        Qp = rot(X, 8)
        out["pelvis"] = Qp
        for s, tag in ((1, "R"), (-1, "L")):
            heel = Vector((feet[0] * s, feet[1] + (0.05 if s < 0 else 0), 0.0))
            ank = heel + (self.at("ankle", s) - self.at("heel", s)) * Vector((0, 1, 1))
            self.leg(out, s, tag, P, Qp, ank, rot(Z, -10 * s), 12)
        if helm:
            look = 8 * (smooth(0.2, 0.35, u) - smooth(0.55, 0.7, u))
        else:
            look = 26 * (smooth(0.12, 0.22, u) - smooth(0.40, 0.50, u)) - 22 * (smooth(0.58, 0.68, u) - smooth(0.85, 0.95, u))
        self.torso(out, rot(X, -8 + 0.4 * br), rot(X, -5 + 1.0 * br), rot(Z, look * 0.35) @ rot(X, 6), rot(Z, look * 0.65) @ rot(X, 4 - 0.8 * br))
        for s, tag in ((1, "R"), (-1, "L")):
            out["clavicle" + tag] = rot(Z, s * 2) @ rot(Y, s * (1 - br))
            if helm and s > 0:
                self.reach(out, P, s, BOAT_TILLER, Vector((0.7, -0.5, -0.5)), curl=85)
            else:
                self.arm(out, s, tag, 26, 58 + 2 * br, apart=8, turn=25, wrist=10, curl=35)
        return out, P - J["pelvis"]

    def fish(self, u):
        """Standing with a fishing rod: the right hand out ahead at the waist, on the grip, the left by it on the reel;
        one foot a little forward, the weight going slowly from one to the other. The rod itself is the game's to aim."""
        J, out = self.J, {}
        br = sin(u * 2)
        k = J["neck"].z / 1.48                                   # their size
        P = J["pelvis"] + Vector((0.010 * sin(u), 0.0, -0.012))
        Qp = rot(Z, -6) @ rot(Y, -0.8 * sin(u))
        out["pelvis"] = Qp
        self.stance(out, P, Qp, (0.045, -0.05), (0.035, 0.12))
        look = 7 * sin(u + 0.2)
        self.torso(out, rot(Z, 2) @ rot(X, -2 + 0.3 * br), rot(Z, 2) @ rot(X, -2 + 1.0 * br), rot(Z, 2 + look * 0.4) @ rot(X, -3), rot(Z, look * 0.6) @ rot(X, -4 - 0.8 * br))
        for s, tag, at in ((1, "R", (0.13, 0.33, 1.02)), (-1, "L", (-0.03, 0.36, 0.98))):
            out["clavicle" + tag] = rot(Z, s * 5)
            self.reach(out, P, s, Vector(at) * k + Vector((0, 0, 0.004 * br)), Vector((0.75 * s, -0.5, -0.7)), hand=rot(Y, 70 * s) @ rot(X, 10) if s > 0 else rot(Z, 20) @ rot(X, 60) @ rot(Y, -50), curl=80)
        return out, P - J["pelvis"]

    def grip(self, out, P, s, at, fingers, thumb, pole, curl=78):
        """One hand round something at `at`, the fingers and the thumb pointing so."""
        f0, t0 = (Vector((v.x * s, v.y, v.z)) for v in HELD)
        Q = aim(f0, t0, Vector(fingers), Vector(thumb))
        size = self.J["neck"].z / 1.48
        self.reach(out, P, s, Vector(at) - Q @ ((f0 * 0.068 + t0.cross(f0) * s * 0.022) * size), Vector(pole), hand=Q, curl=curl)

    def seated(self, out, br):
        """On a canoe's seat, low, the feet close together ahead on its narrow floor."""
        J = self.J
        P = Vector((0, 0, CANOE_HIP)) - (J["hip"] - J["pelvis"]) * Vector((0, 1, 1)) + Vector((0, 0, 0.002 * br))
        Qp = rot(X, 6)
        out["pelvis"] = Qp
        for s, tag in ((1, "R"), (-1, "L")):
            heel = Vector((0.075 * s, 0.47 * self.k + (0.03 if s < 0 else 0), 0.0))
            ank = heel + (self.at("ankle", s) - self.at("heel", s)) * Vector((0, 1, 1))
            self.leg(out, s, tag, P, Qp, ank, rot(Z, -2 * s) @ rot(X, 8), 16)
        return P

    def paddle(self, u):
        """A stroke of the paddle on the right: the back turns into it, the lower arm all but straight, the upper hand pushing over."""
        out = {}
        P = self.seated(out, 0)
        turn = through([(0.0, (18, 0, 0)), (0.42, (-9, 0, 0)), (0.70, (5, 0, 0))], u).x          # degrees round to the left
        lean = through([(0.0, (20, 0, 0)), (0.42, (10, 0, 0)), (0.70, (10, 0, 0))], u).x
        self.torso(out, rot(Z, turn * 0.4) @ rot(X, -lean * 0.6), rot(Z, turn * 0.6) @ rot(X, -lean * 0.4), rot(Z, -turn * 0.5) @ rot(X, lean * 0.35), rot(Z, -turn * 0.45) @ rot(X, lean * 0.35))
        size = self.J["neck"].z / 1.48
        up = through([(t, g) for t, g, _ in STROKES], u)
        line = through([(t, d) for t, _, d in STROKES], u).normalized()
        up = Vector((up.x, up.y * size, up.z - (1 - size) * 0.55))
        low = up + line * SHAFT * size
        out["clavicleR"], out["clavicleL"] = rot(Z, 7), rot(Z, -8) @ rot(Y, 5)
        # the lower hand round the shaft, thumb up it, fingers out round its far side; the upper over the grip, knuckles ahead
        ahead = Vector((0.55, 0.80, 0.0))
        self.grip(out, P, 1, low, ahead - line * ahead.dot(line), -line, (0.75, -0.35, -0.75))
        over = (Vector((0.25, 0.75, 0.0)) + line * 0.75)
        self.grip(out, P, -1, up, over, Vector((0.85, -0.35, 0.25)), (-0.95, -0.15, -0.45), curl=66)
        return out, P - self.J["pelvis"]

    def drift(self, u):
        """Resting: the paddle across the thighs, a hand on it either side, looking about."""
        out, br = {}, sin(u * 2)
        P = self.seated(out, br)
        look = 24 * (smooth(0.12, 0.22, u) - smooth(0.40, 0.50, u)) - 20 * (smooth(0.58, 0.68, u) - smooth(0.85, 0.95, u))
        self.torso(out, rot(X, -7 + 0.4 * br), rot(X, -4 + 1.0 * br), rot(Z, look * 0.35) @ rot(X, 5), rot(Z, look * 0.65) @ rot(X, 4 - 0.8 * br))
        size = self.J["neck"].z / 1.48
        for s, tag, at in ((1, "R", (0.33, 0.30, 0.565)), (-1, "L", (-0.32, 0.27, 0.585))):
            out["clavicle" + tag] = rot(Z, s * 3)
            self.grip(out, P, s, Vector((at[0], at[1] * size, at[2] - (1 - size) * 0.12)), (0.10 * s, 0.88, -0.45), (-1.0 * s, 0.05, 0.0), (0.85 * s, -0.55, -0.35), curl=72)
        return out, P - self.J["pelvis"]

    def mirrored(self, fn):
        """The same on the left."""
        def turned(u):
            out, shift = fn(u)
            swap = lambda n: n[:-1] + "RL"["LR".index(n[-1])] if n[:-1] in ("clavicle", "upperArm", "foreArm", "hand", "fingers", "thigh", "shin", "foot", "toes") else n  # noqa: E731
            return {swap(n): Quaternion((q.w, q.x, -q.y, -q.z)) for n, q in out.items()}, Vector((-shift.x, shift.y, shift.z))
        return turned

    def canoefish(self, u):
        """Fishing from a canoe's seat."""
        return self.benchfish(u, hip=CANOE_HIP, feet=(0.075, 0.47 * self.k))

    def benchfish(self, u, **how):
        """The same sitting on a bench in the boat: feet braced a little apart, leaning in to it."""
        out, shift = self.bench(u, **how)
        P = shift + self.J["pelvis"]
        br = sin(u * 2)
        k = self.J["neck"].z / 1.48
        look = 7 * sin(u + 0.2)
        self.torso(out, rot(X, -6 + 0.4 * br), rot(X, -4 + 1.0 * br), rot(Z, look * 0.4) @ rot(X, 1), rot(Z, look * 0.6) @ rot(X, -3 - 0.8 * br))
        chest = P.z - self.J["pelvis"].z                          # how much lower than standing
        for s, tag, at in ((1, "R", (0.13, 0.36, 1.05)), (-1, "L", (-0.03, 0.39, 1.01))):
            out["clavicle" + tag] = rot(Z, s * 5)
            self.reach(out, P, s, Vector(at) * k + Vector((0, 0, chest + 0.004 * br)), Vector((0.75 * s, -0.5, -0.7)), hand=rot(Y, 70 * s) @ rot(X, 10) if s > 0 else rot(Z, 20) @ rot(X, 60) @ rot(Y, -50), curl=80)
        return out, shift

    def eat(self, u):
        """A helping of fish in the right hand, brought up to the mouth and bitten at each of BITES, and lowered to chew.
        Only the arm, the neck and the head are the game's to use of it (render/hikers.js): the rest may be doing anything."""
        J, out = self.J, {}
        P = J["pelvis"].copy()
        out["pelvis"] = Quaternion()
        self.stance(out, P, Quaternion(), (0.0, 0.0), (0.0, 0.0))
        t = u * EAT
        up = max(smooth(b - 0.55, b - 0.08, t) * (1 - smooth(b + 0.18, b + 0.75, t)) for b in BITES)
        out_ = smooth(0.0, 0.45, t) * (1 - smooth(EAT - 0.5, EAT, t))                    # taking hold, and done
        chew = sin(t * 1.7) * smooth(BITES[0] + 0.2, BITES[0] + 0.5, t) * (1 - up) * out_
        self.torso(out, Quaternion(), Quaternion(), rot(X, -7 * up), rot(X, -9 * up - 1.6 * chew))
        out["clavicleR"] = rot(Z, 5 * out_)
        mouth = J["head"] + Vector((0.0, 0.112, 0.012))
        k = J["neck"].z / 1.48
        low, high = Vector((0.115, 0.27, 1.17 * k)), mouth + Vector((0.062, 0.066, -0.118))
        at = low.lerp(high, up)
        fingers = Vector((-0.70, 0.55, -0.05)).lerp(Vector((-0.92, -0.05, -0.20)), up)
        thumb = Vector((-0.10, -0.10, 1.0)).lerp(Vector((-0.20, -0.62, 0.78)), up)
        self.reach(out, P, 1, at, Vector((0.65, -0.15, -1.0)), hand=aim(*HELD, fingers, thumb), curl=62)
        self.arm(out, -1, "L", 0, 14, apart=self.apart, turn=10, curl=14)
        return out, P - J["pelvis"]

    def leap(self, u):
        """In the air, from leaving the ground (u = 0) over the top (0.5) to reaching down to land (1): the knees
        drawn up and the arms swung forward and up, then out for balance as the feet go down."""
        J, out = self.J, {}
        i = 0 if u < LEAPS[1][0] else 1
        (u0, a), (u1, b) = LEAPS[i], LEAPS[i + 1]
        t = smooth(0, 1, (u - u0) / (u1 - u0))
        mix = lambda k: tuple(x + (y - x) * t for x, y in zip(a[k], b[k])) if isinstance(a[k], tuple) else a[k] + (b[k] - a[k]) * t  # noqa: E731
        g = {k: mix(k) for k in a}
        P = J["pelvis"] + Vector((0, 0, 0.01 * sin(u)))
        Qp = rot(X, -g["lean"] * 0.4)
        out["pelvis"] = Qp
        for s, tag, n in ((1, "R", 0), (-1, "L", 1)):
            Qf = rot(Z, -6 * s) @ rot(X, -g["point"])
            self.leg(out, s, tag, P, Qp, self.at("ankle", s) + Vector((0.01 * s, g["ahead"][n], g["lift"][n])), Qf, 4)
            out["toes" + tag] = rot(X, g["point"] * 0.3)
            self.arm(out, s, tag, g["arm"] + 6 + 4 * s * (1 - t), g["elbow"] + 8, apart=g["apart"], turn=8, wrist=-6, curl=24)
            out["clavicle" + tag] = rot(Z, s * 0.08 * g["arm"])
        self.torso(out, rot(X, -g["lean"] * 0.3), rot(X, -g["lean"] * 0.3),
                   rot(X, g["lean"] * 0.4), rot(X, g["lean"] * 0.5))
        return out, P - J["pelvis"]

    def climb(self, u):
        """Up a rock face WALL ahead: the right hand and the left foot move up together, then the left hand and the
        right foot, the others holding on. Hips in to the rock, knees turned out, looking up at the hands."""
        J, out, c = self.J, {}, CLIMB
        k = J["neck"].z / 1.48                                   # their size
        span = c["rise"] * self.k * c["hold"]                    # how far a held hand or foot goes down past the body

        def limb(p, mid):
            """A hand or foot, p of the way round from being put on the rock: how high, and how far off the rock."""
            p %= 1.0
            if p < c["hold"]:
                return mid * k + span * (0.5 - p / c["hold"]), 0.0
            q = (p - c["hold"]) / (1 - c["hold"])
            return mid * k + span * (smooth(0, 1, q) - 0.5), c["away"] * math.sin(math.pi * q) ** 0.8

        P = Vector((0.035 * sin(u), WALL - 0.25 * k, J["pelvis"].z - 0.12 * k + 0.018 * cos(2 * u)))
        Qp = rot(Z, 5 * sin(u)) @ rot(Y, -4 * sin(u)) @ rot(X, 2)
        out["pelvis"] = Qp
        ball = (self.at("ball", 1) - self.at("ankle", 1)).y
        for s, tag, ph in ((1, "R", 0.5 - 0.12), (-1, "L", -0.12)):          # each foot a little after the hand across from it
            z, off = limb(u + ph, c["foot"])
            turn = 32
            ank = Vector((s * 0.17 * k, WALL - 0.02 - ball * math.cos(math.radians(turn)) - off, z))
            self.leg(out, s, tag, P, Qp, ank, rot(Z, -turn * s) @ rot(X, 8), 58)
            out["toes" + tag] = rot(X, 12)
        look = 10 * sin(u - 0.1)
        self.torso(out, rot(Z, -3 * sin(u)) @ rot(X, 1), rot(Z, -3 * sin(u)) @ rot(X, 2), rot(Z, look * 0.4) @ rot(X, 12), rot(Z, look * 0.6) @ rot(X, 14))
        for s, tag, ph in ((1, "R", 0.0), (-1, "L", 0.5)):
            z, off = limb(u + ph, c["hand"])
            high = smooth(c["hand"] * k - span * 0.5, c["hand"] * k + span * 0.5, z)
            out["clavicle" + tag] = rot(Y, -s * (6 + 10 * high))
            at = Vector((s * (0.30 - 0.04 * high) * k, WALL - 0.07 - off, z))
            self.reach(out, P, s, at, Vector((s, -0.35, -0.8)), hand=self.palm(s, 180, 90, 12), curl=40 - 25 * (off > 0.005))
        return out, P - J["pelvis"]

    # ---- in the water: its surface WATER above the origin

    def afloat(self, out, Qp, neck):
        """Pose the pelvis so that the neck comes to `neck`. Returns where the pelvis is."""
        out["pelvis"] = Qp
        return Vector(neck) - Qp @ (self.J["neck"] - self.J["pelvis"])

    def kick(self, out, s, tag, P, Qp, ankle, pole, point=-40, turn=0):
        """Bend one leg so its ankle gets to `ankle`, the knee toward `pole`: for legs that hang in the water.
        point: degrees the foot is flexed (negative: toes pointed); turn: toes turned out."""
        hip0, knee0, ank0 = (self.at(k, s) for k in ("hip", "knee", "ankle"))
        a, f = (knee0 - hip0).length, (ank0 - knee0).length
        H = P + Qp @ (hip0 - self.J["pelvis"])
        to = ankle - H
        self.worst = max(self.worst, to.length / (a + f))
        D = min(to.length, (a + f) * 0.998)
        u, pole = to.normalized(), Vector(pole)
        v = (pole - u * pole.dot(u)).normalized()
        al = math.acos(min(max((a * a + D * D - f * f) / (2 * a * D), -1), 1))
        kn, an = H + (u * math.cos(al) + v * math.sin(al)) * a, H + u * D
        Wt, Ws = aim(knee0 - hip0, Y, kn - H, v), aim(ank0 - knee0, Y, an - kn, v)
        out["thigh" + tag] = Qp.inverted() @ Wt
        out["shin" + tag] = Wt.inverted() @ Ws
        out["foot" + tag] = rot(Z, -turn * s) @ rot(X, point)
        out["toes" + tag] = rot(X, min(point, 0) * 0.3)

    def palm(self, s, dip, roll=90, inward=0):
        """A hand in the water. dip: the fingers straight down at 0, straight ahead at 90; roll: 90 turns the palm down
        (or back, with the fingers down), 0 toward the middle; inward: degrees the fingers point in."""
        return rot(Z, s * inward) @ rot(X, dip) @ rot(Z, s * roll) @ rot(Y, s * 38)

    def tread(self, u):
        """Upright, head out of the water: the hands sculling out and in, the feet going round in turn."""
        J, out = self.J, {}
        lean, L = 12, (J["ankle"] - J["hip"]).length
        P = self.afloat(out, rot(Z, 2 * sin(u)) @ rot(X, -lean), (0, 0.05, WATER + 0.01 + 0.012 * sin(2 * u)))
        Qp = out["pelvis"]
        self.torso(out, rot(X, 2), rot(X, 1.5 * sin(2 * u)), rot(X, 4), rot(X, 5))
        for s, tag in ((1, "R"), (-1, "L")):
            w = u + (0 if s > 0 else 0.5)
            hip = P + Qp @ (self.at("hip", s) - J["pelvis"])
            ank = hip + Vector((s * (0.15 + 0.11 * cos(w)), -0.04 + 0.15 * sin(w), -L * (0.80 + 0.07 * cos(w - 0.2))))
            self.kick(out, s, tag, P, Qp, ank, (0.55 * s, 1, 0.1), -18 - 18 * cos(w), 10)
            out["clavicle" + tag] = rot(Y, -4 * s)
            sw = sin(u + 0.02 * s)                                # out and in
            palm = Vector((s * (0.36 + 0.15 * sw), 0.40 - 0.05 * sw, WATER - 0.13 - 0.03 * cos(2 * u)))
            self.reach(out, P, s, palm, Vector((0.8 * s, -0.5, -0.6)), hand=self.palm(s, 82, 90 + 24 * cos(u), 24), curl=8)
        return out, P - J["pelvis"]

    def breast(self, u):
        """Breaststroke, head up: the hands sweep out and in under the chin, shoot forward, and the legs whip
        round and together behind them; then a glide."""
        J, out = self.J, {}
        L = (J["knee"] - J["hip"]).length + (J["ankle"] - J["knee"]).length
        k = J["neck"].z / 1.48                                    # their size
        up = smooth(0.12, 0.40, u) * (1 - smooth(0.44, 0.68, u))  # the shoulders rise as the hands come in
        N = Vector((0, 0.26 - 0.03 * up, WATER - 0.045 + 0.075 * up))
        P = self.afloat(out, rot(X, -76 + 15 * up), N)
        Qp = out["pelvis"]
        self.torso(out, rot(X, 4), rot(X, 5), rot(X, 34 - 7 * up), rot(X, 30 - 6 * up))
        hand = through([(0.00, (0.07, 0.50, -0.05)), (0.08, (0.09, 0.50, -0.06)), (0.20, (0.31, 0.41, -0.10)), (0.32, (0.35, 0.18, -0.20)),
                        (0.42, (0.13, 0.17, -0.21)), (0.54, (0.06, 0.34, -0.11)), (0.68, (0.07, 0.50, -0.05)), (0.86, (0.07, 0.51, -0.05))], u)
        pull = smooth(0.08, 0.20, u) * (1 - smooth(0.36, 0.48, u))
        foot = through([(0.00, (0.05, 0.97, 0)), (0.34, (0.05, 0.96, 0)), (0.52, (0.15, 0.46, 0.03)), (0.60, (0.30, 0.48, 0.03)),
                        (0.70, (0.36, 0.74, 0)), (0.82, (0.10, 0.96, 0)), (0.90, (0.05, 0.97, 0))], u)
        drawn = smooth(0.38, 0.54, u) * (1 - smooth(0.68, 0.84, u))
        for s, tag in ((1, "R"), (-1, "L")):
            hip = P + Qp @ (self.at("hip", s) - J["pelvis"])
            ank = Vector((s * foot.x, hip.y - foot.y * L, hip.z - 0.05 + foot.z))
            self.kick(out, s, tag, P, Qp, ank, (s * (0.12 + 0.9 * drawn), 0, -1), -52 + 66 * drawn, 45 * drawn)
            out["clavicle" + tag] = rot(Y, -s * 9 * (1 - pull))
            at = Vector((s * hand.x, N.y + hand.y * k, N.z + hand.z))
            self.reach(out, P, s, at, Vector((s, -0.3 - 0.3 * (1 - pull), 0.25 - 0.9 * (1 - pull))),
                       hand=self.palm(s, 86 - 46 * pull, 86 + 24 * smooth(0.02, 0.14, u) * (1 - smooth(0.18, 0.32, u)) - 40 * smooth(0.26, 0.38, u) * (1 - smooth(0.46, 0.60, u)), 4 + 18 * pull), curl=6)
        return out, P - J["pelvis"]

    def crawlstroke(self, u):
        """Front crawl, looking where they're going: one arm pulls while the other comes over, the body rolling
        with them; six beats of the legs to a round."""
        J, out = self.J, {}
        L = (J["knee"] - J["hip"]).length + (J["ankle"] - J["knee"]).length
        k = J["neck"].z / 1.48
        roll = -26 * cos(u - 0.80)                                # the shoulder of the arm coming over is up
        N = Vector((0, 0.26, WATER - 0.005 + 0.010 * cos(2 * u)))
        P = self.afloat(out, rot(Y, 0.6 * roll) @ rot(X, -80), N)
        Qp = out["pelvis"]
        self.torso(out, rot(Z, 0.2 * roll) @ rot(X, 3), rot(Z, 0.2 * roll) @ rot(X, 4), rot(Z, -0.5 * roll) @ rot(X, 34), rot(Z, -0.4 * roll) @ rot(X, 27))
        for s, tag in ((1, "R"), (-1, "L")):
            w = (u + (0 if s > 0 else 0.5)) % 1.0
            hand = through([(0.00, (0.15, 0.49, -0.05)), (0.10, (0.15, 0.53, -0.13)), (0.27, (0.23, 0.33, -0.40)), (0.41, (0.13, -0.02, -0.47)),
                            (0.54, (0.21, -0.36, -0.26)), (0.63, (0.28, -0.42, -0.02)), (0.77, (0.40, -0.08, 0.19)), (0.90, (0.26, 0.33, 0.13))], w)
            over = smooth(0.52, 0.66, w) * (1 - smooth(0.92, 1.0, w))
            out["clavicle" + tag] = rot(Y, -s * 14 * (0.5 + 0.5 * cos(w - 0.02)))
            at = Vector((s * hand.x, N.y + hand.y * k, N.z + hand.z * k))
            dip = through([(0.00, (76, 0, 0)), (0.27, (14, 0, 0)), (0.41, (-8, 0, 0)), (0.60, (-55, 0, 0)), (0.80, (18, 0, 0))], w).x      # the fingers: ahead at 90, straight down at 0
            self.reach(out, P, s, at, Vector((s * (1 - 0.3 * over), -0.15, 0.45 + 0.75 * over)), hand=self.palm(s, dip, 84, 5), curl=8)
            hip = P + Qp @ (self.at("hip", s) - J["pelvis"])
            beat = sin(3 * u + (0 if s > 0 else 0.5))
            self.kick(out, s, tag, P, Qp, Vector((s * 0.075, hip.y - 0.965 * L, WATER - 0.13 + 0.10 * beat)), (0.1 * s, 0, -1), -52 + 10 * cos(3 * u + (0 if s > 0 else 0.5)))
        return out, P - J["pelvis"]

    def clips(self):
        """Every clip: (name, frames, what poses it), each with every bone it leaves alone at rest, or it would keep
        whatever the clip before it left there."""
        still = {b + t: Quaternion() for b in ("clavicle", "toes", "fingers") for t in "RL"}
        for name, frames, fn in self.each():
            def posed(u, fn=fn):
                out, shift = fn(u)
                return {**still, **out}, shift
            yield name, frames, posed

    def each(self):
        yield "idle", 8 * FPS, self.idle
        for name, g in GAITS.items():
            yield name, round(g["T"] * self.k * FPS), lambda u, g=g: self.gait(u, g)
        yield "chop", round(CHOP * FPS), self.chop
        yield "sit", 6 * FPS, self.sit
        yield "crawl", round(1.3 * FPS), self.crawl
        yield "ride", 4 * FPS, self.ride
        yield "tread", round(TREAD * FPS), self.tread
        yield "breast", round(SWIMS["breast"]["T"] * FPS), self.breast
        yield "swim", round(SWIMS["swim"]["T"] * FPS), self.crawlstroke
        yield "jump", round(JUMP * FPS), self.leap
        yield "climb", round(CLIMB["T"] * FPS), self.climb
        yield "bench", 8 * FPS, self.bench
        yield "helm", 6 * FPS, lambda u: self.bench(u, helm=True)
        yield "fish", 6 * FPS, self.fish
        yield "benchfish", 6 * FPS, self.benchfish
        yield "eat", round(EAT * FPS), self.eat
        yield "paddle", round(STROKE * FPS), self.paddle
        yield "paddleL", round(STROKE * FPS), self.mirrored(self.paddle)
        yield "drift", 8 * FPS, self.drift
        yield "driftL", 8 * FPS, self.mirrored(self.drift)
        yield "canoefish", 6 * FPS, self.canoefish


def rig(name, parents, heads, tails):
    """The skeleton, standing as sculpted."""
    import bpy
    arm = bpy.data.armatures.new(name)
    ob = bpy.data.objects.new("rig", arm)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode="EDIT")
    for n in heads:
        b = arm.edit_bones.new(n)
        b.head, b.tail = Vector(heads[n]), Vector(tails[n])
        if parents[n]:
            b.parent = arm.edit_bones[parents[n]]
    bpy.ops.object.mode_set(mode="OBJECT")
    return ob
