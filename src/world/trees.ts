/** Trees on the edge of the cut: round crowns built from discs, and now and then a fir. */
import { clamp, css, hash, hex, lerp, mix, noise, smooth, type RGB } from './noise';
import { HAZE } from './palette';
import { TAU, type Ctx, type Item } from './pen';
import type { World } from './world';

const isFir = (seed: number) => hash(seed, 5, 70) < 0.24;

/** A tree with its foot at x,y and height s. `dim` mixes it into the haze: 0 is near. */
function tree(x: number, y: number, s: number, seed: number, dim: number): (c: Ctx) => void {
  const haze = (c: RGB) => mix(c, HAZE, dim), tone = hash(seed, 1, 70);
  const leaf = haze(mix(hex('#24483b'), hex('#44683f'), tone)), light = haze(mix(hex('#547f55'), hex('#93a35c'), tone * hash(seed, 2, 70)));
  const ink = css(haze(hex('#10291f')), 0.8), bark = css(haze(hex('#43352c')));
  const trunk = (c: Ctx) => {
    const t = s * 0.028;
    c.fillStyle = bark; c.beginPath();
    c.moveTo(x - t * 2, y + 3); c.quadraticCurveTo(x - t, y - s * 0.12, x - t * 0.6, y - s * 0.6);
    c.lineTo(x + t * 0.6, y - s * 0.6); c.quadraticCurveTo(x + t, y - s * 0.12, x + t * 2.2, y + 3);
    c.fill();
  };
  return isFir(seed) ? c => { trunk(c); fir(c, x, y, s, seed, css(mix(leaf, hex('#1c3b3a'), 0.4 * (1 - dim))), css(light, 0.8)); }
    : c => { trunk(c); broadleaf(c, x, y, s, seed, tone, { leaf, light, ink, bark }); };
}

/** Drooping tiers with ragged ends. */
function fir(c: Ctx, x: number, y: number, s: number, seed: number, dark: string, light: string) {
  const tiers = s > 30 ? 9 : 6, S = s * 1.12, wide = (f: number) => S * 0.19 * f ** 0.85, at = (f: number) => y - S + S * 0.86 * f;
  c.fillStyle = dark; c.beginPath(); c.moveTo(x, y - S);
  for (let i = 1; i <= tiers; i++) {
    const f = i / tiers;
    c.lineTo(x + wide(f) * (0.9 + 0.3 * hash(seed, i, 72)), at(f)); c.lineTo(x + wide(f) * 0.52, at(f) - S * 0.025);
  }
  for (let i = tiers; i >= 1; i--) {
    const f = i / tiers;
    c.lineTo(x - wide(f) * 0.52, at(f) - S * 0.025); c.lineTo(x - wide(f) * (0.9 + 0.3 * hash(seed, i, 73)), at(f));
  }
  c.closePath(); c.fill();
  if (s <= 13) return;
  c.strokeStyle = light; c.lineWidth = Math.min(1.2, s * 0.022); c.beginPath();
  for (let i = 1; i <= tiers; i++) {
    const f = i / tiers, w = S * 0.17 * f ** 0.85, yy = y - S + S * 0.84 * f;
    c.moveTo(x - w * 0.1, yy - S * 0.07); c.lineTo(x - w * 0.85, yy - S * 0.012);
    c.moveTo(x - w * 0.05, yy - S * 0.04); c.lineTo(x - w * 0.5, yy - S * 0.01);
  }
  c.stroke();
}

