/**
 * The mountains behind the cut. Real heights, drawn the way a panorama draughtsman would: the land is split along its
 * valleys into ranges, and each range is a flat plane with an ink contour, a few hard-edged shapes of snow, rock, wood
 * and shade, and some hachures down the fall line. Far to near, so a nearer range simply covers the one behind.
 */
import { clamp, css, hash, hex, lerp, mix, noise, smooth, type RGB } from './noise';
import { heightAt, vy, type Dem, type Layout, type View } from './geom';
import { TAU, type Ctx } from './pen';
import { HAZE, INK, LAND } from './palette';

/** Size of a cell of the drawing grid, in page pixels. Shapes are traced between cells, so edges stay sharp. */
const CELL = 2.5;
const OUTSIDE = -9;
/** Light from the upper left, a little from the front. */
const SUN = [-0.7, -0.34, 0.62];

/** Where one range ends and the next begins, roughly, in metres behind the cut. The valleys nearby decide. */
const RANGES = [850, 1900, 3000, 4200];

/* ---------------------------------------------------------------- the ground */

interface Ground {
  nu: number; nv: number; du: number; dv: number;
  h: Float32Array;                    // height, m
  lit: Float32Array;                  // how much it faces the sun
  steep: Float32Array;                // slope, 1 = 45 degrees
  lean: Float32Array;                 // slope to the right alone: which way water would run in the picture
  rib: Float32Array;                  // above its surroundings (rock ribs) or below them (gullies that hold snow), m
}

/** The heights on a finer grid. Light and slope come from a smoothed copy: that is what makes the facets big and calm. */
function survey(d: Dem, V: View): Ground {
  const du = 50, dv = 62, nu = Math.ceil((V.u1 - V.u0) / du) + 3, nv = Math.ceil((V.v1 - V.v0) / dv) + 2, n = nu * nv;
  const g: Ground = { nu, nv, du, dv, h: new Float32Array(n), lit: new Float32Array(n), steep: new Float32Array(n), lean: new Float32Array(n), rib: new Float32Array(n) };
  for (let j = 0, k = 0; j < nv; j++) for (let i = 0; i < nu; i++, k++) g.h[k] = heightAt(d, V.u0 + i * du, V.v0 + j * dv);
  const calm = blur(blur(g.h, nu, nv, 2), nu, nv, 1), wide = blur(g.h, nu, nv, 3);
  for (let j = 0, k = 0; j < nv; j++) for (let i = 0; i < nu; i++, k++) {
    const left = j * nu + Math.max(i - 1, 0), right = j * nu + Math.min(i + 1, nu - 1), near = Math.max(j - 1, 0) * nu + i, back = Math.min(j + 1, nv - 1) * nu + i;
    const gu = (calm[right] - calm[left]) / (2 * du), gv = (calm[back] - calm[near]) / (2 * dv), e = 1.9;
    g.lit[k] = (-gu * e * SUN[0] - gv * e * SUN[1] + SUN[2]) / Math.hypot(gu * e, gv * e, 1);
    g.steep[k] = Math.hypot(gu, gv); g.lean[k] = -gu; g.rib[k] = g.h[k] - wide[k];
  }
  return g;
}

function blur(f: Float32Array, w: number, h: number, r: number): Float32Array {
  const across = new Float32Array(f.length), out = new Float32Array(f.length), n = 2 * r + 1;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { let s = 0; for (let q = -r; q <= r; q++) s += f[j * w + clamp(i + q, 0, w - 1)]; across[j * w + i] = s / n; }
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { let s = 0; for (let q = -r; q <= r; q++) s += across[clamp(j + q, 0, h - 1) * w + i]; out[j * w + i] = s / n; }
  return out;
}

/**
 * Lines along the valley floors, from left to right, one near each wanted depth: the cheapest path where height costs.
 * Between two of them lies one range, so a ridge is never cut in half by an arbitrary distance.
 */
