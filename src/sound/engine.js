// Playing sounds: loops that fade up and down, and hits that play once. What should be heard, and how loud, is soundscape.js.
//
// A browser lets a page make sound only once the player has clicked or pressed a key, so everything here can be asked
// for sooner and simply stays silent until then (see `ctx`).
//
//   ambience (wind, rain) ─┐
//   places (fire, water) ──┼─→ each its own dulling, for inside a tent → volume → a limiter → the speakers
//   close (yours, menus) ──┘   (never dulled)
import { SOUNDS } from './synth.js';
import { fetchTakes } from './recordings.js';

const QUIET = 0.0008;           // as good as silent
const MOST = 56;                // hits playing at once
const FULL = 2;                 // the gain at full volume

export class Engine {
  constructor({ on = true, volume = 0.8 } = {}) {
    this.on = on; this.volume = volume;
    this.ctx = null;
    this.takes = new Map();     // name → [AudioBuffer]
    this.recordings = 0;        // how many there are of them, once known
    this.loaded = false;        // all there that will be
    this.loops = new Set();
    this.hits = 0;
    this.lastTake = {};
    const wake = () => this.wake();
    for (const e of ['pointerdown', 'keydown']) addEventListener(e, wake, { capture: true });      // (each time: a browser may put the sound to sleep again)
    // nothing is drawn in a hidden tab, so nothing would tell the loops to change
    document.addEventListener('visibilitychange', () => this.settle());
  }

  /** Have the sounds made, and the recordings fetched; they can be played as each arrives. */
  async load() {
    try { for (const r of await Promise.allSettled([this.make(), this.fetch()])) if (r.status === 'rejected') throw r.reason; } finally { this.loaded = true; }
  }
  /** How many of them are here, 0..1. */
  get share() { return this.loaded ? 1 : Math.min(this.takes.size / (Object.keys(SOUNDS).length + this.recordings), 0.99); }

  /** The recordings (recordings.js). Any that can't be had are simply not heard. */
  fetch() { return fetchTakes((name, takes) => this.takes.set(name, takes), (n) => { this.recordings = n; }); }

  make(names = Object.keys(SOUNDS)) {
    return new Promise((resolve, reject) => {
      const w = new Worker(new URL('./synthWorker.js', import.meta.url), { type: 'module' });
      let left = names.length;
      w.onerror = (e) => { console.error('sounds:', e.message || e); reject(new Error(e.message || 'the sounds could not be made')); };
      w.onmessage = ({ data }) => {
        this.takes.set(data.name, data.takes.map(({ channels }) => {
          const b = new AudioBuffer({ length: channels[0].length, numberOfChannels: channels.length, sampleRate: data.rate });
          channels.forEach((c, i) => b.copyToChannel(c, i));
          return b;
        }));
        if (!--left) resolve();
      };
      w.postMessage({ names });
    });
  }

