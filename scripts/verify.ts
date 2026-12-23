// `npm run verify`: checks the engine the way the site uses it, in a few seconds, without a browser.
// First the logic on its own, then the page's client with a real worker on another thread.
import { Worker } from 'node:worker_threads';
import rulesInDrawing from '../src/data/rules.json';
import { ATTACK_IDS, stageAttack, suggest } from '../src/engine/attacks';
import { check } from '../src/engine/check';
import { createEngine, fieldsOf, withField, type AttackId, type Finding, type LogEvent, type WorkerLike } from '../src/engine/client';
import { explain, testBlock } from '../src/engine/explain';
import { MODIFIERS, conditionProblems, readRule, warnings } from '../src/engine/inspect';
import { ADDRESS, sidOf, toWinEvent, type Draft } from '../src/engine/network';
import { appliesTo, start } from '../src/engine/rules';
import { normalEvent } from '../src/engine/traffic';
import type { Log } from '../src/engine/types';
import { isMap } from '../src/engine/yaml';
import { evaluateCondition, parseCondition } from '../src/winstride/shared/detection/sigma/conditionParser';
import { getBundledSigmaRules } from '../src/winstride/shared/detection/sigma/bundledRules';
import { buildFieldPredicate, parseFieldKey } from '../src/winstride/shared/detection/sigma/fieldMatcher';

const say = console.log;
// WinStride's engine reports on itself in the console. That would drown the results.
console.log = console.warn = () => {};

let failures = 0;
function expect(what: string, actual: unknown, wanted: unknown = true) {
  const [a, w] = [actual, wanted].map((value) => JSON.stringify(value));
  if (a === w) return;
  failures++;
  say(`  FAILED  ${what}\n          got ${a}\n          expected ${w}`);
}
const section = (name: string) => say(`\n${name}`);

let nextId = 1;
const toEvents = (drafts: Draft[]): LogEvent[] => drafts.map((draft) => ({ ...draft, id: nextId++, tried: [] }));
const NONE: ReadonlyMap<string, string> = new Map();

const { rules, compileMs } = start();
const byId = new Map(rules.map((rule) => [rule.id, rule]));
const byFile = new Map(rules.map((rule) => [rule.file, rule]));
const fileOf = (finding: Finding) => byId.get(finding.ruleId)!.file.replace('.yml', '');

/** Rule file to the number of events it flagged, as in { ccdc_kerberoasting: 6 }. */
function tally(findings: Map<number, Finding[]>): Record<string, number> {
  const count: Record<string, number> = {};
  for (const file of [...findings.values()].flat().map(fileOf).sort()) count[file] = (count[file] ?? 0) + 1;
  return count;
}

/* ------------------------------------------------------------------ */
section(`${rules.length} rules, compiled in ${compileMs.toFixed(0)} ms`);

const inDrawing = Object.entries(rulesInDrawing).flatMap(([group, list]) =>
  list.map(([title, , id, file]) => [group, title, id, file]));
const inEngine = rules.map((rule) => [rule.group, rule.title, rule.id, rule.file]);
expect('the engine lists its rules in the order of the drawing', inEngine, inDrawing);
expect('n is the position in the list', rules.every((rule, i) => rule.n === i));
expect('rules per group', Object.values(rulesInDrawing).map((list) => list.length), [57, 41, 23, 9]);

/* ------------------------------------------------------------------ */
section('Normal traffic raises nothing');

const clock = Date.now();
const normal = toEvents(Array.from({ length: 480 }, (_, i) => normalEvent(clock - (480 - i) * 700, i)));
const quiet = check(normal, NONE);
expect('480 normal events', tally(quiet.findings), {});
say(`  480 events against 130 rules in ${quiet.ms.toFixed(1)} ms`);

/* ------------------------------------------------------------------ */
section('Every attack is caught by the rules meant for it, and suggestions change the verdict');

