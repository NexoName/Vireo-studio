import { applyChromaComposite, applyDeepFry } from './pixel-ops.js';

function asResult(data, width, height) {
  return { data, width, height };
}

/**
 * Runs pixel operations in a module Worker when the browser provides one.
 * Any worker failure falls back to the same pure functions on the main thread.
 */
export function createPixelClient({
  WorkerCtor = globalThis.Worker,
  workerUrl = new URL('../../workers/pixel-worker.js', import.meta.url),
} = {}) {
  let worker = null;
  let workerUnavailable = typeof WorkerCtor !== 'function';
  let sequence = 0;
  let disposed = false;
  const pending = new Map();

  function failPending(error) {
    for (const entry of pending.values()) entry.reject(error);
    pending.clear();
  }

  function ensureWorker() {
    if (disposed || workerUnavailable) return null;
    if (worker) return worker;
    try {
      worker = new WorkerCtor(workerUrl, { type: 'module', name: 'vireo-pixels' });
      worker.addEventListener('message', (event) => {
        const message = event.data || {};
        const entry = pending.get(message.id);
        if (!entry) return;
        pending.delete(message.id);
        if (message.error) entry.reject(new Error(message.error));
        else entry.resolve(message.buffer);
      });
      worker.addEventListener('error', () => {
        workerUnavailable = true;
        const failed = worker;
        worker = null;
        try { failed?.terminate(); } catch { /* already stopped */ }
        failPending(new Error('Pixel worker stopped.'));
      });
      worker.addEventListener('messageerror', () => {
        failPending(new Error('Pixel worker could not read a frame.'));
      });
      return worker;
    } catch {
      workerUnavailable = true;
      worker = null;
      return null;
    }
  }

  function request(message, transfer) {
    const target = ensureWorker();
    if (!target) return Promise.reject(new Error('Pixel worker unavailable.'));
    return new Promise((resolve, reject) => {
      const id = ++sequence;
      pending.set(id, { resolve, reject });
      try {
        target.postMessage({ ...message, id }, transfer);
      } catch (error) {
        pending.delete(id);
        reject(error);
      }
    });
  }

  function fryBuffer(input, width, height, settings) {
    const copy = new Uint8ClampedArray(input);
    applyDeepFry(copy, width, height, settings);
    return asResult(copy, width, height);
  }

  function chromaBuffer(fg, bg, width, height, settings) {
    const copy = new Uint8ClampedArray(fg);
    const bgCopy = new Uint8ClampedArray(bg);
    applyChromaComposite(copy, bgCopy, width, height, settings);
    return asResult(copy, width, height);
  }

  async function processFry({ data, width, height }, settings = {}) {
    if (!data || disposed) return asResult(new Uint8ClampedArray(data || 0), width, height);
    const firstCopy = new Uint8ClampedArray(data);
    try {
      const buffer = await request(
        { type: 'fry', buffer: firstCopy.buffer, width, height, settings },
        [firstCopy.buffer],
      );
      return asResult(new Uint8ClampedArray(buffer), width, height);
    } catch {
      // The worker failed, was stopped, or is unavailable: use a fresh main-thread copy.
      if (disposed) return asResult(new Uint8ClampedArray(data), width, height);
      return fryBuffer(data, width, height, settings);
    }
  }

  async function processChroma({ data, width, height }, background, settings = {}) {
    if (!data || !background || disposed) return asResult(new Uint8ClampedArray(data || 0), width, height);
    const fgCopy = new Uint8ClampedArray(data);
    const bgCopy = new Uint8ClampedArray(background);
    try {
      const buffer = await request(
        { type: 'chroma', buffer: fgCopy.buffer, bgBuffer: bgCopy.buffer, width, height, settings },
        [fgCopy.buffer, bgCopy.buffer],
      );
      return asResult(new Uint8ClampedArray(buffer), width, height);
    } catch {
      if (disposed) return asResult(new Uint8ClampedArray(data), width, height);
      return chromaBuffer(data, background, width, height, settings);
    }
  }

  return {
    get mode() { return worker ? 'worker' : (workerUnavailable ? 'main' : 'idle'); },
    processFry,
    processChroma,
    terminate() {
      disposed = true;
      failPending(new Error('Pixel client stopped.'));
      if (worker) {
        try { worker.terminate(); } catch { /* already stopped */ }
        worker = null;
      }
    },
  };
}
