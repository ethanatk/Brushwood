// The humpback whales. They don't live here, they pass by: on about one day in three, one to three of them come along the coast where somebody is near the sea,
// in water deep enough for them, now 150 m off and now a good deal further, and in a quarter of an hour or so they have gone on.
//
// They go as humpbacks do: a few breaths some 25 s apart, low in the water; then the back arches, the flukes come up, and they're down for minutes, to come up further along.
// Halfway, on many days, they stop a while and lie at the surface: a flipper may slap, a tail, or a head come up to look about. Very rarely one breaches.
//
// They mean nobody harm and want no trouble. A motorboat near by, or anybody right beside them, and they go down, stay down longer, and come up further out; they never come up
// under anyone. Keep still, or paddle softly, and they'll go about their business; one may put up its head for a look at you.
//
// The host moves them. Each is always in one of its movements (assets/models/humpback.json), and those that carry it along by themselves are gone through from beginning to end:
// (x, z) is then where it began, and stays there. So they only follow on where one ends just as the next begins: at the end of a stroke of `swim`, or of a round of `rest`.
// y: how high its middle is over the surface in `swim`; 0 in the rest. tip: how far up it points (rad), in `swim`.
import { seems } from './canoe.js';

const RAD = Math.PI / 180;
/** As humpback.json has them (tools/checkHumpbacks.mjs compares): the six there are, by size; and how each movement starts and ends, for one of size 1. */
export const SIZES = [1, 1.08, 0.94, 1.03, 0.8, 0.88];
export const LONG = { swim: 4, rest: 16, breathe: 12, dive: 12, deep: 16, rise: 12, slap: 22, lobtail: 21, spyhop: 24, breach: 18 };
export const NEEDS = { rest: 5.6, breathe: 6.3, dive: 13.2, deep: 18.5, rise: 13.9, slap: 6.4, lobtail: 5.8, spyhop: 11.3, breach: 24.2 };       // m of water
export const START = { breathe: [-2.9, 0], dive: [-2.9, 0], deep: [-2.9, 0], rise: [-8.563, 36], breach: [-19.101, 34] };           // [up m, tipped up °]
export const END = { breathe: [28.173, -2.9, 0], dive: [26.041, -8.104, -38], deep: [22.504, -11.766, -62], rise: [26.034, -2.9, 0], breach: [46.236, -2.9, 0] };     // [on m, up m, tipped up °]
export const SPEED = 2.4, UNDER = 2.9;  // m/s and m under, of `swim`
export const EASES = 8;                 // s: down to a stop at the surface (`settle`), and under way again (`sink`): the one movement runs over into the other

export const ACTS = ['swim', 'rest', 'breathe', 'dive', 'deep', 'rise', 'slap', 'lobtail', 'spyhop', 'breach', 'settle', 'sink'];
export const ACT = Object.fromEntries(ACTS.map((n, k) => [n, k]));

const TODAY = 0.34, HOURS = [5.5, 17];  // on that share of days they come, setting out between those hours
const GONE = 2600;                      // m from everyone: they're let go
const PACE = 2.3;                       // m/s along their way, all of them
const BACK = 640, ON = 900, STEP = 40;  // m of way before and after the place where they come nearest; m from one point of it to the next
const OFF = [140, 480];                 // m from the shore, at the nearest: as near as there's the depth for (off many shores there isn't, for 300 m)
const DOWN = [65, 140];                 // s under water between their rounds of breathing (in life more often 4 to 6 minutes)
const KEEPS = { still: 14, swim: 16, walk: 30, run: 55, engine: 95 };          // m: nearer than that and they go
const MOTOR = 150;                      // m: they don't come up that near a boat under way
const BREACHES = 0.04, AGAIN = 0.45;    // how often one comes up in a breach; and having done it, does it again
const LULL = 0.6;                       // how often they stop for a while
const TURN = 0.17;                      // rad/s, at the most, in the middle of a stroke

/** What the way past and the wariness of a kind of whale depend on; the orcas (orcas.js) have their own. deep, fair, least: m of water where they come nearest, for most of the way, anywhere on it.
 *  like: m from who sees them, and from the shore, that suits best. */
const KIND = { days: TODAY, salt: 1901, hours: HOURS, off: OFF, like: [230, 190], deep: 23, fair: 21, least: 13, back: BACK, on: ON, keeps: KEEPS };

const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const turnTo = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const smooth = (t) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };

