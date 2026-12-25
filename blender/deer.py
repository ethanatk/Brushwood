"""Sitka black-tailed deer in their late-March coat: a doe and a buck on one skeleton; sculpted, furred and rigged.

    blender -b --factory-startup -P blender/deer.py       (add  -- clay  for pictures of the bare sculpt, or  -- look  for the finished animal, in $DEER_PREVIEW)

Writes assets/models/deer.glb and deer.json. Facing +Y here, which is -Z (three.js "forward") once exported.
Meshes, all on the same bones: "doe" and "buck" (hide, hooves, eyes), "doeCoat" and "buckCoat" (the winter hair:
short flat locks, to be left out from afar), "doeFar" and "buckFar" (all of it in few triangles, further off still), and "antlers". Show one of the two animals at a time. A buck is the same
frame grown by deer.json's sizes.buck; last spring's fawn is the doe at sizes.young, with its head grown by youngHead.
Everything is coloured by COLOR_0. How they move: deer_moves.py.

What makes it this deer and not another: smaller and stockier than other black-tails, with a shorter face; the
shortest ears of them all; hardly any white on the rump; a flat brown tail, black toward its tip.
"""
import json
import math
import os
import sys
import time

import bmesh
import bpy
import numpy as np
from mathutils import Vector, kdtree, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402
import deer_moves as M  # noqa: E402
import sculpt as S  # noqa: E402
from bigfoot import mix, ramp, shoot, stage, unit  # noqa: E402

VOX = 0.0027
SIZES = {"doe": 1.0, "buck": 1.13, "young": 0.80}
YOUNG_HEAD = 1.12

J = M.J
POLL = J["head"]                                            # where the skull sits on the neck
TIPPED = 33                                                 # degrees the face slopes down, standing alert
R = S.turn("X", -TIPPED)                                    # the head's own axes: +Y along the face to the nose, +Z out of the forehead
EYE, EYE_R = np.array((0.0362, 0.097, 0.008)), 0.0185


def H(x, y, z):
    return POLL + R @ np.array((x, y, z), dtype=float)


def skull(p):
    """Points in the head's own axes."""
    return (np.asarray(p) - POLL) @ R


def onhead(h):
    """1 on the head, 0 on the neck, for points in the head's own axes."""
    return ramp(-0.035, 0.020, h[:, 1] - 0.25 * (h[:, 2] + 0.02)) * ramp(-0.100, -0.066, h[:, 2] - 0.10 * np.maximum(h[:, 1] - 0.06, 0)) * (np.abs(h[:, 1]) < 0.3)


KINDS = {
    "doe": dict(neck=1.0, head=1.0, jaw=1.0, chest=1.0),
    "buck": dict(neck=1.24, head=1.07, jaw=1.08, chest=1.07),      # the rut's thick neck has mostly gone by March
}


# ---------------------------------------------------------------- the sculpt

def body(kind):
    g = KINDS[kind]
    f = S.Field((-0.21, -0.52, -0.004), (0.21, 0.80, 1.13), VOX)
    n, c = g["neck"], g["chest"]
    # trunk: deep chest, the belly rising toward the flank, a level back a little higher over the hips
    f.ball((0, 0.175, 0.585), (0.112 * c, 0.185, 0.172), 0.02, S.turn("X", 8))
    f.ball((0, 0.02, 0.590), (0.128, 0.200, 0.158), 0.08)
    f.ball((0, -0.135, 0.612), (0.120, 0.185, 0.140), 0.08, S.turn("X", -7))
    f.ball((0, -0.285, 0.655), (0.092, 0.145, 0.108), 0.08, S.turn("X", 12))
    f.limb((0, 0.200, 0.752), (0, -0.02, 0.722), 0.032, 0.042, 0.07)                           # withers and back
    f.limb((0, -0.02, 0.722), (0, -0.27, 0.735), 0.042, 0.042, 0.07)
    f.ball((0, 0.305, 0.545), (0.054 * c, 0.050, 0.090), 0.09)                                 # brisket
    # neck: deep and narrow, widening into the shoulders
    path = [np.array(p) for p in ((0, 0.245, 0.655), (0, 0.345, 0.735), (0, 0.425, 0.840), (0, 0.485, 0.945))]
    for a, b, (w0, d0), (w1, d1) in zip(path, path[1:], ((0.076, 0.122), (0.058, 0.092), (0.042, 0.062)), ((0.058, 0.092), (0.042, 0.062), (0.034, 0.045))):
        for t in np.linspace(0, 1, 5):
            p, w, d = a + (b - a) * t, w0 + (w1 - w0) * t, d0 + (d1 - d0) * t
            along = math.degrees(math.atan2((b - a)[2], (b - a)[1]))
            f.ball(p, (w * n, 0.055, d * (1 + (n - 1) * 0.8)), 0.030, S.turn("X", along))
    for s in (-1, 1):
        P = lambda *p: np.array((p[0] * s, p[1], p[2]))  # noqa: E731
        q = {k: np.array((v[0] * s, v[1], v[2])) for k, v in J.items()}
        # shoulder and foreleg
        f.limb(q["scap"], q["shoulder"] + (-0.008 * s, -0.014, 0.01), 0.030, 0.034, 0.08)
        f.ball(P(0.088, 0.270, 0.610), (0.044, 0.070, 0.115), 0.06, S.turn("X", -26))
        f.ball(P(0.092, 0.225, 0.530), (0.040, 0.066, 0.072), 0.06)                            # the back of the upper arm
        f.limb(q["shoulder"] + (-0.008 * s, -0.016, 0), q["elbow"], 0.034, 0.034, 0.06)
        f.limb(q["elbow"], q["carpus"], 0.0325, 0.0165, 0.025)
        f.ball(P(0.088, 0.246, 0.405), (0.0275, 0.036, 0.066), 0.03)                           # forearm muscle
        f.ball(q["carpus"] + (0, 0.003, 0.0), (0.0175, 0.0195, 0.027), 0.016)                  # knee
        f.limb(q["carpus"], q["fetF"], 0.0140, 0.0118, 0.012)
        f.limb(q["carpus"] + (0, -0.010, -0.02), q["fetF"] + (0, -0.011, 0.015), 0.0085, 0.0085, 0.012)      # tendons behind
        # haunch and hind leg
        f.ball(P(0.068, -0.275, 0.610), (0.062, 0.122, 0.150), 0.06, S.turn("X", 16))
        f.ball(P(0.064, -0.355, 0.590), (0.046, 0.058, 0.120), 0.05, S.turn("X", 10))          # the back of the thigh
        f.limb(q["hip"], q["stifle"] + (-0.012 * s, -0.022, 0.012), 0.074, 0.040, 0.07)
        f.ball(P(0.084, -0.190, 0.530), (0.036, 0.055, 0.090), 0.07)
        f.limb(q["stifle"] + (-0.010 * s, -0.016, 0.004), q["hock"], 0.040, 0.0165, 0.05)
        f.ball(P(0.086, -0.268, 0.440), (0.030, 0.050, 0.080), 0.05, S.turn("X", 48))          # gaskin
        f.limb(P(0.081, -0.318, 0.400), q["heel"] + (0, 0.006, 0.004), 0.0150, 0.0105, 0.03)       # Achilles tendon, and the skin that joins it
        f.limb(P(0.081, -0.325, 0.375), P(0.080, -0.392, 0.322), 0.0120, 0.0090, 0.022)
        f.limb(q["heel"], q["hock"] + (0, 0.006, -0.012), 0.0140, 0.0175, 0.014)
        f.limb(q["hock"] + (0, 0.004, 0), q["fetH"], 0.0180, 0.0125, 0.014)
        f.limb(q["heel"] + (0, 0.004, -0.02), q["fetH"] + (0, -0.011, 0.015), 0.0095, 0.0088, 0.014)
        # feet: fetlock, pastern, dewclaws, and two toes to a hoof
        for fet, cof, toe in (("fetF", "cofF", "toeF"), ("fetH", "cofH", "toeH")):
            a, b, t = q[fet], q[cof], q[toe]
            f.ball(a, (0.0148, 0.0165, 0.0185), 0.012)
            f.limb(a, b + (0, -0.004, 0.012), 0.0130, 0.0140, 0.010)
            for e in (-1, 1):
                f.limb(a + (0.0085 * e, -0.0130, -0.012), a + (0.0090 * e, -0.0185, -0.023), 0.0066, 0.0048, 0.005)
                o = np.array((0.0082 * e, 0, 0))
                f.limb(b + o + (0, -0.016, -0.012), b + o + (0, 0.004, 0.006), 0.0105, 0.0125, 0.007)
                f.limb(b + o + (0, 0.004, 0.004), t + o * 0.60 + (0, -0.008, 0.007), 0.0125, 0.0066, 0.006)
                f.limb(b + o + (0, -0.016, -0.018), t + o * 0.60 + (0, -0.008, 0.004), 0.0105, 0.0064, 0.006)
            f.limb(t + (0, 0.004, 0.012), t + (0, -0.026, 0.004), 0.0016, 0.0012, 0.002, cut=True)          # the cleft
        # tail: flat, hanging, hung on the hair more than on the bone
    for a, b, w in ((0, 0.5, 0.0185), (0.5, 1, 0.0150)):
        t0, t1 = J["tail"], J["tailTip"]
        for t in np.linspace(a, b, 5):
            f.ball(t0 + (t1 - t0) * t, (w, 0.0095, 0.022), 0.012, S.turn("X", -18))
    head(f, g)
    s_, (x, y, z) = f._part((-9, -9, -9), (9, 9, 9))
    f.d = np.maximum(f.d, -(z - 0.0005) * np.ones_like(f.d))                                    # flat underfoot
    return f


