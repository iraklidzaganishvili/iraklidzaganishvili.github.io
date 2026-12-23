/** Colours shared by the painters. */
import { hex, type RGB } from './noise';
import type { Mineral } from './geom';

export const INK = hex('#17303c'), UMBER = hex('#2e2019'), SKY0 = hex('#bcd6e2'), SKY1 = hex('#e9f0ea'), HAZE = hex('#d3e2e4');

/** The project layers from the top: the app, Hiker, robotics. */
export const BEDS = ['#344d5c', '#b4c0a4', '#dfbd77'].map(hex);

export const LIME = hex('#d9caaf'), LIME_BANDS = ['#cdb898', '#d3ab86', '#a9a094'].map(hex), WALL = hex('#a98f70'), CALCITE = hex('#f2e6cf');

/** What colours the limestone around each chamber. `rock` and `bands` are the cut face, `wall` the back wall of the cave. */
export const MINERALS: Record<Mineral, { rock: RGB; bands: RGB[]; wall: RGB }> = {
  iron: { rock: hex('#b8674c'), bands: ['#93402b', '#cd8a5e', '#7c4038'].map(hex), wall: hex('#8f5640') },
  green: { rock: hex('#87a187'), bands: ['#567a68', '#a8b893', '#6b8a80'].map(hex), wall: hex('#74896f') },
  slate: { rock: hex('#7d8fa9'), bands: ['#546a8b', '#9fabb9', '#6a6b93'].map(hex), wall: hex('#6a7b90') },
  ochre: { rock: hex('#d3a550'), bands: ['#b67f2e', '#e8c983', '#a56f33'].map(hex), wall: hex('#b48c49') },
};

/** The mountains behind the cut, in the family of the strata. Shade and deep are laid over the others, so one shape darkens snow, rock and wood alike. */
export const LAND = {
  snow: hex('#fcfdf9'), crag: hex('#9aa5b2'), rock: hex('#dcc6a2'), grass: hex('#b9c49a'), wood: hex('#557f61'), leaf: hex('#7da074'),
  shade: hex('#99b1cf'), deep: hex('#a0aec8'),
};
