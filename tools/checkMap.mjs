// Checks that the map's marks move apart when they crowd, and stay on the dial; the distances beside those pinned to its edge; and the snow laid on it.
//   node tools/checkMap.mjs
globalThis.Path2D ??= class {};
const { spread, distance, labels } = await import('../src/ui/minimap.js');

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
// the distances of things pinned to the edge
const say = (name, ok) => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'BAD '} ${name}`); };
say('distances in few letters', [[184, '180 m'], [994, '990 m'], [996, '1.0 km'], [5130, '5.1 km'], [9940, '9.9 km'], [9960, '10 km'], [12400, '12 km']].every(([m, t]) => distance(m) === t));
const pinAt = (deg, text, r = REACH) => ({ px: Math.cos((deg * Math.PI) / 180) * r, py: Math.sin((deg * Math.PI) / 180) * r, text, w: 36 });
const box = (p) => ({ x: p.px, y: p.py, w: 13, h: 13 }), BAR = { x: 0, y: 75, w: 54, h: 18 };
const apart = (a, b) => Math.abs(a.x - b.x) >= (a.w + b.w) / 2 || Math.abs(a.y - b.y) >= (a.h + b.h) / 2;
const clear = (pins, got) => { const all = [BAR, ...pins.map(box), ...got.map((g) => ({ ...g, w: 36, h: 11 }))]; return got.every((_, i) => all.every((b, j) => j === all.length - got.length + i || apart(all[all.length - got.length + i], b))); };
let alone = 0;
for (let a = 0; a < 360; a++) { const p = [pinAt(a, '5.1 km')], got = labels(p, [BAR, ...p.map(box)]); if (got.length === 1 && clear(p, got) && Math.hypot(got[0].x, got[0].y) < REACH) alone++; }
say(`one thing, all the way round the edge: ${alone} of 360 have their distance, clear of the pin and the scale`, alone === 360);
let both = 0, one = 0;
for (let a = 0; a < 360; a++) {
  const two = [pinAt(a, '1.2 km'), pinAt(a + 12, '5.1 km')], got = labels(two, [BAR, ...two.map(box)]);
  if (got.some((g) => g.text === '5.1 km') && clear(two, got)) one++;
  if (got.length === 2) both++;
}
say(`two side by side: the more important always has its distance (${one} of 360), nearly always both (${both})`, one === 360 && both > 320);
const camp = [pinAt(200, '1.2 km'), pinAt(212, '1.2 km')];
say('a tent and its fire, as far off: one distance between them', labels(camp, camp.map(box)).length === 1);
// the snow on it: by the ground's own snow line, never on water, half showing among trees, and gone again when it melts
const { NO_SNOW, WOODED, snowFrom, snowed } = await import('../src/world/chart.js');
const chart = { bare: new Uint8ClampedArray([100, 100, 100, 255, 100, 100, 100, 255, 100, 100, 100, 255, 100, 100, 100, 255]), high: new Int16Array([420, 520, NO_SNOW, 520]), lit: new Uint8Array([100, 100, 100, 100 + WOODED]) };
const { snowLine } = await import('../src/world/weatherModel.js');
const reds = (line) => [0, 4, 8, 12].map((k) => snowed(chart, snowFrom(line))[k]).join();
say('March: grass at 420 m, snow at 520 m', reds(snowLine([0, 0, 0, 0])) === '100,240,100,170');
say('snow down to 300 m', reds(300) === '240,240,100,170');
say('snow to the shore', snowFrom(snowLine([1, 1, 1, 1])) <= 2 && reds(snowLine([1, 1, 1, 1])) === '240,240,100,170');
say('a dusting is not on it yet; snow on the heights only is', snowLine([0.3, 0.3, 0.3, 0.3]) > 400 && Math.abs(snowLine([0, 0, 1, 1]) - 180) < 1);
say('the bare chart is left as it was', chart.bare[4] === 100);
console.log(bad ? `${bad} FAILED` : 'PASS');
process.exit(bad ? 1 : 0);
