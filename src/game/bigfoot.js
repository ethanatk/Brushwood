// Bigfoot. He lives in the island's woods, and to him the players are the intruders. He is shy: now and then he
// watches someone from the edge of the trees, and slips away once he's noticed or come near. Cut down his trees, camp
// among them or chase him and his temper rises: then he knocks on trees, and at worst throws rocks. They always miss.
// Once in a long while he's only seen from afar, walking from one wood to another about his own business.
// And once in a very long while he strays into a meadow at night, and something comes for him (ufo.js).
//
// He's a rare thing to meet, about once in two hours of play, so most of the time there's no creature at all: only
// his temper and the time until he next shows himself, two numbers kept with the island (save.js). For an encounter
// he's put behind a tree where nobody is looking, and once he's got away out of sight he is gone again.
//
// The host's game decides all of it. Everyone else is told where he is and what he's doing 15 times a second, along
// with where the players are (net.js), and these, as they happen:
//   events   { t: 'stir' }                 he'll be about soon: have him ready to draw
//            { t: 'knock', x, z }          a blow on the tree standing here (heard, and the tree shudders)
//            { t: 'rock', a, b, s, look }  a rock thrown from a to b ([x, y, z]), s seconds in the air
// He faces (-sin yaw, -cos yaw), as players do. How he looks and moves his limbs is render/bigfootView.js.
import { Net, push } from '../net/net.js';
import { BRUSH_CELL, DEAD, TREE_CELL, brushAt, treeAt, trunk } from '../world/trees.js';
import { nums } from './save.js';

// how often
const EVERY = 128 * 60;                 // s of play between encounters, on average (his temper shortens it a little)
const AGAIN = [4 * 60, 10 * 60];        // s: tries again this soon if nobody noticed he was there
const ROAMS = 0.25;                     // how often, calm and by day, he means only to walk by, far off (often nobody has the view for it, and it comes to far fewer)
const IDLE = 180;                       // s: with nobody having moved for this long, his time stands still
// his temper, 0..1
export const CROSS = 0.45, FURIOUS = 0.8;       // from here he knocks; from here he throws
const COOLS = 40 * 60;                  // s for it to halve, left alone
const FELLED = 0.17;                    // a tree of his cut down
const CAMPED = { fire: 0.016, tent: 0.009 };    // a minute, in the woods, while someone's there ...
const CAMP_MOST = 0.7;                  // ... though camping alone never makes him furious
const SPOOKED = 0.08, CHASED = 0.02;    // walking up to him; each second of going after him
const WOODS = 0.35;                     // how thick the forest is (island.sample) where it counts as his
// how near
const RANGE = { watch: [31, 62], knock: [31, 58], rocks: [31, 52] };     // m from whoever he's come to look at
const FAR = [85, 170], PACE = 8, SHOWN = 90;    // m: how far off he walks by; between the points of his way; the longest he'd go from cover
const PATIENT = 480;                    // s he waits for someone to be where they could see him walk by
// where the saucer can have him (ufo.js): m from whoever is to see it; open ground all round; how far he walks to get there; and in the dark nobody makes him out beyond this
const SITE = [58, 150], CLEARING = 13, STRAYS = [30, 45, 60, 75], DARK = 140;
const WARY = 50;                        // m: walking by, he's off if anyone comes nearer than this
const FLEE = 27;                        // m: nearer than this he's off
const THROW_FAR = 62;                   // m
const MISS = [2.8, 4.6];                // m from the player a rock comes down
// getting about
const STROLL = 1.8, TOP = 9;            // m/s: leaving unhurried, and flat out (20 mph)
const SEARCH = 1.2;                     // ms a frame spent looking for somewhere to hide
const TURN = 3.4;                       // rad/s
const WADE = 1.5;                       // m: how deep he sinks in water before he's swimming
export const GIRTH = 0.5;               // m: half his width
/** What he's doing, as told to friends. */
export const ACT = { none: 0, peek: 1, knock: 2, throw: 3, lifted: 4 };
/** s a blow and a throw take, and when in it the fist lands or the rock flies: as made in blender/bigfoot_moves.py. */
export const KNOCK = { long: 1, at: 0.56 }, THROW = { long: 1.9, at: 1.083 };
const REACH = [4.6, 3.3, 0.35];         // m the branches of a fir_a, a fir_b reach at his height; an alder's trunk is bare

const SHOWS = 0.33;                     // how much of him there must be to see, at the least, where he stands watching
// what grows, as something to hide him: its branches' reach, and from how far up its foot to how far (blender/trees.py, brush.py)
const CROWNS = [[4.7, 0, 24], [3.3, 0, 15], [5, 3.2, 12.5]], BUSHES = [null, [0.85, 0, 1.5], [1.2, 0, 3.2]];

const VIEW = 1.08, KEEN = 0.13, GLIMPSE = 0.5;     // rad off the middle of someone's sight: might be on their screen; looking right at him; would see him
const turnTo = (a) => Math.atan2(Math.sin(a), Math.cos(a));     // the short way round
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);

/** What he stands on at (x, z): the ground, or in deep water, near enough the surface to keep his head out. */
export function floor(island, x, z) {
  const s = island.sample(x, z), h = s.h, top = Math.max(s.water.depth > 0 ? h + s.water.depth : -1e9, 0);     // the sea lies at 0
  return Math.max(h, top - WADE);
}

