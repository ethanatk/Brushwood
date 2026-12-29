// Who comes to the herring spawn, and what they do there. They're extra: they come in from the sea on its first morning, and are gone
// again when it's over; the island's own animals go on as ever (WILDLIFE.md).
//
// There are some 700 of them, too many to tell friends about one by one. So where each is follows from the seed and the clock, and everyone works
// it out alike. Only what nobody can know beforehand is decided by the host and told: that somebody has put up a raft of gulls, or sent a
// seal down (`put`), that all is quiet there again (`calm`), or that a boat lies where a whale was about to come up (`hold`). Each says when,
// on the host's clock, and what follows from it is again the same for all.
import { SPAN } from '../world/spawnBay.js';
import { ACT as GULL } from './gulls.js';
import { ACT as EAGLE } from './eagles.js';
import { ACT as RAVEN } from './ravens.js';
import { ACT as SEAL } from './seals.js';
import { ACT as LION } from './seaLions.js';
import { ACTS as WHALE, SIZES } from './humpbacks.js';
import { GOLDENEYE, HARLEQUIN } from './waterbirds.js';
import { topOf } from './flight.js';
import { TREE_CELL, treeAt } from '../world/trees.js';

const TAU = Math.PI * 2, clamp = (x, a = 0, b = 1) => Math.min(Math.max(x, a), b), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const turnTo = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/** A humpback's round (s): up through the herring, lying at the top, sinking away, gone. (`lunge` and how long it lasts: humpback.json.) */
export const LUNGES = WHALE.length, LUNGE = 18;
const REST = 14, SINK = 8, GONE = 16, ROUND = LUNGE + REST + SINK + GONE;
export const COME = { gulls: 640, eagles: 9, soaring: 5, lions: 10, seals: 8, ducks: 16, ravens: 4, whales: 2 };
/** m within which each kind has had enough of somebody who keeps still, walks or paddles, runs, or comes with an engine. They're busy, and bolder than at other times. */
export const REACH = { gulls: [4, 10, 18, 22], eagles: [6, 12, 20, 26], ravens: [6, 13, 22, 26], lions: [9, 16, 24, 32], seals: [12, 21, 30, 42], ducks: [9, 17, 26, 34] };
const UP = 5, DOWN = 8, STAYS = 9;      // s for a bird to be well up, and to come down again; and at the least before it does
const AWAY = 14, BACK = 40;             // s under water to get well away; s till it dares come back
const COMING = 1.1, SETTLED = 1.4;      // h it takes a bird to come in from the sea; and till it's in its place

export class HerringCrowd {
  /** spawn: HerringSpawn. net, people(), as for the other parts (flight.js); beast(): the bear, or null. time(): s, the host's clock as things are drawn by it.
   *  hour(): of the day; rough(): 0..1, how far a storm keeps birds down. */
  constructor({ island, spawn, net = null, people = () => [], beast = () => null, time = () => performance.now() / 1000, hour = () => 12, rough = () => 0 }) {
    Object.assign(this, { island, spawn, net, people, beast, time, hour, rough }); this.plan = null; this.pace = new Map(); this.forget();
  }
  forget() { this.lifts = new Map(); this.moves = new Map(); this.held = new Map(); this.lookIn = 0; this.here = new Set(); this.wasAt = null; }
  h(k, s) { return this.island.hash(k, s, 1721); }

  /** Where the gulls are thickest. */
  get rafts() { return this.places.rafts; }

