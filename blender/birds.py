"""The making of the middling birds (raven.py, gull.py) and the small ones (songbirds.py): body, head and leg sculpted, wings and tail laid with long feathers, all on the skeleton of
birds_moves.py. Each bird gives its measures (a Species), its shapes and its colours; make() here writes assets/models/<name>.glb and .json.

    blender -b --factory-startup -P blender/raven.py       (add  -- look perch:0:side soar:0.3:under ...  for pictures in $BIRD_PREVIEW: clip, moment, view; a kind's name for that one)

Meshes, all on the same bones: one to a kind of bird, and one of few triangles for afar ("…Far"). Everything is coloured by COLOR_0.

A small bird is sculpted larger than life, about as large as the gull, and everything shrunk by its Species' `scale` at the end; its quick movements are drawn
out for the sake of the frames, and quickened again in the file (`paces`).
"""
import json
import math
import os
import struct
import sys
import time

import bpy
import numpy as np
from mathutils import Matrix, Vector

import bigfoot_moves as B
import common as C
import eagle as E
import sculpt as S
from bigfoot import mix, ramp, shoot, stage, unit

PLUME, HORN, SKIN, EYES, CLAWS = range(5)                  # the materials, as the eagle's
A = lambda *v: np.array(v, dtype=float)  # noqa: E731
fuzz, scatter, facing, skinned = E.fuzz, E.scatter, E.facing, E.skinned


# where head and body meet when they're one surface (m, in the head's axes): the face from `face` on is left alone, and melted in full from `back` on; the body
# is kept behind `trunk` or below `low`, and the head before `skull`
SEAM = dict(face=0.024, back=-0.008, trunk=-0.012, low=-0.052, skull=-0.022)
ALONG = A(0, 0.14, 0.32, 0.50, 0.64, 0.76, 0.87, 0.94, 0.98, 1.0)                  # where a long feather has points, along it


