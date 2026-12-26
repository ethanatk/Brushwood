// The sounds of the ATV and the boat: their engines, what they run over or through, and what they run into.
//
// An engine is three loops, ticking over, pulling and flat out (synth.js), and at any moment it's between two of them,
// each played a little faster or slower so that both fire at the same rate. How fast that is follows what the rider asks
// of it and how fast it's going: it jumps up when the throttle opens, as a belt drive's does, and climbs with the speed.
// How hard it's working makes it brighter as well as louder.
//
// Yours goes by the real throttle. Nobody is sent a friend's, so theirs is worked out from how their speed changes: what
// push that must have taken. It all goes by the vehicles as they are drawn (atvView.js, boatView.js).
//
// The canoe has no engine: only the water along it, a murmur, and what it bumps into. Its paddles are in doings.js.
import { TOP, ENGINE, POWER, DRAG } from '../game/drive.js';
import { TOP as FAST } from '../game/boat.js';
import { FIRES } from './synth.js';
import { underfoot } from './underfoot.js';

const clamp = (x, a = 0, b = 1) => Math.min(Math.max(x, a), b);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const any = (a, b) => a + (b - a) * Math.random();

// how loud each loop is, at its loudest, from the seat
const MIX = { atv: 0.62, boat: 0.55, tires: 0.42, skid: 0.6, wash: 0.55, murmur: 0.16 };
const FAR = { atv: 380, boat: 450, canoe: 60, murmur: 24, tires: 90, skid: 140, wash: 130 }, SIZE = 5;        // m: how far off each is heard, and within what it's as loud as it gets
const MOST = 4;                         // so many engines at once, the nearest
// the ground under the tires: how loud, and dulled above (Hz)
const UNDER = { grass: [0.6, 2400], forest: [0.8, 2600], sand: [0.65, 3200], wetSand: [0.7, 2200], shingle: [1.3, 9000], rock: [0.75, 6000], snow: [0.55, 1900], water: [0.3, 1500] };

/** How fast an engine wants to fire (Hz). v: m/s; gas: 0..1. */
export function wants(kind, v, gas, flying = false) {
  const [idle, , fast] = FIRES[kind];
  if (kind === 'boat') return idle + gas ** 0.8 * (44 + 30 * clamp(Math.abs(v) / FAST, 0, 1.1));
  if (flying) return idle + gas * (fast * 1.18 - idle);     // nothing to push against: it races
  const road = clamp(Math.abs(v) / TOP, 0, 1.3);
  return idle + gas * (13 + 37 * road) + (1 - gas) * 27 * road;
}

/** How loud each of the three loops is at hz, and how fast it's played: [[gain, rate], …]. */
export function between(kind, hz) {
  const F = FIRES[kind], out = F.map((f) => [0, hz / f]);
  if (hz <= F[0]) out[0][0] = 1;
  else if (hz >= F[2]) out[2][0] = 1;
  else { const k = hz < F[1] ? 0 : 1, t = smooth(0.33, 0.77, Math.log(hz / F[k]) / Math.log(F[k + 1] / F[k])) * Math.PI / 2; out[k][0] = Math.cos(t); out[k + 1][0] = Math.sin(t); }
  return out;
}

/** The throttle it must have taken for an ATV to be speeding up so (a, m/s²) at v m/s, nose up by pitch: 0..1. */
export function effort(v, a, pitch) {
  const f = Math.abs(v);
  return smooth(0.08, 0.45, ((v < 0 ? -a : a) + 0.5 + DRAG * f * f + 9.8 * Math.sin(v < 0 ? -pitch : pitch)) / Math.min(ENGINE, POWER / Math.max(f, 1)));
}

export class Motors {
  /** doings: for playing single sounds. rides: rides.js. views: { atv, boat, canoe }. */
  constructor({ doings, engine, scape, island, ground, weather, vehicles, rides, views }) {
    Object.assign(this, { doings, engine, scape, island, ground, weather, vehicles, rides, views });
    this.all = new Map();               // vehicle id → how it's running
    this.seen = 0;
  }

