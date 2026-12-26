// The bald eagles. A pair to a stretch of shore, and sometimes a young one, brown all over, that nobody has chased off yet. Each
// stretch has its perches (the tops of firs that stand clear, and dead trees), its flat places on the beach, and its fishing
// water, all worked out from the seed: so they're found in the same place each time, and players can learn where to look.
//
// Most of the day an eagle sits. It looks about, sees to its feathers, calls to its mate; then it's off to another tree, or up
// in wide circles over the shore, or down along the water with its feet out for a fish, which it takes to a perch and eats.
// They sit out the dark and bad weather high in a fir.
//
// People hardly trouble them. Walk under the tree and one only looks down; those low down or on the beach let you come
// fairly near, and then they simply go and sit somewhere else. They never come at anyone.
//
// How they fly is flight.js, which they share with the island's other birds; what's here is how they live.
// How they look is render/eagleView.js.
import { TREE_CELL, DEAD } from '../world/trees.js';
import { TAU, Flyers, air, clamp, endOf, heading, smooth, topOf, yawOf } from './flight.js';
import { seems } from './canoe.js';
export { along, curves, moment } from './flight.js';

const CELL = 620;                       // m: at most one stretch to a square this wide
const TRIES = 14;                       // places looked at in a square
const ROAM = 105;                       // m: perches are within this of the middle of it
export const WAKE = 620, SLEEP = 760;   // m from the nearest player: they're there from this near, and until this far
export const KINDS = ['adult', 'young'];
export const ACTS = ['perch', 'call', 'preen', 'eat', 'walk', 'takeoff', 'flap', 'soar', 'strike', 'land'];
export const ACT = Object.fromEntries(ACTS.map((n, i) => [n, i]));
const STANDS = new Set([ACT.perch, ACT.call, ACT.preen, ACT.eat, ACT.walk]);
export const stands = (act) => STANDS.has(act);

// the clips that move by themselves (blender/eagle_moves.py): how long, and when what matters happens in them
export const SOLE = 0.334;              // m from the middle of the trunk down to what it stands on
export const TAKEOFF = 1.7, LAND = 2.3, TOUCH = 1.3, STRIKE = 2.4, SNATCH = 0.46 * 2.4;      // s
const PREEN = 9, CALL = 4, MEAL = 40;   // s
const WALKS = 0.42;                     // m/s, on the ground

// how near they let you come, in metres straight to them, by what you're doing (the slower you walk, the nearer); × more when they're low down, and on the ground
const REACH = { still: 4, walk: 10, run: 17, engine: 24 };
const LOWER = 1.7, GROUND = 2.4;

const CRUISE = 13, RADIUS = 27;         // m/s; m: the tightest they turn
const STEEP = 0.36;                     // m up or down to a metre along, at most
const TREES = 29, OPEN = 5;             // m kept above the ground: in the woods, and where there are none

// ---------------------------------------------------------------- the clips that move
/** Where the trunk is at t s into one of them: [m ahead, m up], from the feet's place on the perch, or from the fish at the surface.
 *  flat: landing on the ground, to which it comes down (to a perch it comes up from a little below). */
export const PATHS = {
  takeoff(t) {
    const crouch = smooth(0, 0.26, t) * (1 - smooth(0.32, 0.44, t)), q = Math.max(0, t - 0.42);
    return [-0.012 + 0.035 * crouch + 0.12 * smooth(0.28, 0.44, t) + 2.6 * q + 2.3 * q * q,
      SOLE - 0.075 * crouch + 0.055 * smooth(0.32, 0.44, t) + 0.55 * q - 1.15 * q * q * (1 - smooth(0.3, 1.1, q)) + 0.1 * smooth(0.3, 1.2, q)];
  },
  land(t, flat = false) {
    const q = Math.min(0, t - TOUCH), near = smooth(0.1, 0.95, t), sit = smooth(TOUCH - 0.02, TOUCH + 0.16, t) * (1 - smooth(TOUCH + 0.22, TOUCH + 0.62, t)), done = smooth(TOUCH + 0.05, TOUCH + 0.75, t);
    return [-0.012 * done - 0.03 * (1 - near) + 0.045 * sit + q - 1.55 * q * q, SOLE - 0.075 * sit + (flat ? 0.3 * q * q - 0.18 * q : 0.1 * q - 0.42 * q * q)];
  },
  strike(t) {
    const q = t - SNATCH;
    return [9.5 * q, 0.335 + (q < 0 ? 0.672 * q * q - 0.1 * q : 0.62 * q * q + 0.05 * q)];
  },
};
const LONG = { takeoff: TAKEOFF, land: LAND, strike: STRIKE };
const end = (name, last, flat) => endOf((t) => PATHS[name](t, flat), LONG[name], last);
const LEAVES = end('takeoff', true), STRUCK = end('strike', true), STOOPS = end('strike', false), ALIGHTS = [end('land', false, false), end('land', false, true)];
export const K = { ACT, ACTS, KINDS, STANDS, PATHS, LONG, SOLE, LEAVES, CELL, WAKE, SLEEP, CRUISE, RADIUS, STEEP, TREES, OPEN, SLOW: 9.5, FAST: 17, LEAN: 3.2, TOP: [14, 75], GAP: 7, SAG: 1.5 };

