// The 130 rules: compiled once by WinStride's own compiler, listed in the order of the drawing,
// and compiled again from the visitor's text when one of them is edited.
import { load } from 'js-yaml';
import { runDetections } from '../winstride/shared/detection/engine';
import type { DetectionRule, MultiEventRule } from '../winstride/shared/detection/rules';
import { getBundledCorrelationRules, getBundledSigmaRules } from '../winstride/shared/detection/sigma/bundledRules';
import { buildRuleIndex, compileCorrelationYaml, type RuleIndex } from '../winstride/shared/detection/sigma/correlationCompiler';
import { compileSigmaYaml, type SigmaRuleYaml } from '../winstride/shared/detection/sigma/sigmaCompiler';
import { readRule, warnings, whyOff, type Remark } from './inspect';
import provenance from './provenance.json';
import type { Edits, Log, Note, RuleGroup, RuleInfo, Severity, Started } from './types';

export const LOGS: Log[] = ['security', 'sysmon', 'powershell'];
const SEVERITIES: Severity[] = ['info', 'low', 'medium', 'high', 'critical'];

/** Order of the groups in the drawing. Inside a group the rules are sorted by file name. */
const FOLDERS: [RuleGroup, folder: string][] = [
  ['security', 'rules/security/'],
  ['sysmon', 'rules/sysmon/'],
  ['powershell', 'rules/powershell/'],
  ['correlation', 'correlations/'],
];
const SIGMA = 'shared/detection/sigma/';

/** The same files, in the same form, that bundledRules.ts loads. They are in the bundle once. */
const files = import.meta.glob<string>('../winstride/shared/detection/sigma/{rules,correlations}/**/*.yml', {
  eager: true,
  query: '?raw',
  import: 'default',
});

/** What one rule text compiles to. A rule reads single events or many, so one of the lists is empty. */
export interface Compiled {
  text: string;
  singles: DetectionRule[];
  multis: MultiEventRule[];
}

export interface RuleSet {
  compiled: Map<string, Compiled>;
  /** Finds the rules a counting rule builds on. */
  index: RuleIndex;
  /** Rules that differ from the stock ones: the edited ones and those that build on them. */
  touched: Set<string>;
  notes: Note[];
}

let list: RuleInfo[] = [];
let stock: RuleSet = { compiled: new Map(), index: new Map(), touched: new Set(), notes: [] };
/** Id of a counting rule to the ids of the rules it builds on. */
const buildsOn = new Map<string, string[]>();

export function start(): Started {
  const began = performance.now();
  // A run without events makes the engine compile its rules and build its index.
  for (const log of LOGS) runDetections([], log);
  const compileMs = performance.now() - began;

  const singles = new Map(getBundledSigmaRules().map((rule) => [rule.id, rule]));
  const multis = new Map(getBundledCorrelationRules().map((rule) => [rule.id, rule]));
  stock.index = buildRuleIndex([...singles.values()]);
  list = FOLDERS.flatMap(([group, folder]) =>
    Object.keys(files)
      .filter((path) => path.includes(SIGMA + folder))
      .sort()
      .map((path) => ({ group, path })),
  ).map(({ group, path }, n) => {
    const text = files[path];
    const { id: sigmaId, correlation } = load(text) as SigmaRuleYaml;
    const id = (correlation ? 'SIGMA-COR-' : 'SIGMA-') + sigmaId;
    const single = singles.get(id);
    const multi = multis.get(id);
    const rule = single ?? multi;
    if (!rule) throw new Error(`The engine did not compile ${path}`);
    stock.compiled.set(id, { text, singles: single ? [single] : [], multis: multi ? [multi] : [] });
    if (correlation) {
      buildsOn.set(id, (correlation.rules as string[]).flatMap((reference) => stock.index.get(reference)?.id ?? []));
    }
    return {
      n,
      id,
      title: rule.name,
      severity: rule.severity,
      group,
      technique: rule.mitre,
      description: rule.description.replace(/ [\u2013\u2014] /g, ', '),
      file: path.split('/').pop()!,
      url: `${provenance.repository}/blob/${provenance.commit}/Winstride-Web/src/${path.replace('../winstride/', '')}`,
      yaml: text,
    };
  });
  return { rules: list, compileMs, provenance };
}

