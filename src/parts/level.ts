/** How deep you are: a gauge with a tick per level, and a list to jump. */
import { stage } from '../stage';

const nav = document.querySelector<HTMLElement>('#level')!, menu = nav.querySelector('details')!, summary = nav.querySelector('summary')!;
const here = nav.querySelector('.here')!, bead = nav.querySelector<HTMLElement>('.gauge i')!;
const links = [...nav.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')], TICK = 6.1;   // px between two ticks, as in level.css
let tops: number[] = [], current = -1;

stage.add({
  measure() { tops = links.map(a => stage.box(document.querySelector(a.hash)!).y); },
  frame(f) {
    const L = stage.layout, middle = f.y + f.vh * .5;
    // on the summit the corner belongs to the text
    nav.classList.toggle('on', f.y + f.vh - 80 > L.sky);
    nav.classList.toggle('deep', f.y + f.vh - 40 > (L.dark[0] + L.dark[1]) / 2);
    let i = 0;
    while (i < tops.length - 1 && tops[i + 1] <= middle) i++;
    const end = tops[i + 1] ?? L.H - f.vh * .5, part = Math.min(1, Math.max(0, (middle - tops[i]) / (end - tops[i])));
    bead.style.transform = `translateY(${Math.min(tops.length - 1, i + part) * TICK}px)`;
    if (i === current) return;
    current = i;
    here.textContent = links[i].textContent;
    links.forEach((a, n) => n === i ? a.setAttribute('aria-current', 'location') : a.removeAttribute('aria-current'));
  },
});

// Tab goes on into the page, or out of it: the list must not stay open over the text. Asked after the key, when the focus has
// moved; the focusout event would also close it in Safari before a click on one of its links arrives.
nav.addEventListener('keydown', e => { if (e.key === 'Tab') setTimeout(() => { if (!nav.contains(document.activeElement)) menu.open = false; }); });
menu.addEventListener('click', e => { if ((e.target as Element).closest('a')) menu.open = false; });
addEventListener('keydown', e => { if (e.key === 'Escape' && menu.open) { menu.open = false; summary.focus(); } });
addEventListener('pointerdown', e => { if (!nav.contains(e.target as Node)) menu.open = false; });
