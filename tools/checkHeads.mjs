// Checks that no animal's head twists round by itself, without the game: the very figures and the very code that draw them, with the real three.js.
// Someone stands beside each of them while it goes through everything it does, and at every frame it's asked:
//   again: is it drawn just the same if drawn once more with no time gone by? (three.js's mixer only sets a bone when the clips have it elsewhere than the
//          frame before: whatever is added on top of a movement that's held has to be taken off again first, or it's added anew at every frame)
//   low:   is its trunk as high in each of its movements as it was made, less the height it stands or floats at, and that only once?
//   quick: does its head never turn faster than its own movements and a look round have it turn?
//   node tools/checkHeads.mjs             (add an animal's name to run only that one; and "tell" for each thing it does)
// The first time it fetches three.js, the version index.html asks for, and keeps it in the system's folder for temporary files.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = new URL('../', import.meta.url), map = JSON.parse(fs.readFileSync(new URL('index.html', root), 'utf8').match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]).imports;
const kept = path.join(os.tmpdir(), `three-${map.three.match(/three@([\d.]+)/)[1]}`), here = (spec) => path.join(kept, spec === 'three' ? 'three.module.js' : spec);
const wanted = new Set(['three']);                                                 // it, and what the drawing code has of its extras, and what those have of each other
for (const f of fs.readdirSync(new URL('src/render/', root))) if (f.endsWith('.js')) for (const m of fs.readFileSync(new URL(`src/render/${f}`, root), 'utf8').matchAll(/from '(three\/addons\/[^']+)'/g)) wanted.add(m[1]);
for (const spec of wanted) {
  if (!fs.existsSync(here(spec))) {
    const r = await fetch(spec === 'three' ? map.three : spec.replace('three/addons/', map['three/addons/']));
    assert(r.ok, `three.js couldn't be fetched: ${spec}, ${r.status}`);
    fs.mkdirSync(path.dirname(here(spec)), { recursive: true }); fs.writeFileSync(here(spec), await r.text());
  }
  if (spec !== 'three') for (const m of fs.readFileSync(here(spec), 'utf8').matchAll(/from '(\.[^']+)'/g)) wanted.add(path.posix.join(path.posix.dirname(spec), m[1]));
}
fs.writeFileSync(path.join(kept, 'package.json'), '{ "type": "module" }');
registerHooks({ resolve: (spec, ctx, next) => (spec === 'three' || spec.startsWith('three/') ? { url: pathToFileURL(here(spec)).href, shortCircuit: true } : next(spec, ctx)) });

