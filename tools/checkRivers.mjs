// Looks for rivers that dead-end: water with no way on, over water, to the sea. Any number of seeds.
//   node tools/checkRivers.mjs [seeds: 1701 or 1-40 or 3,9,12] [places to list per seed] [cell size, m]
// Every spot near the planned water is sampled on a fine grid and the wet ones joined up with their
// neighbours; each body of water longer than SHORT, with a channel in it, that never meets the sea is told,
// with the dry gap (m) between it and the nearest other water: that is where it was cut off. (A pond that no
// stream runs in or out of may lie by itself.)
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';

const SHORT = 12;              // m: bodies of water smaller than this across are puddles

if (isMainThread) {
  const seeds = (process.argv[2] ?? '1701').split(',').flatMap((s) => { const [a, b] = s.split('-').map(Number); return b ? Array.from({ length: b - a + 1 }, (_, i) => a + i) : [a]; });
  const list = Number(process.argv[3] ?? 5), step = Number(process.argv[4] ?? 1.5);
  const todo = [...seeds], bad = [];
  let left = Math.min(Math.max(availableParallelism() - 1, 1), seeds.length), total = 0;
  for (let w = left; w > 0; w--) {
    const worker = new Worker(new URL(import.meta.url), { workerData: { step } });
    const next = () => {
      if (todo.length) { worker.postMessage(todo.shift()); return; }
      worker.terminate();
      if (--left) return;
      console.log(`${seeds.length} seeds, ${total} cut-off bodies of water${bad.length ? ` (seeds ${bad.sort((a, b) => a - b).join(', ')})` : ''}`);
      process.exit(total ? 1 : 0);
    };
    worker.on('error', (e) => { console.error(e); process.exit(1); });
    worker.on('message', (r) => {
      total += r.cut.length;
      if (r.cut.length) bad.push(r.seed);
      console.log(`seed ${r.seed}: ${r.bodies} bodies of water, ${r.cut.length} cut off from the sea`);
      for (const s of r.cut.slice(0, list)) console.log('   ', JSON.stringify(s, (k, v) => (typeof v === 'number' ? +v.toFixed(1) : v)));
      next();
    });
    next();
  }
} else {
  const { createIsland, HALF } = await import('../src/world/island.js');
  const { GRID, SEG, FALL } = await import('../src/world/rivers.js');
  const { step } = workerData, B = 32, size = B * step, T = Math.round(2 * HALF / size), W = T * B;
  parentPort.on('message', (seed) => {
    const isl = createIsland(seed), plan = isl.planWater();
    isl.useWater(plan);
    // the blocks of the grid that can have water
    const want = new Set();
    const add = (x, z, r) => { for (let j = Math.floor((z - r + HALF) / size); j <= Math.floor((z + r + HALF) / size); j++) for (let i = Math.floor((x - r + HALF) / size); i <= Math.floor((x + r + HALF) / size); i++) if (i >= 0 && j >= 0 && i < T && j < T) want.add(j * T + i); };
    for (let k = 0; k < plan.n ** 2; k++) if (!Number.isNaN(plan.lakeCell[k])) add(plan.x0 + (k % plan.n + 0.5) * GRID, plan.z0 + (((k / plan.n) | 0) + 0.5) * GRID, GRID);
    for (let o = 0; o < plan.segs.length; o += SEG) for (const q of [0, 4]) add(plan.segs[o + q], plan.segs[o + q + 1], plan.segs[o + q + 3] + 14);
    const wet = new Map(), channel = new Set();                                // cell → 1 water, 2 the sea
    const spot = (c) => [-HALF + (c % W + 0.5) * step, -HALF + (Math.floor(c / W) + 0.5) * step];
    for (const t of want) for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) {
      const c = (Math.floor(t / T) * B + j) * W + (t % T) * B + i, [x, z] = spot(c), s = isl.sample(x, z), w = s.water;
      if (s.h < 0) wet.set(c, 2); else if (w.depth > 0.03 || (w.fall && w.near < 1)) wet.set(c, 1);
      if (w.near < 0) channel.add(c);
    }
    const cellAt = (x, z) => Math.floor((z + HALF) / step) * W + Math.floor((x + HALF) / step);
    // a fall joins what is at its lip to what is where it lands
    const jump = new Map(), near = (x, z) => { const c = cellAt(x, z), out = []; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) if (wet.has(c + b * W + a)) out.push(c + b * W + a); return out; };
    for (let f = 0; f < plan.falls.length; f += FALL) {
      const F = plan.falls, a = near(F[f], F[f + 1]), b = near(F[f + 3], F[f + 4]);
      for (const p of a) for (const q of b) { if (!jump.has(p)) jump.set(p, []); if (!jump.has(q)) jump.set(q, []); jump.get(p).push(q); jump.get(q).push(p); }
    }
    const body = new Map(), bodies = [];
    for (const c0 of wet.keys()) {
      if (body.has(c0)) continue;
      const id = bodies.length, cells = [c0];
      let sea = false;
      body.set(c0, id);
      for (let n = 0; n < cells.length; n++) {
        const c = cells[n];
        if (wet.get(c) === 2) sea = true;
        for (const q of [c - 1, c + 1, c - W, c + W, c - W - 1, c - W + 1, c + W - 1, c + W + 1, ...(jump.get(c) ?? [])]) if (wet.has(q) && !body.has(q)) { body.set(q, id); cells.push(q); }
      }
      bodies.push({ cells, sea });
    }
    const cut = [];
    for (const [id, b] of bodies.entries()) {
      if (b.sea || !b.cells.some((c) => channel.has(c))) continue;
      let i0 = 1e9, i1 = -1, j0 = 1e9, j1 = -1;
      for (const c of b.cells) { const i = c % W, j = Math.floor(c / W); i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j); }
      const across = Math.hypot(i1 - i0 + 1, j1 - j0 + 1) * step;
      if (across < SHORT) continue;
      let gap = 1e9, at = b.cells[0];
      const R = Math.ceil(60 / step);
      for (const c of b.cells) {
        if (wet.has(c - 1) && wet.has(c + 1) && wet.has(c - W) && wet.has(c + W)) continue;
        for (let J = -R; J <= R; J++) for (let I = -R; I <= R; I++) {
          const d = I * I + J * J;
          if (d < gap && body.has(c + J * W + I) && body.get(c + J * W + I) !== id) { gap = d; at = c + Math.round(J / 2) * W + Math.round(I / 2); }
        }
      }
      // (and its lowest water, which is where it should have run on)
      let low = 1e9, end = null;
      for (const c of b.cells) { const [ex, ez] = spot(c), w = isl.sample(ex, ez).water, y = Math.min(Number.isNaN(w.lake) ? 1e9 : w.lake, Number.isNaN(w.river) || w.near > 0 ? 1e9 : w.river); if (y < low) { low = y; end = [ex, ez]; } }
      const [x, z] = spot(at), s = isl.sample(x, z);
      cut.push({ across, end, low, gap: gap < 1e9 ? Math.sqrt(gap) * step : null, x, z, h: s.h, lake: s.water.lake, river: s.water.river, near: s.water.near });
    }
    parentPort.postMessage({ seed, bodies: bodies.length, cut: cut.sort((a, b) => b.across - a.across) });
  });
}
