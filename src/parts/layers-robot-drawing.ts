/**
 * The team's demo robot, dug out of the rock like the ammonites around it and drawn with the same pen: lines that change
 * their weight, shade made of strokes, and metal that has lain in the ground. What the rock still covers is dashed, as in
 * a drawing of a find. The groups .shoulder, .elbow, .finger and .led are moved by styles/layers.css: with the class
 * `waves` the arm lifts once and comes down again.
 */
import { hash, noise } from '../world/noise';
import { area, chiselled, drawing, fill, line, mark, marks, shift, type Point } from './layers-ink';

const INK = '#1c1512', SHADE = 'rgb(28 21 18 / .62)', SOFT = 'rgb(28 21 18 / .38)';
const STEEL = '#a9b4b3', PALE = '#d3d6cd', RUBBER = '#4b565b', RED = '#bb4a31', BRASS = '#d9a743', BLUE = '#3f7689', BOX = '#3a464c';
const RUST = '#8d4a26', SAND = '#dcba76', WORN = 'rgb(255 246 222 / .5)';
const LINE = 1.75;                                // weight of an outline, about 1.6 px on the page

const at = (x: number, y: number, angle: number, r: number): Point => [x + Math.cos(angle) * r, y + Math.sin(angle) * r];
const each = <T>(count: number, make: (i: number) => T) => Array.from({ length: count }, (_, i) => make(i));

/** A circle by hand. */
const ring = (x: number, y: number, r: number, seed = 0): Point[] => {
  const n = Math.max(10, Math.round(r * 1.7));
  return each(n, i => at(x, y, i / n * Math.PI * 2, r * (1 + (hash(i, seed, 71) - 0.5) * 0.045)));
};
const inked = (points: Point[], color: string, weight = LINE) => fill(points, color) + line(points, weight, INK, { closed: true });

/** A patch of rust: a blot, not a shape. */
const rust = (x: number, y: number, w: number, h: number, seed: number) => {
  const n = 14, blot = each(n, (i): Point => { const a = i / n * Math.PI * 2, r = 0.62 + 0.55 * hash(i, seed, 79); return [x + Math.cos(a) * w * r, y + Math.sin(a) * h * r]; });
  return fill(blot, RUST) + fill(each(5, (i): Point => at(x + w * 1.1, y + h * 0.3, i * 1.26, h * 0.3)), RUST);
};

/** A bolt: a washer, its shade, the head. */
const bolt = (r: number, color = BRASS, seed = 1) => inked(ring(0, 0, r, seed), color, 1.5)
  + marks(each(5, i => mark(at(0, 0, 0.1 + i * 0.32, r * 0.93), at(0, 0, 0.1 + i * 0.32, r * 0.62), 0.42)), SHADE)
  + marks([mark(at(0, 0, 3.4, r * 0.7), at(0, 0, 4.7, r * 0.7), 0.6, r * 0.16)], WORN) + fill(ring(0, 0, r * 0.3, seed + 1), INK);

/** A strip of sheet metal with a row of holes, from the origin along x: the paint is worn off the edges, and rust sits round the bolts. */
function channel(length: number, w: number, color: string, seed: number): string {
  const h = w / 2 + 0.9, body = chiselled([[-h * 0.5, -h], [length + h * 0.5, -h], [length + h * 0.9, 0], [length + h * 0.5, h], [-h * 0.5, h], [-h * 0.9, 0]], 0.55, 9, seed);
  const holes = each(Math.floor((length - 12) / 11), i => 12 + i * 11);
  return fill(body, color)
    + holes.filter(x => hash(x, seed, 72) > 0.5).map(x => rust(x + 1, h * 0.3, 2.6 + 2 * hash(x, seed, 73), h * 0.42, x)).join('')
    // shade along the lower edge
    + marks(each(Math.floor(length / 2.7), i => { const x = 1 + i * 2.7; return mark([x, h * 0.9], [x + 1.6, h * (0.42 - 0.4 * hash(i, seed, 74))], 0.5); }), SHADE)
    + marks(each(Math.floor(length / 13), i => { const x = 2 + i * 13 + hash(i, seed, 75) * 5; return mark([x, -h * 0.62], [x + 5 + 6 * hash(i, seed, 76), -h * 0.66], 0.75); }), WORN)
    + holes.map(x => fill(ring(x, 0, 1.55 + 0.3 * hash(x, seed, 77), x), INK)).join('')
    + line(body, LINE, INK, { closed: true });
}

