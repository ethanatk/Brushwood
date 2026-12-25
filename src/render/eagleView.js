// The eagles as seen (birdView.js has what they share with the other birds). Here: the fish is in its feet, and gets shorter as it's eaten; and near a
// strike it goes by the sea as it stands just there.
import * as THREE from 'three';
import { ACT, K, SNATCH, SOLE, stands } from '../game/eagles.js';
import { fishingModels } from './fishingView.js';
import { carried } from './motion.js';
import { BirdView } from './birdView.js';

const BARE = new Set(['horn', 'skin']); // its yellow bill and feet: not drawn in the inks for an animal's coat, which would turn them tan
const FISH = 0.42;                      // m long
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const B = {
  file: 'eagle', K, FAR: 780, NEAR: 27, REACH: 1.35, LOOKS: 38, TILT: 0, coat: (name) => !BARE.has(name),
  ROUGH: { plume: 0.86, horn: 0.36, skin: 0.62, eyes: 0.08, claw: 0.36 }, EASE: { takeoff: 16, land: 7, strike: 7, flap: 8, soar: 5 }, FROM: { takeoff: 0.25, strike: 0.83 },
};

export class EagleView extends BirdView {
  constructor(...a) { super(B, ...a); }
  async load() { this.fish = (await fishingModels()).geo.dolly; await super.load(); }
  furnish(r) { r.fish = this.catch(r); r.extra.push(r.fish); }

  /** The fish it has: eaten from the head, so that far of it is drawn no further than the cut. */
  catch(r) {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }), m = new THREE.Mesh(this.fish, mat);
    r.cut = { value: -1 };
    carried(mat, m);
    const moves = mat.onBeforeCompile;
    mat.onBeforeCompile = (s) => {
      moves(s);
      s.uniforms.uCut = r.cut;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uCut;').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.z = max(transformed.z, uCut);');
    };
    mat.customProgramCacheKey = () => 'catch';
    this.shadowed(mat);
    m.receiveShadow = m.castShadow = true; m.frustumCulled = false; m.visible = false; m.scale.setScalar(FISH); m.userData.was = new THREE.Matrix4();
    this.scene.add(m);
    return m;
  }

  during(r, d, before) {
    if (r.act !== ACT.strike || before >= SNATCH || r.since < SNATCH) return;    // its feet go in
    const p = r.root.position, y = p.y - SOLE, fx = -Math.sin(d.yaw), fz = -Math.cos(d.yaw);
    this.splash(p.x + fx * 0.1, y, p.z + fz * 0.1, 1, fx, fz);
    this.onSplash(p.x, y, p.z);
  }
  afloat(d) { return d.act === ACT.strike ? clamp(1.3 - Math.abs(d.since - SNATCH) / 0.6, 0, 1) : 0; }

  /** What it has in its feet. */
  carry(r, d, dt, far) {
    const f = r.fish;
    f.visible = d.fish > 0 && far < 320;
    if (!f.visible) return;
    const a = r.bones.footR.getWorldPosition(this.v), b = r.bones.footL.getWorldPosition(this.w), sits = stands(d.act);
    f.position.addVectors(a, b).multiplyScalar(0.5); f.position.y -= 0.035;
    f.rotation.set(sits ? 0 : d.pitch, d.yaw + (sits ? 0.5 : 0), sits ? 0 : d.bank, 'YXZ');
    r.cut.value = d.fish >= 1 ? -1 : -0.5 + 0.92 * (1 - d.fish);
    f.updateMatrixWorld();
  }
}
