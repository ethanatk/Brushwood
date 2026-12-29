// The orcas: a family of five Bigg's orcas that passes by, on about one day in five, and never on a day when the humpbacks do. They keep nearer the shore than those.
//
// The old mother leads. The others have their places beside and behind her, and hold them by swimming a little faster or slower. She says when: some breaths 14 to 24 s apart, each
// of them a little after hers and never all at once; then down, for a minute or so, and up again further along. Halfway they may draw together into a line and lie side by side at
// the surface; one looks about, one slaps its tail. The half-grown one likes to linger, and comes leaping after the rest. Very rarely one breaches.
//
// They hunt nothing here, and harm nobody. From people they keep clear as the humpbacks do, whose way past the coast and wariness this borrows (humpbacks.js).
// What seals, sea lions and sea otters make of them is told in dread.js.
//
// The host moves them. As with the humpbacks each is always in one of its movements (assets/models/orca.json), and in those that carry it along by themselves (x, z) is where that
// began. `at` is how far into the movement it is, in the movement's own seconds: a small one's go by faster than a big one's (rate).
import { Humpbacks } from './humpbacks.js';

const RAD = Math.PI / 180;
/** As orca.json has them (tools/checkOrcas.mjs compares): who they are, their sizes, their places; and how each movement starts and ends, for one of size 1. */
export const FAMILY = ['mother', 'bull', 'daughter', 'young', 'calf'], SIZES = [1.02, 1.17, 0.95, 0.72, 0.42];
export const LONG = { swim: 2, rest: 12, breathe: 8, pop: 8, dive: 8, rise: 8, rush: 4, porpoise: 2.7, slow: 4, spyhop: 13, lobtail: 12.5, breach: 12 };
export const NEEDS = { rest: 2.6, breathe: 4, pop: 4, dive: 7.4, rise: 6.5, rush: 4.1, porpoise: 4.1, slow: 4.1, spyhop: 5.1, lobtail: 3, breach: 14.9 };       // m of water
export const START = { breathe: [-2.2, 0], pop: [-2.2, 0], dive: [-2.2, 0], rush: [-2.2, 0], rise: [-4.011, 34], breach: [-12.125, 40] };           // [up m, tipped up °]
export const END = { breathe: [15.285, -2.2, 0], pop: [14.784, -2.2, 0], dive: [13.979, -4.69, -42], rise: [14.558, -2.2, 0], rush: [15.6, 0, 0], slow: [15.6, -2.2, 0], spyhop: [1, 0, 0], lobtail: [1, 0, 0], breach: [27.885, -2.2, 0] };     // [on m, up m, tipped up °]
export const BLOWS = { rest: 1.5, breathe: 2.02, pop: 1.42, dive: 1.85, rise: 2.32, porpoise: 0.6 };        // when in each it breathes out
export const SPEED = 2, UNDER = 2.2, LEAPS = 5.8;                       // m/s and m under, of `swim`; m/s of `porpoise`
export const PLACES = { mother: [0, 0, 0, 0.5], bull: [17, 8, 3.4, 1.5], daughter: [5.5, 3, 0.9, 0.6], young: [-5, 6, 2.1, 1], calf: [7.9, 3.6, 1.5, 0.5] };           // (the calf a little wider of its mother than in orca.json, for the room to swerve) m to the right of the mother (on the side of the open sea) and behind her; s after her that it breathes, and how much that varies
const LINE = { mother: [0, 0, 0, 0], bull: [10.4, 0.2, 0.4, 0.5], daughter: [4, 0.5, 0.8, 0.5], young: [-3.8, 0.8, 1.3, 0.5], calf: [6.4, 0.9, 1.6, 0.5] };        // (a little wider than in orca.json: they swim into it by themselves)
export const EASES = 4;                 // to a stop at the surface (`settle`) and under way again (`sink`): twice a stroke, so that it begins and ends with one

export const ACTS = ['swim', 'rest', 'breathe', 'pop', 'dive', 'rise', 'rush', 'porpoise', 'slow', 'spyhop', 'lobtail', 'breach', 'settle', 'sink'];
export const ACT = Object.fromEntries(ACTS.map((n, k) => [n, k]));
const LOOPS = new Set(['swim', 'rest', 'porpoise']), FALLS = new Set(['rest', 'rush', 'porpoise', 'slow', 'spyhop', 'lobtail', 'breach', 'settle', 'sink']);

