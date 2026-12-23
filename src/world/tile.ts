/** One piece of the page as a picture. */
import { hash } from './noise';
import type { Ctx } from './pen';
import { drawStrip, type World } from './world';

/** `lamp`: the rock below will be lit by lamp.ts, so it is painted in full light. */
export function paintTile(w: World, y0: number, h: number, lamp: boolean): ImageBitmap {
  const { L } = w, S = L.dpr, canvas = new OffscreenCanvas(Math.round(L.W * S), Math.round(h * S)), c = canvas.getContext('2d', { alpha: false })!;
  c.setTransform(S, 0, 0, S, 0, -y0 * S);
  drawStrip(w, c, y0, y0 + h);
  c.fillStyle = grain(c); c.fillRect(0, y0, L.W, h);
  if (!lamp && y0 + h > L.dark[0]) night(w, c, y0, h);
  return canvas.transferToImageBitmap();
}

/** Without WebGL the dark is painted in, with a few lamps left burning where there is no text. */
function night({ L }: World, c: Ctx, y0: number, h: number) {
  const small = new OffscreenCanvas(Math.ceil(L.W / 4), Math.ceil(h / 4)), q = small.getContext('2d')!;
  q.setTransform(0.25, 0, 0, 0.25, 0, -y0 / 4);
  const g = q.createLinearGradient(0, L.dark[0], 0, L.dark[1]);
  g.addColorStop(0, '#fff'); g.addColorStop(1, '#4a3d35');
  q.fillStyle = g; q.fillRect(0, y0, L.W + 4, h + 4);
  q.globalCompositeOperation = 'lighter';
  const lamps = [[L.camp.x - L.camp.w * 0.2, L.camp.y - 30, L.phone ? 130 : 330]];
  for (let y = L.dark[1]; y < L.water - 260; y += 760) lamps.push([L.rope.x, y, L.phone ? 60 : 200]);
  if (!L.phone) lamps.push([L.fringe.x1 - 200, L.hall[0] + 90, 300], [L.stalagmite.x, L.rows[0], 260]);
  for (const [x, y, r] of lamps) {
    const k = q.createRadialGradient(x, y, 0, x, y, r);
    k.addColorStop(0, 'rgba(255,205,140,.8)'); k.addColorStop(0.4, 'rgba(220,150,86,.36)'); k.addColorStop(1, 'rgba(150,90,40,0)');
    q.fillStyle = k; q.fillRect(x - r, y - r, r * 2, r * 2);
  }
  c.globalCompositeOperation = 'multiply'; c.drawImage(small, 0, y0, L.W, h); c.globalCompositeOperation = 'source-over';
}

/** Paper grain over everything. */
let pattern: CanvasPattern | null = null;
function grain(c: Ctx): CanvasPattern {
  if (pattern) return pattern;
  const n = 256, tile = new OffscreenCanvas(n, n), g = tile.getContext('2d')!, im = g.createImageData(n, n);
  for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i += 4) {
    const v = hash(x, y, 181) * 0.6 + hash(x >> 1, y >> 1, 182) * 0.4, a = Math.abs(v - 0.5) * 30;
    im.data.set(v > 0.5 ? [255, 250, 235, a] : [40, 30, 30, a], i);
  }
  g.putImageData(im, 0, 0);
  return pattern = c.createPattern(tile, 'repeat')!;
}
