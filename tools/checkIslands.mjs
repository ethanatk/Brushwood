// Checks which islands are remembered, without the game: what counts as a seed, the one the game opens with, and the list
// of those visited, with camps from before there was a list, and whatever is damaged.
//   node tools/checkIslands.mjs
import assert from 'node:assert/strict';
import { FIRST, Islands, ago, anySeed, asSeed } from '../src/game/islands.js';
import { CAMP } from '../src/game/save.js';

/** localStorage, near enough. */
const shop = (had = {}) => {
  const m = new Map(Object.entries(had));
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); }, key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } };
};

for (const [text, seed] of [['1701', 1701], [' 42 ', 42], ['0', 0], ['007', 7], ['999999999', 999999999], ['1234567890', null], ['', null], [null, null], ['-5', null], ['1.5', null], ['1e3', null], ['pine', null]]) assert.equal(asSeed(text), seed, `"${text}"`);
for (let k = 0; k < 1000; k++) assert.notEqual(asSeed(anySeed()), null);

// nothing yet
let isl = new Islands(shop());
assert.equal(isl.home, FIRST);
assert.deepEqual(isl.list(), []);

// camps from before the list, and things that aren't camps
const camp = (day) => JSON.stringify({ v: 1, world: { day } });
const store = shop({ [`${CAMP}1701`]: camp(4), [`${CAMP}42`]: '{spoiled', [`${CAMP}42.unread`]: camp(9), 'camping.pack': '{}', 'camping.options': '{}' });
isl = new Islands(store);
assert.deepEqual(isl.list(), [{ seed: 42, at: null, day: null }, { seed: 1701, at: null, day: 4 }]);

// going about: the last one first, and home
isl.visit(777, 1000); isl.visit(1701, 2000);
assert.equal(isl.home, 1701);
assert.deepEqual(isl.list().map((i) => i.seed), [1701, 777, 42]);
isl.visit(777, 3000);
assert.equal(new Islands(store).home, 777);
assert.deepEqual(isl.list()[0], { seed: 777, at: 3000, day: null });
assert.equal(isl.list()[1].day, 4);

// damaged, or full
store.setItem('camping.islands', '[oops'); store.setItem('camping.home', 'pine');
assert.equal(isl.home, FIRST);
assert.deepEqual(isl.list().map((i) => i.seed), [42, 1701]);
const full = shop(); full.setItem = () => { throw new Error('full'); };
new Islands(full).visit(5);

const now = new Date(2026, 11, 24, 0, 30).getTime();
assert.equal(ago(new Date(2026, 11, 24, 0, 5).getTime(), now), 'today');
assert.equal(ago(new Date(2026, 11, 23, 23, 50).getTime(), now), 'yesterday');
assert.equal(ago(new Date(2026, 11, 3).getTime(), now), 'Dec 3');
assert.equal(ago(new Date(2025, 11, 3).getTime(), now), 'Dec 3, 2025');
console.log('The islands are kept right.');
