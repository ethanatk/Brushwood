// What the ravens, the gulls and the owls have in common beyond flying (flight.js): being at home on the ground. They walk about on it, turn on
// the spot, move off from whoever comes a little too near, and take wing from whoever comes nearer still.
//
// Where they can be is a list of places: { x, y, z, id (the dead tree it is, if one), low, flat (on the ground), wet (on the water),
// ways (which ways one can come and go), outs (which ways one can go, if they're others), calm (how much nearer it lets people come there: × so much) }.
import { DEAD, TREE_CELL } from '../world/trees.js';
import { Flyers, clamp, endOf, heading, smooth, topOf, turnTo, yawOf } from './flight.js';
import { seems } from './canoe.js';

const TURNS = 5;                        // rad/s, on the spot
const JUMP = 0.27;                      // s into taking off that it's in the air: until then it can turn the way it's going
const BUSY = 2;                         // flights planned in one step, at most: a whole flock going up at once would hold up a frame
const TAKEOFF = 1.2, LAND = 1.5, TOUCH = 0.85, RISE = 1.1, SETTLE = 1.5;                  // s: as in blender/birds_moves.py
export { TOUCH };

/** The clips that move by themselves, for a bird whose trunk is `sole` m above its feet, and `afloat` m above the water it sits on: the same formulas as
 *  in blender/birds_moves.py (tools/checkBirds.mjs compares them). */
export function clipsOf(sole, afloat = 0) {
  const PATHS = {
    takeoff(t) {
      const crouch = smooth(0, 0.16, t) * (1 - smooth(0.20, 0.30, t)), q = Math.max(0, t - 0.28);
      return [0.02 * crouch + 0.06 * smooth(0.18, 0.30, t) + 2.4 * q + 2.6 * q * q, sole - 0.035 * crouch + 0.03 * smooth(0.20, 0.30, t) + 0.9 * q + 0.35 * q * q];
    },
    land(t, flat = false) {
      const q = Math.min(0, t - TOUCH), sit = smooth(TOUCH - 0.02, TOUCH + 0.10, t) * (1 - smooth(TOUCH + 0.14, TOUCH + 0.40, t));
      return [0.02 * sit + 1.1 * q - 2.3 * q * q, sole - 0.035 * sit + (flat ? 0.35 * q * q - 0.25 * q : 0.15 * q - 0.5 * q * q)];
    },
    rise(t) { const q = Math.max(0, t - 0.12); return [2 * q + 2.7 * q * q, afloat + 0.55 * q + 0.5 * q * q]; },
    settle(t) {
      const q = Math.min(0, t - TOUCH), dip = smooth(TOUCH - 0.02, TOUCH + 0.12, t) * (1 - smooth(TOUCH + 0.12, TOUCH + 0.45, t));
      return [1.1 * q - 2.3 * q * q + 0.10 * smooth(TOUCH, TOUCH + 0.5, t), afloat - 0.018 * dip + 0.35 * q * q - 0.25 * q];
    },
  };
  const LONG = { takeoff: TAKEOFF, land: LAND, rise: RISE, settle: SETTLE }, end = (name, last, flat) => endOf((t) => PATHS[name](t, flat), LONG[name], last);
  return { PATHS, LONG, SOLE: sole, AFLOAT: afloat, LEAVES: end('takeoff', true), RISES: end('rise', true), ALIGHTS: { perch: end('land', false, false), flat: end('land', false, true), wet: end('settle', false) } };
}

/** Is the ground about (x, z) near enough level, r m each way? */
export const level = (isl, x, z, r = 2, most = 0.5) => Math.abs(isl.height(x + r, z) - isl.height(x - r, z)) < most && Math.abs(isl.height(x, z + r) - isl.height(x, z - r)) < most;

export class Walkers extends Flyers {
  step(dt, drawn) { this.busy = 0; super.step(dt, drawn); }

