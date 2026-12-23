/**
 * A rope that can fall: points on a line, kept one gap apart (Verlet integration). Every point remembers where it was
 * a moment ago instead of its speed, so moving a point by hand also gives it speed, and the rope behaves.
 */
export interface Point { x: number; y: number }

const STEP = 1 / 240;                 // a fixed step, so it falls the same on every screen
const SWEEPS = 14;                    // how often the gaps are put right per step; more is less stretchy

export class Chain {
  readonly x: Float64Array;
  readonly y: Float64Array;
  /** points that something holds on to, and where */
  readonly held = new Map<number, Point>();
  private wasX: Float64Array;
  private wasY: Float64Array;
  private left = 0;

  /** hangs straight down from x, y */
  constructor(readonly count: number, readonly gap: number, x: number, y: number) {
    this.x = new Float64Array(count).fill(x);
    this.y = Float64Array.from({ length: count }, (_, i) => y + i * gap);
    this.wasX = this.x.slice();
    this.wasY = this.y.slice();
  }

  /** gives a point a speed, in px per second */
  push(i: number, vx: number, vy: number) {
    this.wasX[i] -= vx * STEP;
    this.wasY[i] -= vy * STEP;
  }

  /** `air`: how much of a sideways speed is left after one step */
  step(seconds: number, gravity: number, from: number, to: number, air = 0.9965) {
    for (this.left += seconds; this.left >= STEP; this.left -= STEP) {
      this.fall(gravity, air);
      for (let i = 0; i < SWEEPS; i++) this.pull(i % 2 === 0);
      this.walls(from, to);
    }
  }

  private fall(gravity: number, air: number) {
    const { x, y, wasX, wasY } = this;
    for (let i = 0; i < this.count; i++) {
      const vx = (x[i] - wasX[i]) * air, vy = (y[i] - wasY[i]) * 0.9985;
      wasX[i] = x[i]; wasY[i] = y[i];
      x[i] += vx; y[i] += vy + gravity * STEP * STEP;
    }
    this.hold();
  }

  private hold() {
    for (const [i, p] of this.held) { this.x[i] = p.x; this.y[i] = p.y; }
  }

  /** Neighbours go back to one gap apart. Every second one is also kept from folding flat, because a rope has a thickness. */
  private pull(down: boolean) {
    const last = this.count - 1;
    for (let k = 0; k < last; k++) {
      const i = down ? k : last - 1 - k;
      this.link(i, i + 1, this.gap, false);
      if (i + 2 <= last) this.link(i, i + 2, this.gap * 1.45, true);
    }
    this.hold();
  }

  private link(a: number, b: number, length: number, onlyPush: boolean) {
    const { x, y } = this, dx = x[b] - x[a], dy = y[b] - y[a], now = Math.hypot(dx, dy) || 0.001;
    if (onlyPush && now >= length) return;
    const part = (now - length) / now / 2;
    x[a] += dx * part; y[a] += dy * part;
    x[b] -= dx * part; y[b] -= dy * part;
  }

  /** the rock on both sides: soft, and it takes most of the speed */
  private walls(from: number, to: number) {
    for (let i = 0; i < this.count; i++) {
      const inside = Math.min(to, Math.max(from, this.x[i])), speed = this.x[i] - this.wasX[i];
      if (inside === this.x[i]) continue;
      this.x[i] = inside;
      this.wasX[i] = inside + speed * 0.3;
    }
  }
}
