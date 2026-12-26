"""Shared helpers for the asset scripts. Run every script through Blender, e.g.

    blender -b --factory-startup -P blender/textures.py

Everything here builds from code, so assets can be rebuilt (and tuned) at any time.
"""
import math
import os

import bpy
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TEX_OUT = os.path.join(ROOT, "assets", "textures")
MODEL_OUT = os.path.join(ROOT, "assets", "models")
os.makedirs(TEX_OUT, exist_ok=True)
os.makedirs(MODEL_OUT, exist_ok=True)

TAU = 2.0 * math.pi


# ---------------------------------------------------------------- scene

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def cycles(samples=1):
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = samples
    sc.cycles.use_denoising = False
    sc.cycles.use_adaptive_sampling = False
    sc.view_settings.view_transform = "Standard"
    sc.view_settings.look = "None"
    return sc


# ---------------------------------------------------------------- node helpers

class Nodes:
    """Thin wrapper that keeps node-graph code short."""

    def __init__(self, mat):
        mat.use_nodes = True
        self.nt = mat.node_tree
        self.nt.nodes.clear()
        self.out = self.nt.nodes.new("ShaderNodeOutputMaterial")

    def new(self, kind, **props):
        n = self.nt.nodes.new(kind)
        for k, v in props.items():
            setattr(n, k, v)
        return n

    def link(self, a, b):
        self.nt.links.new(a, b)

    def feed(self, sock, value):
        """Connect a socket or set a constant."""
        if isinstance(value, bpy.types.NodeSocket):
            self.link(value, sock)
        else:
            sock.default_value = value

    def math(self, op, a, b=None, clamp=False):
        n = self.new("ShaderNodeMath", operation=op, use_clamp=clamp)
        self.feed(n.inputs[0], a)
        if b is not None:
            self.feed(n.inputs[1], b)
        return n.outputs[0]

    def add(self, a, b): return self.math("ADD", a, b)
    def mul(self, a, b): return self.math("MULTIPLY", a, b)
    def sub(self, a, b): return self.math("SUBTRACT", a, b)

    def smooth(self, lo, hi, x):
        n = self.new("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP", clamp=True)
        self.feed(n.inputs["Value"], x)
        n.inputs["From Min"].default_value = lo
        n.inputs["From Max"].default_value = hi
        return n.outputs["Result"]

    def mix_color(self, fac, a, b):
        n = self.new("ShaderNodeMix", data_type="RGBA", clamp_factor=True)
        self.feed(n.inputs["Factor"], fac)
        self.feed(n.inputs[6], a)   # A (colour)
        self.feed(n.inputs[7], b)   # B (colour)
        return n.outputs[2]

    def mix_float(self, fac, a, b):
        n = self.new("ShaderNodeMix", data_type="FLOAT", clamp_factor=True)
        self.feed(n.inputs["Factor"], fac)
        self.feed(n.inputs[2], a)
        self.feed(n.inputs[3], b)
        return n.outputs[0]

    def ramp(self, x, stops):
        """stops: [(pos, (r, g, b))] in linear colour."""
        n = self.new("ShaderNodeValToRGB")
        self.feed(n.inputs[0], x)
        els = n.color_ramp.elements
        while len(els) > len(stops):
            els.remove(els[-1])
        while len(els) < len(stops):
            els.new(0.5)
        for e, (p, c) in zip(els, stops):
            e.position = p
            e.color = (*c, 1.0)
        return n.outputs[0]

    # ---- seamless (tileable) coordinates: each texture axis wraps once round a circle,
    # so 4D noise sampled on the torus repeats exactly at the texture's edges.
    def torus(self, su=1.0, sv=1.0):
        tc = self.new("ShaderNodeTexCoord")
        sep = self.new("ShaderNodeSeparateXYZ")
        self.link(tc.outputs["UV"], sep.inputs[0])
        au = self.mul(sep.outputs["X"], TAU)
        av = self.mul(sep.outputs["Y"], TAU)
        comb = self.new("ShaderNodeCombineXYZ")
        self.link(self.mul(self.math("COSINE", au), su), comb.inputs["X"])
        self.link(self.mul(self.math("SINE", au), su), comb.inputs["Y"])
        self.link(self.mul(self.math("COSINE", av), sv), comb.inputs["Z"])
        w = self.mul(self.math("SINE", av), sv)
        self.uv = sep
        return comb.outputs[0], w

    def offset(self, vec, w, d):
        """The same torus moved through the noise field, for an independent pattern."""
        v = self.new("ShaderNodeVectorMath", operation="ADD")
        self.link(vec, v.inputs[0])
        v.inputs[1].default_value = (d * 1.7, d * 3.1, d * 2.3)
        return v.outputs[0], self.add(w, d * 4.7)

    def noise(self, tor, scale, detail=6.0, rough=0.55, kind="FBM", lac=2.0, distort=0.0, seed=0.0):
        vec, w = self.offset(*tor, seed) if seed else tor
        n = self.new("ShaderNodeTexNoise", noise_dimensions="4D")
        try:
            n.noise_type = kind
        except (AttributeError, TypeError):
            pass
        self.link(vec, n.inputs["Vector"])
        self.feed(n.inputs["W"], w)
        n.inputs["Scale"].default_value = scale
        n.inputs["Detail"].default_value = detail
        n.inputs["Roughness"].default_value = rough
        if "Lacunarity" in n.inputs:
            n.inputs["Lacunarity"].default_value = lac
        n.inputs["Distortion"].default_value = distort
        return n.outputs["Fac"]

    def voronoi(self, tor, scale, feature="F1", metric="EUCLIDEAN", rand=1.0, seed=0.0, out="Distance"):
        vec, w = self.offset(*tor, seed) if seed else tor
        n = self.new("ShaderNodeTexVoronoi", voronoi_dimensions="4D", feature=feature, distance=metric)
        self.link(vec, n.inputs["Vector"])
        self.feed(n.inputs["W"], w)
        n.inputs["Scale"].default_value = scale
        n.inputs["Randomness"].default_value = rand
        return n.outputs[out]


