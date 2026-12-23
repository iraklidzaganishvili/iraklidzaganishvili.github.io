/**
 * The stage: everything the parts of the page share. It measures the page, has the mountain painted around the text,
 * runs the one frame loop, and carries the lamp. A part is a file in src/parts/ that plugs in like this:
 *
 *   stage.add({
 *     measure(L) {},     // the text is laid out: read your boxes with stage.box(el), write your fields of the Layout
 *     drawn(d) {},       // the drawing is ready: d.rules (stalactites), d.trail (ground line), d.mouth, d.stretch
 *     frame(f) {},       // before each frame: f.now, f.dt, f.y (scroll), f.vh, f.lamp. Return true to get the next one too
 *   });
 *
 * stage.wake()           asks for a frame; the loop sleeps when no part returns true and nothing scrolls or moves
 * stage.light({...})     puts a light in the cave and returns it; change x, y, r, color at any time, then wake(). r 0 is off
 * stage.box(el)          where an element is on the page. Only in measure() or an event, never in frame(): it costs a layout
 * stage.quiet(until)     keeps the main thread free while a promise is pending: finished pieces of the drawing wait for it
 * stage.seen(f, box)     whether a box is in or near the window; do nothing in frame() when yours is not
 * stage.layout, stage.reduced, stage.world      the Layout, "the visitor wants no motion", the layer of the drawing
 *
 * A part adds its own elements or canvas inside its own section. Nothing here has to change for that.
 *
 * What the drawing keeps free, for any element in the page:
 *   data-calm            text stands here: no ink behind it, and the lamp stays low on that surface, fading out over a long
 *                        way (data-calm="170" sets how far, in px)
 *   data-room            a picture stands here: no ink and no stalactites behind it, but full light
 * To reserve room, give the element its real size in CSS. If a part changes the height of the page later, the stage
 * notices and has everything painted again, which takes about half a second: better to reserve the largest size.
 */
import demUrl from './data/dem.bin?url';
import { Lamp, type Light } from './lamp';
import type { Calm, Layout, Rect } from './world/geom';
import { css, hex } from './world/noise';
import { BEDS, HAZE, LIME, SKY0, SKY1 } from './world/palette';
import type { Drawn, FromWorker, ToWorker } from './world/worker';

export type { Drawn, Layout, Light, Rect };
export interface Frame { now: number; dt: number; y: number; vh: number; lamp: { x: number; y: number } }
export interface Part { measure?(L: Layout): void; drawn?(d: Drawn): void; frame?(f: Frame): boolean | void }

const TILE = 1000;                               // height of one painted piece, px
const NIGHT = hex('#2b221c');                    // the rock where no daylight comes
const world = document.querySelector<HTMLElement>('#world')!, still = matchMedia('(prefers-reduced-motion: reduce)');
const parts: Part[] = [], lights: Light[] = [];
let L: Layout;

export const stage = {
  world,
  add(part: Part) { parts.push(part); },
  wake,
  light(init: Omit<Light, 'z'> & { z?: number }): Light { const l: Light = { z: init.r * 0.3, ...init }; lights.push(l); return l; },
  box(el: Element): Rect { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top + scrollY, w: r.width, h: r.height }; },
  seen(f: Frame, b: Rect, margin = 200) { return b.y < f.y + f.vh + margin && b.y + b.h > f.y - margin; },
  quiet(until: Promise<unknown>) {
    const over = () => { if (hush === until) { hush = null; handOut(); } };
    hush = until;
    until.then(over, over);
  },
  get layout() { return L; },
  get reduced() { return still.matches; },
  start() {
    // the letters set the size of everything, but a font that never comes must not keep the mountain away: if it comes
    // after all, the page changes its size and is painted again
    const patience = new Promise(done => setTimeout(done, 1500));
    Promise.race([document.fonts?.ready, patience]).then(() => {
      rebuild();
      // anything that changes the size of the page: a new width, an opened list, a part that grew
      let timer = 0;
      new ResizeObserver(() => {
        const { width, height } = document.body.getBoundingClientRect();
        if (Math.abs(width - L.W) < 1 && Math.abs(Math.ceil(height) - L.H) < 2) return;
        clearTimeout(timer); timer = window.setTimeout(rebuild, 160);
      }).observe(document.body);
    });
  },
};

