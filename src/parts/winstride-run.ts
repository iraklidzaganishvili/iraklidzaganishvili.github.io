/**
 * Launching an attack. Its events arrive one after another, the engine checks everything seen so far each time, and what
 * it says goes to the stalactites, the list of events and the verdict.
 */
import { atTime, type Attack, type AttackId, type CheckResult, type Edits, type Engine, type Finding, type LogEvent, type RuleInfo } from '../engine/client';
import { stage } from '../stage';
import type { Lights } from './winstride-lights';
import {
  LOAD_FAILED, SEVERITY, caughtWords, changedWords, costWords, firedRules, heatOf, isCaught, quietWords, slippedWords, type Heat, type Words,
} from './winstride-words';

/** From the button to the ceiling, from an event to the answer, and from the light to the sentence, ms. */
const LEAD_IN = 250, THINKING = 260, SINKING_IN = 480;
/** The size of the spark for every further event of an attack. */
const AGAIN = 0.55;
/** How many ordinary events stand there before the first attack. */
const ORDINARY = 10;

interface Links {
  engine: Engine;
  lights: Lights;
  hall: HTMLElement;
  /** Rule texts the visitor changed at the bench. They hold for new attacks too. */
  edits(): Edits;
  /** An attack is over and can be taken apart. */
  done(attack: Attack, events: LogEvent[]): Promise<void>;
  /** The visitor wants to see why: this rule, or the one that matters most. */
  openBench(ruleId?: string): void;
  /** An attack begins. */
  launched(): void;
}