const THREE = await import('three'), { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
const file = (url) => fs.readFileSync(new URL(url, root));
THREE.FileLoader.prototype.load = function (url, done) { const b = file(url); done(this.responseType === 'arraybuffer' ? b.buffer.slice(b.byteOffset, b.byteOffset + b.length) : b.toString()); };
THREE.TextureLoader.prototype.load = (url, done) => { const t = new THREE.Texture(); done(t); return t; };
globalThis.fetch = async (url) => new Response(file(url));

const { createIsland } = await import('../src/world/island.js');
const V = Object.fromEntries(await Promise.all(['deer', 'seal', 'eagle', 'raven', 'gull', 'songbird', 'squirrel', 'owl', 'waterbird', 'heron', 'grouse', 'otter', 'mink', 'seaOtter', 'seaLion', 'goat'].map(async (n) => [n, (await import(`../src/render/${n}View.js`))[`${n[0].toUpperCase()}${n.slice(1)}View`]])));
const { ACT: DEER } = await import('../src/game/deer.js'), { ACT: SEAL } = await import('../src/game/seals.js'), { ACT: LION } = await import('../src/game/seaLions.js');

let seed = 7, people = [];
Math.random = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const isl = createIsland(1701), scene = new THREE.Scene(), ground = () => 0, shadowed = () => {}, camera = new THREE.PerspectiveCamera();
const sight = { people: () => people, water: () => 0, splash() {}, compile: async () => {}, lamps: () => [] }, own = [scene, ground, shadowed, sight];
// each: how to make it, at what it looks round, and what it goes back to between one thing and the next
const ALL = {
  loon: [() => new V.waterbird('loon', isl, ...own), 'float'], harlequin: [() => new V.waterbird('harlequin', isl, ...own), 'float'], goldeneye: [() => new V.waterbird('goldeneye', isl, ...own), 'float'],
  eagle: [() => new V.eagle(...own), 'perch'], raven: [() => new V.raven(...own), 'perch'], gull: [() => new V.gull(...own), 'perch'], owl: [() => new V.owl(isl, ...own), 'perch'],
  heron: [() => new V.heron(isl, ...own), 'perch'], grouse: [() => new V.grouse(isl, ...own), 'perch'],
  thrush: [() => new V.songbird('thrush', isl, ...own), 'perch'], wren: [() => new V.songbird('wren', isl, ...own), 'perch'], chickadee: [() => new V.songbird('chickadee', isl, ...own), 'perch'],
  goat: [() => new V.goat(...own), 'alert', undefined, 'nanny'],
  otter: [() => new V.otter({ wet: () => null }, ...own), 'stand'], mink: [() => new V.mink({ wet: () => null }, ...own), 'stand'], seaOtter: [() => new V.seaOtter({ wet: () => null }, ...own), 'drift'],
  squirrel: [() => new V.squirrel({ boughs: () => [] }, ...own), 'stand'], seal: [() => new V.seal(...own), 'watch', SEAL, 'pup'], seaLion: [() => new V.seaLion(...own), 'prop', LION, 'cow'], deer: [() => new V.deer(...own), 'watch', DEER, 'doe'],
};
const ROUND = { turnL: Math.PI, turnR: -Math.PI }, UP = new THREE.Vector3(0, 1, 0);      // a mountain goat's, on a ledge
const TURNED = { seaOtter: ['cruise', 'over', 'settle', 'dive', 'under', 'up', 'rear'] };      // on its front, and by way of turning over only: seen to as it lives, at the end
const QUICK = 2600;                     // °/s: more than the quickest look round (some 1300, on top of what the head is doing), far less than one that spins (8000 and up)
const HEAD = ['chest', 'neck', 'neck1', 'neck2', 'neck3', 'neck4', 'neck5', 'neck6', 'neck7', 'neck8', 'head'], D = 1 / 60, DEG = 180 / Math.PI;
const only = process.argv.slice(2).filter((a) => a !== 'tell'), tell = process.argv.includes('tell'), wrong = [];

for (const [name, [make, home, acts, kind]] of Object.entries(ALL)) {
  if (only.length && !only.includes(name)) continue;
  const view = make(), ACT = acts ?? view.B.K.ACT;
  await view.load();
  camera.position.set(0, 1.6, 6); camera.updateMatrixWorld();
  for (let k = 0; k < 500 && !view.ready; k++) view.update(camera, D, []);
  assert(view.ready, name);
  if (view.anims && view.B?.K?.STANDS && !['squirrel', 'otter', 'mink', 'seaOtter', 'goat'].includes(name)) {
    const { K, OVER, CALLED } = view.B, raw = (await new GLTFLoader().loadAsync(`assets/models/${view.B.file}.glb`)).animations, high = (c) => c.tracks.find((t) => t.name === 'pelvis.position').values[2];
    for (const c of raw) {
      const n = CALLED?.[c.name] ?? c.name, less = high(c) - high(view.anims.find((o) => o.name === n)), afloat = n === 'float' || n === 'dip' || K.WET?.has(K.ACT[n]);
      const due = K.PATHS[n] ? K.PATHS[n](0)[1] : afloat ? K.AFLOAT + (OVER?.[n] ?? 0) : K.STANDS.has(K.ACT[n]) ? K.SOLE : 0;
      if (Math.abs(less - due) > 1e-3) wrong.push(`${name}: ${((due - less) * 100).toFixed(1)} cm off its height in ${n}`);
    }
  }
  const { SIZE, COATS } = acts === SEAL ? await import('../src/game/seals.js') : acts === LION ? await import('../src/game/seaLions.js') : {};

  /** Through everything it does, twelve seconds each, looking round for sixteen before it. → by what it was at: how fast its head went at most, °/s; how far off it was drawn when drawn again, ° */
  const live = (from) => {
    people = from === null ? [] : [{ x: 5 * Math.sin(from), y: 1.6, z: 5 * Math.cos(from) }];
    const d = { id: `${name}${from}`, kind: kind && SIZE ? Object.keys(SIZE)[0] : kind ?? view.B.K.KINDS[0], coat: COATS?.[0], size: 1, x: 0, y: 0.2, z: 0, yaw: 0, pitch: 0, bank: 0, act: 0, since: 0, fish: 0 }, out = {};
    const was = new THREE.Quaternion(), stood = {}, now = new THREE.Quaternion(), whole = new THREE.Quaternion(), facing = new THREE.Quaternion();
    let r = null, first = true;
    const at = () => { r.root.getWorldQuaternion(whole).invert(); return r.bones.head.getWorldQuaternion(now).premultiply(whole).premultiply(facing.setFromAxisAngle(UP, d.yaw)); };
    for (const a of Object.keys(ACT)) if (!TURNED[name]?.includes(a)) for (const [n, long] of [[home, 16], [a, 12]]) {
      if (d.act !== ACT[n]) { d.act = ACT[n]; d.since = 0; }
      for (let t = 0; t < long; t += D) {
        d.since += D;
        if (ROUND[n] && d.act === ACT[n] && d.since >= 2.7) { d.yaw += ROUND[n]; d.act = ACT.stand; d.since = 0; }             // (turned about: the host then has it face the other way)
        view.update(camera, D, [d]); r = view.rigs.get(d.id);
        const o = (out[n] ??= { quick: 0, again: 0 });
        if (!first) o.quick = Math.max(o.quick, (was.angleTo(at()) * DEG) / D);
        first = false; was.copy(at());
        for (const b of HEAD) if (r.bones[b]) (stood[b] ??= new THREE.Quaternion()).copy(r.bones[b].quaternion);
        view.update(camera, 0, [d]);
        for (const b of HEAD) if (r.bones[b]) o.again = Math.max(o.again, stood[b].angleTo(r.bones[b].quaternion) * DEG);
      }
    }
    view.update(camera, D, []);
    return out;
  };
  const alone = live(null), beside = {}, twice = {};
  for (const from of [1.2, -2.3]) for (const [n, o] of Object.entries(live(from))) { beside[n] = Math.max(beside[n] ?? 0, o.quick); twice[n] = Math.max(twice[n] ?? 0, o.again, alone[n].again); }
  const worst = (o) => Object.entries(o).reduce((a, b) => (b[1] > a[1] ? b : a));
  const [q, quick] = worst(beside), [s, again] = worst(twice);
  console.log(`${name.padEnd(9)} head at most ${quick.toFixed(0)}°/s (${q}; alone ${alone[q].quick.toFixed(0)}); drawn again, off by ${again.toFixed(2)}° (${s})`);
  if (tell) for (const n in beside) console.log(`    ${n.padEnd(9)} alone ${alone[n].quick.toFixed(0).padStart(5)}°/s   beside ${beside[n].toFixed(0).padStart(5)}°/s   again ${twice[n].toFixed(2).padStart(7)}°`);
  if (again > 0.5) wrong.push(`${name}: its head goes on turning by itself (${s}: ${again.toFixed(1)}° at every frame)`);
  if (quick > QUICK) wrong.push(`${name}: its head turns too fast (${q}: ${quick.toFixed(0)}°/s)`);
}

// The sea otters turn over, dive and come up, one movement only ever after another: so as they live, the game's own and as drawn. Neither head nor trunk may jump.
if (!only.length || only.includes('seaOtter')) {
  const { SeaOtters } = await import('../src/game/seaOtters.js');
  isl.useWater(isl.planWater());
  const P = { id: 'host', x: 0, y: 1, z: 0, yaw: 0, mode: 'canoe' }, g = new SeaOtters({ island: isl, people: () => [P], hour: () => 8, net: { event() {} } }), view = new V.seaOtter(g, ...own);
  g.here = () => true;
  await view.load(); for (let k = 0; k < 500 && !view.ready; k++) view.update(camera, D, []);
  const pose = view.pose; view.pose = function (r, d, far, dt, who) { pose.call(this, r, d, Math.min(far, 10), dt, who, true); };       // (all of them, wherever one looks)
  const at = new THREE.Vector3(), turn = new THREE.Quaternion(), worst = { head: { v: 0 }, trunk: { v: 0 }, spin: { v: 0 } }, seen = {}, was = new Map();
  let homes = 0;
  for (let i = -5; i < 5 && homes < 3; i++) for (let j = -5; j < 5 && homes < 3; j++) {
    const h = g.home(i, j); if (!h || h.birds.length < 3) continue;
    homes++; was.clear(); P.x = h.x + (homes === 1 ? 20 : 60); P.z = h.z; people = [{ x: P.x, y: 1, z: P.z }];
    camera.position.set(h.x, 6, h.z); camera.updateMatrixWorld(); g.flocks.clear();
    for (let t = 0; t < 420; t += D) {
      if (t > 300 && t < 312) P.x -= 4 * D;                                       // and then one comes at them
      g.step(D); view.update(camera, D, g.where(false));
      for (const d of g.where(false)) {
        const r = view.rigs.get(d.id), n = view.B.K.ACTS[d.act]; if (!r) continue;
        seen[n] = true;
        const now = { head: r.bones.head.getWorldPosition(at).clone(), trunk: r.bones.pelvis.getWorldPosition(at).clone(), turn: r.bones.head.getWorldQuaternion(turn).clone(), n }, w = was.get(d.id);
        if (w) for (const [k, v] of [['head', w.head.distanceTo(now.head) / D], ['trunk', w.trunk.distanceTo(now.trunk) / D], ['spin', (w.turn.angleTo(now.turn) * DEG) / D]]) if (v > worst[k].v) worst[k] = { v, what: `${w.n} to ${n}` };
        was.set(d.id, now);
      }
    }
  }
  console.log(`seaOtter  as it lives: head at most ${worst.head.v.toFixed(1)} m/s (${worst.head.what}), trunk ${worst.trunk.v.toFixed(1)} m/s (${worst.trunk.what}), head turning at ${worst.spin.v.toFixed(0)}°/s (${worst.spin.what}); never seen: ${view.B.K.ACTS.filter((n) => !seen[n]).join(', ') || 'nothing'}`);
  if (worst.head.v > 5 || worst.trunk.v > 5 || worst.spin.v > 900) wrong.push('sea otter: it jumps from one thing to the next');
}
assert.deepEqual(wrong, []);
