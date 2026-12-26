// Binoculars: Z lifts them to your eyes and puts them down again; the wheel makes things larger or smaller. Everyone carries a pair, as they do an axe
// and a rod, and they take no room in the pack.
//
// They magnify as real ones do: at 8 times, something 80 m off looks as large as it would at 10 m, through a round field as wide as a real pair's.
// Your hands shake a little, less once you've stood still a moment; and you can only creep along meanwhile, which is as well, near birds.
// On the way up all goes dark for an instant, as it does with an eyecup coming to your eye: the change of view is made then, so none of
// the finer trees and ground that come with it (render/lens.js) are seen to change.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { lens } from '../render/lens.js';
import { Sleeves } from '../render/sleeves.js';
import { h, typing } from '../ui/ui.js';

export const ZOOMS = [4, 6, 8, 10, 12, 16];
const FIRST = 10;                       // (as many birders carry; and a screen shows things at about half their real size to begin with)
const UP = 0.7, DOWN = 0.5;            // s to lift them, and to put them down
const DARK = 0.42, OPEN = 0.56;         // how far through that it's all dark, and when the view through them begins to come
const PACE = 1.4;                       // m/s: no faster than this on foot
const CALM = { atv: 0.6, boat: 1.6, canoe: 2.4 };   // m/s: nor from the bars or the helm of anything going faster
const NEAR = { lifting: 0.05, through: 0.8 };   // m: nothing nearer than this is drawn (nor your own bars or bow, through them)
const RIM = 0.485;                      // the field's radius, next to the height of the view (or its width, if that's less)
const SHAKE = [0.0005, 0.0011, 0.0050]; // rad: held steady, just lifted, creeping along
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp = (v, a = 0, b = 1) => Math.min(Math.max(v, a), b), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const RAD = Math.PI / 180;

/** The angle of view, in degrees, that makes things `zoom` times as large as at `fov`. */
export const through = (fov, zoom) => (2 * Math.atan(Math.tan((fov * RAD) / 2) / zoom)) / RAD;

/** The arms as modeled (blender/binoculars.py), and the elbows they run to. */
const ARMS = {
  handR: { wrist: V(0.0959, -0.0749, -0.0860), back: V(0.5073, -0.8618, 0), elbow: V(0.50, -0.90, -0.10) },
  handL: { wrist: V(-0.0959, -0.0749, -0.0860), back: V(-0.5073, -0.8618, 0), elbow: V(-0.50, -0.90, -0.10) },
};
const LOW = [V(0.02, -0.30, -0.36), -0.6], EYES = [V(0, -0.004, -0.058), 0];      // where they are before your eyes (m), and how far tipped up (rad)

export class Binoculars {
  /** axe, rod, fire, tent, ride, cook: the hands' other work. cut(): the view is about to be another altogether. */
  constructor({ camera, canvas, controls, ui, axe, rod, fire, tent, ride, cook, cut }) {
    Object.assign(this, { camera, controls, ui, axe, rod, fire, tent, ride, cook, cut });
    this.on = false;                    // at your eyes, or on the way there
    this.k = 0;                         // how far: 0 put away .. 1 at your eyes
    this.through = false;               // is it the view through them that's drawn?
    this.zoom = FIRST; this.now = FIRST;        // what the wheel says, and what it is by now
    this.t = 0; this.still = 0;         // s: a clock for the shaking, and how long since you last moved
    this.model = null;
    this.onTurn = () => {};             // (on): lifted, or put down
    this.q = new THREE.Quaternion(); this.e = new THREE.Euler();
    this.calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    this.says = h('span', { class: 'glass-zoom' });
    this.veil = h('div', { class: 'glass-veil' });
    this.el = h('div', { id: 'glass', 'aria-hidden': 'true', hidden: true }, this.veil, this.says);
    canvas.after(this.el);
    addEventListener('keydown', (e) => {
      if (typing(e) || e.ctrlKey || e.metaKey || e.altKey || ui.busy) return;
      if (e.code === 'KeyZ') { if (!e.repeat) this.toggle(); } else if (this.on && ['KeyE', 'KeyQ', 'KeyB', 'KeyC', 'KeyT', 'KeyV'].includes(e.code)) this.lower();      // your hands are wanted for something else
    });
  }

