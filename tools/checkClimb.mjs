// Checks climbing without the game: the real controls (controls.js), on made-up rock faces and on the island's own.
//   node tools/checkClimb.mjs
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

registerHooks({ resolve: (spec, ctx, next) => (spec === 'three' ? { url: new URL('./threeStub.mjs', import.meta.url).href, shortCircuit: true } : next(spec, ctx)) });
const on = { addEventListener() {} };
globalThis.addEventListener = () => {}; globalThis.document = on;
const { Vector3, Camera } = await import('three');
const { Controls } = await import('../src/controls.js');
const { Swim } = await import('../src/game/swim.js');
const { STEEP } = await import('../src/game/jump.js');
const { UP, DOWN, SEE, TALL, LET_GO, rock } = await import('../src/game/climb.js');
const { createIsland } = await import('../src/world/island.js');
const { Ground } = await import('../src/world/ground.js');
const { FALL } = await import('../src/world/rivers.js');

// ------------------------------------------------------------ made-up ground (all well above the sea)
const land = (h) => ({ sample: (x, z) => ({ h: h(x, z), water: { depth: 0, fx: 0, fz: 0 } }), height: h });
/** Flat at 10 m, then rock of slope s going up `tall` m toward +x from x = 0, then flat again on top. */
const face = (s, tall) => (x) => 10 + Math.min(Math.max(x * s, 0), tall);

/** The player at (x, z), facing yaw (-π/2: toward +x), on `island`; on the ground as drawn, if `ground` (world/ground.js). */
function player(island, x, z, yaw, ground = null) {
  const h = ground ? (x, z) => ground.height(x, z) : (x, z) => island.height(x, z);
  const c = new Controls(new Camera(), on, h);
  c.solids = { update() {}, push: () => false };
  c.swim = new Swim(island, ground ? h : null);
  c.ground = ground;
  c.place(new Vector3(x, island.height(x, z) + 1.7, z), new Vector3(x - Math.sin(yaw), island.height(x, z) + 1.7, z - Math.cos(yaw)), 'walk');
  c.yaw = yaw;
  return c;
}
/** s seconds with `keys` held. each(c, t) every frame; it can return true to stop. */
function go(c, s, keys, each = () => {}, dt = 1 / 60) {
  c.keys = new Set(keys);
  for (let t = 0; t < s; t += dt) { c.update(dt); if (each(c, t)) return t; }
  return s;
}
/** Every frame: the feet are never in the ground, and never jump more than a few cm up or down while on the rock. */
function sound(h) {
  let last = null;
  return (c) => {
    const b = c.base, g = h(b.x, b.z);
    assert(b.y >= g - 1e-6, `feet ${b.y} in the ground ${g} at ${b.x}`);
    if (c.climbing && last !== null) assert(Math.abs(b.y - last) < 0.06, `a jump of ${b.y - last} m on the rock`);
    last = c.climbing ? b.y : null;
    const p = c.camera.position;
    assert(p.y > h(p.x, p.z) + 0.25, `eyes ${p.y} near or in the ground ${h(p.x, p.z)}`);
  };
}

// up a sheer face and over the top, at the pace one climbs, the view kept out from the rock
for (const [s, tall] of [[6, 20], [2.2, 10]]) {
  const h = face(s, tall), island = land(h), c = player(island, -3, 0, -Math.PI / 2), ok = sound(h);
  let from = null, to = null, y0 = 0, wall = Infinity;
  const end = go(c, 80, ['KeyW'], (c, t) => {
    ok(c);
    if (c.climbing && from === null) { from = t; y0 = c.base.y; }
    if (!c.climbing && from !== null && to === null) to = t;
    if (c.climbing && c.lean > 0.99 && c.base.y > 11 && c.base.y < 10 + tall - 3) {     // how far the eyes are from the rock, square to it, mid-face
      const p = c.camera.position;
      wall = Math.min(wall, (p.y - 10 - s * p.x) / Math.hypot(s, 1));
    }
    return to !== null && t > to + 2;
  });
  const up = Math.atan(s), want = (tall - (y0 - 10)) / (UP * Math.sin(up));
  assert(from !== null && to !== null, `never climbed (${from}, ${to})`);
  assert(Math.abs(to - from - want) < want * 0.12 + 0.6, `${(to - from).toFixed(1)} s on the rock, not about ${want.toFixed(1)}`);
  assert(Math.abs(c.base.y - (10 + tall)) < 1e-6 && !c.climbing && !c.jump.on && c.vel.length() > 4, `on top: ${c.base.y}, ${c.vel.length()} m/s`);
  assert(Math.abs(wall - SEE) < 0.04, `the eyes came to ${wall.toFixed(3)} m from the rock`);
  console.log(`up ${tall} m of rock at ${Math.round((up * 180) / Math.PI)}°: took hold ${from.toFixed(1)} s in, on the top ${(to - from).toFixed(1)} s later, eyes ${wall.toFixed(2)} m off it; ${end.toFixed(0)} s`);
}

