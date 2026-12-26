import { clamp } from './canvas.js';
import { createSeededRandom, pickOne } from './random.js';

/**
 * Unicode style transforms, grapheme segmentation, invisible characters and
 * bounded Zalgo noise. All transforms preserve punctuation and unknown glyphs.
 */

let segmenter = null;
try {
  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  }
} catch {
  segmenter = null;
}

export function splitGraphemes(text) {
  const value = String(text ?? '');
  if (!value) return [];
  if (segmenter) {
    const clusters = [];
    for (const segment of segmenter.segment(value)) clusters.push(segment.segment);
    return clusters;
  }
  return Array.from(value);
}

export function isWhitespaceCluster(cluster) {
  return /^\s+$/u.test(cluster);
}

function makeMap(entries) {
  return new Map(entries);
}

function lettersWithBase(upperBase, lowerBase, digitBase, exceptions = {}) {
  const map = new Map();
  for (let index = 0; index < 26; index += 1) {
    map.set(String.fromCharCode(65 + index), String.fromCodePoint(upperBase + index));
    map.set(String.fromCharCode(97 + index), String.fromCodePoint(lowerBase + index));
  }
  if (Number.isFinite(digitBase)) {
    for (let digit = 0; digit <= 9; digit += 1) {
      map.set(String(digit), String.fromCodePoint(digitBase + digit));
    }
  }
  for (const [key, value] of Object.entries(exceptions)) {
    map.set(key, value);
  }
  return map;
}

const STYLE_MAPS = {
  bold: lettersWithBase(0x1D400, 0x1D41A, 0x1D7CE),
  italic: lettersWithBase(0x1D434, 0x1D44E, null, { h: '\u210E' }),
  boldItalic: lettersWithBase(0x1D468, 0x1D482, null),
  script: lettersWithBase(0x1D49C, 0x1D4B6, null, {
    B: '\u212C', E: '\u2130', F: '\u2131', H: '\u210B', I: '\u2110',
    L: '\u2112', M: '\u2133', R: '\u211B',
    e: '\u212F', g: '\u210A', o: '\u2134',
  }),
  boldScript: lettersWithBase(0x1D4D0, 0x1D4EA, null),
  fraktur: lettersWithBase(0x1D504, 0x1D51E, null, {
    C: '\u212D', H: '\u210C', I: '\u2111', R: '\u211C', Z: '\u2128',
  }),
  doubleStruck: lettersWithBase(0x1D538, 0x1D552, 0x1D7D8, {
    C: '\u2102', H: '\u210D', N: '\u2115', P: '\u2119', Q: '\u211A', R: '\u211D', Z: '\u2124',
  }),
  monospace: lettersWithBase(0x1D670, 0x1D68A, 0x1D7F6),
  sansBold: lettersWithBase(0x1D5D4, 0x1D5EE, 0x1D7EC),
  sansBoldItalic: lettersWithBase(0x1D63C, 0x1D656, null),
};

const SMALL_CAPS = makeMap(Object.entries({
  a: 'ᴀ', b: 'ʙ', c: 'ᴄ', d: 'ᴅ', e: 'ᴇ', f: 'ꜰ', g: 'ɢ', h: 'ʜ', i: 'ɪ', j: 'ᴊ',
  k: 'ᴋ', l: 'ʟ', m: 'ᴍ', n: 'ɴ', o: 'ᴏ', p: 'ᴘ', q: 'ǫ', r: 'ʀ', s: 'ꜱ', t: 'ᴛ',
  u: 'ᴜ', v: 'ᴠ', w: 'ᴡ', x: 'x', y: 'ʏ', z: 'ᴢ',
}));

const LEET = makeMap(Object.entries({
  a: '4', A: '4', b: '8', B: '8', e: '3', E: '3', g: '6', G: '6', i: '1', I: '1',
  o: '0', O: '0', s: '5', S: '5', t: '7', T: '7', z: '2', Z: '2',
}));

