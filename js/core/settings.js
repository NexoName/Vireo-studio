import { SETTINGS_KEY } from '../data/constants.js';
import { LocalStore, resolveStorage } from '../data/local-store.js';
import {
  DEFAULT_SETTINGS,
  SETTINGS_VERSION,
  migrateSettings,
  normalizeSettings,
  settingsEqual,
} from '../data/settings-schema.js';

function deepMerge(current, patch) {
  const source = patch !== null && typeof patch === 'object' ? patch : {};
  const ads = source.ads !== null && typeof source.ads === 'object' ? source.ads : {};
  const slots = ads.slots !== null && typeof ads.slots === 'object' ? ads.slots : {};
  return {
    ...current,
    ...source,
    ads: {
      ...current.ads,
      ...ads,
      slots: {
        ...current.ads.slots,
        ...slots,
      },
    },
  };
}

/**
 * Observable settings store.
 * Events: "change" with { settings, previous, persisted }.
 */
export class SettingsStore extends EventTarget {
  constructor({ storage, key = SETTINGS_KEY } = {}) {
    super();
    this.storageAvailable = storage !== undefined ? storage !== null : resolveStorage() !== null;
    const backend = storage !== undefined ? storage : resolveStorage();
    this._store = new LocalStore({
      key,
      version: SETTINGS_VERSION,
      storage: backend,
      migrate: migrateSettings,
      fallbackValue: DEFAULT_SETTINGS,
    });
    this._settings = this._store.read();
  }

  get() {
    return normalizeSettings(this._settings);
  }

  update(patch) {
    const previous = this.get();
    const next = normalizeSettings(deepMerge(previous, patch));
    if (settingsEqual(previous, next)) {
      return { settings: previous, persisted: true, changed: false };
    }
    this._settings = next;
    const persisted = this._store.write(next);
    const result = { settings: normalizeSettings(next), previous, persisted, changed: true };
    this.dispatchEvent(new CustomEvent('change', { detail: result }));
    return result;
  }

  replace(next) {
    return this.update(next);
  }

  reset() {
    return this.update(DEFAULT_SETTINGS);
  }

  clearPersisted() {
    return this._store.clear();
  }
}
