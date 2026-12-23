// Makes src/data/hikes.json, the plate of 49 routes in the Hiker layer, from the data of my public hiking map.
//
//   node scripts/hikes.mjs [hikes.json]      without a file it is read from github.com/iraklidzaganishvili/hiker
//
// What is kept of a route is its shape, its length and a name. Where on Earth it is, the dates and everything else stay
// out. All routes have the same scale and north is up. Where each one lies on the plate is worked out here, once for a wide plate
// and once for the squarer one of a phone, so the page only has to draw.
import fs from 'node:fs';
import path from 'node:path';

const SOURCE = 'https://raw.githubusercontent.com/iraklidzaganishvili/hiker/HEAD/hikes.json';
const OUT = path.resolve(import.meta.dirname, '../src/data/hikes.json');

/** One step of the stored coordinates, km. A route is drawn at about 10 px per km, so this is far below a pixel. */
const UNIT = 0.02;
/** How far a simplified line may be from the real one, km. */
const TOLERANCE = 0.02;

/** The plates: size in km, and the corner that stays free for the scale bar. */
const PLATES = {
  wide: { w: 52, h: 37.5, bar: { w: 7.5, h: 3 } },
  tall: { w: 46, h: 37.5, bar: { w: 8.5, h: 4 } },
};

const PLACES = ['Georgia', 'Czechia', 'New England'];

/** The one that is drawn when the plate comes into view: the walk whose ridge is the summit of this page. */
const FIRST = 'Lagodekhi to Black Rocks Lake';