const UPSIDE_DOWN = makeMap(Object.entries({
  a: 'ɐ', b: 'q', c: 'ɔ', d: 'p', e: 'ǝ', f: 'ɟ', g: 'ƃ', h: 'ɥ', i: 'ᴉ', j: 'ɾ',
  k: 'ʞ', l: 'l', m: 'ɯ', n: 'u', o: 'o', p: 'd', q: 'b', r: 'ɹ', s: 's', t: 'ʇ',
  u: 'n', v: 'ʌ', w: 'ʍ', x: 'x', y: 'ʎ', z: 'z',
  A: '∀', B: 'ᗺ', C: 'Ɔ', D: 'ᗡ', E: 'Ǝ', F: 'Ⅎ', G: '⅁', H: 'H', I: 'I', J: 'ſ',
  K: 'ʞ', L: '˥', M: 'W', N: 'N', O: 'O', P: 'Ԁ', Q: 'Ό', R: 'ᴚ', S: 'S', T: '⊥',
  U: '∩', V: 'Λ', W: 'M', X: 'X', Y: '⅄', Z: 'Z',
  '0': '0', '1': 'Ɩ', '2': 'ᄅ', '3': 'Ɛ', '4': 'ㄣ', '5': 'ϛ', '6': '9', '7': 'ㄥ', '8': '8', '9': '6',
  '.': '˙', ',': "'", '?': '¿', '!': '¡', '(': ')', ')': '(', '[': ']', ']': '[',
  '{': '}', '}': '{', '<': '>', '>': '<', '_': '‾',
}));

function circledMap() {
  const map = new Map();
  for (let index = 0; index < 26; index += 1) {
    map.set(String.fromCharCode(65 + index), String.fromCodePoint(0x24B6 + index));
    map.set(String.fromCharCode(97 + index), String.fromCodePoint(0x24D0 + index));
  }
  map.set('0', '\u24EA');
  for (let digit = 1; digit <= 9; digit += 1) {
    map.set(String(digit), String.fromCodePoint(0x2460 + digit - 1));
  }
  return map;
}
STYLE_MAPS.circled = circledMap();

function mapCharacters(text, map, { uppercaseKeys = false } = {}) {
  let output = '';
  for (const cluster of splitGraphemes(text)) {
    const key = uppercaseKeys ? cluster.toLowerCase() : cluster;
    output += map.get(key) ?? cluster;
  }
  return output;
}

function toFullwidth(text) {
  let output = '';
  for (const cluster of splitGraphemes(text)) {
    if (cluster.length === 1) {
      const code = cluster.codePointAt(0);
      if (code >= 33 && code <= 126) {
        output += String.fromCodePoint(0xFF01 + (code - 33));
        continue;
      }
    }
    output += cluster;
  }
  return output;
}

function toUpsideDown(text) {
  const inverted = mapCharacters(text, UPSIDE_DOWN);
  return splitGraphemes(inverted).reverse().join('');
}

function withCombiningMark(text, mark) {
  let output = '';
  for (const cluster of splitGraphemes(text)) {
    if (isWhitespaceCluster(cluster)) output += cluster;
    else output += cluster + mark;
  }
  return output;
}

function toSpaced(text) {
  const paragraphs = String(text ?? '').split('\n');
  const thin = '\u2009';
  return paragraphs.map((paragraph) => {
    if (!paragraph) return '';
    return splitGraphemes(paragraph)
      .map((cluster) => (isWhitespaceCluster(cluster) ? cluster : `${cluster}${thin}`))
      .join('')
      .replace(new RegExp(`${thin}+$`), '');
  }).join('\n');
}

export const FONT_STYLES = Object.freeze([
  { id: 'original', label: 'Original' },
  { id: 'bold', label: 'Bold serif' },
  { id: 'italic', label: 'Italic serif' },
  { id: 'boldItalic', label: 'Bold italic' },
  { id: 'script', label: 'Script' },
  { id: 'boldScript', label: 'Bold script' },
  { id: 'fraktur', label: 'Gothic' },
  { id: 'doubleStruck', label: 'Outline' },
  { id: 'monospace', label: 'Monospace' },
  { id: 'sansBold', label: 'Bold sans' },
  { id: 'circled', label: 'Circled' },
  { id: 'fullwidth', label: 'Full width' },
  { id: 'smallCaps', label: 'Small caps' },
  { id: 'leet', label: 'Leet speak' },
  { id: 'upsideDown', label: 'Upside down' },
  { id: 'spaced', label: 'Aesthetic spacing' },
  { id: 'strikethrough', label: 'Strikethrough' },
  { id: 'underline', label: 'Underline' },
  { id: 'reversed', label: 'Reversed' },
]);

export const FONT_STYLE_IDS = Object.freeze(FONT_STYLES.map((style) => style.id));

export function applyFontStyle(text, styleId = 'original') {
  const value = String(text ?? '');
  if (!value || styleId === 'original') return value;
  const map = STYLE_MAPS[styleId];
  if (map) return mapCharacters(value, map);
  switch (styleId) {
    case 'smallCaps': return mapCharacters(value, SMALL_CAPS, { uppercaseKeys: true });
    case 'leet': return mapCharacters(value, LEET);
    case 'fullwidth': return toFullwidth(value);
    case 'upsideDown': return toUpsideDown(value);
    case 'spaced': return toSpaced(value);
    case 'strikethrough': return withCombiningMark(value, '\u0336');
    case 'underline': return withCombiningMark(value, '\u0332');
    case 'reversed': return splitGraphemes(value).reverse().join('');
    default: return value;
  }
}