def head(f, g):
    k, jaw = g["head"], g["jaw"]
    B = lambda c, r, m=0.03, turn=None, cut=False: f.ball(H(*c), r, m, R @ (turn if turn is not None else np.eye(3)), cut=cut)  # noqa: E731
    L = lambda a, b, ra, rb, m=0.02, cut=False: f.limb(H(*a), H(*b), ra, rb, m, cut=cut)  # noqa: E731
    B((0, 0.030, 0.004), (0.0440 * k, 0.056, 0.044), 0.035)                                    # braincase
    B((0, 0.078, 0.012), (0.0430 * k, 0.050, 0.034), 0.03)                                     # brow
    L((0, -0.002, -0.080), (0, 0.022, -0.018), 0.036, 0.034, 0.03)                             # into the neck
    L((0, 0.085, -0.008), (0, 0.200, -0.021), 0.0350 * k, 0.0205, 0.03)                        # the face, tapering
    L((0, 0.080, 0.018), (0, 0.196, -0.008), 0.0180, 0.0120, 0.022)                            # bridge of the nose, straight
    B((0, 0.058, -0.044), (0.0330 * jaw, 0.048, 0.033), 0.026)                                  # the deep back of the jaw
    L((0, 0.080, -0.050), (0, 0.186, -0.042), 0.0225 * jaw, 0.0125, 0.026)                     # jaw
    B((0, 0.207, -0.026), (0.0225, 0.0215, 0.0195), 0.014)                                     # muzzle
    B((0, 0.222, -0.017), (0.0185, 0.0115, 0.0125), 0.010)                                     # nose pad
    B((0, 0.200, -0.0465), (0.0135, 0.0165, 0.0090), 0.008)                                    # chin
    for s in (-1, 1):
        B((0.027 * s, 0.078, -0.020), (0.0160, 0.042, 0.022), 0.028)                           # cheekbone
        B((0.0315 * s, 0.090, 0.0255), (0.0140, 0.024, 0.0085), 0.018)                         # the ridge over the eye
        e = EYE * (s * k, 1, 1)
        B(e, (EYE_R + 0.0024,) * 3, 0.014)
        B(e + (0.0140 * s, 0.003, 0.0004), (0.0140, 0.0162, 0.0128), 0.004, S.turn("Z", -14 * s) @ S.turn("X", 9), cut=True)          # opened by an almond
        B((0.0330 * s, 0.121, -0.002), (0.0035, 0.0100, 0.0040), 0.004, S.turn("Z", 12 * s), cut=True)          # the tear pit before it
        L((0.0125 * s, 0.2300, -0.0150), (0.0165 * s, 0.2170, -0.0130), 0.0032, 0.0018, 0.004, cut=True)        # nostril
        pts = [(0.0040 * s, 0.2250, -0.0345), (0.0145 * s, 0.2130, -0.0365), (0.0215 * s, 0.1900, -0.0375), (0.0250 * s, 0.1650, -0.0360)]
        for a, b in zip(pts, pts[1:]):
            L(a, b, 0.0012, 0.0012, 0.003, cut=True)                                           # mouth
        L((0.034 * s, 0.014, 0.016), (0.047 * s, 0.006, 0.032), 0.0170, 0.0105, 0.018)         # the root of the ear
        if g is KINDS["buck"]:
            L((0.022 * s, 0.040, 0.030), (0.029 * s, 0.030, 0.060), 0.0145, 0.0120, 0.012)     # pedicle