  /** Everyone's place, worked out once. */
  get places() { return this.plan ?? this.arrange(this.spawn.places ?? this.work()); }
  work() {
    const S = this.spawn, m = S.place.map, mid = { x: m.x0 + SPAN / 2, z: m.z0 + SPAN / 2 }, from = (q) => Math.hypot(q.x - mid.x, q.z - mid.z), I = this.island;
    const water = (n, apart, a, b, deep, salt) => S.spots(n, apart, (q) => (q.off > a && q.off < b && q.heavy > 0.45 && q.deep > deep && from(q) < 400 ? I.hash(q.x | 0, q.z | 0, 1722) : null), salt);
    const beach = (n, apart, salt) => { const out = []; for (let k = 0; k < 24000 && out.length < n; k++) { const x = m.x0 + this.h(k, salt) * SPAN, z = m.z0 + this.h(k, salt + 1) * SPAN, q = S.near(x, z); if (q.off > 4 || q.heavy < 0.6) continue; const e = I.inland(x, z); if (e > 1.5 && e < 8 && from({ x, z }) < 400 && out.every((o) => Math.hypot(o.x - x, o.z - z) > apart)) out.push({ x, z, y: I.height(x, z) }); } return out; };
    const whales = S.spots(COME.whales * 3, 60, (q) => (q.deep > 20.5 && I.inland(q.x, q.z) < -120 ? -from(q) : null), 19);
    // the way in from the open sea: past where the whales are, or straight out
    const far = whales.length ? whales.reduce((s, q) => ({ x: s.x + q.x / whales.length, z: s.z + q.z / whales.length }), { x: 0, z: 0 }) : { x: mid.x * 1.3, z: mid.z * 1.3 }, l = Math.hypot(far.x - mid.x, far.z - mid.z) || 1, sea = { x: (far.x - mid.x) / l, z: (far.z - mid.z) / l };
    const rafts = water(8, 55, 12, 60, 0.5, 11);                  // gulls sit on the milt in rafts, not evenly
    const gulls = Array.from({ length: rafts.length ? COME.gulls : 0 }, (_, k) => {
      const n = k % rafts.length, r = rafts[n];
      let x = r.x, z = r.z, bed = 0;
      for (let q = 0; q < 12; q++) { const a = this.h(k + 1000 * q, 2) * TAU, d = 16 * Math.sqrt(this.h(k + 1000 * q, 3)); x = r.x + Math.cos(a) * d; z = r.z + Math.sin(a) * d; bed = I.height(x, z); if (bed < -0.3) break; }      // (afloat, not aground)
      return { id: `hg${k}`, n: k, kind: this.h(k, 4) < 0.24 ? 'young' : 'adult', size: 0.95 + 0.1 * this.h(k, 5), fish: 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, bank: 0, act: 0, since: 0, how: 'fly', flaps: true, wasX: 0, wasY: 0, wasZ: 0, bed, extra: true,
        home: { x, z, y: 0, how: this.h(k, 1) < 0.40 ? 'float' : 'fly' }, group: `r${n}`, off: this.h(k, 6) * 40, r: 7 + 17 * this.h(k, 7), up: 1 + 19 * this.h(k, 8) ** 1.7, way: this.h(k, 9) < 0.5 ? 1 : -1, v: 7.5 + 2.5 * this.h(k, 10) };
    });
    const stands = beach(Math.round(gulls.length * 0.17), 1.1, 31);
    stands.forEach((b, k) => Object.assign(gulls[k], { home: { ...b, how: 'stand' }, group: `b${Math.floor(b.x / 24)},${Math.floor(b.z / 24)}` }));
    // firs near the beach, the tallest of each stand
    const tops = [];
    for (let a = Math.floor((mid.x - 420) / TREE_CELL); a <= (mid.x + 420) / TREE_CELL; a++) for (let b = Math.floor((mid.z - 420) / TREE_CELL); b <= (mid.z + 420) / TREE_CELL; b++) {
      const e = I.inland((a + 0.5) * TREE_CELL, (b + 0.5) * TREE_CELL); if (e < 12 || e > 90) continue;
      const tree = treeAt(I, a, b); if (tree && tree.kind !== 2) tops.push({ ...topOf(tree), tree, good: -e / 60 + tree.scale + this.h(a * 131 + b, 72) * 0.6 });
    }
    const perches = []; for (const p of tops.sort((a, b) => b.good - a.good)) if (perches.length < COME.eagles && perches.every((o) => Math.hypot(o.x - p.x, o.z - p.z) > 38)) perches.push(p);
    const bird = (id, kind, size = 1) => ({ id, kind, size, fish: 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, bank: 0, act: 0, since: 0, how: 'fly', flaps: true, wasX: 0, wasY: 0, wasZ: 0, extra: true });
    const eagles = [
      ...perches.map((p, i) => ({ ...bird(`he${i}`, i % 3 === 2 ? 'young' : 'adult'), n: 2000 + i, home: { x: p.x, z: p.z, y: p.y, how: 'stand' }, tree: p.tree, group: `e${i}`, face: Math.atan2(p.x - mid.x, p.z - mid.z) + (this.h(i, 71) - 0.5) * 1.2, off: i * 1.9, r: 26 + i * 2, up: p.y + 6, way: i % 2 ? 1 : -1, v: 11 })),
      ...Array.from({ length: gulls.length ? COME.soaring : 0 }, (_, i) => ({ ...bird(`hs${i}`, i % 3 === 1 ? 'young' : 'adult'), n: 2100 + i, home: { x: gulls[i * 7].home.x, z: gulls[i * 7].home.z, y: 0, how: 'soar' }, off: i * 1.9, r: 34 + i * 7, up: 16 + i * 6, way: i % 2 ? 1 : -1, v: 12 })),
    ];
    const ravens = beach(COME.ravens, 25, 41).map((g, i) => ({ ...bird(`hr${i}`, 'adult'), n: 2200 + i, home: { ...g, how: 'stand' }, group: `k${i}`, off: i * 2, r: 12 + 3 * i, up: g.y + 8, way: i % 2 ? 1 : -1, v: 8 }));
    const flocks = water(4, 70, 18, 60, 0.9, 17), ducks = flocks.length ? Array.from({ length: COME.ducks }, (_, i) => { const n = i % flocks.length, g = flocks[n], q = { x: g.x + (this.h(i, 81) - 0.5) * 12, z: g.z + (this.h(i, 82) - 0.5) * 12 }; return { ...bird(`hd${i}`, i % 2 ? 'hen' : 'drake'), n: i, home: q, group: `d${n}`, golden: n % 2 === 1, bed: I.height(q.x, q.z), how: 'float', flaps: false }; }) : [];
    const swims = (all, id, more) => all.map((g, i) => ({ id: `${id}${i}`, n: i, home: g, group: `${id}${i}`, x: 0, y: 0, z: 0, yaw: 0, act: 0, since: 0, extra: true, ...more(i) }));
    const lions = swims(water(COME.lions, 16, 60, 190, 2.4, 13), 'hl', (i) => ({ kind: i % 4 === 0 ? 'bull' : 'cow', coat: ['tawny', 'buff', 'russet', 'blond'][i % 4] }));
    const seals = swims(water(COME.seals, 30, 20, 85, 1.2, 15), 'hp', (i) => ({ kind: i % 3 ? 'cow' : 'bull', coat: ['silver', 'dark', 'tawny'][i % 3] }));
    return { mid, sea, rafts, gulls, eagles, perches, ravens, ducks, lions, seals, whales };
  }
  arrange(plan) {
    this.plan = plan;
    const { sea, gulls, eagles, ravens, ducks, lions, seals } = plan;
    // who goes when others do; and when each comes and leaves (hours after it began)
    this.groups = new Map();
    for (const [kind, all] of Object.entries({ gulls, eagles, ravens, ducks, lions, seals })) all.forEach((d, i) => {
      d.comes = 5 + 5.4 * this.h(d.n + 77, kind.length); d.goes = 37 + 5.6 * this.h(d.n + 78, kind.length);
      d.out = { x: sea.x * (430 + 260 * this.h(d.n, 91)) + (this.h(d.n, 92) - 0.5) * 260, z: sea.z * (430 + 260 * this.h(d.n, 91)) + (this.h(d.n, 93) - 0.5) * 260 };
      if (!d.group) return;
      let g = this.groups.get(d.group); if (!g) this.groups.set(d.group, (g = { key: d.group, kind, all: [], quiet: 0 })); g.all.push(d);
    });
    for (const g of this.groups.values()) { const n = g.all.length; g.x = g.all.reduce((s, d) => s + d.home.x / n, 0); g.z = g.all.reduce((s, d) => s + d.home.z / n, 0); g.r = Math.max(...g.all.map((d) => Math.hypot(d.home.x - g.x, d.home.z - g.z))); }
    return plan;
  }

