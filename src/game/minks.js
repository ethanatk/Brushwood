// The minks. Each lives by itself along a stretch of tide line or stream bank, its beat: a string of posts a few steps from the water's edge, and one or two dens, the hollows under
// boulders. It isn't there every day, and when it is, it lies up for a good part of it.
//
// Out of its den it's never at anything for long: it bounds on to the next post, noses under the stones there, stands up for a look round, slips in where the water is quiet, dives a few
// times, and comes out again. What it catches it carries home in its jaws, or eats on the spot. At the end of its beat, or when it has had enough, it goes back under a boulder.
//
// It's bold for its size, but quick. What it makes of you is one number, its worry (0..1), as with the otters. It stops and looks first; then it's off round the far side of the nearest boulder
// and gone, or under water, if that's nearer. It can't leave it at that, though: before long it puts its head out again to see. Whoever keeps still it soon takes for part of the shore.
//
// The host moves them and tells the rest, and their homes come from the seed, as with the birds (flight.js); what they share with the otters is in shore.js. y: the ground under one;
// afloat, the water's surface; under water, its own middle. pitch: how it's tipped, swimming. fish: how wet it is, 0..1. bank: 1 when it has something in its jaws. In its den it's 'hid': there, but not to be seen.
import { TAU, clamp, turnTo } from './flight.js';
import { Shore, far, toward } from './shore.js';
import { ROCK_CELL, TREE_CELL, rockAt, treeAt, trunk } from '../world/trees.js';

export const ACTS = ['stand', 'alert', 'sit', 'forage', 'groom', 'eat', 'shake', 'walk', 'bound', 'carry', 'run', 'slip', 'enter', 'paddle', 'float', 'dive', 'swim', 'out', 'hid'];
export const ACT = Object.fromEntries(ACTS.map((n, i) => [n, i]));
/** m/s at which each goes by at its own pace; and s that the movements last that are gone through once (assets/models/mink.json). */
export const GAITS = { walk: 0.38, bound: 1.5, carry: 1.2, run: 2.6, slip: 0.5, paddle: 0.5, swim: 0.6 };
export const LONG = { shake: 1.1, enter: 0.8, dive: 0.9, out: 1.1 };
/** How far on and up those that carry it along do so (m, for one of size 1), and how steeply down it points at the end (degrees). */
export const ENDS = { enter: { on: 0.5986, up: -0.3334, down: 50 }, dive: { on: 0.5392, up: -0.4042, down: 62 }, out: { on: 0.37, up: 0.07, down: 0 } };
const IDLE = ['stand', 'alert', 'sit', 'forage', 'groom', 'eat', 'shake', 'hid'];
export const LAND = new Set([...IDLE, 'walk', 'bound', 'carry', 'run', 'slip'].map((n) => ACT[n]));
/** The female is the same animal, smaller. */
export const FEMALE = 0.87;
export const MINK = { ACTS, ACT, KINDS: ['adult'], STANDS: new Set(IDLE.map((n) => ACT[n])), LONG, ENDS, FLOW: 0.5, CELL: 640, KEEPS: 0.92, TODAY: 0.7, LUCK: 1960, WAKE: 250, SLEEP: 330, TELL: 220 };

const STEP = 5, MOST = 13;              // m from one post to the next along the shore; and how many each way
const ALONE = 55;                       // m: the middle of its beat is this far inside its square, so that no two share a bank
const GIRTH = [1.6, 1, 2.35];           // m: how wide each of the three boulders is at the foot, at scale 1 (assets/models/boulders.glb)
const HOLLOW = 0.55;                    // m: a boulder must be this wide for a den
const WADES = 0.09;                     // m deep: here it's afloat
const DIVES = 0.62;                     // m deep: ... and here it can go under
// how near someone may come to it ashore: [they're noticed, they're fled from], m
const NEAR = { still: [6, 1.7], walk: [25, 8.5], run: [38, 15], engine: [48, 20], swim: [16, 6] };
const RISES = { still: 0, walk: 0.25, run: 0.45, engine: 0.4, swim: 0.14 };              // how fast worry grows, a second, close by
const FALLS = 0.06, SETTLES = 0.13, UNEASY = 2.5, TRUST = 45, FORGET = 240;               // (as with the otters)
export const LOOK = 0.2;                // worry at which it stops to look
const DUCKS = { still: 2.6, walk: 6, run: 10, engine: 18, swim: 5 };                      // m: afloat, it dives from whoever is this near
const KEEPS_OFF = { still: 2.7, walk: 12, run: 20, engine: 26, swim: 9 };                // m: posts and dens this near to someone are left out
const PACE = { walk: 0.38, slip: 0.55, bound: 1.5, carry: 1.2, run: 2.5 };

export class Minks extends Shore {
  constructor(game) { super(MINK, game); }

  // ------------------------------------------------------------ where they live
  * seek(i, j) {
    const { hash } = this.island, C = this.K.CELL, N = 20, G = C / N, x0 = i * C, z0 = j * C;
    if (hash(i, j, 1950) > this.K.KEEPS) return null;
    const W = [], found = [];
    for (let a = 0; a <= N; a++) { for (let b = 0; b <= N; b++) W.push(!!this.wet(x0 + a * G, z0 + b * G)); yield; }
    for (let a = 0; a <= N; a++) for (let b = 0; b <= N; b++) for (const [c, d] of [[a + 1, b], [a, b + 1]]) {
      if (c > N || d > N || W[a * (N + 1) + b] === W[c * (N + 1) + d]) continue;
      let p = [x0 + a * G, z0 + b * G], q = [x0 + c * G, z0 + d * G];
      if (!W[a * (N + 1) + b]) [p, q] = [q, p];
      for (let k = 0; k < 10; k++) { const m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; if (this.wet(...m)) p = m; else q = m; }
      found.push({ x: p[0], z: p[1], luck: hash(i * 97 + found.length, j, 1951) });
    }
    yield;
    const inside = (p) => Math.min(p.x - x0, p.z - z0, x0 + C - p.x, z0 + C - p.z) > ALONE;
    // where there are boulders by the water, first, and along streams
    for (const p of found) { p.stones = this.stones(p, 34).length; p.runs = (this.wet(p.x, p.z)?.flow ?? 0) > 0.12 ? 1 : 0; yield; }
    found.sort((p, q) => Math.min(q.stones, 2) + q.luck + q.runs - Math.min(p.stones, 2) - p.luck - p.runs);
    let best = null, tried = 0;
    for (const p of found) {
      if (tried >= 7) break;
      if (!p.stones || !inside(p)) continue;
      if (best && far(best.posts[best.posts.length >> 1], p) < 60) continue;
      tried++;
      const beat = yield* this.beat(p), m = beat?.posts[beat.posts.length >> 1];
      if (beat && inside(m) && (!best || beat.good > best.good)) best = beat;
    }
    if (!best) return null;
    const mid = best.posts[best.posts.length >> 1], male = hash(i, j, 1952) < 0.5;
    return { key: `${i},${j}`, x: mid.x, z: mid.z, posts: best.posts, dens: best.dens, birds: [{ kind: 'adult', size: Math.round((male ? 1 : FEMALE) * (0.95 + 0.1 * hash(i, j, 1953)) * 100) / 100 }] };
  }

