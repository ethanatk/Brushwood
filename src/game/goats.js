// The mountain goats. Small bands of nannies with last spring's young, and billies by themselves or in twos and threes, each with a stretch of high, broken ground of its own
// (world/crags.js), where they feed on the open slopes mornings and evenings and lie up on ledges and lookouts through the middle of the day and most of the night.
//
// Rock is what they trust in. What a band makes of you is one number, its worry (0..1), as with the deer; but up on a cliff they let you much nearer than out on the grass,
// nearer still if you're below them, and what comes at them from above they like least. When it gets too much they don't run far: they go up into the steepest of it, over the
// steps and ledges in leaps, and stand there looking down at you. Whoever sits still is let be, and by and by they come down to feed again.
//
// The host moves them, along ways found over the map of their crags, and tells the rest, as with the birds (flight.js). x, y, z: where they stand. `fish` is lent to the leaps:
// how long the one it's on takes, s; and `pitch` is how the ground slopes where that ends. How they move their limbs is render/goatView.js.
import { Flyers, TAU, clamp, moment, turnTo } from './flight.js';
import { seems } from './canoe.js';
import { CELL } from '../world/ground.js';
import { HALF } from '../world/island.js';
import { Ledges } from '../world/ledges.js';
import { JUMP, SIDE, SQUARE, arcOf, likely } from '../world/crags.js';

export const ACTS = ['stand', 'alert', 'graze', 'browse', 'perch', 'paw', 'rest', 'rise', 'sit', 'situp', 'go', 'edge', 'gather', 'fly', 'land', 'turnL', 'turnR'];
export const ACT = Object.fromEntries(ACTS.map((n, i) => [n, i]));
export const KINDS = ['nanny', 'billy', 'young'];
export const SIZE = { nanny: 1, billy: 1.13, young: 0.74 };                       // (assets/models/goat.json, as are these)
export const LONG = { gather: 0.4167, land: 0.5833, turnL: 2.7, turnR: 2.7, paw: 2.6, lie: 2.7, sitdown: 1.9 };        // s
export const UP = { rise: 1.7, situp: 1.3 };                                      // s to get up again from lying, and from sitting
export const TURN = -0.34;                                                        // m that turning about on a ledge carries one along the way it faced
export const GOAT = { ACTS, ACT, KINDS, STANDS: new Set(['stand', 'alert', 'graze', 'browse', 'perch', 'paw', 'rest', 'rise', 'sit', 'situp', 'gather', 'land', 'turnL', 'turnR'].map((n) => ACT[n])), CELL: SQUARE, WAKE: 520, SLEEP: 620, TELL: 560 };

/** What a band is made of, and how often. */
const BANDS = [[0.2, 'nanny', 'young'], [0.44, 'nanny', 'nanny', 'young'], [0.6, 'nanny', 'nanny', 'young', 'young'], [0.72, 'nanny', 'nanny', 'nanny', 'young', 'young'], [0.88, 'billy'], [0.97, 'billy', 'billy'], [1.01, 'billy', 'billy', 'billy']];
const FEEDS = [[5, 10.2], [15.2, 20.4]];          // h: out feeding between these
// how near someone may come on open ground: [they're noticed, they're fled from], m
const NEAR = { still: [30, 3], walk: [66, 20], run: [95, 32], engine: [150, 62] };
const RISES = { still: 0, walk: 0.2, run: 0.36, engine: 0.6 };          // how fast worry grows, a second, close by
const FALLS = 0.045, SETTLES = 0.09, UNEASY = 6, TRUST = 70, FORGET = 260;             // (as with the deer)
export const LOOK = 0.2, SHIFT = 0.7;             // worry at which heads come up, and at which they begin to go up
const WARY = [100, 220];                          // s that they stay up there afterwards
const NONE = [];
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const G = SIDE * SIDE;

/** The map of one band's ground, to find ways over: what a worker sent (world/crags.js cragsOf), and how its points hang together. */
export class Crags {
  constructor(isl, ground, kit, made) {
    const { x: _x, z: _z, ...rest } = made;       // (its middle is the home's)
    Object.assign(this, rest); this.ground = ground;
    this.rock = new Ledges(kit); this.rock.add('all', made.ledges);
    this.links = new Map();                       // point → [point, leap?]…, but for the steps from one to the next over the ground and along a ledge
    const put = (a, b, leap) => { if (!this.links.has(a)) this.links.set(a, []); this.links.get(a).push([b, leap]); };
    for (let t = 0; t < made.steps.length; t += 2) { put(made.steps[t], made.steps[t + 1], false); put(made.steps[t + 1], made.steps[t], false); }
    for (let t = 0; t < made.leaps.length; t += 2) { put(made.leaps[t], made.leaps[t + 1], true); put(made.leaps[t + 1], made.leaps[t], true); }
    for (let t = 0; t < made.drops.length; t += 2) put(made.drops[t], made.drops[t + 1], true);
    this.count = G + made.spots.length / 5;
    this.cost = new Float32Array(this.count); this.from = new Int32Array(this.count); this.how = new Uint8Array(this.count); this.seen = new Uint32Array(this.count); this.done = new Uint32Array(this.count); this.turn = 0;
  }
  x(k) { return k < G ? -HALF + (this.i0 + (k % SIDE)) * CELL : this.spots[(k - G) * 5]; }
  z(k) { return k < G ? -HALF + (this.j0 + Math.floor(k / SIDE)) * CELL : this.spots[(k - G) * 5 + 2]; }
  y(k) { return k < G ? this.h[k] : this.spots[(k - G) * 5 + 1]; }
  at(k) { return { k, x: this.x(k), y: this.y(k), z: this.z(k) }; }
  /** Which way is out from the face, on a ledge (as a yaw); null on the ground. */
  out(k) { return k < G ? null : this.spots[(k - G) * 5 + 4]; }
  /** What one whose feet are at about y stands on at (x, z). */
  floor(x, y, z) { return Math.max(this.ground.height(x, z), this.rock.top(x, z, y)); }