/** From swimming level to pointing up so far as `rise` or `breach` begins: over CLIMB s, by which it has gained (GAIN) m and got (WAY) m on. */
const CLIMB = 8, GAIN = {}, WAY = {};
for (const n of ['rise', 'breach']) { let y = 0, x = 0; for (let k = 0; k < 400; k++) { const a = START[n][1] * RAD * smooth((k + 0.5) / 400); y += Math.sin(a) * SPEED * CLIMB / 400; x += Math.cos(a) * SPEED * CLIMB / 400; } GAIN[n] = y; WAY[n] = x; }
/** How deep it swims before that, for one of size 1. */
export const LEVEL = { rise: START.rise[0] - GAIN.rise, breach: START.breach[0] - GAIN.breach };

/** Where its middle is, roughly, whatever it's at: { x, z }. */
export function middle(d) {
  const n = ACTS[d.act], on = n in END ? END[n][0] * d.size * clamp(d.at / LONG[n], 0, 1) : 0;
  return { x: d.x - Math.sin(d.yaw) * on, z: d.z - Math.cos(d.yaw) * on };
}
/** Is any of it at the surface, or about to be? */
export const showing = (d) => (ACTS[d.act] === 'swim' ? d.y > -3.2 * d.size : true);

export class Humpbacks {
  /** net: as for the other parts (loose.js). people(): everyone here, [{ id, x, y, z, yaw, mode }], y at their eyes. hour(), day(): of the day, and days gone by. rough(): a storm? kept(): is something about that keeps them away (the orcas)? */
  constructor({ island, net, people, hour = () => 12, day = () => 0, rough = () => false, kept = () => false, rand = Math.random, clock = () => performance.now() }) {
    Object.assign(this, { island, net, people, hour, day, rough, kept, rand, clock, kind: KIND });
    this.pod = null;                    // host: those passing: { whales, way, … }
    this.came = null;                   // the day they last came on
    this.pace = new Map();              // id → { x, z, v, vx, vz }: how fast everyone is going
    this.tracks = new Map();            // joined: id → { whale, track }
    this.now = []; this.t = 0; this.lookIn = 0; this.stepped = -1e9; this.tries = 0; this.best = null; this.toldAll = -1e9;
  }

  between(a, b) { return a + (b - a) * this.rand(); }
  /** How deep the sea is there, or -1 where it isn't the sea. */
  deep(x, z) { const s = this.island.sample(x, z); return s.h < 0 && !(s.water.depth > 0) ? -s.h : -1; }
  /** Do they come today? */
  today() { return this.island.hash(this.day() | 0, 5, this.kind.salt) < this.kind.days; }

  // ------------------------------------------------------------ their way past
  /** How good a place (x, z) would be for them to pass, for somebody at p to see: more is better, null if it won't do. */
  passing(p, x, z) {
    const off = -this.island.inland(x, z), K = this.kind;
    if (off < K.off[0] || off > K.off[1] || this.deep(x, z) < K.deep) return null;
    const d = Math.hypot(x - p.x, z - p.z), y = p.y ?? 2;
    let shut = 0;                       // a headland or a wood before it
    for (let m = 12; m < d - 40; m += 12) if (this.island.height(p.x + ((x - p.x) * m) / d, p.z + ((z - p.z) * m) / d) > y + ((1 - y) * m) / d) shut++;
    return -Math.abs(d - K.like[0]) / 160 - Math.abs(off - K.like[1]) / 220 - Math.min(shut, 6);
  }

  /** Their way through the nearest place, `at`: [{ x, z }], STEP m apart, along the coast and further out before and after; null if there isn't the water for it. */
  plan(at, side = this.rand() < 0.5 ? 1 : -1) {
    const I = this.island, K = this.kind, g = 12, gx = I.inland(at.x + g, at.z) - I.inland(at.x - g, at.z), gz = I.inland(at.x, at.z + g) - I.inland(at.x, at.z - g), l = Math.hypot(gx, gz) || 1, from = -I.inland(at.x, at.z);
    const along = Math.atan2(-(-gz / l) * side, -(gx / l) * side);          // the way they'd face, the shore on one hand
    const walk = (yaw, long) => {
      const out = []; let x = at.x, z = at.z;
      for (let s = STEP; s <= long; s += STEP) {
        const want = Math.max(from, Math.min(from + s * 0.32, 520));
        let best = null, most = -1e9;
        for (let k = -3; k <= 3; k++) {
          const a = yaw + k * 0.2, fx = -Math.sin(a), fz = -Math.cos(a), nx = x + fx * STEP, nz = z + fz * STEP, off = -I.inland(nx + fx * 40, nz + fz * 40);
          let least = 99; for (const [u, v] of [[0, 0], [45, 0], [0, 28], [0, -28]]) least = Math.min(least, this.deep(nx + fx * u - fz * v, nz + fz * u + fx * v));
          const good = -Math.abs(off - want) / 90 - Math.abs(k) * 0.16 - Math.max(K.deep + 1 - least, 0) / 3;
          if (good > most) { most = good; best = [a, nx, nz]; }
        }
        [yaw, x, z] = best; out.push({ x, z });
      }
      return out;
    };
    const way = [...walk(along + Math.PI, K.back).reverse(), { x: at.x, z: at.z }, ...walk(along, K.on)], ok = way.filter((p) => this.deep(p.x, p.z) >= K.fair).length;
    if (ok < way.length * 0.88 || way.some((p) => this.deep(p.x, p.z) < K.least)) return null;
    // which hand the open sea is on: 1 the right, -1 the left
    return { way, near: Math.round(K.back / STEP), sea: Math.sign((gx / l) * Math.cos(along) - (gz / l) * Math.sin(along)) < 0 ? 1 : -1 };
  }

