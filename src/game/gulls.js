// The gulls: glaucous-winged, the gray and white gull of this coast, and among them the brown ones hatched last summer. A flock to
// a stretch of beach. They stand about facing the wind, sleep, call out loud, walk off to look for something to eat, sit on the sea just
// out from the shore, and wheel about over it; every so often the whole flock shifts along the beach.
//
// Walk up to them and the nearest edge away; come nearer and one goes up, and that sets off the rest. They come down again a bit
// further on. A boat under way draws a few that hang in the air behind it; and when someone lands a fish they come to see.
import { TAU, air, clamp, heading, smooth, turnTo, yawOf } from './flight.js';
import { Walkers, clipsOf, level } from './walkers.js';

export const KINDS = ['adult', 'young'];
export const ACTS = ['perch', 'call', 'preen', 'peck', 'rest', 'walk', 'float', 'dip', 'takeoff', 'rise', 'flap', 'soar', 'land', 'settle'];
export const ACT = Object.fromEntries(ACTS.map((n, i) => [n, i]));
const LASTS = { call: 4, preen: 7, peck: 4, dip: 3 };      // s
const CELL = 460;                       // m: at most a flock to a square this wide
const TRIES = 90, PLACES = 13;          // spots looked at in a square; how many can stand in one part of the beach
const LEASH = 430;                      // m from home that they'll follow a boat
export const K = {
  ACT, ACTS, KINDS, STANDS: new Set([ACT.perch, ACT.call, ACT.preen, ACT.peck, ACT.rest, ACT.walk, ACT.float, ACT.dip]), ...clipsOf(0.182, 0.04),
  CELL, WAKE: 430, SLEEP: 620, CRUISE: 11, SLOW: 7.5, FAST: 14.5, RADIUS: 11, STEEP: 0.42, TREES: 27, OPEN: 4, LEAN: 4, TOP: [1, 14], GAP: 4.5, SAG: 0.3,
  GAITS: { [ACT.walk]: 0.5 }, STRAYS: 5, CLEAR: 9,
  REACH: { still: 4, walk: 12, run: 21, engine: 24, ground: 1, tree: 1, shy: 1.6 },
};

export class Gulls extends Walkers {
  constructor(game) { super(K, game); this.boatIn = 0; }

  // ------------------------------------------------------------ their beach
  sea(x, z, deep = 0.4) { const s = this.island.sample(x, z); return s.h < -deep && !(s.water.depth > 0); }

  * seek(i, j) {
    const isl = this.island, { hash } = isl;
    let at = null, best = 4;
    for (let n = 0; n < TRIES; n++) {                                            // most sea round about, and level enough to stand on
      const x = (i + hash(i, j, 1000 + n)) * CELL, z = (j + hash(i, j, 1200 + n)) * CELL, s = isl.sample(x, z), y = s.h;      // (each look at the ground overwrites the last)
      if (y < 0.6 || y > 40 || s.water.depth > -0.5 || (y > 3 && s.e > 60) || !level(isl, x, z, 3, 0.9)) continue;
      let wet = 0;
      for (let a = 0; a < 12; a++) for (const r of [25, 55]) if (this.sea(x + Math.cos(a * 0.5236) * r, z + Math.sin(a * 0.5236) * r)) wet++;
      if (wet > best && (y < 3 || wet > 14)) { best = wet; at = { x, z }; }
      yield;
    }
    if (!at) return null;
    const A = air(isl), beaches = [], waters = [];
    for (let n = 0; n < 70 && beaches.length < 4; n++) {
      const a = hash(i * 31 + n, j, 1080) * TAU, r = n ? 150 * Math.sqrt(hash(i, j * 31 + n, 1081)) : 0, x = at.x + Math.cos(a) * r, z = at.z + Math.sin(a) * r, s = isl.sample(x, z), y = s.h;
      if (y < 0.6 || (y > 2.6 && n) || s.water.depth > -0.5 || !level(isl, x, z, 3, 0.9) || beaches.some((q) => Math.hypot(q.x - x, q.z - z) < 40)) continue;
      const ways = A.lines(x, y, z, true, true);
      if (ways.length < 2) continue;
      const places = [];
      for (let k = 0; k < 40 && places.length < PLACES; k++) {                    // spread about as gulls stand: near one another, but not too near
        const b = k * 2.4 + hash(i, j, 1090 + n), m = 0.8 * Math.sqrt(k) * 1.5 + 0.5 * hash(k, i, 1091 + j), px = x + Math.cos(b) * m, pz = z + Math.sin(b) * m, q = isl.sample(px, pz), h = q.h;
        if (h > 0.4 && h < y + 1 && q.water.depth < -0.3 && level(isl, px, pz, 1, 0.45)) places.push({ x: px, y: h, z: pz, id: null, low: true, flat: true, wet: false, ways });
      }
      if (places.length >= 7) beaches.push({ x, z, places });
      yield;
    }
    if (!beaches.length) return null;
    for (let n = 0; n < 60 && waters.length < 3; n++) {
      const b = beaches[n % beaches.length], a = hash(i * 17 + n, j, 1100) * TAU, r = 28 + 50 * hash(i, j * 17 + n, 1101), x = b.x + Math.cos(a) * r, z = b.z + Math.sin(a) * r;
      if (waters.some((q) => Math.hypot(q.x - x, q.z - z) < 30)) continue;
      let open = this.sea(x, z, 1.2);
      for (let k = 0; k < 8 && open; k++) for (const m of [6, 13]) open = open && this.sea(x + Math.cos(k * 0.785) * m, z + Math.sin(k * 0.785) * m, 0.8);
      const ways = open ? A.lines(x, 0, z, true, true) : [];
      yield;
      if (ways.length < 2) continue;
      waters.push({ x, z, places: Array.from({ length: PLACES }, (_, k) => { const m = 1.5 * Math.sqrt(k + 0.3), c = k * 2.4 + n; return { x: x + Math.cos(c) * m, y: 0, z: z + Math.sin(c) * m, id: null, low: true, flat: true, wet: true, ways }; }) });
    }
    const birds = Array.from({ length: 5 + Math.floor(6 * hash(i, j, 1110)) }, (_, k) => ({ kind: hash(i, j, 1111 + k) < 0.27 ? 'young' : 'adult', size: Math.round((0.94 + 0.11 * hash(j, i, 1131 + k)) * 100) / 100 }));
    return { key: `${i},${j}`, x: beaches[0].x, z: beaches[0].z, beaches, waters, birds };
  }

