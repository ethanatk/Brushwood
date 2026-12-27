// Bones that are turned by hand after the clips have had their say: an animal's neck, as it looks round at someone.
//
// three.js's mixer sets a bone only when the clips have it elsewhere than the frame before. While a movement is held, or simply keeps the neck still,
// that never happens: a turn added on top of it stays, and the next frame adds another, until the head spins round and round. So before the clips
// move them, such bones are put back as the clips last left them.

/** The bones of a figure to be turned by hand, for remix(). */
export const bentOf = (bones) => bones.map((b) => ({ b, was: b.quaternion.clone() }));

/** Have the clips pose the figure anew, with nothing left of the turns by hand. */
export function remix(mixer, bent) {
  for (const j of bent) j.b.quaternion.copy(j.was);
  mixer.update(0);
  for (const j of bent) j.was.copy(j.b.quaternion);
}
