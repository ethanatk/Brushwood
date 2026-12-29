// What cooking looks like (src/game/cooking.js): the fish on their sticks round a campfire, turning golden, then black, and
// picked down to the bones; the fat that drips off them; and a helping being eaten, by you or by a friend.
//
// The models are raw (blender/cooking.py). Each point says what it's made of, how soon it browns and which helping it goes
// with, and the shader here does the cooking: vec4(how brown, how black, helpings gone, how much it's lit up).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { BITES, DONE, EAT, GOLDEN, HELPINGS, LEAN, blackened, browned, spotAt } from '../game/cooking.js';
import { fadeOut } from './flora.js';
import { carried } from './motion.js';
import { Sleeves } from './sleeves.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (x, a = 0, b = 1) => Math.min(Math.max(x, a), b);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const HOLD = 0.70;              // m up the stick the middle of the fish is (blender/cooking.py)
const FAR = 110;                // m
const MOST = 32;                // of each fish, drawn at once
const KINDS = ['cutthroat', 'dolly', 'steelhead', 'rockfish', 'lingcod', 'halibut', 'char', 'herring'], WHITE = ['rockfish', 'lingcod', 'halibut'];      // (white: their flesh)

const HIDE = /* glsl */ `
  float what = floor(uv.x / 8.0 + 0.001), helping = floor(uv.x - what * 8.0 + 0.5);
  if (helping > 0.5 && helping < COOK.z + 0.5) transformed = vec3(0.0);`;          // eaten

const eyes = { value: 1 };      // how far the eye has opened, over what it is by day

/** Food, colored as it was modeled, cooked in the shader. cook: a uniform for one mesh; else each instance's own, `aCook`. */
function foodMaterial(cook = null) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }), named = cook ? 'uCook' : 'aCook';
  m.onBeforeCompile = (s) => {
    s.uniforms.uEyes = eyes;
    if (cook) s.uniforms.uCook = cook; else fadeOut(s, FAR);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${cook ? 'uniform' : 'attribute'} vec4 ${named}; varying vec4 vCook; varying vec2 vFood; varying vec3 vIn;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n{ ${HIDE.replaceAll('COOK', named)} vFood = vec2(what, 1.0 - uv.y); }\nvCook = ${named}; vIn = position;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec4 vCook; varying vec2 vFood; varying vec3 vIn; uniform float uEyes; float charred, fat;
        float bit(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float grainy(vec3 x) {
          vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(bit(i), bit(i + vec3(1, 0, 0)), f.x), mix(bit(i + vec3(0, 1, 0)), bit(i + vec3(1, 1, 0)), f.x), f.y),
                     mix(mix(bit(i + vec3(0, 0, 1)), bit(i + vec3(1, 0, 1)), f.x), mix(bit(i + vec3(0, 1, 1)), bit(i + vec3(1, 1, 1)), f.x), f.y), f.z);
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float soon = clamp(vFood.y, 0.0, 1.0), n = grainy(vIn * 62.0), cut = clamp(1.0 - vColor.a, 0.0, 1.0);
          float b = smoothstep(0.0, 1.0, clamp(vCook.x * 1.8 - (1.0 - soon) * 0.8, 0.0, 1.0));
          float k = smoothstep(0.0, 1.0, clamp(vCook.y * 1.9 - (1.0 - clamp(soon + 0.35 * (n - 0.5), 0.0, 1.0)) * 0.95, 0.0, 1.0));
          vec3 c = diffuseColor.rgb;
          fat = 0.0;
          if (vFood.x < 0.5) c *= 1.0 - 0.45 * vCook.x * smoothstep(0.35, 0.95, vIn.y);                 // the stick, scorching
          else if (vFood.x < 1.5) {                                                                     // the skin: golden, darker where it blisters, its own pattern just showing
            float own = dot(c, vec3(0.4, 0.45, 0.15));
            vec3 gold = mix(vec3(0.31, 0.112, 0.017), vec3(0.085, 0.027, 0.007), smoothstep(0.45, 0.95, soon + 0.45 * (n - 0.5))) * (0.62 + 1.5 * own)${cook ? ' * 2.1' : ''};
            c = mix(c, gold, 0.94 * b);
            c = mix(c, mix(vec3(0.24, 0.055, 0.04), vec3(0.66, 0.40, 0.19), b), cut);                   // the cuts open, pale
            fat = b * (1.0 - cut);
          } else if (vFood.x < 2.5) c = mix(vec3(0.42, 0.13, 0.09), c * vec3(0.74, 0.50, 0.36), smoothstep(0.3, 0.9, vCook.x));      // the flesh
          else c = mix(c, vec3(0.42, 0.27, 0.13), 0.35 * soon);                                         // the bones
          if (vFood.x > 1.5) k *= 0.72;
          if (vFood.x < 0.5) k *= 0.8 * smoothstep(0.4, 0.9, vIn.y);
          charred = k;
          diffuseColor.rgb = mix(c, vec3(0.016, 0.0135, 0.012) + 0.035 * n * c, 0.97 * k);
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(vFood.x < 0.5 || vFood.x > 2.5 ? 0.85 : 0.48, 0.30, fat); roughnessFactor = mix(roughnessFactor, 0.92, charred);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vCook.w * (diffuseColor.rgb * 0.35 + vec3(0.045, 0.028, 0.012));')
      // right beside the flames all of it would burn out to one pale color, and how done it is couldn't be seen: past a point, more light adds little
      .replace('#include <opaque_fragment>', `{
          const vec3 eye = vec3(0.35, 0.5, 0.15);
          float lit = uEyes * dot(outgoingLight, eye) / max(dot(diffuseColor.rgb, eye), 0.02), most = 0.65 + 0.6 * (1.0 - exp(-max(lit - 0.65, 0.0) / 1.6));
          outgoingLight *= min(1.0, most / max(lit, 1e-3));
        }
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => (cook ? 'food' : 'foods');
  return m;
}
/** Its shadow: without what has been eaten. */
function shadowMaterial() {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aCook;').replace('#include <begin_vertex>', `#include <begin_vertex>\n{ ${HIDE.replaceAll('COOK', 'aCook')} }`);
  };
  m.customProgramCacheKey = () => 'foodShadow';
  return m;
}

