// The player's side of the canoe. Getting in and out, sitting, looking about and fishing are as in the boat (boatHands.js);
// getting along is by paddle, from either seat:
//   W and S paddle ahead and back, A and D turn it · Shift: easy strokes, that the animals take no notice of · R keeps going
//   · in the bow, with nobody in the stern: Space, or just paddling, moves you there to steer
//   · C the fishing rod, from either seat; paddling again puts it away
import { BoatHands } from './boatHands.js';
import { Paddled, Paddler, TOP } from './canoe.js';

const CANOE = {
  kind: 'canoe', half: 0.45, ends: 2.43, calm: 1.6, top: TOP, wider: 1, eye: 1.13, aside: [1.0, 1.5, 2.2], modes: ['canoe', 'bow'],
  driving: 'is in the stern', slow: 'Slow down first. S paddles back.', taken: 'has taken the stern.', take: 'Move to the stern', teach: 'W and S to paddle, A and D to turn. Hold Shift for quiet, easy strokes.',
};

export class CanoeHands extends BoatHands {
  /** mate(id): a friend's Paddler, as they are drawn (avatars.js), or null. */
  constructor(parts, mate = () => null) {
    super(parts, CANOE);
    this.mate = mate;
    this.oars = new Paddler();
  }

  launch(a) { return new Paddled(this.island, { x: a.x, z: a.z, yaw: a.rot }, this.controls.solids); }

  /** Is the paddle in our hands? Not with a rod or binoculars in them, nor on the way in or out. */
  get paddling() { return this.seated && !this.rod?.out && !this.glass?.on; }

  begin(a, seat) {
    super.begin(a, seat);
    if (this.on !== a) return;
    const other = this.mate(seat ? a.by : a.crew[0]);
    this.oars.ask(0, 0); this.oars.next(); this.oars.side = -(other?.side ?? -1);      // on the side the other isn't
  }

  teach() {
    if (this.seat && !this.taught) { this.taught = true; this.ui.toast('W and S to paddle with them. Hold Shift for quiet, easy strokes.', { id: 'boat', time: 5000 }); return; }
    super.teach();
  }

  /** Our own stroke, dt s on. */
  row(dt, { go = 0, turn = 0 }) {
    const k = this.controls.keys;
    if (this.paddling) this.oars.ask(go, turn, k.has('ShiftLeft') || k.has('ShiftRight')); else this.oars.ask(0, 0);
    this.oars.step(dt);
  }

  drive(dt, f, how) {
    this.row(dt, how);
    f.step(dt, this.oars, this.mate(this.on.crew[0]));
  }

  crewing(dt, has) {
    if (this.to) { this.row(dt, {}); return; }
    const go = has('KeyW', 'ArrowUp') || this.controls.autoRun, back = has('KeyS', 'ArrowDown'), ready = this.t >= 0.6 && !this.fishing(go || back);
    if (has('Space') || (ready && !this.on.by && (go || back))) this.helm();
    this.row(dt, ready ? { go: (go ? 1 : 0) - (back ? 1 : 0), turn: (has('KeyD', 'ArrowRight') ? 1 : 0) - (has('KeyA', 'ArrowLeft') ? 1 : 0) } : {});
  }

  /** The stern can be had from the bow only once nobody is in it: they can both fish, and both paddle. */
  get spare() { return !!this.on && this.seat > 0 && !this.on.by; }

  self() { const s = super.self(); return s && { ...s, oar: this.paddling ? this.oars.told : 0 }; }

  saying() {
    if (this.seat && this.rod?.out && !this.to && !this.from && Math.abs(this.speed) <= 0.6) return { k: 'W', text: 'Put the rod away and paddle', note: 'E: get out' };
    return super.saying();
  }

  static walls(vehicles) { return BoatHands.walls(vehicles, CANOE); }
}
