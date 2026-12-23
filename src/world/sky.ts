/** The sky, and the real mountains behind the cut. */
import { css } from './noise';
import { HAZE, SKY0, SKY1 } from './palette';
import { paintLand } from './land';
import type { Item } from './pen';
import type { World } from './world';

export function sky(w: World): Item[] {
  const { L, V } = w, land = paintLand(L, w.dem, V, w.surf);
  return [{ y0: -10, y1: land.h, draw: c => {
    const g = c.createLinearGradient(0, 0, 0, L.vh * 0.95);
    g.addColorStop(0, css(SKY0)); g.addColorStop(0.75, css(SKY1)); g.addColorStop(1, css(HAZE));
    c.fillStyle = g; c.fillRect(0, 0, L.W, land.h);
    c.drawImage(land.canvas, 0, 0, L.W, land.h);
  } }];
}
