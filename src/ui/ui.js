// The game's interface kit. Every menu and on-screen panel is built from this and ui.css, so they
// look alike, and all deal with the mouse, the keyboard and Esc the same way.
//
// To add a menu:
//
//   const fire = ui.menu({
//     id: 'fire', title: 'Campfire', key: 'KeyG',
//     build: (body) => { body.append(meter({ label: 'Fuel', value: 3, max: 8 }), button('Add wood', feed, { main: true })); },
//     refresh: () => { … },      // each time it opens, and whenever you call fire.refresh()
//     focus: () => element,      // where the keyboard starts (else the first thing in it)
//   });
//
// That gives it the poster panel, a title and close button, its key, and Esc or a click outside to
// close. Opening it lets go of the mouse and stops the player walking; closing gives the mouse back.
// Only one menu is open at a time.
//
//   ui.dock({ el, key })      a side panel that leaves the game running
//   ui.onEsc()                Esc, with no menu open; / lets go of the mouse, or takes it back
//   ui.toast(text, { icon })  a line that comes and goes; ui.no() the same, for what can't be done
//   ui.prompt.show({ … })     what a key would do to the thing you're looking at
//   h, button, card, key, keys, meter, swatches, choice, check, range, SlotGrid   the parts
//
// A menu may also have   aside: true   to stand at the side and leave the view clear, for things you
// want to watch change; and   gate: () => bool   asked before its key opens it.

/** Make an element: h('p', { class: 'ui-dim' }, 'text', otherElement). on* are listeners. */
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && k !== 'list' && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.filter((x) => x !== null && x !== undefined && x !== false));
  return el;
}

const KEY_NAMES = { Escape: 'Esc', Space: 'Space', ShiftLeft: 'Shift' };
export const keyName = (code) => KEY_NAMES[code] ?? code.replace(/^(Key|Digit|Arrow)/, '');
export const key = (name) => h('kbd', { class: 'ui-key' }, name);

/** A list of keys and what they do: keys([[['W', 'A'], 'Move'], …]) */
export const keys = (rows) => h('dl', { class: 'ui-keys' }, ...rows.flatMap(([names, what]) => [h('dt', {}, ...names.map(key)), h('dd', {}, what)]));

/** main: the thing this screen is for. bare: no box. shortcut: a key shown inside it. */
export function button(text, onclick, { main, bare, wide, shortcut, label } = {}) {
  return h('button', { type: 'button', class: ['ui-button', main && 'main', bare && 'bare', wide && 'ui-wide'].filter(Boolean).join(' '), 'aria-label': label, onclick }, text, shortcut && key(shortcut));
}

/** One of a few things to pick, as a big button: a picture (an element, or none) beside its title, with a line or two under it.
 *  shortcut: a key shown by the title. Returns { el, say(text, note) } to change the lines. */
export function card({ title, text = '', note = '', art = null, shortcut, onclick }) {
  const line = h('span', { class: 'ui-dim' }, text), more = h('span', { class: 'ui-dim ui-small' }, note);
  const el = h('button', { type: 'button', class: 'ui-card', onclick },
    art && h('span', { class: 'ui-card-art', 'aria-hidden': 'true' }, art), h('span', { class: 'ui-card-title' }, title, shortcut && key(shortcut)), line, more);
  return { el, say: (t, n = '') => { line.textContent = t; more.textContent = n; } };
}

/** How much of something, as pips out of max. */
export function meter({ label, value, max }) {
  return h('div', { class: 'ui-meter', role: 'img', 'aria-label': `${label}: ${value} of ${max}` },
    label && h('span', { class: 'ui-dim' }, label), h('span', { class: 'pips' }, ...Array.from({ length: max }, (_, k) => h('i', { class: k < value ? 'on' : '' }))));
}

/** A choice of colors: options [{ id: '#rrggbb', name }], and (other: its name) one of the player's own.
 *  small: a row of little ones under their label, cols to a row, for a screen with several.
 *  Returns { el, show(color), focus() }. Arrow keys move between them, as in any set of radio buttons. */