const PACE = 2, DRIFT = 0.45;           // m/s along their way; and lying at the surface
const KIND = {
  days: 0.3, salt: 1907,                // (of the days without humpbacks: about one in five of all)
  hours: [5.5, 17], off: [95, 380], like: [170, 140], deep: 15, fair: 14, least: 10, back: 560, on: 800,
  keeps: { still: 9, swim: 12, walk: 24, run: 42, engine: 75 },          // m: nearer than that and they go
};
const DOWN = [45, 95];                  // s under water between their rounds of breathing (in life mostly 4 to 5 minutes)
const MOTOR = 120;                      // m: they don't come up that near a boat under way
const BREACHES = 0.09;                  // how often one of them comes up from a long dive in a breach
const LULL = 0.65, LINGERS = 0.6;       // how often they stop for a while; and how often the half-grown one stays on after that
const TURN = 0.05, SWERVE = 0.17;       // rad/s at the most, of the mother and of the rest

const clamp = (v, a, b) => Math.min(Math.max(v, a), b), smooth = (t) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };
const turnTo = (a) => Math.atan2(Math.sin(a), Math.cos(a)), far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/** How fast a movement goes by for one of that size: so that all of them keep pace, or, where something falls, as fast as that size falls. */
export const rate = (act, size) => (FALLS.has(act) ? 1 / Math.sqrt(size) : PACE / (SPEED * size));
/** How fast it gets along in one of those that don't carry it along by themselves, m/s. */
const goes = (act, size) => (act === 'swim' ? PACE : act === 'porpoise' ? LEAPS * Math.sqrt(size) : act === 'rest' ? DRIFT : 0);

/** From swimming level to pointing up so far as `rise` or `breach` begins: over CLIMB of its seconds, by which it has gained (GAIN) m and got (WAY) m on. */
const CLIMB = 4, GAIN = {}, WAY = {};
for (const n of ['rise', 'breach']) { let y = 0, x = 0; for (let k = 0; k < 400; k++) { const a = START[n][1] * RAD * smooth((k + 0.5) / 400); y += Math.sin(a) * SPEED * CLIMB / 400; x += Math.cos(a) * SPEED * CLIMB / 400; } GAIN[n] = y; WAY[n] = x; }
/** How deep it swims before that, for one of size 1. */
export const LEVEL = { rise: START.rise[0] - GAIN.rise, breach: START.breach[0] - GAIN.breach };

/** Where its middle is, roughly, whatever it's at: { x, z }. */
export function middle(d) {
  const n = ACTS[d.act], on = n in END ? END[n][0] * d.size * clamp(d.at / LONG[n], 0, 1) : 0;
  return { x: d.x - Math.sin(d.yaw) * on, z: d.z - Math.cos(d.yaw) * on };
}
/** Is any of it at the surface, or about to be? */
export const showing = (d) => (ACTS[d.act] === 'swim' ? d.y > -2.5 * d.size : true);

export class Orcas extends Humpbacks {
  constructor(all) { super(all); this.kind = KIND; }
  middle(d) { return middle(d); }
  showing(d) { return showing(d); }

  /** They come, by way of `at`. soon: they're nearly there already. Returns whether they do. */
  begin(at, soon = false, side = undefined) {
    const plan = this.plan(at, side);
    if (!plan) return false;
    const k0 = soon ? Math.max(plan.near - 2, 0) : 0, a = plan.way[k0], b = plan.way[k0 + 1], yaw = Math.atan2(a.x - b.x, a.z - b.z);
    const pod = { ...plan, whales: [], phase: 'down', until: this.t + this.between(3, 7), next: 0, left: 0, form: PLACES, lull: !this.rough() && (soon || this.rand() < LULL) ? 'to come' : 'over', lullEnds: 0, out: 0, met: 0, gone: false, from: this.t, wild: null };
    FAMILY.forEach((name, whale) => {
      const size = SIZES[whale], [right, behind] = PLACES[name], u = right * plan.sea;
      pod.whales.push({ id: `o${whale}`, name, whale, size, x: a.x + Math.cos(yaw) * u + Math.sin(yaw) * behind, z: a.z - Math.sin(yaw) * u + Math.cos(yaw) * behind, y: LEVEL.rise * size, yaw, tip: 0, act: ACT.swim, at: this.rand() * 1.9, k: k0 + 1, mood: 'down', next: 'rise', what: null, due: 0, wait: 0, late: 0, scared: false, climb: 0, slip: 0, veer: 0, bound: yaw, linger: 0 });
    });
    this.pod = pod; this.came = this.day();
    return true;
  }