function valleys(g: Ground, metres: number[]): Uint16Array[] {
  const { nu, nv, h } = g, reach = 3;
  return metres.map(m => {
    const cost = new Float32Array(nu * nv), from = new Int8Array(nu * nv), want = m / g.dv;
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const k = j * nu + i; let best = i ? 1e12 : 0, step = 0;
      if (i) for (let q = -reach; q <= reach; q++) { const p = j + q; if (p < 0 || p >= nv) continue; const c = cost[p * nu + i - 1] + Math.abs(q) * 40; if (c < best) { best = c; step = q; } }
      cost[k] = best + h[k] + ((j - want) * g.dv) ** 2 / 900; from[k] = step;
    }
    const path = new Uint16Array(nu); let j = 0; for (let q = 1; q < nv; q++) if (cost[q * nu + nu - 1] < cost[j * nu + nu - 1]) j = q;
    for (let i = nu - 1; i >= 0; i--) { path[i] = j; j += from[j * nu + i]; }
    return path.map((_, i) => { let s = 0; for (let q = -6; q <= 6; q++) s += path[clamp(i + q, 0, nu - 1)]; return Math.round(s / 13); });
  });
}

/* ---------------------------------------------------------------- one range, seen from the front */

interface Range {
  w: number; h: number;               // size of the picture in cells
  spot: Float32Array;                 // for each cell the row of the ground it shows, -1 for none
  crest: Float32Array;                // y of the skyline per column
  spurs: number[][];                  // ridges that stand in front of the rest of the same range: x, y, x, y ...
  see(f: Float32Array, k: number): number; // a field of the ground at a cell of the picture
}

/** Look at the ground between two valleys, column by column, and keep what shows above `horizon` (the nearer ranges). */
function look(g: Ground, V: View, front: Uint16Array | null, back: Uint16Array | null, horizon: Float32Array, w: number, h: number): Range {
  const spot = new Float32Array(w * h).fill(-1), crest = new Float32Array(w), spurs: number[][] = [];
  const column = (X: number) => clamp(X * CELL / V.W * (V.u1 - V.u0) / g.du, 0, g.nu - 1.001);
  let open: { pts: number[]; row: number }[] = [];
  const close = (o: { pts: number[] }) => { if (o.pts.length >= 14) spurs.push(o.pts); };
  for (let X = 0; X < w; X++) {
    const a = column(X), i = a | 0, s = a - i, first = front ? front[i] : 0, last = back ? back[i] : g.nv - 1;
    let row = Math.min(h - 1, Math.ceil(horizon[X] / CELL) + 3), top = 1e9, topAt = first, hidden = false, before = 1e9;
    const ends: { y: number; row: number }[] = [];
    for (let j = first; j <= last; j++) {
      const k = j * g.nu + i, y = vy(V, lerp(g.h[k], g.h[k + 1], s), V.v0 + j * g.dv);
      if (y < top) {
        if (hidden && j - topAt > 3 && top < horizon[X] - 2) ends.push({ y: top, row: topAt });
        for (; row >= 0 && row * CELL >= y; row--) spot[row * w + X] = j === first ? j : j - 1 + clamp((before - row * CELL) / (before - y));
        top = y; topAt = j; hidden = false;
      } else hidden = true;
      before = y;
    }
    crest[X] = top;
    // carry the ground a little past the skyline, so a shape that reaches it is cut by it and not by its own edge
    for (let q = 0; q < 4 && row >= 0 && row < h - 1; q++, row--) spot[row * w + X] = spot[(row + 1) * w + X];
    // join the ends of the hidden parts up from column to column: those are the spurs
    const next: typeof open = [];
    for (const e of ends) {
      let best = -1, d = 1e9;
      open.forEach((o, q) => { const dy = Math.abs(o.pts[o.pts.length - 1] - e.y), dr = Math.abs(o.row - e.row), m = dy + dr * 2; if (dy < CELL * 5 && dr < 6 && m < d) { d = m; best = q; } });
      const o = best < 0 ? { pts: [], row: 0 } : open.splice(best, 1)[0]; o.pts.push(X * CELL, e.y); o.row = e.row; next.push(o);
    }
    for (const o of open) if (X * CELL - o.pts[o.pts.length - 2] < CELL * 3) next.push(o); else close(o);
    open = next;
  }
  open.forEach(close);
  // a lone tooth on the skyline is an artefact of where the valley line runs, not a mountain
  for (let X = 2; X < w - 2; X++) { const around = Math.min(Math.max(crest[X - 2], crest[X - 1]), Math.max(crest[X + 1], crest[X + 2])); if (crest[X] < around - CELL * 2.4) crest[X] = around; }
  const see = (f: Float32Array, k: number) => {
    const a = column(k % w), b = Math.min(spot[k], g.nv - 1.001), i = a | 0, j = b | 0, s = a - i, q = j * g.nu + i;
    return lerp(lerp(f[q], f[q + 1], s), lerp(f[q + g.nu], f[q + g.nu + 1], s), b - j);
  };
  return { w, h, spot, crest, spurs, see };
}