export function swatches({ label, options, other, onPick, small = false, cols }) {
  const name = `sw-${label.replace(/\W/g, '')}`, said = h('span', { class: 'ui-dim', 'aria-hidden': 'true' });
  const dots = options.map((o) => {
    const input = h('input', { type: 'radio', name, value: o.id, 'aria-label': o.name, onchange: () => { onPick(o.id); show(o.id); } });
    return { o, input, el: h('label', { class: 'ui-swatch', title: o.name, style: `--swatch: ${o.id}` }, input) };
  });
  const free = other && h('input', { type: 'color', class: 'ui-swatch-any', 'aria-label': other, title: other, oninput: (e) => show(e.target.value), onchange: (e) => onPick(e.target.value) });
  const grid = h('div', { class: `ui-swatches${small ? ' small' : ''}`, role: 'radiogroup', 'aria-label': label, style: cols && `--cols: ${cols}` }, ...dots.map((d) => d.el));
  const el = small
    ? h('div', {}, h('div', { class: 'ui-row ui-pick-head' }, h('h3', { class: 'ui-sub', 'aria-hidden': 'true' }, label), said), grid)
    : h('div', {}, grid, h('div', { class: 'ui-row ui-swatch-row' }, said, free && h('label', { class: 'ui-row ui-swatch-other' }, h('span', { class: 'ui-dim' }, other), free)));
  function show(color) {
    const is = dots.find((d) => d.o.id === color);
    dots.forEach((d) => { d.input.checked = d === is; });
    if (free) free.value = color;
    said.textContent = is ? is.o.name : 'Your own';
  }
  return { el, show, focus: () => (dots.find((d) => d.input.checked) ?? dots[0]).input };
}

/** One of a few things, by name: options [{ id, name }], drawn as buttons, cols to a row.
 *  Returns { el, show(id), focus() }. Arrow keys move between them, as in any set of radio buttons. */
export function choice({ label, options, onPick, cols = 2 }) {
  const name = `ch-${label.replace(/\W/g, '')}`;
  const all = options.map((o) => {
    const input = h('input', { type: 'radio', name, value: o.id, onchange: () => { onPick(o.id); show(o.id); } });
    return { o, input, el: h('label', {}, input, o.name) };
  });
  const el = h('div', {}, h('h3', { class: 'ui-sub', 'aria-hidden': 'true' }, label),
    h('div', { class: 'ui-choice', role: 'radiogroup', 'aria-label': label, style: `--cols: ${cols}` }, ...all.map((a) => a.el)));
  function show(id) { for (const a of all) a.input.checked = a.o.id === id; }
  return { el, show, focus: () => (all.find((a) => a.input.checked) ?? all[0]).input };
}

/** On or off, with its words beside it. Returns { el, show(on) }. */
export function check({ label, value, onChange, note }) {
  const input = h('input', { type: 'checkbox', checked: !!value, onchange: (e) => onChange(e.target.checked) });
  const el = h('label', { class: 'ui-check' }, input, h('span', {}, label, note && h('span', { class: 'ui-dim ui-small ui-note' }, note)));
  return { el, show: (on) => { input.checked = !!on; } };
}

/** A slider: label above, the value said beside it by say(v). Returns { el, show(v) }. */
export function range({ label, min, max, step, value, say = String, onChange }) {
  const id = `rg-${label.replace(/\W/g, '')}`, out = h('output', { for: id, class: 'ui-dim' });
  const input = h('input', {
    id, type: 'range', class: 'ui-range', min, max, step, value,
    oninput: (e) => { const v = Number(e.target.value); out.textContent = say(v); input.setAttribute('aria-valuetext', say(v)); onChange(v); },
  });
  const el = h('div', { class: 'ui-ranged' }, h('div', { class: 'ui-row ui-range-head' }, h('label', { for: id }, label), out), input);
  const show = (v) => { input.value = v; out.textContent = say(v); input.setAttribute('aria-valuetext', say(v)); };
  show(value);
  return { el, show };
}

/** Is this key press going into a text field? Then it isn't for the game. */
export const typing = (e) => (e.target instanceof HTMLInputElement && e.target.type !== 'radio') || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement;

/** Squares holding things, one of them chosen. Click or arrow keys to choose; drag, or Shift and an
 *  arrow, to move. show() takes [{ icon, name, n } | null] and which one is chosen. */
