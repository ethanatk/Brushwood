// The map in the corner, which is also the compass: a round dial of the island about you, and what
// people have built on it.
//
// You are always the needle in the middle, pointing up; the land turns and slides beneath it, and the
// cardinal points ride round the rim (north is -z; the sun rises at +x). The ground is drawn in the
// workers from the same island code as the land itself (tileWorker.js, `chart`), in square tiles kept
// once made; the snow lying on it is laid over them as it comes and goes (chart.js). What's built is read afresh each time from marks(), so it can't fall behind the game.
// Anything beyond the dial is pinned to its edge, pointing the way to it, with how far off it is beside it.
// The time on the island stands on a small plate above it.
//
// To show a new kind of thing: give it a picture in MARKS, and have marks() (main.js) list it.
import { clock } from '../game/logbook.js';
import { snowFrom, snowed } from '../world/chart.js';
import { h } from './ui.js';

const SIZE = 236;                       // px across, rim and all
const RIM = 23;                         // px: the rim's width
const R = SIZE / 2 - RIM;               // px: the land's radius
const TILE = 128;                       // dots along a tile
const KEEP = 400;                       // tiles kept, at most
const REACH = R - 12;                   // px from the middle to where things are pinned
const ROOM = 17;                        // px between marks, so a tent and the fire beside it both show
const YOURS = 22;                       // and the same for the needle, which is bigger
const PIN = 13;                         // px: how much of the dial a mark takes up, as its distance keeps clear of it
const LETTERS = 11;                     // px: how tall a distance is

// scale: m to a pixel; dot: m to a dot of the tiles; contour: m between contour lines (0: none); bar: m on the scale bar
export const ZOOMS = [
  { scale: 2, dot: 1, contour: 10, bar: 100 },
  { scale: 10, dot: 5, contour: 40, bar: 500 },
  { scale: 60, dot: 30, contour: 0, bar: 2000 },
];
const COARSE = ZOOMS.length - 1;        // shown under the others until their own tiles arrive

const TENT = new Path2D('M0 -7 L8 6 L-8 6 Z'), DOOR = new Path2D('M0 -2 L2.8 6 L-2.8 6 Z');
const FLAME = new Path2D('M0.5 -8.5 C1 -4.5 6 -2.5 6 2 A6 5.6 0 0 1 -6 2 C-6 -0.5 -4.5 -2 -3.6 -4 C-2.8 -2.8 -2 -2.4 -1.5 -2.6 C-1.8 -5 -1 -7 0.5 -8.5 Z');
const HEART = new Path2D('M0.3 -1.6 C0.6 0.4 2.9 1.2 2.9 3.6 A2.9 2.9 0 0 1 -2.9 3.6 C-2.9 1.6 -0.6 1 0.3 -1.6 Z');
// the needle: a spearhead split down the middle, light and shade, with a fletched tail behind
const NEEDLE_SCALE = 0.75;              // it's drawn 34 px tall, then scaled
const NEEDLE = new Path2D('M0 -18 C1.2 -10.5 4.4 -3.5 10.5 7.5 C7 5.6 3.6 5.4 1.6 7 C2.2 9.4 3.6 11 5.2 12 C2.8 12.3 1 13.6 0 16.5 C-1 13.6 -2.8 12.3 -5.2 12 C-3.6 11 -2.2 9.4 -1.6 7 C-3.6 5.4 -7 5.6 -10.5 7.5 C-4.4 -3.5 -1.2 -10.5 0 -18 Z');
const SHADE = new Path2D('M0 -18 C1.2 -10.5 4.4 -3.5 10.5 7.5 C7 5.6 3.6 5.4 1.6 7 C2.2 9.4 3.6 11 5.2 12 C2.8 12.3 1 13.6 0 16.5 Z');

