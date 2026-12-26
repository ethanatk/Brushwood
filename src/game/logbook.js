// The logbook: every kind of fish you've landed, how many, and the best of each: how big, where, when and who was there.
// It's yours, not the island's: it goes with you into friends' games, and starting your camp over doesn't lose it (save.js).
import { FISH, KINDS } from './fish.js';

const MOST = 6;                         // names kept with a catch
const num = (...v) => v.every(Number.isFinite);

/** What to call that water, for a line in the logbook. w: as fishingWater() has it; boat: what you were in, 'boat' or 'canoe', if anything */
export function whereabouts(w, boat) {
  if (w.sea) return boat ? `At sea, from the ${boat}` : w.rocky > 0.35 ? 'Off the rocks' : 'Off the beach';
  if (w.cave) return 'In a cave';
  const from = boat ? `, from the ${boat}` : '';
  if (w.lake) return `In a lake${from}`;
  return `${w.width < 7 ? 'In a small stream' : w.width < 17 ? 'In a small river' : w.width < 30 ? 'In a river' : 'In a big river'}${from}`;
}

/** 18.25 → "6:15 PM" */
export function clock(hour) {
  const m = Math.floor((((hour % 24) + 24) % 24) * 60), h = Math.floor(m / 60);
  return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

export class Logbook {
  /** now(): { seed, day, hour, friends: [names of those near] }. */
  constructor({ now }) {
    this.now = now;
    this.all = new Map();               // kind → { n, best: { kg, x, z, place, seed, day, hour, friends } }
    this.onChange = () => {};
  }

  get(kind) { return this.all.get(kind) ?? null; }
  /** Kinds caught, of all there are. */
  get found() { return this.all.size; }

  /** One landed. from: the water it was hooked in, with its x and z. 'first' of its kind, 'best' so far, or null. */
  add(kind, kg, from, boat) {
    const had = this.all.get(kind), { seed, day, hour, friends } = this.now();
    const e = had ?? { n: 0, best: null };
    e.n++;
    const best = !had || kg > e.best.kg;
    if (best) e.best = { kg, x: Math.round(from.x), z: Math.round(from.z), place: whereabouts(from, boat), seed, day, hour: Math.round(hour * 100) / 100, friends: friends.slice(0, MOST) };
    this.all.set(kind, e);
    this.onChange();
    return !had ? 'first' : best ? 'best' : null;
  }

  // ------------------------------------------------------------ keeping it (save.js)
  save() { return { fish: Object.fromEntries(this.all) }; }

  load(s) {
    this.all = new Map();
    for (const kind of KINDS) {
      const e = s?.fish?.[kind], b = e?.best;
      if (!Number.isInteger(e?.n) || e.n < 1 || !b || !num(b.kg, b.x, b.z, b.seed, b.day, b.hour) || typeof b.place !== 'string') continue;
      const [lo, , hi] = FISH[kind].kg;
      this.all.set(kind, { n: e.n, best: {
        kg: Math.min(Math.max(b.kg, lo), hi), x: b.x, z: b.z, place: b.place.slice(0, 60), seed: b.seed, day: b.day, hour: b.hour,
        friends: Array.isArray(b.friends) ? b.friends.filter((f) => typeof f === 'string').slice(0, MOST).map((f) => f.slice(0, 16)) : [],
      } });
    }
    this.onChange();
  }
}
