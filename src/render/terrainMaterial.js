// The ground's material: a physically based material whose colour, normal and roughness are
// blended per pixel from six baked layers (rock, grass, forest floor, sand, shingle, snow), by
// slope, height and the surface hints each vertex carries (forest, shingle, dryness).
import * as THREE from 'three';
import { atmos } from './atmosphere.js';
import { SHORE_GLSL, shoreUniforms } from './shore.js';
import { FACE, NONE, OPEN_ABOVE, SILL } from '../world/caves.js';
import { caveUniforms } from './caveDark.js';

export const LAYERS = ['rock', 'grass', 'forest', 'sand', 'shingle', 'snow'];

/** Load layer PNGs into one texture array (rows flipped so v runs up, as in Blender). */
export async function loadLayerArray(names, suffix, srgb) {
  const imgs = await Promise.all(names.map((n) => new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => rej(new Error(`could not load ${n}${suffix}`));
    im.src = `assets/textures/${n}${suffix}`;
  })));
  const S = imgs[0].width;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const data = new Uint8Array(S * S * 4 * imgs.length);
  imgs.forEach((im, k) => {
    ctx.save(); ctx.clearRect(0, 0, S, S);
    ctx.translate(0, S); ctx.scale(1, -1);
    ctx.drawImage(im, 0, 0, S, S);
    ctx.restore();
    data.set(ctx.getImageData(0, 0, S, S).data, k * S * S * 4);
  });
  const t = new THREE.DataArrayTexture(data, S, S, imgs.length);
  t.format = THREE.RGBAFormat;
  t.type = THREE.UnsignedByteType;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

export const FLOORS = 4;        // groundsheets the ground makes way for, at most
export const FLOOR = new THREE.Vector2(0.72, 1.07);      // m, half: a little less than one, so its edge is tucked under
export const terrainUniforms = {
  tAlb: { value: null },
  tDat: { value: null },
  uSnowLine: { value: 470 },
  uWet: { value: 0 },
  uSnowCover: { value: 0 },
  uScorch: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) },   // campfires nearby (campfireView.js)
  uFloor: { value: Array.from({ length: FLOORS }, () => new THREE.Matrix4()) },      // into the frames of the tents nearby (tentView.js),
  uFloors: { value: 0 },                                                            // whose groundsheets lie in place of the ground
  uCanopy: { value: new THREE.Vector2(2200, 2700) },   // distance where far forest turns to canopy colour
};

export const MOUTHS = 4;        // caves' mouths the land is left open for, at most: the nearest (caveView.js)
export const mouthUniforms = {
  uMouths: { value: 0 },
  uMouthAt: { value: Array.from({ length: MOUTHS }, () => new THREE.Vector4()) },      // ox, oy, oz; w: which of the kit's mouths
  uMouthDir: { value: Array.from({ length: MOUTHS }, () => new THREE.Vector2()) },     // cos, sin
  uMouthGrid: { value: Array.from({ length: 6 }, () => new THREE.Vector4()) },         // their walk grids: x0, z0, nx, nz
  tMouth: { value: null },                                                             // and what's in them: floor, roof, floor, roof
};
/** cutAt() of world/caves.js, word for word: is the land left out here, for a mouth? */
const CUT_GLSL = /* glsl */ `
uniform int uMouths; uniform vec4 uMouthAt[${MOUTHS}]; uniform vec2 uMouthDir[${MOUTHS}]; uniform vec4 uMouthGrid[6]; uniform highp isampler2DArray tMouth;
bool caveCut(vec3 p) {
  for (int m = 0; m < ${MOUTHS}; m++) {
    if (m >= uMouths) break;
    vec3 d = p - uMouthAt[m].xyz;
    if (dot(d.xz, d.xz) > 200.0) continue;
    float u = d.x * uMouthDir[m].x - d.z * uMouthDir[m].y, v = d.x * uMouthDir[m].y + d.z * uMouthDir[m].x, h = d.y * 100.0;
    if (abs(v) >= 4.2 || u < ${FACE.toFixed(2)}) return false;
    int k = int(uMouthAt[m].w + 0.5); vec4 g = uMouthGrid[k]; float low = u < ${SILL.toFixed(2)} ? 3.0 : -35.0;
    ivec2 at = ivec2(floor((vec2(u, v) - g.xy) / 0.5 + 0.5));
    for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) {
      ivec2 q = at + ivec2(a, b);
      if (q.x < 0 || q.y < 0 || q.x >= int(g.z) || q.y >= int(g.w)) continue;
      ivec4 w = texelFetch(tMouth, ivec3(q.y, q.x, k), 0);
      for (int r = 0; r < 4; r += 2) {
        int f = w[r], t = w[r + 1];
        if (f == ${NONE} || abs(f) >= 80 || h <= float(f) + low) continue;
        if (t == ${OPEN_ABOVE} ? a == 0 && b == 0 : h < float(t) + 10.0) return true;
      }
    }
    return false;
  }
  return false;
}`;

