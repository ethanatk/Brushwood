// The common loon and the two sea ducks, harlequin and Barrow's goldeneye: birds that live on the water, and get their living under it.
//
// Loons keep to quiet bays and the big lakes, alone or in twos and threes. Harlequins go in small parties along steep, stony shores, and climb
// out on boulders at the edge of it between meals. Goldeneyes lie in flocks in sheltered bays and on lakes. A party swims about together, all feeding for
// a while and then all loafing; now and then it moves along, by water if there's a way, or else on the wing.
//
// They mind people as they come: heads up and swimming off at first, and nearer than that they dive, and come up well away. Flying is hard work:
// the ducks do it sooner than the loon, which has to run over the water for tens of meters before it can. Whoever keeps still, on the shore
// or in a canoe, may find them coming nearer again.
//
// Their flights are planned as all birds' are (flight.js), and on a rock they're as at home as the gulls (walkers.js). New here is the water:
// it's the sea, at 0, or a lake, at its own height; what they do on it, and the way they go beneath. y is the middle of the trunk.
import { TAU, air, clamp, endOf, heading, smooth, turnTo, yawOf } from './flight.js';
import { BOULDER } from '../world/limbs.js';
import { ROCK_CELL, rockAt } from '../world/trees.js';
import { Walkers, clipsOf } from './walkers.js';

const DUCK_RISE = 1.0972;               // s: 1.1, in whole wingbeats
export const DIVE = 1.3, SURFACE = 1.0, DEEP = 0.45, TOUCH = 0.9;       // s, s; how far down (m) the one leaves it and the other finds it; s into settling that it meets the water

/** The clips that move by themselves, by the same formulas as in blender/waterbirds.py (tools/checkWaterbirds.mjs compares them). */
function clipsFor({ sole, afloat, scale, rise, settle: S, riseWay = null }) {
  const foot = clipsOf(sole / scale), smaller = (path) => (t, flat) => path(t, flat).map((v) => v * scale);
  const PATHS = {
    dive(t) { const k = Math.max(0, t - 0.30); return [0.55 * k + 0.25 * k * k, afloat + 0.02 * smooth(0.05, 0.28, t) * (1 - smooth(0.30, 0.50, t)) - ((DEEP + afloat) * smooth(0.28, DIVE + 0.25, t)) / smooth(0.28, DIVE + 0.25, DIVE)]; },
    surface(t) { return [0.6 * t - 0.22 * t * t, -DEEP + (afloat + DEEP) * (t < 0.42 ? smooth(-0.15, 0.42, t) : 1) + (t > 0.42 ? 0.035 * Math.sin(9 * (t - 0.42)) * Math.exp(-3.5 * (t - 0.42)) : 0)]; },
    rise: riseWay ? (t) => riseWay(t, afloat) : (t) => { const q = Math.max(0, (t * 1.1) / DUCK_RISE - 0.12); return [2 * q + 2.7 * q * q, afloat + 0.55 * q + 0.5 * q * q]; },
    settle(t) {
      const q = t - TOUCH;
      if (q < 0) return [S.fast * q - 1.2 * q * q, afloat + 0.02 - S.sink * q];
      return [S.fast * S.skid * (1 - Math.exp(-q / S.skid)), afloat + 0.02 * Math.exp(-3 * q) - 0.03 * Math.exp(-2.2 * q) * Math.sin(Math.min(q * 5, Math.PI))];
    },
    takeoff: smaller(foot.PATHS.takeoff), land: smaller(foot.PATHS.land),
  };
  const LONG = { dive: DIVE, surface: SURFACE, rise, settle: S.long, takeoff: foot.LONG.takeoff, land: foot.LONG.land }, end = (n, last, flat) => endOf((t) => PATHS[n](t, flat), LONG[n], last);
  return { PATHS, LONG, SOLE: sole, AFLOAT: afloat, LEAVES: end('takeoff', true), RISES: end('rise', true), ALIGHTS: { perch: end('land', false, false), flat: end('land', false, true), wet: end('settle', false) } };
}

// what each can do. soar: the clip called `glide`
const COMMON = ['float', 'swim', 'peer', 'rest', 'preen', 'stretch', 'dive', 'under', 'surface', 'rise', 'flap', 'soar', 'settle'];
const LASTS = { peer: 7, preen: 6, stretch: 2.75, wail: 4, laugh: 2, nod: 3, throw: 3 };      // s
const DUCKS = { long: 2.0, skid: 0.34, fast: 3.6, sink: 0.7 };

function kind({ more, clips, ...own }) {
  const ACTS = [...COMMON, ...more], ACT = Object.fromEntries(ACTS.map((n, k) => [n, k])), on = ['float', 'swim', 'peer', 'rest', 'preen', 'stretch', 'wail', 'laugh', 'nod', 'throw'].filter((n) => n in ACT).map((n) => ACT[n]);
  const K = { ACTS, ACT, ...clips, GAITS: {}, STEADY: true, WET: new Set([...on, ACT.patter].filter((a) => a !== undefined)), STANDS: new Set([...on, ACT.perch].filter((a) => a !== undefined)), GAP: 4.5, SAG: 0.3, TOP: [1, 8], LEAN: 4, STRAYS: 1, LASTS, ...own };
  return K;
}

/** REACH: m, as walkers.js has it. FLIES: how likely they are to fly from someone rather than dive. RUN: m on the water before it can fly. SPOTS: [m from land, at least and at most] in the sea. SPACE: m between them as
 *  they swim. ROAM: m from home. DARES: how near they'll come to someone who keeps still. FEEDS: s of a dive for food, and how deep it goes. */
