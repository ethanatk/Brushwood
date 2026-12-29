// How birds fly, and all else that those of the island have in common: the eagles (eagles.js), the ravens (ravens.js), the gulls (gulls.js), the loons and the ducks (waterbirds.js) and the rest.
//
// A flight is planned whole before it's begun: a curve over the ground (two turns and a straight between them), a height all
// along it that clears the land and the trees, and a speed. It ends just where, which way and how fast the next thing it does
// begins: so taking off, landing and the like (clips made in Blender, which move by themselves) join up with it.
//
// Only birds within reach of a player exist, each kind by its homes, which come from the seed. The host's game moves them, and
// tells everyone else where they are (net.js). x, y, z is the middle of the trunk; they face (-sin yaw, -cos yaw), as players do.
import { TREE_CELL, DEAD, treeAt } from '../world/trees.js';

export const clamp = (x, a = 0, b = 1) => Math.min(Math.max(x, a), b);
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const turnTo = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const TAU = Math.PI * 2, mod = (a) => ((a % TAU) + TAU) % TAU;

/** One end of a clip that moves by itself, path(t) being [m ahead, m up] at t s: { a, u: where, v: m/s along, slope }. */
export function endOf(path, long, last) {
  const h = 0.01, t = last ? long : 0, [a0, u0] = path(last ? t - h : t), [a1, u1] = path(last ? t : t + h);
  return { a: last ? a1 : a0, u: last ? u1 : u0, v: (a1 - a0) / h, slope: (u1 - u0) / (a1 - a0) };
}

// ---------------------------------------------------------------- the way over the ground
// headings here are angles on the map, (cos h, sin h) being (x, z)
export const heading = (yaw) => Math.atan2(-Math.cos(yaw), -Math.sin(yaw)), yawOf = (h) => Math.atan2(-Math.cos(h), -Math.sin(h));

/** The ways from one place and heading to another with no turn tighter than r (Dubins' curves), shortest first: { L, parts: [[turn, m], …] }, turn being 1/m. */
export function curves(a, b, r) {
  const dx = b.x - a.x, dz = b.z - a.z, D = Math.hypot(dx, dz) / r, th = Math.atan2(dz, dx), p = mod(a.h - th), q = mod(b.h - th), out = [];
  const sa = Math.sin(p), sb = Math.sin(q), ca = Math.cos(p), cb = Math.cos(q), cab = Math.cos(p - q);
  const put = (t, s, u, one, two) => out.push({ L: (t + s + u) * r, parts: [[one / r, t * r], [0, s * r], [two / r, u * r]] });
  let s2 = 2 + D * D - 2 * cab + 2 * D * (sa - sb);
  if (s2 >= 0) { const m = Math.atan2(cb - ca, D + sa - sb); put(mod(m - p), Math.sqrt(s2), mod(q - m), 1, 1); }
  s2 = 2 + D * D - 2 * cab + 2 * D * (sb - sa);
  if (s2 >= 0) { const m = Math.atan2(ca - cb, D - sa + sb); put(mod(p - m), Math.sqrt(s2), mod(m - q), -1, -1); }
  s2 = D * D - 2 + 2 * cab + 2 * D * (sa + sb);
  if (s2 >= 0) { const s = Math.sqrt(s2), m = Math.atan2(-ca - cb, D + sa + sb) - Math.atan2(-2, s); put(mod(m - p), s, mod(m - q), 1, -1); }
  s2 = D * D - 2 + 2 * cab - 2 * D * (sa + sb);
  if (s2 >= 0) { const s = Math.sqrt(s2), m = Math.atan2(ca + cb, D - sa - sb) - Math.atan2(2, s); put(mod(p - m), s, mod(q - m), -1, 1); }
  return out.sort((u, v) => u.L - v.L);
}
/** Where it is s m along one, from a: { x, z, h, turn }. */
export function along(a, parts, s) {
  let { x, z, h } = a, turn = 0;
  for (let i = 0; i < parts.length; i++) {
    const [k, L] = parts[i], m = i === parts.length - 1 ? s : Math.min(s, L);
    if (m > 0) {
      turn = k;
      if (k) { const n = h + k * m; x += (Math.sin(n) - Math.sin(h)) / k; z += (Math.cos(h) - Math.cos(n)) / k; h = n; } else { x += Math.cos(h) * m; z += Math.sin(h) * m; }
    }
    s -= L;
    if (s <= 0) break;
  }
  return { x, z, h, turn };
}

