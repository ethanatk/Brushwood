// The island's weather as it is in itself, apart from drawing it. Late March on the outer coast of Southeast
// Alaska (57° N): one Pacific system after another, from the southwest or west, every day or three.
//
// Each system comes as the textbooks draw it, and passes over a spot in this order:
//   high thin cloud (a day ahead) → the cloud lowers and thickens → steady rain at the warm front →
//   the warm sector (mild, low grey cloud, drizzle) → the cold front (a short heavy downpour, a gust, the
//   wind swings round to the west) → cold showery air behind it, clearing → a ridge (calm, clear, cold nights,
//   fog some mornings) → the next one's high cloud.
// Some are deep lows, with a windstorm at the cold front (and not always much rain); some are occluded (no
// warm sector to speak of); some bring sea fog in their mild, slack air. After a cold outbreak, a cold
// outflow wind may blow from the northeast under a clear sky.
// Rain or snow is a matter of temperature: mild southwesterly air snows only high up; the cold air behind a
// cold front, or cold air still lying in place when the next warm front rides up over it, snows down to the beach.
//
// Everything is a function of the seed and the weather's clock (game hours), so every player who knows them
// sees the same weather, the host's or their own. The systems move at V: their structure is squeezed to fit the
// island (a front's rain band some tens of km wide, not hundreds) so it can be watched coming over the sea, while
// each spell lasts about as long on the game clock as it really would.
//
//   new WeatherModel(seed)
//   sample(x, z, t, hod)   the weather over a spot at hour t: hod is the hour of the day there (the sky's clock)
//   carry(t)               how far the air has carried the clouds by then (m), for the shapes of the clouds
//   ground(t, shift)       what the weather has left on the ground: wet, the snow lying at each height, the sea
//   find(what, t, hod)     the soonest hour from t when the island gets that weather (for the dev panel)

const clamp = (x, a = 0, b = 1) => Math.min(Math.max(x, a), b);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const bump = (x, w) => Math.exp(-(x / w) * (x / w));