/* ---------------------------------------------------------------- lines and shapes */

/** Outlines of the places where f is above zero (marching squares, closed at the border), each as x, y, x, y ... */
function outlines(r: Range, f: (k: number, x: number, y: number) => number, smallest: number): number[][] {
  const { w, h } = r, val = new Float32Array(w * h).fill(OUTSIDE), next = new Int32Array(w * h * 2).fill(-1), out: number[][] = [];
  for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) { const k = j * w + i; if (r.spot[k] >= 0) val[k] = f(k, i * CELL, j * CELL) || -1e-6; }
  for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) {
    const k = j * w + i, m = (val[k] > 0 ? 1 : 0) | (val[k + 1] > 0 ? 2 : 0) | (val[k + w + 1] > 0 ? 4 : 0) | (val[k + w] > 0 ? 8 : 0);
    if (m === 0 || m === 15) continue;
    const T = k * 2, B = (k + w) * 2, Lf = k * 2 + 1, R = k * 2 + 3; // the four sides of the cell
    switch (m) {
      case 1: next[Lf] = T; break; case 2: next[T] = R; break; case 3: next[Lf] = R; break; case 4: next[R] = B; break;
      case 5: next[Lf] = T; next[R] = B; break; case 6: next[T] = B; break; case 7: next[Lf] = B; break; case 8: next[B] = Lf; break;
      case 9: next[B] = T; break; case 10: next[T] = R; next[B] = Lf; break; case 11: next[B] = R; break; case 12: next[R] = Lf; break;
      case 13: next[R] = T; break; case 14: next[T] = Lf; break;
    }
  }
  for (let e = 0; e < next.length; e++) {
    if (next[e] < 0) continue;
    const pts: number[] = []; let area = 0;
    for (let q = e; next[q] >= 0;) {
      const k = q >> 1, down = q & 1, a = val[k], t = a / (a - val[k + (down ? w : 1)]);
      pts.push((k % w + (down ? 0 : t)) * CELL, ((k / w | 0) + (down ? t : 0)) * CELL);
      const n = next[q]; next[q] = -1; q = n;
    }
    const n = pts.length; for (let i = 0; i < n; i += 2) area += pts[i] * pts[(i + 3) % n] - pts[(i + 2) % n] * pts[i + 1];
    if (Math.abs(area) / 2 >= smallest) out.push(pts);
  }
  return out;
}

const filled = (lists: number[][], tol: number) => {
  const p = new Path2D();
  for (const l of lists) { const s = simplify(l, tol); if (s.length < 6) continue; p.moveTo(s[0], s[1]); for (let i = 2; i < s.length; i += 2) p.lineTo(s[i], s[i + 1]); p.closePath(); }
  return p;
};

/** Douglas-Peucker: drop every point that is within `tol` of the straight line. Few, long, sure strokes instead of a wobble. */
function simplify(p: ArrayLike<number>, tol: number): number[] {
  const n = p.length / 2, keep = new Uint8Array(n), stack = [0, n - 1]; keep[0] = keep[n - 1] = 1;
  while (stack.length) {
    const b = stack.pop()!, a = stack.pop()!, ax = p[a * 2], ay = p[a * 2 + 1], dx = p[b * 2] - ax, dy = p[b * 2 + 1] - ay, l = Math.hypot(dx, dy); let far = tol, at = -1;
    for (let i = a + 1; i < b; i++) { const ex = p[i * 2] - ax, ey = p[i * 2 + 1] - ay, d = l > 1e-3 ? Math.abs(ex * dy - ey * dx) / l : Math.hypot(ex, ey); if (d > far) { far = d; at = i; } }
    if (at > 0) { keep[at] = 1; stack.push(a, at, at, b); }
  }
  const out: number[] = []; for (let i = 0; i < n; i++) if (keep[i]) out.push(p[i * 2], p[i * 2 + 1]);
  return out;
}

