// Places worth starting from, found on the generated island (so they suit any seed).
import * as THREE from 'three';
import { FALL, SEG } from './world/rivers.js';
import { CELL, turn } from './world/caveSites.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

export function findViewpoints(isl, caves = null) {
  const S = (x, z) => isl.sample(x, z);
  const rays = [];
  for (let a = 0; a < 360; a += 3) {
    const dx = Math.cos((a * Math.PI) / 180), dz = Math.sin((a * Math.PI) / 180);
    for (let r = 1200; r < 6000; r += 8) {
      if (S(dx * r, dz * r).e < 0) { rays.push({ dx, dz, shore: r }); break; }
    }
  }
  const views = {};

  // summit: the highest point on a coarse grid
  let top = { h: -1 };
  for (let z = -4500; z <= 4500; z += 40) for (let x = -4500; x <= 4500; x += 40) {
    const h = isl.height(x, z);
    if (h > top.h) top = { x, z, h };
  }
  for (let k = 0; k < 3; k++) {                        // climb to the very top
    let best = top;
    for (let dz = -20; dz <= 20; dz += 4) for (let dx = -20; dx <= 20; dx += 4) {
      const h = isl.height(top.x + dx, top.z + dz);
      if (h > best.h) best = { x: top.x + dx, z: top.z + dz, h };
    }
    top = best;
  }

  // cliff top: high ground just in from a cliffed shore
  let cliff = null;
  for (const r of rays) {
    for (const back of [25, 45, 70]) {
      const x = r.dx * (r.shore - back), z = r.dz * (r.shore - back), s = S(x, z);
      if (s.cliffy > 0.6 && s.h > 18 && s.h < 120 && (!cliff || s.h > cliff.h)) cliff = { x, z, h: s.h, r };
    }
  }
  if (cliff) {
    const { r } = cliff, side = 1;
    views['Cliff top'] = {
      pos: V(cliff.x, cliff.h + 1.7, cliff.z),
      look: V(r.dx * (r.shore + 500) - r.dz * 420 * side, cliff.h * 0.4, r.dz * (r.shore + 500) + r.dx * 420 * side),
      mode: 'walk',
    };
  }

  // beach: low, sandy, at the water's edge
  let beach = null;
  for (const r of rays) {
    const x = r.dx * (r.shore - 14), z = r.dz * (r.shore - 14), s = S(x, z);
    if (s.cliffy < 0.12 && s.h > 1 && s.h < 3.5) {
      const score = -Math.abs(s.h - 2) + (beach ? 0 : 1);
      if (!beach || score > beach.score) beach = { x, z, h: s.h, r, score };
    }
  }
  if (beach) {
    const { r } = beach;
    views['Beach'] = { pos: V(beach.x, beach.h + 1.7, beach.z), look: V(r.dx * (r.shore + 300) + r.dz * 500, 1, r.dz * (r.shore + 300) - r.dx * 500), mode: 'walk' };
  }

  // forest: deep in the trees, looking up toward the summit
  let wood = null;
  for (let k = 0; k < 4000 && !wood; k++) {
    const a = k * 2.399, rad = 700 + (k % 60) * 30;
    const x = Math.cos(a) * rad, z = Math.sin(a) * rad, s = S(x, z);
    if (s.forest > 0.85 && s.h > 20 && s.h < 180 && s.e > 250) {
      const e = 3, h = s.h, gx = isl.height(x + e, z) - h, gz = isl.height(x, z + e) - h;     // (sample reuses one object)
      if (Math.abs(gx) + Math.abs(gz) < 0.9) wood = { x, z, h };
    }
  }
  if (wood) views['Forest'] = { pos: V(wood.x, wood.h + 1.7, wood.z), look: V(top.x, top.h * 0.8, top.z), mode: 'walk', clearing: true };

  // valley: a level meadow, low among the mountains, with nothing between it and the summit
  const meadows = [];
  for (let a = 0; a < 6.28; a += 0.05) for (let d = 800; d <= 2200; d += 70) {
    const x = top.x + Math.cos(a) * d, z = top.z + Math.sin(a) * d, s = S(x, z);
    if (s.e < 200 || s.h < 8 || s.forest > 0.2 || s.cliffy > 0.3 || s.water.depth > -1) continue;   // open, dry
    const h = s.h, score = s.m * 200 - h;                                      // (sample reuses one object)
    if (Math.abs(isl.height(x + 3, z) - h) + Math.abs(isl.height(x, z + 3) - h) > 1.5) continue;
    meadows.push({ x, z, h, score });
  }
  meadows.sort((a, b) => b.score - a.score);
  /** Does the land leave the line from eye height at (x, z) to the top of `peak` free? Near the eye it must
   *  stay well under it, so that the view is not all foreground. */
  const sees = (x, z, peak) => {
    const y = isl.height(x, z) + 1.7, D = Math.hypot(peak.x - x, peak.z - z);
    for (let d = 6; d < D * 0.96; d += d < 150 ? 12 : 30) {
      const q = d / D;
      if (isl.height(x + (peak.x - x) * q, z + (peak.z - z) * q) > y + (peak.h - y) * q * (d < 250 ? 0.5 : 1)) return false;
    }
    return true;
  };
  let vale = meadows.find((m) => sees(m.x, m.z, top)), peak = top;
  if (!vale) {                                        // none: the mountain that stands highest over any of them
    let best = 0;
    for (const m of meadows.slice(0, 40)) for (let a = 0; a < 6.28; a += 0.2) for (let d = 500; d <= 1500; d += 100) {
      const p = { x: m.x + Math.cos(a) * d, z: m.z + Math.sin(a) * d };
      p.h = isl.height(p.x, p.z);
      const rise = (p.h - m.h) / d;
      if (rise > best && sees(m.x, m.z, p)) { best = rise; vale = m; peak = p; }
    }
  }
  if (vale) views['Mountain valley'] = { pos: V(vale.x, vale.h + 1.7, vale.z), look: V(peak.x, peak.h, peak.z), mode: 'walk', clearing: true, tilt: 0.5, sees: (x, z) => sees(x, z, peak) };

  // summit: a few metres down from the very top, looking out over the island toward the sea
  {
    let best = null;
    for (let a = 0; a < 6.28; a += 0.2) {
      const ax = Math.cos(a), az = Math.sin(a);
      // open view: the ground falls away along this bearing
      let open = 0;
      for (let d = 60; d <= 1500; d += 60) open += top.h - isl.height(top.x + ax * d, top.z + az * d);
      if (!best || open > best.open) best = { ax, az, open };
    }
    const sx = top.x + best.ax * 12, sz = top.z + best.az * 12;
    const sh = isl.height(sx, sz);
    views['Summit'] = { pos: V(sx, sh + 1.8, sz), look: V(top.x + best.ax * 2500, sh - 260, top.z + best.az * 2500), mode: 'walk' };
  }
  // river: on the bank of a good-sized river away from the sea, looking across and a little downstream
  const toward = (x, z, score) => {           // the bearing (of 24) along which `score` is least, 15 m out
    let best = null;
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2, v = score(S(x + Math.cos(a) * 15, z + Math.sin(a) * 15));
      if (!best || v < best.v) best = { a, v };
    }
    return best.a;
  };
  // the planned channels (rivers.js): the widest calm lowland stretch, and a spot on its bank
  const plan = isl.waterPlan;
  /** A spot on the bank of the widest stretch that suits: wants(segs, o). out: m from the water. */
  const bankOf = (wants, out) => {
    const G = plan.segs, cands = [];
    for (let o = 0; o < G.length; o += SEG) {
      const len = Math.hypot(G[o + 4] - G[o], G[o + 5] - G[o + 1]);
      if (G[o + 11] < 0 && len >= 0.5 && wants(G, o)) cands.push({ o, hw: G[o + 3], len });
    }
    cands.sort((a, b) => b.hw - a.hw);
    // an open bank if there is one, since brush hides the water; else one among the trees
    for (const woods of [0.2, 0.6]) for (const { o, hw, len } of cands.slice(0, 400)) {
      const mx = (G[o] + G[o + 4]) / 2, mz = (G[o + 1] + G[o + 5]) / 2;
      const nx = -(G[o + 5] - G[o + 1]) / len, nz = (G[o + 4] - G[o]) / len;
      for (const side of [1, -1]) {
        const x = mx + nx * side * (hw + out), z = mz + nz * side * (hw + out), s = S(x, z), w = s.water;
        if (w.depth > -0.4 || !Number.isNaN(w.lake) || s.forest > woods) continue;
        const h = s.h, gx = isl.height(x + 2, z) - h, gz = isl.height(x, z + 2) - h;     // (sample reuses one object)
        if (Math.abs(gx) + Math.abs(gz) > 0.8) continue;
        return { x, z, h };
      }
    }
    return null;
  };
  const alongside = (name, river) => {
    if (!river) return;
    const a = toward(river.x, river.z, (s) => s.water.near);
    const f = S(river.x + Math.cos(a) * 10, river.z + Math.sin(a) * 10).water;
    const down = Math.cos(a) * f.fz - Math.sin(a) * f.fx > 0 ? 1 : -1;      // turn toward downstream
    const b = a - down * 0.6;
    views[name] = { pos: V(river.x, river.h + 1.7, river.z), look: V(river.x + Math.cos(b) * 60, river.h - 2, river.z + Math.sin(b) * 60), mode: 'walk' };
  };
  if (plan) {
    alongside('River', bankOf((G, o) => G[o + 2] > 1.4 && G[o + 2] < 120 && G[o + 9] < 1.1, 3.5));
    // rapids: beside the widest white water
    alongside('Rapids', bankOf((G, o) => G[o + 2] > 1.4 && G[o + 16] > 0.7, 3));
  }

  // waterfall: the tallest fall that lands in a pool and can be seen whole from beside the stream below it
  if (plan && plan.falls.length) {
    const F = plan.falls;
    const tall = [];
    for (let f = 0; f < F.length; f += FALL) if (F[f + 11] > 0) tall.push(f);
    tall.sort((a, b) => (F[b + 2] - F[b + 5]) - (F[a + 2] - F[a + 5]) || a - b);
    for (const f of tall) {
      const px = F[f + 9], pz = F[f + 10], R = F[f + 11], foot = F[f + 5];
      const ox = px - F[f + 3], oz = pz - F[f + 4], ol = Math.hypot(ox, oz) || 1;
      const out = Math.atan2(oz / ol, ox / ol);
      // far enough off to see all of it (about its own height away), on dry level ground, nothing between
      const drop = F[f + 2] - foot, mid = (F[f + 2] + foot) / 2, mx = (F[f] + F[f + 3]) / 2, mz = (F[f + 1] + F[f + 4]) / 2;
      const clear = (x, z, y) => {
        for (let k = 1; k < 12; k++) {
          const q = k / 12, gx = x + (mx - x) * q, gz = z + (mz - z) * q;
          if (isl.height(gx, gz) > y + (mid - y) * q - 1) return false;
        }
        return true;
      };
      let spot = null;
      for (const r of [0.9, 1.1, 0.7, 1.4, 0.5].map((k) => Math.max(R + 12, drop * k))) {
        for (const da of [0.5, -0.5, 0.8, -0.8, 0.25, -0.25, 1.1, -1.1]) {
          const a = out + da, x = px + Math.cos(a) * r, z = pz + Math.sin(a) * r, s = S(x, z);
          if (s.water.depth > -0.4 || s.h > foot + 10) continue;
          const h = s.h, g = Math.abs(isl.height(x + 2, z) - h) + Math.abs(isl.height(x, z + 2) - h);
          if (g > 1.4 || !clear(x, z, h + 1.7)) continue;
          spot = { x, z, h };
          break;
        }
        if (spot) break;
      }
      if (spot) {
        views['Waterfall'] = { pos: V(spot.x, spot.h + 1.7, spot.z), look: V(mx, mid, mz), mode: 'walk' };
        break;
      }
    }
  }

  // lake: on a shore, looking out over the water: an open shore, close to the water, if there is one
  let lake = null;
  for (const [woods, dry] of [[0.15, -1.6], [1, -3]]) for (let k = 0; k < 20000 && !lake; k++) {
    const a = k * 2.399, rad = 400 + (k % 200) * 18;
    const x = Math.cos(a) * rad, z = Math.sin(a) * rad, s = S(x, z), w = s.water;
    if (Number.isNaN(w.lake) || w.depth > -0.6 || w.depth < dry || s.forest > woods || S(x + 40, z).water.depth < 2 && S(x - 40, z).water.depth < 2 && S(x, z + 40).water.depth < 2 && S(x, z - 40).water.depth < 2) continue;
    lake = { x, z, h: S(x, z).h };
  }
  if (lake) {
    const a = toward(lake.x, lake.z, (s) => -s.water.depth);
    views['Lake'] = { pos: V(lake.x, lake.h + 1.7, lake.z), look: V(lake.x + Math.cos(a) * 200, lake.h - 4, lake.z + Math.sin(a) * 200), mode: 'walk' };
  }

  if (caves) underground(caves, views);

  views['Aerial'] = { pos: V(-2600, 950, 4800), look: V(top.x * 0.5, 120, top.z * 0.5), mode: 'fly' };
  return views;
}

