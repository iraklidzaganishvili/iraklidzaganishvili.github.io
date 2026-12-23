/** The people. Drawn as strokes with an ink line under them so they match the rest of the cut. */
const NS = 'http://www.w3.org/2000/svg';
const svg = (cls: string, box: string, html: string) => { const s = document.createElementNS(NS, 'svg'); s.setAttribute('class', cls); s.setAttribute('viewBox', box); s.setAttribute('aria-hidden', 'true'); s.innerHTML = html; return s; };
const limb = (d: string, w: number, c: string, ink = '#1c1512') => `<path d="${d}" fill="none" stroke="${ink}" stroke-width="${w + 2.6}" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

/**
 * A caver on a single rope, seen from the side, tackle bag hanging below. Two things can change (see shaft.css): his
 * lamp, `.glow` and `.bulb`, and what he does with his free arm, `.brake` on the rope or `.puzzled` at his helmet.
 */
export const climber = () => svg('climber', '0 0 84 104', `
  <defs><radialGradient id="glow"><stop offset="0" stop-color="#fff3c9" stop-opacity=".95"/><stop offset=".3" stop-color="#ffdf96" stop-opacity=".5"/><stop offset="1" stop-color="#ffc766" stop-opacity="0"/></radialGradient></defs>
  <g class="body">
  <path d="M33 56 C31 68 30 74 30 80" fill="none" stroke="#1c1512" stroke-width="1.6"/>
  ${limb('M30 83 L30 97', 9, '#3d7f97')}<path d="M25.6 88h8.8" stroke="#e9ecea" stroke-width="1.4"/>
  ${limb('M35 55 L52 63 L50 80 L56 81', 6, '#a83a26')}
  ${limb('M34 55 L55 56 L60 73 L66 73', 6.6, '#c9472f')}
  ${limb('M29 34 L33 54', 11.5, '#c9472f')}<path d="M27.5 49.5 L40 52.5" stroke="#1c1512" stroke-width="3.2"/><path d="M30 44l8-2" stroke="#e8b84a" stroke-width="2.2"/>
  <g class="brake">${limb('M30 36 L27 50 L41 60', 4.6, '#c9472f')}</g>
  <path d="M39 54 L42 49" stroke="#1c1512" stroke-width="2"/><rect x="39.4" y="43" width="5.2" height="9" rx="1.6" fill="#d7dbd9" stroke="#1c1512" stroke-width="1.2"/>
  ${limb('M31 35 L40 40 L42 28', 4.6, '#d65a3c')}
  <g class="head">
    <circle cx="31" cy="23.5" r="5.6" fill="#d9a67c" stroke="#1c1512" stroke-width="1.3"/>
    <path d="M23.4 22.5 a8 8 0 0 1 15.2 -2.4 l.6 2.6 z" fill="#f1efe6" stroke="#1c1512" stroke-width="1.4" stroke-linejoin="round"/><rect class="bulb" x="36.6" y="17" width="4" height="4.6" rx="1" fill="#fff2c4" stroke="#1c1512" stroke-width="1"/>
  </g>
  <g class="puzzled">${limb('M29 36 L17 32 L23 18.500', 4.6, '#c9472f')}</g>
  </g>
  <circle class="glow" cx="39.500" cy="19" r="17" fill="url(#glow)"/>`);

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

const STEEL = '#aebcc0', PALE = '#dbe0dd', RUBBER = '#46555e', RED = '#c9472f', BRASS = '#e8b84a', DARK = '#1c1512';

/** A wheel with rollers around it. `turn` in degrees, so no two stand the same way. */
const wheel = (x: number, y: number, r: number, turn: number) => {
  const rollers = Array.from({ length: 9 }, (_, i) => {
    const a = i * 40 * Math.PI / 180, b = a + 0.34, p = (q: number, l: number) => `${(Math.cos(q) * l).toFixed(1)} ${(Math.sin(q) * l).toFixed(1)}`;
    return `<path d="M${p(a, r - 1.5)}L${p(b, r * 0.6)}" stroke="${DARK}" stroke-width="1.5"/>`;
  });
  return `<g transform="translate(${x} ${y}) rotate(${turn})">
    <circle r="${r}" fill="${RUBBER}" stroke="${DARK}" stroke-width="2.2"/>${rollers.join('')}
    <circle r="${r * 0.56}" fill="${STEEL}" stroke="${DARK}" stroke-width="1.5"/>
    <path d="M0 ${-r * 0.5}V${r * 0.5}M${-r * 0.5} 0H${r * 0.5}" stroke="${DARK}" stroke-width="1.3"/>
    <circle r="${r * 0.2}" fill="${BRASS}" stroke="${DARK}" stroke-width="1.3"/>
  </g>`;
};

/** A steel channel with a row of holes, from the origin along x. */
const channel = (length: number, w: number, color: string) => {
  const holes = Array.from({ length: Math.floor((length - 12) / 11) }, (_, i) => `<circle cx="${12 + i * 11}" r="1.7"/>`);
  return `${limb(`M0 0H${length}`, w, color, DARK)}<path d="M1 ${-w * 0.3}H${length - 1}" stroke="#fff" stroke-opacity=".35" stroke-width="1.2"/><g fill="${DARK}">${holes.join('')}</g>`;
};

/**
 * The team's demo robot, half of it still in the rock. Behind it is the hollow it was dug out of; what the rock still
 * covers is dotted, as in a drawing of a find. The arm rests on the stone. With the class `waves` it lifts once and
 * comes down again (the movement is in styles/layers.css).
 */
export const robot = () => {
  const roof = 'M8 144L3 127L14 109L36 101L57 103L80 82L103 71L117 44L139 24L150 2L176 -9L204 -25L246 -27L280 -21L312 -26L338 -8L349 22L345 54L355 88L349 121L354 150L346 170';
  const stone = 'L322 175L300 171L276 178L250 181L228 176L206 179L186 170L164 172L144 163L122 165L102 156L82 159L60 150L36 153L8 144';
  const chassis = 'M88 138H236V158H88z', tilt = 'rotate(-12 160 160)';
  return svg('dig', '0 -34 360 254', `
    <clipPath id="dug-out"><path d="${roof}${stone}z"/></clipPath>
    <path d="${roof}${stone}z" fill="#8a6635"/>
    <g clip-path="url(#dug-out)">
      <path d="${roof}${stone}V260H8z" fill="#bb9150" transform="translate(9 9)"/>
      <path d="${roof}" transform="translate(9 9)" fill="none" stroke="${DARK}" stroke-opacity=".45" stroke-width="1.2"/>
      ${wheel(45, 158, 23, 14)}
      <g transform="${tilt}">
        <path d="M150 128C158 104 172 122 184 96" fill="none" stroke="${DARK}" stroke-width="3.6"/><path d="M150 128C158 104 172 122 184 96" fill="none" stroke="${RED}" stroke-width="1.8"/>
        <path d="M146 122C150 92 170 104 183 82" fill="none" stroke="${DARK}" stroke-width="3.6"/><path d="M146 122C150 92 170 104 183 82" fill="none" stroke="${BRASS}" stroke-width="1.8"/>
        <path d="M112 120C104 106 96 112 92 98l-4-4m4 4l3-6" fill="none" stroke="${DARK}" stroke-width="1.6"/>
        <g transform="translate(190 140) rotate(-90)">${channel(82, 9, STEEL)}</g>
        <path d="M190 134L160 138M190 118L168 138" stroke="${DARK}" stroke-width="2.6"/>
        <rect x="179" y="41" width="22" height="14" rx="2.5" fill="#3d7f97" stroke="${DARK}" stroke-width="1.6"/><circle cx="202" cy="48" r="4.6" fill="${PALE}" stroke="${DARK}" stroke-width="1.5"/><circle cx="203.4" cy="48" r="1.7" fill="${DARK}"/>
        <rect x="104" y="117" width="48" height="21" rx="2.5" fill="#34434d" stroke="${DARK}" stroke-width="1.8"/>
        <path d="M110 131h5m3 0h5m3 0h5" stroke="${STEEL}" stroke-width="3"/><circle class="led" cx="144" cy="124" r="2.8" fill="#77868c" stroke="${DARK}" stroke-width="1"/>
        ${wheel(112, 170, 25, 5)}${wheel(208, 170, 25, 27)}
        <path d="${chassis}" fill="#3d7f97" stroke="${DARK}" stroke-width="2.2" stroke-linejoin="round"/>
        <path d="M91 142.5H233" stroke="#fff" stroke-opacity=".3" stroke-width="1.4"/>
        <g fill="${DARK}">${Array.from({ length: 12 }, (_, i) => `<circle cx="${98 + i * 11.6}" cy="150" r="1.8"/>`).join('')}</g>
      </g>
    </g>
    <clipPath id="in-stone"><path d="M346 172${stone}V250H346z"/></clipPath>
    <g clip-path="url(#in-stone)"><g fill="none" stroke="${DARK}" stroke-opacity=".6" stroke-width="1.7" stroke-linecap="round" stroke-dasharray=".1 4.6">
      <circle cx="45" cy="158" r="23"/>
      <g transform="${tilt}"><circle cx="112" cy="170" r="25"/><circle cx="208" cy="170" r="25"/><path d="${chassis}"/></g>
    </g></g>
    <path d="M346 170${stone}" fill="none" stroke="#f6e3b4" stroke-width="1.8" transform="translate(1.5 3)"/>
    <path d="${roof}${stone}z" fill="none" stroke="${DARK}" stroke-width="2.4" stroke-linejoin="round"/>
    <path d="M80 82L70 72L70 62M338 -8L350 -17M164 172L170 186L165 196M276 178L284 191" fill="none" stroke="${DARK}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>
    <g transform="translate(175 62.5)"><g class="shoulder">
      ${channel(82, 10, RED)}<circle r="8" fill="${BRASS}" stroke="${DARK}" stroke-width="1.8"/><circle r="2.4" fill="${DARK}"/>
      <g transform="translate(82 0)"><g class="elbow">
        ${channel(60, 7.6, RED)}
        <g transform="translate(62 0)">
          <g class="finger a">${limb('M0 -2L9 -10L22 -6', 3.8, PALE, DARK)}</g>
          <g class="finger b">${limb('M0 2L9 10L22 6', 3.8, PALE, DARK)}</g>
          <circle r="5" fill="${STEEL}" stroke="${DARK}" stroke-width="1.6"/>
        </g>
        <circle r="6.6" fill="${BRASS}" stroke="${DARK}" stroke-width="1.7"/><circle r="2" fill="${DARK}"/>
      </g></g>
    </g></g>`);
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

/** The caver off the rope, which hangs at x 0: one hand still on it, the other one up for the two at the stove. */
export const arrived = () => `
  ${limb('M-15 -19 L-15 -7', 9, '#3d7f97')}<path d="M-19.4 -15h8.8" stroke="#e9ecea" stroke-width="1.4"/>
  ${limb('M13 -36 L9.4 -19 L8.4 -3 L14.4 -2.6', 6.6, '#a83a26')}${limb('M8.8 -3 L14.6 -2.6', 5.4, '#3a2f2a')}
  ${limb('M15 -36 L20.6 -19.6 L19.6 -3 L27 -2.6', 7, '#c9472f')}${limb('M20.4 -3 L27 -2.6', 5.4, '#3a2f2a')}
  ${limb('M13.4 -38 L15.4 -59', 11.5, '#c9472f')}<path d="M7.4 -42.4 L21 -41" stroke="#1c1512" stroke-width="3.2"/><path d="M10 -48.6l9 -.6" stroke="#e8b84a" stroke-width="2.2"/>
  ${limb('M12.4 -58.6 L5.4 -49 L0 -60', 4.6, '#c9472f')}
  ${limb('M17.6 -58.6 L27 -56.4', 4.6, '#d65a3c')}<g class="wave" style="transform-origin:27px -56.4px">${limb('M27 -56.4 L31 -71', 4.6, '#d65a3c')}<circle cx="31.6" cy="-73.6" r="2.4" fill="${SKIN}" stroke="#1c1512" stroke-width="1.1"/></g>
  <g transform="translate(-13.6 -94.6)"><circle cx="31" cy="23.5" r="5.6" fill="${SKIN}" stroke="#1c1512" stroke-width="1.3"/>
  <path d="M23.4 22.5 a8 8 0 0 1 15.2 -2.4 l.6 2.6 z" fill="#f1efe6" stroke="#1c1512" stroke-width="1.4" stroke-linejoin="round"/><rect x="36.6" y="17" width="4" height="4.6" rx="1" fill="#fff2c4" stroke="#1c1512" stroke-width="1"/></g>`;
