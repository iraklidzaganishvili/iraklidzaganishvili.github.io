/**
 * Where daylight ends. It fails over a few hundred px and follows the beds of the limestone instead of a level line, and
 * it goes round the text: words written in ink keep their light, words written in chalk have the dark they need.
 */
import { clamp, fbm, smooth } from './noise';
import type { Layout } from './geom';

/** The lowest y that still gets daylight somewhere, and the highest that has lost some. */
export const duskRange = ({ dark: [start, end], phone }: Layout): [number, number] => phone ? [start - 40, end + 60] : [start - 230, end + 330];

/** Daylight on the cut rock: 1 is all of it, 0 none. */
export function dusk(L: Layout): (x: number, y: number) => number {
  const { W, phone, dark: [start, end] } = L, k = phone ? 0.62 : clamp(W / 1440, 0.8, 1.25), middle = (start + end) / 2;
  // it starts under the last words in ink and is over at the first ones in chalk; beside the text it goes deeper
  const from = start - (phone ? 10 : 150), to = (x: number) => end + (phone ? 10 : 130 * smooth(L.col + 480, L.col + 1000, x)), beside = phone ? 60 : 170;
  const words = L.calm.filter(r => r.dim && r.y < end + 400 && r.y + r.h > from - 200).map(r => ({ ...r, ink: r.y + r.h / 2 < middle }));
  return (x, y) => {
    // the same waves as the beds in limestone.ts
    const bed = (Math.sin(x / (W * 0.3) + y / 700) * 26 + fbm(x / 210, y / 260, 121, 3) * 34) * k - (x - W / 2) * 0.03;
    let day = 1 - smooth(from, to(x), y - bed * 1.3);
    for (const r of words) {
      // twice as wide as high, so that what is kept free looks like a bed and not like a box round the words
      const near = 1 - smooth(4, beside, Math.hypot(Math.max(r.x - x, 0, x - r.x - r.w) * 0.5, Math.max(r.y - y, 0, y - r.y - r.h) * 1.25));
      day = r.ink ? Math.max(day, near * 0.86) : Math.min(day, 1 - near);
    }
    return day;
  };
}

/**
 * How much of the dusk is in the painted rock already. The lamp's canvas starts at L.dark[0], so above that line the paint
 * has to get darker by itself; src/lamp.ts takes the same amount out again before it puts its own light on.
 */
export const inPaint = (day: number, y: number, start: number) => {
  const own = smooth(start + 150, start + 260, y);
  return Math.max(day, 0.5) * (1 - own) + own;
};
