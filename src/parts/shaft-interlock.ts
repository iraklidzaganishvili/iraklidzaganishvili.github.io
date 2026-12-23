/**
 * The interlock of the Secure stage, to play with. The rope is the connection the build works through. Four settings,
 * the four carabiners, would close that connection, so they wait on a sling:
 *
 *   whole      the safe settings go onto the rope as the build passes; the four follow when it has left the stage
 *   clipping   the button was pressed: all four go onto the rope while the build still hangs on it
 *   cut        one of them cut it. The build is stuck, its lamp is out, everything below is gone
 *   splicing   the rope comes back up and is knotted, the four return to their sling, the build goes on
 *
 * If a visitor leaves the rope cut and scrolls on, it stays cut for the rest of the run, because those stages never
 * happened; past the end of the run it mends itself, because the page below hangs on it too.
 */
import { stage, type Frame } from '../stage';
import { smooth } from '../world/noise';
import { Chain } from './shaft-chain';
import type { Line, Rig, Scene } from './shaft-line';

type State = 'whole' | 'clipping' | 'cut' | 'splicing';

const button = document.querySelector<HTMLButtonElement>('#cut')!, status = document.querySelector<HTMLElement>('#cut-status')!, note = document.querySelector<HTMLElement>('#cut-note')!;
const words = status.firstElementChild!;
const APPLY = button.textContent!, PUT_BACK = 'Put the four back';
const SAY = {
  start: words.textContent!,
  cut: "One of the four turned off remote access while the build was still using it. The build can't reach the machine to finish.",
  back: 'The settings that are safe go on first. The four wait until the build has let go.',
};
status.dataset.longest = SAY.cut;           // the room for it is kept from the start, see shaft.css

const GRAVITY = 2500;                       // px per second squared: a big shaft seen from far away
const RISE = 0.9;                            // seconds until the end of the rope is back up
const MEND = 0.8;                           // seconds until it hangs still again
const LET_GO = [0.36, 0.5, 0.62, 0.72];     // when each tie to the rock gives way after the cut, seconds

export class Interlock {
  /** the caver has to stay here, null when he may move */
  hold: number | null = null;
  /** his lamp, 0 to 1 */
  power = 1;
  /** the rope jerks when it is cut and when it is tied again; shaft.ts moves the caver with it */
  onJerk: (strength: number) => void = () => {};

  private state: State = 'whole';
  private time = 0;                         // seconds in this state
  private again = false;                    // pressed while the rope was still on its way up
  private armed = false;                    // the four are back on the sling and may go
  private cutter = 3;
  private queue: { wait: number; goal: number }[] = Array.from({ length: 4 }, () => ({ wait: 0, goal: 0 }));
  private swing = [0, 0, 0, 0];             // speed of the ties that hang from their bolts
  private start = { x: 0, y: 0 };           // where the end of the rope was when it was called back
  private mending: { x: number; y: number }[] | null = null;   // how far each point still is from hanging straight
  private mended = 0;                       // seconds since the ends were tied
  private rig!: Rig;                        // from the first drawing on; press() can come before that
  readonly scene: Scene = {
    cut: null, stub: null, hangs: 0, fallen: null, from: 0, untied: [0, 0, 0, 0], burst: 0, knots: [], shown: Infinity, depth: 0,
    four: Array.from({ length: 4 }, () => ({ on: 0, guilty: false })),
  };

  constructor(private line: Line) {
    button.addEventListener('click', () => this.press());
  }

  get stopped() { return this.state === 'cut' || this.state === 'splicing'; }

  /** a new layout: everything hangs somewhere else now, so whatever was falling is over */
  fit(rig: Rig) {
    const cut = this.state === 'cut';
    this.rig = this.line.rig = rig;
    this.settle(false);
    if (cut) { this.hold = rig.spots[this.cutter] - this.clearance; this.sever(true); }
  }

  /** how far under the caver the rope can be cut without cutting him */
  private get clearance() { return this.rig.phone ? 46 : 80; }

