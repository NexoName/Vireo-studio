import { clamp } from '../../utils/canvas.js';
import { drawFittedLines, drawImageCover, roundedRectPath } from '../../utils/canvas.js';
import { FONT_STACKS, fontString, layoutLines, measureLine } from '../../utils/text.js';
import { splitGraphemes } from '../../utils/unicode.js';
import { drawCredit } from '../shared/credit.js';
import { getPostPlatform } from './state.js';

/** Canvas renderer and text-wrapping helpers for the fake social post studio. */

const THEMES = {
  light: { bg: '#e9e4db', card: '#ffffff', text: '#101114', muted: '#6b6f76', line: '#e4e2de', input: '#f1efea' },
  dark: { bg: '#050506', card: '#131316', text: '#f5f5f5', muted: '#9a9ca3', line: '#27272c', input: '#1d1d22' },
  paper: { bg: '#d9cfbe', card: '#fbf5ea', text: '#1b1712', muted: '#6f6354', line: '#ded2be', input: '#efe5d4' },
};

/**
 * Wrap fixed-size caption text and truncate with an ellipsis at maxLines.
 * Uses grapheme-aware layoutLines so emoji and accents are never split.
 */
export function wrapCaption(ctx, text, maxWidth, maxLines = 5) {
  const value = String(text ?? '').replace(/\r\n?/g, '\n');
  const lines = layoutLines(ctx, value, Math.max(1, maxWidth));
  const limit = Math.max(1, Math.floor(Number(maxLines) || 1));
  if (lines.length <= limit) return { lines, truncated: false };
  const kept = lines.slice(0, limit);
  let last = kept[limit - 1].trimEnd();
  let clusterCount = splitGraphemes(last).length;
  while (clusterCount > 0 && measureLine(ctx, `${last}…`) > maxWidth) {
    clusterCount -= 1;
    last = splitGraphemes(last).slice(0, clusterCount).join('').trimEnd();
  }
  kept[limit - 1] = `${last}…`;
  return { lines: kept, truncated: true };
}

export function initialsFromName(name) {
  const words = String(name ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'V';
  if (words.length === 1) return splitGraphemes(words[0]).slice(0, 2).join('').toUpperCase();
  return `${splitGraphemes(words[0])[0] ?? ''}${splitGraphemes(words[1])[0] ?? ''}`.toUpperCase();
}

function drawVerified(ctx, x, y, radius, accent) {
  ctx.save();
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = radius * 0.24;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x - radius * 0.42, y + radius * 0.02);
  ctx.lineTo(x - radius * 0.1, y + radius * 0.34);
  ctx.lineTo(x + radius * 0.48, y - radius * 0.3);
  ctx.stroke();
  ctx.restore();
}

function drawHeart(ctx, x, y, size, color, filled) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 24, size / 24);
  ctx.beginPath();
  ctx.moveTo(0, 7);
  ctx.bezierCurveTo(-10, -1, -10, -10, -4.5, -10);
  ctx.bezierCurveTo(-1.5, -10, 0, -7.5, 0, -6);
  ctx.bezierCurveTo(0, -7.5, 1.5, -10, 4.5, -10);
  ctx.bezierCurveTo(10, -10, 10, -1, 0, 7);
  ctx.closePath();
  ctx.fillStyle = filled ? '#ff3b5c' : color;
  ctx.fill();
  ctx.restore();
}

function drawBubble(ctx, x, y, size, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = size * 0.09;
  ctx.lineJoin = 'round';
  roundedRectPath(ctx, x - size / 2, y - size * 0.4, size, size * 0.78, size * 0.24);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x - size * 0.2, y + size * 0.36);
  ctx.lineTo(x - size * 0.32, y + size * 0.6);
  ctx.lineTo(x + size * 0.02, y + size * 0.38);
  ctx.stroke();
  ctx.restore();
}

