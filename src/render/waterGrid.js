// Which triangles of a ground tile's grid carry water. Plain arithmetic, apart from riverWater.js, so
// tools/checkWater.mjs can look for holes and overhangs in exactly what the game draws.

/** Triangles over an (n + 1)² grid, `step` apart, from the worker's `level`, its `low` (a second, lower
 *  water where two meet: over a fall's lip, or under a bank) and the ground's heights. Vertices past the
 *  grid's own are at the lower level: `extra` lists which grid vertex each copies. After those come `feet`,
 *  [grid vertex, height]: where the water would still end in the air, whatever the island, a short face
 *  closes it down to the ground. `lip` as in tileWorker.js: at a fall's lip waterfalls.js takes over. */
export function waterTriangles(n, step, { level, low, lip }, heights) {
  const V = n + 1, idx = [], extra = [], copy = new Map();
  // nothing near upright: falls are drawn as falls (waterfalls.js), and a steep sheet between a high and a
  // low level only shows as a white blade. But a chute, its water close over the ground (or the sea) all the
  // way down to where it runs out, may run steeper
  const steep = step * 0.6 + 0.5, chute = step * 2.6 + 0.5;
  const spread = (A, B, C) => Math.max(A, B, C) - Math.min(A, B, C);
  const grounded = (L, k, foot) => L < foot + 0.5 || L - Math.max(heights[k], 0) < 1.8;
  const draws = (A, B, C, a, b, c) => {
    // only where the water is over the ground somewhere: elsewhere the banks would hide it anyway
    // (a level that isn't there is NaN, and fails these)
    if (!(A > heights[a] || B > heights[b] || C > heights[c])) return false;
    const fall = spread(A, B, C), foot = Math.min(A, B, C);
    return fall < steep || (fall < chute && grounded(A, a, foot) && grounded(B, b, foot) && grounded(C, c, foot));
  };
  /** The vertex at grid vertex k's level L. */
  const vertex = (k, L) => {
    if (L === level[k]) return k;
    let v = copy.get(k);
    if (v === undefined) { v = V * V + extra.length; copy.set(k, v); extra.push(k); }
    return v;
  };
  const nearest = (k, L) => (Math.abs(low[k] - L) < Math.abs(level[k] - L) ? low[k] : level[k]);
  const tri = (a, b, c) => {
    if (Number.isNaN(level[a]) || Number.isNaN(level[b]) || Number.isNaN(level[c])) return;
    if (Number.isNaN(low[a]) && Number.isNaN(low[b]) && Number.isNaN(low[c])) {
      if (draws(level[a], level[b], level[c], a, b, c)) idx.push(a, b, c);
      return;
    }
    // where waters meet: each that runs through here, taking at every corner the level nearest its own
    const ways = [];
    let flat = 1e9;
    for (const L of [level[a], level[b], level[c], low[a], low[b], low[c]]) {
      if (Number.isNaN(L)) continue;
      const A = nearest(a, L), B = nearest(b, L), C = nearest(c, L);
      if (ways.some((w) => w[0] === A && w[1] === B && w[2] === C)) continue;
      ways.push([A, B, C]);
      flat = Math.min(flat, spread(A, B, C));
    }
    for (const [A, B, C] of ways) {
      // one that would have to slope over to another's level only does so in the open, not under a bank
      const open = (!Number.isNaN(low[a]) && A > heights[a]) || (!Number.isNaN(low[b]) && B > heights[b]) || (!Number.isNaN(low[c]) && C > heights[c]);
      if ((open || spread(A, B, C) < flat + 0.1) && draws(A, B, C, a, b, c)) idx.push(vertex(a, A), vertex(b, B), vertex(c, C));
    }
  };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = j * V + i, b = a + 1, c = a + V, d = c + 1;
    tri(a, c, b);
    tri(b, c, d);
  }
  const feet = [], foot = new Map(), open = new Map(), E = V * V + extra.length;
  for (let t = 0; t < idx.length; t += 3) for (let q = 0; q < 3; q++) {
    const p = idx[t + q], r = idx[t + (q + 1) % 3], k = p < r ? p * E + r : r * E + p;
    open.set(k, open.has(k) ? null : [p, r]);
  }
  const grid = (v) => (v < V * V ? v : extra[v - V * V]), at = (v) => (v < V * V ? level[v] : low[grid(v)]);
  const ground = (v) => Math.max(heights[grid(v)], 0);
  const below = (v) => {
    let f = foot.get(v);
    if (f === undefined) { f = E + feet.length; foot.set(v, f); feet.push([grid(v), Math.min(at(v), ground(v) - 0.1)]); }
    return f;
  };
  for (const e of open.values()) {
    if (!e) continue;
    const [p, r] = e, a = grid(p), b = grid(r), ai = a % V, bi = b % V, aj = (a - ai) / V, bj = (b - bi) / V;
    if ((ai === bi && (ai === 0 || ai === n)) || (aj === bj && (aj === 0 || aj === n))) continue;      // goes on in the next tile
    if ((p < V * V && lip[a] < 10) || (r < V * V && lip[b] < 10)) continue;
    if (at(p) - ground(p) < 0.15 && at(r) - ground(r) < 0.15) continue;
    const fp = below(p), fr = below(r);
    idx.push(p, fp, fr, p, fr, r);
  }
  return { idx, extra, feet };
}
