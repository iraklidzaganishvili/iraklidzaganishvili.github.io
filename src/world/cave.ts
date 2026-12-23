/** The walls of the cave: the back wall in the dark, and the inked edge where the rock is cut. */
import { clamp, css, hash, noise, type RGB } from './noise';
import { CALCITE, UMBER, WALL } from './palette';
import { Pen, type Item } from './pen';
import type { World } from './world';

/** `back` lies behind everything that hangs in the cave, `edge` in front of it. Also sets w.voids. */
export function caveWalls(w: World): { back: Item[]; edge: Item[] } {
  const { L, hollow, mouth, surf } = w, { W } = L, k = L.phone ? 0.6 : 1, top = mouth - 60, bottom = L.chamber[1] + 200;
  const inWords = (x: number, y: number) => L.calm.some(r => x > r.x - 22 && x < r.x + r.w + 22 && y > r.y - 16 && y < r.y + r.h + 16);

  const voids = w.voids = new Path2D();
  for (const p of hollow.loops) {
    voids.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) voids.lineTo(p[i], p[i + 1]);
    voids.closePath();
  }
  // the opening is cut off at the ground, so the shaft never pokes into the air
  const ground = new Path2D();
  for (let x = -10; x <= W + 10; x += 4) ground.lineTo(x, surf(x) + 1);
  ground.lineTo(W + 10, L.H); ground.lineTo(-10, L.H); ground.closePath();

  const lampFrom = L.dark[0] + (L.phone ? 60 : 110), lampAlone = lampFrom + (L.phone ? 90 : 220);
  const wall: Item = { y0: top, y1: bottom, draw: c => {
    c.save(); c.clip(ground); c.clip(voids);
    const stone = c.createLinearGradient(0, top, 0, bottom), at = (y: number) => css(w.mineral(y, WALL, m => m.wall) as RGB);
    for (let i = 0; i <= 40; i++) stone.addColorStop(i / 40, at(top + (bottom - top) * i / 40));
    c.fillStyle = stone; c.fillRect(-10, top, W + 20, bottom - top);
    // darker towards the edge: the same outline stroked wider and wider
    c.lineJoin = 'round'; c.strokeStyle = css(UMBER, 0.042);
    for (let i = 0; i < 14; i++) { c.lineWidth = (12 + i * i * 0.75) * k; c.stroke(voids); }
    // in the lit part of the page the shaft is dark, long before the rock is; further down the lamp decides
    const stop = (y: number) => clamp((y - mouth) / (lampAlone - mouth)), shade = (left: number, right: number, depth: number) => {
      const g = c.createLinearGradient(0, mouth, 0, lampAlone);
      for (const [y, a] of [[mouth, 0.52 * depth], [mouth + 420, 0.74 * depth], [L.dark[0] - 220, 0.8 * depth], [L.dark[0], 0.9 * depth], [lampFrom, 0.86 * depth], [lampAlone, 0]])
        g.addColorStop(stop(y), css([22, 21, 25], a));
      c.fillStyle = g; c.fillRect(left, top, right - left, lampAlone - top);
    };
    shade(-10, L.col, 1);
    shade(L.col, W + 10, 0.72);                  // the passage beside the text is shallow and must not weigh as much
    c.restore();
  } };

  // flowstone runs down the back wall
  const dark = new Pen(css(UMBER, 0.34)), pale = new Pen(css(CALCITE, 0.22)), step = L.phone ? 8 : 11;
  for (let y = mouth; y < bottom; y += step * 1.7) for (let x = hash(y | 0, 1, 141) * step; x < W; x += step) {
    if (hollow.at(x, y) > -7) continue;
    const h = hash(x | 0, y | 0, 142), y1 = y + (12 + 120 * h) * k;
    if (h > 0.34 || inWords(x, y) || hollow.at(x, y1) > -5) continue;
    (noise(x / 17, y / 150, 143) > 0.1 ? pale : dark).mark(x, y, x + noise(x / 20, y / 40, 144) * 6, y1, 0.9, noise(x / 9, y / 9, 145) * 3);
  }

  const outline = new Pen(css(UMBER, 0.95)), ticks = new Pen(css(UMBER, 0.66)), rim = new Pen(css(CALCITE, 0.8));
  for (const loop of hollow.loops) {
    const pts = [...loop, loop[0], loop[1]];
    let seen: number[] = [];
    const flush = () => { if (seen.length > 4) outline.line(seen, 2.9 * Math.sqrt(k)); seen = []; };
    for (let i = 0; i < pts.length; i += 2) {
      const x = pts[i], y = pts[i + 1], g = surf(clamp(x, 0, W));
      if (y > g + 4 && x > -14 && x < W + 14) seen.push(x, y); else flush();
      if (!i || i % 4 || y <= g + 8) continue;
      // short ticks out of the edge into the rock, and light on ledges
      const e = 5, nx = hollow.at(x + e, y) - hollow.at(x - e, y), ny = hollow.at(x, y + e) - hollow.at(x, y - e), l = Math.hypot(nx, ny) || 1;
      const r = (5 + 15 * hash(i, y | 0, 146)) * Math.sqrt(k), ux = nx / l, uy = ny / l;
      if (!inWords(x + ux * r, y + uy * r)) ticks.mark(x + ux, y + uy, x + ux * r + uy * 2, y + uy * r - ux * 2, 0.9);
      if (uy > 0.5) rim.mark(x - 4, y - 1.5, x + 5, y - 1.5, 0.7);
    }
    flush();
  }
  return { back: [wall, ...dark.items(), ...pale.items()], edge: [...ticks.items(), ...rim.items(), ...outline.items()] };
}
