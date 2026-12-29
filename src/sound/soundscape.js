// What there is to hear where you are, and how loud: the fires, the waves, rivers and falls, the wind and the rain.
//
// It only looks at the game, a few times a second, and changes nothing in it: the flames go by the fire as it's drawn
// (campfireView.js), the breakers by the same waves the sea and the sand draw (shore.js), the wind and rain by the
// weather here (weather.js). So nobody has to send a sound to anyone: friends hear their own.
//
// The mix, about: at a campfire the fire leads and all else is behind it; a waterfall drowns out what's beside it;
// calm weather is quiet, so that a storm can be loud.
import { surfAt } from '../render/shore.js';
import { BREAK_AT } from './synth.js';
import { Waters } from './fields.js';
import { MIX } from './mix.js';

const clamp = (x, a = 0, b = 1) => Math.min(Math.max(x, a), b);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const FIRE_FAR = 80;                    // m: a campfire can't be heard from further
const FIRES = 3;                        // so many at once, the nearest
const SHORE_FAR = 95, SHORE_SPOTS = 5;  // how near the shore single waves are heard, and at how many spots along it

const AROUND = ['breeze', 'gale', 'firs', 'howl', 'grass', 'rain', 'leaves', 'downpour', 'onWater', 'canvas'];
const PLACES = ['surf', 'stream', 'river', 'rapids', 'falls', 'cataract'], SPAWN = ['gullery', 'patter'];

export class Soundscape {
  /** fires: the CampfireView. wind: () → the way it blows (x, y). indoors: () → are you in a tent? deep(): how far into a cave, 0..1. spawn(): the gulls and shoals of the herring spawn, if there's one, { gulls, shoals, crowd }. */
  constructor({ engine, island, camera, weather, fires, wind, indoors, deep = () => 0, spawn = () => null }) {
    Object.assign(this, { engine, island, camera, weather, fires, wind, indoors, deep, spawn });
    this.waters = new Waters(island);
    this.loops = Object.fromEntries([...AROUND.map((n) => [n, engine.loop(n, 'ambience')]), ...[...PLACES, ...SPAWN].map((n) => [n, engine.loop(n)])]);
    this.burning = new Map();           // fire id → what's playing for it
    this.waves = new Map();             // shore spot → how many waves of each train have broken and landed there
    this.land = { forest: 0, meadow: 0, open: 1, water: 0 };
    this.level = {};                    // name → how loud it is now, for checking
    this.t = 0; this.next = 0; this.slow = 0; this.heard = null; this.spots = [];
  }

  /** time: the one the sea and the fires are drawn by (s). */
  update(dt, time) {
    this.next -= dt;
    if (this.next > 0) return;
    const step = 0.05 - this.next;
    this.next = 0.05; this.t = time;
    if (!this.engine.awake) return;
    const e = this.camera.matrixWorld.elements;
    this.x = e[12]; this.y = e[13]; this.z = e[14];
    const k = Math.hypot(e[0], e[2]) || 1;
    this.rx = e[0] / k; this.rz = e[2] / k;                  // to your right, on the level
    this.slow -= step;
    if (this.slow <= 0) { this.slow = 0.25; this.lookRound(); }
    const inside = this.indoors();
    const deep = (this.under = this.deep());
    this.engine.echo(deep);
    this.engine.dull('ambience', deep > 0.02 ? 16000 * 0.02 ** deep : inside ? 1500 : 20000);     // canvas takes the edge off everything
    this.engine.dull('places', inside ? 3600 : 20000);
    this.air(inside);
    this.water();
    this.herring(step);
    this.shore();
    this.campfires(step);
    if (deep > 0.5) this.drips(step);
  }

  /** Water dripping somewhere in the dark. */
  drips(step) {
    if ((this.drip = (this.drip ?? 1) - step) > 0) return;
    this.drip = 0.6 + 5 * Math.random() ** 2;
    this.engine.hit('plop', { gain: 0.03 + 0.10 * Math.random(), pan: Math.random() * 1.6 - 0.8, rate: 1.5 + 1.3 * Math.random(), cut: 5200 });
  }

