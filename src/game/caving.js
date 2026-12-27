// Being in a cave, for your own two feet (controls.js): the ground under you is the cave's floor and not the hill's, its
// walls are in the way, its water is what you swim and fish in, and your eyes are kept out of its rock. world/caves.js
// knows the caves; this keeps track of one person in them: how high their feet are, and whether they're in under the land.
import { SINK } from './swim.js';

const HAUL = 0.4;               // m below the water: in it, one gets out on anything less than a step above that

/** The ground as waterAt() and the rest ask for it (x, z), with the caves' and the cliffs' ledges (world/ledges.js): for someone else, whose feet were last at height y. */
export const groundFor = (caves, ground, y, ledges = null) => {
  const from = (x, z) => { const w = caves.water(x, z); return w !== null && y < w - HAUL ? w - HAUL : y; };
  return Object.assign((x, z) => (caves.clearOf(x, z) ? Math.max(ground.height(x, z), ledges?.top(x, z, y) ?? -Infinity) : caves.footing(x, z, from(x, z), caves.inside(x, y, z))), { water: (x, z) => (caves.inside(x, y, z) ? caves.water(x, z) : undefined) });
};

/** What there is to put a thing down on in a cave at (x, z), for someone with their feet at about y: { y: the floor, mouth: is that in
 *  its mouth?, wet: is it under water?, deep: m }, or null: rock, or not in a cave. The one answer to this: fires, things put down, saves. */
export function caveSpot(caves, x, y, z, most = 2) {
  if (!caves || !Number.isFinite(y) || caves.clearOf(x, z)) return null;
  const f = caves.floor(x, z, y + Math.min(most, 1));
  if (f === null || Math.abs(f - y) > most) return null;
  const under = caves.under(x, f + 0.05, z);
  if (!under || !caves.inside(x, f + 0.05, z, under)) return null;
  const w = caves.water(x, z);
  return { y: f, mouth: under.e === under.c.pieces[0], wet: w !== null && f < w + 0.08, deep: w === null ? 0 : w - f };
}

/** The floor of a cave about height y, as the island tells of its land: { height(x, z) }. */
export const caveFloor = (caves, y) => ({ height: (x, z) => caveSpot(caves, x, y, z)?.y ?? y });

export class Caving {
  /** ground: world/ground.js. The caves come later (`caves`): they're planned while the rest of the island loads. */
  constructor(ground) { this.ground = ground; this.caves = null; this.ledges = null; this.y = 0; this.inside = false; this.day = 1; }

  /** Their feet are at (x, y, z). */
  at(x, y, z) {
    this.y = y;
    const c = this.caves;
    if (!c || c.clearOf(x, z)) { this.inside = false; this.day = 1; return; }
    const under = c.under(x, y, z);
    this.inside = c.inside(x, y, z, under);
    this.day = this.inside ? under.day : 1;
  }

  /** How high they can step or haul themselves from, at (x, z): from the feet, or, in the water, from near the top of it. */
  from(x, z) { const w = this.inside ? this.caves.water(x, z) : null; return w !== null && this.y < w - HAUL ? w - HAUL : this.y; }

  /** How high the ground is at (x, z), for them. */
  height(x, z) {
    const h = this.caves ? this.caves.footing(x, z, this.from(x, z), this.inside) : this.ground.height(x, z);
    return this.ledges && !this.inside ? Math.max(h, this.ledges.top(x, z, this.y)) : h;          // (or that of a ledge on a cliff)
  }

  /** The cave's water at (x, z): how high its top is; null if there's none; undefined out on the land, which has its own. */
  water(x, z) { return this.inside ? this.caves.water(x, z) : undefined; }

  /** They've moved to p from (x, z), on foot or swimming (or `air`: jumping or falling): kept out of the rock. True if it was in the way. */
  step(p, x, z, air) {
    const c = this.caves;
    if (!c || c.clearOf(p.x, p.z)) return false;
    const hit = c.push(p, this.from(p.x, p.z)), to = this.height(p.x, p.z);
    if (!c.allows(p.x, p.z, this.y, to)) { p.x = x; p.z = z; return true; }
    const w = this.water(p.x, p.z) ?? null;
    this.at(p.x, air ? this.y : Math.max(to, w === null ? -Infinity : Math.min(this.y, w - SINK), this.y - 0.5), p.z);
    return hit;
  }

  /** Is there rock here to climb? Not in a cave. */
  get climbs() { return !this.inside; }

  /** Keep the eyes, p, `clear` m from the rock. Adds how far that moved them to `off`. */
  keepOff(p, clear, off) {
    const c = this.caves;
    if (!c || c.clearOf(p.x, p.z)) return;
    const { x, y, z } = p;
    if (c.keepOff(p, clear)) { off.x += p.x - x; off.y += p.y - y; off.z += p.z - z; }
  }

  /** Is the land left out at (x, z), so that it's nothing to keep clear of? */
  open(x, z) { return !!this.caves && this.caves.cut(x, this.ground.height(x, z), z); }
}
