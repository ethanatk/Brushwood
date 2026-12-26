// The four hikers made in Blender (blender/hikers.py), as figures that move: one for each other player,
// and one turning in the Your hiker screen.
//
// Each model is loaded once and every figure of it shares its shape. What a figure has of its own is a
// color for each point, worked out once from its look: the model carries each point's detail color, how
// much of each chosen color (jacket, skin, hair, pack) goes on it, and a base color for what isn't
// chosen (straps, trousers, boots, eyes). So one material draws every hiker, in two goes
// each: the body, and the hat with the hair that shows under it (the hair alone is the hat 'none').
//
// Moving: walk, jog and run blend by speed, all on one stride, so the feet never skip between them;
// in the water they tread it, or swim breaststroke or a front crawl by speed;
// in a tent they sit, or crawl when moving; on an ATV they ride; in a canoe they paddle, each stroke as far through as their Paddler is, or rest; in the air they're posed by how fast they're
// rising or falling; on rock they climb, the clip going round as far as they go up it (backward, going down);
// binoculars go up to the eyes whatever else they're at: no clip has that, so the head and arms are turned to it here (spyglass());
// a chop plays over whatever else, and eating over the arm and the head alone, whatever the legs are doing.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { inks } from '../look.js';
import { PULL } from '../game/canoe.js';

const GAITS = ['walk', 'jog', 'run'];
const STROKES = ['breast', 'swim'];
const LOOPS = ['idle', ...GAITS, 'sit', 'crawl', 'ride', 'helm', 'bench', 'tread', ...STROKES, 'jump', 'climb', 'fish', 'benchfish', 'paddle', 'paddleL', 'drift', 'driftL', 'canoefish'];
const BLEND = 7;                 // 1/s: how fast one way of moving gives way to another
const SPRING = 16;               // 1/s: and how fast leaving the ground and coming down are
const LIFT = 6;                  // 1/s: how fast binoculars come up
const CRAWL = 0.4;               // m/s a crawl is drawn at, at its own pace
const LEAN = 0.35;               // rad: the most that what's clipped to a strap leans back with the chest
const EATING = /^(clavicleR|upperArmR|foreArmR|handR|fingersR|neck|head)\./;       // the bones that eating moves
const GRIP_LEAN = 0.45;         // rad a handle leans from square across the fist toward the fingertips, as in a real grip

const HELD = 0.032;              // m from the middle of a pair of binoculars to the middle of each barrel (blender/binoculars.py)
const TWIST = 1.9;               // rad: how far round one can look, sitting (in a boat they turn on their bench, boatView.js)
const SPINE = [['spine', 0.18, 0], ['chest', 0.22, 0.16], ['neck', 0.25, 0.34], ['head', 0.35, 0.5]];       // how that's shared out, going round and going up or down
const CURL = [-0.264, 0.108, 0.497, 0.819];                 // the fingers of a right fist round something as thick as that (a left one's: y and z the other way)
const _v = new THREE.Vector3(), _u = new THREE.Vector3(), _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _s = new THREE.Quaternion();

export class HikerKit {
  /** shadowed(material): lets the game's shadows reach it (main.js). */
  constructor(shadowed = () => {}) {
    this.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 });
    shadowed(this.material);
    this.models = new Map();
    this.info = null;
  }

  async ready() {
    this.info ??= await fetch('assets/models/hikers.json').then((r) => r.json());
    return this.info;
  }

  model(body) {
    if (!this.models.has(body)) this.models.set(body, new GLTFLoader().loadAsync(`assets/models/hiker_${body}.glb`));
    return this.models.get(body);
  }

  /** A figure of look.body, colored as the look says. */
  async figure(look) {
    const [info, gltf] = await Promise.all([this.ready(), this.model(look.body)]);
    return new Figure(this, gltf, info.hikers[look.body], look, info.chopAt);
  }
}

