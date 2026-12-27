// The player's hands: which thing they're looking at, and the keys that use it.
//   E pick up (hold to keep gathering), chop (hold to keep swinging: axe.js), or feed the fire · B build a fire (fireHands.js)
//   · T lay out a tent, or its menu (tentHands.js) · E at an ATV, a boat or a canoe: ride it; V puts yours somewhere (rides.js)
//   · E at a cooked fish by a fire: help yourself (cookHands.js)
//   · C the fishing rod (fishingHands.js), and with a fish in hand, E keeps it and Q lets it go
//   · Z the binoculars (binoculars.js), and with them up the wheel makes things larger
//   · Q drop one (Shift: the whole stack) · 1–8 or the wheel choose a slot
import * as THREE from 'three';
import { caveSpot } from './caving.js';
import { ITEMS, icon, label } from './items.js';
import { typing } from '../ui/ui.js';
import { STICKS } from './fires.js';
import { WHY } from './fireHands.js';
import { TENT_WHY } from './tentHands.js';

const REACH = 3.2;              // m from your feet
const CONE = 0.72;              // how far off the middle of the view still counts (cosine: about 44°)

/** What an item is called, within a sentence. */
const inside = (item, words) => (ITEMS[item].proper ? words : words.toLowerCase());

export class Interact {
  /** joining(): on the way into someone's game, when nothing asked of the host would reach it. */
  constructor({ camera, canvas, controls, loose, view, pack, ui, island, fire, cook, axe, tent, ride, rod, glass, joining = () => false }) {
    Object.assign(this, { camera, controls, loose, view, pack, ui, island, fire, cook, axe, tent, ride, rod, glass, joining });
    this.target = null;
    this.look = new THREE.Vector3(); this.to = new THREE.Vector3();
    loose.spot = () => this.spot();
    loose.onGot = (item, n) => ui.toast((all) => `+${all} ${all === 1 ? ITEMS[item].name : ITEMS[item].plural}`, { id: `got-${item}`, icon: icon(item), sum: n });
    loose.onMissed = () => ui.no('Someone got there first.');
    addEventListener('keydown', (e) => {
      if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (['KeyE', 'KeyQ', 'KeyB'].includes(e.code) && this.waiting()) return;
      if (glass.k > 0 && (e.code === 'KeyE' || e.code === 'KeyQ')) return;                  // they only put the binoculars down
      if (rod.busy && (e.code === 'KeyE' || e.code === 'KeyQ')) { if (!e.repeat && !ui.busy) rod.use(e.code); return; }
      if (ride.on) { if (e.code === 'KeyE' && !ui.busy) ride.use(e.repeat); return; }        // both hands on the bars, or the tiller
      if (ride.placing && e.code === 'KeyE' && !ui.busy) { ride.use(e.repeat); return; }
      if (e.code === 'KeyQ' && !e.repeat) this.drop(pack.selected, e.shiftKey ? Infinity : 1);
      if (ui.busy) return;
      if (controls.climbing && (e.code === 'KeyB' || e.code === 'KeyE')) { if (!e.repeat) ui.no('Not while you’re climbing.', { id: 'climb' }); return; }        // both hands are on the rock
      if (controls.swimming && (e.code === 'KeyB' || (e.code === 'KeyE' && !this.ride.target && !this.ride.placing))) { if (e.code === 'KeyB' && !e.repeat) ui.no('Not while you’re swimming.', { id: 'swim' }); return; }        // both hands are busy
      if (e.code === 'KeyE' && !tent.use(e.repeat) && !ride.use(e.repeat) && !(e.repeat ? fire.target || fire.placing : fire.use())) {
        if (cook.target) { if (!e.repeat) cook.use(); } else if (axe.target) axe.swing(); else this.take();
      }
      if (e.code === 'KeyB' && !e.repeat && !tent.inside) { tent.stop(); ride.stop(); fire.toggle(); }
      const d = /^Digit([1-9])$/.exec(e.code);
      if (d && d[1] <= pack.slots.length) pack.select(d[1] - 1);
    });
    canvas.addEventListener('wheel', (e) => { if (document.pointerLockElement !== canvas) return; if (glass.on) glass.wheel(Math.sign(e.deltaY)); else if (ride.placing) ride.turn(Math.sign(e.deltaY)); else pack.select(pack.selected + Math.sign(e.deltaY)); }, { passive: true });
    ride.onBegin = () => { tent.stop(); if (fire.placing) fire.stop(); };
  }

