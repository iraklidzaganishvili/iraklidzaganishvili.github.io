/** The skin of the mountain: soil and roots under the trees, the ground line, snow on the high edge, grass. */
import { clamp, css, hash, lerp, noise, smooth } from './noise';
import { INK } from './palette';
import { Pen, type Item } from './pen';
import type { World } from './world';

export function soil(w: World, ink: Item[]): Item[] {
  const { L, k, surf } = w, { W } = L;
  const depth = (x: number) => smooth(2100, 1500, w.metres(clamp(x, 0, W))) * (L.phone ? 17 : 30) * (0.8 + 0.3 * noise(x / 40, 1, 111));
  const band = (f: number) => {
    const p = new Path2D();
    for (let x = -10; x <= W + 10; x += 4) p.lineTo(x, surf(x) - 1);
    for (let x = W + 10; x >= -10; x -= 4) p.lineTo(x, surf(x) + depth(x) * f + (f > 0.5 ? noise(x / 7, 2, 112) * 3 : 0));
    p.closePath();
    return p;
  };
  const under = band(1), upper = band(0.42), roots = new Pen('rgba(46,30,20,.86)'), stones = new Pen('rgba(228,206,170,.5)');
  for (let x = 6; x < W; x += L.phone ? 13 : 19) {
    const s = depth(x);
    if (s < 6 || hash(x, 1, 113) < 0.35) continue;
    let px = x, py = surf(x) + 2;
    const pts = [px, py];
    for (let i = 0; i < 9; i++) {
      px += (hash(x, i, 114) - 0.5) * 9; py += s * 0.2 * (0.5 + hash(x, i, 115));
      pts.push(px, py);
      if (i === 3 && hash(x, 9, 113) < 0.6) roots.mark(px, py, px + (hash(x, 7, 113) - 0.5) * 34, py + s * 0.8, 0.9, 3);
    }
    roots.line(pts, 3 * k, true);
    stones.dot(x + 7, surf(x) + s * 0.6, 1.3);
  }
  ink.push(...stones.items(), ...roots.items());
  return [{ y0: 0, y1: L.beds[0] + 40, draw: c => { c.fillStyle = '#93694a'; c.fill(under); c.fillStyle = '#4b3426'; c.fill(upper); } }];
}

export function groundLine(w: World): Item[] {
  const { L, k, surf } = w, { W } = L, line: number[] = [];
  for (let x = -8; x <= W + 8; x += 3) line.push(x, surf(x));
  const edge = new Pen(css(INK));
  edge.line(line, 2.7 * Math.sqrt(k));
  const snow = snowOnEdge(w);

  const grass = new Pen('#4f7a4c'), dry = new Pen('#8ba35f');
  for (let x = 0; x < W; x += 2.6) {
    if (w.metres(x) > 2650 || Math.abs(x - L.rope.x) < (L.phone ? 10 : 34)) continue;
    const s = lerp(2, 9, smooth(L.vh * 0.6, L.vh * 1.15, surf(x))) * (0.5 + hash(x * 5, 1, 133));
    (hash(x * 5, 2, 133) < 0.6 ? grass : dry).mark(x, surf(x) + 1.5, x + (hash(x * 5, 3, 133) - 0.5) * s, surf(x) - s, 0.8);
  }
  return [
    ...edge.items(),
    { y0: 0, y1: L.beds[0], draw: c => { c.fillStyle = '#fbfcf8'; c.fill(snow); c.strokeStyle = css(INK, 0.75); c.lineWidth = 1; c.stroke(snow); } },
    ...grass.items(), ...dry.items(),
  ];
}

/** Snow lies on the edge in patches: the upper outline is walked forwards, the lower one back. */
function snowOnEdge(w: World): Path2D {
  const { L, k, surf } = w, { W } = L, snow = new Path2D(), back: [number, number][] = [];
  const close = () => { while (back.length) snow.lineTo(...back.pop()!); snow.closePath(); };
  for (let x = -8; x <= W + 8; x += 3) {
    const h = w.metres(clamp(x, 0, W)) + noise(x / 46, 4, 131) * 230;
    const t = smooth(2690, 2880, h) * (4 + 6 * k * (0.6 + noise(x / 17, 1, 132) * 0.6)), y = surf(x);
    if (t > 1) {
      if (!back.length) snow.moveTo(x, y - 1);
      snow.lineTo(x, y - t * 0.55); back.push([x, y + t * 0.75]);
    } else if (back.length) close();
  }
  if (back.length) close();
  return snow;
}
