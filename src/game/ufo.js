// Something in the night sky. Very seldom, on a clear night, a light too quick for a star crosses over the island, or
// stops dead and darts off another way: a few seconds, for whoever happens to be looking up. And on the rarest of nights
// it stops, comes down over a meadow where Bigfoot has strayed into the open, and takes him.
//
// Only dark, clear hours count toward its next visit, so with the clock stopped by day it never comes. Between visits
// there is nothing here but two saved numbers.
//
// The host's game decides when, where and how it flies. Everyone is told once, and flies it along for themselves:
//   events   { t: 'stir', take }           it'll be here soon: have it ready to draw
//            { t: 'fly', way, stay, fin, fout }   where it goes (below); stay: it waits at the end of it; s its light takes to come up, and to go
//            { t: 'beam', at }             the beam comes on over at ([x, y, z], on the ground); null: goes off
//            { t: 'none' }                 it isn't there after all
// A way is a list of [t, x, y, z, how]: where it is t s in, and how it gets there from the place before
// (GO below). Bigfoot, meanwhile, is where the host says he is, as ever (bigfoot.js).
// How it looks is render/ufoView.js and render/ufoPass.js.
import { ACT } from './bigfoot.js';
import { nums } from './save.js';

// how often
const EVERY = 30 * 60;                  // s of clear night between visits, on average: some 90 min of play with the clock running (8.2 h of 24 are full night), and few are noticed
const TAKES = 1 / 12;                   // how often it comes for Bigfoot
const IDLE = 180;                       // s: with nobody having moved for this long, its time stands still
const NEED = 85;                        // s of night there must be left to take him in
// crossing the sky
const HIGH = [0.22, 0.52], OFF = [2600, 4200];      // rad above the horizon, and m away, as seen by one of the players
const DARTS = 0.4;                      // how often it stops short and goes off another way
// taking him
export const HOVER = 34;                // m over the meadow
const COMES = 11;                       // s from first light to hanging over the meadow
const STARE = 1.6;                      // s it hangs there before the beam
const GRIP = 1.4, LIFT = 12.5;          // s he stands in the beam before he leaves the ground; and s from there to the hatch
const INSIDE = 0.7;                     // m past the hatch where he's gone from sight
/** How it gets from one place to the next: evenly; easing away and in; ever faster; ever slower. */
export const GO = { even: 0, ease: 1, dash: 2, brake: 3 };

const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const smooth = (k) => k * k * (3 - 2 * k);
const EASES = [(k) => k, smooth, (k) => k * k * k, (k) => 1 - (1 - k) ** 3];

export class Ufo {
  /** net, people(), rand: as for Bigfoot. bigfoot: him. ready(): is the saucer loaded, to be drawn?
   *  night(): { dark, left, long }: is it dark, and clear enough to see stars; s until it no longer is; s a whole night lasts. */
  constructor({ island, net, people, bigfoot, ready = () => true, night, rand = Math.random }) {
    Object.assign(this, { island, net, people, bigfoot, ready, night, rand });
    this.fly = null;                    // { way, stay, fin, fout, t }: what it's doing, and s into it
    this.beam = null;                   // { x, y, z, t }
    this.stirring = false;              // it'll be here soon
    this.wanted = false;                // the saucer itself will be seen, not only its light: to be loaded
    this.stepped = -1e9;                // ms: when a frame last moved it
    this.plan = null;                   // host: { kind, phase, t, own }
    this.kind = null;                   // host: what it'll come for next: 'pass' or 'take'
    this.wait = this.draw();
  }

  /** Clear night until the next visit: more often short than long. */
  draw() { return EVERY * (0.4 - 0.75 * Math.log(1 - this.rand() * 0.93)); }
  between([a, b]) { return a + (b - a) * this.rand(); }

  // ------------------------------------------------------------ biding its time
  /** Many times a second, drawn or not. */
  update(dt, day, deciding) {
    if (deciding && !this.plan) this.bide(dt);
    if (performance.now() - this.stepped > 250) this.step(dt, deciding, false);       // nothing is being drawn: it flies on all the same
  }

