// Cloth and rope: points with weight, joined by threads that hardly stretch, hung from whatever holds
// them, blown about by the wind and stopped by the ground.
//
// Each step: move every point by its speed, then put each thread back to its length (extended position-
// based dynamics, one pass of many small steps). Three kinds of thread: edges; stays across pairs of
// triangles, which resist folding; and reins, which only stop points getting further apart than the
// cloth between them allows, so that a gale can't stretch it.
//
// Nothing here knows about tents. Units are m, s; density kg/m².

const GRAVITY = 9.8;
const DRAG = 0.62;              // half the air's density, times how well flat cloth catches it
const STILL = 2.4;              // 1/s: what motion loses in the weave itself, besides to the air; without it cloth under tension trembles
const ROUGH = 0.9;              // how hard the ground is to slide on, next to the weight on it
const TAUT = 16;                // extra times over the ropes each step

export class Cloth {
  /** points: [x, y, z …] at rest; tris: [a, b, c …] front outward; density.
   *  ropes: [{ points: [x, y, z …], from: the point it hangs on }], added after the cloth's points.
   *  reins: [[a, b, slack]]: pairs never further apart than at rest, times slack. From the places a cloth is
   *  held to all the rest of it, they carry the pull across at once, as real canvas does.
   *  ties: [[a, b]]: pairs that can be tied together (tie()). */
  constructor({ points, tris, density, ropes = [], reins = [], ties = [], seed = 1 }) {
    const n0 = points.length / 3, total = n0 + ropes.reduce((n, r) => n + r.points.length / 3, 0);
    this.n0 = n0; this.n = total;
    this.P = new Float32Array(total * 3); this.P.set(points);
    this.tris = Uint32Array.from(tris);
    this.free = new Float32Array(total).fill(1);        // 0: held in place
    this.off = new Float32Array(total);                 // m above the ground each point comes to rest
    this.grip = 0.5;                                    // how much of its slide a point loses each step on the ground
    let s = seed;
    const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);