const spray = (count: number) => ({ ccdc_failed_logon_bad_password: count, ...(count >= 5 && { ccdc_password_spray: count }) });
const download = { ccdc_ps_download_cradle: 1, ccdc_ps_invoke_expression: 1 };
const EXPECTED: Record<AttackId, Record<string, object>> = {
  spray: Object.fromEntries([2, 3, 4, 5, 6, 7, 8].map((count) => [count, spray(count)])),
  roast: { RC4: { ccdc_kerberoasting: 6, ccdc_kerberoasting_burst: 6 }, 'AES-256': {} },
  dcsync: { 'k.stone': { ccdc_dcsync_enhanced: 3 }, DC02$: {} },
  pth: { 0: { ccdc_pass_the_hash: 2 }, 128: {} },
  encoded: {
    '-enc': { ccdc_powershell_encoded_command: 1, ...download, ccdc_shell_network_connection: 1 },
    '-ec': { ...download, ccdc_shell_network_connection: 1 },
  },
};
const attacks = new Map(ATTACK_IDS.map((id) => {
  const { drafts, mainRule } = stageAttack(id, clock);
  return [id, { mainRule, events: toEvents(drafts) }];
}));
for (const [id, { mainRule, events }] of attacks) {
  const { options, start: first } = suggest(id, events);
  expect(`${id}: options`, options.map((option) => option.name).sort(), Object.keys(EXPECTED[id]).sort());
  for (const [i, option] of options.entries()) {
    // Mixed into normal traffic, because that is how the page shows it.
    const { findings } = check([...normal.slice(-60), ...option.events], NONE);
    expect(`${id}, ${option.name}`, tally(findings), EXPECTED[id][option.name]);
    if (i === first) expect(`${id}: the main rule fires`, [...findings.values()].flat().some((finding) => finding.ruleId === mainRule));
  }
  say(`  ${id}: ${Object.keys(EXPECTED[id][options[first].name]).join(', ')}`);
}

/* ------------------------------------------------------------------ */
section('The events of an attack agree with each other, whatever option is chosen');

const field = (event: LogEvent, name: string) => fieldsOf(event).find(([key]) => key === name)?.[1];
/** The different values a field has in these events. One value means that an analyst can join them on it. */
const valuesOf = (list: LogEvent[], ...names: string[]) =>
  [...new Set(list.flatMap((event) => names.map((name) => field(event, name)).filter((value) => value !== undefined)))];
const optionsOf = (id: AttackId) => suggest(id, attacks.get(id)!.events).options;

const accountOfSid = new Map<string, string>();
for (const event of [...normal, ...ATTACK_IDS.flatMap((id) => optionsOf(id).flatMap((option) => option.events))]) {
  for (const [name, sidField] of [['SubjectUserName', 'SubjectUserSid'], ['TargetUserName', 'TargetUserSid'], ['ServiceName', 'ServiceSid']]) {
    const [account, sid] = [field(event, name), field(event, sidField)];
    if (!account || !sid?.startsWith('S-1-5-21-')) continue;   // a failed logon has no SID
    expect(`the SID of ${account}`, sid, sidOf(account));
    expect(`${sid} belongs to one account`, accountOfSid.get(sid) ?? account, account);
    accountOfSid.set(sid, account);
  }
}
for (const { name, events } of optionsOf('dcsync')) {
  const [logon, ...requests] = events;
  expect(`dcsync, ${name}: every event names this account`, valuesOf(requests, 'SubjectUserName').concat(field(logon, 'TargetUserName')!), [name, name]);
  expect(`dcsync, ${name}: and this SID`, valuesOf(requests, 'SubjectUserSid').concat(field(logon, 'TargetUserSid')!), [sidOf(name), sidOf(name)]);
  expect(`dcsync, ${name}: the words`, events.map((event) => event.says), [
    `${name} logs on`, `${name} asks for Get-Changes`, `${name} asks for Get-Changes-All`, `${name} asks for Get-Changes-In-Filtered-Set`,
  ]);
  expect(`dcsync, ${name}: it comes from one machine`, [valuesOf([logon], 'IpAddress'), events.every(({ from }) => from === logon.from)], [[ADDRESS[logon.from!]], true]);
  expect(`dcsync, ${name}: the requests belong to the logon`, valuesOf(requests, 'SubjectLogonId'), valuesOf([logon], 'TargetLogonId'));
}
expect('dcsync: back to the first option is back to the first events', suggest('dcsync', optionsOf('dcsync')[1].events).options[0].events, attacks.get('dcsync')!.events);
for (const { name, events } of optionsOf('encoded')) {
  const sysmon = events.filter(({ log }) => log === 'sysmon');
  expect(`encoded, ${name}: process start and connection`, sysmon.map(({ eventId }) => eventId), [1, 3]);
  for (const key of ['ProcessGuid', 'ProcessId', 'Image', 'User']) expect(`encoded, ${name}: one ${key}`, valuesOf(sysmon, key).length, 1);
  const scrambled = field(sysmon[0], 'CommandLine')!.split(' ').at(-1)!;
  expect(`encoded, ${name}: the command is the script text`, atob(scrambled).replaceAll('\0', ''), valuesOf(events, 'ScriptBlockText')[0]);
}
for (const { name, events } of optionsOf('roast')) {
  expect(`roast, ${name}: the words name the service`, events.every((event) => event.says === `b.cole wants a ticket for ${field(event, 'ServiceName')}`));
}
for (const { name, events } of optionsOf('spray')) {
  expect(`spray, ${name}: the words name the account`, events.every((event) => event.says === `Wrong password for ${field(event, 'TargetUserName')}`));
}
for (const { name, events } of optionsOf('pth')) {
  expect(`pth, ${name}: the words name the account`, events.every((event) => event.says === `${field(event, 'TargetUserName')} logs on with NTLM`));
  expect(`pth, ${name}: two servers, two sessions`, valuesOf(events, 'TargetLogonId').length, 2);
}
const starts = normal.filter(({ log, eventId }) => log === 'sysmon' && [1, 3].includes(eventId));
expect('normal programs are different ones', valuesOf(starts, 'ProcessGuid').length, starts.length);
say(`  ${accountOfSid.size} accounts, each with a SID of its own`);

