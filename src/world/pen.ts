/** Ink: tapered strokes collected per colour and per slab of page, so thousands of them draw as a few fills. */
import { hash } from './noise';

export type Ctx = OffscreenCanvasRenderingContext2D;
/** Something to draw, and the strip of the page it touches. */
export interface Item { y0: number; y1: number; draw(c: Ctx): void }
export const TAU = Math.PI * 2;

const SLAB = 256;

export class Pen {
  private slabs = new Map<number, Path2D>();
  constructor(readonly color: string) {}

  private slab(y: number): Path2D {
    const k = Math.floor(y / SLAB);
    let p = this.slabs.get(k);
    if (!p) this.slabs.set(k, p = new Path2D());
    return p;
  }

  /** A line from a to b, `w` wide in the middle, bowed sideways by `bow`. */
  mark(ax: number, ay: number, bx: number, by: number, w: number, bow = 0) {
    const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
    const mx = (ax + bx) / 2 + nx * bow, my = (ay + by) / 2 + ny * bow, p = this.slab((ay + by) / 2);
    p.moveTo(ax, ay);
    p.quadraticCurveTo(mx + nx * w, my + ny * w, bx, by);
    p.quadraticCurveTo(mx - nx * w, my - ny * w, ax, ay);
    p.closePath();
  }

  /** A long line through x,y,x,y... whose weight changes a little on the way. */
  line(pts: number[], w: number, taper = false) {
    const n = pts.length / 2;
    const half = (k: number) => w * 0.5 * (0.62 + 0.55 * hash(Math.round(pts[k * 2] * 3), Math.round(pts[k * 2 + 1] * 3), 6)) * (taper ? 1 - (k / n) * 0.9 : 1);
    for (let i = 0; i < n - 1; i++) {
      const [ax, ay, bx, by] = pts.slice(i * 2, i * 2 + 4), l = Math.hypot(bx - ax, by - ay) || 1, nx = -(by - ay) / l, ny = (bx - ax) / l;
      const a = half(i), b = half(i + 1), p = this.slab((ay + by) / 2);
      p.moveTo(ax + nx * a, ay + ny * a); p.lineTo(bx + nx * b, by + ny * b);
      p.lineTo(bx - nx * b, by - ny * b); p.lineTo(ax - nx * a, ay - ny * a);
      p.closePath();
    }
  }

  dot(x: number, y: number, r: number) {
    const p = this.slab(y);
    p.moveTo(x + r, y); p.ellipse(x, y, r, r * 0.8, 0, 0, TAU);
  }

  /** A stroke is filed under its middle, so a slab may reach a little over its own edges. */
  items(): Item[] {
    return [...this.slabs].map(([k, p]) => ({ y0: k * SLAB - 260, y1: (k + 1) * SLAB + 260, draw: (c: Ctx) => { c.fillStyle = this.color; c.fill(p); } }));
  }
}
