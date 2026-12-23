// WinStride's detection engine, as the page sees it. The engine itself runs in a Web Worker.
//
//   import { atTime, createEngine, withField } from './engine/client';
//   const engine = createEngine();                          // costs nothing, loads nothing
//   const { rules, compileMs } = await engine.start();      // starts the worker; rules[n] is stalactite n
//   const attack = await engine.script('spray');            // the events of an attack, in order
//   const seen = attack.events.map((event) => atTime(event, Date.now()));
//   const result = await engine.check(seen);                // which rules flag which event
//   for (const [eventId, findings] of result.findings) console.log(eventId, findings[0].title);
//   const edits = new Map([[attack.mainRule, 'title: my own rule text']]);
//   const again = await engine.check(seen, edits, { lane: 'bench' });
//   if (again.status === 'done') console.log(await engine.explain(seen[0], attack.mainRule, { events: seen, edits }));
//
// What to rely on:
// - Nothing a visitor types makes a call fail or hang. Trouble with a rule comes back in `notes`. A check
//   that takes longer than a second comes back with status "stopped" and a `problem` text: the worker is
//   ended, a new one starts, and calls made in the meantime wait for it.
// - A promise only rejects when the engine can't be loaded (EngineError) or for a mistake in our own
//   code, such as an unknown rule id. After a failed load the next call tries again.
// - Calls run one after the other, in order. While someone types, give check() and explain() a lane:
//   a newer call replaces one that still waits in the same lane, and the old one returns "skipped".
// - The worker keeps no state. Events and edits go along with every call.
import type { Attack, AttackId, CheckResult, Edits, Explanation, LogEvent, Started, Suggestion } from './types';
import type { Calls, Request, Response } from './worker';

export { atTime, fieldsOf, withField } from './event';
export type * from './types';

export interface CallOptions {
  /** Calls with the same lane replace each other while they wait. */
  lane?: string;
}

export interface Engine {
  /** Loads the engine and compiles the rules. Every other call does this too if needed. */
  start(): Promise<Started>;
  /** The events of one attack, with plain descriptions. New ids each time. */
  script(attack: AttackId): Promise<Attack>;
  /** Ordinary traffic that no rule reacts to. The last event happens now. */
  normalEvents(count?: number): Promise<LogEvent[]>;
  /** What to change about an attack to see the verdict change. Pass the attack's events as they are now. */
  suggestions(attack: AttackId, events: LogEvent[]): Promise<Suggestion>;
  /** Runs all rules over the events. `edits` holds the rule texts the visitor changed. */
  check(events: LogEvent[], edits?: Edits, options?: CallOptions): Promise<CheckResult>;
  /** Which parts of a rule match an event. Rules that count need the other events too. */
  explain(event: LogEvent, ruleId: string, options?: CallOptions & { events?: LogEvent[]; edits?: Edits }): Promise<Explanation>;
  /** Ends the worker. The next call starts a new one. */
  close(): void;
}

export class EngineError extends Error {
  override name = 'EngineError';
}

/** The parts of a Web Worker used here, so that a test can bring its own. */
export type WorkerLike = Pick<Worker, 'postMessage' | 'terminate' | 'onmessage' | 'onerror' | 'onmessageerror'>;

export interface EngineSettings {
  /** How long one call may take, in milliseconds. */
  limit?: number;
  spawn?: () => WorkerLike;
}

const DEFAULT_LIMIT = 1000;
/** Extra time for an answer that is already here but waits behind other work of the page. */
const GRACE = 60;
/** Every call that makes events gets its own block of ids, so ids stay unique when a worker is replaced. */
const ID_BLOCK = 100_000;

const spawnWorker = () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'winstride' });

interface Waiter<Value> {
  resolve: (value: Value) => void;
  reject: (error: Error) => void;
}

interface Call extends Waiter<unknown> {
  request: Request;
  lane?: string;
  /** What to answer when the call can't be finished. Without this the promise rejects. */
  giveUp?: (status: 'stopped' | 'skipped', problem?: string) => unknown;
}