  /** The ways on from a point: fn(point, m over the ground, m up, leap?). */
  each(k, fn) {
    const { h, ok, spots, kept } = this;
    if (k < G) {
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        const m = k + b * SIDE + a;
        if (m === k || !ok[m] || (a && b && !(ok[k + a] && ok[k + b * SIDE]))) continue;
        const d = a && b ? CELL * 1.4142 : CELL, up = h[m] - h[k];
        if (Math.abs(up) <= STEEPEST * d) fn(m, d, up, false);
      }
    } else for (const m of [k - 1, k + 1]) if (m >= G && m < this.count && kept[m - G] && spots[(m - G) * 5 + 3] === spots[(k - G) * 5 + 3]) fn(m, Math.hypot(this.x(m) - this.x(k), this.z(m) - this.z(k)), this.y(m) - this.y(k), false);
    const L = this.links.get(k);
    if (L) for (const [m, leap] of L) fn(m, Math.hypot(this.x(m) - this.x(k), this.z(m) - this.z(k)), this.y(m) - this.y(k), leap);
  }

  /** The best way from one point to another: [{ k, x, y, z, leap: is it come to in a leap? }], the first being where it begins; or null. hurry: in flight, and then keep: [{ x, z }], people to keep clear of. */
  way(a, b, hurry = false, keep = NONE, most = 20000) {
    if (a === b) return null;
    const turn = ++this.turn, { cost, from, how, seen, done } = this, bx = this.x(b), bz = this.z(b), heap = [], quick = hurry ? 1.6 : 0.7;
    const push = (k, f) => { let i = heap.length; heap.push([f, k]); while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= f) break; heap[i] = heap[p]; i = p; } heap[i] = [f, k]; };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= last[0]) break; heap[i] = heap[c]; i = c; } heap[i] = last; } return top[1]; };
    cost[a] = 0; seen[a] = turn; from[a] = -1; how[a] = 0; push(a, 0);
    for (let n = 0; heap.length && n < most; n++) {
      const k = pop();
      if (done[k] === turn) { n--; continue; }
      done[k] = turn;
      if (k === b) { const out = []; for (let q = b; q >= 0; q = from[q]) out.push({ ...this.at(q), leap: how[q] === 1 }); return out.reverse(); }
      this.each(k, (m, d, up, leap) => {
        if (done[m] === turn) return;
        const g = up / d, tilt = m < G ? this.steep[m] : 0.4;
        let c = leap ? (hurry ? 0.5 : 2.8) : (d * Math.sqrt(1 + g * g)) / paceOf(g, m >= G && k >= G, hurry) * (1 + (hurry ? 0.1 : 0.5) * Math.max(tilt - 0.9, 0));
        for (const p of keep) { const r = Math.hypot(this.x(m) - p.x, this.z(m) - p.z); if (r < 22) c += (22 - r) * 0.12; }
        const all = cost[k] + c;
        if (seen[m] === turn && cost[m] <= all) return;
        seen[m] = turn; cost[m] = all; from[m] = k; how[m] = leap ? 1 : 0;
        push(m, all + Math.hypot(this.x(m) - bx, this.z(m) - bz) / quick);
      });
    }
    return null;
  }

  /** A way made smoother: over the ground, corners are cut a little. */
  ease(way) {
    let out = way;
    for (let pass = 0; pass < 2; pass++) {
      const now = [out[0]];
      for (let i = 1; i < out.length - 1; i++) {
        const a = out[i - 1], p = out[i], b = out[i + 1];
        if (p.leap || b.leap || p.k >= G || a.k >= G || b.k >= G) { now.push(p); continue; }
        for (const [q, s] of [[a, 0.25], [b, 0.25]]) { const x = p.x + (q.x - p.x) * s, z = p.z + (q.z - p.z) * s; now.push({ k: p.k, x, z, y: this.ground.height(x, z), leap: false }); }
      }
      now.push(out.at(-1)); out = now;
    }
    return out;
  }

  /** Of a list of points, those within r m of (x, z). */
  near(list, x, z, r) { const out = []; for (const k of list) if (Math.abs(this.x(k) - x) < r && Math.hypot(this.x(k) - x, this.z(k) - z) < r) out.push(k); return out; }
  /** The point one at (x, y, z) is at. */
  nearest(x, y, z) {
    let best = -1, m = 1e9;
    const a0 = Math.round((x + HALF) / CELL) - this.i0, b0 = Math.round((z + HALF) / CELL) - this.j0;
    for (let b = b0 - 3; b <= b0 + 3; b++) for (let a = a0 - 3; a <= a0 + 3; a++) { const k = b * SIDE + a; if (a < 0 || b < 0 || a >= SIDE || b >= SIDE || !this.ok[k]) continue; const d = Math.hypot(this.x(k) - x, this.y(k) - y, this.z(k) - z); if (d < m) { m = d; best = k; } }
    for (let k = G; k < this.count; k++) if (this.kept[k - G]) { const d = Math.hypot(this.x(k) - x, this.y(k) - y, this.z(k) - z); if (d < m) { m = d; best = k; } }
    return best;
  }
}
const STEEPEST = 2.5;                             // (crags.js GRADE)