  async load(shadowed) {
    const root = (await new GLTFLoader().loadAsync('assets/models/binoculars.glb')).scene, rubber = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62 }), glass = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.08 }), skin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 });
    for (const m of [rubber, glass, skin]) shadowed(m);
    root.traverse((o) => { if (o.isMesh) { o.material = o.name === 'lenses' ? glass : ARMS[o.name] ? skin : rubber; o.receiveShadow = true; } });
    const pair = new THREE.Group(); pair.name = 'binoculars held';
    for (const n of ['binoculars', 'lenses']) { const m = root.getObjectByName(n).clone(); m.castShadow = n === 'binoculars'; pair.add(m); }
    root.traverse((o) => { o.frustumCulled = false; });
    this.sleeves = Object.entries(ARMS).map(([n, arm]) => new Sleeves(root.getObjectByName(n), [arm]));
    root.visible = false;
    this.camera.add(root);
    this.model = root;
    return pair;                        // for others to hold (avatars.js)
  }

  /** Color the arms as your hiker's are. */
  wear(look) { for (const s of this.sleeves) s.wear(look); }

  /** Why they can't be used just now, or null. */
  wrong() {
    const c = this.controls, r = this.ride;
    if (this.tent.inside) return 'Not in here.';
    if (c.swimming) return 'Not while you’re swimming.';
    if (c.climbing) return 'Not while you’re climbing.';
    if (this.cook.eating) return 'Finish your food first.';
    if (this.rod.busy) return 'Bring your line in first.';
    if (r.atv.on && (r.atv.to || r.atv.from || Math.abs(r.atv.drive?.speed ?? 0) > CALM.atv)) return 'Stop first.';
    if (r.craft && !r.craft.seated) return 'Sit down first.';
    if (r.craft && !r.craft.seat && r.craft.way > CALM[r.craft.K.kind]) return 'Slow down first.';
    return null;
  }

  toggle() {
    if (this.on) { this.lower(); return; }
    const no = this.wrong();
    if (no) { this.ui.no(no, { id: 'glass' }); return; }
    if (!this.model || this.controls.airborne) return;
    if (this.rod.out) this.rod.toggle();
    this.tent.stop(); this.ride.stop(); if (this.fire.placing) this.fire.stop();
    this.on = true; this.still = 0;
    if (!this.taught) { this.taught = true; this.ui.toast('The wheel brings things closer. Z puts them down.', { id: 'glass', time: 5000 }); }
    this.onTurn(true);
  }

  lower() { if (!this.on) return; this.on = false; this.onTurn(false); }

  /** A notch of the wheel: up (less than 0) for larger. */
  wheel(by) {
    const k = clamp(ZOOMS.indexOf(this.zoom) - by, 0, ZOOMS.length - 1);
    this.zoom = ZOOMS[k];
    this.says.textContent = `${this.zoom}×`; this.told = 1.4;
  }

  /** Which way you're looking through them, for the others: [yaw, pitch], or null. */
  aim() { return this.on ? [this.controls.yaw, this.controls.pitch] : null; }

  /** The radius of the round field at its widest, next to the height of the view; 0 when it's not what's drawn. */
  get field() { return this.through ? (RIM * Math.min(innerWidth, innerHeight)) / innerHeight : 0; }

  /** m: how near things are to be drawn just now, or null for as near as usual. */
  get nearest() { return this.through ? NEAR.through : this.k > 0 ? NEAR.lifting : null; }

  /** Every frame, once the camera is where it will be and has its usual angle of view (which rides.js sees to), and before anything goes by either. */
  update(dt) {
    const { camera, controls } = this;
    if (this.on && (this.ui.busy || controls.airborne || this.wrong())) this.lower();
    this.k = clamp(this.k + (this.on ? dt / UP : -dt / DOWN));
    const see = this.k > (DARK + OPEN) / 2;
    if (see !== this.through) { this.through = see; this.now = this.zoom; document.body.classList.toggle('glassing', see); this.cut(); }
    this.now *= (this.zoom / this.now) ** (1 - Math.exp(-dt * 9));
    controls.most = this.on ? PACE : Infinity;
    controls.zoom = see ? this.now : 1;
    if (see) {
      camera.fov = through(camera.fov, this.now); camera.updateProjectionMatrix();
      if (!this.calm) this.shake(dt);
    }
    camera.updateMatrixWorld();
    lens.set(camera, see ? this.now : 1);
    this.show(dt);
  }

  /** Nobody's hands are quite still. */
  shake(dt) {
    const c = this.controls, v = c.held ? 0 : c.vel.length();
    this.t += dt; this.still = v > 0.1 ? 0 : this.still + dt;
    const T = this.t * 6.2832, a = SHAKE[1] + (SHAKE[0] - SHAKE[1]) * smooth(0.5, 3, this.still), w = SHAKE[2] * smooth(0.1, PACE, v);
    const yaw = a * (0.7 * Math.sin(T * 0.31) + 0.45 * Math.sin(T * 0.83 + 1) + 0.16 * Math.sin(T * 5.3)) + w * 0.6 * Math.sin(T * 0.95);
    const pitch = a * (0.7 * Math.sin(T * 0.23 + 2) + 0.45 * Math.sin(T * 0.71) + 0.18 * Math.sin(T * 6.1 + 1)) + w * 0.5 * Math.sin(T * 1.9);
    this.camera.quaternion.multiply(this.q.setFromEuler(this.e.set(pitch, yaw, 0)));
  }

  /** What is seen of them: your hands bringing them up, the dark, and the round field. */
  show(dt) {
    const { k, el } = this, m = this.model;
    el.hidden = k <= 0.2;
    if (!el.hidden) {
      const r = this.through ? RIM * Math.min(innerWidth, innerHeight) * (0.80 + 0.20 * smooth(OPEN - 0.06, 1, k)) : 0;
      el.classList.toggle('field', this.through);
      el.style.setProperty('--r', `${r.toFixed(1)}px`);
      this.veil.style.opacity = this.through ? 1 - smooth(OPEN, 0.95, k) : smooth(0.24, DARK, k);
      this.told = Math.max((this.told ?? 0) - dt, 0);
      this.says.style.opacity = this.through ? clamp(this.told * 3) : 0;
    }
    if (!m) return;
    m.visible = k > 0 && !this.through;
    if (!m.visible) return;
    const u = smooth(0, DARK, k);
    m.position.lerpVectors(LOW[0], EYES[0], u); m.position.y -= 0.03 * Math.sin(Math.PI * u);
    m.quaternion.setFromAxisAngle(V(1, 0, 0), LOW[1] + (EYES[1] - LOW[1]) * smooth(0, 0.8, u));
    for (const s of this.sleeves) s.reach(m.position, m.quaternion);
  }
}