const ZALGO_MARKS = Object.freeze(Array.from({ length: 0x70 }, (_, index) => String.fromCharCode(0x0300 + index)));

export const ZALGO_MAX_INTENSITY = 5;
export const ZALGO_MAX_MARKS_PER_GLYPH = 8;

/**
 * Bounded Zalgo noise. Intensity is clamped to 0..5, and each glyph receives
 * at most ZALGO_MAX_MARKS_PER_GLYPH combining marks. Whitespace stays clean.
 */
export function applyZalgo(text, { intensity = 2, random = Math.random } = {}) {
  const value = String(text ?? '');
  const numeric = Number(intensity);
  const level = clamp(Number.isFinite(numeric) ? numeric : 0, 0, ZALGO_MAX_INTENSITY);
  if (!value || level === 0) return value;
  const maxMarks = Math.min(ZALGO_MAX_MARKS_PER_GLYPH, Math.ceil(level * 1.6));
  const randomFn = typeof random === 'function' ? random : Math.random;
  let output = '';
  for (const cluster of splitGraphemes(value)) {
    output += cluster;
    if (isWhitespaceCluster(cluster)) continue;
    const count = Math.min(maxMarks, Math.max(1, Math.round(level * (0.35 + randomFn() * 1.15))));
    for (let index = 0; index < count; index += 1) {
      output += pickOne(randomFn, ZALGO_MARKS);
    }
  }
  return output;
}

export function applyZalgoSeeded(text, { intensity = 2, seed = 'vireo' } = {}) {
  return applyZalgo(text, { intensity, random: createSeededRandom(seed) });
}

/** Apply one font style, then optional bounded Zalgo noise. */
export function transformText(text, styleId = 'original', { zalgoIntensity = 0, seed } = {}) {
  const styled = applyFontStyle(text, styleId);
  if (!zalgoIntensity) return styled;
  return seed !== undefined
    ? applyZalgoSeeded(styled, { intensity: zalgoIntensity, seed })
    : applyZalgo(styled, { intensity: zalgoIntensity });
}

export const INVISIBLE_CHARACTERS = Object.freeze([
  { id: 'zwsp', name: 'Zero width space', code: 'U+200B', char: '\u200B', note: 'Invisible break. Useful where a blank line is not allowed.' },
  { id: 'zwnj', name: 'Zero width non-joiner', code: 'U+200C', char: '\u200C', note: 'Stops two letters from joining in some scripts.' },
  { id: 'zwj', name: 'Zero width joiner', code: 'U+200D', char: '\u200D', note: 'Joins emoji and some script letters.' },
  { id: 'wj', name: 'Word joiner', code: 'U+2060', char: '\u2060', note: 'Stops a line break at this point.' },
  { id: 'bom', name: 'Zero width no-break space', code: 'U+FEFF', char: '\uFEFF', note: 'An old byte-order mark that renders blank.' },
  { id: 'hair', name: 'Hair space', code: 'U+200A', char: '\u200A', note: 'Narrow blank space.' },
  { id: 'thin', name: 'Thin space', code: 'U+2009', char: '\u2009', note: 'Thin blank space.' },
  { id: 'braille', name: 'Braille blank', code: 'U+2800', char: '\u2800', note: 'Looks blank, counts as a character.' },
  { id: 'hangul', name: 'Hangul filler', code: 'U+3164', char: '\u3164', note: 'Blank filler used in aesthetic bios.' },
  { id: 'invisiblePlus', name: 'Invisible plus', code: 'U+2064', char: '\u2064', note: 'Invisible plus sign.' },
  { id: 'mvs', name: 'Mongolian vowel separator', code: 'U+180E', char: '\u180E', note: 'Blank separator with an unusual width.' },
  { id: 'shy', name: 'Soft hyphen', code: 'U+00AD', char: '\u00AD', note: 'Shows only when a word breaks.' },
]);

export const INVISIBLE_CHAR_IDS = Object.freeze(INVISIBLE_CHARACTERS.map((item) => item.id));

export function buildInvisibleString(count = 1, { joiner = false } = {}) {
  const total = clamp(Math.floor(Number(count) || 0), 1, 80);
  const base = joiner ? '\u200D' : '\u200B';
  return base.repeat(total);
}
