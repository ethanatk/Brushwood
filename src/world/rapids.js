// The waves that stand in a river's rapids, and the boulders that break its water: what the shader draws (render/riverWater.js),
// a swimmer and a boat feel (game/swim.js `waterAt`) and the plan lays out (rivers.js) are all the same here.
//
// Where a river runs fast over an uneven bed its surface stands in waves that stay put while the water goes through
// them: as far apart as a wave would have to be to run upstream just as fast (2πv²/g). So `waves` counts them down the
// river, and here only their shape is added: sharp crests, broad troughs, each swelling and sinking a little, and a chop across them.

const TURN = 6.283185307;

// (no wave reaches right across: each is a row of humps, higher here and lower there, and none of them quite in line)
const lump = (x, z) => 0.62 + 0.38 * Math.sin(0.41 * x - 0.29 * z + 1.6 * Math.sin(0.13 * z + 0.7)) * Math.sin(0.33 * z + 0.24 * x + 1.3 * Math.sin(0.17 * x));
const phase = (w, x, z) => TURN * (w.waves + 0.13 * Math.sin(0.37 * x + 0.21 * z) + 0.1 * Math.sin(0.27 * z - 0.44 * x + 1.9));

/** How far (m) the surface stands over the river's level at (x, z) at time t: w: sample().water there. */
export function rapidWave(w, x, z, t) {
  const s = w.swell;
  if (!(s > 0.004)) return 0;
  const p = phase(w, x, z), pulse = 0.78 + 0.22 * Math.sin(1.7 * t + 2.1 * w.waves + 0.2 * x);
  return s * ((Math.cos(p) + 0.25 * Math.cos(2 * p)) * pulse * lump(x, z) + 0.28 * Math.sin(1.1 * x + 0.7 * z + 2.9 * t) * Math.sin(0.9 * z - 0.6 * x - 2.3 * t));
}
/** The same for the shaders. r: (white, waves, swell, waves a meter). rapidTilt: its rise per m down the river. */
export const RAPID_GLSL = /* glsl */ `
  float rapidLump(vec2 p) { return 0.62 + 0.38 * sin(0.41 * p.x - 0.29 * p.y + 1.6 * sin(0.13 * p.y + 0.7)) * sin(0.33 * p.y + 0.24 * p.x + 1.3 * sin(0.17 * p.x)); }
  float rapidPhase(vec4 r, vec2 p) { return 6.283185307 * (r.y + 0.13 * sin(0.37 * p.x + 0.21 * p.y) + 0.1 * sin(0.27 * p.y - 0.44 * p.x + 1.9)); }
  float rapidPulse(vec4 r, vec2 xz, float t) { return 0.78 + 0.22 * sin(1.7 * t + 2.1 * r.y + 0.2 * xz.x); }
  float rapidWave(vec4 r, vec2 xz, float t) {
    float p = rapidPhase(r, xz);
    return r.z * ((cos(p) + 0.25 * cos(2.0 * p)) * rapidPulse(r, xz, t) * rapidLump(xz) + 0.28 * sin(1.1 * xz.x + 0.7 * xz.y + 2.9 * t) * sin(0.9 * xz.y - 0.6 * xz.x - 2.3 * t));
  }
  float rapidTilt(vec4 r, vec2 xz, float t) {
    float p = rapidPhase(r, xz);
    return -r.z * 6.283185307 * r.w * (sin(p) + 0.5 * sin(2.0 * p)) * rapidPulse(r, xz, t) * rapidLump(xz);
  }`;

// ---------------------------------------------------------------- boulders
/** Numbers per boulder in `plan.rocks`: [x, z, how wide it is at the water (m, its radius), how far its top stands over the water (m; less than 0: under it),
 *  scale, look, turn, the way the water runs there (x, z), y]. */
export const ROCK = 10;
const TOPS = [1.06, 0.95, 1.49], WIDE = [1.62, 1.05, 2.25];       // m over the ground and across (radius) of each model (assets, boulders) at scale 1, sunk in as they are
const smooth = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };

/** Lay the boulders in the channels: thick in the rapids, a few in the riffles, hardly any in the pools. A big river keeps a way open through
 *  them where its water runs deepest, as real ones do. segs: the plan's (seg numbers each); at(x, z): the water there; hash: the island's own. */
