// Downloads the recorded instruments the theme song is made from (about 1.8 GB) into samples/,
// which git ignores:  node tools/music/fetch-samples.mjs
// Files already there at the right size are skipped, so it can be stopped and run again.
import { mkdir, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '../../samples');
const SETS = [
  // CC0
  { dir: 'vsco', repo: 'sgossner/VSCO-2-CE', want: (p) => /^(Brass\/F Horn\/(sus|stac)|Brass\/Trumpet\/(sus|susvib)\/|Brass\/Tenor Trombone\/sus|Brass\/Tuba\/sus|Percussion\/(Glock|Timpani)|Strings\/(Cello|Viola|Violin) Section\/(susvib|trem|spic)|Strings\/Harp|Strings\/Solo Contrabass\/(SusVib|SusNV|Trem|Spic|Pizz)|Woodwinds\/(Flute\/(susvib|expvib|susNV)|Oboe\/(Vib|Sus)|Clarinet\/susLong|Bassoon\/(vib|sus))|VSCO 1 Percussion\/(drums\/bass|varMetal\/(Cymbals|triangle\/1)))/i.test(p) && /\.wav$/i.test(p) },
  // CC BY 3.0, Alexander Holm: must be credited (it is, on the Credits page)
  { dir: 'salamander', repo: 'sfzinstruments/SalamanderGrandPiano', want: (p) => /v(2|5|8|11|14|16)\.\w+$/.test(p) },
  // CC0
  { dir: 'shinyguitar', repo: 'sfzinstruments/karoryfer.shinyguitar', want: (p) => /^Samples\/acoustic\/.*\.wav$/.test(p) },
];

const jobs = [];
for (const s of SETS) {
  const info = await (await fetch(`https://api.github.com/repos/${s.repo}`)).json();
  const { tree } = await (await fetch(`https://api.github.com/repos/${s.repo}/git/trees/${info.default_branch}?recursive=1`)).json();
  for (const f of tree) if (f.type === 'blob' && (s.want(f.path) || /^(licen[sc]e|readme)/i.test(f.path)))
    jobs.push({ url: `https://raw.githubusercontent.com/${s.repo}/${info.default_branch}/${f.path.split('/').map(encodeURIComponent).join('/')}`, to: join(OUT, s.dir, f.path), size: f.size });
}
const total = jobs.length; let done = 0, bytes = 0, failed = 0;
async function worker() {
  for (let j; (j = jobs.shift());) {
    try {
      const have = await stat(j.to).catch(() => null);
      if (have?.size !== j.size) {
        for (let t = 0; ; t++) try {
          const r = await fetch(j.url); if (!r.ok) throw new Error(r.status);
          const b = Buffer.from(await r.arrayBuffer());
          if (b.length !== j.size) throw new Error(`size ${b.length}, expected ${j.size}`);
          await mkdir(dirname(j.to), { recursive: true }); await writeFile(j.to, b); break;
        } catch (e) { if (t > 3) throw e; await new Promise((r) => setTimeout(r, 1000 * 2 ** t)); }
      }
      bytes += j.size;
    } catch (e) { failed++; console.error('failed', j.to, e.message); }
    if (++done % 100 === 0) console.log(`${done}/${total}  ${(bytes / 1e6).toFixed(0)} MB`);
  }
}
await Promise.all(Array.from({ length: 12 }, worker));
console.log(`finished: ${done - failed}/${total} files, ${(bytes / 1e6).toFixed(0)} MB, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
