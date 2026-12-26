// Finds where a small bird can stand in each of the trees as modeled, and writes src/world/limbs.js. Run it again if the trees, the saplings, the dead
// trees or the boulders are made anew:
//   node tools/findLimbs.mjs
//
// A fir's bough is a card with its twig drawn down the middle: places are on that line, on cards that lie nearly flat. Elsewhere it's any upward side of the
// wood. Each has air above it, and of those near together the one that shows best from round about and below is kept.
import fs from 'node:fs';
import { EYES, bits, cross, from_, lerp, load, pick, r2, rand, shows, sub, trisOf } from './treeRays.mjs';

/** How far a tree's leaves reach, by the meter up: half of the ways round reach at least so far. */
function crown(F) {
  const at = [];
  for (const t of F.T) { const q = t.map((i) => F.P[i]); for (const [u, v] of [[0, 0], [1, 0], [0, 1], [0.5, 0.5], [0.33, 0.33], [0.5, 0], [0, 0.5]]) { const p = q[0].map((a, i) => a + (q[1][i] - a) * u + (q[2][i] - a) * v), h = Math.floor(p[1]); if (h < 0) continue; const s = Math.floor(((Math.atan2(p[2], p[0]) / Math.PI + 1) * 6)) % 12; (at[h] ??= new Array(12).fill(0))[s] = Math.max(at[h][s], Math.hypot(p[0], p[2])); } }
  return Array.from(at, (b) => (b ? r2([...b].sort((p, q) => p - q)[6] * 0.9) : 0));
}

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