/** m/s along the ground for one of size 1, going up or down so steeply (rise over run); on a ledge? */
export function paceOf(g, ledge, hurry) {
  const s = Math.abs(g), mix = (a, b, x) => a + (b - a) * clamp(x);
  if (ledge) return hurry ? 1.0 : 0.42;
  if (!hurry) return mix(0.95, 0.5, (s - 0.2) / 0.6);
  return s < 0.6 ? mix(5, 2.8, (s - 0.25) / 0.35) : mix(2.8, 1.05, (s - 0.6) / 0.8);
}

export class Goats extends Flyers {
  /** ground: world/ground.js. kit(): assets/models/ledges.json, or null as yet. map(i, j, now): what cragsOf() makes of that square, or a promise of it (now: someone's waiting for it). blocks(): [{ x, z, r }], fires, tents and vehicles; others(): [{ x, z }], what else they fear. */
  constructor(game) { super(GOAT, game); this.ground = game.ground; this.kit = game.kit; this.map = game.map; this.blocks = game.blocks ?? (() => []); this.others = game.others ?? (() => []); this.now = []; this.asked = 0; }

  // ------------------------------------------------------------ where they live
  /** The home in square (i, j), worked out here and now (for tests: in the game it's the workers who do). */
  home(i, j) { const key = `${i},${j}`; if (!this.homes.has(key)) this.homes.set(key, this.settle(key, this.map(i, j))); return this.homes.get(key); }
  settle(key, made) {
    if (!made) return null;
    const [i, j] = key.split(',').map(Number), { hash } = this.island, r = hash(i, j, 2120), [, ...kinds] = BANDS.find(([to]) => r < to);
    return { key, x: made.x, z: made.z, crags: new Crags(this.island, this.ground, this.kit(), made), shift: hash(i, j, 2121) * 1.6 - 0.8, birds: kinds.map((kind, n) => ({ kind, size: Math.round((0.95 + 0.1 * hash(i * 8 + n, j, 2122)) * 100) / 100 })) };
  }
  ask(i, j, now = false) {
    const key = `${i},${j}`;
    this.asked++; this.homes.set(key, undefined);              // (being seen to)
    return Promise.resolve(this.map(i, j, now)).then((made) => { this.asked--; this.homes.set(key, this.settle(key, made)); return this.homes.get(key); });
  }
  /** Those known of, within r m. */
  homesNear(x, z, r) { return [...this.homes.values()].filter(Boolean).map((home) => ({ home, at: home, d: Math.hypot(home.x - x, home.z - z) })).filter((h) => h.d <= r).sort((a, b) => a.d - b.d); }
  /** The nearest home of all, wherever that is: a promise of { home, at, d }, or null. */
  async nearest(x, z, r) {
    if (!this.kit()) return null;
    const C = this.K.CELL, all = [];
    for (let i = Math.floor((x - r) / C); i <= Math.floor((x + r) / C); i++) for (let j = Math.floor((z - r) / C); j <= Math.floor((z + r) / C); j++) { const t = likely(this.island, i, j)[0]; if (t) all.push([Math.hypot(t.x - x, t.z - z), i, j]); }
    all.sort((a, b) => a[0] - b[0]);
    for (const [, i, j] of all) {
      const key = `${i},${j}`, home = this.homes.get(key) ?? (this.homes.has(key) && this.homes.get(key) === null ? null : await this.ask(i, j, true));
      if (home) return { home, at: home, d: Math.hypot(home.x - x, home.z - z) };
    }
    return null;
  }

  /** Before anyone sets foot on the island: have the squares round them all looked over, as gather() would. How much of that is done, 0..1. */
  scout(all) {
    if (!this.kit()) return 0;
    const { CELL: C, WAKE } = this.K;
    let n = 0, known = 0;
    for (const p of all) for (let i = Math.floor((p.x - WAKE) / C); i <= Math.floor((p.x + WAKE) / C); i++) for (let j = Math.floor((p.z - WAKE) / C); j <= Math.floor((p.z + WAKE) / C); j++) {
      const key = `${i},${j}`;
      n++;
      if (!this.homes.has(key)) { if (this.asked < 3) this.ask(i, j); } else if (this.homes.get(key) !== undefined) known++;
    }
    return n ? known / n : 1;
  }

  gather(all, dt) {
    if ((this.lookIn -= dt) > 0 || !this.kit()) return;
    this.lookIn = 0.5;
    const { CELL: C, WAKE, SLEEP } = this.K;
    for (const p of all) for (let i = Math.floor((p.x - WAKE) / C); i <= Math.floor((p.x + WAKE) / C); i++) for (let j = Math.floor((p.z - WAKE) / C); j <= Math.floor((p.z + WAKE) / C); j++) {
      const key = `${i},${j}`;
      if (this.flocks.has(key)) continue;
      if (!this.homes.has(key)) { if (this.asked < 2) this.ask(i, j); continue; }
      const home = this.homes.get(key);
      if (home && Math.hypot(home.x - p.x, home.z - p.z) < WAKE) this.wake(home);
    }
    for (const [key, f] of this.flocks) if (!all.some((p) => Math.hypot(f.home.x - p.x, f.home.z - p.z) < SLEEP)) this.flocks.delete(key);
  }

