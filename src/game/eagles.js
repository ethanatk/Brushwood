// The bald eagles. A pair to a stretch of shore, and sometimes a young one, brown all over, that nobody has chased off yet. Each
// stretch has its perches (the tops of firs that stand clear, and dead trees), its flat places on the beach, and its fishing
// water, all worked out from the seed: so they're found in the same place each time, and players can learn where to look.
//
// Most of the day an eagle sits. It looks about, sees to its feathers, calls to its mate; then it's off to another tree, or up
// in wide circles over the shore, or down along the water with its feet out for a fish, which it takes to a perch and eats.
// They sit out the dark and bad weather high in a fir.
//
// People hardly trouble them. Walk under the tree and one only looks down; those low down or on the beach let you come
// fairly near, and then they simply go and sit somewhere else. They never come at anyone.
//
// A flight is planned whole before it's begun: a curve over the ground (two turns and a straight between them), a height all
// along it that clears the land and the trees, and a speed. It ends just where, which way and how fast the next thing it does
// begins: so taking off, landing and striking (which were made in Blender, and move by themselves) join up with it.
//
// Only birds within reach of a player exist. The host's game moves them, and tells everyone else where they are (net.js).
// x, y, z is the middle of the trunk; they face (-sin yaw, -cos yaw), as players do. How they look is render/eagleView.js.
import { TREE_CELL, DEAD, treeAt } from '../world/trees.js';

const CELL = 620;                       // m: at most one stretch to a square this wide
const TRIES = 14;                       // places looked at in a square
const ROAM = 105;                       // m: perches are within this of the middle of it
export const WAKE = 620, SLEEP = 760;   // m from the nearest player: they're there from this near, and until this far
export const KINDS = ['adult', 'young'];
export const ACTS = ['perch', 'call', 'preen', 'eat', 'walk', 'takeoff', 'flap', 'soar', 'strike', 'land'];
export const ACT = Object.fromEntries(ACTS.map((n, i) => [n, i]));
const STANDS = new Set([ACT.perch, ACT.call, ACT.preen, ACT.eat, ACT.walk]);
export const stands = (act) => STANDS.has(act);

// the clips that move by themselves (blender/eagle_moves.py): how long, and when what matters happens in them
export const SOLE = 0.334;              // m from the middle of the trunk down to what it stands on
export const TAKEOFF = 1.7, LAND = 2.3, TOUCH = 1.3, STRIKE = 2.4, SNATCH = 0.46 * 2.4;      // s
const PREEN = 9, CALL = 4, MEAL = 40;   // s
const WALKS = 0.42;                     // m/s, on the ground

// how near they let you come, in metres straight to them, by what you're doing (the slower you walk, the nearer); × more when they're low down, and on the ground
const REACH = { still: 4, walk: 10, run: 17, engine: 24 };
const LOWER = 1.7, GROUND = 2.4;

const CRUISE = 13, RADIUS = 27;         // m/s; m: the tightest they turn
const STEEP = 0.36;                     // m up or down to a metre along, at most
const TREES = 29, OPEN = 5;             // m kept above the ground: in the woods, and where there are none

const clamp = (x, a = 0, b = 1) => Math.min(Math.max(x, a), b);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const turnTo = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const TAU = Math.PI * 2, mod = (a) => ((a % TAU) + TAU) % TAU;

// ---------------------------------------------------------------- the clips that move
/** Where the trunk is at t s into one of them: [m ahead, m up], from the feet's place on the perch, or from the fish at the surface.
 *  flat: landing on the ground, to which it comes down (to a perch it comes up from a little below). */
export const PATHS = {
  takeoff(t) {
    const crouch = smooth(0, 0.26, t) * (1 - smooth(0.32, 0.44, t)), q = Math.max(0, t - 0.42);
    return [-0.012 + 0.035 * crouch + 0.12 * smooth(0.28, 0.44, t) + 2.6 * q + 2.3 * q * q,
      SOLE - 0.075 * crouch + 0.055 * smooth(0.32, 0.44, t) + 0.55 * q - 1.15 * q * q * (1 - smooth(0.3, 1.1, q)) + 0.1 * smooth(0.3, 1.2, q)];
  },
  land(t, flat = false) {
    const q = Math.min(0, t - TOUCH), near = smooth(0.1, 0.95, t), sit = smooth(TOUCH - 0.02, TOUCH + 0.16, t) * (1 - smooth(TOUCH + 0.22, TOUCH + 0.62, t)), done = smooth(TOUCH + 0.05, TOUCH + 0.75, t);
    return [-0.012 * done - 0.03 * (1 - near) + 0.045 * sit + q - 1.55 * q * q, SOLE - 0.075 * sit + (flat ? 0.3 * q * q - 0.18 * q : 0.1 * q - 0.42 * q * q)];
  },
  strike(t) {
    const q = t - SNATCH;
    return [9.5 * q, 0.335 + (q < 0 ? 0.672 * q * q - 0.1 * q : 0.62 * q * q + 0.05 * q)];
  },
};
const LONG = { takeoff: TAKEOFF, land: LAND, strike: STRIKE };
/** One end of such a clip: { a, u: where, v: m/s along, slope }. */
function endOf(name, last, flat) {
  const h = 0.01, t = last ? LONG[name] : 0, [a0, u0] = PATHS[name](last ? t - h : t, flat), [a1, u1] = PATHS[name](last ? t : t + h, flat);
  return { a: last ? a1 : a0, u: last ? u1 : u0, v: (a1 - a0) / h, slope: (u1 - u0) / (a1 - a0) };
}
const LEAVES = endOf('takeoff', true), STRUCK = endOf('strike', true), STOOPS = endOf('strike', false), ALIGHTS = [endOf('land', false, false), endOf('land', false, true)];

// ---------------------------------------------------------------- the way over the ground
// headings here are angles on the map, (cos h, sin h) being (x, z)
const heading = (yaw) => Math.atan2(-Math.cos(yaw), -Math.sin(yaw)), yawOf = (h) => Math.atan2(-Math.cos(h), -Math.sin(h));

