// The island's caves as things to be in: what is underfoot in one, what a body or an eye must keep clear of, where the
// land is left open for its mouth, and how much of the day reaches a spot. Laid out by caveSites.js, drawn by
// render/caveView.js. No three.js.
//
// The rule all of it follows: go by what is drawn. Feet stand on the triangles of the cave itself, bodies and eyes are
// kept off those same triangles, and the land is left out by one rule (cutAt) which the ground's shader copies word for
// word. In the RPG, where this comes from, every hole one could see through the world by was two of those disagreeing.
//
// A piece also brings a coarse picture of its air from Blender, column by column every half metre: up to two runs, floor
// and roof (cm, in the piece's own frame). That says whether a spot is in the cave at all, and shapes the land's opening.
import { CELL, DIR, LEVEL, inMouth, turn } from './caveSites.js';

export const NONE = -32768, OPEN_BELOW = -32767, OPEN_ABOVE = 32767;       // in the runs: no air; the land decides; the sky
export const STEP = 0.55;               // m up that is a step, not a wall
const BIN = 0.5;                        // m: the triangles are sorted into columns so wide
const FAR = 1e9;

/** A mesh's triangles sorted by the column they stand in, and each one's normal (out of the rock, into the air). */
function sortMesh(m) {
  const { pos, idx } = m, T = idx.length / 3;
  let x0 = FAR, z0 = FAR, x1 = -FAR, z1 = -FAR, y0 = FAR, y1 = -FAR;
  for (let i = 0; i < pos.length; i += 3) { x0 = Math.min(x0, pos[i]); x1 = Math.max(x1, pos[i]); y0 = Math.min(y0, pos[i + 1]); y1 = Math.max(y1, pos[i + 1]); z0 = Math.min(z0, pos[i + 2]); z1 = Math.max(z1, pos[i + 2]); }
  const nx = Math.floor((x1 - x0) / BIN) + 1, nz = Math.floor((z1 - z0) / BIN) + 1, count = new Uint32Array(nx * nz + 1), face = new Float32Array(T * 3), lo = new Float32Array(T), hi = new Float32Array(T);
  const over = (t, fn) => {
    const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
    const i0 = Math.floor((Math.min(pos[a], pos[b], pos[c]) - x0) / BIN), i1 = Math.floor((Math.max(pos[a], pos[b], pos[c]) - x0) / BIN);
    const j0 = Math.floor((Math.min(pos[a + 2], pos[b + 2], pos[c + 2]) - z0) / BIN), j1 = Math.floor((Math.max(pos[a + 2], pos[b + 2], pos[c + 2]) - z0) / BIN);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) fn(i * nz + j);
  };
  for (let t = 0; t < T; t++) {
    over(t, (k) => count[k + 1]++);
    const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const X = uy * vz - uz * vy, Y = uz * vx - ux * vz, Z = ux * vy - uy * vx, l = Math.sqrt(X * X + Y * Y + Z * Z) || 1;
    face[t * 3] = X / l; face[t * 3 + 1] = Y / l; face[t * 3 + 2] = Z / l;
    lo[t] = Math.min(pos[a + 1], pos[b + 1], pos[c + 1]); hi[t] = Math.max(pos[a + 1], pos[b + 1], pos[c + 1]);
  }
  for (let k = 0; k < nx * nz; k++) count[k + 1] += count[k];
  const at = count.slice(), list = new Uint32Array(count[nx * nz]);
  for (let t = 0; t < T; t++) over(t, (k) => { list[at[k]++] = t; });
  return { x0, z0, x1, z1, y0, y1, nx, nz, start: count, list, face, lo, hi };
}

/**
 * Is the land left out here? (u, h, v): a spot of the land in a mouth's own frame; w: that mouth's walk grid. It is, where
 * it runs through the tunnel's air, by any of the nine columns round about (they are half a metre apart, and the arch's
 * walls are steep): between the tunnel's own floor (near 0: not a shelf under an overhang out on the rock's flank) and
 * rock overhead. From the face on in, only: before it the land never stands higher than the floor (caveSites.js sees to
 * that), and it's what shuts the gaps beside the sill. The ground's shader does the same sum (render/terrainMaterial.js): keep them in step.
 */