  /** The beat along the shore both ways from the water's edge at p, or null: { posts, dens, good }. */
  * beat(p) {
    const first = this.post(p.x, p.z);
    if (!first) return null;
    const posts = [first];
    for (const way of [1, -1]) {
      let at = first, miss = 0;
      for (let n = 0; n < MOST && miss < 2; n++) {
        const s = STEP * (1 + miss), e = this.edge(at.rim.x - at.out[1] * s * way, at.rim.z + at.out[0] * s * way, at.out);
        yield;
        const q = e && this.post(e.x, e.z), pts = q && Math.abs(q.level - at.level) < 0.9 && far(q, at) < 2 * s && far(q, at) > 2 && this.route(at, q);
        yield;
        if (!pts) { miss++; continue; }
        if (posts.some((o) => o !== at && far(o, q) < 3)) break;                 // round a pond, or back along the other bank
        if (way > 0) { at.next = pts; posts.push(q); } else { q.next = [...pts].reverse().slice(1); q.next.push({ x: at.x, z: at.z }); posts.unshift(q); }
        at = q; miss = 0;
      }
    }
    if (posts.length < 9) return null;
    const dens = [];
    for (const b of this.stones(posts[posts.length >> 1], 95)) {
      let n = -1, m = 18 + b.r;
      posts.forEach((q, k) => { const d = far(q, b); if (d < m) { m = d; n = k; } });
      yield;
      if (n < 0) continue;
      const doors = [], y = this.island.height(b.x, b.z);
      for (let k = 0; k < 10; k++) {                                            // the ways in under it, all round
        const a = k * 0.6283, q = { x: b.x + Math.cos(a) * (b.r + 0.3), z: b.z + Math.sin(a) * (b.r + 0.3) };
        if (!this.wet(q.x, q.z) && Math.abs(this.island.height(q.x, q.z) - y) < 0.7 && !this.solids(q, 0.1, b).length) doors.push(q);
      }
      if (doors.length < 3 || !doors.some((q) => this.route(posts[n], q))) continue;
      dens.push({ x: b.x, z: b.z, r: b.r, post: n, doors });
      if (dens.length > 3) break;
    }
    if (!dens.length) return null;
    const swims = posts.filter((q) => q.off).length / posts.length;
    return { posts, dens, good: Math.min(dens.length, 2) * 0.6 + swims + posts.length / 27 + 0.5 * p.luck + 1.1 * p.runs - 0.6 * first.woods };
  }

  /** The water's edge nearest to (x, z), looking up and down the shore from there, or null: `out` is the way to the water. */
  edge(x, z, out) {
    const on = (u) => [x + out[0] * u, z + out[1] * u];
    let best = null, was = !!this.wet(...on(-6));
    for (let u = -5.25; u <= 6; u += 0.75) { const w = !!this.wet(...on(u)); if (w && !was && (best === null || Math.abs(u) < Math.abs(best))) best = u; was = w; }
    if (best === null) return null;
    let a = best, b = best - 0.75;
    for (let k = 0; k < 7; k++) { const c = (a + b) / 2; if (this.wet(...on(c))) a = c; else b = c; }
    const [px, pz] = on(a);
    return { x: px, z: pz };
  }

  /** A post by the water's edge at (x, z), or null: { x, z, y } on dry land, the way out over the water, `rim` at the edge, `off` water to dive in before it; steep: can it be plunged from, and climbed out at? */
  post(x, z) {
    const w = this.wet(x, z), H = (a, b) => this.island.height(a, b);
    if (!w) return null;
    let gx = H(x - 0.8, z) - H(x + 0.8, z), gz = H(x, z - 0.8) - H(x, z + 0.8);
    const g = Math.hypot(gx, gz);
    if (g < 0.02) return null;
    gx /= g; gz /= g;
    const level = w.y, on = (m) => ({ x: x - gx * m, z: z - gz * m });
    let p = null;
    for (const m of [1.3, 0.9, 1.8, 2.4]) {
      const q = on(m), h = H(q.x, q.z) - level;
      if (h < 0.05 || h > 1.3 || h > 0.95 * m || this.wet(q.x, q.z)) continue;
      if ([0, 1.57, 3.14, 4.71].some((a) => Math.abs(H(q.x + Math.cos(a) * 0.4, q.z + Math.sin(a) * 0.4) - h - level) > 0.4) || this.solids(q, 0.15).length || this.strewn(q)) continue;
      p = { ...q, y: h + level }; break;
    }
    if (!p) return null;
    const s = this.island.sample(p.x, p.z), woods = s.forest;
    let off = null, steep = null, calm = w.flow < this.K.FLOW;
    if (calm && level === 0) { let n = 0; for (let a = 0; a < 12; a++) if ([70, 150, 260].some((r) => H(x + Math.cos(a * 0.5236) * r, z + Math.sin(a * 0.5236) * r) > 0)) n++; calm = n >= 7; }          // (not into the surf)
    if (calm) for (let m = 1.2; m <= 11 && !off; m += 0.7) { const q = on(-m), d = this.deep(q.x, q.z, level); if (d < 0.02) break; if (d > DIVES + 0.15 && [0, 1.57, 3.14, 4.71].every((a) => this.deep(q.x + Math.cos(a) * 1.3, q.z + Math.sin(a) * 1.3, level) > 0.3)) off = q; }
    if (off) for (let m = 0.08; m < 0.7 && !steep; m += 0.1) { const q = on(m), h = H(q.x, q.z) - level, a = on(m - 0.62), b = on(m - 0.4); if (h > 0.02 && h < 0.18 && this.deep(a.x, a.z, level) > 0.5 && this.deep(b.x, b.z, level) > 0.26) steep = q; }
    return { ...p, level, out: [gx, gz], rim: on(0), off, steep, woods, next: null };
  }

