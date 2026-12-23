/**
 * The camp as one picture: tent, stove, two people, and the gear where the rope ends. It is SVG and not part of the painted
 * rock, for two reasons: fire makes its own light, so the lamp must not darken it, and the lake needs the same picture to mirror.
 * Everything is in page coordinates; the ground comes from camp-ground.ts.
 */
import { arrived, camper } from '../figures';
import { bank, places } from './camp-ground';
import type { Layout } from './geom';

export interface Scene { top: number; height: number; markup: string }

const INK = '#1c1512';
const shape = (d: string, fill: string, line = 1.5, more = '') => `<path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="${line}" stroke-linejoin="round" stroke-linecap="round" ${more}/>`;
const line = (d: string, color: string, width: number, more = '') => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" ${more}/>`;
const shadow = (x: number, half: number) => `<ellipse cx="${x}" cy="1" rx="${half}" ry="3.4" fill="#140a05" opacity=".5"/>`;
/** a rope as in world/rope.ts: dark edge, sheath, and the fleck woven into it */
const cord = (d: string, w: number) => line(d, INK, w + 2) + line(d, '#eef0ea', w) + line(d, '#3f8fb0', w * .8, 'stroke-dasharray="3 6" style="stroke-linecap:butt"');

const DEFS = `<defs>
  <radialGradient id="c-tent" gradientUnits="userSpaceOnUse" cx="-26" cy="-22" r="150"><stop offset="0" stop-color="#fff1bd"/><stop offset=".22" stop-color="#ffcf6b"/><stop offset=".52" stop-color="#f1922f"/><stop offset=".8" stop-color="#c75a20"/><stop offset="1" stop-color="#8d3a19"/></radialGradient>
  <linearGradient id="c-door" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd67e"/><stop offset=".55" stop-color="#fff3cb"/><stop offset="1" stop-color="#ffe2a0"/></linearGradient>
  <radialGradient id="c-halo"><stop offset="0" stop-color="#ffc368" stop-opacity=".5"/><stop offset=".45" stop-color="#ff9d3c" stop-opacity=".16"/><stop offset="1" stop-color="#ff8a2a" stop-opacity="0"/></radialGradient>
  <radialGradient id="c-white"><stop offset="0" stop-color="#fff"/><stop offset=".25" stop-color="#eaf5ff" stop-opacity=".7"/><stop offset="1" stop-color="#d8ecff" stop-opacity="0"/></radialGradient>
  <radialGradient id="c-bulb"><stop offset="0" stop-color="#fff"/><stop offset=".25" stop-color="#fffbe6" stop-opacity=".75"/><stop offset="1" stop-color="#fff3c4" stop-opacity="0"/></radialGradient>
  <linearGradient id="c-beam" gradientUnits="userSpaceOnUse" x1="16" y1="0" x2="330" y2="0"><stop offset="0" stop-color="#f1f8ff" stop-opacity=".5"/><stop offset=".3" stop-color="#e6f2ff" stop-opacity=".17"/><stop offset="1" stop-color="#e6f2ff" stop-opacity="0"/></linearGradient>
</defs>`;

