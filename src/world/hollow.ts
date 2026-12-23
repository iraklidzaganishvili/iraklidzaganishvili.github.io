/** Where there is no rock: the shaft, the old passages, the gallery of the rope, the hall and the last chamber, as one signed distance field. */
import { clamp, fbm, hash, lerp, noise, smooth } from './noise';
import type { Layout } from './geom';
import { bank, nearShore } from './camp-ground';

/** Distance to the rock face on a grid: below zero is air. `loops` are the outlines, each closed, ready to be inked. */
export interface Hollow { at(x: number, y: number): number; loops: Float32Array[] }

/** A capsule: a thick line from a to b whose radius changes on the way. */
interface Capsule { ax: number; ay: number; ra: number; bx: number; by: number; rb: number }
const capsule = (ax: number, ay: number, ra: number, bx: number, by: number, rb: number): Capsule => ({ ax, ay, ra, bx, by, rb });

function distance(p: Capsule, x: number, y: number): number {
  const dx = p.bx - p.ax, dy = p.by - p.ay;
  const t = clamp(((x - p.ax) * dx + (y - p.ay) * dy) / (dx * dx + dy * dy || 1));
  return Math.hypot(x - p.ax - dx * t, y - p.ay - dy * t) - lerp(p.ra, p.rb, t);
}
/** A union that rounds the corner where two shapes meet. */
function smoothMin(a: number, b: number, k: number): number {
  const h = clamp(0.5 + 0.5 * (b - a) / k);
  return lerp(b, a, h) - k * h * (1 - h);
}

/** The rope's way down: narrow through the layers, a big pit where the build runs, narrow again. */
function shaft(L: Layout, mouth: number, k: number): Capsule[] {
  const { phone, marks } = L, rx = L.rope.x, base = phone ? 15 : 40 * k;
  const room = Math.min(L.col - rx - 46 * k, 190 * k), pitTop = marks[0], neckAt = marks[2], pitEnd = marks[3];
  const radius = (y: number) => {
    if (phone) return base + 5 * noise(y / 150, 1, 9);
    const n = noise(y / 170, 1.5, 9) * 0.5 + 0.5;
    const pit = smooth(pitTop - 60, pitTop + 220, y) * (1 - smooth(pitEnd - 120, pitEnd + 40, y));
    const neck = 1 - 0.38 * smooth(70, 0, Math.abs(y - neckAt));
    return lerp(base + 16 * k * n, lerp(room * 0.66, room, n), pit) * neck;
  };
  const middle = (y: number) => rx + (phone ? 2 : 14 * k) * noise(y / 210, 7, 3);
  const out: Capsule[] = [], step = phone ? 60 : 74;
  for (let y = mouth - 30; y < L.chamber[0] + 120; y += step)
    out.push(capsule(middle(y), y, y < mouth ? base * 1.5 : radius(y), middle(y + step), y + step, radius(y + step)));
  return out;
}

/** A string of capsules through points of x, y and radius. */
function passage(points: [x: number, y: number, r: number][]): Capsule[] {
  return points.slice(1).map(([bx, by, rb], i) => { const [ax, ay, ra] = points[i]; return capsule(ax, ay, ra, bx, by, rb); });
}

/**
 * What lies to the right of the text, where the window leaves room: an old waterway comes in from the edge of the page
 * and goes out through the roof of the hall. In a wide window it opens into the gallery where the rope of the weeks hangs.
 */