  /** The boulders within r m of p that are big enough to den under: [{ x, z, r }]. */
  stones(p, r) {
    const out = [];
    for (let i = Math.floor((p.x - r) / ROCK_CELL); i <= Math.floor((p.x + r) / ROCK_CELL); i++) for (let j = Math.floor((p.z - r) / ROCK_CELL); j <= Math.floor((p.z + r) / ROCK_CELL); j++) {
      const b = rockAt(this.island, i, j);
      if (b && far(b, p) < r && GIRTH[b.look] * b.scale > HOLLOW && !this.wet(b.x, b.z)) out.push({ x: b.x, z: b.z, r: GIRTH[b.look] * b.scale });
    }
    return out.sort((a, b) => far(a, p) - far(b, p));
  }
  /** What there is to run into within r m of p: trunks and boulders, [{ x, z, r }]. not: the boulder it's going to. */
  solids(p, r, not = null) {
    const out = [];
    for (const [C, at, wide] of [[TREE_CELL, treeAt, (t) => trunk(t) + 0.1], [ROCK_CELL, rockAt, (b) => GIRTH[b.look] * b.scale]]) for (let i = Math.floor((p.x - r) / C) - 1; i <= Math.floor((p.x + r) / C) + 1; i++) for (let j = Math.floor((p.z - r) / C) - 1; j <= Math.floor((p.z + r) / C) + 1; j++) {
      const t = at(this.island, i, j), w = t && wide(t);
      if (t && far(t, p) < r + w && !(not && t.x === not.x && t.z === not.z)) out.push({ x: t.x, z: t.z, r: w });
    }
    return out;
  }
  /** A way over the ground from a to b, round what's between: [{ x, z }, …, b]; or null, if there's water or a step in it. */
  route(a, b) {
    const pts = [{ x: a.x, z: a.z }, { x: b.x, z: b.z }], things = this.solids({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }, far(a, b) / 2 + 0.6);
    for (let n = 0, k = 0; k < pts.length - 1 && n < 7;) {
      const p = pts[k], q = pts[k + 1], L = far(p, q) || 1, ux = (q.x - p.x) / L, uz = (q.z - p.z) / L;
      let hit = null;
      for (const s of things) {
        const on = (s.x - p.x) * ux + (s.z - p.z) * uz, by = (s.x - p.x) * uz - (s.z - p.z) * ux, r = s.r + 0.18;
        if (on > 0 && on < L && Math.abs(by) < r && far(s, p) > r - 0.05 && far(s, q) > r - 0.05 && (!hit || on < hit.on)) hit = { on, by, r, s };
      }
      if (!hit) { k++; continue; }
      const side = hit.by > 0 ? -1 : 1, m = hit.r + 0.35;                      // (by the side it's nearer to)
      pts.splice(k + 1, 0, { x: hit.s.x + uz * m * side, z: hit.s.z - ux * m * side }); n++;
    }
    for (let k = 0; k < pts.length - 1; k++) {
      const p = pts[k], q = pts[k + 1], n = Math.max(Math.ceil(far(p, q) / 0.6), 1);
      for (let u = 1, was = this.island.height(p.x, p.z); u <= n; u++) {
        const x = p.x + ((q.x - p.x) * u) / n, z = p.z + ((q.z - p.z) * u) / n, h = this.island.height(x, z), w = this.wet(x, z);
        if (Math.abs(h - was) > 0.55 || (w && w.deep > WADES)) return null;
        was = h;
      }
    }
    return pts.slice(1);
  }

  // ------------------------------------------------------------ coming to be
  wake(home) {
    if (!this.here(home)) { home.none = true; return; }
    if (home.none && this.off(home.x, home.z) < 160) return;                     // a new day, and it's there now: but not all at once before someone's eyes
    home.none = false;
    const f = { home, birds: [], phase: 'out', left: 0, worry: 0, trust: 0, wary: 0, who: null, near: 1e9 };
    this.flocks.set(home.key, f);
    const n = Math.floor(this.rand() * home.posts.length), p = home.posts[n];
    const d = { id: `${home.key}:0`, ...home.birds[0], x: p.x, y: p.y, z: p.z, yaw: this.any(0, TAU), pitch: 0, bank: 0, fish: 0, act: ACT.stand, since: 0, v: 0, mood: 'stay', left: 0, then: null, at: n, way: this.rand() < 0.5 ? 1 : -1, spot: p, path: [], den: null, air: 0, dives: 0, dash: 0, wait: 0, age: 0, busy: 0 };
    f.birds.push(d);
    this.turn(f, this.sleepy() ? 'rest' : 'out'); f.left *= 0.3 + 0.7 * this.rand();
    if (f.phase === 'rest' || !this.free(p) || this.off(p.x, p.z) < 45) this.hide(f, d, home.dens[Math.floor(this.rand() * home.dens.length)], f.phase === 'rest' ? f.left : this.any(4, 25));
    else this.idle(f, d);
  }
  /** Is it a time to lie up? They're about most toward dawn and dusk and by night, but on and off all day. */
  sleepy() { const h = this.hour(); return this.rand() < (this.rough() ? 0.8 : h > 10.5 && h < 15 ? 0.42 : 0.28); }
  turn(f, phase) { f.phase = phase; f.left = phase === 'out' ? this.any(150, 330) : this.any(90, 260); }
  /** Nobody by, there, and nothing of anybody's? */
  free(p, r = 0) { return !(this.now ?? []).some((q) => far(q, p) < KEEPS_OFF[q.how] + r) && !this.blocks().some((b) => far(b, p) < b.r + 3 + r); }

