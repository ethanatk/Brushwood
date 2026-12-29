// The deer. Small bands, each with ground of its own: an open place where it feeds, mornings and evenings, and somewhere
// at the edge of the trees where it lies up through the middle of the day and most of the night. Both are worked out from
// the seed, so a band is found in the same place each time, and players can learn where to look.
//
// They're timid, not hopeless. What a band knows of you is one number, its worry (0..1). Walking up raises it, running or
// an engine raises it faster and from further off, and standing still lets it fall. As it rises they lift their heads and
// stare, then move off a little, and at 1, or if anyone is suddenly too near, they bolt for the trees. So they can be come
// close to by going a few steps while their heads are down and stopping when they look; and sitting quietly for a while
// wins some trust, and lets you closer still.
//
// A brown bear in sight (bears.js) is watched, from a good way off: heads up, a hoof stamped now and then, and between looks they feed on. If he comes nearer they drift off
// at a walk, and they only run from him close by. It's by sight they know him: his scent alone makes black-tailed deer sniff, not watch (WILDLIFE.md).
//
// Only bands within reach of a player exist: the rest are only places. The host's game moves them, and tells everyone else
// where they are (net.js), and this, as it happens:
//   event   { t: 'snort', x, z }      the alarm, as they go
// They face (-sin yaw, -cos yaw), as players do. How they look and move their limbs is render/deerView.js.
import { Net, push } from '../net/net.js';
import { TREE_CELL, treeAt, trunk } from '../world/trees.js';
import { seems } from './canoe.js';

// where they live
const CELL = 440, HERDS = 0.85;         // m: there's at most one band to a square this wide, and in how many there would be one, if it suits
const TRIES = 16;                       // spots looked at in a square
const COVER = [35, 130];                // m from where they feed to the trees where they lie up
const HIGH = 270;                       // m: none above this
export const WAKE = 270, SLEEP = 340;   // m from the nearest player: a band is there from this near, and until this far
/** What a band is made of, and how often: does, last year's fawns ('young'), and bucks. */
const BANDS = [[0.34, 'doe', 'young'], [0.56, 'doe', 'doe', 'young'], [0.70, 'doe', 'doe'], [0.82, 'doe', 'doe', 'young', 'buck'], [0.92, 'buck', 'buck'], [1.01, 'buck']];
const ANTLERS = 0.16;                   // how many bucks still have theirs on March 28
export const KINDS = ['doe', 'young', 'buck', 'antlers'];
export const SIZE = { doe: 1, young: 0.8, buck: 1.13, antlers: 1.13 };        // (assets/models/deer.json)
/** What one is doing, as told to friends. How it goes about is seen from its speed. */
export const ACT = { stand: 0, graze: 1, stamp: 2, rest: 3, bound: 4, watch: 5 };
// their day, h: out feeding between these
const FEEDS = [[4.6, 9.6], [15.6, 21.2]];

// how near someone may come (W alone runs; Shift walks): [they're noticed, they're fled from], m
const NEAR = { still: [22, 2], walk: [48, 15], run: [76, 25], engine: [130, 55] };
const UNAWARE = 6.5;                    // m: ... by a band at ease, from someone on foot: the more worried it is, the more of the above
const UNEASY = 8;                       // m: nearer than this even someone sitting still makes them edge away
const RISES = { still: 0, walk: 0.27, run: 0.42, engine: 0.75 };          // how fast worry grows, a second, close by
const FALLS = 0.055, SETTLES = 0.095;   // how fast it goes, a second; and with someone near who is keeping still
const BEAR = { seen: 125, heard: 40, shifts: 58, flee: 22 };                // m: a bear is watched from so near, in sight and out of it; they move off from him; and run
const TRUST = 70, FORGET = 240;         // s of someone's stillness close by that wins them over as far as it goes; and s for that to be lost
export const LOOK = 0.2, SHIFT = 0.62;  // worry at which they look up, and move off
const SAFE = 95, HID = 55;              // m: far enough, in the open and out of sight
const WARY = [150, 320];                // s before they think of going back to their own ground
// going about, m/s
const NIBBLE = 0.65, WALK = 1.05, TROT = 3.0, BOUND = 5.0, GALLOP = 9.6;
const RISE = 1.35;                      // s to get up from lying down, in a hurry (deerView.js plays it so)
const BODY = 0.42;                      // m: half as wide as they need to pass
const ROUND = 1.35;                     // rad: someone further round behind them than this they step round to see
const STEEP = 0.85;                     // rise over run they won't take

