// The player's side of ATVs: calling yours, getting on and off, and driving.
//   V brings yours to you · E at one that stands empty: get on; E again, once stopped: get off
//   riding: W and S go, slow and back up · A and D steer · Space is the hand brake · R keeps going · the mouse looks about
import * as THREE from 'three';
import { Drive, TOP, lie, surface } from './drive.js';

const REACH = 2.3;                      // m from your feet to its middle line
const EYE = new THREE.Vector3(0, 1.58, 0.42);       // where your eyes are, on it (a little back, so that you see the bars)
const AHEAD = -0.2;                     // radians: how far down you look, left alone
const CALM = 2.5;                       // m/s: no getting off any faster than this
const MOUNT = 0.45;                     // s to swing a leg over
const WIDER = 8;                        // degrees the view widens at full speed
const WHY = { wet: 'No dry ground for it there.', steep: 'Too steep for it there.', full: 'No room for it there.', taken: 'Someone got there first.', ridden: 'Someone is riding your ATV.', on: 'You’re already on it.' };
const turnBack = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (t) => t * t * (3 - 2 * t);

export class AtvHands {
  /** view: AtvView. going(): how good the going is, 0..1. */
  constructor({ camera, controls, atvs, view, ui, island, going }) {
    Object.assign(this, { camera, controls, atvs, view, ui, island, going });
    this.target = null;                 // the one being looked at: { atv, off }
    this.on = null;                     // the one we're riding
    this.drive = null;
    this.t = 0; this.from = null;       // on the way on or off: s so far, and the view we came from
    this.to = null;                     // getting off: where we'll stand
    this.still = 0;                     // s since the mouse last moved
    this.fov = camera.fov; this.wide = 0;
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.v = new THREE.Vector3();
    atvs.onNo = (why) => { this.asked = false; if (!this.quiet) ui.toast(WHY[why] ?? 'That didn’t work.', { id: 'atv' }); };
    ui.keys.set('KeyV', { toggle: () => this.bring() });
  }

  // ------------------------------------------------------------ calling it
  /** quiet: not asked for by the player, so nothing is said (the one you start with). */
  bring(quiet = false) {
    if (this.controls.held) { if (this.on) this.ui.toast(WHY.on, { id: 'atv' }); return; }
    const c = this.camera.position, at = this.atvs.placeNear(c.x, c.z, this.controls.yaw);
    this.quiet = quiet;
    if (at) { this.asked = true; this.atvs.bring(at); } else if (!quiet) this.ui.toast(this.controls.swimming ? 'Your ATV can’t come to you out here. Swim to shore first.' : 'No room for your ATV here. Try somewhere flatter and more open.', { id: 'atv', time: 3500 });
  }

  // ------------------------------------------------------------ on and off
  /** The empty one in front of us, within reach: { atv, off } (off: radians from the middle of the view), or null. */
  find(look) {
    const c = this.camera.position, feet = c.y - this.controls.eye;
    let best = null;
    for (const a of this.atvs.all.values()) {
      if (a.by || Math.hypot(a.x - c.x, a.z - c.z) > REACH + 1) continue;
      const y = surface(this.island, a.x, a.z).y, s = Math.sin(a.rot), k = Math.cos(a.rot);
      const along = Math.min(Math.max((a.x - c.x) * s + (a.z - c.z) * k, -0.8), 0.8), x = a.x - s * along, z = a.z - k * along;      // the nearest of its middle line
      if (Math.hypot(x - c.x, z - c.z) > REACH || Math.abs(y - feet) > 1.6) continue;
      const off = Math.max(0, this.v.set(x - c.x, y + 0.75 - c.y, z - c.z).normalize().angleTo(look) - 0.12);
      if (off < 0.7 && (!best || off < best.off)) best = { atv: a, off, y };
    }
    return best;
  }

  says({ atv: a }) { return { k: 'E', text: a.owner === this.atvs.me() ? 'Ride your ATV' : `Ride ${this.atvs.whose(a)}’s ATV` }; }

  /** E. held: the key is being held down. True if it was ours to deal with. */
  use(held) {
    if (this.on) { if (!held) this.leave(); return true; }
    if (!this.target || held) return !!this.target;
    const c = this.camera.position;
    this.atvs.getOn(this.target.atv.id, c.x, c.z);
    return true;
  }

