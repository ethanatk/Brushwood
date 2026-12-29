// The painted look: a park-poster print made from the finished picture (after tone mapping, so it
// works on the colours as shown). Built from what makes those posters, and the games that borrow from
// them (Firewatch, The Long Dark), read as they do:
//
//   shapes    a Kuwahara filter (eight overlapping wedges of a disc) flattens texture into dabs of one
//             colour with crisp edges; the dabs grow with distance, so far land simplifies into shapes
//   haze      Firewatch-style coloured fog: near, mid and far ridges each take their own tone, so the
//             land reads as stacked layers. The fading itself, and the mist in the valleys, are in the
//             picture already (atmosphere.js, "layered haze"); here it only takes the poster's inks,
//             from a gradient by distance
//   tones     lightness falls in a few flat steps (fewer far off: the far layers are near-flat)
//   inks      every colour is pulled toward the nearest of a small set of inks, as a screen print has
//             one ink per screen; the inks (and the haze) change with the sun: day, golden hour, dusk,
//             night. Shadows are coloured inks, never black
//   keylines  optional thin lines in the darkest ink, only on big silhouettes (a ridge on the sky)
//   paper     paper grain, and ink laid a little heavier in some places than others
//
// The first version (light bands, a cool/warm grade, black outlines over a photo-like picture) is
// tagged painted-v1 in git.
//
// Switch: `enabled`. Settings: `settings` (read every frame).
import { CAVE_GLSL, caveUniforms } from './caveDark.js';
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { atmos, haze, lighting } from './atmosphere.js';
import { LAMPS, LIT, fireUniforms } from './fireLight.js';
import { lens } from './lens.js';
import { whales } from './motion.js';
import { MILT_GLSL, miltBlots, miltUniforms } from './milt.js';