const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const turnTo = (a) => Math.atan2(Math.sin(a), Math.cos(a));     // the short way round
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class Deer {
  /** net: as for the other parts (loose.js). people(): everyone here, [{ id, x, y, z, yaw, mode, light }], y at their eyes; light: their
   *  flashlight's [yaw, pitch], or null. blocks(): [{ x, z, r }] fires, tents and the like, to go round. others(): [{ x, z }] what else they
   *  fear. hour(): of the day. rough(): is the weather so bad that they stay in the trees? dark(): is it night? beast(): the bear, or null (bears.js). */
  constructor({ island, net, people, beast = () => null, blocks = () => [], others = () => [], hour = () => 12, rough = () => false, dark = () => false, rand = Math.random, clock = () => performance.now() }) {
    Object.assign(this, { island, net, people, beast, blocks, others, hour, rough, dark, rand, clock });
    this.homes = new Map();             // "i,j" → the band that lives there, or null
    this.herds = new Map();             // host: "i,j" → those about now
    this.scared = new Map();            // "i,j" → { until, x, z }: put to flight, then left behind by everyone
    this.trees = new Map();
    this.pace = new Map();              // id → { x, z, v, vx, vz }: how fast everyone is going
    this.tracks = new Map();            // joined: id → { kind, track }
    this.told = new Map(); this.tellAll = 0; this.toldAll = -1e9;
    this.lookIn = 0; this.t = 0; this.stepped = -1e9;
    this.onSnort = () => {};
  }

  between(a, b) { return a + (b - a) * this.rand(); }

  // ------------------------------------------------------------ where they live
  tree(i, j) {
    const k = i * 65536 + j;
    let t = this.trees.get(k);
    if (t === undefined) { if (this.trees.size > 30000) this.trees.clear(); this.trees.set(k, (t = treeAt(this.island, i, j))); }
    return t;
  }

  /** Dry, and level enough to stand about on? */
  fair(x, z) {
    const s = this.island.sample(x, z), h = s.h;
    if (h < 2.2 || h > HIGH || s.water.depth > -0.6 || s.e < 18) return null;
    const forest = s.forest, meadow = s.meadow;
    let rise = 0;
    for (const [a, b] of [[7, 0], [-7, 0], [0, 7], [0, -7]]) rise = Math.max(rise, Math.abs(this.island.height(x + a, z + b) - h) / 7);
    return rise > 0.34 ? null : { forest, meadow, rise, h };
  }

  /** The band of square (i, j), or null: { key, feed, bed, deer: [kind] }. */
  home(i, j) {
    const key = `${i},${j}`;
    if (this.homes.has(key)) return this.homes.get(key);
    const { hash } = this.island;
    let best = null;
    if (hash(i, j, 401) < HERDS) for (let k = 0; k < TRIES; k++) {
      const x = (i + hash(i * 32 + k, j, 402)) * CELL, z = (j + hash(i * 32 + k, j, 403)) * CELL, g = this.fair(x, z);
      if (!g || g.forest > 0.22) continue;
      let bed = null;
      for (let q = 0; q < 12 && !bed; q++) for (let d = COVER[0]; d <= COVER[1]; d += 19) {
        const a = ((q * 5) % 12) * 0.5236, bx = x + Math.cos(a) * d, bz = z + Math.sin(a) * d;
        if (this.island.sample(bx, bz).forest < 0.45) continue;
        const b = this.fair(bx, bz);
        if (b) bed = { x: bx, z: bz };
        break;
      }
      if (!bed) continue;
      const score = 1 + 0.6 * g.meadow - 2 * g.rise - Math.abs(g.h - 40) / 400;
      if (!best || score > best.score) best = { score, feed: { x, z }, bed };
    }
    let home = null;
    if (best) {
      const r = hash(i, j, 404), [, ...kinds] = BANDS.find(([to]) => r < to);
      home = { key, feed: best.feed, bed: best.bed, shift: hash(i, j, 405) * 1.4 - 0.7, deer: kinds.map((k, n) => (k === 'buck' && hash(i * 8 + n, j, 406) < ANTLERS ? 'antlers' : k)) };
    }
    this.homes.set(key, home);
    return home;
  }

  /** The bands living within r m of (x, z), nearest first. */
  homesNear(x, z, r) {
    const out = [];
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
      const h = this.home(i, j);
      if (h) { const at = this.spot(h), d = Math.hypot(at.x - x, at.z - z); if (d < r) out.push({ home: h, at, d }); }
    }
    return out.sort((a, b) => a.d - b.d);
  }

  /** Are they out feeding now, by the clock? */
  feeding(home) {
    if (this.rough()) return false;
    const h = this.hour() + home.shift;
    return FEEDS.some(([a, b]) => h >= a && h < b);
  }
  spot(home) { return this.feeding(home) ? home.feed : home.bed; }

  // ------------------------------------------------------------ coming and going
  wake(home) {
    const flown = this.scared.get(home.key), still = flown && flown.until > this.t, at = still ? flown : this.spot(home), feeding = this.feeding(home);
    const herd = { home, key: home.key, at: { x: at.x, z: at.z }, feeding, worry: 0, trust: 0, mood: 'calm', t: 0, moveIn: this.between(30, 80), wary: still ? flown.until - this.t : 0, stampIn: 4, near: 1e9, deer: [] };
    home.deer.forEach((kind, n) => {
      let x = at.x, z = at.z;
      for (let k = 0; k < 12; k++) {
        const a = this.rand() * 6.2832, r = this.between(1, 4 + 2.2 * home.deer.length), px = at.x + Math.cos(a) * r, pz = at.z + Math.sin(a) * r;
        if (herd.deer.every((o) => Math.hypot(o.x - px, o.z - pz) > 2.4) && this.clear(px, pz)) { x = px; z = pz; break; }
      }
      const act = feeding ? (this.rand() < 0.8 ? ACT.graze : ACT.stand) : this.rand() < 0.8 ? ACT.rest : ACT.stand;
      herd.deer.push({ id: `${home.key},${n}`, kind, size: SIZE[kind], x, z, yaw: this.rand() * 6.2832, speed: 0, act, left: this.between(2, act === ACT.rest ? 120 : 14), to: null, want: 0, rising: 0, wait: 0, side: 1, way: 0, wayIn: 0, stuck: 0, best: 1e9, dash: 0 });
    });
    this.herds.set(home.key, herd);
  }

  /** Is there room to stand here, clear of trunks and whatever people have put up? */
  clear(x, z) {
    const i0 = Math.floor(x / TREE_CELL), j0 = Math.floor(z / TREE_CELL);
    for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) { const t = this.tree(i, j); if (t && Math.hypot(t.x - x, t.z - z) < trunk(t) + 0.9) return false; }
    return this.blocks().every((b) => Math.hypot(b.x - x, b.z - z) > b.r + 1) && this.island.sample(x, z).water.depth < -0.3;
  }

  /** Hours have gone by at once, everybody being asleep: they're wherever they'd be by now. */
  passed() { this.herds.clear(); this.scared.clear(); }

  /** Many times a second, drawn or not. */
  update(dt, day, deciding) {
    if (deciding && this.clock() - this.stepped > 250) for (let k = Math.ceil(dt / 0.1), n = k; n > 0; n--) this.step(dt / k, false);       // the host's tab is in the background: nothing is drawn, so they're moved from here
  }

  /** Host, or alone: dt s of their lives. drawn: is this for a frame about to be drawn? */
  step(dt, drawn = true) {
    if (drawn) this.stepped = this.clock();
    if (dt <= 0) return;
    this.t += dt;
    const all = this.people().filter((p) => p.mode !== 'fly' && p.mode !== 'cave');
    for (const p of all) {
      const w = this.pace.get(p.id), k = 1 - Math.exp(-dt * 5);
      if (!w || Math.hypot(p.x - w.x, p.z - w.z) > 60 * dt + 2) { this.pace.set(p.id, { x: p.x, z: p.z, vx: 0, vz: 0, v: 0 }); continue; }
      w.vx += ((p.x - w.x) / dt - w.vx) * k; w.vz += ((p.z - w.z) / dt - w.vz) * k; w.x = p.x; w.z = p.z; w.v = Math.hypot(w.vx, w.vz);
    }
    const look = (this.lookIn -= dt) <= 0;
    if (look) { this.lookIn = 0.2; this.gather(); }
    for (const h of this.herds.values()) {
      if (look) this.sense(h, all, 0.2);
      this.live(h, all, dt);
    }
  }

  /** Who should be about: one new square looked into at a time, since that takes a moment. */
  gather() {
    const all = this.people();
    let looked = false;
    for (const p of all) for (let i = Math.floor((p.x - WAKE) / CELL); i <= Math.floor((p.x + WAKE) / CELL); i++) for (let j = Math.floor((p.z - WAKE) / CELL); j <= Math.floor((p.z + WAKE) / CELL); j++) {
      const key = `${i},${j}`;
      if (this.herds.has(key)) continue;
      if (!this.homes.has(key)) { if (looked) continue; looked = true; }
      const home = this.home(i, j);
      if (!home) continue;
      const flown = this.scared.get(key), at = flown && flown.until > this.t ? flown : this.spot(home);
      if (Math.hypot(at.x - p.x, at.z - p.z) < WAKE) this.wake(home);
    }
    for (const [key, h] of this.herds) {
      if (all.some((p) => h.deer.some((d) => Math.hypot(d.x - p.x, d.z - p.z) < SLEEP))) continue;
      if (h.wary > 0) this.scared.set(key, { until: this.t + h.wary, ...h.at });
      this.herds.delete(key);
    }
  }

  // ------------------------------------------------------------ what they make of you
  /** Does the land hide p from (x, z)? */
  hidden(p, x, z) {
    const d = Math.hypot(p.x - x, p.z - z), top = this.island.height(x, z) + 0.95;
    for (let s = 5; s < d - 3; s += 7) if (this.island.height(p.x + ((x - p.x) * s) / d, p.z + ((z - p.z) * s) / d) > p.y + ((top - p.y) * s) / d) return true;
    return false;
  }

  /** Is someone's flashlight on this one? */
  lit(p, d, m) {
    if (!p.light || m > 45) return false;
    return Math.abs(turnTo(Math.atan2(p.x - d.x, p.z - d.z) - p.light[0])) < 0.2;
  }

  /** How someone is taken: 'still', 'walk', 'run' or 'engine'; null: not at all. */
  manner(p) {
    const v = seems(p.mode, this.pace.get(p.id)?.v ?? 0);
    if (p.mode === 'atv' || p.mode === 'boat' || p.mode === 'aboard') return v > 0.5 ? 'engine' : 'still';
    if (p.mode === 'tent' || p.mode === 'bed') return null;
    return v < 0.5 ? 'still' : v < 4.6 ? 'walk' : 'run';
  }

  /** A band's worry, dt s on. */
  sense(h, all, dt) {
    let rise = 0, bolt = null, quiet = false, nearest = 1e9, who = null;
    const lamp = this.dark();
    h.dazzled = false;
    const beings = [...all.map((p) => ({ ...p, how: this.manner(p) })), ...this.others().map((o) => ({ ...o, how: 'run', y: this.island.height(o.x, o.z) + 2 }))];
    for (const p of beings) {
      if (!p.how) continue;
      let d = 1e9, one = null;
      for (const o of h.deer) { const m = far(o, p); if (m < d) { d = m; one = o; } }
      if (d < nearest) { nearest = d; who = p; }
      if (d > 140) continue;
      let [notice, flee] = NEAR[p.how];
      if (p.how === 'walk') { notice -= 16 * h.trust; flee = UNAWARE + (flee - UNAWARE) * clamp(h.worry / 0.5, 0, 1) - 2 * h.trust; }                      // won over a little
      if (d > flee * 0.6 && this.hidden(p, one.x, one.z)) { notice *= 0.55; flee *= 0.6; }        // heard, not seen
      if (lamp) { notice *= 0.75; if (this.lit(p, one, d)) h.dazzled = true; }                      // caught in the light they stand and stare
      if (h.dazzled) flee *= 0.6;
      if (d < flee) { bolt = p; continue; }
      if (d > notice) continue;
      if (p.how === 'still') { if (d < UNEASY) rise = Math.max(rise, 0.16 * (1 - 0.5 * h.trust)); else quiet = true; continue; }
      const w = this.pace.get(p.id), toward = w && w.v > 0.1 ? (w.vx * (one.x - p.x) + w.vz * (one.z - p.z)) / (w.v * d) : 0.6;       // straight at them, or only by
      const heads = h.deer.filter((o) => o.act === ACT.graze && o.speed < 0.1).length / h.deer.length;     // with their heads down they see less
      rise = Math.max(rise, RISES[p.how] * ((notice - d) / (notice - flee)) ** 0.8 * (0.45 + 0.55 * clamp(toward, 0, 1)) * (1 - 0.45 * heads) * (h.dazzled ? 0.45 : 1));
    }
    const b = this.beast();
    let want = 0;
    if (b) {
      let d = 1e9, one = null;
      for (const o of h.deer) { const m = far(o, b); if (m < d) { d = m; one = o; } }
      if (d < BEAR.seen) want = this.minds(h, d, d < BEAR.heard || !this.hidden(b, one.x, one.z), dt);
      if (want && (!rise || d < nearest)) { who = b; nearest = Math.min(nearest, d); }
      if (d < BEAR.flee) bolt ??= b;
    }
    h.near = nearest; h.who = who;
    h.trust = clamp(h.trust + (quiet && nearest < 60 ? dt / TRUST : -dt / FORGET), 0, 1);
    if (h.mood === 'flee') return;
    h.worry = clamp(h.worry + (rise > 0 ? rise : -(quiet ? SETTLES : FALLS)) * dt, 0, 1);
    if (h.worry < want) h.worry = Math.min(h.worry + 0.25 * dt + (rise > 0 ? 0 : FALLS * dt), want);
    if (bolt || h.worry >= 1) this.bolt(h, bolt ?? who);
  }

  /** How worried a bear d m off makes them. While he keeps his distance they look up, feed a little, and look again. */
  minds(h, d, seen, dt) {
    if (!seen) return 0;
    if (d < BEAR.shifts) return SHIFT + 0.1;
    if (this.t - (h.bearAt ?? -1e9) > 30) { h.up = true; h.eyeIn = this.between(14, 28); }        // the first they've seen of him
    h.bearAt = this.t;
    if ((h.eyeIn -= dt) < 0) { h.up = !h.up; h.eyeIn = h.up ? this.between(8, 18) : this.between(12, 26); }
    return h.up ? 0.36 : 0;
  }

  /** A sudden noise at (x, z), heard this far, m: a tree coming down, say. */
  startle(x, z, reach) {
    for (const h of this.herds.values()) {
      const d = Math.min(...h.deer.map((o) => Math.hypot(o.x - x, o.z - z)));
      if (d < reach * 0.4) this.bolt(h, { x, z }); else if (d < reach && h.mood !== 'flee') h.worry = Math.min(h.worry + 0.45, 0.95);
    }
  }

  /** Away. */
  bolt(h, from) {
    if (h.mood === 'flee') return;
    const lead = h.deer.reduce((a, b) => (far(a, from) < far(b, from) ? a : b));
    h.mood = 'flee'; h.t = 0; h.worry = 1; h.trust *= 0.4; h.from = { x: from.x, z: from.z };
    h.to = this.away(h, from, 60, 115);
    this.net.event({ t: 'snort', x: Math.round(lead.x * 10) / 10, z: Math.round(lead.z * 10) / 10 });
    h.deer.forEach((d) => {
      d.wait = d === lead ? 0.05 : this.between(0.1, 0.55); d.dash = this.between(1.6, 3.6); d.left = 0;
      this.send(d, { x: h.to.x + this.between(-4, 4), z: h.to.z + this.between(-4, 4) });
    });
  }

  /** Somewhere a to b m off, away from `from`, best among trees. */
  away(h, from, a, b) {
    const m = this.middle(h), out = Math.atan2(m.z - from.z, m.x - from.x), all = this.people();
    let best = { x: m.x + Math.cos(out) * a, z: m.z + Math.sin(out) * a }, most = -1e9;
    const y = this.island.height(m.x, m.z);
    for (let k = 0; k < 18; k++) {
      const w = (this.rand() - 0.5) * (k < 12 ? 2.4 : 6.28), g = out + w, r = this.between(a, b), x = m.x + Math.cos(g) * r, z = m.z + Math.sin(g) * r, s = this.island.sample(x, z), hh = s.h;
      let good = s.forest * 1.2 - Math.abs(w) * 0.5 - (Math.abs(hh - y) / r) * 1.5 - (s.water.depth > -0.4 || hh < 1.5 || hh > HIGH + 40 ? 4 : 0);
      for (let q = 0.2; q < 1; q += 0.2) {                   // and the way there: no lake, no cliff
        const t = this.island.sample(m.x + (x - m.x) * q, m.z + (z - m.z) * q);
        if (t.water.depth > 0.6 || t.h < 0.5) good -= 2;
      }
      for (const p of all) if (Math.hypot(p.x - x, p.z - z) < 45) good -= 1.5;
      for (const p of [from, ...all]) {                      // nor past anybody, however good the trees behind them
        const px = p.x - m.x, pz = p.z - m.z, on = clamp((px * (x - m.x) + pz * (z - m.z)) / (r * r), 0, 1), by = Math.hypot(px - (x - m.x) * on, pz - (z - m.z) * on);
        if (by < Math.min(Math.hypot(px, pz) * 0.85, 60)) good -= 3;
      }
      if (good > most) { most = good; best = { x, z }; }
    }
    return best;
  }

  middle(h) { let x = 0, z = 0; for (const d of h.deer) { x += d.x / h.deer.length; z += d.z / h.deer.length; } return { x, z }; }
  send(d, to) { d.to = to; d.best = 1e9; d.stuck = 0; d.wayIn = 0; if (d.act === ACT.rest) d.rising = RISE; }

  // ------------------------------------------------------------ a band's life
  live(h, all, dt) {
    h.t += dt;
    if (h.mood === 'flee') this.flee(h, all, dt);
    else if (h.mood === 'shift') this.shift(h, dt);
    else if (h.worry > SHIFT) this.moveOff(h);
    else if (h.worry > LOOK || (h.mood === 'watch' && h.worry > LOOK * 0.55)) this.watch(h, dt);
    else this.calm(h, dt);
    for (const d of h.deer) this.go(h, d, dt);
  }

  /** Heads up, all eyes on whoever it is. */
  watch(h, dt) {
    if (h.mood !== 'watch') { h.mood = 'watch'; h.t = 0; h.stampIn = this.between(2.5, 6); for (const d of h.deer) d.wait = this.between(0, 0.9); }
    for (const d of h.deer) {
      if ((d.wait -= dt) > 0) continue;
      if (d.act === ACT.stamp && (d.left -= dt) > 0) continue;
      d.to = null;
      if (d.act === ACT.rest) continue;                        // (lying down, they look from where they are)
      d.act = ACT.watch;
      const w = h.who ?? h.from, off = w ? turnTo(Math.atan2(d.x - w.x, d.z - w.z) - d.yaw) : 0;
      if (Math.abs(off) > ROUND || (d.turning && Math.abs(off) > ROUND * 0.6)) { d.turning = true; d.yaw = turnTo(d.yaw + clamp(off * 2, -1.7, 1.7) * dt); } else d.turning = false;
    }
    if (h.worry > 0.34 && (h.stampIn -= dt) < 0) {
      h.stampIn = this.between(5, 11);
      const up = h.deer.filter((d) => d.act === ACT.watch && d.kind !== 'young' && d.speed < 0.05);
      if (up.length) { const d = up[Math.floor(this.rand() * up.length)]; d.act = ACT.stamp; d.left = 3; }
    }
  }

  /** Not liking it: off a little way at a walk, and then another look. */
  moveOff(h) {
    h.mood = 'shift'; h.t = 0;
    const from = h.who ?? this.middle(h), to = this.away(h, from, 20, 34);
    h.at = to;
    h.deer.forEach((d) => { d.wait = this.between(0, 1.2); this.send(d, { x: to.x + this.between(-5, 5), z: to.z + this.between(-5, 5) }); });
  }

  shift(h, dt) {
    const hurry = h.near < 26 ? TROT : WALK * 1.2;
    let going = false;
    for (const d of h.deer) {
      if ((d.wait -= dt) > 0) { going = true; continue; }
      if (d.to) { d.want = hurry; d.act = ACT.stand; going = true; }
    }
    if (going && h.t < 40) return;
    h.mood = 'watch'; h.t = 0; h.worry = Math.min(h.worry, 0.45); h.wary = Math.max(h.wary, this.between(40, 90));
    for (const d of h.deer) d.wait = 0;
  }

  flee(h, all, dt) {
    const near = Math.min(...all.filter((p) => this.manner(p)).map((p) => Math.min(...h.deer.map((d) => far(d, p)))), 1e9);
    let there = true, nearly = true;                       // nearly: so close to there that it's time to think where next, without a stop
    for (const d of h.deer) {
      if (d.to && far(d, d.to) > 12) nearly = false;
      if ((d.wait -= dt) > 0) { there = false; continue; }
      if (!d.to) continue;
      there = false;
      if (d.rising > 0) continue;
      d.dash -= dt;
      // off in bounds, all four feet together; then flat out if they're being run down, and easing to a trot
      if (d.dash > 0) { d.act = ACT.bound; d.want = BOUND; } else { d.act = ACT.stand; d.want = near < 48 ? GALLOP * (d.kind === 'young' ? 0.92 : 1) : near < SAFE ? 7 : TROT; }
    }
    if (!there && !(nearly && near < SAFE) && h.t < 45) return;
    const m = this.middle(h), p = all.reduce((a, b) => (a && far(a, m) < far(b, m) ? a : b), null);
    if (p && near < SAFE && !(near > HID && this.hidden(p, m.x, m.z)) && h.t < 45) {               // not far enough yet: on again
      h.from = p; h.to = this.away(h, p, 45, 90);
      h.deer.forEach((d) => { d.wait = 0; this.send(d, { x: h.to.x + this.between(-4, 4), z: h.to.z + this.between(-4, 4) }); });
      return;
    }
    if (!there && h.t < 45) return;
    // among the trees: they stop, and look back
    h.mood = 'watch'; h.t = 0; h.worry = 0.6; h.at = m; h.wary = this.between(...WARY);
    for (const d of h.deer) { d.wait = this.between(0, 0.8); d.to = null; }
  }

  /** Nobody about, or nobody who matters. */
  calm(h, dt) {
    if (h.mood !== 'calm') { h.mood = 'calm'; h.t = 0; for (const d of h.deer) if (d.act !== ACT.rest) d.left = this.between(0.3, 4); }
    h.wary = Math.max(h.wary - dt, 0);
    const feeding = this.feeding(h.home);
    if ((h.moveIn -= dt) < 0) {
      h.moveIn = this.between(35, 90);
      const home = this.spot(h.home), d = far(h.at, home);
      if (h.wary <= 0 && d > 30) {                          // back to their own ground, or from one part of it to the other: a stretch at a time
        const k = Math.min(1, 38 / d), x = h.at.x + (home.x - h.at.x) * k, z = h.at.z + (home.z - h.at.z) * k;
        if (!all0(this.people(), x, z) && !(this.beast() && Math.hypot(this.beast().x - x, this.beast().z - z) < BEAR.shifts + 25)) { h.at = k < 1 ? { x: x + this.between(-5, 5), z: z + this.between(-5, 5) } : { ...home }; h.moveIn = this.between(3, 8); h.travel = true; }
      } else {
        h.travel = false;
        if (feeding) for (let k = 0; k < 6; k++) {              // feeding along
          const a = this.rand() * 6.2832, r = this.between(8, 20), x = h.at.x + Math.cos(a) * r, z = h.at.z + Math.sin(a) * r;
          if ((h.wary <= 0 && Math.hypot(x - home.x, z - home.z) > 42) || !this.fair(x, z)) continue;
          h.at = { x, z };
          break;
        }
      }
    }
    const room = 5 + 2 * h.deer.length;
    for (const d of h.deer) {
      const off = far(d, h.at);
      if (h.travel && !d.to && off > room) { if (d.act !== ACT.rest || this.rand() < dt * 0.6) { this.send(d, { x: h.at.x + this.between(-6, 6), z: h.at.z + this.between(-6, 6) }); d.want = WALK; if (d.act !== ACT.rest) d.act = ACT.stand; } continue; }
      if (d.to) { if (d.act !== ACT.rest) d.act = ACT.stand; if (d.want > WALK) d.want = WALK; continue; }
      if ((d.left -= dt) > 0) continue;
      const r = this.rand();
      if (d.act === ACT.rest && (feeding || r < 0.3)) { d.rising = RISE * 1.7; d.act = ACT.stand; d.left = this.between(5, 14); continue; }
      if (off > room || (feeding && d.act === ACT.graze && r < 0.62)) {      // a few steps on
        for (let k = 0; k < 6; k++) {
          const a = off > room ? Math.atan2(h.at.z - d.z, h.at.x - d.x) + this.between(-0.4, 0.4) : Math.atan2(-Math.cos(d.yaw), -Math.sin(d.yaw)) + this.between(-1.1, 1.1) * (1 + k * 0.4);
          const m = off > room ? off * 0.8 : this.between(1.2, 4.5), x = d.x + Math.cos(a) * m, z = d.z + Math.sin(a) * m;
          if (h.deer.some((o) => o !== d && Math.hypot(o.x - x, o.z - z) < 2) || !this.clear(x, z)) continue;
          this.send(d, { x, z }); d.want = off > room ? WALK : NIBBLE; d.act = ACT.stand; d.next = ACT.graze;
          break;
        }
        if (d.to) continue;
      }
      if (feeding) { d.act = r > 0.86 ? ACT.stand : ACT.graze; d.left = d.act === ACT.graze ? this.between(6, 20) : this.between(3, 8); } else {
        d.act = r > 0.8 || h.wary > 60 ? (r > 0.5 ? ACT.stand : ACT.graze) : ACT.rest; d.left = d.act === ACT.rest ? this.between(70, 260) : this.between(6, 18);
      }
    }
  }

  // ------------------------------------------------------------ getting about
  /** Nothing in the way for m metres in this direction: no trunk, no camp, no deep water, nothing too steep? */
  free(d, yaw, m) {
    const ux = -Math.sin(yaw), uz = -Math.cos(yaw), hits = (x, z, r) => {
      const ox = x - d.x, oz = z - d.z, on = ox * ux + oz * uz;
      return on > 0 && on < m + r && Math.abs(ox * uz - oz * ux) < r + BODY;
    };
    const i0 = Math.floor(Math.min(d.x, d.x + ux * m) / TREE_CELL - 0.2), i1 = Math.floor(Math.max(d.x, d.x + ux * m) / TREE_CELL + 0.2), j0 = Math.floor(Math.min(d.z, d.z + uz * m) / TREE_CELL - 0.2), j1 = Math.floor(Math.max(d.z, d.z + uz * m) / TREE_CELL + 0.2);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const t = this.tree(i, j); if (t && hits(t.x, t.z, trunk(t))) return false; }
    for (const b of this.walls) if (hits(b.x, b.z, b.r)) return false;
    const s = this.island.sample(d.x + ux * 2.2, d.z + uz * 2.2), h = s.h;
    if (h < 0.4 || s.water.depth > 0.7) return false;
    return Math.abs(h - this.island.height(d.x, d.z)) / 2.2 < STEEP;
  }

  /** One of them, toward where it's off to (if it is). */
  go(h, d, dt) {
    if (d.rising > 0) { d.rising -= dt; if (d.act === ACT.rest) d.act = ACT.stand; d.speed = 0; return; }
    let want = 0;
    if (d.to && d.wait <= 0 && d.act !== ACT.rest) {
      const m = far(d, d.to), run = d.want > 2;
      if (m < (run ? 3 : 0.5) || d.stuck > (run ? 1.6 : 3)) {
        d.to = null; d.stuck = 0;
        if (h.mood === 'calm') { d.act = d.next ?? ACT.stand; d.left = this.between(4, 16); }
        d.next = undefined;
      } else {
        if (m < d.best - 0.15) { d.best = m; d.stuck = 0; } else d.stuck += dt;
        if ((d.wayIn -= dt) <= 0) {
          d.wayIn = run ? 0.1 : 0.3; this.walls = this.blocks();
          const way = Math.atan2(d.x - d.to.x, d.z - d.to.z), see = Math.min(1.6 + d.speed * 0.7, Math.max(m, 1));
          d.way = way;
          if (!this.free(d, way, see)) find: for (const a of [0.3, 0.6, 1, 1.4, 1.9, 2.5]) for (const s of [d.side, -d.side]) if (this.free(d, way + a * s, see)) { d.way = way + a * s; d.side = s; break find; }
        }
        const off = turnTo(d.way - d.yaw), most = run ? 3.2 : 1.5;
        d.yaw = turnTo(d.yaw + clamp(off * 4, -most, most) * dt);
        want = d.want * clamp(Math.cos(off), run ? 0.35 : 0.25, 1);
        if (!run) want = Math.min(want, 0.35 + m);
      }
    }
    d.speed += clamp(want - d.speed, -(d.speed > 2 ? 7 : 2.4) * dt, (want > 2 ? 9 : 1.6) * dt);
    if (d.speed < 0.02 && !want) { d.speed = 0; return; }
    d.x -= Math.sin(d.yaw) * d.speed * dt; d.z -= Math.cos(d.yaw) * d.speed * dt;
    for (const o of h.deer) {           // not through one another
      const m = far(o, d);
      if (o !== d && m < 0.9 && m > 1e-3) { d.x += ((d.x - o.x) / m) * Math.min(0.9 - m, dt); d.z += ((d.z - o.z) / m) * Math.min(0.9 - m, dt); }
    }
    const i0 = Math.floor(d.x / TREE_CELL), j0 = Math.floor(d.z / TREE_CELL);
    for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) {      // nor through a trunk
      const t = this.tree(i, j);
      if (!t) continue;
      const m = Math.hypot(t.x - d.x, t.z - d.z), r = trunk(t) + 0.26;
      if (m < r && m > 1e-3) { d.x += ((d.x - t.x) / m) * (r - m); d.z += ((d.z - t.z) / m) * (r - m); }
    }
  }

  /** Those to be drawn: [{ id, kind, x, z, yaw, act }]. t: the moment players are drawn at. */
  where(joined, t) {
    const out = [];
    if (!joined) for (const h of this.herds.values()) out.push(...h.deer);
    else for (const [id, d] of this.tracks) { const s = Net.sample(d.track, t); if (s) out.push({ id, kind: d.kind, x: s.x, z: s.z, yaw: s.yaw, act: s.mode }); }
    return out;
  }

  // ------------------------------------------------------------ telling friends (net.js)
  /** Those who have moved since they were last told of; once a second, all of them, and a 1 first, so that any others are gone. */
  tell() {
    const r = (v) => Math.round(v * 100) / 100, now = this.clock(), all = (this.tellAll = (this.tellAll + 1) % 15) === 1 || now - this.toldAll > 1000, out = [all ? 1 : 0];
    if (all) { this.told.clear(); this.toldAll = now; this.tellAll = 1; }          // (by the clock too: a host in the background tells of things less often)
    for (const h of this.herds.values()) for (const d of h.deer) {
      const s = [d.id, KINDS.indexOf(d.kind), r(d.x), r(d.z), r(d.yaw), d.act], is = s.join();
      if (this.told.get(d.id) === is) continue;
      this.told.set(d.id, is); out.push(s);
    }
    return out.length > 1 || all ? out : undefined;
  }

  hear(t, that) {
    if (!Array.isArray(that)) return;
    const [all, ...list] = that, here = new Set();
    for (const [id, kind, x, z, yaw, mode] of list) {
      if (typeof id !== 'string' || !KINDS[kind] || ![x, z, yaw, mode].every(Number.isFinite)) continue;
      here.add(id);
      let d = this.tracks.get(id);
      if (!d) this.tracks.set(id, (d = { kind: KINDS[kind], track: [] }));
      const last = d.track.at(-1);
      if (last && Math.hypot(x - last.x, z - last.z) > 25) d.track = [];                       // put somewhere else: not to be seen flying there
      else if (last && t - last.t > 0.2) push(d.track, { ...last, t: t - 1 / 15 });            // it stood where it was until now
      push(d.track, { t, x, y: 0, z, yaw, mode });
    }
    if (all) for (const id of this.tracks.keys()) if (!here.has(id)) this.tracks.delete(id);
  }

  // ------------------------------------------------------------ as one of the parts the host decides about (main.js)
  answer() {}                           // nobody can ask anything of them
  apply(e) { if (e.t === 'snort' && Number.isFinite(e.x) && Number.isFinite(e.z)) this.onSnort(e); }
  save() { return null; }               // their ground is the seed's, and the rest is soon forgotten
  load() {}
  snapshot() { return null; }           // where they are comes 15 times a second anyway
  restore() { this.herds.clear(); this.scared.clear(); this.tracks.clear(); this.told.clear(); }
}

/** Is anyone standing about where they'd go? */
const all0 = (people, x, z) => people.some((p) => p.mode !== 'fly' && Math.hypot(p.x - x, p.z - z) < 35);
