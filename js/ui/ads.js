import { normalizeSettings } from '../data/settings-schema.js';

/**
 * Reserved advertisement containers. Ads are disabled by default, and this build
 * never loads a third-party ad script. When enabled, these containers only reserve
 * clearly labelled space for a provider that a deployment may add later.
 *
 * The Phase 1 brief did not list the exact IDs, so these are the fixed IDs used
 * throughout the app and documentation.
 */
export const AD_SLOTS = Object.freeze([
  { key: 'top', id: 'ad-slot-top', label: 'Top banner' },
  { key: 'inline', id: 'ad-slot-inline', label: 'In-tool panel' },
  { key: 'footer', id: 'ad-slot-footer', label: 'Footer banner' },
]);

export function getAdSlotVisibility(settings) {
  const normalized = normalizeSettings(settings);
  return {
    top: normalized.ads.enabled && normalized.ads.slots.top,
    inline: normalized.ads.enabled && normalized.ads.slots.inline,
    footer: normalized.ads.enabled && normalized.ads.slots.footer,
  };
}

export function applyAdSlots(settings, doc = globalThis.document) {
  if (!doc || typeof doc.getElementById !== 'function') return;
  const visibility = getAdSlotVisibility(settings);
  for (const slot of AD_SLOTS) {
    const element = doc.getElementById(slot.id);
    if (!element) continue;
    const shown = visibility[slot.key] === true;
    element.hidden = !shown;
    element.setAttribute('aria-hidden', shown ? 'false' : 'true');
    element.dataset.adState = shown ? 'reserved' : 'disabled';
  }
}

export function initAdSlots(settingsStore, { document: doc = globalThis.document } = {}) {
  const apply = () => applyAdSlots(settingsStore.get(), doc);
  apply();
  const controller = new AbortController();
  settingsStore.addEventListener('change', apply, { signal: controller.signal });
  return { apply, destroy: () => controller.abort() };
}
