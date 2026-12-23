/**
 * WinStride: the hall with one stalactite per detection rule. This file measures it, names the stalactite the visitor
 * points at, and ties the pieces together: winstride-run launches an attack, winstride-lights draws the light, winstride-bench
 * takes the attack apart.
 */
import data from '../data/rules.json';
import { createEngine } from '../engine/client';
import provenance from '../engine/provenance.json';
import { stage, type Drawn, type Rect } from '../stage';
import { createBench } from './winstride-bench';
import { createLights } from './winstride-lights';
import { createRun } from './winstride-run';
import { GROUP, SEVERITY } from './winstride-words';

type Rule = [title: string, severity: string, id: string, file: string];
const groups = data as unknown as Record<string, Rule[]>, rules = Object.values(groups).flat();

const $ = (selector: string) => document.querySelector<HTMLElement>(selector)!;
const section = $('#winstride'), hall = $('.hall'), fringe = $('.fringe'), label = $('.rule');

const engine = createEngine();
const lights = createLights(hall);
const bench = createBench({ engine, show: (...answer) => run.show(...answer) });
const run = createRun({
  engine, lights, hall,
  edits: () => bench.edits,
  done: (attack, events) => bench.take(attack, events),
  openBench: (id) => bench.open(id),
  launched: () => pointAt(-1),
});

let hallBox: Rect, fringeBox: Rect, stones: Drawn['rules'] = [], shown = -1, warm = false;

stage.add({
  measure(L) {
    hallBox = stage.box(hall);
    fringeBox = stage.box(fringe);
    // the roof is a little above the roots, the floor at the end of what the hall holds
    L.hall = [fringeBox.y - (L.phone ? 19 : 26), hallBox.y + hallBox.h];
    L.fringe = { x0: fringeBox.x, x1: fringeBox.x + fringeBox.w, y: fringeBox.y, h: fringeBox.h, groups: Object.values(groups).map((group) => group.map(([, severity]) => severity)) };
    L.minerals.push({ from: stage.box(section).y, to: stage.box($('#bugs')).y, kind: 'green' });
    lights.measure(L, hallBox, fringeBox, stage.box($('.attacks')));
  },
  drawn(d) {
    stones = d.rules;
    pointAt(-1);
    lights.drawn(stones);
    run.drawLeads();
  },
  frame(f) {
    if (!stones.length || !stage.seen(f, hallBox, f.vh)) return;
    if (!warm) warmUp();
    return lights.frame(f);
  },
});

/** The engine starts when the hall is about a screen away, so the first click doesn't have to wait for it. */
function warmUp() {
  warm = true;
  engine.start().then(() => run.ready()).catch(() => run.fail());
}

/* ---- the name of the stalactite the visitor points at ---- */

const nearest = (x: number) => stones.reduce((best, stone, i) => (Math.abs(stone.x - x) < Math.abs(stones[best].x - x) ? i : best), 0);

/**
 * Names a stalactite, or none with -1. Only a mouse, a finger or the keyboard can ask for it. The lamp also rests somewhere
 * when nobody points, and a name shown there would look like a rule that fired; the same goes for any name during an attack.
 */
function pointAt(n: number) {
  if (run.busy || !stones.length) n = -1;
  if (n === shown) return;
  shown = n;
  label.hidden = n < 0;
  if (n < 0) return;
  const stone = stones[n], [title, severity] = rules[n], level = SEVERITY[severity] ?? severity;
  label.firstElementChild!.textContent = title;
  label.lastElementChild!.textContent = level;
  fringe.setAttribute('aria-valuenow', String(n + 1));
  fringe.setAttribute('aria-valuetext', `${title}, ${level}`);
  // inside the page at every width, and among the stalactites, so it never lies on a button or on the verdict. 100% is its own size
  const x = `clamp(8px, ${stone.x - 14}px, min(100vw, ${stage.layout.W}px) - 100% - 8px)`;
  const y = `min(${stone.y + stone.len + 8 - hallBox.y}px, ${fringeBox.y + fringeBox.h - hallBox.y}px - 100%)`;
  label.style.transform = `translate(${x}, ${y})`;
  lights.glint(n);
}

fringe.addEventListener('pointermove', ({ clientX }) => {
  fringe.style.cursor = bench.ready ? 'pointer' : '';
  pointAt(nearest(clientX));
});
// a finger leaves whenever it lifts, but the name it asked for stays until the next touch
fringe.addEventListener('pointerleave', ({ pointerType }) => { if (pointerType !== 'touch') pointAt(-1); });
document.addEventListener('pointerdown', ({ target }) => { if (!fringe.contains(target as Node)) pointAt(-1); });
fringe.addEventListener('click', ({ clientX }) => {
  const n = nearest(clientX);
  if (bench.ready && !run.busy) bench.open(rules[n][2]);
  else pointAt(n);
});

// with the keyboard the ceiling is one control: the arrows go from rule to rule, Enter opens the one that is named
for (const [name, value] of Object.entries({ role: 'slider', tabindex: '0', 'aria-label': 'The 130 rules', 'aria-valuemin': '1', 'aria-valuemax': String(rules.length), 'aria-valuenow': '1', 'aria-valuetext': `${rules[0][0]}, ${SEVERITY[rules[0][1]] ?? rules[0][1]}` })) fringe.setAttribute(name, value);
fringe.addEventListener('focus', () => { if (fringe.matches(':focus-visible')) pointAt(Number(fringe.getAttribute('aria-valuenow')) - 1); });
fringe.addEventListener('blur', () => pointAt(-1));
fringe.addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const now = Number(fringe.getAttribute('aria-valuenow')) - 1, last = rules.length - 1;
  if (event.key === 'Enter' && bench.ready && !run.busy) { bench.open(rules[now][2]); return; }
  const to = { ArrowRight: now + 1, ArrowUp: now + 1, ArrowLeft: now - 1, ArrowDown: now - 1, Home: 0, End: last }[event.key];
  if (to === undefined) return;
  event.preventDefault();
  pointAt(Math.max(0, Math.min(last, to)));
});

/* ---- the list of all rules, built when it is first opened ---- */

const all = $('#all-rules') as HTMLDetailsElement, list = $('.rulelist');
const folder = `${provenance.repository}/blob/${provenance.commit}/Winstride-Web/src/shared/detection/sigma`;
all.addEventListener('toggle', () => {
  if (list.childElementCount) return;
  for (const [key, group] of Object.entries(groups)) {
    const heading = document.createElement('h3'), items = document.createElement('ul');
    heading.textContent = GROUP[key] ?? key;
    for (const [title, severity, , file] of group) {
      const item = document.createElement('li'), link = document.createElement('a'), level = document.createElement('span');
      link.textContent = title;
      link.href = `${folder}/${key === 'correlation' ? 'correlations' : `rules/${key}`}/${file}`;
      level.textContent = SEVERITY[severity] ?? severity;
      item.append(link, level);
      items.append(item);
    }
    list.append(heading, items);
  }
});
