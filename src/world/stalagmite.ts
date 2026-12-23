/** The stalagmite that keeps the dates, cut open: one growth layer per line of the timeline. */
import { css, noise } from './noise';
import { UMBER } from './palette';
import { TAU, type Item } from './pen';
import type { World } from './world';

const LAYERS = ['#f0e2c8', '#d3b488', '#f6ecd9', '#c39c70', '#e9d6b5', '#cfae82', '#f2e6cf', '#b98f64'];

export function stalagmite({ L }: World): Item[] {
  if (L.rows.length < 3) return [];
  const { x, r } = L.stalagmite, tips = L.rows.slice(0, -1), foot = L.rows[tips.length] + (L.phone ? 16 : 40);
  // each year's water leaves a skin: thick on the tip, thin down the sides
  const skin = (tip: number, i: number) => {
    const R = r * (1 - 0.098 * i), path = new Path2D(), n = 40;
    for (let j = -n; j <= n; j++) {
      const side = Math.sign(j), dy = Math.abs(j / n) ** 2.1 * (foot - tip), t = dy / (foot - tips[0]);
      const half = R * (0.5 * Math.sqrt(1 - Math.exp(-dy / (r * 0.42))) + 0.13 * t + 0.4 * t ** 3.2) * (1 + 0.035 * noise(dy / 26, side * 3 + i * 0.4, 161));
      path.lineTo(x + side * half, tip + dy);
    }
    return path;
  };
  const skins = tips.map(skin);
  return [{ y0: tips[0] - 20, y1: foot + 30, draw: c => {
    c.lineJoin = 'round';
    skins.forEach((p, i) => {
      c.fillStyle = LAYERS[i % LAYERS.length]; c.fill(p);
      c.strokeStyle = css(UMBER, i ? 0.55 : 0.95); c.lineWidth = i ? 1.1 : 2.4; c.stroke(p);
    });
    c.fillStyle = css(UMBER);
    for (const y of tips) { c.beginPath(); c.arc(x, y + 3, L.phone ? 1.8 : 2.6, 0, TAU); c.fill(); }
  } }];
}
