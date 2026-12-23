/**
 * What the lamp needs to know about the dark part of the page, as one picture at half size:
 * R how near the surface is (1 is the cut face, 0.7 and less the back wall of the cave),
 * G how low the light stays because of text on this surface, B how much daylight is left.
 */
import { clamp, smooth } from './noise';
import type { Calm } from './geom';
import { dusk, duskRange } from './dusk';
import type { Spike } from './spikes';
import type { Ctx } from './pen';
import { weeksHeight } from './weeks';
import type { World } from './world';

export function paintRelief(w: World, y0: number, y1: number): ImageBitmap {
  const { L } = w, s = 1 / 2, canvas = new OffscreenCanvas(Math.ceil(L.W * s), Math.ceil((y1 - y0) * s)), c = canvas.getContext('2d', { alpha: false })!;
  // depth and calm vary slowly: worked out on a coarse grid, then the edges are cut sharp with the real outline
  const g = L.phone ? 4 : 6, coarse = coarseRelief(w, y0, y1, g);
  c.imageSmoothingQuality = 'high'; c.drawImage(coarse, 0, 0, coarse.width * g * s, coarse.height * g * s);
  c.setTransform(s, 0, 0, s, 0, -y0 * s);
  c.globalCompositeOperation = 'lighten';
  const solid = new Path2D(w.voids);
  solid.rect(-40, 0, L.W + 80, L.H + 40);
  c.fillStyle = height(0.97); c.fill(solid, 'evenodd');
  c.strokeStyle = height(0.886); c.lineWidth = 5; c.stroke(w.voids);
  for (const a of [...w.rules, ...w.loose]) spikeHeight(c, a);
  if (L.rows.length > 2) stalagmiteHeight(w, c);
  if (L.weeks) { c.strokeStyle = height(0.68); weeksHeight(c, L.weeks); }
  return canvas.transferToImageBitmap();
}
const height = (v: number) => `rgb(${v * 255 | 0},0,0)`;

function coarseRelief({ L, hollow }: World, y0: number, y1: number, g: number): OffscreenCanvas {
  const w = Math.ceil(L.W / g), h = Math.ceil((y1 - y0) / g), canvas = new OffscreenCanvas(w, h), c = canvas.getContext('2d')!, im = c.createImageData(w, h);
  const reach = L.phone ? 140 : 340, deep = L.phone ? 40 : 74, words = L.calm.filter(r => r.dim);
  // a text belongs to the surface it is written on: words on the cut face do not dim the shaft behind it
  const day = dusk(L), night = duskRange(L)[1];
  const inCave = words.map(r => hollow.at(r.x + r.w / 2, r.y + r.h / 2) < 0), face = words.filter((_, i) => !inCave[i]), wall = words.filter((_, i) => inCave[i]);
  /** 1 on the words, fading over a long way, longer up and down so that a column of blocks reads as one */
  const quiet = (rects: Calm[], x: number, y: number) => {
    let q = 0;
    for (const r of rects) {
      const dx = Math.max(r.x - x, 0, x - r.x - r.w), dy = Math.max(r.y - y, 0, y - r.y - r.h) * 0.7;
      q = Math.max(q, 1 - smooth(0, r.reach ?? reach, Math.hypot(dx, dy)));
    }
    return q;
  };
  for (let j = 0, o = 0; j < h; j++) {
    const y = y0 + (j + 0.5) * g, near = (rects: Calm[]) => rects.filter(r => y > r.y - reach * 1.5 && y < r.y + r.h + reach * 1.5), f = near(face), b = near(wall);
    for (let i = 0; i < w; i++, o += 4) {
      const x = (i + 0.5) * g, inside = -hollow.at(x, y);
      im.data[o] = (0.7 - 0.62 * clamp(inside / deep) ** 0.62) * 255;
      im.data[o + 1] = quiet(inside > g ? b : f, x, y) * 255;   // this grid is coarse: what spills over the edge must fall into the shaft
      im.data[o + 2] = y < night ? day(x, y) * 255 : 0;
      im.data[o + 3] = 255;
    }
  }
  c.putImageData(im, 0, 0);
  return canvas;
}

/** A few nested shapes, higher towards the middle, are enough for the light to turn round. They stand close, so they are kept low, or they would
 * throw each other into blotches of shadow. */
function spikeHeight(c: Ctx, s: Spike) {
  for (const [f, v] of s.back ? [[1, 0.34], [0.72, 0.42], [0.4, 0.48]] : [[1, 0.6], [0.84, 0.66], [0.67, 0.71], [0.48, 0.75], [0.26, 0.78]]) {
    const w = s.w * f, bow = s.lean * 0.5;
    c.fillStyle = height(v); c.beginPath(); c.moveTo(s.x - w, s.y);
    c.quadraticCurveTo(s.x - w * 0.5 + bow, s.y + s.len * 0.55, s.x + s.lean, s.y + s.len * (0.9 + 0.1 * f));
    c.quadraticCurveTo(s.x + w * 0.5 + bow, s.y + s.len * 0.55, s.x + w, s.y); c.fill();
  }
}
function stalagmiteHeight({ L }: World, c: Ctx) {
  const { x, r } = L.stalagmite, top = L.rows[0], bottom = L.rows[L.rows.length - 1] + 34, shoulder = top + (bottom - top) * 0.2;
  // on a phone it is too thin for steps: each would throw a ragged shadow on the next, so there it is simply round
  const round = c.createLinearGradient(x - r, 0, x + r, 0);
  for (const [at, v] of [[0, 0.8], [0.25, 0.91], [0.5, 0.95], [0.75, 0.91], [1, 0.8]]) round.addColorStop(at, height(v));
  for (const [f, v] of L.phone ? [[1, 0]] : [[1, 0.8], [0.7, 0.9], [0.4, 0.96]]) {
    c.fillStyle = v ? height(v) : round; c.beginPath(); c.moveTo(x - r * f * 1.05, bottom);
    c.quadraticCurveTo(x - r * f * 0.8, shoulder, x, top + 4);
    c.quadraticCurveTo(x + r * f * 0.8, shoulder, x + r * f * 1.05, bottom); c.fill();
  }
}
