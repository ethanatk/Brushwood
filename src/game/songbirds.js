// The small birds of the woods: the varied thrush, the Pacific wren and the chestnut-backed chickadee. They live among the trees rather than over them, so they
// fly another way than the big ones (flight.js): short flights from limb to limb, round the trunks, in bursts of beats with the wings shut between.
//
// A pair of thrushes to a piece of forest: they toss the leaves about on its floor, and by first light and dusk he goes up high and sings, one long note at a
// time. A wren to a smaller piece: low down among saplings, dead trees and boulders, bobbing, poking in the moss, and singing for seven seconds without a
// breath. Chickadees go about in a flock of four to seven, from tree to tree, never still, calling to keep together.
//
// All of them mind you less than the big birds do, the wren and the chickadees hardly at all. Go gently or sit still in the woods, and
// they come and have a look at you. By night they sit up in the trees, and in heavy rain they keep low and quiet.
//
// As with the others the host moves them and tells the rest (net.js), and their homes come from the seed.
import { TAU, clamp, endOf, heading, smooth, turnTo, yawOf } from './flight.js';
import { Walkers, level } from './walkers.js';
import { woodsOf } from './woods.js';

// ---------------------------------------------------------------- the clips that move by themselves, as in blender/songbirds.py (tools/checkSongbirds.mjs compares them)
const LONG = { takeoff: 0.5, land: 0.6 }, LEAP = 0.10;
export const TOUCH = 0.38;
function clipsOf(sole) {
  const PATHS = {
    takeoff(t) { const crouch = smooth(0, 0.07, t) * (1 - smooth(0.075, 0.11, t)), q = Math.max(0, t - LEAP); return [1.6 * q + 4 * q * q, sole * (1 - 0.26 * crouch) + 1.3 * q + 0.4 * q * q]; },
    land(t) { const q = Math.min(0, t - TOUCH), sit = smooth(TOUCH - 0.01, TOUCH + 0.05, t) * (1 - smooth(TOUCH + 0.06, TOUCH + 0.17, t)); return [0.8 * q - 5 * q * q, sole * (1 - 0.24 * sit) - 0.25 * q + 0.3 * q * q]; },
  };
  return { PATHS, LONG, SOLE: sole, AFLOAT: 0, LEAVES: endOf(PATHS.takeoff, LONG.takeoff, true), ALIGHTS: endOf(PATHS.land, LONG.land, false) };
}
function kind(sole, KINDS, acts, still, more) {
  const ACTS = ['perch', 'preen', 'hop', 'takeoff', 'flap', 'bound', 'land', ...acts], ACT = Object.fromEntries(ACTS.map((n, i) => [n, i]));
  return { ACTS, ACT, KINDS, STANDS: new Set(['perch', 'preen', 'hop', ...still].map((n) => ACT[n])), ...clipsOf(sole), TURNS: 13, STRAYS: 6, SPACE: 0.25, LEAN: 9, ...more, GAITS: { [ACT.hop]: more.HOP } };
}
/** CELL, LIVED: at most one home to a square so many m wide, and the share of those in the woods that have one · CRUISE: m/s · WAVE: m up and down as it goes along · REACH: m, as the
 *  ravens' (walkers.js) · CLEAR: m, nowhere so near anyone is a place to go to · LOOK: m, how near they come to have a look at someone, [least, most] · HEED: m, from how far ·
 *  TELL: m, a friend no nearer than this isn't told of them. */
