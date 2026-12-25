// Where caves open into the hills, and how each one runs inside. From the RPG (its world/caveSites.js), where all this
// was worked out the hard way; the differences here are the island's: one plan of every cave, made once; floors set by
// the ground as it is drawn (world/ground.js); and nothing near the sea, a river or a lake. No three.js.
//
// A mouth is looked for in each square of SITE metres: at the foot of a steep rise, with the hill climbing behind it
// high enough to roof a cave, out of the water. Inside, the cave is laid out on a grid of its own, turned to face out of
// its hill: pieces of the Blender kit (blender/cave_kit.py) joined opening to opening, each kept under at least COVER
// metres of rock, going down by slopes. It all depends on the island's seed only, never on the order
// in which things are asked, so everyone playing together has the same caves.
//
// The kit is bare rock only (tools/packCaves.mjs), and some caves hold water: a pool in a dead end or across a passage, a
// lake across a hall. From anywhere one can get to, one can walk or swim out again.
//
// Same arithmetic rules as noise.js: + - * / sqrt and integer hashing only.
import { HALF, ISLAND_R } from './island.js';

export const SITE = 640;               // one square, at most one mouth
export const CELL = 8, LEVEL = 3;      // m: the grid the pieces stand on
const COVER = 3.2;                     // m of rock over every piece's roof, but the first
const FIRST_COVER = 1.2;
const SEA = 2.5;                       // m: no part of a cave lies lower than this, or the sea would be drawn in it
const SHORE = 14, BANK = 9;            // m from fresh water: a mouth, and any piece of the cave behind it
export const DIR = { E: [1, 0], W: [-1, 0], S: [0, 1], N: [0, -1] };
const DIR_OF = (x, z) => (x === 1 ? 'E' : x === -1 ? 'W' : z === 1 ? 'S' : 'N');
const OPP = { E: 'W', W: 'E', S: 'N', N: 'S' };
const SLOPE = 1.22;                    // rise over run: nowhere on the way in is steeper than a walker takes in stride

const len = (x, z) => Math.sqrt(x * x + z * z);

/** A run of numbers from a seed. */
export function dice(seed) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Quarter turns of the grid: [x, z] turned r times. */
export const turn = (r, x, z) => (r === 0 ? [x, z] : r === 1 ? [-z, x] : r === 2 ? [-x, -z] : [z, -x]);

/** What the caves need to know of the island: hash, height (of the ground as drawn) and dry(x, z, r): no water within about r m. */
export function caveWorld(island, ground) {
  return {
    hash: island.hash,
    height: (x, z) => ground.height(x, z),
    dry: (x, z, r) => { const s = island.sample(x, z), w = s.water; return s.h > SEA && w.near > r && !(w.depth > -1.5) && Number.isNaN(w.lake); },
  };
}

/** Heights of the land, remembered on a 2 m grid (a layout asks about the same spots many times). */
function heights(world) {
  const m = new Map();
  return (x, z) => {
    const i = Math.round(x / 2), j = Math.round(z / 2), k = i * 65536 + j;
    let h = m.get(k);
    if (h === undefined) { h = world.height(i * 2, j * 2); m.set(k, h); }
    return h;
  };
}

/** The mouth in square (ci, cj), or null: { id, x, z: its toe, y: its floor, ux, uz: into the hill, great, seed }. */
export function siteAt(world, ci, cj, H = heights(world)) {
  const r = dice((world.hash(ci, cj, 7331) * 4294967296) >>> 0);
  if (r() > 0.78) return null;                                   // not every square has one
  for (let t = 0; t < 60; t++) {
    const x = (ci + 0.08 + 0.84 * r()) * SITE, z = (cj + 0.08 + 0.84 * r()) * SITE;
    const gx = (H(x + 5, z) - H(x - 5, z)) / 10, gz = (H(x, z + 5) - H(x, z - 5)) / 10, s = len(gx, gz);
    if (s < 0.45 || s > 2.4) continue;
    const ux = gx / s, uz = gz / s;                                // into the hill
    // the toe: walk down the slope until it eases, a few metres
    let tx = x, tz = z;
    for (let k = 0; k < 8; k++) { const a = H(tx - ux * 2, tz - uz * 2); if (H(tx, tz) - a < 0.5) break; tx -= ux * 2; tz -= uz * 2; }
    // the floor: never below the land across the threshold, or from inside one would look up at the land's underside
    // (it is drawn from above only) and through it. Measured exactly here, not on the 2 m grid.
    const toe = world.height(tx, tz);
    let y = toe;
    for (const d of [0, 0.6, 1.2, 2, 3, 4.5, 6]) for (const v of [-2.8, -1.4, 0, 1.4, 2.8]) y = Math.max(y, world.height(tx - ux * d - uz * v, tz - uz * d + ux * v));
    if (y - toe > 1.6) continue;                                    // a hump before it: no mouth here
    y += 0.04;
    if (y < SEA + 1) continue;
    if (H(tx - ux * 6, tz - uz * 6) > y + 0.8) continue;            // open ground before it
    if (H(tx - ux * 4, tz - uz * 4) < y - 2.2 || H(tx - ux * 8, tz - uz * 8) < y - 4.5) continue;      // (and a way up to it) but not a drop: the sill of rock before the mouth must meet it
    if (Math.abs(H(tx - uz * 7, tz + ux * 7) - y) > 3.5 || Math.abs(H(tx + uz * 7, tz - ux * 7) - y) > 3.5) continue;   // not across a spur
    if (!walkable(world, tx, tz, ux, uz, y)) continue;
    const rise = [6, 12, 20, 30].map((d) => H(tx + ux * d, tz + uz * d) - y);
    if (rise[0] < 3.5 || rise[1] < 7 || rise[2] < 10 || rise[3] < 12) continue;
    if (!world.dry(tx, tz, SHORE)) continue;                        // out of the water
    const great = rise[3] > 18 && r() < 0.28;
    return { id: `${ci},${cj}`, ci, cj, x: tx, z: tz, y, ux, uz, great, seed: (world.hash(ci, cj, 7333) * 4294967296) >>> 0 };
  }
  return null;
}

