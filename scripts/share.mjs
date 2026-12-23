// Makes public/share.png (1200x630), the picture that chat apps and LinkedIn show for a link to the page.
// It opens the running page, hides its text, and writes the name and one sentence over the summit drawing.
//
//   npm run build && npm run preview
//   PLAYWRIGHT=<folder>/node_modules/playwright node scripts/share.mjs http://127.0.0.1:4173/
//
// Options: --out <file>, --view <width> (the window width the drawing is made for: smaller means bolder),
// --drawing <selector> (the element that holds the drawing).
// Playwright is not in package.json, because nothing else here needs it.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import zlib from 'node:zlib';
import { PNG } from 'pngjs';

const NAME = 'Irakli Dzaganishvili';
const SENTENCE = 'I build software that takes weeks of work down to minutes.';
const WIDTH = 1200;
const HEIGHT = 630;
const LIMIT = 600_000;

const args = process.argv.slice(2);
const option = (name, otherwise) => (args.includes(name) ? args[args.indexOf(name) + 1] : otherwise);
const root = path.resolve(import.meta.dirname, '..');
const url = args[0] && !args[0].startsWith('--') ? args[0] : 'http://127.0.0.1:4173/';
const out = path.resolve(option('--out', path.join(root, 'public/share.png')));
const view = Number(option('--view', WIDTH));
const drawing = option('--drawing', '#world');

async function loadPlaywright() {
  const folder = process.env.PLAYWRIGHT;
  const module = await import(folder ? pathToFileURL(path.resolve(folder, 'index.js')).href : 'playwright');
  return module.chromium ? module : module.default;
}

/* ---- the picture */

// Runs in the page. Hides everything except the drawing, without changing the layout it is drawn around.
function hideText(selector) {
  const picture = document.querySelector(selector);
  if (!picture) throw new Error(`Nothing on the page matches ${selector}`);
  for (const element of document.body.children) {
    if (!element.contains(picture)) element.style.setProperty('opacity', '0', 'important');
  }
}

// Runs in the page. Sizes are for a 1200 px wide picture, and `scale` fits them to the window.
async function writeText({ name, sentence, title, text, scale }) {
  const fonts = [new FontFace('Share Title', `url(${title})`), new FontFace('Share Text', `url(${text})`)];
  for (const font of fonts) document.fonts.add(await font.load());

  const card = document.createElement('div');
  card.style.cssText = `position: fixed; left: 0; top: 0; z-index: 99; width: 1200px; height: 630px;
    transform: scale(${scale}); transform-origin: 0 0; color: #14303d;`;
  const h1 = document.createElement('div');
  h1.textContent = name;
  h1.style.cssText = `position: absolute; left: 56px; top: 50px; white-space: nowrap;
    font: 400 95px/1 'Share Title'; letter-spacing: -.018em;`;
  const p = document.createElement('div');
  p.textContent = sentence;
  p.style.cssText = `position: absolute; left: 60px; top: 184px; width: 500px; text-wrap: balance;
    font: 400 37px/1.2 'Share Text'; font-feature-settings: 'lnum';`;
  card.append(h1, p);
  document.body.append(card);
}

const fontUrl = (file) =>
  `data:font/woff2;base64,${fs.readFileSync(path.join(root, 'public/fonts', file)).toString('base64')}`;

async function takePicture() {
  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: view, height: Math.round((view * HEIGHT) / WIDTH) },
      deviceScaleFactor: WIDTH / view,
      reducedMotion: 'reduce',
    });
    await page.goto(url, { waitUntil: 'load' });
    await page.evaluate(hideText, drawing);

    // The drawing arrives in pieces from a worker. It is finished when nothing has changed for a second.
    const deadline = Date.now() + 60_000;
    let before = null;
    let calm = 0;
    while (calm < 4) {
      if (Date.now() > deadline) throw new Error('The drawing did not come to rest within a minute');
      await page.waitForTimeout(250);
      const now = await page.screenshot();
      calm = before?.equals(now) ? calm + 1 : 0;
      before = now;
    }

    await page.evaluate(writeText, {
      name: NAME,
      sentence: SENTENCE,
      title: fontUrl('glyphic.woff2'),
      text: fontUrl('alegreya-500.woff2'),
      scale: view / WIDTH,
    });
    return PNG.sync.read(await page.screenshot());
  } finally {
    await browser.close();
  }
}

