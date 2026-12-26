// The player's axe: which dead tree they're facing, the swing, and the axe as they see it in their hands.
// Everyone carries one; it takes no room in the pack. E swings (hold to keep going). The stroke reaches
// the tree partway through the swing, and that is when the host is asked (felling.js). Its blunt back also
// drives tent pegs, kneeling (tentHands.js): hammer().
import * as THREE from 'three';
import { Sleeves } from '../render/sleeves.js';
import { CUT, SNAGS } from '../world/trees.js';
import { meter } from '../ui/ui.js';

const REACH = 1.75;             // m from your middle to the bark
const WIDE = 0.2;               // radians: how far to the side of the trunk you may look
const SWING = 0.78, LANDS = 0.36;       // s: a whole swing, and when the edge arrives

const V = (x, y, z) => new THREE.Vector3(x, y, z);
/** Where the hand is before the camera (x right, y up, -z ahead), which way the handle points from it, and which way the edge faces. */
function pose(hand, handle, edge) {
  const y = V(...handle).normalize(), z = V(...edge).negate();
  z.addScaledVector(y, -z.dot(y)).normalize();
  return [V(...hand), new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z))];
}
const HIT = [-0.42, 0.08, -0.9];
const POSE = {
  away: pose([0.34, -0.95, -0.5], [0.1, 0.8, -0.5], [-0.5, 0, -0.8]),
  ready: pose([0.25, -0.4, -0.62], [0.06, 0.95, -0.22], [-0.6, 0, -0.8]),
  back: pose([0.36, -0.2, -0.56], [0.72, 0.66, 0.05], [-0.45, 0.2, -0.9]),
  hit: pose([0.24, -0.43, -0.62], HIT, [-0.9, -0.3, 0.2]),         // the hand moves so that the edge meets the cut
};
/** Driving a peg: how far the handle is tipped up from level, and how far the hand is (m up, m back) from where it is as the blow lands. */
const DRIVE = { poised: [0.75, 0.10, 0.03], raised: [1.65, 0.34, 0.06], tap: [-0.06, 0, 0] };
for (const k in DRIVE) POSE[k] = [V(0, 0, 0), new THREE.Quaternion()];
/** Your hands as modeled (blender/arms.py prints these): where each wrist is, and which way the arm runs back from it. `grip`: the middle of the
 *  handle where it holds on. `elbow`: where the arm runs to, before the camera: chopping, and driving a peg. There the axe is the other way
 *  round, so the hands are half a turn round the handle, or the wrists would have to bend double. */
const ARMS = {
  handR: { wrist: V(0.0563, 0.1039, 0.0446), back: V(0.4547, -0.7068, 0.5420), grip: V(0, 0.13, -0.0217), elbow: [V(0.6, -0.7, -0.35), V(0.35, -0.7, -0.35)] },
  handL: { wrist: V(-0.0311, -0.1122, 0.0795), back: V(-0.2419, -0.7068, 0.6648), grip: V(0, -0.085, -0.0096), elbow: [V(0.1, -0.7, 0.1), V(-0.2, -0.8, -0.05)] },
};
const HEAD = 0.49;              // m from the hand to the head
const UP = V(0, 1, 0), _p = V(0, 0, 0), _q = new THREE.Quaternion(), _r = new THREE.Quaternion();
const ease = (t) => t * t * (3 - 2 * t);

export class Axe {
  constructor({ camera, controls, felling, view }) {
    Object.assign(this, { camera, controls, felling, view });
    this.target = null;         // the dead tree being faced
    this.t = SWING;             // s into the swing
    this.out = 0;               // 0 put away .. 1 in hand
    this.hold = 0;              // s to keep it in hand
    this.round = 0;             // how far round the handle the hands are: 0 to chop .. 1 to drive a peg
    this.model = null;
    this.look = new THREE.Vector3();
  }

  /** model: the axe and the hands on it. */
  give(model) {
    this.model = model; model.visible = false; this.camera.add(model);
    this.hands = Object.entries(ARMS).map(([name, a]) => {
      const mesh = model.getObjectByName(name), arm = { wrist: a.wrist, back: a.back, elbow: V(0, 0, 0) };
      return { ...a, mesh, sleeves: new Sleeves(mesh, [arm]), at: arm.elbow };
    });
  }

  /** Color the arms as your hiker's are. */
  wear(look) { for (const h of this.hands) h.sleeves.wear(look); }

  /** The dead tree in front of the player, within reach: { tree, off } (off: radians from the middle of the view), or null. */
  find(look) {
    const c = this.camera.position, feet = c.y - this.controls.eye;
    let best = null;
    for (const t of this.view.near) {
      const d = Math.hypot(t.x - c.x, t.z - c.z), r = SNAGS[t.look].radius * t.scale;
      if (d > REACH + r || Math.abs(t.y - feet) > 1.2 || this.felling.down.has(t.id)) continue;
      const side = Math.abs(Math.atan2(look.x * (t.z - c.z) - look.z * (t.x - c.x), look.x * (t.x - c.x) + look.z * (t.z - c.z)));
      // up or down from the part of the trunk you could strike
      const pitch = Math.asin(look.y), lo = Math.atan2(t.y + 0.35 - c.y, d), hi = 0.7;
      const off = Math.hypot(Math.max(0, side - WIDE), Math.max(0, lo - pitch, pitch - hi));
      if (off < 0.35 && (!best || off < best.off)) best = { tree: t, off };
    }
    return best;
  }

  /** E at a dead tree. */
  swing() {
    if (this.t < SWING || !this.target) return;
    this.t = 0; this.aim = this.target; this.peg = null; this.landed = false;
  }