  bide(dt) {
    const n = this.night();
    if (!n.dark || this.bigfoot.still >= IDLE) return;
    if (this.wait > 0) this.wait -= dt;
    if (this.wait < 20 && !this.kind) {
      this.kind = this.rand() < TAKES && n.long > NEED + 15 ? 'take' : 'pass';
      this.stir(this.kind === 'take');
    }
    if (this.wait > 0) return;
    if (this.kind === 'pass') this.begin('pass');
    else if (n.left > NEED && !this.bigfoot.plan) {         // else another night
      if (!this.stirring) this.stir(true);                  // (loaded again since it was decided)
      if (this.ready() && this.bigfoot.ready()) this.begin('take');
    }
  }

  stir(take) {
    this.net.event({ t: 'stir', take });
    if (take) this.bigfoot.net.event({ t: 'stir' });
  }

  /** own: its real time and errand, put back after it has only been tried out. */
  begin(kind, own = null) {
    this.plan = { kind, phase: kind === 'pass' ? 'gone' : 'lure', t: 0, own };
    this.wait = this.draw(); this.kind = null;
    if (kind === 'pass') { this.cross(); return; }
    this.bigfoot.begin('taken', { anger: this.bigfoot.anger, wait: this.bigfoot.wait });      // his own temper and time: if he gets away, it's as if nothing had been
    this.plan.his = this.bigfoot.plan;
  }

  /** For trying it out (the panel): 'pass' or 'take', now. */
  call(kind) {
    const own = this.plan?.own ?? { kind: this.kind, wait: this.wait };
    this.drop();
    if (kind === 'take' && this.bigfoot.plan) this.bigfoot.end();
    this.stir(kind === 'take');
    this.plan = { kind, phase: 'fetch', t: 0, own };        // as soon as it's loaded
  }

  /** Over: nothing of it left. */
  end() {
    const own = this.plan?.own;
    this.plan = null; this.stirring = false;
    if (own) Object.assign(this, own);
  }

  /** Call it off at once, wherever it is. */
  drop() {
    if (this.plan?.his && this.bigfoot.plan === this.plan.his) this.bigfoot.end();
    if (this.fly) this.net.event({ t: 'none' });
    this.end();
  }

  // ------------------------------------------------------------ its ways
  /** Tell everyone where it goes. way: as at the top, but how by name. */
  send(way, { stay = false, fin = 0.7, fout = 0.8 } = {}) {
    const r = (v) => Math.round(v * 100) / 100;
    this.net.event({ t: 'fly', way: way.map(([t, x, y, z, how = 'even']) => [r(t), r(x), r(y), r(z), GO[how]]), stay, fin, fout });
  }

  /** How high the land stands against the sky that way, rad. */
  skyline(p, az) {
    let up = 0;
    for (let d = 60; d < 4000; d *= 1.18) up = Math.max(up, Math.atan((this.island.height(p.x + Math.cos(az) * d, p.z + Math.sin(az) * d) - p.y) / d));
    return up;
  }

  /** Across the sky, more or less where one of the players is facing. */
  cross() {
    const all = this.people(), p = all[Math.floor(this.rand() * all.length)];
    if (!p) { this.end(); return; }
    const mid = Math.atan2(-Math.cos(p.yaw), -Math.sin(p.yaw)) + (this.rand() - 0.5) * 1.8, side = this.rand() < 0.5 ? 1 : -1, wide = this.between([0.5, 0.85]), off = this.between(OFF);
    const up = Math.max(this.between(HIGH), Math.min(this.skyline(p, mid) + 0.1, 0.8));
    const at = (az, el, d) => [p.x + Math.cos(az) * d, p.y + Math.tan(el) * d, p.z + Math.sin(az) * d];
    const from = at(mid - side * wide, up + (this.rand() - 0.5) * 0.12, off), s = this.between([4.5, 8]);
    if (this.rand() >= DARTS) { this.send([[0, ...from], [s, ...at(mid + side * wide, up + (this.rand() - 0.5) * 0.12, off * this.between([0.9, 1.2]))]]); return; }
    const m = at(mid + side * wide * (this.rand() - 0.3), up, off), t = s * 0.6, w = 0.5 + 0.7 * this.rand(), away = mid + side * (this.rand() < 0.5 ? 1 : -1) * this.between([0.5, 1]);
    this.send([[0, ...from], [t, ...m, 'brake'], [t + w, ...m], [t + w + 1.9, ...at(away, Math.min(up + this.between([0.1, 0.5]), 1.1), off * 1.7), 'dash']], { fout: 0.5 });
  }

