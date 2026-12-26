import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FONT_STACKS,
  fitText,
  fontString,
  layoutLines,
  measureLine,
  normalizeCopy,
} from '../../js/utils/text.js';

function makeMeasureContext() {
  const ctx = {
    font: '16px sans-serif',
    get size() {
      const match = /(\d+(?:\.\d+)?)px/.exec(this.font);
      return match ? Number(match[1]) : 16;
    },
    measureText(text) {
      return { width: String(text).length * this.size * 0.6 };
    },
  };
  return ctx;
}

test('fontString and measureLine use the active context font', () => {
  const ctx = makeMeasureContext();
  ctx.font = fontString({ weight: 700, size: 20, family: FONT_STACKS.sans });
  assert.match(ctx.font, /^normal 700 20px /);
  assert.equal(measureLine(ctx, 'abcd'), 48);
});

test('normalizeCopy collapses spaces and trims lines', () => {
  assert.equal(normalizeCopy('  hello   world \r\n  next\tline  '), 'hello world\nnext line');
  assert.equal(normalizeCopy(null), '');
});

test('layoutLines wraps words, respects newlines and breaks over-long words', () => {
  const ctx = makeMeasureContext();
  ctx.font = '16px sans-serif'; // 9.6 px per character

  assert.deepEqual(layoutLines(ctx, 'one two three', 80), ['one two', 'three']);
  assert.deepEqual(layoutLines(ctx, 'first line\nsecond line', 200), ['first line', 'second line']);
  assert.deepEqual(layoutLines(ctx, 'a\n\nb', 200), ['a', '', 'b']);
  assert.deepEqual(layoutLines(ctx, '', 200), ['']);

  const longWord = 'supercalifragilistic';
  const lines = layoutLines(ctx, longWord, 40);
  assert.ok(lines.length > 1);
  assert.equal(lines.join(''), longWord);
  for (const line of lines) assert.ok(measureLine(ctx, line) <= 40.5, `${line} should fit`);
});

test('fitText picks the largest font that fits width and line limits', () => {
  const ctx = makeMeasureContext();
  const fitted = fitText(ctx, 'Hello world', {
    maxWidth: 200,
    maxLines: 1,
    maxFontSize: 64,
    minFontSize: 10,
    weight: 800,
    family: FONT_STACKS.sans,
  });
  assert.equal(fitted.truncated, false);
  assert.equal(fitted.lines.length, 1);
  assert.ok(fitted.fontSize >= 10 && fitted.fontSize <= 64);
  assert.ok(fitted.width <= 200.5);
  assert.ok(fitted.width > 170, 'should use a size close to the limit');
  assert.match(fitted.font, /^normal 800 \d+px /);
  assert.equal(fitted.height, fitted.lineHeight);
});

test('fitText reduces size when the text needs more lines', () => {
  const ctx = makeMeasureContext();
  const singleLine = fitText(ctx, 'one two three four', { maxWidth: 160, maxLines: 1, maxFontSize: 40, minFontSize: 8 });
  const twoLines = fitText(ctx, 'one two three four', { maxWidth: 160, maxLines: 2, maxFontSize: 40, minFontSize: 8 });
  assert.ok(twoLines.fontSize > singleLine.fontSize);
  assert.ok(twoLines.lines.length <= 2);
  assert.ok(twoLines.width <= 160.5);
  for (const line of twoLines.lines) assert.ok(measureLine(ctx, line) <= 160.5);
});

test('fitText truncates text that cannot fit even at the minimum font size', () => {
  const ctx = makeMeasureContext();
  const fitted = fitText(ctx, 'one\ntwo\nthree\nfour', {
    maxWidth: 300,
    maxLines: 2,
    maxFontSize: 10,
    minFontSize: 10,
  });
  assert.equal(fitted.truncated, true);
  assert.equal(fitted.lines.length, 2);
  assert.ok(fitted.lines[1].endsWith('…'));
  for (const line of fitted.lines) assert.ok(measureLine(ctx, line) <= 300.5);
});

test('fitText handles empty text and enforces at least one line', () => {
  const ctx = makeMeasureContext();
  const fitted = fitText(ctx, '', { maxWidth: 100, maxLines: 3, maxFontSize: 32, minFontSize: 8 });
  assert.deepEqual(fitted.lines, ['']);
  assert.equal(fitted.truncated, false);
  assert.equal(fitted.width, 0);
});
