// Copied unchanged from Oil-Painted-RPG (src/world/relief.js): the large shapes of mountains.
// island.js supplies the valley lines and the island's coast that hydro.js and rules.js supplied there.

// The large shapes of the world: where lowland rises into mountains, what the
// valleys, ridges, cliffs, canyons and calderas look like. hydro.js plans the water over
// this land, and asks for its height everywhere.
//
// Coordinates X, Z are "bent" (see hydro.js), x, z are true. The same rules of arithmetic
// as in rules.js: only + - * / sqrt and integer hashing.

const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
const hyp = (x, z) => Math.sqrt(x * x + z * z);
const smax = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k * 0.25; };

export const STRATUM = 34;             // metres from one band of cliffs to the next
export const SNOW = 345;               // about where snow begins to lie
export const TREES = 270;              // about where trees give out
const DIRS = [[1, 0], [0.924, 0.383], [0.707, 0.707], [0.383, 0.924], [0, 1], [-0.383, 0.924], [-0.707, 0.707], [-0.924, 0.383], [-1, 0], [-0.924, -0.383], [-0.707, -0.707], [-0.383, -0.924], [0, -1], [0.383, -0.924], [0.707, -0.707], [0.924, -0.383]];
const WAYS = [[1, 0], [0.7, 0.714], [0, 1], [-0.7, 0.714], [-1, 0], [-0.7, -0.714], [0, -1], [0.7, -0.714]];