  /** For trying them out: have one of them breach, as soon as it can. False if there are none. */
  leap() {
    const pod = this.pod;
    if (!pod) return false;
    pod.wild = this.rand() < 0.5 ? 'daughter' : 'young'; pod.left = 0; pod.next = 0;
    if (pod.lull !== 'over') { pod.lull = 'over'; pod.form = PLACES; }
    if (pod.phase === 'down') pod.until = Math.min(pod.until, this.t + 12);
    return true;
  }

  // ------------------------------------------------------------ what they do together
  /** All of them are to do it, each in its own time after the mother: so that they breathe out so long after her, whatever their size. */
  all(pod, what) {
    for (const d of pod.whales) {
      if (ACTS[d.act] !== 'swim' || (d.mood !== 'down') !== (what !== 'rise')) continue;         // (staying on, or on its way after them: it does as they do once it can, stroke())
      const [, , late, vary] = pod.form[d.name], act = what === 'breathe' && d.name === 'calf' ? 'pop' : what, lead = act in BLOWS ? (BLOWS[act] + (act === 'rise' ? CLIMB : 0)) * d.size : 0;
      d.what = act; d.late = 0; d.due = this.t + 3 + late + this.rand() * vary - lead;
    }
  }

  lead(pod) {
    const t = this.t, W = pod.whales, mother = W[0]; if (!mother) return;
    const scared = mother.scared, done = pod.gone || mother.k >= pod.way.length - 1;
    if (pod.phase === 'down') {
      if (done && t > pod.sank + 16 && (this.now.every((p) => W.every((d) => far(p, d) > 45)) || t > pod.until + 90)) { for (const d of W) d.left = true; return; }          // gone, as whales go: under, and not seen again
      if (t < pod.until || mother.mood !== 'down' || (W.some((d) => d.mood !== 'down' || ACTS[d.act] !== 'swim') && t < pod.until + 25)) return;
      for (const d of W) d.next = 'rise';
      const wild = pod.wild ? W.find((d) => d.name === pod.wild) : this.rand() < BREACHES ? W[[1, 2, 3, 3][Math.floor(this.rand() * 4)]] : null;
      if (wild && wild.mood === 'down' && ACTS[wild.act] === 'swim' && this.room(wild, 45 * wild.size) > (-LEVEL.breach + 2.5) * wild.size) { wild.next = 'breach'; pod.wild = null; }
      this.all(pod, 'rise'); if (wild?.next === 'breach') { wild.what = 'breach'; wild.due = t + this.between(8, 16); }
      pod.phase = 'along'; pod.left = 3 + Math.floor(this.rand() * 3); pod.next = t + 9 + this.between(14, 20);
      return;
    }
    if (pod.phase === 'line') {
      if (pod.lull === 'on' && t > pod.lullEnds) pod.lull = 'over';
      if (pod.lull === 'on' || t < pod.lined + 6 || W.some((d) => d.what === 'settle' || (ACTS[d.act] !== 'swim' && d.linger < 2))) return;
      pod.phase = 'along'; pod.form = PLACES; pod.waits = 5; pod.left = 2; pod.next = t + 7; return;
    }
    if (pod.lull === 'forming') {                              // drawing together
      const off = W.slice(1).map((d) => this.off(pod, d)), here = off.every((o) => Math.hypot(o.on, o.over) < 1.3 && Math.abs(o.yaw) < 0.12);
      if (scared) { pod.lull = 'over'; pod.form = PLACES; }
      else if ((here || t > pod.formBy) && !W.some((d) => d.what || ACTS[d.act] !== 'swim' || this.room(d, 14) < 4.2 * d.size) && off.every((o) => o.free)) { this.all(pod, 'settle'); pod.phase = 'line'; pod.lined = t; pod.lull = 'on'; pod.lullEnds = t + this.between(60, 140); return; }
      else if (t > pod.formBy + 40) { pod.lull = 'over'; pod.form = PLACES; }
    }
    if ((!scared && t < pod.next) || W.some((d) => d.what)) return;
    if (!scared && !done && pod.left > 0) { pod.left--; this.all(pod, 'breathe'); pod.next = t + this.between(14, 24); return; }
    if (!scared && pod.lull === 'to come' && mother.k >= pod.near - 1 && !done) { pod.lull = 'forming'; pod.form = LINE; pod.formBy = t + 34; this.all(pod, 'breathe'); pod.next = t + this.between(16, 22); pod.left = 2; return; }
    if (pod.lull === 'forming') { this.all(pod, 'breathe'); pod.next = t + this.between(16, 22); return; }
    if (!scared && !done && pod.waits > 0 && W.some((d) => d !== mother && this.off(pod, d).on > 24)) { pod.waits--; this.all(pod, 'breathe'); pod.next = t + this.between(14, 20); return; }          // somebody's still behind
    if (W.every((d) => this.room(d, 40) > (-LEVEL.rise + 3.4) * d.size)) {
      this.all(pod, 'dive'); pod.phase = 'down'; pod.sank = t; pod.until = t + 14 + (pod.wild ? 8 : scared ? this.between(60, 110) : this.between(...DOWN));
      if (scared) for (const d of W) d.due = t + this.rand() * 1.5;
      return;
    }
    pod.next = t + 14; if (scared) { for (const d of W) d.scared = false; } else pod.left = 1;       // too shallow here to go down: on, just under the surface
  }

