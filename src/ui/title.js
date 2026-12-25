// The title screen: the logo by the campfire (loading.js) with the main menu under it. The island goes on loading behind,
// so the time spent choosing takes up the wait instead of adding to it, and the brushstroke under the logo keeps filling.
// Nothing in the world moves until you step in: main.js holds the clock, Bigfoot and saving until enter().
//
// main.js hands over:
//   ready          a promise: the island is drawn and can be played
//   enter()        step into the game
//   net            for hosting and joining (net.js)
//   islands        the ones you've been to (islands.js)
//   seed           the island being loaded, and sailTo(seed): load another instead, and step onto it
//   home()         load your own island instead of this one: a friend's, whose game we didn't get into
//   arriving       it was picked here a moment ago, before the page loaded again: step onto it as soon as it's ready
//   options        the Options menu (options.js)
//   hiker          the Your hiker menu (hikerMenu.js)
//   heard          a promise: the browser lets the theme song play. Browsers want a click or a key first, so until then there is only
//                  the logo, the fire and "Click or press any key", and the song begins as the menu comes in. null: straight to the menu
//   join           a code to join at once (?join= in the address: on the way to a host whose island had to be built first)
// and calls netChanged() when net's status changes, welcomed() once a host lets us in, and ended(why) if that fails.
import { h, button } from './ui.js';
import { credits } from './credits.js';
import { DIGITS, FIRST, ago, anySeed, asSeed } from '../game/islands.js';

const NAME = 'camping.name';
const code6 = /^\d{6}$/;

export class Title {
  constructor({ ready, enter, net, islands, seed, sailTo, home, arriving = false, options, hiker, heard = null, join = null, name = null }) {
    Object.assign(this, { ready, net, islands, seed, sailTo, home, options, hiker, enterGame: enter });
    this.up = true;
    this.visiting = !!join && seed !== islands.home;        // a friend's island is behind the menu, not yours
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
      button('Islands', () => this.go('islands'), { wide: true }),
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

    // which island: any seed, or one you've been to
    this.seedField = h('input', { id: 'title-seed', class: 'ui-field ui-code', inputmode: 'numeric', maxlength: DIGITS, autocomplete: 'off', value: String(FIRST), 'aria-describedby': 'title-seed-hint' });
    this.seedField.addEventListener('input', () => { this.seedField.value = this.seedField.value.replace(/\D/g, ''); });
    this.seedGo = h('button', { type: 'submit', class: 'ui-button main ui-wide' }, 'Go to this island');
    this.visited = h('ul', { class: 'islands', 'aria-labelledby': 'title-visited-h' });
    this.visitedPart = h('div', {}, h('h3', { id: 'title-visited-h', class: 'ui-sub' }, 'Islands you’ve visited'), this.visited);
    this.screens.islands = this.sheet('islands', 'Islands', (e) => { e.preventDefault(); this.pick(asSeed(this.seedField.value)); },
      h('div', { class: 'ui-stack' }, h('label', { class: 'ui-label', for: 'title-seed' }, 'Island seed'),
        h('div', { class: 'ui-row' }, this.seedField, button('Random', () => { this.seedField.value = String(anySeed()); this.say(''); this.seedGo.focus(); })),
        h('p', { id: 'title-seed-hint', class: 'ui-dim ui-small' }, `Every number is a different island. ${FIRST} is the default. Your pack and logbook come with you, and each island keeps its own camp.`),
        this.seedGo),
      this.visitedPart);
    this.screens.islands.classList.add('title-islands');

    // on the way to one
    this.screens.arriving = h('section', { class: 'ui-panel title-sheet ui-stack', 'aria-labelledby': 'title-arriving-h' },
      h('h2', { id: 'title-arriving-h', class: 'ui-title' }, `Island ${seed}`), h('p', {}, 'You’ll step ashore as soon as it’s ready.'),
      button('Main menu', () => this.go('main'), { wide: true }));

    // hosting
    this.hostName = nameField('title-host-name');
    this.hostGo = h('button', { type: 'submit', class: 'ui-button main ui-wide' }, 'Open my island');
    this.screens.host = this.sheet('host', 'Host a game', (e) => { e.preventDefault(); this.host(); },
      h('p', { class: 'ui-dim' }, `Your island, ${seed}, opened to friends. You’ll get a 6-digit code to give them.`),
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
    if (join) { this.code.value = join; this.join(); } else if (arriving) this.arrive(); else if (heard) this.wait(heard); else this.go('main');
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
    if (screen === 'main' && this.visiting) { this.home(); return; }      // Play and Host are for your own island
    if (screen === 'islands') this.listIslands();
    if (this.at === 'main' && this.screens.main.contains(document.activeElement)) this.cameFrom = document.activeElement;     // back to it after
    this.at = screen;
    for (const [k, el] of Object.entries(this.screens)) el.hidden = k !== screen;
    this.busy(false);
    this.say('');
    const first = { begin: this.screens.begin, main: this.cameFrom ?? this.screens.main.firstChild, islands: this.seedField, arriving: this.screens.arriving.querySelector('button'), host: this.hostGo, join: this.code.value ? this.joinGo : this.code, joining: this.screens.joining.querySelector('button'), credits: this.screens.credits.querySelector('button') }[screen];
    first?.focus();
    if (screen === 'islands') this.seedField.select();       // typing puts another in its place
  }

  keepName(v) {
    const n = v.trim().slice(0, 16) || 'Hiker';
    try { localStorage.setItem(NAME, n); } catch { /* fine */ }
    this.hostName.value = this.joinName.value = n;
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

  /** The islands you've been to, the last one first, each a way back to it. */
  listIslands() {
    const all = this.islands.list();
    this.visitedPart.hidden = !all.length;
    this.visited.replaceChildren(...all.map(({ seed, at, day }) => {
      const here = seed === this.seed, about = [day !== null && `Day ${day + 1}`, at !== null && `last there ${ago(at)}`].filter(Boolean).join(', ').replace(/^l/, 'L');
      return h('li', {}, h('button', { type: 'button', class: 'ui-button ui-wide', 'aria-current': here && 'true', onclick: () => this.pick(seed) },
        h('span', { class: 'islands-seed' }, String(seed)), h('span', { class: 'ui-dim ui-small' }, about)));
    }));
  }

  /** Go to an island: the one that's loading behind the menu, or another, which the page loads again for. */
  pick(seed) {
    if (seed === null) { this.say(`An island seed is a whole number of up to ${DIGITS} digits.`); this.seedField.focus(); return; }
    if (seed === this.seed) { this.play(); return; }
    this.busy(true);
    this.say(`Setting out for island ${seed}…`);
    this.sailTo(seed);
  }

  /** Picked a moment ago, and loading: onto it once it's ready, unless they go to the main menu instead. */
  async arrive() {
    this.go('arriving');
    await this.whenReady();
    if (this.at === 'arriving') this.enter();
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
