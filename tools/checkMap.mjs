// Checks that the map's marks move apart when they crowd, and stay on the dial; and the snow laid on it.
//   node tools/checkMap.mjs
globalThis.Path2D ??= class {};
const { spread } = await import('../src/ui/minimap.js');

const REACH = 83, ROOM = 17;
let bad = 0;
const check = (name, marks, most) => {
  const was = marks.map((m) => ({ ...m }));
  spread(marks, REACH);
  let near = Infinity, far = 0;
  marks.forEach((a, i) => {
    far = Math.max(far, Math.hypot(a.px - was[i].px, a.py - was[i].py));
    for (const b of marks.slice(i + 1)) near = Math.min(near, Math.hypot(a.px - b.px, a.py - b.py));
  });
  const on = marks.every((m) => Math.hypot(m.px, m.py) <= REACH + 0.01);
  const still = marks.every((m, i) => !m.fixed || (m.px === was[i].px && m.py === was[i].py));
  const ok = near > ROOM - 2 && far <= most && on && still;
  if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'BAD '} ${name}: nearest two ${near.toFixed(1)} px apart, moved at most ${far.toFixed(1)} px`);
};
check('far apart', [{ px: -40, py: -40 }, { px: 30, py: 30 }], 0);
check('tent beside its fire', [{ px: 30, py: 30 }, { px: 31.5, py: 30 }], 9);
check('on the same spot', [{ px: 30, py: 30 }, { px: 30, py: 30 }], 9);
check('you in your tent', [{ px: 0, py: 0, fixed: true, room: 22 }, { px: 0, py: 0 }, { px: 2, py: -1 }], 30);
check('a camp of four', [0, 1, 2, 3].map((k) => ({ px: 30 + k, py: 30 - (k % 2) })), 30);
check('pinned together', [{ px: 0, py: -REACH }, { px: 0, py: -REACH }, { px: 1, py: -REACH }], 36);
// the snow on it: by the ground's own snow line, never on water, half showing among trees, and gone again when it melts
const { NO_SNOW, WOODED, snowFrom, snowed } = await import('../src/world/chart.js');
const say = (name, ok) => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'BAD '} ${name}`); };
const chart = { bare: new Uint8ClampedArray([100, 100, 100, 255, 100, 100, 100, 255, 100, 100, 100, 255, 100, 100, 100, 255]), high: new Int16Array([420, 520, NO_SNOW, 520]), lit: new Uint8Array([100, 100, 100, 100 + WOODED]) };
const reds = (weather) => [0, 4, 8, 12].map((k) => snowed(chart, snowFrom(weather))[k]).join();
say('March: grass at 420 m, snow at 520 m', reds({ line: 470, cover: 0 }) === '100,240,100,170');
say('snow down to 300 m', reds({ line: 300, cover: 0 }) === '240,240,100,170');
say('snow to the shore', snowFrom({ line: 470, cover: 1 }) <= 2 && reds({ line: 470, cover: 1 }) === '240,240,100,170');
say('the bare chart is left as it was', chart.bare[4] === 100);
console.log(bad ? `${bad} FAILED` : 'PASS');
process.exit(bad ? 1 : 0);
