/**
 * The light in the hall. An event runs as a spark from the button to the ceiling, the stalactites of the rules that look
 * at it glint, one whose rule fires glows from inside, and a drawn line leads from its tip to the name of the rule. The stones are drawn on a canvas over the painted ones, with
 * the same outline; the lines are SVG. Both scroll with the page and nothing is drawn while nothing changes.
 */
import { stage, type Drawn, type Frame, type Layout, type Light, type Rect } from '../stage';
import { clamp, noise, smooth } from '../world/noise';
import { outline, type SpikeShape } from '../world/spikes';
import { crack, createSparks, type Point } from './winstride-spark';
import type { Heat } from './winstride-words';

type Stone = Drawn['rules'][number];
/** A line ends at x,y (page px), beside the name of rule n. */
export interface Lead { n: number; heat: Heat; x: number; y: number }

/** From the thin edge of the stone to its core, then the light it throws on the rock around it. */
const GLOW: Record<Heat, { edge: string; body: string; core: string; halo: string; rock: [number, number, number]; reach: number }> = {
  hot: { edge: '#e2430f', body: '#ff8a35', core: '#fff0c4', halo: '255,96,30', rock: [1.6, 0.42, 0.1], reach: 140 },
  warm: { edge: '#c47c14', body: '#ffc04a', core: '#fff6d2', halo: '250,176,60', rock: [1.1, 0.62, 0.18], reach: 120 },
  pale: { edge: '#a89c80', body: '#efe3c4', core: '#fffdf4', halo: '232,222,196', rock: [0.6, 0.56, 0.44], reach: 100 },
};
const HOTTEST_FIRST: Heat[] = ['hot', 'warm', 'pale'];

const RISE = 380, FALL = 420, FLARE = 700, GLINT = 620;
/** How long an event takes along the ceiling to the furthest rule that looks at it, ms. */
const SPREAD = 230;
/** Room on the canvas around the stalactites for the halo, px. */
const MARGIN = 56;
const SVG = 'http://www.w3.org/2000/svg';

interface Glowing { heat: Heat; since: number; until?: number }

