// The great blue herons: tall, gray-blue, and mostly quite still. One to a stretch of water's edge, now and then two, well apart; and not every day: they
// have other shores, and each place has its heron on some days and not on others.
//
// It fishes the shallows of lakes, bays and quiet river edges: stands and looks, wades on a few slow steps, leans out with its neck drawn back, and strikes.
// About every other time it has a fish, turns it round and swallows it whole. Between meals it dozes on one leg or sees to its feathers, there or up in
// a tree; at night it sleeps in one. Then on to another part of the shore.
//
// It sees you long before you see it. Come nearer and its neck goes up straight; nearer still and it stalks off, or goes, with a croak, on slow wings. But
// whoever keeps still by the water may have one come down to fish not far away.
//
// Its flights are planned as all birds' are (flight.js); on its feet it's as at home as the gulls (walkers.js), and here the ground it walks on is under water.
import { TAU, air, clamp, endOf, smooth } from './flight.js';
import { Walkers } from './walkers.js';

export const KINDS = ['adult', 'young'];
export const ACTS = ['perch', 'watch', 'rest', 'preen', 'call', 'walk', 'wade', 'aim', 'strike', 'swallow', 'takeoff', 'flap', 'soar', 'land'];
export const ACT = Object.fromEntries(ACTS.map((n, i) => [n, i]));
export const LASTS = { preen: 9, call: 2.4, strike: 3, swallow: 4 };      // s
export const SNAPS = 0.52, HOLDS = 1.5; // s into a strike that the bill is in the water; s into swallowing that the fish is gone

const SOLE = 0.4615, TAKEOFF = 1.8, LAND = 2.0;      // m, s: as in blender/heron.py
const OFF = TAKEOFF / 1.2, ON = LAND / 1.5, LEFT = 0.42;      // how much slower it goes about them than the middling birds; s in that it leaves the ground
export const TOUCH = 0.85 * ON;         // s into landing that its feet are down
/** The clips that move by themselves, by the same formulas as in blender/heron.py (tools/checkHerons.mjs compares them). */
const PATHS = {
  takeoff(t) {
    const s = t / OFF, q = Math.max(0, t - LEFT), crouch = smooth(0, 0.16, s) * (1 - smooth(0.20, 0.30, s));
    return [0.03 * crouch + 0.088 * smooth(0.18, 0.30, s) + 1.7 * q + 1.5 * q * q, SOLE - 0.085 * crouch + 0.045 * smooth(0.20, 0.30, s) + 0.85 * q + 0.25 * q * q];
  },
  land(t, flat = false) {
    const s = t / ON, q = Math.min(0, t - TOUCH), sit = smooth(0.83, 0.95, s) * (1 - smooth(0.99, 1.25, s));
    return [0.03 * sit + 1.0 * q - 1.6 * q * q, SOLE - 0.070 * sit + (flat ? 0.26 * q * q - 0.34 * q : 0.12 * q - 0.55 * q * q)];      // (down to the shallows; or, as in Blender, up to a treetop)
  },
};
const LONG = { takeoff: TAKEOFF, land: LAND }, end = (name, last, flat) => endOf((t) => PATHS[name](t, flat), LONG[name], last);

const CELL = 850, KEEPS = 0.8, TODAY = 0.6;      // m: at most one stretch of shore to a square this wide; that share of them are some heron's; and on that share of days it's there
const ROAM = 230, SPOTS = 9;            // m from the middle of it that it fishes; how many places it has for it
const SHALLOW = 0.05, DEEP = 0.27, BEST = 0.14;      // m of water it wades in, and likes most
const DARES = 17;                       // m: how near it will come down to someone who keeps still
const LUCK = 0.5;
export const K = {
  ACT, ACTS, KINDS, STANDS: new Set(['perch', 'watch', 'rest', 'preen', 'call', 'walk', 'wade', 'aim', 'strike', 'swallow'].map((n) => ACT[n])),
  PATHS, LONG, SOLE, LEAVES: end('takeoff', true), ALIGHTS: { perch: end('land', false, false), flat: end('land', false, true) },
  CELL, WAKE: 700, SLEEP: 850, CRUISE: 10, SLOW: 6.5, FAST: 12, RADIUS: 15, STEEP: 0.36, TREES: 27, OPEN: 3.5, LEAN: 3, TOP: [2, 12], GAP: 8, SAG: 0.3, STEADY: true,
  JUMP: 0.4, TURNS: 0.8, TURNING: 1.4, GAITS: { [ACT.walk]: 0.5, [ACT.wade]: 0.16 }, STRAYS: 9, SPACE: 3, CLEAR: 15,
  REACH: { still: 9, walk: 26, run: 36, engine: 45, ground: 1, tree: 0.55, shy: 1.7 },
};

