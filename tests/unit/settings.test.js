import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SETTINGS,
  SETTINGS_VERSION,
  migrateSettings,
  normalizeSettings,
} from '../../js/data/settings-schema.js';
import { LocalStore } from '../../js/data/local-store.js';
import { SettingsStore } from '../../js/core/settings.js';
import { SETTINGS_KEY } from '../../js/data/constants.js';
import { MemoryStorage, QuotaStorage, BlockedStorage, quotaError } from '../helpers/memory-storage.js';

test('default settings are safe: system theme, ads disabled, credit off', () => {
  assert.equal(DEFAULT_SETTINGS.theme, 'system');
  assert.equal(DEFAULT_SETTINGS.lowPerformance, false);
  assert.equal(DEFAULT_SETTINGS.creditTag, false);
  assert.equal(DEFAULT_SETTINGS.ads.enabled, false);
  assert.deepEqual({ ...DEFAULT_SETTINGS.ads.slots }, { top: true, inline: true, footer: true });
});

test('normalizeSettings drops unknown keys and rejects invalid values', () => {
  const normalized = normalizeSettings({
    theme: 'neon',
    lowPerformance: 'yes',
    creditTag: 0,
    ads: { enabled: 'true', slots: { top: false, inline: 'no' }, extra: true },
    injected: '<script>',
  });
  assert.deepEqual(normalized, {
    theme: 'system',
    lowPerformance: false,
    creditTag: false,
    ads: { enabled: false, slots: { top: false, inline: true, footer: true } },
  });
  assert.equal('injected' in normalized, false);
});

test('migrateSettings upgrades a legacy v0 object and fills new ad settings', () => {
  const result = migrateSettings({ theme: 'light', lowPerformance: true, creditTag: false });
  assert.equal(result.changed, true);
  assert.equal(result.unsupported, false);
  assert.equal(result.value.theme, 'light');
  assert.equal(result.value.lowPerformance, true);
  assert.equal(result.value.creditTag, false);
  assert.deepEqual(result.value.ads, { enabled: false, slots: { top: true, inline: true, footer: true } });
});

test('migrateSettings accepts the current envelope without marking it changed', () => {
  const envelope = { version: SETTINGS_VERSION, data: { theme: 'dark', lowPerformance: false, creditTag: true, ads: { enabled: true, slots: { top: true, inline: false, footer: false } } } };
  const result = migrateSettings(envelope);
  assert.equal(result.changed, false);
  assert.equal(result.unsupported, false);
  assert.deepEqual(result.value, envelope.data);
});

test('migrateSettings never overwrites settings from a newer app version', () => {
  const result = migrateSettings({ version: 99, data: { theme: 'light' } });
  assert.equal(result.unsupported, true);
  assert.equal(result.changed, false);
  assert.deepEqual(result.value, DEFAULT_SETTINGS);
});

test('LocalStore writes versioned envelopes, migrates legacy values and survives corrupt JSON', () => {
  const storage = new MemoryStorage();
  const store = new LocalStore({ key: SETTINGS_KEY, version: SETTINGS_VERSION, storage, migrate: migrateSettings });

  assert.deepEqual(store.read(), DEFAULT_SETTINGS);
  const envelope = JSON.parse(storage.getItem(SETTINGS_KEY));
  assert.equal(envelope.version, 1);
  assert.equal(envelope.data.theme, 'system');

  storage.setItem(SETTINGS_KEY, JSON.stringify({ theme: 'dark', creditTag: false }));
  const migrated = store.read();
  assert.equal(migrated.theme, 'dark');
  assert.equal(migrated.creditTag, false);
  assert.equal(JSON.parse(storage.getItem(SETTINGS_KEY)).version, 1);

  storage.setItem(SETTINGS_KEY, '{broken json');
  assert.deepEqual(store.read(), DEFAULT_SETTINGS);
  assert.equal(JSON.parse(storage.getItem(SETTINGS_KEY)).version, 1);

  storage.setItem(SETTINGS_KEY, JSON.stringify({ version: 5, data: { theme: 'light' } }));
  assert.deepEqual(store.read(), DEFAULT_SETTINGS);
  assert.deepEqual(JSON.parse(storage.getItem(SETTINGS_KEY)), { version: 5, data: { theme: 'light' } });
});

test('LocalStore does not throw when storage is full blocked or missing', () => {
  const quotaStore = new LocalStore({ key: 'k', version: 1, storage: new QuotaStorage(), migrate: migrateSettings });
  assert.deepEqual(quotaStore.read(), DEFAULT_SETTINGS);
  assert.equal(quotaStore.write(DEFAULT_SETTINGS), false);
  assert.ok(quotaStore.lastError);

  const blockedStore = new LocalStore({ key: 'k', version: 1, storage: new BlockedStorage(), migrate: migrateSettings });
  assert.deepEqual(blockedStore.read(), DEFAULT_SETTINGS);
  assert.equal(blockedStore.write(DEFAULT_SETTINGS), false);

  const missingStore = new LocalStore({ key: 'k', version: 1, storage: null, migrate: migrateSettings });
  assert.deepEqual(missingStore.read(), DEFAULT_SETTINGS);
  assert.equal(missingStore.write(DEFAULT_SETTINGS), false);
});

test('SettingsStore persists, emits change events and merges nested ad updates', () => {
  const storage = new MemoryStorage();
  const store = new SettingsStore({ storage });
  const events = [];
  store.addEventListener('change', (event) => events.push(event.detail));

  const first = store.update({ theme: 'dark' });
  assert.equal(first.persisted, true);
  assert.equal(first.changed, true);
  assert.equal(store.get().theme, 'dark');
  assert.equal(events.length, 1);
  assert.equal(JSON.parse(storage.getItem(SETTINGS_KEY)).data.theme, 'dark');

  const second = store.update({ ads: { slots: { inline: false } } });
  assert.equal(second.persisted, true);
  assert.deepEqual(store.get().ads, { enabled: false, slots: { top: true, inline: false, footer: true } });

  store.update({ ads: { enabled: true } });
  assert.deepEqual(store.get().ads, { enabled: true, slots: { top: true, inline: false, footer: true } });

  const unchanged = store.update({ theme: 'dark' });
  assert.equal(unchanged.changed, false);
  assert.equal(events.length, 3);

  const reloaded = new SettingsStore({ storage });
  assert.deepEqual(reloaded.get(), store.get());
});

test('SettingsStore keeps working in memory when storage rejects writes and can clear persisted data', () => {
  const quotaStore = new SettingsStore({ storage: new QuotaStorage() });
  const result = quotaStore.update({ lowPerformance: true });
  assert.equal(result.persisted, false);
  assert.equal(result.settings.lowPerformance, true);
  assert.equal(quotaStore.get().lowPerformance, true);

  const storage = new MemoryStorage();
  const store = new SettingsStore({ storage });
  store.update({ theme: 'light', ads: { enabled: true } });
  assert.equal(store.reset().persisted, true);
  assert.deepEqual(store.get(), DEFAULT_SETTINGS);
  assert.equal(store.clearPersisted(), true);
  assert.equal(storage.getItem(SETTINGS_KEY), null);
});

test('quotaError helper really produces a QuotaExceededError', () => {
  assert.equal(quotaError().name, 'QuotaExceededError');
});