def thin(ob, faces, grow=1.9, near=0.15):
    """Fewer triangles, but plenty in the face: it's swollen for the thinning, which spares what is big, then let down again."""
    c = H(0, 0.11, -0.01)

    def put(P):
        ob.data.vertices.foreach_set("co", P.astype(np.float32).ravel())
        ob.data.update()
    P = S.points(ob).astype(float)
    r = np.linalg.norm(P - c, axis=1, keepdims=True)
    put(c + (P - c) * np.where(r < near, 1 + grow, 1 + grow * near / np.maximum(r, near)))
    ob.data.calc_loop_triangles()
    have = len(ob.data.loop_triangles)
    mod = ob.modifiers.new("thin", "DECIMATE")
    mod.ratio = faces / have
    out = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    ob.modifiers.clear()
    ob.data = out
    out.validate()
    P = S.points(ob).astype(float)
    r = np.linalg.norm(P - c, axis=1, keepdims=True)
    put(c + (P - c) * np.where(r < near * (1 + grow), 1 / (1 + grow), 1 - grow * near / np.maximum(r, 1e-6)))
    out.calc_loop_triangles()
    P = S.points(ob)
    print(f"{have} → {len(out.loop_triangles)} triangles, {int(((skull(P)[:, 1] > 0) & (P[:, 2] > 0.8)).sum())} of {len(P)} points on the head")


# ---------------------------------------------------------------- colour (linear)

BACK, FLANK, BELLY = (np.array(c) for c in ((0.112, 0.088, 0.066), (0.215, 0.174, 0.132), (0.42, 0.375, 0.315)))
LEG, DARK, WHITE = (np.array(c) for c in ((0.205, 0.136, 0.080), (0.038, 0.029, 0.023), (0.60, 0.565, 0.505)))
BLACK, HORN, PINK = (np.array(c) for c in ((0.014, 0.012, 0.011), (0.022, 0.018, 0.015), (0.30, 0.215, 0.180)))


def tint(p, n, kind):
    """The coat's colour at p, where the hide faces n."""
    x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]
    N = len(p)
    big = np.array([noise.fractal(Vector((v[0] * 7, v[1] * 5, v[2] * 7)), 1.0, 2.0, 3) for v in p])
    on = lambda c, col, m: mix(c, col, np.clip(m, 0, 1)[:, None])  # noqa: E731
    # trunk: dark along the back, greyer on the sides, pale under the flank
    top = ramp(0.50, 0.80, z + 0.05 * n[:, 2] + 0.03 * big)
    c = mix(FLANK, BACK, top[:, None])
    c = on(c, FLANK * 1.18, 0.7 * ramp(0.64, 0.52, z) * ramp(-0.32, -0.10, y) * ramp(0.22, 0.05, y))
    c = on(c, BELLY, ramp(-0.25, -0.75, n[:, 2]) * ramp(0.10, -0.12, y) * ramp(0.57, 0.52, z) * ramp(0.40, 0.44, z))
    c = on(c, DARK * 1.3, 0.85 * ramp(-0.05, -0.6, n[:, 2]) * ramp(0.05, 0.16, y) * ramp(0.52, 0.46, z) * ramp(0.38, 0.41, z))        # between the forelegs
    c = on(c, DARK * 1.4, 0.75 * ramp(0.30, 0.37, y) * ramp(0.62, 0.53, z) * ramp(0.42, 0.45, z) * ramp(0.075, 0.03, x))             # brisket
    # neck: grey, a dark line down its crest
    neck = ramp(0.27, 0.36, y) * ramp(0.62, 0.70, z)
    c = on(c, mix(FLANK, BACK, 0.35) * 1.02, 0.85 * neck)
    c = on(c, BACK * 0.85, neck * ramp(0.035, 0.008, x) * ramp(0.1, 0.6, -n[:, 1]) * 0.9)
    # legs
    legs = np.maximum(ramp(0.47, 0.37, z) * (y > 0.05), ramp(0.47, 0.36, z) * (y <= 0.05))
    c = on(c, LEG, legs)
    inner = ramp(0.2, 0.75, -n[:, 0] * np.sign(p[:, 0])) * ramp(0.20, 0.33, z) * ramp(0.62, 0.50, z)
    c = on(c, WHITE * 0.80, inner * 0.85 * np.where(y < 0, 1, 0.55))
    c = on(c, LEG * 0.62, 0.55 * legs * ramp(0.2, 0.9, n[:, 1]) * ramp(0.04, 0.10, z))                                    # darker down the front
    c = on(c, np.array((0.30, 0.225, 0.150)), 0.85 * ramp(0.034, 0.016, np.sqrt((y + 0.408) ** 2 + ((z - 0.215) * 0.45) ** 2)) * ramp(0.0, 0.5, n[:, 0] * np.sign(p[:, 0])))   # the tuft outside the shank
    c = on(c, WHITE * 0.55, 0.5 * ramp(0.055, 0.035, z) * ramp(0.02, 0.03, z))                                            # pale hair above the hoof
    # rump: next to no white, only a rim beside the tail and down between the thighs
    rim = ramp(-0.375, -0.405, y) * ramp(0.052, 0.034, x) * ramp(0.50, 0.55, z) * ramp(0.725, 0.690, z)
    c = on(c, WHITE * 0.85, rim * 0.85)
    c = on(c, WHITE * 0.9, ramp(0.055, 0.030, x) * ramp(-0.05, -0.55, n[:, 2]) * ramp(-0.22, -0.30, y) * ramp(0.42, 0.47, z) * 0.9)
    # tail: brown, going black, white only underneath
    td = J["tailTip"] - J["tail"]
    t = ((p - J["tail"]) @ td) / (td @ td)
    off = np.linalg.norm(p - J["tail"] - np.clip(t, 0, 1)[:, None] * td, axis=1)
    tail = ramp(0.034, 0.024, off) * ramp(0.02, 0.18, t)
    c = on(c, mix(BACK * 0.9, BLACK * 1.3, ramp(0.10, 0.55, t)[:, None]), tail * ramp(0.55, 0.05, n[:, 1]))
    c = on(c, WHITE * 0.95, tail * ramp(0.15, 0.6, n[:, 1]))
    # head
    h, hn = skull(p), n @ R
    a, hy, hz = np.abs(h[:, 0]), h[:, 1], h[:, 2]
    isH = onhead(h)
    face = np.tile(FLANK * (1.02, 0.98, 0.93), (N, 1))
    face = on(face, LEG * 1.05, 0.5 * ramp(0.10, 0.16, hy) * ramp(-0.02, 0.01, hz))
    face = on(face, DARK * 1.1, 0.92 * ramp(0.036, 0.022, a - 0.10 * (0.075 - hy)) * ramp(0.012, 0.040, hy) * ramp(0.140, 0.100, hy + a * 0.8) * ramp(0.0, 0.5, hn[:, 2]))   # the dark cap of the forehead
    face = on(face, FLANK * 0.62, 0.55 * ramp(0.013, 0.004, a) * ramp(0.10, 0.13, hy) * ramp(0.2, 0.7, hn[:, 2]))
    e = np.sqrt((hy - EYE[1]) ** 2 + ((hz - EYE[2]) * 1.15) ** 2)
    face = on(face, WHITE * 0.50, 0.62 * ramp(0.032, 0.023, e) * ramp(0.025, 0.035, a))                                  # a pale ring round the eye
    face = on(face, BLACK * 1.4, ramp(0.0205, 0.0172, e) * ramp(0.030, 0.036, a))
    pit = np.sqrt((hy - 0.120) ** 2 + ((hz + 0.002) * 1.8) ** 2)
    face = on(face, BLACK * 1.6, 0.9 * ramp(0.013, 0.006, pit) * ramp(0.015, 0.024, a))
    face = on(face, WHITE * 0.92, 0.92 * ramp(0.176, 0.188, hy))                                                          # white round the muzzle
    face = on(face, DARK * 1.1, 0.75 * ramp(0.166, 0.176, hy) * ramp(0.200, 0.190, hy) * ramp(-0.018, -0.005, hz) * ramp(0.026, 0.016, a))
    under = ramp(-0.040, -0.052, hz - 0.03 * ramp(0.10, 0.18, hy) * 0.3) * ramp(0.05, 0.10, hy)
    face = on(face, WHITE * 0.95, under)
    face = on(face, DARK, 0.8 * ramp(0.012, 0.006, np.abs(hy - 0.178)) * ramp(-0.028, -0.036, hz) * ramp(0.010, 0.016, a) * ramp(-0.052, -0.046, hz))     # the dark spot by the lip
    nose = ramp(0.2115, 0.2165, hy + 0.10 * np.clip(hz + 0.018, -1, 0.004)) * ramp(-0.0325, -0.0285, hz)
    face = on(face, BLACK, np.maximum(nose, ramp(0.0085, 0.0055, np.sqrt((hy - 0.223) ** 2 + (hz + 0.0145) ** 2))))
    c = on(c, face, isH)
    # the white patch of the upper throat, and a fainter one below it
    th = p - H(0, 0.018, -0.082)
    c = on(c, WHITE, 0.95 * ramp(0.056, 0.036, np.sqrt((th[:, 0] * 1.15) ** 2 + (th[:, 1] * 0.8) ** 2 + (th[:, 2] * 0.80) ** 2)) * ramp(-0.1, 0.35, n[:, 1] - 0.6 * n[:, 2]))
    return c * (1 + 0.16 * big[:, None])


