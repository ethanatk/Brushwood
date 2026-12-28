// The recordings: each sound's takes end to end in one .wav (tools/cutSounds.mjs cuts them), and sounds.json to say
// how many samples long each is. Who recorded them: assets/sounds/SOURCES.md.
const AT = new URL('../../assets/sounds/', import.meta.url);

export const recorded = async () => (await get('sounds.json')).json();
async function get(file) { const r = await fetch(new URL(file, AT)); if (!r.ok) throw new Error(`${file}: ${r.status}`); return r; }

/** The samples of a 16-bit WAV file as cutSounds.mjs writes it: one channel, after a 44-byte heading. */
export const samples = (buffer) => Float32Array.from(new Int16Array(buffer, 44), (v) => v / 32768);

/** Fetch them all; each(name, [AudioBuffer]) as it arrives, and first of all told(how many there are). */
export async function fetchTakes(each, told = () => {}) {
  const all = await recorded();
  told(Object.keys(all).length);
  const got = await Promise.allSettled(Object.entries(all).map(async ([name, { rate, takes }]) => {
    const x = samples(await (await get(`${name}.wav`)).arrayBuffer());
    let at = 0;
    each(name, takes.map((n) => { const b = new AudioBuffer({ length: n, numberOfChannels: 1, sampleRate: rate }); b.copyToChannel(x.subarray(at, at + n), 0); at += n; return b; }));
  }));
  for (const g of got) if (g.status === 'rejected') console.warn('a recording is missing:', g.reason.message);
}
