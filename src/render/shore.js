// Surf: the waves that come in through the shallows and run up the beach. One model that the sea
// and the sand both compute, so the water's edge, the wet sand and the foam agree.
//
// Built the way real surf behaves on a gently sloping sandy beach:
// - The surf is its own train of waves aimed at the shore (as in Crest and other engines), which
//   takes over from the open sea's waves in the shallows. The water depth stands in for distance
//   from the shore, so crests bend to meet the beach and slow as it shallows; on our beaches their
//   speed comes out within about 20% of a real wave's, √(g·depth).
// - A wave breaks once the water is not much deeper than the wave is high (height ≈ 0.78 × depth,
//   McCowan's breaker index). On a gentle beach it spills: the foam starts at the crest and runs
//   down its face. After that it travels in as a broken wave (a bore), shrinking with the depth.
// - Where the bore reaches the sand it becomes a thin sheet that runs up the beach like a thrown
//   ball (Shen & Meyer's ballistic swash): fastest at first, slowing to a stop. Then it drains back,
//   slowly at first and faster towards the end, taking longer than the run-up took; the next bore
//   rides over the end of the backwash.
// - Waves come in groups: every seven waves or so a set of bigger ones arrives. How far each runs
//   up also varies a little along the shore.
// Two trains of waves with different periods are added together, so the rhythm never repeats
// exactly. Everything is one smooth function of place and time, so nothing restarts or pops.
export const shoreUniforms = {
  uSurf: { value: 1 },        // how big the surf is (follows the sea's wave size)
};

// ---- the same water level as shoreLevel() below, for the game itself (someone swimming in it)
const smooth = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
const fract = (x) => x - Math.floor(x);
const max2 = (a, b, k) => 0.5 * (a + b + Math.sqrt((a - b) * (a - b) + k * k));
const profile = (f) => { const back = 1 - smooth(0, 0.66, f); return back * back + smooth(0.72, 1, f); };
const edge = (tau, R) => { if (tau < 0.22) { const s = 1 - tau / 0.22; return -0.12 + (R + 0.12) * (1 - s * s); } return R - (R + 0.12) * ((tau - 0.22) / 0.78) ** 1.6; };
const bend = (x, z) => 0.04 * Math.sin(x * 0.021 + 1.3 * Math.sin(z * 0.017));
const amp = (x, z, t) => 0.44 * shoreUniforms.uSurf.value * (0.8 + 0.2 * Math.sin(t * 0.085)) *
  (0.78 + 0.14 * Math.sin(x * 0.047 + 0.9 * Math.sin(z * 0.031) + t * 0.03) + 0.08 * Math.sin(z * 0.083 - t * 0.05 + 1.5 * Math.sin(x * 0.061)));
/** The water's height (m above sea level) at (x, z), d deep (negative up the beach), at time t. Keep it in step with the shader's. */
export function shoreLevel(x, z, d, t) {
  const phase = (deep, T) => (t + Math.max(deep, 0) * 3.6) / T + bend(x, z);
  const A = amp(x, z, t);
  const H = -max2(-A, -Math.max(0.55 * d + 0.03, 0), 0.05);
  const open = (1 - smooth(1.4, 4.5, d)) * H * (profile(fract(phase(d, 10.5))) - 0.385 + 0.45 * (profile(fract(phase(d, 7.4) + 0.37)) - 0.385));
  const run = max2(edge(fract(phase(0, 10.5)), 0.75 * A), edge(fract(phase(0, 7.4) + 0.37), 0.34 * A), 0.03), over = run + d;
  return max2(open, over < 0 ? run : -d + 0.045 * (1 - Math.exp(-over / 0.045)), 0.02);
}

/** The waves coming in to the shore at (x, z), for their sound. size: how big they are (m). trains: for each of the two, `came`: how many
 *  waves have reached the sand by now (whole as one does), its period T (s), and how strong it is; early: s before that when each one breaks. */
export function surfAt(x, z, t) {
  const size = amp(x, z, t), b = bend(x, z);
  return { size, early: 3.6 * (1.45 * size / 0.78), trains: [{ T: 10.5, came: t / 10.5 + b, k: 1 }, { T: 7.4, came: t / 7.4 + b + 0.37, k: 0.45 }] };
}

