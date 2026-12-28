// The Steller sea lions. They live on the skerries (world/skerries.js), in crowds: a bull or two, females, and last year's young, asleep in the sun, shifting,
// quarrelling over a hand's breadth of rock, and heard long before they're seen. Some are always in the water round about.
//
// Each skerry is looked over once: where a body can lie on it, how one gets from there down to the sea without falling into the
// clefts, where the slab slopes in gently enough to come ashore, and from which edges one can plunge. They walk by those ways.
//
// What they make of you is as with the harbor seals (seals.js, whose worry, trust and way of coming to look they share): heads come up, the uneasiest
// leave, and when it's too much all of them go at once, over the edge or down the slab. In the water they're bold: they porpoise off, stop in a bunch
// and look back, and come nearer to somebody who keeps still. Later they haul out again.
//
// The host moves them. y: the ground under it on the rock; afloat, 0 at the surface; under water, the depth of its middle.
import { Seals } from './seals.js';
import { CELL } from '../world/skerries.js';

// as assets/models/sealion.json has them (tools/checkSeaLions.mjs compares)
export const KINDS = ['cow', 'bull', 'young'], COATS = ['buff', 'blond', 'tawny', 'russet', 'young'];
export const SIZE = { cow: 1, bull: 1.22, young: 0.66 };
export const WEARS = { bull: ['tawny', 'buff', 'russet'], cow: ['buff', 'blond', 'tawny'], young: ['young'] };
export const ACTS = ['sleep', 'side', 'doze', 'prop', 'preen', 'roar', 'threat', 'grumble', 'walk', 'hurry', 'climb', 'slide', 'rise', 'lie', 'plunge', 'haul', 'bob', 'cruise', 'swim', 'porpoise', 'dive', 'surface'];
export const ACT = Object.fromEntries(ACTS.map((n, k) => [n, k]));
/** Gone through once, in s; and how far on and up that carries it (m, one of size 1; the plunge from an edge `drop` high). */
export const LONG = { rise: 1.9, lie: 1.8, plunge: 1.3, dive: 1.4, surface: 1.5 };
export const CARRY = { plunge: [2.55, -1.85], dive: [1.55, -1.05], surface: [1.55, 1.05] };
export const TIPPED = (38 * Math.PI) / 180, DROP = 0.8, UNDER = 1.05;      // how steeply it goes down and comes up; how high that edge is; how deep it's under when `swim` takes over
/** How much of a carrying movement is done, t s in. The drawing (seaLionView.js) takes the same out of the clip that's put in here. */
export const going = (act, t) => { const k = Math.min(Math.max(t / LONG[act], 0), 1); return k * k * (3 - 2 * k); };
export const LOW = new Set([ACT.sleep, ACT.side, ACT.grumble]);            // lying down in these; sitting up or on its feet in the rest

export const WAKE = 430, SLEEP = 520;   // m from the nearest player
const LION = {
  CELL, WAKE, SLEEP, KINDS, COATS, ACTS,
  NEAR: { still: [24, 9], walk: [46, 14], run: [70, 24], engine: [105, 36], swim: [34, 9] },
  RISES: { still: 0, walk: 0.2, run: 0.38, engine: 0.32, swim: 0.16 }, FALLS: 0.05, SETTLES: 0.09, UNEASY: 18,
  DUCKS: { still: 4.5, walk: 9, run: 15, engine: 20, swim: 6 }, NOSY: 95,
};
const LIVES = 0.62;                     // the share of the skerries fit for them that they use
const HEAD = 0.2;                       // worry at which heads come up
const S = 0.75, N = 78;                 // m between the points a skerry is looked over at, and how many across
const LOWEST = 0.8;                     // m above the sea that they lie, at the least: over the swash
const CLIMBS = 0.62;                    // rise over run they can get up
const APART = 0.98;                     // m between the middle lines of two lying side by side, for each of size 1
const BODY = [-0.85, 0.95];             // m: from the hips to the neck, of its own middle
// m/s, for size 1 (sealion.json)
const WALK = 0.55, HURRY = 1.45, CLIMB = 0.36, CRUISE = 1.2, SWIM = 2.2, DASH = 3.6;
const WARY = [80, 190];

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const turnTo = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const toward = (a, b) => Math.atan2(a.x - b.x, a.z - b.z);

/** How near the lines through two lying bodies come to each other, m. */
function between(a, b) {
  let m = 1e9;
  for (let k = 0; k < 4; k++) for (let n = 0; n < 4; n++) {
    const p = (BODY[0] + ((BODY[1] - BODY[0]) * k) / 3) * a.size, q = (BODY[0] + ((BODY[1] - BODY[0]) * n) / 3) * b.size;
    m = Math.min(m, Math.hypot(a.x - Math.sin(a.yaw) * p - b.x + Math.sin(b.yaw) * q, a.z - Math.cos(a.yaw) * p - b.z + Math.cos(b.yaw) * q));
  }
  return m;
}

export class SeaLions extends Seals {
  constructor(game) { super(game, LION); this.looking = null; }

