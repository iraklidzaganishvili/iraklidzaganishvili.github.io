/**
 * The 3 to 4 weeks that a release took by hand, as rope at the scale of the run beside it: tens of screens of it. In a
 * wide window there is room to hang it up in a gallery of the cave. One loop is one working day of 8 hours, and holds
 * exactly that much rope; five loops hang on a bar, so a bar is a week. The fourth week is only drawn as a dashed line.
 * Under it, for comparison, the ten minutes that are left. It is the rope of the coil in rope.ts, laid out so it can be counted.
 */
import { css, hash, mix } from './noise';
import { cord, RED, redWidth } from './cord';
import type { Layout } from './geom';
import { CALCITE, UMBER } from './palette';
import { TAU, type Ctx, type Item } from './pen';
import type { World } from './world';

const DAYS = 5, WEEKS = 4, SURE = 3;             // days in a week; "3 to 4 weeks"
const BY_HAND = 3.5 * DAYS;                      // days in L.byHand
const YARNS = ['#f0d29c', '#e6c184', '#f3d9aa'];

interface Bar { x0: number; x1: number; y: number; loops: [left: number, right: number][] }
export interface Weeks {
  x0: number; x1: number; top: number; bottom: number;   // of the rope
  day: number;                        // length of one loop, px
  bars: Bar[];
  red: { x: number; y: number; length: number };         // the ten minutes, hanging from a bolt
  words: { x: number; y: number };                       // where the label of the weeks starts
  foot: number;                       // floor of the gallery
}

declare module './geom' {
  interface Layout { weeks?: Weeks }  // shaft-weeks: only where the window is wide enough
}

/** Works out where everything hangs, or nothing if there is no room beside the text. */
export function hangWeeks(L: Layout): Weeks | undefined {
  const from = L.col + 560, room = L.W - 30 - from, wall = 28;
  if (L.phone || !L.byHand || room < 300) return;
  const wide = Math.min(room - 2 * wall, 600), x0 = from + wall + (room - 2 * wall - wide) * 0.4;
  const day = L.byHand / BY_HAND, pitch = wide / (WEEKS * DAYS + (WEEKS - 1) * 1.5), [review, end] = L.marks.slice(-2);
  // the loops end beside the heading of the review, so that the two lengths are seen together
  const bottom = L.leads[L.leads.length - 1].ty + 6, top = bottom - day / 2 + pitch * 0.5;
  const bars = Array.from({ length: WEEKS }, (_, week): Bar => {
    const x = x0 + week * (DAYS + 1.5) * pitch, y = top + (hash(week, 1, 251) - 0.5) * 22;
    return { x0: x - 3, x1: x + DAYS * pitch - pitch * 0.3, y, loops: Array.from({ length: DAYS }, (_, i) => {
      const left = x + i * pitch + (hash(i, week, 252) - 0.3) * pitch * 0.1;
      return [left, left + pitch * (0.52 + 0.12 * hash(i, week, 253))];
    }) };
  });
  const stacked = wide < 320;                    // no room for the two labels side by side
  return {
    x0, x1: x0 + wide, top, bottom, day, bars, foot: bottom + (stacked ? 124 : 92),
    words: { x: x0, y: bottom + 20 },
    red: { x: stacked ? x0 + 5 : x0 + wide - 101, y: bottom + (stacked ? 62 : 24), length: end - review },
  };
}

/** The straight part of a loop: what is left of a day after the turn at the bottom and the piece over the bar. */
const straight = ([left, right]: [number, number], pitch: number, day: number) => (day - Math.PI * (right - left) / 2 - (pitch - (right - left))) / 2;

/** One week as a single line, from the first strand over the bar to the last. */
function week(c: Ctx, { y, loops }: Bar, day: number) {
  const pitch = (loops[DAYS - 1][0] - loops[0][0]) / (DAYS - 1);
  c.beginPath();
  c.moveTo(loops[0][0], y);
  loops.forEach((loop, i) => {
    const [left, right] = loop, foot = y + straight(loop, pitch, day), r = (right - left) / 2, over = loops[i + 1];
    // rope is never quite straight; where it turns it wants to be round
    const lean = (hash(i, y | 0, 254) - 0.5) * 5;
    c.bezierCurveTo(left + lean, y + day * 0.15, left - lean, foot - day * 0.12, left, foot);
    c.arc(left + r, foot, r, Math.PI, 0, true);
    c.bezierCurveTo(right - lean, foot - day * 0.12, right + lean, y + day * 0.15, right, y);
    if (over) c.quadraticCurveTo((right + over[0]) / 2, y - 6, over[0], y);
  });
}

/** The strands stand out from the back wall, so the lamp throws their shadow on it. */
export function weeksHeight(c: Ctx, { bars, day, red }: Weeks) {
  c.lineWidth = 3.4; c.lineCap = 'round';
  c.beginPath(); c.moveTo(red.x, red.y); c.lineTo(red.x, red.y + red.length); c.stroke();
  for (const bar of bars.slice(0, SURE)) { week(c, bar, day); c.stroke(); }
}

export function weeksRope({ hollow, voids }: World, weeks: Weeks): Item {
  const { bars, day, red, x0, x1, top, foot } = weeks;
  return { y0: top - 90, y1: foot + 20, draw: c => {
    // the wall behind is a dark one, so that the rope stands out from it
    const wall = c.createLinearGradient(0, top - 80, 0, foot + 20);
    for (const [at, a] of [[0, 0], [0.1, 0.5], [0.9, 0.5], [1, 0]]) wall.addColorStop(at, css([26, 20, 20], a));
    c.save(); c.clip(voids); c.fillStyle = wall; c.fillRect(x0 - 70, top - 80, x1 - x0 + 140, foot - top + 100); c.restore();
    c.lineCap = 'round'; c.lineJoin = 'round';
    bars.forEach((bar, i) => {
      // the bar hangs from two bolts in the roof
      c.strokeStyle = css(UMBER, 0.9); c.lineWidth = 2.6; c.beginPath();
      for (const x of [bar.x0 + 3, bar.x1 - 3]) {
        let roof = bar.y;
        while (hollow.at(x, roof) < 1 && bar.y - roof < 120) roof -= 2;
        c.moveTo(x, bar.y); c.lineTo(x, roof);
      }
      c.stroke(); c.strokeStyle = '#aeb6b8'; c.lineWidth = 1.2; c.stroke();
      if (i < SURE) cord(c, () => { week(c, bar, day); c.stroke(); }, 2.3, { edge: css(UMBER, 0.9), sheath: YARNS[i], fleck: css(UMBER, 0.4) });
      else {
        week(c, bar, day);
        c.setLineDash([7, 6]); c.strokeStyle = css(CALCITE, 0.62); c.lineWidth = 1.3; c.stroke(); c.setLineDash([]);
      }
      c.beginPath(); c.moveTo(bar.x0 - 3, bar.y); c.lineTo(bar.x1 + 3, bar.y);
      c.strokeStyle = css(UMBER, 0.95); c.lineWidth = 6; c.stroke();
      c.strokeStyle = css(mix(CALCITE, [150, 168, 176], 0.7)); c.lineWidth = 3.4; c.stroke();
    });
    c.beginPath(); c.moveTo(red.x, red.y); c.lineTo(red.x, red.y + red.length);
    cord(c, () => c.stroke(), redWidth(false), { ...RED, sheath: '#f4553a' });
    c.beginPath(); c.arc(red.x, red.y - 2, 4.4, 0, TAU);
    c.fillStyle = '#c8ced0'; c.fill(); c.strokeStyle = css(UMBER); c.lineWidth = 1.2; c.stroke();
  } };
}