const QUAD = new Path2D('M-2.2 -6.5 H2.2 L3 -2 V3 L2.4 6.5 H-2.4 L-3 3 V-2 Z');        // an ATV from above, and its wheels
const HULL = new Path2D('M0 -8.5 C3.2 -5.5 4.4 -1.5 4.4 2.5 L3.8 7 H-3.8 L-4.4 2.5 C-4.4 -1.5 -3.2 -5.5 0 -8.5 Z');       // a boat from above,
const THWARTS = new Path2D('M-3.6 -1.5 H3.6 M-4 3.6 H4');                                                               // and its benches
const CANOE = new Path2D('M0 -10 C2.6 -6.5 3.1 -3 3.1 0 C3.1 3 2.6 6.5 0 10 C-2.6 6.5 -3.1 3 -3.1 0 C-3.1 -3 -2.6 -6.5 0 -10 Z');          // a canoe,
const SEATS = new Path2D('M-2.6 -3.4 H2.6 M-2.4 4.6 H2.4');                                                               // and its seats
const WHEELS = new Path2D('M-6 -6 h3.4 v4.6 h-3.4 Z M2.6 -6 h3.4 v4.6 h-3.4 Z M-6 1.6 h3.4 v4.8 h-3.4 Z M2.6 1.6 h3.4 v4.8 h-3.4 Z');

/** Each kind of thing as drawn, about 16 px across, round (0, 0). under: goes beneath the rest. */
const MARKS = {
  tent(c, ink, m) {                     // color; up: pitched, not still being put up; mine
    outline(c, ink, TENT, m.mine ? ink.sun : ink.paper);
    c.fillStyle = m.up ? m.color : ink.paper;
    c.fill(TENT); c.stroke(TENT);
    if (m.up) { c.fillStyle = ink.ink; c.fill(DOOR); }
  },
  fire(c, ink, m) {                     // lit
    if (m.lit) {
      outline(c, ink, FLAME, ink.paper);
      c.fillStyle = '#d9542b'; c.fill(FLAME); c.stroke(FLAME);
      c.fillStyle = '#ffd98a'; c.fill(HEART);
      return;
    }
    for (let k = 0; k < 7; k++) {       // the cold ring of stones
      const a = (k / 7) * Math.PI * 2;
      c.beginPath(); c.arc(Math.cos(a) * 5, Math.sin(a) * 5, 2, 0, 7);
      c.lineWidth = 2; c.stroke();
      c.fillStyle = ink.dim; c.fill();
    }
  },
  atv(c, ink, m) {                      // color; mine
    outline(c, ink, WHEELS, m.mine ? ink.sun : ink.paper);
    outline(c, ink, QUAD, m.mine ? ink.sun : ink.paper);
    c.fillStyle = ink.ink; c.fill(WHEELS);
    c.fillStyle = m.color; c.fill(QUAD); c.stroke(QUAD);
  },
  boat(c, ink, m) {                     // color; mine
    outline(c, ink, HULL, m.mine ? ink.sun : ink.paper);
    c.fillStyle = m.color; c.fill(HULL); c.stroke(HULL);
    c.lineWidth = 1.3; c.strokeStyle = ink.ink; c.stroke(THWARTS);
  },
  canoe(c, ink, m) {                    // color; mine
    outline(c, ink, CANOE, m.mine ? ink.sun : ink.paper);
    c.fillStyle = m.color; c.fill(CANOE); c.stroke(CANOE);
    c.lineWidth = 1.2; c.strokeStyle = ink.ink; c.stroke(SEATS);
  },
  player(c, ink, m) {                   // color
    c.beginPath(); c.arc(0, 0, 5, 0, 7);
    c.lineWidth = 4.5; c.stroke();
    c.lineWidth = 2; c.strokeStyle = ink.paper; c.stroke();
    c.fillStyle = m.color; c.fill();
  },
};

/** A border of `color` round a shape, with ink outside it, so it reads on any ground. */
function outline(c, ink, path, color) {
  c.lineWidth = 5.5; c.stroke(path);
  c.lineWidth = 3.5; c.strokeStyle = color; c.stroke(path);
  c.lineWidth = 1; c.strokeStyle = ink.ink;
}

/** Move marks apart until none overlap, keeping each as near its place as that allows. Places are in px from
 *  the dial's middle, and stay within `reach` of it. A `fixed` mark stays and the others make way; room: px it needs. */
