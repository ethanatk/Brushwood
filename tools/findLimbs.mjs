// Finds where a small bird can stand in each of the trees as modeled, and writes src/world/limbs.js. Run it again if the trees, the saplings, the dead
// trees or the boulders are made anew:
//   node tools/findLimbs.mjs
//
// A fir's bough is a card with its twig drawn down the middle: places are on that line, on cards that lie nearly flat. Elsewhere it's any upward side of the
// wood. Each has air above it, and of those near together the one that shows best from round about and below is kept.
import fs from 'node:fs';

const TYPES = { 5126: [4, 'readFloatLE', 1], 5123: [2, 'readUInt16LE', 65535], 5125: [4, 'readUInt32LE', 1], 5121: [1, 'readUInt8', 255] };
function load(file) {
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
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
let seed = 5; const rand = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };

const trisOf = (...meshes) => meshes.flatMap((m) => m.T.map((t) => { const [a, b, c] = t.map((i) => m.P[i]); return { a, u: sub(b, a), v: sub(c, a) }; }));
/** Does a ray from o along d meet any of them between `from` and `to` m? */
function meets(tris, o, d, from, to) {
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
const EYES = [-0.17, -0.62].flatMap((e) => Array.from({ length: 12 }, (_, k) => { const a = (k / 12) * Math.PI * 2; return [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)]; }));
const from_ = (tris, p) => { const o = [p[0], p[1] + 0.05, p[2]]; return EYES.reduce((m, d, k) => (meets(tris, o, d, 0.05, 14) ? m : m | (1 << k)), 0); };
const bits = (m) => { let n = 0; for (let k = 0; k < 24; k++) n += (m >> k) & 1; return n; };
/** How far a tree's leaves reach, by the meter up: half of the ways round reach at least so far. */
function crown(F) {
  const at = [];
  for (const t of F.T) { const q = t.map((i) => F.P[i]); for (const [u, v] of [[0, 0], [1, 0], [0, 1], [0.5, 0.5], [0.33, 0.33], [0.5, 0], [0, 0.5]]) { const p = q[0].map((a, i) => a + (q[1][i] - a) * u + (q[2][i] - a) * v), h = Math.floor(p[1]); if (h < 0) continue; const s = Math.floor(((Math.atan2(p[2], p[0]) / Math.PI + 1) * 6)) % 12; (at[h] ??= new Array(12).fill(0))[s] = Math.max(at[h][s], Math.hypot(p[0], p[2])); } }
  return Array.from(at, (b) => (b ? r2([...b].sort((p, q) => p - q)[6] * 0.9) : 0));
}

