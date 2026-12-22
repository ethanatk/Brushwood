// The pack on screen: the bar along the bottom while playing, and the pack menu (I).
import { ITEMS, icon, label } from '../game/items.js';
import { SlotGrid, button, h, meter } from './ui.js';

const FUELS = Object.values(ITEMS).map((i) => i.fuel).filter(Boolean), PIP = Math.min(...FUELS);        // one pip: what the poorest wood is worth

/** drop(slot, n): put n from a slot on the ground. */
export function packView({ ui, pack, drop }) {
  const n = pack.slots.length;
  const things = () => pack.slots.map((s) => s && { icon: icon(s.item), name: ITEMS[s.item].name, n: s.n });

  const bar = new SlotGrid({ count: n, cols: n, label: 'Pack', numbered: true, onSelect: (k) => { pack.select(k); document.activeElement?.blur(); } });
  bar.el.classList.add('ui-bar');
  document.body.append(bar.el);

  const grid = new SlotGrid({ count: n, cols: 4, label: 'Pack', onSelect: (k) => pack.select(k), onMove: (a, b) => pack.move(a, b) });
  const about = h('div', { class: 'pack-about ui-stack', 'aria-live': 'polite' });
  const one = button('Drop one', () => drop(pack.selected, 1), { shortcut: 'Q' });
  const all = button('Drop all', () => drop(pack.selected, Infinity));
  const menu = ui.menu({
    id: 'pack', title: 'Pack', key: 'KeyI',
    build: (body) => body.append(
      h('div', { class: 'pack' }, grid.el, h('div', { class: 'pack-side' }, about, h('div', { class: 'ui-row' }, one, all))),
      h('p', { class: 'pack-hint ui-dim ui-small' }, 'Drag to rearrange, or hold Shift and press an arrow key.')),
    refresh: () => { draw(); },
    focus: () => grid.slots[pack.selected],
  });

  function draw() {
    const list = things(), s = pack.slots[pack.selected];
    bar.show(list, pack.selected);
    grid.show(list, pack.selected);
    one.disabled = all.disabled = !s;
    const it = s && ITEMS[s.item];
    about.replaceChildren(...(it
      ? [h('h3', { class: 'ui-title' }, label(s.item, s.n)), h('p', {}, it.about), it.fuel && meter({ label: 'Fuel', value: it.fuel / PIP, max: Math.max(...FUELS) / PIP })].filter(Boolean)
      : [h('h3', { class: 'ui-title ui-dim' }, 'Empty'), h('p', { class: 'ui-dim' }, pack.slots.some(Boolean) ? 'Nothing in this slot.' : 'Look for sticks under the trees, and driftwood on the beach.')]));
  }
  pack.onChange = draw;
  draw();
  return menu;
}