const INKS = 20;                  // the look's 18, and two for grey weather (GREY_INKS)
const FIRE_INKS = ['#8e1f10', '#d9481c', '#f5862a', '#ffc04a', '#fff0bd'];   // flames, whatever the hour
const EMBER_INKS = ['#20130f', '#472313', '#7c3d1b', '#b5642c', '#dd9a52', '#f4cf93', '#a3200e', '#ee4a16'];   // and what they light, as far as the light goes
const TORCH_INKS = ['#141a1a', '#26321f', '#465628', '#74803c', '#a9a45c', '#ddcb92', '#f8ecc8', '#4a3524', '#80603e', '#b8946a', '#8a8674', '#c4bda6'];     // what a flashlight shows at night: the land's own greens and earths, warm
const CAVE_INKS = ['#0a0c11', '#14161c', '#221f22', '#352e2b', '#4d4238', '#6a5844', '#8a7354', '#ab9270', '#cfb992', '#eee2c6', '#1b2931', '#30444f', '#567079', '#8c5a30', '#bb8344', '#a8402c'];     // in a cave, by whatever light is brought there: stone and umber, slate for its water
const COAT_INKS = ['#17130f', '#2a211a', '#40342a', '#5a4a3b', '#77634f', '#937d64', '#b09a7e', '#cdbba0', '#ebe2d0', '#4b4742', '#7d766c'];     // animals' coats: the day's inks have no dark brown, and turned a pale one salmon, a dark one moss green, and the shade on either navy
const PLUME_INKS = ['#0f1013', '#1c1e22', '#2e3136', '#474b51', '#6c7177', '#979b9f', '#c0c3c3', '#e4e4de', '#f8f5ec', '#e0a72e', '#b9822a', '#cf8f86', '#a9655c', '#a8402c'];     // birds that are black, gray and white, with what color there is on their bills and feet: a raven came out brown, and a gull's back sky blue
const SONG_INKS = ['#101012', '#1f2024', '#3d434b', '#5f6973', '#8a949c', '#c3c6c4', '#f6f3ea', '#a8621f', '#d9862c', '#efae5c', '#b48a58', '#7e3f25', '#ad6240', '#8a7a66'];     // the bright ones of the woods, slate and orange and chestnut (as many as the last)
const SEAL_INKS = ['#121213', '#232221', '#383633', '#524f4a', '#716d65', '#938e84', '#b7b2a6', '#d8d4c8', '#f3f0e6', '#4a3b2b', '#6e5a42', '#957b5a', '#b99d74', '#dac39b'];     // a seal's grays are warm, and some are tawny: the deer's inks turned them blue in the shade, the birds' turned the tawny ones gray (as many again)
const SQUIRREL_INKS = ['#14110f', '#2a251c', '#50291a', '#6b3820', '#86462a', '#9f5a32', '#bd8655', '#423c2d', '#665a43', '#8f805d', '#b7a27a', '#dccdac', '#f5efdf', '#8b8479'];     // a red squirrel's rust and olive: the others' inks turned it gray in the shade (as many again)
const OWL_INKS = ['#15120f', '#2b221b', '#41342a', '#594838', '#735e49', '#8f7a62', '#a89a85', '#c8beab', '#e2dbcc', '#f5f1e6', '#6e4a30', '#93683f', '#b98a58', '#6b645a'];     // a great horned owl's grays, browns, buff and tawny: the others' made its throat lavender, or all of it gray or orange (as many again)
const DUCK_INKS = ['#0f1013', '#2b2238', '#2f3b4e', '#475975', '#6d819b', '#5f6264', '#94989a', '#c3c5c3', '#f6f4ec', '#8a3c22', '#b05a34', '#43332b', '#6f594a', '#dd9c2c'];     // the sea ducks: slate blue and chestnut, a purple head, a hen's browns, a golden eye: the small birds' made the one gray and the other orange (as many again)
const GOAT_INKS = ['#121213', '#25262a', '#3d3f45', '#595c64', '#787b84', '#979aa2', '#b3b6bb', '#ccced0', '#e4e2da', '#f7f3e8', '#7d6b53', '#a8957a', '#cbbb9f', '#e9dfc8'];     // a mountain goat's white, with cool shade and a little cream and yellow in it, on gray rock: any of the others' made it pink, tawny or blue
const LION_INKS = ['#15110d', '#2b2019', '#463424', '#64492f', '#85633f', '#a67f52', '#c29c6b', '#d8b98a', '#ead5ae', '#f5ead0', '#3a3330', '#6b5d4e', '#8f8270', '#b5a892'];     // a sea lion's buff and tawny (sealion.json `inks`): the deer's and the seal's turned them khaki
const WHALE_INKS = ['#0e1114', '#1a1f25', '#272e36', '#37414b', '#4c5864', '#677480', '#8795a0', '#a9b5bd', '#c9d1d4', '#e6e9e6', '#f8f8f2', '#5a4a46', '#8a716a', '#b3a596'];     // a humpback's black, and the white of its flippers and flukes (humpback.json `inks`): the seal's and the sea lion's turned its back tan
const BEAR_INKS = ['#3c2a1f', '#483427', '#574131', '#664f3d', '#785f4b', '#90745c', '#aa8f70', '#c3ae92', '#dccfb1', '#4f453b', '#786b5c'];     // a brown bear's (bear.json `inks`): in the deer's he was black on his shaded side
const ORCA_INKS = ['#0b0d10', '#14181c', '#20262b', '#2f373d', '#465058', '#68727a', '#8a9399', '#abb3b6', '#cdd2d2', '#e8eae6', '#fbfaf4', '#6b4a34', '#c58a5e', '#eebd92'];     // an orca's black and white, and the pinkish orange of the calf's (orca.json `inks`): the humpback's gave its back a pink sheen
/** '#rrggbb' → [r, g, b], sRGB 0..1 as written (THREE.Color would turn it linear). */
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
// Inks and haze for four lights. Haze: [colour, how much] at the mid, far and horizon distances.
const LOOKS = {
  day: {
    inks: ['#1f3b33', '#2e5a43', '#5f8048', '#a3b07a', '#d9a648', '#e8d3a2', '#b48a66', '#a39282',
      '#4f6f8f', '#8cb7d1', '#cfe3e6', '#f4ecd6', '#34405e', '#2f6f78', '#c4c9c6', '#f7f5ee', '#8f9aa5', '#5b86a6'],
    haze: [['#7fa3a6', 0.16], ['#a5c2c9', 0.45], ['#cfe0e2', 0.82]],
    milt: ['#3c7480', '#629fa5', '#8cbfbc', '#b1d5ce', '#d9e9e1'],
    gain: [1.0, 1.1],
  },
  golden: {
    inks: ['#243530', '#36503a', '#6b7a3e', '#d39a42', '#e88a4a', '#f2b88a', '#b85a3c', '#7a4a3a',
      '#5a3f5e', '#8a7aa6', '#e6a39a', '#f8dcb4', '#2f2f52', '#2f5f68', '#d6c4b8', '#fbeee0', '#9a8f9c', '#6f86a0'],
    haze: [['#b38a80', 0.16], ['#d9a08e', 0.42], ['#f3c79e', 0.75]],
    milt: ['#3f7672', '#6f9f92', '#a3bfa8', '#cfd6b8', '#f0e6cc'],
    gain: [1.15, 1.35],
  },
  dusk: {
    inks: ['#1f2238', '#2f3550', '#4a4a6a', '#6f5a7a', '#a0607a', '#d9806a', '#f0a070', '#f6d0a0',
      '#3a4f6a', '#6a7fa0', '#2a2a40', '#8f6f8f', '#c7a6b8', '#2d4a55', '#b9aab6', '#f3e3dc', '#8a7f95', '#58607e'],
    haze: [['#5f5577', 0.2], ['#9a7890', 0.5], ['#e09a88', 0.82]],
    milt: ['#4f7f8c', '#6c9ba6', '#90b6bb', '#b4cac9', '#d9dad0'],
    gain: [1.15, 1.3],
  },
  night: {
    inks: ['#0f1626', '#18233a', '#22324f', '#2f4466', '#3f5a80', '#5a7aa0', '#8aa6c6', '#c8d6e6',
      '#1a2a2a', '#26403f', '#e8d8a8', '#f0a860', '#334a5a', '#101c1c', '#9fb0c0', '#dfe6ee', '#56657a', '#2c3e58'],
    haze: [['#1c2a44', 0.22], ['#2a3d5e', 0.5], ['#3d5478', 0.8]],
    milt: ['#152530', '#223a48', '#345565', '#527888', '#86a8b2'],
    gain: [1.05, 1.15],
  },
};
// Two more inks for each light: under a clear sky, copies of its sea blues; as the sky greys over, they turn to
// slate, so that grey water (and a grey day) has an ink of its own rather than being pulled to blue.
const GREY_INKS = {
  day: [['#34405e', '#3d4549'], ['#4f6f8f', '#646d72']],
  golden: [['#2f2f52', '#463f42'], ['#6f86a0', '#70686b']],
  dusk: [['#2a2a40', '#33343f'], ['#3a4f6a', '#555463']],
  night: [['#18233a', '#151a20'], ['#2f4466', '#272e37']],
};
for (const [k, L] of Object.entries(LOOKS)) { L.inks = L.inks.map(hex); L.milt = L.milt.map(hex); L.haze = L.haze.map(([c, a]) => [hex(c), a]); L.grey = GREY_INKS[k].map(([a, b]) => [hex(a), hex(b)]); }
const mix3 = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const smooth = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };

