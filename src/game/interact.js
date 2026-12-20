// The player's hands: which thing they're looking at, and the keys that use it.
//   E pick up (hold to keep gathering), chop (hold to keep swinging: axe.js), or feed the fire · B build a fire (fireHands.js)
//   · Q drop one (Shift: the whole stack) · 1–8 or the wheel choose a slot
import * as THREE from 'three';
import { ITEMS, icon, label } from './items.js';
import { typing } from '../ui/ui.js';
import { BUILD } from './fires.js';
import { WHY } from './fireHands.js';

const REACH = 3.2;              // m from your feet
const CONE = 0.72;              // how far off the middle of the view still counts (cosine: about 44°)

export class Interact {
  constructor({ camera, canvas, controls, loose, view, pack, ui, island, fire, axe }) {
    Object.assign(this, { camera, controls, loose, view, pack, ui, island, fire, axe });
    this.target = null;
    this.look = new THREE.Vector3(); this.to = new THREE.Vector3();
    loose.spot = () => this.spot();
    loose.onGot = (item, n) => ui.toast((all) => `+${all} ${all === 1 ? ITEMS[item].name : ITEMS[item].plural}`, { id: `got-${item}`, icon: icon(item), sum: n });
    loose.onMissed = () => ui.toast('Someone got there first.');
    addEventListener('keydown', (e) => {
      if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'KeyQ' && !e.repeat) this.drop(pack.selected, e.shiftKey ? Infinity : 1);
      if (ui.busy) return;
      if (e.code === 'KeyE' && !(e.repeat ? fire.target || fire.placing : fire.use())) {
        if (axe.target) axe.swing(); else this.take();
      }
      if (e.code === 'KeyB' && !e.repeat) fire.toggle();
      const d = /^Digit([1-9])$/.exec(e.code);
      if (d && d[1] <= pack.slots.length) pack.select(d[1] - 1);
    });
    canvas.addEventListener('wheel', (e) => { if (document.pointerLockElement === canvas) pack.select(pack.selected + Math.sign(e.deltaY)); }, { passive: true });
  }

  take() {
    if (!this.target) return;
    this.loose.take(this.target.id, this.target.item);
    this.target = null;         // until the next frame looks again: a second press now would ask for what's gone
  }

  /** Just ahead of the player, lying any way round. */
  spot() {
    const { x, z } = this.camera.position, yaw = this.controls.yaw + (Math.random() - 0.5) * 0.5, d = 1.5 + Math.random() * 0.5;
    return { x: x - Math.sin(yaw) * d, z: z - Math.cos(yaw) * d, rot: Math.random() * 6.28 };
  }

  drop(slot, n) {
    if (!this.pack.slots[slot]) return;
    const feet = this.camera.position.y - this.controls.eye, s = this.spot();
    if (feet - this.island.height(s.x, s.z) > 4) this.ui.toast('You’re too high up to drop that.');
    else if (!this.loose.drop(slot, n, s.x, s.z, s.rot)) this.ui.toast('It would float away. Find dry ground.');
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
    const t = this.fire.target ? null : this.axe.find(this.look);
    this.axe.target = t && t.off < Math.acos(Math.min(1, best ? most : CONE)) ? t.tree : null;
    return this.axe.target ? null : best;
  }

  update(time) {
    if (this.ui.busy) { this.target = this.fire.target = this.axe.target = null; return; }
    this.camera.getWorldDirection(this.look);
    this.fire.update(this.look);
    const p = this.fire.placing;
    if (p) {
      this.target = this.fire.target = this.axe.target = null;
      this.view.light(null);
      this.say(p, this.island.height(p.x, p.z) + 1, p.no ? { text: `${WHY[p.no]}` } : { k: 'E', text: `Build a campfire · ${BUILD} sticks` });
      return;
    }
    const t = (this.target = this.find());
    if (this.fire.target) { this.view.light(null); this.sayFire(this.fire.target); return; }
    if (this.axe.target) { const s = this.axe.target; this.view.light(null); this.say(s, this.axe.high(s), this.axe.says(s)); return; }
    this.view.light(t, 0.75 + 0.25 * Math.sin(time * 4));
    if (!t) { this.ui.prompt.hide(); return; }
    const full = this.pack.room(t.item) === 0;
    this.say(t, t.y + 0.45, { k: full ? null : 'E', text: full ? `No room for ${ITEMS[t.item].plural.toLowerCase()}` : `Pick up ${label(t.item, t.n).toLowerCase()}` });
  }

  /** At a fire: on the ground this side of the ring, clear of the flames. */
  sayFire(f) {
    const c = this.camera.position, d = Math.max(Math.hypot(c.x - f.x, c.z - f.z), 0.01), k = Math.min(1.15, d * 0.6) / d;
    this.say({ x: f.x + (c.x - f.x) * k, z: f.z + (c.z - f.z) * k }, f.y - 0.12, this.fire.says(f));
  }

  /** The prompt, beside something in the world. */
  say({ x, z }, y, what) {
    this.to.set(x, y, z).project(this.camera);
    this.ui.prompt.show({
      ...what,
      x: Math.min(Math.max(((this.to.x + 1) / 2) * innerWidth, 110), innerWidth - 110), y: Math.min(Math.max(((1 - this.to.y) / 2) * innerHeight, 60), innerHeight - 100),
    });
  }
}
