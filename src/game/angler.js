// Fishing, as it goes for one player: the swing and the cast, the float on the water, the bite, the strike, and the fight.
// Only the rules: the keys are fishingHands.js, how it looks render/fishingView.js, and tools/checkFishing.mjs plays it
// thousands of times without either.
//
//   away → ready → swing → cast → wait → fight → show → ready
//
// In a river the float rides down with the current, taking line as it goes, and what bites goes by the water it is passing
// through. At the end of its line it drags, and swings in toward your bank; no fish looks at it then. A hooked fish has
// the current on its side: it mostly runs downstream, and has to be brought back up.
//
// The left button does it all. Held and let go it casts; clicked as the float goes under it strikes; held it reels in.
// In a fight the fish runs and rests by turns. Reel while it rests; while it runs, ease off and let it have line, and
// lean the rod against the way it's going, which tires it sooner. Nothing is measured on screen: `strain` bends the rod
// and is heard in the line, and past 1 for a moment the line snaps.
import { FISH, feeding, pick, stocked } from './fish.js';

const clamp = (x, a = 0, b = 1) => Math.min(Math.max(x, a), b);
const G = 9.8;
export const SWING = 1.1;               // s to swing all the way back
export const NEAREST = 1.5, FURTHEST = 25;      // m a cast goes from the rod's tip: into a small stream, or well out
const LEAVES = 0.13;                    // s into the cast that the float leaves the rod
const HELD = 0.22;                      // s the button is down before it's reeling, not clicking
const REEL = 3.6, HAUL = 2.7;           // m/s the float comes in, and a fish at rest
const LAND = 2.6;                       // m from your feet a beaten fish is lifted out
const MOST_LINE = 45;                   // m on the reel
const SNAPS = 0.75;                     // s over the line's strength before it goes
const SLACK = 25;                       // s without reeling at all before the hook may drop out
const USUAL = 15;                       // s till a bite, on an ordinary day
const FLOWS = 0.12;                     // m/s of current that makes a river of it
const PASSES = 0.6;                     // how much sooner they bite in a river, the float going by many of them
const DRIFT = 32;                       // m of line a drifting float takes with it
const FALLS = 0.9;                      // m the water steps down at once: a waterfall

const runs = (w) => (!w.lake && w.depth > 0 ? Math.hypot(w.fx || 0, w.fz || 0) : 0);      // m/s, in a river

/** How hard a fish pulls: 0.3 a little one .. 1 the biggest in the lakes; a steelhead a little more. */
export const powerOf = (kind, kg) => clamp(0.2 + 0.4 * Math.sqrt(kg) * FISH[kind].power, 0.3, FISH[kind].tough ?? 1);

