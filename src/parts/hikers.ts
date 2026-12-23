/**
 * The group on the ridge: fourteen people who come up from behind the saddle, cross the snow and go down behind the
 * highest peak, over and over.
 *
 * They move like a sprite: every tick puts each of them one pixel further along the ground and shows the next picture of
 * the legs. So the foot that stands stays where it is, the small figures stay sharp, and it takes five or six style
 * updates a second instead of sixty. Nothing runs while the ridge is out of sight or the tab is hidden.
 */
import { walker } from '../figures';
import { stage, type Layout } from '../stage';
import { clamp, hash } from '../world/noise';

const PEOPLE = 14;
const PACE = 5.5;                     // px a second
const BOX = { w: 26, h: 48 };         // the drawing of a walker, feet at the bottom
const STEP = 12;                      // from one footprint to the next, in units of that drawing
const PICTURES = 16;                  // of the legs, for two steps
const CLIMB = 1.2;                    // how far they walk while they come into sight, in heights of a person

interface Point { x: number; y: number }
interface Hiker { el: HTMLElement; who: HTMLElement; legs: HTMLElement; from: number; h: number; sunk: number }

let hikers: Hiker[] = [], path: Point[] = [], walked = 0, timer = 0, inSight = false;

/** Put the group on the ground line `trail`: x, y, x, y ... from the left edge of the page to the right. Returns their box. */
export function placeHikers(trail: number[], L: Layout): HTMLElement {
  const tall = L.phone ? 18 : clamp(L.W / 60, 22, 27), snow = L.phone ? 2.5 : 4;
  const way = route(trail, tall, L), xs = way.map(p => p.x), ys = way.map(p => p.y);
  // the box is just where they walk, so the browser can tell when that is in sight
  const left = Math.floor(Math.min(...xs) - tall), top = Math.floor(Math.min(...ys) - tall * 1.4);
  path = way.map(p => ({ x: p.x - left, y: p.y - snow - top }));

  const box = document.createElement('div');
  box.className = 'hikers';
  box.style.cssText = `left:${left}px;top:${top}px;width:${Math.ceil(Math.max(...xs) + tall - left)}px;height:${Math.ceil(Math.max(...ys) - top)}px`;
  box.style.setProperty('--legs', legs());
  hikers = spread(path.length, tall).map((from, i) => {
    const h = Math.round(tall * [1, 0.94, 1.05, 0.9, 0.98][i % 5]), el = document.createElement('div');
    el.className = 'hiker';
    el.style.cssText = `width:${Math.round(h * BOX.w / BOX.h)}px;height:${h}px;--late:${i * 32}ms`;
    el.innerHTML = `<div class="who"><i style="width:${PICTURES * 100}%"></i></div>`;
    const who = el.firstElementChild as HTMLElement, body = walker(i);
    body.querySelectorAll('.a, .b').forEach(standing => standing.remove());   // the legs below walk
    who.append(body);
    box.append(el);
    return { el, who, legs: who.firstElementChild as HTMLElement, from, h, sunk: 0 };
  });
  stage.world.querySelector('.hikers')?.remove();
  stage.world.append(box);
  show();
  eye.disconnect(); eye.observe(box);
  return box;
}

/* ---------------------------------------------------------------- walking */

function show() {
  for (const p of hikers) {
    const at = (p.from + walked) % path.length, { x, y } = path[at | 0], stride = 2 * STEP * p.h / BOX.h;
    p.el.style.transform = `translate(${Math.round(x - p.h * BOX.w / BOX.h / 2)}px,${Math.round(y - p.h)}px)`;
    p.legs.style.transform = `translateX(${-Math.floor(at / stride % 1 * PICTURES) / PICTURES * 100}%)`;
    // at both ends of the way they are behind the mountain
    const hidden = p.h * CLIMB, sunk = Math.round(p.h * clamp(1 - Math.min(at, path.length - at) / hidden));
    if (sunk !== p.sunk) p.who.style.transform = `translateY(${p.sunk = sunk}px)`;
  }
}

function pace() {
  clearInterval(timer);
  if (!inSight || document.hidden || stage.reduced) return;
  timer = window.setInterval(() => { walked++; show(); }, 1000 / PACE);
}
const eye = new IntersectionObserver(seen => { inSight = seen[seen.length - 1].isIntersecting; pace(); });
document.addEventListener('visibilitychange', pace);

/* ---------------------------------------------------------------- the way */

