// Runs in a Web Worker: it compiles the rules once, says so, and then answers one call at a time.
// It keeps nothing between calls. Whatever a call needs comes with it, so when the page has to
// stop this worker, a new one can take over at once (see client.ts).
import { stageAttack, suggest } from './attacks';
import { check } from './check';
import { explain } from './explain';
import type { Draft } from './network';
import { start, triedOn } from './rules';
import { normalEvent } from './traffic';
import type { Attack, AttackId, LogEvent, Started } from './types';

/** Milliseconds between two ordinary events. */
const NORMAL_GAP = 700;

const handOut = (drafts: Draft[], firstId: number): LogEvent[] =>
  drafts.map((draft, i) => ({ ...draft, id: firstId + i, tried: triedOn(draft.log, draft.eventId) }));

const calls = {
  script(id: AttackId, firstId: number, startTime: number): Attack {
    const { drafts, ...attack } = stageAttack(id, startTime);
    return { ...attack, events: handOut(drafts, firstId) };
  },
  normalEvents(count: number, firstId: number, turn: number, endTime: number): LogEvent[] {
    const drafts = Array.from({ length: count }, (_, i) => normalEvent(endTime - (count - 1 - i) * NORMAL_GAP, turn + i));
    return handOut(drafts, firstId);
  },
  suggestions: suggest,
  check,
  explain,
};

export type Calls = typeof calls;
export type Request = { [Name in keyof Calls]: { name: Name; args: Parameters<Calls[Name]> } }[keyof Calls];
export type Response = { ready: Started } | { value: unknown } | { error: string };

// The page's types are in force here too, and there `self` is a window.
const page = self as unknown as Pick<Worker, 'onmessage' | 'postMessage'>;

page.onmessage = ({ data }: MessageEvent<Request>) => {
  let response: Response;
  try {
    const call = calls[data.name] as (...args: unknown[]) => unknown;
    response = { value: call(...data.args) };
  } catch (error) {
    response = { error: error instanceof Error ? error.message : String(error) };
  }
  page.postMessage(response);
};
page.postMessage({ ready: start() } satisfies Response);
