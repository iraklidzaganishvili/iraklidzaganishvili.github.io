// Says why a rule did or did not fire for one event, line by line.
// It decides nothing itself: every line is tested with WinStride's own field matcher, and whether
// the rule fires is asked of the compiled rule.
import type { WinEvent } from '../winstride/modules/security/shared/types';
import type { DetectionRule } from '../winstride/shared/detection/rules';
import { parseTimespan } from '../winstride/shared/detection/sigma/correlationEngine';
import { buildFieldPredicate, getFieldResolved, parseFieldKey } from '../winstride/shared/detection/sigma/fieldMatcher';
import { CANT_RUN, splitByLog } from './check';
import { readRule } from './inspect';
import { appliesTo, feedsOthers, notesOn, withEdits, type Compiled, type RuleSet } from './rules';
import type { Edits, Explanation, LineMark, Log, LogEvent } from './types';
import { isMap, type YamlNode } from './yaml';

export function explain(event: LogEvent, ruleId: string, events: LogEvent[], edits: Edits): Explanation {
  const rules = withEdits(edits);
  const rule = rules.compiled.get(ruleId);
  if (!rule) throw new Error(`There is no rule with the id ${ruleId}`);
  const notes = notesOn(ruleId, rules, edits);
  const page = new Page(rule.text);
  const result = (fires: boolean, why: string): Explanation =>
    ({ status: 'done', fires, why, lines: page.lines, fields: page.fields, notes });

  const off = notes.find((note) => note.kind === 'off');
  if (off) return result(false, off.text);

  const all = events.some((other) => other.id === event.id) ? events : [...events, event];
  const eventsByLog = splitByLog(all);
  const winEvent = eventsByLog.get(event.log)!.find((other) => other.id === event.id)!;
  try {
    const situation = { event, winEvent, eventsByLog, rules, rule, page };
    const { fires, why } = rule.multis.length > 0 ? explainCorrelation(situation) : explainSingle(situation, ruleId);
    return result(fires, why);
  } catch {
    notes.push({ ruleId, kind: 'off', text: CANT_RUN });
    return result(false, CANT_RUN);
  }
}

interface Situation {
  event: LogEvent;
  /** The same event in the shape the engine reads. */
  winEvent: WinEvent;
  eventsByLog: Map<Log, WinEvent[]>;
  rules: RuleSet;
  rule: Compiled;
  page: Page;
}

/** The rule text with a mark on every line that decides something. */
class Page {
  readonly lines: (LineMark | null)[];
  readonly fields = new Map<string, boolean>();
  readonly documents: YamlNode[];

  constructor(text: string) {
    this.lines = text.split('\n').map(() => null);
    this.documents = readRule(text).documents;
  }

  /** Inner parts are marked before outer ones, so when a rule puts several on one line the outer one stays. */
  mark(line: number | undefined, mark: LineMark) {
    if (line !== undefined) this.lines[line] = mark;
    if (mark.field !== undefined) this.fields.set(mark.field, mark.matched || this.fields.get(mark.field) === true);
  }
}

/* ---- rules about one event ---- */

function explainSingle({ event, winEvent, eventsByLog, rule, page }: Situation, ruleId: string) {
  for (const document of page.documents) markDetection(document, winEvent, page, rule);

  const applying = rule.singles.filter((single) => appliesTo(single, event.log, event.eventId));
  const matched = applying.filter((single) => single.match(winEvent));
  const fires = matched.some((single) => single.severity !== 'info');
  if (fires) return { fires, why: 'This event has everything the rule looks for.' };
  if (matched.length > 0) {
    const why = feedsOthers(ruleId)
      ? 'This event matches, but the rule never raises an alarm alone. It feeds the rules that count over many events.'
      : 'This event matches, but the rule is only informational, so it never raises an alarm.';
    return { fires, why };
  }
  return { fires, why: applying.length > 0 ? whyNoMatch(rule.singles, eventsByLog) : whyNotTried(rule.singles, event.log) };
}

function whyNotTried(singles: DetectionRule[], log: Log): string {
  const [single] = singles.filter((one) => one.module === log);
  if (!single) return 'This rule reads a different Windows log, so the engine never tries it on this event.';
  const ids = single.eventIds ?? [];
  const which = ids.length > 4 ? 'other numbers' : `the number ${ids.join(' or ')}`;
  return `This rule only looks at events with ${which} (Windows gives each kind of event a number), so the engine never tries it on this one.`;
}

