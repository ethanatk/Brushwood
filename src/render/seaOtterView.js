// The sea otters as seen: the animal made in Blender (blender/sea_otter.py), going about as game/seaOtters.js has it do. Drawn by the river otters' rules (otterView.js); what's its own is here:
// it lies along the waves, lifted and tipped by them; its head is the paler the older it is; it has a pup, an urchin, or a clam and a stone on its chest; and on its back it looks at you over its feet.
import * as THREE from 'three';
import { ACT, ACTS, BACK, GAITS, HAS, SEA_OTTER } from '../game/seaOtters.js';
import { OtterView } from './otterView.js';
import { ring } from './ripples.js';

const KIND = {
  file: 'seaotter', K: SEA_OTTER, FAR: 420, NEAR: 20, REACH: 1.5, LOOKS: 70, GAITS, LAND: new Set(), NOSE: 0.6, BULK: 1.5, STRETCH: 0.4, WARM: true, REELS: [], SHUT: new Set([ACT.doze, ACT.under]),
  PARTS: { near: 'seaotter', dry: 'seaotterCoat', drenched: 'seaotterWet', afar: 'seaotterFar', fishes: 'urchin', clams: 'clam', stones: 'stone', pups: 'pup' },
  EASE: { drift: 2.5, rest: 1.6, doze: 1.6, groom: 2.5, scrub: 2.2, roll: 4, eat: 3, crack: 4, cradle: 2, fuss: 2.5, rear: 3.5, backstroke: 2.5, ferry: 2.5, cruise: 6, over: 9, settle: 12, dive: 14, under: 6, up: 16 },
  TURNS: { drift: 0.7, cradle: 0.6, eat: 0.4, crack: 0.3, backstroke: 0.7, ferry: 0.6, cruise: 0.6, rear: 0.8 },
  ROUGH: { hide: 0.85, coat: 0.8, wet: 0.4, horn: 0.45, eyes: 0.05, whiskers: 0.5, prey: 0.55 }, SLEEK: 0.5,
};
const NECK = [['neck', 0.2], ['nape', 0.25], ['head', 0.55]];    // how a look round is shared out along it
const MURK = 5;                         // how much sooner the water hides what's under it of one afloat than of one diving
const WAVES = { long: 0.45, wide: 0.16, roll: 0.6, deep: 0.8 };  // (assets/models/seaotter.json)
const UP = new THREE.Vector3(0, 1, 0);
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const turnTo = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class SeaOtterView extends OtterView {
  /** As for the river otters. */
  constructor(seaOtters, scene, ground, shadowed, sight) { super(seaOtters, scene, ground, shadowed, sight, KIND); }

  build(kind) {
    const r = super.build(kind);
    r.hoar = { value: 0 };
    for (const m of r.all) if (m.geometry.attributes._hoary) {                     // its head, from brown to nearly white
      const mat = m.material, was = mat.onBeforeCompile, key = mat.customProgramCacheKey;
      mat.onBeforeCompile = (s, gl) => {
        was.call(mat, s, gl);
        s.uniforms.uHoar = r.hoar;
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 _hoary; uniform float uHoar;').replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb = mix(vColor.rgb, _hoary, uHoar);');
      };
      mat.customProgramCacheKey = () => `${key.call(mat)}Hoar`;
    }
    return r;
  }

  take(d) {
    const age = [...d.id].reduce((s, ch) => (s * 37 + ch.charCodeAt(0)) % 1009, 11) / 1009;
    const r = super.take(d); r.hoar.value = age ** 1.3; r.sway = age * 60;
    return r;
  }

  pose(r, d, far, dt, who, seen) {
    r.sway += dt;
    if (r.act !== d.act) r.odd = (4 - (this.frame % 4)) % 4;                       // (far off it's posed only now and then: but always as one thing gives way to the next)
    super.pose(r, d, far, dt, who, seen);
    const near = far < KIND.NEAR * 1.6, has = Math.round(d.bank), C = r.clips, food = C.eat.w + C.crack.w + C.up.w > 0.5;
    for (const m of r.fishes) m.visible = near && has === HAS.urchin && food;
    for (const m of r.clams) m.visible = near && has === HAS.clam && food;
    for (const m of r.stones) m.visible = near && has === HAS.clam && C.crack.w > 0.5;
    for (const m of r.pups) m.visible = has === HAS.pup && far < 160;
  }

  /** Diving ends just as swimming under water begins, and coming up begins as that ends: no running over from the one into the other there. */
  begin(r, now, was) {
    if ((was === 'dive' && now === 'under') || (was === 'under' && now === 'up')) { for (const n in r.clips) r.clips[n].w = n === now ? 1 : 0; r.clips[now].t = 0; }
    r.passed = 0;
  }

  move(r, dt, fresh) {
    if (r.act === ACT.under) r.v = Math.max(r.v, 0.95);                           // (it works as hard going straight down)
    super.move(r, dt, fresh);
  }

  /** Lifted by the water at either end of it, and tipped by the difference; the less, the deeper it is. */
  place(r, d, dt, fresh) {
    const W = WAVES, fx = -Math.sin(d.yaw), fz = -Math.cos(d.yaw), afloat = Math.exp(Math.min(d.y, 0) / W.deep), below = d.act === ACT.under || (d.act === ACT.up && d.since < 0.5), at = BACK.has(d.act) ? 1 : 0, idle = (r.idle = fresh ? at : r.idle + (at - r.idle) * (1 - Math.exp(-dt * 1.5)));
    // it never lies quite still
    const x = d.x + 0.07 * idle * Math.sin(r.sway * 0.31), z = d.z + 0.07 * idle * Math.cos(r.sway * 0.23), turn = 0.06 * idle * Math.sin(r.sway * 0.17);
    let lift, pitch = 0, roll = 0;
    if (r.far < 140 && afloat > 0.05) {
      const a = this.water(x + fx * W.long, z + fz * W.long), b = this.water(x - fx * W.long, z - fz * W.long), p = this.water(x - fz * W.wide, z + fx * W.wide), q = this.water(x + fz * W.wide, z - fx * W.wide);
      lift = (a + b) / 2; pitch = clamp(Math.atan2(a - b, 2 * W.long), -0.5, 0.5); roll = clamp(Math.atan2(p - q, 2 * W.wide) * W.roll, -0.4, 0.4);
    } else lift = this.water(x, z);
    r.level = lift;
    const k = fresh ? 1 : 1 - Math.exp(-dt * 10);
    r.lift += (lift * afloat - r.lift) * (fresh ? 1 : 1 - Math.exp(-dt * 16)); r.pitch += (pitch * afloat - r.pitch) * k; r.roll += (roll * afloat - r.roll) * k;
    r.root.position.set(x, d.y + r.lift, z);
    r.root.rotation.set((d.act === ACT.under ? d.pitch : 0) + r.pitch, d.yaw + turn, r.roll);
    r.sea.value = r.level; r.murk.value += ((below ? 1 : MURK) - r.murk.value) * (fresh ? 1 : 1 - Math.exp(-dt * 4));
  }

  /** What it does to the water. */
  stir(r, d) {
    const n = ACTS[d.act], before = r.passed ?? 0, now = d.since, y = r.level, passed = (t) => before < t && now >= t, every = (s) => Math.floor(before / s) !== Math.floor(now / s);
    r.passed = now;
    const fx = -Math.sin(d.yaw), fz = -Math.cos(d.yaw), at = (m, strong) => ring(d.x + fx * m, d.z + fz * m, strong), up = (m, hard, push = 0) => this.splash(d.x + fx * m, y, d.z + fz * m, hard, fx * push, fz * push), heard = (hard) => this.onSplash(d.x, y, d.z, hard);
    switch (n) {
      case 'dive': if (passed(0.5)) at(0.6, 0.3); if (passed(1.0)) { at(0.7, 0.45); heard(0.22); } if (passed(1.25)) { at(0.8, 0.4); up(0.8, 0.04); } break;
      case 'up': if (passed(0.55)) { at(0.1, 0.5); up(0.1, 0.06); heard(0.35); } if (passed(1.35)) { at(-0.1, 0.4); heard(0.18); } break;
      case 'over': case 'settle': if (passed(0.35)) { at(0, 0.42); heard(0.14); } if (passed(0.8)) at(0, 0.32); break;
      case 'roll': if (every(1.75)) { at(0, 0.45); heard(0.2); } break;
      case 'scrub': case 'groom': if (every(1.4)) at(0.2, 0.28); break;
      case 'cruise': if (every(0.6)) at(0.55, clamp(0.25 * r.v, 0.08, 0.4)); break;
      case 'backstroke': case 'ferry': if (every(1.1)) at(0.4, 0.16); break;
      case 'rear': if (every(1.6)) at(0, 0.3); break;
      case 'under': break;
      default: if (every(3.4)) at(0, 0.09);
    }
  }

  /** Its head turned to whoever is near: on its back, over its chest and feet. */
  gaze(r, d, dt, who) {
    const most = KIND.TURNS[ACTS[d.act]] ?? 0;
    let want = 0;
    if (most) {
      let n = null, m = KIND.LOOKS;
      for (const p of who) { const e = Math.hypot(p.x - d.x, p.z - d.z); if (e < m) { m = e; n = p; } }
      if (n) { const off = turnTo(Math.atan2(d.x - n.x, d.z - n.z) - d.yaw - (BACK.has(d.act) ? Math.PI : 0)); want = Math.abs(off) > 2.3 ? 0 : clamp(off, -most, most); }
    }
    r.look += (want - r.look) * (1 - Math.exp(-dt * 3.5));
    if (Math.abs(r.look) < 0.01) return;
    r.root.updateMatrixWorld();
    for (const [n, k] of NECK) {
      const b = r.bones[n], p = b.parent.getWorldQuaternion(this.p);
      this.q.setFromAxisAngle(UP, r.look * k);
      b.quaternion.premultiply(p).premultiply(this.q).premultiply(p.invert());
      b.updateMatrixWorld();
    }
  }
}