/* ------------------------------------------------------------------ */
section('Our code around the engine agrees with the engine');

/** An event made to match a rule: every field gets the values the rule looks for, except in filters. */
function eventFor(rule: ReturnType<typeof getBundledSigmaRules>[number], detection: Record<string, unknown>): LogEvent {
  const fields = new Map<string, string>();
  for (const [name, block] of Object.entries(detection)) {
    const first = Array.isArray(block) ? block[0] : block;
    if (/^filter|^condition/.test(name) || !isMap(first)) continue;
    for (const [key, values] of Object.entries(first)) {
      const [field, ...modifiers] = key.split('|');
      const wanted = [values].flat().map(String);
      const value = modifiers.includes('all') ? wanted.join(' ') : wanted[0];
      const before = fields.get(field);
      fields.set(field, before === undefined ? value : modifiers.includes('startswith') ? value + before : `${before} ${value}`);
    }
  }
  const eventId = rule.eventIds?.[0] ?? 0;
  const draft: Draft = { log: rule.module as Log, eventId, host: 'DC01', time: clock, fields: [...fields], says: '', to: 'DC01' };
  return toEvents([draft])[0];
}

const tailored = getBundledSigmaRules().map((rule) => {
  const detection = readRule(byId.get(rule.id)!.yaml).documents[0].value as { detection: Record<string, unknown> };
  return { rule, detection: detection.detection, event: eventFor(rule, detection.detection) };
});

/** Events for a rule about many events: twelve hits of what it counts, or one hit of each step in order. */
function eventsFor(yaml: string): LogEvent[] {
  const { correlation } = readRule(yaml).documents[0].value as { correlation: Record<string, unknown> };
  const bases = (correlation.rules as string[]).map((id) => tailored.find(({ rule }) => rule.sigmaId === id)!.event);
  const steps = String(correlation.type).startsWith('temporal') ? bases : Array<LogEvent>(12).fill(bases[0]);
  const shared = [correlation['group-by'] ?? []].flat() as string[];
  const counted = (correlation.condition as { field?: string }).field;
  return steps.map((step, i) => {
    const fields = new Map(step.fields);
    if (counted) fields.set(counted, `value ${i}`);
    for (const field of shared) fields.set(field, yaml.slice(0, 20));
    return { ...step, id: nextId++, time: clock + i * 1000, host: (['DC01', 'FS01', 'SQL01'] as const)[i % 3], fields: [...fields] };
  });
}

const correlations = rules.filter((rule) => rule.group === 'correlation').map((rule) => ({ rule, events: eventsFor(rule.yaml) }));
for (const { rule, events } of correlations) {
  const { fires, why } = explain(events[0], rule.id, events, NONE);
  expect(`${rule.title} fires on events made for it`, fires);
  if (process.argv.includes('--show')) say(`  ${why}`);
}
const everything = [
  ...[...attacks.values()].flatMap(({ events }) => events),
  ...tailored.map(({ event }) => event),
  ...correlations.flatMap(({ events }) => events),
  ...normal.slice(-16),
];
const stockResult = check(everything, NONE);