export class Bigfoot {
  /** net: as for the other parts (loose.js). people(): everyone here, [{ id, x, y, z, yaw, mode }], y at their eyes, mode as
   *  told between players ('walk' …). camps(): [{ x, z, fire }], burning fires and tents. clear(): spots no rock may land near.
   *  ready(): is he loaded, to be drawn? dark(): is it night? clock(): ms, to share out his searching by. */
  constructor({ island, net, people, camps = () => [], clear = () => [], ready = () => true, dark = () => false, rand = Math.random, clock = () => performance.now() }) {
    Object.assign(this, { island, net, people, camps, clear, ready, dark, rand, clock });
    this.solids = null;                 // what he can't walk through (solids.js): one of his own, gathered round him
    this.at = null;                     // host: { x, y, z, yaw } while he's about
    this.act = ACT.none;
    this.track = [];                    // joined: where the host says he's been
    this.body = { x: 1e9, z: 1e9, r: GIRTH };    // him, as something you can't walk through
    this.stepped = -1e9;                // ms: when a frame last moved him
    this.stirring = false;              // he'll be about soon
    this.trees = new Map(); this.brush = new Map();      // what has been looked up, while he's about
    this.pace = new Map();              // id → { x, z, vx, vz } how fast everyone is going
    this.onKnock = this.onRock = () => {};
    this.search = SEARCH;
    this.anger = 0;
    this.wait = this.draw();
    this.campIn = 0; this.still = 0; this.was = '';
    this.plan = null;
  }

  /** Time until the next encounter: from 50 minutes to 5 hours, more often short than long. */
  draw() { return EVERY * (0.4 - 0.75 * Math.log(1 - this.rand() * 0.93)); }
  between([a, b]) { return a + (b - a) * this.rand(); }
  upset(by, most = 1) { if (this.anger < most) this.anger = Math.min(this.anger + by, most); }

  // ------------------------------------------------------------ his temper, and biding his time
  /** Host: a tree has been cut down. */
  felled(t) { if (this.woods(t.x, t.z)) this.upset(FELLED); }
  woods(x, z) { return this.island.sample(x, z).forest > WOODS; }

  /** Many times a second, drawn or not. */
  update(dt, day, deciding) {
    if (!deciding) return;
    this.anger *= 2 ** (-dt / COOLS);
    const all = this.people();
    if ((this.campIn -= dt) <= 0) {
      this.campIn += 5;
      let most = 0;
      for (const c of this.camps()) if (all.some((p) => Math.hypot(p.x - c.x, p.z - c.z) < 150) && this.woods(c.x, c.z)) most = Math.max(most, c.fire ? CAMPED.fire : CAMPED.tent);
      if (most) this.upset((most * 5) / 60, CAMP_MOST);
      const now = all.map((p) => `${p.x.toFixed(0)},${p.z.toFixed(0)},${p.yaw.toFixed(1)}`).join();
      this.still = now === this.was ? this.still + 5 : 0;
      this.was = now;
    }
    if (!this.plan) {
      if (this.still < IDLE) this.wait -= dt * (1 + 0.5 * this.anger);
      if (this.wait < 20 && !this.stirring) this.net.event({ t: 'stir' });
      if (this.wait <= 0 && this.ready()) this.begin(this.anger >= FURIOUS ? 'rocks' : this.anger >= CROSS ? 'knock' : this.rand() < ROAMS && !this.dark() ? 'roam' : 'watch');
    }
    if (this.clock() - this.stepped > 250) this.step(dt, false);       // the host's tab is in the background: nothing is drawn, so he's moved from here
  }

  begin(kind, forced = null) {
    this.plan = { kind, forced, phase: 'seek', t: 0, next: 0, seen: 0, eyed: 0, hid: 0, moves: 0, scared: false, lookIn: 0, bursts: 2 + Math.floor(this.rand() * 2), rocks: kind === 'rocks' ? 1 + Math.floor(this.rand() * 3) : 0, stay: this.between([50, 130]) };
  }

  /** For trying him out (the panel): have him come now, in this mood ('watch', 'roam', 'knock' or 'rocks'). His real temper and time are put back after. */
  call(kind) {
    const own = this.plan?.forced ?? { anger: this.anger, wait: this.wait };
    this.leaveNow();
    this.anger = { watch: 0, roam: 0, knock: 0.6, rocks: 0.95 }[kind];
    this.net.event({ t: 'stir' });
    this.begin(kind, own);
  }

  leaveNow() { this.at = null; this.act = ACT.none; this.plan = null; this.speed = 0; this.body.x = this.body.z = 1e9; this.trees.clear(); this.brush.clear(); this.stirring = false; }

  /** Gone. If nobody saw anything of him, it doesn't count, and he'll be back before long. */
  end() {
    const p = this.plan;
    this.leaveNow();
    if (p.forced) { Object.assign(this, p.forced); return; }
    if (p.kind === 'knock' || p.kind === 'rocks') this.anger *= 0.6;
    this.wait = p.seen > 0.7 ? this.draw() : this.between(AGAIN);
  }

