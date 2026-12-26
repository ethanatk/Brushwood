// Other players: each as the hiker they chose (render/hikers.js), in their own jacket color, with their
// name over them. They are drawn a moment in the past, between the last two places we heard they were,
// so they move smoothly whatever the network does; how fast that is says how they move. Someone climbing is sent
// where their feet are on the rock, and hangs out from it, leaning in to it, as they do themselves (game/climb.js).
import * as THREE from 'three';
import { clean } from '../look.js';
import { Net, modeName } from '../net/net.js';
import { HikerKit } from './hikers.js';
import { lens } from './lens.js';
import { leapPose } from '../game/jump.js';
import { WALL, facing, hang, rock } from '../game/climb.js';
import { Paddler } from '../game/canoe.js';

const TAG_FAR = 220;            // m: names further away than this are hidden
const NEAR = 70;                // m: nearer than this they move every frame; further, a few times a second
const OFF = 0.12;               // m above the ground: someone this high on foot is in the air
const TENT = 0.89, TENT_TALL = 1.59;      // in a tent they're drawn a little smaller, and no taller than this (m), to clear the canvas
const WIDE = 'bush';            // and this hat, too wide for any tent, is taken off inside; in bed, any is
const BED_HEAD = -0.93, BED_HIGH = 0.155;      // m: in bed, where the top of their head is, away from the door, and how high the middle of them lies
const TUCKED = 0.80;            // and how wide they are there, of what they are: arms close in under the quilt

/** How big someone `tall` m tall is drawn in a tent, of their size. */
const inTent = (tall) => Math.min(TENT, TENT_TALL / tall);
const _a = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();

export class Avatars {
  constructor(scene, camera, shadowed) {
    this.scene = scene; this.camera = camera;
    this.kit = new HikerKit(shadowed);
    this.figures = new Map();   // player id → { root, fig, look, tag, last, speed, wait }
    this.tags = document.getElementById('tags');
    this.riding = () => null;   // (id): on an ATV or in a boat, which carries their figure (atvView.js, boatView.js, canoeView.js): how they sit ('atv', 'helm', 'bench' or 'canoe'), or null
    this.bedOf = () => null;   // (id): their tent's frame (game/tents.js), to lay them down in
    this.afloat = null;         // (x, z): how high someone's feet are, swimming there: the waves are each player's own
    this.ground = null;         // (x, z, y): how high the ground is there, for someone with their feet about y
    this.axe = null;            // the axe they chop with (main.js)
    this.flashlight = null;     // and the flashlight they wear (flashlights.js)
    this.glasses = null;        // and their binoculars (game/binoculars.js)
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
    const f = { root, fig: null, look: null, tag, last: null, light: null, rod: null, glass: null, oars: null, bare: false, lie: 0, speed: 0, wait: 0, vy: 0, face: null };
    this.dress(f, p);
    return f;
  }

  /** Make (or remake) a player's figure to look as they've chosen. */
  dress(f, p) {
    const look = clean({ ...p.look, color: p.color });
    f.tag.querySelector('.dot').style.background = p.color;
    if (f.fig && f.fig.body === look.body) { f.fig.setLook(look); f.look = look; f.bare = false; return; }
    const ask = (f.asked = {});
    this.kit.figure(look).then((fig) => {
      if (f.asked !== ask || f.gone) { fig.dispose(); return; }            // changed again meanwhile, or gone
      f.fig?.dispose();
      f.fig = fig; f.look = look; f.bare = false;
      if (!this.riding(p.id)) f.root.add(fig.root);
      if (this.axe) fig.hold(this.axe.clone());
      if (this.flashlight) fig.clip(this.flashlight.clone());
      if (this.glasses) fig.spy(this.glasses.clone());
    });
  }

  /** The figure of someone riding, for their ATV or boat to carry (null until it has loaded). */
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

  /** Someone climbing, their feet at s: facing the rock, leaning in to it, a little way out from it. */
  onRock(f, s, dt) {
    const g = rock((x, z) => this.ground(x, z, s.y), s.x, s.z, 0.3, (this.g ??= {}));
    if (!f.face) f.face = { x: g.x, z: g.z, s: Math.max(g.s, 1) };
    const q = f.face, k = 1 - Math.exp(-dt * 8), x = q.x + (g.x - q.x) * k, z = q.z + (g.z - q.z) * k, n = Math.hypot(x, z) || 1;
    q.x = x / n; q.z = z / n; q.s += (Math.max(g.s, 1) - q.s) * k;
    const { lean, back } = hang(q.s, WALL);
    f.root.position.x -= q.x * back; f.root.position.z -= q.z * back;
    f.root.rotation.set(-lean, facing(q.x, q.z), 0);
  }