const allRewritten = new Map(rules.map((rule) => [rule.id, `${rule.yaml}\n# edited\n`]));
const rewritten = check(everything, allRewritten);
expect('all 130 rules, edited without a change in meaning, give the same verdicts', tally(rewritten.findings), tally(stockResult.findings));

let compared = 0;
let matches = 0;
for (const { rule, detection } of tailored) {
  const { condition, ...blocks } = detection;
  for (const event of everything) {
    if (!appliesTo(rule, event.log, event.eventId)) continue;
    const winEvent = toWinEvent(event);
    const isTrue = (name: string) => testBlock(blocks[name], undefined, winEvent);
    const ours = evaluateCondition(parseCondition(condition as string), isTrue, Object.keys(blocks));
    if (ours !== rule.match(winEvent)) expect(`${rule.name}: the explanation agrees with the engine`, ours, !ours);
    compared++;
    if (ours) matches++;
  }
}
let explained = 0;
for (const event of everything) {
  const flaggedBy = new Set(stockResult.findings.get(event.id)?.map((finding) => finding.ruleId));
  for (const { id, title, yaml, group } of rules) {
    if (group !== event.log && group !== 'correlation' && event !== everything[0]) continue; // never tried
    const { fires, why, lines } = explain(event, id, everything, NONE);
    if (fires !== flaggedBy.has(id) || !why) expect(`explain() and check() agree on ${title}`, fires, !fires);
    if (lines.length !== yaml.split('\n').length || !lines.some(Boolean)) expect(`${title} has marks`, lines, 'one per line');
    explained++;
  }
}
const reached = new Set([...stockResult.findings.values()].flat().map((finding) => finding.ruleId)).size;
expect('rules that fired at least once', reached, 124);
say(`  ${compared} pairs of rule and event (${matches} matches), ${explained} explanations, ${reached} of the 130 rules fired at least once`);

/* ------------------------------------------------------------------ */
section('Rules that name something that is not there');

const knowsRule = (reference: string) => byId.has(`SIGMA-${reference}`);
const warned = rules.filter((rule) => readRule(rule.yaml).documents.some((document) => warnings(document, knowsRule).length > 0));
// This one is right: the rule has a pattern with (?i), which JavaScript doesn't know, so that part never matches.
expect('stock rules give no false warning', warned.map((rule) => rule.file), ['ccdc_impacket_psexec.yml']);

const HAVE = ['selection', 'selection_a', 'selection_b', 'filter'];
const missing = (names: string) =>
  [`This rule names ${names.includes(',') ? "selections that aren't" : "a selection that isn't"} there: ${names}.`];
const ENDS_EARLY = ['The condition ends too early: something is missing after the last word.'];
const CONDITIONS: [condition: string, problems: string[]][] = [
  ['selection', []],
  ['selection and not filter', []],
  ['not (selection or filter) and (selection_a)', []],
  ['1 of selection_*', []],
  ['all of selection_*', []],
  ['1 of them', []],
  ['all of them and not 1 of filter*', []],
  ['1 of selection_a or all of filter', []],
  ['selection | filter', []],
  ['selection and not filtre', missing('filtre')],
  ['(selection or (nope)) and not (filter or gone)', missing('nope, gone')],
  ['1 of select_*', missing('select_*')],
  ['all of filters', missing('filters')],
  ['Selection', missing('Selection')],
  ['constructor or __proto__ or selection', missing('constructor, __proto__')],
  ['selection and', ENDS_EARLY],
  ['1 of', ENDS_EARLY],
  ['', ENDS_EARLY],
  ['selection | )(', ["The engine can't read this part of the condition and skips it: )("]],
];
for (const [condition, problems] of CONDITIONS) expect(`condition "${condition}"`, conditionProblems(condition, HAVE), problems);
expect('"them" without selections', conditionProblems('1 of them', []), ['The condition asks for selections, but this rule has none.']);

/* ------------------------------------------------------------------ */
section('Modifiers and wildcards the engine does not have');

