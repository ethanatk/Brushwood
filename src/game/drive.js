// How the ATV drives. It is one solid thing with a real velocity, standing on the plane through its four
// wheels: the engine pushes along that plane, the tires hold it sideways up to what they can grip, gravity
// pulls it down slopes and over crests, and whatever velocity runs into the ground or a tree is lost there.
// So steep ground slows it, too steep throws it back, a crest taken fast is a jump, and turning hard at speed
// runs wide. It floats, as a real one does on its big tires, and paddles along slowly.
//
// Only the driver's own machine runs this; everyone else is sent where it went (net.js).
//
// yaw is as everywhere: it looks toward (-sin yaw, -cos yaw). pitch: nose up; roll: right side up; steer: to the right.

export const AXLE = 0.64, TRACK = 0.44;         // m from the middle to the axles, and to the wheels (blender/atv.py)
export const TOP = 22;                          // m/s on the flat (about 50 mph)
const G = 9.8;
export const ENGINE = 7.6, POWER = 100;                // m/s² at most, and m²/s³: what it has to spend on going faster
export const DRAG = (POWER / TOP - 0.5) / (TOP * TOP); // so that it tops out at TOP
const BRAKES = 9, REVERSE = 5;                  // m/s²; m/s backward
const GRIP = 1.0;                               // the most the tires hold, next to the weight on them
const LOCK = 0.5;                               // radians the front wheels turn
const AFLOAT = 0.40;                            // m of water it floats in
const DROOP = 0.09;                             // m the wheels still reach the ground through as the body lifts
const HOLD = 1.1, REACH = 0.3;                  // the springs press the wheels to the ground: how hard next to gravity, and how far they reach (m)
const RIDE = 7, LEAN = 9;                       // how stiff the springs under the body are: up and down, and tipping (radians/s)
const TRAVEL = 0.12, TILT = 0.12;               // how far it moves on them: m, radians
const LEGS = 0.35, NECK = 0.4;                  // and how far the rider's eyes do: legs and neck take what the springs can't
const TIP = 1.05;                               // radians it is ever seen to tilt, even on the face of a cliff
const BODY = 0.52, ENDS = 0.5;                  // m: how wide it is to things in its way, round two points this far fore and aft

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
const toward = (v, to, by) => (v < to ? Math.min(v + by, to) : Math.max(v - by, to));

/** The sea's waves: swell(x, z, ground's height) gives its level there just now; level(...) the same with the surf in it (swim.js).
 *  main.js sets them to the sea that is drawn. */
export const sea = { swell: () => 0, level: () => 0, time: () => 0 };      // (time: the clock the water is drawn by, for the waves of a river)

/** The surface it runs on at (x, z): the ground, or so far under the water's surface. { y, depth } (reuses one object). */
const spot = { y: 0, depth: 0 };
export function surface(island, x, z) {
  const s = island.sample(x, z), own = s.h + s.water.depth, level = own > 0 ? own : s.h < 0 ? sea.swell(x, z, s.h) : 0;        // a river's or a lake's, or the sea's
  spot.depth = Math.max(level - s.h, 0);
  spot.y = spot.depth > AFLOAT ? level - AFLOAT : s.h;
  return spot;
}

/** How it lies, standing at (x, z) and facing yaw: the height of its middle, its tilt, and how far each wheel (front left,
 *  front right, back left, back right) is from the plane of them all. */
export function lie(island, x, z, yaw) {
  const s = Math.sin(yaw), c = Math.cos(yaw), h = [];
  let depth = 0;
  for (const f of [AXLE, -AXLE]) for (const r of [-TRACK, TRACK]) {
    const p = surface(island, x - s * f + c * r, z - c * f - s * r);
    h.push(p.y); depth += p.depth / 4;
  }
  const y = (h[0] + h[1] + h[2] + h[3]) / 4, up = (h[0] + h[1] - h[2] - h[3]) / (4 * AXLE), side = (h[1] + h[3] - h[0] - h[2]) / (4 * TRACK);
  const twist = (h[0] - h[1] - h[2] + h[3]) / 4;
  return { y, up, side, depth, pitch: clamp(Math.atan(up), -TIP, TIP), roll: clamp(Math.atan(side), -TIP, TIP), wheels: [twist, -twist, -twist, twist] };
}