export const SHORE_GLSL = /* glsl */ `
uniform float uSurf;
const float SHORE_T1 = 10.5, SHORE_T2 = 7.4;   // s between waves, for the two trains
const float SHORE_S = 3.6;                     // s it takes a crest to cross 1 m of depth
const float SHORE_UP = 0.22;                   // the share of each wave's time spent running up the sand
const float SHORE_MIN = -0.12;                 // how far below sea level the backwash drains (m)

// the wave's shape along one wavelength, f = 0 at the crest: a rounded face on the shore side
// (f from 0.72 to 1), a long, easy slope behind it. Smooth everywhere; its average is 0.385.
float shoreProfile(float f) {
  float back = 1.0 - smoothstep(0.0, 0.66, f);
  return back * back + smoothstep(0.72, 1.0, f);
}

// the larger of two values, with the corner where they swap rounded off over about k
float shoreMax(float a, float b, float k) { return 0.5 * (a + b + sqrt((a - b) * (a - b) + k * k)); }

// where in its wave a spot is, at depth d (m) and time t. Up the beach it's the moment the wave
// reached the shore. Crests are not ruler-straight, but the bend is slow, so they don't sweep
// along the shore.
float shorePhase(vec2 xz, float d, float t, float T) {
  return (t + max(d, 0.0) * SHORE_S) / T + 0.04 * sin(xz.x * 0.021 + 1.3 * sin(xz.y * 0.017));
}

// the surf's size here and now: sets of bigger waves about every seven, and a little more or less
// along the shore
float shoreAmp(vec2 xz, float t) {
  float sets = 0.8 + 0.2 * sin(t * 0.085);
  float along = 0.78 + 0.14 * sin(xz.x * 0.047 + 0.9 * sin(xz.y * 0.031) + t * 0.03)
                     + 0.08 * sin(xz.y * 0.083 - t * 0.05 + 1.5 * sin(xz.x * 0.061));
  return 0.44 * uSurf * sets * along;
}

// the surf fades in from about 4.5 m deep (the open sea's waves fade out over the same depths)
float shoreEnv(float d) { return 1.0 - smoothstep(1.4, 4.5, d); }

// how high the wave is at depth d: its full height until it breaks, then a broken wave that
// shrinks with the depth
float shoreHeight(float A, float d) {
  float H0 = A;
  float broken = max(0.55 * d + 0.03, 0.0);
  return -shoreMax(-H0, -broken, 0.05);
}

// the height (m) the edge of the sheet has reached up the sand, tau of the way through a wave
// that runs up R: thrown up, slowing to a stop, then draining back faster and faster
float shoreEdge(float tau, float R) {
  if (tau < SHORE_UP) { float s = 1.0 - tau / SHORE_UP; return SHORE_MIN + (R - SHORE_MIN) * (1.0 - s * s); }
  return R - (R - SHORE_MIN) * pow((tau - SHORE_UP) / (1.0 - SHORE_UP), 1.6);
}

// the water's height (m above sea level) at depth d (negative up the beach)
float shoreLevel(vec2 xz, float d, float t) {
  float A = shoreAmp(xz, t);
  float f1 = fract(shorePhase(xz, d, t, SHORE_T1)), f2 = fract(shorePhase(xz, d, t, SHORE_T2) + 0.37);
  // out in the water: the two trains, added together
  float H = shoreHeight(A, d);
  float sea = shoreEnv(d) * H * (shoreProfile(f1) - 0.385 + 0.45 * (shoreProfile(f2) - 0.385));
  // on the sand: the sheet of the run-up and backwash. The higher edge of the two trains wins,
  // so a small wave that can't reach past the backwash is lost in it
  float z = shoreMax(shoreEdge(fract(shorePhase(xz, 0.0, t, SHORE_T1)), 0.75 * A),
                     shoreEdge(fract(shorePhase(xz, 0.0, t, SHORE_T2) + 0.37), 0.34 * A), 0.03);
  float x = z + d;                                  // how far the edge is above this spot
  float sheet = x < 0.0 ? z : -d + 0.045 * (1.0 - exp(-x / 0.045));
  return shoreMax(sea, sheet, 0.02);
}

// foam on the surf at depth d: x on the breaking crest, y the churned water it leaves behind.
// The waves spill from about where the depth is 1/0.78 of their height, all the way in.
vec2 shoreFoam(vec2 xz, float d, float t) {
  float db = 1.45 * shoreAmp(xz, t) / 0.78;          // both trains' crests together
  float brk = smoothstep(db * 1.3, db * 0.85, d) * smoothstep(-0.1, 0.05, d);
  float f1 = fract(shorePhase(xz, d, t, SHORE_T1));
  float f2 = fract(shorePhase(xz, d, t, SHORE_T2) + 0.37);
  // a soft band of white over the crest, fading in on the face and out behind it
  float c1 = smoothstep(0.86, 1.0, f1) + 1.0 - smoothstep(0.0, 0.1, f1);
  float c2 = smoothstep(0.86, 1.0, f2) + 1.0 - smoothstep(0.0, 0.1, f2);
  float t1 = (1.0 - smoothstep(0.0, 0.45, f1)) * (1.0 - smoothstep(0.86, 1.0, f1));
  float t2 = (1.0 - smoothstep(0.0, 0.45, f2)) * (1.0 - smoothstep(0.86, 1.0, f2));
  return vec2(max(c1, 0.5 * c2) * 0.6, max(t1, 0.5 * t2) * 0.7) * brk;
}
`;
