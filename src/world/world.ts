/** Puts the drawing together: which painters run, in which order. Later ones lie on top. Runs in the worker. */
import { clamp, css, lerp, mix, smooth, type RGB } from './noise';
import { heightAt, makeSurface, makeView, type Dem, type Layout, type View } from './geom';
import { makeHollow, type Hollow } from './hollow';
import { INK, MINERALS } from './palette';
import { Pen, type Ctx, type Item } from './pen';
import { sky } from './sky';
import { edgeTree, forest } from './trees';
import { strata, thrustLine } from './strata';
import { beds } from './beds';
import { limestone } from './limestone';
import { groundLine, soil } from './ground';
import { caveWalls } from './cave';
import { spikes, type Spike } from './spikes';
import { stalagmite } from './stalagmite';
import { camp, lake } from './camp';
import { rope } from './rope';

export interface World {
  L: Layout; dem: Dem; V: View;
  k: number;                          // size of the drawn marks, 1 at a 1440 px window
  surf(x: number): number;            // y of the ground
  metres(x: number): number;          // real height of the ground
  mouth: number;                      // y where the shaft opens
  thrust(x: number): number;          // lower edge of the folded block, upper edge of the first layer
  layerEdge(i: number, x: number): number;   // lower edge of project layer i, wavy
  calm(x: number, y: number, pad?: number): number;   // 0 on a text, 1 at `pad` px from it
  mineral(y: number, base: RGB, of: (m: (typeof MINERALS)['iron']) => RGB): RGB;   // `base` turned to the mineral of this depth
  hollow: Hollow; voids: Path2D;      // set by digCave
  rules: Spike[]; loose: Spike[];     // set by digCave
  pens: { dark: Pen; soft: Pen; light: Pen };
  early: Item[]; late: Item[];        // above and in the rock; in the cave
}

export function buildWorld(L: Layout, dem: Dem): World {
  const V = makeView(L, dem), surf = makeSurface(L, dem, V), { W } = L;
  const w: World = {
    L, dem, V, surf, k: L.phone ? 0.62 : clamp(W / 1440, 0.8, 1.25), mouth: surf(L.rope.x),
    metres: x => heightAt(dem, lerp(V.u0, V.u1, x / W), V.v0),
    thrust: thrustLine(L), layerEdge: () => 0,
    calm: (x, y, pad = 46) => {
      let m = 1;
      for (const r of L.calm) {
        const dx = Math.max(r.x - x, 0, x - r.x - r.w), dy = Math.max(r.y - y, 0, y - r.y - r.h);
        if (dx < pad && dy < pad) m = Math.min(m, Math.hypot(dx, dy) / pad);
      }
      return m;
    },
    mineral: (y, base, of) => {
      let c = base;
      const fade = L.phone ? 110 : 190;
      for (const z of L.minerals) {
        const t = smooth(z.from - fade, z.from + fade, y) * (1 - smooth(z.to - fade, z.to + fade, y));
        if (t > 0) c = mix(c, of(MINERALS[z.kind]), t);
      }
      return c;
    },
    hollow: { at: () => 80, loops: [] }, voids: new Path2D(), rules: [], loose: [],
    pens: { dark: new Pen(css(INK, 0.82)), soft: new Pen(css(INK, 0.42)), light: new Pen('rgba(240,244,240,.5)') },
    early: [], late: [],
  };
  const out = w.early, ink: Item[] = [];
  out.push(...sky(w), ...forest(w, 2, 0.42), ...forest(w, 1, 0.2), ...strata(w, ink));
  out.push(...beds(w, ink), ...soil(w, ink), ...limestone(w));
  // the ink of the strata and the layers lies over all fills
  out.push(...ink, ...w.pens.soft.items(), ...w.pens.light.items(), ...w.pens.dark.items());
  out.push(...groundLine(w), ...forest(w, 0, 0), edgeTree(w));
  return w;
}

/** The cave comes second: it takes longer, and the first screen does not need it. */
export function digCave(w: World) {
  w.hollow = makeHollow(w.L, w.mouth);
  const walls = caveWalls(w);
  w.late.push(...walls.back, ...spikes(w), ...walls.edge, ...stalagmite(w), ...lake(w), camp(w), rope(w));
}

/** Paint everything that touches this strip of the page. */
export function drawStrip(w: World, c: Ctx, y0: number, y1: number) {
  for (const list of [w.early, w.late]) for (const it of list) if (it.y1 > y0 && it.y0 < y1) it.draw(c);
}
