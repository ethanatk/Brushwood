// Climbing: rock too steep to stand on (jump.js STEEP, about 60°) is climbed, not walked up, if there's enough of it to
// be worth it (TALL): less than that is scrambled over on foot. Walk into a face and you take hold of it; then W climbs up it slowly, S climbs back down, A and D go across, and Space lets go. Walk
// backward off the top of one and you climb down it instead of falling. At the top (or the bottom) you're on your feet.
//
// Heights are of the feet, as in controls.js: the feet are where the ground is, on the rock. The body hangs a little
// way out from it, leaning in as far as the rock does (all the way up a sheer face, a long way over on a slab), so its
// hands and feet are on the rock and nothing of it is in it. The clip is 'climb' in blender/hiker_moves.py, made for a
// sheer face WALL ahead of the figure.
import { STEEP } from './jump.js';

export const UP = 0.7, DOWN = 0.8, ACROSS = 0.6;   // m/s along the rock
export const HOLD = STEEP * 0.85;               // keep climbing while the rock is at least this steep
export const TALL = 1.8;                        // m: rock that goes up less than this isn't climbed, but scrambled over
export const WALL = 0.30;                       // m out from the rock to a climber's middle (WALL in blender/hiker_moves.py)
export const SEE = 0.6;                         // m out from it to your own eyes: a little further, to see your hands on it
export const LET_GO = 0.6;                      // s after letting go before you'll take hold again

/** How steep the ground is at (x, z), over a span of 2e: s (rise over run) and (x, z), which way is up. Fills `out`. */
export function rock(heightAt, x, z, e = 0.3, out = {}) {
  const gx = (heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e), gz = (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
  out.s = Math.hypot(gx, gz);
  out.x = out.s > 1e-9 ? gx / out.s : 0; out.z = out.s > 1e-9 ? gz / out.s : 0;
  return out;
}

/** Is the rock at (x, z) TALL enough to climb, going up it toward (ux, uz) (way 1), or down it from its top (way -1)?
 *  Going on as far as TALL takes at the least slope one holds on to, it must rise (or fall) at least that much. */
export function tall(heightAt, x, z, ux, uz, way = 1) {
  const d = (way * TALL) / HOLD;
  return way * (heightAt(x + ux * d, z + uz * d) - heightAt(x, z)) >= TALL;
}

/** On rock of slope s, something `off` m out from it: how far it leans in from upright (rad), and how far back it is,
 *  across the ground, from where the feet meet the rock. */
export function hang(s, off) {
  const up = Math.atan(s);
  return { lean: Math.PI / 2 - up, back: off / Math.sin(up) };
}

/** Of a speed along rock of slope s, how much goes across the ground. */
export const across = (s) => 1 / Math.sqrt(1 + s * s);

/** Facing the rock whose uphill way is (x, z): the yaw that is (as Controls.yaw: 0 faces -z). */
export const facing = (x, z) => Math.atan2(-x, -z);
