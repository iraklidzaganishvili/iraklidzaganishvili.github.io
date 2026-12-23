/**
 * The caver on the rope, alive. He abseils when the page goes down and climbs when it goes up; how fast decides the
 * pose he is aiming for (caver-poses.ts), and every joint follows its own aim on a spring, so nothing ever switches.
 *
 *   going down    slowly he walks down the wall where he can reach it; fast he lies back and pushes off the rock
 *   going up      one stroke of the hand jammer and the foot loop per piece of rope, never faster than a man can
 *   standing      he settles, then looks where the pointer is, at the visitor or down, or sits differently. Each of these
 *                 is one short movement; between them nothing runs, a timer wakes the page for the next
 */
import { stage } from '../stage';
import { clamp, noise, smooth } from '../world/noise';
import { WALL_STEP } from '../world/wall';
import { JOINTS, lampOf, LEG, LIGHTS, markup, shapes, STANDING, type Joint, type Pose, type Shape } from './caver-body';
import { EASY, FAST, GATHER, GREETING, LANDED, REST, SEATS, STAND_UP, STUCK } from './caver-poses';

export interface Situation {
  now: number; dt: number;
  y: number;                          // where he is on the page, px
  bottom: number;                     // where he stands on the ground
  unit: number;                       // px per unit of the drawing
  stuck: boolean;                     // the rope is cut
  seen: boolean;
  pointer: { x: number; y: number };  // from him, in units
}

/** Per joint: how fast it follows, in radians per second, and how much it overshoots (1: not at all). */
const SPRINGS: Record<Joint, [number, number]> = {
  hipX: [14, 0.7], hipY: [15, 0.65], lean: [10, 0.6], slouch: [10, 0.9],
  nearX: [17, 0.62], nearY: [17, 0.62], nearToe: [15, 0.8], farX: [15, 0.6], farY: [15, 0.6], farToe: [14, 0.8],
  grip: [20, 1], brakeX: [15, 1], brakeY: [17, 0.95], yaw: [12, 1], pitch: [11, 0.85], climbing: [24, 1], bag: [5.6, 0.2],
};
const STROKE = 20, STROKES = 1.7;                // units of rope per stroke, and the most he does in a second
const STEP = 15, STEPS = 2.6;                    // the same for his steps down the wall
const PIVOT = 5;                                 // y of the descender he swings from
const NOTHING_NEAR = 300;

const NS = 'http://www.w3.org/2000/svg';
const ease = (t: number) => smooth(0, 1, t);
const between = (a: number, b: number) => a + Math.random() * (b - a);
const zero = () => Object.fromEntries(JOINTS.map(j => [j, 0])) as Pose;

/** Is the pointer on him? */
const touches = (x: number, y: number) => Math.abs(x) < 26 && y > -44 && y < 56;

/** Moves `pose` a part of the way to another one. */
function towards(pose: Pose, to: Partial<Pose>, part: number) {
  if (part <= 0) return;
  for (const j in to) pose[j as Joint] += (to[j as Joint]! - pose[j as Joint]) * part;
}

export class Caver {
  readonly el = document.createElementNS(NS, 'svg');
  /** px that he hangs above or below his place when the rope springs, and the degrees he swings */
  bob = 0; sway = 0;
  /** where his lamp is, px from his place on the rope */
  lamp = { x: 0, y: 0 };
  /** he stands, and has stopped moving */
  standing = false;
  /** measured by the worker: from the rope to the rock at its right, from `mouth` down */
  wall: number[] = []; mouth = 0;

  private parts = new Map<Shape, { el: Element; name: string; value: string }>();
  private pose: Pose = { ...REST };
  private pace: Pose = zero();                   // how fast each joint moves
  private aim: Pose = { ...REST };
  private bobbing = 0; private swaying = 0;
  private y = NaN; private speed = 0;
  private stroke = 0; private walked = 0;
  private push = { time: Infinity, wait: 0.4 };
  private seat = SEATS[0];
  private look = { yaw: 1, pitch: 6, x: 0, y: 0, until: 0 };
  private hand = { x: 0, y: 0, wave: 0, until: 0 };   // his free hand is off the rope until then
  private next = 0; private timer = 0; private bored = 0;

