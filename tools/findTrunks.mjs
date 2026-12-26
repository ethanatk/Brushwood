// Measures the trees as modeled for whoever runs about on their trunks (src/game/squirrels.js), and writes src/world/trunks.js: the bark of each at every height and
// on every side, from where it can be seen, what grows out of it; and places on the firs' boughs with the way out to them. Run it again if the trees are made
// anew, after tools/findLimbs.mjs:
//   node tools/findTrunks.mjs
import fs from 'node:fs';
import { FIR_A, FIR_B } from '../src/world/limbs.js';
import { bits, cross, dot, from_, lerp, load, pick, r2, shows, sub, trisOf } from './treeRays.mjs';

const OUT = [2, 4.2], HIGH = [1.6, 11.5];                         // m from the trunk's middle that the far places are, to leap to another tree from; and m up, for all
const ROUND = 20;                                                // ways round a trunk that it's measured
/** m along the ray from o along d to each of the triangles it goes through. */
function through(tris, o, d) {
  const out = [];
  for (const t of tris) {
    const h = cross(d, t.v), e = dot(t.u, h); if (Math.abs(e) < 1e-10) continue;
    const s = sub(o, t.a), u = dot(s, h) / e; if (u < 0 || u > 1) continue;
    const q = cross(s, t.u), v = dot(d, q) / e; if (v < 0 || u + v > 1) continue;
    const m = dot(t.v, q) / e; if (m > 0.005) out.push(m);
  }
  return out;
}
/** The bark, from the ground up as far as it's one round trunk: { rings: [[y, middle x, middle z, [r, …]], …], knots: [[y, way]] where something sticks out,
 *  seen: [[bits, …], …] at SEEN's heights, twelve ways round }. chest: about how thick it is, m from the middle. */
const SEEN = { from: 0.8, step: 0.5, most: 13 };
function bark(name, wood, all, heights, chest) {
  const rings = [], knots = [], ways = Array.from({ length: ROUND }, (_, k) => { const a = (k / ROUND) * Math.PI * 2; return [Math.cos(a), 0, Math.sin(a)]; });
  let c = [0, 0], was = new Array(ROUND).fill(chest * 1.4);
  for (const y of heights) {
    let r = null;
    for (let n = 0; n < 4; n++) {
      r = ways.map((d, k) => { const hits = through(wood, [c[0], y, c[1]], d); return hits.length ? hits.reduce((p, q) => (Math.abs(q - was[k]) < Math.abs(p - was[k]) ? q : p)) : NaN; });
      if (r.some((v) => Number.isNaN(v))) { r = null; break; }
      const x = r.reduce((s, v, k) => s + v * ways[k][0], 0) / ROUND, z = r.reduce((s, v, k) => s + v * ways[k][2], 0) / ROUND;
      if (Math.hypot(x, z) < 0.002) break;
      c = [c[0] + x, c[1] + z];
    }
    if (!r || (rings.length > 3 && (r.some((v, k) => Math.abs(v - was[k]) > 0.07) || Math.max(...r) > 1.9 * Math.min(...r)))) { console.log(`  ${name}: no longer one trunk from ${y} m`); break; }
    rings.push([y, r2(c[0]), r2(c[1]), r.map(r2)]); was = r;
    if (all !== null) ways.forEach((d, k) => { if (y > 0.5 && through(wood, [c[0] + d[0] * (r[k] + 0.02), y, c[1] + d[2] * (r[k] + 0.02)], d).some((m) => m < 0.06)) knots.push([y, r2((k / ROUND) * Math.PI * 2)]); });
  }
  const seen = [], top = rings.at(-1)[0];
  for (let i = 0; i < SEEN.most && SEEN.from + i * SEEN.step <= top; i++) {
    const y = SEEN.from + i * SEEN.step, n = rings.findIndex((q) => q[0] >= y), b = rings[n], a = rings[Math.max(n - 1, 0)], u = b[0] > a[0] ? (y - a[0]) / (b[0] - a[0]) : 0;
    seen.push(Array.from({ length: 12 }, (_, k) => { const w = (k / 12) * Math.PI * 2, j = Math.round((k / 12) * ROUND) % ROUND, R = a[3][j] + (b[3][j] - a[3][j]) * u + 0.05; return from_(all ?? wood, [a[1] + (b[1] - a[1]) * u + Math.cos(w) * R, y - 0.05, a[2] + (b[2] - a[2]) * u + Math.sin(w) * R]); }));
  }
  console.log(`${name}: ${rings.length} rings to ${top} m, ${r2(Math.min(...rings[Math.min(4, rings.length - 1)][3]))} m thick near the ground, ${knots.length} knots; seen from ${seen.map((l) => (l.reduce((s, m) => s + bits(m), 0) / 12).toFixed(1)).join(' ')} of 24 ways, by the half meter`);
  return { rings, knots, seen };
}
const text = (o) => JSON.stringify(o).replace(/,/g, ', ');