export function layRocks(segs, seg, at, hash) {
  const out = [];
  let id = 0;
  for (let o = 0; o < segs.length; o += seg) {
    const hw = segs[o + 3], white = segs[o + 16], dx = segs[o + 4] - segs[o], dz = segs[o + 5] - segs[o + 1], l = Math.sqrt(dx * dx + dz * dz);
    if (segs[o + 11] >= 0 || hw < 2 || l < 0.5 || segs[o + 2] < 0.6) continue;
    const many = (0.0025 + 0.042 * white * white) * hw * (1 - 0.3 * smooth(8, 20, hw)) * l, n = Math.floor(many + hash(o / seg, id, 3801));
    for (let q = 0; q < n; q++) {
      id++;
      const t = hash(id, 1, 3802), u = 2 * hash(id, 2, 3803) - 1, off = u * hw * 0.92;
      if (hw > 7 && Math.abs(off + 0.3 * hw * segs[o + 14]) < 2.3 + 0.11 * hw) continue;
      const x = segs[o] + dx * t - (dz / l) * off, z = segs[o + 1] + dz * t + (dx / l) * off, w = at(x, z);
      if (!(w.depth > 0.12) || w.depth > 2 || !Number.isNaN(w.lake) || w.fall || w.pool > 0 || !Number.isNaN(w.lip)) continue;
      const big = hash(id, 3, 3804), look = Math.min(Math.floor(hash(id, 4, 3805) * 3), 2), over = -0.18 + 0.95 * big * big * Math.min(1, 0.35 + hw / 14);
      const scale = Math.max((w.depth + over) / TOPS[look], 0.3), r = scale * WIDE[look] * 0.9;
      if (r > 0.42 * hw || scale > 1.9) continue;
      const f = Math.sqrt(w.fx * w.fx + w.fz * w.fz);
      if (f < 0.3) continue;
      let clear = true;
      for (let k = Math.max(out.length - 40 * ROCK, 0); k < out.length && clear; k += ROCK) { const a = out[k] - x, b = out[k + 1] - z, R = out[k + 2] + r + (hw > 7 ? 1.6 : 0.5); clear = a * a + b * b > R * R; }
      if (clear) out.push(x, z, r, over, scale, look, hash(id, 5, 3806) * TURN, w.fx / f, w.fz / f, w.h - 0.25 * scale);
    }
  }
  return new Float32Array(out);
}

/** What boulder k does to the water round it (w: sample().water at (x, z), changed): it parts before it, runs quick past its sides and leaves slack behind. */
export function roundRock(R, k, w, x, z) {
  const r = R[k + 2], ex = x - R[k], ez = z - R[k + 1], ux = R[k + 7], uz = R[k + 8], a = ex * ux + ez * uz, c = ez * ux - ex * uz, d2 = ex * ex + ez * ez;
  const v = Math.sqrt(w.fx * w.fx + w.fz * w.fz), lee = r * (3 + 1.2 * Math.min(v, 4)), up = smooth(-0.2, 0.05, R[k + 3]);      // (one that is under water hinders it less)
  if (d2 > (lee + r) * (lee + r) || a < -3 * r || Math.abs(c) > 3 * r) return;
  // round it as water parts round a pillar…
  const g = (Math.min((r * r) / Math.max(d2, 0.01), 1) * (1 - smooth(1.8 * r, 3 * r, Math.sqrt(d2))) * (0.4 + 0.6 * up)) * v, e2 = Math.max(d2, 0.01);
  const along = -g * (a * a - c * c) / e2, over = -g * 2 * a * c / e2;
  w.fx += along * ux - over * uz; w.fz += along * uz + over * ux;
  // …and behind it hardly moving, a seam of foam down either side
  const half = r * (0.95 + 0.05 * Math.max(a, 0) / r), far = 1 - smooth(0.35 * lee, lee, a), behind = smooth(-0.2 * r, 0.5 * r, a) * far;
  const slack = behind * (1 - smooth(0.7 * half, 1.25 * half + 0.2, Math.abs(c))) * (0.35 + 0.65 * up);
  w.fx *= 1 - 0.95 * slack; w.fz *= 1 - 0.95 * slack; w.swell *= 1 - 0.8 * slack;
  const fast = smooth(0.8, 2.2, v), rim = Math.abs(Math.abs(c) - half) / (0.45 * r + 0.35);
  const seam = behind * Math.max(1 - rim, 0) * fast, pillow = smooth(2 * r, 1.05 * r, Math.sqrt(d2)) * smooth(0.3 * r, -0.6 * r, a) * fast;
  w.white = Math.max(w.white * (1 - 0.75 * slack), 0.75 * seam, 0.8 * pillow, up < 0.5 ? 0.9 * slack * fast : 0);
}