function sidePassage(L: Layout, k: number): Capsule[] {
  const { W, weeks } = L, free = clamp((W - L.col - 600) / 430);
  if (L.phone || free < 0.5) return [];
  // it meets the hall beside the stalactites of the rules, not between them
  const last = W - 20, hall = L.hall[0] + 60;
  if (!weeks) {
    const top = L.beds[L.beds.length - 1] + 230, xs = [40, -96, -40, -150, -76, -130, -58].map(off => W + off * free), n = xs.length;
    return passage([...xs.map((x, i): [number, number, number] => [x, lerp(top, hall - 170, i / (n - 1)), (17 + 19 * hash(i, 4, 2)) * k]), [last, hall, 15]]);
  }
  const { x0, x1, top, foot } = weeks, out: Capsule[] = [], R = 62, n = Math.ceil((x1 - x0) / 74);
  // the gallery: upright capsules side by side, so its roof is a row of shallow arches
  for (let i = 0; i <= n; i++) {
    const x = lerp(x0 + R - 26, x1 - R + 26, i / n);
    out.push(capsule(x, top + R - 34 - 30 * hash(i, 1, 5), R, x, foot - R + 8 * hash(i, 2, 5), R));
  }
  const reach = Math.max(W + 60 - x1, 120), roof = top - 40, up = Math.min(roof - L.beds[L.beds.length - 1] - 120, 560);
  out.push(...passage([[W + 60, roof - up, 30 * k], [W - reach * 0.55, roof - up * 0.86, 22 * k], [W - reach * 0.3, roof - up * 0.6, 26 * k],
    [x1 - 70, roof - up * 0.36, 19 * k], [x1 - 30, roof - up * 0.16, 24 * k], [x1 - 96, roof + 40, 30 * k]]));
  const down = hall - foot;
  out.push(...passage([[x1 - 120, foot - 40, 34 * k], [x1 - 60, foot + down * 0.2, 24 * k], [lerp(x1, last, 0.35) - 40, foot + down * 0.46, 19 * k],
    [lerp(x1, last, 0.7), foot + down * 0.72, 22 * k], [last, hall, 16]]));
  return out;
}

export function makeHollow(L: Layout, mouth: number): Hollow {
  const { W, phone, marks } = L, rx = L.rope.x, k = phone ? 0.5 : clamp(W / 1440, 0.75, 1.2);
  const caps = [...shaft(L, mouth, k), ...sidePassage(L, k)];
  if (!phone) { // two passages that leave the pit at the left
    caps.push(capsule(rx, marks[0] + 430, 44 * k, -60, marks[0] + 380, 30 * k));
    caps.push(capsule(rx, marks[2] + 250, 40 * k, -60, marks[2] + 330, 58 * k));
  }
  { // the hall of the rules
    const [a, b] = L.hall, c = (a + b) / 2, r = (b - a) / 2;
    caps.push(capsule(-r, c + 6, r * 0.97, W * 0.45, c, r), capsule(W * 0.45, c, r, W + r, c - 8, r * 0.95));
  }
  { // the last chamber
    const [top, bottom] = L.chamber, h = bottom - top, R = Math.min(h * 0.3, phone ? 150 : 260), n = Math.max(4, Math.ceil(h / (R * 0.8)));
    for (let i = 0; i <= n; i++) {
      const y = lerp(top + R, bottom - R * 0.62, i / n);
      caps.push(capsule(-60, y + (i ? 0 : 60), R, W * 0.55, y, R), capsule(W * 0.55, y, R, W + 60, y + (i ? 0 : 46), R));
    }
  }

  const cell = phone ? 4 : 6, x0 = -cell * 4, y0 = Math.floor((mouth - 80) / cell) * cell;
  const gw = Math.ceil((W + cell * 8) / cell) + 1, gh = Math.ceil((L.chamber[1] + 160 - y0) / cell) + 1;
  const field = new Float32Array(gw * gh), rough = phone ? 0.5 : 1;
  // the floor of the last chamber: the bank of the camp stands between the air and the lake, the near shore below it
  const columns = Array.from({ length: gw }, (_, i) => x0 + i * cell), ground = columns.map(bank(L)), shore = columns.map(nearShore(L));
  const reach = caps.map(c => [Math.min(c.ay - c.ra, c.by - c.rb) - 90, Math.max(c.ay + c.ra, c.by + c.rb) + 90]);
  for (let j = 0; j < gh; j++) {
    // only the capsules that can reach this row are tested
    const y = y0 + j * cell, near = caps.filter((_, i) => y > reach[i][0] && y < reach[i][1]);
    for (let i = 0; i < gw; i++) {
      const x = x0 + i * cell;
      let d = 80;
      for (const c of near) d = smoothMin(d, distance(c, x, y), 22);
      // dissolved rock: soft scallops, plus ledges where the beds are
      if (d < 78) d += (fbm(x / 58, y / 46, 21, 3) * 26 + noise(x / 15, y / 13, 25) * 3.4 + Math.sin(y / 17 + noise(x / 120, y / 90, 3) * 4) * 2.4) * rough;
      if (y > L.water - 180) d = Math.max(d, Math.min(y - ground[i], L.water - y), y - shore[i]);
      field[j * gw + i] = d;
    }
  }
  const at = (x: number, y: number) => {
    const a = clamp((x - x0) / cell, 0, gw - 1.001), b = clamp((y - y0) / cell, 0, gh - 1.001), i = a | 0, j = b | 0, q = j * gw + i;
    return lerp(lerp(field[q], field[q + 1], a - i), lerp(field[q + gw], field[q + gw + 1], a - i), b - j);
  };
  return { at, loops: outlines(field, gw, gh, x0, y0, cell) };
}

