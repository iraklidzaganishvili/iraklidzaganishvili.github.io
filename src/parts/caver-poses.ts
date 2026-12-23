/** What the caver does with his body: the poses he moves between. caver.ts mixes them by speed; the numbers are explained in caver-body.ts. */
import type { Pose } from './caver-body';

/** Sitting in the harness, the descender locked. */
export const REST: Pose = {
  hipX: -8.5, hipY: 18, lean: 16, slouch: 1.8, nearX: 6, nearY: 50, nearToe: 20, farX: 20, farY: 42, farToe: 0,
  grip: -13, brakeX: 0, brakeY: 17, yaw: 1, pitch: 4, climbing: 0, bag: 0,
};

/** Letting the rope run slowly, legs out for the wall. */
export const EASY: Pose = {
  ...REST, hipX: -8, hipY: 18.5, lean: 22, slouch: 1, nearX: 24, nearY: 36, nearToe: -36, farX: 29, farY: 23, farToe: -50,
  grip: -15, pitch: 24, bag: -14,
};

/** Dropping: he lies back, legs straight in front of him. */
export const FAST: Pose = {
  ...REST, hipX: -6, hipY: 19, lean: 34, slouch: 0, nearX: 34, nearY: 25, nearToe: -62, farX: 33, farY: 9, farToe: -78,
  grip: -12, brakeY: 15, pitch: 20, bag: -34,
};

/** One stroke of the climb. Sitting: the knees come up and the hand jammer goes up the rope. */
export const GATHER: Pose = {
  ...REST, hipX: -10, hipY: 24, lean: 17, slouch: 2.6, nearX: 5, nearY: 45, nearToe: 16, farX: 12, farY: 43, farToe: 8,
  grip: -19, brakeY: -12, pitch: -24, climbing: 1, bag: 4,
};
/** ...and standing up in the foot loop. */
export const STAND_UP: Pose = {
  ...GATHER, hipX: -5.5, hipY: 10, lean: -3, slouch: -0.6, nearX: 0, nearY: 53.5, nearToe: 24, farX: 5, farY: 52.5, farToe: 18,
  grip: -13, brakeY: -6, pitch: -30, bag: -5,
};

/** The rope is gone below him: both hands go to what is left of it, and he looks up to see whether it holds. */
export const STUCK: Pose = {
  ...REST, hipX: -7, hipY: 19, lean: 5, slouch: 0.4, nearX: -1, nearY: 60, nearToe: 30, farX: 8, farY: 56, farToe: 20,
  grip: -18, brakeY: -10, pitch: -44, bag: 0,
};

/** On the ground, both hands still on the rope. */
export const LANDED: Pose = {
  ...REST, hipX: -10.5, hipY: 4.5, lean: 2, slouch: 0.6, nearX: -6, nearY: 46, nearToe: 0, farX: -15, farY: 46, farToe: 0,
  grip: -13, brakeY: 0, pitch: 2, bag: -14,
};
/** ...and one of them up for the two at the stove. The camp shows him like this once he is down. */
export const GREETING: Pose = { ...LANDED, brakeX: 6.5, brakeY: -28 };

/** How he sits while he waits: now and then he changes from one to another. */
export const SEATS: Partial<Pose>[] = [
  {},
  { nearX: 18, nearY: 44, nearToe: 2, farX: 8, farY: 49, farToe: 18, lean: 13 },
  { nearX: 0, nearY: 53, nearToe: 28, farX: 16, farY: 44, farToe: 6, lean: 20, hipX: -9 },
  { nearX: 13, nearY: 49, nearToe: 6, farX: 11, farY: 48, farToe: 18, lean: 22, slouch: 2.6 },
  { nearX: 25, nearY: 36, nearToe: -22, farX: 15, farY: 46, farToe: 8, lean: 19, hipX: -8 },
];