  wake(home) {
    const f = { home, birds: [], at: home.beaches[Math.floor(this.rand() * home.beaches.length)], shiftIn: this.any(60, 200), boatIn: 0, went: -1e9 };
    this.flocks.set(home.key, f);
    home.birds.forEach((b, n) => {
      const d = this.hatch(home, b, n), w = home.waters.length && this.rand() < 0.2 ? home.waters[0] : f.at;
      f.birds.push(d);
      if (!this.dark() && !this.rough() && this.rand() < 0.15) {
        const c = this.over(f.at.x, f.at.z), a = this.any(0, TAU);
        this.circle(d, { ...c, a, until: this.any(5, 30) }); d.x = c.x + Math.cos(a) * c.r; d.z = c.z + Math.sin(a) * c.r; d.y = c.floor + this.any(1, 10);
        return;
      }
      const q = this.free(f, d, w.places);
      this.sit(d, q[Math.floor(this.rand() * q.length)] ?? this.free(f, d, home.beaches.flatMap((b) => b.places))[0] ?? w.places[0], this.any(5, 90));
      if (!d.perch.wet) d.yaw = this.upwind();
    });
  }
  free(f, d, list) { return list.filter((p) => !f.birds.some((o) => o !== d && (o.goal?.perch === p || (o.perch && Math.hypot(o.x - p.x, o.z - p.z) < 0.9)))); }
  /** The way they stand: facing the wind, more or less. */
  upwind() { const [x, z] = this.wind(); return (Math.hypot(x, z) > 0.3 ? yawOf(Math.atan2(-z, -x)) : 0) + this.any(-0.45, 0.45); }
  /** Going round over (x, z). */
  over(x, z, r = this.any(14, 24)) { return { x, z, r, dir: this.rand() < 0.5 ? 1 : -1, floor: this.floorOf(x, z, r) }; }

  // ------------------------------------------------------------ as a flock
  step(dt, drawn) {
    super.step(dt, drawn);
    const look = (this.boatIn -= dt) <= 0;
    if (look) this.boatIn = 1;
    for (const f of this.flocks.values()) {
      if ((f.shiftIn -= dt) <= 0) { f.shiftIn = this.any(80, 240); if (!this.night && !this.bad) this.shifts(f, false); }
      if (look && !this.night && !this.bad) this.boats(f);
    }
  }
  /** They'll make for another part of the beach: away from everyone, if they were put up. */
  shifts(f, fled) {
    const list = f.home.beaches.filter((b) => b !== f.at && this.off(b.x, b.z) > 22).map((b) => ({ b, w: this.rand() + (fled ? -Math.abs(this.off(b.x, b.z) - 60) / 60 : 0) })).sort((p, q) => q.w - p.w);
    if (!list.length) return;
    f.at = list[0].b;
    if (!fled) for (const d of f.birds) if (d.perch) d.rest = Math.min(d.rest, this.any(0, 25));
  }
  /** One goes up, and that sets off those by it. */
  fled(d, f) {
    if (this.t - f.went > 6) { f.went = this.t; this.shifts(f, true); }
    for (const o of f.birds) if (o !== d && o.perch && !o.fright && Math.hypot(o.x - d.x, o.z - d.z) < 11 && this.rand() < 0.9) o.fright = this.t + this.any(0.05, 0.9);
  }