export const THRUSH = kind(0.064, ['male', 'female'], ['sing', 'toss'], ['sing', 'toss'], {
  CELL: 150, LIVED: 0.8, WAKE: 230, SLEEP: 290, CRUISE: 9, WAVE: 0.14, HOP: 0.24 * 0.5 / 0.34, REACH: { still: 2.4, walk: 8.5, run: 15, engine: 24, ground: 1, tree: 0.6, shy: 1.5 }, CLEAR: 3.4, LOOK: [3.8, 8.5], HEED: 70, TELL: 220,
});
export const WREN = kind(0.03304, ['adult'], ['sing', 'poke'], ['sing', 'poke'], {
  CELL: 115, LIVED: 0.72, WAKE: 150, SLEEP: 200, CRUISE: 6.5, WAVE: 0.05, HOP: 0.20 * 0.28 / 0.20, REACH: { still: 1.6, walk: 4.5, run: 9, engine: 16, ground: 1, tree: 0.8, shy: 1.4 }, CLEAR: 2, LOOK: [2.2, 5], HEED: 50, TELL: 130,
});
export const CHICKADEE = kind(0.03294, ['adult'], ['call', 'hammer', 'hang'], ['call', 'hammer', 'hang'], {
  CELL: 210, LIVED: 0.85, WAKE: 220, SLEEP: 290, CRUISE: 7, WAVE: 0.11, HOP: 0.22 * 0.27 / 0.20, REACH: { still: 1.4, walk: 3.4, run: 8, engine: 14, ground: 1, tree: 0.9, shy: 1.2 }, CLEAR: 1.5, LOOK: [1.8, 5], HEED: 85, TELL: 95,
});
const G = 9.8, BUSY = 1, TRIES = 9;     // flights planned in one step, at most, and ways tried for each

class Songbirds extends Walkers {
  /** blocks(): [{ x, z, r }], tents, fires and vehicles; the rest as for all (flight.js). */
  constructor(K, game) { super(K, game); this.blocks = game.blocks ?? (() => []); this.woods = woodsOf(game.island); this.thinkIn = 0; this.still = new Map(); }

  // ------------------------------------------------------------ their homes
  * seek(i, j) {
    const { hash } = this.island, K = this.K, s0 = K.CELL * 7;
    if (hash(i, j, s0) > K.LIVED) return null;
    for (let n = 0; n < 5; n++) {
      const x = (i + 0.1 + 0.8 * hash(i, j, s0 + 1 + n)) * K.CELL, z = (j + 0.1 + 0.8 * hash(i, j, s0 + 11 + n)) * K.CELL, s = this.island.sample(x, z);
      if (s.h < 3 || s.h > 700 || s.forest < 0.3 || s.water.depth > -1) continue;
      let trees = 0;
      for (let a = -3; a <= 3; a++) { for (let b = -3; b <= 3; b++) if (this.woods.tree(Math.floor(x / 8) + a, Math.floor(z / 8) + b)) trees++; yield; }
      if (trees >= 8) return { key: `${i},${j}`, x, z, birds: this.who((q) => hash(i, j, s0 + 30 + q)) };
    }
    return null;
  }

  wake(home) {
    const f = { home, birds: [], at: { x: home.x, z: home.z }, odd: null, oddIn: this.any(4, 25), moveIn: this.any(5, 25), mood: this.any(20, 120), sings: this.rand() < this.songful() };
    this.flocks.set(home.key, f);
    home.birds.forEach((b, n) => {
      const d = this.hatch(home, b, n);
      Object.assign(d, { x: home.x, z: home.z, y: this.island.height(home.x, home.z) + 3 });
      const p = this.wish(d, f, false)[0] ?? this.someLimb(home.x, home.z);
      if (!p) return;
      f.birds.push(d); this.put(d, p);
    });
  }
  someLimb(x, z) { for (const r of [12, 25, 40]) { const l = this.woods.around(x, z, r, 1, 30); if (l.length) return l[Math.floor(this.rand() * l.length)]; } return null; }

  /** Put somewhere, as if it had been there all along. */
  put(d, p) {
    Object.assign(d, { perch: p, foot: { x: p.x, y: p.y, z: p.z }, yaw: yawOf(p.along === null || p.flat ? this.any(0, TAU) : p.along + (this.rand() < 0.5 ? 1 : -1) * Math.PI / 2), left: this.any(0.5, 5), rest: this.any(2, 20) });
    this.start(d, this.K.ACT.perch, this.any(0, 8)); this.stand(d);
  }
  stand(d) { d.x = d.foot.x; d.z = d.foot.z; d.y = d.foot.y + this.K.SOLE * d.size; }

  // ------------------------------------------------------------ as time goes
  step(dt, drawn) {
    this.woods.step(); this.walls = null;
    super.step(dt, drawn);
    if ((this.thinkIn -= dt) > 0) return;
    this.thinkIn = 1;
    const ids = new Set();
    for (const p of this.near ?? []) { ids.add(p.id); this.still.set(p.id, (this.pace.get(p.id)?.v ?? 0) < 0.4 && p.mode !== 'tent' ? (this.still.get(p.id) ?? 0) + 1 : 0); }
    for (const id of this.still.keys()) if (!ids.has(id)) this.still.delete(id);
    for (const f of this.flocks.values()) this.think(f);
  }

