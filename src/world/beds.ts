/** The project layers: the app in blue slate, Hiker in green marl, robotics in yellow sandstone with a few shells. */
import { clamp, css, fbm, hash, hex, lerp, mix, noise, smooth } from './noise';
import { BEDS, INK } from './palette';
import { Pen, TAU, type Item } from './pen';
import type { World } from './world';

const SLIVERS = ['#b9806a', '#ece4d0', '#7d90a3', '#dcb878', '#50687a', '#e6dcc4', '#a9b79f'].map(hex);
/** distance between two rows of marks, per layer */
const ROW = [15, 17, 10];

export function beds(w: World, ink: Item[]): Item[] {
  const { L, k, pens, thrust } = w, { W } = L, out: Item[] = [], n = BEDS.length;
  w.layerEdge = (i, x) => L.beds[i + 1] + (fbm(x / 230, (i + 1) * 3.1, 101, 3) * 34 + Math.sin(x / (W * 0.21) + (i + 1) * 1.7) * 9 - (x - W * 0.35) * 0.022) * (L.phone ? 0.5 : 1);
  const roof = (i: number, x: number) => i === 0 ? thrust(x) : w.layerEdge(i - 1, x);

  for (let i = 0; i < n; i++) {
    const path = new Path2D();
    for (let x = -10; x <= W + 10; x += 8) path.lineTo(x, roof(i, x));
    for (let x = W + 10; x >= -10; x -= 8) path.lineTo(x, w.layerEdge(i, x) + 1);
    path.closePath();
    out.push({ y0: L.beds[i] - L.vh * 0.4, y1: L.beds[i + 1] + 60, draw: c => { c.fillStyle = css(BEDS[i]); c.fill(path); } });
    if (i === 0) out.push(...slivers(w));
    const edge: number[] = [];
    for (let x = -8; x <= W + 8; x += 7) edge.push(x, w.layerEdge(i, x));
    pens.dark.line(edge, 2 * Math.sqrt(k));
    const pen = new Pen(BEDS[i][1] < 150 ? 'rgba(214,230,234,.34)' : css(INK, 0.4));
    partings(w, i, x => roof(i, x), pen);
    ink.push(...pen.items());
  }
  out.push(...shells(w));
  return out;
}

/** Thin slices of other rock caught under the thrust, thicker to the right. */
function slivers(w: World): Item[] {
  const { L, k, pens, thrust } = w, { W } = L, n = SLIVERS.length, out: Item[] = [];
  const base = (x: number) => Math.max(thrust(x), L.beds[0] - 6 + fbm(x / 190, 5, 102, 3) * 30 * k);
  const edge = (j: number, x: number) => j <= 0 ? thrust(x) : j >= n ? base(x) : lerp(thrust(x), base(x), clamp(j / n + noise(x / 170, j, 108) * 0.05));
  SLIVERS.forEach((color, j) => {
    const path = new Path2D();
    for (let x = -10; x <= W + 10; x += 8) path.lineTo(x, edge(j, x));
    for (let x = W + 10; x >= -10; x -= 8) path.lineTo(x, edge(j + 1, x));
    path.closePath();
    out.push({ y0: L.beds[0] - L.vh * 0.4, y1: L.beds[0] + 60, draw: c => { c.fillStyle = css(mix(color, hex('#6f7780'), 0.16)); c.fill(path); } });
    const line: number[] = [];
    for (let x = -8; x <= W + 8; x += 7) { const y = edge(j + 1, x); if (y - thrust(x) > 5) line.push(x, y); }
    if (line.length > 4) pens.dark.line(line, 1.5 * Math.sqrt(k));
    const pen = color[1] < 150 ? pens.light : pens.soft;
    for (let r = 0; r < 3; r++) for (let x = hash(r, j, 109) * 20; x < W; x += 16 + 20 * hash(x | 0, r + j * 9, 109)) {
      const f = (j + (r + 0.5) / 3) / n, y = (q: number) => lerp(thrust(q), base(q), f);
      if (base(x) - thrust(x) > 70 * k) pen.mark(x, y(x), x + 13, y(x + 13), 0.6);
    }
  });
  return out;
}

