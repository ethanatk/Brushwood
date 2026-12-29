// Playing together. One player hosts: their browser tab is the game's server. Friends join with
// the host's 6-digit code; the code only finds the host (through the little matching service in
// serve.mjs), and from then on everyone talks to the host directly, browser to browser (WebRTC).
//
// Each friend has two channels to the host: "ctl", reliable and in order, for things that must
// arrive (hello, who's here, the time and weather), and "pos", where late messages are dropped
// rather than waited for, for where everyone is 15 times a second.
// The host decides: the world's seed, the time of day and the weather, and who is in the game.

import { COLORS, clean } from '../look.js';
import { KINDS } from '../game/fish.js';
import { oar } from '../game/canoe.js';

export { COLORS };

// Public STUN servers let two browsers behind home routers find a way to reach each other. A few
// networks need a TURN relay as well; that needs an account somewhere, so it isn't set up yet.
const ICE = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }];
const SEND_HZ = 15;
const MODES = { walk: 0, fly: 1, tent: 2, atv: 3, swim: 4, climb: 5, boat: 6, aboard: 7, bed: 8, canoe: 9, bow: 10 };      // how someone is getting about (boat: at its helm; aboard: on its bench; canoe: in its stern, steering; bow: in its bow; bed: in the bedroll in their tent)
/** The name of a way of getting about, from its number in a track. */
export const modeName = (n) => Object.keys(MODES).find((k) => MODES[k] === n) ?? 'walk';
/** Which way someone's flashlight shines, or they look through their binoculars, [yaw, pitch], as it came over the network; null if they don't, or it makes no sense. */
const beam = (l) => (Array.isArray(l) && l.length === 2 && l.every(Number.isFinite) ? l : null);
/** What someone is doing with their paddle (game/canoe.js, `told`); 0: nothing. */
const paddle = (n) => (oar(n) ? n : 0);
/** Someone's fishing rod, as it comes over the network (game/fishingHands.js, `tell`): what they're doing with it, where the float or the fish
 *  is, and how the rod is held. Null if it's away, or makes no sense. */
export const RODS = ['ready', 'swing', 'cast', 'wait', 'fight', 'show'];
function tackle(r) {
  if (!Array.isArray(r) || r.length !== 11 || !r.every(Number.isFinite) || !RODS[r[0]]) return null;
  const [state, x, y, z, hard, lean, dip, reeling, kind, kg, yaw] = r, k = (v, a, b) => Math.min(Math.max(v, a), b);
  return { state: RODS[state], x, y, z, hard: k(hard, 0, 1.5), lean: k(lean, -1, 1), dip: k(dip, 0, 1), reeling: reeling > 0, kind: KINDS[kind] ?? null, kg: k(kg, 0, 100), yaw, sent: r };
}
const LINED = ['cast', 'wait', 'fight'];
/** Between two of those, k of the way. */
function between(a, b, k) {
  if (!a || !b) return b;
  const o = { ...b }, both = LINED.includes(a.state) && LINED.includes(b.state) && Math.hypot(a.x - b.x, a.z - b.z) < 8;
  if (both) for (const n of ['x', 'y', 'z']) o[n] = a[n] + (b[n] - a[n]) * k;
  if (a.state === b.state) for (const n of ['hard', 'lean', 'dip']) o[n] = a[n] + (b[n] - a[n]) * k;
  o.yaw = turned(a.yaw, b.yaw, k);
  return o;
}
/** From angle a, k of the way to b, turning the short way round. */
const turned = (a, b, k) => { const d = b - a; return a + (d - Math.round(d / (2 * Math.PI)) * 2 * Math.PI) * k; };
const DELAY = 0.15;             // s: others are drawn this far in the past, so there's always a next snapshot
const SHAKY = 15000;            // ms a dropped connection has to come back before it counts as gone