export class Eagles extends Flyers {
  constructor(game) { super(K, game); }

  // ------------------------------------------------------------ their ground
  /** Can a fish be had here? Then the height of the water, else null. (Leaves the place in s.) */
  fishy(x, z, s = this.island.sample(x, z)) {
    const w = s.water;
    if (w.depth > 1.1 && !Number.isNaN(w.lake) && !(w.pool > 0) && !(w.white > 0.05)) return s.h + w.depth;
    return s.h < -1.1 && s.h > -45 && !(w.depth > 0) ? 0 : null;
  }

  /** Looks for it, a little at a time (it goes through some thousand trees). */
  * seek(i, j) {
    const isl = this.island, { hash } = isl;
    let at = null, best = 5;
    for (let n = 0; n < TRIES; n++) {
      const x = (i + hash(i, j, 700 + n)) * CELL, z = (j + hash(i, j, 720 + n)) * CELL, s = isl.sample(x, z);
      if (s.h < 2.5 || s.h > 190 || s.water.depth > -2) continue;
      let wet = 0;
      for (let a = 0; a < 12; a++) for (const r of [45, 85, 130]) if (this.fishy(x + Math.cos(a * 0.5236) * r, z + Math.sin(a * 0.5236) * r) !== null) wet++;
      if (wet > best && wet < 27) { best = wet; at = { x, z }; }                             // (at best with about as much water round it as land)
      yield;
    }
    if (!at) return null;
    const { tree, clear, lines } = air(isl);

    // fishing water, and which ways one can come down to it
    const water = [];
    for (let n = 0; n < 90 && water.length < 14; n++) {
      const a = hash(i * 31 + n, j, 741) * TAU, r = 25 + 215 * Math.sqrt(hash(i, j * 31 + n, 742)), x = at.x + Math.cos(a) * r, z = at.z + Math.sin(a) * r, level = this.fishy(x, z);
      if (level === null || water.some((w) => Math.hypot(w.x - x, w.z - z) < 16)) continue;
      const ways = [];
      for (let k = 0; k < 12; k++) {
        const h = (k / 12) * TAU;
        if ([-10, -5, 4, 9, 13].every((m) => this.fishy(x + Math.cos(h) * m, z + Math.sin(h) * m) !== null) && clear(x, level, z, h, 60, (m) => 0.2 + 0.1 * m) && clear(x, level, z, h + Math.PI, 70, (m) => 0.2 + 0.1 * m)) ways.push(h);
      }
      if (ways.length) water.push({ x, y: level, z, ways });
      yield;
    }
    if (water.length < 3) return null;

    // trees to sit in: tall for where they stand, and near the water
    const found = [], c0 = Math.floor((at.x - ROAM) / TREE_CELL), d0 = Math.floor((at.z - ROAM) / TREE_CELL), wide = Math.ceil((2 * ROAM) / TREE_CELL);
    for (let a = c0; a <= c0 + wide; a++) {
      for (let b = d0; b <= d0 + wide; b++) {
        const t = tree(a, b);
        if (!t || t.kind === 2) continue;
        const p = topOf(t), off = Math.min(...water.map((w) => Math.hypot(w.x - p.x, w.z - p.z)));
        if (off > 130 || Math.hypot(t.x - at.x, t.z - at.z) > ROAM) continue;
        found.push({ ...p, id: t.kind === DEAD ? `${a},${b}` : null, low: t.kind === DEAD || t.kind === 1, good: p.y - 0.13 * off + (t.kind === DEAD ? 24 : 0) + 3 * hash(a, b, 743) });
      }
      yield;
    }
    found.sort((a, b) => b.good - a.good);
    const perches = [];
    for (let n = 0; n < found.length && n < 70 && perches.length < 7; n++) {
      const p = found[n];
      if (perches.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 14) || (p.id && perches.filter((q) => q.id).length >= 3)) continue;
      const ways = lines(p.x, p.y, p.z, false);
      if (ways.length) perches.push({ x: p.x, y: p.y, z: p.z, id: p.id, low: p.low, flat: false, ways });
      yield;
    }
    if (perches.filter((p) => !p.id).length < 2) return null;

