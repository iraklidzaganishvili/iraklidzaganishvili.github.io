/** Ink for drawings that belong to the page instead of the painted rock. The same hand as src/world/pen.ts, but as SVG paths. */
import { hash, noise } from '../world/noise';

export type Point = [number, number];

const NS = 'http://www.w3.org/2000/svg';

/** An SVG that is only a drawing: it takes no clicks, and a screen reader skips it. */
export function drawing(className: string): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', className);
  svg.setAttribute('aria-hidden', 'true');
  return svg;
}

const at = ([x, y]: Point) => `${x.toFixed(1)} ${y.toFixed(1)}`;

/** The area inside these points. */
export const area = (points: Point[]) => 'M' + points.map(at).join('L') + 'z';

export const fill = (points: Point[], color: string) => `<path d="${area(points)}" fill="${color}"/>`;

/** A line whose weight changes a little on the way, as pens do. It is a filled shape, not a stroke. */
export function line(points: Point[], weight: number, color: string, { closed = false, taper = false } = {}): string {
  const path = closed ? [...points, points[0]] : points, n = path.length;
  const left: Point[] = [], right: Point[] = [];
  path.forEach(([x, y], i) => {
    const a = path[i ? i - 1 : closed ? n - 2 : 0], b = path[i < n - 1 ? i + 1 : closed ? 1 : n - 1];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l;
    const half = weight / 2 * (0.62 + 0.55 * hash(Math.round(x * 3), Math.round(y * 3), 6)) * (taper ? 1 - i / n * 0.9 : 1);
    left.push([x + nx * half, y + ny * half]);
    right.push([x - nx * half, y - ny * half]);
  });
  // a closed line is a ring: the way back runs the other way round, so the middle stays empty
  const d = closed ? area(left) + area(right.reverse()) : area([...left, ...right.reverse()]);
  return `<path d="${d}" fill="${color}"/>`;
}

/** One short stroke, thick in the middle and pointed at both ends, bowed sideways by `bow`. Many of them go into one `marks`. */
export function mark([ax, ay]: Point, [bx, by]: Point, weight: number, bow = 0): string {
  const l = Math.hypot(bx - ax, by - ay) || 1, nx = -(by - ay) / l, ny = (bx - ax) / l, mx = (ax + bx) / 2 + nx * bow, my = (ay + by) / 2 + ny * bow;
  return `M${at([ax, ay])}Q${at([mx + nx * weight, my + ny * weight])} ${at([bx, by])}Q${at([mx - nx * weight, my - ny * weight])} ${at([ax, ay])}z`;
}
export const marks = (strokes: string[], color: string) => `<path d="${strokes.join('')}" fill="${color}"/>`;

/** The straight sides between these corners as a chisel leaves them: a point about every `step` px, up to `rough` px off the line. */
export function chiselled(corners: Point[], rough: number, step: number, seed: number): Point[] {
  const out: Point[] = [];
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % corners.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(l / step));
    for (let k = 0; k < n; k++) {
      const t = (k + (k ? (hash(k, i, seed) - 0.5) * 0.7 : 0)) / n;
      const off = noise(k * 0.9 + i * 13.7, seed * 3.1, seed) * rough;
      out.push([a[0] + (b[0] - a[0]) * t - (b[1] - a[1]) / l * off, a[1] + (b[1] - a[1]) * t + (b[0] - a[0]) / l * off]);
    }
  });
  return out;
}

export const shift = (points: Point[], dx: number, dy: number): Point[] => points.map(([x, y]) => [x + dx, y + dy]);