/** One pen stroke along the points, as a closed ribbon; width(i, dx, dy) says how hard the pen presses at point i. */
function ribbon(out: Path2D, p: number[], width: (i: number, dx: number, dy: number) => number) {
  const n = p.length / 2; if (n < 2) return; const back: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = Math.max(i - 1, 0) * 2, b = Math.min(i + 1, n - 1) * 2, dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], l = Math.hypot(dx, dy) || 1, r = width(i, dx / l, dy / l) / 2, x = p[i * 2], y = p[i * 2 + 1];
    if (i) out.lineTo(x - dy / l * r, y + dx / l * r); else out.moveTo(x - dy / l * r, y + dx / l * r);
    back.push(x + dy / l * r, y - dx / l * r);
  }
  for (let i = back.length - 2; i >= 0; i -= 2) out.lineTo(back[i], back[i + 1]);
  out.closePath();
}

/* ---------------------------------------------------------------- drawing */

export function paintLand(L: Layout, d: Dem, V: View, surf: (x: number) => number) {
  const S = L.dpr, H = Math.ceil(Math.max(surf(0), surf(L.rope.x), L.beds[0]) + 60);
  const canvas = new OffscreenCanvas(Math.ceil(L.W * S), Math.ceil(H * S)), c = canvas.getContext('2d')!; c.scale(S, S);
  const g = survey(d, V), w = Math.ceil(L.W / CELL) + 2, h = Math.ceil(H / CELL) + 2;
  const cuts = valleys(g, RANGES.filter(m => m < V.v1 - V.v0 - 500)), horizon = new Float32Array(w), ranges: Range[] = [];
  for (let X = 0; X < w; X++) horizon[X] = surf(X * CELL);
  for (let i = 0; i <= cuts.length; i++) {
    const r = look(g, V, cuts[i - 1] ?? null, cuts[i] ?? null, horizon, w, h); ranges.push(r);
    calmWoods(g, r);
    if (!L.phone) endBeforeWords(L, r, i, horizon);   // on a phone the words end above the mountains
    for (let X = 0; X < w; X++) horizon[X] = Math.min(horizon[X], r.crest[X]);
  }
  for (let i = ranges.length - 1; i >= 0; i--) { paintRange(c, L, V, g, ranges[i], i / cuts.length, H); }
  return { canvas, h: H };
}

/** A range that would stand behind the words ends before them, with a steep flank like the ones around it. */
function endBeforeWords(L: Layout, r: Range, i: number, horizon: Float32Array) {
  const words = L.calm.filter(t => t.y + t.h < L.vh * 1.05), steep = 2.9, below = 26;
  const ends: { x: number; y: number }[] = [];
  words.forEach((t, n) => {
    const taper = n ? 0.08 : 0.4; // the first block gets a lot narrower downwards: the name is wide, the links are not
    for (let y = t.y; y <= t.y + t.h; y += 12) ends.push({ x: t.x + t.w * (1 - taper * ((y - t.y) / t.h) ** 2) + 26 + i * 30, y: y + below });
  });
  for (let X = 0; X < r.w; X++) {
    const x = X * CELL, rough = noise(x / 30, i, 47) * 12 + noise(x / 9, i, 48) * 5;
    let cut = false;
    for (const e of ends) {
      const flank = e.y - Math.max(0, x - e.x) * steep + rough;
      if (flank > r.crest[X]) { r.crest[X] = flank; cut = true; }
    }
    // what is left between the flank and a nearer cliff can be a splinter: then it goes too
    if (cut) for (let q = 1; q * CELL < 18; q++) if (horizon[X + q] <= r.crest[X]) { r.crest[X] = Math.max(r.crest[X], horizon[X] + 2); break; }
  }
  // the spurs of what was cut off go with it
  r.spurs = r.spurs.map(s => s.filter((_, n) => s[n | 1] > r.crest[Math.round(s[n & ~1] / CELL)] + CELL)).filter(s => s.length >= 14);
}

