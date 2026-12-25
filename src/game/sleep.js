// Sleeping: anyone may get into the bedroll in their own tent, at any time of day; once everyone playing is in theirs,
// they all fall asleep, and six hours go by.
//
// The same arrangement as tents: a player asks, the host decides, everyone applies it.
//
//   asks     { t: 'bed', on }                into your bedroll, or out of it
//   events   { t: 'beds', ids, who, on }     who is in theirs now; and who it was that just got in or out
//            { t: 'sleep' }                  everyone is: eyes shut
//            { t: 'pass', hours }            some of the night goes by (many of these, one after another)
//            { t: 'stay' }                   not after all: someone got up, or came into the game, before they were asleep
//            { t: 'wake', hours }            it's over, and everyone is out of bed again
//
// The hours go by in short steps, so that what the host decides on the way (a fire going out, a fish being cooked)
// reaches everyone between the right two of them, and all have the same camp in the morning.

export const HOURS = 6;                 // in-game hours a sleep lasts
const STEP = 0.25;                      // …and how many go by at a time
export const DOZE = 2.8;                // s from the last one in bed to being asleep: the screen is dark by then (ui/sleepView.js)
const DREAM = 1.8;                      // s asleep, for the sky and the land to be drawn as they are by then

export class Sleep {
  /** net: as for Loose (loose.js). me(): your own id. here(): the ids of everyone playing. bed(id): have they a tent up, with a bedroll in it?
   *  pass(hours): let that much time go by, here. */
  constructor({ net, me, here, bed, pass }) {
    Object.assign(this, { net, me, here, bed, pass });
    this.ids = new Set();               // who is in their bedroll
    this.asleep = false;                // everyone is, and their eyes are shut
    this.night = null;                  // host: { t (s into it), passed }
    this.onBed = () => {};              // (who, on)
    this.onAsleep = () => {};           // (on)
    this.onWake = () => {};             // (hours)
  }

  /** Who the others are waiting for. */
  waiting() { return this.here().filter((id) => !this.ids.has(id)); }

  // ------------------------------------------------------------ the player asks
  turn(on) { this.net.request({ t: 'bed', on }); }

  // ------------------------------------------------------------ the host answers
  answer(from, m) {
    if (m?.t !== 'bed') return;
    const on = m.on === true;
    if (on === this.ids.has(from) || this.night?.passed || (on && !this.bed(from))) return;
    this.put(from, on);
  }

  put(id, on) {
    const ids = [...this.ids].filter((k) => k !== id);
    this.net.event({ t: 'beds', ids: on ? [...ids, id] : ids, who: id, on });
    if (!on) this.stay();
  }

  /** Host: they were only just dropping off, and somebody is up. */
  stay() {
    if (!this.night || this.night.passed) return;
    this.night = null;
    this.net.event({ t: 'stay' });
  }

  /** Host: someone came into the game, or left it. */
  arrived() { this.stay(); }
  departed(id) { if (this.ids.has(id)) this.net.event({ t: 'beds', ids: [...this.ids].filter((k) => k !== id), who: null, on: false }); }

  /** Many times a second, drawn or not. */
  update(dt, dayMinutes, deciding) {
    if (!deciding) return;
    const n = this.night;
    if (!n) {
      for (const id of [...this.ids]) if (!this.bed(id)) this.put(id, false);         // the tent has gone from over them
      if (!this.ids.size || this.waiting().length) return;
      this.night = { t: 0, passed: false };
      this.net.event({ t: 'sleep' });
      return;
    }
    n.t += dt;
    if (!n.passed && n.t >= DOZE) {
      n.passed = true; n.t = DOZE;
      for (let h = 0; h < HOURS; h += STEP) this.net.event({ t: 'pass', hours: STEP });
    } else if (n.passed && n.t >= DOZE + DREAM) {
      this.night = null;
      this.net.event({ t: 'wake', hours: HOURS });
    }
  }

  // ------------------------------------------------------------ everyone applies
  apply(e) {
    if (e.t === 'beds') { this.ids = new Set(e.ids); if (e.who !== null) this.onBed(e.who, e.on); }
    else if (e.t === 'sleep') this.shut(true);
    else if (e.t === 'pass') this.pass(e.hours);
    else if (e.t === 'stay') this.shut(false);
    else if (e.t === 'wake') { this.ids.clear(); this.shut(false); this.onWake(e.hours); }
  }

  shut(on) { if (on !== this.asleep) { this.asleep = on; this.onAsleep(on); } }

  // ------------------------------------------------------------ keeping it (save.js): nobody is still in bed next time
  save() { return null; }
  load() {}

  // ------------------------------------------------------------ joining and leaving
  snapshot() { return [...this.ids]; }

  /** Take on the host's when joining; with null, back on your own island. */
  restore(s) { this.ids = new Set(s ?? []); this.night = null; this.shut(false); }
}