  step(dt, drawn) {
    if (dt > 0) this.now = this.people().filter((p) => p.mode !== 'fly' && p.mode !== 'cave').map((p) => ({ ...p, how: this.manner(p) })).filter((p) => p.how);
    super.step(dt, drawn);
    if (dt <= 0) return;
    for (const f of this.flocks.values()) { f.left -= dt; f.wary = Math.max(f.wary - dt, 0); this.sense(f, dt); }
  }

  // ------------------------------------------------------------ what it makes of you
  ashore(d) { return LAND.has(d.act) || d.act === ACT.out; }

  sense(f, dt) {
    const o = f.birds[0], land = this.ashore(o) && o.act !== ACT.hid;
    let rise = 0, bolt = null, quiet = false, nearest = 1e9, who = null;
    for (const p of [...this.now, ...this.others().map((q) => ({ ...q, how: 'run', y: this.island.height(q.x, q.z) + 2 }))]) {
      const d = far(o, p);
      if (d < nearest) { nearest = d; who = p; }
      if (p.how === 'still' && d > UNEASY && d < 60) quiet = true;
      if (d > 60 || !land) continue;
      let [notice, flee] = NEAR[p.how];
      if (p.how === 'walk' || p.how === 'swim') { notice *= 1 - 0.3 * f.trust; flee *= (0.6 + 0.4 * clamp(f.worry / 0.5, 0, 1)) * (1 - 0.35 * f.trust); }
      if (p.how === 'still') flee *= 1 - 0.4 * f.trust;
      if (o.act === ACT.forage || o.act === ACT.eat) notice *= 0.8;                                                           // (its nose under a stone)
      if (d > flee * 0.6 && d < notice && this.hidden(p, o.x, o.z)) { notice *= 0.6; flee *= 0.6; }                          // heard, not seen
      if (d < flee) { bolt = p; continue; }
      if (d > notice) continue;
      if (p.how === 'still') { if (d < UNEASY) rise = Math.max(rise, 0.12 * (1 - 0.7 * f.trust)); continue; }
      const w = this.pace.get(p.id), on = w && w.v > 0.1 ? (w.vx * (o.x - p.x) + w.vz * (o.z - p.z)) / (w.v * d) : 0.6;       // straight at it, or only by
      rise = Math.max(rise, RISES[p.how] * ((notice - d) / (notice - flee)) ** 0.8 * (0.35 + 0.65 * clamp(on, 0, 1)));
    }
    f.who = who; f.near = nearest;
    f.trust = clamp(f.trust + (quiet ? dt / TRUST : -dt / FORGET), 0, 1);
    f.worry = clamp(f.worry + (rise > 0 ? rise : -(quiet ? SETTLES : FALLS)) * dt, 0, 1);
    if (bolt) f.worry = 1;
    if (f.worry >= 1 && land && who) this.flee(f, o, bolt ?? who);
  }

  /** Something loud at (x, z), heard this far, m. */
  startle(x, z, reach) {
    for (const f of this.flocks.values()) for (const d of f.birds) {
      const m = Math.hypot(d.x - x, d.z - z);
      if (m > reach || d.act === ACT.hid) continue;
      f.worry = Math.max(f.worry, m < reach * 0.5 ? 1 : 0.5);
      if (this.ashore(d)) { if (m < reach * 0.5) this.flee(f, d, { x, z }); } else if (m < reach * 0.6) this.duck(f, d, { x, z });
    }
  }

  /** Off: round the back of a boulder and under it, or into the water, whichever is sooner; and not past whoever it's running from. */
  flee(f, d, from) {
    if (d.fled || d.mood === 'clip') return;
    d.fled = true; d.from = { x: from.x, z: from.z }; d.wait = this.any(0.05, 0.3);
    f.wary = Math.max(f.wary, this.any(14, 34) * (1 - 0.5 * f.trust));
    const near = far(d, from), past = (p) => { const m = far(p, d) || 1, on = ((from.x - d.x) * (p.x - d.x) + (from.z - d.z) * (p.z - d.z)) / m; return on > 0 && on < m + 2 && Math.sqrt(Math.max(near * near - on * on, 0)) < 0.55 * near; };
    let best = null;
    for (const den of f.home.dens) {
      const door = this.door(den, d, from), way = door && this.wayTo(f, d, den, door);
      if (!way) continue;
      const cost = way.long / 2.3 + (past(den) ? 15 : 0) + (far(den, from) < 3 ? 15 : 0);                                // s
      if (!best || cost < best.cost) best = { cost, go: () => this.goHome(f, d, den, door, way, 'run') };
    }
    const s = this.byWater(f, d);
    if (s) { const cost = s.steep ? far(d, s.steep) / 2 + 1 : far(d, s.rim) / 2 + 1.15 * far(s.rim, s.off) + 3.5 + (past(s.off) ? 12 : 0); if (!best || cost < best.cost) best = { cost, go: () => this.toWater(f, d, s) }; }
    if (best && best.cost < 25) { best.go(); return; }
    this.awayFrom(f, d, from);
  }
  /** On along its beat, away from there. */
  awayFrom(f, d, from) {
    const P = f.home.posts, a = Math.max(d.at - 1, 0), b = Math.min(d.at + 1, P.length - 1), way = far(P[b], from) - far(P[a], from) > 0 ? 1 : -1, to = clamp(d.at + way * 4, 0, P.length - 1);
    if (to === d.at) { d.fled = false; f.worry = 0.6; this.start(d, 'alert'); d.mood = 'stay'; d.left = 1.5; return; }
    d.way = way;
    this.go(d, this.along(f, d, to), 'run', () => { d.at = to; d.spot = P[to]; d.fled = false; this.idle(f, d); });
  }