  flee(pod) {
    for (const d of pod.whales) { d.scared = true; d.linger = 0; if (d.what && d.what !== 'dive' && d.mood === 'along') d.what = null; }
    if (pod.lull !== 'over') { pod.lull = 'over'; pod.form = PLACES; }
    if (this.t - (pod.fled ?? -99) < 20) return;
    pod.fled = this.t; pod.met++;
    pod.out = Math.min(pod.out + 60, 240);                     // further out from now on
    if (pod.met >= 4) pod.gone = true;                         // enough of this
  }

  /** How far from its place it is, beside the old mother, or the calf beside its own: { on, over: m ahead and to the right that it should go, yaw: how far it's turned from her, free: is no other too near? }. */
  off(pod, d) {
    const o = pod.whales[d.name === 'calf' ? 2 : 0], m = middle(o), at = middle(d), [r0, b0] = pod.form[o.name], [r1, b1] = pod.form[d.name], u = (r1 - r0) * pod.sea, behind = b1 - b0, fx = -Math.sin(o.yaw), fz = -Math.cos(o.yaw), dx = m.x - at.x, dz = m.z - at.z;
    return { on: dx * fx + dz * fz - behind, over: dx * -fz + dz * fx + u, yaw: turnTo(d.yaw - o.yaw), free: pod.whales.every((q) => q === d || far(middle(q), at) > 1.15 * (q.size + d.size)) };
  }

  /** Is nobody where it would come up, going on for `on` m from here in the next `secs`? */
  clear(d, on, secs, room) {
    const fx = -Math.sin(d.yaw), fz = -Math.cos(d.yaw), long = this.t - (this.pod?.until ?? 0) > 60;
    return this.now.every((p) => {
      if (p.how === 'engine' && d.mood !== 'along' && !long && far(p, d) < MOTOR) return false;              // not with a motor running that near, while its breath lasts
      for (const s of [0, secs]) { const px = p.x + p.vx * s - d.x, pz = p.z + p.vz * s - d.z, u = clamp(px * fx + pz * fz, 0, on); if (Math.hypot(px - fx * u, pz - fz * u) < room) return false; }
      return true;
    });
  }

