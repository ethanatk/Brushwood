// Who has come to the herring spawn (trial): the approved animals, standing in for the real thing so the crowd can be judged.
// Each is where the clock says, so there is nothing to tell friends; none of them mind anybody yet. Their real behavior comes after approval.
import { SPAN } from '../world/spawnBay.js';
import { ACT as GULL } from './gulls.js';
import { ACT as EAGLE } from './eagles.js';
import { ACT as RAVEN } from './ravens.js';
import { ACT as SEAL } from './seals.js';
import { ACT as LION } from './seaLions.js';
import { SIZES } from './humpbacks.js';
import { topOf } from './flight.js';
import { TREE_CELL, treeAt } from '../world/trees.js';

const TAU = Math.PI * 2;
/** A humpback's round (s): up through the herring, lying at the top, sinking away, gone. (`lunge` and how long it lasts: humpback.json.) */
const LUNGE = 18, REST = 14, SINK = 8, GONE = 16;
export const COME = { gulls: 640, eagles: 9, soaring: 5, lions: 10, seals: 8, ducks: 16, ravens: 4, whales: 2 };

export class HerringCrowd {
  /** spawn: HerringSpawn. lunge: the number of that movement among the whales'. */
  constructor({ island, spawn, lunge }) { Object.assign(this, { island, spawn, lunge }); this.plan = null; }
  h(k, s) { return this.island.hash(k, s, 1721); }

  /** Where the gulls are thickest. */
  get rafts() { return this.places.rafts; }

  /** Everyone's place, worked out once. */
  get places() {
    if (this.plan) return this.plan;
    const S = this.spawn, m = S.place.map, mid = { x: m.x0 + SPAN / 2, z: m.z0 + SPAN / 2 }, from = (q) => Math.hypot(q.x - mid.x, q.z - mid.z), I = this.island;
    const water = (n, apart, a, b, deep, salt) => S.spots(n, apart, (q) => (q.off > a && q.off < b && q.heavy > 0.45 && q.deep > deep && from(q) < 400 ? this.island.hash(q.x | 0, q.z | 0, 1722) : null), salt);
    const beach = (n, apart, salt) => { const out = []; for (let k = 0; k < 4000 && out.length < n; k++) { const x = m.x0 + this.h(k, salt) * SPAN, z = m.z0 + this.h(k, salt + 1) * SPAN, e = I.inland(x, z); if (e > 1.5 && e < 8 && S.near(x, z).heavy > 0.6 && from({ x, z }) < 400 && out.every((o) => Math.hypot(o.x - x, o.z - z) > apart)) out.push({ x, z, y: I.height(x, z) }); } return out; };
    const rafts = water(8, 55, 12, 60, 0.5, 11);                  // gulls sit on the milt in rafts, not evenly
    const gulls = Array.from({ length: COME.gulls }, (_, k) => {
      const r = rafts[k % rafts.length], what = this.h(k, 1), a = this.h(k, 2) * TAU, d = 16 * Math.sqrt(this.h(k, 3));
      return { id: `hg${k}`, kind: this.h(k, 4) < 0.24 ? 'young' : 'adult', size: 0.95 + 0.1 * this.h(k, 5), x: r.x + Math.cos(a) * d, z: r.z + Math.sin(a) * d, how: what < 0.40 ? 'float' : 'fly', off: this.h(k, 6) * 40, r: 7 + 17 * this.h(k, 7), up: 1 + 19 * this.h(k, 8) ** 1.7, way: this.h(k, 9) < 0.5 ? 1 : -1, v: 7.5 + 2.5 * this.h(k, 10) };
    });
    beach(Math.round(COME.gulls * 0.17), 1.1, 31).forEach((b, k) => Object.assign(gulls[k], b, { how: 'stand' }));
    for (const g of gulls) if (g.how === 'float') { g.bed = I.height(g.x, g.z); if (g.bed > -0.25) g.how = 'fly'; }
    // firs near the beach, the tallest of each stand
    const tops = [];
    for (let a = Math.floor((mid.x - 420) / TREE_CELL); a <= (mid.x + 420) / TREE_CELL; a++) for (let b = Math.floor((mid.z - 420) / TREE_CELL); b <= (mid.z + 420) / TREE_CELL; b++) {
      const e = I.inland((a + 0.5) * TREE_CELL, (b + 0.5) * TREE_CELL); if (e < 12 || e > 90) continue;
      const tree = treeAt(I, a, b); if (tree && tree.kind !== 2) tops.push({ ...topOf(tree), good: -e / 60 + tree.scale + this.h(a * 131 + b, 72) * 0.6 });
    }
    const perches = []; for (const p of tops.sort((a, b) => b.good - a.good)) if (perches.length < COME.eagles && perches.every((o) => Math.hypot(o.x - p.x, o.z - p.z) > 38)) perches.push(p);
    this.plan = {
      mid, rafts, gulls, perches, lions: water(COME.lions, 16, 60, 190, 2.4, 13), seals: water(COME.seals, 30, 20, 85, 1.2, 15), ducks: water(4, 70, 18, 60, 0.7, 17), ravens: beach(COME.ravens, 25, 41),
      whales: S.spots(COME.whales * 3, 60, (q) => (q.deep > 20.5 && I.inland(q.x, q.z) < -120 ? -from(q) : null), 19),
    };
    return this.plan;
  }