  // ------------------------------------------------------------ what the host decides
  /** Host, or alone: a few times a second, who has come too near to whom. */
  step(dt) {
    const now = this.spawn.gathered;
    if (!now) { if (this.lifts.size + this.moves.size + this.held.size) this.forget(); return; }
    const all = this.people().filter((p) => p.mode !== 'fly' && p.mode !== 'cave'), bear = this.beast();
    if (bear) all.push(bear);
    for (const p of all) {
      const w = this.pace.get(p.id), k = 1 - Math.exp(-dt * 3);
      if (!w || Math.hypot(p.x - w.x, p.z - w.z) > 60 * dt + 2) { this.pace.set(p.id, { x: p.x, z: p.z, v: 0 }); continue; }
      w.v += (Math.hypot(p.x - w.x, p.z - w.z) / dt - w.v) * k; w.x = p.x; w.z = p.z;
    }
    if ((this.lookIn -= dt) > 0) return;
    this.lookIn = 0.25;
    this.places;
    const t = this.time(), C = this.spawn.state.h;
    for (const g of this.groups.values()) {
      const R = REACH[g.kind], up = this.lifts.get(g.key)?.at(-1), move = this.moves.get(g.key)?.at(-1), swims = g.kind === 'lions' || g.kind === 'seals' || g.kind === 'ducks';
      const gone = swims ? move && (move.x || move.z) : up && up.down === null, more = gone ? 1.5 : 1, ox = move?.x ?? 0, oz = move?.z ?? 0;
      let by = null;
      for (const p of all) {
        const v = this.pace.get(p.id)?.v ?? 0, reach = more * (['atv', 'boat'].includes(p.mode) && v > 1 ? R[3] : v > 4.2 ? R[2] : v > 0.5 ? R[1] : R[0]);
        const near = (x, z, r) => Math.hypot(p.x - x, p.z - z) < reach + r;
        if (near(g.x, g.z, g.r) && g.all.some((d) => near(d.home.x, d.home.z, 0) && C > d.comes && C < d.goes + 0.5)) { by = p; break; }
        if (swims && gone && near(g.x + ox, g.z + oz, g.r)) { by = p; break; }
      }
      if (by) g.quiet = t;
      if (!swims) {
        if (by && !gone && (!up || t - up.down > 3)) this.tell({ t: 'put', g: g.key, at: t, x: r1(by.x), z: r1(by.z) });
        else if (!by && gone && t - up.at > STAYS && t - g.quiet > 4) this.tell({ t: 'calm', g: g.key, at: t });
      } else if (!move || t - move.at > AWAY + 3) {
        if (by && Math.hypot(by.x - g.x - ox, by.z - g.z - oz) < 60) { const to = this.refuge(g, by, ox, oz); if (to) this.tell({ t: 'put', g: g.key, at: t, ...to }); }
        else if (!by && gone && t - g.quiet > BACK) this.tell({ t: 'put', g: g.key, at: t, x: 0, z: 0 });
      }
    }
    for (let i = 0; i < COME.whales; i++) {                            // a whale about to come up: not under a boat
      const u = t + i * 31, n = Math.floor(u / ROUND) + 1, s = u - (n - 1) * ROUND, at = this.whaleSpot(n, i);
      if (at && s > ROUND - 5 && this.held.get(i) !== n && all.some((p) => Math.hypot(p.x - at.x, p.z - at.z) < 60)) this.tell({ t: 'hold', i, n });
    }
  }
  /** Where they'd go from p: how far from home, or null if there's nowhere. */
  refuge(g, p, ox, oz) {
    const x = g.x + ox, z = g.z + oz, a = Math.atan2(z - p.z, x - p.x), deep = g.kind === 'lions' ? 2 : 1.1;
    for (const turn of [0, 0.5, -0.5, 1, -1, 1.5, -1.5, 2.1, -2.1]) {
      const c = Math.cos(a + turn) * 48, s = Math.sin(a + turn) * 48;
      if ([0.3, 0.6, 0.85, 1, 1.2].every((k) => this.island.height(x + c * k, z + s * k) < -deep)) return { x: r1(ox + c), z: r1(oz + s) };
    }
    return null;
  }
  tell(m) { this.net?.event(m); }

