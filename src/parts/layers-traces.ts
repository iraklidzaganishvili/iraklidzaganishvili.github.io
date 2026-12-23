/**
 * Hiker: 49 walks as trace fossils. A piece of the layer has split off, and the traces lie on the surface under it, all at
 * one scale. The data (src/data/hikes.json, made by scripts/hikes.mjs) comes when the layer is near.
 *
 * A mouse, a finger or the arrow keys choose a route. It is a listbox with one tab stop: the browser tells a screen reader
 * which option is active, so nothing has to be announced by hand.
 */
import { stage, type Rect } from '../stage';
import { area, chiselled, drawing, fill, line, shift, type Point } from './layers-ink';

interface Plate { w: number; h: number; at: number[] }
type Row = [name: string, place: number, km: number, startX: number, startY: number, path: string];
interface Hikes { unit: number; places: string[]; first: number; plates: Record<'wide' | 'tall', Plate>; routes: Row[] }

const INK = '#17303c';
/** one colour per place: Georgia, Czechia, New England */
const COLORS = ['#b3331c', '#7a3d73', '#125f8c'];
/** how far away a route still answers, px */
const REACH = { mouse: 18, touch: 26 };
const NS = 'http://www.w3.org/2000/svg';

const figure = document.querySelector<HTMLElement>('.traces')!;
const rock = drawing('trace-plate'), list = document.createElement('div'), tag = document.createElement('div');
const map = document.createElementNS(NS, 'svg'), routes = document.createElementNS(NS, 'g'), chosen = document.createElementNS(NS, 'g'), leader = document.createElementNS(NS, 'path');

list.className = 'routes';
list.tabIndex = 0;
list.setAttribute('role', 'listbox');
list.setAttribute('aria-label', 'The 49 routes, from the shortest to the longest');
map.setAttribute('role', 'presentation');
routes.setAttribute('role', 'presentation');         // or the options would belong to a group and not to the list
chosen.setAttribute('aria-hidden', 'true');
leader.setAttribute('class', 'leader');
map.append(routes, chosen, leader);
list.append(map);
tag.className = 'trace-tag';
tag.hidden = true;
tag.setAttribute('aria-hidden', 'true');         // the option itself has the same words
figure.append(rock, list, tag);

let hikes: Hikes | null = null;
let box: Rect = { x: 0, y: 0, w: 0, h: 0 };
let scale = 1, left = 0, top = 0;                // px per unit of the data, and where the plate begins in the figure
let lines: Point[][] = [];                       // every route in px of the figure, a point about every 4 px
let bar: Rect = { x: 0, y: 0, w: 0, h: 0 };            // the scale bar
let active = -1;

/* ---------------------------------------------------------------- the plate and what lies on it */

function drawRock() {
  const { w, h } = box, d = 8;
  const corner = Math.min(w, h) * 0.09;
  const rim: Point[] = [[corner, 2], [w - corner * 1.7, 0], [w, corner * 0.8], [w - 3, h - corner * 1.5], [w - corner * 1.2, h], [corner * 1.9, h - 3], [2, h - corner], [0, corner * 1.3]];
  const outer = chiselled(rim, 7, 13, 21), inner = shift(outer, d, d);
  // a thinner flake came off too, so there is a second, lower step inside the first
  const flake = chiselled(rim.map(([x, y]): Point => [w / 2 + (x - w / 2) * (1 - 22 / w), h / 2 + (y - h / 2) * (1 - 22 / h)]), 9, 15, 34);
  const id = 'plate-mouth';
  rock.innerHTML = `<clipPath id="${id}"><path d="${area(outer)}"/></clipPath>
    ${fill(outer, '#7f8d73')}
    <g clip-path="url(#${id})">${fill(inner, '#bcc6a6')}${line(inner, 1.4, 'rgb(23 48 60 / .55)', { closed: true })}
      ${fill(shift(flake, 3, 3), '#cbd3b6')}${line(shift(flake, 3, 3), 1.1, 'rgb(23 48 60 / .32)', { closed: true })}</g>
    ${line(shift(outer.filter(([x, y]) => x + y > (w + h) * 0.62 && (x > w * 0.8 || y > h * 0.8)), 2.4, 2.6), 1.6, 'rgb(240 244 226 / .75)')}
    ${line(outer, 2.4, INK, { closed: true })}`;
}

