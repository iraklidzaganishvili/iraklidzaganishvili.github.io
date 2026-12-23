// Proves that src/winstride is the published code. Every file is hashed the way git hashes a file and
// compared with UPSTREAM.txt, which lists the hashes git has for WinStride at one commit. A changed,
// extra or missing file fails the build.
//
// `node scripts/provenance.mjs --online` also compares UPSTREAM.txt itself with GitHub.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const REPOSITORY = 'Ofish-Ofish/WinStride';
const COMMIT = 'b11695b';
const UPSTREAM_FOLDER = 'Winstride-Web/src/';
/** Files this site added: the list of hashes and the notice the license asks for. */
const OURS = ['UPSTREAM.txt', 'NOTICE.txt'];

const root = fileURLToPath(new URL('../src/winstride/', import.meta.url));
const upstream = readFileSync(root + 'UPSTREAM.txt', 'utf8').trim().split('\n').map((line) => {
  const [hash, path] = line.split(' ');
  return { hash, path, local: path.replace(UPSTREAM_FOLDER, '') };
});

function gitHash(file) {
  const content = readFileSync(file);
  return createHash('sha1').update(`blob ${content.length}\0`).update(content).digest('hex');
}

const present = readdirSync(root, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => `${entry.parentPath}/${entry.name}`.replaceAll('\\', '/').replaceAll('//', '/').slice(root.length))
  .filter((file) => !OURS.includes(file));
const expected = new Map(upstream.map(({ local, hash }) => [local, hash]));

const problems = [
  ...present.filter((file) => !expected.has(file)).map((file) => `not part of WinStride: ${file}`),
  ...present.filter((file) => expected.has(file) && expected.get(file) !== gitHash(root + file)).map((file) => `changed: ${file}`),
  ...[...expected.keys()].filter((file) => !present.includes(file)).map((file) => `missing: ${file}`),
];

if (process.argv.includes('--online')) {
  const answer = await fetch(`https://api.github.com/repos/${REPOSITORY}/git/trees/${COMMIT}?recursive=1`);
  if (!answer.ok) throw new Error(`GitHub answered ${answer.status}`);
  const published = new Map((await answer.json()).tree.map(({ path, sha }) => [path, sha]));
  problems.push(...upstream.filter(({ path, hash }) => published.get(path) !== hash).map(({ path }) => `not on GitHub like this: ${path}`));
}

if (problems.length > 0) {
  console.error(`src/winstride differs from ${REPOSITORY} ${COMMIT}:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}

const codeFiles = present.filter((file) => file.endsWith('.ts')).length;
const ruleFiles = present.filter((file) => file.endsWith('.yml')).length;
const record = { repository: `https://github.com/${REPOSITORY}`, commit: COMMIT, codeFiles, ruleFiles };
writeFileSync(new URL('../src/engine/provenance.json', import.meta.url), JSON.stringify(record) + '\n');
console.log(`provenance: ${codeFiles} code files and ${ruleFiles} rule files are identical to WinStride ${COMMIT}`);