/** The messages the matching service has for us, and a way to send one to a peer. */
class Signal {
  constructor(code, id, token, onMessage) {
    Object.assign(this, { code, id, token });
    this.events = new EventSource(`/net/events?${new URLSearchParams({ code, id, token })}`);
    this.events.onmessage = (e) => onMessage(JSON.parse(e.data));
  }
  send(to, data) {
    return fetch('/net/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: this.code, id: this.id, token: this.token, to, data }) });
  }
  close() { this.events.close(); }
}

/** One browser-to-browser connection, with its two channels. The host starts each one. */
class Link {
  constructor(signal, remote, starts, on) {
    this.signal = signal; this.remote = remote; this.on = on;
    this.pending = [];          // network candidates that arrived before the offer or answer
    this.open = false;
    this.pc = new RTCPeerConnection({ iceServers: ICE });
    this.pc.onicecandidate = (e) => { if (e.candidate) signal.send(remote, { ice: e.candidate.toJSON() }); };
    // "disconnected" is often a hiccup (a Wi-Fi blip, a busy network) that mends by itself in a few seconds,
    // so it gets a while to come back before the link is given up; "failed" and "closed" are for good
    this.pc.onconnectionstatechange = () => {
      const s = this.pc.connectionState;
      if (s === 'failed' || s === 'closed') { this.close(); return; }
      if (s === 'disconnected' && this.open && !this.shaky) {
        this.shaky = setTimeout(() => this.close(), SHAKY);
        this.on.shaky?.(true);
      } else if (s === 'connected' && this.shaky) {
        clearTimeout(this.shaky); this.shaky = null;
        this.on.shaky?.(false);
      }
    };
    if (starts) {
      this.attach(this.pc.createDataChannel('ctl'));
      this.attach(this.pc.createDataChannel('pos', { ordered: false, maxRetransmits: 0 }));
      this.pc.createOffer().then((o) => this.pc.setLocalDescription(o)).then(() => signal.send(remote, { sdp: this.pc.localDescription }));
    } else {
      this.pc.ondatachannel = (e) => this.attach(e.channel);
    }
    this.timeout = setTimeout(() => { if (!this.open) this.close(); }, 25000);
  }

  attach(ch) {
    this[ch.label] = ch;
    ch.onmessage = (e) => this.on.message(JSON.parse(e.data), ch.label);
    ch.onopen = () => {
      if (this.ctl?.readyState === 'open' && this.pos?.readyState === 'open' && !this.open) {
        this.open = true; clearTimeout(this.timeout); this.on.open();
      }
    };
    ch.onclose = () => this.close();
  }

  async handle(data) {
    if (data.sdp) {
      await this.pc.setRemoteDescription(data.sdp);
      if (data.sdp.type === 'offer') {
        await this.pc.setLocalDescription(await this.pc.createAnswer());
        this.signal.send(this.remote, { sdp: this.pc.localDescription });
      }
      for (const c of this.pending.splice(0)) await this.pc.addIceCandidate(c).catch(() => {});
    } else if (data.ice) {
      if (this.pc.remoteDescription) await this.pc.addIceCandidate(data.ice).catch(() => {});
      else this.pending.push(data.ice);
    }
  }

  send(msg, ch = 'ctl') { const c = this[ch]; if (c?.readyState === 'open') c.send(JSON.stringify(msg)); }

  close() {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.timeout); clearTimeout(this.shaky);
    this.pc.close();
    this.on.close();
  }
}

async function post(path, obj) {
  const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(obj) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `the matching service said ${r.status}`);
  return j;
}

/**
 * The game session: solo, hosting, or joined to someone. The game supplies:
 *   self()        → { x, y, z, yaw, mode, light, rod, glass, oar }  where you are (y at your feet); light: which way your flashlight shines, [yaw, pitch], or null;
 *                 rod: what you're doing with your fishing rod (tackle(), above), or null; glass: which way you're looking through binoculars, [yaw, pitch], or null;
 *                 oar: in a canoe, what you're doing with your paddle (paddle(), above)
 *   world()       → { hour, timeRuns, dayMinutes, weather }  (host)
 *   setWorld(w)   apply the host's time and weather (when joined)
 *   seed          the island this tab built
 *   answer(from, m)   a player asks for something (host, or alone): decide, and reply with event()
 *   apply(m)      something happened in the world
 *   snapshot()    → everything that has happened so far, for someone joining (host)
 *   restore(s)    take that on when joining; null: back to your own world
 *   bigfoot       tell() → where he is and what he's doing, or null (host); hear(time, that) (when joined)
 *   deer          tell() → those that have moved (host); hear(time, that) (when joined)
 *   seals, eagles, ravens, gulls, thrushes, wrens, chickadees, squirrels, owls, loons, harlequins, goldeneyes, herons, grouse, otters, minks, seaOtters, seaLions, goats, humpbacks, orcas, bears   the same
 * and listens with onChange() (players, status) and onWelcome({ seed, near }) when joining.
 */
