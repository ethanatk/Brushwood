"""How a mountain goat moves: about its business on level ground, and up, down, along and between rocks; worked out from where the hooves must be.

Each movement says where each hoof is planted and when; the legs are bent to reach (so a planted hoof stays put), and the back, neck and head follow. Angles are about the
animal's own axes as it stands in goat.py: +X its right, +Y ahead, +Z up. Turning about +X lifts what points ahead, and swings what hangs down forward.

Slopes are in the clips, not left to whoever plays them: "climb", "scale" and "descend" and the stands that go with them ("uphill", "cling", "downhill") are made for ground of a certain grade (degrees, in
goat.json), with the root upright and the ground passing through it. A goat keeps its trunk much nearer level than the rock, folding the legs on the high side, and only so does
it look sure of itself. On another grade, turn the root by the difference. The four-beat gaits all begin with the same hoof, so walk, climb and descend can be mixed by grade.

A leap is three clips: "gather" (hind hooves planted throughout), "fly" (nothing planted; as long as the flight takes) and "land" (forehooves planted from its first frame).
Between them only the root moves, from where it stood to where it will stand. "turnL" and "turnR" are how it turns about where there's no room to: up on its hind legs with
its forehooves walking along the rock face beside it. EXTRA has the measures of both.
"""
import math

from mathutils import Matrix, Quaternion, Vector
import numpy as np

import bigfoot_moves as B
from bigfoot_moves import X, Y, Z, cos, rot, sin, smooth

FPS = B.FPS = 60
TIPPED = 43                                                 # degrees the face slopes down as it stands in goat.py

J = {k: np.array(v, dtype=float) for k, v in {      # the right side; the left is its mirror
    "pelvis": (0, -0.300, 0.690), "loin": (0, -0.130, 0.705), "chest": (0, 0.080, 0.690),
    "neck1": (0, 0.300, 0.680), "neck2": (0, 0.395, 0.738), "neck3": (0, 0.475, 0.812), "head": (0, 0.548, 0.892), "jaw": (0, 0.563, 0.822), "beard": (0, 0.610, 0.735), "beardTip": (0, 0.590, 0.610),
    "tail": (0, -0.440, 0.735), "tail2": (0, -0.472, 0.690), "tailTip": (0, -0.492, 0.635),
    "scap": (0.055, 0.215, 0.785), "shoulder": (0.098, 0.335, 0.565), "elbow": (0.102, 0.222, 0.468), "carpus": (0.093, 0.248, 0.275),
    "fetF": (0.090, 0.244, 0.098), "cofF": (0.091, 0.268, 0.036), "toeF": (0.091, 0.318, 0.0),
    "hip": (0.088, -0.325, 0.640), "stifle": (0.114, -0.200, 0.478), "hock": (0.092, -0.420, 0.305), "heel": (0.091, -0.452, 0.340),
    "fetH": (0.090, -0.396, 0.098), "cofH": (0.091, -0.370, 0.036), "toeH": (0.091, -0.322, 0.0),
}.items()}
V = {k: Vector(v) for k, v in J.items()}
FORE = [("scap", "scap", "shoulder"), ("hum", "shoulder", "elbow"), ("fore", "elbow", "carpus"), ("canF", "carpus", "fetF"), ("pasF", "fetF", "cofF"), ("hoofF", "cofF", "toeF")]
HIND = [("fem", "hip", "stifle"), ("tib", "stifle", "hock"), ("canH", "hock", "fetH"), ("pasH", "fetH", "cofH"), ("hoofH", "cofH", "toeH")]
MID = Vector((0, 0.0, 0.69))                                # the middle of the trunk: it tips and turns about this
MOUTH = rot(X, -TIPPED) @ Vector((0, 0.262, -0.048))        # from the poll
FEET = ("FR", "FL", "HR", "HL")
STAND = {"FR": 0.0, "FL": 0.030, "HR": -0.040, "HL": 0.0}   # how far each hoof is ahead of where it was sculpted, standing: every still pose begins and ends so
EAR_UP = (0.90, -0.22, 0.34)

# v: speed along the ground, m/s; T: s for one stride; on: when each hoof lands (0..1: hind left, fore left, hind right, fore right); down: the part of the stride each stays on
# the ground (hind, fore); grade: of the ground, degrees; tilt: of the trunk; ahead: how far forward the hooves are set, hind and fore; lift: how high they're carried; knee: how
# far the foreleg folds; off: a hoof's tilt as it leaves; air: how far it swings on past where it left and will land; track: how far in under the body they're set;
# z, surge, pitch, arch: how the body rises, pulls ahead, tips up and rounds its back through the stride
FLAT = dict(grade=0, side=0, tilt=0, out=0.0, track=0.0, surge=lambda u: 0, look=0.92, scap=11, sway=0.012, roll=2.0, yaw=2.2, air=(1.0, 1.0), ears=6, tail=0, ahead=(0.01, -0.01), arch=lambda u: 0)
GAITS = {
    # four even beats, stiff in the leg, the head nodding low
    "walk": {**FLAT, **dict(v=0.95, T=1.10, on=(0.0, 0.24, 0.5, 0.74), down=(0.65, 0.63), lift=(0.060, 0.070), knee=58, off=42, sink=0.016,
                            z=lambda u: 0.006 * cos(2 * (u - 0.08)), pitch=lambda u: 0.7 * cos(2 * (u - 0.2)), neck=-14, bob=2.8, beat=2)},
    # one hoof at a time and close to one line, looking where each is put: along a ledge
    "ledge": {**FLAT, **dict(v=0.42, T=1.60, on=(0.0, 0.24, 0.5, 0.74), down=(0.76, 0.75), lift=(0.055, 0.075), knee=60, off=30, sink=0.040, track=0.045, sway=0.020, roll=2.6, yaw=2.6,
                             z=lambda u: 0.004 * cos(2 * (u - 0.08)), pitch=lambda u: -2 + 0.6 * cos(2 * (u - 0.2)), neck=-40, bob=2.0, beat=2, ears=2)},
    # diagonal pairs, short and springy
    "trot": {**FLAT, **dict(v=2.4, T=0.58, on=(0.0, 0.5, 0.5, 0.0), down=(0.43, 0.40), lift=(0.095, 0.120), knee=84, off=56, sink=0.028, ahead=(0.02, -0.03), scap=15, air=(0.6, 0.6), sway=0.006, roll=1.6,
                            z=lambda u: -0.020 * cos(2 * (u - 0.215)), pitch=lambda u: 0.8 * sin(2 * u), neck=-6, bob=1.4, beat=2, ears=2, tail=22)},
    # a rocking gallop: heavy in front, the hump rising and falling
    "run": {**FLAT, **dict(v=6.0, T=0.48, on=(0.0, 0.50, 0.095, 0.41), down=(0.250, 0.215), lift=(0.14, 0.15), knee=98, off=64, sink=0.098, ahead=(0.05, -0.09), scap=22, air=(0.55, 0.25), sway=0, roll=0, yaw=1.5,
                           z=lambda u: 0.030 * cos(2 * (u - 0.36)) + 0.020 * cos(u - 0.36), pitch=lambda u: 6.5 * cos(u - 0.20), arch=lambda u: 3 + 11 * cos(u - 0.90), neck=-16, bob=5.0, beat=1, ears=-30, tail=40)},
    # up a steep slope: hind legs pushing, forelegs folded, then hauling on them
    "climb": {**FLAT, **dict(grade=40, tilt=27, out=0.035, v=0.50, T=1.15, on=(0.0, 0.24, 0.5, 0.74), down=(0.70, 0.68), lift=(0.085, 0.105), knee=66, off=26, sink=0.075, ahead=(0.143, -0.025), scap=14, sway=0.018, roll=2.6, yaw=3.2,
                             surge=lambda u: 0.014 * cos(2 * (u - 0.40)), z=lambda u: 0.010 * cos(2 * (u - 0.36)), pitch=lambda u: 1.6 * cos(2 * (u - 0.30)), neck=-6, bob=4.0, beat=2, ears=4, look=0.75)},
    # and down one: forelegs braced out ahead, haunches low, feeling for each hold
    "descend": {**FLAT, **dict(grade=-40, tilt=-23, v=0.45, T=1.25, on=(0.0, 0.24, 0.5, 0.74), down=(0.74, 0.72), lift=(0.070, 0.085), knee=52, off=22, sink=0.130, ahead=(0.070, -0.130), scap=12, sway=0.020, roll=2.8, yaw=3.0,
                               z=lambda u: 0.009 * cos(2 * (u - 0.10)), pitch=lambda u: 1.2 * cos(2 * (u - 0.24)), neck=-24, bob=2.4, beat=2, ears=2, look=0.55)},
    # rock too steep to walk on, in lunges: both hind hooves brought up close under it, a thrust, and the forehooves thrown to the next hold one after the other
    "scale": {**FLAT, **dict(grade=60, tilt=56, out=-0.185, v=0.45, T=1.20, on=(0.0, 0.52, 0.09, 0.66), down=(0.62, 0.66), lift=(0.110, 0.130), knee=78, off=22, sink=0.080, ahead=(0.225, 0.170), scap=20, sway=0.012, roll=2.0, yaw=2.4,
                             surge=lambda u: 0.055 * cos(u - 0.50), z=lambda u: 0.014 * cos(u - 0.44), pitch=lambda u: 5.0 * cos(u - 0.42), arch=lambda u: 3 + 7 * cos(u - 0.98), neck=8, bob=5.0, beat=1, ears=-10, look=0.6)},
}
# across a steep slope, the usual way of getting about up there: hooves nearly in one line, the legs on the high side folded; the rock rises on its left, or its right
for t, s in (("L", 1), ("R", -1)):
    GAITS["across" + t] = {**FLAT, **dict(side=50 * s, v=0.50, T=1.35, on=(0.0, 0.24, 0.5, 0.74), down=(0.73, 0.72), lift=(0.070, 0.090), knee=62, off=26, sink=0.085, track=0.040, sway=0.014, roll=2.4, yaw=2.6,
                                          z=lambda u: 0.005 * cos(2 * (u - 0.08)), pitch=lambda u: 0.8 * cos(2 * (u - 0.2)), neck=-22, bob=2.4, beat=2, ears=2)}
