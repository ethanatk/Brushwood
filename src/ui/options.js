// Options: how the game looks and handles, kept in this browser. O opens them while playing; the main menu has them too.
// main.js makes each one so (its `apply`); this only keeps them and shows the menu.
import { h, button, check, range } from './ui.js';

const KEY = 'camping.options';
export const DEFAULTS = {
  painted: true,        // the park-poster look (P switches it while playing)
  scale: 1,             // render scale: fewer pixels drawn, then stretched to the window
  shadows: true,
  bloom: true,          // the glow round fires and lights
  fov: 62,              // degrees, top to bottom
  sens: 1,              // mouse speed, times the usual
  invert: false,        // mouse up looks down
  testing: false,       // the testing tools: main.js's panel, and frame rate and position, top left
  sound: true,
  volume: 0.8,
};

const PERCENT = new Set(['scale', 'volume']);      // kept as 0..1, shown as percent

export class Options {
  /** Set .apply(name, value) to make one option so in the game. */
  constructor() {
    this.values = { ...DEFAULTS };
    try {
      const was = JSON.parse(localStorage.getItem(KEY) ?? '{}');
      for (const k of Object.keys(DEFAULTS)) if (typeof was?.[k] === typeof DEFAULTS[k]) this.values[k] = was[k];
    } catch { /* none kept, or spoiled: the defaults */ }
    this.apply = () => {};
    this.shown = {};
  }

  /** Change one: keep it, and (unless only noting what happened elsewhere, as P does) make it so. */
  set(k, v, { quiet = false } = {}) {
    this.values[k] = v;
    try { localStorage.setItem(KEY, JSON.stringify(this.values)); } catch { /* private window: just for now */ }
    if (!quiet) this.apply(k, v);
    this.shown[k]?.show(PERCENT.has(k) ? Math.round(v * 100) : v);
  }

  menu(ui) {
    const v = this.values, s = this.shown;
    const on = (k, label, note) => (s[k] = check({ label, note, value: v[k], onChange: (x) => this.set(k, x) })).el;
    const part = (title, ...kids) => h('section', { class: 'ui-stack options-part' }, h('h3', { class: 'ui-sub' }, title), ...kids);
    this.opened = ui.menu({
      id: 'options', title: 'Options', key: 'KeyO',
      build: (body) => {
        body.append(h('div', { class: 'ui-columns' },
          part('Picture',
            on('painted', 'Painted look', 'The park-poster style. P switches it while you play.'),
            (s.scale = range({ label: 'Render scale', min: 50, max: 100, step: 5, value: Math.round(v.scale * 100), say: (x) => `${x}%`, onChange: (x) => this.set('scale', x / 100) })).el,
            h('p', { class: 'ui-dim ui-small' }, 'Lower draws fewer pixels: smoother on a slow graphics card, softer to look at.'),
            on('shadows', 'Shadows'),
            on('bloom', 'Glow round fires and lights')),
          part('Sound',
            on('sound', 'Sound on'),
            (s.volume = range({ label: 'Volume', min: 0, max: 100, step: 5, value: Math.round(v.volume * 100), say: (x) => `${x}%`, onChange: (x) => this.set('volume', x / 100) })).el),
          part('View and mouse',
            (s.fov = range({ label: 'Field of view', min: 50, max: 90, step: 1, value: v.fov, say: (x) => `${x}°`, onChange: (x) => this.set('fov', x) })).el,
            (s.sens = range({ label: 'Mouse speed', min: 0.25, max: 3, step: 0.05, value: v.sens, say: (x) => `${x.toFixed(2)}×`, onChange: (x) => this.set('sens', x) })).el,
            on('invert', 'Invert looking up and down'),
            on('testing', 'Testing tools', 'Frame rate and position, and a panel for time, weather and looks.'))),
        h('div', { class: 'ui-row options-foot' }, button('Back to the defaults', () => { for (const [k, d] of Object.entries(DEFAULTS)) this.set(k, d); })));
      },
      refresh: () => { for (const [k, part] of Object.entries(s)) part.show(PERCENT.has(k) ? Math.round(v[k] * 100) : v[k]); },
    });
    return this.opened;
  }
}
