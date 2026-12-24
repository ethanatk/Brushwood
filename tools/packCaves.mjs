// Makes assets/models/caves.bin: the natural pieces of cave from the RPG's kit (modeled in Blender: its blender/cave_kit.py),
// and nothing else. The island is unspoiled wilderness, so whatever people had built or left in those caves stays out: the
// ladders, and the shafts and chasms, which without a ladder have no way out. The flooded passage does too: nobody dives here.
//   node tools/packCaves.mjs reference/Oil-Painted-RPG/src/world/caveModel.js
// It takes what blender/caves.py makes, too: the same natural pieces, built here.
//   node tools/packCaves.mjs OUT.raw [where to, other than assets/models/caves.bin]
import fs from 'node:fs';
import zlib from 'node:zlib';

const NATURAL = /^(mouth\d|straight\d|bend\d|tee0|cross0|end\d|slope\d|hall\d|great0|cap\d|pool0|deep0|lake\d)$/;
/** Some triangles of the rock came out wound against their neighbors (it was thinned after it was made), so that a wall pushed the
 *  wrong way there and showed its back. Go from triangle to triangle over the edges they share and turn whatever disagrees; the
 *  greater part of each sheet was right. deltas: the triangles as stored. Returns [turned, edges still at odds]. */
function wind(deltas) {
  const idx = new Int32Array(deltas.length), T = idx.length / 3, edges = new Map();
  for (let i = 0, s = 0; i < idx.length; i++) idx[i] = s += deltas[i];
  const sides = (t) => [0, 1, 2].map((k) => { const a = idx[t * 3 + k], b = idx[t * 3 + (k + 1) % 3]; return [a < b ? `${a},${b}` : `${b},${a}`, a < b]; });
  for (let t = 0; t < T; t++) for (const [k, way] of sides(t)) { if (!edges.has(k)) edges.set(k, []); edges.get(k).push([t, way]); }
  const flip = new Int8Array(T).fill(-1);
  let turned = 0;
  for (let s = 0; s < T; s++) {
    if (flip[s] >= 0) continue;
    const sheet = [s];
    flip[s] = 0;
    for (let i = 0; i < sheet.length; i++) for (const [k, way] of sides(sheet[i])) {
      const e = edges.get(k);
      if (e.length !== 2) continue;                         // (a rim, or where sheets touch)
      const [o, w] = e[0][0] === sheet[i] ? e[1] : e[0];
      if (flip[o] < 0) { flip[o] = w === way ? 1 - flip[sheet[i]] : flip[sheet[i]]; sheet.push(o); }
    }
    const n = sheet.reduce((sum, t) => sum + flip[t], 0), most = n * 2 > sheet.length ? 1 : 0;
    for (const t of sheet) flip[t] ^= most;
    turned += most ? sheet.length - n : n;
  }
  let odd = 0;
  for (const e of edges.values()) if (e.length === 2 && (e[0][1] ^ flip[e[0][0]]) === (e[1][1] ^ flip[e[1][0]])) odd++;
  for (let t = 0; t < T; t++) if (flip[t]) { const a = idx[t * 3]; idx[t * 3] = idx[t * 3 + 1]; idx[t * 3 + 1] = a; }
  for (let i = 0, s = 0; i < idx.length; i++) { deltas[i] = idx[i] - s; s = idx[i]; }
  return [turned, odd];
}

const file = fs.readFileSync(process.argv[2]), raw = zlib.inflateSync(process.argv[2].endsWith('.js') ? Buffer.from(file.toString('utf8').match(/'([^']+)'/)[1], 'base64') : file);
const n = raw.readUInt32LE(0), head = JSON.parse(raw.toString('utf8', 4, 4 + n)), kept = [];
let o = 4 + n;
head.assets = head.assets.filter((a) => {
  const size = a.v * 6 + a.v * 2 + a.v * 4 + a.t * 6, part = raw.subarray(o, o + size);
  o += size;
  if (!NATURAL.test(a.n)) return false;
  if (!a.n.startsWith('cap')) {                             // (those are turned about when read: caveKit.js)
    const at = a.v * 12, tris = new Int16Array(new Uint8Array(part.subarray(at)).buffer), [turned, odd] = wind(tris);
    Buffer.from(tris.buffer).copy(part, at);
    console.log(`${a.n}: ${turned} of ${a.t} triangles turned${odd ? `, ${odd} edges at odds` : ''}`);
  }
  kept.push(part);
  return true;
});
const left = head.caves.filter((p) => !NATURAL.test(p.name)).map((p) => p.name);
head.caves = head.caves.filter((p) => NATURAL.test(p.name)).map(({ climbs, ...p }) => { if (climbs?.length) throw new Error(`${p.name} needs a ladder`); return p; });
const text = Buffer.from(JSON.stringify(head)), size = Buffer.alloc(4);
size.writeUInt32LE(text.length);
const out = zlib.deflateSync(Buffer.concat([size, text, ...kept]), { level: 9 });
fs.writeFileSync(process.argv[3] ?? new URL('../assets/models/caves.bin', import.meta.url), out);
console.log(`${head.caves.length} pieces, ${(out.length / 1e6).toFixed(2)} MB; left out: ${left.join(', ')}, and every ladder`);
