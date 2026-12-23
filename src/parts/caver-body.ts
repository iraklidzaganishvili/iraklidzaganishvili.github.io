/**
 * The caver's body: a skeleton with joints, and the ink and colour on it. A pose is a list of numbers; this file turns
 * it into the shapes of an SVG and knows nothing of time. caver.ts moves the numbers.
 *
 * One unit is one px on a desktop. The rope is the line x 0, he hangs at its left and faces right, and y 0 is his chest.
 */

/** What can move. Angles are in degrees. */
export const JOINTS = [
  'hipX', 'hipY',
  'lean',                 // of the back; positive leans away from the rope
  'slouch',               // how far the back is bent
  'nearX', 'nearY', 'nearToe', 'farX', 'farY', 'farToe',   // the soles; a toe at -70 points up, with the sole against a wall
  'grip',                 // y of the far hand, which never leaves the rope
  'brakeX', 'brakeY',     // the near hand: on the rope under the descender, or wherever it is needed
  'yaw', 'pitch',         // the head: yaw 1 looks right, 0 at the visitor, -1 left; pitch is positive looking down
  'climbing',             // 0 to 1: the hand jammer and the foot loop are on the rope
  'bag',                  // the angle at which the bag hangs; negative is behind him
] as const;
export type Joint = typeof JOINTS[number];
export type Pose = Record<Joint, number>;

const THIGH = 20, SHIN = 19.5, ARM = 12.6, BACK = 22, CORD = 21;
export const LEG = THIGH + SHIN;
const REACH = ARM * 2;
/** from his chest to the ground when he stands on it */
export const STANDING = 46;

const INK = '#1c1512', SUIT = '#c9472f', SUIT_FAR = '#a13622', SUIT_LIGHT = '#e4704d', BRASS = '#e8b84a', STEEL = '#d7dbd9', SKIN = '#d9a67c', BAG = '#3d7f97', SLEEVE = '#d3513a', RUBBER = '#5d7078', RUBBER_FAR = '#465860';

type P = readonly [number, number];
const rad = (deg: number) => deg * Math.PI / 180;
const n = (v: number) => (Math.round(v * 100) / 100).toString();
const pt = ([x, y]: P) => `${n(x)} ${n(y)}`;
const along = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const from = ([x, y]: P, angle: number, length: number): P => [x + Math.cos(angle) * length, y + Math.sin(angle) * length];
const angleOf = (a: P, b: P) => Math.atan2(b[1] - a[1], b[0] - a[0]);

/** A limb between two joints, thicker at one end: the outline round two circles. */
function limb(a: P, b: P, ra: number, rb: number): string {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (l < Math.abs(ra - rb) + 0.1) return dot(a, Math.max(ra, rb));
  const way = angleOf(a, b), open = Math.acos((ra - rb) / l);
  return `M${pt(from(a, way - open, ra))}L${pt(from(b, way - open, rb))}A${n(rb)} ${n(rb)} 0 ${rb > ra ? 1 : 0} 1 ${pt(from(b, way + open, rb))}`
    + `L${pt(from(a, way + open, ra))}A${n(ra)} ${n(ra)} 0 ${rb > ra ? 0 : 1} 1 ${pt(from(a, way - open, ra))}z`;
}
const dot = ([x, y]: P, r: number) => `M${n(x - r)} ${n(y)}a${r} ${r} 0 1 1 ${r * 2} 0a${r} ${r} 0 1 1 ${-r * 2} 0z`;
/** the lit side of a limb */
const edge = (a: P, b: P) => { const side = angleOf(a, b) + Math.PI / 2; return stroke(from(along(a, b, 0.2), side, 1.3), from(along(a, b, 0.85), side, 1.2)); };
const stroke = (...points: P[]) => 'M' + points.map(pt).join('L');

/** Two bones from `a` towards `b`: where the joint between them goes, and how far the end really gets. */
function bend(a: P, b: P, first: number, second: number, side: 1 | -1): [P, P] {
  const way = angleOf(a, b), l = Math.min(first + second - 0.05, Math.max(Math.abs(first - second) + 0.5, Math.hypot(b[0] - a[0], b[1] - a[1])));
  const inside = Math.acos((first * first + l * l - second * second) / (2 * first * l));
  return [from(a, way - inside * side, first), from(a, way, l)];
}

