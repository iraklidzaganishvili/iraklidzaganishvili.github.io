/** What the hall says, in one place. */
import type { AttackId, CheckResult, Finding, LogEvent, Severity } from '../engine/client';

export const SEVERITY: Record<string, string> = {
  critical: 'Critical', high: 'High', medium: 'Medium', low: 'Low', info: 'For information', informational: 'For information',
};
export const GROUP: Record<string, string> = {
  security: 'Security log', sysmon: 'Sysmon', powershell: 'PowerShell', correlation: 'Across several events',
};

/** How hot a stalactite glows. Critical and high look the same: both mean that somebody has to get up. */
export type Heat = 'hot' | 'warm' | 'pale';
export const heatOf = (severity: string): Heat =>
  severity === 'critical' || severity === 'high' ? 'hot' : severity === 'medium' ? 'warm' : 'pale';

const RANK: Severity[] = ['info', 'low', 'medium', 'high', 'critical'];
export const rank = (severity: Severity) => RANK.indexOf(severity);

export const LOAD_FAILED = "The engine could not be loaded, so the attacks can't run here. The rest of the page doesn't need it.";

/** Before the first attack. */
export const quietWords = (events: number): Words => ({
  title: 'All quiet.', text: `Normal traffic. The engine checked these ${events} events, and no rule fired.`,
});

/** What one event of the attack is called, and the attack in one sentence. */
const STORY: Record<AttackId, { unit: string; text: string; everyEvent?: boolean }> = {
  spray: { unit: 'try', text: 'One computer tried a password on many accounts.' },
  roast: { unit: 'request', text: 'One user asked for tickets that are easy to crack.' },
  dcsync: { unit: 'request', text: "A person's account asked to copy passwords." },
  pth: { unit: 'logon', text: 'A stolen hash was used instead of a password.' },
  encoded: { unit: 'step', text: 'A scrambled command was hiding a download.', everyEvent: true },
};
const ORDINAL = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'];

/** Every rule that fired, once, the most severe first. */
export function firedRules({ findings }: CheckResult): Finding[] {
  const once = new Map([...findings.values()].flat().map((finding) => [finding.ruleId, finding]));
  return [...once.values()].sort((a, b) => rank(b.severity) - rank(a.severity));
}

export const isCaught = (fired: Finding[]) => fired.some(({ severity }) => rank(severity) >= rank('high'));

export interface Words { title: string; text: string }

/** The sentence for the moment the attack is caught. `seen` ends with the event that gave it away. */
export function caughtWords(attack: AttackId, seen: LogEvent[]): Words {
  const last = seen[seen.length - 1], { unit, text, everyEvent } = STORY[attack];
  // an ordinary logon before the attack itself is not a try
  const count = everyEvent ? seen.length : seen.filter(({ eventId }) => eventId === last.eventId).length;
  return { title: `Caught on the ${ORDINAL[count - 1] ?? `${count}th`} ${unit}.`, text };
}

export function slippedWords(fired: Finding[]): Words {
  if (!fired.length) return { title: 'It slipped through.', text: 'None of the 130 rules raised an alarm.' };
  if (fired[0].severity === 'medium') return { title: 'Only a warning.', text: 'Nothing above medium fired, so this could be missed.' };
  return { title: 'It slipped through.', text: 'Only low notices are left, and those are easy to miss.' };
}

/** What the hall says while the bench holds a changed attack or rule. The names of the rules stand right below it. */
export function changedWords(fired: Finding[]): Words {
  if (isCaught(fired)) return { title: 'Still caught.', text: `With your changes, ${fired.length} ${fired.length === 1 ? 'rule fires' : 'rules fire'}.` };
  if (!fired.length) return { title: 'It slipped through.', text: 'With your changes, none of the 130 rules raised an alarm.' };
  return { title: slippedWords(fired).title, text: `With your changes, only ${fired[0].severity === 'medium' ? 'a medium warning is' : 'low notices are'} left.` };
}

/** What the engine did, in numbers of this device. */
export function costWords({ ms }: CheckResult, events: number): string {
  const time = ms < 0.1 ? 'under 0.1 ms' : `${ms.toFixed(1)} ms`;
  return `Checking ${events} ${events === 1 ? 'event' : 'events'} against 130 rules took ${time} on this device.`;
}
