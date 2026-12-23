/** Stalactites and stalagmites. 130 of them are the detection rules of WinStride, the rest just grew. */
import { css, hash, lerp, mix, noise } from './noise';
import { CALCITE, LIME_BANDS, UMBER, WALL } from './palette';
import type { Ctx, Item } from './pen';
import type { World } from './world';

/** Root at x,y; `len` is negative for one that stands on the floor. `w` is half its width at the root. */
export interface Spike { x: number; y: number; len: number; w: number; lean: number; back: boolean; group?: number; /** hangs a little further in, so darker */ deep?: boolean }

/** the more severe the rule, the longer */
const LENGTH: Record<string, number> = { critical: 1, high: 0.7, medium: 0.45, low: 0.26, informational: 0.17, info: 0.17 };

export function spikes(w: World): Item[] {
  w.rules = ruleSpikes(w);
  w.loose = looseSpikes(w);
  const { L } = w, top = w.mouth - 60, bottom = L.chamber[1] + 200, out: Item[] = [];
  const all = [...w.loose.filter(s => s.back), ...w.loose.filter(s => !s.back), ...[...w.rules].sort((a, b) => Number(b.deep) - Number(a.deep) || a.len - b.len)];   // the long ones in front
  // in slabs of 500 px: one clip to the cave each, instead of one per spike
  for (let y = Math.floor(top / 500) * 500; y < bottom; y += 500) {
    const here = all.filter(s => Math.max(s.y, s.y + s.len) + 6 > y && Math.min(s.y, s.y + s.len) - 6 < y + 500);
    if (here.length) out.push({ y0: y, y1: y + 500, draw: c => {
      c.save(); c.beginPath(); c.rect(-20, y, L.W + 40, 500); c.clip(); c.clip(w.voids);
      for (const s of here) drawSpike(c, s);
      c.restore();
    } });
  }
  return out;
}

/** What the outline of a spike depends on. The page knows this much about the 130 of the rules (see Drawn). */
export type SpikeShape = Pick<Spike, 'x' | 'y' | 'len' | 'w' | 'lean'>;
type Point = [x: number, y: number];

/**
 * The two sides of a spike from the root to the tip. The page asks for the same outline when it lights a stalactite,
 * with `size` below 1 for the bright core.
 */
export function outline(s: SpikeShape, size = 1): { left: Point[]; right: Point[] } {
  const steps = Math.max(6, Math.floor(Math.abs(s.len) / 9)), hangs = s.len > 0;
  const radius = (t: number) => {
    const taper = (1 - t) ** (hangs ? 0.92 : 0.6);
    const knobs = 1 + 0.16 * noise(t * 9 + s.x, s.y, 151);
    // a stalactite spreads where it grows out of the roof, so neighbours run together there
    const root = hangs ? 1 + 0.75 * Math.exp((-t * s.len) / 13) : 1;
    return (s.w * taper * knobs * root + 0.5) * size;
  };
  const side = (sign: number) => Array.from({ length: steps + 1 }, (_, i): Point => {
    const t = i / steps;
    return [s.x + s.lean * t + sign * radius(t), s.y + s.len * t];
  });
  return { left: side(-1), right: side(1) };
}

function drawSpike(c: Ctx, s: Spike) {
  const { left, right } = outline(s), n = left.length - 1;
  const shape = (from: Point[], to: Point[]) => {
    c.beginPath();
    for (const [x, y] of from) c.lineTo(x, y);
    for (let i = n; i >= 0; i--) c.lineTo(to[i][0], to[i][1]);
  };
  shape(left, right);
  const stone = mix(CALCITE, LIME_BANDS[0], 0.2 + 0.6 * hash(s.x | 0, 2, 152));
  c.fillStyle = css(s.back ? mix(WALL, UMBER, 0.28) : s.deep ? mix(stone, UMBER, 0.42) : stone);
  c.fill();
  c.strokeStyle = css(UMBER, s.back ? 0.5 : 0.85);
  c.lineWidth = s.back ? 0.9 : 1.15;
  c.stroke();
  if (s.back || s.w <= 2.4) return;

  // the side away from the light, and growth rings on it
  shape(left.map(([x, y], i): Point => [lerp(x, right[i][0], 0.58), y]), right);
  c.fillStyle = css(UMBER, 0.3);
  c.fill();
  c.strokeStyle = css(UMBER, 0.42);
  c.lineWidth = 0.8;
  c.beginPath();
  for (let i = 1; i < n; i++) {
    const y = left[i][1];
    c.moveTo(lerp(left[i][0], right[i][0], 0.45), y + 1.5);
    c.lineTo(right[i][0] - 0.4, y);
  }
  c.stroke();
}