const encoded = byFile.get('ccdc_powershell_encoded_command.yml')!;
const starting = attacks.get('encoded')!.events[0];
const COMMAND = field(starting, 'CommandLine')!;
/** What the visitor reads about the encoded PowerShell rule when its CommandLine test is this one, and whether the rule fires. */
function edited(test: string) {
  const text = encoded.yaml.replace(/CommandLine\|contains:[^]*?(?=\n    condition)/, () => test);
  const { fires, notes } = explain(starting, encoded.id, [starting], new Map([[encoded.id, text]]));
  const marked = notes.map(({ line }) => (line === undefined ? '' : text.split('\n')[line].trim()));
  return { fires, texts: notes.map((note) => note.text), marked };
}
const KNOWN = 'It knows contains, startswith, endswith, re, cidr, all, cased and windash.';
const skipped = (words: string, same: string) => `The engine doesn't know the ${words}, so this line works like ${same}. ${KNOWN}`;
const WHOLE = ', where the whole value has to be the same';
const noWildcards = (values: string) =>
  `The engine has no wildcards. A * or ? in a value only matches itself: ${values}. For a part of a text it has contains, startswith, endswith and re.`;
const badPattern = (pattern: string) => `The browser can't read this search pattern, so it never matches: “${pattern}”.`;
const TESTS: [test: string, fires: boolean, texts: string[], markedLine?: string][] = [
  ["CommandLine|contains: ' -enc '", true, []],
  ["CommandLine|contains|all: [' -enc ', '-NoProfile']", true, []],
  ["CommandLine|contains|cased: ' -ENC '", false, []],
  ["CommandLine|contains|windash: ' /enc '", false, []],
  ["CommandLine|re: '-enc? .*'", true, []],
  ["CommandLine|base64offset|contains: ' -enc '", true, [skipped('modifier base64offset and skips it', 'CommandLine|contains')]],
  ["CommandLine|base64offset|contains:\n            - ' -enc '\n            - 'x'", true, [skipped('modifier base64offset and skips it', 'CommandLine|contains')], 'CommandLine|base64offset|contains:'],
  ["CommandLine|utf16le|base64offset|contains: ' -enc '", true, [skipped('modifiers utf16le, base64offset and skips them', 'CommandLine|contains')]],
  ["CommandLine|containz: ' -enc '", false, [skipped('modifier containz and skips it', `CommandLine${WHOLE}`)]],
  [`CommandLine|containz: '${COMMAND}'`, true, [skipped('modifier containz and skips it', `CommandLine${WHOLE}`)]],
  ["CommandLine|Contains|all: ' -enc '", false, [skipped('modifier Contains and skips it', `CommandLine|all${WHOLE}`)]],
  ["CommandLine|re|i: ' -ENC '", true, [skipped('modifier i and skips it', 'CommandLine|re')]],
  ["CommandLine: '* -enc *'", false, [noWildcards('“* -enc *”')]],
  ["CommandLine|contains: 'powershell* -enc'", false, [noWildcards('“powershell* -enc”')]],
  ["CommandLine|contains:\n            - ' -enc '\n            - '-e?c'\n            - '*'", true, [noWildcards('“-e?c”, “*”')], "- '-e?c'"],
  ["CommandLine|wide: '*enc*'", false, [skipped('modifier wide and skips it', `CommandLine${WHOLE}`), noWildcards('“*enc*”')]],
  ["CommandLine|re:\n            - ' -enc '\n            - '(?i)enc'", true, [badPattern('(?i)enc')], "- '(?i)enc'"],
];
for (const [test, fires, texts, markedLine] of TESTS) {
  const result = edited(test);
  expect(`"${test}" fires`, result.fires, fires);
  expect(`"${test}": what the visitor reads`, result.texts, texts);
  expect(`"${test}": the marked line`, result.marked, texts.map(() => markedLine ?? test));
}
const inList = edited("CommandLine|contains: x\n    selection_more:\n        - Image: 'a*'\n        - - User|gt: 5");
expect('notes reach selections that are lists', inList.texts, [noWildcards('“a*”'), skipped('modifier gt and skips it', `User${WHOLE}`)]);
const repeated = edited("CommandLine: &star 'a*'\n    selection_more:\n        CommandLine: *star");
expect('a fault on two lines is told once, at the first of them', [repeated.texts, repeated.marked], [[noWildcards('“a*”')], ["CommandLine: &star 'a*'"]]);

