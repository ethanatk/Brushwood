// When the island's land has changed since a camp was saved (its rivers were made over, caves opened in its hills), some of
// what stood there may now be in a river, on the side of a bank, or in a cave's mouth. Once, as such a save is first loaded, that is moved to the nearest good
// spot: a tent first, then what stood about it the same way over, so a camp stays a camp. Nothing is lost but a boat
// left where there is no water anywhere near any more, which V brings again.
//
// Boats in quick water are left alone: nobody aboard, they lie moored.
import { lie as underWheels } from './drive.js';

/** Which land a save was made on: goes up whenever places people camp may have changed. (Before this was kept: none.) */
export const LAND = 3;
const FAR = 400;                        // m: looked no further than this

/** The nearest spot to (x, z) that will do, or null: ok(x, z). from, far: m to begin and end at. */
export function nearest(x, z, ok, from = 0, far = FAR) {
  if (from === 0 && ok(x, z)) return { x, z };
  for (let r = Math.max(from, 2); r < far; r += Math.max(1.5, r * 0.06)) {
    const n = Math.max(8, Math.ceil(r * 1.6));
    for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2 + r, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (ok(px, pz)) return { x: px, z: pz }; }
  }
  return null;
}

/** Dry, fairly level ground to stand on. */
export const standing = (island) => (x, z) => {
  const s = island.sample(x, z), e = 1;
  return s.h > 0.8 && !(s.water.depth > -0.1) && Math.hypot(island.height(x + e, z) - s.h, island.height(x, z + e) - s.h) < 0.45;
};

/** parts: as main.js has them, just loaded. What was moved: { tent, fire, atv, boat, canoe, things } (how many of each). */
export function ashore({ tents, fires, vehicles, ground }, island) {
  const moved = { tent: 0, fire: 0, atv: 0, boat: 0, canoe: 0, things: 0 }, shifts = [];
  /** Put o where ok says it will do, as near as can be to where the tent it stood by has gone. */
  const move = (o, ok, by) => {
    const s = by ?? shifts.find((q) => Math.hypot(q.x - o.x, q.z - o.z) < 25) ?? { dx: 0, dz: 0 }, to = nearest(o.x + s.dx, o.z + s.dz, ok);
    if (!to) return false;
    if (!by) shifts.push({ x: o.x, z: o.z, dx: to.x - o.x, dz: to.z - o.z });
    o.x = Math.round(to.x * 1000) / 1000; o.z = Math.round(to.z * 1000) / 1000;
    return true;
  };
  const bad = (why) => why === 'wet' || why === 'steep' || why === 'rough' || why === 'cave';
  for (const t of tents.all.values()) if (bad(tents.refuse(t.x, t.z, t.rot, t.id)) && move(t, (x, z) => !tents.refuse(x, z, t.rot, t.id))) moved.tent++;
  for (const f of [...fires.all.values()]) {
    fires.all.delete(f.id);                                       // (or it would be in its own way)
    if (f.cave && fires.refuse(f.x, f.z, f.y)) delete f.cave;        // the cave it was in isn't as it was: out on the land over it
    if (f.cave) { fires.all.set(f.id, f); continue; }
    if (bad(fires.refuse(f.x, f.z)) && move(f, (x, z) => !fires.refuse(x, z) && !tents.nearFire(x, z))) moved.fire++;
    f.y = island.height(f.x, f.z);
    fires.all.set(f.id, f);
  }
  for (const a of [...vehicles.all.values()]) {
    const why = vehicles.refuse(a.kind, a.x, a.z, a.rot, a.id), ok = (x, z) => !vehicles.refuse(a.kind, x, z, a.rot, a.id);
    if (a.kind !== 'atv') { if (why === 'shallow') { if (!move(a, ok, { dx: 0, dz: 0 })) vehicles.all.delete(a.id); moved[a.kind]++; } }
    else if ((why === 'wet' && underWheels(island, a.x, a.z, a.rot).depth > 0.35) || why === 'steep' || why === 'cave') { if (move(a, ok)) moved.atv++; }
  }
  for (const d of ground.drops.values()) if (d.cave) { if (ground.refuse(d.x, d.z, d.y)) { delete d.cave; Object.assign(d, ground.rest(d.x, d.z)); ground.settle(d); moved.things++; } } else if (!ground.dry(d.x, d.z) && move(d, (x, z) => ground.dry(x, z))) { ground.settle(d); moved.things++; }
  for (const p of [tents, fires, vehicles, ground]) p.onChange();
  return moved;
}

/** What to tell the player about it, or null. */
export function said(m) {
  const what = [m.tent && (m.tent > 1 ? 'the tents' : 'your tent'), m.fire && (m.fire > 1 ? 'the fires' : 'the fire'), m.atv && 'your ATV', m.boat && 'your boat', m.canoe && 'your canoe', m.things && 'some of your things'].filter(Boolean);
  if (!what.length) return null;
  const list = what.length > 1 ? `${what.slice(0, -1).join(', ')} and ${what.at(-1)}` : what[0];
  return `The island has changed. ${list[0].toUpperCase()}${list.slice(1)} had to be moved to a better spot.`;
}
