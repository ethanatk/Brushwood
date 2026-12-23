// Looks for water that hangs in the air, on any number of seeds, using the game's own tiles.
//   node tools/checkWater.mjs [seeds: 1701 or 1-40 or 3,9,12] [places to list per seed] [cell size, m]
// A water edge hangs when a drawn water triangle ends (no water beyond) at a point standing well over the
// ground. Waterfall lips are left out: waterfalls.js takes over there. Also told: the faces that waterGrid.js
// had to add to close such an edge (over OVER tall); many or tall ones mean the water's plan went wrong there.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';

const OVER = 0.35;             // m over the ground at an open edge that counts as hanging
const N = 64;

if (isMainThread) {
  const seeds = (process.argv[2] ?? '1701').split(',').flatMap((s) => { const [a, b] = s.split('-').map(Number); return b ? Array.from({ length: b - a + 1 }, (_, i) => a + i) : [a]; });
  const list = Number(process.argv[3] ?? 3), step = Number(process.argv[4] ?? 1.5);
  const todo = [...seeds], bad = [];
  let shut = 0, tallest = 0;
  let left = Math.min(Math.max(availableParallelism() - 1, 1), seeds.length), total = 0;
  for (let w = left; w > 0; w--) {
    const worker = new Worker(new URL(import.meta.url), { workerData: { step } });
    const next = () => { if (todo.length) worker.postMessage(todo.shift()); else { worker.terminate(); if (!--left) done(); } };
    worker.on('error', (e) => { console.error(e); process.exit(1); });
    worker.on('message', (r) => {
      total += r.sites.length;
      if (r.sites.length) bad.push(r.seed);
      console.log(`seed ${r.seed}: ${r.tiles} tiles with water, ${r.edges} hanging edges at ${r.sites.length} places${r.sites.length ? `, worst ${r.sites[0].over.toFixed(1)} m` : ''}`);
      shut += r.shut.length; if (r.shut.length) { tallest = Math.max(tallest, r.shut[0].over); console.log(`    closed: ${r.faces} edges at ${r.shut.length} places`); for (const s of r.shut.slice(0, list)) console.log('    +', JSON.stringify(s, (k, v) => (typeof v === 'number' ? +v.toFixed(2) : v))); }
      for (const s of r.sites.slice(0, list)) console.log('   ', JSON.stringify(s, (k, v) => (typeof v === 'number' ? +v.toFixed(2) : v)));
      next();
    });
    next();
  }
  const done = () => { console.log(`${seeds.length} seeds, ${total} places with hanging water${bad.length ? ` (seeds ${bad.sort((a, b) => a - b).join(', ')})` : ''}; ${shut} places closed down to the ground, tallest ${tallest.toFixed(1)} m`); process.exit(total ? 1 : 0); };
} else {
  // the tile worker itself, given the little of a browser worker it needs
  let tile = null;
  globalThis.onmessage = null;
  globalThis.postMessage = (m) => { if (m.type === 'tile') tile = m; };
  await import('../src/world/tileWorker.js');
  const { createIsland, HALF } = await import('../src/world/island.js');
  const { GRID, SEG, FALL } = await import('../src/world/rivers.js');
  const { waterTriangles } = await import('../src/render/waterGrid.js');
  const { step } = workerData, size = step * N;
  parentPort.on('message', (seed) => {
    globalThis.onmessage({ data: { type: 'init', seed } });
    const isl = createIsland(seed), plan = isl.planWater();
    isl.useWater(plan);
    // the tiles that can have water
    const want = new Set(), T = Math.round(2 * HALF / size);
    const add = (x, z, r) => { for (let j = Math.floor((z - r + HALF) / size); j <= Math.floor((z + r + HALF) / size); j++) for (let i = Math.floor((x - r + HALF) / size); i <= Math.floor((x + r + HALF) / size); i++) if (i >= 0 && j >= 0 && i < T && j < T) want.add(j * T + i); };
    for (let k = 0; k < plan.n ** 2; k++) if (!Number.isNaN(plan.lakeCell[k])) add(plan.x0 + (k % plan.n + 0.5) * GRID, plan.z0 + (((k / plan.n) | 0) + 0.5) * GRID, GRID);
    for (let o = 0; o < plan.segs.length; o += SEG) for (const q of [0, 4]) add(plan.segs[o + q], plan.segs[o + q + 1], plan.segs[o + q + 3] + 12);
    const V = N + 1, found = [];
    let edges = 0, tiles = 0, faces = 0;
    const closed = [];
    for (const t of want) {
      const x0 = -HALF + (t % T) * size, z0 = -HALF + ((t / T) | 0) * size;
      globalThis.onmessage({ data: { type: 'tile', id: 0, x0, z0, size, n: N } });
      if (!tile.water) continue;
      tiles++;
      const { idx, extra, feet } = waterTriangles(N, step, tile.water, tile.heights), use = new Map(), E = V * V + extra.length;
      // a vertex's level, ground and lip; those past the grid's own are the lower water under a brink
      const grid = (v) => (v < V * V ? v : v < E ? extra[v - V * V] : feet[v - E][0]), at = (v) => (v < V * V ? tile.water.level[v] : v < E ? tile.water.low[grid(v)] : feet[v - E][1]);
      for (let t3 = 0; t3 < idx.length; t3 += 3) for (let q = 0; q < 3; q++) {
        const p = idx[t3 + q], r = idx[t3 + (q + 1) % 3], k = p < r ? p * 1e5 + r : r * 1e5 + p;
        use.set(k, (use.get(k) ?? 0) + 1);
        if (q === 0 && p < E && r >= E && idx[t3 + 2] >= E) {
          const s = idx[t3 + 2], tall = (at(p) - at(r) + at(idx[t3 + 5]) - at(s)) / 2 - 0.1, g = grid(p);
          if (tall > OVER) { faces++; closed.push([tall, x0 + (g % V) * step, z0 + ((g / V) | 0) * step, at(p), tile.heights[g]]); }
        }
      }
      for (const [k, n] of use) {
        if (n !== 1) continue;
        const va = Math.floor(k / 1e5), vb = k % 1e5, a = grid(va), b = grid(vb), ai = a % V, aj = (a / V) | 0, bi = b % V, bj = (b / V) | 0;
        if (a === b) continue;                                                     // (a closing face's side)
        if ((ai === bi && (ai === 0 || ai === N)) || (aj === bj && (aj === 0 || aj === N))) continue;       // goes on in the next tile
        if ((va < V * V && tile.water.lip[a] < 10) || (vb < V * V && tile.water.lip[b] < 10)) continue;
        const H = tile.heights, la = at(va), lb = at(vb), over = (la - Math.max(H[a], 0) + lb - Math.max(H[b], 0)) / 2;      // (or over the sea)
        if (over < OVER) continue;
        edges++;
        found.push([over, x0 + (ai + bi) / 2 * step, z0 + (aj + bj) / 2 * step, (la + lb) / 2, (H[a] + H[b]) / 2]);
      }
    }
    const sitesOf = (list) => {
    const sites = [];
    for (const [over, x, z, level, ground] of list.sort((a, b) => b[0] - a[0])) {
      if (sites.some((s) => Math.hypot(s.x - x, s.z - z) < 25)) continue;
      const w = { ...isl.sample(x, z).water };
      let fall = 1e9;
      for (let f = 0; f < plan.falls.length; f += FALL) fall = Math.min(fall, Math.hypot(plan.falls[f] - x, plan.falls[f + 1] - z), Math.hypot(plan.falls[f + 3] - x, plan.falls[f + 4] - z));
      sites.push({ over, x, z, level, ground, lake: w.lake, river: w.river, near: w.near, width: w.width, onFall: w.fall, fall });
    }
    return sites;
    };
    parentPort.postMessage({ seed, sites: sitesOf(found), shut: sitesOf(closed), edges, faces, tiles });
  });
}