/** A dome tent, 250 wide and 120 high, its door open towards the lake. */
const tent = () => `
  <ellipse class="glow" cx="-10" cy="-46" rx="230" ry="150" fill="url(#c-halo)"/>
  ${shadow(2, 136)}
  ${line('M-92 -66 L-150 0 M104 -58 L160 0', '#e9dcc0', 1.5)}${line('M-150 -5 l-4 7 M160 -5 l4 7', '#c8ced0', 2.4)}
  ${shape('M-124 0 C-116 -46 -78 -104 -10 -120 C62 -114 112 -58 128 0 Z', 'url(#c-tent)', 2.2)}
  ${/* what stands inside shows through the cloth */ ''}
  <path d="M60 -3 C56 -26 60 -40 72 -42 C86 -42 92 -28 91 -3 Z M34 -3 c0 -10 6 -13 12 -13 s12 3 12 13z" fill="#7c2f10" opacity=".34"/>
  ${line('M-10 -120 C34 -98 76 -50 84 0', '#8f3d16', 1.7, 'opacity=".85"')}${line('M-10 -120 C-60 -96 -92 -48 -98 0', '#8f3d16', 1.7, 'opacity=".85"')}
  ${line('M-108 -40 C-60 -52 -40 -54 -34 -54 M24 -60 C60 -56 92 -48 113 -40', '#a04a1c', 1.1, 'opacity=".5"')}
  ${shape('M-10 -119 C-46 -84 -66 -36 -72 0 L46 0 C42 -44 24 -88 -10 -119 Z', '#f6ab42', 1.6)}
  ${shape('M-14 -96 C-36 -64 -45 -28 -47 0 L19 0 C17 -36 7 -70 -14 -96 Z', 'url(#c-door)', 1.6)}
  ${/* the sleeping bags, and the lamp under the roof */ ''}
  <path d="M-46 0 C-45 -9 -38 -13 -30 -11 C-22 -15 -12 -12 -8 -8 C2 -12 14 -10 18 0 Z" fill="#d98a3a" stroke="#8f4d1c" stroke-width="1.1"/><path d="M-30 -11 C-27 -8 -27 -4 -28 0" fill="none" stroke="#8f4d1c" stroke-width="1"/>
  ${line('M-14 -94 V-80', '#8f4d1c', 1.1)}<circle cx="-14" cy="-75" r="5" fill="#fff" stroke="#8f4d1c" stroke-width="1"/><circle class="glow" cx="-14" cy="-75" r="26" fill="url(#c-bulb)"/>
  ${/* the door, rolled to the side */ ''}
  ${shape('M-14 -97 C6 -72 17 -36 19 -2 C22 1 27 1 29 -3 C26 -38 12 -76 -9 -101 C-12 -103 -16 -100 -14 -97 Z', '#d9782a', 1.4)}${line('M10 -64 l7 -4 M19 -32 l8 -2', INK, 1.4)}
  ${line('M-122 -7 C-114 -44 -80 -96 -24 -114', '#ffdf9c', 1.8, 'opacity=".55"')}`;

/** A gas stove with a pot on it. The flame is one group, so it can be moved. */
const stove = () => `
  <circle class="glow" cx="0" cy="-16" r="104" fill="url(#c-halo)"/>${shadow(0, 13)}
  ${shape('M-6.5 0 V-9 C-6.5 -11.4 -4.4 -12 0 -12 C4.4 -12 6.5 -11.4 6.5 -9 V0 Z', '#4f93a8', 1.3)}${line('M-6 -5 H6', '#e9ecea', 1.3)}
  ${line('M0 -12 V-15 M-9 -23 L-3 -15 H3 L9 -23', '#c8ced0', 1.6)}
  <g class="fire" style="transform-origin:0 -15px"><path d="M-6.4 -15 C-9 -20 -5.6 -22 -5 -26 C-2.6 -24 -2 -22 -1.6 -21 C-1 -25 .6 -26 1 -29 C3.6 -26 3.6 -23 4 -21.6 C5 -23 5.6 -24 6 -25 C8.4 -21 8 -18 6 -15 Z" fill="#ffb23e"/><path d="M-4 -15 C-5 -18 -2.6 -19 -2 -22 C0 -20 .6 -21 1 -24 C3 -21 4.6 -18 3.6 -15 Z" fill="#fff3c4"/></g>
  ${shape('M-12 -24 H12 L11 -39 H-11 Z', '#aab3b5', 1.4)}${shape('M-12.6 -39 H12.6 L10 -42.4 H-10 Z', '#c8ced0', 1.2)}<circle cx="0" cy="-43.6" r="1.6" fill="${INK}"/>${line('M12 -34 h9', INK, 2.2)}
  ${line('M-10.4 -26 H10.4', '#ffcf8a', 2, 'opacity=".9"')}
  <g class="steam">${line('M-3 -47 C-7 -54 1 -58 -3 -66 C-6 -72 -1 -76 -2 -80', '#fff', 2.2, 'opacity=".2"')}${line('M4 -46 C1 -53 8 -57 4 -64', '#fff', 1.8, 'opacity=".16"')}</g>`;