  // ------------------------------------------------------------ coming to be
  feeding(f) { if (this.bad) return false; const h = this.hour() + f.home.shift; return FEEDS.some(([a, b]) => h >= a && h < b); }

  wake(home) {
    const C = home.crags, f = { home, C, key: home.key, birds: [], at: null, feeds: true, worry: 0, trust: 0, mood: 'calm', wary: 0, moveIn: this.any(30, 80), near: 1e9, who: null, t: 0 };
    f.feeds = this.feeding(f);
    this.flocks.set(home.key, f);
    f.at = this.ground4(f, f.feeds ? C.feeds : C.looks) ?? C.at(C.feeds[0]);
    home.birds.forEach((b, n) => {
      const d = { id: `${home.key}:${n}`, ...b, n, tall: SIZE[b.kind] * b.size, x: 0, y: 0, z: 0, yaw: this.any(0, TAU), pitch: 0, bank: 0, fish: 0, act: ACT.stand, since: this.any(0, 5), v: 0, k: 0, to: -1, way: null, i: 0, from: null, then: null, left: this.any(1, 9), wait: 0, hurry: false };
      f.birds.push(d);
      const k = this.pick(f, d, f.feeds ? C.feeds : C.looks, 12 + 2 * home.birds.length) ?? f.at.k;
      this.set(f, d, k);
      if (f.feeds) { d.act = this.rand() < 0.8 ? ACT.graze : ACT.stand; d.left = this.any(3, 20); } else { d.act = this.rand() < 0.75 ? ACT.rest : ACT.stand; d.since = 60; d.left = this.any(20, 200); }
    });
  }
  /** Put down at a point. */
  set(f, d, k) { const p = f.C.at(k), out = f.C.out(k); Object.assign(d, { k, to: k, x: p.x, y: f.C.floor(p.x, p.y, p.z), z: p.z, way: null, v: 0 }); if (out !== null) d.yaw = turnTo(out + (this.rand() < 0.5 ? 1 : -1) * 1.5708); }

  /** For trying them out (main.js): the whole band feeding on open ground, there and then. */
  show(f) {
    f.at = this.ground4(f, f.C.feeds) ?? f.at; f.mood = 'calm'; f.worry = 0; f.wary = 0; f.moveIn = this.any(60, 120);
    for (const d of f.birds) { d.k = d.to = -1; }
    for (const d of f.birds) { Object.assign(d, { want: null, then: null, wait: 0, leap: null, hurry: false, pitch: 0 }); this.set(f, d, this.pick(f, d, f.C.feeds, 16) ?? f.at.k); this.start(d, ACT.graze); d.left = this.any(20, 60); }
  }

  /** A place for the band to be about, from a list of points: away from people and what's theirs, and not too far to go. */
  ground4(f, list, from = null) {
    const C = f.C, all = this.near ?? NONE;
    let best = null;
    for (let n = 0; n < 26; n++) {
      const k = list[Math.floor(this.rand() * list.length)], p = C.at(k);
      if (this.shut(p, 9)) continue;
      let w = 1.2 * this.rand() + (from ? -Math.abs(Math.hypot(p.x - from.x, p.z - from.z) - 24) / 40 : 0) + (list === C.looks ? 0.7 * C.safe[k] : 0);
      for (const q of all) { const m = far(q, p); if (m < 70) w -= (70 - m) / 18; }
      if (!best || w > best.w) best = { ...p, w };
    }
    return best;
  }
  shut(p, r) { return this.blocks().some((b) => Math.hypot(b.x - p.x, b.z - p.z) < b.r + r); }

  /** One's own place among a list of points, near where the band is (or its mother): not where another is, or is off to. */
  pick(f, d, list, r) {
    const C = f.C, lead = d.kind === 'young' ? f.birds[d.n - Math.ceil(f.home.birds.filter((b) => b.kind === 'young').length)] : null, by = lead ? { x: C.x(lead.to), z: C.z(lead.to) } : f.at, all = C.near(list, by.x, by.z, lead ? 6 : r);
    for (let n = 0; n < 14 && all.length; n++) {
      const k = all[Math.floor(this.rand() * all.length)], p = C.at(k);
      if (f.birds.every((o) => o === d || (Math.hypot(C.x(o.to) - p.x, C.z(o.to) - p.z) > 2.3 && Math.hypot(o.x - p.x, o.z - p.z) > 1.6)) && !this.shut(p, 2)) return k;
    }
    return lead ? this.pick(f, { n: d.n, kind: '' }, list, r + 6) : null;
  }

