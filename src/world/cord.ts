/** How a rope looks. The worker paints the still part of it, src/parts/shaft-line.ts draws the part that can be cut. */
import { css } from './noise';
import { UMBER } from './palette';
import type { Ctx } from './pen';

type AnyCtx = Ctx | CanvasRenderingContext2D;
type Style = string | CanvasGradient;
export interface Yarn { edge: Style; sheath: Style; fleck: Style }

export const ROPE: Yarn = { edge: css(UMBER, 0.9), sheath: '#eef0ea', fleck: '#3f8fb0' };
/** the ten minutes in which a person is needed */
export const RED: Yarn = { edge: css(UMBER, 0.9), sheath: '#d2452c', fleck: '#ffd9c8' };

export const ropeWidth = (phone: boolean) => phone ? 2.2 : 3;
export const redWidth = (phone: boolean) => phone ? 3.6 : 5;

/** A rope is three strokes: a dark edge, the sheath, and a fleck woven into it. `from` keeps the fleck in place when a rope is drawn from its middle. */
export function cord(c: AnyCtx, stroke: () => void, width: number, yarn: Yarn, from = 0) {
  c.setLineDash([]);
  c.strokeStyle = yarn.edge; c.lineWidth = width + 2; stroke();
  c.strokeStyle = yarn.sheath; c.lineWidth = width; stroke();
  c.setLineDash([3, 6]); c.lineDashOffset = from;
  c.strokeStyle = yarn.fleck; c.lineWidth = width * 0.8; stroke();
  c.setLineDash([]); c.lineDashOffset = 0;
}