  // ------------------------------------------------------------ who can see what
  tree(i, j) {
    const k = i * 65536 + j;
    let t = this.trees.get(k);
    if (t === undefined) this.trees.set(k, (t = treeAt(this.island, i, j)));
    return t;
  }

  bush(i, j) {
    const k = i * 65536 + j;
    let t = this.brush.get(k);
    if (t === undefined) this.brush.set(k, (t = brushAt(this.island, i, j)));
    return t;
  }

  /** How much of him, 0..1, p would see of him at (x, y, z), past the ground, trees and bushes in between. */
  shows(p, x, y, z) {
    const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz), ux = dx / d, uz = dz / d, inWay = [], done = new Set();
    // whatever stands near the line: how far along it, how far to its side, how wide, from what height to what
    const about = (cell, wide, step, at, sizes, far = d) => {
      done.clear();
      for (let s = 1; s < Math.min(d, far); s += step) {
        const i0 = Math.floor((p.x + ux * s) / cell), j0 = Math.floor((p.z + uz * s) / cell);
        for (let i = i0 - wide; i <= i0 + wide; i++) for (let j = j0 - wide; j <= j0 + wide; j++) {
          const k = i * 65536 + j;
          if (done.has(k)) continue;
          done.add(k);
          const t = at(i, j), c = t && sizes[t.kind];
          if (!c) continue;
          const ox = t.x - p.x, oz = t.z - p.z, along = ox * ux + oz * uz;
          if (along > 0.5 && along < d) inWay.push([along, oz * ux - ox * uz, c[0] * t.scale, t.y + c[1] * t.scale, t.y + c[2] * t.scale]);
        }
      }
    };
    about(TREE_CELL, 1, 5, (i, j) => this.tree(i, j), CROWNS);
    about(BRUSH_CELL, 1, 1.2, (i, j) => this.bush(i, j), BUSHES, 70);          // bushes further off aren't drawn (flora.js)
    const land = [];
    for (let s = 2; s < d - 1; s += 3) land.push([s, this.island.height(p.x + ux * s, p.z + uz * s)]);
    let n = 0;
    for (const up of [1, 1.5, 2]) for (const side of [-0.35, 0.35]) {
      const at = (s) => p.y + ((y + up - p.y) * s) / d;
      if (land.some(([s, h]) => h > at(s))) continue;
      if (!inWay.some(([s, off, r, lo, hi]) => { const h = at(s); return h > lo && h < hi && Math.abs(off - (side * s) / d) < r; })) n++;
    }
    return n / 6;
  }

  /** Might p have a line of sight to him at (x, y, z)? Quicker than shows(), and gives p the benefit of the doubt. */
  open(p, x, y, z, own = null) {
    const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz), top = y + 1.7;
    for (let s = 6; s < d - 2; s += 6) if (this.island.height(p.x + (dx * s) / d, p.z + (dz * s) / d) > p.y + ((top - p.y) * s) / d) return false;
    const done = new Set();
    for (let s = 0; s < d; s += TREE_CELL * 0.7) {
      const i = Math.floor((p.x + (dx * s) / d) / TREE_CELL), j = Math.floor((p.z + (dz * s) / d) / TREE_CELL);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        const k = (i + a) * 65536 + j + b;
        if (done.has(k)) continue;
        done.add(k);
        const t = this.tree(i + a, j + b);
        if (!t || t.kind >= 2 || (own && t.x === own.x && t.z === own.z)) continue;
        const ox = t.x - p.x, oz = t.z - p.z, along = (ox * dx + oz * dz) / d;
        if (along > 0 && along < d && Math.abs(ox * dz - oz * dx) / d < REACH[t.kind] * t.scale * 0.75) return false;
      }
    }
    return true;
  }

  /** How far (x, z) is off the middle of p's sight. */
  off(p, x, z) { return Math.abs(turnTo(Math.atan2(p.x - x, p.z - z) - p.yaw)); }

  /** Could he be on anybody's screen, there? */
  unseen(x, y, z, all, own) { return all.every((p) => { const d = Math.hypot(p.x - x, p.z - z); return d > 260 || (d > 12 && (this.off(p, x, z) > VIEW || !this.open(p, x, y, z, own))); }); }

  // ------------------------------------------------------------ finding a place to watch from
  /** Where he stands at tree t to look at someone at (x, z): behind it and a little to one side, or beside a fir's skirts. */
  beside(t, to, kind) {
    const yaw = Math.atan2(t.x - to.x, t.z - to.z), fx = -Math.sin(yaw), fz = -Math.cos(yaw), r = trunk(t);
    const bare = t.kind >= 2, [back, right] = kind !== 'watch' ? [r + 1.45, 0.2] : bare ? [r + 0.85, 0.42] : [1.2, REACH[t.kind] * t.scale * 0.92 + 0.2];
    const x = t.x - fx * back - fz * right, z = t.z - fz * back + fx * right;
    return { x, z, y: floor(this.island, x, z), yaw, tree: t };
  }

  /** One try at a spot. Null: not a good one. */
  spot(all, kind) {
    const about = all.filter((p) => p.mode === 'walk');
    if (!about.length) return null;
    const to = about[Math.floor(this.rand() * about.length)], a = this.rand() * 6.2832, r = this.between(RANGE[kind]);
    const t = this.tree(Math.floor((to.x + Math.cos(a) * r) / TREE_CELL), Math.floor((to.z + Math.sin(a) * r) / TREE_CELL));
    if (!t || t.kind === DEAD || t.scale < 0.65) return null;
    const p = this.beside(t, to, kind), s = this.island.sample(p.x, p.z);
    if (s.forest < WOODS * 0.7 || s.h < 1 || s.water.depth > -0.3 || Math.abs(s.h - t.y) > 1.6) return null;
    if (all.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < RANGE[kind][0] - 2) || this.camps().some((c) => Math.hypot(c.x - p.x, c.z - p.z) < 20)) return null;
    for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) {          // not standing in another tree
      const o = this.tree(Math.floor(p.x / TREE_CELL) + i, Math.floor(p.z / TREE_CELL) + j);
      if (o && o !== t && Math.hypot(o.x - p.x, o.z - p.z) < (o.kind < 2 ? REACH[o.kind] * o.scale * 0.8 : 1)) return null;
    }
    if (!this.open(to, p.x, p.y, p.z, t) || !this.unseen(p.x, p.y, p.z, all, t) || (kind === 'watch' && this.shows(to, p.x, p.y, p.z) < SHOWS)) return null;      // to knock he may be right in among the branches: the tree will show it
    return { ...p, to: to.id };
  }

  /** Could he walk here, far from everyone (`near` m, at the least)? */
  passable(x, z, from, all, near = FAR[0] * 0.8) {
    const g = this.island.sample(x, z), y = g.h;
    if (y < 1 || g.water.depth > -0.3 || (from && Math.abs(y - from.y) > 4)) return null;
    if (all.some((p) => Math.hypot(p.x - x, p.z - z) < near) || this.camps().some((c) => Math.hypot(c.x - x, c.z - z) < 30)) return null;
    return { x, z, y };
  }

  /** Is he out of everyone's sight there, whichever way they look: behind trees, or a rise? */
  covered(w, all) { return all.every((p) => Math.hypot(p.x - w.x, p.z - w.z) > 260 || !this.open(p, w.x, w.y, w.z)); }

  /** Looking for a way to walk by, one small step at a time: a place far off that someone has in plain sight, then back from
   *  there to where he'd come out of cover, and on to where he'd be gone again. */
  seekRoute(all) {
    const q = this.plan, c = q.route;
    if (!c) {
      const about = all.filter((p) => p.mode === 'walk');
      if (!about.length) return;
      const to = about[Math.floor(this.rand() * about.length)];
      const a = Math.atan2(-Math.cos(to.yaw), -Math.sin(to.yaw)) + (this.rand() - 0.5) * 3, r = this.between(FAR);      // more or less the way they're facing
      const w = this.passable(to.x + Math.cos(a) * r, to.z + Math.sin(a) * r, null, all);
      if (!w || !this.open(to, w.x, w.y, w.z) || this.shows(to, w.x, w.y, w.z) < 0.5) return;
      q.route = { way: [w], along: a + (this.rand() < 0.5 ? 1 : -1) * (Math.PI / 2 + (this.rand() - 0.5) * 0.9), back: true };
      return;
    }
    const end = c.back ? c.way[0] : c.way.at(-1), k = c.back ? -PACE : PACE, w = this.passable(end.x + Math.cos(c.along) * k, end.z + Math.sin(c.along) * k, end, all);
    const far = c.way.length * PACE;
    if (!w || (c.back && far > SHOWN)) { if (c.back || c.way.length < 5) { q.route = null; return; } } else if (c.back) c.way.unshift(w); else c.way.push(w);
    const hid = w && this.covered(w, all);
    if (c.back) { if (hid) { c.back = false; } return; }
    if (w && !hid && far < SHOWN * 1.6) return;            // still in the open
    q.route = null;
    const [f, s] = c.way;
    if (c.way.length < 5 || !this.covered(f, all)) return;
    this.at = { x: f.x, y: floor(this.island, f.x, f.z), z: f.z, yaw: Math.atan2(f.x - s.x, f.z - s.z) };
    this.speed = STROLL; this.side = 1; this.act = ACT.none; this.best = 1e9; this.stuck = 0;
    Object.assign(q, { way: c.way.slice(1), tree: null, hid: 0, hidden: true, eyed: 0 });
    this.to('roam');
  }

  // ------------------------------------------------------------ out in the open, for the saucer (ufo.js, which begins this and takes it from 'stand' on)
  /** One try at a meadow someone has in plain sight, and a place out of sight from which he'd wander into it. */
  seekMeadow(all) {
    const q = this.plan, about = all.filter((p) => p.mode === 'walk');
    if (!about.length) return;
    const to = about[Math.floor(this.rand() * about.length)], a = Math.atan2(-Math.cos(to.yaw), -Math.sin(to.yaw)) + (this.rand() - 0.5) * 2.2, r = this.between(SITE);
    const w = this.passable(to.x + Math.cos(a) * r, to.z + Math.sin(a) * r, null, all, SITE[0] - 1);
    if (!w || this.island.sample(w.x, w.z).forest > 0.15) return;
    for (let k = 0; k < 6; k++) if (Math.abs(this.island.height(w.x + Math.cos(k * 1.047) * 8, w.z + Math.sin(k * 1.047) * 8) - w.y) > 3) return;
    const i0 = Math.floor(w.x / TREE_CELL), j0 = Math.floor(w.z / TREE_CELL), n = Math.ceil(CLEARING / TREE_CELL);
    for (let i = i0 - n; i <= i0 + n; i++) for (let j = j0 - n; j <= j0 + n; j++) { const t = this.tree(i, j); if (t && Math.hypot(t.x - w.x, t.z - w.z) < CLEARING) return; }
    if (!this.open(to, w.x, w.y, w.z) || this.shows(to, w.x, w.y, w.z) < 0.6) return;
    const first = this.rand() * 6.2832;
    for (const long of STRAYS) for (let k = 0; k < 8; k++) {
      const b = first + k * 0.7854, ux = Math.cos(b), uz = Math.sin(b);
      let from = w;
      for (let m = 6; from && m <= long; m += 6) from = this.passable(w.x + ux * m, w.z + uz * m, from, all, SITE[0] - 1);
      if (!from) continue;
      const s = { x: w.x + ux * long, z: w.z + uz * long }, y = floor(this.island, s.x, s.z);
      if (!all.every((p) => Math.hypot(p.x - s.x, p.z - s.z) > DARK) && !this.unseen(s.x, y, s.z, all, null)) continue;
      this.at = { x: s.x, y, z: s.z, yaw: Math.atan2(s.x - w.x, s.z - w.z) };
      this.speed = STROLL; this.side = 1; this.act = ACT.none; this.best = 1e9; this.stuck = 0;
      Object.assign(q, { site: w, to: to.id, tree: null, hid: 0, hidden: true, eyed: 0, far: long });
      this.to('stray');
      return;
    }
  }

  /** Walking out into the meadow; q.far: m still to go. */
  stray(all, n, dt) {
    const q = this.plan, p = this.at;
    if (n.d < WARY || this.stuck > 3) { q.scared = n.d < WARY; this.go(all); return; }
    q.far = Math.hypot(q.site.x - p.x, q.site.z - p.z);
    if (q.far < 1.5) { this.to('stand'); return; }
    for (let left = dt; left > 1e-6; left -= 1 / 30) this.move(q.site, q.far, STROLL, Math.min(left, 1 / 30));
  }

  /** There, and wondering at the light coming down. */
  stand(all, n, dt) {
    const p = this.at;
    if (n.d < FLEE) { this.plan.scared = true; this.go(all); return; }
    this.speed = Math.max(this.speed - 3 * dt, 0);
    p.x -= Math.sin(p.yaw) * this.speed * dt; p.z -= Math.cos(p.yaw) * this.speed * dt; p.y = floor(this.island, p.x, p.z);
  }

  /** In the beam: nothing he does matters now. ufo.js moves him. */
  held() { this.speed = 0; }

  /** Walking by. */
  roam(all, n, dt) {
    const q = this.plan, p = this.at;
    if (n.d < WARY) { q.scared = true; this.go(all); return; }
    let d = Math.hypot(q.way[0].x - p.x, q.way[0].z - p.z);
    if (d < 3 || this.stuck > 1.5) {
      q.way.shift(); this.best = 1e9; this.stuck = 0;
      if (!q.way.length) { this.go(all); return; }            // among the trees again: on, until he's out of sight
      d = Math.hypot(q.way[0].x - p.x, q.way[0].z - p.z);
    }
    for (let left = dt; left > 1e-6; left -= 1 / 30) this.move(q.way[0], d, STROLL, Math.min(left, 1 / 30));
  }

  /** Somewhere further off to make for, among trees and away from everybody. */
  away(all) {
    const p = this.at, n = this.nearest(all), out = Math.atan2(p.z - n.z, p.x - n.x);
    let best = { x: p.x + Math.cos(out) * 30, z: p.z + Math.sin(out) * 30 }, most = -1e9;
    for (let k = 0; k < 14; k++) {
      const a = out + (this.rand() - 0.5) * 2.2, r = 22 + 20 * this.rand(), x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, s = this.island.sample(x, z), h = s.h;
      const wet = s.water.depth > -0.2 || h < 1, good = s.forest * 1.4 - Math.abs(a - out) * 0.5 - Math.abs(h - p.y) / r - (wet ? 3 : 0) + (this.unseen(x, h, z, all, null) ? 0.8 : 0);
      if (good > most) { most = good; best = { x, z }; }
    }
    return best;
  }

  nearest(all) {
    let n = all[0], d = 1e9;
    for (const p of all) { const e = Math.hypot(p.x - this.at.x, p.z - this.at.z); if (e < d) { d = e; n = p; } }
    return { ...n, d };
  }

  // ------------------------------------------------------------ an encounter
  /** Host, or alone: dt s of it. drawn: is this for a frame about to be drawn? */
  step(dt, drawn = true) {
    if (drawn) this.stepped = this.clock();
    if (!this.plan || !this.solids || dt <= 0) return;
    const all = this.people(), q = this.plan;
    if (!all.length) return;
    for (const p of all) {              // how fast everyone is going
      const w = this.pace.get(p.id), k = 1 - Math.exp(-dt * 4);
      if (!w || Math.hypot(p.x - w.x, p.z - w.z) > 60 * dt + 2) { this.pace.set(p.id, { x: p.x, z: p.z, vx: 0, vz: 0 }); continue; }
      w.vx += ((p.x - w.x) / dt - w.vx) * k; w.vz += ((p.z - w.z) / dt - w.vz) * k; w.x = p.x; w.z = p.z;
    }
    q.t += dt;
    if (q.phase === 'seek') { this.seek(all, dt); return; }

    const n = this.nearest(all), p = this.at;
    if ((q.lookIn -= dt) <= 0) {        // who sees him: a few times a second is enough
      const far = q.kind === 'roam' || q.kind === 'taken', every = far ? 0.5 : 0.25;
      q.lookIn += every;
      q.hidden = this.unseen(p.x, p.y, p.z, all, q.tree);
      let eyed = false, seen = false;
      if (!q.hidden) for (const o of all) {
        const d = Math.hypot(o.x - p.x, o.z - p.z), off = this.off(o, p.x, p.z);
        if (d > (far ? 210 : 110) || off > GLIMPSE) continue;
        const much = q.phase === 'knock' && this.open(o, p.x, p.y, p.z, q.tree) ? 1 : this.shows(o, p.x, p.y, p.z);
        if (much > 0.3 && (far || d < 80)) seen = true;
        if (much > 0.1 && off < KEEN) eyed = true;
      }
      q.seen += seen ? every : 0; q.eyed = eyed ? q.eyed + every : Math.max(q.eyed - 0.1, 0);
      q.hid = q.hidden ? q.hid + every : 0;
    }
    if (n.d < 60 && q.scared) {         // being gone after
      const w = this.pace.get(n.id), closing = (w.vx * (p.x - n.x) + w.vz * (p.z - n.z)) / Math.max(n.d, 1);
      if (closing > 2.2) { this.upset(CHASED * dt); if (this.anger >= FURIOUS && !q.rocks && !q.thrown) { q.rocks = 1 + Math.floor(this.rand() * 2); q.kind = 'rocks'; } }
    }
    if (n.d < FLEE && !q.scared && q.phase !== 'held') { q.scared = true; this.upset(SPOOKED); if (q.phase !== 'go') this.go(all); }
    this[q.phase](all, n, dt);
  }

  to(phase) { Object.assign(this.plan, { phase, t: 0 }); }

  seek(all, dt) {
    const q = this.plan;
    if ((q.next -= dt) > 0 || !this.ready()) return;
    q.next = 0.04;
    if (q.kind === 'taken' && q.t > PATIENT) { this.end(); return; }
    if (q.kind === 'taken' && q.t > 20) q.next = 0.25;
    if (q.kind === 'roam' && !q.forced) {
      if (q.t > 20) q.next = 0.4;       // nobody has a view from here: he tries now and then, as they move about
      if (q.t > PATIENT) { q.kind = 'watch'; q.route = null; }          // and in the end comes and looks instead
    }
    for (const until = this.clock() + this.search; this.clock() < until;) {       // a little every frame, not to be felt
      if (q.kind === 'roam') { this.seekRoute(all); if (this.at) return; continue; }
      if (q.kind === 'taken') { this.seekMeadow(all); if (this.at) return; continue; }
      const s = this.spot(all, q.kind);
      if (!s) continue;
      this.at = { x: s.x, y: s.y, z: s.z, yaw: s.yaw };
      this.speed = 0; this.side = 1; this.act = ACT.peek;
      Object.assign(q, { tree: s.tree, who: s.to, hid: 0, hidden: true, eyed: 0, calm: this.between([4, 9]) });
      this.to('watch');
      return;
    }
    if (this.trees.size > 20000) this.trees.clear();
    if (this.brush.size > 60000) this.brush.clear();
    if (q.moves && q.t > 25) this.end();
  }

  /** At his tree, looking on. */
  watch(all, n, dt) {
    const q = this.plan, p = this.at, who = all.find((o) => o.id === q.who) ?? n;
    this.act = ACT.peek;
    const off = turnTo(Math.atan2(p.x - who.x, p.z - who.z) - p.yaw);
    if (Math.abs(off) > 0.35) {
      if (q.hid > 0.7 && Math.abs(off) > 0.6) Object.assign(p, (({ x, y, z, yaw }) => ({ x, y, z, yaw }))(this.beside(q.tree, who, q.kind)));       // round his tree, while nobody is looking
      else p.yaw = turnTo(p.yaw + clamp(off * 2, -1.2, 1.2) * dt);
    }
    if (n.d > 95 && q.hid > 1) {        // they've moved on: after them, or not
      if (q.moves++ < 3 && q.t < q.stay) { this.at = null; this.act = ACT.none; this.body.x = this.body.z = 1e9; q.next = 3 + 5 * this.rand(); q.phase = 'seek'; q.t = 0; } else this.end();
      return;
    }
    if (q.kind === 'watch') {           // noticed: he holds still a moment, then goes
      if (q.eyed > 1) q.caught ??= 0.6 + 1.6 * this.rand();
      if (q.caught !== undefined && (q.caught -= dt) <= 0) this.go(all);
      else if (q.t > q.stay) this.go(all);
    } else if (q.t > q.calm) {
      if (q.bursts > 0) { q.bursts--; q.blows = 2 + Math.floor(this.rand() * 3); this.to('knock'); } else if (q.rocks > 0) this.to('throw'); else this.go(all);
    }
  }

  /** Beating on his tree. */
  knock(all, n, dt) {
    const q = this.plan, was = q.t - dt;
    this.act = ACT.knock;
    if (Math.floor((q.t - KNOCK.at) / KNOCK.long) > Math.floor((was - KNOCK.at) / KNOCK.long) && q.t < q.blows * KNOCK.long) this.net.event({ t: 'knock', x: q.tree.x, z: q.tree.z });
    if (q.t >= q.blows * KNOCK.long) { q.calm = this.between([6, 14]); this.anger *= 0.95; this.to('watch'); }
  }

  throw(all, n, dt) {
    const q = this.plan, p = this.at, w = this.pace.get(n.id), was = q.t - dt;
    if (q.t === dt || was <= 0) q.mark = n.d < THROW_FAR && n.mode === 'walk' ? n.id : null;
    const who = all.find((o) => o.id === q.mark);
    if (!who) { q.rocks = 0; q.calm = 2; this.to('watch'); return; }
    this.act = ACT.throw;
    p.yaw = turnTo(p.yaw + clamp(turnTo(Math.atan2(p.x - who.x, p.z - who.z) - p.yaw) * 4, -TURN, TURN) * dt);
    if (was < THROW.at && q.t >= THROW.at) {
      const m = this.near(who, all, this.pace.get(who.id) ?? w);
      if (m) { this.net.event({ t: 'rock', ...m }); q.thrown = true; q.seen += 1; this.anger *= 0.92; }
      q.rocks--;
    }
    if (q.t >= THROW.long) { q.calm = this.between([2.5, 6]); this.to('watch'); if (q.scared && n.d < FLEE + 8) this.go(all); }
  }

  /** A throw at someone that comes down close by, on his side of them, and near nobody. Null: no such place. */
  near(who, all, w) {
    const p = this.at, d = Math.hypot(who.x - p.x, who.z - p.z), s = 0.95 + d / 48, back = Math.atan2(p.z - who.z, p.x - who.x), r = (v) => Math.round(v * 100) / 100;
    const goes = (o, k) => { const v = this.pace.get(o.id) ?? { vx: 0, vz: 0 }; return { x: o.x + v.vx * k, z: o.z + v.vz * k }; }, there = goes(who, s);
    const fast = (o) => { const v = this.pace.get(o.id); return v ? Math.hypot(v.vx, v.vz) : 0; };        // the faster, the wider a berth: they may turn
    const from = [p.x - Math.sin(p.yaw) * 0.7 + Math.cos(p.yaw) * 0.4, p.y + 2.3, p.z - Math.cos(p.yaw) * 0.7 - Math.sin(p.yaw) * 0.4];
    for (let k = 0; k < 24; k++) {
      const a = back + (this.rand() - 0.5) * 2.6, m = this.between(MISS) + fast(who) * 0.55, x = there.x + Math.cos(a) * m, z = there.z + Math.sin(a) * m;
      // clear of everyone, wherever they may be by then: where they are, where they're going, and between
      if (all.some((o) => [0, 0.5, 1].some((f) => { const g = goes(o, s * f); return Math.hypot(g.x - x, g.z - z) < MISS[0] * 0.95 + fast(o) * 0.45; }))) continue;
      if (this.clear().some((c) => Math.hypot(c.x - x, c.z - z) < 2.4)) continue;
      const g = this.island.sample(x, z);
      if (g.water.depth > 0 || g.h < 0.2) continue;
      return { a: from.map(r), b: [r(x), r(g.h), r(z)], s: r(s), look: Math.floor(this.rand() * 3) };
    }
    return null;
  }

  /** Leaving: at a stroll if nobody's close, at a run if they are. */
  go(all, n = null, dt = 0) {
    const q = this.plan, p = this.at;
    if (q.phase !== 'go') { this.to('go'); q.tree = null; q.goal = this.away(all); q.gone = 0; this.act = ACT.none; this.best = 1e9; this.stuck = 0; }
    if (!n) return;
    q.gone += dt;
    if (n.d < FLEE) q.scared = true;
    this.act = ACT.none;
    let d = Math.hypot(q.goal.x - p.x, q.goal.z - p.z);
    if (d < 2.5 || this.stuck > 1.5) {
      // among the trees again, with whoever it was left behind: one for them, if he's been pushed too far
      if (this.anger >= FURIOUS && q.rocks > 0 && n.d > FLEE + 5 && n.d < THROW_FAR) { q.tree = null; q.calm = 0.8; q.bursts = 0; this.to('turn'); return; }
      q.goal = this.away(all); this.best = 1e9; this.stuck = 0;
      d = Math.hypot(q.goal.x - p.x, q.goal.z - p.z);
    }
    if ((q.hid > 0.7 && n.d > 45) || (q.gone > 60 && q.hid > 0)) { this.end(); return; }
    const want = q.scared ? clamp(4 + (60 - n.d) * 0.16, 3.6, TOP) : STROLL;
    for (let left = dt; left > 1e-6; left -= 1 / 30) this.move(q.goal, d, want, Math.min(left, 1 / 30));
  }

  /** Brought to bay: he turns on them, throws, and is off again. */
  turn(all, n, dt) {
    const q = this.plan, p = this.at;
    this.speed = Math.max(this.speed - 9 * dt, 0);
    p.x -= Math.sin(p.yaw) * this.speed * dt; p.z -= Math.cos(p.yaw) * this.speed * dt; p.y = floor(this.island, p.x, p.z);
    if (this.speed > 0.1) return;
    const off = turnTo(Math.atan2(p.x - n.x, p.z - n.z) - p.yaw);
    p.yaw = turnTo(p.yaw + clamp(off * 5, -TURN, TURN) * dt);
    if (n.d < FLEE - 5 || q.t > 5) { q.rocks = 0; this.go(all); } else if (Math.abs(off) < 0.2 && q.t > q.calm) this.to('hurl');
  }

  hurl(all, n, dt) {
    const q = this.plan;
    this.throw(all, n, dt);
    if (q.phase !== 'watch') return;
    q.scared = true;
    if (q.rocks > 0 && n.d > FLEE) { q.calm = 1.2; this.to('turn'); } else { q.rocks = 0; this.go(all); }
  }

  /** Nothing in the way for d m in this direction? */
  freeWay(yaw, d) {
    const dx = -Math.sin(yaw), dz = -Math.cos(yaw), p = this.at;
    for (const o of this.solids.near) {
      if (o.cave) continue;                                            // (a campfire in a cave, under his feet)
      const ox = o.x - p.x, oz = o.z - p.z, ahead = ox * dx + oz * dz, r = o.r + GIRTH + 0.1;
      if (ahead > 0 && ahead < d + r && Math.abs(ox * dz - oz * dx) < r) return false;
    }
    return true;
  }

  /** Toward a place d m off, at `want` m/s, round whatever stands in the way. */
  move(to, d, want, dt) {
    const p = this.at;
    let way = Math.atan2(p.x - to.x, p.z - to.z);
    this.solids.update(p, dt);
    const see = Math.min(1.5 + this.speed * 0.45, Math.max(d - 1, 0.5));
    if (!this.freeWay(way, see)) {      // keeping to the side he chose
      find: for (const a of [0.35, 0.7, 1.1, 1.5, 1.9]) for (const s of [this.side, -this.side]) if (this.freeWay(way + a * s, see)) { way += a * s; this.side = s; break find; }
    }
    const off = turnTo(way - p.yaw);
    p.yaw = turnTo(p.yaw + clamp(off * 5, -TURN, TURN) * dt);
    want *= Math.max(Math.cos(off), 0.15);
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), here = this.island.height(p.x, p.z);
    want /= 1 + Math.max((this.island.height(p.x + fx * 0.8, p.z + fz * 0.8) - here) / 0.8, 0) * 0.8;      // uphill is slower
    this.speed += clamp(want - this.speed, -8 * dt, 5 * dt);
    p.x += fx * this.speed * dt; p.z += fz * this.speed * dt;
    if (this.speed > 0) this.solids.push(p, GIRTH);
    p.y = floor(this.island, p.x, p.z);
    if (d < this.best - 0.3) { this.best = d; this.stuck = 0; } else this.stuck += dt;       // getting no nearer
  }

  /** Where he's to be drawn: { x, y, z, yaw, act }, or null. t: the moment players are drawn at. */
  where(joined, t) {
    if (!joined) return this.at && { ...this.at, act: this.act };
    const s = Net.sample(this.track, t);
    return s && { x: s.x, y: s.y, z: s.z, yaw: s.yaw, act: s.mode };
  }

  // ------------------------------------------------------------ telling friends (net.js)
  tell() { const p = this.at, r = (v) => Math.round(v * 100) / 100; return p && [r(p.x), r(p.y), r(p.z), r(p.yaw), this.act]; }
  /** that: as tell() put it, or null while he isn't about. */
  hear(t, that) {
    if (!that) { if (this.track.length) { this.track = []; this.stirring = false; } return; }
    const [x, y, z, yaw, mode] = that, last = this.track.at(-1);
    if (last && Math.hypot(x - last.x, z - last.z) > 6 && t > last.t) this.track = [];      // put somewhere else: not to be seen flying there
    push(this.track, { t, x, y, z, yaw, mode });
  }

  // ------------------------------------------------------------ as one of the parts the host decides about (main.js)
  answer() {}                           // nobody can ask anything of him
  apply(e) {
    if (e.t === 'stir') this.stirring = true;
    else if (e.t === 'knock') this.onKnock(e);
    else if (e.t === 'rock') this.onRock(e);
  }

  save() { const s = this.plan?.forced ?? this, r = (v) => Math.round(v * 1000) / 1000; return { anger: r(s.anger), wait: r(s.wait) }; }
  load(s) {
    if (!s || !nums(s.anger, s.wait)) return;
    this.anger = clamp(s.anger, 0, 1); this.wait = clamp(s.wait, 0, EVERY * 3);
  }

  snapshot() { return null; }           // where he is comes 15 times a second anyway
  /** Into someone else's game, or home again: his own island's temper keeps, but whatever he was up to is over. */
  restore() { if (this.plan) this.end(); this.leaveNow(); this.track = []; }
}
