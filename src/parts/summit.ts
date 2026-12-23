/** The summit: the words in the sky and the people on the ridge. */
import { walker } from '../figures';
import { stage, type Layout } from '../stage';

const results = document.querySelector('.results')!;

stage.add({
  measure(L) { const b = stage.box(results); L.sky = b.y + b.h; },
  drawn(d) { placeWalkers(d.trail, stage.layout); },
  frame(f) {
    // nobody walks when nobody looks
    const idle = f.y > stage.layout.vh * 1.1;
    if (idle !== stage.world.classList.contains('idle')) stage.world.classList.toggle('idle', idle);
  },
});

/** Fourteen people on the snow ridge. `trail` is the line of the ground, x, y, x, y ... from the left edge to the right. */
export function placeWalkers(trail: number[], L: Layout) {
  const world = stage.world;
  world.querySelectorAll('.walker').forEach(w => w.remove());
  const tall = L.phone ? 18 : Math.min(27, Math.max(22, L.W / 60)), gap = tall * (L.phone ? .76 : .95), snow = L.phone ? 2.5 : 4;
  // walk the line by its length, so the gaps are the same on the flat and on the steep; it goes on a little past the edge of the page
  const pts = [...trail, trail[trail.length - 2] + 40, trail[trail.length - 1]], run = [0];
  for (let i = 2; i < pts.length; i += 2) run.push(run[run.length - 1] + Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]));
  const reach = (x: number) => run[Math.min(run.length - 1, Math.round(x / (trail[2] - trail[0])))], lead = reach(L.W * (L.phone ? .96 : .905)), trek = run[run.length - 1] - lead + 13 * gap * 1.1;
  const spot = (d: number) => { let i = run.findIndex(r => r > d); if (i < 1) i = run.length - 1; const t = Math.min(1, (d - run[i - 1]) / (run[i] - run[i - 1])); return [0, 1].map(k => (pts[i * 2 - 2 + k] + (pts[i * 2 + k] - pts[i * 2 - 2 + k]) * t - k * snow).toFixed(1)).join(' '); };
  for (let i = 0; i < 14; i++) {
    const w = walker(i), h = tall * [1, .94, 1.05, .9, .98][i % 5], from = lead - gap * (i + [0, .14, -.1, .08][i % 4]), line: string[] = [];
    for (let d = 0; d < trek; d += 6) line.push(spot(from + d));
    // everyone walks a path of the same length at the same pace, so the group stays together and sets out again together
    Object.assign(w.style, { width: h * 26 / 48 + 'px', height: h + 'px', margin: '0', transformOrigin: '50% 100%', offsetPath: `path("M${line.join(' ')}")`, offsetDistance: '0%', animationDuration: trek / 1.7 + 's' });
    world.append(w);
  }
}