/** One spring and its damper, for h s: s.at follows `to`, which moves at `v`, and stays within `most` of it. Returns how far off it is. */
function spring(s, to, v, stiff, damp, most, h) {
  const off = to - s.at;
  s.v += (stiff * stiff * off * (1 + 2 * (off / most) ** 2) + 2 * damp * stiff * (v - s.v)) * h;      // stiffer toward the end of its travel
  s.at += s.v * h;
  if (Math.abs(s.at - to) > most) { s.at = to + clamp(s.at - to, -most, most); s.v = v; }
  return s.at - to;
}

export class Drive {
  /** solids: solids.js, or null. */
  constructor(island, { x, z, yaw }, solids = null) {
    Object.assign(this, { island, solids, x, z, yaw });
    this.v = [0, 0, 0];                 // m/s, in the world
    this.on = lie(island, x, z, yaw);   // the ground under it
    this.y = this.on.y;
    this.pitch = this.on.pitch; this.roll = this.on.roll;
    this.steer = 0; this.spin = 0;      // radians: the front wheels; how far the wheels have turned
    this.gas = 0;                       // 1 forward .. -1 back: what the rider asks of the engine
    this.speed = 0;                     // m/s forward
    this.turning = 0;                   // radians/s
    // the body rides on springs, so it goes smoothly over what the wheels rattle across. sag (m), squat and heel (radians)
    // are how far it is from where the wheels would put it
    this.sag = this.squat = this.heel = 0;
    this.ride = { at: this.y, v: 0 }; this.nose = { at: this.pitch, v: 0 }; this.bank = { at: this.roll, v: 0 };
    this.dive = 0; this.sway = 0;       // radians: tipped by speeding up or turning
    this.eyes = { up: 0, pitch: this.pitch, roll: this.roll };      // the rider's: m above where the body would carry them, and the tilt they feel
    this.grounded = true; this.braking = false;
    this.bump = 0; this.thump = 0;      // m/s lost running into something, and landing, since last asked
  }

  /** go: 1 forward .. -1 back; turn: 1 right .. -1 left; skid: the hand brake; hold: how good the going is, 0..1 (wet, snow). */
  step(dt, { go = 0, turn = 0, skid = false, hold = 1 } = {}) {
    if (!(dt > 0)) return;              // two frames can come at the same moment
    this.gas = go;
    const n = Math.max(1, Math.ceil(dt / 0.02), Math.ceil((Math.hypot(...this.v) * dt) / 0.25));
    for (let i = 0; i < n; i++) this.move(dt / n, go, turn, skid, hold);
  }

