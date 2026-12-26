import { applyFontStyle, splitGraphemes } from '../../utils/unicode.js';

/** Text-rendering helpers for invisible characters and bio formatting. */

export function buildInvisibleOutput(state) {
  const count = Math.max(1, Math.min(80, Math.round(Number(state?.invisibleCount) || 1)));
  const character = String(state?.invisibleChar || '\u200B');
  return character.repeat(count);
}

function splitBioLines(text) {
  return String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trim().replace(/[ \t]+/g, ' '))
    .filter(Boolean)
    .slice(0, 5);
}

export function formatBio(text, styleId = 'aesthetic', { credit = false } = {}) {
  const lines = splitBioLines(text);
  if (lines.length === 0) return '';
  let formatted;
  switch (styleId) {
    case 'lines':
      formatted = lines.join('\n');
      break;
    case 'decorated':
      formatted = lines.map((line) => `⋆｡˚ ${line} ˚｡⋆`).join('\n');
      break;
    case 'framed':
      formatted = lines.map((line) => `⌜ ${line} ⌟`).join('\n⋆ ⋆ ⋆\n');
      break;
    case 'smallCaps':
      formatted = lines.map((line) => applyFontStyle(line, 'smallCaps')).join('\n');
      break;
    case 'spaced': {
      const thin = '\u2009';
      formatted = lines.map((line) => splitGraphemes(line)
        .map((cluster) => (/^\s+$/u.test(cluster) ? cluster : `${cluster}${thin}`))
        .join('')
        .replace(new RegExp(`${thin}+$`), '')
        .trimEnd()).join('\n');
      break;
    }
    case 'aesthetic':
    default:
      formatted = lines.map((line, index) => (index === lines.length - 1 ? `˗ˏˋ ${line} ˎˊ˗` : `✧ ${line}`)).join('\n');
      break;
  }
  return credit ? `${formatted}\n\nMade with Vireo Studio` : formatted;
}

export function bioCharacterCount(formatted) {
  return Array.from(String(formatted ?? '')).length;
}