  /** How ready they are to sing: 0..1, by the hour. First light most of all, and again toward dusk. */
  songful() { const h = this.hour(); return this.night || this.bad ? 0 : Math.max(0.2, 0.85 * smooth(5.2, 5.7, h) * (1 - smooth(7.5, 9.5, h)), 0.6 * smooth(16, 17.2, h)); }

  /** Once a second: what a pair or a flock is about, and whether there's someone to have a look at. */
  think(f) {
    if (f.slept && !this.night) for (const d of f.birds) d.rest = Math.min(d.rest, this.any(0, 90));
    f.slept = this.night;
    if ((f.mood -= 1) <= 0) { f.sings = this.rand() < this.songful(); f.mood = f.sings ? this.any(50, 150) : this.any(40, 130); if (f.sings) for (const d of f.birds) d.rest = Math.min(d.rest, 3); }
    f.oddIn -= 1;
    if (f.odd) {
      const p = this.near.find((q) => q.id === f.odd.id);
      if (!p || this.t > f.odd.until || this.night || this.bad || (this.pace.get(p.id)?.v ?? 0) > 3 || Math.hypot(p.x - f.home.x, p.z - f.home.z) > this.K.HEED + 25) { f.odd = null; f.oddIn = this.any(70, 200); f.moveIn = Math.min(f.moveIn, 4); } else { f.odd.x = p.x; f.odd.y = p.y; f.odd.z = p.z; }
      return;
    }
    if (f.oddIn > 0 || this.night || this.bad) return;
    for (const p of this.near) if ((this.still.get(p.id) ?? 0) > 9 && Math.hypot(p.x - f.home.x, p.z - f.home.z) < this.K.HEED) {
      f.odd = { id: p.id, x: p.x, y: p.y, z: p.z, until: this.t + this.any(50, 120) }; f.sings &&= this.K !== THRUSH; f.moveIn = 0;
      for (const d of f.birds) d.rest = Math.min(d.rest, this.any(1, 8));
      return;
    }
  }

  // ------------------------------------------------------------ one of them
  live(d, f, dt) {
    const { ACT, STANDS } = this.K, was = d.yaw;
    d.since += dt;
    if (STANDS.has(d.act)) { this.nerves(d, dt, f); this.sitting(d, f, dt); }
    else if (d.act === ACT.takeoff) { d.yaw = d.turn[0] + d.turn[1] * smooth(0, LEAP + 0.05, d.since); if (d.since < LEAP + 0.05) this.leap(d); else this.moving(d, 'takeoff', (over) => { d.v = this.K.LEAVES.v; d.leg = d.goal.leg; d.beats = 0; this.start(d, ACT.flap); this.flying(d, f, over); }); }
    else if (d.act === ACT.land) this.moving(d, 'land', () => this.landed(d, f));
    else if (d.flit) this.flitting(d, f, dt);
    else if (d.leg) this.flying(d, f, dt);
    const free = d.leg && (d.act === ACT.flap || d.act === ACT.bound), k = 1 - Math.exp(-dt * this.K.LEAN);
    d.bank += ((free ? clamp(Math.atan((d.v * turnTo(d.yaw - was)) / dt / G), -1, 1) : 0) - d.bank) * k * (free ? 1 : 1.8);
    d.pitch += ((free ? Math.atan(d.slope) * 0.8 : 0) - d.pitch) * k * (free ? 1 : 1.8);
  }
  /** Turning the way it goes as it leaps: along the way it will have gone. */
  leap(d) { const [a, u] = this.K.PATHS.takeoff(d.since), h = heading(d.turn[0] + d.turn[1]); d.x = d.foot.x + Math.cos(h) * a; d.z = d.foot.z + Math.sin(h) * a; d.y = d.foot.y + u * d.size; }