  take() {
    if (!this.target) return;
    this.loose.take(this.target.id, this.target.item);
    this.target = null;         // until the next frame looks again: a second press now would ask for what's gone
  }

  /** Just ahead of the player, lying any way round; in a cave with how high its floor is there, on this side of any wall or water. */
  spot() {
    const { x, y, z } = this.camera.position, yaw = this.controls.yaw + (Math.random() - 0.5) * 0.5, d = 1.5 + Math.random() * 0.5, rot = Math.random() * 6.28;
    const at = (r) => ({ x: x - Math.sin(yaw) * r, z: z - Math.cos(yaw) * r, rot });
    if (!this.controls.cave?.inside) return at(d);
    const { caves } = this.controls.cave, feet = y - this.controls.eye;
    let best = null;
    for (let r = 0; r <= d; r += 0.1) {
      const p = at(r), s = caveSpot(caves, p.x, feet, p.z, 1.2);
      if (!s || (r && caves.solid(p.x, s.y + 0.4, p.z))) break;
      if (!s.wet && !s.mouth) best = { ...p, y: s.y };
    }
    return best ?? { ...at(0), y: feet };
  }

  /** True, and says so, while joining a game: wood handed over now would be lost on the way. */
  waiting() {
    if (!this.joining()) return false;
    this.ui.no('Still joining the game…', { id: 'joining' });
    return true;
  }

  drop(slot, n) {
    if (!this.pack.slots[slot] || this.waiting()) return;
    const feet = this.camera.position.y - this.controls.eye, s = this.spot(), no = this.loose.refuse(s.x, s.z, s.y);
    if (this.controls.climbing) this.ui.no('Not while you’re climbing.', { id: 'climb' });
    else if (this.controls.resting) this.ui.no('It would roll off the ledge.');
    else if (this.controls.swimming) this.ui.no('It would float away. Find dry ground.');
    else if (no === 'cave') this.ui.no('Not in a cave’s mouth. Farther in, or outside.', { id: 'cave' });
    else if (no === 'wall') this.ui.no('There’s no room for it here.');
    else if (s.y === undefined && feet - this.island.height(s.x, s.z) > 4) this.ui.no('You’re too high up to drop that.');
    else if (!this.loose.drop(slot, n, s.x, s.z, s.rot, s.y)) this.ui.no('It would float away. Find dry ground.');
  }

  /** The thing nearest the middle of the view, within reach. */
  find() {
    const c = this.camera.position, feet = c.y - this.controls.eye;
    this.camera.getWorldDirection(this.look);
    let best = null, most = CONE;
    for (const p of this.view.near) {
      if (Math.hypot(p.x - c.x, p.z - c.z) > REACH || Math.abs(p.y - feet) > 2) continue;
      const k = this.to.set(p.x - c.x, p.y + 0.1 - c.y, p.z - c.z).normalize().dot(this.look);
      if (k > most) { most = k; best = p; }
    }
    const f = this.fire.find(this.look, this.to);
    this.fire.target = f && f.off <= Math.acos(Math.min(1, best ? most : CONE)) ? f.fire : null;     // whichever is nearer the middle of the view
    if (this.fire.target) best = null;
    const inCave = !!this.controls.cave?.inside, w = inCave ? null : this.tent.find(this.look, this.to);        // (tents, trees and ATVs are up on the hill)
    this.tent.target = w && w.off <= (f && this.fire.target ? f.off : Math.acos(Math.min(1, best ? most : CONE))) ? w : null;
    const near = this.tent.target ? w.off : this.fire.target ? f.off : Math.acos(Math.min(1, best ? most : CONE)), r = inCave ? null : this.ride.find(this.look);
    this.ride.target = r && r.off < near ? r : null;
    if (this.ride.target) { this.fire.target = this.tent.target = this.axe.target = null; return null; }
    if (this.tent.target) { this.fire.target = this.axe.target = null; return null; }
    const s = this.cook.find(this.look, this.to);                                   // a fish that can be eaten, if it's what you're really looking at
    if (s && s.off < (this.fire.target ? this.fire.aside(this.fire.target, this.look, this.to) : Math.acos(Math.min(1, best ? most : CONE)))) { this.cook.target = s.fish; this.fire.target = this.axe.target = null; return null; }
    const t = inCave || this.fire.target || this.rod.out || this.cook.eating ? null : this.axe.find(this.look);        // (a rod or your food in hand: no hand for the axe)
    this.axe.target = t && t.off < Math.acos(Math.min(1, best ? most : CONE)) ? t.tree : null;
    return this.axe.target ? null : best;
  }

