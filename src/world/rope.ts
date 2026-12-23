/**
 * The rope, as far as it never moves: from the tree at the top down to where the Secure stage starts. Below that the
 * visitor can cut it, so src/parts/shaft-line.ts draws it live. Also painted here: the lines from the rope to the
 * headings, and the rope of the 3 to 4 weeks, hung up to be counted where there is room (weeks.ts), otherwise coiled up under the red end.
 */
import { css, hash, mix, smooth } from './noise';
import { cord, ROPE, ropeWidth } from './cord';
import { INK, UMBER } from './palette';
import { TAU, type Ctx, type Item } from './pen';
import { ropeTree } from './trees';
import { weeksRope } from './weeks';
import type { World } from './world';

const HEMP = ['#c39a62', '#ad8450', '#d0ab75', '#b98f58'], CHALK = '#f3eadb', RED_LINE = '#ee6a4e';

declare module './geom' {
  interface Layout { byHand?: number }   // shaft: how long the rope of the 3 to 4 weeks would be, px
}

export function rope(w: World): Item {
  const { L } = w, { phone, marks } = L, x = L.rope.x, tree = ropeTree(w), top = w.mouth - (phone ? 8 : 12);
  const end = marks[marks.length - 1], byHand = [L.weeks ? weeksRope(w, L.weeks) : coilOf(w, end + (phone ? 12 : 16))];
  return { y0: w.mouth - 120, y1: Math.max(...byHand.map(it => it.y1)), draw: c => {
    c.lineCap = 'round';
    cord(c, () => { c.beginPath(); c.moveTo(tree.x, tree.y); c.lineTo(x, top); c.lineTo(x, marks[2]); c.stroke(); }, ropeWidth(phone), ROPE);
    for (const y of [marks[0], marks[2]]) anchor(w, c, y);
    L.leads.forEach((lead, i) => drawLead(w, c, lead, i, i === L.leads.length - 1));
    for (const it of byHand) if (touches(c, it.y0, it.y1)) it.draw(c);
  } };
}

/** whether the piece of the page being painted reaches into this strip */
function touches(c: Ctx, y0: number, y1: number): boolean {
  const { d: scale, f } = c.getTransform(), from = -f / scale;
  return from < y1 && from + c.canvas.height / scale > y0;
}

/** A bolt in the left wall and the short piece of rope that hangs from it. */
function anchor({ L, hollow }: World, c: Ctx, y: number) {
  const rx = L.rope.x, k = L.phone ? 0.6 : 1;
  let x = rx;
  while (hollow.at(x, y) < -2 && rx - x < 260) x -= 3;
  if (x < 4) return;
  c.beginPath(); c.moveTo(x + 2, y - 10 * k); c.quadraticCurveTo((x + rx) / 2, y + 9 * k, rx, y);
  c.strokeStyle = css(UMBER, 0.9); c.lineWidth = 3.4; c.stroke();
  c.strokeStyle = ROPE.sheath; c.lineWidth = 1.7; c.stroke();
  c.beginPath(); c.arc(x + 1, y - 10 * k, 3.6 * k + 1, 0, TAU);
  c.fillStyle = '#c8ced0'; c.fill(); c.strokeStyle = css(UMBER); c.lineWidth = 1; c.stroke();
}

/** From a mark on the rope to its heading. Chalk on the dark of the shaft, on the rock whatever can be read there. */
function drawLead({ L, hollow }: World, c: Ctx, { y, ty }: { y: number; ty: number }, i: number, red: boolean) {
  const { phone, col } = L, from = L.rope.x + (phone ? 6 : 10), to = col - (phone ? 4 : 12), level = Math.abs(ty - y) < 3;
  // on a phone the lines run down side by side in the margin, the longest one farthest from the text
  const bend = to - (phone ? 2 + Math.max(0, i - 1) * 2.6 : 16);
  let wall = from;
  while (hollow.at(wall, y) < 0 && wall < bend) wall += 2;
  const night = smooth(L.dark[0], L.dark[1], y) > 0.5, rock = red ? RED_LINE : css(mix(INK, [243, 234, 219], night ? 1 : 0), night ? 1 : 0.75);
  c.lineWidth = phone ? 1.2 : 1.5; c.lineJoin = 'round';
  c.strokeStyle = red ? RED_LINE : CHALK; c.beginPath(); c.moveTo(from, y); c.lineTo(wall, y); c.stroke();
  c.strokeStyle = rock; c.beginPath(); c.moveTo(wall, y);
  if (!level) { c.lineTo(Math.max(wall, bend - (phone ? 6 : 56)), y); c.lineTo(bend, phone ? y + 6 : ty); if (phone) c.lineTo(bend, ty); }
  c.lineTo(to, level ? y : ty); c.stroke();
}