export class SlotGrid {
  constructor({ count, cols = 4, label, numbered = false, onSelect = () => {}, onMove = null }) {
    this.cols = cols; this.things = []; this.was = [];
    this.slots = Array.from({ length: count }, (_, k) => {
      const el = h('button', { type: 'button', class: 'ui-slot', onclick: () => onSelect(k) });
      if (onMove) {
        el.addEventListener('dragstart', (e) => { if (!this.things[k]) { e.preventDefault(); return; } this.from = k; e.dataTransfer.setData('text/plain', this.things[k].name); e.dataTransfer.effectAllowed = 'move'; });
        el.addEventListener('dragover', (e) => { if (this.from === undefined) return; e.preventDefault(); el.classList.add('over'); });
        el.addEventListener('dragleave', () => el.classList.remove('over'));
        el.addEventListener('drop', (e) => { e.preventDefault(); el.classList.remove('over'); if (this.from === undefined) return; onMove(this.from, k); el.focus(); });
        el.addEventListener('dragend', () => { this.from = undefined; });
      }
      return el;
    });
    this.numbered = numbered;
    this.el = h('div', { class: 'ui-slots', role: 'group', 'aria-label': label, style: `--cols: ${cols}` }, ...this.slots);
    this.el.addEventListener('keydown', (e) => {
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols }[e.key];
      const at = this.slots.indexOf(document.activeElement), to = at + step;
      if (!step || at < 0) return;
      e.preventDefault();
      if (to < 0 || to >= count) return;
      if (e.shiftKey && onMove) onMove(at, to); else onSelect(to);
      this.slots[to].focus();
    });
    this.draggable = !!onMove;
  }

  show(things, chosen) {
    this.things = things;
    this.slots.forEach((el, k) => {
      const t = things[k], was = this.was[k];
      el.setAttribute('aria-pressed', String(k === chosen));
      el.tabIndex = k === chosen ? 0 : -1;
      if (was !== undefined && was?.name === t?.name && was?.n === t?.n) return;
      el.setAttribute('aria-label', `Slot ${k + 1}: ${t ? `${t.name}, ${t.n}` : 'empty'}`);
      el.draggable = this.draggable && !!t;
      el.replaceChildren(...[
        t && h('img', { src: t.icon, alt: '' }), t?.n > 1 && h('span', { class: 'n' }, String(t.n)), this.numbered && h('span', { class: 'key' }, String(k + 1)),
      ].filter(Boolean));
      // a little jump when something is added
      if (was !== undefined && t && t.n > (was?.name === t.name ? was.n : 0)) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
      this.was[k] = t ? { name: t.name, n: t.n } : null;
    });
  }
}