/** The ground from the saddle to the highest peak, one point for every pixel of the way. */
function route(trail: number[], tall: number, L: Layout): Point[] {
  const n = trail.length / 2, x = (i: number) => trail[i * 2], y = (i: number) => trail[i * 2 + 1], dx = x(1);
  const highest = (a: number, b: number, sign: number) => { let best = a; for (let i = a; i <= b; i++) if (sign * y(i) < sign * y(best)) best = i; return best; };
  let to = highest(Math.round(L.W * 0.6 / dx), Math.round((L.W - tall) / dx), 1);
  // back from the peak until the ground is a wall that nobody walks up; the lowest place after it is the saddle
  // (a narrow window squeezes the ridge, so everything on it looks steeper)
  const over = Math.round(36 / dx), wall = 36 * 2.2 * (L.phone ? 1 : Math.max(1, L.vh / 900 * 1440 / L.W));
  let from = to;
  while (from > over && y(from - over) - y(from) < wall) from--;
  from = highest(from, Math.min(to, from + Math.round(L.W * 0.16 / dx)), -1);
  const points: number[] = [];
  // where that is too short for so many people, as on a phone, they walk on and out of the picture
  const crowded = (to - from) * dx < PEOPLE * tall * 0.9;
  if (crowded) to = n - 1;
  for (let i = from; i <= to; i++) points.push(x(i), y(i));
  if (crowded) points.push(L.W + tall * 3, y(n - 1));

  // at both ends they climb up or down behind the edge, and get ahead only a little
  const out: Point[] = [], climb = Math.ceil(tall * CLIMB);
  for (let i = climb; i > 0; i--) out.push({ x: x(from) - i * 0.25, y: y(from) });
  let rest = 0;
  for (let i = 0; i < points.length - 2; i += 2) {
    const [ax, ay, bx, by] = points.slice(i, i + 4), l = Math.hypot(bx - ax, by - ay);
    for (; rest < l; rest++) out.push({ x: ax + (bx - ax) * rest / l, y: ay + (by - ay) * rest / l });
    rest -= l;
  }
  for (let i = 0; i < climb && !crowded; i++) out.push({ x: x(to) + i * 0.25, y: y(to) });
  return out;
}

/** Where on the way everybody is at first: in twos and threes with longer gaps between, never on top of each other. */
function spread(length: number, tall: number): number[] {
  const least = Math.min(tall * 0.72, length / PEOPLE), gaps = Array.from({ length: PEOPLE }, (_, i) => hash(i, 7, 92) ** 2.2);
  const share = (length - least * PEOPLE) / gaps.reduce((a, b) => a + b, 0);
  let at = tall;
  return gaps.map(gap => (at += least + gap * share) % length);
}

/* ---------------------------------------------------------------- the legs */

/** All pictures of the two legs side by side, as one image for everybody. */
function legs(): string {
  const thigh = 8.6, shin = 9.6, hip = { x: 12.3, y: 29 }, ground = 45.6, stands = 0.56, reach = 2 * STEP * stands;
  const leg = (at: number, shift: number, color: string) => {
    // the foot stands still on the ground while the body passes over it, then it swings to the front
    const swing = (at - stands) / (1 - stands), front = swing < 0 ? 0.5 - at / stands : (1 - Math.cos(swing * Math.PI)) / 2 - 0.5;
    const x = hip.x + reach * front, y = ground - (swing < 0 ? 0 : Math.sin(swing * Math.PI) * 3.6);
    const far = Math.min(Math.hypot(x - hip.x, y - hip.y), thigh + shin - 0.05), down = Math.atan2(y - hip.y, x - hip.x);
    const bend = down - Math.acos((thigh ** 2 + far ** 2 - shin ** 2) / (2 * thigh * far));
    const d = [hip.x, hip.y, hip.x + Math.cos(bend) * thigh, hip.y + Math.sin(bend) * thigh, x, y, x + 2, y + 0.2].map((n, i) => (n + (i % 2 ? 0 : shift)).toFixed(1));
    return `<path d="M${d.join(' ')}" stroke="#17303c" stroke-width="4.8"/><path d="M${d.join(' ')}" stroke="${color}" stroke-width="2.6"/>`;
  };
  const all = Array.from({ length: PICTURES }, (_, i) => leg((i / PICTURES + 0.5) % 1, i * BOX.w, '#2b3941') + leg(i / PICTURES, i * BOX.w, '#3b4c57'));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${PICTURES * BOX.w} ${BOX.h}" preserveAspectRatio="none" fill="none" stroke-linecap="round" stroke-linejoin="round">${all.join('')}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}
