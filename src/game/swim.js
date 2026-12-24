// Wading and swimming. Water slows a walker the deeper they stand in it; once it's up to the neck they float, eyes
// just clear of it, and swim: a front crawl, or an easy breaststroke, or treading water when they stop. Waves lift
// them, and a current carries them.
//
// What a river does to someone wading in it goes by how deep it is times how fast it runs (m²/s), which is what tests
// with people in flumes go by: little up to about 0.5, then it shoves them along with it, and past about 1.2 it has
// their feet from under them. Knocked down, they are carried as if swimming, however shallow it is, and can only work
// their way across it, till it eases or they reach the side: then they find their feet again. It never hurts them.
//
// Only the swimmer's own machine runs this; everyone else is sent where they went (net.js, mode 'swim').
// Heights are of the feet, as on land: afloat, they hang SINK under the surface whatever the stroke, which puts the
// eyes as high as standing, so nothing jumps where the ground drops away. The strokes themselves are blender/hiker_moves.py.
import { sea } from './drive.js';
import { rapidWave } from '../world/rapids.js';

export const SINK = 1.36;                       // m from the surface down to the feet (WATER in blender/hiker_moves.py)
const SINK_EYE = 0.36;                          // m the eyes are over the water, afloat
export const CRAWL = 2.1, EASY = 1.2;           // m/s
const ASIDE = 0.75;                             // m/s going sideways or backward
const FLOATS = 1.42, STANDS = 1.22;             // m of water in which one starts swimming, and stands up again
const SPRING = 5.5;                             // 1/s: how promptly the water holds a swimmer up
const AIR = 0.35;                               // m above where the water would hold them: still falling
const CLEAR = 0.27;                             // m the eyes are always kept above the water
const DRY = 0.6;                                // s after leaving the water till the feet are simply on the ground
const OVER = 0.55;                              // m under the surface: anything sunk deeper is swum over

const SHOVES = 0.45, FELLS = 1.2;               // m²/s, depth × speed: the river begins to shove a wader, and knocks them down
const KEEPS = 0.9;                              // …too much to stand up in, coming into the shallows afloat
const EASES = 0.7, SECONDS = 0.4;               // …and gentle enough, for so long (s), to stand up in after being knocked down
const KNEE = 0.4, SHIN = 0.32;                  // m deep: shallower, nobody is knocked down; and shallower than SHIN they stand up again

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** The water at (x, z): { ground, level: its surface (-Infinity: none), depth (0: none), fx, fz: the current }. Fills and returns `out`.
 *  ground(x, z): how high the ground is, if not the island's own (world/ground.js: as it's drawn). ground.water(x, z), if it has
 *  that: how high the water of the cave they're in stands there, null for none, undefined if they aren't in one (caving.js). */
export function waterAt(island, x, z, out = {}, ground = null) {
  const pool = ground?.water?.(x, z);
  if (pool !== undefined) {
    out.fx = out.fz = 0; out.ground = ground(x, z); out.depth = pool === null ? 0 : Math.max(pool - out.ground, 0);
    out.level = out.depth > 0 ? pool : -Infinity;
    return out;
  }
  const g = ground ? ground(x, z) : NaN;              // (first: it may sample the island itself)
  const s = island.sample(x, z), own = s.water.depth > 0;
  let level = own ? s.h + Math.max(s.water.depth + rapidWave(s.water, x, z, sea.time()), 0.02) : -Infinity;
  out.fx = own ? s.water.fx || 0 : 0; out.fz = own ? s.water.fz || 0 : 0;
  if (s.h < 1) level = Math.max(level, sea.level(x, z, s.h));         // the surf reaches a little way up the beach
  out.ground = ground ? g : s.h; out.depth = Math.max(level - out.ground, 0);
  out.level = out.depth > 0 ? level : -Infinity;
  return out;
}

/** What wading that deep leaves of a walker's speed: 0..1. */
export const wading = (depth) => 1 / (1 + 1.15 * depth * Math.sqrt(depth));

