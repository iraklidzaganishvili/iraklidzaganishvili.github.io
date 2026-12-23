// Our own look at a rule text, before and beside the engine.
//
// The engine drops a rule it can't compile without a word, and it accepts a condition that names a
// selection which doesn't exist (sigmaCompiler.ts, getBlock: the missing block is simply false).
// It also skips modifiers it doesn't know and has no wildcards (fieldMatcher.ts, buildFieldPredicate).
// That is fine for rules under version control and confusing for someone typing, so this file says
// what the engine doesn't. It changes no verdict.
import { YAMLException } from 'js-yaml';
import { parseCondition, type ConditionNode } from '../winstride/shared/detection/sigma/conditionParser';
import { parseTimespan } from '../winstride/shared/detection/sigma/correlationEngine';
import { parseFieldKey } from '../winstride/shared/detection/sigma/fieldMatcher';
import { LEVEL_MAP, compileSigmaRule } from '../winstride/shared/detection/sigma/sigmaCompiler';
import type { Note } from './types';
import { isMap, parseYaml, type YamlNode } from './yaml';

export type Remark = Omit<Note, 'ruleId'>;

/** YAML aliases can make a few lines unfold into billions of parts. A real rule has under 200. */
const MAX_PARTS = 200_000;
/** The engine's own words, and "info", which some of its rules use for a rule that only feeds others. */
const LEVELS = [...Object.keys(LEVEL_MAP), 'info'];
const COMPARISONS = ['gt', 'gte', 'lt', 'lte', 'eq', 'neq'];
/** The modifiers that say how a value is compared. Without one of them the whole value has to be the same. */
const MODES = ['contains', 'startswith', 'endswith', 're', 'cidr'];
export const MODIFIERS = [...MODES, 'all', 'cased', 'windash'];

const off = (text: string, line?: number): Remark => ({ kind: 'off', text, line });
const warning = (text: string, line?: number): Remark => ({ kind: 'warning', text, line });

/** The documents of a rule text, or the reason why the engine should not even see it. */
export function readRule(text: string): { documents: YamlNode[]; trouble?: Remark } {
  let documents: YamlNode[];
  try {
    documents = parseYaml(text);
  } catch (error) {
    if (!(error instanceof YAMLException)) return { documents: [], trouble: off("This text can't be read, so the rule is off.") };
    const line = (error.mark as { line?: number } | undefined)?.line;
    return { documents: [], trouble: off(`This text isn't valid YAML, the format these rules are written in, so the rule is off: ${error.reason}.`, line) };
  }
  if (hasTooManyParts(documents)) {
    return { documents: [], trouble: off('This text expands into far more parts than a rule can have, so the rule is off.') };
  }
  return { documents: documents.filter((document) => isMap(document.value)) };
}

/** Counts without recursion, because a list can contain itself. */
function hasTooManyParts(documents: YamlNode[]): boolean {
  const waiting = documents.map((document) => document.value);
  for (let count = 0; waiting.length > 0; count++) {
    if (count > MAX_PARTS) return true;
    const value = waiting.pop();
    if (typeof value === 'object' && value !== null) {
      for (const part of Object.values(value)) waiting.push(part);
    }
  }
  return false;
}

/* ---- why the engine made nothing out of a text ---- */

export function whyOff(documents: YamlNode[]): Remark {
  if (documents.length === 0) return off('There is no rule in this text, so the rule is off.');
  const rule = documents[0].value as Record<string, unknown>;
  return rule.correlation ? whyCorrelationOff(rule.correlation) : whyDetectionOff(rule, documents[0]);
}

function whyDetectionOff(rule: Record<string, unknown>, node: YamlNode): Remark {
  if (!rule.detection) return off('This rule has no detection part, so there is nothing to check and the rule is off.');
  if (!rule.logsource) return off("This rule doesn't say which log it reads (logsource), so the rule is off.");
  if (rule.status === 'deprecated' || rule.status === 'unsupported') {
    return off(`The engine leaves out rules with the status ${rule.status}, so the rule is off.`);
  }
  const condition = isMap(rule.detection) ? rule.detection.condition : undefined;
  if (typeof condition !== 'string') return off('This rule has no condition, so the rule is off.');
  if (conditionParts(condition).every((part) => part.tree === null)) {
    const hint = /\b(AND|OR|NOT)\b/.test(condition) ? ' Write and, or and not in small letters.' : '';
    return off(`The engine can't read this condition, so the rule is off.${hint}`, conditionLine(node));
  }
  if (!knowsLog(rule.logsource)) {
    return off("The engine doesn't know this log source, so the rule is off.", node.entries.get('logsource')?.line);
  }
  return off('The engine does not accept this rule text, so the rule is off.');
}