function whyNoMatch(singles: DetectionRule[], eventsByLog: Map<Log, WinEvent[]>): string {
  const elsewhere = singles.some((single) =>
    single.severity !== 'info' && eventsByLog.get(single.module as Log)!.some((other) => hits(single, other)));
  const why = "Part of this rule doesn't fit this event.";
  return elsewhere ? `${why} It did fire on another event.` : why;
}

const hits = (rule: DetectionRule, event: WinEvent) => appliesTo(rule, rule.module as Log, event.eventId) && rule.match(event);

function markDetection(document: YamlNode, event: WinEvent, page: Page, rule: Compiled) {
  const detection = document.entries.get('detection')?.node;
  if (!detection || !isMap(detection.value)) return;
  for (const [name, block] of Object.entries(detection.value)) {
    const place = detection.entries.get(name);
    if (name === 'condition') {
      page.mark(place?.line, { kind: 'condition', matched: rule.singles.some((single) => hits(single, event)) });
    } else {
      page.mark(place?.line, { kind: 'selection', matched: testBlock(block, place?.node, event, page) });
    }
  }
}

/**
 * A map is true if all its fields are, a list if one of its items is. This repeats buildBlockPredicate in
 * sigmaCompiler.ts, which is not exported. `npm run verify` checks that both agree on every stock rule.
 */
export function testBlock(block: unknown, node: YamlNode | undefined, event: WinEvent, page?: Page): boolean {
  if (Array.isArray(block)) {
    return block.map((item, i) => testBlock(item, node?.items[i], event, page)).some(Boolean);
  }
  if (!isMap(block)) return false;
  return Object.entries(block).map(([key, values]) => testField(key, values, node?.entries.get(key), event, page)).every(Boolean);
}

function testField(
  key: string,
  values: unknown,
  place: { line: number; node: YamlNode } | undefined,
  event: WinEvent,
  page?: Page,
): boolean {
  const { fieldName: field, modifiers } = parseFieldKey(key);
  const test = (wanted: unknown[]) => buildFieldPredicate(field, modifiers, wanted)(event);
  if (Array.isArray(values)) {
    values.forEach((value, i) => page?.mark(place?.node.items[i]?.line, { kind: 'test', field, matched: test([value]) }));
  }
  const matched = test([values].flat());
  page?.mark(place?.line, { kind: 'test', field, matched });
  return matched;
}

/* ---- rules about many events ---- */

/** The parts of a correlation the engine has already accepted. Lists can still hold anything. */
interface Correlation {
  type: string;
  rules: string[];
  'group-by'?: string[];
  timespan: string;
  condition: Record<string, unknown>;
}

function explainCorrelation(situation: Situation) {
  const { winEvent, eventsByLog, rules, rule, page } = situation;
  const fires = rule.multis.some((multi) => multi.matchAll(eventsByLog.get(multi.module as Log)!).has(winEvent.id));
  const document = page.documents.find((one) => (one.value as { correlation?: unknown }).correlation)!;
  const correlation = (document.value as { correlation: Correlation }).correlation;
  const bases = correlation.rules.flatMap((reference) => rules.index.get(reference) ?? []);
  markCorrelation(situation, document, correlation, fires);
  return { fires, why: whyCorrelation(situation, correlation, bases, fires) };
}

function markCorrelation(
  { event, winEvent, rules, page }: Situation,
  document: YamlNode,
  correlation: Correlation,
  fires: boolean,
) {
  const parts = document.entries.get('correlation')?.node.entries;
  const markField = (field: string, line: number | undefined) =>
    page.mark(line, { kind: 'test', field, matched: getFieldResolved(winEvent, field) !== '' });

  correlation.rules.forEach((reference, i) => {
    const base = rules.index.get(reference);
    const matched = base !== undefined && base.module === event.log && hits(base, winEvent);
    page.mark(parts?.get('rules')?.node.items[i]?.line, { kind: 'rule', matched });
  });
  correlation['group-by']?.forEach((field, i) => markField(field, parts?.get('group-by')?.node.items[i]?.line));
  for (const [word, wanted] of Object.entries(correlation.condition)) {
    const line = parts?.get('condition')?.node.entries.get(word)?.line;
    if (word === 'field') markField(String(wanted), line);
    else page.mark(line, { kind: 'count', matched: fires });
  }
}