// The notes say what the engine does, so the engine itself is asked: a modifier either changes a verdict or is skipped.
const SAMPLES: [value: string, ...wanted: string[]][] = [
  ['one two', 'two'], ['one two', 'one'], ['one two', 'o.e'], ['one two', 'ONE TWO'], ['one two', 'one two', 'three'],
  ['a /b', 'a -b'], ['10.0.0.7', '10.0.0.0/8'],
];
const verdicts = (key: string) => SAMPLES.map(([value, ...wanted]) => {
  const { fieldName, modifiers } = parseFieldKey(key);
  return buildFieldPredicate(fieldName, modifiers, wanted)(toWinEvent(withField(starting, 'CommandLine', value)));
}).join();
for (const modifier of MODIFIERS) {
  expect(`the engine knows ${modifier}`, verdicts(`CommandLine|${modifier}`) !== verdicts('CommandLine'));
}
for (const modifier of ['base64', 'base64offset', 'utf16le', 'wide', 'exists', 'fieldref', 'expand', 'gt', 'i', 'Contains', 'containz']) {
  for (const known of ['', ...MODIFIERS.map((word) => `|${word}`)]) {
    expect(`the engine skips ${modifier} before "${known}"`, verdicts(`CommandLine|${modifier}${known}`), verdicts(`CommandLine${known}`));
  }
}

const psexec = byFile.get('ccdc_impacket_psexec.yml')!;
const ITS_FAULT = `${badPattern('(?i)^%systemroot%\\\\\\\\[a-zA-Z]{8}\\.exe$')} This fault is in WinStride itself.`;
const psexecNotes = (text?: string) =>
  explain(starting, psexec.id, [starting], text === undefined ? NONE : new Map([[psexec.id, text]])).notes.map((note) => note.text);
expect('a stock rule with a fault says so before anyone edits it', psexecNotes(), [ITS_FAULT]);
expect('and still after an edit somewhere else', psexecNotes(`${psexec.yaml} `), [ITS_FAULT]);
expect('a fault the visitor adds is the visitor\'s', psexecNotes(psexec.yaml.replace('(?i)', '((')), [badPattern('((^%systemroot%\\\\\\\\[a-zA-Z]{8}\\.exe$')]);
expect('without the fault there is no note', psexecNotes(psexec.yaml.replace('(?i)', '')), []);
expect('the check of an untouched attack has no notes', check([starting], NONE).notes, []);
const withStockNotes = rules.filter((rule) => explain(starting, rule.id, [starting], NONE).notes.length > 0);
expect('no other stock rule has one', withStockNotes.map((rule) => rule.file), ['ccdc_impacket_psexec.yml']);
say(`  ${TESTS.length} ways to write one line, ${MODIFIERS.length} modifiers the engine knows`);

/* ------------------------------------------------------------------ */
section('The page\'s client, with a real worker');

const spawn = (): WorkerLike => {
  const thread = new Worker(new URL('./verify-worker.js', import.meta.url));
  const worker = { onmessage: null, onerror: null, onmessageerror: null } as unknown as WorkerLike;
  worker.postMessage = (message: unknown) => thread.postMessage(message);
  worker.terminate = () => void thread.terminate();
  thread.on('message', (data) => (worker.onmessage as ((event: { data: unknown }) => void) | null)?.({ data }));
  thread.on('error', (error) => (worker.onerror as ((event: unknown) => void) | null)?.(error));
  return worker;
};

let spawned = 0;
const engine = createEngine({ spawn: () => (spawned++, spawn()) });
expect('nothing is loaded before the first call', spawned, 0);
const attack = await engine.script('encoded');
const events = attack.events;
expect('start() lists the rules', (await engine.start()).rules.length, 130);
expect('one worker so far', spawned, 1);
const stock = tally((await engine.check(events)).findings);
expect('the worker gives the same verdict', stock, EXPECTED.encoded['-enc']);
const more = [...events, ...(await engine.normalEvents(8)), ...(await engine.script('encoded')).events];
expect('event ids are never used twice', new Set(more.map((event) => event.id)).size, 14);