# ---------------------------------------------------------------- images

def float_image(name, w, h):
    img = bpy.data.images.new(name, w, h, alpha=True, float_buffer=True)
    img.colorspace_settings.name = "Non-Color"
    return img


def pixels(img):
    w, h = img.size
    a = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(h, w, 4)


def to_srgb(lin):
    lin = np.clip(lin, 0.0, 1.0)
    return np.where(lin <= 0.0031308, lin * 12.92, 1.055 * np.power(lin, 1 / 2.4) - 0.055)


def save_png(arr, path):
    """arr: (h, w, 4) floats in 0..1, written as they are (no colour management)."""
    h, w, _ = arr.shape
    img = bpy.data.images.new(os.path.basename(path), w, h, alpha=True)
    img.colorspace_settings.name = "Non-Color"
    img.pixels.foreach_set(np.clip(arr, 0, 1).astype(np.float32).ravel())
    img.filepath_raw = path
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)
    print("wrote", os.path.relpath(path, ROOT))


# ---------------------------------------------------------------- export

def export_glb(path, objects, colors=True, materials="PLACEHOLDER", attributes=False):
    """materials: "PLACEHOLDER" keeps only the slots; "EXPORT" also keeps their names (and settings). attributes: those named _LIKE_THIS too."""
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    kw = dict(filepath=path, use_selection=True, export_format="GLB", export_apply=True,
              export_yup=True, export_texcoords=True, export_normals=True, export_materials=materials, export_attributes=attributes)
    if colors:
        kw["export_vertex_color"] = "ACTIVE"
    try:
        bpy.ops.export_scene.gltf(**kw)
    except TypeError:
        kw.pop("export_vertex_color", None)
        kw["export_colors"] = colors
        bpy.ops.export_scene.gltf(**kw)
    print("wrote", os.path.relpath(path, ROOT))
