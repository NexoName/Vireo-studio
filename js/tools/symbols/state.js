import { clamp } from '../../utils/canvas.js';
import { INVISIBLE_CHARACTERS } from '../../utils/unicode.js';

export const TOOL_ID = 'symbols';
export const MAX_BIO_TEXT = 200;
export const MAX_INVISIBLE_COUNT = 80;

export const DEFAULT_STATE = Object.freeze({
  mode: 'invisible',
  invisibleId: 'zwsp',
  invisibleCount: 1,
  bioText: 'designer · maker · daydreamer\nbased online · open to good ideas',
  bioStyle: 'aesthetic',
  credit: false,
});

export const MODES = Object.freeze([
  { id: 'invisible', label: 'Invisible character' },
  { id: 'bio', label: 'Bio formatter' },
  { id: 'vault', label: 'Symbol vault' },
]);

export const BIO_STYLES = Object.freeze([
  { id: 'aesthetic', label: 'Soft aesthetic' },
  { id: 'lines', label: 'Clean lines' },
  { id: 'decorated', label: 'Decorated' },
  { id: 'framed', label: 'Framed' },
  { id: 'smallCaps', label: 'Small caps' },
  { id: 'spaced', label: 'Wide spacing' },
]);

export const SYMBOL_GROUPS = Object.freeze([
  {
    id: 'hearts',
    label: 'Hearts',
    items: ['♡', '❤', '♥', '❥', '💕', '💗', '💖', '💘', '💝', '💞', '💓', '🫶'],
  },
  {
    id: 'stars',
    label: 'Stars and sparkles',
    items: ['✦', '✧', '⭐', '🌟', '✨', '⋆', '˚', '｡', '✩', '✫', '✬', '✭', '✮', '✯', '☽', '☾'],
  },
  {
    id: 'arrows',
    label: 'Arrows',
    items: ['→', '←', '↑', '↓', '↔', '⇒', '⇐', '➜', '➤', '›', '»', '«', '↗', '↘', '↳', '⇢'],
  },
  {
    id: 'dividers',
    label: 'Dividers',
    items: ['—', '–', '·', '•', '⋆', '⋆｡°✩', '✧･ﾟ: *✧', '─────', '┈┈┈┈', '═══', '▰▱▰', '⌁⌁⌁', '◦◦◦', '༄', '⊹', '˗ˏˋ'],
  },
  {
    id: 'brackets',
    label: 'Brackets and accents',
    items: ['「', '」', '『', '』', '【', '】', '⌜', '⌟', '⌞', '⌝', '⟦', '⟧', '『', '』', '⁽', '⁾', '₍', '₎', '˗ˏˋ', 'ˎˊ˗'],
  },
  {
    id: 'flowers',
    label: 'Flowers and nature',
    items: ['❀', '✿', '❁', '✾', '✽', '❃', '❋', '☘', '🍀', '🌿', '🍃', '🌷', '🌸', '🌼', '🌻', '🌙', '☀', '☁'],
  },
  {
    id: 'faces',
    label: 'Faces and moods',
    items: ['☺', '☹', '☻', 'ᵕ̈', '˶ᵔ ᵕ ᵔ˶', '(˶ᵔ ᵕ ᵔ˶)', '( • ᴗ • )', '(￣▽￣)', 'ಥ_ಥ', 'ʕ•ᴥ•ʔ', '(˃̣︿˂̣)', '٩(◕‿◕)۶', '(ノ◕ヮ◕)ノ', 'ᕕ( ᐛ )ᕗ'],
  },
  {
    id: 'currency',
    label: 'Currency and marks',
    items: ['€', '£', '¥', '¢', '₿', '©', '®', '™', '§', '¶', '†', '‡', '°', '№', '℠', '✓', '✗', '★', '☆'],
  },
]);

export function normalizeSymbolsState(raw, defaults = DEFAULT_STATE) {
  const base = defaults ?? DEFAULT_STATE;
  const invisibleIds = INVISIBLE_CHARACTERS.map((entry) => entry.id);
  const next = {
    mode: MODES.some((mode) => mode.id === base.mode) ? base.mode : DEFAULT_STATE.mode,
    invisibleId: invisibleIds.includes(base.invisibleId) ? base.invisibleId : DEFAULT_STATE.invisibleId,
    invisibleCount: clamp(Math.round(Number(base.invisibleCount) || 1), 1, MAX_INVISIBLE_COUNT),
    bioText: typeof base.bioText === 'string' ? base.bioText.slice(0, MAX_BIO_TEXT) : DEFAULT_STATE.bioText,
    bioStyle: BIO_STYLES.some((style) => style.id === base.bioStyle) ? base.bioStyle : DEFAULT_STATE.bioStyle,
    credit: Boolean(base.credit),
  };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return next;
  if (MODES.some((mode) => mode.id === raw.mode)) next.mode = raw.mode;
  if (invisibleIds.includes(raw.invisibleId)) next.invisibleId = raw.invisibleId;
  if (raw.invisibleCount !== undefined) {
    const count = Number(raw.invisibleCount);
    if (Number.isFinite(count)) next.invisibleCount = clamp(Math.round(count), 1, MAX_INVISIBLE_COUNT);
  }
  if (typeof raw.bioText === 'string') next.bioText = raw.bioText.slice(0, MAX_BIO_TEXT);
  if (BIO_STYLES.some((style) => style.id === raw.bioStyle)) next.bioStyle = raw.bioStyle;
  if (typeof raw.credit === 'boolean') next.credit = raw.credit;
  return next;
}

export function getInvisibleCharacter(id) {
  return INVISIBLE_CHARACTERS.find((entry) => entry.id === id) ?? INVISIBLE_CHARACTERS[0];
}

export function validateBioText(text) {
  const value = String(text ?? '').trim();
  if (!value) return { ok: false, message: 'Add a line or two for your bio first.' };
  if (value.length > MAX_BIO_TEXT) return { ok: false, message: `Keep the bio under ${MAX_BIO_TEXT} characters.` };
  return { ok: true, message: '' };
}
