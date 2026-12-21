// The player's side of boats: climbing in, from the shore or out of the water, sitting, driving, and getting out.
//   E at a boat with room in it: in (at the helm if nobody is, else on a bench) · E again, once it's slow: out, onto the
//   shore if it's close, else into the water · at the helm: W and S ahead and astern, A and D steer, R keeps going
//   · on a bench, with the helm empty: Space moves you to it · the mouse looks about
import * as THREE from 'three';
import { Float, TOP } from './boat.js';

const REACH = 1.9;                      // m from your feet to the side of the hull
const HALF = 0.78, ENDS = 1.95;         // m: the hull, half its beam and half its length (blender/boat.py)
const CALM = 2.2;                       // m/s: no getting out any faster than this
const MOUNT = 0.6;                      // s to climb in or out
const AHEAD = -0.12;                    // radians: how far down you look, left alone at the helm
const WIDER = 4;                        // degrees the view widens at full speed
const turnBack = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (t) => t * t * (3 - 2 * t);

export class BoatHands {
  /** vehicles: vehicles.js. view: BoatView. */
  constructor({ camera, controls, vehicles, view, ui, island }) {
    Object.assign(this, { camera, controls, vehicles, view, ui, island });
    this.target = null;                 // the one being looked at: { boat, at, off, y }
    this.on = null;                     // the one we're in
    this.seat = 0;                      // which seat: 0 the helm, 1 and 2 the benches
    this.float = null;                  // at the helm: how it goes (boat.js)
    this.t = 0; this.from = null;       // on the way in or out: s so far, and where we came from
    this.to = null;                     // getting out: where we'll be
    this.still = 0; this.yaw = null;    // s since the mouse last moved; the boat's heading last frame
    this.fov = camera.fov; this.wide = 0;
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.v = new THREE.Vector3(); this.e = new THREE.Euler(0, 0, 0, 'YXZ');
  }

  // ------------------------------------------------------------ in and out
  /** The nearest one with room in it in front of us, within reach of its side: { boat, at, off, y }, or null. */
  find(look) {
    const c = this.camera.position, feet = c.y - this.controls.eye;
    let best = null;
    for (const a of this.vehicles.all.values()) {
      if (a.kind !== 'boat' || !this.vehicles.room(a) || Math.hypot(a.x - c.x, a.z - c.z) > ENDS + REACH + 1) continue;
      const s = Math.sin(a.rot), k = Math.cos(a.rot), d = this.view.rigs.get(a.id)?.d, y = d?.y ?? this.island.height(a.x, a.z);
      const along = Math.min(Math.max(-(c.x - a.x) * s - (c.z - a.z) * k, -ENDS + HALF), ENDS - HALF), x = a.x - s * along, z = a.z - k * along;     // the nearest of its middle line
      if (Math.hypot(x - c.x, z - c.z) - HALF > REACH || Math.abs(y - feet) > 2.2) continue;
      const off = Math.max(0, this.v.set(x - c.x, y + 0.45 - c.y, z - c.z).normalize().angleTo(look) - 0.25);
      if (off < 0.75 && (!best || off < best.off)) best = { boat: a, at: { x, z }, off, y };
    }
    return best;
  }

  says({ boat: a }) {
    const whose = a.owner === this.vehicles.me() ? 'your' : `${this.vehicles.whose(a)}’s`;
    return { k: 'E', text: a.by ? `Climb into ${whose} boat` : `Take ${whose} boat`, note: a.by ? `${this.vehicles.nameOf(a.by) ?? 'Someone'} is at the helm` : undefined };
  }

  /** E. held: the key is being held down. True if it was ours to deal with. */
  use(held) {
    if (this.on) { if (!held) this.leave(); return true; }
    if (!this.target || held) return !!this.target;
    const c = this.camera.position;
    this.vehicles.getOn(this.target.boat.id, c.x, c.z);
    return true;
  }

  /** How fast it's going just now, whoever is driving. */
  get speed() { return this.float ? this.float.speed : this.view.rigs.get(this.on?.id)?.speed ?? 0; }

  leave() {
    if (this.to || this.t < MOUNT) return;
    if (Math.abs(this.speed) > CALM) { this.ui.toast(this.seat ? 'Wait till it slows down.' : 'Slow down first. S runs the motor astern.', { id: 'boat' }); return; }
    const d = this.pose();
    this.vehicles.getOff(this.on.id, d.x, d.z, d.yaw);
  }

  /** Space, on a bench. */
  helm() {
    if (!this.on || !this.seat || this.on.by || this.to || this.t < MOUNT || this.t - (this.askedAt ?? -9) < 1) return;
    this.askedAt = this.t;
    this.vehicles.takeHelm(this.on.id);
  }