/**
 * Where a range is wooded up to its skyline, the skyline becomes long and round. It is low ground there, cut by the
 * valley line in steps, and trees on steps look like towers.
 */
function calmWoods(g: Ground, r: Range) {
  const { w, h, crest, spot } = r, at = (X: number) => clamp(Math.ceil(crest[X] / CELL), 0, h - 1) * w + X;
  const wooded = blur(Float32Array.from(crest, (_, X) => spot[at(X)] < 0 ? 0 : smooth(2060, 1840, r.see(g.h, at(X)))), w, 1, 10);
  const round = blur(blur(crest, w, 1, 20), w, 1, 14);
  for (let X = 0; X < w; X++) {
    const from = at(X), y = lerp(crest[X], round[X], smooth(0.2, 0.8, wooded[X]));
    if (spot[from] >= 0) for (let q = from - w; q >= 0 && (q / w | 0) * CELL > y - CELL * 4; q -= w) spot[q] = spot[from];
    crest[X] = y;
  }
}

type Test = (cell: number, x: number, y: number) => number;

/** What grows or lies where: each test is above zero where the thing is. Heights in metres. */
function cover(g: Ground, r: Range, far: number, k: number): Record<'wood' | 'rock' | 'crag' | 'snow' | 'shade' | 'deep', Test> {
  const { see } = r;
  return {
    wood: (q, x) => (1890 - see(g.h, q)) / 90 + noise(x / 34, far * 9, 42) * 1.1,
    rock: (q, x, y) => (see(g.h, q) - 2330) / 420 + (see(g.steep, q) - 0.55) * 2.4 + see(g.rib, q) / 40 + noise(x / 26, y / 40, 41) * 0.2,
    crag: q => see(g.h, q) - 2540 + see(g.rib, q) * 4,
    snow: (q, x, y) => {
      // it stays on gentle ground and in the gullies, and meets the rock in tongues
      const h = see(g.h, q), tongue = noise(x / (7 * k), y / 70, 43) * 0.3, holds = 0.62 + smooth(2500, 3400, h) * 0.55 + far * 0.12;
      return Math.min((h - 2380) / 160, holds - (see(g.steep, q) - 0.2) * 2.4 - see(g.rib, q) / 34) + tongue;
    },
    shade: (q, x, y) => 0.56 - see(g.lit, q) + noise(x / (9 * k), y / 60, 45) * 0.05,
    deep: q => 0.32 - see(g.lit, q),
  };
}

