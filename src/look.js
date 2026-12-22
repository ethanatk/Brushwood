// How a hiker looks: which of the four bodies (blender/hikers.py), their skin and hair, a hat, and the
// colors of their jacket and pack. Kept in the browser, told to everyone in the game, and checked here
// whichever way it came, so a look from someone else can never be more than one of these choices.

/** Jacket colors: everyone in a game has their own, which is also theirs on the map and their name tag. */
export const COLORS = ['#c0392b', '#2e86c1', '#d68910', '#239b56', '#8e44ad', '#16a085', '#5a2d1e', '#2c3e50', '#b7950b', '#a04000'];
/** Colors that have changed since someone may have chosen them: what each is now. (Rust was all but Red.) */
const NOW = { '#cb4335': COLORS[6] };

export const BODIES = [
  { id: 'a', name: 'Tall, slim' },
  { id: 'b', name: 'Broad, bearded' },
  { id: 'c', name: 'Tall, ponytail' },
  { id: 'd', name: 'Shorter, bob' },
];
export const SKINS = [
  { id: '#f3d5c0', name: 'Very light' }, { id: '#e8bd9c', name: 'Light' }, { id: '#d8a27c', name: 'Light medium' }, { id: '#c48862', name: 'Medium' },
  { id: '#a86f4a', name: 'Medium deep' }, { id: '#8b5637', name: 'Deep' }, { id: '#6c4029', name: 'Very deep' }, { id: '#4b2b1c', name: 'Darkest' },
];
export const HAIRS = [
  { id: '#1c1714', name: 'Black' }, { id: '#3b2719', name: 'Dark brown' }, { id: '#5e3b22', name: 'Brown' }, { id: '#7c3d1f', name: 'Auburn' },
  { id: '#9c7446', name: 'Dark blond' }, { id: '#cba66d', name: 'Blond' }, { id: '#8f8a85', name: 'Grey' },
];
export const HATS = [
  { id: 'none', name: 'None' }, { id: 'bush', name: 'Bush hat' }, { id: 'beanie', name: 'Beanie' }, { id: 'cap', name: 'Cap' },
];
export const PACKS = [
  { id: '#2f4a6b', name: 'Lake' }, { id: '#7a2e26', name: 'Brick' }, { id: '#3d5a34', name: 'Moss' }, { id: '#6b5a3a', name: 'Tan' }, { id: '#2a2c30', name: 'Black' },
];
export const JACKETS = [
  { id: COLORS[0], name: 'Red' }, { id: COLORS[1], name: 'Blue' }, { id: COLORS[2], name: 'Amber' }, { id: COLORS[3], name: 'Green' }, { id: COLORS[4], name: 'Purple' },
  { id: COLORS[5], name: 'Teal' }, { id: COLORS[6], name: 'Rust' }, { id: COLORS[7], name: 'Navy' }, { id: COLORS[8], name: 'Mustard' }, { id: COLORS[9], name: 'Burnt orange' },
];

const KEY = 'camping.hiker';

/** Any look made safe: anything missing or not one of the choices becomes the default for it. */
export function clean(look) {
  const l = look && typeof look === 'object' ? look : {};
  const one = (list, v, d) => (list.some((o) => o.id === v) ? v : d);
  const num = (n, v, d) => (Number.isInteger(v) && v >= 0 && v < n ? v : d);
  return {
    body: one(BODIES, l.body, 'a'),
    skin: num(SKINS.length, l.skin, 2),
    hair: num(HAIRS.length, l.hair, 2),
    hat: one(HATS, l.hat, 'none'),
    pack: num(PACKS.length, l.pack, 0),
    color: one(JACKETS, NOW[l.color] ?? l.color, COLORS[0]),
  };
}

/** The colors a look asks for, as #rrggbb: jacket, skin, hair, pack. */
export const inks = (l) => ({ jacket: l.color, skin: SKINS[l.skin].id, hair: HAIRS[l.hair].id, pack: PACKS[l.pack].id });

export function loadLook() {
  try { return clean(JSON.parse(localStorage.getItem(KEY))); } catch { return clean(null); }
}

export function saveLook(look) {
  try { localStorage.setItem(KEY, JSON.stringify(clean(look))); } catch { /* private browsing: it lasts the visit */ }
}