  // ------------------------------------------------------------ where they live
  /** The crowd of the skerry in square (i, j), or null. */
  home(i, j) {
    const key = `${i},${j}`;
    if (this.homes.has(key)) return this.homes.get(key);
    const work = this.looking?.key === key ? this.looking.work : this.begun(i, j, key);
    let s = work.next();
    while (!s.done) s = work.next();
    if (this.looking?.key === key) this.looking = null;
    this.homes.set(key, s.value);
    return s.value;
  }
  *begun(i, j, key) { const R = this.island.hash(i, j, 601) < LIVES ? this.island.skerries.reefOf(i, j) : null; return R ? yield* this.look(R, i, j, key) : null; }

  /** Which of them are about. A skerry takes some 50 ms to look over: a little of it at a time, or it would be felt. */
  gather() {
    const t = this.clock();
    for (const p of this.people()) for (let i = Math.floor((p.x - WAKE) / CELL); i <= Math.floor((p.x + WAKE) / CELL); i++) for (let j = Math.floor((p.z - WAKE) / CELL); j <= Math.floor((p.z + WAKE) / CELL); j++) {
      const key = `${i},${j}`;
      if (this.homes.has(key)) continue;
      if (this.looking?.key !== key) this.looking = { key, work: this.begun(i, j, key) };
      for (;;) {
        const s = this.looking.work.next();
        if (s.done) { this.homes.set(key, s.value); this.looking = null; break; }
        if (this.clock() - t > 2.5) return;
      }
    }
    super.gather();
  }

