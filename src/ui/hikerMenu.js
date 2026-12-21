// Your hiker: which of the four you are, and their skin, hair, hat, jacket and pack, with them turning
// beside the choices as you make them. The main menu has it, and Y opens it while playing.
// Kept in this browser (look.js); in a game, the host gives you your jacket color if nobody else has it.
import * as THREE from 'three';
import { HikerKit } from '../render/hikers.js';
import { BODIES, HAIRS, HATS, JACKETS, PACKS, SKINS, clean } from '../look.js';
import { choice, h, swatches } from './ui.js';

const SPIN = 0.35;              // rad/s it turns by itself (not with reduced motion)

/** The hiker turning on the screen: their own little renderer, drawing only while it's on screen. */
class Stage {
  constructor() {
    this.el = h('canvas', { class: 'ui-stage', tabindex: 0, role: 'img', 'aria-label': 'Your hiker. Drag, or use the left and right arrow keys, to turn them.' });
    this.kit = new HikerKit();
    this.turn = 0.45; this.held = null; this.fig = null; this.asked = null;
    this.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.el.addEventListener('pointerdown', (e) => { this.held = e.clientX; this.el.setPointerCapture(e.pointerId); });
    this.el.addEventListener('pointermove', (e) => { if (this.held === null) return; this.turn += (e.clientX - this.held) * 0.012; this.held = e.clientX; });
    this.el.addEventListener('pointerup', () => { this.held = null; });
    this.el.addEventListener('pointercancel', () => { this.held = null; });
    this.el.addEventListener('keydown', (e) => {
      const d = { ArrowLeft: -0.3, ArrowRight: 0.3 }[e.key];
      if (d) { e.preventDefault(); this.turn += d; this.still = true; }
    });
  }

  setup() {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas: this.el, antialias: true, alpha: true }));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(22, 2 / 3, 0.5, 20);
    this.camera.position.set(0, 1.02, 5.05);
    this.camera.lookAt(0, 0.96, 0);
    this.scene.add(new THREE.HemisphereLight(0xe6eeff, 0x4a5a3c, 1.6));
    const sun = new THREE.DirectionalLight(0xfff0dc, 3.2); sun.position.set(-2, 3.5, 3); this.scene.add(sun);
    const rim = new THREE.DirectionalLight(0xbcd2ff, 1.6); rim.position.set(2.5, 2, -3); this.scene.add(rim);
    const shade = new THREE.Mesh(new THREE.CircleGeometry(0.42, 32), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }));
    shade.rotation.x = -Math.PI / 2; shade.position.y = 0.002; this.scene.add(shade);
    this.spot = new THREE.Group();
    this.scene.add(this.spot);
  }

  /** Show this look (a new body is loaded; the same one is just recolored). */
  show(look) {
    if (this.fig && this.fig.body === look.body) { this.fig.setLook(look); return; }
    const ask = (this.asked = look);
    this.kit.figure(look).then((fig) => {
      if (this.asked !== ask) { fig.dispose(); return; }
      this.fig?.dispose();
      this.fig = fig;
      fig.setLook(this.look ?? look);
      this.spot.add(fig.root);
    });
  }

  start(look) {
    if (!this.renderer) this.setup();
    this.look = look;
    this.show(look);
    if (this.running) return;
    this.running = true;
    let last = performance.now();
    const frame = (now) => {
      if (!this.running) return;
      const dt = Math.min((now - last) / 1000, 0.1); last = now;
      const w = this.el.clientWidth, hgt = this.el.clientHeight, px = Math.min(devicePixelRatio, 2);
      if (w && (this.el.width !== Math.round(w * px) || this.el.height !== Math.round(hgt * px))) {
        this.renderer.setPixelRatio(px); this.renderer.setSize(w, hgt, false);
        this.camera.aspect = w / hgt; this.camera.updateProjectionMatrix();
      }
      if (this.held === null && !this.still) this.turn += SPIN * dt;
      this.spot.rotation.y = this.turn;
      this.fig?.update(dt, 0, 'walk');
      this.renderer.render(this.scene, this.camera);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  stop() { this.running = false; }
}

/** The menu. look: how you look now; onChange(look): you've changed it. */
export function hikerMenu(ui, { look, onChange }) {
  let now = clean(look);
  const stage = new Stage(), shown = {};
  const set = (k, v) => { now = clean({ ...now, [k]: v }); stage.look = now; stage.show(now); onChange(now); };
  const at = (list) => (id) => list.findIndex((o) => o.id === id);
  const showAll = () => {
    shown.body.show(now.body); shown.hat.show(now.hat);
    shown.skin.show(SKINS[now.skin].id); shown.hair.show(HAIRS[now.hair].id);
    shown.color.show(now.color); shown.pack.show(PACKS[now.pack].id);
  };
  const menu = ui.menu({
    id: 'hiker', title: 'Your hiker', key: 'KeyY',
    build: (body) => {
      shown.body = choice({ label: 'Hiker', options: BODIES, cols: 2, onPick: (v) => set('body', v) });
      shown.hat = choice({ label: 'Hat', options: HATS, cols: 4, onPick: (v) => set('hat', v) });
      shown.skin = swatches({ label: 'Skin', options: SKINS, small: true, cols: 8, onPick: (id) => set('skin', at(SKINS)(id)) });
      shown.hair = swatches({ label: 'Hair', options: HAIRS, small: true, cols: 7, onPick: (id) => set('hair', at(HAIRS)(id)) });
      shown.color = swatches({ label: 'Jacket', options: JACKETS, small: true, cols: 5, onPick: (id) => set('color', id) });
      shown.pack = swatches({ label: 'Pack', options: PACKS, small: true, cols: 5, onPick: (id) => set('pack', at(PACKS)(id)) });
      body.append(h('div', { class: 'ui-showcase' }, stage.el,
        h('div', {}, shown.body.el, shown.hat.el, shown.skin.el, shown.hair.el, shown.color.el,
          h('p', { class: 'ui-dim ui-small' }, 'Your jacket is your color on the map too. In a game, if someone already wears it, the host gives you another.'),
          shown.pack.el)));
    },
    refresh: () => { showAll(); stage.start(now); },
    focus: () => shown.body.focus(),
  });
  menu.el.addEventListener('close', () => stage.stop());
  return {
    menu,
    /** The host gave you another jacket color: show it. */
    granted(color) {
      if (color === now.color) return;
      now = clean({ ...now, color }); stage.look = now;
      if (stage.fig) stage.fig.setLook(now);
      shown.color.show(color);
    },
    show: () => menu.show(),
  };
}