function broadleaf(c: Ctx, x: number, y: number, s: number, seed: number, tone: number, col: { leaf: RGB; light: RGB; ink: string; bark: string }) {
  const n = s > 34 ? 30 : s > 16 ? 15 : 7, wide = 0.27 + 0.1 * hash(seed, 3, 70), lean = (hash(seed, 6, 70) - 0.5) * 0.1;
  // discs on a sunflower spiral, drawn from the top down
  const crown = Array.from({ length: n }, (_, i) => {
    const a = i * 2.4 + tone * 6, r = Math.sqrt((i + 0.4) / n), up = Math.sin(a) * r;
    return [x + (Math.cos(a) * r * wide * (1 + 0.24 * up) - lean * up) * s, y - s * 0.62 + up * s * 0.35, s * (0.088 + 0.05 * hash(seed, i, 71))];
  }).sort((a, b) => a[1] - b[1]);
  if (s > 30) { // two branches
    c.strokeStyle = col.bark; c.lineWidth = s * 0.014; c.beginPath();
    c.moveTo(x, y - s * 0.22); c.lineTo(x - s * 0.17, y - s * 0.42);
    c.moveTo(x, y - s * 0.27); c.lineTo(x + s * 0.17, y - s * 0.44);
    c.stroke();
  }
  c.fillStyle = css(col.leaf); c.beginPath();
  for (const [bx, by, r] of crown) { c.moveTo(bx + r, by); c.arc(bx, by, r, 0, TAU); }
  c.fill();
  for (const [bx, by, r] of crown) { // light from the upper left
    const l = clamp((x - bx) / (s * wide) * 0.45 + (y - s * 0.56 - by) / (s * 0.35) * 0.55 + 0.42);
    if (l < 0.22) continue;
    c.fillStyle = css(col.light, 0.25 + 0.7 * l); c.beginPath(); c.arc(bx - r * 0.2, by - r * 0.24, r * (0.5 + 0.22 * l), 0, TAU); c.fill();
  }
  if (s <= 13) return;
  c.strokeStyle = col.ink; c.lineWidth = Math.min(0.95, s * 0.018); c.beginPath();
  for (const [bx, by, r] of crown) {
    const a0 = 0.1 + hash(bx | 0, by | 0, 74) * 0.5;
    c.moveTo(bx + r * Math.cos(a0), by + r * Math.sin(a0)); c.arc(bx, by, r, a0, a0 + 1.3);
    if (s > 34 && bx > x - s * 0.05) { const q = r * 0.6; c.moveTo(bx + q * Math.cos(0.3), by + q * Math.sin(0.3)); c.arc(bx, by, q, 0.3, 1.3); }
  }
  c.stroke();
}

/** One row of trees along the edge. Row 0 stands on it, rows 1 and 2 behind it. */
export function forest(w: World, row: number, dim: number): Item[] {
  const { L, surf } = w, { W } = L, out: Item[] = [];
  const clearing = L.phone ? 14 : 58;   // no trees where the rope goes down
  for (let x = -30, i = 0; x < W + 30; i++) {
    const y = surf(x), near = smooth(L.vh * 0.62, L.vh * 1.12, y);
    const s = lerp(9, L.phone ? 60 : 92, near ** 1.2) * (row ? 0.72 : 1) * (0.68 + 0.5 * hash(i, row, 81));
    const px = x + (hash(i, row, 82) - 0.5) * s * 0.2, h = w.metres(x);
    x += s * (0.34 + 0.32 * hash(i, row, 83));
    if (h + noise(x / 60, row, 84) * 170 > 1980 || (!row && Math.abs(px - L.rope.x) < s * 0.34 + clearing) || hash(i, row, 85) < 0.1) continue;
    out.push({ y0: y - s * 1.2, y1: y + 12, draw: tree(px, surf(clamp(px, -39, W + 38)) + (row ? -s * 0.06 : 3), s, i + row * 900, dim) });
  }
  return out;
}

/** The big tree the rope is tied to. */
export function edgeTree(w: World): Item {
  const x = ropeTree(w).x, s = w.L.phone ? 66 : 124;
  let seed = 7;
  while (isFir(seed)) seed++;
  return { y0: w.surf(Math.max(x, 0)) - s * 1.2, y1: w.surf(Math.max(x, 0)) + 12, draw: tree(x, w.surf(Math.max(x, -39)) + 3, s, seed, 0) };
}
export const ropeTree = (w: World) => {
  const x = w.L.rope.x - (w.L.phone ? 17 : 74);
  return { x, y: w.surf(Math.max(x, 0)) - (w.L.phone ? 14 : 22) };
};
