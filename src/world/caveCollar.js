// A collar for each place where two pieces of a cave join, or fallen rock shuts an opening: a sleeve of dark rock a hand's
// breadth behind the arch. The pieces meet to within a fraction of a millimeter, which is still a crack that a pixel of
// sky can show through; behind it, now, there is rock. Never seen otherwise. No three.js.
const AW = 2.213, AH = 2.417, AC = 1.193;       // m: the standard arch: half-width, half-height, its middle above the floor (blender/cave_kit.py)
const BACK = 0.1, LONG = 0.55;                  // m behind the arch; how far it reaches either way along the passage (within PURE, 0.9, where every piece is that arch exactly)
const N = 40;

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