  // ------------------------------------------------------------ one of them
  live(pod, d, dt) {
    const n = ACTS[d.act], S = d.size;
    if (n === 'swim') { this.swimming(pod, d, dt); return; }
    d.at += dt * rate(n, S);
    if (n === 'settle' || n === 'sink') {
      const k = clamp(d.at / EASES, 0, 1), slow = n === 'settle' ? 1 - smooth(k) : smooth(k), v = (DRIFT + (PACE - DRIFT) * slow) * dt;
      d.x -= Math.sin(d.yaw) * v; d.z -= Math.cos(d.yaw) * v; d.y = -UNDER * S * slow;
      if (d.at < EASES) return;
      const over = d.at - EASES;
      if (n === 'settle') this.do(d, 'rest'); else this.along_(d);
      d.at = over; return;
    }
    if (n === 'rest') {                                        // drifting, and keeping their line
      const o = d === pod.whales[0] || d.linger > 1 ? null : this.off(pod, d), on = (DRIFT + (o ? clamp(o.on * 0.04, -0.2, 0.2) : 0)) * dt, over = o ? clamp(o.over * 0.04, -0.12, 0.12) * dt : 0;
      d.x += -Math.sin(d.yaw) * on + Math.cos(d.yaw) * over; d.z += -Math.cos(d.yaw) * on - Math.sin(d.yaw) * over;
      if (o) d.yaw = turnTo(d.yaw - clamp(o.yaw, -0.2, 0.2) * 0.08 * dt);
    } else if (n === 'porpoise') { const v = LEAPS * Math.sqrt(S) * dt; d.x -= Math.sin(d.yaw) * v; d.z -= Math.cos(d.yaw) * v; if (d.at < 0.4 || d.at > 1.6) { const o = this.off(pod, d); d.yaw = turnTo(d.yaw + clamp(-o.yaw - Math.atan2(o.over, Math.max(o.on, 8)), -0.3, 0.3) * dt); } }          // (round only while it's in the water)
    const over = d.at - LONG[n];
    if (over < 0) return;
    if (n in END) { const [on, up, tip] = END[n]; d.x -= Math.sin(d.yaw) * on * S; d.z -= Math.cos(d.yaw) * on * S; d.y = up * S; d.tip = tip * RAD; }
    if (n === 'rest') this.idle(pod, d);
    else if (n === 'spyhop' || n === 'lobtail') this.do(d, 'rest');
    else if (n === 'rush') this.do(d, 'porpoise');
    else if (n === 'porpoise') { const o = this.off(pod, d); this.do(d, o.on > 11 * S + 7 && !d.scared && ACTS[pod.whales[0].act] !== 'dive' && this.ahead(d, 34 * S) ? 'porpoise' : 'slow'); }
    else if (n === 'dive') { d.act = ACT.swim; d.mood = 'down'; d.next = 'rise'; }
    else { if (n === 'rise' || n === 'breach') d.scared = false; this.along_(d); }
    d.at = over % (LONG[ACTS[d.act]] ?? 1);
  }

  do(d, act) { d.act = ACT[act]; d.at = 0; if (act !== 'swim' && act !== 'settle') d.y = d.tip = 0; }          // (each has its own height over the water in it; sink begins at the surface)
  /** Swimming just under the surface, between two breaths. */
  along_(d) { d.act = ACT.swim; d.at = 0; d.mood = 'along'; d.y = -UNDER * d.size; d.tip = 0; d.linger = 0; }

  /** Is the way clear for it, and deep enough, straight on for so many m? */
  ahead(d, on) { return this.room(d, on) > 5 * d.size && this.clear(d, on, 5, 22); }

