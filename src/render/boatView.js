// Boats as seen: the skiff made in Blender (blender/boat.py) afloat on whatever water it's in, its outboard swung over as
// it's steered and tipped up out of the shallows, the propeller turning, whoever is in it sitting where they sit, its
// running lights after dark, and the wake it leaves (ripples.js).
//
// The one you're driving is drawn just where it is; any other where its driver was a moment ago, as friends themselves
// are (net.js), floating as the water there has it. You don't see yourself in it; you see your friends.
//
// The canoe (canoeView.js) is drawn by this too, but for what's its own: how it's made, its paddles, and its crew.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { SKIFF, floatAt } from '../game/boat.js';
import { carried } from './motion.js';
import { ring } from './ripples.js';

const FAR = 600;                        // m: not drawn beyond this
const WAKE = 140;                       // m: no wake drawn further off than this
const V = (a) => new THREE.Vector3(...a);
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** How each kind of surface takes the light. */
const LOOK = {
  paint: { roughness: 0.38 }, kit: { roughness: 0.85 }, gloss: { roughness: 0.3 }, metal: { roughness: 0.4, metalness: 0.55 },
  lamp: { roughness: 0.12, color: 0xd8d8d0, emissive: 0xfff2dc, emissiveIntensity: 0 },
  port: { roughness: 0.2, color: 0x6a0c08, emissive: 0xff2010, emissiveIntensity: 0 }, star: { roughness: 0.2, color: 0x0a4a1c, emissive: 0x20ff60, emissiveIntensity: 0 },
};

export class BoatView {
  /** driverNow(id): { x, y, z, yaw } where a friend at a helm is drawn just now, or null; color(id): a player's. mine(): what
   *  you're driving, { boat, float }, or null. seat(id): a friend's figure, to sit in one (avatars.js). me(): your id.
   *  turn(id): which way a friend fishing from one faces, or null: they turn on their bench. */
  constructor(scene, vehicles, island, shadowed, { driverNow, color, mine, seat = () => null, turn = () => null, me }, { kind, shape, ghosts } = { kind: 'boat', shape: SKIFF, ghosts: ['hull', 'motor'] }) {
    Object.assign(this, { scene, vehicles, island, shadowed, driverNow, color, mine, seat, turn, me, kind, shape, ghosts });
    this.rigs = new Map();              // boat id → rig
    this.lit = 0;                       // 0 by day .. 1 with the lights on
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(0, 0, 0, 'YXZ'); this.one = new THREE.Vector3(1, 1, 1); this.p = new THREE.Vector3();
  }

  async load() {
    const [info, gltf] = await Promise.all([fetch('assets/models/boat.json').then((r) => r.json()), new GLTFLoader().loadAsync('assets/models/boat.glb')]);
    this.info = info; this.proto = gltf.scene;
    this.seats = info.seats.map(V); this.pivot = V(info.pivot); this.hub = V(info.hub); this.stern = V(info.stern); this.bow = V(info.bow);
  }

  /** The boat's frame in the world, for something afloat so (a Float, or a pose of one). */
  body(out, d) { return out.compose(this.p.set(d.x, d.y, d.z), this.q.setFromEuler(this.e.set(d.pitch, d.yaw, d.roll)), this.one); }

  /** Where someone sitting in seat k has their eyes, in the boat's own frame. */
  eye(k, out = new THREE.Vector3()) { return out.copy(this.seats[k]).add(this.p.set(0, 1.18, -0.06)); }