function fir(file, places) {
  const M = load(file), P = M[`${file}_bark`].P, F = M[`${file}_foliage`], tris = trisOf(M[`${file}_bark`], F), roots = new Map(), cards = [];
  const ys = [...new Set(P.map((p) => r2(p[1])))].filter((y) => y < 13.5).sort((p, q) => p - q), { rings, seen } = bark(file, trisOf(M[`${file}_bark`]), tris, ys.map((y) => y || 0.01), file === 'fir_a' ? 0.42 : 0.27);
  for (let c = 0; c + 8 <= F.P.length; c += 8) {
    const m = [0, 1, 2, 3].map((s) => lerp(F.P[c + s * 2], F.P[c + s * 2 + 1], 0.5)), side = sub(F.P[c + 1], F.P[c]), d = sub(m[1], m[0]), a = Math.atan2(d[2], d[0]);
    cards.push({ m, flat: Math.abs(side[1]) / Math.hypot(...side) < 0.34, sway: [0, 1, 2, 3].map((s) => F.C[c + s * 2][0]), phase: F.C[c][2] });
    roots.set(`${m[0][1].toFixed(1)} ${a.toFixed(2)}`, [r2(m[0][1]), r2(a)]);
  }
  const place = ({ m, sway, phase }, i, w) => { const d = sub(m[i + 1], m[i]), p = lerp(m[i], m[i + 1], w); p[1] += 0.004; return { p, dir: Math.atan2(d[2], d[0]), slope: d[1] / Math.hypot(d[0], d[2]), sway: sway[i] * (1 - w) + sway[i + 1] * w, phase, way: m.slice(0, i + 1) }; };
  // seats: close in, where a squirrel would sit
  const near = [];
  for (const c of cards) if (c.flat) for (const w of [0.18, 0.26, 0.34, 0.44, 0.56, 0.7]) { const q = place(c, 0, w); if (Math.abs(q.slope) > 0.42 || q.p[1] < HIGH[0] || q.p[1] > HIGH[1]) continue; if (shows(tris, q.p) < 0) continue; near.push({ ...q, seen: from_(tris, q.p) }); }
  const seats = pick(near, 24, 0.45);
  // and far out: some of the places the birds have
  const out = places.filter((q) => { const r = Math.hypot(q[0], q[2]); return r > OUT[0] && r < OUT[1] && q[1] > HIGH[0] && q[1] < HIGH[1]; }).map(([x, y, z, , , , , seen]) => {
    let best = null;
    for (const c of cards) for (let i = 0; i < 3; i++) { const u = c.m[i], d = sub(c.m[i + 1], u), L = d.reduce((s, q) => s + q * q, 0), w = Math.min(Math.max(((x - u[0]) * d[0] + (y - 0.004 - u[1]) * d[1] + (z - u[2]) * d[2]) / L, 0), 1), q = place(c, i, w), off = Math.hypot(...sub(q.p, [x, y, z])); if (!best || off < best.off) best = { ...q, off }; }
    if (best.off > 0.01) throw new Error(`${file}: a place is on no bough; run tools/findLimbs.mjs first`);
    return { ...best, seen };
  });
  console.log(`${file}: ${roots.size} boughs; ${seats.length} seats of ${near.length}, ${seats.map((q) => `${q.p[1].toFixed(1)}(${Math.hypot(q.p[0], q.p[2]).toFixed(1)}, ${bits(q.seen)})`).join(' ')}; ${out.length} far out`);
  const row = (q) => [q.p.map(r2), r2(q.dir), r2(q.slope), r2(q.sway), r2(q.phase), q.seen, q.way.map((p) => p.map(r2))];
  return { rings, seen, knots: [...roots.values()].sort((p, q) => p[0] - q[0]), seats: seats.map(row), out: out.map(row) };
}
const upTo = (y) => Array.from({ length: Math.round((y - 0.1) / 0.3) + 1 }, (_, k) => r2(0.1 + k * 0.3));
const alder = load('alder'), snags = load('snags'), firs = [fir('fir_a', FIR_A), fir('fir_b', FIR_B)];
const whole = (i) => trisOf(snags[`stump_${i}`], snags[`top_${i}`]);
const all = [...firs, bark('alder', trisOf(alder.alder_bark), trisOf(alder.alder_bark, alder.alder_foliage), upTo(8), 0.26), ...[0.205, 0.235, 0.2].map((r, i) => bark(`dead tree ${i}`, whole(i), whole(i), upTo(8), r))];
const list = (n) => firs.map((k) => `[\n${k[n].map((q) => `  ${text(q)},`).join('\n')}\n]`).join(', '), rows = (n) => all.map((k) => `[\n${k[n].map((q) => `  ${text(q)},`).join('\n')}\n]`).join(', ');
fs.writeFileSync(new URL('../src/world/trunks.js', import.meta.url), `// Written by tools/findTrunks.mjs from the models: the bark of the trees, for whoever runs about on it. By kind: the two firs, the alder, the three dead trees.
// In their own meters, before they're turned and scaled.
// Ring by ring from the ground up, as far as it's one round trunk: [how high up, where its middle is (x, z), m from there to the bark, ${ROUND} ways round from +x toward +z]
export const TRUNKS = [${rows('rings')}];
// What grows out of them, to be gone round: [how high up, which way (radians on the map)]
export const KNOTS = [${all.map((k) => text(k.knots)).join(', ')}];
// From where the bark can be seen (bits as in limbs.js), 12 ways round, at each of these heights: from FROM m up, every STEP
export const FROM = ${SEEN.from}, STEP = ${SEEN.step};
export const BARE = [${rows('seen')}];
// Places on the firs' boughs, close in: [[x, y, z], which way the bough goes, how steeply, how much it sways, when, from where it's seen, the way there from the trunk: [[x, y, z], …]]
export const SEATS = [${list('seats')}];
// ... and far out along them
export const TIPS = [${list('out')}];
`);
