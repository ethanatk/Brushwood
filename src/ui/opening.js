// The opening screen: a few words of care before the game, and "Click to continue". Browsers let a page make sound only
// after a click or a key, so this is also what lets the theme song begin, right as the island starts to load. Nothing of the
// game itself (main.js, three.js) is fetched before that: only the song, so that its first note comes with the click.
//
// The words are in index.html, there from the first paint. When the game loads the page again by itself (back to the main menu,
// off to another island) they've just been read, so it's left out: see again().
//
// The options, the sound engine and the theme song have to be here before the rest, so they're made here, and main.js takes them.
import { Options } from './options.js';
import { Engine } from '../sound/engine.js';
import { Theme } from '../sound/theme.js';

const AGAIN = 'camping.again';           // (index.html looks for it too)
const FADE = 900;                        // ms, as in style.css

export const options = new Options();
export const sound = new Engine({ on: options.values.sound, volume: options.values.volume });
export const theme = new Theme(sound);   // until you step onto the island

/** The game is about to load the page again: go straight to loading this time. */
export function again() { sessionStorage.setItem(AGAIN, '1'); }

const opening = document.getElementById('opening');      // (index.html has taken it away if it isn't wanted)
sessionStorage.removeItem(AGAIN);

function load() {
  theme.begin();
  import('../main.js').catch((e) => {
    console.error(e);
    document.getElementById('loading-text').textContent = `Something went wrong: ${e.message}`;
  });
}

function show() {
  const behind = document.getElementById('loading');
  behind.inert = true;
  const go = () => {
    removeEventListener('keydown', key, { capture: true });
    opening.removeEventListener('click', go);
    behind.inert = false;
    opening.inert = true;
    opening.classList.add('done');
    setTimeout(() => opening.remove(), FADE);
    load();
  };
  // any key will do, but for the browser's own, those on the way to one, and Esc, which browsers don't take as leave to make sound
  const key = (e) => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || /^(Shift|Control|Alt|Meta|Tab|Escape|F\d+)$/.test(e.key)) return;
    e.preventDefault();                  // it isn't also a press of the button
    go();
  };
  opening.addEventListener('click', go);
  addEventListener('keydown', key, { capture: true });
  opening.querySelector('button').focus({ preventScroll: true });
}

if (opening) show(); else load();