// ---------------------------------------------------------------- trees they sit in
// where in each one stands: [x, y, z] in the tree's own metres, and how wide and tall it is
const FIRS = { 0: { at: [0, 23.72, 0], wide: 5.2, high: 24.3 }, 1: { at: [0, 14.74, 0], wide: 4, high: 15.3 } };
const SNAG_TOPS = [[0.27, 9.77, 0.06], [-0.33, 5.88, 0], [0.69, 8.11, 0.12]];
const SHAPE = { 0: FIRS[0], 1: FIRS[1], 2: { wide: 6.8, high: 14.1 }, 3: { wide: 1.2, high: 9.9 } };
export function topOf(t) {
  const [x, y, z] = t.kind === DEAD ? SNAG_TOPS[t.look] : FIRS[t.kind].at, c = Math.cos(t.rot), s = Math.sin(t.rot), k = t.scale;
  return { x: t.x + (x * c + z * s) * k, y: t.y + y * k, z: t.z + (z * c - x * s) * k };
}

/** What there is to run into: tree(a, b), looked up once each; clear() and lines(), below. */
export function air(isl) {
  const seen = new Map(), tree = (a, b) => { const k = `${a},${b}`; let t = seen.get(k); if (t === undefined) seen.set(k, (t = treeAt(isl, a, b))); return t; };
  /** Is the air clear from (x, y, z), along heading h (from m m on, to n), at y + rise(m)? own: the tree it's in, which is no hindrance. */
  const clear = (x, y, z, h, n, rise, own = null) => {
    for (let m = 3; m <= n; m += 5) {
      const px = x + Math.cos(h) * m, pz = z + Math.sin(h) * m, py = y + rise(m), c = Math.floor(px / TREE_CELL), d = Math.floor(pz / TREE_CELL);
      if (isl.height(px, pz) > py - 0.8 && m > 8) return false;
      for (let a = c - 1; a <= c + 1; a++) for (let b = d - 1; b <= d + 1; b++) {
        const t = tree(a, b);
        if (!t || (own && t.x === own.x && t.z === own.z)) continue;
        const f = SHAPE[t.kind], over = t.y + f.high * t.scale + 0.4 - py, off = Math.hypot(t.x - x, t.z - z);
        if (over > 0 && off > 0.8 && Math.hypot(t.x - px, t.z - pz) < f.wide * t.scale * Math.min(1, over / (f.high * t.scale * 0.8)) + 1.1) return false;
      }
    }
    return true;
  };
  /** Which ways one can come to a perch and leave it again, straight on: headings. small: for birds that climb, and come down, more steeply than an eagle. */
  const lines = (x, y, z, flat, small = false) => {
    const many = small ? 12 : 16, far = small ? 42 : 55, up = small ? (m) => (m < 5 ? 0.24 * m : 1.2 + 0.32 * (m - 5)) : (m) => (m < 7 ? 0.12 * m : 0.84 + 0.17 * (m - 7));
    const down = small ? (flat ? (m) => 0.4 + 0.3 * m : (m) => (m < 9 ? -0.6 : 0.25 * (m - 9) - 0.6)) : flat ? (m) => 0.4 + 0.16 * m : (m) => (m < 14 ? -1.1 : 0.12 * (m - 14) - 1.1);
    const out = [];
    for (let k = 0; k < many; k++) {
      const h = (k / many) * TAU;
      if (small && flat && [-4.2, -2.6, -1.6, -0.8, 0.8, 1.6, 2.8, 4.2].some((m) => isl.height(x + Math.cos(h) * m, z + Math.sin(h) * m) > y + 0.04 + 0.11 * Math.abs(m))) continue;      // no bank right before it, nor behind
      if (clear(x, y, z, h, far, up) && clear(x, y, z, h + Math.PI, far, down)) out.push(h);
    }
    return out;
  };
  return { tree, clear, lines };
}