/** Asks the engine itself, with the smallest rule that has this log source. */
function knowsLog(logsource: unknown): boolean {
  try {
    return compileSigmaRule({ logsource: logsource as object, detection: { any: {}, condition: 'any' } }) !== null;
  } catch {
    return false;
  }
}

function whyCorrelationOff(correlation: unknown): Remark {
  if (!isMap(correlation)) return off('The correlation part of this rule is empty, so the rule is off.');
  for (const part of ['type', 'rules', 'timespan', 'condition']) {
    if (!correlation[part]) return off(`The correlation part of this rule has no ${part}, so the rule is off.`);
  }
  const { type, timespan, condition } = correlation;
  try {
    parseTimespan(timespan as string);
  } catch {
    return off("The engine can't read this timespan, so the rule is off. It has to look like 30s, 10m, 2h or 1d.");
  }
  if (!['event_count', 'value_count', 'temporal', 'temporal_ordered'].includes(type as string)) {
    return off(`The engine doesn't know the correlation type ${name(type)}, so the rule is off.`);
  }
  if (type === 'value_count' && !(isMap(condition) && condition.field)) {
    return off('A rule that counts different values has to name a field, so the rule is off.');
  }
  return off("The engine can't find the rules this one counts, so the rule is off.");
}

/* ---- what the engine accepts although it can never work ---- */

export function warnings(document: YamlNode, knowsRule: (reference: string) => boolean): Remark[] {
  const rule = document.value as Record<string, unknown>;
  const found: Remark[] = [];
  if (rule.level !== undefined && !(typeof rule.level === 'string' && LEVELS.includes(rule.level))) {
    // a rule that counts still reports its hits, only as information
    const result = isMap(rule.correlation) ? "it shows this rule's alarms as information only" : 'this rule never raises an alarm';
    const text = `The engine doesn't know the level ${name(rule.level)}, so ${result}.`;
    found.push(warning(`${text} It knows low, medium, high and critical.`, document.entries.get('level')?.line));
  }
  if (isMap(rule.correlation)) {
    found.push(...correlationWarnings(rule.correlation, knowsRule));
  } else if (isMap(rule.detection)) {
    const { condition, ...selections } = rule.detection;
    const line = conditionLine(document);
    found.push(...conditionProblems(String(condition), Object.keys(selections)).map((text) => warning(text, line)));
    // a rule can repeat a line, and saying the same thing twice helps nobody
    const said = new Set<string>();
    for (const remark of fieldTests(selections, document).flatMap(fieldWarnings)) {
      if (!said.has(remark.text)) found.push(remark);
      said.add(remark.text);
    }
  }
  return found;
}

const conditionLine = (document: YamlNode) => document.entries.get('detection')?.node.entries.get('condition')?.line;

/** The engine reads "a | b" as two conditions of which one is enough, and drops a part it can't parse. */
function conditionParts(condition: string): { text: string; tree: ConditionNode | null }[] {
  return condition.split(' | ').map((text) => {
    try {
      return { text, tree: parseCondition(text.trim()) };
    } catch {
      return { text, tree: null };
    }
  });
}

/** Everything a condition refers to that isn't there. Uses the engine's own parser. */
export function conditionProblems(condition: string, selections: string[]): string[] {
  const missing = new Set<string>();
  const problems: string[] = [];
  for (const { text, tree } of conditionParts(condition)) {
    if (!tree) {
      problems.push(`The engine can't read this part of the condition and skips it: ${name(text)}`);
      continue;
    }
    // A long condition is a very deep tree, so this walks it with a list instead of recursion.
    const waiting = [tree];
    while (waiting.length > 0) {
      const node = waiting.pop()!;
      if (node.type === 'not') waiting.push(node.child);
      else if (node.type === 'and' || node.type === 'or') waiting.push(node.right, node.left);
      else missing.add(missingName(node, selections) ?? '');
    }
  }
  missing.delete('');
  if (missing.delete(UNFINISHED)) problems.push('The condition ends too early: something is missing after the last word.');
  if (missing.delete('them')) problems.push('The condition asks for selections, but this rule has none.');
  const [first, ...more] = [...missing].map(name);
  if (more.length > 0) problems.push(`This rule names selections that aren't there: ${list([first, ...more])}.`);
  else if (first !== undefined) problems.push(`This rule names a selection that isn't there: ${first}.`);
  return problems;
}

const UNFINISHED = '\0';

