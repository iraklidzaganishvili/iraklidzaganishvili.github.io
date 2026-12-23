/**
 * The part of the rope that can be cut, from the Secure stage down to the camp, with the gear on it. It is a narrow
 * canvas over the lit rock that moves with the page. The lamp's shader never sees it, so `Shade` works out here how much
 * light reaches the rope at each depth, by the same rule as src/lamp.ts.
 */
import { stage, type Frame, type Layout, type Light } from '../stage';
import { cord, RED, redWidth, ROPE, ropeWidth, type Yarn } from '../world/cord';
import { clamp, css, hex, smooth, type RGB } from '../world/noise';
import type { Chain, Point } from './shaft-chain';

const TAU = Math.PI * 2;
const BRASS = hex('#e0ab4c'), BRASS_LIGHT = hex('#ffe3a3'), STEEL = hex('#cfd6d8'), STEEL_LIGHT = hex('#ffffff'), INK: RGB = [20, 14, 11];
const TAPE = hex('#58a3b8'), GUILTY = hex('#e2543a'), CHALK = hex('#fff3dc');

/** Where everything hangs, in page px. Worked out once per layout. */
export interface Rig {
  x: number; top: number; bottom: number; phone: boolean;
  anchors: number[];                  // where the lower stages start: the rope is tied to the rock there
  red: [number, number];
  spots: number[];                    // where the four go onto the rope, top to bottom
  sling: { x: number; y: number };    // the bolt their sling hangs from
  safe: number[];                     // the settings that may go on at once
  walls: [number, number];            // how far a falling rope can swing
  width: number;                      // of the canvas: up to where the text starts
}

/** One of the four: 0 waits open on the sling, 1 is closed round the rope. */
export interface Carabiner { on: number; guilty: boolean }

/** What there is to see right now. shaft-interlock.ts changes it, this file only draws it. */
export interface Scene {
  cut: number | null;                 // where the rope ends
  stub: Chain | null; hangs: number;  // the piece left under the caver, and the y it hangs from
  fallen: Chain | null; from: number; // the piece below the cut, and which y of the whole rope its first point is
  untied: number[];                   // per anchor: 0 tied to the rope, 1 hanging from its bolt
  four: Carabiner[];
  burst: number;                      // the moment of the cut, 1 to 0
  knots: number[];                    // at which spots the rope was mended
  shown: number;                      // the rope is let down again: how far it has come
  depth: number;                      // how far the build has come: safe settings above it are on
}

export class Line {
  private holder = document.createElement('div');
  private canvas = document.createElement('canvas');
  private c = this.canvas.getContext('2d')!;
  private last = '';
  rig!: Rig;

  constructor(private helmet: Light) {
    this.holder.className = 'line';
    this.holder.append(this.canvas);
    stage.world.append(this.holder);
  }