def sunned(c):
    """The brown hair as dark as the island's strong sun calls for, or it bleaches; the pale markings are left as they are."""
    t = ramp(0.20, 0.42, c[:, 1])[:, None]
    return c * (np.array((0.50, 0.505, 0.47)) * (1 - t) + t)


def hoofed(p):
    """1 on horn (hooves and dewclaws), 0 on hair."""
    out = np.zeros(len(p))
    for fet, cof, toe in (("fetF", "cofF", "toeF"), ("fetH", "cofH", "toeH")):
        b, t, a = J[cof], J[toe], J[fet]
        near = np.abs(p[:, 1] - b[1]) < 0.06
        line = b[2] + 0.004 - (p[:, 1] - b[1]) * 0.25
        out = np.maximum(out, near * ramp(line + 0.0035, line - 0.0035, p[:, 2]) * (p[:, 2] < 0.05))
        d = np.sqrt((np.abs(np.abs(p[:, 0]) - a[0]) - 0.010) ** 2 + (p[:, 1] - a[1] + 0.0215) ** 2 + (p[:, 2] - a[2] + 0.021) ** 2)
        out = np.maximum(out, ramp(0.0125, 0.0095, d))
    return out


# ---------------------------------------------------------------- the coat

def comb(p):
    """Which way the hair lies, how long it is, how far apart its locks are."""
    N = len(p)
    x, y, z, sgn = np.abs(p[:, 0]), p[:, 1], p[:, 2], np.sign(p[:, 0])
    d = np.tile((0.0, -1.0, -0.42), (N, 1))
    ln, gap = np.full(N, 0.036), np.full(N, 0.0112)
    low = ramp(0.62, 0.48, z)
    d = mix(d, np.array((0, -0.75, -0.9)), low[:, None])
    ln = mix(ln, 0.044, ramp(0.50, 0.44, z) * ramp(0.37, 0.41, z) * (x < 0.075))                 # longer under the belly and brisket
    neck = ramp(0.26, 0.38, y) * ramp(0.58, 0.68, z)
    d = mix(d, np.array((0, -0.50, -0.95)), neck[:, None])
    ln = mix(ln, 0.040, neck)
    rump = ramp(-0.36, -0.40, y) * ramp(0.46, 0.52, z)
    d = mix(d, np.array((0, -0.10, -1.0)), rump[:, None])
    legs = ramp(0.46, 0.36, z)
    d = mix(d, np.array((0, -0.18, -1.0)), legs[:, None])
    ln = mix(ln, 0.0135, legs)
    gap = mix(gap, 0.0092, legs)
    tarsal = ramp(0.030, 0.018, np.sqrt((y + 0.385) ** 2 + (z - 0.300) ** 2))                    # the tufts inside the hock
    ln = np.maximum(ln, 0.026 * tarsal)
    h = skull(p)
    hd = onhead(h)
    back = np.tile(R @ np.array((0, -1.0, -0.10)), (N, 1))
    d = mix(d, back, hd[:, None])
    ln = mix(ln, 0.0125, hd)
    gap = mix(gap, 0.0066, hd)
    td = J["tailTip"] - J["tail"]
    t = ((p - J["tail"]) @ td) / (td @ td)
    off = np.linalg.norm(p - J["tail"] - np.clip(t, 0, 1)[:, None] * td, axis=1)
    tail = ramp(0.032, 0.024, off) * (t > 0.0)
    d = mix(d, unit(td) + np.stack([sgn * 0.30, np.zeros(N), np.zeros(N)], axis=1), tail[:, None])
    ln = mix(ln, 0.062, tail)
    gap = mix(gap, 0.0075, tail)
    return d, ln, gap


def scatter(ob, f, rng):
    V, T = S.points(ob), np.array([t.vertices for t in ob.data.loop_triangles])
    A, B, D = V[T[:, 0]], V[T[:, 1]], V[T[:, 2]]
    area = np.linalg.norm(np.cross(B - A, D - A), axis=1) / 2
    n = int(area.sum() * 90000)
    i = rng.choice(len(T), n, p=area / area.sum())
    a, b = np.sqrt(rng.random(n))[:, None], rng.random(n)[:, None]
    p = A[i] * (1 - a) + B[i] * (a * (1 - b)) + D[i] * (a * b)
    h = skull(p)
    e = np.sqrt((h[:, 1] - EYE[1]) ** 2 + (h[:, 2] - EYE[2]) ** 2)
    bare = (p[:, 2] < 0.10) | ((p[:, 2] > 0.8) & ((h[:, 1] > 0.150) | (e < 0.026)))
    p = p[~bare]
    d, ln, gap = comb(p)
    size, seen, keep = 0.0113, {}, []
    cells, pts = np.floor(p / size).astype(int).tolist(), p.tolist()
    for j, (c, q) in enumerate(zip(cells, pts)):
        g2 = gap[j] ** 2
        if all((q[0] - r[0]) ** 2 + (q[1] - r[1]) ** 2 + (q[2] - r[2]) ** 2 > g2
               for dx in (-1, 0, 1) for dy in (-1, 0, 1) for dz in (-1, 0, 1)
               for r in seen.get((c[0] + dx, c[1] + dy, c[2] + dz), ())):
            seen.setdefault(tuple(c), []).append(q)
            keep.append(j)
    p = p[keep]
    return p, f.slope(p).astype(float), d[keep], ln[keep], gap[keep]


