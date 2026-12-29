// The brown bear: one early male, just out of his den. On about one day in five he comes out of the woods somewhere in sight of a player, far off: onto a beach, or an open slope.
// There he grazes, digs, turns a stone over, scratches his back on a tree, sits and rests; and after some minutes he goes back in among the trees.
//
// His places are the seed's, so players can learn where to look. He's never seen to appear, nor to vanish: he comes and goes by way of cover that nobody there can see into.
//
// He harms nobody, and never comes toward anyone. What he knows of you is one number, his worry (0..1): walking up raises it, running or an engine raises it faster and from further off, and the wind
// may carry your scent to him; keeping still lets it fall. As it rises he lifts his head and looks; within a hundred meters or so he may stand up for a few seconds, to see better, and that's all it means.
// Then he walks off, or goes at a lope if you're close, and that's the last of him that day.
//
// The host moves him, and tells everyone else (net.js). He faces (-sin yaw, -cos yaw), as players do. In each of his movements (assets/models/bear.json) he's `since` s; those that are done once
// begin and end with him on his feet, but for the ones that take him down to sit or lie, or up onto his hind legs. How he looks is render/bearView.js.
import { SPECIES, TREE_CELL, treeAt, trunk } from '../world/trees.js';
import { seems } from './canoe.js';

const RAD = Math.PI / 180;
export const DAYS = 0.2, HOURS = [6, 17.2], HOME = 19.2;      // on that share of days he comes, setting out between those hours; and he's back in the woods by then
const SALT = 1913;
const CELL = 300, TRIES = 14;           // m: there's at most one place of his to a square this wide; and spots looked at in it
const HIGH = 330;                       // m: none above this
const COMES = [130, 340], LIKES = 190;  // m from the nearest player that he comes out, and what suits best
const STAYS = [280, 520];               // s, if nobody disturbs him
export const GONE = 480;                // m from everyone: he's no longer there (bearView.js draws him this far)
const LEFT = 100;                       // s that what he dug up is worth a look, to a raven
const SHUT = 38;                        // m of woods in between that hide him altogether

/** As bear.json has them (tools/checkBears.mjs compares): how long those movements last that are done once, s. */
export const LONG = { rise: 2.3, drop: 1.8, turnstone: 6.2, shake: 2.1, sitdown: 2.6, lie: 3.6, turnL: 3.2, turnR: 3.2, situp: 1.9, getup: 2.6 };          // (the last two are `sitdown` and `lie` played backward, somewhat faster)
export const TURN = { degrees: 150, pivot: -0.28 }, TREE = { radius: 0.2, y: -1.04 }, STONE = { at: [0.1, 1.13], begin: 0.36, end: 0.55 };
/** What he's doing, as told to friends. How he goes about ('go') is seen from his speed. */
export const ACTS = ['go', 'stand', 'sniff', 'watch', 'rise', 'tall', 'drop', 'graze', 'dig', 'turnstone', 'rub', 'shake', 'sitdown', 'sit', 'situp', 'lie', 'rest', 'getup', 'turnL', 'turnR'];
export const ACT = Object.fromEntries(ACTS.map((n, k) => [n, k]));
/** What comes after what's done once. */
const THEN = { rise: 'tall', sitdown: 'sit', lie: 'rest' };
/** From what isn't done on his feet, how he gets back onto them. */
const FEET = { tall: 'drop', rub: 'drop', sit: 'situp', rest: 'getup' };

// how near someone may come (W alone runs; Shift walks): [they're noticed, they're fled from], m
const NEAR = { still: [70, 12], walk: [135, 42], run: [190, 62], engine: [270, 120] };
const UNAWARE = 20;                     // m: ... while he's at ease, from someone on foot: the more worried he is, the more of the above
const UNEASY = 34;                      // m: nearer than this even someone keeping still is too near
const RISES = { still: 0, walk: 0.13, run: 0.26, engine: 0.5 };           // how fast worry grows, a second, close by
const FALLS = 0.035, SETTLES = 0.05;    // how fast it goes, a second; and with someone in sight who keeps still
export const LOOK = 0.16, LEAVE = 0.6;  // worry at which he looks up, and goes
export const STANDS = [34, 100];        // m: he only stands up to see somebody between so near and so far
const TALL = [3, 5.5];                  // s
// going about, m/s
export const WALK = 1.15, AMBLE = 2.3, LOPE = 4.2, RUN = 8.5;
const CLOSE = 34, NEARISH = 70;         // m: he runs, he lopes from someone so near
const BODY = 0.48, STEEP = 0.66;        // m: half as wide as he needs to pass; and rise over run he won't take

const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const turnTo = (a) => Math.atan2(Math.sin(a), Math.cos(a));     // the short way round
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const ahead = (p, yaw, m) => ({ x: p.x - Math.sin(yaw) * m, z: p.z - Math.cos(yaw) * m });

/** Where he is, and which way he faces, after turning about (by: 1 to the left, -1 to the right): round a point a little behind his middle. */
export function turned(d, by) {
  const c = ahead(d, d.yaw, TURN.pivot), yaw = turnTo(d.yaw + by * TURN.degrees * RAD);
  return { ...ahead(c, yaw, -TURN.pivot), yaw };
}

