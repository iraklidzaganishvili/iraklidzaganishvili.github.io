// Makes src/data/dem.bin and src/data/dem.json: the real heights that the ridge is drawn from.
//
//   node scripts/heights.mjs                  download what is needed and write both files
//   node scripts/heights.mjs --check          write nothing, only compare with the committed files
//   node scripts/heights.mjs --walk <file>    read the walk from a file or another URL
//   node scripts/heights.mjs --tiles <dir>    keep the downloaded tiles there (default: the temp folder)
//
// Heights: Terrain Tiles on AWS, https://registry.opendata.aws/terrain-tiles/ (Mapzen, Tilezen), which
// here come from NASA's SRTM. Attribution for every source in the tiles:
// https://github.com/tilezen/joerd/blob/master/docs/attribution.md
// Walk: Lagodekhi to the Black Rocks Lake, from https://github.com/iraklidzaganishvili/hiker
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PNG } from 'pngjs';

const TILES = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium';
const WALKS = 'https://raw.githubusercontent.com/iraklidzaganishvili/hiker/main/data/hikes.json';
const WALK_ID = '08722fee-6b4b-4ee5-bf4a-05c1d2c98e13';
const LAKE = [46.3829, 41.9217];

// The block of land, in metres. u runs from the village to the lake, v runs into the picture (north-west).
const U = { from: -4000, to: 17600, step: 75 };
const V = { from: -4400, to: 7000, step: 95 };
// Heights are kept in steps of 4 m. The drawing adds finer detail than that by itself.
const HEIGHT_STEP = 4;

const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const tileFolder = option('--tiles') ?? path.join(os.tmpdir(), 'terrain-tiles');
const dataFolder = path.resolve(import.meta.dirname, '../src/data');

async function download(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

/* ---- the direction of the cut comes from the walk */

async function readWalk() {
  const source = option('--walk') ?? WALKS;
  const text = /^https?:/.test(source) ? await download(source) : fs.readFileSync(source);
  const walk = JSON.parse(text.toString()).find((hike) => hike.id === WALK_ID);
  if (!walk) throw new Error(`No walk ${WALK_ID} in ${source}`);
  return walk.route.coordinates;
}

const walk = await readWalk();
// Four decimals are about 10 m, which is closer than the heights are anyway.
const [lon0, lat0] = walk[0].map((degrees) => Number(degrees.toFixed(4)));

// One degree in metres around here. The block is 22 km wide, so treating it as flat is good enough.
const metresPerLon = 111320 * Math.cos((41.9 * Math.PI) / 180);
const metresPerLat = 111130;
const toMetres = ([lon, lat]) => [(lon - lon0) * metresPerLon, (lat - lat0) * metresPerLat];

// The walk goes to the lake and back, so its far end is the recorded point closest to the lake.
const distanceTo = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const lake = toMetres(LAKE);
const farEnd = walk.map(toMetres).reduce((best, p) => (distanceTo(p, lake) < distanceTo(best, lake) ? p : best));
const length = Math.hypot(...farEnd);
const east = farEnd[0] / length;
const north = farEnd[1] / length;

function toLonLat(u, v) {
  const metresEast = u * east - v * north;
  const metresNorth = u * north + v * east;
  return [lon0 + metresEast / metresPerLon, lat0 + metresNorth / metresPerLat];
}

/* ---- heights from the tiles */

const ZOOM = 12;
const WORLD = 2 ** ZOOM * 256; // width of the whole map in pixels
const tiles = new Map();

async function loadTile(x, y) {
  const file = path.join(tileFolder, `${ZOOM}-${x}-${y}.png`);
  if (!fs.existsSync(file)) fs.writeFileSync(file, await download(`${TILES}/${ZOOM}/${x}/${y}.png`));
  const { data } = PNG.sync.read(fs.readFileSync(file));
  // Terrarium format: a height in metres is split over red, green and blue.
  return Float32Array.from({ length: 256 * 256 }, (_, i) => {
    const [r, g, b] = data.subarray(i * 4, i * 4 + 3);
    return r * 256 + g + b / 256 - 32768;
  });
}

async function pixel(x, y) {
  const key = `${x >> 8}/${y >> 8}`;
  if (!tiles.has(key)) tiles.set(key, loadTile(x >> 8, y >> 8));
  return (await tiles.get(key))[(y & 255) * 256 + (x & 255)];
}

async function heightAt([lon, lat]) {
  const phi = (lat * Math.PI) / 180;
  const x = ((lon + 180) / 360) * WORLD - 0.5;
  const y = ((1 - Math.log(Math.tan(phi) + 1 / Math.cos(phi)) / Math.PI) / 2) * WORLD - 0.5;
  const [px, py] = [Math.floor(x), Math.floor(y)];
  const [a, b] = [x - px, y - py];
  return (
    (await pixel(px, py)) * (1 - a) * (1 - b) +
    (await pixel(px + 1, py)) * a * (1 - b) +
    (await pixel(px, py + 1)) * (1 - a) * b +
    (await pixel(px + 1, py + 1)) * a * b
  );
}

/* ---- pack them: each height is stored as the difference from its neighbour on the left */

fs.mkdirSync(tileFolder, { recursive: true });
const nu = Math.round((U.to - U.from) / U.step) + 1;
const nv = Math.round((V.to - V.from) / V.step) + 1;
const packed = new Uint8Array(nu * nv * 2);
let lowest = Infinity;
let highest = -Infinity;

for (let j = 0; j < nv; j++) {
  let left = 0;
  for (let i = 0; i < nu; i++) {
    const height = await heightAt(toLonLat(U.from + i * U.step, V.from + j * V.step));
    lowest = Math.min(lowest, height);
    highest = Math.max(highest, height);
    const steps = Math.round(height / HEIGHT_STEP);
    const difference = steps - left;
    left = steps;
    // Zigzag, so small negative numbers stay small. All the low bytes come first and then all the high
    // ones, which are nearly all zero: gzip makes much less of that than of pairs.
    const zigzag = (difference << 1) ^ (difference >> 15);
    packed[j * nu + i] = zigzag & 255;
    packed[nu * nv + j * nu + i] = (zigzag >> 8) & 255;
  }
}
const grid = JSON.stringify({ u0: U.from, v0: V.from, du: U.step, dv: V.step, nu, nv, q: HEIGHT_STEP });

console.log(`${nu} x ${nv} heights from ${tiles.size} tiles, ${Math.round(lowest)} to ${Math.round(highest)} m`);
console.log(`The straight line from the village to the lake is ${(length / 1000).toFixed(1)} km`);

const outputs = [['dem.bin', Buffer.from(packed)], ['dem.json', Buffer.from(grid)]];
if (args.includes('--check')) {
  for (const [name, body] of outputs) {
    const same = body.equals(fs.readFileSync(path.join(dataFolder, name)));
    console.log(`${name}: ${same ? 'the same as the committed file' : 'DIFFERENT from the committed file'}`);
    if (!same) process.exitCode = 1;
  }
} else {
  for (const [name, body] of outputs) fs.writeFileSync(path.join(dataFolder, name), body);
}
