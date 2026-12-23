// Lets Node run src/engine/worker.ts unchanged: gives it the `self` a browser would.
import { parentPort } from 'node:worker_threads';

const self = {
  onmessage: null as ((event: { data: unknown }) => void) | null,
  postMessage: (message: unknown) => parentPort!.postMessage(message),
};
Object.defineProperty(globalThis, 'self', { value: self });
parentPort!.on('message', (data) => self.onmessage?.({ data }));

// WinStride's engine reports on itself in the console. That would drown the results of the check.
console.log = console.warn = () => {};
await import('../src/engine/worker');