/** How far the hand is up to the mouth, t s into a helping (as eat() in blender/hiker_moves.py), and how many bites are gone. */
const raised = (t) => Math.max(...BITES.map((b) => smooth(b - 0.55, b - 0.08, t) * (1 - smooth(b + 0.18, b + 0.75, t))));
export const bitten = (t) => BITES.filter((b) => t > b + 0.06).length;

/** Your own hand before the eyes (x right, y up, -z ahead), and which way the food sticks up out of it. */
const POSE = { away: [V(0.24, -0.85, -0.42), V(-0.1, 0.9, -0.3)], low: [V(0.155, -0.335, -0.56), V(-0.22, 0.95, -0.10)], mouth: [V(0.045, -0.262, -0.475), V(-0.20, 0.86, 0.42)] };
/** Its arm as modeled (blender/cooking.py), and the elbow it runs to. */
const ARM = { wrist: V(0.0717, -0.0305, 0.0764), back: V(0.5329, -0.5593, 0.6350), elbow: V(0.60, -0.50, -0.30) };

export class CookingView {
  /** fires: the CampfireView. me(): your id. */
  constructor({ scene, camera, cooking, fires, avatars, ground, shadowed, me }) {
    Object.assign(this, { scene, camera, cooking, fires, avatars, ground, shadowed, me });
    this.looks = new Map();             // fish id → how it stands: { c, t (s since it was put there), shake, drip, gone }
    this.onEvent = () => {};            // (what, x, y, z, how hard, who): something to be heard: 'put', 'drip', 'helped', 'bite'
  }

