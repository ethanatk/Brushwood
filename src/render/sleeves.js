// The arms you see of your own when you hold something (the axe, the fishing rod): fists modeled round it, in your hiker's
// skin and jacket, their sleeves run back from the wrists to your shoulders however it's held.
import * as THREE from 'three';
import { inks } from '../look.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
/** What each point of the arms is, by the red it was modeled with (SKIN, CUFF and SLEEVE in blender/snags.py): the color of a look that goes
 *  on it, and how much of it. */
const partOf = (red) => (red > 0.4 ? ['skin', 1] : red > 0.24 ? ['jacket', 1] : ['jacket', 0.7]);

export class Sleeves {
  /** mesh: the fists and sleeves. arms: for each, as modeled, where its `wrist` is and which way the arm runs `back` from it; and the
   *  `shoulder` it should run to. */
  constructor(mesh, arms) {
    const P = mesh.geometry.attributes.position, N = mesh.geometry.attributes.normal, p = V(0, 0, 0);
    this.ink = mesh.geometry.attributes.color;
    this.parts = Array.from({ length: this.ink.count }, (_, i) => partOf(this.ink.getX(i)));
    // the points of each sleeve, to be turned toward the shoulder: [index, how far along it, the rest of the way from its axis, its normal]
    this.arms = arms.map((a) => {
      const own = [];
      for (let i = 0; i < P.count; i++) {
        const along = p.fromBufferAttribute(P, i).sub(a.wrist).dot(a.back), off = p.clone().addScaledVector(a.back, -along);
        if (along > 0.04 && off.length() < 0.065) own.push([i, along, off, V(0, 0, 0).fromBufferAttribute(N, i)]);
      }
      return { ...a, own, P, N };
    });
  }

  /** Color the arms as your hiker's are (look.js): your skin, and your jacket on the sleeves. */
  wear(look) {
    const hex = inks(look), of = { skin: new THREE.Color(hex.skin), jacket: new THREE.Color(hex.jacket) };
    this.parts.forEach(([what, k], i) => { const c = of[what]; this.ink.setXYZ(i, c.r * k, c.g * k, c.b * k); });
    this.ink.needsUpdate = true;
  }

  /** Run the sleeves back to the shoulders, with the thing held at `position`, turned by `quaternion`, as seen from the eyes. */
  reach(position, quaternion) {
    const inv = quaternion.clone().invert(), q = new THREE.Quaternion(), v = V(0, 0, 0);
    for (const { wrist, back, shoulder, own, P, N } of this.arms) {
      const way = shoulder.clone().sub(position).applyQuaternion(inv).sub(wrist), far = way.length();
      q.setFromUnitVectors(back, way.normalize());
      for (const [i, along, off, n] of own) {
        v.copy(off).applyQuaternion(q).add(wrist).addScaledVector(way, along > 0.3 ? Math.max(along, far) : along); P.setXYZ(i, v.x, v.y, v.z);
        v.copy(n).applyQuaternion(q); N.setXYZ(i, v.x, v.y, v.z);
      }
      P.needsUpdate = N.needsUpdate = true;
    }
  }
}
