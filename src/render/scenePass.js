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
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(this.scene, this.camera);
  }

  dispose() { this.target.dispose(); }
}