/** Can one walk up to the mouth from 6 m out, straight in, up its middle or either side? What the feet meet is the higher of the
 *  land and the sill's ramp (blender/cave_kit.py mouth(): 0.55 down per metre from 4.9 m before the piece's middle, lower at the
 *  sides, out to 8.5 m). In the mouth's frame: x into the hill from the piece's middle, which is 5 m in from the toe. */
function walkable(world, tx, tz, ux, uz, y) {
  const ox = tx + ux * 5, oz = tz + uz * 5, oy = y + 0.05;
  for (const v of [-1, 0, 1]) {
    let prev = null;
    for (let x = -11; x <= -5; x += 0.5) {
      const land = world.height(ox + x * ux - v * uz, oz + x * uz + v * ux) - oy;
      const h = x >= -8.8 ? Math.max(land, Math.min(-0.05, 0.55 * (x + 4.9) - 0.25 * Math.abs(v) / 3.4) + 0.04) : land;
      if (prev !== null && h - prev > SLOPE * 0.5) return false;
      prev = h;
    }
  }
  return true;
}

// Most mouths have rock overhead nearly from the doorstep on. mouth2 is set back, the first 1.5 m of its floor under open sky, and
// a hill that climbs fast beside that stood over the gap with nothing under it: one saw up through the land. So not there.
const SET_BACK = 2, ROOFED = [0, 3, 5];         // …but one of these, with rock overhead all across from the start
const STEEP = 2.2;                              // m over the floor the land may stand beside its lip

/** Which mouth a cave gets: the one drawn for it, n, if the hill allows. L: the cave's frame. */
function mouthFor(world, site, L, n) {
  if (n !== SET_BACK) return n;
  for (const v of [-3, -2.5, -2, -1.5, 1.5, 2, 2.5, 3]) if (world.height(...L.toWorld(-3.6, v)) - L.oy > STEEP) return ROOFED[site.seed % ROOFED.length];
  return n;
}

/** Is (x, z) before, in or over the mouth of any of `sites` (its outcrop, its sill, the land opened in it)? Nothing grows there. */
export const inMouth = (sites, x, z) => sites.some((s) => {
  const dx = x - s.x - s.ux * 5, dz = z - s.z - s.uz * 5, u = dx * s.ux + dz * s.uz, v = dz * s.ux - dx * s.uz;
  return u > -11 && u < 5 && Math.abs(v) < 6.5;
});

/**
 * The layout of a cave: its frame (ox, oy, oz; cos, sin: a spot (x, z) of its own is (ox + x cos + z sin, oz - x sin + z cos))
 * and its pieces: { name, i, l, k (cell), rot (quarter turns), depth } or { cap: opening }.
 * kit: the pieces' records (render/caveKit.js): name, kind, cells, portals, box.
 */
