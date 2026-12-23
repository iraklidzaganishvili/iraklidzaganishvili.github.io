/**
 * The app: three screenshots as slabs in the blue rock. One lies deep in a niche, one stands out of the wall, one lies just
 * under the surface. In a narrow window they stand in one long slot and slide sideways, which is the browser's own scrolling.
 * The slabs are plain linked images; this only cuts their edges and draws the rock around them.
 */
import { stage } from '../stage';
import { chiselled, drawing, fill, line, shift, type Point } from './layers-ink';

const INK = '#0f1f28', SHADE = '#1b2d38', SIDE = '#263c49', LIT = '#7f9aa8', CAST = 'rgb(15 30 39 / .5)';

const figure = document.querySelector<HTMLElement>('.screens')!, row = figure.querySelector<HTMLElement>('.slabs')!;
const slabs = [...row.querySelectorAll<HTMLElement>('.slab')].map((el, i) => {
  const over = drawing('edge');
  el.append(over);
  return { el, over, image: el.querySelector('img')!, seed: 11 + i * 7 };
});
const slot = drawing('slot');
figure.prepend(slot);

/** How far a slab stands out of the wall in px, or lies in it when negative. */
const DEPTH = [-11, 9, -6], DEPTH_IN_SLOT = [5, 5, 5];

/** Seen from the lower right with the light from the upper left: a niche shows its left and upper wall, a block its right and lower side. */
function cut(w: number, h: number, depth: number, seed: number): { face: Point[]; svg: string } {
  const d = Math.abs(depth), corners: Point[] = [[0, 0], [w, 0], [w, h], [0, h]];
  const face = chiselled(corners, 1.5, 17, seed);
  if (depth < 0) {
    const mouth = chiselled([[-d, -d], [w, -d], [w, h], [-d, h]], 1.8, 19, seed + 1);
    return {
      face,
      svg: fill([[-d, -d], [w, -d], [w, 0.8], [0, 0.8]], SHADE) + fill([[-d, -d], [0.8, 0], [0.8, h], [-d, h]], SIDE)
        + line(shift(face.filter(([x, y]) => x > w - 3 || y > h - 3), 2.2, 2.2), 1.7, LIT)
        + line([[-d, -d], [0, 0]], 1.5, INK) + line([[0, h], [0, 0], [w, 0]], 1.5, INK) + line(mouth, 2.4, INK, { closed: true }),
    };
  }
  const block = chiselled([[0, 0], [w, 0], [w + d, d], [w + d, h + d], [d, h + d], [0, h]], 1.2, 19, seed + 1);
  return {
    face,
    svg: fill([[w, 6], [w + d + 7, d + 10], [w + d + 7, h + d + 8], [d + 10, h + d + 8], [6, h], [w, h]], CAST)
      + fill([[w - 0.8, 0], [w + d, d], [w + d, h + d], [w - 0.8, h]], SIDE) + fill([[0, h - 0.8], [w, h - 0.8], [w + d, h + d], [d, h + d]], SHADE)
      + line([[w, 0], [w, h], [0, h]], 1.5, INK) + line([[w, h], [w + d, h + d]], 1.5, INK)
      + line(block, 2.4, INK, { closed: true }) + line([[1.6, h - 2], [1.6, 1.6], [w - 2, 1.6]], 1.4, LIT),
  };
}

stage.add({
  measure(L) {
    const inSlot = getComputedStyle(row).display === 'flex';      // layers.css decides at which width
    const depths = inSlot ? DEPTH_IN_SLOT : DEPTH;
    slabs.forEach(({ el, over, image, seed }, i) => {
      const { face, svg } = cut(el.clientWidth, el.clientHeight, depths[i], seed);
      image.style.clipPath = `polygon(${face.map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join()})`;
      over.innerHTML = svg;
    });

    if (!inSlot) { slot.innerHTML = ''; return; }
    // the slot runs on past the right edge of the window
    const w = L.W - stage.box(figure).x + 20, h = row.offsetHeight, d = 9;
    const mouth = chiselled([[-d, 0], [w, 0], [w, h], [-d, h]], 2.2, 23, 5);
    slot.innerHTML = fill(mouth, '#283f4d') + fill([[-d, 0], [w, 0], [w, d], [0, d]], SHADE) + fill([[-d, 0], [0, d], [0, h], [-d, h]], '#22343f')
      + line([[0, h], [0, d], [w, d]], 1.4, INK) + line([[-d, 0], [0, d]], 1.4, INK)
      + line(shift(mouth.filter(p => p[1] > h - 4), 0, 2.4), 1.7, LIT) + line(mouth, 2.4, INK, { closed: true });
  },
});
