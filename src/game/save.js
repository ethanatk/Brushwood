// Keeping your camp: the island and your pack are saved in this browser as you play, and are there again next time.
//
// Three saves. The island's (one for each seed) is what the host decides about, with the time, the weather and where
// you were; it is only written while it's your own island you're on, never a friend's. The pack goes with you into
// other games, so it has its own; and so has the logbook, which starting over leaves be.
//
// What each part of the game keeps is its own business: save() gives something plain, load() takes it back, and
// throws away whatever no longer makes sense, since a save may be older than the game. Time stands still while the
// game is closed: a fire burns on from where it was.
//
// Two tabs saving over each other would lose things, so only the first one open saves.

const VERSION = 1;
export const CAMP = 'camping.island.';   // an island's save is kept under this and its seed (islands.js lists them)
const EVERY = 5;                        // s between saves (and always on leaving the page)
const WAIT = 2000;                      // ms to wait for another tab to let go: one being reloaded takes a moment

/** The entries of a list that pass a test; nothing at all if it isn't a list. */
export const sound = (list, test) => (Array.isArray(list) ? list.filter((x) => { try { return test(x); } catch { return false; } }) : []);
export const nums = (...v) => v.every(Number.isFinite);
/** 'd7', 'd12' … → 13: the next number for things named this way. */
export const nextAfter = (ids) => 1 + Math.max(0, ...[...ids].map((id) => Number(id.slice(1)) || 0));

export class Save {
  /** island(), pack(), log(): what to write down now. home(): are we on our own island? say(text): something to tell the player. */
  constructor({ seed, island, pack, log = null, home, say, store = localStorage, locks = navigator.locks }) {
    Object.assign(this, { island, pack, log, home, say, store, locks });
    this.names = { island: `${CAMP}${seed}`, pack: 'camping.pack', ...(log ? { log: 'camping.log' } : {}) };
    this.last = {};                     // what each held when last written, so as not to write it again
    this.on = false;                    // are we the one that saves?
    this.timer = 0;
  }

  /** Become the tab that saves, if no other is, and read what there is: { island, pack, log }, each null if there's none. */
  async open() {
    this.on = await this.claim();
    if (!this.on) this.say('Brushwood is open in another tab, so nothing you do in this one will be saved.');
    return { island: this.read('island'), pack: this.read('pack'), ...(this.log ? { log: this.read('log') } : {}) };
  }

  claim() {
    if (!this.locks) return Promise.resolve(true);         // not to be had over plain http on a home network
    return new Promise((done) => {
      // held until the page goes away: the promise inside never settles
      this.locks.request('camping.save', { signal: AbortSignal.timeout(WAIT) }, () => { done(true); return new Promise(() => {}); }).catch(() => done(false));
    });
  }

  read(which) {
    const text = this.store.getItem(this.names[which]);
    if (!text) return null;
    try {
      const got = JSON.parse(text);
      if (got?.v === VERSION) return got;
    } catch { /* set aside, below */ }
    this.setAside(which);
    return null;
  }

  /** A save we can't make sense of: keep a copy rather than write over the only one. */
  setAside(which) {
    this.say(which === 'pack' ? 'Your saved pack couldn’t be read.' : which === 'log' ? 'Your logbook couldn’t be read.' : 'Some of your saved camp couldn’t be read.');
    if (!this.on) return;
    try { this.store.setItem(`${this.names[which]}.unread`, this.store.getItem(this.names[which])); } catch { /* no room: nothing more to be done */ }
  }

  /** Save now. */
  write() {
    if (!this.on) return;
    try {
      if (this.home()) this.put('island', this.island());
      this.put('pack', this.pack());
      if (this.log) this.put('log', this.log());
      this.full = false;
    } catch (e) {
      console.warn('saving:', e);
      if (!this.full) this.say('Your camp couldn’t be saved: this browser has no room left for it.');
      this.full = true;                 // say so once, but keep trying
    }
  }

  put(which, what) {
    const text = JSON.stringify({ v: VERSION, ...what });
    if (text === this.last[which]) return;
    this.store.setItem(this.names[which], text);
    this.last[which] = text;
  }

  update(dt) {
    this.timer += dt;
    if (this.timer < EVERY) return;
    this.timer = 0;
    this.write();
  }

  /** Forget this island and the pack, for good (not the logbook). Nothing more is saved until the page is loaded again. */
  clear() {
    if (!this.on) return;
    this.on = false;
    for (const which of ['island', 'pack']) this.store.removeItem(this.names[which]);
  }
}
