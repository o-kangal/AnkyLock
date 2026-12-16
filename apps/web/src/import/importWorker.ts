import { decodeText, type ReadOutcome } from './decodeText.js';

// The shared tsconfig types `self` as Window; inside a worker it is the worker's global scope.
const scope = self as unknown as {
  addEventListener(type: 'message', listener: (event: MessageEvent<{ readonly id: number; readonly file: File }>) => void): void;
  postMessage(message: { readonly id: number; readonly outcome: ReadOutcome }): void;
};

async function read(file: File): Promise<ReadOutcome> {
  try {
    return decodeText(new Uint8Array(await file.arrayBuffer()));
  } catch {
    return { ok: false, reason: 'unreadable' };
  }
}

/** Import worker: reads and decodes one file the user chose per request. It sends nothing anywhere. */
scope.addEventListener('message', (event) => {
  const { id, file } = event.data;
  void read(file).then((outcome) => scope.postMessage({ id, outcome }));
});