export class Flyers {
  /** K: what sets this kind apart (see eagles.js, by its class). people(): everyone, [{ id, x, y, z, mode }] · hour(): the time of day · dark(), rough(): is it night, is the
   *  weather bad? · fair(): 0..1, how good the air is for soaring · wind(): [x, z] m/s · standing(id): is that dead tree still up? · beast(): the brown bear, for those that mind him, or null (bears.js) */
  constructor(K, { island, net, people, beast = () => null, hour = () => 12, dark = () => false, rough = () => false, fair = () => 1, wind = () => [0, 0], standing = () => true, rand = Math.random, clock = () => performance.now() }) {
    Object.assign(this, { K, island, net, people, beast, hour, dark, rough, fair, wind, standing, rand, clock });
    this.homes = new Map();             // 'i,j' → that square's home, or null
    this.flocks = new Map();            // 'i,j' → { home, birds } those about
    this.tracks = new Map();            // when joined: id → { kind, track }
    this.told = new Map(); this.tellAll = 0; this.toldAll = -1e9;
    this.pace = new Map();              // who → how they're moving
    this.t = 0; this.lookIn = 0; this.stepped = -1e9; this.seeking = null;
  }

  // ------------------------------------------------------------ their homes
  /** The one in square (i, j), or null: { key, x, z, birds, … }, as seek() finds it, a little at a time. Always the same. */
  home(i, j) {
    const key = `${i},${j}`;
    if (!this.homes.has(key)) { const g = this.seek(i, j); let r; do r = g.next(); while (!r.done); this.homes.set(key, r.value); }
    return this.homes.get(key);
  }

  /** Every home within r m of (x, z), nearest first: [{ home, at, d }]. */
  homesNear(x, z, r) {
    const out = [];
    for (let i = Math.floor((x - r) / this.K.CELL); i <= Math.floor((x + r) / this.K.CELL); i++) for (let j = Math.floor((z - r) / this.K.CELL); j <= Math.floor((z + r) / this.K.CELL); j++) {
      const home = this.home(i, j), d = home ? Math.hypot(home.x - x, home.z - z) : Infinity;
      if (d <= r) out.push({ home, at: home, d });
    }
    return out.sort((a, b) => a.d - b.d);
  }

  // ------------------------------------------------------------ as time goes
  /** While joined or alone, a few times a second (main.js). deciding: are we the ones who move them? */
  update(dt, day, deciding) {
    if (deciding && this.clock() - this.stepped > 250) for (let n = Math.ceil(dt / 0.1), k = n; k > 0; k--) this.step(dt / n, false);       // the host's tab is in the background
  }

  /** Host, or alone: dt s of their lives. */
  step(dt, drawn = true) {
    if (drawn) this.stepped = this.clock();
    if (dt <= 0) return;
    this.t += dt;
    const all = this.people();
    this.near = all.filter((p) => p.mode !== 'fly' && p.mode !== 'cave');
    const bear = this.beast();
    if (bear) this.near.push(bear);
    for (const p of this.near) {
      const w = this.pace.get(p.id), k = 1 - Math.exp(-dt * 5);
      if (!w || Math.hypot(p.x - w.x, p.z - w.z) > 60 * dt + 2) { this.pace.set(p.id, { x: p.x, z: p.z, vx: 0, vz: 0, v: 0 }); continue; }
      w.vx += ((p.x - w.x) / dt - w.vx) * k; w.vz += ((p.z - w.z) / dt - w.vz) * k; w.x = p.x; w.z = p.z; w.v = Math.hypot(w.vx, w.vz);
    }
    this.gather(all, dt);
    this.bad = this.rough(); this.night = this.dark();
    for (const f of this.flocks.values()) for (const d of f.birds) this.live(d, f, dt);
  }

  /** Hours have gone by at once (everyone slept): they're wherever that finds them. */
  passed() { this.flocks.clear(); this.lookIn = 0; }

  /** Those near enough to someone come to be, and those too far off cease. */
  gather(all, dt) {
    if (this.seeking) {                                                          // a square being looked over: a little each time
      const until = performance.now() + 1.2, S = this.seeking;
      let r;
      do r = S.g.next(); while (!r.done && performance.now() < until);
      if (r.done) { this.homes.set(S.key, r.value); this.seeking = null; }
    }
    if ((this.lookIn -= dt) > 0) return;
    this.lookIn = 0.25;
    for (const p of all) for (let i = Math.floor((p.x - this.K.WAKE) / this.K.CELL); i <= Math.floor((p.x + this.K.WAKE) / this.K.CELL); i++) for (let j = Math.floor((p.z - this.K.WAKE) / this.K.CELL); j <= Math.floor((p.z + this.K.WAKE) / this.K.CELL); j++) {
      const key = `${i},${j}`;
      if (this.flocks.has(key)) continue;
      if (!this.homes.has(key)) { this.seeking ??= { key, g: this.seek(i, j) }; continue; }
      const home = this.homes.get(key);
      if (home && Math.hypot(home.x - p.x, home.z - p.z) < this.K.WAKE) this.wake(home);
    }
    for (const [key, f] of this.flocks) if (!all.some((p) => Math.hypot(f.home.x - p.x, f.home.z - p.z) < this.K.SLEEP)) this.flocks.delete(key);
  }