  /** How one is going just now, as it's drawn, or null: { d: its pose, mine: are you aboard, gas }. */
  now(a) {
    const r = this.views[a.kind].rigs.get(a.id), hands = this.rides[a.kind], aboard = hands.on === a;
    if (a.kind === 'atv') {
      if (aboard && hands.drive) return { d: hands.drive, mine: true, gas: Math.abs(hands.drive.gas) };
      return r?.root.visible && r.last ? { d: r.last.d, mine: false, gas: null } : null;
    }
    return r?.root.visible && r.d ? { d: r.d, mine: aboard, gas: Math.abs(r.d.throttle) } : null;
  }

  /** The sound was off for a while: start afresh, so nothing is heard starting that has long been running. */
  forget() { for (const q of this.all.values()) for (const l of Object.values(q.loops)) l.end(); this.all.clear(); }

  update(dt) {
    const S = this.scape;
    if (S.x === undefined || dt <= 0) return;
    const near = [...this.vehicles.all.values()].map((a) => ({ a, far: Math.hypot(a.x - S.x, a.z - S.z) })).filter((q) => q.far < FAR[q.a.kind] + 20).sort((p, q) => p.far - q.far);
    const here = new Set();
    let running = 0;
    for (const { a } of near) {
      const w = this.now(a);
      if (!w) continue;
      here.add(a.id);
      let q = this.all.get(a.id);
      if (!q || q.kind !== a.kind || Math.hypot(w.d.x - q.x, w.d.z - q.z) > 4 + 40 * dt) {       // just come within hearing, or put somewhere else
        if (q) this.end(a.id);
        this.all.set(a.id, (q = { kind: a.kind, loops: {}, on: !!a.by, hz: FIRES[a.kind]?.[0] ?? 0, power: a.by ? 1 : 0, gas: 0, v: w.d.speed, slow: w.d.speed, acc: 0, wait: 0, high: 0, vy: 0, y: w.d.y, depth: this.depth(a, w.d), fade: 0, d: null }));
      }
      this.run(a, q, w, dt, !!a.by && a.kind !== 'canoe' && ++running <= MOST);
    }
    for (const id of this.all.keys()) if (!here.has(id)) this.end(id);
  }

  end(id) { for (const l of Object.values(this.all.get(id).loops)) l.end(); this.all.delete(id); }
  depth(a, d) { return a.kind === 'atv' ? d.on.depth : 1; }

  /** Play one of its loops, from where it is. */
  loop(q, name, gain, far, { rate = 1, cut = 20000 } = {}) {
    const { d, pan, ear } = q, t = smooth(far * 0.45, far, d), g = gain * (SIZE / Math.max(d, SIZE)) * (1 - t);
    if (g < 0.001 && !q.loops[name]) return;
    (q.loops[name] ??= this.engine.loop(name)).set(g, { pan, cut: Math.min(cut, ear), rate });
  }