  /** In from far off, to a halt high beyond the meadow, and down over it. to: whoever is to see it. */
  come(s, to) {
    const d = Math.hypot(s.x - to.x, s.z - to.z) || 1, ux = (s.x - to.x) / d, uz = (s.z - to.z) / d, side = this.rand() < 0.5 ? 1 : -1;
    const at = (out, over, up) => { const x = s.x + ux * out - uz * side * over, z = s.z + uz * out + ux * side * over; return [x, s.y + up, z]; };
    const a = at(3600, 3200, 1350), b = at(520, 130, 290), c = at(70, 25, 105);
    let low = 0;                        // clear of the hills on the way
    for (let k = 0; k <= 20; k++) low = Math.max(low, this.island.height(a[0] + ((b[0] - a[0]) * k) / 20, a[2] + ((b[2] - a[2]) * k) / 20) + 90 - (a[1] + ((b[1] - a[1]) * k) / 20));
    a[1] += low; b[1] += low;
    this.send([[0, ...a], [3.8, ...b, 'brake'], [4.8, ...b], [8.4, ...c, 'ease'], [COMES, s.x, s.y + HOVER, s.z, 'ease']], { stay: true });
  }

  /** Up a little, a moment's pause, and gone. */
  leave() {
    const at = this.place(), all = this.people(), p = all[0] ?? { x: at.x - 1, z: at.z };
    const away = Math.atan2(at.z - p.z, at.x - p.x) + (this.rand() - 0.5) * 1.8, x = at.x + Math.cos(away) * 5200, z = at.z + Math.sin(away) * 5200;
    if (this.beam) this.net.event({ t: 'beam', at: null });
    this.send([[0, at.x, at.y, at.z], [1.7, at.x, at.y + 16, at.z, 'ease'], [2.3, at.x, at.y + 16, at.z], [4.5, x, at.y + 2600, z, 'dash']], { fin: 0, fout: 0.5 });
    this.to('gone');
  }

  // ------------------------------------------------------------ a visit
  to(phase) { Object.assign(this.plan, { phase, t: 0 }); }

  /** dt s of it, for everyone. drawn: is this for a frame about to be drawn? */
  step(dt, deciding, drawn = true) {
    if (drawn) this.stepped = performance.now();
    if (dt <= 0) return;
    if (this.fly && (this.fly.t += dt) > this.fly.way.at(-1)[0] && !this.fly.stay) { this.fly = null; this.beam = null; }
    if (this.beam) this.beam.t += dt;
    if (!deciding || !this.plan) return;
    this.plan.t += dt;
    this[this.plan.phase]();
  }

  // the parts of it, each a phase
  /** Being loaded, to be tried out. */
  fetch() {
    const q = this.plan;
    if (q.kind === 'pass' || (this.ready() && this.bigfoot.ready())) this.begin(q.kind, q.own); else if (q.t > 60) this.end();
  }

  /** He's looking for a meadow, or on his way out into one. */
  lure() {
    const q = this.plan, his = q.his, b = this.bigfoot;
    if (b.plan !== his) {               // nowhere for it, or he gave up: only a light in the sky, then
      if (q.own) { this.end(); return; }
      Object.assign(this.plan, { kind: 'pass', phase: 'gone', t: 0 });
      this.cross();
      return;
    }
    if (his.phase === 'go') { this.end(); return; }                    // somebody frightened him off
    if (!q.own && !b.at && this.night().left < NEED) { b.end(); this.end(); this.wait = 0; this.kind = 'take'; return; }      // too late: another night
    if ((his.phase === 'stray' && his.far < 1.8 * (COMES - 2)) || his.phase === 'stand') {
      this.come(his.site, this.people().find((p) => p.id === his.to) ?? this.people()[0]);
      this.to('near');
    }
  }