  // ------------------------------------------------------------ places
  /** Is something built or parked there? */
  taken(x, z, room = 0.3) { return (this.walls ??= this.blocks()).some((b) => Math.hypot(b.x - x, b.z - z) < b.r + room); }
  /** Limbs within r m of (x, z), lo to hi m up, that are free: the best first, by good(p), and luck. */
  limbs(d, f, x, z, r, lo, hi, good = () => 0) {
    const eyes = d.from || this.night ? null : f.odd ?? this.near?.find((p) => Math.hypot(p.x - x, p.z - z) < (p.glass ? 90 : 40));         // out where it can be seen, rather, when someone's about, or watches from farther off through binoculars
    return this.woods.around(x, z, r, lo, hi).filter((p) => (p.x - d.x) ** 2 + (p.z - d.z) ** 2 + (p.y - d.y) ** 2 > 0.16 && !(p.id && !this.standing(p.id)) && !(p.bush && this.taken(p.x, p.z, 1.6)) && this.off(p.x, p.z) > this.K.CLEAR * 0.6
      && !f.birds.some((o) => o !== d && Math.hypot((o.goal?.perch ?? o.foot ?? o).x - p.x, (o.goal?.perch ?? o.foot ?? o).z - p.z, (o.goal?.perch ?? o.foot ?? o).y - p.y) < 0.35))
      .map((p) => ({ p, w: this.rand() + good(p) })).sort((a, b) => b.w - a.w).slice(0, eyes ? 40 : 10).map((q) => { if (eyes) q.w += (f.odd ? 1.4 : 0.7) * this.woods.shown(q.p, eyes); return q; }).sort((a, b) => b.w - a.w).slice(0, 10).map((q) => q.p)
      .filter((p) => (p.over ??= p.y - this.island.height(p.x, p.z)) > 0.65).slice(0, 6);                 // (p.high is a guess, and by a cliff a bad one)
  }
  /** Places on the ground r0 to r1 m from (x, z). */
  floor(x, z, r0, r1, most = 3, eyes = null) {
    const out = [];
    for (let k = 0; k < (eyes ? 40 : 18) && out.length < most + (eyes ? 14 : 5); k++) {
      const a = this.any(0, TAU), r = this.any(r0, r1), px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, s = this.island.sample(px, pz), y = s.h;
      if (y < 1 || s.water.depth > -0.4 || this.off(px, pz) < this.K.CLEAR || this.taken(px, pz, 0.7) || !level(this.island, px, pz, 0.6, 0.5) || this.woods.trunkAt(px, y, pz, 0.35, this.standing)) continue;
      out.push({ x: px, y, z: pz, high: 0, along: null, thick: 1, id: null, flat: true, bush: false, open: this.woods.open(px, y, pz, eyes) });
    }
    return out.sort((p, q) => q.open - p.open).slice(0, most);                 // out from under the ferns, where it can be seen
  }
  /** m from whoever it's fleeing to p, less what it is now: how much better off it would be there. */
  gains(d, p) { return d.from ? Math.hypot(p.x - d.from.x, p.z - d.from.z) - Math.hypot(d.x - d.from.x, d.z - d.from.z) : 0; }
  /** Somewhere about `far` m off, not straying more than `range` from (x, z). */
  stroll(d, at, far, range) {
    const a = this.any(0, TAU), x = d.x + Math.cos(a) * far, z = d.z + Math.sin(a) * far, m = Math.hypot(x - at.x, z - at.z);
    return m < range ? { x, z } : { x: at.x + ((x - at.x) / m) * range * this.rand(), z: at.z + ((z - at.z) / m) * range * this.rand() };
  }
  /** Round about whoever they've come to look at. */
  beside(o, more = 0) { const a = this.any(0, TAU), r = this.any(...this.K.LOOK) + more; return { x: o.x + Math.cos(a) * r, z: o.z + Math.sin(a) * r }; }

