// The player's side of fishing: the keys, what's said, and the pack. The rules are angler.js, the look of it render/fishingView.js.
//   C takes the rod out, and puts it away · hold the left button and let go to cast; click as the float goes under;
//   hold to reel · A and D lean the rod in a fight · E keeps a fish, Q lets it go
// Everyone carries a rod, as they do an axe; it takes no room in the pack. It goes away by itself for anything that needs both hands.
import * as THREE from 'three';
import { h, key, typing } from '../ui/ui.js';
import { Angler } from './angler.js';
import { FISH, KINDS, holding, sizeWords } from './fish.js';
import { ITEMS, icon } from './items.js';
import { waterAt } from './swim.js';
import { RODS } from '../net/net.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const up = V(0, 1, 0);
const LOST = { snapped: 'The line snapped. Ease off when it runs.', loose: 'It shook the hook. Keep reeling while it rests.', cut: 'It got away.' };

/** Why nothing bites there. */
function quiet(w) {
  if (w.lake) return 'It’s too shallow for fish here. Try farther out.';
  if (!w.river) return 'Nothing is biting here. Try a lake or a river.';
  return w.white > 0.35 || w.speed > 1.5 ? 'The water’s too rough for fish here. Try a pool, or the slack behind a boulder.' : 'It’s too shallow for fish here. Try a deeper pool.';
}

export class FishingHands {
  /** view: the FishingView; day(): what feeding() asks for (fish.js); axe, fire, tent, ride: the hands' other work; waiting(): as Interact has it. */
  constructor({ camera, canvas, controls, view, water, day, pack, ui, axe, fire, cook, tent, ride, waiting }) {
    Object.assign(this, { camera, controls, view, water, pack, ui, axe, fire, cook, tent, ride, waiting });
    this.taught = new Set();
    const rod = (this.angler = new Angler({ water, day, rising: (x, z) => view.rising(x, z) }));
    rod.on = (what, more) => this.heard(what, more);
    this.q = new THREE.Quaternion();                // which way the body faces: with the eyes, till the line is out; then toward the float
    this.stir = { next: 0 };
    this.letGo = h('span', { style: 'display: inline-flex; align-items: center; gap: 8px; margin-left: 6px' }, key('Q'), h('span', {}, 'Let it go'));
    this.gone = 1;                                  // s since the rod went away
    addEventListener('keydown', (e) => {
      if (e.code !== 'KeyC' || e.repeat || typing(e) || e.ctrlKey || e.metaKey || e.altKey || ui.busy || controls.mode === 'fly') return;
      this.toggle();
    });
    canvas.addEventListener('mousedown', (e) => { if (e.button === 0 && document.pointerLockElement === canvas) this.press(); });
    addEventListener('mouseup', (e) => { if (e.button === 0) rod.lift(); });
    addEventListener('blur', () => rod.lift());
  }

  get out() { return this.angler.out; }
  /** The line is out, or a fish is in hand: nothing else can be done meanwhile. */
  get busy() { return this.angler.busy; }

  toggle() {
    if (this.out) { this.angler.stow(); return; }
    const no = this.wrong();
    if (no) { this.ui.no(no, { id: 'rod' }); return; }
    this.axe.target = null;
    this.angler.take();
  }

  /** Why a rod can't be held just now, or null. */
  wrong() {
    const c = this.controls;
    if (this.ride.on) return `Not from the ${this.ride.on.kind === 'boat' ? 'boat, yet' : 'ATV'}.`;
    if (this.tent.inside || c.held) return 'Not in here.';
    if (this.cook.eating) return 'Finish your food first.';
    if (c.swimming) return 'Not while you’re swimming.';
    if (c.climbing) return 'Not while you’re climbing.';
    return null;
  }

  press() { if (this.out && !this.ui.busy && !this.controls.airborne) this.angler.press(); }

