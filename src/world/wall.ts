/** The wall at the right of the rope, for the caver's feet: only the worker knows where the rock is. */
import type { World } from './world';

export const WALL_STEP = 12;                     // px between two measurements
const FAR = 160;                                 // he cannot reach further than this, so it need not be exact

/** How far the rock is from the rope, every WALL_STEP px from the mouth of the shaft to the end of the rope. */
export function wallBeside({ L, hollow, mouth }: World): number[] {
  const out: number[] = [];
  for (let y = mouth; y < L.rope.bottom; y += WALL_STEP) {
    let x = 0;
    while (x < FAR && hollow.at(L.rope.x + x, y) < 0) x += 2;
    out.push(x);
  }
  return out;
}
