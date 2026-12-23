// Looks for things that must not become public with this page: phone numbers, paths and addresses of my own
// machines, places stored in photos, and commits signed with a private email address.
//
//   node scripts/check-public.mjs             the built page in dist/ and every file that git tracks
//   node scripts/check-public.mjs --history   also every file that was ever committed on any branch
//
// It also reports long dashes in the text of the page, which I don't use. Anything found makes it exit with 1.
// PDF text is read with pdftotext when that is installed.
//
// Words of my own that must not appear are in .git/private-words, one regular expression on each line. That file is
// never part of the repo; without it the other checks still run and the script says so.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const root = path.resolve(import.meta.dirname, '..');
const AUTHOR = /^(\d+\+iraklidzaganishvili@users\.noreply\.github\.com|noreply@github\.com)$/;
// WinStride's own files are published already and are never edited here, so their wording is not ours to change.
const UPSTREAM = 'src/winstride/';

const SECRETS = [
  ['a path on a Linux machine', /\/home\/\w+/g],
  // "C:\Users\${user}" and the folders every Windows has are fine, a real name is not
  ['a path on a Windows machine', /\b[A-Z]:(?:\\+|\/)Users(?:\\+|\/)(?!Public\b|Default\b|\$\{)[\w.*]+/gi],
  ['a working folder', /\.work\//g],
  ['a phone link', /\btel:[+\d]/gi],
  ['a phone number', /(?<![\w.+-])(?:\+?1[ .-]?)?(?:\([2-9]\d\d\) ?|[2-9]\d\d[.-])[2-9]\d\d[ .-]\d{4}(?![\w-])/g],
  ['a phone number', /(?<![\w+)\]])\+\d{1,3}[ .-]\(?\d{2,4}\)?(?:[ .-]?\d{2,4}){2,4}(?!\w)/g],
];
const ownWords = path.join(root, '.git/private-words');
const hasOwnWords = fs.existsSync(ownWords);
if (hasOwnWords) {
  for (const line of fs.readFileSync(ownWords, 'utf8').split('\n')) {
    if (line.trim() && !line.startsWith('#')) SECRETS.push(['a word from my own list', new RegExp(line.trim(), 'gi')]);
  }
}
// Three groups of digits with only spaces between them are a phone number in a sentence, but usually not in code.
const PHONE_IN_TEXT = ['a phone number', /(?<![\w.+-])[2-9]\d\d [2-9]\d\d \d{4}(?!\w)/g];
const LONG_DASH = /[\u2012-\u2015]|\\u201[2-5]|&[mn]dash;|&#821[12];/gi;

const problems = [];
const report = (where, what, detail = '') => problems.push(`${where}: ${what}${detail ? `  ${detail}` : ''}`);

/* ---- text */

const lineOf = (text, index) => text.slice(0, index).split('\n').length;
const around = (text, index, length, margin) =>
  text.slice(Math.max(0, index - margin), index + length + margin).replace(/\s+/g, ' ').trim();

function search(where, text, patterns, withLines = true) {
  for (const [what, pattern] of patterns) {
    for (const match of text.matchAll(pattern)) {
      let detail = around(text, match.index, match[0].length, 20);
      if (what.includes('phone')) detail = detail.replace(/\d/g, '#'); // the report itself may be public
      report(withLines ? `${where}:${lineOf(text, match.index)}` : where, what, detail);
    }
  }
}