/** The names on the map are mostly Georgian. These are the same routes for readers of English, by where they start and end. */
const NAMES = {
  'ბეთანიის დასახლება - ბეთანიის მონასტერი': 'Betania village to the monastery',
  'სამშვილდე - ძეძვები - სამშვილდე': 'Samshvilde, Dzedzvebi and back',
  'კოჯორი - ჩანჩქერები - კოჯორი': 'Kojori to the waterfalls and back',
  'ნინოხევის ჩანჩქერი': 'Ninoskhevi waterfall',
  'სამადლო - ახალდაბა - ვერე - საბურთალო': 'Samadlo to Saburtalo',
  'ციხედიდის ხეობა - მარტაზის ხეობა - სოფ.არმაზი': 'Tsikhedidi gorge to Armazi',
  'არმაზი - ჭილის ტბა - მუხათგვერდის სასაფლაო': 'Armazi to Mukhatgverdi',
  'რუსთაველის მეტრო - წავკისი': 'Rustaveli metro to Tsavkisi',
  'ახალდაბა': 'From Akhaldaba',
  'ვაკის პარკი - კუს ტბა - უძო - კოჯორი': 'Vake Park to Kojori',
  'tbilisi - sea - mishas - tunnels - gldani': 'Tbilisi Sea to Gldani',
  'კარსანი - ჭილის ტბა - მუხათგვერდის სასაფლაო': 'Karsani to Mukhatgverdi',
  'ასურეთი - კაბენის მონასტერი - კოჯორი': 'Asureti to Kojori via Kabeni',
  'სოფ.დიდგორი - ძველი ვეძისი - ლისის ტბა': 'Didgori to Lisi Lake',
  'წოდორეთი - ლისის ტბა': 'Tsodoreti to Lisi Lake',
  'ბაგები - წავკისის ტბა - რუსთაველი': 'Bagebi to Rustaveli',
  'ერტისი - კიკეთი': 'Ertisi to Kiketi',
  'samshvldis - qalaqi - kanioni - khidi': 'Samshvilde town and canyon',
  'ასურეთი - კიკეთი': 'Asureti to Kiketi',
  'კარსანი - მთა ქართლი - ჭილის ტბა - თელოვანი (1)': 'Karsani to Telovani',
  'tskneti - napetvrevi - agaraki': 'Tskneti to Agaraki',
  'ძეგვი - კარსანი': 'Dzegvi to Karsani',
  'კიკეთი - კაბენი - კოჯორი': 'Kiketi to Kojori via Kabeni',
  'ნორიო - მარტყოფის მონასტერი - თიანეთის ტრასა': 'Norio to the Tianeti road',
  'დიდგორი - ჭილის ტბა - სოფ. დიღომი': 'Didgori to Dighomi',
  'სოფ.დიდგორი - წოდორეთი': 'Didgori to Tsodoreti',
  'ნორიო - მარტყოფის მონასტერი - გლდანი': 'Norio to Gldani via Martkopi',
  'საგურამო - ზედაზენი - გლდანი': 'Saguramo to Gldani via Zedazeni',
  'წეროვანი - სხალტბა - შიო მღვიმე - ძეგვი': 'Tserovani to Dzegvi',
  'ფარცხისი - კიკეთი': 'Partskhisi to Kiketi',
  'ზანავი - ზემო ნუნისი - ქვიშხეთი': 'Zanavi to Kvishkheti',
  'ასურეთი - კოჯორი - კუს ტბა - ვაკის პარკი': 'Asureti to Vake Park',
  'ჩარგალი - ქედი - ჩარგალი': 'Chargali, up the ridge and back',
  'ჩაჩუბეთი - რკონი - გოსტიბე - ჩაჩუბეთი': 'Chachubeti, Rkoni and back',
  'ჩოლმანი - კლდეკარი - მანგლისი': 'Cholmani to Manglisi via Kldekari',
  'თამარღელე - ჭიჩოს.უღ. - ჩიჭო': 'Tamarghele to Chicho',
  'რკონი - ლული - ატენი': 'Rkoni to Ateni via Luli',
  'ლაგოდეხი - შავი კლდეების ტბა - ლაგოდეხი': 'Lagodekhi to Black Rocks Lake',
  'Budčice - Bohdaneč - Budčice': 'Budčice, Bohdaneč and back',
  'Rataje - Divišov - Šternberk': 'Rataje to Šternberk via Divišov',
  'Týniště - Malešov - Kutná Hora': 'Týniště to Kutná Hora via Malešov',
  'Welch - Dickey Loop': 'Welch and Dickey loop',
  'Mount Eisenhower (Edmands Path)': 'Mount Eisenhower, Edmands Path',
  'Mount Monadnock (White Dot Trail)': 'Mount Monadnock, White Dot Trail',
  'Mount Cardigan': 'Mount Cardigan',
  'Mount Moosilauke': 'Mount Moosilauke',
  'Wachusett Mountain Loop': 'Wachusett Mountain loop',
  'Royalston Falls (Tully Trail / NET)': 'Royalston Falls, Tully Trail',
  'Boston Marathon Route (bike)': 'Boston Marathon route, by bike',
};

/* ---- the routes */

/** Names in the data came from file names: a date at the end, underscores for dots, dashes with and without spaces. */
const tidy = name => name
  .replace(/[\s._-]*20\d\d[\s._-]+\d\d?[\s._-]+\d\d?.*$/, '')
  .replace(/_/g, '.')
  .replace(/\s*-\s*/g, ' - ')
  .replace(/\s*-?\s*\?\?\?/, '')
  .trim();

const length = line => line.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - line[i][0], p[1] - line[i][1]), 0);

/** Longitude and latitude to km east and km south of the first point. Good to a few metres over the size of a walk. */
function flatten(coordinates) {
  const [lon0, lat0] = coordinates[0], degree = 6371.0088 * Math.PI / 180;
  const middle = (Math.min(...coordinates.map(c => c[1])) + Math.max(...coordinates.map(c => c[1]))) / 2;
  const across = degree * Math.cos(middle * Math.PI / 180);
  return coordinates.map(([lon, lat]) => [(lon - lon0) * across, (lat0 - lat) * degree]);
}

/** Douglas and Peucker: drop every point that the line passes close enough to without it. */
function simplify(line) {
  if (line.length < 3) return line;
  const a = line[0], b = line.at(-1), l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  let far = 0, at = 0;
  for (let i = 1; i < line.length - 1; i++) {
    const p = line[i];
    const d = l < 1e-6
      ? Math.hypot(p[0] - a[0], p[1] - a[1])
      : Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / l;
    if (d > far) { far = d; at = i; }
  }
  if (far <= TOLERANCE) return [a, b];
  return [...simplify(line.slice(0, at + 1)).slice(0, -1), ...simplify(line.slice(at))];
}

