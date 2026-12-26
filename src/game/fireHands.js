// The player's side of campfires: choosing where one goes, and what E does when looking at one.
//   B choose a spot (E build it there, B again to stop) · E at a fire: put wood on, or light it again; or a fish (cookHands.js)
import { ITEMS, icon, label } from './items.js';
import { caveSpot } from './caving.js';
import { BUILD, HOURS_EACH, MAX_FUEL, RELIGHT, STICKS, STICKS_AGAIN, kindling } from './fires.js';
import { meter } from '../ui/ui.js';

const FAR = 5, NEAR = 1.7;              // m: how far off a fire can be laid, and how close
const REACH = 3.3;                      // m from your feet to the middle of a fire to feed it
const WIDE = 0.3;                       // radians: how wide of it you may look
const TRUNK = 1.5, BOULDER = 2.4;       // m to keep from the middle of these
export const WHY = {
  cave: 'Not in a cave’s mouth', wall: 'Too close to the rock', low: 'The roof is too low here',
  steep: 'Too steep here', wet: 'Too wet here', near: 'Too close to another fire', tent: 'Too close to a tent', tree: 'Too close to a tree', stump: 'Too close to a stump', rock: 'Too close to a boulder', high: 'Too high up',
  atv: 'Too close to an ATV', boat: 'Too close to a boat', canoe: 'Too close to a canoe',
};
const BACK = {                          // what the host says when it's no after all
  ...WHY, full: 'That fire has all the wood it can take', gone: 'That fire is gone', kindling: 'It takes sticks or driftwood to light',
};

export class FireHands {
  constructor({ camera, controls, fires, view, pack, ui, island, flora, snags, cook }) {
    Object.assign(this, { camera, controls, fires, view, pack, ui, island, flora, snags, cook });
    this.placing = null;                // { x, z, rot, no; in a cave: y, cave } while choosing a spot
    this.target = null;                 // the fire being looked at
    fires.onBack = (why) => ui.no(`${BACK[why] ?? 'That didn’t work'}. You have your wood back.`);
  }

  /** Sticks' worth of kindling in the pack. */
  get handy() { return this.pack.slots.reduce((n, s) => n + (s && ITEMS[s.item].kindling ? (ITEMS[s.item].fuel / ITEMS.stick.fuel) * s.n : 0), 0); }

  /** B: start or stop choosing. */
  toggle() {
    if (this.placing) { this.stop(); return; }
    if (!kindling(this.pack, BUILD)) {
      const n = this.handy;
      this.ui.no(`A campfire takes ${STICKS} sticks. You have ${n || 'none'}.`, { id: 'kindling', icon: icon('stick') });
      return;
    }
    this.placing = {};
  }

  stop() { this.placing = null; this.view.propose(null); }

  /** Where the player is looking on the ground, within reach; and what's wrong with it. */
  aim(look) {
    const c = this.camera.position, feet = c.y - this.controls.eye;
    if (this.controls.cave?.inside) return this.aimIn(look, c, feet);
    let d = FAR;
    for (let t = 0.5; t < 12; t += 0.1) {
      if (c.y + look.y * t < this.island.height(c.x + look.x * t, c.z + look.z * t)) { d = Math.hypot(look.x, look.z) * t; break; }
    }
    d = Math.min(Math.max(d, NEAR), FAR);
    const yaw = this.controls.yaw, x = c.x - Math.sin(yaw) * d, z = c.z - Math.cos(yaw) * d;
    const no = Math.abs(feet - this.island.height(x, z)) > 3 ? 'high' : (this.fires.refuse(x, z) ?? this.inTheWay(x, z));
    return { x, z, rot: yaw, no };
  }

  /** The same in a cave: on its floor, and drawn back from a wall or the water, or set beside them. */
  aimIn(look, c, feet) {
    const { caves } = this.controls.cave, yaw = this.controls.yaw;
    let d = FAR;
    for (let t = 0.5; t < 12; t += 0.1) if (caves.solid(c.x + look.x * t, c.y + look.y * t, c.z + look.z * t)) { d = Math.hypot(look.x, look.z) * t; break; }
    d = Math.min(Math.max(d, NEAR), FAR);
    const at = (r) => { const x = c.x - Math.sin(yaw) * r, z = c.z - Math.cos(yaw) * r, y = caveSpot(caves, x, feet, z)?.y ?? feet; return { x, y, z, rot: yaw, cave: true, no: this.fires.refuse(x, z, y) }; };
    const first = at(d);
    if (!['wall', 'wet'].includes(first.no)) return first;
    for (let r = d; r > NEAR; r -= 0.2) { const p = at(r); if (!p.no) return p; }
    // or a little to one side
    for (const off of [0.3, 0.6, 0.9, 1.2]) for (let k = 0; k < 12; k++) {
      const x = first.x + Math.cos(k * 0.5236) * off, z = first.z + Math.sin(k * 0.5236) * off, r = Math.hypot(x - c.x, z - c.z), y = r < NEAR || r > FAR ? null : caveSpot(caves, x, feet, z)?.y ?? null;
      if (y !== null && !this.fires.refuse(x, z, y)) return { x, y, z, rot: yaw, cave: true, no: null };
    }
    return first;
  }