const rule = byId.get(attack.mainRule)!;
const slowDetection = "detection:\n    selection:\n        CommandLine|re: '^(a+)+$'\n    condition: selection\n";
const runaway = rule.yaml.replace(/^detection:[^]*?(?=^level:)/m, () => slowDetection);
const longValue = events.map((event) => withField(event, 'CommandLine', `${'a'.repeat(60)}!`));
const PATTERN = 'That pattern took too long, so the engine was stopped and started again.';

const began = performance.now();
const stuck = engine.check(longValue, new Map([[rule.id, runaway]]));
const during = engine.check(events);
const { status, problem, findings } = await stuck;
const stoppedAfter = performance.now() - began;
expect('a runaway pattern is stopped', [status, problem, findings.size], ['stopped', PATTERN, 0]);
expect('it is stopped after about a second', stoppedAfter > 900 && stoppedAfter < 1600);
const whileRestarting = [
  engine.start().then((info) => info.rules.length),
  engine.check(events).then((result) => tally(result.findings)),
];
expect('a call made during the runaway check', tally((await during).findings), stock);
expect('calls made during the restart', await Promise.all(whileRestarting), [130, stock]);
expect('the worker was replaced once', spawned, 2);
const stuckExplanation = await engine.explain(longValue[0], rule.id, { edits: new Map([[rule.id, runaway]]) });
expect('explain() is stopped too', [stuckExplanation.status, stuckExplanation.why], ['stopped', PATTERN]);
say(`  runaway pattern stopped after ${stoppedAfter.toFixed(0)} ms, the next checks were right`);

await engine.start();
const lane = { lane: 'typing' };
const typed = await Promise.all([1, 2, 3, 4].map(() => engine.check(events, NONE, lane)));
expect('in a lane only the running and the newest call count', typed.map((result) => result.status), ['done', 'skipped', 'skipped', 'done']);
const refused = await Promise.allSettled([
  engine.script('nope' as AttackId),
  engine.check(events, new Map([['nope', '']])),
  engine.check([(() => 0) as never]),
]);
expect('mistakes in our own code reject', refused.map((result) => result.status), ['rejected', 'rejected', 'rejected']);

/* ------------------------------------------------------------------ */
section('Things a visitor might type');

