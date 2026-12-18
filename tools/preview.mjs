// Map of the island as a shaded-relief PNG, for checking the shape without the game.
//   node tools/preview.mjs [seed] [size] [out.png]
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { createIsland, HALF } from '../src/world/island.js';

const seed = Number(process.argv[2] ?? 1701), N = Number(process.argv[3] ?? 512), out = process.argv[4] ?? 'island.png';
const isl = createIsland(seed);
const step = (2 * HALF) / N;
const H = new Float32Array(N * N), F = new Float32Array(N * N);
const t0 = performance.now();
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  const s = isl.sample(-HALF + (i + 0.5) * step, -HALF + (j + 0.5) * step);
  H[j * N + i] = s.h; F[j * N + i] = s.forest;
}
const ms = performance.now() - t0;
let max = -1e9; for (const h of H) max = Math.max(max, h);
console.log(`${N * N} samples in ${ms.toFixed(0)} ms (${((ms * 1000) / (N * N)).toFixed(2)} µs each); highest point ${max.toFixed(0)} m`);

const px = Buffer.alloc(N * (N * 3 + 1));
const mix = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t);
for (let j = 0; j < N; j++) {
  px[j * (N * 3 + 1)] = 0;
  for (let i = 0; i < N; i++) {
    const h = H[j * N + i];
    const hx = H[j * N + Math.min(i + 1, N - 1)] - H[j * N + Math.max(i - 1, 0)];
    const hz = H[Math.min(j + 1, N - 1) * N + i] - H[Math.max(j - 1, 0) * N + i];
    const shade = Math.max(0.25, Math.min(1.3, 0.85 - (hx - hz) / (2 * step) * 1.6));
    let c;
    if (h < 0) c = mix([60, 150, 170], [10, 35, 70], Math.min(-h / 40, 1));
    else if (h < 3) c = [205, 190, 150];
    else if (h > 380) c = [235, 238, 245];
    else c = mix(mix([110, 140, 70], [120, 110, 95], Math.min(h / 380, 1)), [35, 70, 35], F[j * N + i] * 0.8);
    if (h >= 0) c = c.map((v) => v * shade);
    const o = j * (N * 3 + 1) + 1 + i * 3;
    px[o] = Math.max(0, Math.min(255, c[0])); px[o + 1] = Math.max(0, Math.min(255, c[1])); px[o + 2] = Math.max(0, Math.min(255, c[2]));
  }
}
const crcTable = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(N, 0); ihdr.writeUInt32BE(N, 4); ihdr[8] = 8; ihdr[9] = 2;
writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(px)), chunk('IEND', Buffer.alloc(0))]));
console.log('wrote', out);