/* ---------------------------------------------------------------- 1. measure the text: the mountain is built around it */
const ruler = document.createElement('i');       // as wide as the CSS says the rope is from the left edge
ruler.style.cssText = 'position:absolute;visibility:hidden;width:var(--rope)';
world.append(ruler);

/** Text on the dark rock: it brightens when the lamp comes near. */
let words: { el: HTMLElement; box: Rect; step: number }[] = [];
const BRIGHT = Array.from({ length: 9 }, (_, i) => `color-mix(in srgb, #ddd0bb, #fff8ea ${i * 12.5}%)`);

function measure(): Layout {
  const W = document.documentElement.clientWidth, H = Math.ceil(document.body.getBoundingClientRect().height), phone = W <= 760;
  const quiet = [...document.querySelectorAll<HTMLElement>('[data-calm], [data-room]')].map(el => ({ el, box: stage.box(el) })).filter(({ box }) => box.w && box.h);
  const layout: Layout = {
    W, H, phone, vh: Math.max(document.querySelector<HTMLElement>('#summit')!.offsetHeight, 600),
    dpr: Math.min(devicePixelRatio || 1, 2, Math.sqrt(34e6 / (W * H))),   // sharp, but never more than 34 million pixels
    calm: quiet.map(({ el, box }): Calm => ({ ...box, dim: 'calm' in el.dataset, ...(+el.dataset.calm! ? { reach: +el.dataset.calm! } : {}) })),
    col: stage.box(document.querySelector('#imagebuilder .intro')!).x,
    rope: { x: Math.round(ruler.getBoundingClientRect().width), bottom: H },
    sky: 0, beds: [], marks: [], leads: [], dark: [H, H], hall: [0, 0], fringe: { x0: 0, x1: W, y: 0, h: 0, groups: [] },
    minerals: [], chamber: [H, H], water: 0, rows: [], stalagmite: { x: 0, r: 0 }, camp: { x: 0, y: 0, w: 0 },
  };
  for (const p of parts) p.measure?.(layout);
  const night = (layout.dark[0] + layout.dark[1]) / 2;
  for (const w of words) w.el.style.color = '';
  words = quiet.filter(({ el, box }) => 'calm' in el.dataset && box.y > night).map(({ el, box }) => ({ el, box, step: -1 }));
  return layout;
}

/* ---------------------------------------------------------------- 2. have it painted off the main thread */
let build = 0, worker: Worker | null = null;
let lamp: Lamp | null = null, wantLamp = 'WebGL2RenderingContext' in window;
const canvases = new Map<number, HTMLCanvasElement>();

