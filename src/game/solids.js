// What you can't walk or drive through: trunks (the living and the dead), stumps, boulders, campfires, tents
// and standing ATVs. Everything is round, seen from above, but for tents and ATVs, which are oblong; a boulder is as wide in each
// direction as its model is.
import { CUT, SNAGS, trunk } from '../world/trees.js';
import { RING } from './fires.js';

const BODY = 0.28;              // m: half a walker's width
const STEP = 0.45;              // m: anything lower than this is stepped over
const RIM = 0.3;                // m: how high a campfire's ring of stones (and what's in it) stands
const AROUND = 12;              // m gathered round the player at a time
const SIDES = 16;
const EYE = 1.7;                // m: where p is over the feet, in a cave

/** How far a model reaches in each of SIDES directions, above its foot, and how high it stands. */
export function outline(geometry) {
  const P = geometry.attributes.position, reach = new Array(SIDES).fill(0);
  let top = 0;
  for (let k = 0; k < P.count; k++) {
    const x = P.getX(k), y = P.getY(k), z = P.getZ(k);
    top = Math.max(top, y);
    if (y < 0.2) continue;                                  // what is sunk in the ground
    const s = Math.round(((Math.atan2(z, x) / (2 * Math.PI)) * SIDES + SIDES)) % SIDES;
    reach[s] = Math.max(reach[s], Math.hypot(x, z));
  }
  return { reach, top };
}

export class Solids {
  /** flora: trees and boulders as they arrive; snags: the dead trees' view; boulders: outline() of each;
   *  walls(): oblong things, [{ x, z, r, rot, hw, hl }] (half width, half length along rot; big: only in the way of what's wider than a walker) */
  constructor({ flora, snags, felling, fires, island, boulders, walls }) {
    Object.assign(this, { flora, snags, felling, fires, island, boulders, walls });
    this.near = []; this.at = { x: 1e9, z: 0 }; this.age = 0;
  }

  gather(x, z) {
    this.at = { x, z };
    const out = (this.near = []);
    const close = (px, pz) => Math.abs(px - x) < AROUND && Math.abs(pz - z) < AROUND;
    for (const s of this.flora.scatter.values()) {
      if (s === 'asked') continue;
      const T = s.trees, R = s.rocks;
      for (let t = 0; t < T.length; t += 6) if (close(T[t], T[t + 2])) out.push({ x: T[t], z: T[t + 2], r: trunk({ kind: T[t + 5], scale: T[t + 3] }) });
      for (let t = 0; t < R.length; t += 6) {
        if (!close(R[t], R[t + 2])) continue;
        const b = this.boulders[R[t + 5]], k = R[t + 3];
        if (R[t + 1] + b.top * k - this.island.height(R[t], R[t + 2]) > STEP) out.push({ x: R[t], z: R[t + 2], r: Math.max(...b.reach) * k, top: R[t + 1] + b.top * k, reach: b.reach, k, rot: R[t + 4] });
      }
    }
    for (const t of this.snags.around(x, z, AROUND)) {
      const down = this.felling.down.has(t.id);                       // a stump can be jumped over; a dead tree can't
      if (!down || CUT * t.scale > STEP) out.push({ x: t.x, z: t.z, r: SNAGS[t.look].radius * 1.05 * t.scale, top: down ? this.island.height(t.x, t.z) + CUT * t.scale : undefined });
    }
    for (const w of this.walls()) if (close(w.x, w.z)) out.push(w);
    for (const f of this.fires.all.values()) if (close(f.x, f.z)) out.push({ x: f.x, z: f.z, r: RING - 0.12, top: f.y + RIM, ...(f.cave && { cave: true, y: f.y }) });
  }

  /** How wide a thing is toward world direction (dx, dz). */
  wide(o, dx, dz) {
    if (!o.reach) return o.r;
    const s = (((Math.atan2(dz, dx) + o.rot) / (2 * Math.PI)) * SIDES + SIDES * 4) % SIDES, i = Math.floor(s), f = s - i;      // turned by rot about the vertical
    return (o.reach[i] * (1 - f) + o.reach[(i + 1) % SIDES] * f) * o.k;
  }

  /** Keep up with the player; dt in s. */
  update(p, dt) {
    this.age += dt;
    if (this.age > 0.5 || Math.hypot(p.x - this.at.x, p.z - this.at.z) > 5) { this.age = 0; this.gather(p.x, p.z); }
  }

  /** Out of an oblong by its nearest side, or round its corner. */
  wall(p, o, body) {
    const s = Math.sin(o.rot), c = Math.cos(o.rot), dx = p.x - o.x, dz = p.z - o.z;
    let a = dx * c - dz * s, b = dx * s + dz * c;
    const ea = Math.abs(a) - o.hw, eb = Math.abs(b) - o.hl;
    if (ea > 0 && eb > 0) {
      const d = Math.hypot(ea, eb);
      if (d >= body) return false;
      a = Math.sign(a) * (o.hw + (ea / d) * body); b = Math.sign(b) * (o.hl + (eb / d) * body);
    } else if (ea >= body || eb >= body) return false;
    else if (ea > eb) a = (Math.sign(a) || 1) * (o.hw + body);
    else b = (Math.sign(b) || 1) * (o.hl + body);
    p.x = o.x + a * c + b * s; p.z = o.z - a * s + b * c;
    return true;
  }

  /** Move p out of anything it is inside. True if it was. body: m, half its width, if it isn't someone walking. cave: are they in a cave,
   *  where only what else is in it is in the way? (What stands on the hill over it isn't, nor the other way round.)
   *  over: anything that doesn't reach this height is passed over (someone swimming over a sunken boulder, or jumping a stump). */
  push(p, body = BODY, over = -Infinity, cave = false) {
    let hit = false;
    for (let pass = 0; pass < 2; pass++) for (const o of this.near) {
      if (!!o.cave !== cave || (cave && Math.abs(p.y - EYE - o.y) > 2)) continue;
      const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz);
      if (d > o.r + body || o.top < over || (o.big && body === BODY)) continue;
      if (o.hl) { hit = this.wall(p, o, body) || hit; continue; }
      const r = this.wide(o, dx, dz) + body;
      if (d >= r) continue;
      hit = true;
      if (d < 1e-4) { p.x += r; continue; }
      p.x = o.x + (dx / d) * r; p.z = o.z + (dz / d) * r;
    }
    return hit;
  }
}