function read(hike) {
  const line = flatten(hike.route.coordinates), real = length(line), name = tidy(hike.name), lon = hike.route.coordinates[0][0];
  let km = hike.distance;
  if (Math.abs(real / km - 1) > 0.05) {
    console.log(`length in the data is wrong: ${name} says ${km} km, its line is ${real.toFixed(2)} km long. The line is used.`);
    km = real;
  }
  if (!NAMES[name]) console.log(`no English name: ${name}`);

  const small = simplify(line), x0 = Math.min(...small.map(p => p[0])), y0 = Math.min(...small.map(p => p[1]));
  const steps = small.map(p => [Math.round((p[0] - x0) / UNIT), Math.round((p[1] - y0) / UNIT)]);
  return {
    name: NAMES[name] ?? `Route in ${PLACES[lon < 0 ? 2 : lon > 30 ? 0 : 1]}`,
    place: lon < 0 ? 2 : lon > 30 ? 0 : 1,
    km: Math.round(km * 10) / 10,
    recorded: hike.distance,
    drawn: length(steps) * UNIT,
    steps,
    start: steps[0],
    // the rest is relative, so the same text works wherever the route lies: "l12-7 3 4"
    path: 'l' + steps.slice(1).map((p, i) => [p[0] - steps[i][0], p[1] - steps[i][1]]).flat().join(' ').replace(/ -/g, '-'),
  };
}

/* ---- the plate: every line as far as it can be from its neighbours and from the edge */

const CELL = 0.3;                                 // km
let seed = 7;
const random = () => ((seed = Math.imul(seed ^ (seed >>> 15), 2246822519) + 374761393 | 0) >>> 0) / 2 ** 32;

/** the route as points about one cell apart, relative to its upper left corner, in cells */
function dots({ steps }) {
  const out = [];
  for (let i = 1; i < steps.length; i++) {
    const [ax, ay] = steps[i - 1], [bx, by] = steps[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) * UNIT / CELL));
    for (let k = 0; k < n; k++) out.push([(ax + (bx - ax) * k / n) * UNIT / CELL, (ay + (by - ay) * k / n) * UNIT / CELL]);
  }
  out.push(steps.at(-1).map(v => v * UNIT / CELL));
  return out;
}

/** For every cell, how far it is to the nearest line that is already there or to the edge (two passes, 3-4 chamfer). */
function distances(cols, rows, lines, bar) {
  const d = new Float32Array(cols * rows).fill(1e6);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const edge = Math.min(x, y, cols - 1 - x, rows - 1 - y);
    d[y * cols + x] = x < bar.w / CELL && y > rows - bar.h / CELL ? 0 : edge;
  }
  for (const line of lines) for (const [x, y] of line) {
    const cx = Math.round(x), cy = Math.round(y);
    if (cx >= 0 && cy >= 0 && cx < cols && cy < rows) d[cy * cols + cx] = 0;
  }
  const S = Math.SQRT2;
  for (let y = 1; y < rows; y++) for (let x = 1; x < cols - 1; x++) {
    const i = y * cols + x;
    d[i] = Math.min(d[i], d[i - 1] + 1, d[i - cols] + 1, d[i - cols - 1] + S, d[i - cols + 1] + S);
  }
  for (let y = rows - 2; y >= 0; y--) for (let x = cols - 2; x > 0; x--) {
    const i = y * cols + x;
    d[i] = Math.min(d[i], d[i + 1] + 1, d[i + cols] + 1, d[i + cols + 1] + S, d[i + cols - 1] + S);
  }
  return d;
}