  /** Is it time? One place looked at each time, so that it's never felt; then the best of them. */
  watch() {
    const h = this.hour(), H = this.kind.hours;
    if (this.came === this.day() || h < H[0] || h > H[1] || !this.today() || this.kept()) { this.best = null; this.tries = 0; return; }
    const all = this.people().filter((p) => !['fly', 'cave', 'tent', 'bed'].includes(p.mode));
    if (!all.length) return;
    const p = all[Math.floor(this.rand() * all.length)], a = this.rand() * 6.2832, r = this.between(110, 560), x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, good = this.passing(p, x, z);
    if (good !== null && good > (this.best?.good ?? -3.6)) this.best = { good, x, z };
    if (++this.tries < 60) return;
    const at = this.best, side = this.tries % 2 ? 1 : -1;
    if (at && this.tries < 62 && !this.begin(at, false, side)) return;         // (the other way about, next time)
    this.tries = 0; this.best = null;
  }

  /** They come, by way of `at`. soon: they're nearly there already. Returns whether they do. */
  begin(at, soon = false, side = undefined) {
    const plan = this.plan(at, side);
    if (!plan) return false;
    const r = this.rand(), many = r < 0.4 ? 1 : r < 0.8 ? 2 : 3, one = Math.floor(this.rand() * SIZES.length), k0 = soon ? plan.near - 2 : 0;
    const pod = { ...plan, whales: [], up: true, until: 0, lull: !this.rough() && (soon || this.rand() < LULL) ? 'to come' : 'over', lullEnds: 0, out: 0, met: 0, gone: false, from: this.t };
    for (let n = 0; n < many; n++) {
      const whale = (one + n * (1 + Math.floor(this.rand() * 1.99))) % SIZES.length;
      if (pod.whales.some((w) => w.whale === whale)) continue;
      const a = plan.way[k0], b = plan.way[k0 + 1], yaw = Math.atan2(a.x - b.x, a.z - b.z), size = SIZES[whale], back = n * this.between(12, 24), side = n === 0 ? 0 : (n === 1 ? -plan.sea : plan.sea) * this.between(18, 26);
      const d = { id: `w${whale}`, whale, size, x: a.x + Math.sin(yaw) * back + Math.cos(yaw) * side, z: a.z + Math.cos(yaw) * back - Math.sin(yaw) * side, y: 0, yaw, tip: 0, act: ACT.swim, at: 0, back, side, k: k0 + 1, mood: 'down', next: 'rise', air: n * this.between(4, 9), late: 0, wait: 0, blows: 0, gap: 0, scared: false, climb: 0, slip: 0, had: 0, leaps: 0, veer: 0, bound: yaw };
      d.y = this.level(d) ?? -UNDER * size;
      pod.whales.push(d);
    }
    this.pod = pod; this.came = this.day();
    return true;
  }

  /** For trying them out: have them come past the coast nearest (x, z), now. Gives the place they'll pass, or null if there's none within 3 km. */
  call(x, z) {
    const all = [];
    for (let k = 0; k < 9000; k++) { const r = 60 + k / 3, a = k * 2.39996, q = { x: x + Math.cos(a) * r, z: z + Math.sin(a) * r }, off = -this.island.inland(q.x, q.z); if (off > this.kind.off[0] && off < 360 && this.deep(q.x, q.z) >= this.kind.deep + 3) all.push(q); if (all.length >= 40) break; }
    for (const q of all) if (this.begin(q, true, 1) || this.begin(q, true, -1)) return q;
    return null;
  }

  /** ... and have one of them breach, as soon as it can. False if there are none. */
  leap() {
    const d = this.pod?.whales[0];
    if (!d) return false;
    if (d.mood === 'down' && ACTS[d.act] === 'swim') { d.next = 'breach'; d.air = Math.min(d.air, 1); } else { d.leaps = Math.max(d.leaps, 1); d.blows = 0; if (this.pod.lull === 'on') this.pod.lull = 'over'; }
    return true;
  }