  // ------------------------------------------------------------ as one of the parts the host decides about (main.js)
  answer() {}
  apply(m) {
    if (typeof m?.g === 'string' && Number.isFinite(m.at)) {
      if (m.t === 'calm') { const l = this.lifts.get(m.g)?.at(-1); if (l) l.down = m.at; return; }
      if (m.t !== 'put' || ![m.x, m.z].every(Number.isFinite)) return;
      const swims = /^(hl|hp|d)/.test(m.g), all = swims ? this.moves : this.lifts, l = all.get(m.g) ?? [];
      l.push(swims ? { at: m.at, x: m.x, z: m.z } : { at: m.at, x: m.x, z: m.z, down: null });
      if (l.length > 3) l.shift();
      all.set(m.g, l);
    } else if (m?.t === 'hold' && Number.isInteger(m.i) && Number.isInteger(m.n)) this.held.set(m.i, m.n);
  }
  update(dt, day, deciding) { if (deciding) this.step(dt); }
  passed() { this.forget(); }
  save() { return null; }
  load() {}
  snapshot() { return { lifts: [...this.lifts], moves: [...this.moves], held: [...this.held] }; }
  restore(s) {
    this.forget();
    for (const [g, l] of s?.lifts ?? []) for (const o of l) { this.apply({ t: 'put', g, at: o.at, x: o.x, z: o.z }); if (Number.isFinite(o.down)) this.apply({ t: 'calm', g, at: o.down }); }
    for (const [g, l] of s?.moves ?? []) for (const o of l) this.apply({ t: 'put', g, at: o.at, x: o.x, z: o.z });
    for (const [i, n] of s?.held ?? []) this.apply({ t: 'hold', i, n });
  }