  /** Someone in their bedroll: on their back, their head on the pillow at the closed end of the tent t (its frame). */
  layDown(f, t) {
    const tall = f.fig?.info.height ?? 1.8, [x, y, z] = t.toWorld(0, BED_HIGH, BED_HEAD + tall * inTent(tall)), away = (v) => _a.clone().set(-v[0], -v[1], -v[2]);
    _q.setFromRotationMatrix(_m.makeBasis(away(t.across), away(t.along), away(t.up)));       // their left and right, the way up they stand, and their back
    f.root.quaternion.slerp(_q, f.lie);
    f.root.position.lerp(_a.set(x, y, z), f.lie);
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
      const mode = modeName(s.mode), bed = mode === 'bed' && !riding ? this.bedOf(p.id) : null, tent = mode === 'tent' || mode === 'bed';
      f.light = s.light ?? null;
      f.glass = tent || mode === 'swim' || mode === 'climb' ? null : s.glass ?? null;
      if (riding === 'canoe') { const o = (f.oars ??= new Paddler()); o.hear(s.oar); o.step(dt); if (f.fig) f.fig.oar = o; } else if (f.oars) { f.oars = null; if (f.fig) f.fig.oar = null; }
      f.rod = mode === 'walk' || (riding && riding !== 'atv') ? s.rod ?? null : null;
      f.root.position.set(s.x, mode === 'swim' && this.afloat ? this.afloat(s.x, s.z, s.y) : s.y, s.z);
      f.root.rotation.set(0, s.yaw, 0);
      if (mode === 'climb' && this.ground && !riding) this.onRock(f, s, dt); else f.face = null;
      f.lie = bed ? f.lie + (1 - f.lie) * (1 - Math.exp(-dt * 5)) : 0;
      if (bed) this.layDown(f, bed);
      // how fast they're going, smoothed
      if (f.last && dt > 0) {
        const sp = Math.hypot(s.x - f.last.x, s.z - f.last.z) / dt;
        f.speed += (Math.min(sp, 30) - f.speed) * (1 - Math.exp(-dt * 6));
        f.vy += (Math.min(Math.max((s.y - f.last.y) / dt, -30), 30) - f.vy) * (1 - Math.exp(-dt * 20));     // and how fast up
      }
      f.last = { x: s.x, y: s.y, z: s.z };
      const air = mode === 'walk' && !riding && this.ground && s.y - this.ground(s.x, s.z, s.y) > OFF ? leapPose(f.vy) : null;
      f.root.scale.setScalar(tent ? inTent(f.fig?.info.height ?? 1.8) : 1);
      if (bed) f.root.scale.x *= 1 - (1 - TUCKED) * f.lie;
      const bare = tent && (f.look?.hat === WIDE || (!!bed && f.look?.hat !== 'none'));
      if (f.fig && bare !== f.bare) { f.bare = bare; f.fig.setLook(bare ? { ...f.look, hat: 'none' } : f.look); }
      const d = f.root.position.distanceTo(this.camera.position);
      if (f.fig) {                                          // far off, a few updates a second is plenty
        f.wait += dt;
        f.fig.gaze = f.glass;
        const climbing = mode === 'climb' && !riding, speed = climbing ? Math.hypot(f.speed, f.vy) * (f.vy < -0.05 ? -1 : 1) : f.speed;     // climbing: along the rock, and which way
        if (d / (lens.takes(s.x - this.camera.position.x, s.z - this.camera.position.z, 2, 0.1) ? lens.zoom : 1) < NEAR || f.wait > 0.12 + Math.min(d / 2000, 0.2)) { f.fig.update(f.wait, speed, climbing ? 'climb' : (riding && f.rod ? (riding === 'canoe' ? 'canoefish' : 'benchfish') : riding) || (f.rod && speed < 0.25 && air === null ? 'fish' : mode), null, air); f.wait = 0; }
      }
      // the name, over their head
      v.set(s.x, (bed ? s.y : f.root.position.y) + (tent ? 1.35 : (f.fig?.info.height ?? 1.8) + 0.3), s.z);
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
