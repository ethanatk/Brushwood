"""Tileable surface textures, baked in Cycles from procedural materials.

    blender -b --factory-startup -P blender/textures.py [-- name ...]

Every material is sampled on a 4D torus (see common.Nodes.torus), so each texture repeats
seamlessly. For each ground layer two files are written to assets/textures:
    <name>_albedo.png   colour (sRGB)
    <name>_data.png     R, G: tangent-space normal (x, y); B: height (for blending layers)
Water and bark write their own sets (see the bottom of this file).
"""
import os
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402

RES = 1024


# ---------------------------------------------------------------- materials
# Each returns (albedo colour socket, height socket in ~0..1, bump distance).
# Colours are linear.

# Keep scale * 2pi * 2^detail under ~400 cycles per tile (1024 px): finer noise aliases into speckle.

def rock(n):
    t = n.torus()
    big = n.noise(t, 1.3, 5, 0.58, distort=0.25)
    mid = n.noise(t, 4.0, 3, 0.55, seed=2)
    rid = n.sub(1.0, n.math("ABSOLUTE", n.sub(n.mul(n.noise(t, 2.2, 3, 0.5, seed=11), 2.0), 1.0)))
    rid = n.mul(rid, rid)
    grain = n.noise(t, 22, 1, 0.5, seed=3)
    edge = n.voronoi(t, 1.8, feature="DISTANCE_TO_EDGE", seed=4)
    crackmask = n.smooth(0.5, 0.6, n.noise(t, 2.5, 3, 0.5, seed=12))
    cracks = n.mul(n.sub(1.0, n.smooth(0.0, 0.014, edge)), crackmask)   # 1 in a crack
    # bedding: bands across the texture, bent by the large noise (wraps: whole number of bands)
    bands = n.math("SINE", n.add(n.mul(n.uv.outputs["Y"], C.TAU * 7), n.mul(big, 5.0)))
    h = n.add(n.add(n.mul(big, 0.5), n.mul(mid, 0.25)), n.add(n.mul(rid, 0.14), n.mul(grain, 0.06)))
    h = n.add(h, n.mul(bands, 0.03))
    h = n.sub(h, n.mul(cracks, 0.22))
    stone = n.ramp(n.add(n.add(n.mul(big, 0.55), n.mul(mid, 0.25)), n.mul(grain, 0.2)), [
        (0.30, (0.05, 0.047, 0.044)), (0.46, (0.13, 0.12, 0.105)),
        (0.60, (0.24, 0.225, 0.20)), (0.76, (0.34, 0.32, 0.285))])
    warm = n.noise(t, 1.0, 3, 0.5, seed=8)
    stone = n.mix_color(n.mul(n.smooth(0.45, 0.7, warm), 0.4), stone, (0.25, 0.17, 0.11, 1))
    lich = n.mul(n.smooth(0.56, 0.62, n.noise(t, 3.2, 4, 0.6, seed=9)), n.smooth(0.42, 0.6, h))
    lcol = n.mix_color(n.noise(t, 6, 2, 0.5, seed=10), (0.20, 0.22, 0.07, 1), (0.30, 0.17, 0.05, 1))
    col = n.mix_color(n.mul(lich, 0.8), stone, lcol)
    col = n.mix_color(n.mul(cracks, 0.9), col, (0.015, 0.014, 0.013, 1))
    return col, h, 0.04


def grass(n):
    t = n.torus()
    patch = n.noise(t, 1.6, 5, 0.6, distort=0.3)
    mid = n.noise(t, 7, 3, 0.6, seed=2)
    fine = n.noise(t, 30, 0, 0.75, seed=3)
    col = n.ramp(n.add(n.mul(patch, 0.75), n.mul(mid, 0.25)), [
        (0.32, (0.030, 0.062, 0.014)), (0.5, (0.060, 0.115, 0.022)),
        (0.62, (0.105, 0.135, 0.032)), (0.74, (0.19, 0.17, 0.06))])
    col = n.mix_color(n.smooth(0.3, 0.75, fine), (0.6, 0.6, 0.6, 1), (1.15, 1.15, 1.1, 1))
    col_node = col
    base = n.ramp(n.add(n.mul(patch, 0.75), n.mul(mid, 0.25)), [
        (0.32, (0.030, 0.062, 0.014)), (0.5, (0.060, 0.115, 0.022)),
        (0.62, (0.105, 0.135, 0.032)), (0.74, (0.19, 0.17, 0.06))])
    mult = n.new("ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY", clamp_factor=True)
    mult.inputs["Factor"].default_value = 1.0
    n.link(base, mult.inputs[6]); n.link(col_node, mult.inputs[7])
    out = mult.outputs[2]
    dirt = n.smooth(0.70, 0.74, n.noise(t, 26, 1, 0.5, seed=4))
    out = n.mix_color(n.mul(dirt, 0.8), out, (0.075, 0.05, 0.028, 1))
    h = n.add(n.mul(fine, 0.6), n.mul(mid, 0.4))
    return out, h, 0.02