  // ------------------------------------------------------------ where they are
  /** How far up a bird is that somebody may have put up, 0 at its place .. 1 going round. */
  lifted(d, t) {
    const l = this.lifts.get(d.group);
    if (!l) return 0;
    let most = 0;
    for (const o of l) {
      const late = Math.hypot(d.home.x - o.x, d.home.z - o.z) / 14 + 0.9 * this.h(d.n, 95), k = smooth(0, UP, t - o.at - late) * (o.down === null ? 1 : 1 - smooth(0, DOWN, t - o.down - late - 11 * this.h(d.n, 96)));
      if (k > most) most = k;
    }
    return most;
  }

  /** Where a bird is at t s, given how far up it is (k) and how far it has come in from the sea (come): into this.p. */
  spot(d, t, k, come) {
    const p = this.p ??= { x: 0, y: 0, z: 0 }, a = d.way * (t * d.v) / d.r + d.off, H = d.home, away = 1 - come;
    const x = H.x + Math.cos(a) * d.r, z = H.z + Math.sin(a) * d.r, y = d.up + 2 + Math.sin(t * 0.21 + d.off) * d.up * 0.06;
    const rocks = H.how === 'stand' ? 0 : 1.5 * (1 - k);            // (afloat it drifts about a little)
    p.x = H.x + Math.sin(t * 0.05 + d.off) * rocks + (x - H.x) * k + d.out.x * away; p.z = H.z + Math.cos(t * 0.04 + d.off) * rocks + (z - H.z) * k + d.out.z * away; p.y = d.low + (y - d.low) * k + 26 * away;
    return p;
  }

