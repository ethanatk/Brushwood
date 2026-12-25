// Falling asleep and waking up (game/sleep.js): the screen goes dark, and light again when the hours have gone by.
import { h } from './ui.js';

const OPEN = 1.9;                       // s to open one's eyes again

/** doze: s from closing one's eyes to the hours going by: it's quite dark before then. now(): the time of day, in words.
 *  Returns update(), for every frame. It goes by the clock and not by counting frames (nor by a CSS transition, which
 *  starts late when they're few), so that however slowly the game is drawn, nobody sees the sky jump. */
export function sleepView({ sleep, ui, doze, now }) {
  const el = h('div', { class: 'ui-sleep', 'aria-hidden': 'true', hidden: true });
  document.body.append(el);
  let shut = 0, from = 0, since = null;                     // how dark (0..1); how dark it was when that last turned, and when (ms; null: not yet drawn since)
  const turned = () => { from = shut; since = null; };
  sleep.onAsleep = (on) => {
    turned();
    if (on) { since = performance.now(); ui.open?.close(); ui.prompt.hide(); }
  };
  const woke = sleep.onWake;
  sleep.onWake = (hours) => { woke(hours); ui.toast(`You slept for ${hours} hours. It’s ${now()}.`, { id: 'bed', time: 6000 }); };
  return () => {
    if (!sleep.asleep && !shut) return;
    since ??= performance.now();                            // opening: from the first frame there is to see
    const s = (performance.now() - since) / 1000;
    shut = sleep.asleep ? Math.min(from + (1 - from) * (s / (doze * 0.8)), 1) : Math.max(from * (1 - s / OPEN), 0);
    el.style.opacity = String(shut * shut * (3 - 2 * shut));
    el.hidden = !shut;
  };
}