  middle(d) { return middle(d); }
  showing(d) { return showing(d); }
  /** They leave: out to sea, and gone. */
  leave() { if (this.pod) { this.pod.gone = true; if (this.pod.lull === 'on') this.pod.lull = 'over'; } }

  // ------------------------------------------------------------ every step
  passed() { this.pod = null; }
  startle() {}

  update(dt, day, deciding) {
    if (deciding && this.clock() - this.stepped > 250) for (let k = Math.ceil(dt / 0.1), n = k; n > 0; n--) this.step(dt / k, false);       // the host's tab is in the background: nothing is drawn, so they're moved from here
  }

  /** Host, or alone: dt s of their lives. drawn: is this for a frame about to be drawn? */
  step(dt, drawn = true) {
    if (drawn) this.stepped = this.clock();
    if (dt <= 0) return;
    this.t += dt;
    const look = (this.lookIn -= dt) <= 0;
    if (look) this.lookIn = 0.2;
    if (!this.pod) { if (look) this.watch(); return; }
    const all = this.people().filter((p) => p.mode !== 'cave');
    for (const p of all) {
      const w = this.pace.get(p.id), k = 1 - Math.exp(-dt * 5);
      if (!w || Math.hypot(p.x - w.x, p.z - w.z) > 60 * dt + 2) { this.pace.set(p.id, { x: p.x, z: p.z, vx: 0, vz: 0, v: 0 }); continue; }
      w.vx += ((p.x - w.x) / dt - w.vx) * k; w.vz += ((p.z - w.z) / dt - w.vz) * k; w.x = p.x; w.z = p.z; w.v = Math.hypot(w.vx, w.vz);
    }
    const pod = this.pod;
    if (look) {
      this.now = all.filter((p) => p.mode !== 'fly' && p.mode !== 'tent' && p.mode !== 'bed').map((p) => { const w = this.pace.get(p.id); return { x: p.x, z: p.z, vx: w?.vx ?? 0, vz: w?.vz ?? 0, how: this.manner(p) }; });
      this.sense(pod);
      if (this.t - pod.from > 1500) pod.gone = true;
      if (!pod.whales.length || !all.some((p) => pod.whales.some((d) => far(p, this.middle(d)) < GONE))) { this.pod = null; return; }
    }
    this.lead(pod, dt);
    for (const d of pod.whales) this.live(pod, d, dt);
    if (pod.whales.some((d) => d.left)) pod.whales = pod.whales.filter((d) => !d.left);
  }

  /** What they do together, if anything (orcas.js). */
  lead() {}

  /** How somebody goes about: as the seals have it, but a boat drifting with its motor still is only a boat. */
  manner(p) {
    const v = seems(p.mode, this.pace.get(p.id)?.v ?? 0);
    if (p.mode === 'boat' || p.mode === 'aboard' || p.mode === 'atv') return v > 0.7 ? 'engine' : 'still';
    return v < 0.5 ? 'still' : p.mode === 'swim' ? 'swim' : v < 4.6 ? 'walk' : 'run';
  }

  /** Has anybody come too near one of them? Then it's all of them that go. */
  sense(pod) {
    let who = null;
    for (const d of pod.whales) {
      if (!this.showing(d) || d.scared) continue;
      const m = this.middle(d);
      for (const p of this.now) {
        const e = far(p, m), at = p.how === 'engine' && e > 1 ? ((m.x - p.x) * p.vx + (m.z - p.z) * p.vz) / e : 0;          // (a boat coming straight at them, sooner)
        if (e < this.kind.keeps[p.how] + clamp(at * 6, 0, 70)) who = p;
      }
    }
    if (who) this.flee(pod);
  }

  /** Away from there, all of them. */
  flee(pod) {
    for (const d of pod.whales) d.scared = true;
    if (pod.lull === 'on') pod.lull = 'over';
    if (this.t - (pod.fled ?? -99) < 20) return;
    pod.fled = this.t; pod.met++;
    pod.out = Math.min(pod.out + 70, 280);                                     // further out from now on
    if (pod.met >= 4) pod.gone = true;                                         // enough of this
  }

  /** Is nobody where it would come up, going on for `on` m from here in the next `secs`? */
  clear(d, on, secs, room) {
    const fx = -Math.sin(d.yaw), fz = -Math.cos(d.yaw);
    return this.now.every((p) => {
      if (p.how === 'engine' && d.mood !== 'along' && d.air > -70 && far(p, d) < MOTOR) return false;              // not with a motor running that near, while its breath lasts
      for (const s of [0, secs]) { const px = p.x + p.vx * s - d.x, pz = p.z + p.vz * s - d.z, u = clamp(px * fx + pz * fz, 0, on); if (Math.hypot(px - fx * u, pz - fz * u) < room) return false; }
      return true;
    });
  }