function rebuild() {
  L = measure();
  world.style.height = L.H + 'px';
  world.style.background = undercoat(L);
  build++;
  const count = Math.ceil(L.H / TILE), middle = (scrollY + innerHeight / 2) / TILE - 0.5;
  for (const [i, c] of canvases) if (i >= count) { c.remove(); canvases.delete(i); }
  lamp?.keepTiles(count);
  const order = Array.from({ length: count }, (_, i) => i).sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle));
  if (!worker) {
    worker = new Worker(new URL('./world/worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = receive;
    worker.onerror = e => { e.preventDefault(); unpainted('the painter did not start'); };
  }
  worker.postMessage({ id: build, layout: L, tile: TILE, order, lamp: wantLamp, demUrl: new URL(demUrl, location.href).href } satisfies ToWorker);
}

/** The layers as plain colour, each where its text is. It shows until a piece is painted, and stays if none can be. */
function undercoat({ sky, beds: [app, hiker, robots, lime], dark: [dusk, night] }: Layout): string {
  const [appRock, hikerRock, robotRock] = BEDS, soft = 26;      // px; the text of a layer starts further in than that
  const stops: [Parameters<typeof css>[0], number][] = [
    [SKY0, 0], [SKY1, sky], [HAZE, (sky + app) / 2], [appRock, app - soft], [appRock, hiker - soft], [hikerRock, hiker + soft], [hikerRock, robots - soft],
    [robotRock, robots + soft], [robotRock, lime - soft], [LIME, lime + soft], [LIME, dusk], [NIGHT, night],
  ];
  return `linear-gradient(${stops.map(([color, y]) => `${css(color)} ${Math.round(y)}px`).join()})`;
}

/** Without the painter: half a mountain would leave text on the wrong colour, so what there is of it goes. */
function unpainted(why: string) {
  document.documentElement.dataset.undrawn = why;
  for (const c of canvases.values()) c.remove();
  canvases.clear();
  lamp?.canvas.remove();
  lamp = null;
}

/** Making the lamp and loading a dark piece each take the main thread for a moment. A part that needs it for itself, for an
    animation of its own, asks for quiet: then all but the first screen waits here, and comes one piece per frame after it. */
let hush: Promise<unknown> | null = null;
const held: FromWorker[] = [];

function receive({ data: m }: MessageEvent<FromWorker>) {
  const now = m.type === 'drawn' || m.type === 'failed' || (m.type === 'tile' && m.index === 0);
  if (now || !(hush || held.length)) take(m); else held.push(m);
}
function handOut() {
  while (held.length && held[0].id !== build) take(held.shift()!);
  if (hush || !held.length) return;
  take(held.shift()!);
  requestAnimationFrame(handOut);
}

function take(m: FromWorker) {
  if (m.id !== build) { if ('bmp' in m) m.bmp.close(); return; }      // the window has changed since
  switch (m.type) {
    case 'drawn': for (const p of parts) p.drawn?.(m.drawn); break;
    case 'detail': lamp?.setDetail(m.data); break;
    case 'relief':
      lightUp();
      if (m.id === build) lamp?.setRelief(m.y0, m.y1, m.bmp);
      m.bmp.close();
      break;
    case 'tile': place(m.index, m.y, m.h, m.bmp); break;
    case 'done': document.documentElement.dataset.drawn = String(Math.round(m.ms)); break;
    case 'failed': held.length = 0; unpainted(m.why); break;
  }
  wake();
}

/** The lamp is made when the first dark piece arrives, so compiling the shader never holds the text back. */
function lightUp() {
  if (lamp || !wantLamp) return;
  const without = () => { lamp = null; wantLamp = false; rebuild(); };
  lamp = Lamp.create(wake);
  if (!lamp) return without();
  world.insertBefore(lamp.canvas, world.querySelector(':scope > svg, :scope > div'));
  lamp.canvas.addEventListener('webglcontextlost', without);
}

/** A piece in daylight is a plain canvas; one in the dark is a texture; the one where daylight fails is both. */
function place(index: number, y: number, h: number, bmp: ImageBitmap) {
  const dark = !!lamp && y + h > L.dark[0], light = !dark || y < L.dark[0] + 130;
  if (dark) lamp!.setTile(index, y, h, bmp);
  let c = canvases.get(index);
  if (!light) { bmp.close(); c?.remove(); canvases.delete(index); return; }
  if (!c) { c = document.createElement('canvas'); c.className = 'tile'; world.prepend(c); canvases.set(index, c); }
  c.width = bmp.width; c.height = bmp.height;
  c.style.cssText = `top:${y}px;width:${L.W}px;height:${h}px`;
  c.getContext('bitmaprenderer')!.transferFromImageBitmap(bmp);
  requestAnimationFrame(() => c.classList.add('in'));
}

/* ---------------------------------------------------------------- 3. the frame loop */
let raf = 0, last = 0, lastY = scrollY;
let pointer: { x: number; y: number } | null = null;   // in the window
const hand = { x: 0, y: 0, r: 0, z: 0 };               // the lamp, on the page
const headlamp: Light = { ...hand, color: [2.4, 1.98, 1.44] };

function wake() { if (!raf && !document.hidden) raf = requestAnimationFrame(frame); }

/** Everything is read first and written after, and nothing here asks the browser for a layout. */
function frame(now: number) {
  raf = 0;
  if (!L) return;
  const y = scrollY, vh = innerHeight, dt = Math.min(48, now - last || 16) / 1000;
  let busy = moveLamp(y, vh, dt);
  const f: Frame = { now, dt, y, vh, lamp: hand };
  for (const p of parts) if (p.frame?.(f)) busy = true;

  if (lamp?.ready) {
    const night = y + vh > L.dark[0] && y < L.H;
    if (lamp.canvas.hidden === night) lamp.canvas.hidden = !night;
    if (night) {
      // taller than the window, because the browser may scroll a little ahead of this frame
      const h = Math.min(Math.ceil(vh * 1.3), L.H), top = Math.round(Math.min(L.H - h, Math.max(y - vh * 0.15, 0)));
      Object.assign(headlamp, hand);
      lamp.render(L, top, h, Math.min(L.dpr, 1.5) * quality, [headlamp, ...lights], still.matches ? 0 : now / 1000);
      brighten(y, vh);
      watch(now - last, busy);
    }
  }
  last = now;
  if (busy) wake();
}

function moveLamp(y: number, vh: number, dt: number): boolean {
  const first = !hand.r;
  hand.r = L.phone ? 330 : 640; hand.z = L.phone ? 96 : 190;
  // without a pointer it hangs where there is no text on a desktop, in the upper middle on a phone
  const x = pointer?.x ?? L.W * (L.phone ? 0.62 : 0.74), to = (pointer?.y ?? vh * 0.42) + y;
  const k = first || still.matches ? 1 : 1 - Math.exp(-dt * 13);
  hand.y += y - lastY;                           // it scrolls with the window and lags only behind the hand
  lastY = y;
  hand.x += (x - hand.x) * k; hand.y += (to - hand.y) * k;
  return Math.hypot(x - hand.x, to - hand.y) > 0.5;
}

function brighten(y: number, vh: number) {
  for (const w of words) {
    const b = w.box;
    if (b.y > y + vh || b.y + b.h < y) continue;
    const dx = Math.max(b.x - hand.x, 0, hand.x - b.x - b.w), dy = Math.max(b.y - hand.y, 0, hand.y - b.y - b.h);
    const step = Math.round(Math.max(0, 1 - Math.hypot(dx, dy) / (hand.r * 0.6)) * 8);
    if (step !== w.step) { w.step = step; w.el.style.color = BRIGHT[step]; }
  }
}

/** If this machine cannot keep up, light fewer pixels: nobody sees it in the dark, everybody feels a slow scroll. */
let quality = 1, slow = 0, counted = 0;
function watch(ms: number, busy: boolean) {
  if (!busy || ms > 200) return;
  counted++;
  if (ms > 21) slow++;
  if (counted < 40) return;
  if (slow > 14 && quality > 0.5) quality -= 0.25;
  counted = slow = 0;
}

/* ---------------------------------------------------------------- 4. what moves the lamp */
const point = (x: number, y: number) => { pointer = { x, y }; wake(); };
addEventListener('scroll', wake, { passive: true });
document.addEventListener('visibilitychange', wake);
addEventListener('pointermove', e => point(e.clientX, e.clientY), { passive: true });
addEventListener('pointerdown', e => point(e.clientX, e.clientY), { passive: true });
addEventListener('touchmove', e => point(e.touches[0].clientX, e.touches[0].clientY), { passive: true });
// with the keyboard, the lamp goes to what has the focus
addEventListener('focusin', e => {
  const el = e.target as HTMLElement;
  if (!el.matches(':focus-visible')) return;
  const r = el.getBoundingClientRect();
  point(r.left + r.width / 2, r.top + r.height / 2);
});
// tilting a phone swings the lamp, where the browser gives the angle without asking
let level: { beta: number; gamma: number } | null = null;
addEventListener('deviceorientation', e => {
  if (e.beta === null || e.gamma === null || !L?.phone || still.matches) return;
  if (!level || scrollY + innerHeight < L.dark[0]) { level = { beta: e.beta, gamma: e.gamma }; return; }
  const x = L.W * 0.62 + (e.gamma - level.gamma) * 9, y = innerHeight * 0.42 + (e.beta - level.beta) * 12;
  point(Math.max(0, Math.min(L.W, x)), Math.max(40, Math.min(innerHeight - 40, y)));
});