  constructor() {
    this.el.setAttribute('class', 'climber');
    this.el.setAttribute('viewBox', '-42 -40 84 104');
    this.el.setAttribute('aria-hidden', 'true');
    this.el.innerHTML = LIGHTS + markup(REST);
    for (const el of this.el.querySelectorAll<SVGElement>('[data-part]')) {
      const name = el.tagName === 'g' ? 'transform' : 'd';
      this.parts.set(el.dataset.part as Shape, { el, name, value: el.getAttribute(name)! });
    }
  }

  /** The rope jerks: it was cut, or tied again. */
  jerk(strength: number) {
    this.look.until = this.hand.until = 0; this.next = performance.now() + 4500;
    this.bobbing -= 190 * strength; this.swaying += 120 * strength;
    this.pace.nearX += 190 * strength; this.pace.farX -= 120 * strength; this.pace.farY -= 160 * strength; this.pace.bag -= 420 * strength;
  }

  /** One frame. Returns true while he moves. */
  frame(s: Situation): boolean {
    const first = isNaN(this.y), moved = first ? 0 : s.y - this.y;
    this.y = s.y;
    if (stage.reduced) return this.stand(s);
    const before = this.speed;
    this.speed += (clamp(moved / s.dt, -2400, 2400) - this.speed) * (1 - Math.exp(-s.dt * 14));
    if (Math.abs(this.speed) < 2 && !moved) this.speed = 0;
    if (moved) { this.next = s.now + between(1100, 2200); this.bored = 0; }

    this.push.time += s.dt;
    this.plan(s, moved);
    const moving = this.spring(s, before);
    this.standing = s.y >= s.bottom && this.close(0.35);
    if (s.seen) this.draw(s);
    const going = moving || this.speed !== 0 || this.push.time < 1 || this.hand.until > s.now;
    if (!going && s.seen && !this.standing) this.doze(s.now);
    return going;
  }

  /** without motion: one good pose, and he goes with the page */
  private stand(s: Situation): boolean {
    this.pose = { ...(s.stuck ? STUCK : REST) };
    this.standing = s.y >= s.bottom;
    this.draw(s);
    return false;
  }

  /* ---------------------------------------------------------------- what he wants to do */
  private plan(s: Situation, moved: number) {
    const { aim, speed } = this, pace = Math.abs(speed), unit = s.unit;
    const down = smooth(20, 150, speed), fast = smooth(300, 1000, speed), up = smooth(20, 150, -speed);
    this.watch(s, down + up);

    Object.assign(aim, REST, this.seat, { yaw: this.look.yaw, pitch: this.look.pitch });
    towards(aim, EASY, down);
    towards(aim, FAST, down * fast);
    if (up > 0) {
      this.stroke += Math.max(0, -moved) / Math.max(STROKE * unit, pace / STROKES);
      towards(aim, this.climb(this.stroke % 1), up);
    }
    if (down > 0 && !s.stuck) {
      this.walked += Math.max(0, moved) / Math.max(STEP * unit, pace / STEPS);
      this.descend(s, down, fast);
    }
    if (s.stuck) Object.assign(aim, STUCK, this.look.until > s.now ? { pitch: this.look.pitch } : null);
    else if (this.hand.until > s.now && down + up < 0.1) Object.assign(aim, { brakeX: this.hand.x + this.hand.wave * Math.sin(s.now / 95), brakeY: this.hand.y });

    const left = (s.bottom - s.y) / unit;
    towards(aim, LANDED, smooth(80, 8, left) * (1 - up));
    if (left < 1 && pace < 60) Object.assign(aim, GREETING);
  }

  /** `t`: how far through one stroke. He gathers his legs, then stands up on them. */
  private climb(t: number): Pose {
    const upright = t < 0.42 ? 1 - ease(t / 0.42) : ease((t - 0.52) / 0.4), pose = { ...GATHER };
    towards(pose, STAND_UP, upright);
    return pose;
  }

