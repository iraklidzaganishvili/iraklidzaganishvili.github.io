// Writes src/data/rules.json, the list of rules the cave is drawn from: one stalactite per rule.
// Counting through security, sysmon, powershell and correlation gives a rule's number. The engine
// lists its rules in the same order (src/engine/rules.ts), and `npm run verify` compares the two.
//
// One entry is [title, level, id, file name]. Run this again when src/winstride changes.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { load } from 'js-yaml';

const sigma = new URL('../src/winstride/shared/detection/sigma/', import.meta.url);
const FOLDERS = {
  security: 'rules/security/',
  sysmon: 'rules/sysmon/',
  powershell: 'rules/powershell/',
  correlation: 'correlations/',
};

const rules = {};
for (const [group, folder] of Object.entries(FOLDERS)) {
  const directory = new URL(folder, sigma);
  rules[group] = readdirSync(directory).sort().map((file) => {
    const { id, title, level, correlation } = load(readFileSync(new URL(file, directory), 'utf8'));
    return [title, level, (correlation ? 'SIGMA-COR-' : 'SIGMA-') + id, file];
  });
}
writeFileSync(new URL('../src/data/rules.json', import.meta.url), JSON.stringify(rules) + '\n');
console.log(Object.entries(rules).map(([group, list]) => `${group} ${list.length}`).join(', '));
