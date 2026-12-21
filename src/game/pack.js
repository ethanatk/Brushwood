// What one player carries: a few slots, each holding a stack of one item. No weight, no grid.
import { ITEMS, isItem } from './items.js';

export const SLOTS = 8;

export class Pack {
  constructor(size = SLOTS) {
    this.slots = Array(size).fill(null);     // { item, n } or null
    this.selected = 0;
    this.onChange = () => {};
  }

  /** How many more of an item would fit. */
  room(item) {
    const { stack } = ITEMS[item];
    return this.slots.reduce((n, s) => n + (!s ? stack : s.item === item ? stack - s.n : 0), 0);
  }

  count(item) { return this.slots.reduce((n, s) => n + (s?.item === item ? s.n : 0), 0); }

  /** Put n in, filling stacks already begun first. Returns how many didn't fit. */
  add(item, n) {
    const { stack } = ITEMS[item];
    for (const begun of [true, false]) {
      for (let k = 0; k < this.slots.length && n > 0; k++) {
        const s = this.slots[k];
        if (begun ? s?.item !== item : s) continue;
        const put = Math.min(n, stack - (s?.n ?? 0));
        if (put > 0) { this.slots[k] = { item, n: (s?.n ?? 0) + put }; n -= put; }
      }
    }
    this.onChange();
    return n;
  }

  /** Take up to n out of one slot. Returns what came out, { item, n }, or null. */
  takeFrom(k, n = 1) {
    const s = this.slots[k];
    if (!s) return null;
    const out = { item: s.item, n: Math.min(n, s.n) };
    this.slots[k] = s.n > out.n ? { item: s.item, n: s.n - out.n } : null;
    this.onChange();
    return out;
  }

  /** Move a stack: onto the same item it tops it up, onto anything else the two change places. */
  move(from, to) {
    const a = this.slots[from], b = this.slots[to];
    if (from === to || !a) return;
    if (b?.item === a.item) {
      const put = Math.min(a.n, ITEMS[a.item].stack - b.n);
      this.slots[to] = { item: b.item, n: b.n + put };
      this.slots[from] = a.n > put ? { item: a.item, n: a.n - put } : null;
    } else { this.slots[to] = a; this.slots[from] = b; }
    this.selected = to;
    this.onChange();
  }

  save() { return { slots: this.slots, selected: this.selected }; }

  load(s) {
    if (!Array.isArray(s?.slots)) return;
    this.slots = this.slots.map((_, k) => { const t = s.slots[k]; return isItem(t?.item) && Number.isInteger(t.n) && t.n > 0 ? { item: t.item, n: Math.min(t.n, ITEMS[t.item].stack) } : null; });
    this.select(Number.isInteger(s.selected) ? s.selected : 0);
  }

  select(k) {
    this.selected = ((k % this.slots.length) + this.slots.length) % this.slots.length;
    this.onChange();
  }
}
