// The few things verify.ts needs from Node, so that type checking works without @types/node.
declare module 'node:worker_threads' {
  export class Worker {
    constructor(file: URL);
    postMessage(message: unknown): void;
    terminate(): Promise<number>;
    on(event: 'message' | 'error', listener: (value: unknown) => void): this;
  }
  export const parentPort: {
    postMessage(message: unknown): void;
    on(event: 'message', listener: (value: unknown) => void): void;
  } | null;
}

declare const process: { exitCode: number | undefined; argv: string[] };
