// Runs the loading screen's campfire (loadingFire.js) off the main thread, so it keeps moving smoothly
// while the game loads. Started by loading.js with the screen's canvas handed over as an OffscreenCanvas.
import { runFire } from './loadingFire.js';

let fire = null;
onmessage = ({ data }) => {
  if (data.type === 'start') {
    try { fire = runFire(data.canvas, { still: data.still, onReady: () => postMessage('ready') }); } catch (e) { console.error(e); fire = null; }
    if (!fire) { postMessage('fail'); return; }
    fire.resize(data.w, data.h, data.dpr);
    fire.start();
  } else if (data.type === 'resize') {
    fire?.resize(data.w, data.h, data.dpr);
  } else if (data.type === 'stop') {
    fire?.stop();
    close();
  }
};