export function createRun({ engine, lights, hall, edits, done, openBench, launched }: Links) {
  const $ = <Kind extends HTMLElement>(selector: string) => hall.querySelector<Kind>(selector)!;
  const buttons = [...hall.querySelectorAll<HTMLButtonElement>('[data-attack]')];
  const does = $('.does'), now = $('.now'), said = $('.said'), fired = $('.fired'), more = $('.more'), log = $('.events'), cost = $('.cost');
  const result = $('.result'), fringe = $('.fringe');
  let rules: RuleInfo[] = [];
  /** What was said about the attack as it was launched. */
  let verdict: Words | null = null;
  /** Goes up with every launch, so an older attack that still waits knows that it is over. */
  let turn = 0;
  let hurry: (() => void) | null = null, rushed = false, running: Promise<void> = Promise.resolve(), busy = false;

  /* ---- what is written ---- */

  function write(place: HTMLElement, { title, text }: Words) {
    const strong = document.createElement('b'), rest = document.createElement('span');
    strong.textContent = title;
    rest.textContent = text;
    place.replaceChildren(strong, ' ', rest);
  }
  /** `said` is read out by a screen reader, `now` is not: one attack is one announcement. */
  function say(words: Words, aloud = false) {
    (aloud ? now : said).replaceChildren();
    write(aloud ? said : now, words);
  }

  function writeEvent(event: LogEvent) {
    const item = document.createElement('li'), time = document.createElement('time'), text = document.createElement('span'), where = document.createElement('small');
    const at = new Date(event.time);
    time.dateTime = at.toISOString();
    time.textContent = at.toTimeString().slice(0, 8);
    text.textContent = event.says;
    where.textContent = `${event.eventId} ${event.host}`;
    where.title = `Windows event ${event.eventId}, written by ${event.host}`;
    item.dataset.id = String(event.id);
    item.append(time, text, where);
    log.append(item);
  }

  /** What stood there goes out slowly in its place, while the new things already come. */
  function fadeAway(element: HTMLElement) {
    if (stage.reduced || !element.textContent) return;
    const ghost = element.cloneNode(true) as HTMLElement;
    ghost.setAttribute('aria-hidden', 'true');
    ghost.classList.add('gone');
    ghost.style.top = `${element.offsetTop}px`;
    result.append(ghost);
    const remove = () => ghost.remove();
    ghost.animate({ opacity: [0.7, 0] }, { duration: 260, easing: 'ease-out', fill: 'forwards' }).finished.then(remove, remove);
  }

  /** Each event is marked by the most severe rule that flags it. A counting rule marks the earlier ones too. */
  function markEvents({ findings }: CheckResult) {
    for (const item of log.querySelectorAll<HTMLElement>('li')) {
      const [worst] = findings.get(Number(item.dataset.id)) ?? [];
      if (worst) item.dataset.heat = heatOf(worst.severity);
      else delete item.dataset.heat;
    }
  }

  function row({ ruleId, title, severity, technique }: Finding): HTMLLIElement {
    const item = document.createElement('li'), button = document.createElement('button'), name = document.createElement('b'), facts = document.createElement('span');
    item.className = 'new';
    item.dataset.rule = ruleId;
    item.dataset.heat = heatOf(severity);
    button.type = 'button';
    name.textContent = title;
    facts.textContent = `${SEVERITY[severity]}${technique ? `, ATT&CK ${technique}` : ''}`;
    button.append(name, ' ', facts);
    item.append(button);
    return item;
  }

  /** Lights the stalactites of these rules and writes their names, the most severe on top. */
  function light(findings: Finding[]) {
    const old = new Map([...fired.children].map((item) => [(item as HTMLElement).dataset.rule!, item as HTMLElement]));
    const before = new Map([...old].map(([id, item]) => [id, item.offsetTop]));
    for (const item of old.values()) item.classList.remove('new');   // or it would fade in again when it is moved
    fired.replaceChildren(...findings.map((finding) => old.get(finding.ruleId) ?? row(finding)));
    if (!stage.reduced) {
      for (const [id, top] of before) {
        const item = old.get(id)!, way = top - item.offsetTop;
        if (item.isConnected && way) item.animate([{ transform: `translateY(${way}px)` }, { transform: 'none' }], { duration: 220, easing: 'ease-out' });
      }
    }
    const number = new Map(rules.map(({ id, n }) => [id, n]));
    lights.lit(new Map(findings.map(({ ruleId, severity }): [number, Heat] => [number.get(ruleId)!, heatOf(severity)])));
    drawLeads();
  }

  /** As high as these names will be, long ones on two lines, so that nothing below moves when they appear. */
  function keepRoom(findings: Finding[]) {
    fired.style.minHeight = '';
    fired.replaceChildren(...findings.map(row));
    const { height } = fired.getBoundingClientRect();
    fired.replaceChildren();
    fired.style.minHeight = `${height}px`;
  }

  /** The lines end at the names, wherever the names are now. */
  function drawLeads() {
    const number = new Map(rules.map(({ id, n }) => [id, n])), hallBox = stage.box(hall);
    lights.lead([...fired.querySelectorAll<HTMLElement>('li')].map((item) => {
      // offsets instead of the visible box: the row may still be sliding into its place
      const x = hallBox.x + result.offsetLeft + fired.offsetLeft, y = hallBox.y + result.offsetTop + item.offsetTop;
      return { n: number.get(item.dataset.rule!)!, heat: item.dataset.heat as Heat, x, y: y + 13 };
    }), hallBox);
  }

  /* ---- the attack ---- */

  const wait = (ms: number) => (stage.reduced || rushed ? Promise.resolve() : new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    hurry = () => { clearTimeout(timer); resolve(); };
  }));

  /** An attack is watched from the tips of the stalactites to the names. If a part of that is outside the window, scroll by just that much. */
  function keepInView() {
    const top = fringe.getBoundingClientRect().top - 8, bottom = more.getBoundingClientRect().bottom + 12;
    const by = bottom > innerHeight ? Math.min(bottom - innerHeight, top) : top < 0 ? Math.max(top, bottom - innerHeight) : 0;
    if (Math.abs(by) > 1) scrollBy({ top: by, behavior: stage.reduced ? 'auto' : 'smooth' });
  }

  function fail() {
    say({ title: 'No engine.', text: LOAD_FAILED }, true);
    result.dataset.state = 'failed';
  }

  async function launch(id: AttackId) {
    const mine = ++turn, over = () => mine !== turn, clicked = performance.now();
    hurry?.();
    rushed = false;
    busy = true;
    launched();
    const button = buttons.find(({ dataset }) => dataset.attack === id)!;
    for (const other of buttons) other.setAttribute('aria-pressed', String(other === button));
    does.textContent = `${button.querySelector('span')!.textContent}.`;
    fadeAway(log);
    fadeAway(cost);
    result.dataset.state = 'running';
    said.replaceChildren();
    lights.hush();
    lights.send(stage.box(button), LEAD_IN, 1);
    say({ title: 'Attack running.', text: `${button.querySelector('b')!.textContent}, on its way.` });
    log.replaceChildren();
    cost.textContent = '';
    light([]);
    keepInView();

    try {
      ({ rules } = await engine.start());
      const attack = await engine.script(id);
      if (over()) return;
      const changed = new Map(edits()), last = attack.events.length - 1;
      // the whole attack is checked once ahead, only to know how many names will need room
      const ahead = await engine.check(attack.events, changed);
      if (over()) return;
      keepRoom(firedRules(ahead));
      log.style.setProperty('--rows', String(attack.events.length));
      keepInView();

      const seen: LogEvent[] = [];
      let caught: Words | null = null;
      await wait(LEAD_IN - (performance.now() - clicked));
      for (const [i, event] of attack.events.entries()) {
        if (over()) return;
        const still = stage.reduced || rushed;
        seen.push(atTime(event, still ? Date.now() - (last - i) * attack.gap : Date.now()));
        writeEvent(seen[i]);
        if (!caught) say({ title: 'Attack running.', text: `Event ${i + 1} of ${last + 1}.` });
        const answer = await engine.check(seen, changed);
        if (over()) return;
        const findings = firedRules(answer), hit = findings.map(({ ruleId }) => rules.find(({ id }) => id === ruleId)!.n);
        if (!rushed) lights.examine([...event.tried, ...hit], i ? AGAIN : 1);
        await wait(THINKING);
        if (over()) return;

        if (answer.status === 'done') {
          markEvents(answer);
          if (!stage.reduced || i === last) light(findings);
          if (!caught && isCaught(findings)) {
            caught = caughtWords(id, seen);
            const words = caught;
            if (still || stage.reduced) say(words, true);
            else setTimeout(() => { if (!over()) { say(words, true); result.dataset.state = 'caught'; } }, SINKING_IN);
          }
        }
        if (i < last) {
          await wait(attack.gap - THINKING - LEAD_IN);
          if (over()) return;
          if (!rushed) lights.send(stage.box(button), LEAD_IN, AGAIN);   // the next event sets out, so it arrives with its line in the list
          await wait(LEAD_IN);
          continue;
        }

        await wait(SINKING_IN + 60);
        if (over()) return;
        if (answer.status === 'stopped') say({ title: 'No verdict.', text: answer.problem ?? '' }, true);
        else if (!caught) say(slippedWords(findings), true);
        verdict = caught ?? slippedWords(findings);
        result.dataset.state = caught ? 'caught' : 'slipped';
        cost.textContent = answer.status === 'done' ? costWords(answer, seen.length) : '';
        if (changed.size) cost.textContent += ` With your ${changed.size === 1 ? 'change to 1 rule' : `changes to ${changed.size} rules`}.`;
        await done(attack, seen);
      }
    } catch {
      if (!over()) fail();
    } finally {
      if (!over()) busy = false;
    }
  }

  /** Pressed while events still arrive: the rest of them come at once, and the bench opens with this attack, not with the one before it. */
  function openAfterwards(ruleId?: string) {
    const mine = turn;
    rushed = true;
    lights.hush();
    hurry?.();
    void running.then(() => { if (mine === turn) openBench(ruleId); });
  }

  for (const button of buttons) button.addEventListener('click', () => { running = launch(button.dataset.attack as AttackId); });
  fired.addEventListener('click', (event) => {
    const item = (event.target as Element).closest<HTMLElement>('li');
    if (item) openAfterwards(item.dataset.rule);
  });
  // on the way down to the button, because the bench listens there and would open or close at once
  result.addEventListener('click', (event) => {
    if (!busy || !(event.target as Element).closest('.open-bench')) return;
    event.stopPropagation();
    openAfterwards();
  }, true);

  return {
    /** The engine is there before the first click: it checks a few ordinary events, and no rule has anything to say. */
    async ready() {
      const events = await engine.normalEvents(ORDINARY), answer = await engine.check(events, edits());
      if (turn || answer.status !== 'done' || answer.findings.size) return;   // the visitor was faster
      say(quietWords(events.length));
      events.forEach(writeEvent);
      cost.textContent = costWords(answer, events.length);
    },
    fail,
    /** The bench changed the attack or a rule: the hall shows the new answer, without reading it out a second time. */
    show(answer: CheckResult, events: LogEvent[], changed: boolean) {
      if (answer.status !== 'done') return;
      const findings = firedRules(answer);
      say(changed || !verdict ? changedWords(findings) : verdict);
      result.dataset.state = isCaught(findings) ? 'caught' : 'slipped';
      light(findings);
      log.replaceChildren();
      events.forEach(writeEvent);
      markEvents(answer);
      cost.textContent = costWords(answer, events.length);
    },
    drawLeads,
    /** Events of an attack are still arriving. */
    get busy() { return busy; },
  };
}