  /** Looks a skerry over: { key, at, out, bay, seals: [{ kind, coat, x, z, yaw, keen, calm, quick }], }. calm, quick: the ways to the sea, [x, z] after [x, z];
   *  the quick one may end at an edge to plunge from (`edge`: the yaw to do it at). */
  *look(R, i, j, key) {
    const isl = this.island, { hash } = isl, x0 = R.x - ((N - 1) * S) / 2, z0 = R.z - ((N - 1) * S) / 2, H = new Float32Array(N * N);
    for (let b = 0; b < N; b++) { for (let a = 0; a < N; a++) H[b * N + a] = isl.height(x0 + a * S, z0 + b * S); if (b % 4 === 3) yield; }
    const X = (c) => x0 + (c % N) * S, Z = (c) => z0 + Math.floor(c / N) * S;
    const at = (x, z) => {
      const u = clamp((x - x0) / S, 0, N - 1.001), v = clamp((z - z0) / S, 0, N - 1.001), a = Math.floor(u), b = Math.floor(v), p = u - a, q = v - b, c = b * N + a;
      return (H[c] * (1 - p) + H[c + 1] * p) * (1 - q) + (H[c + N] * (1 - p) + H[c + N + 1] * p) * q;
    };
    // where it slopes in gently, with open water before it; and the edges
    const lands = [], edges = [];
    for (let b = 4; b < N - 4; b++) for (let a = 4; a < N - 4; a++) {
      const c = b * N + a, h = H[c];
      if (h > -0.62 && h < -0.32 && (a + b) % 2 === 0) {
        const gx = (H[c + 2] - H[c - 2]) / (4 * S), gz = (H[c + 2 * N] - H[c - 2 * N]) / (4 * S), g = Math.hypot(gx, gz);
        if (g < 0.05 || g > 0.42) continue;
        const p = { x: X(c), z: Z(c) }, ox = -gx / g, oz = -gz / g, off = { x: p.x + ox * 13, z: p.z + oz * 13 };
        if (this.deep(off.x, off.z) > 1.3 && this.open({ x: p.x + ox * 2, z: p.z + oz * 2 }, off, 0.45)) lands.push({ c, out: [ox, oz], off });
      } else if (h > 0.5 && h < 1.4) {
        for (let k = 0; k < 8; k++) {
          const w = (k * TAU) / 8, dx = -Math.sin(w), dz = -Math.cos(w), x = X(c), z = Z(c), to = (m) => at(x + dx * m, z + dz * m);
          if (Math.abs(to(0.3) - h) > 0.2 || Math.abs(to(-0.8) - h) > 0.4 || to(1.5) > -0.25 || to(2.4) > -0.8 || to(3.4) > -1.15) continue;
          if (this.open({ x: x + dx * 4, z: z + dz * 4 }, { x: x + dx * 15, z: z + dz * 15 }, 1.1)) { edges.push({ c, edge: w }); break; }
        }
      }
    }
    if (!lands.length) return null;
    yield;
    /** The way from every point to the nearest of `from`, round what's too steep, and rather not over `busy` ground. */
    const ways = (from, busy) => {
      const cost = new Float64Array(N * N).fill(Infinity), next = new Int32Array(N * N).fill(-1), heap = [];
      const push = (d, c) => { let k = heap.push([d, c]) - 1; while (k > 0) { const u = (k - 1) >> 1; if (heap[u][0] <= heap[k][0]) break; [heap[u], heap[k]] = [heap[k], heap[u]]; k = u; } };
      const pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let k = 0; for (;;) { let m = 2 * k + 1; if (m >= heap.length) break; if (m + 1 < heap.length && heap[m + 1][0] < heap[m][0]) m++; if (heap[k][0] <= heap[m][0]) break; [heap[k], heap[m]] = [heap[m], heap[k]]; k = m; } } return t; };
      for (const c of from) { cost[c] = 0; push(0, c); }
      while (heap.length) {
        const [d, c] = pop();
        if (d > cost[c]) continue;
        const a = c % N, b = (c - a) / N;
        for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) {
          if ((!u && !v) || a + u < 1 || b + v < 1 || a + u > N - 2 || b + v > N - 2) continue;
          const o = c + v * N + u, m = Math.hypot(u, v) * S, g = Math.abs(H[o] - H[c]) / m;
          if (H[o] < -0.35 || g > CLIMBS) continue;
          let rough = 0;
          for (const q of [1, -1, N, -N]) rough = Math.max(rough, Math.abs(H[o + q] - H[o]) / S);
          const e = d + m * (1 + 2 * g + 2 * Math.max(rough - 0.5, 0) + (busy?.[o] ?? 0));
          if (e < cost[o]) { cost[o] = e; next[o] = c; push(e, o); }
        }
      }
      return { cost, next };
    };
    const reach = ways(lands.map((l) => l.c)), many = 5 + Math.floor(11.99 * hash(i, j, 602) ** 1.3), all = [];
    /** Would a body lie well there? How uneven it is, or null. */
    const lies = (x, z, yaw, size) => {
      const sx = -Math.sin(yaw), sz = -Math.cos(yaw), P = [];
      let f = 0, s = 0, m = 0;
      for (let k = -3; k <= 3; k++) for (let n = -1; n <= 1; n++) { const u = k * 0.36 * size, v = n * 0.4 * size, h = at(x + sx * u + sz * v, z + sz * u - sx * v); P.push([u, v, h]); f += u * h; s += v * h; m += h; }
      m /= P.length; f /= P.reduce((q, p) => q + p[0] * p[0], 0); s /= P.reduce((q, p) => q + p[1] * p[1], 0);
      if (Math.abs(f) > 0.32 || Math.abs(s) > 0.2) return null;
      let bump = 0;
      for (const [u, v, h] of P) bump = Math.max(bump, Math.abs(h - m - f * u - s * v));
      return bump < 0.15 * size ? bump + 0.3 * Math.abs(f) + 0.3 * Math.abs(s) : null;
    };
    for (let c = 0; c < N * N; c++) if (H[c] > LOWEST && H[c] < 4.2 && reach.cost[c] < 60) all.push(c);
    const seals = [];
    for (let n = 0; n < many; n++) {
      yield;
      const kind = n === 0 || (n === 7 && many > 9) ? 'bull' : hash(i * 16 + n, j, 603) < 0.34 ? 'young' : 'cow', size = SIZE[kind], room = 1 + 0.35 * (kind === 'bull');
      let best = null;
      for (let k = 0; k < 150; k++) {                        // near the others, but not on top of them
        const c = all[Math.floor(hash(i * 512 + n * 160 + k, j, 604) * all.length)];
        if (c === undefined) break;
        const p = { x: X(c) + (hash(k, n, 605) - 0.5) * S, z: Z(c) + (hash(k, n, 606) - 0.5) * S, yaw: hash(k + n * 160, i * 31 + j, 607) * TAU, size };
        let near = 1e9, clash = false;
        for (const o of seals) { const d = between(p, o); near = Math.min(near, d); if (d < APART * 0.5 * (size + o.size) * Math.max(room, o.kind === 'bull' ? 1.35 : 1)) { clash = true; break; } }
        if (clash) continue;
        const uneven = lies(p.x, p.z, p.yaw, size);
        if (uneven === null) continue;
        const good = 0.22 * Math.min(H[c], 2.6) - 2.5 * uneven - (seals.length ? 0.35 * Math.min(near, 9) : 0.05 * reach.cost[c]);
        if (!best || good > best.good) best = { ...p, good };
      }
      if (!best) continue;
      const q = seals.length, C = WEARS[kind];
      seals.push({ kind, size, coat: C[Math.floor(hash(i * 16 + q, j, 608) * C.length)], x: best.x, z: best.z, yaw: turnTo(best.yaw), keen: hash(i, j * 16 + q, 609) });
    }
    if (seals.length < 4) return null;
    // the ways, round the others where they lie
    const busy = new Float32Array(N * N);
    for (const o of seals) for (let c = 0; c < N * N; c++) if (Math.abs(X(c) - o.x) < 2 && Math.abs(Z(c) - o.z) < 2 && between({ x: X(c), z: Z(c), yaw: 0, size: 0.01 }, o) < 0.8 * o.size) busy[c] = 5;
    yield;
    const calm = ways(lands.map((l) => l.c), busy);
    yield;
    const quick = ways([...lands.map((l) => l.c), ...edges.map((e) => e.c)], busy);
    const way = ({ next }, o) => { let c = Math.round((o.z - z0) / S) * N + Math.round((o.x - x0) / S); const W = [[o.x, o.z]]; for (let k = 0; k < 200 && next[c] >= 0; k++) { c = next[c]; W.push([X(c), Z(c)]); } return [W, c]; };
    for (const o of seals) {
      const [a, c] = way(calm, o), [b, e] = way(quick, o), land = lands.find((l) => l.c === c);
      if (!land) return null;                              // (it lay where it could be got to)
      const edge = edges.find((q) => q.c === e)?.edge ?? null, on = (W, l) => { for (const m of [1, 2, 3, 4]) W.push([X(l.c) + l.out[0] * m, Z(l.c) + l.out[1] * m]); };        // on out to where it floats
      on(a, land); const exit = edge === null ? lands.find((l) => l.c === e) : null; if (exit) on(b, exit);
      Object.assign(o, { calm: a, off: land.off, out: land.out, quick: b, edge, exit: exit?.off ?? land.off });
    }
    // the water before the place where most come ashore
    const main = seals[0], mid = seals.reduce((s, o) => ({ x: s.x + o.x / seals.length, z: s.z + o.z / seals.length }), { x: 0, z: 0 });
    let bay = main.off;
    for (const m of [18, 26, 34]) { const p = { x: main.off.x + main.out[0] * (m - 13), z: main.off.z + main.out[1] * (m - 13) }; if (this.deep(p.x, p.z) > 1.8 && this.open(main.off, p, 1.2)) bay = p; }
    return { key, reef: R, at: mid, out: main.out, bay, edges: edges.length, seals };
  }

  /** How many of them would be on the rock now, 0..1: most in the middle of the day, and never none, but in a storm. */
  ashore() { return this.rough() ? 0 : 0.5 + 0.4 * clamp(1.4 - Math.abs(this.hour() - 13) / 4.5, 0, 1); }

  // ------------------------------------------------------------ coming and going
  wake(home) {
    const wary = Math.max((this.scared.get(home.key) ?? 0) - this.t, 0), share = this.ashore();
    const g = { home, key: home.key, worry: 0, trust: 0, wary, near: 1e9, who: null, next: this.between(5, 20), spat: this.between(4, 14), seals: [] };
    const last = home.seals.reduce((a, b) => (a.keen > b.keen ? a : b));
    home.seals.forEach((q, n) => {
      const d = { id: `${home.key},${n}`, kind: q.kind, coat: q.coat, size: q.size, spot: q, x: q.x, y: 0, z: q.z, yaw: q.yaw, act: ACT.prop, since: 0, speed: 0, left: 0, wait: 0, nerve: 0.6 + 0.38 * this.rand(), bold: q.kind === 'young' ? 1 : this.rand(), mood: '', to: null, want: null, spat: null, dash: 0, swims: 0, stir: 0 };
      g.seals.push(d);
      if (q.keen < share && q !== last && wary <= 0 && this.free(q)) { this.begin(d, 'rest'); d.act = this.fancy(d); d.left = this.between(2, 60); d.y = this.island.height(d.x, d.z); return; }
      const p = this.somewhere(g, d) ?? home.bay;
      Object.assign(d, { x: p.x, z: p.z, yaw: this.rand() * TAU });
      this.hang(d); d.left *= this.rand();
    });
    this.groups.set(home.key, g);
  }

  lying(d) { return d.mood === 'rest' || (d.mood === 'go' && d.up); }
  afloat(d) { return !this.lying(d) && d.mood !== 'go' && d.mood !== 'plunge'; }

  /** One is off to the sea. */
  flee(g, d, from) {
    const m = far(d, from);
    this.leave(g, d, true);
    d.from = { x: from.x, z: from.z };
    d.wait = (g.worry >= 1 ? clamp((m - 8) * 0.03, 0, 0.9) + this.between(0.05, 0.7) : this.between(0, 1.2)) + (LOW.has(d.act) ? 0.7 : 0);       // (it has to get up first)
    g.wary = Math.max(g.wary, this.between(...WARY));
  }

  /** Off its place and to the sea: in a hurry, or in its own time. */
  leave(g, d, fled) {
    // from wherever it is, on by the way it would go anyhow
    const W = fled ? d.spot.quick : d.spot.calm;
    let k = 0, m = 1e9;
    if (d.mood === 'go') W.forEach(([x, z], n) => { const e = Math.hypot(x - d.x, z - d.z); if (e < m) { m = e; k = n; } });
    this.begin(d, 'go'); Object.assign(d, { up: false, fled, way: W, leg: Math.min(k + 1, W.length - 1), wait: 0, spat: null, want: null, edge: fled ? d.spot.edge : null });
  }

  /** Now and then one comes ashore, or goes for a swim, or two fall out over their places. */
  turnover(g, dt) {
    g.wary = Math.max(g.wary - dt, 0);
    if ((g.spat -= dt) < 0) { g.spat = this.between(7, 26); if (g.worry < HEAD) this.quarrel(g); }
    if ((g.next -= dt) > 0) return;
    g.next = this.between(6, 20);
    const share = this.ashore();
    let off = g.seals.find((d) => d.mood === 'rest' && (d.spot.keen > share + 0.06 || !this.free(d.spot)));
    if (!off && g.worry < 0.1 && g.seals.every((d) => d.mood === 'rest')) off = g.seals[Math.floor(this.rand() * g.seals.length)];
    if (off) { this.leave(g, off, false); off.wait = LOW.has(off.act) ? LONG.rise : 0; if (off.wait) this.do(off, ACT.rise); off.swims = this.t + this.between(90, 240); return; }
    if (g.wary > 0 || g.worry > 0.12 || this.now?.some((p) => far(p, g.home.at) < (p.how === 'still' ? 26 : 60))) return;
    const on = g.seals.filter((d) => d.mood === 'hang' && d.spot.keen < share && !(d.swims > this.t) && this.free(d.spot));
    if (on.length && g.seals.filter((d) => d.mood === 'home' || (d.mood === 'go' && d.up)).length < 2) { const d = on[Math.floor(this.rand() * on.length)]; this.begin(d, 'home'); d.to = this.open(d, d.spot.off, 0.9) ? d.spot.off : null; this.do(d, ACT.cruise); }
  }

  /** Two who lie close: one has had enough of the other. */
  quarrel(g) {
    const on = g.seals.filter((d) => d.mood === 'rest' && !d.spat && d.kind !== 'young');
    if (on.length < 2) return;
    const a = on[Math.floor(this.rand() * on.length)], b = on.filter((o) => o !== a).reduce((p, q) => (far(p, a) < far(q, a) ? p : q));
    if (far(a, b) > 4.2) return;
    for (const [d, o] of [[a, b], [b, a]]) d.spat = { yaw: d.spot.yaw + clamp(turnTo(toward(d, o) - d.spot.yaw), -0.75, 0.75), left: this.between(5, 11), first: d === a };
  }

  // ------------------------------------------------------------ one of them
  live(g, d, dt) {
    d.since += dt; d.t += dt;
    switch (d.mood) {
      case 'rest': this.resting(g, d, dt); break;
      case 'go': this.walking(g, d, dt); break;
      case 'plunge': this.carry(d, dt, ACT.plunge, -(d.top + UNDER * d.size)); if (d.since >= LONG.plunge) this.wet(g, d); break;
      case 'hang': this.hanging(g, d, dt); break;
      case 'cruise': case 'home': case 'dash': this.surface(g, d, dt); break;
      case 'dive': this.carry(d, dt, ACT.dive, -UNDER * d.size); if (d.since >= LONG.dive) { this.begin(d, 'under'); this.do(d, ACT.swim); d.y = -UNDER * d.size; d.speed = 1.6; } break;
      case 'under': this.swimming(g, d, dt); break;
      case 'up': this.carry(d, dt, ACT.surface, UNDER * d.size); if (d.since >= LONG.surface) { d.y = 0; d.speed = 1; if (d.dash > 0) { this.begin(d, 'dash'); this.do(d, ACT.porpoise); d.to = this.somewhere(g, d) ?? d.to; } else { this.begin(d, 'cruise'); this.do(d, ACT.cruise); d.to = null; d.left = this.between(1.5, 4); } } break;
    }
  }

  /** What it would like to do next, left to itself. */
  fancy(d) {
    const r = this.rand(), night = this.hour() < 5.5 || this.hour() > 20 ? 0.18 : 0;
    return r < 0.40 + night ? ACT.sleep : r < 0.56 + night ? ACT.side : r < 0.72 + night * 0.6 ? ACT.doze : r < 0.9 ? ACT.prop : r < 0.95 ? ACT.preen : ACT.roar;
  }

  /** From what it's at to something else, getting up or lying down first if it must. */
  turn(d, act) {
    if (d.act === act) { d.want = null; return; }
    const low = LOW.has(d.act), to = LOW.has(act);
    if (low !== to) { d.want = act; this.do(d, low ? ACT.rise : ACT.lie); return; }
    d.want = null; this.do(d, act);
  }

  resting(g, d, dt) {
    d.y = this.island.height(d.x, d.z); d.speed = 0; d.stir = Math.max(d.stir - dt, 0);
    if (d.act === ACT.rise || d.act === ACT.lie) {
      if (d.since < LONG[ACTS[d.act]]) return;
      const up = d.act === ACT.rise;
      this.do(d, d.want !== null && LOW.has(d.want) !== up ? d.want : up ? ACT.prop : ACT.sleep); d.want = null; return;
    }
    if (g.worry > HEAD) {
      if ((d.wait -= dt) > 0) return;
      d.spat = null; d.left = this.between(5, 16);
      if (LOW.has(d.act)) this.turn(d, ACT.prop);
      else if (d.act === ACT.roar ? d.since > 7.9 : true) this.do(d, d.kind !== 'young' && this.rand() < dt * 0.09 ? ACT.roar : d.act === ACT.roar ? ACT.roar : ACT.prop);
      if (d.act === ACT.roar && d.since > 8) this.do(d, ACT.prop);
      return;
    }
    d.wait = this.between(0.1, 1.6);
    if (d.spat) { this.quarrelling(g, d, dt); return; }
    const off = turnTo(d.spot.yaw - d.yaw);
    if (Math.abs(off) > 0.06) { if (LOW.has(d.act)) d.yaw = turnTo(d.yaw + clamp(off, -0.12 * dt, 0.12 * dt)); else this.shift(d, d.spot.yaw, dt); return; }
    if (d.act === ACT.walk) this.do(d, ACT.prop);
    if ((d.left -= dt) > 0) return;
    const act = this.fancy(d);
    this.turn(d, act);
    d.left = act === ACT.roar ? 8 : act === ACT.preen ? this.between(8, 16) : act === ACT.prop ? this.between(8, 26) : this.between(26, 100);
  }

  /** Round on the spot, step by step. */
  shift(d, yaw, dt) { this.do(d, ACT.walk); d.yaw = turnTo(d.yaw + clamp(turnTo(yaw - d.yaw), -0.55 * dt, 0.55 * dt)); }

  quarrelling(g, d, dt) {
    const q = d.spat;
    if (LOW.has(d.act)) { if (d.act !== ACT.grumble && !q.first && this.rand() < 0.5) { d.spat = null; this.do(d, ACT.grumble); d.left = 7; return; } this.turn(d, ACT.prop); return; }       // (some only grumble where they lie)
    if (Math.abs(turnTo(q.yaw - d.yaw)) > 0.06 && d.act !== ACT.threat && d.act !== ACT.roar) { this.shift(d, q.yaw, dt); return; }
    if (d.act !== ACT.threat && d.act !== ACT.roar) this.do(d, q.first || this.rand() < 0.5 ? ACT.threat : ACT.roar);
    if ((q.left -= dt) < 0) { d.spat = null; this.do(d, ACT.prop); d.left = this.between(4, 14); }
  }

  /** Over the rock by its way, up to its place or down to the sea. */
  walking(g, d, dt) {
    if (d.wait > 0) { d.wait -= dt; d.speed = 0; if (LOW.has(d.act)) this.do(d, ACT.rise); if (d.wait > 0) return; }
    const W = d.way, H = this.island.height;
    while (d.leg < W.length - 1 && Math.hypot(W[d.leg][0] - d.x, W[d.leg][1] - d.z) < 0.7) d.leg++;
    const [tx, tz] = W[d.leg], m = Math.hypot(tx - d.x, tz - d.z), last = d.leg === W.length - 1, sea = !d.up && d.edge === null;
    if (last && m < 0.3 && !sea) {
      const yaw = d.up ? d.spot.yaw : d.edge, off = turnTo(yaw - d.yaw);
      if (Math.abs(off) > 0.08) { d.speed = 0; if (d.up) this.shift(d, yaw, dt); else { this.do(d, ACT.hurry); d.yaw = turnTo(d.yaw + clamp(off, -2.6 * dt, 2.6 * dt)); } return; }
      if (d.up) { this.begin(d, 'rest'); d.left = this.between(3, 12); this.do(d, ACT.prop); d.speed = 0; return; }
      this.begin(d, 'plunge'); this.do(d, ACT.plunge); d.yaw = yaw; d.top = d.y = H(d.x, d.z); d.speed = 0; return;
    }
    // a slab under it, or a slope before it
    const fx = -Math.sin(d.yaw), fz = -Math.cos(d.yaw), rise = (H(d.x + fx * 0.6, d.z + fz * 0.6) - H(d.x - fx * 0.6, d.z - fz * 0.6)) / 1.2;
    const act = d.fled ? (sea && d.y < 0.3 && rise < 0 ? ACT.slide : ACT.hurry) : rise > 0.24 ? ACT.climb : ACT.walk;
    if (d.act !== act && d.since > 0.35) this.do(d, act);
    const top = (d.act === ACT.slide ? 2 : d.act === ACT.hurry ? HURRY * clamp(1 - 0.5 * Math.max(rise, 0), 0.5, 1) : d.act === ACT.climb ? CLIMB * 1.25 : WALK * 1.15) * Math.sqrt(d.size);
    const off = turnTo(Math.atan2(d.x - tx, d.z - tz) - d.yaw), quick = d.fled ? 3 : 1.5;
    d.yaw = turnTo(d.yaw + clamp(off * 4, -quick, quick) * dt);
    const v = top * clamp(Math.cos(off), 0.12, 1) * (last && !sea ? clamp(m / 0.8, 0.25, 1) : 1);
    d.speed += clamp(v - d.speed, -4 * dt, 2.4 * dt);
    // along its way, not only where it faces: the ledges it goes by are narrow
    const s = Math.min(d.speed * dt, m), side = clamp(Math.abs(off) / 1.2, 0, 1);
    d.x += (fx * (1 - side) + ((tx - d.x) / Math.max(m, 1e-3)) * side) * s; d.z += (fz * (1 - side) + ((tz - d.z) / Math.max(m, 1e-3)) * side) * s;
    d.y += clamp(H(d.x, d.z) - d.y, -2.4 * dt, 2.4 * dt);
    for (const o of g.seals) if (o !== d && o.mood === 'rest' && !o.spat && o.stir <= 0 && far(o, d) < 1.35 * o.size && o.act === ACT.sleep) { o.stir = 25; if (this.rand() < 0.7) { this.do(o, ACT.grumble); o.left = 7; } }      // trodden on, or nearly
    if ((sea && d.y < -0.42 * Math.sqrt(d.size)) || d.t > 90) this.wet(g, d);
  }

  /** In the sea: what now? */
  wet(g, d) {
    const plunged = d.mood === 'plunge';
    d.air = this.between(8, 20); d.to = d.fled ? this.away(g, d) : this.somewhere(g, d) ?? d.spot.off; d.dash = d.fled ? this.between(5, 10) : 0;
    if (plunged) { this.begin(d, 'under'); this.do(d, ACT.swim); d.y = -UNDER * d.size; d.speed = 2.4; d.air = this.between(1.5, 4); return; }
    d.speed = Math.max(d.speed, 0.8); this.begin(d, 'cruise'); this.do(d, ACT.cruise); d.out = true;
    d.to = d.fled ? d.spot.exit : d.spot.off; d.left = 20;
  }

  /** Clear water, away from whoever drove it in. */
  away(g, d) {
    const o = d.from ?? g.home.at;
    let best = null, most = -1e9;
    for (let k = 0; k < 20; k++) {
      const a = Math.atan2(d.z - o.z, d.x - o.x) + this.between(-1.3, 1.3), r = this.between(22, 46), p = { x: d.x + Math.cos(a) * r, z: d.z + Math.sin(a) * r }, w = this.deep(p.x, p.z);
      if (w < 2 || !this.open(d, p, 0.8)) continue;
      const good = Math.min(far(p, o), 70) / 20 - 0.02 * far(p, g.home.bay);
      if (good > most) { most = good; best = p; }
    }
    return best ?? this.somewhere(g, d) ?? d.spot.off;
  }

  /** A movement that carries it along by itself: so far ahead (CARRY), and `up` in all. */
  carry(d, dt, act, up) {
    const n = ACTS[act], k = going(n, d.since) - going(n, d.since - dt), on = CARRY[n][0] * d.size * k, x = d.x - Math.sin(d.yaw) * on, z = d.z - Math.cos(d.yaw) * on;
    d.y += up * k;
    if (d.mood === 'plunge' || this.deep(x, z) > 0.9) { d.x = x; d.z = z; }
  }

  // ------------------------------------------------------------ in the water
  /** Upright in the water, looking about. */
  hang(d) { this.begin(d, 'hang'); this.do(d, ACT.bob); d.left = this.between(9, 28); d.speed = 0; d.dash = 0; d.from = null; d.drift = this.rand() * TAU; d.y = 0; }

  hanging(g, d, dt) {
    let n = null, m = LION.NOSY;
    for (const p of this.now ?? []) {
      const e = far(p, d);
      if (e < LION.DUCKS[p.how]) { this.duck(g, d, p); return; }
      if (e < m) { m = e; n = p; }
    }
    d.speed += (0.1 - d.speed) * (1 - Math.exp(-dt * 1.2));
    d.yaw = turnTo(d.yaw + clamp(turnTo((n ? toward(d, n) : d.drift + 0.6 * Math.sin(d.t * 0.21)) - d.yaw) * 1.5, -1.1, 1.1) * dt);
    const x = d.x - Math.sin(d.drift) * d.speed * dt, z = d.z - Math.cos(d.drift) * d.speed * dt;
    if (this.deep(x, z) > 1.5) { d.x = x; d.z = z; }
    if ((d.left -= dt) < 0) this.off(g, d);
  }

  /** On to somewhere else, over the water or under it. */
  off(g, d) {
    d.to = this.somewhere(g, d) ?? g.home.bay; d.left = this.between(1.5, 4); d.air = this.between(9, 26);
    this.begin(d, 'cruise'); this.do(d, ACT.cruise);
  }

  /** Under, and away from somebody. */
  duck(g, d, from) {
    d.from = { x: from.x, z: from.z }; d.to = this.away(g, d); d.dash = this.between(3, 7); d.air = this.between(3, 7); g.wary = Math.max(g.wary, 25);
    if (this.deep(d.x, d.z) > 1.9 * d.size) this.under(d); else { this.begin(d, 'dash'); this.do(d, ACT.cruise); }
  }
  under(d) { this.begin(d, 'dive'); this.do(d, ACT.dive); d.y = 0; d.speed = 1.1; }

  /** Steers for (d.to) and goes on: false where the way is shut. */
  on(d, want, most, least, dt) {
    const off = turnTo(toward(d, d.to) - d.yaw);
    d.yaw = turnTo(d.yaw + clamp(off * 2.6, -most, most) * dt);
    d.speed += clamp(want * clamp(Math.cos(off), 0.35, 1) - d.speed, -2.4 * dt, 2.8 * dt);
    const x = d.x - Math.sin(d.yaw) * d.speed * dt, z = d.z - Math.cos(d.yaw) * d.speed * dt, w = this.deep(x, z), here = this.deep(d.x, d.z);
    if (w >= least || w >= here) { d.x = x; d.z = z; return true; }
    // shut: round to where it's deeper, rather the way it's bound
    let way = d.yaw, top = -1e9;
    for (let k = 0; k < 12; k++) { const a = (k * TAU) / 12, sx = -Math.sin(a), sz = -Math.cos(a), good = Math.min(this.deep(d.x + sx * 1.2, d.z + sz * 1.2), 2) + Math.min(this.deep(d.x + sx * 3, d.z + sz * 3), 2.5) + 0.8 * Math.cos(turnTo(a - toward(d, d.to))); if (good > top) { top = good; way = a; } }
    d.speed *= 1 - Math.min(3 * dt, 1); d.yaw = turnTo(d.yaw + clamp(turnTo(way - d.yaw), -2.4 * dt, 2.4 * dt));
    if (Math.abs(turnTo(way - d.yaw)) < 0.3) { const s = 0.7 * dt; d.x -= Math.sin(way) * s; d.z -= Math.cos(way) * s; }
    return false;
  }

  /** Along at the surface: about its business, back to its rock, or leaping away. */
  surface(g, d, dt) {
    d.y += (0 - d.y) * (1 - Math.exp(-dt * 5));
    const deep = this.deep(d.x, d.z), home = d.mood === 'home', dash = d.mood === 'dash';
    if (!d.to) d.to = home ? (this.open(d, d.spot.off, 0.9) ? d.spot.off : (this.somewhere(g, d) ?? g.home.bay)) : (this.somewhere(g, d) ?? g.home.bay);
    const m = far(d, d.to), leap = dash && deep > 1.5 * d.size;
    if (dash) { d.dash -= dt; if (d.since > 0.5) this.do(d, leap ? ACT.porpoise : ACT.cruise); }
    this.on(d, d.act === ACT.porpoise ? DASH * Math.sqrt(d.size) : dash ? 2 : d.out ? 1.5 : CRUISE, dash ? 2 : 1.5, d.out || home ? 0.3 : 0.9, dt);
    if (home) {
      if (g.worry > 0.3 || g.wary > 0) { this.off(g, d); return; }
      const [lx, lz] = d.spot.calm.at(-1);
      if (d.to !== d.spot.off && !d.last) { if (m < 3) d.to = null; }
      else if (!d.last) { if (m < 2) { d.last = true; d.to = { x: lx, z: lz }; } }
      else if (deep < 0.55 * Math.sqrt(d.size) || m < 0.6) { d.last = false; this.begin(d, 'go'); this.do(d, ACT.climb); Object.assign(d, { up: true, fled: false, edge: null, way: [...d.spot.calm].reverse(), leg: 0, y: -deep }); return; }
      if (d.t > 120) { d.last = false; this.hang(d); }
      return;
    }
    if (d.out) { if (deep > 1.6 && d.t > 1) { d.out = false; if (d.fled) { d.fled = false; d.to = this.away(g, d); this.begin(d, 'dash'); return; } } else if (m < 2 || d.t > 25) { d.out = false; d.to = this.somewhere(g, d) ?? g.home.bay; } return; }
    if (dash) { if (d.dash <= 0 || m < 3) { if (d.dash > 0) { d.to = this.away(g, d); return; } this.begin(d, 'cruise'); this.do(d, ACT.cruise); d.left = this.between(1, 2.5); d.to = this.somewhere(g, d) ?? d.to; d.air = 0; } return; }
    d.left -= dt;
    if (d.air > 0 && d.left < 0 && deep > 2 * d.size && m > 9 && this.deep(d.x - Math.sin(d.yaw) * 4, d.z - Math.cos(d.yaw) * 4) > 1.8 * d.size) { this.under(d); return; }
    if (m < 2.5 || (d.air <= 0 && d.left < 0) || d.t > 30) { if (deep > 1.4 * d.size || d.t > 40) this.hang(d); else d.to = g.home.bay; }
  }

  /** Under water: along, and up again for air. */
  swimming(g, d, dt) {
    const deep = this.deep(d.x, d.z), m = far(d, d.to), top = -UNDER * d.size; d.air -= dt;
    const rise = d.air < 0 || m < 5 || d.t > 40, want = rise ? 1.7 : d.dash > 0 ? DASH : SWIM;
    const ok = this.on(d, want, d.dash > 0 ? 2.4 : 1.6, 1.2 * d.size, dt), to = rise ? top : clamp(-0.55 * deep, -5.5, top);
    d.y += clamp((to - d.y) * 1.4, -0.7 * d.speed - 0.1, 0.78 * d.speed + 0.1) * dt;
    d.y = Math.max(d.y, Math.min(-deep + 0.45 * d.size, top * 0.8));
    if (!ok && deep < 1.4 * d.size) { d.air = Math.min(d.air, 0); d.to = g.home.bay; }
    if (rise && d.y > top - 0.12) { d.fled = false; this.begin(d, 'up'); this.do(d, ACT.surface); d.y = top; }
  }

  startle(x, z, reach) {
    for (const g of this.groups.values()) {
      const m = Math.hypot(g.home.at.x - x, g.home.at.z - z);
      if (m > reach) continue;
      g.worry = m < reach * 0.45 ? 1 : Math.min(g.worry + 0.35, 0.95);
      if (g.worry >= 1) for (const d of g.seals) if (this.lying(d)) this.flee(g, d, { x, z });
    }
  }
}