  /** One bird at t s: down at its place, or on the wing. down: 0..1, how far night or a storm brings down those that would be flying; sole: how high its middle is over what it's on. */
  fly(d, t, h, down, sole, A) {
    const come = smooth(d.comes, d.comes + COMING, h) * (1 - smooth(d.goes, d.goes + COMING, h));
    if (come <= 0) return false;
    const H = d.home, flyer = H.how === 'fly' || H.how === 'soar', settled = smooth(d.comes + COMING * 0.8, d.comes + SETTLED - 0.05, h) * (1 - smooth(d.goes - 0.2, d.goes, h)), wing = this.lifted(d, t);
    const k = Math.max(wing, 1 - settled, flyer ? 1 - (H.how === 'fly' ? smooth(this.h(d.n, 97) * 0.7, this.h(d.n, 97) * 0.7 + 0.3, down) : 0) : 0);
    d.low = (H.how === 'stand' ? H.y : 0) + sole;
    d.how = k > 0.002 ? 'fly' : H.how === 'stand' ? 'stand' : 'float';
    if (d.how !== 'fly') {
      const n = Math.floor((t + d.off) / 5), s = (t + d.off) % 5, q = this.h(d.n * 31 + (n % 50), 61);
      d.pitch = d.bank = 0; d.since = s; d.flaps = false;
      if (d.how === 'float') { d.x = H.x + Math.sin(t * 0.05 + d.off) * 1.5; d.z = H.z + Math.cos(t * 0.04 + d.off) * 1.5; d.y = d.low; d.yaw = d.off + Math.sin(t * 0.07 + d.off) * 0.7; } else { d.x = H.x; d.z = H.z; d.y = d.low; d.yaw = d.face ?? d.off; }
      d.act = A.idle(q, s, d.how, d); if (d.act === A.on) d.since = t % 1000;
      return true;
    }
    // it faces the way it goes; and if it's hardly off its place yet, the way it stood
    const b = this.spot(d, t + 0.12, k, come), bx = b.x, by = b.y, bz = b.z, p = this.spot(d, t, k, come), vx = (bx - p.x) / 0.12, vz = (bz - p.z) / 0.12, vy = (by - p.y) / 0.12, v = Math.hypot(vx, vz);
    d.x = p.x; d.y = p.y; d.z = p.z;
    const yaw = Math.atan2(-vx, -vz), from = H.how === 'stand' ? d.face ?? d.off : d.off + Math.sin(t * 0.07 + d.off) * 0.7, near = smooth(0, 0.10, k) * smooth(0.3, 2, v);
    d.yaw = from + turnTo(yaw - from) * near; d.pitch = clamp(vy / Math.max(v, 4), -0.5, 0.6) * near; d.bank = -d.way * Math.min((1.1 * d.v * d.v) / (9.8 * d.r), 0.7) * smooth(0.6, 1, k) * come;
    const beat = Math.sin(t * 0.3 + d.off * 5); d.flaps = k < 0.97 || come < 1 || (H.how === 'soar' ? beat > 0.75 : beat <= 0.2); d.act = d.flaps ? A.flap : A.soar; d.since = t % 1000;
    return true;
  }

  /** How far from its place a swimmer has got, if somebody sent it off, and how far under that has it, 0..1: into this.o. */
  sent(d, t) {
    const o = this.o ??= { x: 0, z: 0, under: 0, yaw: null }, l = this.moves.get(d.group);
    o.x = o.z = o.under = 0; o.yaw = null;
    if (!l) return o;
    let px = 0, pz = 0;
    l.forEach((m, i) => {
      const late = m.at + (d.group[0] === 'd' ? 0.8 * this.h(d.n, 95) : 0), k = smooth(0.4, AWAY - 1, t - late), u = smooth(0, 1.3, t - late) * (1 - smooth(AWAY - 1.6, AWAY, t - late));
      if (i === 0 && l.length === 3) { px = m.x; pz = m.z; return; }          // (long over)
      if (u > o.under) { o.under = u; o.yaw = Math.atan2(px - m.x, pz - m.z); }
      px += (m.x - px) * k; pz += (m.z - pz) * k;
    });
    o.x = px; o.z = pz;
    return o;
  }
  /** Is a swimmer about at all? One comes from under water and leaves that way too: it isn't there one moment and gone the next while anybody looks. */
  about(d, h, under, all) {
    const due = h > d.comes && h < d.goes + 0.5, is = this.here.has(d.id);
    if (due !== is && (under || all)) { if (due) this.here.add(d.id); else this.here.delete(d.id); return due; }
    return is;
  }

