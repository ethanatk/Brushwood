// Checks the boat on a river without the game: down the default island's biggest one, through all its rapids to the sea, and back up.
//   node tools/checkRapids.mjs
import assert from 'node:assert/strict';
import { createIsland } from '../src/world/island.js';
import { ROCK } from '../src/world/rapids.js';
import { FALL, SEG } from '../src/world/rivers.js';
import { Float } from '../src/game/boat.js';
import { sea } from '../src/game/drive.js';

const run = (f, s, input, dt = 1 / 60, each = () => {}) => { for (let t = 0; t < s; t += dt) { f.step(dt, input); each(f); } return f; };
const mph = (v) => `${(v * 2.237).toFixed(0)} mph`;
const isl = createIsland(1701);
isl.useWater(isl.planWater());

// down the biggest river from under its falls to the sea, through every rapid, and all the way back up; then the same with nobody steering well.
// It never turns to nonsense, goes up on the land, or sticks for good, and the river helps it down and holds it back going up
const wild = {};
{
  const S = isl.waterPlan.segs, R = isl.waterPlan.rocks, size = new Map();
  for (let o = 0; o < S.length; o += SEG) { const r = S[o + 10]; size.set(r, (size.get(r) ?? 0) + S[o + 3] * S[o + 3] * Math.hypot(S[o + 4] - S[o], S[o + 5] - S[o + 1])); }
  const main = [...size].sort((a, b) => b[1] - a[1])[0][0], way = [];
  for (let o = 0; o < S.length; o += SEG) {
    if (S[o + 10] !== main) continue;
    if (S[o + 11] >= 0) { way.length = 0; continue; }                                                    // a fall: from below it
    const dx = S[o + 4] - S[o], dz = S[o + 5] - S[o + 1], l = Math.hypot(dx, dz) || 1, off = -0.3 * S[o + 3] * S[o + 14];      // the way open between the boulders
    way.push([S[o] - (dz / l) * off, S[o + 1] + (dx / l) * off]);
  }
  const near = (x, z) => { const out = []; for (let k = 0; k < R.length; k += ROCK) if (Math.abs(R[k] - x) < 12 && Math.abs(R[k + 1] - z) < 12) out.push(k); return out; };
  const boulders = { at: null, list: [], update(p) { if (!this.at || Math.hypot(p.x - this.at[0], p.z - this.at[1]) > 5) { this.at = [p.x, p.z]; this.list = near(p.x, p.z); } },
    push(p, r, over = -Infinity) { let hit = false; for (const k of this.list) { const dx = p.x - R[k], dz = p.z - R[k + 1], d = Math.hypot(dx, dz), w = R[k + 2] + r, top = isl.sample(R[k], R[k + 1]).water.river + R[k + 3]; if (d >= w || top < over) continue; p.x = R[k] + (dx / d) * w; p.z = R[k + 1] + (dz / d) * w; hit = true; } return hit; } };
  let clock = 0; sea.time = () => clock;
  /** Along `path` from one end to the other, throttle go(q): how long it took. */
  const steer = (path, go, wander = 0) => {
    const [a, b] = path, q = new Float(isl, { x: a[0], z: a[1], yaw: Math.atan2(-(b[0] - a[0]), -(b[1] - a[1])) }, boulders);
    let i = 1, t = 0, tip = 0, knocks = 0, best = 0, since = 0, fast = 0;
    for (; i < path.length && t < 2400; t += 1 / 30) {
      let n = Math.max(i - 2, 0); for (let k = n; k < Math.min(i + 10, path.length); k++) if (Math.hypot(path[k][0] - q.x, path[k][1] - q.z) < Math.hypot(path[n][0] - q.x, path[n][1] - q.z)) n = k;
      i = Math.max(i, n + 2);                                                                              // looking a little way ahead
      if (i >= path.length) break;
      const [x, z] = path[i], off = Math.atan2(-(x - q.x), -(z - q.z)) - q.yaw, turn = -Math.atan2(Math.sin(off), Math.cos(off)) + wander * Math.sin(t * 0.9);
      if (i > best) { best = i; since = t; }
      const stuck = t - since > 6 && (t - since) % 9 < 3;                                                     // against a rock or on the bottom: astern a moment, as anyone would
      q.step(1 / 30, { go: stuck ? -1 : go, turn: Math.max(-1, Math.min(1, turn * 2)) }); clock += 1 / 30;
      assert([q.x, q.y, q.z, q.yaw, q.pitch, q.roll].every(Number.isFinite));
      assert(isl.height(q.x, q.z) < q.on.y + 0.5 && q.y > q.on.y - 0.3 && q.y < q.on.y + 1.5, `up on the land at ${q.x.toFixed(0)}, ${q.z.toFixed(0)}: ${q.y} ${q.on.y}`);
      tip = Math.max(tip, Math.abs(q.pitch), Math.abs(q.roll)); fast = Math.max(fast, Math.hypot(...q.v)); if (q.bump > 1) knocks++; q.bump = 0;
    }
    assert(i >= path.length, `stuck at ${q.x.toFixed(0)}, ${q.z.toFixed(0)}, ${best} of ${path.length}`);
    return { t, tip, knocks, fast };
  };
  let long = 0; for (let i = 1; i < way.length; i++) long += Math.hypot(way[i][0] - way[i - 1][0], way[i][1] - way[i - 1][1]);
  const path = way.slice(6), back = [...path].reverse();
  Object.assign(wild, { long, down: steer(path, 1), up: steer(back, 1), drift: steer(path, 0.25), badly: steer(path, 0.8, 1.6) });
  assert(long > 2000 && wild.down.t < wild.up.t * 0.75 && wild.down.tip > 0.08 && wild.down.tip < 0.6, JSON.stringify(wild));
  // left alone in fast water it's carried off, about as fast as it runs
  const [x, z] = path[4], idle = new Float(isl, { x, z, yaw: 1 }); run(idle, 20, {}, 1 / 30); assert(Math.hypot(idle.x - x, idle.z - z) > 15);
  // at a waterfall's lip the water draws out too thin for its keel: it runs aground there, and doesn't go over, and can back away
  const F = isl.waterPlan.falls; let f0 = 0; for (let k = 0; k < F.length; k += FALL) if (F[k + 6] > F[f0 + 6] && F[k + 2] - F[k + 5] > 8) f0 = k;
  const ux = F[f0 + 14], uz = F[f0 + 15], over = new Float(isl, { x: F[f0] - ux * 7, z: F[f0 + 1] - uz * 7, yaw: Math.atan2(-ux, -uz) });
  run(over, 12, { go: 1 }); const brink = (over.x - F[f0]) * ux + (over.z - F[f0 + 1]) * uz;
  assert(over.aground && Math.abs(over.y - F[f0 + 2]) < 0.5, `over the falls: ${over.y}`);
  run(over, 15, { go: -1 }); const away = brink - (over.x - F[f0]) * ux - (over.z - F[f0 + 1]) * uz; assert(away > 4, `held on the lip: ${away}`);
  // and it can't be driven back up it
  const under = new Float(isl, { x: F[f0 + 3] + ux * 9, z: F[f0 + 4] + uz * 9, yaw: Math.atan2(ux, uz) }); run(under, 15, { go: 1 }); assert(under.y < F[f0 + 13] + 2, `up the falls: ${under.y}`);
  sea.time = () => 0;
}
console.log(`Its biggest river, ${(wild.long / 1000).toFixed(1)} km below the falls: down it flat out in ${(wild.down.t / 60).toFixed(1)} min (${mph(wild.down.fast)}, ${wild.down.knocks} knocks), back up in ${(wild.up.t / 60).toFixed(1)}; drifting down ${(wild.drift.t / 60).toFixed(1)}; steered badly ${(wild.badly.t / 60).toFixed(1)}, with ${wild.badly.knocks} knocks.`);