  // ------------------------------------------------------------ off, and there again
  leave(d, f, fled) {
    if (this.busy >= BUSY) return false;
    this.busy++; this.tries = TRIES;
    const E = this.K.LEAVES, places = this.wish(d, f, fled);
    if (fled && places.length < 4) places.push(...this.floor(d.x, d.z, 9, 22, 6).sort((p, q) => this.gains(d, q) - this.gains(d, p)));
    for (const p of places.slice(0, 5)) {
      const dx = p.x - d.foot.x, dz = p.z - d.foot.z, m = Math.hypot(dx, dz), h = Math.atan2(dz, dx);
      if (Math.hypot(m, p.y - d.foot.y) < 2.9) {
        if (this.blocked([d.foot.x, d.foot.y + 0.1, d.foot.z], [p.x, p.y + 0.1, p.z])) continue;
        const go = Math.hypot(m, p.y - d.foot.y), to = this.settleOn(p, m > 0.25 ? h : heading(d.yaw));
        this.off_(d); d.goal = { perch: p }; d.flit = { from: { ...d.foot }, to: p, long: 0.14 + go / 3.6, yaw: d.yaw, on: turnTo(yawOf(h) - d.yaw), then: to, up: 0.05 + 0.05 * go }; d.beats = 0; this.start(d, this.K.ACT.flap);
        return true;
      }
      if (m < 2.7) continue;                                                       // straight up or down: no way to fly it
      for (const turn of [0, 0.7, -0.7]) {
        const a = h + turn, from = { x: d.foot.x + Math.cos(a) * E.a, y: d.foot.y + E.u * d.size, z: d.foot.z + Math.sin(a) * E.a, h: a, slope: E.slope };
        if (this.blocked([d.foot.x, d.foot.y + 0.1, d.foot.z], [from.x, from.y, from.z])) continue;
        const leg = this.wayTo(from, p, d.size);
        if (!leg) continue;
        this.off_(d); d.goal = { perch: p, leg }; d.turn = [d.yaw, turnTo(yawOf(a) - d.yaw)]; this.start(d, this.K.ACT.takeoff);
        return true;
      }
    }
    return false;
  }
  off_(d) { Object.assign(d, { perch: null, face: null, shy: null, flit: null, leg: null }); }

  /** Which way it would face there, coming along heading h: across the twig. */
  settleOn(p, h) { if (p.along === null) return h; const a = p.along + Math.PI / 2; return Math.cos(a - h) > 0 ? a : a + Math.PI; }

