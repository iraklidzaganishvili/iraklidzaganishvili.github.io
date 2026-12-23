/**
 * Finding bugs, and the agents that check each other: 33 strokes cut into the wall, one per session that was reviewed.
 * In nine of them the AI had taken back a conclusion, and those are struck out. The cuts have two sides, and each side is as
 * bright as it faces the lamp, so they come out of the rock when it passes.
 */
import { stage, type Rect } from '../stage';
import { hash } from '../world/noise';

/** 24 that stood, and a last row of 9 that did not. In a very wide room the 24 are one row. */
const rowsFor = (width: number) => width < 900 ? [12, 12, 9] : [24, 9];
const section = document.querySelector('#bugs')!, camp = document.querySelector('#bottom')!, wall = document.querySelector<HTMLElement>('.marks')!;
const canvas = document.createElement('canvas');
wall.append(canvas);

/** A cut from a to b, `w` wide. */
interface Cut { ax: number; ay: number; bx: number; by: number; w: number; fresh: boolean }
let cuts: Cut[] = [], box: Rect = { x: 0, y: 0, w: 0, h: 0 }, scale = 1, drawn = '';

stage.add({
  measure(L) {
    L.minerals.push({ from: stage.box(section).y, to: stage.box(camp).y, kind: 'slate' });
    box = stage.box(wall);
    scale = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(box.w * scale); canvas.height = Math.round(box.h * scale);
    cuts = tally(box.w, box.h); drawn = '';
  },
  frame(f) {
    if (!stage.seen(f, box, 0)) return;
    const x = Math.round(f.lamp.x - box.x), y = Math.round(f.lamp.y - box.y), key = `${x >> 2},${y >> 2}`;
    if (key !== drawn) { drawn = key; draw(x, y); }
  },
});

function tally(w: number, h: number): Cut[] {
  const rows = rowsFor(w), out: Cut[] = [], gap = w / (rows[0] + 0.4), row = h / rows.length, tall = row * 0.74, wide = Math.min(6.6, gap * 0.21);
  const across = Math.min(gap * 0.46, tall * 0.42);   // half the width of the line that strikes one out
  rows.forEach((count, r) => {
    for (let i = 0; i < count; i++) {
      const id = r * rows[0] + i, wob = (n: number, by: number) => (hash(id, n, 301) - 0.5) * by;
      const x = (i + 0.7) * gap + wob(1, gap * 0.2), y = r * row + row * 0.12 + wob(2, row * 0.09), lean = wob(3, gap * 0.16) - gap * 0.03, len = tall * (0.92 + 0.16 * hash(id, 4, 301));
      out.push({ ax: x + lean, ay: y, bx: x - lean, by: y + len, w: wide * (0.85 + 0.3 * hash(id, 5, 301)), fresh: false });
      if (r === rows.length - 1) out.push({ ax: x + across, ay: y + len * (0.1 + wob(6, 0.12)), bx: x - across, by: y + len * (0.86 + wob(7, 0.12)), w: wide * 0.8, fresh: true });
    }
  });
  return out;
}

/** The lamp at x,y, seen from the corner of the marks. */
function draw(x: number, y: number) {
  const c = canvas.getContext('2d')!;
  c.setTransform(scale, 0, 0, scale, 0, 0);
  c.clearRect(0, 0, box.w, box.h);
  for (const cut of [...cuts.filter(k => !k.fresh), ...cuts.filter(k => k.fresh)]) {
    const { ax, ay, bx, by, w, fresh } = cut, dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy), nx = -dy / l, ny = dx / l;
    const mx = (ax + bx) / 2, my = (ay + by) / 2, tx = x - mx, ty = y - my, far = Math.hypot(tx, ty) || 1, near = 1 / (1 + (far / 230) ** 2);
    // the chisel goes in at the top, keeps its depth, and runs out to a point
    const half = (side: number) => {
      const p = new Path2D(), q = side * w / 2, at = (t: number, out: number): [number, number] => [ax + dx * t + nx * q * out, ay + dy * t + ny * q * out];
      p.moveTo(ax, ay);
      p.lineTo(...at(0.035, 0.85)); p.lineTo(...at(0.3, 1.02)); p.lineTo(...at(0.62, 0.9)); p.lineTo(...at(0.88, 0.5));
      p.lineTo(bx, by); p.closePath();
      return p;
    };
    for (const side of [-1, 1]) {
      const faces = -side * (tx * nx + ty * ny) / far;       // this side of the cut leans towards its middle
      const v = (fresh ? 0.6 : 0.4) + near * (0.12 + 0.7 * Math.max(0, faces)) - 0.36 * Math.max(0, -faces);
      c.fillStyle = fresh ? tone(v, [255, 236, 208], [70, 44, 34]) : tone(v, [214, 226, 240], [16, 20, 30]);
      c.fill(half(side));
    }
    c.strokeStyle = `rgba(12,14,22,${fresh ? 0.75 : 0.6})`; c.lineWidth = 1; c.stroke(half(1)); c.stroke(half(-1));
  }
}
const tone = (v: number, light: number[], dark: number[]) => { const t = Math.min(1, Math.max(0, v)); return `rgb(${light.map((q, i) => Math.round(dark[i] + (q - dark[i]) * t)).join()})`; };