export const LOON = kind({
  more: ['wail', 'laugh', 'patter'], KINDS: ['summer', 'winter'], SEED: 1500,
  clips: clipsFor({ sole: 0.19418, afloat: 0.03192, scale: 1, rise: 1.0, settle: { long: 2.4, skid: 0.45, fast: 6, sink: 0.9 }, riseWay: (t, w) => { const q = Math.max(0, t - 0.12); return [3.98 * q * q, w + 0.050 * smooth(0.10, 0.70, t)]; } }),
  CELL: 900, KEEPS: 0.9, WAKE: 760, SLEEP: 900, CRUISE: 18, SLOW: 13, FAST: 21, RADIUS: 30, STEEP: 0.24, TREES: 30, OPEN: 9, LOW: 0.02, RUN: 34, SWIMS: 0.65, SPACE: 5, CLEAR: 25,
  LAKES: true, SPOTS: [22, 95], ROAM: 130, DARES: 16, FEEDS: [[14, 30], [3, 9]], FLIES: 0.05, SHIFTS: [80, 200], WANDERS: 0.09,
  REACH: { still: 8, walk: 16, run: 24, engine: 40, ground: 1, tree: 1, shy: 1.9 },
});
export const HARLEQUIN = kind({
  more: ['nod', 'perch', 'takeoff', 'land'], KINDS: ['drake', 'hen'], SEED: 1600,
  clips: clipsFor({ sole: 0.08352, afloat: 0.01296, scale: 0.72, rise: DUCK_RISE, settle: DUCKS }),
  CELL: 520, KEEPS: 0.85, WAKE: 400, SLEEP: 560, CRUISE: 14, SLOW: 9, FAST: 17, RADIUS: 12, STEEP: 0.4, TREES: 27, OPEN: 1.6, RUN: 0, SWIMS: 0.55, SPACE: 1.3, CLEAR: 9,
  LAKES: false, SPOTS: [7, 40], ROAM: 75, DARES: 10, FEEDS: [[8, 17], [1.5, 4]], FLIES: 0.3, TURNS: 2.5, TURNING: 1.6, TELL: 330, SHIFTS: [70, 170], WANDERS: 0.12, ROCKS: true,
  REACH: { still: 6, walk: 13, run: 20, engine: 30, ground: 1, tree: 1, shy: 1.7 },
});
export const GOLDENEYE = kind({
  more: ['throw'], KINDS: ['drake', 'hen'], SEED: 1700,
  clips: clipsFor({ sole: 0.0928, afloat: 0.016, scale: 0.8, rise: DUCK_RISE, settle: DUCKS }),
  CELL: 640, KEEPS: 0.85, WAKE: 460, SLEEP: 620, CRUISE: 16, SLOW: 10, FAST: 19, RADIUS: 15, STEEP: 0.4, TREES: 28, OPEN: 5, RUN: 0, SWIMS: 0.55, SPACE: 2.1, CLEAR: 16,
  LAKES: true, SPOTS: [16, 75], ROAM: 100, DARES: 17, FEEDS: [[9, 20], [2, 5]], FLIES: 0.55, TELL: 420, SHIFTS: [60, 160], WANDERS: 0.14,
  REACH: { still: 9, walk: 21, run: 31, engine: 38, ground: 1, tree: 1, shy: 1.6 },
});

const DASH = 2.4, KICKS = 1.3;          // m/s under water: getting away, and looking for something to eat
const HURRY = 1.7;                      // how much faster one swims off than it does otherwise
const PADDLES = 1.7;                    // rad/s: how fast it comes round on the water

export class Waterbirds extends Walkers {
  constructor(K, game) { super(K, game); this.stones = new Map(); }