export function spread(marks, reach) {
  const keep = (m) => { const d = Math.hypot(m.px, m.py); if (d > reach) { m.px *= reach / d; m.py *= reach / d; } };
  for (let pass = 0; pass < 16; pass++) {
    let moved = false;
    for (let i = 0; i < marks.length; i++) for (let j = i + 1; j < marks.length; j++) {
      const a = marks[i], b = marks[j], short = ((a.room ?? ROOM) + (b.room ?? ROOM)) / 2 - Math.hypot(b.px - a.px, b.py - a.py);
      if (short <= 0.1) continue;
      let dx = b.px - a.px, dy = b.py - a.py, d = Math.hypot(dx, dy);
      if (d < 0.01) { dx = Math.cos(j * 2.4); dy = Math.sin(j * 2.4); d = 1; }      // on the same spot: any way will do
      const move = (m, by) => { if (!m.fixed) { m.px += (dx / d) * by; m.py += (dy / d) * by; keep(m); } };
      const both = a.fixed || b.fixed ? 1 : 0.5;
      move(a, -short * both); move(b, short * both);
      moved = true;
    }
    if (!moved) break;
  }
}

/** How far, in few enough letters for the dial: to 10 m, then to 0.1 km, then to 1 km. */
export function distance(m) {
  const near = Math.round(m / 10) * 10;
  return near < 1000 ? `${near} m` : m < 9950 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 1000)} km`;
}

/** Where to write the distances of things pinned to the edge: each toward the middle from its pin, or a little to one
 *  side or further in if that's taken. pins: [{ px, py, text, w (px: how wide the text is) }], the most important last, as they get
 *  the first pick; taken: boxes to keep off, { x, y (the middle), w, h }. Neighbors just as far off share one; one with
 *  no room anywhere goes without. Returns [{ x, y (the middle), text }]. */
export function labels(pins, taken) {
  const boxes = [...taken], put = [];
  for (const p of [...pins].reverse()) {
    if (put.some((q) => q.text === p.text && Math.hypot(q.pin.px - p.px, q.pin.py - p.py) < ROOM * 1.6)) continue;
    const inward = Math.atan2(-p.py, -p.px);
    for (const [turn, more] of [[0, 0], [0.6, 0], [-0.6, 0], [1.1, 0], [-1.1, 0], [0, 12], [0.6, 12], [-0.6, 12], [0, 24]]) {
      const c = Math.cos(inward + turn), s = Math.sin(inward + turn), out = 1 + more + Math.min((p.w + PIN) / 2 / Math.max(Math.abs(c), 1e-6), (LETTERS + PIN) / 2 / Math.max(Math.abs(s), 1e-6));
      const box = { x: p.px + c * out, y: p.py + s * out, w: p.w, h: LETTERS };
      if (boxes.some((b) => Math.abs(b.x - box.x) < (b.w + box.w) / 2 && Math.abs(b.y - box.y) < (b.h + box.h) / 2)) continue;
      boxes.push(box); put.push({ x: box.x, y: box.y, text: p.text, pin: p });
      break;
    }
  }
  return put.map(({ x, y, text }) => ({ x, y, text }));
}

export class Minimap {
  /** pool: the workers. me(): { x, z, yaw }. snow(): { line, cover } as it lies on the ground just now. marks(): what to show, [{ kind, x, z, … }] (see MARKS), the most
   *  important last, as they're drawn in that order. hour(): the time of day, 0..24. */
  constructor({ ui, pool, me, marks, snow, hour }) {
    Object.assign(this, { pool, me, marks, snow, hour });
    this.zoom = 0;
    this.tiles = new Map();             // 'zoom:i:j' → { image, used, chart: { bare, high, lit }, top, from (the snow on it is as for this height) }
    this.asking = false;
    this.coming = new Set();            // the keys of those being made
    this.draws = 0; this.drawn = '';    // how often the ground was drawn, and what of it stands drawn now
    this.canvas = h('canvas', { role: 'img', 'aria-label': 'Compass and map of the island round you, showing other players, tents, ATVs and campfires' });
    this.land = h('canvas');            // the ground, north up, before it's turned
    this.time = h('div', { class: 'map-time' });
    this.el = h('section', { id: 'map', class: 'low', 'aria-label': 'Map' }, this.time, this.canvas);
    document.body.append(this.el);
    document.documentElement.style.setProperty('--map', `${SIZE}px`);       // for style.css to keep the sliders clear of it
    this.c = this.canvas.getContext('2d');
    const css = getComputedStyle(document.documentElement), ink = (n) => css.getPropertyValue(`--ui-${n}`).trim();
    this.ink = { ink: ink('ink'), paper: ink('paper'), dim: ink('paper-dim'), sun: ink('sun'), ground: ink('ground'), line: ink('line'), font: ink('display') };
    ui.dock({ el: this.el, key: 'KeyM' });
    const zoom = (by) => ({ toggle: () => { if (!this.el.hidden) this.setZoom(this.zoom + by); } });
    for (const code of ['Equal', 'NumpadAdd']) ui.keys.set(code, zoom(-1));
    for (const code of ['Minus', 'NumpadSubtract']) ui.keys.set(code, zoom(1));
  }

  setZoom(k) { this.zoom = Math.min(Math.max(k, 0), ZOOMS.length - 1); }

  /** Every frame, once the island is up. */
  update() {
    if (this.el.hidden) return;
    const time = clock(this.hour());
    if (time !== this.time.textContent) this.time.textContent = time;
    this.draw();
  }

  /** The land about (x, z), north up, on its own canvas; drawn again only when it has moved or a tile has come.
   *  Returns how far (px of that canvas) the spot lies from the canvas's corner: it's drawn to whole pixels. */
  ground(x, z, res) {
    const { scale } = ZOOMS[this.zoom], k = res / scale, n = Math.ceil(R * res) * 2 + 4;
    const l = Math.floor(x * k) - n / 2, a = Math.floor(z * k) - n / 2, from = Math.round(snowFrom(this.snow()) / 5) * 5, now = `${this.zoom}:${l}:${a}:${n}:${from}`;
    if (now !== this.drawn) {
      this.drawn = now; this.draws++; this.from = from;
      if (this.land.width !== n) this.land.width = this.land.height = n;
      const c = this.land.getContext('2d');
      c.fillStyle = '#2d565e';          // the open sea (tileWorker.js, `chart`)
      c.fillRect(0, 0, n, n);
      const lacking = [], own = [];
      this.lay(c, COARSE, l, a, n, k, lacking);
      if (this.zoom !== COARSE) this.lay(c, this.zoom, l, a, n, k, own);
      this.next = (lacking.length ? lacking : own).sort((p, q) => p.far - q.far)[0];
    }
    if (this.next && !this.asking) this.ask(this.next);
    return [x * k - l, z * k - a];
  }

  /** Lay a zoom's tiles over the land's canvas, whose corner is (l, a) at k px to a meter; those missing go in `lacking`. */
  lay(c, level, l, a, n, k, lacking) {
    const size = ZOOMS[level].dot * TILE, s = size * k;
    for (let j = Math.floor(a / s); j * s < a + n; j++) for (let i = Math.floor(l / s); i * s < l + n; i++) {
      const key = `${level}:${i}:${j}`, t = this.tiles.get(key);
      if (!t) { lacking.push({ key, level, i, j, far: Math.hypot((i + 0.5) * s - l - n / 2, (j + 0.5) * s - a - n / 2) }); continue; }
      t.used = this.draws;
      if (t.from !== this.from) this.whiten(t);
      // to whole pixels, so no seams show between tiles
      const x = Math.round(i * s), y = Math.round(j * s);
      c.drawImage(t.image, x - l, y - a, Math.round((i + 1) * s) - x, Math.round((j + 1) * s) - y);
    }
  }

  /** Paint a tile with the snow there is now. */
  whiten(t) {
    if (t.from === undefined || Math.min(t.from, this.from) < t.top) t.image.getContext('2d').putImageData(new ImageData(snowed(t.chart, this.from), TILE, TILE), 0, 0);
    t.from = this.from;
  }

  /** Behind the title screen, where nothing else is waiting: have all the tiles made that show where you'll be standing, at every zoom.
   *  How many of them are here, 0..1. */
  stock() {
    const { x, z } = this.me();
    let n = 0, here = 0;
    ZOOMS.forEach(({ scale, dot }, level) => {
      const size = dot * TILE, r = (R + 4) * scale, at = (v) => Math.floor(v / size);
      for (let j = at(z - r); j <= at(z + r); j++) for (let i = at(x - r); i <= at(x + r); i++) {
        const key = `${level}:${i}:${j}`;
        n++;
        if (this.tiles.has(key)) here++; else if (this.coming.size < 3 && !this.coming.has(key)) this.make(key, level, i, j);
      }
    });
    return here / n;
  }

  /** Have one tile made. One at a time, so the land itself never waits long for the map. */
  ask({ key, level, i, j }) {
    this.asking = true; this.next = null;
    this.make(key, level, i, j).then(() => { this.asking = false; });
  }

  make(key, level, i, j) {
    const { dot, contour } = ZOOMS[level], size = dot * TILE;
    this.coming.add(key);
    return this.pool.run({ type: 'chart', x0: i * size, z0: j * size, size, n: TILE, contour }, 1).then((r) => {
      this.coming.delete(key); this.drawn = '';
      if (!r) return;
      this.tiles.set(key, { image: h('canvas', { width: TILE, height: TILE }), used: this.draws, chart: { bare: r.px, high: r.high, lit: r.lit }, top: r.high.reduce((p, q) => Math.max(p, q)) });      // painted when it's laid
      if (this.tiles.size > KEEP) for (const [k] of [...this.tiles].sort((a, b) => a[1].used - b[1].used).slice(0, KEEP / 4)) this.tiles.delete(k);
    });
  }

  draw() {
    const { c, ink } = this, Z = ZOOMS[this.zoom], me = this.me(), res = devicePixelRatio || 1, px = Math.round(SIZE * res);
    if (this.canvas.width !== px) {
      this.canvas.width = this.canvas.height = px;
      this.canvas.style.width = this.canvas.style.height = `${SIZE}px`;
    }
    // from here on in px from the middle
    c.setTransform(px / SIZE, 0, 0, px / SIZE, px / 2, px / 2);
    c.clearRect(-SIZE / 2, -SIZE / 2, SIZE, SIZE);
    c.lineJoin = c.lineCap = 'round';

    const [ox, oy] = this.ground(me.x, me.z, res);
    c.save();
    c.beginPath(); c.arc(0, 0, R + 1, 0, 7); c.clip();
    c.rotate(me.yaw);                   // what you face is up
    c.scale(1 / res, 1 / res);
    c.drawImage(this.land, -ox, -oy);
    c.restore();
    this.bar(Z);
    this.rim(me.yaw);

    const s = Math.sin(me.yaw), k = Math.cos(me.yaw);
    const marks = this.marks().map((m) => {
      const dx = (m.x - me.x) / Z.scale, dy = (m.z - me.z) / Z.scale, x = dx * k - dy * s, y = dx * s + dy * k, d = Math.hypot(x, y);
      const to = d > REACH ? REACH / d : 1;
      return { m, px: x * to, py: y * to, off: d > R, far: d * Z.scale };
    });
    spread([{ fixed: true, px: 0, py: 0, room: YOURS }, ...marks], REACH);
    for (const { m, px: x, py: y, off } of marks) {
      c.save();
      c.translate(x, y);
      c.strokeStyle = ink.ink;
      if (off) {                        // smaller, with a point toward it
        c.save();
        c.rotate(Math.atan2(y, x));
        c.beginPath(); c.moveTo(12.5, 0); c.lineTo(7.5, -4.5); c.lineTo(7.5, 4.5); c.closePath();
        c.lineWidth = 2; c.stroke();
        c.fillStyle = m.mine ? ink.sun : ink.paper; c.fill();
        c.restore();
        c.scale(0.78, 0.78);
      }
      MARKS[m.kind](c, ink, m);
      c.restore();
    }
    this.distances(marks, Z);
    this.needle();
  }

  /** How far off the things pinned to the edge are. */
  distances(marks, { scale, bar }) {
    const { c, ink } = this;
    c.font = `600 11px ${ink.font}`; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
    const pins = marks.filter((k) => k.off).map((k) => { const text = distance(k.far); return { px: k.px, py: k.py, text, w: c.measureText(text).width + 4 }; });
    const taken = [{ x: 0, y: R - 20, w: bar / scale + 4, h: 18 }, ...marks.map((k) => ({ x: k.px, y: k.py, w: PIN, h: PIN }))];      // the scale bar, and the marks themselves
    c.lineWidth = 4; c.strokeStyle = ink.ink; c.fillStyle = ink.paper;
    for (const { x, y, text } of labels(pins, taken)) { c.strokeText(text, x, y + 4); c.fillText(text, x, y + 4); }
  }

  /** You. */
  needle() {
    const { c, ink } = this;
    c.save();
    c.scale(NEEDLE_SCALE, NEEDLE_SCALE);
    c.lineWidth = 4; c.strokeStyle = ink.ink; c.stroke(NEEDLE);
    c.fillStyle = ink.paper; c.fill(NEEDLE);
    c.fillStyle = '#cf6f35'; c.fill(SHADE);
    c.lineWidth = 0.9; c.beginPath(); c.moveTo(0, -17); c.lineTo(0, 16); c.stroke();
    c.beginPath(); c.arc(0, 1.5, 3.1, 0, 7);
    c.fillStyle = ink.sun; c.fill(); c.lineWidth = 1.4; c.stroke();
    c.restore();
  }

  /** The compass card round the edge, turned so that its points lie where they are. Its letters stay upright. */
  rim(yaw) {
    const { c, ink } = this, mid = R + RIM / 2;
    const ring = (r, width, color, alpha = 1) => { c.globalAlpha = alpha; c.beginPath(); c.arc(0, 0, r, 0, 7); c.lineWidth = width; c.strokeStyle = color; c.stroke(); c.globalAlpha = 1; };
    ring(mid, RIM, ink.ground);
    ring(R, 3, ink.ink);
    ring(R + 1.5, 1.2, ink.paper, 0.9);
    ring(SIZE / 2 - 3.5, 1, ink.paper, 0.45);           // the poster's keyline, as on every panel
    for (let deg = 0; deg < 360; deg += 15) {
      if (deg % 90 === 0) continue;
      c.save();
      c.rotate(yaw + (deg * Math.PI) / 180);
      c.translate(0, -mid);
      if (deg % 45 === 0) {             // a diamond halfway between the letters
        c.beginPath(); c.moveTo(0, -5); c.lineTo(3, 0); c.lineTo(0, 5); c.lineTo(-3, 0); c.closePath();
        c.fillStyle = ink.dim; c.fill();
      } else { c.beginPath(); c.moveTo(0, 1); c.lineTo(0, 6.5); c.lineWidth = 1.4; c.strokeStyle = ink.line; c.stroke(); }
      c.restore();
    }
    c.textAlign = 'center'; c.textBaseline = 'alphabetic';
    c.font = `700 17px ${ink.font}`;
    ['N', 'E', 'S', 'W'].forEach((t, q) => {
      const a = yaw + (q * Math.PI) / 2, box = c.measureText(t);
      c.fillStyle = q ? ink.paper : ink.sun;
      c.fillText(t, Math.sin(a) * mid, -Math.cos(a) * mid + (box.actualBoundingBoxAscent - box.actualBoundingBoxDescent) / 2);
    });
  }

  /** The scale, along the foot of the land. */
  bar({ scale, bar }) {
    const { c, ink } = this, w = bar / scale / 2, y = R - 13;
    c.font = `600 11px ${ink.font}`; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
    const text = bar < 1000 ? `${bar} m` : `${bar / 1000} km`;
    for (const under of [true, false]) {
      c.strokeStyle = c.fillStyle = under ? ink.ink : ink.paper; c.lineWidth = under ? 4 : 1.5;
      c.beginPath(); c.moveTo(-w, y - 3); c.lineTo(-w, y); c.lineTo(w, y); c.lineTo(w, y - 3); c.stroke();
      if (under) c.strokeText(text, 0, y - 5); else c.fillText(text, 0, y - 5);
    }
  }
}
