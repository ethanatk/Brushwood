// Checks that the map's marks move apart when they crowd, and stay on the dial.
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
console.log(bad ? `${bad} FAILED` : 'PASS');
process.exit(bad ? 1 : 0);