  leave() {
    if (this.to || this.t < MOUNT) return;
    const d = this.drive;
    if (Math.abs(d.speed) > CALM || !d.grounded) { this.ui.toast('Stop first. Space is the hand brake.', { id: 'atv' }); return; }
    this.atvs.getOff(this.on.id, d.x, d.z, d.yaw);
  }

  /** Something happened to one of them. */
  heard(e, a) {
    const me = this.atvs.me();
    if (e.t === 'here' && a.owner === me && this.asked) { this.asked = false; if (!this.quiet) this.ui.toast('Your ATV is here.', { id: 'atv' }); }
    if (e.t === 'on' && e.by === me) this.begin(a);
    if (e.t === 'off' && a === this.on) {
      if (this.controls.held !== this) { this.freed(); return; }
      this.to = this.beside(a); this.t = 0; this.from = this.seen();
    }
  }

  seen() { return { p: this.camera.position.clone(), yaw: this.controls.yaw, pitch: this.controls.pitch }; }

  begin(a) {
    const { controls } = this;
    if (controls.held || controls.mode !== 'walk') { this.atvs.getOff(a.id, a.x, a.z, a.rot); return; }       // gone flying or into a tent meanwhile
    this.on = a; this.to = null; this.t = 0; this.from = this.seen(); this.still = 9;
    this.drive = new Drive(this.island, { x: a.x, z: a.z, yaw: a.rot }, controls.solids);
    controls.held = this; controls.autoRun = false;
    controls.solids.age = 9;                                // so that the one we're on is no longer in our way
    this.ui.prompt.hide();
    document.body.classList.add('riding');                  // the pack's bar makes way for the display (style.css)
    if (!this.taught) { this.taught = true; this.ui.toast('W and S to drive, A and D to steer, Space to skid.', { id: 'atv', time: 5000 }); }
  }

  /** Where to stand, getting off: to the left if there's room, else another side. */
  beside(a) {
    const { solids } = this.controls, s = Math.sin(a.rot), c = Math.cos(a.rot), on = lie(this.island, a.x, a.z, a.rot), far = on.depth > 0 ? 1.4 : 0.8;      // (afloat, it's a drop into the water)
    solids.gather(a.x, a.z);
    const spots = [[-1.1, 0.1], [1.1, 0.1], [0, 1.5], [0, -1.6]].map(([r, b]) => ({ x: a.x + c * r + s * b, z: a.z - s * r + c * b }));
    return spots.find((p) => Math.abs(this.controls.footing(p.x, p.z) - on.y) < far && !solids.push({ ...p })) ?? spots[0];
  }

  /** Off at once, wherever we are. */
  freed() {
    const { controls } = this;
    this.on = this.drive = this.to = this.from = null;
    controls.tilt = null;
    document.body.classList.remove('riding');
    if (controls.held === this) { controls.held = null; controls.eye = 1.7; }
  }

  /** Where others should see us: as Net's self(), or null when we're not riding. */
  self() { const d = this.drive; return d && !this.to ? { x: d.x, y: d.y, z: d.z, yaw: d.yaw, mode: 'atv' } : null; }

