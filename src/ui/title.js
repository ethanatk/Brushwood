// The title screen: the logo by the campfire (loading.js) with the main menu under it. The island goes on loading behind,
// so the time spent choosing takes up the wait instead of adding to it, and the brushstroke under the logo keeps filling.
// Nothing in the world moves until you step in: main.js holds the clock, Bigfoot and saving until enter().
//
// main.js hands over:
//   ready          a promise: the island is drawn and can be played
//   enter()        step into the game
//   net            for hosting and joining (net.js)
//   options        the Options menu (options.js)
//   hiker          the Your hiker menu (hikerMenu.js)
//   heard          a promise: the browser lets the theme song play. Browsers want a click or a key first, so until then there is only
//                  the logo, the fire and "Click or press any key", and the song begins as the menu comes in. null: straight to the menu
//   join           a code to join at once (?join= in the address: on the way to a host whose island had to be built first)
// and calls netChanged() when net's status changes, welcomed() once a host lets us in, and ended(why) if that fails.
import { h, button } from './ui.js';
import { credits } from './credits.js';

const NAME = 'camping.name';
const code6 = /^\d{6}$/;

export class Title {
  constructor({ ready, enter, net, options, hiker, heard = null, join = null, name = null }) {
    Object.assign(this, { ready, net, options, hiker, enterGame: enter });
    this.up = true;
    this.isReady = false;
    ready.then(() => { this.isReady = true; });
    this.root = document.getElementById('loading');
    this.root.tabIndex = -1;                               // a click on the empty screen keeps the keys here, not with the game

    const named = name || localStorage.getItem(NAME) || 'Hiker';
    const nameField = (id) => h('input', { id, class: 'ui-field', maxlength: 16, autocomplete: 'nickname', spellcheck: false, value: named });
    this.status = h('p', { class: 'title-status', role: 'status', 'aria-live': 'polite' });

    // the main menu
    const main = [
      button('Play', () => this.play(), { main: true, wide: true }),
      button('Host a game', () => this.go('host'), { wide: true }),
      button('Join a game', () => this.go('join'), { wide: true }),
      button('Your hiker', () => this.hiker.show(), { wide: true }),
      button('Options', () => this.options.show(), { wide: true }),
      button('Credits', () => this.go('credits'), { wide: true }),
    ];
    this.screens = {
      main: h('nav', { class: 'title-main ui-stack', 'aria-label': 'Main menu' }, ...main),
    };
    // up and down move through it, as in most games
    this.screens.main.addEventListener('keydown', (e) => {
      if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault();      // still held from before
      const step = { ArrowDown: 1, ArrowUp: -1 }[e.key], at = main.indexOf(document.activeElement);
      if (!step || at < 0) return;
      e.preventDefault();
      main[(at + step + main.length) % main.length].focus();
    });

    // before it: something to click, so the song can begin
    this.screens.begin = h('button', { type: 'button', class: 'title-begin', onclick: () => this.begin() }, 'Click or press any key');

    // hosting
    this.hostName = nameField('title-host-name');
    this.hostGo = h('button', { type: 'submit', class: 'ui-button main ui-wide' }, 'Open my island');
    this.screens.host = this.sheet('host', 'Host a game', (e) => { e.preventDefault(); this.host(); },
      h('p', { class: 'ui-dim' }, 'Your own island, opened to friends. You’ll get a 6-digit code to give them.'),
      h('label', { class: 'ui-label', for: 'title-host-name' }, 'Your name'), this.hostName,
      this.hostGo);

    // joining
    this.joinName = nameField('title-join-name');
    this.code = h('input', { id: 'title-code', class: 'ui-field ui-code', inputmode: 'numeric', maxlength: 6, autocomplete: 'off', 'aria-describedby': 'title-code-hint' });
    this.code.addEventListener('input', () => { this.code.value = this.code.value.replace(/\D/g, '').slice(0, 6); });
    this.joinGo = h('button', { type: 'submit', class: 'ui-button main ui-wide' }, 'Join');
    this.screens.join = this.sheet('join', 'Join a game', (e) => { e.preventDefault(); this.join(); },
      h('label', { class: 'ui-label', for: 'title-join-name' }, 'Your name'), this.joinName,
      h('label', { class: 'ui-label', for: 'title-code' }, 'Join code'), this.code,
      h('p', { id: 'title-code-hint', class: 'ui-dim ui-small' }, 'The 6 digits your host gives you.'),
      this.joinGo);

    // whose work is in the game
    this.screens.credits = this.sheet('credits', 'Credits', null, ...credits());
    this.screens.credits.classList.add('title-credits');

    // on the way into someone's game
    this.joiningLine = h('p', {});
    this.screens.joining = h('section', { class: 'ui-panel title-sheet ui-stack', 'aria-labelledby': 'title-joining-h' },
      h('h2', { id: 'title-joining-h', class: 'ui-title' }, 'Joining'), this.joiningLine,
      button('Cancel', () => this.cancel(), { wide: true }));

    // Esc goes back a step
    this.root.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || this.at === 'main' || this.at === 'begin') return;
      e.preventDefault();
      if (this.at === 'joining') this.cancel(); else this.go('main');
    });

    this.menu = h('div', { class: 'title-menu' }, ...Object.values(this.screens), this.status);
    this.root.append(this.menu);
    for (const f of [this.hostName, this.joinName]) f.addEventListener('change', () => this.keepName(f.value));
    if (join) { this.code.value = join; this.join(); } else if (heard) this.wait(heard); else this.go('main');
  }

  /** Only the logo and the fire, till a click anywhere, a key, or the browser letting the song play without one. */
  wait(heard) {
    this.go('begin');
    this.root.addEventListener('pointerdown', () => {
      if (this.at === 'begin') this.root.addEventListener('mousedown', (e) => e.preventDefault(), { once: true });      // or the press would take the keyboard from the menu
      this.begin();
    }, { once: true });
    this.anyKey = (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey || /^(Shift|Control|Alt|Meta|Tab|F\d+)$/.test(e.key)) return;     // the browser's own, or on the way to one
      e.preventDefault();                                  // it isn't also for the button that comes up
      this.begin();
    };
    addEventListener('keydown', this.anyKey, { capture: true });
    heard.then(() => this.begin());
  }

  begin() {
    removeEventListener('keydown', this.anyKey, { capture: true });
    if (!this.up || this.at !== 'begin') return;
    this.screens.main.classList.add('arriving');
    this.go('main');
  }

  /** A form on the panel (or with nothing to submit, just a page), with a way back. */
  sheet(id, title, onsubmit, ...kids) {
    return h(onsubmit ? 'form' : 'section', { class: 'ui-panel title-sheet', 'aria-labelledby': `title-${id}-h`, onsubmit },
      h('header', { class: 'ui-head' }, h('h2', { id: `title-${id}-h`, class: 'ui-title' }, title), button('Back', () => this.go('main'), { bare: true, shortcut: 'Esc' })),
      h('div', { class: 'ui-stack' }, ...kids));
  }

  go(screen) {
    if (this.at === 'main' && this.screens.main.contains(document.activeElement)) this.cameFrom = document.activeElement;     // back to it after
    this.at = screen;
    for (const [k, el] of Object.entries(this.screens)) el.hidden = k !== screen;
    this.busy(false);
    this.say('');
    const first = { begin: this.screens.begin, main: this.cameFrom ?? this.screens.main.firstChild, host: this.hostGo, join: this.code.value ? this.joinGo : this.code, joining: this.screens.joining.querySelector('button'), credits: this.screens.credits.querySelector('button') }[screen];
    first?.focus();
  }

  keepName(v) {
    const n = v.trim().slice(0, 16) || 'Hiker';
    try { localStorage.setItem(NAME, n); } catch { /* fine */ }
    this.hostName.value = this.joinName.value = n;
    const inGame = document.getElementById('net-name');     // the Play together panel's own field
    if (inGame) inGame.value = n;
    return n;
  }

  say(text) { this.status.textContent = text; }

  /** While waiting on something: the buttons can't be pressed twice. */
  busy(on) { for (const b of this.menu.querySelectorAll('button:not(.bare), input')) if (!this.screens.joining.contains(b)) b.disabled = on; }

  /** Wait for the island, saying so if it isn't there yet. */
  async whenReady() {
    if (this.isReady) return;
    this.say('Getting the island ready…');
    await this.ready;
  }

  async play() {
    this.busy(true);
    await this.whenReady();
    this.enter();
  }

  async host() {
    const name = this.keepName(this.hostName.value);
    this.busy(true);
    await this.whenReady();
    this.say('Opening your island to friends…');
    try { await this.net.host(name); } catch (e) { this.busy(false); this.say(`Couldn’t open a game: ${e.message}.`); return; }
    this.enter();
  }

  async join() {
    const code = this.code.value.trim(), name = this.keepName(this.joinName.value);
    if (!code6.test(code)) { this.go('join'); this.say('A join code is 6 digits.'); this.code.focus(); return; }
    this.go('joining');
    this.joiningLine.textContent = `Game ${code}`;
    this.say('');
    this.joinCode = code;
    await this.whenReady();
    if (this.at !== 'joining' || this.joinCode !== code) return;     // cancelled meanwhile
    this.net.join(code, name).catch((e) => this.ended(`Couldn’t join: ${e.message}.`));
  }

  cancel() {
    this.joinCode = null;
    if (this.net.role === 'client') this.net.leave(true);
    this.go('join');
  }

  // ---------------------------------------------------------------- from main.js
  netChanged() { if (this.up && this.at === 'joining' && this.net.status) this.say(this.net.status); }
  welcomed() { if (this.up) this.enter(); }
  ended(why) {
    if (!this.up || this.at !== 'joining') return;
    this.joinCode = null;
    this.go('join');
    this.say(why);
  }

  enter() {
    if (!this.up) return;
    this.up = false;
    this.menu.remove();
    this.enterGame();
  }
}