  // ------------------------------------------------------------ one of them
  live(d, f, dt) {
    d.since += dt; d.age += dt;
    d.fish = clamp(d.fish + (!this.ashore(d) || d.act === ACT.enter ? dt / 1.0 : -dt / (d.act === ACT.shake && d.since > 0.4 ? 1.8 : d.act === ACT.hid ? 30 : 110)), 0, 1);
    switch (d.mood) {
      case 'stay': this.staying(f, d, dt); break;
      case 'go': this.going(f, d, dt); break;
      case 'hid': this.lying(f, d, dt); break;
      case 'clip': this.clip(f, d, dt); break;
      case 'surface': this.surfaced(f, d, dt); break;
      case 'look': this.looking(f, d, dt); break;
      case 'under': this.under(f, d, dt); break;
    }
    if (d.act !== ACT.swim) d.pitch *= Math.exp(-dt * 6);
  }

  // ---- ashore
  /** What next, at its post? */
  idle(f, d) {
    d.mood = 'stay'; d.v = 0; d.busy++;
    const set = (act, a, b = a) => { this.start(d, act); d.left = this.any(a, b); }, r = this.rand();
    if (d.fish > 0.6) { set('shake', LONG.shake); d.fish = Math.min(d.fish, 0.9); return; }
    if (f.worry > LOOK) { set(f.near > 11 && r < 0.6 ? 'sit' : 'alert', 2.5, 5); return; }
    if (d.bank) { if (this.rand() < 0.7 && this.homeward(f, d, 'carry')) return; d.bank = 0; set('eat', 10, 20); return; }
    if (f.left < 0) { if (this.homeward(f, d, 'bound')) return; f.left = 20; }
    if (far(d, d.spot) > 1.2) { this.go(d, this.route(d, d.spot) ?? [{ x: d.spot.x, z: d.spot.z }], 'bound', () => this.idle(f, d)); return; }                        // (just out of its den)
    if (d.busy === 1) { if (r < 0.55) set('stand', 0.8, 2.6); else set('forage', 3.5, 11); return; }                // just come: a sniff round, or straight to it
    if (d.busy < 5) {
      if (r < 0.40) { set('forage', 5, 14); return; }
      if (r < 0.54) { set('sit', 4, 9); return; }
      if (r < 0.61) { set('groom', 5, 12); return; }
      if (d.act === ACT.forage && r < 0.71) { set('eat', 7, 14); return; }                                           // something under that stone
    }
    const s = d.spot;
    if (s.off && r > 0.8 && d.fish < 0.3 && this.free(s.off) && this.free(s)) { d.dives = 1 + Math.floor(3.5 * this.rand()); this.toWater(f, d, s); return; }
    this.onward(f, d);
  }
  /** On along its beat, by one post or a few. */
  onward(f, d) {
    const P = f.home.posts;
    if (this.curious(f, d)) return;
    d.busy = 0;
    for (let k = 0; k < 2; k++) {
      let to = d.at;
      for (let n = 1 + Math.floor(3.2 * this.rand()); n > 0; n--) { const q = P[to + d.way]; if (!q || !this.free(q)) break; to += d.way; }
      if (to !== d.at) { const r = this.rand(); this.go(d, this.along(f, d, to), r < 0.72 ? 'bound' : r < 0.88 ? 'walk' : 'slip', () => { d.at = to; d.spot = P[to]; this.idle(f, d); }); return; }
      d.way = -d.way;
    }
    if (!this.free(d.spot) && this.homeward(f, d, 'bound')) return;
    this.start(d, 'stand'); d.left = this.any(2, 5); d.mood = 'stay'; d.busy = 1;
  }
  /** Somebody who has kept still a good while: nearer, for a look at them. True if it's off to do so. */
  curious(f, d) {
    const n = f.who;
    if (f.trust < 0.4 || f.near > 16 || f.near < 4 || n?.how !== 'still' || d.bank || this.t < (d.nosy ?? 0) || !this.now.every((p) => p.how === 'still' || far(p, d) > 30) || this.rand() < 0.3) return false;
    const m = far(d, n), k = this.any(3, 3.8) / m, a = this.any(-0.5, 0.5), ux = (d.x - n.x) * k, uz = (d.z - n.z) * k, p = { x: n.x + ux * Math.cos(a) - uz * Math.sin(a), z: n.z + ux * Math.sin(a) + uz * Math.cos(a) };
    const way = !this.blocks().some((b) => far(b, p) < b.r + 1.2) && !this.solids(p, 0.2).length && this.route(d, p);
    d.nosy = this.t + this.any(40, 110);
    if (!way) return false;
    this.go(d, way, this.rand() < 0.5 ? 'walk' : 'slip', () => { d.v = 0; this.face(d, toward(d, n), () => { d.mood = 'stay'; d.busy = 5; this.start(d, 'sit'); d.left = this.any(5, 10); }); });
    return true;
  }
  /** The way along its beat from where it is to post `to`. */
  along(f, d, to) {
    const P = f.home.posts, s = P[d.at], out = far(d, s) > 0.7 ? this.route(d, s) ?? [{ x: s.x, z: s.z }] : [];
    if (to > d.at) for (let k = d.at; k < to; k++) out.push(...P[k].next);
    else for (let k = d.at - 1; k >= to; k--) out.push(...[...P[k].next].reverse().slice(1), { x: P[k].x, z: P[k].z });
    return out;
  }

  staying(f, d, dt) {
    d.y += clamp(this.island.height(d.x, d.z) - d.y, -3 * dt, 3 * dt); d.left -= dt; d.v = 0;
    if (f.worry > LOOK && d.act !== ACT.alert && d.act !== ACT.sit && d.act !== ACT.shake) {
      if ((d.wait -= dt) <= 0) { this.start(d, 'alert'); d.left = this.any(2.5, 5); }
      return;
    }
    d.wait = this.any(0.1, 0.7);
    if (d.left <= 0) this.idle(f, d);
  }

  /** Over the ground, from one of pts to the next, and then. */
  go(d, pts, gait, then) { d.mood = 'go'; d.path = pts; d.gait = gait; d.then = then; d.age = 0; d.wading = false; d.pause = 0; }