  // ------------------------------------------------------------ what they make of you
  step(dt, drawn) {
    if (dt > 0) { this.now = this.people().filter((p) => p.mode !== 'fly' && p.mode !== 'cave').map((p) => ({ ...p, how: this.manner(p) })).filter((p) => p.how); this.spare = 1; }
    super.step(dt, drawn);
    if (dt <= 0) return;
    for (const f of this.flocks.values()) { f.wary = Math.max(f.wary - dt, 0); f.t += dt; this.sense(f, dt); this.mood(f, dt); }
  }
  /** How someone is taken: 'still', 'walk', 'run' or 'engine'; null: not at all. */
  manner(p) {
    const v = seems(p.mode, this.pace.get(p.id)?.v ?? 0);
    if (p.mode === 'atv' || p.mode === 'boat' || p.mode === 'aboard') return v > 0.7 ? 'engine' : 'still';
    if (p.mode === 'tent' || p.mode === 'bed') return null;
    return v < 0.5 ? 'still' : v < 4.6 ? 'walk' : 'run';
  }
  /** Does the land hide p from (x, y, z)? */
  hidden(p, x, y, z) {
    const d = Math.hypot(p.x - x, p.z - z), top = y + 0.9;
    for (let s = 4; s < d - 2.5; s += 6) if (this.island.height(p.x + ((x - p.x) * s) / d, p.z + ((z - p.z) * s) / d) > p.y + ((top - p.y) * s) / d) return true;
    return false;
  }

  sense(f, dt) {
    if ((f.lookIn = (f.lookIn ?? 0) - dt) > 0) return;
    f.lookIn = 0.2; dt = 0.2;
    let rise = 0, bolt = null, quiet = false, nearest = 1e9, who = null;
    for (const p of [...this.now, ...this.others().map((o) => ({ ...o, how: 'run', y: this.island.height(o.x, o.z) + 2 }))]) {
      let d = 1e9, one = null;
      for (const o of f.birds) { const m = Math.hypot(o.x - p.x, o.y + 1 - p.y, o.z - p.z); if (m < d) { d = m; one = o; } }
      if (d < nearest) { nearest = d; who = p; }
      if (d > 160) continue;
      let [notice, flee] = NEAR[p.how];
      const safe = f.C.safe[one.k] ?? 0, over = (p.y - 1.7 - one.y) / Math.max(d, 1);           // who's above them they fear the more; and up on the rock they fear the less
      const k = (1 - 0.5 * safe) * clamp(1 + 0.7 * over, 0.6, 1.4);
      flee *= k; notice *= 0.5 + 0.5 * k;
      if (p.how === 'walk') { notice *= 1 - 0.3 * f.trust; flee *= (0.55 + 0.45 * clamp(f.worry / 0.5)) * (1 - 0.25 * f.trust); }
      if (d > flee * 0.6 && d < notice && this.hidden(p, one.x, one.y, one.z)) { notice *= 0.5; flee *= 0.5; }                     // heard, not seen
      if (d < flee) { bolt = p; continue; }
      if (d > notice) continue;
      if (p.how === 'still') { if (d < UNEASY * k) rise = Math.max(rise, 0.14 * (1 - 0.5 * f.trust)); else quiet = true; continue; }
      const w = this.pace.get(p.id), on = w && w.v > 0.1 ? (w.vx * (one.x - p.x) + w.vz * (one.z - p.z)) / (w.v * d) : 0.6;       // straight at them, or only by
      rise = Math.max(rise, RISES[p.how] * ((notice - d) / (notice - flee)) ** 0.8 * (0.4 + 0.6 * clamp(on)));
    }
    f.near = nearest; f.who = who;
    f.trust = clamp(f.trust + (quiet && nearest < 60 ? dt / TRUST : -dt / FORGET));
    if (f.mood === 'flee') { f.again = bolt; return; }
    f.worry = clamp(f.worry + (rise > 0 ? rise : -(quiet ? SETTLES : FALLS)) * dt);
    if (bolt || f.worry >= 1) this.bolt(f, bolt ?? who);
  }

  /** Something loud at (x, z), heard this far, m. */
  startle(x, z, reach) {
    for (const f of this.flocks.values()) { const m = Math.min(...f.birds.map((d) => Math.hypot(d.x - x, d.z - z))); if (m < reach * 0.4) this.bolt(f, { x, z, y: this.island.height(x, z) }); else if (m < reach) f.worry = Math.min(f.worry + 0.4, 0.95); }
  }

  /** Up into the steepest of it, away from `from`. */
  bolt(f, from) {
    if (f.mood === 'flee' && f.t < 4) return;
    const C = f.C, m = this.middle(f);
    let best = null;
    for (let n = 0; n < 60; n++) {
      const k = C.holds[Math.floor(this.rand() * C.holds.length)], p = C.at(k), run = far(p, m), off = far(p, from);
      let w = C.safe[k] * 1.2 + clamp((p.y - from.y) / 14, -1, 1) * 0.9 + clamp((p.y - m.y) / 16, -1, 1) * 1.3 - run / 45 + Math.min(off, 45) / 16 + 0.4 * this.rand();
      if (off < 24) w -= 2;
      const on = clamp(((from.x - m.x) * (p.x - m.x) + (from.z - m.z) * (p.z - m.z)) / Math.max(run * run, 1)), by = Math.hypot(from.x - m.x - (p.x - m.x) * on, from.z - m.z - (p.z - m.z) * on);
      if (by < Math.min(far(from, m) * 0.85, 40)) w -= 2;                           // not past them
      if (this.shut(p, 8)) w -= 2;
      if (!best || w > best.w) best = { ...p, w };
    }
    f.mood = 'flee'; f.t = 0; f.worry = 1; f.trust *= 0.5; f.at = best; f.from = { x: from.x, y: from.y, z: from.z }; f.wary = this.any(...WARY); f.again = null;
    for (const d of f.birds) { d.wait = 0.05 + 0.05 * far(d, from) / 6 + this.any(0, 0.35); d.left = 0; d.then = 'alert'; d.want = 'hold'; d.hurry = true; }
  }
  middle(f) { let x = 0, y = 0, z = 0; for (const d of f.birds) { x += d.x / f.birds.length; y += d.y / f.birds.length; z += d.z / f.birds.length; } return { x, y, z }; }

