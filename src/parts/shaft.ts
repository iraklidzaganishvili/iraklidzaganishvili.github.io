/**
 * ImageBuilder: the rope is one run of the build, to scale. The caver is the build: he goes down with the page, and the
 * tag on him says how far into the run he is. shaft-interlock.ts lets the visitor cut the rope, shaft-line.ts draws it.
 */
import { stage } from '../stage';
import { Caver } from './caver';
import { Interlock } from './shaft-interlock';
import { Line } from './shaft-line';

const $ = (s: string) => document.querySelector<HTMLElement>(s)!;
const run = $('.run'), stages = [...run.querySelectorAll<HTMLElement>('[data-s]')], seconds = stages.map(s => +s.dataset.s!);
const total = seconds.reduce((a, b) => a + b, 0);
const DOING = ['removing the prompt', 'installing Windows', 'securing and scanning', 'adding the drivers', 'making the installer', 'waiting for the review'];
const STOPPED = 'the build has stopped';
const WEEK = 40 * 3600;                          // a week of work by hand, in seconds
const HELMET = [1.5, 1.14, .74] as const;

const helmet = stage.light({ x: 0, y: 0, r: 0, color: [...HELMET] });
const line = new Line(helmet), interlock = new Interlock(line);
const caver = new Caver(), tag = document.createElement('div'), hours = document.createElement('b'), minutes = document.createElement('b'), doing = document.createElement('span');
tag.className = 'tag';
caver.el.style.transform = 'translateX(-200px)';  // out of sight until there is a rope
tag.append(hours, minutes, doing);
stage.world.append(tag, caver.el);

let top = 0, bottom = 0;                         // how far the caver can go
let start = 0, scale = 1;                        // y where the run starts, px per second
let y = NaN;
interlock.onJerk = strength => caver.jerk(strength);

stage.add({
  measure(L) {
    // the scale is set in shaft.css; the ruler there is as long as the first two stages
    const px = parseFloat(getComputedStyle($('.stages'), '::before').height);
    start = stage.box(run).y; scale = px / (seconds[0] + seconds[1]);
    let s = 0;
    L.marks = [start, ...seconds.map(d => start + (s += d) * scale)];
    L.byHand = 3.5 * WEEK * scale;
    const heading = (i: number) => { const h = stage.box(stages[i].querySelector('h3')!); return h.y + h.h / 2; };
    const words = stage.box($('.scale'));
    L.leads = [{ y: start, ty: words.y + (L.phone ? 12 : 15) }, ...[2, 3, 4, 5].map(i => ({ y: L.marks[i], ty: heading(i) }))];

    // it gets dark between the text of the second stage and the third
    const base = stage.box(stages[1].firstElementChild!), secure = stage.box(stages[2].firstElementChild!), light = base.y + base.h + 6;
    L.dark = [light, Math.max(light + 140, secure.y - 30)];
    L.minerals.push({ from: L.marks[3] - (L.phone ? 60 : 120), to: stage.box($('#winstride')).y, kind: 'iron' });

    helmet.r = L.phone ? 150 : 340; helmet.z = L.phone ? 60 : 120;
    const screens = [3, 4].map(weeks => Math.round(weeks * WEEK * scale / innerHeight));
    $('#by-hand').textContent = `${screens[0]} to ${screens[1]} of your screens`;
  },

  drawn(d) {
    const L = stage.layout, lock = stage.box($('.lock'));
    caver.wall = d.wall; caver.mouth = d.mouth;
    top = d.mouth + 44; bottom = L.rope.bottom - (L.phone ? 24 : 46);
    const spots = [0, 1, 2, 3].map(i => lock.y + lock.h * (0.2 + 0.24 * i)), [, , from, to] = L.marks;
    const every = L.phone ? 17 : 22, safe: number[] = [];
    for (let at = from + every; at < to - 6; at += every) if ([lock.y + 8, ...spots].every(s => Math.abs(s - at) > every * .7)) safe.push(at);
    interlock.fit({
      x: L.rope.x, top: from, bottom: L.rope.bottom, phone: L.phone, spots, safe,
      anchors: L.marks.slice(3), red: [L.marks[5], L.marks[6]],
      sling: { x: lock.x + lock.w - (L.phone ? 9 : 68), y: lock.y + (L.phone ? 8 : 12) },
      walls: L.phone ? [5, 48] : [Math.max(8, L.rope.x - 120), L.col - 24], width: L.col - 2,
    });
  },

  frame(f) {
    if (!line.rig) return;                       // nothing to hang on yet
    const L = stage.layout, goal = interlock.hold ?? Math.min(bottom, Math.max(top, f.y + f.vh * .47)), was = y || goal;
    y = stage.reduced || isNaN(y) ? goal : y + (goal - y) * (1 - Math.exp(-f.dt * (interlock.hold ? 14 : 7)));
    if (Math.abs(goal - y) < .4) y = goal;
    const moving = interlock.frame(f, y);
    line.draw(f, interlock.scene, moving || y !== was);

    const unit = L.phone ? 44 / 84 : 1;
    const alive = caver.frame({
      now: f.now, dt: f.dt, y, bottom, unit, stuck: interlock.stopped, seen: y > f.y - 90 && y < f.y + f.vh + 90,
      pointer: { x: (f.lamp.x - L.rope.x) / unit, y: (f.lamp.y - y) / unit },
    });
    caver.el.classList.toggle('down', caver.standing);  // off the rope: the figure at the camp stands there now
    const at = y + caver.bob;
    caver.el.style.transform = `translate(${L.rope.x}px,${at.toFixed(1)}px)`;
    helmet.x = L.rope.x + caver.lamp.x; helmet.y = at + caver.lamp.y;
    light(interlock.power);
    clock((y - start) / scale, at, caver.sway);
    return moving || alive || y !== goal;
  },
});

let lit = -1;
function light(power: number) {
  if (power === lit) return;
  lit = power;
  helmet.color = [HELMET[0] * power, HELMET[1] * power, HELMET[2] * power];
  caver.el.style.setProperty('--power', String(power));
  caver.el.classList.toggle('dim', power < 1);
  caver.el.classList.toggle('stuck', interlock.stopped);
}

function clock(s: number, at: number, sway: number) {
  const L = stage.layout, on = s > 0 && s <= total;
  if (on !== tag.classList.contains('on')) tag.classList.toggle('on', on);
  if (!on) return;
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  let i = 0, end = seconds[0];
  while (s > end && i < seconds.length - 1) end += seconds[++i];
  write(hours, h ? h + ' h ' : ''); write(minutes, m + ' min'); write(doing, interlock.stopped ? STOPPED : DOING[i]);
  if (interlock.stopped !== tag.classList.contains('stopped')) tag.classList.toggle('stopped', interlock.stopped);
  tag.style.transform = `translate(${L.rope.x}px,${at.toFixed(1)}px) rotate(${(sway * .3).toFixed(2)}deg)`;
}
const write = (el: HTMLElement, text: string) => { if (el.textContent !== text) el.textContent = text; };
