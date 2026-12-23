/**
 * The camp at the bottom: the last chamber with the stalagmite of the timeline, the four prints, and the picture that ends
 * the page. The rock is painted with everything else; the camp stands over it as SVG, and the lake has a canvas of its own.
 * Small life, all of it slow: the stove flickers, now and then a drop falls, and the water moves where the lamp passes.
 */
import { stage, type Frame, type Layout, type Rect } from '../stage';
import { bank, places } from '../world/camp-ground';
import { RINGS, Water, lakeOutline, mirrorPicture, stillWater, type Ring } from '../world/camp-lake';
import { campScene } from '../world/camp-scene';

const $ = <E extends Element = HTMLElement>(s: string) => document.querySelector<E>(s)!;
const section = $('#bottom'), timeline = $('#timeline'), entries = [...timeline.children], lake = $('.lake'), words = $('.contact');
const prints = [...document.querySelectorAll<HTMLElement>('.prints a')];

const stove = stage.light({ x: 0, y: 0, r: 0, color: [2.5, 1.36, .52] });
const cloth = stage.light({ x: 0, y: 0, r: 0, color: [2.1, 1.12, .42], shadow: false });
const lamp = stage.light({ x: 0, y: 0, r: 0, color: [.95, 1.08, 1.16], shadow: false });
const own = [stove, cloth, lamp];

const picture = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
picture.setAttribute('class', 'camp');
const drop = document.createElement('div');
drop.className = 'drop';
let canvas = document.createElement('canvas');
canvas.className = 'water';
stage.world.append(canvas, picture, drop);

let water: Water | null | undefined;             // undefined until the first look: the shader is compiled when the lake is near
let box: Rect = { x: 0, y: 0, w: 0, h: 0 }, depth = 0, size = 1, mirrors: HTMLCanvasElement[] = [], mirrorHeight = 0, onWater: Rect = box;
let fires: SVGElement[] = [], glows: SVGElement[] = [], steam: SVGElement | null = null, flame: number[] = [];
let photoBoxes: Rect[] = [], shades: number[] = [];

stage.add({
  measure(L) {
    const { phone, W } = L, roof = stage.box(section).y, basin = stage.box(lake), list = stage.box(timeline);
    L.chamber = [roof + (phone ? 36 : 74), basin.y + basin.h + 40];
    L.water = Math.round(basin.y);
    L.minerals.push({ from: roof, to: L.H + 400, kind: 'ochre' });

    // the list ends at the axis of the stalagmite; its foot stands on the bank, on a phone behind the tent
    const x = Math.round(list.x + list.w), ground = bank(L);
    L.stalagmite = { x, r: phone ? 34 : W <= 900 ? 84 : 150 * Math.min(1.5, Math.max(.72, W / 1440)) };
    L.rows = entries.map(e => stage.box(e).y + (phone ? 10 : 12));
    L.rows.push(ground(x) - (phone ? 17 : 34));

    const p = places(L);
    L.rope.bottom = Math.round(ground(L.rope.x)) + 1;
    L.camp = { x: p.stove + 90 * p.tentK, y: ground(p.stove), w: 440 * p.tentK };
    size = p.tentK;
    Object.assign(stove, { x: p.stove, y: ground(p.stove) - 26 * p.k, z: 74 * size, r: 430 * size });
    Object.assign(cloth, { x: p.tent - 20 * size, y: ground(p.tent) - 62 * size, z: 150 * size, r: 720 * size });
    Object.assign(lamp, { x: p.helmet + 120 * size, y: ground(p.helmet) - 34 * size, z: 60 * size, r: 300 * size });
    flame = [...stove.color, ...cloth.color];

    const text = stage.box(words);
    onWater = { x: text.x, y: text.y - L.water, w: text.w, h: text.h };
    depth = basin.h + 12;
    photoBoxes = prints.map(a => stage.box(a)); shades = prints.map(() => -1);
    setUp(L);
  },
  frame(f) {
    const { reduced } = stage;
    seen = f.y + f.vh > box.y - 40 && f.y < box.y + box.h;
    look = f;
    shadePrints(f);
    if (!seen) return;
    begin(); lookForHim();
    // without motion the lake is drawn once for every place of the lamp; otherwise it has its own, lighter loop
    if (reduced) { water?.draw(20, shining(), []); return; }
    if (!raf) { last = 0; raf = requestAnimationFrame(live); }
  },
});

/** The picture for this layout: the same markup once in the page, and once as an image for the lake to mirror. */
function setUp(L: Layout) {
  const { top, height, markup } = campScene(L), attributes = `viewBox="0 ${top} ${L.W} ${height}" width="${L.W}" height="${height}"`;
  picture.setAttribute('viewBox', `0 ${top} ${L.W} ${height}`);
  picture.style.cssText = `top:${top}px;width:${L.W}px;height:${height}px`;
  picture.innerHTML = markup;
  fires = [...picture.querySelectorAll<SVGElement>('.fire')]; glows = [...picture.querySelectorAll<SVGElement>('.glow')]; steam = picture.querySelector('.steam');
  box = { x: 0, y: top, w: L.W, h: height + depth };
  canvas.style.cssText = `top:${L.water}px;width:${L.W}px;height:${depth}px;clip-path:${lakeOutline(L, depth)}`;

  // twice: with the rope empty, and with the caver standing at its end
  mirrors = []; mirrorHeight = height;
  for (const down of [0, 1]) {
    const image = new Image();
    image.onload = () => {
      if (stage.layout !== L) return;             // the window has changed since
      mirrors[down] = mirrorPicture(L, top, image, down ? [...own, hisLight(L)] : own);
      fill(L); stage.wake();
    };
    image.src = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" ${attributes}><style>.arrived{visibility:${down ? 'visible' : 'hidden'}}</style>${markup}</svg>`);
  }
}
/** the lamp on his helmet, as shaft.ts has it */
const hisLight = (L: Layout) => ({ x: L.rope.x + 10 * size, y: L.rope.bottom - (L.phone ? 36 : 70), r: L.phone ? 150 : 340, color: [1.5, 1.14, .74] });