export class Net {
  constructor(game) {
    this.game = game;
    this.role = 'solo';
    this.code = null;
    this.myId = null;
    this.name = '';
    this.players = new Map();   // id → { id, name, color, look, track: [{ t, x, y, z, yaw, mode, light, rod, glass, oar }] }
    this.look = clean(null);    // how you'd like to look (look.js); the game sets it
    this.links = new Map();     // host: peer id → Link
    this.status = '';
    this.onSay = () => {};      // (text) something to tell the player
    this.sendTimer = 0; this.worldTimer = 0;
    this.offset = null;         // joined: host's clock minus ours, in s
    this.onChange = () => {};
    this.onWelcome = () => {};
    this.onEnded = () => {};
    this.onJoined = () => {};   // host: (id, key) someone is in; key: how they're known again another time
    this.onLeft = () => {};     // host: (id)
    this.onLook = () => {};     // (id) someone's look has changed, or they've been given another jacket color
  }

  now() { return performance.now() / 1000; }
  /** The moment others are drawn at, on the host's clock. */
  renderTime() { return (this.role === 'client' ? this.now() + (this.offset ?? 0) : this.now()) - DELAY; }
  say(s) { this.status = s; this.onSay(s); this.onChange(); }
  /** Asked to join, and not let in yet: nothing asked of a host now would reach it. */
  get joining() { return this.role === 'client' && !this.welcomed; }

  // ------------------------------------------------------------ hosting
  async host(name) {
    this.leave(true);
    this.name = name;
    this.say('Opening a game…');
    const r = await post('/net/host', {});
    this.role = 'host'; this.code = r.code; this.myId = 'host';
    this.players.set('host', { id: 'host', name, color: this.look.color, look: this.look, track: [], me: true });
    this.signal = new Signal(r.code, r.id, r.token, (m) => this.hostSignal(m));
    this.say(`Hosting. Friends join with code ${r.code}.`);
  }

  hostSignal(m) {
    if (m.type === 'join') {
      const id = m.from;
      const link = new Link(this.signal, id, true, {
        open: () => {},
        message: (msg, ch) => this.hostMessage(id, msg, ch),
        close: () => { if (!this.leaving) this.dropPlayer(id); },
        shaky: (on) => { const p = this.players.get(id); if (p) this.say(on ? `Lost touch with ${p.name}. Waiting for them…` : `${p.name} is back.`); },
      });
      this.links.set(id, link);
    } else if (m.type === 'signal') this.links.get(m.from)?.handle(m.data);
  }

  hostMessage(id, msg, ch) {
    const link = this.links.get(id);
    if (msg.t === 'hello' && !this.players.has(id)) {
      const name = String(msg.name || 'Hiker').slice(0, 16);
      const look = clean(msg.look), color = this.colorFor(id, look.color);
      const p = { id, name, color, look: { ...look, color }, track: [], key: typeof msg.key === 'string' ? msg.key.slice(0, 64) : null };     // the key stays here: nobody else is told it
      this.players.set(id, p);
      const me = this.game.self();
      link.send({ t: 'welcome', id, color, seed: this.game.seed, time: this.now(), world: this.game.world(), near: me,
        players: [...this.players.values()].map(({ id, name, color, look }) => ({ id, name, color, look })), state: this.game.snapshot() });
      this.broadcast({ t: 'joined', id, name, color, look: p.look }, id);
      this.say(`${name} joined.`);
      this.onJoined(id, p.key);
    } else if (msg.t === 'g' && this.players.has(id)) {
      this.game.answer(id, msg.m);
    } else if (msg.t === 'look' && this.players.has(id)) {
      this.restyle(id, msg.look);
    } else if (msg.t === 'p' && ch === 'pos') {
      const p = this.players.get(id);
      if (p) push(p.track, { t: this.now(), x: msg.x, y: msg.y, z: msg.z, yaw: msg.yaw, mode: msg.m, light: beam(msg.l), rod: tackle(msg.r), glass: beam(msg.o), oar: paddle(msg.q) });
    }
  }

