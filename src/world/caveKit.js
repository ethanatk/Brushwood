// The caves' kit, as built in Blender (tools/packCaves.mjs → assets/models/caves.bin): pieces of cave that join at
// standard openings, each a mesh with a record of its cells, openings and where its air is. All of it bare rock: nobody has
// ever built or left anything here. No three.js, so the checks can read it too (tools/checkCaves.mjs).

/** Undo octahedral packing: a unit normal from two numbers. */
function normalFrom(x, y, out, o) {
  const z = 1 - Math.abs(x) - Math.abs(y);
  if (z < 0) { const was = x; x = (1 - Math.abs(y)) * (x >= 0 ? 1 : -1); y = (1 - Math.abs(was)) * (y >= 0 ? 1 : -1); }
  const l = Math.sqrt(x * x + y * y + z * z) || 1;
  out[o] = x / l; out[o + 1] = y / l; out[o + 2] = z / l;
}

/** Fallen rock was built facing out of the piece it stands in, its stones bulging away unseen: turn it round to face in,
 *  all of it on this side of the opening's plane, so that none can show in a passage beyond. */
function turnCap({ pos, nrm, idx }) {
  let least = 1e9;
  for (let i = 0; i < pos.length; i += 3) least = Math.min(least, pos[i]);
  for (let i = 0; i < pos.length; i += 3) pos[i] = least - 0.02 - pos[i];
  nrm.fill(0);
  // it's one sheet across the opening, no spot of it behind another, but some triangles of its stones came out backward
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const X = uy * vz - uz * vy, s = X > 0 ? -1 : 1;
    if (s < 0) { const i = idx[t]; idx[t] = idx[t + 1]; idx[t + 1] = i; }
    for (const i of [a, b, c]) { nrm[i] += s * X; nrm[i + 1] += s * (uz * vx - ux * vz); nrm[i + 2] += s * (ux * vy - uy * vx); }
  }
  for (let i = 0; i < nrm.length; i += 3) { const l = Math.sqrt(nrm[i] ** 2 + nrm[i + 1] ** 2 + nrm[i + 2] ** 2) || 1; nrm[i] /= l; nrm[i + 1] /= l; nrm[i + 2] /= l; }
}

/**
 * buf: the file, inflated. Returns Map(name → piece): { name, kind, cells, portals, box, walk, water, mesh }.
 *   water: how high its pool or lake stands, over the piece's own floor (undefined: it's dry)
 *   mesh: { pos, nrm, col (square root of rgb, then how open to the air), idx }
 *   walk: { x0, z0, nx, nz, step, grid }: column by column every half metre, up to two runs of air: floor and roof (cm; see NONE …)
 */
export function readKit(buf) {
  const n = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  let o = 4 + n;
  const take = (T, k) => { const bytes = k * T.BYTES_PER_ELEMENT, a = new T(buf.slice(o, o + bytes)); o += bytes; return a; };
  const meshes = new Map();
  for (const a of head.assets) {
    const q = take(Int16Array, a.v * 3), nn = take(Int8Array, a.v * 2), c = take(Uint8Array, a.v * 4), t = take(Int16Array, a.t * 3);
    const pos = new Float32Array(a.v * 3), nrm = new Float32Array(a.v * 3), col = new Float32Array(a.v * 4), idx = new Uint32Array(a.t * 3);
    for (let d = 0; d < 3; d++) for (let i = 0, s = 0; i < a.v; i++) { s = ((s + q[d * a.v + i]) << 16) >> 16; pos[i * 3 + d] = (s / 32767) * a.ext + a.mid[d]; }
    for (let i = 0; i < a.v; i++) { normalFrom(nn[i] / 127, nn[a.v + i] / 127, nrm, i * 3); for (let d = 0; d < 4; d++) col[i * 4 + d] = c[d * a.v + i] / 255; }
    for (let i = 0, s = 0; i < idx.length; i++) { s += t[i]; idx[i] = s; }
    meshes.set(a.n, { pos, nrm, col, idx });
  }
  return new Map(head.caves.map((p) => {
    const walk = p.walk && { ...p.walk, grid: new Int16Array(Uint8Array.from(atob(p.walk.data), (ch) => ch.charCodeAt(0)).buffer) };
    if (walk) delete walk.data;
    if (p.kind === 'cap') turnCap(meshes.get(p.name));
    return [p.name, { ...p, walk, mesh: meshes.get(p.name) }];
  }));
}

/** What the planning needs of the kit (it goes to a worker). */
export const kitPlan = (kit) => [...kit.values()].map(({ name, kind, cells, portals, box, water }) => ({ name, kind, cells, portals, box, water }));

/** The kit, fetched. */
export async function loadKit(url = 'assets/models/caves.bin') {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`could not load ${url}`);
  return readKit(await new Response(r.body.pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
}