const counting = byFile.get('ccdc_password_spray.yml')!;
const body = (text: string) => `title: x\nid: ${rule.id.slice(6)}\nlevel: high\nlogsource:\n    category: process_creation\n${text}`;
const count = (text: string) => `title: x\nlevel: high\ncorrelation:\n    type: event_count\n    rules: [a0000001-0000-0000-0000-000000000020]\n    timespan: 10m\n${text}`;
const bomb = ['a: &a [x, x, x, x, x, x, x, x, x]', ...'bcdefghij'.split('').map((letter, i) => `${letter}: &${letter} [${Array(9).fill('*' + 'abcdefghi'[i]).join(', ')}]`)].join('\n');
const TYPED: [what: string, text: string, note: RegExp][] = [
  ['nothing', '', /no rule in this text/],
  ['a plain word', 'hello', /no rule in this text/],
  ['invalid YAML', 'title: "x\ndetection: [', /isn't valid YAML/],
  ['100 KB of one letter', 'a'.repeat(100_000), /no rule in this text/],
  ['100 KB of brackets', '['.repeat(100_000), /isn't valid YAML/],
  ['100 KB of values', body(`detection:\n    selection:\n        Image|contains:\n${"            - 'nothing'\n".repeat(4500)}    condition: nope`), /isn't there: nope\.$/],
  ['aliases that unfold into billions of parts', `${bomb}\ndetection: {selection: *j, condition: selection}`, /far more parts/],
  ['a list that contains itself', body('detection:\n    selection: &a [*a]\n    condition: selection'), /far more parts/],
  ['no detection', body(''), /no detection part/],
  ['an empty detection', body('detection: {}'), /no condition/],
  ['a detection that is a number', body('detection: 5'), /no condition/],
  ['no log source', 'title: x\ndetection: {a: {Image: x}, condition: a}', /which log it reads/],
  ['an unknown log source', 'logsource: {category: nope}\ndetection: {a: {Image: x}, condition: a}', /doesn't know this log source/],
  ['a log source called constructor', 'logsource: {category: constructor}\ndetection: {a: {Image: x}, condition: a}', /off/],
  ['a level called constructor', body('detection: {a: {User: x}, condition: a}').replace('level: high', 'level: constructor'), /doesn't know the level constructor/],
  ['capital letters in a condition', body('detection: {a: {Image: x}, b: {Image: y}, condition: a AND b}'), /small letters/],
  ['selections called __proto__ and toString', body('detection:\n    __proto__: {__proto__: x}\n    toString: {constructor: y}\n    condition: __proto__ or toString or valueOf'), /isn't there: valueOf\.$/],
  ['a value that is no text', body('detection: {a: {Image: {toString: 5}}, condition: a}'), /does not accept/],
  ['a condition of 300,000 words', body(`detection:\n    a: {EventID: 1}\n    condition: ${'a and '.repeat(300_000)}a`), /can't run this rule/],
  ['a condition of 300,000 nots', body(`detection:\n    a: {EventID: 1}\n    condition: ${'not '.repeat(300_000)}a`), /can't read this condition/],
  ['an invalid pattern', body("detection: {a: {Image|re: '(('}, condition: a}"), /can't read this search pattern/],
  ['tags that are no list', body('tags: attack.t1059\ndetection: {a: {Image: x}, condition: a}'), /does not accept/],
  ['a grouping that is no list', count('    group-by: IpAddress\n    condition: {gte: 5}'), /can't run this rule/],
  ['a comparison that does not exist', count('    condition: {atleast: 5}'), /doesn't know the comparison atleast/],
  ['a timespan in words', count('    condition: {gte: 5}').replace('10m', 'ten minutes'), /timespan/],
  ['a rule that builds on nothing', count('    condition: {gte: 5}').replace(/\[.*\]/, '[nope]'), /can't find the rules/],
  ['an empty correlation', 'title: x\ncorrelation: yes', /correlation part of this rule is empty/],
];
const sprayEvents = attacks.get('spray')!.events;
for (const [what, text, note] of TYPED) {
  for (const target of [rule, counting]) {
    const mixed = [...events, ...sprayEvents];
    const result = await engine.check(mixed, new Map([[target.id, text]]));
    expect(`${what}: the check finishes`, result.status, 'done');
    const said = result.notes.filter(({ ruleId }) => ruleId === target.id).map((one) => one.text).join(' | ');
    if (!note.test(said)) expect(`${what}: what the visitor reads`, said, String(note));
    const explanation = await engine.explain(mixed[0], target.id, { events: mixed, edits: new Map([[target.id, text]]) });
    expect(`${what}: explain() finishes`, [explanation.status, explanation.why !== ''], ['done', true]);
  }
}
expect('none of that needed a new worker', spawned, 3);

const emptied = events.map((event) => event.fields.reduce((changed, [field]) => withField(changed, field, ''), event));
expect('events with every field empty', tally((await engine.check(emptied)).findings), {});
const noAddress = sprayEvents.map((event) => withField(event, 'IpAddress', ''));
expect('a spray without addresses', tally((await engine.check(noAddress)).findings), { ccdc_failed_logon_bad_password: 8 });
const oddFields: LogEvent['fields'] = [['__proto__', 'x'], ['constructor', 'y']];
const strange = events.map((event) => ({ ...withField(event, 'EventID', ''), fields: oddFields }));
expect('fields called __proto__ and an empty event ID', (await engine.check(strange)).status, 'done');
const renamed = await engine.check(sprayEvents, new Map([[byFile.get('ccdc_failed_logon_bad_password.yml')!.id, rule.yaml]]));
expect('a rule others build on is replaced: those say so', renamed.notes.map(({ ruleId, kind }) => [ruleId, kind]), [[counting.id, 'off']]);
expect('after all of this the stock rules still work', tally((await engine.check(events)).findings), stock);
say(`  ${TYPED.length} rule texts, each in place of two rules`);

/* ------------------------------------------------------------------ */
section('An engine that does not load');

let broken = true;
const flaky = createEngine({
  spawn: () => {
    if (broken) throw new Error('offline');
    return spawn();
  },
});
const refusal = await flaky.start().catch((error: Error) => `${error.name}: ${error.message}`);
expect('start() rejects with plain words', refusal, 'EngineError: The engine could not be loaded.');
broken = false;
expect('the next call tries again', (await flaky.check(events)).status, 'done');
flaky.close();
engine.close();

say(failures > 0 ? `\n${failures} checks failed` : '\nAll good');
process.exitCode = failures > 0 ? 1 : 0;
