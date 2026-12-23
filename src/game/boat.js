// How the boat goes. It floats wherever the water is deep enough, on a lake's surface, a river's or the sea's waves,
// heaving, pitching and rolling as the water under each part of the hull does. The outboard pushes it along the way
// the motor points, so the tiller turns it even from a standstill; the hull holds the water sideways, so it carves a
// turn and slides only a little, and leans into it. At speed its bow comes up, then down again as it gets onto the plane.
// Left alone it glides on and slows; a current carries it, and turns it where one end is in quicker water than the
// other. In rapids it rides over the waves, and knocks off the rocks. Where the water gets too shallow for its keel it runs
// aground, and the bottom holds it back from going any further in.
//
// Only the helmsman's own machine runs this; everyone else is sent where it went (net.js, mode 'boat').
//
// yaw is as everywhere: it looks toward (-sin yaw, -cos yaw). pitch: bow up; roll: right side up; steer: to the right.
import { waterAt } from './swim.js';

export const TOP = 9.5;                         // m/s flat out (about 21 mph)
export const DRAFT = 0.26;                      // m its keel goes under the water, amidships and aft (blender/boat.py)
const THRUST = 3.4, ASTERN = 1.5;               // m/s² at full throttle, ahead and astern
const DRAG = 0.85 * THRUST / (TOP * TOP), SLOW = 0.15 * THRUST / TOP;      // so that it tops out at TOP: most of it the water, some of it the hull's skin
const BLUFF = 4;                                // astern the square transom shoves the water: that much more drag (about 7 mph flat out)
const SIDE = 1.6, SIDE2 = 0.9;                  // how fast the hull stops it sliding sideways: 1/s, and 1/m
const RADIUS = 6.5;                             // m: the tightest it turns, going ahead
const SPIN = 1.25;                              // radians/s it ever turns
const WASH = 0.32;                              // radians/s turned per m/s² of thrust, the motor swung over: how it turns when it isn't moving yet
const LOCK = 0.55;                              // radians the motor swings either way
const CLIMB = 0.05, PLANE = 0.022;              // radians bow up: at the hump, about 2 m/s, and once on the plane
const BANK = 0.07;                              // radians it leans into the hardest turn
const HEAVE = 4.5, NOD = 3.0;                   // 1/s: how stiffly the water holds it up, and level
const BOUNCE = 0.35;                            // of the speed it hits a rock with, how much it comes off with
const PLUNGE = 13;                              // m/s: the fastest it falls, off a waterfall
const AGROUND = 0.12;                           // m of water under the keel at which it's touching the bottom
/** Where the hull meets the water, [right, ahead] (m), and how deep its keel is there. */
export const HULL = [[0, 1.86, 0.14], [-0.42, 1.25, 0.2], [0.42, 1.25, 0.2], [-0.74, 0.1, DRAFT], [0.74, 0.1, DRAFT], [-0.64, -1.55, DRAFT], [0.64, -1.55, DRAFT], [0, -1.86, DRAFT]];
const BOW = [0, 1, 2], STERN = [5, 6, 7], PORT = [1, 3, 5], STARBOARD = [2, 4, 6];
const MOTOR = [0, -2.2];                        // [right, ahead]: where the propeller is

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mean = (a, k) => k.reduce((s, i) => s + a[i], 0) / k.length;

/** The water under the hull, standing at (x, z) facing yaw: for each point of HULL, its surface (or the ground's, plus
 *  the keel, where there's too little water to float in), how deep the water is, and how high the ground is.
 *  { y, pitch, roll, top: [..], depth: [..], ground: [..], fx, fz: the current, least: the shallowest water under it }. */
export function floatAt(island, x, z, yaw, out = { top: [], depth: [], ground: [], w: {} }) {
  const s = Math.sin(yaw), c = Math.cos(yaw);
  let fx = 0, fz = 0, wet = 0, turn = 0, arm = 0;
  out.least = Infinity;
  HULL.forEach(([r, f, keel], i) => {
    const w = waterAt(island, x + c * r - s * f, z - s * r - c * f, out.w);
    out.depth[i] = w.depth; out.ground[i] = w.ground;
    out.top[i] = Math.max(w.depth > 0 ? w.level : -Infinity, w.ground + keel - AGROUND);
    out.least = Math.min(out.least, w.depth - keel);
    if (w.depth > keel) { fx += w.fx; fz += w.fz; wet++; }
    const ox = c * r - s * f, oz = -s * r - c * f, k = w.depth > keel ? 1 : 0;
    turn += k * (oz * w.fx - ox * w.fz); arm += k * (ox * ox + oz * oz);
  });
  out.eddy = wet === HULL.length ? turn / arm : 0;             // radians/s the water itself is turning, as yaw does
  out.fx = wet ? fx / wet : 0; out.fz = wet ? fz / wet : 0;
  out.y = HULL.reduce((a, _, i) => a + out.top[i], 0) / HULL.length;
  out.pitch = Math.atan((mean(out.top, BOW) - mean(out.top, STERN)) / 3.2);
  out.roll = Math.atan((mean(out.top, STARBOARD) - mean(out.top, PORT)) / 1.4);
  return out;
}