/** What a key would do to the thing you're looking at, shown beside it. */
class Prompt {
  constructor() { this.el = h('div', { class: 'ui-prompt', hidden: true }); this.said = ''; }
  /** k: the key's name, or null for just the words; (x, y) on screen, in pixels.
   *  more: something to show after the words (a meter, say); note: quieter words after that */
  show({ k, text, more, note, x, y }) {
    const said = `${k}|${text}|${more?.outerHTML}|${note}`;
    if (said !== this.said) { this.said = said; this.el.replaceChildren(...[k && key(k), h('span', {}, text), more, note && h('span', { class: 'ui-dim ui-small' }, note)].filter(Boolean)); this.el.style.paddingLeft = k ? '' : '10px'; }
    this.el.hidden = false;
    if (this.above?.childElementCount) {                    // not under what's being said in passing
      const r = this.above.getBoundingClientRect();
      if (Math.abs(x - (r.left + r.right) / 2) < (r.width + this.el.offsetWidth) / 2 && y > r.top - 6 && y - this.el.offsetHeight < r.bottom) y = r.top - 6;
    }
    this.el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`;
  }
  hide() { this.el.hidden = true; }
}

export class UI {
  /** canvas: what the mouse belongs to while playing. onPause(on): a menu opened or closed. */
  constructor({ canvas, onPause = () => {} }) {
    Object.assign(this, { canvas, onPause });
    this.onNo = () => {};                                 // the player was told no()
    this.open = null;                                     // the menu that is open
    this.keys = new Map();                                // key code → what opens with it (or the character, for one that moves about between keyboards)
    this.onEsc = () => {};                                // Esc, with no menu open
    this.letting = false;                                 // we are letting go of the mouse ourselves
    this.prompt = new Prompt();
    this.toasts = h('div', { class: 'ui-toasts', role: 'status', 'aria-live': 'polite' });
    this.lines = new Map();
    this.prompt.above = this.toasts;
    document.body.append(this.prompt.el, this.toasts);
    addEventListener('keydown', (e) => {
      if (typing(e) || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Escape') { if (!this.open) { e.preventDefault(); this.onEsc(); } return; }      // (an open menu closes by itself)
      const it = this.keys.get(e.code) ?? this.keys.get(e.key);
      if (!it || (this.open && this.open !== it)) return;
      e.preventDefault();
      it.toggle();
    });
    // while the game has the mouse, the browser keeps Esc to itself: all we see is that the mouse has been let go
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement) return;
      if (this.letting) { this.letting = false; return; }
      setTimeout(() => { if (!this.open && !document.pointerLockElement && document.hasFocus()) this.onEsc(); }, 50);      // (not if it's another window that took it)
    });
    this.keys.set('/', { toggle: () => { if (document.pointerLockElement === canvas) { this.freeMouse(); this.toast('Press / or click to look around again.', { id: 'mouse' }); } else this.takeMouse(); } });
  }

  get busy() { return this.open !== null; }

  menu({ id, title, key: code, build, refresh = () => {}, focus = () => null, aside = false, gate = () => true }) {
    const body = h('div', { class: 'ui-body' });
    const el = h('dialog', { id: `menu-${id}`, class: `ui-panel ui-menu${aside ? ' ui-aside' : ''}`, 'aria-labelledby': `menu-${id}-title` },
      h('header', { class: 'ui-head' }, h('h2', { id: `menu-${id}-title`, class: 'ui-title' }, title),
        button('Close', () => menu.close(), { bare: true, shortcut: 'Esc' })), body);
    const menu = {
      el, body, refresh,
      from: null,                                         // the menu it was opened from, to go back to
      /** back: a menu to go back to on closing. mouse: the game gets the mouse after, whoever has it now. */
      show: ({ back = null, again = false, mouse = false } = {}) => {
        if (!again) menu.from = back;
        this.hadMouse = mouse || document.pointerLockElement === this.canvas || ((again || !!this.open) && this.hadMouse);
        const was = this.open;
        this.open = null;
        was?.el.close();                                  // put aside, not closed: nothing goes back to the game
        this.freeMouse();
        this.open = menu;
        this.prompt.hide();
        this.onPause(true);
        refresh();
        el.showModal();                                   // the browser keeps focus inside, and the page behind out of reach
        focus()?.focus();
      },
      close: () => { el.close(); closed(); },
      toggle: () => { if (this.open === menu) menu.close(); else if (gate()) menu.show(); },
    };
    const closed = () => {
      if (this.open !== menu) return;
      this.open = null;
      const back = menu.from;
      menu.from = null;
      if (back) { back.show({ again: true }); return; }
      this.onPause(false);
      if (this.hadMouse) this.takeMouse();
    };
    el.addEventListener('close', () => { if (!el.open) closed(); });      // by Esc: the browser does that, and says so a frame later
    el.addEventListener('mousedown', (e) => {             // outside it
      if (e.target !== el) return;
      const r = el.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) menu.close();
    });
    build(body, menu);
    document.body.append(el);
    if (code) this.keys.set(code, menu);
    return menu;
  }

  /** A side panel, shown and hidden by its key. */
  dock({ el, key: code }) {
    const dock = { el, toggle: () => { el.hidden = !el.hidden; } };
    el.classList.add('ui-panel', 'ui-dock');
    if (code) this.keys.set(code, dock);
    return dock;
  }

  /** Close whatever is open, and don't go back to what it was opened from. */
  shut() { if (this.open) { this.open.from = null; this.open.close(); } }

  /** Give the mouse back to the game. The browser may refuse (just after Esc, say); then a click does it. */
  takeMouse() {
    const click = () => { if (!this.open) this.toast('Click to look around.', { id: 'mouse' }); };
    try { this.canvas.requestPointerLock()?.catch?.(click); } catch { click(); }
  }

  /** Let go of the mouse, if the game has it. */
  freeMouse() { if (document.pointerLockElement === this.canvas) { this.letting = true; document.exitPointerLock(); } }

  /** Say in passing that something can't be done. */
  no(text, how) { this.toast(text, how); this.onNo(); }

  /** Say something in passing. With `sum`, repeats of the same line add up instead of piling up:
   *  toast((n) => `+${n} Sticks`, { id: 'stick', sum: 1 }) */
  toast(text, { icon, id = text, sum = 1, time = 2200 } = {}) {
    let line = this.lines.get(id);
    if (!line) {
      line = { n: 0, text: h('span') };
      line.el = h('div', { class: 'ui-toast' }, icon && h('img', { src: icon, alt: '' }), line.text);
      this.lines.set(id, line);
      this.toasts.append(line.el);
      while (this.toasts.children.length > 3) this.toasts.firstChild.remove();
    }
    line.n += sum;
    line.text.textContent = typeof text === 'function' ? text(line.n) : text;
    clearTimeout(line.timer);
    line.el.classList.remove('going');
    line.timer = setTimeout(() => {
      line.el.classList.add('going');
      line.timer = setTimeout(() => { line.el.remove(); if (this.lines.get(id) === line) this.lines.delete(id); }, 320);
    }, time);
  }
}