  move(h, go, turn, skid, hold) {
    const v = this.v, on = this.on, s = Math.sin(this.yaw), c = Math.cos(this.yaw), gap = this.y - on.y;
    // along the ground: forward, right, and out of it
    const fl = Math.hypot(1, on.up), rl = Math.hypot(1, on.side);
    const F = [-s / fl, on.up / fl, -c / fl], R = [c / rl, on.side / rl, -s / rl];
    const N = [R[1] * F[2] - R[2] * F[1], R[2] * F[0] - R[0] * F[2], R[0] * F[1] - R[1] * F[0]], nl = Math.hypot(...N);
    for (let k = 0; k < 3; k++) N[k] /= nl;
    const dot = (a) => v[0] * a[0] + v[1] * a[1] + v[2] * a[2], add = (a, by) => { for (let k = 0; k < 3; k++) v[k] += a[k] * by; };

    v[1] -= G * h;
    if (gap < REACH) add(N, -G * HOLD * (1 - Math.max(gap, 0) / REACH) * clamp((N[1] - 0.4) / 0.2, 0, 1) * h);      // or it would skip from bump to bump
    this.grounded = gap < DROOP;
    const into = dot(N);
    if (gap <= 0.01 && into < 0) {
      add(N, -into);
      if (-into > 1) this.thump = Math.max(this.thump, -into);
    }
    const was = dot(F);
    this.braking = skid || (go < 0 && was > 0.5);
    if (this.grounded) {
      const wet = Math.min(on.depth, 0.75), afloat = on.depth > AFLOAT;
      const press = G * N[1] * clamp((N[1] - 0.4) / 0.2, 0, 1), grip = afloat ? 9 : GRIP * hold * press;         // nothing holds on ground near sheer
      // forward and back
      let f = was;
      const push = go > 0 && f > -0.5 ? go * Math.min(ENGINE, POWER / Math.max(f, 1)) : go < 0 && f < 0.5 && f > -REVERSE ? go * 4.5 : 0;
      if (!skid) f += clamp(push, -grip, grip) * (afloat ? 0.4 : 1) * h;
      const stopping = skid ? grip * 0.6 : (go < 0 && f > 0.5) || (go > 0 && f < -0.5) ? Math.min(BRAKES, grip) : push ? 0.5 : Math.abs(f) < 1 ? grip : 2;       // left alone it slows, and stays where it stops
      f = toward(f, 0, (stopping + DRAG * f * f + wet * (1.2 * Math.abs(f) + 0.8 * f * f)) * h);
      // sideways
      const side = dot(R), hang = skid && Math.abs(f) > 3 ? grip * 0.4 : grip;
      add(F, f - was);
      add(R, toward(side, 0, hang * h) - side);
      // the wheels turn only as far as the tires can follow; with the hand brake on, the back comes round
      const most = Math.min(LOCK, Math.atan((2 * AXLE * grip * (skid ? 1.7 : 0.85)) / Math.max(f * f, 0.01)));
      this.steer += (clamp(turn, -1, 1) * Math.max(most, 0.03) - this.steer) * (1 - Math.exp(-h * 6));
      this.turning = (f * Math.tan(this.steer)) / (2 * AXLE);
      this.dive += (clamp((f - was) / h, -9, 9) * 0.007 - this.dive) * (1 - Math.exp(-h * 6));
      this.sway += (clamp(f * this.turning, -9, 9) * 0.009 - this.sway) * (1 - Math.exp(-h * 6));
      this.speed = f;
    } else {
      this.steer += (clamp(turn, -1, 1) * 0.3 - this.steer) * (1 - Math.exp(-h * 6));
      this.turning *= Math.exp(-h * 0.8);
      this.speed = was;
    }
    this.yaw -= this.turning * h;
    this.spin += (this.speed / 0.31) * h * (skid && this.grounded ? 0.1 : 1);

    this.x += v[0] * h; this.y += v[1] * h; this.z += v[2] * h;
    if (this.solids) this.collide();
    const now = (this.on = lie(this.island, this.x, this.z, this.yaw));
    if (this.y < now.y) this.y = now.y;

    // the body: level with the ground while the wheels are on it; in the air the nose follows where it's going
    const high = this.y - now.y, k = 1 - Math.exp(-h * (high < DROOP ? 14 : 1.2));
    this.pitch += ((high < DROOP ? now.pitch : clamp(Math.atan2(v[1], Math.max(Math.hypot(v[0], v[2]), 4)) * 0.6, -0.5, 0.5)) - this.pitch) * k;
    this.roll += ((high < DROOP ? now.roll : 0) - this.roll) * k;
    const off = spring(this.ride, this.y, v[1], RIDE, 0.8, LEGS, h), eyes = this.eyes;
    this.sag = TRAVEL * Math.tanh(off / TRAVEL);
    this.squat = TILT * Math.tanh(spring(this.nose, this.pitch + this.dive, 0, LEAN, 0.9, NECK, h) / TILT) + this.dive;
    this.heel = TILT * Math.tanh(spring(this.bank, this.roll + this.sway, 0, LEAN, 0.9, NECK, h) / TILT) + this.sway;
    eyes.up = off - this.sag; eyes.pitch = this.nose.at; eyes.roll = this.bank.at;
  }

  /** Out of whatever it has run into, losing the speed it hit it with. Struck at one end, it swings round. */
  collide() {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw), v = this.v;
    this.solids.update(this, 0.02);
    for (const e of [1, -1]) {
      const p = { x: this.x - s * ENDS * e, z: this.z - c * ENDS * e }, x = p.x, z = p.z;
      if (!this.solids.push(p, BODY)) continue;
      const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz);
      if (d < 1e-5) continue;
      this.x += dx; this.z += dz;
      this.yaw -= (e * (dx * c - dz * s) * 0.6) / ENDS;
      const into = (v[0] * dx + v[2] * dz) / d;
      if (into >= 0) continue;
      v[0] -= (dx / d) * into * 1.2; v[2] -= (dz / d) * into * 1.2;
      this.bump = Math.max(this.bump, -into);
    }
  }
}