export function cutAt(w, u, h, v) {
  if (Math.abs(v) >= 4.2 || u < FACE) return false;
  const ix = Math.floor((u - w.x0) / w.step + 0.5), iz = Math.floor((v - w.z0) / w.step + 0.5), low = u < SILL ? 0.03 : -0.35;
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
    if (ix + a < 0 || iz + b < 0 || ix + a >= w.nx || iz + b >= w.nz) continue;
    for (let r = 0; r < 4; r += 2) {
      const o = ((ix + a) * w.nz + iz + b) * 4 + r, f = w.grid[o], t = w.grid[o + 1];
      if (f === NONE || Math.abs(f) >= 80 || h * 100 <= f + low * 100) continue;
      // open to the sky: only straight overhead
      if (t === OPEN_ABOVE ? !a && !b : h * 100 < t + 10) return true;
    }
  }
  return false;
}
export const FACE = -5.1, SILL = -4.4;       // m along a mouth, from the middle of its piece

export class Caves {
  /** kit: caveKit.js; plan: [{ site, lay }] (caveSites.js); ground: world/ground.js. */
  constructor(kit, plan, ground) {
    this.kit = kit; this.ground = ground;
    this.sorted = new Map();            // a piece's mesh → its triangles by column, once needed
    this.all = plan.map(({ site, lay }) => this.index(site, lay));
    this.q = { d: Infinity, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0 };
  }

  /** Each piece where it stands, and which of them reach each 2 m square of the cave's own frame. */
  index(site, lay) {
    const pieces = [], cols = new Map(), joints = [];
    lay.pieces.forEach((p, n) => {
      if (p.cap) {
        const [i, l, k, d] = p.cap, D = DIR[d];           // fallen rock in an opening
        pieces.push({ kit: this.kit.get(n % 2 ? 'cap1' : 'cap0'), cap: true, rot: 'ESWN'.indexOf(d), x: i * CELL + (D[0] * CELL) / 2, y: l * LEVEL, z: k * CELL + (D[1] * CELL) / 2, depth: 9 });
        joints.push({ x: i * CELL + D[0] * (CELL / 2), y: l * LEVEL, z: k * CELL + D[1] * (CELL / 2), rot: 'ESWN'.indexOf(d), cap: true });
      } else {
        const e = { kit: this.kit.get(p.name), cap: false, rot: p.rot, x: p.i * CELL, y: p.l * LEVEL, z: p.k * CELL, depth: p.depth };
        pieces.push(e);
        for (const [a, l, b, d] of e.kit.portals) {
          const [u, v] = turn(p.rot, a, b), [dx, dz] = turn(p.rot, ...DIR[d]);
          joints.push({ x: (u + p.i) * CELL + (dx * CELL) / 2, y: (l + p.l) * LEVEL, z: (v + p.k) * CELL + (dz * CELL) / 2, rot: dx === 1 ? 0 : dz === 1 ? 1 : dx === -1 ? 2 : 3, cap: false });
        }
      }
    });
    let R = 0;
    for (const e of pieces) {
      const [lo, hi] = e.kit.box, pts = [[lo[0], lo[2]], [hi[0], lo[2]], [lo[0], hi[2]], [hi[0], hi[2]]].map(([a, b]) => { const [u, v] = turn(e.rot, a, b); return [u + e.x, v + e.z]; });
      const xs = pts.map((q) => q[0]), zs = pts.map((q) => q[1]);
      for (const [x, z] of pts) R = Math.max(R, Math.hypot(x, z));
      for (let i = Math.floor((Math.min(...xs) - 0.6) / 2); i <= Math.floor((Math.max(...xs) + 0.6) / 2); i++) for (let j = Math.floor((Math.min(...zs) - 0.6) / 2); j <= Math.floor((Math.max(...zs) + 0.6) / 2); j++) {
        const k = i * 4096 + j;
        if (!cols.has(k)) cols.set(k, []);
        cols.get(k).push(e);
      }
    }
    // an opening where two pieces meet is both of theirs: one joint
    const seen = new Map();
    for (const j of joints) { const k = `${j.x},${j.y},${j.z}`, was = seen.get(k); if (!was) seen.set(k, j); else if (j.cap) seen.set(k, j); }
    return { id: site.id, site, lay, pieces, cols, joints: [...seen.values()], R: R + 1 };
  }

  sort(piece) { let s = this.sorted.get(piece); if (!s) this.sorted.set(piece, (s = sortMesh(piece.mesh))); return s; }

