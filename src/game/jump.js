// Jumping, and falling: Space springs you up off the ground, and walking off a ledge drops you. In the air you
// keep going much as you were (with a little say in it), and come down wherever your feet meet the ground; over
// water, the water takes over (swim.js), so a jump or a fall into it ends in a splash.
//
// Heights are of the feet, as in controls.js. Only the jumper's own machine runs this; others are sent where the
// feet went, and their figure is posed by how fast they're rising or falling (avatars.js, hikers.js).
import { SINK, wading } from './swim.js';

export const JUMP = 3.7;                // m/s up: about 0.7 m high, 0.75 s in the air
export const G = 9.8;                   // m/s²
const DEEP = 0.95;                      // m of water too deep to jump from: one wades, pushing through it
const WANTED = 0.15;                    // s a press of Space is kept, so that one just before landing still counts
const LEDGE = 0.25;                     // m dropped in one step, beyond what a steep slope would, and one is falling
export const STEEP = 1.73;              // the slope (rise over run, about 60°) beyond which nobody stands: they slide down
const SLIDE = 8;                        // m/s: the fastest one slides down a steep face
const SPRAWL = 3;                       // m/s down at which a landing is felt

/** How far through a jump a figure looks, from how fast it's going up (m/s): 0 just off the ground, 0.5 at the
 *  top, 1 reaching down for the ground (and so on, falling further). */
export const leapPose = (vy) => Math.min(Math.max(0.5 - vy / (2 * JUMP), 0), 1);

export class Jump {
  constructor() {
    this.on = false;                    // in the air
    this.y = 0; this.vy = 0;            // the feet, and how fast they're going up
    this.t = 0;                         // s in the air so far
    this.want = 0;                      // s left of a press of Space
    this.landed = 0;                    // m/s down, the last time we came down hard enough to feel it (read once)
  }

  /** Space was pressed. */
  ask() { this.want = WANTED; }

  stop() { this.on = false; this.vy = 0; this.want = 0; }

  /** On the ground at feet height y, in `depth` of water: off we go, if Space was pressed lately. */
  spring(y, depth, dt) {
    if (this.want <= 0) return false;
    this.want -= dt;
    if (depth > DEEP) return false;
    this.want = 0;
    this.take(y, JUMP * Math.sqrt(wading(depth)));
    return true;
  }

  /** In the air at y, going up at vy. */
  take(y, vy) { this.on = true; this.y = y; this.vy = vy; this.t = 0; }

  /** Walked from feet height `was` to where the ground is `now`, `moved` m along: if that's off a ledge, we fall. */
  ledge(was, now, moved) {
    if (was - now <= LEDGE + STEEP * moved) return false;
    this.take(was, 0);
    return true;
  }

  /** On foot, moved `moved` m on to (x, z) over ground `ground`, going `speed` m/s; feet were at `was` (`known`: we
   *  were here last frame too). Where the feet are now, jumping, falling, standing or in the water (swim: game/swim.js). */
  move(swim, heightAt, x, z, dt, speed, was, known, moved, ground) {
    if (this.on) {
      const w = swim.water(x, z), e = 0.3;
      const slope = Math.hypot(heightAt(x + e, z) - heightAt(x - e, z), heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
      if (this.step(dt, ground, slope, w.level, w.depth) !== 'water') return this.y;
      swim.enter(this.y, this.vy);
      return swim.settle(x, z, 0, speed, this.y);
    }
    const w = swim.water(x, z);
    if (known && !swim.on && !(was <= w.level) && this.ledge(was, Math.max(w.ground, w.level - SINK), moved)) { swim.reset(); return this.y; }     // off the edge of something, onto land or into water
    if (known && swim.on && was - Math.max(w.ground, w.level - SINK) > 1.2) { this.take(was, Math.min(swim.vy, 0)); swim.reset(); return this.y; }      // carried over a waterfall
    const feet = swim.settle(x, z, dt, speed, was);
    if (swim.on) { this.want = 0; return feet; }
    if (this.spring(feet, swim.at.depth, dt)) { swim.reset(); return this.y; }
    return feet;
  }

  /** dt later, over ground `ground` (its slope `slope`, rise over run) and water whose surface is `level`
   *  (-Infinity: none) and `depth` deep. 'air', 'ground' (landed: this.y is where), or 'water' (it has us now). */
  step(dt, ground, slope, level, depth) {
    this.want = Math.max(this.want - dt, 0);
    this.y += (this.vy - 0.5 * G * dt) * dt; this.vy -= G * dt; this.t += dt;        // (exactly, at any frame rate)
    if (depth > 0.15 && this.y <= level && this.vy < 0) { this.on = false; return 'water'; }      // coming down into it
    if (this.y > ground) return 'air';
    this.y = ground;
    if (slope > STEEP) { this.vy = Math.max(Math.min(this.vy, 0), -SLIDE); return 'air'; }       // too steep to stand on: on down it
    if (-this.vy > SPRAWL) this.landed = -this.vy;
    this.on = false; this.vy = 0;
    return 'ground';
  }
}