  /** Puts in `out` up to `most` trees to sit in, r0 to r1 m from (x, z), the best first by good(top, tree), none within 12 m of another. */
  * trees(A, x, z, r0, r1, most, tries, out, good, at = {}) {
    at.y0 = this.island.height(x, z);
    const found = [], c = Math.floor(x / TREE_CELL), d = Math.floor(z / TREE_CELL), n = Math.ceil(r1 / TREE_CELL);
    for (let a = c - n; a <= c + n; a++) {
      for (let b = d - n; b <= d + n; b++) {
        const t = A.tree(a, b), m = t ? Math.hypot(t.x - x, t.z - z) : 1e9;
        if (!t || t.kind === 2 || m < r0 || m > r1) continue;
        const p = topOf(t);
        found.push({ ...p, id: t.kind === DEAD ? `${a},${b}` : null, low: t.kind === DEAD || t.kind === 1, flat: false, good: good(p, t, m) });
      }
      yield;
    }
    found.sort((p, q) => q.good - p.good);
    for (const p of found.slice(0, tries)) {
      if (out.length >= most) return;
      if (out.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 12)) continue;
      const ways = A.lines(p.x, p.y, p.z, false, true);
      if (ways.length) out.push({ x: p.x, y: p.y, z: p.z, id: p.id, low: p.low, flat: false, ways });
      yield;
    }
  }

  /** Those of these places nobody has, nor is on the way to. */
  free(f, d, list) { return list.filter((p) => (!p.id || this.standing(p.id)) && !f.birds.some((o) => o !== d && (o.perch === p || o.goal?.perch === p))); }

  /** One of them, new. */
  hatch(home, b, n) {
    return { id: `${home.key}:${n}`, ...b, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, bank: 0, v: 0, slope: 0, act: 0, since: 0, fish: 0, worry: 0, fright: 0, face: null, shy: null, said: -1e9, perch: null, goal: null, leg: null, ring: null };
  }

  /** Put at a place, as if it had been there all along. */
  sit(d, p, rest) {
    const h = p.ways[Math.floor(this.rand() * p.ways.length)];
    Object.assign(d, { perch: p, foot: { x: p.x, y: p.y, z: p.z }, yaw: yawOf(h), face: null, left: this.any(1, 8), rest, v: 0, slope: 0, pitch: 0, bank: 0, goal: null, leg: null, ring: null });
    this.start(d, this.idle(d), this.any(0, 8));
    this.stand(d);
  }
  /** What it does when it does nothing. */
  idle(d) { return d.perch?.wet ? this.K.ACT.float : this.K.ACT.perch; }
  stand(d) { d.x = d.foot.x; d.z = d.foot.z; d.y = d.foot.y + (d.perch?.wet ? this.K.AFLOAT : this.K.SOLE) * d.size; }

  live(d, f, dt) {
    const { ACT } = this.K;
    if ((d.act === ACT.takeoff || d.act === ACT.rise) && d.since < (this.K.JUMP ?? JUMP)) d.yaw = d.turn[0] + d.turn[1] * smooth(0, this.K.JUMP ?? JUMP, d.since + dt);
    super.live(d, f, dt);
  }
  doing(d, f) {
    const { ACT } = this.K;
    if (ACT.rise !== undefined && d.act === ACT.rise) { this.moving(d, 'rise', (over) => this.fly(d, f, this.K.RISES, over)); return true; }
    if (ACT.settle !== undefined && d.act === ACT.settle) { this.moving(d, 'settle', () => this.landed(d, f)); return true; }
    return false;
  }

  // ------------------------------------------------------------ people
  /** What it makes of them. d.shy: someone a little nearer than it likes, whom it would walk away from. */
  nerves(d, dt) {
    const R = this.K.REACH, by = (d.perch.flat || d.perch.wet ? R.ground : R.tree) * (d.perch.calm ?? 1);
    let fear = 0, near = R.shy;
    d.shy = null;
    for (const p of this.near) {
      const m = Math.hypot(p.x - d.x, p.z - d.z, p.y - 1 - d.y), v = seems(p.mode, this.pace.get(p.id)?.v ?? 0);
      if (m > 60) continue;
      const motor = (p.mode === 'atv' || p.mode === 'boat') && v > 1, on = v < 3.6 ? R.still + (R.walk - R.still) * clamp((v - 0.3) / 3.3) : R.walk + (R.run - R.walk) * clamp((v - 3.6) / 2), r = (motor ? R.engine : on) * by;
      if (m < r) { fear = Math.max(fear, m < r * 0.5 ? 9 : 0.9 + 2.4 * (1 - m / r)); d.from = { x: p.x, z: p.z }; }
      if (m / r < near) { near = m / r; d.shy = { x: p.x, z: p.z }; }
    }
    d.worry = clamp(d.worry + (fear ? fear : -0.25) * dt, 0, 1.6);
  }

  // ------------------------------------------------------------ on its feet
  sitting(d, f, dt) {
    const off = d.face === null ? 0 : turnTo(d.face - d.yaw), v = this.K.GAITS[d.act];
    if (Math.abs(off) > 0.01) d.yaw += Math.sign(off) * Math.min(Math.abs(off) * Math.min(1, dt * 9), (this.K.TURNS ?? TURNS) * dt);
    if (v) {
      const x = d.foot.x - Math.sin(d.yaw) * v * d.size * dt, z = d.foot.z - Math.cos(d.yaw) * v * d.size * dt, y = this.footing(d, f, x, z);
      if (y === null) { d.left = 0; d.face = Math.atan2(d.foot.x - d.perch.x, d.foot.z - d.perch.z); } else d.foot = { x, y, z };        // no further that way
    }
    this.stand(d);
    d.rest -= dt; d.left -= dt;
    if (d.fright && this.t > d.fright) { d.fright = 0; d.worry = 1.2; }
    if (d.worry >= 1 || (d.perch.id && !this.standing(d.perch.id))) { if (this.leave(d, f, true)) { d.worry = 0.2; return; } d.worry = 1; }
    if (d.shy && d.perch.flat && !v && d.since > 0.25) { this.shift(d); return; }
    if (d.left > 0) return;
    this.next(d, f);
  }
  /** Out of someone's way, on foot. */
  shift(d) { d.face = Math.atan2(d.shy.x - d.x, d.shy.z - d.z) + this.any(-0.5, 0.5); d.left = this.any(0.7, 1.6); this.start(d, this.K.ACT.hop ?? this.K.ACT.walk); }

  /** The height of the ground there if it can walk there, or null. */
  footing(d, f, x, z) {
    const s = this.island.sample(x, z), p = d.perch;
    if (!p.flat || s.h < 0.3 || s.water.depth > -0.1 || Math.abs(s.h - d.foot.y) > 0.12 || Math.hypot(x - p.x, z - p.z) > this.K.STRAYS) return null;
    for (const o of f.birds) if (o !== d && this.K.STANDS.has(o.act) && Math.hypot(o.x - x, o.z - z) < (this.K.SPACE ?? 0.55) && Math.hypot(o.x - x, o.z - z) < Math.hypot(o.x - d.x, o.z - d.z)) return null;
    return s.h;
  }

  // ------------------------------------------------------------ off, and down again
  /** Off from where it is, if there's somewhere to go. fled: because it was made to. (K.TURNING: how much it would rather not turn round to go.) */
  leave(d, f, fled) {
    if (this.busy >= BUSY) return false;
    const wet = d.perch.wet, name = wet ? 'rise' : 'takeoff', E = wet ? this.K.RISES : this.K.LEAVES, [a, u] = this.K.PATHS[name](this.K.LONG[name]), now = heading(d.yaw), [wx, wz] = this.wind();
    const away = fled && d.from ? Math.atan2(d.foot.z - d.from.z, d.foot.x - d.from.x) : null;
    const bank = (h) => d.perch.flat && !wet && [0.7, 1.6, 2.8, 4.2].some((m) => this.island.height(d.foot.x + Math.cos(h) * m, d.foot.z + Math.sin(h) * m) > d.foot.y + 0.05 + 0.12 * m);      // (it may have walked to the foot of one)
    const list = (d.perch.outs ?? d.perch.ways).filter((h) => !bank(h)).map((h) => [h, (this.K.TURNING ?? 0.35) * Math.abs(turnTo(h - now)) - (away === null ? 0 : 1.6 * Math.cos(h - away)) + 0.12 * (Math.cos(h) * wx + Math.sin(h) * wz) + 0.6 * this.rand()]).sort((p, q) => p[1] - q[1]);
    for (const [h] of list.slice(0, 2)) {
      this.busy++;
      const goal = this.choose(d, f, { x: d.foot.x + Math.cos(h) * a, y: d.foot.y + u * d.size, z: d.foot.z + Math.sin(h) * a, h, v: E.v, slope: E.slope }, fled);
      if (!goal) continue;
      d.goal = goal; d.perch = null; d.ring = null; d.face = null; d.shy = null; d.turn = [d.yaw, turnTo(yawOf(h) - d.yaw)];
      this.start(d, wet ? this.K.ACT.rise : this.K.ACT.takeoff);
      if (fled) this.fled(d, f);
      return true;
    }
    return false;
  }
  fled() {}

  /** A flight to one of these places, the best first: { perch, leg }, or null. */
  toPlace(d, from, places, tries = 3) {
    const [wx, wz] = this.wind();
    for (const p of places.slice(0, tries)) {
      const E = this.K.ALIGHTS[p.wet ? 'wet' : p.flat ? 'flat' : 'perch'];
      const leg = this.plan(from, p.ways.map((h) => ({ x: p.x + Math.cos(h) * E.a, y: p.y + E.u * d.size, z: p.z + Math.sin(h) * E.a, h, v: E.v, slope: E.slope, cost: 4 * (Math.cos(h) * wx + Math.sin(h) * wz) })));      // into the wind, for choice
      if (leg) return { perch: p, leg };
    }
    return null;
  }

  /** A flight to somewhere it can go round and round: c is { x, z, r, dir, floor, until }. */
  toRing(from, c) {
    const ends = [];
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2, x = c.x + Math.cos(a) * c.r, z = c.z + Math.sin(a) * c.r, far = Math.hypot(x - from.x, z - from.z) + 20;
      ends.push({ x, z, a, h: a + (c.dir * Math.PI) / 2, v: this.K.CRUISE - 0.5, slope: 0.05, y: clamp(c.floor + 3, from.y - 0.25 * far, Math.max(from.y + 0.25 * far, c.floor)) });
    }
    const leg = this.plan(from, ends);
    return leg && { ring: { ...c, a: leg.end.a }, leg };
  }

  /** There: down it comes, unless someone is there now. */
  arrive(d, f, over) {
    const g = d.goal, e = d.leg.end, p = g.perch;
    d.leg = null; d.x = e.x; d.y = e.y; d.z = e.z; d.yaw = yawOf(e.h); d.slope = e.slope; d.v = e.v;
    if (g.ring) { this.circle(d, g.ring); return; }
    if ((p.id && !this.standing(p.id)) || this.off(p.x, p.z) < (p.flat || p.wet ? this.K.CLEAR : 0)) { this.onward(d, f, e); return; }
    d.foot = { x: p.x, y: p.y, z: p.z };
    this.start(d, p.wet ? this.K.ACT.settle : this.K.ACT.land, over); this.moving(d, p.wet ? 'settle' : 'land');
  }
  landed(d, f) {
    const p = d.goal.perch;
    if (p.wet) { const a = this.K.PATHS.settle(this.K.LONG.settle)[0]; d.foot = { x: p.x - Math.sin(d.yaw) * a, y: p.y, z: p.z - Math.cos(d.yaw) * a }; }
    Object.assign(d, { perch: p, goal: null, v: 0, slope: 0, worry: 0, fright: 0, face: null });
    this.down(d, f);
    this.start(d, this.idle(d)); this.stand(d);
  }
}