export function createLights(hall: HTMLElement) {
  const canvas = document.createElement('canvas'), c = canvas.getContext('2d')!;
  const lines = document.createElementNS(SVG, 'svg');
  canvas.className = 'rule-glow';
  lines.setAttribute('class', 'leads');
  for (const layer of [canvas, lines]) layer.setAttribute('aria-hidden', 'true');
  hall.prepend(canvas, lines);

  /** Shared by all lit stalactites: the shader takes eight lights on the whole page. */
  const lamps: Light[] = Array.from({ length: 4 }, () => stage.light({ x: 0, y: 0, r: 0, color: [0, 0, 0], shadow: false }));
  const sparks = createSparks(stage.light({ x: 0, y: 0, r: 0, color: [0, 0, 0], shadow: false }));
  const glowing = new Map<number, Glowing>(), glints = new Map<number, number>();
  let stones: Stone[] = [], hallBox: Rect, fringe: Rect, attacks: Rect, top = 0, leads: Lead[] = [], dirty = false;
  /** Where the last spark reached the ceiling, page px. */
  let door = 0;

  /* ---- the stones ---- */

  const strength = ({ since, until }: Glowing, now: number) =>
    stage.reduced ? (until === undefined ? 1 : 0)
      : smooth(0, RISE, now - since) * (until === undefined ? 1 : 1 - smooth(0, FALL, now - until));
  /** A short burst when it catches, on top of the steady glow. */
  const flare = ({ since }: Glowing, now: number) => (stage.reduced ? 0 : Math.max(0, 1 - (now - since) / FLARE) ** 2 * smooth(0, 90, now - since));

  function trace(from: [number, number][], to: [number, number][]) {
    c.beginPath();
    for (const [x, y] of from) c.lineTo(x, y);
    for (let i = to.length - 1; i >= 0; i--) c.lineTo(to[i][0], to[i][1]);
    c.closePath();
  }

  /** A soft oval that fades to nothing without an edge. */
  function haze(x: number, y: number, rx: number, ry: number, rgb: string, alpha: number) {
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    for (let i = 0; i <= 8; i++) g.addColorStop(i / 8, `rgba(${rgb},${(Math.min(1, alpha) * (1 - (i / 8) ** 2) ** 3).toFixed(4)})`);
    c.save();
    c.translate(x, y);
    c.scale(rx, ry);
    c.fillStyle = g;
    c.fillRect(-1, -1, 2, 2);
    c.restore();
  }

  /** How far the air around a stalactite glows, as a factor. */
  const airOf = ({ len }: Stone) => (stage.layout.phone ? 0.5 : 1) * (0.8 + len / 260);

  /** The neighbours of a lit stalactite step back into the dark, so it is clear which one it is. */
  function shade(s: Stone, amount: number) {
    const air = airOf(s);
    haze(s.x + s.lean * 0.6, s.y + s.len * 0.55, 46 * air, s.len * 0.62 + 14 * air, '14,9,8', 0.62 * amount);
  }

  function drawStone(stone: Stone, heat: Heat, amount: number, burst: number) {
    // on a phone a stalactite is three pixels wide: the light makes it a little stouter
    const phone = stage.layout.phone, s: SpikeShape = { ...stone, w: Math.max(stone.w * 1.1, phone ? 2.6 : 5.5) };
    const { edge, body, core, halo } = GLOW[heat], tip = s.y + s.len, { left, right } = outline(s);
    /** Light gathers where the stone is thin and dies out towards the roof. `from` and `full` run from root to tip. */
    const fade = (color: string, from: number, full: number, most = 'ff') => {
      const g = c.createLinearGradient(0, s.y + 8, 0, tip);
      g.addColorStop(from, color + '00');
      g.addColorStop(full, color + most);
      return g;
    };
    c.save();

    // the air around it glows, most of all at the tip
    const air = airOf(stone), tall = s.len * 0.62;
    c.globalCompositeOperation = 'lighter';
    haze(s.x + s.lean * 0.7, s.y + s.len * 0.68, 20 * air * (1 + burst * 0.5), tall, halo, 0.42 * amount * (1 + burst * 0.8));
    haze(s.x + s.lean, tip, 34 * air * (1 + burst), 34 * air * (1 + burst), halo, 0.5 * amount * (1 + burst * 0.6));
    c.globalCompositeOperation = 'source-over';

    c.globalAlpha = amount;
    trace(left, right);
    c.fillStyle = fade(edge, 0, 0.35);
    c.fill();
    for (const [size, color, from, full] of [[0.8, body, 0.04, 0.42], [0.52, core, 0.12, 0.7]] as const) {
      const inner = outline(s, size);
      trace(inner.left, inner.right);
      c.fillStyle = fade(color, from, full);
      c.fill();
    }

    // the ink stays on top of the light, so it is still a drawn stone
    c.strokeStyle = fade('#5a1c0c', 0, 0.3, '80');
    c.lineWidth = 0.8;
    c.beginPath();
    for (let i = 1; i < left.length - 1; i++) {
      c.moveTo(s.x + (right[i][0] - s.x) * 0.35, left[i][1] + 1.6);
      c.lineTo(right[i][0] - 0.3, left[i][1]);
    }
    if (!phone) c.stroke();
    c.beginPath();
    for (const [x, y] of left) c.lineTo(x, y);
    for (const [x, y] of [...right].reverse()) c.lineTo(x, y);
    c.strokeStyle = fade('#3a1208', 0.02, 0.3, 'cc');
    c.lineWidth = phone ? 0.7 : 1;
    c.stroke();

    // a bright drop hangs from the tip; the line to the name starts there
    c.fillStyle = core;
    c.beginPath();
    c.arc(s.x + s.lean, tip + 1, (phone ? 1.7 : 2.6) * (1 + burst * 0.6), 0, 7);
    c.fill();
    c.restore();
  }

  /** The spark's own light on the stone. `most` is lower when many glint at once, so the one that catches still stands out. */
  function drawGlint(s: Stone, age: number, most: number) {
    const at = age / GLINT, { left } = outline(s), n = left.length - 1;
    const root = Math.min(n - 1, Math.ceil(9 / (s.len / n)));   // the first few px are inside the rock
    const from = Math.max(root, Math.floor(clamp(at * 1.5 - 0.5) * n)), to = Math.ceil(clamp(at * 1.5) * n);
    c.strokeStyle = `rgba(255,232,186,${most * Math.sin(Math.PI * clamp(at))})`;
    c.lineWidth = stage.layout.phone ? 1.2 : 1.8;
    c.lineCap = 'round';
    c.beginPath();
    for (let i = from; i <= to; i++) c.lineTo(left[i][0] + s.w * 0.35 * (1 - i / n), left[i][1]);
    c.stroke();
  }

  /** Draws everything once and says whether something is still moving. */
  function draw(now: number): boolean {
    const scale = canvas.width / stage.layout.W;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, canvas.width, canvas.height);
    c.setTransform(scale, 0, 0, scale, 0, -top * scale);
    let moving = false;

    const most = glints.size > 6 ? 0.5 : 0.9;
    for (const [n, since] of glints) {
      const age = now - since;
      if (age > GLINT) glints.delete(n);
      else moving = true;
      if (age > 0 && age < GLINT && stones[n]) drawGlint(stones[n], age, most);
    }

    const shown: { stone: Stone; heat: Heat; light: number }[] = [];
    for (const [n, glow] of glowing) if (stones[n]) shade(stones[n], strength(glow, now));   // all of them before the first light
    // pale ones first, so a hot one next to them lies on top
    for (const [n, glow] of [...glowing].sort(([, a], [, b]) => HOTTEST_FIRST.indexOf(b.heat) - HOTTEST_FIRST.indexOf(a.heat))) {
      const amount = strength(glow, now), burst = flare(glow, now), stone = stones[n];
      if (glow.until !== undefined && amount <= 0) glowing.delete(n);
      if (now - glow.since < Math.max(RISE, FLARE) || (glow.until !== undefined && amount > 0)) moving = true;
      if (!stone || amount <= 0) continue;
      drawStone(stone, glow.heat, amount, burst);
      shown.unshift({ stone, heat: glow.heat, light: amount * (1 + burst * 1.1) });
    }

    const share = 1 / Math.sqrt(Math.max(1, Math.min(shown.length, lamps.length)));   // several together are not brighter than one
    lamps.forEach((lamp, i) => {
      const lit = shown[i];
      if (!lit) { lamp.r = 0; return; }
      const { rock, reach } = GLOW[lit.heat], { x, y, len, lean } = lit.stone, small = stage.layout.phone ? 0.5 : 1;
      lamp.x = x + lean;
      lamp.y = y + len + 14 * small;
      lamp.z = 60 * small;
      lamp.r = reach * small;
      lamp.color = rock.map((part) => part * lit.light * share) as Light['color'];
    });
    return sparks.draw(c, now) || moving;
  }

  /* ---- the way of a spark ---- */

  const nearest = (x: number) => stones.reduce((best, stone, n) => (Math.abs(stone.x - x) < Math.abs(stones[best].x - x) ? n : best), 0);

  /** Everything on a phone is drawn finer. */
  const thin = () => (stage.layout.phone ? 0.72 : 1);

  /** The edge of the ceiling at stalactite n, evened out over its neighbours: their roots sit in small steps. */
  function rim(n: number): Point {
    const near = stones.slice(Math.max(0, n - 3), n + 4);
    return [stones[n].x, near.reduce((sum, { y }) => sum + y, 0) / near.length + 9];
  }

  /** Out from under the button on the side where no other button is in the way, and straight to the ceiling. */
  function wayUp(button: Rect): Point[] {
    const phone = stage.layout.phone, aside = phone ? 7 : 15, y = button.y + button.h / 2, below = fringe.y > button.y;
    const atLeft = button.x - attacks.x < 2, atRight = attacks.x + attacks.w - button.x - button.w < 2;
    const lane = !below || atLeft ? attacks.x - aside : atRight ? attacks.x + attacks.w + aside : button.x + button.w / 2;
    const end: Point = [lane, rim(nearest(lane))[1]];
    const start: Point[] = !below || atLeft ? [[button.x + 2, y], [lane + 3, y - (below ? -5 : 5)]]
      : atRight ? [[button.x + button.w - 2, y], [lane - 3, y + 5]] : [[lane, button.y + button.h - 2]];
    return crack([...start, end], phone ? 6 : 9, phone ? 1.9 : 3.4);
  }

  /** Along the ceiling from where the spark came in, root by root, up to the last of these stalactites. */
  function wayAlong(rules: number[], step: 1 | -1): number[] {
    const from = nearest(door), last = step > 0 ? Math.max(...rules) : Math.min(...rules), way: number[] = [];
    for (let n = from; (last - n) * step >= 0; n += step) way.push(n);
    return way;
  }

  /* ---- the lines ---- */

  /** Down from the tip, along under the stalactites, down beside the text and in to the name, by hand. */
  function route({ n, x, y }: Lead, place: number, count: number): string {
    const s = stones[n], step = stage.layout.phone ? 4.2 : 7, r = stage.layout.phone ? 6 : 10;
    const x0 = s.x + s.lean, y0 = s.y + s.len + (stage.layout.phone ? 4 : 6) - hallBox.y;   // under the drop at the tip
    // the first name's line runs nearest to the text, so the lines beside it never cross
    const side = x - (stage.layout.phone ? 6 : 14) - place * step, along = x0 < side ? place : count - 1 - place;
    const band = fringe.y + fringe.h - hallBox.y + (stage.layout.phone ? 5 : 8) + along * step, end = y - hallBox.y;
    const corners: [number, number][] = [[x0, y0], [x0, Math.max(band, y0 + 2)], [side, Math.max(band, y0 + 2)], [side, end], [x, end]];
    const points: [number, number][] = [];
    corners.forEach(([cx, cy], i) => {
      const before = corners[i - 1], after = corners[i + 1];
      if (!before || !after) { points.push([cx, cy]); return; }
      const near = ([px, py]: [number, number]): [number, number] => {
        const far = Math.hypot(px - cx, py - cy) || 1, k = Math.min(r, far / 2) / far;
        return [cx + (px - cx) * k, cy + (py - cy) * k];
      };
      const [ax, ay] = near(before), [bx, by] = near(after);
      for (let t = 0; t <= 1; t += 0.25) {
        const u = 1 - t;
        points.push([u * u * ax + 2 * u * t * cx + t * t * bx, u * u * ay + 2 * u * t * cy + t * t * by]);
      }
    });
    // a hand does not draw straight: every few pixels it is a little off
    let path = '';
    points.forEach(([px, py], i) => {
      const [qx, qy] = points[i - 1] ?? [px, py], far = Math.hypot(px - qx, py - qy), parts = Math.max(1, Math.round(far / 16));
      for (let k = i ? 1 : 0; k <= (i ? parts : 0); k++) {
        const wx = qx + ((px - qx) * k) / parts, wy = qy + ((py - qy) * k) / parts;
        path += `${path ? 'L' : 'M'}${(wx + noise(wy / 23, n, 7) * 0.8).toFixed(1)} ${(wy + noise(wx / 23, n, 8) * 0.8).toFixed(1)}`;
      }
    });
    return path;
  }

  /** `fresh` are the rules whose line is drawn now; the others are simply there. */
  function drawLeads(fresh: ReadonlySet<number> = new Set()) {
    lines.replaceChildren(...leads.filter(({ n }) => stones[n]).map((lead, place, all) => {
      const g = document.createElementNS(SVG, 'g'), d = route(lead, place, all.length);
      g.setAttribute('class', lead.heat + (fresh.has(lead.n) && !stage.reduced ? ' fresh' : ''));
      for (let i = 0; i < 2; i++) {   // a dark line under the bright one, so it reads on lit rock too
        const path = document.createElementNS(SVG, 'path');
        path.setAttribute('d', d);
        path.setAttribute('pathLength', '1');
        g.append(path);
      }
      return g;
    }));
  }

  return {
    measure({ W, dpr }: Layout, hallNow: Rect, fringeNow: Rect, attacksNow: Rect) {
      hallBox = hallNow;
      fringe = fringeNow;
      attacks = attacksNow;
      top = Math.min(fringe.y, attacks.y) - MARGIN;
      const h = Math.max(fringe.y + fringe.h, attacks.y + attacks.h) + MARGIN - top;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.cssText = `top:${top - hallBox.y}px;width:${W}px;height:${h}px`;
      dirty = true;
    },
    drawn(rules: Stone[]) {
      stones = rules;
      dirty = true;
    },
    /** Exactly these rules glow; everything else goes out. */
    lit(rules: ReadonlyMap<number, Heat>) {
      const now = performance.now();
      for (const [n, glow] of glowing) if (!rules.has(n)) glow.until ??= now;
      for (const [n, heat] of rules) {
        const glow = glowing.get(n);
        if (!glow || glow.until !== undefined || glow.heat !== heat) glowing.set(n, { heat, since: now });
      }
      dirty = true;
      stage.wake();
    },
    /** A light runs down this stalactite. */
    glint(n: number) {
      if (stage.reduced || glowing.has(n)) return;
      glints.set(n, performance.now());
      dirty = true;
      stage.wake();
    },
    /** An event leaves this button for the ceiling and is there after `lasts` ms. */
    send(button: Rect, lasts: number, size: number) {
      if (stage.reduced || !stones.length) return;
      const way = wayUp(button);
      door = way[way.length - 1][0];
      sparks.climb(way, lasts, size * thin(), performance.now());
      dirty = true;
      stage.wake();
    },
    /** It runs on along the ceiling, and the rules that look at it glint as it passes. */
    examine(rules: number[], size: number) {
      if (stage.reduced || !stones.length || !rules.length) return;
      const now = performance.now(), looking = new Set(rules);
      for (const step of [1, -1] as const) {
        const roots = wayAlong(rules, step);
        if (roots.length < 2) continue;
        const passed = sparks.spread(roots.map(rim), SPREAD, size * thin(), now);
        roots.forEach((n, i) => { if (looking.has(n) && !glowing.has(n)) glints.set(n, now + passed[i]); });
      }
      dirty = true;
      stage.wake();
    },
    /** Everything at once now: no spark is on its way any more. */
    hush() { sparks.stop(); },
    /** Lines to these names. Lines that are already there stay, new ones are drawn from the tip. */
    lead(now: Lead[], hallNow: Rect) {
      const had = new Set(leads.map(({ n }) => n));
      hallBox = hallNow;
      leads = now;
      drawLeads(new Set(now.map(({ n }) => n).filter((n) => !had.has(n))));
    },
    frame(f: Frame): boolean {
      if (!dirty || !stones.length || !stage.seen(f, hallBox)) return false;
      dirty = draw(performance.now());
      return dirty;
    },
  };
}
export type Lights = ReturnType<typeof createLights>;
