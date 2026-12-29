import { STILL, holding } from './fish.js';
import { waterAt } from './swim.js';

/** The water at (x, z) as fishing has it: waterAt() (swim.js), and what fish see in it (holding(), fish.js). herring(x, z): 0..1, how thick with spawning herring it is there (herringSpawn.js). */
export function fishingWater(island, ground, herring = () => 0) {
  return (x, z) => {
    const w = waterAt(island, x, z, {}, ground);
    if (ground?.water?.(x, z) !== undefined) {                                  // in a cave: none where its rock comes up through it, or under a wall
      if (w.depth > 0 && ground.rock(x, w.level + 0.1, z)) { w.depth = 0; w.ground = w.level + 0.1; }
      return Object.assign(w, STILL, { river: false });
    }
    const { depth, ...more } = holding(island.sample(x, z)); return Object.assign(w, more, { herring: more.sea ? herring(x, z) : 0 });
  };
}
