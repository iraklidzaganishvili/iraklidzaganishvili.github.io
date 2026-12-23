/** The demo robot in the yellow layer lifts its arm once when the lamp, the pointer or a finger comes to it. */
import { stage, type Rect } from '../stage';
import { robot } from './layers-robot-drawing';

const figure = document.querySelector<HTMLElement>('.robot')!, drawing = robot();
figure.append(drawing);
let box: Rect = { x: 0, y: 0, w: 0, h: 0 }, near = false;

// it can wave again when the arm is down and the light has gone away
drawing.addEventListener('animationend', e => { if ((e.target as Element).matches('.shoulder')) drawing.classList.remove('waves'); });

stage.add({
  measure() { box = stage.box(figure); },
  frame(f) {
    if (stage.reduced || !stage.seen(f, box, 0)) return;
    const dx = Math.max(box.x - f.lamp.x, 0, f.lamp.x - box.x - box.w), dy = Math.max(box.y - f.lamp.y, 0, f.lamp.y - box.y - box.h);
    const now = Math.hypot(dx, dy) < (near ? 60 : 10);
    if (now && !near) drawing.classList.add('waves');
    near = now;
  },
});
