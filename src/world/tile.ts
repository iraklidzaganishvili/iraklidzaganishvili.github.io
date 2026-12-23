/** One piece of the page as a picture. */
import { dusk, duskRange, inPaint } from './dusk';
import type { Layout } from './geom';
import { hash, mix, type RGB } from './noise';
import type { Ctx } from './pen';
import { drawStrip, type World } from './world';

/** `lamp`: the rock below will be lit by lamp.ts, so it is painted in full light. */
export function paintTile(w: World, y0: number, h: number, lamp: boolean): ImageBitmap {
  const { L } = w, S = L.dpr, canvas = new OffscreenCanvas(Math.round(L.W * S), Math.round(h * S)), c = canvas.getContext('2d', { alpha: false })!;
  c.setTransform(S, 0, 0, S, 0, -y0 * S);
  drawStrip(w, c, y0, y0 + h);
  c.fillStyle = grain(c); c.fillRect(0, y0, L.W, h);
  const [from, to] = duskRange(L);
  if (y0 + h > from && (!lamp || y0 < to)) {
    c.globalCompositeOperation = 'multiply';
    c.drawImage(lamp ? veil(L, y0, h, (day, y) => gray(inPaint(day, y, L.dark[0]))) : night(L, y0, h), 0, y0, L.W, h);
    c.globalCompositeOperation = 'source-over';
  }
  return canvas.transferToImageBitmap();
}

const NIGHT: RGB = [74, 61, 53], DAY: RGB = [255, 255, 255];
/** the paint is in screen values, the light in dusk.ts is not */
const gray = (light: number): RGB => { const v = 255 * light ** (1 / 2.2); return [v, v, v]; };

/** What daylight leaves of the rock, to be multiplied with it: a small picture, since the edge is soft. */
function veil(L: Layout, y0: number, h: number, left: (day: number, y: number) => RGB): OffscreenCanvas {
  const g = 8, canvas = new OffscreenCanvas(Math.ceil(L.W / g), Math.ceil(h / g)), c = canvas.getContext('2d')!, im = c.createImageData(canvas.width, canvas.height);
  const day = dusk(L), sy = h / canvas.height, sx = L.W / canvas.width;
  for (let j = 0, o = 0; j < canvas.height; j++) for (let i = 0; i < canvas.width; i++, o += 4) {
    const y = y0 + (j + 0.5) * sy;
    im.data.set([...left(day((i + 0.5) * sx, y), y), 255], o);
  }
  c.putImageData(im, 0, 0);
  return canvas;
}

/** Without WebGL the dark is painted in, with a few lamps left burning where there is no text. */
function night(L: Layout, y0: number, h: number): OffscreenCanvas {
  const small = veil(L, y0, h, day => mix(NIGHT, DAY, day)), q = small.getContext('2d')!;
  q.setTransform(small.width / L.W, 0, 0, small.height / h, 0, -y0 * small.height / h);
  q.globalCompositeOperation = 'lighter';
  const lamps = [[L.camp.x - L.camp.w * 0.2, L.camp.y - 30, L.phone ? 130 : 330]];
  for (let y = L.dark[1]; y < L.water - 260; y += 760) lamps.push([L.rope.x, y, L.phone ? 60 : 200]);
  if (L.weeks) lamps.push([(L.weeks.x0 + L.weeks.x1) / 2, L.weeks.bottom - 260, 420]);
  if (!L.phone) lamps.push([L.fringe.x1 - 200, L.hall[0] + 90, 300], [L.stalagmite.x, L.rows[0], 260]);
  for (const [x, y, r] of lamps) {
    const k = q.createRadialGradient(x, y, 0, x, y, r);
    k.addColorStop(0, 'rgba(255,205,140,.8)'); k.addColorStop(0.4, 'rgba(220,150,86,.36)'); k.addColorStop(1, 'rgba(150,90,40,0)');
    q.fillStyle = k; q.fillRect(x - r, y - r, r * 2, r * 2);
  }
  return small;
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
