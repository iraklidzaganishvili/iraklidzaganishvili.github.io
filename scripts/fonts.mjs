// Cuts the fonts down to the letters the page uses and writes them to public/fonts/.
//
//   node scripts/fonts.mjs
//
// The full fonts come from the @fontsource packages in package.json. All three families are under the
// SIL Open Font License 1.1, and their licenses are next to the files in public/fonts/.
import fs from 'node:fs';
import path from 'node:path';
import subsetFont from 'subset-font';

const root = path.resolve(import.meta.dirname, '..');
const from = path.join(root, 'node_modules/@fontsource');
const to = path.join(root, 'public/fonts');

const ascii = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('');
// curly quotes, the multiplication sign, the degree sign, a no-break space, é, and á and ý for the Czech routes
const latin = ascii + '\u2019\u2018\u201c\u201d\u00d7\u00b0\u00a0\u00e9\u00e1\u00fd';
// The other letters of the Czech route names are in a file of their own, loaded only when such a name is shown.
const czech = 'čěšŠ';
// The Georgian font only ever sets one thing: the name.
const georgian = 'ირაკლი ძაგანიშვილი';

const jobs = [
  ['faculty-glyphic', 'faculty-glyphic-latin-400-normal', 'glyphic', latin],
  ['alegreya-sans', 'alegreya-sans-latin-400-normal', 'alegreya-400', latin],
  ['alegreya-sans', 'alegreya-sans-latin-400-italic', 'alegreya-400i', latin],
  ['alegreya-sans', 'alegreya-sans-latin-500-normal', 'alegreya-500', latin],
  ['alegreya-sans', 'alegreya-sans-latin-700-normal', 'alegreya-700', latin],
  ['alegreya-sans', 'alegreya-sans-latin-ext-700-normal', 'alegreya-700-czech', czech],
  ['noto-serif-georgian', 'noto-serif-georgian-georgian-400-normal', 'georgian', georgian],
];

// Kerning, ligatures, lining and tabular figures, and what accents need to sit in the right place.
const keepFeatures = ['kern', 'liga', 'lnum', 'tnum', 'ccmp', 'locl', 'mark', 'mkmk', 'case'];

for (const [family, source, name, letters] of jobs) {
  const full = fs.readFileSync(path.join(from, family, 'files', `${source}.woff2`));
  const small = await subsetFont(full, letters, { targetFormat: 'woff2', keepFeatures });
  fs.writeFileSync(path.join(to, `${name}.woff2`), small);
  console.log(`${name}.woff2  ${full.length} -> ${small.length} bytes`);
}