class Maker:
    """One species. look: its shapes and colours (raven.py says what it must have; lay, also, extra and GAZE, which only some have, are in owl.py)."""

    def __init__(self, sp, look):
        self.sp, self.look, self.J = sp, look, sp.J
        self.names = list(sp.skeleton()[0])
        self.ix = {n: i for i, n in enumerate(self.names)}
        self.other = [self.ix[n[:-1] + {"R": "L", "L": "R"}[n[-1]]] if n[-1] in "RL" else i for i, n in enumerate(self.names)]
        self.HR = S.turn("X", -sp.face)
        self.seam = {**SEAM, **getattr(look, "SEAM", {})}
        self.f = {"trunk": look.trunk(), "skull": look.skull(), "lower": look.lower(), "leg": self.leg_shape()}
        if look.MELT:
            self.melt()

    # ------------------------------------------------------------ bones
    def all(self, n, name):
        return np.eye(len(self.names))[np.full(n, self.ix[name])]

    def H(self, p):
        return self.J["head"] + np.asarray(p, dtype=float) @ self.HR.T

    def trunk_w(self, P):
        J, W = self.J, np.zeros((len(P), len(self.names)))
        line = J["head"] - J["neck1"]
        long = np.linalg.norm(line)
        up = (P - J["neck1"]) @ (line / long)
        held = 1.0
        for n, k, w in zip(("pelvis", "neck1", "neck2", "neck3"), ("neck1", "neck2", "neck3", "head"), (0.32, 0.25, 0.22, 0.18)):
            m = np.linalg.norm(J[k] - J["neck1"])
            a = ramp(m - w * long, m + w * long, up)
            W[:, self.ix[n]] = held * (1 - a)
            held = held * a
        W[:, self.ix["head"]] = held
        return self.look.also(self, P, W) if hasattr(self.look, "also") else W

    def melt(self):
        """Head and neck made one surface: each of the two fields gets the other melted into it; build() then keeps the head of the one, the body of the other."""
        k, t, h, J = self.look.MELT, self.f["trunk"], self.f["skull"], self.J["head"]

        def reach(f, q):                                                              # a field asked beyond its edges
            c = np.clip(q, f.lo, f.lo + f.vox * (f.n - 1.001))
            return f.at(c) + np.linalg.norm(q - c, axis=1)
        grid = lambda f: np.stack(np.meshgrid(*(f.lo[i] + f.vox * np.arange(f.n[i]) for i in range(3)), indexing="ij"), -1).reshape(-1, 3).astype(float)  # noqa: E731
        q, p = grid(t), grid(h)
        there, here = reach(h, (q - J) @ self.HR).reshape(t.n), reach(t, self.H(p)).reshape(h.n)
        one = lambda a, b, y: (lambda k: np.minimum(a, b) - np.maximum(k - np.abs(a - b), 0) ** 2 / (4 * k))(k * ramp(self.seam["face"], self.seam["back"], y) + 1e-5).astype(np.float32)  # noqa: E731    (the face left alone)
        t.d, h.d = one(t.d, there, ((q - J) @ self.HR)[:, 1].reshape(t.n)), one(h.d, here, p[:, 1].reshape(h.n))

    def standing(self):
        return {k: np.array(self.sp.turn @ Vector(self.J[k])) for k in ("hip", "knee", "ankle", "foot")}

    def toes(self, P):
        """For each point about the foot: which toe it's nearest, how far along it, and how far off its line."""
        base, near, out = self.sp.J_foot(), np.full(len(P), 9.0), {}
        who, along = np.full(len(P), -1), np.zeros(len(P))
        for i, (n, (deg, long, claw, r)) in enumerate(self.sp.toes.items()):
            a = math.radians(deg)
            d = A(math.sin(a), math.cos(a), 0)
            t = (P - base) @ d
            off = np.linalg.norm((P - base - np.outer(np.maximum(t, 0), d))[:, :2], axis=1)
            mine = off < near
            near, who, along = np.where(mine, off, near), np.where(mine, i, who), np.where(mine, t, along)
        return who, along, near

    def leg_w(self, P):
        q, W, z, y, k = self.standing(), np.zeros((len(P), len(self.names))), P[:, 2], P[:, 1], self.sp.sole / 0.334
        k1 = ramp(q["knee"][2] + 0.030 * k, q["knee"][2] - 0.030 * k, z - 0.5 * (y - q["knee"][1]))
        k2, k3 = ramp(q["ankle"][2] + 0.012 * k, q["ankle"][2] - 0.012 * k, z), ramp(q["foot"][2] + 0.010 * k, q["foot"][2] + 0.001, z)
        W[:, self.ix["femR"]], W[:, self.ix["tibR"]], W[:, self.ix["tarR"]] = 1 - k1, k1 * (1 - k2), k2 * (1 - k3)
        who, along, _ = self.toes(P)
        for i, n in enumerate(self.sp.toes):
            a = ramp(0.001, 0.010, along) * (who == i) * k3
            W[:, self.ix[f"a_{n}R"]] += a
            W[:, self.ix["footR"]] += k3 * (who == i) - a
        return W

    def mirrored(self, part):
        P, F, n, c, W, m = part
        return P * (-1, 1, 1), F[:, ::-1], n * (-1, 1, 1), c, W[:, self.other], m

    # ------------------------------------------------------------ leg and foot
    def leg_shape(self):
        """The right one, as the bird stands, about the trunk's middle."""
        sp, L = self.sp, self.look
        q, base = self.standing(), sp.J_foot()
        thigh, knee, calf, shank = L.LEG                                # how thick: the feathered thigh, the knee, the feathered shin at its foot, and the bare shank
        long = max(t[1] + t[2] for t in sp.toes.values()) + 0.012
        f = S.Field((base[0] - long, base[1] - long - 0.015, -sp.sole - 0.004), (base[0] + long, base[1] + long + 0.02, 0.012), 0.00085)
        f.limb(q["hip"], q["knee"], thigh, knee, 0.025)
        f.limb(q["knee"], q["ankle"] * 0.86 + q["knee"] * 0.14, knee * 0.96, calf, 0.02)
        f.limb(q["ankle"] * 0.86 + q["knee"] * 0.14, q["ankle"], calf * 0.9, shank * 1.15, 0.005)
        f.ball(q["ankle"], shank * 1.35, 0.004)
        f.limb(q["ankle"], q["foot"] + (0, 0, 0.003), shank, shank * 0.92, 0.004)
        f.ball(base + (0, 0, 0.001), (shank * 1.5, shank * 1.6, shank * 1.2), 0.005)
        for n, (deg, l, claw, r) in sp.toes.items():
            a = math.radians(deg)
            d, up = A(math.sin(a), math.cos(a), 0), A(0, 0, 1.0)
            P = lambda t, h: base + d * t + up * h  # noqa: E731,B023
            low = r - 0.006
            f.path([P(0.002, low + 0.002), P(0.004 + l * 0.35, low + 0.0008), P(0.004 + l * 0.65, low + 0.0010), P(0.004 + l, low)], [r, r * 0.88, r * 0.82, r * 0.66], 0.002)
            e = 0.004 + l
            f.path([P(e, low + 0.0006), P(e + claw * 0.35, low + 0.0022), P(e + claw * 0.75, low - 0.0002), P(e + claw, low - r * 0.8)], [r * 0.56, r * 0.46, r * 0.28, 0.0003], 0.001)
        return f

    def web(self, far):
        """The skin between a gull's three front toes: [points, triangles, normals, weights]; as it stands."""
        sp, base = self.sp, self.sp.J_foot()
        names = [n for n in sp.toes if abs(sp.toes[n][0]) < 90]
        names.sort(key=lambda n: sp.toes[n][0])
        parts = []
        for a, b in zip(names, names[1:]):
            ends = []
            for n in (a, b):
                r = math.radians(sp.toes[n][0])
                ends.append((A(math.sin(r), math.cos(r), 0), sp.toes[n][1]))
            m, rows = (3 if far else 7), (3 if far else 6)
            for up in (1, -1):
                P, W = [], []
                for i in range(rows):
                    u = i / (rows - 1)
                    for j in range(m):
                        v = j / (m - 1)
                        reach = 1 - 0.20 * math.sin(math.pi * v)                    # its edge scooped a little between the toes
                        P.append(base + (ends[0][0] * ends[0][1] * (1 - v) + ends[1][0] * ends[1][1] * v) * (0.04 + 0.94 * u * reach) + (0, 0, -0.0034 + 0.0004 * up))
                        W.append(self.all(1, f"a_{a}R")[0] * (1 - v) + self.all(1, f"a_{b}R")[0] * v)
                P, n = np.array(P), np.tile(A(0, 0, up), (rows * m, 1))
                i, j = (x.ravel() for x in np.meshgrid(np.arange(rows - 1), np.arange(m - 1), indexing="ij"))
                k = i * m + j
                F = np.concatenate([np.stack([k, k + 1, k + m], 1), np.stack([k + 1, k + m + 1, k + m], 1)])
                parts.append((P, facing(P, F, n), n, np.array(W)))
        return parts

    # ------------------------------------------------------------ long feathers
    def vane(self, name, root, d, L, wide, W, far, tint, stack=0.0, roll=0.0, camber=0.10, notch=None, pointed=0.0, even=0.0):
        """One of them: an upper and an under side. tint(t, x, top): its colour, t along it and x across (-1..1, 1 the leading edge)."""
        d = unit(np.asarray(d, dtype=float))
        lead = np.cross((0, 0, 1.0), d)
        T = A(0, 0.45, 0.86, 1.0) if far else getattr(self.look, "ALONG", ALONG)
        X_ = (-1.0, 0.0, 1.0) if far else (-1.0, -0.42, 0.0, 1.0)
        parts, k = [], self.sp.sole / 0.334
        for top in (True, False):
            P, n, c = [], [], []
            for t in T:
                for x in X_:
                    side = 1 if x > 0 else -1
                    o = float(E.quill(np.array(t), wide, side, notch, pointed)) * x * (1 + even * (0.5 if side > 0 else -0.2))
                    z = stack + math.tan(math.radians(roll)) * o - camber * (t * L) ** 2 - 5.3 * o * o + (0.0004 if top else -0.0004)
                    P.append(root + d * (L * t) + lead * o + (0, 0, z))
                    n.append(A(0, 0, 1.0 if top else -1.0) + (lead * 0.22 * x + d * (2 * camber * t * L)) * (1 if top else -1))
                    c.append(tint(t, x, top) * (1.0 if abs(x) < 1 else 1.12))
            P, n, c = np.array(P), unit(np.array(n)), np.array(c)
            i, j = (x.ravel() for x in np.meshgrid(np.arange(len(T) - 1), np.arange(len(X_) - 1), indexing="ij"))
            m = i * len(X_) + j
            F = np.concatenate([np.stack([m, m + 1, m + len(X_)], 1), np.stack([m + 1, m + len(X_) + 1, m + len(X_)], 1)])
            area = np.linalg.norm(np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]), axis=1)
            parts.append((P, facing(P, F[area > 1e-10], n), n, c, self.all(len(P), name), PLUME))
        return parts

    def eye(self, kind, far):
        at, r, cols = self.look.eye(kind)                                     # cols: pupil, iris, ring
        look = unit(A(*getattr(self.look, "GAZE", (0.92, 0.38, 0.02))))
        a = unit(np.cross(look, (0, 0, 1.0)))
        b = np.cross(a, look)
        rings, n = ((0, 0.5, 1.0, 1.6), 7) if far else ((0, 0.40, 0.44, 0.95, 1.00, 1.7), 16)
        P, c, F = [], [], []
        for q in rings:
            for k in range(n):
                w = C.TAU * k / n
                P.append(look * math.cos(q) + (a * math.cos(w) + b * math.sin(w)) * math.sin(q))
                c.append(cols[0] if q <= 0.40 else cols[1] if q <= 0.95 else cols[2])
        P = np.array(P)
        for i in range(len(rings) - 1):
            for k in range(n):
                q, w = i * n + k, i * n + (k + 1) % n
                F += [(q, w, q + n), (w, w + n, q + n)]
        F = facing(P, np.array(F), P)
        area = np.linalg.norm(np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]), axis=1)
        return self.H(at + P * r), F[area > 1e-9], P @ self.HR.T, np.array(c), self.all(len(P), "head"), EYES

    # ------------------------------------------------------------ the whole bird
    def build(self, kind, rig, far=False):
        rng, f, L, sp = np.random.default_rng(41), self.f, self.look, self.sp
        parts, small = [], getattr(L, "lay", E.small)
        P, F, n = skinned(f["trunk"], "trunk", L.FACES[0] // 5 if far else L.FACES[0])
        if L.MELT:
            at = (P[F].mean(1) - self.J["head"]) @ self.HR
            F = F[(at[:, 1] < self.seam["trunk"]) | (at[:, 2] < self.seam["low"])]
        ao = f["trunk"].openness(P, n, (0.006, 0.015, 0.035))[:, None]
        root, tip = L.coat(P, n, kind, np.random.default_rng(3), True)
        parts.append((P, F, n, mix(root, tip, 0.45) * (0.72 + 0.28 * ao), self.trunk_w(P), PLUME))
        if not far:
            for q, m, d, long, wide, lift, sharp, (a, b) in L.feathers(P, F, f["trunk"], kind, rng):
                fp, ff, fn, fc, who = small(q, m, d, long, wide, a, b, rng, f=f["trunk"], lift=lift, sharp=sharp)
                parts.append((fp, ff, fn, fc, self.trunk_w(q)[who], PLUME))
            for q, face, aim, long, wide, (a, b), on in L.over(kind, rng):                       # over the roots of wings and tail
                for e in (1, -1):
                    s = A(e, 1, 1)
                    fp, ff, fn, fc, who = small(q * s, unit(face * s), aim * s, long, wide, a, b, rng, lift=0.012)
                    W = self.trunk_w(q * s)[who] if on == "trunk" else self.all(len(fp), "tail") * 0.7 + self.all(len(fp), "pelvis") * 0.3
                    parts.append((fp, ff, fn, fc, W, PLUME))
        # head
        h, F, n = skinned(f["skull"], "skull", L.FACES[1] // 7 if far else L.FACES[1])
        ao = f["skull"].openness(h, n, (0.0012, 0.0025, 0.005))[:, None]
        col, horn = L.face(h, n, kind)
        back = L.NAPE
        k = ramp(0.003, back, h[:, 1])[:, None] * 0.6
        W = self.all(len(h), "head") * (1 - k) + self.all(len(h), "neck3") * k
        if L.MELT:
            F, W = F[h[F].mean(1)[:, 1] > self.seam["skull"]], self.trunk_w(self.H(h))
        beak = L.beak(kind)
        parts.append((self.H(h), F, n @ self.HR.T, col * (0.66 + 0.34 * ao), W, np.where(horn[F].mean(1) > 0.5, beak, PLUME)))
        if not far:
            for q, m, d, long, wide, lift, sharp, (a, b) in L.face_feathers(h, F, f["skull"], kind, rng):
                fp, ff, fn, fc, who = small(q, m, d, long, wide, a, b, rng, lift=lift, f=f["skull"], sharp=sharp)
                k = ramp(0.003, back, q[:, 1])[:, None] * 0.6
                w = self.trunk_w(self.H(q)) if getattr(L, "ONE_NECK", False) else self.all(len(q), "head") * (1 - k) + self.all(len(q), "neck3") * k          # (as what they lie on)
                parts.append((self.H(fp), ff, fn @ self.HR.T, fc, w[who], PLUME))
        h, F, n = skinned(f["lower"], "lower", 90 if far else getattr(L, "CHIN_FACES", 700))
        col, horn = L.chin(h, n, kind)
        parts.append((self.H(h), F, n @ self.HR.T, col, self.all(len(h), "jaw"), np.where(horn[F].mean(1) > 0.5, beak, PLUME)))
        e = self.eye(kind, far)
        parts += [e, self.mirrored(e)]
        # legs
        both, turn = [], S.turn("X", sp.stand)
        P, F, n = skinned(f["leg"], "leg", 260 if far else getattr(L, "LEG_FACES", 2600))
        ao = f["leg"].openness(P, n, (0.002, 0.005, 0.012))[:, None]
        q = self.standing()
        cuff = q["ankle"][2] + L.CUFF
        skin = ramp(cuff + 0.0025, cuff - 0.0025, P[:, 2] + 0.0025 * fuzz(P, 200))
        who, along, off = self.toes(P)
        ends = A(*[0.004 + t[1] for t in sp.toes.values()])
        claw = ramp(0.0012, 0.0032, along - ends[who]) * (P[:, 2] < -sp.sole + 0.02)
        a, b = L.coat(np.tile(A(*getattr(L, "THIGH", (0.03, -0.05, -0.03))), (len(P), 1)), n, kind, np.random.default_rng(3), True)
        foot, nail = L.foot(kind)
        scute = 0.88 + 0.12 * np.sin(np.where(P[:, 2] > -sp.sole + 0.014, P[:, 2], along) * 2400)
        col = mix(mix(a, b, 0.4) * 0.9, foot * scute[:, None], skin[:, None])
        col = mix(col, np.broadcast_to(nail, col.shape), claw[:, None]) * (0.65 + 0.35 * ao)
        mat = np.where(claw[F].mean(1) > 0.5, CLAWS, np.where(skin[F].mean(1) > 0.5, L.leg_mat(kind), PLUME))
        both.append((P @ turn, F, n @ turn, col, self.leg_w(P), mat))
        laid = None if far else L.leg_feathers(P, F, f["leg"], kind, cuff, rng)
        if laid:
            fq, m, d, long, wide, lift, sharp, (a, b) = laid
            fp, ff, fn, fc, who = small(fq, m, d, long, wide, a, b, rng, lift=lift, f=f["leg"], sharp=sharp)
            both.append((fp @ turn, ff, fn @ turn, fc, self.leg_w(fq)[who], PLUME))
        if sp.web:
            for P, F, n, W in self.web(far):
                both.append((P @ turn, F, n @ turn, np.tile(foot * 0.86, (len(P), 1)), W, L.leg_mat(kind)))
        # wings and tail
        w = Wing(self, kind)
        both += w.slab(far) + w.flights(far)
        if not far:
            both += w.coverts(rng)
        for i in range(sp.tail_n):
            at, d, long = sp.tail[f"R{i + 1}"]
            both += self.vane(f"R{i + 1}R", at, d, long, L.TAIL_WIDE, None, far, L.tail_tint(i, kind), stack=0.0005 * (3 - i), roll=-2.0, camber=0.05, pointed=0.35, even=0.5)
        if hasattr(L, "extra"):                                                   # what only this bird has: the right one of each
            both += L.extra(self, kind, far, rng)
        for p in both:
            parts += [p, self.mirrored(p)]
        return E.solid(kind + ("Far" if far else ""), parts, self.names, rig)


class Wing:
    """A thin body with rows of coverts, and the long feathers out of its back edge. As the eagle's: measured by station s, from the shoulder out, one to a
    long feather, and by c, m behind the line they're rooted on."""

    def __init__(self, mk, kind):
        self.mk, self.kind, sp, J, L = mk, kind, mk.sp, mk.J, mk.look
        self.order = [f"T{i}" for i in range(sp.t_n, 0, -1)] + [f"S{i}" for i in range(sp.s_n, 0, -1)] + [f"P{i}" for i in range(1, 11)]
        sh, el, root, d, W, g = J["shoulder"], J["elbow"], [], [], [], []
        inner = f"T{sp.t_n}R"
        for k, frac in enumerate((-0.18, 0.12)):
            root.append(sh + (el - sh) * frac + (0, -0.005, 0))
            d.append(A(math.cos(math.radians(100)), -math.sin(math.radians(100)), 0))
            W.append(mk.all(1, "pelvis")[0] * (0.6 - 0.35 * k) + mk.all(1, inner)[0] * (0.4 + 0.35 * k))
            g.append(L.COVER[0])
        for n in self.order:
            _, at, dd, _ = sp.F[n]
            root.append(at)
            d.append(dd)
            W.append(mk.all(1, n + "R")[0])
            i = int(n[1:])
            g.append(L.COVER[0] if n[0] in "TS" else np.interp(i, (1, 5, 10), (L.COVER[0], L.COVER[0] * 0.94, L.COVER[1])))
        self.root, self.d, self.W, self.g = (np.array(a, dtype=float) for a in (root, d, W, g))
        x, tipx, wx = self.root[:, 0], J["tip"][0], J["wrist"][0]
        self.x, self.tipx = x, tipx
        lead = np.interp(x, (0, wx, tipx), (L.CHORD[0], L.CHORD[1], L.CHORD[2]))
        self.edge = np.stack([x + np.interp(x, (wx, tipx), (0, 0.012)), self.root[:, 1] + lead, self.root[:, 2] - 0.002], 1)
        front = np.interp(x, L.FRONT[0], L.FRONT[1])                       # its front edge, seen from above
        self.edge[:, 1] = front
        self.lead = np.linalg.norm(self.edge - self.root, axis=1)
        self.th = np.interp(x, (0.02, J["elbow"][0], wx, tipx), L.THICK)
        self.n = len(x)

    get = E.Wing.get

    def place(self, s, c, top, lift=0.0):
        s, c = np.broadcast_arrays(np.asarray(s, dtype=float), np.asarray(c, dtype=float))
        r, d, e, l, g, th = self.get(self.root, s), unit(self.get(self.d, s)), self.get(self.edge, s), self.get(self.lead, s), self.get(self.g, s), self.get(self.th, s)
        p = r + d * np.maximum(c, 0)[:, None] + (e - r) * np.clip(-c / l, 0, 1)[:, None]
        v = np.clip((c + l) / (l + g), 0, 1)
        h = v ** 0.5 * (1 - v) ** 1.2 / 0.357
        z = th * h * 0.92 + 0.0018 * np.minimum(v * 8, 1) if top else -(th * h * 0.42 + 0.0018 * np.minimum(v * 8, 1))
        p[:, 2] += z - 0.10 * np.maximum(c, 0) ** 2 + (lift if top else -lift)
        return p

    def facing(self, s, c, top):
        e = 0.0025
        n = unit(np.cross(self.place(s, c + e, top) - self.place(s, c - e, top), self.place(s + 0.2, c, top) - self.place(s - 0.2, c, top)))
        n = np.where(n[:, 2:3] * (1 if top else -1) < 0, -n, n)
        return unit(n + (0, 0.9, 0) * np.clip(1 - (c + self.get(self.lead, s)) / 0.007, 0, 1)[:, None])

    def tint(self, s, c, top, rng):
        return self.mk.look.wing(s / (self.n - 1), c / self.get(self.g, s), top, self.kind, rng)

    def slab(self, far):
        rng = np.random.default_rng(5)
        S_, V = np.linspace(0, self.n - 1, 11 if far else int((self.n - 1) * 1.5) + 1), A(0, 0.12, 0.40, 1.0) if far else A(0, 0.05, 0.14, 0.30, 0.55, 1.0)
        parts = []
        for top in (True, False):
            s, v = (a.ravel() for a in np.meshgrid(S_, V, indexing="ij"))
            c = -self.get(self.lead, s) + v * (self.get(self.lead, s) + self.get(self.g, s) * 0.96)
            P, n = self.place(s, c, top, 0 if far else -0.0007 * (v > 0)), self.facing(s, c, top)
            a, b = self.mk.look.slab(s / (self.n - 1), c / self.get(self.g, s), top, self.kind, rng) if hasattr(self.mk.look, "slab") else self.tint(s, c, top, rng)
            i, j = (x.ravel() for x in np.meshgrid(np.arange(len(S_) - 1), np.arange(len(V) - 1), indexing="ij"))
            k = i * len(V) + j
            F = np.concatenate([np.stack([k, k + 1, k + len(V)], 1), np.stack([k + 1, k + len(V) + 1, k + len(V)], 1)])
            parts.append((P, facing(P, F, n), n, mix(a, b, 0.4) * (1.0 if far else 0.88), self.get(self.W, s), PLUME))
        return parts

    def coverts(self, rng):
        parts, L = [], self.mk.look
        for top in (True, False):
            rows = [-0.9, -0.62, -0.34, "m", "g"] if top else [-0.6, "g"]
            for j, at in enumerate(rows):
                s = np.clip(np.arange(0.15 + 0.5 * (j % 2), self.n - 1.02, 1.0 if at in ("m", "g") else 0.8) + 0, 0, self.n - 1.05)
                lead, g = self.get(self.lead, s), self.get(self.g, s)
                gap = np.linalg.norm(self.place(np.minimum(s + 1, self.n - 1), np.zeros(len(s)), top) - self.place(s, np.zeros(len(s)), top), axis=1)
                if at == "g":
                    c0, long, lift = np.full(len(s), 0.002), g * 1.0, 0.0003
                elif at == "m":
                    c0, long, lift = np.full(len(s), -0.007), 0.55 * g + 0.007, 0.0008
                else:
                    c0, long, lift = lead * at, np.minimum(0.022 + 0.22 * lead, 0.36 * g + 0.010), 0.0011
                long = long * rng.uniform(0.95, 1.05, len(s))
                wide = np.maximum(gap * 1.6, long * 0.42)
                a, b = self.tint(s, c0 + long * 0.5, top, rng)
                Ps, Ns, Cs = [], [], []
                for u, w, side, tone in ((0.0, 0.70, (-1, 1), 0.0), (0.55, 1.0, (-1, 1), 0.10), (0.90, 0.66, (-1, 1), 0.80), (1.0, 0, (0,), 1.0)):
                    c = c0 + long * u
                    q, n, d = self.place(s, c, top, lift + 0.0012 * u - (0.0009 if u == 0 else 0)), self.facing(s, c, top), unit(self.get(self.d, s))
                    across = np.cross(d, (0, 0, 1.0))
                    for e in side:
                        Ps.append(q + across * (wide * w * e * 0.5)[:, None])
                        Ns.append(unit(n + d * 0.08 * u + across * 0.10 * e))
                        Cs.append(mix(a, b, tone))
                K = len(Ps)
                P, Nn, Cc = (np.stack(x, axis=1).reshape(-1, 3) for x in (Ps, Ns, Cs))
                one = np.array([(0, 1, 3), (0, 3, 2), (2, 3, 5), (2, 5, 4), (4, 5, 6)])
                F = (np.arange(len(s))[:, None, None] * K + one[None]).reshape(-1, 3)
                parts.append((P, facing(P, F, Nn), Nn, np.clip(Cc, 0, 1), np.repeat(self.get(self.W, s), K, axis=0), PLUME))
        return parts

    def flights(self, far):
        mk, parts, L = self.mk, [], self.mk.look
        for k, n in enumerate(self.order):
            _, root, d, long = mk.sp.F[n]
            i, first = int(n[1:]), n[0]
            finger = first == "P" and i in mk.sp.fingers
            wide = np.interp(i, (1, 5, 10), L.WIDE[:3]) if first == "P" else L.WIDE[3]
            parts += mk.vane(n + "R", root - unit(d) * 0.008, d, long + 0.008, wide, None, far, L.quill_tint(n, self.kind), stack=0.0007 * (len(self.order) / 2 - k) * (0.35 if first == "P" else 0.12), roll=3.0,
                             notch=(0.50 - 0.015 * (i - 5)) if finger else None, pointed=L.POINT if first == "P" else 0.2)
        return parts


# ---------------------------------------------------------------- out

# from, to (about the bird's trunk), lens
VIEWS = {n: (np.array(a) * 0.68, np.array(b) * 0.62, l) for n, (a, b, l) in E.VIEWS.items()}


class Shrunk:
    """A Poser whose bird has been made k times the size."""

    def __init__(self, poser, k):
        self.poser, self.k, self.worst = poser, k, 0

    def clips(self):
        def small(fn):
            def at(u):
                out, P = fn(u)
                self.worst = max(self.worst, self.poser.worst)
                return out, P * self.k
            return at
        for n, frames, fn in self.poser.clips():
            self.poser.worst = 0
            yield n, frames, small(fn)


def quicken(path, paces):
    """Make the clips in a .glb that many times as quick, each: their keys' times are written afresh."""
    raw = open(path, "rb").read()
    n = struct.unpack("<I", raw[12:16])[0]
    g, data = json.loads(raw[20:20 + n]), bytearray(raw[20 + n + 8:])
    for a in g["animations"]:
        k, new = paces.get(a["name"], 1), {}
        for s in a["samplers"] if k != 1 else ():
            i = s["input"]
            if i not in new:
                acc = g["accessors"][i]
                v = g["bufferViews"][acc["bufferView"]]
                t = np.frombuffer(data, "<f4", acc["count"], v.get("byteOffset", 0) + acc.get("byteOffset", 0)) / k
                while len(data) % 4:
                    data.append(0)
                g["bufferViews"].append({"buffer": 0, "byteOffset": len(data), "byteLength": 4 * len(t)})
                g["accessors"].append({**acc, "bufferView": len(g["bufferViews"]) - 1, "byteOffset": 0, "min": [float(t.min())], "max": [float(t.max())]})
                data += t.astype("<f4").tobytes()
                new[i] = len(g["accessors"]) - 1
            s["input"] = new[i]
    g["buffers"][0]["byteLength"] = len(data)
    j = json.dumps(g, separators=(",", ":")).encode()
    j += b" " * (-len(j) % 4)
    data += b"\0" * (-len(data) % 4)
    with open(path, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, 28 + len(j) + len(data)) + struct.pack("<I4s", len(j), b"JSON") + j + struct.pack("<I4s", len(data), b"BIN\0") + bytes(data))


def make(sp, look, Poser, kinds):
    C.reset()
    t = time.time()
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    mk = Maker(sp, look)
    heads, tails, parents = sp.skeleton()
    rig = B.rig(parents, heads, tails)
    rig.data.name = sp.name
    if "look" in args:
        kind = next((k for k in kinds if k in args), kinds[0])
        mk.build(kind, rig, "far" in args)
        for m, r in zip(E.MATS, look.ROUGH):
            E.painted(m, r)
        print("built", round(time.time() - t, 1), "s")
        sc, cam = stage((700, 700), 16)
        poser = Poser(sp)
        clips = {n: fn for n, _, fn in poser.clips()}
        for i, a in enumerate(x for x in args if ":" in x):
            clip, u, v = a.split(":")
            turns, shift = clips[clip](float(u)) if clip in clips else ({}, Vector((0, 0, 0)))
            E.pose(rig, turns, shift)
            bpy.data.objects["floor"].location.z = -9 if clip not in clips or clip in poser.ALOFT else 0
            c = np.array(shift)
            frm, to, lens = VIEWS[v]
            frm, to = np.array(frm) * getattr(look, "ZOOM", 1), np.array(to) * getattr(look, "ZOOM", 1)
            shoot(sc, cam, f"{os.environ['BIRD_PREVIEW']}/{i:02d}.png", tuple(c + frm), tuple(c + to), lens)
        sys.exit()
    obs = [mk.build(k, rig, far) for k in kinds for far in (False, True)]
    print("built", round(time.time() - t, 1), "s")
    poser = Poser(sp)
    k = sp.scale
    if k != 1:
        for o in [*obs, rig]:
            o.data.transform(Matrix.Scale(k, 4))
    lengths = B.animate(rig, Shrunk(poser, k))
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs + [rig]:
        o.hide_set(False)
        o.select_set(True)
    bpy.context.view_layer.objects.active = rig
    path = os.path.join(C.MODEL_OUT, f"{sp.name}.glb")
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format="GLB", export_yup=True, export_texcoords=False,
                              export_normals=True, export_materials="EXPORT", export_vertex_color="ACTIVE", export_animations=True,
                              export_animation_mode="ACTIONS", export_force_sampling=True, export_def_bones=False, export_skins=True)
    paces = getattr(poser, "PACES", {})
    if paces:
        quicken(path, paces)
        lengths = {n: s / paces.get(n, 1) for n, s in lengths.items()}
    ways = {n: [[round(float(v), 5) for v in fn(i / 10 * long, base)] for i in range(11)] for n, (fn, long, base) in poser.ways().items()}
    with open(os.path.join(C.MODEL_OUT, f"{sp.name}.json"), "w") as f:
        json.dump({"kinds": kinds, "sole": round(sp.sole * k, 5), "afloat": sp.afloat * k, "clips": {n: {"seconds": round(s, 4), "speed": poser.SPEEDS.get(n, 0)} for n, s in lengths.items()}, "paths": ways}, f, indent=1)
    print(f"wrote {sp.name}.glb,", os.path.getsize(path) // 1024, "KB,", round(time.time() - t, 1), "s")