  /** Anything between two points near each other? */
  blocked(a, b) {
    const n = Math.max(Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 0.6), 2);
    for (let k = 1; k < n; k++) { const u = k / n, x = a[0] + (b[0] - a[0]) * u, y = a[1] + (b[1] - a[1]) * u, z = a[2] + (b[2] - a[2]) * u; if (this.hits(x, y, z, 0.08, 0.02)) return true; }
    return false;
  }
  hits(x, y, z, room, over) { const g = this.island.height(x, z); return y < g + over || (y < g + 2.4 && this.taken(x, z)) || this.woods.trunkAt(x, y, z, room, this.standing); }

  /** A curve from `from` (off its perch, already flying) to where the landing on p begins, clear of trunks and ground: { P: [[x, y, z, heading], …], S: m along at each, L, end }, or null. */
  wayTo(from, p, size) {
    const E = this.K.ALIGHTS, straight = Math.atan2(p.z - from.z, p.x - from.x), ways = [];
    if (p.along === null) ways.push(straight, straight + 0.7, straight - 0.7);
    else { const a = this.settleOn(p, straight), off = turnTo(straight - a), b = a + clamp(off, -0.45, 0.45); ways.push(b, a, ...(Math.abs(off) > 1.1 ? [a + Math.PI] : [])); }
    for (const h of ways) {
      if ([1, 0.75, 0.5, 0.2].some((u) => { const q = -u * TOUCH; return this.island.height(p.x + Math.cos(h) * (0.8 * q - 5 * q * q), p.z + Math.sin(h) * (0.8 * q - 5 * q * q)) > p.y - 0.25 * q + 0.3 * q * q - 0.01; })) continue;      // a bank in the way
      const end = { x: p.x + Math.cos(h) * E.a, y: p.y + E.u * size, z: p.z + Math.sin(h) * E.a, h, v: E.v, slope: E.slope };
      const m = Math.hypot(end.x - from.x, end.y - from.y, end.z - from.z), k = clamp(m, 1, 9), n = Math.max(Math.ceil(m / 0.45), 4);
      for (const lift of [0, 1.2]) {
        if (this.tries-- <= 0) return null;
        const P = [], S = [0];
        let ok = true;
        for (let i = 0; i <= n && ok; i++) {
          const u = i / n, v = 1 - u, A = v * v * (1 + 2 * u), B = u * u * (3 - 2 * u), C = u * v * v * k, D = -u * u * v * k, over = lift * 4 * u * v;
          const q = [A * from.x + B * end.x + C * Math.cos(from.h) + D * Math.cos(h), A * from.y + B * end.y + C * from.slope + D * end.slope + over, A * from.z + B * end.z + C * Math.sin(from.h) + D * Math.sin(h), 0];
          if (i) { const w = P[i - 1]; S.push(S[i - 1] + Math.hypot(q[0] - w[0], q[1] - w[1], q[2] - w[2])); }
          P.push(q);
          const near = Math.min(i, n - i) * (m / n);
          if (i && i < n && this.hits(q[0], q[1], q[2], Math.min(0.12 + 0.05 * near, 0.35), Math.min(0.06 + 0.12 * near, 0.35))) ok = false;
        }
        if (!ok) continue;
        P.forEach((q, i) => { const a = P[Math.max(i - 1, 0)], b = P[Math.min(i + 1, n)]; q[3] = i === 0 ? from.h : i === n ? h : Math.atan2(b[2] - a[2], b[0] - a[0]); });
        if (P.some((q, i) => i && Math.abs(turnTo(q[3] - P[i - 1][3])) > 0.5)) break;                       // too tight a turn
        return { P, S, L: S[n], end, s: 0, i: 0 };
      }
    }
    return null;
  }

  /** Along its curve. Going any distance it goes up and down: beating its wings, up; shut, over and down. */
  flying(d, f, dt) {
    const l = d.leg, { ACT, CRUISE, WAVE } = this.K, left = l.L - l.s, was = d.y;
    d.v = Math.min(d.v + 11 * dt, CRUISE, Math.sqrt(l.end.v ** 2 + 2 * 9 * Math.max(left, 0)));
    l.s += d.v * dt; d.beats += dt;
    if (l.s >= l.L) {
      const over = (l.s - l.L) / d.v, p = d.goal.perch, e = l.end;
      d.foot = { x: p.x, y: p.y, z: p.z }; d.leg = null; d.yaw = yawOf(e.h);
      this.start(d, ACT.land, over); this.moving(d, 'land');
      return;
    }
    while (l.S[l.i + 1] < l.s) l.i++;
    const a = l.P[l.i], b = l.P[l.i + 1], u = (l.s - l.S[l.i]) / (l.S[l.i + 1] - l.S[l.i]), phase = (d.beats / 0.62) % 1, far = l.L > 7;
    const bob = far ? -WAVE * Math.cos(TAU * (phase - 0.29)) * clamp(Math.min(l.s, l.L - l.s) / 2.5) : 0;
    d.x = a[0] + (b[0] - a[0]) * u; d.y = a[1] + (b[1] - a[1]) * u + bob; d.z = a[2] + (b[2] - a[2]) * u; d.yaw = yawOf(a[3] + turnTo(b[3] - a[3]) * u);
    if (dt > 0) d.slope = clamp((d.y - was) / (d.v * dt), -1.2, 1.2);
    const act = far && phase > 0.58 && l.L - l.s > 1.6 && l.s > 1 ? ACT.bound : ACT.flap;
    if (act !== d.act) this.start(d, act);
  }

  /** From one twig to another close by: a flutter, no more. */
  flitting(d, f, dt) {
    const w = d.flit, u = clamp(d.since / w.long), e = u * u * (3 - 2 * u), size = this.K.SOLE * d.size;
    d.x = w.from.x + (w.to.x - w.from.x) * e; d.z = w.from.z + (w.to.z - w.from.z) * e; d.y = w.from.y + (w.to.y - w.from.y) * e + w.up * 4 * u * (1 - u) + size;
    const there = w.yaw + w.on; d.yaw = u < 0.5 ? w.yaw + w.on * smooth(0, 0.4, u) : there + turnTo(yawOf(w.then) - there) * smooth(0.6, 1, u);
    if (u < 1) return;
    d.flit = null; d.foot = { x: w.to.x, y: w.to.y, z: w.to.z }; d.yaw = yawOf(w.then);
    this.landed(d, f);
  }

  landed(d, f) { Object.assign(d, { perch: d.goal.perch, goal: null, leg: null, v: 0, slope: 0, worry: 0, fright: 0, face: null }); this.start(d, this.K.ACT.perch); this.stand(d); this.down(d, f); }

  // ------------------------------------------------------------ at rest
  next(d, f) {
    const { ACT } = this.K;
    if (d.rest <= 0) { if (this.leave(d, f, false)) return; d.rest = 2; }
    if (d.act !== ACT.perch) { d.left = this.pause(d); this.start(d, ACT.perch); return; }
    if (this.night) { d.left = this.any(8, 25); return; }
    this.does(d, f);
  }
  does_(d, name, s) { d.left = s; this.start(d, this.K.ACT[name]); }
  /** Hops about, n hops; T: s for one. */
  hops(d, n, T) { d.face = this.any(0, TAU); d.left = n * T; this.start(d, this.K.ACT.hop); }
  /** Round the other way on its twig. */
  about(d) { if (!d.perch.flat) d.face = turnTo(d.yaw + Math.PI); }
  pause() { return this.any(1, 4); }
}