/** from the shoulder to a hand; the elbow points back and down */
function arm(shoulder: P, hand: P) {
  const [elbow, end] = bend(shoulder, hand, ARM, ARM, -1);
  return { elbow, hand: end, upper: limb(shoulder, elbow, 3.5, 2.8), fore: limb(elbow, end, 2.8, 2.2) };
}

/** The nearest height at which a hand can hold the rope, from this shoulder. */
function holdable(shoulder: P, y: number): number {
  const up = Math.sqrt(Math.max(0, (REACH - 0.4) ** 2 - shoulder[0] ** 2));
  return Math.min(shoulder[1] + up, Math.max(shoulder[1] - up, y));
}

const nearShoulderOf = (p: Pose, back: number): P => [p.hipX - Math.sin(back) * (BACK - 1.6) - Math.cos(back) * 0.6, p.hipY - Math.cos(back) * (BACK - 1.6) + Math.sin(back) * 0.6];

/** Every shape, in the order in which they lie on each other. `ground`: y of the ground, for the bag. */
export function shapes(p: Pose, ground = Infinity) {
  const hip: P = [p.hipX, p.hipY], back = rad(p.lean), up: P = [-Math.sin(back), -Math.cos(back)], front: P = [-up[1], up[0]];
  const shoulder: P = [hip[0] + up[0] * BACK, hip[1] + up[1] * BACK];
  const spine: P = [(hip[0] + shoulder[0]) / 2 - front[0] * p.slouch, (hip[1] + shoulder[1]) / 2 - front[1] * p.slouch];
  const neck = back * 0.45 - 0.16, head: P = [shoulder[0] - Math.sin(neck) * 11.4, shoulder[1] - Math.cos(neck) * 11.4];
  const at = (up_: number, out: number): P => [hip[0] + up[0] * up_ + front[0] * out, hip[1] + up[1] * up_ + front[1] * out];

  const leg = (x: number, y: number, toe: number, bone: P) => {
    // the ankle is a boot's height over the sole
    const turn = rad(toe), ankle: P = [x + Math.sin(turn) * 4 - Math.cos(turn) * 2, y - Math.cos(turn) * 4 - Math.sin(turn) * 2];
    const [knee, end] = bend(bone, ankle, THIGH, SHIN, 1);
    const sole = (dx: number, dy: number): P => [end[0] + Math.cos(turn) * dx - Math.sin(turn) * dy, end[1] + Math.sin(turn) * dx + Math.cos(turn) * dy];
    return { knee, ankle: end, d: limb(bone, knee, 5, 3.9) + limb(knee, end, 3.9, 3), boot: limb(along(knee, end, 0.62), end, 3.7, 3.4) + limb(sole(-0.6, 1.5), sole(6.2, 2), 2.7, 2.1), sole: stroke(sole(-3, 4), sole(7.6, 4)) };
  };
  const near = leg(p.nearX, p.nearY, p.nearToe, at(-0.5, 0.6)), far = leg(p.farX, p.farY, p.farToe, at(0.5, 1.6));

  const farShoulder: P = at(BACK - 1.5, 1.4), nearShoulder = nearShoulderOf(p, back);
  const grip: P = [0, holdable(farShoulder, p.grip)], brake: P = [p.brakeX, p.brakeX ? p.brakeY : holdable(nearShoulder, p.brakeY)];
  const farArm = arm(farShoulder, grip), nearArm = arm(nearShoulder, brake);

  const hang = at(0.5, -4.6), swing = rad(p.bag), bagTop: P = [hang[0] + Math.sin(swing) * CORD, Math.min(hang[1] + Math.cos(swing) * CORD, ground - 17.6)];
  const slack = Math.max(0, CORD - Math.hypot(bagTop[0] - hang[0], bagTop[1] - hang[1])), bagTurn = slack > 1 ? 0 : -p.bag * 1.1;
  const ring = at(1.5, 6.2), descender = Math.min(9, hip[1] - 10);
  const loopTop: P = [1, grip[1] + 6], loopEnd: P = [(near.ankle[0] + far.ankle[0]) / 2 + 1, Math.max(p.nearY, p.farY) - 1];

  return {
    cord: `M${pt(hang)}Q${n((hang[0] + bagTop[0]) / 2 - slack * 0.7)} ${n((hang[1] + bagTop[1]) / 2 + slack * 0.4)} ${pt(bagTop)}`,
    bag: `translate(${pt(bagTop)}) rotate(${n(bagTurn)})`,
    farLeg: far.d, farBoot: far.boot, farSole: far.sole,
    farArm: farArm.upper + farArm.fore,
    neck: limb(shoulder, head, 3, 2.6),
    torso: limb(hip, spine, 5.7, 5.8) + limb(spine, shoulder, 5.8, 5.6),
    belt: stroke(at(2.4, -6), at(1.2, 6.4)) + stroke(at(-4, -4.6), at(-1, 5)),
    chest: stroke(at(12, 5.6), at(16, -2)),
    tie: stroke(ring, [0, descender + 3]),
    descender: `translate(0 ${n(descender)})`,
    farHand: `translate(${pt(farArm.hand)})`,
    loop: stroke(loopTop, loopEnd), loopInk: stroke(loopTop, loopEnd),
    jammer: `translate(0 ${n(grip[1])})`,
    nearLeg: near.d, nearBoot: near.boot, nearSole: near.sole,
    pad: limb(along(near.knee, hip, 0.05), along(near.knee, near.ankle, 0.14), 2.2, 2.2),
    head: `translate(${pt(head)}) rotate(${n(p.pitch * p.yaw)})`,
    nearArm: nearArm.upper + nearArm.fore,
    nearHand: `translate(${pt(nearArm.hand)})`,
    shine: stroke(at(BACK - 3, -4.4), at(9, -4.6 - p.slouch * 0.8)) + edge(nearShoulder, nearArm.elbow),
    // the head's own parts
    face: dot([0, 0], 5.5) + limb([p.yaw * 3.4, 0.9], [p.yaw * 5.6, 1.5], 1.6, 1.2),
    strap: `M${n(-p.yaw * 2.4)} -1L${n(p.yaw * 1.6)} 5.2`,
    helmet: `M${n(-7.7 + Math.min(0, p.yaw) * 1.1)} -.7L-7.5 ${n(-2.1 + p.yaw * 1.1)}A8 8 0 0 1 7.5 ${n(-2.1 - p.yaw * 1.1)}L${n(7.7 + Math.max(0, p.yaw) * 1.1)} -.7z`,
    lamp: `translate(${n(p.yaw * 7.5)} -4.4)`,
    beam: `scale(${n(p.yaw)} 1)`,
  };
}
export type Shape = keyof ReturnType<typeof shapes>;

