// What the seals, sea lions and sea otters make of the orcas (orcas.js), which in life hunt all three. Nothing is ever caught here, and the orcas take no notice of them.
//
// Each company has its dread (0..1): it comes within seconds when any of the family is near, stays until they're well past, and goes over some minutes. What each kind does about it is
// told where that kind is: the seals come ashore and stay there (seals.js), the sea lions make for their rock and crowd up it (seaLions.js), the otters lie low together (seaOtters.js).
export const NEAR = 280, PAST = 360;    // m: it comes from this near, and stays until this far
export const AFRAID = 0.3;              // how much of it before they do anything
const COMES = 4, GOES = 160;            // s for it to come, and to go again

/** A company's dread, dt s on. at: where it is; whales: [{ x, z }], where the orcas are. */
export function dreads(g, at, whales, dt) {
  let m = 1e9, one = null;
  for (const w of whales) { const d = Math.hypot(w.x - at.x, w.z - at.z); if (d < m) { m = d; one = w; } }
  g.hunted = m < (g.hunted ? PAST : NEAR);
  if (one) g.whale = { x: one.x, z: one.z };
  g.dread = g.hunted ? Math.min((g.dread ?? 0) + dt / COMES, 1) : Math.max((g.dread ?? 0) - dt / GOES, 0);
  return g.dread;
}
/** Is it enough to matter? */
export const afraid = (g) => g.dread > AFRAID;