# the leap the clips were made for: m from stand to stand, and the height the root rises to; for one up or down, the height above the higher end is apex - ease * the rise, but not under low (a low, flat arc is a quick one)
JUMP = dict(on=2.0, apex=0.16, ease=0.25, low=0.06, gravity=9.81)
JUMP["seconds"] = 2 * math.sqrt(2 * JUMP["apex"] / JUMP["gravity"])
GATHER, LAND = 25 / FPS, 35 / FPS                           # s; their poses below are keyed over 0.62 and 0.85, and played that much quicker
OFF, DOWN = (0.330, 0.105), (-0.215, 0.050)                 # where the trunk is (ahead, up, of how it stands) as it leaves the ground, and as the forehooves touch
TURN = dict(pivot=0.17, wall=0.42, slope=70, hold=0.78, up=0.16, tip=47, near=0.20, far=0.10, face=0.33)     # it turns about a point this far behind its middle; the foot of the rock beside it; how steep that is; how high the forehooves go

INFO = {n: {"speed": g["v"], **{k: g[k] for k in ("grade", "side") if g[k]}} for n, g in GAITS.items()}
INFO.update({"uphill": {"speed": 0, "grade": 40}, "downhill": {"speed": 0, "grade": -40}, "cling": {"speed": 0, "grade": 60}, "haltL": {"speed": 0, "side": 50}, "haltR": {"speed": 0, "side": -50}})
INFO.update({n: {"speed": 0, "once": True} for n in ("lie", "sitdown", "gather", "fly", "land", "turnL", "turnR")})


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
    bone("head", J["head"], J["head"] + (0, 0.17, -0.16), "neck3")
    bone("jaw", J["jaw"], J["jaw"] + (0, 0.10, -0.10), "head")
    bone("beard", J["beard"], J["beardTip"], "jaw")
    bone("tail", J["tail"], J["tail2"], "pelvis")
    bone("tail2", J["tail2"], J["tailTip"], "tail")
    for s, t in ((1, "R"), (-1, "L")):
        m = np.array((s, 1, 1))
        root = J["head"] + np.array((0.054 * s, 0.014, 0.006))
        bone("ear" + t, root, root + np.array((EAR_UP[0] * s, *EAR_UP[1:])) * 0.11, "head")
        for chain, top in ((FORE, "chest"), (HIND, "pelvis")):
            for n, a, b in chain:
                bone(n + t, J[a] * m, J[b] * m, top)
                top = n + t
    return heads, tails, parents


def rig(parents, heads, tails):
    ob = B.rig(parents, heads, tails)
    ob.data.name = "goat"
    return ob


animate = B.animate


def pose(ob, turns, shift):
    """Hold the skeleton in one pose, for a picture."""
    import bpy
    rest = {b.name: b.matrix_local.to_quaternion() for b in ob.data.bones}
    for pb in ob.pose.bones:
        pb.matrix_basis = Matrix.Identity(4)
    for b, q in turns.items():
        pb = ob.pose.bones[b]
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = rest[b].inverted() @ q @ rest[b]
    ob.pose.bones["pelvis"].location = rest["pelvis"].inverted() @ shift
    bpy.context.view_layer.update()


def track(keys, name, t, ends=(None, None)):
    """What `name` is at t: a smooth line through the keys that have it, which never overshoots, and lies flat where two are the same. ends: its slope at either end."""
    pts = [(k, v[name]) for k, v in keys if name in v]
    if t <= pts[0][0]:
        return pts[0][1]
    if t >= pts[-1][0]:
        return pts[-1][1]
    n = len(pts)
    h = [pts[i + 1][0] - pts[i][0] for i in range(n - 1)]
    d = [(pts[i + 1][1] - pts[i][1]) / h[i] for i in range(n - 1)]
    m = [0.0] * n
    for i in range(1, n - 1):
        if d[i - 1] * d[i] > 0:
            a, b = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]
            m[i] = (a + b) / (a / d[i - 1] + b / d[i])
    m[0], m[-1] = ends[0] or 0.0, ends[1] or 0.0
    i = max(k for k in range(n - 1) if pts[k][0] <= t)
    q = (t - pts[i][0]) / h[i]
    return (2 * q**3 - 3 * q**2 + 1) * pts[i][1] + (q**3 - 2 * q**2 + q) * h[i] * m[i] + (-2 * q**3 + 3 * q**2) * pts[i + 1][1] + (q**3 - q**2) * h[i] * m[i + 1]


