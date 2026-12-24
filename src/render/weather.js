// The weather as it's drawn. Natural weather comes from the island's weather model (world/weatherModel.js): Pacific
// fronts that can be watched coming in over the sea. A picture of it 96 km wide is kept round the camera for the
// shaders (the cloud deck and the high cloud in the sky, cloud shadows on the land, veils of rain and snow, fog
// banks, cloud lying on the hills: atmosphere.js), and the weather where the camera is becomes the few numbers the
// rest of the game reads (`now`). The presets can still be forced, from the dev panel or the address.
//
// The picture is laid out on the air, not on the ground: it drifts with the clouds' shapes, every frame, so a front's
// edge comes over as one with its clouds. (Fixed to the ground, the edge stood still while the clouds slid through it,
// then leapt after them each time a new picture was done.) What changes within the air is slow, and fades from each
// picture to the next, which is painted ahead of time, a row or so a frame.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { atmos } from './atmosphere.js';
import { updateTendrils } from './fogTendrils.js';
import { MOTION_OUT, MOTION_NONE } from './motion.js';
import { SHELTER, SHELTER_PARS, shelter } from './tentView.js';
import { CAVE_GLSL, caveUniforms } from './caveDark.js';
import { WeatherModel, CLOUD_BASE, dayHour } from '../world/weatherModel.js';

export const NATURAL = 'Natural';

// map: what the weather picture says when a preset is forced (rain, fog lying on the ground, low and high cloud)
export const PRESETS = {
  'Clear':          { cloud: 0.1,  sunK: 1.0, dark: 1.0,  fog: 0.0001,  fogFalloff: 0.012, haze: 0.000022, wet: 0, wave: 0.8, chop: 0.1, wind: 0.6, rain: 0, snow: 0, snowCover: 0, storm: 0, map: [0, 0, 0.1, 0.05] },
  'Partly cloudy':  { cloud: 0.42, sunK: 1.0, dark: 1.0,  fog: 0.00014, fogFalloff: 0.010, haze: 0.000035, wet: 0, wave: 1.0, chop: 0.25, wind: 1.0, rain: 0, snow: 0, snowCover: 0, storm: 0, map: [0, 0, 0.42, 0.2] },
  'Overcast':       { cloud: 0.9,  sunK: 1.0, dark: 0.85, fog: 0.00028, fogFalloff: 0.008, haze: 0.00008, wet: 0, wave: 1.1, chop: 0.35, wind: 1.2, rain: 0, snow: 0, snowCover: 0, storm: 0, map: [0, 0, 0.9, 0.6] },
  'Morning fog':    { cloud: 0.5,  sunK: 1.0, dark: 1.0,  fog: 0.025,   fogFalloff: 0.045, haze: 0.00018, wet: 0.25, wave: 0.6, chop: 0.05, wind: 0.3, rain: 0, snow: 0, snowCover: 0, storm: 0, map: [0, 0, 0.5, 0.2], bank: 0.8 },
  'Thick fog':      { cloud: 0.6,  sunK: 1.0, dark: 0.95, fog: 0.0002,  fogFalloff: 0.01,  haze: 0.0001,  wet: 0.4, wave: 0.6, chop: 0.04, wind: 0.3, rain: 0, snow: 0, snowCover: 0, storm: 0, map: [0, 1, 0.4, 0.1], lid: 150, bank: 1 },
  // the fog that reaches for you (fogTendrils.js). It comes by itself now and then: see eerie()
  'Grasping fog':   { cloud: 0.6,  sunK: 1.0, dark: 0.95, fog: 0.0002,  fogFalloff: 0.01,  haze: 0.0001,  wet: 0.4, wave: 0.6, chop: 0.04, wind: 0.3, rain: 0, snow: 0, snowCover: 0, storm: 0, map: [0, 1, 0.4, 0.1], lid: 150, bank: 1, grasp: 1 },
  'Rain':           { cloud: 0.97, sunK: 1.0, dark: 0.62, fog: 0.0018,  fogFalloff: 0.004, haze: 0.00045, wet: 1, wave: 1.5, chop: 0.65, wind: 1.7, rain: 1, snow: 0, snowCover: 0, storm: 0, map: [0, 0, 0.97, 0.8] },
  'Storm':          { cloud: 1.0,  sunK: 1.0, dark: 0.42, fog: 0.0026,  fogFalloff: 0.004, haze: 0.0007,  wet: 1, wave: 2.6, chop: 1.0, wind: 2.8, rain: 1.6, snow: 0, snowCover: 0, storm: 1, map: [0, 0, 1, 0.8] },
  'Windstorm':      { cloud: 0.75, sunK: 1.0, dark: 0.8,  fog: 0.0004,  fogFalloff: 0.006, haze: 0.00012, wet: 0.6, wave: 3.3, chop: 1.25, wind: 4.0, rain: 0.15, snow: 0, snowCover: 0, storm: 0, map: [0.1, 0, 0.75, 0.3] },
  'Snow':           { cloud: 0.88, sunK: 1.0, dark: 0.92, fog: 0.0014,  fogFalloff: 0.005, haze: 0.00035, wet: 0, wave: 1.0, chop: 0.3, wind: 0.8, rain: 0, snow: 1, snowCover: 1, storm: 0, map: [0, 0, 0.88, 0.6] },
};
/** What natural weather adds to a preset's numbers (presets leave these as they are). */
const EXTRA = { sunCloud: -1, snowLine: 470, spray: 0, fogLid: 120, ceil: CLOUD_BASE, hill: 0, veilSnow: 0, conv: 0, bank: 0 };
const forcedNow = (name) => { const p = PRESETS[name]; const o = { ...EXTRA }; for (const k of Object.keys(p)) if (k !== 'map' && k !== 'lid') o[k] = p[k]; if (p.lid) o.fogLid = p.lid; o.spray = smooth(2.4, 3.6, p.wind); return o; };

