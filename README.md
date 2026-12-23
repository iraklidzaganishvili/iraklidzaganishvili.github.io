# My personal site

This is the code of my website, https://iraklidzaganishvili.github.io. It is one drawing of a mountain cut in half. You start on the ridge, scroll down through my projects and end up in a cave, where the pointer is your headlamp.

There is no framework and no image file of the mountain. The code draws it in your browser, around the text.

I built it with AI coding agents, mostly Claude Code.

## How it is drawn

The ridge is real. `scripts/heights.mjs` reads the heights of the land beside my hiking group's walk from Lagodekhi to the Black Rocks Lake and packs them into `src/data/dem.bin`, which is 70 KB. The rock below the ground is made up.

The page first lays out its text like any other page. Then it measures where each part ended up and sends that to a Web Worker, which paints the mountain in tiles to fit, starting with the ones you can see. That way the drawing always fits the text, and the browser does the scrolling.

The headlamp is a WebGL2 shader. The worker also paints how far each bit of rock sticks out, and the shader uses that to light it from where your pointer is. Without WebGL the cave is drawn already lit, and without JavaScript you can still read everything except the attack demo and the rule list.

## WinStride runs in it

[WinStride](https://github.com/Ofish-Ofish/WinStride) is the Windows threat detection platform I built with my teammate Ofir. When you try an attack on the page, WinStride's own engine checks the events against its 130 rules, in a second worker. Only the network and the events are made up.

Its files are in `src/winstride/` exactly as they are in its repo at commit b11695b. `src/winstride/UPSTREAM.txt` has the hash that git gives each file there. Before every build `scripts/provenance.mjs` hashes the copies the same way, and if one of them differs the build stops.

`npm run verify` runs every attack, every change the page suggests and 480 normal events through the engine and checks what the page says about each. It also feeds the rule box broken and hostile rule texts.

## Run it

You need Node 22.13 or newer.

```bash
npm install
npm run dev
```

`npm run build` puts the finished page in `dist/`. A push to `main` builds it and puts it online.

## Where things are

| Path | What it is |
|---|---|
| `index.html`, `src/sections/` | All of the text, one file for each part of the page |
| `src/styles/`, `src/parts/` | How each part looks and what it does |
| `src/stage.ts` | Measures the page, runs the frames and moves the lamp |
| `src/world/` | The drawing, one file for each thing drawn |
| `src/winstride/` | WinStride's files, never edited |
| `src/engine/` | The worker that runs them |
| `scripts/` | Makes the heights, routes, fonts and link picture, and checks that nothing private gets published |

## Sources and licenses

- **Code:** GPL-3.0, because WinStride's engine is inside. See `LICENSE`.
- **My texts, photos and resume** are not under the GPL. All rights reserved.
- **Heights:** [Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/), by Mapzen, from SRTM and [other public sources](https://github.com/tilezen/joerd/blob/master/docs/attribution.md). SRTM terrain data courtesy of the U.S. Geological Survey. The walk is from my [hiker](https://github.com/iraklidzaganishvili/hiker) repo.
- **Routes:** from the same repo. Some of the lines follow [OpenStreetMap](https://www.openstreetmap.org/copyright) trails, © OpenStreetMap contributors.
- **YAML reader:** js-yaml by Vitaly Puzrin, MIT license. The license is in `public/licenses.txt`.
- **Fonts:** Faculty Glyphic, Alegreya Sans and Noto Serif Georgian, under the SIL Open Font License. The licenses are next to the files in `public/fonts/`.