def locks(f, spots, kind, rng):
    """A short flat pointed lock at each spot, lit as the hide beneath it is, so the coat looks sleek with a broken edge."""
    p, n, d, ln, gap = spots
    N = len(p)
    stray = np.array([noise.noise_vector(Vector(v) * 9.0) for v in p]) * 0.22 + rng.normal(0, 0.10, (N, 3))
    t = unit(d) + stray
    t = unit(t - n * (t * n).sum(1, keepdims=True))
    across = np.cross(t, n)
    L, wide = ln * rng.uniform(0.75, 1.25, N), gap * rng.uniform(0.34, 0.60, N)
    lift = rng.uniform(0.02, 0.09, N) + 0.05 * ramp(-0.2, -0.8, n[:, 2])
    shut = np.mean([np.clip(f.at(p + n * h) / h, 0, 1) for h in (0.015, 0.04, 0.09)], axis=0)
    shut = mix(shut, 0.55 + 0.45 * shut, onhead(skull(p)))
    base = tint(p, n, kind) * ((0.62 + 0.38 * shut) * rng.uniform(0.89, 1.11, N))[:, None]
    P, Nn, Cc = [], [], []
    for u, w, tone in ((0.0, 0.8, 0.90), (0.5, 1.0, 1.0), (1.0, 0.0, 1.14)):           # each hair darker at its foot, pale toward the tip: the grizzle
        c = p + t * (L * u)[:, None] + n * (L * lift * u + (-0.0025 if u == 0 else 0.0012))[:, None]
        if u:
            c = c + n * np.maximum(0.0016 - f.at(c), 0)[:, None]
        m = unit(n + t * 0.10 * u)
        for sx in ((-1, 1) if w else (0,)):
            P.append(c + across * (wide * w * sx * 0.5)[:, None])
            Nn.append(m)
            Cc.append(base * tone)
    K = len(P)
    P, Nn, Cc = (np.stack(a, axis=1).reshape(-1, 3) for a in (P, Nn, Cc))
    one = np.array([(0, 1, 3), (0, 3, 2), (2, 3, 4)])
    F = (np.arange(N)[:, None, None] * K + one[None]).reshape(-1, 3)
    a, b, c = P[F[0]]
    if np.dot(np.cross(b - a, c - a), Nn[F[0]].mean(0)) < 0:
        F = F[:, ::-1]
    return P, F, Nn, Cc, np.repeat(np.arange(N), K)


# ---------------------------------------------------------------- ears, eyes, antlers

EAR = dict(long=0.142, wide=0.036)


def faced(P, b, n):
    """The triangle of the last three points, wound to face n."""
    return (b, b + 1, b + 2) if np.dot(np.cross(P[b + 1] - P[b], P[b + 2] - P[b]), n) > 0 else (b, b + 2, b + 1)


def ear(s, k=1.0):
    """A cupped leaf with some thickness, opening forward and out: grey behind, dark along its rim, white hair within."""
    root = H(0.043 * s * k, 0.008, 0.026)
    up = unit(np.array((0.74 * s, -0.16, 0.66)))
    ahead = np.array((0.42 * s, 0.90, 0.05))
    ahead = unit(ahead - up * (ahead @ up))
    out = np.cross(up, ahead) * s                                                   # across the opening, away from the skull or toward it
    nu, nv = 14, 13
    P, Nn, Cc, F = [], [], [], []
    for face in (0, 1):                                                             # 0 the back of it, 1 the inside
        g = np.zeros((nu, nv, 3))
        for i in range(nu):
            u = i / (nu - 1)
            w = EAR["wide"] * (math.sin(math.pi * min(u * 0.86 + 0.14, 1) ** 0.92) ** 0.72 * 0.98 + 0.02) if u < 1 else 0.0012
            curl = math.radians(172 - 98 * u ** 0.55)                                # closed like a horn at the root, open above
            r = w / math.sin(min(curl, math.pi / 2)) if curl < math.pi / 2 else w
            for j in range(nv):
                a = curl * (2 * j / (nv - 1) - 1)
                thick = 0.0022 * (1 - abs(2 * j / (nv - 1) - 1) ** 3) * (1 - u ** 4) if face else 0
                rr = r - thick
                g[i, j] = root + up * EAR["long"] * k * u * (1 - 0.03 * math.cos(a)) + out * rr * math.sin(a) + ahead * (r * 0.55 - rr * math.cos(a) - 0.010 * u * u)
        du, dv = np.gradient(g, axis=0), np.gradient(g, axis=1)
        nn = unit(np.cross(du, dv))
        want = unit(g - g.mean(axis=1, keepdims=True) + 1e-6) * (-1 if face else 1)
        if (nn * want).sum() < 0:
            nn = -nn
        base = len(P)
        for i in range(nu):
            u = i / (nu - 1)
            for j in range(nv):
                e = abs(2 * j / (nv - 1) - 1)
                rim = max(ramp(0.90, 1.0, np.array(e)) * min(u * 3, 1), ramp(0.93, 1.0, np.array(u)))
                if face:
                    c = mix(mix(PINK * 0.62, WHITE * 0.90, float(ramp(0.18, 0.62, np.array(e)))), WHITE * 0.7, 0.35 * u) * (0.42 + 0.58 * float(ramp(0.0, 0.5, np.array(u))))
                else:
                    c = mix(FLANK * 0.92, BACK * 0.9, 0.55 * u)
                P.append(g[i, j])
                Nn.append(nn[i, j])
                Cc.append(mix(c, DARK * 0.9, float(rim) * (0.60 if not face else 0.45)))
        flip = None
        for i in range(nu - 1):
            for j in range(nv - 1):
                a, b, c, d = base + i * nv + j, base + i * nv + j + 1, base + (i + 1) * nv + j + 1, base + (i + 1) * nv + j
                if flip is None:
                    flip = np.dot(np.cross(P[b] - P[a], P[c] - P[a]), Nn[a]) < 0
                F += [(a, c, b), (a, d, c)] if flip else [(a, b, c), (a, c, d)]
    # the long white hairs that cross the opening
    rng = np.random.default_rng(5)
    for q in range(110):
        u, side = rng.uniform(0.08, 0.66), rng.choice((-1, 1))
        w = EAR["wide"] * math.sin(math.pi * min(u * 0.86 + 0.14, 1) ** 0.92) ** 0.72
        a = root + up * EAR["long"] * k * u + out * w * side * 0.93 + ahead * w * 0.30
        tip = a + unit(-out * side * 0.9 + up * rng.uniform(0.5, 1.2) + ahead * rng.uniform(-0.1, 0.35)) * rng.uniform(0.022, 0.040)
        b = len(P)
        P += [a - up * 0.0011, a + up * 0.0011, tip]
        Nn += [unit(ahead + up * 0.2)] * 3
        Cc += [WHITE * 0.75, WHITE * 0.85, WHITE * 1.05]
        F += [faced(P, b, Nn[b])]
    # and short hair all over the back of it and past its rim, so its outline is soft
    for q in range(520):
        u, v = rng.uniform(0.0, 0.97), rng.uniform(-1, 1) if q % 2 else rng.choice((-1, 1)) * rng.uniform(0.86, 1)
        i, j = min(int(u * (nu - 1)), nu - 2), min(int((v + 1) / 2 * (nv - 1)), nv - 2)
        fu, fv = u * (nu - 1) - i, (v + 1) / 2 * (nv - 1) - j
        g = lambda A, i, j: A[i * nv + j]  # noqa: E731
        at = lambda A: (g(A, i, j) * (1 - fv) + g(A, i, j + 1) * fv) * (1 - fu) + (g(A, i + 1, j) * (1 - fv) + g(A, i + 1, j + 1) * fv) * fu  # noqa: E731
        a, nn, col = at(P), unit(at(Nn)), at(Cc)
        on_ = unit(g(P, i + 1, j) - g(P, i, j))
        w = unit(np.cross(on_, nn)) * rng.uniform(0.0012, 0.0022)
        side = unit(g(P, i, j + 1) - g(P, i, j)) * (1 if v > 0 else -1) * (0.55 if abs(v) > 0.85 else 0.1)
        b = len(P)
        P += [a - w + nn * 0.0004, a + w + nn * 0.0004, a + unit(on_ + side + rng.normal(0, 0.12, 3)) * rng.uniform(0.009, 0.015) + nn * 0.0012]
        Nn += [nn] * 3
        Cc += [col * 0.95, col * 1.0, col * 1.25]
        F += [faced(P, b, nn)]
    return np.array(P), np.array(F), unit(np.array(Nn)), np.array(Cc)