  /** The feet, on the way down: on the wall if it is near, else out in front of him. */
  private descend(s: Situation, down: number, fast: number) {
    const { aim, push } = this, near = this.rock(s, aim.nearY), far = this.rock(s, aim.farY), touch = smooth(46, 37, Math.min(near, far));
    // steps: a foot stays where it is on the wall while he sinks past it, then goes down to the next hold
    const walk = down * (1 - fast) * touch;
    for (const [x, y, wall, phase] of [['nearX', 'nearY', near, this.walked / 2], ['farX', 'farY', far, this.walked / 2 + 0.5]] as const) {
      const t = phase % 1, lifted = t > 0.62 ? (t - 0.62) / 0.38 : 0;
      aim[x] += (Math.min(wall, LEG - 4) - aim[x]) * touch * down - Math.sin(Math.PI * lifted) * 7 * walk;
      aim[y] += (lifted ? ease(lifted) * 15 - 7.5 : 7.5 - t / 0.62 * 15) * (0.2 * down * (1 - fast) + 0.8 * walk);
    }
    // in the open the legs drift a little in the air, each its own way
    const air = 5 * fast * down * (1 - touch * 0.6);
    aim.nearX -= air * (0.6 + noise(s.now / 420, 1, 5)); aim.nearY += air * noise(s.now / 360, 2, 5);
    aim.farX -= air * (0.6 + noise(s.now / 390, 3, 5)); aim.farY += air * noise(s.now / 440, 4, 5);
    // a push: the knees give, then both legs throw him back. Off the rock where it is in reach, otherwise only for balance
    push.wait -= s.dt * (touch > 0.3 ? 1 : 0.45);
    if (push.wait < 0 && fast * down > 0.3) { push.time = 0; push.wait = between(0.75, 1.7); }
    if (push.time < 0.17) towards(aim, { nearX: Math.min(near, 23), nearY: 28, farX: Math.min(far, 24), farY: 17, lean: 14, hipX: -7.5, slouch: 2.4, bag: -14 }, down);
    else if (push.time < 0.34) {
      towards(aim, { nearX: Math.min(near, LEG), nearY: 26, nearToe: -58, farX: Math.min(far, LEG), farY: 12, lean: 42, hipX: -6 }, down);
      this.swaying += 50 * s.dt / 0.17 * down; this.pace.bag -= 110 * s.dt / 0.17;
    }
  }

  /** units from the rope to the rock, at a height of his body */
  private rock(s: Situation, height: number): number {
    const at = this.wall[Math.round((s.y + height * s.unit - this.mouth) / WALL_STEP)];
    return at === undefined ? NOTHING_NEAR : at / s.unit - 1.5;
  }

  /* ---------------------------------------------------------------- what he does when nothing happens */
  private watch(s: Situation, busy: number) {
    const { look } = this, { x, y } = s.pointer;
    if (busy > 0.5) { Object.assign(look, { yaw: 1, pitch: 8, until: 0 }); return; }
    if (s.stuck) return this.wonder(s);
    if (look.until && s.now > look.until) this.gaze(s.now, 1, between(2, 14), 0);
    // the pointer went somewhere else: he looks, but not every time, because it is only a light
    const elsewhere = Math.hypot(x - look.x, y - look.y) > (touches(x, y) ? 20 : 90);
    if (elsewhere && (!look.until || (touches(x, y) && s.now > this.hand.until))) { this.bored = 0; this.turn(s.now, x, y); }
    if (s.now < this.next) return;
    this.bored++;
    this.next = s.now + between(2600, 5600) * (1 + this.bored * 0.16);
    const what = Math.random();
    if (what < 0.38) {                           // sits differently, and the rope feels it
      this.seat = SEATS[(SEATS.indexOf(this.seat) + 1 + Math.floor(Math.random() * (SEATS.length - 1))) % SEATS.length];
      this.swaying += between(-16, 16); this.pace.bag += between(-24, 24);
    } else if (what < 0.56) this.turn(s.now, x, y);
    else if (what < 0.68) this.gaze(s.now, 0.06, 0, 1500);                 // at the visitor
    else if (what < 0.8) this.gaze(s.now, 1, 44, 1700);                    // at what is still below him
    else if (what < 0.88) this.gaze(s.now, Math.random() < 0.5 ? 1 : -1, -26, 1600);
    else { this.gaze(s.now, 1, -4, 1100); this.reach(s.now, -1.5, -19, 0, 1000); }   // his lamp sits crooked
  }

  private gaze(now: number, yaw: number, pitch: number, hold: number) {
    Object.assign(this.look, { yaw, pitch, until: hold && now + hold });
  }

  private reach(now: number, x: number, y: number, wave: number, hold: number) { this.hand = { x, y, wave, until: now + hold }; }

  /** He looks at the pointer. If it is on him he looks at the visitor, and waves. */
  private turn(now: number, x: number, y: number) {
    const dx = x + 8, dy = y + 20;               // from his head
    Object.assign(this.look, { x, y });
    if (touches(x, y)) { this.gaze(now, 0.06, 0, 1700); this.reach(now, 4, -15, 4, 1500); }
    else this.gaze(now, dx < 0 ? -1 : 1, clamp(Math.atan2(dy, Math.abs(dx)) * 57, -42, 46), between(1300, 2600));
  }

