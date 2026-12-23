/** What the painted rock itself needs for the camp: the lake in its bed, and loose stones on the bank. The camp is in camp-scene.ts. */
import { bank, cones, type Cone } from './camp-ground';
import { css, hash, mix, noise } from './noise';
import { CALCITE, LIME_BANDS, UMBER } from './palette';
import type { Ctx, Item } from './pen';
import type { World } from './world';

/** Dark, still water. The page lays the moving mirror over it (camp-lake.ts); this is what is there before that, and on paper. */
export function lake(w: World): Item[] {
  const { L } = w, { W } = L, y = L.water, bottom = L.chamber[1];
  if (!y) return [];
  const below = new Path2D();
  below.rect(-10, y, W + 20, bottom - y);
  return [{ y0: y - 4, y1: bottom, draw: c => {
    c.save(); c.clip(w.voids); c.clip(below);
    const g = c.createLinearGradient(0, y, 0, bottom);
    g.addColorStop(0, '#2c4a48'); g.addColorStop(1, '#10272c');
    c.fillStyle = g; c.fillRect(-10, y, W + 20, bottom - y);
    c.restore();
  } }];
}

/** A stalagmite, drawn like the ones in spikes.ts. */
export function drawCone(c: Ctx, { x, y, len, w }: Cone) {
  const n = Math.max(5, len / 9 | 0), half = (t: number) => w * (1 - t) ** 0.6 * (1 + 0.16 * noise(t * 9 + x, 3, 151)) + 0.5;
  c.beginPath();
  for (let i = 0; i <= n; i++) c.lineTo(x - half(i / n), y - len * i / n);
  for (let i = n; i >= 0; i--) c.lineTo(x + half(i / n), y - len * i / n);
  c.fillStyle = css(mix(CALCITE, LIME_BANDS[0], 0.35 + 0.4 * hash(x | 0, 2, 152))); c.fill();
  c.strokeStyle = css(UMBER, 0.85); c.lineWidth = 1.15; c.stroke();
  c.strokeStyle = css(UMBER, 0.42); c.lineWidth = 0.8; c.beginPath();      // growth rings, on the shaded side
  for (let i = 1; i < n; i++) { const t = i / n; c.moveTo(x + half(t) * -0.1, y - len * t - 1.5); c.lineTo(x + half(t) - 0.4, y - len * t); }
  c.stroke();
}

export function camp(w: World): Item {
  const { L } = w, grown = cones(L);
  // the lamp finds their shape in this list, together with all others
  w.loose.push(...grown.map(q => ({ x: q.x, y: q.y, len: -q.len, w: q.w, lean: 0, back: false })));
  const ground = bank(L), s = L.phone ? 0.55 : 1, stones: { x: number; y: number; r: number; id: number }[] = [];
  for (let id = 0; id < L.W / (26 * s); id++) {
    const x = hash(id, 1, 231) * L.W, r = (2 + 7 * hash(id, 2, 231) ** 3) * s;
    stones.push({ x, y: ground(x) + 1, r, id });
  }
  return { y0: L.water - 190, y1: L.water, draw: c => {
    c.save(); c.clip(w.voids);
    for (const q of grown) drawCone(c, q);
    c.restore();
    c.lineWidth = 1.2; c.lineJoin = 'round'; c.strokeStyle = css(UMBER, 0.9);
    for (const { x, y, r, id } of stones) {
      c.fillStyle = css(CALCITE, 0.5 + 0.4 * hash(id, 3, 231));
      c.beginPath(); c.moveTo(x - r * 1.5, y); c.quadraticCurveTo(x - r * 1.3, y - r * 1.2, x - r * 0.1, y - r * (1 + 0.4 * hash(id, 4, 231)));
      c.quadraticCurveTo(x + r * 1.3, y - r, x + r * 1.6, y); c.closePath(); c.fill(); c.stroke();
    }
  } };
}
