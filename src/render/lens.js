// What the binoculars magnify (game/binoculars.js), for whatever is drawn plainer the farther off it is: seen eight times as large, a bird 40 m
// off should be drawn as if it were 5 m away. Only within what they show, though, or the whole island would be drawn as if it were close by.
const D = Math.PI / 180;

export const lens = {
  zoom: 1,                      // how many times larger things look than with bare eyes
  x: 0, z: -1,                  // which way it looks, over the ground
  half: 0,                      // radians to either side of that it takes in

  /** Every frame, once the camera is as it will be drawn. */
  set(camera, zoom) {
    this.zoom = zoom;
    if (zoom <= 1) return;
    const e = camera.matrixWorld.elements, up = Math.tan((camera.fov * D) / 2), level = Math.hypot(e[8], e[10]);
    if (level > 0.05) { this.x = -e[8] / level; this.z = -e[10] / level; }
    const ahead = level - Math.abs(e[9]) * up;
    this.half = ahead > 0.01 ? Math.atan((up * camera.aspect) / ahead) + 1e-4 : Math.PI;      // out to the picture's corners, which take in more the steeper one looks (straight up or down, that's every way)
  },

  /** Is something at (dx, dz) from the eyes, r m round, among what's magnified, or within `more` radians of it? */
  takes(dx, dz, r = 0, more = 0) {
    if (this.zoom <= 1) return false;
    const d = Math.hypot(dx, dz);
    if (d <= r) return true;
    const off = Math.acos(Math.min(Math.max((dx * this.x + dz * this.z) / d, -1), 1));
    return off < this.half + more + (r ? Math.asin(r / d) : 0);
  },
};