  going(f, d, dt) {
    if (d.fled && d.wait > 0) { d.wait -= dt; return; }
    const w = this.wet(d.x, d.z);
    if (d.wading && w && w.deep > WADES * d.size) { d.wading = false; this.start(d, 'paddle'); d.then(); return; }
    // stopping on its way, as someone comes nearer
    if (!d.fled && !d.wading && f.worry > LOOK && f.near > NEAR.still[0]) {
      if (d.pause <= 0) { d.pause = this.any(1.6, 3.5); d.v = 0; this.start(d, f.near > 12 && this.rand() < 0.5 ? 'sit' : 'alert'); }
    }
    if (d.pause > 0) { d.pause -= dt; d.age -= dt; d.y += clamp(this.island.height(d.x, d.z) - d.y, -3 * dt, 3 * dt); if (d.pause > 0) return; if (f.worry > LOOK) { d.pause = 0.6; return; } }
    while (d.path.length > 1 && far(d, d.path[0]) < 0.35) d.path.shift();
    const to = d.path[0], m = far(d, to), off = turnTo(toward(d, to) - d.yaw), last = d.path.length === 1;
    if ((last && m < 0.16) || d.age > 60) { d.wading = false; d.then(); return; }
    const hurry = d.fled ? 'run' : d.gait, most = PACE[last && m < 0.3 && !d.fled ? 'walk' : hurry], want = most * d.size * (w ? 0.7 : 1) * clamp(Math.cos(off) * 1.4, 0.12, 1) * (hurry === 'run' ? 1 : 0.9 + 0.1 * Math.sin(d.age * 1.7));
    d.yaw = turnTo(d.yaw + clamp(off * 9, -6.5, 6.5) * dt);
    d.v += clamp(want - d.v, -9 * dt, 7 * dt);
    const v = d.v / d.size;
    this.start(d, d.gait === 'slip' && !d.fled ? 'slip' : v < 0.72 ? 'walk' : v > 1.95 ? 'run' : d.bank ? 'carry' : 'bound');
    d.x -= Math.sin(d.yaw) * d.v * dt; d.z -= Math.cos(d.yaw) * d.v * dt;
    d.y += clamp(this.island.height(d.x, d.z) - d.y, -(0.6 + 1.2 * d.v) * dt, 4 * dt);
  }

  /** From the panel: the one nearest to p, out of its den and on its beat, so that it can be found. */
  show(p) {
    const f = [...this.flocks.values()].sort((a, b) => far(a.birds[0], p) - far(b.birds[0], p))[0];
    let home = f?.home;
    if (!home) { home = this.homesNear(p.x, p.z, 2500)[0]?.home; if (!home) return; this.now ??= []; home.none = false; this.wake(home); }
    const g = this.flocks.get(home.key), d = g?.birds[0];
    if (!d) return;
    this.turn(g, 'out');
    if (d.act === ACT.hid) { const s = d.spot; Object.assign(d, { x: s.x, z: s.z, y: s.y, busy: 1, wary: false }); this.idle(g, d); }
  }

  // ---- its dens
  /** Which way in under that boulder: the one that's away from `from`, if there's someone; else the nearest. */
  door(den, d, from = null) {
    let best = null;
    for (const q of den.doors) {
      let w = -far(q, d) / 6;
      if (from && far(den, from) < 45) { const a = (q.x - den.x) * (den.x - from.x) + (q.z - den.z) * (den.z - from.z); w += (1.6 * a) / (den.r * far(den, from)); }
      if (!best || w > best.w) best = { w, q };
    }
    return best?.q ?? null;
  }
  /** The way to it, along the beat and off to the boulder; or straight there, if it's by: { pts, long }, or null. */
  wayTo(f, d, den, door) {
    if (far(d, door) < 16) { const p = this.route(d, door); if (p) return { pts: p, long: this.length(d, p) }; }
    const p = this.route(f.home.posts[den.post], door);
    if (!p) return null;
    const pts = [...this.along(f, d, den.post), ...p];
    return { pts, long: this.length(d, pts) };
  }
  length(a, pts) { let L = 0; for (const p of pts) { L += far(a, p); a = p; } return L; }

  /** Home, to the den that's nearest and free: true if it's on its way. */
  homeward(f, d, gait) {
    let best = null;
    for (const den of f.home.dens) {
      if (!this.free(den)) continue;
      const door = this.door(den, d, f.near < 40 ? f.who : null), way = door && this.wayTo(f, d, den, door);
      if (way && (!best || way.long < best.way.long)) best = { den, door, way };
    }
    if (!best) return false;
    this.goHome(f, d, best.den, best.door, best.way, gait);
    return true;
  }
  goHome(f, d, den, door, way, gait) {
    this.go(d, way.pts, gait, () => {                                           // and in under it, flat to the ground
      const u = far(den, door), k = Math.max(den.r - 0.5, 0.1) / u;
      this.go(d, [{ x: den.x + (door.x - den.x) * k, z: den.z + (door.z - den.z) * k }], d.fled ? 'run' : 'slip', () => {
        const tired = !d.fled && f.left < 0;
        if (tired) this.turn(f, 'rest');
        this.hide(f, d, den, d.fled ? f.wary : tired ? f.left : d.bank ? this.any(25, 70) : this.any(6, 20));
      });
    });
  }
  /** Under that boulder, for so long. */
  hide(f, d, den, long) {
    const a = this.any(0, TAU);
    d.mood = 'hid'; d.den = den; d.left = long; d.v = 0; d.bank = 0; d.busy = 0; d.at = den.post; d.spot = f.home.posts[den.post]; d.wary = d.fled; d.fled = false; f.worry = Math.min(f.worry, 0.3);
    if (far(d, den) > den.r) { d.x = den.x + Math.cos(a) * 0.05; d.z = den.z + Math.sin(a) * 0.05; }
    d.y = this.island.height(d.x, d.z); this.start(d, 'hid');
  }
  lying(f, d, dt) {
    if ((d.left -= dt) > 0) return;
    const by = this.now.some((p) => far(p, d.den) < d.den.r + (p.how === 'still' ? 2 : p.how === 'walk' ? 9 : 17)) || this.blocks().some((b) => far(b, d.den) < d.den.r + b.r + 1.5);
    if (by || (!d.wary && f.phase === 'rest' && this.bad)) { d.left = this.any(3, 9); return; }
    if (f.phase === 'rest') this.turn(f, 'out');
    // out again. If it was put to flight, or there's somebody about: at the side they can be seen from, and up for a look
    const n = f.near < 45 ? f.who : null, door = n ? d.den.doors.reduce((a, b) => (Math.abs(far(a, n) - far(d.den, n)) < Math.abs(far(b, n) - far(d.den, n)) ? a : b)) : this.door(d.den, d.spot), u = far(d.den, door), k = Math.max(d.den.r - 0.5, 0.1) / u;
    d.x = d.den.x + (door.x - d.den.x) * k; d.z = d.den.z + (door.z - d.den.z) * k; d.y = this.island.height(d.x, d.z); d.yaw = toward(d.den, door);
    const on = 0.25 / u;
    this.go(d, [{ x: door.x + (door.x - d.den.x) * on, z: door.z + (door.z - d.den.z) * on }], 'slip', () => {
      d.mood = 'stay'; d.wary = false; d.busy = 3;
      this.start(d, n ? (this.rand() < 0.6 ? 'sit' : 'alert') : 'stand'); d.left = n ? this.any(3.5, 7) : this.any(1, 3);
    });
    this.start(d, 'slip');
  }