/** The grain of a layer: near its edges and away from words and pictures. */
function partings(w: World, i: number, roof: (x: number) => number, pen: Pen) {
  const { L, k } = w, { W } = L, seed = [0, 3, 4][i], rows = Math.round((L.beds[i + 1] - L.beds[i]) / ROW[i]);
  const thick = (x: number) => w.layerEdge(i, x) - roof(x);
  for (let r = 0; r < rows; r++) {
    const f = (r + 0.5) / rows, at = (x: number) => roof(x) + f * thick(x);
    if (i === 0 && f < 0.3) continue;   // the slivers are there
    let x = -20 + hash(r, seed, 103) * 30;
    for (let q = 0; x < W + 10; q++) {
      const h = hash(q, r * 7 + seed * 300, 104), y = at(x), edge = Math.min(f, 1 - f) * thick(x);
      const keep = w.calm(x, y) * (0.25 + 0.75 * smooth(110 * k, 12, edge) + 0.5 * smooth(W * 0.72, W, x));
      const ok = h < keep && w.calm(x + 24, y) > 0.3;
      if (i === 0) { // long flat cleavage
        const l = 16 + 40 * h;
        if (ok) pen.mark(x, y, x + l, at(x + l), 0.6);
        x += l * 0.7 + 8;
      } else if (i === 1) { // ripples
        const l = 12 + 12 * h;
        if (ok) pen.mark(x, y, x + l, at(x + l), 0.65, q % 2 ? 2.4 : -2.4);
        x += l + 5;
      } else { // pebbles
        const a = 1.6 + 5 * hash(q, r, 107) ** 2, cy = y + (h - 0.5) * 7;
        if (ok && h < keep * 0.6) for (let t = 0; t < 6.5; t += 0.9)
          pen.mark(x + Math.cos(t) * a * 1.5, cy + Math.sin(t) * a, x + Math.cos(t + 0.9) * a * 1.5, cy + Math.sin(t + 0.9) * a, 0.45);
        x += 13 + a * 3;
      }
    }
  }
}

/** Ammonites around the robot in the yellow layer, where neither it nor the text is. */
function shells(w: World): Item[] {
  const { L } = w, { W } = L, top = L.beds[2], bottom = L.beds[3];
  if (L.phone || W < L.col + 900) return [];
  const pen = new Pen(css(INK, 0.62)), bodies: Path2D[] = [], TURNS = 3.1;
  const ammonite = (x: number, y: number, r: number, a0: number) => {
    const body = new Path2D(), radius = (t: number) => r * Math.exp((t / (TURNS * TAU) - 1) * 2.4);
    const at = (t: number, q: number): [number, number] => [x + Math.cos(t + a0) * q, y + Math.sin(t + a0) * q];
    let was: [number, number] = [x, y];
    for (let t = 0; t <= TURNS * TAU; t += 0.16) {
      const q = radius(t), p = at(t, q);
      if (t) pen.mark(...was, ...p, 0.8 + q / r * 0.7);
      if (t > (TURNS - 1) * TAU) body.lineTo(...p);
      if (t > TAU * 0.8) { const inner = q * Math.exp(-2.4 / TURNS); pen.mark(...p, ...at(t - 0.13, inner + (q - inner) * 0.12), 0.7, 1.2); }   // ribs
      was = p;
    }
    bodies.push(body);
  };
  const y = (f: number) => lerp(top, bottom, f);
  ammonite(L.col + 634, y(0.8), 25, 2.2); ammonite(W - 62, y(0.84), 14, 0.4); ammonite(L.col + 628, y(0.2), 10, 4);
  return [{ y0: top, y1: bottom, draw: c => { c.fillStyle = '#c7a45f'; for (const b of bodies) c.fill(b); } }, ...pen.items()];
}
