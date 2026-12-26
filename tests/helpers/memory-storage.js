export class MemoryStorage {
  constructor(initial = {}) {
    this.map = new Map(Object.entries(initial));
  }

  get length() { return this.map.size; }
  key(index) { return [...this.map.keys()][index] ?? null; }
  getItem(key) { return this.map.has(key) ? this.map.get(key) : null; }
  setItem(key, value) { this.map.set(key, String(value)); }
  removeItem(key) { this.map.delete(key); }
  clear() { this.map.clear(); }
}

export class QuotaStorage {
  constructor() { this.map = new Map(); }

  getItem(key) { return this.map.get(key) ?? null; }
  setItem() { throw quotaError(); }
  removeItem() { /* no-op */ }
}

export class BlockedStorage {
  getItem() { throw new Error('SecurityError'); }
  setItem() { throw new Error('SecurityError'); }
  removeItem() { throw new Error('SecurityError'); }
}

export function quotaError() {
  if (typeof DOMException === 'function') return new DOMException('Quota exceeded', 'QuotaExceededError');
  const error = new Error('Quota exceeded');
  error.name = 'QuotaExceededError';
  return error;
}

export class FakeClock {
  constructor() {
    this.nextId = 1;
    this.timers = new Map();
    this.setTimeout = (fn, ms) => {
      const id = this.nextId++;
      this.timers.set(id, { fn, ms });
      return id;
    };
    this.clearTimeout = (id) => {
      this.timers.delete(id);
    };
  }

  get size() { return this.timers.size; }

  runNext() {
    const entry = this.timers.entries().next();
    if (entry.done) return false;
    const [id, timer] = entry.value;
    this.timers.delete(id);
    timer.fn();
    return true;
  }

  runAll() {
    while (this.size > 0) this.runNext();
  }
}

export function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

export async function flushMicrotasks(times = 4) {
  for (let index = 0; index < times; index += 1) await Promise.resolve();
}