  /** On its way down, he's on his way out: the beam, once both are there. */
  near() {
    const q = this.plan, b = this.bigfoot;
    if (b.plan !== q.his || q.his.phase === 'go' || q.t > COMES + 25) { if (q.t > COMES) this.leave(); return; }
    if (q.t < COMES + STARE || q.his.phase !== 'stand' || q.his.t < 0.5) return;
    b.to('held');
    q.from = { ...b.at };
    this.net.event({ t: 'beam', at: [b.at.x, b.at.y, b.at.z] });
    this.to('lift');
  }

  /** Up he goes, turning slowly. */
  lift() {
    const q = this.plan, b = this.bigfoot;
    if (b.plan !== q.his) { this.leave(); return; }
    const k = clamp((q.t - GRIP) / LIFT, 0, 1), top = this.fly.way.at(-1)[2] + INSIDE;
    b.act = q.t > GRIP * 0.6 ? ACT.lifted : ACT.none;
    b.at.y = q.from.y + (top - q.from.y) * smooth(k);
    b.at.yaw = q.from.yaw + 4.4 * smooth(k);
    if (k < 1) return;
    if (!q.own) Object.assign(q.his.forced, { anger: 0, wait: b.draw() * 1.5 });        // he has other things on his mind for a while
    b.end();
    this.net.event({ t: 'beam', at: null });
    this.to('done');
  }

  done() { if (this.plan.t > 1.5) this.leave(); }
  /** On its way, and over once it's out of sight. */
  gone() { if (!this.fly) this.end(); }

  // ------------------------------------------------------------ where it is
  /** { x, y, z, bright }, back s ago; or null. bright: 0..1, how much of its light has come up. */
  place(back = 0) {
    const f = this.fly;
    if (!f) return null;
    const w = f.way, end = w.at(-1)[0], t = clamp(f.t - back, 0, end);
    let i = 1;
    while (i < w.length - 1 && w[i][0] < t) i++;
    const a = w[i - 1], b = w[i], k = EASES[b[4]](clamp((t - a[0]) / Math.max(b[0] - a[0], 1e-3), 0, 1)), out = { x: a[1] + (b[1] - a[1]) * k, y: a[2] + (b[2] - a[2]) * k, z: a[3] + (b[3] - a[3]) * k };
    if (this.beam && f.stay) { const m = smooth(clamp((this.beam.t - back) / GRIP, 0, 1)); out.x += (this.beam.x - out.x) * m; out.z += (this.beam.z - out.z) * m; }      // over him exactly
    out.bright = (f.fin ? clamp(f.t / f.fin, 0, 1) : 1) * (f.stay ? 1 : clamp((end - f.t) / f.fout, 0, 1));
    return out;
  }

  // ------------------------------------------------------------ as one of the parts the host decides about (main.js)
  answer() {}                           // nobody can ask anything of it
  apply(e) {
    if (e.t === 'stir') { this.stirring = true; this.wanted ||= e.take; }
    else if (e.t === 'fly') { this.fly = { way: e.way, stay: e.stay, fin: e.fin, fout: e.fout, t: 0 }; if (!e.stay) this.beam = null; }
    else if (e.t === 'beam') this.beam = e.at && { x: e.at[0], y: e.at[1], z: e.at[2], t: 0 };
    else if (e.t === 'none') this.fly = this.beam = null;
  }

  save() { const s = this.plan?.own ?? this; return { wait: Math.round(s.wait), kind: s.kind }; }
  load(s) {
    if (!s || !nums(s.wait)) return;
    this.wait = clamp(s.wait, 0, EVERY * 3);
    this.kind = s.kind === 'take' ? 'take' : null;
  }

  /** For someone joining while it's here. */
  snapshot() { return this.fly && { fly: this.fly, beam: this.beam }; }
  /** Into someone else's game, or home again: whatever it was up to here is over. */
  restore(s) {
    if (this.plan) this.end();
    this.fly = s?.fly ?? null; this.beam = s?.beam ?? null;
    this.stirring = !!this.fly; this.wanted ||= !!this.fly;
  }
}
