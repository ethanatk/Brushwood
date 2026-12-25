// The ravens. A pair to a piece of country, wherever there is any: they keep to the tops of the tallest trees, and the open ground
// between, and croak and knock to one another. Playing in the wind they roll right over in the air.
//
// They want to know what you're up to. Make camp, or sit still a while, and before long there's one in a tree nearby with its head
// on one side; then on the ground a few yards off, hopping about, looking you over. They touch nothing and want nothing. Go up
// to one and it hops away; go nearer and it flies, though not far. After a while they've seen enough, and go home.
import { DEAD, TREE_CELL } from '../world/trees.js';
import { TAU, air, topOf } from './flight.js';
import { Walkers, clipsOf, level } from './walkers.js';

export const KINDS = ['adult'];
export const ACTS = ['perch', 'call', 'tok', 'preen', 'peck', 'walk', 'hop', 'takeoff', 'flap', 'soar', 'tumble', 'land'];
export const ACT = Object.fromEntries(ACTS.map((n, i) => [n, i]));
const LASTS = { call: 3, tok: 2.4, preen: 7, peck: 4, tumble: 1.8 };      // s
const CELL = 700, LIVED = 0.88, ROAM = 115;      // m: at most a pair to a square this wide, and that share of them have one; how far from the middle of it their places are
const NOTICE = 480;                     // m: from how far off they come to look at someone
export const K = {
  ACT, ACTS, KINDS, STANDS: new Set([ACT.perch, ACT.call, ACT.tok, ACT.preen, ACT.peck, ACT.walk, ACT.hop]), ...clipsOf(0.18),
  CELL, WAKE: 560, SLEEP: 760, CRUISE: 12, SLOW: 8, FAST: 15.5, RADIUS: 13, STEEP: 0.45, TREES: 27, OPEN: 5, LEAN: 4, TOP: [8, 55], GAP: 4.5, SAG: 0.3,
  GAITS: { [ACT.walk]: 0.55, [ACT.hop]: 0.84 }, STRAYS: 5, CLEAR: 5,
  REACH: { still: 2.6, walk: 8, run: 16, engine: 22, ground: 1.15, tree: 0.7, shy: 1.5 },
};

export class Ravens extends Walkers {
  /** camps(): [{ x, z, fire }], the burning fires and tents; the rest as for all (flight.js). */
  constructor(game) { super(K, game); this.camps = game.camps ?? (() => []); this.still = new Map(); this.seen = new Map(); this.wonderIn = 0; this.scouting = null; }

  // ------------------------------------------------------------ their ground
  * seek(i, j) {
    const isl = this.island, { hash } = isl;
    if (hash(i, j, 900) > LIVED) return null;
    for (let n = 0; n < 6; n++) {
      const at = { x: (i + 0.15 + 0.7 * hash(i, j, 901 + n)) * CELL, z: (j + 0.15 + 0.7 * hash(i, j, 911 + n)) * CELL }, s = isl.sample(at.x, at.z);
      if (s.h < 1.5 || s.h > 900 || s.water.depth > -1) continue;
      const A = air(isl), perches = [], ground = [];
      yield* this.trees(A, at.x, at.z, 0, ROAM, 7, 22, perches, (p, t) => p.y - at.y0 + (t.kind === DEAD ? 14 : 0) + 6 * hash(Math.round(p.x), Math.round(p.z), 921), at);
      for (let k = 0; k < 40 && ground.length < 4; k++) {
        const a = hash(i * 31 + k, j, 922) * TAU, r = ROAM * Math.sqrt(hash(i, j * 31 + k, 923));
        this.open(A, at.x + Math.cos(a) * r, at.z + Math.sin(a) * r, ground, 18);
        yield;
      }
      if (perches.length + ground.length < 4) continue;
      const birds = [{ kind: 'adult', size: 1.03 }, { kind: 'adult', size: 0.97 }];
      return { key: `${i},${j}`, x: at.x, z: at.z, perches, ground, birds };
    }
    return null;
  }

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

  /** Puts (x, z) in `out` if it's open, level ground one can fly down to. */
  open(A, x, z, out, apart) {
    const s = this.island.sample(x, z), y = s.h;
    if (y < 0.6 || s.water.depth > -0.4 || !level(this.island, x, z, 2, 0.7) || out.some((q) => Math.hypot(q.x - x, q.z - z) < apart)) return;
    const c = Math.floor(x / TREE_CELL), d = Math.floor(z / TREE_CELL);
    for (let a = c - 1; a <= c + 1; a++) for (let b = d - 1; b <= d + 1; b++) { const t = A.tree(a, b); if (t && Math.hypot(t.x - x, t.z - z) < 2.5) return; }
    const ways = A.lines(x, y, z, true, true);
    if (ways.length) out.push({ x, y, z, id: null, low: true, flat: true, ways });
  }

