// How the canoe goes. It floats, runs aground and knocks off rocks as the boat does (boat.js), on a hull of its own: long,
// narrow and light, drawing a hand's depth of water. What drives it is whoever is paddling, one stroke at a time: the blade
// goes in ahead, is drawn back past the hip and comes out again, and between strokes the canoe glides. One can paddle it
// alone; two go faster than either would. The one in the stern steers, with sweeps on the side away from the turn; the one
// in the bow helps it round.
//
// Whoever is in the stern runs this on their machine, with the strokes of a friend in the bow as they come over the network
// (net.js, `oar`: what they're doing with their paddle, not each stroke, so nobody's strokes fall at quite the same moment
// on everyone's screen).
//
// It makes hardly a sound, and the animals take it so: seems(), below.
import { Float, unfit as unfitting } from './boat.js';

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export const TOP = 3.4;                         // m/s: about what two make of it, paddling hard (7.5 mph)
/** Its hull, as boat.js has the boat's: the same eight points, on the lines of blender/canoe.py. With two in it, it's down to its waterline. */
const HULL = [[0, 2.2, 0.05], [-0.25, 1.4, 0.1], [0.25, 1.4, 0.1], [-0.4, 0.1, 0.12], [0.4, 0.1, 0.12], [-0.25, -1.4, 0.1], [0.25, -1.4, 0.1], [0, -2.2, 0.05]];
export const CANOE = { hull: HULL, draft: 0.12, touch: 0.05, arms: [3.33, 0.6], heave: 5, nod: 3.4, bounce: 0.25, ends: [[2.0, 0.28], [0.8, 0.42], [-0.8, 0.42], [-2.0, 0.28]], sink: (n) => 0.028 * (n - 2), fits: { least: 0.1, rough: 0.35, current: 1.6 } };

export const PULL = 0.44;                       // how much of a stroke the blade is in the water for
const STROKE = 1.35, EASY = 1.9;                // s for one, and taking it easy
const PUSH = 3.0, LIGHT = 0.36;                 // m/s² one paddler gives it alone in it, at the height of a stroke; and how much of that, going easy
const BACK = 0.6, SWEEP = 0.3;                  // of that, backing; and how much of a sweep to turn it on the spot goes into driving it on
const DRAG = 0.1, SKIN = 0.08;                  // how the water holds it back, alone in it: 1/m and 1/s
const SIDE = 1.1, SIDE2 = 1.4;                  // and stops it sliding sideways
const TURN = 0.44, CARVE = 0.02;                // radians/s one in the stern turns it at a standstill, and that much more for each m/s of way
const HELP = 0.4;                               // of that, what one in the bow can do
const HUSH = 0.25;                              // how fast it seems to the animals, of how fast it goes

/** Is that a paddle's `told`, as it came over the network? */
export const oar = (n) => Number.isInteger(n) && n >= 1 && n <= 36;

/** Somebody's paddle: what they want of it, and how far through a stroke they are. */
export class Paddler {
  constructor(side = 1) {
    this.side = side;                   // 1: paddling on the right, -1: on the left
    this.dir = 0;                       // 1 a stroke ahead, -1 one astern, 0 resting
    this.phase = 0;                     // through it, 0..1: the blade in the water till PULL
    this.easy = false;
    this.sweep = false;                 // it's to turn it more than to drive it on
    this.want = { go: 0, turn: 0, easy: false };
    this.onDip = () => {};              // the blade goes in
  }

  /** What's asked of it, from now on. go: 1 ahead .. -1 astern; turn: 1 right .. -1 left. A stroke once begun is finished. */
  ask(go, turn, easy = false) { this.want = { go: Math.sign(go), turn: Math.sign(turn), easy }; }

  /** Which way it's asked to go, and on which side: a sweep to turn right is on the left, and one astern on the right. */
  next() {
    const { go, turn, easy } = this.want, dir = go || (turn ? 1 : 0);
    if (!dir) { this.dir = 0; this.phase = 0; return; }
    if (turn) this.side = -turn * dir;
    if (!this.dir) this.phase = 0;
    this.dir = dir; this.easy = easy; this.sweep = !go;
    this.onDip(this);
  }