  /** `changed` when the scene moved; otherwise it is only painted again for a new scroll position or a moved lamp. */
  draw(f: Frame, scene: Scene, changed: boolean) {
    const { rig, canvas, c } = this, L = stage.layout;
    const seen = f.y + f.vh > rig.top - 40 && f.y < rig.bottom + 40;
    if (this.holder.hidden === seen) this.holder.hidden = !seen;
    if (!seen) { this.last = ''; return; }
    // taller than the window, because the browser may scroll a little ahead of this frame
    const top = Math.round(f.y - f.vh * 0.15), height = Math.ceil(f.vh * 1.3), width = Math.ceil(rig.width), scale = Math.min(devicePixelRatio || 1, 2);
    const state = [top, f.lamp.x | 0, f.lamp.y | 0, this.helmet.y | 0, this.helmet.color[0].toFixed(2), width, height].join();
    if (!changed && state === this.last) return;
    this.last = state;
    if (canvas.width !== Math.round(width * scale) || canvas.height !== Math.round(height * scale)) {
      canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale);
      canvas.style.width = width + 'px'; canvas.style.height = height + 'px';
    }
    canvas.style.transform = `translate3d(0,${top}px,0)`;
    c.setTransform(scale, 0, 0, scale, 0, -top * scale);
    c.clearRect(0, top, width, height);
    c.lineCap = 'round'; c.lineJoin = 'round';
    const shade = new Shade(L, f, this.helmet, rig), view: [number, number] = [top - 20, top + height + 20];
    this.bolts(shade, scene, view);
    this.sling(shade, scene, view);
    this.ropes(shade, scene, view);
    this.gear(shade, scene, view);
  }

  /** where the rope is that was at `y` when it hung straight */
  at(scene: Scene, y: number): Point & { turn: number } {
    const { cut, stub, hangs, fallen, from } = scene;
    if (fallen && y >= from && y !== cut) return along(fallen, (y - from) / fallen.gap);
    if (stub && cut !== null && y > hangs) return along(stub, (y - hangs) / stub.gap);
    return { x: this.rig.x, y, turn: 0 };
  }

  private ropes(shade: Shade, s: Scene, view: [number, number]) {
    const { c, rig } = this, { x, phone } = rig, width = ropeWidth(phone), end = Math.min(rig.bottom, s.shown);
    const yarn = shade.yarn(ROPE, view), red = shade.yarn(RED, view);
    const straight = (y0: number, y1: number, w: number, dye: Yarn) => {
      const a = Math.max(y0, view[0]), b = Math.min(y1, view[1]);
      if (b > a) cord(c, () => { c.beginPath(); c.moveTo(x, a); c.lineTo(x, b); c.stroke(); }, w, dye, a - rig.top);
    };
    straight(rig.top, s.stub ? s.hangs : s.fallen ? s.from : end, width, yarn);
    if (s.cut === null && !s.fallen) straight(rig.red[0], Math.min(rig.red[1], end), redWidth(phone), red);
    if (s.stub) { cord(c, () => trace(c, s.stub!, 0, s.stub!.count - 1), width, yarn); frayed(c, s.stub, s.stub.count - 1, 1, shade, phone); }
    if (s.fallen) {
      const { fallen, from } = s, n = fallen.count - 1, index = (y: number) => Math.min(n, Math.max(0, (y - from) / fallen.gap));
      cord(c, () => {
        trace(c, fallen, 0, n, false);
        // what is below the points hangs straight and moves with the last of them
        if (rig.bottom > from + n * fallen.gap && fallen.y[n] < view[1]) c.lineTo(fallen.x[n], view[1]);
        c.stroke();
      }, width, yarn);
      if (index(rig.red[1]) > index(rig.red[0])) cord(c, () => trace(c, fallen, Math.round(index(rig.red[0])), Math.round(index(rig.red[1]))), redWidth(phone), red);
      if (s.cut !== null) frayed(c, fallen, 0, -1, shade, phone);
    }
    for (const y of s.knots.map(i => rig.spots[i])) if (y !== s.cut && y > view[0] && y < view[1] && y < end) this.knot(shade, this.at(s, y));
  }

  /** two overhand knots pulled together, with the ends sticking out */
  private knot(shade: Shade, p: Point) {
    const { c } = this, k = this.rig.phone ? 0.62 : 1;
    c.strokeStyle = shade.of(INK, p.y); c.lineWidth = 5 * k;
    const ends = () => { c.beginPath(); c.moveTo(p.x, p.y - 7 * k); c.lineTo(p.x + 8 * k, p.y - 13 * k); c.moveTo(p.x, p.y + 7 * k); c.lineTo(p.x - 8 * k, p.y + 13 * k); c.stroke(); };
    ends(); c.strokeStyle = shade.of(hex(ROPE.sheath as string), p.y); c.lineWidth = 2.6 * k; ends();
    for (const dy of [-5.4, 5.4]) {
      c.beginPath(); c.ellipse(p.x, p.y + dy * k, 5.6 * k, 5 * k, 0, 0, TAU);
      c.fillStyle = shade.of(hex(ROPE.sheath as string), p.y); c.fill();
      c.strokeStyle = shade.of(INK, p.y); c.lineWidth = 1.5 * k; c.stroke();
      c.beginPath(); c.moveTo(p.x - 4 * k, p.y + (dy - 2) * k); c.lineTo(p.x + 4 * k, p.y + (dy + 2) * k); c.stroke();
    }
  }

  /** bolts in the back wall beside the rope, each with a short piece that ties the rope to it */
  private bolts(shade: Shade, s: Scene, view: [number, number]) {
    const { c, rig } = this, k = rig.phone ? 0.5 : 1, length = 34 * k;
    rig.anchors.forEach((y, i) => {
      if (y < view[0] || y > view[1] || y > s.shown) return;
      const free = s.untied[i], angle = free * Math.PI / 2, bx = rig.x - length, by = y - 8 * k, ex = bx + Math.cos(angle) * length, ey = by + 8 * k * (1 - free) + Math.sin(angle) * length;
      const sag = () => { c.beginPath(); c.moveTo(bx, by); c.quadraticCurveTo((bx + ex) / 2 - 3 * free * k, (by + ey) / 2 + 9 * k * (1 - Math.min(1, Math.abs(free))), ex, ey); c.stroke(); };
      c.strokeStyle = shade.of(INK, y); c.lineWidth = rig.phone ? 2.8 : 3.6; sag();
      c.strokeStyle = shade.of(hex('#eef0ea'), y); c.lineWidth = rig.phone ? 1.3 : 1.8; sag();
      this.bolt(shade, bx, by, k);
    });
  }

  private bolt(shade: Shade, x: number, y: number, k: number) {
    const { c } = this;
    c.beginPath(); c.arc(x, y, 3.8 * k + 1, 0, TAU);
    c.fillStyle = shade.of(STEEL, y); c.fill();
    c.strokeStyle = shade.of(INK, y); c.lineWidth = 1.2; c.stroke();
  }

  /** The sling of the four: knotted to the rope, hung over a bolt, with a loop for each. */
  private sling(shade: Shade, s: Scene, view: [number, number]) {
    const { c, rig } = this, { sling, spots, phone } = rig, k = phone ? 0.55 : 1, end = spots[3] + 14 * k, { x, y: tied } = this.at(s, sling.y - 4 * k);
    if (end < view[0] || sling.y - 40 > view[1]) return;
    const tape = shade.gradient(TAPE, view), dark = shade.gradient(INK, view);
    const path = () => {
      c.beginPath(); c.moveTo(x, tied);
      c.quadraticCurveTo((x + sling.x) / 2, tied + 22 * k, sling.x, sling.y);
      c.lineTo(sling.x, end); c.stroke();
    };
    c.strokeStyle = dark; c.lineWidth = 5.4 * k + 0.6; path();
    c.strokeStyle = tape; c.lineWidth = 3.2 * k; path();
    for (const y of spots) {
      const loop = () => { c.beginPath(); c.ellipse(sling.x + 1 * k, y - 15 * k, 4 * k, 6.5 * k, 0, 0, TAU); c.stroke(); };
      c.strokeStyle = shade.of(INK, y); c.lineWidth = 4.6 * k; loop();
      c.strokeStyle = shade.of(TAPE, y); c.lineWidth = 2.4 * k; loop();
    }
    // wound three times round the rope
    for (let i = -1; i <= 1; i++) {
      const wind = () => { c.beginPath(); c.moveTo(x - 4 * k, tied + (i * 4.6 + 1.4) * k); c.lineTo(x + 4 * k, tied + (i * 4.6 - 1.4) * k); c.stroke(); };
      c.strokeStyle = dark; c.lineWidth = 5.6 * k; wind();
      c.strokeStyle = tape; c.lineWidth = 3.2 * k; wind();
    }
    this.bolt(shade, sling.x, sling.y, k);
  }

  private gear(shade: Shade, s: Scene, view: [number, number]) {
    const { c, rig } = this, k = rig.phone ? 0.55 : 1;
    // small steel rings: they go on as the build passes, and hurt nobody
    for (const y of rig.safe) {
      const on = smooth(0, 16, s.depth - y);
      if (on <= 0 || y < view[0] || y > view[1] || (s.cut !== null && y > s.cut)) continue;
      const p = this.at(s, y);
      c.beginPath(); c.ellipse(p.x, p.y, (5.4 + 5 * (1 - on)) * k, (3.4 + 3 * (1 - on)) * k, p.turn - 0.25, 0, TAU);
      c.strokeStyle = shade.of(INK, p.y, on); c.lineWidth = 4 * k + 0.4; c.stroke();
      c.strokeStyle = shade.of(STEEL, p.y, on); c.lineWidth = 2 * k + 0.2; c.stroke();
    }
    s.four.forEach((one, i) => {
      const spot = rig.spots[i];
      if (s.cut !== null && !s.fallen && spot > s.cut) return;   // it fell with the rope
      const rope = this.at(s, spot), t = one.on * one.on * (3 - 2 * one.on);
      const x = rig.sling.x + (rope.x - rig.sling.x) * t, y = spot + (rope.y - spot) * t - Math.sin(Math.PI * t) * 16 * k;
      if (y > view[0] - 40 && y < view[1] + 40) this.carabiner(shade, x, y, k, (rope.turn - 0.32) * t, 1 - smooth(0.82, 1, one.on), one.guilty);
    });
    if (s.burst > 0 && s.cut !== null) {
      c.strokeStyle = css(CHALK, s.burst); c.lineWidth = 2.4 * k;
      c.beginPath();
      for (let i = 0; i < 9; i++) {
        const a = i / 9 * TAU + 0.3, near = (14 + 16 * (1 - s.burst)) * k, far = near + (i % 2 ? 9 : 17) * k * s.burst;
        c.moveTo(rig.x + Math.cos(a) * near, s.cut + Math.sin(a) * near); c.lineTo(rig.x + Math.cos(a) * far, s.cut + Math.sin(a) * far);
      }
      c.stroke();
    }
  }

  /** A pear of brass with a steel gate. `open` swings the gate inwards. */
  private carabiner(shade: Shade, x: number, y: number, k: number, turn: number, open: number, guilty: boolean) {
    const { c } = this;
    c.save(); c.translate(x, y); c.rotate(turn); c.scale(k, k);
    const body = () => {
      c.beginPath(); c.moveTo(9.5, -9);
      c.bezierCurveTo(9.5, -22.5, -10, -23, -10, -10); c.lineTo(-7.5, 11);
      c.bezierCurveTo(-6.5, 21.5, 8, 21.5, 8.5, 11); c.stroke();
    };
    c.strokeStyle = shade.of(INK, y); c.lineWidth = 7.2; body();
    c.strokeStyle = shade.of(BRASS, y); c.lineWidth = 4.4; body();
    c.strokeStyle = shade.of(BRASS_LIGHT, y); c.lineWidth = 1.2;
    c.beginPath(); c.moveTo(-10.6, -10); c.lineTo(-8.4, 9); c.moveTo(-5, -18.4); c.quadraticCurveTo(0, -20.6, 5, -17.6); c.stroke();
    c.translate(8.5, 11); c.rotate(-open * 0.62);
    const gate = (from: number, to: number) => { c.beginPath(); c.moveTo(0, from); c.lineTo(1 * (to / -20), to); c.stroke(); };
    c.strokeStyle = shade.of(INK, y); c.lineWidth = 5.6; gate(0, -19.5);
    c.strokeStyle = shade.of(STEEL, y); c.lineWidth = 3; gate(0, -19.5);
    c.strokeStyle = shade.of(INK, y); c.lineWidth = 6.8; gate(-5, -12);
    c.strokeStyle = shade.of(guilty ? GUILTY : STEEL_LIGHT, y); c.lineWidth = 4.4; gate(-5, -12);
    c.restore();
  }
}

