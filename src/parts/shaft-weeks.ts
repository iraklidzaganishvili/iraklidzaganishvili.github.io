/**
 * The rope of the 3 to 4 weeks by hand, uncoiled where there is room to hang it up beside the text: this file
 * asks for the room and puts the two labels to it, src/world/weeks.ts says how it hangs and draws it. The text of the
 * review says the same in words, so the labels are only for the eye.
 */
import { stage } from '../stage';
import { hangWeeks } from '../world/weeks';

const label = (text: string) => { const p = document.createElement('p'); p.textContent = text; return p; };
const labels = document.createElement('div'), byHand = label('3 to 4 weeks by hand'), now = label('10 minutes');
labels.className = 'weeks';
labels.ariaHidden = 'true';
labels.append(byHand, now);
stage.world.append(labels);

// a small lamp left burning in there, so the rope is seen wherever the pointer is
const glow = stage.light({ x: 0, y: 0, z: 150, r: 0, color: [0.86, 0.7, 0.48], shadow: false });

stage.add({
  measure(L) {
    const weeks = L.weeks = hangWeeks(L);
    labels.hidden = !weeks;
    document.querySelector('#rope-of-weeks')!.textContent = weeks ? 'hangs on the right, one loop for each working day' : 'is in the coil on the left';
    glow.r = weeks ? 540 : 0;
    if (!weeks) return;
    const { x0, x1, top, bottom, words, red } = weeks;
    glow.x = (x0 + x1) / 2; glow.y = bottom - 230;
    byHand.style.translate = `${words.x}px ${words.y}px`;
    now.style.translate = `${red.x + 17}px ${red.y + 2}px`;
    // nothing grows into the rope, and the lamp stays low on the words, but not on the red piece beside them
    L.calm.push({ x: x0, y: top - 40, w: x1 - x0, h: bottom - top + 60, dim: false });
    for (const p of [byHand, now]) L.calm.push({ ...stage.box(p), dim: true, reach: p === now ? 34 : 70 });
  },
});