// ---------------------------------------------------------------- the thrushes
export class Thrushes extends Songbirds {
  constructor(game) { super(THRUSH, game); }
  who(luck) { return [{ kind: 'male', size: 1 + 0.05 * luck(0) }, { kind: 'female', size: 0.95 + 0.05 * luck(1) }]; }

  wish(d, f, fled) {
    const H = f.home, o = f.odd;
    if (fled) { const good = (p) => clamp(this.gains(d, p) / 6, -2, 2); return this.limbs(d, f, d.x, d.z, 26, 2.5, 11, good); }
    if (this.night) return this.limbs(d, f, H.x, H.z, 22, 5, 14);
    if (this.bad) return this.limbs(d, f, H.x, H.z, 20, 1.5, 6);
    if (f.sings && d.kind === 'male') return this.limbs(d, f, H.x, H.z, 32, 6, 21, (p) => 0.08 * p.high);
    const at = o ? this.beside(o) : this.stroll(d, H, this.any(5, 16), 38);
    const down = o ? this.floor(o.x, o.z, ...this.K.LOOK, 3, o) : this.floor(at.x, at.z, 0, 6), up = this.limbs(d, f, at.x, at.z, 9, 1, 6);
    return d.perch?.flat && this.rand() < 0.35 ? up.concat(down) : down.concat(up);
  }
  down(d, f) {
    d.left = this.any(0.5, 1.6);
    d.rest = this.night ? this.any(500, 1500) : this.bad ? this.any(60, 200) : d.perch.flat ? this.any(20, 60) : f.sings && d.kind === 'male' ? this.any(40, 110) : this.any(5, 18);
  }
  does(d, f) {
    const r = this.rand(), sings = f.sings && d.kind === 'male' && !d.perch.flat && d.perch.high > 5;
    if (sings) { if (this.t - d.said > 6 && r < 0.75) { d.said = this.t; this.does_(d, 'sing', 3); } else d.left = this.any(1.5, 5); return; }
    if (d.perch.flat) { if (r < 0.42) this.does_(d, 'toss', 5); else if (r < 0.88) this.hops(d, 1 + Math.floor(this.rand() * 4), 0.3444); else d.left = this.any(1.5, 4); return; }
    if (r < 0.2) this.does_(d, 'preen', 5); else { if (r < 0.45) this.about(d); d.left = this.any(2, 6); }
  }
}

// ---------------------------------------------------------------- the wrens
export class Wrens extends Songbirds {
  constructor(game) { super(WREN, game); }
  who(luck) { return [{ kind: 'adult', size: 0.97 + 0.06 * luck(0) }]; }