  dropPlayer(id) {
    this.links.delete(id);
    const p = this.players.get(id);
    if (!p) return;
    this.players.delete(id);
    this.broadcast({ t: 'left', id });
    this.onLeft(id);
    this.say(`${p.name} left.`);
  }

  /** Host: the jacket color someone asked for, if nobody else has it; else the first nobody has. */
  colorFor(id, want) {
    const used = new Set([...this.players.values()].filter((p) => p.id !== id).map((p) => p.color));
    return !used.has(want) ? want : COLORS.find((c) => !used.has(c)) ?? want;
  }

  /** Host: someone's new look, made safe, given a color, and told to everyone. */
  restyle(id, want) {
    const p = this.players.get(id);
    if (!p) return;
    const look = clean(want), color = this.colorFor(id, look.color);
    p.look = { ...look, color }; p.color = color;
    this.broadcast({ t: 'look', id, look: p.look, color });
    this.onLook(id);
  }

  /** You've changed how you look (or how you'd like to). */
  setLook(look) {
    this.look = clean(look);
    if (this.role === 'host') this.restyle('host', this.look);
    else if (this.role === 'client' && this.welcomed) this.hostLink?.send({ t: 'look', look: this.look });
  }

  broadcast(msg, except, ch = 'ctl') { for (const [id, l] of this.links) if (id !== except) l.send(msg, ch); }

  /** The host changed the time or weather: tell everyone now rather than at the next regular update. */
  worldChanged() { if (this.role === 'host') this.broadcast({ t: 'world', ...this.game.world() }); }

  // ------------------------------------------------------------ things happening in the world
  // Anything that changes the world goes: request() to the host → the game's answer() there →
  // event() back to everyone. Alone, you are the host, so the game needn't care which it is.

  request(m) {
    if (this.joining) return;                     // the game holds back anything costly meanwhile (main.js, `joining`)
    if (this.role === 'client') this.hostLink?.send({ t: 'g', m }); else this.game.answer('host', m);
  }

  /** Host (or alone): something happened, for everyone or for one player. Here it applies at once. */
  event(m, to = null) {
    if (to === null) this.broadcast({ t: 'g', m });
    else if (to !== 'host') { this.links.get(to)?.send({ t: 'g', m }); return; }
    this.game.apply(m);
  }

  // ------------------------------------------------------------ joining
  async join(code, name) {
    code = String(code).trim();
    if (!/^\d{6}$/.test(code)) throw new Error('a join code is 6 digits');
    this.leave(true);
    this.name = name;
    this.say(`Looking for game ${code}…`);
    const r = await post('/net/join', { code });
    this.role = 'client'; this.code = code; this.myId = r.id;
    this.signal = new Signal(code, r.id, r.token, (m) => {
      if (m.type === 'closed') { if (!this.hostLink?.open) this.end('That game has closed.'); }
      else if (m.type === 'signal' && m.from === 'host') {
        if (!this.hostLink) this.hostLink = new Link(this.signal, 'host', false, {
          open: () => { this.hostLink.send({ t: 'hello', name, key: this.game.key, look: this.look }); this.say('Connected. Saying hello…'); },
          message: (msg) => this.clientMessage(msg),
          close: () => { if (!this.leaving) this.end(this.welcomed ? 'The host has left the game.' : 'Couldn\u2019t connect to that game.'); },
          shaky: (on) => this.say(on ? 'Lost touch with the host. Waiting for the connection to come back…' : `Back in game ${this.code}.`),
        });
        this.hostLink.handle(m.data);
      }
    });
    this.say('Connecting to the host…');
  }