/** From how much of round about one standing at p would be seen, 0..1; or -1 if there's no room. k: how much it needs (in a sapling's needles, they're half among them). */
function shows(tris, p, k = 1) {
  if (meets(tris, [p[0], p[1] + 0.02, p[2]], [0, 1, 0], 0, 0.22 * k)) return -1;
  const o = [p[0], p[1] + 0.09, p[2]];
  let open = 0;
  for (const d of ROUND) { if (meets(tris, o, d, 0, 0.09 * k)) return -1; if (!meets(tris, o, d, 0, 2.6)) open++; }
  return open / ROUND.length;
}
/** The best `most`, none nearer another than `apart`, spread over their heights. */
function pick(all, most, apart) {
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
const r2 = (v) => Math.round(v * 1000) / 1000;
// [x, y, z, which way the twig goes (radians on the map, or null), how thick it is, how much it sways, when (the leaves' own weight and phase), and from where it's seen (EYES)]
const row = (q) => [r2(q.p[0]), r2(q.p[1]), r2(q.p[2]), q.dir === null ? null : r2(q.dir), q.thick, r2(q.sway ?? 0), r2(q.phase ?? 0), q.seen];

/** Along the boughs of a fir. */
function boughs(file, bark, foliage, k, most, apart, from) {
  const M = load(file), F = M[foliage], tris = trisOf(M[bark], F), all = [];
  for (let c = 0; c + 8 <= F.P.length; c += 8) {
    const mid = [0, 1, 2, 3].map((s) => lerp(F.P[c + s * 2], F.P[c + s * 2 + 1], 0.5)), side = sub(F.P[c + 1], F.P[c]), wide = Math.hypot(...side);
    if (F.C.slice(c, c + 8).some((q) => Math.abs(q[2] - F.C[c][2]) > 0.02)) throw new Error(`${file}: card ${c / 8} isn't where it was thought to be`);
    if (Math.abs(side[1]) / wide > 0.34) continue;                                   // stood on edge
    for (const u of [0.22, 0.32, 0.42, 0.52, 0.62, 0.74, 0.84, 0.92]) {
      const i = Math.min(Math.floor(u * 3), 2), w = u * 3 - i, p = lerp(mid[i], mid[i + 1], w), d = sub(mid[i + 1], mid[i]), flat = Math.hypot(d[0], d[2]);
      if (p[1] < from || Math.abs(d[1]) / flat > 0.55) continue;
      p[1] += 0.004;
      const open = shows(tris, p, k);
      if (open >= 0) all.push({ p, dir: Math.atan2(d[2], d[0]), thick: r2(0.012 * Math.hypot(...d) * 3 * (1 - 0.6 * u)), sway: F.C[c + i * 2][0] * (1 - w) + F.C[c + i * 2 + 2][0] * w, phase: F.C[c][2], open, seen: from_(tris, p) });
    }
  }
  const out = pick(all, most, apart);
  console.log(`${foliage}: ${out.length} of ${all.length}, ${out[0].p[1].toFixed(1)}..${out.at(-1).p[1].toFixed(1)} m up, seen from ${(out.reduce((s, q) => s + bits(q.seen), 0) / out.length).toFixed(1)} of 24 ways, each way ${Math.min(...EYES.map((_, k) => out.filter((q) => (q.seen >> k) & 1).length))}..${Math.max(...EYES.map((_, k) => out.filter((q) => (q.seen >> k) & 1).length))} of them`);
  return out.map(row);
}
/** Wherever the wood has an upward side. */
function wood(what, meshes, { most, apart, from, up = 0.8, sway = false, in: inside = meshes }) {
  const tris = trisOf(...inside), all = [];
  for (const m of meshes) for (const t of m.T) {
    const [a, b, c] = t.map((i) => m.P[i]), n = cross(sub(b, a), sub(c, a)), A = Math.hypot(...n);
    if (A < 1e-7 || n[1] / A < up) continue;
    const e = [sub(b, a), sub(c, b), sub(a, c)].sort((p, q) => Math.hypot(...q) - Math.hypot(...p))[0], long = Math.hypot(...e), thick = A / long;
    for (let k = 0; k < Math.min(Math.ceil(long / 0.25), 6); k++) {
      let u = rand(), v = rand(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
      const p = a.map((q, i) => q + (b[i] - q) * u + (c[i] - q) * v);
      if (p[1] < from) continue;
      const open = shows(tris, p);
      if (open >= 0) all.push({ p, dir: long > thick * 2.5 ? Math.atan2(e[2], e[0]) : null, thick: r2(Math.min(thick * 2, 0.4)), sway: sway && m.C ? m.C[t[0]][0] : 0, phase: sway && m.C ? m.C[t[0]][2] : 0, open, seen: from_(tris, p) });
    }
  }
  const out = pick(all, most, apart);
  console.log(`${what}: ${out.length} of ${all.length}, ${out[0].p[1].toFixed(1)}..${out.at(-1).p[1].toFixed(1)} m up, seen from ${(out.reduce((s, q) => s + bits(q.seen), 0) / out.length).toFixed(1)} of 24 ways, each way ${Math.min(...EYES.map((_, k) => out.filter((q) => (q.seen >> k) & 1).length))}..${Math.max(...EYES.map((_, k) => out.filter((q) => (q.seen >> k) & 1).length))} of them`);
  return out.map(row);
}

const alder = load('alder'), snags = load('snags'), rocks = load('boulders');
const FIR_A = boughs('fir_a', 'fir_a_bark', 'fir_a_foliage', 1, 60, 0.7, 1.5), FIR_B = boughs('fir_b', 'fir_b_bark', 'fir_b_foliage', 1, 48, 0.6, 0.9);
const ALDER = wood('alder', [alder.alder_bark], { most: 48, apart: 0.6, from: 2.5, in: [alder.alder_bark, alder.alder_foliage] });
const DEAD = [0, 1, 2].map((i) => wood(`dead tree ${i}`, [snags[`top_${i}`]], { most: 14, apart: 0.4, from: 1.2, up: 0.72 }));
const SAPLING = boughs('brush', 'sapling_bark', 'sapling_foliage', 0.2, 12, 0.3, 0.8);
const BOULDER = [0, 1, 2].map((i) => wood(`boulder ${i}`, [rocks[`boulder_${i}`]], { most: 8, apart: 0.4, from: 0.75, up: 0.9 }).map((q) => { q[3] = null; return q; }));
const list = (L) => `[\n${L.map((q) => `  [${q.join(', ').replace(', ,', ', null,')}],`).join('\n')}\n]`;
fs.writeFileSync(new URL('../src/world/limbs.js', import.meta.url), `// Written by tools/findLimbs.mjs from the models: where a small bird can stand in each kind of tree, sapling, dead tree and boulder. In its own meters,
// before it's turned and scaled: [x, y, z, which way the twig goes (radians on the map, or null: no way in particular), how thick it is, how much it sways, when,
// from where it's seen past its own leaves: bit k is k·30° round the map, from a little below; bit 12 + k, from well below]
export const FIR_A = ${list(FIR_A)};
export const FIR_B = ${list(FIR_B)};
export const ALDER = ${list(ALDER)};
export const DEAD = [${DEAD.map(list).join(', ')}];
export const SAPLING = ${list(SAPLING)};
export const BOULDER = [${BOULDER.map(list).join(', ')}];
// How far the leaves of the firs and the alder reach from the trunk, by the meter up
export const CROWNS = [
${[load('fir_a').fir_a_foliage, load('fir_b').fir_b_foliage, alder.alder_foliage].map((F) => `  [${crown(F).join(', ')}],`).join('\n')}
];
`);
