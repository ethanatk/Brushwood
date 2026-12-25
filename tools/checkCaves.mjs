// Checks the island's caves without the game: that nowhere in one, or round its mouth, can one see through the world;
// that one can walk and swim into and all through them, and out again of any water; and that eyes and bodies stay out of the rock.
//   node tools/checkCaves.mjs [seed] [--rays 300] [--only 3,-3] [--say] [--bare: without the collars] [--mouths: only the mouths, quickly] [--part 0/4]
//
// Seeing through the world was the great trouble with caves in the RPG, and was hunted by eye. Here rays are sent out from
// where eyes can be, and each must end on the front of something: the rock of a cave, the land seen from above, or open
// sky reached through the mouth. A ray fails if it slips out through the rock of the cave, meets rock from behind, comes up
// through the land from below (it is drawn from above only) or goes on under the land for ever.
import fs from 'node:fs';
import zlib from 'node:zlib';
import { createIsland } from '../src/world/island.js';
import { Ground } from '../src/world/ground.js';
import { FALL } from '../src/world/rivers.js';
import { readKit, kitPlan } from '../src/world/caveKit.js';
import { caveWorld, planCaves, turn } from '../src/world/caveSites.js';
import { Caves, STEP } from '../src/world/caves.js';
import { Caving } from '../src/game/caving.js';
import { SINK } from '../src/game/swim.js';
import { collar, doorstep } from '../src/world/caveCollar.js';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i < 0 ? d : process.argv[i + 1]; };
const seed = +(/^\d+$/.test(process.argv[2] ?? '') ? process.argv[2] : 1701), RAYS = +arg('--rays', 300), only = arg('--only', null), say = process.argv.includes('--say'), mouths = process.argv.includes('--mouths'), bare = process.argv.includes('--bare');
const raw = zlib.inflateSync(fs.readFileSync(new URL('../assets/models/caves.bin', import.meta.url)));
const kit = readKit(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
const isl = createIsland(seed), water = isl.planWater();
delete water.debug;
isl.useWater(water);
const ground = new Ground(isl, FALL), t0 = Date.now(), plan = planCaves(caveWorld(isl, ground), kitPlan(kit)), took = Date.now() - t0;
const caves = new Caves(kit, plan, ground), me = new Caving(ground);
me.caves = caves;

// ------------------------------------------------------------ rays against a cave's triangles (in its own frame)
function rayer(c) {
  const V = [];
  const add = (m, e) => { for (const i of m.idx) { const [u, v] = turn(e.rot, m.pos[i * 3], m.pos[i * 3 + 2]); V.push(u + e.x, m.pos[i * 3 + 1] + e.y, v + e.z); } };
  for (const e of c.pieces) add(e.kit.mesh, e);
  const rock = V.length / 9;
  if (!bare) { for (const j of c.joints) add(collar(j.cap), j); add(doorstep(c.lay, ground), { rot: 0, x: 0, y: 0, z: 0 }); }
  const T = V.length / 9, P = Float32Array.from(V), order = Uint32Array.from({ length: T }, (_, i) => i), mid = new Float32Array(T * 3);
  for (let t = 0; t < T; t++) for (let d = 0; d < 3; d++) mid[t * 3 + d] = (P[t * 9 + d] + P[t * 9 + 3 + d] + P[t * 9 + 6 + d]) / 3;
  const nodes = [];
  const build = (a, b) => {
    const box = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (let i = a; i < b; i++) for (let k = 0; k < 9; k++) { const v = P[order[i] * 9 + k], d = k % 3; if (v < box[d]) box[d] = v; if (v > box[d + 3]) box[d + 3] = v; }
    const n = { box, a, b, l: null, r: null };
    nodes.push(n);
    if (b - a > 6) {
      const s = [0, 1, 2].map((d) => box[d + 3] - box[d]), d = s.indexOf(Math.max(...s));
      order.subarray(a, b).sort((p, q) => mid[p * 3 + d] - mid[q * 3 + d]);
      const m = (a + b) >> 1;
      n.l = build(a, m); n.r = build(m, b);
    }
    return n;
  };
  const root = build(0, T);
  return (o, d, far) => {
    let best = far, face = 0, tri = -1;
    const inv = d.map((v) => 1 / (v || 1e-12)), stack = [root];
    while (stack.length) {
      const n = stack.pop();
      let lo = 0, hi = best;
      for (let k = 0; k < 3; k++) { let p = (n.box[k] - 1e-5 - o[k]) * inv[k], q = (n.box[k + 3] + 1e-5 - o[k]) * inv[k]; if (p > q) [p, q] = [q, p]; if (p > lo) lo = p; if (q < hi) hi = q; }
      if (lo > hi) continue;
      if (n.l) { stack.push(n.l, n.r); continue; }
      for (let i = n.a; i < n.b; i++) {
        const t = order[i] * 9, ax = P[t], ay = P[t + 1], az = P[t + 2], e1 = [P[t + 3] - ax, P[t + 4] - ay, P[t + 5] - az], e2 = [P[t + 6] - ax, P[t + 7] - ay, P[t + 8] - az];
        const px = d[1] * e2[2] - d[2] * e2[1], py = d[2] * e2[0] - d[0] * e2[2], pz = d[0] * e2[1] - d[1] * e2[0], det = e1[0] * px + e1[1] * py + e1[2] * pz;
        if (Math.abs(det) < 1e-12) continue;
        const s = [o[0] - ax, o[1] - ay, o[2] - az], u = (s[0] * px + s[1] * py + s[2] * pz) / det;
        if (u < 0 || u > 1) continue;
        const qx = s[1] * e1[2] - s[2] * e1[1], qy = s[2] * e1[0] - s[0] * e1[2], qz = s[0] * e1[1] - s[1] * e1[0], v = (d[0] * qx + d[1] * qy + d[2] * qz) / det;
        if (v < 0 || u + v > 1) continue;
        const r = (e2[0] * qx + e2[1] * qy + e2[2] * qz) / det;
        if (r > 1e-5 && r < best) { best = r; face = det > 0 ? 1 : -1; tri = order[i]; }
      }
    }
    return { t: best, face, collar: tri >= rock };          // face 1: seen from its front
  };
}

const sphere = Array.from({ length: RAYS }, (_, i) => { const y = 1 - (2 * (i + 0.5)) / RAYS, r = Math.sqrt(1 - y * y), a = i * 2.399963; return [Math.cos(a) * r, y, Math.sin(a) * r]; });

/** Follow a ray from o (cave frame) along d. Returns what's wrong with where it ends, or null. */
function follow(c, cast, o, d, far = 250) {          // (some passages run straight for 100 m)
  const L = c.lay, hit = cast(o, d, far), end = hit.t;
  const world = (t) => { const x = o[0] + d[0] * t, z = o[2] + d[2] * t; return [L.ox + x * L.cos + z * L.sin, L.oy + o[1] + d[1] * t, L.oz - x * L.sin + z * L.cos]; };
  // past the land on the way? Only near the mouth can it be.
  let above = null, through = null;
  const step = 0.12;
  for (let t = 0; ; t = Math.min(t + step, end)) {
    const x = o[0] + d[0] * t, y = o[1] + d[1] * t, z = o[2] + d[2] * t, near = x < 6 && y > -6 || t === 0 && o[0] < 14;
    if (above && (x < -20 || Math.abs(z) > 14 || x > 14 || y > 25)) return null;             // away over the open land
    if (near || above) {
      const [X, Y, Z] = world(t), land = ground.height(X, Z), up = Y > land;
      if (above !== null && up !== above) {
        // where exactly it meets the land
        let a = Math.max(t - step, 0), b = t;
        for (let i = 0; i < 12; i++) { const m = (a + b) / 2, [p, q, r] = world(m); if ((q > ground.height(p, r)) === above) a = m; else b = m; }
        const [p, , r] = world(b), h = ground.height(p, r);
        if (!caves.cut(p, h, r)) {
          if (!up) return null;                                  // the land, seen from above
          if (end - b < 0.5 && hit.face === 1 && !hit.collar) return null;     // from below it isn't drawn: rock shows, a hand's breadth further on
          const u = o[0] + d[0] * b, [x, y, z] = world(b + 0.4);
          if (u < -4.4 && u > -5.8 && y > ground.height(x, z)) { lips++; return null; }         // past the lip of turf at the doorstep, and out into the view
          return { why: 'up through the land', t: b, at: [o[0] + d[0] * b, h - L.oy, o[2] + d[2] * b] };
        }
        through = [o[0] + d[0] * b, h - L.oy, o[2] + d[2] * b];
      }
      above = up;
    }
    if (t >= end) break;
  }
  if (hit.face === 1) return hit.collar ? { why: 'a crack, closed by its collar', t: end, at: world(end), soft: true } : null;
  if (hit.face === -1) return { why: hit.collar ? 'a collar from behind' : 'rock from behind', t: end, at: world(end), back: !hit.collar };
  return above ? null : { why: 'out under the land', t: end, at: through ?? [] };
}

/** Keep the eyes off the rock and the land, as the game does. */
function eyesOff(p) {
  for (let n = 0; n < 3; n++) {
    caves.keepOff(p, 0.45);
    const land = ground.height(p.x, p.z);
    if (!caves.under(p.x, p.y - 1, p.z) && !caves.cut(p.x, land, p.z) && p.y < land + 0.45) p.y = land + 0.45; else break;
  }
}
let rays = 0, bad = 0, back = 0, soft = 0, eyes = 0, walked = 0, unreached = 0, lost = 0, close = 0, swum = 0, stuck = 0, pools = 0, dry = 0, lips = 0;
const notes = [];
const kinds = {}, examples = [];
const test = (c, cast, eye, where) => {
  const L = c.lay, dx = eye.x - L.ox, dz = eye.z - L.oz, o = [dx * L.cos - dz * L.sin, eye.y - L.oy, dx * L.sin + dz * L.cos];
  eyes++;
  for (const d of sphere) {
    rays++;
    const r = follow(c, cast, o, d);
    if (!r) continue;
    if (r.soft) soft++; else if (r.back) back++; else bad++;
    const k = `${where}: ${r.why}`;
    kinds[k] = (kinds[k] ?? 0) + 1;
    if (!r.soft && (examples.length < 14 && kinds[k] < 5 || say)) examples.push(`${c.id} ${c.lay.pieces[0].name} ${where}: ${r.why}, eye (${o.map((v) => v.toFixed(2)).join(' ')}) toward (${d.map((v) => v.toFixed(2)).join(' ')}) at ${r.t.toFixed(2)} m${r.back || r.soft ? '' : `, through the opening at ${r.at.map((v) => v.toFixed(2)).join(' ')}`}`);
  }
};

const [part, of] = arg('--part', '0/1').split('/').map(Number);         // one share of them, to split the work
const list = caves.all.filter((c, i) => (!only || only === c.id) && i % of === part);
for (const c of list) {
  const cast = rayer(c), L = c.lay, rnd = ((s) => () => (s = (s * 16807) % 2147483647) / 2147483647)(7 + c.site.seed % 1e6);
  const world = (cx, cz) => [L.ox + cx * L.cos + cz * L.sin, L.oz - cx * L.sin + cz * L.cos], local = (x, z) => [(x - L.ox) * L.cos - (z - L.oz) * L.sin, (x - L.ox) * L.sin + (z - L.oz) * L.cos];
  // walk everywhere one can, as the game walks: from before the mouth, half a metre at a time, in short steps
  const been = new Map(), todo = [];
  const id = (x, y, z) => { const [cx, cz] = local(x, z); return `${Math.round(cx * 2)},${Math.round(cz * 2)},${Math.round(y - L.oy)}`; };
  const visit = (x, z, y, from) => {
    const [cx, cz] = local(x, z), k = id(x, y, z);
    if (!been.has(k)) {
      const at = { k, x, z, y, cx, cz, under: caves.under(x, y, z), to: new Set() };
      at.in = caves.inside(x, y, z, at.under); at.level = at.in ? caves.water(x, z) : null; at.wet = at.level !== null && at.level > y + 0.05; at.swims = at.level !== null && at.level > caves.footing(x, z, y, true) + 1.42;
      been.set(k, at); todo.push(at);
    }
    from?.to.add(k);
  };
  { const [x, z] = world(-10, 0); visit(x, z, ground.height(x, z)); }
  while (todo.length) {
    const s = todo.pop();
    if (mouths && s.cx > 6) continue;
    if (!s.in && (s.cx < -17 || s.cx > 8 || Math.abs(s.cz) > 13)) continue;            // out on the open hill
    for (let a = 0; a < 8; a++) {
      const p = { x: s.x, z: s.z }, mx = Math.cos(a * Math.PI / 4) * 0.125, mz = Math.sin(a * Math.PI / 4) * 0.125;
      let y = s.y;
      me.at(s.x, s.y, s.z);
      for (let n = 0; n < 4; n++) {
        const x = p.x, z = p.z;
        p.x += mx; p.z += mz;
        const most = me.from(p.x, p.z);
        me.step(p, x, z, false);
        const to = me.height(p.x, p.z), w = me.water(p.x, p.z) ?? null;
        if (to - most > STEP) { p.x = x; p.z = z; me.at(x, y, z); break; }                                      // (up a bank: the feet stay)
        y = w === null ? to : Math.max(to, w - SINK);
        me.at(p.x, y, p.z);
      }
      visit(p.x, p.z, y, s);
    }
  }
  const spots = [...been.values()], pieces = c.pieces.filter((e) => !e.cap), reached = new Map();
  for (const s of spots) if (s.in) { if (!reached.has(s.under.e)) reached.set(s.under.e, []); reached.get(s.under.e).push(s); }
  walked += spots.length;
  for (const e of pieces) if (!mouths && !reached.has(e)) { unreached++; notes.push(`${c.id}: can't walk to ${e.kit.name} (depth ${e.depth}) at ${e.x} ${e.y} ${e.z} turned ${e.rot}; beside it ${pieces.filter((q) => q !== e && Math.abs(q.x - e.x) <= 20 && Math.abs(q.z - e.z) <= 20 && Math.abs(q.y - e.y) < 10).map((q) => `${q.kit.name}@${q.x},${q.y},${q.z}r${q.rot}${reached.has(q) ? '' : ' (nor it)'}`).join(' ')}`); }
  for (const s of spots) if (!s.in && s.y < ground.height(s.x, s.z) - 0.05 && !caves.cut(s.x, ground.height(s.x, s.z), s.z)) { lost++; if (notes.length < 60) notes.push(`${c.id}: under the land at ${s.cx.toFixed(2)} ${(s.y - L.oy).toFixed(2)} ${s.cz.toFixed(2)}`); }
  // can one get back out from everywhere? Backward from outside, along the ways one came
  const back = new Map();
  for (const q of spots) for (const k of q.to) { if (!back.has(k)) back.set(k, []); back.get(k).push(q); }
  const out = new Set(spots.filter((q) => !q.in)), next = [...out];
  while (next.length) for (const q of back.get(next.pop().k) ?? []) if (!out.has(q)) { out.add(q); next.push(q); }
  const trapped = spots.filter((q) => !out.has(q));
  if (trapped.length && !mouths) { stuck += trapped.length; const q = trapped[0]; notes.push(`${c.id}: no way back out from ${trapped.length} spots, as at ${q.cx.toFixed(1)} ${(q.y - L.oy).toFixed(1)} ${q.cz.toFixed(1)} in ${q.under?.e.kit.name}`); }
  swum += spots.filter((q) => q.swims).length;
  for (const e of pieces) if (!mouths && e.kit.water !== undefined) { pools++; if (!(reached.get(e) ?? []).some((q) => q.swims)) { dry++; notes.push(`${c.id}: nobody can swim in ${e.kit.name}`); } }
  // and look about from there: standing, at the top of a jump, and down on a knee
  const look = (from, n, where) => {
    for (let i = 0; i < n && from.length; i++) {
      const s = from.splice(Math.floor(rnd() * from.length), 1)[0], p = { x: s.x, y: s.wet ? Math.max(s.y + 1.7, s.level + 0.36) : s.y + [1.7, 1.7, 2.5, 1.05][i % 4], z: s.z };
      eyesOff(p, s);
      if (caves.nearest(p.x, p.y, p.z, 0.4).d < 0.42) { if (caves.q.d < 0.3) close++; }
      test(c, cast, p, where);
    }
  };
  for (const [e, at] of reached) if (e.kit.kind === 'mouth' || !mouths) look(at, e.kit.kind === 'mouth' ? 24 : e.kit.kind === 'pass' ? 8 : 16, e.kit.kind === 'mouth' ? 'in the mouth' : 'inside');
  look(spots.filter((s) => !s.in), 60, 'outside');
}
console.log(`seed ${seed}: ${plan.length} caves planned in ${took} ms, ${plan.reduce((n, q) => n + q.lay.pieces.filter((p) => !p.cap).length, 0)} pieces; ${eyes} eyes, ${rays} rays: ${bad} see through the world, ${back} see the back of rock, ${lips} clip the turf at a doorstep, ${soft} closed by a collar`);
console.log(kinds);
console.log(`walked to ${walked} spots; ${unreached} pieces out of reach; ${lost} spots under the land; ${close} eyes nearer than 0.3 m to rock; ${pools} pools and lakes, ${dry} too shallow to swim, ${swum} spots swum to; ${stuck} spots with no way back out`);
for (const n of notes) console.log('  ' + n);
for (const e of examples) console.log('  ' + e);
if (bad || lost || unreached || close || stuck) process.exitCode = 1;
