export const SETTINGS_VERSION = 1;

export const THEMES = Object.freeze(['system', 'dark', 'light']);

export const AD_SLOT_KEYS = Object.freeze(['top', 'inline', 'footer']);

export const DEFAULT_SETTINGS = Object.freeze({
  theme: 'system',
  lowPerformance: false,
  creditTag: false,
  ads: Object.freeze({
    enabled: false,
    slots: Object.freeze({
      top: true,
      inline: true,
      footer: true,
    }),
  }),
});

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function booleanOr(value, fallback) {
  return typeof value === 'boolean' ? value : fallback;
}

/**
 * Convert any candidate settings shape into the current, valid shape.
 * Unknown keys are dropped on purpose.
 */
export function normalizeSettings(input) {
  const source = isRecord(input) ? input : {};
  const adsSource = isRecord(source.ads) ? source.ads : {};
  const slotsSource = isRecord(adsSource.slots) ? adsSource.slots : {};

  return {
    theme: THEMES.includes(source.theme) ? source.theme : DEFAULT_SETTINGS.theme,
    lowPerformance: booleanOr(source.lowPerformance, DEFAULT_SETTINGS.lowPerformance),
    creditTag: booleanOr(source.creditTag, DEFAULT_SETTINGS.creditTag),
    ads: {
      enabled: booleanOr(adsSource.enabled, DEFAULT_SETTINGS.ads.enabled),
      slots: {
        top: booleanOr(slotsSource.top, DEFAULT_SETTINGS.ads.slots.top),
        inline: booleanOr(slotsSource.inline, DEFAULT_SETTINGS.ads.slots.inline),
        footer: booleanOr(slotsSource.footer, DEFAULT_SETTINGS.ads.slots.footer),
      },
    },
  };
}

/**
 * Migrate an arbitrary localStorage value to the current settings envelope value.
 * Returns { value, changed, unsupported }.
 */
export function migrateSettings(raw) {
  if (raw === null || raw === undefined) {
    return { value: normalizeSettings(null), changed: false, unsupported: false };
  }
  if (!isRecord(raw)) {
    return { value: normalizeSettings(null), changed: true, unsupported: false };
  }

  const hasEnvelope = typeof raw.version === 'number' && isRecord(raw.data);
  if (hasEnvelope && raw.version > SETTINGS_VERSION) {
    // A newer version of the app wrote this. Keep it safe and do not overwrite it.
    return { value: normalizeSettings(null), changed: false, unsupported: true };
  }

  const candidate = hasEnvelope ? raw.data : raw;
  const value = normalizeSettings(candidate);
  const changed = !hasEnvelope || raw.version !== SETTINGS_VERSION
    || JSON.stringify(candidate) !== JSON.stringify(value);

  return { value, changed, unsupported: false };
}

export function settingsEqual(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}