class Poser:
    def __init__(self):
        self.heads, _, self.parents = skeleton()
        self.heads = {k: Vector(v) for k, v in self.heads.items()}
        self.worst = self.tight = 0                          # how near a leg comes to being too short, or too long, for what is asked of it: 1 is as far as it goes
        self.extra = {"jump": {k: round(v, 4) for k, v in JUMP.items()}, "turn": {"on": round(-2 * TURN["pivot"], 4), "degrees": 180, "wall": TURN["wall"], "slope": TURN["slope"]},
                      "feet": {"fore": round(J["toeF"][1], 3), "hind": round(-J["toeH"][1], 3), "side": round(J["toeF"][0], 3)}}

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

    # ------------------------------------------------------------ trunk and legs
    def trunk(self, out, x=0.0, y=0.0, z=0.0, pitch=0.0, arch=0.0, roll=0.0, yaw=0.0):
        """Set the back, turned about the middle of the trunk; returns the pelvis's shift. arch: rounded up."""
        out["pelvis"] = rot(Z, yaw) @ rot(Y, roll) @ rot(X, pitch + arch)
        out["loin"] = rot(Z, -yaw) @ rot(Y, -roll * 0.8) @ rot(X, -arch * 0.8)
        out["chest"] = rot(Z, -yaw * 0.9) @ rot(Y, -roll * 0.9) @ rot(X, -arch * 0.45)
        return Vector((x, y, z)) + MID + out["pelvis"] @ (V["pelvis"] - MID) - V["pelvis"]

    def solve(self, v1, w, lo, hi, want):
        """The bend at which v1 and w(bend) together are as long as `want`, and the turn that points them along it."""
        full = max((v1 + w(lo)).length, 1e-6)
        self.worst = max(self.worst, want.length / full)
        self.tight = max(self.tight, (v1 + w(hi)).length / max(want.length, 1e-6))
        D = min(want.length, full * 0.999)
        for _ in range(28):
            k = (lo + hi) / 2
            lo, hi = (k, hi) if (v1 + w(k)).length > D else (lo, k)
        u = v1 + w(lo)
        q = rot(X, math.degrees(math.atan2(want.y, -want.z) - math.atan2(u.y, -u.z)))
        return lo, (q @ u).rotation_difference(want) @ q

    def foot(self, out, shift, name, toe, hoof=0.0, pastern=3.0, scap=0.0, knee=0.0, side=0.0):
        """Put the tip of one hoof at `toe`, the hoof and pastern tilted so."""
        w, t = name
        s = 1 if t == "R" else -1
        m = lambda k: Vector((V[k].x * s, V[k].y, V[k].z))  # noqa: E731
        Qh, Qp = rot(Y, side * 0.85) @ rot(X, hoof), rot(Y, side * 0.35) @ rot(X, pastern)
        cof, fet = m("cof" + w), m("fet" + w)
        want = Vector(toe) + Qh @ (cof - m("toe" + w)) + Qp @ (fet - cof)
        if w == "F":
            out["scap" + t] = rot(X, scap)
            p, Q = self.where(out, shift, "scap" + t)
            top = p + Q @ (m("shoulder") - m("scap"))
            v1, v2, v3 = m("elbow") - m("shoulder"), m("carpus") - m("elbow"), fet - m("carpus")
            k, q = self.solve(v1, lambda k: rot(X, k) @ (v2 + rot(X, -knee) @ v3), -50, 122, want - top)
            names, bends = ("hum", "fore", "can"), (None, rot(X, k), rot(X, -knee))
        else:
            p, Q = self.where(out, shift, "pelvis")
            top = p + Q @ (m("hip") - V["pelvis"])
            v1, v2, v3 = m("stifle") - m("hip"), m("hock") - m("stifle"), fet - m("hock")
            k, q = self.solve(v1, lambda k: rot(X, -k) @ (v2 + rot(X, k * 0.95) @ v3), -48, 112, want - top)
            names, bends = ("fem", "tib", "can"), (None, rot(X, -k), rot(X, k * 0.95))
        out[names[0] + t] = Q.inverted() @ q
        out[names[1] + t] = bends[1]
        out[names[2] + w + t] = bends[2]
        shank = q @ bends[1] @ bends[2]
        out["pas" + w + t] = shank.inverted() @ Qp
        out["hoof" + w + t] = Qp.inverted() @ Qh

    def rest_toe(self, name, ahead=None):
        """Where the tip of a hoof is, standing."""
        w, t = name
        v = V["toe" + w]
        return Vector((v.x * (1 if t == "R" else -1), v.y + (STAND[name] if ahead is None else ahead), 0))

    def stand(self, out, P, feet={}, grade=0, side=0):
        """All four hooves planted, flat on ground of that grade; feet: (in toward the middle, ahead) of where they were sculpted, for those not as usual."""
        for n in FEET:
            x, y = feet.get(n, (0, STAND[n]))
            v = self.rest_toe(n, y)
            v.x *= 1 - x / abs(v.x)
            v.z = v.y * math.tan(math.radians(grade)) - v.x * math.tan(math.radians(side))
            self.foot(out, P, n, v, grade, 3 + grade * 0.6, scap=y * 40 - grade * 0.12, side=side)

    # ------------------------------------------------------------ neck, beard, ears, tail
    def neck(self, out, shift, pitch, curve=0.0, nod=0.0, yaw=0.0, tilt=0.0, look=0.0, share=(1.0, 0.0, 0.0), jaw=0.0, chew=0.0):
        """pitch: the neck's lean, 0 as it was sculpted and down as it goes below, whatever the trunk does; curve: more of it toward the head; look: how far the head keeps
        from tipping with the neck; yaw: the whole look to one side; share: how the lean is spread up the neck. The beard hangs, whichever way the head is held."""
        _, Qc = self.where(out, shift, "chest")
        out["neck1"] = Qc.inverted() @ rot(Z, yaw * 0.22) @ rot(X, pitch * share[0])
        out["neck2"] = rot(Z, yaw * 0.20) @ rot(X, curve * 0.45 + pitch * share[1])
        out["neck3"] = rot(Z, yaw * 0.22) @ rot(X, curve * 0.55 + pitch * share[2])
        out["head"] = rot(Z, yaw * 0.36) @ rot(Y, tilt) @ rot(X, -(pitch + curve) * look + nod)
        out["jaw"] = rot(X, -jaw) @ rot(Z, chew)
        self.beard(out, shift)

    def beard(self, out, shift, swing=0.0):
        out.pop("beard", None)
        _, q = self.where(out, shift, "jaw")
        f = q @ Y
        up = q @ Z
        a = math.degrees(math.atan2(-f.x, f.y)) if math.hypot(f.x, f.y) > 0.35 else math.degrees(math.atan2(-up.x, up.y))
        hung = q.slerp(rot(Z, a) @ rot(X, swing), 0.72)
        # with its lips to the ground it trails: laid back until the end of it only brushes the grass
        top, hair = self.point(out, shift, "jaw", V["beard"]).z, V["beardTip"] - V["beard"]
        end = lambda k: top + 1.75 * (rot(Z, a) @ rot(X, -k) @ (rot(Z, -a) @ (hung @ hair))).z  # noqa: E731
        if end(0) < 0:
            lo, hi = 0.0, 100.0
            for _ in range(18):
                k = (lo + hi) / 2
                lo, hi = (k, hi) if end(k) < 0 else (lo, k)
            hung = rot(Z, a) @ rot(X, -hi) @ rot(Z, -a) @ hung
        out["beard"] = q.inverted() @ hung

    def ear(self, out, s, swivel=0.0, back=0.0, droop=0.0):
        """swivel: turned outward to the side; back: laid along the neck; droop: let down sideways."""
        up = Vector((EAR_UP[0] * s, *EAR_UP[1:])).normalized()
        out["earR" if s > 0 else "earL"] = rot(Z, back * s) @ rot(Y, droop * s) @ Quaternion(up, math.radians(-swivel * s))

    def tail(self, out, lift=0.0, side=0.0, curl=0.5):
        out["tail"] = rot(Y, side * 0.6) @ rot(X, -lift)
        out["tail2"] = rot(Y, side) @ rot(X, -lift * curl)

    # ------------------------------------------------------------ going somewhere
    def gait(self, u, g):
        out, v, T = {}, g["v"], g["T"]
        A = math.radians(g["grade"])
        ca, sa, ta = math.cos(A), math.sin(A), math.tan(A)
        along = g["surge"](u)
        P = self.trunk(out, g["sway"] * sin(u - 0.31) + g["side"] * 0.0005, g["out"] + along * ca, g["z"](u) - g["sink"] + along * sa, g["tilt"] + g["pitch"](u), g["arch"](u), g["roll"] * sin(u - 0.31) + g["side"] * 0.10, g["yaw"] * cos(u - 0.06))
        for i, name in enumerate(("HL", "FL", "HR", "FR")):
            n = 0 if name[0] == "H" else 1
            s = 1 if name[1] == "R" else -1
            rest = V["toe" + name[0]]
            down, ahead, lift = g["down"][n], g["ahead"][n], g["lift"][n]
            p = (u - g["on"][i]) % 1.0
            reach = v * T * down * ca                        # measured level, as the hooves' places are
            front, back = ahead + reach / 2, ahead - reach / 2
            if p < down:                                     # on the ground, going back with it
                q = p / down
                y, up = front - reach * q, 0.0
                heel = smooth(0.70, 1.0, q) ** 1.4
                hoof = -g["off"] * 0.62 * heel
                pastern = (9 + 1.2 * v) * math.sin(math.pi * min(q / 0.86, 1)) - g["off"] * 0.75 * heel              # the fetlock sinks under the weight
                knee = 0.0
            else:                                            # carried forward; leaves and lands at the ground's own speed
                q = (p - down) / (1 - down)
                m = -v * T * (1 - down) * ca * g["air"][n]
                y = (2 * q**3 - 3 * q**2 + 1) * back + (q**3 - 2 * q**2 + q) * m + (-2 * q**3 + 3 * q**2) * front + (q**3 - q**2) * m
                fold = math.sin(math.pi * q ** 0.80) ** 1.35
                up = lift * fold + (max(g["z"](u), 0) * smooth(0, 0.10, q) * (1 - smooth(0.90, 1, q)) if not g["grade"] else 0)
                hoof = -g["off"] * (0.62 * (1 - smooth(0, 0.35, q)) + 0.95 * fold * (1 - 0.35 * q)) * (1 - smooth(0.80, 1.0, q)) + 3 * smooth(0.85, 1, q) * (1 - smooth(0.97, 1, q))
                pastern = -g["off"] * (0.75 * (1 - smooth(0, 0.35, q)) + 0.80 * fold * (1 - 0.35 * q)) * (1 - smooth(0.80, 1.0, q))
                knee = g["knee"] * math.sin(math.pi * min(q * 1.12, 1) ** 0.85) ** 1.5
            sc = max(min(g["scap"] * (y - ahead) / (reach / 2), g["scap"]), -g["scap"])                              # the blade swings back while the hoof is down, forward as it's carried
            toe = Vector((rest.x * s - (g["track"] + 0.010 * min(v / 3, 1)) * s, rest.y + y, (rest.y + y) * ta + up))
            toe.z -= toe.x * math.tan(math.radians(g["side"]))
            self.foot(out, P, name, toe, hoof + g["grade"], pastern + g["grade"] * 0.55, scap=sc - g["grade"] * 0.12, knee=knee, side=g["side"])
        b = g["beat"]
        self.neck(out, P, g["neck"] + g["tilt"] * 0.6 + g["bob"] * cos(b * u - 0.12), curve=g["bob"] * 0.6 * cos(b * u - 0.2), look=g["look"], nod=-0.4 * g["bob"] * cos(b * u - 0.2))
        self.beard(out, P, 5 * min(v / 2, 1.6) * cos(b * u - 0.42))
        for s in (-1, 1):
            self.ear(out, s, swivel=10 + 5 * sin(u + 0.2 * s), back=max(-g["ears"], 0) + 2.5 * cos(b * u - 0.25), droop=max(g["ears"], 0) + 2 * cos(b * u - 0.3))
        self.tail(out, g["tail"] + 4 * cos(b * u - 0.3), side=4 * sin(u - 0.1))
        return out, P

    # ------------------------------------------------------------ staying put
    def idle(self, u):
        """Ten seconds at ease: the head no higher than the hump, a slow look to one side and the other, weight shifted from foot to foot."""
        out, br = {}, sin(u * 3)
        turn = lambda a, b, to: to * (smooth(a, a + 0.08, u) - smooth(b, b + 0.09, u))  # noqa: E731
        yaw = turn(0.14, 0.36, 32) + turn(0.56, 0.78, -36)
        P = self.trunk(out, 0.012 * sin(u), 0.004 * sin(u + 0.2) - 0.004 * sin(0.2), -0.006 + 0.0015 * br, 0, 0.25 * br, 1.0 * sin(u))
        self.stand(out, P)
        self.neck(out, P, -9 + 0.6 * br + 0.04 * abs(yaw), curve=-1, look=0.6, yaw=yaw, tilt=0.05 * yaw, nod=-1)
        flick = lambda c, w=0.012: math.exp(-(((u - c) / w) ** 2))  # noqa: E731
        self.ear(out, 1, swivel=6 + 34 * (smooth(0.30, 0.33, u) - smooth(0.50, 0.54, u)), back=24 * flick(0.90), droop=5)
        self.ear(out, -1, swivel=8 + 40 * (smooth(0.62, 0.65, u) - smooth(0.84, 0.88, u)), back=26 * flick(0.46), droop=5)
        w = smooth(0.40, 0.42, u) - smooth(0.50, 0.53, u)
        self.tail(out, 2 + 14 * w, side=22 * w * sin(u * 30))
        return out, P

    def alert(self, u):
        """Six seconds staring: head up as high as it goes, ears forward, quite still but for its breath."""
        out, br = {}, sin(u * 2)
        P = self.trunk(out, 0, 0.012, 0.002 + 0.0015 * br, 1.5, 0.2 * br)
        self.stand(out, P)
        yaw = 7 * (smooth(0.36, 0.41, u) - smooth(0.70, 0.76, u))
        self.neck(out, P, 23 + 0.5 * br, curve=9, look=0.62, yaw=yaw, nod=-3)
        for s in (-1, 1):
            self.ear(out, s, swivel=-10 + 14 * (smooth(0.50, 0.53, u) - smooth(0.60, 0.64, u)) * (s > 0), back=-10, droop=-6)
        self.tail(out, 10)
        return out, P

    def reach(self, out, P, want, low, high, **k):
        """Let the neck down until the mouth is at height `want`."""
        for _ in range(26):
            a = (low + high) / 2
            self.neck(out, P, a, **{n: v(a) if callable(v) else v for n, v in k.items()})
            z = self.point(out, P, "head", V["head"] + MOUTH).z
            low, high = (a, high) if z < want else (low, a)
        return a, z

    def graze(self, u):
        """Twelve seconds feeding: one forefoot ahead, cropping here and there, with small tugs of the head."""
        out = {}
        slow, bite = sin(u), sin(u * 14)
        side = 14 * slow + 6 * sin(2 * u + 0.2)
        P = self.trunk(out, 0.008 * slow, 0.030, -0.066, -10.0, -5.0, 0.6 * slow)
        self.stand(out, P, {"FR": (-0.03, 0.170), "FL": (-0.03, -0.060), "HR": (0, -0.040), "HL": (0, 0.050)})
        tug = max(bite, 0) ** 2 * (0.6 + 0.4 * sin(3 * u))
        a, z = self.reach(out, P, 0.012 + 0.020 * tug, -140, -40, curve=0, look=0, nod=lambda a: -40 - a + 6 * tug, yaw=side, tilt=0.15 * side, share=(0.72, 0.18, 0.10),
                          jaw=5 + 5 * sin(u * 14 + 0.25), chew=3 * sin(u * 14))
        if u == 0:
            print(f"grazing: neck let down {-a:.0f} degrees, lips {z:.3f} m off the ground")
        flick = lambda c, w=0.010: math.exp(-(((u - c) / w) ** 2))  # noqa: E731
        self.ear(out, 1, swivel=26 + 12 * sin(2 * u), droop=8, back=8 + 24 * flick(0.31) + 20 * flick(0.35))
        self.ear(out, -1, swivel=30 + 14 * sin(3 * u + 0.3), droop=8, back=8 + 24 * flick(0.74))
        w = smooth(0.40, 0.42, u) - smooth(0.52, 0.55, u)
        self.tail(out, 2 + 12 * w, side=26 * w * sin(u * 36))
        return out, P

    def browse(self, u):
        """Eight seconds nibbling what grows on the rock before it: the neck held out level, the lips working, now and then a pull."""
        out = {}
        pull = sum(math.exp(-(((u - c) / 0.030) ** 2)) for c in (0.16, 0.44, 0.63))
        side = 12 * sin(u + 0.1) + 5 * sin(3 * u)
        P = self.trunk(out, 0.006 * sin(u), 0.045 - 0.020 * pull, -0.018, 1.0, -1.5)
        self.stand(out, P, {"FR": (0, 0.070), "FL": (0, 0.0)})
        self.reach(out, P, 0.60 + 0.10 * sin(u - 0.1) + 0.03 * pull, -110, 10, curve=4, look=0.62, yaw=side, tilt=10 * sin(2 * u) + 9 * pull, nod=9 * pull,
                   jaw=4 + 4 * sin(u * 18), chew=4 * sin(u * 18 + 0.2))
        self.ear(out, 1, swivel=18 + 14 * sin(2 * u), droop=6, back=6)
        self.ear(out, -1, swivel=24 + 12 * sin(2 * u + 0.4), droop=6, back=6)
        self.tail(out, 3, side=3 * sin(u * 3))
        return out, P

    def perch(self, u):
        """Nine seconds on a point of rock no bigger than a dinner plate: all four hooves together, looking down one side, then out."""
        out, br = {}, sin(u * 3)
        down = smooth(0.10, 0.22, u) - smooth(0.42, 0.54, u)
        yaw = 34 * down - 40 * (smooth(0.62, 0.72, u) - smooth(0.88, 0.97, u))
        P = self.trunk(out, 0.010 * sin(u), 0.004 * sin(2 * u), -0.036 - 0.012 * down + 0.0015 * br, -2 * down, 6 + 2 * down + 0.3 * br, 1.2 * sin(u))
        self.stand(out, P, {"FR": (0.040, -0.150), "FL": (0.040, -0.170), "HR": (0.040, 0.170), "HL": (0.040, 0.150)})
        self.neck(out, P, -8 - 46 * down + 0.5 * br, curve=0, look=0.45, yaw=yaw, nod=-6 * down, tilt=0.1 * yaw)
        for s in (-1, 1):
            self.ear(out, s, swivel=4 + 8 * sin(u + 0.2 * s), droop=4 - 6 * down)
        self.tail(out, 4 + 4 * sin(u * 2))
        return out, P

    def slope(self, u, grade):
        """Eight seconds at rest on a climb, facing up it or down."""
        g = GAITS["scale" if grade > 50 else "climb" if grade > 0 else "descend"]
        out, br = {}, sin(u * 3)
        yaw = (30 if grade > 0 else -34) * (smooth(0.18, 0.28, u) - smooth(0.62, 0.74, u))
        P = self.trunk(out, 0.010 * sin(u), g["out"], -g["sink"] + (0.020 if grade < 50 else -0.010) + 0.0015 * br, g["tilt"], 0.3 * br, 1.0 * sin(u))
        a, b = g["ahead"]
        self.stand(out, P, {"FR": (0, b - 0.03), "FL": (0, b + 0.05), "HR": (0, a + 0.04), "HL": (0, a - 0.05)}, grade)
        self.neck(out, P, g["neck"] + g["tilt"] * 0.6 + 6 + 0.5 * br, look=g["look"], yaw=yaw, tilt=0.06 * yaw)
        for s in (-1, 1):
            self.ear(out, s, swivel=8 + 16 * sin(u + 0.25 * s), droop=4)
        self.tail(out, 3 + 2 * br)
        return out, P

    def halt(self, u, side):
        """Eight seconds stopped partway across a slope, looking down it."""
        g = GAITS["acrossL"]
        s = 1 if side > 0 else -1
        out, br = {}, sin(u * 3)
        down = smooth(0.14, 0.26, u) - smooth(0.58, 0.72, u)
        P = self.trunk(out, side * 0.0005 + 0.006 * sin(u), 0, -g["sink"] + 0.012 + 0.0015 * br, 0, 0.3 * br, side * 0.10 + 0.8 * sin(u))
        self.stand(out, P, {"FR": (g["track"], -0.020), "FL": (g["track"], 0.050), "HR": (g["track"], 0.035), "HL": (g["track"], -0.040)}, 0, side)
        self.neck(out, P, -10 - 14 * down + 0.5 * br, look=0.6, yaw=-s * 48 * down, tilt=-s * 5 * down)
        for e in (-1, 1):
            self.ear(out, e, swivel=8 + 14 * sin(u + 0.25 * e), droop=4)
        self.tail(out, 3 + 2 * br)
        return out, P

    def paw(self, u):
        """Digging out a bed: three rakes of a forehoof, then a look at it."""
        out = {}
        T, n = 0.21, 3
        q = u / T
        k = int(q) if q < n else None
        on = smooth(0.0, 0.03, u) * (1 - smooth(n * T - 0.02, n * T + 0.12, u))
        y, z, hoof, knee = 0.0, 0.0, 0.0, 0.0
        if k is not None:
            f = q - k
            if f < 0.55:                                     # carried up and out
                e = f / 0.55
                y0 = 0.0 if k == 0 else -0.150
                y = y0 + (0.120 - y0) * smooth(0, 1, e)
                z = 0.150 * math.sin(math.pi * e) ** 1.2
                hoof, knee = -52 * math.sin(math.pi * e), 66 * math.sin(math.pi * e)
            else:                                            # and raked back, hard
                e = (f - 0.55) / 0.45
                y, z = 0.120 - 0.270 * e ** 1.2, 0.0
                hoof = -24 * smooth(0.0, 0.5, e)
        else:
            e = min((q - n) / 0.75, 1)
            y, z, hoof, knee = -0.150 * (1 - smooth(0, 1, e)), 0.050 * math.sin(math.pi * e), -24 * (1 - smooth(0, 1, e)) - 10 * math.sin(math.pi * e), 40 * math.sin(math.pi * e)
        P = self.trunk(out, -0.022 * on, -0.025 * on, -0.020 - 0.012 * on, -4 * on, 0, -1.4 * on)
        self.stand(out, P)
        toe = self.rest_toe("FR") + Vector((0, y, z))
        self.foot(out, P, "FR", toe, hoof, 3 + hoof * 0.8, scap=y * 60, knee=knee)
        nod = 3 * math.sin(math.tau * q) * on
        self.neck(out, P, -38 + nod, look=0.35, nod=-6)
        for s in (-1, 1):
            self.ear(out, s, swivel=14, droop=6 + nod)
        self.tail(out, 8 * on, side=6 * on * sin(q))
        return out, P

    def rest(self, u):
        """Bedded down with its legs folded under, chewing the cud."""
        out, br = {}, sin(u * 3)
        P = Vector((0.0, 0.0, -0.350))
        out["pelvis"] = rot(Y, 6) @ rot(X, 5)
        out["loin"] = rot(Y, -2) @ rot(X, -2 + 0.4 * br)
        out["chest"] = rot(Y, -3) @ rot(X, -1 + 0.5 * br)
        for s, t in ((1, "R"), (-1, "L")):
            out["scap" + t] = rot(X, 6)
            out["hum" + t] = rot(Y, -7 * s) @ rot(X, 14)
            out["fore" + t] = rot(X, 66 + 3 * s)
            out["canF" + t] = rot(X, -168)
            out["pasF" + t] = rot(X, -28)
            out["hoofF" + t] = rot(X, -14)
            out["fem" + t] = rot(Y, -(20 if s > 0 else 12) * s) @ rot(X, 24)
            out["tib" + t] = rot(X, -62)
            out["canH" + t] = rot(X, 106)
            out["pasH" + t] = rot(X, -22)
            out["hoofH" + t] = rot(X, -14)
        yaw = 24 * (smooth(0.12, 0.22, u) - smooth(0.50, 0.60, u)) - 18 * (smooth(0.66, 0.74, u) - smooth(0.88, 0.97, u))
        self.neck(out, P, 6 + 0.6 * br, curve=2, look=0.7, yaw=yaw, nod=-2, jaw=4 + 4 * sin(u * 11), chew=6 * sin(u * 11 + 0.22))              # round and round, not up and down
        flick = lambda c, w=0.012: math.exp(-(((u - c) / w) ** 2))  # noqa: E731
        self.ear(out, 1, swivel=24 + 14 * sin(u), droop=6, back=24 * flick(0.44))
        self.ear(out, -1, swivel=30 + 16 * sin(2 * u + 0.3), droop=6, back=24 * flick(0.80))
        self.tail(out, -6)
        return out, P

    def lie(self, q):
        """Lying down, from standing (0) to bedded (1): onto its knees, then the haunches down and the legs folded under. Played backward it is getting up, haunches first."""
        (a, Pa), (b, Pb) = self.idle(0.0), self.rest(0.0)
        whole = smooth(0.15, 0.95, q)
        out = {}
        for n in {**a, **b}:
            x, y = a.get(n, Quaternion()), b.get(n, Quaternion())
            limb = n[:-1] if n[-1] in "RL" and not n.startswith("ear") else ""
            k = whole
            if limb:
                one = 0.05 if n.endswith("R") else 0.0              # one knee a little before the other
                k = smooth(0.10 - one, 0.48 - one, q) if limb in ("scap", "hum", "fore", "canF", "pasF", "hoofF") else smooth(0.40 - one, 0.88 - one, q)
            out[n] = x.slerp(y if x.dot(y) >= 0 else -y, k)
        dip = smooth(0.0, 0.25, q) * (1 - smooth(0.55, 0.95, q))      # the head goes down and forward to balance it
        out["neck1"] = out["neck1"] @ rot(X, 4 * dip)
        out["head"] = out["head"] @ rot(X, 10 * dip)
        roll = a["pelvis"].slerp(b["pelvis"], whole)
        lowest = lambda points, P: min(self.point(out, P, bone, at).z - off for bone, at, off in points)  # noqa: E731
        side = lambda k, t: Vector((V[k].x * (1 if t == "R" else -1), V[k].y, V[k].z))  # noqa: E731
        front = [(n + t, side(k, t), o) for t in "RL" for n, k, o in (("hoofF", "toeF", 0.0), ("canF", "fetF", 0.026), ("canF", "carpus", 0.038), ("fore", "elbow", 0.060))]
        back = [(n + t, side(k, t), o) for t in "RL" for n, k, o in (("hoofH", "toeH", 0.0), ("canH", "fetH", 0.026), ("canH", "heel", 0.018), ("canH", "hock", 0.036), ("tib", "stifle", 0.060))]
        front.append(("chest", Vector((0, 0.18, 0.345)), 0.0))
        back.append(("pelvis", Vector((0, -0.20, 0.385)), 0.0))
        P, tip = Pa.lerp(Pb, whole), 0.0
        for _ in range(14):                                          # let down until the lowest of each end is on the ground
            out["pelvis"] = rot(X, tip) @ roll
            P.z -= lowest(back, P)
            out["pelvis"] = rot(X, tip) @ roll
            tip -= math.degrees(lowest(front, P) / 0.55) * 0.8
            tip = max(min(tip, 12), -34)
        end, start = smooth(0.86, 1.0, q), 1 - smooth(0.0, 0.10, q)  # and into just how it lies
        out["pelvis"] = out["pelvis"].slerp(b["pelvis"], end).slerp(a["pelvis"], start)
        P = P.lerp(Pb, end).lerp(Pa, start)
        self.beard(out, P)
        return out, P

    # ------------------------------------------------------------ from one place to another, by keys
    def keyed(self, t, keys, ends={}):
        """A pose from keys: y, z, pitch, arch of the trunk; neck, curve, nod, look; for each hoof FR, FL, HR, HL: "FRy" and "FRz" (from where it stands), "FRh" its tilt, "FRk" the knee's."""
        v = lambda n, d=0.0: track(keys, n, t, ends.get(n, (None, None))) if any(n in k for _, k in keys) else d  # noqa: E731
        out = {}
        P = self.trunk(out, v("x"), v("y"), v("z"), v("pitch"), v("arch"), v("roll"), v("yaw"))
        for n in FEET:
            h = v(n + "h")
            y = v(n + "y")
            self.foot(out, P, n, self.rest_toe(n) + Vector((v(n + "x"), y, v(n + "z"))), h, v(n + "p", 3.0), scap=(STAND[n] * 40 if n[0] == "F" else 0) + v(n + "s"), knee=v(n + "k"))
        self.neck(out, P, v("neck"), curve=v("curve"), look=v("look"), nod=v("nod"), yaw=v("turn"), tilt=v("tilt"))
        for s in (-1, 1):
            self.ear(out, s, swivel=v("swivel", 8), back=v("ears"), droop=v("droop"))
        self.tail(out, v("tail"))
        return out, P

    AT_EASE = {**{n + k: 0.0 for n in FEET for k in "xyzhks"}, **{n + "p": 3.0 for n in FEET},
               "x": 0.0, "y": 0.0, "z": -0.006, "pitch": 0.0, "arch": 0.0, "roll": 0.0, "neck": -9.0, "curve": -1.0, "look": 0.6, "nod": -1.0, "turn": 0.0, "swivel": 7.0, "ears": 0.0, "droop": 5.0, "tail": 2.0}
    SAT = {"HRy": 0.250, "HLy": 0.225, "HRx": 0.030, "HLx": -0.030, "HRp": 40.0, "HLp": 40.0, "y": -0.045, "z": -0.232, "pitch": 40.0, "arch": 6.0, "neck": 4.0, "curve": 4.0, "look": 0.55, "nod": -2.0, "tail": 24.0}

    def sitdown(self, u):
        """Down on its haunches like a dog, as mountain goats do and hardly any other hoofed animal: the hind hooves stepped up under it, then the rump let down."""
        step = lambda a, b, n, to: [(a, {n + "y": 0.0, n + "z": 0.0, n + "k": 0.0, n + "h": 0.0, n + "x": 0.0, n + "p": 3.0}), ((a + b) / 2, {n + "z": 0.05, n + "h": -20.0}),  # noqa: E731
                                    (b, {n + "y": to[n + "y"], n + "z": 0.0, n + "h": 0.0, n + "x": to[n + "x"], n + "p": 8.0})]
        keys = [(0.0, self.AT_EASE), *step(0.06, 0.24, "HR", self.SAT), *step(0.26, 0.44, "HL", self.SAT), (0.44, {"z": -0.075, "pitch": 9.0, "y": -0.010, "arch": 9.0, "neck": -6.0}), (1.0, {**self.AT_EASE, **self.SAT})]
        return self.keyed(u, sorted(keys, key=lambda k: k[0]))

    def sit(self, u):
        """Nine seconds sat on its haunches, looking out over the country."""
        br = sin(u * 3)
        yaw = 30 * (smooth(0.14, 0.26, u) - smooth(0.44, 0.56, u)) - 26 * (smooth(0.62, 0.72, u) - smooth(0.86, 0.97, u))
        k = {**self.AT_EASE, **self.SAT}
        k.update(z=k["z"] + 0.0015 * (br - 0.0), arch=k["arch"] + 0.5 * br, neck=k["neck"] + 0.6 * br, turn=yaw, tilt=0.06 * yaw)
        out, P = self.keyed(0.0, [(0.0, k)])
        self.ear(out, 1, swivel=7 + 16 * smooth(0.3, 0.33, u) * (1 - smooth(0.6, 0.64, u)), droop=5)
        return out, P

    def gather(self, u):
        """Into a leap: down on its haunches, forehooves up, and off. The hind hooves never move; by the last frame the trunk is OFF, going as fast as the flight begins."""
        T = 0.62
        t = u * T
        go = ((JUMP["on"] - OFF[0] + DOWN[0]) / JUMP["seconds"], math.sqrt(2 * JUMP["gravity"] * JUMP["apex"]) + (DOWN[1] - OFF[1]) / JUMP["seconds"])
        go = [v * GATHER / T for v in go]
        fore = lambda n, a: [(a, {n + "y": 0.0, n + "z": 0.0, n + "h": 0.0, n + "k": 0.0, n + "p": 3.0, n + "s": 0.0}), (T, self.AIR0(n))]  # noqa: E731
        keys = [(0.0, self.AT_EASE), (0.30, {"y": -0.075, "z": -0.150, "pitch": 3.0, "arch": 10.0, "neck": -26.0, "nod": 6.0, "HRh": 0.0, "HLh": 0.0, "HRp": 16.0, "HLp": 16.0}),
                (0.34, {"y": -0.070, "z": -0.146}), *fore("FR", 0.36), *fore("FL", 0.39),
                (0.46, {"HRh": -8.0, "HLh": -8.0, "HRp": 6.0, "HLp": 6.0}),
                (T, {"y": OFF[0], "z": OFF[1], "pitch": 21.0, "arch": -6.0, "neck": 4.0, "curve": 2.0, "look": 0.7, "nod": 0.0, "HRh": -58.0, "HLh": -58.0, "HRp": -46.0, "HLp": -46.0, "tail": 30.0, "ears": 14.0})]
        # hooves tip about their points, which stay put
        return self.keyed(t, sorted(keys, key=lambda k: k[0]), {"y": (None, go[0]), "z": (None, go[1])})

    def AIR0(self, n):
        return {n + "y": 0.300 if n == "FR" else 0.260, n + "z": 0.400 if n == "FR" else 0.370, n + "h": -58.0, n + "p": -44.0, n + "k": 72.0, n + "s": 14.0}

    def fly(self, u):
        """In the air. The root goes on its own arc from stand to stand; this is the trunk and legs about it, from how "gather" ends to how "land" begins, stretched over however long the flight is."""
        off, on = {**self.AT_EASE, **{k: v for n in ("FR", "FL") for k, v in self.AIR0(n).items()}, "neck": 4.0, "curve": 2.0, "look": 0.7, "nod": 0.0, "tail": 30.0, "ears": 14.0,
                   "HRh": -58.0, "HLh": -58.0, "HRp": -46.0, "HLp": -46.0, "pitch": 21.0, "arch": -6.0}, self.TOUCH
        mid = {"FRy": 0.330, "FRz": 0.370, "FLy": 0.300, "FLz": 0.340, "FRk": 80.0, "FLk": 80.0, "HRz": 0.300, "HLz": 0.270, "HRy": 0.045, "HLy": 0.020, "HRh": -44.0, "HLh": -44.0, "pitch": 3.0, "arch": 6.0}
        out, P = {}, None
        keys = [(0.0, off), (0.48, mid), (1.0, on)]
        k = {n: track(keys, n, u) for n in off}
        k["y"], k["z"] = OFF[0] + (DOWN[0] - OFF[0]) * u, OFF[1] + (DOWN[1] - OFF[1]) * u
        return self.keyed(0.0, [(0.0, k)])

    TOUCH = {**{n + k: 0.0 for n in FEET for k in "xyzhks"}, **{n + "p": 3.0 for n in FEET}, "FRs": 10.0, "FLs": 10.0, "FRh": 6.0, "FLh": 6.0,
             "HRy": 0.180, "HRz": 0.330, "HRh": -36.0, "HRp": -30.0, "HLy": 0.150, "HLz": 0.300, "HLh": -36.0, "HLp": -30.0,
             "x": 0.0, "y": DOWN[0], "z": DOWN[1], "pitch": -17.0, "arch": 10.0, "roll": 0.0, "neck": 6.0, "curve": 4.0, "look": 0.8, "nod": -4.0, "turn": 0.0, "swivel": 7.0, "ears": 8.0, "droop": 5.0, "tail": 26.0}

    def land(self, u):
        """The forehooves are down from the first frame; the haunches swing in under it, it gives, and stands."""
        T = 0.85
        t = u * T
        go = ((JUMP["on"] - OFF[0] + DOWN[0]) / JUMP["seconds"], -math.sqrt(2 * JUMP["gravity"] * JUMP["apex"]) + (DOWN[1] - OFF[1]) / JUMP["seconds"])
        go = [v * LAND / T for v in go]
        hind = lambda n, b: [(b, {n + "y": 0.0, n + "z": 0.0, n + "h": 0.0, n + "p": 3.0})]  # noqa: E731
        keys = [(0.0, self.TOUCH), (0.05, {"FRh": 0.0, "FLh": 0.0}), (0.12, {"pitch": -14.0, "FRp": 14.0, "FLp": 14.0}), *hind("HR", 0.20), *hind("HL", 0.235),
                (0.24, {"y": 0.045, "z": -0.135, "pitch": -4.0, "arch": 12.0, "neck": -20.0, "nod": 4.0, "HRp": 3.0}), (0.30, {"HRp": 14.0, "HLp": 14.0}),
                (0.60, {"y": 0.010, "z": 0.004, "pitch": 1.0, "arch": 0.0, "neck": -2.0, "FRp": 3.0, "FLp": 3.0, "HRp": 3.0, "HLp": 3.0, "FRs": 0.0, "FLs": 0.0}), (T, self.AT_EASE)]
        return self.keyed(t, sorted(keys, key=lambda k: k[0]), {"y": (go[0], None), "z": (go[1], None)})

    def turn(self, u, side):
        """About, on a ledge with no room for it: up on its hind legs toward the rock beside it, forehooves on that, and down facing the other way. side: -1 to its left, 1 to its right."""
        C = Vector((0, -TURN["pivot"], 0))
        f = TURN["face"]                                                        # quickly round until it nearly faces the rock, slowly across that, and quickly on
        round_ = [(0.10, {"a": 0.0}), (0.38, {"a": f}), (0.62, {"a": 1 - f}), (0.90, {"a": 1.0})]
        at = lambda u: -side * 180 * track(round_, "a", u)  # noqa: E731
        up = lambda u: smooth(0.08, 0.36, u) * (1 - smooth(0.64, 0.90, u))  # noqa: E731
        world = lambda p, u: C + rot(Z, at(u)) @ (Vector(p) - C)  # noqa: E731
        local = lambda p, u: C + rot(Z, -at(u)) @ (Vector(p) - C)  # noqa: E731
        near, far = TURN["near"], TURN["far"]
        inn, outer = ("R", "L") if side > 0 else ("L", "R")
        sx = lambda n: 1 if n[1] == "R" else -1  # noqa: E731
        # where each hoof is planted, in the world, and from when to when
        up_on = lambda n, u, y=0.0: world((0.098 * sx(n), -TURN["pivot"] - 0.030 + y, 0), u)  # noqa: E731
        rock = lambda n, y: Vector((side * (TURN["wall"] + TURN["hold"] / math.tan(math.radians(TURN["slope"]))), C.y + y, TURN["hold"] + (0.05 if n[1] == inn else 0.0)))  # noqa: E731
        end = lambda n: world(self.rest_toe(n), 1.0)  # noqa: E731
        plan = {
            "H" + outer: [(-1, 0.10, self.rest_toe("H" + outer)), (0.21, 0.40, up_on("H" + outer, 0.33)), (0.50, 0.68, up_on("H" + outer, 0.59)), (0.79, 2, end("H" + outer))],
            "H" + inn: [(-1, 0.24, self.rest_toe("H" + inn)), (0.34, 0.54, up_on("H" + inn, 0.45)), (0.64, 0.82, up_on("H" + inn, 0.74)), (0.92, 2, end("H" + inn))],
            "F" + inn: [(-1, 0.10, self.rest_toe("F" + inn)), (0.36, 0.49, rock("F" + inn, near)), (0.56, 0.64, rock("F" + inn, -far)), (0.88, 2, end("F" + inn))],
            "F" + outer: [(-1, 0.13, self.rest_toe("F" + outer)), (0.40, 0.53, rock("F" + outer, far + 0.10)), (0.59, 0.66, rock("F" + outer, 0.10 - near)), (0.91, 2, end("F" + outer))],
        }
        out, r = {}, up(u)
        P = self.trunk(out, 0, -0.045 * r, -0.006 + TURN["up"] * r - 0.030 * (smooth(0.0, 0.10, u) - smooth(0.12, 0.24, u)) - 0.040 * (smooth(0.80, 0.90, u) - smooth(0.90, 1.0, u)), TURN["tip"] * r, -5 * r)
        for n in FEET:
            fore = n[0] == "F"
            hoof = pastern = knee = scap = 0.0
            for (a0, a1, pa), nxt in zip(plan[n], plan[n][1:] + [None]):
                onrock = 1.0 if pa.z > 0.1 else 0.0
                if a0 <= u <= a1:
                    p, hoof, pastern = local(pa, u), 62 * onrock, 3 + 30 * onrock
                    break
                if nxt and a1 < u < nxt[0]:
                    q = (u - a1) / (nxt[0] - a1)
                    A, D = local(pa, a1), local(nxt[2], nxt[0])
                    big = fore and (pa.z < 0.1) != (nxt[2].z < 0.1)              # from the ground up onto the rock, or back
                    p = A.lerp(D, smooth(0, 1, q))
                    b = math.sin(math.pi * q)
                    p.z += (0.10 if big else 0.055) * b
                    if big:
                        p.y -= 0.10 * b
                    r2 = 1.0 if nxt[2].z > 0.1 else 0.0
                    lean = onrock + (r2 - onrock) * smooth(0, 1, q)
                    hoof, pastern, knee = 62 * lean - 40 * b, 3 + 30 * lean - 34 * b, (70 if big else 24) * b if fore else 0.0
                    break
            scap = 14 * r if fore else 0.0
            self.foot(out, P, n, p, hoof, pastern, scap=scap + (STAND[n] * 40 * (1 - r) if fore else 0), knee=knee)
        ahead = smooth(0.02, 0.20, u) - smooth(0.60, 0.90, u)                   # it looks where it's going, over the shoulder
        self.neck(out, P, -9 + 20 * r, curve=-1 + 9 * r, look=0.6, nod=-1 - 8 * r, yaw=-side * 42 * ahead)
        for s in (-1, 1):
            self.ear(out, s, swivel=7, back=10 * r, droop=5)
        self.tail(out, 2 + 22 * r)
        # and all of it round
        Q = rot(Z, at(u))
        P = C + Q @ (V["pelvis"] + P - C) - V["pelvis"]
        out["pelvis"] = Q @ out["pelvis"]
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
        yield "stand", 10 * FPS, self.idle
        yield "alert", 6 * FPS, self.alert
        yield "graze", 12 * FPS, self.graze
        yield "browse", 8 * FPS, self.browse
        yield "perch", 9 * FPS, self.perch
        yield "uphill", 8 * FPS, lambda u: self.slope(u, 40)
        yield "downhill", 8 * FPS, lambda u: self.slope(u, -40)
        yield "cling", 8 * FPS, lambda u: self.slope(u, 60)
        yield "haltL", 8 * FPS, lambda u: self.halt(u, 50)
        yield "haltR", 8 * FPS, lambda u: self.halt(u, -50)
        yield "paw", round(2.6 * FPS), self.paw
        yield "lie", round(2.7 * FPS), self.once(self.lie)
        yield "rest", 10 * FPS, self.rest
        yield "sitdown", round(1.9 * FPS), self.once(self.sitdown)
        yield "sit", 9 * FPS, self.sit
        for name, g in GAITS.items():
            yield name, round(g["T"] * FPS), lambda u, g=g: self.gait(u, g)
        yield "gather", round(GATHER * FPS), self.once(self.gather)
        yield "fly", round(JUMP["seconds"] * FPS), self.once(self.fly)
        yield "land", round(LAND * FPS), self.once(self.land)
        yield "turnL", round(2.7 * FPS), self.once(lambda u: self.turn(u, -1))
        yield "turnR", round(2.7 * FPS), self.once(lambda u: self.turn(u, 1))