/** GLSL: the six layers sampled and blended for one spot. Shared by the ground and the boulders. */
export const GROUND_GLSL = /* glsl */ `
uniform highp sampler2DArray tAlb;
uniform highp sampler2DArray tDat;
uniform float uSnowLine, uWet, uSnowCover, uTime;
uniform vec2 uCanopy;
uniform vec4 uScorch[4];        // campfires: x, z, how sooty the ground is, how hot
${SHORE_GLSL}

const float LSCALE[6] = float[6](9.0, 4.5, 5.0, 4.0, 3.2, 8.0);
const float LROUGH[6] = float[6](0.82, 0.96, 0.92, 0.86, 0.68, 0.58);
const float LNORM[6]  = float[6](1.2, 0.8, 0.9, 0.7, 1.1, 0.6);

struct Ground { vec3 albedo; vec3 normal; float rough; float height; };

// one layer, mapped flat on the ground (x, z); far away a larger copy is mixed in so it doesn't repeat
void flatLayer(int L, vec2 xz, float far, inout vec3 alb, inout vec3 nrm, inout float hgt, inout float rgh, float w) {
  if (w < 0.002) return;
  vec2 uv = xz / LSCALE[L];
  vec2 uv2 = mat2(0.8, -0.6, 0.6, 0.8) * xz / (LSCALE[L] * 6.3) + 0.37;
  vec3 a = texture(tAlb, vec3(uv, float(L))).rgb, d = texture(tDat, vec3(uv, float(L))).rgb;
  vec3 a2 = texture(tAlb, vec3(uv2, float(L))).rgb, d2 = texture(tDat, vec3(uv2, float(L))).rgb;
  float f = 0.3 + 0.6 * far;
  a = mix(a, a2, f); d = mix(d, d2, f);
  vec2 tn = (d.xy * 2.0 - 1.0) * LNORM[L];
  alb += a * w; nrm += vec3(tn.x, 0.0, tn.y) * w; hgt += d.z * w; rgh += LROUGH[L] * (0.85 + 0.3 * d.z) * w;
}

// rock, mapped from three sides so cliffs aren't smeared
void rockLayer(vec3 p, vec3 N, float far, inout vec3 alb, inout vec3 nrm, inout float hgt, inout float rgh, float w) {
  if (w < 0.002) return;
  vec3 bw = pow(abs(N), vec3(4.0)); bw /= dot(bw, vec3(1.0));
  float s = 1.0 / LSCALE[0];
  float s2 = s / 5.7;
  vec3 ax = texture(tAlb, vec3(p.zy * s, 0.0)).rgb, ay = texture(tAlb, vec3(p.xz * s, 0.0)).rgb, az = texture(tAlb, vec3(p.xy * s, 0.0)).rgb;
  vec3 dx = texture(tDat, vec3(p.zy * s, 0.0)).rgb, dy = texture(tDat, vec3(p.xz * s, 0.0)).rgb, dz = texture(tDat, vec3(p.xy * s, 0.0)).rgb;
  vec3 ax2 = texture(tAlb, vec3(p.zy * s2 + 0.3, 0.0)).rgb, ay2 = texture(tAlb, vec3(p.xz * s2 + 0.3, 0.0)).rgb, az2 = texture(tAlb, vec3(p.xy * s2 + 0.3, 0.0)).rgb;
  float f = 0.35 + 0.5 * far;
  vec3 a = mix(ax * bw.x + ay * bw.y + az * bw.z, ax2 * bw.x + ay2 * bw.y + az2 * bw.z, f);
  vec2 tx = (dx.xy * 2.0 - 1.0), ty = (dy.xy * 2.0 - 1.0), tz = (dz.xy * 2.0 - 1.0);
  vec3 n = vec3(0.0, tx.y, tx.x) * bw.x + vec3(ty.x, 0.0, ty.y) * bw.y + vec3(tz.x, tz.y, 0.0) * bw.z;
  float h = dx.z * bw.x + dy.z * bw.y + dz.z * bw.z;
  alb += a * w; nrm += n * LNORM[0] * w; hgt += h * w; rgh += LROUGH[0] * w;
}

// What stone looks like from afar: tilted beds of different rock, dark streaks where water runs down the
// faces, moss on the ledges low down, paler and barer toward the tops. hgt: the rock's own relief (its
// cracks are darker); boulder: 1 for loose stones, which have no beds of their own.
float bed(float x) { float i = floor(x), f = fract(x); return mix(fract(sin(i * 127.1) * 43758.5), fract(sin((i + 1.0) * 127.1) * 43758.5), smoothstep(0.32, 0.68, f)); }
vec3 rockColor(vec3 alb, vec3 p, vec3 N, float upness, float hgt, float macro, float macro2, float dist, float boulder, out float moss) {
  float steepK = smoothstep(0.12, 0.45, 1.0 - upness) * (1.0 - boulder);
  // beds, gently tilted and warped (by blurred noise: the sharp kind would scramble them); the thin
  // ones fade out before they are too small to draw
  float warp = textureLod(tDat, vec3(p.xz / 700.0, 2.0), 5.0).b - 0.5, warp2 = textureLod(tDat, vec3(p.xz / 160.0 + 0.3, 1.0), 4.0).b - 0.5;
  float s = p.y + dot(p.xz, vec2(0.085, -0.052)) + warp * 60.0 + warp2 * 16.0 + (macro2 - 0.5) * 2.5;
  float thick = bed(s / 31.0), mid = bed(s / 9.5 + 17.0), thin = bed(s / 2.3 + 41.0);
  vec3 stone = mix(vec3(0.62, 0.56, 0.55), vec3(1.25, 1.1, 0.92), thick);
  stone = mix(stone, vec3(1.28, 0.8, 0.56), smoothstep(0.6, 0.9, mid) * 0.65);                     // rust
  stone = mix(stone, vec3(1.42, 1.34, 1.2), smoothstep(0.78, 0.95, bed(s / 14.0 + 5.0)) * 0.55);   // pale limestone
  stone *= 1.0 + (thin - 0.5) * 0.3 * (1.0 - smoothstep(250.0, 900.0, dist));
  alb *= mix(vec3(1.0), stone, steepK);
  // streaks, seen from the two sides, long down the face; in patches, or they read as pinstripes
  vec2 sw = N.xz * N.xz; sw /= max(sw.x + sw.y, 1e-4);
  float st = textureLod(tDat, vec3(p.z / 190.0, p.y / 2600.0, 1.0), 4.0).b * sw.x + textureLod(tDat, vec3(p.x / 190.0, p.y / 2600.0, 1.0), 4.0).b * sw.y;
  float streak = smoothstep(0.5, 0.64, st + warp2 * 0.9 + (macro2 - 0.5) * 0.12) * steepK * smoothstep(0.35, 0.75, 1.0 - upness);
  alb *= mix(vec3(1.0), vec3(0.5, 0.5, 0.54), streak * 0.55);
  alb *= 0.72 + 0.5 * hgt;
  alb = mix(alb, vec3(dot(alb, vec3(0.333))) * vec3(1.3, 1.27, 1.22), smoothstep(260.0, 620.0, p.y + (macro - 0.5) * 120.0) * 0.5);
  moss = smoothstep(0.42, 0.72, upness + (hgt - 0.5) * 0.55 + (macro2 - 0.5) * 0.4) * (1.0 - smoothstep(230.0, 420.0, p.y)) * smoothstep(3.0, 9.0, p.y) * (1.0 - 0.45 * boulder);
  return mix(alb, vec3(0.05, 0.078, 0.022) * (0.6 + 0.9 * hgt), moss * 0.75);
}

// the larger shape of a blend: heights of the two layers decide which shows through
float hb(float t, float ha, float hb2) { return clamp((t - 0.5) * 3.0 + 0.5 + (hb2 - ha) * 0.9 * t * (1.0 - t) * 4.0, 0.0, 1.0); }

Ground ground(vec3 p, vec3 N, vec4 surf, vec4 wetHint, float turf, float dist, float steep) {
  float far = smoothstep(15.0, 220.0, dist);
  float macro = texture(tDat, vec3(p.xz / 330.0, 2.0)).b;                  // slow variation
  float macro2 = texture(tDat, vec3(p.xz / 97.0 + 0.5, 1.0)).b;
  float slope = 1.0 - N.y;
  float h = p.y;
  float forest = surf.x, shingle = surf.y, dry = surf.z;

  // weights, layered: ground (grass / forest floor) → beach → rock → snow
  // the turf ends along a line as ragged as the tufts themselves (sharp up close, softer once they are too
  // small to see); past it the sand is strewn with dead blades, and the last of the turf is bleached
  float beach = 1.0 - turf, strewn = 0.0, bleach = 0.0;
  if (turf > 0.002 && turf < 0.998) {
    float tuft = texture(tDat, vec3(p.xz / 29.0, 1.0)).b, blade = texture(tDat, vec3(mat2(0.8, -0.6, 0.6, 0.8) * p.xz / 8.0, 1.0)).b;
    float soft = mix(0.2, 0.34, smoothstep(10.0, 120.0, dist));
    beach = 1.0 - smoothstep(0.5 - soft, 0.5 + soft, turf + ((tuft - 0.5) * 0.7 + (blade - 0.5) * 0.35) * smoothstep(0.0, 0.2, turf) * smoothstep(1.0, 0.8, turf));
    strewn = smoothstep(0.08, 0.5, turf) * smoothstep(0.38, 0.72, tuft * 0.5 + blade * 0.5 + 0.12 * smoothstep(30.0, 60.0, dist));
    bleach = 1.0 - smoothstep(0.5, 1.0, turf + (tuft - 0.5) * 0.3 * smoothstep(1.0, 0.8, turf));
  }
  float rock = smoothstep(0.27, 0.42, slope + (macro - 0.5) * 0.16 + steep) ;
  // a cliff's face is rock all over, and a little way back from its brink and out from its foot, to a ragged edge
  float cliff = 0.0, face = 0.0;                    // face: 1 on the face itself, 0 a cell away on the level
  if (wetHint.w > 0.002) {
    cliff = 1.0;
    if (wetHint.w < 0.999) {
      float rag = texture(tDat, vec3(p.xz / 7.0, 1.0)).b * 0.6 + texture(tDat, vec3(p.xz / 2.1 + 0.3, 2.0)).b * 0.4;
      cliff = smoothstep(0.4, 0.56, wetHint.w + (rag - 0.5) * 6.4 * wetHint.w * (1.0 - wetHint.w));
    }
    rock = max(rock, cliff);
    // along its top and foot the normals lean up to meet the level ground's, which streaks light, moss and
    // stone down the face: hold them to a lean a cliff can have
    face = smoothstep(0.6, 1.0, wetHint.w);
    float up = min(N.y, 1.0 - 0.52 * face);
    N = vec3(N.xz * sqrt((1.0 - up * up) / max(1.0 - N.y * N.y, 1e-4)), up).xzy;
  }
  rock = max(rock, smoothstep(360.0, 540.0, h + (macro - 0.5) * 120.0) * 0.85);
  float snowLine = mix(uSnowLine, -50.0, uSnowCover);
  float snow = smoothstep(snowLine - 30.0, snowLine + 30.0, h + (macro - 0.5) * 90.0) * (1.0 - smoothstep(0.45, 0.68, slope));
  snow = max(snow, uSnowCover * (1.0 - smoothstep(0.3, 0.5, slope)) * smoothstep(0.0, 4.0, h));
  snow *= 1.0 - cliff;

  vec3 alb = vec3(0.0), nrm = vec3(0.0); float hgt = 0.0, rgh = 0.0;
  float wF = forest * (1.0 - beach);
  float wG = (1.0 - forest) * (1.0 - beach);
  float wS = beach * (1.0 - shingle), wSh = beach * shingle;
  // streams and lakes: gravel along their edges and over their beds
  float bank = clamp(max(wetHint.x, smoothstep(-0.1, 0.4, wetHint.y)), 0.0, 1.0) * (1.0 - beach);
  wF *= 1.0 - bank; wG *= 1.0 - bank; wSh += bank;
  flatLayer(1, p.xz, far, alb, nrm, hgt, rgh, wG);
  flatLayer(2, p.xz, far, alb, nrm, hgt, rgh, wF);
  flatLayer(3, p.xz, far, alb, nrm, hgt, rgh, wS);
  flatLayer(4, p.xz, far, alb, nrm, hgt, rgh, wSh);
  // grass greener or drier from place to place
  alb *= mix(vec3(1.0), mix(vec3(0.9, 1.05, 0.88), vec3(1.25, 1.08, 0.72), dry) * (0.85 + 0.3 * macro), wG);
  alb *= mix(vec3(1.0), vec3(1.24, 1.06, 0.78) * (0.92 + 0.16 * macro2), wS);   // warm sand, not grey
  alb = mix(alb, vec3(0.3, 0.235, 0.12) * (0.85 + 0.3 * hgt), wS * strewn * 0.42);
  alb = mix(alb, vec3(0.25, 0.21, 0.09) * (0.8 + 0.4 * hgt), (wG + wF) * bleach * 0.8);
  rgh = mix(rgh, 0.97, wS);                                 // dry sand is matte: it doesn't mirror the sky
  alb *= mix(vec3(1.0), vec3(1.2, 1.2, 1.15), wF);        // a little light on the forest floor
  // tall-grass meadows: under the clumps a little, and beyond where they're drawn, the meadow's colour
  float meadow = surf.w * wG * (1.0 - snow);
  float tufts = texture(tDat, vec3(p.xz / 2.3, 2.0)).b * 0.55 + texture(tDat, vec3(p.xz / 9.0 + 0.7, 1.0)).b * 0.45;
  vec3 meadowCol = mix(vec3(0.035, 0.065, 0.018), vec3(0.075, 0.11, 0.035), smoothstep(0.3, 0.75, tufts));
  meadowCol = mix(meadowCol, vec3(0.16, 0.13, 0.06), dry * 0.6 * smoothstep(0.45, 0.8, tufts)) * (0.85 + 0.3 * macro2);
  alb = mix(alb, meadowCol, meadow * (0.45 + 0.5 * smoothstep(30.0, 52.0, dist)));
  rgh = mix(rgh, 0.97, meadow);

  vec3 alb2 = vec3(0.0), nrm2 = vec3(0.0); float hgt2 = 0.0, rgh2 = 0.0;
  float r = hb(rock, hgt, 0.6);
  if (r > 0.002) {
    rockLayer(p, N, far, alb2, nrm2, hgt2, rgh2, 1.0);
    alb2 *= mix(vec3(0.95, 0.91, 0.85), vec3(1.0, 0.9, 0.78), macro);   // warm grey-brown stone
    float mossy;
    alb2 = rockColor(alb2, p, N, min(N.y, 1.0 - 0.7 * face), hgt2, macro, macro2, dist, step(0.01, steep), mossy);
    rgh2 = mix(rgh2, 0.95, mossy);
    alb = mix(alb, alb2, r); nrm = mix(nrm, nrm2, r); hgt = mix(hgt, hgt2, r); rgh = mix(rgh, rgh2, r);
  }
  if (snow > 0.002) {
    vec3 a3 = vec3(0.0), n3 = vec3(0.0); float h3 = 0.0, r3 = 0.0;
    flatLayer(5, p.xz, far, a3, n3, h3, r3, 1.0);
    float s = hb(snow, hgt, h3);
    alb = mix(alb, a3, s); nrm = mix(nrm, n3, s); hgt = mix(hgt, h3, s); rgh = mix(rgh, r3, s);
  }

  // forest far away: the trees' crowns, as a colour
  float canopy = smoothstep(0.25, 0.6, forest) * (1.0 - snow) * smoothstep(uCanopy.x, uCanopy.y, dist);
  float crowns = texture(tDat, vec3(p.xz / 19.0, 2.0)).b * 0.6 + texture(tDat, vec3(p.xz / 61.0 + 0.3, 1.0)).b * 0.4;
  vec3 canopyCol = mix(vec3(0.006, 0.016, 0.01), vec3(0.03, 0.058, 0.03), smoothstep(0.25, 0.8, crowns)) * (0.8 + 0.4 * macro);
  alb = mix(alb, canopyCol, canopy);
  rgh = mix(rgh, 0.95, canopy);

  // where a river comes in, how far the water over the bed is still the river's (as the two waters fade)
  float wd = wetHint.y;
  float fresh = wd > -0.6 ? smoothstep(0.03, 1.05, h + wd) : 0.0;

  // the sea's edge, from the same swash the water runs (shore.js), at this spot's exact height:
  // the thin sheet of water running up the sand, a frothy line at its edge, lace left in it as it
  // drains, sand still shining just after the water has gone, and a damp band the waves often reach
  if (h < 1.6) {
    float Lnow = shoreLevel(p.xz, -h, uTime);
    float Lrecent = max(shoreLevel(p.xz, -h, uTime - 1.3), shoreLevel(p.xz, -h, uTime - 2.8));
    float sub = Lnow - h;                                                   // depth of the sheet here
    float under = smoothstep(-0.004, 0.02, sub);
    float drained = smoothstep(0.03, -0.01, h - Lrecent) * (1.0 - under);
    float damp = 1.0 - smoothstep(0.1, 0.75, h + (macro2 - 0.5) * 0.2);
    float wet = max(max(under, drained), damp * 0.7);
    alb *= mix(vec3(1.0), vec3(0.6, 0.55, 0.49), wet * (1.0 - 0.4 * r));
    rgh = mix(rgh, 0.2, under);                                           // under the sheet: glossy
    rgh = mix(rgh, 0.32, drained);                                        // just drained: a soft sheen
    rgh = mix(rgh, 0.6, damp * (1.0 - max(under, drained)) * 0.5);
    nrm *= 1.0 - 0.75 * max(under, drained * 0.5);                        // the water fills the ripples
    float lace = smoothstep(0.36, 0.7, texture(tDat, vec3(p.xz / 1.3 + vec2(uTime * 0.03, 0.0), 2.0)).b * 0.6
                                     + texture(tDat, vec3(p.xz / 3.7 - vec2(0.0, uTime * 0.02), 1.0)).b * 0.5);
    float rising = smoothstep(0.0, 0.02, Lnow - shoreLevel(p.xz, -h, uTime - 0.15));
    float edge = exp(-(sub - 0.008) * (sub - 0.008) / 0.0005);              // the sheet's leading edge
    float froth = edge * mix(0.4, 1.0, rising) * (0.45 + 0.55 * lace)
                + under * smoothstep(0.0, 0.06, sub) * lace * (1.0 - rising) * 0.5;   // lace in the backwash
    froth = clamp(froth, 0.0, 1.0) * (1.0 - 0.6 * r) * smoothstep(-0.5, -0.08, h) * (1.0 - fresh);   // gone with depth
    alb = mix(alb, vec3(0.8, 0.82, 0.82), froth * 0.85);
    rgh = mix(rgh, 0.75, froth);
  }
  if (h < 0.0) alb *= mix(vec3(1.0), vec3(0.32, 0.62, 0.6), smoothstep(0.0, 4.0, -h)) * (1.0 - 0.6 * smoothstep(2.0, 20.0, -h));
  // under fresh water: wet, brown-green with algae, darker with depth; damp just above the edge
  if (fresh > 0.0) {
    float under = smoothstep(-0.02, 0.08, wd) * fresh;
    alb *= mix(vec3(1.0), vec3(0.62, 0.58, 0.5), smoothstep(-0.6, 0.0, wd) * fresh);
    alb *= mix(vec3(1.0), vec3(0.55, 0.62, 0.42), under * smoothstep(0.0, 1.2, wd)) * (1.0 - 0.65 * smoothstep(0.5, 6.0, wd) * fresh);
    rgh = mix(rgh, 0.25, under);
    nrm *= 1.0 - 0.6 * under;
  }

  // a waterfall's spray: the rock about it dark and shining, mossy where it lies back a little
  if (wetHint.z > 0.002) {
    float sp = smoothstep(0.05, 0.6, wetHint.z + (macro2 - 0.5) * 0.3 + (hgt - 0.5) * 0.25);
    float moss = sp * smoothstep(0.12, 0.5, min(N.y, 1.0 - 0.7 * face) + (hgt - 0.5) * 0.5) * (1.0 - smoothstep(-0.6, -0.1, wd));
    alb *= mix(1.0, 0.5, sp);
    alb = mix(alb, vec3(0.035, 0.07, 0.018) * (0.7 + 0.8 * hgt), moss * 0.7);
    rgh = mix(rgh, mix(0.42, 0.75, moss), sp);
  }

  // under and round a campfire: trodden bare earth, then soot and a dusting of ash, to a ragged edge
  for (int i = 0; i < 4; i++) {
    vec2 to = p.xz - uScorch[i].xy;
    float r = length(to);
    if (uScorch[i] == vec4(0.0) || r > 2.2) continue;
    r += (macro2 - 0.5) * 0.3 + (hgt - 0.5) * 0.35 + (texture(tDat, vec3(p.xz / 1.7, 2.0)).b - 0.5) * 0.7;
    float bare = smoothstep(1.75, 0.95, r), soot = smoothstep(1.35, 0.55, r) * (0.3 + 0.7 * uScorch[i].z);
    alb = mix(alb, vec3(0.085, 0.062, 0.042) * (0.7 + 0.6 * hgt), bare * 0.8 * (1.0 - 0.7 * wS));
    alb = mix(alb, vec3(0.034, 0.028, 0.024) * (0.6 + 0.9 * hgt), soot * 0.85);
    snow *= 1.0 - bare; rgh = mix(rgh, 0.97, bare);
  }

  // rain: everything darker and glossier, more so the more porous
  alb *= 1.0 - uWet * 0.32 * (1.0 - snow);
  rgh = mix(rgh, rgh * 0.45, uWet * (1.0 - snow));

  vec3 n = normalize(N + nrm * (1.0 - far * 0.6) * (1.0 - canopy));
  return Ground(alb, n, clamp(rgh, 0.04, 1.0), hgt);
}
`;

