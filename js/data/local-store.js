/**
 * A small versioned JSON store for localStorage.
 * It never throws: a blocked or full storage backend leaves data in memory.
 */
export class LocalStore {
  constructor({ key, version, storage = null, migrate, fallbackValue }) {
    this.key = key;
    this.version = version;
    this.storage = storage;
    this.migrate = migrate;
    this.fallbackValue = fallbackValue;
    this.lastError = null;
  }

  _safeSet(value) {
    if (!this.storage) {
      this.lastError = new Error('Storage is not available.');
      return false;
    }
    try {
      this.storage.setItem(this.key, JSON.stringify({ version: this.version, data: value }));
      this.lastError = null;
      return true;
    } catch (error) {
      this.lastError = error;
      return false;
    }
  }

  read() {
    let rawText = null;
    try {
      rawText = this.storage ? this.storage.getItem(this.key) : null;
    } catch (error) {
      this.lastError = error;
      return this.migrate(null).value;
    }

    if (rawText === null || rawText === undefined) {
      const initial = this.migrate(null);
      this._safeSet(initial.value);
      return initial.value;
    }

    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch (error) {
      this.lastError = error;
      const initial = this.migrate(null);
      this._safeSet(initial.value);
      return initial.value;
    }

    const result = this.migrate(parsed);
    if (result.unsupported) return result.value;
    if (result.changed) this._safeSet(result.value);
    return result.value;
  }

  write(value) {
    return this._safeSet(value);
  }

  clear() {
    if (!this.storage) return true;
    try {
      this.storage.removeItem(this.key);
      this.lastError = null;
      return true;
    } catch (error) {
      this.lastError = error;
      return false;
    }
  }
}

export function resolveStorage(kind = 'localStorage', scope = globalThis) {
  try {
    const storage = scope[kind];
    if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function') {
      return null;
    }
    const probe = '__vireo_probe__';
    storage.setItem(probe, '1');
    storage.removeItem(probe);
    return storage;
  } catch {
    return null;
  }
}