  /** A boat under way: some of them go after it. */
  boats(f) {
    if ((f.boatIn -= 1) > 0) return;
    for (const p of this.near) {
      if (p.mode !== 'boat' || (this.pace.get(p.id)?.v ?? 0) < 3 || Math.hypot(p.x - f.home.x, p.z - f.home.z) > 210) continue;
      f.boatIn = this.any(45, 100);
      const first = this.rand() * TAU;
      let n = 2 + Math.floor(this.rand() * 4);
      for (const d of f.birds) if (n > 0 && !d.chase && (d.perch || d.ring)) { n--; this.call(d, { chase: { id: p.id, until: this.t + this.any(45, 110), slot: first + n * 2.4, slow: 0 } }); }
      return;
    }
  }
  /** Someone has landed a fish at (x, z): they come to see. */
  lure(x, z) {
    if (this.dark() || this.rough()) return;
    let n = 5;
    for (const f of this.flocks.values()) for (const d of f.birds) if (n > 0 && d.perch && !d.chase && Math.hypot(d.x - x, d.z - z) < 260) { n--; this.call(d, { lure: { x: x + this.any(-4, 4), z: z + this.any(-4, 4) } }); }
  }
  /** It'll go and do that, in a moment. */
  call(d, plan) { d.plan = plan; if (d.perch) d.rest = d.left = this.any(0.1, 3); }

  // ------------------------------------------------------------ what next
  next(d, f) {
    const { wet } = d.perch, late = this.night || this.bad, r = this.rand(), idle = this.idle(d);
    if (d.rest <= 0 && (!late || d.plan)) { if (this.leave(d, f, false)) return; d.rest = 1; }
    if (d.act !== idle && !(d.act === ACT.rest && late)) { d.left = this.any(1.5, 6); this.start(d, idle); return; }
    if (wet) { if (!late && r < 0.35) { d.left = LASTS.dip; this.start(d, ACT.dip); } else { if (r > 0.7) d.face = this.upwind(); d.left = this.any(3, 11); } return; }
    if (late) { d.face = this.upwind(); d.left = this.any(20, 60); this.start(d, ACT.rest); return; }
    if (r < 0.26) { d.face = this.upwind(); d.left = this.any(12, 45); this.start(d, ACT.rest); }
    else if (r < 0.44) { d.left = LASTS.preen; this.start(d, ACT.preen); }
    else if (r < 0.68) { d.face = this.any(0, TAU); d.left = this.any(1.2, 5); this.start(d, ACT.walk); }
    else if (r < 0.78) { d.left = LASTS.peck; this.start(d, ACT.peck); }
    else if (r < 0.88 && this.t - (f.said ?? -1e9) > 9) { f.said = d.said = this.t; d.left = LASTS.call; this.start(d, ACT.call); }
    else { d.face = this.upwind(); d.left = this.any(3, 10); }
  }

  choose(d, f, from, fled = false) {
    const plan = fled ? null : d.plan, late = this.night || this.bad, H = f.home, r = this.rand(), any = (places) => { const l = this.free(f, d, places).filter((p) => this.off(p.x, p.z) > (fled ? 18 : 11)); for (let k = l.length - 1; k > 0; k--) { const m = Math.floor(this.rand() * (k + 1)); [l[k], l[m]] = [l[m], l[k]]; } return l; };
    d.plan = null;
    if (plan?.chase) return { chase: plan.chase };
    if (plan?.lure) { const g = this.toRing(from, { ...this.over(plan.lure.x, plan.lure.z, this.any(12, 19)), until: this.any(18, 45), low: true }); if (g) return g; }
    const beach = () => this.toPlace(d, from, any(f.at.places), 2), water = () => (H.waters.length ? this.toPlace(d, from, any(H.waters[Math.floor(this.rand() * H.waters.length)].places), 2) : null);
    const ring = () => { let { x, z } = f.at, n = null, m = 120; for (const p of this.near ?? []) { const q = Math.hypot(p.x - x, p.z - z); if (q < m) { m = q; n = p; } } if (n && !fled) { const k = this.any(0, 0.8); x += (n.x - x) * k; z += (n.z - z) * k; } return this.toRing(from, { ...this.over(x, z), until: this.any(6, 30) }); };
    const order = late ? [beach, water] : fled ? (r < 0.45 ? [beach, water, ring] : r < 0.65 ? [water, beach, ring] : [ring, beach, water]) : r < 0.5 ? [beach, ring, water] : r < 0.72 ? [water, beach, ring] : [ring, beach, water];
    for (const o of order) { const g = o(); if (g) return g; }
    return this.toPlace(d, from, any(H.beaches.flatMap((b) => b.places)), 3);
  }