  clientMessage(msg) {
    if (msg.t === 'welcome') {
      this.game.setWorld(msg.world);      // first: the game puts your own island by before anyone here is known
      this.welcomed = true;
      this.myId = msg.id;
      this.offset = msg.time - this.now();
      for (const p of msg.players) this.players.set(p.id, { ...p, look: clean({ ...p.look, color: p.color }), track: [], me: p.id === msg.id });
      this.game.restore(msg.state);
      this.say(`In game ${this.code}.`);
      this.onWelcome({ seed: msg.seed, near: msg.near });
      this.signal.close();      // connected: the matching service isn't needed any more
    } else if (msg.t === 'joined') {
      this.players.set(msg.id, { id: msg.id, name: msg.name, color: msg.color, look: clean({ ...msg.look, color: msg.color }), track: [] });
      this.say(`${msg.name} joined.`);
    } else if (msg.t === 'left') {
      const p = this.players.get(msg.id);
      this.players.delete(msg.id);
      if (p) this.say(`${p.name} left.`);
    } else if (msg.t === 'g') {
      if (this.welcomed) this.game.apply(msg.m);        // before that, the welcome will bring it
    } else if (msg.t === 'world') {
      this.game.setWorld(msg);
    } else if (msg.t === 'look') {
      const p = this.players.get(msg.id);
      if (p) { p.color = msg.color; p.look = clean({ ...msg.look, color: msg.color }); this.onLook(msg.id); }
    } else if (msg.t === 'bye') {
      this.end('The host has ended the game.');
    } else if (msg.t === 's') {
      // where everyone is, on the host's clock. Keep the clock offset honest: the smallest
      // offset seen is the one with the least network delay in it
      const off = msg.time - this.now();
      this.offset = this.offset === null ? off : Math.max(Math.min(this.offset, off), this.offset - 0.002);
      for (const [id, x, y, z, yaw, mode, light, rod, glass, oar] of msg.p) {
        const p = this.players.get(id);
        if (p && !p.me) push(p.track, { t: msg.time, x, y, z, yaw, mode, light: beam(light), rod: tackle(rod), glass: beam(glass), oar: paddle(oar) });
      }
      if (this.welcomed) { this.game.bigfoot.hear(msg.time, msg.b); this.game.deer.hear(msg.time, msg.d); this.game.eagles.hear(msg.time, msg.e); this.game.ravens.hear(msg.time, msg.v); this.game.gulls.hear(msg.time, msg.g); this.game.thrushes.hear(msg.time, msg.h); this.game.wrens.hear(msg.time, msg.w); this.game.chickadees.hear(msg.time, msg.c); this.game.squirrels.hear(msg.time, msg.q); this.game.owls.hear(msg.time, msg.o); this.game.loons.hear(msg.time, msg.n); this.game.harlequins.hear(msg.time, msg.k); this.game.goldeneyes.hear(msg.time, msg.y); this.game.herons.hear(msg.time, msg.a); this.game.grouse.hear(msg.time, msg.r); this.game.otters.hear(msg.time, msg.m); this.game.goats.hear(msg.time, msg.x); this.game.minks.hear(msg.time, msg.i); this.game.seaOtters.hear(msg.time, msg.u); this.game.seals.hear(msg.time, msg.l); this.game.seaLions.hear(msg.time, msg.j); this.game.humpbacks.hear(msg.time, msg.f); this.game.orcas.hear(msg.time, msg.z); this.game.bears.hear(msg.time, msg.s); }
    }
  }

  // ------------------------------------------------------------ both
  end(why) {
    this.leave(true);
    this.say(why);
    this.onEnded(why);
  }