  update(time) {
    this.camera.getWorldDirection(this.look);
    this.cook.target = null;
    if (this.controls.cave?.inside && (this.tent.placing || this.ride.placing)) {      // walked in while choosing: it isn't to go up on the hill overhead
      this.ui.no(this.tent.placing ? 'The pegs won’t go into rock. Pitch it outside.' : 'It won’t fit in a cave.', { id: 'cave' });
      this.tent.stop(); this.ride.stop();
    }
    this.tent.update(this.look);
    if (this.tent.placing && this.fire.placing) this.fire.stop();
    if (this.ride.placing && (this.tent.placing || this.fire.placing)) this.ride.stop();      // (begun after it)
    if (this.ride.on) { this.tent.stop(); if (this.fire.placing) this.fire.stop(); }
    if (this.glass.on) {                                     // both hands are on the binoculars
      this.target = this.ride.target = this.fire.target = this.axe.target = this.tent.target = null;
      this.view.light(null);
      this.ui.prompt.hide();
      return;
    }
    if (this.ui.busy || this.tent.placing || this.tent.inside || (this.ride.on && !this.rod.busy)) {        // (fishing from the boat: below)
      this.target = this.ride.target = this.fire.target = this.axe.target = this.tent.target = null;
      this.view.light(null);
      if (!this.ui.busy) { if (this.ride.on) this.sayRide(); else this.sayTent(); }
      return;
    }
    if (this.rod.busy) {                                     // the line is out
      this.target = this.ride.target = this.fire.target = this.axe.target = this.tent.target = null;
      this.view.light(null);
      const what = this.rod.saying();
      if (what) this.ui.prompt.show({ ...what, x: innerWidth / 2, y: innerHeight * 0.78 }); else this.ui.prompt.hide();
      return;
    }
    if (this.ride.placing && !this.controls.climbing) {       // choosing where yours goes
      this.target = this.ride.target = this.fire.target = this.axe.target = this.tent.target = null;
      this.view.light(null);
      this.ride.aim(this.look);
      const p = this.ride.sayPlacing();
      if (p) this.say(p.at, p.y, p.what); else this.ui.prompt.hide();
      return;
    }
    if (this.controls.climbing) {                            // both hands are on the rock: nothing can be got at
      this.target = this.ride.target = this.fire.target = this.axe.target = this.tent.target = null;
      this.view.light(null);
      if (this.tent.placing) this.tent.stop();
      if (this.fire.placing) this.fire.stop();
      this.ride.stop();
      this.ui.prompt.hide();
      return;
    }
    if (this.controls.swimming) {                            // only an ATV or a boat can be got at, to climb on or into
      this.target = this.fire.target = this.axe.target = this.tent.target = null;
      this.view.light(null);
      if (this.tent.placing) { this.tent.stop(); this.ui.no('Not while you’re swimming.', { id: 'swim' }); }
      if (this.fire.placing) this.fire.stop();
      const r = (this.ride.target = this.ride.find(this.look));
      if (r) this.say(r.at, r.y + 1.35, this.ride.says(r)); else this.ui.prompt.hide();
      return;
    }
    this.fire.update(this.look);
    const p = this.fire.placing;
    if (p) {
      this.target = this.ride.target = this.fire.target = this.axe.target = this.tent.target = null;
      this.view.light(null);
      this.say(p, (p.y ?? this.island.height(p.x, p.z)) + 1, p.no ? { text: `${WHY[p.no]}` } : { k: 'E', text: `Build a campfire · ${STICKS} sticks` });
      return;
    }
    const t = (this.target = this.find());
    if (this.ride.target) { const { at, y } = this.ride.target; this.view.light(null); this.say(at, y + 1.35, this.ride.says(this.ride.target)); return; }
    if (this.tent.target) { const { at, door } = this.tent.target; this.view.light(null); this.say({ x: at[0], z: at[2] }, at[1] + (door ? 0.25 : 0.4), this.tent.says(this.tent.target)); return; }
    if (this.cook.target) { const c = this.cook.target; this.view.light(null); this.sayFire(this.fire.fires.all.get(c.fire), this.cook.says(c)); return; }
    if (this.fire.target) { this.view.light(null); this.cook.hint(this.fire.target); this.sayFire(this.fire.target); return; }
    if (this.axe.target) { const s = this.axe.target; this.view.light(null); this.say(s, this.axe.high(s), this.axe.says(s)); return; }
    this.view.light(t, 0.75 + 0.25 * Math.sin(time * 4));
    if (!t) { this.ui.prompt.hide(); return; }
    const full = this.pack.room(t.item) === 0;
    this.say(t, t.y + 0.45, { k: full ? null : 'E', text: full ? `No room for ${inside(t.item, ITEMS[t.item].plural)}` : `Pick up ${inside(t.item, label(t.item, t.n))}` });
  }

