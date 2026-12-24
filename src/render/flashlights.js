// Flashlights: F turns yours on and off. Everyone wears one, clipped to a strap of their pack, so both hands stay free:
// it works on foot, chopping, climbing, swimming, riding and in a tent. The beam goes where you look.
//
// The light itself is one more lamp among those of fireLight.js, so it reaches whatever a headlight does and costs
// nothing switched off. Others' beams go where they're looking, which comes with where they are (net.js, `light`).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { typing } from '../ui/ui.js';

const FAR = 250;                // m: nobody's further off than this is drawn
const POWER = 105;              // how bright: the same at any hour, so by day the sun all but drowns it
const WORN = new THREE.Vector3(-0.1, -0.3, 0);      // m from your eyes to your own, on the strap
const MEET = 14;                // m ahead that it's aimed at the middle of your view

export class Flashlights {
  /** dark(): whether it's dark enough out to see it come on. buried(): deep in a cave, with nothing to see by? */
  constructor({ camera, avatars, shadowed, ui, dark, buried = () => false }) {
    Object.assign(this, { camera, avatars, shadowed, ui, dark, buried });
    this.on = false;
    this.lamps = [];            // those shining this frame, for aimLamps() (fireLight.js)
    this.v = new THREE.Vector3();
    addEventListener('keydown', (e) => {
      if (e.code !== 'KeyF' || e.repeat || typing(e) || e.ctrlKey || e.metaKey || e.altKey || ui.busy) return;
      this.toggle();
    });
  }

  async load() {
    const model = (await new GLTFLoader().loadAsync('assets/models/flashlight.glb')).scene;
    const body = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 });
    this.glass = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.15 });
    this.lit = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.15, emissive: 0xfff0d6 });
    for (const m of [body, this.glass, this.lit]) this.shadowed(m);
    model.traverse((o) => { if (o.isMesh) { o.material = o.name === 'lens' ? this.glass : body; o.castShadow = o.name !== 'lens'; o.receiveShadow = true; } });
    this.avatars.flashlight = model;
  }

  toggle(on = !this.on) {
    this.on = on;
    if (!this.dark()) this.ui.toast(on ? 'Flashlight on.' : 'Flashlight off.', { id: 'flashlight' });      // after dark, the light says so itself
  }

  /** Which way yours shines, for the others: [yaw, pitch], or null if it's off. */
  aim() {
    if (!this.on) return null;
    const d = this.camera.getWorldDirection(this.v);
    return [Math.atan2(-d.x, -d.z), Math.asin(Math.min(Math.max(d.y, -1), 1))];
  }

  /** Every frame, once everyone is where they're drawn. */
  update(exposure) {
    const { camera } = this, lamps = (this.lamps = []);
    this.lit.emissiveIntensity = 14 / exposure;
    if (this.on) this.told = true;
    else if (!this.told && this.buried()) { this.told = true; this.ui.toast('It’s pitch dark in here. Press F for your flashlight.', { id: 'flashlight', time: 6000 }); }
    if (this.on) {
      const at = camera.localToWorld(WORN.clone());
      lamps.push({ far: 0, at, dir: camera.localToWorld(new THREE.Vector3(0, 0, -MEET)).sub(at).normalize(), power: POWER, hand: true });
    }
    for (const f of this.avatars.figures.values()) {
      const lens = f.fig?.lens, light = f.light;
      if (lens) lens.material = light ? this.lit : this.glass;
      if (!light) continue;
      const [yaw, pitch] = light, dir = new THREE.Vector3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)), at = new THREE.Vector3();
      if (lens) lens.getWorldPosition(at); else at.copy(f.root.position).setY(f.root.position.y + 1.3);       // (their figure hasn't loaded yet)
      at.addScaledVector(dir, 0.06);
      const far = at.distanceTo(camera.position);
      if (far < FAR) lamps.push({ far, at, dir, power: POWER, hand: true });
    }
  }
}