  /** Something happened to one of them. */
  heard(e, a) {
    const me = this.vehicles.me();
    if (e.t === 'on' && e.by === me) this.begin(a, e.seat);
    if (e.t === 'helm' && e.by === me && a === this.on) { this.seat = 0; this.float = new Float(this.island, { x: a.x, z: a.z, yaw: a.rot }, this.controls.solids); this.controls.solids.age = 9; this.teach(); }
    if (e.t === 'off' && a === this.on && e.by === me) {
      if (this.controls.held !== this) { this.freed(); return; }
      this.to = this.beside(a); this.t = 0; this.from = this.seen();
    }
  }

  seen() { return { p: this.camera.position.clone(), yaw: this.controls.yaw, pitch: this.controls.pitch }; }

  begin(a, seat) {
    const { controls } = this;
    if (controls.held || controls.mode !== 'walk') { this.vehicles.getOff(a.id, a.x, a.z, a.rot); return; }       // gone flying or into a tent meanwhile
    this.on = a; this.seat = seat; this.to = null; this.t = 0; this.from = this.seen(); this.still = 9; this.yaw = null; this.askedAt = null;
    this.float = seat ? null : new Float(this.island, { x: a.x, z: a.z, yaw: a.rot }, controls.solids);
    controls.held = this; controls.autoRun = false;
    controls.solids.age = 9;                                // so that the one we're in is no longer in our way
    this.ui.prompt.hide();
    if (!seat) this.teach();
  }

  teach() { if (!this.taught) { this.taught = true; this.ui.toast('W and S for the throttle, A and D to steer.', { id: 'boat', time: 5000 }); } }

  /** Where to be, getting out: on the shore beside it if there's some within reach, else in the water over the side. */
  beside(a) {
    const { solids } = this.controls, d = this.pose(), s = Math.sin(d.yaw), c = Math.cos(d.yaw), seat = this.view.seats[this.seat];
    const local = (r, b) => ({ x: d.x + c * r + s * b, z: d.z - s * r + c * b });
    solids.gather(d.x, d.z);
    const spots = [];
    for (const r of [1.3, 1.9, 2.6]) for (const side of [-1, 1]) spots.push(local(side * r, seat.z));
    for (const b of [-ENDS - 0.9, -ENDS - 1.6]) spots.push(local(0, b));          // off the bow
    for (const r of [1.3, -1.3]) for (const b of [-1.2, 1.0]) spots.push(local(r, b));
    const dry = spots.find((p) => { const w = this.controls.swim?.water(p.x, p.z); return (!w || w.depth < 0.9) && Math.abs(this.island.height(p.x, p.z) - d.y) < 1.4 && !solids.push({ ...p }); });
    return dry ?? spots.find((p) => !solids.push({ ...p })) ?? spots[0];
  }

  /** Out at once, wherever we are. */
  freed() {
    const { controls } = this;
    this.on = this.float = this.to = this.from = null; this.seat = 0;
    controls.tilt = null;
    if (controls.held === this) { controls.held = null; controls.eye = 1.7; }
  }

  /** How it lies just now: { x, y, z, yaw, pitch, roll, speed }. */
  pose(dt = 0) { return this.view.pose(this.on, dt); }

  /** Where others should see us: as Net's self(), or null when we're not in one. At the helm, where the boat is; on a
   *  bench, where we're sitting. */
  self() {
    if (!this.on || this.to) return null;
    const d = this.pose();
    if (!this.seat) return { x: d.x, y: d.y, z: d.z, yaw: d.yaw, mode: 'boat' };
    const p = this.v.copy(this.view.seats[this.seat]).applyMatrix4(this.view.body(this.m, d));
    return { x: p.x, y: p.y, z: p.z, yaw: d.yaw, mode: 'aboard' };
  }