  any(a, b) { return a + (b - a) * this.rand(); }
  stand(d) { d.x = d.foot.x; d.z = d.foot.z; d.y = d.foot.y + this.K.SOLE * d.size; }

  // ------------------------------------------------------------ one of them
  live(d, f, dt) {
    d.since += dt;
    const was = d.yaw;
    if (this.K.STANDS.has(d.act)) { this.nerves(d, dt, f); this.sitting(d, f, dt); }
    else if (d.act === this.K.ACT.takeoff) this.moving(d, 'takeoff', (over) => this.fly(d, f, this.K.LEAVES, over));
    else if (d.act === this.K.ACT.land) this.moving(d, 'land', () => this.landed(d, f));
    else if (this.doing(d, f, dt)) { /* something of its own kind's */ }
    else if (d.ring) this.soaring(d, f, dt);
    else if (d.leg) this.flying(d, f, dt);
    // leaning into its turns, and with the way it climbs (the clips that move by themselves have their own)
    const free = d.act === this.K.ACT.flap || d.act === this.K.ACT.soar, k = 1 - Math.exp(-dt * this.K.LEAN);
    d.bank += ((free ? clamp(Math.atan((d.v * turnTo(d.yaw - was)) / dt / 9.8), -0.8, 0.8) : 0) - d.bank) * k * (free ? 1 : 1.8);
    d.pitch += ((free ? Math.atan(d.slope) * 0.75 : d.act === this.K.ACT.under ? Math.atan(d.slope) : 0) - d.pitch) * k * (free ? 1 : 1.8);
  }
  doing() { return false; }

  /** In one of the clips that move by themselves. */
  moving(d, name, then) {
    const at = d.foot, over = d.since - this.K.LONG[name], [a, u] = this.K.PATHS[name](Math.min(d.since, this.K.LONG[name]), d.goal?.perch?.flat);
    d.x = at.x - Math.sin(d.yaw) * a; d.z = at.z - Math.cos(d.yaw) * a; d.y = at.y + u * (name === 'strike' ? 1 : d.size);
    if (over >= 0) then?.(over);
  }
  start(d, act, since = 0) { d.act = act; d.since = since; }

  /** Something loud at (x, z): those sitting within `reach` m of it go. */
  startle(x, z, reach) {
    for (const f of this.flocks.values()) for (const d of f.birds) if (this.K.STANDS.has(d.act) && Math.hypot(d.x - x, d.z - z) < reach) d.worry = 1.5;       // (over the mark, or it would have eased below it before it counts)
  }

  /** m to the nearest person. */
  off(x, z) { let m = Infinity; for (const p of this.near ?? []) m = Math.min(m, Math.hypot(p.x - x, p.z - z)); return m; }
  /** How high one must be to go round there. */
  floorOf(x, z, r) { let y = this.need(x, z, 1e3); for (let k = 0; k < 10; k++) y = Math.max(y, this.need(x + Math.cos(k * 0.628) * r, z + Math.sin(k * 0.628) * r, 1e3)); return y + 5; }

  // ------------------------------------------------------------ a flight
  /** The height one must keep at (x, z), m along being the distance from the nearer end. (K.LOW: at the very end of it, for one that leaves the water running.) */
  need(x, z, m) {
    const s = this.island.sample(x, z), top = Math.max(s.h, s.water.depth > 0 ? s.h + s.water.depth : 0, 0);
    return top + Math.min(s.e > 14 && s.h > 2.3 ? this.K.TREES : this.K.OPEN, (this.K.LOW ?? 0.5) + this.K.STEEP * m);
  }

  /** The best flight from `from` to one of `ends`, or null if none will do: { from, end, parts, L, ys, dy, gap }. Each: { x, y, z, h, v, slope }. */
  plan(from, ends) {
    const all = [];
    for (const end of ends) for (const c of curves(from, end, this.K.RADIUS).slice(0, 2)) if (c.L < 900) all.push({ ...c, end, cost: c.L + (end.cost ?? 0) + 6 * Math.max(Math.abs(end.y - from.y) / 0.25 - c.L, 0) });
    all.sort((a, b) => a.cost - b.cost);
    for (const c of all.slice(0, 7)) { const leg = this.heights(from, c); if (leg) return leg; }
    return null;
  }