  /** How something at (dx, dz) from you, d away in all, comes to your ears: from which side, and how dulled by the air.
   *  (Something within reach fills both ears, wherever you turn.) */
  toEar(dx, dz, d, wide = 0.85) {
    const l = Math.max(Math.hypot(dx, dz), 1.2), side = (dx * this.rx + dz * this.rz) / l, ahead = (dx * this.rz - dz * this.rx) / l;
    return { pan: side * wide * (d / (d + 1.4)), cut: clamp((19000 / (1 + d / 75)) * (ahead < 0 ? 1 + 0.35 * ahead : 1), 400, 19000) };
  }

  /** Four times a second: what the ground round you is like, and where water is heard from. */
  lookRound() {
    const now = { forest: 0, meadow: 0, water: 0 };
    for (const [dx, dz, w] of [[0, 0, 0.32], [16, 0, 0.17], [-16, 0, 0.17], [0, 16, 0.17], [0, -16, 0.17]]) {
      const s = this.island.sample(this.x + dx, this.z + dz);                    // (one object, used again: read it now)
      now.forest += s.forest * w; now.meadow += s.meadow * w;
      if (s.h < 0 || s.water.depth > 0.05) now.water += w;
    }
    for (const n in now) this.land[n] += (now[n] - this.land[n]) * 0.4;
    this.heard = this.waters.hear(this.x, this.y, this.z);
    this.spots = this.waters.shoreNear(this.x, this.z, SHORE_FAR, SHORE_SPOTS);
  }

  play(name, g, how) {
    g *= (1 - (this.under ?? 0)) ** 1.5;                     // none of it gets far into a cave
    this.level[name] = g; this.loops[name].set(g * MIX[name], how); }

  /** Wind and rain, all round you. */
  air(inside) {
    const n = this.weather.now, { forest, meadow, water } = this.land, t = this.t, dir = this.wind();
    // gusts: never in step, stronger the harder it blows
    const gust = 1 + (0.16 + 0.05 * n.wind) * (Math.sin(t * 0.31) + 0.6 * Math.sin(t * 0.83 + 2) + 0.4 * Math.sin(t * 1.9 + 4)) * 0.8;
    const w = n.wind * gust, open = 1 - 0.7 * forest, hush = 1 - 0.35 * Math.min(n.snow, 1);          // falling snow swallows sound
    this.play('breeze', hush * smooth(0.1, 1.5, w) * (1 - 0.6 * smooth(1.7, 3, w)) * (0.35 + 0.65 * open));
    this.play('gale', hush * smooth(1.1, 4.2, w) ** 0.8 * (0.35 + 0.65 * open), { rate: 0.92 + 0.05 * Math.min(w, 4) });
    this.play('firs', hush * smooth(0.05, 0.6, forest) * smooth(0.15, 3.4, w) ** 0.7, { cut: 1800 + 3600 * Math.min(w, 4) });
    this.play('howl', hush * smooth(0.9, 3.2, w) * smooth(220, 520, this.y) * open, { rate: 0.9 + 0.06 * Math.min(w, 4) });
    // the same bands of wind that can be seen rolling over the long grass (flora.js, tallBend)
    const band = 0.5 + 0.5 * Math.sin((this.x * dir.x + this.z * dir.y) * 0.09 - t * 1.5);
    this.play('grass', meadow * Math.min(n.wind, 2.5) * 0.6 * (0.2 + 0.8 * band * band) * (1 - 0.5 * n.wet) * (1 - 0.85 * n.snowCover));

    const r = n.rain, some = r > 0.01 ? clamp(r, 0, 1) ** 0.6 : 0, hard = smooth(0.85, 1.6, r), dry = 1 - water;
    this.play('rain', some * dry * (1 - 0.75 * forest) * (1 - 0.4 * hard) * (inside ? 0.5 : 1));
    this.play('leaves', some * dry * smooth(0.05, 0.6, forest) * (inside ? 0.6 : 1));
    this.play('downpour', hard * (inside ? 0.6 : 1));
    this.play('onWater', some * water);
    this.play('canvas', inside ? clamp(r, 0, 1.6) ** 0.7 : 0);
  }

