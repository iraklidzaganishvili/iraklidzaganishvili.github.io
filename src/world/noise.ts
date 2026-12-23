/** Small deterministic noise kit. Everything in the drawing is seeded, so tiles always meet. */
export const hash = (x: number, y = 0, s = 0): number => {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
};
export function noise(x: number, y: number, s = 0): number {
  const X = Math.floor(x), Y = Math.floor(y), a = x - X, b = y - Y, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b);
  const p = hash(X, Y, s), q = hash(X + 1, Y, s), r = hash(X, Y + 1, s), t = hash(X + 1, Y + 1, s);
  return (p + (q - p) * u + (r - p) * v + (p - q - r + t) * u * v) * 2 - 1;
}
export function fbm(x: number, y: number, s = 0, oct = 4): number {
  let a = 0.5, r = 0; for (let i = 0; i < oct; i++) { r += a * noise(x, y, s + i); x = x * 2.03 + 11.7; y = y * 2.03 - 5.3; a *= 0.5; } return r;
}
export const clamp = (x: number, a = 0, b = 1) => x < a ? a : x > b ? b : x;
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export type RGB = [number, number, number];
export const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
export const mix = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const css = (c: RGB, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