    const A = [], B = [], L = [], K = [];               // ends, length, give (K < 0: only holds back, never pushes)
    const far = (a, b, P = points) => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);
    const link = (a, b, l, k) => { A.push(a); B.push(b); L.push(l); K.push(k); };

    // what each point weighs, the edges, and the stays across them
    this.mass = new Float32Array(total).fill(0.004);
    const edge = new Map(), across = [];
    for (let t = 0; t < tris.length; t += 3) {
      const [a, b, c] = [tris[t], tris[t + 1], tris[t + 2]];
      const u = [0, 1, 2].map((i) => points[b * 3 + i] - points[a * 3 + i]), v = [0, 1, 2].map((i) => points[c * 3 + i] - points[a * 3 + i]);
      const area = 0.5 * Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
      for (const p of [a, b, c]) this.mass[p] += (area * density) / 3;
      for (const [p, q, o] of [[a, b, c], [b, c, a], [c, a, b]]) {
        const key = p < q ? p * n0 + q : q * n0 + p, was = edge.get(key);
        if (was === undefined) { edge.set(key, o); link(p, q, far(p, q), 1e-7); }
        else if (was >= 0) { across.push([was, o]); edge.set(key, -1); }
      }
    }
    const stays = A.length;
    for (const [a, o] of across) link(a, o, far(a, o), 3e-3);
    const reined = A.length;
    for (const [a, b, slack] of reins) link(a, b, far(a, b) * slack, -1);
    // ropes
    this.ropes = [];
    let at = n0;
    for (const r of ropes) {
      const m = r.points.length / 3, ids = [r.from, ...Array.from({ length: m }, (_, k) => at + k)];
      this.P.set(r.points, at * 3);
      const len = r.length / m;
      const first = A.length;
      for (let k = 0; k < m; k++) link(ids[k], ids[k + 1], len, 1e-8);
      this.ropes.push({ ids, links: [first, A.length], rest: len });
      at += m;
    }
    this.knots = A.length;
    for (const [a, b] of ties) link(a, b, 1e3, -1);
    // edges, then stays, then the rest; the first two worked through in a shuffled order, or the cloth would creep
    // toward one side. All of them every step: leaving some out of every other one makes the cloth shiver.
    const order = Array.from({ length: A.length }, (_, k) => k);
    for (const [from, to] of [[0, stays], [stays, reined]]) for (let k = to - 1; k > from; k--) { const j = from + Math.floor(rand() * (k - from + 1)); [order[k], order[j]] = [order[j], order[k]]; }
    this.A = Uint32Array.from(order, (k) => A[k]); this.B = Uint32Array.from(order, (k) => B[k]);
    this.L = Float32Array.from(order, (k) => L[k]); this.K = Float32Array.from(order, (k) => K[k]);

    this.Q = this.P.slice();                            // where each point was
    this.F = new Float32Array(total * 3);               // the push of the wind, as acceleration
    this.gust = new Float32Array(this.tris.length / 3).fill(1);      // how much of the wind each triangle has just now
  }

  /** Hold point i at (x, y, z), or let it go with null. */
  hold(i, p) {
    if (!p) { this.free[i] = 1; return; }
    this.free[i] = 0;
    for (let k = 0; k < 3; k++) this.Q[i * 3 + k] = this.P[i * 3 + k] = p[k];
  }

  /** Put everything where P is now, at rest. */
  still() { this.Q.set(this.P); }

  /** Tie pair k no further apart than l m, or untie it with null. */
  tie(k, l) { this.L[this.knots + k] = l ?? 1e3; }
  between(k) { const { P } = this, a = this.A[this.knots + k] * 3, b = this.B[this.knots + k] * 3; return Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]); }

  /** How long a rope is, next to its full length. */
  haul(rope, k) { const [a, b] = rope.links; for (let i = a; i < b; i++) this.L[i] = rope.rest * k; }

  /** Gusts: k(x, y, z) is how much of the wind there is at a place. Once a frame will do. */
  gusts(k) {
    const { P, tris, gust } = this;
    for (let t = 0, m = 0; t < tris.length; t += 3, m++) { const a = tris[t] * 3; gust[m] = k(P[a], P[a + 1], P[a + 2]); }
  }

  /** The push of wind w (m/s, [x, y, z]) on each point, for the step of h s that follows. */
  blow(w, h) {
    const { P, Q, F, tris, mass, gust } = this, k = 1 / (3 * h);
    F.fill(0);
    for (let t = 0, m = 0; t < tris.length; t += 3, m++) {
      const pa = tris[t], pb = tris[t + 1], pc = tris[t + 2], a = pa * 3, b = pb * 3, c = pc * 3, G = gust[m];
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const two = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (two < 1e-9) continue;
      nx /= two; ny /= two; nz /= two;
      const rx = w[0] * G - (P[a] - Q[a] + P[b] - Q[b] + P[c] - Q[c]) * k, ry = w[1] * G - (P[a + 1] - Q[a + 1] + P[b + 1] - Q[b + 1] + P[c + 1] - Q[c + 1]) * k, rz = w[2] * G - (P[a + 2] - Q[a + 2] + P[b + 2] - Q[b + 2] + P[c + 2] - Q[c + 2]) * k;
      let vn = rx * nx + ry * ny + rz * nz;
      vn = vn > 25 ? 25 : vn < -25 ? -25 : vn;
      const f = (DRAG * Math.abs(vn) * vn * two) / 6;                 // on each corner
      nx *= f; ny *= f; nz *= f;
      const ga = 1 / mass[pa], gb = 1 / mass[pb], gc = 1 / mass[pc];
      F[a] += nx * ga; F[a + 1] += ny * ga; F[a + 2] += nz * ga;
      F[b] += nx * gb; F[b + 1] += ny * gb; F[b + 2] += nz * gb;
      F[c] += nx * gc; F[c + 1] += ny * gc; F[c + 2] += nz * gc;
    }
    for (let p = this.n0; p < this.n; p++) for (let i = 0; i < 3; i++) F[p * 3 + i] = w[i] * 1.2 * (1 + 0.3 * Math.sin(p * 1.7 + P[p * 3 + 1] * 9));      // ropes hum a little
  }

  /** One step of h s. down: which way is down (unit). ground(x, z): how high it is.
   *  body: { x, z, r, low, high }, something round that pushes the points in `soft` aside, or null. */
  step(h, down, ground, body = null, soft = null) {
    const { P, Q, F, free, off, A, B, L, K, n } = this, keep = 1 - STILL * h, h2 = h * h;
    const gx = down[0] * GRAVITY, gy = down[1] * GRAVITY, gz = down[2] * GRAVITY;
    for (let p = 0, i = 0; p < n; p++, i += 3) {
      if (!free[p]) { Q[i] = P[i]; Q[i + 1] = P[i + 1]; Q[i + 2] = P[i + 2]; continue; }
      const x = P[i], y = P[i + 1], z = P[i + 2];
      let dx = (x - Q[i]) * keep + (F[i] + gx) * h2, dy = (y - Q[i + 1]) * keep + (F[i + 1] + gy) * h2, dz = (z - Q[i + 2]) * keep + (F[i + 2] + gz) * h2;
      const l2 = dx * dx + dy * dy + dz * dz, most = 14 * h;           // nothing whips faster than 14 m/s
      if (l2 > most * most) { const k = most / Math.sqrt(l2); dx *= k; dy *= k; dz *= k; }
      Q[i] = x; Q[i + 1] = y; Q[i + 2] = z;
      P[i] = x + dx; P[i + 1] = y + dy; P[i + 2] = z + dz;
    }
    // once through for the cloth; a rope is one long chain, and needs going over, up and down, to come taut
    const first = this.ropes.length ? this.ropes[0].links[0] : A.length, links = this.knots - first;
    for (let n2 = 0, all = A.length + links * TAUT; n2 < all; n2++) {
      let c = n2;
      if (n2 >= A.length) { const turn = Math.floor((n2 - A.length) / links), u = (n2 - A.length) % links; c = first + (turn & 1 ? u : links - 1 - u); }
      const a = A[c], b = B[c], wa = free[a], wb = free[b], w = wa + wb;
      if (w === 0) continue;
      const i = a * 3, j = b * 3, dx = P[i] - P[j], dy = P[i + 1] - P[j + 1], dz = P[i + 2] - P[j + 2];
      const d2 = dx * dx + dy * dy + dz * dz, rest = L[c], k = K[c];
      if (k < 0 && d2 <= rest * rest) continue;
      const d = Math.sqrt(d2);
      if (d < 1e-7) continue;
      const s = (d - rest) / (d * (w + (k > 0 ? (k * 0.004) / h2 : 0)));          // give, for a point of about 4 g
      P[i] -= dx * s * wa; P[i + 1] -= dy * s * wa; P[i + 2] -= dz * s * wa;
      P[j] += dx * s * wb; P[j + 1] += dy * s * wb; P[j + 2] += dz * s * wb;
    }
    for (let p = 0, i = 0; p < n; p++, i += 3) {
      if (!free[p] || P[i + 1] > 0.5) continue;
      const low = ground(P[i], P[i + 2]) + off[p];
      if (P[i + 1] >= low) continue;
      // what lies on the ground stays there till something pulls harder than its weight holds it
      const sx = P[i] - Q[i], sz = P[i + 2] - Q[i + 2], slid = Math.sqrt(sx * sx + sz * sz), hold = (low - P[i + 1]) * ROUGH, k = slid > hold ? hold / slid : 1;
      P[i] -= sx * k; P[i + 2] -= sz * k;
      P[i + 1] = low;
      Q[i] += (P[i] - Q[i]) * this.grip; Q[i + 2] += (P[i + 2] - Q[i + 2]) * this.grip;
      Q[i + 1] += (low - Q[i + 1]) * 0.8;
    }
    if (!body) return;
    for (const p of soft) {
      const i = p * 3;
      if (!free[p] || P[i + 1] < body.low || P[i + 1] > body.high) continue;
      const dx = P[i] - body.x, dz = P[i + 2] - body.z, d = Math.hypot(dx, dz);
      if (d >= body.r) continue;
      const k = d > 1e-5 ? body.r / d : 0;
      P[i] = body.x + dx * k + (k ? 0 : body.r); P[i + 2] = body.z + dz * k;
    }
  }
}