function hash(i, j, k, s) {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 2147483647) + Math.imul(s, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise3(x, y, z, s) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), fx = x - i, fy = y - j, fz = z - k;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  const a = lerp(lerp(hash(i, j, k, s), hash(i + 1, j, k, s), u), lerp(hash(i, j + 1, k, s), hash(i + 1, j + 1, k, s), u), v);
  const b = lerp(lerp(hash(i, j, k + 1, s), hash(i + 1, j, k + 1, s), u), lerp(hash(i, j + 1, k + 1, s), hash(i + 1, j + 1, k + 1, s), u), v);
  return lerp(a, b, w);
}
const noise1 = (t, s) => { const i = Math.floor(t), f = t - i, u = f * f * (3 - 2 * f); return lerp(hash(i, 0, 0, s), hash(i + 1, 0, 0, s), u); };
function mulberry(a) {
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export const V = 5000;               // m a game hour the systems travel (on screen, a time-lapse of about 80 m/s)
export const CLOUD_BASE = 1100;      // m: the low cloud deck the sky looks for
export const HIGH_BASE = 7500;       // m: high cloud
const T_CLIM = 3.5;                  // °C: late March at sea level here, between systems (the sea is 5 to 6 °C)
const LAPSE = 0.0065;                // °C a meter
export const SNOW_AT = [0, 120, 240, 400];   // m: the heights fresh snow is reckoned at (terrainMaterial.js goes between them)
export const OLD_SNOW = 470;         // m: March's old snow lies from here up, whatever the weather
const LIES = 0.35;                   // how much an hour of steady snow adds to what lies
const FIRST = 30;                    // h: the first system's warm front reaches the island at 6:00 on the second day
const FLOW = (65 * Math.PI) / 180;   // the mean flow aloft goes toward the east-northeast
const FLOW_DIR = [Math.sin(FLOW), -Math.cos(FLOW)];

/** How far down the ground is white (m), from how much snow lies at each of SNOW_AT's heights: -50 is to the beach. */
export function snowLine(snow) {
  let y = OLD_SNOW, k = 1;
  for (let i = SNOW_AT.length - 1; i >= 0; i--) {
    if (snow[i] < 0.5) return y + (SNOW_AT[i] - y) * ((k - 0.5) / (k - snow[i]));
    y = SNOW_AT[i]; k = snow[i];
  }
  return -50;
}
/** The way a wind blowing from compass bearing `deg` goes, in the scene (x east, z south). */
const fromBearing = (deg) => { const b = (deg * Math.PI) / 180; return [-Math.sin(b), Math.cos(b)]; };
/** The hour of the day at weather hour t, the sky's clock being `shift` hours behind the weather's. */
export const dayHour = (t, shift = 0) => (((t - shift) % 24) + 24) % 24;

export class WeatherModel {
  constructor(seed) {
    this.seed = ((seed ?? 1701) * 7919 + 17) | 0;
    this.systems = [];
    this.memo = null;                // ground(): the state on the last grid hour reached
  }

  // ------------------------------------------------------------ the systems, one after another
  /** System i (made as needed, always the same for a seed). */
  system(i) {
    while (this.systems.length <= i) this.systems.push(this.make(this.systems.length));
    return this.systems[i];
  }
  make(i) {
    const r = mulberry(this.seed + i * 977), R = (a, b) => a + (b - a) * r();
    const prev = i > 0 ? this.systems[i - 1] : null;
    const roll = r();
    const kind = i === 1 ? 'classic' : roll < 0.2 ? 'deep' : roll < 0.4 ? 'occluded' : 'classic';
    const s = {
      i, kind,
      C: kind === 'occluded' ? R(0.4, 1.3) : kind === 'deep' ? R(2.5, 5) : R(3.5, 9),     // h of warm sector
      rainK: kind === 'deep' ? (r() < 0.3 ? R(0.3, 0.45) : R(0.85, 1.25)) : kind === 'occluded' ? R(0.6, 0.9) : R(0.7, 1.1),
      windPeak: kind === 'deep' ? R(3.4, 4.4) : kind === 'occluded' ? R(1.3, 1.8) : R(1.5, 2.3),
      Twarm: R(4.5, 8),
      Tcold: r() < 0.3 ? R(-2.2, 1.2) : R(1.8, 4.5),           // a cold outbreak behind the front, or ordinary showery air
      showerK: R(0.45, 1), showerLen: R(8, 20),
      seaFog: kind !== 'deep' && r() < 0.24,
      thunder: kind === 'deep' ? r() < 0.5 : r() < 0.12,
      head: (() => { const b = ((R(40, 85)) * Math.PI) / 180; return [Math.sin(b), -Math.cos(b)]; })(),   // coming from the SW to W
      bend: R(0, 1000),
      ridgeFog: r() < 0.4 ? R(0.75, 1.25) : R(0.1, 0.5),       // how readily fog forms on the calm mornings after it
      dirs: { lead: fromBearing(R(115, 150)), warm: fromBearing(R(195, 235)), post: fromBearing(R(265, 305)), ridge: fromBearing(R(290, 345)) },
    };
    if (s.seaFog) s.windPeak *= 0.6;
    // when its warm front reaches the island: a day or three after the last one's cold front
    const long = r() < 0.18;
    const gap = long ? R(40, 72) : R(13, 40);
    s.tW = i === 0 ? -40 : i === 1 ? FIRST : prev.tW + prev.C + gap;
    // a cold outflow wind from the northeast, in the clear cold air after an outbreak (the coast's "Taku" winds)
    if (prev && prev.Tcold < 1 && s.tW - (prev.tW + prev.C) > 34 && r() < 0.5) {
      const t0 = prev.tW + prev.C + R(16, 26);
      prev.outflow = { t0, len: Math.min(R(10, 22), s.tW - 14 - t0), k: R(2.8, 3.8), dir: fromBearing(R(20, 60)) };
    }
    return s;
  }
  /** The index of the last system whose warm front reaches the island by hour t. */
  index(t) {
    let i = this._i ?? 1;
    while (this.system(i + 1).tW <= t) i++;
    while (i > 0 && this.system(i).tW > t) i--;
    this._i = i;
    return i;
  }

  /** How far the air aloft has carried the clouds by hour t (m, scene x and z). */
  carry(t) {
    return [V * t * FLOW_DIR[0] + 4000 * Math.sin(t / 19), V * t * FLOW_DIR[1] + 4000 * Math.sin(t / 27 + 1)];
  }

  // ------------------------------------------------------------ the weather over a spot
  /**
   * The weather at (x, z) at weather hour t, where it is hod o'clock:
   *   low, high   cloud cover, low/middle and high (0..1)
   *   precip      rain or snow, 0 .. about 1.6 (1 is steady rain)
   *   fog         fog lying on the ground (0..1): sea fog banks, or fog on a calm morning
   *   wind        0.3 (calm) .. 1 (a breeze) .. 1.7 (rain's wind) .. 3+ (a windstorm), and dir, the way it goes
   *   temp        °C at sea level; snowLevel, the height (m) above which what falls is snow
   *   storm       thunder (0..1); conv, how showery (cumulus) the cloud is
   *   phase, h    which part of which system it is (words), and the hours since its warm front
   */
  sample(x, z, t, hod, out = {}) {
    const i0 = this.index(t - 140), i1 = this.index(t + 46);   // everything still felt here, or showing on the horizon
    const [cx, cz] = this.carry(t);
    const u = x - cx, v = z - cz;                            // in the air's own frame: cells and banks ride on it
    let clear = 1, high = 0, precip = 0, fog = 0, wind = 0.45, storm = 0, conv = 0;
    let dx = 0, dz = 0, temp = T_CLIM, phase = 'a ridge of high pressure', near = Infinity, sys = null, hh = 0;
    let ridgeFog = 0.6, outK = 0, ceil = CLOUD_BASE, seaFog = 0;
    const addWind = (w, d, top = w) => { wind = Math.max(wind, top); dx += d[0] * w * w; dz += d[1] * w * w; };
    if (i0 > 0) { const p = this.system(i0 - 1); temp = lerp(p.Tcold, T_CLIM, 0.8); ridgeFog = p.ridgeFog; }
    for (let i = i0; i <= i1; i++) {
      const s = this.system(i), C = s.C;
      const along = x * s.head[0] + z * s.head[1], across = z * s.head[0] - x * s.head[1];
      const bend = (noise1(across / 22000 + s.bend, this.seed + 3) - 0.5) * 2.6;
      const h = t - s.tW - along / V - bend;                 // hours since this system's warm front passed here
      if (h < -34) continue;
      if (h > C + 90) { temp = lerp(s.Tcold, T_CLIM, 0.8); ridgeFog = s.ridgeFog; continue; }   // long gone: as below, at its end
      // which part of it this is
      const toPhase = Math.abs(h - C / 2) - C / 2;
      if (toPhase < near) { near = toPhase; sys = s; hh = h; }
      // cloud: the high cloud a day ahead, then the deck lowering and thickening, until just after the cold front
      high = Math.max(high, 0.85 * smooth(-30, -17, h) * (1 - smooth(C + 0.5, C + 3, h)));
      const brk = noise3(u / 7000, v / 7000, t / 5, this.seed + i * 13);
      let deck = 0.98 * smooth(-11.5, -6, h + (brk - 0.5) * 3) * (1 - smooth(C + 0.5, C + 2.2, h));
      const inWarm = smooth(-0.3, 0.7, h) * (1 - smooth(C - 0.6, C + 0.2, h));
      deck *= 1 - 0.22 * inWarm * smooth(0.55, 0.8, brk);                  // breaks in the warm sector's grey
      // showers in the cold air behind it: cells carried on the wind, fewer as it goes on
      const post = smooth(C + 0.6, C + 2.4, h) * (1 - smooth(C + 3 + s.showerLen * 0.5, C + 3 + s.showerLen, h));
      let cells = 0, cellCloud = 0;
      if (post > 0.001) {
        const n = noise3(u / 3600, v / 3600, t / 1.5, this.seed + i * 7 + 1) * 0.7 + noise3(u / 1500, v / 1500, t / 0.8, this.seed + i * 7 + 2) * 0.3;
        const fewer = smooth(C + 2, C + 3 + s.showerLen, h) * 0.12;
        cells = smooth(0.55 + fewer, 0.7 + fewer, n) * post;
        cellCloud = smooth(0.32 + fewer, 0.62 + fewer, n) * post;
        conv = Math.max(conv, post);
      }
      clear *= 1 - Math.max(deck, cellCloud * 0.95);
      // what falls: the warm front's steady rain (in bands), drizzle in the warm sector, the cold front's
      // downpour, then the showers
      const band = 0.7 + 0.6 * noise3(u / 5000, v / 5000, t / 3, this.seed + i * 5 + 3);
      const wf = s.rainK * 0.75 * smooth(-6.5, -2.5, h + (brk - 0.5) * 1.5) * (1 - smooth(-0.3, 1, h)) * band;
      const drizzle = inWarm * (s.seaFog ? 0.06 : 0.13) * smooth(0.35, 0.65, brk);
      const cf = s.rainK * 1.3 * bump(h - C, s.kind === 'occluded' ? 1.4 : 0.9) * (0.75 + 0.5 * band);
      const showers = cells * s.showerK * 1.15;
      precip = Math.max(precip, wf, drizzle, cf, showers);
      // how low the cloud base comes: hill fog under the warm sector's stratus and in the steady rain
      ceil = Math.min(ceil, lerp(CLOUD_BASE, s.seaFog ? 260 : 380, inWarm), lerp(CLOUD_BASE, 520, smooth(0.15, 0.7, wf + cf)));
      // wind: rising from the southeast ahead of it, southwesterly in the warm sector, a peak at the cold front
      // (long and fierce in a deep low), then westerly to northwesterly and dying away
      const P = s.windPeak, lead = smooth(-13, -1, h) * (1 - smooth(-0.5, 0.8, h));
      const atCold = bump(h - C, s.kind === 'deep' ? 2.4 : 1.2);
      const after = smooth(C, C + 1.2, h) * Math.exp(-Math.max(h - C - 1, 0) / (s.kind === 'deep' ? 7 : 10));
      addWind(P * 0.62 * lead, s.dirs.lead);
      addWind(P * (s.kind === 'deep' ? 0.75 : 0.62) * inWarm, s.dirs.warm);
      const veer = smooth(C - 0.5, C + 0.5, h);               // the wind swings round as the cold front goes through
      addWind(P * atCold * (1 - veer), s.dirs.warm, P * atCold);
      addWind(P * atCold * veer, s.dirs.post, 0);
      addWind(P * 0.62 * after, s.dirs.post);
      // thunder: in a deep low's cold front, and now and then in the cold air's showers (with hail)
      if (s.thunder) storm = Math.max(storm, 0.95 * bump(h - C, 0.7) * smooth(0.4, 0.7, band), cells * 0.55);
      // sea fog: mild air going slack over the cold sea
      if (s.seaFog) {
        const banks = smooth(0.42, 0.62, noise3(u / 2600, v / 2600, t / 6, this.seed + i * 3 + 9));
        seaFog = Math.max(seaFog, smooth(-5, -1.5, h) * (1 - smooth(C - 1.2, C - 0.2, h)) * banks);
      }
      // the temperature: the air already in place, then the warm sector's, then the cold air behind
      temp = lerp(temp, s.Twarm, smooth(-1.6, 0.8, h));
      temp = lerp(temp, s.Tcold, smooth(C, C + 2.5, h));
      temp = lerp(temp, T_CLIM, smooth(C + 24, C + 72, h) * 0.8);
      if (h > 0) ridgeFog = s.ridgeFog;
      // the outflow wind, clear and cold
      const o = s.outflow;
      if (o) {
        const tt = t - o.t0 + (x * o.dir[0] + z * o.dir[1]) / 30000;
        const w = smooth(-2, 2, tt) * (1 - smooth(o.len - 3, o.len + 2, tt));
        if (w > 0) { outK = Math.max(outK, w); addWind(o.k * w * (0.85 + 0.3 * noise1(t * 1.7, this.seed + 5)), o.dir); }
      }
    }
    // between the systems: banks of stratocumulus off the sea, heaping into cumulus by day
    const day = smooth(9, 13, hod) * (1 - smooth(16, 20, hod));
    const lumps = noise3(u / 2500, v / 2500, t / 2, this.seed + 11), sheets = noise3(u / 9000, v / 9000, t / 7, this.seed + 12);
    clear *= 1 - (0.12 + 0.25 * day) * smooth(0.25, 0.6, lumps) - 0.55 * smooth(0.5, 0.75, sheets) * (1 - clear);
    clear *= 1 - 0.7 * smooth(0.55, 0.8, sheets) * smooth(0.3, 0.6, lumps);
    let low = 1 - clear;
    low *= 1 - 0.85 * outK;                                  // the outflow's dry air clears the sky
    high *= 1 - 0.7 * outK;
    // light airs between systems; a calm, clear morning brings fog
    addWind(0.45, [FLOW_DIR[0], FLOW_DIR[1]]);
    const calm = 1 - smooth(0.6, 1.05, wind), sky = 1 - smooth(0.25, 0.65, low);
    const dawn = smooth(1.5, 5, hod) * (1 - smooth(8.5, 11, hod));
    const patch = 0.55 + 0.6 * noise3(u / 3000, v / 3000, t / 3, this.seed + 21);
    fog = Math.max(seaFog, clamp(ridgeFog * calm * sky * dawn * patch * 1.15 * (1 - 0.8 * conv)));   // (not among showers)
    fog *= 1 - smooth(1.3, 2.2, wind);                       // wind clears fog: none in a blow
    // the temperature through the day: a wide swing under a clear sky, hardly any under cloud
    const cover = 1 - (1 - low) * (1 - 0.4 * high);
    temp += (0.8 + 3.2 * (1 - cover)) * Math.cos(((hod - 15) / 24) * 2 * Math.PI) - 0.6 * outK;
    const n = Math.hypot(dx, dz) || 1;
    out.low = clamp(low); out.high = clamp(high); out.precip = precip; out.fog = clamp(fog); out.wind = wind;
    out.dir = [dx / n, dz / n]; out.temp = temp;
    out.snowLevel = (temp - 1.2) / LAPSE - 140 * Math.min(precip, 1.2);   // heavy snow drags the snow line down with it
    out.storm = clamp(storm); out.conv = conv; out.out = outK; out.ceil = ceil;
    out.lid = seaFog > 0.05 && seaFog >= fog * 0.8 ? 170 : 75;             // m: sea fog lies deeper than a morning's
    // in words
    if (sys) {
      const s = sys, h = hh, C = s.C;
      phase = h < -17 ? 'high cloud: a front far off' : h < -6 ? 'a front on its way' : h < -0.3 ? 'the warm front' : h < C - 0.8 ? 'the warm sector'
        : h < C + 1.2 ? 'the cold front' : h < C + 3 + s.showerLen ? 'showers behind the front' : 'a ridge of high pressure';
      if (s.kind === 'deep' && h > -6 && h < C + 6) phase += ' of a deep low';
      out.system = s.i; out.kind = s.kind; out.h = h;
    } else { out.system = -1; out.kind = null; out.h = 0; }
    if (outK > 0.3) phase = 'an outflow wind from the northeast';
    out.phase = phase;
    return out;
  }

  // ------------------------------------------------------------ what it leaves on the ground
  /**
   * The ground at weather hour t (the island's middle): { wet, snow, sea }. wet: how wet everything is; snow: how
   * much fresh snow lies at each of SNOW_AT's heights (0..1: none, patches, all white); sea: the wind the sea has
   * been raised by. Worked out over the last 60 hours, in quarter hours on a fixed grid, so it comes out the same
   * for everyone; between two of them it goes smoothly from one to the next. shift: the sky's clock behind the weather's.
   */
  ground(t, shift = 0) {
    const STEP = 0.25, end = Math.floor(t / STEP);
    let m = this.memo;
    if (!m || m.shift !== shift || m.k > end || end - m.k > 240) {
      m = { k: end - 240, shift, wet: 0, snow: SNOW_AT.map(() => 0), sea: 0.8 };
      m.was = { wet: m.wet, snow: [...m.snow], sea: m.sea };
    }
    const s = this._g || (this._g = {});
    while (m.k < end) {
      m.k++;
      m.was.wet = m.wet; m.was.sea = m.sea; for (let i = 0; i < m.snow.length; i++) m.was.snow[i] = m.snow[i];
      const tt = m.k * STEP, hod = dayHour(tt, shift);
      this.sample(0, 0, tt, hod, s);
      const sun = smooth(7, 10, hod) * (1 - smooth(16, 18.3, hod)) * (1 - smooth(0.4, 0.9, s.low)), dh = STEP;
      const snowAt = (y) => smooth(s.snowLevel - 80, s.snowLevel + 80, y);
      const p = s.precip, snowLow = p * snowAt(5), rainLow = p - snowLow;
      // wet: soaked by rain, dried by sun and wind
      m.wet = clamp(m.wet + dh * (rainLow * 2.2 + snowLow * 0.3) - dh * (p < 0.05 ? 0.1 + 0.3 * sun + 0.05 * s.wind : 0));
      // snow, at each height by its own temperature: steady snow lies in patches after an hour or so and has
      // whitened the ground in two or three, light snow in many. It lies while it's cold, melts in sun, warmth and rain. Mild air melts
      // it far faster when it blows: a warm, damp gale strips fresh snow in an hour or two (as on this coast)
      const gust = 1 + 1.4 * Math.max(s.wind - 0.8, 0);
      for (let i = 0; i < m.snow.length; i++) {
        const y = SNOW_AT[i], T = s.temp - LAPSE * y, falls = p * snowAt(Math.max(y, 5));
        m.snow[i] = clamp(m.snow[i] + dh * falls * LIES - dh * (Math.max(T - 0.5, 0) * 0.035 * gust + sun * 0.1 * (T > -1.5 ? 1 : 0.3) + (p - falls) * 0.35), 0, 1.2);
      }
      // the sea: raised by the wind over hours
      m.sea += (s.wind - m.sea) * (1 - Math.exp(-dh / 3));
    }
    this.memo = m;
    const f = clamp(t / STEP - end), w = m.was;
    return { wet: lerp(w.wet, m.wet, f), snow: m.snow.map((v, i) => Math.min(lerp(w.snow[i], v, f), 1)), sea: lerp(w.sea, m.sea, f) };
  }

  // ------------------------------------------------------------ for the dev panel
  /** The soonest weather hour from t when the island's middle has it, keeping the sky's hour of day `hod` (it
   *  shifts the weather, not the clock); null if not in the next 60 days. what: front, windstorm, fog, snow, snowToRain. */
  find(what, t, hod) {
    if (what === 'front') {                                 // twelve hours before a warm front: its cloud on the horizon
      for (let i = this.index(t) + 1; ; i++) { const s = this.system(i); if (s.tW - 12 > t + 0.5) return s.tW - 12; }
    }
    if (what === 'windstorm') {                             // three hours before a deep low's cold front, or an outflow
      for (let i = this.index(t); i < this.index(t) + 60; i++) {
        const s = this.system(i), at = s.kind === 'deep' ? s.tW + s.C - 3 : Infinity, o = s.outflow ? s.outflow.t0 - 1 : Infinity;
        const best = [at, o].filter((v) => Number.isFinite(v) && v > t + 0.25).sort((a, b) => a - b)[0];
        if (best !== undefined) return best;
      }
      return null;
    }
    const s = {}, s2 = {};
    for (let tt = t + 0.25; tt < t + 24 * 60; tt += 0.25) {
      this.sample(0, 0, tt, hod, s);                        // the clock stays where it is: ask at today's hour
      if (what === 'fog' && s.fog > 0.8) return tt;
      if (what === 'snow' && s.precip > 0.3 && s.snowLevel < 0) return tt;
      if (what === 'snowToRain' && s.precip > 0.25 && s.snowLevel < 0 && s.h > -6 && s.h < 0) {
        this.sample(0, 0, tt + 5, hod, s2);
        if (s2.snowLevel > 150 && s2.precip > 0.2) return tt - 0.5;
      }
    }
    return null;
  }
}
