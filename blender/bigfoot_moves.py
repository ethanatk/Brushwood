"""How Bigfoot moves: idle, walk, lope and run, peeking round a tree, knocking on it, throwing rocks and being lifted off the ground, worked out from where the feet must be.

Each gait says where the feet touch and lift; the legs are bent to reach (so a planted foot stays
put), and the rest of the body follows. Angles are about the creature's own axes as it stands in
bigfoot.py: +X its right, +Y ahead, +Z up. Turning a hanging limb about +X swings it forward.
"""
import math

from mathutils import Matrix, Quaternion, Vector

FPS = 30
X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
rot = lambda axis, deg: Quaternion(axis, math.radians(deg))  # noqa: E731
sin = lambda u: math.sin(math.tau * u)  # noqa: E731
cos = lambda u: math.cos(math.tau * u)  # noqa: E731

# v: speed, m/s; T: seconds for one full stride; down: the part of it each foot is on the ground
# arm: how far the arms swing; elbow: how bent they are, trailing and leading; loose: how much the hands flop
GAITS = {
    # long, low and heavy: knees always bent, rolling from side to side, the arms left to swing by themselves
    "walk": dict(v=1.55, T=1.30, down=0.62, sink=0.150, bob=0.024, lift=0.17, lean=7, arm=37, elbow=(5, 26), loose=15, twist=9, roll=5.0, strike=3, off=36, ahead=0.10, sway=0.062, narrow=0.020),
    "lope": dict(v=3.6, T=0.84, down=0.40, sink=0.175, bob=0.048, lift=0.27, lean=13, arm=43, elbow=(8, 36), loose=20, twist=12, roll=4.5, strike=4, off=48, ahead=0.10, sway=0.040, narrow=0.030),
    "run": dict(v=6.5, T=0.62, down=0.27, sink=0.180, bob=0.062, lift=0.38, lean=19, arm=54, elbow=(10, 46), loose=24, twist=14, roll=3.5, strike=5, off=56, ahead=0.10, sway=0.025, narrow=0.040),
}
HUNCH = (6, 13)                 # degrees the back is rounded: at the waist, and between the shoulders
KNOCK, KNOCK_AT = 1.0, 0.56      # s for one blow on a tree, and when in it the fist lands (0..1)
THROW, THROW_AT = 1.9, 0.57      # s to throw a rock, and when in it he lets go
SHOULDERS = 8                   # degrees the shoulders are rolled forward


def smooth(a, b, x):
    t = min(max((x - a) / (b - a), 0), 1)
    return t * t * (3 - 2 * t)