  /** Everybody at t s, for the views. K: { gull, eagle, raven, duck }, those birds' heights over what they stand on or float in. crowd: 0..1, how many have come. */
  at(t, crowd, K) {
    const P = this.places, some = (all) => all.slice(0, Math.round(all.length * crowd)), wheel = (g, act, r, up, v, t0 = 0) => {
      const a = g.way * ((t + t0) * v) / r + g.off, bob = Math.sin(t * 0.21 + g.off) * up * 0.15;
      return { x: g.x + Math.cos(a) * r, z: g.z + Math.sin(a) * r, y: up + 2 + bob, yaw: Math.atan2(Math.sin(a) * g.way, -Math.cos(a) * g.way), pitch: 0, bank: -g.way * Math.min(1.1 * v * v / (9.8 * r), 0.7), act };
    };
    const under = (g, i, SW, long = 34, stays = 19) => {          // up for a look and a breath, then down among the fish and up again somewhere near
      const u = t + i * 11.3, n = Math.floor(u / long), s = u - n * long, spot = (k) => ({ x: g.x + (this.h(i * 97 + (k % 40), 51) - 0.5) * 22, z: g.z + (this.h(i * 97 + (k % 40), 52) - 0.5) * 22 }), a = spot(n), b = spot(n + 1), yaw = Math.atan2(a.x - b.x, a.z - b.z);
      if (s < stays) return { ...a, y: 0, yaw, act: SW[0], since: s };
      const k = (s - stays) / (long - stays); return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, y: -2.2 * Math.sin(Math.PI * k) ** 0.6, yaw, act: SW[1], since: s - stays };
    };
    return {
      gulls: some(P.gulls).map((g) => {
        const same = { bed: g.bed, id: g.id, kind: g.kind, size: g.size, fish: 0, how: g.how };
        if (g.how === 'fly') return { ...same, ...wheel(g, Math.sin(t * 0.3 + g.off * 5) > 0.2 ? GULL.soar : GULL.flap, g.r, g.up, g.v), since: t % 1000 };
        const n = Math.floor((t + g.off) / 5), s = (t + g.off) % 5, k = this.h(Number(g.id.slice(2)) * 31 + (n % 50), 61);
        if (g.how === 'float') return { ...same, x: g.x + Math.sin(t * 0.05 + g.off) * 1.5, z: g.z + Math.cos(t * 0.04 + g.off) * 1.5, y: K.gull.AFLOAT * g.size, yaw: g.off + Math.sin(t * 0.07 + g.off) * 0.7, pitch: 0, bank: 0, act: k < 0.55 && s < 3 ? GULL.dip : GULL.float, since: s };
        return { ...same, x: g.x, z: g.z, y: g.y + K.gull.SOLE * g.size, yaw: g.off, pitch: 0, bank: 0, act: k < 0.5 && s < 4 ? GULL.peck : k > 0.9 && s < 4 ? GULL.call : GULL.perch, since: s };
      }),
      eagles: [
        ...some(P.perches).map((p, i) => ({ id: `he${i}`, kind: i % 3 === 2 ? 'young' : 'adult', size: 1, fish: 0, x: p.x, z: p.z, y: p.y + K.eagle.SOLE, yaw: Math.atan2(p.x - P.mid.x, p.z - P.mid.z) + (this.h(i, 71) - 0.5) * 1.2, pitch: 0, bank: 0, act: EAGLE.perch, since: t % 1000 })),
        ...some(Array.from({ length: COME.soaring }, (_, i) => i)).map((i) => ({ id: `hs${i}`, kind: i % 3 === 1 ? 'young' : 'adult', size: 1, fish: 0, ...wheel({ x: P.gulls[i * 7].x, z: P.gulls[i * 7].z, off: i * 1.9, way: i % 2 ? 1 : -1 }, (t * 0.1 + i) % 1 < 0.3 ? EAGLE.flap : EAGLE.soar, 34 + i * 7, 16 + i * 6, 12), since: t % 1000 })),
      ],
      lions: some(P.lions).map((g, i) => ({ id: `hl${i}`, kind: i % 4 === 0 ? 'bull' : 'cow', coat: ['tawny', 'buff', 'russet', 'blond'][i % 4], ...under(g, i, [LION.bob, LION.swim], 30, 15) })),
      seals: some(P.seals).map((g, i) => ({ id: `hp${i}`, kind: i % 3 ? 'cow' : 'bull', coat: ['silver', 'dark', 'tawny'][i % 3], ...under(g, i + 20, [SEAL.bob, SEAL.swim]) })),
      ducks: P.ducks.length ? some(Array.from({ length: COME.ducks }, (_, i) => i)).map((i) => { const g = P.ducks[i % P.ducks.length]; return { id: `hd${i}`, kind: i % 2 ? 'hen' : 'drake', size: 1, fish: 0, x: g.x + (this.h(i, 81) - 0.5) * 12 + Math.sin(t * 0.06 + i), z: g.z + (this.h(i, 82) - 0.5) * 12, yaw: this.h(i, 83) * TAU, pitch: 0, bank: 0, y: 0, since: t % 1000, golden: g === P.ducks[1] || g === P.ducks[3] }; }) : [],
      ravens: some(P.ravens).map((g, i) => ({ id: `hr${i}`, kind: 'adult', size: 1, fish: 0, x: g.x, z: g.z, y: g.y + K.raven.SOLE, yaw: i * 2, pitch: 0, bank: 0, act: (t + i * 3) % 9 < 5 ? RAVEN.peck : RAVEN.perch, since: (t + i * 3) % 9 })),
      whales: crowd < 0.4 ? [] : Array.from({ length: Math.min(COME.whales, P.whales.length) }, (_, i) => i).map((i) => {
        const long = LUNGE + REST + SINK + GONE, u = t + i * 31, n = Math.floor(u / long), s = u - n * long, g = P.whales[(n * COME.whales + i) % P.whales.length], yaw = this.h(n % 60, 90 + i) * TAU, size = SIZES[i * 3], on = 11 * size, whale = i * 3;
        if (s >= LUNGE + REST + SINK) return null;
        const at = s < LUNGE ? { act: this.lunge, at: s, x: g.x, z: g.z } : { x: g.x - Math.sin(yaw) * on, z: g.z - Math.cos(yaw) * on, ...(s < LUNGE + REST ? { act: 1, at: s - LUNGE } : { act: 11, at: s - LUNGE - REST }) };      // rest, sink (humpbacks.js)
        return { id: `hw${i}`, whale, size, y: at.act === 11 ? -0.8 * (at.at / SINK) * 6 : 0, tip: 0, yaw, ...at };
      }).filter(Boolean),
    };
  }
}