  /** Rivers, falls, and the sea as a whole. */
  water() {
    const w = this.heard, sea = 0.35 + 0.45 * this.weather.now.wave;
    for (const n of PLACES) { const s = w[n]; this.play(n, 1.25 * Math.tanh((s.g * (n === 'surf' ? sea : 1)) / 1.25), this.toEar(s.x * 50, s.z * 50, s.far, 0.85 * Math.hypot(s.x, s.z))); }     // (all round you: from no side)
  }

  /** The herring spawn: hundreds of gulls, heard over half the island's end; and close by, the fish themselves. */
  herring(step) {
    const now = this.spawn(), E = (this.flock ??= { g: 0, x: 0, z: 0, d: 1, p: 0, px: 0, pz: 0, pd: 1 });
    let g = 0, p = 0;
    if (now) {
      // those on the wing do most of the crying; at night, and in a storm, they sit and are nearly still
      let sum = 0, x = 0, z = 0, far = 0;
      for (let i = 0; i < now.gulls.length; i += 5) { const b = now.gulls[i], dx = b.x - this.x, dz = b.z - this.z, d = Math.hypot(dx, dz, b.y - this.y), w = (b.how === 'fly' ? 1 : 0.2) / (d * d + 700); sum += 5 * w; x += (5 * w * dx) / (d + 25); z += (5 * w * dz) / (d + 25); far += 5 * w * d; }
      if (sum > 0) { E.x = x / sum; E.z = z / sum; E.d = far / sum; g = 3.1 * Math.sqrt(sum) * (0.10 + 0.90 * smooth(0, 0.3, now.up)) * (1 - smooth(900, 1500, E.d)); }
      let best = 1e9;
      for (const s of now.shoals) { const dx = s.x - this.x, dz = s.z - this.z, d = Math.max(Math.hypot(dx, dz, this.y) - s.r * 0.8, 0); if (d < best) { best = d; E.px = dx; E.pz = dz; E.pd = d; } }
      p = Math.max(now.crowd * (6 / Math.sqrt(best * best + 36)) * (1 - smooth(60, 130, best)), (0.42 * now.here) / (1 + Math.max(this.y - 1, 0) / 5));         // (and there are some at it all through the milt)
    }
    const k = 1 - Math.exp(-step / 0.7);
    E.g += (g - E.g) * k; E.p += (p - E.p) * k;
    this.play('gullery', 1.15 * Math.tanh(E.g / 1.15), this.toEar(E.x * 50, E.z * 50, E.d, 0.85 * Math.hypot(E.x, E.z)));
    this.play('patter', E.p, this.toEar(E.px, E.pz, E.pd, 0.7));
  }

  /** Each wave as it comes in, at a few spots along the shore. */
  shore() {
    const seen = new Set();
    for (const s of this.spots) {
      seen.add(s.id);
      const { size, early, trains } = surfAt(s.x, s.z, this.t), was = this.waves.get(s.id), now = trains.map((w) => [Math.floor(w.came + (early + BREAK_AT) / w.T), Math.floor(w.came + 0.1 / w.T)]);
      this.waves.set(s.id, now);
      if (!was) continue;                                    // just come within earshot: from the next wave on
      const dx = s.x - this.x, dz = s.z - this.z, d = Math.hypot(dx, dz, this.y), big = clamp(size / 0.35, 0.25, 2.2);
      const g = (9 / Math.sqrt(d * d + 81)) * (1 - smooth(SHORE_FAR * 0.6, SHORE_FAR, d)), how = { ...this.toEar(dx, dz, d, 0.75), rate: (1.06 - 0.08 * big) * (0.94 + 0.12 * Math.random()) };
      trains.forEach((w, i) => {
        const lands = now[i][1] > was[i][1], breaks = now[i][0] > was[i][0];
        if (s.cliff > 0.45) { if (lands) this.engine.hit('slam', { gain: MIX.slam * g * w.k * big, ...how }); return; }       // no beach to run up
        if (breaks) this.engine.hit('breaker', { gain: MIX.breaker * g * w.k * big, ...how });
        if (lands) this.engine.hit('swash', { gain: MIX.swash * g * Math.sqrt(w.k * big), ...how });
      });
    }
    for (const id of this.waves.keys()) if (!seen.has(id)) this.waves.delete(id);
  }

