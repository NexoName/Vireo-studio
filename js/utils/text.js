import { splitGraphemes } from './unicode.js';

export const FONT_STACKS = Object.freeze({
  display: '"Iowan Old Style", "Palatino Linotype", "Book Antiqua", Palatino, Georgia, serif',
  sans: '"Avenir Next", "Segoe UI", system-ui, -apple-system, BlinkMacSystemFont, sans-serif',
  heavy: '"Arial Black", "Helvetica Neue", Impact, "Trebuchet MS", sans-serif',
  mono: 'ui-monospace, "SFMono-Regular", Menlo, Consolas, "Liberation Mono", monospace',
});

export function fontString({ weight = 400, size = 16, family = FONT_STACKS.sans, style = 'normal' } = {}) {
  return `${style} ${weight} ${size}px ${family}`;
}

export function normalizeCopy(text) {
  return String(text ?? '').replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').trim();
}

export function measureLine(ctx, text) {
  return ctx.measureText(String(text)).width;
}

/**
 * Wrap text for a canvas context. Explicit newlines start new lines.
 * Over-long words are broken by character so they never overflow the canvas.
 */
export function layoutLines(ctx, text, maxWidth) {
  const paragraphs = String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
  const lines = [];
  const limit = Math.max(1, maxWidth);

  for (const paragraph of paragraphs) {
    const clean = paragraph.trim().replace(/\s+/g, ' ');
    if (!clean) {
      lines.push('');
      continue;
    }
    let current = '';
    for (const word of clean.split(' ')) {
      const candidate = current ? `${current} ${word}` : word;
      if (measureLine(ctx, candidate) <= limit) {
        current = candidate;
        continue;
      }
      if (current) {
        lines.push(current);
        current = '';
      }
      if (measureLine(ctx, word) <= limit) {
        current = word;
        continue;
      }
      let chunk = '';
      // Break over-long words by grapheme cluster so emoji sequences and accents stay intact.
      for (const grapheme of splitGraphemes(word)) {
        if (chunk && measureLine(ctx, chunk + grapheme) > limit) {
          lines.push(chunk);
          chunk = grapheme;
        } else {
          chunk += grapheme;
        }
      }
      current = chunk;
    }
    if (current) lines.push(current);
  }

  if (lines.length === 0) lines.push('');
  return lines;
}

function ellipsize(ctx, line, maxWidth) {
  const suffix = '…';
  if (measureLine(ctx, line + suffix) <= maxWidth) return line + suffix;
  let low = 0;
  let high = line.length;
  let best = '';
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const candidate = line.slice(0, mid).trimEnd() + suffix;
    if (measureLine(ctx, candidate) <= maxWidth) {
      best = candidate;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return best || suffix;
}

/**
 * Pick the largest font size where the wrapped text fits both width and line limits.
 * The context font is left set to the chosen size.
 */
export function fitText(ctx, text, {
  maxWidth,
  maxLines = 3,
  maxFontSize = 72,
  minFontSize = 16,
  weight = 700,
  family = FONT_STACKS.sans,
  style = 'normal',
  lineHeight = 1.12,
} = {}) {
  const safeMaxWidth = Math.max(1, maxWidth);
  const safeLines = Math.max(1, Math.floor(maxLines));
  const highStart = Math.max(1, maxFontSize);
  const lowLimit = Math.max(1, Math.min(minFontSize, highStart));

  let low = lowLimit;
  let high = highStart;
  let best = null;

  const measureAt = (size) => {
    ctx.font = fontString({ weight, size, family, style });
    const lines = layoutLines(ctx, text, safeMaxWidth);
    const fits = lines.length <= safeLines && lines.every((line) => measureLine(ctx, line) <= safeMaxWidth + 0.5);
    const width = lines.reduce((widest, line) => Math.max(widest, measureLine(ctx, line)), 0);
    return { size, lines, fits, width };
  };

  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const measured = measureAt(mid);
    if (measured.fits) {
      best = measured;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  let fontSize = best?.size ?? lowLimit;
  // Restore the chosen font so the returned width and any ellipsis use the fitted size.
  ctx.font = fontString({ weight, size: fontSize, family, style });
  let lines = best?.lines ?? layoutLines(ctx, text, safeMaxWidth);
  let truncated = false;
  if (lines.length > safeLines) {
    truncated = true;
    lines = lines.slice(0, safeLines);
    lines[safeLines - 1] = ellipsize(ctx, lines[safeLines - 1], safeMaxWidth);
  }
  const width = lines.reduce((widest, line) => Math.max(widest, measureLine(ctx, line)), 0);

  return {
    fontSize,
    lines,
    width,
    height: lines.length * fontSize * lineHeight,
    lineHeight: fontSize * lineHeight,
    truncated,
    font: fontString({ weight, size: fontSize, family, style }),
  };
}
