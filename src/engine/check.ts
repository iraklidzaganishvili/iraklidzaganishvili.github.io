// Runs the engine over a list of events. Every verdict comes from WinStride's code in ../winstride.
import { SEVERITY_RANK, runDetections } from '../winstride/shared/detection/engine';
import type { WinEvent } from '../winstride/modules/security/shared/types';
import { toWinEvent } from './network';
import { LOGS, appliesTo, ruleInfo, withEdits, type Compiled } from './rules';
import type { CheckResult, Edits, Finding, Log, LogEvent, Note } from './types';

export function check(events: LogEvent[], edits: Edits): CheckResult {
  const eventsByLog = splitByLog(events);
  const findings = new Map<number, Finding[]>();
  const add = (eventId: number, finding: Finding) => {
    const known = findings.get(eventId);
    if (!known) findings.set(eventId, [finding]);
    else if (!known.some((other) => other.ruleId === finding.ruleId)) known.push(finding);
  };

  const began = performance.now();
  const rules = withEdits(edits);
  const notes: Note[] = [...rules.notes];

  // The engine as it is. Results of rules the visitor changed are left out here...
  for (const log of LOGS) {
    const winEvents = eventsByLog.get(log)!;
    if (winEvents.length === 0) continue;
    for (const [eventId, detections] of runDetections(winEvents, log).byEventId) {
      for (const { ruleId, ruleName, severity, mitre } of detections) {
        if (!rules.touched.has(ruleId)) add(eventId, { ruleId, title: ruleName, severity, technique: mitre });
      }
    }
  }

  // ...and those rules run from their new text instead.
  for (const id of rules.touched) {
    const rule = rules.compiled.get(id)!;
    try {
      for (const [eventId, finding] of runEdited(id, rule, eventsByLog)) add(eventId, finding);
    } catch {
      // For example a condition nested so deeply that evaluating it overflows the stack.
      notes.push({ ruleId: id, kind: 'off', text: CANT_RUN });
    }
  }
  const ms = performance.now() - began;

  for (const list of findings.values()) list.sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity]);
  return { status: 'done', findings, ms, notes };
}

export const CANT_RUN = "The engine can't run this rule, so the rule is off.";

export function splitByLog(events: LogEvent[]): Map<Log, WinEvent[]> {
  return new Map(LOGS.map((log) => [log, events.filter((event) => event.log === log).map(toWinEvent)]));
}

/** The same steps as runDetections, which only knows the rules it was built with. */
function runEdited(id: string, rule: Compiled, eventsByLog: Map<Log, WinEvent[]>): [number, Finding][] {
  const { title: stockTitle } = ruleInfo(id);
  const found: [number, Finding][] = [];
  // The finding keeps the stock id even if the visitor changed the id in the text.
  const finding = ({ name, severity, mitre }: { name: unknown; severity: Finding['severity']; mitre?: string }): Finding =>
    ({ ruleId: id, title: typeof name === 'string' ? name : stockTitle, severity, technique: mitre });

  for (const single of rule.singles) {
    if (single.severity === 'info') continue;
    const log = single.module as Log;
    for (const event of eventsByLog.get(log)!) {
      if (appliesTo(single, log, event.eventId) && single.match(event)) found.push([event.id, finding(single)]);
    }
  }
  for (const multi of rule.multis) {
    for (const eventId of multi.matchAll(eventsByLog.get(multi.module as Log)!)) found.push([eventId, finding(multi)]);
  }
  return found;
}
