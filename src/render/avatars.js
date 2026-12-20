// Other players: the hiker made in Blender, in their own shirt colour, with their name over them.
// They are drawn a moment in the past, between the last two places we heard they were, so they
// move smoothly whatever the network does; their legs and arms swing with how fast they're going.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Net } from '../net/net.js';

const CHOP = 0.62, AXE_OUT = 1.6;   // s: what's left of a swing once its stroke is heard of; how long the axe stays in hand
const TAG_FAR = 220;            // m: names further away than this are hidden

export class Avatars {
  constructor(scene, camera, shadowed) {
    this.scene = scene; this.camera = camera; this.shadowed = shadowed;
    this.figures = new Map();   // player id → { root, legs, arms, tag, phase, last, speed }
    this.tags = document.getElementById('tags');
    this.riding = () => false;  // (id): drawn on their ATV instead (atvView.js)
  }

  async load() {
    const gltf = await new GLTFLoader().loadAsync('assets/models/hiker.glb');
    this.proto = gltf.scene;
    this.kit = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
    this.shadowed(this.kit);
    this.proto.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = o.receiveShadow = true;
      if (o.material.name === 'shirt') o.userData.shirt = true;
      else o.material = this.kit;
    });
  }

  make(p) {
    const root = this.proto.clone(true);
    const shirt = new THREE.MeshStandardMaterial({ color: new THREE.Color(p.color), roughness: 0.9 });
    this.shadowed(shirt);
    root.traverse((o) => { if (o.userData.shirt) o.material = shirt; });
    const part = (n) => root.getObjectByName(n);
    const tag = document.createElement('div');
    tag.className = 'tag';
    tag.innerHTML = '<span class="dot"></span><span class="name"></span>';
    tag.querySelector('.dot').style.background = p.color;
    tag.querySelector('.name').textContent = p.name;
    this.tags.appendChild(tag);
    this.scene.add(root);
    return { root, shirt, legs: [part('legL'), part('legR')], arms: [part('armL'), part('armR')], tag, phase: 0, last: null, speed: 0 };
  }

  /** Player id has struck a tree: show the stroke, with the axe in hand. axe: its model. */
  chop(id) {
    const f = this.figures.get(id);
    if (!f || !this.axe) return;
    if (!f.axe) {
      f.axe = this.axe.clone();
      f.axe.position.set(0, -0.58, 0); f.axe.rotation.set(-1.75, 0, 0);      // in the fist, head forward
      f.arms[1].add(f.axe);
    }
    f.chop = 0; f.axe.visible = true;
  }

  remove(id) {
    const f = this.figures.get(id);
    if (!f) return;
    this.scene.remove(f.root);
    f.shirt.dispose();
    f.tag.remove();
    this.figures.delete(id);
  }

  /** Every frame: put each other player where they were at time t. */
  update(players, t, dt) {
    for (const id of this.figures.keys()) if (!players.has(id) || players.get(id).me) this.remove(id);
    const v = new THREE.Vector3();
    for (const p of players.values()) {
      if (p.me) continue;
      const s = Net.sample(p.track, t);
      if (!s) continue;
      let f = this.figures.get(p.id);
      if (!f) { f = this.make(p); this.figures.set(p.id, f); }
      const riding = this.riding(p.id);
      f.root.visible = !riding;
      f.root.position.set(s.x, s.y, s.z);
      f.root.rotation.set(0, s.yaw, 0, 'YXZ');
      // how fast they're going, smoothed, drives the stride
      if (f.last && dt > 0) {
        const sp = Math.hypot(s.x - f.last.x, s.z - f.last.z) / dt;
        f.speed += (Math.min(sp, 30) - f.speed) * (1 - Math.exp(-dt * 8));
      }
      f.last = { x: s.x, z: s.z };
      const walking = s.mode !== 1;
      f.phase += dt * (walking ? 1.6 + f.speed * 0.55 : 0) * Math.PI;
      const swing = walking ? Math.min(f.speed / 3.6, 1) * (0.45 + 0.25 * Math.min(f.speed / 9, 1)) : 0;
      const k = 1 - Math.exp(-dt * 10);
      f.legs.forEach((l, i) => { l.rotation.x += ((i ? 1 : -1) * Math.sin(f.phase) * swing - l.rotation.x) * k; });
      f.arms.forEach((a, i) => { a.rotation.x += ((i ? -1 : 1) * Math.sin(f.phase) * swing * 0.8 + (walking ? 0 : -0.25) - a.rotation.x) * k; });
      if (f.chop !== undefined) {               // down with the stroke, then back up over the shoulder
        f.chop += dt;
        const u = Math.min(f.chop / CHOP, 1), lift = u < 0.12 ? 2.3 - (1.35 * u) / 0.12 : 0.95 + 1.35 * Math.min(1, (u - 0.12) / 0.6), k2 = f.chop > AXE_OUT - 0.4 ? Math.max(0, (AXE_OUT - f.chop) / 0.4) : 1;
        f.arms.forEach((a, i) => { a.rotation.x += (lift - a.rotation.x) * k2; a.rotation.z = (i ? -0.22 : 0.3) * k2; });
        if (f.chop > AXE_OUT) { f.chop = undefined; f.axe.visible = false; f.arms.forEach((a) => { a.rotation.z = 0; }); }
      }
      const tent = s.mode === 2;                  // in their tent: sitting, or on hands and knees through the door; and hunched a little smaller, to clear the canvas
      f.hunch = (f.hunch ?? 1) + ((tent ? 0.86 : 1) - (f.hunch ?? 1)) * (1 - Math.exp(-dt * 5));
      f.root.scale.setScalar(f.hunch);
      if (tent) {
        f.crawl = (f.crawl ?? 1) + ((f.speed > 0.3 ? 1 : 0) - (f.crawl ?? 1)) * (1 - Math.exp(-dt * 6));
        const c = f.crawl;
        f.root.position.y += (-0.78 * (1 - c) - 0.18 * c) * f.hunch;
        f.root.rotation.x = -1.25 * c;
        f.legs.forEach((l, i) => { l.rotation.x = 1.5 * (1 - c) + c * (0.35 + 0.3 * Math.sin(f.phase + i * 3.14)); });
        f.arms.forEach((a, i) => { a.rotation.x = 0.75 * (1 - c) + c * (1.35 - 0.3 * Math.sin(f.phase + i * 3.14)); });
      } else f.crawl = undefined;
      // the name, over their head
      v.set(s.x, s.y + (tent ? 1.5 : riding ? 2.0 : 2.05), s.z);
      const d = v.distanceTo(this.camera.position);
      v.project(this.camera);
      const show = v.z < 1 && d < TAG_FAR && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
      f.tag.style.display = show ? '' : 'none';
      if (show) {
        f.tag.style.transform = `translate(-50%, -100%) translate(${((v.x + 1) / 2) * innerWidth}px, ${((1 - v.y) / 2) * innerHeight}px)`;
        f.tag.style.opacity = String(1 - Math.max(0, (d - TAG_FAR * 0.6) / (TAG_FAR * 0.4)));
      }
    }
  }
}
