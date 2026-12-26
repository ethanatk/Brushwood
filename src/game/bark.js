// The bark of the trees as something that climbs knows it: where it is, at any height and on any side, and how to get about on it without going through
// a bough. Measured from the models (world/trunks.js). Used by squirrels.js.
//
// A place on a trunk is [h, a]: h m up it, in the tree's own meters, and a, which side of it that is, an angle on the map, (cos a, sin a) being (x, z).
import { DEAD } from '../world/trees.js';
import { BARE, FROM, KNOTS, STEP, TRUNKS } from '../world/trunks.js';

const TAU = Math.PI * 2, turnTo = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (x, a, b) => Math.min(Math.max(x, a), b);
const model = (t) => (t.kind === DEAD ? 3 + t.look : t.kind);

/** How far up one can go: m, the tree's own. */
export const topOf = (t) => TRUNKS[model(t)].at(-1)[0] - 0.4;

/** The bark at [h, a]: { x, y, z, r: m from the trunk's middle, lean: m it comes out by the meter up }. */
export function barkAt(t, h, a) {
  const R = TRUNKS[model(t)], w = ((((a + t.rot) / TAU) % 1) + 1) % 1, c = Math.cos(a + t.rot), s = Math.sin(a + t.rot);
  let i = 1;
  while (i < R.length - 1 && R[i][0] < h) i++;
  const p = R[i - 1], q = R[i], u = (h - p[0]) / (q[0] - p[0]), k = w * p[3].length, n = Math.floor(k) % p[3].length, m = (n + 1) % p[3].length, v = k - Math.floor(k);
  const rp = p[3][n] + (p[3][m] - p[3][n]) * v, rq = q[3][n] + (q[3][m] - q[3][n]) * v, mx = p[1] + (q[1] - p[1]) * u, mz = p[2] + (q[2] - p[2]) * u, r = rp + (rq - rp) * u;
  const x = mx + c * r, z = mz + s * r, C = Math.cos(t.rot), S = Math.sin(t.rot), g = t.scale;
  return { x: t.x + (x * C + z * S) * g, y: t.y + h * g, z: t.z + (z * C - x * S) * g, r: r * g, lean: ((q[1] - p[1]) * c + (q[2] - p[2]) * s + rq - rp) / (q[0] - p[0]) };
}

/** From where [h, a] can be seen, past what the tree itself has growing (bits, as in limbs.js). */
export function seenFrom(t, h, a) {
  const B = BARE[model(t)], i = Math.round((h - FROM) / STEP);
  return i < 0 || i >= B.length ? 0 : B[i][((Math.round(((a + t.rot) / TAU) * 12) % 12) + 12) % 12];
}

/** The boughs growing out within `up` m of h: how far round to the nearest of them from a, radians. */
export function clearance(t, h, a, up = 0.14) {
  let least = Math.PI;
  for (const [y, w] of KNOTS[model(t)]) if (Math.abs(y - h) < up / t.scale) least = Math.min(least, Math.abs(turnTo(w - t.rot - a)));
  return least;
}

/** The way over the bark from one place to another: [[h, a], …], a running on past a whole turn if need be. room: m to either side that it needs. */
export function barkWay(t, from, to, room = 0.075) {
  const [h0, a0] = from, h1 = to[0], a1 = a0 + turnTo(to[1] - a0), out = [[h0, a0]];
  /** Straight up or down to [h, a], drawing aside for the boughs. */
  const lane = (h, a) => {
    const [hs, as] = out.at(-1), way = Math.sign(h - hs), near = KNOTS[model(t)].filter(([y]) => (y - hs) * way > 0.1 && (h - y) * way > 0.1).sort((p, q) => (p[0] - q[0]) * way), all = [];
    for (const k of near) if (all.length && Math.abs(all.at(-1)[0][0] - k[0]) < 0.16) all.at(-1).push(k); else all.push([k]);
    for (const level of all) {
      const y = level.reduce((s, k) => s + k[0], 0) / level.length, want = as + (a - as) * ((y - hs) / (h - hs)), ways = level.map((k) => k[1] - t.rot), need = (room * 1.05) / barkAt(t, y, want).r, was = out.at(-1)[1];
      const free = (b) => Math.min(...ways.map((w) => Math.abs(turnTo(w - b)))), some = [want, ...ways.flatMap((w) => [w + need, w - need].map((b) => want + turnTo(b - want)))].filter((b) => free(b) >= need * 0.99);
      out.push([y, some.length ? some.reduce((p, q) => (Math.abs(q - want) + 0.4 * Math.abs(q - was) < Math.abs(p - want) + 0.4 * Math.abs(p - was) ? q : p)) : want]);
    }
    out.push([h, a]);
  };
  if (Math.abs(a1 - a0) < 0.8) { lane(h1, a1); return out; }
  // round it: at a height where nothing's in the way
  const mid = (a0 + a1) / 2, half = Math.abs(a1 - a0) / 2 + 0.2, level = (h) => { let m = 0.5; for (const [y, w] of KNOTS[model(t)]) if (Math.abs(turnTo(w - t.rot - mid)) < half) m = Math.min(m, Math.abs(y - h)); return m; };
  let at = h1, best = -1;
  for (let k = 0; k <= 10; k++) for (const s of k ? [-1, 1] : [1]) { const h = clamp(h1 + s * k * 0.07, 0.35, topOf(t)), v = Math.min(level(h), 0.24) - 0.05 * k * 0.07; if (v > best) { best = v; at = h; } }
  if (Math.abs(at - h0) > 0.08) lane(at, a0 + (a1 - a0) * 0.12);
  out.push([at, mid], [at, a0 + (a1 - a0) * 0.88]);
  if (Math.abs(h1 - at) > 0.08) lane(h1, a1); else out.push([h1, a1]);
  return out;
}

/** The same, rounded off and measured: { P: [[h, a], …], S: m along at each, L }. */
export function barkCurve(t, way) {
  const P = [], S = [0];
  for (let i = 0; i + 1 < way.length; i++) {
    const p = way[Math.max(i - 1, 0)], a = way[i], b = way[i + 1], q = way[Math.min(i + 2, way.length - 1)], r = barkAt(t, a[0], a[1]).r / t.scale, n = Math.max(Math.ceil(Math.hypot(b[0] - a[0], (b[1] - a[1]) * r) / 0.06), 1);
    for (let k = i ? 1 : 0; k <= n; k++) {
      const u = k / n, u2 = u * u, u3 = u2 * u, f = (j) => a[j] * (2 * u3 - 3 * u2 + 1) + b[j] * (3 * u2 - 2 * u3) + 0.4 * ((b[j] - p[j]) * (u3 - 2 * u2 + u) + (q[j] - a[j]) * (u3 - u2));
      P.push([f(0), f(1)]);
    }
  }
  let w = barkAt(t, ...P[0]);
  for (let i = 1; i < P.length; i++) { const v = barkAt(t, ...P[i]); S.push(S[i - 1] + Math.max(Math.hypot(v.x - w.x, v.y - w.y, v.z - w.z), 1e-5)); w = v; }
  return { P, S, L: S.at(-1) };
}
