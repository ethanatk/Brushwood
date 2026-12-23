// The theme song, on the title screen: it plays once, and under its soft outro the campfire below the menu is heard
// (the same flames and crackles as the island's fires) and burns on alone. Stepping onto the island fades out whichever is playing.
// It plays through the sound engine, so the Sound and Volume options, and a hidden tab, quiet it like everything else.
// How the song is made: tools/music/theme.py.
import { MIX } from './soundscape.js';

const SONG = 'assets/music/theme.mp3';
const LEVEL = 0.6;              // so its loudest moments stay just under the engine's limiter
const FADE = 6;                 // s, on the way in
const LAST = 1;                 // s: the song is silent by this long before its end, and is stopped there (the file's very end has a click in it)
const FIRE_IN = 31, FIRE_UP = 23;    // s before the song's end: the fire begins to be heard, as the orchestra falls away, and is all there, under the whole of the soft outro
const FIRE_OUT = 3;             // s, on the way in
const FIRE = 0.5;               // how loud the fire is, beside sitting right at one on the island: quieter than the song, whose last note rings out over it
const CRACKLES = 3.5;           // a second, about
const TICK = 0.1;               // s
const smooth = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };

export class Theme {
  constructor(engine) {
    this.engine = engine;
    this.audio = null; this.node = null; this.over = false;
    this.sung = false;          // to its end
    this.fire = 0;              // how much of the fire is heard, 0 to 1
    // (never dulled: the title screen isn't in anyone's tent)
    this.flames = engine.loop('flames', 'close'); this.roar = engine.loop('roar', 'close');
    fetch(SONG).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then((b) => {
      if (this.over) return;
      this.audio = new Audio(this.url = URL.createObjectURL(new Blob([b], { type: 'audio/mpeg' })));
      this.follow();
    }).catch((e) => console.warn('no theme song:', e.message));
    // Some browsers let it begin at once (coming back from a game, say). The rest wait for the first click or key, which wakes
    // the engine: its own listeners, added before these, have done so by the time these are called.
    engine.wake();
    this.woken = () => this.follow();
    for (const e of ['pointerdown', 'keydown']) addEventListener(e, this.woken, { capture: true });
  }

  /** Settles once the browser lets the song be heard: at once, or after a click or key. */
  get allowed() {
    const c = this.engine.ctx;
    if (!c || c.state === 'running') return Promise.resolve();
    return new Promise((done) => {
      const look = () => { if (c.state === 'running') { c.removeEventListener('statechange', look); done(); } };
      c.addEventListener('statechange', look);
    });
  }

  /** Play while the engine is awake, and stop where we are while it isn't. */
  follow() {
    const c = this.engine.ctx;
    if (!c || !this.audio || this.over) return;
    if (!this.node) {
      this.node = new GainNode(c, { gain: LEVEL });
      c.createMediaElementSource(this.audio).connect(this.node).connect(this.engine.out);
      c.addEventListener('statechange', this.woken);
      this.ticking = setInterval(() => this.tick(), TICK * 1000);
    }
    if (this.sung) return;      // (playing it again would start it over)
    if (c.state === 'running') this.audio.play().catch(() => {}); else this.audio.pause();
  }

  /** The fire comes up under the song's outro, and stays. */
  tick() {
    if (!this.over) {
      const left = this.sung ? 0 : this.audio.duration - this.audio.currentTime;       // (not a number until the song has been looked at)
      if (left < LAST && !this.sung) { this.sung = true; this.audio.pause(); }
      this.fire = left < FIRE_IN ? 1 - smooth(FIRE_UP, FIRE_IN, left) : 0;
    } else this.fire = Math.max(0, this.fire - TICK / FIRE_OUT);
    const g = FIRE * this.fire;
    this.flames.set(g * MIX.flames);
    this.roar.set(g * MIX.roar * 0.3);
    // mostly small ones, now and then a loud one, as at the fires on the island (soundscape.js)
    if (Math.random() < CRACKLES * TICK) this.engine.hit('crackle', { gain: g * MIX.crackle * (0.1 + 0.9 * Math.random() ** 2.6), pan: 0.3 * (Math.random() - 0.5), rate: 0.8 + 0.5 * Math.random(), wait: Math.random() * TICK, bus: 'close' });
  }

  /** Stepping onto the island: fade away, and be done with. */
  leave() {
    if (this.over) return;
    this.over = true;
    for (const e of ['pointerdown', 'keydown']) removeEventListener(e, this.woken, { capture: true });
    const c = this.engine.ctx;
    c?.removeEventListener('statechange', this.woken);
    this.node?.gain.setTargetAtTime(0, c.currentTime, FADE / 5);
    setTimeout(() => {
      clearInterval(this.ticking);
      this.flames.end(); this.roar.end();
      this.node?.disconnect(); this.audio?.pause();
      if (this.url) URL.revokeObjectURL(this.url);
      this.audio = this.node = null;
    }, FADE * 1000);
  }
}