/** `far` runs from 0 (right behind the cut) to 1 (the last skyline): farther is paler, thinner and simpler. */
function paintRange(c: Ctx, L: Layout, V: View, g: Ground, r: Range, far: number, H: number) {
  const k = L.phone ? 0.7 : 1, air = far * 0.62, smallest = lerp(60, 150, far) * k * k, is = cover(g, r, far, k);
  const tone = (t: RGB) => css(mix(t, HAZE, air)), veil = (t: RGB) => css(mix(t, [255, 255, 255], air));
  const ink = (a: number) => css(mix(INK, HAZE, far * 0.6), a), weight = lerp(2, 1.05, far) * Math.sqrt(k);

  const line: number[] = []; for (let X = 0; X < r.w; X++) line.push(X * CELL, r.crest[X]);
  const crest = simplify(line, 0.9 * k), body = new Path2D(); body.moveTo(-9, H);
  for (let i = 0; i < crest.length; i += 2) body.lineTo(crest[i], crest[i + 1]);
  body.lineTo(L.W + 9, H); body.closePath();

  const lay = (color: string, test: Test) => { c.fillStyle = color; c.fill(filled(outlines(r, test, smallest), k)); };
  c.save(); c.clip(body);
  c.fillStyle = tone(LAND.grass); c.fillRect(0, 0, L.W, H);
  lay(tone(LAND.rock), is.rock); lay(tone(LAND.crag), is.crag); lay(tone(LAND.snow), is.snow);
  c.globalCompositeOperation = 'multiply'; lay(veil(LAND.shade), is.shade); lay(veil(LAND.deep), is.deep);
  c.globalCompositeOperation = 'source-over'; c.fillStyle = ink(0.78); c.fill(hachures(L, V, g, r, is, weight, k, H));
  c.restore();

  // the contour: the pen presses on the side away from the sun and lifts at both ends of a spur
  const lines = new Path2D();
  ribbon(lines, crest, (i, _, down) => weight * (0.62 + 0.65 * smooth(-0.5, 0.7, down) + 0.25 * hash(i, 1, 44)));
  for (const e of r.spurs) { const s = simplify(e, k), n = s.length / 2; ribbon(lines, s, i => weight * 0.75 * Math.sin((i + 0.4) / (n - 0.2) * Math.PI)); }
  c.fillStyle = ink(1); c.fill(lines);

  const woods = outlines(r, is.wood, smallest); if (!woods.length) return;
  c.save(); c.clip(body); c.fillStyle = tone(LAND.wood); c.fill(filled(woods, k * 0.6)); c.restore();
  c.lineWidth = weight * 0.8; c.lineJoin = 'round';
  for (const row of treeRows(g, r, woods, is.wood, lerp(5.2, 3, far) * k, far)) {
    c.strokeStyle = ink(row.sky ? 1 : 0.62); c.stroke(row.trees);
    c.fillStyle = tone(row.sky ? LAND.wood : mix(LAND.wood, INK, 0.1)); c.fill(row.trees);
    c.fillStyle = tone(LAND.leaf); c.fill(row.light);
  }
}

const cellAt = (r: Range, x: number, y: number) => Math.round(y / CELL) * r.w + Math.round(x / CELL);
const seen = (r: Range, q: number) => q >= 0 && q < r.spot.length && r.spot[q] >= 0;

/** Strokes down the fall line. They hang from the ridges on the side away from the sun, and stand in groups on bare, dark rock. */
function hachures(L: Layout, V: View, g: Ground, r: Range, is: ReturnType<typeof cover>, weight: number, k: number, H: number): Path2D {
  const out = new Path2D(), { see } = r, across = V.W / (V.u1 - V.u0), step = 4;
  const draw = (x: number, y: number, length: number) => {
    const pts: number[] = [];
    for (let run = 0; run <= length; run += step) {
      const q = cellAt(r, x, y); if (x < 0 || x > L.W || !seen(r, q) || y < r.crest[Math.round(x / CELL)] || is.wood(q, x, y) > 0) break;
      pts.push(x, y);
      const s = see(g.steep, q), dx = see(g.lean, q) * across, dy = s * s * V.sy, l = Math.hypot(dx, dy) || 1; x += dx / l * step; y += dy / l * step;
    }
    const n = pts.length / 2; if (n > 2) ribbon(out, pts, i => weight * 0.62 * (1 - i / n * 0.85));
  };
  const hang = (n: number, x: (i: number) => number, y: (i: number) => number) => {
    for (let i = 1, last = 0; i < n; i++) {
      if (x(i) - x(last) < 5 * k) continue; last = i;
      const q = cellAt(r, x(i), y(i) + 5); if (!seen(r, q) || see(g.lit, q) > 0.6 || see(g.steep, q) < 0.2 || hash(i, 2, 53) < 0.12) continue;
      draw(x(i), y(i) + 1, (i % 3 ? 11 : 30) * (0.7 + 0.8 * hash(i, 3, 53)) * k); // two short, one long
    }
  };
  hang(r.w, i => i * CELL, i => r.crest[i]);
  for (const s of r.spurs) hang(s.length / 2, i => s[i * 2], i => s[i * 2 + 1]);

  const gap = 6.5 * k;
  for (let y = 0, j = 0; y < H; y += gap * 3.2, j++) for (let x = (j % 2) * gap / 2, i = 0; x < L.W; x += gap, i++) {
    const px = x + hash(i, j, 51) * gap * 0.5, py = y + hash(i, j, 52) * gap * 2.4, q = cellAt(r, px, py); if (!seen(r, q)) continue;
    const dark = 0.62 - see(g.lit, q); if (dark < 0 || see(g.steep, q) < 0.3) continue;
    if (noise(px / 40, py / 56, 54) > (is.snow(q, px, py) < 0 ? 0.12 : 0.3) - dark * 0.7) draw(px, py, (9 + 16 * hash(i, j, 53)) * k);
  }
  return out;
}

