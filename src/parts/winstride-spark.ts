/**
 * The attack as something you can see. A spark leaves the pressed button, climbs a crack in the rock to the ceiling and runs
 * on along it, past the stalactites that look at the event. What it has passed glows for a moment and cools down, and where
 * it starts and where it hits the ceiling, chips fly off and fall. winstride-lights gives it the canvas and the way.
 */
import type { Light } from '../stage';
import { clamp, hash, noise } from '../world/noise';

export type Point = [x: number, y: number];

/** How long the rock behind the spark stays warm, ms. */
const COOLING = 130, GRAVITY = 760;

/** `passed[i]` is when the spark reaches point i, in ms from the start. */
interface Run { way: Point[]; passed: number[]; since: number; lasts: number; size: number }
interface Chip { x: number; y: number; vx: number; vy: number; since: number; lasts: number; size: number }

/** Dark red when it is nearly cold, over orange, to the white of a welding spark. */
const HEAT: [at: number, color: [number, number, number]][] = [[0, [96, 26, 12]], [0.3, [214, 96, 34]], [0.62, [255, 184, 88]], [1, [255, 246, 218]]];
function warmth(heat: number, alpha: number): string {
  const i = Math.max(1, HEAT.findIndex(([at]) => at >= heat)), [[a, from], [b, to]] = [HEAT[i - 1], HEAT[i]], k = clamp((heat - a) / (b - a));
  return `rgba(${from.map((v, j) => Math.round(v + (to[j] - v) * k)).join()},${alpha.toFixed(3)})`;
}

/** A crack is never straight: the way between these corners, broken into short uneven pieces. */
export function crack(corners: Point[], step: number, rough: number): Point[] {
  const way: Point[] = [corners[0]];
  for (let i = 1; i < corners.length; i++) {
    const [ax, ay] = corners[i - 1], [bx, by] = corners[i], far = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.round(far / step));
    for (let k = 1; k <= n; k++) {
      const x = ax + ((bx - ax) * k) / n, y = ay + ((by - ay) * k) / n, off = k === n ? 0 : (noise(x / 31, y / 31, 91) + (hash(x | 0, y | 0, 92) - 0.5) * 0.9) * rough;
      way.push([x - ((by - ay) / (far || 1)) * off, y + ((bx - ax) / (far || 1)) * off]);
    }
  }
  return way;
}