  /** E, or Q, with a fish in hand. */
  use(code) {
    const c = this.angler.caught;
    if (!c) return;
    if (code === 'KeyQ') { this.angler.release(); return; }
    if (this.waiting()) return;
    if (!this.pack.room(c.kind)) { this.ui.no('No room in your pack.', { id: 'full' }); return; }
    this.angler.keep();
    this.pack.add(c.kind, 1);
    this.ui.toast((all) => `+${all} ${all === 1 ? ITEMS[c.kind].name : ITEMS[c.kind].plural}`, { id: `got-${c.kind}`, icon: icon(c.kind), sum: 1 });
  }

  /** Said once, the first time it matters. */
  teach(id, text, time = 6500) { if (this.taught.has(id)) return; this.taught.add(id); this.ui.toast(text, { id: 'fishing', time }); }

  heard(what, more) {
    const { view, angler } = this, f = angler.float, hear = (k, at, hard = 0.5) => view.onEvent('me', k, at.x, at.y, at.z, hard);
    if (what === 'out') { this.teach('cast', 'Hold the left mouse button to swing the rod back, and let go to cast. C puts the rod away.'); hear('out', this.camera.position); }
    else if (what === 'stowed') hear('out', this.camera.position);
    else if (what === 'cast') hear('cast', this.camera.position, more.power);
    else if (what === 'splash') { view.splash(f.x, f.y, f.z, 0.22); hear('splash', f, 0.4); if (more.river) this.teach('river', 'Let it ride down with the current. Fish hold in pools and behind boulders. When the float goes under, click.', 8000); else this.teach('wait', 'Now wait. When the float goes under, click. Hold the button to reel it back in.'); }
    else if (what === 'aground') hear('aground', f);
    else if (what === 'nip') { view.splash(f.x, f.y, f.z, 0.03); hear('nip', f, 0.4); }
    else if (what === 'take') { view.splash(f.x, f.y, f.z, 0.2); hear('take', f, 0.8); }
    else if (what === 'missed') this.teach('missed', 'It took the bait and went. Click as soon as the float goes under. Another may come.');
    else if (what === 'early') this.ui.toast('Too soon. Wait for it to go right under.', { id: 'fishing' });
    else if (what === 'quiet') this.ui.toast(quiet(more), { id: 'fishing', time: 5000 });
    else if (what === 'end') { if (more.any) this.teach('end', 'That’s all the line there is for a drift. Hold the button to reel in, and cast upstream again.'); }
    else if (what === 'over') this.ui.toast('Your float went over the falls.', { id: 'fishing' });
    else if (what === 'hooked') { this.stir.next = 0; this.controls.nudge(0.02); view.splash(f.x, f.y + 0.3, f.z, 0.6); hear('hooked', f, 0.8); this.teach('fight', 'Fish on! Hold to reel while it rests. When it runs, ease off, and lean the rod the other way with A or D.', 8000); }
    else if (what === 'leap') { view.splash(more.x, this.level(more), more.z, 0.8); hear('leap', more, 0.8); }
    else if (what === 'fell') { view.splash(more.x, this.level(more), more.z, 1); hear('fell', more, 1); }
    else if (what === 'lost') { this.ui.toast(LOST[more.why], { id: 'fishing', time: 4500 }); if (more.why === 'snapped') this.controls.nudge(0.03); hear(more.why === 'snapped' ? 'snapped' : 'lost', more, 0.8); }
    else if (what === 'landed') { view.splash(more.x, this.level(more), more.z, 0.8); hear('landed', more, 0.8); }
    else if (what === 'freed') {
      const y = this.level(more);
      view.mine.free(V(more.x, y, more.z), () => { view.splash(more.x, y, more.z, 0.6); hear('freed', { ...more, y }, 0.7); });
    }
  }

  level({ x, y, z }) { const w = this.water(x, z); return w.depth > 0 ? w.level : y; }