  leave(quiet = false) {
    this.leaving = true;        // closing our own connections isn't someone leaving
    if (this.role === 'host') this.broadcast({ t: 'bye' });
    for (const l of this.links.values()) l.close();
    this.links.clear();
    this.hostLink?.close();
    this.signal?.close();
    this.signal = this.hostLink = null;
    // a host's friends have all gone, as far as its world goes: their ids are handed out afresh in the next game,
    // so nothing of theirs may stay under them (their tents wait for them by key instead)
    if (this.role === 'host') for (const id of this.players.keys()) if (id !== 'host') this.onLeft(id);
    this.players.clear();
    const visiting = this.role === 'client' && this.welcomed;
    this.role = 'solo'; this.code = this.myId = null; this.welcomed = false; this.offset = null;
    this.leaving = false;
    if (visiting) this.game.restore(null);        // once it's your own world again: what's in it is asked and answered here
    if (!quiet) this.say('Playing alone.');
    else this.onChange();
  }

  /** Every frame: send where we are, and (host) where everyone is. */
  update(dt) {
    if (this.role === 'solo') return;
    this.sendTimer += dt; this.worldTimer += dt;
    if (this.sendTimer < 1 / SEND_HZ) return;
    this.sendTimer %= 1 / SEND_HZ;
    const s = this.game.self();
    const r = (v) => Math.round(v * 100) / 100, fine = (a) => a?.map((v) => Math.round(v * 1000) / 1000), light = fine(s.light), glass = fine(s.glass);
    if (this.role === 'client' && this.welcomed) {
      this.hostLink.send({ t: 'p', x: r(s.x), y: r(s.y), z: r(s.z), yaw: r(s.yaw), m: MODES[s.mode] ?? 0, l: light, r: s.rod ?? undefined, o: glass, q: s.oar || undefined }, 'pos');
    } else if (this.role === 'host' && this.links.size) {
      const p = [['host', r(s.x), r(s.y), r(s.z), r(s.yaw), MODES[s.mode] ?? 0, light, s.rod, glass, s.oar || undefined]];
      for (const pl of this.players.values()) {
        const last = pl.track[pl.track.length - 1];
        if (!pl.me && last) p.push([pl.id, last.x, last.y, last.z, last.yaw, last.mode, last.light, last.rod?.sent, last.glass, last.oar || undefined]);
      }
      this.broadcast({ t: 's', time: this.now(), p, b: this.game.bigfoot.tell(), d: this.game.deer.tell(), e: this.game.eagles.tell(), v: this.game.ravens.tell(), g: this.game.gulls.tell(), h: this.game.thrushes.tell(), w: this.game.wrens.tell(), c: this.game.chickadees.tell(), q: this.game.squirrels.tell(), o: this.game.owls.tell(), n: this.game.loons.tell(), k: this.game.harlequins.tell(), y: this.game.goldeneyes.tell(), a: this.game.herons.tell(), r: this.game.grouse.tell(), m: this.game.otters.tell(), x: this.game.goats.tell(), i: this.game.minks.tell(), u: this.game.seaOtters.tell(), l: this.game.seals.tell(), j: this.game.seaLions.tell(), f: this.game.humpbacks.tell(), z: this.game.orcas.tell(), s: this.game.bears.tell() }, null, 'pos');
      if (this.worldTimer > 3) { this.worldTimer = 0; this.worldChanged(); }
    }
  }

  /** Where another player is at time t (between the two snapshots either side of it). */
  static sample(track, t) {
    if (!track.length) return null;
    let i = track.length - 1;
    while (i > 0 && track[i - 1].t > t) i--;
    const b = track[i], a = track[i - 1];
    if (!a || t >= b.t) return b;
    if (t <= a.t) return a;
    const k = (t - a.t) / (b.t - a.t);
    const way = (p, q) => (p && q ? [turned(p[0], q[0], k), p[1] + (q[1] - p[1]) * k] : q);
    return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k, yaw: turned(a.yaw, b.yaw, k), mode: b.mode, light: way(a.light, b.light), rod: between(a.rod, b.rod, k), glass: way(a.glass, b.glass), oar: b.oar ?? 0 };
  }
}

/** Add a moment to a track, unless it comes late. */
export function push(track, s) {
  if (track.length && s.t <= track[track.length - 1].t) return;
  track.push(s);
  if (track.length > 40) track.splice(0, track.length - 40);
}