export function layOut(world, site, kit, H = heights(world)) {
  const r = dice(site.seed);
  const cos = site.ux, sin = -site.uz;                            // the cave's +x is into the hill
  const ox = site.x + site.ux * 5, oz = site.z + site.uz * 5, oy = site.y + 0.05;
  const toWorld = (x, z) => [ox + x * cos + z * sin, oz - x * sin + z * cos];
  const by = new Map(kit.map((p) => [p.name, p]));
  const pieces = [], occ = new Map(), open = [];
  const key = (i, l, k) => `${i},${l},${k}`;
  // a piece's cells and openings where it stands
  const placed = (p, rot, i0, l0, k0) => ({
    cells: p.cells.map(([i, l, k]) => { const [a, b] = turn(rot, i, k); return [a + i0, l + l0, b + k0]; }),
    portals: p.portals.map(([i, l, k, d]) => { const [a, b] = turn(rot, i, k), [dx, dz] = turn(rot, ...DIR[d]); return [a + i0, l + l0, b + k0, DIR_OF(dx, dz)]; }),
  });
  const roofed = (p, cells, l0, first) => {      // rock enough over every cell, and the sea well below it
    if (oy + l0 * LEVEL + p.box[0][1] < SEA) return false;
    const low = Math.min(...p.cells.map((c) => c[1])), top = p.box[1][1] - low * LEVEL, bottom = Math.min(...cells.map((c) => c[1]));
    for (const [i, l, k] of cells) {
      if (l < bottom) continue;
      const need = oy + l * LEVEL + Math.min(top, LEVEL + 1.6) + (first ? FIRST_COVER : COVER);
      for (const [a, b] of [[0, 0], [-3, -3], [3, -3], [-3, 3], [3, 3]]) {
        const [x, z] = toWorld(i * CELL + a, k * CELL + b);
        if (H(x, z) < need) return false;
      }
      if (!world.dry(...toWorld(i * CELL, k * CELL), BANK)) return false;
    }
    return true;
  };
  const put = (name, rot, i, l, k, extra = {}) => {
    const at = placed(by.get(name), rot, i, l, k);
    for (const c of at.cells) occ.set(key(...c), pieces.length);
    pieces.push({ name, rot, i, l, k, ...extra });
    return at;
  };
  // the mouth: its opening east, into the hill (its outside is to the west)
  const mouths = kit.filter((p) => p.kind === 'mouth').length;    // (blender/cave_kit.py MOUTHS: they differ in shape)
  const m0 = put(`mouth${mouthFor(world, site, { toWorld, oy }, Math.floor(r() * mouths))}`, 0, 0, 0, 0, { depth: 0 });
  for (const q of m0.portals) open.push({ q, depth: 1 });
  const big = site.great, budget = big ? 26 + Math.floor(r() * 18) : 7 + Math.floor(r() * 9);
  const WEIGHTS = big
    ? { straight0: 2, straight1: 2, bend0: 1.6, bend1: 1.6, tee0: 1.1, cross0: 0.4, slope0: 1.1, slope1: 1.1, hall0: 0.8, hall1: 0.8, great0: 0.6 }
    : { straight0: 2.4, straight1: 2.4, bend0: 1.8, bend1: 1.8, tee0: 0.6, cross0: 0.15, slope0: 1.2, slope1: 1.2, hall0: 0.5, hall1: 0.5 };
  let halls = 0, greats = 0;
  const fits = (name, q, depth) => {
    const p = by.get(name), out = [];
    const [ci, cl, ck, cd] = q, [dx, dz] = DIR[cd], ni = ci + dx, nk = ck + dz, want = OPP[cd];
    for (let rot = 0; rot < 4; rot++) for (const [pi, pl, pk, pd] of p.portals) {
      const [a, b] = turn(rot, pi, pk), [ex, ez] = turn(rot, ...DIR[pd]);
      if (DIR_OF(ex, ez) !== want) continue;
      const i0 = ni - a, k0 = nk - b, l0 = cl - pl;
      const at = placed(p, rot, i0, l0, k0);
      if (at.cells.some((c) => occ.has(key(...c)))) continue;
      if (!roofed(p, at.cells, l0, depth <= 1)) continue;
      // straight over or under another piece? Levels are 3 m apart, but an arch rises 3.6 m and a piece's rock 4.4 m, so the
      // lower one's roof would come up through the upper one's floor. A piece's own levels (halls, slopes) are built to
      // fit. Such a place stays in the draw but is never taken: see `take`
      const stack = at.cells.some(([i, l, k]) => occ.has(key(i, l + 1, k)) || occ.has(key(i, l - 1, k)));
      out.push({ rot, i0, l0, k0, stack });
    }
    return out;
  };
  // draw from the places a piece fits; one over or under another piece is drawn again from the rest (none: null)
  const take = (list, draw) => {
    if (!list.length) return null;
    const o = draw(list);
    if (!o.f.stack) return o;
    const ok = list.filter((c) => !c.f.stack);
    return ok.length ? draw(ok) : null;
  };
  while (open.length && pieces.length < budget) {
    // mostly onward from the newest opening, now and then back to an older one
    const pick = r() < 0.75 ? open.length - 1 : Math.floor(r() * open.length);
    const { q, depth } = open.splice(pick, 1)[0];
    const ni = q[0] + DIR[q[3]][0], nk = q[2] + DIR[q[3]][1];
    if (occ.has(key(ni, q[1], nk))) { // a piece is there already: joined if it opens this way too, else closed with rock
      const m = open.findIndex((o) => o.q[0] === ni && o.q[1] === q[1] && o.q[2] === nk && o.q[3] === OPP[q[3]]);
      if (m >= 0) open.splice(m, 1); else pieces.push({ cap: q });
      continue;
    }
    const opts = [];
    for (const [name, w] of Object.entries(WEIGHTS)) {
      if (name.startsWith('hall') && halls >= (big ? 3 : 1)) continue;
      if (name === 'great0' && (greats >= 1 || depth < 4)) continue;
      if ((name === 'tee0' || name === 'cross0') && open.length > 3) continue;
      const k = name.startsWith('slope') && depth <= 3 ? 3 : 1;           // near the mouth, down: under more rock
      for (const f of fits(name, q, depth)) opts.push({ name, w: (w * k) / Math.max(1, by.get(name).portals.length - 1), f });
    }
    const o = take(opts, (list) => { let s = r() * list.reduce((a, c) => a + c.w, 0), o = list[0]; for (const c of list) { s -= c.w; if (s <= 0) { o = c; break; } } return o; });
    if (!o) { pieces.push({ cap: q }); continue; }
    if (o.name.startsWith('hall')) halls++;
    if (o.name === 'great0') greats++;
    const at = put(o.name, o.f.rot, o.f.i0, o.f.l0, o.f.k0, { depth });
    // the openings of the new piece, but the one it came in by; halls keep most of theirs shut
    const back = OPP[q[3]], inI = q[0] + DIR[q[3]][0], inK = q[2] + DIR[q[3]][1];
    for (const p of at.portals) {
      if (p[3] === back && p[0] === inI && p[2] === inK && p[1] === q[1]) continue;
      if ((o.name.startsWith('hall') || o.name === 'great0') && r() < 0.6) { pieces.push({ cap: p }); continue; }
      open.push({ q: p, depth: depth + 1 });
    }
  }
  // what is still open ends: a dead end where it fits, else fallen rock
  for (const { q, depth } of open) {
    const c = take(fits('end0', q, depth).map((f) => ({ f })), (list) => list[Math.floor(r() * list.length)]);
    if (c) put(r() < 0.5 ? 'end0' : 'end1', c.f.rot, c.f.i0, c.f.l0, c.f.k0, { depth }); else pieces.push({ cap: q });
  }
  wetten(pieces, by, occ, oy, placed, dice(site.seed ^ 0x3a7e51), key);
  return { ox, oy, oz, cos, sin, pieces };
}

