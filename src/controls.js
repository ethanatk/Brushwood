// Walking, jumping (game/jump.js), swimming (game/swim.js), climbing (game/climb.js) and flying. Click the view to take
// the mouse; / gives it back (ui/ui.js).
import * as THREE from 'three';
import { Jump, STEEP } from './game/jump.js';
import { ACROSS, DOWN, HOLD, LET_GO, SEE, UP, across, barred, hang, rock, tall } from './game/climb.js';

const WALK = 3.6;              // m/s, an easy walking pace
const RUN = 6;                 // m/s, a hard run (about 13 mph)
const AIRBORNE = 1.8;          // 1/s: how much say one has in where one goes, in the air (10 on the ground)
const SCRAMBLE = 0.6;          // the slope (rise over run, about 31°) beyond which going up it slows you, more and more up to
const LABOR = 1.2;             // this one (about 50°); steeper still, you gain height no faster than you do on this
const RISE = 5;                // m/s: up a step quicker than this, the knees bend, and the view follows after
const PUSH = 2.2;              // m/s: letting go of rock, how hard one pushes off from it
const CLEAR = 0.45;            // m the eyes are kept from the ground as drawn: the camera draws nothing nearer than 0.3 m,
                               // and the corners of what it does draw reach 0.42 m, so any nearer and the rock shows a hole
