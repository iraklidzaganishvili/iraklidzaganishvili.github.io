// Makes src/data/ridge.json from src/data/dem.bin: only the two rows of heights on either side of the cut.
//
//   node scripts/ridge.mjs          run it again after scripts/heights.mjs
//
// The worker needs the whole block of land to paint the mountains. The line of the ridge needs these two rows, and
// they are small enough to come with the page, so the ridge can be drawn before the worker has its data.
import fs from 'node:fs';
import path from 'node:path';

const CUT = -1500;                                // v of the cut in metres, as in src/world/geom.ts
const folder = path.resolve(import.meta.dirname, '../src/data');
const meta = JSON.parse(fs.readFileSync(path.join(folder, 'dem.json'), 'utf8'));
const bytes = fs.readFileSync(path.join(folder, 'dem.bin'));

const cells = meta.nu * meta.nv, first = Math.floor((CUT - meta.v0) / meta.dv), h = [];
for (let row = first; row < first + 2; row++) {
  let steps = 0;
  for (let k = 0; k < meta.nu; k++) {
    const i = row * meta.nu + k, z = bytes[i] | (bytes[cells + i] << 8);
    steps += (z >> 1) ^ -(z & 1);
    h.push(steps * meta.q);
  }
}
const ridge = { ...meta, v0: meta.v0 + first * meta.dv, nv: 2, h };
fs.writeFileSync(path.join(folder, 'ridge.json'), JSON.stringify(ridge) + '\n');
console.log(`ridge.json: ${h.length} heights, ${Math.min(...h)} to ${Math.max(...h)} m`);
