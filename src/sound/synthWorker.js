// Makes the sounds (synth.js) off to the side, so the game doesn't stop for them: asked { names }, it sends each back as it's done.
import { render, RATE } from './synth.js';

onmessage = ({ data }) => {
  for (const name of data.names) {
    const takes = render(name);
    postMessage({ name, rate: RATE, takes }, takes.flatMap((t) => t.channels.map((c) => c.buffer)));
  }
  close();
};