  /** Choosing where a tent goes, or sitting in one. */
  sayTent() {
    const p = this.tent.placing;
    if (p) {
      if (p.frame) this.say(p, p.frame.o[1] + 1.45, p.no ? { text: TENT_WHY[p.no] } : { k: 'E', text: 'Lay out your tent here' });
      return;
    }
    const s = this.tent.sayInside(this.look);
    if (!s) this.ui.prompt.hide();
    else if (!s.p) this.ui.prompt.show({ ...s.what, x: innerWidth / 2, y: innerHeight * 0.78 });
    else { const w = this.tent.tents.frame(this.tent.inside).toWorld(...s.p); this.say({ x: w[0], z: w[2] }, w[1], s.what); }
  }

  /** On an ATV or in a boat: how to get off or out, over the foot of the screen. */
  sayRide() {
    const what = this.ride.saying();
    if (what) this.ui.prompt.show({ ...what, x: innerWidth / 2, y: innerHeight * 0.62 }); else this.ui.prompt.hide();
  }

  /** At a fire: on the ground this side of the ring, clear of the flames. */
  sayFire(f, what = this.fire.says(f)) {
    const c = this.camera.position, d = Math.max(Math.hypot(c.x - f.x, c.z - f.z), 0.01), k = Math.min(1.15, d * 0.6) / d;
    this.say({ x: f.x + (c.x - f.x) * k, z: f.z + (c.z - f.z) * k }, f.y - 0.12, what);
  }

  /** The prompt, beside something in the world. */
  say({ x, z }, y, what) {
    this.to.set(x, y, z).project(this.camera);
    if (this.to.z > 1) { this.ui.prompt.hide(); return; }                  // behind us
    this.ui.prompt.show({
      ...what,
      x: Math.min(Math.max(((this.to.x + 1) / 2) * innerWidth, 110), innerWidth - 110), y: Math.min(Math.max(((1 - this.to.y) / 2) * innerHeight, 60), innerHeight - 100),
    });
  }
}