  /** The least depth of water on the next `on` m, and to either side. */
  room(d, on) {
    let least = 999; const fx = -Math.sin(d.yaw), fz = -Math.cos(d.yaw), w = 5 * d.size;
    for (let s = 0; s <= on + 8 * d.size; s += 9) for (const v of [-w, w]) least = Math.min(least, this.deep(d.x + fx * s - fz * v, d.z + fz * s + fx * v));
    return least;
  }

  // ------------------------------------------------------------ one of them
  live(pod, d, dt) {
    const n = ACTS[d.act];
    if (n === 'swim') { this.swimming(pod, d, dt); return; }
    d.at += dt;
    if (n === 'settle' || n === 'sink') {                      // slowing to a stop, or getting under way
      const k = clamp(d.at / EASES, 0, 1), slow = n === 'settle' ? 1 - smooth(k) : smooth(k), s = SPEED * d.size * slow * dt;
      d.x -= Math.sin(d.yaw) * s; d.z -= Math.cos(d.yaw) * s; d.y = -UNDER * d.size * slow;
      if (d.at < EASES) return;
      if (n === 'settle') { this.do(d, 'rest'); d.y = 0; } else { this.swim(d, 'along'); d.y = -UNDER * d.size; d.tip = 0; d.gap = 0; d.blows = d.scared ? 0 : Math.max(d.blows, 1); }
      return;
    }
    const over = d.at - LONG[n];
    if (over < 0) return;
    if (n === 'rest') this.idle(pod, d);
    else if (!(n in END)) this.do(d, 'rest');                  // it has had its slap or its look
    else {
      const [on, up, tip] = END[n];
      d.x -= Math.sin(d.yaw) * on * d.size; d.z -= Math.cos(d.yaw) * on * d.size; d.y = up * d.size; d.tip = tip * RAD;
      if (n === 'dive' || n === 'deep') {
        this.swim(d, 'down'); d.next = this.rand() < BREACHES * (d.size < 0.9 ? 2 : 1) ? 'breach' : 'rise';
        if (d.leaps > 0) { d.next = 'breach'; d.air = this.between(12, 25); d.leaps--; return; }
        // all of them for about as long, and up again within a few breaths of one another
        if (this.t > pod.until) pod.until = this.t + (d.scared ? this.between(80, 140) : this.between(...DOWN));
        d.air = Math.max(pod.until - this.t, 20) + this.between(-5, 9); d.scared = false;
      } else if (n === 'rise') { this.swim(d, 'along'); d.blows = 3 + Math.floor(this.rand() * 4); d.gap = this.strokes(); }
      else if (n === 'breach') { this.swim(d, 'along'); d.leaps = this.rand() < AGAIN ? 1 : 0; d.blows = d.leaps ? 1 : 3; d.gap = 1; }
      else { this.swim(d, 'along'); d.blows--; d.gap = this.strokes(); }
    }
    d.at = Math.max(over, 0) % (ACTS[d.act] === 'swim' ? LONG.swim : 1);
  }

  do(d, act) { d.act = ACT[act]; d.at = 0; if (act !== 'swim' && act !== 'settle') d.y = d.tip = 0; }          // (each has its own height over the water in it; sink begins at the surface)
  swim(d, mood) { this.do(d, 'swim'); d.mood = mood; }
  /** How many strokes till the next breath: they come 20 to 30 s apart, and `breathe` takes 12 of those. */
  strokes() { return 2 + Math.floor(this.rand() * 3); }

  /** How deep it should swim, to come up as it means to; null if the sea isn't that deep here. */
  level(d) { const y = LEVEL[d.next] * d.size; return this.room(d, 40) > -y + 3 * d.size ? y : null; }