  material(kind, mesh) {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, ...LOOK[kind] });
    carried(m, mesh);
    this.shadowed(m);
    return m;
  }

  make() {
    const part = (n) => this.proto.getObjectByName(n).clone(true);
    const root = new THREE.Group(), rig = { root, meshes: [], of: {}, speed: 0, turning: 0, spin: 0, steer: 0, tilt: 0, last: null, wake: 0, figs: new Map() };
    root.rotation.order = 'YXZ';
    const hull = part('hull'), motor = new THREE.Group(), leg = part('motor'), prop = part('prop');
    hull.position.set(0, 0, 0);
    motor.position.copy(this.pivot); motor.rotation.order = 'XYZ';
    leg.position.set(0, 0, 0);
    prop.position.copy(this.hub).sub(this.pivot);
    motor.add(leg, prop); root.add(hull, motor);
    Object.assign(rig, { motor, prop });
    root.traverse((o) => {
      if (!o.isMesh) return;
      const kind = o.material.name;
      o.material = this.material(kind, o);
      o.castShadow = !['lamp', 'port', 'star'].includes(kind); o.receiveShadow = true;
      (rig.of[kind] ??= []).push(o.material);
      rig.meshes.push(o);
    });
    this.scene.add(root);
    return rig;
  }

  remove(id) {
    const r = this.rigs.get(id);
    for (const fig of r.figs.values()) { fig.removeFromParent(); this.leave(fig); }
    this.scene.remove(r.root);
    for (const m of r.meshes) m.material.dispose();
    this.rigs.delete(id);
  }

  /** Where one is and how it lies just now: as its Float has it if you're driving it, else afloat where its driver was a
   *  moment ago, or where it was left. Worked out once a frame: sitting in it (boatHands.js) asks first. */
  pose(a, dt) {
    let r = this.rigs.get(a.id);
    if (!r) { r = this.make(); this.rigs.set(a.id, r); }
    if (r.fresh || (!dt && r.d)) return r.d;                // (asked between frames: as it was last drawn)
    r.fresh = true;
    const mine = this.mine();
    if (mine?.boat === a) {
      const f = mine.float;
      r.last = null; r.speed = f.speed; r.turning = f.turning;
      return (r.d = { x: f.x, y: f.y, z: f.z, yaw: f.yaw, pitch: f.pitch, roll: f.roll, steer: f.steer, spin: f.spin, speed: f.speed, throttle: f.throttle, least: f.on.least, aground: f.aground });
    }
    const s = a.by ? this.driverNow(a.by) : null, x = s?.x ?? a.x, z = s?.z ?? a.z, yaw = s?.yaw ?? a.rot;
    if (r.last && dt > 0) {                                 // how fast it's going and turning, from where it was
      const dx = x - r.last.x, dz = z - r.last.z, k = 1 - Math.exp(-dt * 6), ahead = (-Math.sin(yaw) * dx - Math.cos(yaw) * dz) / dt;
      r.speed += (clamp(ahead, -15, 25) - r.speed) * k;
      r.turning += (Math.atan2(Math.sin(r.last.yaw - yaw), Math.cos(r.last.yaw - yaw)) / dt - r.turning) * k;
    }
    const on = (r.on = floatAt(this.island, x, z, yaw, r.on, this.shape)), u = Math.abs(r.speed), aboard = this.vehicles.aboard(a).length;
    const [trim, lean] = this.trim(r, a, u);
    const was = r.d && r.last ? r.d : { y: on.y, pitch: on.pitch, roll: on.roll }, k = dt > 0 ? 1 - Math.exp(-dt * 3) : 1;
    const go = a.by ? smooth(0.3, 1.5, u) : 0;
    r.steer += ((a.by && u > 0.5 ? clamp((r.turning * 6.5) / r.speed, -1, 1) : 0) - r.steer) * (1 - Math.exp(-dt * 5));
    r.spin += (a.by && !this.vehicles.idle(a.by) ? 6 + 160 * go : 0) * dt;
    r.last = { x, z, yaw };
    return (r.d = {
      x, z, yaw, y: was.y + (on.y - this.shape.sink(aboard) - was.y) * k,
      pitch: was.pitch + (on.pitch + trim - was.pitch) * k, roll: was.roll + (on.roll + lean - was.roll) * k,
      steer: r.steer, spin: r.spin, speed: r.speed, throttle: go, least: on.least, aground: false,
    });
  }

  /** How a friend's holds itself, going u m/s: radians bow up, and leaning to the right (as boat.js has it for your own). */
  trim(r, a, u) { return [0.05 * smooth(0.4, 2.2, u) * (1 - smooth(3.5, 7, u)) + 0.022 * smooth(3.5, 7, u), -0.07 * clamp((r.speed * r.turning) / 8.5, -1, 1)]; }

  /** What moves on it. The motor: swung over with the tiller, tipped up when the water's too shallow for it. */
  run(r, d, dt) {
    r.tilt += ((d.least < 0.3 || d.aground ? 1.1 : 0) - r.tilt) * (1 - Math.exp(-dt * 2));
    r.motor.rotation.set(-r.tilt, d.steer * 0.5, 0);           // (steering right swings the tiller left, the propeller's push to port)
    r.prop.rotation.z = d.spin;
  }

  /** How far round someone in seat k can turn to fish (at the helm, not so far round as to have their legs in the motor). */
  most(k) { return k ? Math.PI : 1.9; }

  /** Someone's figure has just got in, or out; and all those in it are where they sit. */
  board() {}
  leave() {}
  crewed() {}

  /** Every frame. night: 0 by day, 1 in the dark. */
  update(camera, dt, exposure, night) {
    for (const id of this.rigs.keys()) if (this.vehicles.all.get(id)?.kind !== this.kind) this.remove(id);
    this.lit += ((night > 0.2 ? 1 : 0) - this.lit) * (1 - Math.exp(-dt * 6));
    const me = this.me();
    for (const a of this.vehicles.all.values()) {
      if (a.kind !== this.kind) continue;
      let r = this.rigs.get(a.id);
      const far = Math.hypot(a.x - camera.position.x, a.z - camera.position.z), fresh = !r;
      if (far > FAR) { if (r) { r.root.visible = false; r.last = null; r.fresh = false; } continue; }
      if (r) for (const m of r.meshes) (m.userData.was ??= new THREE.Matrix4()).copy(m.matrixWorld);
      const d = this.pose(a, dt);
      r = this.rigs.get(a.id);
      r.fresh = false;
      const shown = r.root.visible; r.root.visible = true; r.far = far;
      r.root.position.set(d.x, d.y, d.z); r.root.rotation.set(d.pitch, d.yaw, d.roll);
      this.run(r, d, dt);
      // whoever is in it, as their own hiker; not you
      const want = new Map([a.by, ...a.crew].map((id, k) => [id, k]).filter(([id]) => id && id !== me));
      for (const [id, fig] of r.figs) if (!want.has(id) || fig.parent !== r.root) { if (fig.parent === r.root) r.root.remove(fig); this.leave(fig); r.figs.delete(id); }
      for (const [id, k] of want) {
        const fig = this.seat(id);
        if (!fig) continue;
        if (fig.parent !== r.root) { r.root.add(fig); this.board(fig); }
        const t = this.turn(id), most = this.most(k), to = t === null ? 0 : clamp(Math.atan2(Math.sin(t - d.yaw), Math.cos(t - d.yaw)), -most, most);
        const was = r.figs.has(id) ? r.turned?.get(id) ?? 0 : 0, by = most === Math.PI ? Math.atan2(Math.sin(to - was), Math.cos(to - was)) : to - was, now = was + by * (1 - Math.exp(-dt * 6));
        (r.turned ??= new Map()).set(id, now);
        fig.position.copy(this.seats[k]); fig.rotation.set(0, now, 0);
        r.figs.set(id, fig);
      }
      for (const m of r.of.paint) m.color.set(this.color(a.owner));
      const on = this.vehicles.aboard(a).length ? this.lit : 0;
      for (const m of r.of.lamp ?? []) m.emissiveIntensity = (on * 6) / exposure;
      for (const m of [...(r.of.port ?? []), ...(r.of.star ?? [])]) m.emissiveIntensity = (on * 4) / exposure;
      if (far < WAKE) this.wake(r, d, dt);
      r.root.updateMatrixWorld();
      this.crewed(r, a, d, dt);
      if (fresh || !shown) for (const m of r.meshes) (m.userData.was ??= new THREE.Matrix4()).copy(m.matrixWorld);
    }
  }

  /** Rings on the water behind it while it's under way, and off the bow at speed. */
  wake(r, d, dt) {
    const u = Math.abs(d.speed);
    if (u < 0.6 || d.least < 0) return;
    r.wake -= dt;
    if (r.wake > 0) return;
    r.wake = 0.34 - 0.12 * smooth(2, 8, u);
    const s = Math.sin(d.yaw), c = Math.cos(d.yaw), at = (right, ahead, strong) => ring(d.x + c * right - s * ahead, d.z - s * right - c * ahead, strong);
    at((Math.random() - 0.5) * 0.3, -2.3, 0.5 + 0.9 * smooth(1, 8, u));
    if (u > 3) at((Math.random() < 0.5 ? -1 : 1) * 0.7, 1.2, 0.35 * smooth(3, 9, u));
  }

  /** A see-through one where yours would go, afloat as it would be there: at { x, z, rot }, or null for none; ok: it can go there. */
  ghost(at, ok) {
    const g = (this.shade ??= this.makeGhost());
    g.root.visible = !!at;
    if (!at) return;
    const on = (g.on = floatAt(this.island, at.x, at.z, at.rot, g.on, this.shape));
    g.root.position.set(at.x, Number.isFinite(on.y) ? on.y : this.island.height(at.x, at.z), at.z); g.root.rotation.set(on.pitch, at.rot, on.roll);
    g.material.color.set(ok ? 0x7a6a48 : 0x8a2014); g.material.emissive.copy(g.material.color).multiplyScalar(0.12);
  }

  makeGhost() {
    const material = new THREE.MeshStandardMaterial({ roughness: 1, transparent: true, opacity: 0.4 }), root = new THREE.Group();
    const part = (n) => { const o = this.proto.getObjectByName(n).clone(true); o.traverse((q) => { if (q.isMesh) { q.material = material; q.castShadow = false; } }); return o; };
    root.rotation.order = 'YXZ';
    root.add(...this.ghosts.map(part));
    root.visible = false;
    this.scene.add(root);
    return { root, material };
  }

  /** Those near enough to throw a shadow from a fire. */
  casters() { return [...this.rigs.values()].filter((r) => r.root.visible && r.far < 60).map((r) => r.root); }
}