def eye(s, k):
    """Large and dark, looking out to the side, with a long level pupil hardly to be told from the brown."""
    c = EYE * (s * k, 1, 1)
    look = unit(np.array((0.90 * s, 0.40, 0.06)))
    u = unit(np.cross((0, 0, 1), look))
    v = np.cross(look, u)
    rings, m = (0, 14, 26, 38, 52, 70, 95), 20
    P, Cc = [], []
    for deg in rings:
        for i in range(m if deg else 1):
            b, a = C.TAU * i / m, math.radians(deg)
            P.append(c + EYE_R * (look * math.cos(a) + (u * math.cos(b) + v * math.sin(b)) * math.sin(a)))
            pupil = deg <= 14 or (deg <= 26 and abs(math.cos(b)) > 0.8)
            lit = deg in (26, 38) and 0.10 < (b / C.TAU if s > 0 else (0.5 - b / C.TAU) % 1) < 0.22          # the sky in it, up and ahead: without it an eye looks dead
            Cc.append((0.36, 0.42, 0.48) if lit else (0.004, 0.004, 0.006) if pupil else (0.052, 0.025, 0.011) if deg <= 38 else (0.018, 0.010, 0.007))
    F = [(0, 1 + i, 1 + (i + 1) % m) for i in range(m)]
    for j in range(len(rings) - 2):
        for i in range(m):
            a, b = 1 + j * m + i, 1 + j * m + (i + 1) % m
            F += [(a, a + m, b + m), (a, b + m, b)]
    P = np.array(P)
    F = np.array(F)
    if np.dot(np.cross(P[F[0][1]] - P[F[0][0]], P[F[0][2]] - P[F[0][0]]), look) < 0:
        F = F[:, ::-1]
    n = unit(P - c)
    return POLL + P @ R.T, F, n @ R.T, np.array(Cc)


def curve(pts, radii, n=6):
    """A smooth line through the points, and its thickness along the way."""
    q, w = np.array(pts, dtype=float), np.array(radii)
    q = np.concatenate([[2 * q[0] - q[1]], q, [2 * q[-1] - q[-2]]])
    P, r = [], []
    for i in range(1, len(q) - 2):
        a, b, c, d = q[i - 1:i + 3]
        for t in np.arange(n + (i == len(q) - 3)) / n:
            P.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
            r.append(w[i - 1] + (w[i] - w[i - 1]) * t)
    return P, r


def antlers():
    """Small and dark, as Sitka bucks carry: a brow tine, a beam, and a fork at its end. Three points a side."""
    f = S.Field((-0.20, 0.36, 1.00), (0.20, 0.72, 1.40), 0.0022)
    for s in (-1, 1):
        q = lambda *p: POLL + np.array((p[0] * s, p[1], p[2]))  # noqa: E731  upright axes here, not the face's
        beam = [H(0.029 * s, 0.030, 0.058), q(0.046, 0.008, 0.105), q(0.082, -0.022, 0.165), q(0.118, -0.012, 0.225), q(0.134, 0.028, 0.275), q(0.128, 0.072, 0.310)]
        f.path(*curve(beam, [0.0130, 0.0108, 0.0094, 0.0082, 0.0060, 0.0018]), 0.005)
        f.path(*curve([beam[3], q(0.127, -0.034, 0.268), q(0.124, -0.040, 0.318)], [0.0074, 0.0052, 0.0016]), 0.005)
        f.path(*curve([q(0.044, 0.010, 0.098), q(0.043, 0.036, 0.122), q(0.036, 0.046, 0.152)], [0.0064, 0.0046, 0.0016]), 0.005)
        f.ball(beam[0], (0.0180, 0.0180, 0.0090), 0.004, R)                                    # burr
    return f


# ---------------------------------------------------------------- the skeleton and its hold on the hide

def heat(f, rig, names):
    """Blender's own spreading of the bones' hold, worked out on a plain stand-in for the animal: it balks at some meshes, so
    several are tried. Returns the stand-in's points and weights."""
    for faces in (14000, 12500, 16000, 11000, 18000, 9000):
        ob = f.mesh("standin", faces)
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0008)
        bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=0.0004)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        bm.to_mesh(ob.data)
        bm.free()
        bpy.ops.object.select_all(action="DESELECT")
        ob.select_set(True)
        rig.select_set(True)
        bpy.context.view_layer.objects.active = rig
        bpy.ops.object.parent_set(type="ARMATURE_AUTO")
        P, W = S.points(ob).astype(float), np.zeros((len(ob.data.vertices), len(names)))
        gn = {g.index: names.index(g.name) for g in ob.vertex_groups}
        for v in ob.data.vertices:
            for g in v.groups:
                W[v.index, gn[g.group]] = g.weight
        bpy.data.objects.remove(ob)
        ok = W.sum(1) > 0.01
        if ok.mean() > 0.97:
            return P[ok], W[ok]
        print("the bones did not take hold; trying another mesh")
    raise SystemExit("no mesh would take the bones")


