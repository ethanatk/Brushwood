// Seeded noise, from Oil-Painted-RPG (src/world/rules.js).
// Only + - * / sqrt and integer hashing are used: these give the same bits in every browser
// (Math.sin does not have to), so a seed is the same world for every player.

const lerp = (a, b, t) => a + (b - a) * t;

export function createNoise(seed) {
  const S = seed | 0;

  /** Integer hash of a lattice point → [0, 1). `salt` gives independent values at the same point. */
  function hash(x, y, salt) {
    let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul((salt + S) | 0, 0x9e3779b1);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h = Math.imul(h ^ (h >>> 16), 0x27d4eb2f);
    return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
  }
  /** Smooth value noise in [-1, 1]. */
  function noise(x, y, salt) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10), v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
    const a = hash(xi, yi, salt), b = hash(xi + 1, yi, salt), c = hash(xi, yi + 1, salt), d = hash(xi + 1, yi + 1, salt);
    return lerp(lerp(a, b, u), lerp(c, d, u), v) * 2 - 1;
  }
  function fbm(x, y, oct, salt) {
    let s = 0, a = 0.5;
    for (let i = 0; i < oct; i++) {
      s += a * noise(x, y, salt + i * 101);
      // turn each octave so the lattice never lines up with itself
      const nx = x * 1.62 - y * 1.21, ny = x * 1.21 + y * 1.62;
      x = nx; y = ny; a *= 0.5;
    }
    return s;
  }
  return { hash, noise, fbm };
}

export const smooth = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
export { lerp };