const HAUNTED = 0.34;                                // how many nights the fog, if there is any, grasps
const NEAR = [65, 110];                              // m: with Bigfoot this near it does at any hour; nothing of it past this
const thick = (name) => PRESETS[name].map[1] === 1;
const MAP = 128, SPAN = 96000, STEP = SPAN / MAP;   // the picture: 750 m a texel
const DECK = 1600;                                   // m: where the sky draws the low cloud (atmosphere.js)
const FADE = 2.5;                                    // s: from one picture to the next
const WRAP = 1.3e6;                                  // m: the clouds' shapes repeat (and jump once) this far downwind

const clamp = (x, a = 0, b = 1) => Math.min(Math.max(x, a), b);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

export class Weather {
  constructor(scene, seed, renderer) {
    this.model = new WeatherModel(seed);
    this.name = NATURAL;
    this.forced = null; this.forceK = 0;
    this.now = { ...forcedNow('Partly cloudy'), grasp: 0 };
    this.seed = seed;
    this.grasp = 0; this.bigfoot = Infinity;               // how far the fog grasps by itself; how far off Bigfoot is (main.js)
    this.target = { ...this.now };
    this.local = {}; this.sun = {}; this.ground = { wet: 0, cover: 0, line: 470, sea: 0.8 };
    this.clock = { t: 0, shift: 0 };
    this.t = 0;                      // the weather's hour as drawn: the clock's, evened out (see update)
    this.flash = 0; this.nextFlash = 5;
    this.onBolt = () => {};          // ({ far: m off, side: -1 left .. 1 right }): lightning, just now
    this.slot = null;
    this.rain = makePrecip(scene, 9000, false);
    this.snow = makePrecip(scene, 9000, true);
    // the picture of the weather round the camera: r rain or snow, g fog on the ground, b low cloud, a high cloud
    this.renderer = renderer;
    this.pictures = [0, 1, 2].map(() => {                    // the one fading out, the one fading in, the one being painted
      const data = new Uint16Array(MAP * MAP * 4), tex = new THREE.DataTexture(data, MAP, MAP, THREE.RGBAFormat, THREE.HalfFloatType);
      return { data, tex, x: 0, z: 0, t: 0, hod: 0, row: 0, sum: [0, 0, 0, 0] };   // x, z: its corner, in the air's own frame (m)
    });
    this.from = this.to = this.next = null; this.fade = 0; this.painted = false;
    this.force = new THREE.Vector4();                        // the forced preset's picture
    this.shown = new THREE.WebGLRenderTarget(MAP, MAP, { type: THREE.HalfFloatType, depthBuffer: false });   // (linear, clamped)
    atmos.tWx.value = this.shown.texture;
    this.mix = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { tFrom: { value: null }, tTo: { value: null }, uShift: { value: new THREE.Vector2() }, uFade: { value: 0 }, uForce: { value: this.force }, uForceK: { value: 0 } },
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform sampler2D tFrom, tTo; uniform vec2 uShift; uniform float uFade, uForceK; uniform vec4 uForce;
        void main() {
          ivec2 at = ivec2(gl_FragCoord.xy);
          vec4 was = texelFetch(tFrom, clamp(at + ivec2(uShift), ivec2(0), ivec2(${MAP - 1})), 0);   // the same spot of air
          gl_FragColor = mix(mix(was, texelFetch(tTo, at, 0), uFade), uForce, uForceK);
        }`,
      depthTest: false, depthWrite: false,
    }));
    this.dir = new THREE.Vector2(0.85, 0.53);
    this.words = '';
  }

  /** Natural weather, or force a preset. */
  set(name) {
    this.name = Object.hasOwn(PRESETS, name) ? name : NATURAL;
    if (this.name !== NATURAL) this.forced = this.name;
  }

  /** The weather over the island's middle at a clock (as for update()), as the model has it: for the host's UFO,
   *  which goes by the clock rather than by what's drawn (a host in the background draws nothing). */
  forecast(clock) {
    if (this.name !== NATURAL) { const p = PRESETS[this.name]; return { cloud: p.cloud, fog: p.fog > 0.01 || thick(this.name) ? 1 : 0 }; }
    const s = this.model.sample(0, 0, clock.t, dayHour(clock.t, clock.shift));
    return { cloud: 1 - (1 - s.low) * (1 - 0.45 * s.high), fog: s.fog };
  }

  /** The soonest weather hour when the island gets `what` (front, windstorm, fog, snow, snowToRain); clock as for update(). */
  find(what, clock) { return this.model.find(what, clock.t, dayHour(clock.t, clock.shift)); }

  /**
   * Every frame. clock: { t, shift, rate }: the weather's hour, how far the sky's clock is behind it (the dev panel
   * can bring weather on sooner without moving the clock), and how fast it runs (hours a second). Returns true while
   * the weather is changing.
   */
  update(dt, camera, time, clock) {
    // The clock ticks 30 times a second, out of step with the frames, and a host's sets it right now and then: run on
    // smoothly at its pace instead, leaning toward it, or the clouds would go in little jerks.
    this.t += clock.rate * dt;
    this.t += (clock.t - this.t) * (1 - Math.exp(-dt));
    const jumped = Math.abs(clock.t - this.clock.t) > 0.5 || Math.abs(clock.t - this.t) > 0.5 || clock.shift !== this.clock.shift;
    this.clock.t = clock.t; this.clock.shift = clock.shift;
    if (jumped) this.t = clock.t;
    const t = this.t, hod = dayHour(t, clock.shift), cam = camera.position;
    const toK = this.name === NATURAL ? 0 : 1;
    if (toK !== this.forceK) { this.forceK = clamp(this.forceK + Math.sign(toK - this.forceK) * dt / 4); if (!this.painted) this.forceK = toK; }
    if (this.forceK === 0 && this.name === NATURAL) this.forced = null;

    // the weather here, and toward the sun
    const s = this.model.sample(cam.x, cam.z, t, hod, this.local);
    const sd = atmos.uSunDir.value;
    let sunCover = 1 - (1 - s.low) * (1 - 0.35 * s.high);
    if (sd.y > 0.03) {
      const r = Math.min(Math.max(DECK - cam.y, 100) / sd.y, 25000);
      const q = this.model.sample(cam.x + sd.x * r, cam.z + sd.z * r, t, hod, this.sun);
      sunCover = 1 - (1 - q.low) * (1 - 0.35 * q.high);
    }
    this.ground = this.model.ground(t, clock.shift);
    const eerie = this.eerie(t - clock.shift, hod);
    if (jumped) this.grasp = eerie; else this.grasp += (eerie - this.grasp) * (1 - Math.exp(-dt / 12));   // it comes on slowly
    const natural = this.natural(s, sunCover, cam.y);
    const target = this.forced ? lerpNow(natural, forcedNow(this.forced), this.forceK) : natural;
    if (jumped) Object.assign(this.now, target);
    this.target = target;

    // ease toward it
    let moving = false;
    const k = 1 - Math.exp(-dt * 0.6);
    for (const key of Object.keys(this.now)) {
      const d = target[key] - this.now[key];
      if (Math.abs(d) > 1e-5 * (1 + Math.abs(target[key]))) { this.now[key] += d * k; moving = true; } else this.now[key] = target[key];
    }
    const n = this.now;
    // the way the wind blows, turning slowly
    this.dir.lerp(new THREE.Vector2(s.dir[0], s.dir[1]), 1 - Math.exp(-dt * 0.5)).normalize();
    atmos.uWindDir.value.copy(this.dir);

    // the picture, drifting with the air
    const [cx, cz] = this.model.carry(t);
    this.paint(dt, clock.rate, cam, jumped || !this.painted, k);
    atmos.uWxRect.value.set(this.to.x + cx, this.to.z + cz, 1 / SPAN, 0);
    const w = (v) => ((v % WRAP) + WRAP) % WRAP;
    atmos.uWxCarry.value.set(w(cx), w(cz));
    atmos.uWxCam.value.copy(cam);
    atmos.uWxAir.value.set(1, n.veilSnow, n.fogLid, n.ceil);
    atmos.uWxAir2.value.set(n.spray, n.hill, 0, n.conv);

    updateTendrils(dt, n.bank, n.grasp, this.dir, n.wind);

    // lightning: a few flickers, now and then
    if (n.storm > 0.5) {
      const bolt = this.bolt(dt, clock.rate);
      if (bolt) { this.flash = 1; this.onBolt(bolt); }
    }
    this.flash = Math.max(0, this.flash - dt * 2.5);
    atmos.uFlash.value = this.flash > 0 ? this.flash * (0.6 + 0.4 * Math.sin(time * 60)) : 0;
    this.rain.update(camera, time, n.rain, n.wind);
    this.snow.update(camera, time, n.snow, n.wind);
    this.words = this.say();
    return moving;
  }

  /** Is there lightning just now? By the island's clock, at the same moments for every player, so friends see it and hear
   *  its thunder together: one in most stretches of nine seconds. With the clock stopped, each player has their own. */
  bolt(dt, rate) {
    const make = (a, b) => ({ far: 250 + 5200 * a ** 1.4, side: b * 2 - 1 });
    if (!rate) { this.slot = null; this.nextFlash -= dt; if (this.nextFlash >= 0) return null; this.nextFlash = 4 + Math.random() * 10; return make(Math.random(), Math.random()); }
    const u = this.t / (9 * rate), n = Math.floor(u);
    const luck = (k) => { let h = Math.imul(n + 1, 0x9e3779b1) ^ Math.imul((this.seed | 0) + k, 0x85ebca6b); h = Math.imul(h ^ (h >>> 15), 0xc2b2ae35); h = Math.imul(h ^ (h >>> 13), 0x27d4eb2f); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
    const was = this.slot;
    if (u - n < 0.1 + 0.8 * luck(1) || was === n) return null;
    this.slot = n;
    return was === null || luck(2) > 0.85 ? null : make(luck(3), luck(4));            // (not the one we came in the middle of)
  }

  /** Does fog, if there is any, reach for people now (0..1)? In the dead of some nights, the same ones for every player,
   *  and when Bigfoot is close. t: hours of the sky's clock since the island began; hod: its hour. */
  eerie(t, hod) {
    let h = Math.imul(Math.floor((t + 12) / 24) + 1, 0x9e3779b1) ^ Math.imul(this.seed | 0, 0x85ebca6b);     // the night, from noon to noon
    h = Math.imul(h ^ (h >>> 15), 0xc2b2ae35); h = Math.imul(h ^ (h >>> 13), 0x27d4eb2f);
    const from = (hod + 12) % 24;                            // hours since noon
    const night = ((h ^ (h >>> 16)) >>> 0) / 4294967296 < HAUNTED ? smooth(10, 11.5, from) * (1 - smooth(16, 17.2, from)) : 0;
    return Math.max(night, 1 - smooth(NEAR[0], NEAR[1], this.bigfoot));
  }

  /** The model's weather where the camera is, as the numbers the game reads. */
  natural(s, sunCover, y) {
    const g = this.ground, p = s.precip;
    const snowAt = (h) => smooth(s.snowLevel - 80, s.snowLevel + 80, h);
    const cover = 1 - (1 - s.low) * (1 - 0.45 * s.high);
    const wind = s.wind * (1 + 0.4 * smooth(60, 500, y));            // stronger up on the tops
    return {
      cloud: clamp(Math.max(cover, s.fog * 0.85)),
      sunK: 1,
      sunCloud: clamp(Math.max(sunCover, s.fog * 0.9)),
      dark: 1 - 0.15 * smooth(0.6, 1, s.low) - 0.3 * Math.min(p, 1.3) / 1.3 - 0.2 * s.storm - 0.1 * s.fog,
      fog: 0.0001 + 0.00018 * s.low,          // fog banks, veils of rain and cloud on the hills are drawn from the picture
      fogFalloff: 0.01,
      haze: 0.000022 + 0.00005 * s.low,
      wet: g.wet,
      wave: 0.45 + 0.75 * g.sea,              // the sea takes hours to rise and to go down
      chop: clamp((s.wind - 0.35) / 2.4, 0.05, 1.25),
      wind,
      rain: p * (1 - snowAt(y)),
      snow: p * snowAt(y),
      snowCover: g.cover,
      storm: s.storm,
      snowLine: g.line,
      spray: smooth(2.4, 3.6, s.wind),
      fogLid: s.lid,
      ceil: s.ceil,
      hill: smooth(0.6, 0.95, s.low) * (1 - smooth(900, 1100, s.ceil)),
      veilSnow: snowAt(150),
      conv: s.conv,
      bank: smooth(0.03, 0.45, s.fog),        // the fog's sheets and tendrils: here before it's thick, gone after it (fogTendrils.js)
      grasp: this.grasp,
    };
  }

  /** Keep the picture of the weather round the camera going: a fade from one to the next, while the one after that is
   *  painted. now: one of this very moment, at once (when the weather jumps). k: how far to ease the forced picture. */
  paint(dt, rate, cam, now, k) {
    if (now) {
      const p = this.begin(this.pictures[0], this.t, cam);
      this.rows(p, MAP);
      this.from = this.to = p; this.next = null; this.fade = 0;
    } else this.fade += dt / FADE;
    if (this.next) this.rows(this.next, Math.ceil(this.fade * MAP));
    if (this.fade >= 1) { this.from = this.to; this.to = this.next; this.next = null; this.fade = Math.min(this.fade - 1, 1); }
    // the next one begins as this one starts to show: it'll be fully there two fades from now, so it's of that time
    if (!this.next) this.next = this.begin(this.pictures.find((p) => p !== this.from && p !== this.to), this.t + rate * FADE * 2, cam);

    const { from, to, force } = this, u = this.mix.material.uniforms, f = this.fade, fk = this.forceK;
    if (this.forced) { const F = PRESETS[this.forced].map; force.lerp(new THREE.Vector4(...F), fk > 0 && this.painted ? k : 1); }
    u.tFrom.value = from.tex; u.tTo.value = to.tex; u.uFade.value = f; u.uForceK.value = this.forced ? fk : 0;
    u.uShift.value.set(Math.round((to.x - from.x) / STEP), Math.round((to.z - from.z) / STEP));
    const mean = (i) => lerp(from.sum[i], to.sum[i], f) / (MAP * MAP);
    atmos.uWxMean.value.set(mean(0), mean(1), mean(2), mean(3)).lerp(force, u.uForceK.value);
    const was = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.shown);
    this.mix.render(this.renderer);
    this.renderer.setRenderTarget(was);
    this.painted = true;
  }

  /** Start a picture of the weather at hour t, round the camera. Its texels lie on one grid fixed in the air. */
  begin(p, t, cam) {
    const [cx, cz] = this.model.carry(t);
    p.t = t; p.hod = dayHour(t, this.clock.shift); p.row = 0; p.sum.fill(0);
    p.x = Math.floor((cam.x - cx) / STEP) * STEP - SPAN / 2; p.z = Math.floor((cam.z - cz) / STEP) * STEP - SPAN / 2;
    return p;
  }

  /** Paint a picture's rows up to `end`. */
  rows(p, end) {
    end = Math.min(end, MAP);
    if (p.row >= end) return;
    const [cx, cz] = this.model.carry(p.t), s = this._s || (this._s = {}), half = THREE.DataUtils.toHalfFloat, v = [0, 0, 0, 0];
    for (; p.row < end; p.row++) {
      for (let i = 0; i < MAP; i++) {
        this.model.sample(p.x + cx + (i + 0.5) * STEP, p.z + cz + (p.row + 0.5) * STEP, p.t, p.hod, s);
        v[0] = clamp(s.precip / 1.6); v[1] = s.fog; v[2] = s.low; v[3] = s.high;
        const o = (p.row * MAP + i) * 4;
        for (let c = 0; c < 4; c++) { p.data[o + c] = half(v[c]); p.sum[c] += v[c]; }
      }
    }
    if (p.row >= MAP) p.tex.needsUpdate = true;
  }

  /** The weather here in words, for the dev panel. */
  say() {
    const n = this.now, s = this.local, fog = this.forced ? (thick(this.forced) ? 1 : 0) : s.fog;
    const fall = n.rain + n.snow;
    let name;
    if (n.wind >= 3) name = 'Windstorm' + (fall > 0.3 ? (n.snow > n.rain ? ' with snow' : ' with rain') : '');
    else if (fog > 0.35 && n.grasp > 0.5) name = 'Grasping fog';
    else if (fog > 0.7) name = 'Thick fog';
    else if (fog > 0.35) name = 'Fog';
    else if (n.snow > 0.06 && n.rain > 0.06) name = 'Sleet';
    else if (n.snow > 0.06) name = n.conv > 0.5 ? 'Snow showers' : n.snow > 0.8 ? 'Heavy snow' : 'Snow';
    else if (n.rain > 1.05) name = 'Heavy rain';
    else if (n.rain > 0.22) name = n.conv > 0.5 ? 'Showers' : 'Rain';
    else if (n.rain > 0.05) name = 'Drizzle';
    else if (n.wind >= 2.2) name = 'Gale';
    else if (n.cloud > 0.85) name = 'Overcast';
    else if (!this.forced && s.high > 0.5 && s.low < 0.4) name = 'High cloud';
    else if (n.cloud > 0.35) name = 'Partly cloudy';
    else name = 'Clear';
    if (this.forced) return `${name} (forced)`;
    const from = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(((Math.atan2(-this.dir.x, this.dir.y) * 180) / Math.PI + 360) % 360 / 45) % 8];
    const snowLine = s.snowLevel < 20 ? 'snow to the shore' : s.snowLevel > 900 ? 'no snow' : `snow above ${Math.round(s.snowLevel / 10) * 10} m`;
    return `${name}: ${s.phase}. ${s.temp.toFixed(0)}°C, ${snowLine}, wind ${from} ${n.wind.toFixed(1)}`;
  }
}

/** Between two sets of weather numbers. */
function lerpNow(a, b, k) { const o = {}; for (const key of Object.keys(a)) o[key] = lerp(a[key], b[key] ?? a[key], k); return o; }

/** m/s the wind carries rain or snow sideways. */
const windSpeed = (k, flakes) => 1.1 * k * (0.6 + 0.4 * k) * (flakes ? 0.9 : 1.6);

/** Rain as streaks, snow as flakes, in a box round the camera that they fall through and wrap. */
function makePrecip(scene, count, flakes) {
  const BOX = flakes ? 40 : 34;
  const WIND_K = `1.1 * uWindK * (0.6 + 0.4 * uWindK) * ${flakes ? '0.9' : '1.6'}`;
  const pos = new Float32Array(count * 2 * 3), seed = new Float32Array(count * 2 * 4);
  for (let i = 0; i < count; i++) {
    const s = [Math.random(), Math.random(), Math.random(), Math.random()];
    for (let e = 0; e < 2; e++) {
      pos.set([0, e, 0], (i * 2 + e) * 3);
      seed.set(s, (i * 2 + e) * 4);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  const u = { uCam: { value: new THREE.Vector3() }, uT: { value: 0 }, uWindK: { value: 1 }, uBox: { value: BOX }, uDrift: { value: new THREE.Vector2() }, uAmbient: atmos.uAmbient, uSunColor: atmos.uSunColor, uFlash: atmos.uFlash, uWindDir: atmos.uWindDir, ...shelter, ...caveUniforms };
  const mat = new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false,
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      attribute vec4 aSeed; uniform vec3 uCam; uniform float uT, uWindK, uBox; uniform vec2 uWindDir, uDrift; varying float vA; ${SHELTER_PARS} ${CAVE_GLSL}
      void main() {
        float speed = ${flakes ? '1.3 + aSeed.w * 0.8' : '9.0 + aSeed.w * 3.0'};
        vec3 wind = vec3(uWindDir.x, 0.0, uWindDir.y) * ${WIND_K};   // in a gale, nearly sideways
        vec3 p = aSeed.xyz * uBox;
        p.y -= uT * speed;
        p.xz += uDrift;                                              // how far the wind has carried them
        ${flakes ? 'p.x += sin(uT * 1.3 + aSeed.w * 30.0) * 0.4; p.z += cos(uT * 1.1 + aSeed.x * 30.0) * 0.4;' : ''}
        p = mod(p - uCam + uBox * 0.5, uBox) + uCam - uBox * 0.5;   // wrap round the camera
        vec3 fall = normalize(vec3(wind.x, -speed, wind.z));
        p += fall * position.y * ${flakes ? '0.0' : '0.55'};
        vec4 mv = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        ${flakes ? 'gl_PointSize = clamp(38.0 / -mv.z, 1.0, 4.5);' : ''}
        vA = smoothstep(uBox * 0.5, uBox * 0.2, length(p - uCam));
        ${SHELTER}
        if (uCave.w > 0.5) vA *= smoothstep(0.5, 0.75, caveDay(p));
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform vec3 uAmbient, uSunColor; uniform float uFlash; varying float vA;
      ${MOTION_OUT}
      void main() {
        #include <logdepthbuf_fragment>
        ${flakes ? 'vec2 c = gl_PointCoord - 0.5; if (dot(c, c) > 0.25) discard;' : ''}
        vec3 col = (uAmbient * 0.9 + uSunColor * 0.15 + vec3(uFlash)) * ${flakes ? '1.2' : '0.8'};
        gl_FragColor = vec4(col, clamp(vA, 0.0, 1.0) * ${flakes ? '0.85' : '0.32'});   // multisampling can push vA past 1 on thin streaks
        ${MOTION_NONE}   // zero alpha: blending leaves the motion behind the rain alone
      }`,
  });
  const obj = flakes ? new THREE.Points(g, mat) : new THREE.LineSegments(g, mat);
  let last = null;
  obj.frustumCulled = false;
  obj.renderOrder = 3;
  obj.visible = false;
  scene.add(obj);
  return {
    update(camera, t, k, wind) {
      obj.visible = k > 0.01;
      if (!obj.visible) return;
      u.uCam.value.copy(camera.position);
      const dt = last === null ? 0 : Math.min(Math.max(t - last, 0), 0.25);
      last = t;
      u.uT.value = t;
      u.uWindK.value = wind;
      const w = windSpeed(wind, flakes) * dt, d = u.uDrift.value;     // carried on, a frame at a time: a turning wind turns them
      d.set((d.x + atmos.uWindDir.value.x * w) % BOX, (d.y + atmos.uWindDir.value.y * w) % BOX);
      g.setDrawRange(0, Math.floor(count * Math.min(k, 1)) * 2);
    },
  };
}