  private press() {
    if (!this.rig) return;                  // no mountain yet, or it cannot be painted: there is no rope to cut
    switch (this.state) {
      case 'whole': this.apply(); break;
      case 'clipping':                      // quick enough: nothing was cut yet
        this.state = 'whole'; this.hold = null; this.send(0, [0, 1, 2, 3], 0); this.tell(APPLY, SAY.back); break;
      case 'cut': this.again = false; this.mend(); break;
      case 'splicing': this.again = !this.again; this.tell(this.again ? PUT_BACK : APPLY, SAY.back); break;
    }
    stage.wake();
  }

  private tell(label: string, text: string, aloud = true) {
    status.setAttribute('aria-live', aloud ? 'polite' : 'off');
    if (button.textContent !== label) button.textContent = label;
    if (words.textContent !== text) words.textContent = text;
    note.classList.toggle('off', label !== APPLY);
  }

  /** sends the four to the rope (1) or back to the sling (0), one after another */
  private send(goal: number, order: number[], every: number) {
    order.forEach((i, k) => { this.queue[i] = { wait: k * every, goal }; });
  }

  private y = 0;                            // where the caver is
  private apply() {
    const { spots, top } = this.rig, room = this.clearance;
    this.state = 'clipping'; this.time = 0; this.armed = false;
    // the first place on the rope below him, so that he keeps his piece of it
    const below = spots.findIndex(s => s - room >= this.y);
    this.cutter = below < 0 ? 3 : below;
    this.hold = Math.min(Math.max(this.y, top + 24), spots[this.cutter] - room);
    this.send(0, [0, 1, 2, 3], 0);
    this.tell(PUT_BACK, words.textContent!);
    if (stage.reduced) this.sever(true);
  }

  /** The cut. `still`: only the state after it, without the fall. */
  private sever(still: boolean) {
    const { scene, rig, cutter } = this, cut = rig.spots[cutter], hangs = this.hold! + (rig.phone ? 6 : 12), gap = rig.phone ? 6 : 9;
    this.state = 'cut'; this.time = 0; this.mending = null;
    scene.cut = cut; scene.hangs = hangs;
    scene.four.forEach((one, i) => { one.on = 1; one.guilty = i === cutter; });
    this.send(1, [0, 1, 2, 3], 0);
    const pieces = Math.max(3, Math.round((cut - hangs) / gap));
    scene.stub = new Chain(pieces + 1, (cut - hangs) / pieces, rig.x, hangs);
    scene.stub.held.set(0, { x: rig.x, y: hangs });
    this.tell(PUT_BACK, SAY.cut);
    if (still) { this.power = 0; this.gone(); return; }

    const { fallen, tail } = this.hang(cut);
    rig.anchors.forEach(y => fallen.held.set(this.point(y), { x: rig.x, y }));
    fallen.held.set(tail, { x: rig.x, y: fallen.y[tail] });
    // the tension that was in the rope goes off sideways at both ends
    const kick = rig.phone ? 0.5 : 1;
    for (let i = 0; i < 9; i++) fallen.push(i, -520 * kick * (1 - i / 9), -260 * kick * (1 - i / 9));
    for (let i = 1; i <= pieces; i++) scene.stub.push(i, 330 * kick * (i / pieces) ** 2, -420 * kick * (i / pieces));
    scene.burst = 1;
    this.onJerk(1);
  }

  /** The rope below the cut, as a piece that can fall, long enough to leave the window. `y`: where its upper end is now. */
  private hang(y: number) {
    const { rig, scene } = this, from = scene.cut!, gap = rig.phone ? 7 : 10, count = Math.min(190, Math.ceil(Math.min(rig.bottom - from, innerHeight * 1.5) / gap));
    scene.fallen = new Chain(count, gap, rig.x, y); scene.from = from;
    return { fallen: scene.fallen, tail: count - 1 };
  }
  private point(y: number) { const { fallen, from } = this.scene; return Math.min(fallen!.count - 1, Math.round((y - from) / fallen!.gap)); }

  /** the fallen piece has left the picture, with the carabiners that were on it */
  private gone() {
    const { scene, rig } = this;
    scene.fallen = null; scene.burst = 0;
    scene.untied = rig.anchors.map(() => 1);
    this.swing = [0, 0, 0, 0];
  }