function layOut() {
  if (!hikes || !box.w) return;
  const plate = hikes.plates[box.w / box.h > 1.3 ? 'wide' : 'tall'], room = 14;
  scale = Math.min((box.w - room * 2) / plate.w, (box.h - room * 2) / plate.h);
  left = (box.w - plate.w * scale) / 2 + 3;
  top = (box.h - plate.h * scale) / 2 + 3;
  map.setAttribute('viewBox', `0 0 ${box.w} ${box.h}`);
  map.style.setProperty('--unit', String(1 / scale));

  const at = (i: number) => `translate(${(left + plate.at[i * 2] * scale).toFixed(1)} ${(top + plate.at[i * 2 + 1] * scale).toFixed(1)}) scale(${scale.toFixed(5)})`;
  routes.innerHTML = hikes.routes.map(([name, place, km, x, y, path], i) =>
    `<g role="option" id="route-${i}" aria-selected="${i === active}" aria-label="${name}, ${hikes!.places[place]}, ${km} km" transform="${at(i)}"><path class="lit" d="M${x} ${y}${path}"/><path class="trace" d="M${x} ${y}${path}"/></g>`).join('')
    + scaleBar(plate);

  // the same lines as points, to find the one nearest to a finger without asking the browser
  lines = hikes.routes.map(([, , , x, y, path], i) => {
    const steps = path.match(/-?\d+/g)!.map(Number), points: Point[] = [];
    let px = x + plate.at[i * 2], py = y + plate.at[i * 2 + 1];
    for (let k = 0; k < steps.length; k += 2) {
      const n = Math.max(1, Math.ceil(Math.hypot(steps[k], steps[k + 1]) * scale / 4));
      for (let j = 0; j < n; j++) points.push([left + (px + steps[k] * j / n) * scale, top + (py + steps[k + 1] * j / n) * scale]);
      px += steps[k]; py += steps[k + 1];
    }
    points.push([left + px * scale, top + py * scale]);
    return points;
  });
  count();
  if (active >= 0) choose(active, false);
}

function scaleBar(plate: Plate): string {
  const length = 5 / hikes!.unit * scale, x = left + 10, y = top + plate.h * scale - 9;
  bar = { x: x - 8, y: y - 26, w: length + 16, h: 34 };
  return `<g class="scale-bar" aria-hidden="true"><path d="M${x} ${y - 4}v8M${x} ${y}h${length.toFixed(1)}m0-4v8"/><text x="${x + length / 2}" y="${y - 7}">5 km</text></g>`;
}

/* ---------------------------------------------------------------- choosing one */

function choose(i: number, draw = true) {
  if (!hikes) return;
  const [name, place, km, x, y, path] = hikes.routes[i], option = routes.children[i];
  routes.children[active]?.setAttribute('aria-selected', 'false');
  option.setAttribute('aria-selected', 'true');
  list.setAttribute('aria-activedescendant', option.id);
  active = i;

  const run = document.createElementNS(NS, 'g');
  run.setAttribute('transform', option.getAttribute('transform')!);
  run.style.color = COLORS[place];
  run.innerHTML = `<path class="bed-of-it" pathLength="1" d="M${x} ${y}${path}"/><path class="trace-run" pathLength="1" d="M${x} ${y}${path}"/>`;
  const before = [...chosen.children];
  chosen.append(run);
  if (draw && !stage.reduced) {
    for (const old of before) old.animate({ opacity: [1, 0] }, { duration: 220, fill: 'forwards' }).finished.then(() => old.remove(), () => old.remove());
    // a long walk takes longer to draw, but nobody waits for it
    const time = { duration: 420 + km * 26, easing: 'cubic-bezier(.4,.1,.3,1)' };
    for (const line of run.children) line.animate({ strokeDasharray: ['0 1.1', '1 1.1'] }, time);
  } else for (const old of before) old.remove();

  tag.innerHTML = `<b>${name}</b><span>${hikes.places[place]}, ${km} km</span>`;
  tag.hidden = false;
  tag.style.transform = '';     // measured in its own corner: a long name at the old place could reach over the edge of the page
  putTag(lines[i]);
}

/** How many points of routes lie in a rectangle, answered from a table of sums, because it is asked thousands of times for one label. */
const CELL = 4;
let sums = new Uint32Array(0), columns = 0, rows = 0;

function count() {
  columns = Math.ceil(box.w / CELL) + 1; rows = Math.ceil(box.h / CELL) + 1;
  sums = new Uint32Array(columns * rows);
  for (const [x, y] of lines.flat()) sums[(Math.floor(y / CELL) + 1) * columns + Math.floor(x / CELL) + 1]++;
  for (let y = 1; y < rows; y++) for (let x = 1; x < columns; x++) {
    const i = y * columns + x;
    sums[i] += sums[i - 1] + sums[i - columns] - sums[i - columns - 1];
  }
}