export function createEngine({ limit = DEFAULT_LIMIT, spawn = spawnWorker }: EngineSettings = {}): Engine {
  let worker: WorkerLike | null = null;
  /** Set once the worker has compiled the rules and takes calls. */
  let ready = false;
  let started: Started | null = null;
  let starting: Waiter<Started>[] = [];
  let queue: Call[] = [];
  let current: Call | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let nextId = 1;
  let normalTurn = 0;

  /* ---- the worker's life ---- */

  function boot() {
    try {
      worker = spawn();
    } catch {
      loadFailed();
      return;
    }
    worker.onmessage = ({ data }: MessageEvent<Response>) => receive(data);
    const brokeDown = () => (ready ? replaceWorker('The engine broke down on this one and was started again.') : loadFailed());
    worker.onerror = brokeDown;
    worker.onmessageerror = brokeDown;
  }

  function end() {
    clearTimeout(timer);
    if (worker) {
      // A message of the old worker may still be on its way. Nobody listens to it any more.
      worker.onmessage = worker.onerror = worker.onmessageerror = null;
      worker.terminate();
    }
    worker = null;
    ready = false;
  }

  function loadFailed() {
    end();
    rejectAll(new EngineError('The engine could not be loaded.'));
  }

  function rejectAll(error: Error) {
    const waiting = [...starting, ...(current ? [current] : []), ...queue];
    starting = [];
    queue = [];
    current = null;
    for (const { reject } of waiting) reject(error);
  }

  /** The way out of a runaway pattern: a busy worker can't be interrupted, only ended. */
  function replaceWorker(problem: string) {
    const failed = current;
    current = null;
    end();
    boot();
    if (failed?.giveUp) failed.resolve(failed.giveUp('stopped', problem));
    else failed?.reject(new EngineError(problem));
  }

  /* ---- calls ---- */

  function receive(response: Response) {
    if ('ready' in response) {
      ready = true;
      started ??= response.ready;
      for (const { resolve } of starting) resolve(started);
      starting = [];
    } else if (current) {
      clearTimeout(timer);
      const { resolve, reject } = current;
      current = null;
      if ('error' in response) reject(new Error(response.error));
      else resolve(response.value);
    }
    next();
  }

  function next() {
    if (current || queue.length === 0) return;
    if (!worker) boot();
    if (!ready) return;
    current = queue.shift()!;
    try {
      worker!.postMessage(current.request);
    } catch (error) {
      // Something in the arguments can't be copied to the worker.
      const { reject } = current;
      current = null;
      reject(error as Error);
      next();
      return;
    }
    const { request } = current;
    timer = setTimeout(() => {
      timer = setTimeout(() => replaceWorker(tooSlow(request)), GRACE);
    }, limit);
  }

  function ask<Name extends keyof Calls>(
    name: Name,
    args: Parameters<Calls[Name]>,
    extra: Pick<Call, 'lane' | 'giveUp'> = {},
  ): Promise<ReturnType<Calls[Name]>> {
    return new Promise((resolve, reject) => {
      const replaced = extra.lane === undefined ? [] : queue.filter((call) => call.lane === extra.lane);
      queue = queue.filter((call) => !replaced.includes(call));
      queue.push({ request: { name, args } as Request, resolve: resolve as Call['resolve'], reject, ...extra });
      for (const call of replaced) call.resolve(call.giveUp?.('skipped'));
      next();
    });
  }

  const reserveIds = () => {
    const first = nextId;
    nextId += ID_BLOCK;
    return first;
  };

  return {
    start() {
      if (started && ready) return Promise.resolve(started);
      return new Promise((resolve, reject) => {
        starting.push({ resolve, reject });
        if (!worker) boot();
      });
    },
    script: (attack) => ask('script', [attack, reserveIds(), Date.now()]),
    normalEvents(count = 1) {
      const turn = normalTurn;
      normalTurn += count;
      return ask('normalEvents', [count, reserveIds(), turn, Date.now()]);
    },
    suggestions: (attack, events) => ask('suggestions', [attack, events]),
    check: (events, edits = new Map(), { lane } = {}) =>
      ask('check', [events, edits], {
        lane: lane && `check ${lane}`,
        giveUp: (status, problem) => ({ status, findings: new Map(), ms: 0, notes: [], problem }) satisfies CheckResult,
      }),
    explain: (event, ruleId, { events = [event], edits = new Map(), lane } = {}) =>
      ask('explain', [event, ruleId, events, edits], {
        lane: lane && `explain ${lane}`,
        giveUp: (status, problem) =>
          ({ status, fires: false, why: problem ?? '', lines: [], fields: new Map(), notes: [], problem }) satisfies Explanation,
      }),
    close() {
      end();
      rejectAll(new EngineError('The engine was closed.'));
    },
  };
}

function tooSlow({ name, args }: Request): string {
  const edits = name === 'check' ? args[1] : name === 'explain' ? args[3] : new Map<string, string>();
  const hasPattern = [...edits.values()].some((text) => /\|re\b/.test(text));
  return `That ${hasPattern ? 'pattern' : 'check'} took too long, so the engine was stopped and started again.`;
}