  /** The caves whose ground plan holds (x, z), with that spot in the cave's own frame and the pieces about it. */
  *within(x, z) {
    for (const c of this.all) {
      const L = c.lay, dx = x - L.ox, dz = z - L.oz;
      if (dx * dx + dz * dz > c.R * c.R) continue;
      const cx = dx * L.cos - dz * L.sin, cz = dx * L.sin + dz * L.cos, near = c.cols.get(Math.floor(cx / 2) * 4096 + Math.floor(cz / 2));
      if (near) yield { c, cx, cz, near };
    }
  }

  /** The cave whose mouth is nearest (x, z), within r m. */
  nearby(x, z, r) {
    let best = null, most = r;
    for (const c of this.all) { const d = Math.hypot(x - c.lay.ox, z - c.lay.oz) ; if (d < most) { most = d; best = c; } }
    return best;
  }

  /** Is (x, z) well away from every cave? The quick answer nearly everywhere. */
  clearOf(x, z) { for (const _ of this.within(x, z)) return false; return true; }

  /** The runs of air in a piece about a spot of the cave's frame: fn(floor, roof) (m, above the cave's own zero; ∓Infinity: open), `round` columns round it too. */
  runs(e, cx, cz, fn, round = 0) {
    const w = e.kit.walk;
    if (!w) return false;
    const [u, v] = turn((4 - e.rot) % 4, cx - e.x, cz - e.z), ix = Math.round((u - w.x0) / w.step), iz = Math.round((v - w.z0) / w.step);
    for (let a = -round; a <= round; a++) for (let b = -round; b <= round; b++) {
      if (ix + a < 0 || iz + b < 0 || ix + a >= w.nx || iz + b >= w.nz) continue;
      const o = ((ix + a) * w.nz + iz + b) * 4;
      for (let r = 0; r < 4; r += 2) {
        const f = w.grid[o + r], t = w.grid[o + r + 1];
        if (f !== NONE && fn(f === OPEN_BELOW ? -Infinity : e.y + f / 100, t === OPEN_ABOVE ? Infinity : e.y + t / 100)) return true;
      }
    }
    return false;
  }

  /** The cave whose rock is overhead for someone with their feet at (x, y, z): { c, e: the piece, day: 0 dark .. 1 }, or null.
   *  (Half a metre round about counts: right by a wall, the nearest column may be the wall's.) */
  under(x, y, z) {
    for (const { c, cx, cz, near } of this.within(x, z)) {
      const h = y - c.lay.oy;
      for (const round of [0, 1]) for (const e of near) {
        if (e.cap || h < e.y + e.kit.box[0][1] - 0.6 || h > e.y + e.kit.box[1][1]) continue;
        if (this.runs(e, cx, cz, (f, t) => t < Infinity && h > f - 0.7 && h < t - 0.25, round)) return { c, e, day: this.dayOf(e, cx, cz) };
      }
      // the runs hold two floors at most, and a great hall can have a ledge between them: deep under the land it's the cave all the same
      if (this.ground.height(x, z) > y + 2.5) {
        const e = near.find((e) => !e.cap && h > e.y + e.kit.box[0][1] - 0.6 && h < e.y + e.kit.box[1][1]);
        if (e) return { c, e, day: this.dayOf(e, cx, cz) };
      }
    }
    return null;
  }

  /** How high the water of a cave stands at (x, z), if its rock dips below that there; or null. Each pool and lake lies in one
   *  piece, level, in a basin of its own. */
  water(x, z) {
    for (const { c, cx, cz, near } of this.within(x, z)) for (const e of near) if (e.kit.water !== undefined && !e.cap && holds(e, cx, cz)) return c.lay.oy + e.y + e.kit.water;
    return null;
  }

  /** How much of the day reaches a spot of a piece: a mouth grades from the open air to dark; past it, none. (The shaders do the
   *  same: render/caveView.js.) */
  dayOf(e, cx, cz) {
    if (e.kit.kind !== 'mouth') return 0;
    const [u] = turn((4 - e.rot) % 4, cx - e.x, cz - e.z), t = Math.min(Math.max((3.5 - u) / 9.5, 0), 1);
    return t * t;
  }

  /** Is (x, z) in, over or just before a cave's mouth? Nothing is built or parked there. */
  mouthAt(x, z) { return inMouth(this.all.map((c) => c.site), x, z); }