export class Float {
  /** solids: solids.js, or null. load: how many are aboard (it sits lower). */
  constructor(island, { x, z, yaw }, solids = null) {
    Object.assign(this, { island, solids, x, z, yaw });
    this.v = [0, 0];                    // m/s over the ground, x and z
    this.on = floatAt(island, x, z, yaw);
    this.y = this.on.y; this.vy = 0;
    this.pitch = this.on.pitch; this.roll = this.on.roll; this.dp = 0; this.dr = 0;
    this.throttle = 0;                  // -1 astern .. 1 ahead, as the motor has it
    this.steer = 0;                     // -1 .. 1: the tiller, to the right
    this.speed = 0;                     // m/s ahead through the water
    this.turning = 0;                   // radians/s, to the right
    this.swirl = 0;                     // radians/s the current turns it, to the left
    this.spin = 0;                      // radians the propeller has turned
    this.load = 1;
    this.aground = false;               // the keel is on the bottom
    this.bump = 0;                      // m/s lost running into something, since last asked
  }

  /** go: 1 ahead .. -1 astern; turn: 1 right .. -1 left. */
  step(dt, { go = 0, turn = 0 } = {}) {
    if (!(dt > 0)) return;              // two frames can come at the same moment
    const n = Math.max(1, Math.ceil(dt / 0.025), Math.ceil((Math.hypot(...this.v) * dt) / 0.3));
    for (let i = 0; i < n; i++) this.move(dt / n, clamp(go, -1, 1), clamp(turn, -1, 1));
  }

  move(h, go, turn) {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw), on = this.on, v = this.v;
    const F = [-s, -c], R = [c, -s];
    // the motor: it takes a moment to open up and to swing over; out of the water it does nothing
    this.throttle += (go - this.throttle) * (1 - Math.exp(-h * 2.6));
    this.steer += (turn - this.steer) * (1 - Math.exp(-h * 5));
    const px = this.x + R[0] * MOTOR[0] + F[0] * MOTOR[1], pz = this.z + R[1] * MOTOR[0] + F[1] * MOTOR[1];
    const bite = smooth(0.12, 0.45, waterAt(this.island, px, pz, this.w ??= {}).depth);
    const thrust = (this.throttle > 0 ? this.throttle * THRUST : this.throttle * ASTERN) * bite;
    this.spin += this.throttle * bite * 160 * h;
    // through the water, which may itself be going somewhere
    const wx = v[0] - on.fx, wz = v[1] - on.fz;
    let u = wx * F[0] + wz * F[1], w = wx * R[0] + wz * R[1];
    const swing = this.steer * LOCK;
    u += (thrust * Math.cos(swing) - (DRAG * (u < 0 ? BLUFF : 1) * Math.abs(u) + SLOW) * u - 0.35 * Math.abs(this.turning) * u) * h;
    w += (-(SIDE + SIDE2 * Math.abs(w)) * w) * h;
    // the turn: with way on, the hull follows the motor round; at a standstill the thrust itself swings the stern
    const want = clamp(this.steer * (u / RADIUS + thrust * WASH * Math.sign(this.throttle || 1) * smooth(4, 0, Math.abs(u))), -SPIN, SPIN);
    this.turning += (want - this.turning) * (1 - Math.exp(-h * 2.4));
    this.swirl += (clamp(on.eddy, -0.9, 0.9) - this.swirl) * (1 - Math.exp(-h * 1.6));
    this.yaw += (this.swirl - this.turning) * h;
    this.speed = u;
    v[0] = on.fx + u * F[0] + w * R[0]; v[1] = on.fz + u * F[1] + w * R[1];
    this.x += v[0] * h; this.z += v[1] * h;
    this.ground();
    if (this.solids) this.collide();

