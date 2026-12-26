// The arms you see of your own when you hold something (the axe, the fishing rod, the binoculars, a helping of fish): hands sculpted
// round it (blender/arms.py), in your hiker's skin and jacket. They bend at the wrist, their sleeves running back to your elbows
// however it's held.
import * as THREE from 'three';
import { inks } from '../look.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const BEND = [-0.022, 0.034];           // m along the arm from the wrist: where it begins to turn with the arm, and where it has turned in full
/** A skin as it's painted this near: the deepest are a little lighter and warmer than they are, or the sky's blue on their shaded side turns them to the
 *  plum of the painted shadows (paint.js), and your own hand looks bruised. All but the two deepest are as good as untouched. */
function near(c) {
  const k = Math.hypot(c.r, 0.15) / c.r;
  c.r *= k; c.g *= k ** 0.8; c.b *= k ** -0.4;
  return c;
}
const smooth = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };

export class Sleeves {
  /** mesh: a hand and its sleeve (or more of them). arms: for each, as modeled, where its `wrist` is and which way the arm runs `back` from it;
   *  and the `elbow` it should run to. */
  constructor(mesh, arms) {
    const A = mesh.geometry.attributes, P = A.position, N = A.normal, p = V(0, 0, 0);
    this.ink = A.color;
    this.made = { detail: A.color.clone(), of: A._tinta, base: A._base };      // of: how much of the jacket's color is in each point, and of the skin's
    // the points of each sleeve, to be turned toward the elbow: [index, how far along it, the rest of the way from its axis, its normal,
    // how much of the turn it takes]
    this.arms = arms.map((a) => {
      const own = [];
      for (let i = 0; i < P.count; i++) {
        const along = p.fromBufferAttribute(P, i).sub(a.wrist).dot(a.back), off = p.clone().addScaledVector(a.back, -along);
        if (along > BEND[0] && (off.length() < 0.065 || along > BEND[1])) own.push([i, along, off, V(0, 0, 0).fromBufferAttribute(N, i), smooth(...BEND, along)]);
      }
      return { ...a, own, P, N };
    });
  }

  /** Color the arms as your hiker's are (look.js): your skin, and your jacket on the sleeves. */
  wear(look) {
    const hex = inks(look), S = near(new THREE.Color(hex.skin)), J = new THREE.Color(hex.jacket), { detail: d, of, base: b } = this.made;
    for (let i = 0; i < this.ink.count; i++) {
      const j = of.getX(i), s = of.getY(i);
      this.ink.setXYZ(i, d.getX(i) * (j * J.r + s * S.r) + b.getX(i), d.getY(i) * (j * J.g + s * S.g) + b.getY(i), d.getZ(i) * (j * J.b + s * S.b) + b.getZ(i));
    }
    this.ink.needsUpdate = true;
  }

  /** Run the sleeves back to the elbows, with the thing held at `position`, turned by `quaternion`, as seen from the eyes. */
  reach(position, quaternion) {
    const inv = quaternion.clone().invert(), q = new THREE.Quaternion(), part = new THREE.Quaternion(), v = V(0, 0, 0), w = V(0, 0, 0);
    for (const { wrist, back, elbow, own, P, N } of this.arms) {
      const way = elbow.clone().sub(position).applyQuaternion(inv).sub(wrist), far = way.length();
      q.setFromUnitVectors(back, way.normalize());
      for (const [i, along, off, n, k] of own) {
        const long = along > 0.3 ? Math.max(along, far) : along;
        const by = k < 1 ? part.identity().slerp(q, k) : q;
        v.copy(off).applyQuaternion(by).add(wrist).add(k < 1 ? w.copy(back).applyQuaternion(by).multiplyScalar(long) : w.copy(way).multiplyScalar(long)); P.setXYZ(i, v.x, v.y, v.z);
        v.copy(n).applyQuaternion(by); N.setXYZ(i, v.x, v.y, v.z);
      }
      P.needsUpdate = N.needsUpdate = true;
    }
  }
}