/** The ways from one place and heading to another with no turn tighter than r (Dubins' curves), shortest first: { L, parts: [[turn, m], …] }, turn being 1/m. */
export function curves(a, b, r) {
  const dx = b.x - a.x, dz = b.z - a.z, D = Math.hypot(dx, dz) / r, th = Math.atan2(dz, dx), p = mod(a.h - th), q = mod(b.h - th), out = [];
  const sa = Math.sin(p), sb = Math.sin(q), ca = Math.cos(p), cb = Math.cos(q), cab = Math.cos(p - q);
  const put = (t, s, u, one, two) => out.push({ L: (t + s + u) * r, parts: [[one / r, t * r], [0, s * r], [two / r, u * r]] });
  let s2 = 2 + D * D - 2 * cab + 2 * D * (sa - sb);
  if (s2 >= 0) { const m = Math.atan2(cb - ca, D + sa - sb); put(mod(m - p), Math.sqrt(s2), mod(q - m), 1, 1); }
  s2 = 2 + D * D - 2 * cab + 2 * D * (sb - sa);
  if (s2 >= 0) { const m = Math.atan2(ca - cb, D - sa + sb); put(mod(p - m), Math.sqrt(s2), mod(m - q), -1, -1); }
  s2 = D * D - 2 + 2 * cab + 2 * D * (sa + sb);
  if (s2 >= 0) { const s = Math.sqrt(s2), m = Math.atan2(-ca - cb, D + sa + sb) - Math.atan2(-2, s); put(mod(m - p), s, mod(m - q), 1, -1); }
  s2 = D * D - 2 + 2 * cab - 2 * D * (sa + sb);
  if (s2 >= 0) { const s = Math.sqrt(s2), m = Math.atan2(ca + cb, D - sa - sb) - Math.atan2(2, s); put(mod(p - m), s, mod(q - m), -1, 1); }
  return out.sort((u, v) => u.L - v.L);
}
/** Where it is s m along one, from a: { x, z, h, turn }. */
export function along(a, parts, s) {
  let { x, z, h } = a, turn = 0;
  for (let i = 0; i < parts.length; i++) {
    const [k, L] = parts[i], m = i === parts.length - 1 ? s : Math.min(s, L);
    if (m > 0) {
      turn = k;
      if (k) { const n = h + k * m; x += (Math.sin(n) - Math.sin(h)) / k; z += (Math.cos(h) - Math.cos(n)) / k; h = n; } else { x += Math.cos(h) * m; z += Math.sin(h) * m; }
    }
    s -= L;
    if (s <= 0) break;
  }
  return { x, z, h, turn };
}

// ---------------------------------------------------------------- trees they sit in
// where in each one stands: [x, y, z] in the tree's own metres, and how wide and tall it is
const FIRS = { 0: { at: [0, 23.72, 0], wide: 5.2, high: 24.3 }, 1: { at: [0, 14.74, 0], wide: 4, high: 15.3 } };
const SNAG_TOPS = [[0.27, 9.77, 0.06], [-0.33, 5.88, 0], [0.69, 8.11, 0.12]];
const SHAPE = { 0: FIRS[0], 1: FIRS[1], 2: { wide: 6.8, high: 14.1 }, 3: { wide: 1.2, high: 9.9 } };
function topOf(t) {
  const [x, y, z] = t.kind === DEAD ? SNAG_TOPS[t.look] : FIRS[t.kind].at, c = Math.cos(t.rot), s = Math.sin(t.rot), k = t.scale;
  return { x: t.x + (x * c + z * s) * k, y: t.y + y * k, z: t.z + (z * c - x * s) * k };
}

export class Eagles {
  /** people(): everyone, [{ id, x, y, z, mode }] · hour(): the time of day · sun: when it rises and sets · dark(), rough(): is it night, is the weather bad?
   *  fair(): 0..1, how good the air is for soaring · wind(): [x, z] m/s · standing(id): is that dead tree still up? */
  constructor({ island, net, people, hour = () => 12, dark = () => false, rough = () => false, fair = () => 1, wind = () => [0, 0], standing = () => true, rand = Math.random, clock = () => performance.now() }) {
    Object.assign(this, { island, net, people, hour, dark, rough, fair, wind, standing, rand, clock });
    this.homes = new Map();             // 'i,j' → that square's stretch of shore, or null
    this.flocks = new Map();            // 'i,j' → { home, birds } those about
    this.tracks = new Map();            // when joined: id → { kind, track }
    this.told = new Map(); this.tellAll = 0; this.toldAll = -1e9;
    this.pace = new Map();              // who → how they're moving
    this.t = 0; this.lookIn = 0; this.stepped = -1e9; this.seeking = null;
  }

  // ------------------------------------------------------------ their ground
  /** The stretch of shore in square (i, j), or null: { key, x, z, perches, beach, water, birds }. Always the same. */
  home(i, j) {
    const key = `${i},${j}`;
    if (!this.homes.has(key)) { const g = this.seek(i, j); let r; do r = g.next(); while (!r.done); this.homes.set(key, r.value); }
    return this.homes.get(key);
  }

  /** Can a fish be had here? Then the height of the water, else null. (Leaves the place in s.) */
  fishy(x, z, s = this.island.sample(x, z)) {
    const w = s.water;
    if (w.depth > 1.1 && !Number.isNaN(w.lake) && !(w.pool > 0) && !(w.white > 0.05)) return s.h + w.depth;
    return s.h < -1.1 && s.h > -45 && !(w.depth > 0) ? 0 : null;
  }