  heights(from, { parts, L, end }) {
    const n = Math.max(Math.ceil(L / this.K.GAP), 3), gap = L / n, ys = new Array(n + 1), low = new Array(n + 1);
    for (let i = 0; i <= n; i++) {
      const u = i / n, v = 1 - u, p = along(from, parts, i * gap);
      const bend = Math.min(L, 60);                                              // how far its slope at either end carries
      low[i] = this.need(p.x, p.z, Math.min(i, n - i) * gap);
      ys[i] = Math.max(low[i], from.y * (v * v * (1 + 2 * u)) + end.y * (u * u * (1 + 2 * v)) + bend * (from.slope * u * v * v - end.slope * u * u * v));
    }
    if (low[0] > from.y + 0.1 || low[n] > end.y + 1.2) return null;
    ys[0] = from.y; ys[n] = end.y;
    for (let i = 1; i <= n; i++) ys[i] = Math.max(ys[i], ys[i - 1] - this.K.STEEP * gap);
    for (let i = n - 1; i >= 0; i--) ys[i] = Math.max(ys[i], ys[i + 1] - this.K.STEEP * gap);
    if (ys[0] > from.y + 0.6 || ys[n] > end.y + 0.6) return null;               // too much to climb, or to come down, in so short a way
    ys[0] = from.y; ys[n] = end.y;
    for (let pass = 0; pass < 6; pass++) for (let i = 1, was = ys[0]; i < n; i++) { const y = ys[i]; ys[i] = Math.max((was + 2 * y + ys[i + 1]) / 4, low[i] - this.K.SAG); was = y; }
    const dy = ys.map((y, i) => (i === 0 ? from.slope : i === n ? end.slope : (ys[i + 1] - ys[i - 1]) / (2 * gap)));
    return { from, end, parts, L, ys, dy, gap, s: 0 };
  }

  /** Its height and slope s m along. */
  level(l, s) {
    const i = Math.min(Math.floor(s / l.gap), l.ys.length - 2), u = s / l.gap - i, v = 1 - u, g = l.gap;
    const a = l.ys[i], b = l.ys[i + 1], p = l.dy[i] * g, q = l.dy[i + 1] * g;
    return [a * v * v * (1 + 2 * u) + b * u * u * (1 + 2 * v) + p * u * v * v - q * u * u * v, (6 * u * v * (b - a) + p * v * (v - 2 * u) + q * u * (u - 2 * v)) / g];
  }

  /** On its way, having left the ground, the water or its circling. */
  fly(d, f, end, over = 0) { d.v = end.v; d.leg = d.goal.leg; d.beats = 0; d.wing = 0; this.start(d, this.K.ACT.flap); if (over > 0) this.flying(d, f, over); }

  flying(d, f, dt) {
    const l = d.leg, left = l.L - l.s, brake = Math.sqrt(l.end.v ** 2 + 2 * 2.1 * left), go = clamp(this.K.CRUISE - 9 * d.slope, this.K.SLOW, this.K.FAST);
    d.v = Math.min(d.v + clamp(go - d.v, -2 * dt, 2.4 * dt), brake);
    l.s += d.v * dt;
    if (l.s >= l.L) { this.arrive(d, f, (l.s - l.L) / Math.max(l.end.v, 1)); return; }
    const p = along(l.from, l.parts, l.s);
    [d.y, d.slope] = this.level(l, l.s);
    d.x = p.x; d.z = p.z; d.yaw = yawOf(p.h);
    // beating its wings to climb or gain speed; gliding down, and as it slows; on the level, first the one and then the other
    d.beats += dt; d.wing += dt;
    const glide = d.v >= brake - 0.01 || d.slope < -0.07 ? true : d.slope > 0.03 || d.v < this.K.CRUISE - 2 || this.K.STEADY ? false : d.beats % 5.2 > 3;        // (K.STEADY: small wings, always beating)
    if (glide !== (d.act === this.K.ACT.soar) && d.wing > 0.9) { d.wing = 0; this.start(d, glide ? this.K.ACT.soar : this.K.ACT.flap); }
  }

