/** The summit: the words in the sky, the mountain that is drawn below them, and the people on the ridge. */
import { stage as core } from '../stage';
import { arrive } from './arrival';
import { placeHikers } from './hikers';

const stage: typeof core & { quiet?(until: Promise<unknown>): void } = core;
const results = document.querySelector('.results')!;
let arrival: Promise<void> | null = null;

stage.add({
  measure(L) {
    const b = stage.box(results);
    L.sky = b.y + b.h;
    // the other parts have not measured yet, and the drawing needs what they find
    queueMicrotask(() => {
      arrival = arrive(stage.layout) ?? arrival;
      // the lamp and the pieces from the dark would land in the middle of a stroke; they can wait, unless somebody goes there
      if (arrival) stage.quiet?.(Promise.race([arrival, new Promise(go => { addEventListener('scroll', go, { once: true }); setTimeout(go, 3000); })]));
    });
  },
  drawn(d) {
    const group = placeHikers(d.trail, stage.layout);
    if (!arrival) return;
    group.classList.add('waiting');
    arrival.then(() => { group.classList.replace('waiting', 'rising'); arrival = null; });
  },
});