function drawRepost(ctx, x, y, size, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = size * 0.085;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const s = size / 2;
  ctx.beginPath();
  ctx.moveTo(x - s * 0.7, y - s * 0.1);
  ctx.lineTo(x - s * 0.7, y - s * 0.5);
  ctx.lineTo(x + s * 0.45, y - s * 0.5);
  ctx.moveTo(x + s * 0.2, y - s * 0.74);
  ctx.lineTo(x + s * 0.48, y - s * 0.5);
  ctx.lineTo(x + s * 0.2, y - s * 0.26);
  ctx.moveTo(x + s * 0.7, y + s * 0.1);
  ctx.lineTo(x + s * 0.7, y + s * 0.5);
  ctx.lineTo(x - s * 0.45, y + s * 0.5);
  ctx.moveTo(x - s * 0.2, y + s * 0.26);
  ctx.lineTo(x - s * 0.48, y + s * 0.5);
  ctx.lineTo(x - s * 0.2, y + s * 0.74);
  ctx.stroke();
  ctx.restore();
}

function drawBookmark(ctx, x, y, size, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = size * 0.085;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x - size * 0.3, y - size * 0.48);
  ctx.lineTo(x + size * 0.3, y - size * 0.48);
  ctx.lineTo(x + size * 0.3, y + size * 0.5);
  ctx.lineTo(x, y + size * 0.25);
  ctx.lineTo(x - size * 0.3, y + size * 0.5);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
}