/** A wheel with rollers round it. `turn` in radians, so no two stand the same way. */
function wheel(x: number, y: number, r: number, turn: number, seed: number): string {
  const n = 11, spokes = each(5, i => turn + i * Math.PI * 0.4);
  return inked(ring(x, y, r, seed), RUBBER)
    + marks(each(n, i => { const a = turn + i / n * Math.PI * 2; return mark(at(x, y, a, r * 0.97), at(x, y, a + 0.36, r * 0.62), 0.95, 1); }), INK)
    + marks(each(n, i => { const a = turn + 0.16 + i / n * Math.PI * 2; return mark(at(x, y, a, r * 0.9), at(x, y, a + 0.2, r * 0.72), 0.7, 0.6); }).filter((_, i) => i % 3), 'rgb(222 214 190 / .5)')
    + inked(ring(x, y, r * 0.57, seed + 1), STEEL, 1.4)
    + marks(each(15, i => { const a = -0.5 + i * 0.16; return mark(at(x, y, a, r * 0.55), at(x, y, a, r * (0.42 - 0.08 * hash(i, seed, 78))), 0.42); }), SHADE)
    + spokes.map(a => line([at(x, y, a, r * 0.16), at(x, y, a, r * 0.36), at(x, y, a, r * 0.54)], 1.5, INK)).join('')
    + marks([mark(at(x, y, 2.4, r * 0.5), at(x, y, 3.3, r * 0.5), 1.5, -1.4), mark(at(x, y, 5, r * 0.42), at(x, y, 5.6, r * 0.42), 1, -0.8)], RUST)
    + inked(ring(x, y, r * 0.2, seed + 2), BRASS, 1.3);
}

/** A cable through these points of a curve. */
function cable([a, b, c, d]: [Point, Point, Point, Point], color: string): string {
  const points = each(15, i => { const t = i / 14, u = 1 - t, k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]; return [a, b, c, d].reduce(([x, y], p, j): Point => [x + p[0] * k[j], y + p[1] * k[j]], [0, 0] as Point); });
  return line(points, 3.7, INK) + line(points, 1.9, color);
}

/** One half of the gripper. `side` 1 is the lower one. */
const finger = (side: 1 | -1) => {
  const shape: Point[] = [[-2, side * 0.5], [8, side * 12.2], [22.5, side * 8.4], [23.6, side * 4], [10, side * 7.4], [2.5, side * -0.8]];
  return inked(chiselled(shape, 0.4, 7, 5 + side), PALE, 1.6) + marks(each(5, i => mark([8 + i * 2.8, side * (11 - i * 0.75)], [8.8 + i * 2.7, side * (8.6 - i * 0.7)], 0.4)), SHADE);
};

/* ---- the hollow */
const ROOF: Point[] = [[8, 144], [3, 127], [14, 109], [36, 101], [57, 103], [80, 82], [103, 71], [117, 44], [139, 24], [150, 2], [176, -9], [204, -25], [246, -27], [280, -21], [312, -26], [338, -8], [349, 22], [345, 54], [355, 88], [349, 121], [354, 150], [346, 170]];
const STONE: Point[] = [[322, 175], [300, 171], [276, 178], [250, 181], [228, 176], [206, 179], [186, 170], [164, 172], [144, 163], [122, 165], [102, 156], [82, 159], [60, 150], [36, 153], [8, 144]];

/** The same rock as the walls of the shaft (see src/world/hollow.ts): scallops, small teeth, and a ledge at every bed. */
function broken(corners: Point[], rough: number): Point[] {
  const out: Point[] = [];
  let along = 0;
  corners.slice(1).forEach((b, i) => {
    const a = corners[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(l / 4.5));
    for (let k = 0; k < n; k++) {
      const t = k / n, s = along + l * t, y = a[1] + (b[1] - a[1]) * t;
      const off = (noise(s / 24, 3, 81) * 4.6 + noise(s / 7, 5, 82) * 2.2 + Math.sin(y / 5.2) * 0.9) * rough;
      out.push([a[0] + (b[0] - a[0]) * t - (b[1] - a[1]) / l * off, y + (b[0] - a[0]) / l * off]);
    }
    along += l;
  });
  return [...out, corners[corners.length - 1]];
}