  private mend() {
    const { scene, rig } = this;
    this.tell(APPLY, SAY.back);
    if (stage.reduced) { this.keepKnot(); this.settle(false); return; }
    this.state = 'splicing'; this.time = 0;
    // if it is still falling it is caught where it is, else it comes up from below the window
    const vh = innerHeight, away = Math.min(vh * 0.75, Math.max(vh * 0.3, scrollY + vh - scene.cut! + 20)), falling = scene.fallen && scene.fallen.y[0] - scene.cut! < away;
    const fallen = falling ? scene.fallen! : this.hang(scene.cut! + away).fallen;
    fallen.held.clear();
    this.start = { x: fallen.x[0], y: fallen.y[0] };
  }

  /** the ends meet */
  private tie() {
    const { scene, rig } = this, { fallen } = scene, cut = scene.cut!;
    this.mending = Array.from(fallen!.x, (x, i) => ({ x: x - rig.x, y: fallen!.y[i] - (cut + i * fallen!.gap) }));
    this.mended = 0;
    this.keepKnot();
    scene.cut = null; scene.stub = null;
    this.state = 'whole'; this.time = 0; this.hold = null;
    scene.four.forEach(one => { one.guilty = false; });
    this.send(0, [3, 2, 1, 0], 0.1);
    this.onJerk(-0.5);
    if (this.again) { this.again = false; this.apply(); }
  }

  private keepKnot() { if (!this.scene.knots.includes(this.cutter)) this.scene.knots.push(this.cutter); }

  /** Back to an unbroken rope at once. `silent`: nobody pressed anything, so nothing is read out. */
  private settle(silent: boolean) {
    const { scene } = this, past = this.rig && this.y > this.rig.anchors[0];
    this.state = 'whole'; this.time = 0; this.hold = null; this.again = false; this.mending = null; this.power = 1;
    Object.assign(scene, { cut: null, stub: null, fallen: null, burst: 0, untied: [0, 0, 0, 0] });
    scene.four.forEach(one => { one.on = past ? 1 : 0; one.guilty = false; });
    this.send(past ? 1 : 0, [0, 1, 2, 3], 0);
    if (silent) this.tell(APPLY, SAY.start, false);
  }

  /** `y`: where the caver is. Returns true while something moves. */
  frame(f: Frame, y: number): boolean {
    const { scene, rig } = this;
    this.y = y; this.time += f.dt;
    if (this.stopped && f.y > rig.anchors[3] + (rig.phone ? 40 : 90)) {   // scrolled past the run: let down a new rope
      this.keepKnot();
      this.settle(true);
      if (!stage.reduced) scene.shown = f.y;
    }
    if (scene.shown < rig.bottom) scene.shown = scene.shown > f.y + f.vh * 1.2 ? Infinity : scene.shown + f.dt * 3600;
    if (!this.stopped) scene.depth = y;

    let busy = this.carry(f.dt);
    if (this.state === 'whole') this.follow(y);
    if (this.state === 'clipping') { this.close(y); busy = true; }
    if (this.state === 'cut') busy = this.fall(f) || busy;
    if (this.state === 'splicing') { this.haul(f.dt); busy = true; }
    if (this.mending) { this.mended += f.dt; this.calm(); busy = true; }
    this.light();
    return busy || scene.shown < rig.bottom || this.time < 1;
  }

  /** moves each of the four towards where it was sent */
  private carry(dt: number): boolean {
    let busy = false;
    this.scene.four.forEach((one, i) => {
      const q = this.queue[i];
      if (one.on === q.goal) return;
      busy = true;
      if (stage.reduced) { one.on = q.goal; return; }
      q.wait -= dt;
      if (q.wait <= 0) one.on = q.goal ? Math.min(1, one.on + dt / 0.17) : Math.max(0, one.on - dt / 0.24);
    });
    return busy;
  }

  /** in the right order: the four go on once the build has left the stage, and come off again if the visitor goes back up */
  private follow(y: number) {
    const goal = y > this.rig.anchors[0] + 8 ? 1 : 0;
    if (this.queue.every(q => q.goal === goal)) return;
    this.send(goal, goal ? [0, 1, 2, 3] : [3, 2, 1, 0], 0.11);
  }

