// The player's axe: which dead tree they're facing, the swing, and the axe as they see it in their hands.
// Everyone carries one; it takes no room in the pack. E swings (hold to keep going). The stroke reaches
// the tree partway through the swing, and that is when the host is asked (felling.js).
import * as THREE from 'three';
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
const HEAD = 0.49;              // m from the hand to the head
const ease = (t) => t * t * (3 - 2 * t);

export class Axe {
  constructor({ camera, controls, felling, view }) {
    Object.assign(this, { camera, controls, felling, view });
    this.target = null;         // the dead tree being faced
    this.t = SWING;             // s into the swing
    this.out = 0;               // 0 put away .. 1 in hand
    this.hold = 0;              // s to keep it in hand
    this.model = null;
    this.look = new THREE.Vector3();
  }

  /** model: the axe and the hands on it. */
  give(model) { this.model = model; this.model.visible = false; this.camera.add(model); }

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
    this.t = 0; this.aim = this.target; this.landed = false;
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

  update(dt) {
    if (this.t < SWING) {
      this.t += dt; this.hold = 1.2;
      if (!this.landed && this.t >= LANDS) {
        this.landed = true;
        const c = this.camera.position, t = this.aim;
        if (this.felling.find(t.id) && Math.hypot(t.x - c.x, t.z - c.z) < REACH + 1) { this.felling.chop(t.id, c.x, c.z); this.controls.nudge(-0.012, 0.006); }
      }
    }
    if (this.target) this.hold = Math.max(this.hold, 0.25);
    this.hold = Math.max(0, this.hold - dt);
    this.out += ((this.hold > 0 ? 1 : 0) - this.out) * (1 - Math.exp(-dt * 9));
    const m = this.model;
    if (!m) return;
    m.visible = this.out > 0.02;
    if (!m.visible) return;
    const [p, q] = POSE.ready, s = this.t;
    if (s < SWING) this.aimHit(this.aim);
    m.position.copy(p); m.quaternion.copy(q);
    const to = (k, w) => { m.position.lerp(POSE[k][0], w); m.quaternion.slerp(POSE[k][1], w); };
    if (s < 0.2) to('back', ease(s / 0.2));
    else if (s < LANDS) { to('back', 1); to('hit', ((s - 0.2) / (LANDS - 0.2)) ** 2); }
    else if (s < 0.46) to('hit', 1);                        // bites, and sticks a moment
    else if (s < SWING) to('hit', 1 - ease((s - 0.46) / (SWING - 0.46)));
    to('away', 1 - ease(Math.min(this.out, 1)));
  }
}