  /** Up for a look and a breath, then down among the fish and up again somewhere near. */
  under(d, t, h, all, [bob, swim], long, stays, i) {
    const g = d.home, u = t + i * 11.3, n = Math.floor(u / long), s = u - n * long, up = s < stays, k = up ? 0 : (s - stays) / (long - stays);
    if (!this.about(d, h, !up && k > 0.3 && k < 0.7, all)) return false;
    const rx = (q) => g.x + (this.h(i * 97 + (q % 40), 51) - 0.5) * 22, rz = (q) => g.z + (this.h(i * 97 + (q % 40), 52) - 0.5) * 22, ax = rx(n), az = rz(n), bx = rx(n + 1), bz = rz(n + 1), o = this.sent(d, t);
    d.x = ax + (bx - ax) * k + o.x; d.z = az + (bz - az) * k + o.z; d.y = Math.min(up ? 0 : -2.2 * Math.sin(Math.PI * k) ** 0.6, -2.4 * o.under);
    const goes = o.yaw !== null && o.under > 0.02 ? o.yaw : null, yaw = Math.atan2(ax - bx, az - bz);
    d.yaw = goes === null ? yaw : yaw + turnTo(goes - yaw) * Math.min(o.under * 2, 1);
    const act = !up || o.under > 0.12 ? swim : bob; if (act !== d.act) { d.act = act; d.began = t; } d.since = Math.max(t - (d.began ?? t), 0);
    return true;
  }

  /** The ducks feed on the eggs: down for some seconds, up again close by, and a rest between. */
  duck(d, t, h, all) {
    const K = d.golden ? GOLDENEYE : HARLEQUIN, A = K.ACT, P = K.PATHS, D = K.LONG.dive, S = K.LONG.surface, down = 8 + 4 * this.h(d.n, 84), long = D + down + S + 14 + 14 * this.h(d.n, 85), u = t + d.n * 7.7, n = Math.floor(u / long), s = u - n * long;
    const wet = s > D && s < D + down, H = d.home, o = this.sent(d, t);
    if (!this.about(d, h, wet || o.under > 0.9, all)) return false;
    const at = (q, w) => H[w ? 'z' : 'x'] + (this.h(d.n * 97 + (q % 40), 86 + w) - 0.5) * 7, ax = at(n, 0), az = at(n, 1), bx = at(n + 1, 0), bz = at(n + 1, 1), yaw = Math.atan2(ax - bx, az - bz), fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    const [da, du] = P.dive(Math.min(s, D)), [sa] = P.surface(S), [ta, tu] = P.surface(clamp(s - D - down, 0, S)), far = Math.hypot(bx - ax, bz - az), end = far - sa * d.size;      // how far along it is as each begins and ends
    let on = 0, y = K.AFLOAT, act = A.float, since = t % 1000;
    if (s < D) { on = da * d.size; y = du * d.size; act = A.dive; since = s; } else if (s < D + down) { const k = (s - D) / down, a0 = P.dive(D)[0] * d.size; on = a0 + (end - a0) * smooth(0, 1, k); y = -0.45 * d.size - 0.7 * Math.sin(Math.PI * k); act = A.under; since = s - D; }
    else if (s < D + down + S) { on = end + ta * d.size; y = tu * d.size; act = A.surface; since = s - D - down; } else { on = far; }
    if (o.under > 0.05 && act === A.float) { act = A.under; since = t % 1000; }
    const w = s > D + down + S ? 0.35 * Math.sin((s - D - down - S) * 0.5) * Math.min((s - D - down - S) / 3, (long - s) / 3, 1) : 0;
    d.x = ax + fx * on + o.x - fz * w; d.z = az + fz * on + o.z + fx * w; d.y = Math.min(y, K.AFLOAT - 1.1 * o.under); d.yaw = o.yaw !== null && o.under > 0.02 ? yaw + turnTo(o.yaw - yaw) * Math.min(o.under * 2, 1) : yaw; d.act = act; d.since = since; d.how = act === A.under ? 'under' : 'float';
    return true;
  }

  whaleSpot(n, i) { const W = this.places.whales; return W.length ? W[(((n * COME.whales + i) % W.length) + W.length) % W.length] : null; }
  whale(t, i, h) {
    const u = t + i * 31, n = Math.floor(u / ROUND), s = u - n * ROUND, g = this.whaleSpot(n, i), from = 8 + 2 * i;
    if (!g || s >= LUNGE + REST + SINK || h < from + s / 60 || h > 38 + 1.5 * i + s / 60 || this.held.get(i) === n) return null;            // (one that has begun goes through with it)
    const yaw = this.h(n % 60, 90 + i) * TAU, size = SIZES[i * 3], on = 11 * size;
    const at = s < LUNGE ? { act: LUNGES, at: s, x: g.x, z: g.z } : { x: g.x - Math.sin(yaw) * on, z: g.z - Math.cos(yaw) * on, ...(s < LUNGE + REST ? { act: 1, at: s - LUNGE } : { act: 11, at: s - LUNGE - REST }) };      // rest, sink (humpbacks.js)
    return { id: `hw${i}`, whale: i * 3, size, y: at.act === 11 ? -0.8 * (at.at / SINK) * 6 : 0, tip: 0, yaw, ...at };
  }