  wake(home) {
    const f = { home, birds: [], odd: null, oddIn: this.any(8, 40) }, night = this.dark();
    this.flocks.set(home.key, f);
    home.birds.forEach((b, n) => {
      const d = this.hatch(home, b, n);
      f.birds.push(d);
      const all = this.free(f, d, home.perches.concat(home.ground)), high = all.filter((p) => !p.flat), q = high.length && (night || this.rand() < 0.75) ? high : all;
      if (!night && !this.rough() && this.rand() < 0.25) {
        const c = this.thermal(f), a = this.any(0, TAU);
        this.circle(d, { ...c, a, until: this.any(10, 40) }); d.x = c.x + Math.cos(a) * c.r; d.z = c.z + Math.sin(a) * c.r; d.y = c.floor + this.any(2, 30);
      } else this.sit(d, q[Math.floor(this.rand() * q.length)], this.any(4, 40));
    });
  }
  free(f, d, list) { return list.filter((p) => (!p.id || this.standing(p.id)) && !f.birds.some((o) => o !== d && (o.perch === p || o.goal?.perch === p))); }

  // ------------------------------------------------------------ what they've noticed
  step(dt, drawn) {
    super.step(dt, drawn);
    if (this.scouting) {                                                         // looking a place over: a little each time
      const until = performance.now() + 1, S = this.scouting;
      let r;
      do r = S.g.next(); while (!r.done && performance.now() < until);
      if (r.done) { this.seen.set(S.key, r.value); this.scouting = null; if (this.seen.size > 40) this.seen.delete(this.seen.keys().next().value); }
    }
    if ((this.wonderIn -= dt) > 0) return;
    this.wonderIn = 1;
    const what = this.sights();
    for (const f of this.flocks.values()) this.wonder(f, what);
  }

  /** What there is to look at: camps with someone there, and whoever has been still a while. */
  sights() {
    const out = [], camps = this.camps();
    for (const p of this.near) {
      const c = camps.filter((q) => Math.hypot(q.x - p.x, q.z - p.z) < 40).sort((a, b) => (b.fire ? 1 : 0) - (a.fire ? 1 : 0))[0], v = this.pace.get(p.id)?.v ?? 0;
      const s = v < 0.25 && p.mode !== 'tent' ? (this.still.get(p.id) ?? 0) + 1 : 0;
      this.still.set(p.id, s);
      if (c) out.push({ x: c.x, z: c.z }); else if (s > 18) out.push({ x: p.x, z: p.z });
    }
    return out;
  }

  wonder(f, what) {
    f.oddIn -= 1;
    if (f.odd) {
      const o = f.odd;
      o.spots ??= this.seen.get(o.key) ?? null;
      if (!o.spots && !this.scouting) this.scouting = { key: o.key, g: this.scout(o.x, o.z) };
      if (this.t > o.until || this.night || this.bad || !what.some((w) => Math.hypot(w.x - o.x, w.z - o.z) < 25)) {
        f.odd = null; f.oddIn = o.met ? this.any(120, 300) : this.any(3, 12);      // they've seen enough; or it was gone before they got there
        for (const d of f.birds) if (d.perch?.look) d.rest = Math.min(d.rest, this.any(2, 25));
      } else if (o.spots && !o.told) { o.told = true; f.birds.forEach((d, k) => { if (d.perch) d.rest = Math.min(d.rest, this.any(0, 5) + 12 * k); }); }
      return;
    }
    if (f.oddIn > 0 || this.night || this.bad) return;
    const o = what.filter((w) => Math.hypot(w.x - f.home.x, w.z - f.home.z) < NOTICE && ![...this.flocks.values()].some((g) => g.odd && Math.hypot(g.odd.x - w.x, g.odd.z - w.z) < 60))[0];
    if (o) f.odd = { x: o.x, z: o.z, key: `${Math.round(o.x / 8)},${Math.round(o.z / 8)}`, until: this.t + this.any(110, 230), spots: null };
  }

  /** From where one can look at (x, z): { trees, ground }. */
  * scout(x, z) {
    const A = air(this.island), trees = [], ground = [];
    yield* this.trees(A, x, z, 13, 52, 4, 22, trees, (p, t, m) => -Math.abs(m - 24) - 0.5 * Math.max(p.y - this.island.height(x, z) - 14, 0) + (t.kind === DEAD ? 25 : 0));
    for (let k = 0; k < 44 && ground.length < 4; k++) { const a = k * 2.4, r = 8.5 + 6.5 * (k / 44); this.open(A, x + Math.cos(a) * r, z + Math.sin(a) * r, ground, 4); yield; }
    for (const p of trees.concat(ground)) p.look = true;
    return { trees, ground };
  }

  // ------------------------------------------------------------ what next
  say(d, act = ACT.call) { d.said = this.t; d.left = LASTS[ACTS[act]]; this.start(d, act); }

