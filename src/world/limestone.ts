/** Limestone from under the project layers to the bottom. Near a chamber it takes the colour of that chamber's mineral. */
import { css, fbm, hash, mix } from './noise';
import { LIME, LIME_BANDS, UMBER } from './palette';
import { Pen, type Item } from './pen';
import type { World } from './world';

export function limestone(w: World): Item[] {
  const { L, k } = w, { W, H } = L, last = L.beds.length - 2, out: Item[] = [];
  const top = L.beds[L.beds.length - 1], roof = (x: number) => w.layerEdge(last, x);
  const bed = (y: number, x: number) => y + (Math.sin(x / (W * 0.3) + y / 700) * 26 + fbm(x / 210, y / 260, 121, 3) * 34) * k - (x - W / 2) * 0.03;

  const whole = new Path2D();
  for (let x = -10; x <= W + 10; x += 8) whole.lineTo(x, roof(x));
  whole.lineTo(W + 10, H + 20); whole.lineTo(-10, H + 20); whole.closePath();
  out.push({ y0: top - 60, y1: H + 10, draw: c => { c.fillStyle = css(LIME); c.fill(whole); } });

  const joints = new Pen(css(UMBER, 0.5)), cracks = new Pen(css(UMBER, 0.32));
  for (let y = top - 30, i = 0; y < H + 60; i++) {
    const y0 = y, thick = (22 + 44 * hash(i, 1, 122)) * (L.phone ? 0.78 : 1), tint = hash(i, 2, 122);
    // about half of the beds have a colour of their own; in a mineral zone all of them do
    const kind = tint > 0.86 ? 2 : tint > 0.7 ? 1 : 0, plain = tint <= 0.52;
    const base = plain ? LIME : mix(LIME, LIME_BANDS[kind], 0.62);
    const color = w.mineral(y0 + thick / 2, base, m => plain ? m.rock : m.bands[kind]);
    if (color !== LIME) {
      const path = new Path2D();
      for (let x = -10; x <= W + 10; x += 10) path.lineTo(x, Math.max(bed(y0, x), roof(x)));
      for (let x = W + 10; x >= -10; x -= 10) path.lineTo(x, Math.max(bed(y0 + thick, x) + 0.7, roof(x)));
      path.closePath();
      out.push({ y0: y0 - 90, y1: y0 + thick + 90, draw: c => { c.fillStyle = css(color); c.fill(path); } });
    }
    // broken bedding joints, and upright cracks between them
    let x = -10;
    for (let q = 0; x < W + 10; q++) {
      const l = 24 + 60 * hash(q, i, 123), yy = bed(y0, x), below = yy > roof(x), quiet = w.calm(x + l / 2, yy, 34);
      if (yy > roof(x) + 4 && hash(q, i, 124) < 0.12 + quiet * 0.8 && quiet > 0.25) joints.mark(x, yy, x + l, bed(y0, x + l), 0.95);
      if (below && hash(q, i, 125) < 0.62 && w.calm(x, yy + thick / 2, 34) > 0.6) cracks.mark(x, yy, x + (hash(q, i, 126) - 0.5) * 7, bed(y0 + thick, x), 0.8);
      if (below && hash(q, i, 127) < 0.3 && w.calm(x + 9, yy + thick * 0.5, 34) > 0.6) cracks.mark(x + 9, yy + thick * 0.5, x + 22, yy + thick * 0.5 - 1, 0.6);
      x += l;
    }
    y += thick;
  }
  return [...out, ...joints.items(), ...cracks.items()];
}