function whyCorrelation(
  { event, winEvent, eventsByLog }: Situation,
  correlation: Correlation,
  bases: DetectionRule[],
  fires: boolean,
): string {
  const names = bases.map((base) => `“${base.name}”`);
  const counted = bases.some((base) => base.module === event.log && hits(base, winEvent));
  if (!counted) {
    const verdict = names.length > 1 ? 'none of them caught this one' : "that rule didn't catch this one";
    return `This rule counts events caught by ${names.join(' or ')}, and ${verdict}.`;
  }

  const groupBy = correlation['group-by'] ?? [];
  const keyOf = (other: WinEvent) => groupBy.map((field) => getFieldResolved(other, field).toLowerCase()).join('|');
  if (groupBy.length > 0 && !keyOf(winEvent)) {
    return `This rule sorts events by ${groupBy.join(' and ')}. That field is empty here, so the event is not counted.`;
  }
  const group = eventsByLog.get(event.log)!.filter((other) => keyOf(other) === keyOf(winEvent));
  const span = duration(correlation.timespan);

  if (correlation.type.startsWith('temporal')) {
    const seen = bases.filter((base) => group.some((other) => hits(base, other))).length;
    const order = correlation.type === 'temporal_ordered'
      ? `one after the other: ${names.join(', then ')}`
      : `in any order: ${names.join(' and ')}`;
    let outcome = `So far it saw ${seen} of the ${bases.length}.`;
    if (fires) outcome = 'All of it happened.';
    else if (seen === bases.length) outcome = 'All of it happened, but not in that order or not in time.';
    return `This rule looks for ${bases.length} things within ${span}, ${order}. ${outcome}`;
  }

  const matching = group.filter((other) => bases.some((base) => hits(base, other)));
  const field = correlation.condition.field as string | undefined;
  const count = largestCount(matching, parseTimespan(correlation.timespan), field);
  const value = groupBy.length > 0 ? getFieldResolved(winEvent, groupBy[0]) : '';
  const where = value && ` ${groupBy[0] === 'IpAddress' ? 'from' : 'for'} ${value}`;
  return [
    'This rule counts over many events.',
    `Within ${span} it found ${countText(count, field)}${where}, and it needs ${needed(correlation.condition)}.`,
    `It counts every event caught by ${names.join(' or ')}.`,
  ].join(' ');
}

/** The most events, or different values of a field, that fit into one stretch of time. */
function largestCount(events: WinEvent[], timespan: number, field?: string): number {
  const valueOf = (event: WinEvent) => getFieldResolved(event, field!).toLowerCase();
  const timed = events.map((event) => ({ event, time: Date.parse(event.timeCreated) })).sort((a, b) => a.time - b.time);
  let first = 0;
  let largest = 0;
  timed.forEach(({ time }, last) => {
    while (time - timed[first].time > timespan) first++;
    const inside = timed.slice(first, last + 1);
    const different = field ? new Set(inside.map(({ event }) => valueOf(event)).filter(Boolean)).size : inside.length;
    largest = Math.max(largest, different);
  });
  return largest;
}

/* ---- words ---- */

function countText(count: number, field?: string): string {
  if (field === 'TargetUserName') return count === 1 ? '1 account' : `${count} different accounts`;
  if (field) return count === 1 ? `1 value of ${field}` : `${count} different values of ${field}`;
  return count === 1 ? '1 matching event' : `${count} matching events`;
}

const COMPARISON_WORDS: Record<string, string> = {
  gte: 'at least', gt: 'more than', lte: 'at most', lt: 'fewer than', eq: 'exactly', neq: 'any number except',
};

function needed(condition: Record<string, unknown>): string {
  const parts = Object.entries(condition)
    .filter(([word]) => Object.hasOwn(COMPARISON_WORDS, word))
    .map(([word, number]) => `${COMPARISON_WORDS[word]} ${number}`);
  return parts.join(' and ') || 'any number';
}

const UNITS: Record<string, string> = { s: 'second', m: 'minute', h: 'hour', d: 'day' };

/** "10m" becomes "10 minutes". */
function duration(timespan: string): string {
  const count = parseInt(timespan, 10);
  const unit = UNITS[timespan.at(-1)!];
  return `${count} ${unit}${count === 1 ? '' : 's'}`;
}
