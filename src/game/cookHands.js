// The player's side of cooking: what E does with a fish at a fire, eating a helping, and the lift it gives. The rules are
// cooking.js, the look of it render/cookingView.js. FireHands (fireHands.js) asks here first what a fire is to be used for.
//   E at a lit fire, a fish chosen in the pack: put it on · E at a cooked fish: help yourself
import { ITEMS, icon } from './items.js';
import { BITES, DONE, EAT, GOLDEN, HELPINGS, LASTS, LIFT, blackened } from './cooking.js';
import { meter } from '../ui/ui.js';

const REACH = 3.3;              // m from your feet to a fish to take some of it
const WIDE = 0.24;              // radians off the middle of the view a fish may be
const EARSHOT = 14;             // m from a fire that you're told its fish is ready
const BACK = { full: 'There’s no room round that fire.', out: 'That fire has gone out.', gone: 'That fire is gone.' };
const SORRY = { gone: 'Someone had the last of it.', raw: 'It’s not quite done yet.' };
const BURNT = ['A bit burnt. Still good.', 'Very crunchy.', 'Smoky, that one.', 'Mostly charcoal, but it’s hot.'];

/** A fish's name within a sentence: "cutthroat trout", "Dolly Varden". */
const called = (item) => (ITEMS[item].proper ? ITEMS[item].name : ITEMS[item].name.toLowerCase());

/** What a meal is called at that hour. */
export function mealAt(hour) {
  return hour < 4.5 || hour >= 22 ? 'A midnight snack' : hour < 10.5 ? 'Breakfast' : hour < 15 ? 'Lunch' : 'Dinner';
}
/** "Sam", "Sam and Alex", "Sam, Alex and Jo" */
export const listed = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

export class CookHands {
  /** view: the CookingView; names(id): a player's name; me(): your id; hour(): the time of day. */
  constructor({ camera, controls, cooking, view, pack, ui, names, me, hour }) {
    Object.assign(this, { camera, controls, cooking, view, pack, ui, names, me, hour });
    this.target = null;                 // the fish being looked at, if there's something to be done with it
    this.meal = null;                   // the helping you're eating: { t, item, black, fire }
    this.asked = 0;                     // s left to wait for the host
    this.fed = 0;                       // s of the lift left
    this.taught = new Set();
    cooking.onBack = (item, why) => { if (why) ui.no(`${BACK[why] ?? 'That didn’t work.'} You have your fish back.`); else ui.toast(`+1 ${ITEMS[item].name}`, { id: `got-${item}`, icon: icon(item) }); };
    cooking.onSorry = (why) => { this.asked = 0; ui.no(SORRY[why] ?? 'That didn’t work.', { id: 'cook' }); };
    cooking.onHelped = (c, by) => { view.helped(c, by); if (by === me()) this.begin(c); };
    cooking.onReady = (c) => { const f = cooking.fires.all.get(c.fire); if (f && this.far(f) < EARSHOT) ui.toast(`The ${called(c.item)} is ready.`, { id: `ready-${c.item}`, icon: icon(c.item), time: 5000 }); };
  }

  get eating() { return !!this.meal; }
  far(p) { const c = this.camera.position; return Math.hypot(p.x - c.x, p.z - c.z); }

  // ------------------------------------------------------------ at a fire
  /** The fish that would go on this fire: the one chosen in the pack; or any there is, with no wood to put on either. */
  offer(f, wood) {
    if (!f.lit || this.cooking.free(f.id) === null) return null;
    const held = this.pack.slots[this.pack.selected]?.item;
    if (ITEMS[held]?.fish) return held;
    return wood ? null : this.pack.slots.find((s) => s && ITEMS[s.item].fish)?.item ?? null;
  }

  /** Put it on, a little to the right of where you stand, so the flames stay in view. */
  put(f, item) {
    const c = this.camera.position, at = Math.atan2(c.z - f.z, c.x - f.x);
    if (this.cooking.put(f.id, item, at - 0.9)) this.teach('cook', 'It takes a minute or two. It’s ready when it’s golden brown, and it will wait for you a while after that.');
  }