  /** The outcrops as things in the way of wheels, and of whoever is too big to go in (game/solids.js): a box round each, its opening too. */
  walls() {
    return (this.boxes ??= this.all.map((c) => {
      const { lay: L, site } = c, { pos } = c.pieces[0].kit.mesh;
      let u0 = 9, u1 = -9, wide = 0;
      for (let i = 0; i < pos.length; i += 3) if (pos[i + 1] > 0.5 && pos[i + 1] < 3) { u0 = Math.min(u0, pos[i]); u1 = Math.max(u1, pos[i]); wide = Math.max(wide, Math.abs(pos[i + 2])); }
      const mid = (u0 + u1) / 2, hl = (u1 - u0) / 2, hw = wide;
      return { x: L.ox + mid * L.cos, z: L.oz - mid * L.sin, r: Math.hypot(hw, hl), rot: Math.atan2(site.ux, site.uz), hw, hl, big: true };
    }));
  }

  /** Is the land left out at this spot of it, for a mouth? */
  cut(x, y, z) {
    for (const c of this.all) {
      const L = c.lay, dx = x - L.ox, dz = z - L.oz;
      if (dx * dx + dz * dz > 200) continue;
      if (cutAt(c.pieces[0].kit.walk, dx * L.cos - dz * L.sin, y - L.oy, dx * L.sin + dz * L.cos)) return true;
    }
    return false;
  }

  /** The rock of the caves up and down from (x, z): fn(height, up: does it face up) for every face of it there. */
  column(x, z, fn, lo = -FAR, hi = FAR) {
    for (const { c, cx, cz, near } of this.within(x, z)) for (const e of near) {
      const S = this.sort(e.kit), { pos, idx } = e.kit.mesh, base = c.lay.oy + e.y, [u, v] = turn((4 - e.rot) % 4, cx - e.x, cz - e.z);
      const i = Math.floor((u - S.x0) / BIN), j = Math.floor((v - S.z0) / BIN);
      if (i < 0 || j < 0 || i >= S.nx || j >= S.nz) continue;
      const k = i * S.nz + j;
      for (let q = S.start[k]; q < S.start[k + 1]; q++) {
        const t = S.list[q];
        if (Math.abs(S.face[t * 3 + 1]) < 0.02 || base + S.lo[t] > hi || base + S.hi[t] < lo) continue;
        const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, d = idx[t * 3 + 2] * 3;
        const ax = pos[a] - u, az = pos[a + 2] - v, bx = pos[b] - u, bz = pos[b + 2] - v, dx = pos[d] - u, dz = pos[d + 2] - v;
        const A = bx * dz - bz * dx, B = dx * az - dz * ax, C = ax * bz - az * bx, sum = A + B + C;
        if (Math.abs(sum) < 1e-12 || A / sum < -1e-4 || B / sum < -1e-4 || C / sum < -1e-4) continue;
        const h = base + (A * pos[a + 1] + B * pos[b + 1] + C * pos[d + 1]) / sum;
        if (h >= lo && h <= hi) fn(h, S.face[t * 3 + 1] > 0);
      }
    }
  }

  /** The highest rock to stand on (a cave's floor, or the top of the outcrop at its mouth) at (x, z), no higher than `most`; or null. */
  floor(x, z, most) {
    let best = null;
    this.column(x, z, (h, up) => { if (up && (best === null || h > best)) best = h; }, -FAR, most);
    return best;
  }

  /** How high the roof is over (x, y, z); Infinity: open sky. */
  roof(x, y, z) {
    let best = Infinity;
    this.column(x, z, (h, up) => { if (!up && h < best) best = h; }, y);
    return best;
  }

  /** Is (x, y, z) in solid rock? Going up out of rock, one comes to a face that faces up; out of air, to a roof, or to nothing. */
  solid(x, y, z) {
    let first = FAR, is = false;
    this.column(x, z, (h, up) => { if (h < first) { first = h; is = up; } }, y);
    return is;
  }

  /** Is (x, y, z) in the air of a cave: rock overhead, and not in it? */
  airy(x, y, z) {
    let first = FAR, is = false;
    this.column(x, z, (h, up) => { if (h < first) { first = h; is = !up; } }, y);
    return is;
  }