  private close(y: number) {
    const { four } = this.scene, near = Math.abs(y - this.hold!) < 5;
    if (!this.armed) {
      if (four.some(one => one.on > 0) || (!near && this.time < 0.8)) return;
      this.armed = true;
      // the farthest first, the one that cuts last
      this.send(1, [0, 1, 2, 3].sort((a, b) => Math.abs(b - this.cutter) - Math.abs(a - this.cutter)), 0.12);
    }
    if (four.every(one => one.on === 1)) this.sever(false);
  }

  private fall(f: Frame): boolean {
    const { scene, rig, time } = this;
    if (time > 4.6) return false;
    scene.burst = Math.max(0, scene.burst - f.dt / 0.2);
    scene.stub?.step(f.dt, GRAVITY, 4, rig.walls[1], 0.988);
    if (scene.fallen) {
      rig.anchors.forEach((y, i) => { if (time > LET_GO[i]) scene.fallen!.held.delete(this.point(y)); });
      if (time > LET_GO[3]) scene.fallen.held.clear();
      scene.fallen.step(f.dt, GRAVITY, rig.walls[0], rig.walls[1]);
      if (time > 3 || scene.fallen.y.every(y => y > scene.cut! + f.vh * 1.6)) { scene.fallen = null; }
    }
    // each tie swings down on its bolt when it has lost the rope
    scene.untied.forEach((at, i) => {
      if (time < LET_GO[i]) return;
      this.swing[i] += ((1 - at) * 150 - this.swing[i] * 3.4) * f.dt;
      scene.untied[i] = at + this.swing[i] * f.dt;
    });
    if (time + f.dt > 4.6) { scene.untied = rig.anchors.map(() => 1); this.swing = [0, 0, 0, 0]; }
    return true;
  }

  /** the end of the fallen rope is pulled up to the stub */
  private haul(dt: number) {
    // it slows down more gently than things fall, so the rope below never overtakes its own end
    const { scene, rig, start } = this, t = Math.min(1, this.time / RISE), up = 1 - (1 - t) ** 2, cut = scene.cut!;
    scene.burst = 0;
    scene.fallen!.held.set(0, { x: start.x + (rig.x - start.x) * up - Math.sin(Math.PI * up) * (rig.phone ? 9 : 26), y: start.y + (cut - start.y) * up });
    scene.fallen!.step(dt, GRAVITY, rig.walls[0], rig.walls[1]);
    // and the stub is held still for it
    const stub = scene.stub!, tail = stub.count - 1, k = smooth(0.35, 0.95, t);
    if (k > 0) stub.held.set(tail, { x: stub.x[tail] + (rig.x - stub.x[tail]) * k, y: stub.y[tail] + (cut - stub.y[tail]) * k });
    stub.step(dt, GRAVITY, 4, rig.walls[1]);
    if (t === 1) this.tie();
  }

  /** tension comes back into the rope: what is left of its swing dies away, and the ties take hold again */
  private calm() {
    const { scene, rig, mending, mended: t } = this, { fallen } = scene;
    if (!fallen || t >= MEND) { this.mending = scene.fallen = null; scene.untied = [0, 0, 0, 0]; return; }
    const side = Math.exp(-6 * t) * Math.cos(24 * t), down = Math.exp(-9 * t);
    mending!.forEach((off, i) => { fallen.x[i] = rig.x + off.x * side; fallen.y[i] = scene.from + i * fallen.gap + off.y * down; });
    scene.untied = scene.untied.map((at, i) => Math.min(at, 1 - smooth(0.06 * i, 0.06 * i + 0.22, t)));
  }

  /** a lamp that fails, and one that takes a moment to catch */
  private light() {
    const { time } = this, off = this.state === 'cut' || this.state === 'splicing';
    if (off) this.power = this.state === 'splicing' || time > 0.34 ? 0 : [1, 0.15, 0.8, 0.7, 0.1, 0.5, 0.35][Math.floor(time / 0.05)];
    else if (this.power < 1) this.power = time < 0.07 ? 0.6 : time < 0.14 ? 0.15 : 1;
  }
}