def forest(n):
    t = n.torus()
    patch = n.noise(t, 2.0, 5, 0.6, distort=0.4)
    fine = n.noise(t, 30, 0, 0.8, seed=3)
    duff = n.ramp(n.add(n.mul(patch, 0.6), n.mul(fine, 0.4)), [
        (0.3, (0.035, 0.020, 0.011)), (0.55, (0.085, 0.050, 0.025)), (0.75, (0.15, 0.095, 0.05))])
    moss = n.smooth(0.55, 0.62, n.noise(t, 2.6, 4, 0.6, seed=5))
    mcol = n.mix_color(n.noise(t, 9, 2, 0.5, seed=6), (0.035, 0.07, 0.012, 1), (0.08, 0.11, 0.02, 1))
    col = n.mix_color(moss, duff, mcol)
    twigs = n.sub(1.0, n.smooth(0.0, 0.025, n.voronoi(t, 9, feature="DISTANCE_TO_EDGE", seed=7)))
    twigs = n.mul(twigs, n.smooth(0.5, 0.6, n.noise(t, 5, 2, 0.5, seed=8)))
    col = n.mix_color(n.mul(twigs, 0.7), col, (0.12, 0.075, 0.04, 1))
    h = n.add(n.add(n.mul(fine, 0.5), n.mul(patch, 0.3)), n.add(n.mul(moss, 0.15), n.mul(twigs, 0.15)))
    return col, h, 0.025


def sand(n):
    t = n.torus()
    big = n.noise(t, 1.5, 4, 0.5)
    fine = n.noise(t, 45, 0, 0.6, seed=3)
    ripples = n.math("SINE", n.add(n.mul(n.uv.outputs["Y"], C.TAU * 16), n.mul(n.noise(t, 2.2, 3, 0.5, seed=4), 9.0)))
    ripples = n.mul(n.add(ripples, 1.0), 0.5)
    h = n.add(n.add(n.mul(ripples, 0.35), n.mul(fine, 0.35)), n.mul(big, 0.3))
    col = n.ramp(n.add(n.mul(big, 0.7), n.mul(fine, 0.3)), [
        (0.35, (0.34, 0.28, 0.19)), (0.55, (0.46, 0.39, 0.27)), (0.7, (0.52, 0.45, 0.32))])
    shell = n.smooth(0.76, 0.79, n.noise(t, 25, 0, 0.5, seed=6))
    col = n.mix_color(n.mul(shell, 0.6), col, (0.62, 0.58, 0.52, 1))
    dark = n.smooth(0.72, 0.76, n.noise(t, 30, 0, 0.5, seed=7))
    col = n.mix_color(n.mul(dark, 0.5), col, (0.10, 0.09, 0.08, 1))
    return col, h, 0.012


def shingle(n):
    t = n.torus()
    edge = n.voronoi(t, 9, feature="DISTANCE_TO_EDGE", rand=0.85)
    dome = n.smooth(0.0, 0.16, edge)
    cell = n.voronoi(t, 9, feature="F1", rand=0.85, out="Color")
    sep = n.new("ShaderNodeSeparateColor")
    n.link(cell, sep.inputs[0])
    shade = sep.outputs[0]
    edge2 = n.voronoi(t, 23, feature="DISTANCE_TO_EDGE", rand=0.9, seed=5)
    small = n.smooth(0.0, 0.12, edge2)
    grain = n.noise(t, 30, 0, 0.6, seed=3)
    col = n.ramp(n.add(n.mul(shade, 0.85), n.mul(grain, 0.15)), [
        (0.1, (0.05, 0.048, 0.045)), (0.4, (0.15, 0.14, 0.125)), (0.7, (0.28, 0.26, 0.23)), (0.95, (0.42, 0.38, 0.33))])
    gap = n.sub(1.0, n.math("MAXIMUM", dome, n.mul(small, 0.6)))
    col = n.mix_color(n.mul(gap, 0.85), col, (0.06, 0.05, 0.04, 1))
    h = n.add(n.mul(dome, 0.75), n.add(n.mul(small, 0.2), n.mul(grain, 0.05)))
    return col, h, 0.05


def snow(n):
    t = n.torus()
    drift = n.noise(t, 1.4, 4, 0.5, distort=0.6)
    wind = n.math("SINE", n.add(n.mul(n.uv.outputs["X"], C.TAU * 9), n.mul(drift, 7.0)))
    fine = n.noise(t, 22, 1, 0.6, seed=3)
    wind = n.mul(wind, n.smooth(0.4, 0.7, n.noise(t, 2.0, 3, 0.5, seed=5)))   # ripples only in patches
    h = n.add(n.add(n.mul(drift, 0.66), n.mul(n.add(wind, 1.0), 0.03)), n.mul(fine, 0.2))
    col = n.ramp(n.add(n.mul(drift, 0.8), n.mul(fine, 0.2)), [(0.25, (0.62, 0.68, 0.77)), (0.5, (0.80, 0.83, 0.88)), (0.75, (0.90, 0.91, 0.93))])
    return col, h, 0.015