  swimming(pod, d, dt) {
    const S = d.size, first = d === pod.whales[0], climbs = d.mood === 'climb', V = SPEED * S, off = first ? null : this.off(pod, d);
    if (first) this.along(pod, d); else d.k = pod.whales[0].k;
    const step = dt * rate('swim', S) * (first || climbs ? 1 : 1 + clamp(off.on * 0.06, -0.3, 0.45));
    if (!climbs) this.steer(pod, d, dt, off);
    const x0 = d.x, z0 = d.z; let y = d.y;
    if (climbs) {
      const was = d.climb; d.climb = Math.min(d.climb + step, CLIMB);
      const a = START[d.next][1] * RAD * smooth((was + d.climb) / 2 / CLIMB);
      y += Math.sin(a) * V * step + d.slip * (step / CLIMB); d.tip = START[d.next][1] * RAD * smooth(d.climb / CLIMB);
      d.x -= Math.sin(d.yaw) * Math.cos(a) * V * step; d.z -= Math.cos(d.yaw) * Math.cos(a) * V * step;
    } else {
      const deep = d.mood === 'down' ? (d.want ??= this.level(d)) : -UNDER * S, left = deep - y, want = Math.abs(left) < 0.2 * S && Math.abs(d.tip) < 0.05 ? 0 : clamp((left * 0.2) / S, -0.6, 0.55);
      d.tip += clamp((want - d.tip) * 1.6, -0.42, 0.42) * step;
      y += Math.sin(d.tip) * V * step;
      if (Math.abs(left) < 0.3 * S && Math.abs(d.tip) < 0.08) { const k = 1 - Math.exp(-step * 1.4); y += (deep - y) * k; d.tip *= 1 - k; }
      d.x -= Math.sin(d.yaw) * Math.cos(d.tip) * V * step; d.z -= Math.cos(d.yaw) * Math.cos(d.tip) * V * step;
      if (this.deep(d.x - Math.sin(d.yaw) * 7 * S, d.z - Math.cos(d.yaw) * 7 * S) < 4 * S) {          // nearly aground: no further, and round
        const s = this.seaward(d), w = turnTo(Math.atan2(d.x - s.x, d.z - s.z) - d.yaw); d.yaw = turnTo(d.yaw + clamp(w, -0.2, 0.2) * dt * 2); d.x += (x0 - d.x) * 0.7; d.z += (z0 - d.z) * 0.7;
      }
    }
    d.y = y; d.wait -= dt; d.at += step;
    if (d.at < LONG.swim) return;
    d.at -= LONG.swim;
    this.stroke(pod, d);
  }

  /** How deep it swims while it's down: as deep as it means to come up from, or nearer the surface where the sea isn't that deep. */
  level(d) { const y = LEVEL[d.next] * d.size, room = this.room(d, 24); return Math.max(y, -Math.max(room - 2.4 * d.size, UNDER * d.size)); }

  /** The mother keeps to the way; the rest to her. In the middle of each stroke only: straight on where one movement follows another. */
  steer(pod, d, dt, off) {
    let turn, most = SWERVE;
    if (!off) {
      const W = pod.way, k = Math.min(d.k + 1, W.length - 1), a = W[k - 1], b = W[k], long = Math.hypot(b.x - a.x, b.z - a.z) || 1, hx = (b.x - a.x) / long, hz = (b.z - a.z) / long, side = pod.sea * pod.out, past = d.k >= W.length - 1 ? 200 : 0;
      const to = pod.gone ? this.seaward(d) : { x: b.x + hx * (20 + past) - hz * side, z: b.z + hz * (20 + past) + hx * side };
      d.bound = Math.atan2(d.x - to.x, d.z - to.z); turn = turnTo(d.bound + d.veer - d.yaw) * 0.3; most = TURN * (d.scared || pod.gone || d.veer ? 1.8 : 1);
    } else if (d.name === 'calf') { turn = turnTo(-off.yaw - clamp(off.over * 0.14, -0.35, 0.35)) * 1.3; most = 0.25; }          // (close by its mother: quick to turn with her)
    else turn = turnTo(-off.yaw - clamp(off.over * 0.055, -0.34, 0.34)) * 0.6;
    for (const o of pod.whales) if (o !== d) { const m = middle(o), e = far(m, d), near = (o.name === 'calf' && d.name === 'daughter' ? 0 : d.name === 'calf' && o.name === 'daughter' ? 1.2 : 1.9) * (o.size + d.size); if (e < near && Math.abs(o.y - d.y) < 3) turn += (Math.sign(turnTo(d.yaw - Math.atan2(d.x - m.x, d.z - m.z))) || 1) * (near - e) * 0.08; }          // not into one another
    d.yaw = turnTo(d.yaw + clamp(turn, -most, most) * 1.6 * Math.sin((Math.PI * d.at) / LONG.swim) ** 2 * dt);
  }