  step(dt) {
    if (!this.dir) { this.next(); return; }
    // asked to paddle on the other side: across at once, unless the blade is in the water
    if (this.want.turn && -this.want.turn * (Math.sign(this.want.go) || 1) !== this.side && this.phase > PULL && this.phase < 0.75) { this.next(); this.phase = 0.86; }
    this.phase += dt / (this.easy ? EASY : STROKE);
    if (this.phase >= 1) { this.phase -= 1; this.next(); }
  }

  /** How hard the blade is pushing, 0..1. */
  get pull() { return this.dir && this.phase < PULL ? Math.sin((Math.PI * this.phase) / PULL) : 0; }
  /** What that drives it on by. */
  get push() { return this.pull * PUSH * (this.easy ? LIGHT : 1) * (this.dir < 0 ? -BACK : 1) * (this.sweep ? SWEEP : 1); }

  /** What they want of it, and on which side they have it, for the network: a whole number from 1. */
  get told() { const { go, turn, easy } = this.want; return 1 + (go + 1) + 3 * (turn + 1) + (this.side > 0 ? 9 : 0) + (easy ? 18 : 0); }
  /** And a friend's, as it came: anything else is someone who isn't paddling (their hands are full, or it makes no sense). */
  hear(n) {
    if (!oar(n)) { this.ask(0, 0); return; }
    const k = n - 1;
    this.ask((k % 3) - 1, (Math.floor(k / 3) % 3) - 1, k >= 18);
    if (!this.dir || this.phase > PULL) this.side = Math.floor(k / 9) % 2 ? 1 : -1;      // (not with the blade in the water)
  }
}

export class Paddled extends Float {
  constructor(island, at, solids = null) {
    super(island, at, solids, CANOE);
    this.push = 0; this.dip = 0;
  }

  /** stern, bow: the Paddlers at either end, or null. */
  step(dt, stern, bow = null) { this.run(dt, stern, bow); }

  drive(h, u, w, F, R, stern, bow) {
    // two weigh more than one, but it's hardly any harder to push along
    const heavy = this.load > 1 ? 0.58 : 1, wet = this.on.least > -0.06 ? 1 : 0.35;             // (its blade finds little to push on, aground)
    const push = ((stern?.push ?? 0) + (bow?.push ?? 0)) * heavy * wet;
    this.push += (push - this.push) * (1 - Math.exp(-h / 0.22));
    this.throttle = clamp(this.push / PUSH, -1, 1);
    const hold = this.load > 1 ? heavy * 1.12 : 1;
    u += (this.push - hold * (DRAG * Math.abs(u) + SKIN) * u - 0.2 * Math.abs(this.turning) * u) * h;
    w += -(SIDE + SIDE2 * Math.abs(w)) * w * h;
    const turns = (p, k) => (p ? p.want.turn * k * (p.want.go < 0 ? 0.8 : 1) * (p.easy ? 0.75 : 1) : 0);
    this.steer += (clamp(turns(stern, 1) + turns(bow, HELP), -1.3, 1.3) - this.steer) * (1 - Math.exp(-h * 4));
    const want = this.steer * (TURN + CARVE * Math.min(Math.abs(u), 4)) * wet;
    this.turning += (want - this.turning) * (1 - Math.exp(-h * 1.7));
    // it leans a little to whichever side the paddles are
    const lean = 0.022 * ((stern?.pull ?? 0) * (stern?.side ?? 0) + (bow?.pull ?? 0) * (bow?.side ?? 0));
    this.dip += (lean - this.dip) * (1 - Math.exp(-h * 5));
    return [u, w];
  }

  trim(u) { return [this.aground ? 0 : 0.006 * smooth(0.5, 3, Math.abs(u)) + 0.004 * this.throttle, -this.dip]; }
}

/** Why a canoe can't be put here, or null if it can: as for the boat, but it needs far less water. */
export const unfit = (island, x, z, rot) => unfitting(island, x, z, rot, CANOE);

/** How fast somebody getting about so (net.js's name for it) seems to an animal to be going, really going v m/s: in a canoe
 *  they sit low and still, and it glides. Taking it easy they might not be moving at all; paddling hard, they might be walking slowly. */
export const seems = (mode, v) => (mode === 'canoe' || mode === 'bow' ? v * HUSH : v);