/** where his lamp is, in units from the rope and his chest, and which way it points */
export function lampOf(p: Pose): { x: number; y: number; dx: number; dy: number } {
  const back = rad(p.lean), neck = back * 0.45 - 0.16, turn = rad(p.pitch);
  return {
    x: p.hipX - Math.sin(back) * BACK - Math.sin(neck) * 11.4 + p.yaw * 7, y: p.hipY - Math.cos(back) * BACK - Math.cos(neck) * 11.4 - 4 + 7 * Math.sin(turn),
    dx: Math.cos(turn) * p.yaw, dy: Math.sin(turn),
  };
}

const inked = `stroke="${INK}" stroke-width="2.6" stroke-linejoin="round" paint-order="stroke"`;   // the ink lies under the colour, so a joint shows no seam
const line = (color: string, width: number, more = '') => `fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" ${more}`;

/** The figure as markup. Every part with a data-part is a shape of the same name. `waves`: the near forearm is a group of its own, .wave, so that a style can move it. */
export function markup(p: Pose, { ground = Infinity, waves = false } = {}): string {
  const all = shapes(p, ground);
  const path = (part: Shape, look: string) => `<path data-part="${part}" d="${all[part]}" ${look}/>`;
  const group = (part: Shape, html: string, look = '') => `<g data-part="${part}" transform="${all[part]}" ${look}>${html}</g>`;
  const gear = `class="gear" opacity="${p.climbing}"`, hand = `<ellipse rx="2.7" ry="2.4" fill="${SKIN}" ${inked}/>`;
  return `<g class="body">`
    + path('cord', line(INK, 1.5))
    + group('bag', `<rect x="-4.6" y="0" width="9.2" height="17.4" rx="3.6" fill="${BAG}" ${inked}/><path d="M-4.4 5.4h8.8" ${line('#e9ecea', 1.4)}/><path d="M-2.4 0l2.4 -2.200l2.4 2.2" ${line(INK, 1.2)}/>`)
    + path('farLeg', `fill="${SUIT_FAR}" ${inked}`) + path('farBoot', `fill="${RUBBER_FAR}" ${inked}`) + path('farSole', line(INK, 1.3))
    + path('neck', `fill="${SKIN}" ${inked}`)
    + path('farArm', `fill="${SUIT_FAR}" ${inked}`)
    + path('torso', `fill="${SUIT}" ${inked}`)
    + path('chest', line(BRASS, 2.2)) + path('belt', line(INK, 2.4))
    + path('loopInk', line(INK, 2.6, gear)) + path('loop', line(BRASS, 1.2, gear))
    + path('tie', line(INK, 2))
    + group('descender', `<rect x="-2.7" y="-5.4" width="5.4" height="10.8" rx="2.2" fill="${STEEL}" ${inked}/><path d="M0 -2.400v.1M0 2.300v.1" ${line(INK, 1.7)}/><path d="M2.7 -3.600l4 3" ${line(INK, 3)}/><path d="M2.7 -3.600l4 3" ${line(SUIT, 1.5)}/>`)
    + group('jammer', `<path d="M-2.4 -5.500h4.400c2.6 0 3.4 1.8 3.4 4v4.500c0 2.2 -1.4 3.2 -3.4 3.200h-4.400z" fill="${BRASS}" ${inked}/>`, gear)
    + group('farHand', hand)
    + path('nearLeg', `fill="${SUIT}" ${inked}`) + path('pad', `fill="${BRASS}"`)
    + path('nearBoot', `fill="${RUBBER}" ${inked}`) + path('nearSole', line(INK, 1.3))
    + group('head', path('face', `fill="${SKIN}" ${inked}`) + path('strap', line(INK, 0.9)) + path('helmet', `fill="#f1efe6" ${inked}`)
      + group('lamp', `<rect class="bulb" x="-2" y="-2.3" width="4" height="4.6" rx="1.2" fill="#fff2c4" stroke="${INK}" stroke-width="1.1"/><circle class="glow" r="15" fill="url(#glow)"/>`)
      + group('beam', `<path class="glow" d="M9 -5.500L58 -21Q64 -4 58 13z" fill="url(#beam)"/>`))
    + (waves ? waving(p, hand) : path('nearArm', `fill="${SLEEVE}" ${inked}`) + group('nearHand', hand))
    + path('shine', line(SUIT_LIGHT, 1.2))
    + '</g>';
}

