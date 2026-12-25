// Which islands you've been to, and which one is yours just now. Each seed is an island of its own, and keeps its own camp
// (save.js); the one you were last on is the one the game opens with. A friend's island isn't one of these: you're only
// visiting, and nothing of it is kept here.
import { CAMP } from './save.js';

export const FIRST = 1701;              // the island everyone starts on
export const DIGITS = 9;                // the most a seed may have: short enough to read out to a friend
const HOME = 'camping.home', SEEN = 'camping.islands';

/** What someone typed, or the address says, as a seed: a whole number of up to 9 digits. null if it isn't one. */
export function asSeed(text) {
  const t = String(text ?? '').trim();
  return new RegExp(`^\\d{1,${DIGITS}}$`).test(t) ? Number(t) : null;
}

/** A seed to try: up to 6 digits, which leaves plenty of islands. */
export const anySeed = () => 1 + Math.floor(Math.random() * 999999);

export class Islands {
  constructor(store = localStorage) { this.store = store; }

  /** The island the game opens with. */
  get home() { return asSeed(this.store.getItem(HOME)) ?? FIRST; }

  /** This one is yours from now on. */
  settle(seed) { try { this.store.setItem(HOME, String(seed)); } catch { /* no room: it'll be the last one again next time */ } }

  /** You've stepped onto it, at this time (ms). */
  visit(seed, at = Date.now()) {
    this.settle(seed);
    try { this.store.setItem(SEEN, JSON.stringify({ ...this.seen(), [seed]: at })); } catch { /* no room: its camp still puts it on the list */ }
  }

  /** seed → when you were last there (ms). */
  seen() {
    try {
      const all = JSON.parse(this.store.getItem(SEEN) ?? '{}');
      return Object.fromEntries(Object.entries(all ?? {}).filter(([s, at]) => asSeed(s) !== null && Number.isFinite(at)));
    } catch { return {}; }
  }

  /** Every island you've been to, the last one first: [{ seed, at: ms or null, day: how many days it has seen, or null }].
   *  Those with a camp from before this list was kept are on it too, without the time. */
  list() {
    const all = new Map(Object.entries(this.seen()).map(([s, at]) => [Number(s), { seed: Number(s), at, day: null }]));
    for (let i = 0; i < this.store.length; i++) {
      const key = this.store.key(i), seed = key.startsWith(CAMP) ? asSeed(key.slice(CAMP.length)) : null;
      if (seed === null) continue;
      if (!all.has(seed)) all.set(seed, { seed, at: null, day: null });
      try { const d = JSON.parse(this.store.getItem(key))?.world?.day; if (Number.isInteger(d) && d >= 0) all.get(seed).day = d; } catch { /* it can't be read: save.js says so on going there */ }
    }
    return [...all.values()].sort((a, b) => (b.at ?? 0) - (a.at ?? 0) || a.seed - b.seed);
  }
}

/** When that was, in a word or two: "today", "yesterday", "Dec 3", "Dec 3, 2025". */
export function ago(at, now = Date.now()) {
  const day = (ms) => { const d = new Date(ms); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000; };
  const days = day(now) - day(at), then = new Date(at);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  return then.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(then.getFullYear() === new Date(now).getFullYear() ? {} : { year: 'numeric' }) });
}