/** One per rule, in the order of data/rules.json, across the roof of the hall. */
function ruleSpikes({ L, hollow }: World): Spike[] {
  const { x0, x1, h, groups } = L.fringe, out: Spike[] = [], space = L.phone ? 1.5 : 3;   // between two groups, in spikes
  const gap = (x1 - x0) / (groups.reduce((n, g) => n + g.length + space, -space));
  const from = L.hall[0] + (L.hall[1] - L.hall[0]) * 0.3;
  let at = x0;
  groups.forEach((levels, group) => {
    for (const level of levels) {
      const id = out.length, x = at + gap / 2 + (hash(id, 1, 4) - 0.5) * 2 * Math.min(1.6, gap / 5);
      let y = from;
      while (hollow.at(x, y) < 0 && y > from - 500) y -= 3;
      out.push({
        x, y: y - 8, len: h * LENGTH[level] * (0.78 + 0.22 * hash(id, 2, 4)) + 8,
        w: Math.min(gap * 0.78, 9) * (0.62 + 0.36 * LENGTH[level] + 0.36 * hash(id, 5, 4)),
        lean: (hash(id, 3, 4) - 0.5) * Math.min(4, gap), back: false, group, deep: hash(id, 6, 4) < 0.46,
      });
      at += gap;
    }
    at += gap * space;
  });
  return out;
}

/** Loose formations everywhere else: found by feeling for a ceiling or a floor in the finished cave. */
function looseSpikes({ L, hollow }: World): Spike[] {
  const out: Spike[] = [], { W } = L, k = L.phone ? 0.55 : 1, thin = L.phone ? 0.8 : 1, step = L.phone ? 9 : 13, e = 7;
  const inHall = (y: number) => y > L.hall[0] - 60 && y < (L.hall[0] + L.hall[1]) / 2;
  const blocked = (x: number, y: number) => Math.abs(x - L.rope.x) < 30 * k || L.calm.some(r => x > r.x - 26 && x < r.x + r.w + 26 && y > r.y - 20 && y < r.y + r.h + 20);
  /** how far it is free up or down from here */
  const room = (x: number, y: number, dir: number) => { let free = 0; while (free < 420 && hollow.at(x, y + dir * (free + 12)) < 0) free += 12; return free; };
  for (let i = 0; i * step < W; i++) {
    const x = i * step + hash(i, 5, 7) * step;
    let was = hollow.at(x, L.dark[0] + 60);
    for (let y = L.dark[0] + 60; y < L.chamber[1] + 100; y += 5) {
      const d = hollow.at(x, y), row = y | 0, h = hash(i, row, 8), nx = hollow.at(x + e, y) - hollow.at(x - e, y), ny = hollow.at(x, y - e) - hollow.at(x, y + e);
      if (was > 0 && d <= 0 && h < 0.72 && !inHall(y)) { // a ceiling
        const len = Math.min(room(x, y, 1) * 0.42, (18 + 150 * hash(i, 9, row) ** 2.6) * k);
        if (Math.abs(nx) < ny * 0.7 && !blocked(x, y + len * 0.6))
          out.push({ x, y: y - 8, len: len + 8, w: (4 + len * 0.085) * thin, lean: (hash(i, 3, row) - 0.5) * 4, back: hash(i, 4, row) < 0.4 });
      }
      if (was < 0 && d >= 0 && h < 0.5 && y < L.water - 10) { // a floor
        const len = Math.min(room(x, y, -1) * 0.3, (10 + 84 * hash(i, 6, row) ** 2.2) * k);
        if (Math.abs(nx) < -ny * 0.6 && !blocked(x, y - len) && Math.abs(x - L.camp.x) > L.camp.w * 0.7 && Math.abs(x - L.rope.x) > 60 * k)
          out.push({ x, y: y + 6, len: -len - 6, w: (6 + len * 0.16) * thin, lean: 0, back: hash(i, 4, row) < 0.3 });
      }
      was = d;
    }
  }
  return out;
}
