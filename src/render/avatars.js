// Other players: each as the hiker they chose (render/hikers.js), in their own jacket color, with their
// name over them. They are drawn a moment in the past, between the last two places we heard they were,
// so they move smoothly whatever the network does; how fast that is says how they move.
import * as THREE from 'three';
import { clean } from '../look.js';
import { Net, modeName } from '../net/net.js';
import { HikerKit } from './hikers.js';
import { leapPose } from '../game/jump.js';

const TAG_FAR = 220;            // m: names further away than this are hidden
const NEAR = 70;                // m: nearer than this they move every frame; further, a few times a second
const OFF = 0.12;               // m above the ground: someone this high on foot is in the air
const TENT = 0.92;              // in a tent they're drawn a little smaller, to clear the canvas

export class Avatars {
  constructor(scene, camera, shadowed) {
    this.scene = scene; this.camera = camera;
    this.kit = new HikerKit(shadowed);
    this.figures = new Map();   // player id → { root, fig, look, tag, last, speed, wait }
    this.tags = document.getElementById('tags');
    this.riding = () => false;  // (id): on an ATV, which carries their figure (atvView.js, seat)
    this.afloat = null;         // (x, z): how high someone's feet are, swimming there: the waves are each player's own
    this.ground = null;         // (x, z): how high the ground is there
    this.axe = null;            // the axe they chop with (main.js)
  }

  async load() { await this.kit.ready(); }

  make(p) {
    const root = new THREE.Group();
    root.rotation.order = 'YXZ';
    const tag = document.createElement('div');
    tag.className = 'tag';
    tag.innerHTML = '<span class="dot"></span><span class="name"></span>';
    tag.querySelector('.name').textContent = p.name;
    this.tags.appendChild(tag);
    this.scene.add(root);
    const f = { root, fig: null, look: null, tag, last: null, speed: 0, wait: 0, vy: 0 };
    this.dress(f, p);
    return f;
  }

  /** Make (or remake) a player's figure to look as they've chosen. */
  dress(f, p) {
    const look = clean({ ...p.look, color: p.color });
    f.tag.querySelector('.dot').style.background = p.color;
    if (f.fig && f.fig.body === look.body) { f.fig.setLook(look); f.look = look; return; }
    const ask = (f.asked = {});
    this.kit.figure(look).then((fig) => {
      if (f.asked !== ask || f.gone) { fig.dispose(); return; }            // changed again meanwhile, or gone
      f.fig?.dispose();
      f.fig = fig; f.look = look;
      if (!this.riding(p.id)) f.root.add(fig.root);
      if (this.axe) fig.hold(this.axe.clone());
    });
  }

  /** The figure of someone riding, for their ATV to carry (null until it has loaded). */
  seat(id) { return this.figures.get(id)?.fig?.root ?? null; }

  /** A player has changed how they look. */
  restyle(id, p) {
    const f = this.figures.get(id);
    if (f && p) this.dress(f, p);
  }

  /** Player id has struck a tree (or a tent peg): the rest of the stroke, with the axe in hand. */
  chop(id) {
    this.figures.get(id)?.fig?.chop();
  }

  remove(id) {
    const f = this.figures.get(id);
    if (!f) return;
    f.gone = true;
    f.fig?.dispose();
    this.scene.remove(f.root);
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
      if (f.fig && !riding && f.fig.root.parent !== f.root) { f.fig.root.position.set(0, 0, 0); f.fig.root.rotation.set(0, 0, 0); f.root.add(f.fig.root); }
      const mode = modeName(s.mode), tent = mode === 'tent';
      f.root.position.set(s.x, mode === 'swim' && this.afloat ? this.afloat(s.x, s.z) : s.y, s.z);
      f.root.rotation.set(0, s.yaw, 0);
      // how fast they're going, smoothed
      if (f.last && dt > 0) {
        const sp = Math.hypot(s.x - f.last.x, s.z - f.last.z) / dt;
        f.speed += (Math.min(sp, 30) - f.speed) * (1 - Math.exp(-dt * 6));
        f.vy += (Math.min(Math.max((s.y - f.last.y) / dt, -30), 30) - f.vy) * (1 - Math.exp(-dt * 20));     // and how fast up
      }
      f.last = { x: s.x, y: s.y, z: s.z };
      const air = mode === 'walk' && !riding && this.ground && s.y - this.ground(s.x, s.z) > OFF ? leapPose(f.vy) : null;
      f.root.scale.setScalar(tent ? TENT : 1);
      const d = f.root.position.distanceTo(this.camera.position);
      if (f.fig) {                                          // far off, a few updates a second is plenty
        f.wait += dt;
        if (d < NEAR || f.wait > 0.12 + Math.min(d / 2000, 0.2)) { f.fig.update(f.wait, f.speed, riding ? 'atv' : mode, null, air); f.wait = 0; }
      }
      // the name, over their head
      v.set(s.x, f.root.position.y + (tent ? 1.35 : (f.fig?.info.height ?? 1.8) + 0.3), s.z);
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
