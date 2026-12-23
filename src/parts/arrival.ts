/**
 * The arrival: for two seconds you watch the mountain being drawn.
 *
 *   1. a pen draws the ridge from left to right, then the fault down through it
 *   2. every bed is filled with one stroke of a broad brush, from the top down
 *   3. the painting shows through with all its ink
 *
 * The painting comes from the worker, and a slow phone needs seconds for it. The pen does not wait: the lines and flat
 * colours are worked out here, from the few heights under the ridge that come with the page (data/ridge.json) and from
 * the same functions the painter uses, so each colour lies exactly where the painting has it. If the painting is late,
 * the flat mountain stands there until it comes.
 *
 * It plays once, only at the top of the page, and lies behind the text. Scrolling ends it.
 */
import ridge from '../data/ridge.json';
import { stage, type Layout } from '../stage';
import { faultLine, foldedBeds, markSize, thrustLine } from '../world/folds';
import { makeSurface, makeView, type Dem } from '../world/geom';
import { clamp, css } from '../world/noise';
import { SKY0, SKY1, HAZE, INK } from '../world/palette';

const PEN = 760;                      // ms for the ridge
const BRUSH = [240, 680];             // ms after which the highest bed starts, and how much later the lowest
const STROKE = [320, 560];            // ms for the shortest and the longest bed

const cut: Dem = { ...ridge, h: Float32Array.from(ridge.h) };
const line = (pts: number[]) => 'M' + pts.map(n => Math.round(n * 10) / 10).join(' ');

let shown = '';                       // which mountain is being drawn: a new layout with the same one changes nothing
let end: (() => void) | null = null;

/** Draw the mountain of this layout. The promise is kept when the painting can be seen; null if there is nothing to draw. */
export function arrive(L: Layout): Promise<void> | null {
  const mountain = [L.W, L.vh, L.sky, L.beds[0], L.rope.x].join();
  if (shown) { if (shown !== mountain) end?.(); return null; }
  shown = mountain;
  if (stage.reduced || scrollY > innerHeight * 0.3) return null;

  const sheet = document.createElement('div');
  sheet.className = 'arrival';
  stage.world.append(sheet);
  stage.world.classList.add('arriving');
  return new Promise(done => {
    end = async () => {
      end = null;
      removeEventListener('scroll', scrolled);
      stage.world.classList.remove('arriving', 'outlined');
      sheet.classList.add('done');
      done();
      await settled(sheet);
      sheet.remove();
    };
    // from here on the painting may rise behind the ridge (see summit.css)
    const outlined = () => { if (end) stage.world.classList.add('outlined'); };
    // whoever scrolls does not wait for the brush, only for something to be behind it, and not even that out of sight
    const scrolled = () => {
      if (scrollY > L.vh) end?.();
      else if (scrollY > 24) { outlined(); painted().then(() => end?.()); }
    };
    addEventListener('scroll', scrolled, { passive: true });

    looked().then(async () => {
      await draw(sheet, L, () => setTimeout(outlined, PEN * 0.75));
      await Promise.all([settled(sheet), painted()]);
      end?.();
    });
  });
}

/** A page opened in a tab behind this one waits with the drawing until somebody looks. */
const looked = () => new Promise<void>(done => {
  const look = () => { if (!document.hidden) { document.removeEventListener('visibilitychange', look); done(); } };
  document.addEventListener('visibilitychange', look);
  look();
});

/** When everything that moves in this element has come to rest. */
const settled = (el: Element) => Promise.allSettled(el.getAnimations({ subtree: true }).map(a => a.finished));