  wish(d, f, fled) {
    const H = f.home, o = f.odd;
    if (fled) { const good = (p) => clamp(this.gains(d, p) / 3, -2, 2) - 0.12 * p.high; return this.limbs(d, f, d.x, d.z, 13, 0.7, 6, good); }
    if (this.night) return this.limbs(d, f, H.x, H.z, 20, 1.5, 7);
    if (f.sings && !this.bad) { const at = this.stroll(d, H, this.any(4, 14), 28); return this.limbs(d, f, at.x, at.z, 12, 0.8, 7, (p) => (p.id ? 0.9 : 0) + (p.bush ? 0.3 : 0)); }
    const at = o ? this.beside(o) : this.stroll(d, H, this.any(2, 9), 30), down = this.floor(at.x, at.z, 0, 3, 2, o), up = this.limbs(d, f, at.x, at.z, 6, 0.7, 4, (p) => -0.25 * p.high + (p.bush || p.id ? 0.4 : 0));
    return this.rand() < (this.bad ? 0.15 : 0.42) ? down.concat(up) : up.concat(down);
  }
  down(d, f) { d.left = this.any(0.3, 1.2); d.rest = this.night ? this.any(500, 1500) : this.bad ? this.any(60, 200) : f.sings ? this.any(18, 60) : this.any(4, 16); }
  pause(d) { return d.perch.flat ? this.any(0.4, 1.6) : this.any(0.8, 3); }
  does(d, f) {
    const r = this.rand();
    if (f.sings && !d.perch.flat && this.t - d.said > 11) { if (r < 0.6) { d.said = this.t; this.does_(d, 'sing', 7); return; } }
    if (r < 0.4) this.does_(d, 'poke', r < 0.2 ? 4 : 2); else if (r < 0.75 && d.perch.flat) this.hops(d, 1 + Math.floor(this.rand() * 5), 0.2);
    else if (r > 0.94) this.does_(d, 'preen', 5); else { if (r > 0.8) this.about(d); d.left = this.any(0.6, 2.2); }
  }
}

// ---------------------------------------------------------------- the chickadees
export class Chickadees extends Songbirds {
  constructor(game) { super(CHICKADEE, game); }
  who(luck) { return Array.from({ length: 4 + Math.floor(luck(0) * 4) }, (_, n) => ({ kind: 'adult', size: 0.96 + 0.08 * luck(n + 1) })); }

  /** The flock moves on together, a tree or two at a time, and each goes after the rest when it's ready. */
  think(f) {
    super.think(f);
    if (this.night) { f.at = { x: f.home.x, z: f.home.z }; return; }
    if ((f.moveIn -= 1) > 0) return;
    f.moveIn = f.odd ? this.any(12, 28) : this.any(14, 42);
    for (let k = 0; k < 12; k++) {
      const a = this.any(0, TAU), r = this.any(8, 20), o = f.odd, q = o ? this.beside(o, Math.max(k - 4, 0) * 2.2) : { x: f.at.x + Math.cos(a) * r, z: f.at.z + Math.sin(a) * r }, m = Math.hypot(q.x - f.home.x, q.z - f.home.z);
      // (whoever sits in a clearing is looked at from the trees round it)
      if (!o && m > 85 && m > Math.hypot(f.at.x - f.home.x, f.at.z - f.home.z)) continue;
      if (this.woods.around(q.x, q.z, 6, 1, 14).length < 4) continue;
      f.at = { x: q.x, z: q.z }; break;
    }
    for (const d of f.birds) if (Math.hypot(d.x - f.at.x, d.z - f.at.z) > 7) d.rest = Math.min(d.rest, this.any(0, 7));
  }
  wish(d, f, fled) {
    if (fled) { const good = (p) => clamp(this.gains(d, p) / 3, -2, 2); return this.limbs(d, f, d.x, d.z, 12, 1.5, 12, good); }
    if (this.night) return this.limbs(d, f, f.home.x, f.home.z, 9, 3, 10);
    const near = Math.hypot(d.x - f.at.x, d.z - f.at.z) < 7;
    return this.limbs(d, f, near ? d.x : f.at.x, near ? d.z : f.at.z, near ? this.any(1.5, 5) : 6, 1, f.odd ? 6 : this.bad ? 7 : 13, (p) => (f.odd ? -0.22 * p.high : 0) - (near ? 0.12 * Math.hypot(p.x - f.at.x, p.z - f.at.z) : 0));
  }
  down(d) { d.left = this.any(0.25, 1); d.rest = this.night ? this.any(500, 1500) : this.bad ? this.any(15, 50) : this.any(2, 11); }
  pause() { return this.any(0.3, 1.4); }
  does(d) {
    const r = this.rand();
    if (r < 0.10 && this.t - d.said > 9) { d.said = this.t; this.does_(d, 'call', 2); }
    else if (r < 0.26 && d.perch.along !== null && d.perch.thick < 0.07) { d.rest = Math.max(d.rest, 3); this.does_(d, 'hang', this.any(3, 7)); }
    else if (r < 0.40) { d.rest = Math.max(d.rest, 5); this.does_(d, 'hammer', 5); }
    else if (r < 0.45) this.does_(d, 'preen', 5); else { if (r < 0.75) this.about(d); d.left = this.any(0.4, 1.8); }
  }
}
