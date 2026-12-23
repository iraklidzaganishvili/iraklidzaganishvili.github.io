/** The people. Drawn as strokes with an ink line under them so they match the rest of the cut. */
import { LIGHTS, markup, STANDING } from './parts/caver-body';
import { GREETING } from './parts/caver-poses';

const NS = 'http://www.w3.org/2000/svg';
const svg = (cls: string, box: string, html: string) => { const s = document.createElementNS(NS, 'svg'); s.setAttribute('class', cls); s.setAttribute('viewBox', box); s.setAttribute('aria-hidden', 'true'); s.innerHTML = html; return s; };
const limb = (d: string, w: number, c: string, ink = '#1c1512') => `<path d="${d}" fill="none" stroke="${ink}" stroke-width="${w + 2.6}" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

const COATS = ['#c4402a', '#e0a12e', '#2c7288', '#d8643a', '#4f7f52', '#8a4560'], PACKS = ['#2c7288', '#c4402a', '#e0a12e', '#5b4a63', '#d8643a', '#4f7f52', '#33505c'];
/**
 * One of the group on the ridge, walking to the right, feet at the bottom middle of the box.
 * The two pairs of legs take turns (see `step` in the styles); standing still only the first pair shows.
 */
export const walker = (i: number) => {
  const coat = COATS[(i * 5 + 1) % 6], pack = PACKS[(i * 3) % 7], hat = i % 4 === 1 ? '#f3efe2' : COATS[(i * 2 + 2) % 6], lean = [0, 1.4, 0.6, 1.8][i % 4], beat = `style="animation-delay:-${(i * 0.37) % 1.1}s"`;
  const line = (d: string, w: number, c: string) => limb(d, w, c, '#17303c').replace(`stroke-width="${w + 2.6}"`, `stroke-width="${w + 2.2}"`), leg = (d: string) => line(d, 2.6, '#34434d');
  return svg('walker', '0 0 26 48', `
    <g class="b" opacity="0" ${beat}>${leg('M12 29 L11.4 37 L12.4 46')}${leg('M12.6 29 L15.4 36.6 L14.6 45.4 L16.4 46')}</g>
    <g class="a" ${beat}>${leg('M12 29 L9.6 37 L6.8 45.2')}${leg('M12.6 29 L16.8 36.4 L18.2 46 L20 46')}</g>
    <path d="M${4.6 + lean * 0.6} 16.6 q-.6 -2.4 2 -2.6 h3 l1.6 12.6 h-4.6 q-2 0 -2 -2z" fill="${pack}" stroke="#17303c" stroke-width="1.2" stroke-linejoin="round"/>
    ${line(`M${12.4 + lean} 16 L12.2 27.6`, 6, coat)}
    ${i % 3 === 2 ? line(`M${12.6 + lean} 17 L15.4 23.4 L13 27`, 2.4, coat) : `<path d="M20.6 21 L${21.6 + (i % 2)} 46" stroke="#17303c" stroke-width="1.1" fill="none"/>${line(`M${12.6 + lean} 17 L16 22.6 L20.6 21.6`, 2.4, coat)}`}
    <circle cx="${13.6 + lean * 1.5}" cy="8.4" r="3.7" fill="#dfae86" stroke="#17303c" stroke-width="1.1"/>
    <path d="M${9.3 + lean * 1.5} 8.2 a4.4 4.6 0 0 1 8.7 -1.4 z" fill="${hat}" stroke="#17303c" stroke-width="1.1" stroke-linejoin="round"/>${i % 5 === 0 ? `<circle cx="${12.8 + lean * 1.5}" cy="2.6" r="1.5" fill="${hat}" stroke="#17303c" stroke-width=".9"/>` : ''}`);
};

/* The people at the camp. They come as markup, because the camp is one picture (src/world/camp-scene.ts) and the lake
   mirrors all of it. The ground under each of them is y 0; one unit is one unit of the climber above, so they match. */
const SKIN = '#d9a67c', LIT = '#ffd596';
/** the edge of a limb that catches the light of the stove */
const rim = (d: string, w = 1.5, o = .85) => `<path d="${d}" fill="none" stroke="${LIT}" stroke-width="${w}" stroke-linecap="round" opacity="${o}"/>`;

/** One of the group on a rolled mat, the stove at the right. `coat` from dark to light, `pose`: a mug in the hands, or the hands held to the fire. */
export const camper = (coat: [string, string, string], hat: string, legs: string, pose: 'mug' | 'fire') => {
  const [shade, body, bright] = coat, back = pose === 'mug' ? 0 : -2.5;
  return `
  <rect x="-17" y="-12.6" width="28" height="12.6" rx="6.3" fill="#7d8a55" stroke="#1c1512" stroke-width="1.4"/><path d="M5 -9.4a3.4 3.4 0 1 1 -.2 6.2M-10 -12v12M-5 -12.4v12.4" fill="none" stroke="#1c1512" stroke-width="1"/>
  ${limb('M-2 -17 L19 -27 L24 -4 L31 -3', 6.4, '#2d2b33')}
  ${limb('M-1 -16 L14 -23 L17 -4 L25 -3', 7.2, legs)}${limb('M17.5 -3.4 L25 -2.8', 5.4, '#3a2f2a')}
  ${rim('M16.8 -21.5 L20.4 -7', 1.4, .7)}${rim('M2 -20 L13 -25.6', 1.3, .55)}
  ${pose === 'mug' ? limb(`M4 -38 L16 -30 L25 -36`, 4.6, shade) : limb(`M${3 + back} -39 L15 -33 L28 -31`, 4.6, shade)}
  ${limb(`M-3 -19 L${1.5 + back} -41`, 13, body)}<path d="M-8.4 -18 L${-4.6 + back} -43" stroke="#1c1512" stroke-width="4" opacity=".34" stroke-linecap="round"/>
  ${rim(`M${8 + back} -40 L4.4 -22`, 1.8, .8)}
  ${pose === 'mug' ? limb(`M0 -39 L7 -26.5 L21 -33`, 5, bright) : limb(`M${-1 + back} -40 L8 -29.5 L23 -27`, 5, bright)}
  ${pose === 'mug' ? `<rect x="20.6" y="-40.4" width="7.4" height="8.4" rx="1.2" fill="#d7dbd9" stroke="#1c1512" stroke-width="1.2"/><circle cx="22" cy="-33.4" r="2.3" fill="${SKIN}" stroke="#1c1512" stroke-width="1"/>`
    : `<circle cx="29.4" cy="-31.2" r="2.2" fill="${SKIN}" stroke="#1c1512" stroke-width="1"/><circle cx="24.6" cy="-27" r="2.3" fill="${SKIN}" stroke="#1c1512" stroke-width="1"/>`}
  <circle cx="${4.6 + back}" cy="-53.2" r="6" fill="${SKIN}" stroke="#1c1512" stroke-width="1.3"/>${rim(`M${8.8 + back} -56.4 a5 5 0 0 1 -1 7`, 1.7, .9)}
  <path d="M${-2.6 + back} -53 c-.6 -7.4 4 -9.6 7.4 -9.4 c4 .2 6.6 3 6.4 7.4 z" fill="${hat}" stroke="#1c1512" stroke-width="1.3" stroke-linejoin="round"/><circle cx="${3.6 + back}" cy="-63.6" r="2" fill="${hat}" stroke="#1c1512" stroke-width="1.1"/>`;
};

/** The caver off the rope, which hangs at x 0: one hand still on it, the other one up for the two at the stove. Until here he is the figure of parts/caver.ts. */
export const arrived = () => `<g transform="translate(0 ${-STANDING})">${LIGHTS}${markup(GREETING, { ground: STANDING, waves: true })}</g>`;
