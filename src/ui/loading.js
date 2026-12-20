// Loading screen: the logo's own brushstroke is the progress bar.
// This module has no imports, so it runs as soon as the page is parsed, well before main.js (which waits on three.js).
// It inlines the master logo (assets/brand/brushwood-logo.svg), leaves a faint copy of the brushstroke as the track,
// and reveals the real stroke left to right. At 100% the screen shows the master logo exactly.

const LOGO = 'assets/brand/brushwood-logo.svg';
const host = document.getElementById('load-logo');
const bar = document.getElementById('load-bar');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

let reveal = null;      // the clip rectangle that uncovers the stroke
let x0 = 0, span = 0;   // where the stroke starts and how far the rectangle must grow to cover it
let want = 0, shown = 0, ticking = false;

/** Set loading progress, 0 to 1. Safe to call before the logo has arrived. */
export function showLoad(f) {
  want = Math.min(1, Math.max(want, f));        // never runs backward
  bar.setAttribute('aria-valuenow', String(Math.round(want * 100)));
  if (!ticking) { ticking = true; requestAnimationFrame(step); }
}

// Ease the stroke toward the target, so each stage paints on rather than jumping
function step() {
  shown = still ? want : shown + (want - shown) * 0.12;
  if (Math.abs(want - shown) < 0.002) shown = want;
  if (reveal) reveal.setAttribute('width', (span * shown).toFixed(1));
  if (shown !== want) requestAnimationFrame(step); else ticking = false;
}

// ---------------------------------------------------------------- the campfire under the logo (loadingFire.js)
const screen = document.getElementById('loading');
const fireCanvas = document.getElementById('load-fire');
let stopFire = () => {};

(function lightFire() {
  const size = () => ({ w: fireCanvas.clientWidth, h: fireCanvas.clientHeight, dpr: devicePixelRatio || 1 });
  const ready = () => screen.classList.add('fire-on');
  const fail = () => screen.classList.add('fire-off');
  // best: in a worker of its own, where the game's loading can't make it stutter
  if (fireCanvas.transferControlToOffscreen && typeof Worker === 'function') {
    try {
      const off = fireCanvas.transferControlToOffscreen();
      const worker = new Worker(new URL('./loadingFireWorker.js', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }) => (data === 'ready' ? ready() : fail());
      worker.onerror = fail;
      worker.postMessage({ type: 'start', canvas: off, still, ...size() }, [off]);
      const resized = () => worker.postMessage({ type: 'resize', ...size() });
      addEventListener('resize', resized);
      stopFire = () => { removeEventListener('resize', resized); worker.postMessage({ type: 'stop' }); setTimeout(() => worker.terminate(), 300); };
    } catch (e) { console.error(e); fail(); }
    return;
  }
  // otherwise on this thread
  import('./loadingFire.js').then(({ runFire }) => {
    const fire = runFire(fireCanvas, { still, onReady: ready });
    if (!fire) return fail();
    const resized = () => { const s = size(); fire.resize(s.w, s.h, s.dpr); };
    resized(); fire.start();
    addEventListener('resize', resized);
    stopFire = () => { removeEventListener('resize', resized); fire.stop(); };
  }).catch((e) => { console.error(e); fail(); });
})();

/** The island is ready: finish the brushstroke, fade the screen out, and put the fire out once it's gone. */
export function endLoad() {
  showLoad(1);
  screen.classList.add('done');
  setTimeout(() => stopFire(), 900);
}

// ---------------------------------------------------------------- the logo, with its brushstroke as the progress bar
const NS = 'http://www.w3.org/2000/svg';
fetch(LOGO).then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); }).then((src) => {
  // give the logo's ids a prefix so they can't clash with anything else on the page
  src = src.replace(/(id="|url\(#|href="#)(knife|rough|strokeShapeMono)/g, '$1load-$2');
  const svg = new DOMParser().parseFromString(src, 'image/svg+xml').documentElement;
  svg.removeAttribute('width'); svg.removeAttribute('height');
  svg.setAttribute('aria-hidden', 'true');
  svg.querySelector('title')?.remove();

  const stroke = svg.querySelector('use[href="#load-strokeShapeMono"]');
  const x = +stroke.getAttribute('x'), y = +stroke.getAttribute('y');
  const w = +stroke.getAttribute('width'), h = +stroke.getAttribute('height');

  // the track: a faint copy of the stroke, showing how far there is to go
  const track = stroke.cloneNode();
  track.setAttribute('class', 'load-track');
  stroke.before(track);

  // the stroke itself, clipped before its rough filter so the leading edge stays ragged like a brush
  x0 = x - 12; span = w + 24;
  const clip = document.createElementNS(NS, 'clipPath');
  clip.id = 'load-reveal';
  clip.setAttribute('clipPathUnits', 'userSpaceOnUse');
  reveal = document.createElementNS(NS, 'rect');
  reveal.setAttribute('x', x0); reveal.setAttribute('y', y - 20);
  reveal.setAttribute('height', h + 40); reveal.setAttribute('width', (span * shown).toFixed(1));
  clip.append(reveal);
  svg.querySelector('defs').append(clip);

  // (the clip goes on a wrapper: on the <use> itself it would be shifted by the stroke's own x and y)
  const paint = document.createElementNS(NS, 'g');
  paint.setAttribute('filter', stroke.getAttribute('filter'));
  const clipped = document.createElementNS(NS, 'g');
  clipped.setAttribute('clip-path', 'url(#load-reveal)');
  stroke.removeAttribute('filter');
  stroke.replaceWith(paint);
  paint.append(clipped);
  clipped.append(stroke);

  host.append(svg);
}).catch(() => {
  // couldn't inline it: show the plain logo, and the words below still tell how loading is going
  const img = new Image();
  img.src = LOGO; img.alt = '';
  host.append(img);
});