  /** The end of a stroke: on, or into something else? */
  stroke(pod, d) {
    const S = d.size, first = d === pod.whales[0];
    if (first) this.look(d);
    if (d.mood === 'climb') {
      const n = d.next;
      if (!this.clear(d, (WAY[n] * (1 - d.climb / CLIMB) + END[n][0]) * S, 8, n === 'breach' ? 45 : 24)) { d.mood = 'down'; d.wait = this.between(5, 11); return; }        // somebody has come: down again
      if (d.climb >= CLIMB - 1e-6) { this.do(d, n); d.what = null; }
      return;
    }
    if (d.mood === 'down') {
      if (!d.what && pod.phase !== 'down') { d.what = d.next = 'rise'; d.due = this.t + this.between(2, 6); }         // the others have gone up without it
      if (d.what !== 'rise' && d.what !== 'breach') { if (!first || this.rand() < 0.3) d.want = this.level(d); return; }
      const n = d.next; d.want = LEVEL[n] * S;
      const on = (WAY[n] + END[n][0]) * S;
      if (this.room(d, on) < NEEDS[n] * S + 0.8) {             // too shallow here for that
        if (n === 'breach') { d.next = d.what = 'rise'; return; }
        d.want = -UNDER * S; if (Math.abs(d.y - d.want) < 0.05 && Math.abs(d.tip) < 0.03 && this.clear(d, 16 * S, 6, 16)) { d.mood = 'along'; d.what = d.name === 'calf' ? 'pop' : 'breathe'; } return;
      }
      if (this.t < d.due || d.wait > 0 || Math.abs(d.tip) > 0.03 || Math.abs(d.y - d.want) > 0.6 * S) return;
      if (!this.clear(d, on, 10, n === 'breach' ? 60 : 30) || (n === 'breach' && !this.apart(pod, d, on))) { d.wait = this.between(3, 7); if (n === 'breach' && this.rand() < 0.4) d.next = d.what = 'rise'; return; }
      d.mood = 'climb'; d.climb = d.at; d.slip = START[n][0] * S - (d.y + GAIN[n] * S); return;
    }
    // near the surface, between two breaths
    if (Math.abs(d.y + UNDER * S) > 0.04 || Math.abs(d.tip) > 0.03) return;
    d.y = -UNDER * S; d.tip = 0;
    if (!first && d.name !== 'calf' && !d.scared && !['settle', 'dive'].includes(d.what) && pod.form === PLACES && ACTS[pod.whales[0].act] !== 'dive' && pod.whales[0].mood !== 'down' && this.off(pod, d).on > 17 * S + 9 && this.ahead(d, 60 * S)) { d.what = null; this.do(d, 'rush'); return; }
    if (!d.what && pod.phase === 'down') { d.what = 'dive'; d.due = this.t; }                  // the others have gone down without it
    if (!d.what || this.t < d.due) return;
    const n = d.what;
    if (n === 'dive') { if (this.room(d, 26 * S) > (NEEDS.dive + 1.5) * S) { d.what = null; d.want = null; this.do(d, 'dive'); } else { d.what = null; d.mood = 'down'; d.next = 'rise'; d.want = this.level(d); } return; }
    if (n === 'settle') { d.what = null; this.do(d, 'settle'); return; }
    if (n === 'rise' || n === 'breach') { d.what = n === 'rise' ? 'breathe' : null; return; }
    const o = first ? null : this.off(pod, d), then = o ? o.over + Math.sin(o.yaw) * END[n][0] * S : 0;          // (it goes straight on meanwhile: not past its place and into the next one's)
    if (o && d.late < 8 && Math.abs(then) > 1.2 && Math.abs(then) > Math.abs(o.over)) { d.late++; return; }
    if (this.room(d, END[n][0] * S) > NEEDS[n] * S && (this.clear(d, END[n][0] * S, 6, 12) || ++d.late > 5)) { d.what = null; this.do(d, n); } else if (++d.late > 14) d.what = null;
  }

  /** Is there shallow water on their way? Then round it, on the side where that takes the least. */
  look(d) {
    const need = 13, room = (a) => { let least = 99; for (const s of [12, 30, 50, 75, 105]) for (const w of [-8, 0, 9, 19]) least = Math.min(least, this.deep(d.x - Math.sin(a) * s + Math.cos(a) * w * -this.pod.sea, d.z - Math.cos(a) * s - Math.sin(a) * w * -this.pod.sea)); return least; };
    let best = 0, most = -1e9;
    for (const k of [0, 1, -1, 2, -2, 3, -3, 5, -5, 7, -7]) { const w = room(d.bound + k * 0.25); if (w >= need) { d.veer = k * 0.25; return; } if (w - Math.abs(k) * 0.5 > most) { most = w - Math.abs(k) * 0.5; best = k * 0.25; } }
    d.veer = best;
  }