/** Marching squares, with the segments chained into closed outlines so they can be inked in one stroke. */
function outlines(field: Float32Array, w: number, h: number, x0: number, y0: number, cell: number): Float32Array[] {
  const next = new Map<number, number>(), points = new Map<number, [number, number]>();
  const val = (i: number, j: number) => i <= 0 || j <= 0 || i >= w - 1 || j >= h - 1 ? 50 : field[j * w + i];
  /** the crossing on the edge that leaves grid point i,j to the right or downwards; returns its id */
  const across = (i: number, j: number) => {
    const id = (j * w + i) * 2;
    if (!points.has(id)) { const a = val(i, j), b = val(i + 1, j); points.set(id, [x0 + (i + a / (a - b)) * cell, y0 + j * cell]); }
    return id;
  };
  const down = (i: number, j: number) => {
    const id = (j * w + i) * 2 + 1;
    if (!points.has(id)) { const a = val(i, j), b = val(i, j + 1); points.set(id, [x0 + i * cell, y0 + (j + a / (a - b)) * cell]); }
    return id;
  };
  for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) {
    const corners = (val(i, j) < 0 ? 1 : 0) | (val(i + 1, j) < 0 ? 2 : 0) | (val(i + 1, j + 1) < 0 ? 4 : 0) | (val(i, j + 1) < 0 ? 8 : 0);
    if (corners === 0 || corners === 15) continue;
    const top = () => across(i, j), bottom = () => across(i, j + 1), left = () => down(i, j), right = () => down(i + 1, j);
    const join = (from: number, to: number) => next.set(from, to);
    // air is kept on the right of the direction of travel
    switch (corners) {
      case 1: join(left(), top()); break;
      case 2: join(top(), right()); break;
      case 3: join(left(), right()); break;
      case 4: join(right(), bottom()); break;
      case 5: join(left(), top()); join(right(), bottom()); break;
      case 6: join(top(), bottom()); break;
      case 7: join(left(), bottom()); break;
      case 8: join(bottom(), left()); break;
      case 9: join(bottom(), top()); break;
      case 10: join(top(), right()); join(bottom(), left()); break;
      case 11: join(bottom(), right()); break;
      case 12: join(right(), left()); break;
      case 13: join(right(), top()); break;
      case 14: join(top(), left()); break;
    }
  }
  const out: Float32Array[] = [];
  while (next.size) {
    const pts: number[] = [];
    let k: number | undefined = next.keys().next().value;
    while (k !== undefined && next.has(k)) {
      pts.push(...points.get(k)!);
      const to: number = next.get(k)!;
      next.delete(k);
      k = to;
    }
    if (pts.length > 16) out.push(Float32Array.from(pts));
  }
  return out;
}