export class Bears {
  /** net: as for the other parts (loose.js). people(): everyone here, [{ id, x, y, z, yaw, mode }], y at their eyes. blocks(): [{ x, z, r }] fires, tents and the like, to go round. others(): [{ x, z }] what else he keeps clear of.
   *  hour(), day(): of the day, and days gone by. rough(): a storm? wind(): [x, z], where to and how hard it blows. */
  constructor({ island, net, people, blocks = () => [], others = () => [], hour = () => 12, day = () => 0, rough = () => false, wind = () => [0, 0], rand = Math.random, clock = () => performance.now() }) {
    Object.assign(this, { island, net, people, blocks, others, hour, day, rough, wind, rand, clock });
    this.bear = null;                   // host: he, while he's about
    this.stones = [];                   // those he may turn: [{ x, z, yaw, over }], where he stands to do it and which way he faces
    this.came = null;                   // the day he last came on
    this.places = new Map();            // "i,j" → his place there, or null
    this.trees = new Map();
    this.pace = new Map();              // id → { x, z, v, vx, vz }: how fast everyone is going
    this.track = []; this.heard = [];   // joined: where he has been, and the stones
    this.t = 0; this.lookIn = 0; this.stepped = -1e9; this.tells = 0; this.toldAll = -1e9; this.walls = [];
  }

  between(a, b) { return a + (b - a) * this.rand(); }
  /** Does he come today? And from what hour on? */
  today() { return this.island.hash(this.day() | 0, 7, SALT) < DAYS; }
  from() { return HOURS[0] + this.island.hash(this.day() | 0, 8, SALT) * 7; }

  // ------------------------------------------------------------ his places
  tree(i, j) {
    const k = i * 65536 + j;
    let t = this.trees.get(k);
    if (t === undefined) { if (this.trees.size > 30000) this.trees.clear(); this.trees.set(k, (t = treeAt(this.island, i, j))); }
    return t;
  }
  /** The trees within r m of (x, z). */
  *treesBy(x, z, r) {
    for (let i = Math.floor((x - r) / TREE_CELL); i <= Math.floor((x + r) / TREE_CELL); i++) for (let j = Math.floor((z - r) / TREE_CELL); j <= Math.floor((z + r) / TREE_CELL); j++) { const t = this.tree(i, j); if (t && Math.hypot(t.x - x, t.z - z) < r) yield t; }
  }

  /** How steep it is there, over the length of him. */
  slope(x, z, e = 1.5) { const I = this.island; return Math.hypot(I.height(x + e, z) - I.height(x - e, z), I.height(x, z + e) - I.height(x, z - e)) / (2 * e); }

  /** Dry ground he'd stand about on? */
  fair(x, z, steep = 0.4) {
    const s = this.island.sample(x, z);
    return s.h > 0.9 && s.h < HIGH && !(s.water.depth > -0.4) && !(s.skerry > 0) && this.slope(x, z) < steep;
  }

  /** Room to stand, clear of trunks and of whatever people have put up? but: a tree that doesn't count. */
  clear(x, z, r = 1.3, but = null) {
    for (const t of this.treesBy(x, z, r + 1)) if (t !== but && Math.hypot(t.x - x, t.z - z) < trunk(t) + r) return false;
    return this.blocks().every((b) => Math.hypot(b.x - x, b.z - z) > b.r + r);
  }

  /** His place in square (i, j), or null: { key, kind, x, z }, kind 'beach' or 'slope'. */
  place(i, j) {
    const key = `${i},${j}`;
    if (this.places.has(key)) return this.places.get(key);
    const { hash } = this.island, I = this.island;
    let best = null;
    for (let k = 0; k < TRIES; k++) {
      let x = (i + hash(i * 32 + k, j, 1914)) * CELL, z = (j + hash(i * 32 + k, j, 1915)) * CELL;
      const off = I.inland(x, z), to = 14 + 16 * hash(i * 32 + k, j, 1916);
      if (k % 2 && off > -120 && off < 170) {                                         // (beaches are narrow, and would seldom be hit upon: every other time, down to the shore from there)
        const gx = I.inland(x + 8, z) - I.inland(x - 8, z), gz = I.inland(x, z + 8) - I.inland(x, z - 8), l = Math.hypot(gx, gz) || 1; x += (gx / l) * (to - off); z += (gz / l) * (to - off);
        if (Math.floor(x / CELL) !== i || Math.floor(z / CELL) !== j) continue;
      }
      const s = I.sample(x, z), { h, e, forest, meadow, cliffy } = s;
      if (h < 1 || h > HIGH || s.water.depth > -0.8 || s.skerry > 0 || forest > 0.12) continue;
      const kind = h < 5 && e < 45 ? 'beach' : h > 14 ? 'slope' : null;
      if (!kind || (kind === 'beach' && cliffy > 0.35)) continue;
      const steep = this.slope(x, z, 5);
      if (steep > (kind === 'beach' ? 0.22 : 0.36)) continue;
      let open = 0, woods = false;                                                    // open all round, and the woods not far
      for (let q = 0; q < 8; q++) { const a = q * 0.7854, c = Math.cos(a), g = Math.sin(a), t = I.sample(x + c * 22, z + g * 22); if (t.forest < 0.2 && t.h > 0.6 && !(t.water.depth > -0.2)) open++; }
      if (open < (kind === 'beach' ? 4 : 6)) continue;
      for (let q = 0; q < 10 && !woods; q++) for (const r of [60, 100, 140]) { const s2 = I.sample(x + Math.cos(q * 0.6283) * r, z + Math.sin(q * 0.6283) * r); if (s2.forest > 0.5 && s2.h > 1.5 && s2.h < HIGH + 40) { woods = true; break; } }
      if (!woods) continue;
      const score = open / 8 + (kind === 'beach' ? 0.5 - steep : 0.25 + 1.2 * Math.min(steep, 0.25)) - 0.35 * meadow;                 // (in long grass there'd be little of him to see)
      if (!best || score > best.score) best = { score, key, kind, x, z };
    }
    this.places.set(key, best);
    return best;
  }