export function createRelief({ hash, noise, fbm }) {
  // gradient noise, about -1 .. 1: rock shows the squares of the plain kind
  function rough(x, y, salt) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10), v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
    const g = (a, b) => { const d = DIRS[Math.floor(hash(xi + a, yi + b, salt) * 16)]; return d[0] * (xf - a) + d[1] * (yf - b); };
    return 1.55 * lerp(lerp(g(0, 0), g(1, 0), u), lerp(g(0, 1), g(1, 1), u), v);
  }
  // the first mountains stand this way from the middle of the world, so that there is always something to walk toward
  const way = WAYS[Math.floor(hash(7, 11, 3501) * 8)];

  const lay = WAYS[Math.floor(hash(7, 12, 3502) * 8)], phase = hash(7, 13, 3503);

  /** How far a place belongs to the mountains: 0 in the farming lowland, 1 among the summits. */
  function mount(X, Z) {
    const r = hyp(X, Z);
    const wx = X + 420 * noise(X / 1300, Z / 1300, 3513), wz = Z + 420 * noise(X / 1300 + 9.1, Z / 1300, 3514);
    // long belts of mountains with lowland between, bent and broken: about half and half in every world
    const u = (wx * lay[0] + wz * lay[1]) / 7000 + 0.22 * noise(X / 5200, Z / 5200, 3515) + phase, tri = 1 - 4 * Math.abs(u - Math.floor(u) - 0.5);
    let n = 0.44 * tri + 1.0 * fbm((wx * 0.8 - wz * 0.6) / 2900, (wx * 0.6 + wz * 0.8) / 2900, 3, 3511);
    if (r < 6400) {
      n -= 0.95 * (1 - smooth(550, 1700, r));
      const c = r > 1 ? (X * way[0] + Z * way[1]) / r : 0;
      n += 0.8 * smooth(1150, 2300, r) * (1 - smooth(4200, 6400, r)) * smooth(0.25, 0.8, c);
    }
    const t = Math.min(Math.max((n + 0.44) / 1.04, 0), 1);
    return t * t * (1.9 - 0.9 * t);
  }
  /** Height of the valley floors of a place so far up the mountains. */
  const floorOf = (m) => 44 * m + 140 * m * m;
  const turn = (x, z) => [x * 0.848 - z * 0.53, x * 0.53 + z * 0.848];
  const ridge = (x, z, salt) => { const v = 1 - Math.abs(rough(x, z, salt)); return v * v; };

  // ---- every range has its own character
  /** 0: sharp ridges and horns; 1: broad tables with sheer edges. */
  const form = (x, z) => smooth(-0.03, 0.13, noise(x / 4300 + 0.37, z / 4300, 3561) + 0.2 * noise(x / 1100, z / 1100, 3562));
  const RK = [0, 0, 0];
  /** What the rock is: bedded limestone, granite, slate (shares of one; the result is reused). */
  function rock(x, z) {
    const a = noise(x / 3900, z / 3900 + 0.61, 3563) + 0.14 * noise(x / 700, z / 700, 3564);
    RK[0] = 1 - smooth(-0.22, -0.13, a); RK[2] = smooth(0.15, 0.24, a); RK[1] = 1 - RK[0] - RK[2];
    return RK;
  }
  const horns = new Map();
  /** One peak to a cell of 1.3 km, perhaps: four-sided, hollow-flanked, standing over the rest. */
  function hornIn(i, j) {
    const key = i * 65536 + j;
    let h = horns.get(key);
    if (h === undefined) {
      const r = (k) => hash(i, j, 3570 + k), d = DIRS[Math.floor(r(0) * 16)];
      h = r(1) < 0.72 ? { x: (i + 0.2 + 0.6 * r(2)) * 1300, z: (j + 0.2 + 0.6 * r(3)) * 1300, dx: d[0], dz: d[1], sq: 0.75 + 0.5 * r(4), A: 95 + 95 * r(5), R: 270 + 130 * r(6) } : null;
      horns.set(key, h);
      if (horns.size > 4000) horns.delete(horns.keys().next().value);
    }
    return h;
  }
  function horn(x, z) {
    const ci = Math.floor(x / 1300), cj = Math.floor(z / 1300);
    let best = 0;
    for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) {
      const h = hornIn(i, j);
      if (!h) continue;
      const dx = x - h.x, dz = z - h.z;
      if (dx * dx + dz * dz > 2.2 * h.R * h.R) continue;
      const u = Math.abs(dx * h.dx + dz * h.dz), v = Math.abs(dz * h.dx - dx * h.dz) * h.sq;
      const d = Math.max(u, v, 0.74 * (u + v)) + 16 * rough(x / 85, z / 85, 3571), k = 1 - d / h.R;
      if (k > 0) { const y = h.A * k * k * (0.5 + 0.5 * k); if (y > best) best = y; }
    }
    return best;
  }

  /**
   * How far the land rises above the valley floor, `dl` metres from the line of the valley.
   * `wide`: extra width of the floor (the shelf a canyon is cut into).
   */
  function flanks(x, z, dl, m, wide) {
    if (m <= 0) return 0;
    [x, z] = turn(x, z);
    const f = 14 + 34 * (0.5 + 0.5 * noise(x / 800, z / 800, 3521)) + wide, q = dl - f;
    if (q <= 0) return 0;
    const bold = 0.95 + 0.6 * noise(x / 1250, z / 1250, 3522);         // some massifs are grander than others
    const spur = 0.74 + 0.55 * ridge(x / 290 + 0.3 * rough(x / 150, z / 150, 3526), z / 290 + 0.3 * rough(x / 150, z / 150, 3527), 3523);          // spurs and the side valleys between
    const M = m * (0.45 + 0.55 * m), fo = form(x, z), R = rock(x, z), gran = R[1], slate = R[2];
    const u0 = 0.78 * (q * q) / (q + 85) * bold * spur;
    let up = u0 / (1 + u0 / 640);
    if (fo < 1 && M > 0.12 && q > 30) up += horn(x, z) * smooth(25, 170, q) * (1 - fo);
    const k = Math.min(q / 90, 1);
    const wx = x + 22 * rough(x / 60, z / 60, 3528), wz = z + 22 * rough(x / 60 + 4.4, z / 60, 3528);
    let crag = k * (19 * (ridge(wx / 118, wz / 118, 3524) - 0.55) + (8 + 4 * slate - 3 * gran) * (ridge(wx / 47, wz / 47, 3525) - 0.55) + (2.6 + 2.2 * slate - 1.4 * gran) * rough(wx / 17, wz / 17, 3529));
    if (fo > 0) { // a table: a long foot, a wall, and broad ground above it
      const e = 95 + 38 * rough(x / 150, z / 150, 3572) + 15 * rough(x / 46, z / 46, 3573) + 5 * rough(x / 14, z / 14, 3574), top = 125 + 60 * noise(x / 1500, z / 1500, 3575) + 60 * (bold - 0.95);
      const table = 0.4 * Math.min(q, e) + (top - 0.4 * e) * smooth(e, e + 30, q) + 0.07 * Math.max(q - e - 30, 0) + k * 6 * rough(x / 90, z / 90, 3576);
      up = lerp(up, table, fo); crag *= 1 - 0.75 * fo;
    }
    return M * (up + crag);
  }

  /** Cliff bands: the same rise, but most of it in steps. `k`: how much (0: untouched). */
  function strata(x, z, y, k) {
    if (k <= 0.01) return y;
    const R = rock(x, z);
    k *= R[0] + 0.25 * R[1] + 0.75 * R[2];                 // limestone lies in beds, granite hardly, slate somewhat
    if (k <= 0.01) return y;
    const u = y / STRATUM + 0.42 * rough(x / 92, z / 92, 3531) + 0.15 * rough(x / 25, z / 25, 3532) + 0.06 * rough(x / 7.5, z / 7.5, 3533) + 0.02 * noise(x / 2.6, z / 2.6, 3534);
    const fr = u - Math.floor(u), w = 0.07 + 0.05 * noise(x / 150 + 3.1, z / 150, 3535);
    return y + STRATUM * k * (0.3 * fr + 0.7 * smooth(0.5 - w, 0.5 + w, fr) - fr);
  }
  /** How strongly the bands show at a place. */
  const banded = (x, z, m) => smooth(0.07, 0.34, m) * smooth(-0.12, 0.5, 1.4 * fbm(x / 520, z / 520, 2, 3541) + 0.12 * m);

  /** A caldera: what its cone and the bowl inside it do to the land. `s`: distance outside the lake's shore; `dOut`: from the line of its outlet. */
  function caldera(c, x, z, s, dOut, y, fade) {
    const notch = 1 - smooth(12, 46, dOut);
    const H = c.rimH * (0.78 + 0.3 * noise(x / 130, z / 130, 3551) + 0.16 * noise(x / 46, z / 46, 3552)) * (1 - 0.72 * notch);
    const D = c.rimD * (1 + 0.28 * noise(x / 95, z / 95, 3553)), t = s / D;
    if (t < 1) {
      const u = Math.max(t, 0), wall = u * u * (2.6 - 1.6 * u);
      const inner = c.level + 0.9 + H * wall;
      return lerp(inner, smax(y, inner, 14), smooth(0.65, 1, t));
    }
    return smax(y, c.level + 0.9 + H - (s - D) * 0.6 - fade, 22);
  }

  return { form, rock, mount, floorOf, flanks, strata, banded, caldera, way };
}
