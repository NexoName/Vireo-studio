import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INVISIBLE_CHARACTERS,
  ZALGO_MAX_INTENSITY,
  ZALGO_MAX_MARKS_PER_GLYPH,
  applyFontStyle,
  applyZalgo,
  applyZalgoSeeded,
  buildInvisibleString,
  splitGraphemes,
  transformText,
} from '../../js/utils/unicode.js';
import { layoutLines, measureLine } from '../../js/utils/text.js';
import { createSeededRandom } from '../../js/utils/random.js';

test('font styles map letters and digits, keep punctuation and newlines, and leave emoji intact', () => {
  assert.equal(applyFontStyle('Abc 123!?', 'bold'), '𝐀𝐛𝐜 𝟏𝟐𝟑!?');
  assert.equal(applyFontStyle('Hello, world!', 'fraktur'), 'ℌ𝔢𝔩𝔩𝔬, 𝔴𝔬𝔯𝔩𝔡!');
  assert.equal(applyFontStyle('BEST', 'doubleStruck'), '𝔹𝔼𝕊𝕋');
  assert.equal(applyFontStyle('hi', 'italic'), 'ℎ𝑖');
  assert.equal(applyFontStyle('A1', 'monospace'), '𝙰𝟷');
  assert.equal(applyFontStyle('Abc', 'smallCaps'), 'ᴀʙᴄ');
  assert.equal(applyFontStyle('Leet', 'leet'), 'L337');
  assert.equal(applyFontStyle('ab', 'circled'), 'ⓐⓑ');
  assert.equal(applyFontStyle('Hello!', 'fullwidth'), 'Ｈｅｌｌｏ！');
  assert.equal(applyFontStyle('Line one.\nLine two!', 'bold'), '𝐋𝐢𝐧𝐞 𝐨𝐧𝐞.\n𝐋𝐢𝐧𝐞 𝐭𝐰𝐨!');
  assert.equal(applyFontStyle('ok 🎉 keep', 'bold'), '𝐨𝐤 🎉 𝐤𝐞𝐞𝐩');
  assert.equal(applyFontStyle('Hello', 'original'), 'Hello');
  assert.equal(applyFontStyle('Hello', 'unknown-style'), 'Hello');
});

test('upside down, reversed, spaced and combining styles preserve all characters', () => {
  assert.equal(applyFontStyle('abc', 'reversed'), 'cba');
  assert.equal(applyFontStyle('Hi!', 'upsideDown'), '¡ᴉH');
  assert.match(applyFontStyle('ab', 'strikethrough'), /a\u0336b\u0336/);
  const styled = applyFontStyle('Hello', 'bold');
  assert.equal(styled.replace(/[^\p{L}\p{N}\p{P}\p{Extended_Pictographic}\s]/gu, '').length > 0, true);
  assert.equal(transformText('Hi', 'bold', { zalgoIntensity: 0 }), '𝐇𝐢');
  assert.equal(splitGraphemes(transformText('Hi', 'bold')).length, 2);
  const noisy = transformText('Hi', 'bold', { zalgoIntensity: 2, seed: 'x' });
  assert.ok(noisy.startsWith('𝐇'));
  assert.ok(noisy.length > 2);
});

test('Zalgo intensity is clamped and each glyph gets a bounded number of marks', () => {
  assert.equal(ZALGO_MAX_INTENSITY, 5);
  assert.equal(applyZalgo('Clean text', { intensity: 0 }), 'Clean text');
  assert.equal(applyZalgo('Clean text', { intensity: -12 }), 'Clean text');
  assert.equal(applyZalgo('', { intensity: 5 }), '');
  for (const intensity of [0.2, 1, 3, 5, 99, Infinity]) {
    const input = 'ab cd\nef';
    const output = applyZalgo(input, { intensity, random: createSeededRandom('bound') });
    const baseGraphemes = splitGraphemes(input.replace(/\s/g, ''));
    const marks = output.replace(/[^\u0300-\u036f]/g, '').length;
    const upperBound = baseGraphemes.length * ZALGO_MAX_MARKS_PER_GLYPH;
    assert.ok(marks <= upperBound, `intensity ${intensity} produced ${marks} marks, bound is ${upperBound}`);
    assert.ok(output.includes('\n'), 'newlines survive');
    assert.ok(output.replace(/[\u0300-\u036f]/g, '').includes(' '), 'spaces survive');
  }
  const extreme = applyZalgo('ab', { intensity: 999, random: createSeededRandom('same') });
  const five = applyZalgo('ab', { intensity: 5, random: createSeededRandom('same') });
  assert.equal(extreme, five, 'intensity above the limit behaves like the maximum');
});

test('Zalgo is deterministic with a seed and leaves whitespace clean', () => {
  const first = applyZalgoSeeded('Hello world', { intensity: 3, seed: 'vireo' });
  const second = applyZalgoSeeded('Hello world', { intensity: 3, seed: 'vireo' });
  const other = applyZalgoSeeded('Hello world', { intensity: 3, seed: 'other' });
  assert.equal(first, second);
  assert.notEqual(first, other);
  const clean = first.replace(/[\u0300-\u036f]/g, '');
  assert.equal(clean, 'Hello world');
});

test('invisible characters are real blank code points and the builder is bounded', () => {
  assert.ok(INVISIBLE_CHARACTERS.length >= 8);
  const ids = new Set(INVISIBLE_CHARACTERS.map((entry) => entry.id));
  assert.equal(ids.size, INVISIBLE_CHARACTERS.length);
  for (const entry of INVISIBLE_CHARACTERS) {
    assert.equal(entry.char.length > 0, true);
    assert.equal(/^[\s\u200B-\u200D\u2060-\u2064\uFEFF\u180E\u00AD\u034F\u2800\u3164]+$/u.test(entry.char), true, `${entry.id} should look blank`);
    assert.match(entry.code, /^U\+[0-9A-F]{4}$/);
  }
  assert.equal(buildInvisibleString(3), '\u200B\u200B\u200B');
  assert.equal(buildInvisibleString(3, { joiner: true }), '\u200D\u200D\u200D');
  assert.equal(buildInvisibleString(0).length, 1);
  assert.equal(buildInvisibleString(500).length, 80);
  assert.equal(buildInvisibleString('bad').length, 1);
});

test('grapheme-aware wrapping keeps emoji sequences and accents whole', () => {
  const ctx = {
    font: '16px sans-serif',
    get size() {
      const match = /(\d+(?:\.\d+)?)px/.exec(this.font);
      return match ? Number(match[1]) : 16;
    },
    measureText(text) {
      return { width: splitGraphemes(String(text)).length * this.size };
    },
  };
  ctx.font = '10px sans-serif';
  const family = '👩‍👩‍👧‍👦';
  const lines = layoutLines(ctx, family.repeat(4), 35);
  assert.ok(lines.length > 1);
  assert.equal(lines.join(''), family.repeat(4), 'no grapheme is split');
  for (const line of lines) {
    assert.equal(splitGraphemes(line).every((cluster) => cluster === family), true);
    assert.ok(measureLine(ctx, line) <= 35.5);
  }
  const accented = layoutLines(ctx, 'e\u0301'.repeat(6), 25);
  assert.equal(accented.join(''), 'e\u0301'.repeat(6));
  for (const line of accented) assert.equal(line.includes('e') && line.includes('\u0301'), true);
});