export class Swim {
  /** ground(x, z): how high the ground is, if not the island's own (world/ground.js). */
  constructor(island, ground = null) {
    this.island = island; this.ground = ground;
    this.at = waterAt(island, 0, 0, {}, ground); this.ahead = {};
    this.onSplash = () => {};           // (m/s): dropped into the water
    this.onFell = () => {};             // (m/s): the river has knocked us down, running so fast
    this.reset();
  }

  /** Put somewhere else, or something else has hold of us: begin afresh. */
  reset() {
    this.on = false;                    // swimming
    this.y = null; this.vy = 0;         // the feet, while in the water
    this.wet = 0;                       // s till they're simply on the ground again
    this.carry = { x: 0, z: 0 };        // m/s: the current's hold on us
    this.to = null;                     // where the water would have the feet, last time
    this.swept = false;                 // knocked down by the river, and carried where one could have stood
    this.shaky = 0; this.calm = 0;      // 0..1: how nearly it has us down; s it has been gentle since
    this.shoved = 0;                    // 0..1: how hard it shoves us, wading
    this.phase = 0; this.speed = 0;     // how far through a stroke (0..1), and how fast through the water
    this.at.depth = 0;
  }

  /** Come down into the water from a jump or a fall: feet at y, going up at vy (so, down). It falls on from there. */
  enter(y, vy) { this.y = y; this.vy = vy; this.wet = DRY; this.to = null; }

  /** The water at (x, z), as waterAt() (the same object each time). */
  water(x, z) { return waterAt(this.island, x, z, this.ahead, this.ground); }

  /** Where the feet would be, standing or floating at (x, z). */
  footing(x, z) { const w = waterAt(this.island, x, z, this.ahead, this.ground); return Math.max(w.ground, w.level - SINK); }

  /** How fast one can go: base, the speed on land; run: going hard; along: how much of the way is forward, -1..1. */
  pace(base, run, along) {
    if (this.swept) return ASIDE * 1.4;
    if (this.on) return along > 0.3 ? (run ? CRAWL : EASY) : ASIDE;
    return base * wading(this.at.depth);
  }

  /** Anything whose top is lower than this is swum over. */
  get over() { return this.on ? this.at.level - OVER : -Infinity; }

  /** How high the eyes are over the feet, given how high they would be standing: down by the water when it has us off our feet in the shallows. */
  eye(standing) { return this.swept ? clamp(this.at.level + SINK_EYE - Math.max(this.at.ground, this.at.level - SINK), 0.55, standing) : standing; }

  /** Is the river strong enough here (w: waterAt's) to have us off our feet, or keep us off them? deep: too deep to stand anyway. */
  stagger(w, deep, dt) {
    const push = Math.min(w.depth, 1.5) * Math.hypot(w.fx, w.fz);
    this.shoved = deep || this.swept ? 0 : smooth(SHOVES, FELLS, push) * smooth(0.3, 0.5, w.depth);
    if (deep) { this.swept = false; this.shaky = this.calm = 0; return; }
    if (this.swept) {
      this.calm = push < EASES ? this.calm + dt : 0;
      if (w.depth < SHIN || this.calm > SECONDS) { this.swept = false; this.shaky = this.calm = 0; }
      return;
    }
    if (w.depth < KNEE) { this.shaky = 0; return; }
    this.shaky = Math.max(this.shaky + dt * (push > FELLS ? 1 + 2.2 * (push - FELLS) : -1.5), 0);
    if (this.on ? push < KEEPS : this.shaky < 1) return;
    if (!this.on) { this.vy = Math.min(this.vy, -0.6); this.onFell(Math.hypot(w.fx, w.fz)); }
    this.swept = true; this.shaky = this.calm = 0;
  }

