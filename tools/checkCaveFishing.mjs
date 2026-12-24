// Fishes every pool and lake in the default island's caves, from its own banks, with the game's own footing and walls: can one
// cast into it, does something bite, can it be landed, and do the float and the fish keep out of the rock?
//   node tools/checkCaveFishing.mjs [seed]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { Angler, FURTHEST, NEAREST } from '../src/game/angler.js';
import { Caving } from '../src/game/caving.js';
import { fishingWater } from '../src/game/fishingWater.js';
import { FISH } from '../src/game/fish.js';
import { kitPlan, readKit } from '../src/world/caveKit.js';
import { caveWorld, planCaves, turn, CELL } from '../src/world/caveSites.js';
import { Caves } from '../src/world/caves.js';
import { Ground } from '../src/world/ground.js';
import { createIsland } from '../src/world/island.js';
import { FALL } from '../src/world/rivers.js';

const seed = +(process.argv[2] ?? 1701), raw = zlib.inflateSync(fs.readFileSync(new URL('../assets/models/caves.bin', import.meta.url))), kit = readKit(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
const isl = createIsland(seed); isl.useWater(isl.planWater());
const ground = new Ground(isl, FALL), caves = new Caves(kit, planCaves(caveWorld(isl, ground), kitPlan(kit)), ground), me = new Caving(ground); me.caves = caves;
const mine = Object.assign((x, z) => me.height(x, z), { water: (x, z) => me.water(x, z), rock: (x, y, z) => caves.solid(x, y, z) }), water = fishingWater(isl, mine);
const dice = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const DT = 1 / 40, kinds = {}, by = {}, waits = [];
let any = 0, landed = 0, none = 0, inRock = 0, checks = 0, lost = 0, knocked = 0;

for (const c of caves.all) for (const e of c.pieces) if (e.kit.water !== undefined) {
  const L = c.lay, level = L.oy + e.y + e.kit.water, banks = [], B = (by[e.kit.name] ??= { pools: 0, casts: 0, wet: 0, bit: 0, won: 0, fought: 0 });
  B.pools++;
  const cells = new Set(e.kit.cells.map(([i, , k]) => turn(e.rot, i, k).join()));
  for (const s of cells) { const [a, b] = s.split(',').map(Number); for (let i = -6; i < 6; i++) for (let k = -6; k < 6; k++) {
    const u = a * CELL + e.x + (i + 0.5) * (CELL / 8), v = b * CELL + e.z + (k + 0.5) * (CELL / 8), x = L.ox + u * L.cos + v * L.sin, z = L.oz - u * L.sin + v * L.cos, y = caves.floor(x, z, level + 1.2);
    if (y === null || y < level - 0.5 || !caves.inside(x, y, z) || caves.nearest(x, y + 1.6, z, 0.4).d < 0.4) continue;
    me.at(x, y, z);
    for (let q = 0; q < 16; q++) {
      const yaw = (q / 16) * 2 * Math.PI, dx = -Math.sin(yaw), dz = -Math.cos(yaw), tip = { x: x + dx * 1.6, y: y + 2.4, z: z + dz * 1.6 };
      if (caves.solid(tip.x, tip.y, tip.z)) continue;
      for (const far of [2, 4, 7, 11]) {
        const w = water(tip.x + dx * far, tip.z + dz * far);
        let clear = w.depth > 0.7;
        for (let t = 0; clear && t < 1; t += 0.1) clear = !caves.solid(tip.x + dx * far * t, tip.y + (level + 0.3 - tip.y) * t, tip.z + dz * far * t);
        if (clear) banks.push({ x, y, z, yaw, tip, far, depth: w.depth });
      }
    }
  } }
  if (!banks.length) { none++; console.log(`${c.id}: nowhere to fish ${e.kit.name} from`); continue; }
  // however hard one casts, out over the water, it comes down in it
  for (let n = 0; n < 40; n++) {
    const b = banks[Math.floor(((n + 0.5) / 40) * banks.length)], a = new Angler({ water, wall: (x, y, z) => caves.solid(x, y, z) }), H = { tip: b.tip, feet: b, yaw: b.yaw };
    me.at(b.x, b.y, b.z);
    if (b.far < 4) continue;
    a.take(); a.press(); a.update(1.1 * [0.25, 0.5, 0.75, 1][n % 4], H); a.lift();
    for (let t = 0; t < 7 && a.state === 'cast'; t += DT) a.update(DT, H);
    any++; if (a.state === 'wait') landed++;
  }
  for (let n = 0; n < 6; n++) {
    const b = banks[Math.floor(((n + 0.5) / 6) * banks.length)], H = { tip: b.tip, feet: b, yaw: b.yaw }, a = new Angler({ water, rnd: dice(n * 77 + B.pools), wall: (x, y, z) => caves.solid(x, y, z) }), log = new Set();
    me.at(b.x, b.y, b.z);
    let why = null;
    a.on = (w, m) => { log.add(w); if (w === 'lost') why = m.why; }; a.take(); a.press(); B.casts++;
    const reach = a.reach(b.tip, -Math.sin(b.yaw), -Math.cos(b.yaw));
    for (let t = 0; t < Math.min(Math.max((b.far - NEAREST) / (reach - NEAREST), 0.02), 1) * 1.1; t += DT) a.update(DT, H);
    a.lift();
    let t = 0;
    const dry = (p) => { checks++; if (caves.solid(p.x, level + 0.45, p.z)) inRock++; };       // (in a wall, not over the low stones by the bank)
    for (; t < 120 && ['cast', 'wait'].includes(a.state) && !log.has('take'); t += DT) { a.update(DT, H); if (a.state === 'wait') dry(a.float); }
    if (log.has('knocked')) knocked++;
    if (log.has('splash')) B.wet++;
    if (!log.has('take')) continue;
    B.bit++; waits.push(t); kinds[a.bite.kind] = (kinds[a.bite.kind] ?? 0) + 1;
    a.press(); B.fought++;
    const seen = [];
    for (t = 0; t < 240 && a.state === 'fight'; t += DT) {
      seen.push(a.fish.mode);
      const rest = (seen.at(-15) ?? 'run') === 'rest';
      if (rest && a.held === null) a.press(); else if (!rest && a.held !== null) a.lift();
      a.update(DT, H, a.fish ? -a.fish.side : 0);
      if (a.fish) { assert([a.fish.x, a.fish.y, a.fish.z].every(Number.isFinite)); dry(a.fish); }
    }
    if (a.state === 'show') B.won++; else { lost++; console.log(`${c.id} ${e.kit.name}: not landed (${why ?? a.state}), far ${b.far}`); }
  }
}
console.log(Object.entries(by).map(([k, b]) => `${k}: ${b.pools}, ${b.wet}/${b.casts} casts in the water, ${b.bit} bites, ${b.won}/${b.fought} landed`).join('\n'));
console.log(kinds, `a bite after ${waits.sort((a, b) => a - b)[waits.length >> 1]?.toFixed(0)} s, usually; ${knocked} casts hit a wall; in rock: ${inRock} of ${checks}; no bank: ${none}`);
const sum = (f) => Object.values(by).reduce((n, b) => n + f(b), 0);
console.log(`cast at any strength, ${landed} of ${any} came down in the water`);
assert(landed > any * 0.85);
assert(!none && sum((b) => b.wet) > sum((b) => b.casts) * 0.9 && sum((b) => b.bit) > sum((b) => b.wet) * 0.9 && lost < 4 && inRock < checks * 0.002 && kinds.char > 4 * (kinds.dolly ?? 1));
assert(!FISH.cutthroat.likes({ cave: true, lake: false, depth: 2, width: 0 }));
console.log('PASS');
