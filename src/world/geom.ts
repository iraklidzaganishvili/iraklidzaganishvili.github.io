/**
 * The shape of the mountain above ground, and the Layout everything else is drawn from.
 * The page measures its own text first (each part writes its own fields of the Layout); the world is built around it.
 */
import { clamp, fbm, lerp, smooth } from './noise';

export interface Rect { x: number; y: number; w: number; h: number }

/** A place the drawing keeps quiet. `dim`: it holds text, so the lamp stays low on it too. `reach`: how far that fades out, in px. */
export interface Calm extends Rect { dim: boolean; reach?: number }

export type Mineral = 'iron' | 'green' | 'slate' | 'ochre';

/** All numbers are CSS px in page coordinates. The comment says which part writes the field. */
export interface Layout {
  W: number; H: number; vh: number; dpr: number; phone: boolean;   // stage
  calm: Calm[];                       // stage, from [data-calm] and [data-room]
  col: number;                        // stage: left edge of the text column
  rope: { x: number; bottom: number };          // stage, camp
  sky: number;                        // summit: bottom of the words in the sky
  beds: number[];                     // layers: boundaries between the project layers, the last is the top of the limestone
  marks: number[];                    // shaft: y on the rope where each stage of the build starts, then the end of the review
  leads: { y: number; ty: number }[]; // shaft: lines from a mark on the rope to the heading that belongs to it
  dark: [number, number];             // shaft: daylight starts to fail, daylight is gone
  hall: [number, number];             // winstride: roof and floor of the hall
  fringe: { x0: number; x1: number; y: number; h: number; groups: string[][] };  // winstride: severities of the rules, group by group
  minerals: { from: number; to: number; kind: Mineral }[];   // any part: the colour of the rock around it
  chamber: [number, number]; water: number;                  // camp
  rows: number[]; stalagmite: { x: number; r: number };      // camp: one y per line of the timeline, and one more
  camp: { x: number; y: number; w: number };                 // camp: the island
}

/** Real heights on a grid: u runs along the cut, v goes into the picture, both in metres. */
export interface Dem { u0: number; v0: number; du: number; dv: number; nu: number; nv: number; q: number; h: Float32Array }

/** The file holds differences between neighbours, zigzag coded, low bytes first and then all high bytes. */
export function decodeDem(meta: Omit<Dem, 'h'>, bytes: Uint8Array): Dem {
  const n = meta.nu * meta.nv, h = new Float32Array(n);
  let i = 0;
  for (let row = 0; row < meta.nv; row++) {
    let steps = 0;
    for (let k = 0; k < meta.nu; k++, i++) {
      const z = bytes[i] | (bytes[n + i] << 8);
      steps += (z >> 1) ^ -(z & 1);
      h[i] = steps * meta.q;
    }
  }
  return { ...meta, h };
}

export function heightAt(d: Dem, u: number, v: number): number {
  const a = clamp((u - d.u0) / d.du, 0, d.nu - 1.001), b = clamp((v - d.v0) / d.dv, 0, d.nv - 1.001);
  const i = a | 0, j = b | 0, s = a - i, t = b - j, k = j * d.nu + i, h = d.h;
  return lerp(lerp(h[k], h[k + 1], s), lerp(h[k + d.nu], h[k + d.nu + 1], s), t);
}

/** How the land is projected on the page. */
export interface View { u0: number; u1: number; v0: number; v1: number; tilt: number; hTop: number; yTop: number; sy: number; W: number }

export function makeView(L: Layout, d: Dem): View {
  const { phone, W } = L;
  const v0 = -1500, u0 = phone ? 6400 : 1100 - 3700 * smooth(1010, 830, W), u1 = phone ? 14600 : 16900;
  // the highest point of the ridge stands clear of the words, the shaft opens just above the first layer
  const yTop = phone ? L.sky + 74 : L.vh * 0.245;
  const yEnd = phone ? L.beds[0] - 96 : Math.min(L.vh * 1.3, L.beds[0] - 70);
  let hTop = 0;
  for (let u = u0; u < u1; u += 50) hTop = Math.max(hTop, heightAt(d, u, v0));
  const hEnd = heightAt(d, u0 + (u1 - u0) * L.rope.x / W, v0);
  return { u0, u1, v0, v1: phone ? 3200 : 5200, tilt: 0.006, hTop, yTop, sy: (yEnd - yTop) / (hTop - hEnd), W };
}
export const vx = (V: View, u: number) => (u - V.u0) / (V.u1 - V.u0) * V.W;
export const vy = (V: View, h: number, v: number) => V.yTop + (V.hTop - h) * V.sy - (v - V.v0) * V.tilt;

/** y of the ground along the cut, with the small roughness that a 75 m grid cannot hold. */
export function makeSurface(L: Layout, d: Dem, V: View): (x: number) => number {
  const pad = 40, n = Math.ceil(L.W) + 2 * pad + 1, ys = new Float32Array(n), k = L.phone ? 0.6 : 1;
  const uAt = (x: number) => lerp(V.u0, V.u1, x / L.W);
  const ground = (u: number) => vy(V, heightAt(d, u, V.v0), V.v0);
  const atRope = ground(uAt(L.rope.x));
  for (let i = 0; i < n; i++) {
    const x = i - pad, u = uAt(x), h = heightAt(d, u, V.v0);
    const high = smooth(1700, 2700, h);
    // low ground is smoothed, and flat where the rope goes down; high ground keeps its real outline
    let soft = 0;
    for (let q = -6; q <= 6; q++) soft += ground(u + q * (V.u1 - V.u0) * 0.017) / 13;
    const near = 1 - smooth(0, L.W * 0.11, Math.abs(x - L.rope.x));
    const low = lerp(soft, atRope - (x - L.rope.x) * 0.1, near);
    const wild = smooth(L.phone ? 1900 : 1650, L.phone ? 2700 : 2250, h);
    const rough = fbm(x / 34, 3.3, 5, 4) * 15 + fbm(x / 9, 8.1, 6, 2) * 4;
    ys[i] = lerp(low, ground(u), wild) + rough * (0.22 + high) * k;
  }
  return x => {
    const a = clamp(x + pad, 0, n - 1.001), i = a | 0;
    return lerp(ys[i], ys[i + 1], a - i);
  };
}