/** The name in this part of a condition if nothing answers to it. Mirrors matchPattern in conditionParser.ts. */
function missingName(node: Extract<ConditionNode, { type: 'ref' | 'quantifier' }>, selections: string[]): string | null {
  // The parser doesn't notice when the text ends where a name should be, and passes on undefined.
  const wanted: string | undefined = node.type === 'ref' ? node.name : node.pattern;
  if (wanted === undefined) return UNFINISHED;
  if (node.type === 'quantifier') {
    if (wanted === 'them') return selections.length > 0 ? null : wanted;
    if (wanted.endsWith('*')) return selections.some((selection) => selection.startsWith(wanted.slice(0, -1))) ? null : wanted;
  }
  return selections.includes(wanted) ? null : wanted;
}

/** One line like "CommandLine|contains: ' -enc '", with everything it looks for. */
interface FieldTest {
  key: string;
  line?: number;
  values: { value: unknown; line?: number }[];
}

/** All field tests of a rule. The list grows while it is read, because selections can be lists inside lists. */
function fieldTests(selections: Record<string, unknown>, document: YamlNode): FieldTest[] {
  const places = document.entries.get('detection')?.node.entries;
  const tests: FieldTest[] = [];
  const waiting: { block: unknown; node?: YamlNode }[] =
    Object.entries(selections).map(([selection, block]) => ({ block, node: places?.get(selection)?.node }));
  for (const { block, node } of waiting) {
    if (Array.isArray(block)) {
      block.forEach((item, i) => waiting.push({ block: item, node: node?.items[i] }));
    } else if (isMap(block)) {
      for (const [key, wanted] of Object.entries(block)) {
        const place = node?.entries.get(key);
        const values = Array.isArray(wanted)
          ? wanted.map((value, i) => ({ value, line: place?.node.items[i]?.line }))
          : [{ value: wanted, line: place?.node.line }];
        tests.push({ key, line: place?.line, values });
      }
    }
  }
  return tests;
}

function fieldWarnings({ key, line, values }: FieldTest): Remark[] {
  const { fieldName, modifiers } = parseFieldKey(key);
  const found: Remark[] = [];

  const unknown = modifiers.filter((modifier) => modifier !== '' && !MODIFIERS.includes(modifier));
  if (unknown.length > 0) {
    const known = modifiers.filter((modifier) => MODIFIERS.includes(modifier));
    const [word, it] = unknown.length > 1 ? ['modifiers', 'them'] : ['modifier', 'it'];
    const whole = known.some((modifier) => MODES.includes(modifier)) ? '' : ', where the whole value has to be the same';
    const text = `The engine doesn't know the ${word} ${list(unknown.map(name))} and skips ${it}, so this line works like ${name([fieldName, ...known].join('|'))}${whole}.`;
    found.push(warning(`${text} It knows ${MODIFIERS.slice(0, -1).join(', ')} and ${MODIFIERS.at(-1)}.`, line));
  }

  if (modifiers.includes('cidr')) return found;
  if (modifiers.includes('re')) {
    for (const broken of values.filter(({ value }) => !isPattern(value))) {
      found.push(warning(`The browser can't read this search pattern, so it never matches: “${name(broken.value)}”.`, broken.line));
    }
    return found;
  }
  const wildcards = values.filter(({ value }) => typeof value === 'string' && /[*?]/.test(value));
  if (wildcards.length > 0) {
    const quoted = list(wildcards.map(({ value }) => `“${name(value)}”`));
    const text = `The engine has no wildcards. A * or ? in a value only matches itself: ${quoted}.`;
    found.push(warning(`${text} For a part of a text it has contains, startswith, endswith and re.`, wildcards[0].line));
  }
  return found;
}

/** The engine treats a regular expression that doesn't compile as "never matches". */
function isPattern(value: unknown): boolean {
  try {
    new RegExp(String(value));
    return true;
  } catch {
    return false;
  }
}

function correlationWarnings(correlation: Record<string, unknown>, knowsRule: (reference: string) => boolean): Remark[] {
  const found: Remark[] = [];
  const unknownRules = [correlation.rules].flat().filter((reference) => !knowsRule(reference as string));
  if (unknownRules.length > 0) found.push(warning(`This rule counts hits of a rule that isn't there: ${list(unknownRules.map(name))}.`));
  const comparisons = isMap(correlation.condition) ? Object.keys(correlation.condition) : [];
  for (const word of comparisons) {
    if (word === 'field' || COMPARISONS.includes(word)) continue;
    const text = `The engine doesn't know the comparison ${name(word)}, so this rule never fires.`;
    found.push(warning(`${text} It knows ${COMPARISONS.join(', ')}.`));
  }
  return found;
}

/* ---- words ---- */

/** A name as the visitor typed it, cut off where it would fill the page. */
function name(value: unknown): string {
  const text = typeof value === 'object' && value !== null ? 'a list or a map' : String(value);
  return text.length > 60 ? `${text.slice(0, 60)}…` : text;
}

function list(names: string[]): string {
  return names.length > 4 ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} more` : names.join(', ');
}