  /** One of them, for one frame. */
  run(a, q, { d, mine, gas }, dt, heard) {
    const S = this.scape, kind = a.kind, v = d.speed, u = Math.abs(v), dx = d.x - S.x, dz = d.z - S.z, far = Math.hypot(dx, dz, d.y + 0.6 - S.y), e = S.toEar(dx, dz, far), ease = (tau) => 1 - Math.exp(-dt / tau);
    // coming toward you it sounds higher, going away lower; not to whoever is on it
    q.closing = (q.closing ?? 0) + ((mine || q.d === null ? 0 : clamp((q.d - far) / dt, -30, 30)) - (q.closing ?? 0)) * ease(0.15);
    Object.assign(q, { x: d.x, z: d.z, d: far, pan: mine ? 0 : e.pan, ear: e.cut });
    const shift = 343 / (343 - q.closing), flying = kind === 'atv' && d.y - d.on.y > 0.12, afloat = kind === 'atv' && d.on.depth > 0.4;

    if (kind === 'canoe') this.loop(q, 'wash', MIX.murmur * smooth(0.4, 3.4, u), FAR.murmur, { rate: 0.72 + 0.1 * clamp(u / 3.4), cut: 1300 + 1500 * clamp(u / 3.4) });
    else this.running(a, q, d, v, gas, shift, flying, heard, ease, dt);
    if (kind === 'atv') this.wheels(a, q, d, u, flying, afloat, dt); else if (kind === 'boat') this.hull(a, q, d, u, dt);
    // running into something: more speed gone at once than brakes could take
    q.touched = d.aground || d.least < 0.02 ? 0.4 : (q.touched ?? 0) - dt;        // (it bounces off the bottom again at once)
    q.slow += (u - q.slow) * ease(0.1);
    const lost = q.slow - u;
    if (lost > { atv: 1.7, boat: 0.9, canoe: 0.6 }[kind] && this.doings.rested(`bump ${a.id}`, 0.5, this.doings.time)) {
      const h = clamp(lost / 6, 0.15, 1), how = { size: 4, far: 120 };
      this.doings.at('bump', 'thud', d.x, d.y + 0.4, d.z, { ...how, gain: h, rate: 0.85 });
      if (kind === 'atv') this.doings.at('bump', 'clank', d.x, d.y + 0.5, d.z, { ...how, gain: h });
      else if (q.touched > 0) this.doings.at('bump', 'shingle', d.x, d.y, d.z, { ...how, gain: 0.5 + 0.5 * h, rate: 0.6, cut: 5000 });
      else this.doings.at('bump', 'knock', d.x, d.y + 0.2, d.z, { ...how, gain: h, rate: 0.55 });
    }
  }

  /** An engine: how fast it's turning over, and how hard it works. v: m/s; gas: 0..1, or null for a friend's. */
  running(a, q, d, v, gas, shift, flying, heard, ease, dt) {
    const kind = a.kind;
    // the engine: started as someone takes the bars or the tiller, stopped as they leave, or stop to fish
    const driven = !!a.by && !this.vehicles.idle(a.by);      // (at the helm with a fishing rod: the motor is off)
    if (driven !== q.on) {
      q.on = driven;
      if (q.on) { this.doings.at('starter', kind === 'boat' ? 'cord' : 'starter', d.x, d.y + 0.5, d.z, { size: 3, vary: 0.04 }); q.wait = kind === 'boat' ? 0.4 : 0.48; q.hz = FIRES[kind][0] * 1.9; }      // it catches with a flare
    }
    q.wait = Math.max(q.wait - dt, 0);
    const lit = q.on && !q.wait;
    q.acc += (clamp((v - q.v) / dt, -40, 40) - q.acc) * ease(0.12); q.v = v;
    q.gas += ((lit ? gas ?? effort(v, q.acc, d.pitch) : 0) - q.gas) * ease(gas === null ? 0.2 : 0.07);
    const to = lit ? wants(kind, v, q.gas, flying) : q.on ? q.hz : FIRES[kind][0] * 0.45;
    q.hz += (to - q.hz) * ease(to > q.hz ? 0.16 : q.on ? 0.32 : 0.25);
    q.power += ((lit ? 1 : 0) - q.power) * ease(lit ? 0.05 : 0.14);
    q.heard = (q.heard ?? 1) + ((heard || !q.on ? 1 : 0) - (q.heard ?? 1)) * ease(0.3);
    const top = FIRES[kind][2], hard = 0.3 + 0.42 * q.gas + 0.28 * clamp(q.hz / top) ** 1.5, bright = 1100 + 5200 * q.gas + 2600 * clamp(q.hz / top);
    between(kind, q.hz).forEach(([g, rate], k) => this.loop(q, `${kind}${k}`, MIX[kind] * q.power * q.heard * hard * g, FAR[kind], { rate: rate * shift, cut: bright }));
  }