  async load() {
    const glb = await new GLTFLoader().loadAsync('assets/models/cooking.glb'), geo = (this.geo = {});
    glb.scene.traverse((o) => { if (o.isMesh) geo[o.name] = o.geometry; });
    this.material = foodMaterial(); this.shadowed(this.material);
    const dark = shadowMaterial();
    this.sets = Object.fromEntries(KINDS.map((k) => {
      const g = geo[k].clone(), cook = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4), mesh = new THREE.InstancedMesh(g, this.material, MOST);
      g.setAttribute('aCook', cook);
      mesh.customDepthMaterial = dark; mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.count = 0;
      this.scene.add(mesh);
      return [k, { mesh, cook }];
    }));
    // your own hand, and what's in it: a good piece, turned so that some of its crisp skin shows
    geo.piece.rotateY(1.75).scale(1.25, 1.22, 1.25);
    this.mine = this.helping(true);
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 });
    this.hand = new THREE.Mesh(geo.handE.clone(), m);
    this.own(this.hand);
    this.sleeves = new Sleeves(this.hand, [ARM]);
  }

  /** A mesh drawn before your own eyes: it moves with them. */
  own(mesh) {
    const mine = mesh.material.onBeforeCompile;
    carried(mesh.material, mesh);
    const moves = mesh.material.onBeforeCompile;
    mesh.material.onBeforeCompile = (s) => { moves(s); mine?.call(mesh.material, s); };
    mesh.material.customProgramCacheKey = () => (mesh === this.hand ? 'handE' : 'foodE');
    this.shadowed(mesh.material);
    mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.visible = false; mesh.userData.was = new THREE.Matrix4();
    this.scene.add(mesh);
  }

  /** A helping to be held: { mesh, cook }. */
  helping(own = false) {
    const cook = { value: new THREE.Vector4(1, 0, 0, 0) }, mesh = new THREE.Mesh(this.geo.piece, foodMaterial(cook));
    if (own) this.own(mesh); else { this.shadowed(mesh.material); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; }
    return { mesh, cook };
  }

  wear(look) { this.sleeves?.wear(look); }

  /** A helping of that fish: pink, or white. */
  flesh(food, item) { if (WHITE.includes(item)) food.mesh.material.color.setRGB(1.12, 1.45, 1.8); else food.mesh.material.color.setRGB(1, 1, 1); }

  // ------------------------------------------------------------ on the sticks
  /** The foot of a fish's stick, and which way it leans: { x, y, z, up }. */
  stand(c) {
    const f = this.cooking.fires.all.get(c.fire);
    if (!f) return null;
    const { a, x, z } = spotAt(f, c.spot), s = Math.sin(LEAN), up = V(-Math.cos(a) * s, Math.cos(LEAN), -Math.sin(a) * s);
    return { a, x, z, y: this.ground(x, z, f.cave ? f.y : undefined), up };
  }

  /** The middle of a fish, in the world, or null. */
  placeOf(c) { const s = this.stand(c); return s && { x: s.x + s.up.x * HOLD, y: s.y + s.up.y * HOLD, z: s.z + s.up.z * HOLD }; }

  helped(c, by) {
    const l = this.looks.get(c.id), p = this.placeOf(c);
    if (l) l.shake = 0;
    if (p) this.onEvent('helped', p.x, p.y, p.z, 1, by);
    if (by === this.me()) return;
    const fig = this.avatars.figures.get(by)?.fig;
    if (!fig) return;
    const food = (fig.helping ??= this.helping());
    food.cook.value.set(1, blackened(c.done), 0, 0); this.flesh(food, c.item);
    fig.eat(food, EAT, (t) => { food.cook.value.z = bitten(t); });
  }

  /** Every frame. lit: the fish being looked at that can be eaten; exposure: the renderer's. */
  update(dt, time, lit, exposure) {
    eyes.value = exposure / 1.05;
    const seen = new Set(), eye = this.camera.position, n = Object.fromEntries(KINDS.map((k) => [k, 0]));
    for (const l of this.fires.looks.values()) l.charring = 0;
    for (const c of this.cooking.all.values()) {
      seen.add(c.id);
      let l = this.looks.get(c.id);
      if (!l) {
        l = { c, t: c.done < 0.02 ? 0 : 9, shake: 9, drip: 1 + 3 * Math.random(), gone: 0 };       // (one there before we came is simply there)
        this.looks.set(c.id, l);
      }
      l.c = c; l.at = this.stand(c) ?? l.at;
      this.sizzle(dt, l);
    }
    for (const [id, l] of this.looks) {
      if (!seen.has(id) && (!l.at || (l.gone += dt) > 0.35)) { this.looks.delete(id); continue; }
      const { c, at } = l;
      if (!at || Math.hypot(at.x - eye.x, at.z - eye.z) > FAR || n[c.item] >= MOST) continue;
      const was = l.t;
      l.t += dt; l.shake += dt;
      if (was < 0.3 && l.t >= 0.3) this.onEvent('put', at.x, at.y, at.z, 1);
      const set = this.sets[c.item], i = n[c.item]++;
      set.mesh.setMatrixAt(i, this.pose(l, time));
      set.cook.setXYZW(i, browned(c.done), blackened(c.done), HELPINGS - c.left, lit === c ? 0.75 + 0.25 * Math.sin(time * 4) : 0);
    }
    for (const k of KINDS) { const { mesh, cook } = this.sets[k]; mesh.count = n[k]; mesh.instanceMatrix.needsUpdate = cook.needsUpdate = true; }
  }

  /** How it stands just now: pushed into the ground as it's put there, quivering after; lifted out as it goes. */
  pose(l, time) {
    const { up, a } = l.at, into = 0.32 * (1 - smooth(0, 0.3, l.t)) + 0.5 * smooth(0, 0.35, l.gone);
    const ring = (t, k) => (t < 1.6 ? k * Math.exp(-4.5 * t) * Math.sin(27 * t) : 0), out = V(Math.cos(a), 0, Math.sin(a)), side = V(-out.z, 0, out.x);
    const y = up.clone().addScaledVector(side, ring(l.t - 0.3 > 0 ? l.t - 0.3 : 9, 0.07) + ring(l.shake, 0.05) + 0.004 * Math.sin(time * 1.3 + l.c.spot * 2)).addScaledVector(out, ring(l.shake, 0.03)).normalize();
    const z = out.addScaledVector(y, -out.dot(y)).normalize(), x = y.clone().cross(z);
    return _m.makeBasis(x, y, z).scale(_s.setScalar(l.gone ? 1 - 0.6 * smooth(0.1, 0.35, l.gone) : 1)).setPosition(l.at.x + up.x * into, l.at.y + up.y * into, l.at.z + up.z * into);
  }

  /** Fat dripping into the fire, which spits; and smoke off one that's burning. */
  sizzle(dt, l) {
    const { c } = l, f = this.cooking.fires.all.get(c.fire), look = this.fires.looks.get(c.fire);
    if (!f?.lit || !look || c.left < 1) return;
    look.charring = Math.max(look.charring ?? 0, blackened(c.done) * (c.done >= GOLDEN ? 1 : 0));
    const runs = smooth(0.3, 0.8, c.done / DONE) * (1 - 0.8 * blackened(c.done));
    if (runs < 0.05 || (l.drip -= dt * runs) > 0) return;
    l.drip = 1.6 + 4.5 * Math.random();
    const p = this.placeOf(c), hard = 0.4 + 0.6 * Math.random();
    if (!p) return;
    look.size += 0.075 * hard;                                 // it flares where the fat falls
    this.onEvent('drip', p.x, p.y - 0.25, p.z, hard);
  }

  /** What throws a shadow in the firelight. */
  casters() { return KINDS.map((k) => this.sets[k].mesh).filter((m) => m.count > 0); }

  // ------------------------------------------------------------ in your hand
  /** meal: as CookHands has it, or null. */
  eat(dt, time, meal, controls) {
    const hand = this.hand, food = this.mine;
    if (!hand) return;
    for (const m of [hand, food.mesh]) m.userData.was.copy(m.matrixWorld);
    if (!meal || controls.mode === 'fly' || controls.climbing || controls.swimming) { hand.visible = food.mesh.visible = false; return; }
    this.flesh(food, meal.item);
    const { t } = meal, up = raised(t), here = smooth(0, 0.4, t) * (1 - smooth(EAT - 0.45, EAT, t)), chew = t > BITES[0] + 0.25 ? 0.004 * Math.sin(time * 10.5) * (1 - up) : 0;
    const at = POSE.away[0].clone().lerp(POSE.low[0], here).lerp(POSE.mouth[0], up * here), y = POSE.away[1].clone().lerp(POSE.low[1], here).lerp(POSE.mouth[1], up * here).normalize();
    at.y += chew + 0.006 * Math.sin(time * 1.9);
    const z = V(0.25, 0, 1); z.addScaledVector(y, -z.dot(y)).normalize();
    const own = new THREE.Quaternion().setFromRotationMatrix(_m.makeBasis(y.clone().cross(z), y, z));
    // it goes with the body, which looks up and down less than the eyes do
    const q = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), controls.yaw).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), controls.pitch * 0.8));
    for (const m of [hand, food.mesh]) {
      m.position.copy(at).applyQuaternion(q).add(this.camera.position); m.quaternion.copy(q).multiply(own); m.updateMatrixWorld();
      if (!m.visible) { m.visible = true; m.userData.was.copy(m.matrixWorld); }
    }
    this.sleeves.reach(at, own);
    const n = bitten(t);
    if (n > food.cook.value.z) { const p = this.camera.position; this.onEvent('bite', p.x, p.y, p.z, n, this.me()); }
    food.cook.value.set(1, meal.black, n, 0);
  }
}
const _m = new THREE.Matrix4(), _s = new THREE.Vector3();