  /** What there is to say about the fish round a fire, for its prompt, or null. */
  news(f) {
    const on = this.cooking.at(f.id).filter((c) => c.left > 0);
    if (!on.length) return null;
    const c = on.reduce((a, b) => (b.done > a.done ? b : a)), name = called(c.item);
    if (c.done >= GOLDEN) return `the ${name} is burning`;
    if (c.done >= DONE) return `the ${name} is ready`;
    if (!f.lit) return `the ${name} isn’t cooked yet`;
    return `${name}: ${c.done < 0.35 * DONE ? 'still raw' : c.done < 0.8 * DONE ? 'cooking' : 'nearly done'}`;
  }

  /** Near a lit fire with a fish in the pack that isn't chosen: say how, once. */
  hint(f) {
    if (this.taught.has('choose') || !f.lit || this.cooking.free(f.id) === null || ITEMS[this.pack.slots[this.pack.selected]?.item]?.fish || !this.pack.slots.some((s) => s && ITEMS[s.item].fish)) return;
    this.teach('choose', 'To cook your fish, choose it in your pack (1–8, or the wheel), then press E at the fire.');
  }

  teach(id, text, time = 7500) { if (this.taught.has(id)) return; this.taught.add(id); this.ui.toast(text, { id: 'cooking', time }); }

  // ------------------------------------------------------------ at a fish
  /** Can anything be done with this one? */
  useful(c) { return c.left > 0 && (c.done >= DONE || !this.cooking.fires.all.get(c.fire)?.lit); }

  /** The fish being looked at that something can be done with, and how far off the middle of the view: { fish, off }, or null. */
  find(look, to) {
    const c = this.camera.position, feet = c.y - this.controls.eye;
    let best = null;
    for (const fish of this.cooking.all.values()) {
      const p = this.useful(fish) && this.view.placeOf(fish);
      if (!p || Math.hypot(p.x - c.x, p.z - c.z) > REACH || Math.abs(p.y - feet) > 2.5) continue;
      const off = Math.acos(Math.min(1, to.set(p.x - c.x, p.y - c.y, p.z - c.z).normalize().dot(look)));
      if (off < WIDE && (!best || off < best.off)) best = { fish, off };
    }
    return best;
  }

  /** E at the fish being looked at. */
  use() {
    const c = this.target;
    if (!c || this.asked > 0) return;
    if (this.meal) { this.ui.no('One helping at a time.', { id: 'cook' }); return; }
    if (c.done >= DONE) { this.cooking.help(c.id); this.asked = 3; }
    else if (!this.pack.room(c.item)) this.ui.no('No room in your pack.', { id: 'full' });
    else this.cooking.takeBack(c.id);
  }

  /** The prompt beside it. */
  says(c) {
    const name = called(c.item);
    if (c.done < DONE) return { k: 'E', text: `Take the ${name} back`, note: 'the fire went out before it was cooked' };
    const more = meter({ label: 'Helpings', value: c.left, max: HELPINGS }), black = blackened(c.done);
    if (this.meal) return { text: ITEMS[c.item].name, more };
    return { k: 'E', text: `Help yourself to the ${name}`, more, note: black > 0.6 ? 'well burnt' : black > 0 ? 'burning' : undefined };
  }

  // ------------------------------------------------------------ eating
  begin(c) { this.asked = 0; this.meal = { t: 0, item: c.item, black: blackened(c.done), fire: c.fire }; }

  /** The last of it is gone: who it was eaten with, and the lift. */
  finish() {
    const m = this.meal, who = this.cooking.company(m.fire, this.me()).map(this.names).filter(Boolean), meal = mealAt(this.hour());
    this.meal = null;
    this.fed = LASTS;
    this.ui.toast(who.length ? `${meal} with ${listed(who)}.` : `${meal} by the fire.`, { id: 'meal', icon: icon(m.item), time: 5000 });
    if (m.black > 0.35) this.ui.toast(BURNT[Math.floor(Math.random() * BURNT.length)], { id: 'burnt', time: 4000 });
    this.teach('fed', 'With some food inside you, you run and swim a little faster for a few minutes.', 6500);
  }

  /** Every frame. */
  update(dt, time) {
    this.asked = Math.max(this.asked - dt, 0);
    this.fed = Math.max(this.fed - dt, 0);
    this.controls.lift = this.fed > 0 ? LIFT : 1;
    const m = this.meal;
    if (m) {
      const was = m.t;
      m.t += dt;
      if (BITES.some((b) => was < b && m.t >= b)) this.controls.nudge(-0.004);
      if (m.t >= EAT) this.finish();
    }
    this.view.eat(dt, time, this.meal, this.controls);
  }
}