  next(d, f) {
    const late = this.night || this.bad, home = !d.perch.look, flat = d.perch.flat;
    if (d.rest <= 0 && !(late && home && !flat)) { if (this.leave(d, f, false)) return; d.rest = 3; }
    if (d.act !== ACT.perch) { d.left = flat ? this.any(0.6, 2.4) : this.any(2, 7); this.start(d, ACT.perch); return; }
    const o = f.odd, at = o && d.perch.look ? Math.atan2(d.x - o.x, d.z - o.z) : null, r = this.rand();
    if (this.night) { d.left = this.any(8, 20); return; }
    if (flat) {
      if (r < 0.5) {                                                             // nearer, for a better look; or just about
        const close = at !== null && this.off(d.x, d.z) > 6.5 && Math.hypot(d.x - o.x, d.z - o.z) > 4;
        d.face = close && this.rand() < 0.6 ? at + this.any(-0.5, 0.5) : this.any(0, TAU);
        const hops = this.rand() < 0.55; d.left = hops ? 0.5 * Math.ceil(this.any(0.5, 4)) : this.any(0.8, 2.6); this.start(d, hops ? ACT.hop : ACT.walk);
      } else if (r < 0.72) { d.left = LASTS.peck; this.start(d, ACT.peck); }
      else if (r < 0.82 && this.t - d.said > 12) this.say(d, ACT.tok);
      else { if (at !== null) d.face = at + this.any(-0.4, 0.4); d.left = this.any(1.5, 4); }
      return;
    }
    if (at !== null && this.rand() < 0.6) d.face = at + this.any(-0.5, 0.5);
    if (r < 0.2 && this.t - d.said > 14) this.say(d); else if (r < (at === null ? 0.32 : 0.45) && this.t - d.said > 8) this.say(d, ACT.tok);
    else if (r < 0.62 && at === null) { d.left = LASTS.preen; this.start(d, ACT.preen); } else d.left = this.any(3, 9);
  }

  choose(d, f, from, fled = false) {
    const late = this.night || this.bad, H = f.home, O = !late && f.odd?.spots, mix = (list, w) => this.free(f, d, list).filter((p) => p !== d.perch && p !== d.last).map((p) => ({ p, w: this.rand() + w(p) })).filter((q) => q.w > -5).sort((a, b) => b.w - a.w).map((q) => q.p);
    const shy = (p) => { const m = this.off(p.x, p.z); return m < (p.flat ? 7 : 3) ? -9 : fled ? Math.min(m, 40) / 25 : 0; };
    let g = null;
    if (O && (!fled || this.rand() < 0.7)) {
      const down = !fled && d.sat === f.odd && this.rand() < 0.88, t = mix(O.trees, shy), s = mix(O.ground, shy);
      g = this.toPlace(d, from, down || !t.length ? s.concat(t) : t.concat(fled ? [] : s));
      if (g) return g;
    }
    const r = this.rand(), soar = !late && r < 0.3 * this.fair() + (fled ? 0.1 : 0);
    if (soar && (g = this.toRing(from, { ...this.thermal(f), until: this.any(14, 45) }))) return g;
    const trees = mix(H.perches, (p) => shy(p) - (late && p.low ? 1 : 0)), ground = mix(H.ground, shy);
    g = this.toPlace(d, from, late || fled || r < 0.78 ? trees.concat(ground) : ground.concat(trees), 4);
    return g ?? (late ? null : this.toRing(from, { ...this.thermal(f), until: this.any(10, 25) }));
  }

  /** Somewhere to go round: over home, or for choice over whoever is about. */
  thermal(f) {
    const H = f.home, r = this.any(17, 30);
    let x = H.x + this.any(-60, 60), z = H.z + this.any(-60, 60), n = null, m = 300;
    for (const p of this.near ?? []) { const q = Math.hypot(p.x - x, p.z - z); if (q < m) { m = q; n = p; } }
    if (n) { const pull = Math.min(this.any(0.3, 0.9), 180 / Math.max(m, 1)); x += (n.x - x) * pull; z += (n.z - z) * pull; }
    return { x, z, r, dir: this.rand() < 0.5 ? 1 : -1, floor: this.floorOf(x, z, r) };
  }

  down(d, f) {
    const p = d.perch;
    d.last = null; d.sat = p.look ? f.odd : null; if (d.sat) d.sat.met = true;
    d.rest = p.look ? (p.flat ? this.any(18, 50) : this.any(10, 26)) : p.flat ? this.any(15, 50) : this.any(25, 90);
    d.left = this.any(0.8, 3);
    if (!p.flat && !this.night && this.rand() < 0.45) d.left = 0.4;
  }

  // ------------------------------------------------------------ at play in the air
  tumbles(d, dt) {
    if (d.act === ACT.tumble) { if (d.since >= LASTS.tumble) { d.wing = 0; this.start(d, ACT.soar); } return; }
    if (d.act === ACT.soar && d.since > 1.2 && this.rand() < dt * 0.07 && !this.bad && d.y > this.need(d.x, d.z, 1e3) + 1) { d.wing = -LASTS.tumble; this.start(d, ACT.tumble); }
  }
  flying(d, f, dt) { super.flying(d, f, dt); if (d.leg && d.leg.L - d.leg.s > 40) this.tumbles(d, dt); else if (d.act === ACT.tumble && d.since >= LASTS.tumble) this.start(d, ACT.soar); }
  soaring(d, f, dt) { super.soaring(d, f, dt); if (d.ring) this.tumbles(d, dt); }
}
