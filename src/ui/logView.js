// The logbook on screen (L): a page for each fish there is, with your best of it, and a little chart of where that was.
import { FISH, KINDS, sizeWords } from '../game/fish.js';
import { icon } from '../game/items.js';
import { clock } from '../game/logbook.js';
import { snowed } from '../world/chart.js';
import { h } from './ui.js';

const DOTS = 128, SPAN = 1152;          // the chart: dots across, and m
const SHOWN = 84;                       // px across on the page

/** "Ada", "Ada and Ben", "Ada, Ben and Cy" */
const names = (list) => (list.length < 2 ? list[0] ?? '' : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);

/** log: the Logbook; pool: the workers, for the charts; seed: this island's. */
export function logView({ ui, log, pool, seed }) {
  const charts = new Map();             // 'x,z' → canvas, once drawn

  /** The land round (x, z), a cross on the spot; drawn when the workers have a moment. */
  function chart({ x, z }) {
    const id = `${x},${z}`;
    let c = charts.get(id);
    if (c) return c;
    c = h('canvas', { width: DOTS, height: DOTS, class: 'log-chart', role: 'img', 'aria-label': 'Map of where it was caught' });
    charts.set(id, c);
    pool.run({ type: 'chart', x0: x - SPAN / 2, z0: z - SPAN / 2, size: SPAN, n: DOTS, contour: 40 }, 1).then((r) => {
      if (!r) { charts.delete(id); return; }
      const g = c.getContext('2d'), m = DOTS / 2, k = DOTS / SHOWN;
      g.putImageData(new ImageData(snowed({ bare: r.px, high: r.high, lit: r.lit }, Infinity), DOTS, DOTS), 0, 0);
      g.lineCap = 'round';
      for (const [wide, color] of [[5.5, '#14211d'], [2.6, '#f0a860']]) {
        g.lineWidth = wide * k; g.strokeStyle = color;
        g.beginPath(); for (const s of [1, -1]) { g.moveTo(m - 4 * k, m - 4 * k * s); g.lineTo(m + 4 * k, m + 4 * k * s); } g.stroke();
      }
    });
    return c;
  }

  function page(kind) {
    const e = log.get(kind), f = FISH[kind], pic = h('img', { class: 'log-fish', src: icon(kind), alt: '' });
    if (!e) return h('li', { class: 'log-page none' }, pic, h('div', {}, h('h3', { class: 'ui-title' }, f.name), h('p', { class: 'ui-dim' }, 'Not caught yet'), h('p', { class: 'ui-dim ui-small' }, f.hint)));
    const b = e.best, home = b.seed === seed;
    return h('li', { class: 'log-page' }, pic,
      h('div', {}, h('h3', { class: 'ui-title' }, f.name), h('p', { class: 'log-size' }, sizeWords(kind, b.kg)), h('p', {}, b.place + (home ? '' : `, on island ${b.seed}`)),
        h('p', { class: 'ui-dim ui-small' }, `Day ${b.day + 1}, ${clock(b.hour)}${b.friends.length ? `, with ${names(b.friends)}` : ''}`),
        h('p', { class: 'ui-dim ui-small' }, e.n === 1 ? 'The only one so far' : `Best of ${e.n}`)),
      home && chart(b));
  }

  const count = h('p', { class: 'ui-dim' }), list = h('ul', { class: 'log', tabindex: '0', 'aria-label': 'Fish' });
  const menu = ui.menu({
    id: 'log', title: 'Logbook', key: 'KeyL',
    build: (body) => body.append(h('div', { class: 'ui-stack' }, count, list)),
    refresh: () => {
      count.textContent = log.found ? `Your best of each fish. ${log.found === KINDS.length ? 'You’ve caught every kind there is.' : `${log.found} of ${KINDS.length} kinds so far.`}` : 'Your best of each fish goes in here, whether you keep it or let it go.';
      list.replaceChildren(...KINDS.map(page));
    },
    focus: () => list,
  });
  log.onChange = () => { if (ui.open === menu) menu.refresh(); };
  return menu;
}