  /** What can be done with a fish in hand, for the prompt, or null. */
  saying() {
    const c = this.angler.caught;
    if (this.angler.state !== 'show' || !c || this.angler.t < 0.6) return null;
    return { k: 'E', text: 'Keep', more: this.letGo, note: `${FISH[c.kind].name}, ${sizeWords(c.kind, c.kg)}` };
  }

  /** What friends are sent, or null (net.js, tackle()). */
  tell() {
    const a = this.angler, state = RODS.indexOf(a.state === 'back' ? 'ready' : a.state);
    if (state < 0) return null;
    const f = a.fish ?? a.caught, p = a.fish ?? a.float, r = (v) => Math.round(v * 100) / 100, loaded = a.state === 'swing' || a.state === 'cast';
    return [state, r(p.x), r(p.y), r(p.z), r(loaded ? a.power : a.strain), r(a.lean), r(a.float.dip), a.reeling ? 1 : 0, f ? KINDS.indexOf(f.kind) : -1, f ? r(f.kg) : 0];
  }

  /** Every frame, once the player has moved. */
  update(dt, time) {
    const { angler: a, controls: c, camera } = this;
    if (this.out && (this.wrong() || c.mode === 'fly' || this.tent.placing || this.fire.placing || this.ride.placing || this.axe.t < 0.7)) a.stow();
    if (this.ui.busy && a.held !== null) a.lift();
    const p = c.base, facing = a.fish ?? (a.float.off ? a.float : null);
    // the body: turned with the eyes, looking up and down less than they do; toward the float once it's out there
    const yaw = facing && a.busy && a.state !== 'show' ? Math.atan2(camera.position.x - facing.x, camera.position.z - facing.z) : c.yaw, pitch = a.busy && a.state !== 'show' ? 0 : c.pitch * 0.75;
    const want = new THREE.Quaternion().setFromAxisAngle(up, yaw).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), pitch));
    if (!this.out || a.state === 'ready' || a.state === 'swing') this.q.copy(want); else this.q.slerp(want, 1 - Math.exp(-dt * 8));
    const lean = (c.keys.has('KeyD') || c.keys.has('ArrowRight') ? 1 : 0) - (c.keys.has('KeyA') || c.keys.has('ArrowLeft') ? 1 : 0);
    const tip = this.view.mine?.tip ?? camera.position;
    // (its lean is against the fish as the angler sees it: from the feet)
    a.update(dt, { tip: { x: tip.x, y: tip.y, z: tip.z }, feet: { x: p.x, y: p.y, z: p.z }, yaw: c.yaw }, lean);
    c.rooted = this.busy;
    if (a.fish) this.view.stir(dt, this.stir, a.fish, a.fish.kg, this.water(a.fish.x, a.fish.z), 'me');
    this.view.hold(dt, time, this.shown(dt), this.q);
  }

  /** How it stands, for the view to draw. */
  shown(dt) {
    const a = this.angler, f = a.fish ?? a.caught;
    if (!this.out) { this.gone += dt; return this.gone > 0.5 || !this.idle ? null : { ...this.idle, state: 'away', strain: 0, jerk: 0, reeling: false, off: false, fish: null, kind: null }; }          // lowered out of sight
    this.gone = 0;
    return (this.idle = {
      state: a.state === 'back' ? 'wait' : a.state, t: a.t, power: a.power, strain: a.strain, lean: a.lean, jerk: a.jerk > 0.02 ? a.jerk : 0, reeling: a.reeling || a.state === 'back',
      off: a.float.off && !a.fish && a.state !== 'show' && a.state !== 'ready', float: a.float, fish: a.fish, kind: f?.kind ?? null, kg: f?.kg ?? null, level: a.state === 'wait' ? a.float.y : -Infinity,
    });
  }
}

/** The water at (x, z) as fishing has it: waterAt() (swim.js), and what fish see in it (holding(), fish.js). */
export function fishingWater(island, ground) {
  return (x, z) => { const w = waterAt(island, x, z, {}, ground); const { depth, ...more } = holding(island.sample(x, z).water); return Object.assign(w, more); };
}