  /** Is there a good thickness of rock (0.8 m) somewhere between two points of a cave, the last `spare` meters aside? */
  parted(a, b, spare = 0) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, far = Math.hypot(dx, dy, dz), n = Math.ceil(far / 0.4);
    for (let i = 1, rock = 0; i < n - spare / 0.4; i++) {
      const t = i / n;
      rock = this.airy(a.x + dx * t, a.y + dy * t, a.z + dz * t) ? 0 : rock + 1;
      if (rock > 2) return true;
    }
    return false;
  }

  /** Is someone with their feet at (x, y, z) in a cave, past the land: the land over their head, or left out about them?
   *  The one way from above the land to under it is through a mouth's opening. */
  inside(x, y, z, under = this.under(x, y, z)) {
    if (!under) return false;
    const land = this.ground.height(x, z);
    return land > y + 1 || this.cut(x, land, z);
  }

  /** How high the ground is at (x, z) for someone whose feet are at y, and who is in a cave or not (`inside`, where they come
   *  from): a cave's floor, the outcrop at its mouth, or the land where it hasn't been left out. */
  footing(x, z, y, inside) {
    const land = this.ground.height(x, z);
    if (this.clearOf(x, z)) return land;
    const f = this.floor(x, z, y + STEP), open = this.cut(x, land, z);
    if (open || (inside && land > y + STEP)) return f ?? (inside ? y : land);
    return Math.max(land, f ?? -Infinity);
  }

  /** May one step from feet at y to `to`, at (x, z)? Not into rock, as where the land runs on into the outcrop. */
  allows(x, z, y, to) { return this.clearOf(x, z) || !this.solid(x, to + 0.9, z); }

  /** The nearest rock of any cave to a point, no further than r: { d (Infinity: none), x, y, z, nx, ny, nz: its face, out of the rock }. */
  nearest(x, y, z, r, out = this.q) {
    out.d = Infinity;
    for (const { c, cx, cz, near } of this.within(x, z)) for (const e of near) {
      const L = c.lay, S = this.sort(e.kit), { pos, idx } = e.kit.mesh, [u, v] = turn((4 - e.rot) % 4, cx - e.x, cz - e.z), h = y - L.oy - e.y;
      if (h < S.y0 - r || h > S.y1 + r) continue;
      const i0 = Math.max(Math.floor((u - r - S.x0) / BIN), 0), i1 = Math.min(Math.floor((u + r - S.x0) / BIN), S.nx - 1), j0 = Math.max(Math.floor((v - r - S.z0) / BIN), 0), j1 = Math.min(Math.floor((v + r - S.z0) / BIN), S.nz - 1);
      let hit = -1, X = 0, Y = 0, Z = 0, full = 0;
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (let k = i * S.nz + j, q = S.start[k]; q < S.start[k + 1]; q++) {
        const t = S.list[q];
        if (S.lo[t] > h + r || S.hi[t] < h - r) continue;
        const a = idx[t * 3] * 3, f = t * 3;
        const off = (u - pos[a]) * S.face[f] + (h - pos[a + 1]) * S.face[f + 1] + (v - pos[a + 2]) * S.face[f + 2];
        if (Math.abs(off) > Math.min(r, out.d + 1e-5)) continue;                       // its plane is further off than that
        closest(u, h, v, pos, a, idx[t * 3 + 1] * 3, idx[t * 3 + 2] * 3);
        const d = Math.sqrt((u - P[0]) ** 2 + (h - P[1]) ** 2 + (v - P[2]) ** 2);
        // (nearest along an edge or at a corner, all that meet there are as near: the one most squarely faced says which side we're on)
        if (d <= r && (d < out.d - 1e-5 || (hit >= 0 && d < out.d + 1e-5 && Math.abs(off) > full))) { out.d = Math.min(d, out.d); full = Math.abs(off); hit = t; X = P[0]; Y = P[1]; Z = P[2]; }
      }
      if (hit < 0) continue;
      const world = (a, b) => { const [p, q] = turn(e.rot, a, b); return [p, q]; };
      let [p, q] = world(X, Z);
      p += e.x; q += e.z;
      out.x = L.ox + p * L.cos + q * L.sin; out.y = L.oy + e.y + Y; out.z = L.oz - p * L.sin + q * L.cos;
      [p, q] = world(S.face[hit * 3], S.face[hit * 3 + 2]);
      out.nx = p * L.cos + q * L.sin; out.ny = S.face[hit * 3 + 1]; out.nz = -p * L.sin + q * L.cos;
    }
    return out;
  }

  /** Keep a point `r` clear of the caves' rock, on its air side: moves p, and says whether it had to. */
  keepOff(p, r) {
    let moved = false;
    for (let n = 0; n < 6; n++) {
      const q = this.nearest(p.x, p.y, p.z, r + 0.35);
      if (q.d === Infinity) break;
      let dx = p.x - q.x, dy = p.y - q.y, dz = p.z - q.z;
      const front = dx * q.nx + dy * q.ny + dz * q.nz > -0.25 * q.d;
      if (front && q.d >= r - 1e-3) break;
      if (!front || q.d < 1e-4) { dx = q.nx; dy = q.ny; dz = q.nz; }             // come through it: back out the way it faces
      const k = r / (Math.hypot(dx, dy, dz) || 1);
      p.x = q.x + dx * k; p.y = q.y + dy * k; p.z = q.z + dz * k;
      moved = true;
    }
    return moved;
  }

  /** Keep a walker's body, feet at y, out of the rock: moves p.x and p.z only, and says whether it had to. What is lower
   *  than a step, or as good as level, doesn't stop anyone. */
  push(p, y) {
    if (this.clearOf(p.x, p.z)) return false;
    let hit = false;
    for (let n = 0; n < 4; n++) {
      let again = false;
      for (const [up, r] of BODY) {
        const q = this.nearest(p.x, y + up, p.z, r + 0.3);
        if (q.d === Infinity) continue;
        let dx = p.x - q.x, dz = p.z - q.z;
        const dy = y + up - q.y, front = dx * q.nx + dy * q.ny + dz * q.nz > -0.25 * q.d;
        if (front && q.d >= r - 1e-3) continue;
        const steep = Math.hypot(q.nx, q.nz);
        if (steep < 0.6) continue;                                                 // a floor or a roof
        const flat = Math.hypot(dx, dz);
        if (!front || flat < 1e-4) { dx = q.nx / steep; dz = q.nz / steep; } else { dx /= flat; dz /= flat; }
        const go = front ? Math.sqrt(Math.max(r * r - dy * dy, 0)) - flat : r + flat;
        if (go < 1e-3) continue;
        p.x += dx * go; p.z += dz * go;
        again = hit = true;
      }
      if (!again) break;
    }
    return hit;
  }
}