/* ---- a small PNG: 256 colours instead of millions */

// Splits the colours in the picture into 256 groups, always splitting the group that is spread out most.
function choosePalette({ data }) {
  const counts = new Map();
  for (let i = 0; i < data.length; i += 4) {
    const key = ((data[i] >> 2) << 12) | ((data[i + 1] >> 2) << 6) | (data[i + 2] >> 2);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const colours = [...counts].map(([key, count]) => ({
    // the square root keeps small bright things, like the walkers, from losing to the sky
    weight: Math.sqrt(count),
    rgb: [key >> 12, (key >> 6) & 63, key & 63].map((v) => v * 4 + 2),
  }));

  const describe = (members) => {
    const weight = members.reduce((sum, c) => sum + c.weight, 0);
    const mean = [0, 1, 2].map((k) => members.reduce((sum, c) => sum + c.weight * c.rgb[k], 0) / weight);
    const spread = [0, 1, 2].map((k) => members.reduce((sum, c) => sum + c.weight * (c.rgb[k] - mean[k]) ** 2, 0));
    const widest = spread.indexOf(Math.max(...spread));
    return { members, mean, widest, spread: spread[widest] };
  };

  const groups = [describe(colours)];
  while (groups.length < 256) {
    groups.sort((a, b) => a.spread - b.spread);
    const { members, mean, widest, spread } = groups.pop();
    if (!spread) throw new Error('The picture has fewer than 256 colours, so something is missing from it');
    groups.push(describe(members.filter((c) => c.rgb[widest] < mean[widest])));
    groups.push(describe(members.filter((c) => c.rgb[widest] >= mean[widest])));
  }
  return groups.map((group) => group.mean.map(Math.round));
}

function useColours({ data }, palette) {
  const nearest = new Map();
  const indexed = Buffer.alloc(data.length / 4);
  for (let i = 0; i < indexed.length; i++) {
    const [r, g, b] = data.subarray(i * 4, i * 4 + 3);
    const key = (r << 16) | (g << 8) | b;
    if (!nearest.has(key)) {
      let best = 0;
      let closest = Infinity;
      palette.forEach(([pr, pg, pb], index) => {
        const distance = 2 * (r - pr) ** 2 + 4 * (g - pg) ** 2 + 3 * (b - pb) ** 2;
        if (distance < closest) [closest, best] = [distance, index];
      });
      nearest.set(key, best);
    }
    indexed[i] = nearest.get(key);
  }
  return indexed;
}

// pngjs cannot write pictures with a palette, but the format is simple enough to write here.
function encode({ width, height }, palette, indexed) {
  const chunk = (type, body) => {
    const named = Buffer.concat([Buffer.from(type, 'latin1'), body]);
    const length = Buffer.alloc(4);
    const checksum = Buffer.alloc(4);
    length.writeUInt32BE(body.length);
    checksum.writeUInt32BE(zlib.crc32(named));
    return Buffer.concat([length, named, checksum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 3, 0, 0, 0], 8); // 8 bits per pixel, palette, not interlaced
  const rows = Buffer.alloc((width + 1) * height); // each row starts with a 0: no filter
  for (let y = 0; y < height; y++) indexed.copy(rows, y * (width + 1) + 1, y * width, (y + 1) * width);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('PLTE', Buffer.from(palette.flat())),
    chunk('IDAT', zlib.deflateSync(rows, { level: 9, memLevel: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const picture = await takePicture();
if (picture.width !== WIDTH || picture.height !== HEIGHT) {
  throw new Error(`The picture came out ${picture.width}x${picture.height}, try another --view`);
}
const palette = choosePalette(picture);
const png = encode(picture, palette, useColours(picture, palette));
if (png.length > LIMIT) throw new Error(`The picture is ${png.length} bytes, more than ${LIMIT}`);
fs.writeFileSync(out, png);
console.log(`${out}: ${WIDTH}x${HEIGHT}, ${Math.round(png.length / 1000)} KB`);