  /** Each stroke drives forward, then glides: times the speed. */
  surge() {
    if (!this.on || this.speed < 0.4) return 1;
    const u = this.phase * 2 * Math.PI;
    return this.speed > (CRAWL + EASY) / 2 ? 1 + 0.07 * Math.cos(2 * u) : 1 + 0.28 * Math.cos(u - 5.0);         // the kick, at 0.8 of the way round
  }

  /** How the head goes up and down with the stroke (m). */
  bob() {
    if (!this.on) return 0;
    const u = this.phase * 2 * Math.PI;
    if (this.speed < 0.5) return 0.014 * Math.sin(2 * u);
    return this.speed > (CRAWL + EASY) / 2 ? 0.018 * Math.cos(2 * u) : 0.055 * smooth(0.12, 0.40, this.phase) * (1 - smooth(0.44, 0.70, this.phase));
  }

  /** Moved to (x, z), speed m/s through the water: how high the feet are now. was: how high they were, if we weren't keeping count. */
  settle(x, z, dt, speed, was) {
    const w = waterAt(this.island, x, z, this.at, this.ground), hang = w.level - SINK;
    const deep = w.depth > (this.on ? STANDS : FLOATS);
    this.wet = w.depth > 0.15 ? DRY : Math.max(this.wet - dt, 0);
    this.stagger(w, deep, dt);
    // the current: all of it afloat, some of it round the legs
    const hold = deep || this.swept ? 1 : Math.max(0.4 * smooth(0.35, 1.3, w.depth), 0.7 * this.shoved), k = 1 - Math.exp(-dt * 2);
    this.carry.x += (w.fx * hold - this.carry.x) * k; this.carry.z += (w.fz * hold - this.carry.z) * k;
    this.speed += (speed - this.speed) * (1 - Math.exp(-dt * 5));
    this.phase = (this.phase + dt / (this.speed < 0.5 ? 1.7 : this.speed > (CRAWL + EASY) / 2 ? 1.15 : 1.8)) % 1;

    if (!this.wet) { this.on = this.swept = false; this.y = this.to = null; this.vy = 0; return w.ground; }
    const to = Math.max(w.ground, hang) + (deep || this.swept ? this.bob() : 0);
    if (this.y === null) { this.y = was ?? to; this.vy = 0; }
    if (Math.abs(this.y - to) > 4) { this.y = to; this.vy = 0; }       // put down here, not fallen in
    // how fast the waves themselves are lifting us, so as to go with them and not trail behind
    const lift = (deep || this.swept) && this.on && this.to !== null && dt > 0 ? clamp((to - this.to) / dt, -2.5, 2.5) : 0;
    this.on = deep || this.swept; this.to = to;
    // falling, until in the water; there held up by it like something on a soft spring
    const n = Math.max(1, Math.ceil(dt / 0.02)), h = dt / n;
    for (let i = 0; i < n; i++) {
      const above = this.y - to > AIR;
      this.vy += (above ? -9.8 : Math.max(SPRING * SPRING * (to - this.y) - 2 * SPRING * (this.vy - lift), -9.8)) * h;
      this.y += this.vy * h;
      if (above && this.y - to <= AIR && this.vy < -1.5 && w.depth > 0.4) this.onSplash(-this.vy);
    }
    // the ground is solid; up a steep bank out of the water, one climbs rather than leaps
    if (this.y < w.ground) { const up = Math.max(w.ground - 0.9, Math.min(w.ground, this.y + 4 * dt)); this.vy = Math.max(this.vy, 0); this.y = up; }
    return this.wet < DRY ? w.ground + ((this.y - w.ground) * this.wet) / DRY : this.y;
  }

  /** The lowest the eyes may be, looking toward (fx, fz), so that no wave closes over them. */
  brim(x, z, fx, fz) {
    if (this.at.depth < 0.3) return -Infinity;
    const a = waterAt(this.island, x + fx * 0.45, z + fz * 0.45, this.ahead, this.ground);
    return Math.max(this.at.level, a.level) + CLEAR;
  }
}
