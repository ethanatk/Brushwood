// The theme song, on the title screen: it goes round until you step onto the island, then fades away.
// It plays through the sound engine, so the Sound and Volume options, and a hidden tab, quiet it like everything else.
// How the song is made: tools/music/theme.py.
const SONG = 'assets/music/theme.mp3';
const LEVEL = 0.6;              // so its loudest moments stay just under the engine's limiter
const FADE = 6;                 // s, on the way in

export class Theme {
  constructor(engine) {
    this.engine = engine;
    this.audio = null; this.node = null; this.over = false;
    // fetched whole, so it can go round even from a server that can't send part of a file
    fetch(SONG).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then((b) => {
      if (this.over) return;
      this.audio = new Audio(this.url = URL.createObjectURL(new Blob([b], { type: 'audio/mpeg' })));
      this.audio.loop = true;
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
    }
    if (c.state === 'running') this.audio.play().catch(() => {}); else this.audio.pause();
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
      this.node?.disconnect(); this.audio?.pause();
      if (this.url) URL.revokeObjectURL(this.url);
      this.audio = this.node = null;
    }, FADE * 1000);
  }
}
