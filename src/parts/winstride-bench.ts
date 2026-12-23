/**
 * The bench: one attack taken apart. The visitor changes an event or the text of a rule, and the engine answers at once.
 * Nothing here decides whether a rule matches: the engine checks the events and explains its answer line by line.
 */
import {
  fieldsOf, withField, type Attack, type CheckResult, type Engine, type Explanation, type Finding, type LogEvent, type RuleInfo, type Suggestion,
} from '../engine/client';
import { stage } from '../stage';
import { LOAD_FAILED, SEVERITY, firedRules, heatOf, isCaught, slippedWords, type Words } from './winstride-words';

interface Links {
  engine: Engine;
  /** The hall follows what happens here. */
  show(answer: CheckResult, events: LogEvent[], changed: boolean): void;
}

const LANE = { lane: 'bench' };
/** Fields a person would try first, shown even when the chosen rule doesn't read them. */
const TELLING = ['TargetUserName', 'SubjectUserName', 'IpAddress', 'ServiceName', 'LogonType', 'Image', 'CommandLine', 'ScriptBlockText', 'DestinationIp', 'DestinationPort'];
/** The part of a rule that decides starts here. What comes before only describes it. */
const DECIDES = /^(logsource|detection|correlation):/m;

export function createBench({ engine, show }: Links) {
  const bench = document.querySelector<HTMLElement>('#bench')!, opener = document.querySelector<HTMLButtonElement>('.open-bench')!;
  const $ = <Kind extends HTMLElement>(selector: string) => bench.querySelector<Kind>(selector)!;
  const answer = $('.answer p'), putBack = $<HTMLButtonElement>('.put-back');
  const heading = $('.reason h3'), why = $('.why'), notes = $('.notes');
  const change = $<HTMLFieldSetElement>('.change'), options = $('.options');
  const eventPicker = $('.event .picker'), rulePicker = $('.text .picker'), fields = $('.fields'), rest = $('.rest'), others = $<HTMLDetailsElement>('.event details');
  const about = $('.about'), marks = $('.line-marks'), text = $<HTMLTextAreaElement>('textarea'), whole = $<HTMLButtonElement>('.whole');

  let rules = new Map<string, RuleInfo>();
  let attack: Attack | null = null, original: LogEvent[] = [], suggestion: Suggestion | null = null;
  let option = 0, at = 0, ruleId = '', firstRules: string[] = [], lastResult: CheckResult | null = null;
  /** What the visitor typed: event index, field, value. */
  const typed = new Map<number, Map<string, string>>();
  const edits = new Map<string, string>();
  /** The top of the rule file while only the deciding part is shown. */
  let head = '';

  const isOpen = () => !bench.hidden;
  const isChanged = () => edits.size > 0 || typed.size > 0 || (suggestion !== null && option !== suggestion.start);
  const textOf = (id: string) => edits.get(id) ?? rules.get(id)!.yaml;

  function events(): LogEvent[] {
    const base = suggestion ? suggestion.options[option].events : original;
    return base.map((event, i) => [...(typed.get(i) ?? [])].reduce((changed, [name, value]) => withField(changed, name, value), event));
  }

  function make<Tag extends keyof HTMLElementTagNameMap>(tag: Tag, content = '', className = ''): HTMLElementTagNameMap[Tag] {
    const element = document.createElement(tag);
    element.textContent = content;
    if (className) element.className = className;
    return element;
  }

  /* ---- what the engine says ---- */

  /** Asks the engine again. The hall repeats the answer, except when the attack has just been launched up there. */
  async function judge(hallFollows = true) {
    const list = events(), event = list[at];
    putBack.hidden = !isChanged();
    try {
      const result = await engine.check(list, edits, LANE);
      if (result.status === 'skipped') return;
      if (result.status === 'stopped') return showStopped(result.problem ?? '');
      const reading = await engine.explain(event, ruleId, { events: list, edits, ...LANE });
      if (reading.status === 'skipped') return;
      if (reading.status === 'stopped') return showStopped(reading.problem ?? '');
      showAnswer(result, list);
      if (hallFollows) show(result, list, isChanged());
      showReason(result, reading, event);
    } catch {
      showStopped(LOAD_FAILED);
    }
  }

  function writeAnswer({ title, text: sentence }: Words, state: string) {
    bench.dataset.state = state;
    if (answer.textContent === `${title} ${sentence}`) return;   // a screen reader repeats every rewrite
    answer.replaceChildren(make('b', title), ' ', make('span', sentence));
  }

  function showStopped(problem: string) {
    writeAnswer({ title: 'No answer.', text: problem }, 'stopped');
    heading.textContent = 'What went wrong';
    why.textContent = 'Change the text again, or put everything back.';
    notes.replaceChildren();
    marks.replaceChildren();
  }

  function showAnswer(result: CheckResult, list: LogEvent[]) {
    lastResult = result;
    const fired = firedRules(result), caught = isCaught(fired);
    const more = fired.length - 1, names = `“${fired[0]?.title}”${more ? ` and ${more} more ${more === 1 ? 'rule' : 'rules'}` : ''}`;
    const words = caught ? { title: isChanged() ? 'Still caught.' : 'Caught.', text: `By ${names}.` } : slippedWords(fired);
    writeAnswer(words, caught ? 'caught' : 'slipped');

    const heat = (button: Element, finding?: Finding) => {
      if (finding) (button as HTMLElement).dataset.heat = heatOf(finding.severity);
      else delete (button as HTMLElement).dataset.heat;
    };
    [...eventPicker.children].forEach((button, i) => heat(button, result.findings.get(list[i].id)?.[0]));
    for (const button of rulePicker.children) heat(button, fired.find((rule) => rule.ruleId === (button as HTMLElement).dataset.rule));
  }

  function showReason(result: CheckResult, reading: Explanation, event: LogEvent) {
    const firedAtAll = [...result.findings.values()].flat().some((finding) => finding.ruleId === ruleId);
    heading.textContent = reading.fires ? 'Why it fired' : firedAtAll ? 'Why it skipped this event' : 'Why it stayed quiet';
    why.textContent = reading.why;

    const all = new Map([...reading.notes, ...result.notes].map((note) => [`${note.ruleId} ${note.text}`, note]));
    // the reason a rule is off is already the sentence above
    notes.replaceChildren(...[...all.values()].filter((note) => note.text !== reading.why).map((note) =>
      make('li', note.ruleId === ruleId ? note.text : `In “${rules.get(note.ruleId)!.title}”: ${note.text}`)));

    const skip = head ? head.split('\n').length - 1 : 0;
    const trouble = new Set(reading.notes.map(({ line }) => line));
    marks.replaceChildren(...reading.lines.slice(skip).map((mark, i) => {
      const verdict = !mark ? '' : mark.matched ? 'yes' : 'no', isLastWord = mark?.kind === 'condition' || mark?.kind === 'count';
      // a line in trouble keeps its dot, because it can be true all the same: the engine skips what it doesn't know
      return make('i', '', trouble.has(i + skip) ? `trouble ${verdict}` : isLastWord ? `${verdict} last-word` : verdict);
    }));

    for (const label of bench.querySelectorAll<HTMLElement>('.fields label')) {
      const matched = reading.fields.get(label.dataset.field!);
      label.classList.toggle('yes', matched === true);
      label.classList.toggle('no', matched === false);
      label.querySelector('small')!.textContent = matched === undefined ? '' : matched ? 'matches a line' : 'matches no line';
      label.classList.toggle('changed', fieldsOf(event).find(([name]) => name === label.dataset.field)?.[1] !== startValue(label.dataset.field!));
    }
  }

  const startValue = (name: string) => original[at] && fieldsOf(original[at]).find(([field]) => field === name)?.[1];

  /* ---- what can be changed ---- */

  function fillOptions() {
    change.hidden = !suggestion;
    if (!suggestion) return;
    change.querySelector('legend')!.textContent = suggestion.label;
    options.replaceChildren(...suggestion.options.map(({ name }, i) => {
      const button = make('button', name);
      button.type = 'button';
      button.setAttribute('aria-pressed', String(i === option));
      return button;
    }));
    change.querySelector('p')!.textContent = suggestion.options[option].note;
  }

  function fillEvents() {
    const list = events();
    at = Math.min(at, list.length - 1);
    eventPicker.replaceChildren(...list.map((event, i) => {
      const button = make('button', event.tag ?? event.says);
      button.type = 'button';
      button.setAttribute('aria-pressed', String(i === at));
      return button;
    }));
    fillFields();
  }

  function fillFields() {
    const all = fieldsOf(events()[at]), reads = fieldsRead(textOf(ruleId));
    const shown = all.filter(([name]) => reads.has(name) || TELLING.includes(name)).sort(([a], [b]) => Number(reads.has(b)) - Number(reads.has(a)));
    const hidden = all.filter((field) => !shown.includes(field));
    const row = ([name, value]: [string, string]) => {
      const label = make('label'), input = make('input');
      label.dataset.field = name;
      input.value = value;
      input.spellcheck = false;
      input.autocapitalize = 'off';
      input.autocomplete = 'off';
      label.append(make('span', name), make('small'), input);
      return label;
    };
    fields.replaceChildren(...shown.map(row));
    rest.replaceChildren(...hidden.map(row));
    others.hidden = !hidden.length;
    others.querySelector('summary')!.textContent = `The other ${hidden.length} fields of this event`;
  }

  function fillRules() {
    const known = [...new Set([attack!.mainRule, ...firstRules, ruleId])];
    rulePicker.replaceChildren(...known.map((id) => {
      const button = make('button', rules.get(id)!.title);
      button.type = 'button';
      button.dataset.rule = id;
      button.setAttribute('aria-pressed', String(id === ruleId));
      return button;
    }));
    fillText();
  }

  function fillText() {
    const rule = rules.get(ruleId)!, full = textOf(ruleId), start = whole.getAttribute('aria-pressed') === 'true' ? -1 : full.search(DECIDES);
    head = start > 0 ? full.slice(0, start) : '';
    text.value = full.slice(head.length);
    fitText();
    const github = make('a', 'Rule on GitHub');
    github.href = rule.url;
    about.replaceChildren(`${rule.description.replace(/\s[\u2013\u2014]\s/g, ', ')} Severity ${SEVERITY[rule.severity].toLowerCase()}`);
    if (rule.technique) {
      const technique = make('a', `ATT&CK ${rule.technique}`);
      technique.href = `https://attack.mitre.org/techniques/${rule.technique.replace('.', '/')}/`;
      about.append(', ', technique);
    }
    about.append('. ', github);
  }
  const fitText = () => { text.rows = Math.max(8, text.value.trimEnd().split('\n').length + 1); };

  /* ---- hands ---- */

  const pressOnly = (group: HTMLElement, index: number) =>
    [...group.children].forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
  const pressed = (event: Event, group: HTMLElement) => [...group.children].indexOf((event.target as Element).closest('button')!);

  options.addEventListener('click', (event) => {
    const i = pressed(event, options);
    if (i < 0) return;
    option = i;
    pressOnly(options, i);
    change.querySelector('p')!.textContent = suggestion!.options[i].note;
    fillEvents();
    void judge();
  });
  eventPicker.addEventListener('click', (event) => {
    const i = pressed(event, eventPicker);
    if (i < 0) return;
    at = i;
    pressOnly(eventPicker, i);
    fillFields();
    void judge();
  });
  rulePicker.addEventListener('click', (event) => {
    const i = pressed(event, rulePicker);
    if (i < 0) return;
    ruleId = (rulePicker.children[i] as HTMLElement).dataset.rule!;
    pressOnly(rulePicker, i);
    fillText();
    fillFields();
    void judge();
  });
  bench.addEventListener('input', ({ target }) => {
    if (target === text) {
      const full = head + text.value;
      if (full === rules.get(ruleId)!.yaml) edits.delete(ruleId);
      else edits.set(ruleId, full);
      fitText();
    } else if (target instanceof HTMLInputElement) {
      const name = target.closest('label')!.dataset.field!, mine = typed.get(at) ?? new Map<string, string>();
      mine.set(name, target.value);
      const { events: untouched } = suggestion?.options[option] ?? { events: original };
      if (fieldsOf(untouched[at]).find(([field]) => field === name)?.[1] === target.value) mine.delete(name);
      if (mine.size) typed.set(at, mine);
      else typed.delete(at);
    }
    void judge();
  });
  whole.addEventListener('click', () => {
    const show = whole.getAttribute('aria-pressed') !== 'true';
    whole.setAttribute('aria-pressed', String(show));
    fillText();
    void judge();
  });
  putBack.addEventListener('click', () => {
    edits.clear();
    typed.clear();
    option = suggestion?.start ?? 0;
    fillAll();
    void judge();
    heading.focus({ preventScroll: true });   // the button is about to go
  });
  bench.querySelector('.close-bench')!.addEventListener('click', () => {
    close();
    opener.focus();
  });
  opener.addEventListener('click', () => { if (isOpen()) close(); else open(); });

  function fillAll() {
    fillOptions();
    fillRules();
    fillEvents();
  }

  /** The event that tells most about a rule: one it flagged, or else one it was tried on. */
  function eventFor(id: string): number {
    const list = events(), flagged = list.findIndex((event) => lastResult?.findings.get(event.id)?.some((finding) => finding.ruleId === id));
    return flagged >= 0 ? flagged : Math.max(0, list.findIndex((event) => event.tried.includes(rules.get(id)!.n)));
  }

  function close() {
    bench.hidden = true;
    opener.setAttribute('aria-expanded', 'false');
  }

  function open(wanted?: string) {
    if (!attack) return;
    if (wanted) {
      ruleId = wanted;
      at = eventFor(wanted);
    }
    bench.hidden = false;
    opener.setAttribute('aria-expanded', 'true');
    fillAll();
    void judge();
    heading.focus({ preventScroll: true });
    bench.scrollIntoView({ block: 'start', behavior: stage.reduced ? 'auto' : 'smooth' });
  }

  return {
    edits,
    open,
    /** A finished attack takes the place of the one on the bench. Changed rules stay changed. */
    async take(launched: Attack, seen: LogEvent[]) {
      const [started, suggested, result] = await Promise.all([engine.start(), engine.suggestions(launched.id, seen), engine.check(seen, edits)]);
      rules = new Map(started.rules.map((rule) => [rule.id, rule]));
      attack = launched;
      original = seen;
      suggestion = suggested;
      option = suggested.start;
      typed.clear();
      firstRules = firedRules(result).map((finding) => finding.ruleId);
      lastResult = result;
      ruleId = launched.mainRule;
      at = eventFor(ruleId);
      if (isOpen()) { fillAll(); void judge(false); }
    },
    get ready() { return attack !== null; },
  };
}

/** The names of the fields a rule text mentions, so they can be shown first even while the text is broken. */
function fieldsRead(yaml: string): Set<string> {
  const names = [...yaml.matchAll(/^\s*(?:- )?([A-Za-z]\w*)(?:\|[\w|]+)?:/gm)].map(([, name]) => name);
  const counted = [...yaml.matchAll(/^\s*(?:field: |- )(\w+)\s*$/gm)].map(([, name]) => name);
  return new Set([...names, ...counted]);
}
