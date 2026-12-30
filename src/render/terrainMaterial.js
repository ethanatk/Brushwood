// The ground's material: a physically based material whose colour, normal and roughness are
// blended per pixel from baked layers (rock, grass, forest floor, sand, shingle, snow, and the broken rock
// of cliff faces), by slope, height and the surface hints each vertex carries (forest, shingle, dryness).
import { miltUniforms } from './milt.js';
import * as THREE from 'three';
import { atmos } from './atmosphere.js';
import { SHORE_GLSL, shoreUniforms } from './shore.js';
import { FACE, NONE, OPEN_ABOVE, SILL } from '../world/caves.js';
import { caveUniforms } from './caveDark.js';
import { OLD_SNOW, SNOW_AT } from '../world/weatherModel.js';

export const LAYERS = ['rock', 'grass', 'forest', 'sand', 'shingle', 'snow', 'cliff'];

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
  uSnow: { value: new THREE.Vector4() },          // the fresh snow lying at each of SNOW_AT's heights (0..1)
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

/** GLSL: the layers sampled and blended for one spot. Shared by the ground and the boulders. */
export const GROUND_GLSL = /* glsl */ `
uniform highp sampler2DArray tAlb;
uniform sampler2D tShore; uniform vec4 uMilt; uniform float uEggs;     // the herring's eggs (milt.js)
uniform highp sampler2DArray tDat;
uniform float uWet, uTime;
uniform vec4 uSnow;
const float SNOW_1 = ${SNOW_AT[1].toFixed(1)}, SNOW_2 = ${SNOW_AT[2].toFixed(1)}, SNOW_3 = ${SNOW_AT[3].toFixed(1)}, OLD_SNOW = ${OLD_SNOW.toFixed(1)};
uniform vec2 uCanopy;
uniform vec3 uToLight;          // the way to the sun, or the moon at night
uniform vec4 uScorch[4];        // campfires: x, z, how sooty the ground is, how hot
${SHORE_GLSL}

const float LSCALE[6] = float[6](9.0, 4.5, 5.0, 4.0, 3.2, 8.0);
const float LROUGH[6] = float[6](0.82, 0.96, 0.92, 0.86, 0.68, 0.58);
const float LNORM[6]  = float[6](1.2, 0.8, 0.9, 0.7, 1.1, 0.6);

struct Ground { vec3 albedo; vec3 normal; float rough; float height; };

// The layers are read with their gradients worked out beforehand (textureGrad): a plain texture() inside a branch needs
// its neighbors' coordinates, so graphics drivers read it whether it's wanted or not, and nothing is saved by skipping it.

// one layer, mapped flat on the ground (x, z); far away a larger copy is mixed in so it doesn't repeat
void flatLayer(int L, vec2 xz, float far, inout vec3 alb, inout vec3 nrm, inout float hgt, inout float rgh, float w) {
  mat2 turned = mat2(0.8, -0.6, 0.6, 0.8);
  vec2 gx = dFdx(xz) / LSCALE[L], gy = dFdy(xz) / LSCALE[L];
  if (w >= 0.002) {
    vec2 uv = xz / LSCALE[L], uv2 = turned * uv / 6.3 + 0.37, gx2 = turned * gx / 6.3, gy2 = turned * gy / 6.3;
    vec3 a = textureGrad(tAlb, vec3(uv, float(L)), gx, gy).rgb, d = textureGrad(tDat, vec3(uv, float(L)), gx, gy).rgb;
    vec3 a2 = textureGrad(tAlb, vec3(uv2, float(L)), gx2, gy2).rgb, d2 = textureGrad(tDat, vec3(uv2, float(L)), gx2, gy2).rgb;
    float f = 0.3 + 0.6 * far;
    a = mix(a, a2, f); d = mix(d, d2, f);
    vec2 tn = (d.xy * 2.0 - 1.0) * LNORM[L];
    alb += a * w; nrm += vec3(tn.x, 0.0, tn.y) * w; hgt += d.z * w; rgh += LROUGH[L] * (0.85 + 0.3 * d.z) * w;
  }
}

// plain rock, on what lies fairly level: mapped flat, a larger copy mixed in
void plainRock(vec2 q, vec2 gx, vec2 gy, float f, float w, inout vec3 a, inout vec3 d) {
  if (w > 0.012) {
    float s = 1.0 / LSCALE[0], s2 = s / 5.7;
    a += mix(textureGrad(tAlb, vec3(q * s, 0.0), gx * s, gy * s).rgb, textureGrad(tAlb, vec3(q * s2 + 0.3, 0.0), gx * s2, gy * s2).rgb, f) * w;
    d = textureGrad(tDat, vec3(q * s, 0.0), gx * s, gy * s).rgb;
  }
}

// The land's own rock: broken rock (blender/cliff.py) hung on its faces from two sides, the plain rock on what lies flatter.
// Its beds dip and bend as the colored ones do (lay: how far up through them a spot is). It's drawn at two sizes, each
// with its relief: the small one is what's at arm's length (and gives way, or it's all speckle), the large one makes the ledges and corners that are seen from afar.
// big: how far out the large one stands, 0..1.
const float CLIFF = 12.0, COARSE = 5.3;       // m to a repeat (TILE in cliff.py); how much larger the large one is
const vec3 CLIFF_MEAN = vec3(0.150, 0.137, 0.119);
void cliffSide(vec2 q, vec2 gx, vec2 gy, float near, float bold, float w, inout vec3 a, inout vec2 t, inout vec2 hh) {
  if (w > 0.012) {
    q /= CLIFF; gx /= CLIFF; gy /= CLIFF;
    vec2 q2 = q / COARSE + vec2(0.37, 0.11), gx2 = gx / COARSE, gy2 = gy / COARSE;
    vec3 a1 = textureGrad(tAlb, vec3(q, 6.0), gx, gy).rgb, d1 = textureGrad(tDat, vec3(q, 6.0), gx, gy).rgb;
    vec3 a2 = textureGrad(tAlb, vec3(q2, 6.0), gx2, gy2).rgb, d2 = textureGrad(tDat, vec3(q2, 6.0), gx2, gy2).rgb;
    a += mix(CLIFF_MEAN, a1, 0.35 + 0.65 * near) * mix(vec3(1.0), min(a2 / CLIFF_MEAN, vec3(1.7)), 0.7 * bold) * w;
    t = (d1.xy * 2.0 - 1.0) * (0.3 + 0.75 * near) + (d2.xy * 2.0 - 1.0) * 1.05 * bold;
    hh += vec2(d1.z, d2.z) * w;
  }
}
void cliffLayer(vec3 p, vec3 N, float lay, float face, float dist, float far, inout vec3 alb, inout vec3 nrm, inout float hgt, inout float rgh, out float big) {
  vec3 q = vec3(p.x, lay, p.z), px = dFdx(p), py = dFdy(p), qx = dFdx(q), qy = dFdy(q);
  vec3 bw = abs(N); bw.y *= 0.9 * (1.0 - face); bw *= bw; bw *= bw; bw.xz *= bw.xz / max(bw.x + bw.z, 1e-4);
  bw /= dot(bw, vec3(1.0)); bw *= step(0.012, bw); bw /= dot(bw, vec3(1.0));
  float near = 1.0 - smoothstep(12.0, 90.0, dist), bold = 0.45 + 0.55 * smoothstep(3.0, 25.0, dist);       // (close to, the large one is only a blur)
  vec3 a = vec3(0.0), dy = vec3(0.5); vec2 tx = vec2(0.0), tz = vec2(0.0), hh = vec2(0.0);
  cliffSide(q.zy, qx.zy, qy.zy, near, bold, bw.x, a, tx, hh);
  cliffSide(q.xy, qx.xy, qy.xy, near, bold, bw.z, a, tz, hh);
  plainRock(p.xz, px.xz, py.xz, 0.35 + 0.5 * far, bw.y, a, dy);
  vec2 ty = (dy.xy * 2.0 - 1.0) * LNORM[0];
  hh += vec2(dy.z, 0.5) * bw.y;
  big = hh.y;
  alb += a; nrm += vec3(0.0, tx.y, tx.x) * bw.x + vec3(ty.x, 0.0, ty.y) * bw.y + vec3(tz.x, tz.y, 0.0) * bw.z;
  hgt += mix(hh.x, hh.y, 0.35); rgh += LROUGH[0];
}

// The same broken rock for whatever has a shape of its own (boulders, and caves inside and out): from all three sides, finer, as
// it's seen from close by, with only the color of the large copy, so that it doesn't repeat.
const float STONE = 5.0;                      // m to a repeat
void rockSide(vec2 q, vec2 gx, vec2 gy, float w, inout vec3 a, inout vec3 d) {
  if (w > 0.012) {
    q /= STONE; gx /= STONE; gy /= STONE;
    vec3 a2 = textureGrad(tAlb, vec3(q / COARSE + vec2(0.37, 0.11), 6.0), gx / COARSE, gy / COARSE).rgb;
    a += textureGrad(tAlb, vec3(q, 6.0), gx, gy).rgb * mix(vec3(1.0), min(a2 / CLIFF_MEAN, vec3(1.7)), 0.6) * w;
    d = textureGrad(tDat, vec3(q, 6.0), gx, gy).rgb;
  }
}
void rockLayer(vec3 p, vec3 N, float bold, inout vec3 alb, inout vec3 nrm, inout float hgt, inout float rgh) {
  vec3 px = dFdx(p), py = dFdy(p);
  vec3 bw = pow(abs(N), vec3(6.0)); bw /= dot(bw, vec3(1.0));
  bw *= step(0.012, bw); bw /= dot(bw, vec3(1.0));
  vec3 a = vec3(0.0), dx = vec3(0.5), dy = vec3(0.5), dz = vec3(0.5);
  rockSide(p.zy, px.zy, py.zy, bw.x, a, dx);
  rockSide(p.xz, px.xz, py.xz, bw.y, a, dy);
  rockSide(p.xy, px.xy, py.xy, bw.z, a, dz);
  vec2 tx = (dx.xy * 2.0 - 1.0), ty = (dy.xy * 2.0 - 1.0), tz = (dz.xy * 2.0 - 1.0);
  alb += a; nrm += (vec3(0.0, tx.y, tx.x) * bw.x + vec3(ty.x, 0.0, ty.y) * bw.y + vec3(tz.x, tz.y, 0.0) * bw.z) * bold;
  hgt += dx.z * bw.x + dy.z * bw.y + dz.z * bw.z; rgh += LROUGH[0];
}

// What stone looks like from afar: tilted beds of different rock, dark streaks where water runs down the
// faces, moss on the ledges low down, paler and barer toward the tops. hgt: the rock's own relief (its
// cracks are darker); boulder: 1 for loose stones, which have no beds of their own. The beds don't only differ in color: the
// hard ones stand out and the soft ones are worn back, so nrm leans up on a ledge and down where rock hangs over.
float bed(float x) { float i = floor(x), f = fract(x); return mix(fract(sin(i * 127.1) * 43758.5), fract(sin((i + 1.0) * 127.1) * 43758.5), smoothstep(0.32, 0.68, f)); }
// how far up through the beds a spot is, gently tilted and bent (by blurred noise: the sharp kind would scramble them)
// (blended here and not by the graphics card, which does it in 256 steps: spread over 60 m of bend, each was a shift of some cm in the rock at arm's length)
float layAt(vec3 p) {
  ivec2 n = textureSize(tDat, 5).xy;
  vec2 u = p.xz / 700.0 * vec2(n) - 0.5, f = fract(u);
  ivec2 a = ivec2(floor(u)) & (n - 1), b = (a + 1) & (n - 1);
  float bend = mix(mix(texelFetch(tDat, ivec3(a, 2), 5).b, texelFetch(tDat, ivec3(b.x, a.y, 2), 5).b, f.x), mix(texelFetch(tDat, ivec3(a.x, b.y, 2), 5).b, texelFetch(tDat, ivec3(b, 2), 5).b, f.x), f.y);
  return p.y + dot(p.xz, vec2(0.085, -0.052)) + (bend - 0.5) * 60.0;
}
vec3 rockColor(vec3 alb, vec3 p, vec3 N, float lay, float upness, float hgt, float macro, float macro2, float dist, float boulder, inout vec3 nrm, out float moss) {
  float steepK = smoothstep(0.12, 0.45, 1.0 - upness) * (1.0 - boulder);
  // the thin beds fade out before they are too small to draw
  float warp2 = textureLod(tDat, vec3(p.xz / 160.0 + 0.3, 1.0), 4.0).b - 0.5, fine = 1.0 - smoothstep(250.0, 900.0, dist);
  // (no macro2 here: read straight down, it would only draw teeth down a face; lay has the rock's own breaks in it)
  float s = lay + warp2 * 16.0;
  float thick = bed(s / 31.0), mid = bed(s / 9.5 + 17.0), thin = bed(s / 2.3 + 41.0);
  vec3 stone = mix(vec3(0.62, 0.56, 0.55), vec3(1.25, 1.1, 0.92), thick);
  stone = mix(stone, vec3(1.28, 0.8, 0.56), smoothstep(0.6, 0.9, mid) * 0.65);                     // rust
  stone = mix(stone, vec3(1.42, 1.34, 1.2), smoothstep(0.78, 0.95, bed(s / 14.0 + 5.0)) * 0.55);   // pale limestone
  stone *= 1.0 + (thin - 0.5) * 0.3 * fine * (1.0 - boulder);
  if (boulder < 0.5) {               // how steeply the face leans out (+) or lies back (-) from bed to bed, m to the m
    float lean = (bed((s + 0.4) / 9.5 + 17.0) - bed((s - 0.4) / 9.5 + 17.0)) * 2.4 + (bed((s + 0.2) / 2.3 + 41.0) - bed((s - 0.2) / 2.3 + 41.0)) * 1.1 * fine * smoothstep(0.1, 0.75, thick) * smoothstep(0.35, 0.8, steepK * (1.0 - upness) * 1.4);      // (the thin ones only in some beds, and on real faces: everywhere, they were stripes)
    lean *= steepK * clamp(1.0 + warp2 * 3.0, 0.3, 1.5);          // more here, less there
    nrm.y -= clamp(lean, -0.9, 0.9);
    alb *= 1.0 - 0.5 * clamp(lean, 0.0, 0.9);
  }
  alb *= mix(vec3(1.0), stone, mix(steepK, 0.8, boulder));                // (a boulder is of the beds about it: it fell from them)
  // streaks, seen from the two sides, long down the face; in patches, or they read as pinstripes
  vec2 sw = N.xz * N.xz; sw /= max(sw.x + sw.y, 1e-4);
  float st = textureLod(tDat, vec3(p.z / 190.0, p.y / 2600.0, 1.0), 4.0).b * sw.x + textureLod(tDat, vec3(p.x / 190.0, p.y / 2600.0, 1.0), 4.0).b * sw.y;
  float streak = smoothstep(0.5, 0.64, st + warp2 * 0.9 + (macro2 - 0.5) * 0.12) * steepK * smoothstep(0.35, 0.75, 1.0 - upness);
  alb *= mix(vec3(1.0), vec3(0.5, 0.5, 0.54), streak * 0.55);
  alb *= 1.0 + boulder * 1.1 * smoothstep(0.1, -0.7, N.y);              // the light that rock below throws up at the underside of a ledge
  alb *= 0.86 + 0.24 * hgt;              // (its hollows are dark already: cliff.py)
  alb = mix(alb, vec3(dot(alb, vec3(0.333))) * vec3(1.3, 1.27, 1.22), smoothstep(260.0, 620.0, p.y + (macro - 0.5) * 120.0) * 0.5);
  // on a face it only takes hold on the ledges
  float hold = mix((hgt - 0.5) * 0.2 + 0.3 * clamp(nrm.y, 0.0, 0.6) - 0.12 * steepK, (hgt - 0.5) * 1.1 - 0.12, boulder);
  moss = smoothstep(0.42, 0.72, upness + hold + (macro2 - 0.5) * 0.4) * (1.0 - smoothstep(230.0, 420.0, p.y)) * smoothstep(3.0, 9.0, p.y) * (1.0 - 0.45 * boulder);
  return mix(alb, vec3(0.05, 0.078, 0.022) * (0.6 + 0.9 * hgt), moss * 0.75);
}

// What lives on a rock the sea washes lies in bands, each as high as it can stand the air or as low as it's left alone: weed at the
// water's edge, then pale barnacles with dark mussels in the cracks, over them a black stripe of lichen where only the splash reaches,
// and above that the bare stone, paled by salt and by the birds, with a little orange lichen. Their edges go up and down with the rock's hollows.
void tideBands(vec3 p, vec3 N, float hgt, float macro2, float dist, float k, inout vec3 alb, inout float rgh) {
  float a = texture(tDat, vec3(p.xz / 5.3, 1.0)).b, b = texture(tDat, vec3(mat2(0.8, -0.6, 0.6, 0.8) * p.xz / 1.35, 2.0)).b, c = texture(tDat, vec3(p.xz / 23.0 + 0.2, 1.0)).b;
  float h = p.y + (a - 0.5) * 0.4 + (c - 0.5) * 0.9 - (hgt - 0.5) * 0.25 + (1.0 - N.y) * 0.25;
  vec3 stone = mix(alb, vec3(dot(alb, vec3(0.333))) * vec3(1.1, 1.05, 0.96), 0.45) * 1.25;
  float high = smoothstep(1.5, 2.6, h);
  stone = mix(stone, vec3(0.5, 0.48, 0.42), high * smoothstep(0.55, 0.8, b * 0.5 + c * 0.5) * 0.45);
  stone = mix(stone, vec3(0.42, 0.2, 0.035), smoothstep(1.3, 1.8, h) * smoothstep(0.62, 0.74, a * 0.6 + b * 0.4) * 0.5);
  vec3 black = vec3(0.058, 0.046, 0.030) * (0.7 + 0.7 * hgt);
  vec3 shells = mix(vec3(0.235, 0.215, 0.175), vec3(0.052, 0.045, 0.036), smoothstep(0.46, 0.66, a * 0.7 + (1.0 - hgt) * 0.3) * 0.85) * (0.6 + 0.6 * hgt);
  vec3 weed = mix(vec3(0.05, 0.042, 0.013), vec3(0.115, 0.088, 0.024), b) * (0.6 + 0.7 * hgt);
  vec3 on = mix(weed, shells, smoothstep(-0.05, 0.2, h));
  on = mix(on, black, smoothstep(0.42, 0.6, h));
  on = mix(on, stone, smoothstep(1.0, 1.45, h) * 0.55 + smoothstep(1.3, 2.1, h) * 0.45);
  alb = mix(alb, on, k);
  rgh = mix(rgh, mix(0.62, 0.9, smoothstep(0.3, 1.4, h)), k);
}

// the larger shape of a blend: heights of the two layers decide which shows through
float hb(float t, float ha, float hb2) { return clamp((t - 0.5) * 3.0 + 0.5 + (hb2 - ha) * 0.9 * t * (1.0 - t) * 4.0, 0.0, 1.0); }

Ground ground(vec3 p, vec3 N, vec4 surf, vec4 wetHint, float turf, float dist, float steep) {
  float far = smoothstep(15.0, 220.0, dist);
  float macro = texture(tDat, vec3(p.xz / 330.0, 2.0)).b;                  // slow variation
  float macro2 = texture(tDat, vec3(p.xz / 97.0 + 0.5, 1.0)).b;
  float slope = 1.0 - N.y;
  float h = p.y;
  float forest = surf.x, shingle = min(surf.y, 1.0), dry = surf.z;
  float skerry = clamp(surf.y - 1.0, 0.0, 1.0);             // a rock the sea washes (skerries.js): bare all over, however flat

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
  rock = max(rock, smoothstep(0.25, 0.7, skerry));
  rock = max(rock, smoothstep(360.0, 540.0, h + (macro - 0.5) * 120.0) * 0.85);
  // snow: what fresh snow lies at this height, thinner here and thicker there while it's thin (hb() shows it in the
  // hollows first), and the old snow on the tops
  float hs = h + (macro - 0.5) * 90.0;
  float snow = mix(uSnow.x, uSnow.y, clamp(hs / SNOW_1, 0.0, 1.0));
  snow = mix(snow, uSnow.z, clamp((hs - SNOW_1) / (SNOW_2 - SNOW_1), 0.0, 1.0));
  snow = mix(snow, uSnow.w, clamp((hs - SNOW_2) / (SNOW_3 - SNOW_2), 0.0, 1.0));
  snow = clamp(snow + (macro2 - 0.5) * 1.6 * snow * (1.0 - snow), 0.0, 1.0) * smoothstep(0.0, 4.0, h);
  snow = max(snow, smoothstep(OLD_SNOW - 30.0, OLD_SNOW + 30.0, hs));
  snow *= (1.0 - smoothstep(0.45, 0.68, slope)) * (1.0 - cliff);

  vec3 alb = vec3(0.0), nrm = vec3(0.0); float hgt = 0.0, rgh = 0.0;
  float wF = forest * (1.0 - beach);
  float wG = (1.0 - forest) * (1.0 - beach);
  float wS = beach * (1.0 - shingle), wSh = beach * shingle;
  // streams and lakes: gravel along their edges and over their beds
  float bank = clamp(max(wetHint.x, smoothstep(-0.1, 0.4, wetHint.y)), 0.0, 1.0) * (1.0 - beach);
  wF *= 1.0 - bank; wG *= 1.0 - bank; wSh += bank;
  float open = 1.0 - step(0.8, rock);                       // (from there on hb() has rock cover all of it)
  flatLayer(1, p.xz, far, alb, nrm, hgt, rgh, wG * open);
  flatLayer(2, p.xz, far, alb, nrm, hgt, rgh, wF * open);
  flatLayer(3, p.xz, far, alb, nrm, hgt, rgh, wS * open);
  flatLayer(4, p.xz, far, alb, nrm, hgt, rgh, wSh * open);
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
    float loose = step(0.01, steep), big = 0.5, lay = layAt(p);
    if (steep > 0.01) rockLayer(p, N, 0.9, alb2, nrm2, hgt2, rgh2);       // (a constant: one or the other is compiled)
    else {
      cliffLayer(p, N, lay, face, dist, far, alb2, nrm2, hgt2, rgh2, big);
      if (skerry > 0.01) {                     // cracked and blocky all over, on the flat too
        vec3 a4 = vec3(0.0), n4 = vec3(0.0); float h4 = 0.0, r4 = 0.0, k4 = 0.7 * smoothstep(0.3, 0.8, skerry);
        rockLayer(p, N, 1.25, a4, n4, h4, r4);
        alb2 = mix(alb2, a4, k4); nrm2 = mix(nrm2, n4, k4); hgt2 = mix(hgt2, h4, k4);
      }
    }
    alb2 *= mix(vec3(0.95, 0.91, 0.85), vec3(1.0, 0.9, 0.78), macro);   // warm grey-brown stone
    float mossy;
    alb2 = rockColor(alb2, p, N, lay + (big - 0.5) * 2.0, min(N.y, 1.0 - 0.7 * face), hgt2, macro, macro2, dist, loose, nrm2, mossy);
    nrm2 /= mix(1.0, 1.0 - far * 0.6, 1.0 - loose);         // what relief a cliff has is seen from far off (it's faded below, with the rest)
    rgh2 = mix(rgh2, 0.95, mossy);
    if (skerry > 0.01) tideBands(p, N, hgt2, macro2, dist, smoothstep(0.3, 0.8, skerry), alb2, rgh2);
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
  // the herring's eggs, washed up in a pale line as high as the waves have reached, with bits of torn weed in it
  vec3 ddx = dFdx(p), ddy = dFdy(p);
  if (uEggs > 0.0 && h > 0.3 && h < 1.5) {
    vec2 at = (p.xz - uMilt.xy) / uMilt.z;
    float heavy = at.x > 0.0 && at.y > 0.0 && at.x < 1.0 && at.y < 1.0 ? textureLod(tShore, at, 0.0).g : 0.0;
    if (heavy > 0.05) {
      float a = 0.5 + 0.5 * sin(p.x * 0.11 + 1.7 * sin(p.z * 0.07)) * sin(p.z * 0.13 + 1.3 * sin(p.x * 0.05)), b = 0.5 + 0.5 * sin(p.x * 0.73 + 2.1 * sin(p.z * 0.31)) * sin(p.z * 0.67 + 1.9 * sin(p.x * 0.27)), c = textureGrad(tDat, vec3(p.xz / 0.9, 1.0), ddx.xz / 0.9, ddy.xz / 0.9).b;
      float line = 0.70 + 0.16 * (a - 0.5) + 0.05 * (b - 0.5), steep = max(length(N.xz) / max(N.y, 0.3), 0.03), off = (h - line) / steep;      // m up the beach from it
      float wide = (0.05 + 0.17 * smoothstep(0.25, 0.9, b)) * heavy * uEggs;
      vec2 q = p.xz / 0.13; vec2 q0 = floor(q), q1 = fract(q); float near = 9.0;      // it lies in clumps, some run together
      for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(float(i), float(j)), r_ = fract(sin(vec2(dot(q0 + g, vec2(127.1, 311.7)), dot(q0 + g, vec2(269.5, 183.3)))) * 43758.5453); near = min(near, length(g + r_ - q1) / (0.45 + 0.6 * r_.x)); }
      float far_ = smoothstep(0.03, 0.16, length(ddx) + length(ddy)), clump = mix(smoothstep(0.85, 0.55, near), 0.6, far_);
      float pile = smoothstep(wide, wide * 0.5, abs(off) + 0.2 * (c - 0.5)) * mix(clump, 1.0, 0.25), thin_ = clump * smoothstep(0.7, 0.1, abs(off + 0.3)) * 0.4 * uEggs * smoothstep(0.3, 0.7, heavy) * smoothstep(0.35, 0.7, a);
      float weed = smoothstep(0.52, 0.62, textureGrad(tDat, vec3(p.xz / 0.55, 2.0), ddx.xz / 0.55, ddy.xz / 0.55).b) * smoothstep(wide + 0.35, wide * 0.7, abs(off - 0.18)) * heavy * uEggs;
      alb = mix(alb, vec3(0.115, 0.095, 0.035), weed * 0.85);
      float lay = max(pile * (1.0 - 0.6 * weed), thin_);
      alb = mix(alb, vec3(0.70, 0.64, 0.47), lay * 0.85); rgh = mix(rgh, 0.45, lay);
    }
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

  // rain: everything darker, and glossier; turf and forest floor hardly that, or they'd mirror a pale sky all over and
  // look snowed on
  alb *= 1.0 - uWet * 0.32 * (1.0 - snow);
  rgh = mix(rgh, rgh * mix(0.45, 0.85, clamp(wG + wF, 0.0, 1.0) * (1.0 - r)), uWet * (1.0 - snow));

  vec3 n = normalize(N + nrm * (1.0 - far * 0.6) * (1.0 - canopy));
  // rock's bumps lean toward the light only as far as the land under them can see it: on a face turned from the sun they'd catch
  // light that the shadow map stops only here and there, in patches that flickered as one walked by
  float lit = smoothstep(-0.12, 0.2, dot(N, uToLight));
  n = normalize(n - uToLight * max(dot(n, uToLight) - lit, 0.0) * r * (1.0 - snow));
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
  Object.assign(shader.uniforms, terrainUniforms, shoreUniforms, { tShore: miltUniforms.tShore, uMilt: miltUniforms.uMilt, uEggs: miltUniforms.uEggs }, { uTime: atmos.uTime, uToLight: atmos.uLightDir }, terrain ? { ...mouthUniforms, ...caveUniforms } : {});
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
    .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gr.normal, 0.0)).xyz);')
    // a skerry's dark rock lies flat, and the painted look has no dark ink by day but blues and greens: marked for the browns and grays of animals' coats (motion.js)
    .replace('#include <dithering_fragment>', '#include <dithering_fragment>\npc_motion.a = smoothstep(1.3, 1.8, vSurf.y) * smoothstep(0.2, 0.6, vWPos.y);');
}