/** When the first piece of the painting is there and no longer fading in. */
const painted = () => new Promise<void>(done => {
  const look = () => {
    const first = [...stage.world.querySelectorAll<HTMLElement>('.tile.in')].find(t => t.style.top === '0px');
    if (!first) return;
    watch.disconnect();
    settled(first).then(() => done());
  };
  const watch = new MutationObserver(look);
  watch.observe(stage.world, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
  look();
});

/* ---------------------------------------------------------------- the drawing */

/** First the lines, then the beds of each side in a task of their own, so the pen moves while they are worked out. */
async function draw(sheet: HTMLElement, L: Layout, penDown: () => void) {
  const { W } = L, k = markSize(L), surf = makeSurface(L, cut, makeView(L, cut)), thrust = thrustLine(L), fault = faultLine(L);
  const bottom = Math.min(innerHeight + 300, L.beds[0]);   // a little below the window, for those who scroll meanwhile

  const ground: number[] = [], underside: number[] = [], crack: number[] = [];
  for (let x = -8; x <= W + 8; x += 3) ground.push(x, surf(x));
  for (let x = W + 8; x >= -8; x -= 12) underside.push(x, thrust(x));
  for (let y = L.vh * 0.1; y < bottom; y += 7) { const x = fault(y); if (x < W && y > surf(x) && y < thrust(x)) crack.push(x, y); }
  const block = line([...ground, ...underside]) + 'Z';
  // the pen starts where the ridge comes into the window
  const ridge = ground.slice(Math.max(0, ground.findIndex((y, i) => i % 2 === 1 && y < innerHeight) - 1)), pen = penTime(ridge);

  const half = (right: boolean) => {
    const edge: number[] = [], far = right ? W + 20 : -20;
    for (let y = -20; y < L.beds[0] + 100; y += 8) edge.push(fault(y), y);
    return line([far, -20, ...edge, far, L.beds[0] + 100]) + 'Z';
  };
  const stroke = (cls: string, pts: number[], width: number, at: number, takes: number, more = '') =>
    `<path class="${cls}" pathLength="1" d="${line(pts)}" stroke-width="${width.toFixed(1)}" style="--at:${Math.round(at)}ms;--takes:${Math.round(takes)}ms" ${more}/>`;

  sheet.innerHTML = `<svg width="${W}" height="${Math.ceil(bottom)}" aria-hidden="true">
    <defs>
      <linearGradient id="paper" gradientUnits="userSpaceOnUse" x2="0" y2="${L.vh * 0.95}"><stop stop-color="${css(SKY0)}"/><stop offset=".75" stop-color="${css(SKY1)}"/><stop offset="1" stop-color="${css(HAZE)}"/></linearGradient>
      <linearGradient id="depth" gradientUnits="userSpaceOnUse" y1="${L.vh * 0.2}" x2="0" y2="${L.beds[0]}"><stop stop-color="#fffaeb" stop-opacity=".16"/><stop offset=".5" stop-color="#3c465a" stop-opacity="0"/><stop offset="1" stop-color="#28303e" stop-opacity=".34"/></linearGradient>
      <clipPath id="block"><path d="${block}"/></clipPath>
      <clipPath id="left"><path d="${half(false)}"/></clipPath>
      <clipPath id="right"><path d="${half(true)}"/></clipPath>
    </defs>
    <path class="paper" d="${block}" fill="url(#paper)"/>
    <g clip-path="url(#block)"><g class="beds" clip-path="url(#left)"></g><g class="beds" clip-path="url(#right)"></g><path class="depth" d="${block}" fill="url(#depth)"/></g>
    ${crack.length > 4 ? stroke('pen', crack, 3 * k, pen(crack[0]) + 40, 420) : ''}
    ${stroke('pen', ridge, 2.5 * Math.sqrt(k), 0, PEN)}
  </svg>`;

  const top = Math.min(...ground.filter((_, i) => i % 2)), sides = sheet.querySelectorAll('.beds');
  const first = sheet.querySelector('.pen:last-of-type')!.getAnimations()[0];
  first.ready.then(penDown);
  for (const right of [false, true]) {
    await new Promise(r => setTimeout(r));
    const late = Number(first.currentTime ?? 0);    // how far the pen is; these strokes count from its start
    const xs: number[] = [], step = L.phone ? 6 : 10, to = right ? W : fault(bottom);
    for (let x = (right ? fault(top) : 0) - step; x <= to + step; x += step) xs.push(x);
    let clips = '', fills = '', lines = '';
    for (const bed of foldedBeds(L, right, xs)) {
      const middle = xs.map((x, a) => (Math.max(bed.roof[a], surf(x)) + Math.min(bed.floor[a], thrust(x))) / 2);
      const open = (a: number) => bed.floor[a] > surf(xs[a]) && bed.roof[a] < Math.min(thrust(xs[a]), bottom) && (xs[a] > fault(middle[a])) === right;
      for (const [a, b] of runs(xs.length, open)) {
        const zip = (y: number[]) => y.slice(a, b + 1).flatMap((y, i) => [xs[a + i], y]);
        const roof = zip(bed.roof), floor: number[] = [], id = `bed-${right ? 'r' : 'l'}${bed.i}-${a}`;
        for (let i = b; i >= a; i--) floor.push(xs[i], bed.floor[i] + 1);
        const deep = clamp(((middle[a] + middle[b] + middle[(a + b) >> 1]) / 3 - top) / (Math.min(innerHeight, bottom) - top), 0, 1.05);
        const at = Math.max(pen(xs[a]) + 60, BRUSH[0] + BRUSH[1] * deep) - late, takes = clamp((xs[b] - xs[a]) * 0.75, STROKE[0], STROKE[1]);
        clips += `<clipPath id="${id}"><path d="${line([...roof, ...floor])}Z"/></clipPath>`;
        fills += `<g clip-path="url(#${id})">${stroke('brush', zip(middle), bed.thick * 1.5 + 8, at, takes, `stroke="${css(bed.color)}"`)}</g>`;
        lines += stroke('edge', roof, 1.5 * Math.sqrt(k), at, takes);
      }
    }
    sides[+right].innerHTML = clips + fills + lines;
  }
}

/** When the pen passes a place on the ridge. It gets slower towards the end, like the curve of `.pen` in the styles. */
function penTime(ground: number[]): (x: number) => number {
  const run = [0];
  for (let i = 2; i < ground.length; i += 2) run.push(run[run.length - 1] + Math.hypot(ground[i] - ground[i - 2], ground[i + 1] - ground[i - 1]));
  const length = run[run.length - 1], step = ground[2] - ground[0];
  return x => PEN * Math.asin(run[clamp(Math.round((x - ground[0]) / step), 0, run.length - 1)] / length) / (Math.PI / 2);
}

/** The unbroken stretches of 0 .. n-1 that pass the test, one step longer at both ends. */
function runs(n: number, ok: (a: number) => boolean): [number, number][] {
  const out: [number, number][] = [];
  for (let a = 0; a < n; a++) {
    if (!ok(a)) continue;
    const from = a;
    while (a < n && ok(a)) a++;
    if (a - from > 1) out.push([Math.max(from - 1, 0), Math.min(a, n - 1)]);
  }
  return out;
}