  // ------------------------------------------------------------ riding
  /** Controls.update hands over to this while we're on it. */
  move(p, want, dt, controls) {
    const d = this.drive, k = controls.keys, has = (...c) => c.some((x) => k.has(x));
    this.t += dt;
    if (!this.to) {
      const ready = this.t >= MOUNT, was = d.yaw;
      d.step(dt, ready ? {
        go: (has('KeyW', 'ArrowUp') || controls.autoRun ? 1 : 0) - (has('KeyS', 'ArrowDown') ? 1 : 0),
        turn: (has('KeyD', 'ArrowRight') ? 1 : 0) - (has('KeyA', 'ArrowLeft') ? 1 : 0), skid: has('Space'), hold: this.going(),
      } : {});
      Object.assign(this.on, { x: d.x, z: d.z, rot: d.yaw });
      if (d.bump > 1.5) controls.nudge(-Math.min(d.bump, 10) * 0.006, (Math.random() - 0.5) * 0.01 * Math.min(d.bump, 10));
      if (d.thump > 5) controls.nudge(-Math.min(d.thump - 5, 8) * 0.006);       // (the springs take the rest)
      d.bump = d.thump = 0;
      // the view goes round with it. Look where you like; once you stop looking about, it comes back to the way ahead
      controls.yaw += d.yaw - was;
      const moved = Math.abs(controls.yaw - (this.yaw ?? controls.yaw) - (d.yaw - was)) + Math.abs(controls.pitch - (this.pitch ?? controls.pitch));
      this.still = moved > 1e-5 ? 0 : this.still + dt;
      const aside = turnBack(controls.yaw - d.yaw), back = this.still > 1.2 && Math.abs(d.speed) > 2 ? 1 - Math.exp(-dt * 2.5) : 0;
      controls.yaw = d.yaw + Math.min(Math.max(aside, -2.6), 2.6) * (1 - back);
      controls.pitch += (AHEAD - controls.pitch) * back;
      this.yaw = controls.yaw; this.pitch = controls.pitch;
    }
    // sit: the place exactly, the tilt in part (a rider keeps their head up)
    this.view.body(this.m, d);
    p.copy(EYE).applyMatrix4(this.m); p.y += d.eyes.up;
    const tilt = (controls.tilt ??= new THREE.Quaternion()), lean = this.q.setFromEuler(new THREE.Euler(d.eyes.pitch * 0.8, d.yaw, d.eyes.roll * 0.35, 'YXZ'));
    tilt.copy(lean).multiply(new THREE.Quaternion().setFromAxisAngle(THREE.Object3D.DEFAULT_UP, -d.yaw));
    controls.eye = EYE.y;

    const u = ease(Math.min(this.t / MOUNT, 1)), f = this.from;
    if (this.to) {
      const g = this.v.set(this.to.x, this.controls.footing(this.to.x, this.to.z) + 1.7, this.to.z);
      p.copy(f.p).lerp(g, u); p.y += 0.12 * Math.sin(Math.PI * u);
      tilt.slerp(this.q.identity(), u);
      if (u >= 1) this.freed();
    } else if (f) {
      p.lerp(f.p, 1 - u); p.y += 0.14 * Math.sin(Math.PI * u);
      tilt.slerp(this.q.identity(), 1 - u);
      if (dt > 0) {                                         // and turn to face the way it does
        const turn = turnBack(d.yaw - controls.yaw), by = 1 - Math.exp(-dt * 8);
        controls.yaw += turn * by; controls.pitch += (AHEAD - controls.pitch) * by;
        this.yaw = controls.yaw; this.pitch = controls.pitch;
      }
      if (u >= 1) this.from = null;
    }
  }

  /** Every frame, whatever we're doing. */
  update(dt) {
    if (this.on && (this.controls.held !== this || !this.atvs.all.has(this.on.id) || (!this.to && this.on.by !== this.atvs.me()))) {
      const a = this.on, d = this.drive, ours = this.atvs.all.get(a.id) === a && a.by === this.atvs.me();      // put somewhere else (a viewpoint), or it's gone
      this.freed();
      if (ours) this.atvs.getOff(a.id, d.x, d.z, d.yaw);
    }
    const want = this.on && !this.to ? Math.min(Math.abs(this.drive.speed) / TOP, 1.2) ** 1.5 * WIDER : 0;
    this.wide += (want - this.wide) * (1 - Math.exp(-dt * 3));
    const fov = this.fov + (this.wide < 0.02 ? 0 : this.wide);
    if (Math.abs(this.camera.fov - fov) > 1e-3) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
  }

  /** What to say while riding: how to get off, once it has stopped. */
  saying() { return !this.to && !this.from && Math.abs(this.drive.speed) < 0.5 ? { k: 'E', text: 'Get off' } : null; }

  /** The standing ones as things in the way, for solids.js. */
  static walls(atvs) { return [...atvs.all.values()].filter((a) => !a.by).map((a) => ({ x: a.x, z: a.z, r: 1.15, rot: a.rot, hw: 0.5, hl: 0.95 })); }
}