  // ------------------------------------------------------------ the water
  /** The water at (x, z): { y: how high it stands, deep }, or null where there's none, or it runs. */
  wet(x, z) {
    const s = this.island.sample(x, z), w = s.water;
    if (w.depth > 0) return Number.isNaN(w.lake) || Math.hypot(w.fx, w.fz) > 0.25 ? null : { y: w.lake, deep: w.lake - s.h };
    return s.h < 0 ? { y: 0, deep: -s.h } : null;
  }
  /** How deep it is there, if that's the same water, standing at y; or -1. */
  deep(x, z, y) { const w = this.wet(x, z); return w && Math.abs(w.y - y) < 0.2 ? w.deep : -1; }
  /** Is it deep enough all the way from a to b? */
  open(a, b, y, least = 0.8) {
    const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 4);
    for (let k = 1; k <= n; k++) if (this.deep(a.x + ((b.x - a.x) * k) / n, a.z + ((b.z - a.z) * k) / n, y) < least) return false;
    return true;
  }
  /** Deep enough all round, r m off? */
  round(x, z, y, r, least) { for (let k = 0; k < 8; k++) if (this.deep(x + Math.cos(k * 0.785) * r, z + Math.sin(k * 0.785) * r, y) < least) return false; return true; }

  // ------------------------------------------------------------ where they live
  * seek(i, j) {
    const { island: isl, K } = this, { hash } = isl, C = K.CELL, N = K.SEED;
    if (hash(i, j, N) > K.KEEPS) return null;
    let at = null;
    for (let n = 0; n < 90; n++) {                                               // the most sheltered water; for harlequins, where there are boulders to climb out on, or cliffs
      const x = (i + hash(i, j * 91 + n, N + 1)) * C, z = (j + hash(i * 91 + n, j, N + 2)) * C, w = this.wet(x, z);
      if (n % 6 === 5) yield;
      if (!w || w.deep < 1.6 || (w.y && !K.LAKES)) continue;
      const { e, cliffy } = isl.sample(x, z);
      if (!w.y && (e > -K.SPOTS[0] || e < -K.SPOTS[1])) continue;
      if (!this.round(x, z, w.y, K.ROCKS ? 6 : 14, 1)) continue;
      let land = 0;
      for (let a = 0; a < 12; a++) for (const r of K.ROCKS ? [30] : [70, 150, 260]) if (this.deep(x + Math.cos(a * 0.5236) * r, z + Math.sin(a * 0.5236) * r, w.y) < 0) { land++; break; }
      const score = K.ROCKS ? Math.min(this.rocks(x, z, 80).length, 6) + cliffy + 0.5 * hash(i, j * 91 + n, N + 3) : w.y ? 0.55 + 0.4 * hash(i, j, N + 3) : land / 12;
      if (K.ROCKS ? !land : !w.y && land < 4) continue;
      if (!at || score > at.score) at = { score, x, z, y: w.y };
      yield;
    }
    if (!at) return null;
    const { x, z, y } = at, A = air(isl), waters = [];
    for (let n = 0; n < 40 && waters.length < 4; n++) {                         // where they can come down
      const a = hash(i * 47 + n, j, N + 4) * TAU, r = n ? (0.35 + 0.95 * hash(i, j * 47 + n, N + 5)) * K.ROAM : 0, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (n % 4 === 3) yield;
      if (waters.some((q) => Math.hypot(q.x - px, q.z - pz) < 45) || this.deep(px, pz, y) < 1.4 || !this.round(px, pz, y, 7, 0.9)) continue;
      const ways = A.lines(px, y, pz, true, true).filter((h) => [-6, -3, 3, 6].every((m) => this.deep(px + Math.cos(h) * m, pz + Math.sin(h) * m, y) > 0.6));
      yield;
      if (ways.length < 2) continue;
      const places = Array.from({ length: 11 }, (_, k) => { const m = Math.max(K.SPACE, 1.8) * 0.8 * Math.sqrt(k + 0.2), c = k * 2.4 + n; return { x: px + Math.cos(c) * m, y, z: pz + Math.sin(c) * m, id: null, low: true, flat: true, wet: true, ways }; }).filter((p) => this.deep(p.x, p.z, y) > 0.8);
      waters.push({ x: px, z: pz, places });
    }
    const rocks = [];
    if (K.ROCKS) for (const p of this.rocks(x, z, 90)) { yield; const { ways, outs } = this.shoreWays(A, p); if (ways.length && outs.length) rocks.push({ ...p, id: null, low: true, flat: true, wet: false, ways, outs }); }
    const r = hash(i, j, N + 6), many = K === LOON ? (r < 0.34 ? 1 : r < 0.86 ? 2 : 3) : K.ROCKS ? 3 + Math.floor(6 * r) : 4 + Math.floor(6 * r);
    const birds = Array.from({ length: many }, (_, k) => ({ kind: K.KINDS[(K === LOON ? hash(i, j * 13 + k, N + 7) < 0.55 : k ? hash(i, j * 13 + k, N + 7) < 0.52 : true) ? 0 : 1], size: Math.round((0.95 + 0.1 * hash(j * 13 + k, i, N + 8)) * 100) / 100 }));
    return { key: `${i},${j}`, x, z, y, waters, rocks, birds };
  }

  /** Where a duck can stand on the boulders at the edge of the sea, within r m of (x, z), the highest of each first: [{ x, y, z, of: which boulder }]. */
  rocks(x, z, r) {
    const out = [], C = ROCK_CELL, isl = this.island;
    for (let i = Math.floor((x - r) / C); i <= Math.floor((x + r) / C); i++) for (let j = Math.floor((z - r) / C); j <= Math.floor((z + r) / C); j++) {
      const key = `${i},${j}`;
      let tops = this.stones.get(key);
      if (!tops) { if (this.stones.size > 4000) this.stones.clear(); this.stones.set(key, (tops = this.tops(rockAt(isl, i, j), key))); }
      for (const p of tops) if (Math.hypot(p.x - x, p.z - z) < r) out.push(p);
    }
    return out;
  }
  tops(b, of) {
    if (!b || b.y > 2.2 || b.scale < 0.36) return [];
    let by = false;                                                              // the sea just by it
    for (let a = 0; a < 8 && !by; a++) { const w = this.wet(b.x + Math.cos(a * 0.785) * 12, b.z + Math.sin(a * 0.785) * 12); by = !!w && !w.y && w.deep > 0.3; }
    if (!by) return [];
    const c = Math.cos(b.rot), s = Math.sin(b.rot), k = b.scale, out = [];
    for (const [x, y, z] of [...BOULDER[b.look]].sort((p, q) => q[1] - p[1])) {
      const p = { x: b.x + (x * c + z * s) * k, y: b.y + y * k, z: b.z + (z * c - x * s) * k, of };
      if (p.y > 0.5 && p.y > this.island.height(p.x, p.z) + 0.15 && out.length < 4 && !out.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 0.5)) out.push(p);
    }
    return out;
  }

  /** Which ways a duck can come to a rock, and which it can leave by: in from the sea, facing the land, and out again. */
  shoreWays(A, { x, y, z }) {
    const isl = this.island, ways = [], outs = [], rises = (h, list, most) => list.some((m) => isl.height(x + Math.cos(h) * m, z + Math.sin(h) * m) > y + most(m));
    for (let k = 0; k < 16; k++) {
      const h = (k / 16) * TAU;
      if (!rises(h, [0.4, 0.8], () => 0.12) && !rises(h + Math.PI, [0.5, 1, 2, 3, 4], (m) => 0.05 * m) && A.clear(x, y, z, h + Math.PI, 42, (m) => 0.3 + 0.2 * m)) ways.push(h);
      if (!rises(h, [0.5, 1, 2, 3, 4], (m) => 0.05 + 0.08 * m) && A.clear(x, y, z, h, 42, (m) => 0.6 + 0.2 * m)) outs.push(h);
    }
    return { ways, outs };
  }

  // ------------------------------------------------------------ coming to be
  wake(home) {
    const { K } = this, late = this.dark(), f = { home, birds: [], at: { x: home.x, z: home.z }, turn: this.any(0, TAU), feeding: !late && this.rand() < 0.6, change: this.any(20, 120), shift: this.any(...K.SHIFTS), ashore: home.rocks.length > 0 && this.rand() < 0.45, voice: this.any(6, 70), way: null, panic: null, said: -1e9, to: null };
    this.flocks.set(home.key, f);
    home.birds.forEach((b, n) => {
      const d = Object.assign(this.hatch(home, b, n), { n, trip: null, going: null, hurry: 1, moves: false, dives: 0 }), rock = f.ashore && this.rand() < 0.8 ? this.free(f, d, home.rocks)[0] : null;
      f.birds.push(d);
      if (rock) { this.sit(d, rock, this.any(20, 160)); d.yaw = this.seaward(d); return; }
      const s = this.slot(f, d), q = this.deep(s.x, s.z, home.y) > 0.8 ? s : { x: home.x + this.any(-2, 2), z: home.z + this.any(-2, 2) };
      this.put(d, q.x, q.z, home.y); d.yaw = this.any(0, TAU);
      this.start(d, late && K !== LOON ? K.ACT.rest : K.ACT.float, this.any(0, 7)); d.left = this.any(0, 5);
    });
  }
  /** On the water there. */
  put(d, x, z, y) { d.perch = { x, y, z, id: null, flat: false, wet: true, ways: [] }; d.foot = { x, y, z }; d.rest = 1e9; this.stand(d); }
  /** Its own place in the party. */
  slot(f, d) { const m = this.K.SPACE * Math.sqrt(d.n + 0.3), a = d.n * 2.4 + f.turn; return { x: f.at.x + Math.cos(a) * m, z: f.at.z + Math.sin(a) * m }; }

  // ------------------------------------------------------------ the party
  step(dt, drawn) {
    super.step(dt, drawn);
    if (dt <= 0) return;
    for (const f of this.flocks.values()) {
      const quiet = this.night || this.bad;
      if ((f.change -= dt) <= 0) { f.feeding = !f.feeding && !(this.night) && this.rand() < 0.9; f.change = f.feeding ? this.any(70, 190) : this.any(50, 140); }
      if ((f.shift -= dt) <= 0) { f.shift = this.any(...this.K.SHIFTS); this.moveOn(f, quiet); }
      if (this.K.ACT.wail !== undefined) this.voices(f, dt);
    }
  }

  /** Somewhere else for a while: swimming, on the wing, or out on the rocks. */
  moveOn(f, quiet) {
    const { K } = this, H = f.home;
    if (H.rocks.length && !this.bad) {
      const out = f.ashore ? this.rand() < 0.3 : !quiet && this.rand() < 0.6 && this.off(H.rocks[0].x, H.rocks[0].z) > 20;
      if (out !== f.ashore) { f.ashore = out; for (const d of f.birds) { if (d.perch?.wet) d.moves = out && this.rand() < 0.85; else d.rest = Math.min(d.rest, this.any(0, 20)); } if (out) return; }
    }
    if (!quiet && H.waters.length > 1 && this.rand() < K.WANDERS) { f.to = null; for (const d of f.birds) if (d.perch?.wet) d.moves = true; return; }
    if (this.night && this.K !== LOON) return;                                    // asleep on the water
    const at = this.where2(f, false);
    if (at) f.at = at;
  }

  /** A place on the water they can swim to: { x, z }, or null. fled: well away from everyone. */
  where2(f, fled) {
    const { K } = this, H = f.home, one = f.birds.find((d) => d.perch?.wet) ?? f.at, still = [], going = [];
    for (const p of this.near ?? []) if (Math.hypot(p.x - H.x, p.z - H.z) < K.ROAM + 120) ((this.pace.get(p.id)?.v ?? 0) < 0.4 ? still : going).push(p);
    let best = null;
    for (let k = 0; k < 12; k++) {
      const a = this.any(0, TAU), r = K.ROAM * Math.sqrt(this.rand()), p = k === 0 && still.length && !fled ? this.toward(still[0], one) : { x: H.x + Math.cos(a) * r, z: H.z + Math.sin(a) * r };
      if (this.deep(p.x, p.z, H.y) < 1.4 || !this.round(p.x, p.z, H.y, 4, 0.9)) continue;
      let good = this.rand() - Math.hypot(p.x - one.x, p.z - one.z) / (fled ? 160 : 45);          // mostly not far: they've all day
      for (const q of still) { const m = Math.hypot(q.x - p.x, q.z - p.z); good += fled ? Math.min(m, 80) / 40 : m < K.DARES ? -2 : 1.1 * (1 - Math.min(m - K.DARES, 90) / 90); }                 // someone who keeps still is worth a look
      for (const q of going) good += Math.min(Math.hypot(q.x - p.x, q.z - p.z), 80) / (fled ? 40 : 60);
      if ((!best || good > best.good) && this.open(one, p, H.y)) best = { ...p, good };
    }
    return best && { x: best.x, z: best.z };
  }
  /** As near as they dare to p, coming from `one`. */
  toward(p, one) { const m = Math.hypot(one.x - p.x, one.z - p.z) || 1, r = Math.min(m, this.K.DARES + this.any(1, 12)); return { x: p.x + ((one.x - p.x) / m) * r, z: p.z + ((one.z - p.z) / m) * r }; }

  /** The loons' long call: at dusk, in the night and at first light above all, and one answers another. */
  voices(f, dt) {
    const { ACT } = this.K, h = this.hour(), often = this.bad ? 0 : h < 4 || h > 21.5 ? 0.7 : h < 7.5 || h > 18 ? 1.25 : 0.2;
    if (f.reply && this.t > f.reply.at) { const d = f.reply.d; f.reply = null; this.say(d, ACT.wail); }
    if ((f.voice -= dt * often) > 0) return;
    f.voice = this.any(70, 200);
    const list = f.birds.filter((d) => d.perch?.wet && this.K.WET.has(d.act) && !d.going && d.worry < 0.4);
    if (!list.length) { f.voice = 6; return; }
    const d = list[Math.floor(this.rand() * list.length)], o = list.find((q) => q !== d);
    this.say(d, ACT.wail);
    if (o && this.rand() < 0.65) f.reply = { d: o, at: this.t + this.any(4.2, 6.5) };
  }
  /** One calls out, or shows off: if it's free to. */
  say(d, act) { if (!d.perch?.wet || !this.K.WET.has(d.act) || d.going) return false; this.start(d, act); d.left = LASTS[this.K.ACTS[act]]; d.hurry = 1; return true; }
  /** From the testing tools: the nearest loon calls. */
  prompt(x, z) {
    const d = [...this.flocks.values()].flatMap((f) => f.birds).filter((q) => q.perch?.wet && this.K.WET.has(q.act) && !q.going).sort((p, q) => Math.hypot(p.x - x, p.z - z) - Math.hypot(q.x - x, q.z - z))[0];
    return d && this.say(d, this.K.ACT.wail) ? d : null;
  }

  // ------------------------------------------------------------ on the water
  sitting(d, f, dt) {
    if (!d.perch.wet) { d.shy = null; super.sitting(d, f, dt); return; }
    const { ACT, ACTS } = this.K, way = d.going ? yawOf(d.going.h) : d.face, off = way === null ? 0 : turnTo(way - d.yaw), fast = d.going?.fled ? 3 : d.hurry;
    if (Math.abs(off) > 0.004) d.yaw += clamp(off * 5, -PADDLES * fast, PADDLES * fast) * dt;
    if (d.going) {                                                               // about to take off, once it's facing the right way
      if (Math.abs(off) < 0.02 || d.since > 6) this.off2(d, f);
      else { this.stand(d); }
      return;
    }
    let { x, z } = d.foot;
    const y = d.foot.y;
    if (d.act === ACT.swim) { const v = this.K.SWIMS * d.size * d.hurry * clamp(1.15 - Math.abs(off), 0.15, 1); x -= Math.sin(d.yaw) * v * dt; z -= Math.cos(d.yaw) * v * dt; }
    for (const o of f.birds) if (o !== d && o.perch?.wet && this.K.WET.has(o.act)) {      // room between them
      const m = Math.hypot(d.foot.x - o.x, d.foot.z - o.z), r = Math.min(this.K.SPACE * 0.6, 1.1);
      if (m < r && m > 1e-3) { x += ((d.foot.x - o.x) / m) * Math.min(r - m, 0.3 * dt); z += ((d.foot.z - o.z) / m) * Math.min(r - m, 0.3 * dt); }
    }
    if (x !== d.foot.x || z !== d.foot.z) {
      if (this.deep(x, z, y) > 0.4) { d.foot = { x, y, z }; d.perch.x = x; d.perch.z = z; }
      else if (d.act === ACT.swim) { d.face = Math.atan2(d.x - f.home.x, d.z - f.home.z); d.left = Math.min(d.left, 3); if (this.deep(d.foot.x, d.foot.z, y) < 0.4) { d.foot = { x: d.foot.x - Math.sin(d.face) * 0.3 * dt, y, z: d.foot.z - Math.cos(d.face) * 0.3 * dt }; } }
    }
    this.stand(d);
    d.left -= dt;
    if (d.fright && this.t > d.fright) { d.fright = 0; d.worry = 1.2; }
    if (d.worry >= 1) { this.scared(d, f); return; }
    if (d.shy) {                                                                 // off, heads up, before it comes to that
      const from = Math.atan2(d.shy.x - d.x, d.shy.z - d.z);
      if (ACT.laugh !== undefined && d.act !== ACT.laugh && d.worry > 0.25 && this.t - f.said > 14 && this.rand() < 0.5) { f.said = this.t; this.say(d, ACT.laugh); return; }
      if (d.act === ACT.laugh && d.left > 0) return;
      d.hurry = HURRY; d.face = from + clamp(turnTo((d.face ?? d.yaw) - from), -0.7, 0.7);
      if (d.act !== ACT.swim) this.start(d, ACT.swim);
      d.left = 1.2;
      f.at = { x: d.x - Math.sin(from) * 12, z: d.z - Math.cos(from) * 12 };      // the others come along
      return;
    }
    if (d.left > 0) return;
    d.hurry = 1;
    this.afloat(d, f, ACTS);
  }

  /** What next, on the water? */
  afloat(d, f) {
    const { ACT } = this.K, r = this.rand(), go = this.slot(f, d), m = Math.hypot(go.x - d.x, go.z - d.z), late = this.night || this.bad;
    if (d.moves && !this.bad) { if (this.leave(d, f, false)) return; if (this.rand() < 0.2) d.moves = false; }
    if (m > this.K.SPACE * 1.2 + 1.5) {
      if (d.act !== ACT.swim) this.start(d, ACT.swim);
      d.face = Math.atan2(d.x - go.x, d.z - go.z); d.left = Math.min(m / this.K.SWIMS, this.any(3, 7)); d.hurry = m > 25 ? 1.35 : 1;
      return;
    }
    d.face = null;
    if (d.act === ACT.peer && f.feeding && this.down2(d, f)) return;              // it has seen something
    if (d.act !== ACT.float) { this.start(d, ACT.float); d.left = d.act === ACT.surface ? 2 : this.any(1.2, 4); return; }
    if (f.feeding && !this.night) {
      if (r < 0.3) { d.left = LASTS.peer; this.start(d, ACT.peer); }
      else if (r < 0.9 && this.down2(d, f)) this.together(d, f);
      else d.left = this.any(1, 4);
      return;
    }
    const mate = d.kind === 'drake' && f.birds.some((o) => o.kind === 'hen' && Math.hypot(o.x - d.x, o.z - d.z) < 14 && this.K.WET.has(o.act)), show = ACT.throw ?? ACT.nod;
    if (late && this.K !== LOON ? r < 0.9 : r < 0.3) { d.left = this.any(18, late ? 80 : 45); this.start(d, ACT.rest); }
    else if (late) d.left = this.any(4, 14);
    else if (r < 0.48) { d.left = LASTS.preen; this.start(d, ACT.preen); }
    else if (r < 0.56) { d.left = this.K === LOON ? 4 : LASTS.stretch; this.start(d, ACT.stretch); }
    else if (r < 0.80 && mate && show !== undefined) this.say(d, show);
    else if (r < 0.88) { this.start(d, ACT.swim); d.face = this.any(0, TAU); d.left = this.any(2, 6); }
    else d.left = this.any(3, 10);
  }

  /** One dives, and those by it do the same, one after another. */
  together(d, f) { if (this.K !== LOON) for (const o of f.birds) if (o !== d && o.act === this.K.ACT.float && Math.hypot(o.x - d.x, o.z - d.z) < 9 && this.rand() < 0.75) o.left = Math.min(o.left, this.any(0.2, 2.2)); }

  // ------------------------------------------------------------ getting away
  scared(d, f) {
    const { K } = this;
    if (!f.panic || this.t > f.panic.until) {                                     // the first to go settles how
      f.panic = { until: this.t + 5, fly: this.rand() < K.FLIES && !this.bad && !this.night };
      const at = this.where2(f, true);
      if (at) f.at = at;
      f.shift = this.any(...K.SHIFTS); f.feeding = false; f.change = this.any(30, 80); f.to = null;
    }
    for (const o of f.birds) if (o !== d && o.perch && !o.fright && !o.going && Math.hypot(o.x - d.x, o.z - d.z) < 12 && this.rand() < 0.85) o.fright = this.t + this.any(0.05, 1);
    if (f.panic.fly && this.leave(d, f, true)) { d.worry = 0.2; return; }
    if (this.down2(d, f, d.from)) { d.worry = 0.2; return; }
    if (this.busy < 1 && this.rand() < 0.1 && this.leave(d, f, true)) { d.worry = 0.2; return; }
    if (d.act !== K.ACT.swim) this.start(d, K.ACT.swim);                          // too shallow to dive: as fast as its feet will go
    d.hurry = 2.2; if (d.from) d.face = Math.atan2(d.from.x - d.x, d.from.z - d.z); d.left = 0.8; d.worry = 0.99;
  }

  // ------------------------------------------------------------ beneath it
  /** It dives, if there's depth for it: for food, or (from) to get away from somebody. */
  down2(d, f, from = null) {
    const { K } = this, y = d.foot.y;
    const ahead = { x: d.foot.x - Math.sin(d.yaw), z: d.foot.z - Math.cos(d.yaw) };
    if (this.deep(d.foot.x, d.foot.z, y) < 0.95 || this.deep(ahead.x, ahead.z, y) < 0.9) return false;
    const v = from ? DASH : KICKS, T = from ? this.any(9, 17) : this.any(...K.FEEDS[0]), back = this.slot(f, d);
    let to = null, best = -1e9;
    for (let k = 0; k < (from ? 12 : 6); k++) {
      const a = from ? Math.atan2(d.z - from.z, d.x - from.x) + this.any(-1.4, 1.4) : this.any(0, TAU), r = from ? v * T * this.any(0.6, 1) : this.any(2, Math.min(v * T * 0.7, K.SPACE * 3 + 5)), o = from ? d : back, p = { x: o.x + Math.cos(a) * r, z: o.z + Math.sin(a) * r };
      const good = (from ? Math.min(...this.near.map((q) => Math.hypot(q.x - p.x, q.z - p.z)), 90) : this.rand() * 10) - 0.15 * Math.hypot(p.x - f.home.x, p.z - f.home.z) * (Math.hypot(p.x - f.home.x, p.z - f.home.z) > K.ROAM ? 1 : 0);
      if (good > best && this.open(d, p, y, 0.9)) { best = good; to = p; }
    }
    if (!to) { if (from) return false; to = { x: d.x - Math.sin(d.yaw), z: d.z - Math.cos(d.yaw) }; }
    d.trip = { to, T, t: 0, v, deep: from ? this.any(1.2, 2.6) : this.any(...K.FEEDS[1]), fled: !!from, turn: this.any(-1, 1) };
    d.face = null; d.shy = null; d.hurry = 1; d.bank = 0; d.dives++;
    this.start(d, K.ACT.dive);
    return true;
  }

  under(d, f, dt) {
    const c = d.trip, y = d.foot.y, S = this.K.PATHS.surface(0)[1] * d.size, off = Math.hypot(c.to.x - d.x, c.to.z - d.z);
    c.t += dt;
    if (off < 1.5 && c.t < c.T - 2) {                                            // there: about, near the bottom, for something to eat; or on, if it's getting away
      const a = this.any(0, TAU), r = this.any(3, 9), p = c.fled ? { x: d.x - Math.sin(d.yaw) * 6, z: d.z - Math.cos(d.yaw) * 6 } : { x: d.x + Math.cos(a) * r, z: d.z + Math.sin(a) * r };
      if (this.open(d, p, y, 0.9)) c.to = p; else if (c.fled) c.t = c.T;
    }
    d.v += clamp((off < 1.5 ? 0.5 : c.v) - d.v, -2 * dt, 2.5 * dt);
    d.yaw += clamp(turnTo(Math.atan2(d.x - c.to.x, d.z - c.to.z) - d.yaw) * 2.5, -2.2, 2.2) * dt;
    const x = d.x - Math.sin(d.yaw) * d.v * dt, z = d.z - Math.cos(d.yaw) * d.v * dt, deep = this.deep(x, z, y);
    if (deep > 0.75) { if (y - Math.max(deep - 0.3, 0.45) < d.y + 0.85 * dt) { d.x = x; d.z = z; } else d.v = Math.min(d.v, 0.3); } else { c.to = { x: f.home.x, z: f.home.z }; d.v = Math.min(d.v, 0.4); }
    const bed = Math.max(Math.min(deep > 0 ? deep : 9, this.deep(d.x, d.z, y)) - 0.3, 0.45), left = c.T - c.t, low = -Math.min(c.deep, bed), rise = 0.7;
    const want = y + Math.min(S, Math.max(low, S - Math.max(left - 0.5, 0) * rise)), was = d.y;      // down, and up in good time
    d.y += clamp(Math.max(want, Math.min(y - bed, y + S)) - d.y, -0.85 * dt, 0.85 * dt);
    d.slope = clamp((d.y - was) / Math.max(d.v * dt, 1e-4), -1.3, 1.3);
    if (left > 0 || d.y < y + S - 0.04 || deep < 0.75) return;
    if (c.t < c.T + 9 && (this.off(d.x, d.z) < this.K.REACH.walk * 0.8 || f.birds.some((o) => o !== d && this.K.WET.has(o.act) && Math.hypot(o.x - d.x, o.z - d.z) < 0.9))) { if (off < 1.5) { const a = c.turn * 3 + c.t; c.to = { x: d.x + Math.cos(a) * 5, z: d.z + Math.sin(a) * 5 }; } return; }      // not just there
    d.foot = { x: d.x, y, z: d.z }; d.trip = null; d.v = 0; d.slope = 0;
    this.start(d, this.K.ACT.surface); this.moving(d, 'surface');
  }

  // ------------------------------------------------------------ off, and down again
  leave(d, f, fled) {
    if (!d.perch.wet) return super.leave(d, f, fled);
    if (this.busy >= 1 || f.home.waters.length < (fled ? 1 : 2) - (d.moves && f.ashore ? 1 : 0)) return false;
    this.busy++;
    const { K } = this, now = heading(d.yaw), away = fled && d.from ? Math.atan2(d.foot.z - d.from.z, d.foot.x - d.from.x) : null, [wx, wz] = this.wind(), E = this.lifts(), list = [], { x, y, z } = d.foot;
    for (let k = 0; k < 14; k++) { const h = (k / 14) * TAU; list.push([h, 0.35 * Math.abs(turnTo(h - now)) - (away === null ? 0 : 1.8 * Math.cos(h - away)) + 0.10 * (Math.cos(h) * wx + Math.sin(h) * wz) + 0.4 * this.rand()]); }
    list.sort((p, q) => p[1] - q[1]);
    let tried = 0;
    this.A ??= air(this.island);
    for (const [h] of list.slice(0, fled ? 8 : 14)) {
      let clear = true;
      for (let m = 2; m <= E.a + 2 && clear; m += 4) clear = this.deep(x + Math.cos(h) * m, z + Math.sin(h) * m, y) > 0.3;
      if (!clear || !this.A.clear(x, y + 0.9, z, h, E.a + 34, (m) => 0.2 * Math.max(m - E.a, 0))) continue;
      const goal = this.choose(d, f, { x: x + Math.cos(h) * E.a, y: y + E.u * d.size, z: z + Math.sin(h) * E.a, h, v: E.v, slope: E.slope }, fled);
      if (goal) { d.going = { h, goal, fled }; d.moves = false; d.shy = null; d.face = null; this.start(d, K.ACT.swim); return true; }
      if (++tried > 1) break;
    }
    return false;
  }
  /** Where the running and rising ends, and how fast: { a, u, v, slope }. */
  lifts() { const R = this.K.RISES, L = this.K.RUN; return L ? { a: R.a + L, u: R.u, v: Math.sqrt(R.v ** 2 + 2 * 2.1 * L), slope: 0 } : R; }
  /** Up it goes. */
  off2(d, f) {
    const { goal, h, fled } = d.going;
    Object.assign(d, { yaw: yawOf(h), going: null, goal, perch: null, ring: null, turn: [yawOf(h), 0], run: 0 });
    this.start(d, this.K.ACT.rise);
    if (fled) this.fled(d, f);
  }

  doing(d, f, dt) {
    const { ACT, RUN, RISES } = this.K;
    switch (d.act) {
      case ACT.rise: this.moving(d, 'rise', (over) => { if (!RUN) { this.fly(d, f, RISES, over); return; } d.v = RISES.v; this.start(d, ACT.patter); this.patter(d, f, over); }); return true;
      case ACT.dive: this.moving(d, 'dive', (over) => { d.v = 1; this.start(d, ACT.under); this.under(d, f, Math.max(over, 1e-3)); }); return true;
      case ACT.under: this.under(d, f, dt); return true;
      case ACT.surface: this.moving(d, 'surface', () => { this.put(d, d.x, d.z, d.foot.y); this.start(d, ACT.float); d.left = this.any(2, f.feeding ? 9 : 5); }); return true;
      default: if (ACT.patter !== undefined && d.act === ACT.patter) { this.patter(d, f, dt); return true; } return super.doing(d, f, dt);
    }
  }
  /** Running over the water, faster and faster. */
  patter(d, f, dt) {
    d.v += 2.1 * dt; d.run += d.v * dt;
    const E = this.lifts(), over = d.run - this.K.RUN, a = this.K.RISES.a + d.run;
    if (over >= 0) { this.fly(d, f, E, over / E.v); return; }
    d.x = d.foot.x - Math.sin(d.yaw) * a; d.z = d.foot.z - Math.cos(d.yaw) * a; d.y = d.foot.y + this.K.RISES.u * d.size;
  }

  // ------------------------------------------------------------ where to
  free(f, d, list) { return list.filter((p) => !f.birds.some((o) => o !== d && (o.goal?.perch === p || o.going?.goal.perch === p || (o.perch && Math.hypot(o.x - p.x, o.z - p.z) < 0.8)))); }
  next(d, f) {                                                                   // on a rock
    if (d.rest <= 0 && this.leave(d, f, false)) return;
    if (d.rest <= 0) d.rest = 2;
    if (this.rand() < 0.3) d.face = this.seaward(d);
    d.left = this.any(4, 12);
  }
  choose(d, f, from, fled = false) {
    const H = f.home, late = this.night || this.bad;
    if (!H.waters.length) return null;
    if (!fled && !late && f.ashore && H.rocks.length) { const g = this.toPlace(d, from, this.free(f, d, H.rocks).filter((p) => this.off(p.x, p.z) > 16).sort((p, q) => Math.hypot(p.x - H.rocks[0].x, p.z - H.rocks[0].z) - Math.hypot(q.x - H.rocks[0].x, q.z - H.rocks[0].z)), 3); if (g) return g; }
    if (!f.to || this.t > f.to.until) {
      const list = H.waters.map((w) => ({ w, good: this.rand() + Math.min(this.off(w.x, w.z), 120) / (fled ? 40 : 90) - (d.foot && Math.hypot(w.x - d.foot.x, w.z - d.foot.z) < 40 && !fled && d.foot.y === H.y ? 0.6 : 0) })).sort((p, q) => q.good - p.good);
      f.to = { list: list.map((q) => q.w), until: this.t + 25 };
    }
    for (const w of f.to.list) { const g = this.toPlace(d, from, this.free(f, d, w.places), 1); if (g) { g.water = w; return g; } }
    return null;
  }
  landed(d, f) { const w = d.goal.water; super.landed(d, f); if (w) { f.at = { x: w.x, z: w.z }; f.shift = Math.max(f.shift, 30); } }
  down(d) { d.left = this.any(1, 4); d.moves = false; if (d.perch.wet) this.put(d, d.foot.x, d.foot.z, d.foot.y); else { d.rest = this.any(60, 260); d.face = this.seaward(d); } }
  /** The way it stands on a rock: facing the water, ready to go. */
  seaward(d) { const { outs } = d.perch; return yawOf(outs[Math.floor(this.rand() * outs.length)]); }

  /** Told of half as often as the rest, like the gulls: what they do is slow. */
  tell() { return (this.odd = !this.odd) ? super.tell() : undefined; }
}
export class Loons extends Waterbirds { constructor(game) { super(LOON, game); } }
export class Harlequins extends Waterbirds { constructor(game) { super(HARLEQUIN, game); } }
export class Goldeneyes extends Waterbirds { constructor(game) { super(GOLDENEYE, game); } }