  wake() {
    if (!this.ctx) {
      let ctx;
      try { ctx = new AudioContext({ latencyHint: 'interactive' }); } catch (e) { console.warn('no sound:', e); return; }
      this.ctx = ctx;
      this.out = new GainNode(ctx, { gain: 0 });
      // many things at once can add up to more than the speakers take: this holds the loudest moments down
      this.limit = new DynamicsCompressorNode(ctx, { threshold: -5, knee: 4, ratio: 16, attack: 0.003, release: 0.2 });
      this.out.connect(this.limit).connect(ctx.destination);
      this.bus = {};
      for (const k of ['ambience', 'places', 'close']) { this.bus[k] = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 20000, Q: 0.3 }); this.bus[k].connect(this.out); }
      // the ring of rock all round, in a cave: silent till echo() says so
      const n = Math.round(ctx.sampleRate * 2.6), ring = ctx.createBuffer(2, n, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) { const o = ring.getChannelData(ch); let y = 0; for (let i = 0; i < n; i++) { const t = i / ctx.sampleRate; y += (Math.random() * 2 - 1 - y) * (0.12 + 0.5 * Math.exp(-t * 4)); o[i] = t < 0.012 ? 0 : y * Math.exp(-t * 2.4); } }
      this.rings = new GainNode(ctx, { gain: 0 });
      this.hollow = new ConvolverNode(ctx, { buffer: ring });
      this.hollow.connect(this.rings).connect(this.out);
    }
    this.settle();
  }

  setOn(on) { this.on = on; if (on) this.wake(); this.settle(); }
  setVolume(v) { this.volume = v; this.settle(); }

  /** Go by the options, and by whether the page can be seen. */
  settle() {
    const c = this.ctx;
    if (!c) return;
    const up = this.on && !document.hidden;
    this.out.gain.setTargetAtTime(up ? FULL * this.volume ** 2 : 0, c.currentTime, 0.06);      // squared: the ear hears halfway as about halfway
    clearTimeout(this.sleep);
    if (up) { if (c.state !== 'running') c.resume().catch(() => {}); } else this.sleep = setTimeout(() => c.suspend(), 350);
  }

  /** Can a sound be heard at all just now? */
  get awake() { return !!this.ctx && this.on && this.ctx.state === 'running'; }

  /** How dulled a bus is: Hz above which it fades. */
  dull(bus, hz) { if (this.ctx) this.bus[bus].frequency.setTargetAtTime(hz, this.ctx.currentTime, 0.12); }

  /** How much what's near rings on (0..1). The ringing is only worked out while there is any. */
  echo(k) {
    if (!this.ctx || (k < 0.01 && !this.hollows)) return;
    if (k >= 0.01 && !this.hollows) { this.hollows = true; this.bus.places.connect(this.hollow); this.bus.close.connect(this.hollow); }
    this.rings.gain.setTargetAtTime(0.5 * k, this.ctx.currentTime, 0.15);
    if (k < 0.01 && this.rings.gain.value < 0.003) { this.hollows = false; this.bus.places.disconnect(this.hollow); this.bus.close.disconnect(this.hollow); }
  }

  /** A loop to be told how loud it is, as often as you like: set(gain, { pan, cut, rate }). It only runs while it can be heard. */
  loop(name, bus = 'places') { const l = new Loop(this, name, bus); this.loops.add(l); return l; }

  /** Play one of a sound's versions, not the same twice running. gain 0..1+, pan -1..1, cut: Hz it's dulled above, rate: its speed and pitch, wait: s from now. */
  hit(name, { gain = 1, pan = 0, cut = 20000, rate = 1, wait = 0, bus = 'places' } = {}) {
    const all = this.takes.get(name);
    if (!this.awake || !all || gain < QUIET || this.hits >= MOST) return false;
    let k = Math.floor(Math.random() * all.length);
    if (k === this.lastTake[name] && all.length > 1) k = (k + 1 + Math.floor(Math.random() * (all.length - 1))) % all.length;
    this.lastTake[name] = k;
    const c = this.ctx, src = new AudioBufferSourceNode(c, { buffer: all[k], playbackRate: rate }), nodes = [src, new BiquadFilterNode(c, { type: 'lowpass', frequency: cut, Q: 0.3 }), new GainNode(c, { gain }), new StereoPannerNode(c, { pan })];
    nodes.reduce((a, b) => a.connect(b)).connect(this.bus[bus]);
    this.hits++;
    src.onended = () => { this.hits--; nodes.at(-1).disconnect(); };
    src.start(c.currentTime + wait);
    return true;
  }
}

class Loop {
  constructor(engine, name, bus) {
    Object.assign(this, { engine, name, bus });
    this.nodes = null; this.was = {}; this.gain = 0;
  }

  set(gain, { pan = 0, cut = 20000, rate = 1 } = {}) {
    const E = this.engine, c = E.ctx;
    this.gain = gain = gain > QUIET ? gain : 0;
    if (!c) return;
    if (gain && !this.nodes) {
      const buffer = E.takes.get(this.name)?.[0];
      if (!buffer || !E.awake) return;
      const src = new AudioBufferSourceNode(c, { buffer, loop: true, playbackRate: rate });
      const dull = new BiquadFilterNode(c, { type: 'lowpass', frequency: cut, Q: 0.3 }), vol = new GainNode(c, { gain: 0 }), side = new StereoPannerNode(c, { pan });
      src.connect(dull).connect(vol).connect(side).connect(E.bus[this.bus]);
      src.start(0, Math.random() * buffer.duration);          // so two of the same don't run side by side
      this.nodes = { src, dull, vol, side };
      this.was = { gain: 0, pan, cut, rate };
    }
    if (!this.nodes) return;
    const N = this.nodes;
    this.ease('gain', N.vol.gain, gain, 0.002, 0.15);
    this.ease('pan', N.side.pan, pan, 0.01, 0.06);
    this.ease('cut', N.dull.frequency, cut, cut * 0.02, 0.12);
    this.ease('rate', N.src.playbackRate, rate, 0.002, 0.2);
    if (gain) this.silent = 0;
    else if (!this.silent) this.silent = c.currentTime;
    else if (c.currentTime - this.silent > 2) this.stop();
  }

  /** Slide one of its knobs to v, unless it's all but there. */
  ease(k, knob, v, by, tau) {
    if (Math.abs(v - this.was[k]) < by && !(v === 0 && this.was[k] !== 0)) return;
    this.was[k] = v;
    knob.setTargetAtTime(v, this.engine.ctx.currentTime, tau);
  }

  stop() {
    if (!this.nodes) return;
    this.nodes.src.stop(); this.nodes.side.disconnect();
    this.nodes = null; this.silent = 0;
  }

  /** Done with for good: fade away. */
  end() {
    this.engine.loops.delete(this);
    if (!this.nodes) return;
    const { src, vol, side } = this.nodes, t = this.engine.ctx.currentTime;
    vol.gain.setTargetAtTime(0, t, 0.2); src.stop(t + 1.5); src.onended = () => side.disconnect();
    this.nodes = null;
  }
}