  swimming(pod, d, dt) {
    const S = d.size, climbs = d.mood === 'climb', V = SPEED * S;
    // their places among each other, kept by swimming a little faster or slower
    const s = this.along(pod, d), lead = pod.whales[0], lag = d === lead ? 0 : this.along(pod, lead) - lead.back - (s + d.back);
    const rate = climbs ? 1 : clamp((PACE / V) * (1 + lag / 90), 0.72, 1.4), step = dt * rate;
    this.steer(pod, d, step);
    const x0 = d.x, z0 = d.z;
    let y = d.y;
    if (climbs) {
      const was = d.climb; d.climb = Math.min(d.climb + step, CLIMB);
      const a = START[d.next][1] * RAD * smooth((was + d.climb) / 2 / CLIMB);
      y += Math.sin(a) * V * step + d.slip * (step / CLIMB); d.tip = START[d.next][1] * RAD * smooth(d.climb / CLIMB);
      d.x -= Math.sin(d.yaw) * Math.cos(a) * V * step; d.z -= Math.cos(d.yaw) * Math.cos(a) * V * step;
    } else {
      const deep = d.mood === 'down' ? d.want ?? -UNDER * S : -UNDER * S, off = deep - y, want = Math.abs(off) < 0.3 && Math.abs(d.tip) < 0.05 ? 0 : clamp((off * 0.11) / S, -0.55, 0.5);
      d.tip += clamp((want - d.tip) * 1.1, -0.22, 0.22) * step;
      y += Math.sin(d.tip) * V * step;
      if (Math.abs(off) < 0.35 && Math.abs(d.tip) < 0.06) { const k = 1 - Math.exp(-step * 0.9); y += (deep - y) * k; d.tip *= 1 - k; }
      d.x -= Math.sin(d.yaw) * Math.cos(d.tip) * V * step; d.z -= Math.cos(d.yaw) * Math.cos(d.tip) * V * step;
    }
    if (this.deep(d.x - Math.sin(d.yaw) * 9 * S, d.z - Math.cos(d.yaw) * 9 * S) < 5 * S) {          // nearly aground: no further, and round
      const w = turnTo(Math.atan2(d.x - this.seaward(d).x, d.z - this.seaward(d).z) - d.yaw); d.yaw = turnTo(d.yaw + clamp(w, -0.12, 0.12) * dt * 2); d.x += (x0 - d.x) * 0.7; d.z += (z0 - d.z) * 0.7;
    }
    d.y = y; d.air -= dt; d.wait -= dt;
    d.at += step;
    if (d.at < LONG.swim) return;
    d.at -= LONG.swim;
    this.stroke(pod, d);
  }

  /** How far along their way it is, m. */
  along(pod, d) {
    const W = pod.way, m = this.middle(d);
    for (; d.k < W.length - 1; d.k++) { const a = W[d.k - 1], b = W[d.k]; if ((m.x - b.x) * (b.x - a.x) + (m.z - b.z) * (b.z - a.z) < 0) break; }
    const a = W[d.k - 1], b = W[d.k];
    return (d.k - 1) * STEP + ((m.x - a.x) * (b.x - a.x) + (m.z - a.z) * (b.z - a.z)) / STEP;
  }

  /** Round toward where it's bound, in the middle of each stroke only: it goes straight on where one movement follows another. */
  steer(pod, d, step) {
    const W = pod.way, k = Math.min(d.k + 1, W.length - 1), a = W[k - 1], b = W[k], hx = (b.x - a.x) / STEP, hz = (b.z - a.z) / STEP, side = d.side + pod.sea * pod.out;
    const past = d.k >= W.length - 1 ? 200 : 0, to = pod.gone ? this.seaward(d) : { x: b.x + hx * (20 + past) - hz * side, z: b.z + hz * (20 + past) + hx * side };
    let off = turnTo(Math.atan2(d.x - to.x, d.z - to.z) + d.veer - d.yaw);
    d.bound = turnTo(d.yaw + off - d.veer);
    for (const o of pod.whales) if (o !== d) { const m = middle(o), e = far(m, d); if (e < 22) off += Math.sign(turnTo(d.yaw - Math.atan2(d.x - m.x, d.z - m.z)) || 1) * (22 - e) * 0.05; }          // not into one another
    const e = Math.sin((Math.PI * d.at) / LONG.swim) ** 2;
    d.yaw = turnTo(d.yaw + clamp(off * 0.35, -TURN, TURN) * e * step);
  }
  /** Straight out to sea. */
  seaward(d) { const I = this.island, g = 20, gx = I.inland(d.x + g, d.z) - I.inland(d.x - g, d.z), gz = I.inland(d.x, d.z + g) - I.inland(d.x, d.z - g), l = Math.hypot(gx, gz) || 1; return { x: d.x - (gx / l) * 200, z: d.z - (gz / l) * 200 }; }

