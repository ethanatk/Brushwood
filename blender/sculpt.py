"""Sculpting with distance fields: smooth shapes melted together on a grid, then skinned with a mesh.

Every shape is a function giving how far a point is from its surface (negative inside). Only the
part of the grid a shape can reach is worked out, so fine grids stay quick. Used by bigfoot.py.
"""
import bmesh
import bpy
import numpy as np
import openvdb
from mathutils import Matrix, Vector

FAR = 1.0


def v3(p):
    return np.asarray(p, dtype=np.float32)


class Field:
    def __init__(self, lo, hi, vox):
        self.lo, self.vox = v3(lo), float(vox)
        self.n = np.ceil((v3(hi) - self.lo) / vox).astype(int) + 1
        self.d = np.full(self.n, FAR, dtype=np.float32)

    def _part(self, lo, hi):
        a = np.clip(np.floor((v3(lo) - self.lo) / self.vox).astype(int), 0, self.n)
        b = np.clip(np.ceil((v3(hi) - self.lo) / self.vox).astype(int) + 1, 0, self.n)
        ax = [self.lo[i] + self.vox * np.arange(a[i], b[i], dtype=np.float32) for i in range(3)]
        return tuple(slice(a[i], b[i]) for i in range(3)), np.meshgrid(*ax, indexing="ij", sparse=True)

    def _blend(self, lo, hi, fn, k, cut):
        m = k + 0.03 + 3 * self.vox
        s, (x, y, z) = self._part(v3(lo) - m, v3(hi) + m)
        if any(q.stop <= q.start for q in s):
            return
        a, b = self.d[s], fn(x, y, z)
        if cut:                                     # take the shape away: the larger of a and -b
            h = np.maximum(k - np.abs(a + b), 0) / k
            self.d[s] = np.maximum(a, -b) + h * h * k * 0.25
        else:
            h = np.maximum(k - np.abs(a - b), 0) / k
            self.d[s] = np.minimum(a, b) - h * h * k * 0.25

    def ball(self, c, r, k=0.03, rot=None, cut=False):
        """An ellipsoid; r: a radius or three; rot: a 3×3 matrix turning it; k: how far it melts into its neighbours."""
        c, r = v3(c), v3(r) * np.ones(3, dtype=np.float32)
        R = np.asarray(rot, dtype=np.float32).T if rot is not None else np.eye(3, dtype=np.float32)

        def fn(x, y, z):
            p = [x - c[0], y - c[1], z - c[2]]
            q = [R[i, 0] * p[0] + R[i, 1] * p[1] + R[i, 2] * p[2] for i in range(3)]
            k0 = np.sqrt(sum((q[i] / r[i]) ** 2 for i in range(3)))
            k1 = np.sqrt(sum((q[i] / r[i] ** 2) ** 2 for i in range(3)))
            return k0 * (k0 - 1) / np.maximum(k1, 1e-6)
        ext = np.sqrt(((R.T * r) ** 2).sum(axis=1))
        self._blend(c - ext, c + ext, fn, k, cut)

    def limb(self, a, b, ra, rb, k=0.03, cut=False):
        """A tapered capsule from a to b."""
        a, b = v3(a), v3(b)
        ba = b - a
        l2 = float(ba @ ba)
        rr = ra - rb
        a2 = l2 - rr * rr
        il2 = 1.0 / l2

        def fn(x, y, z):
            px, py, pz = x - a[0], y - a[1], z - a[2]
            yy = px * ba[0] + py * ba[1] + pz * ba[2]
            zz = yy - l2
            x2 = (px * l2 - ba[0] * yy) ** 2 + (py * l2 - ba[1] * yy) ** 2 + (pz * l2 - ba[2] * yy) ** 2
            y2, z2 = yy * yy * l2, zz * zz * l2
            kk = np.sign(rr) * rr * rr * x2
            mid = (np.sqrt(np.maximum(x2 * a2 * il2, 0)) + yy * rr) * il2 - ra
            return np.where(np.sign(zz) * a2 * z2 > kk, np.sqrt(x2 + z2) * il2 - rb,
                            np.where(np.sign(yy) * a2 * y2 < kk, np.sqrt(x2 + y2) * il2 - ra, mid)).astype(np.float32)
        r = max(ra, rb)
        self._blend(np.minimum(a, b) - r, np.maximum(a, b) + r, fn, k, cut)

    def path(self, pts, radii, k=0.01, cut=False):
        rr = radii if isinstance(radii, (list, tuple)) else [radii] * len(pts)
        for a, b, ra, rb in zip(pts, pts[1:], rr, rr[1:]):
            self.limb(a, b, ra, rb, k, cut)

    def at(self, p):
        """The field at points p (n, 3), smoothly between grid points."""
        q = (np.asarray(p, dtype=np.float32) - self.lo) / self.vox
        q = np.clip(q, 0, self.n - 1.001)
        i = q.astype(int)
        f = q - i
        out = np.zeros(len(q), dtype=np.float32)
        for c in range(8):
            o = np.array([(c >> 2) & 1, (c >> 1) & 1, c & 1])
            w = np.prod(np.where(o, f, 1 - f), axis=1)
            j = i + o
            out += w * self.d[j[:, 0], j[:, 1], j[:, 2]]
        return out

    def slope(self, p):
        """Which way is out, at points p: unit normals."""
        e = self.vox
        g = np.stack([self.at(p + e * v3(a)) - self.at(p - e * v3(a)) for a in ((1, 0, 0), (0, 1, 0), (0, 0, 1))], axis=1)
        return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)

    def openness(self, p, n, reach=(0.012, 0.03, 0.07, 0.13)):
        """1 in the open, toward 0 in creases: how much room there is above each point."""
        s = sum(np.clip(self.at(p + n * h) / h, 0, 1) for h in reach) / len(reach)
        return np.clip(s, 0, 1)

    def mesh(self, name, faces):
        """Skin the zero surface and thin it to about `faces` triangles."""
        band = 4 * self.vox
        g = openvdb.FloatGrid(band)
        g.copyFromArray(np.clip(self.d, -band, band).astype(np.float32))
        pts, tris, quads = g.convertToPolygons(isovalue=0.0, adaptivity=0.0)
        pts = pts * self.vox + self.lo
        me = bpy.data.meshes.new(name)
        me.from_pydata(pts.tolist(), [], tris.tolist() + quads.tolist())
        me.validate()
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me)
        bm.free()
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        have = sum(len(p.vertices) - 2 for p in me.polygons)
        if have > faces:
            mod = ob.modifiers.new("thin", "DECIMATE")
            mod.ratio = faces / have
            dg = bpy.context.evaluated_depsgraph_get()
            out = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
            ob.modifiers.clear()
            ob.data = out
        n = sum(len(p.vertices) - 2 for p in ob.data.polygons)
        print(f"{name}: grid {tuple(self.n)}, {have} → {n} triangles")
        return ob


def points(ob):
    a = np.empty(len(ob.data.vertices) * 3, dtype=np.float32)
    ob.data.vertices.foreach_get("co", a)
    return a.reshape(-1, 3)


def turn(axis, deg):
    return np.array(Matrix.Rotation(np.radians(deg), 3, axis))


def frame(d, n):
    """Three axes as columns: across, along d, and n made square to d."""
    d, n = Vector(d).normalized(), Vector(n)
    n = (n - d * n.dot(d)).normalized()
    return np.array([d.cross(n), d, n]).T
