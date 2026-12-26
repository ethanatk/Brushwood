// Canoes as seen: the one made in Blender (blender/canoe.py) afloat as the boats are (boatView.js), with a paddle for each
// seat: lying in the bottom of it while nobody is there; in both hands of whoever is, and going where their hands do; and
// across the gunwales before them while those are full of something else. In your own you see your arms and legs.
//
// It sits so low that its floor is under the water. So it's drawn before the water is, and then its `dry` lid, which can't be
// seen but keeps the water from being drawn over what's beneath it. Whatever is down in there must be drawn before that too.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CANOE, PULL } from '../game/canoe.js';
import { clean } from '../look.js';
import { BoatView } from './boatView.js';
import { carried } from './motion.js';
import { ring } from './ripples.js';

const FIRST = -2, LID = -1;             // when they're drawn
const EYE = [1.13, -0.13];              // m from the soles of your feet to your eyes, sitting: up, and back
const TAKES = 0.35;                     // s for a paddle to be taken up, or laid down
const ARMS = [0.07, -0.2, -0.26];       // m your own back is moved as you paddle, as you see it: toward the paddle, up, and back. Where it is, your upper arm goes right across your eyes
const ARM = /^(upperArm|foreArm|hand|fingers)/, LEG = /^(pelvis|thigh|shin|foot|toes)/;       // the bones of what you see of yourself
const V = (a) => new THREE.Vector3(...a);
const smooth = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
const LOOK = { paint: { roughness: 0.5 }, kit: { roughness: 0.82 }, varnish: { roughness: 0.42 }, metal: { roughness: 0.4, metalness: 0.55 } };
const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), HI = new THREE.Vector3(), LO = new THREE.Vector3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion();

export class CanoeView extends BoatView {
  /** parts: as BoatView's, and mate(id): a friend's { fig, oars, busy } (busy: with a rod or binoculars), or null; own(): your CanoeHands
   *  while you're sitting in one, or null; kit(): a HikerKit, to make your own figure with; compile(root): have its shaders made ready. */
  constructor(scene, vehicles, island, shadowed, parts) {
    super(scene, vehicles, island, shadowed, parts, { kind: 'canoe', shape: CANOE, ghosts: ['hull'] });
    Object.assign(this, { mate: parts.mate, own: parts.own, kit: parts.kit, compile: parts.compile });
    this.onStroke = () => {};           // (id, 'dip' | 'lift', x, y, z, how hard 0..1): a blade has gone in, or come out
    this.fig = null;                    // you
  }

  async load() {
    const [info, gltf] = await Promise.all([fetch('assets/models/canoe.json').then((r) => r.json()), new GLTFLoader().loadAsync('assets/models/canoe.glb')]);
    this.info = info; this.proto = gltf.scene;
    this.seats = info.seats.map(V);
    this.grip = info.paddle.grip[2]; this.tip = info.paddle.tip[2];
  }

  eye(k, out = new THREE.Vector3()) { return out.copy(this.seats[k]).add(this.p.set(0, ...EYE)); }