/** The near arm in two pieces. The upper one is painted over the elbow once more, without ink, so there is no seam. */
function waving(p: Pose, hand: string): string {
  const back = rad(p.lean), { elbow, hand: end, upper, fore } = arm(nearShoulderOf(p, back), [p.brakeX, p.brakeY]);
  return `<path d="${upper}" fill="${SLEEVE}" ${inked}/><g class="wave" style="transform-origin:${n(elbow[0])}px ${n(elbow[1])}px"><path d="${fore}" fill="${SLEEVE}" ${inked}/><g transform="translate(${pt(end)})">${hand}</g></g><path d="${upper}" fill="${SLEEVE}"/>`;
}

/** the light of his lamp: a halo and a beam */
export const LIGHTS = `<defs>
  <radialGradient id="glow"><stop offset="0" stop-color="#fff3c9" stop-opacity=".95"/><stop offset=".3" stop-color="#ffdf96" stop-opacity=".5"/><stop offset="1" stop-color="#ffc766" stop-opacity="0"/></radialGradient>
  <radialGradient id="beam" gradientUnits="userSpaceOnUse" cx="7" cy="-4.4" r="54"><stop offset="0" stop-color="#ffe9b4" stop-opacity=".5"/><stop offset=".45" stop-color="#ffd98c" stop-opacity=".17"/><stop offset="1" stop-color="#ffd98c" stop-opacity="0"/></radialGradient>
</defs>`;