/** Laid down where the rope ends: a harness with its steel, a second bag. */
const gear = () => `${shadow(2, 34)}
  ${line('M-22 -4 C-20 -13 -4 -14 0 -5 C3 2 -20 4 -22 -4 M-4 -5 C0 -14 16 -13 18 -5 C20 2 -2 3 -4 -5', INK, 5.2)}${line('M-22 -4 C-20 -13 -4 -14 0 -5 C3 2 -20 4 -22 -4 M-4 -5 C0 -14 16 -13 18 -5 C20 2 -2 3 -4 -5', '#d9a13a', 3)}
  ${line('M-18 -9 C-8 -17 8 -17 15 -10', INK, 5)}${line('M-18 -9 C-8 -17 8 -17 15 -10', '#c9472f', 2.8)}
  ${[[14, -3, 18], [20, -5, -24], [27, -3, 60]].map(([x, y, a]) => `<g transform="translate(${x} ${y}) rotate(${a})"><rect x="-2.7" y="-5" width="5.4" height="10" rx="2.7" fill="none" stroke="${INK}" stroke-width="3"/><rect x="-2.7" y="-5" width="5.4" height="10" rx="2.7" fill="none" stroke="#d7dbd9" stroke-width="1.5"/></g>`).join('')}`;

/** A helmet on a stone, its lamp still on. */
const helmet = () => `
  <path d="M16 -29 L330 -92 L330 26 L16 -22 Z" fill="url(#c-beam)"/>${shadow(0, 24)}
  ${shape('M-22 2 C-25 -7 -17 -14 -6 -15 C6 -17 20 -12 22 2 Z', '#8c6a38', 1.6)}${line('M-15 -8 C-9 -12 2 -13 9 -11', '#d8b070', 1.4, 'opacity=".7"')}${line('M-8 -4 l5 2 M7 -6 l5 3', INK, 1)}
  ${shape('M-13 -15 C-14 -27 -7 -33 1 -33 C10 -33 15 -27 15.6 -16 Z', '#f1efe6', 1.6)}${line('M-12.6 -21 C-4 -23.6 6 -23.6 13 -21.6', '#c9472f', 2.6)}${line('M-14 -15 H17', INK, 2.2)}${line('M-6 -14 C-5 -8 3 -8 6 -14', INK, 1.3)}
  <rect x="11" y="-30" width="7" height="8" rx="1.6" fill="#fff" stroke="${INK}" stroke-width="1.3"/><circle cx="18" cy="-26" r="24" fill="url(#c-white)"/>`;

/** A rucksack that leans on the tent. */
const pack = () => `${shadow(0, 17)}${shape('M-13 0 C-16 -14 -14 -32 -8 -38 C-2 -42 8 -40 12 -33 C16 -22 15 -8 14 0 Z', '#2c6a80', 1.6)}
  ${shape('M-10 -34 C-4 -43 8 -42 12 -32 C6 -28 -4 -28 -10 -34 Z', '#3d8aa2', 1.4)}${shape('M-7 -17 H9 V-4 H-7 Z', '#245a6e', 1.2)}${line('M1 -30 V-18', '#e8b84a', 1.8)}${line('M-12 -4 C-14 -16 -12 -28 -8 -34', '#ffcf8a', 1.7, 'opacity=".8"')}`;

export function campScene(L: Layout): Scene {
  const p = places(L), ground = bank(L), { k, tentK } = p, rx = L.rope.x, top = Math.round(L.water - (L.phone ? 190 : 300) * tentK);
  const put = (x: number, size: number, html: string, flip = 1) => `<g transform="translate(${x.toFixed(1)} ${(ground(x) + 1).toFixed(1)}) scale(${(size * flip).toFixed(3)} ${size.toFixed(3)})">${html}</g>`;
  // the climber is 84 units wide in a box of 84 px, on a phone of 44: whoever stands at the rope has his size
  const own = L.phone ? 44 / 84 : 1;
  return { top, height: L.water - top, markup: DEFS
    + put(p.tent, tentK, tent()) + put(p.tent + 116 * tentK, k * 1.05, pack())
    + put(p.stove, k, stove())
    + put(p.left, k, camper(['#1d5163', '#2f7a92', '#4d9cb2'], '#d2452c', '#4a4550', 'mug'))
    + put(p.right, k, camper(['#5b2f45', '#8a4560', '#a9607b'], '#efe0b8', '#3b4a52', 'fire'), -1)
    + put(rx + (L.phone ? 22 : 74) * tentK, L.phone ? k * .8 : k, gear())
    + put(p.helmet, L.phone ? k * .86 : k, helmet())
    + put(rx, own, cord('M0 -12 C0 2 2 5 9 4 C22 2 30 -2 38 1 C47 6 34 8 23 6 C11 4 16 -2 29 -2 C42 -2 50 3 58 2', 3) + `<g class="arrived">${arrived()}</g>`),
  };
}
