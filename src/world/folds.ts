/**
 * Where the folded beds of the upper block lie. The painter puts ink on them (strata.ts) and the arrival fills them with
 * flat colour before the painting is there (src/parts/arrival.ts), so both take the shapes from here.
 */
import { clamp, fbm, hash, hex, mix, noise, smooth, type RGB } from './noise';
import type { Layout } from './geom';

const FOLDED = ['#ece4d0', '#7d90a3', '#dcb878', '#c99a7e', '#50687a', '#e6dcc4', '#a9b79f', '#b9806a', '#8fa0ae', '#e3c891'].map(hex);

/** Size of the drawn marks, 1 at a 1440 px window. */
export const markSize = (L: Layout) => L.phone ? 0.62 : clamp(L.W / 1440, 0.8, 1.25);

/** The thrust: the surface the block slid on. It climbs to the right. */
export function thrustLine(L: Layout): (x: number) => number {
  const rise = L.vh * (L.phone ? 0.05 : 0.2), k = markSize(L);
  return x => L.beds[0] - smooth(L.rope.x * 0.7, L.W, x) * rise + fbm(x / 160, 2.2, 95, 3) * 26 * k;
}

/** The fault: x of the break that cuts the block in two, at a height of the page. */
export function faultLine(L: Layout): (y: number) => number {
  return y => L.W * 0.66 + (y - L.vh * 0.7) * 0.36 + noise(y / 30, 1, 3) * 3;
}

/** One bed: its number, thickness and colour, and the y of its upper and lower edge at every x that was asked for. */
export interface Bed { i: number; thick: number; color: RGB; roof: number[]; floor: number[] }

/** The beds on one side of the fault, from far above the ground to below the thrust. Whoever draws them cuts them off there. */
export function* foldedBeds(L: Layout, right: boolean, xs: number[]): Generator<Bed> {
  const { W } = L, k = markSize(L);
  const wave = (t: number) => Math.asin(0.95 * Math.sin(t)) / 1.25;   // a sine with a sharper crest
  const fold = (x: number, y: number) => {
    const amp = smooth(0.12, 0.5, x / W) + 0.16;
    const big = 112 * k * wave(x / (78 * k) * 0.42 + y / (520 * k) + 0.6);
    const small = 27 * k * wave(x / (27 * k) * 0.5 + y / (190 * k)) * smooth(0.3, 0.6, x / W);
    return (big + small) * amp - (x - W * 0.4) * 0.2 + (right ? 58 * k : 0) + fbm(x / 70, y / 200, 96, 3) * 13 * k;
  };
  // the fold depends on the depth it ends up at, so the depth is found by iterating
  const depth = (s: number, x: number) => { let y = s; for (let i = 0; i < 6; i++) y = s + fold(x, y); return y; };

  let s = L.vh * -0.25, roof = xs.map(x => depth(s, x));
  for (let i = 0; s < L.beds[0] + 420 * k; i++) {
    const thick = (15 + 44 * hash(i, 1, 97) ** 1.4) * k, floor = xs.map(x => depth(s + thick, x));
    yield { i, thick, color: mix(FOLDED[i % FOLDED.length], hex('#8c8f92'), 0.06 + 0.1 * hash(i, 2, 97)), roof, floor };
    roof = floor; s += thick;
  }
}