export class PaintPass extends Pass {
  /** depth: () => the scene's depth texture (log depth). fire: () => the flames on their own (firePass.js), or null.
   *  motion: () => the scene's motion image, whose spare channel marks animals (motion.js). */
  constructor(camera, depth, fire = () => null, motion = () => null) {
    super();
    this.camera = camera; this.depth = depth; this.fire = fire; this.motion = motion;
    this.settings = { brush: 1.15, haze: 0.9, tones: 0.15, inks: 1.25, lines: 0.15, paper: 0.95 };
    this.fireGain = 1;                  // how much to turn the flames' own light up by, to see them as shown
    this.under = 0;                     // how used the eyes are to the dark of a cave, 0..1
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        tColor: { value: null }, tDepth: { value: null },
        uLogFar: { value: 1 }, uSize: { value: new THREE.Vector2(1, 1) },
        ...miltUniforms, tBlots: miltBlots, uTime: atmos.uTime, uMiltInk: { value: Array.from({ length: 5 }, () => new THREE.Vector3()) },
        uBrush: { value: 1 }, uHaze: { value: 1 }, uTones: { value: 1 }, uInkMix: { value: 1 }, uLines: { value: 0.5 }, uPaper: { value: 1 },
        uInk: { value: Array.from({ length: INKS }, () => new THREE.Vector3()) },
        uHazeCol: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
        uGain: { value: new THREE.Vector2(1, 1) },
        tFire: { value: null }, uFireOn: { value: 0 }, uDark: { value: 0 }, uFireInk: { value: FIRE_INKS.map((c) => oklab(hex(c), new THREE.Vector3())) },
        uEmberInk: { value: EMBER_INKS.map((c) => oklab(hex(c), new THREE.Vector3())) }, uFireCount: fireUniforms.uFireCount, uFireAt: fireUniforms.uFireAt, uZoom: { value: 1 }, uLens: { value: new THREE.Vector2(1, 1) },
        uCoatInk: { value: COAT_INKS.map((c) => oklab(hex(c), new THREE.Vector3())) }, uBearInk: { value: BEAR_INKS.map((c) => oklab(hex(c), new THREE.Vector3())) }, uPlumeInk: { value: PLUME_INKS.map((c) => oklab(hex(c), new THREE.Vector3())) }, uSongInk: { value: SONG_INKS.map((c) => oklab(hex(c), new THREE.Vector3())) }, uSealInk: { value: SEAL_INKS.map((c) => oklab(hex(c), new THREE.Vector3())) }, uSquirrelInk: { value: SQUIRREL_INKS.map((c) => oklab(hex(c), new THREE.Vector3())) }, uOwlInk: { value: OWL_INKS.map((c) => oklab(hex(c), new THREE.Vector3())) }, uDuckInk: { value: DUCK_INKS.map((c) => oklab(hex(c), new THREE.Vector3())) }, uGoatInk: { value: GOAT_INKS.map((c) => oklab(hex(c), new THREE.Vector3())) }, uLionInk: { value: LION_INKS.map((c) => oklab(hex(c), new THREE.Vector3())) }, uWhaleInk: { value: WHALE_INKS.map((c) => oklab(hex(c), new THREE.Vector3())) }, uOrcaInk: { value: ORCA_INKS.map((c) => oklab(hex(c), new THREE.Vector3())) }, uCoat: { value: 0 }, uWhales: whales.uWhales, tMotion: { value: null },
        uTorchInk: { value: TORCH_INKS.map((c) => oklab(hex(c), new THREE.Vector3())) }, uTorch: { value: 0 }, uCaveInk: { value: CAVE_INKS.map((c) => oklab(hex(c), new THREE.Vector3())) }, uCamWorld: { value: new THREE.Matrix4() }, ...caveUniforms, uLampCount: fireUniforms.uLampCount, uLampAt: fireUniforms.uLampAt, uLampDir: fireUniforms.uLampDir,
      },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `
        #define INKS ${INKS}
        uniform sampler2D tColor; uniform highp sampler2D tDepth;
        uniform float uLogFar, uBrush, uHaze, uTones, uInkMix, uLines, uPaper; uniform vec2 uSize;
        uniform vec3 uInk[INKS];            // in Oklab
        uniform vec4 uHazeCol[3];           // sRGB, how much
        uniform vec2 uGain;                 // lightness, colourfulness
        uniform sampler2D tFire; uniform float uFireOn, uDark; uniform vec3 uFireInk[5];
        uniform vec3 uEmberInk[8]; uniform int uFireCount; uniform vec4 uFireAt[${LIT}]; uniform vec2 uLens; uniform float uZoom;   // zoom: how much binoculars magnify (lens.js); lens: half the view's width and height, 1 m off
        uniform vec3 uTorchInk[${TORCH_INKS.length}]; uniform float uTorch; uniform int uLampCount; uniform vec4 uLampAt[${LAMPS}], uLampDir[${LAMPS}];
        uniform vec3 uCoatInk[${COAT_INKS.length}], uBearInk[${COAT_INKS.length}], uPlumeInk[${PLUME_INKS.length}], uSongInk[${PLUME_INKS.length}], uSealInk[${PLUME_INKS.length}], uSquirrelInk[${PLUME_INKS.length}], uOwlInk[${PLUME_INKS.length}], uDuckInk[${PLUME_INKS.length}], uGoatInk[${PLUME_INKS.length}], uLionInk[${PLUME_INKS.length}], uWhaleInk[${PLUME_INKS.length}], uOrcaInk[${PLUME_INKS.length}]; uniform float uCoat, uWhales; uniform sampler2D tMotion;
        varying vec2 vUv;

        float viewZ(vec2 uv) { float d = texture2D(tDepth, uv).x; return d >= 1.0 ? 1e6 : exp2(d * uLogFar) - 1.0; }
        float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float vnoise(vec2 p) {
          vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
        }
        uniform vec3 uCaveInk[${CAVE_INKS.length}]; uniform mat4 uCamWorld;
        ${CAVE_GLSL}
        uniform float uTime; uniform vec3 uMiltInk[5];
        ${MILT_GLSL}
        // Oklab (Björn Ottosson): equal steps look equal, so lightness steps and "nearest ink" behave
        // as the eye expects
        vec3 toLinear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
        vec3 toSRGB(vec3 c) { c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
        vec3 toOklab(vec3 c) {
          vec3 l = vec3(0.4122214708 * c.r + 0.5363325363 * c.g + 0.0514459929 * c.b,
                        0.2119034982 * c.r + 0.6806995451 * c.g + 0.1073969566 * c.b,
                        0.0883024619 * c.r + 0.2817188376 * c.g + 0.6299787005 * c.b);
          l = pow(max(l, 0.0), vec3(1.0 / 3.0));
          return vec3(0.2104542553 * l.x + 0.7936177850 * l.y - 0.0040720468 * l.z,
                      1.9779984951 * l.x - 2.4285922050 * l.y + 0.4505937099 * l.z,
                      0.0259040371 * l.x + 0.7827717662 * l.y - 0.8086757660 * l.z);
        }
        vec3 fromOklab(vec3 c) {
          vec3 l = vec3(c.x + 0.3963377774 * c.y + 0.2158037573 * c.z,
                        c.x - 0.1055613458 * c.y - 0.0638541728 * c.z,
                        c.x - 0.0894841775 * c.y - 1.2914855480 * c.z);
          l = l * l * l;
          return vec3(4.0767416621 * l.x - 3.3077115913 * l.y + 0.2309699292 * l.z,
                      -1.2684380046 * l.x + 2.6097574011 * l.y - 0.3413193965 * l.z,
                      -0.0041960863 * l.x - 0.7034186147 * l.y + 1.7076147010 * l.z);
        }

        void main() {
          vec2 px = 1.0 / uSize;
          float zc = viewZ(vUv);
          bool sky = zc > 1e5;
          float far = sky ? 1.0 : smoothstep(120.0, 2500.0, zc / uZoom);

          // ---- shapes: Kuwahara over eight wedges; bigger dabs further off
          float spread = clamp(uSize.y / 720.0, 0.75, 2.0) * uBrush * mix(1.1, 2.2, far);
          vec3 col = texture2D(tColor, vUv).rgb;
          if (uBrush > 0.0) {
            vec3 m[8], s[8]; float wn[8];
            for (int k = 0; k < 8; k++) { m[k] = col; s[k] = col * col; wn[k] = 1.0; }
            for (int r = 1; r <= 3; r++) for (int a = 0; a < 16; a++) {
              float ang = (float(a) + 0.5 * float(r & 1)) * 0.3926991;
              vec2 dir = vec2(cos(ang), sin(ang));
              vec3 c = texture2D(tColor, vUv + dir * float(r) * spread * px).rgb, c2 = c * c;
              float g = exp(-float(r * r) / 8.0);
              for (int k = 0; k < 8; k++) {
                float th = float(k) * 0.7853982;
                float w = max(dot(dir, vec2(cos(th), sin(th))), 0.0);
                w = w * w * w * g;
                m[k] += c * w; s[k] += c2 * w; wn[k] += w;
              }
            }
            vec3 acc = vec3(0.0); float wsum = 0.0;
            for (int k = 0; k < 8; k++) {
              vec3 mk = m[k] / wn[k];
              float v = max(dot(s[k] / wn[k] - mk * mk, vec3(1.0)), 0.0);
              float w = 1.0 / pow(2e-4 + v, 2.0);
              acc += mk * w; wsum += w;
            }
            col = acc / wsum;
          }

          // flames: no haze of what's behind them, and inks of their own
          float fire = 0.0;
          if (uFireOn > 0.5) { vec3 f = texture2D(tFire, vUv).rgb; fire = smoothstep(0.12, 0.6, (f.r - f.b) * uFireOn); }

          // ---- haze: its colour from a gradient by distance (log scale: 150 m clear, ~700 m mid,
          // ~2.5 km far, 8 km the horizon)
          vec4 hz = vec4(0.0);                // the haze's ink (Oklab), how much
          if (!sky && uHaze > 0.0) {
            float t = clamp(log2(zc / 150.0) / log2(8000.0 / 150.0), 0.0, 1.0);
            vec4 h = t < 0.4 ? mix(vec4(uHazeCol[0].rgb, 0.0), uHazeCol[0], t / 0.4)
                   : t < 0.75 ? mix(uHazeCol[0], uHazeCol[1], (t - 0.4) / 0.35)
                   : mix(uHazeCol[1], uHazeCol[2], (t - 0.75) / 0.25);
            hz = vec4(toOklab(toLinear(h.rgb)), min(h.a * uHaze, 1.0) * (1.0 - fire));
          }

          vec3 lab = toOklab(toLinear(clamp(col, 0.0, 1.0)));
          lab.yz = mix(lab.yz, hz.yz, hz.w);
          lab.x = mix(lab.x, hz.x, hz.w * 0.3);
          lab.x = min(pow(lab.x, 0.85) * uGain.x, 1.0); lab.yz *= uGain.y;

          // ---- tones: flat lightness steps; fewer far off; the sky in finer bands
          if (uTones > 0.0) {
            float steps = sky ? 9.0 : mix(7.0, 3.5, far);
            float x = lab.x * steps, f = fract(x);
            float q = (floor(x) + smoothstep(0.42, 0.58, f)) / steps;
            lab.x = mix(lab.x, q, uTones * (sky ? 0.8 : 0.9));
          }

          // by firelight, warm inks join in, so light falls away through umber rather than flipping to blue
          float ember = 0.0, beside = 0.0;
          if (uFireCount > 0 && zc < 60.0) {
            vec3 at = vec3((vUv * 2.0 - 1.0) * uLens * zc, -zc);
            for (int i = 0; i < ${LIT}; i++) if (i < uFireCount) { vec3 to = uFireAt[i].xyz - at; float d2 = dot(to, to); ember += uFireAt[i].w * pow(max(1.0 - d2 / 676.0, 0.0), 2.0) / (0.5 * d2 + 2.0); beside = max(beside, smoothstep(1.3, 0.7, d2)); }
            ember = max(smoothstep(0.02, 0.6, ember * uDark), beside);       // the ring, its ash and soot, at any hour
          }

          // in a flashlight's beam (fireLight.js), the inks of what it lights, or the night's would turn its warm light blue
          float torch = 0.0;
          if (uLampCount > 0 && zc < 90.0) {
            vec3 at = vec3((vUv * 2.0 - 1.0) * uLens * zc, -zc);
            for (int i = 0; i < ${LAMPS}; i++) if (i < uLampCount && uLampDir[i].w > 0.5) {
              vec3 to = uLampAt[i].xyz - at; float d2 = dot(to, to), along = -dot(to, uLampDir[i].xyz) / max(sqrt(d2), 1e-3);
              torch += uLampAt[i].w * (0.10 * smoothstep(0.76, 0.90, along) + 0.90 * smoothstep(0.945, 0.984, along)) * smoothstep(8100.0, 2500.0, d2) / (0.35 * d2 + 30.0);
            }
            torch = smoothstep(0.1, 1.6, torch * uTorch) * smoothstep(-0.045, -0.015, lab.z);       // only what has taken its warm light: not water, nor the sky's blue
          }

          // how steep what's drawn here is: 0 level, 1 a wall, or the underside of something
          vec3 spot = (uCamWorld * vec4((vUv * 2.0 - 1.0) * uLens * min(zc, 1e5), -min(zc, 1e5), 1.0)).xyz, facing = cross(dFdx(spot), dFdy(spot));
          facing *= dot(facing, spot - uCamWorld[3].xyz) > 0.0 ? -1.0 : 1.0;
          float upright = sky ? 0.0 : smoothstep(0.85, 0.7, facing.y / max(length(facing), 1e-9));

          // ---- inks: pulled toward the nearest ink (hue and colourfulness mostly, lightness a little)
          if (uInkMix > 0.0) {
            float es[INKS], bd = 1e9;
            for (int k = 0; k < INKS; k++) {
              vec3 d = uInk[k] - lab;
              float e = d.x * d.x * 0.6 + dot(d.yz, d.yz) * 2.0;
              e += 10.0 * max(-dot(lab.yz, uInk[k].yz), 0.0);   // an ink of the opposite hue (warm for cool) is never near
              es[k] = e; bd = min(bd, e);
            }
            // halfway between two inks, a blend of both: a hard choice broke gentle changes (mist, lit
            // rock) into speckles and blobs
            vec3 best = vec3(0.0); float bw = 0.0;
            for (int k = 0; k < INKS; k++) { float w = exp((bd - es[k]) / 0.0022); best += uInk[k] * w; bw += w; }
            float turn = 0.0;                   // 1 where warm inks give way to cool: ease off there, or the light ends in a line
            if (ember > 0.0) {                  // a warm color may take an ember ink; cool ones (in the fire's shadow) keep their own
              vec3 eb = vec3(0.0); float ew = 0.0, ed = 1e9, en[8];
              for (int k = 0; k < 8; k++) { vec3 d = uEmberInk[k] - lab; en[k] = d.x * d.x + dot(d.yz, d.yz); ed = min(ed, en[k]); }
              for (int k = 0; k < 8; k++) { float w = exp((ed - en[k]) / 0.004); eb += uEmberInk[k] * w; ew += w; }
              float warm = smoothstep(-0.03, 0.05, lab.z);
              turn = 4.0 * warm * (1.0 - warm) * ember;
              best = mix(best / bw, eb / ew, ember * warm) * bw;
            }
            if (torch > 0.0) {
              vec3 tb = vec3(0.0); float tw = 0.0, td = 1e9, tn[${TORCH_INKS.length}];
              for (int k = 0; k < ${TORCH_INKS.length}; k++) { vec3 d = uTorchInk[k] - lab; tn[k] = d.x * d.x * 0.6 + dot(d.yz, d.yz) * 2.0; td = min(td, tn[k]); }
              for (int k = 0; k < ${TORCH_INKS.length}; k++) { float w = exp((td - tn[k]) / 0.004); tb += uTorchInk[k] * w; tw += w; }
              best = mix(best / bw, tb / tw, torch) * bw;
            }
            best /= bw;
            float caved = sky || uCave.w < 0.5 ? 0.0 : 1.0 - caveDay((uCamWorld * vec4((vUv * 2.0 - 1.0) * uLens * zc, -zc, 1.0)).xyz);
            if (caved > 0.0) {
              vec3 cb = vec3(0.0); float cw = 0.0, cd = 1e9, cn[${CAVE_INKS.length}];
              for (int k = 0; k < ${CAVE_INKS.length}; k++) { vec3 d = uCaveInk[k] - lab; cn[k] = d.x * d.x * 0.8 + dot(d.yz, d.yz) * 2.0; cd = min(cd, cn[k]); }
              for (int k = 0; k < ${CAVE_INKS.length}; k++) { float w = exp((cd - cn[k]) / 0.005); cb += uCaveInk[k] * w; cw += w; }
              best = mix(best, cb / cw, caved);
            }
            // the herring spawn's milt (milt.js) has inks of its own: the water where the cloud is (the sea marks it: ocean.js), but no animal and no sand
            if (uMilt.w > 0.0 && !sky && spot.y < 1.1) {
              float cloud = smoothstep(0.08, 0.5, miltAt(spot.xz, uTime).x) * max(step(0.5, texture2D(tMotion, vUv).b), smoothstep(-0.05, -0.25, spot.y)) * step(texture2D(tMotion, vUv).a - texture2D(tMotion, vUv).b, 0.5) * (1.0 - fire) * (1.0 - torch);
              if (cloud > 0.0) {
                vec3 mb = vec3(0.0); float mw = 0.0;
                for (int k = 0; k < 5; k++) { vec3 d = uMiltInk[k] - lab; float w = exp(-(d.x * d.x * 0.9 + dot(d.yz, d.yz)) / 0.004) + 1e-6; mb += uMiltInk[k] * w; mw += w; }
                best = mix(best, mb / mw, cloud);
              }
            }
            // a whale far out is a line or two of pixels, black on the sea. The picture has been evened out over many frames (taa.js), the marks are this one's alone: a pixel its edge
            // runs through is marked in one frame and not in the next, and was given the land's inks then, the nearest of them tan. So whatever is beside a mark keeps its own color
            float beside = 0.0;
            if (uWhales > 0.5) {
              for (int k = 0; k < 9; k++) { vec2 at = vec2(float(k % 3) - 1.0, float(k / 3) - 1.0); vec4 q = texture2D(tMotion, vUv + at / uSize); float n = q.a - q.b; if (n > 9.5) beside += (n > 230.0 ? n / 4000.0 : n / 200.0) / (1.0 + dot(at, at)); }
              beside = clamp(beside * 2.0, 0.0, 1.0); best = mix(best, vec3(lab.x, lab.y - 0.014 * smoothstep(0.35, 0.6, lab.x), lab.z * 0.92), beside);
            }
            float coat = 0.0, plume = 0.0, song = 0.0, seal = 0.0, rusty = 0.0, owl = 0.0, duck = 0.0, goat = 0.0, lion = 0.0, whale = 0.0, orca = 0.0, reef = 0.0, bear = 0.0;
            if (uCoat > 0.0) {
              vec4 mark = texture2D(tMotion, vUv); float m = mark.a - mark.b, kind = min(m, 9.0); whale = step(9.5, m); orca = step(230.0, m); bear = step(m, -0.01); reef = sky ? 0.0 : (1.0 - step(0.01, mark.b)) * step(m, 1.01);      // (a skerry's rock takes the deer's inks, and stands still)
              if (m > 0.01 && whale < 0.5 && abs(m - 5.0) > 0.01 && abs(m - 6.0) > 0.01 && abs(m - 7.0) > 0.01 && abs(m - 8.0) > 0.01) for (int k = 0; k < 9; k++) { vec4 q = texture2D(tMotion, vUv + vec2(float(k % 3) - 1.0, float(k / 3) - 1.0) / uSize); float n = q.a - q.b; if (n < 9.5) kind = max(kind, n); }      // at its edge a pixel is only partly it, and would be taken for another animal's: whose it is, the ones next to it know
              // (a whale far out is nowhere more than part of a pixel: its number is so high that any part of it is known for what it is, and says how much of the pixel it covers)
              plume = max(step(1.5, kind), whale); song = step(2.5, kind); seal = step(3.5, kind); lion = step(8.5, kind); goat = step(7.5, kind) - step(8.5, kind); duck = step(6.5, kind) - step(7.5, kind); owl = step(5.5, kind) - step(6.5, kind); rusty = step(4.5, kind) - step(5.5, kind);
              coat = clamp(bear > 0.5 ? -m : whale > 0.5 ? m / (orca > 0.5 ? 4000.0 : 200.0) : m / max(kind, 1.0), 0.0, 1.0) * uCoat * (1.0 - max(ember, torch * (1.0 - 0.75 * owl))) * (1.0 - caved); }
            if (whale > 0.5) coat *= 1.0 - 0.55 * smoothstep(0.28, 0.45, lab.x) * smoothstep(-0.008, -0.03, lab.z) * smoothstep(40.0, 90.0, zc / uZoom);          // (half sea, half back: gray looks tan on all that blue)
            if (coat > 0.0 && plume > 0.5) {
              if (rusty > 0.5) {                      // in the shade a squirrel's rust and olive are kept apart; the darkest of it, the black in its tail, is left alone
                float sh = coat * smoothstep(0.60, 0.34, lab.x) * smoothstep(0.20, 0.30, lab.x);
                lab.x += 0.03 * sh; lab.yz = (lab.yz + vec2(-0.020, 0.014) * sh) * mix(1.0, 2.6, sh);
              } else if (owl > 0.5 && torch > 0.0) {      // a flashlight bleached its browns and bars: less glare, and more between light and dark
                lab.x = mix(lab.x, clamp(0.5 + (lab.x - 0.79) * 1.6, 0.05, 0.94), torch * smoothstep(0.35, 0.65, lab.x));
              } else lab.x -= 0.10 * coat * smoothstep(0.60, 0.34, lab.x) * smoothstep(0.06, 0.22, lab.x);      // black is black: the sky's sheen on it isn't gray
              vec3 pb = vec3(0.0); float pw = 0.0, pd = 1e9, pn[${PLUME_INKS.length}];
              for (int k = 0; k < ${PLUME_INKS.length}; k++) { vec3 d = mix(mix(mix(mix(mix(mix(mix(mix(uPlumeInk[k], uSongInk[k], song), uSealInk[k], seal), uSquirrelInk[k], rusty), uOwlInk[k], owl), uDuckInk[k], duck), uGoatInk[k], goat), uLionInk[k], lion), mix(uWhaleInk[k], uOrcaInk[k], orca), whale) - lab; pn[k] = d.x * d.x * 0.8 + dot(d.yz, d.yz) * 1.4; pd = min(pd, pn[k]); }
              for (int k = 0; k < ${PLUME_INKS.length}; k++) { float w = exp((pd - pn[k]) / 0.003); pb += mix(mix(mix(mix(mix(mix(mix(mix(uPlumeInk[k], uSongInk[k], song), uSealInk[k], seal), uSquirrelInk[k], rusty), uOwlInk[k], owl), uDuckInk[k], duck), uGoatInk[k], goat), uLionInk[k], lion), mix(uWhaleInk[k], uOrcaInk[k], orca), whale) * w; pw += w; }
              best = mix(best, pb / pw, coat);
            } else if (coat > 0.0) {
              vec3 hb = vec3(0.0); float hw = 0.0, hd = 1e9, hn[${COAT_INKS.length}];
              for (int k = 0; k < ${COAT_INKS.length}; k++) { vec3 d = mix(uCoatInk[k], uBearInk[k], bear) - lab; hn[k] = d.x * d.x * 0.8 + dot(d.yz, d.yz) * 2.0; hd = min(hd, hn[k]); }
              for (int k = 0; k < ${COAT_INKS.length}; k++) { float w = exp((hd - hn[k]) / 0.003); hb += mix(uCoatInk[k], uBearInk[k], bear) * w; hw += w; }
              float fog = smoothstep(-0.004, -0.03, lab.z) * smoothstep(mix(0.30, 0.45, bear), mix(0.46, 0.65, bear), lab.x) * (1.0 - reef * (1.0 - hz.w));      // pale and blue: it's the fog's color it has, and keeps (a bear far off is as blue in the shade, and no paler: he's to stay brown)
              best = mix(best, mix(hb / hw, lab, fog), coat);
            }
            float k = uInkMix * (sky ? 0.35 : 0.6 * (1.0 - 0.75 * hz.w));   // eased off in the haze, or it breaks into stripes
            // the only dark inks are greens and blues: the brown hollows of a cliff keep their own color, or they'd look mossy
            float brown = upright * smoothstep(0.002, 0.012, lab.y) * smoothstep(-0.005, -0.025, best.y);
            k *= 1.0 - 0.9 * brown; lab.yz *= 1.0 - 0.3 * brown;
            k *= 1.0 - 0.75 * turn;
            k = mix(k, max(k, 0.85 * uInkMix * (1.0 - 0.75 * hz.w)), plume * coat);       // (gray is easily tinted by whatever is about: held to its inks more firmly)
            k = mix(k, 0.88 * (1.0 - 0.6 * hz.w), reef * coat);       // (the sky's blue on dark, bare rock turned violet)
            lab.yz = mix(lab.yz, best.yz, k);
            lab.x = mix(lab.x, best.x, k * 0.3);
          }
          if (fire > 0.0) {
            vec3 best = vec3(0.0), raw = toOklab(toLinear(clamp(col, 0.0, 1.0))); float bw = 0.0;
            for (int k = 0; k < 5; k++) { vec3 d = uFireInk[k] - raw; float w = exp(-(d.x * d.x + dot(d.yz, d.yz)) / 0.006) + 1e-6; best += uFireInk[k] * w; bw += w; }
            lab = mix(lab, mix(raw, best / bw, 0.6), fire);
          }
          col = toSRGB(fromOklab(lab));

          // ---- keylines: only big silhouettes (far side solid and much further), in the darkest ink
          if (uLines > 0.0 && !sky) {
            float jump = 0.0, o = clamp(uSize.y / 900.0, 1.0, 2.0);
            vec2 d8[8] = vec2[](vec2(1, 0), vec2(-1, 0), vec2(0, 1), vec2(0, -1), vec2(0.7, 0.7), vec2(-0.7, 0.7), vec2(0.7, -0.7), vec2(-0.7, -0.7));
            for (int k = 0; k < 8; k++) {
              vec2 dk = d8[k] * px * o;
              float j = min(log2(viewZ(vUv + dk) / zc), log2(viewZ(vUv + dk * 2.5) / zc));
              j = min(j, 0.35 - abs(log2(viewZ(vUv - dk) / zc)) * 3.0 + j);
              jump = max(jump, j);
            }
            float t0 = mix(1.6, 0.6, smoothstep(60.0, 800.0, zc / uZoom));
            float line = smoothstep(t0, t0 + 0.5, jump) * (1.0 - 0.7 * smoothstep(800.0, 6000.0, zc));
            vec3 dark = toSRGB(fromOklab(uInk[0]));
            col = mix(col, mix(col, dark, 0.8), line * uLines * (1.0 - fire));
          }

          // ---- paper: grain, and soft blotches of more and less ink (specks of bare paper read as snow)
          vec2 fc = gl_FragCoord.xy;
          float grain = vnoise(fc * 0.7) - 0.5;
          float blot = vnoise(fc / 90.0) * 0.6 + vnoise(fc / 23.0) * 0.4 - 0.5;
          col *= 1.0 + uPaper * (grain * 0.04 + blot * 0.05);

          gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
        }`,
      depthTest: false, depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.material);
  }

  setSize(w, h) { this.material.uniforms.uSize.value.set(w, h); }

  /** The inks and haze for the light now: by the sun's height, night → dusk → golden → day. */
  pickLook() {
    const y = atmos.uSunDir.value.y;
    const stops = [[-0.16, LOOKS.night], [-0.02, LOOKS.dusk], [0.12, LOOKS.golden], [0.32, LOOKS.day]];
    let a = stops[0], b = stops[0], t = 0;
    if (y >= stops[3][0]) { a = b = stops[3]; } else if (y > stops[0][0]) {
      for (let i = 0; i < 3; i++) if (y <= stops[i + 1][0]) { a = stops[i]; b = stops[i + 1]; t = (y - a[0]) / (b[0] - a[0]); break; }
    }
    const A = a[1], B = b[1], u = this.material.uniforms;
    for (let i = 0; i < 18; i++) oklab(mix3(A.inks[i], B.inks[i], t), u.uInk.value[i]);
    const grey = smooth(0.55, 0.85, atmos.uCloudCover.value);
    for (let i = 0; i < 2; i++) oklab(mix3(mix3(A.grey[i][0], A.grey[i][1], grey), mix3(B.grey[i][0], B.grey[i][1], grey), t), u.uInk.value[18 + i]);
    for (let i = 0; i < 5; i++) { const c = mix3(A.milt[i], B.milt[i], t), g = c[0] * 0.3 + c[1] * 0.55 + c[2] * 0.15; oklab(mix3(c, [g * 0.97, g, g * 0.99], 0.35 * grey), u.uMiltInk.value[i]); }
    for (let i = 0; i < 3; i++) {
      const c = mix3(A.haze[i][0], B.haze[i][0], t);
      u.uHazeCol.value[i].set(c[0], c[1], c[2], A.haze[i][1] + (B.haze[i][1] - A.haze[i][1]) * t);
    }
    u.uGain.value.set(A.gain[0] + (B.gain[0] - A.gain[0]) * t, A.gain[1] + (B.gain[1] - A.gain[1]) * t);
  }

  render(renderer, writeBuffer, readBuffer) {
    const u = this.material.uniforms, s = this.settings;
    u.tColor.value = readBuffer.texture;
    u.tDepth.value = this.depth();
    u.uLogFar.value = Math.log2(this.camera.far + 1);
    u.uBrush.value = s.brush; u.uTones.value = s.tones; u.uInkMix.value = s.inks;
    // as strong as the haze it colors (the Distance haze slider), and less in gray weather, which keeps its gray
    // and by day, when the land's own colors should carry
    const day = (1 - haze.uFarK.value) / 0.42;
    u.uHaze.value = s.haze * lighting.layers * (1 - 0.6 * atmos.uCloudCover.value ** 3) * (1 - 0.5 * day);
    const fire = this.fire();
    u.uDark.value = Math.min(1, 0.1 + this.under + atmos.uNight.value + 0.5 * (1 - Math.min(Math.max(atmos.uSunDir.value.y * 4, 0), 1)));   // by day the sun drowns a fire's light
    // a coat's own inks give way to the evening's as the sun goes
    const up = atmos.uSunDir.value.y, marks = this.motion();
    u.tMotion.value = marks; u.uCoat.value = marks ? smooth(-0.14, 0.02, up) * (0.55 + 0.45 * smooth(0.02, 0.25, up)) : 0;
    u.uTorch.value = this.fireGain * u.uDark.value;
    u.uCamWorld.value.copy(this.camera.matrixWorld);
    u.uLens.value.set(this.camera.aspect, 1).multiplyScalar(Math.tan((this.camera.fov * Math.PI) / 360));
    u.tFire.value = fire; u.uFireOn.value = fire ? this.fireGain : 0;
    u.uZoom.value = lens.zoom;
    u.uLines.value = s.lines; u.uPaper.value = s.paper;
    this.pickLook();
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }

  dispose() { this.material.dispose(); this.quad.dispose(); }
}

/** An sRGB colour ([r, g, b] 0..1 as written) in Oklab. */
function oklab([R, G, B], out) {
  const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const r = lin(R), g = lin(G), b = lin(B);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return out.set(0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s);
}
