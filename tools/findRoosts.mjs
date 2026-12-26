// Finds where an owl could sit out the day in the firs as modeled: on a bough close in to the trunk, with air for all of it to stand in. Prints them, the best
// first, for ROOSTS in src/game/owls.js. Run it again if the firs are made anew:
//   node tools/findRoosts.mjs
import { bits, from_, lerp, load, meets, r2, sub, trisOf } from './treeRays.mjs';

const TALL = 0.5, SIDE = 0.12;           // m: how tall it sits, and half as wide
for (const file of ['fir_a', 'fir_b']) {
  const M = load(file), F = M[`${file}_foliage`], tris = trisOf(M[`${file}_bark`], F), all = [];
  for (let c = 0; c + 8 <= F.P.length; c += 8) {                                     // each bough a card, its twig down the middle (findLimbs.mjs)
    const mid = [0, 1, 2, 3].map((s) => lerp(F.P[c + s * 2], F.P[c + s * 2 + 1], 0.5)), side = sub(F.P[c + 1], F.P[c]);
    if (Math.abs(side[1]) / Math.hypot(...side) > 0.34) continue;
    for (let u = 0.05; u < 0.4; u += 0.03) {
      const i = Math.min(Math.floor(u * 3), 2), w = u * 3 - i, p = lerp(mid[i], mid[i + 1], w), d = sub(mid[i + 1], mid[i]), off = Math.hypot(p[0], p[2]);
      if (p[1] < 3.5 || p[1] > 15 || Math.abs(d[1]) / Math.hypot(d[0], d[2]) > 0.6 || off < 0.3 || off > 2.6) continue;
      const up = [[0, 0], [SIDE, 0], [-SIDE, 0], [0, SIDE], [0, -SIDE]].filter(([x, z]) => !meets(tris, [p[0] + x, p[1] + 0.03, p[2] + z], [0, 1, 0], 0, TALL)).length;
      if (up < 3) continue;
      let round = 0;
      for (let a = 0; a < 12; a++) for (const h of [0.15, 0.35]) if (!meets(tris, [p[0], p[1] + h, p[2]], [Math.cos(a * 0.5236), 0, Math.sin(a * 0.5236)], 0, 0.2)) round++;
      if (round < 18) continue;
      const seen = from_(tris, [p[0], p[1] + 0.2, p[2]]), way = Math.atan2(d[2], d[0]);
      let out = 0;                                                                    // how clear it is straight out along the bough
      for (const da of [-0.35, 0, 0.35]) for (const e of [-0.1, -0.25]) if (!meets(tris, [p[0], p[1] + 0.3, p[2]], [Math.cos(way + da), e, Math.sin(way + da)], 0, 7)) out++;
      all.push({ p: p.map(r2), way: r2(way), sway: r2(F.C[c + i * 2][0] * (1 - w) + F.C[c + i * 2 + 2][0] * w), phase: r2(F.C[c][2]), room: up + round, out, seen: bits(seen & 4095), below: bits(seen >> 12) });
    }
  }
  console.log(`${file}: ${all.length}`);
  for (const q of all.sort((a, b) => b.out - a.out || b.room - a.room)) console.log(' ', JSON.stringify(q));
}
