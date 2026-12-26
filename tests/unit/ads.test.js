import test from 'node:test';
import assert from 'node:assert/strict';
import { AD_SLOTS, applyAdSlots, getAdSlotVisibility, initAdSlots } from '../../js/ui/ads.js';
import { DEFAULT_SETTINGS } from '../../js/data/settings-schema.js';
import { SettingsStore } from '../../js/core/settings.js';
import { MemoryStorage } from '../helpers/memory-storage.js';

test('reserved ad slot IDs are fixed and every slot is hidden by default', () => {
  assert.deepEqual(AD_SLOTS.map((slot) => slot.id), ['ad-slot-top', 'ad-slot-inline', 'ad-slot-footer']);
  assert.deepEqual(getAdSlotVisibility(DEFAULT_SETTINGS), { top: false, inline: false, footer: false });
});

test('ad visibility requires the master switch and the individual slot', () => {
  const settings = {
    ads: { enabled: true, slots: { top: true, inline: false, footer: true } },
  };
  assert.deepEqual(getAdSlotVisibility(settings), { top: true, inline: false, footer: true });
  assert.deepEqual(getAdSlotVisibility({ ads: { enabled: false, slots: { top: true, inline: true, footer: true } } }), { top: false, inline: false, footer: false });
  assert.deepEqual(getAdSlotVisibility({ ads: { enabled: true, slots: { top: true, inline: false, footer: false } } }), { top: true, inline: false, footer: false });
  assert.deepEqual(getAdSlotVisibility({ ads: { enabled: true, slots: { top: false, inline: true, footer: false } } }), { top: false, inline: true, footer: false });
  assert.deepEqual(getAdSlotVisibility(null), { top: false, inline: false, footer: false });
});

test('applyAdSlots toggles hidden, aria-hidden and data state without touching missing slots', () => {
  const elements = new Map();
  for (const slot of AD_SLOTS) {
    elements.set(slot.id, {
      hidden: true,
      attributes: {},
      dataset: {},
      setAttribute(key, value) { this.attributes[key] = value; },
    });
  }
  const doc = { getElementById: (id) => elements.get(id) ?? null };

  applyAdSlots(DEFAULT_SETTINGS, doc);
  for (const slot of AD_SLOTS) {
    const element = elements.get(slot.id);
    assert.equal(element.hidden, true);
    assert.equal(element.attributes['aria-hidden'], 'true');
    assert.equal(element.dataset.adState, 'disabled');
  }

  applyAdSlots({ ads: { enabled: true, slots: { top: true, inline: false, footer: true } } }, doc);
  assert.equal(elements.get('ad-slot-top').hidden, false);
  assert.equal(elements.get('ad-slot-top').attributes['aria-hidden'], 'false');
  assert.equal(elements.get('ad-slot-top').dataset.adState, 'reserved');
  assert.equal(elements.get('ad-slot-inline').hidden, true);
  assert.equal(elements.get('ad-slot-footer').hidden, false);

  assert.doesNotThrow(() => applyAdSlots(DEFAULT_SETTINGS, { getElementById: () => null }));
  assert.doesNotThrow(() => applyAdSlots(DEFAULT_SETTINGS, null));
});

test('initAdSlots reacts to settings changes and cleans up its listener', () => {
  const elements = new Map(AD_SLOTS.map((slot) => [slot.id, {
    hidden: true,
    attributes: {},
    dataset: {},
    setAttribute(key, value) { this.attributes[key] = value; },
  }]));
  const doc = { getElementById: (id) => elements.get(id) ?? null };
  const store = new SettingsStore({ storage: new MemoryStorage() });
  const ads = initAdSlots(store, { document: doc });
  assert.equal(elements.get('ad-slot-top').hidden, true);

  store.update({ ads: { enabled: true } });
  assert.equal(elements.get('ad-slot-top').hidden, false);
  assert.equal(elements.get('ad-slot-inline').hidden, false);
  assert.equal(elements.get('ad-slot-footer').hidden, false);

  store.update({ ads: { slots: { inline: false } } });
  assert.equal(elements.get('ad-slot-inline').hidden, true);
  assert.equal(elements.get('ad-slot-top').hidden, false);

  ads.destroy();
  store.update({ ads: { slots: { inline: true } } });
  assert.equal(elements.get('ad-slot-inline').hidden, true, 'listener should be removed');
});
