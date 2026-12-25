// A collar for each place where two pieces of a cave join, or fallen rock shuts an opening: a sleeve of dark rock a hand's
// breadth behind the arch. The pieces meet to within a fraction of a millimeter, which is still a crack that a pixel of
// sky can show through; behind it, now, there is rock. Never seen otherwise. No three.js.
// And a doorstep for each mouth: rock under the edge of the turf, where the land stops at the face of it.
import { FACE } from './caves.js';

const AW = 2.213, AH = 2.417, AC = 1.193;       // m: the standard arch: half-width, half-height, its middle above the floor (blender/cave_kit.py)
const BACK = 0.1, LONG = 0.55;                  // m behind the arch; how far it reaches either way along the passage (within PURE, 0.9, where every piece is that arch exactly)
const N = 40;

/** In the frame of the cave: a riser of rock across the face of its mouth, up to the land's edge there. The sill's ramp is already
 *  a few centimeters lower at that line, and where the land before it is level, one could look out through the gap, under the
 *  turf (it's drawn from above only): a line of sky along the doorstep. ground: world/ground.js. */
export function doorstep(L, ground) {
  const pos = [], nrm = [], idx = [], x = FACE - 0.005, deep = -1.5, wide = 4.3, n = 86;
  for (let i = 0; i <= n; i++) {
    const v = -wide + (2 * wide * i) / n, land = ground.height(L.ox + x * L.cos + v * L.sin, L.oz - x * L.sin + v * L.cos) - L.oy;
    pos.push(x, deep, v, x, Math.max(land, deep), v); nrm.push(1, 0, 0, 1, 0, 0);
    if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
  }
  return { pos: Float32Array.from(pos), nrm: Float32Array.from(nrm), idx: Uint32Array.from(idx) };
}

const made = new Map();
/** In the frame of the opening: x out through it, y up from its floor, z across. shut: it's fallen rock, with perhaps another passage's air beyond, so nothing of it reaches past. */
export function collar(shut) {
  if (made.has(shut)) return made.get(shut);
  const ring = [], floor = -BACK, w = AW + BACK, h = AH + BACK;
  const a0 = Math.asin((floor - AC) / h);                        // where the arch meets the floor
  for (let i = 0; i <= N; i++) { const a = a0 + ((Math.PI - 2 * a0) * i) / N; ring.push([w * Math.cos(a), AC + h * Math.sin(a)]); }
  const pos = [], nrm = [], idx = [], x0 = -LONG, x1 = shut ? 0 : LONG;
  ring.forEach(([z, y], i) => {
    const l = Math.hypot(z / (w * w), (y - AC) / (h * h));
    for (const x of [x0, x1]) { pos.push(x, y, z); nrm.push(0, -(y - AC) / (h * h) / l, -z / (w * w) / l); }
    const a = i * 2, b = ((i + 1) % (N + 1)) * 2;                // (the last pair closes it along the floor)
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  });
  const mesh = { pos: Float32Array.from(pos), nrm: Float32Array.from(nrm), idx: Uint32Array.from(idx) };
  made.set(shut, mesh);
  return mesh;
}