  /** In the air at `at`, and nothing to do yet. */
  onward(d, f, at, over) {
    const goal = this.choose(d, f, at) ?? this.away(d, at);
    d.goal = goal; this.fly(d, f, at, over);
  }

  /** Nothing would do: straight on and up, to try again from there. */
  away(d, at) {
    let best = null;
    for (const L of [6, 25, 60]) for (const dir of [1, -1]) for (const r of [22, 30, 45]) {          // round over whatever is lowest there
      const x1 = at.x + Math.cos(at.h) * L, z1 = at.z + Math.sin(at.h) * L, a = at.h - (dir * Math.PI) / 2, x = x1 - Math.cos(a) * r, z = z1 - Math.sin(a) * r, floor = this.floorOf(x, z, r);
      if (!best || floor < best.ring.floor) best = { L, x1, z1, ring: { x, z, r, dir, a, until: 12, floor } };
    }
    const { L, x1, z1, ring } = best, end = { x: x1, z: z1, h: at.h, v: this.K.CRUISE, slope: 0.1, y: Math.max(at.y + 0.13 * L, this.need(x1, z1, L) + 2) };
    const n = 6, ys = Array.from({ length: n + 1 }, (_, i) => at.y + (end.y - at.y) * smooth(0, 1, i / n));
    return { ring, leg: { from: at, end, parts: [[0, L]], L, ys, dy: ys.map((_, i) => (i === 0 ? at.slope : i === n ? end.slope : ((ys[i + 1] - ys[i - 1]) * n) / (2 * L))), gap: L / n, s: 0 } };
  }

  // ------------------------------------------------------------ circling
  circle(d, ring) { d.ring = ring; d.leg = null; d.goal = null; d.perch = null; d.v = this.K.CRUISE - 0.5; d.top = ring.floor + this.any(...this.K.TOP); d.lift = 0; d.yaw = yawOf(ring.a + (ring.dir * Math.PI) / 2); this.start(d, this.K.ACT.soar, this.any(0, 6)); }

  soaring(d, f, dt) {
    const c = d.ring, [wx, wz] = this.wind();
    if (d.y > c.floor + 6 && !c.held) { c.x += wx * 0.05 * dt; c.z += wz * 0.05 * dt; }
    c.a += (c.dir * d.v * dt) / c.r;
    const x = c.x + Math.cos(c.a) * c.r, z = c.z + Math.sin(c.a) * c.r, ahead = c.a + c.dir * 0.7, land = this.need(x, z, 1e3), floor = Math.max(land, this.need(c.x + Math.cos(ahead) * c.r, c.z + Math.sin(ahead) * c.r, 1e3)) + 4;
    c.held = floor > c.floor + 4;                                                // the wind carries it along, but not over higher ground
    c.until -= dt;
    const done = c.until <= 0 || this.bad || this.night, want = d.y < floor ? 2.4 + 0.25 * (floor - d.y) : done && d.y > floor + 14 ? -1.9 : d.y < d.top && !done ? 1.0 : 0;
    d.lift += (want - d.lift) * (1 - Math.exp(-dt * 0.8));
    d.y += Math.max(d.lift * dt, Math.min(this.need(x, z, 6) - d.y, 8 * dt)); d.slope = d.lift / d.v; d.x = x; d.z = z; d.yaw = yawOf(c.a + (c.dir * Math.PI) / 2);
    if (this.K.STEADY) { if (d.act !== this.K.ACT.flap) this.start(d, this.K.ACT.flap); } else if (d.act !== this.K.ACT.soar && d.since > 3) this.start(d, this.K.ACT.soar); else if (d.act === this.K.ACT.soar && want > 2 && d.since > 1) this.start(d, this.K.ACT.flap);
    if (!done || (c.wait = (c.wait ?? 0) - dt) > 0) return;
    c.wait = 0.8;                                                                // each second or so: is there a way down from here?
    const at = { x, y: d.y, z, h: c.a + (c.dir * Math.PI) / 2, v: d.v, slope: d.slope }, goal = this.choose(d, f, at);
    if (goal && !(goal.ring && c.until > -40)) { d.ring = null; d.goal = goal; this.fly(d, f, at); }
  }

  // ------------------------------------------------------------ where they are, for drawing
  /** Everyone about: [{ id, kind, size, x, y, z, yaw, pitch, bank, act, since, fish }]. joined: as told by the host, at time t. */
  where(joined, t) {
    const out = [];
    if (!joined) for (const f of this.flocks.values()) out.push(...f.birds);
    else for (const [id, d] of this.tracks) { const s = moment(d.track, t); if (s) out.push({ id, kind: d.kind, size: d.size, ...s }); }
    return out;
  }