  campfires(dt) {
    const near = [...this.fires.looks.values()].filter((l) => (l.size > 0 || l.heat > 0.02) && (l.path?.d ?? l.d) < FIRE_FAR).sort((a, b) => (a.path?.d ?? a.d) - (b.path?.d ?? b.d)).slice(0, FIRES), wet = clamp(this.weather.now.rain), E = this.engine;
    const gone = new Set(this.burning.keys());
    for (const l of near) {
      const id = l.fire.id;
      let f = this.burning.get(id);
      // (one that was burning when we came upon it, or that the game was joined with, has nothing new to say)
      if (!f) this.burning.set(id, (f = { fed: this.fires.time - l.fed < 1.5 ? -1 : l.fed, lit: l.fire.lit, loops: Object.fromEntries(['flames', 'roar', 'coals', 'sizzle'].map((n) => [n, E.loop(n)])) }));
      gone.delete(id);
      const at = l.path ?? l.base, dx = at.x - this.x, dz = at.z - this.z, d = l.path?.d ?? Math.hypot(dx, dz, at.y - this.y);      // (path: into a cave or out of one, by its mouth)
      const g = (2.2 / Math.sqrt(d * d + 2)) * (1 - smooth(FIRE_FAR * 0.55, FIRE_FAR, d)), how = this.toEar(dx, dz, d, 0.8), s = l.size;
      const play = (n, v) => { this.level[n] = v * g; f.loops[n].set(v * g * MIX[n], how); };
      // (not by its flicker: a loudness that flutters sounds like wind on a microphone)
      const up = 1 + 0.25 * (l.flare ?? 0);
      play('flames', smooth(0, 0.4, s) * (1 - 0.25 * smooth(0.7, 1.1, s)) * up);
      play('roar', smooth(0.5, 1.15, s) * up);
      play('coals', l.fire.lit ? 0 : smooth(0.03, 0.5, l.heat));
      play('sizzle', (l.cave ? 0 : wet) * Math.min(0.5 * l.heat + 0.5 * s, 1));

      const fresh = l.fed !== f.fed && this.fires.time - l.fed < 2;            // (not wood put on while the sound was off)
      f.fed = l.fed;
      if (fresh) E.hit('flare', { gain: MIX.flare * g * (0.45 + 0.75 * l.burst), ...how, wait: 0.15, rate: 0.95 + 0.15 * Math.random() });
      if (f.lit && !l.fire.lit) E.hit('dying', { gain: MIX.dying * g, ...how });
      f.lit = l.fire.lit;
      // crackles: more from a bigger fire and from fresh wood; most are small, now and then one makes you look round
      if (d < 45) {
        const often = (l.fire.lit ? 0.7 + 5 * s * s : 0) * (1 + 2.5 * (l.flare ?? 0));
        if (Math.random() < often * dt) E.hit('crackle', { gain: MIX.crackle * g * (0.1 + 0.9 * Math.random() ** 2.6), ...how, rate: 0.8 + 0.5 * Math.random(), wait: Math.random() * 0.05 });
      }
    }
    for (const id of gone) { for (const v of Object.values(this.burning.get(id).loops)) v.end(); this.burning.delete(id); }
  }
}
