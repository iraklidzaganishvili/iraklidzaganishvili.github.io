/**
 * The floor of the last chamber: the bank where the camp stands, the lake in front of it, and the shore on our side.
 * These are plain functions of the Layout because two sides need the same line: the worker digs the cave along it,
 * and the page puts the tent on it and lets the water end at it.
 */
import type { Layout } from './geom';
import { clamp, hash, noise, smooth } from './noise';

/** Where things stand on the bank. x in page px; `k` is the size of people and gear, `tentK` that of the tent. */
export interface Places { k: number; tentK: number; stove: number; left: number; right: number; tent: number; helmet: number }

export function places({ W, phone, rope }: Layout): Places {
  if (phone) { // closer together, and the tent larger beside the people: the picture is upright here
    const s = clamp(W / 390, 0.82, 1.6), stove = W - 232 * s;
    return { k: 0.68 * s, tentK: 0.78 * s, stove, left: stove - 32 * s, right: stove + 32 * s, tent: W - 98 * s, helmet: rope.x + 42 * s };
  }
  // the caver on the rope has one size at every width, so the people here stay near it
  const s = clamp(W / 1440, 0.68, 1.8), k = clamp(1.12 * s, 0.94, 1.38), stove = W - 572 * s;
  return { k, tentK: 1.06 * Math.min(s, 1.55), stove, left: stove - 52 * k, right: stove + 53 * k, tent: W - 336 * s, helmet: rope.x + 146 * s };
}

/** y of the ground on the bank: a ledge under the rope, low in the middle where the water nearly reaches over, higher at the camp. */
export function bank(L: Layout): (x: number) => number {
  const p = places(L), s = p.tentK, rx = L.rope.x;
  const landing = (L.phone ? 11 : 26) * s, low = (L.phone ? 19 : 17) * s, rise = (L.phone ? 13 : 25) * s;
  return x => {
    const left = 1 - smooth(rx + (L.phone ? 44 : 176) * s, rx + (L.phone ? 74 : 262) * s, x);
    const camp = smooth(p.left - 120 * s, p.left - 34 * s, x);
    // flat where something stands, rough in between
    const rough = 1 - 0.75 * Math.max(left, camp);
    return L.water - low - landing * left - rise * camp + (noise(x / (46 * s), 2.2, 211) * 5 + noise(x / (11 * s), 7.7, 212) * 1.8) * rough * s;
  };
}

/** y where the lake ends in front: low boulders at the sides, open in the middle where the words of the foot begin. */
export function nearShore(L: Layout): (x: number) => number {
  const { W, phone } = L, s = phone ? 0.6 : clamp(W / 1440, 0.7, 1.6);
  const boulders = [[0.02, 120, 34], [0.13, 70, 13], [0.7, 90, 9], [0.87, 150, 22], [1, 130, 46]];
  return x => {
    let up = 0;
    for (const [at, half, high] of boulders) {
      const t = (x - at * W) / (half * s);
      if (Math.abs(t) < 1) up += high * s * (1 - t * t) ** 1.5;
    }
    return L.chamber[1] - 40 - up + (noise(x / (64 * s), 4.1, 221) * 8 + noise(x / (15 * s), 1.4, 222) * 3) * s;
  };
}

/** Stalagmites on the bank, in groups, only where nobody stands. The rock is painted with them, and the lake mirrors them. */
export interface Cone { x: number; y: number; len: number; w: number }
export function cones(L: Layout): Cone[] {
  const p = places(L), s = p.tentK, ground = bank(L), out: Cone[] = [];
  if (L.phone) return out;
  for (const [from, to] of [[-10, L.rope.x - 112 * s], [p.helmet + 88 * s, p.left - 96 * s]])
    for (let x = from, i = 0; x < to; x += (13 + 17 * hash(i, 1, 241)) * s, i++) {
      const group = clamp(noise((x - from) / (74 * s) + 0.6, 5.5, 243) * 1.5 + 0.3), len = (8 + 108 * group * hash(i, 2, 241) ** 0.9) * s;
      if (hash(i, 3, 241) < 0.25 + group) out.push({ x, y: ground(x) + 3, len, w: (5 + len * 0.15) * (0.8 + 0.4 * hash(i, 4, 241)) });
    }
  return out;
}