  inTheWay(x, z) {
    for (const s of this.flora.scatter.values()) {
      if (s === 'asked') continue;
      for (let t = 0; t < s.trees.length; t += 6) if (Math.hypot(s.trees[t] - x, s.trees[t + 2] - z) < TRUNK) return 'tree';
      for (let t = 0; t < s.rocks.length; t += 6) if (Math.hypot(s.rocks[t] - x, s.rocks[t + 2] - z) < 0.5 + (BOULDER - 0.5) * s.rocks[t + 3]) return 'rock';
    }
    const near = this.snags.around(x, z, TRUNK)[0];
    return near ? (this.snags.felling.down.has(near.id) ? 'stump' : 'tree') : null;
  }

  /** E while choosing a spot or looking at a fire. True if it was ours to deal with. */
  use() {
    const p = this.placing;
    if (p) {
      if (p.no) this.ui.no(`${WHY[p.no]}.`, { id: 'place' });
      else if (p.x !== undefined) { this.fires.build(p.x, p.z, p.rot, p.y); this.stop(); }
      return true;
    }
    const f = this.target;
    if (!f) return false;
    const item = this.offer(f), fish = this.cook.offer(f, item);
    if (fish) this.cook.put(f, fish);
    else if (item) this.fires.feed(f.id, item);
    return true;
  }

  /** What would go on this fire: the chosen slot if it burns, else the least of what you have. Null: nothing, or no room. */
  offer(f) {
    if (!f.lit) return kindling(this.pack, RELIGHT) ? kindling(this.pack, RELIGHT)[0].item : null;
    const fits = (item) => ITEMS[item]?.fuel && f.fuel + ITEMS[item].fuel <= MAX_FUEL + 1;
    const held = this.pack.slots[this.pack.selected]?.item;
    if (fits(held)) return held;
    return this.pack.slots.filter((s) => s && fits(s.item)).map((s) => s.item).sort((a, b) => ITEMS[a].fuel - ITEMS[b].fuel)[0] ?? null;
  }

  /** The fire being looked at, and how far off the middle of the view (radians, less its own width), or null. */
  find(look, to) {
    const c = this.camera.position, feet = c.y - this.controls.eye;
    let best = null;
    for (const f of this.fires.all.values()) {
      if (Math.hypot(f.x - c.x, f.z - c.z) > REACH || Math.abs(f.y - feet) > 2) continue;
      const off = Math.max(0, Math.acos(Math.min(1, to.set(f.x - c.x, f.y + 0.3 - c.y, f.z - c.z).normalize().dot(look))) - WIDE);
      if (off < 0.45 && (!best || off < best.off)) best = { fire: f, off };
    }
    return best;
  }

  /** How far off the middle of the view the middle of a fire is: radians. */
  aside(f, look, to) { const c = this.camera.position; return Math.acos(Math.min(1, to.set(f.x - c.x, f.y + 0.3 - c.y, f.z - c.z).normalize().dot(look))); }

  /** What the prompt beside a fire says: { k, text, more }. */
  says(f) {
    const item = this.offer(f), fuel = meter({ label: 'Fuel', value: Math.ceil(f.fuel / 3), max: MAX_FUEL / 3 });
    const news = this.cook.news(f), fish = this.cook.offer(f, item);
    if (!f.lit) return item ? { k: 'E', text: `Light it again with ${STICKS_AGAIN} sticks`, note: news ?? undefined } : { text: `Burnt out. ${STICKS_AGAIN} sticks would light it again` };
    const hours = Math.max(1, Math.round(f.fuel * HOURS_EACH));
    const left = news ?? `about ${hours} ${hours === 1 ? 'hour' : 'hours'} left`;
    if (fish) return { k: 'E', text: `Put the ${ITEMS[fish].proper ? ITEMS[fish].name : ITEMS[fish].name.toLowerCase()} over the fire`, more: fuel, note: left };
    if (item) return { k: 'E', text: `Put on a ${label(item).toLowerCase().replace(/^driftwood$/, 'piece of driftwood')}`, more: fuel, note: left };
    return { text: f.fuel > MAX_FUEL - 1 ? 'Burning well' : 'Bring wood to keep it going', more: fuel, note: left };
  }

  update(look) {
    if (!this.placing) return;
    if (!kindling(this.pack, BUILD)) { this.stop(); return; }      // dropped it meanwhile
    this.placing = this.aim(look);
    this.view.propose(this.placing, !this.placing.no);
  }
}
