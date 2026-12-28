// Draws the scene into its own target: 4x multisampled, with depth, and two images (the picture and
// the plants' motion, see motion.js). The passes after it read from here and work in plain buffers:
// Chrome refuses to draw into a two-image buffer with a shader that writes only one.
import * as THREE from 'three';
import { Pass } from 'three/addons/postprocessing/Pass.js';

export class ScenePass extends Pass {
  constructor(scene, camera, samples = 4) {
    super();
    this.scene = scene; this.camera = camera;
    this.needsSwap = false;
    this.field = 0;             // through binoculars (game/binoculars.js): the round field's radius, next to the height of the view. Only a square round that is drawn: the rest is dark anyway
    this.blank = new THREE.Scene();
    this.target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples, count: 2 });
    this.target.depthTexture = new THREE.DepthTexture(1, 1);
  }

  get color() { return this.target.textures[0]; }
  get motion() { return this.target.textures[1]; }
  get depth() { return this.target.depthTexture; }

  setSize(w, h) { this.target.setSize(w, h); }

  /** Change the multisampling (0, 2 or 4): a new target of the same size. */
  setSamples(samples) {
    const { width, height } = this.target;
    this.target.dispose();
    this.target = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, samples, count: 2 });
    this.target.depthTexture = new THREE.DepthTexture(width, height);
  }

  render(renderer) {
    const t = this.target, r = Math.ceil(this.field * t.height) + 4, part = this.field > 0;
    // Both images are cleared to the one color, and in the motion image an alpha of 1 is a mark (motion.js). The sea is see-through and leaves
    // what's behind it alone, and past the edge of the map there's no bed behind it: left at 1, the far sea was painted as a skerry's rock, and the sky in the inks for animals' coats.
    const alpha = renderer.getClearAlpha();
    renderer.setClearAlpha(0);
    t.scissorTest = false;
    renderer.setRenderTarget(t);
    renderer.clear();
    if (part) {
      if (!this.part) renderer.render(this.blank, this.camera);          // (what was there before mustn't stay round it, and glow into it)
      t.scissor.set(Math.max(Math.floor(t.width / 2) - r, 0), Math.max(Math.floor(t.height / 2) - r, 0), Math.min(2 * r, t.width), Math.min(2 * r, t.height)); t.scissorTest = true;
      renderer.setRenderTarget(t);
    }
    this.part = part;
    renderer.render(this.scene, this.camera);
    renderer.setClearAlpha(alpha);
  }

  dispose() { this.target.dispose(); }
}