    // and level places at the top of the beach
    const beach = [];
    for (let n = 0; n < 70 && beach.length < 3; n++) {
      const x = at.x + (hash(i, j, 760 + n) - 0.5) * 260, z = at.z + (hash(i, j, 840 + n) - 0.5) * 260, s = isl.sample(x, z), y = s.h;
      if (y < 0.7 || y > 2.3 || s.water.depth > -1 || s.e > 60) continue;
      if (Math.abs(isl.height(x + 2.5, z) - isl.height(x - 2.5, z)) > 0.6 || Math.abs(isl.height(x, z + 2.5) - isl.height(x, z - 2.5)) > 0.6 || beach.some((q) => Math.hypot(q.x - x, q.z - z) < 25)) continue;
      const ways = lines(x, y, z, true);
      if (ways.length) beach.push({ x, y, z, id: null, low: true, flat: true, ways });
      yield;
    }
    const birds = [{ kind: 'adult', size: 0.97 }, { kind: 'adult', size: 1.05 }];                        // (she is the bigger one)
    if (hash(i, j, 750) < 0.45) birds.push({ kind: 'young', size: 1 });
    return { key: `${i},${j}`, ...at, perches, beach, water, birds };
  }

  wake(home) {
    const f = { home, birds: [] }, night = this.dark(), up = !night && !this.rough();
    this.flocks.set(home.key, f);
    home.birds.forEach((b, n) => {
      const d = { id: `${home.key}:${n}`, ...b, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, bank: 0, v: 0, slope: 0, act: ACT.perch, since: 0, fish: 0, hunger: this.any(0.2, 0.9), worry: 0, said: -1e9, perch: null, goal: null, leg: null, ring: null };
      f.birds.push(d);
      const q = this.free(f, d).filter((p) => !p.flat && (!night || !p.low));
      if (up && this.rand() < 0.4) {
        const c = this.thermal(f, 1), a = this.any(0, TAU), y = c.floor + this.any(8, 60);
        d.x = c.x + Math.cos(a) * c.r; d.z = c.z + Math.sin(a) * c.r; d.y = y;
        this.circle(d, { ...c, a, until: this.any(15, 60) });
      } else this.sit(d, q[Math.floor(this.rand() * q.length)] ?? home.perches[0], this.any(4, 45));
    });
  }

  /** Perches nobody has, nor is on the way to. */
  free(f, d) { return f.home.perches.concat(f.home.beach).filter((p) => (!p.id || this.standing(p.id)) && !f.birds.some((o) => o !== d && (o.perch === p || o.goal?.perch === p))); }

  /** Put on a perch, as if it had been there all along. */
  sit(d, p, rest) {
    const h = p.ways[Math.floor(this.rand() * p.ways.length)];
    Object.assign(d, { perch: p, foot: { x: p.x, y: p.y, z: p.z }, yaw: yawOf(h), act: ACT.perch, since: this.any(0, 10), left: this.any(4, 12), rest, v: 0, slope: 0, pitch: 0, bank: 0, goal: null, leg: null, ring: null });
    this.stand(d);
  }

  // ------------------------------------------------------------ one of them
  live(d, f, dt) { d.hunger = Math.min(d.hunger + dt / 200, 1); super.live(d, f, dt); }
  doing(d, f) {
    if (d.act !== ACT.strike) return false;
    if (d.since >= SNATCH && d.lucky !== null) { if (d.lucky) { d.fish = 1; d.hunger = 0; } d.lucky = null; }
    this.moving(d, 'strike', (over) => this.struck(d, f, over));
    return true;
  }

  // ------------------------------------------------------------ sitting
  /** What it makes of people near it. */
  nerves(d, dt) {
    let fear = 0;
    for (const p of this.near) {
      const w = this.pace.get(p.id), m = Math.hypot(p.x - d.x, p.z - d.z, p.y - 1 - d.y), v = seems(p.mode, w?.v ?? 0);
      if (m > 80) continue;
      const motor = (p.mode === 'atv' || p.mode === 'boat') && v > 1, on = v < 3.6 ? REACH.still + (REACH.walk - REACH.still) * clamp((v - 0.3) / 3.3) : REACH.walk + (REACH.run - REACH.walk) * clamp((v - 3.6) / 2);
      const r = (motor ? REACH.engine : on) * (d.perch?.flat ? GROUND : d.y - p.y < 10 ? LOWER : 1);
      if (m < r) fear = Math.max(fear, m < r * 0.45 ? 9 : 0.45 + 1.1 * (1 - m / r));
      else if (m < r * 1.7 && v > 0.4 && d.act === ACT.perch && this.t - d.said > 60 && this.rand() < dt * 0.25) this.say(d);
    }
    d.worry = clamp(d.worry + (fear ? fear : -0.25) * dt, 0, 1);
  }

  say(d) { d.said = this.t; d.left = CALL; this.start(d, ACT.call); }

  sitting(d, f, dt) {
    if (d.act === ACT.walk) {                                                    // along the beach
      const x = d.foot.x - Math.sin(d.yaw) * WALKS * dt, z = d.foot.z - Math.cos(d.yaw) * WALKS * dt, s = this.island.sample(x, z);
      if (s.h > 0.5 && s.h < 2.6 && s.water.depth < -0.3) { d.foot = { x, y: s.h, z }; } else d.left = 0;
    }
    this.stand(d);
    if (d.act === ACT.eat) { d.fish = Math.max(1 - Math.floor(d.since / 2) / 20, 0.05); }
    d.rest -= dt; d.left -= dt;
    if (d.worry >= 1 || (d.perch.id && !this.standing(d.perch.id))) { d.rest = 5; if (this.leave(d, f, true)) { d.worry = 0.3; return; } d.worry = 0.8; }
    if (d.left > 0) return;
    if (d.act === ACT.eat) d.fish = 0;
    if (d.act !== ACT.perch) { d.left = this.any(4, 13); this.start(d, ACT.perch); return; }
    if (d.fish) { d.left = MEAL; d.rest = Math.max(d.rest, MEAL + 12); this.start(d, ACT.eat); return; }
    const late = this.night || this.bad, low = d.perch.low;
    if (d.rest <= 0 && (!late || low)) { if (this.leave(d, f, false)) return; d.rest = 8; }
    if (d.perch.flat && this.rand() < 0.55) { d.left = this.any(1, 5) * 0.9; this.start(d, ACT.walk); return; }
    const r = this.rand();
    if (!late && r < 0.16 && this.t - d.said > 45) this.say(d);
    else if (!this.night && r < 0.5) { d.left = PREEN; this.start(d, ACT.preen); } else d.left = this.any(5, 14);
  }

  // ------------------------------------------------------------ where to next
  /** Off its perch, if there's somewhere to go. fled: because it was made to. */
  leave(d, f, fled) {
    const o = PATHS.takeoff(TAKEOFF), from = { x: d.foot.x - Math.sin(d.yaw) * o[0], y: d.foot.y + o[1] * d.size, z: d.foot.z - Math.cos(d.yaw) * o[0], h: heading(d.yaw), v: LEAVES.v, slope: LEAVES.slope };
    const goal = this.choose(d, f, from, fled);
    if (!goal) return false;
    d.goal = goal; d.perch = null; d.ring = null;
    this.start(d, ACT.takeoff);
    return true;
  }

  /** Something to do from `from` that can be flown to: { perch | spot | ring, leg }, or null. */
  choose(d, f, from, fled = false) {
    const late = this.night || this.bad, r = this.rand(), want = [];
    if (fled || d.fish || late) want.push('perch', 'soar');
    else {
      const fish = d.hunger > 0.35 ? 1.5 * d.hunger : 0, soar = 0.55 * this.fair(), sum = fish + soar + 0.5, k = r * sum;
      want.push(...(k < fish ? ['fish', 'soar', 'perch'] : k < fish + soar ? ['soar', 'perch', 'fish'] : ['perch', 'soar']));
    }
    for (const w of want) { const g = w === 'perch' ? this.toPerch(d, f, from, fled, late) : w === 'fish' ? this.toFish(d, f, from) : this.toSoar(d, f, from); if (g) return g; }
    return null;
  }

  toPerch(d, f, from, fled, late) {
    const list = this.free(f, d).filter((p) => p !== d.perch && !(late && (p.low || p.flat)) && !(d.fish && p.flat && this.rand() < 0.5)).map((p) => {
      const m = this.off(p.x, p.z), shy = p.flat ? 45 : p.low ? 28 : fled ? 25 : 0;
      return { p, m, w: m < shy ? -1 : this.rand() + (p.id ? 0.35 : 0) + (m > 25 && m < 130 ? 0.3 : 0) - (p.flat ? 0.25 : 0) + (fled ? Math.min(m, 120) / 90 : 0) };         // (rather where they can be seen from, if anywhere)
    }).filter((q) => q.w >= 0).sort((a, b) => b.w - a.w);
    for (const { p } of list.slice(0, 4)) {
      const E = ALIGHTS[p.flat ? 1 : 0], [wx, wz] = this.wind(), ends = p.ways.map((h) => ({ x: p.x + Math.cos(h) * E.a, y: p.y + E.u * d.size, z: p.z + Math.sin(h) * E.a, h, v: E.v, slope: E.slope, cost: 2.5 * (Math.cos(h) * wx + Math.sin(h) * wz) }));      // into the wind, for choice
      const leg = this.plan(from, ends);
      if (leg) return { perch: p, leg };
    }
    return null;
  }

  toFish(d, f, from) {
    const list = f.home.water.map((s) => { const m = this.off(s.x, s.z); return { s, w: m < 32 ? -1 : this.rand() + (m < 160 ? 0.6 : 0) }; }).filter((q) => q.w >= 0).sort((a, b) => b.w - a.w);
    for (const { s } of list.slice(0, 5)) {
      const leg = this.plan(from, s.ways.map((h) => ({ x: s.x + Math.cos(h) * STOOPS.a, y: s.y + STOOPS.u, z: s.z + Math.sin(h) * STOOPS.a, h, v: STOOPS.v, slope: STOOPS.slope })));
      if (leg) return { spot: s, leg };
    }
    return null;
  }

  /** Somewhere to go round and round: { x, z, r, dir }. */
  thermal(f, dir = this.rand() < 0.5 ? 1 : -1) {
    const H = f.home, w = H.water[Math.floor(this.rand() * H.water.length)], k = this.any(0.1, 0.7), r = this.any(31, 46);
    let x = H.x + (w.x - H.x) * k, z = H.z + (w.z - H.z) * k, n = null, m = 330;                 // over the shore, and for choice where someone will see it
    for (const p of this.near ?? []) { const q = Math.hypot(p.x - x, p.z - z); if (q < m) { m = q; n = p; } }
    if (n && m > 35) { const pull = Math.min(this.any(0.35, 0.85), 200 / m); x += (n.x - x) * pull; z += (n.z - z) * pull; }
    return { x, z, r, dir, floor: this.floorOf(x, z, r) };
  }

  toSoar(d, f, from) {
    for (let n = 0; n < 3; n++) {
      const c = this.thermal(f), { floor } = c, ends = [];
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * TAU, x = c.x + Math.cos(a) * c.r, z = c.z + Math.sin(a) * c.r, far = Math.hypot(x - from.x, z - from.z) + 30;
        ends.push({ x, z, a, h: a + (c.dir * Math.PI) / 2, v: CRUISE - 0.5, slope: 0.05, y: clamp(floor + 5, from.y - 0.2 * far, Math.max(from.y + 0.2 * far, floor)) });
      }
      const leg = this.plan(from, ends);
      if (leg) return { ring: { ...c, a: leg.end.a, until: this.any(35, 100) }, leg };
    }
    return null;
  }

  /** There: on to what it came for. */
  arrive(d, f, over) {
    const g = d.goal, e = d.leg.end;
    d.leg = null; d.x = e.x; d.y = e.y; d.z = e.z; d.yaw = yawOf(e.h); d.slope = e.slope; d.v = e.v;
    if (g.ring) { this.circle(d, g.ring); return; }
    if (g.perch) {
      if ((g.perch.id && !this.standing(g.perch.id)) || this.off(g.perch.x, g.perch.z) < (g.perch.flat ? 22 : g.perch.low ? 10 : 0)) { this.onward(d, f, e); return; }       // someone is there now
      d.foot = { x: g.perch.x, y: g.perch.y, z: g.perch.z }; this.start(d, ACT.land, over); this.moving(d, 'land');
    } else {
      if (this.off(g.spot.x, g.spot.z) < 14) { this.onward(d, f, e); return; }
      d.foot = { x: g.spot.x, y: g.spot.y, z: g.spot.z }; d.lucky = this.rand() < 0.62; this.start(d, ACT.strike, over); this.moving(d, 'strike');
    }
  }

  landed(d, f) {
    const p = d.goal.perch;
    d.perch = p; d.goal = null; d.v = 0; d.slope = 0; d.worry = 0;
    d.rest = this.any(35, 110); d.left = d.fish ? 1.5 : this.any(3, 7);
    this.start(d, ACT.perch); this.stand(d);
    if (!d.fish && !this.night && this.rand() < 0.4 && f.birds.some((o) => o !== d && STANDS.has(o.act))) this.say(d);          // to its mate
  }

  struck(d, f, over) {
    const e = STRUCK, at = { x: d.x, y: d.y, z: d.z, h: heading(d.yaw), v: e.v, slope: e.slope };
    d.hunger = d.fish ? 0 : 0.7;
    this.onward(d, f, at, over);
  }
}
