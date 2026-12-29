// Everything a player can carry. To add an item: an entry here, its icon in assets/icons/<id>.png,
// and, if it can lie on the ground, its model (blender/wood.py makes both).
//   stack   how many share one slot of the pack
//   fuel    how long it burns, as fires.js counts it (HOURS_EACH in-game hours to 1)
//   kindling  catches easily enough to light a fire with
//   looks   how many shapes it has on the ground: objects <id>_0, <id>_1 … in wood.glb
//   proper  its name keeps its capitals within a sentence
//   fish    it's one of the fish (fish.js): its shape is in fishing.glb (blender/fishing.py makes both, and the icon)
export const ITEMS = {
  stick: { name: 'Stick', plural: 'Sticks', stack: 12, fuel: 0.5, kindling: true, looks: 2, about: 'Dry and easy to light. A handful will start a fire.' },
  log: { name: 'Log', plural: 'Logs', stack: 3, fuel: 4, looks: 2, about: 'Heavy, and slow to catch, but it burns for hours.' },
  driftwood: { name: 'Driftwood', plural: 'Driftwood', stack: 8, fuel: 1, kindling: true, looks: 2, about: 'Bleached by salt and sun. Burns fast and bright.' },
  cutthroat: { name: 'Cutthroat trout', plural: 'Cutthroat trout', stack: 4, fish: true, looks: 1, about: 'Named for the red slash under its jaw. Keeps to the edges of the lakes, and to small streams.' },
  dolly: { name: 'Dolly Varden', plural: 'Dolly Varden', proper: true, stack: 4, fish: true, looks: 1, about: 'A char with pale spots, from the deeper water. Some grow very big.' },
  steelhead: { name: 'Steelhead', plural: 'Steelhead', stack: 2, fish: true, looks: 1, about: 'A rainbow trout that went to sea and came home. Only in the bigger rivers.' },
  rockfish: { name: 'Copper rockfish', plural: 'Copper rockfish', stack: 4, fish: true, looks: 1, about: 'All spines and copper. Lives among the rocks where the coast drops into the sea.' },
  lingcod: { name: 'Lingcod', plural: 'Lingcod', stack: 2, fish: true, looks: 1, about: 'Mostly mouth. Lies in wait in the deeper rocks, for rockfish.' },
  halibut: { name: 'Halibut', plural: 'Halibut', stack: 1, fish: true, looks: 1, about: 'A flatfish from the floor of the deep sea, with both eyes on its upper side. Supper for everyone.' },
  char: { name: 'Cave char', plural: 'Cave char', stack: 4, fish: true, looks: 1, about: 'Pale as candle wax. Its kind have lived in the dark since the ice went, and nowhere else.' },
  herring: { name: 'Herring', plural: 'Herring', stack: 8, fish: true, looks: 1, about: 'Small, silver and rich. Half the coast has come to eat it.' },
};

export const isItem = (id) => typeof id === 'string' && Object.hasOwn(ITEMS, id);
export const icon = (id) => `assets/icons/${id}.png`;
/** "Stick", "3 Sticks" */
export const label = (id, n = 1) => (n === 1 ? ITEMS[id].name : `${n} ${ITEMS[id].plural}`);
