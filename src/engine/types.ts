// Everything that crosses between the page and the worker. Plain data only, so it can be copied.
import type { Severity } from '../winstride/shared/detection/rules';

export type { Severity };

/** The three Windows logs the rules read. */
export type Log = 'security' | 'sysmon' | 'powershell';
/** Rules that count or connect several events are a group of their own. */
export type RuleGroup = Log | 'correlation';

export interface RuleInfo {
  /** Position in the drawing, 0 to 129. The same position as in src/data/rules.json. */
  n: number;
  id: string;
  title: string;
  severity: Severity;
  group: RuleGroup;
  /** ATT&CK technique, for example T1110.003. */
  technique?: string;
  description: string;
  /** File name, and where it is on GitHub at the commit this site uses. */
  file: string;
  url: string;
  yaml: string;
}

export type HostId = 'WS-01' | 'WS-02' | 'WS-03' | 'LAPTOP' | 'DC01' | 'DC02' | 'FS01' | 'SQL01' | 'NET';

/** One Windows event of the simulated network. */
export interface LogEvent {
  id: number;
  /** Milliseconds, like Date.now(). Change it with atTime(). */
  time: number;
  log: Log;
  eventId: number;
  /** The machine that wrote the event. */
  host: HostId;
  /** The data fields in their Windows order. Change one with withField(). */
  fields: [name: string, value: string][];
  /** What happened, in plain words. */
  says: string;
  /** A shorter name for the same event, for a list of a few. Only attack events have one. */
  tag?: string;
  /** For a drawing of the network: where it came from, if anywhere, and where it went. */
  from?: HostId;
  to: HostId;
  /** Positions (RuleInfo.n) of the rules the engine tries on this event. */
  tried: number[];
}

export type AttackId = 'spray' | 'roast' | 'dcsync' | 'pth' | 'encoded';

export interface Attack {
  id: AttackId;
  name: string;
  does: string;
  /** Milliseconds between two events that feel right on screen. */
  gap: number;
  /** Id of the rule that is meant to catch it. */
  mainRule: string;
  events: LogEvent[];
}

/** One thing to change about an attack, with the attack's events for every position. */
export interface Suggestion {
  label: string;
  /** Index of the option the attack starts with. */
  start: number;
  options: { name: string; note: string; events: LogEvent[] }[];
}

/** Rule id to the text the visitor changed it to. */
export type Edits = ReadonlyMap<string, string>;

/** Something to tell the visitor about a rule: one they changed, or one that has a fault of its own. */
export interface Note {
  ruleId: string;
  /** "off": the rule does not run. "warning": it runs, but part of it can never work. */
  kind: 'off' | 'warning';
  text: string;
  /** Line of the rule text, counted from 0, when the note is about one line. */
  line?: number;
}

export interface Finding {
  ruleId: string;
  title: string;
  severity: Severity;
  technique?: string;
}

/**
 * "done": the normal case.
 * "stopped": it ran out of time or the engine broke down. `problem` says so, and there is no verdict.
 * "skipped": a newer call in the same lane took its place (see CallOptions). Ignore the result.
 */
export type Status = 'done' | 'stopped' | 'skipped';

export interface CheckResult {
  status: Status;
  /** Event id to the rules that flagged it, most severe first. Events nobody flagged are absent. */
  findings: Map<number, Finding[]>;
  /** Time the engine needed, in milliseconds, measured in the worker. */
  ms: number;
  /** Remarks about edited rules. */
  notes: Note[];
  /** Set when status is "stopped". */
  problem?: string;
}

export interface LineMark {
  /**
   * test: a field or one of its values. selection: a named block. condition: the final word.
   * rule: another rule this one builds on. count: the number a counting rule needs.
   */
  kind: 'test' | 'selection' | 'condition' | 'rule' | 'count';
  matched: boolean;
  field?: string;
}

export interface Explanation {
  status: Status;
  /** Does the rule raise an alarm for this event? */
  fires: boolean;
  why: string;
  /** One entry per line of the rule text. null for lines that decide nothing. */
  lines: (LineMark | null)[];
  /** The event's fields this rule reads, and whether a line about that field matched. */
  fields: Map<string, boolean>;
  notes: Note[];
  problem?: string;
}

export interface Provenance {
  repository: string;
  commit: string;
  codeFiles: number;
  ruleFiles: number;
}

export interface Started {
  /** All 130 rules in the order of the drawing. */
  rules: RuleInfo[];
  compileMs: number;
  provenance: Provenance;
}