  /** None of the others where it would come down? */
  apart(pod, d, on) {
    const fx = -Math.sin(d.yaw), fz = -Math.cos(d.yaw);
    return pod.whales.every((o) => {
      if (o === d) return true;
      const m = middle(o), px = m.x - d.x - Math.sin(o.yaw) * 14, pz = m.z - d.z - Math.cos(o.yaw) * 14;
      return Math.abs(px * -fz + pz * fx) > 2.2 * (o.size + d.size) || px * fx + pz * fz > on + 8 || px * fx + pz * fz < -6;
    });
  }

  /** At the end of each round of lying at the surface: what now? */
  idle(pod, d) {
    const over = pod.lull !== 'on';
    if (over && !d.scared && d.name === 'young' && d.linger === 0 && this.rand() < LINGERS) d.linger = 2 + Math.floor(this.rand() * 2);          // it stays a round or two longer
    else if (d.linger > 1) d.linger--;
    if (d.scared || (over && d.linger < 2)) { this.do(d, 'sink'); return; }
    const m = middle(d), room = this.deep(m.x, m.z), quiet = this.now.some((p) => p.how !== 'engine' && far(p, m) < 170), r = this.rand(), busy = pod.whales.some((o) => o !== d && ['lobtail', 'spyhop'].includes(ACTS[o.act]));
    const act = busy ? null : d.name === 'calf' ? (r < 0.12 ? 'spyhop' : null) : r < (quiet ? 0.26 : 0.12) ? 'spyhop' : r < (d.name === 'young' ? 0.62 : 0.34) ? 'lobtail' : null;
    this.do(d, act && room > NEEDS[act] * d.size && this.now.every((p) => far(p, m) > 9) ? act : 'rest');
  }

  where(joined, t) {
    if (!joined) return this.pod ? this.pod.whales : [];
    const out = [];
    for (const [id, d] of this.tracks) { const s = sampled(d.track, t, SIZES[d.whale]); if (s) out.push({ id, name: FAMILY[d.whale], whale: d.whale, size: SIZES[d.whale], ...s }); }
    return out;
  }

  hear(t, that) {
    if (!Array.isArray(that)) return;
    const here = new Set();
    for (const one of that) {
      if (!Array.isArray(one)) continue;
      const [whale, x, y, z, yaw, tip, act, at] = one;
      if (!(whale in SIZES) || !ACTS[act] || ![x, y, z, yaw, tip, at].every(Number.isFinite)) continue;
      const id = `o${whale}`; here.add(id);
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
}

/** Where one was at t, by what was told of it (as humpbacks.js does it: where another movement has begun meanwhile, that began just when it did). */
export function sampled(track, t, size) {
  if (!track.length) return null;
  let i = track.length - 1;
  while (i > 0 && track[i - 1].t > t) i--;
  const b = track[i], a = track[i - 1], n = ACTS[b.act];
  const on = (s, dt) => { const m = ACTS[s.act], v = goes(m, size) * dt, at = s.at + dt * rate(m, size); return { ...s, x: s.x - Math.sin(s.yaw) * Math.cos(s.tip) * v, y: s.y + Math.sin(s.tip) * v, z: s.z - Math.cos(s.yaw) * Math.cos(s.tip) * v, at: LOOPS.has(m) ? ((at % LONG[m]) + LONG[m]) % LONG[m] : Math.max(at, 0) }; };
  if (!a || t >= b.t) return on(b, clamp(t - b.t, 0, 0.3));
  if (t <= a.t) return a;
  const same = a.act === b.act && (LOOPS.has(n) || b.at >= a.at);
  if (!same) return t < b.t - b.at / rate(n, size) ? on(a, t - a.t) : on(b, t - b.t);
  const k = (t - a.t) / (b.t - a.t), mix = (p, q) => p + (q - p) * k, long = LOOPS.has(n) && b.at < a.at ? LONG[n] : 0;
  return { x: mix(a.x, b.x), y: mix(a.y, b.y), z: mix(a.z, b.z), yaw: a.yaw + turnTo(b.yaw - a.yaw) * k, tip: mix(a.tip, b.tip), act: b.act, at: mix(a.at, b.at + long) % (long || 1e9) };
}
