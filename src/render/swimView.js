// What swimming looks like: your own arms as you swim, and what everyone's hands and feet do to the water: rings
// and froth on it (ripples.js), and drops thrown up. Your arms are drawn the same way climbing, on the rock ahead.
//
// Your arms are your own hiker's, in the jacket you chose, moving as everyone else sees them move: the same figure, of
// which only the arms are drawn. The water would hide them the moment they went under, so they're drawn after it, and
// take on its color themselves by how deep they are.
import * as THREE from 'three';
import { atmos } from './atmosphere.js';
import { MOTION_NONE, MOTION_OUT, carried } from './motion.js';
import { ring, updateRings } from './ripples.js';
import { SINK, waterAt } from '../game/swim.js';
import { caveUniforms } from './caveDark.js';
import { WALL, facing, hang } from '../game/climb.js';
import { clean } from '../look.js';
import { modeName, Net } from '../net/net.js';

const NEAR = 60;                // m: nobody further off stirs the water
const DROPS = 220;              // drops in the air at once
const ARMS = /^(foreArm|hand|fingers|upperArm)[LR]$/;
const REACH = 0.20, LIFT = 0.015;               // m your own arms are drawn ahead of where they are, and higher: your eyes are held above a swimmer's, and would miss them
const REACH_CRAWL = 0.13;                       // less at a crawl, where they swing past your face
const FADE = [0.46, 0.64], FADE_CLIMB = [0.36, 0.48];      // m from your eyes over which your arms fade out, nearer (the shoulders): swimming, climbing