export function ruleInfo(id: string): RuleInfo {
  const info = list.find((rule) => rule.id === id);
  if (!info) throw new Error(`There is no rule with the id ${id}`);
  return info;
}

/** Does some counting rule build on this one? */
export const feedsOthers = (id: string) => [...buildsOn.values()].some((ids) => ids.includes(id));

/** The engine's index picks rules by log and event ID before it looks at anything else. */
export function appliesTo(rule: DetectionRule, log: Log, eventId: number): boolean {
  return rule.module === log && (!rule.eventIds?.length || rule.eventIds.includes(eventId));
}

/** Positions of the rules the engine tries on such an event, with the counting rules it feeds. */
export function triedOn(log: Log, eventId: number): number[] {
  const applying = new Set(getBundledSigmaRules().filter((rule) => appliesTo(rule, log, eventId)).map((rule) => rule.id));
  return list
    .filter(({ id, severity }) => (applying.has(id) && severity !== 'info') || buildsOn.get(id)?.some((base) => applying.has(base)))
    .map((rule) => rule.n);
}

/** The stock rules with the visitor's texts in place of the originals, compiled by the same compiler. */
export function withEdits(edits: Edits): RuleSet {
  if (edits.size === 0) return stock;
  const compiled = new Map(stock.compiled);
  const touched = new Set(edits.keys());
  const notes: Note[] = [];

  const read = new Map([...edits].map(([id, text]) => [id, readRule(text)]));
  for (const [id, { trouble }] of read) {
    ruleInfo(id); // throws for an id that doesn't exist
    const text = edits.get(id)!;
    compiled.set(id, { text, singles: trouble ? [] : compileSigmaYaml(text).flatMap(usable), multis: [] });
  }

  // Counting rules come second, because they build on the rules above.
  const index = buildRuleIndex([...compiled.values()].flatMap((rule) => rule.singles));
  for (const [id, { documents, trouble }] of read) {
    const rule = compiled.get(id)!;
    let remarks: Remark[];
    if (trouble) {
      remarks = [trouble];
    } else {
      rule.multis = compileCorrelationYaml(rule.text, index).flatMap(usable);
      remarks = rule.singles.length + rule.multis.length > 0
        ? documents.flatMap((document) => warnings(document, (reference) => index.has(reference)))
        : [whyOff(documents)];
    }
    const stockTexts = stockRemarks(id).map((remark) => remark.text);
    notes.push(...remarks.map((remark) => (stockTexts.includes(remark.text) ? stockNote(id, remark) : { ruleId: id, ...remark })));
  }
  for (const [id, bases] of buildsOn) {
    if (edits.has(id) || !bases.some((base) => edits.has(base))) continue;
    const { text } = compiled.get(id)!;
    const multis = compileCorrelationYaml(text, index);
    compiled.set(id, { text, singles: [], multis });
    touched.add(id);
    if (multis.length === 0) {
      const text = `“${ruleInfo(id).title}” counts hits of this rule and can't find it any more, so it is off too.`;
      notes.push({ ruleId: id, kind: 'off', text });
    }
  }
  return { compiled, index, touched, notes };
}

/** Everything to tell about one rule. Rules nobody edited can have faults too, and withEdits doesn't look at those. */
export function notesOn(id: string, rules: RuleSet, edits: Edits): Note[] {
  const notes = rules.notes.filter((note) => note.ruleId === id);
  return edits.has(id) ? notes : [...notes, ...stockRemarks(id).map((remark) => stockNote(id, remark))];
}

function stockRemarks(id: string): Remark[] {
  const { documents } = readRule(ruleInfo(id).yaml);
  return documents.flatMap((document) => warnings(document, (reference) => stock.index.has(reference)));
}

/** The visitor should know that this one is not their doing. */
const stockNote = (id: string, remark: Remark): Note =>
  ({ ruleId: id, ...remark, text: `${remark.text} This fault is in WinStride itself.` });

/**
 * Keeps odd but legal YAML out of the results. The compiler looks up "level" and "logsource" in plain
 * objects, so a word like "constructor" comes back as a function. Such a level counts as no level.
 */
function usable<Rule extends DetectionRule | MultiEventRule>(rule: Rule): Rule[] {
  if (!LOGS.includes(rule.module as Log)) return [];
  return [SEVERITIES.includes(rule.severity) ? rule : { ...rule, severity: 'info' }];
}