  // ------------------------------------------------------------ in it
  /** Controls.update hands over to this while we're in one. */
  move(p, want, dt, controls) {
    const k = controls.keys, has = (...c) => c.some((x) => k.has(x)), f = this.float, a = this.on;
    this.t += dt;
    if (f && !this.to) {
      const ready = this.t >= MOUNT;
      f.load = this.vehicles.aboard(a).length;
      f.step(dt, ready ? { go: (has('KeyW', 'ArrowUp') || controls.autoRun ? 1 : 0) - (has('KeyS', 'ArrowDown') ? 1 : 0), turn: (has('KeyD', 'ArrowRight') ? 1 : 0) - (has('KeyA', 'ArrowLeft') ? 1 : 0) } : {});
      Object.assign(a, { x: f.x, z: f.z, rot: f.yaw });
      if (f.bump > 1.2) controls.nudge(-Math.min(f.bump, 8) * 0.008, (Math.random() - 0.5) * 0.012 * Math.min(f.bump, 8));
      f.bump = 0;
    }
    if (this.seat && has('Space') && !a.by) this.helm();
    const d = this.pose(dt);
    // the view goes round with it. Look where you like; at the helm, once you stop looking about, it comes back to the way ahead
    if (!this.to) {
      const was = this.yaw ?? d.yaw, turned = turnBack(d.yaw - was);
      controls.yaw += turned;
      const moved = Math.abs(controls.yaw - (this.lookYaw ?? controls.yaw) - turned) + Math.abs(controls.pitch - (this.lookPitch ?? controls.pitch));
      this.still = moved > 1e-5 ? 0 : this.still + dt;
      const aside = turnBack(controls.yaw - d.yaw), back = !this.seat && this.still > 1.5 && Math.abs(d.speed) > 2 ? 1 - Math.exp(-dt * 2) : 0;
      controls.yaw = d.yaw + Math.min(Math.max(aside, -2.9), 2.9) * (1 - back);
      controls.pitch += (AHEAD - controls.pitch) * back;
      this.lookYaw = controls.yaw; this.lookPitch = controls.pitch;
    }
    this.yaw = d.yaw;
    // sit: the place exactly, the boat's tilt in part (one keeps one's head up)
    this.view.body(this.m, d);
    this.view.eye(this.seat, p).applyMatrix4(this.m);
    const tilt = (controls.tilt ??= new THREE.Quaternion()), lean = this.q.setFromEuler(this.e.set(d.pitch * 0.7, d.yaw, d.roll * 0.5));
    tilt.copy(lean).multiply(new THREE.Quaternion().setFromAxisAngle(THREE.Object3D.DEFAULT_UP, -d.yaw));
    controls.eye = 1.18;

    const u = ease(Math.min(this.t / MOUNT, 1)), from = this.from;
    if (this.to) {
      const g = this.v.set(this.to.x, this.controls.footing(this.to.x, this.to.z) + 1.7, this.to.z);
      p.copy(from.p).lerp(g, u); p.y += 0.25 * Math.sin(Math.PI * u);
      tilt.slerp(this.q.identity(), u);
      if (u >= 1) this.freed();
    } else if (from) {
      p.lerp(from.p, 1 - u); p.y += 0.25 * Math.sin(Math.PI * u);
      tilt.slerp(this.q.identity(), 1 - u);
      if (dt > 0) {                                         // and turn to face the way it does
        const turn = turnBack(d.yaw - controls.yaw), by = 1 - Math.exp(-dt * 6);
        controls.yaw += turn * by; controls.pitch += (AHEAD - controls.pitch) * by;
        this.lookYaw = controls.yaw; this.lookPitch = controls.pitch;
      }
      if (u >= 1) this.from = null;
    }
  }

  /** Every frame, whatever we're doing. */
  update(dt) {
    const a = this.on, me = this.vehicles.me();
    if (a && (this.controls.held !== this || this.vehicles.all.get(a.id) !== a || (!this.to && this.vehicles.seatOf(me)?.v !== a))) {
      const d = this.float, ours = this.vehicles.all.get(a.id) === a && this.vehicles.seatOf(me)?.v === a;      // put somewhere else (a viewpoint), or it's gone
      this.freed();
      if (ours) this.vehicles.getOff(a.id, d?.x ?? a.x, d?.z ?? a.z, d?.yaw ?? a.rot);
    }
    const want = this.on && !this.to ? Math.min(Math.abs(this.speed) / TOP, 1.2) ** 1.5 * WIDER : 0;
    this.wide += (want - this.wide) * (1 - Math.exp(-dt * 3));
  }

  /** How much wider the view is just now, in degrees (rides.js puts it together with the ATV's). */
  get widen() { return this.wide < 0.02 ? 0 : this.wide; }

  /** What to say while in one: how to get out, once it's slow; on a bench, how to take the helm if nobody has it. */
  saying() {
    if (this.to || this.from) return null;
    const free = this.seat && !this.on.by;
    if (Math.abs(this.speed) > 0.6) return free ? { k: 'Space', text: 'Take the helm' } : null;
    return { k: 'E', text: 'Get out', note: free ? 'Space: take the helm' : undefined };
  }

  /** The ones nobody is driving as things in the way, for solids.js. */
  static walls(vehicles) { return [...vehicles.all.values()].filter((a) => a.kind === 'boat' && !a.by).map((a) => ({ x: a.x, z: a.z, r: Math.hypot(HALF, ENDS), rot: a.rot, hw: HALF, hl: ENDS })); }
}