const NIGH = 0.34;             // m the eyes are kept from the rock of a ledge
const AROUND = [[0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const ASIDE = [[1, 0, 0], [0.7, -0.7, 0], [0, -1, 0], [0.7, 0, 0.7], [0.7, 0, -0.7], [0, 0, 1], [0, 0, -1], [0, -0.7, 0.7], [0, -0.7, -0.7], [0.7, 0.7, 0], [0, 1, 0], [-1, 0, 0]];      // which ways to draw aside: out, up, along

const smooth = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };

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
    this.lift = 1;             // how much faster you run and swim, well fed (game/cookHands.js)
    this.kneel = false;        // down on one knee, to drive a peg
    this.held = null;          // { move(p, want, dt, controls) }: something else has hold of us (a tent, from inside; an ATV)
    this.rooted = false;       // standing where we are, a fishing line out: we can look about, not move
    this.paused = false;       // a menu is open: the keys are its, not ours
    this.onChange = () => {};
    this.solids = null;        // what can't be walked through (game/solids.js)
    this.swim = null;          // how water holds and slows us (game/swim.js)
    this.jump = new Jump();    // up in the air: jumped, or fallen off something
    this.feet = null;          // m: how high the feet were, last frame (null: just put here)
    this.climbing = false;     // holding on to a rock face (game/climb.js)
    this.face = { x: 0, z: 1, s: 0 };   // climbing: which way is up the rock, and how steep it is (rise over run)
    this.climbSpeed = 0;       // m/s along the rock, climbing (less than 0: down it)
    this.upward = 1;           // the way we last went on it: 1 up, -1 down
    this.knocked = 0;          // s till another knock against a rock is felt, carried by a river
    this.letGo = 0;            // s till we'll take hold of rock again
    this.base = new THREE.Vector3();    // where the feet are: on a rock face, the view leans out from over them
    this.off = new THREE.Vector3();     // how far the view is from over the feet just now
    this.lean = 0;             // 0..1: how far the view has gone toward leaning out from the rock
    this.out = { x: 0, y: 0, z: 0 };    // where it leans out to, from over the feet, on the rock last climbed
    this.g = {}; this.g2 = {};
    this.cave = null;          // whether we're in one, and what's underfoot and in the way there (game/caving.js)
    this.ledges = null;        // the ledges on the cliffs (world/ledges.js): in the way of climbers, and to stand on
    this.resting = false;      // standing on one
    this.rested = 0;           // s for which we'll still take hold of the bare rock, having walked off the end of one
    this.stopped = 0;          // s for which one has been in our way, climbing
    this.shy = new THREE.Vector3();     // how far the view has drawn aside from the rock of one
    this.ground = null;        // the ground as it's drawn (world/ground.js), to keep the eyes out of
    this.jolt = { pitch: 0, yaw: 0 };   // a knock to the view, which settles by itself
    this.tilt = null;          // a quaternion: how far what we're riding leans the view
    this.sens = 1;             // mouse speed, times the usual (Options)
    this.invert = false;       // mouse up looks down (Options)
    this.zoom = 1;             // how much binoculars magnify: the mouse turns the view by that much less (game/binoculars.js)
    this.most = Infinity;      // m/s: and no faster than this on foot, with them up

    canvas.addEventListener('click', () => { if (document.pointerLockElement !== canvas) canvas.requestPointerLock(); });
    document.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== canvas) return;
      const k = (0.0022 * this.sens) / this.zoom;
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
      if (e.code === 'Backslash' && !e.repeat) this.setMode(this.mode === 'walk' ? 'fly' : 'walk');
      if (e.code === 'KeyR' && !e.repeat) this.autoRun = !this.autoRun;
      if (e.code === 'KeyW' || e.code === 'KeyS' || e.code === 'ArrowUp' || e.code === 'ArrowDown') this.autoRun = false;   // taking over stops it
      if (e.code === 'Space') e.preventDefault();
      if (e.code === 'Space' && !e.repeat && this.mode === 'walk' && !this.held && !this.swimming && !this.kneel && !this.rooted) this.jump.ask();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
  }

  /** Stop where we are while a menu is open. */
  pause(on) { this.paused = on; this.keys.clear(); this.autoRun = false; }

  setMode(m) { if (this.held) return; this.mode = m; this.vel.set(0, 0, 0); this.jump.stop(); this.feet = null; this.climbing = false; this.onChange(m); }

  get swimming() { return !!this.swim?.on; }

  /** Off the ground: jumping or falling. */
  get airborne() { return this.jump.on; }

  /** How high the feet are, standing at (x, z), or afloat there. */
  footing(x, z) { return this.swim ? this.swim.footing(x, z) : this.heightAt(x, z); }

  /** Put the camera at p, looking toward `at`. */
  place(p, at, mode = this.mode) {
    this.held = this.tilt = null; this.eye = 1.7;
    this.swim?.reset(); this.jump.stop(); this.feet = null;
    this.climbing = this.resting = false; this.rested = 0; this.off.set(0, 0, 0); this.shy.set(0, 0, 0); this.lean = 0;
    this.camera.position.copy(p);
    const d = new THREE.Vector3().subVectors(at, p).normalize();
    this.yaw = Math.atan2(-d.x, -d.z);
    this.pitch = Math.asin(Math.max(-1, Math.min(1, d.y)));
    this.setMode(mode);
    this.cave?.at(p.x, p.y - this.eye, p.z);
    this.base.set(p.x, p.y - this.eye, p.z);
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
    let hit = false, bar = false;
    const over = this.jump.on ? this.jump.y : s?.over;                                              // jumping over what's low enough
    const c = this.cave;
    for (let i = 0; i < n; i++) {
      const x = p.x, z = p.z;
      p.x += (mx * dt) / n; p.z += (mz * dt) / n;
      hit = this.solids.push(p, undefined, over, !!c?.inside) || hit;
      if (c) hit = c.step(p, x, z, this.jump.on) || hit;
      if (this.ledges && !c?.inside && this.byLedge(p, x, z)) hit = bar = true;
    }
    this.stopped = bar && this.climbing ? this.stopped + dt : 0;
    if (!hit || dt <= 0) return;
    if (s?.on) {                                                                                     // carried into a rock
      const lost = Math.hypot(mx, mz) - Math.hypot(p.x - x, p.z - z) / dt;
      if (lost > 1.2 && this.knocked <= 0) { this.knocked = 0.8; this.nudge(-0.012 * Math.min(lost, 4), (Math.random() - 0.5) * 0.03 * Math.min(lost, 4)); s.onSplash(Math.min(lost, 3) * 0.8); }
    }
    const vx = (p.x - x) / dt - cx, vz = (p.z - z) / dt - cz, was = this.vel.length(), now = Math.hypot(vx, vz);
    this.vel.set(vx, 0, vz).multiplyScalar(now > was ? was / now : 1);       // being pushed out never speeds you up
  }

  update(dt) {
    const k = this.keys, fly = this.mode === 'fly', p = this.camera.position;
    p.sub(this.off); this.off.set(0, 0, 0);          // back over the feet: on a rock face, the view leans out from them
    this.cave?.at(p.x, this.jump.on ? this.jump.y : this.feet ?? p.y - this.eye, p.z);
    this.letGo = Math.max(this.letGo - dt, 0); this.knocked = Math.max(this.knocked - dt, 0);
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
    if (this.rooted) { want.set(0, 0, 0); this.autoRun = false; }
    if (want.lengthSq() > 0) want.normalize();
    const dir = want.clone();
    const shift = k.has('ShiftLeft') || k.has('ShiftRight');
    // on foot W runs and Shift walks; Caps Lock swaps the two
    const running = shift === this.capsLock;
    const foot = !fly && !this.held && !!this.solids && !!this.swim;       // on our own two feet, where there's rock to climb
    if (!foot) this.climbing = this.resting = false;
    if (this.climbing) this.stillOn(p, dt);
    if (this.climbing && this.jump.want > 0) this.release();
    let land = running ? RUN * this.lift : WALK;
    land = Math.min(land, this.most);
    if (foot && !this.climbing && !this.jump.on && !this.swimming) land *= this.scramble(p, dir);
    const speed = fly ? (shift ? 260 : 45) : this.swim ? this.swim.pace(land, running, want.dot(fwd)) * (this.swimming ? this.lift : 1) : land;
    if (this.climbing) this.climb(dir, dt);
    else this.vel.lerp(want.multiplyScalar(speed), 1 - Math.exp(-dt * (fly ? 3 : this.swimming ? 2.4 : this.jump.on ? AIRBORNE : 10)));
    const x0 = p.x, z0 = p.z, y0 = this.feet;
    this.rested = this.resting ? 0.5 : Math.max(this.rested - dt, 0);
    if (this.held) {
      this.vel.set(0, 0, 0);
      this.swim?.reset(); this.jump.stop(); this.feet = null; this.climbing = false; this.lean = 0;
      this.held.move(p, want.clampLength(0, 1), dt, this);
      this.base.set(p.x, p.y - this.eye, p.z);
      this.settle(dt);
      return;
    }
    this.eye += ((this.kneel && !fly ? 1.05 : fly || !this.swim ? 1.7 : this.swim.eye(1.7)) - this.eye) * (1 - Math.exp(-dt * 8));
    if (fly || !this.solids) p.addScaledVector(this.vel, dt);
    else this.walk(p, dt);
    if (foot && !this.climbing && !this.jump.on && !this.swimming && this.feet !== null) this.takeHold(p, x0, z0, fwd);
    if (this.rested > 0 && foot && !this.climbing && !this.swimming) this.offLedge(p);
    const ground = this.heightAt(p.x, p.z);
    if (fly) { p.y = Math.max(p.y, Math.max(ground, 0) + 1.5); this.swim?.reset(); this.jump.stop(); this.feet = null; }
    else if (!this.swim) p.y = ground + this.eye;
    else if (this.climbing) {
      this.swim.reset(); this.jump.stop();
      this.eye = Math.max(this.eye - Math.max(ground - (y0 ?? ground) - RISE * dt, 0), 0.9);          // up on to a ledge from beside it: the knees bend
      this.feet = ground; p.y = ground + this.eye;
      this.climbed(p.x - x0, ground - (y0 ?? ground), p.z - z0, dt);
    } else {
      p.y = this.feetAt(p, dt, ground, Math.hypot(p.x - x0, p.z - z0)) + this.eye;
      if (foot && this.jump.on) this.grab(p, ground, dir);
      if (foot && this.jump.on) this.slide(p, ground);
    }
    this.base.set(p.x, p.y - this.eye, p.z);
    if (!fly) this.leanOut(p, dt); else this.lean = 0;
    if (foot) { this.keepClear(p); this.keepOffLedges(p, dt); }
    this.settle(dt);
  }

  /** Keep the eyes CLEAR of the ground as drawn, wherever a steep face comes close by them, as at the foot of a cliff:
   *  the view only (it moves back again next frame), the feet staying where they are. */
  keepClear(p) {
    const g = this.ground, c = this.cave;
    c?.keepOff(p, CLEAR, this.off);
    if (!g || c?.inside) return;
    for (let n = 0; n < 3; n++) {
      if (c?.open(p.x, p.z)) return;
      const under = g.height(p.x, p.z);
      if (p.y < under + CLEAR) { this.off.y += under + CLEAR - p.y; p.y = under + CLEAR; }
      const q = g.nearest(p.x, p.y, p.z, CLEAR);
      if (!(q.d < CLEAR - 1e-3) || q.d < 1e-6 || c?.open(q.x, q.z)) return;
      const k = (CLEAR - q.d) / q.d, dx = (p.x - q.x) * k, dy = (p.y - q.y) * k, dz = (p.z - q.z) * k;
      p.x += dx; p.y += dy; p.z += dz;
      this.off.x += dx; this.off.y += dy; this.off.z += dz;
    }
  }

  // ---- ledges on the cliffs (world/ledges.js)

  /** Keep the eyes out of the rock of ledges too, drawing the view aside to the nearest place that's clear of it: gently, but never through the rock. */
  keepOffLedges(p, dt) {
    const L = this.ledges, s = this.shy;
    if (!L || this.cave?.inside || (!L.about(p.x, p.z).length && s.lengthSq() < 1e-6)) { s.set(0, 0, 0); return; }
    const by = (x, y, z) => { for (const [a, b, c] of AROUND) if (L.solid(x + a * NIGH, y + b * NIGH, z + c * NIGH)) return true; return false; };
    let tx = 0, ty = 0, tz = 0;
    if (by(p.x, p.y, p.z)) {
      const g = this.ground, f = this.climbing ? this.face : { x: Math.sin(this.yaw) * -1, z: Math.cos(this.yaw) * -1 };      // out from the rock first, or back from what we face
      search: for (const r of [0.08, 0.16, 0.25, 0.35, 0.5, 0.7, 0.95, 1.25]) for (const [out, up, side] of ASIDE) {
        const x = (-f.x * out - f.z * side) * r, y = up * r, z = (-f.z * out + f.x * side) * r;
        if (by(p.x + x, p.y + y, p.z + z) || (g && (p.y + y < g.height(p.x + x, p.z + z) + NIGH || g.nearest(p.x + x, p.y + y, p.z + z, NIGH).d < NIGH))) continue;
        tx = x; ty = y; tz = z;
        break search;
      }
    }
    const k = 1 - Math.exp(-dt * 12);
    s.x += (tx - s.x) * k; s.y += (ty - s.y) * k; s.z += (tz - s.z) * k;
    if (L.solid(p.x + s.x, p.y + s.y, p.z + s.z)) s.set(tx, ty, tz);
    p.add(s); this.off.add(s);
  }

  /** Moved to p from (x, z): kept out of the rock of ledges, going along it if that will do; and, on foot on top of one, from
   *  walking off its rim. True if one was in the way. */
  byLedge(p, x, z) {
    const L = this.ledges;
    if (!L.about(p.x, p.z).length && !L.about(x, z).length) { this.resting = false; return false; }
    const j = this.jump, h = this.heightAt, feet = j.on ? j.y : this.feet;
    let bad;
    // holding on to the rock behind a ledge, our feet still on it: we stand on it again, unless we're going up
    const over = this.climbing && feet !== null && L.top(x, z, feet) > this.ground.height(x, z) + 0.3;
    if (over && (p.x - x) * this.face.x + (p.z - z) * this.face.z <= 1e-6) this.climbing = false;
    if (this.climbing) {
      const f = this.face, at = (a, b) => barred(L, f, a, h(a, b), b) || (over && h(a, b) < feet - 0.5);          // (nor off its rim)
      if (at(x, z)) bad = (a, b) => (a - x) * f.x + (b - z) * f.z > 1e-6;           // in the way already, as the rock turned: across or down, not up
      else bad = at;
    } else if (feet === null || this.swimming) { this.resting = false; return false; }
    else {
      const top = L.top(x, z, feet), on = (this.resting = !j.on && top >= this.ground.height(x, z) - 0.02 && Math.abs(top - feet) < 0.5);
      const stuck = L.solid(x, feet + 1, z) || L.solid(x, feet + 1.6, z);
      bad = (a, b) => (on && h(a, b) < feet - (L.top(a, b, feet) === -Infinity ? 0.3 : 0.5)) || (!stuck && (L.solid(a, feet + 1, b) || L.solid(a, feet + 1.6, b)));
    }
    if (!bad(p.x, p.z)) return false;
    // across the rock; or, climbing, across and down a little, under the lumps of it; or only up or down; or not at all
    const f = this.climbing ? this.face : { x: 1, z: 0, s: 0 }, dx = p.x - x, dz = p.z - z, u = dx * f.x + dz * f.z, ax = dx - u * f.x, az = dz - u * f.z, dip = Math.hypot(ax, az) * across(f.s);
    const go = (a, b) => { p.x = a; p.z = b; return !bad(a, b); };
    if (go(x + ax, z + az)) return true;
    if (this.climbing && dip > 1e-6) for (const k of [0.5, 1, 2, 4]) if (go(x + ax - f.x * dip * k, z + az - f.z * dip * k) && h(p.x, p.z) > h(x, z) - 0.06) return true;
    if (!go(x + u * f.x, z + u * f.z)) { p.x = x; p.z = z; }
    return true;
  }

  // ---- climbing (game/climb.js)

  /** Going `dir` on foot from p: how much of one's pace is left, for how steeply that goes up. */
  scramble(p, dir) {
    if (!dir.x && !dir.z) return 1;
    const g = rock(this.heightAt, p.x, p.z, 0.3, this.g), up = g.s * (dir.x * g.x + dir.z * g.z);
    return (1 - 0.7 * smooth(SCRAMBLE, LABOR, up)) * Math.min(1, LABOR / Math.max(up, 1e-6));
  }

  /** On foot, having just moved from (x0, z0) to p: if that was up into a rock face, or backward off the top of one,
   *  take hold of it there. */
  takeHold(p, x0, z0, fwd) {
    const dx = p.x - x0, dz = p.z - z0, d = Math.hypot(dx, dz), y = this.feet;
    const h = this.resting ? (a, b) => Math.max(this.ground.height(a, b), y) : this.heightAt;       // on a ledge: of the rock behind it, not its own rim
    if (this.letGo > 0 || d < 1e-5 || this.cave?.climbs === false) return;
    const ux = dx / d, uz = dz / d, back = ux * fwd.x + uz * fwd.z < -0.3, n = Math.max(1, Math.ceil(d / 0.05)), step = d / n;
    let was = h(x0, z0);
    for (let i = 1; i <= n; i++) {
      const now = h(x0 + dx * (i / n), z0 + dz * (i / n)), grade = (now - was) / step;
      was = now;
      const way = grade > STEEP ? 1 : grade < -STEEP && back ? -1 : 0;
      if (!way) continue;
      const x = x0 + dx * ((i - 0.5) / n), z = z0 + dz * ((i - 0.5) / n);           // halfway into that bit of it
      if (this.resting && this.ground.height(x, z) < y - 0.4) return;               // (nothing to hold on to there but the ledge)
      const g = rock(h, x + ux * 0.15, z + uz * 0.15, 0.3, this.g);
      if (g.s < STEEP || way * (ux * g.x + uz * g.z) < 0.3 || this.swim.water(x, z).depth > 0.6) return;
      if (!tall(h, x, z, g.x, g.z, way)) return;
      p.x = x; p.z = z;
      this.hold(g, way);
      return;
    }
  }

  /** Walked off the end of a ledge, on to the bare face beside it: hold on to that. */
  offLedge(p) {
    const j = this.jump, under = this.ground.height(p.x, p.z), feet = j.on ? j.y : this.feet;
    if (feet > under + (j.on ? 0.3 : 0.6) || (j.on && j.vy > 0)) return;          // jumped off, out into the air; or it's too far down to reach
    if (this.ledges.top(p.x, p.z, feet) > under - 0.35) return;                   // still on it, or only brushing the rock behind it
    const g = rock((x, z) => this.ground.height(x, z), p.x, p.z, 0.3, this.g);
    if (g.s < STEEP) return;
    j.stop(); this.feet = under;
    this.hold(g, 1);
  }

  /** In the air, just come down on rock too steep to stand on (and sliding down it): pushing into it, take hold. */
  grab(p, ground, dir) {
    const j = this.jump;
    if (this.letGo > 0 || this.swimming || j.y > ground + 0.05 || this.cave?.climbs === false) return;
    const g = rock(this.heightAt, p.x, p.z, 0.3, this.g);
    if (g.s < STEEP || dir.x * g.x + dir.z * g.z < 0.5 || !tall(this.heightAt, p.x, p.z, g.x, g.z)) return;
    j.stop();
    this.feet = ground; p.y = ground + this.eye;
    this.hold(g, 1);
  }

  /** In the air, but down on rock too steep to stand on: sliding down it, so going down it across the ground as well. */
  slide(p, ground) {
    const j = this.jump;
    if (j.y > ground + 0.01) return;
    const g = rock(this.heightAt, p.x, p.z, 0.3, this.g);
    if (g.s < STEEP) return;
    const down = -(this.vel.x * g.x + this.vel.z * g.z), want = Math.max(-j.vy, 1) / g.s;
    if (down < want) { this.vel.x -= g.x * (want - down); this.vel.z -= g.z * (want - down); }
  }

  hold(g, way) {
    this.climbing = true; this.resting = false; this.upward = way;
    this.face.x = g.x; this.face.z = g.z; this.face.s = g.s;
    this.vel.set(0, 0, 0);
  }

  /** Climbing at p: still on the rock? (Not over the top of it, nor down at its foot, nor into deep water.) And
   *  which way is up it here, and how steep it is, followed smoothly. Right under the feet, or just on the way
   *  we're going: at the foot of a face, the feet are only just on it. */
  stillOn(p, dt) {
    const f = this.face, h = this.heightAt, w = this.upward * 0.3;
    const a = rock(h, p.x, p.z, 0.1, this.g), b = rock(h, p.x + f.x * w, p.z + f.z * w, 0.3, this.g2), g = a.s >= b.s ? a : b;
    if (g.s < HOLD || this.swim.water(p.x, p.z).depth > 0.9) { this.climbing = false; return; }
    const k = 1 - Math.exp(-dt * 8), x = f.x + (g.x - f.x) * k, z = f.z + (g.z - f.z) * k, n = Math.hypot(x, z) || 1;
    f.x = x / n; f.z = z / n; f.s += (g.s - f.s) * k;
  }

  /** Climbing, wanting to go `dir`: up the rock (W, if facing it), down it, or across it, slowly. */
  climb(dir, dt) {
    const f = this.face, up = dir.x * f.x + dir.z * f.z, ax = dir.x - up * f.x, az = dir.z - up * f.z;
    const along = up * (up > 0 ? UP : DOWN) * across(f.s), k = 1 - Math.exp(-dt * 10);
    this.vel.x += (f.x * along + ax * ACROSS - this.vel.x) * k;
    this.vel.z += (f.z * along + az * ACROSS - this.vel.z) * k;
    this.vel.y = 0;
  }

  /** Having climbed (dx, dy, dz) in dt: how fast that is along the rock, for the clip to keep up with. */
  climbed(dx, dy, dz, dt) {
    if (dt <= 0) return;
    if (Math.abs(dy) > 0.002 * dt) this.upward = dy > 0 ? 1 : -1;
    const v = (Math.hypot(dx, dy, dz) / dt) * (dy < -0.02 * dt ? -1 : 1);
    this.climbSpeed += (Math.min(Math.max(v, -2), 2) - this.climbSpeed) * (1 - Math.exp(-dt * 12));
  }

  /** Space, climbing: let go, pushing off from the rock a little. */
  release() {
    const f = this.face;
    this.climbing = false; this.letGo = LET_GO; this.jump.want = 0;
    this.jump.take(this.feet ?? this.camera.position.y - this.eye, 1.0);
    this.vel.set(-f.x * PUSH, 0, -f.z * PUSH);
  }

  /** On a rock face the view leans out from over the feet, to where the eyes are on someone leaning in to it, a little
   *  way out from it; and back again after. */
  leanOut(p, dt) {
    if (this.climbing) {
      const f = this.face, { lean, back } = hang(f.s, SEE), e = this.eye, ahead = e * Math.sin(lean) - back;
      this.out.x = f.x * ahead; this.out.y = e * (Math.cos(lean) - 1); this.out.z = f.z * ahead;
    }
    this.lean += ((this.climbing ? 1 : 0) - this.lean) * (1 - Math.exp(-dt * 6));
    if (this.lean < 1e-3) { this.lean = 0; return; }
    const o = this.out, y = p.y + o.y * this.lean;
    let k = this.lean;                                      // where the rock isn't flat, as at its foot or its top, never so far in as to be by the ground
    while (k > 0.01 && y < this.heightAt(p.x + o.x * k, p.z + o.z * k) + 0.4) k *= 0.6;
    this.off.set(o.x * k, o.y * this.lean, o.z * k);
    p.add(this.off);
  }

  /** On foot: where the feet are now, having moved `moved` m to p over `ground`: in the air, on the ground or in the water. */
  feetAt(p, dt, ground, moved) {
    const j = this.jump, s = this.swim, cx = s.carry.x, cz = s.carry.z, afloat = s.on;
    const sway = dt > 0 && !j.on ? s.shoved * Math.sqrt(dt) * 0.07 : 0;                               // the river shoving at the legs
    if (sway > 0) this.nudge((Math.random() - 0.5) * sway, (Math.random() - 0.5) * sway);
    let feet = j.move(s, this.heightAt, p.x, p.z, dt, this.vel.length(), this.feet ?? p.y - this.eye, this.feet !== null, moved, ground);
    if (afloat && j.on) { this.vel.x += cx; this.vel.z += cz; }                                      // over a waterfall, as fast as the river ran
    if (j.landed) { this.eye -= Math.min(j.landed * 0.035, 0.4); this.nudge(-Math.min(j.landed, 12) * 0.004); j.landed = 0; }      // the knees give
    if (!j.on && !s.on && this.feet !== null) this.eye = Math.max(this.eye - Math.max(feet - this.feet - RISE * dt, 0), Math.min(this.eye, 0.9));
    if (!j.on) feet = Math.max(feet + this.eye, s.brim(p.x, p.z, -Math.sin(this.yaw), -Math.cos(this.yaw))) - this.eye;      // no wave closes over the eyes
    return (this.feet = feet);
  }

  settle(dt) {
    const k = Math.exp(-dt * 11);
    this.jolt.pitch *= k; this.jolt.yaw *= k;
    this.apply();
  }
}
