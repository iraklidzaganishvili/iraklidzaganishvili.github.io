/** The upper block: rock that was folded, broken by a fault and pushed over the layers below. */
import { clamp, css, fbm, hash, hex, lerp, mix, noise, smooth } from './noise';
import type { Layout } from './geom';
import { Pen, type Item } from './pen';
import { INK } from './palette';
import type { World } from './world';

const FOLDED = ['#ece4d0', '#7d90a3', '#dcb878', '#c99a7e', '#50687a', '#e6dcc4', '#a9b79f', '#b9806a', '#8fa0ae', '#e3c891'].map(hex);
const STEP = 6;  // px between two points of a bed

/** The thrust: the surface the block slid on. It climbs to the right. */
export function thrustLine(L: Layout): (x: number) => number {
  const rise = L.vh * (L.phone ? 0.05 : 0.2), k = L.phone ? 0.62 : clamp(L.W / 1440, 0.8, 1.25);
  return x => L.beds[0] - smooth(L.rope.x * 0.7, L.W, x) * rise + fbm(x / 160, 2.2, 95, 3) * 26 * k;
}

/** Returns the fills; the lines go to `ink`, cut off at the ground so none of them sticks out into the sky. */
export function strata(w: World, ink: Item[]): Item[] {
  const { L, k, surf, thrust } = w, pens = { dark: new Pen(css(INK, 0.82)), soft: new Pen(css(INK, 0.42)), light: new Pen('rgba(240,244,240,.5)') }, { W } = L, bottom = L.beds[0], out: Item[] = [];
  const faultX = (y: number) => W * 0.66 + (y - L.vh * 0.7) * 0.36 + noise(y / 30, 1, 3) * 3;

  const block = new Path2D();
  block.moveTo(-10, surf(0));
  for (let x = -10; x <= W + 10; x += 2) block.lineTo(x, surf(x));
  for (let x = W + 10; x >= -10; x -= 8) block.lineTo(x, thrust(x));
  block.closePath();

  for (const right of [false, true]) {
    const half = new Path2D(), far = right ? W + 20 : -20;
    half.moveTo(far, -20);
    for (let y = -20; y < bottom + 100; y += 8) half.lineTo(faultX(y), y);
    half.lineTo(far, bottom + 100);
    half.closePath();
    const fills = foldedBeds(w, right, pens, (x, y) => (x > faultX(y)) === right);
    out.push({ y0: 0, y1: bottom + 60, draw: c => {
      c.save(); c.clip(block); c.clip(half);
      for (const f of fills) { c.fillStyle = f.color; c.fill(f.path); }
      const g = c.createLinearGradient(0, L.vh * 0.2, 0, bottom);
      g.addColorStop(0, 'rgba(255,250,235,.16)'); g.addColorStop(0.5, 'rgba(60,70,90,0)'); g.addColorStop(1, 'rgba(40,48,62,.34)');
      c.fillStyle = g; c.fillRect(0, 0, W, bottom + 60);
      c.restore();
    } });
  }

  // the fault and the thrust are the heaviest lines
  const fault: number[] = [];
  for (let y = L.vh * 0.1; y < bottom; y += 7) { const x = faultX(y); if (x < W && y > surf(clamp(x, 0, W)) && y < thrust(x)) fault.push(x, y); }
  if (fault.length > 4) pens.dark.line(fault, 3 * k);
  const slide: number[] = [];
  for (let x = -8; x < W + 8; x += 7) {
    slide.push(x, thrust(x));
    if (hash(x, 3, 8) < 0.7) w.pens.dark.mark(x, thrust(x) - 1, x + 7 + 6 * hash(x, 1, 8), thrust(x) - 7 - 9 * hash(x, 2, 8), 0.7);
  }
  w.pens.dark.line(slide, 3.2 * k);   // its lower half lies on the layers, so it is not cut off
  for (const pen of [pens.soft, pens.light, pens.dark]) for (const it of pen.items())
    ink.push({ ...it, draw: c => { c.save(); c.clip(block); it.draw(c); c.restore(); } });
  return out;
}