  /** Strike down on a peg whose head is at `at`, in the world; strike() when the blow lands. */
  hammer(at, strike) {
    if (this.t < SWING) return;
    this.t = 0; this.aim = null; this.peg = { at, strike }; this.landed = false;
  }

  says(t) {
    const n = this.felling.cuts.get(t.id)?.n ?? 0, most = SNAGS[t.look].chops;
    return { k: 'E', text: n ? 'Keep chopping' : 'Chop down the dead tree', more: n ? meter({ label: 'Cut', value: n, max: most }) : undefined };
  }

  /** How high the prompt goes: over the cut. */
  high(t) { return t.y + CUT * t.scale + 0.5; }

  /** Bring the striking pose onto the cut, as it is seen just now. */
  aimHit(t) {
    const c = this.camera.position, d = Math.hypot(t.x - c.x, t.z - c.z) || 1, r = SNAGS[t.look].radius * t.scale;
    const at = this.look.set(t.x + ((c.x - t.x) / d) * r, t.y + CUT * t.scale, t.z + ((c.z - t.z) / d) * r);
    this.camera.worldToLocal(at);
    if (at.z > -0.2) return;                                // it's behind us: strike straight ahead
    at.normalize().multiplyScalar(0.98);
    at.x = Math.min(Math.max(at.x, -0.35), 0.35); at.y = Math.min(Math.max(at.y, -0.5), 0.25);
    POSE.hit[0].copy(at).addScaledVector(V(...HIT).normalize(), -HEAD);
    POSE.hit[0].x += 0.06;                                  // the edge, not the eye, is what touches
  }

  /** The same, onto a peg: the handle level and the blunt back of the head straight down on it, whichever way we're looking.
   *  One too far off is struck nearer, along the way to it. */
  aimTap(at) {
    const c = this.camera.position, inv = this.camera.quaternion.clone().invert(), up = V(0, 1, 0);
    const head = this.look.copy(at).sub(c); head.multiplyScalar(Math.min(1, 1.55 / head.length())).add(c); head.y += 0.05;
    const fore = V(head.x - c.x, 0, head.z - c.z).normalize(), side = V(-fore.z, 0, fore.x);
    fore.addScaledVector(side, -0.35).normalize();          // from the right hand
    const hand = head.addScaledVector(fore, -HEAD);
    for (const k in DRIVE) {
      const [tip, lift, pull] = DRIVE[k], co = Math.cos(tip), si = Math.sin(tip);
      const y = fore.clone().multiplyScalar(co).addScaledVector(up, si), z = fore.clone().multiplyScalar(si).addScaledVector(up, -co);
      POSE[k][0].copy(hand).addScaledVector(up, lift).addScaledVector(fore, -pull).sub(c).applyQuaternion(inv);
      POSE[k][1].setFromRotationMatrix(new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z)).premultiply(inv);
    }
  }

  /** The hands where they go on the handle, and the arms run back from them. */
  grasp(dt) {
    const m = this.model;
    this.round += ((this.peg ? 1 : 0) - this.round) * (this.out < 0.3 ? 1 : 1 - Math.exp(-dt * 14));
    const turn = _q.setFromAxisAngle(UP, Math.PI * this.round);
    for (const { mesh, sleeves, grip, elbow, at } of this.hands) {
      mesh.quaternion.copy(turn);
      mesh.position.copy(grip).applyQuaternion(turn).negate().add(grip);
      at.lerpVectors(...elbow, this.round);
      sleeves.reach(_p.copy(mesh.position).applyQuaternion(m.quaternion).add(m.position), _r.copy(m.quaternion).multiply(turn));
    }
  }

  update(dt) {
    this.controls.kneel = this.peg !== null && this.hold > 0.35;
    if (this.t < SWING) {
      this.t += dt * (this.peg ? 1.25 : 1); this.hold = 1.2;
      if (!this.landed && this.t >= LANDS) {
        this.landed = true;
        if (this.peg) { this.peg.strike(); this.controls.nudge(-0.01); }
        const c = this.camera.position, t = this.aim;
        if (t && this.felling.find(t.id) && Math.hypot(t.x - c.x, t.z - c.z) < REACH + 1) { this.felling.chop(t.id, c.x, c.z); this.controls.nudge(-0.012, 0.006); }
      }
    }
    if (this.target) this.hold = Math.max(this.hold, 0.25);
    this.hold = Math.max(0, this.hold - dt);
    this.out += ((this.hold > 0 ? 1 : 0) - this.out) * (1 - Math.exp(-dt * 9));
    const m = this.model;
    if (!m) return;
    m.visible = this.out > 0.02;
    if (!m.visible) return;
    if (this.target && this.t >= SWING) this.peg = null;
    if (this.peg) this.aimTap(this.peg.at);
    const [p, q] = this.peg ? POSE.poised : POSE.ready, s = this.t;
    const back = this.peg ? 'raised' : 'back', hit = this.peg ? 'tap' : 'hit';
    if (s < SWING && !this.peg) this.aimHit(this.aim);
    m.position.copy(p); m.quaternion.copy(q);
    const to = (k, w) => { m.position.lerp(POSE[k][0], w); m.quaternion.slerp(POSE[k][1], w); };
    if (s < 0.2) to(back, ease(s / 0.2));
    else if (s < LANDS) { to(back, 1); to(hit, ((s - 0.2) / (LANDS - 0.2)) ** 2); }
    else if (s < 0.46) to(hit, 1);                        // bites, and sticks a moment
    else if (s < SWING) to(hit, 1 - ease((s - 0.46) / (SWING - 0.46)));
    to('away', 1 - ease(Math.min(this.out, 1)));
    this.grasp(dt);
  }
}