/**
 * The rope of the work by hand, at the scale of the run beside it. It would hang tens of screens below the page, so it
 * is coiled over a hook, and it is all there: loops are added until their length adds up.
 */
function coilOf({ L, hollow }: World, y: number): Item {
  const { phone, byHand = 0 } = L, k = phone ? 0.5 : 1, drop = phone ? 320 : 262, rim = phone ? -1 : -5;
  // as wide as the shaft lets it hang
  let left = L.rope.x, right = L.rope.x;
  while (hollow.at(left, y + drop * 0.6) < rim && L.rope.x - left < 60 * k) left -= 2;
  while (hollow.at(right, y + drop * 0.6) < rim && right - L.rope.x < 60 * k) right += 2;
  const x = (left + right) / 2, half = (right - left) / 2, neck = y + 34 * k;
  const loops: { w: number; h: number; lean: number; color: string }[] = [];
  for (let i = 0, length = 0; length < byHand; i++) {
    const w = half * (0.3 + 0.66 * Math.sqrt(hash(i, 1, 231))), h = drop * (0.74 + 0.26 * hash(i, 2, 232)) - w * 0.4;
    loops.push({ w, h, lean: (hash(i, 3, 233) - 0.5) * half * 0.34, color: HEMP[Math.floor(hash(i, 4, 234) * 4)] });
    length += 2 * h + Math.PI * w * 0.5;
  }
  // the widest hang at the back
  loops.sort((a, b) => b.w - a.w);
  return { y0: y - 16, y1: y + drop + 60, draw: c => {
    c.lineCap = 'round';
    for (const { w, h, lean, color } of loops) {
      const b = neck + h, cx = x + lean;
      const strand = () => {
        c.beginPath(); c.moveTo(x - w * 0.22, neck - 6 * k);
        c.bezierCurveTo(x - w * 0.8, neck + 26 * k, cx - w, neck + h * 0.3, cx - w, b - w * 0.5);
        c.bezierCurveTo(cx - w, b + w * 0.36, cx + w, b + w * 0.36, cx + w, b - w * 0.5);
        c.bezierCurveTo(cx + w, neck + h * 0.3, x + w * 0.8, neck + 26 * k, x + w * 0.22, neck - 6 * k); c.stroke();
      };
      if (!phone) { cord(c, strand, 2.1, { edge: css(UMBER, 0.85), sheath: color, fleck: css(UMBER, 0.42) }); continue; }
      // too small for a weave
      c.strokeStyle = css(UMBER, 0.8); c.lineWidth = 2.7; strand();
      c.strokeStyle = color; c.lineWidth = 1.5; strand();
    }
    // the hook, and the end of the rope wound round the neck
    c.strokeStyle = css(UMBER); c.lineWidth = 6 * k; c.beginPath(); c.moveTo(x, neck - 8 * k); c.lineTo(x, y); c.stroke();
    c.strokeStyle = '#aeb6b8'; c.lineWidth = 3.4 * k; c.beginPath(); c.moveTo(x, neck - 8 * k); c.lineTo(x, y); c.stroke();
    c.beginPath(); c.arc(x, y - 1, 5 * k, 0, TAU); c.fillStyle = '#c8ced0'; c.fill(); c.lineWidth = 1.2; c.strokeStyle = css(UMBER); c.stroke();
    for (let i = 0; i < 6; i++) {
      const yy = neck - (9 - i * 4.4) * k, r = half * (0.3 + 0.02 * i);
      cord(c, () => { c.beginPath(); c.moveTo(x - r, yy + 2 * k); c.quadraticCurveTo(x, yy + 5 * k, x + r, yy - 1 * k); c.stroke(); }, phone ? 1.8 : 3, { edge: css(UMBER, 0.9), sheath: HEMP[i % 4], fleck: css(UMBER, 0.42) });
    }
  } };
}