export function createSparks(torch: Light) {
  let runs: Run[] = [], chips: Chip[] = [];

  /** `pace` above 1 speeds up on the way, below 1 slows down. */
  function run(way: Point[], lasts: number, size: number, pace: number, since: number) {
    let far = 0;
    const lengths = way.map(([x, y], i) => (i ? far += Math.hypot(x - way[i - 1][0], y - way[i - 1][1]) : 0));
    runs.push({ way, passed: lengths.map((length) => (length / (far || 1)) ** (1 / pace) * lasts), since, lasts, size });
  }

  function burst([x, y]: Point, count: number, size: number, up: number, since: number) {
    for (let i = 0; i < count; i++) {
      const at = since + i, turn = (hash(at | 0, i, 93) - 0.5) * 2.6, speed = 50 + 130 * hash(at | 0, i, 94);
      chips.push({ x, y, vx: Math.sin(turn) * speed, vy: -Math.cos(turn) * speed * up, since, lasts: 260 + 260 * hash(at | 0, i, 95), size });
    }
  }

  /** Where the head of a run is now. */
  function head({ way, passed, since }: Run, now: number): Point {
    const i = passed.findIndex((ms) => ms > now - since);
    if (i < 0) return way[way.length - 1];
    if (!i) return way[0];
    const k = (now - since - passed[i - 1]) / (passed[i] - passed[i - 1]);
    return [way[i - 1][0] + (way[i][0] - way[i - 1][0]) * k, way[i - 1][1] + (way[i][1] - way[i - 1][1]) * k];
  }

  function drawRun(c: CanvasRenderingContext2D, one: Run, now: number, glow: number) {
    const { way, passed, since, size } = one, tip = head(one, now);
    const warm: { from: Point; to: Point; heat: number }[] = [];
    for (let i = 1; i < way.length && passed[i - 1] <= now - since; i++) {
      const heat = Math.exp(-Math.max(0, now - since - passed[i]) / COOLING);
      if (heat > 0.03) warm.push({ from: way[i - 1], to: passed[i] > now - since ? tip : way[i], heat });
    }
    const stroke = (width: (heat: number) => number, style: (heat: number) => string) => {
      for (const { from, to, heat } of warm) {
        c.strokeStyle = style(heat);
        c.lineWidth = width(heat) * size;
        c.beginPath();
        c.moveTo(...from);
        c.lineTo(...to);
        c.stroke();
      }
    };
    stroke(() => 3.6, (heat) => `rgba(22,13,9,${(0.7 * Math.min(1, heat * 2)).toFixed(3)})`);   // the open crack
    stroke((heat) => 4 + 9 * heat, (heat) => warmth(heat * 0.55, heat * 0.16));                    // light that spills out of it
    stroke((heat) => 0.7 + 1.9 * heat, (heat) => warmth(heat, Math.min(1, heat * 1.6)));           // the ember in it
    if (glow < 0.04) return;
    const reach = 26 * size, light = c.createRadialGradient(...tip, 0, ...tip, reach);
    for (const [at, alpha] of [[0, 0.85], [0.1, 0.5], [0.3, 0.17], [0.6, 0.045], [1, 0]]) light.addColorStop(at, `rgba(255,206,128,${alpha * glow})`);
    c.globalCompositeOperation = 'lighter';
    c.fillStyle = light;
    c.fillRect(tip[0] - reach, tip[1] - reach, reach * 2, reach * 2);
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = `rgba(255,250,232,${glow})`;
    c.beginPath();
    c.arc(...tip, 2.1 * size, 0, 7);
    c.fill();
  }

  return {
    /** From the button up to the ceiling. */
    climb(way: Point[], lasts: number, size: number, now: number) {
      run(way, lasts, size, 1.2, now);
      burst(way[0], Math.round(7 * size), size, 0.7, now);
      burst(way[way.length - 1], Math.round(9 * size), size, 0.25, now + lasts);
    },
    /** Along the ceiling. Says when it passes each point of the way, in ms from now. */
    spread(way: Point[], lasts: number, size: number, now: number): number[] {
      run(way, lasts, size, 0.72, now);
      return runs[runs.length - 1].passed;
    },
    stop() { runs = []; chips = []; torch.r = 0; },
    /** Draws what is there and says whether anything still moves. */
    draw(c: CanvasRenderingContext2D, now: number): boolean {
      runs = runs.filter(({ since, lasts }) => now - since < lasts + COOLING * 4);
      chips = chips.filter(({ since, lasts }) => now - since < lasts);
      torch.r = 0;
      c.lineCap = 'round';
      for (const one of runs) {
        const glow = Math.exp(-Math.max(0, now - one.since - one.lasts) / 70);
        drawRun(c, one, now, glow);
        // the newest spark carries the light that falls on the rock around it
        const [x, y] = head(one, now), flicker = glow * one.size * (0.85 + 0.15 * Math.sin(now / 17));
        Object.assign(torch, { x, y, z: 30, r: glow > 0.05 ? 210 * Math.min(1, one.size + 0.2) : 0, color: [3.3 * flicker, 1.95 * flicker, 0.7 * flicker] });
      }
      for (const { x, y, vx, vy, since, lasts, size } of chips) {
        const t = (now - since) / 1000, heat = 1 - (now - since) / lasts;
        if (t < 0) continue;
        const at: Point = [x + vx * t, y + vy * t + (GRAVITY * t * t) / 2], speed = vy + GRAVITY * t;
        c.strokeStyle = warmth(heat, Math.min(1, heat * 1.5));
        c.lineWidth = (0.6 + 0.9 * heat) * size;
        c.beginPath();
        c.moveTo(...at);
        c.lineTo(at[0] - vx * 0.016, at[1] - speed * 0.016);
        c.stroke();
      }
      return runs.length > 0 || chips.length > 0;
    },
  };
}