  // ------------------------------------------------------------ telling friends (net.js)
  /** Those who have changed since they were last told of; every second or two all of them, and a 1 first, so that any others are gone. K.TELL: only
   *  those within so many m of a friend (the small ones, which there are many of). */
  tell() {
    const r = (v) => Math.round(v * 100) / 100, now = this.clock(), every = this.K.TELL ? 30 : 15, all = (this.tellAll = (this.tellAll + 1) % every) === 1 || now - this.toldAll > every * 67, out = [all ? 1 : 0];
    if (all) { this.told.clear(); this.toldAll = now; this.tellAll = 1; }
    const friends = this.K.TELL ? this.people().filter((p) => p.id !== 'host') : null;
    for (const f of this.flocks.values()) for (const d of f.birds) {
      if (friends && !friends.some((p) => Math.hypot(p.x - d.x, p.z - d.z) < this.K.TELL * (p.glass || d.loud ? 2 : 1))) continue;
      const s = [d.id, this.K.KINDS.indexOf(d.kind), d.size, r(d.x), r(d.y), r(d.z), r(d.yaw), r(d.pitch), r(d.bank), d.act, r(d.fish)], is = s.join();
      if (this.told.get(d.id) === is) continue;
      this.told.set(d.id, is); s.push(r(d.since)); out.push(s);
    }
    return out.length > 1 || all ? out : undefined;
  }

  hear(t, that) {
    if (!Array.isArray(that)) return;
    const [all, ...list] = that, here = new Set();
    for (const m of list) {
      if (!Array.isArray(m)) continue;
      const [id, kind, size, x, y, z, yaw, pitch, bank, act, fish, since] = m;
      if (typeof id !== 'string' || !this.K.KINDS[kind] || !this.K.ACTS[act] || ![size, x, y, z, yaw, pitch, bank, fish, since].every(Number.isFinite)) continue;
      here.add(id);
      let d = this.tracks.get(id);
      if (!d) this.tracks.set(id, (d = { kind: this.K.KINDS[kind], size: clamp(size, 0.8, 1.2), track: [] }));
      const k = d.track, last = k.at(-1);
      if (last && t <= last.t) continue;
      if (last && Math.hypot(x - last.x, y - last.y, z - last.z) > 45) k.length = 0;                               // put somewhere else: not to be seen flying there
      else if (last && t - last.t > 0.2 && this.K.STANDS.has(last.act)) k.push({ ...last, t: t - 1 / 15, since: last.since + t - 1 / 15 - last.t });          // it sat where it was until now
      k.push({ t, x, y, z, yaw, pitch, bank, act, fish: clamp(fish), since });
      if (k.length > 40) k.splice(0, k.length - 40);
    }
    if (all) for (const id of this.tracks.keys()) if (!here.has(id)) this.tracks.delete(id);
  }

  // ------------------------------------------------------------ as one of the parts the host decides about (main.js)
  answer() {}                           // nobody can ask anything of them
  apply() {}
  save() { return null; }               // their ground is the seed's, and what they're at is soon over
  load() {}
  snapshot() { return null; }           // where they are comes 15 times a second anyway
  restore() { this.flocks.clear(); this.tracks.clear(); this.told.clear(); this.pace.clear(); }
}

/** A track at time t. What it was at, and for how long, goes by when it really began. */
export function moment(track, t) {
  if (!track.length) return null;
  let i = track.length - 1;
  while (i > 0 && track[i - 1].t > t) i--;
  const b = track[i], a = track[i - 1];
  if (!a || t >= b.t) return { ...b, since: b.since + Math.max(t - b.t, 0) };
  if (t <= a.t) return a;
  const k = (t - a.t) / (b.t - a.t), mix = (n) => a[n] + (b[n] - a[n]) * k, begun = b.t - b.since, next = a.act === b.act || t >= begun;
  return { x: mix('x'), y: mix('y'), z: mix('z'), pitch: mix('pitch'), bank: mix('bank'), yaw: a.yaw + turnTo(b.yaw - a.yaw) * k, act: next ? b.act : a.act, since: next ? Math.max(t - begun, 0) : a.since + t - a.t, fish: next ? b.fish : a.fish };
}