  make() {
    const root = new THREE.Group(), rig = { root, meshes: [], of: {}, speed: 0, turning: 0, spin: 0, steer: 0, last: null, wake: 0, figs: new Map() };
    root.rotation.order = 'YXZ';
    const part = (n) => { const o = this.proto.getObjectByName(n).clone(true); o.position.set(0, 0, 0); return o; };
    rig.paddles = this.seats.map((_, k) => {
      const at = this.stowed(k), obj = part('paddle');
      obj.position.copy(at.p); obj.quaternion.copy(at.q);
      return { obj, where: 'stowed', t: TAKES, from: at, flat: 1, was: 0 };
    });
    root.add(part('hull'), part('dry'), ...rig.paddles.map((p) => p.obj));
    root.traverse((o) => {
      if (!o.isMesh) return;
      const kind = o.material.name;
      o.renderOrder = FIRST;
      if (kind === 'dry') { o.material = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide }); o.renderOrder = LID; o.castShadow = o.receiveShadow = false; rig.lid = o; return; }
      o.material = new THREE.MeshStandardMaterial({ vertexColors: true, ...LOOK[kind] });
      carried(o.material, o); this.shadowed(o.material);
      o.castShadow = o.receiveShadow = true;
      (rig.of[kind] ??= []).push(o.material);
      rig.meshes.push(o);
    });
    this.scene.add(root);
    return rig;
  }

  remove(id) { this.rigs.get(id).lid.material.dispose(); super.remove(id); }

  /** Where seat k's paddle lies when nobody has it, and when whoever has it has laid it down: { p, q }. */
  stowed(k) { const s = this.info.stowed[k]; return { p: V(s.at), q: new THREE.Quaternion().setFromAxisAngle(THREE.Object3D.DEFAULT_UP, s.turn) }; }
  across(k, side) { return { p: new THREE.Vector3(0.1 * side, this.info.gunwales[0] + 0.03, this.seats[k].z - 0.56), q: new THREE.Quaternion().setFromAxisAngle(THREE.Object3D.DEFAULT_UP, -side * (Math.PI / 2 - 0.08)) }; }

  trim(r, a, u) {
    const lean = (id, k) => { const o = this.oarsOf(id, k); return o ? o.pull * o.side : 0; };
    return [0.006 * smooth(0.5, 3, u), -0.02 * (lean(a.by, 0) + lean(a.crew[0], 1))];
  }
  run() {}
  most() { return 0.7; }                // rad: no room to turn right round

  /** Someone's figure: drawn before the lid while they're in it. */
  board(fig) { fig.traverse((o) => { if (o.isMesh) o.renderOrder = FIRST; }); }
  leave(fig) { fig.traverse((o) => { if (o.isMesh) o.renderOrder = 0; }); }

  oarsOf(id) { return !id ? null : id === this.me() ? this.own()?.oars ?? null : this.mate(id)?.oars ?? null; }

  /** Everyone is sitting where they sit: you too, and the paddles in the hands that have them. */
  crewed(r, a, d, dt) {
    const me = this.me(), own = this.own();
    [a.by, a.crew[0]].forEach((id, k) => {
      const who = !id ? null : id === me ? (own && own.seat === k ? { fig: this.self(r, k, own, dt), oars: own.oars, busy: !own.paddling } : null) : this.mate(id);
      this.paddle(r, k, who, dt);
      if (who?.oars) this.stroke(r, d, r.paddles[k], who.oars, id);
    });
    if (this.fig && !(own && own.on === a)) this.fig.root.visible = false;
  }

  /** Seat k's paddle: where it's to be, and on its way there. who: { fig, oars, busy } of whoever sits there, or null. */
  paddle(r, k, who, dt) {
    const p = r.paddles[k], where = !who ? 'stowed' : who.busy || !who.fig ? 'across' : 'held';
    if (where !== p.where) { p.from = { p: p.obj.position.clone(), q: p.obj.quaternion.clone() }; p.where = where; p.t = 0; }
    p.t += dt;
    const o = who?.oars;
    let to;
    if (where === 'held') {
      const side = o?.side ?? 1, inv = M.copy(r.root.matrixWorld).invert();
      who.fig.root.updateMatrixWorld(true);
      // along the line from the upper hand to the lower; the blade square to the way it goes in the water, and flat as it's swung forward
      const hi = who.fig.gripAt(HI, -1).applyMatrix4(inv), lo = who.fig.gripAt(LO, 1).applyMatrix4(inv);
      // (their hands change places as it's taken across to the other side)
      p.cross = (p.cross ?? side) + (side - (p.cross ?? side)) * (1 - Math.exp(-dt * 9));
      const right = p.cross > 0, top = right ? hi : lo, low = right ? lo : hi;
      Z.copy(top).sub(low).normalize();
      const phase = o?.dir > 0 ? o.phase : ((PULL - (o?.phase ?? 0)) + 1) % 1, flat = o?.dir && (phase < PULL + 0.05 || phase > 0.9) ? 0 : 1;
      p.flat += (flat - p.flat) * (1 - Math.exp(-dt * 14));
      Y.set(0, Math.sin((p.flat * Math.PI) / 2), Math.cos((p.flat * Math.PI) / 2)); Y.addScaledVector(Z, -Y.dot(Z)).normalize();
      X.crossVectors(Y, Z);
      to = { p: top.clone().addScaledVector(Z, -this.grip + 0.02), q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z)) };
    } else { to = where === 'across' ? this.across(k, o?.side ?? 1) : this.stowed(k); p.flat = 1; }
    const w = smooth(0, TAKES, p.t);
    p.obj.position.copy(p.from.p).lerp(to.p, w); p.obj.quaternion.copy(p.from.q).slerp(to.q, w);
    p.obj.updateMatrixWorld(true);
  }

  /** The blade going in, and coming out: rings on the water, and whatever listens. */
  stroke(r, d, p, o, id) {
    const was = p.was, now = o.dir ? o.phase : 0;
    p.was = now;
    if (r.far > 140 || d.least < -0.05 || !o.dir) return;
    const past = (at) => was < at && now >= at && now - was < 0.5, dip = past(0.05), lift = past(PULL);
    if (!dip && !lift) return;
    const at = X.set(0, 0, this.tip * 0.62).applyMatrix4(p.obj.matrixWorld), hard = o.easy ? 0.35 : 1;
    ring(at.x, at.z, (dip ? 0.3 : 0.42) * (0.45 + 0.55 * hard));
    this.onStroke(id, dip ? 'dip' : 'lift', at.x, d.y, at.z, hard);
  }

  /** Hardly a wake at all: what its two ends make of the water. */
  wake(r, d, dt) {
    const u = Math.abs(d.speed);
    if (u < 0.5 || d.least < -0.05) return;
    r.wake -= dt;
    if (r.wake > 0) return;
    r.wake = 0.5 - 0.2 * smooth(1, 3.5, u);
    const s = Math.sin(d.yaw), c = Math.cos(d.yaw), end = Math.sign(d.speed), k = (r.end = -(r.end ?? 1));
    ring(d.x - s * k * end * 2.25, d.z - c * k * end * 2.25, (k > 0 ? 0.2 : 0.3) * smooth(0.3, 3, u) + 0.05);
  }

  // ------------------------------------------------------------ yourself
  /** You look like this now. */
  async wear(look) {
    look = clean(look);
    if (this.fig && this.fig.body === look.body) { this.fig.setLook(look); this.hatless(this.fig); return; }
    const ask = (this.asked = {}), fig = await this.kit().figure(look);
    if (this.asked !== ask) { fig.dispose(); return; }
    if (this.fig) { for (const m of this.fig.meshes) m.material.dispose(); this.fig.dispose(); }
    this.fig = fig;
    for (const m of fig.meshes) this.limbs(m);
    this.hatless(fig);
    this.scene.add(fig.root);
    await this.compile(fig.root);
    fig.root.visible = false;
  }

  hatless(fig) { for (const m of fig.meshes) m.visible = !m.name.startsWith('hat_'); }

  /** A mesh with nothing but the arms and the legs: your eyes are where its head would be, looking down into its collar. What's
   *  left open where they're cut off is closed, or you'd look into empty sleeves. */
  limbs(mesh) {
    const g = mesh.geometry, I = g.index, J = g.attributes.skinIndex, W = g.attributes.skinWeight, P = g.attributes.position, keep = [];
    const part = mesh.skeleton.bones.map((b) => (ARM.test(b.name) ? 1 : LEG.test(b.name) ? 2 : 0));
    const on = (i) => { const s = [0, 0, 0]; for (let q = 0; q < 4; q++) s[part[J.getComponent(i, q)]] += W.getComponent(i, q); return s[1] > 0.12 || s[2] > 0.6; };
    const at = (i) => `${P.getX(i).toFixed(4)},${P.getY(i).toFixed(4)},${P.getZ(i).toFixed(4)}`;       // (one corner can be several vertices, of different colors)
    const edges = new Map(), all = new Set();
    for (let t = 0; t < I.count; t += 3) {
      const v = [I.getX(t), I.getX(t + 1), I.getX(t + 2)], kept = v.every(on);
      if (kept) keep.push(...v);
      for (let q = 0; q < 3; q++) { const a = v[q], b = v[(q + 1) % 3], k = `${at(a)}|${at(b)}`; if (kept) edges.set(k, [a, b]); else all.add(k); }
    }
    const next = new Map();         // the cut: from each corner on its rim to the one after it
    for (const [k, [a, b]] of edges) { const [p, q] = k.split('|'); if (!edges.has(`${q}|${p}`) && all.has(`${q}|${p}`)) next.set(p, [a, q]); }
    while (next.size) {
      const rim = [];
      for (let p = next.keys().next().value; next.has(p);) { const [a, q] = next.get(p); next.delete(p); rim.push(a); p = q; }
      for (let q = 1; q < rim.length - 1; q++) keep.push(rim[0], rim[q + 1], rim[q]);
    }
    g.setIndex(keep);
    const m = (mesh.material = mesh.material.clone());
    mesh.renderOrder = FIRST; mesh.castShadow = false;
    carried(m, mesh); this.shadowed(m);
  }

  /** Your own figure, sitting in seat k of r. */
  self(r, k, own, dt) {
    const f = this.fig;
    if (!f) return null;
    f.root.visible = own.paddling;                // (the rod and the binoculars come with arms of their own)
    for (const m of f.meshes) (m.userData.was ??= new THREE.Matrix4()).copy(m.matrixWorld);
    f.oar = own.oars;
    const back = (f.back ??= f.root.getObjectByName('spine')), at = (f.backAt ??= back.position.clone());
    back.position.copy(at);
    f.update(dt, 0, 'canoe');
    f.root.quaternion.copy(r.root.quaternion);
    f.root.position.copy(this.seats[k]).applyMatrix4(r.root.matrixWorld);
    f.root.updateMatrixWorld(true);
    const w = f.w.paddle, l = f.w.paddleL;
    if (w + l > 0.001) {
      X.set(ARMS[0] * (w - l), ARMS[1] * (w + l), ARMS[2] * (w + l)).applyQuaternion(f.root.quaternion).applyQuaternion(back.parent.getWorldQuaternion(Q).invert());
      back.position.copy(at).add(X); f.root.updateMatrixWorld(true);
    }
    return f;
  }
}