/**
 * The trees of a wooded slope, row by row from the skyline down, so each row stands in front of the one above it. They
 * stand in groups with plain slope between them, which is how a panorama shows a forest without drawing all of it.
 */
function treeRows(g: Ground, r: Range, woods: number[][], isWood: Test, size: number, far: number) {
  const rows: { sky: boolean; trees: Path2D; light: Path2D }[] = [];
  const row = (sky: boolean) => { const it = { sky, trees: new Path2D(), light: new Path2D() }; rows.push(it); return it; };
  const plant = (to: typeof rows[number], x: number, y: number, seed: number, sunny: boolean) => {
    const s = size * (0.7 + 0.6 * hash(seed, 1, 61));
    if (hash(seed, 2, 61) < (to.sky ? 0.6 : 0.42)) {
      fir(to.trees, x, y, s * 0.95, s * 3.1);
      if (sunny) { to.light.moveTo(x, y - s * 2.9); to.light.lineTo(x - s * 0.75, y - s * 0.25); to.light.lineTo(x - s * 0.1, y - s * 0.5); to.light.closePath(); }
    } else {
      to.trees.moveTo(x + s, y - s); to.trees.ellipse(x, y - s, s, s * 1.12, 0, 0, TAU);
      if (sunny) { to.light.moveTo(x + s * 0.2, y - s * 1.3); to.light.ellipse(x - s * 0.3, y - s * 1.3, s * 0.5, s * 0.55, 0, 0, TAU); }
    }
  };

  const top = row(true);
  for (let X = 1, run = 0, i = 0; X < r.w; X++) {   // along the skyline, as close together on the steep as on the flat
    run += Math.min(Math.hypot(CELL, r.crest[X] - r.crest[X - 1]), size * 2);
    if (run < size * (0.8 + 0.7 * hash(i, 4, 61))) continue;
    run = 0; i++;
    const x = X * CELL, y = r.crest[X], q = cellAt(r, x, y + CELL * 2);
    if (seen(r, q) && isWood(q, x, y) > 0) plant(top, x, y + size * 0.7, i, hash(i, 5, 61) < 0.4);
  }
  let x0 = 1e9, x1 = 0, y0 = 1e9, y1 = 0;
  for (const p of woods) for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); }
  const gap = size * 1.9;
  for (let j = Math.floor(y0 / gap); j * gap < y1; j++) {
    const here = row(false), y = j * gap;
    for (let i = Math.floor(x0 / gap); i * gap < x1; i++) {
      const x = i * gap + (j % 2) * size;
      const seed = i * 977 + j, px = x + (hash(i, j, 63) - 0.5) * size, py = y + (hash(i, j, 64) - 0.5) * size, q = cellAt(r, px, py);
      if (!seen(r, q) || py < r.crest[clamp(Math.round(px / CELL), 0, r.w - 1)] + size * 1.6) continue;
      const wood = isWood(q, px, py), group = noise(px / (size * 11), py / (size * 5), 62) + noise(px / (size * 4), py / (size * 3), 65) * 0.4;
      // thick along the upper edge of the wood, in groups below it
      if (wood < 0 || group < (wood < 0.5 ? -0.5 : 0.12 + far * 0.2)) continue;
      plant(here, px, py, seed, r.see(g.lit, q) > 0.5 && hash(i, j, 67) < 0.7);
    }
  }
  return rows;
}

/** A small fir with two tiers, its foot at x,y. */
function fir(p: Path2D, x: number, y: number, w: number, h: number) {
  const pts = [0, 1, 0.62, 0.42, 0.34, 0.42, 1, 0, -1, 0, -0.34, 0.42, -0.62, 0.42];
  for (let i = 0; i < pts.length; i += 2) p[i ? 'lineTo' : 'moveTo'](x + pts[i] * w, y - pts[i + 1] * h);
  p.closePath();
}
