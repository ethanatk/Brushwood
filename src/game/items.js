// Everything a player can carry. To add an item: an entry here, its icon in assets/icons/<id>.png,
// and, if it can lie on the ground, its model (blender/wood.py makes both).
//   stack   how many share one slot of the pack
//   fuel    how long it burns, as fires.js counts it (HOURS_EACH in-game hours to 1)
//   kindling  catches easily enough to light a fire with
//   models  its shapes on the ground: <model file>.glb, objects <id>_0, <id>_1 …
export const ITEMS = {
  stick: { name: 'Stick', plural: 'Sticks', stack: 12, fuel: 0.5, kindling: true, looks: 2, about: 'Dry and easy to light. A handful will start a fire.' },
  log: { name: 'Log', plural: 'Logs', stack: 3, fuel: 4, looks: 2, about: 'Heavy, and slow to catch, but it burns for hours.' },
  driftwood: { name: 'Driftwood', plural: 'Driftwood', stack: 8, fuel: 1, kindling: true, looks: 2, about: 'Bleached by salt and sun. Burns fast and bright.' },
};

export const isItem = (id) => typeof id === 'string' && Object.hasOwn(ITEMS, id);
export const icon = (id) => `assets/icons/${id}.png`;
/** "Stick", "3 Sticks" */
export const label = (id, n = 1) => (n === 1 ? ITEMS[id].name : `${n} ${ITEMS[id].plural}`);
