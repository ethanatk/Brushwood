// Walking, swimming (game/swim.js) and flying. Click the view to take the mouse; Esc gives it back.
import * as THREE from 'three';

const WALK = 3.6;              // m/s, an easy walking pace
const RUN = 6;                 // m/s, a hard run (about 13 mph)

export class Controls {
  constructor(camera, canvas, heightAt) {
    this.camera = camera; this.canvas = canvas; this.heightAt = heightAt;
    this.yaw = 0; this.pitch = 0;
    this.mode = 'walk';
    this.autoRun = false;      // R: keep moving forward until R, W or S
    this.capsLock = false;     // swaps running and walking on foot
    this.keys = new Set();
    this.vel = new THREE.Vector3();
    this.eye = 1.7;
    this.kneel = false;        // down on one knee, to drive a peg
    this.held = null;          // { move(p, want, dt, controls) }: something else has hold of us (a tent, from inside; an ATV)
    this.paused = false;       // a menu is open: the keys are its, not ours
    this.onChange = () => {};
    this.solids = null;        // what can't be walked through (game/solids.js)
    this.swim = null;          // how water holds and slows us (game/swim.js)
    this.jolt = { pitch: 0, yaw: 0 };   // a knock to the view, which settles by itself
    this.tilt = null;          // a quaternion: how far what we're riding leans the view
    this.sens = 1;             // mouse speed, times the usual (Options)
    this.invert = false;       // mouse up looks down (Options)

    canvas.addEventListener('click', () => { if (document.pointerLockElement !== canvas) canvas.requestPointerLock(); });
    document.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== canvas) return;
      const k = 0.0022 * this.sens;
      this.yaw -= e.movementX * k;
      this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch - e.movementY * k * (this.invert ? -1 : 1)));
    });
    // Caps Lock's real state rides on every key and mouse event, so it stays right even if it was on at load
    const caps = (e) => { if (e.getModifierState) this.capsLock = e.getModifierState('CapsLock'); };
    addEventListener('keyup', caps);
    addEventListener('mousedown', caps);
    addEventListener('keydown', (e) => {
      caps(e);
      if (this.paused || e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      this.keys.add(e.code);
      if (e.code === 'KeyF') this.setMode(this.mode === 'walk' ? 'fly' : 'walk');
      if (e.code === 'KeyR' && !e.repeat) this.autoRun = !this.autoRun;
      if (e.code === 'KeyW' || e.code === 'KeyS' || e.code === 'ArrowUp' || e.code === 'ArrowDown') this.autoRun = false;   // taking over stops it
      if (e.code === 'Space' && (this.mode === 'fly' || this.held || this.swimming)) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
  }

  /** Stop where we are while a menu is open. */
  pause(on) { this.paused = on; this.keys.clear(); this.autoRun = false; }

  setMode(m) { if (this.held) return; this.mode = m; this.vel.set(0, 0, 0); this.onChange(m); }

  get swimming() { return !!this.swim?.on; }

  /** How high the feet are, standing at (x, z), or afloat there. */
  footing(x, z) { return this.swim ? this.swim.footing(x, z) : this.heightAt(x, z); }

  /** Put the camera at p, looking toward `at`. */
  place(p, at, mode = this.mode) {
    this.held = this.tilt = null; this.eye = 1.7;
    this.swim?.reset();
    this.camera.position.copy(p);
    const d = new THREE.Vector3().subVectors(at, p).normalize();
    this.yaw = Math.atan2(-d.x, -d.z);
    this.pitch = Math.asin(Math.max(-1, Math.min(1, d.y)));
    this.setMode(mode);
    this.apply();
  }

  nudge(pitch, yaw = 0) { this.jolt.pitch += pitch; this.jolt.yaw += yaw; }

  apply() {
    this.camera.rotation.set(this.pitch + this.jolt.pitch, this.yaw + this.jolt.yaw, 0, 'YXZ');
    if (this.tilt) this.camera.quaternion.premultiply(this.tilt);
  }

  /** On foot, in steps short enough not to pass through a trunk at a run. Brushing past one slides round it. */
  walk(p, dt) {
    this.solids.update(p, dt);
    const s = this.swim, k = s ? s.surge() : 1, cx = s ? s.carry.x : 0, cz = s ? s.carry.z : 0;      // a stroke's own rhythm, and the current
    const mx = this.vel.x * k + cx, mz = this.vel.z * k + cz, n = Math.max(1, Math.ceil((Math.hypot(mx, mz) * dt) / 0.15)), x = p.x, z = p.z;
    let hit = false;
    for (let i = 0; i < n; i++) { p.x += (mx * dt) / n; p.z += (mz * dt) / n; hit = this.solids.push(p, undefined, s?.over) || hit; }
    if (!hit || dt <= 0) return;
    const vx = (p.x - x) / dt - cx, vz = (p.z - z) / dt - cz, was = this.vel.length(), now = Math.hypot(vx, vz);
    this.vel.set(vx, 0, vz).multiplyScalar(now > was ? was / now : 1);       // being pushed out never speeds you up
  }

  update(dt) {
    const k = this.keys, fly = this.mode === 'fly';
    const fwd = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    if (fly) fwd.set(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
    const want = new THREE.Vector3();
    if (k.has('KeyW') || k.has('ArrowUp') || this.autoRun) want.add(fwd);
    if (k.has('KeyS') || k.has('ArrowDown')) want.sub(fwd);
    if (k.has('KeyD') || k.has('ArrowRight')) want.add(right);
    if (k.has('KeyA') || k.has('ArrowLeft')) want.sub(right);
    if (fly && k.has('Space')) want.y += 1;
    if (fly && k.has('KeyC')) want.y -= 1;
    if (want.lengthSq() > 0) want.normalize();
    const shift = k.has('ShiftLeft') || k.has('ShiftRight');
    // on foot W runs and Shift walks; Caps Lock swaps the two
    const running = shift === this.capsLock;
    const land = running ? RUN : WALK;
    const speed = fly ? (shift ? 260 : 45) : this.swim ? this.swim.pace(land, running, want.dot(fwd)) : land;
    this.vel.lerp(want.multiplyScalar(speed), 1 - Math.exp(-dt * (fly ? 3 : this.swimming ? 2.4 : 10)));
    const p = this.camera.position;
    if (this.held) {
      this.vel.set(0, 0, 0);
      this.swim?.reset();
      this.held.move(p, want.clampLength(0, 1), dt, this);
      this.settle(dt);
      return;
    }
    this.eye += ((this.kneel && !fly ? 1.05 : 1.7) - this.eye) * (1 - Math.exp(-dt * 8));
    if (fly || !this.solids) p.addScaledVector(this.vel, dt);
    else this.walk(p, dt);
    const ground = this.heightAt(p.x, p.z);
    if (fly) { p.y = Math.max(p.y, Math.max(ground, 0) + 1.5); this.swim?.reset(); }
    else if (!this.swim) p.y = ground + this.eye;
    else p.y = Math.max(this.swim.settle(p.x, p.z, dt, this.vel.length(), p.y - this.eye) + this.eye, this.swim.brim(p.x, p.z, fwd.x, fwd.z));
    this.settle(dt);
  }

  settle(dt) {
    const k = Math.exp(-dt * 11);
    this.jolt.pitch *= k; this.jolt.yaw *= k;
    this.apply();
  }
}