class Poser:
    def __init__(self, J):
        self.J = {k: Vector(v) for k, v in J.items()}
        self.worst = 0

    def at(self, name, s):
        p = self.J[name]
        return Vector((p.x * s, p.y, p.z))

    def leg(self, out, s, tag, P, Qp, ankle, Qfoot, splay):
        """Bend one leg so its ankle gets to `ankle`."""
        hip0, knee0, ank0 = (self.at(k, s) for k in ("hip", "knee", "ankle"))
        v1, v2 = knee0 - hip0, ank0 - knee0
        H = P + Qp @ (hip0 - self.J["pelvis"])
        want = ankle - H
        full = (v1 + v2).length
        self.worst = max(self.worst, want.length / full)
        D = min(want.length, full * 0.995)
        lo, hi = -4.0, 150.0
        for _ in range(30):
            k = (lo + hi) / 2
            lo, hi = (k, hi) if (v1 + rot(X, -k) @ v2).length > D else (lo, k)
        qk = rot(X, -lo)
        base = rot(Z, -splay * s)
        u, w = v1 + qk @ v2, base.inverted() @ want
        fwd = math.degrees(math.atan2(w.y, -w.z) - math.atan2(u.y, -u.z))       # swing first, then lean out to reach
        q = rot(X, fwd)
        q = (q @ u).rotation_difference(w) @ q
        Qt = base @ q
        out["thigh" + tag] = Qp.inverted() @ Qt
        out["shin" + tag] = qk
        out["foot" + tag] = (Qt @ qk).inverted() @ Qfoot

    def arm(self, out, s, tag, swing, elbow, apart=7, turn=15, wrist=0, curl=0):
        """swing: from hanging, forward; turn: how far the palm is turned to face behind."""
        a = self.at("elbow", s) - self.at("shoulder", s)
        hang = rot(Y, s * (math.degrees(math.atan2(abs(a.x), -a.z)) - apart))    # from held out to hanging
        out["upperArm" + tag] = rot(X, swing) @ rot(Z, s * turn) @ hang
        ax = hang.inverted() @ X
        out["foreArm" + tag] = Quaternion(ax, math.radians(elbow)) @ rot(Y, s * 5)
        out["hand" + tag] = Quaternion(ax, math.radians(wrist))
        out["fingers" + tag] = rot(Y, s * curl)

    def gait(self, u, g):
        """The pose at u (0..1) of a stride: { bone: turn }, and the pelvis's shift."""
        J, out = self.J, {}
        v, T, down = g["v"], g["T"], g["down"]
        bent = g["lean"] + sum(HUNCH)                            # how far forward the shoulders are tipped in all
        reach = v * T * down                                     # how far the ground passes under a planted foot
        # the pelvis sinks as weight lands, rises over the leg, and swings with the striding leg
        P = J["pelvis"] + Vector((g["sway"] * sin(u - 0.06), 0, -g["sink"] - g["bob"] * cos(2 * (u - 0.06))))
        Qp = rot(Z, g["twist"] * cos(u)) @ rot(Y, -0.6 * g["roll"] * sin(u)) @ rot(X, -g["lean"] * 0.35)
        out["pelvis"] = Qp
        for s, tag in ((1, "R"), (-1, "L")):
            half = 0 if s > 0 else 0.5
            p = (u + half) % 1.0
            ank0, ball0 = self.at("ankle", s), self.at("ball", s)
            heel0 = self.at("heel", s)
            ball0.z = 0
            front, back = g["ahead"] + reach / 2, g["ahead"] - reach / 2
            if p < down:                                         # on the ground, going back with it
                q = p / down
                y, up = front - reach * q, 0.0
                pitch = g["strike"] * (1 - smooth(0, 0.16, q)) - g["off"] * smooth(0.58, 1.0, q) ** 1.3
            else:                                                # through the air; leaves and lands at the ground's own speed
                q = (p - down) / (1 - down)
                m = -v * T * (1 - down)
                h00, h10, h01, h11 = 2 * q**3 - 3 * q**2 + 1, q**3 - 2 * q**2 + q, -2 * q**3 + 3 * q**2, q**3 - q**2
                y = h00 * back + h10 * m + h01 * front + h11 * m
                up = g["lift"] * (math.sin(math.pi * q ** 0.75) ** 1.5) * (1 - 0.35 * q)
                pitch = -g["off"] * (1 - smooth(0.05, 0.72, q)) * (1 + 0.35 * math.sin(math.pi * min(q * 2.2, 1))) + g["strike"] * smooth(0.6, 1.0, q)
            Qf = rot(Z, -5 * s) @ rot(X, pitch)
            pivot0 = ball0 if pitch < 0 else heel0
            pivot = Vector((pivot0.x - g["narrow"] * s, y + (pivot0.y - ball0.y), up))
            self.leg(out, s, tag, P, Qp, pivot + Qf @ (ank0 - pivot0), Qf, 3)
            out["toes" + tag] = rot(X, min(max(-pitch, 0), 64) * (1 if p < down else 1 - smooth(down + 0.03, down + 0.20, p)))
            # The arms are not driven, only carried: each swings against its leg but late, its forearm later
            # still, straightening as it falls and folding as it is flung up, and the hand trails last of all.
            w = u + half - 0.07
            sw = -cos(w)
            fold = (0.5 - 0.5 * cos(w - 0.10)) ** 1.4
            lo, hi = g["elbow"]
            self.arm(out, s, tag, g["arm"] * sw + bent * 0.70 - 2 * cos(2 * w), lo + (hi - lo) * fold, apart=17 - 2 * sw,
                     turn=15 + 5 * sw, wrist=-g["loose"] * sin(w - 0.06), curl=16 + 8 * sin(w - 0.12))
            # the shoulder goes with it, and jolts down as the weight lands
            out["clavicle" + tag] = rot(Z, s * (SHOULDERS + 9 * sw)) @ rot(Y, s * (2 + 2.5 * cos(2 * (u - 0.10))))
        k = g["twist"]
        out["spine"] = rot(Z, -k * 1.0 * cos(u - 0.02)) @ rot(Y, g["roll"] * sin(u - 0.03)) @ rot(X, -g["lean"] * 0.35 - HUNCH[0])
        out["chest"] = rot(Z, -k * 1.2 * cos(u - 0.05)) @ rot(Y, 0.6 * g["roll"] * sin(u - 0.06)) @ rot(X, -g["lean"] * 0.30 - HUNCH[1] + 1.8 * cos(2 * (u - 0.04)))
        # the head stays low and out in front, looking ahead
        up = bent - 3
        out["neck"] = rot(Z, k * 0.5 * cos(u - 0.04)) @ rot(Y, -0.4 * g["roll"] * sin(u - 0.04)) @ rot(X, up * 0.35 - 1.2 * cos(2 * u - 0.1))
        out["head"] = rot(Z, k * 0.7 * cos(u - 0.04)) @ rot(Y, -0.6 * g["roll"] * sin(u - 0.04)) @ rot(X, up * 0.65 - 1.4 * cos(2 * u - 0.15))
        return out, P - J["pelvis"]

    def idle(self, u):
        """Eight seconds of standing about: breathing, shifting weight, looking round."""
        J, out = self.J, {}
        br = sin(u * 2)
        P = J["pelvis"] + Vector((0.050 * sin(u), 0.0, -0.075 + 0.004 * br))
        Qp = rot(Y, -2.2 * sin(u)) @ rot(Z, 2.5 * sin(u - 0.1)) @ rot(X, -3)
        out["pelvis"] = Qp
        for s, tag in ((1, "R"), (-1, "L")):
            foot = self.at("ankle", s) + Vector((0.02 * s, 0.05 * s, 0))
            self.leg(out, s, tag, P, Qp, foot, rot(Z, -6 * s), 7)
            self.arm(out, s, tag, 18 + 2.6 * sin(u - 0.10 + 0.05 * s) - 1.0 * br, 12 + 3 * sin(u - 0.20), apart=15 + 0.8 * br, turn=14,
                     wrist=5 * sin(u - 0.28), curl=12 + 5 * sin(u + 0.2 * s))
            out["clavicle" + tag] = rot(Z, s * SHOULDERS) @ rot(Y, s * (2 - 1.8 * br))
        out["spine"] = rot(Y, 2.0 * sin(u)) @ rot(X, -2 - HUNCH[0] + 0.4 * br)
        out["chest"] = rot(Y, 1.5 * sin(u)) @ rot(X, -HUNCH[1] + 1.6 * br)
        look = 24 * (smooth(0.12, 0.22, u) - smooth(0.40, 0.50, u)) - 20 * (smooth(0.56, 0.66, u) - smooth(0.84, 0.95, u))
        out["neck"] = rot(Z, look * 0.35) @ rot(X, 7)
        out["head"] = rot(Z, look * 0.65) @ rot(X, 13 - 1.6 * br - 2 * abs(look) / 24)
        return out, P - J["pelvis"]

    def stance(self, out, P, Qp, right, left, splay=7):
        """Both feet flat: how far each is moved from where it stands, (out, ahead)."""
        for s, tag, (x, y) in ((1, "R", right), (-1, "L", left)):
            self.leg(out, s, tag, P, Qp, self.at("ankle", s) + Vector((x * s, y, 0)), rot(Z, -8 * s), splay)

    def peek(self, u):
        """Crouched behind a tree that stands ahead of him to his left, a hand on it, leaning out to his right to watch."""
        J, out = self.J, {}
        br, out_ = sin(u * 2), 0.5 + 0.5 * cos(u)                # leans out, then draws back a little
        lean = 4 + 7 * out_
        P = J["pelvis"] + Vector((0.03 + 0.06 * out_, -0.02, -0.21 + 0.004 * br))
        Qp = rot(Y, lean * 0.3) @ rot(X, -10)
        out["pelvis"] = Qp
        self.stance(out, P, Qp, (0.10, 0.10), (0.06, -0.06), 10)
        self.arm(out, -1, "L", 74 + 2 * br, 48 - 8 * out_, apart=10, turn=8, wrist=-34, curl=6)
        self.arm(out, 1, "R", 27 + 1.5 * br, 26, apart=17, turn=14, wrist=4, curl=22)
        out["clavicleR"] = rot(Z, SHOULDERS) @ rot(Y, 2 - 1.8 * br)
        out["clavicleL"] = rot(Z, -SHOULDERS - 8) @ rot(Y, -4)
        out["spine"] = rot(Y, lean * 0.6) @ rot(X, -8 - HUNCH[0] + 0.4 * br)
        out["chest"] = rot(Y, lean * 0.5) @ rot(Z, 4) @ rot(X, -4 - HUNCH[1] + 1.6 * br)
        out["neck"] = rot(Y, -lean * 0.2) @ rot(X, 14)
        out["head"] = rot(Y, -lean * 0.3) @ rot(Z, 5 * sin(u - 0.2)) @ rot(X, 24 - 1.6 * br)
        return out, P - J["pelvis"]

    def knock(self, u):
        """One blow of his left fist on a tree standing ahead of him to his left. It lands at KNOCK_AT."""
        J, out = self.J, {}
        back = smooth(0.0, 0.42, u) * (1 - smooth(0.44, KNOCK_AT, u))
        hit = smooth(0.44, KNOCK_AT, u) * (1 - smooth(KNOCK_AT + 0.03, 0.95, u))
        P = J["pelvis"] + Vector((-0.02 * hit, -0.05 * back + 0.06 * hit, -0.13 - 0.02 * hit))
        Qp = rot(Z, 9 * back - 3 * hit) @ rot(X, -5 - 3 * hit)
        out["pelvis"] = Qp
        self.stance(out, P, Qp, (0.06, 0.16), (0.08, -0.14))
        self.arm(out, -1, "L", 62 + 26 * back + 50 * hit, 62 + 66 * back - 40 * hit, apart=14 + 12 * back + 4 * hit, turn=12 - 10 * hit, wrist=-14 * back + 6 * hit, curl=68)
        self.arm(out, 1, "R", 20 - 8 * back - 12 * hit, 24, apart=18, turn=14, curl=24)
        out["clavicleR"] = rot(Z, SHOULDERS)
        out["clavicleL"] = rot(Z, -SHOULDERS + 10 * back - 14 * hit) @ rot(Y, -6 * back)
        out["spine"] = rot(Z, 11 * back - 4 * hit) @ rot(X, -3 - HUNCH[0] - 4 * hit)
        out["chest"] = rot(Z, 12 * back - 4 * hit) @ rot(X, -HUNCH[1] + 3 * back - 4 * hit)
        out["neck"] = rot(Z, -12 * back + 5 * hit) @ rot(X, 9)
        out["head"] = rot(Z, -14 * back + 6 * hit) @ rot(X, 16 + 3 * hit)
        return out, P - J["pelvis"]

    def throw(self, u):
        """A rock picked up, drawn back over his right shoulder and flung; it leaves his hand at THROW_AT."""
        J, out = self.J, {}
        stoop = smooth(0.0, 0.14, u) * (1 - smooth(0.18, 0.36, u))
        wind = smooth(0.22, 0.44, u) * (1 - smooth(0.47, THROW_AT, u))
        fling = smooth(0.47, THROW_AT, u) * (1 - smooth(0.70, 1.0, u))
        P = J["pelvis"] + Vector((0.02 * wind, -0.10 * wind + 0.14 * fling, -0.10 - 0.24 * stoop - 0.05 * fling))
        Qp = rot(Z, -20 * wind + 18 * fling) @ rot(X, -4 - 26 * stoop + 5 * wind - 12 * fling)
        out["pelvis"] = Qp
        self.stance(out, P, Qp, (0.06, -0.20), (0.06, 0.24))
        # from the ground, up behind his ear, over the top and down across
        self.arm(out, 1, "R", 26 + 34 * stoop + 122 * wind + 56 * fling, 18 + 100 * wind - 8 * fling, apart=15 + 16 * wind, turn=14, wrist=-30 * wind + 26 * fling, curl=24 + 34 * (stoop + wind) * (1 - fling))
        self.arm(out, -1, "L", 22 + 16 * stoop + 44 * wind - 46 * fling, 22 + 14 * wind, apart=18 + 10 * wind, turn=14, curl=20)
        out["clavicleR"] = rot(Z, SHOULDERS - 12 * wind + 16 * fling) @ rot(Y, -12 * wind)
        out["clavicleL"] = rot(Z, -SHOULDERS)
        out["spine"] = rot(Z, -16 * wind + 17 * fling) @ rot(X, -HUNCH[0] - 24 * stoop + 8 * wind - 14 * fling)
        out["chest"] = rot(Z, -18 * wind + 18 * fling) @ rot(X, -HUNCH[1] - 14 * stoop + 10 * wind - 12 * fling)
        out["neck"] = rot(Z, 20 * wind - 18 * fling) @ rot(X, 8 + 14 * stoop - 4 * wind + 14 * fling)
        out["head"] = rot(Z, 24 * wind - 22 * fling) @ rot(X, 13 + 20 * stoop - 6 * wind + 16 * fling)
        return out, P - J["pelvis"]

    def lifted(self, u):
        """Off the ground, hanging in the light of the saucer that is taking him: legs kicking at nothing, arms out, looking up."""
        J, out = self.J, {}
        P = J["pelvis"] + Vector((0.03 * sin(u), 0, 0.03 * sin(2 * u)))
        Qp = rot(Y, 5 * sin(u)) @ rot(X, 7 + 3 * sin(2 * u))
        out["pelvis"] = Qp
        for s, tag in ((1, "R"), (-1, "L")):
            w = 3 * u + (0 if s > 0 else 0.5)
            kick = Vector((0.07 * s, 0.06 + 0.27 * sin(w), 0.20 + 0.13 * cos(w)))
            Qf = rot(Z, -8 * s) @ rot(X, -38 + 14 * cos(w - 0.1))
            self.leg(out, s, tag, P, Qp, self.at("ankle", s) + kick, Qf, 8)
            out["toes" + tag] = rot(X, -8)
            v = 2 * u + (0.1 if s > 0 else 0.45)
            self.arm(out, s, tag, 34 + 30 * sin(v), 34 + 20 * cos(v - 0.1), apart=62 + 16 * cos(v), turn=12, wrist=-12 * sin(v - 0.15), curl=8 + 8 * sin(v))
            out["clavicle" + tag] = rot(Z, s * SHOULDERS * 0.4) @ rot(Y, -s * (9 + 4 * cos(v)))
        out["spine"] = rot(Y, -3 * sin(u)) @ rot(X, 5 + 2 * sin(2 * u))
        out["chest"] = rot(Z, 5 * sin(2 * u + 0.2)) @ rot(X, 4)
        out["neck"] = rot(X, 16)
        out["head"] = rot(Z, 9 * sin(u + 0.2)) @ rot(X, 25 + 4 * sin(2 * u))
        return out, P - J["pelvis"]

    def clips(self):
        yield "idle", 8 * FPS, self.idle
        yield "peek", 7 * FPS, self.peek
        yield "knock", round(KNOCK * FPS), self.knock
        yield "throw", round(THROW * FPS), self.throw
        yield "lifted", 4 * FPS, self.lifted
        for name, g in GAITS.items():
            yield name, round(g["T"] * FPS), lambda u, g=g: self.gait(u, g)


def rig(parents, heads, tails):
    """The skeleton, standing as sculpted."""
    import bpy
    arm = bpy.data.armatures.new("bigfoot")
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


def animate(ob, poser):
    """Key every clip onto the skeleton. Returns { name: seconds }."""
    import bpy
    bpy.context.scene.render.fps = FPS
    rest = {b.name: b.matrix_local.to_quaternion() for b in ob.data.bones}
    ob.animation_data_create()
    made = {}
    for name, frames, fn in poser.clips():
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        ob.animation_data.action = act
        poser.worst, last = 0, {}
        for i in range(frames + 1):
            turns, shift = fn((i / frames) % 1.0)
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
        made[name] = frames / FPS
        print(f"{name}: {frames} frames, legs reach at most {poser.worst:.3f} of their length")
    for pb in ob.pose.bones:
        pb.matrix_basis = Matrix.Identity(4)
    return made