  // ------------------------------------------------------------ the band
  mood(f, dt) {
    if (f.mood === 'flee') {
      if (f.again && f.t > 4 && f.birds.every((d) => !d.way)) { this.bolt(f, f.again); return; }
      if (f.birds.every((d) => !d.want && !d.way && !MIDST.has(d.act)) || f.t > 60) { f.mood = 'watch'; f.t = 0; f.worry = 0.7; for (const d of f.birds) { d.wait = 0; d.want = null; } }
      return;
    }
    if (f.worry > LOOK || (f.mood === 'watch' && f.worry > LOOK * 0.55)) {
      if (f.mood !== 'watch') { f.mood = 'watch'; f.t = 0; for (const d of f.birds) d.wait = this.any(0, 1); }
      if (f.worry > SHIFT && f.wary <= 0 && f.who) this.leave(f);
      return;
    }
    if (f.mood !== 'calm') { f.mood = 'calm'; f.t = 0; for (const d of f.birds) if (!d.way) d.left = this.any(0.5, 5); }
    const feeds = this.feeding(f) && f.wary <= 0;
    if (feeds !== f.feeds) { f.feeds = feeds; f.moveIn = 0; }
    if ((f.moveIn -= dt) > 0) return;
    f.moveIn = feeds ? this.any(110, 240) : this.any(200, 420);
    const at = this.ground4(f, feeds ? f.C.feeds : f.C.looks, f.at);
    if (at) { f.at = at; for (const d of f.birds) if (d.act !== ACT.rest || feeds) d.left = Math.min(d.left, this.any(0, 9)); }
  }
  /** Not liking it: up onto the rock at a walk, before it comes to running. */
  leave(f) {
    const C = f.C, m = this.middle(f), w = f.who;
    let best = null;
    for (let n = 0; n < 30; n++) { const k = C.holds[Math.floor(this.rand() * C.holds.length)], p = C.at(k), run = far(p, m), g = C.safe[k] - run / 30 + Math.min(far(p, w) - far(m, w), 14) / 12 + (p.y - m.y) / 20; if (!best || g > best.g) best = { ...p, g }; }
    f.at = best; f.wary = this.any(40, 90); f.feeds = false; f.moveIn = this.any(60, 120);
    for (const d of f.birds) { d.want = 'hold'; d.then = 'alert'; d.wait = this.any(0, 1.5); d.hurry = false; }
  }

  // ------------------------------------------------------------ one of them
  live(d, f, dt) {
    d.since += dt;
    if (d.wait > 0) d.wait -= dt;
    const n = ACTS[d.act];
    if (n === 'gather') { if (d.since >= LONG.gather) this.launch(d, f, d.since - LONG.gather); return; }
    if (n === 'fly') { this.fly(d, f); return; }
    if (n === 'land') { if (d.since >= LONG.land) this.start(d, ACT.stand, d.since - LONG.land); return; }
    if (n === 'turnL' || n === 'turnR') {
      if (d.since < LONG[n]) return;
      const on = TURN * d.tall; d.x -= Math.sin(d.yaw) * on; d.z -= Math.cos(d.yaw) * on; d.yaw = turnTo(d.yaw + (n === 'turnL' ? Math.PI : -Math.PI)); d.y = f.C.floor(d.x, d.y, d.z); d.from = { x: d.x, y: d.y, z: d.z };
      this.start(d, ACT.stand); return;
    }
    if (n === 'rise' || n === 'situp') { if (d.since >= UP[n]) this.start(d, ACT.stand); return; }
    const goes = d.way || (d.want && d.wait <= 0);
    if (goes && (n === 'rest' || n === 'sit')) { this.start(d, n === 'rest' ? ACT.rise : ACT.situp); return; }        // up first
    if (d.want && d.wait <= 0) { if (d.way) this.halt(d); this.set4(d, f); return; }                                    // (what it wants now goes before where it was off to)
    if (d.way) { this.go(d, f, dt); return; }
    d.v = 0;
    if (f.mood === 'flee') { if (d.act !== ACT.alert) this.start(d, ACT.alert); this.face(d, f, dt); return; }
    if (f.mood === 'watch') {
      if (d.wait > 0 || n === 'rest' || n === 'sit') return;
      if (d.act !== ACT.alert) this.start(d, ACT.alert);
      this.face(d, f, dt); return;
    }
    if ((d.left -= dt) > 0) return;
    this.next(d, f);
  }

