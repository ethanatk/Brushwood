// The campfire on the loading screen: the night sky, the fire's light on it, flames, a little smoke, and sparks.
// Plain WebGL2 with no imports, so it can run in a worker (loadingFireWorker.js) and keep moving smoothly while the
// game loads on the main thread. It works on an OffscreenCanvas or an ordinary one.
//
// The flames are a flat take on the game's own (src/render/firePass.js): the same shape (a body that widens, then
// narrows to a point, torn into tongues by noise racing upward) and the same colors of heat, from deep red at the
// tips to yellow-white at the base. The noise also changes over time rather than only scrolling, so shapes are
// born and die instead of sliding past. Lengths below are in meters, as in the game: the fire is about 1.45 m tall.

const SPARKS = 56;

const FULL_VS = `#version 300 es
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const FIRE_FS = `#version 300 es
precision highp float;
uniform vec2 uRes, uBase;                  // canvas size; the middle of the fire's base (px, from bottom left)
uniform float uTime, uScale, uLight, uSize;   // s; px per meter; how bright it burns now; how tall
out vec4 outColor;

// 3D simplex noise, by Ian McEwan and Ashima Arts (MIT license)
vec4 permute(vec4 x) { return mod(((x * 34.0) + 1.0) * x, 289.0); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod(i, 289.0);
  vec4 p = permute(permute(permute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  vec3 ns = (1.0 / 7.0) * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x), p1 = vec3(a0.zw, h.y), p2 = vec3(a1.xy, h.z), p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}

// the colors of heat, as in the game: deep red, orange, yellow, near white (brighter than 1, eased down below)
vec3 heat(float x) {
  vec3 c = mix(vec3(0.55, 0.025, 0.002), vec3(1.5, 0.16, 0.008), smoothstep(0.02, 0.22, x));
  c = mix(c, vec3(2.5, 0.55, 0.03), smoothstep(0.2, 0.5, x));
  c = mix(c, vec3(3.4, 1.35, 0.14), smoothstep(0.5, 0.82, x));
  return mix(c, vec3(4.4, 2.6, 0.62), smoothstep(0.82, 1.1, x));
}

// what burns at p (m, from the middle of the base): x how far inside the flame, y how hot
vec2 flame(vec2 p, float t) {
  float H = 1.45 * uSize, h = p.y / H;
  if (h < -0.1 || h > 1.4) return vec2(-1.0, 0.0);
  float hc = clamp(h, 0.0, 1.0);
  // the whole body sways, more toward the top
  p.x += snoise(vec3(p.x * 0.6, p.y * 0.7 - t * 0.9, t * 0.25)) * (0.03 + 0.2 * hc);
  float R = 0.72 * uSize;
  float body = R * (0.95 + 0.4 * hc) * pow(1.0 - min(hc, 0.999), 0.9);
  // tongues: long upright shapes racing up, with quicker, finer flicker over them
  float a = snoise(vec3(p.x * 3.0, p.y * 1.25 - t * 3.3, t * 0.55));
  float b = snoise(vec3(p.x * 6.5 + 3.1, p.y * 2.9 - t * 5.6, t * 1.05));
  float c = snoise(vec3(p.x * 13.0 - 1.7, p.y * 6.0 - t * 8.0, t * 1.6));
  float tongues = a * (0.55 + 0.75 * hc) + b * (0.22 + 0.3 * hc) + c * (0.06 + 0.06 * hc);
  float d = (body - abs(p.x)) / R + tongues - 0.1 - 0.3 * hc - 1.5 * smoothstep(0.65, 1.2, h);
  d *= smoothstep(-0.1, 0.04, h);
  return vec2(d, clamp(-0.04 + 0.85 * d - 0.3 * hc + 0.22 * b + 0.15 * a + 0.06 * c, 0.0, 1.0));
}

vec3 toLin(vec3 c) { return pow(c, vec3(2.2)); }
vec3 toSrgb(vec3 c) { return pow(c, vec3(1.0 / 2.2)); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

void main() {
  vec2 px = gl_FragCoord.xy;
  float t = uTime;

  // the night: the same gradient as the page behind
  float v = 1.0 - px.y / uRes.y;
  vec3 sky = v < 0.55 ? mix(vec3(17.0, 26.0, 36.0), vec3(29.0, 42.0, 58.0), v / 0.55)
                      : mix(vec3(29.0, 42.0, 58.0), vec3(14.0, 18.0, 24.0), (v - 0.55) / 0.45);
  vec3 col = toLin(sky / 255.0);

  vec2 p = (px - uBase) / uScale;
  vec3 light = vec3(0.0);

  // the fire's light on the night: dim and broad far off, stronger close in, rising and falling as it burns
  vec2 q = (p - vec2(0.0, 0.25)) * vec2(0.5, 0.85);
  float r2 = dot(q, q);
  light += vec3(1.0, 0.3, 0.06) * uLight * (0.012 / (1.0 + r2 * 0.6) + 0.06 * exp(-r2 * 0.9) + 0.16 * exp(-r2 * 3.5));

  // smoke: a faint veil drifting up out of the flames, lit warm from below
  if (p.y > 0.5 && p.y < 3.6 && abs(p.x) < 2.2) {
    float sx = p.x - 0.12 * sin(t * 0.21 + p.y * 0.9) - 0.08 * (p.y - 0.5);
    float wid = 0.3 + 0.32 * (p.y - 0.5);
    float mask = exp(-sx * sx / (wid * wid)) * smoothstep(0.7, 1.5, p.y) * (1.0 - smoothstep(2.2, 3.5, p.y));
    float n = snoise(vec3(sx * 1.4, p.y * 0.95 - t * 0.42, t * 0.1)) * 0.65 + snoise(vec3(sx * 3.1, p.y * 2.2 - t * 0.75, t * 0.2)) * 0.35;
    float sm = mask * smoothstep(-0.15, 0.75, n) * 0.22;
    vec3 lit = toLin(vec3(0.16, 0.14, 0.13)) + vec3(0.05, 0.018, 0.004) * uLight * exp(-1.2 * (p.y - 0.8));
    col = mix(col, lit, sm);
  }

  // flames
  if (p.y < 2.2 && abs(p.x) < 2.0) {
    vec2 f = flame(p, t);
    float hc = clamp(p.y / (1.45 * uSize), 0.0, 1.0);
    float dens = smoothstep(0.0, 0.05 + 0.18 * hc, f.x);   // crisp low down, softer as they rise and thin
    float folds = 0.7 + 0.3 * smoothstep(-0.2, 0.9, f.x - 0.35);   // the thin outer sheets glow less than the thick of it
    light += heat(f.y) * dens * folds * (0.8 + 0.25 * uLight);
  }

  col += 1.0 - exp(-light);
  col = toSrgb(clamp(col, 0.0, 1.0));
  col += (hash(px + fract(t)) - 0.5) / 255.0;   // a little grain, so the dark gradient doesn't band
  outColor = vec4(col, 1.0);
}`;

const SPARK_VS = `#version 300 es
precision highp float;
uniform vec2 uRes, uBase;
uniform float uScale, uTime, uPx, uSize;
out vec2 vQ; out vec3 vC;
float rnd(float n) { return fract(sin(n * 12.9898 + 4.1414) * 43758.5453); }
// where a spark is, age s after it flew up: thrown up fast by the heat, slowing as it cools, wandering in the eddies
vec2 path(vec2 from, float s, float age, float up) {
  vec2 p = from;
  p.y += up * (1.0 - exp(-age * 1.1)) / 1.1 + 0.12 * age;
  float w = 0.04 + 0.2 * age;
  p.x += w * (sin(age * (1.7 + 2.5 * rnd(s + 0.1)) + s * 6.3) + 0.45 * sin(age * 6.1 + s * 2.0));
  p.x += (rnd(s + 0.6) - 0.5) * 0.5 * age;
  return p;
}
const vec2 CORNER[6] = vec2[6](vec2(-1, -1), vec2(1, -1), vec2(1, 1), vec2(-1, -1), vec2(1, 1), vec2(-1, 1));
void main() {
  float id = float(gl_InstanceID);
  float life = 1.3 + 2.4 * rnd(id);
  float turns = (uTime + 60.0 * rnd(id + 0.5)) / life;
  float s = id + floor(turns) * 1.618, age = fract(turns) * life;
  bool on = rnd(s + 0.7) < 0.45;
  vec2 from = vec2((rnd(s + 0.31) + rnd(s + 0.37) - 1.0) * 0.65 * uSize, 0.15 + 0.55 * rnd(s + 0.9));
  float up = 1.4 + 2.2 * rnd(s + 0.17);
  // a short streak from where it was a moment ago, as a camera would catch it
  vec2 a = uBase + path(from, s, age, up) * uScale;
  vec2 b = uBase + path(from, s, max(age - 0.03, 0.0), up) * uScale;
  vec2 line = a - b; float len = max(length(line), 0.001);
  vec2 along = line / len, side = vec2(-along.y, along.x);
  float wpx = (0.6 + 0.6 * rnd(s + 0.77)) * max(uPx, 0.75);
  vec2 c = CORNER[gl_VertexID];
  vec2 pos = 0.5 * (a + b) + along * c.x * (len * 0.5 + wpx) + side * c.y * wpx;
  gl_Position = on ? vec4(pos / uRes * 2.0 - 1.0, 0.0, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
  float x = age / life;
  float fade = (1.0 - smoothstep(0.5, 1.0, x)) * smoothstep(0.0, 0.06, x);
  float twinkle = 0.6 + 0.4 * sin(age * (16.0 + 22.0 * rnd(s + 0.2)) + s);
  vC = mix(vec3(1.0, 0.8, 0.42), vec3(0.85, 0.2, 0.03), smoothstep(0.0, 0.65, x)) * fade * twinkle * 1.5;
  vQ = c;
}`;

const SPARK_FS = `#version 300 es
precision mediump float;
in vec2 vQ; in vec3 vC; out vec4 outColor;
void main() {
  float a = (1.0 - smoothstep(0.15, 1.0, abs(vQ.y))) * (1.0 - smoothstep(0.55, 1.0, abs(vQ.x)));
  outColor = vec4(vC * a, 1.0);
}`;

// smooth 1D noise, 0..1, for how brightly the fire burns from moment to moment
function vn(x, seed) {
  const r = (n) => { const s = Math.sin((n + seed * 17.31) * 12.9898) * 43758.5453; return s - Math.floor(s); };
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
  return r(i) * (1 - u) + r(i + 1) * u;
}

/**
 * Start the fire on a canvas. still: draw one frame and stop (for people who ask for less motion).
 * onReady: called once the first frame is drawn. Returns null if WebGL2 isn't available.
 */
export function runFire(canvas, { still = false, onReady = () => {} } = {}) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const program = (vs, fs) => {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  };
  const fire = program(FULL_VS, FIRE_FS), sparks = program(SPARK_VS, SPARK_FS);
  const uniforms = (p, names) => Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(p, n)]));
  const uf = uniforms(fire, ['uRes', 'uBase', 'uTime', 'uScale', 'uLight', 'uSize']);
  const us = uniforms(sparks, ['uRes', 'uBase', 'uTime', 'uScale', 'uPx', 'uSize']);
  gl.bindVertexArray(gl.createVertexArray());

  const raf = self.requestAnimationFrame ? self.requestAnimationFrame.bind(self) : (f) => setTimeout(() => f(performance.now()), 16);
  let W = 1, H = 1, px = 1, running = true, told = false;
  const t0 = performance.now();

  function draw(t) {
    const slow = vn(t * 1.1, 1);
    const light = 0.8 + 0.16 * slow + 0.07 * vn(t * 3.7, 2) + 0.04 * vn(t * 9.3, 3);
    const size = 0.92 + 0.14 * slow;                    // it stands taller as it flares
    const scale = Math.min(H * 0.28, W * 0.45) / 1.45;  // the fire takes about the bottom quarter of the screen
    const bx = W / 2, by = -0.1 * scale;                // its base just below the bottom edge
    gl.viewport(0, 0, W, H);

    gl.disable(gl.BLEND);
    gl.useProgram(fire);
    gl.uniform2f(uf.uRes, W, H); gl.uniform2f(uf.uBase, bx, by);
    gl.uniform1f(uf.uTime, t); gl.uniform1f(uf.uScale, scale); gl.uniform1f(uf.uLight, light); gl.uniform1f(uf.uSize, size);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);   // sparks add their light
    gl.useProgram(sparks);
    gl.uniform2f(us.uRes, W, H); gl.uniform2f(us.uBase, bx, by);
    gl.uniform1f(us.uTime, t); gl.uniform1f(us.uScale, scale); gl.uniform1f(us.uPx, px); gl.uniform1f(us.uSize, size);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, SPARKS);

    if (!told) { told = true; onReady(); }
  }
  const frame = (now) => { if (!running) return; draw((now - t0) / 1000 + 2); raf(frame); };

  return {
    /** The canvas's size on the page (CSS px) and the device's pixel ratio. */
    resize(cssW, cssH, dpr) {
      px = Math.min(dpr || 1, 1.5);   // full resolution, up to 1.5x on sharp screens, to spare the GPU for the game
      W = canvas.width = Math.max(1, Math.round(cssW * px));
      H = canvas.height = Math.max(1, Math.round(cssH * px));
      if (still && running) draw(3);
    },
    start() { if (still) draw(3); else raf(frame); },
    stop() { running = false; gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}