  // ---- in the water
  /** The post nearest to it that has water to dive in, if it's by; or null. */
  byWater(f, d) { let best = null; for (const s of f.home.posts) if (s.off && (!best || far(s, d) < far(best, d))) best = s; return best && far(best, d) < 7 ? best : null; }
  /** Down to the water and in: off the bank, if there's one to plunge from; or wading. */
  toWater(f, d, s) {
    const P = f.home.posts, gait = d.fled ? 'run' : this.rand() < 0.5 ? 'bound' : 'walk';
    d.spot = s; d.at = P.indexOf(s);
    if (s.steep) { this.go(d, [{ x: s.steep.x, z: s.steep.z }], gait, () => this.face(d, Math.atan2(-s.out[0], -s.out[1]), () => this.plunge(f, d, s))); return; }
    this.go(d, [{ x: s.off.x, z: s.off.z }], gait, () => { const from = d.fled ? d.from : null; d.fled = false; if (from) this.leave(f, d, from); else this.swim(d, s.off, () => this.decide(f, d)); });
    d.wading = true;
  }
  plunge(f, d, s) {
    const e = ENDS.enter, from = d.fled ? d.from : null;
    this.start(d, 'enter'); d.fled = false;
    this.carry(d, 'enter', e.on * d.size, s.level + e.up * d.size - d.y, () => { d.pitch = (-e.down * Math.PI) / 180; d.v = 0.6; d.dash = from ? 9 : 0; this.goUnder(f, d, from ? this.any(9, 15) : this.any(5, 10), from ? this.haven(f, d, from) : null); });
  }
  surface(d) { const y = this.wet(d.x, d.z)?.y; return Math.abs(y - d.spot.level) < 0.35 ? y : d.spot.level; }

  /** What next, in the water? */
  decide(f, d) {
    const done = d.dives <= 0 || d.bank || f.left < -40;
    if (done && f.worry < LOOK && this.free(d.spot)) { this.landAt(f, d); return; }
    if (done && !this.free(d.spot)) { const s = this.haven(f, d, f.who); if (s && far(s, d.spot.off) > 1) { this.swim(d, s, () => { this.nearest(f, d); this.decide(f, d); }); return; } this.look(d, this.any(3, 6)); return; }
    if (!done && this.rand() < 0.8) { d.dives--; if (this.sink(f, d, this.any(6, 13))) return; }
    if (this.rand() < 0.3) { this.look(d, this.any(3, 6)); return; }
    this.swim(d, this.about(d) ?? d.spot.off, () => this.decide(f, d));
  }
  /** Which of its posts it's off now. */
  nearest(f, d) { const P = f.home.posts; let n = d.at; P.forEach((s, k) => { if (s.off && far(s.off, d) < far(P[n].off ?? P[n], d)) n = k; }); d.at = n; d.spot = P[n]; }
  /** Somewhere to swim to, off its post. */
  about(d) {
    for (let k = 0; k < 8; k++) { const a = this.any(0, TAU), r = this.any(1.5, 6), p = { x: d.spot.off.x + Math.cos(a) * r, z: d.spot.off.z + Math.sin(a) * r }; if (this.deep(p.x, p.z, d.spot.level) > DIVES && this.open(d, p, d.spot.level, 0.35)) return p; }
    return null;
  }
  /** Water off another of its posts, along the shore from someone; or null. */
  haven(f, d, from) {
    let best = null;
    if (from) for (const s of f.home.posts) {
      if (!s.off || Math.abs(s.level - d.spot.level) > 0.3) continue;
      const m = far(s.off, d), w = Math.min(far(s.off, from), 35) - 0.6 * m;
      if (m < 32 && (!best || w > best.w) && this.open(d, s.off, d.spot.level, 0.3)) best = { w, s };
    }
    return best?.s.off ?? null;
  }

  /** Along the surface to p, and then. */
  swim(d, p, then) { d.mood = 'surface'; d.to = p; d.then = then; d.age = 0; d.landing = d.hasty = false; this.start(d, 'paddle'); }
  surfaced(f, d, dt) {
    const L = this.surface(d), m = far(d, d.to), off = turnTo(toward(d, d.to) - d.yaw);
    if (!d.hasty && this.frightened(f, d)) return;
    if (d.hasty && d.dash > 0 && d.age > 0.4 && this.sink(f, d, this.any(8, 13), this.haven(f, d, f.who))) return;
    this.glide(d, off, (d.hasty ? 0.95 : 0.55) * d.size * clamp(Math.cos(off), 0.2, 1) * clamp(m / 0.4, 0.35, 1), 2.8, dt, 0.06);
    d.y += (L - d.y) * (1 - Math.exp(-dt * 6));
    if (d.landing && this.beached(f, d)) return;
    if (m < (d.landing ? 0.15 : 0.35) || d.age > 60) d.then();
  }
  frightened(f, d) {
    for (const p of this.now) if (far(p, d) < DUCKS[p.how] * (1 - 0.4 * f.trust)) { this.duck(f, d, p); return true; }
    return false;
  }
  /** Under, and away from there. */
  duck(f, d, from) {
    if (d.mood === 'under' || d.mood === 'clip') return;
    f.wary = Math.max(f.wary, 12); d.landing = false; d.wading = false; d.dash = 9;
    this.leave(f, d, from);
  }
  leave(f, d, from) {
    const to = this.haven(f, d, from) ?? d.spot.off;
    d.dash = 9; d.dives = 0;
    if (this.sink(f, d, this.any(9, 15), to)) return;
    this.swim(d, d.spot.off, () => { if (!this.sink(f, d, this.any(9, 15), to)) this.look(d, 3); }); d.hasty = true;                       // (first to where it's deep enough)
  }