  /** Looks for it, a little at a time (it goes through some thousand trees). */
  * seek(i, j) {
    const isl = this.island, { hash } = isl;
    let at = null, best = 5;
    for (let n = 0; n < TRIES; n++) {
      const x = (i + hash(i, j, 700 + n)) * CELL, z = (j + hash(i, j, 720 + n)) * CELL, s = isl.sample(x, z);
      if (s.h < 2.5 || s.h > 190 || s.water.depth > -2) continue;
      let wet = 0;
      for (let a = 0; a < 12; a++) for (const r of [45, 85, 130]) if (this.fishy(x + Math.cos(a * 0.5236) * r, z + Math.sin(a * 0.5236) * r) !== null) wet++;
      if (wet > best && wet < 27) { best = wet; at = { x, z }; }                             // (at best with about as much water round it as land)
      yield;
    }
    if (!at) return null;
    const seen = new Map(), tree = (a, b) => { const k = `${a},${b}`; let t = seen.get(k); if (t === undefined) seen.set(k, (t = treeAt(isl, a, b))); return t; };
    /** Is the air clear from (x, y, z), along heading h (from m m on, to n), at y + rise(m)? */
    const clear = (x, y, z, h, n, rise) => {
      for (let m = 3; m <= n; m += 5) {
        const px = x + Math.cos(h) * m, pz = z + Math.sin(h) * m, py = y + rise(m), c = Math.floor(px / TREE_CELL), d = Math.floor(pz / TREE_CELL);
        if (isl.height(px, pz) > py - 0.8 && m > 8) return false;
        for (let a = c - 1; a <= c + 1; a++) for (let b = d - 1; b <= d + 1; b++) {
          const t = tree(a, b);
          if (!t) continue;
          const f = SHAPE[t.kind], over = t.y + f.high * t.scale + 0.4 - py, off = Math.hypot(t.x - x, t.z - z);
          if (over > 0 && off > 0.8 && Math.hypot(t.x - px, t.z - pz) < f.wide * t.scale * Math.min(1, over / (f.high * t.scale * 0.8)) + 1.1) return false;
        }
      }
      return true;
    };
    /** Which ways one can come to a perch and leave it again, straight on: headings. */
    const lines = (x, y, z, flat) => {
      const out = [];
      for (let k = 0; k < 16; k++) {
        const h = (k / 16) * TAU;
        if (clear(x, y, z, h, 55, (m) => (m < 7 ? 0.12 * m : 0.84 + 0.17 * (m - 7))) && clear(x, y, z, h + Math.PI, 55, flat ? (m) => 0.4 + 0.16 * m : (m) => (m < 14 ? -1.1 : 0.12 * (m - 14) - 1.1))) out.push(h);
      }
      return out;
    };

    // fishing water, and which ways one can come down to it
    const water = [];
    for (let n = 0; n < 90 && water.length < 14; n++) {
      const a = hash(i * 31 + n, j, 741) * TAU, r = 25 + 215 * Math.sqrt(hash(i, j * 31 + n, 742)), x = at.x + Math.cos(a) * r, z = at.z + Math.sin(a) * r, level = this.fishy(x, z);
      if (level === null || water.some((w) => Math.hypot(w.x - x, w.z - z) < 16)) continue;
      const ways = [];
      for (let k = 0; k < 12; k++) {
        const h = (k / 12) * TAU;
        if ([-10, -5, 4, 9, 13].every((m) => this.fishy(x + Math.cos(h) * m, z + Math.sin(h) * m) !== null) && clear(x, level, z, h, 60, (m) => 0.2 + 0.1 * m) && clear(x, level, z, h + Math.PI, 70, (m) => 0.2 + 0.1 * m)) ways.push(h);
      }
      if (ways.length) water.push({ x, y: level, z, ways });
      yield;
    }
    if (water.length < 3) return null;

    // trees to sit in: tall for where they stand, and near the water
    const found = [], c0 = Math.floor((at.x - ROAM) / TREE_CELL), d0 = Math.floor((at.z - ROAM) / TREE_CELL), wide = Math.ceil((2 * ROAM) / TREE_CELL);
    for (let a = c0; a <= c0 + wide; a++) {
      for (let b = d0; b <= d0 + wide; b++) {
        const t = tree(a, b);
        if (!t || t.kind === 2) continue;
        const p = topOf(t), off = Math.min(...water.map((w) => Math.hypot(w.x - p.x, w.z - p.z)));
        if (off > 130 || Math.hypot(t.x - at.x, t.z - at.z) > ROAM) continue;
        found.push({ ...p, id: t.kind === DEAD ? `${a},${b}` : null, low: t.kind === DEAD || t.kind === 1, good: p.y - 0.13 * off + (t.kind === DEAD ? 24 : 0) + 3 * hash(a, b, 743) });
      }
      yield;
    }
    found.sort((a, b) => b.good - a.good);
    const perches = [];
    for (let n = 0; n < found.length && n < 70 && perches.length < 7; n++) {
      const p = found[n];
      if (perches.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 14) || (p.id && perches.filter((q) => q.id).length >= 3)) continue;
      const ways = lines(p.x, p.y, p.z, false);
      if (ways.length) perches.push({ x: p.x, y: p.y, z: p.z, id: p.id, low: p.low, flat: false, ways });
      yield;
    }
    if (perches.filter((p) => !p.id).length < 2) return null;

