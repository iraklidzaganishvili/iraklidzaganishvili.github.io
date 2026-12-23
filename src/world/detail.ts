/**
 * The fine relief of the rock, too fine for the relief picture: a 512 px tile that repeats without a seam.
 * It is stored as slopes: R,G for the water-worn wall of the cave, B,A for the broken cut face.
 */
import { hash, lerp } from './noise';

const N = 512;

export function rockDetail(): Uint8Array {
  const wall = new Float32Array(N * N), face = new Float32Array(N * N);
  for (let y = 0, k = 0; y < N; y++) for (let x = 0; x < N; x++, k++) {
    const u = x / N, v = y / N, warp = gradient(u, v, 5, 5, 1) * 0.35;
    // flutes that run downwards, with three finer grains on them
    wall[k] = (1 - Math.abs(gradient(u, v, 13, 3, 2, warp * 2))) * 15 + gradient(u, v, 29, 9, 3, warp) * 5.5 + gradient(u, v, 60, 34, 4) * 2.1 + gradient(u, v, 120, 90, 5) * 0.8;
    // two sizes of cracks, ledges along the beds, and grain
    const cracks = Math.min(1, crack(u * 5 + warp * 1.6, v * 11 + warp, 5, 11, 6) / 0.1) * 1.5 + Math.min(1, crack(u * 13 + warp * 2, v * 30 + warp, 13, 30, 8) / 0.14) * 0.5;
    const step = v * 16 + gradient(u, v, 4, 6, 14) * 1.3, rise = step - Math.floor(step);
    face[k] = cracks + rise * rise * 3.2 * (0.5 + gradient(u, v, 6, 5, 15))
      + gradient(u, v, 6, 12, 10) * 7 + gradient(u, v, 18, 38, 11) * 2.4 + gradient(u, v, 60, 90, 12) * 1.2 + gradient(u, v, 170, 190, 13) * 0.6;
  }
  const at = (f: Float32Array, x: number, y: number) => f[((y + N) % N) * N + (x + N) % N];
  const byte = (slope: number) => Math.max(0, Math.min(255, 127.5 + slope * 64));
  const out = new Uint8Array(N * N * 4);
  for (let y = 0, k = 0; y < N; y++) for (let x = 0; x < N; x++) for (const f of [wall, face]) {
    out[k++] = byte(at(f, x + 1, y) - at(f, x - 1, y));
    out[k++] = byte(at(f, x, y + 1) - at(f, x, y - 1));
  }
  return out;
}

const wrap = (i: number, n: number) => ((i % n) + n) % n;

/** Gradient noise with nx by ny cells on the tile. `shift` pushes it sideways, in cells. */
function gradient(u: number, v: number, nx: number, ny: number, seed: number, shift = 0): number {
  const x = u * nx + shift, y = v * ny, X = Math.floor(x), Y = Math.floor(y), a = x - X, b = y - Y;
  const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const corner = (i: number, j: number) => {
    const angle = (hash(wrap(X + i, nx), wrap(Y + j, ny), seed) * 256 | 0) / 256 * 6.2832;
    return Math.cos(angle) * (a - i) + Math.sin(angle) * (b - j);
  };
  return lerp(lerp(corner(0, 0), corner(1, 0), ease(a)), lerp(corner(0, 1), corner(1, 1), ease(a)), ease(b)) * 1.5;
}

/** Distance to the crack between the two nearest of px by py scattered points. */
function crack(x: number, y: number, px: number, py: number, seed: number): number {
  const X = Math.floor(x), Y = Math.floor(y);
  let nearest = 9, second = 9;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = wrap(X + i, px), cy = wrap(Y + j, py), d = Math.hypot(X + i + hash(cx, cy, seed) - x, Y + j + hash(cx, cy, seed + 1) - y);
    if (d < nearest) { second = nearest; nearest = d; } else if (d < second) second = d;
  }
  return second - nearest;
}