export class Figure {
  constructor(kit, gltf, info, look, chopAt) {
    this.info = info; this.body = look.body; this.chopAt = chopAt;
    this.root = SkeletonUtils.clone(gltf.scene);
    this.meshes = [];
    this.root.traverse((o) => {
      if (!o.isSkinnedMesh) return;
      o.material = kit.material;
      o.castShadow = o.receiveShadow = true;
      o.frustumCulled = false;                       // it moves out of its resting bounds; the whole figure is small
      const src = o.geometry, g = new THREE.BufferGeometry();
      g.setIndex(src.index);
      for (const n of ['position', 'normal', 'skinIndex', 'skinWeight']) g.setAttribute(n, src.attributes[n]);
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(src.attributes.position.count * 3), 3));
      o.geometry = g;
      o.userData.src = src;
      this.meshes.push(o);
    });
    this.hand = this.root.getObjectByName('handR');
    this.mixer = new THREE.AnimationMixer(this.root);
    this.actions = {};
    for (let clip of gltf.animations) {
      if (clip.name === 'eat') clip = gltf.eating ??= new THREE.AnimationClip('eat', clip.duration, clip.tracks.filter((t) => EATING.test(t.name)));
      const a = this.mixer.clipAction(clip);
      a.play(); a.setEffectiveWeight(0);
      this.actions[clip.name] = a;
    }
    for (const n of [...GAITS, ...STROKES, 'chop', 'jump', 'climb', 'eat', 'paddle', 'paddleL']) this.actions[n].timeScale = 0;     // these are moved by hand, below
    this.w = Object.fromEntries(LOOPS.map((n) => [n, n === 'idle' ? 1 : 0]));
    this.actions.idle.setEffectiveWeight(1);
    this.actions.idle.time = Math.random() * this.actions.idle.getClip().duration;
    this.oar = null;                                 // in a canoe: the Paddler (game/canoe.js) whose strokes these are
    this.gaze = null; this.up = 0;                   // looking through binoculars: which way, [yaw, pitch] in the world; and how far they've come up, 0..1
    this.stride = this.stroke = this.reach = 0; this.chopT = null; this.meal = null;
    this.mixer.update(0);
    this.setLook(look);
  }

  /** Color it as `look` says, and put on its hat (the body is fixed: a new one is a new figure). */
  setLook(look) {
    const k = inks(look), c = (hex) => new THREE.Color(hex);
    const J = c(k.jacket), S = c(k.skin), H = c(k.hair), P = c(k.pack);
    for (const m of this.meshes) {
      const name = m.name.replace(/\.\d+$/, '');
      m.visible = !name.startsWith('hat_') || name === `hat_${look.hat}`;
      if (!m.visible) continue;
      const a = m.userData.src.attributes, out = m.geometry.attributes.color, d = a.color, ta = a._tinta, tb = a._tintb, b = a._base;
      for (let i = 0; i < out.count; i++) {
        const j = ta.getX(i), s = ta.getY(i), h = tb.getX(i), p = tb.getY(i);
        out.setXYZ(i,
          d.getX(i) * (j * J.r + s * S.r + h * H.r + p * P.r) + b.getX(i),
          d.getY(i) * (j * J.g + s * S.g + h * H.g + p * P.g) + b.getY(i),
          d.getZ(i) * (j * J.b + s * S.b + h * H.b + p * P.b) + b.getZ(i));
      }
      out.needsUpdate = true;
    }
    this.look = look;
  }

  /** A stroke of the axe (or a mallet), heard at the moment it lands: the rest of the swing plays from there. */
  chop(tool) {
    const d = this.actions.chop.getClip().duration;
    this.chopT = Math.max(this.chopAt - 0.12, 0);
    this.chopEnd = d;
    if (tool && this.tool !== tool) this.hold(tool);
    if (this.tool) this.tool.visible = true;
  }

  /** Put a tool (its grip at its origin, head up +Y, edge or face forward -Z) in the right hand. */
  hold(tool) {
    if (this.tool) this.hand.remove(this.tool);
    this.tool = tool;
    this.grasp(tool);
    tool.rotateX(-GRIP_LEAN);
    tool.visible = false;
  }

  /** Have something in the right hand's fist: its origin there, its +Y out past the thumb, its -Z along the fingers. */
  grasp(tool) {
    const g = this.info.hand, v = (a) => new THREE.Vector3(...a);
    const up = v(g.across).normalize(), back = v(g.along).negate().normalize(), side = new THREE.Vector3().crossVectors(up, back).normalize();
    up.crossVectors(back, side);
    const want = new THREE.Matrix4().makeBasis(side, up, back).setPosition(v(g.grip));  // the tool in the fist, the hiker standing at rest
    const sk = this.meshes[0].skeleton, rest = sk.boneInverses[sk.bones.indexOf(this.hand)];   // the hand at rest, undone
    new THREE.Matrix4().multiplyMatrices(rest, want).decompose(tool.position, tool.quaternion, tool.scale);
    this.hand.add(tool);
  }

  /** Eat what's given (food.mesh, held as grasp() says) over `secs`; bites(t) is told how far along, every frame. */
  eat(food, secs, bites) {
    if (this.meal && this.meal.food !== food) this.meal.food.mesh.removeFromParent();
    this.grasp(food.mesh);
    this.meal = { food, secs, bites, t: 0 };
  }

  /** Where whatever is in the right hand is held (side -1: the left), in the world: put in `out`. (root's matrices must be up to date.) */
  gripAt(out, side = 1) {
    const g = ((this.grips ??= {})[side] ??= (() => {
      const sk = this.meshes[0].skeleton, hand = side > 0 ? this.hand : this.root.getObjectByName('handL'), [x, y, z] = this.info.hand.grip;
      return { hand, at: new THREE.Vector3(x * side, y, z).applyMatrix4(sk.boneInverses[sk.bones.indexOf(hand)]) };
    })());
    return out.copy(g.at).applyMatrix4(g.hand.matrixWorld);
  }

  /** A pair of binoculars of their own (their eyecups at its origin, looking to -Z), out of sight till they're looked through. */
  spy(pair) {
    const sk = this.meshes[0].skeleton, bone = (n) => this.root.getObjectByName(n), rest = (b) => sk.boneInverses[sk.bones.indexOf(b)], v = (a, s = 1) => new THREE.Vector3(a[0] * s, a[1], a[2]);
    // where the eyes are, at rest: the front of the face, as high as they look from
    if (!this.info.face) {
      const body = new THREE.Mesh(this.meshes.find((m) => m.name.startsWith('hiker')).userData.src), ray = new THREE.Raycaster(new THREE.Vector3(HELD, this.info.eye, -1), new THREE.Vector3(0, 0, 1));
      this.info.face = (ray.intersectObject(body)[0]?.point.z ?? -0.1) - 0.012;
    }
    const head = bone('head'), g = this.info.hand;
    new THREE.Matrix4().multiplyMatrices(rest(head), new THREE.Matrix4().setPosition(0, this.info.eye, this.info.face)).decompose(pair.position, pair.quaternion, pair.scale);
    pair.visible = false;
    head.add(pair);
    this.pair = pair;
    this.arms = [['R', 1], ['L', -1]].map(([k, s]) => {
      const hand = bone(`hand${k}`), into = rest(hand), dir = (a) => v(a, s).transformDirection(into);
      const across = dir(g.across), along = dir(g.along); along.addScaledVector(across, -along.dot(across)).normalize();
      return {
        side: s, upper: bone(`upperArm${k}`), fore: bone(`foreArm${k}`), hand, fingers: bone(`fingers${k}`), grip: v(g.grip, s).applyMatrix4(into),
        turn: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, along, across.clone().cross(along))).invert(),       // from the hand's own axes to those of a fist: past the thumb, and along the fingers
      };
    });
  }

  /** Every frame there's a pair up, over whatever the clips have them do: the head turned the way they look, and both hands to the barrels. */
  spyglass(dt) {
    this.up = Math.min(Math.max(this.up + (this.gaze ? dt : -dt) * LIFT * 0.5, 0), 1);
    this.pair.visible = this.up > 0.55;
    if (this.up <= 0) return;
    if (this.gaze) this.looked = this.gaze;
    const w = this.up * this.up * (3 - 2 * this.up), [yaw, pitch] = this.looked, bone = (n) => (this.bones ??= {})[n] ??= this.root.getObjectByName(n);
    this.root.updateWorldMatrix(true, true);
    // the head: from where the clip has it look to where it's to look, shared out down the neck and back
    const head = bone('head'), now = _v.set(0, 0, -1).applyQuaternion(head.getWorldQuaternion(_q).multiply(this.pair.quaternion)), from = Math.atan2(-now.x, -now.z), tip = Math.asin(Math.min(Math.max(now.y, -1), 1));
    const round = Math.atan2(Math.sin(yaw - from), Math.cos(yaw - from)), turn = Math.min(Math.max(round, -TWIST), TWIST) * w, nod = (Math.min(Math.max(pitch, -0.9), 1.1) - tip) * w;
    let turned = from;
    for (const [name, a, b] of SPINE) {
      turned += turn * a;
      this.turnBone(bone(name), _r.setFromAxisAngle(_u.set(Math.cos(turned), 0, -Math.sin(turned)), nod * b).multiply(_s.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, turn * a)));
    }
    // each hand on its barrel, thumb toward the eyes and fingers over the top, and the arm to follow it, elbow down
    const size = this.root.getWorldScale(new THREE.Vector3()).x, at = this.pair.getWorldQuaternion(new THREE.Quaternion());
    for (const { side, upper, fore, hand, fingers, grip, turn: own } of this.arms) {
      const axis = (x, y, z) => new THREE.Vector3(x, y, z).applyQuaternion(at), back = axis(0, 0, 1), up = axis(-side * 0.42, 0.9, 0).normalize();
      const want = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(back, up, back.clone().cross(up))).multiply(own);
      const wrist = this.pair.localToWorld(new THREE.Vector3(side * (HELD + 0.004), 0.002, -0.078)).sub(grip.clone().multiplyScalar(size).applyQuaternion(want));
      const S = upper.getWorldPosition(new THREE.Vector3()), to = wrist.clone().sub(S), a = fore.position.length() * size, b = hand.position.length() * size, d = Math.min(Math.max(to.length(), Math.abs(a - b) + 0.02), a + b - 0.004);
      to.normalize();
      const pole = axis(side * 0.62, -1, 0.1); pole.addScaledVector(to, -pole.dot(to)).normalize();
      const c = (a * a + d * d - b * b) / (2 * a * d), elbow = S.clone().addScaledVector(to, a * c).addScaledVector(pole, a * Math.sqrt(Math.max(1 - c * c, 0)));
      this.pointBone(upper, elbow, w); this.pointBone(fore, S.addScaledVector(to, d), w);
      const p = hand.parent.getWorldQuaternion(_q).invert();
      hand.quaternion.slerp(want.premultiply(p), w);
      fingers.quaternion.slerp(_q.set(CURL[0], CURL[1] * side, CURL[2] * side, CURL[3]), w);
      hand.updateWorldMatrix(false, true);
    }
  }

  /** Turn a bone by q, in the world, and what hangs from it. */
  turnBone(b, q) {
    const p = b.parent.getWorldQuaternion(_q);
    b.quaternion.premultiply(p).premultiply(q).premultiply(p.invert());
    b.updateWorldMatrix(false, true);
  }

  /** Point a bone (they lie along their own +Y) at `to`, in the world, w of the way. */
  pointBone(b, to, w) {
    const at = b.getWorldPosition(new THREE.Vector3()), now = new THREE.Vector3(0, 1, 0).applyQuaternion(b.getWorldQuaternion(new THREE.Quaternion()));
    this.turnBone(b, new THREE.Quaternion().slerp(new THREE.Quaternion().setFromUnitVectors(now, to.clone().sub(at).normalize()), w));
  }

  /** Wear something clipped to the left strap of the pack, on the chest (its back at its origin, facing -Z). */
  clip(thing) {
    const sk = this.meshes[0].skeleton, chest = this.root.getObjectByName('chest'), rest = sk.boneInverses[sk.bones.indexOf(chest)];
    new THREE.Matrix4().multiplyMatrices(rest, this.strap()).decompose(thing.position, thing.quaternion, thing.scale);
    chest.add(thing);
    this.lens = thing.getObjectByName('lens');
  }

  /** Where that strap crosses the chest, the hiker standing at rest, leaning back as the chest does there. */
  strap() {
    if (this.info.strap) return this.info.strap;
    const x = -0.1, y = this.info.height * 0.745, up = 0.015, down = -0.045;
    const body = new THREE.Mesh(this.meshes.find((m) => m.name.startsWith('hiker')).userData.src), ray = new THREE.Raycaster();
    const front = (h) => { ray.set(new THREE.Vector3(x, y + h, -1), new THREE.Vector3(0, 0, 1)); return ray.intersectObject(body)[0]?.point.z ?? -0.1; };
    const top = front(up), foot = front(down), lean = Math.min(Math.max(Math.atan2(top - foot, up - down), 0), LEAN);
    const at = new THREE.Vector3(x, y, (top + foot) / 2 + Math.tan(lean) * -(up + down) / 2);
    return (this.info.strap = new THREE.Matrix4().makeRotationX(lean).setPosition(at));
  }

  /** Every frame. speed: m/s over the ground (climbing: along the rock, less than 0 going down it); mode: walk, fly, tent, bed, atv, helm, bench, swim, climb, fish, benchfish, canoe or canoefish; stroke: how far through one they are (0..1), if it's kept elsewhere;
   *  air: in the air on foot, how far through a jump they look (0..1, game/jump.js leapPose), else null. */
  update(dt, speed = 0, mode = 'walk', stroke = null, air = null) {
    const clips = this.info.clips, want = Object.fromEntries(LOOPS.map((n) => [n, 0]));
    if (mode === 'tent') want[speed > 0.25 ? 'crawl' : 'sit'] = 1;
    else if (mode === 'bed') want.idle = 1;                                // at rest, and laid down in their bedroll (avatars.js); it's the quilt that breathes (tentView.js)
    else if (mode === 'atv') want.ride = 1;
    else if (mode === 'helm' || mode === 'bench') want[mode] = 1;          // in a boat: at the tiller, or on a bench
    else if (mode === 'climb') want.climb = 1;
    else if (mode === 'fish') want.fish = 1;                               // standing with a rod in hand (fishingView.js draws it)
    else if (mode === 'benchfish') want.benchfish = 1;                     // the same, sitting in a boat
    else if (mode === 'canoe') want[(this.oar?.dir ? 'paddle' : 'drift') + (this.oar?.side < 0 ? 'L' : '')] = 1;
    else if (mode === 'canoefish') want.canoefish = 1;
    else if (mode === 'swim') want[speed < 0.5 ? 'tread' : speed < (clips.breast.speed + clips.swim.speed) / 2 ? 'breast' : 'swim'] = 1;
    else if (air !== null && mode === 'walk') want.jump = 1;
    else if (mode === 'fly' || speed < 0.12) want.idle = 1;
    else {
      const v = GAITS.map((n) => clips[n].speed);
      if (speed <= v[0]) { const t = Math.min(speed / (v[0] * 0.55), 1); want.walk = t; want.idle = 1 - t; }
      else if (speed <= v[1]) { const t = (speed - v[0]) / (v[1] - v[0]); want.walk = 1 - t; want.jog = t; }
      else if (speed <= v[2]) { const t = (speed - v[1]) / (v[2] - v[1]); want.jog = 1 - t; want.run = t; }
      else want.run = 1;
    }
    const k = 1 - Math.exp(-dt * (mode === 'swim' ? BLEND * 0.6 : want.jump || this.w.jump > 0.5 ? SPRING : BLEND));
    for (const n of LOOPS) this.w[n] += (want[n] - this.w[n]) * k;
    // one stride for all three gaits: each would go round at its own rate at this speed; go at their blend
    let rate = 0, sum = 0;
    for (const n of GAITS) {
      const c = clips[n];
      rate += this.w[n] * (Math.max(speed, c.speed * 0.45) / c.speed / c.seconds);
      sum += this.w[n];
    }
    if (sum > 1e-3) this.stride = (this.stride + (rate / sum) * dt) % 1;
    for (const n of GAITS) this.actions[n].time = this.stride * this.actions[n].getClip().duration;
    // and one round for both strokes
    const s = this.w.swim > this.w.breast ? clips.swim : clips.breast;
    this.stroke = stroke ?? (this.stroke + (dt / s.seconds) * Math.min(Math.max(speed / s.speed, 0.6), 1.25)) % 1;
    for (const n of STROKES) this.actions[n].time = this.stroke * this.actions[n].getClip().duration;
    this.actions.idle.timeScale = mode === 'bed' ? 0 : 1;
    if (mode === 'bed') this.actions.idle.time = 0;
    this.actions.crawl.timeScale = Math.min(Math.max(speed / CRAWL, 0.4), 2);
    // climbing: round once for each rise of the hands up the rock; holding still, held still
    if (mode === 'climb') { const c = clips.climb; this.reach = (((this.reach + (speed * dt) / (c.speed * c.seconds)) % 1) + 1) % 1; }
    this.actions.climb.time = this.reach * this.actions.climb.getClip().duration;
    // paddling: as far through the stroke as they are; astern, the blade goes the other way through the water
    if (this.oar?.dir) {
      const { phase, dir } = this.oar, t = (dir > 0 ? phase : PULL - phase + 1) % 1;
      this.actions.paddle.time = t * this.actions.paddle.getClip().duration; this.actions.paddleL.time = t * this.actions.paddleL.getClip().duration;
    }
    if (air !== null) this.air = air;
    const j = this.actions.jump.getClip().duration;
    this.actions.jump.time = (this.air ?? 1) * j * (1 - 1 / 30 / j);         // (its last frame is its first again)
    // a chop, over all of that
    let c = 0;
    if (this.chopT !== null) {
      this.chopT += dt;
      c = Math.min((this.chopT - (this.chopAt - 0.12)) / 0.06, 1) * Math.min((this.chopEnd - this.chopT) / 0.25, 1);
      if (this.chopT >= this.chopEnd) { this.chopT = null; c = 0; if (this.tool) this.tool.visible = false; }
      else this.actions.chop.time = this.chopT;
    }
    c = Math.max(c, 0);
    for (const n of LOOPS) this.actions[n].setEffectiveWeight(this.w[n] * (1 - c));
    this.actions.chop.setEffectiveWeight(c);
    const m = this.meal;
    if (m) {                                               // (weighed against all of that together, on its own few bones)
      m.t += dt;
      const e = Math.max(Math.min(m.t / 0.35, (m.secs - m.t) / 0.4, 1), 0);
      m.bites(m.t);
      this.actions.eat.time = Math.min(m.t, this.actions.eat.getClip().duration - 0.001);
      this.actions.eat.setEffectiveWeight(e / (1.02 - e));
      if (m.t >= m.secs) { m.food.mesh.removeFromParent(); this.meal = null; this.actions.eat.setEffectiveWeight(0); }
    }
    this.mixer.update(dt);
    if (this.pair && (this.gaze || this.up > 0)) this.spyglass(dt);
  }

  dispose() {
    for (const m of this.meshes) m.geometry.dispose();
    this.mixer.stopAllAction();
    this.root.removeFromParent();
  }
}