def weigh(f, rig, names, P):
    """Spread from the bones by Blender, then the neck evened out, and the head, jaw and hooves held stiff."""
    soft = [n for n in names if not n.startswith(("root", "head", "jaw", "ear", "hoof"))]
    for b in rig.data.bones:
        b.use_deform = b.name in soft
    Q, H_ = heat(f, rig, names)
    for b in rig.data.bones:
        b.use_deform = True
    tree = kdtree.KDTree(len(Q))
    for i, v in enumerate(Q):
        tree.insert(v, i)
    tree.balance()
    W = np.zeros((len(P), len(names)))
    for i, v in enumerate(P):
        for _, k, dist in tree.find_n(v, 5):
            W[i] += H_[k] / (dist + 0.003) ** 2
    W /= W.sum(1, keepdims=True)
    ix = {n: i for i, n in enumerate(names)}
    # a leg moves only the points of its own side
    for t, s in (("R", 1), ("L", -1)):
        far = ramp(0.004, -0.004, P[:, 0] * s)
        for n in names:
            if n.endswith(t) and not n.startswith("ear"):
                W[:, ix[n]] *= 1 - far
    W /= np.maximum(W.sum(1, keepdims=True), 1e-6)

    # the neck bends evenly along its whole length: what the chest and neck hold between them is shared out by how far up it a point is
    line = [J[k] for k in ("neck1", "neck2", "neck3", "head")]
    up, near, far_ = np.zeros(len(P)), np.full(len(P), 9.0), 0.0
    for i, (a, b) in enumerate(zip(line, line[1:])):
        d = b - a
        t = ((P - a) * (0, 1, 1)) @ d / (d @ d)
        t = np.clip(t, -9 if i == 0 else 0, 9 if i == 2 else 1)
        off = np.linalg.norm((P - a - t[:, None] * d) * (0, 1, 1), axis=1)
        up = np.where(off < near, far_ + t * np.linalg.norm(d), up)
        near = np.minimum(near, off)
        far_ += np.linalg.norm(d)
    neck = ["chest", "neck1", "neck2", "neck3"]
    held = W[:, [ix[n] for n in neck]].sum(1)
    marks = [0.0] + list(np.cumsum([np.linalg.norm(b - a) for a, b in zip(line, line[1:])]))[:2]
    past = [ramp(m - w, m + w, up) for m, w in zip(marks, (0.105, 0.075, 0.065))]
    for n, v in zip(neck, (1 - past[0], past[0] - past[0] * past[1], past[0] * past[1] * (1 - past[2]), past[0] * past[1] * past[2])):
        W[:, ix[n]] = held * v

    def hold(name, m):
        nonlocal W
        W *= (1 - m)[:, None]
        W[:, ix[name]] += m
    h = skull(P)
    hd = ramp(-0.060, 0.020, h[:, 1] - 0.25 * (h[:, 2] + 0.02)) * ramp(-0.125, -0.055, h[:, 2] - 0.10 * np.maximum(h[:, 1] - 0.06, 0)) * (np.abs(h[:, 1]) < 0.3)
    hold("head", hd)
    hold("jaw", hd * ramp(-0.034, -0.0385, h[:, 2]) * ramp(0.045, 0.110, h[:, 1]))
    for t, s in (("R", 1), ("L", -1)):
        own = P[:, 0] * s > 0
        for w, cof in (("F", "cofF"), ("H", "cofH")):
            near = own * (np.abs(P[:, 1] - J[cof][1]) < 0.07)
            hold("hoof" + w + t, near * ramp(0.040, 0.026, P[:, 2]))
    return W


def solid(name, parts, names, rig, mats):
    """One mesh from (points, triangles, normals, colours, weights, material) pieces."""
    at, out = 0, []
    for P, F, Nn, Cc, W, m in parts:
        out.append((P, F + at, Nn, Cc, W, m if isinstance(m, np.ndarray) else np.full(len(F), m)))
        at += len(P)
    P, F, Nn, Cc, W, mat = (np.concatenate(a) for a in zip(*out))
    least = np.sort(W, axis=1)[:, -4][:, None]
    W = np.where(W >= np.maximum(least, 1e-3), W, 0)
    W /= W.sum(1, keepdims=True)
    me = bpy.data.meshes.new(name)
    me.from_pydata(P.tolist(), [], F.tolist())
    for m in mats:
        me.materials.append(bpy.data.materials.get(m) or bpy.data.materials.new(m))
    me.polygons.foreach_set("material_index", mat.astype(np.int32))
    me.shade_smooth()
    ca = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
    ca.data.foreach_set("color", np.concatenate([np.clip(Cc, 0, 1), np.ones((len(Cc), 1))], axis=1).astype(np.float32).ravel())
    me.color_attributes.active_color = ca
    me.color_attributes.render_color_index = me.color_attributes.active_color_index
    me.normals_split_custom_set_from_vertices(Nn.tolist())
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    for i, n in enumerate(names):
        g = ob.vertex_groups.new(name=n)
        for v in np.nonzero(W[:, i] > 0)[0].tolist():
            g.add([v], W[v, i], "REPLACE")
    ob.parent = rig
    ob.modifiers.new("rig", "ARMATURE").object = rig
    print(f"{name}: {len(P)} points, {len(F)} triangles")
    return ob


def build(kind, rig, names):
    rng = np.random.default_rng(57)
    one = lambda n, name: np.eye(len(names))[np.full(n, names.index(name))]  # noqa: E731
    f = body(kind)
    ob = f.mesh(kind, 1e9)
    thin(ob, 23000, 2.6)
    ob.data.calc_loop_triangles()
    P, F = S.points(ob).astype(float), np.array([t.vertices for t in ob.data.loop_triangles])
    n = f.slope(P).astype(float)
    W = weigh(f, rig, names, P)
    ao = f.openness(P, n, (0.006, 0.015, 0.04, 0.09))[:, None]
    ao = mix(ao, 0.55 + 0.45 * ao, onhead(skull(P))[:, None])
    horn = hoofed(P)
    col = mix(sunned(tint(P, n, kind) * 0.90 * (0.55 + 0.45 * ao)), HORN * (0.6 + 0.6 * ao), horn[:, None])
    h = skull(P)
    wet = (h[:, 1] > 0.2115) & (h[:, 2] > -0.032) & (P[:, 2] > 0.8)
    mat = np.where(horn[F].mean(1) > 0.5, 1, np.where(wet[F].all(axis=1), 1, 0))
    parts = [(P, F, n, col, W, mat)]
    k = KINDS[kind]["head"]
    for s, t in ((1, "R"), (-1, "L")):
        a = ear(s, k)
        a = (*a[:3], sunned(a[3]))
        parts.append((*a, one(len(a[0]), "ear" + t), 0))
        a = eye(s, k)
        parts.append((*a, one(len(a[0]), "head"), 2))
    skin = solid(kind, parts, names, rig, ("hide", "horn", "eyes"))
    spots = scatter(ob, f, rng)
    tree = kdtree.KDTree(len(P))
    for i, v in enumerate(P):
        tree.insert(v, i)
    tree.balance()
    RW = np.zeros((len(spots[0]), len(names)))
    for i, v in enumerate(spots[0]):
        for _, j, dist in tree.find_n(v, 3):
            RW[i] += W[j] / (dist + 0.003)
    LP, LF, LN, LC, who = locks(f, spots, kind, rng)
    coat = solid(kind + "Coat", [(LP, LF, LN, sunned(LC), RW[who], 0)], names, rig, ("coat",))
    bpy.data.objects.remove(ob)
    skin.name = kind
    return [skin, coat, lighter(skin, kind + "Far", 3000)]