// a hillside steep, but not too steep to stand on: no climbing, but slower up it the steeper it is
{
  let last = Infinity;
  for (const [deg, least, most] of [[45, 2, 3.5], [52, 1.4, 2], [58, 1.1, 1.6]]) {
    const s = Math.tan((deg * Math.PI) / 180), h = face(s, 10), c = player(land(h), -3, 0, -Math.PI / 2), ok = sound(h);
    let fast = 0;
    go(c, 12, ['KeyW'], (c) => { ok(c); assert(!c.climbing && !c.jump.on, `climbing or falling on a ${deg}° slope`); if (c.base.x > 2 && c.base.x < 9 / s) fast = Math.max(fast, c.vel.length()); });
    assert(fast > least && fast < most && fast < last && Math.abs(c.base.y - 20) < 1e-6, `${fast} m/s up a ${deg}° slope, to ${c.base.y}`);
    last = fast;
    console.log(`up a ${deg}° hillside: ${fast.toFixed(1)} m/s, not climbing`);
  }
}

// rock too steep to stand on, but not TALL: scrambled over on foot, never at a bound; a little more of it, and it's climbed
for (const [s, tall] of [[2.2, 1.6], [4, 1.5], [6, 1]]) {
  const h = face(s, tall), c = player(land(h), -3, 0, -Math.PI / 2), ok = sound(h);
  let last = 11.7, most = 0;
  go(c, 6, ['KeyW'], (c) => { ok(c); assert(!c.climbing && !c.jump.on, `climbing ${tall} m of rock`); const y = c.camera.position.y; most = Math.max(most, y - last); last = y; });
  assert(Math.abs(c.base.y - (10 + tall)) < 1e-6 && most < 0.2, `at ${c.base.y}, the eyes rising ${most} m in a frame`);
  console.log(`over ${tall} m of rock at ${Math.round((Math.atan(s) * 180) / Math.PI)}°: on foot, the eyes rising ${(most * 100).toFixed(0)} cm at most in a frame`);
}
for (const s of [2.2, 6]) {
  const c = player(land(face(s, TALL + 0.6)), -3, 0, -Math.PI / 2);
  assert(go(c, 6, ['KeyW'], (c) => c.climbing) < 6, `never climbed ${TALL + 0.6} m of rock`);
}

// Space lets go: down to the foot of the rock; still pushing into it, one takes hold again, but not at once
{
  const h = face(6, 20);
  for (const keys of [[], ['KeyW']]) {
    const c = player(land(h), -1, 0, -Math.PI / 2), ok = sound(h);
    go(c, 12, ['KeyW'], ok);
    assert(c.climbing && c.base.y > 18, `climbing ${c.climbing}, at ${c.base.y}`);
    const y = c.base.y;
    c.jump.ask();
    let air = 0, again = null;
    go(c, 4, keys, (c, t) => { ok(c); if (c.jump.on) air += 1 / 60; if (c.climbing && again === null) again = t; return air > 0 && !c.jump.on; });
    if (keys.length) {
      assert(again > LET_GO - 0.02 && c.climbing && c.base.y > 10.5, `took hold again ${again} s after letting go, at ${c.base.y}`);
      console.log(`let go at ${y.toFixed(1)} m, W held: took hold again ${again.toFixed(2)} s later, ${(y - c.base.y).toFixed(1)} m lower`);
    } else {
      assert(again === null && air > 0.8 && Math.abs(c.base.y - 10) < 0.05, `${air} s in the air, down at ${c.base.y}`);
      console.log(`let go at ${y.toFixed(1)} m: ${air.toFixed(2)} s falling, down at the foot`);
    }
  }
}