function along(chain: Chain, at: number): Point & { turn: number } {
  const i = Math.min(chain.count - 2, Math.max(0, Math.floor(at))), t = at - i, { x, y } = chain;
  const dx = x[i + 1] - x[i], dy = y[i + 1] - y[i];
  return { x: x[i] + dx * t, y: y[i] + dy * t, turn: Math.atan2(-dx, dy) };
}

/** a smooth line through the points of a chain */
function trace(c: CanvasRenderingContext2D, { x, y }: Chain, from: number, to: number, stroke = true) {
  c.beginPath(); c.moveTo(x[from], y[from]);
  for (let i = from + 1; i < to; i++) c.quadraticCurveTo(x[i], y[i], (x[i] + x[i + 1]) / 2, (y[i] + y[i + 1]) / 2);
  c.lineTo(x[to], y[to]);
  if (stroke) c.stroke();
}

/** the cut end: the core of the rope spreads out of the sheath */
function frayed(c: CanvasRenderingContext2D, chain: Chain, i: number, way: 1 | -1, shade: Shade, phone: boolean) {
  const { turn } = along(chain, i), x = chain.x[i], y = chain.y[i];
  c.save(); c.translate(x, y); c.rotate(turn); c.scale(phone ? 0.6 : 1, way * (phone ? 0.6 : 1));
  for (const [color, width] of [[INK, 2.6], [CHALK, 1.3]] as const) {
    c.strokeStyle = shade.of(color, y); c.lineWidth = width;
    c.beginPath();
    for (const dx of [-5, -1.6, 1.8, 5.4]) { c.moveTo(0, -1); c.quadraticCurveTo(dx * 0.4, 4, dx, 8 + Math.abs(dx) * 0.3); }
    c.stroke();
  }
  c.restore();
}

