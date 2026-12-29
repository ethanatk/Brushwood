// Checks the binoculars without the game: that they magnify by as much as they say; that only what they show is drawn finer; that a friend's
// figure is told which way they look, and rubbish isn't passed on; and that friends looking through theirs are told of birds from farther off.
//   node tools/checkBinoculars.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { lens } from '../src/render/lens.js';
import { Net } from '../src/net/net.js';
import { Flyers } from '../src/game/flight.js';

// binoculars.js needs a page to put its round field in: only its sums are wanted here
const src = fs.readFileSync(new URL('../src/game/binoculars.js', import.meta.url), 'utf8');
const ZOOMS = JSON.parse(src.match(/export const ZOOMS = (\[.*?\]);/)[1]);
const RAD = Math.PI / 180, through = new Function('RAD', `return ${src.match(/export const through = (.*?);\r?\n/)[1]}`)(RAD);

// how large something 1 m high and 80 m off is drawn, through them and without
for (const fov of [50, 60, 75, 90]) for (const z of ZOOMS) {
  const size = (f) => 0.5 / 80 / Math.tan((f * RAD) / 2);
  assert(Math.abs(size(through(fov, z)) / size(fov) - z) < 1e-9, `${z} times at ${fov} degrees`);
}
assert(ZOOMS.every((z, k) => !k || z > ZOOMS[k - 1]) && ZOOMS.includes(8));
console.log(`magnify: ${ZOOMS.join(', ')} times, whatever the angle of view`);

// the lens takes in all that's drawn, and little else
const fov = through(65, 8), aspect = 16 / 9, T = Math.tan((fov * RAD) / 2);
let shown = 0, taken = 0, all = 0;
for (let k = 0; k < 600; k++) {
  const yaw = Math.random() * 7, pitch = (Math.random() - 0.5) * 2.6, cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const right = [cy, 0, -sy], back = [sy * cp, -sp, cy * cp], up = [sy * sp, cp, cy * sp];
  lens.set({ fov, aspect, matrixWorld: { elements: [...right, 0, ...up, 0, ...back, 0, 0, 0, 0, 1] } }, 8);
  for (let j = 0; j < 100; j++) {
    const d = 5 + Math.random() * 300, a = (Math.random() * 2 - 1) * T * aspect * d, b = (Math.random() * 2 - 1) * T * d, at = [0, 1, 2].map((i) => right[i] * a + up[i] * b - back[i] * d);
    shown++; assert(lens.takes(at[0], at[2]), 'something in the picture is drawn as if far off');
    if (Math.abs(pitch) < 0.5) { const r = Math.random() * 7; all++; taken += lens.takes(Math.cos(r) * d, Math.sin(r) * d); }
  }
}
assert(taken / all < 0.12, `${taken / all}`);
lens.zoom = 1; assert(!lens.takes(0, 0, 5) && !lens.takes(lens.x * 50, lens.z * 50), 'with bare eyes nothing is magnified');
console.log(`lens: takes in all of ${shown} things shown, and ${((taken / all) * 100).toFixed(0)}% of what's all round`);

// over the network: a friend's, to the host; and both of theirs, to someone else
const none = { tell: () => undefined }, world = (self) => ({ self: () => self, bigfoot: none, deer: none, seals: none, eagles: none, ravens: none, gulls: none, thrushes: none, wrens: none, chickadees: none, squirrels: none, owls: none, loons: none, harlequins: none, goldeneyes: none, herons: none, grouse: none, otters: none, minks: none, seaOtters: none, seaLions: none, goats: none, humpbacks: none, orcas: none, bears: none });
const at = (glass) => ({ x: 1, y: 2, z: 3, yaw: 0.5, mode: 'walk', light: null, rod: null, glass });
const net = (role, self) => Object.assign(new Net(world(self)), { role, now: () => (net.t += 1) }); net.t = 0;
for (const [sent, got] of [[[1.23456, -0.4], [1.235, -0.4]], [null, null]]) {
  const friend = net('client', at(sent)), host = net('host', at([-3, 0.25]));
  let msg; friend.welcomed = true; friend.hostLink = { send: (m) => { msg = JSON.parse(JSON.stringify(m)); } };
  friend.update(1);
  host.players.set('a', { id: 'a', track: [] }); host.links.set('a', {});
  host.hostMessage('a', msg, 'pos');
  assert.deepEqual(host.players.get('a').track[0].glass, got);
  for (const bad of [[1], 'up', [NaN, 1], [1, 'x'], {}]) { host.hostMessage('a', { ...msg, o: bad }, 'pos'); assert.equal(host.players.get('a').track.at(-1).glass, null); }
  host.hostMessage('a', msg, 'pos');
  let all; host.broadcast = (m) => { all = JSON.parse(JSON.stringify(m)); };
  host.update(1);
  assert.deepEqual(all.p.map((p) => p[8] ?? null), [[-3, 0.25], got]);
}
const mid = Net.sample([{ t: 0, ...at([3.1, 0]) }, { t: 1, ...at([-3.1, 0.2]) }], 0.5).glass;
assert(Math.abs(Math.abs(mid[0]) - Math.PI) < 1e-6 && Math.abs(mid[1] - 0.1) < 1e-9, 'turns the short way round');
console.log('friends: told which way each looks, and of nothing that makes no sense');

// birds a friend is told of
for (const [glass, d, told] of [[false, 90, true], [false, 150, false], [true, 150, true], [true, 250, false]]) {
  const bird = { id: '1', kind: 'k', size: 1, x: d, y: 0, z: 0, yaw: 0, pitch: 0, bank: 0, act: 0, fish: 0, since: 0 };
  const g = Object.assign(Object.create(Flyers.prototype), { K: { TELL: 100, KINDS: ['k'] }, clock: () => 0, tellAll: 0, toldAll: 0, told: new Map(), flocks: new Map([['f', { birds: [bird] }]]), people: () => [{ id: 'a', x: 0, z: 0, glass }] });
  assert.equal(g.tell().length === 2, told, `${d} m off, ${glass ? 'through binoculars' : 'bare eyes'}`);
}
console.log('birds: friends are told of them from twice as far off while they look through theirs');