/** The ground's material. setup(material) is called by the shadow system, which patches it too. */
export function makeTerrainMaterial() {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0 });
  mat.onBeforeCompile = (shader) => patchGround(shader, true);
  mat.customProgramCacheKey = () => 'ground';
  return mat;
}

/** Turns a MeshStandardMaterial's shader into the ground's. `terrain`: vertices carry surface hints. */
export function patchGround(shader, terrain) {
  Object.assign(shader.uniforms, terrainUniforms, shoreUniforms, { uTime: atmos.uTime }, terrain ? { ...mouthUniforms, ...caveUniforms } : {});
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>
      ${terrain ? 'attribute vec4 aSurf; attribute vec4 aWet; attribute float aTurf, aSkirt; varying float vSkirt;' : ''}
      varying vec4 vSurf; varying vec4 vWet; varying vec3 vWPos; varying vec3 vWNorm; varying float vTurf;`)
    .replace('#include <fog_vertex>', `#include <fog_vertex>
      vec4 wp4 = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        wp4 = instanceMatrix * wp4;
      #endif
      vWPos = (modelMatrix * wp4).xyz;
      vec3 wn = objectNormal;
      #ifdef USE_INSTANCING
        wn = mat3(instanceMatrix) * wn;
      #endif
      vWNorm = normalize(mat3(modelMatrix) * wn);
      vSurf = ${terrain ? 'aSurf' : 'vec4(0.0, 0.0, 0.5, 0.0)'};
      vWet = ${terrain ? 'aWet' : 'vec4(0.0, -10.0, 0.0, 0.0)'};
      ${terrain ? 'vSkirt = aSkirt;' : ''}
      vTurf = ${terrain ? 'aTurf' : 'clamp(0.5 + 0.34 * (vWPos.y - 3.1), 0.0, 1.0)'};`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
      varying vec4 vSurf; varying vec4 vWet; varying vec3 vWPos; varying vec3 vWNorm; varying float vTurf;
      ${terrain ? `uniform mat4 uFloor[${FLOORS}]; uniform int uFloors; varying float vSkirt; ${CUT_GLSL}` : ''}
      ${GROUND_GLSL}`)
    .replace('#include <map_fragment>', `
      ${terrain ? `for (int i = 0; i < ${FLOORS}; i++) {
        if (i >= uFloors) break;
        vec3 q = abs((uFloor[i] * vec4(vWPos, 1.0)).xyz);
        if (q.x < ${FLOOR.x.toFixed(2)} && q.z < ${FLOOR.y.toFixed(2)} && q.y < 0.5) discard;
      }
      if (uMouths > 0) {
        if (caveCut(vWPos)) discard;
        // the skirts that hide the cracks between tiles hang down some meters: by a cave, into its passages
        if (vSkirt > 0.004 && uCave.w > 0.5 && distance(vWPos.xz, uCave.xz) < uCaveR && distance(vWPos.xz, uCave.xz) < 160.0) discard;
      }` : ''}
      Ground gr = ground(vWPos, normalize(vWNorm), vSurf, vWet, vTurf, length(vWPos - cameraPosition), ${terrain ? '0.0' : '0.25'});
      diffuseColor.rgb = gr.albedo;`)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gr.rough;')
    .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gr.normal, 0.0)).xyz);');
}