  /** Everybody just now, for the views; null if there's no spawn. K: { gull, eagle, raven }: those birds' SOLE and AFLOAT. (The same objects every time.) */
  now(K) {
    const h = this.spawn.at;
    if (h === null || !this.spawn.gathered) { this.wasAt = null; this.here.clear(); return null; }
    const P = this.places, t = this.time(), hour = this.hour(), all = this.wasAt === null || Math.abs(h - this.wasAt) > 0.5;      // all: come upon it, or hours went by at once
    this.wasAt = h;
    const down = Math.max(smooth(18, 19.6, hour), 1 - smooth(4.6, 6.2, hour), this.rough()), G = this.acts ??= {
      gull: { on: GULL.perch, flap: GULL.flap, soar: GULL.soar, idle: (q, s, how) => (how === 'float' ? (q < 0.55 && s < 3 && !this.dark ? GULL.dip : GULL.float) : this.dark ? GULL.rest : q < 0.5 && s < 4 ? GULL.peck : q > 0.9 && s < 4 ? GULL.call : GULL.perch) },
      eagle: { on: EAGLE.perch, flap: EAGLE.flap, soar: EAGLE.soar, idle: () => EAGLE.perch },
      raven: { on: RAVEN.perch, flap: RAVEN.flap, soar: RAVEN.soar, idle: (q, s) => (q < 0.6 && s < 4 ? RAVEN.peck : RAVEN.perch) },
    };
    this.dark = down > 0.6 && (hour > 18 || hour < 6);
    const out = this.out ??= { gulls: [], eagles: [], ravens: [], ducks: [], lions: [], seals: [], whales: [], up: 0 };
    const fill = (name, test) => { const l = out[name]; l.length = 0; for (const d of P[name]) if (test(d)) l.push(d); };
    fill('gulls', (d) => this.fly(d, t, h, down, (d.home.how === 'stand' ? K.gull.SOLE : K.gull.AFLOAT) * d.size, G.gull));
    // (the eagles that go round over it are there by day only; those on their trees stay)
    fill('eagles', (d) => { if (d.home.how !== 'soar') return this.fly(d, t, h, down, K.eagle.SOLE, G.eagle); const f = this.day(d, t, h, hour); return f > 0 && this.fly(d, t, f, 0, 0, G.eagle); });
    fill('ravens', (d) => { const f = this.day(d, t, h, hour); return f > 0 && this.fly(d, t, f, 0, K.raven.SOLE, G.raven); });
    fill('ducks', (d) => this.duck(d, t, h, all));
    fill('lions', (d) => this.under(d, t, h, all, [LION.bob, LION.swim], 30, 15, d.n));
    fill('seals', (d) => this.under(d, t, h, all, [SEAL.bob, SEAL.swim], 34, 19, d.n + 20));
    out.whales = Array.from({ length: COME.whales }, (_, i) => this.whale(t, i, h)).filter(Boolean);
    let up = 0; for (const g of out.gulls) if (g.how === 'fly') up++;
    out.up = up / COME.gulls;
    return out;
  }
  /** Those that are there by day only: how far along it is for one of them, so that it comes each morning and leaves each evening as it does at the first and the last; 0: not there. */
  day(d, t, h, hour) { const e = 0.8 * this.h(d.n, 98), early = hour - (6.4 + e), late = hour - (17 + e); return h < d.comes || h > d.goes + COMING ? 0 : early < SETTLED ? Math.max(Math.min(d.comes + early, h), 0) : late > -0.25 ? Math.max(d.goes + late, h) : h; }
}
const r1 = (v) => Math.round(v * 10) / 10;