export class Herons extends Walkers {
  /** day(): days gone by; the rest as for all (flight.js). */
  constructor(game) { super(K, game); this.day = game.day ?? (() => 0); }

  // ------------------------------------------------------------ the water's edge
  /** How deep the water is there, m; less than 0 on dry land (how high that is above it). */
  deep(x, z) { const { h, water: w } = this.island.sample(x, z); return w.depth > -50 ? Math.max(w.depth, -h) : -h; }
  /** Does it stand still there, or as good as? */
  calm(x, z) { const { water: w } = this.island.sample(x, z); return !(w.depth > 0) || Math.hypot(w.fx, w.fz) < 0.35; }
  /** Can it stand there and fish? */
  shallow(x, z) { const d = this.deep(x, z); return d > SHALLOW && d < DEEP; }

  * seek(i, j) {
    const isl = this.island, { hash } = isl, N = 29, G = CELL / N, x0 = i * CELL, z0 = j * CELL, D = [];
    if (hash(i, j, 1800) > KEEPS) return null;
    let any = 0;
    for (let a = 0; a <= N; a++) { for (let b = 0; b <= N; b++) { D.push(this.deep(x0 + a * G, z0 + b * G)); if (D.at(-1) > 0) any++; } yield; }
    if (!any || any === D.length) return null;
    const found = [], edge = (a, b, c, d) => {                                   // the line at which it's as deep as it likes, between two corners
      let p = [x0 + a * G, z0 + b * G], q = [x0 + c * G, z0 + d * G];
      if (D[a * (N + 1) + b] < D[c * (N + 1) + d]) [p, q] = [q, p];
      if (this.deep(...p) < BEST) return;
      for (let k = 0; k < 12; k++) { const m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; if (this.deep(...m) > BEST) p = m; else q = m; }
      const [x, z] = p;
      if (!this.shallow(x, z) || !this.calm(x, z)) return;
      let room = 0, by = 0, land = 0;
      for (let k = 0; k < 8; k++) for (const r of [0.8, 1.5, 3]) if (this.shallow(x + Math.cos(k * 0.785) * r, z + Math.sin(k * 0.785) * r)) { if (r < 1) by++; else room++; }
      if (by < 4 || room < 3) return;                                            // a strip of it, at least, to wade along
      for (let k = 0; k < 8; k++) if (this.deep(x + Math.cos(k * 0.785) * 110, z + Math.sin(k * 0.785) * 110) < 0) land++;
      const s = isl.sample(x, z);
      found.push({ x, z, y: s.h, good: room / 16 + 0.08 * land + 0.4 * hash(i * 97 + found.length, j, 1801) - 0.5 * s.forest });
    };
    for (let a = 0; a <= N; a++) for (let b = 0; b <= N; b++) {
      const wet = D[a * (N + 1) + b] > 0;
      if (a < N && wet !== D[(a + 1) * (N + 1) + b] > 0) { edge(a, b, a + 1, b); yield; }
      if (b < N && wet !== D[a * (N + 1) + b + 1] > 0) { edge(a, b, a, b + 1); yield; }
    }
    found.sort((p, q) => q.good - p.good);
    const A = air(isl), spots = [], trees = [];
    let at = null;
    for (const p of found) {
      if (spots.length >= SPOTS) break;
      if ((at && Math.hypot(p.x - at.x, p.z - at.z) > ROAM) || spots.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 16)) continue;
      const ways = A.lines(p.x, p.y, p.z, true, true);
      yield;
      if (ways.length < 2) continue;
      at ??= p;
      spots.push({ x: p.x, y: p.y, z: p.z, id: null, low: true, flat: true, wet: false, ways });
    }
    if (spots.length < 2) return null;
    yield* this.trees(A, at.x, at.z, 18, 170, 5, 26, trees, (p, t, m) => 0.5 * (p.y - at.y) - 0.12 * m + 5 * hash(Math.round(p.x), Math.round(p.z), 1802));
    const two = hash(i, j, 1803) < 0.3, birds = Array.from({ length: two ? 2 : 1 }, (_, k) => ({ kind: hash(i, j, 1804 + k) < (k ? 0.5 : 0.25) ? 'young' : 'adult', size: Math.round((0.95 + 0.09 * hash(j, i, 1806 + k)) * 100) / 100 }));
    return { key: `${i},${j}`, x: at.x, z: at.z, spots, trees, birds };
  }

  /** Is there a heron there today? */
  here(home) { const [i, j] = home.key.split(',').map(Number); return this.island.hash(i * 131 + this.day(), j, 1810) < TODAY; }
  homesNear(x, z, r) { return super.homesNear(x, z, r).filter((h) => this.here(h.home)); }
  passed() { super.passed(); for (const h of this.homes.values()) if (h) h.none = false; }

  wake(home) {
    if (!this.here(home)) { home.none = true; return; }
    if (home.none && this.off(home.x, home.z) < 300) return;                       // a new day, and it's there now: but not all at once before someone's eyes
    home.none = false;
    const f = { home, birds: [] }, late = this.dark() || this.rough();
    this.flocks.set(home.key, f);
    home.birds.forEach((b, n) => {
      const d = this.hatch(home, b, n);
      f.birds.push(d);
      const t = this.free(f, d, home.trees), s = this.free(f, d, home.spots), up = t.length && (late || !s.length || this.rand() < 0.15), list = up ? t : s;
      this.sit(d, list[Math.floor(this.rand() * list.length)] ?? home.spots[0], this.any(20, 240));
      if (late) this.start(d, ACT.rest, this.any(0, 9));
    });
  }
  /** Not where another is, nor near by, whichever shore it's from. */
  free(f, d, list) {
    const taken = [];
    for (const g of this.flocks.values()) for (const o of g.birds) if (o !== d) { if (o.perch) taken.push(o); if (o.goal?.perch) taken.push(o.goal.perch); }
    return super.free(f, d, list).filter((p) => !taken.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 20));
  }

  // ------------------------------------------------------------ on its feet
  footing(d, f, x, z) {
    const p = d.perch, deep = this.deep(x, z), y = this.island.height(x, z);
    return p.flat && deep < DEEP && deep > -1.2 && Math.abs(y - d.foot.y) < 0.12 && Math.hypot(x - p.x, z - p.z) < K.STRAYS ? y : null;
  }

  /** Where it might wade to from here: a heading (as yaw), or null. from: away from there. */
  wayOn(d, from = null) {
    let best = null;
    const p = d.perch;
    for (let k = 0; k < 13; k++) {
      const yaw = d.yaw + (k - 6) * 0.48, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
      let good = (from ? 0 : -0.16 * Math.abs(k - 6)) + 0.7 * this.rand();
      for (const m of [0.6, 1.2, 2]) {
        const x = d.x + fx * m, z = d.z + fz * m, deep = this.deep(x, z);
        if (this.footing({ ...d, foot: { y: this.island.height(x, z) } }, null, x, z) === null) { good -= m < 1 ? 9 : 1.5; continue; }
        good -= 3 * Math.abs(deep - BEST) + (deep < SHALLOW ? (from ? 0.3 : 1.2) : 0) + 0.02 * Math.hypot(x - p.x, z - p.z);
      }
      if (from) good += (1.6 * (fx * (d.x - from.x) + fz * (d.z - from.z))) / (Math.hypot(d.x - from.x, d.z - from.z) || 1);
      if (!best || good > best.good) best = { good, yaw };
    }
    return best.good > -5 ? best.yaw : null;
  }
  wander(d) {
    const yaw = this.wayOn(d);
    if (yaw === null) { d.left = this.any(3, 9); this.start(d, ACT.perch); return; }
    d.face = yaw; d.left = this.any(4, 13); this.start(d, this.deep(d.x, d.z) > 0 ? ACT.wade : ACT.walk);
  }
  /** Is there water for it to strike into, where its bill would go? */
  bites(d) { const x = d.x - Math.sin(d.yaw) * 0.7, z = d.z - Math.cos(d.yaw) * 0.7, deep = this.deep(x, z); return d.perch.flat && deep > 0.07 && deep < 0.45 && this.island.height(x, z) < d.foot.y + 0.02; }

  /** Someone is nearer than it likes: up goes its neck; and if they stay, it stalks off. */
  shift(d) {
    if (d.act === ACT.strike || d.act === ACT.swallow) { if (d.left <= 0) this.after(d); return; }
    if (d.act !== ACT.watch) { d.face = null; d.left = this.any(3, 7); this.start(d, ACT.watch); return; }
    if (d.left > 0) return;
    const yaw = this.wayOn(d, d.shy);
    d.left = this.any(3, 6);
    if (yaw !== null) { d.face = yaw; this.start(d, ACT.walk); }
  }

  /** It has struck; or had its fish. */
  after(d) {
    if (d.act === ACT.strike && d.fish) { d.left = LASTS.swallow; this.start(d, ACT.swallow); return; }
    d.fish = 0; d.left = this.any(2, 6); this.start(d, ACT.perch);
  }

  next(d) {
    const tree = !d.perch.flat, r = this.rand(), was = d.act, home = this.flocks.get(d.id.split(':')[0])?.home;
    if (was === ACT.strike || was === ACT.swallow) { this.after(d); return; }
    d.face = null;
    if (this.night && !tree) d.rest = Math.min(d.rest, home?.trees.length ? this.any(0, 40) : 1e9);
    if (d.rest <= 0 && !(tree && (this.night || this.bad))) { const f = this.flocks.get(home?.key); if (f && this.leave(d, f, false)) return; d.rest = 8; }
    if (d.alert) { d.alert = false; d.left = this.any(3, 7); this.start(d, ACT.watch); return; }
    if (this.night || this.bad) { d.left = this.any(20, 60); if (was !== ACT.rest) this.start(d, ACT.rest); return; }
    if (was === ACT.aim) { if (r < 0.72 && this.bites(d)) { d.left = LASTS.strike; d.fish = this.rand() < LUCK ? 1 : 0; this.start(d, ACT.strike); } else if (r < 0.9) this.wander(d); else { d.left = this.any(2, 6); this.start(d, ACT.perch); } return; }
    if (was === ACT.wade && r < 0.62 && this.bites(d)) { d.left = this.any(4, 12); this.start(d, ACT.aim); return; }
    if (was !== ACT.perch) { d.left = this.any(2, 9); this.start(d, ACT.perch); return; }
    if (tree) { if (r < 0.35) { d.left = LASTS.preen; this.start(d, ACT.preen); } else if (r < 0.7) { d.left = this.any(20, 70); this.start(d, ACT.rest); } else if (r < 0.76) { d.left = LASTS.call; this.start(d, ACT.call); } else d.left = this.any(4, 14); return; }
    if (r < 0.52) this.wander(d);
    else if (r < 0.76 && this.bites(d)) { d.left = this.any(4, 12); this.start(d, ACT.aim); }
    else if (r < 0.84) { d.left = LASTS.preen; this.start(d, ACT.preen); }
    else if (r < 0.91) { d.left = this.any(25, 80); this.start(d, ACT.rest); }
    else if (r < 0.93) { d.left = LASTS.call; this.start(d, ACT.call); }
    else d.left = this.any(4, 12);
  }

  /** Have the nearest one croak: that one, or null. */
  prompt(x, z) {
    const d = [...this.flocks.values()].flatMap((f) => f.birds).filter((o) => o.perch && K.STANDS.has(o.act) && Math.hypot(o.x - x, o.z - z) < 400).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0];
    if (!d) return null;
    d.fish = 0; d.face = null; d.left = LASTS.call; this.start(d, ACT.call);
    return d;
  }

  // ------------------------------------------------------------ where to
  choose(d, f, from, fled = false) {
    const late = this.night || this.bad, H = f.home, still = [], going = [];
    for (const p of this.near ?? []) if (Math.hypot(p.x - H.x, p.z - H.z) < ROAM + 200) ((this.pace.get(p.id)?.v ?? 0) < 0.4 ? still : going).push(p);
    const list = (places) => this.free(f, d, places).filter((p) => Math.hypot(p.x - from.x, p.z - from.z) > 14).map((p) => {
      let w = this.rand();
      for (const q of going) { const m = Math.hypot(q.x - p.x, q.z - p.z); w += m < (p.flat ? 42 : 18) ? -9 : fled ? Math.min(m, 160) / 70 : 0; }
      for (const q of still) { const m = Math.hypot(q.x - p.x, q.z - p.z); w += m < (p.flat ? (fled ? 35 : DARES) : 8) ? -9 : fled ? Math.min(m, 160) / 70 : p.flat ? 1.2 * (1 - Math.min(m - DARES, 90) / 90) : 0; }       // someone who keeps still might be a stump
      return { p, w };
    }).filter((q) => q.w > -5).sort((a, b) => b.w - a.w).map((q) => q.p);
    const spots = () => list(H.spots), trees = () => list(H.trees), up = late || this.rand() < (fled ? 0.3 : 0.14);
    const goal = this.toPlace(d, from, up ? trees().concat(late ? [] : spots()) : spots().concat(trees()), 3);
    if (goal || (late && !fled)) return goal;
    const r = this.any(22, 34);
    return this.toRing(from, { x: H.x, z: H.z, r, dir: this.rand() < 0.5 ? 1 : -1, floor: this.floorOf(H.x, H.z, r), until: this.any(12, 30) }) ?? (fled ? this.away(d, from) : null);            // (hemmed in by banks: straight up, then)
  }
  fled(d) { d.put = true; d.fish = 0; }
  leave(d, f, fled) { const went = super.leave(d, f, fled); if (went) d.fish = 0; return went; }
  down(d) { d.rest = d.perch.flat ? this.any(150, 420) : this.any(60, 200); d.left = this.any(0.5, 2); d.alert = !!d.put || this.rand() < 0.5; d.put = false; }
}