    // and level places at the top of the beach
    const beach = [];
    for (let n = 0; n < 70 && beach.length < 3; n++) {
      const x = at.x + (hash(i, j, 760 + n) - 0.5) * 260, z = at.z + (hash(i, j, 840 + n) - 0.5) * 260, s = isl.sample(x, z), y = s.h;
      if (y < 0.7 || y > 2.3 || s.water.depth > -1 || s.e > 60) continue;
      if (Math.abs(isl.height(x + 2.5, z) - isl.height(x - 2.5, z)) > 0.6 || Math.abs(isl.height(x, z + 2.5) - isl.height(x, z - 2.5)) > 0.6 || beach.some((q) => Math.hypot(q.x - x, q.z - z) < 25)) continue;
      const ways = lines(x, y, z, true);
      if (ways.length) beach.push({ x, y, z, id: null, low: true, flat: true, ways });
      yield;
    }
    const birds = [{ kind: 'adult', size: 0.97 }, { kind: 'adult', size: 1.05 }];                        // (she is the bigger one)
    if (hash(i, j, 750) < 0.45) birds.push({ kind: 'young', size: 1 });
    return { key: `${i},${j}`, ...at, perches, beach, water, birds };
  }

  /** Every stretch within r m of (x, z), nearest first: [{ home, at, d }]. */
  homesNear(x, z, r) {
    const out = [];
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
      const home = this.home(i, j), d = home ? Math.hypot(home.x - x, home.z - z) : Infinity;
      if (d <= r) out.push({ home, at: home, d });
    }
    return out.sort((a, b) => a.d - b.d);
  }

  // ------------------------------------------------------------ as time goes
  /** While joined or alone, a few times a second (main.js). deciding: are we the ones who move them? */
  update(dt, day, deciding) {
    if (deciding && this.clock() - this.stepped > 250) for (let n = Math.ceil(dt / 0.1), k = n; k > 0; k--) this.step(dt / n, false);       // the host's tab is in the background
  }

  /** Host, or alone: dt s of their lives. */
  step(dt, drawn = true) {
    if (drawn) this.stepped = this.clock();
    if (dt <= 0) return;
    this.t += dt;
    const all = this.people();
    this.near = all.filter((p) => p.mode !== 'fly' && p.mode !== 'cave');
    for (const p of this.near) {
      const w = this.pace.get(p.id), k = 1 - Math.exp(-dt * 5);
      if (!w || Math.hypot(p.x - w.x, p.z - w.z) > 60 * dt + 2) { this.pace.set(p.id, { x: p.x, z: p.z, vx: 0, vz: 0, v: 0 }); continue; }
      w.vx += ((p.x - w.x) / dt - w.vx) * k; w.vz += ((p.z - w.z) / dt - w.vz) * k; w.x = p.x; w.z = p.z; w.v = Math.hypot(w.vx, w.vz);
    }
    this.gather(all, dt);
    this.bad = this.rough(); this.night = this.dark();
    for (const f of this.flocks.values()) for (const d of f.birds) this.live(d, f, dt);
  }

  /** Hours have gone by at once (everyone slept): they're wherever that finds them. */
  passed() { this.flocks.clear(); this.lookIn = 0; }

  /** Those near enough to someone come to be, and those too far off cease. */
  gather(all, dt) {
    if (this.seeking) {                                                          // a square being looked over: a little each time
      const until = performance.now() + 1.2, S = this.seeking;
      let r;
      do r = S.g.next(); while (!r.done && performance.now() < until);
      if (r.done) { this.homes.set(S.key, r.value); this.seeking = null; }
    }
    if ((this.lookIn -= dt) > 0) return;
    this.lookIn = 0.25;
    for (const p of all) for (let i = Math.floor((p.x - WAKE) / CELL); i <= Math.floor((p.x + WAKE) / CELL); i++) for (let j = Math.floor((p.z - WAKE) / CELL); j <= Math.floor((p.z + WAKE) / CELL); j++) {
      const key = `${i},${j}`;
      if (this.flocks.has(key)) continue;
      if (!this.homes.has(key)) { this.seeking ??= { key, g: this.seek(i, j) }; continue; }
      const home = this.homes.get(key);
      if (home && Math.hypot(home.x - p.x, home.z - p.z) < WAKE) this.wake(home);
    }
    for (const [key, f] of this.flocks) if (!all.some((p) => Math.hypot(f.home.x - p.x, f.home.z - p.z) < SLEEP)) this.flocks.delete(key);
  }

  any(a, b) { return a + (b - a) * this.rand(); }

  wake(home) {
    const f = { home, birds: [] }, night = this.dark(), up = !night && !this.rough();
    this.flocks.set(home.key, f);
    home.birds.forEach((b, n) => {
      const d = { id: `${home.key}:${n}`, ...b, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, bank: 0, v: 0, slope: 0, act: ACT.perch, since: 0, fish: 0, hunger: this.any(0.2, 0.9), worry: 0, said: -1e9, perch: null, goal: null, leg: null, ring: null };
      f.birds.push(d);
      const q = this.free(f, d).filter((p) => !p.flat && (!night || !p.low));
      if (up && this.rand() < 0.4) {
        const c = this.thermal(f, 1), a = this.any(0, TAU), y = c.floor + this.any(8, 60);
        d.x = c.x + Math.cos(a) * c.r; d.z = c.z + Math.sin(a) * c.r; d.y = y;
        this.circle(d, { ...c, a, until: this.any(15, 60) });
      } else this.sit(d, q[Math.floor(this.rand() * q.length)] ?? home.perches[0], this.any(4, 45));
    });
  }

  /** Perches nobody has, nor is on the way to. */
  free(f, d) { return f.home.perches.concat(f.home.beach).filter((p) => (!p.id || this.standing(p.id)) && !f.birds.some((o) => o !== d && (o.perch === p || o.goal?.perch === p))); }

  /** Put on a perch, as if it had been there all along. */
  sit(d, p, rest) {
    const h = p.ways[Math.floor(this.rand() * p.ways.length)];
    Object.assign(d, { perch: p, foot: { x: p.x, y: p.y, z: p.z }, yaw: yawOf(h), act: ACT.perch, since: this.any(0, 10), left: this.any(4, 12), rest, v: 0, slope: 0, pitch: 0, bank: 0, goal: null, leg: null, ring: null });
    this.stand(d);
  }
  stand(d) { d.x = d.foot.x; d.z = d.foot.z; d.y = d.foot.y + SOLE * d.size; }

  // ------------------------------------------------------------ one of them
  live(d, f, dt) {
    d.since += dt;
    d.hunger = Math.min(d.hunger + dt / 200, 1);
    const was = d.yaw;
    if (STANDS.has(d.act)) { this.nerves(d, dt); this.sitting(d, f, dt); }
    else if (d.act === ACT.takeoff) this.moving(d, 'takeoff', (over) => this.fly(d, f, LEAVES, over));
    else if (d.act === ACT.land) this.moving(d, 'land', () => this.landed(d, f));
    else if (d.act === ACT.strike) {
      if (d.since >= SNATCH && d.lucky !== null) { if (d.lucky) { d.fish = 1; d.hunger = 0; } d.lucky = null; }
      this.moving(d, 'strike', (over) => this.struck(d, f, over));
    } else if (d.ring) this.soaring(d, f, dt);
    else if (d.leg) this.flying(d, f, dt);
    // leaning into its turns, and with the way it climbs (the clips that move by themselves have their own)
    const free = d.act === ACT.flap || d.act === ACT.soar, k = 1 - Math.exp(-dt * 3.2);
    d.bank += ((free ? clamp(Math.atan((d.v * turnTo(d.yaw - was)) / dt / 9.8), -0.8, 0.8) : 0) - d.bank) * k * (free ? 1 : 1.8);
    d.pitch += ((free ? Math.atan(d.slope) * 0.75 : 0) - d.pitch) * k * (free ? 1 : 1.8);
  }

  /** In one of the clips that move by themselves. */
  moving(d, name, then) {
    const at = d.foot, over = d.since - LONG[name], [a, u] = PATHS[name](Math.min(d.since, LONG[name]), d.goal?.perch?.flat);
    d.x = at.x - Math.sin(d.yaw) * a; d.z = at.z - Math.cos(d.yaw) * a; d.y = at.y + u * (name === 'strike' ? 1 : d.size);
    if (over >= 0) then?.(over);
  }
  start(d, act, since = 0) { d.act = act; d.since = since; }

  // ------------------------------------------------------------ sitting
  /** What it makes of people near it. */
  nerves(d, dt) {
    let fear = 0;
    for (const p of this.near) {
      const w = this.pace.get(p.id), m = Math.hypot(p.x - d.x, p.z - d.z, p.y - 1 - d.y), v = w?.v ?? 0;
      if (m > 80) continue;
      const motor = (p.mode === 'atv' || p.mode === 'boat') && v > 1, on = v < 3.6 ? REACH.still + (REACH.walk - REACH.still) * clamp((v - 0.3) / 3.3) : REACH.walk + (REACH.run - REACH.walk) * clamp((v - 3.6) / 2);
      const r = (motor ? REACH.engine : on) * (d.perch?.flat ? GROUND : d.y - p.y < 10 ? LOWER : 1);
      if (m < r) fear = Math.max(fear, m < r * 0.45 ? 9 : 0.45 + 1.1 * (1 - m / r));
      else if (m < r * 1.7 && v > 0.4 && d.act === ACT.perch && this.t - d.said > 60 && this.rand() < dt * 0.25) this.say(d);
    }
    d.worry = clamp(d.worry + (fear ? fear : -0.25) * dt, 0, 1);
  }

  say(d) { d.said = this.t; d.left = CALL; this.start(d, ACT.call); }

  /** Something loud at (x, z): those sitting within `reach` m of it go. */
  startle(x, z, reach) {
    for (const f of this.flocks.values()) for (const d of f.birds) if (STANDS.has(d.act) && Math.hypot(d.x - x, d.z - z) < reach) d.worry = 1.5;       // (over the mark, or it would have eased below it before it counts)
  }

  sitting(d, f, dt) {
    if (d.act === ACT.walk) {                                                    // along the beach
      const x = d.foot.x - Math.sin(d.yaw) * WALKS * dt, z = d.foot.z - Math.cos(d.yaw) * WALKS * dt, s = this.island.sample(x, z);
      if (s.h > 0.5 && s.h < 2.6 && s.water.depth < -0.3) { d.foot = { x, y: s.h, z }; } else d.left = 0;
    }
    this.stand(d);
    if (d.act === ACT.eat) { d.fish = Math.max(1 - Math.floor(d.since / 2) / 20, 0.05); }
    d.rest -= dt; d.left -= dt;
    if (d.worry >= 1 || (d.perch.id && !this.standing(d.perch.id))) { d.rest = 5; if (this.leave(d, f, true)) { d.worry = 0.3; return; } d.worry = 0.8; }
    if (d.left > 0) return;
    if (d.act === ACT.eat) d.fish = 0;
    if (d.act !== ACT.perch) { d.left = this.any(4, 13); this.start(d, ACT.perch); return; }
    if (d.fish) { d.left = MEAL; d.rest = Math.max(d.rest, MEAL + 12); this.start(d, ACT.eat); return; }
    const late = this.night || this.bad, low = d.perch.low;
    if (d.rest <= 0 && (!late || low)) { if (this.leave(d, f, false)) return; d.rest = 8; }
    if (d.perch.flat && this.rand() < 0.55) { d.left = this.any(1, 5) * 0.9; this.start(d, ACT.walk); return; }
    const r = this.rand();
    if (!late && r < 0.16 && this.t - d.said > 45) this.say(d);
    else if (!this.night && r < 0.5) { d.left = PREEN; this.start(d, ACT.preen); } else d.left = this.any(5, 14);
  }

  // ------------------------------------------------------------ where to next
  /** Off its perch, if there's somewhere to go. fled: because it was made to. */
  leave(d, f, fled) {
    const o = PATHS.takeoff(TAKEOFF), from = { x: d.foot.x - Math.sin(d.yaw) * o[0], y: d.foot.y + o[1] * d.size, z: d.foot.z - Math.cos(d.yaw) * o[0], h: heading(d.yaw), v: LEAVES.v, slope: LEAVES.slope };
    const goal = this.choose(d, f, from, fled);
    if (!goal) return false;
    d.goal = goal; d.perch = null; d.ring = null;
    this.start(d, ACT.takeoff);
    return true;
  }

  /** Something to do from `from` that can be flown to: { perch | spot | ring, leg }, or null. */
  choose(d, f, from, fled = false) {
    const late = this.night || this.bad, r = this.rand(), want = [];
    if (fled || d.fish || late) want.push('perch', 'soar');
    else {
      const fish = d.hunger > 0.35 ? 1.5 * d.hunger : 0, soar = 0.55 * this.fair(), sum = fish + soar + 0.5, k = r * sum;
      want.push(...(k < fish ? ['fish', 'soar', 'perch'] : k < fish + soar ? ['soar', 'perch', 'fish'] : ['perch', 'soar']));
    }
    for (const w of want) { const g = w === 'perch' ? this.toPerch(d, f, from, fled, late) : w === 'fish' ? this.toFish(d, f, from) : this.toSoar(d, f, from); if (g) return g; }
    return null;
  }

  /** m to the nearest person. */
  off(x, z) { let m = Infinity; for (const p of this.near ?? []) m = Math.min(m, Math.hypot(p.x - x, p.z - z)); return m; }

  toPerch(d, f, from, fled, late) {
    const list = this.free(f, d).filter((p) => p !== d.perch && !(late && (p.low || p.flat)) && !(d.fish && p.flat && this.rand() < 0.5)).map((p) => {
      const m = this.off(p.x, p.z), shy = p.flat ? 45 : p.low ? 28 : fled ? 25 : 0;
      return { p, m, w: m < shy ? -1 : this.rand() + (p.id ? 0.35 : 0) + (m > 25 && m < 130 ? 0.3 : 0) - (p.flat ? 0.25 : 0) + (fled ? Math.min(m, 120) / 90 : 0) };         // (rather where they can be seen from, if anywhere)
    }).filter((q) => q.w >= 0).sort((a, b) => b.w - a.w);
    for (const { p } of list.slice(0, 4)) {
      const E = ALIGHTS[p.flat ? 1 : 0], [wx, wz] = this.wind(), ends = p.ways.map((h) => ({ x: p.x + Math.cos(h) * E.a, y: p.y + E.u * d.size, z: p.z + Math.sin(h) * E.a, h, v: E.v, slope: E.slope, cost: 2.5 * (Math.cos(h) * wx + Math.sin(h) * wz) }));      // into the wind, for choice
      const leg = this.plan(from, ends);
      if (leg) return { perch: p, leg };
    }
    return null;
  }

  toFish(d, f, from) {
    const list = f.home.water.map((s) => { const m = this.off(s.x, s.z); return { s, w: m < 32 ? -1 : this.rand() + (m < 160 ? 0.6 : 0) }; }).filter((q) => q.w >= 0).sort((a, b) => b.w - a.w);
    for (const { s } of list.slice(0, 5)) {
      const leg = this.plan(from, s.ways.map((h) => ({ x: s.x + Math.cos(h) * STOOPS.a, y: s.y + STOOPS.u, z: s.z + Math.sin(h) * STOOPS.a, h, v: STOOPS.v, slope: STOOPS.slope })));
      if (leg) return { spot: s, leg };
    }
    return null;
  }

  /** Somewhere to go round and round: { x, z, r, dir }. */
  thermal(f, dir = this.rand() < 0.5 ? 1 : -1) {
    const H = f.home, w = H.water[Math.floor(this.rand() * H.water.length)], k = this.any(0.1, 0.7), r = this.any(31, 46);
    let x = H.x + (w.x - H.x) * k, z = H.z + (w.z - H.z) * k, n = null, m = 330;                 // over the shore, and for choice where someone will see it
    for (const p of this.near ?? []) { const q = Math.hypot(p.x - x, p.z - z); if (q < m) { m = q; n = p; } }
    if (n && m > 35) { const pull = Math.min(this.any(0.35, 0.85), 200 / m); x += (n.x - x) * pull; z += (n.z - z) * pull; }
    return { x, z, r, dir, floor: this.floorOf(x, z, r) };
  }
  /** How high one must be to go round there. */
  floorOf(x, z, r) { let y = this.need(x, z, 1e3); for (let k = 0; k < 10; k++) y = Math.max(y, this.need(x + Math.cos(k * 0.628) * r, z + Math.sin(k * 0.628) * r, 1e3)); return y + 5; }

  toSoar(d, f, from) {
    for (let n = 0; n < 3; n++) {
      const c = this.thermal(f), { floor } = c, ends = [];
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * TAU, x = c.x + Math.cos(a) * c.r, z = c.z + Math.sin(a) * c.r, far = Math.hypot(x - from.x, z - from.z) + 30;
        ends.push({ x, z, a, h: a + (c.dir * Math.PI) / 2, v: CRUISE - 0.5, slope: 0.05, y: clamp(floor + 5, from.y - 0.2 * far, Math.max(from.y + 0.2 * far, floor)) });
      }
      const leg = this.plan(from, ends);
      if (leg) return { ring: { ...c, a: leg.end.a, until: this.any(35, 100) }, leg };
    }
    return null;
  }

  // ------------------------------------------------------------ a flight
  /** The height one must keep at (x, z), m along being the distance from the nearer end. */
  need(x, z, m) {
    const s = this.island.sample(x, z), top = Math.max(s.h, s.water.depth > 0 ? s.h + s.water.depth : 0, 0);
    return top + Math.min(s.e > 14 && s.h > 2.3 ? TREES : OPEN, 0.5 + 0.36 * m);
  }

  /** The best flight from `from` to one of `ends`, or null if none will do: { from, end, parts, L, ys, dy, gap }. Each: { x, y, z, h, v, slope }. */
  plan(from, ends) {
    const all = [];
    for (const end of ends) for (const c of curves(from, end, RADIUS).slice(0, 2)) if (c.L < 900) all.push({ ...c, end, cost: c.L + (end.cost ?? 0) + 6 * Math.max(Math.abs(end.y - from.y) / 0.25 - c.L, 0) });
    all.sort((a, b) => a.cost - b.cost);
    for (const c of all.slice(0, 7)) { const leg = this.heights(from, c); if (leg) return leg; }
    return null;
  }

  heights(from, { parts, L, end }) {
    const n = Math.max(Math.ceil(L / 7), 3), gap = L / n, ys = new Array(n + 1), low = new Array(n + 1);
    for (let i = 0; i <= n; i++) {
      const u = i / n, v = 1 - u, p = along(from, parts, i * gap);
      const bend = Math.min(L, 60);                                              // how far its slope at either end carries
      low[i] = this.need(p.x, p.z, Math.min(i, n - i) * gap);
      ys[i] = Math.max(low[i], from.y * (v * v * (1 + 2 * u)) + end.y * (u * u * (1 + 2 * v)) + bend * (from.slope * u * v * v - end.slope * u * u * v));
    }
    if (low[0] > from.y + 0.1 || low[n] > end.y + 1.2) return null;
    ys[0] = from.y; ys[n] = end.y;
    for (let i = 1; i <= n; i++) ys[i] = Math.max(ys[i], ys[i - 1] - STEEP * gap);
    for (let i = n - 1; i >= 0; i--) ys[i] = Math.max(ys[i], ys[i + 1] - STEEP * gap);
    if (ys[0] > from.y + 0.6 || ys[n] > end.y + 0.6) return null;               // too much to climb, or to come down, in so short a way
    ys[0] = from.y; ys[n] = end.y;
    for (let pass = 0; pass < 6; pass++) for (let i = 1, was = ys[0]; i < n; i++) { const y = ys[i]; ys[i] = Math.max((was + 2 * y + ys[i + 1]) / 4, low[i] - 1.5); was = y; }
    const dy = ys.map((y, i) => (i === 0 ? from.slope : i === n ? end.slope : (ys[i + 1] - ys[i - 1]) / (2 * gap)));
    return { from, end, parts, L, ys, dy, gap, s: 0 };
  }

  /** Its height and slope s m along. */
  level(l, s) {
    const i = Math.min(Math.floor(s / l.gap), l.ys.length - 2), u = s / l.gap - i, v = 1 - u, g = l.gap;
    const a = l.ys[i], b = l.ys[i + 1], p = l.dy[i] * g, q = l.dy[i + 1] * g;
    return [a * v * v * (1 + 2 * u) + b * u * u * (1 + 2 * v) + p * u * v * v - q * u * u * v, (6 * u * v * (b - a) + p * v * (v - 2 * u) + q * u * (u - 2 * v)) / g];
  }

  /** On its way, having left the ground, the water or its circling. */
  fly(d, f, end, over = 0) { d.v = end.v; d.leg = d.goal.leg; d.beats = 0; d.wing = 0; this.start(d, ACT.flap); if (over > 0) this.flying(d, f, over); }

  flying(d, f, dt) {
    const l = d.leg, left = l.L - l.s, brake = Math.sqrt(l.end.v ** 2 + 2 * 2.1 * left), go = clamp(CRUISE - 9 * d.slope, 9.5, 17);
    d.v = Math.min(d.v + clamp(go - d.v, -2 * dt, 2.4 * dt), brake);
    l.s += d.v * dt;
    if (l.s >= l.L) { this.arrive(d, f, (l.s - l.L) / Math.max(l.end.v, 1)); return; }
    const p = along(l.from, l.parts, l.s);
    [d.y, d.slope] = this.level(l, l.s);
    d.x = p.x; d.z = p.z; d.yaw = yawOf(p.h);
    // beating its wings to climb or gain speed; gliding down, and as it slows; on the level, first the one and then the other
    d.beats += dt; d.wing += dt;
    const glide = d.v >= brake - 0.01 || d.slope < -0.07 ? true : d.slope > 0.03 || d.v < 11 ? false : d.beats % 5.2 > 3;
    if (glide !== (d.act === ACT.soar) && d.wing > 0.9) { d.wing = 0; this.start(d, glide ? ACT.soar : ACT.flap); }
  }

  /** There: on to what it came for. */
  arrive(d, f, over) {
    const g = d.goal, e = d.leg.end;
    d.leg = null; d.x = e.x; d.y = e.y; d.z = e.z; d.yaw = yawOf(e.h); d.slope = e.slope; d.v = e.v;
    if (g.ring) { this.circle(d, g.ring); return; }
    if (g.perch) {
      if ((g.perch.id && !this.standing(g.perch.id)) || this.off(g.perch.x, g.perch.z) < (g.perch.flat ? 22 : g.perch.low ? 10 : 0)) { this.onward(d, f, e); return; }       // someone is there now
      d.foot = { x: g.perch.x, y: g.perch.y, z: g.perch.z }; this.start(d, ACT.land, over); this.moving(d, 'land');
    } else {
      if (this.off(g.spot.x, g.spot.z) < 14) { this.onward(d, f, e); return; }
      d.foot = { x: g.spot.x, y: g.spot.y, z: g.spot.z }; d.lucky = this.rand() < 0.62; this.start(d, ACT.strike, over); this.moving(d, 'strike');
    }
  }

  landed(d, f) {
    const p = d.goal.perch;
    d.perch = p; d.goal = null; d.v = 0; d.slope = 0; d.worry = 0;
    d.rest = this.any(35, 110); d.left = d.fish ? 1.5 : this.any(3, 7);
    this.start(d, ACT.perch); this.stand(d);
    if (!d.fish && !this.night && this.rand() < 0.4 && f.birds.some((o) => o !== d && STANDS.has(o.act))) this.say(d);          // to its mate
  }

  struck(d, f, over) {
    const e = STRUCK, at = { x: d.x, y: d.y, z: d.z, h: heading(d.yaw), v: e.v, slope: e.slope };
    d.hunger = d.fish ? 0 : 0.7;
    this.onward(d, f, at, over);
  }

  /** In the air at `at`, and nothing to do yet. */
  onward(d, f, at, over) {
    const goal = this.choose(d, f, at) ?? this.away(d, at);
    d.goal = goal; this.fly(d, f, at, over);
  }

  /** Nothing would do: straight on and up, to try again from there. */
  away(d, at) {
    let best = null;
    for (const L of [6, 25, 60]) for (const dir of [1, -1]) for (const r of [22, 30, 45]) {          // round over whatever is lowest there
      const x1 = at.x + Math.cos(at.h) * L, z1 = at.z + Math.sin(at.h) * L, a = at.h - (dir * Math.PI) / 2, x = x1 - Math.cos(a) * r, z = z1 - Math.sin(a) * r, floor = this.floorOf(x, z, r);
      if (!best || floor < best.ring.floor) best = { L, x1, z1, ring: { x, z, r, dir, a, until: 12, floor } };
    }
    const { L, x1, z1, ring } = best, end = { x: x1, z: z1, h: at.h, v: CRUISE, slope: 0.1, y: Math.max(at.y + 0.13 * L, this.need(x1, z1, L) + 2) };
    const n = 6, ys = Array.from({ length: n + 1 }, (_, i) => at.y + (end.y - at.y) * smooth(0, 1, i / n));
    return { ring, leg: { from: at, end, parts: [[0, L]], L, ys, dy: ys.map((_, i) => (i === 0 ? at.slope : i === n ? end.slope : ((ys[i + 1] - ys[i - 1]) * n) / (2 * L))), gap: L / n, s: 0 } };
  }

  // ------------------------------------------------------------ circling
  circle(d, ring) { d.ring = ring; d.leg = null; d.goal = null; d.perch = null; d.v = CRUISE - 0.5; d.top = ring.floor + this.any(14, 75); d.lift = 0; d.yaw = yawOf(ring.a + (ring.dir * Math.PI) / 2); this.start(d, ACT.soar, this.any(0, 6)); }

  soaring(d, f, dt) {
    const c = d.ring, [wx, wz] = this.wind();
    if (d.y > c.floor + 6 && !c.held) { c.x += wx * 0.05 * dt; c.z += wz * 0.05 * dt; }
    c.a += (c.dir * d.v * dt) / c.r;
    const x = c.x + Math.cos(c.a) * c.r, z = c.z + Math.sin(c.a) * c.r, ahead = c.a + c.dir * 0.7, land = this.need(x, z, 1e3), floor = Math.max(land, this.need(c.x + Math.cos(ahead) * c.r, c.z + Math.sin(ahead) * c.r, 1e3)) + 4;
    c.held = floor > c.floor + 4;                                                // the wind carries it along, but not over higher ground
    c.until -= dt;
    const done = c.until <= 0 || this.bad || this.night, want = d.y < floor ? 2.4 + 0.25 * (floor - d.y) : done && d.y > floor + 14 ? -1.9 : d.y < d.top && !done ? 1.0 : 0;
    d.lift += (want - d.lift) * (1 - Math.exp(-dt * 0.8));
    d.y += Math.max(d.lift * dt, Math.min(this.need(x, z, 6) - d.y, 8 * dt)); d.slope = d.lift / d.v; d.x = x; d.z = z; d.yaw = yawOf(c.a + (c.dir * Math.PI) / 2);
    if (d.act !== ACT.soar && d.since > 3) this.start(d, ACT.soar); else if (d.act === ACT.soar && want > 2 && d.since > 1) this.start(d, ACT.flap);
    if (!done || (c.wait = (c.wait ?? 0) - dt) > 0) return;
    c.wait = 0.8;                                                                // each second or so: is there a way down from here?
    const at = { x, y: d.y, z, h: c.a + (c.dir * Math.PI) / 2, v: d.v, slope: d.slope }, goal = this.choose(d, f, at);
    if (goal && !(goal.ring && c.until > -40)) { d.ring = null; d.goal = goal; this.fly(d, f, at); }
  }

  // ------------------------------------------------------------ where they are, for drawing
  /** Everyone about: [{ id, kind, size, x, y, z, yaw, pitch, bank, act, since, fish }]. joined: as told by the host, at time t. */
  where(joined, t) {
    const out = [];
    if (!joined) for (const f of this.flocks.values()) out.push(...f.birds);
    else for (const [id, d] of this.tracks) { const s = moment(d.track, t); if (s) out.push({ id, kind: d.kind, size: d.size, ...s }); }
    return out;
  }

  // ------------------------------------------------------------ telling friends (net.js)
  /** Those who have changed since they were last told of; once a second, all of them, and a 1 first, so that any others are gone. */
  tell() {
    const r = (v) => Math.round(v * 100) / 100, now = this.clock(), all = (this.tellAll = (this.tellAll + 1) % 15) === 1 || now - this.toldAll > 1000, out = [all ? 1 : 0];
    if (all) { this.told.clear(); this.toldAll = now; this.tellAll = 1; }
    for (const f of this.flocks.values()) for (const d of f.birds) {
      const s = [d.id, KINDS.indexOf(d.kind), d.size, r(d.x), r(d.y), r(d.z), r(d.yaw), r(d.pitch), r(d.bank), d.act, r(d.fish)], is = s.join();
      if (this.told.get(d.id) === is) continue;
      this.told.set(d.id, is); s.push(r(d.since)); out.push(s);
    }
    return out.length > 1 || all ? out : undefined;
  }

  hear(t, that) {
    if (!Array.isArray(that)) return;
    const [all, ...list] = that, here = new Set();
    for (const m of list) {
      if (!Array.isArray(m)) continue;
      const [id, kind, size, x, y, z, yaw, pitch, bank, act, fish, since] = m;
      if (typeof id !== 'string' || !KINDS[kind] || !ACTS[act] || ![size, x, y, z, yaw, pitch, bank, fish, since].every(Number.isFinite)) continue;
      here.add(id);
      let d = this.tracks.get(id);
      if (!d) this.tracks.set(id, (d = { kind: KINDS[kind], size: clamp(size, 0.8, 1.2), track: [] }));
      const k = d.track, last = k.at(-1);
      if (last && t <= last.t) continue;
      if (last && Math.hypot(x - last.x, y - last.y, z - last.z) > 45) k.length = 0;                               // put somewhere else: not to be seen flying there
      else if (last && t - last.t > 0.2 && STANDS.has(last.act)) k.push({ ...last, t: t - 1 / 15, since: last.since + t - 1 / 15 - last.t });          // it sat where it was until now
      k.push({ t, x, y, z, yaw, pitch, bank, act, fish: clamp(fish), since });
      if (k.length > 40) k.splice(0, k.length - 40);
    }
    if (all) for (const id of this.tracks.keys()) if (!here.has(id)) this.tracks.delete(id);
  }

  // ------------------------------------------------------------ as one of the parts the host decides about (main.js)
  answer() {}                           // nobody can ask anything of them
  apply() {}
  save() { return null; }               // their ground is the seed's, and what they're at is soon over
  load() {}
  snapshot() { return null; }           // where they are comes 15 times a second anyway
  restore() { this.flocks.clear(); this.tracks.clear(); this.told.clear(); this.pace.clear(); }
}

/** A track at time t. What it was at, and for how long, goes by when it really began. */
export function moment(track, t) {
  if (!track.length) return null;
  let i = track.length - 1;
  while (i > 0 && track[i - 1].t > t) i--;
  const b = track[i], a = track[i - 1];
  if (!a || t >= b.t) return { ...b, since: b.since + Math.max(t - b.t, 0) };
  if (t <= a.t) return a;
  const k = (t - a.t) / (b.t - a.t), mix = (n) => a[n] + (b[n] - a[n]) * k, begun = b.t - b.since, next = a.act === b.act || t >= begun;
  return { x: mix('x'), y: mix('y'), z: mix('z'), pitch: mix('pitch'), bank: mix('bank'), yaw: a.yaw + turnTo(b.yaw - a.yaw) * k, act: next ? b.act : a.act, since: next ? Math.max(t - begun, 0) : a.since + t - a.t, fish: next ? b.fish : a.fish };
}