  /** What the ATV's wheels are doing: rolling, skidding, in the air, in water. */
  wheels(a, q, d, u, flying, afloat, dt) {
    if ((q.look = (q.look ?? 0) - dt) <= 0) { q.look = 0.2; q.on2 = underfoot(this.island, d.x, d.z, this.weather.now, this.ground).on; }
    const [loud, cut] = UNDER[q.on2] ?? UNDER.grass, down = flying || afloat ? 0 : 1, wet = clamp(d.on.depth / 0.25), k = clamp(u / 16, 0, 1.2);
    this.loop(q, 'tires', MIX.tires * loud * down * (1 - 0.7 * wet) * smooth(0.4, 14, u), FAR.tires, { rate: 0.7 + 0.55 * k, cut: cut * (0.6 + 0.6 * k) });
    // sliding: the hand brake on, or going sideways (your own), or slowing harder than rolling wheels do (a friend's)
    const side = d.v ? Math.abs(d.v[0] * Math.cos(d.yaw) - d.v[2] * Math.sin(d.yaw)) : 0;
    const slip = d.v ? Math.max(d.braking && u > 1.5 ? 0.35 + 0.65 * clamp(u / 10) : 0, smooth(1.2, 4.5, side)) : smooth(4.5, 8, -q.acc * Math.sign(d.speed)) * clamp(u / 8);
    q.slip = (q.slip ?? 0) + (slip * down * (1 - wet) - (q.slip ?? 0)) * (1 - Math.exp(-dt / 0.06));
    this.loop(q, 'skid', MIX.skid * loud * q.slip, FAR.skid, { rate: 0.8 + 0.3 * k, cut: cut * 2 });
    // through water
    this.loop(q, 'wash', MIX.wash * (down || afloat ? 1 : 0) * smooth(0.04, 0.3, d.on.depth) * smooth(0.5, 7, u), FAR.wash, { rate: 0.85 + 0.25 * k });
    if (d.on.depth > 0.12 && q.depth <= 0.12 && u > 2.5 && this.doings.rested(`wet ${a.id}`, 0.8, this.doings.time)) this.doings.at('splash', 'plunge', d.x, d.y + 0.2, d.z, { gain: clamp(u / 12, 0.25, 1), size: 4, far: 120 });
    q.depth = d.on.depth;
    // landing
    const high = d.y - d.on.y;
    if (high > 0.12) { q.high = Math.max(q.high, high); q.vy = Math.min(q.vy, (d.y - q.y) / dt); }
    else if (q.high) {
      const hit = clamp((-q.vy - 0.8) / 8);
      if (q.high > 0.2 && hit > 0) {
        const how = { size: 4, far: 130 };
        this.doings.at('land', 'thud', d.x, d.y, d.z, { ...how, gain: 0.5 + 0.9 * hit, rate: 0.95 - 0.25 * hit });
        this.doings.at('land', 'clank', d.x, d.y + 0.4, d.z, { ...how, gain: 0.35 + 0.6 * hit, wait: 0.02 });
      }
      q.high = 0; q.vy = 0;
    }
    q.y = d.y;
  }

  /** The water along the boat, and slapping up under its bow. */
  hull(a, q, d, u, dt) {
    const k = clamp(u / FAST, 0, 1.1);
    this.loop(q, 'wash', MIX.wash * smooth(0.3, 7.5, u), FAR.wash, { rate: 0.78 + 0.3 * k, cut: 2600 + 9000 * k });
    const vy = (d.y - q.y) / dt, was = q.vy;
    q.vy += (vy - q.vy) * (1 - Math.exp(-dt / 0.08)); q.y = d.y;
    if (u > 1.8 && was < -0.28 && q.vy > was && this.doings.rested(`slap ${a.id}`, 0.45, this.doings.time)) {          // done dropping into a trough
      const h = clamp(-was / 1.2) * (0.4 + 0.6 * k);
      this.doings.at('slap', 'slosh', d.x, d.y, d.z, { gain: h, rate: any(0.7, 0.85), size: 4, far: 90 });
      this.doings.at('slap', 'thud', d.x, d.y, d.z, { gain: 0.6 * h, rate: 1.05, size: 4, far: 90 });
    }
  }
}