// a dry piece, and the one with the same openings but a basin of water in it that may take its place; and how often
const WET = { end0: ['pool0', 0.4], end1: ['pool0', 0.4], straight0: ['deep0', 0.1], straight1: ['deep0', 0.1], hall0: ['lake0', 0.7], hall1: ['lake0', 0.7], great0: ['lake1', 1] };
const BASIN = 3;                       // m a basin goes below its piece's floor, near enough
const ROOF = 4.4;                      // m the rock of a piece rises over the floor of its topmost cells
const UNDER = Math.ceil((BASIN + ROOF) / LEVEL) - 1;       // levels below a basin that must be empty: a roof any nearer would come up through its bed

/** Water, for a cave laid out: its basins sink below the floor, so where nothing lies close under them and the sea is well below. */
function wetten(pieces, by, occ, oy, placed, r, key) {
  let across = 0;
  for (const p of pieces) {
    const [name, odds] = (!p.cap && WET[p.name]) || [], roll = r();
    if (!name || roll > odds || p.depth < 2 || oy + p.l * LEVEL - BASIN < SEA || (name === 'deep0' && across)) continue;
    const { cells } = placed(by.get(name), p.rot, p.i, p.l, p.k), low = Math.min(...cells.map((c) => c[1]));
    let clear = true;
    for (const [i, l, k] of cells) if (l === low) for (let d = 1; d <= UNDER; d++) if (occ.has(key(i, l - d, k))) clear = false;
    if (!clear) continue;
    p.name = name;
    if (name === 'deep0') across++;
  }
}

/** Every cave on the island: [{ site, lay }]. */
export function planCaves(world, kit) {
  const out = [], H = heights(world), n = Math.ceil(HALF / SITE), far = ISLAND_R + 2200;
  for (let j = -n; j < n; j++) for (let i = -n; i < n; i++) {
    if (len((i + 0.5) * SITE, (j + 0.5) * SITE) > far) continue;
    const site = siteAt(world, i, j, H);
    if (site) out.push({ site, lay: layOut(world, site, kit, H) });
  }
  return out;
}