/** A cave's mouth, a great hall, and by a cave's lake. */
function underground(caves, views) {
  const at = (L, u, y, v) => V(L.ox + u * L.cos + v * L.sin, L.oy + y, L.oz - u * L.sin + v * L.cos);
  const holds = (c, name) => c.pieces.some((e) => e.kit.name === name), first = (...names) => caves.all.find((c) => names.some((n) => holds(c, n)));
  const c = first('lake1') ?? first('great0') ?? caves.all[0];
  if (!c) return;
  const out = at(c.lay, -13, 0, 1.5);
  out.y = caves.ground.height(out.x, out.z) + 1.7;
  views['Cave mouth'] = { pos: out, look: at(c.lay, 0, 1.6, 0), mode: 'walk' };
  /** Somewhere dry to stand in a piece, as far from its middle as can be. */
  const stand = (c, e) => {
    const L = c.lay, m = [0, 0], { cells } = e.kit;
    for (const [i, , k] of cells) { const [a, b] = turn(e.rot, i, k); m[0] += (a * CELL) / cells.length; m[1] += (b * CELL) / cells.length; }
    const mid = at(L, e.x + m[0], e.y, e.z + m[1]), R = (Math.max(...cells.map((q) => q[0])) + 1) * CELL * 0.6;
    let best = null;
    for (let r = R; r > 0 && !best; r -= 0.5) for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2, x = mid.x + Math.cos(a) * r, z = mid.z + Math.sin(a) * r, f = caves.floor(x, z, mid.y + 1);
      if (f === null || Math.abs(f - mid.y) > 0.6 || !caves.inside(x, f + 1, z) || caves.nearest(x, f + 1.6, z, 1).d < 1) continue;
      const w = caves.water(x, z);
      if (w === null || f > w + 0.05) { best = V(x, f + 1.7, z); break; }
    }
    return best && { pos: best, look: V(mid.x, mid.y + 1, mid.z), mode: 'walk' };
  };
  for (const [label, ...names] of [['Cave hall', 'great0', 'hall0', 'hall1'], ['Cave lake', 'lake1', 'lake0', 'deep0']]) {
    const n = names.find((q) => first(q)), k = n && first(n), v = k && stand(k, k.pieces.find((e) => e.kit.name === n));
    if (v) views[label] = v;
  }
}