export class Angler {
  /** water(x, z): { ground, level, depth, fx, fz } and what fish see in it (holding(), fish.js), as it lies there. day(): what feeding() asks for.
   *  rising(x, z): 0..1, whether fish are rising there. */
  constructor({ water, day = () => ({ hour: 12 }), rising = () => 0, rnd = Math.random }) {
    Object.assign(this, { water, day, rising, rnd });
    this.on = () => {};                 // (what, more): something happened
    this.state = 'away';
    this.t = 0;                         // s in this state
    this.held = null;                   // s the button has been down, or null
    this.power = 0;                     // how far back the rod is swung, 0..1
    this.float = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, dip: 0, off: false };       // dip: how far under it's pulled, 0..1; off: left the rod
    this.line = 0;                      // m of line out
    this.bite = this.fish = this.caught = null;
    this.strain = this.lean = 0; this.reeling = false; this.jerk = 0; this.drag = 0;       // jerk: 1 as you strike, dying away
  }

  get out() { return this.state !== 'away'; }
  /** Standing still, with the line out. */
  get busy() { return ['swing', 'cast', 'wait', 'fight', 'show'].includes(this.state); }

  go(state) { this.state = state; this.t = 0; }

  take() { if (this.state === 'away') { this.go('ready'); this.on('out'); } }

  /** Put it away, whatever is going on. A fish on the line gets off. */
  stow() {
    if (this.state === 'away') return;
    if (this.fish) this.on('lost', { why: 'cut', ...this.fish });
    if (this.caught) this.release();
    this.bite = this.fish = null; this.held = null; this.strain = 0; this.power = 0; this.reeling = false;
    this.go('away'); this.on('stowed');
  }

  press() {
    this.held = 0;
    if (this.state === 'ready') { this.go('swing'); this.toldQuiet = this.toldEnd = false; this.power = 0; this.on('swing'); }
    else if (this.state === 'wait') this.strike();
  }

  lift() {
    this.held = null;
    if (this.state === 'swing') { this.go('cast'); this.float.off = false; this.on('cast', { power: this.power }); }
  }

  strike() {
    const b = this.bite;
    this.jerk = 1;
    if (!b) return;
    this.bite = null;
    if (b.phase !== 'take') { this.next(0.8); this.on('early'); return; }
    const f = this.float, { kind, kg } = b;
    this.fish = { kind, kg, power: powerOf(kind, kg), x: f.x, z: f.z, y: f.y - 0.4, vx: 0, vz: 0, E: 1, mode: 'run', side: this.rnd() < 0.5 ? -1 : 1, left: 1.2 + this.rnd(), jump: null, head: 0 };
    this.over = this.slack = 0; this.strain = 0.3; f.dip = 1;
    this.go('fight'); this.on('hooked', this.fish);
  }

  /** When the next one will bite: `soon` times the usual wait. */
  next(soon = 1) {
    const f = this.float, w = this.water(f.x, f.z);
    this.rise = this.rising(f.x, f.z);
    this.quiet = runs(w) < FLOWS && !pick(w, () => 0.5);        // (in a river it may drift to where there are some)
    this.due = this.quiet ? Infinity : this.t + 3 + ((USUAL * (0.35 + 1.1 * this.rnd())) / (feeding(this.day()) * (1 + 1.3 * this.rise))) * soon * (runs(w) < FLOWS ? 1 : PASSES);
  }

  /** hand: where you are, { tip: the rod's, feet, yaw: the way you face }; lean: -1 left .. 1 right. */
  update(dt, hand, lean = 0) {
    if (dt <= 0 || this.state === 'away') return;
    this.t += dt;
    if (this.held !== null) this.held += dt;
    this.jerk *= Math.exp(-dt * 6);
    this.lean += ((this.state === 'fight' ? lean : 0) - this.lean) * (1 - Math.exp(-dt * 7));
    this.reeling = this.held !== null && this.held > (this.state === 'fight' ? 0 : HELD) && (this.state === 'wait' || this.state === 'fight');
    this[this.state]?.(dt, hand);
    if (this.state !== 'fight') this.strain += ((this.state === 'wait' && this.reeling ? 0.14 + 0.05 * this.drag : this.state === 'wait' && this.drag ? 0.05 + 0.06 * this.drag : this.state === 'show' ? 0.25 : 0) - this.strain) * (1 - Math.exp(-dt * 6));
  }

  swing(dt) { this.power = clamp(this.t / SWING); }

  cast(dt, { tip, yaw }) {
    const f = this.float;
    if (!f.off) {
      if (this.t < LEAVES) return;
      const far = NEAREST + (FURTHEST - NEAREST) * this.power, s = 0.55 + far * 0.035, dx = -Math.sin(yaw), dz = -Math.cos(yaw), w = this.water(tip.x + dx * far, tip.z + dz * far);
      Object.assign(f, { off: true, x: tip.x, y: tip.y, z: tip.z, vx: (dx * far) / s, vz: (dz * far) / s, vy: (Math.max(w.level, w.ground) - tip.y) / s + (G * s) / 2, dip: 0 });
      this.on('whirr');
    }
    for (let k = 0, n = Math.max(1, Math.ceil(dt / 0.02)), h = dt / n; k < n; k++) {
      f.vy -= G * h; f.x += f.vx * h; f.y += f.vy * h; f.z += f.vz * h;
      const w = this.water(f.x, f.z), wet = w.depth > 0.08;
      if (f.y > (wet ? w.level : w.ground)) continue;
      this.line = Math.hypot(f.x - tip.x, f.z - tip.z) + 0.4;
      if (!wet) { f.y = w.ground; this.on('aground', f); this.go('back'); return; }
      f.y = w.level;
      this.dragged = this.drag = 0; this.best = 0; this.along = 0;
      this.go('wait'); this.next(); this.on('splash', { ...f, rise: this.rise, river: runs(w) >= FLOWS });
      return;
    }
    if (this.t > 6) this.go('ready');
  }

  /** It came down on land: straight back in. */
  back(dt, hand) { if (this.draw(hand, 14 * dt) || this.t > 2.5) this.go('ready'); }

  /** Bring the float in by up to `by` m. True once it's at the rod. */
  draw({ tip, feet }, by) {
    const f = this.float, dx = tip.x - f.x, dz = tip.z - f.z, d = Math.hypot(dx, dz), w = this.water(f.x, f.z);
    this.line = Math.max(Math.min(this.line, d + 0.3) - by, 0);
    if (d > this.line) { f.x += (dx / d) * (d - this.line); f.z += (dz / d) * (d - this.line); }
    f.y = w.depth > 0.08 ? w.level : w.ground;
    return d < 1 || Math.hypot(feet.x - f.x, feet.z - f.z) < 1.8;
  }

  wait(dt, hand) {
    const f = this.float, { tip } = hand, v = runs(this.water(f.x, f.z)), river = v >= FLOWS;
    if (river) {                                                             // a current carries it, taking line
      const { fx, fz, level } = this.water(f.x, f.z), n = this.water(f.x + fx * 0.9 * dt, f.z + fz * 0.9 * dt);
      if (n.depth > 0.08) { f.x += fx * 0.9 * dt; f.z += fz * 0.9 * dt; }       // (or it has come to rest against the bank)
      if (level - n.level > FALLS) { this.bite = null; f.dip = 0; this.held = null; f.off = false; this.drag = 0; this.go('ready'); this.on('over', f); return; }
      if (!this.reeling) this.line = Math.min(DRIFT, Math.max(this.line, Math.hypot(f.x - tip.x, f.z - tip.z)));
    }
    this.drag = 0;
    if (this.reeling) {
      if (this.bite) { this.bite = null; f.dip = 0; }
      const home = this.draw(hand, REEL * dt), w = this.water(f.x, f.z);
      if (river) this.drag = Math.min(v, 2);
      if (home || w.depth < 0.05) { this.go('ready'); this.held = null; f.off = false; f.dip = 0; this.on('in'); return; }
      this.next();
    } else {
      const dx = f.x - tip.x, dz = f.z - tip.z, d = Math.hypot(dx, dz);
      if (d > this.line) {
        const x = tip.x + (dx / d) * this.line, z = tip.z + (dz / d) * this.line;
        if (river) this.drag = Math.min(v, 2);
        if (!river || this.water(x, z).depth > 0.08) { f.x = x; f.z = z; }
      }
      f.y = this.water(f.x, f.z).level;
    }
    const w = this.water(f.x, f.z);
    if (river && !this.reeling) {                                            // the better the water, the sooner they bite; none, while it drags
      const good = this.drag ? 0 : stocked(w);
      this.due += (1 - good) * dt; this.best = Math.max(this.best, good); this.along += v * dt;
      if (this.drag && this.bite) { this.bite = null; f.dip = 0; }
      if (this.drag && (this.dragged += dt) > 2 && !this.toldEnd) { this.toldEnd = true; this.on('end', { any: this.best > 0.08 }); }
      if (this.best < 0.08 && !this.toldQuiet && (this.t > 9 || this.along > 18)) { this.toldQuiet = true; this.on('quiet', { ...w, river: true }); }
    }
    if (this.quiet && !this.toldQuiet && this.t > 6) { this.toldQuiet = true; this.on('quiet', { ...w, river: false }); }
    this.nibble(dt, w);
  }

  /** It noses at the bait a time or two, and then takes it. */
  nibble(dt, w) {
    const f = this.float, b = this.bite;
    f.dip += ((b?.phase === 'take' ? 1 : b?.phase === 'nip' ? 0.3 : 0) - f.dip) * (1 - Math.exp(-dt * (b?.phase === 'take' ? 14 : 18)));
    if (!b) {
      if (this.t < this.due) return;
      const got = pick(w, this.rnd, this.rise);
      if (!got) { this.next(); return; }
      this.bite = { ...got, phase: 'gap', left: 0.2, nips: 1 + Math.floor(this.rnd() * 2.6) };
      return;
    }
    if ((b.left -= dt) > 0) return;
    if (b.phase === 'nip') { b.phase = 'gap'; b.left = 0.45 + 0.9 * this.rnd(); }
    else if (b.phase === 'gap' && b.nips-- > 0) { b.phase = 'nip'; b.left = 0.14; this.on('nip', f); }
    else if (b.phase === 'gap') { b.phase = 'take'; b.left = 1.25 + 0.35 * this.rnd(); this.on('take', f); }
    else { this.bite = null; this.next(0.7); this.on('missed'); }
  }

  fight(dt, { tip, feet }) {
    const q = this.fish, f = this.float, reel = this.reeling, pw = q.power * (0.6 + 0.4 * q.E);
    const dx = q.x - feet.x, dz = q.z - feet.z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d, rx = -uz, rz = ux;       // out from you, and to your right
    const against = clamp(-this.lean * q.side, -1, 1), run = q.mode === 'run';
    const now = this.water(q.x, q.z), river = runs(now) >= FLOWS, fx = river ? now.fx : 0, fz = river ? now.fz : 0, v0 = Math.hypot(fx, fz);
    const away = clamp(fx * ux + fz * uz, 0, 2.5);                             // m/s the river takes it from you

    // by turns it runs and rests, resting longer the more tired it is
    if ((q.left -= dt) <= 0 || (!run && q.E > 0.28 && d < LAND + 1.2)) {
      if (run) { q.mode = 'rest'; q.left = 1.6 + 1.2 * this.rnd() + 1.8 * (1 - q.E); }
      else {
        q.mode = 'run'; q.left = (1.1 + 1.6 * this.rnd()) * (0.55 + 0.6 * q.power); if (this.rnd() < 0.6) q.side = -q.side;
        if (v0 > 0.3 && this.rnd() < 0.7) q.side = fx * rx + fz * rz > 0 ? 1 : -1;       // downstream, as a rule
        if (q.E > 0.35 && this.rnd() < FISH[q.kind].leap) q.jump = 0;
        this.on('run', q);
      }
    }
    if (q.jump !== null) { if (q.jump === 0) this.on('leap', q); q.jump += dt / 0.75; if (q.jump >= 1) { q.jump = null; this.on('fell', q); } }

    // how it swims: off and to one side; held hard it gets nowhere; resting, it comes as it's drawn
    let vx, vz;
    if (run && q.E > 0) {
      const v = (1.0 + 1.7 * q.power) * (0.5 + 0.5 * q.E), out = (reel ? 0.12 : 0.6 - 0.2 * against) * (d > MOST_LINE - 5 ? 0 : 1), side = 0.75 - 0.25 * against;
      vx = v * (ux * out + rx * q.side * side); vz = v * (uz * out + rz * q.side * side);
    } else {
      const v = reel ? HAUL * (1.2 - 0.6 * pw) : -0.12;
      const s = q.side * 0.12 + 0.6 * this.lean * Math.min(v0, 1);              // (in a river it can be led aside, out of the current)
      vx = -ux * v + rx * s; vz = -uz * v + rz * s;
    }
    const k = 1 - Math.exp(-dt * 5);
    q.vx += (vx - q.vx) * k; q.vz += (vz - q.vz) * k;
    // (q.vx, q.vz: how it swims; the river carries it besides, less when it's held)
    const takes = !river ? 0 : run ? 0.4 : reel ? 0.16 : 0.45, out = MOST_LINE - 1 - d;
    let mx = q.vx + fx * takes, mz = q.vz + fz * takes;
    if (river && out < 0) { const o = mx * ux + mz * uz; if (o > 0) { mx -= o * ux; mz -= o * uz; } }       // the end of the line holds it
    const deep = Math.min(run && q.E > 0.28 ? 0.4 : 0.1, now.lake ? 1 : 0.7 * now.depth), can = (x, z) => { const w = this.water(x, z); return w.depth > deep && !(river && Math.abs(w.level - now.level) > FALLS); };
    if (can(q.x + mx * dt, q.z + mz * dt)) { q.x += mx * dt; q.z += mz * dt; q.stuck = 0; }
    else {                                                                   // the bank: it turns along it, or it's yours
      let slid = false;
      if (reel && d > LAND + 2) for (const a of [0.5, -0.5, 1, -1, 1.45, -1.45]) {       // or, some way off, is brought along it
        const c = Math.cos(a), s = Math.sin(a), x = q.x + (mx * c - mz * s) * dt, z = q.z + (mx * s + mz * c) * dt;
        if (can(x, z)) { q.x = x; q.z = z; slid = true; break; }
      }
      q.stuck = slid ? 0 : (q.stuck ?? 0) + dt;
      if (run) { q.side = -q.side; q.vx *= -0.4; q.vz *= -0.4; }
      else if (reel && q.stuck > 1.5) { q.x -= ux * dt; q.z -= uz * dt; }       // aground a long way off: over the stones, then
    }
    const here = this.water(q.x, q.z), leap = q.jump === null ? 0 : Math.sin(Math.PI * q.jump);
    q.y = (Number.isFinite(here.level) ? here.level : here.ground + 0.2) - 0.12 - Math.min(0.35 * q.E, Math.max(here.depth - 0.25, 0)) * (1 - leap) + 0.75 * leap;
    f.x = q.x; f.y = q.y; f.z = q.z;
    this.line = Math.hypot(q.x - tip.x, q.z - tip.z);

    // what the line bears
    const heavy = pw * (reel ? 0.13 : 0.05) * away;                          // the river's weight on it
    const pull = Math.min(heavy + (run ? (reel ? 0.5 + 1.05 * pw - 0.22 * against : 0.2 + 0.45 * pw - 0.1 * against) : reel ? 0.3 + 0.3 * pw : 0.05), 1.55);        // (never so hard that there's no time to let go)
    this.strain += (pull + (leap && reel ? 0.35 : 0) - this.strain) * (1 - Math.exp(-dt * (pull > this.strain ? 3 : 5)));
    this.over = this.strain > 1 ? this.over + dt : Math.max(this.over - 2 * dt, 0);
    if (this.over > SNAPS) { this.end('snapped'); return; }
    this.slack = reel ? 0 : this.slack + dt;
    if (this.slack > SLACK && this.rnd() < 0.3 * dt) { this.end('loose'); return; }

    // and it tires
    const lasts = 1.5 + 18 * q.power ** 1.6;
    q.E = clamp(q.E - (dt / lasts) * (run ? 0.8 + 0.7 * against * (against > 0 ? 1 : 0.4) + (reel ? 0.4 : 0) : reel ? 0.4 : -0.12));
    if (q.E < 0.28 && (d < LAND || (q.stuck > 0.5 && d < LAND + 2))) {
      this.caught = { kind: q.kind, kg: q.kg, x: q.x, y: q.y, z: q.z };
      this.fish = null; this.held = null;
      this.go('show'); this.on('landed', this.caught);
    }
  }

  end(why) {
    const was = this.fish;
    this.fish = null; this.strain = 0; this.held = null; this.float.dip = 0; this.float.off = false; this.drag = 0;
    this.go('ready'); this.on('lost', { why, ...was });
  }

  /** Off the hook and into the pack; what it was. */
  keep() { const c = this.caught; this.caught = null; this.float.off = false; this.go('ready'); this.on('kept', c); return c; }
  /** Off the hook and back into the water. */
  release() { const c = this.caught; this.caught = null; this.float.off = false; this.go('ready'); this.on('freed', c); return c; }
}