const roof = broken(ROOF, 1), stone = broken([ROOF[ROOF.length - 1], ...STONE], 0.45), hollow = [...roof, ...stone];
const outward = (points: Point[], i: number): Point => {
  const a = points[Math.max(0, i - 2)], b = points[Math.min(points.length - 1, i + 2)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
};

/** The back of the hollow lies deeper than its edge: the wall between them is in the shade, and shade is strokes. */
function depth(): string {
  const deep = 11, back = shift(roof, deep, deep).map(([x, y], i): Point => [x + noise(i / 5, 1, 83) * 2, y + noise(i / 5, 2, 83) * 2]);
  const across = roof.flatMap((p, i) => [0, 0.5].map(half => {
    const q = back[i], x = p[0] + half * 4, y = p[1] - half * 2;
    return mark([x, y], [x + (q[0] - p[0]) * (0.7 + 0.5 * hash(i, half * 2, 84)), y + (q[1] - p[1]) * (0.7 + 0.5 * hash(i, half * 2, 85))], 0.62);
  }));
  // under the overhang the strokes run on into the back wall, longer where it is deeper
  const under = back.flatMap(([x, y], i) => [0, 1].map(k => {
    const long = 7 + 30 * Math.max(0, noise(i / 6, k * 3, 86) + 0.25) * (k ? 0.7 : 1);
    return mark([x + k * 2.2, y], [x + k * 2.2 + long * 0.42, y + long], 0.55, 0.8);
  }));
  // the beds go on through the back wall
  const beds = [18, 46, 71, 98, 124, 146].flatMap((y, i) => each(26, k => {
    const x = 20 + k * 13 + 6 * hash(k, i, 87), h = (v: number) => y + noise(v / 60, i, 88) * 7;
    return hash(k, i, 89) > 0.66 ? '' : mark([x, h(x)], [x + 10, h(x + 10)], 0.42);
  }));
  const grit = each(90, i => { const x = 30 + 310 * hash(i, 1, 90), y = -10 + 180 * hash(i, 2, 90); return mark([x, y], [x + 1.6, y + 0.5], 0.5); });
  const floor = [...back, ...shift(stone, 0, 14)];
  // the right side faces the light
  const lit = roof.flatMap((p, i) => p[0] < 333 || p[1] < -4 ? [] : [0, 1].map(k => mark([p[0] - 3 - k * 3, p[1] + k * 2], [p[0] - 7 - k * 3 - 6 * hash(i, k, 95), p[1] + 1.5 + k * 2], 0.6)));
  // the colours let the grain of the rock through
  return `<path d="${area(hollow)}${area(floor)}" fill="rgb(70 42 14 / .74)" fill-rule="evenodd"/>${fill(floor, 'rgb(136 86 28 / .5)')}`
    + marks(across, INK) + marks([...beds, ...grit], SOFT) + marks(under, SHADE) + marks(lit, 'rgb(246 227 180 / .75)') + line(back, 1.1, SHADE);
}

/** Short strokes out of the edge into the rock, and cracks. */
function edge(): string {
  const ticks = roof.map((p, i) => {
    const [nx, ny] = outward(roof, i), long = 3 + 9 * hash(i, 3, 91);
    return hash(i, 4, 91) > 0.62 ? '' : mark([p[0] + nx, p[1] + ny], [p[0] + nx * long + ny * 1.5, p[1] + ny * long - nx * 1.5], 0.55);
  });
  const crack = (points: Point[]) => line(chiselled(points, 1.1, 5, 7).slice(0, -Math.round(Math.hypot(points[0][0] - points[points.length - 1][0], points[0][1] - points[points.length - 1][1]) / 5)), 1.5, INK, { taper: true });
  return marks(ticks, SHADE) + line(hollow, 2, INK, { closed: true })
    + crack([[79, 82], [70, 73], [71, 60]]) + crack([[336, -9], [346, -15], [352, -26]]) + crack([[166, 172], [171, 185], [164, 199]]) + crack([[277, 178], [285, 191]]);
}

/** Dashes where a part goes on under the rock. */
const hidden = (points: Point[]) => marks(points.slice(1).map((b, i) => { const a = points[i]; return mark(a, [a[0] + (b[0] - a[0]) * 0.55, a[1] + (b[1] - a[1]) * 0.55], 0.6); }), SHADE);

const TILT = 'rotate(-12 160 160)';
const CHASSIS: Point[] = [[87, 138], [236, 137.4], [236.6, 158], [88, 158.6]];

function body(): string {
  const plate = chiselled(CHASSIS, 0.7, 11, 9);
  return cable([[150, 128], [158, 104], [172, 122], [184, 96]], RED) + cable([[146, 122], [150, 92], [170, 104], [183, 82]], BRASS)
    // the aerial
    + line([[110, 119], [107, 110], [102.5, 101], [96.5, 93]], 1.8, INK) + fill(ring(96, 92.4, 1.7, 2), INK)
    + `<g transform="translate(190 140) rotate(-90)">${channel(82, 8.4, STEEL, 3)}</g>`
    + line([[190, 134], [175, 136], [160, 138]], 2.7, INK) + line([[190, 118], [179, 128], [168, 138]], 2.7, INK)
    // the camera
    + inked(chiselled([[179, 41], [201, 41], [201, 55], [179, 55]], 0.6, 6, 4), BLUE, 1.6) + marks(each(7, i => mark([181 + i * 2.7, 54.5], [182.4 + i * 2.7, 50 - 2 * hash(i, 1, 92)], 0.45)), SHADE) + marks([mark([181, 43], [192, 42.8], 0.7)], WORN)
    + inked(ring(202, 48, 4.7, 5), PALE, 1.5) + fill(ring(203.2, 48, 1.9, 6), INK)
    // the controller
    + inked(chiselled([[104, 117], [152, 117], [152, 138.5], [104, 138.5]], 0.6, 8, 6), BOX, 1.6) + marks(each(17, i => mark([105.5 + i * 2.75, 137.5], [107.2 + i * 2.75, 133.5 - 3 * hash(i, 2, 92)], 0.45)), INK) + marks([mark([106, 119], [126, 118.8], 0.8), mark([131, 119], [138, 119], 0.6)], 'rgb(255 246 222 / .32)')
    + [110, 118, 126].map(x => fill(chiselled([[x, 128.6], [x + 5.4, 128.4], [x + 5.4, 131.8], [x, 132]], 0.3, 3, x), STEEL)).join('')
    + `<circle class="led" cx="144" cy="124" r="2.8" fill="#77868c" stroke="${INK}" stroke-width="1"/>`
    + wheel(112, 170, 25, 0.1, 11) + wheel(208, 170, 25, 0.5, 12)
    + fill(plate, BLUE)
    + rust(127, 153, 8, 3.2, 1) + rust(205, 142, 6, 2.4, 2) + rust(230, 154, 4.4, 2.8, 3) + rust(178, 155.5, 4, 1.6, 4)
    + marks(each(54, i => { const x = 90 + i * 2.7; return mark([x, 157.5], [x + 1.7, 152.5 - 5 * Math.max(0, noise(i / 6, 1, 93)) - 1.5 * hash(i, 3, 92)], 0.5); }), SHADE)
    + marks(each(11, i => { const x = 92 + i * 13 + 5 * hash(i, 5, 92); return mark([x, 140.4], [x + 5 + 7 * hash(i, 6, 92), 140.2], 0.8); }), WORN)
    + each(12, i => fill(ring(98 + i * 11.6, 148.6, 1.7, i), INK)).join('')
    + line(plate, LINE, INK, { closed: true })
    // sand that has stayed on top of it
    + fill([[156, 138.6], [161, 135.6], [168, 134.2], [177, 134.6], [184, 136.6], [188, 138.8]], SAND) + line([[155, 138.4], [161, 135.4], [168, 134], [177, 134.4], [184, 136.4], [189, 138.6]], 1.1, INK)
    + fill([[205, 138.4], [213, 135.4], [222, 135], [231, 138.2]], SAND) + line([[204, 138.2], [213, 135.2], [222, 134.8], [232, 138]], 1.1, INK);
}

export function robot(): SVGSVGElement {
  const svg = drawing('dig'), covered = [...stone, [8, 250], [346, 250]] as Point[];
  svg.setAttribute('viewBox', '0 -34 360 254');
  svg.innerHTML = `
    <clipPath id="dug-out"><path d="${area(hollow)}"/></clipPath>
    <g clip-path="url(#dug-out)">${depth()}
      ${marks(each(40, i => { const x = 84 + i * 5.4, y = 172 - i * 0.2; return mark([x, y - 16 * hash(i, 1, 94)], [x + 7, y + 12], 0.7); }), SHADE)}
      ${wheel(45, 158, 23, 0.3, 10)}<g transform="${TILT}">${body()}</g>
    </g>
    <clipPath id="in-stone"><path d="${area(covered)}"/></clipPath>
    <g clip-path="url(#in-stone)">${hidden(ring(45, 158, 23, 10))}<g transform="${TILT}">${hidden(ring(112, 170, 25, 11))}${hidden(ring(208, 170, 25, 12))}${hidden(chiselled(CHASSIS, 0.5, 5, 9))}</g></g>
    ${line(shift(stone, 1, 2.8), 1.7, '#f6e3b4')}${edge()}
    <g transform="translate(175 62.5)"><g class="shoulder">
      ${channel(82, 9.4, RED, 21)}${bolt(7.8)}
      <g transform="translate(82 0)"><g class="elbow">
        ${channel(60, 7.2, RED, 22)}
        <g transform="translate(62 0)"><g class="finger a">${finger(-1)}</g><g class="finger b">${finger(1)}</g>${bolt(4.8, STEEL, 3)}</g>
        ${bolt(6.4, BRASS, 5)}
      </g></g>
    </g></g>`;
  return svg;
}
