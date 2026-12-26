import { isQuotaError } from './errors.js';

function clonePayload(payload) {
  try {
    if (typeof structuredClone === 'function') return structuredClone(payload);
    return JSON.parse(JSON.stringify(payload));
  } catch {
    return payload;
  }
}

function normalizeError(error) {
  if (error && typeof error === 'object' && (error.name === 'QuotaExceededError' || isQuotaError(error))) {
    return { error, code: 'quota' };
  }
  return { error, code: error?.code === 'quota' ? 'quota' : 'save-failed' };
}

/**
 * One autosave channel for one tool draft.
 * Status values: idle, pending, saving, saved, error.
 */
export class Autosaver {
  constructor(manager, { toolId, debounceMs, onStatus }) {
    this.manager = manager;
    this.toolId = toolId;
    this.debounceMs = Math.max(0, Number(debounceMs) || 0);
    this.onStatus = typeof onStatus === 'function' ? onStatus : () => {};
    this._timer = null;
    this._dirty = false;
    this._pending = null;
    this._inflight = null;
    this._disposed = false;
    this._state = 'idle';
    this._lastError = null;
    this._retryCount = 0;
  }

  get state() {
    return this._state;
  }

  get lastError() {
    return this._lastError;
  }

  get retryCount() {
    return this._retryCount;
  }

  hasUnsavedChanges() {
    return this._dirty || this._inflight !== null;
  }

  _emit(status, extra = {}) {
    this._state = status;
    try {
      this.onStatus({ status, ...extra });
    } catch {
      // A broken status listener must never break saving.
    }
  }

  _clearTimer() {
    if (this._timer !== null) {
      this.manager._clearTimeout(this._timer);
      this._timer = null;
    }
  }

  schedule(payload) {
    if (this._disposed) return;
    this._pending = clonePayload(payload);
    this._dirty = true;
    this._clearTimer();
    this._emit('pending');
    if (this.debounceMs === 0) {
      void this.flush();
      return;
    }
    this._timer = this.manager._setTimeout(() => {
      this._timer = null;
      void this.flush();
    }, this.debounceMs);
  }

  /**
   * Save now. Never rejects; resolves true when everything is on disk.
   */
  async flush() {
    this._clearTimer();
    if (this._inflight) {
      try { await this._inflight; } catch { /* handled by the owner of _inflight */ }
    }
    if (!this._dirty) return this._state !== 'error';

    const payload = this._pending;
    this._dirty = false;
    this._pending = null;
    this._emit('saving');

    const run = (async () => {
      try {
        await this.manager._save(this.toolId, payload);
        return { ok: true };
      } catch (error) {
        return { ok: false, ...normalizeError(error) };
      }
    })();
    this._inflight = run;

    const result = await run;
    this._inflight = null;

    if (!result.ok) {
      this._retryCount += 1;
      this._lastError = result.error;
      if (!this._dirty) {
        this._pending = payload;
        this._dirty = true;
      }
      this._emit('error', { error: result.error, code: result.code });
      return false;
    }

    this._lastError = null;
    this._retryCount = 0;
    if (this._dirty) {
      return this.flush();
    }
    this._emit('saved', { savedAt: this.manager._now() });
    return true;
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    this._clearTimer();
    this.manager._remove(this);
  }
}

/**
 * Coordinates every tool's autosave channel.
 * Update flows call flushAll() before allowing a service worker to activate.
 */
export class AutosaveManager {
  constructor({
    save = async () => {},
    now = () => Date.now(),
    setTimeout: setTimeoutFn = (fn, ms) => globalThis.setTimeout(fn, ms),
    clearTimeout: clearTimeoutFn = (id) => globalThis.clearTimeout(id),
  } = {}) {
    this._save = save;
    this._now = now;
    this._setTimeout = setTimeoutFn;
    this._clearTimeout = clearTimeoutFn;
    this._sessions = new Set();
  }

  create({ toolId, debounceMs = 650, onStatus } = {}) {
    const session = new Autosaver(this, { toolId, debounceMs, onStatus });
    this._sessions.add(session);
    return session;
  }

  _remove(session) {
    this._sessions.delete(session);
  }

  get size() {
    return this._sessions.size;
  }

  hasUnsavedChanges() {
    for (const session of this._sessions) {
      if (session.hasUnsavedChanges()) return true;
    }
    return false;
  }

  async flushAll() {
    const sessions = [...this._sessions];
    const results = await Promise.all(sessions.map((session) => session.flush()));
    const failures = sessions.filter((_, index) => !results[index]).map((session) => session.toolId);
    return { ok: failures.length === 0, failures };
  }
}