  /** Under with it, if it's deep enough: true if so. */
  sink(f, d, air, to = null) {
    const L = this.surface(d), e = ENDS.dive, x = d.x - Math.sin(d.yaw) * e.on * d.size, z = d.z - Math.cos(d.yaw) * e.on * d.size;
    if (Math.min(this.deep(x, z, L), this.deep(d.x, d.z, L)) < DIVES * d.size) return false;
    this.start(d, 'dive');
    this.carry(d, 'dive', e.on * d.size, L + e.up * d.size - d.y, () => { d.pitch = (-e.down * Math.PI) / 180; d.v = 0.5; this.goUnder(f, d, air, to); });
    return true;
  }
  goUnder(f, d, air, to = null) { this.start(d, 'swim'); d.mood = 'under'; d.air = air; d.age = 0; d.flees = !!to; d.to = to ?? this.about(d) ?? d.spot.off; }

  under(f, d, dt) {
    const L = this.surface(d), deep = Math.max(this.deep(d.x, d.z, L), 0), m = far(d, d.to), off = turnTo(toward(d, d.to) - d.yaw), was = d.y;
    d.air -= dt; d.dash = Math.max(d.dash - dt, 0);
    this.glide(d, off, (d.dash > 0 ? 1.05 : 0.6) * d.size * clamp(Math.cos(off), 0.3, 1), 3, dt, 0.24);
    const next = this.deep(d.x - Math.sin(d.yaw) * 0.7, d.z - Math.cos(d.yaw) * 0.7, d.spot.level), least = next < 0 ? deep : Math.min(deep, next);      // (the bottom may be rising ahead)
    const up = d.air < 0, want = up ? 0 : -clamp(least * 0.72, 0.2, 1.3), climb = clamp((L + want - d.y) * 2, -0.8 * d.v, (up ? 0.85 : 0.6) * d.v + 0.06);
    d.y += climb * dt;
    d.y += clamp(L - Math.max(least - 0.08, 0.1) - d.y, 0, 1.5 * dt);
    const tip = clamp(Math.atan2((d.y - was) / dt, Math.max(d.v, 0.2)), -1.1, 0.8);
    d.pitch += (tip - d.pitch) * (1 - Math.exp(-dt * 4));
    if (m < 0.6 || d.age > 12) { d.age = 0; if (d.flees && m < 0.6) d.air = Math.min(d.air, 0); else { d.to = this.about(d) ?? d.spot.off; d.flees = false; } }
    if (!up || d.y < L - 0.1) return;
    if (this.now.some((p) => far(p, d) < DUCKS[p.how]) && d.air > -8) { d.y = L - 0.13; return; }                         // not right by them
    d.dash = 0;
    if (d.flees || f.wary > 0) this.nearest(f, d);
    if (f.wary <= 0 && !d.flees && this.rand() < 0.3) d.bank = 1;
    d.flees = false; this.start(d, 'paddle');
    if (this.now.some((p) => far(p, d) < 40) ? this.rand() < 0.75 : this.rand() < 0.2) this.look(d, this.any(3, 7)); else this.decide(f, d);
  }

  /** Upright in the water, for a look round. */
  look(d, long) { d.mood = 'look'; d.left = long; this.start(d, 'float', this.rand() * 0.5); }
  looking(f, d, dt) {
    if (this.frightened(f, d)) return;
    const n = f.near < 40 ? f.who : null, L = this.surface(d);
    d.y += (L - d.y) * (1 - Math.exp(-dt * 6));
    this.glide(d, n ? turnTo(toward(d, n) - d.yaw) : 0, 0.03, 1.4, dt, 0.3);
    if ((d.left -= dt) < 0) this.decide(f, d);
  }

  // ---- and ashore again
  landAt(f, d) {
    const s = d.spot, by = s.steep ? { x: s.steep.x + s.out[0] * 0.31 * d.size, z: s.steep.z + s.out[1] * 0.31 * d.size } : { x: s.rim.x - s.out[0] * 0.3, z: s.rim.z - s.out[1] * 0.3 };
    const last = () => { this.swim(d, by, () => this.climb(f, d, s)); d.landing = true; };
    if (far(d, s.off) > 1.5 && far(d, s.rim) > far(s.off, s.rim)) this.swim(d, s.off, last); else last();
  }
  /** Nearly there: somebody by, or its feet on the bottom? */
  beached(f, d) {
    const s = d.spot;
    if (f.worry > 0.4 || !this.free(s)) { d.landing = false; this.duck(f, d, f.who ?? s); return true; }
    if (s.steep || far(d, s.rim) > 3) return false;
    const w = this.wet(d.x, d.z);
    if (w && w.deep > WADES * 0.9 * d.size) return false;
    this.toPost(f, d);
    return true;
  }
  /** Out of the water, up to its post. */
  toPost(f, d) { d.landing = false; d.dives = 0; d.busy = 1; this.start(d, 'walk'); d.v = Math.min(d.v, 0.35); this.go(d, [{ x: d.spot.x, z: d.spot.z }], this.rand() < 0.5 ? 'bound' : 'walk', () => this.idle(f, d)); }
  /** Up a bank out of deep water. */
  climb(f, d, s) {
    d.landing = false;
    if (far(d, s.steep ?? s.rim) > 2) { this.look(d, 2); return; }              // (something came between)
    if (!s.steep) { this.toPost(f, d); return; }
    const to = { x: s.steep.x - s.out[0] * 0.07 * d.size, z: s.steep.z - s.out[1] * 0.07 * d.size };
    this.face(d, toward(d, to), () => {
      this.start(d, 'out'); d.v = 0;
      this.carry(d, 'out', 0, this.island.height(to.x, to.z) - d.y, () => { this.start(d, 'stand'); this.toPost(f, d); }, to);
    });
  }
}