  /** In the dark he looks up the rope, and now and then down to where the rest of it was. */
  private wonder(s: Situation) {
    if (s.now > this.look.until) this.look.until = 0;
    if (s.now < this.next) return;
    this.gaze(s.now, 1, 48, 1500);
    this.next = s.now + between(6000, 11000);
  }

  /** Nothing moves, so the page may sleep; wake it when it is time for the next small thing. */
  private doze(now: number) {
    clearTimeout(this.timer);
    if (this.bored > 12) return;                 // nobody is watching
    const due = Math.min(this.look.until || Infinity, this.next);
    this.timer = window.setTimeout(stage.wake, Math.max(30, due - now + 10));
  }

  /* ---------------------------------------------------------------- how his body gets there */
  private spring(s: Situation, before: number): boolean {
    const { pose, pace, aim } = this, steps = Math.ceil(s.dt / 0.011), h = s.dt / steps, ground = s.bottom - s.y < 14 * s.unit;
    // the rope stretches when he slows down
    this.bobbing += (before - this.speed) * -0.05;
    let moving = false;
    for (let k = 0; k < steps; k++) {
      this.bobbing += (-260 * this.bob - 11 * this.bobbing) * h; this.bob += this.bobbing * h;
      this.swaying += (-52 * this.sway - 3.4 * this.swaying) * h; this.sway += this.swaying * h;
      for (const j of JOINTS) {
        const [follow, damping] = ground && j === 'bag' ? [9, 1] : SPRINGS[j];
        pace[j] += (follow * follow * (aim[j] - pose[j]) - 2 * (ground ? 1 : damping) * follow * pace[j]) * h;
        pose[j] += pace[j] * h;
      }
    }
    if (Math.abs(this.bob) + Math.abs(this.sway) + (Math.abs(this.bobbing) + Math.abs(this.swaying)) * 0.1 > 0.12) moving = true;
    else this.bob = this.bobbing = this.sway = this.swaying = 0;
    for (const j of JOINTS) {
      const fine = j === 'yaw' || j === 'climbing' ? 0.01 : j === 'bag' ? 0.4 : 0.12;
      if (Math.abs(aim[j] - pose[j]) > fine || Math.abs(pace[j]) > fine * 8) moving = true;
      else { pose[j] = aim[j]; pace[j] = 0; }
    }
    return moving;
  }

  private close(enough: number) {
    return JOINTS.every(j => Math.abs(this.aim[j] - this.pose[j]) < (j === 'yaw' || j === 'climbing' ? 0.05 : enough * (j.endsWith('Toe') || j === 'pitch' || j === 'bag' || j === 'lean' ? 4 : 1)));
  }

  private draw(s: Situation) {
    const p = { ...this.pose }, ground = (s.bottom - s.y) / s.unit + STANDING, turn = this.sway * Math.PI / 180, sin = Math.sin(turn), cos = Math.cos(turn);
    // he swings from the descender; the hands stay on the rope
    const swing = (x: Joint, y: Joint, part = 1) => { const dx = p[x], dy = p[y] - PIVOT; p[x] += (dx * cos - dy * sin - dx) * part; p[y] += (dy * cos + dx * sin - dy) * part; };
    swing('hipX', 'hipY'); swing('nearX', 'nearY'); swing('farX', 'farY');
    p.lean += this.sway;
    p.nearY = Math.min(p.nearY, ground); p.farY = Math.min(p.farY, ground);
    p.nearX = Math.min(p.nearX, this.rock(s, p.nearY)); p.farX = Math.min(p.farX, this.rock(s, p.farY));
    if (Math.abs(p.brakeX) < 0.3) p.brakeX = 0;

    const all = shapes(p, ground);
    for (const [part, at] of this.parts) if (all[part] !== at.value) at.el.setAttribute(at.name, at.value = all[part]);
    const gear = p.climbing < 0.02 ? 0 : Math.min(1, p.climbing);
    if (gear !== this.gear) { this.gear = gear; for (const el of this.el.querySelectorAll('.gear')) el.setAttribute('opacity', gear.toFixed(2)); }
    const lamp = lampOf(p);
    this.lamp.x = (lamp.x + lamp.dx * 20) * s.unit; this.lamp.y = (lamp.y + lamp.dy * 20) * s.unit;
  }
  private gear = 0;
}