// backward off the top: climbing down, at the pace one climbs down, to the foot; forward off it: a fall
{
  const h = face(6, 20), c = player(land(h), 5, 0, -Math.PI / 2), ok = sound(h);
  let from = null, to = null, fell = false;
  go(c, 60, ['KeyS'], (c, t) => {
    ok(c); fell ||= c.jump.on;
    if (c.climbing && from === null) from = t;
    if (!c.climbing && from !== null && to === null) to = t;
    return to !== null;
  });
  const want = 20 / (DOWN * Math.sin(Math.atan(6)));
  assert(!fell && from !== null && to !== null && Math.abs(to - from - want) < want * 0.12 + 0.6 && c.base.y < 10.5, `fell ${fell}, ${to - from} s down, at ${c.base.y}`);
  console.log(`backward off the top: climbed down 20 m in ${(to - from).toFixed(1)} s`);
  const d = player(land(h), 5, 0, Math.PI / 2);
  let air = false;
  go(d, 3, ['KeyW'], (d) => { air ||= d.jump.on; assert(!d.climbing); });
  assert(air, 'walked forward off the top and never fell');
}

// jumping at the rock: taking hold of it on the way down
{
  const h = face(6, 20), c = player(land(h), -1.2, 0, -Math.PI / 2);
  go(c, 0.3, ['KeyW']);
  c.jump.ask();
  const t = go(c, 3, ['KeyW'], (c) => c.climbing);
  assert(t < 2, 'never took hold');
}

// the island's own rock (seed 1701), as it's drawn: from below some steep faces, straight at them, up to the top
const island = createIsland(1701);
island.useWater(island.planWater());
const ground = new Ground(island, FALL);
{
  const h = (x, z) => ground.height(x, z), g = {};
  const faces = [];
  for (let x = -3000; x < 3000 && faces.length < 400; x += 9) for (let z = -3000; z < 3000; z += 9) {
    if (h(x, z) < 3 || rock(h, x, z, 0.3, g).s < 3) continue;
    faces.push([x, z, g.x, g.z]);
  }
  let tops = 0, tried = 0;
  for (let i = 0; i < faces.length && tried < 12; i += 31) {
    const [x, z, ux, uz] = faces[i], sx = x - ux * 4, sz = z - uz * 4;
    if (island.sample(sx, sz).water.depth > 0) continue;
    tried++;
    const c = player(island, sx, sz, Math.atan2(-ux, -uz), ground), ok = sound(h);
    let climbed = 0, high = -Infinity;
    go(c, 240, ['KeyW'], (c) => { ok(c); if (c.climbing) climbed += 1 / 60; high = Math.max(high, c.base.y); return climbed > 0 && !c.climbing && rock(h, c.base.x, c.base.z, 0.3, g).s < 1; });
    if (climbed > 0 && !c.climbing) tops++;
    console.log(`  rock at ${x}, ${z}: ${climbed.toFixed(1)} s climbing, up ${(high - h(sx, sz)).toFixed(1)} m`);
  }
  assert(tried >= 8 && tops >= tried - 1, `${tops} of ${tried} climbed`);
  console.log(`the island's rock: ${tops} of ${tried} faces climbed to a place to stand`);
}
// the eyes never in the rock, nor near enough it to see through it, wherever the ground drawn and the island's own part
// company most: round the sea cliff where the drawn face stands up to 7 m over the real foot of it (img/climbing_01.png)
{
  const h = (x, z) => ground.height(x, z), spots = [];
  for (let x = 1100; x < 1200; x += 0.5) for (let z = 2940; z < 3000; z += 0.5) {
    const d = h(x, z) - island.height(x, z);
    if (d > 1.7 && island.sample(x, z).water.depth <= 0) spots.push([x, z]);
  }
  let near = Infinity, frames = 0;
  const eyes = (c) => {
    const p = c.camera.position, q = ground.nearest(p.x, p.y, p.z, 1);
    assert(p.y > h(p.x, p.z), `eyes under the ground at ${p.x}, ${p.z}`);
    near = Math.min(near, q.d); frames++;
  };
  for (let i = 0; i < spots.length; i += Math.max(1, Math.floor(spots.length / 16))) {
    const [x, z] = spots[i], r = rock(h, x, z, 0.3, {}), sx = x - r.x * 1.5, sz = z - r.z * 1.5;
    for (const keys of [['KeyW'], ['KeyA'], ['KeyD'], ['KeyW', 'KeyA']]) {
      const c = player(island, sx, sz, Math.atan2(-r.x, -r.z), ground);
      go(c, 6, keys, eyes);
    }
  }
  assert(spots.length > 20 && near > 0.42, `${spots.length} spots; the eyes came to ${near} m of the ground`);
  console.log(`by the sea cliff: ${spots.length} spots where the drawn face stands over the real foot; in ${frames} frames walking and climbing there the eyes kept ${near.toFixed(2)} m off it`);
}
console.log('climbing: all good');