/** The beds of one side of the fault, from far above the ground to below the thrust; the caller clips them. */
function foldedBeds(w: World, right: boolean, pens: { dark: Pen; soft: Pen; light: Pen }, mine: (x: number, y: number) => boolean) {
  const { L, k, surf, thrust } = w, { W } = L, ground = (x: number) => surf(clamp(x, -39, W + 38));
  const wave = (t: number) => Math.asin(0.95 * Math.sin(t)) / 1.25;   // a sine with a sharper crest
  const fold = (x: number, y: number) => {
    const amp = smooth(0.12, 0.5, x / W) + 0.16;
    const big = 112 * k * wave(x / (78 * k) * 0.42 + y / (520 * k) + 0.6), small = 27 * k * wave(x / (27 * k) * 0.5 + y / (190 * k)) * smooth(0.3, 0.6, x / W);
    return (big + small) * amp - (x - W * 0.4) * 0.2 + (right ? 58 * k : 0) + fbm(x / 70, y / 200, 96, 3) * 13 * k;
  };
  // the fold depends on the depth it ends up at, so the depth is found by iterating
  const depth = (s: number, x: number) => { let y = s; for (let i = 0; i < 6; i++) y = s + fold(x, y); return y; };

  const xs: number[] = [];
  for (let x = -12; x <= W + 12; x += STEP) xs.push(x);
  const fills: { path: Path2D; color: string }[] = [];
  let s = L.vh * -0.25, roof = xs.map(x => depth(s, x));
  for (let i = 0; s < L.beds[0] + 420 * k; i++) {
    const thick = (15 + 44 * hash(i, 1, 97) ** 1.4) * k, floor = xs.map(x => depth(s + thick, x));
    const color = mix(FOLDED[i % FOLDED.length], hex('#8c8f92'), 0.06 + 0.1 * hash(i, 2, 97)), path = new Path2D();
    xs.forEach((x, a) => path.lineTo(x, roof[a]));
    for (let a = xs.length - 1; a >= 0; a--) path.lineTo(xs[a], floor[a]);
    path.closePath();
    fills.push({ path, color: css(color) });

    runs(xs, a => roof[a], (x, y) => x > -8 && y > ground(x) + 1 && y < thrust(x) + 6 && mine(x, y), pts => pens.dark.line(pts, 1.5 * Math.sqrt(k)));

    const at = (x: number, f: number) => {
      const a = clamp((x + 12) / STEP, 0, xs.length - 1.01), q = a | 0;
      return lerp(lerp(roof[q], roof[q + 1], a - q), lerp(floor[q], floor[q + 1], a - q), f);
    };
    const inside = (x: number, y: number) => y > surf(clamp(x, 0, W)) + 3 && y < thrust(x) - 2 && mine(x, y) && mine(x + 12, y);
    texture(W, i, thick, k, at, inside, xs, color[1] < 150 ? pens.light : pens.soft);
    roof = floor; s += thick;
  }
  return fills;
}

/** Hands over every unbroken run of points that pass the test. */
function runs(xs: number[], y: (a: number) => number, ok: (x: number, y: number) => boolean, use: (pts: number[]) => void) {
  let pts: number[] = [];
  const flush = () => { if (pts.length > 4) use(pts); pts = []; };
  xs.forEach((x, a) => { if (ok(x, y(a))) pts.push(x, y(a)); else flush(); });
  flush();
}

/** What a bed is made of: blocks, dashes, grains or ripples, by its number. */
function texture(W: number, i: number, thick: number, k: number, at: (x: number, f: number) => number, inside: (x: number, y: number) => boolean, xs: number[], pen: Pen) {
  const kind = i % 5, rows = Math.max(1, Math.round(thick / (kind === 2 ? 5 : 8.5)));
  if (thick > 24 * k) for (const f of kind === 0 ? [0.12, 0.9] : [0.1, 0.17, 0.86]) runs(xs, a => at(xs[a], f), inside, pts => pen.line(pts, 0.9));
  for (let r = 0; r < rows; r++) {
    const f = (r + 0.5) / rows;
    let x = -10 + hash(i, r, 98) * 20;
    for (let q = 0; x < W + 10; q++) {
      const h = hash(q, i * 31 + r, 99);
      if (kind === 0) { // blocks
        const l = 26 + 30 * h, y = at(x, r / rows);
        if (inside(x, y)) {
          if (r) pen.mark(x, y, x + l * 0.94, at(x + l * 0.94, r / rows), 0.45);
          pen.mark(x + l * 0.5, at(x + l * 0.5, r / rows), x + l * 0.5 + 1, at(x + l * 0.5, (r + 1) / rows), 0.5);
        }
        x += l;
      } else if (kind === 2) { // grains
        const y = at(x, f + (h - 0.5) * 0.1);
        if (inside(x, y)) pen.dot(x, y, 0.55 + 0.5 * h);
        x += 6 + 6 * h;
      } else if (kind === 3) { // ripples
        const y = at(x, f), l = 14 + 10 * h;
        if (inside(x, y)) pen.mark(x, y, x + l, at(x + l, f), 0.6, 2.6 * (q % 2 ? 1 : -1));
        x += l + 2;
      } else { // dashes
        const l = 9 + 16 * h, y = at(x, f);
        if (inside(x, y) && h > 0.2) pen.mark(x, y, x + l, at(x + l, f), 0.6);
        x += l + 5;
      }
    }
  }
}
