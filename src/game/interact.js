// The player's hands: which thing they're looking at, and the keys that use it.
//   E pick up (hold to keep gathering) · Q drop one (Shift: the whole stack) · 1–8 or the wheel choose a slot
import * as THREE from 'three';
import { ITEMS, icon, label } from './items.js';
import { typing } from '../ui/ui.js';

const REACH = 3.2;              // m from your feet
const CONE = 0.72;              // how far off the middle of the view still counts (cosine: about 44°)

export class Interact {
  constructor({ camera, canvas, controls, loose, view, pack, ui, island }) {
    Object.assign(this, { camera, controls, loose, view, pack, ui, island });
    this.target = null;
    this.look = new THREE.Vector3(); this.to = new THREE.Vector3();
    loose.spot = () => this.spot();
    loose.onGot = (item, n) => ui.toast((all) => `+${all} ${all === 1 ? ITEMS[item].name : ITEMS[item].plural}`, { id: `got-${item}`, icon: icon(item), sum: n });
    loose.onMissed = () => ui.toast('Someone got there first.');
    addEventListener('keydown', (e) => {
      if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'KeyQ' && !e.repeat) this.drop(pack.selected, e.shiftKey ? Infinity : 1);
      if (ui.busy) return;
      if (e.code === 'KeyE') this.take();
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
    return best;
  }

  update(time) {
    const t = (this.target = this.ui.busy ? null : this.find());
    this.view.light(t, 0.75 + 0.25 * Math.sin(time * 4));
    if (!t) { this.ui.prompt.hide(); return; }
    const full = this.pack.room(t.item) === 0;
    this.to.set(t.x, t.y + 0.45, t.z).project(this.camera);
    this.ui.prompt.show({
      k: full ? null : 'E', text: full ? `No room for ${ITEMS[t.item].plural.toLowerCase()}` : `Pick up ${label(t.item, t.n).toLowerCase()}`,
      x: Math.min(Math.max(((this.to.x + 1) / 2) * innerWidth, 110), innerWidth - 110), y: Math.min(Math.max(((1 - this.to.y) / 2) * innerHeight, 60), innerHeight - 100),
    });
  }
}