    // afloat: held up and level by the water under it, the bow lifting as it speeds up, leaning into turns
    const now = (this.on = floatAt(this.island, this.x, this.z, this.yaw, this.on));
    const sink = 0.02 * (this.load - 1), to = now.y - sink;
    const rise = this.to == null || Math.abs(to - this.to) > 0.5 ? 0 : (to - this.to) / h;      // m/s the water under it is rising
    this.to = to;
    if (to - this.y > 2) { this.y = to; this.vy = rise; }
    this.vy += Math.max(HEAVE * HEAVE * (to - this.y) - 2 * 0.75 * HEAVE * (this.vy - rise), -9.8) * h;      // damped against the water, not the sky: it rides the swell
    this.vy = Math.max(this.vy, -PLUNGE);               // off a fall, it drops
    this.y += this.vy * h;
    if (this.y < to - 0.25) { if (this.vy < rise - 2.5) this.bump = Math.max(this.bump, rise - this.vy); this.y = to - 0.25; this.vy = Math.max(this.vy, 0); }      // nor ever sinks
    const a = Math.abs(u), trim = this.aground ? 0 : CLIMB * smooth(0.4, 2.2, a) * (1 - smooth(3.5, 7, a)) + PLANE * smooth(3.5, 7, a);
    const pitch = now.pitch + trim + 0.012 * Math.max(this.throttle, 0) * bite, roll = now.roll - BANK * clamp((u * this.turning) / (TOP * 0.9), -1, 1);
    const fresh = this.tp == null || Math.abs(now.pitch - this.tp) + Math.abs(now.roll - this.tr) > 0.3;
    const dp = fresh ? 0 : (now.pitch - this.tp) / h, dr = fresh ? 0 : (now.roll - this.tr) / h;      // how fast the water is tipping it
    this.tp = now.pitch; this.tr = now.roll;
    this.dp += (NOD * NOD * (pitch - this.pitch) - 2 * 0.8 * NOD * (this.dp - dp)) * h; this.pitch += this.dp * h;
    this.dr += (NOD * NOD * (roll - this.roll) - 2 * 0.55 * NOD * (this.dr - dr)) * h; this.roll += this.dr * h;
    this.pitch = clamp(this.pitch, -0.6, 0.6); this.roll = clamp(this.roll, -0.6, 0.6);
  }

  /** On the bottom: wherever the keel touches, it's held back from going in any further, and turned about that point. */
  ground() {
    const on = floatAt(this.island, this.x, this.z, this.yaw, this.on), s = Math.sin(this.yaw), c = Math.cos(this.yaw), v = this.v;
    this.aground = false;
    HULL.forEach(([r, f, keel], i) => {
      const short = keel + AGROUND - on.depth[i];
      if (short <= 0) return;
      this.aground = true;
      const px = this.x + c * r - s * f, pz = this.z - s * r - c * f, g = this.island.height.bind(this.island);
      let gx = (g(px + 0.4, pz) - g(px - 0.4, pz)) / 0.8, gz = (g(px, pz + 0.4) - g(px, pz - 0.4)) / 0.8, k = Math.hypot(gx, gz);
      if (k < 0.02) { gx = px - this.x; gz = pz - this.z; k = Math.hypot(gx, gz) || 1; gx = (gx / k) * 0.02; gz = (gz / k) * 0.02; k = 0.02; }      // flat shallows: back the way it came
      const ux = gx / k, uz = gz / k;                 // up the bottom, toward the shore
      const into = v[0] * ux + v[1] * uz;
      if (into > 0) { v[0] -= ux * into; v[1] -= uz * into; this.bump = Math.max(this.bump, into); }
      const back = Math.min(short / Math.max(k, 0.05), 0.04);
      this.x -= ux * back; this.z -= uz * back;
      const lx = px - this.x, lz = pz - this.z;
      this.yaw += ((lz * -ux - lx * -uz) * back * 0.3) / (lx * lx + lz * lz + 0.5);
      v[0] *= 0.985; v[1] *= 0.985;                   // and the bottom drags
    });
  }

  /** Out of whatever it has run into, losing the speed it hit it with. Struck at one end, it swings round. */
  collide() {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw), v = this.v;
    this.solids.update(this, 0.02);
    for (const e of [1.25, 0, -1.3]) {
      const p = { x: this.x - s * e, z: this.z - c * e }, x = p.x, z = p.z;
      if (!this.solids.push(p, e ? 0.55 : 0.72, this.y - DRAFT - 0.05)) continue;      // (over what lies deeper than its keel)
      const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz);
      if (d < 1e-5) continue;
      this.x += dx; this.z += dz;
      if (e) this.yaw -= ((dx * c - dz * s) * 0.5) / e;
      const into = (v[0] * dx + v[1] * dz) / d;
      if (into >= 0) continue;
      v[0] -= (dx / d) * into * (1 + BOUNCE); v[1] -= (dz / d) * into * (1 + BOUNCE);
      this.bump = Math.max(this.bump, -into);
    }
  }
}

/** Why a boat can't be put here (x, z), facing rot, or null if it can. */
export function unfit(island, x, z, rot) {
  const on = floatAt(island, x, z, rot);
  if (on.least < 0.2) return 'shallow';
  const lo = Math.min(...on.top), hi = Math.max(...on.top);
  if (hi - lo > 0.45) return 'rough';
  if (Math.hypot(on.fx, on.fz) > 1.6) return 'current';
  return null;
}