def lighter(skin, name, faces):
    """The same animal in few triangles, for afar: no coat, and as thick as if it had one."""
    ob = skin.copy()
    ob.data = skin.data.copy()
    bpy.context.scene.collection.objects.link(ob)
    ob.modifiers.clear()
    me = ob.data
    N = np.zeros(len(me.vertices) * 3)
    me.vertices.foreach_get("normal", N)
    P = S.points(ob).astype(float)
    P += N.reshape(-1, 3) * (0.007 * ramp(0.45, 0.60, P[:, 2]) * (1 - onhead(skull(P))))[:, None]
    me.vertices.foreach_set("co", P.astype(np.float32).ravel())
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    if me.has_custom_normals:
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
    m = ob.modifiers.new("thin", "DECIMATE")
    m.ratio = faces / len(me.polygons)
    bpy.ops.object.modifier_apply(modifier="thin")
    ob.data.validate()
    ob.data.shade_smooth()
    ob.name = ob.data.name = name
    ob.modifiers.new("rig", "ARMATURE").object = skin.parent
    print(f"{name}: {len(ob.data.vertices)} points, {len(ob.data.polygons)} triangles")
    return ob


def grow_antlers(rig, names):
    f = antlers()
    ob = f.mesh("horns", 2600)
    ob.data.calc_loop_triangles()
    P, F = S.points(ob).astype(float), np.array([t.vertices for t in ob.data.loop_triangles])
    n = f.slope(P).astype(float)
    up = ramp(0.06, 0.32, P[:, 2] - POLL[2])[:, None]
    rough = np.array([noise.noise(Vector((v[0] * 160, v[1] * 160, v[2] * 40))) for v in P])[:, None]
    col = mix(np.array((0.070, 0.042, 0.024)), np.array((0.34, 0.26, 0.17)), up ** 2.2) * (1 + 0.35 * rough)
    bpy.data.objects.remove(ob)
    return solid("antlers", [(P, F, n, col, np.eye(len(names))[np.full(len(P), names.index("head"))], 0)], names, rig, ("antler",))


# ---------------------------------------------------------------- out

def export(obs, rig, lengths):
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs + [rig]:
        o.hide_set(False)
        o.select_set(True)
    bpy.context.view_layer.objects.active = rig
    path = os.path.join(C.MODEL_OUT, "deer.glb")
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format="GLB", export_yup=True, export_texcoords=False,
                              export_normals=True, export_materials="EXPORT", export_vertex_color="ACTIVE", export_animations=True,
                              export_animation_mode="ACTIONS", export_force_sampling=True, export_def_bones=False, export_skins=True)
    with open(os.path.join(C.MODEL_OUT, "deer.json"), "w") as f:
        json.dump({"sizes": SIZES, "youngHead": YOUNG_HEAD,
                   "clips": {n: {"seconds": round(t, 4), "speed": round(M.GAITS[n]["v"] * M.GAITS[n]["T"] / t, 3) if n in M.GAITS else 0} for n, t in lengths.items()}}, f, indent=1)
    print("wrote deer.glb,", os.path.getsize(path) // 1024, "KB")


VIEWS = {"side": ((4.6, 0.10, 0.75), (0, 0.10, 0.60), 85), "three": ((2.6, 3.4, 1.05), (0, 0.08, 0.60), 85), "back": ((-2.2, -3.8, 1.2), (0, 0.0, 0.58), 85),
         "front": ((0.0, 4.6, 0.95), (0, 0.10, 0.62), 85), "face": ((0.80, 1.30, 1.10), (0, 0.55, 0.97), 85), "profile": ((1.5, 0.62, 1.02), (0, 0.58, 0.97), 85), "feet": ((0.9, 1.0, 0.30), (0.0, 0.0, 0.12), 60)}


def painted(name, rough):
    m = bpy.data.materials.get(name)
    if not m:
        return
    n = C.Nodes(m)
    b = n.new("ShaderNodeBsdfPrincipled")
    n.link(n.new("ShaderNodeVertexColor", layer_name="Col").outputs[0], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = rough
    n.link(b.outputs[0], n.out.inputs["Surface"])


if __name__ == "__main__":
    C.reset()
    out = os.environ.get("DEER_PREVIEW", "")
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    want = [a for a in args if a in VIEWS] or ["side", "three", "face", "profile", "back"]
    t = time.time()
    if "clay" in args:
        ob = body("buck" if "buck" in args else "doe").mesh("clay", 1e9)
        ob.data.shade_smooth()
        print("sculpted", round(time.time() - t, 1), "s")
        sc, cam = stage((760, 760), 12)
        for v in want:
            shoot(sc, cam, f"{out}/clay_{v}.png", *VIEWS[v])
        sys.exit()
    heads, tails, parents = M.skeleton()
    rig = M.rig(parents, heads, tails)
    names = list(heads)
    if "look" in args:
        kind = "buck" if "buck" in args else "doe"
        obs = build(kind, rig, names) + ([grow_antlers(rig, names)] if kind == "buck" and "bare" not in args else [])
        for m, r in (("hide", 0.9), ("coat", 0.9), ("horn", 0.4), ("eyes", 0.08), ("antler", 0.6)):
            painted(m, r)
        print("built", round(time.time() - t, 1), "s")
        sc, cam = stage((900, 900), 24)
        for v in want:
            shoot(sc, cam, f"{out}/{kind}_{v}.png", *VIEWS[v])
        sys.exit()
    obs = build("doe", rig, names) + build("buck", rig, names) + [grow_antlers(rig, names)]
    print("built", round(time.time() - t, 1), "s")
    lengths = M.animate(rig, M.Poser())
    export(obs, rig, lengths)
    print("done", round(time.time() - t, 1), "s")