  /** The end of a stroke: on, or into something else? */
  stroke(pod, d) {
    this.look(d);
    const S = d.size, done = pod.gone || d.k >= pod.way.length - 1;
    if (d.mood === 'climb') {
      const n = d.next;
      if (!this.clear(d, (WAY[n] * (1 - d.climb / CLIMB) + END[n][0]) * S, 12 - d.climb, n === 'breach' ? 60 : 32)) { d.mood = 'down'; d.wait = this.between(8, 16); return; }        // somebody has come: down again
      if (d.climb < CLIMB - 1e-6) return;
       d.had++; this.do(d, n); return;
    }
    if (d.mood === 'down') {
      d.want = this.level(d);
      if (done && d.had && d.air < 45 && this.now.every((p) => far(p, d) > 60)) { d.left = true; return; }         // gone, as whales go: under, and not seen again
      if (d.want === null) {                                   // too shallow here for that
        if (d.next === 'breach') { d.next = 'rise'; d.want = this.level(d); }
        if (d.want === null && d.air < 0 && Math.abs(d.y + UNDER * S) < 0.05 && this.clear(d, 34 * S, 6, 20)) { d.mood = 'along'; d.blows = 3; d.gap = 0; }
        return;
      }
      if (d.air > 0 || d.wait > 0) return;
      const n = d.next, on = (WAY[n] + END[n][0]) * S;
      if (Math.abs(d.tip) > 0.03 || Math.abs(d.y - d.want) > 0.8 * S) return;
      if (!this.clear(d, on, 14, n === 'breach' ? 85 : 38) || !this.apart(pod, d, on, n === 'breach' ? 30 : 12)) { d.wait = this.between(3, 9); if (n === 'breach' && this.rand() < 0.4) d.next = 'rise'; return; }
      if (this.room(d, on) < NEEDS[n] * S + 1.5) { d.next = 'rise'; return; }
      d.mood = 'climb'; d.climb = d.at; d.slip = START[n][0] * S - (d.y + GAIN[n] * S); return;
    }
    // near the surface, between two breaths
    if (Math.abs(d.y + UNDER * S) > 0.05 || Math.abs(d.tip) > 0.03) return;
    d.y = -UNDER * S; d.tip = 0;
    if (!d.scared && --d.gap > 0) return;
    if (pod.lull === 'to come' && d.k >= pod.near - 1 && !d.scared) { pod.lull = 'on'; pod.lullEnds = this.t + this.between(70, 170); }
    if (pod.lull === 'on' && !d.scared && this.t < pod.lullEnds - 25 && this.room(d, 14) > 8 * S && this.apart(pod, d, 12, 13)) { this.do(d, 'settle'); return; }
    if (d.scared || d.blows <= 0) for (const n of ['deep', 'dive']) if (this.room(d, END[n][0] * S + 20) > (NEEDS[n] + 8) * S) { this.do(d, n); for (const o of pod.whales) if (o !== d) o.blows = Math.min(o.blows, 1); return; }
    if (this.room(d, END.breathe[0] * S) > NEEDS.breathe * S && this.apart(pod, d, END.breathe[0] * S, 9) && (d.scared || this.clear(d, END.breathe[0] * S, 6, 16) || ++d.late > 3)) { d.late = 0; this.do(d, 'breathe'); }
  }

  /** Is there shallow water on its way? Then round it, on the side where that takes the least. */
  look(d) {
    const need = 17 * d.size, room = (a) => { let least = 99; for (const s of [18, 45, 75, 105]) least = Math.min(least, this.deep(d.x - Math.sin(a) * s, d.z - Math.cos(a) * s)); return least; };
    let best = 0, most = -1e9;
    for (const k of [0, 1, -1, 2, -2, 3, -3, 5, -5]) { const w = room(d.bound + k * 0.3); if (w >= need) { d.veer = k * 0.3; return; } if (w - Math.abs(k) > most) { most = w - Math.abs(k); best = k * 0.3; } }
    d.veer = best;
    if (most > need * 0.6) return;                             // hemmed in: to wherever it's deepest, all round
    for (let k = 0; k < 12; k++) { const a = k * 0.5236, w = room(a) - Math.abs(turnTo(a - d.yaw)); if (w > most) { most = w; d.veer = turnTo(a - d.bound); } }
  }

  /** Nobody of its own in the way, on the next so many m? */
  apart(pod, d, on, room) {
    const ahead = (q, m, s) => ({ x: m.x - Math.sin(q.yaw) * s, z: m.z - Math.cos(q.yaw) * s });
    return pod.whales.every((o) => {
      if (o === d || (ACTS[o.act] === 'swim' && o.mood === 'down' && Math.abs(o.y - d.y) > 9)) return true;
      const m = middle(o), goes = ACTS[o.act] === 'swim' || ACTS[o.act] in END ? Math.min(on, 34) : 0;
      return [0, 0.33, 0.67, 1].every((f) => far(ahead(d, d, on * f), ahead(o, m, goes * f)) > room * 0.5 * (d.size + o.size));
    });
  }