  /** Off to where it wants to be. One way found at a time, all told: that's some work. */
  set4(d, f) {
    if (this.spare <= 0) return;
    this.spare--;
    const C = f.C, k = this.pick(f, d, d.want === 'hold' ? C.holds : d.want === 'look' ? C.looks : C.feeds, d.want === 'hold' ? 13 : 14);
    d.want = null;
    if (k === null) { d.left = this.any(2, 6); return; }
    this.head(d, f, k);
  }
  head(d, f, k) {
    const way = f.C.way(d.k, k, d.hurry, d.hurry ? this.now : NONE);
    if (!way) { d.left = this.any(2, 6); return; }
    d.way = f.C.ease(way); d.i = 1; d.to = k; d.from = { x: d.x, y: d.y, z: d.z };
  }
  halt(d) { d.way = null; d.to = d.k; }

  /** Its head and shoulders round to whoever it is, if that takes some turning. */
  face(d, f, dt) {
    const w = f.who ?? f.from; if (!w || f.C.out(d.k) !== null) return;                      // (on a ledge only the head)
    const off = turnTo(Math.atan2(d.x - w.x, d.z - w.z) - d.yaw);
    if (Math.abs(off) > 1.5 || (d.round && Math.abs(off) > 0.9)) { d.round = true; d.yaw = turnTo(d.yaw + clamp(off * 2, -1.4, 1.4) * dt); } else d.round = false;
  }

  /** At ease: what now? */
  next(d, f) {
    const r = this.rand(), C = f.C, out = C.out(d.k), level = d.k >= G || C.steep[d.k] < 0.64, off = Math.hypot(d.x - f.at.x, d.z - f.at.z), room = 14 + 2 * f.birds.length, n = ACTS[d.act];
    d.hurry = false;
    if (n === 'rest') { if (f.feeds || r < 0.35) this.start(d, ACT.rise); d.left = this.any(3, 60); return; }
    if (n === 'sit') { this.start(d, ACT.situp); d.left = this.any(4, 12); return; }
    if (n === 'paw') { this.start(d, ACT.rest); d.left = this.any(90, 300); return; }
    if (off > room || (d.then === null && !level)) { d.want = f.feeds ? 'feed' : 'look'; return; }
    if (d.then === 'alert') d.then = null;
    if (f.feeds) {
      if (n === 'graze' && r < 0.55) { d.want = 'feed'; const near = C.near(C.feeds, d.x, d.z, 4.5).filter((k) => k !== d.k && f.birds.every((o) => o === d || Math.hypot(C.x(o.to) - C.x(k), C.z(o.to) - C.z(k)) > 2.2) && !this.shut(C.at(k), 2)); if (near.length && this.spare > 0) { this.spare--; d.want = null; this.head(d, f, near[Math.floor(this.rand() * near.length)]); } return; }        // a few steps on
      if (r > 0.95 && d.kind !== 'young') { d.want = 'look'; return; }                       // off to a point of rock for a look about
      this.start(d, r < 0.75 && level ? ACT.graze : r < 0.85 ? ACT.browse : ACT.stand, 0); d.left = d.act === ACT.stand ? this.any(3, 8) : this.any(8, 26); return;
    }
    if (d.lies === d.k && level) {                                                            // where it has chosen to lie up
      if (r < 0.62) { this.start(d, out === null && this.rand() < 0.6 ? ACT.paw : ACT.rest); d.left = d.act === ACT.paw ? LONG.paw : this.any(90, 300); } else if (r < 0.72 && out === null) { this.start(d, ACT.sit); d.left = this.any(18, 50); } else { this.start(d, r < 0.82 ? ACT.perch : r < 0.9 ? ACT.browse : ACT.stand); d.left = this.any(7, 18); }
      return;
    }
    const lies = C.looks.includes(d.k) || d.k >= G;
    if (lies) { d.lies = d.k; d.left = this.any(1, 5); return; }
    d.want = 'look';
  }

