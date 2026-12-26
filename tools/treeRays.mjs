// What findLimbs.mjs and findTrunks.mjs share: the tree models as triangles, and what a ray among them meets.
import fs from 'node:fs';

const TYPES = { 5126: [4, 'readFloatLE', 1], 5123: [2, 'readUInt16LE', 65535], 5125: [4, 'readUInt32LE', 1], 5121: [1, 'readUInt8', 255] };
export function load(file) {
  const b = fs.readFileSync(new URL(`../assets/models/${file}.glb`, import.meta.url)), n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n)), bin = b.subarray(20 + n + 8), out = {};
  const acc = (i) => {
    const a = j.accessors[i], v = j.bufferViews[a.bufferView], c = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type], [size, read, most] = TYPES[a.componentType], step = v.byteStride ?? size * c, at = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    return Array.from({ length: a.count }, (_, k) => Array.from({ length: c }, (_, q) => bin[read](at + k * step + q * size) / (a.normalized ? most : 1)));
  };
  for (const node of j.nodes) if ('mesh' in node) {
    const p = j.meshes[node.mesh].primitives[0], idx = acc(p.indices).map((q) => q[0]);
    out[node.name] = { P: acc(p.attributes.POSITION), C: 'COLOR_0' in p.attributes ? acc(p.attributes.COLOR_0) : null, T: Array.from({ length: idx.length / 3 }, (_, k) => idx.slice(k * 3, k * 3 + 3)) };
  }
  return out;
}
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
let seed = 5; export const rand = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };

export const trisOf = (...meshes) => meshes.flatMap((m) => m.T.map((t) => { const [a, b, c] = t.map((i) => m.P[i]); return { a, u: sub(b, a), v: sub(c, a) }; }));
/** Does a ray from o along d meet any of them between `from` and `to` m? */
export function meets(tris, o, d, from, to) {
  for (const t of tris) {
    const h = cross(d, t.v), e = dot(t.u, h);
    if (Math.abs(e) < 1e-9) continue;
    const s = sub(o, t.a), u = dot(s, h) / e; if (u < 0 || u > 1) continue;
    const q = cross(s, t.u), v = dot(d, q) / e; if (v < 0 || u + v > 1) continue;
    const m = dot(t.v, q) / e; if (m > from && m < to) return true;
  }
  return false;
}
const ROUND = Array.from({ length: 16 }, (_, k) => { const a = (k / 16) * Math.PI * 2, e = [0.05, -0.35][k % 2]; return [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)]; });
// From where it would be seen, right through its own tree: 12 ways round the map (bit k: toward k·30°), from a little below, and the same 12 from well below
export const EYES = [-0.17, -0.62].flatMap((e) => Array.from({ length: 12 }, (_, k) => { const a = (k / 12) * Math.PI * 2; return [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)]; }));
export const from_ = (tris, p) => { const o = [p[0], p[1] + 0.05, p[2]]; return EYES.reduce((m, d, k) => (meets(tris, o, d, 0.05, 14) ? m : m | (1 << k)), 0); };
export const bits = (m) => { let n = 0; for (let k = 0; k < 24; k++) n += (m >> k) & 1; return n; };
/** From how much of round about one standing at p would be seen, 0..1; or -1 if there's no room. k: how much it needs (in a sapling's needles, they're half among them). */
export function shows(tris, p, k = 1) {
  if (meets(tris, [p[0], p[1] + 0.02, p[2]], [0, 1, 0], 0, 0.22 * k)) return -1;
  const o = [p[0], p[1] + 0.09, p[2]];
  let open = 0;
  for (const d of ROUND) { if (meets(tris, o, d, 0, 0.09 * k)) return -1; if (!meets(tris, o, d, 0, 2.6)) open++; }
  return open / ROUND.length;
}
/** The best `most`, none nearer another than `apart`, spread over their heights. */
export function pick(all, most, apart) {
  const out = [], top = Math.max(...all.map((q) => q.p[1])), low = Math.min(...all.map((q) => q.p[1])), bands = 6, had = new Array(bands).fill(0), band = (q) => Math.min(Math.floor(((q.p[1] - low) / (top - low + 1e-6)) * bands), bands - 1);
  // (the open ones first, but some from every side)
  const side = new Array(12).fill(0), worth = (q) => { let v = 0; for (let k = 0; k < 24; k++) if ((q.seen >> k) & 1) v += 1 / (2 + side[k % 12]); return v; }, left = [...all];
  while (left.length && out.length < most) {
    let at = 0, best = -1; left.forEach((q, i) => { const v = worth(q); if (v > best) { best = v; at = i; } });
    const [q] = left.splice(at, 1);
    if (out.length >= most || had[band(q)] >= Math.ceil(most / bands) || out.some((o) => Math.hypot(...sub(o.p, q.p)) < apart)) continue;
    if (best <= 0) break;
    had[band(q)]++; out.push(q); for (let k = 0; k < 24; k++) if ((q.seen >> k) & 1) side[k % 12]++;
  }
  return out.sort((a, b) => a.p[1] - b.p[1]);
}
export const r2 = (v) => Math.round(v * 1000) / 1000;