  /** At the end of each round of lying at the surface: what now? */
  idle(pod, d) {
    d.blows = Math.max(d.blows, 2);
    if (d.scared || pod.lull !== 'on' || this.t > pod.lullEnds) { this.do(d, 'sink'); return; }
    const m = middle(d), room = this.deep(m.x, m.z), quiet = this.now.some((p) => p.how !== 'engine' && far(p, m) < 170), r = this.rand(), busy = pod.whales.some((o) => o !== d && ['slap', 'lobtail', 'spyhop'].includes(ACTS[o.act]));
    const act = busy ? null : r < (quiet ? 0.34 : 0.14) ? 'spyhop' : r < (quiet ? 0.52 : 0.34) ? 'slap' : r < (quiet ? 0.62 : 0.46) ? 'lobtail' : null;
    this.do(d, act && room > NEEDS[act] * d.size && this.now.every((p) => far(p, m) > 13 * d.size) ? act : 'rest');
  }

  /** Those to be drawn: [{ id, whale, size, x, y, z, yaw, tip, act, at }]. t: the moment players are drawn at. */
  where(joined, t) {
    if (!joined) return this.pod ? this.pod.whales : [];
    const out = [];
    for (const [id, d] of this.tracks) { const s = sampled(d.track, t, SIZES[d.whale]); if (s) out.push({ id, whale: d.whale, size: SIZES[d.whale], ...s }); }
    return out;
  }

  // ------------------------------------------------------------ telling friends (net.js)
  /** Where all of them are and how far into what they're doing; nothing while there are none, but for once a second. */
  tell() {
    const r = (v) => Math.round(v * 1000) / 1000, now = this.clock();
    if (!this.pod) { if (now - this.toldAll < 1000) return undefined; this.toldAll = now; return []; }
    return this.pod.whales.map((d) => [d.whale, r(d.x), r(d.y), r(d.z), r(d.yaw), r(d.tip), d.act, r(d.at)]);
  }

  hear(t, that) {
    if (!Array.isArray(that)) return;
    const here = new Set();
    for (const one of that) {
      if (!Array.isArray(one)) continue;
      const [whale, x, y, z, yaw, tip, act, at] = one;
      if (!(whale in SIZES) || !ACTS[act] || ![x, y, z, yaw, tip, at].every(Number.isFinite)) continue;
      const id = `w${whale}`; here.add(id);
      let d = this.tracks.get(id);
      if (!d) this.tracks.set(id, (d = { whale, track: [] }));
      const T = d.track, last = T.at(-1);
      if (last && t <= last.t) continue;
      if (last && t - last.t > 5) T.length = 0;
      T.push({ t, x, y, z, yaw, tip, act, at });
      if (T.length > 40) T.shift();
    }
    for (const id of this.tracks.keys()) if (!here.has(id)) this.tracks.delete(id);
  }

  // ------------------------------------------------------------ as one of the parts the host decides about (main.js)
  answer() {}                           // nobody can ask anything of them
  apply() {}
  save() { return null; }               // they come and go
  load() {}
  snapshot() { return null; }           // where they are comes 15 times a second anyway
  restore() { this.pod = null; this.tracks.clear(); }
}

/** Where one was at t, by what was told of it. Between two moments of the same movement, in between; where another has begun meanwhile, that began just when it did:
 *  it isn't to be seen sliding from where the one started to where the other does. */
export function sampled(track, t, size) {
  if (!track.length) return null;
  let i = track.length - 1;
  while (i > 0 && track[i - 1].t > t) i--;
  const b = track[i], a = track[i - 1], n = ACTS[b.act];
  const on = (s, dt) => (ACTS[s.act] === 'swim' ? { ...s, x: s.x - Math.sin(s.yaw) * Math.cos(s.tip) * PACE * dt, y: s.y + Math.sin(s.tip) * PACE * dt, z: s.z - Math.cos(s.yaw) * Math.cos(s.tip) * PACE * dt, at: Math.max(s.at + (dt * PACE) / (SPEED * size), 0) % LONG.swim } : { ...s, at: Math.max(s.at + dt, 0) });
  if (!a || t >= b.t) return on(b, clamp(t - b.t, 0, 0.3));
  if (t <= a.t) return a;
  const same = a.act === b.act && (n === 'swim' ? true : b.at >= a.at);
  if (!same) return t < b.t - b.at ? on(a, t - a.t) : on(b, t - b.t);
  const k = (t - a.t) / (b.t - a.t), mix = (p, q) => p + (q - p) * k, long = n === 'swim' && b.at < a.at ? LONG.swim : 0;
  return { x: mix(a.x, b.x), y: mix(a.y, b.y), z: mix(a.z, b.z), yaw: a.yaw + turnTo(b.yaw - a.yaw) * k, tip: mix(a.tip, b.tip), act: b.act, at: mix(a.at, b.at + long) % (long || 1e9) };
}