/** what a reader or a screen reader gets from an HTML file, with the line breaks kept so line numbers stay right */
function visibleText(html) {
  const blank = (part) => part.replace(/[^\n]/g, ' ');
  return html
    .replace(/<!--[\s\S]*?-->/g, blank)
    .replace(/<(script|style)\b(?![^>]*ld\+json)[\s\S]*?<\/\1>/gi, blank)
    .replace(/<[^>]*>/g, (tag) => {
      const read = [...tag.matchAll(/\s(?:alt|title|aria-label|content|placeholder|value)=("[^"]*"|'[^']*')/gi)];
      return read.map((attribute) => attribute[1].slice(1, -1)).join(' ') + tag.replace(/[^\n]/g, '');
    });
}

// Text that scripts write counts as text of the page, unless WinStride wrote it.
let upstreamText;
function writtenByWinStride(text, index, length) {
  upstreamText ??= trackedFiles()
    .filter((file) => file.startsWith(UPSTREAM))
    .map((file) => fs.readFileSync(path.join(root, file), 'utf8'))
    .join('\n')
    .replace(/\s+/g, ' ');
  const words = text.slice(Math.max(0, index - 12), index + length + 12).replace(/\\u201([2-5])/gi, (_, n) => String.fromCharCode(0x2010 + Number(n)));
  return upstreamText.includes(words.replace(/\\n|\s+/g, ' ').trim());
}

function searchDashes(where, text) {
  for (const match of text.matchAll(LONG_DASH)) {
    if (writtenByWinStride(text, match.index, match[0].length)) continue;
    if (/\[(\\u201[2-5])*$/.test(text.slice(Math.max(0, match.index - 24), match.index))) continue; // a pattern that takes dashes out
    report(`${where}:${lineOf(text, match.index)}`, 'a long dash', around(text, match.index, match[0].length, 24));
  }
}

/* ---- pictures and PDFs */

/** does this EXIF block hold a position? Reads the first directory of the TIFF structure inside it. */
function hasPosition(tiff) {
  try {
    const little = tiff.toString('latin1', 0, 2) === 'II';
    const read16 = (at) => (little ? tiff.readUInt16LE(at) : tiff.readUInt16BE(at));
    const start = little ? tiff.readUInt32LE(4) : tiff.readUInt32BE(4);
    for (let i = 0; i < read16(start); i++) if (read16(start + 2 + i * 12) === 0x8825) return true;
  } catch {
    return false; // cut off or damaged: still reported as EXIF
  }
  return false;
}

function searchPicture(where, data) {
  const found = new Set();
  const exif = (tiff) => found.add(hasPosition(tiff) ? 'a picture that says where it was taken' : 'a picture with EXIF data');
  const head = data.toString('latin1', 0, 12);

  if (head.startsWith('\xff\xd8')) {
    for (let at = 2; at + 4 < data.length && data[at] === 0xff && data[at + 1] !== 0xda; ) {
      const size = data.readUInt16BE(at + 2);
      const body = data.subarray(at + 4, at + 2 + size);
      const name = body.toString('latin1', 0, 28);
      if (data[at + 1] === 0xe1 && name.startsWith('Exif')) exif(body.subarray(6));
      else if (data[at + 1] === 0xe1) found.add('a picture with XMP data');
      else if (data[at + 1] === 0xed) found.add('a picture with IPTC data');
      at += 2 + size;
    }
  } else if (head.startsWith('\x89PNG')) {
    for (let at = 8; at + 8 < data.length; at += 12 + data.readUInt32BE(at)) {
      const type = data.toString('latin1', at + 4, at + 8);
      const body = data.subarray(at + 8, at + 8 + data.readUInt32BE(at));
      if (type === 'eXIf') exif(body);
      else if (/^[itz]TXt$/i.test(type)) found.add(`a picture with a note in it (${body.toString('latin1', 0, body.indexOf(0))})`);
    }
  } else if (head.startsWith('RIFF') && head.endsWith('WEBP')) {
    for (let at = 12; at + 8 < data.length; ) {
      const type = data.toString('latin1', at, at + 4);
      const size = data.readUInt32LE(at + 4);
      const body = data.subarray(at + 8, at + 8 + size);
      if (type === 'EXIF') exif(body.toString('latin1', 0, 4) === 'Exif' ? body.subarray(6) : body);
      else if (type === 'XMP ') found.add('a picture with XMP data');
      at += 8 + size + (size % 2);
    }
  } else if (/^....ftyp(avif|avis|heic|heix|mif1|msf1)/s.test(head)) {
    const at = data.indexOf('Exif\0\0');
    if (at >= 0) exif(data.subarray(at + 6));
    else if (data.includes('infe') && data.includes('Exif')) found.add('a picture with EXIF data');
  }
  for (const what of found) report(where, what);
}

let pdftotext = true;
function searchPdf(where, data) {
  // Links and properties are in compressed streams, so unpack those that can be unpacked.
  let raw = data.toString('latin1');
  for (const match of raw.matchAll(/stream\r?\n/g)) {
    try {
      const start = match.index + match[0].length;
      raw += '\n' + zlib.inflateSync(data.subarray(start), { finishFlush: zlib.constants.Z_SYNC_FLUSH }).toString('latin1');
    } catch {
      // not a deflate stream
    }
  }
  const strings = raw.match(/\((?:[^()\\]|\\.)*\)/g) ?? [];
  search(where, strings.join('\n'), SECRETS, false);

  const run = spawnSync('pdftotext', ['-layout', '-', '-'], { input: data, encoding: 'utf8', maxBuffer: 1e8 });
  if (run.error || run.status !== 0) pdftotext = false;
  else search(`${where} (text)`, run.stdout, [...SECRETS, PHONE_IN_TEXT]);
}

/* ---- one file */

const PICTURE = /\.(jpe?g|png|webp|avif|heic)$/i;
const TEXT_FOR_READERS = /\.(html|md)$/i;
// coordinates of a drawing, which can look like phone numbers
const DRAWN_PATHS = /\b(?:d|points|viewBox)=(["'])[MLHVCSQTAZ\d\s.,+-]*\1/gi;

function check(where, name, data, dashes) {
  if (PICTURE.test(name)) searchPicture(where, data);
  if (/\.pdf$/i.test(name)) return searchPdf(where, data);
  const binary = data.subarray(0, 8000).includes(0);
  const text = data.toString(binary ? 'latin1' : 'utf8').replace(DRAWN_PATHS, (part) => part.replace(/[^\n]/g, ' '));
  search(where, text, binary ? SECRETS.filter(([what]) => !what.includes('phone')) : SECRETS, !binary);
  if (binary) return;

  for (const [, type, body] of text.matchAll(/data:image\/([\w+-]+);base64,([\w+/=]+)/g)) {
    searchPicture(`${where} (a ${type} inside it)`, Buffer.from(body, 'base64'));
  }
  if (TEXT_FOR_READERS.test(name)) {
    const words = /\.html$/i.test(name) ? visibleText(text) : text;
    search(where, words, [PHONE_IN_TEXT]);
    if (dashes) searchDashes(where, words);
  } else if (dashes && /\.js$/i.test(name)) {
    searchDashes(where, text); // built scripts have no comments left, so every dash is in a string
  }
}

/* ---- everything */

const git = (...args) => execFileSync('git', args, { cwd: root, maxBuffer: 1e9 });
let tracked;
function trackedFiles() {
  tracked ??= git('ls-files', '-z').toString().split('\0').filter((file) => file && fs.existsSync(path.join(root, file)));
  return tracked;
}

function checkBuiltPage() {
  const dist = path.join(root, 'dist');
  if (!fs.existsSync(dist)) {
    console.error('There is no dist/ to check. Run npm run build first.');
    process.exit(2);
  }
  const files = fs.readdirSync(dist, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile());
  for (const entry of files) {
    const file = path.join(entry.parentPath, entry.name);
    check(path.relative(root, file), entry.name, fs.readFileSync(file), true);
  }
  return files.length;
}

function checkTrackedFiles() {
  const files = trackedFiles();
  for (const file of files) check(file, file, fs.readFileSync(path.join(root, file)), !file.startsWith(UPSTREAM));
  return files.length;
}

function checkCommits(everything) {
  const which = everything ? ['--branches', '--tags', 'HEAD'] : ['HEAD'];
  const log = git('log', '-z', '--format=%h%x01%ae%x01%ce%x01%B', ...which).toString().split('\0').filter(Boolean);
  for (const entry of log) {
    const [hash, author, committer, message] = entry.split('\x01');
    if (![author, committer].every((email) => AUTHOR.test(email))) report(`commit ${hash}`, 'an email address that is not the noreply one');
    search(`message of commit ${hash}`, message, SECRETS, false);
  }
  return log.length;
}

function checkHistory() {
  const objects = git('rev-list', '--objects', '--branches', '--tags', 'HEAD').toString().trim().split('\n');
  const names = new Map(objects.filter((line) => line.includes(' ')).map((line) => [line.slice(0, 40), line.slice(41)]));
  const input = [...names.keys()].join('\n') + '\n';
  const output = execFileSync('git', ['cat-file', '--batch'], { cwd: root, input, maxBuffer: 2e9 });
  let count = 0;
  for (let at = 0; at < output.length; ) {
    const end = output.indexOf(10, at);
    const [hash, type, size] = output.toString('latin1', at, end).split(' ');
    const body = output.subarray(end + 1, end + 1 + Number(size));
    if (type === 'blob') {
      check(`${names.get(hash)} (as committed in ${hash.slice(0, 8)})`, names.get(hash), body, false);
      count++;
    }
    at = end + 1 + Number(size) + 1;
  }
  return count;
}

const history = process.argv.includes('--history');
const counts = [`${checkBuiltPage()} built files`, `${checkTrackedFiles()} tracked files`, `${checkCommits(history)} commits`];
if (history) counts.push(`${checkHistory()} files from the history`);

if (!hasOwnWords) console.log('There is no .git/private-words, so my own list of words was not checked.');
if (!pdftotext) console.log('pdftotext is not installed or failed, so the text inside PDFs was not read.');
if (problems.length) {
  console.error([...new Set(problems)].join('\n'));
  console.error(`\n${problems.length} things that must not be public, in ${counts.join(', ')}.`);
  process.exit(1);
}
console.log(`Nothing private in ${counts.join(', ')}.`);