  down(d) { d.rest = d.perch.wet ? this.any(20, 80) : this.any(40, 200); d.left = this.any(1, 4); if (!d.perch.wet && this.rand() < 0.6) d.face = this.upwind(); }
  circle(d, ring) { super.circle(d, ring); if (ring.low) d.top = ring.floor + this.any(0, 4); }
  soaring(d, f, dt) {
    if (d.plan?.chase) { d.chase = d.plan.chase; d.plan = null; d.ring = null; d.wing = 0; d.pull = 0; return; }
    super.soaring(d, f, dt);
  }

  // ------------------------------------------------------------ behind a boat
  fly(d, f, end, over = 0) {
    if (!d.goal.chase) { super.fly(d, f, end, over); return; }
    d.chase = d.goal.chase; d.goal = null; d.leg = null; d.v = end.v; d.slope = end.slope; d.wing = 0; this.start(d, ACT.flap);
  }
  doing(d, f, dt) {
    if (d.chase && (d.act === ACT.flap || d.act === ACT.soar)) { this.follow(d, f, dt); return true; }
    return super.doing(d, f);
  }
  /** Not a flight planned beforehand, for who knows where the boat is going: it steers by it, holding its own place behind or, once it has slowed down, round about. */
  follow(d, f, dt) {
    const c = d.chase, p = this.near.find((q) => q.id === c.id), w = p && this.pace.get(p.id), v = w?.v ?? 0;
    c.slow = v < 1.5 ? c.slow + dt : 0;
    if (!p || p.mode !== 'boat' || this.t > c.until || c.slow > 14 || this.night || this.bad || Math.hypot(d.x - f.home.x, d.z - f.home.z) > LEASH) {
      d.chase = null;
      this.onward(d, f, { x: d.x, y: d.y, z: d.z, h: heading(d.yaw), v: d.v, slope: clamp(d.slope, -0.2, 0.2) }, 0);
      return;
    }
    const t = this.t, behind = smooth(3.5, 6, v), s = Math.sin(t * 0.31 + c.slot), q = Math.sin(t * 0.53 + 2.3 * c.slot), k = v > 0.5 ? 1 / v : 0, a = c.slot + t * 0.62, back = 11 + 2.5 * q + 3.5 * Math.sin(c.slot);
    const ox = behind * (-w.vx * k * back - w.vz * k * 5.5 * s) + (1 - behind) * Math.cos(a) * 13, oz = behind * (-w.vz * k * back + w.vx * k * 5.5 * s) + (1 - behind) * Math.sin(a) * 13;
    let vx = w.vx + (p.x + ox - d.x) * 0.55 - (1 - behind) * Math.sin(a) * 8, vz = w.vz + (p.z + oz - d.z) * 0.55 + (1 - behind) * Math.cos(a) * 8;
    for (const o of f.birds) if (o !== d && o.chase) { const x = d.x - o.x, z = d.z - o.z, m = Math.hypot(x, z, d.y - o.y); if (m < 4 && m > 0.01) { vx += (x / m) * (4 - m) * 1.6; vz += (z / m) * (4 - m) * 1.6; } }      // room between them
    const go = clamp(Math.hypot(vx, vz), 6.5, 15.5), turn = turnTo(yawOf(Math.atan2(vz, vx)) - d.yaw);
    d.v += clamp(go - d.v, -3 * dt, 4 * dt);
    d.yaw += clamp(turn * 1.8, -1.3, 1.3) * dt;
    const fx = -Math.sin(d.yaw), fz = -Math.cos(d.yaw), floor = Math.max(this.need(d.x, d.z, 1e3), this.need(d.x + fx * 14, d.z + fz * 14, 1e3), this.need(d.x + fx * 30, d.z + fz * 30, 1e3) - 6);
    const high = Math.max(p.y + 1.5 + 1.1 * q + 1.0 * Math.sin(3 * c.slot), floor), climb = clamp((high - d.y) * 0.9, -2, 4.5);
    d.pull = (d.pull ?? 0) + (climb - (d.pull ?? 0)) * (1 - Math.exp(-dt * 1.6));
    d.x += fx * d.v * dt; d.z += fz * d.v * dt; d.y += d.pull * dt; d.slope = d.pull / d.v;
    d.y = Math.max(d.y, Math.min(this.need(d.x, d.z, 6), d.y + 6 * dt));
    d.wing += dt;
    const glide = go < d.v + 0.6 && d.pull < 0.35;
    if (glide !== (d.act === ACT.soar) && d.wing > 1.1) { d.wing = 0; this.start(d, glide ? ACT.soar : ACT.flap); }
  }

  /** Told of half as often as the rest: there are a lot of them, and they're small. */
  tell() { return (this.odd = !this.odd) ? super.tell() : undefined; }
}