  /** Along its way. */
  go(d, f, dt) {
    const C = f.C, p = d.way[d.i];
    if (!p) { this.there(d, f); return; }
    const a = d.from, dx = p.x - a.x, dz = p.z - a.z, L = Math.hypot(dx, dz), on = L > 1e-3 ? ((d.x - a.x) * dx + (d.z - a.z) * dz) / L : 0, left = L - on;
    if (L < 0.02 && !p.leap) { this.pass(d, p); return; }
    // which way: to the next leap or point, and past that as it comes near
    let to = Math.atan2(-dx, -dz);
    const q = d.way[d.i + 1];
    if (!p.leap && q && !q.leap && left < 0.6) { const s = 0.5 - left / 1.2, b = Math.atan2(p.x - q.x, p.z - q.z); to = turnTo(to + turnTo(b - to) * s); }
    const off = turnTo(to - d.yaw), ledge = p.k >= G && d.k >= G, out = C.out(d.k);
    const other = f.birds.some((o) => o !== d && (o.x - d.x) * -Math.sin(to) + (o.z - d.z) * -Math.cos(to) > 0.2 && Math.hypot(o.x - d.x, o.z - d.z) < 1.35 * d.tall && Math.abs(o.y - d.y) < 1.5 && (o.n < d.n || !o.way));       // someone right in front
    if (d.v < 0.15 && Math.abs(off) > 2 && out !== null) {                                    // round on a ledge, with the rock on one side: up on its hind legs
      const side = turnTo(out + Math.PI - d.yaw);
      if (Math.abs(Math.abs(side) - 1.5708) < 0.6) { this.start(d, side > 0 ? ACT.turnL : ACT.turnR); d.v = 0; return; }
    }
    if (p.leap) {
      d.v = 0;
      if (Math.abs(off) > 0.03) { d.yaw = turnTo(d.yaw + clamp(off * 6, -3, 3) * dt); this.tread(d, ledge || out !== null); return; }
      if (other && (d.balk = (d.balk ?? 0) + dt) < 6) { if (d.act !== ACT.stand) this.start(d, ACT.stand); return; }
      d.balk = 0; d.yaw = to; this.start(d, ACT.gather); return;
    }
    const rise = L > 0.05 ? (p.y - a.y) / L : 0, best = paceOf(rise, ledge, d.hurry) * d.tall ** 0.5 / Math.sqrt(1 + rise * rise), stop = !q || q.leap ? Math.sqrt(2 * (d.hurry ? 6 : 1.2) * Math.max(left, 0)) + 0.12 : 1e9;
    d.v = Math.min(d.v, best * 1.7 + 0.1);
    let want = Math.min(best * clamp(Math.cos(off) * 1.25 - 0.2, 0, 1), stop);
    if (other && (d.balk = (d.balk ?? 0) + dt) < 5) want = 0; else if (!other) d.balk = 0;
    d.v += clamp(want - d.v, -(d.hurry ? 14 : 3) * dt, (d.hurry ? 7 : 1.4) * dt);
    d.yaw = turnTo(d.yaw + clamp(off * (d.hurry ? 7 : 4), d.hurry ? -4 : -2, d.hurry ? 4 : 2) * dt);
    if (other && d.v < 0.02) { if (d.act !== ACT.stand) this.start(d, ACT.stand); return; }
    this.tread(d, ledge);
    const m = on + d.v * dt;
    if (m >= L - 0.01) { d.x = p.x; d.z = p.z; const y = p.k < G ? this.ground.height(p.x, p.z) : C.floor(p.x, p.y, p.z); d.y += clamp(y - d.y, -0.15, 0.15); this.pass(d, p); return; }
    d.x = a.x + (dx * m) / L; d.z = a.z + (dz * m) / L; const y = p.k < G && d.k < G ? this.ground.height(d.x, d.z) : C.floor(d.x, Math.max(d.y, a.y + rise * m), d.z);
    d.y = (p.k < G) === (d.k < G) ? y : d.y + clamp(y - d.y, -2.6 * d.v * dt, 2.6 * d.v * dt);          // (up over the edge of a ledge, not all at once)
  }
  tread(d, ledge) { const act = ledge ? ACT.edge : ACT.go; if (d.act !== act) this.start(d, act); }
  pass(d, p) { d.k = p.k; d.i++; d.from = { x: d.x, y: d.y, z: d.z }; }
  there(d, f) { d.way = null; d.to = d.k; if (!d.want) d.hurry = false; d.lies = d.want === null && !f.feeds ? d.k : null; this.start(d, ACT.stand); d.left = f.feeds ? this.any(0.3, 2) : this.any(1, 6); }

  /** Off the ground. */
  launch(d, f, over) {
    const p = d.way?.[d.i];
    if (!p?.leap) { this.start(d, ACT.stand); return; }
    const L = Math.hypot(p.x - d.x, p.z - d.z), y = f.C.floor(p.x, p.y, p.z), e = 0.32 * d.tall, ux = (p.x - d.x) / L, uz = (p.z - d.z) / L;
    d.leap = { x: d.x, y: d.y, z: d.z, to: p, end: y, ...arcOf(L, y - d.y, d.tall) };
    d.fish = Math.round(d.leap.T * 100) / 100; d.leap.T = d.fish; d.leap.up = (y - d.y) / d.fish + (JUMP.gravity * d.fish) / 2;
    d.pitch = clamp(Math.atan2(f.C.floor(p.x + ux * e, y, p.z + uz * e) - f.C.floor(p.x - ux * e, y, p.z - uz * e), 2 * e), -0.9, 0.9);
    this.start(d, ACT.fly, over); this.fly(d, f);
  }
  fly(d, f) {
    const l = d.leap, t = Math.min(d.since, l.T), k = t / l.T;
    d.x = l.x + (l.to.x - l.x) * k; d.z = l.z + (l.to.z - l.z) * k; d.y = l.y + l.up * t - (JUMP.gravity * t * t) / 2;
    if (d.since < l.T) return;
    d.y = l.end; this.pass(d, l.to); d.leap = null; d.pitch = 0; this.start(d, ACT.land, d.since - l.T);
  }

  passed() { this.flocks.clear(); this.lookIn = 0; }

  /** As for all; but turned about on a ledge it's all at once the other way round (the movement has it so already), not by and by. */
  where(joined, t) {
    if (!joined) return super.where(false, t);
    const out = [];
    for (const [id, d] of this.tracks) {
      let s = moment(d.track, t);
      if (!s) continue;
      const n = d.track.findIndex((q) => q.t > t), a = d.track[n - 1], b = d.track[n];
      if (a && b && ROUND.has(a.act) && !ROUND.has(b.act)) { const p = ROUND.has(s.act) ? a : b; s = { ...s, x: p.x, y: p.y, z: p.z, yaw: p.yaw }; }
      out.push({ id, kind: d.kind, size: d.size, ...s });
    }
    return out;
  }
}
const ROUND = new Set([ACT.turnL, ACT.turnR]);
const MIDST = new Set(['gather', 'fly', 'land', 'turnL', 'turnR', 'rise', 'situp'].map((n) => ACT[n]));       // what it can't break off