function begin() {
  if (water !== undefined && !water?.lost) return;
  if (water?.lost) { const fresh = document.createElement('canvas'); fresh.className = 'water'; fresh.style.cssText = canvas.style.cssText; canvas.replaceWith(fresh); canvas = fresh; water = null; }
  else water = Water.create(canvas);
  fill(stage.layout);
}
let landed = false;
/** has the caver come off the rope? then the lake shows him too */
function lookForHim() {
  const down = !!stage.world.querySelector('.climber.down');
  if (down !== landed) { landed = down; fill(stage.layout); }
}
/** hand the mirror to the lake, once both are there */
function fill(L: Layout) {
  const mirror = mirrors[+landed] ?? mirrors[0];
  if (water === undefined || !mirror) return;
  if (water) water.set(L, depth, size, mirror, mirrorHeight, onWater);
  else stillWater(canvas, L, depth, mirror, mirrorHeight, own, onWater);
}

/* ---- what moves */
let raf = 0, last = 0, lit = 0, seen = false, look: Frame | null = null;
const rings: Ring[] = [];
let trail = { x: 0, y: 0, at: 0 }, falling: { x: number; y: number; from: number; start: number } | null = null, nextDrop = 0;

const shining = () => [...own, ...(landed ? [hisLight(stage.layout)] : []), ...(look ? [{ x: look.lamp.x, y: look.lamp.y, r: stage.layout.phone ? 330 : 640, color: [1.7, 1.45, 1.1] }] : [])];
function ring(x: number, y: number, strength: number, now: number) {
  if (rings.length === RINGS) rings.shift();
  rings.push({ x, y, born: now / 1000, strength });
}

function live(now: number) {
  raf = 0;
  if (!seen || !look || stage.reduced) return;
  raf = requestAnimationFrame(live);
  if (now - last < 14) return;                    // sixty times a second is enough on a faster screen too
  last = now;
  const t = now / 1000, L = stage.layout;

  // the lamp over the water leaves rings behind it
  const { x, y } = look.lamp, way = Math.hypot(x - trail.x, y - trail.y);
  if (way > 34 * size && now - trail.at > 150) {
    if (y > L.water + 6 && y < L.water + depth - 20 && trail.at) ring(x, y - L.water, Math.min(.85, .25 + way / 260), now);
    trail = { x, y, at: now };
  }
  fall(now, L);
  water?.draw(t, shining(), rings);

  // the fire: two slow waves and a faster one, never a blink. The cave is lit again twenty times a second, not sixty.
  if (now - lit < 48) return;
  lit = now;
  const f = Math.sin(t * 2.1) * .4 + Math.sin(t * 5.3 + 1) * .35 + Math.sin(t * 11.7) * .25;
  for (let i = 0; i < 3; i++) { stove.color[i] = flame[i] * (1 + f * .075); cloth.color[i] = flame[3 + i] * (1 + f * .022); }
  for (const e of fires) e.style.transform = `scale(${(1 - f * .06).toFixed(3)},${(1 + f * .16).toFixed(3)})`;
  for (const e of glows) e.style.opacity = (.86 + f * .1).toFixed(3);
  if (steam) steam.style.transform = `translate(${(Math.sin(t * .7) * 1.6).toFixed(2)}px,${(Math.sin(t * .43) * 2).toFixed(2)}px)`;
  stage.wake();
}

/** A drop from the ceiling, every six to thirteen seconds, never through the words. */
function fall(now: number, L: Layout) {
  nextDrop ||= now + 1800;
  if (!falling && now > nextDrop) {
    const side = Math.random() < .4 ? .04 + Math.random() * .2 : .64 + Math.random() * .3;
    falling = { x: L.W * side, y: (L.phone ? .08 + Math.random() * .22 : .2 + Math.random() * .5) * depth, from: L.water - (L.phone ? 220 : 380), start: now };
  }
  if (!falling) return;
  const q = (now - falling.start) / 620, to = L.water + falling.y;
  if (q >= 1) {
    ring(falling.x, falling.y, 1.15, now);
    drop.style.opacity = '0'; falling = null; nextDrop = now + 6000 + Math.random() * 7000;
  } else { drop.style.transform = `translate(${falling.x}px,${falling.from + (to - falling.from) * q * q - 15}px)`; drop.style.opacity = String(.75 * q); }
}

/** The prints hang in the dark until the lamp is on them. */
function shadePrints(f: Frame) {
  photoBoxes.forEach((b, i) => {
    if (b.y > f.y + f.vh || b.y + b.h < f.y) return;
    const away = Math.hypot(b.x + b.w / 2 - f.lamp.x, b.y + b.h / 2 - f.lamp.y) / (stage.layout.phone ? 300 : 620);
    const shade = Math.round(Math.min(1, away) * 10);
    if (shade !== shades[i]) { shades[i] = shade; prints[i].style.setProperty('--dim', (shade * .042).toFixed(3)); }
  });
}