LAYERS = {"rock": rock, "grass": grass, "forest": forest, "sand": sand, "shingle": shingle, "snow": snow}


# ---------------------------------------------------------------- baking

def plane():
    bpy.ops.mesh.primitive_plane_add(size=1.0)
    return bpy.context.active_object


def bake_layer(name, build, res=RES, albedo=True, height=True, outname=None):
    C.reset()
    sc = C.cycles(1)
    sc.render.bake.margin = 0
    obj = plane()
    mat = bpy.data.materials.new(name)
    obj.data.materials.append(mat)
    n = C.Nodes(mat)
    col, h, dist = build(n)

    target = n.new("ShaderNodeTexImage")
    n.nt.nodes.active = target
    emit = n.new("ShaderNodeEmission")
    results = {}

    def bake_emit(sock, key):
        img = C.float_image(f"{name}_{key}", res, res)
        target.image = img
        for l in list(n.out.inputs["Surface"].links):
            n.nt.links.remove(l)
        for l in list(emit.inputs["Color"].links):
            n.nt.links.remove(l)
        n.link(sock, emit.inputs["Color"])
        n.link(emit.outputs[0], n.out.inputs["Surface"])
        bpy.ops.object.bake(type="EMIT")
        results[key] = C.pixels(img)[..., :3].copy()

    if albedo:
        bake_emit(col, "albedo")
    if height:
        bake_emit(h, "height")

    # normal: the height as bump on a flat, rough surface
    bsdf = n.new("ShaderNodeBsdfPrincipled")
    bump = n.new("ShaderNodeBump")
    n.link(h, bump.inputs["Height"])
    bump.inputs["Distance"].default_value = dist
    bump.inputs["Strength"].default_value = 1.0
    n.link(bump.outputs[0], bsdf.inputs["Normal"])
    for l in list(n.out.inputs["Surface"].links):
        n.nt.links.remove(l)
    n.link(bsdf.outputs[0], n.out.inputs["Surface"])
    img = C.float_image(f"{name}_normal", res, res)
    target.image = img
    sc.render.bake.normal_space = "TANGENT"
    bpy.ops.object.bake(type="NORMAL")
    results["normal"] = C.pixels(img)[..., :3].copy()

    outname = outname or name
    one = np.ones((res, res, 1), np.float32)
    if albedo:
        C.save_png(np.concatenate([C.to_srgb(results["albedo"]), one], -1), os.path.join(C.TEX_OUT, f"{outname}_albedo.png"))
    if height:
        hgt = results["height"][..., :1]
        lo, hi = np.percentile(hgt, 0.5), np.percentile(hgt, 99.5)
        hgt = np.clip((hgt - lo) / max(hi - lo, 1e-6), 0, 1)
        data = np.concatenate([results["normal"][..., :2], hgt, one], -1)
        C.save_png(data, os.path.join(C.TEX_OUT, f"{outname}_data.png"))
    else:
        C.save_png(np.concatenate([results["normal"], one], -1), os.path.join(C.TEX_OUT, f"{outname}_normal.png"))


# ---------------------------------------------------------------- water and bark

def water(n):
    t = n.torus()
    a = n.noise(t, 3.0, 4, 0.55, distort=0.2)
    b = n.noise(t, 9.0, 2, 0.5, seed=4)
    h = n.add(n.mul(a, 0.7), n.mul(b, 0.3))
    return (0, 0, 0, 1), h, 0.06


def bark(n):
    t = n.torus(1.0, 0.22)          # stretched along the trunk (texture v)
    plates = n.voronoi(t, 7, feature="DISTANCE_TO_EDGE", rand=0.9)
    fur = n.smooth(0.0, 0.09, plates)
    fine = n.noise(t, 20, 0, 0.65, seed=3)
    tone = n.noise(t, 3, 4, 0.5, seed=5)
    h = n.add(n.mul(fur, 0.7), n.mul(fine, 0.3))
    col = n.ramp(n.add(n.mul(tone, 0.6), n.mul(fine, 0.4)), [
        (0.3, (0.045, 0.032, 0.024)), (0.55, (0.11, 0.075, 0.05)), (0.75, (0.19, 0.14, 0.10))])
    col = n.mix_color(n.mul(n.sub(1.0, fur), 0.9), col, (0.012, 0.009, 0.007, 1))
    return col, h, 0.05


if __name__ == "__main__":
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    want = set(argv) or set(LAYERS) | {"water", "bark"}
    for name, build in LAYERS.items():
        if name in want:
            bake_layer(name, build)
    if "water" in want:
        bake_layer("water", water, albedo=False, height=False)
    if "bark" in want:
        bake_layer("bark", bark, res=512)
