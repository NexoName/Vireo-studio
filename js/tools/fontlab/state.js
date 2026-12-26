import { clamp } from '../../utils/canvas.js';
import { FONT_STYLE_IDS, ZALGO_MAX_INTENSITY } from '../../utils/unicode.js';

export const TOOL_ID = 'fontlab';
export const MAX_TEXT_LENGTH = 240;

export const DEFAULT_STATE = Object.freeze({
  text: 'The quick brown fox jumps over the lazy dog.',
  style: 'bold',
  zalgoIntensity: 0,
  credit: false,
});

export const FONT_PRESETS = Object.freeze([
  { id: 'clean', label: 'Clean serif', style: 'bold', zalgoIntensity: 0 },
  { id: 'soft', label: 'Soft aesthetic', style: 'script', zalgoIntensity: 0 },
  { id: 'goth', label: 'Midnight goth', style: 'fraktur', zalgoIntensity: 0.6 },
  { id: 'cursed', label: 'Mildly cursed', style: 'boldItalic', zalgoIntensity: 2 },
  { id: 'abyss', label: 'Abyss', style: 'doubleStruck', zalgoIntensity: 4 },
]);

export function normalizeFontLabState(raw, defaults = DEFAULT_STATE) {
  const base = defaults ?? DEFAULT_STATE;
  const next = {
    text: typeof base.text === 'string' ? base.text.slice(0, MAX_TEXT_LENGTH) : DEFAULT_STATE.text,
    style: FONT_STYLE_IDS.includes(base.style) ? base.style : DEFAULT_STATE.style,
    zalgoIntensity: clamp(Number(base.zalgoIntensity) || 0, 0, ZALGO_MAX_INTENSITY),
    credit: Boolean(base.credit),
  };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return next;
  if (typeof raw.text === 'string') next.text = raw.text.slice(0, MAX_TEXT_LENGTH);
  if (FONT_STYLE_IDS.includes(raw.style)) next.style = raw.style;
  if (raw.zalgoIntensity !== undefined) {
    const value = Number(raw.zalgoIntensity);
    if (Number.isFinite(value)) next.zalgoIntensity = clamp(value, 0, ZALGO_MAX_INTENSITY);
  }
  if (typeof raw.credit === 'boolean') next.credit = raw.credit;
  return next;
}

export function validateFontLabState(state) {
  const normalized = normalizeFontLabState(state);
  const issues = [];
  if (!normalized.text.trim()) issues.push({ field: 'text', message: 'Add some text to transform.' });
  return { ok: issues.length === 0, issues, state: normalized };
}

export function matchingPreset(state) {
  return FONT_PRESETS.find((preset) => preset.style === state.style && Math.abs(preset.zalgoIntensity - state.zalgoIntensity) < 0.01) ?? null;
}