/** How bright a thing on the rope is at a depth: the colour of the light there, 0 to 1 per channel, as a factor on the screen. */
class Shade {
  private lit = !!stage.world.querySelector(':scope > .lamp');
  constructor(private L: Layout, private f: Frame, private helmet: Light, private rig: Rig) {}

  of(color: RGB, y: number, alpha = 1): string {
    const l = this.light(y, (color[0] + color[1] + color[2]) / 765);
    return css([color[0] * l[0], color[1] * l[1], color[2] * l[2]], alpha);
  }

  gradient(color: RGB, [y0, y1]: [number, number]): CanvasGradient {
    const g = measureContext.createLinearGradient(0, y0, 0, y1), n = 36;
    for (let i = 0; i <= n; i++) g.addColorStop(i / n, this.of(color, y0 + (y1 - y0) * i / n));
    return g;
  }

  yarn(yarn: Yarn, view: [number, number]): Yarn {
    return { edge: this.gradient(INK, view), sheath: this.gradient(hex(yarn.sheath as string), view), fleck: this.gradient(hex(yarn.fleck as string), view) };
  }

  private light(y: number, pale: number): RGB {
    return this.lit ? this.lamps(y, pale) : this.painted(y);
  }

  /** see main() in src/lamp.ts; the rope hangs in front of the back wall, and the rock beside it throws its shadow */
  private lamps(y: number, pale: number): RGB {
    const { L, f, helmet, rig } = this, left = 1 + 4.6 * smooth(0.3, 0.75, pale), sum = [0.062 * left, 0.057 * left, 0.055 * left], deep = L.phone ? 12 : 20;
    const pit = y > rig.top && y < rig.anchors[0], hall = y > L.hall[0] && y < L.hall[1], side = hall ? Infinity : L.phone ? 18 : pit ? (L.col - rig.x) * 0.66 : 52, face = L.phone ? 60 : 101;
    const hand = { ...f.lamp, z: L.phone ? 96 : 190, r: L.phone ? 330 : 640, color: HAND };
    for (const lamp of [hand, helmet]) {
      const dx = lamp.x - rig.x, d = Math.hypot(dx, lamp.y - y);
      if (d >= lamp.r) continue;
      const fall = Math.pow(1 - d / lamp.r, 1.7) / (1 + d * d / (lamp.r * lamp.r) * 3), z = lamp.z - deep, facing = z / Math.hypot(d, z);
      const t = side / Math.max(1, Math.abs(dx)), open = t >= 1 ? 1 : 1 - smooth(-2, 6 + 40 * t, face - deep - z * t);
      for (let i = 0; i < 3; i++) sum[i] += lamp.color[i] * fall * open * (facing * 1.12 + 0.05);
    }
    return sum.map(v => Math.min(1, Math.pow(v / (1 + Math.max(v * 0.86 - 0.55, 0) * 0.8), 1 / 2.2))) as RGB;
  }

  /** without WebGL: the same lamps that night() in src/world/tile.ts paints along the rope */
  private painted(y: number): RGB {
    const { L } = this, every = 760, reach = L.phone ? 60 : 200, d = Math.abs(((y - L.dark[1] + every / 2) % every) - every / 2) / reach;
    const glow = clamp(1 - d / 0.4) * 0.8 + clamp(d < 0.4 ? d / 0.4 : (1 - d) / 0.6) * 0.36, base: RGB = [0.29, 0.24, 0.21];
    return base.map((b, i) => Math.min(1, b + glow * [0.93, 0.7, 0.45][i])) as RGB;
  }
}
const HAND = [2.4, 1.98, 1.44];
const measureContext = document.createElement('canvas').getContext('2d')!;   // only makes gradients