  /** His places within r m of (x, z), nearest first. */
  placesNear(x, z, r) {
    const out = [];
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) { const p = this.place(i, j), d = p ? Math.hypot(p.x - x, p.z - z) : 1e9; if (d < r) out.push({ at: p, d }); }
    return out.sort((a, b) => a.d - b.d);
  }

  /** Is he out of p's sight at (x, z)? 1: by the land; 2: by so much of the woods that nothing of him is seen. */
  hidden(p, x, z, up = 1) {
    const d = Math.hypot(p.x - x, p.z - z), I = this.island, top = I.height(x, z) + up, y = p.y ?? I.height(p.x, p.z) + 1.7;
    let woods = 0;
    for (let s = 4; s < d - 3; s += 6) {
      const t = I.sample(p.x + ((x - p.x) * s) / d, p.z + ((z - p.z) * s) / d), line = y + ((top - y) * s) / d;
      if (t.h > line) return 1;
      if (t.forest > 0.4 && line < t.h + 16) woods += 6;
    }
    return woods > SHUT ? 2 : 0;
  }
  unseen(x, z, all) { return all.every((p) => far(p, { x, z }) > GONE || this.hidden(p, x, z)); }

  /** Cover a to b m from (x, z) that none of them can see into, and a way there clear of them and of water: { x, z }, or null. */
  cover(from, a, b, all, tries = 40) {
    let best = null;
    const y = this.island.height(from.x, from.z);
    for (let k = 0; k < tries; k++) {
      const g = this.rand() * 6.2832, r = this.between(a, b), x = from.x + Math.cos(g) * r, z = from.z + Math.sin(g) * r, s = this.island.sample(x, z), h = s.h, woods = s.forest;
      if (h < 1.5 || h > HIGH + 60 || s.water.depth > -0.5 || s.skerry > 0 || Math.abs(h - y) / r > 0.45) continue;
      let good = woods * 1.5 - r / 200 - this.risk(from, { x, z }, r, all);
      if (best && good <= best.good) continue;
      if (!this.unseen(x, z, all)) good -= 2.5;
      if (!best || good > best.good) best = { x, z, good };
    }
    return best;
  }

  /** How little he'd like to go from one place to another: past somebody, through water, or down a cliff. */
  risk(from, to, r, all) {
    let bad = 0, was = this.island.height(from.x, from.z);
    const n = Math.max(Math.ceil(r / 12), 2);
    for (let q = 1; q <= n; q++) { const t = this.island.sample(from.x + ((to.x - from.x) * q) / n, from.z + ((to.z - from.z) * q) / n); if (t.water.depth > 0.4 || t.h < 0.6) bad += 1.2; if (Math.abs(t.h - was) / (r / n) > STEEP) bad += 0.8; was = t.h; }
    for (const p of all) {
      const px = p.x - from.x, pz = p.z - from.z, d = Math.hypot(px, pz), on = clamp((px * (to.x - from.x) + pz * (to.z - from.z)) / (r * r), 0, 1), by = Math.hypot(px - (to.x - from.x) * on, pz - (to.z - from.z) * on);
      if (by < Math.min(d * 0.9, 130)) bad += 3 + 3 * (1 - by / Math.min(d, 130));
      if (d < 140) bad += 5 * Math.max((px * (to.x - from.x) + pz * (to.z - from.z)) / (d * r) + 0.1, 0);             // least of all with somebody before him
    }
    return bad;
  }

  // ------------------------------------------------------------ coming
  /** Those he might meet. */
  about() { return this.people().filter((p) => p.mode !== 'fly' && p.mode !== 'cave'); }

  /** Is it time? One square near one of the players looked into each time, so that it's never felt. */
  watch(all) {
    const h = this.hour();
    if (this.bear || this.came === this.day() || !this.today() || h < this.from() || h > HOURS[1] || this.rough() || !all.length) return;
    const p = all[Math.floor(this.rand() * all.length)], a = this.rand() * 6.2832, r = this.between(COMES[0], COMES[1]), at = this.place(Math.floor((p.x + Math.cos(a) * r) / CELL), Math.floor((p.z + Math.sin(a) * r) / CELL));
    if (!at) return;
    const m = Math.min(...all.map((q) => far(q, at)));
    if (m < COMES[0] || m > COMES[1] || (at.kind === 'slope' && this.rand() < 0.5) || this.rand() < Math.abs(m - LIKES) / 300 || all.every((q) => far(q, at) > COMES[1] || this.hidden(q, at.x, at.z))) return;
    this.begin(at, all);
  }

  /** He comes to `at`. there: he's there already. Returns whether he does. */
  begin(at, all = this.about(), there = false) {
    let from = at;
    if (!there) { from = this.cover(at, 45, 165, all, 50); if (!from || from.good < -0.8 || !this.unseen(from.x, from.z, all) || !this.clear(from.x, from.z)) return false; }
    this.bear = {
      x: from.x, z: from.z, yaw: there ? this.rand() * 6.2832 : Math.atan2(from.x - at.x, from.z - at.z), speed: 0, act: ACT.stand, since: 0, place: { x: at.x, z: at.z, kind: at.kind }, mood: there ? 'calm' : 'come', t: 0, steps: [],
      stay: this.between(...STAYS), worry: 0, near: 1e9, who: null, stood: 0, tallIn: 0, to: null, side: 1, way: 0, wayIn: 0, stuck: 0, best: 1e9, haste: 0, shutIn: 0, rubbed: false, last: '',
    };
    this.stones = this.lay(at, all);
    this.came = this.day();
    return true;
  }

  /** The stones there that he may turn over. */
  lay(at, all) {
    const out = [];
    for (let k = 0; k < 60 && out.length < 3; k++) {
      const a = this.rand() * 6.2832, r = this.between(4, 20), yaw = this.rand() * 6.2832, q = { x: at.x + Math.cos(a) * r, z: at.z + Math.sin(a) * r, yaw }, s = { ...ahead(q, yaw, STONE.at[1]) }, back = ahead(q, yaw, -4);
      if (!this.fair(q.x, q.z, 0.24) || !this.fair(back.x, back.z) || !this.clear(q.x, q.z, 1.6) || !this.clear(back.x, back.z) || this.island.sample(s.x, s.z).h < 0.9 || out.some((o) => far(o, q) < 6) || all.some((p) => far(p, q) < 60)) continue;
      out.push({ ...q, over: 0 });
    }
    return out;
  }

  /** For trying him out: have him be at the best of his places near (x, z), now; or null if there's none within 2 km. */
  call(x, z) {
    for (const r of [500, 1000, 2000]) for (const { at, d } of this.placesNear(x, z, r)) if (d > 60 && this.begin(at, this.about(), true)) return at;
    return null;
  }

  // ------------------------------------------------------------ every step
  passed() { this.bear = null; this.stones = []; this.dug = null; }

  // ------------------------------------------------------------ what the others go by (deer.js, seals.js, squirrels.js, ravens.js); he takes no notice of them
  /** He, as one of those they look out for: { id, mode: 'beast', x, y, z }, y at his eyes; or null. */
  beast() { const d = this.bear; return d && { id: 'bear', mode: 'beast', x: d.x, y: this.island.height(d.x, d.z) + 1.2, z: d.z }; }
  /** Where he's digging or turning a stone, or was until a little while ago: { x, z }, or null. */
  finds() { return this.dug && this.t - this.dug.t < LEFT ? this.dug : null; }

  /** A sudden noise at (x, z), heard this far, m. */
  startle(x, z, reach) {
    const d = this.bear, m = d ? far(d, { x, z }) : 1e9;
    if (m < reach * 0.4) { d.worry = 1; this.leave(d, { x, z }, true); } else if (m < reach) d.worry = Math.min(d.worry + 0.4, 0.95);
  }

  update(dt, day, deciding) {
    if (deciding && this.clock() - this.stepped > 250) for (let k = Math.ceil(dt / 0.1), n = k; n > 0; n--) this.step(dt / k, false);       // the host's tab is in the background: nothing is drawn, so he's moved from here
  }

  /** Host, or alone: dt s of his life. drawn: is this for a frame about to be drawn? */
  step(dt, drawn = true) {
    if (drawn) this.stepped = this.clock();
    if (dt <= 0) return;
    this.t += dt;
    const all = this.about();
    for (const p of all) {
      const w = this.pace.get(p.id), k = 1 - Math.exp(-dt * 5);
      if (!w || Math.hypot(p.x - w.x, p.z - w.z) > 60 * dt + 2) { this.pace.set(p.id, { x: p.x, z: p.z, vx: 0, vz: 0, v: 0 }); continue; }
      w.vx += ((p.x - w.x) / dt - w.vx) * k; w.vz += ((p.z - w.z) / dt - w.vz) * k; w.x = p.x; w.z = p.z; w.v = Math.hypot(w.vx, w.vz);
    }
    const look = (this.lookIn -= dt) <= 0, d = this.bear;
    if (look) {
      this.lookIn = 0.2;
      if (d) this.sense(d, all, 0.2);
      else { this.watch(all); if (this.stones.length && all.every((p) => far(p, this.stones[0]) > 240)) this.stones = []; }
    }
    if (d) this.live(d, all, dt);
    if (this.bear && (this.bear.act === ACT.dig || this.bear.act === ACT.turnstone)) this.dug = { ...ahead(this.bear, this.bear.yaw, STONE.at[1]), t: this.t };
  }

  /** How someone is taken: 'still', 'walk', 'run' or 'engine'; null: not at all. */
  manner(p) {
    const v = seems(p.mode, this.pace.get(p.id)?.v ?? 0);
    if (p.mode === 'atv' || p.mode === 'boat' || p.mode === 'aboard') return v > 0.5 ? 'engine' : 'still';
    if (p.mode === 'tent' || p.mode === 'bed') return null;
    return v < 0.5 ? 'still' : v < 4.6 ? 'walk' : 'run';
  }

  /** His worry, dt s on. */
  sense(d, all, dt) {
    let rise = 0, bolt = null, quiet = false, nearest = 1e9, who = null;
    const [wx, wz] = this.wind(), blows = Math.hypot(wx, wz), busy = ['graze', 'dig', 'turnstone', 'rub'].includes(ACTS[d.act]), down = ACTS[d.act] === 'rest';
    for (const p of [...all.map((q) => ({ ...q, how: this.manner(q) })), ...this.others().map((o) => ({ ...o, how: 'walk', y: this.island.height(o.x, o.z) + 2 }))]) {
      if (!p.how) continue;
      const m = far(p, d);
      if (m < nearest) { nearest = m; who = p; }
      if (m > 370) continue;
      let [notice, flee] = NEAR[p.how];
      if (blows > 0.3) notice *= 1 + 0.35 * ((d.x - p.x) * wx + (d.z - p.z) * wz) / (m * blows);        // on the wind he has their scent from further off; against it, not
      if (p.how !== 'engine') flee = Math.min(UNAWARE, flee) + Math.max(flee - UNAWARE, 0) * clamp(d.worry / 0.5, 0, 1);
      if (m > flee * 0.6 && this.hidden(p, d.x, d.z)) { notice *= 0.5; flee *= 0.6; }                    // heard, or smelled, not seen
      if (busy || down) notice *= 0.85;
      if (m < flee) { bolt = p; continue; }
      if (m > notice) continue;
      if (p.how === 'still') { if (m < UNEASY) rise = Math.max(rise, 0.07); else quiet = true; continue; }
      const w = this.pace.get(p.id), toward = w && w.v > 0.1 ? (w.vx * (d.x - p.x) + w.vz * (d.z - p.z)) / (w.v * m) : 0.6;       // straight at him, or only by
      rise = Math.max(rise, 0.02 + RISES[p.how] * ((notice - m) / (notice - flee)) ** 0.8 * (0.4 + 0.6 * clamp(toward, 0, 1)));
    }
    d.near = nearest; d.who = who;
    if (d.mood === 'leave') return;
    d.worry = clamp(d.worry + (rise > 0 ? rise : -(quiet ? SETTLES : FALLS)) * dt, 0, 1);
    if (bolt || d.worry >= 1) { d.worry = 1; this.leave(d, bolt ?? who, true); }
  }

  /** Off he goes. haste: at a lope, for a start. */
  leave(d, from, haste = false) {
    if (d.mood !== 'leave') { d.mood = 'leave'; d.t = 0; d.steps = []; d.to = null; }
    if (haste) d.haste = Math.max(d.haste, 4);
    d.from = from ? { x: from.x, z: from.z } : null;
  }

  // ------------------------------------------------------------ his life
  is(d, ...names) { return names.includes(ACTS[d.act]); }
  put(d, name) { if (d.act !== ACT[name]) { d.act = ACT[name]; d.since = 0; } }

  live(d, all, dt) {
    d.since += dt; d.t += dt; d.haste = Math.max(d.haste - dt, 0); d.tallIn -= dt;
    const name = ACTS[d.act], disturbed = d.mood === 'leave' || d.worry > LOOK;
    if (name in LONG) {                                                               // what's done once is done to the end, unless it's easily left off
      if (name === 'turnstone') { const s = this.stones[d.stone], u = d.since / LONG.turnstone; if (s) s.over = Math.max(s.over, clamp(u, 0, 1)); if (disturbed && (u < STONE.begin - 0.02 || u > STONE.end + 0.02) && u < 1) { if (s && u < STONE.begin) s.over = 0; this.put(d, 'stand'); } }
      if (name === 'shake' && disturbed) this.put(d, 'stand');
      if (this.is(d, name)) {
        if (d.since < LONG[name]) { d.speed = 0; return; }
        const over = d.since - LONG[name];
        if (name === 'turnL' || name === 'turnR') Object.assign(d, turned(d, name === 'turnL' ? 1 : -1));
        this.put(d, THEN[name] ?? 'stand'); d.since = over;
      }
    }
    if (d.mood === 'leave') this.going(d, all, dt);
    else if (d.worry > LEAVE && !this.is(d, 'tall')) this.leave(d, d.who);
    else if (d.worry > LOOK || (d.mood === 'watch' && d.worry > LOOK * 0.5)) this.looks(d, dt);
    else {
      if (d.mood === 'watch') { d.mood = d.back ?? 'calm'; d.steps = []; d.to = null; }
      const h = this.hour();
      if (d.mood === 'come' && far(d, d.place) < 9) { d.mood = 'calm'; d.t = 0; d.steps = []; d.to = null; }
      if (d.mood === 'calm' && (d.t > d.stay || h > HOME || h < HOURS[0] - 1 || this.rough())) { this.leave(d, null); return; }          // he has had what there was, or it's getting dark
      if (d.mood === 'calm' && all.length && all.every((p) => far(p, d) > GONE)) { this.bear = null; return; }
      if (d.mood === 'come' && d.t > 260) { this.leave(d, null); return; }
      if (!this.does(d, dt)) this.plan(d, all);
    }
  }

  /** Is he on his feet? If not, he gets onto them. */
  up(d) { const n = ACTS[d.act]; if (n in FEET) { this.put(d, FEET[n]); return false; } return !(n in LONG); }

  /** Head up, looking at whoever it is; and perhaps up on his hind legs, for a better view. */
  looks(d, dt) {
    if (d.mood !== 'watch') { d.back = d.mood; d.mood = 'watch'; d.steps = []; d.to = null; d.tallIn = this.between(1.6, 3.2); d.wants = d.stood < 2 && this.rand() < (d.stood ? 0.35 : 0.85); }
    if (this.is(d, 'rest', 'sit') && d.worry < 0.4) return;                          // (lying or sitting, he looks from where he is)
    if (this.is(d, 'tall')) { d.left -= dt; if (d.left > 0 && !(d.near < STANDS[0] * 0.8)) return; }
    if (!this.up(d)) return;
    this.put(d, 'watch'); this.go(d, dt, null, 0);
    const w = d.who;
    if (!w || d.speed > 0) return;
    const off = turnTo(Math.atan2(d.x - w.x, d.z - w.z) - d.yaw);
    if (Math.abs(off) > 1.5 || (d.turning && Math.abs(off) > 0.8)) { d.turning = true; d.yaw = turnTo(d.yaw + clamp(off * 1.5, -0.8, 0.8) * dt); return; }          // someone behind him he steps round to see
    d.turning = false;
    if (d.wants && d.tallIn < 0 && d.worry > 0.24 && d.near > STANDS[0] && d.near < STANDS[1] && !this.hidden(w, d.x, d.z, 2) && this.slope(d.x, d.z) < 0.24) { d.wants = false; d.stood++; d.left = this.between(...TALL); this.put(d, 'rise'); }
  }

  /** On his way back into the woods. */
  going(d, all, dt) {
    if (!this.up(d)) { d.speed = 0; return; }
    const near = Math.min(...all.filter((p) => this.manner(p)).map((p) => far(p, d)), 1e9);
    if ((d.shutIn -= dt) < 0) {
      d.shutIn = 0.5;
      d.gone = this.unseen(d.x, d.z, all) && near > 85 ? (d.gone ?? 0) + 0.5 : 0;
      if (near > GONE || d.gone > 2.5) { this.bear = null; return; }                  // nobody sees him any more: he isn't there
    }
    // whoever is near may have come round to where he was going
    const by = near < 95 ? all.reduce((u, p) => (!this.manner(p) || (u && far(u, d) < far(p, d)) ? u : p), null) : null, off0 = by ? Math.atan2(by.x - d.x, by.z - d.z) : 0;      // off0: facing straight away from them
    d.shun = by ? off0 : null; d.thought = (d.thought ?? 0) - dt;
    const wrong = by && d.to && d.thought < 0 && Math.cos(Math.atan2(d.x - d.to.x, d.z - d.to.z) - off0) < 0.05;
    if (!d.to || d.stuck > 1.6 || far(d, d.to) < 5 || wrong) {
      d.thought = 0.8;
      const heard = d.from && d.t < 20 ? [...all, d.from] : all; let to = this.cover(d, 60, 200, heard, 26);
      if (by && (!to || Math.cos(Math.atan2(d.x - to.x, d.z - to.z) - off0) < 0.05)) {                          // no cover that way: then only away, by the best ground there is
        let most = -1e9;
        for (let k = -4; k <= 4; k++) { const g = off0 + k * 0.33, q = ahead(d, g, 35), good = -Math.abs(k) * 0.12 - this.risk(d, q, 35, []); if (good > most) { most = good; to = q; } }
      }
      d.to = to ?? ahead(d, d.yaw + this.between(-1, 1), 30); d.best = 1e9; d.stuck = 0; d.wayIn = 0;
      const off = turnTo(Math.atan2(d.x - d.to.x, d.z - d.to.z) - d.yaw);
      if (d.speed < 0.3 && !d.haste && near > 55 && Math.abs(off) > 1.95 && this.slope(d.x, d.z) < 0.25) { d.speed = 0; this.put(d, off > 0 ? 'turnL' : 'turnR'); return; }
    }
    const v = near < 16 ? RUN * 1.25 : near < CLOSE ? RUN : near < NEARISH || d.haste > 0 ? LOPE : d.t < 7 || (near > 150 && !d.from) ? WALK : AMBLE;
    this.go(d, dt, d.to, v);
  }

  /** What he has set himself: steps of { go: { x, z }, v, yaw } and { do, for }. False: that was all. */
  does(d, dt) {
    const s = d.steps[0];
    if (!s) { this.go(d, dt, null, 0); return false; }
    if (s.go) {
      if (!this.up(d)) return true;
      if (this.go(d, dt, s.go, s.v ?? WALK, s.yaw)) d.steps.shift(); else if (d.stuck > 3) { d.steps = []; d.stuck = 0; }
      return true;
    }
    if (!s.on) {
      if (d.speed > 0.02) { this.go(d, dt, null, 0); return true; }
      if (s.do === 'turnstone') d.stone = s.stone;
      if (this.is(d, s.do)) d.since = 0; else this.put(d, s.do);
      s.on = true; s.left = s.for ?? 0;
      if (s.do in LONG) d.steps.shift();
      return true;
    }
    if ((s.left -= dt) <= 0) d.steps.shift();
    return true;
  }

  /** What next? */
  plan(d, all) {
    const b = (x, y) => this.between(x, y), away = all.reduce((u, p) => (u && far(u, d) < far(p, d) ? u : p), null), S = d.steps;
    if (this.is(d, 'sit', 'rest', 'tall')) { S.push({ do: FEET[ACTS[d.act]] }); return; }
    if (d.mood === 'come') { S.push({ go: { x: d.place.x, z: d.place.z }, v: far(d, d.place) > 70 ? AMBLE : WALK }); return; }
    /** Not nearer to anybody who isn't far off. */
    const well = (q) => !away || far(q, away) >= Math.min(far(d, away), 150);
    const h = this.hour(), noon = h > 10.5 && h < 14.5, level = this.slope(d.x, d.z) < 0.2;
    const can = [['graze', 5], ['dig', 1.6], ['sniff', 1], ['stand', 0.8], ['stone', 2.4], ['rub', d.rubbed ? 0 : 2], ['sit', level ? 0.8 : 0], ['rest', level && noon ? 0.9 : 0.15]].filter(([n, w]) => w > 0 && n !== d.last);
    let r = this.rand() * can.reduce((s, [, w]) => s + w, 0), what = 'graze';
    for (const [n, w] of can) if ((r -= w) < 0) { what = n; break; }
    d.last = what;
    if (what === 'stone') {
      const k = this.stones.findIndex((s) => !s.over && well(s) && this.clear(s.x, s.z));
      if (k >= 0) { const s = this.stones[k]; S.push({ go: ahead(s, s.yaw, -3.6) }, { go: s, yaw: s.yaw }, { do: 'stand', for: 0.5 }, { do: 'turnstone', stone: k }, { do: 'sniff', for: b(3, 6) }); return; }
      what = 'dig';
    }
    if (what === 'rub') {
      const at = this.post(d, well);
      if (at) { d.rubbed = true; S.push({ go: at.first }, { go: at.then, yaw: at.then.yaw }, { do: 'stand', for: 0.4 }, { do: 'turnL' }, { do: 'rise' }, { do: 'tall', for: 0.7 }, { do: 'rub', for: b(11, 20) }, { do: 'tall', for: 0.5 }, { do: 'drop' }, { do: 'stand', for: 0.8 }, { do: 'shake' }, { go: ahead(at.at, at.at.yaw, 4) }); return; }
      what = 'graze';
    }
    if (what === 'sit') { S.push({ do: 'stand', for: 0.6 }, { do: 'sitdown' }, { do: 'sit', for: b(16, 36) }, { do: 'situp' }); return; }
    if (what === 'rest') { S.push({ do: 'stand', for: 0.6 }, { do: 'lie' }, { do: 'rest', for: b(45, 110) }, { do: 'getup' }, { do: 'stand', for: 1 }, { do: 'shake' }); return; }
    // on a little, and at it again
    const home = far(d, d.place) > 24;
    for (let k = 0; k < 10; k++) {
      const a = home ? Math.atan2(d.x - d.place.x, d.z - d.place.z) + b(-0.5, 0.5) : d.yaw + b(-1, 1) * (1 + k * 0.25), q = ahead(d, a, home ? b(8, 14) : b(2, 7));
      if (!this.fair(q.x, q.z) || !this.clear(q.x, q.z) || !well(q)) continue;
      S.push({ go: q }); break;
    }
    S.push(what === 'graze' ? { do: 'graze', for: b(12, 32) } : what === 'dig' ? { do: 'dig', for: b(6, 14) } : { do: what, for: b(4, 9) });
  }

  /** A tree to scratch his back on, one with a bare trunk (under a fir's boughs he'd be lost from sight, and couldn't get at it): where he walks up to it from, and where he then turns about to have it behind him; or null. */
  post(d, well) {
    const all = [...this.treesBy(d.x, d.z, 75)].filter((t) => SPECIES[t.kind] === 'alder' && trunk(t) > 0.15 && trunk(t) < 0.46).sort((a, b) => far(a, d) - far(b, d));
    for (const t of all.slice(0, 14)) for (let k = 0; k < 6; k++) {
      const yaw = Math.atan2(t.x - d.x, t.z - d.z) + ((k + 1) >> 1) * (k % 2 ? 0.45 : -0.45), at = { ...ahead(t, yaw, -TREE.y - TREE.radius + trunk(t)), yaw };          // out on the side he comes from, facing out
      const c = ahead(at, yaw, TURN.pivot), was = turnTo(yaw - TURN.degrees * RAD), then = { ...ahead(c, was, -TURN.pivot), yaw: was }, first = ahead(then, was, -3.6);
      if (![at, then, first].every((q) => this.fair(q.x, q.z, 0.3) && this.clear(q.x, q.z, 0.75, t) && well(q)) || !this.clear((then.x + first.x) / 2, (then.z + first.z) / 2, 0.7, t)) continue;
      return { at, then, first, tree: t };
    }
    return null;
  }

  // ------------------------------------------------------------ getting about
  /** Nothing in the way for m metres in this direction: no trunk, no camp, no deep water, nothing too steep? */
  free(d, yaw, m) {
    const ux = -Math.sin(yaw), uz = -Math.cos(yaw), hits = (x, z, r) => { const ox = x - d.x, oz = z - d.z, on = ox * ux + oz * uz; return on > 0 && on < m + r && Math.abs(ox * uz - oz * ux) < r + BODY; };
    const i0 = Math.floor(Math.min(d.x, d.x + ux * m) / TREE_CELL - 0.2), i1 = Math.floor(Math.max(d.x, d.x + ux * m) / TREE_CELL + 0.2), j0 = Math.floor(Math.min(d.z, d.z + uz * m) / TREE_CELL - 0.2), j1 = Math.floor(Math.max(d.z, d.z + uz * m) / TREE_CELL + 0.2);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const t = this.tree(i, j); if (t && hits(t.x, t.z, trunk(t))) return false; }
    for (const b of this.walls) if (hits(b.x, b.z, b.r)) return false;
    const s = this.island.sample(d.x + ux * 2.4, d.z + uz * 2.4), h = s.h;
    if (h < 0.5 || s.water.depth > 0.5) return false;
    return Math.abs(h - this.island.height(d.x, d.z)) / 2.4 < STEEP;
  }

  /** Toward `to`, at up to v m/s; null: he comes to a stop. yaw: he's to end just there, facing so. Returns whether he's there. */
  go(d, dt, to, v, yaw) {
    let want = 0, m = 0;
    const exact = yaw !== undefined;
    if (to) {
      if (d.goal !== to) { d.goal = to; d.best = 1e9; d.stuck = 0; d.wayIn = 0; }
      m = far(d, to);
      if (exact ? m < 0.04 && Math.abs(turnTo(yaw - d.yaw)) < 0.03 : m < (v > 2 ? 3 : 0.5)) { if (exact) { d.x = to.x; d.z = to.z; d.yaw = turnTo(yaw); d.speed = 0; this.put(d, 'stand'); } d.goal = null; return true; }
      if (m < d.best - 0.1) { d.best = m; d.stuck = 0; } else d.stuck += dt;
      if (exact && m < 0.8) {                                                            // the last step: just where, and just how
        const go = Math.min(m, clamp(m * 1.6, 0.12, 0.8) * dt); d.x += m ? ((to.x - d.x) / m) * go : 0; d.z += m ? ((to.z - d.z) / m) * go : 0;
        d.yaw = turnTo(d.yaw + clamp(turnTo(yaw - d.yaw) * 4, -0.9, 0.9) * dt); d.speed = go / dt; this.put(d, 'go');
        return false;
      }
      const run = v > 3;
      if ((d.wayIn -= dt) <= 0) {
        d.wayIn = run ? 0.1 : 0.25; this.walls = this.blocks();
        const way = Math.atan2(d.x - to.x, d.z - to.z), see = Math.min(2 + d.speed * 0.8, Math.max(m, 1));
        d.way = way;
        d.shut = false;
        const from = d.mood === 'leave' && d.shun != null ? Math.sign(turnTo(d.shun - way)) || 1 : d.side, sides = [from, -from];          // round what's in the way, on the side away from them
        if (!(exact && m < 4.5) && !this.free(d, way, see)) { d.shut = true; find: for (const a of [0.3, 0.6, 1, 1.4, 1.9, 2.5]) for (const s of sides) if (this.free(d, way + a * s, see)) { d.way = way + a * s; d.side = s; d.shut = false; break find; } }
      }
      const off = turnTo(d.way - d.yaw), most = run ? 2.1 : 1.05;
      d.yaw = turnTo(d.yaw + clamp(off * 3, -most, most) * dt);
      want = v * clamp(Math.cos(off), run ? 0.4 : 0.3, 1);
      if (!run) want = Math.min(want, 0.35 + m);
      if (d.shut) { want = Math.min(want, 0.5); d.stuck += dt; }                          // nowhere to go from here: he'll think of somewhere else
    }
    d.speed += clamp(want - d.speed, -(d.speed > 2.5 ? 5 : 1.8) * dt, (want > 3 ? 5.5 : 1.3) * dt);
    if (!want && d.speed < 0.03) { d.speed = 0; if (this.is(d, 'go')) this.put(d, 'stand'); return !to; }
    this.put(d, 'go');
    const n = ahead(d, d.yaw, d.speed * dt), s = this.island.sample(n.x, n.z), low = s.h, deep = s.water.depth;                  // (sample() always gives the same object: what's wanted of it is kept)
    if (deep > 0.6 ? deep >= this.island.sample(d.x, d.z).water.depth : low < 0.4 && low < this.island.height(d.x, d.z)) { d.speed = Math.min(d.speed, 0.3); d.stuck += dt * 2; d.way = turnTo(d.yaw + d.side * 1.6); d.wayIn = 0.5; return false; }          // no further into the water than his knees
    d.x = n.x; d.z = n.z;
    for (const t of this.treesBy(d.x, d.z, 1.6)) { const e = Math.hypot(t.x - d.x, t.z - d.z), r = trunk(t) + 0.34; if (e < r && e > 1e-3) { d.x += ((d.x - t.x) / e) * (r - e); d.z += ((d.z - t.z) / e) * (r - e); } }      // not through a trunk
    return false;
  }

  /** He, if he's about: [{ id, kind, size, x, y, z, yaw, act, since }]. t: the moment players are drawn at. */
  where(joined, t) {
    const d = joined ? sampled(this.track, t) : this.bear;
    return d ? [{ id: 'b0', kind: 'bear', size: 1, x: d.x, y: this.island.height(d.x, d.z), z: d.z, yaw: d.yaw, act: d.act, since: d.since }] : [];
  }
  /** The stones: [{ x, z, yaw, over }], over: how far into turning it (0..1). */
  lying(joined) { return joined ? this.heard : this.stones; }

  // ------------------------------------------------------------ telling friends (net.js)
  /** [he, or 0; the stones, once a second and while one is being turned]; nothing while there's neither, but for once a second. */
  tell() {
    const r = (v) => Math.round(v * 1000) / 1000, now = this.clock(), d = this.bear, all = (this.tells = (this.tells + 1) % 15) === 1 || now - this.toldAll > 1000;
    if (all) { this.toldAll = now; this.tells = 1; }
    if (!d && !all) return undefined;
    const out = [d ? [r(d.x), r(d.z), r(d.yaw), d.act, r(d.since)] : 0];
    if (all || (d && this.is(d, 'turnstone'))) out.push(this.stones.map((s) => [r(s.x), r(s.z), r(s.yaw), r(s.over)]));
    return out;
  }

  hear(t, that) {
    if (!Array.isArray(that)) return;
    const [one, stones] = that, T = this.track, last = T.at(-1), num = (a, n) => Array.isArray(a) && a.length >= n && a.slice(0, n).every(Number.isFinite);
    if (Array.isArray(stones)) this.heard = stones.filter((s) => num(s, 4)).slice(0, 8).map(([x, z, yaw, over]) => ({ x, z, yaw, over }));
    if (!num(one, 5) || !ACTS[one[3]]) { T.length = 0; return; }
    if (last && t <= last.t) return;
    const [x, z, yaw, act, since] = one;
    if (last && (t - last.t > 5 || Math.hypot(x - last.x, z - last.z) > 25)) T.length = 0;          // put somewhere else: not to be seen flying there
    T.push({ t, x, z, yaw, act, since });
    if (T.length > 40) T.shift();
  }

  // ------------------------------------------------------------ as one of the parts the host decides about (main.js)
  answer() {}                           // nobody can ask anything of him
  apply() {}
  save() { return null; }               // his places are the seed's, and he comes and goes
  load() {}
  snapshot() { return null; }           // where he is comes 15 times a second anyway
  restore() { this.bear = null; this.stones = []; this.heard = []; this.track.length = 0; }
}

/** Where he was at t, by what was told of it. Where another movement has begun meanwhile, that began just when it did: turning about ends with him the other way round, all at once. */
export function sampled(track, t) {
  if (!track.length) return null;
  let i = track.length - 1;
  while (i > 0 && track[i - 1].t > t) i--;
  const b = track[i], a = track[i - 1];
  if (!a || t >= b.t) return { ...b, since: b.since + clamp(t - b.t, 0, 0.3) };
  if (t <= a.t) return a;
  if (a.act !== b.act || b.since < a.since) return t < b.t - b.since ? { ...a, since: a.since + t - a.t } : { ...b, since: Math.max(b.since - (b.t - t), 0) };
  const k = (t - a.t) / (b.t - a.t);
  return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, yaw: a.yaw + turnTo(b.yaw - a.yaw) * k, act: b.act, since: a.since + (b.since - a.since) * k };
}