function pointsIn(x: number, y: number, w: number, h: number): number {
  const column = (v: number) => Math.max(0, Math.min(columns - 1, Math.round(v / CELL))), row = (v: number) => Math.max(0, Math.min(rows - 1, Math.round(v / CELL))) * columns;
  const x0 = column(x), x1 = column(x + w), y0 = row(y), y1 = row(y + h);
  return sums[y1 + x1] - sums[y1 + x0] - sums[y0 + x1] + sums[y0 + x0];
}

/** The label goes where it and its leader cover the fewest lines, near its route but never on it. It may hang over the rim of the plate. */
function putTag(own: Point[]) {
  const w = tag.offsetWidth, h = tag.offsetHeight, up = stage.layout.phone ? 2 : 18, down = 18;
  const x0 = Math.min(...own.map(p => p[0])), x1 = Math.max(...own.map(p => p[0]));
  const y0 = Math.min(...own.map(p => p[1])), y1 = Math.max(...own.map(p => p[1]));
  const others = lines.filter(l => l !== own).flat();
  let best = Infinity, spot: Point = [4, -up], from: Point = [0, 0], to: Point = [0, 0];

  for (let y = -up; y <= box.h - h + down; y += 7) for (let x = 4; x <= box.w - w - 4; x += 8) {
    if (x > x1 + 60 || x + w < x0 - 60 || y > y1 + 60 || y + h < y0 - 60) continue;
    if (x < bar.x + bar.w && y + h > bar.y) continue;
    // the leader: from the edge of the label to the nearest point of the route
    let near = Infinity, a = spot, b = spot;
    for (const p of own) {
      const qx = Math.max(x, Math.min(x + w, p[0])), qy = Math.max(y, Math.min(y + h, p[1])), l = Math.hypot(p[0] - qx, p[1] - qy);
      if (l < near) { near = l; a = [qx, qy]; b = p; }
    }
    if (near < 9) continue;
    // further away than 36 px it is no longer beside it
    let cost = near * 0.5 + Math.max(0, near - 36) * 14 + pointsIn(x, y, w, h);
    if (cost >= best) continue;
    // points of other routes that the leader runs over
    for (const p of others) {
      const t = ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (near * near);
      if (t > 0 && t < 1 && Math.hypot(a[0] + (b[0] - a[0]) * t - p[0], a[1] + (b[1] - a[1]) * t - p[1]) < 3) cost += 6;
    }
    if (cost < best) { best = cost; spot = [x, y]; from = a; to = b; }
  }
  tag.style.transform = `translate(${spot[0]}px,${spot[1]}px)`;
  leader.setAttribute('d', `M${from.map(v => v.toFixed(1))}L${to.map(v => v.toFixed(1))}`);
}

function pick(e: PointerEvent) {
  const r = figure.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  let found = -1, near = e.pointerType === 'mouse' ? REACH.mouse : REACH.touch;
  lines.forEach((l, i) => {
    for (const p of l) {
      const d = Math.hypot(p[0] - x, p[1] - y);
      if (d < near) { near = d; found = i; }
    }
  });
  if (found >= 0 && found !== active) choose(found);
}

// a finger that scrolls the page starts with a press too, so a touch counts when it slides sideways or lifts
list.addEventListener('pointermove', pick);
list.addEventListener('click', e => pick(e as PointerEvent));

list.addEventListener('keydown', e => {
  if (!hikes || e.ctrlKey || e.metaKey || e.altKey) return;
  const n = hikes.routes.length;
  const to = { ArrowRight: active + 1, ArrowDown: active + 1, ArrowLeft: active - 1, ArrowUp: active - 1, Home: 0, End: n - 1 }[e.key];
  if (to === undefined) return;
  e.preventDefault();
  choose((to + n) % n);
});

/* ---------------------------------------------------------------- when to do all this */

stage.add({
  measure() {
    box = stage.box(figure);
    drawRock();
    layOut();
  },
});

new IntersectionObserver(async ([entry], observer) => {
  if (!entry.isIntersecting) return;
  observer.disconnect();
  try {
    hikes = (await import('../data/hikes.json')).default as unknown as Hikes;
  } catch {
    // the plate stays, a bare piece of rock, but it is no longer a list and nothing asks to touch it
    list.remove();
    document.querySelector<HTMLElement>('.how')!.style.visibility = 'hidden';
    return;
  }
  layOut();
  // one is drawn as soon as the plate is really in view, so everyone sees what the lines are
  new IntersectionObserver(([entry], observer) => {
    if (!entry.isIntersecting) return;
    observer.disconnect();
    if (active < 0) choose(hikes!.first);
  }, { threshold: 0.7 }).observe(figure);
}, { rootMargin: '900px 0px' }).observe(figure);