function pack(routes, { w, h, bar }) {
  const cols = Math.round(w / CELL), rows = Math.round(h / CELL);
  const shapes = routes.map(dots), size = shapes.map(s => [Math.max(...s.map(p => p[0])), Math.max(...s.map(p => p[1]))]);
  const order = routes.map((_, i) => i).sort((a, b) => size[b][0] * size[b][1] + shapes[b].length * 20 - size[a][0] * size[a][1] - shapes[a].length * 20);
  const near = 1.1 / CELL;                        // closer than this begins to hurt

  const place = (at, i, reach) => {
    const others = at.map((p, k) => p && k !== i ? shapes[k].map(q => [q[0] + p[0], q[1] + p[1]]) : null).filter(Boolean);
    const d = distances(cols, rows, others, bar), [sw, sh] = size[i], was = at[i];
    let best = Infinity, spot = null;
    const x0 = was ? Math.max(1, was[0] - reach) : 1, x1 = Math.min(cols - 2 - sw, was ? was[0] + reach : Infinity);
    const y0 = was ? Math.max(1, was[1] - reach) : 1, y1 = Math.min(rows - 2 - sh, was ? was[1] + reach : Infinity);
    const step = reach > 12 ? 2 : 1;
    for (let y = y0; y <= y1; y += step) for (let x = x0; x <= x1; x += step) {
      let cost = 0;
      for (const p of shapes[i]) {
        const gap = d[Math.round(p[1] + y) * cols + Math.round(p[0] + x)];
        cost += Math.exp(-gap / near) + (gap < 1.5 ? 6 : 0);
        if (cost > best) break;
      }
      if (cost < best) { best = cost; spot = [x, y]; }
    }
    return { spot, best };
  };

  let winner = null;
  for (let run = 0; run < 6; run++) {
    const at = routes.map(() => null);
    for (const i of order.map((v, k) => [v, k + random() * 9]).sort((a, b) => a[1] - b[1]).map(v => v[0])) at[i] = place(at, i, Infinity).spot;
    for (let sweep = 0; sweep < 26; sweep++)
      for (const i of order) at[i] = place(at, i, sweep % 3 === 0 && sweep < 18 ? Infinity : 6).spot;
    let total = 0, closest = Infinity;
    for (const i of order) {
      const others = at.map((p, k) => k !== i ? shapes[k].map(q => [q[0] + p[0], q[1] + p[1]]) : null).filter(Boolean);
      const d = distances(cols, rows, others, bar);
      for (const p of shapes[i]) {
        const gap = d[Math.round(p[1] + at[i][1]) * cols + Math.round(p[0] + at[i][0])];
        total += Math.exp(-gap / near) + (gap < 1.5 ? 6 : 0);
        closest = Math.min(closest, gap);
      }
    }
    if (!winner || total < winner.total) winner = { at, total, closest };
  }
  console.log(`plate ${w} x ${h} km: the closest two lines are ${(winner.closest * CELL).toFixed(1)} km apart`);
  return { w: Math.round(w / UNIT), h: Math.round(h / UNIT), at: winner.at.flatMap(p => p.map(v => Math.round(v * CELL / UNIT))) };
}

/* ---- all together */

const file = process.argv[2];
const hikes = JSON.parse(file ? fs.readFileSync(file, 'utf8') : await (await fetch(SOURCE)).text());
const routes = hikes.map(read).sort((a, b) => a.km - b.km);
const sum = key => routes.reduce((s, r) => s + r[key], 0).toFixed(1);
console.log(`${routes.length} routes, ${sum('recorded')} km in the data, ${sum('km')} km on the labels, ${sum('drawn')} km as drawn`);

const plates = Object.fromEntries(Object.entries(PLATES).map(([name, plate]) => [name, pack(routes, plate)]));
const rows = routes.map(r => '    ' + JSON.stringify([r.name, r.place, r.km, ...r.start, r.path]));
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, `{
  "unit": ${UNIT},
  "places": ${JSON.stringify(PLACES)},
  "first": ${routes.findIndex(r => r.name === FIRST)},
  "plates": {
${Object.entries(plates).map(([name, p]) => `    "${name}": ${JSON.stringify(p)}`).join(',\n')}
  },
  "routes": [
${rows.join(',\n')}
  ]
}
`);
console.log(`${path.relative(process.cwd(), OUT)}: ${fs.statSync(OUT).size} bytes`);