function drawDots(ctx, x, y, radius, color) {
  ctx.save();
  ctx.fillStyle = color;
  for (const offset of [-1, 0, 1]) {
    ctx.beginPath();
    ctx.arc(x + offset * radius * 1.15, y, radius * 0.34, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawPlaceholderMedia(ctx, x, y, width, height, accent, theme) {
  ctx.save();
  roundedRectPath(ctx, x, y, width, height, width * 0.045);
  ctx.clip();
  const gradient = ctx.createLinearGradient(x, y, x + width, y + height);
  gradient.addColorStop(0, '#191a22');
  gradient.addColorStop(0.55, '#24202e');
  gradient.addColorStop(1, '#111117');
  ctx.fillStyle = gradient;
  ctx.fillRect(x, y, width, height);

  const glow = ctx.createRadialGradient(x + width * 0.78, y + height * 0.2, 0, x + width * 0.78, y + height * 0.2, width * 0.55);
  glow.addColorStop(0, `${accent}bb`);
  glow.addColorStop(1, `${accent}00`);
  ctx.fillStyle = glow;
  ctx.fillRect(x, y, width, height);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.09)';
  ctx.beginPath();
  ctx.arc(x + width * 0.22, y + height * 0.7, width * 0.18, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = width * 0.008;
  ctx.beginPath();
  ctx.arc(x + width * 0.86, y + height * 0.78, width * 0.22, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = 'rgba(248, 244, 236, 0.92)';
  ctx.textAlign = 'center';
  ctx.font = fontString({ weight: 700, size: Math.round(width * 0.055), family: FONT_STACKS.sans });
  ctx.fillText('Your photo here', x + width / 2, y + height * 0.5);
  ctx.fillStyle = 'rgba(248, 244, 236, 0.58)';
  ctx.font = fontString({ weight: 500, size: Math.round(width * 0.035), family: FONT_STACKS.sans });
  ctx.fillText('Add a photo to make the mock yours', x + width / 2, y + height * 0.5 + width * 0.075);
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = theme.line;
  ctx.lineWidth = Math.max(2, width * 0.003);
  roundedRectPath(ctx, x, y, width, height, width * 0.045);
  ctx.stroke();
  ctx.restore();
}

export function renderPost(ctx, W, H, state, image) {
  const platform = getPostPlatform(state.platform);
  const theme = THEMES[state.theme] ?? THEMES.light;
  const accent = platform.accent;

  // Outer background
  const bgGradient = ctx.createLinearGradient(0, 0, W, H);
  bgGradient.addColorStop(0, theme.bg);
  bgGradient.addColorStop(1, theme.card);
  ctx.fillStyle = bgGradient;
  ctx.fillRect(0, 0, W, H);

  const margin = W * 0.05;
  // Always visible label so an exported mock post is not mistaken for a real platform post.
  ctx.save();
  ctx.fillStyle = theme.muted;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = fontString({ weight: 750, size: Math.max(12, Math.round(W * 0.017)), family: FONT_STACKS.sans });
  ctx.fillText('MOCK POST · NOT A REAL PLATFORM POST', margin, Math.max(14, margin * 0.5));
  ctx.restore();
  const cardX = margin;
  const cardY = margin;
  const cardW = W - margin * 2;
  const cardH = H - margin * 2;
  const radius = W * 0.036;

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.22)';
  ctx.shadowBlur = W * 0.04;
  ctx.shadowOffsetY = W * 0.014;
  ctx.fillStyle = theme.card;
  roundedRectPath(ctx, cardX, cardY, cardW, cardH, radius);
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = theme.line;
  ctx.lineWidth = Math.max(2, W * 0.002);
  roundedRectPath(ctx, cardX, cardY, cardW, cardH, radius);
  ctx.stroke();
  ctx.restore();

  const pad = W * 0.055;
  const contentX = cardX + pad;
  const contentW = cardW - pad * 2;

  // Header
  const avatarRadius = W * 0.041;
  const headerCenterY = cardY + pad + avatarRadius;
  const avatarX = contentX + avatarRadius;
  ctx.save();
  const avatarGradient = ctx.createLinearGradient(avatarX - avatarRadius, headerCenterY - avatarRadius, avatarX + avatarRadius, headerCenterY + avatarRadius);
  avatarGradient.addColorStop(0, '#ff7a59');
  avatarGradient.addColorStop(0.55, accent);
  avatarGradient.addColorStop(1, '#b9f27c');
  ctx.fillStyle = avatarGradient;
  ctx.beginPath();
  ctx.arc(avatarX, headerCenterY, avatarRadius, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = fontString({ weight: 800, size: Math.round(avatarRadius * 0.82), family: FONT_STACKS.sans });
  ctx.fillText(initialsFromName(state.name), avatarX, headerCenterY + 1);
  ctx.restore();

  const textX = avatarX + avatarRadius + W * 0.028;
  const nameSize = Math.round(W * 0.031);
  const metaSize = Math.round(W * 0.024);
  const name = state.name.trim() || 'Your Name';
  const handle = state.handle.trim();
  const timestamp = state.timestamp.trim();

  ctx.save();
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = theme.text;
  ctx.font = fontString({ weight: 750, size: nameSize, family: FONT_STACKS.sans });
  const maxNameWidth = contentW - (textX - contentX) - W * 0.11;
  let nameText = name;
  while (splitGraphemes(nameText).length > 1 && measureLine(ctx, nameText) > maxNameWidth) {
    nameText = splitGraphemes(nameText).slice(0, -2).join('') + '…';
  }
  const nameY = headerCenterY - nameSize * 0.18;
  ctx.fillText(nameText, textX, nameY);
  if (state.verified) {
    const badgeRadius = nameSize * 0.34;
    drawVerified(ctx, textX + measureLine(ctx, nameText) + badgeRadius * 1.8, nameY - nameSize * 0.3, badgeRadius, accent);
  }
  ctx.fillStyle = theme.muted;
  ctx.font = fontString({ weight: 500, size: metaSize, family: FONT_STACKS.sans });
  const metaParts = [handle, timestamp].filter(Boolean);
  let metaText = metaParts.join(' · ');
  const maxMetaWidth = contentW - (textX - contentX) - W * 0.08;
  while (splitGraphemes(metaText).length > 1 && measureLine(ctx, metaText) > maxMetaWidth) {
    metaText = splitGraphemes(metaText).slice(0, -2).join('') + '…';
  }
  ctx.fillText(metaText, textX, nameY + metaSize * 1.6);
  drawDots(ctx, cardX + cardW - pad - W * 0.035, headerCenterY, W * 0.01, theme.muted);
  ctx.restore();

  // Caption
  const captionFontSize = Math.round(W * 0.033);
  const captionLineHeight = captionFontSize * 1.42;
  const captionTop = headerCenterY + avatarRadius + W * 0.032;
  ctx.save();
  ctx.font = fontString({ weight: 500, size: captionFontSize, family: FONT_STACKS.sans });
  ctx.fillStyle = theme.text;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  const rawCaption = state.text.trim();
  let captionBottom = captionTop;
  if (rawCaption) {
    const caption = wrapCaption(ctx, rawCaption, contentW, H / W > 1.15 ? 5 : 4);
    caption.lines.forEach((line, index) => {
      ctx.fillText(line, contentX, captionTop + captionFontSize * 0.9 + index * captionLineHeight);
    });
    captionBottom = captionTop + captionFontSize * 0.9 + (caption.lines.length - 1) * captionLineHeight;
  }
  ctx.restore();

  // Action bar
  const actionBaseline = cardY + cardH - pad;
  const actionY = actionBaseline - W * 0.035;
  const dividerY = actionY - W * 0.068;
  ctx.save();
  ctx.strokeStyle = theme.line;
  ctx.lineWidth = Math.max(2, W * 0.002);
  ctx.beginPath();
  ctx.moveTo(contentX, dividerY);
  ctx.lineTo(contentX + contentW, dividerY);
  ctx.stroke();
  ctx.restore();

  const mediaTop = captionBottom + W * 0.034;
  const mediaBottom = dividerY - W * 0.03;
  const mediaHeight = mediaBottom - mediaTop;
  if (mediaHeight > W * 0.16) {
    if (image) {
      ctx.save();
      roundedRectPath(ctx, contentX, mediaTop, contentW, mediaHeight, W * 0.045);
      ctx.clip();
      drawImageCover(ctx, image, contentX, mediaTop, contentW, mediaHeight);
      ctx.restore();
      ctx.save();
      ctx.strokeStyle = theme.line;
      ctx.lineWidth = Math.max(2, W * 0.002);
      roundedRectPath(ctx, contentX, mediaTop, contentW, mediaHeight, W * 0.045);
      ctx.stroke();
      ctx.restore();
    } else {
      drawPlaceholderMedia(ctx, contentX, mediaTop, contentW, mediaHeight, accent, theme);
    }
  }

  // Stats row
  const statSize = Math.round(W * 0.028);
  const iconSize = W * 0.037;
  ctx.save();
  ctx.font = fontString({ weight: 650, size: statSize, family: FONT_STACKS.sans });
  ctx.textBaseline = 'middle';
  const stats = [
    { kind: 'heart', value: state.likes.trim(), label: platform.statLabels[0] },
    { kind: 'bubble', value: state.comments.trim(), label: platform.statLabels[1] },
    { kind: 'repost', value: state.reposts.trim(), label: platform.statLabels[2] },
  ];
  const slotWidth = contentW / 3;
  stats.forEach((stat, index) => {
    const cellX = contentX + slotWidth * index;
    const iconX = cellX + iconSize * 0.5;
    if (stat.kind === 'heart') drawHeart(ctx, iconX, actionY, iconSize, theme.text, false);
    else if (stat.kind === 'bubble') drawBubble(ctx, iconX, actionY, iconSize, theme.text);
    else drawRepost(ctx, iconX, actionY, iconSize, theme.text);
    ctx.fillStyle = theme.text;
    ctx.textAlign = 'left';
    const value = stat.value || '0';
    const valueX = cellX + iconSize * 1.18;
    ctx.fillText(value, valueX, actionY + 1);
    ctx.fillStyle = theme.muted;
    ctx.font = fontString({ weight: 500, size: Math.round(W * 0.021), family: FONT_STACKS.sans });
    ctx.fillText(stat.label, valueX + measureLine(ctx, value) + W * 0.008, actionY + 1);
    ctx.font = fontString({ weight: 650, size: statSize, family: FONT_STACKS.sans });
  });
  drawBookmark(ctx, contentX + contentW - W * 0.022, actionY, iconSize, theme.muted);
  ctx.restore();

  drawCredit(ctx, W, H, { ...state, credit: state.credit }, { bg: theme.card, fg: theme.text }, { margin: Math.round(W * 0.024) });
}