/** Drops of water, thrown up and falling back. */
class Spray {
  constructor(scene) {
    this.p = new Float32Array(DROPS * 3); this.a = new Float32Array(DROPS); this.v = new Float32Array(DROPS * 3); this.floor = new Float32Array(DROPS); this.next = 0; this.live = 0;
    const g = (this.g = new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setAttribute('aA', new THREE.BufferAttribute(this.a, 1));
    const m = new THREE.ShaderMaterial({
      uniforms: { uAmbient: atmos.uAmbient, uSunColor: atmos.uSunColor, uTall: { value: 800 }, uEyeDay: caveUniforms.uEyeDay }, transparent: true, depthWrite: false,
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        attribute float aA; uniform float uTall; varying float vA;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = aA > 0.0 ? clamp((0.010 + 0.014 * fract(aA * 57.0)) * uTall / max(-mv.z, 0.2), 1.0, 14.0) : 0.0;
          vA = min(aA * 3.0, 1.0);
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_fragment>
        ${MOTION_OUT}
        uniform vec3 uAmbient, uSunColor; uniform float uEyeDay; varying float vA;
        void main() {
          #include <logdepthbuf_fragment>
          vec2 c = gl_PointCoord - 0.5;
          if (vA <= 0.0 || dot(c, c) > 0.25) discard;
          gl_FragColor = vec4((uAmbient * 0.6 + uSunColor * 0.32) * max(uEyeDay, 0.05) * vec3(0.86, 0.93, 0.96), 0.75 * vA);
          ${MOTION_NONE}
        }`,
    });
    this.mesh = new THREE.Points(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 2.6; this.mesh.visible = false;
    scene.add(this.mesh);
  }

  /** n drops up from (x, y, z), going up to `up` m/s, and along with (vx, vz). */
  throw(x, y, z, n, up, vx = 0, vz = 0) {
    for (let i = 0; i < n; i++) {
      const k = (this.next = (this.next + 1) % DROPS), a = Math.random() * 6.283, out = up * (0.15 + 0.4 * Math.random());
      this.p.set([x + Math.cos(a) * 0.06, y, z + Math.sin(a) * 0.06], k * 3);
      this.v.set([vx + Math.cos(a) * out, up * (0.45 + 0.55 * Math.random()), vz + Math.sin(a) * out], k * 3);
      this.a[k] = 0.35 + 0.65 * Math.random(); this.floor[k] = y - 0.02;
    }
    this.live = 2;
  }

  update(dt, tall) {
    this.live = Math.max(this.live - dt, 0);
    this.mesh.visible = this.live > 0;
    if (!this.live) return;
    this.mesh.material.uniforms.uTall.value = tall;
    for (let k = 0; k < DROPS; k++) {
      if (this.a[k] <= 0) continue;
      this.v[k * 3 + 1] -= 9.8 * dt;
      for (let q = 0; q < 3; q++) this.p[k * 3 + q] += this.v[k * 3 + q] * dt;
      if (this.p[k * 3 + 1] < this.floor[k]) this.a[k] = 0;
    }
    this.g.attributes.position.needsUpdate = this.g.attributes.aA.needsUpdate = true;
  }
}

export class SwimView {
  constructor({ scene, camera, controls, island, avatars, shadowed, compile, ui }) {
    Object.assign(this, { scene, camera, controls, island, avatars, shadowed, compile, ui });
    this.spray = new Spray(scene);
    this.stirs = new Map();             // who → where their hands were, and what they're about to do to the water
    this.fig = null; this.out = 0;      // your own; 0 out of sight .. 1 swimming
    this.v = new THREE.Vector3(); this.w = {};
    this.onStir = () => {};             // (who, 'hand' | 'sweep' | 'tread', x, y, z, how hard 0..1): a swimmer stirs the water
    this.uniforms = { uTop: { value: 0 }, uTint: { value: new THREE.Color() }, uFade: { value: new THREE.Vector2(...FADE) } };
    controls.swim.onFell = (v) => this.fell(v);
    controls.swim.onSplash = (v) => {
      const p = camera.position, y = controls.swim.at.level;
      const fx = -Math.sin(controls.yaw), fz = -Math.cos(controls.yaw);
      for (let i = 0; i < 6; i++) ring(p.x + fx * 0.35 + (Math.random() - 0.5) * 1.3, p.z + fz * 0.35 + (Math.random() - 0.5) * 1.3, Math.min(0.4 + v * 0.11, 1.15));
      this.spray.throw(p.x, y, p.z, Math.min(Math.round(v * 16), 90), Math.min(1.2 + v * 0.45, 4));
    };
  }

  /** The river has knocked you down. */
  fell(v) {
    this.controls.swim.onSplash(Math.min(1.5 + v * 0.6, 4));
    this.controls.nudge(-0.05, (Math.random() - 0.5) * 0.08);
    if (this.taughtRiver) return;
    this.taughtRiver = this.taught = true;
    this.ui.toast('The river has you! Swim for the side. You’ll find your feet where it eases.', { id: 'swim', time: 6000 });
  }

  /** Make your arms ready, in the look you've chosen, before they're wanted. */
  async load(look) { await this.wear(look); }

  /** You look like this now. */
  async wear(look) {
    look = clean(look);
    if (this.fig && this.fig.body === look.body) { this.fig.setLook(look); this.bare(this.fig); return; }
    const ask = (this.asked = {}), fig = await this.avatars.kit.figure(look);
    if (this.asked !== ask) { fig.dispose(); return; }
    this.drop();
    this.fig = fig;
    for (const m of fig.meshes) this.arms(m);
    this.bare(fig);
    this.scene.add(fig.root);
    await this.compile(fig.root);
    fig.root.visible = false;
  }

  drop() { if (!this.fig) return; for (const m of this.fig.meshes) m.material.dispose(); this.fig.dispose(); this.fig = null; }

  /** No hat, whatever the look: only arms are drawn. */
  bare(fig) { for (const m of fig.meshes) m.visible = m.geometry.index.count > 0; }

  /** Keep only the triangles of a mesh that move with an arm, and give it a material that knows the water. */
  arms(mesh) {
    const g = mesh.geometry, I = g.index, J = g.attributes.skinIndex, W = g.attributes.skinWeight, bones = mesh.skeleton.bones.map((b) => ARMS.test(b.name)), keep = [];
    const on = (i) => { let s = 0; for (let q = 0; q < 4; q++) if (bones[J.getComponent(i, q)]) s += W.getComponent(i, q); return s > 0.6; };
    for (let t = 0; t < I.count; t += 3) { const a = I.getX(t), b = I.getX(t + 1), c = I.getX(t + 2); if (on(a) && on(b) && on(c)) keep.push(a, b, c); }
    g.setIndex(keep);
    const m = (mesh.material = mesh.material.clone());
    m.transparent = true; mesh.renderOrder = 2.5; mesh.castShadow = false;
    carried(m, mesh);
    const moves = m.onBeforeCompile;
    m.onBeforeCompile = (s, r) => {
      moves(s, r);
      Object.assign(s.uniforms, this.uniforms);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vHigh, vOff;')
        .replace('#include <fog_vertex>', '#include <fog_vertex>\nvHigh = (modelMatrix * vec4(transformed, 1.0)).y; vOff = length(mvPosition.xyz);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vHigh, vOff; uniform float uTop; uniform vec3 uTint; uniform vec2 uFade;')
        // nearer than anything else, but still in order among themselves: the water mustn't cover them
        .replace('#include <logdepthbuf_fragment>', '#include <logdepthbuf_fragment>\ngl_FragDepth *= 0.2;')
        .replace('#include <opaque_fragment>', `#include <opaque_fragment>
          float under = uTop - vHigh;
          gl_FragColor.rgb = mix(gl_FragColor.rgb * mix(1.0, 0.72, smoothstep(-0.03, 0.0, under)), uTint, under > 0.0 ? 1.0 - 0.72 * exp(-under * 5.5) : 0.0);
          gl_FragColor.a = (under > 0.0 ? exp(-max(under - 0.10, 0.0) * 5.0) : 1.0) * smoothstep(uFade.x, uFade.y, vOff);      // the shoulders, right by your eyes, fade out
          if (gl_FragColor.a < 0.01) discard;`);
    };
    m.customProgramCacheKey = () => 'swimarms';
    this.shadowed(m);
  }

  /** Every frame, after the player has moved. */
  update(dt, time, players) {
    const { controls, camera, fig } = this, s = controls.swim, p = camera.position;
    if (s.on && !this.taught) { this.taught = true; this.ui.toast('You’re swimming. W swims, Shift goes easy, and stopping treads water.', { id: 'swim', time: 5500 }); }
    if (controls.climbing && !this.taughtClimb) { this.taughtClimb = true; this.ui.toast('You’re climbing. W climbs, S climbs down, A and D go across, and Space lets go.', { id: 'climb', time: 6000 }); }
    if (controls.stopped > 0.5 && !this.taughtLedge) { this.taughtLedge = true; this.ui.toast('A ledge is in the way. Go round it with A or D, and rest on top if you like.', { id: 'climb', time: 6000 }); }
    if (controls.climbing) this.climbing = true; else if (s.on) this.climbing = false;
    const on = s.on || controls.climbing;
    this.out += ((on ? 1 : 0) - this.out) * (1 - Math.exp(-dt * (on ? 4 : 9)));
    if (fig) {
      fig.root.visible = this.out > 0.03;
      if (fig.root.visible) { if (this.climbing) this.onRock(dt); else this.pose(dt, s, p); }
    }
    if (controls.mode === 'walk' && !controls.held) this.stir('me', dt, s.on ? fig : null, p.x, p.z, controls.yaw, s.on, s.speed, s.at); else this.stirs.delete('me');
    for (const id of this.stirs.keys()) if (id !== 'me' && !players.has(id)) this.stirs.delete(id);
    for (const o of players.values()) {
      const f = !o.me && this.avatars.figures.get(o.id);
      if (!f) continue;
      const at = f.root.position, mode = modeName(o.track.at(-1)?.mode);
      if ((mode !== 'walk' && mode !== 'swim') || Math.hypot(at.x - p.x, at.z - p.z) > NEAR) { this.stirs.delete(o.id); continue; }
      this.stir(o.id, dt, f.fig, at.x, at.z, f.root.rotation.y, mode === 'swim', f.speed, waterAt(this.island, at.x, at.z, this.w, this.ground?.by?.(at.y) ?? null));
    }
    updateRings();
    this.spray.update(dt, innerHeight / Math.tan((camera.fov * Math.PI) / 360) / 2);
  }

  /** Your arms on the rock: the figure hung from it as others see you (avatars.js), your eyes a little further out. */
  onRock(dt) {
    const { fig, controls: c } = this, root = fig.root, f = c.face, b = c.base;
    for (const m of fig.meshes) (m.userData.was ??= new THREE.Matrix4()).copy(m.matrixWorld);
    fig.update(dt, c.climbSpeed, 'climb');
    const { lean, back } = hang(Math.max(f.s, 1), WALL);
    root.rotation.order = 'YXZ';
    root.rotation.set(-lean, facing(f.x, f.z), 0);
    root.position.set(b.x - f.x * back, b.y - (1 - this.out) * 0.4, b.z - f.z * back);         // coming up from below as you take hold, and going back down after
    root.updateMatrixWorld(true);
    this.uniforms.uTop.value = -1e9;
    this.uniforms.uFade.value.set(...FADE_CLIMB);
  }

  /** Your arms: the figure put where its neck is under your eyes, at the height the water holds it. */
  pose(dt, s, p) {
    const { fig, controls } = this, root = fig.root;
    for (const m of fig.meshes) (m.userData.was ??= new THREE.Matrix4()).copy(m.matrixWorld);
    fig.update(dt, s.speed, 'swim', s.phase);
    const top = Number.isFinite(s.at.level) ? s.at.level : p.y - 0.34, fx = -Math.sin(controls.yaw), fz = -Math.cos(controls.yaw);
    root.rotation.set(0, controls.yaw, 0);
    this.uniforms.uFade.value.set(...FADE);
    root.position.set(p.x, top - SINK + LIFT - (1 - this.out) * 0.5, p.z);
    root.updateMatrixWorld(true);
    const n = (fig.neck ??= root.getObjectByName('neck')).getWorldPosition(this.v);
    const far = REACH + (REACH_CRAWL - REACH) * fig.w.swim;
    root.position.x += p.x + fx * far - n.x; root.position.z += p.z + fz * far - n.z;
    root.updateMatrixWorld(true);
    this.uniforms.uTop.value = top;
    const day = Math.max(caveUniforms.uEyeDay.value, 0.03), sun = atmos.uSunColor.value, sky = atmos.uAmbient.value, up = Math.max(atmos.uLightDir.value.y, 0) * 0.6, salt = s.at.ground < 0 && s.at.level < 1.2;
    const [r, g, b] = salt ? [0.02, 0.15, 0.16] : [0.035, 0.075, 0.06];
    this.uniforms.uTint.value.setRGB(day * r * (sun.r * up + sky.r * 0.8), day * g * (sun.g * up + sky.g * 0.8), day * b * (sun.b * up + sky.b * 0.8), THREE.LinearSRGBColorSpace);
  }

  /** What one of them does to the water about them: hands going in, feet kicking, legs wading. */
  stir(id, dt, fig, x, z, yaw, swims, speed, water) {
    if (!(water.depth > 0.06) || dt <= 0) { this.stirs.delete(id); return; }
    let q = this.stirs.get(id);
    if (!q) this.stirs.set(id, (q = { hands: [null, null], gone: 0, x, z, side: 1, next: 0 }));
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw), top = water.level;
    if (!swims) {                                           // each step in the water
      q.gone += Math.min(Math.hypot(x - q.x, z - q.z), 1); q.x = x; q.z = z;
      if (q.gone < 0.7) return;
      q.gone = 0; q.side = -q.side;
      const deep = Math.min(water.depth / 0.7, 1), px = x - fz * 0.14 * q.side, pz = z + fx * 0.14 * q.side;
      ring(px, pz, (0.35 + 0.25 * deep) * Math.min(0.5 + speed / 4, 1.3));
      if (speed > 1.5) this.spray.throw(px + fx * 0.15, top, pz + fz * 0.15, Math.round(3 + 2 * speed), 0.8 + 0.3 * speed, fx * speed * 0.5, fz * speed * 0.5);
      return;
    }
    q.x = x; q.z = z; q.gone = 0;
    if (fig) ['handR', 'handL'].forEach((n, i) => {
      const b = (fig[n] ??= fig.root.getObjectByName(n)), h = b.getWorldPosition(this.v), high = h.y - top - 0.02, was = q.hands[i];
      q.hands[i] = high;
      if (was === null || was <= 0 || high > 0) return;
      const hard = Math.min((was - high) / dt / 1.6, 1);    // going in: how fast
      ring(h.x, h.z, 0.35 + 0.6 * hard);
      if (speed > 1.65) this.onStir(id, 'hand', h.x, top, h.z, hard);
      if (speed > 1.5) this.spray.throw(h.x, top, h.z, Math.round(4 + 8 * hard), 1.0 + 0.7 * hard, fx * 0.8, fz * 0.8);
    });
    q.next -= dt;
    if (q.next > 0) return;
    if (speed > 1.65) {                                     // the kick of a crawl, well behind
      q.next = 0.19; q.side = -q.side;
      const kx = x - fx * 1.15 - fz * 0.1 * q.side, kz = z - fz * 1.15 + fx * 0.1 * q.side;
      ring(kx, kz, 0.5);
      if (id !== 'me') this.spray.throw(kx, top, kz, 5, 1.7, fx * 0.5, fz * 0.5);
    } else if (speed > 0.5) { q.next = 0.6; ring(x + fx * 0.25, z + fz * 0.25, 0.3); if ((q.beat = ((q.beat ?? -1) + 1) % 3) === 0) this.onStir(id, 'sweep', x + fx * 0.4, top, z + fz * 0.4, 0.5); }
    else { q.next = 0.85; q.side = -q.side; ring(x + fx * 0.3 - fz * 0.35 * q.side, z + fz * 0.3 + fx * 0.35 * q.side, 0.26); this.onStir(id, 'tread', x + fx * 0.3 - fz * 0.35 * q.side, top, z + fz * 0.3 + fx * 0.35 * q.side, 0.3); }
  }
}