/** Is a spot of the cave's frame over one of a piece's own cells? */
function holds(e, cx, cz) {
  const [u, v] = turn((4 - e.rot) % 4, cx - e.x, cz - e.z), i = Math.round(u / CELL), k = Math.round(v / CELL);
  return e.kit.cells.some(([a, , b]) => a === i && b === k);
}

const BODY = [[0.7, 0.3], [1.1, 0.42], [1.55, 0.45]];       // m up from the feet, and how wide there

const P = [0, 0, 0];
/** The point of triangle a b c (offsets into pos) nearest (x, y, z), into P (Ericson, Real-Time Collision Detection, 5.1.5). */
function closest(x, y, z, pos, a, b, c) {
  const ax = pos[a], ay = pos[a + 1], az = pos[a + 2], bx = pos[b] - ax, by = pos[b + 1] - ay, bz = pos[b + 2] - az, cx = pos[c] - ax, cy = pos[c + 1] - ay, cz = pos[c + 2] - az;
  const px = x - ax, py = y - ay, pz = z - az;
  const set = (s, t) => { P[0] = ax + bx * s + cx * t; P[1] = ay + by * s + cy * t; P[2] = az + bz * s + cz * t; };
  const d1 = bx * px + by * py + bz * pz, d2 = cx * px + cy * py + cz * pz;
  if (d1 <= 0 && d2 <= 0) return set(0, 0);
  const qx = px - bx, qy = py - by, qz = pz - bz, d3 = bx * qx + by * qy + bz * qz, d4 = cx * qx + cy * qy + cz * qz;
  if (d3 >= 0 && d4 <= d3) return set(1, 0);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return set(d1 / (d1 - d3), 0);
  const rx = px - cx, ry = py - cy, rz = pz - cz, d5 = bx * rx + by * ry + bz * rz, d6 = cx * rx + cy * ry + cz * rz;
  if (d6 >= 0 && d5 <= d6) return set(0, 1);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return set(0, d2 / (d2 - d6));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + (d5 - d6)); return set(1 - w, w); }
  const den = 1 / (va + vb + vc);
  set(vb * den, vc * den);
}
